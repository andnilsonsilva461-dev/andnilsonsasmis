import {
  toTimestampMs,
  type AutomationLog,
  type AutomationMatchMode,
  type AutomationRule,
  type Lead,
  type MessageLog,
} from '../types';
import { normalizePhoneBR } from './spintax';

function normalizeTextForMatch(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function parseKeywords(raw: string): string[] {
  return raw
    .split(/[,;\n]/)
    .map((k) => normalizeTextForMatch(k))
    .filter(Boolean);
}

export function matchesReplyCondition(
  matchMode: AutomationMatchMode,
  keywordsRaw: string,
  incomingBody: string
): { matched: boolean; reason: string } {
  if (matchMode === 'any') {
    return { matched: true, reason: 'Qualquer resposta recebida' };
  }

  const keywords = parseKeywords(keywordsRaw);
  const text = normalizeTextForMatch(incomingBody);

  if (keywords.length === 0) {
    return { matched: false, reason: 'Nenhuma palavra-chave configurada na regra' };
  }

  if (matchMode === 'contains_any') {
    const hit = keywords.find((kw) => text.includes(kw));
    return hit
      ? { matched: true, reason: `Palavra-chave detectada: "${hit}"` }
      : { matched: false, reason: 'Nenhuma das palavras-chave encontrada' };
  }

  if (matchMode === 'contains_all') {
    const missing = keywords.filter((kw) => !text.includes(kw));
    return missing.length === 0
      ? { matched: true, reason: `Todas as palavras-chave detectadas (${keywords.join(', ')})` }
      : { matched: false, reason: `Faltando palavra-chave: "${missing[0]}"` };
  }

  // not_contains
  const blocked = keywords.find((kw) => text.includes(kw));
  return !blocked
    ? { matched: true, reason: 'Nenhuma palavra bloqueada encontrada' }
    : { matched: false, reason: `Contém termo excluído: "${blocked}"` };
}

export function isWithinBusinessHours(
  rule: Pick<AutomationRule, 'onlyBusinessHours' | 'startHour' | 'endHour'>,
  now: Date = new Date()
): boolean {
  if (!rule.onlyBusinessHours) return true;
  const day = now.getDay(); // 0=Sun, 6=Sat
  if (day === 0 || day === 6) return false;
  const hour = now.getHours();
  if (rule.startHour <= rule.endHour) {
    return hour >= rule.startHour && hour < rule.endHour;
  }
  return hour >= rule.startHour || hour < rule.endHour;
}

export function canExecuteRuleForLead(
  rule: AutomationRule,
  phone: string,
  logs: AutomationLog[],
  nowMs: number = Date.now()
): { allowed: boolean; reason: string; previousRuns: number } {
  const cleanPhone = normalizePhoneBR(phone);
  const allLogsForLead = logs.filter(
    (log) =>
      log.automationId === rule.id && normalizePhoneBR(log.phone) === cleanPhone
  );
  const ruleLogsForLead = allLogsForLead.filter((log) => log.status !== 'failed');

  const recentFailure = allLogsForLead.find((log) => {
    if (log.status !== 'failed') return false;
    const ms = toTimestampMs(log.createdAt);
    return ms > 0 && nowMs - ms < 10 * 60 * 1000;
  });
  if (recentFailure) {
    return {
      allowed: false,
      reason: 'Aguardando 10 min após falha recente',
      previousRuns: ruleLogsForLead.length,
    };
  }

  if (ruleLogsForLead.length >= rule.maxExecutionsPerLead) {
    return {
      allowed: false,
      reason: `Limite de ${rule.maxExecutionsPerLead} disparo(s) por lead atingido`,
      previousRuns: ruleLogsForLead.length,
    };
  }

  if (rule.cooldownMinutes > 0 && ruleLogsForLead.length > 0) {
    const latestMs = Math.max(
      ...ruleLogsForLead.map((l) => toTimestampMs(l.createdAt))
    );
    const elapsedMin = (nowMs - latestMs) / 60000;
    if (latestMs > 0 && elapsedMin < rule.cooldownMinutes) {
      const remaining = Math.ceil(rule.cooldownMinutes - elapsedMin);
      return {
        allowed: false,
        reason: `Em cooldown (restam ${remaining} min)`,
        previousRuns: ruleLogsForLead.length,
      };
    }
  }

  return { allowed: true, reason: 'Elegível', previousRuns: ruleLogsForLead.length };
}

export interface PendingTimeoutMatch {
  rule: AutomationRule;
  leadId: string;
  leadName: string;
  phone: string;
  company: string;
  role: string;
  instanceId: string;
  silentMinutes: number;
  lastOutboundBody: string;
}

export function findUnansweredFollowups(params: {
  rules: AutomationRule[];
  leads: Lead[];
  messages: MessageLog[];
  logs: AutomationLog[];
  nowMs?: number;
}): PendingTimeoutMatch[] {
  const nowMs = params.nowMs ?? Date.now();
  const nowDate = new Date(nowMs);
  const matches: PendingTimeoutMatch[] = [];

  // Group messages by normalized phone to determine latest message per conversation
  const latestByPhone = new Map<string, MessageLog>();
  for (const msg of params.messages) {
    if (msg.status === 'failed') continue;
    const key = normalizePhoneBR(msg.phone);
    if (!key) continue;
    const msgMs = toTimestampMs(msg.createdAt);
    const prev = latestByPhone.get(key);
    const prevMs = toTimestampMs(prev?.createdAt);
    if (!prev || msgMs >= prevMs) {
      latestByPhone.set(key, msg);
    }
  }

  const timeoutRules = params.rules.filter(
    (r) => r.enabled && r.triggerType === 'no_reply_timeout'
  );

  for (const rule of timeoutRules) {
    if (!isWithinBusinessHours(rule, nowDate)) continue;

    for (const [phone, lastMsg] of latestByPhone.entries()) {
      // Only trigger silence timeout when OUR message was the last one sent
      if (lastMsg.direction !== 'outbound') continue;
      if (rule.instanceId !== 'all' && lastMsg.instanceId !== rule.instanceId) continue;

      const lastMs = toTimestampMs(lastMsg.createdAt);
      if (lastMs <= 0) continue;

      const silentMinutes = Math.floor((nowMs - lastMs) / 60000);
      if (silentMinutes < rule.waitMinutes) continue;

      const lead = params.leads.find((l) => normalizePhoneBR(l.phone) === phone);
      if (lead) {
        if (lead.stage === 'descartado') continue;
        if (rule.targetStage !== 'todos' && lead.stage !== rule.targetStage) continue;
      } else if (rule.targetStage !== 'todos') {
        continue;
      }

      const eligibility = canExecuteRuleForLead(rule, phone, params.logs, nowMs);
      if (!eligibility.allowed) continue;

      matches.push({
        rule,
        leadId: lead?.id || lastMsg.leadId || 'direct_followup',
        leadName: lead?.name || lastMsg.leadName || phone,
        phone,
        company: lead?.company || '',
        role: lead?.role || '',
        instanceId: rule.instanceId === 'all' ? lastMsg.instanceId : rule.instanceId,
        silentMinutes,
        lastOutboundBody: lastMsg.body,
      });
    }
  }

  return matches;
}

export function formatMinutesDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) {
    const h = Math.round((minutes / 60) * 10) / 10;
    return `${h}h`;
  }
  const d = Math.round((minutes / 1440) * 10) / 10;
  return `${d} dia(s)`;
}
