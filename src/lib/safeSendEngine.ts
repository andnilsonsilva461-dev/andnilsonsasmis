import {
  classifyWhatsAppTransportError,
  isExternalGatewayEngine,
  isSupportedWhatsAppEngine,
  sendExternalGatewayMessage,
  type ClassifiedWhatsAppError,
} from './whatsappGateway.ts';
import { toTimestampMs, type LeadConsentStatus, type ProtectionLevel, type TimestampValue } from '../types.ts';

export type SendPurpose = 'campaign' | 'service_reply' | 'utility' | 'manual_inbox' | 'admin_alert' | 'test';

export interface SafeSendInstanceSnapshot {
  id: string;
  ownerUid: string;
  name: string;
  engine: string;
  status: string;
  gatewayUrl?: string;
  gatewayInstanceName?: string;
  hasAccessToken?: boolean;
  accessTokenPlain?: string;
  dailyLimit: number;
  sentToday: number;
  pausedManually?: boolean;
  restrictionReason?: string;
}

export interface SafeSendLeadSnapshot {
  id: string;
  name: string;
  phone: string;
  contactOrigin?: string;
  communicationPurpose?: string;
  consentStatus?: LeadConsentStatus | string;
  consentOrigin?: string;
  consentAt?: TimestampValue;
  optOutStatus?: boolean;
  lastInboundAt?: TimestampValue;
  serviceWindowExpiresAt?: TimestampValue;
  phoneVerified?: boolean;
}

export interface SafeSendTemplateSnapshot {
  id: string;
  name: string;
  pausedManually?: boolean;
  body: string;
}

export interface SafeSendValidationInput {
  purpose: SendPurpose;
  mode: 'real' | 'simulacao';
  toPhone: string;
  instance: SafeSendInstanceSnapshot | null;
  lead: SafeSendLeadSnapshot | null;
  optOutMatch: boolean;
  emergencyPauseAll: boolean;
  protectionLevel: ProtectionLevel;
  template?: SafeSendTemplateSnapshot | null;
  idempotencyKey: string;
  alreadySentIdempotency: boolean;
  inFlightLocked?: boolean;
  planDailyLimit: number;
  ownerSentToday: number;
  validationServiceHealthy?: boolean;
  expectedOwnerUid?: string;
  nowMs?: number;
}

export type SafeSendBlockCode =
  | 'VALIDATION_SERVICE_UNAVAILABLE'
  | 'INVALID_PHONE_NUMBER'
  | 'OPT_OUT_ACTIVE'
  | 'EMERGENCY_PAUSE_ACTIVE'
  | 'PROTECTION_CRITICAL_PAUSED'
  | 'INSTANCE_NOT_FOUND'
  | 'TENANT_ISOLATION_VIOLATION'
  | 'UNSUPPORTED_ENGINE'
  | 'INSTANCE_PAUSED_MANUALLY'
  | 'INSTANCE_DISCONNECTED'
  | 'TEMPLATE_PAUSED_MANUALLY'
  | 'INSTANCE_DAILY_LIMIT_REACHED'
  | 'PLAN_DAILY_LIMIT_REACHED'
  | 'MISSING_IDEMPOTENCY_KEY'
  | 'DUPLICATE_SEND_BLOCKED';

export interface SafeSendStepResult {
  step: number;
  name: string;
  passed: boolean;
  detail: string;
}

export interface SafeSendValidationOutcome {
  allowed: boolean;
  blockCode?: SafeSendBlockCode;
  blockReason?: string;
  normalizedPhone: string;
  effectiveDailyLimit: number;
  steps: SafeSendStepResult[];
}

export function normalizePhoneE164Digits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
}

export function isValidE164Digits(digits: string): boolean {
  if (!digits || !/^\d{10,15}$/.test(digits)) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  return true;
}

export function isWithin24hServiceWindow(
  lead: Pick<SafeSendLeadSnapshot, 'lastInboundAt' | 'serviceWindowExpiresAt'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!lead) return false;
  const expiresMs = toTimestampMs(lead.serviceWindowExpiresAt);
  if (expiresMs > 0) {
    return expiresMs > nowMs;
  }
  const inboundMs = toTimestampMs(lead.lastInboundAt);
  if (inboundMs > 0) {
    return nowMs - inboundMs < 24 * 60 * 60 * 1000;
  }
  return false;
}

export function computeExponentialBackoffMs(attempt: number, baseMs = 2000, maxMs = 120_000): number {
  const safeAttempt = Math.max(1, Math.min(10, Math.floor(attempt)));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
}

// Lock atômico em memória para impedir execução duplicada simultânea
const activeIdempotencyLocks = new Set<string>();

export function acquireSendLock(idempotencyKey: string): boolean {
  const key = String(idempotencyKey || '').trim();
  if (!key || activeIdempotencyLocks.has(key)) {
    return false;
  }
  activeIdempotencyLocks.add(key);
  return true;
}

export function releaseSendLock(idempotencyKey: string): void {
  activeIdempotencyLocks.delete(String(idempotencyKey || '').trim());
}

export function isInstanceReadyForWhatsAppSend(inst: SafeSendInstanceSnapshot | null | undefined): boolean {
  if (!inst) return false;
  if (!isSupportedWhatsAppEngine(inst.engine)) return false;
  if (inst.pausedManually) return false;
  if (inst.engine === 'baileys_native') {
    return inst.status === 'connected';
  }
  if (isExternalGatewayEngine(inst.engine)) {
    return (
      Boolean(inst.gatewayUrl) &&
      Boolean(inst.gatewayInstanceName) &&
      ['connected', 'attention'].includes(inst.status)
    );
  }
  return false;
}

export function validateAndAuthorizeOutboundSend(
  input: SafeSendValidationInput
): SafeSendValidationOutcome {
  const steps: SafeSendStepResult[] = [];
  const normalizedPhone = normalizePhoneE164Digits(input.toPhone);

  const fail = (
    step: number,
    name: string,
    blockCode: SafeSendBlockCode,
    blockReason: string
  ): SafeSendValidationOutcome => {
    steps.push({ step, name, passed: false, detail: blockReason });
    return {
      allowed: false,
      blockCode,
      blockReason,
      normalizedPhone,
      effectiveDailyLimit: 0,
      steps,
    };
  };

  try {
    // Etapa 1: Fail-closed & validação de número
    if (input.validationServiceHealthy === false) {
      return fail(
        1,
        'Integridade do serviço de validação (fail-closed)',
        'VALIDATION_SERVICE_UNAVAILABLE',
        'Serviço de validação indisponível (fail-closed: envio bloqueado por segurança).'
      );
    }
    if (!isValidE164Digits(normalizedPhone) || input.lead?.consentStatus === 'invalid_number') {
      return fail(
        1,
        'Validação do telefone',
        'INVALID_PHONE_NUMBER',
        'Número de telefone inválido ou malformado (informe DDI/DDD + número).'
      );
    }
    steps.push({
      step: 1,
      name: 'Validação do telefone',
      passed: true,
      detail: `Número válido (${normalizedPhone}).`,
    });

    // Etapa 2: Bloqueio persistente de opt-out / contato descartado
    if (
      input.optOutMatch ||
      input.lead?.optOutStatus === true ||
      input.lead?.consentStatus === 'opted_out'
    ) {
      return fail(
        2,
        'Verificação de opt-out persistente',
        'OPT_OUT_ACTIVE',
        'Contato consta na lista de opt-out / descadastramento. Envio bloqueado.'
      );
    }
    steps.push({
      step: 2,
      name: 'Verificação de opt-out',
      passed: true,
      detail: 'Sem solicitação de descadastramento.',
    });

    // Etapa 3: Parada de emergência e proteção automática
    if (input.emergencyPauseAll) {
      return fail(
        3,
        'Parada global de emergência',
        'EMERGENCY_PAUSE_ACTIVE',
        'Parada de emergência PAUSAR TODOS OS ENVIOS está ativa. Nenhum envio permitido.'
      );
    }
    if (input.protectionLevel === 'critical') {
      return fail(
        3,
        'Proteção automática crítica',
        'PROTECTION_CRITICAL_PAUSED',
        'Proteção automática em nível CRÍTICO devido a erros recentes. Envios pausados.'
      );
    }
    steps.push({
      step: 3,
      name: 'Controles globais de segurança',
      passed: true,
      detail: 'Sem bloqueio de emergência ou proteção crítica ativa.',
    });

    // Etapa 4: Isolamento por cliente, existência e conexão da sessão WhatsApp
    if (!input.instance) {
      return fail(
        4,
        'Conexão WhatsApp',
        'INSTANCE_NOT_FOUND',
        'Conexão WhatsApp selecionada não encontrada.'
      );
    }
    if (input.expectedOwnerUid && input.instance.ownerUid !== input.expectedOwnerUid) {
      return fail(
        4,
        'Isolamento entre clientes',
        'TENANT_ISOLATION_VIOLATION',
        'Acesso negado: conexão WhatsApp pertence a outro cliente.'
      );
    }
    if (!isSupportedWhatsAppEngine(input.instance.engine)) {
      return fail(
        4,
        'Provedor WhatsApp suportado',
        'UNSUPPORTED_ENGINE',
        `Provedor "${input.instance.engine}" não suportado.`
      );
    }
    if (input.instance.pausedManually) {
      return fail(
        4,
        'Pausa individual da conexão',
        'INSTANCE_PAUSED_MANUALLY',
        `Conexão "${input.instance.name}" está pausada manualmente.`
      );
    }
    if (input.mode === 'real' && !isInstanceReadyForWhatsAppSend(input.instance)) {
      return fail(
        4,
        'Monitoramento de sessão conectada',
        'INSTANCE_DISCONNECTED',
        `Sessão WhatsApp "${input.instance.name}" está desconectada ou não configurada (${input.instance.status}).`
      );
    }
    steps.push({
      step: 4,
      name: 'Sessão e isolamento do cliente',
      passed: true,
      detail: `Sessão ${input.instance.engine} isolada e pronta (${input.instance.status}).`,
    });

    // Etapa 5: Modelo pausado manualmente (se informado)
    if (input.template?.pausedManually) {
      return fail(
        5,
        'Status do modelo de envio',
        'TEMPLATE_PAUSED_MANUALLY',
        `Modelo "${input.template.name}" está pausado manualmente.`
      );
    }
    steps.push({
      step: 5,
      name: 'Modelo de envio',
      passed: true,
      detail: input.template ? `Modelo "${input.template.name}" ativo.` : 'Envio direto / agente IA.',
    });

    // Etapa 6: Limite diário da conexão e do plano
    const effectiveDailyLimit = Math.max(1, input.instance.dailyLimit || 250);
    if (input.mode === 'real' && input.instance.sentToday >= effectiveDailyLimit) {
      return fail(
        6,
        'Limite diário da conexão',
        'INSTANCE_DAILY_LIMIT_REACHED',
        `Limite diário da conexão "${input.instance.name}" atingido (${input.instance.sentToday}/${effectiveDailyLimit}).`
      );
    }
    if (input.mode === 'real' && input.ownerSentToday >= input.planDailyLimit) {
      return fail(
        6,
        'Limite diário do plano',
        'PLAN_DAILY_LIMIT_REACHED',
        `Limite diário do workspace atingido (${input.ownerSentToday}/${input.planDailyLimit}).`
      );
    }
    steps.push({
      step: 6,
      name: 'Limites diários de estabilidade',
      passed: true,
      detail: `Uso atual ${input.instance.sentToday}/${effectiveDailyLimit}.`,
    });

    // Etapa 7: Idempotência e proteção contra duplicidade/concorrência
    if (!String(input.idempotencyKey || '').trim()) {
      return fail(
        7,
        'Chave de idempotência',
        'MISSING_IDEMPOTENCY_KEY',
        'Chave de idempotência obrigatória ausente.'
      );
    }
    if (
      input.alreadySentIdempotency ||
      input.inFlightLocked ||
      activeIdempotencyLocks.has(input.idempotencyKey)
    ) {
      return fail(
        7,
        'Prevenção de duplicidade',
        'DUPLICATE_SEND_BLOCKED',
        'Mensagem duplicada detectada e bloqueada pela chave de idempotência.'
      );
    }
    steps.push({
      step: 7,
      name: 'Prevenção de mensagens duplicadas',
      passed: true,
      detail: 'Chave de idempotência validada sem duplicidade.',
    });

    return {
      allowed: true,
      normalizedPhone,
      effectiveDailyLimit,
      steps,
    };
  } catch (err) {
    return fail(
      1,
      'Fail-closed de segurança',
      'VALIDATION_SERVICE_UNAVAILABLE',
      err instanceof Error ? `Falha segura na validação: ${err.message}` : 'Falha segura na validação.'
    );
  }
}

export type WhatsAppTransportDispatchFn = (params: {
  instance: SafeSendInstanceSnapshot;
  toPhoneDigits: string;
  text: string;
}) => Promise<{
  ok: boolean;
  externalMessageId: string;
  error?: string;
  httpStatus?: number;
  classifiedError?: ClassifiedWhatsAppError;
}>;

export interface SafeExecuteWhatsAppSendParams {
  validationInput: SafeSendValidationInput;
  text: string;
  dispatchFn?: WhatsAppTransportDispatchFn;
  fetchImpl?: typeof fetch;
}

export interface SafeExecuteSendResult {
  ok: boolean;
  status: 'sent' | 'failed' | 'blocked';
  externalMessageId: string;
  validation: SafeSendValidationOutcome;
  error?: string;
  classifiedError?: ClassifiedWhatsAppError;
  retryable: boolean;
  recommendedBackoffMs: number;
  triggersAutoPause: boolean;
}

export async function executeSafeWhatsAppSend(
  params: SafeExecuteWhatsAppSendParams
): Promise<SafeExecuteSendResult> {
  const validation = validateAndAuthorizeOutboundSend(params.validationInput);
  if (!validation.allowed) {
    return {
      ok: false,
      status: 'blocked',
      externalMessageId: '',
      validation,
      error: validation.blockReason || 'Envio bloqueado pelos controles de segurança.',
      retryable: false,
      recommendedBackoffMs: 0,
      triggersAutoPause: false,
    };
  }

  const cleanText = String(params.text || '').trim();
  if (!cleanText) {
    return {
      ok: false,
      status: 'blocked',
      externalMessageId: '',
      validation,
      error: 'Texto da mensagem vazio.',
      retryable: false,
      recommendedBackoffMs: 0,
      triggersAutoPause: false,
    };
  }

  const lockKey = params.validationInput.idempotencyKey;
  if (!acquireSendLock(lockKey)) {
    return {
      ok: false,
      status: 'blocked',
      externalMessageId: '',
      validation: {
        ...validation,
        allowed: false,
        blockCode: 'DUPLICATE_SEND_BLOCKED',
        blockReason: 'Execução simultânea/duplicada bloqueada por lock atômico.',
      },
      error: 'Execução simultânea/duplicada bloqueada por lock atômico.',
      retryable: false,
      recommendedBackoffMs: 0,
      triggersAutoPause: false,
    };
  }

  try {
    if (params.validationInput.mode === 'simulacao') {
      return {
        ok: true,
        status: 'sent',
        externalMessageId: `sim_wa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        validation: {
          ...validation,
          steps: [
            ...validation.steps,
            {
              step: 8,
              name: 'Simulação controlada',
              passed: true,
              detail: 'Validado em modo simulação sem disparar ao provedor externo.',
            },
          ],
        },
        retryable: false,
        recommendedBackoffMs: 0,
        triggersAutoPause: false,
      };
    }

    const instance = params.validationInput.instance!;
    let dispatchResult: {
      ok: boolean;
      externalMessageId: string;
      error?: string;
      httpStatus?: number;
      classifiedError?: ClassifiedWhatsAppError;
    };

    if (params.dispatchFn) {
      dispatchResult = await params.dispatchFn({
        instance,
        toPhoneDigits: validation.normalizedPhone,
        text: cleanText,
      });
    } else if (isExternalGatewayEngine(instance.engine)) {
      dispatchResult = await sendExternalGatewayMessage({
        engine: instance.engine as 'evolution_api' | 'wppconnect' | 'z_api',
        gatewayUrl: instance.gatewayUrl || '',
        gatewayApiKey: instance.accessTokenPlain || '',
        gatewayInstanceName: instance.gatewayInstanceName || '',
        toPhoneDigits: validation.normalizedPhone,
        text: cleanText,
        fetchImpl: params.fetchImpl,
      });
    } else {
      dispatchResult = {
        ok: false,
        externalMessageId: '',
        error: 'Executor de sessão Baileys não injetado para este envio.',
      };
    }

    if (dispatchResult.ok) {
      return {
        ok: true,
        status: 'sent',
        externalMessageId: dispatchResult.externalMessageId || `wa_${Date.now().toString(36)}`,
        validation: {
          ...validation,
          steps: [
            ...validation.steps,
            {
              step: 8,
              name: `Envio via ${instance.engine}`,
              passed: true,
              detail: `Mensagem enviada com sucesso (ID: ${dispatchResult.externalMessageId}).`,
            },
          ],
        },
        retryable: false,
        recommendedBackoffMs: 0,
        triggersAutoPause: false,
      };
    }

    const classified =
      dispatchResult.classifiedError ||
      classifyWhatsAppTransportError(dispatchResult.error, dispatchResult.httpStatus || 0);

    return {
      ok: false,
      status: 'failed',
      externalMessageId: '',
      validation: {
        ...validation,
        steps: [
          ...validation.steps,
          {
            step: 8,
            name: `Resposta ${instance.engine}`,
            passed: false,
            detail: classified.message,
          },
        ],
      },
      error: classified.message,
      classifiedError: classified,
      retryable: classified.temporary,
      recommendedBackoffMs: classified.temporary ? computeExponentialBackoffMs(1) : 0,
      triggersAutoPause: classified.triggersAutoPause,
    };
  } finally {
    releaseSendLock(lockKey);
  }
}
