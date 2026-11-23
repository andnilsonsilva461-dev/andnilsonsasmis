import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Search,
  Send,
  ArrowUpRight,
  Bot,
  Pause,
  Play,
  UserCheck,
  ArrowRightLeft,
  XCircle,
  CheckCircle2,
  BellRing,
  Sliders,
  RefreshCw,
  Sparkles,
  Camera,
  ChevronLeft,
} from 'lucide-react';
import { ScreenshotReplyModal } from './ScreenshotReplyModal';
import { Alert, Badge, Button, Card, EmptyState, PageHeader, Select } from './ui';
import {
  AI_COMMERCIAL_STATE_LABELS,
  AI_SALES_STAGE_LABELS,
  AI_SESSION_STATUS_LABELS,
  STAGE_LABELS,
  toTimestampMs,
  type AIAgent,
  type AILeadSession,
  type AISessionControlAction,
  type Lead,
  type LeadStage,
  type MessageLog,
  type WhatsAppInstance,
  type WorkspaceTab,
} from '../types';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';

interface InboxTabProps {
  messages: MessageLog[];
  leads: Lead[];
  instances: WhatsAppInstance[];
  aiAgents?: AIAgent[];
  aiLeadSessions?: AILeadSession[];
  initialSelectedPhone?: string | null;
  onClearInitialPhone?: () => void;
  onNavigate?: (tab: WorkspaceTab) => void;
  onUpdateLeadStage?: (lead: Lead, stage: LeadStage) => Promise<void>;
  onSessionControl?: (sessionId: string, action: AISessionControlAction) => Promise<void>;
  onManualHumanReply?: (phone: string) => Promise<void>;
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
  onSyncInbox?: () => Promise<void>;
  onOpenLeadConfig?: (target: {
    leadId: string;
    phone: string;
    leadName: string;
    companyName?: string;
    initialTab?: 'budget' | 'history';
  }) => void;
  onSendReply: (params: {
    instance: WhatsAppInstance;
    phone: string;
    leadId: string;
    leadName: string;
    text: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

interface ThreadSummary {
  phone: string;
  leadId: string;
  leadName: string;
  matchedLead?: Lead;
  lastMessage: string;
  lastDirection: MessageLog['direction'];
  lastTimestampMs: number;
  instanceId: string;
  items: MessageLog[];
}

function formatMessageTime(ts: MessageLog['createdAt']): string {
  const ms = toTimestampMs(ts);
  if (!ms) return '';
  return new Date(ms).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'C';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

export function InboxTab({
  messages,
  leads,
  instances,
  aiAgents = [],
  aiLeadSessions = [],
  initialSelectedPhone,
  onClearInitialPhone,
  onNavigate,
  onUpdateLeadStage,
  onSessionControl,
  onManualHumanReply,
  onAgentEnterConversation,
  onSyncInbox,
  onOpenLeadConfig,
  onSendReply,
}: InboxTabProps) {
  const connectedInstances = instances.filter((i) => i.status === 'connected');
  const [search, setSearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'inbound' | 'outbound' | 'alerts'>('all');

  const alertPhonesSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of aiLeadSessions) {
      if (
        (s.handoffAlertActive || s.status === 'awaiting_authorization') &&
        !s.saleCompleted &&
        s.status !== 'closed' &&
        s.status !== 'opted_out'
      ) {
        set.add(normalizePhoneBR(s.phone));
      }
    }
    return set;
  }, [aiLeadSessions]);

  const threads = useMemo(() => {
    const map = new Map<string, ThreadSummary>();
    const chronological = [...messages].sort((a, b) => {
      const ta = toTimestampMs(a.createdAt);
      const tb = toTimestampMs(b.createdAt);
      return ta - tb;
    });

    for (const msg of chronological) {
      const key = normalizePhoneBR(msg.phone);
      if (!key) continue;
      const matchedLead = leads.find((l) => normalizePhoneBR(l.phone) === key);
      const hasNamedMsg = Boolean(msg.leadName && msg.leadName.replace(/\D/g, '') !== key);
      const msgMs = toTimestampMs(msg.createdAt);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          phone: key,
          leadId: matchedLead?.id || msg.leadId || 'direct',
          leadName: matchedLead?.name || (hasNamedMsg ? msg.leadName : '') || formatPhoneDisplay(key),
          matchedLead,
          lastMessage: msg.body,
          lastDirection: msg.direction,
          lastTimestampMs: msgMs,
          instanceId: msg.instanceId,
          items: [msg],
        });
      } else {
        existing.items.push(msg);
        existing.lastMessage = msg.body;
        existing.lastDirection = msg.direction;
        existing.lastTimestampMs = msgMs;
        existing.instanceId = msg.instanceId;
        if (matchedLead) {
          existing.matchedLead = matchedLead;
          existing.leadName = matchedLead.name;
        } else if (hasNamedMsg && existing.leadName === formatPhoneDisplay(key)) {
          existing.leadName = msg.leadName;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastTimestampMs - a.lastTimestampMs);
  }, [messages, leads]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (directionFilter === 'alerts' && !alertPhonesSet.has(normalizePhoneBR(t.phone))) {
        return false;
      }
      if (
        (directionFilter === 'inbound' || directionFilter === 'outbound') &&
        t.lastDirection !== directionFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.leadName.toLowerCase().includes(q) ||
        t.phone.includes(q) ||
        t.lastMessage.toLowerCase().includes(q)
      );
    });
  }, [threads, search, directionFilter, alertPhonesSet]);

  const [selectedPhone, setSelectedPhone] = useState<string>(threads[0]?.phone || '');

  useEffect(() => {
    if (initialSelectedPhone) {
      setSelectedPhone(normalizePhoneBR(initialSelectedPhone));
      setDirectionFilter('all');
      setMobilePane('chat');
      onClearInitialPhone?.();
    }
  }, [initialSelectedPhone, onClearInitialPhone]);

  const [replyText, setReplyText] = useState('');
  const [selectedInstanceId, setSelectedInstanceId] = useState<string>(
    connectedInstances[0]?.id || instances[0]?.id || ''
  );
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState('');

  const activeThread =
    filteredThreads.find((t) => t.phone === selectedPhone) ||
    threads.find((t) => t.phone === selectedPhone) ||
    filteredThreads[0] ||
    threads[0] ||
    null;

  const activeSession = useMemo(() => {
    if (!activeThread) return null;
    const targetKey = normalizePhoneBR(activeThread.phone);
    return aiLeadSessions.find((s) => normalizePhoneBR(s.phone) === targetKey) || null;
  }, [activeThread, aiLeadSessions]);

  const sessionsByPhone = useMemo(() => {
    const map = new Map<string, AILeadSession>();
    for (const s of aiLeadSessions) {
      map.set(normalizePhoneBR(s.phone), s);
    }
    return map;
  }, [aiLeadSessions]);

  const [controlBusy, setControlBusy] = useState(false);
  const [enteringAgent, setEnteringAgent] = useState(false);
  const [syncingInbox, setSyncingInbox] = useState(false);
  const [screenshotModalOpen, setScreenshotModalOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'chat' | 'info'>(() =>
    initialSelectedPhone ? 'chat' : 'list'
  );
  const [chosenAgentId, setChosenAgentId] = useState<string>(
    aiAgents.find((a) => a.enabled)?.id || aiAgents[0]?.id || ''
  );
  const [agentActionFeedback, setAgentActionFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeSession?.agentId) {
      setChosenAgentId(activeSession.agentId);
    } else if (!chosenAgentId && aiAgents.length > 0) {
      setChosenAgentId(aiAgents.find((a) => a.enabled)?.id || aiAgents[0].id);
    }
    setAgentActionFeedback(null);
  }, [activeThread?.phone, activeSession?.agentId, aiAgents]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.phone, activeThread?.items.length]);

  async function handleControlClick(action: AISessionControlAction) {
    if (!activeSession || !onSessionControl) return;
    setControlBusy(true);
    try {
      await onSessionControl(activeSession.id, action);
    } finally {
      setControlBusy(false);
    }
  }

  async function handleEnterConversation(replyNow: boolean) {
    if (!activeThread || !onAgentEnterConversation) return;
    const targetAgentId = chosenAgentId || aiAgents.find((a) => a.enabled)?.id || aiAgents[0]?.id;
    if (!targetAgentId) {
      setAgentActionFeedback({
        ok: false,
        text: 'Cadastre um agente na aba Agentes IA antes de colocá-lo em uma conversa.',
      });
      return;
    }

    setEnteringAgent(true);
    setAgentActionFeedback(null);
    try {
      const res = await onAgentEnterConversation({
        phone: activeThread.phone,
        agentId: targetAgentId,
        instanceId: selectedInstanceId || activeThread.instanceId || connectedInstances[0]?.id,
        leadId: activeThread.leadId,
        leadName: activeThread.leadName,
        replyNow,
      });
      setAgentActionFeedback({
        ok: res.ok && !res.replyError,
        text: res.replyError || res.message,
      });
    } finally {
      setEnteringAgent(false);
    }
  }

  async function handleManualSync() {
    if (!onSyncInbox) return;
    setSyncingInbox(true);
    try {
      await onSyncInbox();
    } finally {
      setSyncingInbox(false);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyText.trim()) return;
    setReplyError('');

    const inst =
      instances.find((i) => i.id === (selectedInstanceId || activeThread.instanceId)) ||
      connectedInstances[0];

    if (!inst) {
      setReplyError('Conecte um WhatsApp na aba Conectar WhatsApp antes de responder.');
      return;
    }

    setSending(true);
    try {
      if (activeSession?.status === 'active' && onManualHumanReply) {
        await onManualHumanReply(activeThread.phone).catch(() => {});
      }

      const res = await onSendReply({
        instance: inst,
        phone: activeThread.phone,
        leadId: activeThread.leadId,
        leadName: activeThread.leadName,
        text: replyText.trim(),
      });
      if (res.ok) {
        setReplyText('');
      } else {
        setReplyError(res.error || 'Falha ao enviar resposta.');
      }
    } finally {
      setSending(false);
    }
  }

  const sessionStatusVariant = (status: AILeadSession['status']) => {
    if (status === 'active') return 'green' as const;
    if (status === 'awaiting_authorization') return 'amber' as const;
    if (status === 'human_takeover' || status === 'transferred') return 'blue' as const;
    if (status === 'closed') return 'darkGreen' as const;
    return 'gray' as const;
  };

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<MessageSquare className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        title="Conversas (Inbox)"
        subtitle="Central de mensagens sincronizada em tempo real com seu WhatsApp conectado e copiloto de agentes IA."
        actions={
          <>
            {onSyncInbox && (
              <Button variant="secondary" onClick={handleManualSync} disabled={syncingInbox}>
                <RefreshCw
                  className={`h-4 w-4 stroke-[1.75] ${syncingInbox ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{syncingInbox ? 'Sincronizando...' : 'Sincronizar WhatsApp'}</span>
              </Button>
            )}

            <Button variant="secondary" onClick={() => setScreenshotModalOpen(true)}>
              <Camera className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Enviar print (WhatsApp caiu)</span>
            </Button>

            {connectedInstances.length === 0 && onNavigate && (
              <Button variant="primary" onClick={() => onNavigate('connections')}>
                <span>Conectar WhatsApp</span>
                <ArrowUpRight className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              </Button>
            )}
          </>
        }
      />

      {connectedInstances.length === 0 && (
        <Alert
          variant="warning"
          title="WhatsApp desconectado no momento"
          action={
            onNavigate ? (
              <Button variant="primary" size="sm" onClick={() => onNavigate('connections')}>
                Conectar WhatsApp
              </Button>
            ) : undefined
          }
        >
          Você ainda pode analisar prints recebidos usando o botão &quot;Enviar print&quot; para o agente sugerir sua resposta.
        </Alert>
      )}

      {threads.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-6 w-6 stroke-[1.75]" aria-hidden="true" />}
          title="Nenhuma conversa registrada ainda"
          description="Assim que você disparar uma campanha ou receber uma mensagem no WhatsApp conectado, as conversas aparecerão aqui. Se o WhatsApp caiu, envie um print do que o cliente disse para o agente gerar sua resposta."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Button variant="secondary" onClick={() => setScreenshotModalOpen(true)}>
                <Camera className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span>Enviar print do cliente</span>
              </Button>
              {onNavigate && (
                <Button
                  variant="primary"
                  onClick={() => onNavigate(connectedInstances.length === 0 ? 'connections' : 'campaigns')}
                >
                  <span>
                    {connectedInstances.length === 0 ? 'Passo 1: Conectar WhatsApp' : 'Passo 3: Criar campanha'}
                  </span>
                  <ArrowUpRight className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                </Button>
              )}
            </div>
          }
        />
      ) : (
        /* 3-Pane Studio Workspace: Thread List (3) + Chat Stream (6) + AI & Lead Context Rail (3) */
        <Card padding="none" className="grid grid-cols-1 lg:grid-cols-12 overflow-hidden min-h-[540px] lg:min-h-[680px]">
          {/* Mobile Pane Switcher (< lg) */}
          <div className="lg:hidden grid grid-cols-3 gap-1 border-b border-[#E2E5EB] bg-[#F8F9FB] p-1.5 dark:border-slate-800 dark:bg-[#0D1321]">
            <button
              type="button"
              onClick={() => setMobilePane('list')}
              className={`min-h-[38px] cursor-pointer rounded-[6px] px-2 text-xs font-semibold transition-colors tabular-nums ${
                mobilePane === 'list'
                  ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                  : 'text-[#475569] hover:text-[#090D16] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Conversas ({filteredThreads.length})
            </button>
            <button
              type="button"
              disabled={!activeThread}
              onClick={() => setMobilePane('chat')}
              className={`min-h-[38px] cursor-pointer rounded-[6px] px-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                mobilePane === 'chat'
                  ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                  : 'text-[#475569] hover:text-[#090D16] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              disabled={!activeThread}
              onClick={() => setMobilePane('info')}
              className={`min-h-[38px] cursor-pointer rounded-[6px] px-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                mobilePane === 'info'
                  ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                  : 'text-[#475569] hover:text-[#090D16] dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              Agente IA
            </button>
          </div>

          {/* PANE 1: Thread Directory */}
          <div
            className={`${
              mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
            } lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[#E2E5EB] dark:border-slate-800 flex-col max-h-[72dvh] lg:max-h-[720px] bg-white dark:bg-[#101726]`}
          >
            <div className="p-3 border-b border-[#E2E5EB] dark:border-slate-800 space-y-2.5 shrink-0">
              <div className="relative">
                <Search
                  className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Buscar contato ou número..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 w-full rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] pl-9 pr-3 text-xs text-[#090D16] placeholder:text-[#94A3B8] focus:border-[#16A34A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#16A34A]/15 dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-100 dark:placeholder:text-slate-500"
                />
              </div>

              <div className="grid grid-cols-4 gap-1 rounded-[8px] bg-[#F3F4F6] dark:bg-[#0A0F1A] p-0.5 border border-[#E2E5EB] dark:border-slate-800">
                {[
                  { id: 'all' as const, label: 'Todas' },
                  { id: 'alerts' as const, label: `Alertas (${alertPhonesSet.size})` },
                  { id: 'inbound' as const, label: 'Resp.' },
                  { id: 'outbound' as const, label: 'Env.' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDirectionFilter(f.id)}
                    className={`rounded-[6px] py-1 text-[11px] font-semibold transition-colors duration-150 cursor-pointer truncate px-1 tabular-nums ${
                      directionFilter === f.id
                        ? 'bg-white text-[#090D16] shadow-2xs dark:bg-[#101726] dark:text-white'
                        : f.id === 'alerts' && alertPhonesSet.size > 0
                          ? 'text-[#B45309] hover:text-[#92400E] dark:text-amber-300'
                          : 'text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 divide-y divide-[#E2E5EB] dark:divide-slate-800 overflow-y-auto">
              {filteredThreads.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#64748B] dark:text-slate-400">
                  Nenhuma conversa encontrada para este filtro.
                </p>
              ) : (
                filteredThreads.map((thread) => {
                  const isSelected = activeThread?.phone === thread.phone;
                  const normalizedPhone = normalizePhoneBR(thread.phone);
                  const hasAlert = alertPhonesSet.has(normalizedPhone);
                  const threadSession = sessionsByPhone.get(normalizedPhone);
                  const hasActiveAgent = threadSession?.status === 'active';

                  return (
                    <button
                      key={thread.phone}
                      type="button"
                      onClick={() => {
                        setSelectedPhone(thread.phone);
                        setMobilePane('chat');
                      }}
                      className={`w-full text-left px-3.5 py-3 transition-colors duration-150 cursor-pointer flex items-start gap-2.5 ${
                        isSelected
                          ? 'bg-[#090D16] text-white dark:bg-slate-800'
                          : hasAlert
                            ? 'bg-[#FEF3C7]/40 hover:bg-[#FEF3C7]/70 dark:bg-amber-950/20'
                            : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-xs font-semibold ${
                          isSelected
                            ? 'bg-[#16A34A] text-white'
                            : hasActiveAgent
                              ? 'bg-[#EDE9FE] text-[#6D28D9] dark:bg-violet-500/20 dark:text-violet-300'
                              : 'bg-[#F1F3F5] text-[#475569] dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {getInitials(thread.leadName)}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`text-xs font-semibold truncate ${
                              isSelected ? 'text-white' : 'text-[#090D16] dark:text-white'
                            }`}
                          >
                            {thread.leadName}
                          </p>
                          <span
                            className={`text-[10px] font-mono tabular-nums shrink-0 ${
                              isSelected ? 'text-slate-300' : 'text-[#64748B] dark:text-slate-400'
                            }`}
                          >
                            {formatMessageTime(thread.items[thread.items.length - 1]?.createdAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <p
                            className={`font-mono text-[11px] truncate ${
                              isSelected ? 'text-slate-300' : 'text-[#64748B] dark:text-slate-400'
                            }`}
                          >
                            {formatPhoneDisplay(thread.phone)}
                          </p>
                          {hasAlert ? (
                            <span className="text-[10px] font-bold uppercase text-amber-500 shrink-0">
                              Alerta
                            </span>
                          ) : hasActiveAgent ? (
                            <span
                              className={`text-[10px] font-bold uppercase shrink-0 ${
                                isSelected ? 'text-emerald-300' : 'text-[#7C3AED] dark:text-violet-300'
                              }`}
                            >
                              IA
                            </span>
                          ) : null}
                        </div>

                        <p
                          className={`text-xs truncate ${
                            isSelected ? 'text-slate-300' : 'text-[#475569] dark:text-slate-400'
                          }`}
                        >
                          {thread.lastMessage}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* PANE 2: Full-Height Live Chat Stream */}
          {activeThread && (
            <div
              className={`${
                mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'
              } lg:col-span-8 xl:col-span-6 flex-col justify-between h-[72dvh] lg:h-auto lg:max-h-[720px] bg-[#F8F9FB] dark:bg-[#0A0F1A] xl:border-r border-[#E2E5EB] dark:border-slate-800`}
            >
              {/* Clean Minimal Conversation Header */}
              <div className="border-b border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] px-3 sm:px-4 py-3 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    aria-label="Voltar para lista de conversas"
                    className="lg:hidden inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] text-[#090D16] dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#DCFCE7] text-xs font-bold text-[#166534] dark:bg-[#16A34A]/20 dark:text-emerald-300">
                    {getInitials(activeThread.leadName)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#090D16] dark:text-white truncate">
                      {activeThread.leadName}
                    </p>
                    <p className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                      {formatPhoneDisplay(activeThread.phone)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {activeSession ? (
                    <Badge variant={sessionStatusVariant(activeSession.status)}>
                      <Bot className="h-3 w-3" aria-hidden="true" />
                      <span className="max-w-[110px] sm:max-w-none truncate">
                        {AI_SESSION_STATUS_LABELS[activeSession.status]}
                      </span>
                    </Badge>
                  ) : (
                    <Badge variant="gray">Sem IA</Badge>
                  )}
                </div>
              </div>

              {activeSession && activeSession.handoffAlertActive && (
                <div className="border-b border-[#FCD34D] bg-[#FEF3C7]/80 dark:bg-amber-950/40 dark:border-amber-700/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1 text-xs">
                    <BellRing className="h-4 w-4 text-[#D97706] shrink-0" aria-hidden="true" />
                    <span className="font-semibold text-[#92400E] dark:text-amber-200 truncate">
                      {activeSession.handoffAlertReason ||
                        'Interesse real detectado — pronto para proposta comercial.'}
                    </span>
                  </div>
                  {onSessionControl && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="primary"
                        size="xs"
                        disabled={controlBusy}
                        onClick={() => handleControlClick('takeover')}
                      >
                        Tomar frente
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={controlBusy}
                        onClick={() => handleControlClick('dismiss_alert')}
                      >
                        Dispensar
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {/* Messages Stream */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                {activeThread.items.map((item) => {
                  const isOut = item.direction === 'outbound';
                  const timeLabel = formatMessageTime(item.createdAt);
                  return (
                    <div
                      key={item.id}
                      className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-[10px] px-3.5 py-2.5 text-sm space-y-1 border ${
                          isOut
                            ? 'bg-[#DCFCE7]/85 text-[#090D16] border-[#BBF7D0] dark:bg-[#16A34A]/20 dark:text-white dark:border-emerald-700/50'
                            : 'bg-white text-[#090D16] border-[#E2E5EB] dark:bg-[#101726] dark:text-slate-100 dark:border-slate-800'
                        }`}
                      >
                        <p className="whitespace-pre-wrap leading-relaxed">{item.body}</p>
                        <p
                          className={`text-[11px] font-medium flex items-center justify-between gap-3 ${
                            isOut
                              ? 'text-[#166534] dark:text-emerald-300'
                              : 'text-[#64748B] dark:text-slate-400'
                          }`}
                        >
                          <span>
                            {item.status === 'failed'
                              ? `Falha: ${item.errorMessage}`
                              : isOut
                                ? item.aiAgentId
                                  ? 'Enviada pela IA'
                                  : 'Enviada'
                                : 'Recebida'}
                          </span>
                          {timeLabel && (
                            <span className="font-mono tabular-nums opacity-85">{timeLabel}</span>
                          )}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply Composer */}
              <form
                onSubmit={handleSend}
                className="border-t border-[#E2E5EB] dark:border-slate-800 p-3.5 bg-white dark:bg-[#101726] space-y-2 shrink-0"
              >
                {replyError && (
                  <p role="alert" className="text-xs font-medium text-[#DC2626] dark:text-red-400">
                    {replyError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => setScreenshotModalOpen(true)}
                    title="Enviar print caso o WhatsApp esteja fora do ar"
                    className="h-10 sm:h-9 px-2.5 sm:px-3.5 shrink-0"
                  >
                    <Camera className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                    <span className="hidden sm:inline">Print</span>
                  </Button>
                  <input
                    type="text"
                    placeholder="Escreva uma resposta..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="h-10 sm:h-9 flex-1 min-w-0 rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] px-3 text-sm text-[#090D16] placeholder:text-[#94A3B8] focus:border-[#16A34A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#16A34A]/15 dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={sending || !replyText.trim()}
                    className="h-10 sm:h-9 shrink-0"
                  >
                    <Send className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                    <span className="hidden xs:inline sm:inline">{sending ? 'Enviando...' : 'Enviar'}</span>
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* PANE 3: Dedicated Right Context & AI Copilot Inspector */}
          {activeThread && (
            <div
              className={`${
                mobilePane === 'info' ? 'flex' : 'hidden lg:flex'
              } lg:col-span-12 xl:col-span-3 border-t xl:border-t-0 border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] flex-col divide-y divide-[#E2E5EB] dark:divide-slate-800 overflow-y-auto max-h-[75dvh] lg:max-h-[720px]`}
            >
              {/* Lead Stage & Sending Instance */}
              <div className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  Canal &amp; Funil
                </p>

                {activeThread.matchedLead && onUpdateLeadStage && (
                  <Select
                    label="Estágio do Lead"
                    aria-label={`Alterar estágio de ${activeThread.leadName}`}
                    value={activeThread.matchedLead.stage}
                    onChange={(e) =>
                      onUpdateLeadStage(activeThread.matchedLead!, e.target.value as LeadStage)
                    }
                    className="text-xs font-medium"
                  >
                    {(Object.keys(STAGE_LABELS) as LeadStage[]).map((st) => (
                      <option key={st} value={st}>
                        {STAGE_LABELS[st]}
                      </option>
                    ))}
                  </Select>
                )}

                <Select
                  label="WhatsApp de envio"
                  aria-label="Selecionar WhatsApp para responder"
                  value={selectedInstanceId || activeThread.instanceId}
                  onChange={(e) => setSelectedInstanceId(e.target.value)}
                  className="text-xs font-medium"
                >
                  {instances.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.name} ({inst.status === 'connected' ? 'Online' : 'Offline'})
                    </option>
                  ))}
                </Select>

                {onOpenLeadConfig && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    onClick={() =>
                      onOpenLeadConfig({
                        leadId: activeThread.leadId === 'direct' ? '' : activeThread.leadId,
                        phone: activeThread.phone,
                        leadName: activeThread.leadName,
                        companyName:
                          activeThread.matchedLead?.company || activeSession?.companyName,
                        initialTab: 'budget',
                      })
                    }
                  >
                    <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Orçamento &amp; Regras IA</span>
                  </Button>
                )}
              </div>

              {/* AI Agent Entry Control */}
              {onAgentEnterConversation && activeSession?.status !== 'opted_out' && (
                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                      Agente IA na Conversa
                    </p>
                    <Bot className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                  </div>

                  {aiAgents.length === 0 ? (
                    <div className="space-y-2 text-xs">
                      <p className="text-[#64748B] dark:text-slate-400">
                        Nenhum agente cadastrado para entrar nesta conversa.
                      </p>
                      {onNavigate && (
                        <Button
                          variant="primary"
                          size="sm"
                          className="w-full"
                          onClick={() => onNavigate('ai_agents')}
                        >
                          Criar agente IA
                        </Button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <Select
                        id="inbox-agent-select"
                        aria-label="Escolher agente IA"
                        value={chosenAgentId || aiAgents[0]?.id || ''}
                        onChange={(e) => setChosenAgentId(e.target.value)}
                        className="text-xs"
                      >
                        {aiAgents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.name} — {agent.companyName}
                          </option>
                        ))}
                      </Select>

                      <Button
                        variant="primary"
                        size="sm"
                        className="w-full"
                        disabled={enteringAgent}
                        onClick={() => handleEnterConversation(true)}
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {enteringAgent
                            ? 'Respondendo...'
                            : activeSession?.status === 'active' &&
                                chosenAgentId === activeSession.agentId
                              ? 'Responder agora com IA'
                              : 'Entrar e responder agora'}
                        </span>
                      </Button>

                      {(!activeSession ||
                        activeSession.status !== 'active' ||
                        chosenAgentId !== activeSession.agentId) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="w-full"
                          disabled={enteringAgent}
                          onClick={() => handleEnterConversation(false)}
                        >
                          <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {enteringAgent
                              ? 'Ativando...'
                              : activeSession?.status === 'active'
                                ? 'Trocar agente'
                                : 'Entrar na conversa'}
                          </span>
                        </Button>
                      )}
                    </div>
                  )}

                  {agentActionFeedback && (
                    <Alert variant={agentActionFeedback.ok ? 'success' : 'error'}>
                      {agentActionFeedback.text}
                    </Alert>
                  )}
                </div>
              )}

              {/* Active Session Controls & Lead Memory */}
              {activeSession && (
                <div className="p-4 space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                    Controle da Sessão IA
                  </p>

                  {onSessionControl && activeSession.status !== 'opted_out' && (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={activeSession.status === 'active'}
                      disabled={controlBusy}
                      onClick={() =>
                        handleControlClick(
                          activeSession.status === 'active' ? 'pause' : 'resume'
                        )
                      }
                      className={`flex w-full items-center justify-between rounded-[8px] border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                        activeSession.status === 'active'
                          ? 'border-[#BBF7D0] bg-[#DCFCE7]/70 text-[#166534] dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-[#E2E5EB] bg-[#F8F9FB] text-[#475569] dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-300'
                      }`}
                    >
                      <span>Agente autônomo</span>
                      <span>{activeSession.status === 'active' ? 'Ativo' : 'Pausado'}</span>
                    </button>
                  )}

                  {onSessionControl && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {activeSession.status === 'active' ? (
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={controlBusy}
                          onClick={() => handleControlClick('pause')}
                        >
                          <Pause className="h-3 w-3" aria-hidden="true" />
                          <span>Pausar</span>
                        </Button>
                      ) : (
                        activeSession.status !== 'opted_out' && (
                          <Button
                            variant="subtle"
                            size="xs"
                            disabled={controlBusy}
                            onClick={() => handleControlClick('resume')}
                          >
                            <Play className="h-3 w-3" aria-hidden="true" />
                            <span>Reativar</span>
                          </Button>
                        )
                      )}
                      {activeSession.status !== 'human_takeover' && (
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={controlBusy}
                          onClick={() => handleControlClick('takeover')}
                        >
                          <UserCheck className="h-3 w-3" aria-hidden="true" />
                          <span>Assumir</span>
                        </Button>
                      )}
                      {activeSession.status !== 'transferred' && (
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={controlBusy}
                          onClick={() => handleControlClick('transfer')}
                        >
                          <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
                          <span>Transferir</span>
                        </Button>
                      )}
                      {activeSession.status !== 'closed' && (
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={controlBusy}
                          onClick={() => handleControlClick('close')}
                        >
                          <XCircle className="h-3 w-3" aria-hidden="true" />
                          <span>Encerrar</span>
                        </Button>
                      )}
                      {!activeSession.saleCompleted && (
                        <Button
                          variant="subtle"
                          size="xs"
                          className="col-span-2"
                          disabled={controlBusy}
                          onClick={() => handleControlClick('mark_sale')}
                        >
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          <span>Marcar venda concluída</span>
                        </Button>
                      )}
                    </div>
                  )}

                  <div className="space-y-2 pt-2 border-t border-[#E2E5EB] dark:border-slate-800 text-xs">
                    <div>
                      <span className="text-[11px] text-[#64748B] dark:text-slate-400 block">
                        Estado comercial
                      </span>
                      <span className="font-semibold text-[#090D16] dark:text-white">
                        {activeSession.commercialState
                          ? AI_COMMERCIAL_STATE_LABELS[activeSession.commercialState] ||
                            activeSession.commercialState
                          : AI_SALES_STAGE_LABELS[activeSession.salesStage]}
                      </span>
                    </div>

                    {activeSession.identifiedNeeds && (
                      <div>
                        <span className="text-[11px] text-[#64748B] dark:text-slate-400 block">
                          Necessidade
                        </span>
                        <span className="text-[#090D16] dark:text-slate-200">
                          {activeSession.identifiedNeeds}
                        </span>
                      </div>
                    )}

                    {activeSession.objections && activeSession.objections.length > 0 && (
                      <div>
                        <span className="text-[11px] text-[#64748B] dark:text-slate-400 block">
                          Objeções
                        </span>
                        <span className="text-[#090D16] dark:text-slate-200">
                          {activeSession.objections.join(', ')}
                        </span>
                      </div>
                    )}

                    {activeSession.presentedOffer && (
                      <div>
                        <span className="text-[11px] text-[#64748B] dark:text-slate-400 block">
                          Oferta
                        </span>
                        <span className="text-[#090D16] dark:text-slate-200">
                          {activeSession.presentedOffer}
                        </span>
                      </div>
                    )}

                    {activeSession.activeAuthorization && (
                      <div>
                        <span className="text-[11px] text-[#16A34A] dark:text-emerald-400 block font-semibold">
                          Autorização ativa
                        </span>
                        <span className="text-[#166534] dark:text-emerald-300">
                          {activeSession.activeAuthorization}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </Card>
      )}

      <ScreenshotReplyModal
        open={screenshotModalOpen}
        onClose={() => setScreenshotModalOpen(false)}
        agents={aiAgents}
        context={
          activeThread
            ? {
                phone: activeThread.phone,
                leadId: activeThread.leadId === 'direct' ? undefined : activeThread.leadId,
                leadName: activeThread.leadName,
                companyName: activeThread.matchedLead?.company || activeSession?.companyName,
                preferredAgentId: chosenAgentId || activeSession?.agentId,
              }
            : { preferredAgentId: chosenAgentId }
        }
        onUseReply={activeThread ? (text) => setReplyText(text) : undefined}
      />
    </div>
  );
}
