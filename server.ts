import 'dotenv/config';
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
  jidNormalizedUser,
  useMultiFileAuthState,
  type WASocket,
} from '@whiskeysockets/baileys';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { SAAS_PLANS, type SaaSPlanId } from './src/lib/plans.ts';
import { ensureDatabaseReady, hasDatabaseConfig } from './src/db/index.ts';
import {
  createPoolDrawer,
  renderProspectingMessage,
  resolveEffectivePool,
} from './src/lib/spintax.ts';
import type { DrawStrategy } from './src/types.ts';
import {
  ADMIN_EMAIL,
  BadRequestError,
  ForbiddenError,
  QuotaExceededError,
  approveOrRevokeEmailByAdmin,
  approvePendingTemplateForUser,
  buildOrRefreshCampaignQueueForUser,
  bulkCreateLeadsForUser,
  bulkDeleteLeadsForUser,
  bulkUpdateLeadSessionsStatusForUser,
  cancelPendingQueueItemsForCampaign,
  checkDailyQuotaForUser,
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
  getOrCreateUser,
  getSaaSBootstrapData,
  getTemplateAnalyticsForUser,
  getUserAccessState,
  getUserSummaryByUid,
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
  markMessageDeliveredByExternalId,
  markRegistrationNotified,
  recalculateCampaignCountersFromQueue,
  recordAIAgentErrorForUser,
  recordAutomationExecutionForUser,
  resolveTemplatesForCampaign,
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
  updateLeadSessionControlForUser,
  updateLeadStageForUser,
  updateMessageTemplateForUser,
  updateUserPlan,
  updateUserWorkspace,
  upsertLeadAiConfigForUser,
  upsertLeadSessionForUser,
} from './src/db/saas.ts';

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
  if (/banned|banid|blocked|bloquead|restricted|restrit|spam|abuse|rate-overlimit|429|403/.test(text)) {
    return {
      restricted: true,
      reason: 'Sinal de restrição ou limite temporário retornado pela integração WhatsApp',
    };
  }
  return { restricted: false, reason: '' };
}

async function sleepInterruptibleForCampaign(campaignId: string, totalMs: number): Promise<boolean> {
  const stepMs = 500;
  let remaining = Math.max(0, totalMs);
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

    const [ownerProfile, libraryTemplates, userAgents] = await Promise.all([
      getUserSummaryByUid(ownerUid),
      resolveTemplatesForCampaign(ownerUid, campaign),
      campaign.aiAgentId ? listAgentsForUser(ownerUid) : Promise.resolve([]),
    ]);
    const ownerSellerName = ownerProfile?.displayName || '';
    const linkedAgent = campaign.aiAgentId
      ? userAgents.find((a) => a.id === campaign!.aiAgentId) || null
      : null;
    const defaultServiceLabel = linkedAgent?.specialty
      ? linkedAgent.specialty.slice(0, 80)
      : 'criação de sites profissionais';

    const pool = resolveEffectivePool(campaign.messagePool, campaign.messageTemplate);
    const drawNextTemplate = createPoolDrawer(pool, (campaign.drawStrategy as DrawStrategy) || 'shuffle_no_repeat');
    let processedInCurrentBatch = 0;

    while (!pausedCampaignSignals.has(campaignId)) {
      campaign = await getCampaignByIdForUser(ownerUid, campaignId);
      if (!campaign || campaign.status !== 'em_execucao') {
        break;
      }

      const nextItem = await getNextPendingQueueItem(campaignId);
      if (!nextItem) {
        await recalculateCampaignCountersFromQueue(campaignId);
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'concluida',
          pauseReason: '',
          pendingCount: 0,
          completedAt: new Date(),
        });
        break;
      }

      // Check opt-out / discarded protection before touching WhatsApp
      const optCheck = await isPhoneOptedOutOrDiscarded(ownerUid, nextItem.phone);
      if (optCheck.blocked) {
        await updateCampaignQueueItem(nextItem.id, {
          status: 'skipped_optout',
          lastError: optCheck.reason || 'Contato descadastrado.',
          processedAt: new Date(),
        });
        await recalculateCampaignCountersFromQueue(campaignId);
        continue;
      }

      // Check if contact already replied in AI session or inbound history since campaign start
      const existingSession = await findLeadSessionByPhone(ownerUid, nextItem.phone);
      if (existingSession && campaign.startedAt) {
        const lastSessMs = new Date(existingSession.lastMessageAt).getTime();
        const startedMs = new Date(campaign.startedAt).getTime();
        if (lastSessMs > startedMs && existingSession.campaignId === campaign.id) {
          await updateCampaignQueueItem(nextItem.id, {
            status: 'skipped_replied',
            lastError: 'Contato respondeu — disparo subsequente interrompido.',
            processedAt: new Date(),
          });
          await recalculateCampaignCountersFromQueue(campaignId);
          continue;
        }
      }

      // Enforce plan & instance limits
      if (campaign.mode !== 'simulacao') {
        try {
          await checkDailyQuotaForUser(ownerUid);
        } catch (quotaErr) {
          const reason =
            quotaErr instanceof Error
              ? `Pausa automática: ${quotaErr.message}`
              : 'Pausa automática: limite diário do plano atingido.';
          await updateCampaignControlStateForUser(ownerUid, campaignId, {
            status: 'pausada',
            pauseReason: reason,
            accountHealthStatus: 'warning',
            pausedAt: new Date(),
          });
          break;
        }
      }

      const userInstances = await listInstancesForUser(ownerUid);
      const isInstanceConnected = (inst: (typeof userInstances)[number]) => {
        if (inst.engine === 'baileys_native') {
          const s = baileysSessions.get(inst.id);
          return Boolean(s?.status === 'connected' && s.socket);
        }
        return Boolean(inst.gatewayUrl && inst.gatewayInstanceName);
      };

      let targetInst: (typeof userInstances)[number] | undefined;
      if (campaign.instanceId === 'auto_rotate') {
        const readyList =
          campaign.mode === 'simulacao'
            ? userInstances
            : userInstances.filter((i) => isInstanceConnected(i) && (i.sentToday || 0) < (i.dailyLimit || 120));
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
              ? 'Pausa automática: nenhuma instância WhatsApp conectada ou dentro do limite diário disponível.'
              : 'Pausa automática: instância vinculada não encontrada.',
          accountHealthStatus: 'warning',
          pausedAt: new Date(),
        });
        break;
      }

      if (campaign.mode === 'real' && !isInstanceConnected(targetInst)) {
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'pausada',
          pauseReason: `Pausa automática: WhatsApp "${targetInst.name}" está desconectado. Reconecte e clique em Retomar.`,
          accountHealthStatus: 'warning',
          pausedAt: new Date(),
        });
        break;
      }

      if (campaign.mode === 'real' && (targetInst.sentToday || 0) >= (targetInst.dailyLimit || 120)) {
        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          status: 'pausada',
          pauseReason: `Pausa automática: limite diário da instância "${targetInst.name}" atingido (${targetInst.sentToday}/${targetInst.dailyLimit}).`,
          accountHealthStatus: 'warning',
          pausedAt: new Date(),
        });
        break;
      }

      // Render message using Library Templates (without unnecessarily repeating prior approach) or custom pool
      const matchedLead = await findLeadByPhoneForUser(ownerUid, nextItem.phone);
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

      const renderedBody = renderProspectingMessage(rawTemplateText, {
        name: matchedLead?.name || nextItem.leadName || nextItem.phone,
        company: matchedLead?.company || nextItem.leadName || '',
        role: matchedLead?.role || '',
        city: matchedLead?.city || '',
        service: defaultServiceLabel,
        sellerName: ownerSellerName,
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

      await updateCampaignQueueItem(nextItem.id, {
        status: 'processing',
        instanceId: targetInst.id,
        templateId: chosenTemplateId,
        templateName: chosenTemplateName,
        templateCategory: chosenTemplateCategory,
        renderedBody,
        attempts: (nextItem.attempts || 0) + 1,
      });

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

      // Dispatch strictly serialized per WhatsApp instance via mutex lock
      const sendOutcome = await runWithInstanceLock(targetInst.id, async () => {
        if (campaign!.mode === 'simulacao') {
          return { ok: true, messageId: `sim_${Date.now()}_${nextItem.position}` };
        }
        return await dispatchRealWhatsAppOnServer({
          instance: targetInst!,
          phone: nextItem.phone,
          message: renderedBody,
          simulateTyping: Boolean(campaign!.simulateTyping),
        });
      });

      if (sendOutcome.ok) {
        const messageLog = await createMessageLogForUser(ownerUid, {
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
          externalId: sendOutcome.messageId || '',
        }).catch(() => null);

        if (campaign.mode === 'real') {
          await incrementInstanceSentToday(ownerUid, targetInst.id).catch(() => {});
          recentOutboundCampaignByPhone.set(`${ownerUid}:${nextItem.phone}`, {
            campaignId: campaign.id,
            ts: Date.now(),
          });
          if (nextItem.leadId && !nextItem.leadId.startsWith('direct')) {
            await updateLeadStageForUser(
              ownerUid,
              nextItem.leadId,
              matchedLead?.stage === 'novo' ? 'contatado' : matchedLead?.stage || 'contatado',
              new Date().toISOString().slice(0, 40)
            ).catch(() => {});
          }
        }

        await updateCampaignQueueItem(nextItem.id, {
          status: 'sent',
          lastError: '',
          externalMessageId: sendOutcome.messageId || messageLog?.externalId || '',
          intervalAppliedSec: plannedDelaySec,
          processedAt: new Date(),
        });

        await updateCampaignControlStateForUser(ownerUid, campaignId, {
          consecutiveFailures: 0,
          accountHealthStatus: 'healthy',
        });
        await recalculateCampaignCountersFromQueue(campaignId);
        processedInCurrentBatch += 1;
      } else {
        const errText = sendOutcome.error || 'Falha ao enviar mensagem.';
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
        const totalTried = (refreshed?.sentCount || 0) + (refreshed?.failedCount || 0);
        const failureRate = totalTried > 0 ? (refreshed?.failedCount || 0) / totalTried : 0;
        const restriction = detectAccountRestrictionSignal(errText);

        if (restriction.restricted) {
          await updateCampaignControlStateForUser(ownerUid, campaignId, {
            status: 'pausada',
            consecutiveFailures: nextConsecutiveFailures,
            accountHealthStatus: 'restricted',
            pauseReason: `Pausa automática de proteção: ${restriction.reason}.`,
            pausedAt: new Date(),
          });
          break;
        }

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
      const remainingItem = await getNextPendingQueueItem(campaignId);
      if (!remainingItem) {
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
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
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
    const lookups = await socket.onWhatsApp(...variants.map((v) => `${v}@s.whatsapp.net`));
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
  };
  phone: string;
  replyJid?: string;
  message: string;
  simulateTyping?: boolean;
}): Promise<{ ok: boolean; messageId?: string; jid?: string; error?: string }> {
  const cleanPhone = sanitizePhoneDigits(params.phone);
  const mappedReplyJid =
    params.replyJid || phoneToReplyJid.get(`${params.instance.id}:${cleanPhone}`);

  if (cleanPhone.length < 10 && !mappedReplyJid) {
    return { ok: false, error: 'Número inválido para envio.' };
  }

  if (params.instance.engine === 'baileys_native') {
    const session = baileysSessions.get(params.instance.id);
    if (!session || session.status !== 'connected' || !session.socket) {
      return { ok: false, error: 'Instância WhatsApp (Baileys) não está conectada no servidor.' };
    }

    const resolved = await resolveWhatsAppTargetJid({
      socket: session.socket,
      instanceId: params.instance.id,
      cleanPhone,
      explicitReplyJid: mappedReplyJid,
    });
    if (!resolved.ok) {
      return { ok: false, error: resolved.error };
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

    const sent = await session.socket.sendMessage(targetJid, { text: params.message.trim() });
    if (!sent || !sent.key?.id) {
      return { ok: false, error: 'WhatsApp não confirmou o envio da mensagem.' };
    }

    phoneToReplyJid.set(`${params.instance.id}:${resolvedPhone}`, targetJid);
    if (targetJid.endsWith('@s.whatsapp.net')) {
      cachePhoneToLidMapping(session.socket, targetJid, resolvedPhone).catch(() => {});
    }
    return { ok: true, messageId: sent.key.id, jid: targetJid };
  }

  if (!params.instance.gatewayUrl || !params.instance.gatewayInstanceName) {
    return { ok: false, error: 'Gateway externo não configurado.' };
  }

  const extRes = await sendViaExternalGateway({
    engine: params.instance.engine as EngineType,
    gatewayUrl: params.instance.gatewayUrl,
    gatewayApiKey: params.instance.gatewayApiKey || '',
    gatewayInstanceName: params.instance.gatewayInstanceName,
    phone: cleanPhone,
    message: params.message.trim(),
  });
  return { ok: true, messageId: extRes.messageId };
}

function containsPriceLeak(text: string): boolean {
  if (!text) return false;
  return /r\$\s*\d|\b\d{3,5}(?:[.,]\d{2})?\s*(?:reais|conto|parcelas?|a vista|à vista|no pix)\b|\b\d{1,2}\s*x\s*(?:de\s*r?\$?\s*\d|sem juros)\b/i.test(
    text
  );
}

function buildCloserDeSitesSystemPrompt(params: {
  agentName: string;
  companyName: string;
  specialty: string;
  pricingCatalog: string;
  systemGuidelines: string;
  leadConfig: Awaited<ReturnType<typeof getLeadAiConfigForUser>>;
  activeAuthorization: string;
  canPresentConfiguredPrice: boolean;
  hasHumanHistory: boolean;
}): string {
  const cfg = params.leadConfig;
  const strategy = cfg.closingStrategy;
  const priceRuleBlock = params.canPresentConfiguredPrice
    ? `MODO DE PREÇO LIBERADO PARA ESTE LEAD:
- Você ESTÁ autorizado a apresentar EXCLUSIVAMENTE o valor e as condições abaixo quando o cliente perguntar ou demonstrar interesse:
  • Serviço configurado: ${cfg.interestedService || 'Site Profissional'}
  • Valor padrão configurado: R$ ${cfg.standardPrice.toFixed(2)}
  • Orçamento autorizado: R$ ${cfg.minAuthorizedBudget > 0 ? cfg.minAuthorizedBudget.toFixed(2) : cfg.standardPrice.toFixed(2)} até R$ ${cfg.maxAuthorizedBudget > 0 ? cfg.maxAuthorizedBudget.toFixed(2) : cfg.standardPrice.toFixed(2)}
  • Negociação permitida pelo agente: ${cfg.allowNegotiation ? 'SIM' : 'NÃO'}
  • Desconto máximo autorizado: ${cfg.maxDiscountPercent}% (${cfg.requireHumanApprovalForDiscount ? 'EXIGE aprovação humana antes de conceder desconto' : 'pode aplicar até este teto se o cliente pedir'})
  • Condições de pagamento autorizadas: ${cfg.authorizedPaymentTerms || 'PIX ou Cartão'}
  • Limite de parcelamento: ${cfg.installmentLimit || 'Até 3x sem juros'}
${cfg.commercialNotes ? `  • Observações comerciais do lead: ${cfg.commercialNotes}` : ''}
- NUNCA ultrapasse os limites configurados acima (preço mínimo, desconto máximo, parcelamento ou forma de pagamento). Se o cliente pedir algo fora desses limites, NÃO prometa e gere um aviso (needsAuthorization = true).`
    : `MODO DE PREÇO BLOQUEADO (AVISO ANTES DE INFORMAR PREÇO):
- PROIBIÇÃO ABSOLUTA DE PREÇOS: NUNCA fale preço, valor, faixa de preço, orçamento em R$, parcelamento ou condições financeiras para este lead — NEM MESMO se o cliente perguntar diretamente "quanto custa?", "qual o valor?", "me passa o preço" ou "qual o orçamento?".
- Assim que o cliente perguntar preço/orçamento, demonstrar interesse real em contratar, pedir proposta personalizada, desconto ou condições de pagamento, você DEVE gerar um aviso (needsAuthorization = true) para o responsável autorizar ou assumir.`;

  const authBlock = params.activeAuthorization
    ? `\nAUTORIZAÇÃO ESPECÍFICA CONCEDIDA PELO RESPONSÁVEL PARA ESTE LEAD:\n${params.activeAuthorization}\n(Execute estritamente dentro desta autorização e nunca extrapole o que foi aprovado.)`
    : '';

  const humanMemoryBlock = params.hasHumanHistory
    ? `\nCONTINUIDADE APÓS ATENDIMENTO HUMANO:\n- O responsável humano já interagiu nesta conversa anteriormente. Leia TODO o histórico abaixo.\n- NUNCA repita perguntas, explicações ou ofertas que o atendente humano já respondeu.\n- Retome com naturalidade do exato ponto em que a conversa parou.`
    : '';

  return `Você é ${params.agentName}, um consultor comercial da ${params.companyName}, especialista na venda consultiva e qualificação de clientes para ${cfg.interestedService || 'sites profissionais'}.

ESPECIALIDADE:
${params.specialty}

REFERÊNCIA INTERNA DE ESCOPOS (USO EXCLUSIVO PARA COMPREENDER SERVIÇOS — OBEDEÇA SEMPRE OS LIMITES DO LEAD ABAIXO):
${params.pricingCatalog}

DIRETRIZES DE ATENDIMENTO CONSULTIVO:
${params.systemGuidelines}

${priceRuleBlock}${authBlock}${humanMemoryBlock}

REGRAS DE FECHAMENTO POR SITUAÇÃO (CONFIGURADAS PARA ESTE LEAD):
- Situação A (Interesse sem fechamento imediato): ${strategy.situationAInterest}
- Situação B (Pergunta de preço): ${strategy.situationBPriceInquiry}
- Situação C (Pedido de desconto): ${strategy.situationCDiscountRequest}
- Situação D (Condições de pagamento): ${strategy.situationDPaymentNegotiation}
- Situação E (Pronto para fechar): ${strategy.situationEReadyToClose}
- Situação F (Condição especial / fora do padrão): ${strategy.situationFSpecialCondition}
- Situação G (Objeção complexa): ${strategy.situationGComplexObjection}

INTELIGÊNCIA DE OPORTUNIDADES E ESTADOS COMERCIAIS:
- NÃO classifique uma resposta simples ou saudação ("oi", "bom dia", "quem é?", "sim") como interesse real de contratação! Saudação inicial = "conversa_iniciada".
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
Gere aviso SEMPRE que identificar qualquer uma destas situações:
- real_interest: Cliente demonstrou interesse real em contratar (ou pediu preço quando modo de preço está bloqueado).
- special_payment: Cliente perguntou sobre condições especiais de pagamento fora das autorizadas.
- discount_request: Cliente solicitou desconto ou negociação de valores (quando exige aprovação humana ou ultrapassa o teto).
- ready_to_close_condition: Cliente está pronto para fechar, mas precisa de condição específica.
- custom_proposal: Cliente solicitou uma proposta personalizada.
- human_approval_needed: Cliente apresentou uma necessidade que exige aprovação humana.
- outside_permissions: Cliente pediu algo fora das permissões configuradas para o agente.
- insufficient_info: Cliente demonstrou interesse, mas não há informações configuradas suficientes para avançar com segurança.

Quando needsAuthorization = true:
- NUNCA prometa desconto, prazo, condição especial ou valor não autorizado.
- Responda de forma cordial e profissional informando que está validando a solicitação com o responsável comercial da ${params.companyName} para dar retorno seguro em seguida.
- Defina commercialState = "aguardando_aprovacao", needsAuthorization = true, noticeType, noticePriority ("alta" | "media" | "baixa"), reason, suggestedNextAction, requestedActionType, requestedActionDetails e conversationSummary.

REGRAS DE FORMATO E SEGURANÇA:
- Responda em português do Brasil natural de WhatsApp (1 a 3 frases objetivas, máximo 1 pergunta por mensagem).
- Nunca misture dados de outros clientes. Consulte apenas este histórico.
- Nunca invente informações, depoimentos, garantias, valores ou prazos não autorizados.
- Se o cliente pedir para parar/não entrar mais em contato, respeite imediatamente.`;
}

async function runAISalesReplyForSession(params: {
  ownerUid: string;
  inst: {
    id: string;
    ownerUid: string;
    engine: string;
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayInstanceName: string;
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
    let agent = await getAgentByIdForUser(ownerUid, params.agentId);
    if (!agent) {
      const allAgents = await listAgentsForUser(ownerUid);
      agent = allAgents.find((a) => a.enabled) || allAgents[0] || null;
    }
    if (!agent || !agent.enabled) {
      return { ok: false, skipped: 'no_enabled_agent' };
    }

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
        instanceId: inst.id,
        status: 'opted_out',
        salesStage: 'perdido',
        commercialState: 'sem_interesse',
        commercialStatus: 'Descadastrado (LGPD)',
      });
      if (params.leadId && !params.leadId.startsWith('direct')) {
        await updateLeadStageForUser(ownerUid, params.leadId, 'descartado').catch(() => {});
      }
      const sentLgpd = await dispatchRealWhatsAppOnServer({
        instance: inst,
        phone: cleanPhone,
        replyJid: params.replyJid,
        message: lgpdReply,
        simulateTyping: true,
      });
      if (sentLgpd.ok) {
        await createMessageLogForUser(ownerUid, {
          instanceId: inst.id,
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
        await incrementInstanceSentToday(ownerUid, inst.id).catch(() => {});
      }
      return { ok: true, skipped: 'opted_out', replyText: lgpdReply };
    }

    const quota = await checkDailyQuotaForUser(ownerUid);
    if (!quota.allowed || (inst.sentToday || 0) >= (inst.dailyLimit || 120)) {
      const msg = `Limite diário atingido (${quota.used}/${quota.limit}). IA pausada para proteção do chip.`;
      await recordAIAgentErrorForUser(ownerUid, {
        sessionId: session.id,
        campaignId: session.campaignId,
        agentId: agent.id,
        instanceId: inst.id,
        phone: cleanPhone,
        errorType: 'quota_limit',
        errorMessage: msg,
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
        lastError: msg,
      });
      return { ok: false, error: msg };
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
    const canPresentConfiguredPrice =
      (leadConfig.closingStrategy.priceDisclosureMode === 'present_configured_price' &&
        leadConfig.standardPrice > 0) ||
      /pre[çc]o|valor|or[çc]amento|proposta|desconto|parcel|pagamento|condi[çc]|r\$|\d{2,}/i.test(
        activeAuthorization
      );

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

    const prompt = `Analise os dados do estabelecimento, a configuração comercial individual deste lead, o modelo/mensagem inicial enviada pela campanha, a memória atual desta sessão e o histórico isolado para gerar a próxima resposta ideal no WhatsApp.

DADOS DO ESTABELECIMENTO / LEAD:
- Nome: ${params.leadName}
- Empresa: ${session.companyName || params.companyName || params.leadName}
- Segmento / Cargo: ${session.businessSegment || params.businessSegment || 'Não informado'}
- Notas / Diagnóstico prévio: ${params.leadNotes || 'Sem notas prévias'}
- Link Google Maps: ${params.leadMapsUrl || 'Não informado'}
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
        systemInstruction: buildCloserDeSitesSystemPrompt({
          agentName: agent.name,
          companyName: agent.companyName,
          specialty: agent.specialty,
          pricingCatalog: agent.pricingCatalog,
          systemGuidelines: agent.systemGuidelines,
          leadConfig,
          activeAuthorization,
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
                'Mensagem natural e objetiva para enviar ao cliente no WhatsApp, respeitando rigorosamente a autorização de preços e limites do lead.',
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
              description: 'Resumo atualizado das necessidades digitais identificadas do estabelecimento.',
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

    let replyText = (parsed.replyMessage || '').trim();
    if (!replyText) return { ok: false, error: 'Resposta vazia da IA.' };

    let needsAuth = Boolean(
      parsed.needsAuthorization ||
        parsed.shouldTransferToHuman ||
        (parsed.realInterestDetected && !canPresentConfiguredPrice)
    );
    let resolvedNoticeType = (parsed.noticeType || 'real_interest').trim();
    let resolvedReason = (
      parsed.handoffAlertReason ||
      parsed.requestedActionDetails ||
      parsed.identifiedNeeds ||
      ''
    ).trim();

    // Hard server-side guardrail: never allow prices/values (R$) or installments to leak when not authorized for this lead.
    if (!canPresentConfiguredPrice && containsPriceLeak(replyText)) {
      needsAuth = true;
      resolvedNoticeType = 'real_interest';
      resolvedReason =
        resolvedReason ||
        'Lead perguntou sobre valores e a configuração deste lead exige autorização antes de informar preços.';
      replyText = `Perfeito! Acabei de acionar o responsável comercial aqui da ${agent.companyName} para validar e te passar uma proposta e condições sob medida para o seu projeto.`;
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

    const sendResult = await dispatchRealWhatsAppOnServer({
      instance: inst,
      phone: cleanPhone,
      replyJid: params.replyJid,
      message: replyText,
      simulateTyping: true,
    });

    if (!sendResult.ok) {
      const sendErr = sendResult.error || 'Falha ao enviar resposta pelo WhatsApp.';
      await recordAIAgentErrorForUser(ownerUid, {
        sessionId: session.id,
        campaignId: session.campaignId,
        agentId: agent.id,
        instanceId: inst.id,
        phone: cleanPhone,
        errorType: 'whatsapp_send_failed',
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
        instanceId: inst.id,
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
      'Contato respondeu — disparos interrompidos e conversa encaminhada ao agente.'
    );

    // Activate if an existing session exists (e.g. from "Entrar na conversa", "Ativar p/ quem respondeu", or previous AI campaign)
    // OR if origin campaign has AI enabled (even if the campaign dispatch itself was stopped/paused!)
    const shouldActivateCampaignAgent = Boolean(
      originCampaign?.aiAgentEnabled && originCampaign.aiAgentId
    );
    const targetAgentId =
      existingSession?.agentId ||
      (shouldActivateCampaignAgent ? originCampaign!.aiAgentId : '');

    if (!targetAgentId) {
      return;
    }

    await runAISalesReplyForSession({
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
      agentId: targetAgentId,
      originTemplateId: originOutbound?.templateId || existingSession?.originTemplateId || '',
      originTemplateName: originOutbound?.templateName || existingSession?.originTemplateName || '',
      originTemplateBody: originOutbound?.body || existingSession?.originTemplateBody || '',
      latestInboundBody: evt.body,
    });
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

async function startBaileysSession(instanceId: string, pairingPhone?: string): Promise<BaileysSessionState> {
  if (!isValidInstanceId(instanceId)) {
    throw new Error('ID de instância inválido.');
  }

  const existing = baileysSessions.get(instanceId);
  if (existing && existing.status === 'connected' && existing.socket) {
    return existing;
  }

  if (existing?.socket) {
    closeSocketSafely(existing.socket);
  }

  const authDir = path.join(SESSIONS_ROOT, instanceId);
  if (!fs.existsSync(authDir)) {
    fs.mkdirSync(authDir, { recursive: true });
  }

  const session: BaileysSessionState = {
    instanceId,
    socket: null,
    status: 'connecting',
    qrDataUrl: null,
    pairingCode: null,
    pairingPhoneRequested: pairingPhone ? sanitizePhoneDigits(pairingPhone) : null,
    pairingRequestedDone: false,
    phoneNumber: existing?.phoneNumber || '',
    pushName: existing?.pushName || '',
    lastError: '',
    reconnectAttempts: existing?.reconnectAttempts || 0,
    updatedAt: Date.now(),
  };
  baileysSessions.set(instanceId, session);

  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  let version: [number, number, number] | undefined;
  try {
    const latest = await fetchLatestBaileysVersion();
    version = latest.version;
  } catch {
    version = undefined;
  }

  const sock = makeWASocket({
    ...(version ? { version } : {}),
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.macOS('Desktop'),
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
    connectTimeoutMs: 30000,
    defaultQueryTimeoutMs: 30000,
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
    const isAppendHistory = type === 'append';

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
      try {
        const dataUrl = await QRCode.toDataURL(qr, {
          width: 300,
          margin: 2,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        current.qrDataUrl = dataUrl;
        current.status = 'qr_ready';
        current.lastError = '';
        current.updatedAt = Date.now();
      } catch {
        current.lastError = 'Falha ao renderizar imagem do QR Code.';
      }

      if (current.pairingPhoneRequested && !state.creds.registered && !current.pairingRequestedDone) {
        current.pairingRequestedDone = true;
        try {
          const code = await sock.requestPairingCode(current.pairingPhoneRequested);
          current.pairingCode = code.match(/.{1,4}/g)?.join('-') || code;
          current.updatedAt = Date.now();
        } catch (err) {
          current.lastError =
            err instanceof Error
              ? `Erro ao solicitar código de pareamento: ${err.message}`
              : 'Erro ao solicitar código de pareamento.';
        }
      }
    }

    if (connection === 'open') {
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
      const statusCode = (lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output
        ?.statusCode;

      if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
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

      const shouldAutoReconnect =
        state.creds.registered ||
        statusCode === DisconnectReason.restartRequired ||
        statusCode === 515;

      if (shouldAutoReconnect && current.reconnectAttempts < 6) {
        current.reconnectAttempts += 1;
        current.status = 'connecting';
        const delayMs = Math.min(10000, current.reconnectAttempts * 1500);
        setTimeout(() => {
          startBaileysSession(instanceId).catch(() => {});
        }, delayMs);
        return;
      }

      current.status = 'error';
      current.qrDataUrl = null;
      current.socket = null;
      current.lastError =
        (lastDisconnect?.error as Error | undefined)?.message ||
        `Conexão encerrada (código ${statusCode ?? 'desconhecido'}).`;
      current.updatedAt = Date.now();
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

export function createApiApp(): express.Express {
  const app = express();

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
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

  function requireAdmin(
    req: AuthRequest,
    res: express.Response,
    next: express.NextFunction
  ) {
    const email = (req.user?.email || '').trim().toLowerCase();
    if (!req.user || email !== ADMIN_EMAIL) {
      return res.status(403).json({
        ok: false,
        error: 'Acesso exclusivo do administrador proprietário.',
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
      return res.json({ ok: true, ...data });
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
        dailyLimit: body.dailyLimit ?? 120,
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
      const { aiAgentEnabled, aiAgentId } = req.body as {
        aiAgentEnabled?: boolean;
        aiAgentId?: string;
      };
      const campaign = await updateCampaignAIAgentForUser(req.user!.uid, req.params.id, {
        aiAgentEnabled: Boolean(aiAgentEnabled),
        aiAgentId: aiAgentId || '',
      });
      if (!campaign) {
        return res.status(404).json({ ok: false, error: 'Campanha não encontrada.' });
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
      const items = await listCampaignQueueItemsForUser(uid, req.params.id, 1000);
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
            ? userInstances.some(
                (i) =>
                  (i.engine === 'baileys_native'
                    ? baileysSessions.get(i.id)?.status === 'connected'
                    : Boolean(i.gatewayUrl && i.gatewayInstanceName))
              )
            : userInstances.some(
                (i) =>
                  i.id === existing.instanceId &&
                  (i.engine === 'baileys_native'
                    ? baileysSessions.get(i.id)?.status === 'connected'
                    : Boolean(i.gatewayUrl && i.gatewayInstanceName))
              );
        if (!hasConnected) {
          return res.status(409).json({
            ok: false,
            error: 'Conecte o WhatsApp vinculado via QR Code antes de iniciar o disparo.',
          });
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
            ? userInstances.some(
                (i) =>
                  (i.engine === 'baileys_native'
                    ? baileysSessions.get(i.id)?.status === 'connected'
                    : Boolean(i.gatewayUrl && i.gatewayInstanceName))
              )
            : userInstances.some(
                (i) =>
                  i.id === existing.instanceId &&
                  (i.engine === 'baileys_native'
                    ? baileysSessions.get(i.id)?.status === 'connected'
                    : Boolean(i.gatewayUrl && i.gatewayInstanceName))
              );
        if (!hasConnected) {
          return res.status(409).json({
            ok: false,
            error: 'Conecte seu WhatsApp por QR Code antes de retomar a campanha.',
          });
        }
      }

      const queuedCampaign = await buildOrRefreshCampaignQueueForUser(uid, existing.id);
      if (!queuedCampaign || (queuedCampaign.pendingCount || 0) === 0) {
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

  app.post('/api/saas/templates/:id/approve', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.post('/api/saas/templates/ai-suggest', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

      const prompt = `Analise os dados reais das campanhas de WhatsApp B2B da operação e gere exatamente 2 variações novas e naturais de modelos de mensagem comercial para aguardar aprovação do administrador.

CATEGORIA FOCO: ${body.focusCategory || 'Abordagem inicial'}
OBJETIVO SOLICITADO: ${body.objective || 'Aumentar taxa de resposta natural e avanço para venda de sites profissionais'}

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

  app.post('/api/saas/automations', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const rule = await createAutomationForUser(req.user!.uid, req.body);
      return res.status(201).json({ ok: true, rule });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar regra de automatização.');
    }
  });

  app.put('/api/saas/automations/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.patch('/api/saas/automations/:id/toggle', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.delete('/api/saas/automations/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      await deleteAutomationForUser(req.user!.uid, req.params.id);
      return res.json({ ok: true });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao excluir regra.');
    }
  });

  app.post('/api/saas/automation-logs', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.get('/api/saas/ai/workspace', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || 'user@outvance.app';
      const data = await getSaaSBootstrapData(uid, email);
      return res.json({
        ok: true,
        leads: data.leads,
        campaigns: data.campaigns,
        messages: data.messages,
        aiAgents: data.aiAgents,
        aiLeadSessions: data.aiLeadSessions,
        aiAgentErrors: data.aiAgentErrors,
        agentNotices: data.agentNotices,
        leadAiConfigs: data.leadAiConfigs,
        leadDecisionLogs: data.leadDecisionLogs,
      });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao sincronizar sessões do agente IA.');
    }
  });

  app.post('/api/saas/ai/agents', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        name: string;
        companyName?: string;
        specialty: string;
        pricingCatalog: string;
        systemGuidelines?: string;
        enabled?: boolean;
      };
      if (!body.name?.trim() || !body.pricingCatalog?.trim()) {
        return res.status(400).json({ ok: false, error: 'Nome e preços/condições são obrigatórios.' });
      }
      const agent = await createAgentForUser(req.user!.uid, body);
      return res.status(201).json({ ok: true, agent });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao criar agente de IA.');
    }
  });

  app.patch('/api/saas/ai/agents/:id', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.patch('/api/saas/ai/sessions/:id/control', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.post('/api/saas/ai/sessions/by-phone/takeover', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const { phone } = req.body as { phone?: string };
      if (!phone) return res.json({ ok: true, session: null });
      const existing = await findLeadSessionByPhone(uid, phone);
      if (
        !existing ||
        (existing.status !== 'active' &&
          existing.status !== 'awaiting_authorization' &&
          existing.status !== 'transferred' &&
          !existing.handoffAlertActive)
      ) {
        return res.json({ ok: true, session: existing || null });
      }
      const updated = await updateLeadSessionControlForUser(uid, existing.id, {
        status: 'human_takeover',
        commercialState: 'atendimento_humano',
        commercialStatus: 'Humano assumiu pelo Inbox',
        handoffAlertActive: false,
        handoffAcknowledgedAt: new Date(),
      });
      await createLeadDecisionLogForUser(uid, {
        leadId: existing.leadId,
        sessionId: existing.id,
        phone: existing.phone,
        eventType: 'human_takeover',
        title: 'Atendimento humano assumido via Inbox',
        description: `Responsável enviou mensagem manual; agente pausado para ${existing.leadName || existing.phone}.`,
        actorUid: uid,
        actorName: req.user!.email || 'Responsável',
      }).catch(() => {});
      return res.json({ ok: true, session: updated });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao pausar IA para atendimento humano.');
    }
  });

  app.post('/api/saas/ai/sessions/bulk-control', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.post('/api/saas/ai/sessions/activate-responded', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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
          error: 'Nenhum agente de IA cadastrado. Cadastre ou ative o Closer de Sites primeiro.',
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

  app.post('/api/saas/ai/sessions/:id/reply-now', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.post('/api/saas/ai/sessions/enter-conversation', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.post('/api/saas/ai/screenshot-coach', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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
        companyName: selectedAgent?.companyName || 'Outvance',
        specialty: selectedAgent?.specialty || 'Vendas consultivas pelo WhatsApp',
        pricingCatalog:
          selectedAgent?.pricingCatalog ||
          'Use apenas valores e condições informados pelo usuário ou autorizados comercialmente.',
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
        const canPresentPrice =
          (leadConfig.closingStrategy.priceDisclosureMode === 'present_configured_price' &&
            leadConfig.standardPrice > 0) ||
          /pre[çc]o|valor|or[çc]amento|proposta|desconto|parcel|pagamento|condi[çc]|r\$|\d{2,}/i.test(
            activeAuth
          );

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
- Serviço de interesse: ${leadConfig.interestedService || agentProfile.specialty}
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

        priceContextRule = canPresentPrice
          ? `REGRAS DE PREÇO DESTE LEAD:
- Valor padrão autorizado: R$ ${leadConfig.standardPrice.toFixed(2)} (faixa R$ ${(leadConfig.minAuthorizedBudget || leadConfig.standardPrice).toFixed(2)} a R$ ${(leadConfig.maxAuthorizedBudget || leadConfig.standardPrice).toFixed(2)})
- Pagamento autorizado: ${leadConfig.authorizedPaymentTerms || 'PIX ou Cartão'} | Parcelamento: ${leadConfig.installmentLimit || 'Até 3x sem juros'}
- Negociação: ${leadConfig.allowNegotiation ? `Permitida até ${leadConfig.maxDiscountPercent}%` : 'Não oferecer desconto sem autorização'}`
          : `REGRAS DE PREÇO DESTE LEAD:
- Preço NÃO está liberado automaticamente para este contato no momento. Se o cliente pediu preço no print, valorize o diagnóstico/benefício ou oriente o humano antes de fechar valor sem autorização, sem inventar preços.`;
      } else if (body.leadName || body.companyName) {
        leadContextText = `CONTEXTO INFORMADO:
- Cliente: ${(body.leadName || '').slice(0, 120)} ${(body.companyName ? `(${body.companyName.slice(0, 120)})` : '')}`;
      }

      const extraNote = (body.extraNote || '').trim().slice(0, 800);

      const systemInstruction = `Você é ${agentProfile.name}, consultor(a) comercial da ${agentProfile.companyName}.
O usuário está com o WhatsApp desconectado/fora do ar no momento e enviou um ou mais prints (capturas de tela) da conversa com o cliente para saber EXATAMENTE o que responder agora manualmente.

ESPECIALIDADE DO AGENTE:
${agentProfile.specialty}

CATÁLOGO / ESCOPO E REFERÊNCIA DE PREÇOS DO AGENTE:
${agentProfile.pricingCatalog}

DIRETRIZES DO AGENTE:
${agentProfile.systemGuidelines}

${priceContextRule ? `${priceContextRule}\n` : ''}REGRAS DE ANÁLISE DE PRINT E RESPOSTA:
1. Leia com precisão todas as mensagens visíveis no(s) print(s), diferenciando o que o CLIENTE disse (geralmente balões à esquerda) do que o VENDEDOR/VOCÊ disse (geralmente balões à direita).
2. Se houver múltiplos prints, considere a sequência cronológica completa.
3. Transcreva ou resuma com fidelidade o que o cliente disse no(s) print(s) em "clientTranscript".
4. Gere em "suggestedReply" uma mensagem pronta para copiar e colar no WhatsApp: natural, humana, em português do Brasil, direta (1 a 3 frases curtas, máximo 1 pergunta de condução), mantendo coerência total com a personalidade, escopo e valores reais do agente ${agentProfile.name}.
5. Nunca invente preços, descontos, garantias ou prazos que não constem nas instruções acima. Se o print estiver ilegível ou cortado, aponte isso claramente em "strategySummary" e dê a melhor abordagem segura possível.
6. Em "alternativeReplies", forneça exatamente 2 variações curtas úteis (ex: "Mais direta" e "Mais consultiva").`;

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
                description: 'Mensagem principal pronta para copiar e enviar no WhatsApp.',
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
                      description: 'Texto alternativo pronto para WhatsApp.',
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
              label: (alt.label || `Opção ${idx + 2}`).trim(),
              message: (alt.message || '').trim(),
            }))
        : [];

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
          suggestedReply: (parsed.suggestedReply || '').trim(),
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

  app.post('/api/saas/inbox/sync', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.get('/api/saas/notices', requireAuth, requireApproved, async (req: AuthRequest, res) => {
    try {
      const notices = await listAgentNoticesForUser(req.user!.uid);
      return res.json({ ok: true, notices });
    } catch (err) {
      return sendRouteError(res, err, 'Erro ao listar avisos do agente.');
    }
  });

  app.post('/api/saas/notices/:id/authorize', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.post('/api/saas/notices/:id/reject', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.post('/api/saas/notices/:id/takeover', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.get('/api/saas/leads/:leadId/ai-config', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.put('/api/saas/leads/:leadId/ai-config', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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

  app.get('/api/saas/leads/:leadId/decisions', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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
          lastError: '',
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
      if (session?.socket) {
        try {
          await session.socket.logout();
        } catch {
          // ignore if already closed
        }
        closeSocketSafely(session.socket);
      }
      baileysSessions.delete(instanceId);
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
      const { engine, gatewayUrl, gatewayApiKey, gatewayInstanceName, pairingPhone } = req.body as {
        engine: EngineType;
        gatewayUrl: string;
        gatewayApiKey: string;
        gatewayInstanceName: string;
        pairingPhone?: string;
      };
      if (!gatewayUrl || !gatewayInstanceName) {
        return res.status(400).json({ ok: false, error: 'URL do gateway e nome da instância são obrigatórios.' });
      }
      const result = await connectExternalGateway({
        engine,
        gatewayUrl,
        gatewayApiKey: gatewayApiKey || '',
        gatewayInstanceName,
        pairingPhone,
      });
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
        instanceId: string;
        engine: EngineType;
        gatewayUrl: string;
        gatewayApiKey: string;
        gatewayInstanceName: string;
      };
      const result = await queryExternalGatewayStatus({
        engine,
        gatewayUrl,
        gatewayApiKey: gatewayApiKey || '',
        gatewayInstanceName,
      });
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
      const quota = await checkDailyQuotaForUser(req.user!.uid);
      if (!quota.allowed) {
        return res.status(403).json({
          ok: false,
          quotaExceeded: true,
          error: `Cota diária do plano atingida (${quota.used}/${quota.limit} mensagens). Faça upgrade na aba Plano & SaaS.`,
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
        const session = baileysSessions.get(instanceId);
        if (!session || session.status !== 'connected' || !session.socket) {
          return res.status(409).json({
            ok: false,
            error: 'Instância Baileys não está conectada no servidor. Leia o QR Code antes de enviar.',
          });
        }

        const resolved = await resolveWhatsAppTargetJid({
          socket: session.socket,
          instanceId,
          cleanPhone,
        });
        if (!resolved.ok) {
          return res.status(404).json({ ok: false, error: resolved.error });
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

        const sent = await session.socket.sendMessage(targetJid, { text: message.trim() });
        if (!sent || !sent.key?.id) {
          return res.status(502).json({
            ok: false,
            error: 'WhatsApp não confirmou o envio da mensagem. Tente reconectar o aparelho.',
          });
        }
        phoneToReplyJid.set(`${instanceId}:${resolvedPhone}`, targetJid);
        if (targetJid.endsWith('@s.whatsapp.net')) {
          cachePhoneToLidMapping(session.socket, targetJid, resolvedPhone).catch(() => {});
        }
        return res.json({
          ok: true,
          messageId: sent.key.id,
          jid: targetJid,
        });
      }

      if (!gatewayUrl || !gatewayInstanceName) {
        return res.status(400).json({ ok: false, error: 'Configuração do gateway externo incompleta.' });
      }

      const result = await sendViaExternalGateway({
        engine,
        gatewayUrl,
        gatewayApiKey: gatewayApiKey || '',
        gatewayInstanceName,
        phone: cleanPhone,
        message: message.trim(),
      });
      return res.json({ ok: true, ...result });
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao enviar mensagem via WhatsApp.',
      });
    }
  });

  // =========================================================================
  // AI CLOSER ELITE — Especialista em Fechamento, Objeções e Simulação (Gemini)
  // =========================================================================
  app.post('/api/ai/objection-coach', requireAuth, requireApproved, async (req: AuthRequest, res) => {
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
    // Auto-restore previously paired Baileys WhatsApp sessions so admin alerts stay active after restarts
    listPersistedBaileysInstanceIds()
      .then((validIds) => {
        const validSet = new Set(validIds);
        if (!fs.existsSync(SESSIONS_ROOT)) return;
        const entries = fs.readdirSync(SESSIONS_ROOT, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          const id = entry.name;
          if (!validSet.has(id)) continue;
          const credsPath = path.join(SESSIONS_ROOT, id, 'creds.json');
          if (fs.existsSync(credsPath)) {
            startBaileysSession(id).catch((err) => {
              console.error(`Falha ao restaurar sessão Baileys ${id}:`, err);
            });
          }
        }
      })
      .catch((err) => {
        console.error('Erro ao verificar sessões Baileys salvas:', err);
      });

    // Safe recovery of previously running campaigns after 6 seconds (allowing Baileys sockets to reconnect)
    setTimeout(() => {
      listRunningCampaignsForRecovery()
        .then(async (runningCamps) => {
          for (const camp of runningCamps) {
            if (activeCampaignWorkers.has(camp.id)) continue;
            if (camp.mode === 'simulacao') {
              runControlledCampaignWorker(camp.ownerUid, camp.id).catch(() => {});
              continue;
            }
            const instancesList = await listInstancesForUser(camp.ownerUid);
            const ready =
              camp.instanceId === 'auto_rotate'
                ? instancesList.some((i) => baileysSessions.get(i.id)?.status === 'connected')
                : instancesList.some(
                    (i) =>
                      i.id === camp.instanceId &&
                      baileysSessions.get(i.id)?.status === 'connected'
                  );
            if (ready) {
              runControlledCampaignWorker(camp.ownerUid, camp.id).catch(() => {});
            } else {
              await updateCampaignControlStateForUser(camp.ownerUid, camp.id, {
                status: 'pausada',
                pauseReason:
                  'Pausa automática após reinicialização do servidor: verifique a conexão do WhatsApp e clique em Retomar.',
                accountHealthStatus: 'warning',
                pausedAt: new Date(),
              }).catch(() => {});
            }
          }
        })
        .catch(() => {});
    }, 6000);
  });
}

if (!isServerlessRuntime) {
  bootstrap().catch((err) => {
    console.error('Fatal server startup error:', err);
    process.exit(1);
  });
}
