import type { SaaSPlanId } from './lib/plans.ts';

export type TimestampValue = string | Date | { toMillis?: () => number } | number | null | undefined;

export function toTimestampMs(val: TimestampValue): number {
  if (!val) return 0;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const ms = Date.parse(val);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof val === 'object' && typeof val.toMillis === 'function') {
    return val.toMillis();
  }
  return 0;
}

export type UnofficialEngineType =
  | 'baileys_native'
  | 'evolution_api'
  | 'wppconnect'
  | 'z_api';

export type EngineType = UnofficialEngineType;

export type ConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'connecting'
  | 'qr_ready'
  | 'error'
  | 'suspended'
  | 'attention'
  | 'restricted';

export type LeadContactOrigin =
  | 'formulario_site'
  | 'whatsapp_inbound'
  | 'indicacao'
  | 'evento'
  | 'manual'
  | 'importacao_csv'
  | 'google_maps'
  | 'instagram'
  | 'site';

export type LeadConsentStatus =
  | 'authorized'
  | 'awaiting_proof'
  | 'no_authorization'
  | 'opted_out'
  | 'blocked_campaigns'
  | 'invalid_number'
  | 'unverified_number';

export type LeadStage = 'novo' | 'contatado' | 'respondeu' | 'qualificado' | 'descartado';
export type CampaignMode = 'real' | 'simulacao';
export type CampaignStatus =
  | 'rascunho'
  | 'em_execucao'
  | 'concluida'
  | 'pausada'
  | 'cancelada'
  | 'erro';
export type CampaignIntervalMode = 'fixed' | 'variable';
export type CampaignIntervalPreset = '5s' | '30s' | '60s' | '120s' | '180s' | '300s' | '600s' | '900s' | 'custom';
export type CampaignAccountHealth = 'healthy' | 'warning' | 'restricted';
export type CampaignQueueItemStatus =
  | 'pending'
  | 'processing'
  | 'accepted_by_api'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'rejected'
  | 'failed'
  | 'unknown'
  | 'skipped_replied'
  | 'skipped_optout'
  | 'skipped_duplicate'
  | 'cancelled';
export type MessageDirection = 'outbound' | 'inbound';
export type MessageStatus =
  | 'queued'
  | 'accepted_by_api'
  | 'sent'
  | 'delivered'
  | 'read'
  | 'rejected'
  | 'failed'
  | 'unknown'
  | 'received';
export type WorkspaceTab =
  | 'overview'
  | 'connections'
  | 'leads'
  | 'templates'
  | 'campaigns'
  | 'automations'
  | 'ai_agents'
  | 'simulator'
  | 'inbox'
  | 'reports'
  | 'billing'
  | 'settings'
  | 'admin'
  | 'legal_process'
  | 'site_studio';
export type UserRole = 'admin' | 'user';
export type AccessStatus = 'unregistered' | 'pending' | 'approved' | 'rejected';
export type AutomationTriggerType = 'on_reply' | 'no_reply_timeout';
export type AutomationMatchMode = 'any' | 'contains_any' | 'contains_all' | 'not_contains';
export type AutomationNextStage = 'keep' | LeadStage;
export type AutomationLogStatus = 'sent' | 'simulated' | 'failed';
export type DrawStrategy = 'shuffle_no_repeat' | 'random' | 'round_robin';
export type ProtectionLevel = 'normal' | 'attention' | 'risk' | 'critical';

export interface UserProfile {
  id: number;
  uid: string;
  displayName: string;
  email: string;
  companyName: string;
  whatsapp: string;
  role: UserRole;
  accessStatus: AccessStatus;
  adminAlertPhone?: string;
  adminAlertInstanceId?: string;
  plan: SaaSPlanId;
  subscriptionStatus: string;
  dailyMessageLimit: number;
  maxInstances: number;
  maxLeads: number;
  maxAutomations: number;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface AccessRequest {
  id: string;
  uid: string;
  fullName: string;
  email: string;
  whatsapp: string;
  companyName: string;
  requestedPlan: SaaSPlanId;
  notes: string;
  status: 'pending' | 'approved' | 'rejected';
  notifiedChannels: string[];
  reviewedBy: string;
  reviewedAt: TimestampValue;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface SaaSUsage {
  instancesCount: number;
  leadsCount: number;
  automationsCount: number;
  sentTodayTotal: number;
}

export interface WhatsAppInstance {
  id: string;
  ownerUid: string;
  name: string;
  engine: EngineType;
  status: ConnectionStatus;
  phoneNumber: string;
  pushName: string;
  gatewayUrl: string;
  gatewayApiKey: string;
  gatewayInstanceName: string;
  providerName?: string;
  businessAccountId?: string;
  displayName?: string;
  restrictionReason?: string;
  pausedManually?: boolean;
  webhookVerifyToken?: string;
  hasAccessToken?: boolean;
  tokenMasked?: string;
  hasAppSecret?: boolean;
  lastSyncedAt?: TimestampValue;
  dailyLimit: number;
  sentToday: number;
  lastError: string;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface Lead {
  id: string;
  ownerUid: string;
  name: string;
  phone: string;
  company: string;
  role: string;
  stage: LeadStage;
  notes: string;
  city?: string;
  niche?: string;
  mapsUrl?: string;
  contactOrigin?: LeadContactOrigin | string;
  communicationPurpose?: string;
  consentStatus?: LeadConsentStatus;
  consentOrigin?: string;
  consentAt?: TimestampValue;
  consentEvidence?: string;
  optOutStatus?: boolean;
  optedOutAt?: TimestampValue;
  lastInboundAt?: TimestampValue;
  serviceWindowExpiresAt?: TimestampValue;
  phoneVerified?: boolean;
  lastContactIso: string;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export type TemplateSelectionMode = 'custom' | 'single' | 'multiple' | 'category';

export interface Campaign {
  id: string;
  ownerUid: string;
  name: string;
  instanceId: string;
  targetStage: 'todos' | 'novo' | 'contatado' | 'respondeu' | 'qualificado';
  targetNiche?: string;
  messageTemplate: string;
  drawStrategy?: DrawStrategy;
  messagePool?: string[];
  shuffleLeads?: boolean;
  batchSize?: number;
  batchPauseSec?: number;
  simulateTyping?: boolean;
  intervalMode?: CampaignIntervalMode;
  intervalPreset?: CampaignIntervalPreset;
  minDelaySec: number;
  maxDelaySec: number;
  mode: CampaignMode;
  status: CampaignStatus;
  totalLeads: number;
  sentCount: number;
  deliveredCount?: number;
  pendingCount?: number;
  skippedCount?: number;
  failedCount: number;
  rejectedCount?: number;
  avgIntervalSec?: number;
  pauseReason?: string;
  accountHealthStatus?: CampaignAccountHealth;
  consecutiveFailures?: number;
  aiAgentEnabled?: boolean;
  aiAgentId?: string;
  templateSelectionMode?: TemplateSelectionMode;
  selectedTemplateIds?: string[];
  selectedTemplateCategory?: string;
  startedAt?: TimestampValue;
  pausedAt?: TimestampValue;
  completedAt?: TimestampValue;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface CampaignQueueItem {
  id: string;
  ownerUid: string;
  campaignId: string;
  leadId: string;
  leadName: string;
  phone: string;
  dedupKey: string;
  instanceId: string;
  position: number;
  templateId?: string;
  templateName?: string;
  templateCategory?: string;
  renderedBody: string;
  status: CampaignQueueItemStatus;
  attempts: number;
  lastError: string;
  rejectedReason?: string;
  externalMessageId: string;
  intervalAppliedSec: number;
  scheduledAfter?: TimestampValue;
  processedAt?: TimestampValue;
  deliveredAt?: TimestampValue;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface MessageLog {
  id: string;
  ownerUid: string;
  instanceId: string;
  leadId: string;
  campaignId: string;
  templateId?: string;
  templateName?: string;
  templateCategory?: string;
  leadName: string;
  phone: string;
  direction: MessageDirection;
  body: string;
  status: MessageStatus;
  errorMessage: string;
  externalId?: string;
  aiAgentId?: string;
  createdAt: TimestampValue;
}

export type AISessionStatus =
  | 'active'
  | 'awaiting_authorization'
  | 'paused'
  | 'human_takeover'
  | 'transferred'
  | 'closed'
  | 'opted_out'
  | 'converted';

export type AISalesStage =
  | 'abertura'
  | 'investigacao'
  | 'interesse'
  | 'proposta'
  | 'objecao'
  | 'fechamento'
  | 'venda_concluida'
  | 'perdido';

export type CommercialState =
  | 'primeiro_contato'
  | 'conversa_iniciada'
  | 'necessidade_identificada'
  | 'interesse_demonstrado'
  | 'servico_apresentado'
  | 'preco_apresentado'
  | 'negociacao_em_andamento'
  | 'aguardando_aprovacao'
  | 'pronto_para_fechar'
  | 'venda_concluida'
  | 'sem_interesse'
  | 'atendimento_humano';

export type AIResponseLength = 'ultra_curto' | 'curto' | 'equilibrado' | 'detalhado';
export type AIToneOfVoice = 'informal_whatsapp' | 'consultivo_direto' | 'formal_corporativo';
export type AIAutoReplyMode = 'all_assigned' | 'only_business_hours' | 'draft_only';
export type AIAgentCategory =
  | 'vendas_diretas'
  | 'qualificacao_sdr'
  | 'agendamento'
  | 'atendimento_suporte'
  | 'pos_venda_retencao'
  | 'cobranca_recuperacao'
  | 'custom';
export type AIPricePolicyMode = 'catalog_open' | 'approval_required';

export interface AIAgent {
  id: string;
  ownerUid: string;
  slug: string;
  name: string;
  companyName: string;
  specialty: string;
  agentCategory: AIAgentCategory;
  businessNiche: string;
  targetAudience: string;
  pricingCatalog: string;
  knowledgeBase: string;
  objectionPlaybook: string;
  closingGoal: string;
  forbiddenTopics: string;
  pricePolicyMode: AIPricePolicyMode;
  systemGuidelines: string;
  responseLength: AIResponseLength;
  maxReplyChars: number;
  maxSentences: number;
  maxQuestionsPerReply: number;
  toneOfVoice: AIToneOfVoice;
  useEmojis: boolean;
  responseDelayMinSec: number;
  responseDelayMaxSec: number;
  debounceSeconds: number;
  simulateTyping: boolean;
  autoReplyMode: AIAutoReplyMode;
  businessHoursStart: number;
  businessHoursEnd: number;
  enabled: boolean;
  pausedManually?: boolean;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export type AISessionControlAction =
  | 'pause'
  | 'resume'
  | 'takeover'
  | 'transfer'
  | 'close'
  | 'mark_sale'
  | 'dismiss_alert';

export interface AILeadSession {
  id: string;
  ownerUid: string;
  leadId: string;
  phone: string;
  leadName: string;
  companyName: string;
  businessSegment: string;
  campaignId: string;
  campaignName: string;
  agentId: string;
  agentName: string;
  instanceId: string;
  originTemplateId?: string;
  originTemplateName?: string;
  originTemplateBody?: string;
  status: AISessionStatus;
  salesStage: AISalesStage;
  commercialState?: CommercialState;
  identifiedNeeds: string;
  objections: string[];
  presentedOffer: string;
  commercialStatus: string;
  proposalSent: boolean;
  saleCompleted: boolean;
  handoffAlertActive?: boolean;
  handoffAlertReason?: string;
  handoffAlertAt?: TimestampValue;
  handoffAcknowledgedAt?: TimestampValue;
  activeAuthorization?: string;
  humanTakeoverBy?: string;
  humanTakeoverAt?: TimestampValue;
  aiRepliesCount: number;
  lastError: string;
  legalState?: string;
  legalCandidateName?: string;
  lastMessageAt: TimestampValue;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export type AgentNoticeType =
  | 'real_interest'
  | 'special_payment'
  | 'discount_request'
  | 'ready_to_close_condition'
  | 'custom_proposal'
  | 'human_approval_needed'
  | 'outside_permissions'
  | 'insufficient_info';

export type AgentNoticePriority = 'alta' | 'media' | 'baixa';
export type AgentNoticeStatus = 'pending' | 'authorized' | 'rejected' | 'taken_over' | 'resolved';

export interface AgentNotice {
  id: string;
  ownerUid: string;
  leadId: string;
  sessionId: string;
  phone: string;
  leadName: string;
  companyName: string;
  campaignId: string;
  campaignName: string;
  agentId: string;
  agentName: string;
  instanceId: string;
  noticeType: AgentNoticeType;
  priority: AgentNoticePriority;
  status: AgentNoticeStatus;
  conversationSummary: string;
  identifiedNeed: string;
  reason: string;
  suggestedNextAction: string;
  requestedActionType: string;
  requestedActionDetails: string;
  authorizationNote: string;
  authorizationLimits: Record<string, string | number | boolean>;
  authorizedBy: string;
  authorizedAt: TimestampValue;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface ClosingStrategyConfig {
  priceDisclosureMode: 'alert_before_price' | 'present_configured_price';
  situationAInterest: string;
  situationBPriceInquiry: string;
  situationCDiscountRequest: string;
  situationDPaymentNegotiation: string;
  situationEReadyToClose: string;
  situationFSpecialCondition: string;
  situationGComplexObjection: string;
}

export interface LeadAIConfig {
  id: string;
  ownerUid: string;
  leadId: string;
  phone: string;
  interestedService: string;
  standardPrice: number;
  minAuthorizedBudget: number;
  maxAuthorizedBudget: number;
  maxDiscountPercent: number;
  authorizedPaymentTerms: string;
  installmentLimit: string;
  allowNegotiation: boolean;
  requireHumanApprovalForDiscount: boolean;
  commercialNotes: string;
  closingStrategy: ClosingStrategyConfig;
  updatedBy: string;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export type LeadDecisionEventType =
  | 'notice_created'
  | 'action_authorized'
  | 'action_rejected'
  | 'human_takeover'
  | 'agent_paused'
  | 'agent_resumed'
  | 'budget_updated'
  | 'discount_authorized'
  | 'terms_negotiated'
  | 'negotiation_outcome';

export interface LeadDecisionLog {
  id: string;
  ownerUid: string;
  leadId: string;
  sessionId: string;
  phone: string;
  noticeId: string;
  eventType: LeadDecisionEventType;
  title: string;
  description: string;
  actorUid: string;
  actorName: string;
  metadata: Record<string, unknown>;
  createdAt: TimestampValue;
}

export const TEMPLATE_CATEGORIES = [
  'Abordagem inicial',
  'Apresentação comercial',
  'Prospecção consultiva',
  'Identificação de necessidades',
  'Apresentação de oportunidades',
  'Oferta de sites',
  'Quebra de objeções',
  'Follow-up',
  'Recuperação de interessados',
  'Fechamento de vendas',
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];
export type MessageTemplateStatus = 'active' | 'pending_approval' | 'archived';

export interface MessageTemplate {
  id: string;
  ownerUid: string;
  name: string;
  category: TemplateCategory | string;
  body: string;
  commercialGoal: string;
  variables: string[];
  isFavorite: boolean;
  isDefault: boolean;
  status: MessageTemplateStatus;
  aiGenerated: boolean;
  aiRationale: string;
  instanceId?: string;
  pausedManually?: boolean;
  lastSyncedAt?: TimestampValue;
  replyRate?: number;
  interestRate?: number;
  conversionRate?: number;
  sentCount?: number;
  deliveredCount?: number;
  failedCount?: number;
  repliesCount?: number;
  interestedCount?: number;
  proposalsCount?: number;
  salesCount?: number;
  errorRate?: number;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface TemplatePerformanceRow {
  templateId: string;
  templateName: string;
  category: string;
  isFavorite: boolean;
  status: MessageTemplateStatus;
  sent: number;
  delivered: number;
  failed: number;
  replies: number;
  interested: number;
  proposals: number;
  sales: number;
  replyRate: number;
  interestRate: number;
  conversionRate: number;
  errorRate: number;
}

export interface TemplateCategoryMetrics {
  category: string;
  sent: number;
  delivered: number;
  replies: number;
  interested: number;
  sales: number;
  replyRate: number;
  interestRate: number;
  conversionRate: number;
}

export interface TemplateCampaignMetrics {
  campaignId: string;
  campaignName: string;
  sent: number;
  delivered: number;
  replies: number;
  interested: number;
  sales: number;
  replyRate: number;
  conversionRate: number;
}

export interface TemplateAnalyticsResponse {
  summary: {
    totalSent: number;
    totalDelivered: number;
    totalFailed: number;
    totalReplies: number;
    totalInterested: number;
    totalProposals: number;
    totalSales: number;
    replyRate: number;
    interestRate: number;
    conversionRate: number;
    errorRate: number;
  };
  byTemplate: TemplatePerformanceRow[];
  byCategory: TemplateCategoryMetrics[];
  byCampaign: TemplateCampaignMetrics[];
  rankings: {
    bestByReplies: TemplatePerformanceRow[];
    bestByInterest: TemplatePerformanceRow[];
    bestBySales: TemplatePerformanceRow[];
    lowPerforming: TemplatePerformanceRow[];
    noResults: TemplatePerformanceRow[];
    topConverter: TemplatePerformanceRow | null;
  };
  insights: string[];
  availableSegments: string[];
}

export interface AIAgentErrorLog {
  id: string;
  ownerUid: string;
  sessionId: string;
  campaignId: string;
  agentId: string;
  instanceId: string;
  phone: string;
  errorType: string;
  errorMessage: string;
  createdAt: TimestampValue;
}

export interface AutomationRule {
  id: string;
  ownerUid: string;
  name: string;
  enabled: boolean;
  triggerType: AutomationTriggerType;
  instanceId: string;
  targetStage: 'todos' | 'novo' | 'contatado' | 'respondeu' | 'qualificado';
  matchMode: AutomationMatchMode;
  keywords: string;
  waitMinutes: number;
  delayBeforeSendSec: number;
  maxExecutionsPerLead: number;
  cooldownMinutes: number;
  onlyBusinessHours: boolean;
  startHour: number;
  endHour: number;
  messageTemplate: string;
  drawStrategy?: DrawStrategy;
  messagePool?: string[];
  nextStage: AutomationNextStage;
  mode: CampaignMode;
  triggeredCount: number;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface AutomationLog {
  id: string;
  ownerUid: string;
  automationId: string;
  automationName: string;
  triggerType: AutomationTriggerType;
  leadId: string;
  leadName: string;
  phone: string;
  instanceId: string;
  matchedContext: string;
  sentBody: string;
  status: AutomationLogStatus;
  errorMessage: string;
  createdAt: TimestampValue;
}

export interface InboundMessageEvent {
  id: string;
  instanceId: string;
  phone: string;
  senderName: string;
  body: string;
  timestampIso: string;
  persistedOnServer?: boolean;
  direction?: 'inbound' | 'outbound';
  fromMe?: boolean;
  isHistorySync?: boolean;
}

export interface SecurityControlsState {
  ownerUid: string;
  emergencyPauseAll: boolean;
  emergencyPausedAt?: TimestampValue;
  emergencyPauseReason: string;
  protectionLevel: ProtectionLevel;
  autoProtectionReason: string;
  internalRiskEstimate: number;
  internalRiskDisclaimer: string;
  securityTestsPassed: boolean;
  lastTestsRunAt?: TimestampValue;
  dataRetentionDays: number;
  updatedAt?: TimestampValue;
}

export interface SecurityIncident {
  id: string;
  ownerUid: string;
  instanceId: string;
  campaignId: string;
  agentId: string;
  severity: 'info' | 'warning' | 'risk' | 'critical';
  incidentType: string;
  title: string;
  description: string;
  autoPaused: boolean;
  resolved: boolean;
  resolvedAt?: TimestampValue;
  createdAt: TimestampValue;
}

export interface SecurityAuditLog {
  id: string;
  ownerUid: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  metadata: Record<string, unknown>;
  createdAt: TimestampValue;
}

export interface OptOutRegistryEntry {
  id: string;
  ownerUid: string;
  phoneDigits: string;
  phoneTail8: string;
  reason: string;
  source: string;
  optedOutAt: TimestampValue;
  createdAt: TimestampValue;
}

export interface SecurityTestResult {
  id: number;
  code: string;
  name: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

export interface SecurityTestSuiteReport {
  ok: boolean;
  passedCount: number;
  totalCount: number;
  executedAt: string;
  sandboxIsolated: true;
  results: SecurityTestResult[];
}

export interface SecurityOverviewData {
  controls: SecurityControlsState;
  summary: {
    totalConnections: number;
    connectedCount: number;
    disconnectedCount: number;
    pausedInstancesCount: number;
    leadsFound: number;
    leadsOptedOut: number;
    sentToday: number;
    deliveredPeriod: number;
    readPeriod: number;
    rejectedPeriod: number;
    failedPeriod: number;
    optOutRate: number;
    failureRate: number;
    aiRepliesPeriod: number;
    aiBlockedReplies: number;
    humanTakeoversPeriod: number;
    activeCampaigns: number;
    activeAgents: number;
    openIncidents: number;
  };
  instances: WhatsAppInstance[];
  incidents: SecurityIncident[];
  auditLogs: SecurityAuditLog[];
  optOutCount: number;
  webhookBasePath: string;
}

export interface AuditReportData {
  generatedAt: string;
  preservedProviders: Array<{
    item: string;
    location: string;
    details: string;
    status: 'active';
  }>;
  implementedSafeguards: string[];
  modifiedModules: string[];
  testResultsSummary: {
    passedCount: number;
    totalCount: number;
    lastRunAt: string | null;
    allPassed: boolean;
  };
}

export const AI_SESSION_STATUS_LABELS: Record<AISessionStatus, string> = {
  active: 'Agente ativo',
  awaiting_authorization: 'Aguardando autorização',
  paused: 'Agente pausado',
  human_takeover: 'Atendimento humano',
  transferred: 'Atendimento humano',
  closed: 'Encerrado',
  opted_out: 'Descadastrado (LGPD)',
  converted: 'Venda concluída',
};

export const AI_COMMERCIAL_STATE_LABELS: Record<CommercialState, string> = {
  primeiro_contato: 'Primeiro contato',
  conversa_iniciada: 'Conversa iniciada',
  necessidade_identificada: 'Necessidade identificada',
  interesse_demonstrado: 'Interesse demonstrado',
  servico_apresentado: 'Serviço apresentado',
  preco_apresentado: 'Preço apresentado',
  negociacao_em_andamento: 'Negociação em andamento',
  aguardando_aprovacao: 'Aguardando aprovação',
  pronto_para_fechar: 'Pronto para fechar',
  venda_concluida: 'Venda concluída',
  sem_interesse: 'Sem interesse',
  atendimento_humano: 'Atendimento humano',
};

export const NOTICE_TYPE_LABELS: Record<AgentNoticeType, string> = {
  real_interest: 'Interesse real em contratar',
  special_payment: 'Condição especial de pagamento',
  discount_request: 'Pedido de desconto / negociação',
  ready_to_close_condition: 'Pronto p/ fechar com condição específica',
  custom_proposal: 'Proposta personalizada',
  human_approval_needed: 'Necessidade exige aprovação humana',
  outside_permissions: 'Fora das permissões do agente',
  insufficient_info: 'Informações insuficientes para avançar',
};

export const AI_SALES_STAGE_LABELS: Record<AISalesStage, string> = {
  abertura: 'Abertura / Conexão',
  investigacao: 'Investigando Necessidade',
  interesse: 'Interesse / Benefícios',
  proposta: 'Proposta & Preço',
  objecao: 'Contornando Objeção',
  fechamento: 'Em Fechamento',
  venda_concluida: 'Venda Concluída',
  perdido: 'Descartado / Opt-out',
};

export const ENGINE_LABELS: Record<EngineType, string> = {
  baileys_native: 'WhatsApp Web Nativo (QR Code / Baileys)',
  evolution_api: 'Evolution API v2',
  wppconnect: 'WPPConnect Gateway',
  z_api: 'Z-API Gateway',
};

export const STAGE_LABELS: Record<LeadStage, string> = {
  novo: 'Novo',
  contatado: 'Contatado',
  respondeu: 'Respondeu',
  qualificado: 'Qualificado',
  descartado: 'Descartado',
};

export const STATUS_LABELS: Record<ConnectionStatus, string> = {
  connected: 'Conectado',
  disconnected: 'Desconectado',
  connecting: 'Conectando...',
  qr_ready: 'QR Code pronto',
  error: 'Erro de conexão',
  suspended: 'Pausado manualmente',
  attention: 'Atenção necessária',
  restricted: 'Pausado por proteção',
};

export const CONSENT_STATUS_LABELS: Record<LeadConsentStatus, string> = {
  authorized: 'Autorizado (Opt-in)',
  awaiting_proof: 'Aguardando comprovação',
  no_authorization: 'Sem autorização',
  opted_out: 'Descadastrado (Opt-out)',
  blocked_campaigns: 'Bloqueado p/ campanhas',
  invalid_number: 'Número inválido',
  unverified_number: 'Número não verificado',
};

export const TRIGGER_TYPE_LABELS: Record<AutomationTriggerType, string> = {
  on_reply: 'Quando cliente responder',
  no_reply_timeout: 'Tempo sem resposta (Follow-up)',
};

export const MATCH_MODE_LABELS: Record<AutomationMatchMode, string> = {
  any: 'Qualquer mensagem recebida',
  contains_any: 'Contém alguma palavra-chave',
  contains_all: 'Contém todas as palavras-chave',
  not_contains: 'Não contém nenhuma das palavras',
};

export const DRAW_STRATEGY_LABELS: Record<DrawStrategy, string> = {
  shuffle_no_repeat: 'Alternado sem repetir (Recomendado)',
  random: 'Aleatório a cada envio',
  round_robin: 'Em ordem (1 → 2 → 3)',
};

export type LegalConsultationOutcome =
  | 'awaiting_identity'
  | 'consulted_success'
  | 'cpf_not_found'
  | 'datajud_not_found'
  | 'datajud_error'
  | 'financial_handoff'
  | 'other_subject_handoff';

export interface LegalProcessConfig {
  ownerUid: string;
  enabled: boolean;
  instanceId: string;
  sheetUrl: string;
  sheetProvider: 'manual' | 'google_sheets' | 'onedrive' | string;
  autoSyncOnMessage: boolean;
  lastSyncedAt?: TimestampValue;
  lastSyncStatus: string;
  lastSyncCount: number;
  datajudConfigured?: boolean;
  updatedAt?: TimestampValue;
}

export interface LegalClientRecord {
  id: string;
  ownerUid: string;
  clientName: string;
  cpfDigits: string;
  processNumber: string;
  tribunal: string;
  source: string;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface LegalConsultationLog {
  id: string;
  ownerUid: string;
  sessionId: string;
  phone: string;
  senderName: string;
  cpfQueried: string;
  clientNameMatched: string;
  processNumber: string;
  tribunal: string;
  rawMovement: string;
  translatedReply: string;
  outcome: LegalConsultationOutcome | string;
  createdAt: TimestampValue;
}

export type SiteProjectStatus =
  | 'rascunho'
  | 'previa_gerada'
  | 'abordado'
  | 'interessado'
  | 'aguardando_pix'
  | 'pago'
  | 'entregue';

export type SiteTemplateKey =
  | 'barbearia_estetica'
  | 'clinica_saude'
  | 'advocacia_servicos'
  | 'delivery_local'
  | 'negocio_local';

export interface SiteProjectPayload {
  /** Informações enviadas pelo cliente; preservadas ao gerar novamente. */
  client?: { logoUrl?: string; photos?: string[]; services?: string; differential?: string; mapsPhotoNames?: string[]; photosSource?: string };
  headline: string;
  subheadline: string;
  badgeText: string;
  aboutTitle: string;
  aboutText: string;
  ctaText: string;
  services: Array<{ title: string; description: string }>;
  differentials: string[];
  testimonials: Array<{ author: string; role: string; quote: string }>;
  faq: Array<{ question: string; answer: string }>;
  whatsappDisplay: string;
  cityLabel: string;
}

export interface SiteProject {
  id: string;
  ownerUid: string;
  leadId: string;
  slug: string;
  businessName: string;
  contactName: string;
  phone: string;
  niche: string;
  city: string;
  address: string;
  currentWebsite: string;
  sourceUrl: string;
  templateKey: SiteTemplateKey | string;
  brandColor: string;
  priceBrl: number;
  sitePayload: SiteProjectPayload;
  status: SiteProjectStatus | string;
  campaignId: string;
  instanceId: string;
  aiAgentId: string;
  previewViews: number;
  deliveredAt?: TimestampValue;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface SitePixCharge {
  id: string;
  ownerUid: string;
  projectId: string;
  leadId: string;
  txid: string;
  provider: string;
  externalChargeId: string;
  amountBrl: number;
  pixPayload: string;
  status: 'pending' | 'paid' | 'cancelled' | 'expired' | string;
  payerName: string;
  paidAt?: TimestampValue;
  deliveredViaWhatsapp: boolean;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
}

export interface SiteStudioConfig {
  ownerUid: string;
  pixKeyType: 'cpf' | 'cnpj' | 'email' | 'telefone' | 'aleatoria' | string;
  pixKey: string;
  pixBeneficiaryName: string;
  pixCity: string;
  defaultPriceBrl: number;
  gatewayProvider: 'pix_estatico_manual' | 'mercadopago' | 'asaas' | 'pagarme' | string;
  hasWebhookToken: boolean;
  webhookTokenMasked: string;
  hasGatewayAccessToken: boolean;
  gatewayAccessTokenMasked: string;
  defaultInstanceId: string;
  defaultAgentId: string;
  dailyProspectLimit: number;
  autoDeliverOnPix: boolean;
  deliveryMessageTemplate: string;
  webhookUrl?: string;
  updatedAt?: TimestampValue;
}

export interface SiteStudioMetrics {
  todayBrl: number;
  yesterdayBrl: number;
  last7DaysBrl: number;
  last30DaysBrl: number;
  totalBrl: number;
  paidCount: number;
  pendingCount: number;
  totalProjects: number;
  previewsReadyCount: number;
  deliveredCount: number;
}


