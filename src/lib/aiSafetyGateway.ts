import type { SafeSendInstanceSnapshot, SafeSendLeadSnapshot } from './safeSendEngine.ts';
import type { ProtectionLevel } from '../types.ts';

export interface AIGatewayCheckInput {
  inboundVerified: boolean;
  emergencyPauseAll: boolean;
  protectionLevel: ProtectionLevel;
  agentEnabled: boolean;
  agentPausedManually: boolean;
  sessionStatus: string;
  humanTakeoverActive: boolean;
  optOutRequestedOrActive: boolean;
  lead: SafeSendLeadSnapshot | null;
  instance: SafeSendInstanceSnapshot | null;
  proposedReplyText: string;
  recentOutboundBodies: string[];
  allowPriceDisclosure: boolean;
  standardPrice?: number;
  maxDiscountPercent?: number;
  nowMs?: number;
}

export type AIGatewayBlockReasonCode =
  | 'INBOUND_NOT_VERIFIED'
  | 'EMERGENCY_PAUSE_ACTIVE'
  | 'PROTECTION_CRITICAL'
  | 'AGENT_PAUSED_OR_DISABLED'
  | 'HUMAN_TAKEOVER_ACTIVE'
  | 'SESSION_AWAITING_AUTHORIZATION'
  | 'OPT_OUT_DETECTED'
  | 'LOOP_REPETITION_DETECTED'
  | 'UNAUTHORIZED_PRICE_DISCLOSURE'
  | 'UNAUTHORIZED_PROMISE_OR_DISCOUNT';

export interface AIGatewayDecision {
  allowed: boolean;
  reasonCode?: AIGatewayBlockReasonCode;
  reason?: string;
  mustTriggerHumanNotice: boolean;
}

const OPT_OUT_TEXT_REGEX =
  /\b(parar|pare|sair|stop|unsubscribe|remover|descadastrar|nao quero mais|não quero mais|pare de mandar)\b/i;

const PRICE_MENTION_REGEX =
  /(R\$\s*\d|\b\d{2,5}\s*(reais|brl)\b|\bparcela(do|mos|mento)?\b|\bdesconto de\s*\d+%)/i;

const UNAUTHORIZED_PROMISE_REGEX =
  /(garantimos\s+(retorno|resultado|lucro|venda)|100%\s+garantido|gr[aá]tis\s+por\s+tempo\s+ilimitado|prometo\s+que)/i;

export function detectsOptOutIntent(text: string): boolean {
  return OPT_OUT_TEXT_REGEX.test(String(text || '').trim());
}

function normalizeForLoopCheck(text: string): string {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function evaluateAIMessageSafetyGate(input: AIGatewayCheckInput): AIGatewayDecision {
  // 1. Mensagem recebida precisa ter origem válida da conexão WhatsApp
  if (!input.inboundVerified) {
    return {
      allowed: false,
      reasonCode: 'INBOUND_NOT_VERIFIED',
      reason: 'Origem da mensagem recebida não confirmada pela conexão WhatsApp.',
      mustTriggerHumanNotice: false,
    };
  }

  // 2. Pausa global de emergência ou proteção crítica
  if (input.emergencyPauseAll) {
    return {
      allowed: false,
      reasonCode: 'EMERGENCY_PAUSE_ACTIVE',
      reason: 'Parada global PAUSAR TODOS OS ENVIOS está ativa.',
      mustTriggerHumanNotice: false,
    };
  }
  if (input.protectionLevel === 'critical') {
    return {
      allowed: false,
      reasonCode: 'PROTECTION_CRITICAL',
      reason: 'Proteção automática em nível crítico suspendeu respostas automáticas.',
      mustTriggerHumanNotice: false,
    };
  }

  // 3. Opt-out / desinteresse explícito
  if (
    input.optOutRequestedOrActive ||
    input.lead?.optOutStatus ||
    input.lead?.consentStatus === 'opted_out'
  ) {
    return {
      allowed: false,
      reasonCode: 'OPT_OUT_DETECTED',
      reason: 'Contato solicitou parada / opt-out. IA impedida de responder.',
      mustTriggerHumanNotice: false,
    };
  }

  // 4. Atendimento humano assumido bloqueia IA imediatamente
  if (
    input.humanTakeoverActive ||
    input.sessionStatus === 'human_takeover' ||
    input.sessionStatus === 'transferred'
  ) {
    return {
      allowed: false,
      reasonCode: 'HUMAN_TAKEOVER_ACTIVE',
      reason: 'Conversa assumida por atendente humano. Respostas da IA bloqueadas.',
      mustTriggerHumanNotice: false,
    };
  }

  // 5. Sessão pausada, encerrada, agente pausado individualmente ou aguardando aprovação humana
  if (input.sessionStatus === 'awaiting_authorization') {
    return {
      allowed: false,
      reasonCode: 'SESSION_AWAITING_AUTHORIZATION',
      reason: 'Lead aguardando autorização do administrador em Avisos.',
      mustTriggerHumanNotice: true,
    };
  }
  if (
    !input.agentEnabled ||
    input.agentPausedManually ||
    input.sessionStatus === 'paused' ||
    input.sessionStatus === 'closed' ||
    input.sessionStatus === 'opted_out'
  ) {
    return {
      allowed: false,
      reasonCode: 'AGENT_PAUSED_OR_DISABLED',
      reason: `Agente de IA pausado ou desativado para esta conversa (${input.sessionStatus}).`,
      mustTriggerHumanNotice: false,
    };
  }

  // 6. Proteção contra loops repetitivos
  const proposedNorm = normalizeForLoopCheck(input.proposedReplyText);
  if (proposedNorm) {
    const repeated = input.recentOutboundBodies
      .slice(0, 3)
      .some((b) => normalizeForLoopCheck(b) === proposedNorm);
    if (repeated) {
      return {
        allowed: false,
        reasonCode: 'LOOP_REPETITION_DETECTED',
        reason: 'Resposta idêntica recente detectada (proteção anti-loop da IA).',
        mustTriggerHumanNotice: false,
      };
    }
  }

  // 7. Bloqueio de preço não autorizado
  if (!input.allowPriceDisclosure && PRICE_MENTION_REGEX.test(input.proposedReplyText)) {
    return {
      allowed: false,
      reasonCode: 'UNAUTHORIZED_PRICE_DISCLOSURE',
      reason:
        'Texto da IA menciona valores ou descontos sem autorização explícita configurada para este lead.',
      mustTriggerHumanNotice: true,
    };
  }

  // 8. Bloqueio de promessas comerciais proibidas
  if (UNAUTHORIZED_PROMISE_REGEX.test(input.proposedReplyText)) {
    return {
      allowed: false,
      reasonCode: 'UNAUTHORIZED_PROMISE_OR_DISCOUNT',
      reason: 'Promessa comercial não permitida detectada e bloqueada pelo AI Safety Gateway.',
      mustTriggerHumanNotice: true,
    };
  }

  return {
    allowed: true,
    mustTriggerHumanNotice: false,
  };
}
