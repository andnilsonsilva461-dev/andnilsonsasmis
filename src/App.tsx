import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Menu, AlertCircle, X, BellRing, UserCheck, QrCode } from 'lucide-react';
import {
  auth,
  signInWithGooglePopup,
  signOutAccount,
} from './lib/firebase';
import { apiFetch, ApiError } from './lib/apiClient';
import type { SaaSPlanId } from './lib/plans';
import {
  normalizePhoneBR,
  pickMessageFromPool,
  renderProspectingMessage,
  resolveEffectivePool,
} from './lib/spintax';
import type { ParsedCsvLead } from './lib/csvLeadParser';
import {
  canExecuteRuleForLead,
  findUnansweredFollowups,
  isWithinBusinessHours,
  matchesReplyCondition,
} from './lib/automationEngine';
import type {
  AccessRequest,
  AgentNotice,
  AIAgent,
  AIAgentErrorLog,
  AILeadSession,
  AISessionControlAction,
  AutomationLog,
  AutomationRule,
  Campaign,
  CampaignIntervalMode,
  CampaignIntervalPreset,
  CampaignMode,
  CampaignQueueItem,
  DrawStrategy,
  EngineType,
  InboundMessageEvent,
  Lead,
  LeadAIConfig,
  LeadDecisionLog,
  LeadStage,
  MessageLog,
  MessageTemplate,
  SaaSUsage,
  TemplateSelectionMode,
  UserProfile,
  WhatsAppInstance,
  WorkspaceTab,
} from './types';
import { LandingPage } from './components/LandingPage';
import { AccessGateScreen } from './components/AccessGateScreen';
import { Sidebar } from './components/Sidebar';
import { OverviewTab } from './components/OverviewTab';
import { ConnectionsTab, type LiveSessionVisual } from './components/ConnectionsTab';
import { LeadsTab } from './components/LeadsTab';
import { TemplatesTab, type TemplatesSubTab } from './components/TemplatesTab';
import { CampaignsTab } from './components/CampaignsTab';
import { AutomationsTab, type AutomationRuleInput } from './components/AutomationsTab';
import { AIAgentsTab } from './components/AIAgentsTab';
import { SimulatorTab } from './components/SimulatorTab';
import { InboxTab } from './components/InboxTab';
import { BillingTab } from './components/BillingTab';
import { AdminApprovalsTab } from './components/AdminApprovalsTab';
import { LeadConfigDrawer } from './components/LeadConfigDrawer';

const TAB_TITLES: Record<WorkspaceTab, string> = {
  overview: 'Visão Geral',
  connections: '1. Conectar WhatsApp',
  leads: '2. Base de Leads',
  templates: 'Modelos de Envio',
  campaigns: '3. Campanhas & Disparos',
  automations: '4. Automações & Follow-up',
  ai_agents: 'Agentes IA & Funil Autônomo',
  simulator: '5. Teste de Conversa & Agente IA',
  inbox: 'Conversas (Inbox)',
  billing: 'Plano & Limites',
  admin: 'Painel Admin',
  security: 'Central de Segurança',
};

interface BootstrapResponse {
  profile: UserProfile;
  accessRequest: AccessRequest | null;
  ownerEmail: string;
  pendingRegistrationsCount: number;
  usage: SaaSUsage;
  instances: WhatsAppInstance[];
  leads: Lead[];
  campaigns: Campaign[];
  messages: MessageLog[];
  automations: AutomationRule[];
  automationLogs: AutomationLog[];
  messageTemplates?: MessageTemplate[];
  aiAgents?: AIAgent[];
  aiLeadSessions?: AILeadSession[];
  aiAgentErrors?: AIAgentErrorLog[];
  agentNotices?: AgentNotice[];
  leadAiConfigs?: LeadAIConfig[];
  leadDecisionLogs?: LeadDecisionLog[];
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    return window.localStorage.getItem('outvance_theme') === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('outvance_theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accessRequest, setAccessRequest] = useState<AccessRequest | null>(null);
  const [ownerEmail, setOwnerEmail] = useState('andnilsoncorporativopg@gmail.com');
  const [pendingRegistrationsCount, setPendingRegistrationsCount] = useState(0);
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [messages, setMessages] = useState<MessageLog[]>([]);
  const [automations, setAutomations] = useState<AutomationRule[]>([]);
  const [automationLogs, setAutomationLogs] = useState<AutomationLog[]>([]);
  const [messageTemplates, setMessageTemplates] = useState<MessageTemplate[]>([]);
  const [selectedTemplateForCampaign, setSelectedTemplateForCampaign] = useState<string | undefined>(
    undefined
  );
  const [templatesInitialSubTab, setTemplatesInitialSubTab] = useState<
    TemplatesSubTab | undefined
  >(undefined);
  const [aiAgents, setAiAgents] = useState<AIAgent[]>([]);
  const [aiLeadSessions, setAiLeadSessions] = useState<AILeadSession[]>([]);
  const [aiAgentErrors, setAiAgentErrors] = useState<AIAgentErrorLog[]>([]);
  const [agentNotices, setAgentNotices] = useState<AgentNotice[]>([]);
  const [leadAiConfigs, setLeadAiConfigs] = useState<LeadAIConfig[]>([]);
  const [leadDecisionLogs, setLeadDecisionLogs] = useState<LeadDecisionLog[]>([]);
  const [configDrawerLead, setConfigDrawerLead] = useState<{
    leadId: string;
    phone: string;
    leadName: string;
    companyName?: string;
    initialTab?: 'budget' | 'history';
  } | null>(null);
  const [selectedInboxPhone, setSelectedInboxPhone] = useState<string | null>(null);
  const [selectedAiSessionId, setSelectedAiSessionId] = useState<string | null>(null);
  const [autoEngineEnabled, setAutoEngineEnabled] = useState(true);
  const [dataLoading, setDataLoading] = useState(true);
  const [workspaceBanner, setWorkspaceBanner] = useState<{
    message: string;
    showUpgrade?: boolean;
    authExpired?: boolean;
  } | null>(null);

  const [liveSessions, setLiveSessions] = useState<Record<string, LiveSessionVisual>>({});
  const processedInboundIds = useRef<Set<string>>(new Set());
  const inFlightAutomations = useRef<Set<string>>(new Set());

  const automationsRef = useRef<AutomationRule[]>([]);
  const automationLogsRef = useRef<AutomationLog[]>([]);
  const instancesRef = useRef<WhatsAppInstance[]>([]);
  const liveSessionsRef = useRef<Record<string, LiveSessionVisual>>({});
  const leadsRef = useRef<Lead[]>([]);
  const campaignsRef = useRef<Campaign[]>([]);
  const messagesRef = useRef<MessageLog[]>([]);
  const aiLeadSessionsRef = useRef<AILeadSession[]>([]);

  useEffect(() => {
    automationsRef.current = automations;
    automationLogsRef.current = automationLogs;
    instancesRef.current = instances;
    liveSessionsRef.current = liveSessions;
    leadsRef.current = leads;
    campaignsRef.current = campaigns;
    messagesRef.current = messages;
    aiLeadSessionsRef.current = aiLeadSessions;
  }, [
    automations,
    automationLogs,
    instances,
    liveSessions,
    leads,
    campaigns,
    messages,
    aiLeadSessions,
  ]);

  const reportErrorBanner = useCallback((err: unknown) => {
    if (err instanceof ApiError) {
      setWorkspaceBanner({
        message: err.message,
        showUpgrade: err.quotaExceeded,
        authExpired: err.authExpired,
      });
    } else if (err instanceof Error) {
      setWorkspaceBanner({ message: err.message });
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    setDataLoading(true);
    try {
      const data = await apiFetch<BootstrapResponse>('/api/saas/bootstrap');
      setProfile(data.profile);
      setAccessRequest(data.accessRequest || null);
      if (data.ownerEmail) setOwnerEmail(data.ownerEmail);
      setPendingRegistrationsCount(data.pendingRegistrationsCount || 0);
      setInstances(data.instances || []);
      setLeads(data.leads || []);
      setCampaigns(data.campaigns || []);
      setMessages(data.messages || []);
      setAutomations(data.automations || []);
      setAutomationLogs(data.automationLogs || []);
      setMessageTemplates(data.messageTemplates || []);
      setAiAgents(data.aiAgents || []);
      setAiLeadSessions(data.aiLeadSessions || []);
      setAiAgentErrors(data.aiAgentErrors || []);
      setAgentNotices(data.agentNotices || []);
      setLeadAiConfigs(data.leadAiConfigs || []);
      setLeadDecisionLogs(data.leadDecisionLogs || []);
      setWorkspaceBanner(null);
    } catch (err) {
      reportErrorBanner(err);
    } finally {
      setDataLoading(false);
    }
  }, [reportErrorBanner]);

  const refreshAiWorkspace = useCallback(async () => {
    if (!user) return;
    try {
      const data = await apiFetch<{
        leads: Lead[];
        campaigns: Campaign[];
        messages: MessageLog[];
        aiAgents: AIAgent[];
        aiLeadSessions: AILeadSession[];
        aiAgentErrors: AIAgentErrorLog[];
        agentNotices?: AgentNotice[];
        leadAiConfigs?: LeadAIConfig[];
        leadDecisionLogs?: LeadDecisionLog[];
      }>('/api/saas/ai/workspace');
      if (data.leads) setLeads(data.leads);
      if (data.campaigns) setCampaigns(data.campaigns);
      if (data.messages) setMessages(data.messages);
      if (data.aiAgents) setAiAgents(data.aiAgents);
      if (data.aiLeadSessions) setAiLeadSessions(data.aiLeadSessions);
      if (data.aiAgentErrors) setAiAgentErrors(data.aiAgentErrors);
      if (data.agentNotices) setAgentNotices(data.agentNotices);
      if (data.leadAiConfigs) setLeadAiConfigs(data.leadAiConfigs);
      if (data.leadDecisionLogs) setLeadDecisionLogs(data.leadDecisionLogs);
    } catch {
      // ignore transient background refresh error
    }
  }, [user]);

  const handleRefreshTemplates = useCallback(async () => {
    if (!user) return;
    const res = await apiFetch<{ ok: boolean; templates: MessageTemplate[] }>(
      '/api/saas/templates'
    );
    if (res.templates) {
      setMessageTemplates(res.templates);
    }
  }, [user]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        await loadWorkspace();
      } else {
        setProfile(null);
        setAccessRequest(null);
        setPendingRegistrationsCount(0);
        setInstances([]);
        setLeads([]);
        setCampaigns([]);
        setMessages([]);
        setAutomations([]);
        setAutomationLogs([]);
        setMessageTemplates([]);
        setAiAgents([]);
        setAiLeadSessions([]);
        setAiAgentErrors([]);
        setAgentNotices([]);
        setLeadAiConfigs([]);
        setLeadDecisionLogs([]);
        setDataLoading(false);
      }
    });
    return () => unsub();
  }, [loadWorkspace]);

  // Proactive keep-alive: refresh Firebase ID token every 35 minutes so long campaigns never hit the 1h expiry
  useEffect(() => {
    if (!user) return;
    const timer = setInterval(() => {
      user.getIdToken(true).catch(() => {});
    }, 35 * 60 * 1000);
    return () => clearInterval(timer);
  }, [user]);

  const executeSingleAutomationRule = useCallback(
    async (params: {
      rule: AutomationRule;
      instance: WhatsAppInstance | undefined;
      leadId: string;
      leadName: string;
      phone: string;
      company: string;
      role: string;
      matchedContext: string;
    }): Promise<{ ok: boolean; status: AutomationLog['status']; renderedBody: string; error?: string }> => {
      if (!user) {
        return { ok: false, status: 'failed', renderedBody: '', error: 'Não autenticado' };
      }
      const { rule, instance, leadId, leadName, phone, company, role, matchedContext } = params;
      const cleanPhone = normalizePhoneBR(phone);
      const pool = resolveEffectivePool(rule.messagePool, rule.messageTemplate);
      const picked = pickMessageFromPool(
        pool,
        rule.drawStrategy || 'shuffle_no_repeat',
        -1,
        rule.triggeredCount || 0
      );
      const renderedBody = renderProspectingMessage(picked.template, {
        name: leadName,
        company,
        role,
      });
      const contextWithDraw =
        pool.length > 1
          ? `${matchedContext} · Sorteio #${picked.index + 1}/${pool.length}`
          : matchedContext;

      const isInstReady = (i: WhatsAppInstance) =>
        (liveSessionsRef.current[i.id]?.status || i.status) === 'connected' ||
        (i.engine !== 'baileys_native' && Boolean(i.gatewayUrl));

      const resolvedInstance =
        instance ||
        instancesRef.current.find(isInstReady) ||
        instancesRef.current[0];

      if (!resolvedInstance) {
        return {
          ok: false,
          status: 'failed',
          renderedBody,
          error: 'Nenhuma instância de WhatsApp configurada.',
        };
      }

      if (rule.mode === 'real' && !isInstReady(resolvedInstance)) {
        return {
          ok: false,
          status: 'failed',
          renderedBody,
          error: `WhatsApp "${resolvedInstance.name}" desconectado. Conecte o QR Code antes de disparar.`,
        };
      }

      let logStatus: AutomationLog['status'] = 'failed';
      let errorMsg = '';
      let remoteId = '';

      if (rule.mode === 'simulacao') {
        logStatus = 'simulated';
        remoteId = `sim_${Date.now()}`;
      } else {
        try {
          const json = await apiFetch<{ ok: boolean; error?: string; messageId?: string }>('/api/whatsapp/send', {
            method: 'POST',
            body: JSON.stringify({
              instanceId: resolvedInstance.id,
              engine: resolvedInstance.engine,
              phone: cleanPhone,
              message: renderedBody,
              gatewayUrl: resolvedInstance.gatewayUrl,
              gatewayApiKey: resolvedInstance.gatewayApiKey,
              gatewayInstanceName: resolvedInstance.gatewayInstanceName,
              simulateTyping: true,
            }),
          });
          if (json.ok) {
            logStatus = 'sent';
            remoteId = json.messageId || '';
          } else {
            logStatus = 'failed';
            errorMsg = json.error || 'Erro ao enviar via API.';
          }
        } catch (err) {
          logStatus = 'failed';
          errorMsg = err instanceof Error ? err.message : 'Erro ao enviar via API.';
        }
      }

      try {
        const msgRes = await apiFetch<{
          message: MessageLog;
          updatedInstance?: WhatsAppInstance | null;
        }>('/api/saas/messages', {
          method: 'POST',
          body: JSON.stringify({
            instanceId: resolvedInstance.id,
            leadId: leadId || 'direct_auto',
            campaignId: rule.id,
            leadName: (leadName || cleanPhone).slice(0, 120),
            phone: cleanPhone.slice(0, 32),
            direction: 'outbound',
            body: renderedBody.slice(0, 2500),
            status: logStatus === 'failed' ? 'failed' : 'sent',
            errorMessage: errorMsg.slice(0, 300),
            externalId: remoteId,
            incrementSentCounter: logStatus === 'sent',
          }),
        });
        if (msgRes.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === msgRes.message.id) ? prev : [msgRes.message, ...prev]
          );
        }
        if (msgRes.updatedInstance) {
          setInstances((prev) =>
            prev.map((i) => (i.id === msgRes.updatedInstance!.id ? msgRes.updatedInstance! : i))
          );
        }
      } catch (err) {
        console.error('Erro ao gravar mensagem da automação:', err);
      }

      if (logStatus !== 'failed' && rule.nextStage !== 'keep') {
        const matchedLead = leadsRef.current.find(
          (l) => l.id === leadId || normalizePhoneBR(l.phone) === cleanPhone
        );
        if (matchedLead) {
          try {
            const leadRes = await apiFetch<{ lead: Lead }>(
              `/api/saas/leads/${encodeURIComponent(matchedLead.id)}/stage`,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  stage: rule.nextStage,
                  lastContactIso: new Date().toISOString().slice(0, 40),
                }),
              }
            );
            if (leadRes.lead) {
              setLeads((prev) => prev.map((l) => (l.id === leadRes.lead.id ? leadRes.lead : l)));
            }
          } catch (err) {
            console.error('Erro ao atualizar estágio do lead na automação:', err);
          }
        }
      }

      try {
        const logRes = await apiFetch<{ log: AutomationLog; rule?: AutomationRule | null }>(
          '/api/saas/automation-logs',
          {
            method: 'POST',
            body: JSON.stringify({
              automationId: rule.id,
              automationName: rule.name,
              triggerType: rule.triggerType,
              leadId: leadId || 'direct_auto',
              leadName: (leadName || cleanPhone).slice(0, 120),
              phone: cleanPhone.slice(0, 32),
              instanceId: resolvedInstance.id,
              matchedContext: contextWithDraw,
              sentBody: renderedBody,
              status: logStatus,
              errorMessage: errorMsg,
            }),
          }
        );
        if (logRes.log) {
          setAutomationLogs((prev) => [logRes.log, ...prev]);
        }
        if (logRes.rule) {
          setAutomations((prev) => prev.map((r) => (r.id === logRes.rule!.id ? logRes.rule! : r)));
        }
      } catch (err) {
        console.error('Erro ao registrar log de automação:', err);
      }

      return {
        ok: logStatus !== 'failed',
        status: logStatus,
        renderedBody,
        error: errorMsg || undefined,
      };
    },
    [user]
  );

  const runReplyAutomations = useCallback(
    async (params: {
      instanceId: string;
      phone: string;
      leadId: string;
      leadName: string;
      body: string;
      skipHumanDelay?: boolean;
    }): Promise<{ matchedRules: string[]; executedCount: number; details: string[] }> => {
      const cleanPhone = normalizePhoneBR(params.phone);
      const matchedLead = leadsRef.current.find(
        (l) => l.id === params.leadId || normalizePhoneBR(l.phone) === cleanPhone
      );
      const activeReplyRules = automationsRef.current.filter(
        (r) => r.enabled && r.triggerType === 'on_reply'
      );

      const matchedRules: string[] = [];
      const details: string[] = [];
      let executedCount = 0;

      for (const rule of activeReplyRules) {
        if (rule.instanceId !== 'all' && rule.instanceId !== params.instanceId) {
          continue;
        }
        if (
          matchedLead &&
          rule.targetStage !== 'todos' &&
          matchedLead.stage !== rule.targetStage
        ) {
          continue;
        }
        if (!isWithinBusinessHours(rule)) {
          details.push(`[Fora do horário] ${rule.name}`);
          continue;
        }

        const match = matchesReplyCondition(rule.matchMode, rule.keywords, params.body);
        if (!match.matched) continue;

        const elig = canExecuteRuleForLead(rule, cleanPhone, automationLogsRef.current);
        if (!elig.allowed) {
          details.push(`[Bloqueado] ${rule.name}: ${elig.reason}`);
          continue;
        }

        const lockKey = `${rule.id}:${cleanPhone}`;
        if (inFlightAutomations.current.has(lockKey)) continue;
        inFlightAutomations.current.add(lockKey);

        matchedRules.push(rule.name);
        try {
          if (!params.skipHumanDelay && rule.delayBeforeSendSec > 0) {
            await new Promise((r) => setTimeout(r, rule.delayBeforeSendSec * 1000));
          }
          const inst = instancesRef.current.find(
            (i) => i.id === (rule.instanceId === 'all' ? params.instanceId : rule.instanceId)
          );
          const result = await executeSingleAutomationRule({
            rule,
            instance: inst,
            leadId: matchedLead?.id || params.leadId || 'direct_inbound',
            leadName: matchedLead?.name || params.leadName || cleanPhone,
            phone: cleanPhone,
            company: matchedLead?.company || '',
            role: matchedLead?.role || '',
            matchedContext: `${match.reason} · Texto: "${params.body.slice(0, 80)}"`,
          });
          if (result.ok) executedCount += 1;
          details.push(
            `[${result.status.toUpperCase()}] ${rule.name}: "${result.renderedBody}"${
              result.error ? ` (${result.error})` : ''
            }`
          );
        } finally {
          inFlightAutomations.current.delete(lockKey);
        }
      }

      return { matchedRules, executedCount, details };
    },
    [executeSingleAutomationRule]
  );

  const runSilenceFollowupScan = useCallback(async (): Promise<{
    scanned: number;
    executed: number;
    message: string;
  }> => {
    if (!user) return { scanned: 0, executed: 0, message: 'Sessão não autenticada.' };

    const hasConnectedReal = instancesRef.current.some(
      (i) =>
        (liveSessionsRef.current[i.id]?.status || i.status) === 'connected' ||
        (i.engine !== 'baileys_native' && Boolean(i.gatewayUrl))
    );

    const rawPending = findUnansweredFollowups({
      rules: automationsRef.current,
      leads: leadsRef.current,
      messages: messagesRef.current,
      logs: automationLogsRef.current,
    });

    const aiManagedPhones = new Set(
      aiLeadSessionsRef.current.map((s) => normalizePhoneBR(s.phone))
    );

    const pending = rawPending.filter((item) => {
      if (item.rule.mode === 'real' && !hasConnectedReal) return false;
      const cleanPhone = normalizePhoneBR(item.phone);
      if (aiManagedPhones.has(cleanPhone)) return false;
      const lastCampMsg = messagesRef.current.find(
        (m) =>
          normalizePhoneBR(m.phone) === cleanPhone &&
          m.direction === 'outbound' &&
          Boolean(m.campaignId)
      );
      if (lastCampMsg?.campaignId) {
        const camp = campaignsRef.current.find((c) => c.id === lastCampMsg.campaignId);
        if (camp?.aiAgentEnabled && camp.aiAgentId) return false;
      }
      return true;
    });

    if (pending.length === 0) {
      if (rawPending.some((p) => p.rule.mode === 'real') && !hasConnectedReal) {
        return {
          scanned: 0,
          executed: 0,
          message: 'Nenhum WhatsApp conectado no momento para enviar follow-ups reais.',
        };
      }
      return {
        scanned: automationsRef.current.filter((r) => r.enabled && r.triggerType === 'no_reply_timeout').length,
        executed: 0,
        message: 'Nenhum lead elegível para follow-up por tempo sem resposta neste momento.',
      };
    }

    let executed = 0;
    for (const item of pending) {
      const lockKey = `${item.rule.id}:${item.phone}`;
      if (inFlightAutomations.current.has(lockKey)) continue;
      inFlightAutomations.current.add(lockKey);
      try {
        const inst = instancesRef.current.find((i) => i.id === item.instanceId);
        const res = await executeSingleAutomationRule({
          rule: item.rule,
          instance: inst,
          leadId: item.leadId,
          leadName: item.leadName,
          phone: item.phone,
          company: item.company,
          role: item.role,
          matchedContext: `Sem resposta há ${item.silentMinutes} min`,
        });
        if (res.ok) executed += 1;
      } finally {
        inFlightAutomations.current.delete(lockKey);
      }
    }

    return {
      scanned: pending.length,
      executed,
      message: `Varredura concluída: ${pending.length} pendência(s) encontrada(s), ${executed} follow-up(s) executado(s).`,
    };
  }, [user, executeSingleAutomationRule]);

  const persistInboundEvents = useCallback(
    async (instanceId: string, inboundEvents: InboundMessageEvent[]) => {
      if (!user || inboundEvents.length === 0) return;

      const freshEvents = inboundEvents.filter((evt) => {
        if (processedInboundIds.current.has(evt.id)) return false;
        processedInboundIds.current.add(evt.id);
        return true;
      });
      if (freshEvents.length === 0) return;

      const serverPersistedBatch = freshEvents.filter((e) => e.persistedOnServer);
      const clientOnlyBatch = freshEvents.filter((e) => !e.persistedOnServer);

      const isPhoneManagedByAi = (cleanPhone: string): boolean => {
        if (aiLeadSessionsRef.current.some((s) => normalizePhoneBR(s.phone) === cleanPhone)) {
          return true;
        }
        const lastOut = messagesRef.current.find(
          (m) =>
            normalizePhoneBR(m.phone) === cleanPhone &&
            m.direction === 'outbound' &&
            Boolean(m.campaignId)
        );
        if (!lastOut?.campaignId) return false;
        const camp = campaignsRef.current.find((c) => c.id === lastOut.campaignId);
        return Boolean(camp?.aiAgentEnabled && camp.aiAgentId);
      };

      if (serverPersistedBatch.length > 0) {
        await refreshAiWorkspace();
        setTimeout(() => {
          refreshAiWorkspace().catch(() => {});
        }, 2500);

        if (autoEngineEnabled) {
          for (const evt of serverPersistedBatch) {
            if (evt.fromMe || evt.direction === 'outbound' || evt.isHistorySync || !evt.phone) {
              continue;
            }
            const cleanPhone = normalizePhoneBR(evt.phone);
            if (isPhoneManagedByAi(cleanPhone)) continue;
            const matchedLead = leadsRef.current.find(
              (l) => normalizePhoneBR(l.phone) === cleanPhone
            );
            runReplyAutomations({
              instanceId,
              phone: cleanPhone,
              leadId: matchedLead?.id || 'direct_inbound',
              leadName: matchedLead?.name || evt.senderName || cleanPhone,
              body: evt.body,
            }).catch((err) => console.error('Erro na automação por resposta:', err));
          }
        }
      }

      for (const evt of clientOnlyBatch) {
        if (evt.fromMe || evt.direction === 'outbound' || evt.isHistorySync || !evt.phone) {
          continue;
        }
        const cleanPhone = normalizePhoneBR(evt.phone);
        const matchedLead = leadsRef.current.find((l) => normalizePhoneBR(l.phone) === cleanPhone);

        try {
          const msgRes = await apiFetch<{ message: MessageLog }>('/api/saas/messages', {
            method: 'POST',
            body: JSON.stringify({
              instanceId,
              leadId: matchedLead?.id || 'direct_inbound',
              campaignId: '',
              leadName: (matchedLead?.name || evt.senderName || cleanPhone).slice(0, 120),
              phone: cleanPhone.slice(0, 32),
              direction: 'inbound',
              body: evt.body.slice(0, 2500),
              status: 'received',
              errorMessage: '',
            }),
          });
          if (msgRes.message) {
            setMessages((prev) => [msgRes.message, ...prev]);
          }

          if (matchedLead && matchedLead.stage !== 'qualificado') {
            const leadRes = await apiFetch<{ lead: Lead }>(
              `/api/saas/leads/${encodeURIComponent(matchedLead.id)}/stage`,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  stage: 'respondeu',
                  lastContactIso: new Date().toISOString().slice(0, 40),
                }),
              }
            );
            if (leadRes.lead) {
              setLeads((prev) => prev.map((l) => (l.id === leadRes.lead.id ? leadRes.lead : l)));
            }
          }

          if (autoEngineEnabled && !isPhoneManagedByAi(cleanPhone)) {
            runReplyAutomations({
              instanceId,
              phone: cleanPhone,
              leadId: matchedLead?.id || 'direct_inbound',
              leadName: matchedLead?.name || evt.senderName || cleanPhone,
              body: evt.body,
            }).catch((err) => console.error('Erro na automação por resposta:', err));
          }
        } catch (err) {
          console.error('Erro ao registrar mensagem recebida:', err);
        }
      }
    },
    [user, autoEngineEnabled, runReplyAutomations, refreshAiWorkspace]
  );

  const syncInstanceStatus = useCallback(
    async (inst: WhatsAppInstance) => {
      if (!user) return;
      try {
        if (inst.engine === 'baileys_native') {
          const data = await apiFetch<{
            ok: boolean;
            status: WhatsAppInstance['status'];
            qrDataUrl: string | null;
            pairingCode: string | null;
            phoneNumber: string;
            pushName: string;
            lastError: string;
            inboundMessages?: InboundMessageEvent[];
          }>(`/api/whatsapp/baileys/status/${encodeURIComponent(inst.id)}`);

          setLiveSessions((prev) => ({
            ...prev,
            [inst.id]: {
              status: data.status,
              qrDataUrl: data.qrDataUrl,
              pairingCode: data.pairingCode,
              phoneNumber: data.phoneNumber || inst.phoneNumber,
              pushName: data.pushName || inst.pushName,
              lastError: data.lastError || '',
            },
          }));

          if (data.inboundMessages && data.inboundMessages.length > 0) {
            await persistInboundEvents(inst.id, data.inboundMessages);
          }

          const nextPhone = (data.phoneNumber || inst.phoneNumber || '').slice(0, 40);
          const nextPush = (data.pushName || inst.pushName || '').slice(0, 120);
          const nextErr = (data.lastError || '').slice(0, 400);

          if (
            data.status !== inst.status ||
            nextPhone !== inst.phoneNumber ||
            nextPush !== inst.pushName ||
            nextErr !== inst.lastError
          ) {
            const patchRes = await apiFetch<{ instance: WhatsAppInstance }>(
              `/api/saas/instances/${encodeURIComponent(inst.id)}`,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  status: data.status,
                  phoneNumber: nextPhone,
                  pushName: nextPush,
                  lastError: nextErr,
                }),
              }
            );
            if (patchRes.instance) {
              setInstances((prev) =>
                prev.map((i) => (i.id === patchRes.instance.id ? patchRes.instance : i))
              );
            }
          }
        } else if (inst.gatewayUrl && inst.gatewayInstanceName) {
          const data = await apiFetch<{
            ok: boolean;
            status?: WhatsAppInstance['status'];
            inboundMessages?: InboundMessageEvent[];
            error?: string;
          }>('/api/whatsapp/gateway/status', {
            method: 'POST',
            body: JSON.stringify({
              instanceId: inst.id,
              engine: inst.engine,
              gatewayUrl: inst.gatewayUrl,
              gatewayApiKey: inst.gatewayApiKey,
              gatewayInstanceName: inst.gatewayInstanceName,
            }),
          });
          if (data.inboundMessages && data.inboundMessages.length > 0) {
            await persistInboundEvents(inst.id, data.inboundMessages);
          }
          if (data.status && data.status !== inst.status) {
            setLiveSessions((prev) => ({
              ...prev,
              [inst.id]: {
                status: data.status!,
                qrDataUrl: data.status === 'connected' ? null : prev[inst.id]?.qrDataUrl || null,
                pairingCode: null,
                phoneNumber: inst.phoneNumber,
                pushName: inst.pushName,
                lastError: '',
              },
            }));
            const patchRes = await apiFetch<{ instance: WhatsAppInstance }>(
              `/api/saas/instances/${encodeURIComponent(inst.id)}`,
              {
                method: 'PATCH',
                body: JSON.stringify({
                  status: data.status,
                  phoneNumber: inst.phoneNumber,
                  pushName: inst.pushName,
                  lastError: '',
                }),
              }
            );
            if (patchRes.instance) {
              setInstances((prev) =>
                prev.map((i) => (i.id === patchRes.instance.id ? patchRes.instance : i))
              );
            }
          }
        }
      } catch {
        // Silent transient polling error
      }
    },
    [user, persistInboundEvents]
  );

  // Background polling for active/connecting WhatsApp instances
  useEffect(() => {
    if (!user || instances.length === 0) return;

    const needsFastPoll =
      activeTab === 'inbox' ||
      instances.some((i) => {
        const s = liveSessions[i.id]?.status || i.status;
        return s === 'connecting' || s === 'qr_ready';
      });

    const intervalMs = needsFastPoll ? 2500 : 6000;
    const timer = setInterval(() => {
      for (const inst of instances) {
        const s = liveSessions[inst.id]?.status || inst.status;
        if (s === 'connecting' || s === 'qr_ready' || s === 'connected') {
          syncInstanceStatus(inst);
        }
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [user, activeTab, instances, liveSessions, syncInstanceStatus]);

  // Periodic background watcher for silence-timeout follow-up automations
  useEffect(() => {
    if (!user || !autoEngineEnabled) return;
    const hasTimeoutRules = automations.some(
      (r) => r.enabled && r.triggerType === 'no_reply_timeout'
    );
    if (!hasTimeoutRules) return;

    const timer = setInterval(() => {
      runSilenceFollowupScan().catch(() => {});
    }, 15000);

    return () => clearInterval(timer);
  }, [user, autoEngineEnabled, automations, runSilenceFollowupScan]);

  // Live refresh when viewing AI Agents, Inbox, Campaigns or while any controlled campaign is running
  useEffect(() => {
    if (!user) return;
    const hasRunningCampaign = campaigns.some((c) => c.status === 'em_execucao');
    if (
      !hasRunningCampaign &&
      activeTab !== 'ai_agents' &&
      activeTab !== 'inbox' &&
      activeTab !== 'campaigns' &&
      activeTab !== 'templates'
    ) {
      return;
    }
    if (activeTab === 'inbox') {
      refreshAiWorkspace().catch(() => {});
    }
    const intervalMs = hasRunningCampaign || activeTab === 'inbox' ? 3500 : 8000;
    const timer = setInterval(() => {
      refreshAiWorkspace().catch(() => {});
    }, intervalMs);
    return () => clearInterval(timer);
  }, [user, activeTab, campaigns, refreshAiWorkspace]);

  async function handleSignIn() {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithGooglePopup();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir o login com Google.'
      );
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleRenewSession() {
    try {
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
        setWorkspaceBanner(null);
        return;
      }
    } catch {
      // Fallback to popup login below
    }
    try {
      await signInWithGooglePopup();
      setWorkspaceBanner(null);
    } catch (err) {
      reportErrorBanner(err);
    }
  }

  async function handleUpdateWorkspace(data: { displayName: string; companyName: string }) {
    const res = await apiFetch<{ profile: UserProfile }>('/api/saas/workspace', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    if (res.profile) setProfile(res.profile);
  }

  async function handleSelectPlan(plan: SaaSPlanId) {
    const res = await apiFetch<{ profile: UserProfile }>('/api/saas/plan', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    });
    if (res.profile) {
      setProfile(res.profile);
      setWorkspaceBanner(null);
    }
  }

  async function handleCreateInstance(data: {
    name: string;
    engine: EngineType;
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayInstanceName: string;
    dailyLimit: number;
  }): Promise<string> {
    try {
      const res = await apiFetch<{ instance: WhatsAppInstance }>('/api/saas/instances', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      setInstances((prev) => [res.instance, ...prev]);
      return res.instance.id;
    } catch (err) {
      reportErrorBanner(err);
      throw err;
    }
  }

  async function handleConnectInstance(inst: WhatsAppInstance, pairingPhone?: string) {
    if (!user) return;

    setLiveSessions((prev) => ({
      ...prev,
      [inst.id]: {
        status: 'connecting',
        qrDataUrl: null,
        pairingCode: null,
        phoneNumber: inst.phoneNumber,
        pushName: inst.pushName,
        lastError: '',
      },
    }));

    try {
      const patchRes = await apiFetch<{ instance: WhatsAppInstance }>(
        `/api/saas/instances/${encodeURIComponent(inst.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: 'connecting', lastError: '' }),
        }
      );
      if (patchRes.instance) {
        setInstances((prev) =>
          prev.map((i) => (i.id === patchRes.instance.id ? patchRes.instance : i))
        );
      }

      if (inst.engine === 'baileys_native') {
        const data = await apiFetch<{
          ok: boolean;
          status?: WhatsAppInstance['status'];
          qrDataUrl?: string | null;
          pairingCode?: string | null;
          phoneNumber?: string;
          pushName?: string;
        }>('/api/whatsapp/baileys/connect', {
          method: 'POST',
          body: JSON.stringify({ instanceId: inst.id, pairingPhone }),
        });

        setLiveSessions((prev) => ({
          ...prev,
          [inst.id]: {
            status: data.status || 'connecting',
            qrDataUrl: data.qrDataUrl || null,
            pairingCode: data.pairingCode || null,
            phoneNumber: data.phoneNumber || inst.phoneNumber,
            pushName: data.pushName || inst.pushName,
            lastError: '',
          },
        }));
      } else {
        const data = await apiFetch<{
          ok: boolean;
          status?: WhatsAppInstance['status'];
          qrDataUrl?: string | null;
          pairingCode?: string | null;
        }>('/api/whatsapp/gateway/connect', {
          method: 'POST',
          body: JSON.stringify({
            engine: inst.engine,
            gatewayUrl: inst.gatewayUrl,
            gatewayApiKey: inst.gatewayApiKey,
            gatewayInstanceName: inst.gatewayInstanceName,
            pairingPhone,
          }),
        });
        const nextStatus = data.status || 'qr_ready';
        setLiveSessions((prev) => ({
          ...prev,
          [inst.id]: {
            status: nextStatus,
            qrDataUrl: data.qrDataUrl || null,
            pairingCode: data.pairingCode || null,
            phoneNumber: inst.phoneNumber,
            pushName: inst.pushName,
            lastError: '',
          },
        }));
        const afterRes = await apiFetch<{ instance: WhatsAppInstance }>(
          `/api/saas/instances/${encodeURIComponent(inst.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: nextStatus, lastError: '' }),
          }
        );
        if (afterRes.instance) {
          setInstances((prev) =>
            prev.map((i) => (i.id === afterRes.instance.id ? afterRes.instance : i))
          );
        }
      }
    } catch (err) {
      const msg = (err instanceof Error ? err.message : 'Erro ao conectar instância.').slice(0, 400);
      setLiveSessions((prev) => ({
        ...prev,
        [inst.id]: {
          status: 'error',
          qrDataUrl: null,
          pairingCode: null,
          phoneNumber: inst.phoneNumber,
          pushName: inst.pushName,
          lastError: msg,
        },
      }));
      try {
        const errRes = await apiFetch<{ instance: WhatsAppInstance }>(
          `/api/saas/instances/${encodeURIComponent(inst.id)}`,
          {
            method: 'PATCH',
            body: JSON.stringify({ status: 'error', lastError: msg }),
          }
        );
        if (errRes.instance) {
          setInstances((prev) =>
            prev.map((i) => (i.id === errRes.instance.id ? errRes.instance : i))
          );
        }
      } catch {
        // ignore secondary error
      }
    }
  }

  async function handleDisconnectInstance(inst: WhatsAppInstance) {
    if (inst.engine === 'baileys_native') {
      await apiFetch('/api/whatsapp/baileys/disconnect', {
        method: 'POST',
        body: JSON.stringify({ instanceId: inst.id }),
      }).catch(() => {});
    }
    setLiveSessions((prev) => ({
      ...prev,
      [inst.id]: {
        status: 'disconnected',
        qrDataUrl: null,
        pairingCode: null,
        phoneNumber: '',
        pushName: '',
        lastError: '',
      },
    }));
    const res = await apiFetch<{ instance: WhatsAppInstance }>(
      `/api/saas/instances/${encodeURIComponent(inst.id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'disconnected',
          phoneNumber: '',
          pushName: '',
          lastError: '',
        }),
      }
    );
    if (res.instance) {
      setInstances((prev) => prev.map((i) => (i.id === res.instance.id ? res.instance : i)));
    }
  }

  async function handleDeleteInstance(inst: WhatsAppInstance) {
    await apiFetch(`/api/saas/instances/${encodeURIComponent(inst.id)}`, {
      method: 'DELETE',
    });
    setInstances((prev) => prev.filter((i) => i.id !== inst.id));
  }

  async function sendMessageThroughApi(params: {
    instance: WhatsAppInstance;
    phone: string;
    leadId: string;
    leadName: string;
    campaignId: string;
    text: string;
    mode?: CampaignMode;
    simulateTyping?: boolean;
  }): Promise<{ ok: boolean; error?: string; messageId?: string; authExpired?: boolean }> {
    if (!user) return { ok: false, error: 'Usuário não autenticado.', authExpired: true };
    const cleanPhone = normalizePhoneBR(params.phone);
    let sendOk = false;
    let sendErr = '';
    let remoteId = '';
    let authExpired = false;

    if (params.mode === 'simulacao') {
      sendOk = true;
      remoteId = `sim_${Date.now()}`;
    } else {
      try {
        const json = await apiFetch<{ ok: boolean; error?: string; messageId?: string }>(
          '/api/whatsapp/send',
          {
            method: 'POST',
            body: JSON.stringify({
              instanceId: params.instance.id,
              engine: params.instance.engine,
              phone: cleanPhone,
              message: params.text,
              campaignId: params.campaignId,
              gatewayUrl: params.instance.gatewayUrl,
              gatewayApiKey: params.instance.gatewayApiKey,
              gatewayInstanceName: params.instance.gatewayInstanceName,
              simulateTyping: params.simulateTyping,
            }),
          }
        );
        sendOk = Boolean(json.ok);
        sendErr = json.error || '';
        remoteId = json.messageId || '';
      } catch (err) {
        sendOk = false;
        sendErr = err instanceof Error ? err.message : 'Erro ao enviar.';
        authExpired = err instanceof ApiError && err.authExpired;
        reportErrorBanner(err);
      }
    }

    if (!authExpired) {
      try {
        const msgRes = await apiFetch<{
          message: MessageLog;
          updatedInstance?: WhatsAppInstance | null;
        }>('/api/saas/messages', {
          method: 'POST',
          body: JSON.stringify({
            instanceId: params.instance.id,
            leadId: params.leadId || 'direct_test',
            campaignId: params.campaignId,
            leadName: (params.leadName || cleanPhone).slice(0, 120),
            phone: cleanPhone.slice(0, 32),
            direction: 'outbound',
            body: params.text.slice(0, 2500),
            status: sendOk ? 'sent' : 'failed',
            errorMessage: sendErr.slice(0, 300),
            externalId: remoteId,
            incrementSentCounter: sendOk && params.mode !== 'simulacao',
          }),
        });
        if (msgRes.message) {
          setMessages((prev) =>
            prev.some((m) => m.id === msgRes.message.id) ? prev : [msgRes.message, ...prev]
          );
        }
        if (msgRes.updatedInstance) {
          setInstances((prev) =>
            prev.map((i) => (i.id === msgRes.updatedInstance!.id ? msgRes.updatedInstance! : i))
          );
        }
      } catch (err) {
        console.error('Erro ao salvar histórico da mensagem:', err);
      }
    }

    return { ok: sendOk, error: sendErr, messageId: remoteId, authExpired };
  }

  async function handleAddLead(data: {
    name: string;
    phone: string;
    company: string;
    role: string;
    notes: string;
    niche?: string;
    mapsUrl?: string;
  }) {
    try {
      const res = await apiFetch<{ lead: Lead }>('/api/saas/leads', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      if (res.lead) {
        setLeads((prev) => [res.lead, ...prev]);
      }
    } catch (err) {
      reportErrorBanner(err);
      throw err;
    }
  }

  async function handleBulkAddLeads(items: ParsedCsvLead[], niche?: string): Promise<number> {
    try {
      const res = await apiFetch<{
        insertedCount: number;
        truncatedByQuota?: boolean;
        leads: Lead[];
      }>('/api/saas/leads/bulk', {
        method: 'POST',
        body: JSON.stringify({ items, niche }),
      });
      if (res.leads && res.leads.length > 0) {
        setLeads((prev) => [...res.leads, ...prev]);
      }
      if (res.truncatedByQuota) {
        setWorkspaceBanner({
          message: `Importados ${res.insertedCount} lead(s) até o limite do seu plano atual. Faça upgrade para importar mais contatos.`,
          showUpgrade: true,
        });
      }
      return res.insertedCount;
    } catch (err) {
      reportErrorBanner(err);
      throw err;
    }
  }

  async function handleBulkDeleteLeads(options: {
    ids?: string[];
    niche?: string;
    all?: boolean;
  }): Promise<number> {
    try {
      const res = await apiFetch<{ ok: boolean; deletedCount: number }>(
        '/api/saas/leads/bulk-delete',
        {
          method: 'POST',
          body: JSON.stringify(options),
        }
      );
      if (options.all) {
        setLeads([]);
      } else if (options.ids && options.ids.length > 0) {
        const idSet = new Set(options.ids);
        setLeads((prev) => prev.filter((l) => !idSet.has(l.id)));
      } else if (options.niche) {
        const target = options.niche.trim();
        setLeads((prev) => prev.filter((l) => ((l.niche || '').trim() || 'Geral') !== target));
      }
      return res.deletedCount || 0;
    } catch (err) {
      reportErrorBanner(err);
      throw err;
    }
  }

  async function handleUpdateLeadStage(lead: Lead, stage: LeadStage) {
    const res = await apiFetch<{ lead: Lead }>(
      `/api/saas/leads/${encodeURIComponent(lead.id)}/stage`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          stage,
          lastContactIso: lead.lastContactIso || new Date().toISOString().slice(0, 40),
        }),
      }
    );
    if (res.lead) {
      setLeads((prev) => prev.map((l) => (l.id === res.lead.id ? res.lead : l)));
    }
  }

  async function handleDeleteLead(lead: Lead) {
    await apiFetch(`/api/saas/leads/${encodeURIComponent(lead.id)}`, {
      method: 'DELETE',
    });
    setLeads((prev) => prev.filter((l) => l.id !== lead.id));
  }

  async function handleCreateCampaign(data: {
    name: string;
    instanceId: string;
    targetStage: Campaign['targetStage'];
    targetNiche?: string;
    messageTemplate: string;
    drawStrategy: DrawStrategy;
    messagePool: string[];
    shuffleLeads: boolean;
    batchSize: number;
    batchPauseSec: number;
    simulateTyping?: boolean;
    intervalMode: CampaignIntervalMode;
    intervalPreset: CampaignIntervalPreset;
    minDelaySec: number;
    maxDelaySec: number;
    mode: CampaignMode;
    totalLeads: number;
    aiAgentEnabled?: boolean;
    aiAgentId?: string;
    templateSelectionMode?: TemplateSelectionMode;
    selectedTemplateIds?: string[];
    selectedTemplateCategory?: string;
  }) {
    const res = await apiFetch<{ campaign: Campaign }>('/api/saas/campaigns', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (res.campaign) {
      setCampaigns((prev) => [res.campaign, ...prev]);
    }
  }

  async function handleStartCampaign(campaignId: string) {
    const res = await apiFetch<{ campaign: Campaign }>(
      `/api/saas/campaigns/${encodeURIComponent(campaignId)}/start`,
      { method: 'POST' }
    );
    if (res.campaign) {
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
    }
  }

  async function handlePauseCampaign(campaignId: string) {
    const res = await apiFetch<{ campaign: Campaign }>(
      `/api/saas/campaigns/${encodeURIComponent(campaignId)}/pause`,
      { method: 'POST' }
    );
    if (res.campaign) {
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
    }
  }

  async function handleResumeCampaign(campaignId: string) {
    const res = await apiFetch<{ campaign: Campaign }>(
      `/api/saas/campaigns/${encodeURIComponent(campaignId)}/resume`,
      { method: 'POST' }
    );
    if (res.campaign) {
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
    }
  }

  async function handleCancelCampaign(campaignId: string) {
    const res = await apiFetch<{ campaign: Campaign }>(
      `/api/saas/campaigns/${encodeURIComponent(campaignId)}/cancel`,
      { method: 'POST' }
    );
    if (res.campaign) {
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
    }
  }

  async function handleUpdateCampaignIntervals(
    campaignId: string,
    patch: {
      intervalMode: CampaignIntervalMode;
      intervalPreset: CampaignIntervalPreset;
      minDelaySec: number;
      maxDelaySec: number;
      batchSize?: number;
      batchPauseSec?: number;
    }
  ) {
    const res = await apiFetch<{ campaign: Campaign }>(
      `/api/saas/campaigns/${encodeURIComponent(campaignId)}/intervals`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    if (res.campaign) {
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
    }
  }

  async function handleFetchCampaignQueue(campaignId: string): Promise<CampaignQueueItem[]> {
    const res = await apiFetch<{ campaign?: Campaign; items: CampaignQueueItem[] }>(
      `/api/saas/campaigns/${encodeURIComponent(campaignId)}/queue`
    );
    if (res.campaign) {
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign!.id ? res.campaign! : c)));
    }
    return res.items || [];
  }

  async function handleToggleCampaignAI(
    campaignId: string,
    aiAgentEnabled: boolean,
    aiAgentId: string
  ) {
    const res = await apiFetch<{ campaign: Campaign }>(
      `/api/saas/campaigns/${encodeURIComponent(campaignId)}/ai-agent`,
      {
        method: 'PATCH',
        body: JSON.stringify({ aiAgentEnabled, aiAgentId }),
      }
    );
    if (res.campaign) {
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
    }
  }

  async function handleDeleteCampaign(campaign: Campaign) {
    await apiFetch(`/api/saas/campaigns/${encodeURIComponent(campaign.id)}`, {
      method: 'DELETE',
    });
    setCampaigns((prev) => prev.filter((c) => c.id !== campaign.id));
  }

  async function handleCreateAgent(data: {
    name: string;
    companyName: string;
    specialty: string;
    pricingCatalog: string;
    systemGuidelines: string;
    enabled: boolean;
  }): Promise<AIAgent | null> {
    const res = await apiFetch<{ agent: AIAgent }>('/api/saas/ai/agents', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (res.agent) {
      setAiAgents((prev) => [...prev, res.agent]);
      return res.agent;
    }
    return null;
  }

  async function handleUpdateAgent(
    agentId: string,
    patch: {
      name?: string;
      companyName?: string;
      specialty?: string;
      pricingCatalog?: string;
      systemGuidelines?: string;
      enabled?: boolean;
    }
  ): Promise<AIAgent | null> {
    const res = await apiFetch<{ agent: AIAgent }>(
      `/api/saas/ai/agents/${encodeURIComponent(agentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    if (res.agent) {
      setAiAgents((prev) => prev.map((a) => (a.id === res.agent.id ? res.agent : a)));
      return res.agent;
    }
    return null;
  }

  async function handleSessionControl(sessionId: string, action: AISessionControlAction) {
    const res = await apiFetch<{ session: AILeadSession }>(
      `/api/saas/ai/sessions/${encodeURIComponent(sessionId)}/control`,
      {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      }
    );
    if (res.session) {
      setAiLeadSessions((prev) =>
        prev.map((s) => (s.id === res.session.id ? res.session : s))
      );
    }
  }

  async function handleHumanTakeoverByPhone(phone: string) {
    const res = await apiFetch<{ session: AILeadSession | null }>(
      '/api/saas/ai/sessions/by-phone/takeover',
      {
        method: 'POST',
        body: JSON.stringify({ phone }),
      }
    );
    if (res.session) {
      setAiLeadSessions((prev) =>
        prev.map((s) => (s.id === res.session!.id ? res.session! : s))
      );
    }
  }

  async function handleBulkSessionControl(action: 'pause_all' | 'resume_all') {
    await apiFetch('/api/saas/ai/sessions/bulk-control', {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    await refreshAiWorkspace();
  }

  async function handleActivateResponded(agentId?: string) {
    const res = await apiFetch<{
      ok: boolean;
      activatedCount: number;
      repliedCount: number;
      pendingErrorCount: number;
      message: string;
    }>('/api/saas/ai/sessions/activate-responded', {
      method: 'POST',
      body: JSON.stringify({ agentId, replyPendingNow: true }),
    });
    await refreshAiWorkspace();
    return res;
  }

  async function handleReplyNowSession(sessionId: string) {
    try {
      await apiFetch<{ ok: boolean; replyText?: string }>(
        `/api/saas/ai/sessions/${encodeURIComponent(sessionId)}/reply-now`,
        {
          method: 'POST',
        }
      );
      await refreshAiWorkspace();
      return { ok: true };
    } catch (err) {
      await refreshAiWorkspace();
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Não foi possível enviar resposta agora.',
      };
    }
  }

  async function handleAgentEnterConversation(params: {
    phone: string;
    agentId: string;
    instanceId?: string;
    leadId?: string;
    leadName?: string;
    replyNow?: boolean;
  }) {
    try {
      const res = await apiFetch<{
        ok: boolean;
        session?: AILeadSession | null;
        agent?: AIAgent | null;
        replied?: boolean;
        replyText?: string;
        replyError?: string;
        message?: string;
      }>('/api/saas/ai/sessions/enter-conversation', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      if (res.session) {
        setAiLeadSessions((prev) => {
          const exists = prev.some((s) => s.id === res.session!.id);
          return exists
            ? prev.map((s) => (s.id === res.session!.id ? res.session! : s))
            : [res.session!, ...prev];
        });
      }
      if (res.agent) {
        setAiAgents((prev) => prev.map((a) => (a.id === res.agent!.id ? res.agent! : a)));
      }
      await refreshAiWorkspace();
      return {
        ok: true,
        session: res.session || null,
        replied: Boolean(res.replied),
        replyError: res.replyError,
        message: res.message || 'Agente entrou na conversa.',
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível colocar o agente na conversa.';
      return { ok: false, replied: false, replyError: msg, message: msg };
    }
  }

  async function handleSyncInbox() {
    const res = await apiFetch<{
      ok: boolean;
      instances?: WhatsAppInstance[];
      leads?: Lead[];
      messages?: MessageLog[];
      aiAgents?: AIAgent[];
      aiLeadSessions?: AILeadSession[];
    }>('/api/saas/inbox/sync', {
      method: 'POST',
    });
    if (res.instances) setInstances(res.instances);
    if (res.leads) setLeads(res.leads);
    if (res.messages) setMessages(res.messages);
    if (res.aiAgents) setAiAgents(res.aiAgents);
    if (res.aiLeadSessions) setAiLeadSessions(res.aiLeadSessions);
    for (const inst of res.instances || instancesRef.current) {
      if (inst.engine === 'baileys_native') {
        await syncInstanceStatus(inst);
      }
    }
  }

  async function handleRefreshNotices() {
    const res = await apiFetch<{ ok: boolean; notices: AgentNotice[] }>('/api/saas/notices');
    if (res.notices) {
      setAgentNotices(res.notices);
    }
  }

  async function handleAuthorizeNotice(
    noticeId: string,
    payload: {
      authorizationNote: string;
      authorizationLimits: Record<string, string | number | boolean>;
      applyToLeadConfig?: {
        standardPrice?: number;
        maxDiscountPercent?: number;
        authorizedPaymentTerms?: string;
        installmentLimit?: string;
        allowNegotiation?: boolean;
        priceDisclosureMode?: 'alert_before_price' | 'present_configured_price';
      };
      sendImmediateReply: boolean;
    }
  ) {
    const res = await apiFetch<{
      ok: boolean;
      notice: AgentNotice | null;
      session: AILeadSession | null;
    }>(`/api/saas/notices/${encodeURIComponent(noticeId)}/authorize`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.notice) {
      setAgentNotices((prev) => prev.map((n) => (n.id === res.notice!.id ? res.notice! : n)));
    }
    if (res.session) {
      setAiLeadSessions((prev) => prev.map((s) => (s.id === res.session!.id ? res.session! : s)));
    }
    await refreshAiWorkspace();
  }

  async function handleRejectNotice(noticeId: string, reason: string) {
    const res = await apiFetch<{ ok: boolean; notice: AgentNotice | null }>(
      `/api/saas/notices/${encodeURIComponent(noticeId)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    );
    if (res.notice) {
      setAgentNotices((prev) => prev.map((n) => (n.id === res.notice!.id ? res.notice! : n)));
    }
  }

  async function handleTakeoverNotice(notice: AgentNotice) {
    const res = await apiFetch<{
      ok: boolean;
      notice: AgentNotice | null;
      session: AILeadSession | null;
    }>(`/api/saas/notices/${encodeURIComponent(notice.id)}/takeover`, {
      method: 'POST',
    });
    if (res.notice) {
      setAgentNotices((prev) => prev.map((n) => (n.id === res.notice!.id ? res.notice! : n)));
    }
    if (res.session) {
      setAiLeadSessions((prev) => prev.map((s) => (s.id === res.session!.id ? res.session! : s)));
    }
    setSelectedInboxPhone(notice.phone);
    setActiveTab('inbox');
    await refreshAiWorkspace();
  }

  async function handleCreateAutomation(data: AutomationRuleInput) {
    try {
      const res = await apiFetch<{ rule: AutomationRule }>('/api/saas/automations', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      if (res.rule) {
        setAutomations((prev) => [res.rule, ...prev]);
      }
    } catch (err) {
      reportErrorBanner(err);
      throw err;
    }
  }

  async function handleUpdateAutomation(id: string, data: AutomationRuleInput) {
    const res = await apiFetch<{ rule: AutomationRule }>(
      `/api/saas/automations/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        body: JSON.stringify(data),
      }
    );
    if (res.rule) {
      setAutomations((prev) => prev.map((r) => (r.id === res.rule.id ? res.rule : r)));
    }
  }

  async function handleToggleRuleEnabled(rule: AutomationRule) {
    const res = await apiFetch<{ rule: AutomationRule }>(
      `/api/saas/automations/${encodeURIComponent(rule.id)}/toggle`,
      {
        method: 'PATCH',
        body: JSON.stringify({ enabled: !rule.enabled }),
      }
    );
    if (res.rule) {
      setAutomations((prev) => prev.map((r) => (r.id === res.rule.id ? res.rule : r)));
    }
  }

  async function handleDeleteAutomation(rule: AutomationRule) {
    await apiFetch(`/api/saas/automations/${encodeURIComponent(rule.id)}`, {
      method: 'DELETE',
    });
    setAutomations((prev) => prev.filter((r) => r.id !== rule.id));
  }

  const connectedCount = useMemo(
    () =>
      instances.filter((i) => (liveSessions[i.id]?.status || i.status) === 'connected').length,
    [instances, liveSessions]
  );

  const inboundCount = useMemo(
    () => messages.filter((m) => m.direction === 'inbound').length,
    [messages]
  );

  const activeAutomationsCount = useMemo(
    () => automations.filter((a) => a.enabled).length,
    [automations]
  );

  const pendingNoticesCount = useMemo(
    () => agentNotices.filter((n) => n.status === 'pending').length,
    [agentNotices]
  );

  const handoffAlertSessions = useMemo(
    () =>
      aiLeadSessions.filter(
        (s) =>
          (s.handoffAlertActive || s.status === 'awaiting_authorization') &&
          !s.saleCompleted &&
          s.status !== 'closed' &&
          s.status !== 'opted_out'
      ),
    [aiLeadSessions]
  );

  const prevAlertsCountRef = useRef<number>(0);
  useEffect(() => {
    const count = handoffAlertSessions.length;
    document.title =
      count > 0
        ? `(${count} Alerta${count > 1 ? 's' : ''} de Venda) Outvance`
        : 'Outvance — Automação & Vendas WhatsApp';

    if (count > prevAlertsCountRef.current && prevAlertsCountRef.current >= 0) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.12);
          gain.gain.setValueAtTime(0.08, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.34);
          setTimeout(() => {
            ctx.close().catch(() => {});
          }, 500);
        }
      } catch {
        // Ignore Web Audio autoplay restriction
      }
    }
    prevAlertsCountRef.current = count;
  }, [handoffAlertSessions.length]);

  const usage = useMemo<SaaSUsage>(
    () => ({
      instancesCount: instances.length,
      leadsCount: leads.length,
      automationsCount: automations.length,
      sentTodayTotal: instances.reduce((acc, item) => acc + (item.sentToday || 0), 0),
    }),
    [instances, leads, automations]
  );

  const dailyLimit = profile?.dailyMessageLimit ?? 1000;
  const usagePercent = Math.min(100, Math.round((usage.sentTodayTotal / Math.max(1, dailyLimit)) * 100));

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F3F4F6] dark:bg-[#0A0F1A]">
        <div className="flex items-center gap-3 rounded-[10px] border border-[#E2E5EB] bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#101726]">
          <span className="h-2 w-2 rounded-[2px] bg-[#16A34A]" />
          <p className="text-sm font-semibold text-[#090D16] dark:text-white">
            Carregando Outvance...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LandingPage
        onSignIn={handleSignIn}
        authLoading={authLoading}
        authError={authError}
      />
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F3F4F6] p-6 text-center dark:bg-[#0A0F1A]">
        <div className="w-full max-w-md space-y-4 rounded-[12px] border border-[#E2E5EB] bg-white p-6 dark:border-slate-800 dark:bg-[#101726]">
          <p className="text-sm font-medium text-[#475569] dark:text-slate-300">
            {dataLoading
              ? 'Verificando cadastro e autorização de acesso...'
              : workspaceBanner?.message || 'Não foi possível validar o acesso desta conta.'}
          </p>
          {!dataLoading && (
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={loadWorkspace}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-[8px] bg-[#16A34A] px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#15803D]"
              >
                Tentar novamente
              </button>
              <button
                type="button"
                onClick={signOutAccount}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-[8px] border border-[#E2E5EB] bg-white px-4 text-sm font-medium text-[#090D16] transition-colors duration-150 hover:bg-[#F8F9FB] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-100 dark:hover:bg-slate-800"
              >
                Sair da conta
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (profile.role !== 'admin' && profile.accessStatus !== 'approved') {
    return (
      <AccessGateScreen
        user={user}
        profile={profile}
        accessRequest={accessRequest}
        ownerEmail={ownerEmail}
        onRefreshStatus={loadWorkspace}
        onSignOut={signOutAccount}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F3F4F6] text-[#090D16] dark:bg-[#0A0F1A] dark:text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        profile={profile}
        onSignOut={signOutAccount}
        connectedCount={connectedCount}
        leadsCount={leads.length}
        templatesCount={
          messageTemplates.filter(
            (t) => t.status !== 'pending_approval' && t.status !== 'archived'
          ).length
        }
        pendingAiTemplatesCount={
          messageTemplates.filter((t) => t.status === 'pending_approval').length
        }
        pendingNoticesCount={pendingNoticesCount}
        campaignsCount={campaigns.length}
        inboundCount={inboundCount}
        activeAutomationsCount={activeAutomationsCount}
        activeAiSessionsCount={aiLeadSessions.filter((s) => s.status === 'active').length}
        handoffAlertsCount={handoffAlertSessions.length}
        pendingRegistrationsCount={pendingRegistrationsCount}
        sentTodayTotal={usage.sentTodayTotal}
        dailyLimit={dailyLimit}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Clean 56px Top Command Bar (Top Bar Contract: breadcrumb left + 1-2 primary controls right) */}
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 sm:gap-4 border-b border-[#E2E5EB] bg-white/95 px-3 backdrop-blur-sm sm:px-6 dark:border-slate-800 dark:bg-[#101726]/95">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] text-[#475569] transition-colors hover:bg-[#F1F3F5] hover:text-[#090D16] lg:hidden dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Menu className="h-[18px] w-[18px] stroke-[1.75]" />
            </button>
            <div className="flex min-w-0 items-center gap-2 truncate text-sm">
              <span className="hidden font-medium text-[#64748B] whitespace-nowrap sm:inline dark:text-slate-400">
                Outvance
              </span>
              <span className="hidden text-[#CBD5E1] sm:inline dark:text-slate-600" aria-hidden="true">
                /
              </span>
              <h2 className="truncate font-display text-sm font-semibold text-[#090D16] dark:text-white">
                {TAB_TITLES[activeTab]}
              </h2>
              <span className="hidden md:inline-flex items-center gap-1.5 pl-3 text-xs font-medium text-[#64748B] dark:text-slate-400">
                <span
                  className={`h-1.5 w-1.5 rounded-[2px] ${
                    connectedCount > 0 ? 'bg-[#16A34A]' : 'bg-[#D97706]'
                  }`}
                  aria-hidden="true"
                />
                <span className="tabular-nums">
                  {connectedCount > 0
                    ? `${connectedCount} WhatsApp online`
                    : 'WhatsApp desconectado'}
                </span>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {profile.role === 'admin' && activeTab !== 'admin' && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className="inline-flex h-9 sm:h-8 shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border border-[#E2E5EB] bg-white px-2.5 sm:px-3 text-xs font-medium text-[#090D16] transition-colors duration-150 hover:bg-[#F8F9FB] whitespace-nowrap dark:border-slate-700 dark:bg-[#101726] dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <span className="sm:hidden">Admin</span>
                <span className="hidden sm:inline">Painel Admin</span>
                {pendingRegistrationsCount > 0 && (
                  <span className="font-mono text-[11px] font-bold tabular-nums text-[#D97706] dark:text-amber-400">
                    ({pendingRegistrationsCount})
                  </span>
                )}
              </button>
            )}

            {activeTab !== 'connections' ? (
              <button
                type="button"
                onClick={() => setActiveTab('connections')}
                className="inline-flex h-9 sm:h-8 shrink-0 cursor-pointer items-center gap-1.5 sm:gap-2 rounded-[8px] bg-[#16A34A] px-2.5 sm:px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#15803D] focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#16A34A]/25 whitespace-nowrap"
              >
                <QrCode className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                <span className="sm:hidden">
                  {connectedCount > 0 ? `${connectedCount} On` : 'Conectar'}
                </span>
                <span className="hidden sm:inline">
                  {connectedCount > 0
                    ? `${connectedCount} Conexão ativa`
                    : 'Conectar WhatsApp'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('campaigns')}
                className="inline-flex h-9 sm:h-8 shrink-0 cursor-pointer items-center gap-2 rounded-[8px] bg-[#090D16] px-2.5 sm:px-3.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-[#1E293B] whitespace-nowrap dark:bg-white dark:text-[#090D16] dark:hover:bg-slate-200"
              >
                <span className="sm:hidden">Campanhas</span>
                <span className="hidden sm:inline">Ir para Campanhas</span>
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-5 sm:space-y-6 px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
          {workspaceBanner && (
            <div className="flex items-center justify-between gap-4 rounded-[10px] border border-[#FCA5A5] bg-[#FEE2E2]/80 px-4 py-3 text-sm text-[#991B1B] dark:border-red-700/60 dark:bg-red-950/40 dark:text-red-200">
              <div className="flex items-center gap-2.5 font-medium">
                <AlertCircle className="h-[18px] w-[18px] shrink-0 stroke-[1.75] text-[#DC2626] dark:text-red-400" aria-hidden="true" />
                <span>{workspaceBanner.message}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {workspaceBanner.authExpired && (
                  <button
                    type="button"
                    onClick={handleRenewSession}
                    className="inline-flex h-8 cursor-pointer items-center rounded-[8px] bg-[#16A34A] px-3 text-xs font-medium text-white hover:bg-[#15803D] whitespace-nowrap"
                  >
                    Renovar login
                  </button>
                )}
                {workspaceBanner.showUpgrade && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('billing');
                      setWorkspaceBanner(null);
                    }}
                    className="inline-flex h-8 cursor-pointer items-center rounded-[8px] bg-[#16A34A] px-3 text-xs font-medium text-white hover:bg-[#15803D] whitespace-nowrap"
                  >
                    Ver planos
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWorkspaceBanner(null)}
                  aria-label="Fechar aviso"
                  className="cursor-pointer rounded-[6px] p-1 text-[#991B1B] hover:bg-red-200/60 dark:text-red-200 dark:hover:bg-red-900/50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {handoffAlertSessions.length > 0 && (
            <div
              role="alert"
              className="space-y-3 rounded-[10px] border border-[#FCD34D] bg-[#FEF3C7]/75 p-4 dark:border-amber-700/60 dark:bg-amber-950/35"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#FDE68A] bg-white text-[#D97706] dark:border-amber-800/60 dark:bg-amber-500/20 dark:text-amber-300">
                    <BellRing className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#92400E] dark:text-amber-200">
                      Sinal de Alerta: {handoffAlertSessions.length} cliente(s) aguardando autorização ou atendimento humano
                    </p>
                    <p className="text-xs text-[#92400E]/90 dark:text-amber-200/80">
                      O agente pausou estes leads antes de informar valores ou condições não autorizadas. Autorize em Avisos ou assuma a conversa.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTemplatesInitialSubTab('notices');
                    setActiveTab('templates');
                  }}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-[8px] border border-[#E2E5EB] bg-white px-3 text-xs font-semibold text-[#090D16] transition-colors duration-150 hover:bg-[#F8F9FB] whitespace-nowrap dark:border-slate-700 dark:bg-[#101726] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  Abrir Avisos ({pendingNoticesCount})
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {handoffAlertSessions.slice(0, 4).map((sess) => (
                  <div
                    key={sess.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#FDE68A] bg-white p-3 dark:border-amber-800/50 dark:bg-[#101726]"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="truncate text-xs font-semibold text-[#090D16] dark:text-white">
                        {sess.companyName || sess.leadName}
                      </p>
                      <p className="line-clamp-2 text-xs text-[#475569] dark:text-slate-400">
                        {sess.handoffAlertReason ||
                          sess.identifiedNeeds ||
                          'Interesse real confirmado — pronto para receber proposta.'}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await handleSessionControl(sess.id, 'takeover');
                          setSelectedInboxPhone(sess.phone);
                          setActiveTab('inbox');
                        }}
                        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[6px] bg-[#16A34A] px-2.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#15803D] whitespace-nowrap"
                      >
                        <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tomar frente da venda</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSessionControl(sess.id, 'dismiss_alert')}
                        aria-label="Dispensar alerta"
                        className="inline-flex h-7 cursor-pointer items-center rounded-[6px] border border-[#E2E5EB] bg-white px-2.5 text-xs font-medium text-[#475569] transition-colors duration-150 hover:bg-[#F8F9FB] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Dispensar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'overview' && (
            <OverviewTab
              instances={instances}
              leads={leads}
              campaigns={campaigns}
              messages={messages}
              loading={dataLoading}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'connections' && (
            <ConnectionsTab
              instances={instances}
              liveSessions={liveSessions}
              onCreateInstance={handleCreateInstance}
              onDeleteInstance={handleDeleteInstance}
              onConnectInstance={handleConnectInstance}
              onRefreshStatus={syncInstanceStatus}
              onDisconnectInstance={handleDisconnectInstance}
              onSendTestMessage={(inst, phone, text) =>
                sendMessageThroughApi({
                  instance: inst,
                  phone,
                  leadId: 'direct_test',
                  leadName: 'Teste 1-para-1',
                  campaignId: 'direct',
                  text,
                  mode: 'real',
                })
              }
            />
          )}

          {activeTab === 'leads' && (
            <LeadsTab
              leads={leads}
              onAddLead={handleAddLead}
              onBulkAddLeads={handleBulkAddLeads}
              onBulkDeleteLeads={handleBulkDeleteLeads}
              onUpdateStage={handleUpdateLeadStage}
              onDeleteLead={handleDeleteLead}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'templates' && (
            <TemplatesTab
              templates={messageTemplates}
              campaigns={campaigns}
              aiAgents={aiAgents}
              messages={messages}
              notices={agentNotices}
              leadConfigs={leadAiConfigs}
              initialSubTab={templatesInitialSubTab}
              onClearInitialSubTab={() => setTemplatesInitialSubTab(undefined)}
              sellerName={profile?.displayName || profile?.companyName || ''}
              onRefreshTemplates={handleRefreshTemplates}
              onRefreshNotices={handleRefreshNotices}
              onAuthorizeNotice={handleAuthorizeNotice}
              onRejectNotice={handleRejectNotice}
              onTakeoverNotice={handleTakeoverNotice}
              onOpenLeadConfig={(target) => setConfigDrawerLead(target)}
              onOpenConversation={(phone) => {
                setSelectedInboxPhone(phone);
                setActiveTab('inbox');
              }}
              onUseInCampaign={(tpl) => {
                setSelectedTemplateForCampaign(tpl.id);
                setActiveTab('campaigns');
              }}
            />
          )}

          {activeTab === 'campaigns' && (
            <CampaignsTab
              campaigns={campaigns}
              instances={instances}
              liveSessions={liveSessions}
              leads={leads}
              aiAgents={aiAgents}
              messageTemplates={messageTemplates}
              initialSelectedTemplateId={selectedTemplateForCampaign}
              onClearInitialTemplate={() => setSelectedTemplateForCampaign(undefined)}
              sellerName={profile?.displayName || profile?.companyName || ''}
              onNavigate={setActiveTab}
              onCreateCampaign={handleCreateCampaign}
              onStartCampaign={handleStartCampaign}
              onPauseCampaign={handlePauseCampaign}
              onResumeCampaign={handleResumeCampaign}
              onCancelCampaign={handleCancelCampaign}
              onUpdateCampaignIntervals={handleUpdateCampaignIntervals}
              onFetchCampaignQueue={handleFetchCampaignQueue}
              onToggleCampaignAI={handleToggleCampaignAI}
              onDeleteCampaign={handleDeleteCampaign}
            />
          )}

          {activeTab === 'automations' && (
            <AutomationsTab
              automations={automations}
              automationLogs={automationLogs}
              instances={instances}
              leads={leads}
              messages={messages}
              autoEngineEnabled={autoEngineEnabled}
              onToggleAutoEngine={setAutoEngineEnabled}
              onCreateAutomation={handleCreateAutomation}
              onUpdateAutomation={handleUpdateAutomation}
              onToggleRuleEnabled={handleToggleRuleEnabled}
              onDeleteAutomation={handleDeleteAutomation}
              onScanFollowupsNow={runSilenceFollowupScan}
              onTestSimulateReply={({
                phone,
                leadId,
                leadName,
                instanceId,
                incomingText,
              }) =>
                runReplyAutomations({
                  instanceId,
                  phone,
                  leadId,
                  leadName,
                  body: incomingText,
                  skipHumanDelay: true,
                })
              }
            />
          )}

          {activeTab === 'ai_agents' && (
            <AIAgentsTab
              agents={aiAgents}
              sessions={aiLeadSessions}
              errorLogs={aiAgentErrors}
              campaigns={campaigns}
              messages={messages}
              leads={leads}
              instances={instances}
              initialSelectedSessionId={selectedAiSessionId}
              onClearInitialSession={() => setSelectedAiSessionId(null)}
              onOpenInboxForPhone={(phone) => {
                setSelectedInboxPhone(phone);
                setActiveTab('inbox');
              }}
              onOpenLeadConfig={(target) => setConfigDrawerLead(target)}
              onRefreshWorkspace={refreshAiWorkspace}
              onCreateAgent={handleCreateAgent}
              onUpdateAgent={handleUpdateAgent}
              onSessionControl={handleSessionControl}
              onBulkSessionControl={handleBulkSessionControl}
              onActivateResponded={handleActivateResponded}
              onReplyNowSession={handleReplyNowSession}
              onAgentEnterConversation={handleAgentEnterConversation}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'simulator' && (
            <SimulatorTab
              automations={automations}
              instances={instances}
              leads={leads}
              onCreateAutomation={handleCreateAutomation}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'inbox' && (
            <InboxTab
              messages={messages}
              leads={leads}
              instances={instances}
              aiAgents={aiAgents}
              aiLeadSessions={aiLeadSessions}
              initialSelectedPhone={selectedInboxPhone}
              onClearInitialPhone={() => setSelectedInboxPhone(null)}
              onNavigate={setActiveTab}
              onUpdateLeadStage={handleUpdateLeadStage}
              onSessionControl={handleSessionControl}
              onManualHumanReply={handleHumanTakeoverByPhone}
              onAgentEnterConversation={handleAgentEnterConversation}
              onSyncInbox={handleSyncInbox}
              onOpenLeadConfig={(target) => setConfigDrawerLead(target)}
              onSendReply={({ instance, phone, leadId, leadName, text }) =>
                sendMessageThroughApi({
                  instance,
                  phone,
                  leadId,
                  leadName,
                  campaignId: 'inbox',
                  text,
                  mode: 'real',
                })
              }
            />
          )}

          {activeTab === 'billing' && (
            <BillingTab
              profile={profile}
              usage={usage}
              onUpdateWorkspace={handleUpdateWorkspace}
              onSelectPlan={handleSelectPlan}
            />
          )}

          {activeTab === 'admin' && profile.role === 'admin' && (
            <AdminApprovalsTab
              profile={profile}
              instances={instances}
              liveSessions={liveSessions}
              onRefreshBootstrap={loadWorkspace}
              onPendingCountChange={setPendingRegistrationsCount}
              onGoToConnections={() => setActiveTab('connections')}
            />
          )}
        </main>
      </div>

      {configDrawerLead && (
        <LeadConfigDrawer
          leadId={configDrawerLead.leadId}
          phone={configDrawerLead.phone}
          leadName={configDrawerLead.leadName}
          companyName={configDrawerLead.companyName}
          initialTab={configDrawerLead.initialTab}
          onClose={() => setConfigDrawerLead(null)}
          onSaved={(savedCfg, savedLogs) => {
            setLeadAiConfigs((prev) => {
              const idx = prev.findIndex((c) => c.id === savedCfg.id);
              if (idx >= 0) {
                return prev.map((c) => (c.id === savedCfg.id ? savedCfg : c));
              }
              return [savedCfg, ...prev];
            });
            if (savedLogs.length > 0) {
              setLeadDecisionLogs((prev) => {
                const seen = new Set(savedLogs.map((l) => l.id));
                return [...savedLogs, ...prev.filter((l) => !seen.has(l.id))].slice(0, 200);
              });
            }
          }}
        />
      )}
    </div>
  );
}
