import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveApiUrl } from '../lib/apiClient';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  Bot,
  Pause,
  Play,
  UserCheck,
  ArrowRightLeft,
  XCircle,
  CheckCircle2,
  Plus,
  Save,
  Copy,
  Check,
  Search,
  MessageSquare,
  Webhook,
  Sliders,
  BarChart3,
  ExternalLink,
  Send,
  Zap,
  BellRing,
  Camera,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { ScreenshotReplyModal } from './ScreenshotReplyModal';
import {
  AI_COMMERCIAL_STATE_LABELS,
  AI_SALES_STAGE_LABELS,
  AI_SESSION_STATUS_LABELS,
  toTimestampMs,
  type AIAgent,
  type AIAgentErrorLog,
  type AILeadSession,
  type AISessionControlAction,
  type Campaign,
  type Lead,
  type MessageLog,
  type WhatsAppInstance,
  type WorkspaceTab,
} from '../types';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Textarea,
  Toast,
  type BadgeVariant,
} from './ui';

export type { AISessionControlAction };

interface AIAgentsTabProps {
  agents: AIAgent[];
  sessions: AILeadSession[];
  errorLogs: AIAgentErrorLog[];
  campaigns: Campaign[];
  messages: MessageLog[];
  leads: Lead[];
  instances: WhatsAppInstance[];
  initialSelectedSessionId?: string | null;
  onClearInitialSession?: () => void;
  onOpenInboxForPhone?: (phone: string) => void;
  onOpenLeadConfig?: (target: {
    leadId: string;
    phone: string;
    leadName: string;
    companyName?: string;
    initialTab?: 'budget' | 'history';
  }) => void;
  onRefreshWorkspace: () => Promise<void>;
  onCreateAgent: (data: {
    name: string;
    companyName: string;
    specialty: string;
    pricingCatalog: string;
    systemGuidelines: string;
    enabled: boolean;
  }) => Promise<AIAgent | null>;
  onUpdateAgent: (
    agentId: string,
    patch: {
      name?: string;
      companyName?: string;
      specialty?: string;
      pricingCatalog?: string;
      systemGuidelines?: string;
      enabled?: boolean;
    }
  ) => Promise<AIAgent | null>;
  onSessionControl: (sessionId: string, action: AISessionControlAction) => Promise<void>;
  onBulkSessionControl?: (action: 'pause_all' | 'resume_all') => Promise<void>;
  onActivateResponded?: (agentId?: string) => Promise<{
    ok: boolean;
    activatedCount: number;
    repliedCount: number;
    pendingErrorCount: number;
    message: string;
  }>;
  onReplyNowSession?: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  onAgentEnterConversation?: (params: {
    phone: string;
    agentId: string;
    instanceId?: string;
    leadId?: string;
    leadName?: string;
    replyNow?: boolean;
  }) => Promise<{
    ok: boolean;
    session?: AILeadSession | null;
    replied?: boolean;
    replyError?: string;
    message: string;
  }>;
  onToggleAgentPause?: (agent: AIAgent) => Promise<void>;
  onNavigate?: (tab: WorkspaceTab) => void;
}

type SubView = 'sessions' | 'agents' | 'webhooks';
type SessionFilter = 'all' | 'alerts' | 'active' | 'human' | 'converted';

function formatDateTimeBR(val: AILeadSession['lastMessageAt']): string {
  const ms = toTimestampMs(val);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'LD';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getSessionStatusBadge(sess: AILeadSession): {
  label: string;
  variant: BadgeVariant;
} {
  if (sess.saleCompleted || sess.status === 'converted' || sess.salesStage === 'venda_concluida') {
    return { label: 'Fechado', variant: 'darkGreen' };
  }
  if (sess.status === 'awaiting_authorization' || sess.handoffAlertActive) {
    return { label: 'Proposta / Alerta', variant: 'amber' };
  }
  if (sess.salesStage === 'proposta' || sess.proposalSent) {
    return { label: 'Proposta', variant: 'amber' };
  }
  if (sess.status === 'active') {
    return { label: 'Em conversa', variant: 'green' };
  }
  if (sess.status === 'human_takeover' || sess.status === 'transferred') {
    return { label: AI_SESSION_STATUS_LABELS[sess.status], variant: 'blue' };
  }
  if (sess.status === 'paused' || sess.status === 'closed' || sess.status === 'opted_out') {
    return { label: 'Pausado', variant: 'gray' };
  }
  return { label: 'Novo', variant: 'blue' };
}

export function AIAgentsTab({
  agents,
  sessions,
  errorLogs,
  campaigns,
  messages,
  leads,
  instances,
  initialSelectedSessionId,
  onClearInitialSession,
  onOpenInboxForPhone,
  onOpenLeadConfig,
  onRefreshWorkspace,
  onCreateAgent,
  onUpdateAgent,
  onSessionControl,
  onBulkSessionControl,
  onActivateResponded,
  onReplyNowSession,
  onAgentEnterConversation,
  onToggleAgentPause,
  onNavigate,
}: AIAgentsTabProps) {
  const [subView, setSubView] = useState<SubView>('sessions');
  const [filterCampaignId, setFilterCampaignId] = useState<string>('all');
  const [filterAgentId, setFilterAgentId] = useState<string>('all');
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.id || '');

  useEffect(() => {
    if (initialSelectedSessionId) {
      setSubView('sessions');
      setSessionFilter('all');
      setSelectedSessionId(initialSelectedSessionId);
      onClearInitialSession?.();
    }
  }, [initialSelectedSessionId, onClearInitialSession]);

  const [controlBusyId, setControlBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [activatingResponded, setActivatingResponded] = useState(false);
  const [enteringConversation, setEnteringConversation] = useState(false);
  const [selectedConversationPhone, setSelectedConversationPhone] = useState('');
  const [activationAgentId, setActivationAgentId] = useState(
    agents.find((a) => a.enabled)?.id || agents[0]?.id || ''
  );
  const [actionBanner, setActionBanner] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [screenshotModalOpen, setScreenshotModalOpen] = useState(false);
  const [serverHealth, setServerHealth] = useState<{
    checked: boolean;
    geminiConfigured: boolean;
    connectedBaileysSessions: number;
  }>({ checked: false, geminiConfigured: true, connectedBaileysSessions: 0 });

  const [editingAgentId, setEditingAgentId] = useState<string>(agents[0]?.id || 'new');
  const currentEditingAgent = useMemo(
    () => agents.find((a) => a.id === editingAgentId) || null,
    [agents, editingAgentId]
  );

  const [agentName, setAgentName] = useState(currentEditingAgent?.name || '');
  const [agentCompany, setAgentCompany] = useState(currentEditingAgent?.companyName || '');
  const [agentSpecialty, setAgentSpecialty] = useState(currentEditingAgent?.specialty || '');
  const [agentPricing, setAgentPricing] = useState(currentEditingAgent?.pricingCatalog || '');
  const [agentGuidelines, setAgentGuidelines] = useState(
    currentEditingAgent?.systemGuidelines || ''
  );
  const [agentEnabled, setAgentEnabled] = useState(currentEditingAgent?.enabled ?? true);
  const [savingAgent, setSavingAgent] = useState(false);
  const [agentFeedback, setAgentFeedback] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const sessionInspectorRef = useRef<HTMLDivElement | null>(null);

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch(resolveApiUrl('/api/health'));
      if (!res.ok) return;
      const json = (await res.json()) as {
        geminiConfigured?: boolean;
        connectedBaileysSessions?: number;
      };
      setServerHealth({
        checked: true,
        geminiConfigured: json.geminiConfigured !== false,
        connectedBaileysSessions: json.connectedBaileysSessions || 0,
      });
    } catch {
      // ignore transient check failure
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const activeSessionsCount = useMemo(
    () => sessions.filter((s) => s.status === 'active').length,
    [sessions]
  );
  const handoffAlertsCount = useMemo(
    () =>
      sessions.filter(
        (s) =>
          (s.handoffAlertActive || s.status === 'awaiting_authorization') &&
          !s.saleCompleted &&
          s.status !== 'closed' &&
          s.status !== 'opted_out'
      ).length,
    [sessions]
  );
  const pausedSessionsCount = useMemo(
    () =>
      sessions.filter(
        (s) =>
          s.status === 'paused' ||
          s.status === 'human_takeover' ||
          s.status === 'awaiting_authorization'
      ).length,
    [sessions]
  );
  const respondedContactsCount = useMemo(() => {
    const phones = new Set<string>();
    for (const m of messages) {
      if (m.direction === 'inbound') {
        const digits = normalizePhoneBR(m.phone);
        if (digits.length >= 8) phones.add(digits.slice(-8));
      }
    }
    for (const l of leads) {
      if (l.stage === 'respondeu') {
        const digits = normalizePhoneBR(l.phone);
        if (digits.length >= 8) phones.add(digits.slice(-8));
      }
    }
    return phones.size;
  }, [messages, leads]);

  const hasAnyConnectedInstance =
    instances.some((i) => i.status === 'connected') || serverHealth.connectedBaileysSessions > 0;

  function loadAgentIntoEditor(agent: AIAgent | 'new') {
    setAgentFeedback('');
    if (agent === 'new') {
      setEditingAgentId('new');
      setAgentName('');
      setAgentCompany('Pixel Graphics');
      setAgentSpecialty('Vendas consultivas pelo WhatsApp');
      setAgentPricing(
        'Pacote Inicial: R$ 890 (até 5x)\nPacote Profissional: R$ 1.490 (até 6x)'
      );
      setAgentGuidelines(
        'Conduzir atendimento consultivo, investigar necessidades antes de ofertar, usar apenas preços cadastrados e nunca inventar descontos.'
      );
      setAgentEnabled(true);
      return;
    }
    setEditingAgentId(agent.id);
    setAgentName(agent.name);
    setAgentCompany(agent.companyName);
    setAgentSpecialty(agent.specialty);
    setAgentPricing(agent.pricingCatalog);
    setAgentGuidelines(agent.systemGuidelines);
    setAgentEnabled(agent.enabled);
  }

  const leadsByPhone = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const l of leads) {
      map.set(normalizePhoneBR(l.phone), l);
    }
    return map;
  }, [leads]);

  const availableConversations = useMemo(() => {
    const map = new Map<
      string,
      { phone: string; leadName: string; leadId: string; lastBody: string; lastTs: number }
    >();
    for (const m of messages) {
      const phone = normalizePhoneBR(m.phone);
      if (!phone) continue;
      const matchedLead = leadsByPhone.get(phone);
      const ms = toTimestampMs(m.createdAt);
      const existing = map.get(phone);
      const hasNamed = Boolean(m.leadName && m.leadName.replace(/\D/g, '') !== phone);
      if (!existing) {
        map.set(phone, {
          phone,
          leadId: matchedLead?.id || m.leadId || 'direct',
          leadName: matchedLead?.name || (hasNamed ? m.leadName : '') || formatPhoneDisplay(phone),
          lastBody: m.body,
          lastTs: ms,
        });
      } else if (ms >= existing.lastTs) {
        existing.lastBody = m.body;
        existing.lastTs = ms;
        if (matchedLead) existing.leadName = matchedLead.name;
        else if (hasNamed && existing.leadName === formatPhoneDisplay(phone)) {
          existing.leadName = m.leadName;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastTs - a.lastTs);
  }, [messages, leadsByPhone]);

  useEffect(() => {
    if (!selectedConversationPhone && availableConversations.length > 0) {
      setSelectedConversationPhone(availableConversations[0].phone);
    }
  }, [availableConversations, selectedConversationPhone]);

  const campaignAgentSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (filterCampaignId !== 'all' && s.campaignId !== filterCampaignId) return false;
      if (filterAgentId !== 'all' && s.agentId !== filterAgentId) return false;
      return true;
    });
  }, [sessions, filterCampaignId, filterAgentId]);

  const metrics = useMemo(() => {
    const matchingCampaignIds = new Set(
      campaigns
        .filter((c) => {
          if (filterCampaignId !== 'all' && c.id !== filterCampaignId) return false;
          if (filterAgentId !== 'all' && c.aiAgentId !== filterAgentId) return false;
          return true;
        })
        .map((c) => c.id)
    );
    const matchingPhones = new Set(
      campaignAgentSessions.map((s) => normalizePhoneBR(s.phone))
    );

    const hasFilter = filterCampaignId !== 'all' || filterAgentId !== 'all';

    const scopedMessages = hasFilter
      ? messages.filter((m) => {
          const phoneKey = normalizePhoneBR(m.phone);
          const matchByCamp = m.campaignId && matchingCampaignIds.has(m.campaignId);
          const matchByAgent =
            filterAgentId === 'all' ||
            m.aiAgentId === filterAgentId ||
            matchingPhones.has(phoneKey);
          if (filterCampaignId !== 'all') {
            return (matchByCamp || matchingPhones.has(phoneKey)) && matchByAgent;
          }
          return m.aiAgentId === filterAgentId || matchByCamp || matchingPhones.has(phoneKey);
        })
      : messages;

    const sentCount = scopedMessages.filter(
      (m) => m.direction === 'outbound' && m.status !== 'failed'
    ).length;
    const repliesCount = scopedMessages.filter((m) => m.direction === 'inbound').length;
    const aiConversationsCount = campaignAgentSessions.length;

    const interestedCount = campaignAgentSessions.filter((s) => {
      const lead = leadsByPhone.get(normalizePhoneBR(s.phone));
      return (
        ['interesse', 'proposta', 'objecao', 'fechamento', 'venda_concluida'].includes(
          s.salesStage
        ) ||
        s.saleCompleted ||
        lead?.stage === 'qualificado'
      );
    }).length;

    const proposalsCount = campaignAgentSessions.filter((s) => s.proposalSent).length;
    const ongoingCount = campaignAgentSessions.filter(
      (s) => s.status === 'active' && !s.saleCompleted && s.salesStage !== 'perdido'
    ).length;
    const salesCompletedCount = campaignAgentSessions.filter(
      (s) => s.saleCompleted || s.salesStage === 'venda_concluida' || s.status === 'converted'
    ).length;
    const conversionRate =
      aiConversationsCount > 0
        ? Math.round((salesCompletedCount / aiConversationsCount) * 100)
        : 0;

    const replyRate = sentCount > 0 ? Math.round((repliesCount / sentCount) * 100) : 0;
    const interestRate =
      repliesCount > 0 ? Math.min(100, Math.round((interestedCount / repliesCount) * 100)) : 0;

    return {
      sentCount,
      repliesCount,
      aiConversationsCount,
      interestedCount,
      proposalsCount,
      ongoingCount,
      salesCompletedCount,
      conversionRate,
      replyRate,
      interestRate,
    };
  }, [
    campaigns,
    campaignAgentSessions,
    messages,
    leadsByPhone,
    filterCampaignId,
    filterAgentId,
  ]);

  const funnelStages = useMemo(() => {
    const base = Math.max(metrics.sentCount, metrics.repliesCount, 1);
    const items = [
      {
        label: 'Enviadas',
        count: metrics.sentCount,
        barColor: 'bg-[#86EFAC]',
        stepConversion: null as number | null,
      },
      {
        label: 'Respostas',
        count: metrics.repliesCount,
        barColor: 'bg-[#4ADE80]',
        stepConversion:
          metrics.sentCount > 0
            ? Math.min(100, Math.round((metrics.repliesCount / metrics.sentCount) * 100))
            : 0,
      },
      {
        label: 'Interessados',
        count: metrics.interestedCount,
        barColor: 'bg-[#22C55E]',
        stepConversion:
          metrics.repliesCount > 0
            ? Math.min(100, Math.round((metrics.interestedCount / metrics.repliesCount) * 100))
            : 0,
      },
      {
        label: 'Propostas',
        count: metrics.proposalsCount,
        barColor: 'bg-[#16A34A]',
        stepConversion:
          metrics.interestedCount > 0
            ? Math.min(100, Math.round((metrics.proposalsCount / metrics.interestedCount) * 100))
            : 0,
      },
      {
        label: 'Vendas',
        count: metrics.salesCompletedCount,
        barColor: 'bg-[#15803D]',
        stepConversion:
          metrics.proposalsCount > 0
            ? Math.min(100, Math.round((metrics.salesCompletedCount / metrics.proposalsCount) * 100))
            : metrics.interestedCount > 0
              ? Math.min(
                  100,
                  Math.round((metrics.salesCompletedCount / metrics.interestedCount) * 100)
                )
              : 0,
      },
    ];
    return items.map((item) => ({
      ...item,
      widthPercent: item.count > 0 ? Math.max(10, Math.round((item.count / base) * 100)) : 4,
    }));
  }, [metrics]);

  const visibleSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaignAgentSessions.filter((s) => {
      if (
        sessionFilter === 'alerts' &&
        !(
          (s.handoffAlertActive || s.status === 'awaiting_authorization') &&
          !s.saleCompleted &&
          s.status !== 'closed' &&
          s.status !== 'opted_out'
        )
      ) {
        return false;
      }
      if (sessionFilter === 'active' && s.status !== 'active') return false;
      if (
        sessionFilter === 'human' &&
        ![
          'paused',
          'awaiting_authorization',
          'human_takeover',
          'transferred',
          'closed',
          'opted_out',
        ].includes(s.status)
      ) {
        return false;
      }
      if (
        sessionFilter === 'converted' &&
        !(s.saleCompleted || s.status === 'converted' || s.salesStage === 'venda_concluida')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.leadName.toLowerCase().includes(q) ||
        s.companyName.toLowerCase().includes(q) ||
        s.phone.includes(q) ||
        s.campaignName.toLowerCase().includes(q)
      );
    });
  }, [campaignAgentSessions, sessionFilter, searchQuery]);

  const activeSession = useMemo(
    () =>
      visibleSessions.find((s) => s.id === selectedSessionId) ||
      campaignAgentSessions.find((s) => s.id === selectedSessionId) ||
      visibleSessions[0] ||
      null,
    [visibleSessions, campaignAgentSessions, selectedSessionId]
  );

  const activeSessionMessages = useMemo(() => {
    if (!activeSession) return [];
    const targetPhone = normalizePhoneBR(activeSession.phone);
    return [...messages]
      .filter((m) => normalizePhoneBR(m.phone) === targetPhone)
      .sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt));
  }, [activeSession, messages]);

  const activeSessionLead = useMemo(() => {
    if (!activeSession) return null;
    return leadsByPhone.get(normalizePhoneBR(activeSession.phone)) || null;
  }, [activeSession, leadsByPhone]);

  async function handleControl(sessionId: string, action: AISessionControlAction) {
    setControlBusyId(sessionId);
    setActionBanner('');
    try {
      await onSessionControl(sessionId, action);
    } finally {
      setControlBusyId(null);
    }
  }

  async function handleBulkAction(action: 'pause_all' | 'resume_all') {
    if (!onBulkSessionControl) return;
    setBulkBusy(true);
    setActionBanner('');
    try {
      await onBulkSessionControl(action);
      setActionBanner(
        action === 'pause_all'
          ? 'Todas as conversas ativas com IA foram pausadas manualmente.'
          : 'Todas as conversas pausadas com IA foram reativadas.'
      );
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Erro ao atualizar sessões em lote.');
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleActivateAllResponded() {
    if (!onActivateResponded) return;
    setActivatingResponded(true);
    setActionBanner('');
    try {
      const res = await onActivateResponded(
        activationAgentId || agents.find((a) => a.enabled)?.id || agents[0]?.id
      );
      setActionBanner(res.message);
    } catch (err) {
      setActionBanner(
        err instanceof Error ? err.message : 'Erro ao ativar agente para quem respondeu.'
      );
    } finally {
      setActivatingResponded(false);
    }
  }

  async function handleEnterSpecificConversation(replyNow: boolean) {
    if (!onAgentEnterConversation) return;
    const conv =
      availableConversations.find((c) => c.phone === selectedConversationPhone) ||
      availableConversations[0];
    const targetAgentId = activationAgentId || agents.find((a) => a.enabled)?.id || agents[0]?.id;
    if (!conv) {
      setActionBanner('Nenhuma conversa sincronizada disponível ainda.');
      return;
    }
    if (!targetAgentId) {
      setActionBanner('Cadastre um agente IA primeiro.');
      return;
    }
    setEnteringConversation(true);
    setActionBanner('');
    try {
      const res = await onAgentEnterConversation({
        phone: conv.phone,
        agentId: targetAgentId,
        leadId: conv.leadId,
        leadName: conv.leadName,
        replyNow,
      });
      if (res.session?.id) {
        setSelectedSessionId(res.session.id);
      }
      setActionBanner(res.replyError || res.message);
    } finally {
      setEnteringConversation(false);
    }
  }

  async function handleReplyNow(sessionId: string) {
    if (!onReplyNowSession) return;
    setControlBusyId(sessionId);
    setActionBanner('');
    try {
      const res = await onReplyNowSession(sessionId);
      if (res.ok) {
        setActionBanner('Resposta da IA gerada e enviada para o WhatsApp com sucesso.');
      } else {
        setActionBanner(res.error || 'Não foi possível enviar resposta agora.');
      }
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Erro ao enviar resposta da IA.');
    } finally {
      setControlBusyId(null);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([onRefreshWorkspace(), checkHealth()]);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSaveAgent(e: React.FormEvent) {
    e.preventDefault();
    setAgentFeedback('');
    if (agentName.trim().length < 2) {
      setAgentFeedback('Informe um nome para o agente.');
      return;
    }
    if (agentPricing.trim().length < 5) {
      setAgentFeedback('Informe os preços e condições reais cadastrados para o agente.');
      return;
    }

    setSavingAgent(true);
    try {
      if (editingAgentId === 'new') {
        const created = await onCreateAgent({
          name: agentName.trim(),
          companyName: agentCompany.trim() || 'Pixel Graphics',
          specialty: agentSpecialty.trim() || 'Vendas consultivas no WhatsApp',
          pricingCatalog: agentPricing.trim(),
          systemGuidelines: agentGuidelines.trim(),
          enabled: agentEnabled,
        });
        if (created) {
          setEditingAgentId(created.id);
          setAgentFeedback('Novo agente cadastrado com sucesso.');
        }
      } else {
        const updated = await onUpdateAgent(editingAgentId, {
          name: agentName.trim(),
          companyName: agentCompany.trim(),
          specialty: agentSpecialty.trim(),
          pricingCatalog: agentPricing.trim(),
          systemGuidelines: agentGuidelines.trim(),
          enabled: agentEnabled,
        });
        if (updated) {
          setAgentFeedback('Configurações e preços do agente atualizados.');
        }
      }
    } catch (err) {
      setAgentFeedback(err instanceof Error ? err.message : 'Erro ao salvar agente.');
    } finally {
      setSavingAgent(false);
    }
  }

  async function handleCopyWebhook(instanceId: string, url: string) {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedId(instanceId);
      setTimeout(() => setCopiedId((prev) => (prev === instanceId ? null : prev)), 2000);
    }
  }

  const webhookOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://seu-dominio.app';

  return (
    <div className="space-y-6">
      {actionBanner && <Toast message={actionBanner} onClose={() => setActionBanner('')} />}

      <PageHeader
        icon={<Bot className="h-[18px] w-[18px] stroke-[1.75]" />}
        iconTone="purple"
        title="Agentes IA & Funil Autônomo"
        subtitle="Monitoramento em tempo real das negociações pelo WhatsApp, memória isolada por lead e controle humano instantâneo."
        actions={
          <>
            <Button variant="secondary" onClick={() => setScreenshotModalOpen(true)}>
              <Camera className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Responder por print</span>
            </Button>

            <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
              <RefreshCw
                className={`h-4 w-4 stroke-[1.75] ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{refreshing ? 'Atualizando...' : 'Atualizar dados'}</span>
            </Button>

            {onNavigate && (
              <Button variant="primary" onClick={() => onNavigate('campaigns')}>
                <span>Criar campanha com IA</span>
                <ExternalLink className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              </Button>
            )}
          </>
        }
      />

      {/* Segmented Navigation + Filters */}
      <div className="flex flex-col gap-3 border-b border-[#E2E5EB] sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {[
            {
              id: 'sessions' as const,
              label: `Dashboard & Sessões (${sessions.length})`,
              icon: BarChart3,
            },
            {
              id: 'agents' as const,
              label: `Agentes & Preços (${agents.length})`,
              icon: Sliders,
            },
            {
              id: 'webhooks' as const,
              label: `Webhooks & Erros (${errorLogs.length})`,
              icon: Webhook,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`-mb-px inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 sm:px-4 py-2.5 text-xs sm:text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  active
                    ? 'border-[#090D16] font-semibold text-[#090D16] dark:border-white dark:text-white'
                    : 'border-transparent text-[#475569] hover:border-slate-300 hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span className="tabular-nums">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {subView === 'sessions' && (
          <div className="grid grid-cols-1 gap-2 pb-2 sm:flex sm:flex-wrap sm:items-center sm:pb-1.5">
            <Select
              aria-label="Filtrar indicadores por campanha"
              value={filterCampaignId}
              onChange={(e) => setFilterCampaignId(e.target.value)}
              className="w-full sm:w-auto sm:min-w-[175px] h-9 sm:h-8 text-xs"
            >
              <option value="all">Todas as campanhas</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  Campanha: {c.name}
                </option>
              ))}
            </Select>

            <Select
              aria-label="Filtrar indicadores por agente"
              value={filterAgentId}
              onChange={(e) => setFilterAgentId(e.target.value)}
              className="w-full sm:w-auto sm:min-w-[155px] h-9 sm:h-8 text-xs"
            >
              <option value="all">Todos os agentes</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  Agente: {a.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {/* WhatsApp Connection Banner */}
      <div className="space-y-3">
        {serverHealth.checked && !hasAnyConnectedInstance ? (
          <Alert
            variant="warning"
            title="WhatsApp desconectado"
            action={
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setScreenshotModalOpen(true)}
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Enviar print</span>
                </Button>
                {onNavigate && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => onNavigate('connections')}
                  >
                    Conectar WhatsApp
                  </Button>
                )}
              </>
            }
          >
            Conecte o QR Code na aba <strong>1. Conectar WhatsApp</strong> para respostas automáticas em tempo real, ou envie um print da conversa para o agente sugerir o que responder.
          </Alert>
        ) : (
          <Alert variant="success" title="WhatsApp conectado">
            Conexão ativa para receber mensagens em tempo real e acionar os agentes IA automaticamente.
          </Alert>
        )}

        {serverHealth.checked && !serverHealth.geminiConfigured && (
          <Alert variant="error" title="Chave de IA não configurada">
            Configure a variável <code className="font-mono">GEMINI_API_KEY</code> nas configurações do projeto e reinicie o servidor para gerar respostas automáticas.
          </Alert>
        )}
      </div>

      {/* Unified Split Action Control Strip (7/5 Asymmetric Workspace Bar) */}
      <div className="grid grid-cols-1 overflow-hidden rounded-[12px] border border-[#E2E5EB] bg-white divide-y lg:grid-cols-12 lg:divide-y-0 lg:divide-x divide-[#E2E5EB] dark:border-slate-800 dark:bg-[#101726] dark:divide-slate-800">
        {/* Left 7 Cols: Colocar agente em conversa sincronizada */}
        <div className="p-5 space-y-4 lg:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                Colocar agente em uma conversa sincronizada
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                Escolha qualquer conversa do seu WhatsApp conectado e ative um agente dentro dela.
              </p>
            </div>
            <MessageSquare className="h-4 w-4 shrink-0 text-[#7C3AED]" aria-hidden="true" />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Conversa"
              aria-label="Selecionar conversa do WhatsApp"
              value={selectedConversationPhone || availableConversations[0]?.phone || ''}
              onChange={(e) => setSelectedConversationPhone(e.target.value)}
              disabled={availableConversations.length === 0}
            >
              {availableConversations.length === 0 ? (
                <option value="">Nenhuma conversa sincronizada</option>
              ) : (
                availableConversations.map((c) => (
                  <option key={c.phone} value={c.phone}>
                    {c.leadName} ({formatPhoneDisplay(c.phone)})
                  </option>
                ))
              )}
            </Select>

            <Select
              label="Agente"
              aria-label="Selecionar agente para entrar na conversa"
              value={activationAgentId || agents[0]?.id || ''}
              onChange={(e) => setActivationAgentId(e.target.value)}
              disabled={agents.length === 0}
            >
              {agents.length === 0 ? (
                <option value="">Nenhum agente cadastrado</option>
              ) : (
                agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))
              )}
            </Select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              disabled={
                !onAgentEnterConversation ||
                enteringConversation ||
                availableConversations.length === 0
              }
              onClick={() => handleEnterSpecificConversation(true)}
            >
              <Send className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>{enteringConversation ? 'Enviando...' : 'Entrar e responder'}</span>
            </Button>

            <Button
              variant="secondary"
              disabled={
                !onAgentEnterConversation ||
                enteringConversation ||
                availableConversations.length === 0
              }
              onClick={() => handleEnterSpecificConversation(false)}
            >
              <Bot className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Entrar na conversa</span>
            </Button>
          </div>
        </div>

        {/* Right 5 Cols: Acionar IA em massa + Batch Pause/Resume */}
        <div className="flex flex-col justify-between gap-4 bg-[#F8F9FB] p-5 lg:col-span-5 dark:bg-[#0D1321]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                Acionar IA para quem já respondeu
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                Ativa o agente em contatos com retorno ({respondedContactsCount}) mesmo com campanha pausada.
              </p>
            </div>
            <Zap className="h-4 w-4 shrink-0 text-[#16A34A]" aria-hidden="true" />
          </div>

          <Select
            label="Agente responsável"
            aria-label="Agente para contatos que responderam"
            value={activationAgentId || agents[0]?.id || ''}
            onChange={(e) => setActivationAgentId(e.target.value)}
            disabled={agents.length === 0}
          >
            {agents.length === 0 ? (
              <option value="">Nenhum agente cadastrado</option>
            ) : (
              agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.companyName}
                </option>
              ))
            )}
          </Select>

          <div className="flex flex-wrap items-center gap-2">
            {onActivateResponded && (
              <Button
                variant="primary"
                className="flex-1 min-w-[200px]"
                disabled={activatingResponded || respondedContactsCount === 0}
                onClick={handleActivateAllResponded}
              >
                <Zap className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span className="tabular-nums">
                  {activatingResponded
                    ? 'Ativando e respondendo...'
                    : `Ativar p/ quem respondeu (${respondedContactsCount})`}
                </span>
              </Button>
            )}

            {onBulkSessionControl && activeSessionsCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('pause_all')}
              >
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">Pausar ({activeSessionsCount})</span>
              </Button>
            )}

            {onBulkSessionControl && pausedSessionsCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                disabled={bulkBusy}
                onClick={() => handleBulkAction('resume_all')}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">Reativar ({pausedSessionsCount})</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* VIEW 1: TELEMETRY MATRIX + HORIZONTAL FUNNEL + MASTER-DETAIL SPLIT WORKSPACE */}
      {subView === 'sessions' && (
        <div className="space-y-6">
          {/* 8-Cell Precision Telemetry Matrix */}
          <div className="grid grid-cols-2 overflow-hidden rounded-[12px] border border-[#E2E5EB] bg-white sm:grid-cols-4 divide-x divide-y divide-[#E2E5EB] dark:border-slate-800 dark:bg-[#101726] dark:divide-slate-800">
            {[
              {
                label: 'Mensagens enviadas',
                value: metrics.sentCount,
                sub: 'Disparos e respostas',
                badge: null,
              },
              {
                label: 'Respostas recebidas',
                value: metrics.repliesCount,
                sub: 'Retornos dos leads',
                badge: metrics.sentCount > 0 ? `↑ ${metrics.replyRate}%` : null,
              },
              {
                label: 'Conversas na IA',
                value: metrics.aiConversationsCount,
                sub: 'Sessões isoladas',
                badge: null,
              },
              {
                label: 'Leads interessados',
                value: metrics.interestedCount,
                sub: 'Em qualificação',
                badge: metrics.repliesCount > 0 ? `↑ ${metrics.interestRate}%` : null,
              },
              {
                label: 'Propostas enviadas',
                value: metrics.proposalsCount,
                sub: 'Ofertas e condições',
                badge: null,
              },
              {
                label: 'Em negociação',
                value: metrics.ongoingCount,
                sub: 'IA conduzindo agora',
                badge: null,
              },
              {
                label: 'Vendas concluídas',
                value: metrics.salesCompletedCount,
                sub: 'Fechamentos confirmados',
                badge: null,
              },
              {
                label: 'Taxa de conversão',
                value: `${metrics.conversionRate}%`,
                sub: 'Vendas / sessões IA',
                badge: null,
              },
            ].map((item) => (
              <div key={item.label} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs font-medium text-[#475569] dark:text-slate-400">
                    {item.label}
                  </span>
                  {item.badge && (
                    <span className="font-mono text-[11px] font-semibold tabular-nums text-[#16A34A] dark:text-emerald-400">
                      {item.badge}
                    </span>
                  )}
                </div>
                <p className="font-display text-2xl font-bold leading-none tracking-tight tabular-nums text-[#090D16] dark:text-white">
                  {item.value}
                </p>
                <p className="truncate text-[11px] text-[#64748B] dark:text-slate-500">
                  {item.sub}
                </p>
              </div>
            ))}
          </div>

          {/* Horizontal 5-Stage Pipeline Ribbon */}
          <Card padding="sm" className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#090D16] dark:text-white">
                  Funil de Conversão Comercial
                </h3>
              </div>
              <Badge variant="green">Conversão geral: {metrics.conversionRate}%</Badge>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              {funnelStages.map((stage) => (
                <div
                  key={stage.label}
                  className="rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] p-3 space-y-2 dark:border-slate-800 dark:bg-[#0D1321]"
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="font-medium text-[#475569] dark:text-slate-300 truncate">
                      {stage.label}
                    </span>
                    {stage.stepConversion !== null && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#16A34A] dark:text-emerald-400">
                        {stage.stepConversion}%
                      </span>
                    )}
                  </div>
                  <p className="font-display text-xl font-bold tabular-nums text-[#090D16] dark:text-white">
                    {stage.count}
                  </p>
                  <div className="h-1.5 w-full overflow-hidden rounded-[4px] bg-[#E2E5EB] dark:bg-slate-800">
                    <div
                      className={`h-full transition-all duration-150 ${stage.barColor}`}
                      style={{ width: `${stage.widthPercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Master-Detail Split Workspace (Left 5 Cols Sessions Directory + Right 7 Cols Live Inspector) */}
          {campaignAgentSessions.length === 0 ? (
            <EmptyState
              icon={<Bot className="h-6 w-6" />}
              title="Nenhuma negociação autônoma iniciada para este filtro"
              description='Crie ou execute uma campanha com a opção "Adicionar agente de IA" ativada, ou coloque um agente em uma conversa sincronizada acima.'
              action={
                onNavigate && (
                  <Button variant="primary" onClick={() => onNavigate('campaigns')}>
                    Criar campanha com IA
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
              {/* LEFT 5 COLS: Searchable Sessions Directory */}
              <Card padding="none" className="overflow-hidden xl:col-span-5">
                <div className="space-y-3 border-b border-[#E2E5EB] p-4 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#090D16] dark:text-white">
                      Sessões Ativas &amp; Histórico ({visibleSessions.length})
                    </h3>
                  </div>

                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      placeholder="Buscar lead, empresa ou número..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1 rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] p-0.5 dark:border-slate-700 dark:bg-[#0A0F1A]">
                    {[
                      { id: 'all' as const, label: 'Todas' },
                      { id: 'alerts' as const, label: `Alertas (${handoffAlertsCount})` },
                      { id: 'active' as const, label: 'Ativas' },
                      { id: 'human' as const, label: 'Humano' },
                      { id: 'converted' as const, label: 'Vendas' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSessionFilter(f.id)}
                        className={`cursor-pointer truncate rounded-[6px] px-1.5 py-1.5 sm:py-1 text-[11px] font-semibold transition-colors duration-150 tabular-nums ${
                          sessionFilter === f.id
                            ? 'bg-white text-[#090D16] shadow-2xs dark:bg-[#101726] dark:text-white'
                            : f.id === 'alerts' && handoffAlertsCount > 0
                              ? 'text-[#B45309] hover:text-[#92400E] dark:text-amber-300'
                              : 'text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {visibleSessions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#64748B] dark:text-slate-400">
                    Nenhuma sessão encontrada para os filtros selecionados.
                  </div>
                ) : (
                  <div className="max-h-[420px] xl:max-h-[680px] divide-y divide-[#E2E5EB] overflow-y-auto dark:divide-slate-800">
                    {visibleSessions.map((sess) => {
                      const isSelected = activeSession?.id === sess.id;
                      const isAlert = Boolean(
                        sess.handoffAlertActive &&
                          !sess.saleCompleted &&
                          sess.status !== 'closed' &&
                          sess.status !== 'opted_out'
                      );
                      const statusBadge = getSessionStatusBadge(sess);
                      const displayName = sess.companyName || sess.leadName;

                      return (
                        <div
                          key={sess.id}
                          onClick={() => {
                            setSelectedSessionId(sess.id);
                            if (typeof window !== 'undefined' && window.innerWidth < 1280) {
                              setTimeout(() => {
                                sessionInspectorRef.current?.scrollIntoView({
                                  behavior: 'smooth',
                                  block: 'start',
                                });
                              }, 60);
                            }
                          }}
                          className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 ${
                            isSelected
                              ? 'bg-[#090D16] text-white dark:bg-slate-800'
                              : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-xs font-semibold ${
                                isSelected
                                  ? 'bg-[#16A34A] text-white'
                                  : 'bg-[#F1F3F5] text-[#090D16] dark:bg-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {getInitials(displayName)}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <p
                                className={`truncate text-xs font-semibold ${
                                  isSelected ? 'text-white' : 'text-[#090D16] dark:text-white'
                                }`}
                              >
                                {displayName}
                              </p>
                              <p
                                className={`font-mono text-[11px] truncate ${
                                  isSelected ? 'text-slate-300' : 'text-[#64748B] dark:text-slate-400'
                                }`}
                              >
                                {formatPhoneDisplay(sess.phone)} · {sess.agentName || 'Agente IA'}
                              </p>
                              <div className="flex items-center gap-1.5 pt-0.5">
                                <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                                <span
                                  className={`text-[10px] font-mono tabular-nums ${
                                    isSelected ? 'text-slate-300' : 'text-[#64748B] dark:text-slate-400'
                                  }`}
                                >
                                  {sess.aiRepliesCount} resp.
                                </span>
                              </div>
                            </div>
                          </div>

                          <div
                            className="shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isAlert ? (
                              <Button
                                variant="primary"
                                size="xs"
                                disabled={controlBusyId === sess.id}
                                onClick={async () => {
                                  await handleControl(sess.id, 'takeover');
                                  if (onOpenInboxForPhone) {
                                    onOpenInboxForPhone(sess.phone);
                                  } else {
                                    onNavigate?.('inbox');
                                  }
                                }}
                              >
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Assumir</span>
                              </Button>
                            ) : (
                              <span
                                className={`font-mono text-[10px] tabular-nums ${
                                  isSelected ? 'text-slate-300' : 'text-[#64748B] dark:text-slate-400'
                                }`}
                              >
                                {formatDateTimeBR(sess.lastMessageAt)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* RIGHT 7 COLS: Sticky Session Inspector & Live Chat Transcript */}
              <div ref={sessionInspectorRef} className="xl:col-span-7 xl:sticky xl:top-20 scroll-mt-16">
                {activeSession && (
                  <Card padding="none" className="overflow-hidden">
                    <div className="space-y-4 border-b border-[#E2E5EB] bg-white p-5 dark:border-slate-800 dark:bg-[#101726]">
                      {activeSession.handoffAlertActive && (
                        <Alert
                          variant="warning"
                          icon={<BellRing className="h-4 w-4 stroke-[1.75]" />}
                          title="Sinal de Alerta — Interesse real detectado (IA não falou preço)"
                          action={
                            <>
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={controlBusyId === activeSession.id}
                                onClick={async () => {
                                  await handleControl(activeSession.id, 'takeover');
                                  if (onOpenInboxForPhone) {
                                    onOpenInboxForPhone(activeSession.phone);
                                  } else {
                                    onNavigate?.('inbox');
                                  }
                                }}
                              >
                                <UserCheck className="h-4 w-4" aria-hidden="true" />
                                <span>Tomar frente da venda</span>
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={controlBusyId === activeSession.id}
                                onClick={() => handleControl(activeSession.id, 'dismiss_alert')}
                              >
                                Dispensar
                              </Button>
                            </>
                          }
                        >
                          {activeSession.handoffAlertReason ||
                            'O cliente demonstrou interesse real. Assuma a conversa agora para apresentar os valores e fechar a venda.'}
                        </Alert>
                      )}

                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate font-display text-lg font-bold text-[#090D16] dark:text-white">
                              {activeSession.companyName || activeSession.leadName}
                            </h3>
                            <Badge variant={getSessionStatusBadge(activeSession).variant}>
                              {AI_SESSION_STATUS_LABELS[activeSession.status]}
                            </Badge>
                          </div>
                          <p className="text-xs text-[#475569] dark:text-slate-400">
                            Contato:{' '}
                            <strong className="font-semibold text-[#090D16] dark:text-slate-200">
                              {activeSession.leadName}
                            </strong>{' '}
                            ·{' '}
                            <span className="font-mono">
                              {formatPhoneDisplay(activeSession.phone)}
                            </span>{' '}
                            · Campanha:{' '}
                            <strong className="font-semibold text-[#090D16] dark:text-slate-200">
                              {activeSession.campaignName}
                            </strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {activeSession.status !== 'opted_out' && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={activeSession.status === 'active'}
                              disabled={controlBusyId === activeSession.id}
                              onClick={() =>
                                handleControl(
                                  activeSession.id,
                                  activeSession.status === 'active' ? 'pause' : 'resume'
                                )
                              }
                              className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-[8px] border px-3 text-xs font-medium transition-colors duration-150 disabled:opacity-50 ${
                                activeSession.status === 'active'
                                  ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534] dark:border-emerald-700/60 dark:bg-[#16A34A]/15 dark:text-emerald-300'
                                  : 'border-[#E2E5EB] bg-white text-[#475569] hover:bg-[#F8F9FB] dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-300'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-[2px] ${
                                  activeSession.status === 'active'
                                    ? 'bg-[#16A34A]'
                                    : 'bg-[#94A3B8]'
                                }`}
                                aria-hidden="true"
                              />
                              <span>Permitir agente tomar a frente</span>
                            </button>
                          )}

                          {onOpenLeadConfig && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                onOpenLeadConfig({
                                  leadId: activeSession.leadId,
                                  phone: activeSession.phone,
                                  leadName: activeSession.leadName,
                                  companyName: activeSession.companyName,
                                  initialTab: 'budget',
                                })
                              }
                            >
                              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Configurações</span>
                            </Button>
                          )}

                          {(onOpenInboxForPhone || onNavigate) && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                if (onOpenInboxForPhone) {
                                  onOpenInboxForPhone(activeSession.phone);
                                } else {
                                  onNavigate?.('inbox');
                                }
                              }}
                            >
                              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Abrir no Inbox</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Human Control Strip */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeSession.status === 'active' ? (
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={controlBusyId === activeSession.id}
                            onClick={() => handleControl(activeSession.id, 'pause')}
                          >
                            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Pausar agente</span>
                          </Button>
                        ) : (
                          activeSession.status !== 'opted_out' && (
                            <Button
                              variant="subtle"
                              size="xs"
                              disabled={controlBusyId === activeSession.id}
                              onClick={() => handleControl(activeSession.id, 'resume')}
                            >
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Reativar agente</span>
                            </Button>
                          )
                        )}

                        {activeSession.status !== 'human_takeover' && (
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={controlBusyId === activeSession.id}
                            onClick={() => handleControl(activeSession.id, 'takeover')}
                          >
                            <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Assumir manualmente</span>
                          </Button>
                        )}

                        {activeSession.status !== 'transferred' && (
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={controlBusyId === activeSession.id}
                            onClick={() => handleControl(activeSession.id, 'transfer')}
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Transferir p/ humano</span>
                          </Button>
                        )}

                        {activeSession.status !== 'closed' && (
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={controlBusyId === activeSession.id}
                            onClick={() => handleControl(activeSession.id, 'close')}
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Encerrar</span>
                          </Button>
                        )}

                        {onReplyNowSession &&
                          activeSession.status !== 'opted_out' &&
                          activeSession.status !== 'converted' && (
                            <Button
                              variant="primary"
                              size="xs"
                              disabled={controlBusyId === activeSession.id}
                              onClick={() => handleReplyNow(activeSession.id)}
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Responder agora c/ IA</span>
                            </Button>
                          )}

                        {!activeSession.saleCompleted && (
                          <Button
                            variant="subtle"
                            size="xs"
                            disabled={controlBusyId === activeSession.id}
                            onClick={() => handleControl(activeSession.id, 'mark_sale')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Marcar venda</span>
                          </Button>
                        )}
                      </div>

                      {/* Hairline Isolated Memory Matrix */}
                      <div className="grid grid-cols-1 overflow-hidden rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] divide-y sm:grid-cols-3 sm:divide-y-0 sm:divide-x divide-[#E2E5EB] text-xs dark:border-slate-800 dark:bg-[#0D1321] dark:divide-slate-800">
                        <div className="p-3 space-y-0.5">
                          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                            Agente &amp; Estado
                          </p>
                          <p className="truncate font-semibold text-[#090D16] dark:text-white">
                            {activeSession.agentName}
                          </p>
                          <p className="truncate font-medium text-[#7C3AED] dark:text-violet-400">
                            {activeSession.commercialState
                              ? AI_COMMERCIAL_STATE_LABELS[activeSession.commercialState] ||
                                activeSession.commercialState
                              : AI_SALES_STAGE_LABELS[activeSession.salesStage]}
                          </p>
                        </div>

                        <div className="p-3 space-y-0.5">
                          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                            Segmento &amp; Status
                          </p>
                          <p className="truncate font-semibold text-[#090D16] dark:text-white">
                            {activeSession.businessSegment || activeSessionLead?.role || 'Empresa'}
                          </p>
                          <p className="truncate text-[#475569] dark:text-slate-300">
                            {activeSession.commercialStatus || 'Em andamento'}
                          </p>
                        </div>

                        <div className="p-3 space-y-0.5">
                          <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                            Necessidades / Oferta
                          </p>
                          <p className="line-clamp-2 text-[#090D16] dark:text-slate-200">
                            {activeSession.presentedOffer ||
                              activeSession.identifiedNeeds ||
                              'Investigando necessidade na conversa'}
                          </p>
                        </div>
                      </div>

                      {activeSession.lastError && (
                        <Alert variant="error">
                          Último registro de erro: {activeSession.lastError}
                        </Alert>
                      )}
                    </div>

                    {/* Isolated Conversation History */}
                    <div className="max-h-[420px] space-y-3 overflow-y-auto bg-[#F8F9FB] p-5 dark:bg-[#0A0F1A]">
                      {activeSessionMessages.length === 0 ? (
                        <p className="py-8 text-center text-xs text-[#64748B] dark:text-slate-400">
                          Sem mensagens sincronizadas ainda para este número.
                        </p>
                      ) : (
                        activeSessionMessages.map((msg) => {
                          const isOut = msg.direction === 'outbound';
                          return (
                            <div
                              key={msg.id}
                              className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`max-w-[82%] space-y-1 rounded-[10px] border px-3.5 py-2.5 text-sm ${
                                  isOut
                                    ? 'border-[#BBF7D0] bg-[#DCFCE7]/85 text-[#090D16] dark:border-emerald-700/50 dark:bg-[#16A34A]/20 dark:text-slate-100'
                                    : 'border-[#E2E5EB] bg-white text-[#090D16] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-100'
                                }`}
                              >
                                <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                                <p
                                  className={`font-mono text-[11px] tabular-nums ${
                                    isOut
                                      ? 'text-[#166534]/80 dark:text-emerald-300/80'
                                      : 'text-[#64748B] dark:text-slate-400'
                                  }`}
                                >
                                  {isOut
                                    ? msg.aiAgentId
                                      ? 'Agente IA'
                                      : 'Campanha / Humano'
                                    : 'Lead'}{' '}
                                  · {formatDateTimeBR(msg.createdAt)}
                                </p>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </Card>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: AGENTS & REGISTERED PRICING CATALOG */}
      {subView === 'agents' && (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#090D16] dark:text-white">
                Agentes Cadastrados
              </h3>
              <Button variant="secondary" size="sm" onClick={() => loadAgentIntoEditor('new')}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Novo agente</span>
              </Button>
            </div>

            <div className="divide-y divide-[#E2E5EB] overflow-hidden rounded-[12px] border border-[#E2E5EB] bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#101726]">
              {agents.map((agent) => {
                const isSelected = editingAgentId === agent.id;
                return (
                  <div
                    key={agent.id}
                    className={`p-4 space-y-2.5 transition-colors ${
                      isSelected
                        ? 'bg-[#F8F9FB] dark:bg-slate-800/60'
                        : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => loadAgentIntoEditor(agent)}
                      className="w-full cursor-pointer space-y-1 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-[#090D16] dark:text-white">
                          {agent.name}
                        </p>
                        <Badge
                          variant={
                            agent.pausedManually
                              ? 'amber'
                              : agent.enabled
                                ? 'green'
                                : 'gray'
                          }
                        >
                          {agent.pausedManually
                            ? 'Pausado'
                            : agent.enabled
                              ? 'Ativo'
                              : 'Desativado'}
                        </Badge>
                      </div>
                      <p className="text-xs font-medium text-[#475569] dark:text-slate-300">
                        {agent.companyName}
                      </p>
                      <p className="line-clamp-2 text-xs text-[#64748B] dark:text-slate-400">
                        {agent.specialty}
                      </p>
                    </button>

                    {onToggleAgentPause && (
                      <div className="flex items-center justify-end pt-1">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void onToggleAgentPause(agent)}
                        >
                          {agent.pausedManually ? (
                            <>
                              <Play className="h-3 w-3" aria-hidden="true" />
                              <span>Retomar agente</span>
                            </>
                          ) : (
                            <>
                              <Pause className="h-3 w-3" aria-hidden="true" />
                              <span>Pausar agente</span>
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <Card className="lg:col-span-8">
            <form onSubmit={handleSaveAgent} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E5EB] pb-4 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-[#090D16] dark:text-white">
                    {editingAgentId === 'new'
                      ? 'Cadastrar Novo Agente de IA'
                      : `Editando: ${agentName}`}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#475569] dark:text-slate-400">
                    O agente qualifica o interesse sem mencionar preços ou valores ao cliente. Ao detectar interesse real, abre sinal de alerta para você tomar frente da venda.
                  </p>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#090D16] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={agentEnabled}
                    onChange={(e) => setAgentEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-[#E2E5EB] text-[#16A34A] focus:ring-[#16A34A]"
                  />
                  <span>Agente ativo para campanhas</span>
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Input
                  id="agent-name"
                  label="Nome do agente"
                  type="text"
                  required
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="Ex: Closer de Sites"
                />

                <Input
                  id="agent-company"
                  label="Empresa representada"
                  type="text"
                  required
                  value={agentCompany}
                  onChange={(e) => setAgentCompany(e.target.value)}
                  placeholder="Ex: Pixel Graphics"
                />
              </div>

              <Input
                id="agent-specialty"
                label="Especialidade comercial"
                type="text"
                required
                value={agentSpecialty}
                onChange={(e) => setAgentSpecialty(e.target.value)}
                placeholder="Ex: Venda consultiva de sites profissionais pela Pixel Graphics"
              />

              <Textarea
                id="agent-pricing"
                label="Escopo interno & referência comercial (o agente IA NÃO envia preços ao cliente — alerta você ao detectar interesse)"
                rows={7}
                required
                value={agentPricing}
                onChange={(e) => setAgentPricing(e.target.value)}
                placeholder="Descreva os serviços e escopos atendidos..."
                className="font-mono text-xs leading-relaxed"
              />

              <Textarea
                id="agent-guidelines"
                label="Instruções adicionais e restrições de abordagem"
                rows={4}
                value={agentGuidelines}
                onChange={(e) => setAgentGuidelines(e.target.value)}
                placeholder="Diretrizes da abordagem consultiva..."
                className="leading-relaxed"
              />

              {agentFeedback && <Alert variant="success">{agentFeedback}</Alert>}

              <div className="flex justify-end">
                <Button type="submit" variant="primary" disabled={savingAgent}>
                  <Save className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                  <span>{savingAgent ? 'Salvando...' : 'Salvar agente'}</span>
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* VIEW 3: WEBHOOKS & TECHNICAL ERROR LOGS */}
      {subView === 'webhooks' && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[#090D16] dark:text-white">
                Endpoints de Webhook por WhatsApp
              </h3>
              <p className="text-xs text-[#475569] dark:text-slate-400">
                Instâncias com Conexão Direta (QR Code) recebem respostas automaticamente no servidor. Se você usar Evolution API v2, WPPConnect ou Z-API externa, configure a URL abaixo no painel do gateway para ativar o agente IA em tempo real:
              </p>
            </div>

            {instances.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Nenhum WhatsApp cadastrado ainda. Conecte uma instância em &quot;1. Conectar WhatsApp&quot;.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E5EB] overflow-hidden rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0D1321]">
                {instances.map((inst) => {
                  const hookUrl = `${webhookOrigin}/api/webhook/whatsapp/${inst.id}`;
                  const isCopied = copiedId === inst.id;
                  return (
                    <div
                      key={inst.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                    >
                      <div className="w-full sm:w-auto sm:flex-1 min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                          {inst.name}{' '}
                          <span className="font-normal text-[#64748B] dark:text-slate-400">
                            ({inst.engine === 'baileys_native' ? 'Automático no servidor' : inst.engine})
                          </span>
                        </p>
                        <p className="truncate font-mono text-xs text-[#475569] dark:text-slate-300">
                          {hookUrl}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleCopyWebhook(inst.id, hookUrl)}
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copiar Webhook</span>
                          </>
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}

            <Alert variant="info" title="Proteções ativas no processamento assíncrono">
              Deduplicação por ID de mensagem para evitar respostas repetidas · Lock por lead para não misturar sessões · Respeito automático a pedidos de descadastramento (LGPD) · Bloqueio de envio ao atingir limite diário do plano ou da instância.
            </Alert>
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#090D16] dark:text-white">
                Registro de Erros dos Agentes IA
              </h3>
              <Badge variant={errorLogs.length > 0 ? 'red' : 'gray'}>
                {errorLogs.length} registro(s)
              </Badge>
            </div>

            {errorLogs.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Nenhum erro registrado até o momento.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E5EB] overflow-hidden rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0D1321]">
                {errorLogs.map((errLog) => (
                  <div key={errLog.id} className="space-y-1 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="red">{errLog.errorType}</Badge>
                      <span className="font-mono text-[#64748B] dark:text-slate-400">
                        {formatPhoneDisplay(errLog.phone)} · {formatDateTimeBR(errLog.createdAt)}
                      </span>
                    </div>
                    <p className="text-[#090D16] dark:text-slate-200">{errLog.errorMessage}</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      <ScreenshotReplyModal
        open={screenshotModalOpen}
        onClose={() => setScreenshotModalOpen(false)}
        agents={agents}
        context={
          activeSession
            ? {
                phone: activeSession.phone,
                leadId: activeSession.leadId,
                leadName: activeSession.leadName,
                companyName: activeSession.companyName,
                preferredAgentId: activeSession.agentId || activationAgentId,
              }
            : { preferredAgentId: activationAgentId }
        }
      />
    </div>
  );
}
