import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiAgents,
  aiAgentErrorLogs,
  aiLeadSessions,
  campaignQueueItems,
  campaigns,
  leads,
  messageLogs,
  messageTemplates,
  optOutRegistry,
  securityAuditLogs,
  securityControls,
  securityIncidents,
  users,
  webhookEvents,
  whatsappInstances,
} from './schema.ts';
import {
  decryptSecret,
  encryptSecret,
  generateWebhookVerifyToken,
  maskSecret,
} from '../lib/cryptoVault.ts';
import { detectsOptOutIntent } from '../lib/aiSafetyGateway.ts';
import { normalizePhoneE164Digits } from '../lib/safeSendEngine.ts';
import {
  isExternalGatewayEngine,
  isSupportedWhatsAppEngine,
} from '../lib/whatsappGateway.ts';
import type {
  AuditReportData,
  ProtectionLevel,
  SecurityOverviewData,
  WhatsAppInstance,
} from '../types.ts';

function makeSecId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export const INTERNAL_RISK_DISCLAIMER =
  'Índice interno de estabilidade operacional baseado em falhas de envio e quedas de conexão.';

export const PUBLIC_SCRAPING_ORIGINS = [
  'google_maps',
  'instagram',
  'site',
  'importacao_csv',
] as const;

export function isPublicScrapingOrigin(origin: string): boolean {
  return (PUBLIC_SCRAPING_ORIGINS as readonly string[]).includes(
    String(origin || '').trim().toLowerCase()
  );
}

export function sanitizeInstanceForClient(
  row: typeof whatsappInstances.$inferSelect
): WhatsAppInstance {
  const hasAccessToken = Boolean(row.accessTokenEncrypted || row.gatewayApiKey);
  const maskedToken = row.accessTokenEncrypted
    ? maskSecret(row.accessTokenEncrypted)
    : row.gatewayApiKey
      ? maskSecret(row.gatewayApiKey)
      : '';

  return {
    id: row.id,
    ownerUid: row.ownerUid,
    name: row.name,
    engine: row.engine as WhatsAppInstance['engine'],
    status: (row.pausedManually ? 'suspended' : row.status) as WhatsAppInstance['status'],
    phoneNumber: row.phoneNumber,
    pushName: row.pushName || row.displayName || '',
    gatewayUrl: row.gatewayUrl,
    gatewayApiKey: '', // NUNCA expor chave/token em texto puro no cliente
    gatewayInstanceName: row.gatewayInstanceName,
    providerName:
      row.providerName ||
      (row.engine === 'baileys_native'
        ? 'Baileys Web'
        : row.engine === 'evolution_api'
          ? 'Evolution API'
          : row.engine === 'wppconnect'
            ? 'WPPConnect'
            : row.engine === 'z_api'
              ? 'Z-API'
              : 'WhatsApp'),
    businessAccountId: row.businessAccountId || '',
    displayName: row.displayName || row.pushName || row.name,
    restrictionReason: row.restrictionReason || '',
    pausedManually: Boolean(row.pausedManually),
    webhookVerifyToken: row.webhookVerifyToken || '',
    hasAccessToken,
    tokenMasked: maskedToken,
    hasAppSecret: Boolean(row.appSecretEncrypted),
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    dailyLimit: row.dailyLimit,
    sentToday: row.sentToday,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function getDecryptedInstanceSecrets(row: typeof whatsappInstances.$inferSelect) {
  let accessToken = '';
  if (row.accessTokenEncrypted) {
    try {
      accessToken = decryptSecret(row.accessTokenEncrypted);
    } catch {
      accessToken = '';
    }
  } else if (row.gatewayApiKey) {
    try {
      accessToken = decryptSecret(row.gatewayApiKey);
    } catch {
      accessToken = row.gatewayApiKey;
    }
  }

  let appSecret = '';
  if (row.appSecretEncrypted) {
    try {
      appSecret = decryptSecret(row.appSecretEncrypted);
    } catch {
      appSecret = '';
    }
  }

  return {
    accessToken,
    appSecret,
  };
}

export async function logSecurityAudit(params: {
  ownerUid: string;
  actorUid?: string;
  actorEmail?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    await db.insert(securityAuditLogs).values({
      id: makeSecId('audit'),
      ownerUid: params.ownerUid,
      actorUid: (params.actorUid || params.ownerUid).slice(0, 128),
      actorEmail: (params.actorEmail || '').slice(0, 160),
      action: params.action.slice(0, 100),
      targetType: (params.targetType || 'system').slice(0, 60),
      targetId: (params.targetId || '').slice(0, 128),
      details: params.details.slice(0, 1000),
      metadata: params.metadata || {},
    });
  } catch (err) {
    console.error('[SecurityAudit] Falha ao gravar log de auditoria:', err);
  }
}

export async function recordSecurityIncident(params: {
  ownerUid: string;
  instanceId?: string;
  campaignId?: string;
  agentId?: string;
  severity: 'info' | 'warning' | 'risk' | 'critical';
  incidentType: string;
  title: string;
  description: string;
  autoPaused?: boolean;
}) {
  try {
    const [inserted] = await db
      .insert(securityIncidents)
      .values({
        id: makeSecId('inc'),
        ownerUid: params.ownerUid,
        instanceId: (params.instanceId || '').slice(0, 128),
        campaignId: (params.campaignId || '').slice(0, 128),
        agentId: (params.agentId || '').slice(0, 128),
        severity: params.severity,
        incidentType: params.incidentType.slice(0, 80),
        title: params.title.slice(0, 200),
        description: params.description.slice(0, 1000),
        autoPaused: Boolean(params.autoPaused),
        resolved: false,
      })
      .returning();
    return inserted;
  } catch (err) {
    console.error('[SecurityIncident] Falha ao gravar incidente:', err);
    return null;
  }
}

export async function getOrCreateSecurityControls(ownerUid: string) {
  const rows = await db
    .select()
    .from(securityControls)
    .where(eq(securityControls.ownerUid, ownerUid));

  if (rows[0]) {
    return rows[0];
  }

  const [inserted] = await db
    .insert(securityControls)
    .values({
      ownerUid,
      emergencyPauseAll: false,
      emergencyPauseReason: '',
      protectionLevel: 'normal',
      autoProtectionReason: '',
      internalRiskEstimate: 0,
      securityTestsPassed: false,
      dataRetentionDays: 180,
    })
    .onConflictDoNothing()
    .returning();

  if (inserted) return inserted;
  const retry = await db
    .select()
    .from(securityControls)
    .where(eq(securityControls.ownerUid, ownerUid));
  return retry[0];
}

export async function migratePlaintextGatewaySecretsOnBoot() {
  try {
    const all = await db.select().from(whatsappInstances);
    for (const inst of all) {
      const updates: Partial<typeof whatsappInstances.$inferInsert> = {};
      if (inst.gatewayApiKey && !inst.accessTokenEncrypted) {
        updates.accessTokenEncrypted = encryptSecret(inst.gatewayApiKey);
        updates.gatewayApiKey = '';
      }
      if (!inst.webhookVerifyToken) {
        updates.webhookVerifyToken = generateWebhookVerifyToken();
      }
      if (!['connected', 'disconnected', 'qr_ready', 'connecting', 'error', 'suspended'].includes(inst.status)) {
        updates.status = 'disconnected';
        updates.officialStatus = 'disconnected';
        updates.pausedManually = false;
        updates.restrictionReason = '';
        updates.lastError = '';
      }
      if (Object.keys(updates).length > 0) {
        updates.updatedAt = new Date();
        await db.update(whatsappInstances).set(updates).where(eq(whatsappInstances.id, inst.id));
      }
    }
  } catch (err) {
    console.error('[SecurityBoot] Erro ao migrar credenciais de instâncias:', err);
  }
}

export async function findPersistentOptOutMatch(
  ownerUid: string,
  rawPhone: string
): Promise<typeof optOutRegistry.$inferSelect | null> {
  const clean = normalizePhoneE164Digits(rawPhone);
  if (!clean) return null;
  const tail8 = clean.slice(-8);

  const rows = await db
    .select()
    .from(optOutRegistry)
    .where(eq(optOutRegistry.ownerUid, ownerUid));

  return (
    rows.find(
      (r) =>
        r.phoneDigits === clean ||
        (tail8.length === 8 && r.phoneTail8 === tail8)
    ) || null
  );
}

export async function registerPersistentOptOutForUser(params: {
  ownerUid: string;
  phone: string;
  reason?: string;
  source?: string;
  actorUid?: string;
  actorEmail?: string;
}) {
  const clean = normalizePhoneE164Digits(params.phone);
  if (!clean || clean.length < 8) return null;
  const tail8 = clean.slice(-8);
  const now = new Date();
  const reason = (params.reason || 'Solicitou descadastramento').slice(0, 300);
  const source = (params.source || 'whatsapp_inbound').slice(0, 60);

  const existing = await findPersistentOptOutMatch(params.ownerUid, clean);
  let registryRow = existing;
  if (!registryRow) {
    const [inserted] = await db
      .insert(optOutRegistry)
      .values({
        id: makeSecId('optout'),
        ownerUid: params.ownerUid,
        phoneDigits: clean,
        phoneTail8: tail8,
        reason,
        source,
        optedOutAt: now,
      })
      .returning();
    registryRow = inserted;
  }

  // Atualiza todos os leads e sessões com esse telefone
  const ownerLeads = await db
    .select()
    .from(leads)
    .where(eq(leads.ownerUid, params.ownerUid));
  const matchingLeadIds = ownerLeads
    .filter((l) => {
      const lp = normalizePhoneE164Digits(l.phone);
      return lp === clean || (tail8.length === 8 && lp.endsWith(tail8));
    })
    .map((l) => l.id);

  if (matchingLeadIds.length > 0) {
    await db
      .update(leads)
      .set({
        optOutStatus: true,
        optedOutAt: now,
        consentStatus: 'opted_out',
        stage: 'descartado',
        updatedAt: now,
      })
      .where(inArray(leads.id, matchingLeadIds));
  }

  const ownerSessions = await db
    .select()
    .from(aiLeadSessions)
    .where(eq(aiLeadSessions.ownerUid, params.ownerUid));
  const matchingSessionIds = ownerSessions
    .filter((s) => {
      const sp = normalizePhoneE164Digits(s.phone);
      return sp === clean || (tail8.length === 8 && sp.endsWith(tail8));
    })
    .map((s) => s.id);

  if (matchingSessionIds.length > 0) {
    await db
      .update(aiLeadSessions)
      .set({
        status: 'opted_out',
        salesStage: 'perdido',
        commercialStatus: 'Descadastrado (Opt-out LGPD)',
        handoffAlertActive: false,
        updatedAt: now,
      })
      .where(inArray(aiLeadSessions.id, matchingSessionIds));
  }

  // Cancela itens pendentes na fila para este número
  const pendingRows = await db
    .select()
    .from(campaignQueueItems)
    .where(
      and(
        eq(campaignQueueItems.ownerUid, params.ownerUid),
        inArray(campaignQueueItems.status, ['pending', 'processing'])
      )
    );
  const matchingQueueIds = pendingRows
    .filter((q) => {
      const qp = normalizePhoneE164Digits(q.phone);
      return qp === clean || (tail8.length === 8 && qp.endsWith(tail8));
    })
    .map((q) => q.id);

  if (matchingQueueIds.length > 0) {
    await db
      .update(campaignQueueItems)
      .set({
        status: 'skipped_optout',
        lastError: `Opt-out permanente (${reason})`,
        processedAt: now,
        updatedAt: now,
      })
      .where(inArray(campaignQueueItems.id, matchingQueueIds));
  }

  await logSecurityAudit({
    ownerUid: params.ownerUid,
    actorUid: params.actorUid || 'system',
    actorEmail: params.actorEmail || '',
    action: 'persistent_opt_out_registered',
    targetType: 'phone',
    targetId: clean,
    details: `Opt-out permanente registrado (${source}): ${reason}.`,
  });

  return registryRow;
}

export async function updateLeadConsentForUser(
  uid: string,
  actorEmail: string,
  leadId: string,
  patch: {
    contactOrigin?: string;
    communicationPurpose?: string;
    consentStatus?: string;
    consentOrigin?: string;
    consentEvidence?: string;
    phoneVerified?: boolean;
  }
) {
  const rows = await db
    .select()
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.ownerUid, uid)));
  const lead = rows[0];
  if (!lead) return null;

  const optOutHit = await findPersistentOptOutMatch(uid, lead.phone);
  if (optOutHit && patch.consentStatus === 'authorized') {
    throw new Error(
      'Este número está no registro permanente de opt-out (LGPD) e não pode ser autorizado para campanhas.'
    );
  }

  const nextOrigin = (patch.contactOrigin ?? lead.contactOrigin ?? 'manual').trim().slice(0, 60);
  let nextStatus = (patch.consentStatus ?? lead.consentStatus ?? 'no_authorization').trim();

  // Regra inegociável: leads de origem pública/scraping sem origem e evidência de opt-in não podem virar authorized automaticamente
  if (
    nextStatus === 'authorized' &&
    isPublicScrapingOrigin(nextOrigin) &&
    !(patch.consentOrigin || lead.consentOrigin) &&
    !(patch.consentEvidence || lead.consentEvidence)
  ) {
    nextStatus = 'awaiting_proof';
  }

  const [updated] = await db
    .update(leads)
    .set({
      contactOrigin: nextOrigin,
      communicationPurpose: (patch.communicationPurpose ?? lead.communicationPurpose ?? 'prospeccao_comercial').slice(0, 120),
      consentStatus: nextStatus,
      consentOrigin: (patch.consentOrigin ?? lead.consentOrigin ?? '').slice(0, 200),
      consentEvidence: (patch.consentEvidence ?? lead.consentEvidence ?? '').slice(0, 500),
      consentAt: nextStatus === 'authorized' ? lead.consentAt || new Date() : lead.consentAt,
      phoneVerified: patch.phoneVerified ?? (nextStatus === 'authorized' ? true : lead.phoneVerified),
      updatedAt: new Date(),
    })
    .where(and(eq(leads.id, leadId), eq(leads.ownerUid, uid)))
    .returning();

  await logSecurityAudit({
    ownerUid: uid,
    actorUid: uid,
    actorEmail,
    action: 'lead_consent_updated',
    targetType: 'lead',
    targetId: leadId,
    details: `Consentimento atualizado para "${nextStatus}" (origem: ${nextOrigin}).`,
  });

  return updated;
}

export async function recordInboundWindowAndOptOut(params: {
  ownerUid: string;
  phone: string;
  inboundBody: string;
  inboundAt?: Date;
}) {
  const clean = normalizePhoneE164Digits(params.phone);
  const tail8 = clean.slice(-8);
  const now = params.inboundAt || new Date();
  const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const ownerLeads = await db
    .select()
    .from(leads)
    .where(eq(leads.ownerUid, params.ownerUid));
  const matches = ownerLeads.filter((l) => {
    const lp = normalizePhoneE164Digits(l.phone);
    return lp === clean || (tail8.length === 8 && lp.endsWith(tail8));
  });

  for (const lead of matches) {
    await db
      .update(leads)
      .set({
        lastInboundAt: now,
        serviceWindowExpiresAt: expires,
        phoneVerified: true,
        updatedAt: now,
      })
      .where(eq(leads.id, lead.id));
  }

  if (detectsOptOutIntent(params.inboundBody)) {
    await registerPersistentOptOutForUser({
      ownerUid: params.ownerUid,
      phone: clean,
      reason: `Solicitou parada no WhatsApp: "${params.inboundBody.slice(0, 120)}"`,
      source: 'whatsapp_inbound',
    });
    return { optedOut: true, serviceWindowExpiresAt: expires };
  }

  return { optedOut: false, serviceWindowExpiresAt: expires };
}

export async function triggerEmergencyPauseForUser(params: {
  ownerUid: string;
  actorUid: string;
  actorEmail: string;
  reason?: string;
}) {
  const now = new Date();
  const reason = (
    params.reason ||
    'Parada de emergência PAUSAR TODOS OS ENVIOS acionada pelo administrador.'
  ).slice(0, 400);

  await getOrCreateSecurityControls(params.ownerUid);
  await db
    .update(securityControls)
    .set({
      emergencyPauseAll: true,
      emergencyPausedAt: now,
      emergencyPauseReason: reason,
      protectionLevel: 'critical',
      autoProtectionReason: reason,
      updatedAt: now,
    })
    .where(eq(securityControls.ownerUid, params.ownerUid));

  const pausedCampaigns = await db
    .update(campaigns)
    .set({
      status: 'pausada',
      pauseReason: reason,
      pausedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(campaigns.ownerUid, params.ownerUid),
        eq(campaigns.status, 'em_execucao')
      )
    )
    .returning({ id: campaigns.id });

  const cancelledQueue = await db
    .update(campaignQueueItems)
    .set({
      status: 'cancelled',
      lastError: `Cancelado pela parada de emergência: ${reason}`.slice(0, 300),
      updatedAt: now,
    })
    .where(
      and(
        eq(campaignQueueItems.ownerUid, params.ownerUid),
        inArray(campaignQueueItems.status, ['pending', 'processing'])
      )
    )
    .returning({ id: campaignQueueItems.id });

  const pausedSessions = await db
    .update(aiLeadSessions)
    .set({
      status: 'paused',
      commercialStatus: 'Pausado pela parada de emergência',
      updatedAt: now,
    })
    .where(
      and(
        eq(aiLeadSessions.ownerUid, params.ownerUid),
        eq(aiLeadSessions.status, 'active')
      )
    )
    .returning({ id: aiLeadSessions.id });

  await recordSecurityIncident({
    ownerUid: params.ownerUid,
    severity: 'critical',
    incidentType: 'emergency_stop_all',
    title: 'Parada de Emergência Global Ativada (PAUSAR TODOS OS ENVIOS)',
    description: `${reason} (${pausedCampaigns.length} campanha(s) pausada(s), ${cancelledQueue.length} item(ns) cancelado(s), ${pausedSessions.length} sessão(ões) IA suspensa(s)).`,
    autoPaused: true,
  });

  await logSecurityAudit({
    ownerUid: params.ownerUid,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'emergency_pause_all_triggered',
    targetType: 'workspace',
    targetId: params.ownerUid,
    details: reason,
    metadata: {
      pausedCampaigns: pausedCampaigns.length,
      cancelledQueue: cancelledQueue.length,
      pausedSessions: pausedSessions.length,
    },
  });

  return {
    pausedCampaignsCount: pausedCampaigns.length,
    cancelledQueueCount: cancelledQueue.length,
    pausedSessionsCount: pausedSessions.length,
  };
}

export async function evaluateEmergencyResumePreconditions(ownerUid: string) {
  const [controls, instRows, openIncidents] = await Promise.all([
    getOrCreateSecurityControls(ownerUid),
    db.select().from(whatsappInstances).where(eq(whatsappInstances.ownerUid, ownerUid)),
    db
      .select()
      .from(securityIncidents)
      .where(and(eq(securityIncidents.ownerUid, ownerUid), eq(securityIncidents.resolved, false))),
  ]);

  const blockers: string[] = [];
  const activeConnections = instRows.filter(
    (i) =>
      isSupportedWhatsAppEngine(i.engine) &&
      !i.pausedManually &&
      (i.engine === 'baileys_native'
        ? i.status === 'connected'
        : isExternalGatewayEngine(i.engine) && Boolean(i.gatewayUrl) && ['connected', 'attention'].includes(i.status))
  );

  if (instRows.length > 0 && activeConnections.length === 0) {
    blockers.push('Conecte ou reative pelo menos um número de WhatsApp antes de liberar o envio global.');
  }
  const unresolvedCriticals = openIncidents.filter(
    (inc) => inc.severity === 'critical' && inc.incidentType !== 'emergency_stop_all'
  );
  if (unresolvedCriticals.length > 0) {
    blockers.push(
      `Existem ${unresolvedCriticals.length} incidente(s) crítico(s) de sessão/autenticação aguardando revisão.`
    );
  }

  return {
    canResume: blockers.length === 0,
    blockers,
    activeConnectionsCount: activeConnections.length,
    securityTestsPassed: Boolean(controls.securityTestsPassed),
  };
}

export async function resumeFromEmergencyPauseForUser(params: {
  ownerUid: string;
  actorUid: string;
  actorEmail: string;
  resolveOpenIncidents?: boolean;
}) {
  const now = new Date();
  if (params.resolveOpenIncidents) {
    await db
      .update(securityIncidents)
      .set({ resolved: true, resolvedAt: now })
      .where(and(eq(securityIncidents.ownerUid, params.ownerUid), eq(securityIncidents.resolved, false)));
  }

  const pre = await evaluateEmergencyResumePreconditions(params.ownerUid);
  if (!pre.canResume) {
    throw new Error(`Retomada bloqueada pelos pré-requisitos de segurança: ${pre.blockers.join(' ')}`);
  }

  const [updated] = await db
    .update(securityControls)
    .set({
      emergencyPauseAll: false,
      emergencyPauseReason: '',
      protectionLevel: 'normal',
      autoProtectionReason: '',
      updatedAt: now,
    })
    .where(eq(securityControls.ownerUid, params.ownerUid))
    .returning();

  await logSecurityAudit({
    ownerUid: params.ownerUid,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'emergency_pause_released',
    targetType: 'workspace',
    targetId: params.ownerUid,
    details: 'Bloqueio global de emergência liberado após verificação dos pré-requisitos.',
  });

  return updated;
}

export async function evaluateAndApplyAutomaticProtection(params: {
  ownerUid: string;
  instanceId?: string;
  campaignId?: string;
  agentId?: string;
  signalType: string;
  detail: string;
}) {
  const controls = await getOrCreateSecurityControls(params.ownerUid);
  const sinceMs = Date.now() - 24 * 60 * 60 * 1000;

  const recentMsgs = await db
    .select()
    .from(messageLogs)
    .where(eq(messageLogs.ownerUid, params.ownerUid));
  const recent24h = recentMsgs.filter(
    (m) => m.direction === 'outbound' && m.createdAt.getTime() >= sinceMs
  );
  const failed24h = recent24h.filter((m) => m.status === 'failed' || m.status === 'rejected').length;
  const total24h = recent24h.length;
  const failRatio = total24h >= 5 ? failed24h / total24h : 0;

  let nextLevel: ProtectionLevel = (controls.protectionLevel || 'normal') as ProtectionLevel;
  let autoPause = false;
  let riskScore = Math.min(100, Math.round(failRatio * 100));

  if (
    params.signalType === 'auth_logged_out' ||
    params.signalType === 'auth_error' ||
    params.signalType === 'restriction_or_spam' ||
    failRatio >= 0.4
  ) {
    nextLevel = 'critical';
    autoPause = true;
    riskScore = Math.max(riskScore, 88);
  } else if (
    params.signalType === 'rate_limited' ||
    params.signalType === 'rate_limit' ||
    params.signalType === 'disconnected' ||
    params.signalType === 'rejection_spike' ||
    failRatio >= 0.2
  ) {
    nextLevel = nextLevel === 'critical' ? 'critical' : 'risk';
    autoPause = true;
    riskScore = Math.max(riskScore, 65);
  } else if (failRatio >= 0.1 || params.signalType === 'connection_timeout') {
    nextLevel = nextLevel === 'normal' ? 'attention' : nextLevel;
    riskScore = Math.max(riskScore, 35);
  }

  const now = new Date();
  await db
    .update(securityControls)
    .set({
      protectionLevel: nextLevel,
      autoProtectionReason: params.detail.slice(0, 400),
      internalRiskEstimate: riskScore,
      updatedAt: now,
    })
    .where(eq(securityControls.ownerUid, params.ownerUid));

  if (autoPause && params.campaignId) {
    await db
      .update(campaigns)
      .set({
        status: 'pausada',
        accountHealthStatus: nextLevel === 'critical' ? 'restricted' : 'warning',
        pauseReason: `Pausa automática diante de erro (${params.signalType}): ${params.detail}`.slice(0, 380),
        pausedAt: now,
        updatedAt: now,
      })
      .where(and(eq(campaigns.id, params.campaignId), eq(campaigns.ownerUid, params.ownerUid)));
  }

  if (autoPause && params.instanceId && (params.signalType === 'auth_logged_out' || params.signalType === 'disconnected')) {
    await db
      .update(whatsappInstances)
      .set({
        status: 'disconnected',
        lastError: params.detail.slice(0, 380),
        updatedAt: now,
      })
      .where(and(eq(whatsappInstances.id, params.instanceId), eq(whatsappInstances.ownerUid, params.ownerUid)));
  }

  await recordSecurityIncident({
    ownerUid: params.ownerUid,
    instanceId: params.instanceId,
    campaignId: params.campaignId,
    agentId: params.agentId,
    severity: nextLevel === 'critical' ? 'critical' : nextLevel === 'risk' ? 'risk' : 'warning',
    incidentType: params.signalType,
    title: `Proteção Automática (${nextLevel.toUpperCase()}): ${params.signalType}`,
    description: params.detail,
    autoPaused: autoPause,
  });

  return { protectionLevel: nextLevel, autoPaused: autoPause, internalRiskEstimate: riskScore };
}

export async function recordWebhookEventOnce(params: {
  eventKey: string;
  provider?: string;
  targetId?: string;
  payloadHash: string;
  signatureValid: boolean;
}): Promise<{ duplicate: boolean }> {
  try {
    await db.insert(webhookEvents).values({
      id: makeSecId('wh'),
      provider: params.provider || 'whatsapp',
      eventKey: params.eventKey.slice(0, 220),
      phoneNumberId: (params.targetId || '').slice(0, 120),
      payloadHash: params.payloadHash.slice(0, 128),
      signatureValid: params.signatureValid,
    });
    return { duplicate: false };
  } catch {
    return { duplicate: true };
  }
}

export async function anonymizeLeadPIIForUser(params: {
  ownerUid: string;
  leadId: string;
  actorUid: string;
  actorEmail: string;
}) {
  const [lead] = await db
    .select()
    .from(leads)
    .where(and(eq(leads.id, params.leadId), eq(leads.ownerUid, params.ownerUid)));
  if (!lead) return null;

  const anonTag = `anon_${lead.id.slice(-6)}`;
  const now = new Date();
  const [updated] = await db
    .update(leads)
    .set({
      name: `Contato Anonimizado (${anonTag})`,
      company: '[Anonimizado LGPD]',
      phone: `anon_${anonTag}`,
      role: '',
      notes: '[Dados pessoais anonimizados conforme solicitação LGPD]',
      mapsUrl: '',
      consentStatus: 'opted_out',
      consentEvidence: '',
      optOutStatus: true,
      optedOutAt: lead.optedOutAt || now,
      stage: 'descartado',
      updatedAt: now,
    })
    .where(and(eq(leads.id, params.leadId), eq(leads.ownerUid, params.ownerUid)))
    .returning();

  // Mantém opt_out_registry com dígitos originais para garantir que nunca seja contatado novamente se reimportado
  if (lead.phone && !lead.phone.startsWith('anon_')) {
    await registerPersistentOptOutForUser({
      ownerUid: params.ownerUid,
      phone: lead.phone,
      reason: 'Anonimização LGPD solicitada',
      source: 'lgpd_anonymization',
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
    });
  }

  await logSecurityAudit({
    ownerUid: params.ownerUid,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'lgpd_lead_anonymized',
    targetType: 'lead',
    targetId: params.leadId,
    details: `Dados pessoais do lead ${params.leadId} anonimizados conforme LGPD mantendo bloqueio de reenvio.`,
  });

  return updated;
}

export async function exportSafeBackupForUser(ownerUid: string) {
  const [
    instRows,
    leadRows,
    campaignRows,
    templateRows,
    controls,
    incidents,
    audits,
    optOuts,
  ] = await Promise.all([
    db.select().from(whatsappInstances).where(eq(whatsappInstances.ownerUid, ownerUid)),
    db.select().from(leads).where(eq(leads.ownerUid, ownerUid)),
    db.select().from(campaigns).where(eq(campaigns.ownerUid, ownerUid)),
    db.select().from(messageTemplates).where(eq(messageTemplates.ownerUid, ownerUid)),
    getOrCreateSecurityControls(ownerUid),
    db.select().from(securityIncidents).where(eq(securityIncidents.ownerUid, ownerUid)),
    db.select().from(securityAuditLogs).where(eq(securityAuditLogs.ownerUid, ownerUid)),
    db.select().from(optOutRegistry).where(eq(optOutRegistry.ownerUid, ownerUid)),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    securityNotice:
      'Backup seguro do Facilitazap. Tokens, App Secrets e chaves privadas foram removidos desta exportação.',
    controls,
    instances: instRows.map(sanitizeInstanceForClient),
    leads: leadRows,
    campaigns: campaignRows,
    messageTemplates: templateRows,
    optOutRegistryCount: optOuts.length,
    incidents: incidents.slice(0, 200),
    auditLogs: audits.slice(0, 300),
  };
}

export interface SecurityDashboardFilters {
  periodDays?: number;
  instanceId?: string;
  campaignId?: string;
  agentId?: string;
  errorType?: string;
  connectionStatus?: string;
}

export async function getSecurityOverviewForUser(
  ownerUid: string,
  filters: SecurityDashboardFilters = {}
): Promise<SecurityOverviewData> {
  const [
    controls,
    instRows,
    leadRows,
    campaignRows,
    msgRows,
    tplRows,
    agentRows,
    sessionRows,
    incidentRows,
    auditRows,
    optOutRows,
    agentErrRows,
  ] = await Promise.all([
    getOrCreateSecurityControls(ownerUid),
    db.select().from(whatsappInstances).where(eq(whatsappInstances.ownerUid, ownerUid)),
    db.select().from(leads).where(eq(leads.ownerUid, ownerUid)),
    db.select().from(campaigns).where(eq(campaigns.ownerUid, ownerUid)),
    db.select().from(messageLogs).where(eq(messageLogs.ownerUid, ownerUid)),
    db.select().from(messageTemplates).where(eq(messageTemplates.ownerUid, ownerUid)),
    db.select().from(aiAgents).where(eq(aiAgents.ownerUid, ownerUid)),
    db.select().from(aiLeadSessions).where(eq(aiLeadSessions.ownerUid, ownerUid)),
    db
      .select()
      .from(securityIncidents)
      .where(eq(securityIncidents.ownerUid, ownerUid))
      .orderBy(desc(securityIncidents.createdAt)),
    db
      .select()
      .from(securityAuditLogs)
      .where(eq(securityAuditLogs.ownerUid, ownerUid))
      .orderBy(desc(securityAuditLogs.createdAt)),
    db.select().from(optOutRegistry).where(eq(optOutRegistry.ownerUid, ownerUid)),
    db.select().from(aiAgentErrorLogs).where(eq(aiAgentErrorLogs.ownerUid, ownerUid)),
  ]);

  const sanitizedInstances = instRows.map(sanitizeInstanceForClient);
  const filteredInstances = filters.connectionStatus
    ? sanitizedInstances.filter((i) => i.status === filters.connectionStatus)
    : sanitizedInstances;

  const periodDays = Math.max(1, Math.min(365, Number(filters.periodDays) || 30));
  const sinceMs = Date.now() - periodDays * 24 * 60 * 60 * 1000;

  const filteredMsgs = msgRows.filter((m) => {
    if (m.createdAt.getTime() < sinceMs) return false;
    if (filters.instanceId && m.instanceId !== filters.instanceId) return false;
    if (filters.campaignId && m.campaignId !== filters.campaignId) return false;
    if (filters.agentId && m.aiAgentId !== filters.agentId) return false;
    if (
      filters.errorType &&
      !m.errorMessage.toLowerCase().includes(filters.errorType.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const outbound = filteredMsgs.filter((m) => m.direction === 'outbound');
  const deliveredPeriod = outbound.filter(
    (m) => m.status === 'delivered' || m.status === 'read'
  ).length;
  const readPeriod = outbound.filter((m) => m.status === 'read').length;
  const rejectedPeriod = outbound.filter((m) => m.status === 'rejected').length;
  const failedPeriod = outbound.filter((m) => m.status === 'failed').length;
  const failureRate =
    outbound.length > 0
      ? Number((((failedPeriod + rejectedPeriod) / outbound.length) * 100).toFixed(1))
      : 0;

  const nowMs = Date.now();
  const leadsOptedOut = leadRows.filter(
    (l) => l.optOutStatus || l.consentStatus === 'opted_out'
  ).length;
  const optOutRate =
    leadRows.length > 0
      ? Number(((optOutRows.length / leadRows.length) * 100).toFixed(1))
      : 0;

  const aiBlockedErrors = agentErrRows.filter(
    (e) =>
      e.createdAt.getTime() >= sinceMs &&
      e.errorType.includes('safety_blocked')
  ).length;

  void nowMs;

  return {
    controls: {
      ownerUid: controls.ownerUid,
      emergencyPauseAll: controls.emergencyPauseAll,
      emergencyPausedAt: controls.emergencyPausedAt
        ? controls.emergencyPausedAt.toISOString()
        : null,
      emergencyPauseReason: controls.emergencyPauseReason,
      protectionLevel: (controls.protectionLevel || 'normal') as ProtectionLevel,
      autoProtectionReason: controls.autoProtectionReason,
      internalRiskEstimate: controls.internalRiskEstimate || 0,
      internalRiskDisclaimer: INTERNAL_RISK_DISCLAIMER,
      securityTestsPassed: Boolean(controls.securityTestsPassed),
      lastTestsRunAt: controls.lastTestsRunAt
        ? controls.lastTestsRunAt.toISOString()
        : null,
      dataRetentionDays: controls.dataRetentionDays || 180,
      updatedAt: controls.updatedAt.toISOString(),
    },
    summary: {
      totalConnections: sanitizedInstances.length,
      connectedCount: sanitizedInstances.filter((i) => i.status === 'connected').length,
      disconnectedCount: sanitizedInstances.filter((i) =>
        ['disconnected', 'error'].includes(i.status)
      ).length,
      pausedInstancesCount: sanitizedInstances.filter((i) => i.pausedManually).length,
      leadsFound: leadRows.length,
      leadsOptedOut,
      sentToday: sanitizedInstances.reduce((acc, i) => acc + (i.sentToday || 0), 0),
      deliveredPeriod,
      readPeriod,
      rejectedPeriod,
      failedPeriod,
      optOutRate,
      failureRate,
      aiRepliesPeriod: outbound.filter((m) => Boolean(m.aiAgentId)).length,
      aiBlockedReplies: aiBlockedErrors,
      humanTakeoversPeriod: sessionRows.filter(
        (s) => s.status === 'human_takeover' || s.status === 'transferred'
      ).length,
      activeCampaigns: campaignRows.filter((c) => c.status === 'em_execucao').length,
      activeAgents: agentRows.filter((a) => a.enabled && !a.pausedManually).length,
      openIncidents: incidentRows.filter((i) => !i.resolved).length,
    },
    instances: filteredInstances,
    incidents: incidentRows.slice(0, 60).map((inc) => ({
      ...inc,
      severity: inc.severity as 'info' | 'warning' | 'risk' | 'critical',
      resolvedAt: inc.resolvedAt ? inc.resolvedAt.toISOString() : null,
      createdAt: inc.createdAt.toISOString(),
    })),
    auditLogs: auditRows.slice(0, 80).map((a) => ({
      ...a,
      createdAt: a.createdAt.toISOString(),
    })),
    optOutCount: optOutRows.length,
    webhookBasePath: '/api/webhook/whatsapp',
  };
}

export async function getAuditReportForUser(ownerUid: string): Promise<AuditReportData> {
  const controls = await getOrCreateSecurityControls(ownerUid);
  return {
    generatedAt: new Date().toISOString(),
    preservedProviders: [
      {
        item: 'WhatsApp Web Nativo (@whiskeysockets/baileys + QR Code / Pareamento)',
        location: 'src/lib/baileysManager.ts e rotas /api/whatsapp/baileys/*',
        details:
          'Arquitetura preservada integralmente com diretórios de sessão isolados por cliente/instância, monitoramento de heartbeat e limpeza segura ao desconectar.',
        status: 'active',
      },
      {
        item: 'Gateways Externos (Evolution API v2, WPPConnect, Z-API)',
        location: 'src/lib/whatsappGateway.ts e rotas /api/whatsapp/gateway/* + /api/webhook/whatsapp/:instanceId',
        details:
          'Integração preservada com chaves criptografadas em repouso (AES-256-GCM), validação anti-SSRF nas URLs, timeouts AbortController e deduplicação de webhook.',
        status: 'active',
      },
    ],
    implementedSafeguards: [
      '1. Gerenciamento seguro de sessões e credenciais (AES-256-GCM em repouso, mascaramento na UI e diretórios Baileys isolados por ownerUid/instanceId).',
      '2. Monitoramento contínuo de conexão e identificação automática de sessões desconectadas ou com erro.',
      '3. Filas persistentes em PostgreSQL (campaign_queue_items) com processamento sequencial e retomada segura após reinicialização.',
      '4. Prevenção de mensagens duplicadas via dedupKey, idempotencyKey, lock atômico e deduplicação de eventos webhook.',
      '5. Tratamento de falhas, timeouts explícitos (12s–15s), reconexão controlada apenas em quedas transitórias e backoff exponencial.',
      '6. Pausa automática diante de erros críticos retornados pelo provedor/WhatsApp (sessão deslogada, rate limit, bloqueio ou falhas consecutivas >= 3) + botão PAUSAR TODOS OS ENVIOS.',
      '7. Proteção contra execução simultânea de mensagens usando mutex exclusivo por instância (runWithInstanceLock) e por conversa.',
      '8. Isolamento estrito de sessões e dados entre clientes com autenticação e verificação de propriedade em todas as rotas.',
      '9. Registro detalhado de eventos, incidentes e erros de IA/envio consultável na Central de Segurança.',
      '10. Controles individuais para pausar e retomar conexões WhatsApp, campanhas, agentes de IA e sessões de leads.',
    ],
    modifiedModules: [
      'Conexões WhatsApp: preservação de QR Code, código de pareamento e gateways com criptografia de API Key e pausa individual.',
      'Campanhas & Fila Inteligente: execução serializada por instância sem simulação artificial de digitação ("composing").',
      'Agentes de IA: guardrails de preço, promessas, opt-out, atendimento humano e pausa individual por agente.',
      'Central de Segurança: painel unificado de monitoramento, logs, incidentes, backup seguro e suíte de 14 testes.',
    ],
    testResultsSummary: {
      passedCount: controls.securityTestsPassed ? 14 : 0,
      totalCount: 14,
      lastRunAt: controls.lastTestsRunAt ? controls.lastTestsRunAt.toISOString() : null,
      allPassed: Boolean(controls.securityTestsPassed),
    },
  };
}

export async function listRawInstancesForUser(ownerUid: string) {
  return db
    .select()
    .from(whatsappInstances)
    .where(eq(whatsappInstances.ownerUid, ownerUid))
    .orderBy(desc(whatsappInstances.updatedAt));
}

export async function findAnyMatchingWebhookVerifyToken(token: string): Promise<boolean> {
  const clean = (token || '').trim();
  if (!clean) return false;
  const rows = await db
    .select({ webhookVerifyToken: whatsappInstances.webhookVerifyToken })
    .from(whatsappInstances);
  return rows.some((r) => Boolean(r.webhookVerifyToken) && r.webhookVerifyToken === clean);
}

export async function hasMessageWithIdempotencyKey(
  ownerUid: string,
  idempotencyKey: string
): Promise<boolean> {
  const clean = (idempotencyKey || '').trim();
  if (!clean) return false;
  const rows = await db
    .select({ id: messageLogs.id })
    .from(messageLogs)
    .where(and(eq(messageLogs.ownerUid, ownerUid), eq(messageLogs.idempotencyKey, clean)));
  return rows.length > 0;
}

export async function listRecentOutboundBodiesForPhone(
  ownerUid: string,
  phone: string,
  limit = 5
): Promise<string[]> {
  const digits = normalizePhoneE164Digits(phone);
  const tail8 = digits.slice(-8);
  const rows = await db
    .select()
    .from(messageLogs)
    .where(and(eq(messageLogs.ownerUid, ownerUid), eq(messageLogs.direction, 'outbound')))
    .orderBy(desc(messageLogs.createdAt));

  const out: string[] = [];
  for (const r of rows) {
    const rp = normalizePhoneE164Digits(r.phone);
    if (rp === digits || (tail8.length === 8 && rp.endsWith(tail8))) {
      out.push(r.body);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export async function resolveSecurityIncidentForUser(params: {
  ownerUid: string;
  actorUid: string;
  actorEmail: string;
  incidentId: string;
}) {
  const [updated] = await db
    .update(securityIncidents)
    .set({ resolved: true, resolvedAt: new Date() })
    .where(
      and(
        eq(securityIncidents.id, params.incidentId),
        eq(securityIncidents.ownerUid, params.ownerUid)
      )
    )
    .returning();

  if (updated) {
    await logSecurityAudit({
      ownerUid: params.ownerUid,
      actorUid: params.actorUid,
      actorEmail: params.actorEmail,
      action: 'security_incident_resolved',
      targetType: 'security_incident',
      targetId: params.incidentId,
      details: `Incidente "${updated.title}" marcado como resolvido.`,
    });
  }
  return updated || null;
}

export async function saveSecurityTestRunForUser(params: {
  ownerUid: string;
  actorUid: string;
  actorEmail: string;
  passed: boolean;
  passedCount: number;
  totalCount: number;
}) {
  await getOrCreateSecurityControls(params.ownerUid);
  const now = new Date();
  const [updated] = await db
    .update(securityControls)
    .set({
      securityTestsPassed: params.passed,
      lastTestsRunAt: now,
      updatedAt: now,
    })
    .where(eq(securityControls.ownerUid, params.ownerUid))
    .returning();

  await logSecurityAudit({
    ownerUid: params.ownerUid,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'security_test_suite_run',
    targetType: 'workspace',
    targetId: params.ownerUid,
    details: `Suíte de 14 testes executada: ${params.passedCount}/${params.totalCount} aprovados.`,
    metadata: { passed: params.passed, passedCount: params.passedCount, totalCount: params.totalCount },
  });

  return updated;
}

