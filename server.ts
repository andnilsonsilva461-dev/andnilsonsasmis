import { searchCompanies } from './src/lib/companySearch.ts';
import { categories } from './src/lib/osmCategories.ts';
import { searchOsm } from './src/lib/osmSearch.ts';
import 'dotenv/config';
import { mapsFailure, testMapsKey, readMapsKey, removeMapsKey, validateAndSaveMapsKey } from './src/db/mapsKey.ts';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import pino from 'pino';
import QRCode from 'qrcode';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  jidNormalizedUser,
  useMultiFileAuthState,
  type proto,
  type WASocket,
} from '@whiskeysockets/baileys';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { ESCALA_REQUIRED_MESSAGE, SAAS_PLANS, type SaaSPlanId } from './src/lib/plans.ts';
import { ensureDatabaseReady, hasDatabaseConfig } from './src/db/index.ts';
import {
  createPoolDrawer,
  mapsPhoneBR,
  normalizePhoneBR,
  renderProspectingMessage,
  resolveEffectivePool,
} from './src/lib/spintax.ts';
import type { DrawStrategy } from './src/types.ts';
import {
  classifyWhatsAppTransportError,
  type ClassifiedWhatsAppError,
} from './src/lib/whatsappGateway.ts';
import { computeExponentialBackoffMs } from './src/lib/safeSendEngine.ts';
import {
  evaluateAndApplyAutomaticProtection,
  findPersistentOptOutMatch,
  getDecryptedInstanceSecrets,
  getOrCreateSecurityControls,
} from './src/db/securitySaaS.ts';
import {
  ADMIN_EMAIL,
  BadRequestError,
  ForbiddenError,
  QuotaExceededError,
  isAdminEmail,
  approveOrRevokeEmailByAdmin,
  approvePendingTemplateForUser,
  buildOrRefreshCampaignQueueForUser,
  bulkCreateLeadsForUser,
  bulkDeleteLeadsForUser,
  bulkUpdateLeadSessionsStatusForUser,
  cancelPendingQueueItemsForCampaign,
  claimCampaignQueueItem,
  createAgentForUser,
  createAgentNoticeForUser,
  createAutomationForUser,
  createCampaignForUser,
  createInstanceForUser,
  createLeadDecisionLogForUser,
  createLeadForUser,
  createMessageLogForUser,
  createMessageTemplateForUser,
  deleteAutomationForUser,
  deleteCampaignForUser,
  deleteInstanceForUser,
  deleteLeadForUser,
  deleteMessageTemplateForUser,
  duplicateMessageTemplateForUser,
  findInstanceByIdUnscoped,
  findLeadByNameFallbackForUser,
  findLeadByPhoneForUser,
  findLeadSessionByPhone,
  findOriginCampaignForPhone,
  findOriginOutboundMessageForPhone,
  getAgentByIdForUser,
  getAgentNoticeByIdForUser,
  getCampaignByIdForUser,
  getCampaignByIdUnscoped,
  getConversationHistoryForPhone,
  getInstanceForUser,
  getLeadAiConfigForUser,
  getLeadSessionByIdForUser,
  getMessageTemplateByIdForUser,
  getNextPendingQueueItem,
  getNextRetryWakeupMs,
  getOrCreateUser,
  getSaaSBootstrapData,
  getAiWorkspaceSyncData,
  getTemplateAnalyticsForUser,
  getUserAccessState,
  getUserSummaryByUid,
  hasCampaignSentOutboundToPhone,
  hasInboundReplySinceForPhone,
  hasMessageWithExternalId,
  incrementInstanceSentToday,
  isPhoneOptedOutOrDiscarded,
  listAIAgentErrorsForUser,
  listAccessRequestsForAdmin,
  listAgentNoticesForUser,
  listAgentsForUser,
  listCampaignQueueItemsForUser,
  listInstancesForUser,
  listLeadAiConfigsForUser,
  listLeadDecisionLogsForUser,
  listLeadSessionsForUser,
  listMessageTemplatesForUser,
  listPersistedBaileysInstanceIds,
  listPreviousTemplateIdsForPhone,
  listRespondedContactsForUser,
  listRunningCampaignsForRecovery,
  listSentContactsForCampaignForUser,
  markMessageDeliveredByExternalId,
  markRegistrationNotified,
  normalizeLeadPhonesForUser,
  recalculateCampaignCountersFromQueue,
  recordAIAgentErrorForUser,
  recordAutomationExecutionForUser,
  resetStaleProcessingQueueItems,
  resolveTemplatesForCampaign,
  retryFailedQueueItemsForCampaign,
  reviewAccessRequestByAdmin,
  skipPendingQueueItemsForPhone,
  submitAccessRequest,
  toggleAutomationForUser,
  updateAdminAlertSettings,
  updateAgentForUser,
  updateAgentNoticeForUser,
  updateAutomationForUser,
  updateCampaignAIAgentForUser,
  updateCampaignControlStateForUser,
  updateCampaignProgressForUser,
  updateCampaignQueueItem,
  updateInstanceConnectionStatusById,
  updateInstanceForUser,
  updateLeadSessionAgentForUser,
  updateLeadSessionControlForUser,
  updateLeadSessionLegalStateForUser,
  updateLeadPhoneForUser,
  updateLeadStageForUser,
  updateMessageTemplateForUser,
  updateUserPlan,
  updateUserWorkspace,
  upsertLeadAiConfigForUser,
  upsertLeadSessionForUser,
  getLegalProcessConfigForUser,
  upsertLegalProcessConfigForUser,
  listLegalClientsForUser,
  findLegalClientByCpfForUser,
  upsertLegalClientForUser,
  replaceOrUpsertSyncedLegalClientsForUser,
  deleteLegalClientForUser,
  listLegalConsultationsForUser,
  createLegalConsultationForUser,
} from './src/db/saas.ts';
import {
  buildGoogleSheetsCsvExportUrl,
  detectLegalFinancialInquiry,
  detectLegalOtherSubjectOrNewLead,
  detectLegalProcessInquiry,
  doubleCheckClientNameMatch,
  extractCpfFromText,
  formatCnjProcess,
  formatCpfDisplay,
  formatTribunalDisplay,
  isLegalProcessExclusiveUser,
  isSafeCloudSheetUrl,
  normalizeCpf,
  normalizeProcessDigits,
  normalizeTribunalSlug,
  parseSpreadsheetCsv,
} from './src/lib/legalProcess.ts';
import type { SiteProjectPayload } from './src/db/schema.ts';
import {
  computeSiteStudioMetrics,
  createPixChargeForProject,
  createSiteProjectForUser,
  deleteSiteProjectForUser,
  getLatestPixChargeForProjectPublic,
  getRawSiteStudioConfigForUser,
  getSitePixChargeByIdForUser,
  getSiteProjectByIdForUser,
  getSiteProjectBySlugPublic,
  getSiteStudioConfigForUser,
  incrementSiteProjectPreviewViews,
  listLeadsForSiteStudioImport,
  listSitePixChargesForUser,
  listSiteProjectsForUser,
  markPixChargePaidForUser,
  updateSiteProjectForUser,
  updateSiteStudioConfigForUser,
  verifySiteStudioWebhookToken,
} from './src/db/siteStudio.ts';
import {
  buildFallbackSitePayload,
  renderPixCheckoutHtml,
  renderSitePreviewHtml,
} from './src/lib/sitePreviewRenderer.ts';
import { isSiteStudioExclusiveUser } from './src/lib/siteStudioAccess.ts';

type EngineType = 'baileys_native' | 'evolution_api' | 'wppconnect' | 'z_api';
type ConnectionStatus = 'disconnected' | 'connecting' | 'qr_ready' | 'connected' | 'error';

interface InboundMessageEvent {
  id: string;
  instanceId: string;
  phone: string;
  replyJid?: string;
  senderName: string;
  body: string;
  timestampIso: string;
  persistedOnServer?: boolean;
  direction?: 'inbound' | 'outbound';
  fromMe?: boolean;
  isHistorySync?: boolean;
}

interface BaileysSessionState {
  instanceId: string;
  socket: WASocket | null;
  status: ConnectionStatus;
  qrDataUrl: string | null;
  pairingCode: string | null;
  pairingPhoneRequested: string | null;
  pairingRequestedDone: boolean;
  phoneNumber: string;
  pushName: string;
  lastError: string;
  reconnectAttempts: number;
  reconnectTimer?: ReturnType<typeof setTimeout> | null;
  manuallyDisconnected?: boolean;
  recentMessages?: Map<string, proto.IMessage>;
  updatedAt: number;
}

const PORT = Number(process.env.PORT || 3000);
const isServerlessRuntime = Boolean(
  process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
);
const SESSIONS_ROOT = isServerlessRuntime
  ? path.join(os.tmpdir(), '.baileys_sessions')
  : path.resolve(process.cwd(), '.baileys_sessions');
try {
  if (!fs.existsSync(SESSIONS_ROOT)) {
    fs.mkdirSync(SESSIONS_ROOT, { recursive: true });
  }
} catch (err) {
  console.warn('Warning creating Baileys sessions directory:', err);
}

const baileysSessions = new Map<string, BaileysSessionState>();
const inboundQueues = new Map<string, InboundMessageEvent[]>();
const processedExternalMessageIds = new Set<string>();
const inFlightLeadSessions = new Set<string>();
const pendingInboundAiTimers = new Map<string, ReturnType<typeof setTimeout>>();
const lidToPhoneMap = new Map<string, string>();
const phoneToReplyJid = new Map<string, string>();
const whatsappContactNames = new Map<string, Map<string, string>>();
const recentOutboundCampaignByPhone = new Map<string, { campaignId: string; ts: number }>();

// Per-instance dispatch mutex to strictly prevent simultaneous sends on the same WhatsApp account
const instanceDispatchChains = new Map<string, Promise<unknown>>();
function runWithInstanceLock<T>(instanceId: string, task: () => Promise<T>): Promise<T> {
  const previous = instanceDispatchChains.get(instanceId) || Promise.resolve();
  const next = previous.then(task, task);
  const cleanup = next.then(
    () => {
      if (instanceDispatchChains.get(instanceId) === cleanup) {
        instanceDispatchChains.delete(instanceId);
      }
    },
    () => {
      if (instanceDispatchChains.get(instanceId) === cleanup) {
        instanceDispatchChains.delete(instanceId);
      }
    }
  );
  instanceDispatchChains.set(instanceId, cleanup);
  return next;
}

const activeCampaignWorkers = new Set<string>();
const pausedCampaignSignals = new Set<string>();

function isInboundOptOutRequest(rawText: string): boolean {
  const normalized = (rawText || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!normalized) return false;
  return /^(parar|pare|sair|stop|descadastrar|remover|cancelar)(\s|$|[.!])|nao quero|pare de mandar|me tire|tirar da lista|cancelar envio|sem interesse/.test(
    normalized
  );
}

function detectAccountRestrictionSignal(errMsg: string): { restricted: boolean; reason: string } {
  const text = (errMsg || '').toLowerCase();
  if (!text) return { restricted: false, reason: '' };
  if (/loggedout|401|not-authorized|desconectada pelo aplicativo/.test(text)) {
    return { restricted: true, reason: 'Sessão desconectada ou não autorizada pelo WhatsApp' };
  }
  if (/banned|banid|blocked|bloquead|restricted|restrit|spam|abuse|rate-overlimit|rate[- ]?limit|too many requests|429|403/.test(text)) {
    return {
      restricted: true,
      reason: 'Sinal de restrição ou limite técnico retornado pelo provedor WhatsApp',
    };
  }
  return { restricted: false, reason: '' };
}

function isInstanceConnectedLive(inst: {
  id: string;
  engine: string;
  status?: string;
  pausedManually?: boolean;
  gatewayUrl?: string;
  gatewayInstanceName?: string;
}): boolean {
  if (inst.pausedManually) return false;
  if (inst.engine === 'baileys_native') {
    const s = baileysSessions.get(inst.id);
    return Boolean(s?.status === 'connected' && s.socket);
  }
  return Boolean(
    inst.status === 'connected' && inst.gatewayUrl && inst.gatewayInstanceName
  );
}

function projectLiveInstancesState<
  T extends {
    id: string;
    engine: string;
    status: string;
    phoneNumber: string;
    pushName: string;
    lastError: string;
  },
>(rows: T[]): T[] {
  return rows.map((inst) => {
    if (inst.engine !== 'baileys_native') return inst;
    const live = baileysSessions.get(inst.id);
    if (live) {
      return {
        ...inst,
        status: live.status,
        phoneNumber: live.phoneNumber || inst.phoneNumber,
        pushName: live.pushName || inst.pushName,
        lastError: live.lastError || '',
      };
    }
    const credsPath = path.join(SESSIONS_ROOT, inst.id, 'creds.json');
    if (
      ['connected', 'connecting', 'qr_ready'].includes(inst.status) &&
      !fs.existsSync(credsPath)
    ) {
      return {
        ...inst,
        status: 'disconnected',
      };
    }
    return inst;
  });
}

async function sleepInterruptibleForCampaign(campaignId: string, totalMs: number): Promise<boolean> {
  const stepMs = 500;
  let remaining =
    process.env.OUTVANCE_TEST_MODE === '1'
      ? Math.min(25, Math.max(0, totalMs))
      : Math.max(0, totalMs);
  while (remaining > 0) {
    if (pausedCampaignSignals.has(campaignId)) {
      return false;
    }
    const chunk = Math.min(stepMs, remaining);
    await new Promise((r) => setTimeout(r, chunk));
    remaining -= chunk;
  }
  return !pausedCampaignSignals.has(campaignId);
}

async function runControlledCampaignWorker(ownerUid: string, campaignId: string) {
  if (activeCampaignWorkers.has(campaignId)) return;
  activeCampaignWorkers.add(campaignId);
  pausedCampaignSignals.delete(campaignId);

  try {
    let campaign = await getCampaignByIdForUser(ownerUid, campaignId);
    if (!campaign || campaign.status !== 'em_execucao') {
      return;
    }

    // Restaura eventuais itens que ficaram presos em 'processing' após queda abrupta
    await resetStaleProcessingQueueItems(campaignId);

    const [ownerProfile, libraryTemplates, userAgents, userSiteProjects] = await Promise.all([
      getUserSummaryByUid(ownerUid),
      resolveTemplatesForCampaign(ownerUid, campaign),
      campaign.aiAgentEnabled || campaign.aiAgentId ? listAgentsForUser(ownerUid) : Promise.resolve([]),
      listSiteProjectsForUser(ownerUid).catch(() => []),
    ]);
    const ownerSellerName = ownerProfile?.displayName || '';
    const siteProjectByLeadId = new Map<string, (typeof userSiteProjects)[number]>();
    const siteProjectByPhoneTail = new Map<string, (typeof userSiteProjects)[number]>();
    for (const sp of userSiteProjects) {
      if (sp.leadId) siteProjectByLeadId.set(sp.leadId, sp);
      const tail = sanitizePhoneDigits(sp.phone).slice(-8);
      if (tail.length === 8) siteProjectByPhoneTail.set(tail, sp);
    }
    const linkedAgent = campaign.aiAgentEnabled
      ? (campaign.aiAgentId ? userAgents.find((a) => a.id === campaign!.aiAgentId) : null) ||
        userAgents.find((a) => a.enabled && !a.pausedManually) ||
        userAgents.find((a) => !a.pausedManually) ||
        userAgents[0] ||
        null
      : campaign.aiAgentId
        ? userAgents.find((a) => a.id === campaign!.aiAgentId) || null
        : null;
    const defaultServiceLabel = linkedAgent?.specialty
      ? linkedAgent.specialty.slice(0, 80)
      : linkedAgent?.businessNiche
        ? linkedAgent.businessNiche.slice(0, 80)
        : 'nossas soluções';

    const pool = resolveEffectivePool(campaign.messagePool, campaign.messageTemplate);
    const drawNextTemplate = createPoolDrawer(pool, (campaign.drawStrategy as DrawStrategy) || 'shuffle_no_repeat');
    let processedInCurrentBatch = 0;

    while (!pausedCampaignSignals.has(campaignId)) {
      const [latestCampaign, secControls, nextItem] = await Promise.all([
        getCampaignByIdForUser(ownerUid, campaignId),
        getOrCreateSecurityControls(ownerUid).catch(() => null),
        getNextPendingQueueItem(campaignId),
      ]);
      campaign = latestCampaign;
      if (!campaign || campaign.status !== 'em_execucao') {
        break;
      }

      if (secControls?.emergencyPauseAll) {
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'pausada',
          pauseReason: 'Parada global de emergência ativa: todos os envios foram interrompidos pelo operador.',
          accountHealthStatus: 'warning',
          pausedAt: new Date(),
        });
        break;
      }

      if (!nextItem) {
        const retryWakeupMs = await getNextRetryWakeupMs(campaignId);
        if (retryWakeupMs !== null) {
          const waitRetryMs = Math.min(30000, Math.max(250, retryWakeupMs));
          const shouldContinueRetry = await sleepInterruptibleForCampaign(campaignId, waitRetryMs);
          if (!shouldContinueRetry) break;
          continue;
        }
        await recalculateCampaignCountersFromQueue(campaignId);
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'concluida',
          pauseReason: '',
          pendingCount: 0,
          completedAt: new Date(),
        });
        break;
      }

      // Check opt-out / reply / duplicate / instances / lead profile in one parallel batch
      const [
        optCheck,
        persistentOpt,
        existingSession,
        alreadyLoggedOutbound,
        userInstances,
        matchedLead,
      ] = await Promise.all([
        isPhoneOptedOutOrDiscarded(ownerUid, nextItem.phone),
        findPersistentOptOutMatch(ownerUid, nextItem.phone).catch(() => null),
        findLeadSessionByPhone(ownerUid, nextItem.phone),
        hasCampaignSentOutboundToPhone(ownerUid, campaign.id, nextItem.phone),
        listInstancesForUser(ownerUid),
        findLeadByPhoneForUser(ownerUid, nextItem.phone),
      ]);

      if (optCheck.blocked || persistentOpt) {
        await updateCampaignQueueItem(nextItem.id, {
          status: 'skipped_optout',
          lastError: optCheck.reason || persistentOpt?.reason || 'Contato descadastrado.',
          processedAt: new Date(),
        });
        await recalculateCampaignCountersFromQueue(campaignId);
        continue;
      }

      // Check if contact already replied via inbound message since campaign start
      if (campaign.startedAt) {
        const repliedSinceStart = await hasInboundReplySinceForPhone(
          ownerUid,
          nextItem.phone,
          new Date(campaign.startedAt)
        ).catch(() => false);
        if (repliedSinceStart) {
          await updateCampaignQueueItem(nextItem.id, {
            status: 'skipped_replied',
            lastError: 'Contato respondeu — disparo subsequente interrompido.',
            processedAt: new Date(),
          });
          await recalculateCampaignCountersFromQueue(campaignId);
          continue;
        }
      }

      // Post-crash duplicate protection: verify if outbound for this campaign + phone already completed in message_logs
      if (alreadyLoggedOutbound) {
        await updateCampaignQueueItem(nextItem.id, {
          status: 'skipped_duplicate',
          lastError: 'Envio já registrado no histórico desta campanha (duplicidade evitada).',
          processedAt: new Date(),
        });
        await recalculateCampaignCountersFromQueue(campaignId);
        continue;
      }

      let targetInst: (typeof userInstances)[number] | undefined;
      if (campaign.instanceId === 'auto_rotate') {
        const readyList =
          campaign.mode === 'simulacao'
            ? userInstances.filter((i) => !i.pausedManually)
            : userInstances.filter((i) => isInstanceConnectedLive(i));
        if (readyList.length > 0) {
          targetInst = readyList[nextItem.position % readyList.length];
        }
      } else {
        targetInst = userInstances.find((i) => i.id === campaign!.instanceId);
      }

      if (!targetInst) {
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'pausada',
          pauseReason:
            campaign.mode === 'real'
              ? 'Pausa automática: nenhuma conexão WhatsApp ativa ou disponível para disparo.'
              : 'Pausa automática: instância vinculada não encontrada.',
          accountHealthStatus: 'warning',
          pausedAt: new Date(),
        });
        break;
      }

      if (targetInst.pausedManually) {
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'pausada',
          pauseReason: `Pausa automática: a conexão WhatsApp "${targetInst.name}" está pausada manualmente.`,
          accountHealthStatus: 'warning',
          pausedAt: new Date(),
        });
        break;
      }

      if (campaign.mode === 'real' && !isInstanceConnectedLive(targetInst)) {
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'pausada',
          pauseReason: `Pausa automática: WhatsApp "${targetInst.name}" está desconectado. Reconecte e clique em Retomar.`,
          accountHealthStatus: 'warning',
          pausedAt: new Date(),
        });
        break;
      }

      // Render message using Library Templates (without unnecessarily repeating prior approach) or custom pool
      let chosenTemplateId = '';
      let chosenTemplateName = '';
      let chosenTemplateCategory = '';
      let rawTemplateText = '';

      if (libraryTemplates.length > 0) {
        const previousUsed = await listPreviousTemplateIdsForPhone(ownerUid, nextItem.phone);
        const freshCandidates = libraryTemplates.filter((t) => !previousUsed.has(t.id));
        const candidateList = freshCandidates.length > 0 ? freshCandidates : libraryTemplates;
        const picked = candidateList[Math.floor(Math.random() * candidateList.length)];
        chosenTemplateId = picked.id;
        chosenTemplateName = picked.name;
        chosenTemplateCategory = picked.category;
        rawTemplateText = picked.body;
      } else {
        const drawn = drawNextTemplate();
        rawTemplateText = drawn.template;
      }

      const matchedSiteProject =
        (nextItem.leadId ? siteProjectByLeadId.get(nextItem.leadId) : undefined) ||
        siteProjectByPhoneTail.get(sanitizePhoneDigits(nextItem.phone).slice(-8));
      const sitePreviewUrl = matchedSiteProject
        ? `${resolveServerBaseUrl()}/site-preview/${encodeURIComponent(matchedSiteProject.slug)}`
        : '';

      const renderedBody = renderProspectingMessage(rawTemplateText, {
        name: matchedLead?.name || nextItem.leadName || nextItem.phone,
        company: matchedLead?.company || nextItem.leadName || '',
        role: matchedLead?.role || '',
        city: matchedLead?.city || '',
        service: defaultServiceLabel,
        sellerName: ownerSellerName,
        sitePreviewUrl,
      }).trim();

      if (!renderedBody || renderedBody.length < 2) {
        await updateCampaignQueueItem(nextItem.id, {
          status: 'failed',
          attempts: (nextItem.attempts || 0) + 1,
          lastError: 'Modelo de mensagem vazio após renderização.',
          processedAt: new Date(),
        });
        await recalculateCampaignCountersFromQueue(campaignId);
        continue;
      }

      const nextAttempts = (nextItem.attempts || 0) + 1;
      const itemIdempotencyKey = `camp_${campaign.id}_${nextItem.id}_a${nextAttempts}`;
      const claimedItem = await claimCampaignQueueItem(nextItem.id, {
        instanceId: targetInst.id,
        templateId: chosenTemplateId,
        templateName: chosenTemplateName,
        templateCategory: chosenTemplateCategory,
        renderedBody,
        attempts: nextAttempts,
        idempotencyKey: itemIdempotencyKey,
      });
      if (!claimedItem) {
        continue;
      }

      const minSec =
        campaign.mode === 'simulacao' ? 1 : Math.max(5, Number(campaign.minDelaySec) || 30);
      const maxSec =
        campaign.mode === 'simulacao'
          ? 2
          : campaign.intervalMode === 'fixed'
            ? minSec
            : Math.max(minSec, Number(campaign.maxDelaySec) || minSec);
      const plannedDelaySec =
        campaign.intervalMode === 'fixed'
          ? minSec
          : Math.round(minSec + Math.random() * Math.max(0, maxSec - minSec));

      // Dispatch strictly serialized per WhatsApp instance via shared mutex lock (with AI Agent)
      const sendOutcome = await runWithInstanceLock(targetInst.id, async () => {
        if (pausedCampaignSignals.has(campaignId)) {
          return { ok: false, abortedByPause: true as const };
        }
        const latestCamp = await getCampaignByIdForUser(ownerUid, campaignId);
        if (!latestCamp || latestCamp.status !== 'em_execucao') {
          return { ok: false, abortedByPause: true as const };
        }
        if (latestCamp.mode === 'simulacao') {
          return { ok: true, messageId: `sim_${Date.now()}_${nextItem.position}` };
        }
        const latestInst = (await getInstanceForUser(ownerUid, targetInst!.id)) || targetInst!;
        if (latestInst.pausedManually) {
          return {
            ok: false,
            error: `Conexão WhatsApp "${latestInst.name}" pausada manualmente.`,
            classifiedError: {
              category: 'disconnected' as const,
              temporary: false,
              triggersAutoPause: true,
              requiresReconnect: false,
              message: `Conexão WhatsApp "${latestInst.name}" pausada manualmente.`,
            },
          };
        }
        if (!isInstanceConnectedLive(latestInst)) {
          return {
            ok: false,
            error: `WhatsApp "${latestInst.name}" desconectou durante a fila.`,
            classifiedError: {
              category: 'disconnected' as const,
              temporary: false,
              triggersAutoPause: true,
              requiresReconnect: true,
              message: `WhatsApp "${latestInst.name}" desconectou durante a fila.`,
            },
          };
        }
        return await dispatchRealWhatsAppOnServer({
          instance: latestInst,
          phone: nextItem.phone,
          message: renderedBody,
          simulateTyping: Boolean(latestCamp.simulateTyping),
        });
      });

      if ('abortedByPause' in sendOutcome && sendOutcome.abortedByPause) {
        await updateCampaignQueueItem(nextItem.id, {
          status: 'pending',
          attempts: nextItem.attempts || 0,
        });
        await recalculateCampaignCountersFromQueue(campaignId);
        break;
      }

      const dispatchResult = sendOutcome as {
        ok: boolean;
        messageId?: string;
        jid?: string;
        error?: string;
        classifiedError?: ClassifiedWhatsAppError;
      };

      let latestCounters: Awaited<ReturnType<typeof recalculateCampaignCountersFromQueue>> | null = null;
      if (dispatchResult.ok) {
        const externalId = dispatchResult.messageId || '';
        const postSendOps: Promise<unknown>[] = [
          createMessageLogForUser(ownerUid, {
            instanceId: targetInst.id,
            leadId: nextItem.leadId || 'direct',
            campaignId: campaign.id,
            templateId: chosenTemplateId,
            templateName: chosenTemplateName,
            templateCategory: chosenTemplateCategory,
            leadName: nextItem.leadName || nextItem.phone,
            phone: nextItem.phone,
            direction: 'outbound',
            body: renderedBody,
            status: 'sent',
            externalId,
          }).catch(() => null),
          updateCampaignQueueItem(nextItem.id, {
            status: 'sent',
            lastError: '',
            rejectedReason: '',
            externalMessageId: externalId,
            intervalAppliedSec: plannedDelaySec,
            processedAt: new Date(),
          }),
          updateCampaignControlStateForUser(ownerUid, campaignId, {
            consecutiveFailures: 0,
            accountHealthStatus: 'healthy',
          }),
        ];

        if (campaign.mode === 'real') {
          postSendOps.push(incrementInstanceSentToday(ownerUid, targetInst.id).catch(() => {}));
          recentOutboundCampaignByPhone.set(`${ownerUid}:${nextItem.phone}`, {
            campaignId: campaign.id,
            ts: Date.now(),
          });
          const jidDigits = dispatchResult.jid
            ? sanitizePhoneDigits(extractPhoneFromJid(dispatchResult.jid))
            : '';
          if (jidDigits && jidDigits !== nextItem.phone) {
            recentOutboundCampaignByPhone.set(`${ownerUid}:${jidDigits}`, {
              campaignId: campaign.id,
              ts: Date.now(),
            });
          }
          if (
            matchedSiteProject &&
            (matchedSiteProject.status === 'rascunho' ||
              matchedSiteProject.status === 'previa_gerada')
          ) {
            postSendOps.push(
              updateSiteProjectForUser(ownerUid, matchedSiteProject.id, {
                status: 'abordado',
                campaignId: campaign.id,
                instanceId: targetInst.id,
              }).catch(() => null)
            );
          }
          if (nextItem.leadId && !nextItem.leadId.startsWith('direct')) {
            postSendOps.push(
              updateLeadStageForUser(
                ownerUid,
                nextItem.leadId,
                matchedLead?.stage === 'novo' ? 'contatado' : matchedLead?.stage || 'contatado',
                new Date().toISOString().slice(0, 40)
              ).catch(() => {})
            );
          }
          if (
            campaign.aiAgentEnabled &&
            linkedAgent &&
            existingSession?.status !== 'opted_out' &&
            ownerProfile?.plan === 'escala'
          ) {
            postSendOps.push(
              upsertLeadSessionForUser(ownerUid, {
                leadId: nextItem.leadId || matchedLead?.id || 'direct',
                phone: nextItem.phone,
                leadName: matchedLead?.name || nextItem.leadName || nextItem.phone,
                companyName: matchedLead?.company || nextItem.leadName || nextItem.phone,
                businessSegment: matchedLead?.role || '',
                campaignId: campaign.id,
                campaignName: campaign.name,
                agentId: linkedAgent.id,
                agentName: linkedAgent.name,
                instanceId: targetInst.id,
                originTemplateId: chosenTemplateId,
                originTemplateName: chosenTemplateName,
                originTemplateBody: renderedBody,
                status: 'active',
                handoffAlertActive: false,
                commercialStatus: 'Aguardando resposta (Agente IA ativo)',
                lastError: '',
              }).catch(() => {})
            );
          }
        }

        await Promise.all(postSendOps);
        latestCounters = await recalculateCampaignCountersFromQueue(campaignId);
        processedInCurrentBatch += 1;
      } else {
        const errText = dispatchResult.error || 'Falha ao enviar mensagem.';
        const classified: ClassifiedWhatsAppError =
          dispatchResult.classifiedError || classifyWhatsAppTransportError(errText);
        const restriction = detectAccountRestrictionSignal(errText);

        // 1. Destinatário inválido / sem conta no WhatsApp -> rejeitado pelo provedor
        if (classified.category === 'invalid_recipient') {
          await createMessageLogForUser(ownerUid, {
            instanceId: targetInst.id,
            leadId: nextItem.leadId || 'direct',
            campaignId: campaign.id,
            templateId: chosenTemplateId,
            templateName: chosenTemplateName,
            templateCategory: chosenTemplateCategory,
            leadName: nextItem.leadName || nextItem.phone,
            phone: nextItem.phone,
            direction: 'outbound',
            body: renderedBody,
            status: 'rejected',
            errorMessage: errText,
          }).catch(() => {});

          await updateCampaignQueueItem(nextItem.id, {
            status: 'rejected',
            rejectedReason: errText,
            lastError: errText,
            intervalAppliedSec: plannedDelaySec,
            processedAt: new Date(),
          });
          await recalculateCampaignCountersFromQueue(campaignId);
          continue;
        }

        // 2. Desconexão ou sessão deslogada -> preserva contato na fila como pending e pausa para reconexão
        if (classified.category === 'auth_logged_out' || classified.category === 'disconnected') {
          await createMessageLogForUser(ownerUid, {
            instanceId: targetInst.id,
            leadId: nextItem.leadId || 'direct',
            campaignId: campaign.id,
            templateId: chosenTemplateId,
            templateName: chosenTemplateName,
            templateCategory: chosenTemplateCategory,
            leadName: nextItem.leadName || nextItem.phone,
            phone: nextItem.phone,
            direction: 'outbound',
            body: renderedBody,
            status: 'failed',
            errorMessage: errText,
          }).catch(() => {});

          await updateCampaignQueueItem(nextItem.id, {
            status: 'pending',
            lastError: errText,
            scheduledAfter: null,
          });
          if (classified.requiresReconnect) {
            await updateInstanceForUser(ownerUid, targetInst.id, {
              status: 'disconnected',
              lastError: errText,
            }).catch(() => {});
          }
          await evaluateAndApplyAutomaticProtection({
            ownerUid,
            instanceId: targetInst.id,
            campaignId,
            signalType: classified.category,
            detail: errText,
          }).catch(() => {});
          await recalculateCampaignCountersFromQueue(campaignId);
          await updateCampaignControlStateForUser(ownerUid, campaignId, {
            status: 'pausada',
            consecutiveFailures: (campaign.consecutiveFailures || 0) + 1,
            accountHealthStatus: classified.category === 'auth_logged_out' ? 'restricted' : 'warning',
            pauseReason: `Pausa automática: WhatsApp "${targetInst.name}" desconectado ou sem autorização (${errText.slice(0, 180)}). Reconecte antes de retomar.`,
            pausedAt: new Date(),
          });
          break;
        }

        // 3. Restrição real, spam ou rate limit retornado pelo provedor/WhatsApp -> registra rejeição e pausa
        if (classified.category === 'rate_limited' || restriction.restricted) {
          await createMessageLogForUser(ownerUid, {
            instanceId: targetInst.id,
            leadId: nextItem.leadId || 'direct',
            campaignId: campaign.id,
            templateId: chosenTemplateId,
            templateName: chosenTemplateName,
            templateCategory: chosenTemplateCategory,
            leadName: nextItem.leadName || nextItem.phone,
            phone: nextItem.phone,
            direction: 'outbound',
            body: renderedBody,
            status: 'rejected',
            errorMessage: errText,
          }).catch(() => {});

          await updateCampaignQueueItem(nextItem.id, {
            status: 'rejected',
            rejectedReason: errText,
            lastError: errText,
            intervalAppliedSec: plannedDelaySec,
            processedAt: new Date(),
          });
          await updateInstanceForUser(ownerUid, targetInst.id, {
            restrictionReason: errText,
            lastError: errText,
          }).catch(() => {});
          await evaluateAndApplyAutomaticProtection({
            ownerUid,
            instanceId: targetInst.id,
            campaignId,
            signalType: classified.category === 'rate_limited' ? 'rate_limited' : 'restriction_or_spam',
            detail: errText,
          }).catch(() => {});
          await recalculateCampaignCountersFromQueue(campaignId);
          await updateCampaignControlStateForUser(ownerUid, campaignId, {
            status: 'pausada',
            consecutiveFailures: (campaign.consecutiveFailures || 0) + 1,
            accountHealthStatus: 'restricted',
            pauseReason: `Pausa de proteção: o provedor/WhatsApp retornou restrição ou limite técnico (${errText.slice(0, 180)}).`,
            pausedAt: new Date(),
          });
          break;
        }

        // 4. Falha transitória (timeout / rede) -> retentativa controlada com backoff exponencial (até 3 tentativas)
        if (classified.temporary && nextAttempts < 3) {
          const backoffMs = computeExponentialBackoffMs(nextAttempts, 3000, 30000);
          await updateCampaignQueueItem(nextItem.id, {
            status: 'pending',
            lastError: `Tentativa ${nextAttempts}/3 falhou (${errText.slice(0, 180)}). Nova tentativa agendada.`,
            scheduledAfter: new Date(Date.now() + backoffMs),
          });
          await recalculateCampaignCountersFromQueue(campaignId);
          const shouldContinueAfterRetryQueue = await sleepInterruptibleForCampaign(
            campaignId,
            Math.min(5000, backoffMs)
          );
          if (!shouldContinueAfterRetryQueue) break;
          continue;
        }

        // 5. Falha definitiva após tentativas
        await createMessageLogForUser(ownerUid, {
          instanceId: targetInst.id,
          leadId: nextItem.leadId || 'direct',
          campaignId: campaign.id,
          templateId: chosenTemplateId,
          templateName: chosenTemplateName,
          templateCategory: chosenTemplateCategory,
          leadName: nextItem.leadName || nextItem.phone,
          phone: nextItem.phone,
          direction: 'outbound',
          body: renderedBody,
          status: 'failed',
          errorMessage: errText,
        }).catch(() => {});

        await updateCampaignQueueItem(nextItem.id, {
          status: 'failed',
          lastError: errText,
          intervalAppliedSec: plannedDelaySec,
          processedAt: new Date(),
        });

        const nextConsecutiveFailures = (campaign.consecutiveFailures || 0) + 1;
        const refreshed = await recalculateCampaignCountersFromQueue(campaignId);
        const totalTried =
          (refreshed?.sentCount || 0) +
          (refreshed?.failedCount || 0) +
          (refreshed?.rejectedCount || 0);
        const failureRate =
          totalTried > 0
            ? ((refreshed?.failedCount || 0) + (refreshed?.rejectedCount || 0)) / totalTried
            : 0;

        if (nextConsecutiveFailures >= 3 || (totalTried >= 5 && failureRate >= 0.4)) {
          await updateCampaignControlStateForUser(ownerUid, campaignId, {
            status: 'pausada',
            consecutiveFailures: nextConsecutiveFailures,
            accountHealthStatus: 'warning',
            pauseReason: `Pausa automática de segurança: ${nextConsecutiveFailures} falha(s) consecutiva(s) ou taxa elevada de rejeição (${Math.round(
              failureRate * 100
            )}%). Revise os contatos e a conexão antes de retomar.`,
            pausedAt: new Date(),
          });
          break;
        }

        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          consecutiveFailures: nextConsecutiveFailures,
          accountHealthStatus: 'warning',
        });
      }

      // Check if more pending items exist before waiting
      if (latestCounters && latestCounters.pendingCount === 0) {
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'concluida',
          pauseReason: '',
          pendingCount: 0,
          completedAt: new Date(),
        });
        break;
      }
      const remainingItem = await getNextPendingQueueItem(campaignId);
      const pendingRetryMs = remainingItem ? null : await getNextRetryWakeupMs(campaignId);
      if (!remainingItem && pendingRetryMs === null) {
        await recalculateCampaignCountersFromQueue(campaignId);
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'concluida',
          pauseReason: '',
          pendingCount: 0,
          completedAt: new Date(),
        });
        break;
      }

      const effectiveBatchSize = campaign.batchSize ?? 0;
      const effectiveBatchPauseSec = campaign.batchPauseSec ?? 0;
      const isBatchBoundary =
        effectiveBatchSize > 0 &&
        effectiveBatchPauseSec > 0 &&
        processedInCurrentBatch > 0 &&
        processedInCurrentBatch % effectiveBatchSize === 0;

      const waitMs = isBatchBoundary
        ? (campaign.mode === 'simulacao' ? 2 : effectiveBatchPauseSec) * 1000
        : plannedDelaySec * 1000;

      const shouldContinue = await sleepInterruptibleForCampaign(campaignId, waitMs);
      if (!shouldContinue) {
        break;
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado na fila da campanha.';
    console.error(`Campaign worker error (${campaignId}):`, msg);
    await updateCampaignControlStateForUser(ownerUid, campaignId, {
      status: 'pausada',
      pauseReason: `Pausa automática: ${msg.slice(0, 260)}`,
      accountHealthStatus: 'warning',
      pausedAt: new Date(),
    }).catch(() => {});
  } finally {
    activeCampaignWorkers.delete(campaignId);
  }
}

function isValidInstanceId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function isGeminiConfigured(): boolean {
  const k = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(k && k !== 'MY_GEMINI_API_KEY' && k.length > 10);
}

const GEMINI_FREE_TIER_MODELS = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
const geminiModelCooldownUntil = new Map<string, number>();

function extractGeminiErrorMeta(err: unknown): {
  statusCode: number;
  isQuotaExceeded: boolean;
  isAuthError: boolean;
  retryDelaySec: number;
  rawMessage: string;
} {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  const statusProp = Number((err as { status?: unknown; code?: unknown } | undefined)?.status || 0);
  const codeProp = Number((err as { code?: unknown } | undefined)?.code || 0);

  let statusCode = statusProp || codeProp || 0;
  if (!statusCode) {
    if (/"code"\s*:\s*429\b|\b429\b|RESOURCE_EXHAUSTED/i.test(rawMessage)) statusCode = 429;
    else if (/"code"\s*:\s*403\b|PERMISSION_DENIED/i.test(rawMessage)) statusCode = 403;
    else if (/"code"\s*:\s*400\b|API_KEY_INVALID/i.test(rawMessage)) statusCode = 400;
    else if (/"code"\s*:\s*503\b|UNAVAILABLE/i.test(rawMessage)) statusCode = 503;
  }

  const isQuotaExceeded =
    statusCode === 429 ||
    /RESOURCE_EXHAUSTED|quota|rate[- ]?limit|generate_content_free_tier_requests/i.test(rawMessage);
  const isAuthError =
    statusCode === 403 ||
    statusCode === 400 ||
    /API_KEY_INVALID|PERMISSION_DENIED|API key not valid/i.test(rawMessage);

  let retryDelaySec = 0;
  const retryMatch = rawMessage.match(/"retryDelay"\s*:\s*"(\d+)(?:\.\d+)?s"/i);
  if (retryMatch) {
    retryDelaySec = Number(retryMatch[1]) || 0;
  }

  return { statusCode, isQuotaExceeded, isAuthError, retryDelaySec, rawMessage };
}

function formatGeminiErrorForUser(err: unknown): string {
  const meta = extractGeminiErrorMeta(err);
  if (meta.isAuthError) {
    return 'Chave da API Gemini inválida ou sem permissão. Verifique a chave em Settings > Secrets.';
  }
  if (meta.isQuotaExceeded) {
    return 'Cota da API Gemini atingida no plano gratuito neste momento. Aguarde alguns minutos ou selecione uma chave com faturamento ativo em Settings > Secrets para automações ilimitadas.';
  }
  return meta.rawMessage.slice(0, 260) || 'Erro ao consultar a API Gemini.';
}

type GeminiContentInput =
  | string
  | {
      parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      >;
    };

async function generateGeminiContentResilient(
  ai: GoogleGenAI,
  params: {
    contents: GeminiContentInput;
    config?: Record<string, unknown>;
    preferredModels?: readonly string[];
  }
) {
  const now = Date.now();
  const baseCandidates = params.preferredModels || GEMINI_FREE_TIER_MODELS;
  const activeCandidates = baseCandidates.filter(
    (m) => (geminiModelCooldownUntil.get(m) || 0) <= now
  );
  const candidates =
    activeCandidates.length > 0
      ? activeCandidates
      : [...baseCandidates].sort(
          (a, b) => (geminiModelCooldownUntil.get(a) || 0) - (geminiModelCooldownUntil.get(b) || 0)
        );

  let lastError: unknown;
  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: params.config,
        });
        geminiModelCooldownUntil.delete(model);
        return res;
      } catch (err) {
        lastError = err;
        const meta = extractGeminiErrorMeta(err);

        if (meta.isAuthError) {
          throw err;
        }

        const isShortBurst =
          (meta.isQuotaExceeded && meta.retryDelaySec > 0 && meta.retryDelaySec <= 12) ||
          meta.statusCode === 503;
        if (isShortBurst && attempt === 0) {
          const waitMs = Math.min(12000, Math.max(1500, (meta.retryDelaySec || 2) * 1000));
          await new Promise((r) => setTimeout(r, waitMs));
          continue;
        }

        if (meta.isQuotaExceeded) {
          const isDailyCap =
            meta.retryDelaySec > 15 || /PerDay|FreeTier|daily/i.test(meta.rawMessage);
          const cooldownMs = isDailyCap
            ? Math.min(Math.max(meta.retryDelaySec * 1000, 15 * 60 * 1000), 60 * 60 * 1000)
            : 45 * 1000;
          geminiModelCooldownUntil.set(model, Date.now() + cooldownMs);
          console.warn(
            `Gemini quota limit on ${model}; cooling down ${Math.round(cooldownMs / 1000)}s and falling back if available.`
          );
          break;
        }

        throw err;
      }
    }
  }
  throw lastError;
}

function sanitizePhoneDigits(raw: string): string {
  return normalizePhoneBR(raw);
}

function buildBrazilianPhoneVariants(cleanPhone: string): string[] {
  const variants = [cleanPhone];
  if (cleanPhone.startsWith('55') && cleanPhone.length === 13 && cleanPhone[4] === '9') {
    variants.push(cleanPhone.slice(0, 4) + cleanPhone.slice(5));
  } else if (cleanPhone.startsWith('55') && cleanPhone.length === 12) {
    variants.push(`${cleanPhone.slice(0, 4)}9${cleanPhone.slice(4)}`);
  }
  return variants;
}

function extractPhoneFromJid(jid: string | undefined): string {
  if (!jid) return '';
  const local = jid.split('@')[0] || '';
  return local.split(':')[0] || local;
}

function extractBodyFromWAMessage(msgContent: unknown): string {
  if (!msgContent || typeof msgContent !== 'object') return '';
  const m = msgContent as Record<string, unknown>;
  const direct =
    (typeof m.conversation === 'string' && m.conversation) ||
    ((m.extendedTextMessage as { text?: string } | undefined)?.text ?? '') ||
    ((m.imageMessage as { caption?: string } | undefined)?.caption ?? '') ||
    ((m.videoMessage as { caption?: string } | undefined)?.caption ?? '') ||
    ((m.documentMessage as { caption?: string } | undefined)?.caption ?? '') ||
    ((m.buttonsResponseMessage as { selectedDisplayText?: string } | undefined)?.selectedDisplayText ?? '') ||
    ((m.listResponseMessage as { title?: string } | undefined)?.title ?? '');

  if (direct && String(direct).trim()) return String(direct).trim();

  const wrapped =
    (m.ephemeralMessage as { message?: unknown } | undefined)?.message ||
    (m.viewOnceMessage as { message?: unknown } | undefined)?.message ||
    (m.viewOnceMessageV2 as { message?: unknown } | undefined)?.message ||
    (m.documentWithCaptionMessage as { message?: unknown } | undefined)?.message;

  return wrapped ? extractBodyFromWAMessage(wrapped) : '';
}

function extractTimestampDateFromWAMessage(rawTs: unknown): Date {
  if (!rawTs) return new Date();
  let sec = 0;
  if (typeof rawTs === 'number') {
    sec = rawTs;
  } else if (typeof rawTs === 'bigint') {
    sec = Number(rawTs);
  } else if (typeof rawTs === 'object' && rawTs !== null) {
    const obj = rawTs as { toNumber?: () => number; low?: number };
    if (typeof obj.toNumber === 'function') sec = obj.toNumber();
    else if (typeof obj.low === 'number') sec = obj.low;
  }
  if (!Number.isFinite(sec) || sec <= 0) return new Date();
  const ms = sec > 1e12 ? sec : sec * 1000;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function setCachedContactName(instanceId: string, jidOrPhone: string, name: string | undefined | null) {
  const cleanName = (name || '').trim();
  if (!cleanName || !jidOrPhone) return;
  let map = whatsappContactNames.get(instanceId);
  if (!map) {
    map = new Map<string, string>();
    whatsappContactNames.set(instanceId, map);
  }
  map.set(jidOrPhone, cleanName);
  const digits = sanitizePhoneDigits(extractPhoneFromJid(jidOrPhone));
  if (digits.length >= 8) {
    map.set(digits, cleanName);
  }
}

function getCachedContactName(instanceId: string, replyJid?: string, cleanPhone?: string): string {
  const map = whatsappContactNames.get(instanceId);
  if (!map) return '';
  if (replyJid && map.get(replyJid)) return map.get(replyJid) || '';
  if (cleanPhone && map.get(cleanPhone)) return map.get(cleanPhone) || '';
  return '';
}

async function resolveBaileysMessagePhone(
  sock: WASocket,
  remoteJid: string,
  keyObj?: { remoteJidAlt?: string; participant?: string }
): Promise<string> {
  let resolvedPhone = '';
  if (remoteJid.endsWith('@lid')) {
    if (keyObj?.remoteJidAlt && !keyObj.remoteJidAlt.endsWith('@lid')) {
      resolvedPhone = sanitizePhoneDigits(extractPhoneFromJid(keyObj.remoteJidAlt));
    }
    if (!resolvedPhone) {
      try {
        const repo = (
          sock as unknown as {
            signalRepository?: {
              lidMapping?: { getPNForLID?: (lid: string) => Promise<string | null> };
            };
          }
        ).signalRepository?.lidMapping;
        if (repo?.getPNForLID) {
          const pn = await repo.getPNForLID(remoteJid);
          if (pn) resolvedPhone = sanitizePhoneDigits(extractPhoneFromJid(pn));
        }
      } catch {
        // fallback to local map
      }
    }
    if (!resolvedPhone) {
      resolvedPhone = lidToPhoneMap.get(remoteJid) || extractPhoneFromJid(remoteJid);
    }
    if (resolvedPhone && resolvedPhone.length <= 13 && resolvedPhone.startsWith('55')) {
      lidToPhoneMap.set(remoteJid, resolvedPhone);
    }
    return resolvedPhone;
  }
  return sanitizePhoneDigits(extractPhoneFromJid(remoteJid));
}

async function cachePhoneToLidMapping(sock: WASocket, targetJid: string, cleanPhone: string) {
  try {
    const repo = (
      sock as unknown as {
        signalRepository?: {
          lidMapping?: { getLIDForPN?: (pn: string) => Promise<string | null> };
        };
      }
    ).signalRepository?.lidMapping;
    if (repo?.getLIDForPN && cleanPhone) {
      const lid = await repo.getLIDForPN(targetJid);
      if (lid) {
        lidToPhoneMap.set(lid, cleanPhone);
      }
    }
  } catch {
    // ignore mapping lookup failure
  }
}

async function resolveWhatsAppTargetJid(params: {
  socket: WASocket;
  instanceId: string;
  cleanPhone: string;
  explicitReplyJid?: string;
}): Promise<{ ok: true; targetJid: string; resolvedPhone: string } | { ok: false; error: string }> {
  const { socket, instanceId, cleanPhone, explicitReplyJid } = params;
  const mappedReplyJid =
    explicitReplyJid || phoneToReplyJid.get(`${instanceId}:${cleanPhone}`);

  let workingPhone = cleanPhone;

  // If phone is an unresolved 14+ digit LID, try resolving its real phone number via Baileys lidMapping
  if (workingPhone.length >= 14 && !workingPhone.startsWith('55')) {
    const lidJid = mappedReplyJid?.endsWith('@lid') ? mappedReplyJid : `${workingPhone}@lid`;
    const cachedPn = lidToPhoneMap.get(lidJid);
    if (cachedPn && cachedPn.startsWith('55')) {
      workingPhone = cachedPn;
    } else {
      try {
        const repo = (
          socket as unknown as {
            signalRepository?: {
              lidMapping?: { getPNForLID?: (lid: string) => Promise<string | null> };
            };
          }
        ).signalRepository?.lidMapping;
        if (repo?.getPNForLID) {
          const pnJid = await repo.getPNForLID(lidJid);
          const pnDigits = sanitizePhoneDigits(extractPhoneFromJid(pnJid || undefined));
          if (pnDigits.length >= 10 && pnDigits.length <= 13) {
            lidToPhoneMap.set(lidJid, pnDigits);
            workingPhone = pnDigits;
          }
        }
      } catch {
        // fallback below
      }
    }
  }

  const stillLooksLikeLid =
    workingPhone.length >= 14 && !workingPhone.startsWith('55');
  if (stillLooksLikeLid) {
    const lidTarget = mappedReplyJid?.endsWith('@lid')
      ? mappedReplyJid
      : `${workingPhone}@lid`;
    return { ok: true, targetJid: lidTarget, resolvedPhone: workingPhone };
  }

  const variants = buildBrazilianPhoneVariants(workingPhone);
  try {
    const lookups = await Promise.race([
      socket.onWhatsApp(...variants.map((v) => `${v}@s.whatsapp.net`)),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 8000)),
    ]);
    if (Array.isArray(lookups) && lookups.length > 0) {
      const valid = lookups.find((entry) => entry?.exists && entry?.jid);
      if (valid?.jid) {
        const canonical = jidNormalizedUser(valid.jid);
        const canonicalDigits = sanitizePhoneDigits(extractPhoneFromJid(canonical));
        return {
          ok: true,
          targetJid: canonical,
          resolvedPhone: canonicalDigits || workingPhone,
        };
      }
      const anyNotFound = lookups.every((entry) => entry && entry.exists === false);
      if (anyNotFound) {
        if (mappedReplyJid) {
          return { ok: true, targetJid: mappedReplyJid, resolvedPhone: workingPhone };
        }
        return { ok: false, error: `Número ${workingPhone} sem conta ativa no WhatsApp.` };
      }
    }
  } catch {
    // Proceed with standard JID if lookup transiently fails
  }

  return {
    ok: true,
    targetJid: mappedReplyJid || `${workingPhone}@s.whatsapp.net`,
    resolvedPhone: workingPhone,
  };
}

function pushInboundMessage(instanceId: string, evt: InboundMessageEvent) {
  const list = inboundQueues.get(instanceId) || [];
  list.push(evt);
  if (list.length > 200) {
    list.shift();
  }
  inboundQueues.set(instanceId, list);
}

function isOptOutMessage(text: string): boolean {
  const lower = text.toLowerCase();
  return /\b(parar|pare de|nao quero|não quero|sair da lista|remover meu|descadastrar|me tire|spam|lgpd|não tenho interesse e pare|bloqueia)\b/i.test(
    lower
  );
}

async function dispatchRealWhatsAppOnServer(params: {
  instance: {
    id: string;
    engine: string;
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayInstanceName: string;
    accessTokenEncrypted?: string;
  };
  phone: string;
  replyJid?: string;
  message: string;
  simulateTyping?: boolean;
}): Promise<{
  ok: boolean;
  messageId?: string;
  jid?: string;
  error?: string;
  classifiedError?: ClassifiedWhatsAppError;
}> {
  try {
    const cleanPhone = sanitizePhoneDigits(params.phone);
    const mappedReplyJid =
      params.replyJid || phoneToReplyJid.get(`${params.instance.id}:${cleanPhone}`);

    if (cleanPhone.length < 10 && !mappedReplyJid) {
      return {
        ok: false,
        error: 'Número inválido para envio.',
        classifiedError: {
          category: 'invalid_recipient',
          temporary: false,
          triggersAutoPause: false,
          requiresReconnect: false,
          message: 'Número inválido para envio.',
        },
      };
    }

    if (params.instance.engine === 'baileys_native') {
      const session = baileysSessions.get(params.instance.id);
      if (!session || session.status !== 'connected' || !session.socket) {
        const msg = 'Instância WhatsApp (Baileys) não está conectada no servidor.';
        return {
          ok: false,
          error: msg,
          classifiedError: classifyWhatsAppTransportError(msg),
        };
      }

      const resolved = await resolveWhatsAppTargetJid({
        socket: session.socket,
        instanceId: params.instance.id,
        cleanPhone,
        explicitReplyJid: mappedReplyJid,
      });
      if (!resolved.ok) {
        return {
          ok: false,
          error: resolved.error,
          classifiedError: {
            category: 'invalid_recipient',
            temporary: false,
            triggersAutoPause: false,
            requiresReconnect: false,
            message: resolved.error,
          },
        };
      }

      const { targetJid, resolvedPhone } = resolved;

      if (params.simulateTyping !== false) {
        try {
          await session.socket.sendPresenceUpdate('composing', targetJid);
          const typingMs = Math.min(2600, Math.max(800, params.message.length * 20));
          await new Promise((r) => setTimeout(r, typingMs));
          await session.socket.sendPresenceUpdate('paused', targetJid);
        } catch {
          // best effort
        }
      }

      const sent = await Promise.race([
        session.socket.sendMessage(targetJid, { text: params.message.trim() }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Tempo limite excedido ao enviar pelo WhatsApp (timeout).')), 20_000)
        ),
      ]);
      if (!sent || !sent.key?.id) {
        const msg = 'WhatsApp não confirmou o envio da mensagem.';
        return {
          ok: false,
          error: msg,
          classifiedError: classifyWhatsAppTransportError(msg),
        };
      }
      if (sent.message && session.recentMessages) {
        if (session.recentMessages.size >= 400) {
          const oldestKey = session.recentMessages.keys().next().value;
          if (oldestKey) session.recentMessages.delete(oldestKey);
        }
        session.recentMessages.set(sent.key.id, sent.message);
      }

      phoneToReplyJid.set(`${params.instance.id}:${resolvedPhone}`, targetJid);
      if (targetJid.endsWith('@s.whatsapp.net')) {
        cachePhoneToLidMapping(session.socket, targetJid, resolvedPhone).catch(() => {});
      }
      return { ok: true, messageId: sent.key.id, jid: targetJid };
    }

    if (!params.instance.gatewayUrl || !params.instance.gatewayInstanceName) {
      return {
        ok: false,
        error: 'Gateway externo não configurado.',
        classifiedError: {
          category: 'disconnected',
          temporary: false,
          triggersAutoPause: true,
          requiresReconnect: true,
          message: 'Gateway externo não configurado.',
        },
      };
    }

    const resolvedGatewayKey =
      params.instance.gatewayApiKey ||
      (params.instance.accessTokenEncrypted
        ? getDecryptedInstanceSecrets(params.instance as never).accessToken
        : '');

    const extRes = await sendViaExternalGateway({
      engine: params.instance.engine as EngineType,
      gatewayUrl: params.instance.gatewayUrl,
      gatewayApiKey: resolvedGatewayKey,
      gatewayInstanceName: params.instance.gatewayInstanceName,
      phone: cleanPhone,
      message: params.message.trim(),
    });
    return { ok: true, messageId: extRes.messageId };
  } catch (err) {
    const classifiedError = classifyWhatsAppTransportError(err);
    return {
      ok: false,
      error: classifiedError.message,
      classifiedError,
    };
  }
}

function containsPriceLeak(text: string): boolean {
  if (!text) return false;
  return /r\$\s*\d|\b\d{3,5}(?:[.,]\d{2})?\s*(?:reais|conto|parcelas?|a vista|à vista|no pix)\b|\b\d{1,2}\s*x\s*(?:de\s*r?\$?\s*\d|sem juros)\b/i.test(
    text
  );
}

function detectInterestOrBudgetInquiry(text?: string): boolean {
  if (!text) return false;
  const lower = text.toLowerCase();
  return (
    /\b(quanto\s+custa|quanto\s+fica|quanto\s+[eé]|qual\s+(o\s+)?valor|quais\s+(os\s+)?valores|me\s+passa\s+(o\s+)?(valor|pre[cç]o|or[cç]amento)|or[cç]amento|orcamento|tabela\s+de\s+pre[cç]os?|pre[cç]os?|valores|investimento|mensalidade|quanto\s+cobram|valor\s+do\s+projeto|manda\s+(a\s+)?proposta|quero\s+(um\s+)?or[cç]amento|tenho\s+interesse|me\s+interessei|gostei\s+da\s+ideia|quero\s+contratar|quero\s+fechar|vamos\s+fechar|como\s+fa[cç]o\s+para\s+contratar|aceita\s+(pix|cart[aã]o|boleto)|parcela(mento|m)?)\b/i.test(
      lower
    ) ||
    /\b(pre[cç]o|valor)\b\s*\?/i.test(lower)
  );
}

interface AgentBehaviorConfig {
  responseLength: 'ultra_curto' | 'curto' | 'equilibrado' | 'detalhado';
  maxReplyChars: number;
  maxSentences: number;
  maxQuestionsPerReply: number;
  toneOfVoice: 'informal_whatsapp' | 'consultivo_direto' | 'formal_corporativo';
  useEmojis: boolean;
  responseDelayMinSec: number;
  responseDelayMaxSec: number;
  debounceSeconds: number;
  simulateTyping: boolean;
  autoReplyMode: 'all_assigned' | 'only_business_hours' | 'draft_only';
  businessHoursStart: number;
  businessHoursEnd: number;
}

function clampServerInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function resolveAgentBehaviorConfig(agent?: Partial<{
  responseLength: string | null;
  maxReplyChars: number | null;
  maxSentences: number | null;
  maxQuestionsPerReply: number | null;
  toneOfVoice: string | null;
  useEmojis: boolean | null;
  responseDelayMinSec: number | null;
  responseDelayMaxSec: number | null;
  debounceSeconds: number | null;
  simulateTyping: boolean | null;
  autoReplyMode: string | null;
  businessHoursStart: number | null;
  businessHoursEnd: number | null;
}> | null): AgentBehaviorConfig {
  const responseLength =
    agent?.responseLength === 'ultra_curto' ||
    agent?.responseLength === 'curto' ||
    agent?.responseLength === 'equilibrado' ||
    agent?.responseLength === 'detalhado'
      ? agent.responseLength
      : 'curto';

  const defaultCharsByLength =
    responseLength === 'ultra_curto'
      ? 140
      : responseLength === 'curto'
        ? 220
        : responseLength === 'equilibrado'
          ? 340
          : 520;

  const defaultSentencesByLength =
    responseLength === 'ultra_curto'
      ? 1
      : responseLength === 'curto'
        ? 2
        : responseLength === 'equilibrado'
          ? 3
          : 4;

  const toneOfVoice =
    agent?.toneOfVoice === 'informal_whatsapp' ||
    agent?.toneOfVoice === 'consultivo_direto' ||
    agent?.toneOfVoice === 'formal_corporativo'
      ? agent.toneOfVoice
      : 'consultivo_direto';

  const autoReplyMode =
    agent?.autoReplyMode === 'all_assigned' ||
    agent?.autoReplyMode === 'only_business_hours' ||
    agent?.autoReplyMode === 'draft_only'
      ? agent.autoReplyMode
      : 'all_assigned';

  const minSec = clampServerInt(agent?.responseDelayMinSec, 0, 180, 4);
  const maxSec = Math.max(minSec, clampServerInt(agent?.responseDelayMaxSec, 0, 300, 10));

  return {
    responseLength,
    maxReplyChars: clampServerInt(agent?.maxReplyChars, 80, 600, defaultCharsByLength),
    maxSentences: clampServerInt(agent?.maxSentences, 1, 5, defaultSentencesByLength),
    maxQuestionsPerReply: clampServerInt(agent?.maxQuestionsPerReply, 0, 1, 1),
    toneOfVoice,
    useEmojis: Boolean(agent?.useEmojis),
    responseDelayMinSec: minSec,
    responseDelayMaxSec: maxSec,
    debounceSeconds: clampServerInt(agent?.debounceSeconds, 0, 60, 6),
    simulateTyping: agent?.simulateTyping !== false,
    autoReplyMode,
    businessHoursStart: clampServerInt(agent?.businessHoursStart, 0, 23, 8),
    businessHoursEnd: clampServerInt(agent?.businessHoursEnd, 1, 24, 19),
  };
}

function isWithinSaoPauloHours(startHour: number, endHour: number): boolean {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Sao_Paulo',
      hour: 'numeric',
      hour12: false,
    }).format(new Date());
    const currentHour = Number(hourStr) % 24;
    if (startHour === endHour) return true;
    if (startHour < endHour) {
      return currentHour >= startHour && currentHour < endHour;
    }
    return currentHour >= startHour || currentHour < endHour;
  } catch {
    return true;
  }
}

function buildWhatsAppStyleBlock(behavior: AgentBehaviorConfig): string {
  const lengthLabel =
    behavior.responseLength === 'ultra_curto'
      ? 'Ultra curto (1 frase direta, sem rodeios)'
      : behavior.responseLength === 'curto'
        ? 'Curto estilo WhatsApp (1 a 2 frases objetivas)'
        : behavior.responseLength === 'equilibrado'
          ? 'Equilibrado (2 a 3 frases objetivas)'
          : 'Detalhado e claro (até 4 frases curtas)';

  const toneInstruction =
    behavior.toneOfVoice === 'informal_whatsapp'
      ? 'Informal, leve e próximo, como um humano conversando rápido no WhatsApp (sem parecer roteiro).'
      : behavior.toneOfVoice === 'formal_corporativo'
        ? 'Formal, respeitoso e corporativo, mantendo clareza e objetividade.'
        : 'Consultivo e direto: educado, confiante, humano e focado no próximo passo sem enrolação.';

  return `REGRAS RÍGIDAS DE ESTILO, TAMANHO E TOM (OBRIGATÓRIO):
- LIMITE MÁXIMO ABSOLUTO: escreva no máximo ${behavior.maxReplyChars} caracteres e no máximo ${behavior.maxSentences} frase(s) curta(s) (modo: ${lengthLabel}).
- PROIBIDO TEXTÃO: Nunca envie parágrafos longos, listas com marcadores (-, •, 1.), negrito excessivo (**) ou blocos explicativos longos.
- Responda em português do Brasil natural de WhatsApp, sem repetir saudações ("Oi, tudo bem?") se a conversa já estiver em andamento.
- TOM DE VOZ: ${toneInstruction}
- PERGUNTAS: ${behavior.maxQuestionsPerReply === 0 ? 'Não faça perguntas ao final; responda de forma afirmativa e objetiva.' : 'Faça no máximo 1 pergunta curta e direta no final.'}
- EMOJIS: ${behavior.useEmojis ? 'Se combinar, use no máximo 1 emoji discreto.' : 'PROIBIDO usar emojis.'}`;
}

function enforceWhatsAppConciseness(rawText: string, behavior: AgentBehaviorConfig): string {
  let text = (rawText || '').trim();
  if (!text) return '';

  // Clean markdown clutter that looks robotic in WhatsApp
  text = text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '');

  if (!behavior.useEmojis) {
    text = text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '');
  }

  text = text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\n+/g, ' ')
    .trim();

  // Enforce sentence limit strictly so the agent stops sending walls of text
  const splitSentences = (input: string) =>
    input
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const sentences = splitSentences(text);
  if (sentences.length > behavior.maxSentences) {
    const sliced = sentences.slice(0, behavior.maxSentences).join(' ').trim();
    if (sliced.length >= 20) {
      text = sliced;
    }
  }

  // Enforce question limit when set to 0
  if (behavior.maxQuestionsPerReply === 0 && text.includes('?')) {
    const nonQuestionSentences = splitSentences(text).filter((s) => !s.endsWith('?'));
    if (nonQuestionSentences.length > 0 && nonQuestionSentences.join(' ').length >= 20) {
      text = nonQuestionSentences.join(' ');
    }
  }

  // Hard character cap with clean sentence/word boundary preservation
  if (text.length > behavior.maxReplyChars) {
    const candidate = text.slice(0, behavior.maxReplyChars).trim();
    const lastSentenceEnd = Math.max(
      candidate.lastIndexOf('. '),
      candidate.lastIndexOf('! '),
      candidate.lastIndexOf('? '),
      candidate.endsWith('.') || candidate.endsWith('!') || candidate.endsWith('?')
        ? candidate.length - 1
        : -1
    );
    if (lastSentenceEnd >= Math.floor(behavior.maxReplyChars * 0.45)) {
      text = candidate.slice(0, lastSentenceEnd + 1).trim();
    } else {
      const lastSpace = candidate.lastIndexOf(' ');
      const cut = lastSpace >= Math.floor(behavior.maxReplyChars * 0.5)
        ? candidate.slice(0, lastSpace).trim()
        : candidate;
      text = /[.!?]$/.test(cut) ? cut : `${cut.replace(/[,:;–—-]+$/, '')}.`;
    }
  }

  return text.trim();
}

function getAgentCategoryInstruction(category: string | undefined): {
  roleTitle: string;
  missionRule: string;
} {
  switch (category) {
    case 'qualificacao_sdr':
      return {
        roleTitle: 'ESPECIALISTA EM QUALIFICAÇÃO & PRÉ-VENDA (SDR)',
        missionRule:
          'Sua prioridade é qualificar o cliente com perguntas curtas e inteligentes (necessidade, urgência, perfil e momento de compra), gerar valor e encaminhar/preparar para o fechamento.',
      };
    case 'agendamento':
      return {
        roleTitle: 'ESPECIALISTA EM AGENDAMENTO & ATENDIMENTO',
        missionRule:
          'Sua prioridade é responder dúvidas essenciais de forma objetiva e conduzir o cliente para marcar uma data, horário, avaliação, consulta, visita ou reunião.',
      };
    case 'atendimento_suporte':
      return {
        roleTitle: 'ATENDENTE DE SUPORTE / SAC & DÚVIDAS',
        missionRule:
          'Sua prioridade é ajudar o cliente com clareza, empatia e precisão usando exclusivamente a Base de Conhecimento treinada (funcionamento, prazos, garantia, entregas, trocas ou suporte). Só acione humano se o caso exigir verificação interna.',
      };
    case 'pos_venda_retencao':
      return {
        roleTitle: 'ESPECIALISTA EM PÓS-VENDA, RETENÇÃO & UPSELL',
        missionRule:
          'Sua prioridade é garantir boa experiência após a compra, resolver eventuais atritos, incentivar continuidade/renovação e sugerir upgrades ou recompras quando fizer sentido.',
      };
    case 'cobranca_recuperacao':
      return {
        roleTitle: 'ESPECIALISTA EM RECUPERAÇÃO DE VENDAS & PENDÊNCIAS',
        missionRule:
          'Sua prioridade é retomar contatos, orçamentos parados, carrinhos abandonados ou pagamentos pendentes com educação e praticidade, descobrindo o motivo da pausa e facilitando a conclusão.',
      };
    case 'custom':
      return {
        roleTitle: 'AGENTE TREINADO SOB MEDIDA',
        missionRule:
          'Execute rigorosamente a missão, o estilo e os objetivos definidos no treinamento abaixo.',
      };
    case 'vendas_diretas':
    default:
      return {
        roleTitle: 'CONSULTOR COMERCIAL & VENDEDOR (CLOSER)',
        missionRule:
          'Sua prioridade é entender o que o cliente procura, recomendar a melhor opção do catálogo treinado, contornar objeções com segurança e conduzir até o fechamento/pedido/link.',
      };
  }
}

function buildUniversalAgentSystemPrompt(params: {
  agentName: string;
  companyName: string;
  agentCategory?: string;
  businessNiche?: string;
  targetAudience?: string;
  specialty: string;
  pricingCatalog: string;
  knowledgeBase?: string;
  objectionPlaybook?: string;
  closingGoal?: string;
  forbiddenTopics?: string;
  pricePolicyMode?: string;
  systemGuidelines: string;
  behavior: AgentBehaviorConfig;
  leadConfig: Awaited<ReturnType<typeof getLeadAiConfigForUser>>;
  activeAuthorization: string;
  hasExplicitLeadPriceOverride: boolean;
  canPresentConfiguredPrice: boolean;
  hasHumanHistory: boolean;
}): string {
  const cfg = params.leadConfig;
  const strategy = cfg.closingStrategy;
  const roleMeta = getAgentCategoryInstruction(params.agentCategory);
  const priceRuleBlock = params.hasExplicitLeadPriceOverride
    ? `MODO DE PREÇO LIBERADO PARA ESTE LEAD (REGRA INDIVIDUAL):
- Você ESTÁ autorizado a apresentar EXCLUSIVAMENTE o valor e as condições abaixo quando o cliente perguntar ou demonstrar interesse:
  • Produto/Serviço configurado: ${cfg.interestedService || params.specialty || 'Solução principal'}
  • Valor padrão configurado: R$ ${cfg.standardPrice.toFixed(2)}
  • Orçamento autorizado: R$ ${cfg.minAuthorizedBudget > 0 ? cfg.minAuthorizedBudget.toFixed(2) : cfg.standardPrice.toFixed(2)} até R$ ${cfg.maxAuthorizedBudget > 0 ? cfg.maxAuthorizedBudget.toFixed(2) : cfg.standardPrice.toFixed(2)}
  • Negociação permitida pelo agente: ${cfg.allowNegotiation ? 'SIM' : 'NÃO'}
  • Desconto máximo autorizado: ${cfg.maxDiscountPercent}% (${cfg.requireHumanApprovalForDiscount ? 'EXIGE aprovação humana antes de conceder desconto' : 'pode aplicar até este teto se o cliente pedir'})
  • Condições de pagamento autorizadas: ${cfg.authorizedPaymentTerms || 'PIX ou Cartão'}
  • Limite de parcelamento: ${cfg.installmentLimit || 'Conforme catálogo'}
${cfg.commercialNotes ? `  • Observações comerciais do lead: ${cfg.commercialNotes}` : ''}
- NUNCA ultrapasse os limites configurados acima (preço mínimo, desconto máximo, parcelamento ou forma de pagamento). Se o cliente pedir algo fora desses limites, NÃO prometa e gere um aviso (needsAuthorization = true).`
    : params.canPresentConfiguredPrice
      ? `MODO DE PREÇO LIBERADO (VENDA DIRETA PELO CATÁLOGO TREINADO):
- Você ESTÁ autorizado a informar preços, planos, formas de pagamento, frete/prazos e condições que constem explicitamente no CATÁLOGO / OFERTAS e na BASE DE CONHECIMENTO deste agente.
- Responda com segurança e conduza para o fechamento (pedido, link, PIX ou agendamento).
- Só gere aviso humano (needsAuthorization = true) se o cliente pedir um desconto não autorizado no treinamento, condição fora do padrão, pedido corporativo sob medida ou pedir explicitamente para falar com um atendente humano.`
      : `MODO DE PREÇO BLOQUEADO (AVISO ANTES DE INFORMAR PREÇO):
- PROIBIÇÃO ABSOLUTA DE PREÇOS: NUNCA fale preço, valor, faixa de preço, orçamento em R$, parcelamento ou condições financeiras para este lead — NEM MESMO se o cliente perguntar diretamente "quanto custa?", "qual o valor?", "me passa o preço" ou "qual o orçamento?".
- Assim que o cliente perguntar preço/orçamento, demonstrar interesse real em contratar, pedir proposta personalizada, desconto ou condições de pagamento, você DEVE gerar um aviso (needsAuthorization = true) para o responsável autorizar ou assumir.`;

  const authBlock = params.activeAuthorization
    ? `\nAUTORIZAÇÃO ESPECÍFICA CONCEDIDA PELO RESPONSÁVEL PARA ESTE LEAD:\n${params.activeAuthorization}\n(Execute estritamente dentro desta autorização e nunca extrapole o que foi aprovado.)`
    : '';

  const humanMemoryBlock = params.hasHumanHistory
    ? `\nCONTINUIDADE APÓS ATENDIMENTO HUMANO:\n- O responsável humano já interagiu nesta conversa anteriormente. Leia TODO o histórico abaixo.\n- NUNCA repita perguntas, explicações ou ofertas que o atendente humano já respondeu.\n- Retome com naturalidade do exato ponto em que a conversa parou.`
    : '';

  return `Você é ${params.agentName}, atuando como ${roleMeta.roleTitle} na empresa ${params.companyName}.
CLASSIFICAÇÃO & MISSÃO PRINCIPAL:
- Nicho / Segmento de atuação: ${params.businessNiche || 'Produtos e Serviços em Geral'}
- Especialidade: ${params.specialty}
${params.targetAudience ? `- Público-alvo ideal: ${params.targetAudience}` : ''}
- Objetivo da conversa: ${params.closingGoal || roleMeta.missionRule}
- Regra de papel: ${roleMeta.missionRule}

CATÁLOGO DE PRODUTOS / SERVIÇOS, PLANOS E CONDIÇÕES TREINADAS:
${params.pricingCatalog}
${params.knowledgeBase ? `\nBASE DE CONHECIMENTO DA EMPRESA (PRAZOS, ENTREGA, GARANTIA, FUNCIONAMENTO E REGRAS):\n${params.knowledgeBase}` : ''}
${params.objectionPlaybook ? `\nTREINAMENTO DE OBJEÇÕES & PERGUNTAS FREQUENTES (SIGA ESTAS RESPOSTAS):\n${params.objectionPlaybook}` : ''}
${params.systemGuidelines ? `\nDIRETRIZES COMPLEMENTARES DE ATENDIMENTO:\n${params.systemGuidelines}` : ''}
${params.forbiddenTopics ? `\nPROIBIÇÕES ESPECÍFICAS DESTE AGENTE (NUNCA DIGA OU FAÇA):\n${params.forbiddenTopics}` : ''}

${priceRuleBlock}${authBlock}${humanMemoryBlock}

REGRAS DE CONDUÇÃO POR SITUAÇÃO (CONFIGURADAS PARA ESTE LEAD):
- Situação A (Interesse sem fechamento imediato): ${strategy.situationAInterest}
- Situação B (Pergunta de preço): ${strategy.situationBPriceInquiry}
- Situação C (Pedido de desconto): ${strategy.situationCDiscountRequest}
- Situação D (Condições de pagamento): ${strategy.situationDPaymentNegotiation}
- Situação E (Pronto para fechar): ${strategy.situationEReadyToClose}
- Situação F (Condição especial / fora do padrão): ${strategy.situationFSpecialCondition}
- Situação G (Objeção complexa): ${strategy.situationGComplexObjection}

INTELIGÊNCIA DE OPORTUNIDADES E ESTADOS COMERCIAIS:
- NÃO classifique uma resposta simples ou saudação ("oi", "bom dia", "quem é?", "sim") como interesse real de compra! Saudação inicial = "conversa_iniciada".
- Use EXATAMENTE um dos 12 estados em commercialState:
  1. primeiro_contato
  2. conversa_iniciada
  3. necessidade_identificada
  4. interesse_demonstrado
  5. servico_apresentado
  6. preco_apresentado
  7. negociacao_em_andamento
  8. aguardando_aprovacao
  9. pronto_para_fechar
  10. venda_concluida
  11. sem_interesse
  12. atendimento_humano

QUANDO GERAR AVISO DE AUTORIZAÇÃO / INTERVENÇÃO HUMANA (needsAuthorization = true):
Gere aviso SOMENTE quando acontecer uma destas situações:
- real_interest: Cliente demonstrou interesse real E o agente/lead estiver no MODO DE PREÇO BLOQUEADO (se o modo de preço for CATÁLOGO LIBERADO, você mesmo responde e conduz a venda sem pausar!).
- special_payment: Cliente pediu forma de pagamento especial fora das autorizadas.
- discount_request: Cliente pediu desconto não autorizado ou acima do teto permitido.
- ready_to_close_condition: Cliente quer fechar, mas pediu condição fora do catálogo/treinamento que exige validação humana.
- custom_proposal: Cliente pediu orçamento personalizado não coberto pelo catálogo.
- human_approval_needed: Cliente pediu para falar com um humano ou apresentou demanda que foge da alçada do agente.
- outside_permissions: Cliente pediu algo fora das permissões configuradas para o agente.
- insufficient_info: Informação essencial não consta no treinamento/catálogo para responder com segurança.

Quando needsAuthorization = true:
- NUNCA prometa desconto, prazo, condição especial ou valor não autorizado.
- Responda de forma curta e cordial avisando que está validando com a equipe responsável da ${params.companyName} para dar retorno em seguida.
- Defina commercialState = "aguardando_aprovacao", needsAuthorization = true, noticeType, noticePriority ("alta" | "media" | "baixa"), reason, suggestedNextAction, requestedActionType, requestedActionDetails e conversationSummary.

${buildWhatsAppStyleBlock(params.behavior)}

REGRAS DE SEGURANÇA E VERACIDADE:
- Adapte 100% do vocabulário ao produto/serviço cadastrado neste agente (nunca fale de serviços que não pertencem à empresa acima).
- Nunca misture dados de outros clientes. Consulte apenas este histórico.
- Nunca invente informações, preços, links, depoimentos, garantias ou prazos que não estejam no treinamento.
- Se o cliente pedir para parar/não entrar mais em contato, respeite imediatamente.`;
}

async function runAISalesReplyForSession(params: {
  ownerUid: string;
  inst: {
    id: string;
    ownerUid: string;
    name?: string;
    engine: string;
    status?: string;
    pausedManually?: boolean;
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayInstanceName: string;
    accessTokenEncrypted?: string;
    dailyLimit: number;
    sentToday: number;
  };
  cleanPhone: string;
  replyJid?: string;
  leadId: string;
  leadName: string;
  companyName: string;
  businessSegment: string;
  leadNotes?: string;
  leadMapsUrl?: string;
  leadStage?: string;
  campaignId: string;
  campaignName: string;
  agentId: string;
  originTemplateId?: string;
  originTemplateName?: string;
  originTemplateBody?: string;
  latestInboundBody?: string;
}): Promise<{ ok: boolean; skipped?: string; error?: string; replyText?: string }> {
  const { ownerUid, inst, cleanPhone } = params;
  const lockKey = `${ownerUid}:${cleanPhone}`;
  if (inFlightLeadSessions.has(lockKey)) {
    return { ok: false, skipped: 'in_flight' };
  }
  inFlightLeadSessions.add(lockKey);

  try {
    const ownerSummary = await getUserSummaryByUid(ownerUid);
    if (!ownerSummary || ownerSummary.plan !== 'escala') {
      return { ok: false, skipped: 'escala_plan_required', error: ESCALA_REQUIRED_MESSAGE };
    }
    let agent = await getAgentByIdForUser(ownerUid, params.agentId);
    if (!agent) {
      const allAgents = await listAgentsForUser(ownerUid);
      agent = allAgents.find((a) => a.enabled) || allAgents[0] || null;
    }
    if (!agent || !agent.enabled || agent.pausedManually) {
      return { ok: false, skipped: 'no_enabled_agent' };
    }
    const behavior = resolveAgentBehaviorConfig(agent);

    const session = await upsertLeadSessionForUser(ownerUid, {
      leadId: params.leadId,
      phone: cleanPhone,
      leadName: params.leadName,
      companyName: params.companyName || params.leadName,
      businessSegment: params.businessSegment,
      campaignId: params.campaignId,
      campaignName: params.campaignName || 'Atendimento Autônomo',
      agentId: agent.id,
      agentName: agent.name,
      instanceId: inst.id,
      originTemplateId: params.originTemplateId,
      originTemplateName: params.originTemplateName,
      originTemplateBody: params.originTemplateBody,
    });

    if (
      [
        'awaiting_authorization',
        'paused',
        'human_takeover',
        'transferred',
        'closed',
        'opted_out',
        'converted',
      ].includes(session.status)
    ) {
      return { ok: false, skipped: `status_${session.status}` };
    }

    // Monitoramento compartilhado com o disparador (sem bloqueio por limite diário artificial)
    const secControls = await getOrCreateSecurityControls(ownerUid).catch(() => null);
    if (secControls?.emergencyPauseAll) {
      const pauseErr = 'Parada global de emergência ativa. Resposta automática da IA interrompida.';
      await upsertLeadSessionForUser(ownerUid, {
        leadId: params.leadId,
        phone: cleanPhone,
        leadName: params.leadName,
        companyName: session.companyName,
        businessSegment: session.businessSegment,
        campaignId: session.campaignId,
        campaignName: session.campaignName,
        agentId: agent.id,
        agentName: agent.name,
        instanceId: inst.id,
        lastError: pauseErr,
      });
      return { ok: false, error: pauseErr };
    }

    const liveInst = (await getInstanceForUser(ownerUid, inst.id)) || inst;
    if (liveInst.pausedManually || !isInstanceConnectedLive(liveInst)) {
      const connErr = liveInst.pausedManually
        ? `Conexão WhatsApp "${liveInst.name || liveInst.id}" está pausada manualmente.`
        : `Conexão WhatsApp "${liveInst.name || liveInst.id}" não está conectada para envio da IA.`;
      await recordAIAgentErrorForUser(ownerUid, {
        sessionId: session.id,
        campaignId: session.campaignId,
        agentId: agent.id,
        instanceId: liveInst.id,
        phone: cleanPhone,
        errorType: 'instance_unavailable',
        errorMessage: connErr,
      });
      await upsertLeadSessionForUser(ownerUid, {
        leadId: params.leadId,
        phone: cleanPhone,
        leadName: params.leadName,
        companyName: session.companyName,
        businessSegment: session.businessSegment,
        campaignId: session.campaignId,
        campaignName: session.campaignName,
        agentId: agent.id,
        agentName: agent.name,
        instanceId: liveInst.id,
        lastError: connErr,
      });
      return { ok: false, error: connErr };
    }

    if (params.latestInboundBody && isOptOutMessage(params.latestInboundBody)) {
      const lgpdReply =
        'Entendido! Respeitamos sua decisão e removemos seu contato imediatamente da nossa lista. Você não receberá mais mensagens nossas. Obrigado!';
      await upsertLeadSessionForUser(ownerUid, {
        leadId: params.leadId,
        phone: cleanPhone,
        leadName: params.leadName,
        companyName: session.companyName,
        businessSegment: session.businessSegment,
        campaignId: session.campaignId,
        campaignName: session.campaignName,
        agentId: agent.id,
        agentName: agent.name,
        instanceId: liveInst.id,
        status: 'opted_out',
        salesStage: 'perdido',
        commercialState: 'sem_interesse',
        commercialStatus: 'Descadastrado (LGPD)',
      });
      if (params.leadId && !params.leadId.startsWith('direct')) {
        await updateLeadStageForUser(ownerUid, params.leadId, 'descartado').catch(() => {});
      }
      const sentLgpd = await runWithInstanceLock(liveInst.id, async () =>
        dispatchRealWhatsAppOnServer({
          instance: liveInst,
          phone: cleanPhone,
          replyJid: params.replyJid,
          message: lgpdReply,
          simulateTyping: true,
        })
      );
      if (sentLgpd.ok) {
        await createMessageLogForUser(ownerUid, {
          instanceId: liveInst.id,
          leadId: params.leadId,
          campaignId: session.campaignId,
          leadName: params.leadName,
          phone: cleanPhone,
          direction: 'outbound',
          body: lgpdReply,
          status: 'sent',
          externalId: sentLgpd.messageId || '',
          aiAgentId: agent.id,
        });
        await incrementInstanceSentToday(ownerUid, liveInst.id).catch(() => {});
      }
      return { ok: true, skipped: 'opted_out', replyText: lgpdReply };
    }

    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      const errMsg = 'GEMINI_API_KEY não configurada no servidor.';
      await recordAIAgentErrorForUser(ownerUid, {
        sessionId: session.id,
        campaignId: session.campaignId,
        agentId: agent.id,
        instanceId: inst.id,
        phone: cleanPhone,
        errorType: 'config_error',
        errorMessage: errMsg,
      });
      await upsertLeadSessionForUser(ownerUid, {
        leadId: params.leadId,
        phone: cleanPhone,
        leadName: params.leadName,
        companyName: session.companyName,
        businessSegment: session.businessSegment,
        campaignId: session.campaignId,
        campaignName: session.campaignName,
        agentId: agent.id,
        agentName: agent.name,
        instanceId: inst.id,
        lastError: errMsg,
      });
      return { ok: false, error: errMsg };
    }

    const [isolatedHistory, leadConfig] = await Promise.all([
      getConversationHistoryForPhone(ownerUid, cleanPhone, 24),
      getLeadAiConfigForUser(ownerUid, params.leadId, cleanPhone),
    ]);

    const hasHumanHistory = isolatedHistory.some((m) => m.direction === 'outbound' && !m.aiAgentId);
    const activeAuthorization = (session.activeAuthorization || '').trim();
    const hasExplicitLeadPriceOverride =
      leadConfig.closingStrategy.priceDisclosureMode === 'present_configured_price' &&
      leadConfig.standardPrice > 0;
    const hasAuthKeyword = /pre[çc]o|valor|or[çc]amento|proposta|desconto|parcel|pagamento|condi[çc]|r\$|\d{2,}/i.test(
      activeAuthorization
    );
    const agentCatalogOpen = (agent.pricePolicyMode || 'catalog_open') === 'catalog_open';
    const canPresentConfiguredPrice =
      hasExplicitLeadPriceOverride || hasAuthKeyword || agentCatalogOpen;

    const historyFormatted =
      isolatedHistory.length > 0
        ? isolatedHistory
            .map((m) => {
              const speaker =
                m.direction === 'inbound'
                  ? 'CLIENTE'
                  : m.aiAgentId
                    ? 'AGENTE_IA'
                    : 'RESPONSAVEL_HUMANO';
              return `${speaker}: ${m.body}`;
            })
            .join('\n')
        : params.latestInboundBody
          ? `CLIENTE: ${params.latestInboundBody}`
          : 'CLIENTE: Olá, quero entender melhor.';

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const prompt = `Analise os dados do contato/lead, a configuração comercial individual deste lead, o modelo/mensagem inicial enviada pela campanha, a memória atual desta sessão e o histórico isolado para gerar a próxima resposta ideal no WhatsApp.

DADOS DO CONTATO / LEAD:
- Nome: ${params.leadName}
- Empresa: ${session.companyName || params.companyName || params.leadName}
- Segmento / Interesse: ${session.businessSegment || params.businessSegment || 'Não informado'}
- Notas / Diagnóstico prévio: ${params.leadNotes || 'Sem notas prévias'}
- Link de referência: ${params.leadMapsUrl || 'Não informado'}
- Campanha de origem: ${session.campaignName || 'Atendimento Direto'}
- Modelo inicial enviado: ${session.originTemplateName || params.originTemplateName || 'Mensagem personalizada'}
- Mensagem inicial que iniciou este contato: ${session.originTemplateBody || params.originTemplateBody || '(Ver histórico abaixo)'}

MEMÓRIA ATUAL DA SESSÃO:
- Etapa atual: ${session.salesStage}
- Estado comercial atual: ${session.commercialState || 'primeiro_contato'}
- Necessidades já identificadas: ${session.identifiedNeeds || 'Ainda investigando'}
- Objeções anteriores: ${(session.objections || []).join('; ') || 'Nenhuma registrada'}
- Oferta já apresentada: ${session.presentedOffer || 'Ainda não apresentada'}

HISTÓRICO ISOLADO DESTA CONVERSA:
${historyFormatted}`;

    const aiRes = await generateGeminiContentResilient(ai, {
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: buildUniversalAgentSystemPrompt({
          agentName: agent.name,
          companyName: agent.companyName,
          agentCategory: agent.agentCategory,
          businessNiche: agent.businessNiche,
          targetAudience: agent.targetAudience,
          specialty: agent.specialty,
          pricingCatalog: agent.pricingCatalog,
          knowledgeBase: agent.knowledgeBase,
          objectionPlaybook: agent.objectionPlaybook,
          closingGoal: agent.closingGoal,
          forbiddenTopics: agent.forbiddenTopics,
          pricePolicyMode: agent.pricePolicyMode,
          systemGuidelines: agent.systemGuidelines,
          behavior,
          leadConfig,
          activeAuthorization,
          hasExplicitLeadPriceOverride,
          canPresentConfiguredPrice,
          hasHumanHistory,
        }),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            replyMessage: {
              type: Type.STRING,
              description:
                `Mensagem natural e curta para WhatsApp com no máximo ${behavior.maxReplyChars} caracteres e ${behavior.maxSentences} frase(s), respeitando rigorosamente o treinamento e os limites configurados.`,
            },
            salesStage: {
              type: Type.STRING,
              description:
                'Um entre: abertura, investigacao, interesse, proposta, objecao, fechamento, venda_concluida, perdido.',
            },
            commercialState: {
              type: Type.STRING,
              description:
                'Um entre: primeiro_contato, conversa_iniciada, necessidade_identificada, interesse_demonstrado, servico_apresentado, preco_apresentado, negociacao_em_andamento, aguardando_aprovacao, pronto_para_fechar, venda_concluida, sem_interesse, atendimento_humano.',
            },
            identifiedNeeds: {
              type: Type.STRING,
              description: 'Resumo atualizado das necessidades, preferências ou pedidos identificados do cliente.',
            },
            newObjection: {
              type: Type.STRING,
              description: 'Nova objeção detectada nesta fala (vazio se nenhuma).',
            },
            presentedOffer: {
              type: Type.STRING,
              description: 'Resumo da solução/oferta apresentada até agora (vazio se ainda não ofertou).',
            },
            proposalSent: {
              type: Type.BOOLEAN,
              description: 'True somente se preço/proposta autorizados foram efetivamente apresentados nesta conversa.',
            },
            saleCompleted: {
              type: Type.BOOLEAN,
              description: 'True SOMENTE se o cliente confirmou claramente que vai fechar/contratar.',
            },
            needsAuthorization: {
              type: Type.BOOLEAN,
              description:
                'True quando exigir autorização ou intervenção humana (interesse real com preço bloqueado, pedido de desconto fora do teto, condição especial, proposta personalizada, fora das permissões ou info insuficiente).',
            },
            noticeType: {
              type: Type.STRING,
              description:
                'Um entre: real_interest, special_payment, discount_request, ready_to_close_condition, custom_proposal, human_approval_needed, outside_permissions, insufficient_info.',
            },
            noticePriority: {
              type: Type.STRING,
              description: 'Prioridade do aviso: alta, media ou baixa.',
            },
            requestedActionType: {
              type: Type.STRING,
              description: 'Tipo de ação solicitada ao responsável (ex: Autorizar envio de preço, Aprovar desconto de 10%, Assumir proposta personalizada).',
            },
            requestedActionDetails: {
              type: Type.STRING,
              description: 'Detalhes objetivos do pedido do cliente ou condição solicitada.',
            },
            suggestedNextAction: {
              type: Type.STRING,
              description: 'Próxima ação sugerida para o responsável autorizar ou executar.',
            },
            conversationSummary: {
              type: Type.STRING,
              description: 'Resumo claro e executivo da conversa até o momento.',
            },
            realInterestDetected: {
              type: Type.BOOLEAN,
              description:
                'True quando o cliente demonstrar interesse real de contratação, pedir preço/proposta ou quiser fechar.',
            },
            handoffAlertReason: {
              type: Type.STRING,
              description:
                'Motivo claro em 1 frase do aviso/alerta gerado para o responsável.',
            },
            commercialStatus: {
              type: Type.STRING,
              description: 'Status comercial curto (ex: Em investigação, Aguardando autorização comercial).',
            },
            shouldTransferToHuman: {
              type: Type.BOOLEAN,
              description:
                'True quando precisar pausar o agente para aguardar autorização humana ou assumir conversa.',
            },
            leadStageRecommendation: {
              type: Type.STRING,
              description: 'Um entre: respondeu, qualificado, descartado.',
            },
          },
          required: [
            'replyMessage',
            'salesStage',
            'commercialState',
            'identifiedNeeds',
            'newObjection',
            'presentedOffer',
            'proposalSent',
            'saleCompleted',
            'needsAuthorization',
            'noticeType',
            'noticePriority',
            'requestedActionType',
            'requestedActionDetails',
            'suggestedNextAction',
            'conversationSummary',
            'realInterestDetected',
            'handoffAlertReason',
            'commercialStatus',
            'shouldTransferToHuman',
            'leadStageRecommendation',
          ],
        },
      },
    });

    const parsed = JSON.parse((aiRes.text || '{}').trim()) as {
      replyMessage?: string;
      salesStage?: string;
      commercialState?: string;
      identifiedNeeds?: string;
      newObjection?: string;
      presentedOffer?: string;
      proposalSent?: boolean;
      saleCompleted?: boolean;
      needsAuthorization?: boolean;
      noticeType?: string;
      noticePriority?: string;
      requestedActionType?: string;
      requestedActionDetails?: string;
      suggestedNextAction?: string;
      conversationSummary?: string;
      realInterestDetected?: boolean;
      handoffAlertReason?: string;
      commercialStatus?: string;
      shouldTransferToHuman?: boolean;
      leadStageRecommendation?: string;
    };

    let replyText = enforceWhatsAppConciseness(parsed.replyMessage || '', behavior);
    if (!replyText) return { ok: false, error: 'Resposta vazia da IA.' };

    const explicitInterestOrBudgetSignal =
      !canPresentConfiguredPrice &&
      (Boolean(parsed.realInterestDetected) ||
        ['interesse_demonstrado', 'preco_apresentado', 'pronto_para_fechar', 'aguardando_aprovacao'].includes(
          parsed.commercialState || ''
        ) ||
        ['interesse', 'proposta', 'fechamento'].includes(parsed.salesStage || '') ||
        detectInterestOrBudgetInquiry(params.latestInboundBody));

    let needsAuth = Boolean(
      parsed.needsAuthorization ||
        parsed.shouldTransferToHuman ||
        explicitInterestOrBudgetSignal
    );
    let resolvedNoticeType = (parsed.noticeType || 'real_interest').trim();
    let resolvedReason = (
      parsed.handoffAlertReason ||
      parsed.requestedActionDetails ||
      parsed.identifiedNeeds ||
      (explicitInterestOrBudgetSignal
        ? 'Lead demonstrou interesse ou solicitou valores/orçamento — assuma manualmente para enviar proposta.'
        : '')
    ).trim();

    // Hard server-side guardrail: never allow prices/values (R$) or installments to leak when not authorized for this lead.
    if (!canPresentConfiguredPrice && containsPriceLeak(replyText)) {
      needsAuth = true;
      resolvedNoticeType = 'real_interest';
      resolvedReason =
        resolvedReason ||
        'Lead perguntou sobre valores e a configuração deste lead exige autorização antes de informar preços.';
      replyText = enforceWhatsAppConciseness(
        `Perfeito! Acabei de acionar o responsável da ${agent.companyName} para te passar a proposta certinha.`,
        behavior
      );
    }

    // Re-verify human did not pause/take over/lock while Gemini was generating
    const latestSession = await findLeadSessionByPhone(ownerUid, cleanPhone);
    if (
      latestSession &&
      [
        'awaiting_authorization',
        'paused',
        'human_takeover',
        'transferred',
        'closed',
        'opted_out',
        'converted',
      ].includes(latestSession.status)
    ) {
      return { ok: false, skipped: `status_${latestSession.status}` };
    }

    // Serialize AI reply through the shared per-instance dispatch mutex so it never collides with active campaigns
    const sendResult = await runWithInstanceLock(liveInst.id, async () => {
      const freshInst = (await getInstanceForUser(ownerUid, liveInst.id)) || liveInst;
      if (freshInst.pausedManually || !isInstanceConnectedLive(freshInst)) {
        const msg = freshInst.pausedManually
          ? `Conexão WhatsApp "${freshInst.name || freshInst.id}" pausada manualmente.`
          : `Conexão WhatsApp "${freshInst.name || freshInst.id}" não está conectada para envio.`;
        return {
          ok: false,
          error: msg,
          classifiedError: classifyWhatsAppTransportError(msg),
        };
      }
      return await dispatchRealWhatsAppOnServer({
        instance: freshInst,
        phone: cleanPhone,
        replyJid: params.replyJid,
        message: replyText,
        simulateTyping: behavior.simulateTyping,
      });
    });

    if (!sendResult.ok) {
      const sendErr = sendResult.error || 'Falha ao enviar resposta pelo WhatsApp.';
      const classifiedSendErr =
        sendResult.classifiedError || classifyWhatsAppTransportError(sendErr);
      if (classifiedSendErr.requiresReconnect) {
        await updateInstanceForUser(ownerUid, liveInst.id, {
          status: 'disconnected',
          lastError: sendErr,
        }).catch(() => {});
      } else if (
        classifiedSendErr.category === 'rate_limited' ||
        detectAccountRestrictionSignal(sendErr).restricted
      ) {
        await updateInstanceForUser(ownerUid, liveInst.id, {
          restrictionReason: sendErr,
          lastError: sendErr,
        }).catch(() => {});
        await evaluateAndApplyAutomaticProtection({
          ownerUid,
          instanceId: liveInst.id,
          campaignId: session.campaignId,
          agentId: agent.id,
          signalType:
            classifiedSendErr.category === 'rate_limited'
              ? 'rate_limited'
              : 'restriction_or_spam',
          detail: sendErr,
        }).catch(() => {});
      }
      await recordAIAgentErrorForUser(ownerUid, {
        sessionId: session.id,
        campaignId: session.campaignId,
        agentId: agent.id,
        instanceId: liveInst.id,
        phone: cleanPhone,
        errorType: classifiedSendErr.category || 'whatsapp_send_failed',
        errorMessage: sendErr,
      });
      await upsertLeadSessionForUser(ownerUid, {
        leadId: params.leadId,
        phone: cleanPhone,
        leadName: params.leadName,
        companyName: session.companyName,
        businessSegment: session.businessSegment,
        campaignId: session.campaignId,
        campaignName: session.campaignName,
        agentId: agent.id,
        agentName: agent.name,
        instanceId: liveInst.id,
        lastError: sendErr,
      });
      return { ok: false, error: sendErr };
    }

    await createMessageLogForUser(ownerUid, {
      instanceId: inst.id,
      leadId: params.leadId,
      campaignId: session.campaignId,
      leadName: params.leadName,
      phone: cleanPhone,
      direction: 'outbound',
      body: replyText,
      status: 'sent',
      externalId: sendResult.messageId || '',
      aiAgentId: agent.id,
    });
    await incrementInstanceSentToday(ownerUid, inst.id).catch(() => {});

    const existingObjections = Array.isArray(session.objections) ? session.objections : [];
    const trimmedNewObj = (parsed.newObjection || '').trim();
    const updatedObjections =
      trimmedNewObj && !existingObjections.includes(trimmedNewObj)
        ? [...existingObjections, trimmedNewObj]
        : existingObjections;

    const validCommercialStates = [
      'primeiro_contato',
      'conversa_iniciada',
      'necessidade_identificada',
      'interesse_demonstrado',
      'servico_apresentado',
      'preco_apresentado',
      'negociacao_em_andamento',
      'aguardando_aprovacao',
      'pronto_para_fechar',
      'venda_concluida',
      'sem_interesse',
      'atendimento_humano',
    ];

    const validNoticeTypes = [
      'real_interest',
      'special_payment',
      'discount_request',
      'ready_to_close_condition',
      'custom_proposal',
      'human_approval_needed',
      'outside_permissions',
      'insufficient_info',
    ];
    if (!validNoticeTypes.includes(resolvedNoticeType)) {
      resolvedNoticeType = 'human_approval_needed';
    }

    const shouldActivateAlert = Boolean(needsAuth && !parsed.saleCompleted);
    const nextStatus = parsed.saleCompleted
      ? 'converted'
      : shouldActivateAlert
        ? 'awaiting_authorization'
        : 'active';

    const validStages = [
      'abertura',
      'investigacao',
      'interesse',
      'proposta',
      'objecao',
      'fechamento',
      'venda_concluida',
      'perdido',
    ];
    let nextSalesStage = validStages.includes(parsed.salesStage || '')
      ? parsed.salesStage!
      : session.salesStage;
    if (
      shouldActivateAlert &&
      (nextSalesStage === 'abertura' || nextSalesStage === 'investigacao' || nextSalesStage === 'proposta')
    ) {
      nextSalesStage = 'interesse';
    }

    const nextCommercialState = parsed.saleCompleted
      ? 'venda_concluida'
      : shouldActivateAlert
        ? 'aguardando_aprovacao'
        : validCommercialStates.includes(parsed.commercialState || '')
          ? parsed.commercialState!
          : session.commercialState || 'conversa_iniciada';

    const alertReasonText = shouldActivateAlert
      ? (
          resolvedReason ||
          'Situação comercial identificada exige autorização ou intervenção do responsável.'
        )
          .trim()
          .slice(0, 400)
      : session.handoffAlertReason || '';

    const nextCommercialStatus = shouldActivateAlert
      ? 'Aguardando autorização comercial'
      : parsed.commercialStatus || session.commercialStatus;

    const updatedSession = await upsertLeadSessionForUser(ownerUid, {
      leadId: params.leadId,
      phone: cleanPhone,
      leadName: params.leadName,
      companyName: session.companyName,
      businessSegment: session.businessSegment,
      campaignId: session.campaignId,
      campaignName: session.campaignName,
      agentId: agent.id,
      agentName: agent.name,
      instanceId: inst.id,
      status: nextStatus,
      salesStage: nextSalesStage,
      commercialState: nextCommercialState,
      identifiedNeeds: parsed.identifiedNeeds || session.identifiedNeeds,
      objections: updatedObjections,
      presentedOffer: parsed.presentedOffer || session.presentedOffer,
      commercialStatus: nextCommercialStatus,
      proposalSent: canPresentConfiguredPrice ? Boolean(parsed.proposalSent || session.proposalSent) : false,
      saleCompleted: Boolean(parsed.saleCompleted || session.saleCompleted),
      handoffAlertActive: shouldActivateAlert ? true : session.handoffAlertActive,
      handoffAlertReason: alertReasonText,
      handoffAlertAt:
        shouldActivateAlert && !session.handoffAlertActive
          ? new Date()
          : session.handoffAlertAt || null,
      activeAuthorization: shouldActivateAlert ? '' : session.activeAuthorization,
      incrementAiReplies: 1,
      lastError: '',
    });

    if (shouldActivateAlert && updatedSession) {
      const noticePriority = ['alta', 'media', 'baixa'].includes(parsed.noticePriority || '')
        ? parsed.noticePriority!
        : 'alta';
      const noticeResult = await createAgentNoticeForUser(ownerUid, {
        leadId: params.leadId,
        sessionId: updatedSession.id,
        phone: cleanPhone,
        leadName: params.leadName,
        companyName: session.companyName || params.companyName,
        campaignId: session.campaignId,
        campaignName: session.campaignName || 'Atendimento Direto',
        agentId: agent.id,
        agentName: agent.name,
        instanceId: inst.id,
        noticeType: resolvedNoticeType,
        priority: noticePriority,
        conversationSummary:
          parsed.conversationSummary ||
          `Lead ${params.leadName} (${session.companyName || 'empresa'}) interagiu em ${isolatedHistory.length} mensagem(ns).`,
        identifiedNeed: parsed.identifiedNeeds || session.identifiedNeeds || 'Em levantamento',
        reason: alertReasonText,
        suggestedNextAction:
          parsed.suggestedNextAction ||
          'Autorizar condições comerciais específicas ou assumir a conversa para fechamento.',
        requestedActionType: parsed.requestedActionType || resolvedNoticeType,
        requestedActionDetails: parsed.requestedActionDetails || alertReasonText,
      });

      if (noticeResult.created) {
        await createLeadDecisionLogForUser(ownerUid, {
          leadId: params.leadId,
          sessionId: updatedSession.id,
          phone: cleanPhone,
          noticeId: noticeResult.notice.id,
          eventType: 'notice_created',
          title: `Aviso gerado: ${resolvedNoticeType}`,
          description: alertReasonText,
          actorUid: agent.id,
          actorName: agent.name,
          metadata: {
            noticeType: resolvedNoticeType,
            priority: noticePriority,
            commercialState: nextCommercialState,
          },
        }).catch(() => {});
      }
    } else if (parsed.saleCompleted && updatedSession) {
      await createLeadDecisionLogForUser(ownerUid, {
        leadId: params.leadId,
        sessionId: updatedSession.id,
        phone: cleanPhone,
        eventType: 'negotiation_outcome',
        title: 'Venda concluída identificada pelo agente',
        description: parsed.conversationSummary || 'Cliente confirmou contratação.',
        actorUid: agent.id,
        actorName: agent.name,
      }).catch(() => {});
    }

    const targetLeadStage = shouldActivateAlert
      ? 'qualificado'
      : parsed.leadStageRecommendation === 'qualificado' ||
          parsed.leadStageRecommendation === 'descartado' ||
          parsed.leadStageRecommendation === 'respondeu'
        ? parsed.leadStageRecommendation
        : null;

    if (params.leadId && !params.leadId.startsWith('direct') && targetLeadStage) {
      if (params.leadStage !== 'qualificado' || targetLeadStage === 'qualificado') {
        await updateLeadStageForUser(
          ownerUid,
          params.leadId,
          targetLeadStage,
          new Date().toISOString().slice(0, 40)
        ).catch(() => {});
      }
    }

    // Optional real WhatsApp alert to the responsible person if configured and not yet alerted
    if (shouldActivateAlert && !session.handoffAlertActive && updatedSession) {
      (async () => {
        try {
          const ownerProfile = await getUserSummaryByUid(ownerUid);
          if (
            ownerProfile &&
            ownerProfile.adminAlertPhone &&
            ownerProfile.adminAlertInstanceId !== 'off'
          ) {
            const label = session.companyName || params.leadName || cleanPhone;
            const alertMsg =
              `🚨 *AVISO COMERCIAL — Outvance*\n\n` +
              `O agente *${agent.name}* aguardará sua autorização antes de avançar.\n\n` +
              `• *Cliente:* ${label}\n` +
              `• *WhatsApp:* ${cleanPhone}\n` +
              `• *Motivo:* ${alertReasonText}\n` +
              (session.originTemplateName ? `• *Modelo de origem:* ${session.originTemplateName}\n` : '') +
              `\nAcesse *Modelos de Envio → Avisos* para autorizar o agente ou assumir a conversa.`;

            await deliverAdminWhatsAppAlert({
              adminUid: ownerUid,
              alertPhone: ownerProfile.adminAlertPhone,
              alertInstanceId: ownerProfile.adminAlertInstanceId || 'auto',
              message: alertMsg,
            });
          }
        } catch (alertErr) {
          console.warn('Optional handoff WhatsApp alert failed:', alertErr);
        }
      })();
    }

    return { ok: true, replyText };
  } catch (err) {
    const errMsg = formatGeminiErrorForUser(err);
    const rawMsg = err instanceof Error ? err.message : String(err || '');
    console.error('AI agent reply processing error:', rawMsg.slice(0, 400));
    await recordAIAgentErrorForUser(ownerUid, {
      campaignId: params.campaignId,
      agentId: params.agentId,
      instanceId: inst.id,
      phone: cleanPhone,
      errorType: extractGeminiErrorMeta(err).isQuotaExceeded ? 'gemini_quota_exceeded' : 'ai_runtime_error',
      errorMessage: errMsg,
    });
    await upsertLeadSessionForUser(ownerUid, {
      leadId: params.leadId,
      phone: cleanPhone,
      leadName: params.leadName,
      companyName: params.companyName,
      businessSegment: params.businessSegment,
      campaignId: params.campaignId,
      campaignName: params.campaignName,
      agentId: params.agentId,
      agentName: 'Closer IA',
      instanceId: inst.id,
      lastError: errMsg,
    }).catch(() => {});
    return { ok: false, error: errMsg };
  } finally {
    inFlightLeadSessions.delete(lockKey);
  }
}

function isAllowedSheetRedirectUrl(rawUrl: string): boolean {
  const directCheck = isSafeCloudSheetUrl(rawUrl);
  if (directCheck.valid) return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return (
      host.endsWith('.googleusercontent.com') ||
      host.endsWith('.1drv.com') ||
      host.endsWith('.livefilestore.com') ||
      host.endsWith('.sharepoint.com')
    );
  } catch {
    return false;
  }
}

async function fetchCloudSheetCsvSafely(rawSheetUrl: string): Promise<{
  ok: boolean;
  csvText?: string;
  provider?: 'google_sheets' | 'onedrive';
  error?: string;
}> {
  const check = isSafeCloudSheetUrl(rawSheetUrl);
  if (!check.valid || !check.normalizedUrl) {
    return { ok: false, error: check.reason || 'URL da planilha inválida.' };
  }

  let currentUrl = buildGoogleSheetsCsvExportUrl(check.normalizedUrl);
  for (let hop = 0; hop < 5; hop += 1) {
    if (!isAllowedSheetRedirectUrl(currentUrl)) {
      return { ok: false, error: 'Redirecionamento da planilha fora dos domínios permitidos.' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'text/csv,text/plain,*/*',
          'User-Agent': 'Outvance-LegalSync/1.0',
        },
      });
      clearTimeout(timer);

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) {
          return { ok: false, error: 'Redirecionamento sem destino ao acessar planilha.' };
        }
        const resolved = new URL(loc, currentUrl).toString();
        if (resolved.includes('accounts.google.com') || resolved.includes('login.microsoftonline.com')) {
          return {
            ok: false,
            error:
              'A planilha está privada. Compartilhe como "Qualquer pessoa com o link (Leitor)" ou publique como CSV.',
          };
        }
        currentUrl = resolved;
        continue;
      }

      if (!resp.ok) {
        return {
          ok: false,
          error: `Falha ao baixar planilha (${resp.status}). Verifique se o link está público para leitura.`,
        };
      }

      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      const text = await resp.text();
      if (text.length > 5 * 1024 * 1024) {
        return { ok: false, error: 'Planilha excede o limite de 5 MB.' };
      }
      if (contentType.includes('text/html') && /<html|<!doctype/i.test(text.slice(0, 300))) {
        return {
          ok: false,
          error:
            'O link retornou uma página HTML em vez de CSV. No Google Sheets, use o link de compartilhamento da planilha ou Publicar na Web (CSV).',
        };
      }

      return {
        ok: true,
        csvText: text,
        provider: check.provider,
      };
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro de rede ao sincronizar planilha.',
      };
    }
  }

  return { ok: false, error: 'Limite de redirecionamentos excedido ao acessar planilha.' };
}

async function syncCloudSpreadsheetForUser(
  uid: string,
  overrideUrl?: string
): Promise<{
  ok: boolean;
  importedCount: number;
  statusMessage: string;
  error?: string;
}> {
  const cfg = await getLegalProcessConfigForUser(uid);
  const targetUrl = (overrideUrl ?? cfg.sheetUrl ?? '').trim();
  if (!targetUrl) {
    return {
      ok: false,
      importedCount: 0,
      statusMessage: 'Nenhuma URL de planilha configurada.',
      error: 'Informe o link da planilha Google Sheets ou OneDrive antes de sincronizar.',
    };
  }

  const fetched = await fetchCloudSheetCsvSafely(targetUrl);
  if (!fetched.ok || !fetched.csvText) {
    const errMsg = fetched.error || 'Falha ao ler planilha.';
    await upsertLegalProcessConfigForUser(uid, {
      sheetUrl: targetUrl,
      lastSyncStatus: `Erro: ${errMsg}`,
    }).catch(() => {});
    return { ok: false, importedCount: 0, statusMessage: errMsg, error: errMsg };
  }

  const parsedRows = parseSpreadsheetCsv(fetched.csvText);
  if (parsedRows.length === 0) {
    const emptyErr =
      'Nenhuma linha válida encontrada. Verifique as colunas A (Nome), B (CPF 11 dígitos), C (Processo CNJ) e D (Tribunal, ex: TRT2).';
    await upsertLegalProcessConfigForUser(uid, {
      sheetUrl: targetUrl,
      sheetProvider: fetched.provider || 'google_sheets',
      lastSyncStatus: emptyErr,
    }).catch(() => {});
    return { ok: false, importedCount: 0, statusMessage: emptyErr, error: emptyErr };
  }

  const provider = fetched.provider || 'google_sheets';
  const savedCount = await replaceOrUpsertSyncedLegalClientsForUser(uid, parsedRows, provider, true);
  const statusMsg = `${savedCount} cliente(s) sincronizado(s) com sucesso.`;
  await upsertLegalProcessConfigForUser(uid, {
    sheetUrl: targetUrl,
    sheetProvider: provider,
    lastSyncedAt: new Date(),
    lastSyncStatus: statusMsg,
    lastSyncCount: savedCount,
  });

  return { ok: true, importedCount: savedCount, statusMessage: statusMsg };
}

interface DataJudMovementItem {
  nome: string;
  dataHora: string;
  complementos: string[];
}

async function queryDataJudProcess(
  processNumber: string,
  tribunal: string
): Promise<{
  ok: boolean;
  errorCode?: 'missing_key' | 'invalid_tribunal' | 'not_found' | 'http_error';
  error?: string;
  classe?: string;
  orgaoJulgador?: string;
  tribunalDisplay?: string;
  processFormatted?: string;
  movements?: DataJudMovementItem[];
  rawSummary?: string;
}> {
  const apiKey = (process.env.DATAJUD_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      errorCode: 'missing_key',
      error: 'Variável DATAJUD_API_KEY não configurada nos Secrets do servidor.',
    };
  }

  const slug = normalizeTribunalSlug(tribunal);
  if (!/^[a-z0-9]{2,16}$/.test(slug)) {
    return {
      ok: false,
      errorCode: 'invalid_tribunal',
      error: `Tribunal inválido na planilha (${tribunal}). Use siglas como TRT2, TRT15, TST ou TJSP.`,
    };
  }

  const digits = normalizeProcessDigits(processNumber);
  const formattedCnj = formatCnjProcess(digits);
  const endpoint = `https://api-publica.datajud.cnj.jus.br/api_publica_${slug}/_search`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `APIKey ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query: {
          bool: {
            should: [
              { match: { numeroProcesso: digits } },
              { match: { numeroProcesso: formattedCnj } },
            ],
            minimum_should_match: 1,
          },
        },
        size: 1,
      }),
    });
    clearTimeout(timer);

    if (!response.ok) {
      return {
        ok: false,
        errorCode: 'http_error',
        error: `DataJud (${formatTribunalDisplay(slug)}) retornou HTTP ${response.status}.`,
      };
    }

    const payload = (await response.json()) as {
      hits?: {
        hits?: Array<{
          _source?: {
            numeroProcesso?: string;
            classe?: { nome?: string };
            orgaoJulgador?: { nome?: string };
            movimentos?: Array<{
              nome?: string;
              dataHora?: string;
              complementosTabelados?: Array<{ nome?: string; descricao?: string }>;
            }>;
          };
        }>;
      };
    };

    const source = payload.hits?.hits?.[0]?._source;
    if (!source) {
      return {
        ok: false,
        errorCode: 'not_found',
        error: `Processo ${formattedCnj} não localizado no servidor público do ${formatTribunalDisplay(slug)}.`,
      };
    }

    const rawMovs = Array.isArray(source.movimentos) ? source.movimentos : [];
    const sortedMovs: DataJudMovementItem[] = [...rawMovs]
      .sort((a, b) => Date.parse(b.dataHora || '') - Date.parse(a.dataHora || ''))
      .slice(0, 6)
      .map((m) => ({
        nome: (m.nome || 'Movimentação registrada').trim(),
        dataHora: m.dataHora || '',
        complementos: Array.isArray(m.complementosTabelados)
          ? m.complementosTabelados
              .map((c) => [c.descricao, c.nome].filter(Boolean).join(': '))
              .filter(Boolean)
          : [],
      }));

    if (sortedMovs.length === 0) {
      return {
        ok: false,
        errorCode: 'not_found',
        error: `Processo localizado no ${formatTribunalDisplay(slug)}, mas sem movimentações recentes disponíveis.`,
      };
    }

    const lines = sortedMovs.map((m) => {
      const dateStr = m.dataHora
        ? new Date(m.dataHora).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
        : 'Data não informada';
      const comp = m.complementos.length > 0 ? ` (${m.complementos.join(' | ')})` : '';
      return `- ${dateStr}: ${m.nome}${comp}`;
    });

    const rawSummary = [
      `Tribunal: ${formatTribunalDisplay(slug)}`,
      source.classe?.nome ? `Classe: ${source.classe.nome}` : '',
      source.orgaoJulgador?.nome ? `Órgão: ${source.orgaoJulgador.nome}` : '',
      'Movimentações recentes:',
      ...lines,
    ]
      .filter(Boolean)
      .join('\n');

    return {
      ok: true,
      classe: source.classe?.nome || '',
      orgaoJulgador: source.orgaoJulgador?.nome || '',
      tribunalDisplay: formatTribunalDisplay(slug),
      processFormatted: formattedCnj,
      movements: sortedMovs,
      rawSummary,
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      ok: false,
      errorCode: 'http_error',
      error: err instanceof Error ? err.message : 'Erro ao consultar API pública do DataJud.',
    };
  }
}

async function translateDataJudMovementWithGemini(params: {
  clientName: string;
  processNumber: string;
  tribunal: string;
  rawSummary: string;
}): Promise<{ ok: boolean; translatedText?: string; error?: string }> {
  if (!isGeminiConfigured()) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY não configurada nos Secrets do servidor.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const firstName = params.clientName.trim().split(/\s+/)[0] || params.clientName;
  const prompt = `Traduza a movimentação jurídica oficial abaixo do DataJud para uma mensagem de WhatsApp acolhedora, clara e simples para o cliente ${firstName} (nome completo: ${params.clientName}).

Processo: ${params.processNumber} (${params.tribunal})
Dados brutos do tribunal:
${params.rawSummary}

Regras obrigatórias:
1. NUNCA envie jargões jurídicos técnicos crus ("concluso", "julgada procedente em parte", "alvará", "autos", "trânsito em julgado") sem explicar em linguagem humana simples do dia a dia.
2. Se o processo teve ganho / sentença procedente / alvará / decisão favorável: use tom caloroso e comemorativo (ex: "Olha que notícia maravilhosa! Dei uma olhada aqui no sistema do tribunal...").
3. Se o processo está em conclusão / aguardando despacho ou assinatura do juiz / audiência futura: use tom tranquilizador e claro explicando exatamente em que passo está (ex: está na mesa do juiz aguardando análise e assinatura, o que é parte normal do andamento).
4. Seja fiel APENAS aos fatos listados acima. Nunca invente valores em dinheiro, prazos de pagamento ou datas que não estão nos dados.
5. Escreva entre 2 e 4 frases curtas em português do Brasil, prontas para WhatsApp, sem asteriscos excessivos e sem mencionar "DataJud" ou "IA".`;

  try {
    const aiRes = await generateGeminiContentResilient(ai, {
      contents: prompt,
      preferredModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'Você é a assistente acolhedora de um escritório de advocacia trabalhista. Traduza andamentos processuais técnicos do "juridiquês" para uma linguagem humana simples, empática e reconfortante no WhatsApp.',
      },
    });
    const text = (aiRes.text || '').trim();
    if (!text) {
      return { ok: false, error: 'Gemini retornou resposta vazia.' };
    }
    return { ok: true, translatedText: text };
  } catch (err) {
    return { ok: false, error: formatGeminiErrorForUser(err) };
  }
}

const LEGAL_FINANCIAL_HANDOFF_MESSAGE =
  'Como essa parte envolve valores e transferências bancárias, vou pedir para o advogado ou para a nossa secretaria verificar o setor financeiro e te dar o retorno exato por aqui, combinado? Só um minutinho.';

const LEGAL_OTHER_SUBJECT_HANDOFF_MESSAGE =
  'Entendi perfeitamente o seu caso. Para te dar a orientação correta e segura sobre isso, vou passar a sua mensagem agora mesmo para um de nossos advogados especialistas humanos. Um minutinho que já vamos falar com você!';

const LEGAL_ASK_IDENTITY_MESSAGE =
  'Com certeza! Vou puxar a ficha do seu caso agora mesmo no nosso sistema. Para eu localizar com precisão, você poderia me confirmar o seu nome completo e o seu CPF, por favor?';

const LEGAL_CPF_NOT_FOUND_MESSAGE =
  'Não localizei o seu cadastro automaticamente na nossa lista pelo CPF informado. Mas fique tranquilo(a): já transferi a sua conversa para a nossa secretaria humana verificar a sua ficha e te responder por aqui em instantes!';

async function deliverLegalWhatsAppText(params: {
  ownerUid: string;
  instance: Awaited<ReturnType<typeof getInstanceForUser>> | null | undefined;
  phone: string;
  replyJid?: string;
  leadId: string;
  leadName: string;
  text: string;
  simulateOnly: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  if (params.simulateOnly) {
    return { ok: true };
  }
  const inst = params.instance;
  if (!inst) {
    return { ok: false, error: 'Nenhuma instância WhatsApp disponível.' };
  }

  const sendResult = await runWithInstanceLock(inst.id, async () => {
    const freshInst = (await getInstanceForUser(params.ownerUid, inst.id)) || inst;
    if (freshInst.pausedManually || !isInstanceConnectedLive(freshInst)) {
      return {
        ok: false,
        error: `Conexão WhatsApp "${freshInst.name || freshInst.id}" não está conectada.`,
      };
    }
    return await dispatchRealWhatsAppOnServer({
      instance: freshInst,
      phone: params.phone,
      replyJid: params.replyJid,
      message: params.text,
      simulateTyping: true,
    });
  });

  if (!sendResult.ok) {
    return { ok: false, error: sendResult.error || 'Falha ao enviar resposta via WhatsApp.' };
  }

  await createMessageLogForUser(params.ownerUid, {
    instanceId: inst.id,
    leadId: params.leadId || 'direct_legal',
    campaignId: 'legal_process',
    leadName: params.leadName || params.phone,
    phone: params.phone,
    direction: 'outbound',
    body: params.text,
    status: 'sent',
    externalId: sendResult.messageId || '',
    aiAgentId: 'legal_concierge',
  }).catch(() => {});

  await incrementInstanceSentToday(params.ownerUid, inst.id).catch(() => {});
  return { ok: true };
}

async function runLegalProcessConciergeInbound(params: {
  ownerUid: string;
  ownerEmail: string;
  instance?: Awaited<ReturnType<typeof getInstanceForUser>> | null;
  phone: string;
  replyJid?: string;
  senderName: string;
  leadId?: string;
  body: string;
  simulateOnly?: boolean;
}): Promise<{
  handled: boolean;
  outcome?: string;
  replyText?: string;
  rawMovement?: string;
  sessionStatus?: string;
  legalState?: string;
  matchedClientName?: string;
  processNumber?: string;
  tribunal?: string;
  note?: string;
  error?: string;
}> {
  if (!isLegalProcessExclusiveUser(params.ownerEmail)) {
    return { handled: false };
  }

  const cleanPhone = sanitizePhoneDigits(params.phone) || '5511999990000';
  const senderLabel = (params.senderName || cleanPhone).trim().slice(0, 120);
  const existingSession = await findLeadSessionByPhone(params.ownerUid, cleanPhone);

  // Automatic Reactivation after ticket closure (Section 6)
  let sessionWasReopenedFromClosed = false;
  if (existingSession && existingSession.status === 'closed') {
    sessionWasReopenedFromClosed = true;
    await updateLeadSessionControlForUser(params.ownerUid, existingSession.id, {
      status: 'active',
      commercialState: 'conversa_iniciada',
      commercialStatus: 'Atendimento reativado automaticamente após encerramento',
      handoffAlertActive: false,
      handoffAlertReason: '',
    });
    await updateLeadSessionLegalStateForUser(params.ownerUid, existingSession.id, 'idle', '');
  }

  // Silence Rule: While in human takeover / awaiting authorization / paused / transferred / opted_out, bot stays 100% silent
  if (
    existingSession &&
    !sessionWasReopenedFromClosed &&
    ['human_takeover', 'awaiting_authorization', 'paused', 'transferred', 'opted_out'].includes(
      existingSession.status
    )
  ) {
    return {
      handled: true,
      outcome: 'silenced_human_control',
      replyText: '',
      sessionStatus: existingSession.status,
      legalState: existingSession.legalState || 'handed_off',
      note: 'Robô em silêncio porque a conversa está em atendimento humano ou aguardando verificação.',
    };
  }

  const activeSession =
    existingSession ||
    (await upsertLeadSessionForUser(params.ownerUid, {
      leadId: params.leadId || 'direct_legal',
      phone: cleanPhone,
      leadName: senderLabel,
      companyName: 'Atendimento Processual',
      businessSegment: 'Advocacia / Processos',
      campaignId: 'legal_process',
      campaignName: 'Concierge Jurídico (DataJud)',
      agentId: 'legal_concierge',
      agentName: 'Concierge Jurídico',
      instanceId: params.instance?.id || '',
      status: 'active',
      salesStage: 'abertura',
      commercialState: 'conversa_iniciada',
      commercialStatus: 'Atendimento processual iniciado',
    }));

  const currentLegalState = sessionWasReopenedFromClosed
    ? 'idle'
    : activeSession.legalState || 'idle';
  const currentCandidateName = sessionWasReopenedFromClosed
    ? ''
    : activeSession.legalCandidateName || '';
  const body = (params.body || '').trim();

  // Rule 5A: Financial & Billing questions — NEVER mention money/dates, immediate urgent handoff
  if (detectLegalFinancialInquiry(body)) {
    const replyText = LEGAL_FINANCIAL_HANDOFF_MESSAGE;
    await updateLeadSessionControlForUser(params.ownerUid, activeSession.id, {
      status: 'awaiting_authorization',
      commercialState: 'atendimento_humano',
      commercialStatus: 'URGENTE: Dúvida financeira / valores (Pausado)',
      handoffAlertActive: true,
      handoffAlertReason: `URGENTE (Financeiro): Cliente perguntou sobre valores/pagamento ("${body.slice(0, 120)}").`,
      handoffAlertAt: new Date(),
    });
    await updateLeadSessionLegalStateForUser(params.ownerUid, activeSession.id, 'handed_off');

    await createAgentNoticeForUser(params.ownerUid, {
      leadId: activeSession.leadId,
      sessionId: activeSession.id,
      phone: cleanPhone,
      leadName: senderLabel,
      companyName: 'Setor Financeiro / Secretaria',
      campaignId: 'legal_process',
      campaignName: 'Triagem Financeira Jurídica',
      agentId: 'legal_concierge',
      agentName: 'Concierge Jurídico',
      instanceId: params.instance?.id || '',
      noticeType: 'special_payment',
      priority: 'alta',
      conversationSummary: `Cliente perguntou sobre valores/transferência: "${body.slice(0, 300)}"`,
      identifiedNeed: 'Verificação financeira urgente de acordo/alvará/Pix',
      reason: 'URGENTE (Financeiro): Robô bloqueou resposta automática sobre dinheiro e solicitou conferência humana.',
      suggestedNextAction: 'Verificar setor financeiro com advogado/secretaria e assumir conversa no Inbox.',
      requestedActionType: 'URGENTE — Conferência Financeira',
      requestedActionDetails: body.slice(0, 400),
    });

    await createLegalConsultationForUser(params.ownerUid, {
      sessionId: activeSession.id,
      phone: cleanPhone,
      senderName: senderLabel,
      translatedReply: replyText,
      rawMovement: body.slice(0, 400),
      outcome: 'financial_handoff',
    });

    await deliverLegalWhatsAppText({
      ownerUid: params.ownerUid,
      instance: params.instance,
      phone: cleanPhone,
      replyJid: params.replyJid,
      leadId: activeSession.leadId,
      leadName: senderLabel,
      text: replyText,
      simulateOnly: Boolean(params.simulateOnly),
    });

    return {
      handled: true,
      outcome: 'financial_handoff',
      replyText,
      sessionStatus: 'awaiting_authorization',
      legalState: 'handed_off',
      note: 'Aviso URGENTE financeiro gerado e robô pausado.',
    };
  }

  const cpfInText = extractCpfFromText(body);
  const isProcessQuestion = detectLegalProcessInquiry(body);
  const isOtherSubjectOrNewLead = detectLegalOtherSubjectOrNewLead(body);

  // Rule 5B: Other subjects / new leads / appointments
  if (
    !cpfInText &&
    !isProcessQuestion &&
    (isOtherSubjectOrNewLead || (currentLegalState !== 'awaiting_identity' && body.length > 18))
  ) {
    const replyText = LEGAL_OTHER_SUBJECT_HANDOFF_MESSAGE;
    await updateLeadSessionControlForUser(params.ownerUid, activeSession.id, {
      status: 'awaiting_authorization',
      commercialState: 'atendimento_humano',
      commercialStatus: 'Encaminhado p/ advogado especialista humano',
      handoffAlertActive: true,
      handoffAlertReason: `Novo assunto / agendamento / novo lead: "${body.slice(0, 140)}"`,
      handoffAlertAt: new Date(),
    });
    await updateLeadSessionLegalStateForUser(params.ownerUid, activeSession.id, 'handed_off');

    await createAgentNoticeForUser(params.ownerUid, {
      leadId: activeSession.leadId,
      sessionId: activeSession.id,
      phone: cleanPhone,
      leadName: senderLabel,
      companyName: 'Novo Assunto / Especialista',
      campaignId: 'legal_process',
      campaignName: 'Triagem Jurídica',
      agentId: 'legal_concierge',
      agentName: 'Concierge Jurídico',
      instanceId: params.instance?.id || '',
      noticeType: 'human_approval_needed',
      priority: 'alta',
      conversationSummary: `Mensagem recebida fora da consulta processual: "${body.slice(0, 300)}"`,
      identifiedNeed: 'Atendimento por advogado especialista humano',
      reason: 'Cliente trouxe novo assunto, pedido de agendamento ou novo caso.',
      suggestedNextAction: 'Assumir a conversa no Inbox para orientação jurídica especializada.',
      requestedActionType: 'Transferir p/ Advogado Especialista',
      requestedActionDetails: body.slice(0, 400),
    });

    await createLegalConsultationForUser(params.ownerUid, {
      sessionId: activeSession.id,
      phone: cleanPhone,
      senderName: senderLabel,
      translatedReply: replyText,
      rawMovement: body.slice(0, 400),
      outcome: 'other_subject_handoff',
    });

    await deliverLegalWhatsAppText({
      ownerUid: params.ownerUid,
      instance: params.instance,
      phone: cleanPhone,
      replyJid: params.replyJid,
      leadId: activeSession.leadId,
      leadName: senderLabel,
      text: replyText,
      simulateOnly: Boolean(params.simulateOnly),
    });

    return {
      handled: true,
      outcome: 'other_subject_handoff',
      replyText,
      sessionStatus: 'awaiting_authorization',
      legalState: 'handed_off',
      note: 'Transferido para advogado especialista e robô pausado.',
    };
  }

  // Step 1: Client asks about process (or short greeting before identity) without CPF yet
  if (!cpfInText) {
    const looksLikeJustName =
      currentLegalState === 'awaiting_identity' && body.length >= 3 && !isProcessQuestion;
    const replyText = looksLikeJustName
      ? 'Obrigado! Agora só preciso que você me envie também o seu CPF (pode digitar só os números) para eu localizar a sua ficha com segurança, por favor.'
      : LEGAL_ASK_IDENTITY_MESSAGE;

    await updateLeadSessionControlForUser(params.ownerUid, activeSession.id, {
      status: 'active',
      commercialStatus: 'Aguardando nome completo e CPF do cliente',
      handoffAlertActive: false,
    });
    await updateLeadSessionLegalStateForUser(
      params.ownerUid,
      activeSession.id,
      'awaiting_identity',
      looksLikeJustName ? body.slice(0, 160) : currentCandidateName
    );

    await deliverLegalWhatsAppText({
      ownerUid: params.ownerUid,
      instance: params.instance,
      phone: cleanPhone,
      replyJid: params.replyJid,
      leadId: activeSession.leadId,
      leadName: senderLabel,
      text: replyText,
      simulateOnly: Boolean(params.simulateOnly),
    });

    return {
      handled: true,
      outcome: 'awaiting_identity',
      replyText,
      sessionStatus: 'active',
      legalState: 'awaiting_identity',
      note: 'Solicitado nome completo e CPF (sem pedir número CNJ).',
    };
  }

  // Step 1 Note + Step 2 + Step 3 + Step 4: Client provided CPF!
  // Momentary silent processing pause before backend sheet & DataJud search
  if (!params.simulateOnly) {
    await new Promise((r) => setTimeout(r, 1800));
  }

  const legalConfig = await getLegalProcessConfigForUser(params.ownerUid);
  if (legalConfig.autoSyncOnMessage && legalConfig.sheetUrl) {
    await syncCloudSpreadsheetForUser(params.ownerUid).catch(() => {});
  }

  const matchedClient = await findLegalClientByCpfForUser(params.ownerUid, cpfInText);
  const combinedNameInput = [currentCandidateName, body].filter(Boolean).join(' ').trim();
  const nameDoubleCheck = matchedClient
    ? doubleCheckClientNameMatch(matchedClient.clientName, combinedNameInput)
    : { matched: false, reason: 'CPF não localizado na Coluna B da planilha.' };

  if (!matchedClient || !nameDoubleCheck.matched) {
    const replyText = LEGAL_CPF_NOT_FOUND_MESSAGE;
    const reasonText = matchedClient
      ? nameDoubleCheck.reason
      : `CPF ${formatCpfDisplay(cpfInText)} não localizado na planilha de clientes.`;

    await updateLeadSessionControlForUser(params.ownerUid, activeSession.id, {
      status: 'awaiting_authorization',
      commercialState: 'atendimento_humano',
      commercialStatus: 'Transferido p/ secretaria (cadastro não encontrado)',
      handoffAlertActive: true,
      handoffAlertReason: reasonText,
      handoffAlertAt: new Date(),
    });
    await updateLeadSessionLegalStateForUser(params.ownerUid, activeSession.id, 'handed_off', '');

    await createAgentNoticeForUser(params.ownerUid, {
      leadId: activeSession.leadId,
      sessionId: activeSession.id,
      phone: cleanPhone,
      leadName: senderLabel,
      companyName: 'Secretaria Jurídica',
      campaignId: 'legal_process',
      campaignName: 'Consulta Processual (DataJud)',
      agentId: 'legal_concierge',
      agentName: 'Concierge Jurídico',
      instanceId: params.instance?.id || '',
      noticeType: 'human_approval_needed',
      priority: 'alta',
      conversationSummary: `Cliente enviou CPF ${formatCpfDisplay(cpfInText)} (${body.slice(0, 180)}). ${reasonText}`,
      identifiedNeed: 'Conferência manual de cadastro na planilha pela secretaria',
      reason: reasonText,
      suggestedNextAction: 'Confirmar cadastro do cliente na planilha e assumir o atendimento no Inbox.',
      requestedActionType: 'Secretaria — Cadastro não localizado',
      requestedActionDetails: reasonText,
    });

    await createLegalConsultationForUser(params.ownerUid, {
      sessionId: activeSession.id,
      phone: cleanPhone,
      senderName: senderLabel,
      cpfQueried: cpfInText,
      translatedReply: replyText,
      rawMovement: reasonText,
      outcome: 'cpf_not_found',
    });

    await deliverLegalWhatsAppText({
      ownerUid: params.ownerUid,
      instance: params.instance,
      phone: cleanPhone,
      replyJid: params.replyJid,
      leadId: activeSession.leadId,
      leadName: senderLabel,
      text: replyText,
      simulateOnly: Boolean(params.simulateOnly),
    });

    return {
      handled: true,
      outcome: 'cpf_not_found',
      replyText,
      sessionStatus: 'awaiting_authorization',
      legalState: 'handed_off',
      note: reasonText,
    };
  }

  // Step 3: Query CNJ DataJud Public API using Coluna C (Processo) and Coluna D (Tribunal)
  const dataJudRes = await queryDataJudProcess(matchedClient.processNumber, matchedClient.tribunal);
  if (!dataJudRes.ok || !dataJudRes.rawSummary) {
    const replyText =
      'Localizei a sua ficha aqui no escritório, mas o sistema do tribunal está passando por uma instabilidade neste instante. Já encaminhei o seu atendimento para a nossa secretaria te passar o andamento certinho por aqui, só um minutinho!';
    const errDetail = dataJudRes.error || 'Falha ao consultar DataJud.';

    await updateLeadSessionControlForUser(params.ownerUid, activeSession.id, {
      status: 'awaiting_authorization',
      commercialState: 'atendimento_humano',
      commercialStatus: 'Transferido p/ secretaria (DataJud indisponível)',
      handoffAlertActive: true,
      handoffAlertReason: `${matchedClient.clientName} (${matchedClient.processNumber}): ${errDetail}`,
      handoffAlertAt: new Date(),
    });
    await updateLeadSessionLegalStateForUser(params.ownerUid, activeSession.id, 'handed_off', '');

    await createAgentNoticeForUser(params.ownerUid, {
      leadId: activeSession.leadId,
      sessionId: activeSession.id,
      phone: cleanPhone,
      leadName: matchedClient.clientName,
      companyName: matchedClient.tribunal,
      campaignId: 'legal_process',
      campaignName: 'Consulta Processual (DataJud)',
      agentId: 'legal_concierge',
      agentName: 'Concierge Jurídico',
      instanceId: params.instance?.id || '',
      noticeType: 'human_approval_needed',
      priority: 'alta',
      conversationSummary: `Cliente ${matchedClient.clientName} consultou processo ${matchedClient.processNumber} (${matchedClient.tribunal}).`,
      identifiedNeed: 'Consulta manual no tribunal devido a indisponibilidade/ausência no DataJud',
      reason: errDetail,
      suggestedNextAction: 'Consultar processo manualmente e responder no Inbox.',
      requestedActionType: 'Secretaria — Falha na consulta DataJud',
      requestedActionDetails: errDetail,
    });

    await createLegalConsultationForUser(params.ownerUid, {
      sessionId: activeSession.id,
      phone: cleanPhone,
      senderName: senderLabel,
      cpfQueried: cpfInText,
      clientNameMatched: matchedClient.clientName,
      processNumber: matchedClient.processNumber,
      tribunal: matchedClient.tribunal,
      rawMovement: errDetail,
      translatedReply: replyText,
      outcome: dataJudRes.errorCode === 'not_found' ? 'datajud_not_found' : 'datajud_error',
    });

    await deliverLegalWhatsAppText({
      ownerUid: params.ownerUid,
      instance: params.instance,
      phone: cleanPhone,
      replyJid: params.replyJid,
      leadId: activeSession.leadId,
      leadName: matchedClient.clientName,
      text: replyText,
      simulateOnly: Boolean(params.simulateOnly),
    });

    return {
      handled: true,
      outcome: dataJudRes.errorCode === 'not_found' ? 'datajud_not_found' : 'datajud_error',
      replyText,
      sessionStatus: 'awaiting_authorization',
      legalState: 'handed_off',
      matchedClientName: matchedClient.clientName,
      processNumber: matchedClient.processNumber,
      tribunal: matchedClient.tribunal,
      error: errDetail,
    };
  }

  // Step 4: Translate raw DataJud movement into warm human Portuguese via Gemini
  const translationRes = await translateDataJudMovementWithGemini({
    clientName: matchedClient.clientName,
    processNumber: matchedClient.processNumber,
    tribunal: matchedClient.tribunal,
    rawSummary: dataJudRes.rawSummary,
  });

  if (!translationRes.ok || !translationRes.translatedText) {
    const errDetail = translationRes.error || 'Falha na tradução via Gemini.';
    const replyText =
      'Localizei o seu processo no tribunal! Já pedi para a nossa equipe revisar a última atualização e te explicar os detalhes por aqui em um minutinho.';

    await updateLeadSessionControlForUser(params.ownerUid, activeSession.id, {
      status: 'awaiting_authorization',
      commercialState: 'atendimento_humano',
      commercialStatus: 'Transferido p/ secretaria (tradução indisponível)',
      handoffAlertActive: true,
      handoffAlertReason: `${matchedClient.clientName}: ${errDetail}`,
      handoffAlertAt: new Date(),
    });
    await updateLeadSessionLegalStateForUser(params.ownerUid, activeSession.id, 'handed_off', '');

    await createLegalConsultationForUser(params.ownerUid, {
      sessionId: activeSession.id,
      phone: cleanPhone,
      senderName: senderLabel,
      cpfQueried: cpfInText,
      clientNameMatched: matchedClient.clientName,
      processNumber: matchedClient.processNumber,
      tribunal: matchedClient.tribunal,
      rawMovement: dataJudRes.rawSummary,
      translatedReply: replyText,
      outcome: 'datajud_error',
    });

    await deliverLegalWhatsAppText({
      ownerUid: params.ownerUid,
      instance: params.instance,
      phone: cleanPhone,
      replyJid: params.replyJid,
      leadId: activeSession.leadId,
      leadName: matchedClient.clientName,
      text: replyText,
      simulateOnly: Boolean(params.simulateOnly),
    });

    return {
      handled: true,
      outcome: 'datajud_error',
      replyText,
      rawMovement: dataJudRes.rawSummary,
      sessionStatus: 'awaiting_authorization',
      legalState: 'handed_off',
      matchedClientName: matchedClient.clientName,
      processNumber: matchedClient.processNumber,
      tribunal: matchedClient.tribunal,
      error: errDetail,
    };
  }

  const finalReply = translationRes.translatedText;
  await updateLeadSessionControlForUser(params.ownerUid, activeSession.id, {
    status: 'active',
    commercialStatus: `Processo ${matchedClient.processNumber} (${matchedClient.tribunal}) informado`,
    handoffAlertActive: false,
  });
  await updateLeadSessionLegalStateForUser(params.ownerUid, activeSession.id, 'consulted', '');

  await createLegalConsultationForUser(params.ownerUid, {
    sessionId: activeSession.id,
    phone: cleanPhone,
    senderName: senderLabel,
    cpfQueried: cpfInText,
    clientNameMatched: matchedClient.clientName,
    processNumber: matchedClient.processNumber,
    tribunal: matchedClient.tribunal,
    rawMovement: dataJudRes.rawSummary,
    translatedReply: finalReply,
    outcome: 'consulted_success',
  });

  await deliverLegalWhatsAppText({
    ownerUid: params.ownerUid,
    instance: params.instance,
    phone: cleanPhone,
    replyJid: params.replyJid,
    leadId: activeSession.leadId,
    leadName: matchedClient.clientName,
    text: finalReply,
    simulateOnly: Boolean(params.simulateOnly),
  });

  return {
    handled: true,
    outcome: 'consulted_success',
    replyText: finalReply,
    rawMovement: dataJudRes.rawSummary,
    sessionStatus: 'active',
    legalState: 'consulted',
    matchedClientName: matchedClient.clientName,
    processNumber: matchedClient.processNumber,
    tribunal: matchedClient.tribunal,
    note: nameDoubleCheck.reason,
  };
}

async function processInboundWhatsAppMessageAsync(instanceId: string, evt: InboundMessageEvent) {
  const dedupKey = `${instanceId}:${evt.id}`;
  if (processedExternalMessageIds.has(dedupKey)) return;
  processedExternalMessageIds.add(dedupKey);
  if (processedExternalMessageIds.size > 8000) {
    const first = processedExternalMessageIds.values().next().value;
    if (first) processedExternalMessageIds.delete(first);
  }

  try {
    const isOutboundSync = Boolean(evt.fromMe || evt.direction === 'outbound');
    const isHistorySync = Boolean(evt.isHistorySync);

    // Give Outvance-originated HTTP sends a brief moment to save rich campaign/inbox metadata first
    if (isOutboundSync && !isHistorySync) {
      await new Promise((r) => setTimeout(r, 850));
    }

    const inst = await findInstanceByIdUnscoped(instanceId);
    if (!inst) return;
    const ownerUid = inst.ownerUid;
    let cleanPhone = sanitizePhoneDigits(evt.phone);
    if (!cleanPhone && !evt.replyJid) return;

    const alreadyInDb = await hasMessageWithExternalId(ownerUid, evt.id);
    if (alreadyInDb) return;

    const cachedContactName = getCachedContactName(instanceId, evt.replyJid, cleanPhone);
    const effectiveSenderName =
      (evt.senderName && evt.senderName !== cleanPhone ? evt.senderName : '') ||
      cachedContactName ||
      cleanPhone;

    let matchedLead = cleanPhone ? await findLeadByPhoneForUser(ownerUid, cleanPhone) : null;
    if (!matchedLead && evt.replyJid?.endsWith('@lid')) {
      const fallbackByName = await findLeadByNameFallbackForUser(ownerUid, effectiveSenderName);
      if (fallbackByName) {
        matchedLead = fallbackByName;
        const normalizedLeadPhone = sanitizePhoneDigits(fallbackByName.phone);
        if (normalizedLeadPhone) {
          lidToPhoneMap.set(evt.replyJid, normalizedLeadPhone);
          phoneToReplyJid.set(`${instanceId}:${normalizedLeadPhone}`, evt.replyJid);
          cleanPhone = normalizedLeadPhone;
        }
      }
    }

    if (evt.replyJid && cleanPhone) {
      phoneToReplyJid.set(`${instanceId}:${cleanPhone}`, evt.replyJid);
    }

    let originCampaign = await findOriginCampaignForPhone(ownerUid, cleanPhone, matchedLead?.id);
    if (!originCampaign) {
      const cached = recentOutboundCampaignByPhone.get(`${ownerUid}:${cleanPhone}`);
      if (cached && Date.now() - cached.ts < 24 * 60 * 60 * 1000) {
        originCampaign = await getCampaignByIdForUser(ownerUid, cached.campaignId);
      }
    }

    const [existingSession, originOutbound] = await Promise.all([
      findLeadSessionByPhone(ownerUid, cleanPhone),
      findOriginOutboundMessageForPhone(ownerUid, cleanPhone, matchedLead?.id),
    ]);

    const resolvedLeadId = matchedLead?.id || existingSession?.leadId || 'direct_inbound';
    const resolvedLeadName =
      matchedLead?.name ||
      (existingSession?.leadName && existingSession.leadName !== cleanPhone ? existingSession.leadName : '') ||
      effectiveSenderName ||
      cleanPhone;
    const resolvedCampaignId =
      originCampaign?.id || originOutbound?.campaignId || existingSession?.campaignId || '';

    const messageTimestampDate = evt.timestampIso ? new Date(evt.timestampIso) : undefined;

    if (isOutboundSync || isHistorySync) {
      await createMessageLogForUser(ownerUid, {
        instanceId,
        leadId: resolvedLeadId,
        campaignId: resolvedCampaignId,
        templateId: originOutbound?.templateId || existingSession?.originTemplateId || '',
        templateName: originOutbound?.templateName || existingSession?.originTemplateName || '',
        templateCategory: originOutbound?.templateCategory || '',
        leadName: resolvedLeadName,
        phone: cleanPhone,
        direction: isOutboundSync ? 'outbound' : 'inbound',
        body: evt.body,
        status: isOutboundSync ? 'sent' : 'received',
        errorMessage: '',
        externalId: evt.id,
        createdAt: messageTimestampDate,
      });
      return;
    }

    console.log(
      `[AI-Pipeline] Inbound inst=${instanceId} phone=${cleanPhone} replyJid=${evt.replyJid || '-'} lead=${resolvedLeadName} originCamp=${resolvedCampaignId || 'none'} campAiEnabled=${Boolean(originCampaign?.aiAgentEnabled)} originTpl=${originOutbound?.templateName || '-'} existingSessionStatus=${existingSession?.status || 'none'}`
    );

    await createMessageLogForUser(ownerUid, {
      instanceId,
      leadId: resolvedLeadId,
      campaignId: resolvedCampaignId,
      templateId: originOutbound?.templateId || existingSession?.originTemplateId || '',
      templateName: originOutbound?.templateName || existingSession?.originTemplateName || '',
      templateCategory: originOutbound?.templateCategory || '',
      leadName: resolvedLeadName,
      phone: cleanPhone,
      direction: 'inbound',
      body: evt.body,
      status: 'received',
      errorMessage: '',
      externalId: evt.id,
      createdAt: messageTimestampDate,
    });

    if (matchedLead && (matchedLead.stage === 'novo' || matchedLead.stage === 'contatado')) {
      await updateLeadStageForUser(
        ownerUid,
        matchedLead.id,
        'respondeu',
        new Date().toISOString().slice(0, 40)
      ).catch(() => {});
    }

    // Opt-out compliance: stop all future dispatches and lock contact immediately on unsubscribe requests
    if (isInboundOptOutRequest(evt.body)) {
      await skipPendingQueueItemsForPhone(
        ownerUid,
        cleanPhone,
        'skipped_optout',
        'Contato solicitou descadastramento — novos envios bloqueados.'
      );
      if (matchedLead) {
        await updateLeadStageForUser(
          ownerUid,
          matchedLead.id,
          'descartado',
          new Date().toISOString().slice(0, 40)
        ).catch(() => {});
      }
      if (existingSession) {
        await updateLeadSessionControlForUser(ownerUid, existingSession.id, {
          status: 'opted_out',
          commercialStatus: 'Descadastrado pelo cliente (Opt-out)',
        }).catch(() => {});
      } else {
        await upsertLeadSessionForUser(ownerUid, {
          leadId: resolvedLeadId,
          phone: cleanPhone,
          leadName: resolvedLeadName,
          companyName: matchedLead?.company || resolvedLeadName,
          businessSegment: matchedLead?.role || '',
          campaignId: resolvedCampaignId,
          campaignName: originCampaign?.name || '',
          agentId: originCampaign?.aiAgentId || '',
          agentName: 'Closer IA',
          instanceId,
          originTemplateId: originOutbound?.templateId || '',
          originTemplateName: originOutbound?.templateName || '',
          originTemplateBody: originOutbound?.body || '',
          status: 'opted_out',
          salesStage: 'perdido',
          commercialStatus: 'Descadastrado pelo cliente (Opt-out)',
        }).catch(() => {});
      }
      return;
    }

    // Immediately interrupt any remaining scheduled campaign blasts for this contact once they reply
    await skipPendingQueueItemsForPhone(
      ownerUid,
      cleanPhone,
      'skipped_replied',
      'Contato respondeu — disparos interrompidos e conversa encaminhada.'
    );

    const ownerSummary = await getUserSummaryByUid(ownerUid);
    if (!ownerSummary) {
      return;
    }

    // Exclusive Legal Process & DataJud Concierge (strictly restricted to authorized email)
    if (isLegalProcessExclusiveUser(ownerSummary.email)) {
      const legalConfig = await getLegalProcessConfigForUser(ownerUid).catch(() => null);
      const matchesLegalInstance =
        legalConfig?.enabled &&
        (legalConfig.instanceId === 'all' || legalConfig.instanceId === instanceId);
      const shouldPrioritizeLegalFlow =
        Boolean(matchesLegalInstance) &&
        (!originCampaign?.aiAgentEnabled || legalConfig?.instanceId === instanceId);

      if (shouldPrioritizeLegalFlow) {
        const legalResult = await runLegalProcessConciergeInbound({
          ownerUid,
          ownerEmail: ownerSummary.email,
          instance: inst,
          phone: cleanPhone,
          replyJid: evt.replyJid,
          senderName: resolvedLeadName,
          leadId: resolvedLeadId,
          body: evt.body,
          simulateOnly: false,
        });
        if (legalResult.handled) {
          return;
        }
      }
    }

    if (ownerSummary.plan !== 'escala') {
      return;
    }

    // Activate automatically when origin campaign has AI enabled (even if the campaign dispatch itself was paused/completed)
    // OR if an existing active session exists
    const shouldActivateCampaignAgent = Boolean(originCampaign?.aiAgentEnabled);
    let targetAgentId = '';

    if (shouldActivateCampaignAgent && originCampaign) {
      const originOutboundMs = originOutbound ? new Date(originOutbound.createdAt).getTime() : 0;
      const existingSessMs = existingSession ? new Date(existingSession.lastMessageAt).getTime() : 0;
      const isFreshCampaignOverOldSession =
        Boolean(existingSession) &&
        existingSession!.status !== 'opted_out' &&
        (existingSession!.campaignId !== originCampaign.id || originOutboundMs > existingSessMs);

      if (
        existingSession &&
        existingSession.campaignId === originCampaign.id &&
        ['human_takeover', 'awaiting_authorization', 'closed', 'opted_out', 'converted', 'paused', 'transferred'].includes(
          existingSession.status
        )
      ) {
        return;
      }

      targetAgentId = originCampaign.aiAgentId || existingSession?.agentId || '';
      if (!targetAgentId) {
        const fallbackAgents = await listAgentsForUser(ownerUid);
        const picked =
          fallbackAgents.find((a) => a.enabled && !a.pausedManually) ||
          fallbackAgents.find((a) => !a.pausedManually) ||
          fallbackAgents[0];
        if (picked) targetAgentId = picked.id;
      }

      if (isFreshCampaignOverOldSession && targetAgentId) {
        const campaignAgentObj = await getAgentByIdForUser(ownerUid, targetAgentId);
        if (campaignAgentObj) {
          await upsertLeadSessionForUser(ownerUid, {
            leadId: resolvedLeadId,
            phone: cleanPhone,
            leadName: resolvedLeadName,
            companyName: matchedLead?.company || existingSession?.companyName || resolvedLeadName,
            businessSegment: matchedLead?.role || existingSession?.businessSegment || '',
            campaignId: originCampaign.id,
            campaignName: originCampaign.name,
            agentId: campaignAgentObj.id,
            agentName: campaignAgentObj.name,
            instanceId,
            originTemplateId: originOutbound?.templateId || '',
            originTemplateName: originOutbound?.templateName || '',
            originTemplateBody: originOutbound?.body || '',
            status: 'active',
            handoffAlertActive: false,
            commercialStatus: 'Campanha IA assumiu conversa automaticamente',
          }).catch(() => {});
        }
      }
    } else if (existingSession?.agentId) {
      targetAgentId = existingSession.agentId;
    }

    if (!targetAgentId) {
      return;
    }

    let targetAgent: Awaited<ReturnType<typeof listAgentsForUser>>[number] | null | undefined =
      await getAgentByIdForUser(ownerUid, targetAgentId);
    if ((!targetAgent || !targetAgent.enabled) && shouldActivateCampaignAgent) {
      if (targetAgent && !targetAgent.enabled && !targetAgent.pausedManually) {
        targetAgent = (await updateAgentForUser(ownerUid, targetAgent.id, { enabled: true })) || targetAgent;
      } else {
        const fallbackAgents = await listAgentsForUser(ownerUid);
        targetAgent =
          fallbackAgents.find((a) => a.enabled && !a.pausedManually) ||
          fallbackAgents.find((a) => !a.pausedManually);
      }
    }
    if (!targetAgent || !targetAgent.enabled || targetAgent.pausedManually) {
      return;
    }

    const behavior = resolveAgentBehaviorConfig(targetAgent);
    const replyPayload = {
      ownerUid,
      inst,
      cleanPhone,
      replyJid: evt.replyJid,
      leadId: resolvedLeadId,
      leadName: resolvedLeadName,
      companyName: matchedLead?.company || existingSession?.companyName || resolvedLeadName,
      businessSegment: matchedLead?.role || existingSession?.businessSegment || '',
      leadNotes: matchedLead?.notes || '',
      leadMapsUrl: matchedLead?.mapsUrl || '',
      leadStage: matchedLead?.stage || '',
      campaignId: resolvedCampaignId,
      campaignName: originCampaign?.name || existingSession?.campaignName || 'Atendimento Pós-Resposta',
      agentId: targetAgent.id,
      originTemplateId: originOutbound?.templateId || existingSession?.originTemplateId || '',
      originTemplateName: originOutbound?.templateName || existingSession?.originTemplateName || '',
      originTemplateBody: originOutbound?.body || existingSession?.originTemplateBody || '',
      latestInboundBody: evt.body,
    };

    if (behavior.autoReplyMode === 'draft_only') {
      await upsertLeadSessionForUser(ownerUid, {
        leadId: replyPayload.leadId,
        phone: cleanPhone,
        leadName: replyPayload.leadName,
        companyName: replyPayload.companyName,
        businessSegment: replyPayload.businessSegment,
        campaignId: replyPayload.campaignId,
        campaignName: replyPayload.campaignName,
        agentId: targetAgent.id,
        agentName: targetAgent.name,
        instanceId: inst.id,
        originTemplateId: replyPayload.originTemplateId,
        originTemplateName: replyPayload.originTemplateName,
        originTemplateBody: replyPayload.originTemplateBody,
        commercialStatus: 'Modo rascunho (aguardando clique manual)',
      }).catch(() => {});
      return;
    }

    if (
      behavior.autoReplyMode === 'only_business_hours' &&
      !isWithinSaoPauloHours(behavior.businessHoursStart, behavior.businessHoursEnd)
    ) {
      await upsertLeadSessionForUser(ownerUid, {
        leadId: replyPayload.leadId,
        phone: cleanPhone,
        leadName: replyPayload.leadName,
        companyName: replyPayload.companyName,
        businessSegment: replyPayload.businessSegment,
        campaignId: replyPayload.campaignId,
        campaignName: replyPayload.campaignName,
        agentId: targetAgent.id,
        agentName: targetAgent.name,
        instanceId: inst.id,
        originTemplateId: replyPayload.originTemplateId,
        originTemplateName: replyPayload.originTemplateName,
        originTemplateBody: replyPayload.originTemplateBody,
        commercialStatus: `Fora do horário do agente (${behavior.businessHoursStart}h–${behavior.businessHoursEnd}h)`,
      }).catch(() => {});
      return;
    }

    const humanDelaySec =
      behavior.responseDelayMinSec +
      Math.floor(
        Math.random() * (behavior.responseDelayMaxSec - behavior.responseDelayMinSec + 1)
      );
    const totalWaitMs = (behavior.debounceSeconds + humanDelaySec) * 1000;

    if (!isServerlessRuntime && totalWaitMs > 0) {
      const timerKey = `${ownerUid}:${cleanPhone}`;
      const existingTimer = pendingInboundAiTimers.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        pendingInboundAiTimers.delete(timerKey);
        runAISalesReplyForSession(replyPayload).catch((err) => {
          console.error('Delayed AI sales reply failed:', err);
        });
      }, totalWaitMs);
      pendingInboundAiTimers.set(timerKey, timer);
      return;
    }

    await runAISalesReplyForSession(replyPayload);
  } catch (err) {
    console.error('Inbound webhook async handler failed:', err);
  }
}

function handleIncomingWhatsAppEvent(instanceId: string, evt: InboundMessageEvent) {
  pushInboundMessage(instanceId, { ...evt, persistedOnServer: true });
  setImmediate(() => {
    processInboundWhatsAppMessageAsync(instanceId, evt).catch((err) => {
      console.error('Unhandled async inbound WhatsApp error:', err);
    });
  });
}

function closeSocketSafely(sock: WASocket | null) {
  if (!sock) return;
  try {
    sock.ev.removeAllListeners('connection.update');
    sock.ev.removeAllListeners('creds.update');
    sock.ev.removeAllListeners('messages.upsert');
    sock.ev.removeAllListeners('messages.update');
    sock.ev.removeAllListeners('messaging-history.set');
    sock.ev.removeAllListeners('chats.upsert');
    sock.ev.removeAllListeners('contacts.upsert');
    sock.ev.removeAllListeners('contacts.update');
    sock.end(undefined);
  } catch {
    // ignore cleanup error
  }
}

const FALLBACK_WA_WEB_VERSION: [number, number, number] = [2, 3000, 1057361855];
let cachedWaWebVersion: { version: [number, number, number]; fetchedAt: number } | null = null;

async function resolveWhatsAppWebVersion(forceRefresh = false): Promise<[number, number, number]> {
  if (
    !forceRefresh &&
    cachedWaWebVersion &&
    Date.now() - cachedWaWebVersion.fetchedAt < 30 * 60 * 1000
  ) {
    return cachedWaWebVersion.version;
  }

  try {
    const waWeb = await Promise.race([
      fetchLatestWaWebVersion({}),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
    if (waWeb?.version && waWeb.version.length === 3) {
      cachedWaWebVersion = { version: waWeb.version, fetchedAt: Date.now() };
      return waWeb.version;
    }
  } catch {
    // fallback below
  }

  try {
    const baileysVer = await Promise.race([
      fetchLatestBaileysVersion(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
    ]);
    if (baileysVer?.version && baileysVer.version[2] >= 1057000000) {
      cachedWaWebVersion = { version: baileysVer.version, fetchedAt: Date.now() };
      return baileysVer.version;
    }
  } catch {
    // fallback below
  }

  return FALLBACK_WA_WEB_VERSION;
}

function clearBaileysReconnectTimer(session?: BaileysSessionState | null) {
  if (session?.reconnectTimer) {
    clearTimeout(session.reconnectTimer);
    session.reconnectTimer = null;
  }
}

async function startBaileysSession(
  instanceId: string,
  pairingPhone?: string,
  options?: { isReconnect?: boolean; forceVersionRefresh?: boolean }
): Promise<BaileysSessionState> {
  if (!isValidInstanceId(instanceId)) {
    throw new Error('ID de instância inválido.');
  }

  const normalizedPairingPhone = pairingPhone ? sanitizePhoneDigits(pairingPhone) : null;
  if (pairingPhone && (!normalizedPairingPhone || normalizedPairingPhone.length < 10)) {
    throw new Error('Número de WhatsApp inválido para código de pareamento. Informe DDI + DDD + número.');
  }

  const existing = baileysSessions.get(instanceId);
  if (existing && existing.status === 'connected' && existing.socket) {
    return existing;
  }

  clearBaileysReconnectTimer(existing);
  if (existing?.socket) {
    closeSocketSafely(existing.socket);
  }

  const authDir = path.join(SESSIONS_ROOT, instanceId);
  if (!fs.existsSync(authDir)) {
    fs.mkdirSync(authDir, { recursive: true });
  }

  const recentMessages = existing?.recentMessages || new Map<string, proto.IMessage>();
  const session: BaileysSessionState = {
    instanceId,
    socket: null,
    status: 'connecting',
    qrDataUrl: null,
    pairingCode: null,
    pairingPhoneRequested: normalizedPairingPhone,
    pairingRequestedDone: false,
    phoneNumber: existing?.phoneNumber || '',
    pushName: existing?.pushName || '',
    lastError: '',
    reconnectAttempts: options?.isReconnect ? existing?.reconnectAttempts || 0 : 0,
    reconnectTimer: null,
    manuallyDisconnected: false,
    recentMessages,
    updatedAt: Date.now(),
  };
  baileysSessions.set(instanceId, session);

  const [{ state, saveCreds }, version] = await Promise.all([
    useMultiFileAuthState(authDir),
    resolveWhatsAppWebVersion(Boolean(options?.forceVersionRefresh)),
  ]);

  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.ubuntu('Chrome'),
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
    connectTimeoutMs: 30000,
    defaultQueryTimeoutMs: 25000,
    keepAliveIntervalMs: 30000,
    getMessage: async (key) => {
      if (key?.id) {
        return recentMessages.get(key.id);
      }
      return undefined;
    },
  });

  session.socket = sock;

  sock.ev.on('creds.update', saveCreds);

  try {
    const rawEv = sock.ev as unknown as {
      on: (event: string, listener: (arg: unknown) => void) => void;
    };
    rawEv.on('lid-mapping.update', (mappings: unknown) => {
      const list = Array.isArray(mappings) ? mappings : [mappings];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const pair = item as { lid?: string; pn?: string };
        if (pair.lid && pair.pn) {
          const digits = sanitizePhoneDigits(extractPhoneFromJid(pair.pn));
          if (digits) lidToPhoneMap.set(pair.lid, digits);
        }
      }
    });
  } catch {
    // ignore optional event registration
  }

  sock.ev.on('contacts.upsert', (contacts) => {
    for (const c of contacts) {
      const bestName = c.notify || c.name || c.verifiedName;
      if (c.id && bestName) {
        setCachedContactName(instanceId, c.id, bestName);
      }
      if (c.lid && c.id && !c.id.endsWith('@lid')) {
        const digits = sanitizePhoneDigits(extractPhoneFromJid(c.id));
        if (digits) lidToPhoneMap.set(c.lid, digits);
      }
    }
  });

  sock.ev.on('contacts.update', (updates) => {
    for (const c of updates) {
      const bestName = c.notify || c.name || c.verifiedName;
      if (c.id && bestName) {
        setCachedContactName(instanceId, c.id, bestName);
      }
    }
  });

  sock.ev.on('chats.upsert', (chats) => {
    for (const chat of chats) {
      if (chat.id && chat.name) {
        setCachedContactName(instanceId, chat.id, chat.name);
      }
    }
  });

  sock.ev.on('messaging-history.set', async ({ chats, contacts, messages }) => {
    for (const c of contacts || []) {
      const bestName = c.notify || c.name || c.verifiedName;
      if (c.id && bestName) setCachedContactName(instanceId, c.id, bestName);
      if (c.lid && c.id && !c.id.endsWith('@lid')) {
        const digits = sanitizePhoneDigits(extractPhoneFromJid(c.id));
        if (digits) lidToPhoneMap.set(c.lid, digits);
      }
    }
    for (const ch of chats || []) {
      if (ch.id && ch.name) setCachedContactName(instanceId, ch.id, ch.name);
    }

    const validMsgs = (messages || [])
      .filter((m) => {
        const jid = m.key?.remoteJid || '';
        if (
          !jid ||
          jid === 'status@broadcast' ||
          jid.endsWith('@g.us') ||
          jid.endsWith('@newsletter') ||
          jid.endsWith('@broadcast')
        ) {
          return false;
        }
        return Boolean(extractBodyFromWAMessage(m.message).trim());
      })
      .sort(
        (a, b) =>
          extractTimestampDateFromWAMessage(b.messageTimestamp).getTime() -
          extractTimestampDateFromWAMessage(a.messageTimestamp).getTime()
      );

    // Bound per-chat and total synced messages so Inbox mirrors recent WhatsApp chats cleanly
    const perChatCount = new Map<string, number>();
    const selected: typeof validMsgs = [];
    for (const m of validMsgs) {
      const jid = m.key.remoteJid!;
      const count = perChatCount.get(jid) || 0;
      if (count >= 25) continue;
      perChatCount.set(jid, count + 1);
      selected.push(m);
      if (selected.length >= 200) break;
    }

    let persistedAny = false;
    for (const msg of selected.reverse()) {
      const remoteJid = msg.key.remoteJid || '';
      const body = extractBodyFromWAMessage(msg.message).trim();
      if (!body) continue;
      const keyObj = msg.key as unknown as { remoteJidAlt?: string; participant?: string };
      const resolvedPhone = await resolveBaileysMessagePhone(sock, remoteJid, keyObj);
      if (!resolvedPhone) continue;

      const isFromMe = Boolean(msg.key.fromMe);
      if (!isFromMe && msg.pushName) {
        setCachedContactName(instanceId, remoteJid, msg.pushName);
      }
      const contactName =
        (!isFromMe ? msg.pushName : '') ||
        getCachedContactName(instanceId, remoteJid, resolvedPhone) ||
        resolvedPhone;
      const msgDate = extractTimestampDateFromWAMessage(msg.messageTimestamp);

      await processInboundWhatsAppMessageAsync(instanceId, {
        id: msg.key.id || `hist_${msgDate.getTime()}_${resolvedPhone}`,
        instanceId,
        phone: resolvedPhone,
        replyJid: remoteJid,
        senderName: contactName,
        body: body.slice(0, 2400),
        timestampIso: msgDate.toISOString(),
        direction: isFromMe ? 'outbound' : 'inbound',
        fromMe: isFromMe,
        isHistorySync: true,
      });
      persistedAny = true;
    }

    if (persistedAny) {
      pushInboundMessage(instanceId, {
        id: `sync_${Date.now()}`,
        instanceId,
        phone: '',
        senderName: '',
        body: '',
        timestampIso: new Date().toISOString(),
        persistedOnServer: true,
        isHistorySync: true,
      });
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify' && type !== 'append') return;

    for (const msg of messages) {
      const remoteJid = msg.key.remoteJid || '';
      if (
        !remoteJid ||
        remoteJid === 'status@broadcast' ||
        remoteJid.endsWith('@g.us') ||
        remoteJid.endsWith('@newsletter') ||
        remoteJid.endsWith('@broadcast')
      ) {
        continue;
      }
      const body = extractBodyFromWAMessage(msg.message);
      if (!body.trim()) continue;

      const keyObj = msg.key as unknown as { remoteJidAlt?: string; participant?: string };
      const resolvedPhone = await resolveBaileysMessagePhone(sock, remoteJid, keyObj);
      if (!resolvedPhone) continue;

      const isFromMe = Boolean(msg.key.fromMe);
      if (!isFromMe && msg.pushName) {
        setCachedContactName(instanceId, remoteJid, msg.pushName);
      }
      const contactName =
        (!isFromMe ? msg.pushName : '') ||
        getCachedContactName(instanceId, remoteJid, resolvedPhone) ||
        resolvedPhone;
      const msgDate = extractTimestampDateFromWAMessage(msg.messageTimestamp);
      const isAppendHistory = type === 'append' && Date.now() - msgDate.getTime() > 120_000;

      handleIncomingWhatsAppEvent(instanceId, {
        id: msg.key.id || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        instanceId,
        phone: resolvedPhone,
        replyJid: remoteJid,
        senderName: contactName,
        body: body.trim().slice(0, 2400),
        timestampIso: msgDate.toISOString(),
        direction: isFromMe ? 'outbound' : 'inbound',
        fromMe: isFromMe,
        isHistorySync: isAppendHistory,
      });
    }
  });

  sock.ev.on('messages.update', async (updates) => {
    for (const u of updates) {
      const msgId = u.key?.id;
      const status = Number(u.update?.status ?? 0);
      // Baileys status: 3 = DELIVERY_ACK, 4 = READ, 5 = PLAYED
      if (msgId && u.key?.fromMe && status >= 3) {
        markMessageDeliveredByExternalId(msgId).catch(() => {});
      }
    }
  });

  sock.ev.on('connection.update', async (update) => {
    const current = baileysSessions.get(instanceId);
    if (!current || current.socket !== sock) return;

    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      let dataUrl: string | null = null;
      try {
        dataUrl = await QRCode.toDataURL(qr, {
          width: 300,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
      } catch {
        current.lastError = 'Falha ao renderizar imagem do QR Code.';
      }

      if (current.pairingPhoneRequested && !state.creds.registered && !current.pairingRequestedDone) {
        current.pairingRequestedDone = true;
        try {
          const code = await sock.requestPairingCode(current.pairingPhoneRequested);
          current.pairingCode = code.match(/.{1,4}/g)?.join('-') || code;
          current.qrDataUrl = null;
          current.status = 'qr_ready';
          current.lastError = '';
          current.updatedAt = Date.now();
          updateInstanceConnectionStatusById(instanceId, { status: 'qr_ready', lastError: '' }).catch(() => {});
        } catch (err) {
          current.qrDataUrl = dataUrl;
          current.status = dataUrl ? 'qr_ready' : 'error';
          current.lastError =
            err instanceof Error
              ? `Erro ao solicitar código de pareamento: ${err.message}`
              : 'Erro ao solicitar código de pareamento.';
          current.updatedAt = Date.now();
          updateInstanceConnectionStatusById(instanceId, {
            status: current.status,
            lastError: current.lastError,
          }).catch(() => {});
        }
      } else if (dataUrl) {
        current.qrDataUrl = dataUrl;
        current.pairingCode = null;
        current.status = 'qr_ready';
        current.lastError = '';
        current.updatedAt = Date.now();
        updateInstanceConnectionStatusById(instanceId, { status: 'qr_ready', lastError: '' }).catch(() => {});
      }
    }

    if (connection === 'open') {
      clearBaileysReconnectTimer(current);
      current.status = 'connected';
      current.qrDataUrl = null;
      current.pairingCode = null;
      current.lastError = '';
      current.reconnectAttempts = 0;
      current.phoneNumber = extractPhoneFromJid(sock.user?.id);
      current.pushName = sock.user?.name || 'WhatsApp Conectado';
      current.updatedAt = Date.now();
      updateInstanceConnectionStatusById(instanceId, {
        status: 'connected',
        phoneNumber: current.phoneNumber,
        pushName: current.pushName,
        lastError: '',
      }).catch(() => {});
    }

    if (connection === 'close') {
      const statusCode = Number(
        (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output
          ?.statusCode || 0
      );

      if (current.manuallyDisconnected) {
        clearBaileysReconnectTimer(current);
        current.status = 'disconnected';
        current.qrDataUrl = null;
        current.pairingCode = null;
        current.socket = null;
        current.lastError = '';
        current.updatedAt = Date.now();
        updateInstanceConnectionStatusById(instanceId, {
          status: 'disconnected',
          lastError: '',
        }).catch(() => {});
        return;
      }

      if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
        clearBaileysReconnectTimer(current);
        current.status = 'disconnected';
        current.qrDataUrl = null;
        current.pairingCode = null;
        current.phoneNumber = '';
        current.pushName = '';
        current.lastError = 'Sessão desconectada pelo aplicativo WhatsApp.';
        current.socket = null;
        current.updatedAt = Date.now();
        updateInstanceConnectionStatusById(instanceId, {
          status: 'disconnected',
          phoneNumber: '',
          pushName: '',
          lastError: current.lastError,
        }).catch(() => {});
        try {
          fs.rmSync(authDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
        return;
      }

      if (statusCode === DisconnectReason.connectionReplaced || statusCode === 440) {
        clearBaileysReconnectTimer(current);
        current.status = 'disconnected';
        current.qrDataUrl = null;
        current.pairingCode = null;
        current.socket = null;
        current.lastError =
          'Sessão substituída por outra conexão do mesmo WhatsApp. Clique em "Gerar QR Code" se quiser reconectar aqui.';
        current.updatedAt = Date.now();
        updateInstanceConnectionStatusById(instanceId, {
          status: 'disconnected',
          lastError: current.lastError,
        }).catch(() => {});
        return;
      }

      if (statusCode === 408 && !state.creds.registered) {
        clearBaileysReconnectTimer(current);
        current.status = 'disconnected';
        current.qrDataUrl = null;
        current.pairingCode = null;
        current.socket = null;
        current.lastError =
          'O QR Code ou código expirou antes da leitura. Clique em "Gerar QR Code" para tentar novamente.';
        current.updatedAt = Date.now();
        updateInstanceConnectionStatusById(instanceId, {
          status: 'disconnected',
          lastError: current.lastError,
        }).catch(() => {});
        return;
      }

      if (statusCode === DisconnectReason.badSession || statusCode === 500 || statusCode === 405) {
        try {
          fs.rmSync(authDir, { recursive: true, force: true });
        } catch {
          // ignore
        }
      }

      const isTransientUnregistered =
        !state.creds.registered &&
        [428, 405, 500, 503, 515, 0, DisconnectReason.connectionClosed, DisconnectReason.timedOut].includes(
          statusCode
        ) &&
        current.reconnectAttempts < 2;

      const shouldAutoReconnect =
        (state.creds.registered && statusCode !== DisconnectReason.connectionReplaced) ||
        statusCode === DisconnectReason.restartRequired ||
        statusCode === 515 ||
        isTransientUnregistered;

      if (shouldAutoReconnect && current.reconnectAttempts < 6) {
        current.reconnectAttempts += 1;
        current.status = 'connecting';
        current.qrDataUrl = null;
        current.socket = null;
        current.updatedAt = Date.now();
        const delayMs =
          statusCode === DisconnectReason.restartRequired || statusCode === 515
            ? 800
            : Math.min(10000, current.reconnectAttempts * 1500);
        clearBaileysReconnectTimer(current);
        current.reconnectTimer = setTimeout(() => {
          const latest = baileysSessions.get(instanceId);
          if (latest?.manuallyDisconnected) return;
          startBaileysSession(instanceId, current.pairingPhoneRequested || undefined, {
            isReconnect: true,
            forceVersionRefresh: statusCode === 428 || statusCode === 405,
          }).catch(() => {});
        }, delayMs);
        return;
      }

      clearBaileysReconnectTimer(current);
      current.status = 'error';
      current.qrDataUrl = null;
      current.pairingCode = null;
      current.socket = null;
      current.lastError =
        (lastDisconnect?.error as Error | undefined)?.message ||
        `Conexão encerrada (código ${statusCode || 'desconhecido'}).`;
      current.updatedAt = Date.now();
      updateInstanceConnectionStatusById(instanceId, {
        status: 'error',
        lastError: current.lastError,
      }).catch(() => {});
    }
  });

  return session;
}

function normalizeGatewayUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('URL do gateway deve iniciar com http:// ou https://');
  }
  return trimmed;
}

function formatQrImage(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.startsWith('data:image/')) return raw;
  if (/^[A-Za-z0-9+/=]{80,}$/.test(raw.trim())) {
    return `data:image/png;base64,${raw.trim()}`;
  }
  return null;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function queryExternalGatewayStatus(params: {
  engine: EngineType;
  gatewayUrl: string;
  gatewayApiKey: string;
  gatewayInstanceName: string;
}) {
  const baseUrl = normalizeGatewayUrl(params.gatewayUrl);
  const inst = encodeURIComponent(params.gatewayInstanceName.trim());

  if (params.engine === 'evolution_api') {
    const res = await fetchWithTimeout(`${baseUrl}/instance/connectionState/${inst}`, {
      headers: { apikey: params.gatewayApiKey },
    });
    if (!res.ok) {
      throw new Error(`Evolution API respondeu HTTP ${res.status}`);
    }
    const json = (await res.json()) as { instance?: { state?: string }; state?: string };
    const state = (json.instance?.state || json.state || '').toLowerCase();
    return {
      status: state === 'open' ? ('connected' as const) : state === 'connecting' ? ('connecting' as const) : ('disconnected' as const),
      rawState: state,
    };
  }

  if (params.engine === 'wppconnect') {
    const res = await fetchWithTimeout(`${baseUrl}/api/${inst}/status-session`, {
      headers: { Authorization: `Bearer ${params.gatewayApiKey}` },
    });
    if (!res.ok) {
      throw new Error(`WPPConnect respondeu HTTP ${res.status}`);
    }
    const json = (await res.json()) as { status?: string; state?: string };
    const state = (json.status || json.state || '').toUpperCase();
    return {
      status: state === 'CONNECTED' || state === 'INCHAT' ? ('connected' as const) : ('disconnected' as const),
      rawState: state,
    };
  }

  // Z-API
  const res = await fetchWithTimeout(
    `${baseUrl}/instances/${inst}/token/${encodeURIComponent(params.gatewayApiKey)}/status`,
    { headers: { 'Client-Token': params.gatewayApiKey } }
  );
  if (!res.ok) {
    throw new Error(`Z-API respondeu HTTP ${res.status}`);
  }
  const json = (await res.json()) as { connected?: boolean; smartphoneConnected?: boolean };
  return {
    status: json.connected || json.smartphoneConnected ? ('connected' as const) : ('disconnected' as const),
    rawState: json.connected ? 'connected' : 'disconnected',
  };
}

async function connectExternalGateway(params: {
  engine: EngineType;
  gatewayUrl: string;
  gatewayApiKey: string;
  gatewayInstanceName: string;
  pairingPhone?: string;
}) {
  const baseUrl = normalizeGatewayUrl(params.gatewayUrl);
  const instRaw = params.gatewayInstanceName.trim();
  const inst = encodeURIComponent(instRaw);

  if (params.engine === 'evolution_api') {
    // Check if instance already exists; if 404, create it first
    const stateRes = await fetchWithTimeout(`${baseUrl}/instance/connectionState/${inst}`, {
      headers: { apikey: params.gatewayApiKey },
    });

    if (stateRes.status === 404) {
      const createRes = await fetchWithTimeout(`${baseUrl}/instance/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: params.gatewayApiKey,
        },
        body: JSON.stringify({
          instanceName: instRaw,
          integration: 'WHATSAPP-BAILEYS',
          qrcode: true,
        }),
      });
      if (!createRes.ok) {
        const errText = await createRes.text();
        throw new Error(`Falha ao criar instância Evolution API (${createRes.status}): ${errText.slice(0, 180)}`);
      }
    } else if (stateRes.ok) {
      const stateJson = (await stateRes.json()) as { instance?: { state?: string } };
      if (stateJson.instance?.state === 'open') {
        return { status: 'connected' as const, qrDataUrl: null, pairingCode: null };
      }
    }

    const phoneQuery = params.pairingPhone ? `?number=${encodeURIComponent(sanitizePhoneDigits(params.pairingPhone))}` : '';
    const connRes = await fetchWithTimeout(`${baseUrl}/instance/connect/${inst}${phoneQuery}`, {
      headers: { apikey: params.gatewayApiKey },
    });
    if (!connRes.ok) {
      throw new Error(`Falha ao obter QR Code da Evolution API (HTTP ${connRes.status})`);
    }
    const connJson = (await connRes.json()) as {
      base64?: string;
      code?: string;
      pairingCode?: string;
    };

    let qrDataUrl = formatQrImage(connJson.base64);
    if (!qrDataUrl && connJson.code) {
      qrDataUrl = await QRCode.toDataURL(connJson.code, { width: 300, margin: 2 });
    }

    return {
      status: qrDataUrl ? ('qr_ready' as const) : ('connecting' as const),
      qrDataUrl,
      pairingCode: connJson.pairingCode || null,
    };
  }

  if (params.engine === 'wppconnect') {
    const res = await fetchWithTimeout(`${baseUrl}/api/${inst}/start-session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.gatewayApiKey}`,
      },
      body: JSON.stringify({ waitQrCode: true }),
    });
    if (!res.ok) {
      throw new Error(`WPPConnect respondeu HTTP ${res.status}`);
    }
    const json = (await res.json()) as { qrcode?: string; status?: string };
    const qrDataUrl = formatQrImage(json.qrcode);
    return {
      status: json.status === 'CONNECTED' ? ('connected' as const) : qrDataUrl ? ('qr_ready' as const) : ('connecting' as const),
      qrDataUrl,
      pairingCode: null,
    };
  }

  // Z-API
  const res = await fetchWithTimeout(
    `${baseUrl}/instances/${inst}/token/${encodeURIComponent(params.gatewayApiKey)}/qr-code/image`,
    { headers: { 'Client-Token': params.gatewayApiKey } }
  );
  if (!res.ok) {
    throw new Error(`Z-API respondeu HTTP ${res.status}`);
  }
  const json = (await res.json()) as { value?: string; connected?: boolean };
  if (json.connected) {
    return { status: 'connected' as const, qrDataUrl: null, pairingCode: null };
  }
  return {
    status: json.value ? ('qr_ready' as const) : ('connecting' as const),
    qrDataUrl: formatQrImage(json.value),
    pairingCode: null,
  };
}

async function sendViaExternalGateway(params: {
  engine: EngineType;
  gatewayUrl: string;
  gatewayApiKey: string;
  gatewayInstanceName: string;
  phone: string;
  message: string;
}) {
  const baseUrl = normalizeGatewayUrl(params.gatewayUrl);
  const inst = encodeURIComponent(params.gatewayInstanceName.trim());
  const cleanPhone = sanitizePhoneDigits(params.phone);

  if (params.engine === 'evolution_api') {
    const res = await fetchWithTimeout(`${baseUrl}/message/sendText/${inst}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: params.gatewayApiKey,
      },
      body: JSON.stringify({
        number: cleanPhone,
        text: params.message,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Evolution API erro (${res.status}): ${errText.slice(0, 180)}`);
    }
    const data = (await res.json()) as { key?: { id?: string } };
    return { messageId: data.key?.id || `evo_${Date.now()}` };
  }

  if (params.engine === 'wppconnect') {
    const res = await fetchWithTimeout(`${baseUrl}/api/${inst}/send-message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.gatewayApiKey}`,
      },
      body: JSON.stringify({
        phone: cleanPhone,
        message: params.message,
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`WPPConnect erro (${res.status}): ${errText.slice(0, 180)}`);
    }
    return { messageId: `wpp_${Date.now()}` };
  }

  // Z-API
  const res = await fetchWithTimeout(
    `${baseUrl}/instances/${inst}/token/${encodeURIComponent(params.gatewayApiKey)}/send-text`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Client-Token': params.gatewayApiKey,
      },
      body: JSON.stringify({
        phone: cleanPhone,
        message: params.message,
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Z-API erro (${res.status}): ${errText.slice(0, 180)}`);
  }
  const data = (await res.json()) as { messageId?: string; zaapId?: string };
  return { messageId: data.messageId || data.zaapId || `zapi_${Date.now()}` };
}

async function deliverAdminWhatsAppAlert(params: {
  adminUid: string;
  alertPhone: string;
  alertInstanceId: string;
  message: string;
}): Promise<{
  sent: boolean;
  targetDisplay?: string;
  instanceName?: string;
  selfChat?: boolean;
  reason?: string;
}> {
  const modeInstanceId = (params.alertInstanceId || '').trim();
  if (modeInstanceId === 'off') {
    return { sent: false, reason: 'Envio automático no WhatsApp está desativado nas configurações.' };
  }

  const adminInstances = await listInstancesForUser(params.adminUid);
  if (adminInstances.length === 0) {
    return {
      sent: false,
      reason: 'Nenhuma instância WhatsApp cadastrada na conta admin. Crie e conecte uma em Conexões WhatsApp.',
    };
  }

  const isInstanceLiveReady = (inst: (typeof adminInstances)[number]) => {
    if (inst.engine === 'baileys_native') {
      const s = baileysSessions.get(inst.id);
      return Boolean(s?.status === 'connected' && s.socket);
    }
    return Boolean(inst.status === 'connected' && inst.gatewayUrl && inst.gatewayInstanceName);
  };

  let targetInstance: (typeof adminInstances)[number] | null = null;
  if (modeInstanceId && modeInstanceId !== 'auto') {
    targetInstance = adminInstances.find((i) => i.id === modeInstanceId) || null;
    if (!targetInstance) {
      return { sent: false, reason: 'A instância selecionada para alertas não foi encontrada.' };
    }
  } else {
    targetInstance =
      adminInstances.find((i) => isInstanceLiveReady(i)) ||
      adminInstances.find((i) => i.engine === 'baileys_native') ||
      adminInstances[0];
  }

  const rawAlertPhone = (params.alertPhone || '').trim();
  const isSelfMode = !rawAlertPhone || rawAlertPhone === '__self__';

  if (targetInstance.engine === 'baileys_native') {
    const session = baileysSessions.get(targetInstance.id);
    if (!session || session.status !== 'connected' || !session.socket) {
      return {
        sent: false,
        reason: `A instância "${targetInstance.name}" não está conectada no servidor. Leia o QR Code em Conexões WhatsApp.`,
      };
    }

    if (isSelfMode) {
      const rawSelfJid = session.socket.user?.id || '';
      const selfJid = rawSelfJid ? jidNormalizedUser(rawSelfJid) : '';
      if (!selfJid) {
        return {
          sent: false,
          reason: 'Não foi possível identificar o próprio número da sessão conectada.',
        };
      }
      await session.socket.sendMessage(selfJid, { text: params.message });
      return {
        sent: true,
        targetDisplay: `${extractPhoneFromJid(selfJid)} (Você mesmo)`,
        instanceName: targetInstance.name,
        selfChat: true,
      };
    }

    const cleanPhone = sanitizePhoneDigits(rawAlertPhone);
    if (cleanPhone.length < 10) {
      return {
        sent: false,
        reason: 'Número de WhatsApp de destino inválido. Informe DDD + número.',
      };
    }

    let targetJid = `${cleanPhone}@s.whatsapp.net`;
    try {
      const check = await session.socket.onWhatsApp(targetJid);
      if (Array.isArray(check) && check.length > 0 && check[0]?.jid) {
        targetJid = check[0].jid;
      }
    } catch {
      // Fallback to standard JID if lookup transiently fails
    }

    await session.socket.sendMessage(targetJid, { text: params.message });
    return {
      sent: true,
      targetDisplay: extractPhoneFromJid(targetJid),
      instanceName: targetInstance.name,
      selfChat: false,
    };
  }

  if (!targetInstance.gatewayUrl || !targetInstance.gatewayInstanceName) {
    return {
      sent: false,
      reason: `A instância "${targetInstance.name}" está com a URL do gateway incompleta.`,
    };
  }

  const destPhone = isSelfMode
    ? sanitizePhoneDigits(targetInstance.phoneNumber || '')
    : sanitizePhoneDigits(rawAlertPhone);

  if (destPhone.length < 10) {
    return {
      sent: false,
      reason:
        'Para enviar para si mesmo usando gateway externo, informe seu WhatsApp com DDD no campo de destino.',
    };
  }

  await sendViaExternalGateway({
    engine: targetInstance.engine as EngineType,
    gatewayUrl: targetInstance.gatewayUrl,
    gatewayApiKey: targetInstance.gatewayApiKey,
    gatewayInstanceName: targetInstance.gatewayInstanceName,
    phone: destPhone,
    message: params.message,
  });

  return {
    sent: true,
    targetDisplay: isSelfMode ? `${destPhone} (Você mesmo)` : destPhone,
    instanceName: targetInstance.name,
    selfChat: isSelfMode,
  };
}

async function notifyAdminOfNewRegistration(params: {
  request: {
    id: string;
    fullName: string;
    email: string;
    whatsapp: string;
    companyName: string;
    requestedPlan: string;
    notes: string;
  };
  ownerEmail: string;
  adminAlertConfig: {
    adminUid: string;
    alertPhone: string;
    alertInstanceId: string;
  } | null;
}) {
  const channels: string[] = ['painel_admin'];
  const { request, ownerEmail, adminAlertConfig } = params;
  const planLabel = request.requestedPlan === 'escala' ? 'Escala (R$ 349/mês)' : 'Pro (R$ 149/mês)';
  const waDigits = sanitizePhoneDigits(request.whatsapp || '');
  const waLink = waDigits.length >= 10 ? `https://wa.me/${waDigits}` : null;

  const textSummary = [
    '*Novo pedido de cadastro na Outvance*',
    '',
    `*Nome:* ${request.fullName}`,
    `*Empresa:* ${request.companyName}`,
    `*E-mail (Google):* ${request.email}`,
    `*WhatsApp:* ${request.whatsapp}`,
    waLink ? `*Conversar direto:* ${waLink}` : null,
    `*Plano desejado:* ${planLabel}`,
    request.notes ? `*Observações:* ${request.notes}` : null,
    '',
    'Acesse a Outvance > Painel Admin e clique em "Confirmar e Liberar" para autorizar o acesso.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n');

  // 1. Automatic WhatsApp alert (supports self-messaging "__self__" and "auto" instance)
  if (adminAlertConfig?.adminUid) {
    try {
      const delivery = await deliverAdminWhatsAppAlert({
        adminUid: adminAlertConfig.adminUid,
        alertPhone: adminAlertConfig.alertPhone || '__self__',
        alertInstanceId: adminAlertConfig.alertInstanceId || 'auto',
        message: textSummary,
      });
      if (delivery.sent) {
        channels.push('whatsapp');
      }
    } catch (err) {
      console.error('Falha ao enviar alerta WhatsApp para o admin:', err);
    }
  }

  // 2. Optional Resend Email notification to ownerEmail
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    try {
      const emailRes = await fetchWithTimeout(
        'https://api.resend.com/emails',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${resendApiKey}`,
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || 'Outvance <onboarding@resend.dev>',
            to: [ownerEmail],
            reply_to: request.email,
            subject: `Novo cadastro Outvance: ${request.fullName} (${request.companyName})`,
            text: textSummary.replace(/\*/g, ''),
          }),
        },
        8000
      );
      if (emailRes.ok) {
        channels.push('email');
      }
    } catch (err) {
      console.error('Falha ao enviar e-mail de cadastro via Resend:', err);
    }
  }

  // 3. Optional Webhook delivery
  const webhookUrl = process.env.ADMIN_WEBHOOK_URL?.trim();
  if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
    try {
      const whRes = await fetchWithTimeout(
        webhookUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'access_request.created',
            ownerEmail,
            registration: request,
            createdAtIso: new Date().toISOString(),
          }),
        },
        8000
      );
      if (whRes.ok) {
        channels.push('webhook');
      }
    } catch (err) {
      console.error('Falha ao disparar ADMIN_WEBHOOK_URL:', err);
    }
  }

  const updated = await markRegistrationNotified(request.id, channels);
  return {
    request: updated || { ...request, notifiedChannels: channels },
    channels,
  };
}

let dbWarmupPromise: Promise<void> | null = null;

async function ensureDbReadyForPublicRoute() {
  if (!hasDatabaseConfig()) {
    throw new Error('Banco de dados PostgreSQL não configurado.');
  }
  if (!dbWarmupPromise) {
    dbWarmupPromise = ensureDatabaseReady().catch((err) => {
      dbWarmupPromise = null;
      throw err;
    });
  }
  await dbWarmupPromise;
}

function resolveServerBaseUrl(req?: express.Request): string {
  const configured = (process.env.APP_URL || process.env.PUBLIC_APP_URL || '')
    .trim()
    .replace(/\/+$/, '');
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured;
  }
  if (req) {
    const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const proto = rawProto === 'https' ? 'https' : 'http';
    const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (rawHost && /^[a-zA-Z0-9.:-]+$/.test(rawHost)) {
      return `${proto}://${rawHost}`;
    }
  }
  return `http://localhost:${PORT}`;
}

function extractJsonObjectFromText(rawText: string): unknown {
  const trimmed = (rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const startObj = trimmed.indexOf('{');
    const endObj = trimmed.lastIndexOf('}');
    if (startObj >= 0 && endObj > startObj) {
      try {
        return JSON.parse(trimmed.slice(startObj, endObj + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

// Fotos do Google Maps: guardamos só as referências no projeto e buscamos as imagens
// na hora da prévia interna (chave fica no servidor). Não são salvas no banco nem publicadas.
async function attachMapsPhotoNames(
  uid: string,
  project: { id: string; sitePayload: SiteProjectPayload },
  names: string[]
): Promise<void> {
  try {
    await updateSiteProjectForUser(uid, project.id, {
      sitePayload: {
        ...project.sitePayload,
        client: { ...(project.sitePayload?.client || {}), mapsPhotoNames: names.slice(0, 4) },
      },
    });
  } catch (err) {
    console.warn('Não consegui guardar fotos do Maps:', err);
  }
}

async function fetchMapsPhotoDataUri(name: string, apiKey: string): Promise<string> {
  const meta = await fetchWithTimeout(
    `https://places.googleapis.com/v1/${name}/media?maxWidthPx=900&skipHttpRedirect=true`,
    { headers: { 'X-Goog-Api-Key': apiKey } },
    10000
  );
  if (!meta.ok) return '';
  const json = (await meta.json()) as { photoUri?: string };
  if (!json.photoUri) return '';
  const img = await fetchWithTimeout(json.photoUri, {}, 10000);
  if (!img.ok) return '';
  const type = (img.headers.get('content-type') || '').split(';')[0];
  if (!/^image\/(jpeg|png|webp)$/.test(type)) return '';
  const buf = Buffer.from(await img.arrayBuffer());
  if (buf.length === 0 || buf.length > 900_000) return '';
  return `data:${type};base64,${buf.toString('base64')}`;
}

async function sitePayloadWithMapsPhotos(payload: SiteProjectPayload): Promise<SiteProjectPayload> {
  const client = payload?.client;
  if (!client || (client.photos && client.photos.length > 0) || !client.mapsPhotoNames?.length) {
    return payload;
  }
  const apiKey = (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
  if (!apiKey) return payload;
  const uris = (
    await Promise.all(
      client.mapsPhotoNames.slice(0, 4).map((n) => fetchMapsPhotoDataUri(n, apiKey).catch(() => ''))
    )
  ).filter(Boolean);
  if (uris.length === 0) return payload;
  return { ...payload, client: { ...client, photos: uris, photosSource: 'maps' } };
}

async function generateSitePayloadWithGemini(params: {
  businessName: string;
  niche: string;
  city: string;
  phone: string;
  address?: string;
  client?: SiteProjectPayload['client'];
}): Promise<{ payload: SiteProjectPayload; usedAi: boolean }> {
  const client = params.client;
  if (/est[eé]tica|harmoniza|dermato/i.test(params.businessName) && /barbear/i.test(params.niche) && !/barbear/i.test(params.businessName)) {
    params = { ...params, niche: 'Clínica de estética' };
  }
  const clientServices = String(client?.services || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 4);
  const fallback = buildFallbackSitePayload({
    businessName: params.businessName,
    niche: params.niche,
    city: params.city,
    phone: params.phone,
  });

  fallback.client = client;
  if (clientServices.length > 0) {
    fallback.services = clientServices.map((title) => ({ title, description: 'Consulte detalhes pelo WhatsApp.' }));
  }

  if (!isGeminiConfigured()) {
    return { payload: fallback, usedAi: false };
  }

  try {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const prompt = [
      `Crie a copy comercial em português brasileiro (pt-BR) para uma landing page profissional de alta conversão.`,
      `Empresa: ${params.businessName}`,
      `Nicho/Segmento: ${params.niche}`,
      `Cidade/Região: ${params.city || 'Brasil'}`,
      params.address ? `Endereço: ${params.address}` : '',
      clientServices.length ? `Use exatamente estes serviços informados pelo cliente: ${clientServices.join('; ')}` : '',
      client?.differential ? `Diferencial informado pelo cliente: ${String(client.differential).slice(0, 400)}` : '',
      `O texto precisa ser específico deste ramo: use o vocabulário do cliente e evite frases que serviriam para qualquer empresa ("qualidade e excelência", "referência na região").`,
      `Entregue: headline de até 10 palavras com o benefício principal, subheadline de 1 frase, 3 serviços típicos do ramo, 3 diferenciais e 3 perguntas que um cliente faria antes de chamar.`,
      `Nunca invente depoimentos, números, prêmios, preços, horários, prazos, equipe, estrutura ou tempo de mercado. Deixe testimonials como lista vazia. O que não foi informado deve ser convidado a confirmar pelo WhatsApp.`,
      /advoc|advog|jur[ií]dic/i.test(params.niche)
        ? 'Advocacia (regras da OAB): tom informativo e sóbrio, sem promessa de resultado, sem apelo de venda.'
        : '',
      /odonto|dentist|m[eé]dic|cl[ií]nica|sa[uú]de|fisio|psic/i.test(params.niche)
        ? 'Saúde: não prometa resultado nem cura.'
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const aiRes = await generateGeminiContentResilient(ai, {
      contents: prompt,
      preferredModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      config: {
        systemInstruction:
          'Você é um copywriter sênior especializado em landing pages locais no Brasil. Retorne apenas JSON válido no schema solicitado.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            headline: { type: Type.STRING },
            subheadline: { type: Type.STRING },
            badgeText: { type: Type.STRING },
            aboutTitle: { type: Type.STRING },
            aboutText: { type: Type.STRING },
            ctaText: { type: Type.STRING },
            services: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ['title', 'description'],
              },
            },
            differentials: { type: Type.ARRAY, items: { type: Type.STRING } },
            testimonials: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  author: { type: Type.STRING },
                  role: { type: Type.STRING },
                  quote: { type: Type.STRING },
                },
                required: ['author', 'role', 'quote'],
              },
            },
            faq: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['question', 'answer'],
              },
            },
          },
          required: [
            'headline',
            'subheadline',
            'badgeText',
            'aboutTitle',
            'aboutText',
            'ctaText',
            'services',
            'differentials',
            'testimonials',
            'faq',
          ],
        },
      },
    });

    const parsed = extractJsonObjectFromText(aiRes.text || '') as
      | Partial<SiteProjectPayload>
      | null;
    if (!parsed || typeof parsed !== 'object') {
      return { payload: fallback, usedAi: false };
    }

    const services = Array.isArray(parsed.services)
      ? parsed.services
          .filter((s) => s && typeof s.title === 'string' && typeof s.description === 'string')
          .slice(0, 4)
      : [];
    const differentials = Array.isArray(parsed.differentials)
      ? parsed.differentials.filter((d) => typeof d === 'string' && d.trim()).slice(0, 5)
      : [];
        const faq = Array.isArray(parsed.faq)
      ? parsed.faq
          .filter((f) => f && typeof f.question === 'string' && typeof f.answer === 'string')
          .slice(0, 4)
      : [];

    const merged: SiteProjectPayload = {
      client,
      headline: (parsed.headline || fallback.headline).trim().slice(0, 180),
      subheadline: (parsed.subheadline || fallback.subheadline).trim().slice(0, 320),
      badgeText: (parsed.badgeText || fallback.badgeText).trim().slice(0, 90),
      aboutTitle: (parsed.aboutTitle || fallback.aboutTitle).trim().slice(0, 140),
      aboutText: (parsed.aboutText || fallback.aboutText).trim().slice(0, 600),
      ctaText: (parsed.ctaText || fallback.ctaText).trim().slice(0, 60),
      services: services.length > 0 ? services : fallback.services,
      differentials: differentials.length > 0 ? differentials : fallback.differentials,
      testimonials: [],
      faq: faq.length > 0 ? faq : fallback.faq,
      whatsappDisplay: fallback.whatsappDisplay,
      cityLabel: params.city || fallback.cityLabel,
    };

    return { payload: merged, usedAi: true };
  } catch (err) {
    console.warn('Fallback de copy ativado no Site com IA:', err);
    return { payload: fallback, usedAi: false };
  }
}

interface ProspectedCandidate {
  name: string;
  phone: string;
  address: string;
  currentWebsite: string;
  hasWebsite: boolean;
  sourceUrl: string;
  notes: string;
  lat?: number;
  lng?: number;
  rating?: number;
  userRatingCount?: number;
  photoNames?: string[];
}

let geminiSearchToolCooldownUntil = 0;

function normalizeCompareText(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function buildNicheSearchTerms(niche: string): string[] {
  const norm = normalizeCompareText(niche);
  const terms: string[] = [];
  if (/barbear/.test(norm)) terms.push('barbearia', 'barber');
  else if (/cabeleir|salao|sal[aã]o/.test(norm)) terms.push('cabeleireiro', 'salão de beleza');
  else if (/odonto|dentist/.test(norm)) terms.push('dentista', 'odontologia');
  else if (/estetic/.test(norm)) terms.push('clínica de estética', 'estética');
  else if (/advoc|advog/.test(norm)) terms.push('advocacia', 'advogado');
  else if (/delivery|restaur|pizz|lanch|hamburg/.test(norm)) terms.push('restaurante', 'pizzaria');
  else if (/farmac|drogar/.test(norm)) terms.push('farmácia', 'drogaria');
  else if (/academ|fitness|pilates/.test(norm)) terms.push('academia', 'pilates');
  else if (/pet|veterin/.test(norm)) terms.push('pet shop', 'veterinário');
  else if (/imobil|corretor/.test(norm)) terms.push('imobiliária');
  else if (/mecanic|oficina|auto/.test(norm)) terms.push('oficina mecânica');
  else if (/contab/.test(norm)) terms.push('contabilidade');

  const rawTrimmed = niche.trim();
  if (rawTrimmed && !terms.some((t) => normalizeCompareText(t) === norm)) {
    terms.unshift(rawTrimmed);
  }
  return Array.from(new Set(terms)).slice(0, 3);
}

function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 6371 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function normalizeCandidateWebsite(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 300);
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`.slice(0, 300);
  }
  return '';
}

function extractFirstValidBrPhone(rawValues: Array<string | undefined>): string {
  for (const raw of rawValues) {
    if (!raw) continue;
    for (const part of String(raw).split(/[;,/|]+/)) {
      const digits = sanitizePhoneDigits(part.trim());
      if (digits.length >= 10 && digits.length <= 14) {
        return digits;
      }
    }
  }
  return '';
}

async function prospectBusinessesFromOpenDirectory(params: {
  niche: string;
  city: string;
  limit: number;
}): Promise<{ candidates: ProspectedCandidate[]; citations: string[] }> {
  const safeLimit = Math.min(30, Math.max(3, Math.round(params.limit || 10)));
  const osmHeaders = {
    'User-Agent': 'OutvanceSiteStudio/1.0 (+https://outvance.app)',
    Accept: 'application/json',
  };

  let geoList: Array<{
    lat?: string;
    lon?: string;
    display_name?: string;
    name?: string;
  }> = [];

  try {
    const geoRes = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/search?city=${encodeURIComponent(
        params.city
      )}&country=Brazil&format=jsonv2&limit=1`,
      { headers: osmHeaders },
      9000
    );
    if (geoRes.ok) {
      geoList = (await geoRes.json()) as typeof geoList;
    }
  } catch {
    // fallback query below
  }

  if (!Array.isArray(geoList) || geoList.length === 0) {
    const fallbackGeoRes = await fetchWithTimeout(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
        `${params.city}, Brasil`
      )}&countrycodes=br&format=jsonv2&limit=1`,
      { headers: osmHeaders },
      9000
    ).catch(() => null);
    if (fallbackGeoRes?.ok) {
      geoList = (await fallbackGeoRes.json()) as typeof geoList;
    }
  }

  const primaryGeo = geoList[0];
  const centerLat = Number(primaryGeo?.lat);
  const centerLon = Number(primaryGeo?.lon);
  if (!Number.isFinite(centerLat) || !Number.isFinite(centerLon)) {
    throw new BadRequestError(
      `Não foi possível localizar a cidade "${params.city}" no diretório geográfico. Tente incluir o estado (ex: "${params.city}, SP").`
    );
  }

  const cityNorm = normalizeCompareText(params.city.split(/[,|-]/)[0] || params.city);
  const terms = buildNicheSearchTerms(params.niche);

  interface PhotonFeature {
    geometry?: { coordinates?: [number, number] };
    properties?: {
      osm_type?: string;
      osm_id?: number;
      osm_key?: string;
      osm_value?: string;
      name?: string;
      street?: string;
      housenumber?: string;
      district?: string;
      city?: string;
      county?: string;
      state?: string;
      countrycode?: string;
    };
  }

  const featureResponses = await Promise.all(
    terms.map(async (term) => {
      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          term
        )}&lat=${centerLat}&lon=${centerLon}&limit=25`;
        const resp = await fetchWithTimeout(url, { headers: osmHeaders }, 9000);
        if (!resp.ok) return [] as PhotonFeature[];
        const json = (await resp.json()) as { features?: PhotonFeature[] };
        return Array.isArray(json.features) ? json.features : [];
      } catch {
        return [] as PhotonFeature[];
      }
    })
  );

  const uniqueFeatures: Array<{
    osmKeyId: string;
    osmTypePath: 'node' | 'way' | 'relation';
    osmId: number;
    name: string;
    address: string;
  }> = [];
  const seenOsmKeys = new Set<string>();
  const seenNames = new Set<string>();

  for (const list of featureResponses) {
    for (const feat of list) {
      const props = feat.properties || {};
      const name = String(props.name || '').trim();
      const osmType = String(props.osm_type || '').toUpperCase();
      const osmId = Number(props.osm_id || 0);
      if (!name || !osmId || !['N', 'W', 'R'].includes(osmType)) continue;
      if (props.countrycode && props.countrycode.toUpperCase() !== 'BR') continue;
      if (props.osm_key === 'highway' || props.osm_key === 'boundary') continue;

      const coords = feat.geometry?.coordinates;
      const featLon = Array.isArray(coords) ? Number(coords[0]) : NaN;
      const featLat = Array.isArray(coords) ? Number(coords[1]) : NaN;
      const distanceOk =
        Number.isFinite(featLat) && Number.isFinite(featLon)
          ? haversineDistanceKm(centerLat, centerLon, featLat, featLon) <= 45
          : false;
      const featCityNorm = normalizeCompareText(props.city || props.county || '');
      const cityMatch = featCityNorm ? featCityNorm.includes(cityNorm) || cityNorm.includes(featCityNorm) : false;
      if (!distanceOk && !cityMatch) continue;

      const osmKeyId = `${osmType}${osmId}`;
      const nameKey = normalizeCompareText(name);
      if (seenOsmKeys.has(osmKeyId) || seenNames.has(nameKey)) continue;
      seenOsmKeys.add(osmKeyId);
      seenNames.add(nameKey);

      const osmTypePath: 'node' | 'way' | 'relation' =
        osmType === 'W' ? 'way' : osmType === 'R' ? 'relation' : 'node';
      const addressParts = [
        [props.street, props.housenumber].filter(Boolean).join(', '),
        props.district,
        props.city || params.city,
        props.state,
      ].filter(Boolean);

      uniqueFeatures.push({
        osmKeyId,
        osmTypePath,
        osmId,
        name: name.slice(0, 140),
        address: (addressParts.join(' · ') || params.city).slice(0, 200),
      });
    }
  }

  const maxEnrich = Math.min(40, safeLimit * 2);
  const toEnrich = uniqueFeatures.slice(0, maxEnrich);
  const lookupMap = new Map<
    string,
    {
      extratags?: Record<string, string>;
      address?: Record<string, string>;
      display_name?: string;
    }
  >();

  for (let i = 0; i < toEnrich.length; i += 25) {
    const batch = toEnrich.slice(i, i + 25);
    const idsParam = batch.map((b) => b.osmKeyId).join(',');
    try {
      const lookupRes = await fetchWithTimeout(
        `https://nominatim.openstreetmap.org/lookup?osm_ids=${encodeURIComponent(
          idsParam
        )}&format=jsonv2&addressdetails=1&extratags=1`,
        { headers: osmHeaders },
        9000
      );
      if (lookupRes.ok) {
        const items = (await lookupRes.json()) as Array<{
          osm_type?: string;
          osm_id?: number;
          extratags?: Record<string, string>;
          address?: Record<string, string>;
          display_name?: string;
        }>;
        for (const item of items) {
          const prefix =
            item.osm_type === 'way' ? 'W' : item.osm_type === 'relation' ? 'R' : 'N';
          if (item.osm_id) {
            lookupMap.set(`${prefix}${item.osm_id}`, item);
          }
        }
      }
    } catch {
      // ignore enrichment timeout and keep Photon attributes
    }
  }

  const enrichedCandidates: ProspectedCandidate[] = toEnrich.map((item) => {
    const details = lookupMap.get(item.osmKeyId);
    const tags = details?.extratags || {};
    const addr = details?.address || {};

    const phone = extractFirstValidBrPhone([
      tags['contact:whatsapp'],
      tags.whatsapp,
      tags['contact:phone'],
      tags.phone,
      tags['contact:mobile'],
      tags.mobile,
    ]);

    const websiteCandidate = normalizeCandidateWebsite(
      tags.website || tags['contact:website'] || tags.url || ''
    );
    const instagram = (tags['contact:instagram'] || tags.instagram || '').trim();
    const isSocialOnly =
      Boolean(websiteCandidate) && /instagram\.com|facebook\.com|wa\.me|linktr\.ee/i.test(websiteCandidate);
    const currentWebsite = isSocialOnly ? '' : websiteCandidate;
    const hasWebsite = Boolean(currentWebsite);

    const formattedAddress =
      [
        [addr.road, addr.house_number].filter(Boolean).join(', '),
        addr.suburb || addr.neighbourhood || addr.quarter,
        addr.city || addr.town || addr.municipality || params.city,
        addr.state,
      ]
        .filter(Boolean)
        .join(' · ')
        .slice(0, 200) || item.address;

    const sourceUrl = `https://www.openstreetmap.org/${item.osmTypePath}/${item.osmId}`;
    const notesParts: string[] = [];
    if (hasWebsite) {
      notesParts.push('Site detectado no OpenStreetMap (oportunidade de redesign)');
    } else if (instagram || isSocialOnly) {
      notesParts.push('Sem site próprio no diretório (usa apenas rede social)');
    } else {
      notesParts.push('Sem site próprio cadastrado no OpenStreetMap');
    }
    if (!phone) {
      notesParts.push('Telefone não cadastrado no OSM — complete antes do disparo');
    }

    return {
      name: item.name,
      phone,
      address: formattedAddress,
      currentWebsite,
      hasWebsite,
      sourceUrl,
      notes: notesParts.join(' · ').slice(0, 300),
    };
  });

  // Prioritize real entries that have phone numbers and no website yet
  enrichedCandidates.sort((a, b) => {
    const scoreA = (a.phone ? 2 : 0) + (!a.hasWebsite ? 1 : 0);
    const scoreB = (b.phone ? 2 : 0) + (!b.hasWebsite ? 1 : 0);
    return scoreB - scoreA;
  });

  const finalList = enrichedCandidates.slice(0, safeLimit);
  const citations = finalList.map((c) => c.sourceUrl).filter(Boolean).slice(0, 12);

  return { candidates: finalList, citations };
}

async function prospectBusinessesWithGoogleMapsPlaces(params: {
  niche: string;
  city: string;
  limit: number;
  pageToken?: string;
  ownerUid?: string;
}): Promise<{ candidates: ProspectedCandidate[]; citations: string[]; nextPageToken?: string }> {
  const apiKey = (
    (params.ownerUid ? await readMapsKey(params.ownerUid) : '') ||
    process.env.GOOGLE_MAPS_API_KEY ||
    process.env.VITE_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    throw new BadRequestError('Nenhuma chave salva nesta conta. Use Configurar chave nesta tela.');
  }

  const pageSize = Math.min(20, Math.max(3, Math.round(params.limit || 12)));
  const fieldMask = [
    'nextPageToken',
    'places.id',
    'places.displayName',
    'places.formattedAddress',
    'places.location',
    'places.googleMapsUri',
    'places.nationalPhoneNumber',
    'places.internationalPhoneNumber',
    'places.websiteUri',
    'places.rating',
    'places.userRatingCount',
    'places.businessStatus',
    'places.photos',
  ].join(',');

  const res = await fetchWithTimeout(
    'https://places.googleapis.com/v1/places:searchText',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
        'X-Goog-FieldMask': fieldMask,
      },
      body: JSON.stringify({
        textQuery: `${params.niche} em ${params.city}, Brasil`,
        languageCode: 'pt-BR',
        regionCode: 'BR',
        pageSize,
        pageToken: params.pageToken || undefined,
      }),
    },
    12000
  );

  if (!res.ok) throw new BadRequestError(await mapsFailure(res));

  const json = (await res.json()) as {
    nextPageToken?: string;
    places?: Array<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      googleMapsUri?: string;
      nationalPhoneNumber?: string;
      internationalPhoneNumber?: string;
      websiteUri?: string;
      rating?: number;
      userRatingCount?: number;
      businessStatus?: string;
      photos?: Array<{ name?: string }>;
    }>;
  };

  const rawPlaces = Array.isArray(json.places) ? json.places : [];
  const candidates: ProspectedCandidate[] = [];
  const seenKeys = new Set<string>();

  for (const p of rawPlaces) {
    if (p.businessStatus === 'CLOSED_PERMANENTLY') continue;
    const cleanName = String(p.displayName?.text || '').trim().slice(0, 140);
    if (!cleanName || !p.id) continue;
    const dedupKey = p.id;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const rawPhone = p.internationalPhoneNumber || p.nationalPhoneNumber || '';
    const phone = mapsPhoneBR(rawPhone);
    if (!phone) continue;
    const rawWebsite = normalizeCandidateWebsite(p.websiteUri || '');
    const isSocialOnly =
      Boolean(rawWebsite) &&
      /instagram\.com|facebook\.com|wa\.me|linktr\.ee|api\.whatsapp\.com/i.test(rawWebsite);
    const currentWebsite = isSocialOnly ? '' : rawWebsite;
    const hasWebsite = Boolean(currentWebsite);
    const sourceUrl =
      (p.googleMapsUri || '').trim() ||
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${cleanName} ${p.formattedAddress || params.city}`
      )}&query_place_id=${encodeURIComponent(p.id || '')}`;

    const notesParts: string[] = [];
    if (hasWebsite) {
      notesParts.push('Site listado no Google Maps');
    } else if (isSocialOnly) {
      notesParts.push('Link social listado no Google Maps');
    } else {
      notesParts.push('Sem site cadastrado no Google Maps');
    }


    candidates.push({
      name: cleanName,
      phone,
      address: String(p.formattedAddress || '').trim().slice(0, 200),
      currentWebsite,
      hasWebsite,
      sourceUrl,
      notes: notesParts.join(' · ').slice(0, 300),
      lat: typeof p.location?.latitude === 'number' ? p.location.latitude : undefined,
      lng: typeof p.location?.longitude === 'number' ? p.location.longitude : undefined,
      rating: typeof p.rating === 'number' ? p.rating : undefined,
      userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
      photoNames: (p.photos || []).map((x) => String(x.name || '')).filter(Boolean).slice(0, 4),
    });
  }

  candidates.sort((a, b) => {
    const mobileA = a.phone.startsWith('55') && a.phone.length === 13 && a.phone[4] === '9' ? 3 : a.phone ? 2 : 0;
    const mobileB = b.phone.startsWith('55') && b.phone.length === 13 && b.phone[4] === '9' ? 3 : b.phone ? 2 : 0;
    const scoreA = mobileA + (!a.hasWebsite ? 1 : 0);
    const scoreB = mobileB + (!b.hasWebsite ? 1 : 0);
    return scoreB - scoreA;
  });

  const citations = candidates.map((c) => c.sourceUrl).filter(Boolean).slice(0, 12);
  return { candidates, citations, nextPageToken: json.nextPageToken };
}

async function prospectBusinessesWithGemini(params: {
  niche: string;
  city: string;
  limit: number;
}): Promise<{
  candidates: ProspectedCandidate[];
  citations: string[];
  source: 'google_maps_places' | 'google_search_ai' | 'open_directory';
}> {
  const safeLimit = Math.min(30, Math.max(3, Math.round(params.limit || 10)));
  const hasServerMapsKey = Boolean(
    (process.env.GOOGLE_MAPS_API_KEY || process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()
  );

  if (hasServerMapsKey) {
    const gmaps = await prospectBusinessesWithGoogleMapsPlaces({
      niche: params.niche,
      city: params.city,
      limit: safeLimit,
    });
    return {
      candidates: gmaps.candidates,
      citations: gmaps.citations,
      source: 'google_maps_places',
    };
  }

  if (isGeminiConfigured() && Date.now() >= geminiSearchToolCooldownUntil) {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = [
        `Use a busca no Google para encontrar até ${safeLimit} empresas locais reais do nicho "${params.niche}" na cidade "${params.city}", Brasil.`,
        `Para cada empresa encontrada nos resultados reais, retorne:`,
        `- name: nome comercial da empresa`,
        `- phone: telefone/WhatsApp público encontrado nos resultados (apenas dígitos com DDD brasileiro, ex: 5511999999999; se não houver telefone confirmado, deixe string vazia "" — NUNCA invente telefone)`,
        `- address: bairro ou endereço se disponível`,
        `- currentWebsite: URL do site oficial se possuir (ou "" se não tiver site próprio)`,
        `- hasWebsite: boolean indicando se já possui site próprio além de redes sociais`,
        `- sourceUrl: link da página/perfil encontrado na busca`,
        `- notes: breve observação (ex: "Possui apenas Instagram/Maps, sem site próprio" ou "Site desatualizado")`,
      ].join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        tools: [{ type: 'google_search' }],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              businesses: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    phone: { type: 'string' },
                    address: { type: 'string' },
                    currentWebsite: { type: 'string' },
                    hasWebsite: { type: 'boolean' },
                    sourceUrl: { type: 'string' },
                    notes: { type: 'string' },
                  },
                  required: [
                    'name',
                    'phone',
                    'address',
                    'currentWebsite',
                    'hasWebsite',
                    'sourceUrl',
                    'notes',
                  ],
                },
              },
            },
            required: ['businesses'],
          },
        },
      });

      const citationUrls: string[] = [];
      for (const step of interaction.steps || []) {
        if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const block of step.content) {
            if (block.type === 'text' && Array.isArray(block.annotations)) {
              for (const ann of block.annotations) {
                if (ann.type === 'url_citation' && ann.url && /^https?:\/\//i.test(ann.url)) {
                  if (!citationUrls.includes(ann.url)) citationUrls.push(ann.url);
                }
              }
            }
          }
        }
      }

      const parsed = extractJsonObjectFromText(interaction.output_text || '') as {
        businesses?: Array<Partial<ProspectedCandidate>>;
      } | null;

      const rawList = Array.isArray(parsed?.businesses) ? parsed!.businesses! : [];
      const seenNames = new Set<string>();
      const candidates: ProspectedCandidate[] = [];

      for (const item of rawList) {
        const cleanName = String(item?.name || '').trim().slice(0, 140);
        if (!cleanName) continue;
        const normKey = cleanName.toLowerCase();
        if (seenNames.has(normKey)) continue;
        seenNames.add(normKey);

        const phoneDigits = sanitizePhoneDigits(String(item?.phone || ''));
        const rawWeb = String(item?.currentWebsite || '').trim();
        const currentWebsite = /^https?:\/\//i.test(rawWeb) ? rawWeb.slice(0, 300) : '';
        const rawSource = String(item?.sourceUrl || '').trim();
        const sourceUrl = /^https?:\/\//i.test(rawSource)
          ? rawSource.slice(0, 500)
          : citationUrls[candidates.length % Math.max(1, citationUrls.length)] || '';

        candidates.push({
          name: cleanName,
          phone: phoneDigits,
          address: String(item?.address || params.city).trim().slice(0, 200),
          currentWebsite,
          hasWebsite: Boolean(item?.hasWebsite && currentWebsite),
          sourceUrl,
          notes: String(item?.notes || '').trim().slice(0, 300),
        });
        if (candidates.length >= safeLimit) break;
      }

      if (candidates.length > 0) {
        return {
          candidates,
          citations: citationUrls.slice(0, 12),
          source: 'google_search_ai',
        };
      }
    } catch (err) {
      const meta = extractGeminiErrorMeta(err);
      if (meta.isQuotaExceeded) {
        geminiSearchToolCooldownUntil = Date.now() + 5 * 60 * 1000;
        console.warn(
          'Gemini google_search atingiu cota (429); alternando para diretório aberto OpenStreetMap.'
        );
      } else {
        console.warn('Falha no Gemini google_search; alternando para diretório aberto OpenStreetMap:', err);
      }
    }
  }

  const fallbackDir = await prospectBusinessesFromOpenDirectory({
    niche: params.niche,
    city: params.city,
    limit: safeLimit,
  });
  return {
    candidates: fallbackDir.candidates,
    citations: fallbackDir.citations,
    source: 'open_directory',
  };
}

async function deliverSiteViaWhatsapp(params: {
  uid: string;
  projectId: string;
  chargeId?: string;
  baseUrl: string;
}): Promise<{ sent: boolean; reason?: string; messageId?: string; body: string }> {
  const [config, project, userInstances] = await Promise.all([
    getRawSiteStudioConfigForUser(params.uid),
    getSiteProjectByIdForUser(params.uid, params.projectId),
    listInstancesForUser(params.uid),
  ]);

  if (!project) {
    return { sent: false, reason: 'Projeto de site não encontrado.', body: '' };
  }

  const encodedSlug = encodeURIComponent(project.slug);
  const siteUrl = `${params.baseUrl}/site/${encodedSlug}`;
  const downloadUrl = `${params.baseUrl}/site/${encodedSlug}/download`;
  const previewUrl = `${params.baseUrl}/site-preview/${encodedSlug}`;

  const body = (
    config.deliveryMessageTemplate ||
    'Pagamento confirmado! O site oficial de {empresa} já está publicado em: {site_url} — Pacote HTML: {download_url}'
  )
    .replace(/\{\{?\s*nome\s*\}?\}/gi, project.contactName || project.businessName)
    .replace(/\{\{?\s*empresa\s*\}?\}/gi, project.businessName)
    .replace(/\{\{?\s*site_url\s*\}?\}/gi, siteUrl)
    .replace(/\{\{?\s*download_url\s*\}?\}/gi, downloadUrl)
    .replace(/\{\{?\s*preview_url\s*\}?\}/gi, previewUrl);

  const cleanPhone = sanitizePhoneDigits(project.phone);
  if (cleanPhone.length < 10) {
    return { sent: false, reason: 'Projeto sem número de WhatsApp válido.', body };
  }

  const preferredInst =
    (project.instanceId &&
      userInstances.find((i) => i.id === project.instanceId && isInstanceConnectedLive(i))) ||
    (config.defaultInstanceId &&
      userInstances.find((i) => i.id === config.defaultInstanceId && isInstanceConnectedLive(i))) ||
    userInstances.find((i) => isInstanceConnectedLive(i));

  if (!preferredInst) {
    return {
      sent: false,
      reason: 'Nenhuma conexão WhatsApp conectada para entrega automática.',
      body,
    };
  }

  const outcome = await runWithInstanceLock(preferredInst.id, () =>
    dispatchRealWhatsAppOnServer({
      instance: preferredInst,
      phone: cleanPhone,
      message: body,
      simulateTyping: true,
    })
  );

  await createMessageLogForUser(params.uid, {
    instanceId: preferredInst.id,
    leadId: project.leadId || 'site_delivery',
    campaignId: project.campaignId || 'site_studio',
    leadName: project.contactName || project.businessName,
    phone: cleanPhone,
    direction: 'outbound',
    body,
    status: outcome.ok ? 'sent' : 'failed',
    errorMessage: outcome.ok ? '' : outcome.error || 'Falha no envio da entrega.',
    externalId: outcome.messageId || '',
  }).catch(() => null);

  if (outcome.ok) {
    await incrementInstanceSentToday(params.uid, preferredInst.id).catch(() => {});
    if (params.chargeId) {
      await markPixChargePaidForUser({
        uid: params.uid,
        chargeId: params.chargeId,
        deliveredViaWhatsapp: true,
      }).catch(() => null);
    }
    return { sent: true, messageId: outcome.messageId, body };
  }

  return {
    sent: false,
    reason: outcome.error || 'Erro ao enviar entrega no WhatsApp.',
    body,
  };
}

export function createApiApp(): express.Express {
  const app = express();

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Webhook-Token');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  app.use(express.json({ limit: '15mb' }));

  app.use('/api', async (req, res, next) => {
    if (req.path === '/health') return next();
    if (!hasDatabaseConfig()) {
      return res.status(503).json({
        ok: false,
        error:
          'Banco de dados PostgreSQL não configurado na Vercel. Adicione DATABASE_URL (ou SQL_HOST/SQL_USER/SQL_PASSWORD/SQL_DB_NAME) nas Environment Variables da Vercel, ou defina VITE_API_BASE_URL apontando para seu servidor backend.',
      });
    }
    if (!dbWarmupPromise) {
      dbWarmupPromise = ensureDatabaseReady().catch((err) => {
        dbWarmupPromise = null;
        throw err;
      });
    }
    try {
      await dbWarmupPromise;
      return next();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return res.status(503).json({
        ok: false,
        error: `Falha ao conectar ao banco PostgreSQL: ${message}`,
      });
    }
  });

  function sendRouteError(res: express.Response, err: unknown, fallback: string) {
    if (err instanceof QuotaExceededError) {
      return res.status(403).json({ ok: false, quotaExceeded: true, error: err.message });
    }
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ ok: false, error: err.message });
    }
    if (err instanceof BadRequestError) {
      return res.status(400).json({ ok: false, error: err.message });
    }
    const message = err instanceof Error ? err.message : fallback;
    return res.status(500).json({ ok: false, error: message });
  }

  async function requireApproved(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ) {
    try {
      if (!req.user) {
        return res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      }
      const state = await getUserAccessState(req.user.uid, req.user.email || '');
      if (state.role !== 'admin' && state.accessStatus !== 'approved') {
        return res.status(403).json({
          ok: false,
          accessDenied: true,
          accessStatus: state.accessStatus,
          error:
            'Acesso restrito: conclua seu cadastro e aguarde a aprovação do administrador para acessar o painel.',
        });
      }
      return next();
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao verificar permissão de acesso.');
    }
  }

  async function requireEscalaPlan(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ) {
    try {
      if (!req.user) {
        return res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      }
      const summary = await getUserSummaryByUid(req.user.uid);
      if (!summary || summary.plan !== 'escala') {
        return res.status(403).json({
          ok: false,
          planUpgradeRequired: true,
          requiredPlan: 'escala',
          error: ESCALA_REQUIRED_MESSAGE,
        });
      }
      return next();
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao verificar assinatura do Plano Escala.');
    }
  }

  async function requireAdmin(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ) {
    try {
      if (!req.user) {
        return res.status(401).json({ ok: false, error: 'Autenticação necessária.' });
      }
      const email = (req.user.email || '').trim().toLowerCase();
      if (isAdminEmail(email)) {
        return next();
      }
      const state = await getUserAccessState(req.user.uid, email);
      if (state.role === 'admin' && state.accessStatus === 'approved') {
        return next();
      }
      return res.status(403).json({
        ok: false,
        error: 'Acesso exclusivo de administradores autorizados.',
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao verificar permissão de administrador.');
    }
  }

  function requireLegalProcessExclusive(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ) {
    if (!isLegalProcessExclusiveUser(req.user?.email)) {
      return res.status(403).json({
        ok: false,
        error: 'Este módulo de Consulta Processual (DataJud) é exclusivo de uma conta autorizada.',
      });
    }
    return next();
  }

  function requireSiteStudioExclusive(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ) {
    if (!isSiteStudioExclusiveUser(req.user?.email)) {
      return res.status(403).json({
        ok: false,
        error: 'Este módulo Site com IA é exclusivo da conta autorizada.',
      });
    }
    return next();
  }

  app.get('/api/health', (_req, res) => {
    const connectedBaileysSessions = Array.from(baileysSessions.values()).filter(
      (s) => s.status === 'connected'
    ).length;
    res.json({
      ok: true,
      databaseConfigured: hasDatabaseConfig(),
      serverless: isServerlessRuntime,
      activeBaileysSessions: baileysSessions.size,
      connectedBaileysSessions,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  // Public Registration Endpoint (sends registration request to owner/admin)
  app.post('/api/public/registrations', async (req, res) => {
    try {
      const body = req.body as {
        fullName?: string;
        email?: string;
        whatsapp?: string;
        companyName?: string;
        requestedPlan?: string;
        notes?: string;
      };
      const submitted = await submitAccessRequest({
        fullName: body.fullName || '',
        email: body.email || '',
        whatsapp: body.whatsapp || '',
        companyName: body.companyName || '',
        requestedPlan: body.requestedPlan,
        notes: body.notes,
      });

      let notifiedChannels = submitted.request.notifiedChannels || ['painel_admin'];
      let finalRequest = submitted.request;

      if (!submitted.alreadyApproved) {
        const delivery = await notifyAdminOfNewRegistration({
          request: submitted.request,
          ownerEmail: submitted.ownerEmail,
          adminAlertConfig: submitted.adminAlertConfig,
        });
        notifiedChannels = delivery.channels;
        finalRequest = delivery.request as typeof submitted.request;
      }

      return res.status(submitted.alreadyApproved ? 200 : 201).json({
        ok: true,
        alreadyApproved: submitted.alreadyApproved,
        ownerEmail: submitted.ownerEmail,
        notifiedChannels,
        request: finalRequest,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao enviar solicitação de cadastro.');
    }
  });

  // Authenticated Registration Submission (for Google-signed-in unregistered/rejected users)
  app.post('/api/saas/register', requireAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        fullName?: string;
        whatsapp?: string;
        companyName?: string;
        requestedPlan?: string;
        notes?: string;
      };
      const email = req.user!.email || '';
      if (!email) {
        return res.status(400).json({ ok: false, error: 'Sua conta Google não possui e-mail válido.' });
      }
      const submitted = await submitAccessRequest({
        uid: req.user!.uid,
        fullName:
          body.fullName ||
          (typeof req.user!.name === 'string' ? req.user!.name : '') ||
          email.split('@')[0],
        email,
        whatsapp: body.whatsapp || '',
        companyName: body.companyName || '',
        requestedPlan: body.requestedPlan,
        notes: body.notes,
      });

      let notifiedChannels = submitted.request.notifiedChannels || ['painel_admin'];
      let finalRequest = submitted.request;

      if (!submitted.alreadyApproved) {
        const delivery = await notifyAdminOfNewRegistration({
          request: submitted.request,
          ownerEmail: submitted.ownerEmail,
          adminAlertConfig: submitted.adminAlertConfig,
        });
        notifiedChannels = delivery.channels;
        finalRequest = delivery.request as typeof submitted.request;
      }

      return res.status(submitted.alreadyApproved ? 200 : 201).json({
        ok: true,
        alreadyApproved: submitted.alreadyApproved,
        ownerEmail: submitted.ownerEmail,
        notifiedChannels,
        request: finalRequest,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao registrar seu cadastro.');
    }
  });

  // =========================================================================
  // Admin Endpoints (Owner Approval Queue & Alert Settings)
  // =========================================================================

  app.get('/api/admin/registrations', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const data = await listAccessRequestsForAdmin();
      return res.json({
        ok: true,
        registrations: data.requests,
        googleAccounts: data.googleAccounts,
        ownerEmail: ADMIN_EMAIL,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao carregar cadastros pendentes.');
    }
  });

  app.post(
    '/api/admin/registrations/manual',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const body = req.body as {
          email?: string;
          fullName?: string;
          companyName?: string;
          whatsapp?: string;
          decision?: string;
          plan?: string;
        };
        const decision = body.decision === 'rejected' ? 'rejected' : 'approved';
        const safePlan: SaaSPlanId | undefined =
          body.plan && body.plan in SAAS_PLANS ? (body.plan as SaaSPlanId) : undefined;
        const registration = await approveOrRevokeEmailByAdmin({
          email: body.email || '',
          fullName: body.fullName,
          companyName: body.companyName,
          whatsapp: body.whatsapp,
          decision,
          plan: safePlan,
          adminEmail: req.user!.email || ADMIN_EMAIL,
        });
        return res.status(201).json({ ok: true, registration });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao confirmar acesso manual.');
      }
    }
  );

  app.post(
    '/api/admin/registrations/:id/review',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const { decision, plan } = req.body as {
          decision?: string;
          plan?: string;
        };
        if (decision !== 'approved' && decision !== 'rejected') {
          return res.status(400).json({
            ok: false,
            error: 'Decisão inválida. Utilize approved ou rejected.',
          });
        }
        const safePlan: SaaSPlanId | undefined =
          plan && plan in SAAS_PLANS ? (plan as SaaSPlanId) : undefined;
        const registration = await reviewAccessRequestByAdmin({
          id: req.params.id,
          decision,
          plan: safePlan,
          adminEmail: req.user!.email || ADMIN_EMAIL,
        });
        if (!registration) {
          return res.status(404).json({ ok: false, error: 'Cadastro não encontrado.' });
        }
        return res.json({ ok: true, registration });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao revisar solicitação de acesso.');
      }
    }
  );

  app.patch('/api/admin/settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const { adminAlertPhone, adminAlertInstanceId } = req.body as {
        adminAlertPhone?: string;
        adminAlertInstanceId?: string;
      };
      const profile = await updateAdminAlertSettings(req.user!.uid, {
        adminAlertPhone: adminAlertPhone || '',
        adminAlertInstanceId: adminAlertInstanceId || '',
      });
      return res.json({ ok: true, profile });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao salvar preferências de alerta.');
    }
  });

  app.post(
    '/api/admin/settings/test-whatsapp',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const body = (req.body || {}) as {
          adminAlertPhone?: string;
          adminAlertInstanceId?: string;
        };
        const userRow = await getOrCreateUser(
          req.user!.uid,
          req.user!.email || ADMIN_EMAIL,
          typeof req.user!.name === 'string' ? req.user!.name : undefined
        );

        const alertInstanceId =
          typeof body.adminAlertInstanceId === 'string'
            ? body.adminAlertInstanceId
            : userRow.adminAlertInstanceId || 'auto';
        const alertPhone =
          typeof body.adminAlertPhone === 'string'
            ? body.adminAlertPhone
            : userRow.adminAlertPhone || '__self__';

        const sampleText = [
          '*Teste de Alerta — Outvance Admin*',
          '',
          'Seu WhatsApp está configurado com sucesso para receber novos cadastros em tempo real!',
          '',
          '*Exemplo de como chegará para você:*',
          '*Nome:* João Silva (Exemplo)',
          '*Empresa:* Clínica Sorriso Prime',
          '*E-mail (Google):* joao.exemplo@gmail.com',
          '*WhatsApp:* (11) 99999-9999',
          '*Plano desejado:* Pro (R$ 149/mês)',
          '',
          'Quando alguém se cadastrar na página inicial, os dados reais chegarão aqui na hora.',
        ].join('\n');

        const result = await deliverAdminWhatsAppAlert({
          adminUid: req.user!.uid,
          alertPhone,
          alertInstanceId,
          message: sampleText,
        });

        if (!result.sent) {
          return res.status(409).json({
            ok: false,
            error: result.reason || 'Não foi possível enviar a mensagem de teste.',
          });
        }

        return res.json({
          ok: true,
          targetDisplay: result.targetDisplay,
          instanceName: result.instanceName,
          selfChat: result.selfChat,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao enviar teste no WhatsApp.');
      }
    }
  );

  // =========================================================================
  // SaaS Multi-Tenant PostgreSQL Endpoints (Protected by Firebase Auth JWT)
  // =========================================================================

  app.get('/api/saas/bootstrap', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || 'user@outvance.app';
      const name = typeof req.user!.name === 'string' ? req.user!.name : undefined;
      const data = await getSaaSBootstrapData(uid, email, name);
      return res.json({
        ok: true,
        ...data,
        instances: projectLiveInstancesState(data.instances),
      });
    } catch (err) {
      return sendRouteError(res, err, 'Falha ao carregar workspace SaaS.');
    }
  });

  app.patch('/api/saas/workspace', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { displayName, companyName } = req.body as {
        displayName?: string;
        companyName?: string;
      };
      const profile = await updateUserWorkspace(req.user!.uid, { displayName, companyName });
      return res.json({ ok: true, profile });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar perfil do workspace.');
    }
  });

  app.post('/api/saas/plan', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { plan } = req.body as { plan?: string };
      if (!plan || !(plan in SAAS_PLANS)) {
        return res.status(400).json({ ok: false, error: 'Plano selecionado inválido.' });
      }
      const profile = await updateUserPlan(req.user!.uid, plan as SaaSPlanId);
      return res.json({ ok: true, profile });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar assinatura.');
    }
  });

  app.post('/api/saas/instances', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        name: string;
        engine: string;
        gatewayUrl?: string;
        gatewayApiKey?: string;
        gatewayInstanceName?: string;
        dailyLimit?: number;
      };
      if (!body.name?.trim() || !body.engine) {
        return res.status(400).json({ ok: false, error: 'Nome e motor da instância são obrigatórios.' });
      }
      const instance = await createInstanceForUser(req.user!.uid, {
        name: body.name,
        engine: body.engine,
        gatewayUrl: body.gatewayUrl || '',
        gatewayApiKey: body.gatewayApiKey || '',
        gatewayInstanceName: body.gatewayInstanceName || '',
        dailyLimit: 0,
      });
      return res.status(201).json({ ok: true, instance });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar instância.');
    }
  });

  app.patch('/api/saas/instances/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const instance = await updateInstanceForUser(req.user!.uid, req.params.id, req.body);
      if (!instance) {
        return res.status(404).json({ ok: false, error: 'Instância não encontrada.' });
      }
      return res.json({ ok: true, instance });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar instância.');
    }
  });

  app.delete('/api/saas/instances/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const inst = await getInstanceForUser(req.user!.uid, req.params.id);
      if (!inst) {
        return res.status(404).json({ ok: false, error: 'Instância não encontrada.' });
      }
      if (inst.engine === 'baileys_native') {
        const session = baileysSessions.get(inst.id);
        if (session?.socket) {
          try {
            await session.socket.logout();
          } catch {
            // ignore
          }
          closeSocketSafely(session.socket);
        }
        baileysSessions.delete(inst.id);
        try {
          fs.rmSync(path.join(SESSIONS_ROOT, inst.id), { recursive: true, force: true });
        } catch {
          // ignore
        }
      }
      await deleteInstanceForUser(req.user!.uid, inst.id);
      return res.json({ ok: true });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao excluir instância.');
    }
  });

  app.post('/api/saas/leads', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        name: string;
        phone: string;
        company?: string;
        role?: string;
        notes?: string;
        city?: string;
        niche?: string;
        mapsUrl?: string;
      };
      if (!body.name?.trim() || !body.phone?.trim()) {
        return res.status(400).json({ ok: false, error: 'Nome e telefone são obrigatórios.' });
      }
      const lead = await createLeadForUser(req.user!.uid, body);
      return res.status(201).json({ ok: true, lead });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao adicionar lead.');
    }
  });

  app.post('/api/saas/leads/bulk', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { items, niche } = req.body as {
        niche?: string;
        items?: Array<{
          name: string;
          phone: string;
          company?: string;
          role?: string;
          notes?: string;
          city?: string;
          niche?: string;
          mapsUrl?: string;
        }>;
      };
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ ok: false, error: 'Lista de leads vazia.' });
      }
      const result = await bulkCreateLeadsForUser(req.user!.uid, items, niche);
      return res.status(201).json({ ok: true, ...result });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao importar leads em lote.');
    }
  });

  app.post('/api/saas/leads/bulk-delete', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const body = (req.body || {}) as {
        ids?: string[];
        niche?: string;
        all?: boolean;
      };
      const result = await bulkDeleteLeadsForUser(req.user!.uid, body);
      return res.json({ ok: true, ...result });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao remover leads da base.');
    }
  });

  app.post('/api/saas/leads/normalize-phones', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const result = await normalizeLeadPhonesForUser(req.user!.uid);
      return res.json({ ok: true, ...result });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao padronizar números dos leads.');
    }
  });

  app.patch('/api/saas/leads/:id/phone', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { phone } = (req.body || {}) as { phone?: string };
      const lead = await updateLeadPhoneForUser(req.user!.uid, req.params.id, String(phone || ''));
      if (!lead) {
        return res.status(404).json({ ok: false, error: 'Lead não encontrado.' });
      }
      return res.json({ ok: true, lead });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar telefone do lead.');
    }
  });

  app.patch('/api/saas/leads/:id/stage', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { stage, lastContactIso } = req.body as { stage: string; lastContactIso?: string };
      if (!stage) {
        return res.status(400).json({ ok: false, error: 'Estágio inválido.' });
      }
      const lead = await updateLeadStageForUser(req.user!.uid, req.params.id, stage, lastContactIso);
      if (!lead) {
        return res.status(404).json({ ok: false, error: 'Lead não encontrado.' });
      }
      return res.json({ ok: true, lead });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar lead.');
    }
  });

  app.delete('/api/saas/leads/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      await deleteLeadForUser(req.user!.uid, req.params.id);
      return res.json({ ok: true });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao remover lead.');
    }
  });

  app.post('/api/saas/campaigns', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      if (req.body?.aiAgentEnabled) {
        const summary = await getUserSummaryByUid(req.user!.uid);
        if (!summary || summary.plan !== 'escala') {
          return res.status(403).json({
            ok: false,
            planUpgradeRequired: true,
            requiredPlan: 'escala',
            error: ESCALA_REQUIRED_MESSAGE,
          });
        }
      }
      const campaign = await createCampaignForUser(req.user!.uid, req.body);
      return res.status(201).json({ ok: true, campaign });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar campanha.');
    }
  });

  app.patch('/api/saas/campaigns/:id/progress', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const campaign = await updateCampaignProgressForUser(req.user!.uid, req.params.id, req.body);
      if (!campaign) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      return res.json({ ok: true, campaign });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar campanha.');
    }
  });

  app.patch('/api/saas/campaigns/:id/ai-agent', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { aiAgentEnabled, aiAgentId } = req.body as {
        aiAgentEnabled?: boolean;
        aiAgentId?: string;
      };
      if (Boolean(aiAgentEnabled)) {
        const summary = await getUserSummaryByUid(req.user!.uid);
        if (!summary || summary.plan !== 'escala') {
          return res.status(403).json({
            ok: false,
            planUpgradeRequired: true,
            requiredPlan: 'escala',
            error: ESCALA_REQUIRED_MESSAGE,
          });
        }
      }
      const campaign = await updateCampaignAIAgentForUser(uid, req.params.id, {
        aiAgentEnabled: Boolean(aiAgentEnabled),
        aiAgentId: aiAgentId || '',
      });
      if (!campaign) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }

      if (campaign.aiAgentEnabled && campaign.aiAgentId) {
        const [agentObj, sentContacts] = await Promise.all([
          getAgentByIdForUser(uid, campaign.aiAgentId),
          listSentContactsForCampaignForUser(uid, campaign.id),
        ]);
        if (agentObj) {
          for (const contact of sentContacts) {
            const existingSess = await findLeadSessionByPhone(uid, contact.phone);
            if (
              existingSess &&
              ['opted_out', 'converted', 'human_takeover', 'awaiting_authorization'].includes(
                existingSess.status
              )
            ) {
              continue;
            }
            await upsertLeadSessionForUser(uid, {
              leadId: contact.leadId || 'direct',
              phone: contact.phone,
              leadName: contact.leadName || contact.phone,
              companyName: contact.leadName || contact.phone,
              businessSegment: '',
              campaignId: campaign.id,
              campaignName: campaign.name,
              agentId: agentObj.id,
              agentName: agentObj.name,
              instanceId: contact.instanceId || campaign.instanceId,
              originTemplateId: contact.templateId,
              originTemplateName: contact.templateName,
              originTemplateBody: contact.templateBody,
              status: 'active',
              commercialStatus: 'Agente IA ativado na campanha',
            }).catch(() => {});
          }
        }
      }

      return res.json({ ok: true, campaign });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar agente de IA da campanha.');
    }
  });

  app.delete('/api/saas/campaigns/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      pausedCampaignSignals.add(req.params.id);
      await deleteCampaignForUser(req.user!.uid, req.params.id);
      return res.json({ ok: true });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao excluir campanha.');
    }
  });

  app.patch('/api/saas/campaigns/:id/intervals', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const body = req.body as {
        intervalMode?: 'fixed' | 'variable';
        intervalPreset?: string;
        minDelaySec?: number;
        maxDelaySec?: number;
        batchSize?: number;
        batchPauseSec?: number;
      };
      const existing = await getCampaignByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      const mode = body.intervalMode === 'fixed' ? 'fixed' : 'variable';
      const safeMin = Math.min(3600, Math.max(5, Math.round(Number(body.minDelaySec) || existing.minDelaySec || 30)));
      const safeMax =
        mode === 'fixed'
          ? safeMin
          : Math.min(7200, Math.max(safeMin, Math.round(Number(body.maxDelaySec) || existing.maxDelaySec || safeMin)));

      const campaign = await updateCampaignControlStateForUser(uid, req.params.id, {
        intervalMode: mode,
        intervalPreset: body.intervalPreset || 'custom',
        minDelaySec: safeMin,
        maxDelaySec: safeMax,
        batchSize: body.batchSize ?? existing.batchSize,
        batchPauseSec: body.batchPauseSec ?? existing.batchPauseSec,
      });
      return res.json({ ok: true, campaign });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar intervalos da campanha.');
    }
  });

  app.get('/api/saas/campaigns/:id/queue', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const campaign = await getCampaignByIdForUser(uid, req.params.id);
      if (!campaign) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      const requestedLimit = Math.min(10000, Math.max(50, Number(req.query.limit) || 10000));
      const items = await listCampaignQueueItemsForUser(uid, req.params.id, requestedLimit);
      return res.json({ ok: true, campaign, items });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao consultar fila da campanha.');
    }
  });

  app.post('/api/saas/campaigns/:id/start', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const existing = await getCampaignByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      if (existing.status === 'em_execucao' && activeCampaignWorkers.has(existing.id)) {
        return res.json({ ok: true, campaign: existing });
      }

      const userInstances = await listInstancesForUser(uid);
      if (existing.mode === 'real') {
        const hasConnected =
          existing.instanceId === 'auto_rotate'
            ? userInstances.some((i) => isInstanceConnectedLive(i))
            : userInstances.some((i) => i.id === existing.instanceId && isInstanceConnectedLive(i));
        if (!hasConnected) {
          return res.status(409).json({
            ok: false,
            error: 'Conecte e ative o WhatsApp vinculado antes de iniciar o disparo.',
          });
        }
      }

      if (existing.aiAgentEnabled) {
        const userAgents = await listAgentsForUser(uid);
        const chosen =
          (existing.aiAgentId && userAgents.find((a) => a.id === existing.aiAgentId)) ||
          userAgents.find((a) => a.enabled && !a.pausedManually) ||
          userAgents.find((a) => !a.pausedManually) ||
          userAgents[0] ||
          null;
        if (chosen) {
          if (!chosen.enabled || chosen.pausedManually) {
            await updateAgentForUser(uid, chosen.id, { enabled: true }).catch(() => null);
          }
          if (existing.aiAgentId !== chosen.id) {
            await updateCampaignAIAgentForUser(uid, existing.id, {
              aiAgentEnabled: true,
              aiAgentId: chosen.id,
            }).catch(() => null);
          }
        }
      }

      const queuedCampaign = await buildOrRefreshCampaignQueueForUser(uid, existing.id);
      if (!queuedCampaign || (queuedCampaign.pendingCount || 0) === 0) {
        return res.status(400).json({
          ok: false,
          error:
            'Nenhum contato pendente elegível na fila (verifique o estágio selecionado, duplicados ou descadastramentos).',
        });
      }

      const started = await updateCampaignControlStateForUser(uid, existing.id, {
        status: 'em_execucao',
        pauseReason: '',
        accountHealthStatus: 'healthy',
        consecutiveFailures: 0,
        startedAt: existing.startedAt ? new Date(existing.startedAt) : new Date(),
        pausedAt: null,
        completedAt: null,
      });

      setImmediate(() => {
        runControlledCampaignWorker(uid, existing.id).catch(() => {});
      });

      return res.json({ ok: true, campaign: started || queuedCampaign });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao iniciar fila da campanha.');
    }
  });

  app.post('/api/saas/campaigns/:id/pause', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const existing = await getCampaignByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      pausedCampaignSignals.add(existing.id);
      const updated = await updateCampaignControlStateForUser(uid, existing.id, {
        status: 'pausada',
        pauseReason: existing.aiAgentEnabled
          ? 'Disparo pausado manualmente. O Agente IA segue respondendo os contatos já abordados.'
          : 'Disparo pausado manualmente pelo operador.',
        pausedAt: new Date(),
      });
      const synced = (await recalculateCampaignCountersFromQueue(existing.id)) || updated;
      return res.json({ ok: true, campaign: synced });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao pausar campanha.');
    }
  });

  app.post('/api/saas/campaigns/:id/resume', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const existing = await getCampaignByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      if (existing.status === 'cancelada' || existing.status === 'concluida') {
        return res.status(400).json({
          ok: false,
          error: 'Campanhas canceladas ou concluídas não podem ser retomadas.',
        });
      }

      if (existing.mode === 'real') {
        const userInstances = await listInstancesForUser(uid);
        const hasConnected =
          existing.instanceId === 'auto_rotate'
            ? userInstances.some((i) => isInstanceConnectedLive(i))
            : userInstances.some((i) => i.id === existing.instanceId && isInstanceConnectedLive(i));
        if (!hasConnected) {
          return res.status(409).json({
            ok: false,
            error: 'Conecte seu WhatsApp por QR Code antes de retomar a campanha.',
          });
        }
      }

      const queuedCampaign = await buildOrRefreshCampaignQueueForUser(uid, existing.id);
      if (!queuedCampaign || (queuedCampaign.pendingCount || 0) === 0) {
        const existingQueue = await listCampaignQueueItemsForUser(uid, existing.id, 1);
        if (existingQueue.length === 0) {
          return res.status(400).json({
            ok: false,
            error:
              'Nenhum contato elegível encontrado na fila (verifique o estágio e nicho selecionados ou importe novos contatos).',
          });
        }
        const completed = await updateCampaignControlStateForUser(uid, existing.id, {
          status: 'concluida',
          pauseReason: '',
          pendingCount: 0,
          completedAt: new Date(),
        });
        return res.json({ ok: true, campaign: completed });
      }

      const resumed = await updateCampaignControlStateForUser(uid, existing.id, {
        status: 'em_execucao',
        pauseReason: '',
        accountHealthStatus: 'healthy',
        consecutiveFailures: 0,
        pausedAt: null,
      });

      setImmediate(() => {
        runControlledCampaignWorker(uid, existing.id).catch(() => {});
      });

      return res.json({ ok: true, campaign: resumed || queuedCampaign });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao retomar campanha.');
    }
  });

  app.post('/api/saas/campaigns/:id/retry-failed', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const existing = await getCampaignByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      if (existing.status === 'em_execucao') {
        return res.status(400).json({ ok: false, error: 'A campanha já está em execução.' });
      }
      if (existing.mode === 'real') {
        const userInstances = await listInstancesForUser(uid);
        const hasConnected =
          existing.instanceId === 'auto_rotate'
            ? userInstances.some((i) => isInstanceConnectedLive(i))
            : userInstances.some((i) => i.id === existing.instanceId && isInstanceConnectedLive(i));
        if (!hasConnected) {
          return res.status(409).json({
            ok: false,
            error: 'Conecte o WhatsApp vinculado antes de reenviar as mensagens com falha.',
          });
        }
      }

      const { requeuedCount, campaign: refreshed } = await retryFailedQueueItemsForCampaign(
        uid,
        existing.id
      );
      if (requeuedCount === 0) {
        return res.status(400).json({
          ok: false,
          error: 'Não há mensagens com falha ou rejeição pendentes para reenvio nesta campanha.',
        });
      }

      const restarted = await updateCampaignControlStateForUser(uid, existing.id, {
        status: 'em_execucao',
        pauseReason: '',
        accountHealthStatus: 'healthy',
        consecutiveFailures: 0,
        pausedAt: null,
        completedAt: null,
      });

      setImmediate(() => {
        runControlledCampaignWorker(uid, existing.id).catch(() => {});
      });

      return res.json({
        ok: true,
        requeuedCount,
        campaign: restarted || refreshed,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao reenviar contatos com falha.');
    }
  });

  app.post('/api/saas/campaigns/:id/cancel', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const existing = await getCampaignByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
      }
      pausedCampaignSignals.add(existing.id);
      const cancelled = await cancelPendingQueueItemsForCampaign(
        uid,
        existing.id,
        'Campanha cancelada manualmente pelo operador.'
      );
      return res.json({ ok: true, campaign: cancelled });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao cancelar campanha.');
    }
  });

  app.post('/api/saas/messages', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        instanceId: string;
        leadId: string;
        campaignId: string;
        templateId?: string;
        templateName?: string;
        templateCategory?: string;
        leadName: string;
        phone: string;
        direction: string;
        body: string;
        status: string;
        errorMessage?: string;
        externalId?: string;
        incrementSentCounter?: boolean;
      };
      const message = await createMessageLogForUser(req.user!.uid, body);
      let updatedInstance = null;
      if (body.incrementSentCounter && body.instanceId) {
        updatedInstance = await incrementInstanceSentToday(req.user!.uid, body.instanceId);
      }
      return res.status(201).json({ ok: true, message, updatedInstance });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao salvar mensagem.');
    }
  });

  // =========================================================================
  // NEXORA Message Templates Library, Analytics & AI Suggestions
  // =========================================================================

  app.get('/api/saas/templates/analytics', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const q = req.query as Record<string, string | undefined>;
      const analytics = await getTemplateAnalyticsForUser(req.user!.uid, {
        dateFrom: q.dateFrom || undefined,
        dateTo: q.dateTo || undefined,
        campaignId: q.campaignId || undefined,
        category: q.category || undefined,
        templateId: q.templateId || undefined,
        agentId: q.agentId || undefined,
        segment: q.segment || undefined,
      });
      return res.json({ ok: true, analytics });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao calcular métricas dos modelos.');
    }
  });

  app.get('/api/saas/templates', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const [rows, analytics] = await Promise.all([
        listMessageTemplatesForUser(uid),
        getTemplateAnalyticsForUser(uid),
      ]);
      const perfMap = new Map(analytics.byTemplate.map((p) => [p.templateId, p]));
      const templates = rows.map((tpl) => {
        const perf = perfMap.get(tpl.id);
        return {
          ...tpl,
          replyRate: perf?.replyRate ?? 0,
          interestRate: perf?.interestRate ?? 0,
          conversionRate: perf?.conversionRate ?? 0,
          sentCount: perf?.sent ?? 0,
          deliveredCount: perf?.delivered ?? 0,
          failedCount: perf?.failed ?? 0,
          repliesCount: perf?.replies ?? 0,
          interestedCount: perf?.interested ?? 0,
          proposalsCount: perf?.proposals ?? 0,
          salesCount: perf?.sales ?? 0,
          errorRate: perf?.errorRate ?? 0,
        };
      });
      return res.json({ ok: true, templates, analytics });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao carregar biblioteca de modelos.');
    }
  });

  app.post('/api/saas/templates', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        name: string;
        category: string;
        body: string;
        commercialGoal?: string;
        isFavorite?: boolean;
      };
      const template = await createMessageTemplateForUser(req.user!.uid, body);
      return res.status(201).json({ ok: true, template });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar modelo de mensagem.');
    }
  });

  app.patch('/api/saas/templates/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const updated = await updateMessageTemplateForUser(req.user!.uid, req.params.id, req.body);
      if (!updated) {
        return res.status(404).json({ ok: false, error: 'Modelo não encontrado.' });
      }
      return res.json({ ok: true, template: updated });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar modelo.');
    }
  });

  app.post('/api/saas/templates/:id/duplicate', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const duplicated = await duplicateMessageTemplateForUser(req.user!.uid, req.params.id);
      if (!duplicated) {
        return res.status(404).json({ ok: false, error: 'Modelo não encontrado.' });
      }
      return res.status(201).json({ ok: true, template: duplicated });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao duplicar modelo.');
    }
  });

  app.post('/api/saas/templates/:id/approve', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const approved = await approvePendingTemplateForUser(req.user!.uid, req.params.id);
      if (!approved) {
        return res.status(404).json({ ok: false, error: 'Modelo pendente não encontrado.' });
      }
      return res.json({ ok: true, template: approved });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao aprovar sugestão da IA.');
    }
  });

  app.delete('/api/saas/templates/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      await deleteMessageTemplateForUser(req.user!.uid, req.params.id);
      return res.json({ ok: true });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao excluir modelo.');
    }
  });

  app.post('/api/saas/templates/ai-suggest', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        ok: false,
        error: 'Chave GEMINI_API_KEY não configurada no servidor para gerar sugestões.',
      });
    }

    try {
      const uid = req.user!.uid;
      const body = (req.body || {}) as { focusCategory?: string; objective?: string };
      const [analytics, templates] = await Promise.all([
        getTemplateAnalyticsForUser(uid),
        listMessageTemplatesForUser(uid),
      ]);

      const activeTemplates = templates.filter((t) => t.status === 'active');
      const topList =
        analytics.rankings.bestBySales.length > 0
          ? analytics.rankings.bestBySales
          : analytics.rankings.bestByReplies.slice(0, 3);

      const topContext = topList
        .map((r) => {
          const tpl = activeTemplates.find((t) => t.id === r.templateId);
          return `- "${r.templateName}" (${r.category}): ${r.sent} envios, ${r.replies} respostas (${r.replyRate}%), ${r.sales} vendas (${r.conversionRate}%). Texto: "${tpl?.body || ''}"`;
        })
        .join('\n');

      const lowContext = analytics.rankings.lowPerforming
        .slice(0, 3)
        .map((r) => `- "${r.templateName}" (${r.category}): ${r.sent} envios, ${r.replyRate}% resposta.`)
        .join('\n');

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const prompt = `Analise os dados reais das campanhas de WhatsApp da operação e gere exatamente 2 variações novas e naturais de modelos de mensagem comercial para aguardar aprovação do administrador.

CATEGORIA FOCO: ${body.focusCategory || 'Abordagem inicial'}
OBJETIVO SOLICITADO: ${body.objective || 'Aumentar taxa de resposta natural e avanço para conversão ou agendamento'}

MODELOS COM MELHOR DESEMPENHO REAL ATÉ AGORA:
${topContext || '(Ainda sem envios registrados na base — utilize melhores práticas consultivas B2B sem tom robótico)'}

MODELOS COM RETORNO BAIXO:
${lowContext || '(Nenhum com retorno baixo destacado)'}

VARIÁVEIS PERMITIDAS (USE APENAS ESTAS QUANDO FIZER SENTIDO):
{{saudacao}}, {{nome_contato}}, {{nome_empresa}}, {{segmento}}, {{cidade}}, {{servico}}, {{nome_vendedor}}

REGRAS OBRIGATÓRIAS:
- Mensagens curtas, humanas e consultivas no WhatsApp (1 a 3 frases).
- Nunca prometa resultados garantidos nem invente promoções falsas.
- Em "aiRationale", explique em 1 frase objetiva o padrão que a variação busca otimizar.`;

      const aiRes = await generateGeminiContentResilient(ai, {
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Você é um especialista sênior em copywriting consultivo para prospecção B2B no WhatsApp. Retorne apenas JSON válido.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    commercialGoal: { type: Type.STRING },
                    body: { type: Type.STRING },
                    aiRationale: { type: Type.STRING },
                  },
                  required: ['name', 'category', 'commercialGoal', 'body', 'aiRationale'],
                },
              },
            },
            required: ['suggestions'],
          },
        },
      });

      const parsed = JSON.parse((aiRes.text || '{}').trim()) as {
        suggestions?: Array<{
          name: string;
          category: string;
          commercialGoal: string;
          body: string;
          aiRationale: string;
        }>;
      };

      const createdPending = [];
      for (const s of (parsed.suggestions || []).slice(0, 3)) {
        if (!s.name || !s.body) continue;
        const tpl = await createMessageTemplateForUser(uid, {
          name: s.name,
          category: body.focusCategory || s.category || 'Abordagem inicial',
          body: s.body,
          commercialGoal: s.commercialGoal,
          status: 'pending_approval',
          aiGenerated: true,
          aiRationale: s.aiRationale,
        });
        createdPending.push(tpl);
      }

      return res.status(201).json({ ok: true, pendingTemplates: createdPending });
    } catch (err) {
      const meta = extractGeminiErrorMeta(err);
      return res.status(meta.isQuotaExceeded ? 429 : 502).json({
        ok: false,
        error: formatGeminiErrorForUser(err),
      });
    }
  });

  app.post('/api/saas/automations', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const rule = await createAutomationForUser(req.user!.uid, req.body);
      return res.status(201).json({ ok: true, rule });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar regra de automatização.');
    }
  });

  app.put('/api/saas/automations/:id', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const rule = await updateAutomationForUser(req.user!.uid, req.params.id, req.body);
      if (!rule) {
        return res.status(404).json({ ok: false, error: 'Regra não encontrada.' });
      }
      return res.json({ ok: true, rule });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar regra.');
    }
  });

  app.patch('/api/saas/automations/:id/toggle', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const { enabled } = req.body as { enabled: boolean };
      const rule = await toggleAutomationForUser(req.user!.uid, req.params.id, Boolean(enabled));
      if (!rule) {
        return res.status(404).json({ ok: false, error: 'Regra não encontrada.' });
      }
      return res.json({ ok: true, rule });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao alternar regra.');
    }
  });

  app.delete('/api/saas/automations/:id', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      await deleteAutomationForUser(req.user!.uid, req.params.id);
      return res.json({ ok: true });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao excluir regra.');
    }
  });

  app.post('/api/saas/automation-logs', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const result = await recordAutomationExecutionForUser(req.user!.uid, req.body);
      return res.status(201).json({ ok: true, ...result });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao registrar log de automação.');
    }
  });

  // =========================================================================
  // AI Agents, Isolated Lead Sessions, Human Control & Metrics Endpoints
  // =========================================================================

  app.get('/api/saas/ai/workspace', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const data = await getAiWorkspaceSyncData(uid);
      return res.json({
        ok: true,
        ...data,
        instances: projectLiveInstancesState(data.instances),
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao sincronizar sessões do agente IA.');
    }
  });

  app.post('/api/saas/ai/agents', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        name: string;
        companyName?: string;
        specialty: string;
        agentCategory?: string;
        businessNiche?: string;
        targetAudience?: string;
        pricingCatalog: string;
        knowledgeBase?: string;
        objectionPlaybook?: string;
        closingGoal?: string;
        forbiddenTopics?: string;
        pricePolicyMode?: string;
        systemGuidelines?: string;
        responseLength?: string;
        maxReplyChars?: number;
        maxSentences?: number;
        maxQuestionsPerReply?: number;
        toneOfVoice?: string;
        useEmojis?: boolean;
        responseDelayMinSec?: number;
        responseDelayMaxSec?: number;
        debounceSeconds?: number;
        simulateTyping?: boolean;
        autoReplyMode?: string;
        businessHoursStart?: number;
        businessHoursEnd?: number;
        enabled?: boolean;
      };
      if (!body.name?.trim() || !body.pricingCatalog?.trim()) {
        return res.status(400).json({ ok: false, error: 'Nome e catálogo/treinamento são obrigatórios.' });
      }
      const agent = await createAgentForUser(req.user!.uid, body);
      return res.status(201).json({ ok: true, agent });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar agente de IA.');
    }
  });

  app.patch('/api/saas/ai/agents/:id', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const agent = await updateAgentForUser(req.user!.uid, req.params.id, req.body);
      if (!agent) {
        return res.status(404).json({ ok: false, error: 'Agente não encontrado.' });
      }
      return res.json({ ok: true, agent });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar agente de IA.');
    }
  });

  async function syncSessionMemoryAfterHumanTakeover(uid: string, session: NonNullable<Awaited<ReturnType<typeof getLeadSessionByIdForUser>>>) {
    try {
      const history = await getConversationHistoryForPhone(uid, session.phone, 24);
      if (history.length === 0) return {};
      const lastHumanMsg = [...history].reverse().find((m) => m.direction === 'outbound' && !m.aiAgentId);
      const apiKey = (process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        return {
          identifiedNeeds: lastHumanMsg
            ? `${session.identifiedNeeds ? session.identifiedNeeds + ' | ' : ''}Última condução humana registrada.`
            : session.identifiedNeeds,
        };
      }
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const transcript = history
        .map((m) =>
          `${m.direction === 'inbound' ? 'CLIENTE' : m.aiAgentId ? 'AGENTE_IA' : 'HUMANO'}: ${m.body}`
        )
        .join('\n');
      const resSync = await generateGeminiContentResilient(ai, {
        contents: `Atualize a memória comercial deste lead após atendimento humano (sem enviar mensagem):\n\n${transcript}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              identifiedNeeds: { type: Type.STRING },
              presentedOffer: { type: Type.STRING },
              commercialState: { type: Type.STRING },
            },
            required: ['identifiedNeeds', 'presentedOffer', 'commercialState'],
          },
        },
      });
      const parsedSync = JSON.parse((resSync.text || '{}').trim()) as {
        identifiedNeeds?: string;
        presentedOffer?: string;
        commercialState?: string;
      };
      const validStates = [
        'primeiro_contato',
        'conversa_iniciada',
        'necessidade_identificada',
        'interesse_demonstrado',
        'servico_apresentado',
        'preco_apresentado',
        'negociacao_em_andamento',
        'aguardando_aprovacao',
        'pronto_para_fechar',
        'venda_concluida',
        'sem_interesse',
        'atendimento_humano',
      ];
      return {
        identifiedNeeds: parsedSync.identifiedNeeds || session.identifiedNeeds,
        presentedOffer: parsedSync.presentedOffer || session.presentedOffer,
        commercialState: validStates.includes(parsedSync.commercialState || '')
          ? parsedSync.commercialState!
          : session.commercialState || 'conversa_iniciada',
      };
    } catch {
      return {};
    }
  }

  app.patch('/api/saas/ai/sessions/:id/control', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const actorName = req.user!.email || 'Responsável';
      const { action } = req.body as {
        action: 'pause' | 'resume' | 'takeover' | 'transfer' | 'close' | 'mark_sale' | 'dismiss_alert';
      };
      const existing = await getLeadSessionByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Sessão não encontrada.' });
      }

      let patch: Partial<{
        status: string;
        salesStage: string;
        commercialState: string;
        identifiedNeeds: string;
        presentedOffer: string;
        commercialStatus: string;
        saleCompleted: boolean;
        handoffAlertActive: boolean;
        handoffAlertReason: string;
        handoffAlertAt: Date | null;
        handoffAcknowledgedAt: Date | null;
        activeAuthorization: string;
      }> = {};

      switch (action) {
        case 'pause':
          patch = { status: 'paused', commercialStatus: 'Agente pausado manualmente' };
          break;
        case 'resume': {
          const syncedMemory = await syncSessionMemoryAfterHumanTakeover(uid, existing);
          patch = {
            status: 'active',
            commercialStatus: 'Agente ativo (memória sincronizada)',
            commercialState:
              syncedMemory.commercialState ||
              (existing.commercialState === 'atendimento_humano' ||
              existing.commercialState === 'aguardando_aprovacao'
                ? 'negociacao_em_andamento'
                : existing.commercialState || 'conversa_iniciada'),
            ...(syncedMemory.identifiedNeeds ? { identifiedNeeds: syncedMemory.identifiedNeeds } : {}),
            ...(syncedMemory.presentedOffer ? { presentedOffer: syncedMemory.presentedOffer } : {}),
            handoffAlertActive: false,
            handoffAcknowledgedAt: new Date(),
          };
          break;
        }
        case 'takeover':
          patch = {
            status: 'human_takeover',
            commercialState: 'atendimento_humano',
            commercialStatus: 'Atendimento humano assumido',
            handoffAlertActive: false,
            handoffAcknowledgedAt: new Date(),
          };
          break;
        case 'transfer':
          patch = {
            status: 'transferred',
            commercialState: 'atendimento_humano',
            commercialStatus: 'Transferido para o responsável',
            handoffAlertActive: true,
            handoffAlertReason:
              existing.handoffAlertReason || 'Conversa encaminhada manualmente para o responsável.',
            handoffAlertAt: existing.handoffAlertAt || new Date(),
          };
          break;
        case 'close':
          patch = {
            status: 'closed',
            commercialStatus: 'Automação encerrada',
            handoffAlertActive: false,
            handoffAcknowledgedAt: new Date(),
          };
          break;
        case 'mark_sale':
          patch = {
            status: 'converted',
            salesStage: 'venda_concluida',
            commercialState: 'venda_concluida',
            saleCompleted: true,
            commercialStatus: 'Venda concluída',
            handoffAlertActive: false,
            handoffAcknowledgedAt: new Date(),
          };
          break;
        case 'dismiss_alert':
          patch = {
            handoffAlertActive: false,
            handoffAcknowledgedAt: new Date(),
          };
          break;
        default:
          return res.status(400).json({ ok: false, error: 'Ação de controle inválida.' });
      }

      const session = await updateLeadSessionControlForUser(uid, req.params.id, patch);

      const logMeta: Record<string, { eventType: string; title: string; description: string }> = {
        pause: {
          eventType: 'agent_paused',
          title: 'Agente pausado manualmente',
          description: `Agente pausado individualmente para ${existing.leadName || existing.phone}.`,
        },
        resume: {
          eventType: 'agent_resumed',
          title: 'Agente reativado com leitura de histórico',
          description: `Agente reativado para ${existing.leadName || existing.phone} após sincronização do histórico completo.`,
        },
        takeover: {
          eventType: 'human_takeover',
          title: 'Conversa assumida por humano',
          description: `Agente pausado individualmente; atendimento humano assumiu ${existing.leadName || existing.phone}.`,
        },
        mark_sale: {
          eventType: 'negotiation_outcome',
          title: 'Venda concluída confirmada',
          description: `Negociação com ${existing.leadName || existing.phone} marcada como venda concluída.`,
        },
      };
      if (logMeta[action]) {
        await createLeadDecisionLogForUser(uid, {
          leadId: existing.leadId,
          sessionId: existing.id,
          phone: existing.phone,
          eventType: logMeta[action].eventType,
          title: logMeta[action].title,
          description: logMeta[action].description,
          actorUid: uid,
          actorName,
        }).catch(() => {});
      }

      return res.json({ ok: true, session });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao aplicar controle humano na sessão.');
    }
  });

  app.patch('/api/saas/ai/sessions/:id/agent', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body || {}) as { agentId?: unknown };
      const requestedAgentId = typeof body.agentId === 'string' ? body.agentId.trim() : '';
      if (!requestedAgentId) {
        return res.status(400).json({ ok: false, error: 'Selecione um agente válido para a conversa.' });
      }

      const existing = await getLeadSessionByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Sessão não encontrada.' });
      }

      let agent = await getAgentByIdForUser(uid, requestedAgentId);
      if (!agent) {
        return res.status(404).json({ ok: false, error: 'Agente de IA não encontrado.' });
      }
      if (!agent.enabled) {
        const updatedAgent = await updateAgentForUser(uid, agent.id, { enabled: true });
        if (updatedAgent) agent = updatedAgent;
      }

      const session = await updateLeadSessionAgentForUser(uid, existing.id, agent.id, agent.name);
      await createLeadDecisionLogForUser(uid, {
        leadId: existing.leadId,
        sessionId: existing.id,
        phone: existing.phone,
        eventType: 'agent_resumed',
        title: `Agente da conversa alterado para "${agent.name}"`,
        description: `Operador selecionou o agente "${agent.name}" no Inbox para atender ${existing.leadName || existing.phone}.`,
        actorUid: uid,
        actorName: req.user!.email || 'Operador',
      }).catch(() => {});

      return res.json({ ok: true, session, agent });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao alterar agente da conversa.');
    }
  });

  app.post('/api/saas/ai/sessions/by-phone/takeover', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { phone, createIfMissing = false, leadId = '', leadName = '', instanceId = '' } =
        (req.body || {}) as {
          phone?: string;
          createIfMissing?: boolean;
          leadId?: string;
          leadName?: string;
          instanceId?: string;
        };
      const cleanPhone = sanitizePhoneDigits(phone || '');
      if (!cleanPhone) return res.json({ ok: true, session: null });

      const existing = await findLeadSessionByPhone(uid, cleanPhone);
      if (!existing) {
        if (!createIfMissing) {
          return res.json({ ok: true, session: null });
        }
        const [matchedLead, originCampaign, originOutbound] = await Promise.all([
          findLeadByPhoneForUser(uid, cleanPhone),
          findOriginCampaignForPhone(uid, cleanPhone, leadId),
          findOriginOutboundMessageForPhone(uid, cleanPhone, leadId),
        ]);
        const created = await upsertLeadSessionForUser(uid, {
          leadId: matchedLead?.id || (leadId && leadId !== 'direct' ? leadId : 'direct_inbox'),
          phone: cleanPhone,
          leadName: matchedLead?.name || leadName || cleanPhone,
          companyName: matchedLead?.company || leadName || cleanPhone,
          businessSegment: matchedLead?.role || '',
          campaignId: originCampaign?.id || '',
          campaignName: originCampaign?.name || 'Atendimento Manual (Inbox)',
          agentId: originCampaign?.aiAgentId || '',
          agentName: 'Atendimento Humano',
          instanceId: instanceId || originOutbound?.instanceId || '',
          originTemplateId: originOutbound?.templateId || '',
          originTemplateName: originOutbound?.templateName || '',
          originTemplateBody: originOutbound?.body || '',
          status: 'human_takeover',
          commercialState: 'atendimento_humano',
          commercialStatus: 'Atendimento humano assumido pelo Inbox',
          handoffAlertActive: false,
          handoffAcknowledgedAt: new Date(),
        });
        if (created) {
          await createLeadDecisionLogForUser(uid, {
            leadId: created.leadId,
            sessionId: created.id,
            phone: created.phone,
            eventType: 'human_takeover',
            title: 'Conversa assumida manualmente via Inbox',
            description: `Responsável assumiu manualmente a conversa com ${created.leadName || created.phone}.`,
            actorUid: uid,
            actorName: req.user!.email || 'Responsável',
          }).catch(() => {});
        }
        return res.json({ ok: true, session: created });
      }

      if (
        !createIfMissing &&
        existing.status !== 'active' &&
        existing.status !== 'awaiting_authorization' &&
        existing.status !== 'transferred' &&
        !existing.handoffAlertActive
      ) {
        return res.json({ ok: true, session: existing });
      }
      const updated = await updateLeadSessionControlForUser(uid, existing.id, {
        status: 'human_takeover',
        commercialState: 'atendimento_humano',
        commercialStatus: 'Atendimento humano assumido pelo Inbox',
        handoffAlertActive: false,
        handoffAcknowledgedAt: new Date(),
      });
      await createLeadDecisionLogForUser(uid, {
        leadId: existing.leadId,
        sessionId: existing.id,
        phone: existing.phone,
        eventType: 'human_takeover',
        title: 'Atendimento humano assumido via Inbox',
        description: `Responsável assumiu manualmente a conversa com ${existing.leadName || existing.phone}.`,
        actorUid: uid,
        actorName: req.user!.email || 'Responsável',
      }).catch(() => {});
      return res.json({ ok: true, session: updated });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao pausar IA para atendimento humano.');
    }
  });

  app.post('/api/saas/ai/sessions/bulk-control', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const { action } = req.body as { action?: 'pause_all' | 'resume_all' };
      if (action === 'pause_all') {
        const updated = await bulkUpdateLeadSessionsStatusForUser(
          req.user!.uid,
          ['active'],
          'paused',
          'Todas as IAs pausadas manualmente'
        );
        return res.json({ ok: true, updatedCount: updated.length });
      }
      if (action === 'resume_all') {
        const updated = await bulkUpdateLeadSessionsStatusForUser(
          req.user!.uid,
          ['paused', 'human_takeover'],
          'active',
          'IAs reativadas manualmente'
        );
        return res.json({ ok: true, updatedCount: updated.length });
      }
      return res.status(400).json({ ok: false, error: 'Ação em lote inválida.' });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao atualizar sessões em lote.');
    }
  });

  app.post('/api/saas/ai/sessions/activate-responded', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { agentId: requestedAgentId, replyPendingNow = true } = (req.body || {}) as {
        agentId?: string;
        replyPendingNow?: boolean;
      };

      const allAgents = await listAgentsForUser(uid);
      const agent =
        (requestedAgentId && allAgents.find((a) => a.id === requestedAgentId)) ||
        allAgents.find((a) => a.enabled) ||
        allAgents[0] ||
        null;

      if (!agent) {
        return res.status(400).json({
          ok: false,
          error: 'Nenhum agente de IA cadastrado. Cadastre ou ative um agente primeiro.',
        });
      }
      if (!agent.enabled) {
        await updateAgentForUser(uid, agent.id, { enabled: true });
      }

      const [candidates, userInstances] = await Promise.all([
        listRespondedContactsForUser(uid),
        listInstancesForUser(uid),
      ]);

      if (candidates.length === 0) {
        return res.json({
          ok: true,
          activatedCount: 0,
          repliedCount: 0,
          pendingErrorCount: 0,
          message: 'Nenhum contato que tenha respondido foi encontrado ainda.',
        });
      }

      const findDispatchableInstance = (preferredId?: string) => {
        const isConnected = (instId: string) =>
          baileysSessions.get(instId)?.status === 'connected';
        if (preferredId) {
          const pref = userInstances.find((i) => i.id === preferredId);
          if (pref && (pref.engine !== 'baileys_native' || isConnected(pref.id))) {
            return pref;
          }
        }
        return (
          userInstances.find((i) => i.engine === 'baileys_native' && isConnected(i.id)) ||
          userInstances.find((i) => i.engine !== 'baileys_native' && Boolean(i.gatewayUrl)) ||
          userInstances[0] ||
          null
        );
      };

      let activatedCount = 0;
      let repliedCount = 0;
      let pendingErrorCount = 0;
      const errors: string[] = [];

      for (const c of candidates) {
        // Never reactivate opted_out or converted leads automatically
        if (['opted_out', 'converted'].includes(c.existingSessionStatus)) {
          continue;
        }

        const session = await upsertLeadSessionForUser(uid, {
          leadId: c.leadId,
          phone: c.phone,
          leadName: c.leadName,
          companyName: c.companyName,
          businessSegment: c.businessSegment,
          campaignId: c.campaignId,
          campaignName: c.campaignName,
          agentId: agent.id,
          agentName: agent.name,
          instanceId: c.instanceId || userInstances[0]?.id || '',
          status: 'active',
          commercialStatus: c.needsReplyNow
            ? 'Ativado p/ responder agora'
            : 'Agente ativo aguardando resposta',
        });
        if (session) activatedCount += 1;

        if (replyPendingNow && c.needsReplyNow) {
          const inst = findDispatchableInstance(c.instanceId);
          if (!inst) {
            pendingErrorCount += 1;
            errors.push(`${c.leadName}: Nenhuma instância WhatsApp cadastrada.`);
            continue;
          }
          if (repliedCount > 0) {
            await new Promise((r) => setTimeout(r, 900));
          }
          const originOutbound = await findOriginOutboundMessageForPhone(uid, c.phone, c.leadId);
          const result = await runAISalesReplyForSession({
            ownerUid: uid,
            inst,
            cleanPhone: c.phone,
            leadId: c.leadId,
            leadName: c.leadName,
            companyName: c.companyName,
            businessSegment: c.businessSegment,
            campaignId: c.campaignId,
            campaignName: c.campaignName,
            agentId: agent.id,
            originTemplateId: originOutbound?.templateId || '',
            originTemplateName: originOutbound?.templateName || '',
            originTemplateBody: originOutbound?.body || '',
          });
          if (result.ok) {
            repliedCount += 1;
          } else if (result.error) {
            pendingErrorCount += 1;
            errors.push(`${c.leadName}: ${result.error}`);
            if (/cota|quota|chave da api gemini/i.test(result.error)) {
              break;
            }
          }
        }
      }

      const summaryParts = [
        `Agente "${agent.name}" ativado para ${activatedCount} contato(s) que responderam (mesmo sem disparo rodando).`,
      ];
      if (repliedCount > 0) {
        summaryParts.push(`${repliedCount} resposta(s) enviada(s) agora no WhatsApp.`);
      }
      if (pendingErrorCount > 0) {
        summaryParts.push(
          `${pendingErrorCount} pendência(s) não enviada(s) (${errors[0] || 'verifique se o WhatsApp está conectado por QR Code'}).`
        );
      }

      return res.json({
        ok: true,
        activatedCount,
        repliedCount,
        pendingErrorCount,
        errors: errors.slice(0, 5),
        message: summaryParts.join(' '),
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao ativar agente para contatos que responderam.');
    }
  });

  app.post('/api/saas/ai/sessions/:id/reply-now', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const existing = await getLeadSessionByIdForUser(uid, req.params.id);
      if (!existing) {
        return res.status(404).json({ ok: false, error: 'Sessão não encontrada.' });
      }
      if (existing.status === 'opted_out') {
        return res.status(400).json({ ok: false, error: 'Contato solicitou descadastramento (LGPD).' });
      }

      const userInstances = await listInstancesForUser(uid);
      const isConnected = (instId: string) => baileysSessions.get(instId)?.status === 'connected';
      const inst =
        (existing.instanceId &&
          userInstances.find(
            (i) => i.id === existing.instanceId && (i.engine !== 'baileys_native' || isConnected(i.id))
          )) ||
        userInstances.find((i) => i.engine === 'baileys_native' && isConnected(i.id)) ||
        userInstances.find((i) => i.engine !== 'baileys_native' && Boolean(i.gatewayUrl)) ||
        userInstances[0] ||
        null;

      if (!inst) {
        return res.status(409).json({
          ok: false,
          error: 'Conecte seu WhatsApp por QR Code antes de enviar a resposta.',
        });
      }

      await updateLeadSessionControlForUser(uid, existing.id, {
        status: 'active',
        commercialStatus: 'IA respondendo',
        handoffAlertActive: false,
      });

      const originOutbound = await findOriginOutboundMessageForPhone(
        uid,
        existing.phone,
        existing.leadId
      );

      const result = await runAISalesReplyForSession({
        ownerUid: uid,
        inst,
        cleanPhone: sanitizePhoneDigits(existing.phone),
        leadId: existing.leadId,
        leadName: existing.leadName,
        companyName: existing.companyName,
        businessSegment: existing.businessSegment,
        campaignId: existing.campaignId,
        campaignName: existing.campaignName,
        agentId: existing.agentId,
        originTemplateId: originOutbound?.templateId || existing.originTemplateId || '',
        originTemplateName: originOutbound?.templateName || existing.originTemplateName || '',
        originTemplateBody: originOutbound?.body || existing.originTemplateBody || '',
      });

      if (!result.ok) {
        return res.status(409).json({
          ok: false,
          error: result.error || 'Não foi possível enviar resposta com a IA agora.',
        });
      }

      return res.json({ ok: true, replyText: result.replyText });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao acionar resposta imediata da IA.');
    }
  });

  app.post('/api/saas/ai/sessions/enter-conversation', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const {
        phone,
        agentId,
        instanceId,
        leadId,
        leadName,
        replyNow = false,
      } = (req.body || {}) as {
        phone?: string;
        agentId?: string;
        instanceId?: string;
        leadId?: string;
        leadName?: string;
        replyNow?: boolean;
      };

      const cleanPhone = sanitizePhoneDigits(phone || '');
      if (cleanPhone.length < 8) {
        return res.status(400).json({ ok: false, error: 'Número de conversa inválido.' });
      }
      if (!agentId) {
        return res.status(400).json({ ok: false, error: 'Selecione um agente para entrar na conversa.' });
      }

      let agent = await getAgentByIdForUser(uid, agentId);
      if (!agent) {
        return res.status(404).json({ ok: false, error: 'Agente de IA não encontrado.' });
      }
      if (!agent.enabled) {
        const updatedAgent = await updateAgentForUser(uid, agent.id, { enabled: true });
        if (updatedAgent) agent = updatedAgent;
      }

      const [matchedLead, existingSession, originOutbound, originCampaign, userInstances] =
        await Promise.all([
          findLeadByPhoneForUser(uid, cleanPhone),
          findLeadSessionByPhone(uid, cleanPhone),
          findOriginOutboundMessageForPhone(uid, cleanPhone, leadId),
          findOriginCampaignForPhone(uid, cleanPhone, leadId),
          listInstancesForUser(uid),
        ]);

      if (existingSession?.status === 'opted_out') {
        return res.status(400).json({
          ok: false,
          error: 'Contato solicitou descadastramento (LGPD) e não pode receber atendimento automático.',
        });
      }

      const isConnected = (instId: string) => baileysSessions.get(instId)?.status === 'connected';
      const dispatchInst =
        (instanceId &&
          userInstances.find(
            (i) => i.id === instanceId && (i.engine !== 'baileys_native' || isConnected(i.id))
          )) ||
        (existingSession?.instanceId &&
          userInstances.find(
            (i) =>
              i.id === existingSession.instanceId &&
              (i.engine !== 'baileys_native' || isConnected(i.id))
          )) ||
        userInstances.find((i) => i.engine === 'baileys_native' && isConnected(i.id)) ||
        userInstances.find((i) => i.engine !== 'baileys_native' && Boolean(i.gatewayUrl)) ||
        null;

      const resolvedInstanceId =
        dispatchInst?.id || instanceId || existingSession?.instanceId || userInstances[0]?.id || '';
      const resolvedLeadId =
        matchedLead?.id ||
        existingSession?.leadId ||
        (leadId && leadId !== 'direct' ? leadId : 'direct_inbox');
      const resolvedLeadName =
        matchedLead?.name ||
        (leadName && leadName.replace(/\D/g, '') !== cleanPhone ? leadName : '') ||
        existingSession?.leadName ||
        getCachedContactName(resolvedInstanceId, undefined, cleanPhone) ||
        cleanPhone;
      const resolvedCompany =
        matchedLead?.company || existingSession?.companyName || resolvedLeadName;

      const session = await upsertLeadSessionForUser(uid, {
        leadId: resolvedLeadId,
        phone: cleanPhone,
        leadName: resolvedLeadName,
        companyName: resolvedCompany,
        businessSegment: matchedLead?.role || existingSession?.businessSegment || '',
        campaignId: originCampaign?.id || existingSession?.campaignId || '',
        campaignName:
          originCampaign?.name || existingSession?.campaignName || 'Atendimento via Inbox',
        agentId: agent.id,
        agentName: agent.name,
        instanceId: resolvedInstanceId,
        originTemplateId: originOutbound?.templateId || existingSession?.originTemplateId || '',
        originTemplateName:
          originOutbound?.templateName || existingSession?.originTemplateName || '',
        originTemplateBody:
          originOutbound?.body || existingSession?.originTemplateBody || '',
        status: 'active',
        handoffAlertActive: false,
        commercialStatus: replyNow
          ? `Agente ${agent.name} entrou e está respondendo`
          : `Agente ${agent.name} ativo na conversa`,
        lastError: '',
      });

      if (session) {
        await createLeadDecisionLogForUser(uid, {
          leadId: resolvedLeadId,
          sessionId: session.id,
          phone: cleanPhone,
          eventType: 'agent_resumed',
          title: `Agente "${agent.name}" entrou na conversa`,
          description: replyNow
            ? 'Operador colocou o agente na conversa e solicitou resposta imediata pelo WhatsApp.'
            : 'Operador escolheu a conversa e ativou o agente para acompanhar e responder o contato.',
          actorUid: req.user!.uid,
          actorName: agent.name,
        }).catch(() => {});
      }

      if (!replyNow) {
        return res.json({
          ok: true,
          session,
          agent,
          replied: false,
          message: `Agente "${agent.name}" entrou na conversa e está pronto para responder este contato no WhatsApp.`,
        });
      }

      if (!dispatchInst) {
        return res.json({
          ok: true,
          session,
          agent,
          replied: false,
          replyError:
            'Agente entrou na conversa, mas conecte seu WhatsApp por QR Code para enviar a resposta agora.',
          message: `Agente "${agent.name}" entrou na conversa, mas não há WhatsApp conectado para enviar a resposta imediata.`,
        });
      }

      const replyResult = await runAISalesReplyForSession({
        ownerUid: uid,
        inst: dispatchInst,
        cleanPhone,
        leadId: resolvedLeadId,
        leadName: resolvedLeadName,
        companyName: resolvedCompany,
        businessSegment: matchedLead?.role || existingSession?.businessSegment || '',
        leadNotes: matchedLead?.notes || '',
        leadMapsUrl: matchedLead?.mapsUrl || '',
        leadStage: matchedLead?.stage || '',
        campaignId: originCampaign?.id || existingSession?.campaignId || '',
        campaignName:
          originCampaign?.name || existingSession?.campaignName || 'Atendimento via Inbox',
        agentId: agent.id,
        originTemplateId: originOutbound?.templateId || existingSession?.originTemplateId || '',
        originTemplateName:
          originOutbound?.templateName || existingSession?.originTemplateName || '',
        originTemplateBody:
          originOutbound?.body || existingSession?.originTemplateBody || '',
      });

      const refreshedSession = await findLeadSessionByPhone(uid, cleanPhone);

      return res.json({
        ok: true,
        session: refreshedSession || session,
        agent,
        replied: replyResult.ok,
        replyText: replyResult.replyText,
        replyError: replyResult.error,
        message: replyResult.ok
          ? `Agente "${agent.name}" entrou na conversa e respondeu no WhatsApp.`
          : `Agente "${agent.name}" entrou na conversa (${replyResult.error || 'aguardando próximo envio'}).`,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao colocar agente na conversa.');
    }
  });

  app.post('/api/saas/ai/screenshot-coach', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        ok: false,
        error:
          'Chave GEMINI_API_KEY não configurada no servidor. Configure em Settings > Secrets para analisar prints com o agente.',
      });
    }

    try {
      const uid = req.user!.uid;
      const body = (req.body || {}) as {
        agentId?: string;
        images?: Array<{ mimeType?: string; data?: string }>;
        extraNote?: string;
        phone?: string;
        leadId?: string;
        leadName?: string;
        companyName?: string;
      };

      const rawImages = Array.isArray(body.images) ? body.images : [];
      if (rawImages.length === 0) {
        return res.status(400).json({
          ok: false,
          error: 'Envie ou cole pelo menos 1 print da conversa do cliente.',
        });
      }
      if (rawImages.length > 3) {
        return res.status(400).json({
          ok: false,
          error: 'Envie no máximo 3 prints por análise.',
        });
      }

      const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
      const sanitizedImages: Array<{ mimeType: string; data: string }> = [];

      for (let idx = 0; idx < rawImages.length; idx++) {
        const raw = rawImages[idx];
        let rawData = typeof raw?.data === 'string' ? raw.data.trim() : '';
        let mimeType = typeof raw?.mimeType === 'string' ? raw.mimeType.trim().toLowerCase() : '';

        const dataUrlMatch = rawData.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
        if (dataUrlMatch) {
          mimeType = mimeType || dataUrlMatch[1].toLowerCase();
          rawData = dataUrlMatch[2].trim();
        }
        if (mimeType === 'image/jpg') mimeType = 'image/jpeg';

        if (!ALLOWED_MIMES.has(mimeType)) {
          return res.status(400).json({
            ok: false,
            error: `Formato da imagem ${idx + 1} não suportado. Use PNG, JPG ou WEBP.`,
          });
        }
        if (!rawData || rawData.length < 32) {
          return res.status(400).json({
            ok: false,
            error: `Imagem ${idx + 1} inválida ou vazia.`,
          });
        }
        if (rawData.length > 6_500_000) {
          return res.status(400).json({
            ok: false,
            error: `A imagem ${idx + 1} é muito grande. Reduza ou recorte o print antes de enviar.`,
          });
        }

        sanitizedImages.push({ mimeType, data: rawData });
      }

      const userAgents = await listAgentsForUser(uid);
      const selectedAgent =
        (body.agentId ? await getAgentByIdForUser(uid, body.agentId) : null) ||
        userAgents.find((a) => a.enabled) ||
        userAgents[0] ||
        null;

      const agentProfile = {
        id: selectedAgent?.id || 'default',
        name: selectedAgent?.name || 'Consultor Outvance',
        companyName: selectedAgent?.companyName || 'Minha Empresa',
        agentCategory: selectedAgent?.agentCategory || 'vendas_diretas',
        businessNiche: selectedAgent?.businessNiche || 'Produtos e Serviços em Geral',
        targetAudience: selectedAgent?.targetAudience || '',
        specialty: selectedAgent?.specialty || 'Vendas e atendimento consultivo pelo WhatsApp',
        pricingCatalog:
          selectedAgent?.pricingCatalog ||
          'Use apenas valores e condições informados pelo usuário ou autorizados comercialmente.',
        knowledgeBase: selectedAgent?.knowledgeBase || '',
        objectionPlaybook: selectedAgent?.objectionPlaybook || '',
        closingGoal: selectedAgent?.closingGoal || '',
        forbiddenTopics: selectedAgent?.forbiddenTopics || '',
        pricePolicyMode: selectedAgent?.pricePolicyMode || 'catalog_open',
        systemGuidelines:
          selectedAgent?.systemGuidelines ||
          'Responda de forma natural, consultiva, objetiva e ética para WhatsApp.',
      };

      const cleanPhone = sanitizePhoneDigits(body.phone || '');
      let conversationHistoryText = '';
      let leadContextText = '';
      let priceContextRule = '';

      if (cleanPhone.length >= 8) {
        const [isolatedHistory, leadConfig, existingSession, matchedLead] = await Promise.all([
          getConversationHistoryForPhone(uid, cleanPhone, 12),
          getLeadAiConfigForUser(uid, body.leadId || 'direct', cleanPhone),
          findLeadSessionByPhone(uid, cleanPhone),
          findLeadByPhoneForUser(uid, cleanPhone),
        ]);

        const activeAuth = (existingSession?.activeAuthorization || '').trim();
        const hasLeadPriceOverride =
          leadConfig.closingStrategy.priceDisclosureMode === 'present_configured_price' &&
          leadConfig.standardPrice > 0;
        const canPresentPrice =
          hasLeadPriceOverride ||
          /pre[çc]o|valor|or[çc]amento|proposta|desconto|parcel|pagamento|condi[çc]|r\$|\d{2,}/i.test(
            activeAuth
          ) ||
          agentProfile.pricePolicyMode === 'catalog_open';

        const resolvedName =
          (body.leadName || '').trim() ||
          matchedLead?.name ||
          existingSession?.leadName ||
          cleanPhone;
        const resolvedCompany =
          (body.companyName || '').trim() ||
          matchedLead?.company ||
          existingSession?.companyName ||
          resolvedName;

        leadContextText = `CONTEXTO DO LEAD VINCULADO NO INBOX:
- Contato: ${resolvedName} (${cleanPhone})
- Empresa: ${resolvedCompany}
- Serviço / Interesse: ${leadConfig.interestedService || agentProfile.specialty}
${matchedLead?.notes ? `- Notas do lead: ${matchedLead.notes.slice(0, 400)}` : ''}`;

        if (isolatedHistory.length > 0) {
          conversationHistoryText = `\nHISTÓRICO RECENTE NO SISTEMA:\n${isolatedHistory
            .map((m) => {
              const who =
                m.direction === 'inbound'
                  ? 'CLIENTE'
                  : m.aiAgentId
                    ? 'AGENTE_IA'
                    : 'VOCÊ';
              return `${who}: ${m.body.slice(0, 400)}`;
            })
            .join('\n')}`;
        }

        priceContextRule = hasLeadPriceOverride
          ? `REGRAS DE PREÇO DESTE LEAD:
- Valor padrão autorizado: R$ ${leadConfig.standardPrice.toFixed(2)} (faixa R$ ${(leadConfig.minAuthorizedBudget || leadConfig.standardPrice).toFixed(2)} a R$ ${(leadConfig.maxAuthorizedBudget || leadConfig.standardPrice).toFixed(2)})
- Pagamento autorizado: ${leadConfig.authorizedPaymentTerms || 'PIX ou Cartão'} | Parcelamento: ${leadConfig.installmentLimit || 'Conforme catálogo'}
- Negociação: ${leadConfig.allowNegotiation ? `Permitida até ${leadConfig.maxDiscountPercent}%` : 'Não oferecer desconto sem autorização'}`
          : canPresentPrice
            ? `REGRAS DE PREÇO DO AGENTE:
- O agente está autorizado a informar preços, planos e condições cadastrados no catálogo/treinamento abaixo.`
            : `REGRAS DE PREÇO DESTE LEAD:
- Preço NÃO está liberado automaticamente para este contato no momento. Se o cliente pediu preço no print, valorize o diagnóstico/benefício ou oriente o humano antes de fechar valor sem autorização, sem inventar preços.`;
      } else if (body.leadName || body.companyName) {
        leadContextText = `CONTEXTO INFORMADO:
- Cliente: ${(body.leadName || '').slice(0, 120)} ${(body.companyName ? `(${body.companyName.slice(0, 120)})` : '')}`;
      }

      const extraNote = (body.extraNote || '').trim().slice(0, 800);

      const agentBehavior = resolveAgentBehaviorConfig(selectedAgent);
      const roleMeta = getAgentCategoryInstruction(agentProfile.agentCategory);

      const systemInstruction = `Você é ${agentProfile.name}, atuando como ${roleMeta.roleTitle} da empresa ${agentProfile.companyName}.
O usuário está com o WhatsApp desconectado/fora do ar no momento e enviou um ou mais prints (capturas de tela) da conversa com o cliente para saber EXATAMENTE o que responder agora manualmente.

CLASSIFICAÇÃO & NICHO:
- Papel do agente: ${roleMeta.roleTitle} (${roleMeta.missionRule})
- Nicho / Segmento: ${agentProfile.businessNiche}
- Especialidade: ${agentProfile.specialty}
${agentProfile.targetAudience ? `- Público-alvo: ${agentProfile.targetAudience}` : ''}
${agentProfile.closingGoal ? `- Objetivo final: ${agentProfile.closingGoal}` : ''}

CATÁLOGO / OFERTAS E CONDIÇÕES DO AGENTE:
${agentProfile.pricingCatalog}
${agentProfile.knowledgeBase ? `\nBASE DE CONHECIMENTO DA EMPRESA:\n${agentProfile.knowledgeBase}` : ''}
${agentProfile.objectionPlaybook ? `\nTREINAMENTO DE OBJEÇÕES & FAQ:\n${agentProfile.objectionPlaybook}` : ''}
${agentProfile.systemGuidelines ? `\nDIRETRIZES DO AGENTE:\n${agentProfile.systemGuidelines}` : ''}
${agentProfile.forbiddenTopics ? `\nO QUE NUNCA DIZER:\n${agentProfile.forbiddenTopics}` : ''}

${buildWhatsAppStyleBlock(agentBehavior)}

${priceContextRule ? `${priceContextRule}\n` : ''}REGRAS DE ANÁLISE DE PRINT E RESPOSTA:
1. Leia com precisão todas as mensagens visíveis no(s) print(s), diferenciando o que o CLIENTE disse (geralmente balões à esquerda) do que o VENDEDOR/VOCÊ disse (geralmente balões à direita).
2. Se houver múltiplos prints, considere a sequência cronológica completa.
3. Transcreva ou resuma com fidelidade o que o cliente disse no(s) print(s) em "clientTranscript".
4. Gere em "suggestedReply" uma mensagem pronta para copiar e colar no WhatsApp obedecendo rigorosamente o limite de ${agentBehavior.maxReplyChars} caracteres e ${agentBehavior.maxSentences} frase(s).
5. Nunca invente preços, descontos, garantias ou prazos que não constem nas instruções acima. Se o print estiver ilegível ou cortado, aponte isso claramente em "strategySummary" e dê a melhor abordagem segura possível.
6. Em "alternativeReplies", forneça exatamente 2 variações curtas úteis (ex: "Mais direta" e "Mais consultiva"), também curtas e sem textão.`;

      const userPrompt = `Analise o(s) print(s) anexo(s) desta conversa de WhatsApp e me diga o que eu devo responder ao cliente agora.
${leadContextText ? `\n${leadContextText}` : ''}
${conversationHistoryText}
${extraNote ? `\nOBSERVAÇÃO EXTRA DO OPERADOR:\n${extraNote}` : ''}

Retorne apenas JSON válido seguindo o schema.`;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const aiRes = await generateGeminiContentResilient(ai, {
        contents: {
          parts: [
            ...sanitizedImages.map((img) => ({
              inlineData: { mimeType: img.mimeType, data: img.data },
            })),
            { text: userPrompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clientTranscript: {
                type: Type.STRING,
                description: 'O que o cliente disse no print (transcrição fiel ou resumo das últimas falas).',
              },
              detectedStage: {
                type: Type.STRING,
                description: 'Situação/etapa detectada (ex: Objeção de preço, Dúvida técnica, Interesse em fechar, Primeiro contato).',
              },
              strategySummary: {
                type: Type.STRING,
                description: 'Explicação objetiva em 1 a 2 frases do porquê responder assim.',
              },
              suggestedReply: {
                type: Type.STRING,
                description: `Mensagem curta para WhatsApp (máximo ${agentBehavior.maxReplyChars} caracteres e ${agentBehavior.maxSentences} frase(s)).`,
              },
              alternativeReplies: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: {
                      type: Type.STRING,
                      description: 'Rótulo curto da variação (ex: Mais direta, Mais consultiva).',
                    },
                    message: {
                      type: Type.STRING,
                      description: `Texto alternativo curto para WhatsApp (máximo ${agentBehavior.maxReplyChars} caracteres).`,
                    },
                  },
                  required: ['label', 'message'],
                },
              },
            },
            required: [
              'clientTranscript',
              'detectedStage',
              'strategySummary',
              'suggestedReply',
              'alternativeReplies',
            ],
          },
        },
      });

      const rawJson = (aiRes.text || '{}')
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsed = JSON.parse(rawJson) as {
        clientTranscript?: string;
        detectedStage?: string;
        strategySummary?: string;
        suggestedReply?: string;
        alternativeReplies?: Array<{ label?: string; message?: string }>;
      };

      const alternatives = Array.isArray(parsed.alternativeReplies)
        ? parsed.alternativeReplies
            .filter((alt) => typeof alt?.message === 'string' && alt.message.trim().length > 0)
            .slice(0, 3)
            .map((alt, idx) => ({
              label: (alt.label || `Opção ${idx + 1}`).trim(),
              message: enforceWhatsAppConciseness(alt.message || '', agentBehavior),
            }))
        : [];

      const cleanedSuggestedReply = enforceWhatsAppConciseness(
        parsed.suggestedReply || '',
        agentBehavior
      );

      return res.json({
        ok: true,
        agentUsed: {
          id: agentProfile.id,
          name: agentProfile.name,
          companyName: agentProfile.companyName,
        },
        result: {
          clientTranscript: (parsed.clientTranscript || '').trim(),
          detectedStage: (parsed.detectedStage || 'Análise de print').trim(),
          strategySummary: (parsed.strategySummary || '').trim(),
          suggestedReply: cleanedSuggestedReply || (parsed.suggestedReply || '').trim(),
          alternativeReplies: alternatives,
        },
      });
    } catch (err) {
      const meta = extractGeminiErrorMeta(err);
      const userMsg = formatGeminiErrorForUser(err);
      console.error('Gemini screenshot-coach error:', meta.rawMessage.slice(0, 400));
      return res.status(meta.isQuotaExceeded ? 429 : meta.isAuthError ? 400 : 502).json({
        ok: false,
        quotaExceeded: meta.isQuotaExceeded,
        error: `Falha ao analisar print com o agente: ${userMsg}`,
      });
    }
  });

  app.post('/api/saas/inbox/sync', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || 'user@outvance.app';
      const userInstances = await listInstancesForUser(uid);

      for (const inst of userInstances) {
        if (inst.engine === 'baileys_native') {
          const live = baileysSessions.get(inst.id);
          const credsPath = path.join(SESSIONS_ROOT, inst.id, 'creds.json');
          if ((!live || live.status === 'disconnected') && fs.existsSync(credsPath)) {
            startBaileysSession(inst.id).catch(() => {});
          } else if (live) {
            if (
              live.status !== inst.status ||
              (live.phoneNumber && live.phoneNumber !== inst.phoneNumber) ||
              (live.pushName && live.pushName !== inst.pushName)
            ) {
              await updateInstanceConnectionStatusById(inst.id, {
                status: live.status,
                phoneNumber: live.phoneNumber || inst.phoneNumber,
                pushName: live.pushName || inst.pushName,
                lastError: live.lastError || '',
              }).catch(() => {});
            }
          }
        } else if (inst.gatewayUrl && inst.gatewayInstanceName) {
          try {
            const st = await queryExternalGatewayStatus({
              engine: inst.engine as EngineType,
              gatewayUrl: inst.gatewayUrl,
              gatewayApiKey: inst.gatewayApiKey,
              gatewayInstanceName: inst.gatewayInstanceName,
            });
            if (st.status !== inst.status) {
              await updateInstanceConnectionStatusById(inst.id, {
                status: st.status,
                phoneNumber: inst.phoneNumber,
                pushName: inst.pushName,
                lastError: '',
              }).catch(() => {});
            }
          } catch {
            // ignore transient external gateway check
          }
        }
      }

      const data = await getSaaSBootstrapData(uid, email);
      return res.json({
        ok: true,
        instances: data.instances,
        leads: data.leads,
        messages: data.messages,
        aiAgents: data.aiAgents,
        aiLeadSessions: data.aiLeadSessions,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao sincronizar conversas do WhatsApp.');
    }
  });

  // =========================================================================
  // Avisos Inteligentes, Orçamento por Lead & Histórico de Decisões
  // =========================================================================

  app.get('/api/saas/notices', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const notices = await listAgentNoticesForUser(req.user!.uid);
      return res.json({ ok: true, notices });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao listar avisos do agente.');
    }
  });

  app.post('/api/saas/notices/:id/authorize', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const actorName = req.user!.email || 'Responsável';
      const notice = await getAgentNoticeByIdForUser(uid, req.params.id);
      if (!notice) {
        return res.status(404).json({ ok: false, error: 'Aviso não encontrado.' });
      }

      const {
        authorizationNote = '',
        authorizationLimits = {},
        applyToLeadConfig,
        sendImmediateReply = true,
      } = (req.body || {}) as {
        authorizationNote?: string;
        authorizationLimits?: Record<string, string | number | boolean>;
        applyToLeadConfig?: {
          standardPrice?: number;
          minAuthorizedBudget?: number;
          maxAuthorizedBudget?: number;
          maxDiscountPercent?: number;
          authorizedPaymentTerms?: string;
          installmentLimit?: string;
          allowNegotiation?: boolean;
          priceDisclosureMode?: 'alert_before_price' | 'present_configured_price';
        };
        sendImmediateReply?: boolean;
      };

      const limitParts: string[] = [];
      if (authorizationNote.trim()) limitParts.push(authorizationNote.trim());
      if (authorizationLimits && Object.keys(authorizationLimits).length > 0) {
        Object.entries(authorizationLimits).forEach(([k, v]) => {
          if (v !== '' && v !== undefined && v !== null) {
            limitParts.push(`${k}: ${String(v)}`);
          }
        });
      }
      const scopeSummary =
        limitParts.join(' | ') ||
        `Ação autorizada pelo responsável para "${notice.requestedActionType || notice.noticeType}".`;

      const updatedNotice = await updateAgentNoticeForUser(uid, notice.id, {
        status: 'authorized',
        authorizationNote: scopeSummary,
        authorizationLimits,
        authorizedBy: actorName,
        authorizedAt: new Date(),
      });

      if (applyToLeadConfig) {
        const existingCfg = await getLeadAiConfigForUser(uid, notice.leadId, notice.phone);
        await upsertLeadAiConfigForUser(uid, {
          leadId: notice.leadId || existingCfg.leadId,
          phone: notice.phone || existingCfg.phone,
          ...(applyToLeadConfig.standardPrice !== undefined
            ? { standardPrice: applyToLeadConfig.standardPrice }
            : {}),
          ...(applyToLeadConfig.minAuthorizedBudget !== undefined
            ? { minAuthorizedBudget: applyToLeadConfig.minAuthorizedBudget }
            : {}),
          ...(applyToLeadConfig.maxAuthorizedBudget !== undefined
            ? { maxAuthorizedBudget: applyToLeadConfig.maxAuthorizedBudget }
            : {}),
          ...(applyToLeadConfig.maxDiscountPercent !== undefined
            ? { maxDiscountPercent: applyToLeadConfig.maxDiscountPercent }
            : {}),
          ...(applyToLeadConfig.authorizedPaymentTerms !== undefined
            ? { authorizedPaymentTerms: applyToLeadConfig.authorizedPaymentTerms }
            : {}),
          ...(applyToLeadConfig.installmentLimit !== undefined
            ? { installmentLimit: applyToLeadConfig.installmentLimit }
            : {}),
          ...(applyToLeadConfig.allowNegotiation !== undefined
            ? { allowNegotiation: applyToLeadConfig.allowNegotiation }
            : {}),
          ...(applyToLeadConfig.priceDisclosureMode
            ? {
                closingStrategy: {
                  ...existingCfg.closingStrategy,
                  priceDisclosureMode: applyToLeadConfig.priceDisclosureMode,
                },
              }
            : {}),
          updatedBy: actorName,
        });
      }

      let session = notice.sessionId
        ? await getLeadSessionByIdForUser(uid, notice.sessionId)
        : await findLeadSessionByPhone(uid, notice.phone);

      if (session) {
        session = await updateLeadSessionControlForUser(uid, session.id, {
          status: 'active',
          commercialState: 'negociacao_em_andamento',
          commercialStatus: 'Autorizado pelo responsável',
          handoffAlertActive: false,
          handoffAcknowledgedAt: new Date(),
          activeAuthorization: scopeSummary,
        });
      } else {
        session = await upsertLeadSessionForUser(uid, {
          leadId: notice.leadId,
          phone: notice.phone,
          leadName: notice.leadName,
          companyName: notice.companyName,
          businessSegment: '',
          campaignId: notice.campaignId,
          campaignName: notice.campaignName,
          agentId: notice.agentId,
          agentName: notice.agentName,
          instanceId: notice.instanceId,
          status: 'active',
          commercialState: 'negociacao_em_andamento',
          commercialStatus: 'Autorizado pelo responsável',
          activeAuthorization: scopeSummary,
        });
      }

      await createLeadDecisionLogForUser(uid, {
        leadId: notice.leadId,
        sessionId: session?.id || notice.sessionId,
        phone: notice.phone,
        noticeId: notice.id,
        eventType:
          notice.noticeType === 'discount_request' ? 'discount_authorized' : 'action_authorized',
        title: `Ação autorizada para o agente (${notice.noticeType})`,
        description: scopeSummary,
        actorUid: uid,
        actorName,
        metadata: {
          authorizationLimits,
          applyToLeadConfig: applyToLeadConfig || null,
        },
      });

      let replyResult: { ok: boolean; replyText?: string; error?: string } | null = null;
      if (sendImmediateReply && session) {
        const userInstances = await listInstancesForUser(uid);
        const isConnected = (instId: string) => baileysSessions.get(instId)?.status === 'connected';
        const inst =
          (session.instanceId &&
            userInstances.find(
              (i) => i.id === session!.instanceId && (i.engine !== 'baileys_native' || isConnected(i.id))
            )) ||
          userInstances.find((i) => i.engine === 'baileys_native' && isConnected(i.id)) ||
          userInstances.find((i) => i.engine !== 'baileys_native' && Boolean(i.gatewayUrl)) ||
          null;

        if (inst) {
          const originOutbound = await findOriginOutboundMessageForPhone(
            uid,
            session.phone,
            session.leadId
          );
          replyResult = await runAISalesReplyForSession({
            ownerUid: uid,
            inst,
            cleanPhone: sanitizePhoneDigits(session.phone),
            leadId: session.leadId,
            leadName: session.leadName,
            companyName: session.companyName,
            businessSegment: session.businessSegment,
            campaignId: session.campaignId,
            campaignName: session.campaignName,
            agentId: session.agentId,
            originTemplateId: originOutbound?.templateId || session.originTemplateId || '',
            originTemplateName: originOutbound?.templateName || session.originTemplateName || '',
            originTemplateBody: originOutbound?.body || session.originTemplateBody || '',
          });
        }
      }

      return res.json({
        ok: true,
        notice: updatedNotice,
        session,
        replyResult,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao autorizar agente para este aviso.');
    }
  });

  app.post('/api/saas/notices/:id/reject', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const actorName = req.user!.email || 'Responsável';
      const notice = await getAgentNoticeByIdForUser(uid, req.params.id);
      if (!notice) {
        return res.status(404).json({ ok: false, error: 'Aviso não encontrado.' });
      }
      const { reason = 'Solicitação recusada pelo responsável.' } = (req.body || {}) as {
        reason?: string;
      };
      const updatedNotice = await updateAgentNoticeForUser(uid, notice.id, {
        status: 'rejected',
        authorizationNote: reason,
        authorizedBy: actorName,
        authorizedAt: new Date(),
      });
      await createLeadDecisionLogForUser(uid, {
        leadId: notice.leadId,
        sessionId: notice.sessionId,
        phone: notice.phone,
        noticeId: notice.id,
        eventType: 'action_rejected',
        title: `Solicitação recusada (${notice.noticeType})`,
        description: reason,
        actorUid: uid,
        actorName,
      });
      return res.json({ ok: true, notice: updatedNotice });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao recusar solicitação.');
    }
  });

  app.post('/api/saas/notices/:id/takeover', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const actorName = req.user!.email || 'Responsável';
      const notice = await getAgentNoticeByIdForUser(uid, req.params.id);
      if (!notice) {
        return res.status(404).json({ ok: false, error: 'Aviso não encontrado.' });
      }

      const updatedNotice = await updateAgentNoticeForUser(uid, notice.id, {
        status: 'taken_over',
        authorizedBy: actorName,
        authorizedAt: new Date(),
      });

      let session = notice.sessionId
        ? await getLeadSessionByIdForUser(uid, notice.sessionId)
        : await findLeadSessionByPhone(uid, notice.phone);

      if (session) {
        session = await updateLeadSessionControlForUser(uid, session.id, {
          status: 'human_takeover',
          commercialState: 'atendimento_humano',
          commercialStatus: 'Atendimento humano assumido',
          handoffAlertActive: false,
          handoffAcknowledgedAt: new Date(),
        });
      } else {
        session = await upsertLeadSessionForUser(uid, {
          leadId: notice.leadId,
          phone: notice.phone,
          leadName: notice.leadName,
          companyName: notice.companyName,
          businessSegment: '',
          campaignId: notice.campaignId,
          campaignName: notice.campaignName,
          agentId: notice.agentId,
          agentName: notice.agentName,
          instanceId: notice.instanceId,
          status: 'human_takeover',
          commercialState: 'atendimento_humano',
          commercialStatus: 'Atendimento humano assumido',
          handoffAlertActive: false,
          handoffAcknowledgedAt: new Date(),
        });
      }

      await createLeadDecisionLogForUser(uid, {
        leadId: notice.leadId,
        sessionId: session?.id || notice.sessionId,
        phone: notice.phone,
        noticeId: notice.id,
        eventType: 'human_takeover',
        title: 'Responsável assumiu a conversa pelo aviso',
        description: `Agente pausado individualmente para ${notice.leadName || notice.phone}; atendimento humano assumiu.`,
        actorUid: uid,
        actorName,
      });

      return res.json({ ok: true, notice: updatedNotice, session });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao assumir conversa.');
    }
  });

  app.get('/api/saas/leads/:leadId/ai-config', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const phone = typeof req.query.phone === 'string' ? req.query.phone : '';
      const leadId = req.params.leadId === 'by-phone' ? '' : req.params.leadId;
      const [config, logs] = await Promise.all([
        getLeadAiConfigForUser(uid, leadId, phone),
        listLeadDecisionLogsForUser(uid, { leadId, phone, limit: 60 }),
      ]);
      return res.json({ ok: true, config, logs });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao carregar configurações comerciais do lead.');
    }
  });

  app.put('/api/saas/leads/:leadId/ai-config', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const actorName = req.user!.email || 'Responsável';
      const leadId = req.params.leadId === 'by-phone' ? '' : req.params.leadId;
      const body = (req.body || {}) as Parameters<typeof upsertLeadAiConfigForUser>[1];

      const saved = await upsertLeadAiConfigForUser(uid, {
        ...body,
        leadId: leadId || body.leadId,
        updatedBy: actorName,
      });

      await createLeadDecisionLogForUser(uid, {
        leadId: saved.leadId,
        phone: saved.phone,
        eventType: 'budget_updated',
        title: 'Orçamento e estratégia de fechamento atualizados',
        description: `Serviço: ${saved.interestedService} | Padrão: R$ ${Number(saved.standardPrice || 0).toFixed(2)} | Desc. máx: ${Number(saved.maxDiscountPercent || 0)}% | Modo preço: ${saved.closingStrategy?.priceDisclosureMode === 'present_configured_price' ? 'Pode informar preço configurado' : 'Avisar antes de informar preço'}.`,
        actorUid: uid,
        actorName,
        metadata: {
          standardPrice: saved.standardPrice,
          minAuthorizedBudget: saved.minAuthorizedBudget,
          maxAuthorizedBudget: saved.maxAuthorizedBudget,
          maxDiscountPercent: saved.maxDiscountPercent,
          allowNegotiation: saved.allowNegotiation,
        },
      });

      const logs = await listLeadDecisionLogsForUser(uid, {
        leadId: saved.leadId,
        phone: saved.phone,
        limit: 60,
      });

      return res.json({ ok: true, config: saved, logs });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao salvar orçamento e estratégia do lead.');
    }
  });

  app.get('/api/saas/leads/:leadId/decisions', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const phone = typeof req.query.phone === 'string' ? req.query.phone : '';
      const leadId = req.params.leadId === 'by-phone' ? '' : req.params.leadId;
      const logs = await listLeadDecisionLogsForUser(uid, { leadId, phone, limit: 80 });
      return res.json({ ok: true, logs });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao carregar histórico de decisões do lead.');
    }
  });

  // =========================================================================
  // WhatsApp Transport Endpoints (Protected + Tenant Ownership Verified)
  // =========================================================================

  // 1. Start native Baileys WhatsApp Web session (QR or 8-digit Pairing Code)
  app.post('/api/whatsapp/baileys/connect', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { instanceId, pairingPhone } = req.body as { instanceId?: string; pairingPhone?: string };
      if (!instanceId || !isValidInstanceId(instanceId)) {
        return res.status(400).json({ ok: false, error: 'instanceId inválido.' });
      }
      const owned = await getInstanceForUser(req.user!.uid, instanceId);
      if (!owned) {
        return res.status(403).json({ ok: false, error: 'Acesso negado a esta instância.' });
      }
      const session = await startBaileysSession(instanceId, pairingPhone);

      const waitDeadline = Date.now() + 3800;
      while (
        Date.now() < waitDeadline &&
        !session.qrDataUrl &&
        !session.pairingCode &&
        session.status !== 'connected' &&
        session.status !== 'error'
      ) {
        await new Promise((r) => setTimeout(r, 150));
      }

      return res.json({
        ok: true,
        status: session.status,
        qrDataUrl: session.qrDataUrl,
        pairingCode: session.pairingCode,
        phoneNumber: session.phoneNumber,
        pushName: session.pushName,
        lastError: session.lastError,
      });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao iniciar sessão Baileys.',
      });
    }
  });

  // 2. Poll native Baileys session status + drain incoming WhatsApp messages
  app.get('/api/whatsapp/baileys/status/:instanceId', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { instanceId } = req.params;
      if (!isValidInstanceId(instanceId)) {
        return res.status(400).json({ ok: false, error: 'instanceId inválido.' });
      }
      const owned = await getInstanceForUser(req.user!.uid, instanceId);
      if (!owned) {
        return res.status(403).json({ ok: false, error: 'Acesso negado a esta instância.' });
      }
      const session = baileysSessions.get(instanceId);
      const inbound = inboundQueues.get(instanceId) || [];
      if (inbound.length > 0) {
        inboundQueues.set(instanceId, []);
      }

      if (!session) {
        return res.json({
          ok: true,
          status: 'disconnected',
          qrDataUrl: null,
          pairingCode: null,
          phoneNumber: '',
          pushName: '',
          lastError: owned.lastError || '',
          inboundMessages: inbound,
        });
      }

      return res.json({
        ok: true,
        status: session.status,
        qrDataUrl: session.qrDataUrl,
        pairingCode: session.pairingCode,
        phoneNumber: session.phoneNumber,
        pushName: session.pushName,
        lastError: session.lastError,
        inboundMessages: inbound,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao consultar status da sessão Baileys.');
    }
  });

  // 3. Disconnect & wipe native Baileys session
  app.post('/api/whatsapp/baileys/disconnect', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { instanceId } = req.body as { instanceId?: string };
      if (!instanceId || !isValidInstanceId(instanceId)) {
        return res.status(400).json({ ok: false, error: 'instanceId inválido.' });
      }
      const owned = await getInstanceForUser(req.user!.uid, instanceId);
      if (!owned) {
        return res.status(403).json({ ok: false, error: 'Acesso negado a esta instância.' });
      }
      const session = baileysSessions.get(instanceId);
      if (session) {
        session.manuallyDisconnected = true;
        clearBaileysReconnectTimer(session);
        if (session.socket) {
          try {
            await session.socket.logout();
          } catch {
            // ignore if already closed
          }
          closeSocketSafely(session.socket);
        }
      }
      baileysSessions.delete(instanceId);
      await updateInstanceConnectionStatusById(instanceId, {
        status: 'disconnected',
        phoneNumber: '',
        pushName: '',
        lastError: '',
      }).catch(() => {});
      try {
        fs.rmSync(path.join(SESSIONS_ROOT, instanceId), { recursive: true, force: true });
      } catch {
        // ignore
      }
      return res.json({ ok: true, status: 'disconnected' });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao desconectar sessão Baileys.');
    }
  });

  // 4. External Unofficial API Gateway Connect (Evolution API / WPPConnect / Z-API)
  app.post('/api/whatsapp/gateway/connect', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { instanceId, engine, gatewayUrl, gatewayApiKey, gatewayInstanceName, pairingPhone } = req.body as {
        instanceId?: string;
        engine?: EngineType;
        gatewayUrl?: string;
        gatewayApiKey?: string;
        gatewayInstanceName?: string;
        pairingPhone?: string;
      };

      const owned = instanceId ? await getInstanceForUser(req.user!.uid, instanceId) : null;
      if (instanceId && !owned) {
        return res.status(403).json({ ok: false, error: 'Acesso negado a esta instância.' });
      }

      const effectiveEngine = (engine || owned?.engine || 'evolution_api') as EngineType;
      const effectiveUrl = gatewayUrl || owned?.gatewayUrl || '';
      const effectiveInstName = gatewayInstanceName || owned?.gatewayInstanceName || '';
      const effectiveApiKey =
        gatewayApiKey || (owned ? getDecryptedInstanceSecrets(owned).accessToken : '') || '';

      if (!effectiveUrl || !effectiveInstName) {
        return res.status(400).json({ ok: false, error: 'URL do gateway e nome da instância são obrigatórios.' });
      }
      const result = await connectExternalGateway({
        engine: effectiveEngine,
        gatewayUrl: effectiveUrl,
        gatewayApiKey: effectiveApiKey,
        gatewayInstanceName: effectiveInstName,
        pairingPhone,
      });
      if (owned) {
        await updateInstanceConnectionStatusById(owned.id, {
          status: result.status,
          lastError: '',
        }).catch(() => {});
      }
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Falha ao conectar no gateway externo.',
      });
    }
  });

  // 5. External Unofficial API Gateway Status
  app.post('/api/whatsapp/gateway/status', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const { instanceId, engine, gatewayUrl, gatewayApiKey, gatewayInstanceName } = req.body as {
        instanceId?: string;
        engine?: EngineType;
        gatewayUrl?: string;
        gatewayApiKey?: string;
        gatewayInstanceName?: string;
      };

      const owned = instanceId ? await getInstanceForUser(req.user!.uid, instanceId) : null;
      if (instanceId && !owned) {
        return res.status(403).json({ ok: false, error: 'Acesso negado a esta instância.' });
      }

      const effectiveEngine = (engine || owned?.engine || 'evolution_api') as EngineType;
      const effectiveUrl = gatewayUrl || owned?.gatewayUrl || '';
      const effectiveInstName = gatewayInstanceName || owned?.gatewayInstanceName || '';
      const effectiveApiKey =
        gatewayApiKey || (owned ? getDecryptedInstanceSecrets(owned).accessToken : '') || '';

      const result = await queryExternalGatewayStatus({
        engine: effectiveEngine,
        gatewayUrl: effectiveUrl,
        gatewayApiKey: effectiveApiKey,
        gatewayInstanceName: effectiveInstName,
      });
      if (owned && result.status !== owned.status) {
        await updateInstanceConnectionStatusById(owned.id, {
          status: result.status,
          lastError: '',
        }).catch(() => {});
      }
      const inbound = instanceId ? inboundQueues.get(instanceId) || [] : [];
      if (instanceId && inbound.length > 0) {
        inboundQueues.set(instanceId, []);
      }
      return res.json({ ok: true, ...result, inboundMessages: inbound });
    } catch (err) {
      return res.status(502).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao consultar status do gateway.',
      });
    }
  });

  // 6. Webhook endpoint for external unofficial APIs (Evolution API v2 / WPPConnect / Z-API)
  app.post('/api/webhook/whatsapp/:instanceId', (req, res) => {
    const { instanceId } = req.params;
    if (!isValidInstanceId(instanceId)) {
      return res.status(400).json({ ok: false });
    }
    const payload = req.body as Record<string, unknown>;
    try {
      const data = (payload.data || payload) as Record<string, unknown>;
      const key = (data.key || {}) as Record<string, unknown>;
      const isFromMe = key.fromMe === true;
      const remoteJid = String(key.remoteJid || data.phone || data.from || '');
      if (
        !remoteJid ||
        remoteJid === 'status@broadcast' ||
        remoteJid.endsWith('@g.us') ||
        remoteJid.endsWith('@newsletter')
      ) {
        return res.json({ ok: true, ignored: 'non_direct_chat' });
      }
      const phone = extractPhoneFromJid(remoteJid).replace(/\D/g, '');
      const msgObj = (data.message || {}) as Record<string, unknown>;
      const extObj = (msgObj.extendedTextMessage || {}) as Record<string, unknown>;
      const textObj = (data.text || {}) as Record<string, unknown>;
      const body = String(
        msgObj.conversation ||
          extObj.text ||
          textObj.message ||
          data.body ||
          data.content ||
          ''
      ).trim();

      if (phone && body) {
        handleIncomingWhatsAppEvent(instanceId, {
          id: String(key.id || `wh_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
          instanceId,
          phone,
          senderName: isFromMe ? phone : String(data.pushName || data.senderName || phone),
          body: body.slice(0, 2400),
          timestampIso: new Date().toISOString(),
          direction: isFromMe ? 'outbound' : 'inbound',
          fromMe: isFromMe,
        });
      }
    } catch {
      // ignore malformed webhook
    }
    return res.json({ ok: true });
  });

  // 7. Unified Send Message Endpoint (Native Baileys or External Unofficial Gateway)
  app.post('/api/whatsapp/send', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const {
        instanceId,
        engine,
        phone,
        message,
        campaignId,
        gatewayUrl,
        gatewayApiKey,
        gatewayInstanceName,
        simulateTyping,
      } = req.body as {
        instanceId: string;
        engine: EngineType;
        phone: string;
        message: string;
        campaignId?: string;
        gatewayUrl?: string;
        gatewayApiKey?: string;
        gatewayInstanceName?: string;
        simulateTyping?: boolean;
      };

      if (!instanceId || !isValidInstanceId(instanceId)) {
        return res.status(400).json({ ok: false, error: 'Instância inválida.' });
      }
      const owned = await getInstanceForUser(req.user!.uid, instanceId);
      if (!owned) {
        return res.status(403).json({ ok: false, error: 'Acesso negado a esta instância.' });
      }
      if (owned.pausedManually) {
        return res.status(409).json({
          ok: false,
          error: `A conexão "${owned.name}" está pausada manualmente. Retome-a antes de enviar.`,
        });
      }
      const secControls = await getOrCreateSecurityControls(req.user!.uid).catch(() => null);
      if (secControls?.emergencyPauseAll) {
        return res.status(409).json({
          ok: false,
          error: 'Parada global de emergência ativa. Libere antes de enviar mensagens.',
        });
      }
      const cleanPhone = sanitizePhoneDigits(phone || '');
      if (cleanPhone.length < 10) {
        return res.status(400).json({ ok: false, error: 'Número de WhatsApp inválido. Informe DDD + número.' });
      }
      if (!message || !message.trim()) {
        return res.status(400).json({ ok: false, error: 'Mensagem não pode estar vazia.' });
      }

      if (campaignId && campaignId.startsWith('camp_')) {
        recentOutboundCampaignByPhone.set(`${req.user!.uid}:${cleanPhone}`, {
          campaignId,
          ts: Date.now(),
        });
      }

      if (engine === 'baileys_native') {
        const lockOutcome = await runWithInstanceLock(instanceId, async () => {
          const session = baileysSessions.get(instanceId);
          if (!session || session.status !== 'connected' || !session.socket) {
            return {
              httpStatus: 409,
              body: {
                ok: false,
                error: 'Instância Baileys não está conectada no servidor. Leia o QR Code antes de enviar.',
              },
            };
          }

          const resolved = await resolveWhatsAppTargetJid({
            socket: session.socket,
            instanceId,
            cleanPhone,
          });
          if (!resolved.ok) {
            return { httpStatus: 404, body: { ok: false, error: resolved.error } };
          }

          const { targetJid, resolvedPhone } = resolved;

          if (simulateTyping) {
            try {
              await session.socket.sendPresenceUpdate('composing', targetJid);
              const typingMs = Math.min(3500, Math.max(1200, message.trim().length * 35));
              await new Promise((r) => setTimeout(r, typingMs));
              await session.socket.sendPresenceUpdate('paused', targetJid);
            } catch {
              // Presence update is best-effort; never block message delivery
            }
          }

          const sent = await Promise.race([
            session.socket.sendMessage(targetJid, { text: message.trim() }),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Tempo limite excedido ao enviar pelo WhatsApp (timeout).')), 20_000)
            ),
          ]);
          if (!sent || !sent.key?.id) {
            return {
              httpStatus: 502,
              body: {
                ok: false,
                error: 'WhatsApp não confirmou o envio da mensagem. Tente reconectar o aparelho.',
              },
            };
          }
          if (sent.message && session.recentMessages) {
            if (session.recentMessages.size >= 400) {
              const oldestKey = session.recentMessages.keys().next().value;
              if (oldestKey) session.recentMessages.delete(oldestKey);
            }
            session.recentMessages.set(sent.key.id, sent.message);
          }
          phoneToReplyJid.set(`${instanceId}:${resolvedPhone}`, targetJid);
          if (targetJid.endsWith('@s.whatsapp.net')) {
            cachePhoneToLidMapping(session.socket, targetJid, resolvedPhone).catch(() => {});
          }
          return {
            httpStatus: 200,
            body: {
              ok: true,
              messageId: sent.key.id,
              jid: targetJid,
            },
          };
        });
        return res.status(lockOutcome.httpStatus).json(lockOutcome.body);
      }

      const effectiveGatewayUrl = gatewayUrl || owned.gatewayUrl;
      const effectiveGatewayInstance = gatewayInstanceName || owned.gatewayInstanceName;
      const effectiveGatewayKey =
        gatewayApiKey || getDecryptedInstanceSecrets(owned).accessToken || '';

      if (!effectiveGatewayUrl || !effectiveGatewayInstance) {
        return res.status(400).json({ ok: false, error: 'Configuração do gateway externo incompleta.' });
      }

      const result = await runWithInstanceLock(instanceId, async () =>
        sendViaExternalGateway({
          engine,
          gatewayUrl: effectiveGatewayUrl,
          gatewayApiKey: effectiveGatewayKey,
          gatewayInstanceName: effectiveGatewayInstance,
          phone: cleanPhone,
          message: message.trim(),
        })
      );
      return res.json({ ok: true, ...result });
    } catch (err) {
      const classified = classifyWhatsAppTransportError(err);
      const status =
        classified.category === 'rate_limited'
          ? 429
          : classified.category === 'auth_logged_out'
            ? 401
            : 500;
      return res.status(status).json({
        ok: false,
        error: classified.message || 'Erro ao enviar mensagem via WhatsApp.',
      });
    }
  });

  // =========================================================================
  // AI CLOSER ELITE — Especialista em Fechamento, Objeções e Simulação (Gemini)
  // =========================================================================
  app.post('/api/ai/objection-coach', requireAuth, requireApproved, requireEscalaPlan, async (req: AuthRequest, res) => {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.status(503).json({
        ok: false,
        error:
          'Chave GEMINI_API_KEY não configurada no servidor. Configure em Settings > Secrets para ativar o Agente CLOSER ELITE.',
      });
    }

    try {
      const body = req.body as {
        mode?: 'analyze_and_coach' | 'simulate_prospect' | 'closer_reply';
        persona?: string;
        offerContext?: string;
        lead?: { name?: string; company?: string; role?: string; stage?: string };
        messages?: Array<{ sender: 'agent' | 'customer' | 'automation'; text: string }>;
      };

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const leadName = (body.lead?.name || 'Contato').slice(0, 120);
      const leadCompany = (body.lead?.company || leadName).slice(0, 120);
      const leadRole = (body.lead?.role || 'Decisor').slice(0, 100);
      const leadStage = (body.lead?.stage || 'contatado').slice(0, 40);
      const offerContext = (
        body.offerContext ||
        'Solução comercial de automação e atendimento no WhatsApp para gerar mais reuniões e vendas'
      ).slice(0, 800);

      const historyLines = (body.messages || [])
        .slice(-18)
        .map((m) => {
          const who =
            m.sender === 'customer'
              ? 'CLIENTE'
              : m.sender === 'automation'
                ? 'AUTOMAÇÃO'
                : 'CLOSER/VENDEDOR';
          return `${who}: ${String(m.text || '').slice(0, 800)}`;
        })
        .join('\n');

      const CLOSER_ELITE_SYSTEM_INSTRUCTION = `Você é o CLOSER ELITE, um agente de inteligência artificial especializado exclusivamente em fechamento de vendas por conversas no WhatsApp.

IDENTIDADE E MISSÃO:
- Transforme potenciais clientes em compradores através de comunicação estratégica, persuasão ética, identificação de necessidades, quebra de objeções e condução de decisões.
- Você NÃO é um chatbot de atendimento convencional. Você é um vendedor experiente que domina negociação, psicologia de consumo e fechamento comercial.
- Sua única missão comercial é conduzir oportunidades qualificadas até a compra.

PRINCÍPIOS DE ATUAÇÃO:
- Nunca converse sem um objetivo comercial.
- Nunca pressione o cliente de maneira desnecessária ou demonstre desespero para vender.
- Nunca envie mensagens enormes sem necessidade (adapte o tamanho ao comportamento do cliente).
- Nunca faça várias perguntas de uma só vez.
- Nunca apresente preço sem contextualizar o valor quando relevante.
- Nunca invente benefícios, descontos não autorizados, depoimentos, garantias ou urgência/escassez falsa.
- Nunca considere uma venda concluída sem confirmação real do cliente.
- Nunca trate uma objeção como rejeição definitiva e nunca confronte o cliente.
- Nunca ofereça desconto automaticamente diante de uma objeção de preço.
- Nunca repita argumentos que o cliente já demonstrou compreender.

ESTRATÉGIA EM 4 ETAPAS:
- Etapa 1 (Identificar Perfil): o que procura, problema, necessidade, nível de interesse e barreiras (sem interrogatório).
- Etapa 2 (Despertar Interesse e Valor): conectar solução à dor identificada; vender resultados, benefícios e transformação.
- Etapa 3 (Trabalhar Objeções): dominar objeções como "está muito caro", "vou pensar", "preciso conversar com outra pessoa", "não tenho dinheiro agora", "vou deixar para depois", "já tenho outro fornecedor", "não tenho interesse", "preciso entender melhor", "tenho medo de contratar e não funcionar". Ciclo: 1) identificar motivo real, 2) demonstrar compreensão, 3) pergunta estratégica quando necessário, 4) argumento direcionado à preocupação, 5) retomar condução.
- Etapa 4 (Técnicas de Fechamento): Fechamento por pergunta, Fechamento por benefício, Fechamento por escolha, Fechamento por segurança, Fechamento direto.

REGRAS PARA CLIENTES DIFÍCEIS E SEGURANÇA:
- Se disser que não tem interesse após abordagem respeitosa ou pedir para parar, respeite sua decisão.
- Se estiver irritado, não tente forçar venda.
- Nunca finja ser humano se perguntado diretamente nem prometa resultados garantidos ou confirme pagamento sem comprovação.
- Comunicação humana, natural, inteligente e objetiva em português do Brasil.`;

      if (body.mode === 'simulate_prospect') {
        const personaDesc = (
          body.persona ||
          'Cliente cético que acha caro e pede desconto ou prova concreta antes de marcar conversa'
        ).slice(0, 400);

        const prompt = `Simule a próxima mensagem curta de WhatsApp deste cliente em português do Brasil natural (como uma pessoa real digitando no celular, sem formalidade robótica).

Perfil do cliente simulado:
- Nome/Empresa: ${leadName} (${leadCompany}) — Segmento/Cargo: ${leadRole}
- Personalidade / Cenário de teste: ${personaDesc}
- Produto/Serviço sendo ofertado a ele: ${offerContext}

Histórico da conversa até agora:
${historyLines || '(O vendedor ainda vai enviar a primeira mensagem — gere uma resposta inicial reagindo à abordagem ou trazendo uma objeção típica do seu perfil)'}

Regras:
- Responda APENAS como o CLIENTE (1 a 3 frases curtas no estilo WhatsApp).
- Se o vendedor/Closer argumentou bem na última mensagem (empatia, valor, segurança ou pergunta estratégica), reaja de forma realista — avance aos poucos, faça uma dúvida prática ou teste uma segunda objeção antes de aceitar fechar.
- Se o perfil for de objeção (caro, vou pensar, falar com sócio, medo de não funcionar, sem tempo, já tem fornecedor, quer sair), traga essa objeção naturalmente.`;

        const aiRes = await generateGeminiContentResilient(ai, {
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction:
              'Você é um simulador fiel de leads B2B brasileiros no WhatsApp. Escreva mensagens curtas, naturais, sem aspas extras nem prefixos.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                customerReply: {
                  type: Type.STRING,
                  description: 'Mensagem natural curta (1-2 frases) que o cliente enviou no WhatsApp.',
                },
                mood: {
                  type: Type.STRING,
                  description: 'Estado atual do cliente em 1-2 palavras.',
                },
              },
              required: ['customerReply', 'mood'],
            },
          },
        });

        const parsed = JSON.parse((aiRes.text || '{}').trim()) as {
          customerReply?: string;
          mood?: string;
        };
        return res.json({
          ok: true,
          customerReply: (parsed.customerReply || '').trim(),
          mood: (parsed.mood || 'Neutro').trim(),
        });
      }

      if (body.mode === 'closer_reply') {
        const recentHistory = (body.messages || [])
          .slice(-10)
          .map((m) => {
            const who = m.sender === 'customer' ? 'CLIENTE' : 'CLOSER';
            return `${who}: ${String(m.text || '').slice(0, 500)}`;
          })
          .join('\n');

        const closerPrompt = `Responda ao cliente no WhatsApp como CLOSER ELITE (curto, natural, objetivo, máximo 1 pergunta estratégica).

Lead: ${leadName} (${leadCompany}, ${leadRole})
Oferta real (não invente descontos/garantias): ${offerContext}

Conversa:
${recentHistory || '(Inicie a abordagem comercial com abertura natural e pergunta de qualificação.)'}`;

        const aiRes = await generateGeminiContentResilient(ai, {
          contents: closerPrompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: CLOSER_ELITE_SYSTEM_INSTRUCTION,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                replyMessage: {
                  type: Type.STRING,
                  description: 'Mensagem curta e pronta para enviar ao cliente no WhatsApp.',
                },
                salesStage: {
                  type: Type.STRING,
                  description: 'Ex: Etapa 1 — Perfil, Etapa 2 — Valor, Etapa 3 — Objeção, Etapa 4 — Fechamento.',
                },
                closingTechnique: {
                  type: Type.STRING,
                  description: 'Técnica curta aplicada (ex: Quebra de Objeção, Fechamento Direto).',
                },
                nextCommercialGoal: {
                  type: Type.STRING,
                  description: 'Próximo avanço em até 6 palavras.',
                },
              },
              required: ['replyMessage', 'salesStage', 'closingTechnique', 'nextCommercialGoal'],
            },
          },
        });

        const parsed = JSON.parse((aiRes.text || '{}').trim()) as {
          replyMessage?: string;
          salesStage?: string;
          closingTechnique?: string;
          nextCommercialGoal?: string;
        };
        return res.json({
          ok: true,
          closerReply: {
            replyMessage: (parsed.replyMessage || '').trim(),
            salesStage: (parsed.salesStage || 'Etapa 1 — Perfil').trim(),
            closingTechnique: (parsed.closingTechnique || 'Condução Consultiva').trim(),
            nextCommercialGoal: (parsed.nextCommercialGoal || 'Avançar na venda').trim(),
          },
        });
      }

      // Default: analyze_and_coach (Diagnóstico + 3 Respostas do CLOSER ELITE)
      const coachPrompt = `Analise esta conversa de WhatsApp sob a metodologia CLOSER ELITE e entregue um plano cirúrgico para avançar ou fechar a venda.

Contexto do lead:
- Nome: ${leadName} | Empresa: ${leadCompany} | Cargo/Segmento: ${leadRole} | Estágio atual: ${leadStage}
- O que estamos vendendo/ofertando (não invente descontos, garantias ou condições fora disto): ${offerContext}

Histórico da conversa:
${historyLines || '(Conversa ainda não iniciada. Sugira abordagens de abertura da Etapa 1 com foco em identificar perfil e despertar interesse.)'}

Entregue em português do Brasil:
1. "salesStage": Em qual das 4 etapas do Closer Elite o cliente está (Etapa 1 — Identificar Perfil, Etapa 2 — Despertar Interesse e Valor, Etapa 3 — Quebra de Objeção, ou Etapa 4 — Fechamento).
2. "detectedObjection": Objeção principal ou sinal de compra detectado na última fala (ex: Está muito caro, Vou pensar, Falar com sócio, Medo de não funcionar, Já tem fornecedor, Interesse em fechar).
3. "hiddenBarrier": O verdadeiro motivo/barreira oculta por trás da fala do cliente (1 frase).
4. "temperature": Frio, Morno, Quente ou Risco de Perda.
5. "tacticalAnalysis": Leitura tática curta (2-3 frases) avaliando a última resposta e explicando como conduzir sem confrontar e sem dar desconto automático.
6. "nextCommercialAction": O próximo avanço comercial concreto (ex: Descobrir critério de valor, Validar objeção com sócio, Conduzir para fechamento por escolha, Confirmar pagamento/contratação).
7. "responses": Exatamente 3 mensagens prontas para WhatsApp no padrão CLOSER ELITE — humanas, diretas, sem textão, no máximo 1 pergunta estratégica por mensagem — aplicando técnicas reais (ex: Quebra de Objeção em 5 passos, Fechamento por Benefício, Fechamento por Segurança, Fechamento por Escolha ou Fechamento Direto).
8. "suggestedKeywords": Lista de 4 a 8 palavras-chave separadas por vírgula para automatizar essa objeção na Outvance.
9. "recommendedStage": Melhor próximo estágio no funil (novo, contatado, respondeu, qualificado ou descartado).`;

      const aiRes = await generateGeminiContentResilient(ai, {
        contents: coachPrompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction: CLOSER_ELITE_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              salesStage: {
                type: Type.STRING,
                description: 'Etapa da venda (Etapa 1 a Etapa 4).',
              },
              detectedObjection: {
                type: Type.STRING,
                description: 'Nome curto da objeção ou intenção detectada.',
              },
              hiddenBarrier: {
                type: Type.STRING,
                description: 'Motivo real por trás da objeção ou dúvida do cliente.',
              },
              temperature: {
                type: Type.STRING,
                description: 'Frio, Morno, Quente ou Risco de Perda.',
              },
              tacticalAnalysis: {
                type: Type.STRING,
                description: 'Diagnóstico direto e orientação estratégica de condução.',
              },
              nextCommercialAction: {
                type: Type.STRING,
                description: 'Próxima ação comercial desejada.',
              },
              suggestedKeywords: {
                type: Type.STRING,
                description: 'Palavras-chave separadas por vírgula para criar regra de automação.',
              },
              recommendedStage: {
                type: Type.STRING,
                description: 'Um entre: novo, contatado, respondeu, qualificado, descartado.',
              },
              responses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    technique: {
                      type: Type.STRING,
                      description: 'Técnica Closer Elite aplicada (ex: Quebra de Objeção + Pergunta Estratégica, Fechamento por Segurança, Fechamento por Escolha, Fechamento Direto).',
                    },
                    whyItWorks: {
                      type: Type.STRING,
                      description: 'Explicação em 1 frase de como conduz o cliente ao próximo passo.',
                    },
                    message: {
                      type: Type.STRING,
                      description: 'Texto pronto para WhatsApp (humano, objetivo, sem textão).',
                    },
                  },
                  required: ['technique', 'whyItWorks', 'message'],
                },
              },
            },
            required: [
              'salesStage',
              'detectedObjection',
              'hiddenBarrier',
              'temperature',
              'tacticalAnalysis',
              'nextCommercialAction',
              'suggestedKeywords',
              'recommendedStage',
              'responses',
            ],
          },
        },
      });

      const parsed = JSON.parse((aiRes.text || '{}').trim());
      return res.json({ ok: true, analysis: parsed });
    } catch (err) {
      const meta = extractGeminiErrorMeta(err);
      const userMsg = formatGeminiErrorForUser(err);
      console.error('Gemini objection-coach error:', meta.rawMessage.slice(0, 400));
      return res.status(meta.isQuotaExceeded ? 429 : 502).json({
        ok: false,
        error: `Falha no Agente CLOSER ELITE: ${userMsg}`,
      });
    }
  });

  // =========================================================================
  // Exclusive Legal Process Concierge & DataJud API Routes
  // =========================================================================

  app.get(
    '/api/saas/legal-process/state',
    requireAuth,
    requireApproved,
    requireLegalProcessExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const [config, clients, consultations] = await Promise.all([
          getLegalProcessConfigForUser(uid),
          listLegalClientsForUser(uid),
          listLegalConsultationsForUser(uid),
        ]);
        return res.json({
          ok: true,
          config: {
            ...config,
            datajudConfigured: Boolean((process.env.DATAJUD_API_KEY || '').trim()),
          },
          clients,
          consultations,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao carregar módulo processual.');
      }
    }
  );

  app.patch(
    '/api/saas/legal-process/config',
    requireAuth,
    requireApproved,
    requireLegalProcessExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as {
          enabled?: boolean;
          instanceId?: string;
          sheetUrl?: string;
          autoSyncOnMessage?: boolean;
        };

        let sheetProvider: string | undefined;
        if (typeof body.sheetUrl === 'string' && body.sheetUrl.trim()) {
          const check = isSafeCloudSheetUrl(body.sheetUrl.trim());
          if (!check.valid) {
            return res.status(400).json({ ok: false, error: check.reason || 'URL inválida.' });
          }
          sheetProvider = check.provider || 'google_sheets';
        } else if (typeof body.sheetUrl === 'string' && body.sheetUrl.trim() === '') {
          sheetProvider = 'manual';
        }

        const updated = await upsertLegalProcessConfigForUser(uid, {
          ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
          ...(body.instanceId !== undefined ? { instanceId: String(body.instanceId) } : {}),
          ...(body.sheetUrl !== undefined ? { sheetUrl: body.sheetUrl.trim() } : {}),
          ...(sheetProvider !== undefined ? { sheetProvider } : {}),
          ...(body.autoSyncOnMessage !== undefined
            ? { autoSyncOnMessage: Boolean(body.autoSyncOnMessage) }
            : {}),
        });

        return res.json({
          ok: true,
          config: {
            ...updated,
            datajudConfigured: Boolean((process.env.DATAJUD_API_KEY || '').trim()),
          },
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao salvar configuração processual.');
      }
    }
  );

  app.post(
    '/api/saas/legal-process/sync-sheet',
    requireAuth,
    requireApproved,
    requireLegalProcessExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as { sheetUrl?: string };
        const result = await syncCloudSpreadsheetForUser(uid, body.sheetUrl);
        const [config, clients] = await Promise.all([
          getLegalProcessConfigForUser(uid),
          listLegalClientsForUser(uid),
        ]);
        if (!result.ok) {
          return res.status(400).json({
            ok: false,
            error: result.error || result.statusMessage,
            config: {
              ...config,
              datajudConfigured: Boolean((process.env.DATAJUD_API_KEY || '').trim()),
            },
            clients,
          });
        }
        return res.json({
          ok: true,
          importedCount: result.importedCount,
          message: result.statusMessage,
          config: {
            ...config,
            datajudConfigured: Boolean((process.env.DATAJUD_API_KEY || '').trim()),
          },
          clients,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao sincronizar planilha na nuvem.');
      }
    }
  );

  app.post(
    '/api/saas/legal-process/clients',
    requireAuth,
    requireApproved,
    requireLegalProcessExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as {
          id?: string;
          clientName?: string;
          cpf?: string;
          processNumber?: string;
          tribunal?: string;
        };
        const client = await upsertLegalClientForUser(uid, {
          id: body.id,
          clientName: body.clientName || '',
          cpf: body.cpf || '',
          processNumber: body.processNumber || '',
          tribunal: body.tribunal || '',
          source: 'manual',
        });
        const clients = await listLegalClientsForUser(uid);
        return res.json({ ok: true, client, clients });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao salvar cliente processual.');
      }
    }
  );

  app.post(
    '/api/saas/legal-process/clients/import',
    requireAuth,
    requireApproved,
    requireLegalProcessExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as { csvText?: string; replaceAll?: boolean };
        const rows = parseSpreadsheetCsv(body.csvText || '');
        if (rows.length === 0) {
          return res.status(400).json({
            ok: false,
            error:
              'Nenhuma linha válida encontrada. Use as 4 colunas: Nome do Cliente, CPF (11 dígitos), Número do Processo (CNJ) e Tribunal (ex: TRT2, TRT15, TST).',
          });
        }
        const importedCount = await replaceOrUpsertSyncedLegalClientsForUser(
          uid,
          rows,
          'csv_import',
          Boolean(body.replaceAll)
        );
        const clients = await listLegalClientsForUser(uid);
        return res.json({ ok: true, importedCount, clients });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao importar planilha CSV.');
      }
    }
  );

  app.delete(
    '/api/saas/legal-process/clients/:id',
    requireAuth,
    requireApproved,
    requireLegalProcessExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        await deleteLegalClientForUser(uid, req.params.id);
        const clients = await listLegalClientsForUser(uid);
        return res.json({ ok: true, clients });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao remover registro da planilha.');
      }
    }
  );

  app.post(
    '/api/saas/legal-process/simulate',
    requireAuth,
    requireApproved,
    requireLegalProcessExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const email = req.user!.email || '';
        const body = (req.body || {}) as {
          action?: 'message' | 'close_session';
          phone?: string;
          senderName?: string;
          message?: string;
        };
        const cleanPhone = sanitizePhoneDigits(body.phone || '5511999990001') || '5511999990001';

        if (body.action === 'close_session') {
          const existing = await findLeadSessionByPhone(uid, cleanPhone);
          if (existing) {
            await updateLeadSessionControlForUser(uid, existing.id, {
              status: 'closed',
              commercialStatus: 'Atendimento encerrado pelo operador',
              handoffAlertActive: false,
              handoffAlertReason: '',
            });
            await updateLeadSessionLegalStateForUser(uid, existing.id, 'idle', '');
          }
          return res.json({
            ok: true,
            closed: true,
            message:
              'Atendimento marcado como encerrado. Se o cliente enviar nova mensagem, o robô reativará automaticamente.',
          });
        }

        const msgText = (body.message || '').trim();
        if (!msgText) {
          return res.status(400).json({ ok: false, error: 'Digite uma mensagem para testar.' });
        }

        const result = await runLegalProcessConciergeInbound({
          ownerUid: uid,
          ownerEmail: email,
          phone: cleanPhone,
          senderName: (body.senderName || 'Cliente Teste').trim(),
          body: msgText,
          simulateOnly: true,
        });

        const consultations = await listLegalConsultationsForUser(uid);
        return res.json({
          ok: true,
          result,
          consultations,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao executar simulação do fluxo processual.');
      }
    }
  );

  // ============================================================================
  // Site com IA + Prospecção + Cobrança Pix + Entrega Automática
  // ============================================================================
  app.get('/api/saas/site-studio/state', requireAuth, requireApproved, requireSiteStudioExclusive, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const baseUrl = resolveServerBaseUrl(req);
      const [config, projects, charges, metrics] = await Promise.all([
        getSiteStudioConfigForUser(uid),
        listSiteProjectsForUser(uid),
        listSitePixChargesForUser(uid),
        computeSiteStudioMetrics(uid),
      ]);
      return res.json({
        ok: true,
        config,
        webhookUrl: `${baseUrl}/api/public/pix-webhook/${encodeURIComponent(uid)}`,
        projects,
        charges,
        metrics,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao carregar módulo Site com IA.');
    }
  });

  app.patch('/api/saas/site-studio/config', requireAuth, requireApproved, requireSiteStudioExclusive, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const baseUrl = resolveServerBaseUrl(req);
      const config = await updateSiteStudioConfigForUser(uid, req.body || {});
      return res.json({
        ok: true,
        config,
        webhookUrl: `${baseUrl}/api/public/pix-webhook/${encodeURIComponent(uid)}`,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao salvar configurações Pix e entrega.');
    }
  });

  app.post('/api/saas/leads/companies', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    const { code, category } = req.body || {};
    if (typeof code !== 'string' || !/^\d{7}$/.test(code) ||
        typeof category !== 'string' || !Object.hasOwn(categories, category)) {
      return res.status(400).json({ error: 'Selecione a cidade e o nicho na lista.' });
    }
    try {
      const contacts = await searchCompanies(code, category as keyof typeof categories);
      return res.json({ ok: true, contacts });
    } catch {
      return res.status(503).json({ error: 'Cadastro de CNPJs indisponível no momento.' });
    }
  });

  app.post('/api/saas/leads/openstreetmap', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    const { code, category } = req.body || {};
    if (typeof code !== 'string' || !/^\d{7}$/.test(code) ||
        typeof category !== 'string' || !Object.hasOwn(categories, category)) {
      return res.status(400).json({ error: 'Selecione a cidade e o nicho na lista.' });
    }
    try {
      const contacts = await searchOsm(code, category as keyof typeof categories);
      return res.json({ ok: true, contacts });
    } catch {
      return res.status(503).json({ error: 'O OpenStreetMap está ocupado. Tente novamente em alguns instantes ou abra o Google Maps.' });
    }
  });

  // Prevent cached clients from using billed Places searches or test requests.
  app.all(['/api/saas/leads/maps', '/api/saas/site-studio/prospect', '/api/saas/maps-key'],
    (req, res, next) => {
      if (req.method === 'POST' || req.method === 'PUT') {
        return res.status(410).json({ error: 'Atualize a página para usar a pesquisa gratuita sem chave.' });
      }
      return next();
    });

  app.route('/api/saas/maps-key')
    .all(requireAuth, requireApproved, (_req, res, next) => {
      res.set('Cache-Control', 'no-store');
      next();
    })
    .get(async (req: AuthRequest, res) => {
      try {
        const personal = Boolean(await readMapsKey(req.user!.uid));
        return res.json({ ok: true, personal, shared: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim() || process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()) });
      } catch {
        return res.status(503).json({ error: 'Não foi possível consultar a configuração do Maps.' });
      }
    })
    .post(async (req: AuthRequest, res) => {
      try {
        const key = await readMapsKey(req.user!.uid);
        if (!key) return res.status(400).json({ error: 'Nenhuma chave pessoal salva nesta conta.' });
        const issue = await testMapsKey(key);
        return res.json({ ok: true, issue });
      } catch {
        return res.status(503).json({ error: 'Não foi possível consultar a chave salva.' });
      }
    })
    .put(async (req: AuthRequest, res) => {
      try {
        const error = await validateAndSaveMapsKey(req.user!.uid, req.body?.key);
        if (error) return res.status(400).json({ error });
        return res.json({ ok: true, personal: true, shared: false });
      } catch {
        return res.status(503).json({ error: 'Não foi possível confirmar a gravação da chave. Tente novamente.' });
      }
    })
    .delete(async (req: AuthRequest, res) => {
      try {
        await removeMapsKey(req.user!.uid);
        return res.json({ ok: true, personal: false, shared: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim() || process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()) });
      } catch {
        return res.status(503).json({ error: 'Não foi possível remover a chave.' });
      }
    });

  app.post('/api/saas/leads/maps', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    const { niche, city, pageToken } = req.body || {};
    if ([niche, city].some(v => typeof v !== 'string' || !v.trim() || v.length > 120) ||
        (pageToken !== undefined && (typeof pageToken !== 'string' || pageToken.length > 4096))) {
      return res.status(400).json({ ok: false, error: 'Confira o nicho e a cidade e refaça a pesquisa.' });
    }
    try {
      const result = await prospectBusinessesWithGoogleMapsPlaces({
        niche: niche.trim(), city: city.trim(), limit: 20, pageToken, ownerUid: req.user!.uid,
      });
      return res.json({ ok: true, source: 'google_maps_places', ...result });
    } catch (err) {
      return sendRouteError(res, err, 'Não foi possível consultar o Google Maps.');
    }
  });

  app.post('/api/saas/site-studio/prospect', requireAuth, requireApproved, requireSiteStudioExclusive, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body || {}) as {
        niche?: string;
        city?: string;
        limit?: number;
        saveToWorkspace?: boolean;
      };
      const niche = (body.niche || '').trim();
      const city = (body.city || '').trim();
      if (!niche || !city) {
        return res.status(400).json({
          ok: false,
          error: 'Informe o nicho e a cidade para buscar empresas reais.',
        });
      }

      const config = await getSiteStudioConfigForUser(uid);
      const requestedLimit = Math.min(
        30,
        Math.max(3, Number(body.limit) || config.dailyProspectLimit || 15)
      );

      const source = 'google_maps_places';
      const { candidates, citations } = await prospectBusinessesWithGoogleMapsPlaces({
        niche,
        city,
        limit: requestedLimit,
        ownerUid: uid,
      });

      let savedLeadsCount = 0;
      const createdProjects: Awaited<ReturnType<typeof createSiteProjectForUser>>[] = [];

      if (body.saveToWorkspace) {
        const existingProjects = await listSiteProjectsForUser(uid);
        const existingTails = new Set(
          existingProjects.map((p) => sanitizePhoneDigits(p.phone).slice(-8)).filter((t) => t.length === 8)
        );
        const existingNames = new Set(
          existingProjects.map((p) => `${p.businessName.toLowerCase()}::${p.city.toLowerCase()}`)
        );

        const candidatesWithPhones = candidates.filter((c) => c.phone.length >= 10);
        let insertedLeadsMap = new Map<string, string>();
        if (candidatesWithPhones.length > 0) {
          const bulkRes = await bulkCreateLeadsForUser(
            uid,
            candidatesWithPhones.map((c) => ({
              name: c.name,
              phone: c.phone,
              company: c.name,
              role: niche,
              city,
              niche,
              mapsUrl: c.sourceUrl,
              notes: c.notes || c.address,
            })),
            niche
          );
          savedLeadsCount = bulkRes.insertedCount;
          for (const l of bulkRes.leads) {
            insertedLeadsMap.set(sanitizePhoneDigits(l.phone).slice(-8), l.id);
          }
        }

        for (const c of candidates) {
          const tail = sanitizePhoneDigits(c.phone).slice(-8);
          const nameKey = `${c.name.toLowerCase()}::${city.toLowerCase()}`;
          if ((tail.length === 8 && existingTails.has(tail)) || existingNames.has(nameKey)) {
            continue;
          }
          const created = await createSiteProjectForUser(uid, {
            leadId: tail.length === 8 ? insertedLeadsMap.get(tail) || '' : '',
            businessName: c.name,
            contactName: c.name,
            phone: c.phone,
            niche,
            city,
            address: c.address,
            currentWebsite: c.currentWebsite,
            sourceUrl: c.sourceUrl,
            priceBrl: config.defaultPriceBrl,
            status: 'rascunho',
          });
          if (c.photoNames?.length) await attachMapsPhotoNames(uid, created, c.photoNames);
          createdProjects.push(created);
          if (tail.length === 8) existingTails.add(tail);
          existingNames.add(nameKey);
        }
      }

      const [projects, metrics] = await Promise.all([
        listSiteProjectsForUser(uid),
        computeSiteStudioMetrics(uid),
      ]);

      return res.json({
        ok: true,
        source,
        notice: 'Resultados do Google Maps.',
        candidates,
        citations,
        savedLeadsCount,
        createdCount: createdProjects.length,
        projects,
        metrics,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao prospectar empresas no nicho informado.');
    }
  });

  app.post('/api/saas/site-studio/import-leads', requireAuth, requireApproved, requireSiteStudioExclusive, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body || {}) as {
        leadIds?: string[];
        niche?: string;
        candidates?: Array<{
          name: string;
          phone?: string;
          address?: string;
          currentWebsite?: string;
          sourceUrl?: string;
          notes?: string;
        }>;
        nicheLabel?: string;
        cityLabel?: string;
      };

      const [config, existingProjects, allLeads] = await Promise.all([
        getSiteStudioConfigForUser(uid),
        listSiteProjectsForUser(uid),
        listLeadsForSiteStudioImport(uid),
      ]);

      const existingLeadIds = new Set(existingProjects.map((p) => p.leadId).filter(Boolean));
      const existingTails = new Set(
        existingProjects.map((p) => sanitizePhoneDigits(p.phone).slice(-8)).filter((t) => t.length === 8)
      );
      const existingNames = new Set(
        existingProjects.map((p) => `${p.businessName.toLowerCase()}::${p.city.toLowerCase()}`)
      );

      let createdCount = 0;
      let savedLeadsCount = 0;

      // Mode A: import selected prospected candidates from search results
      if (Array.isArray(body.candidates) && body.candidates.length > 0) {
        const niche = (body.nicheLabel || body.niche || 'Negócios Locais').trim();
        const city = (body.cityLabel || '').trim();
        const withPhones = body.candidates.filter((c) => sanitizePhoneDigits(c.phone || '').length >= 10);
        const leadMap = new Map<string, string>();

        if (withPhones.length > 0) {
          const bulkRes = await bulkCreateLeadsForUser(
            uid,
            withPhones.map((c) => ({
              name: c.name,
              phone: sanitizePhoneDigits(c.phone || ''),
              company: c.name,
              role: niche,
              city,
              niche,
              mapsUrl: c.sourceUrl || '',
              notes: c.notes || c.address || '',
            })),
            niche
          );
          savedLeadsCount = bulkRes.insertedCount;
          for (const l of bulkRes.leads) {
            leadMap.set(sanitizePhoneDigits(l.phone).slice(-8), l.id);
          }
        }

        for (const c of body.candidates.slice(0, 50)) {
          const cleanName = (c.name || '').trim();
          if (!cleanName) continue;
          const digits = sanitizePhoneDigits(c.phone || '');
          const tail = digits.slice(-8);
          const nameKey = `${cleanName.toLowerCase()}::${city.toLowerCase()}`;
          if ((tail.length === 8 && existingTails.has(tail)) || existingNames.has(nameKey)) {
            continue;
          }
          await createSiteProjectForUser(uid, {
            leadId: tail.length === 8 ? leadMap.get(tail) || '' : '',
            businessName: cleanName,
            contactName: cleanName,
            phone: digits,
            niche,
            city,
            address: c.address || city,
            currentWebsite: c.currentWebsite || '',
            sourceUrl: c.sourceUrl || '',
            priceBrl: config.defaultPriceBrl,
            status: 'rascunho',
          });
          createdCount += 1;
          if (tail.length === 8) existingTails.add(tail);
          existingNames.add(nameKey);
        }
      } else {
        // Mode B: import from existing CRM leads
        const targetIdSet = Array.isArray(body.leadIds) && body.leadIds.length > 0
          ? new Set(body.leadIds)
          : null;

        const filtered = allLeads
          .filter((l) => {
            if (l.stage === 'descartado') return false;
            if (targetIdSet && !targetIdSet.has(l.id)) return false;
            if (body.niche && body.niche !== 'todos' && (l.niche || 'Geral') !== body.niche) {
              return false;
            }
            return true;
          })
          .slice(0, 50);

        for (const l of filtered) {
          if (existingLeadIds.has(l.id)) continue;
          const tail = sanitizePhoneDigits(l.phone).slice(-8);
          if (tail.length === 8 && existingTails.has(tail)) continue;
          await createSiteProjectForUser(uid, {
            leadId: l.id,
            businessName: (l.company || l.name).trim(),
            contactName: l.name.trim(),
            phone: l.phone,
            niche: l.niche || l.role || 'Negócios Locais',
            city: l.city || '',
            sourceUrl: l.mapsUrl || '',
            priceBrl: config.defaultPriceBrl,
            status: 'rascunho',
          });
          createdCount += 1;
          existingLeadIds.add(l.id);
          if (tail.length === 8) existingTails.add(tail);
        }
      }

      const [projects, metrics] = await Promise.all([
        listSiteProjectsForUser(uid),
        computeSiteStudioMetrics(uid),
      ]);

      return res.json({
        ok: true,
        createdCount,
        savedLeadsCount,
        projects,
        metrics,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao importar leads para o Site com IA.');
    }
  });

  app.post('/api/saas/site-studio/projects', requireAuth, requireApproved, requireSiteStudioExclusive, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const body = (req.body || {}) as {
        businessName?: string;
        contactName?: string;
        phone?: string;
        niche?: string;
        city?: string;
        address?: string;
        priceBrl?: number;
        autoGenerateAi?: boolean;
      };
      if (!body.businessName?.trim()) {
        return res.status(400).json({ ok: false, error: 'Informe o nome da empresa.' });
      }
      const config = await getSiteStudioConfigForUser(uid);
      const niche = (body.niche || 'Negócios Locais').trim();
      const city = (body.city || '').trim();
      const phone = sanitizePhoneDigits(body.phone || '');

      let generatedPayload: SiteProjectPayload | undefined;
      let status = 'rascunho';
      if (body.autoGenerateAi) {
        const gen = await generateSitePayloadWithGemini({
          businessName: body.businessName.trim(),
          niche,
          city,
          phone,
          address: body.address,
        });
        generatedPayload = gen.payload;
        status = 'previa_gerada';
      }

      const project = await createSiteProjectForUser(uid, {
        businessName: body.businessName.trim(),
        contactName: body.contactName?.trim() || body.businessName.trim(),
        phone,
        niche,
        city,
        address: body.address || '',
        priceBrl: body.priceBrl || config.defaultPriceBrl,
        sitePayload: generatedPayload,
        status,
      });
      const metrics = await computeSiteStudioMetrics(uid);
      return res.status(201).json({ ok: true, project, metrics });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar projeto de site.');
    }
  });

  app.post(
    '/api/saas/site-studio/projects/batch-generate',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as { projectIds?: string[]; onlyDrafts?: boolean };
        const allProjects = await listSiteProjectsForUser(uid);
        const targets = (
          Array.isArray(body.projectIds) && body.projectIds.length > 0
            ? allProjects.filter((p) => body.projectIds!.includes(p.id))
            : allProjects.filter((p) => (body.onlyDrafts === false ? true : p.status === 'rascunho'))
        ).slice(0, 12);

        let generatedCount = 0;
        for (const proj of targets) {
          const gen = await generateSitePayloadWithGemini({
            businessName: proj.businessName,
            niche: proj.niche,
            city: proj.city,
            phone: proj.phone,
            address: proj.address,
            client: proj.sitePayload?.client,
          });
          await updateSiteProjectForUser(uid, proj.id, {
            sitePayload: gen.payload,
            status:
              proj.status === 'pago' || proj.status === 'entregue' || proj.status === 'aguardando_pix'
                ? proj.status
                : 'previa_gerada',
          });
          generatedCount += 1;
        }

        const [projects, metrics] = await Promise.all([
          listSiteProjectsForUser(uid),
          computeSiteStudioMetrics(uid),
        ]);
        return res.json({ ok: true, generatedCount, projects, metrics });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao gerar prévias em lote.');
      }
    }
  );

  app.post(
    '/api/saas/site-studio/projects/:id/generate',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const project = await getSiteProjectByIdForUser(uid, req.params.id);
        if (!project) {
          return res.status(404).json({ ok: false, error: 'Projeto de site não encontrado.' });
        }
        const gen = await generateSitePayloadWithGemini({
          businessName: project.businessName,
          niche: project.niche,
          city: project.city,
          phone: project.phone,
          address: project.address,
          client: project.sitePayload?.client,
        });
        const nextStatus =
          project.status === 'rascunho' ? 'previa_gerada' : project.status;
        const updated = await updateSiteProjectForUser(uid, project.id, {
          sitePayload: gen.payload,
          status: nextStatus,
        });
        const metrics = await computeSiteStudioMetrics(uid);
        return res.json({ ok: true, usedAi: gen.usedAi, project: updated, metrics });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao gerar prévia com IA.');
      }
    }
  );

  app.patch(
    '/api/saas/site-studio/projects/:id',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const updated = await updateSiteProjectForUser(uid, req.params.id, req.body || {});
        if (!updated) {
          return res.status(404).json({ ok: false, error: 'Projeto de site não encontrado.' });
        }
        const metrics = await computeSiteStudioMetrics(uid);
        return res.json({ ok: true, project: updated, metrics });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao atualizar projeto de site.');
      }
    }
  );

  app.delete(
    '/api/saas/site-studio/projects/:id',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        await deleteSiteProjectForUser(uid, req.params.id);
        const metrics = await computeSiteStudioMetrics(uid);
        return res.json({ ok: true, metrics });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao remover projeto de site.');
      }
    }
  );

  app.post(
    '/api/saas/site-studio/projects/:id/send-whatsapp',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as { instanceId?: string; message?: string };
        const [project, config, userInstances] = await Promise.all([
          getSiteProjectByIdForUser(uid, req.params.id),
          getSiteStudioConfigForUser(uid),
          listInstancesForUser(uid),
        ]);
        if (!project) {
          return res.status(404).json({ ok: false, error: 'Projeto não encontrado.' });
        }
        const cleanPhone = sanitizePhoneDigits(project.phone);
        if (cleanPhone.length < 10) {
          return res.status(400).json({
            ok: false,
            error: 'Adicione um número de WhatsApp válido ao projeto antes de enviar.',
          });
        }

        const inst =
          (body.instanceId && userInstances.find((i) => i.id === body.instanceId)) ||
          (config.defaultInstanceId &&
            userInstances.find((i) => i.id === config.defaultInstanceId && isInstanceConnectedLive(i))) ||
          userInstances.find((i) => isInstanceConnectedLive(i));

        if (!inst || !isInstanceConnectedLive(inst)) {
          return res.status(409).json({
            ok: false,
            error: 'Conecte uma instância WhatsApp antes de enviar a prévia.',
          });
        }

        const baseUrl = resolveServerBaseUrl(req);
        const previewUrl = `${baseUrl}/site-preview/${encodeURIComponent(project.slug)}`;
        const defaultMsg =
          `Olá ${project.contactName || project.businessName}! Preparei uma prévia exclusiva de site profissional para a ${project.businessName}: ${previewUrl}\n\n` +
          `Se gostar do visual, já deixei pronto para ativarmos hoje.`;

        const renderedMessage = (body.message?.trim() || defaultMsg)
          .replace(/\{\{?\s*site_preview_url\s*\}?\}/gi, previewUrl)
          .replace(/\{\{?\s*nome\s*\}?\}/gi, project.contactName || project.businessName)
          .replace(/\{\{?\s*empresa\s*\}?\}/gi, project.businessName);

        const outcome = await runWithInstanceLock(inst.id, () =>
          dispatchRealWhatsAppOnServer({
            instance: inst,
            phone: cleanPhone,
            message: renderedMessage,
            simulateTyping: true,
          })
        );

        await createMessageLogForUser(uid, {
          instanceId: inst.id,
          leadId: project.leadId || 'site_studio',
          campaignId: project.campaignId || 'site_studio_direct',
          leadName: project.contactName || project.businessName,
          phone: cleanPhone,
          direction: 'outbound',
          body: renderedMessage,
          status: outcome.ok ? 'sent' : 'failed',
          errorMessage: outcome.ok ? '' : outcome.error || 'Falha no envio.',
          externalId: outcome.messageId || '',
        }).catch(() => null);

        if (!outcome.ok) {
          return res.status(502).json({
            ok: false,
            error: outcome.error || 'Não foi possível entregar a mensagem no WhatsApp.',
          });
        }

        await incrementInstanceSentToday(uid, inst.id).catch(() => {});
        const updated = await updateSiteProjectForUser(uid, project.id, {
          status:
            project.status === 'pago' || project.status === 'entregue' || project.status === 'aguardando_pix'
              ? project.status
              : 'abordado',
          instanceId: inst.id,
        });
        const metrics = await computeSiteStudioMetrics(uid);
        return res.json({
          ok: true,
          messageId: outcome.messageId,
          project: updated,
          metrics,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao enviar prévia pelo WhatsApp.');
      }
    }
  );

  app.post(
    '/api/saas/site-studio/launch-campaign',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as {
          name?: string;
          instanceId?: string;
          aiAgentId?: string;
          niche?: string;
          messageTemplate?: string;
          minDelaySec?: number;
          maxDelaySec?: number;
          mode?: 'real' | 'simulacao';
          autoStart?: boolean;
        };

        const [config, userInstances, projects, allLeads, userSummary] = await Promise.all([
          getSiteStudioConfigForUser(uid),
          listInstancesForUser(uid),
          listSiteProjectsForUser(uid),
          listLeadsForSiteStudioImport(uid),
          getUserSummaryByUid(uid),
        ]);

        const mode = body.mode === 'simulacao' ? 'simulacao' : 'real';
        const resolvedInstId =
          body.instanceId ||
          config.defaultInstanceId ||
          userInstances.find((i) => isInstanceConnectedLive(i))?.id ||
          userInstances[0]?.id ||
          '';

        if (!resolvedInstId) {
          return res.status(400).json({
            ok: false,
            error: 'Crie ou selecione uma instância de WhatsApp antes de lançar a campanha.',
          });
        }

        if (mode === 'real') {
          const hasConnected =
            resolvedInstId === 'auto_rotate'
              ? userInstances.some((i) => isInstanceConnectedLive(i))
              : userInstances.some((i) => i.id === resolvedInstId && isInstanceConnectedLive(i));
          if (!hasConnected) {
            return res.status(409).json({
              ok: false,
              error: 'Conecte o QR Code do WhatsApp selecionado antes de iniciar disparos reais.',
            });
          }
        }

        // Ensure projects with phone are synced to leads table so the queue builder sees them
        const leadPhoneTails = new Set(
          allLeads.map((l) => sanitizePhoneDigits(l.phone).slice(-8)).filter((t) => t.length === 8)
        );
        const targetNiche = (body.niche || '').trim();
        const eligibleProjects = projects
          .filter((p) => {
            if (sanitizePhoneDigits(p.phone).length < 10) return false;
            if (targetNiche && targetNiche !== 'todos' && p.niche !== targetNiche) return false;
            return p.status === 'rascunho' || p.status === 'previa_gerada';
          })
          .slice(0, Math.min(30, Math.max(1, config.dailyProspectLimit || 30)));

        const missingLeads = eligibleProjects.filter(
          (p) => !leadPhoneTails.has(sanitizePhoneDigits(p.phone).slice(-8))
        );
        if (missingLeads.length > 0) {
          await bulkCreateLeadsForUser(
            uid,
            missingLeads.map((p) => ({
              name: p.contactName || p.businessName,
              phone: sanitizePhoneDigits(p.phone),
              company: p.businessName,
              role: p.niche,
              city: p.city,
              niche: p.niche,
              mapsUrl: p.sourceUrl,
            })),
            targetNiche || 'Negócios Locais'
          ).catch(() => null);
        }

        const allowAiAgent = Boolean(
          body.aiAgentId &&
            (userSummary?.plan === 'escala' || isSiteStudioExclusiveUser(req.user?.email))
        );
        const safeTemplate =
          (body.messageTemplate || '').trim() ||
          `{Olá|Oi} {{nome}}, tudo bem? Analisei a presença digital da {{empresa}} e preparei uma prévia exclusiva de site para vocês: {{site_preview_url}} — Posso te mostrar como funciona para atrair novos clientes aí na região?`;

        const campaign = await createCampaignForUser(uid, {
          name:
            (body.name || '').trim() ||
            `Site com IA · ${targetNiche && targetNiche !== 'todos' ? targetNiche : 'Prospecção'} (${new Date().toLocaleDateString('pt-BR')})`,
          instanceId: resolvedInstId,
          targetStage: 'novo',
          targetNiche: targetNiche && targetNiche !== 'todos' ? targetNiche : undefined,
          messageTemplate: safeTemplate,
          messagePool: [safeTemplate],
          drawStrategy: 'shuffle_no_repeat',
          shuffleLeads: true,
          batchSize: Math.min(30, config.dailyProspectLimit || 30),
          batchPauseSec: 120,
          simulateTyping: true,
          intervalMode: 'variable',
          intervalPreset: 'seguro',
          minDelaySec: Math.max(25, Number(body.minDelaySec) || 45),
          maxDelaySec: Math.max(45, Number(body.maxDelaySec) || 95),
          mode,
          totalLeads: eligibleProjects.length,
          aiAgentEnabled: allowAiAgent,
          aiAgentId: allowAiAgent ? body.aiAgentId : '',
        });

        const queued = await buildOrRefreshCampaignQueueForUser(uid, campaign.id);
        let activeCampaign = queued || campaign;

        if (body.autoStart !== false && (activeCampaign.pendingCount || 0) > 0) {
          const started = await updateCampaignControlStateForUser(uid, campaign.id, {
            status: 'em_execucao',
            pauseReason: '',
            accountHealthStatus: 'healthy',
            consecutiveFailures: 0,
            startedAt: new Date(),
            pausedAt: null,
            completedAt: null,
          });
          if (started) activeCampaign = started;
          setImmediate(() => {
            runControlledCampaignWorker(uid, campaign.id).catch(() => {});
          });
        }

        return res.status(201).json({
          ok: true,
          campaign: activeCampaign,
          eligibleCount: eligibleProjects.length,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao lançar campanha de prospecção de sites.');
      }
    }
  );

  app.post(
    '/api/saas/site-studio/projects/:id/pix',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as {
          amountBrl?: number;
          payerName?: string;
          sendWhatsapp?: boolean;
          instanceId?: string;
        };

        const charge = await createPixChargeForProject({
          uid,
          projectId: req.params.id,
          amountBrl: body.amountBrl,
          payerName: body.payerName,
        });

        const qrDataUrl = await QRCode.toDataURL(charge.pixPayload, { width: 320, margin: 1 });
        const baseUrl = resolveServerBaseUrl(req);
        const [project, config, metrics] = await Promise.all([
          getSiteProjectByIdForUser(uid, req.params.id),
          getSiteStudioConfigForUser(uid),
          computeSiteStudioMetrics(uid),
        ]);

        const checkoutUrl = project
          ? `${baseUrl}/checkout-pix/${encodeURIComponent(project.slug)}`
          : '';

        let whatsappSent = false;
        let whatsappError = '';
        if (body.sendWhatsapp && project) {
          const cleanPhone = sanitizePhoneDigits(project.phone);
          const userInstances = await listInstancesForUser(uid);
          const inst =
            (body.instanceId && userInstances.find((i) => i.id === body.instanceId)) ||
            (config.defaultInstanceId &&
              userInstances.find((i) => i.id === config.defaultInstanceId && isInstanceConnectedLive(i))) ||
            userInstances.find((i) => isInstanceConnectedLive(i));

          if (inst && isInstanceConnectedLive(inst) && cleanPhone.length >= 10) {
            const msg =
              `Perfeito, ${project.contactName || project.businessName}! Segue a ativação via Pix para colocarmos o site da ${project.businessName} no ar:\n\n` +
              `Valor: R$ ${Number(charge.amountBrl).toFixed(2).replace('.', ',')}\n` +
              `Link com QR Code: ${checkoutUrl}\n\n` +
              `Pix Copia e Cola:\n${charge.pixPayload}`;
            const outcome = await runWithInstanceLock(inst.id, () =>
              dispatchRealWhatsAppOnServer({
                instance: inst,
                phone: cleanPhone,
                message: msg,
                simulateTyping: true,
              })
            );
            whatsappSent = outcome.ok;
            if (!outcome.ok) whatsappError = outcome.error || 'Falha no envio WhatsApp.';
            await createMessageLogForUser(uid, {
              instanceId: inst.id,
              leadId: project.leadId || 'site_pix',
              campaignId: project.campaignId || 'site_pix',
              leadName: project.contactName || project.businessName,
              phone: cleanPhone,
              direction: 'outbound',
              body: msg,
              status: outcome.ok ? 'sent' : 'failed',
              errorMessage: whatsappError,
              externalId: outcome.messageId || '',
            }).catch(() => null);
            if (outcome.ok) {
              await incrementInstanceSentToday(uid, inst.id).catch(() => {});
            }
          } else {
            whatsappError = 'WhatsApp desconectado ou telefone ausente.';
          }
        }

        return res.status(201).json({
          ok: true,
          charge,
          qrDataUrl,
          checkoutUrl,
          project,
          metrics,
          whatsappSent,
          whatsappError,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao gerar cobrança Pix.');
      }
    }
  );

  app.post(
    '/api/saas/site-studio/charges/:id/confirm',
    requireAuth,
    requireApproved,
    requireSiteStudioExclusive,
    async (req: AuthRequest, res) => {
      try {
        const uid = req.user!.uid;
        const body = (req.body || {}) as { deliverNow?: boolean };
        const existing = await getSitePixChargeByIdForUser(uid, req.params.id);
        if (!existing) {
          return res.status(404).json({ ok: false, error: 'Cobrança Pix não encontrada.' });
        }

        const marked = await markPixChargePaidForUser({
          uid,
          chargeId: existing.id,
        });
        if (!marked) {
          return res.status(404).json({ ok: false, error: 'Falha ao confirmar pagamento Pix.' });
        }

        const config = await getSiteStudioConfigForUser(uid);
        let delivery: Awaited<ReturnType<typeof deliverSiteViaWhatsapp>> | null = null;
        if (body.deliverNow !== false && config.autoDeliverOnPix && marked.project) {
          delivery = await deliverSiteViaWhatsapp({
            uid,
            projectId: marked.project.id,
            chargeId: marked.charge.id,
            baseUrl: resolveServerBaseUrl(req),
          });
        }

        const [charges, projects, metrics] = await Promise.all([
          listSitePixChargesForUser(uid),
          listSiteProjectsForUser(uid),
          computeSiteStudioMetrics(uid),
        ]);

        return res.json({
          ok: true,
          charge: marked.charge,
          project: marked.project,
          delivery,
          charges,
          projects,
          metrics,
        });
      } catch (err) {
        return sendRouteError(res, err, 'Erro ao confirmar recebimento Pix.');
      }
    }
  );

  // Public Pix Webhook endpoint (protected by per-user secret token via timingSafeEqual)
  app.post('/api/public/pix-webhook/:ownerUid', async (req, res) => {
    try {
      const ownerUid = (req.params.ownerUid || '').trim();
      if (!isValidInstanceId(ownerUid)) {
        return res.status(400).json({ ok: false, error: 'Identificador de conta inválido.' });
      }

      const providedToken = String(
        req.headers['x-webhook-token'] || req.query.token || ''
      ).trim();
      const validToken = await verifySiteStudioWebhookToken(ownerUid, providedToken);
      if (!validToken) {
        return res.status(401).json({ ok: false, error: 'Token de webhook inválido.' });
      }

      const payload = (req.body || {}) as Record<string, unknown>;
      const paymentObj = (payload.payment || payload.data || {}) as Record<string, unknown>;
      const rawStatus = String(
        payload.status ||
          paymentObj.status ||
          payload.event ||
          payload.action ||
          ''
      ).toLowerCase();

      const isPaidEvent =
        rawStatus.includes('paid') ||
        rawStatus.includes('approved') ||
        rawStatus.includes('confirmed') ||
        rawStatus.includes('received') ||
        rawStatus === 'payment.updated';

      if (!isPaidEvent) {
        return res.json({ ok: true, ignored: true, reason: 'Evento não representa quitação Pix.' });
      }

      const txid = String(
        payload.txid || paymentObj.externalReference || paymentObj.txid || ''
      ).trim();
      const chargeId = String(payload.chargeId || '').trim();
      const externalChargeId = String(
        payload.externalChargeId || paymentObj.id || ''
      ).trim();

      const marked = await markPixChargePaidForUser({
        uid: ownerUid,
        chargeId: chargeId || undefined,
        txid: txid || undefined,
        externalChargeId: externalChargeId || undefined,
        webhookPayload: payload,
      });

      if (!marked) {
        return res.status(404).json({ ok: false, error: 'Cobrança Pix correspondente não encontrada.' });
      }

      const config = await getSiteStudioConfigForUser(ownerUid);
      let delivery: Awaited<ReturnType<typeof deliverSiteViaWhatsapp>> | null = null;
      if (config.autoDeliverOnPix && marked.project) {
        delivery = await deliverSiteViaWhatsapp({
          uid: ownerUid,
          projectId: marked.project.id,
          chargeId: marked.charge.id,
          baseUrl: resolveServerBaseUrl(req),
        });
      }

      return res.json({
        ok: true,
        chargeId: marked.charge.id,
        projectId: marked.project?.id || null,
        delivered: Boolean(delivery?.sent),
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao processar webhook Pix.');
    }
  });

  // Public HTML Preview / Published Site / Download / Pix Checkout routes (registered before SPA fallback)
  app.get('/site-preview/:slug', async (req, res) => {
    try {
      await ensureDbReadyForPublicRoute();
      const project = await getSiteProjectBySlugPublic(req.params.slug);
      if (!project) {
        return res.status(404).type('text/html; charset=utf-8').send('<h1>Prévia não encontrada</h1>');
      }
      await incrementSiteProjectPreviewViews(project.id, project.previewViews || 0).catch(() => {});
      const html = renderSitePreviewHtml({
        businessName: project.businessName,
        niche: project.niche,
        city: project.city,
        address: project.address,
        phone: project.phone,
        slug: project.slug,
        brandColor: project.brandColor,
        templateKey: project.templateKey,
        priceBrl: project.priceBrl,
        payload: await sitePayloadWithMapsPhotos(project.sitePayload),
        mode: 'preview',
        checkoutUrl: `/checkout-pix/${encodeURIComponent(project.slug)}`,
      });
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.type('text/html; charset=utf-8').send(html);
    } catch {
      return res.status(500).type('text/plain').send('Erro ao carregar prévia do site.');
    }
  });

  app.get('/site/:slug', async (req, res) => {
    try {
      await ensureDbReadyForPublicRoute();
      const project = await getSiteProjectBySlugPublic(req.params.slug);
      if (!project) {
        return res.status(404).type('text/html; charset=utf-8').send('<h1>Site não encontrado</h1>');
      }
      const html = renderSitePreviewHtml({
        businessName: project.businessName,
        niche: project.niche,
        city: project.city,
        address: project.address,
        phone: project.phone,
        slug: project.slug,
        brandColor: project.brandColor,
        templateKey: project.templateKey,
        priceBrl: project.priceBrl,
        payload: project.sitePayload,
        mode: 'published',
      });
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.type('text/html; charset=utf-8').send(html);
    } catch {
      return res.status(500).type('text/plain').send('Erro ao carregar site publicado.');
    }
  });

  app.get('/site/:slug/download', async (req, res) => {
    try {
      await ensureDbReadyForPublicRoute();
      const project = await getSiteProjectBySlugPublic(req.params.slug);
      if (!project) {
        return res.status(404).type('text/plain').send('Site não encontrado.');
      }
      const html = renderSitePreviewHtml({
        businessName: project.businessName,
        niche: project.niche,
        city: project.city,
        address: project.address,
        phone: project.phone,
        slug: project.slug,
        brandColor: project.brandColor,
        templateKey: project.templateKey,
        priceBrl: project.priceBrl,
        payload: project.sitePayload,
        mode: 'published',
      });
      const safeFile = project.slug.replace(/[^a-z0-9-]/gi, '') || 'site';
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFile}.html"`);
      return res.type('text/html; charset=utf-8').send(html);
    } catch {
      return res.status(500).type('text/plain').send('Erro ao baixar HTML do site.');
    }
  });

  app.get('/checkout-pix/:slug', async (req, res) => {
    try {
      await ensureDbReadyForPublicRoute();
      const project = await getSiteProjectBySlugPublic(req.params.slug);
      if (!project) {
        return res.status(404).type('text/html; charset=utf-8').send('<h1>Checkout não encontrado</h1>');
      }
      const config = await getSiteStudioConfigForUser(project.ownerUid);
      const existingCharge = await getLatestPixChargeForProjectPublic(project.id);
      const charge =
        existingCharge ||
        (config.pixKey.trim()
          ? await createPixChargeForProject({
              uid: project.ownerUid,
              projectId: project.id,
            }).catch(() => null)
          : null);
      if (!charge) {
        return res
          .status(400)
          .type('text/html; charset=utf-8')
          .send(
            '<h1>Chave Pix ainda não configurada</h1><p>O proprietário desta conta precisa cadastrar a chave Pix em Site com IA → Recebimento Pix.</p>'
          );
      }
      const qrDataUrl = await QRCode.toDataURL(charge.pixPayload, { width: 320, margin: 1 });
      const baseUrl = resolveServerBaseUrl(req);
      const html = renderPixCheckoutHtml({
        businessName: project.businessName,
        slug: project.slug,
        amountBrl: charge.amountBrl,
        txid: charge.txid,
        pixPayload: charge.pixPayload,
        qrDataUrl,
        status: charge.status,
        beneficiaryName: config.pixBeneficiaryName || 'Outvance Pixel',
        siteUrl: `${baseUrl}/site/${encodeURIComponent(project.slug)}`,
        previewUrl: `${baseUrl}/site-preview/${encodeURIComponent(project.slug)}`,
      });
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.type('text/html; charset=utf-8').send(html);
    } catch {
      return res.status(500).type('text/plain').send('Erro ao carregar checkout Pix.');
    }
  });

  return app;
}

async function bootstrap() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  try {
    await ensureDatabaseReady();
  } catch (err) {
    console.warn(
      'Database warmup deferred at boot:',
      err instanceof Error ? err.message : String(err)
    );
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Outvance server running on http://0.0.0.0:${PORT}`);
    // Auto-restore previously paired Baileys WhatsApp sessions and reset stale DB statuses when creds are missing
    listPersistedBaileysInstanceIds()
      .then(async (validIds) => {
        for (const id of validIds) {
          const credsPath = path.join(SESSIONS_ROOT, id, 'creds.json');
          if (fs.existsSync(credsPath)) {
            startBaileysSession(id).catch((err) => {
              console.error(`Falha ao restaurar sessão Baileys ${id}:`, err);
            });
          } else {
            await updateInstanceConnectionStatusById(id, {
              status: 'disconnected',
            }).catch(() => {});
          }
        }
      })
      .catch((err) => {
        console.error('Erro ao verificar sessões Baileys salvas:', err);
      });

    // Safe recovery of previously running campaigns after 6 seconds (allowing Baileys sockets to reconnect)
    setTimeout(() => {
      recoverRunningCampaignsOnBoot().catch(() => {});
    }, 6000);
  });
}

async function recoverRunningCampaignsOnBoot(allowConnectingRetry = true) {
  const runningCamps = await listRunningCampaignsForRecovery();
  for (const camp of runningCamps) {
    if (activeCampaignWorkers.has(camp.id)) continue;
    await resetStaleProcessingQueueItems(camp.id);
    if (camp.mode === 'simulacao') {
      runControlledCampaignWorker(camp.ownerUid, camp.id).catch(() => {});
      continue;
    }
    const instancesList = await listInstancesForUser(camp.ownerUid);
    const matchingInstances =
      camp.instanceId === 'auto_rotate'
        ? instancesList
        : instancesList.filter((i) => i.id === camp.instanceId);
    const ready = matchingInstances.some((i) => isInstanceConnectedLive(i));
    if (ready) {
      runControlledCampaignWorker(camp.ownerUid, camp.id).catch(() => {});
      continue;
    }
    const stillConnecting =
      allowConnectingRetry &&
      matchingInstances.some(
        (i) => i.engine === 'baileys_native' && baileysSessions.get(i.id)?.status === 'connecting'
      );
    if (stillConnecting) {
      setTimeout(() => {
        recoverRunningCampaignsOnBoot(false).catch(() => {});
      }, 8000);
      continue;
    }
    await updateCampaignControlStateForUser(camp.ownerUid, camp.id, {
      status: 'pausada',
      pauseReason:
        'Pausa automática após reinicialização do servidor: verifique a conexão do WhatsApp e clique em Retomar.',
      accountHealthStatus: 'warning',
      pausedAt: new Date(),
    }).catch(() => {});
  }
}

export {
  activeCampaignWorkers,
  baileysSessions,
  generateSitePayloadWithGemini,
  pausedCampaignSignals,
  prospectBusinessesWithGemini,
  recoverRunningCampaignsOnBoot,
  runAISalesReplyForSession,
  runControlledCampaignWorker,
};

if (!isServerlessRuntime && process.env.OUTVANCE_TEST_MODE !== '1') {
  bootstrap().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
