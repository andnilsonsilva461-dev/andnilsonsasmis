import { normalizePhoneE164Digits } from './safeSendEngine.ts';

export const SUPPORTED_WHATSAPP_ENGINES = [
  'baileys_native',
  'evolution_api',
  'wppconnect',
  'z_api',
] as const;

export type SupportedWhatsAppEngine = (typeof SUPPORTED_WHATSAPP_ENGINES)[number];

export function isSupportedWhatsAppEngine(engine: string): engine is SupportedWhatsAppEngine {
  return (SUPPORTED_WHATSAPP_ENGINES as readonly string[]).includes(
    String(engine || '').trim()
  );
}

export function isExternalGatewayEngine(engine: string): boolean {
  return ['evolution_api', 'wppconnect', 'z_api'].includes(String(engine || '').trim());
}

export type WhatsAppErrorCategory =
  | 'auth_logged_out'
  | 'disconnected'
  | 'connection_timeout'
  | 'rate_limited'
  | 'invalid_recipient'
  | 'network_error'
  | 'gateway_error'
  | 'unknown_error';

export interface ClassifiedWhatsAppError {
  category: WhatsAppErrorCategory;
  temporary: boolean;
  triggersAutoPause: boolean;
  requiresReconnect: boolean;
  message: string;
}

export function validateExternalGatewayUrl(rawUrl: string): { ok: true; cleanUrl: string } | { ok: false; error: string } {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'URL do gateway não informada.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'URL do gateway inválida. Informe http:// ou https:// válido.' };
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, error: 'Protocolo inválido: utilize apenas http:// ou https://.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.endsWith('.internal') ||
    host.endsWith('.local') ||
    /^169\.254\./.test(host)
  ) {
    return {
      ok: false,
      error: 'URL de gateway bloqueada por segurança (endereços locais ou de metadados não são permitidos).',
    };
  }

  return { ok: true, cleanUrl: trimmed };
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 12000,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function classifyWhatsAppTransportError(
  errOrMessage: unknown,
  httpStatus = 0
): ClassifiedWhatsAppError {
  const raw =
    errOrMessage instanceof Error
      ? errOrMessage.message
      : typeof errOrMessage === 'string'
        ? errOrMessage
        : String(errOrMessage || 'Erro desconhecido no envio.');
  const lower = raw.toLowerCase();

  if (
    lower.includes('logged out') ||
    lower.includes('loggedout') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid token') ||
    lower.includes('401') ||
    httpStatus === 401 ||
    httpStatus === 403
  ) {
    return {
      category: 'auth_logged_out',
      temporary: false,
      triggersAutoPause: true,
      requiresReconnect: true,
      message: raw.slice(0, 320),
    };
  }

  if (
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('blocked') ||
    lower.includes('spam') ||
    httpStatus === 429
  ) {
    return {
      category: 'rate_limited',
      temporary: true,
      triggersAutoPause: true,
      requiresReconnect: false,
      message: raw.slice(0, 320),
    };
  }

  if (
    lower.includes('disconnected') ||
    lower.includes('not connected') ||
    lower.includes('connection closed') ||
    lower.includes('session not') ||
    lower.includes('qrcode') ||
    lower.includes('offline')
  ) {
    return {
      category: 'disconnected',
      temporary: false,
      triggersAutoPause: true,
      requiresReconnect: true,
      message: raw.slice(0, 320),
    };
  }

  if (
    lower.includes('abort') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout') ||
    httpStatus === 408 ||
    httpStatus === 504
  ) {
    return {
      category: 'connection_timeout',
      temporary: true,
      triggersAutoPause: false,
      requiresReconnect: false,
      message: 'Tempo limite excedido ao aguardar resposta da conexão WhatsApp.',
    };
  }

  if (
    lower.includes('not exists') ||
    lower.includes('not registered') ||
    lower.includes('invalid number') ||
    lower.includes('jid') && lower.includes('invalid')
  ) {
    return {
      category: 'invalid_recipient',
      temporary: false,
      triggersAutoPause: false,
      requiresReconnect: false,
      message: raw.slice(0, 320),
    };
  }

  if (
    lower.includes('econnreset') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed') ||
    httpStatus >= 500
  ) {
    return {
      category: 'network_error',
      temporary: true,
      triggersAutoPause: false,
      requiresReconnect: false,
      message: raw.slice(0, 320),
    };
  }

  return {
    category: 'gateway_error',
    temporary: false,
    triggersAutoPause: false,
    requiresReconnect: false,
    message: raw.slice(0, 320),
  };
}

export interface GatewayConnectResult {
  ok: boolean;
  status: 'connected' | 'qr_ready' | 'connecting' | 'disconnected' | 'error';
  qrDataUrl: string | null;
  pairingCode: string | null;
  error?: string;
}

export interface GatewaySendResult {
  ok: boolean;
  externalMessageId: string;
  error?: string;
  httpStatus?: number;
  classifiedError?: ClassifiedWhatsAppError;
}

function normalizeQrToDataUrl(rawQr: unknown): string | null {
  if (typeof rawQr !== 'string' || !rawQr.trim()) return null;
  const trimmed = rawQr.trim();
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (/^[A-Za-z0-9+/=]{80,}$/.test(trimmed)) {
    return `data:image/png;base64,${trimmed}`;
  }
  return null;
}

export async function connectExternalGatewaySession(params: {
  engine: 'evolution_api' | 'wppconnect' | 'z_api';
  gatewayUrl: string;
  gatewayApiKey: string;
  gatewayInstanceName: string;
  fetchImpl?: typeof fetch;
}): Promise<GatewayConnectResult> {
  const urlCheck = validateExternalGatewayUrl(params.gatewayUrl);
  if (!urlCheck.ok) {
    return { ok: false, status: 'error', qrDataUrl: null, pairingCode: null, error: urlCheck.error };
  }
  const baseUrl = urlCheck.cleanUrl;
  const instName = encodeURIComponent(params.gatewayInstanceName.trim());
  const apiKey = params.gatewayApiKey.trim();
  const fetchFn = params.fetchImpl || fetch;

  try {
    if (params.engine === 'evolution_api') {
      const res = await fetchWithTimeout(
        `${baseUrl}/instance/connect/${instName}`,
        {
          method: 'GET',
          headers: {
            ...(apiKey ? { apikey: apiKey } : {}),
            'Content-Type': 'application/json',
          },
        },
        12000,
        fetchFn
      );
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        return {
          ok: false,
          status: 'error',
          qrDataUrl: null,
          pairingCode: null,
          error: String(data.message || data.error || `HTTP ${res.status} Evolution API`),
        };
      }
      const qr = normalizeQrToDataUrl(data.base64 || data.qrcode || (data.qrcode as { base64?: string } | undefined)?.base64);
      const pairingCode = typeof data.pairingCode === 'string' ? data.pairingCode : null;
      const state = String((data.instance as { state?: string } | undefined)?.state || data.state || '').toLowerCase();
      if (state === 'open' || state === 'connected') {
        return { ok: true, status: 'connected', qrDataUrl: null, pairingCode: null };
      }
      return {
        ok: true,
        status: qr || pairingCode ? 'qr_ready' : 'connecting',
        qrDataUrl: qr,
        pairingCode,
      };
    }

    if (params.engine === 'wppconnect') {
      const res = await fetchWithTimeout(
        `${baseUrl}/api/${instName}/start-session`,
        {
          method: 'POST',
          headers: {
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ waitQrCode: true }),
        },
        12000,
        fetchFn
      );
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        return {
          ok: false,
          status: 'error',
          qrDataUrl: null,
          pairingCode: null,
          error: String(data.message || data.error || `HTTP ${res.status} WPPConnect`),
        };
      }
      const qr = normalizeQrToDataUrl(data.qrcode || data.urlcode);
      const statusStr = String(data.status || '').toUpperCase();
      if (statusStr === 'CONNECTED') {
        return { ok: true, status: 'connected', qrDataUrl: null, pairingCode: null };
      }
      return {
        ok: true,
        status: qr ? 'qr_ready' : 'connecting',
        qrDataUrl: qr,
        pairingCode: null,
      };
    }

    // Z-API
    const res = await fetchWithTimeout(
      `${baseUrl}/instances/${instName}/token/${encodeURIComponent(apiKey)}/qr-code/image`,
      {
        method: 'GET',
        headers: {
          ...(apiKey ? { 'Client-Token': apiKey } : {}),
        },
      },
      12000,
      fetchFn
    );
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: 'error',
        qrDataUrl: null,
        pairingCode: null,
        error: String(data.message || data.error || `HTTP ${res.status} Z-API`),
      };
    }
    if (data.connected === true) {
      return { ok: true, status: 'connected', qrDataUrl: null, pairingCode: null };
    }
    const qr = normalizeQrToDataUrl(data.value || data.qrcode);
    return {
      ok: true,
      status: qr ? 'qr_ready' : 'connecting',
      qrDataUrl: qr,
      pairingCode: null,
    };
  } catch (err) {
    const classified = classifyWhatsAppTransportError(err);
    return {
      ok: false,
      status: 'error',
      qrDataUrl: null,
      pairingCode: null,
      error: classified.message,
    };
  }
}

export async function checkExternalGatewayStatus(params: {
  engine: 'evolution_api' | 'wppconnect' | 'z_api';
  gatewayUrl: string;
  gatewayApiKey: string;
  gatewayInstanceName: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: 'connected' | 'disconnected' | 'qr_ready' | 'connecting' | 'error'; error?: string }> {
  const urlCheck = validateExternalGatewayUrl(params.gatewayUrl);
  if (!urlCheck.ok) {
    return { ok: false, status: 'error', error: urlCheck.error };
  }
  const baseUrl = urlCheck.cleanUrl;
  const instName = encodeURIComponent(params.gatewayInstanceName.trim());
  const apiKey = params.gatewayApiKey.trim();
  const fetchFn = params.fetchImpl || fetch;

  try {
    if (params.engine === 'evolution_api') {
      const res = await fetchWithTimeout(
        `${baseUrl}/instance/connectionState/${instName}`,
        {
          method: 'GET',
          headers: { ...(apiKey ? { apikey: apiKey } : {}) },
        },
        10000,
        fetchFn
      );
      const data = (await res.json().catch(() => ({}))) as { instance?: { state?: string }; state?: string };
      if (!res.ok) {
        return { ok: false, status: 'error', error: `HTTP ${res.status} ao consultar Evolution API.` };
      }
      const st = String(data.instance?.state || data.state || '').toLowerCase();
      if (st === 'open' || st === 'connected') return { ok: true, status: 'connected' };
      if (st === 'connecting') return { ok: true, status: 'connecting' };
      return { ok: true, status: 'disconnected' };
    }

    if (params.engine === 'wppconnect') {
      const res = await fetchWithTimeout(
        `${baseUrl}/api/${instName}/check-connection-session`,
        {
          method: 'GET',
          headers: { ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        },
        10000,
        fetchFn
      );
      const data = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string };
      if (!res.ok) {
        return { ok: false, status: 'error', error: `HTTP ${res.status} ao consultar WPPConnect.` };
      }
      if (data.status === true || String(data.message || '').toLowerCase() === 'connected') {
        return { ok: true, status: 'connected' };
      }
      return { ok: true, status: 'disconnected' };
    }

    const res = await fetchWithTimeout(
      `${baseUrl}/instances/${instName}/token/${encodeURIComponent(apiKey)}/status`,
      {
        method: 'GET',
        headers: { ...(apiKey ? { 'Client-Token': apiKey } : {}) },
      },
      10000,
      fetchFn
    );
    const data = (await res.json().catch(() => ({}))) as { connected?: boolean; smartphoneConnected?: boolean };
    if (!res.ok) {
      return { ok: false, status: 'error', error: `HTTP ${res.status} ao consultar Z-API.` };
    }
    return {
      ok: true,
      status: data.connected || data.smartphoneConnected ? 'connected' : 'disconnected',
    };
  } catch (err) {
    const classified = classifyWhatsAppTransportError(err);
    return { ok: false, status: 'error', error: classified.message };
  }
}

export async function sendExternalGatewayMessage(params: {
  engine: 'evolution_api' | 'wppconnect' | 'z_api';
  gatewayUrl: string;
  gatewayApiKey: string;
  gatewayInstanceName: string;
  toPhoneDigits: string;
  text: string;
  fetchImpl?: typeof fetch;
}): Promise<GatewaySendResult> {
  const urlCheck = validateExternalGatewayUrl(params.gatewayUrl);
  if (!urlCheck.ok) {
    return {
      ok: false,
      externalMessageId: '',
      error: urlCheck.error,
      classifiedError: classifyWhatsAppTransportError(urlCheck.error, 400),
    };
  }
  const baseUrl = urlCheck.cleanUrl;
  const instName = encodeURIComponent(params.gatewayInstanceName.trim());
  const apiKey = params.gatewayApiKey.trim();
  const cleanDigits = normalizePhoneE164Digits(params.toPhoneDigits);
  const cleanText = params.text.trim();
  const fetchFn = params.fetchImpl || fetch;

  try {
    let url = '';
    let headers: Record<string, string> = { 'Content-Type': 'application/json' };
    let bodyObj: Record<string, unknown> = {};

    if (params.engine === 'evolution_api') {
      url = `${baseUrl}/message/sendText/${instName}`;
      if (apiKey) headers.apikey = apiKey;
      // Nenhuma simulação de presença/digitação (delay artificial ou presence) é enviada.
      bodyObj = { number: cleanDigits, text: cleanText };
    } else if (params.engine === 'wppconnect') {
      url = `${baseUrl}/api/${instName}/send-message`;
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      bodyObj = { phone: cleanDigits, message: cleanText, isGroup: false };
    } else {
      url = `${baseUrl}/instances/${instName}/token/${encodeURIComponent(apiKey)}/send-text`;
      if (apiKey) headers['Client-Token'] = apiKey;
      bodyObj = { phone: cleanDigits, message: cleanText };
    }

    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyObj),
      },
      12000,
      fetchFn
    );

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const msg = String(data.message || data.error || `HTTP ${res.status} ao enviar pelo gateway.`);
      return {
        ok: false,
        externalMessageId: '',
        httpStatus: res.status,
        error: msg,
        classifiedError: classifyWhatsAppTransportError(msg, res.status),
      };
    }

    const msgId = String(
      (data.key as { id?: string } | undefined)?.id ||
        data.messageId ||
        data.zaapId ||
        data.id ||
        `gw_${Date.now().toString(36)}`
    );

    return {
      ok: true,
      externalMessageId: msgId,
      httpStatus: res.status,
    };
  } catch (err) {
    const classified = classifyWhatsAppTransportError(err);
    return {
      ok: false,
      externalMessageId: '',
      error: classified.message,
      classifiedError: classified,
    };
  }
}
