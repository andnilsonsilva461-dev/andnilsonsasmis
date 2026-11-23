import {
  connectBaileysSession,
  disconnectBaileysSession,
  getBaileysSessionSnapshot,
  sendBaileysTextMessage,
} from './baileysManager.ts';
import {
  checkExternalGatewayStatus,
  connectExternalGatewaySession,
  isExternalGatewayEngine,
  sendExternalGatewayMessage,
  type ClassifiedWhatsAppError,
} from './whatsappGateway.ts';
import { normalizePhoneE164Digits } from './safeSendEngine.ts';
import type { EngineType } from '../types.ts';

export interface ProviderCredentialsContext {
  instanceId: string;
  ownerUid: string;
  engine: EngineType | string;
  gatewayUrl?: string;
  gatewayApiKey?: string;
  gatewayInstanceName?: string;
  webhookVerifyToken?: string;
}

export interface ProviderConnectInput extends ProviderCredentialsContext {
  pairingPhone?: string;
  fetchImpl?: typeof fetch;
}

export interface ProviderConnectOutput {
  ok: boolean;
  status: 'connected' | 'qr_ready' | 'connecting' | 'disconnected' | 'error';
  qrDataUrl: string | null;
  pairingCode: string | null;
  phoneNumber?: string;
  pushName?: string;
  error?: string;
}

export interface ProviderStatusOutput {
  ok: boolean;
  status: 'connected' | 'qr_ready' | 'connecting' | 'disconnected' | 'error';
  qrDataUrl: string | null;
  pairingCode: string | null;
  phoneNumber?: string;
  pushName?: string;
  error?: string;
}

export interface ProviderSendInput extends ProviderCredentialsContext {
  toPhoneDigits: string;
  text: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ProviderSendOutput {
  ok: boolean;
  externalMessageId: string;
  error?: string;
  httpStatus?: number;
  classifiedError?: ClassifiedWhatsAppError;
}

export type ParsedProviderWebhookEvent =
  | {
      kind: 'connection_update';
      state: 'connected' | 'disconnected' | 'connecting';
      rawState: string;
    }
  | {
      kind: 'inbound_message';
      externalId: string;
      phoneDigits: string;
      senderName: string;
      body: string;
      timestampIso: string;
    }
  | {
      kind: 'ignored';
      reason: string;
    };

/**
 * Interface única de provedor WhatsApp.
 * Todos os provedores (Baileys nativo, Evolution API, WPPConnect, Z-API e futuros gateways)
 * implementam exatamente este contrato para manter campanhas, fila e Agente IA desacoplados.
 */
export interface WhatsAppProviderAdapter {
  readonly engine: EngineType;
  readonly displayName: string;
  connect(input: ProviderConnectInput): Promise<ProviderConnectOutput>;
  disconnect(ctx: ProviderCredentialsContext, opts?: { wipeCreds?: boolean }): Promise<void>;
  getStatus(
    ctx: ProviderCredentialsContext & { fetchImpl?: typeof fetch }
  ): Promise<ProviderStatusOutput>;
  sendMessage(input: ProviderSendInput): Promise<ProviderSendOutput>;
  parseWebhook(
    payload: Record<string, unknown>,
    ctx: ProviderCredentialsContext
  ): ParsedProviderWebhookEvent;
}

function parseGenericGatewayWebhook(
  payload: Record<string, unknown>,
  engine: EngineType
): ParsedProviderWebhookEvent {
  const eventName = String(payload.event || payload.type || '').toLowerCase();

  // 1. Atualizações de status de conexão
  if (
    eventName.includes('connection') ||
    eventName.includes('status') ||
    eventName.includes('disconnected') ||
    eventName.includes('statechange') ||
    (engine === 'z_api' && (eventName.includes('connectedcallback') || eventName.includes('disconnectedcallback')))
  ) {
    const dataObj = (
      payload.data && typeof payload.data === 'object' ? payload.data : payload
    ) as Record<string, unknown>;
    const rawState = String(
      dataObj.state ||
        dataObj.status ||
        payload.status ||
        (eventName.includes('disconnected') ? 'disconnected' : '')
    ).toLowerCase();

    if (['open', 'connected', 'islogged', 'true'].includes(rawState) || eventName === 'connectedcallback') {
      return { kind: 'connection_update', state: 'connected', rawState: rawState || 'connected' };
    }
    if (
      ['close', 'closed', 'disconnected', 'logout', 'refused', 'desconnectedmobile'].includes(rawState) ||
      eventName.includes('disconnected')
    ) {
      return { kind: 'connection_update', state: 'disconnected', rawState: rawState || 'disconnected' };
    }
    return { kind: 'connection_update', state: 'connecting', rawState };
  }

  // 2. Mensagem recebida
  const data = (
    payload.data && typeof payload.data === 'object' ? payload.data : payload
  ) as Record<string, unknown>;
  const keyObj = (
    data.key && typeof data.key === 'object' ? data.key : {}
  ) as Record<string, unknown>;

  if (keyObj.fromMe === true || data.fromMe === true || payload.fromMe === true) {
    return { kind: 'ignored', reason: 'fromMe' };
  }

  const remoteJid = String(
    keyObj.remoteJid || data.from || payload.phone || payload.from || ''
  );
  if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') {
    return { kind: 'ignored', reason: 'group_or_broadcast' };
  }

  const msgObj = (
    data.message && typeof data.message === 'object' ? data.message : {}
  ) as Record<string, unknown>;
  const textObj = (
    payload.text && typeof payload.text === 'object' ? payload.text : {}
  ) as Record<string, unknown>;

  const bodyText = String(
    msgObj.conversation ||
      (msgObj.extendedTextMessage as { text?: string } | undefined)?.text ||
      textObj.message ||
      data.body ||
      payload.body ||
      payload.content ||
      ''
  ).trim();

  const phoneDigits = normalizePhoneE164Digits(remoteJid.split('@')[0]);
  if (!phoneDigits || !bodyText) {
    return { kind: 'ignored', reason: 'empty_phone_or_body' };
  }

  const externalId = String(
    keyObj.id || data.id || payload.messageId || payload.id || `wh_in_${Date.now()}`
  );
  const senderName = String(
    data.pushName || payload.senderName || payload.chatName || phoneDigits
  ).slice(0, 120);

  return {
    kind: 'inbound_message',
    externalId,
    phoneDigits,
    senderName,
    body: bodyText,
    timestampIso: new Date().toISOString(),
  };
}

const baileysProvider: WhatsAppProviderAdapter = {
  engine: 'baileys_native',
  displayName: 'WhatsApp Web Nativo (QR Code / Baileys)',

  async connect(input) {
    const snap = await connectBaileysSession({
      instanceId: input.instanceId,
      ownerUid: input.ownerUid,
      pairingPhone: input.pairingPhone?.trim() || undefined,
    });
    return {
      ok: snap.status !== 'error',
      status: snap.status,
      qrDataUrl: snap.qrDataUrl,
      pairingCode: snap.pairingCode,
      phoneNumber: snap.phoneNumber,
      pushName: snap.pushName,
      error: snap.lastError || undefined,
    };
  },

  async disconnect(ctx, opts) {
    await disconnectBaileysSession({
      instanceId: ctx.instanceId,
      ownerUid: ctx.ownerUid,
      wipeCreds: opts?.wipeCreds !== false,
    });
  },

  async getStatus(ctx) {
    const snap = getBaileysSessionSnapshot(ctx.instanceId, ctx.ownerUid);
    if (!snap) {
      return {
        ok: true,
        status: 'disconnected',
        qrDataUrl: null,
        pairingCode: null,
        phoneNumber: '',
        pushName: '',
      };
    }
    return {
      ok: snap.status !== 'error',
      status: snap.status,
      qrDataUrl: snap.qrDataUrl,
      pairingCode: snap.pairingCode,
      phoneNumber: snap.phoneNumber,
      pushName: snap.pushName,
      error: snap.lastError || undefined,
    };
  },

  async sendMessage(input) {
    return sendBaileysTextMessage({
      instanceId: input.instanceId,
      ownerUid: input.ownerUid,
      toPhoneDigits: input.toPhoneDigits,
      text: input.text,
      timeoutMs: input.timeoutMs,
    });
  },

  parseWebhook(payload) {
    return parseGenericGatewayWebhook(payload, 'baileys_native');
  },
};

function makeExternalGatewayProvider(
  engine: 'evolution_api' | 'wppconnect' | 'z_api',
  displayName: string
): WhatsAppProviderAdapter {
  return {
    engine,
    displayName,

    async connect(input) {
      const res = await connectExternalGatewaySession({
        engine,
        gatewayUrl: input.gatewayUrl || '',
        gatewayApiKey: input.gatewayApiKey || '',
        gatewayInstanceName: input.gatewayInstanceName || '',
        fetchImpl: input.fetchImpl,
      });
      return {
        ok: res.ok,
        status: res.status,
        qrDataUrl: res.qrDataUrl,
        pairingCode: res.pairingCode,
        error: res.error,
      };
    },

    async disconnect() {
      // Gateways externos mantêm controle de logout no painel próprio ou webhook.
    },

    async getStatus(ctx) {
      const res = await checkExternalGatewayStatus({
        engine,
        gatewayUrl: ctx.gatewayUrl || '',
        gatewayApiKey: ctx.gatewayApiKey || '',
        gatewayInstanceName: ctx.gatewayInstanceName || '',
        fetchImpl: ctx.fetchImpl,
      });
      return {
        ok: res.ok,
        status: res.status,
        qrDataUrl: null,
        pairingCode: null,
        error: res.error,
      };
    },

    async sendMessage(input) {
      return sendExternalGatewayMessage({
        engine,
        gatewayUrl: input.gatewayUrl || '',
        gatewayApiKey: input.gatewayApiKey || '',
        gatewayInstanceName: input.gatewayInstanceName || '',
        toPhoneDigits: input.toPhoneDigits,
        text: input.text,
        fetchImpl: input.fetchImpl,
      });
    },

    parseWebhook(payload) {
      return parseGenericGatewayWebhook(payload, engine);
    },
  };
}

const PROVIDER_REGISTRY: Record<EngineType, WhatsAppProviderAdapter> = {
  baileys_native: baileysProvider,
  evolution_api: makeExternalGatewayProvider('evolution_api', 'Evolution API v2'),
  wppconnect: makeExternalGatewayProvider('wppconnect', 'WPPConnect Gateway'),
  z_api: makeExternalGatewayProvider('z_api', 'Z-API Gateway'),
};

export function getWhatsAppProvider(engine: string): WhatsAppProviderAdapter | null {
  const clean = String(engine || '').trim() as EngineType;
  if (clean === 'baileys_native' || isExternalGatewayEngine(clean)) {
    return PROVIDER_REGISTRY[clean] || null;
  }
  return null;
}

export function listRegisteredWhatsAppProviders(): WhatsAppProviderAdapter[] {
  return Object.values(PROVIDER_REGISTRY);
}
