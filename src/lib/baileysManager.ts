import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  useMultiFileAuthState,
  type proto,
  type WASocket,
} from '@whiskeysockets/baileys';
import { classifyWhatsAppTransportError, type ClassifiedWhatsAppError } from './whatsappGateway.ts';
import { normalizePhoneE164Digits } from './safeSendEngine.ts';

export type BaileysConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'connected'
  | 'error';

export interface BaileysSessionSnapshot {
  instanceId: string;
  ownerUid: string;
  status: BaileysConnectionStatus;
  qrDataUrl: string | null;
  pairingCode: string | null;
  phoneNumber: string;
  pushName: string;
  lastError: string;
  lastHeartbeatAt: string | null;
  lastConnectedAt: string | null;
  lastDisconnectedAt: string | null;
  reconnectAttempts: number;
}

export interface BaileysInboundPayload {
  id: string;
  instanceId: string;
  ownerUid: string;
  phone: string;
  senderName: string;
  body: string;
  timestampIso: string;
}

interface InternalBaileysSession {
  instanceId: string;
  ownerUid: string;
  sock: WASocket | null;
  status: BaileysConnectionStatus;
  qrDataUrl: string | null;
  pairingCode: string | null;
  phoneNumber: string;
  pushName: string;
  lastError: string;
  lastHeartbeatAt: number;
  lastConnectedAt: number | null;
  lastDisconnectedAt: number | null;
  reconnectAttempts: number;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  manuallyDisconnected: boolean;
  pairingPhone?: string;
  recentMessages: Map<string, proto.IMessage>;
}

export interface BaileysLifecycleHooks {
  onStatusChange?: (snapshot: BaileysSessionSnapshot, reason?: string) => Promise<void> | void;
  onInboundMessage?: (msg: BaileysInboundPayload) => Promise<void> | void;
  onCriticalDisconnect?: (snapshot: BaileysSessionSnapshot, reason: string) => Promise<void> | void;
}

const SESSIONS_ROOT = path.resolve(process.cwd(), '.baileys_sessions');
const silentLogger = pino({ level: 'silent' });
const MAX_TRANSIENT_RECONNECT_ATTEMPTS = 5;

const runtimeSessions = new Map<string, InternalBaileysSession>();
let lifecycleHooks: BaileysLifecycleHooks = {};

export function registerBaileysLifecycleHooks(hooks: BaileysLifecycleHooks) {
  lifecycleHooks = hooks;
}

function sanitizeSegment(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

/**
 * Resolve o diretório isolado por cliente (ownerUid) + instância (instanceId)
 * com proteção estrita contra path traversal.
 */
export function resolveIsolatedSessionDir(ownerUid: string, instanceId: string): string {
  const safeOwner = sanitizeSegment(ownerUid);
  const safeInst = sanitizeSegment(instanceId);
  if (!safeOwner || !safeInst) {
    throw new Error('Identificador de cliente ou instância inválido para sessão Baileys.');
  }
  const ownerDir = path.resolve(SESSIONS_ROOT, safeOwner);
  const sessionDir = path.resolve(ownerDir, safeInst);
  if (!sessionDir.startsWith(SESSIONS_ROOT + path.sep) || !sessionDir.startsWith(ownerDir + path.sep)) {
    throw new Error('Caminho de sessão fora da área isolada permitida.');
  }
  fs.mkdirSync(sessionDir, { recursive: true, mode: 0o700 });
  return sessionDir;
}

function wipeIsolatedSessionDir(ownerUid: string, instanceId: string): void {
  try {
    const safeOwner = sanitizeSegment(ownerUid);
    const safeInst = sanitizeSegment(instanceId);
    const ownerDir = path.resolve(SESSIONS_ROOT, safeOwner);
    const sessionDir = path.resolve(ownerDir, safeInst);
    if (
      sessionDir.startsWith(SESSIONS_ROOT + path.sep) &&
      sessionDir.startsWith(ownerDir + path.sep) &&
      fs.existsSync(sessionDir)
    ) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    }
  } catch (err) {
    console.warn('[BaileysManager] Erro ao limpar diretório de sessão:', err);
  }
}

function toSnapshot(sess: InternalBaileysSession): BaileysSessionSnapshot {
  return {
    instanceId: sess.instanceId,
    ownerUid: sess.ownerUid,
    status: sess.status,
    qrDataUrl: sess.qrDataUrl,
    pairingCode: sess.pairingCode,
    phoneNumber: sess.phoneNumber,
    pushName: sess.pushName,
    lastError: sess.lastError,
    lastHeartbeatAt: sess.lastHeartbeatAt ? new Date(sess.lastHeartbeatAt).toISOString() : null,
    lastConnectedAt: sess.lastConnectedAt ? new Date(sess.lastConnectedAt).toISOString() : null,
    lastDisconnectedAt: sess.lastDisconnectedAt
      ? new Date(sess.lastDisconnectedAt).toISOString()
      : null,
    reconnectAttempts: sess.reconnectAttempts,
  };
}

function clearReconnectTimer(sess: InternalBaileysSession) {
  if (sess.reconnectTimer) {
    clearTimeout(sess.reconnectTimer);
    sess.reconnectTimer = null;
  }
}

function extractMessageText(message: Record<string, unknown> | null | undefined): string {
  if (!message) return '';
  const m = message as {
    conversation?: string;
    extendedTextMessage?: { text?: string };
    imageMessage?: { caption?: string };
    videoMessage?: { caption?: string };
    buttonsResponseMessage?: { selectedDisplayText?: string };
    listResponseMessage?: { title?: string };
  };
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedDisplayText ||
    m.listResponseMessage?.title ||
    ''
  ).trim();
}

export function getBaileysSessionSnapshot(
  instanceId: string,
  expectedOwnerUid?: string
): BaileysSessionSnapshot | null {
  const sess = runtimeSessions.get(instanceId);
  if (!sess) return null;
  if (expectedOwnerUid && sess.ownerUid !== expectedOwnerUid) {
    return null;
  }
  return toSnapshot(sess);
}

export function countConnectedBaileysSessions(): number {
  let count = 0;
  for (const s of runtimeSessions.values()) {
    if (s.status === 'connected') count += 1;
  }
  return count;
}

export function listAllBaileysSnapshots(): BaileysSessionSnapshot[] {
  return Array.from(runtimeSessions.values()).map(toSnapshot);
}

export async function connectBaileysSession(params: {
  instanceId: string;
  ownerUid: string;
  pairingPhone?: string;
}): Promise<BaileysSessionSnapshot> {
  const { instanceId, ownerUid } = params;
  const existing = runtimeSessions.get(instanceId);

  if (existing && existing.ownerUid !== ownerUid) {
    throw new Error('Isolamento violado: sessão pertence a outro cliente.');
  }

  if (existing && existing.status === 'connected' && existing.sock) {
    existing.lastHeartbeatAt = Date.now();
    return toSnapshot(existing);
  }

  if (existing) {
    clearReconnectTimer(existing);
    if (existing.sock) {
      try {
        existing.sock.end(undefined);
      } catch {
        // ignore close errors
      }
    }
  }

  const sess: InternalBaileysSession = existing || {
    instanceId,
    ownerUid,
    sock: null,
    status: 'connecting',
    qrDataUrl: null,
    pairingCode: null,
    phoneNumber: '',
    pushName: '',
    lastError: '',
    lastHeartbeatAt: Date.now(),
    lastConnectedAt: null,
    lastDisconnectedAt: null,
    reconnectAttempts: 0,
    reconnectTimer: null,
    manuallyDisconnected: false,
    pairingPhone: params.pairingPhone,
    recentMessages: new Map(),
  };

  sess.manuallyDisconnected = false;
  sess.status = 'connecting';
  sess.lastError = '';
  sess.pairingPhone = params.pairingPhone;
  sess.lastHeartbeatAt = Date.now();
  runtimeSessions.set(instanceId, sess);

  await openBaileysSocket(sess, Boolean(params.pairingPhone));
  return toSnapshot(sess);
}

async function openBaileysSocket(sess: InternalBaileysSession, requestPairing: boolean) {
  try {
    const authDir = resolveIsolatedSessionDir(sess.ownerUid, sess.instanceId);
    const { state, saveCreds } = await useMultiFileAuthState(authDir);
    let version: [number, number, number] = [2, 3000, 1057361855];
    try {
      const waWeb = await Promise.race([
        fetchLatestWaWebVersion({}),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
      if (waWeb?.version && waWeb.version.length === 3) {
        version = waWeb.version;
      } else {
        const latest = await fetchLatestBaileysVersion().catch(() => null);
        if (latest?.version && latest.version[2] >= 1057000000) {
          version = latest.version;
        }
      }
    } catch {
      // keep safe WA Web version fallback
    }

    const sock = makeWASocket({
      version,
      auth: state,
      logger: silentLogger,
      browser: Browsers.ubuntu('Chrome'),
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      connectTimeoutMs: 30_000,
      defaultQueryTimeoutMs: 25_000,
      keepAliveIntervalMs: 30_000,
      getMessage: async (key) => {
        if (key?.id) {
          return sess.recentMessages.get(key.id);
        }
        return undefined;
      },
    });

    sess.sock = sock;
    sess.lastHeartbeatAt = Date.now();

    sock.ev.on('creds.update', saveCreds);

    if (requestPairing && sess.pairingPhone && !state.creds.registered) {
      const digits = normalizePhoneE164Digits(sess.pairingPhone);
      if (digits.length >= 10) {
        setTimeout(async () => {
          try {
            if (sess.sock === sock && !state.creds.registered) {
              const code = await sock.requestPairingCode(digits);
              sess.pairingCode = code;
              sess.status = 'qr_ready';
              sess.qrDataUrl = null;
              await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'pairing_code_ready');
            }
          } catch (err) {
            sess.lastError =
              err instanceof Error ? err.message : 'Erro ao gerar código de pareamento.';
          }
        }, 1200);
      }
    }

    sock.ev.on('connection.update', async (update) => {
      if (sess.sock !== sock) return;
      sess.lastHeartbeatAt = Date.now();

      if (update.qr && !requestPairing) {
        try {
          sess.qrDataUrl = await QRCode.toDataURL(update.qr, { width: 280, margin: 1 });
          sess.pairingCode = null;
          sess.status = 'qr_ready';
          sess.lastError = '';
          await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'qr_ready');
        } catch (qrErr) {
          sess.lastError =
            qrErr instanceof Error ? qrErr.message : 'Erro ao gerar imagem de QR Code.';
        }
      }

      if (update.connection === 'open') {
        clearReconnectTimer(sess);
        sess.status = 'connected';
        sess.qrDataUrl = null;
        sess.pairingCode = null;
        sess.lastError = '';
        sess.reconnectAttempts = 0;
        sess.lastConnectedAt = Date.now();
        const rawId = sock.user?.id || '';
        sess.phoneNumber = rawId.split(':')[0].split('@')[0].replace(/\D/g, '');
        sess.pushName = sock.user?.name || sess.pushName || '';
        await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'connected');
      } else if (update.connection === 'close') {
        const statusCode = Number(
          (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
            ?.output?.statusCode || 0
        );
        const errMsg =
          (update.lastDisconnect?.error as Error | undefined)?.message ||
          (statusCode ? `Código de desconexão ${statusCode}` : 'Conexão encerrada');

        sess.sock = null;
        sess.qrDataUrl = null;
        sess.lastDisconnectedAt = Date.now();

        if (sess.manuallyDisconnected) {
          sess.status = 'disconnected';
          sess.lastError = '';
          await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'manual_disconnect');
          return;
        }

        const isFatalAuthClose =
          statusCode === DisconnectReason.loggedOut ||
          statusCode === DisconnectReason.badSession ||
          statusCode === 401 ||
          statusCode === 405;

        if (isFatalAuthClose) {
          clearReconnectTimer(sess);
          wipeIsolatedSessionDir(sess.ownerUid, sess.instanceId);
          sess.status = 'disconnected';
          sess.lastError =
            'Sessão encerrada ou deslogada no celular. Leia o QR Code novamente para reconectar.';
          await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'logged_out');
          await lifecycleHooks.onCriticalDisconnect?.(toSnapshot(sess), sess.lastError);
          return;
        }

        const isTransient =
          statusCode === DisconnectReason.restartRequired ||
          statusCode === DisconnectReason.connectionClosed ||
          statusCode === DisconnectReason.connectionLost ||
          statusCode === DisconnectReason.timedOut ||
          statusCode === DisconnectReason.unavailableService ||
          statusCode === 0 ||
          statusCode === 515;

        if (isTransient && sess.reconnectAttempts < MAX_TRANSIENT_RECONNECT_ATTEMPTS) {
          sess.reconnectAttempts += 1;
          const delayMs =
            statusCode === DisconnectReason.restartRequired
              ? 1500
              : Math.min(60_000, 3000 * Math.pow(2, sess.reconnectAttempts - 1));
          sess.status = 'connecting';
          sess.lastError = `Reconectando automaticamente (tentativa ${sess.reconnectAttempts}/${MAX_TRANSIENT_RECONNECT_ATTEMPTS}): ${errMsg}`;
          await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'reconnecting');

          clearReconnectTimer(sess);
          sess.reconnectTimer = setTimeout(() => {
            if (!sess.manuallyDisconnected) {
              openBaileysSocket(sess, false).catch(() => {});
            }
          }, delayMs);
          return;
        }

        sess.status = 'disconnected';
        sess.lastError = `Sessão desconectada após falhas de conexão: ${errMsg}`;
        await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'disconnected');
        await lifecycleHooks.onCriticalDisconnect?.(toSnapshot(sess), sess.lastError);
      }
    });

    sock.ev.on('messages.upsert', async (event) => {
      if (sess.sock !== sock) return;
      sess.lastHeartbeatAt = Date.now();
      if (event.type !== 'notify') return;

      for (const msg of event.messages || []) {
        try {
          if (msg.key.fromMe) continue;
          const remoteJid = msg.key.remoteJid || '';
          if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') {
            continue;
          }
          const body = extractMessageText(msg.message as Record<string, unknown> | undefined);
          if (!body) continue;

          const phone = normalizePhoneE164Digits(remoteJid.split('@')[0]);
          if (!phone) continue;

          await lifecycleHooks.onInboundMessage?.({
            id: msg.key.id || `baileys_in_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            instanceId: sess.instanceId,
            ownerUid: sess.ownerUid,
            phone,
            senderName: msg.pushName || phone,
            body: body.slice(0, 2400),
            timestampIso: new Date().toISOString(),
          });
        } catch (err) {
          console.warn('[BaileysManager] Erro ao processar mensagem recebida:', err);
        }
      }
    });
  } catch (err) {
    sess.status = 'error';
    sess.lastError =
      err instanceof Error ? err.message : 'Erro ao inicializar cliente Baileys.';
    await lifecycleHooks.onStatusChange?.(toSnapshot(sess), 'init_error');
  }
}

export async function disconnectBaileysSession(params: {
  instanceId: string;
  ownerUid: string;
  wipeCreds?: boolean;
}): Promise<void> {
  const sess = runtimeSessions.get(params.instanceId);
  if (sess && sess.ownerUid !== params.ownerUid) {
    throw new Error('Acesso negado: sessão pertence a outro cliente.');
  }

  if (sess) {
    sess.manuallyDisconnected = true;
    clearReconnectTimer(sess);
    const currentSock = sess.sock;
    sess.sock = null;
    if (currentSock) {
      try {
        if (params.wipeCreds !== false) {
          await currentSock.logout().catch(() => {});
        }
      } finally {
        try {
          currentSock.end(undefined);
        } catch {
          // ignore
        }
      }
    }
    sess.status = 'disconnected';
    sess.qrDataUrl = null;
    sess.pairingCode = null;
    sess.lastDisconnectedAt = Date.now();
    sess.lastError = '';
  }

  if (params.wipeCreds !== false) {
    wipeIsolatedSessionDir(params.ownerUid, params.instanceId);
  }
}

export async function sendBaileysTextMessage(params: {
  instanceId: string;
  ownerUid: string;
  toPhoneDigits: string;
  text: string;
  timeoutMs?: number;
}): Promise<{
  ok: boolean;
  externalMessageId: string;
  error?: string;
  classifiedError?: ClassifiedWhatsAppError;
}> {
  const sess = runtimeSessions.get(params.instanceId);
  if (!sess) {
    const err = 'Sessão Baileys desconectada no servidor. Leia o QR Code para reconectar.';
    return {
      ok: false,
      externalMessageId: '',
      error: err,
      classifiedError: classifyWhatsAppTransportError(err),
    };
  }
  if (sess.ownerUid !== params.ownerUid) {
    const err = 'Isolamento de sessão: instância pertence a outro cliente.';
    return {
      ok: false,
      externalMessageId: '',
      error: err,
      classifiedError: classifyWhatsAppTransportError(err, 403),
    };
  }
  if (sess.status !== 'connected' || !sess.sock) {
    const err = `Sessão WhatsApp não está conectada (status atual: ${sess.status}).`;
    return {
      ok: false,
      externalMessageId: '',
      error: err,
      classifiedError: classifyWhatsAppTransportError(err),
    };
  }

  const cleanDigits = normalizePhoneE164Digits(params.toPhoneDigits);
  const timeoutMs = params.timeoutMs ?? 15_000;

  try {
    // Resolve o JID exato registrado no WhatsApp (trata o 9º dígito no Brasil e LIDs no Baileys v7)
    let targetJid = `${cleanDigits}@s.whatsapp.net`;
    if (typeof sess.sock.onWhatsApp === 'function') {
      const candidates: string[] = [cleanDigits];
      if (cleanDigits.startsWith('55')) {
        const ddd = cleanDigits.slice(2, 4);
        const subscriber = cleanDigits.slice(4);
        if (subscriber.length === 9 && subscriber.startsWith('9')) {
          candidates.push(`55${ddd}${subscriber.slice(1)}`);
        } else if (subscriber.length === 8) {
          candidates.push(`55${ddd}9${subscriber}`);
        }
      }

      const lookupPromise = sess.sock.onWhatsApp(...candidates).catch(() => null);
      const lookupTimeout = new Promise<null>((resolve) =>
        setTimeout(() => resolve(null), 6000)
      );
      const checked = await Promise.race([lookupPromise, lookupTimeout]);

      if (Array.isArray(checked) && checked.length > 0) {
        const found = checked.find((entry) => entry?.exists && entry?.jid);
        if (found?.jid) {
          targetJid = found.jid;
        } else if (checked.every((entry) => entry && entry.exists === false)) {
          const err = `O número ${cleanDigits} não possui WhatsApp ativo.`;
          return {
            ok: false,
            externalMessageId: '',
            error: err,
            classifiedError: {
              category: 'invalid_recipient',
              message: err,
              temporary: false,
              requiresReconnect: false,
              triggersAutoPause: false,
            },
          };
        }
      }
    }

    // NOTA DE SEGURANÇA: Não enviar sendPresenceUpdate('composing') nem simular digitação.
    const sendPromise = sess.sock.sendMessage(targetJid, { text: params.text.trim() });
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Tempo limite de envio Baileys excedido (timeout).')), timeoutMs)
    );
    const result = await Promise.race([sendPromise, timeoutPromise]);
    sess.lastHeartbeatAt = Date.now();

    if (result?.key?.id && result.message) {
      if (sess.recentMessages.size >= 400) {
        const oldestKey = sess.recentMessages.keys().next().value;
        if (oldestKey) sess.recentMessages.delete(oldestKey);
      }
      sess.recentMessages.set(result.key.id, result.message);
    }

    const messageId = result?.key?.id || `baileys_${Date.now().toString(36)}`;
    return { ok: true, externalMessageId: messageId };
  } catch (err) {
    const classified = classifyWhatsAppTransportError(err);
    if (classified.requiresReconnect) {
      sess.lastError = classified.message;
    }
    return {
      ok: false,
      externalMessageId: '',
      error: classified.message,
      classifiedError: classified,
    };
  }
}

export async function restorePersistedBaileysSessions(
  instances: Array<{ id: string; ownerUid: string; status: string; pausedManually?: boolean }>
): Promise<void> {
  for (const inst of instances) {
    if (inst.pausedManually) continue;
    try {
      const safeOwner = sanitizeSegment(inst.ownerUid);
      const safeInst = sanitizeSegment(inst.id);
      const sessionDir = path.resolve(SESSIONS_ROOT, safeOwner, safeInst);
      const credsFile = path.join(sessionDir, 'creds.json');
      if (fs.existsSync(credsFile)) {
        await connectBaileysSession({
          instanceId: inst.id,
          ownerUid: inst.ownerUid,
        });
      }
    } catch (err) {
      console.warn(`[BaileysManager] Falha ao restaurar sessão ${inst.id}:`, err);
    }
  }
}
