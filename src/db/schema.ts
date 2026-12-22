import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Operador'),
  companyName: text('company_name').notNull().default('Minha Operação B2B'),
  whatsapp: text('whatsapp').notNull().default(''),
  role: text('role').notNull().default('user'),
  accessStatus: text('access_status').notNull().default('unregistered'),
  adminAlertPhone: text('admin_alert_phone').notNull().default(''),
  adminAlertInstanceId: text('admin_alert_instance_id').notNull().default(''),
  plan: text('plan').notNull().default('pro'),
  subscriptionStatus: text('subscription_status').notNull().default('active'),
  dailyMessageLimit: integer('daily_message_limit').notNull().default(0),
  maxInstances: integer('max_instances').notNull().default(3),
  maxLeads: integer('max_leads').notNull().default(5000),
  maxAutomations: integer('max_automations').notNull().default(15),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const accessRequests = pgTable(
  'access_requests',
  {
    id: text('id').primaryKey(),
    uid: text('uid').notNull().default(''),
    fullName: text('full_name').notNull(),
    email: text('email').notNull(),
    whatsapp: text('whatsapp').notNull(),
    companyName: text('company_name').notNull(),
    requestedPlan: text('requested_plan').notNull().default('pro'),
    notes: text('notes').notNull().default(''),
    status: text('status').notNull().default('pending'),
    notifiedChannels: jsonb('notified_channels').$type<string[]>().notNull().default([]),
    reviewedBy: text('reviewed_by').notNull().default(''),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('access_requests_email_idx').on(table.email),
    index('access_requests_status_idx').on(table.status),
  ]
);

export const whatsappInstances = pgTable(
  'whatsapp_instances',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    engine: text('engine').notNull(),
    status: text('status').notNull().default('disconnected'),
    phoneNumber: text('phone_number').notNull().default(''),
    pushName: text('push_name').notNull().default(''),
    gatewayUrl: text('gateway_url').notNull().default(''),
    gatewayApiKey: text('gateway_api_key').notNull().default(''),
    gatewayInstanceName: text('gateway_instance_name').notNull().default(''),
    providerName: text('provider_name').notNull().default('Baileys Web'),
    businessAccountId: text('business_account_id').notNull().default(''),
    wabaId: text('waba_id').notNull().default(''),
    phoneNumberId: text('phone_number_id').notNull().default(''),
    displayName: text('display_name').notNull().default(''),
    accessTokenEncrypted: text('access_token_encrypted').notNull().default(''),
    appSecretEncrypted: text('app_secret_encrypted').notNull().default(''),
    webhookVerifyToken: text('webhook_verify_token').notNull().default(''),
    qualityRating: text('quality_rating').notNull().default('UNKNOWN'),
    messagingLimitTier: text('messaging_limit_tier').notNull().default('UNKNOWN'),
    metaDailyLimit: integer('meta_daily_limit').notNull().default(250),
    officialStatus: text('official_status').notNull().default('disconnected'),
    restrictionReason: text('restriction_reason').notNull().default(''),
    pausedManually: boolean('paused_manually').notNull().default(false),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    dailyLimit: integer('daily_limit').notNull().default(0),
    sentToday: integer('sent_today').notNull().default(0),
    lastError: text('last_error').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('whatsapp_instances_owner_uid_idx').on(table.ownerUid),
    index('whatsapp_instances_phone_number_id_idx').on(table.phoneNumberId),
  ]
);

export const leads = pgTable(
  'leads',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    company: text('company').notNull().default(''),
    role: text('role').notNull().default(''),
    stage: text('stage').notNull().default('novo'),
    notes: text('notes').notNull().default(''),
    city: text('city').notNull().default(''),
    niche: text('niche').notNull().default('Geral'),
    mapsUrl: text('maps_url').notNull().default(''),
    contactOrigin: text('contact_origin').notNull().default('manual'),
    communicationPurpose: text('communication_purpose').notNull().default('prospeccao_comercial'),
    consentStatus: text('consent_status').notNull().default('no_authorization'),
    consentOrigin: text('consent_origin').notNull().default(''),
    consentAt: timestamp('consent_at', { withTimezone: true }),
    consentEvidence: text('consent_evidence').notNull().default(''),
    optOutStatus: boolean('opt_out_status').notNull().default(false),
    optedOutAt: timestamp('opted_out_at', { withTimezone: true }),
    lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }),
    serviceWindowExpiresAt: timestamp('service_window_expires_at', { withTimezone: true }),
    phoneVerified: boolean('phone_verified').notNull().default(false),
    lastContactIso: text('last_contact_iso').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('leads_owner_uid_idx').on(table.ownerUid),
    index('leads_niche_idx').on(table.niche),
    index('leads_consent_status_idx').on(table.consentStatus),
  ]
);

export const campaigns = pgTable(
  'campaigns',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    instanceId: text('instance_id').notNull(),
    targetStage: text('target_stage').notNull().default('todos'),
    targetNiche: text('target_niche').notNull().default(''),
    messageTemplate: text('message_template').notNull(),
    drawStrategy: text('draw_strategy').notNull().default('shuffle_no_repeat'),
    messagePool: jsonb('message_pool').$type<string[]>().notNull().default([]),
    shuffleLeads: boolean('shuffle_leads').notNull().default(true),
    batchSize: integer('batch_size').notNull().default(15),
    batchPauseSec: integer('batch_pause_sec').notNull().default(90),
    simulateTyping: boolean('simulate_typing').notNull().default(true),
    intervalMode: text('interval_mode').notNull().default('variable'),
    intervalPreset: text('interval_preset').notNull().default('custom'),
    minDelaySec: integer('min_delay_sec').notNull().default(30),
    maxDelaySec: integer('max_delay_sec').notNull().default(60),
    mode: text('mode').notNull().default('real'),
    status: text('status').notNull().default('rascunho'),
    totalLeads: integer('total_leads').notNull().default(0),
    sentCount: integer('sent_count').notNull().default(0),
    deliveredCount: integer('delivered_count').notNull().default(0),
    pendingCount: integer('pending_count').notNull().default(0),
    skippedCount: integer('skipped_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    rejectedCount: integer('rejected_count').notNull().default(0),
    avgIntervalSec: integer('avg_interval_sec').notNull().default(0),
    pauseReason: text('pause_reason').notNull().default(''),
    accountHealthStatus: text('account_health_status').notNull().default('healthy'),
    consecutiveFailures: integer('consecutive_failures').notNull().default(0),
    aiAgentEnabled: boolean('ai_agent_enabled').notNull().default(false),
    aiAgentId: text('ai_agent_id').notNull().default(''),
    templateSelectionMode: text('template_selection_mode').notNull().default('custom'),
    selectedTemplateIds: jsonb('selected_template_ids').$type<string[]>().notNull().default([]),
    selectedTemplateCategory: text('selected_template_category').notNull().default(''),
    startedAt: timestamp('started_at', { withTimezone: true }),
    pausedAt: timestamp('paused_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('campaigns_owner_uid_idx').on(table.ownerUid)]
);

export const campaignQueueItems = pgTable(
  'campaign_queue_items',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    campaignId: text('campaign_id')
      .notNull()
      .references(() => campaigns.id, { onDelete: 'cascade' }),
    leadId: text('lead_id').notNull().default(''),
    leadName: text('lead_name').notNull().default(''),
    phone: text('phone').notNull(),
    dedupKey: text('dedup_key').notNull(),
    instanceId: text('instance_id').notNull().default(''),
    position: integer('position').notNull().default(0),
    templateId: text('template_id').notNull().default(''),
    templateName: text('template_name').notNull().default(''),
    templateCategory: text('template_category').notNull().default(''),
    renderedBody: text('rendered_body').notNull().default(''),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error').notNull().default(''),
    externalMessageId: text('external_message_id').notNull().default(''),
    intervalAppliedSec: integer('interval_applied_sec').notNull().default(0),
    scheduledAfter: timestamp('scheduled_after', { withTimezone: true }),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    rejectedReason: text('rejected_reason').notNull().default(''),
    idempotencyKey: text('idempotency_key').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('campaign_queue_items_owner_uid_idx').on(table.ownerUid),
    index('campaign_queue_items_campaign_id_idx').on(table.campaignId),
    index('campaign_queue_items_phone_idx').on(table.phone),
    index('campaign_queue_items_dedup_key_idx').on(table.dedupKey),
    index('campaign_queue_items_ext_msg_idx').on(table.externalMessageId),
    index('campaign_queue_items_template_id_idx').on(table.templateId),
  ]
);

export const messageLogs = pgTable(
  'message_logs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    instanceId: text('instance_id').notNull(),
    leadId: text('lead_id').notNull().default(''),
    campaignId: text('campaign_id').notNull().default(''),
    templateId: text('template_id').notNull().default(''),
    templateName: text('template_name').notNull().default(''),
    templateCategory: text('template_category').notNull().default(''),
    leadName: text('lead_name').notNull().default(''),
    phone: text('phone').notNull(),
    direction: text('direction').notNull(),
    body: text('body').notNull(),
    status: text('status').notNull(),
    errorMessage: text('error_message').notNull().default(''),
    externalId: text('external_id').notNull().default(''),
    aiAgentId: text('ai_agent_id').notNull().default(''),
    idempotencyKey: text('idempotency_key').notNull().default(''),
    messagePurpose: text('message_purpose').notNull().default('campaign'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('message_logs_owner_uid_idx').on(table.ownerUid),
    index('message_logs_external_id_idx').on(table.externalId),
    index('message_logs_template_id_idx').on(table.templateId),
    index('message_logs_idempotency_idx').on(table.idempotencyKey),
  ]
);

export const messageTemplates = pgTable(
  'message_templates',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    body: text('body').notNull(),
    commercialGoal: text('commercial_goal').notNull().default(''),
    variables: jsonb('variables').$type<string[]>().notNull().default([]),
    isFavorite: boolean('is_favorite').notNull().default(false),
    isDefault: boolean('is_default').notNull().default(false),
    status: text('status').notNull().default('active'),
    aiGenerated: boolean('ai_generated').notNull().default(false),
    aiRationale: text('ai_rationale').notNull().default(''),
    instanceId: text('instance_id').notNull().default(''),
    metaTemplateId: text('meta_template_id').notNull().default(''),
    metaTemplateName: text('meta_template_name').notNull().default(''),
    metaLanguage: text('meta_language').notNull().default('pt_BR'),
    metaCategory: text('meta_category').notNull().default('MARKETING'),
    metaStatus: text('meta_status').notNull().default('NONE'),
    metaRejectionReason: text('meta_rejection_reason').notNull().default(''),
    pausedManually: boolean('paused_manually').notNull().default(false),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('message_templates_owner_uid_idx').on(table.ownerUid),
    index('message_templates_category_idx').on(table.category),
    index('message_templates_status_idx').on(table.status),
    index('message_templates_meta_status_idx').on(table.metaStatus),
  ]
);

export const aiAgents = pgTable(
  'ai_agents',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    slug: text('slug').notNull().default('closer_de_sites'),
    name: text('name').notNull(),
    companyName: text('company_name').notNull().default('Minha Empresa'),
    specialty: text('specialty').notNull(),
    agentCategory: text('agent_category').notNull().default('vendas_diretas'),
    businessNiche: text('business_niche').notNull().default('Produtos e Serviços em Geral'),
    targetAudience: text('target_audience').notNull().default(''),
    pricingCatalog: text('pricing_catalog').notNull(),
    knowledgeBase: text('knowledge_base').notNull().default(''),
    objectionPlaybook: text('objection_playbook').notNull().default(''),
    closingGoal: text('closing_goal')
      .notNull()
      .default(
        'Conduzir o cliente até o próximo passo claro: fechar pedido/venda, enviar link, agendar atendimento ou acionar humano se necessário.'
      ),
    forbiddenTopics: text('forbidden_topics').notNull().default(''),
    pricePolicyMode: text('price_policy_mode').notNull().default('approval_required'),
    systemGuidelines: text('system_guidelines').notNull().default(''),
    responseLength: text('response_length').notNull().default('curto'),
    maxReplyChars: integer('max_reply_chars').notNull().default(220),
    maxSentences: integer('max_sentences').notNull().default(2),
    maxQuestionsPerReply: integer('max_questions_per_reply').notNull().default(1),
    toneOfVoice: text('tone_of_voice').notNull().default('consultivo_direto'),
    useEmojis: boolean('use_emojis').notNull().default(false),
    responseDelayMinSec: integer('response_delay_min_sec').notNull().default(4),
    responseDelayMaxSec: integer('response_delay_max_sec').notNull().default(10),
    debounceSeconds: integer('debounce_seconds').notNull().default(6),
    simulateTyping: boolean('simulate_typing').notNull().default(true),
    autoReplyMode: text('auto_reply_mode').notNull().default('all_assigned'),
    businessHoursStart: integer('business_hours_start').notNull().default(8),
    businessHoursEnd: integer('business_hours_end').notNull().default(19),
    enabled: boolean('enabled').notNull().default(true),
    pausedManually: boolean('paused_manually').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ai_agents_owner_uid_idx').on(table.ownerUid)]
);

export const aiLeadSessions = pgTable(
  'ai_lead_sessions',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    leadId: text('lead_id').notNull().default(''),
    phone: text('phone').notNull(),
    leadName: text('lead_name').notNull().default(''),
    companyName: text('company_name').notNull().default(''),
    businessSegment: text('business_segment').notNull().default(''),
    campaignId: text('campaign_id').notNull().default(''),
    campaignName: text('campaign_name').notNull().default(''),
    agentId: text('agent_id').notNull().default(''),
    agentName: text('agent_name').notNull().default(''),
    instanceId: text('instance_id').notNull().default(''),
    originTemplateId: text('origin_template_id').notNull().default(''),
    originTemplateName: text('origin_template_name').notNull().default(''),
    originTemplateBody: text('origin_template_body').notNull().default(''),
    status: text('status').notNull().default('active'),
    salesStage: text('sales_stage').notNull().default('abertura'),
    commercialState: text('commercial_state').notNull().default('primeiro_contato'),
    identifiedNeeds: text('identified_needs').notNull().default(''),
    objections: jsonb('objections').$type<string[]>().notNull().default([]),
    presentedOffer: text('presented_offer').notNull().default(''),
    commercialStatus: text('commercial_status').notNull().default('Em atendimento inicial'),
    proposalSent: boolean('proposal_sent').notNull().default(false),
    saleCompleted: boolean('sale_completed').notNull().default(false),
    handoffAlertActive: boolean('handoff_alert_active').notNull().default(false),
    handoffAlertReason: text('handoff_alert_reason').notNull().default(''),
    handoffAlertAt: timestamp('handoff_alert_at', { withTimezone: true }),
    handoffAcknowledgedAt: timestamp('handoff_acknowledged_at', { withTimezone: true }),
    activeAuthorization: text('active_authorization').notNull().default(''),
    humanTakeoverBy: text('human_takeover_by').notNull().default(''),
    humanTakeoverAt: timestamp('human_takeover_at', { withTimezone: true }),
    aiRepliesCount: integer('ai_replies_count').notNull().default(0),
    legalState: text('legal_state').notNull().default('idle'),
    legalCandidateName: text('legal_candidate_name').notNull().default(''),
    lastError: text('last_error').notNull().default(''),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('ai_lead_sessions_owner_uid_idx').on(table.ownerUid),
    index('ai_lead_sessions_phone_idx').on(table.phone),
  ]
);

export const agentNotices = pgTable(
  'agent_notices',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    leadId: text('lead_id').notNull().default(''),
    sessionId: text('session_id').notNull().default(''),
    phone: text('phone').notNull(),
    leadName: text('lead_name').notNull().default(''),
    companyName: text('company_name').notNull().default(''),
    campaignId: text('campaign_id').notNull().default(''),
    campaignName: text('campaign_name').notNull().default(''),
    agentId: text('agent_id').notNull().default(''),
    agentName: text('agent_name').notNull().default(''),
    instanceId: text('instance_id').notNull().default(''),
    noticeType: text('notice_type').notNull().default('real_interest'),
    priority: text('priority').notNull().default('alta'),
    status: text('status').notNull().default('pending'),
    conversationSummary: text('conversation_summary').notNull().default(''),
    identifiedNeed: text('identified_need').notNull().default(''),
    reason: text('reason').notNull().default(''),
    suggestedNextAction: text('suggested_next_action').notNull().default(''),
    requestedActionType: text('requested_action_type').notNull().default(''),
    requestedActionDetails: text('requested_action_details').notNull().default(''),
    authorizationNote: text('authorization_note').notNull().default(''),
    authorizationLimits: jsonb('authorization_limits')
      .$type<Record<string, string | number | boolean>>()
      .notNull()
      .default({}),
    authorizedBy: text('authorized_by').notNull().default(''),
    authorizedAt: timestamp('authorized_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('agent_notices_owner_uid_idx').on(table.ownerUid),
    index('agent_notices_phone_idx').on(table.phone),
    index('agent_notices_status_idx').on(table.status),
  ]
);

export const leadAiConfigs = pgTable(
  'lead_ai_configs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    leadId: text('lead_id').notNull().default(''),
    phone: text('phone').notNull().default(''),
    interestedService: text('interested_service').notNull().default('Site Profissional'),
    standardPrice: doublePrecision('standard_price').notNull().default(0),
    minAuthorizedBudget: doublePrecision('min_authorized_budget').notNull().default(0),
    maxAuthorizedBudget: doublePrecision('max_authorized_budget').notNull().default(0),
    maxDiscountPercent: doublePrecision('max_discount_percent').notNull().default(0),
    authorizedPaymentTerms: text('authorized_payment_terms').notNull().default('PIX ou Cartão'),
    installmentLimit: text('installment_limit').notNull().default('Até 3x sem juros'),
    allowNegotiation: boolean('allow_negotiation').notNull().default(false),
    requireHumanApprovalForDiscount: boolean('require_human_approval_for_discount')
      .notNull()
      .default(true),
    commercialNotes: text('commercial_notes').notNull().default(''),
    closingStrategy: jsonb('closing_strategy')
      .$type<{
        priceDisclosureMode: 'alert_before_price' | 'present_configured_price';
        situationAInterest: string;
        situationBPriceInquiry: string;
        situationCDiscountRequest: string;
        situationDPaymentNegotiation: string;
        situationEReadyToClose: string;
        situationFSpecialCondition: string;
        situationGComplexObjection: string;
      }>()
      .notNull()
      .default({
        priceDisclosureMode: 'alert_before_price',
        situationAInterest: 'Continuar qualificando e esclarecer dúvidas até confirmar interesse de contratação.',
        situationBPriceInquiry: 'Apresentar somente valor e condições configuradas se autorizado; caso contrário gerar aviso.',
        situationCDiscountRequest: 'Verificar desconto máximo autorizado; se ultrapassar ou exigir aprovação, gerar aviso.',
        situationDPaymentNegotiation: 'Apresentar apenas opções autorizadas; condições extras geram aviso.',
        situationEReadyToClose: 'Confirmar intenção e encaminhar apenas etapas autorizadas ou gerar aviso de fechamento.',
        situationFSpecialCondition: 'Interromper negociação automática neste ponto e abrir aviso para decisão humana.',
        situationGComplexObjection: 'Esclarecer dentro da capacidade comercial; se exigir decisão especial, abrir aviso.',
      }),
    updatedBy: text('updated_by').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('lead_ai_configs_owner_uid_idx').on(table.ownerUid),
    index('lead_ai_configs_lead_id_idx').on(table.leadId),
    index('lead_ai_configs_phone_idx').on(table.phone),
  ]
);

export const leadDecisionLogs = pgTable(
  'lead_decision_logs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    leadId: text('lead_id').notNull().default(''),
    sessionId: text('session_id').notNull().default(''),
    phone: text('phone').notNull().default(''),
    noticeId: text('notice_id').notNull().default(''),
    eventType: text('event_type').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    actorUid: text('actor_uid').notNull().default(''),
    actorName: text('actor_name').notNull().default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('lead_decision_logs_owner_uid_idx').on(table.ownerUid),
    index('lead_decision_logs_lead_id_idx').on(table.leadId),
    index('lead_decision_logs_phone_idx').on(table.phone),
  ]
);

export const aiAgentErrorLogs = pgTable(
  'ai_agent_error_logs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    sessionId: text('session_id').notNull().default(''),
    campaignId: text('campaign_id').notNull().default(''),
    agentId: text('agent_id').notNull().default(''),
    instanceId: text('instance_id').notNull().default(''),
    phone: text('phone').notNull().default(''),
    errorType: text('error_type').notNull().default('processing_error'),
    errorMessage: text('error_message').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('ai_agent_error_logs_owner_uid_idx').on(table.ownerUid)]
);

export const automations = pgTable(
  'automations',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    triggerType: text('trigger_type').notNull(),
    instanceId: text('instance_id').notNull().default('all'),
    targetStage: text('target_stage').notNull().default('todos'),
    matchMode: text('match_mode').notNull().default('any'),
    keywords: text('keywords').notNull().default(''),
    waitMinutes: integer('wait_minutes').notNull().default(60),
    delayBeforeSendSec: integer('delay_before_send_sec').notNull().default(5),
    maxExecutionsPerLead: integer('max_executions_per_lead').notNull().default(1),
    cooldownMinutes: integer('cooldown_minutes').notNull().default(1440),
    onlyBusinessHours: boolean('only_business_hours').notNull().default(false),
    startHour: integer('start_hour').notNull().default(8),
    endHour: integer('end_hour').notNull().default(18),
    messageTemplate: text('message_template').notNull(),
    drawStrategy: text('draw_strategy').notNull().default('shuffle_no_repeat'),
    messagePool: jsonb('message_pool').$type<string[]>().notNull().default([]),
    nextStage: text('next_stage').notNull().default('keep'),
    mode: text('mode').notNull().default('real'),
    triggeredCount: integer('triggered_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('automations_owner_uid_idx').on(table.ownerUid)]
);

export const automationLogs = pgTable(
  'automation_logs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    automationId: text('automation_id').notNull(),
    automationName: text('automation_name').notNull(),
    triggerType: text('trigger_type').notNull(),
    leadId: text('lead_id').notNull().default(''),
    leadName: text('lead_name').notNull().default(''),
    phone: text('phone').notNull(),
    instanceId: text('instance_id').notNull(),
    matchedContext: text('matched_context').notNull().default(''),
    sentBody: text('sent_body').notNull(),
    status: text('status').notNull(),
    errorMessage: text('error_message').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('automation_logs_owner_uid_idx').on(table.ownerUid)]
);

export const optOutRegistry = pgTable(
  'opt_out_registry',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    phoneDigits: text('phone_digits').notNull(),
    phoneTail8: text('phone_tail8').notNull(),
    reason: text('reason').notNull().default('Solicitação do contato'),
    source: text('source').notNull().default('manual'),
    optedOutAt: timestamp('opted_out_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('opt_out_registry_owner_phone_idx').on(table.ownerUid, table.phoneDigits),
    index('opt_out_registry_owner_tail8_idx').on(table.ownerUid, table.phoneTail8),
  ]
);

export const securityControls = pgTable('security_controls', {
  ownerUid: text('owner_uid')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  emergencyPauseAll: boolean('emergency_pause_all').notNull().default(false),
  emergencyPausedAt: timestamp('emergency_paused_at', { withTimezone: true }),
  emergencyPauseReason: text('emergency_pause_reason').notNull().default(''),
  protectionLevel: text('protection_level').notNull().default('normal'),
  autoProtectionReason: text('auto_protection_reason').notNull().default(''),
  internalRiskEstimate: integer('internal_risk_estimate').notNull().default(0),
  securityTestsPassed: boolean('security_tests_passed').notNull().default(false),
  lastTestsRunAt: timestamp('last_tests_run_at', { withTimezone: true }),
  dataRetentionDays: integer('data_retention_days').notNull().default(180),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const securityIncidents = pgTable(
  'security_incidents',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    instanceId: text('instance_id').notNull().default(''),
    campaignId: text('campaign_id').notNull().default(''),
    agentId: text('agent_id').notNull().default(''),
    severity: text('severity').notNull().default('warning'),
    incidentType: text('incident_type').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    autoPaused: boolean('auto_paused').notNull().default(false),
    resolved: boolean('resolved').notNull().default(false),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('security_incidents_owner_uid_idx').on(table.ownerUid),
    index('security_incidents_resolved_idx').on(table.resolved),
  ]
);

export const securityAuditLogs = pgTable(
  'security_audit_logs',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    actorUid: text('actor_uid').notNull().default(''),
    actorEmail: text('actor_email').notNull().default(''),
    action: text('action').notNull(),
    targetType: text('target_type').notNull().default('system'),
    targetId: text('target_id').notNull().default(''),
    details: text('details').notNull().default(''),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('security_audit_logs_owner_uid_idx').on(table.ownerUid),
    index('security_audit_logs_action_idx').on(table.action),
  ]
);

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: text('id').primaryKey(),
    provider: text('provider').notNull().default('whatsapp'),
    eventKey: text('event_key').notNull().unique(),
    phoneNumberId: text('phone_number_id').notNull().default(''),
    payloadHash: text('payload_hash').notNull().default(''),
    signatureValid: boolean('signature_valid').notNull().default(false),
    processedAt: timestamp('processed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('webhook_events_phone_number_id_idx').on(table.phoneNumberId)]
);

export const legalProcessConfigs = pgTable('legal_process_configs', {
  ownerUid: text('owner_uid')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(true),
  instanceId: text('instance_id').notNull().default('all'),
  sheetUrl: text('sheet_url').notNull().default(''),
  sheetProvider: text('sheet_provider').notNull().default('manual'),
  autoSyncOnMessage: boolean('auto_sync_on_message').notNull().default(true),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  lastSyncStatus: text('last_sync_status').notNull().default(''),
  lastSyncCount: integer('last_sync_count').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const legalClients = pgTable(
  'legal_clients',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    clientName: text('client_name').notNull(),
    cpfDigits: text('cpf_digits').notNull(),
    processNumber: text('process_number').notNull(),
    tribunal: text('tribunal').notNull(),
    source: text('source').notNull().default('manual'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('legal_clients_owner_uid_idx').on(table.ownerUid),
    index('legal_clients_owner_cpf_idx').on(table.ownerUid, table.cpfDigits),
  ]
);

export const legalConsultations = pgTable(
  'legal_consultations',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    sessionId: text('session_id').notNull().default(''),
    phone: text('phone').notNull(),
    senderName: text('sender_name').notNull().default(''),
    cpfQueried: text('cpf_queried').notNull().default(''),
    clientNameMatched: text('client_name_matched').notNull().default(''),
    processNumber: text('process_number').notNull().default(''),
    tribunal: text('tribunal').notNull().default(''),
    rawMovement: text('raw_movement').notNull().default(''),
    translatedReply: text('translated_reply').notNull().default(''),
    outcome: text('outcome').notNull().default('consulted_success'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('legal_consultations_owner_uid_idx').on(table.ownerUid),
    index('legal_consultations_phone_idx').on(table.phone),
  ]
);

export const siteStudioConfigs = pgTable('site_studio_configs', {
  ownerUid: text('owner_uid')
    .primaryKey()
    .references(() => users.uid, { onDelete: 'cascade' }),
  pixKeyType: text('pix_key_type').notNull().default('cpf'),
  pixKey: text('pix_key').notNull().default(''),
  pixBeneficiaryName: text('pix_beneficiary_name').notNull().default(''),
  pixCity: text('pix_city').notNull().default('SAO PAULO'),
  defaultPriceBrl: doublePrecision('default_price_brl').notNull().default(497),
  gatewayProvider: text('gateway_provider').notNull().default('pix_estatico_manual'),
  gatewayWebhookTokenEncrypted: text('gateway_webhook_token_encrypted').notNull().default(''),
  gatewayAccessTokenEncrypted: text('gateway_access_token_encrypted').notNull().default(''),
  defaultInstanceId: text('default_instance_id').notNull().default(''),
  defaultAgentId: text('default_agent_id').notNull().default(''),
  dailyProspectLimit: integer('daily_prospect_limit').notNull().default(30),
  autoDeliverOnPix: boolean('auto_deliver_on_pix').notNull().default(true),
  deliveryMessageTemplate: text('delivery_message_template')
    .notNull()
    .default(
      'Pagamento confirmado! O site da {empresa} já está no ar: {site_url} — Você também pode baixar o pacote HTML direto pelo link: {download_url}. Se quiser conectar seu domínio próprio (.com.br), é só me avisar por aqui.'
    ),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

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

export const siteProjects = pgTable(
  'site_projects',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    leadId: text('lead_id').notNull().default(''),
    slug: text('slug').notNull().unique(),
    businessName: text('business_name').notNull(),
    contactName: text('contact_name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    niche: text('niche').notNull().default('Negócios Locais'),
    city: text('city').notNull().default(''),
    address: text('address').notNull().default(''),
    currentWebsite: text('current_website').notNull().default(''),
    sourceUrl: text('source_url').notNull().default(''),
    templateKey: text('template_key').notNull().default('negocio_local'),
    brandColor: text('brand_color').notNull().default('#16A36A'),
    priceBrl: doublePrecision('price_brl').notNull().default(497),
    sitePayload: jsonb('site_payload').$type<SiteProjectPayload>().notNull(),
    status: text('status').notNull().default('rascunho'),
    campaignId: text('campaign_id').notNull().default(''),
    instanceId: text('instance_id').notNull().default(''),
    aiAgentId: text('ai_agent_id').notNull().default(''),
    previewViews: integer('preview_views').notNull().default(0),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('site_projects_owner_uid_idx').on(table.ownerUid),
    index('site_projects_lead_id_idx').on(table.leadId),
    index('site_projects_status_idx').on(table.status),
  ]
);

export const sitePixCharges = pgTable(
  'site_pix_charges',
  {
    id: text('id').primaryKey(),
    ownerUid: text('owner_uid')
      .notNull()
      .references(() => users.uid, { onDelete: 'cascade' }),
    projectId: text('project_id')
      .notNull()
      .references(() => siteProjects.id, { onDelete: 'cascade' }),
    leadId: text('lead_id').notNull().default(''),
    txid: text('txid').notNull().unique(),
    provider: text('provider').notNull().default('pix_estatico_manual'),
    externalChargeId: text('external_charge_id').notNull().default(''),
    amountBrl: doublePrecision('amount_brl').notNull().default(497),
    pixPayload: text('pix_payload').notNull().default(''),
    status: text('status').notNull().default('pending'),
    payerName: text('payer_name').notNull().default(''),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    webhookPayload: jsonb('webhook_payload').$type<Record<string, unknown>>().notNull().default({}),
    deliveredViaWhatsapp: boolean('delivered_via_whatsapp').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('site_pix_charges_owner_uid_idx').on(table.ownerUid),
    index('site_pix_charges_project_id_idx').on(table.projectId),
    index('site_pix_charges_status_idx').on(table.status),
  ]
);

export const usersRelations = relations(users, ({ many }) => ({
  instances: many(whatsappInstances),
  leads: many(leads),
  campaigns: many(campaigns),
  campaignQueueItems: many(campaignQueueItems),
  messages: many(messageLogs),
  messageTemplates: many(messageTemplates),
  aiAgents: many(aiAgents),
  aiLeadSessions: many(aiLeadSessions),
  aiAgentErrorLogs: many(aiAgentErrorLogs),
  agentNotices: many(agentNotices),
  leadAiConfigs: many(leadAiConfigs),
  leadDecisionLogs: many(leadDecisionLogs),
  automations: many(automations),
  automationLogs: many(automationLogs),
  optOutEntries: many(optOutRegistry),
  securityIncidents: many(securityIncidents),
  securityAuditLogs: many(securityAuditLogs),
  legalClients: many(legalClients),
  legalConsultations: many(legalConsultations),
  siteProjects: many(siteProjects),
  sitePixCharges: many(sitePixCharges),
}));

