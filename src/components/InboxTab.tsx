import { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Search,
  Send,
  ArrowUpRight,
  Bot,
  BellRing,
  Sliders,
  RefreshCw,
  Camera,
  ChevronLeft,
  UserCheck,
  CheckCircle2,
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
import { canonicalPhoneKeyBR, formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';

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
  onManualHumanReply?: (
    phone: string,
    options?: {
      createIfMissing?: boolean;
      leadId?: string;
      leadName?: string;
      instanceId?: string;
    }
  ) => Promise<void>;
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

type InboxFilterId =
  | 'all'
  | 'unread'
  | 'interested'
  | 'negotiating'
  | 'awaiting_approval'
  | 'human'
  | 'closed';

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
  onSyncInbox,
  onOpenLeadConfig,
  onSendReply,
}: InboxTabProps) {
  const connectedInstances = instances.filter((i) => i.status === 'connected');
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<InboxFilterId>('all');

  const sessionsByPhone = useMemo(() => {
    const map = new Map<string, AILeadSession>();
    for (const s of aiLeadSessions) {
      const key = canonicalPhoneKeyBR(s.phone);
      if (key) map.set(key, s);
    }
    return map;
  }, [aiLeadSessions]);

  const alertPhonesSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of aiLeadSessions) {
      if (
        (s.handoffAlertActive || s.status === 'awaiting_authorization') &&
        !s.saleCompleted &&
        s.status !== 'closed' &&
        s.status !== 'opted_out'
      ) {
        const key = canonicalPhoneKeyBR(s.phone);
        if (key) set.add(key);
      }
    }
    return set;
  }, [aiLeadSessions]);

  const threads = useMemo(() => {
    const map = new Map<string, ThreadSummary>();
    const chronological = [...messages].sort((a, b) => {
      const ta = toTimestampMs(a.createdAt);
      const tb = toTimestampMs(b.createdAt);
      if (ta !== tb) return ta - tb;
      return a.id.localeCompare(b.id);
    });

    for (const msg of chronological) {
      const key = canonicalPhoneKeyBR(msg.phone);
      if (!key) continue;
      const matchedLead = leads.find((l) => canonicalPhoneKeyBR(l.phone) === key);
      const displayPhone = matchedLead ? normalizePhoneBR(matchedLead.phone) : normalizePhoneBR(msg.phone) || key;
      const hasNamedMsg = Boolean(msg.leadName && msg.leadName.replace(/\D/g, '') !== key && canonicalPhoneKeyBR(msg.leadName) !== key);
      const msgMs = toTimestampMs(msg.createdAt);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          phone: displayPhone,
          leadId: matchedLead?.id || msg.leadId || 'direct',
          leadName: matchedLead?.name || (hasNamedMsg ? msg.leadName : '') || formatPhoneDisplay(displayPhone),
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
        } else if (hasNamedMsg && existing.leadName === formatPhoneDisplay(existing.phone)) {
          existing.leadName = msg.leadName;
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastTimestampMs - a.lastTimestampMs);
  }, [messages, leads]);

  const matchesThreadFilter = (thread: ThreadSummary, filter: InboxFilterId): boolean => {
    const normalizedPhone = canonicalPhoneKeyBR(thread.phone);
    const sess = sessionsByPhone.get(normalizedPhone);
    switch (filter) {
      case 'all':
        return true;
      case 'unread':
        return thread.lastDirection === 'inbound';
      case 'interested':
        return (
          thread.matchedLead?.stage === 'respondeu' ||
          thread.matchedLead?.stage === 'qualificado' ||
          sess?.salesStage === 'interesse' ||
          sess?.commercialState === 'interesse_demonstrado' ||
          sess?.commercialState === 'necessidade_identificada'
        );
      case 'negotiating':
        return (
          sess?.salesStage === 'proposta' ||
          sess?.salesStage === 'objecao' ||
          sess?.salesStage === 'fechamento' ||
          sess?.commercialState === 'preco_apresentado' ||
          sess?.commercialState === 'negociacao_em_andamento' ||
          sess?.commercialState === 'pronto_para_fechar'
        );
      case 'awaiting_approval':
        return alertPhonesSet.has(normalizedPhone) || sess?.status === 'awaiting_authorization';
      case 'human':
        return (
          sess?.status === 'human_takeover' ||
          sess?.status === 'transferred' ||
          sess?.commercialState === 'atendimento_humano'
        );
      case 'closed':
        return Boolean(
          sess?.saleCompleted ||
            sess?.status === 'converted' ||
            sess?.status === 'closed' ||
            sess?.status === 'opted_out' ||
            thread.matchedLead?.stage === 'descartado'
        );
      default:
        return true;
    }
  };

  const filterCounts = useMemo(() => {
    const counts: Record<InboxFilterId, number> = {
      all: threads.length,
      unread: 0,
      interested: 0,
      negotiating: 0,
      awaiting_approval: 0,
      human: 0,
      closed: 0,
    };
    for (const t of threads) {
      if (matchesThreadFilter(t, 'unread')) counts.unread += 1;
      if (matchesThreadFilter(t, 'interested')) counts.interested += 1;
      if (matchesThreadFilter(t, 'negotiating')) counts.negotiating += 1;
      if (matchesThreadFilter(t, 'awaiting_approval')) counts.awaiting_approval += 1;
      if (matchesThreadFilter(t, 'human')) counts.human += 1;
      if (matchesThreadFilter(t, 'closed')) counts.closed += 1;
    }
    return counts;
  }, [threads, sessionsByPhone, alertPhonesSet]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((t) => {
      if (!matchesThreadFilter(t, activeFilter)) return false;
      if (!q) return true;
      return (
        t.leadName.toLowerCase().includes(q) ||
        t.phone.includes(q) ||
        t.lastMessage.toLowerCase().includes(q)
      );
    });
  }, [threads, search, activeFilter, sessionsByPhone, alertPhonesSet]);

  const [selectedPhone, setSelectedPhone] = useState<string>(threads[0]?.phone || '');

  useEffect(() => {
    if (initialSelectedPhone) {
      const key = canonicalPhoneKeyBR(initialSelectedPhone);
      const match = threads.find((t) => canonicalPhoneKeyBR(t.phone) === key);
      setSelectedPhone(match?.phone || normalizePhoneBR(initialSelectedPhone));
      setActiveFilter('all');
      setMobilePane('chat');
      onClearInitialPhone?.();
    }
  }, [initialSelectedPhone, onClearInitialPhone, threads]);

  const [replyText, setReplyText] = useState('');
  const [selectedInstanceId, setSelectedInstanceId] = useState<string>(
    connectedInstances[0]?.id || instances[0]?.id || ''
  );
  const [sending, setSending] = useState(false);
  const [replyError, setReplyError] = useState('');

  const selectedKey = canonicalPhoneKeyBR(selectedPhone);
  const activeThread =
    filteredThreads.find((t) => canonicalPhoneKeyBR(t.phone) === selectedKey) ||
    threads.find((t) => canonicalPhoneKeyBR(t.phone) === selectedKey) ||
    filteredThreads[0] ||
    threads[0] ||
    null;

  const activeSession = useMemo(() => {
    if (!activeThread) return null;
    const targetKey = canonicalPhoneKeyBR(activeThread.phone);
    return aiLeadSessions.find((s) => canonicalPhoneKeyBR(s.phone) === targetKey) || null;
  }, [activeThread, aiLeadSessions]);

  const [controlBusy, setControlBusy] = useState(false);
  const [syncingInbox, setSyncingInbox] = useState(false);
  const [screenshotModalOpen, setScreenshotModalOpen] = useState(false);
  const [mobilePane, setMobilePane] = useState<'list' | 'chat' | 'info'>(() =>
    initialSelectedPhone ? 'chat' : 'list'
  );
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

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

  async function handleManualTakeoverClick() {
    if (!activeThread) return;
    setControlBusy(true);
    try {
      if (activeSession && onSessionControl) {
        await onSessionControl(activeSession.id, 'takeover');
      } else if (onManualHumanReply) {
        await onManualHumanReply(activeThread.phone, {
          createIfMissing: true,
          leadId: activeThread.leadId,
          leadName: activeThread.leadName,
          instanceId: selectedInstanceId || activeThread.instanceId,
        });
      }
    } finally {
      setControlBusy(false);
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
      setReplyError('Conecte um WhatsApp na aba Conexões WhatsApp antes de responder.');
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
    if (status === 'converted') return 'darkGreen' as const;
    return 'gray' as const;
  };

  const FILTER_OPTIONS: Array<{ id: InboxFilterId; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'unread', label: 'Não lidos' },
    { id: 'interested', label: 'Interessados' },
    { id: 'negotiating', label: 'Em negociação' },
    { id: 'awaiting_approval', label: 'Aguardando aprovação' },
    { id: 'human', label: 'Atendimento humano' },
    { id: 'closed', label: 'Finalizados' },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Conversas (Inbox)"
        subtitle="Atendimento multicanal no WhatsApp com contexto comercial do lead e avisos para assumir a conversa."
        status={
          <Badge variant={connectedInstances.length > 0 ? 'green' : 'amber'}>
            {connectedInstances.length > 0
              ? `${connectedInstances.length} conectado(s)`
              : 'Desconectado'}
          </Badge>
        }
        actions={
          <>
            {onSyncInbox && (
              <Button variant="secondary" size="sm" onClick={handleManualSync} disabled={syncingInbox}>
                <RefreshCw
                  className={`h-3.5 w-3.5 stroke-[1.75] ${syncingInbox ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{syncingInbox ? 'Sincronizando...' : 'Sincronizar'}</span>
              </Button>
            )}

            <Button variant="secondary" size="sm" onClick={() => setScreenshotModalOpen(true)}>
              <Camera className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
              <span>Enviar print</span>
            </Button>

            {connectedInstances.length === 0 && onNavigate && (
              <Button variant="primary" size="sm" onClick={() => onNavigate('connections')}>
                <span>Conectar WhatsApp</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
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
          Você pode usar &quot;Enviar print&quot; para gerar respostas com o agente enquanto reconecta seu chip.
        </Alert>
      )}

      {threads.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />}
          title="Nenhuma conversa registrada"
          description="Assim que você disparar uma campanha ou receber uma mensagem no WhatsApp conectado, as conversas aparecerão aqui."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setScreenshotModalOpen(true)}>
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Enviar print do cliente</span>
              </Button>
              {onNavigate && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onNavigate(connectedInstances.length === 0 ? 'connections' : 'campaigns')}
                >
                  <span>{connectedInstances.length === 0 ? 'Conectar WhatsApp' : 'Ir para Campanhas'}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          }
        />
      ) : (
        /* 3-Pane Workspace: Thread List (3) + Chat Stream (6) + Lead & AI Panel (3) */
        <Card padding="none" className="grid grid-cols-1 lg:grid-cols-12 overflow-hidden min-h-[560px] lg:min-h-[680px]">
          {/* Mobile Pane Switcher */}
          <div className="lg:hidden grid grid-cols-3 gap-1 border-b border-[#EAECF0] bg-[#F9FAFB] p-1.5 dark:border-slate-800 dark:bg-[#0E131D]">
            <button
              type="button"
              onClick={() => setMobilePane('list')}
              className={`min-h-[38px] cursor-pointer rounded-[7px] px-2 text-xs font-medium transition-colors tabular-nums ${
                mobilePane === 'list'
                  ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-[#111622] dark:text-white'
                  : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
              }`}
            >
              Conversas ({filteredThreads.length})
            </button>
            <button
              type="button"
              disabled={!activeThread}
              onClick={() => setMobilePane('chat')}
              className={`min-h-[38px] cursor-pointer rounded-[7px] px-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                mobilePane === 'chat'
                  ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-[#111622] dark:text-white'
                  : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              disabled={!activeThread}
              onClick={() => setMobilePane('info')}
              className={`min-h-[38px] cursor-pointer rounded-[7px] px-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                mobilePane === 'info'
                  ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-[#111622] dark:text-white'
                  : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
              }`}
            >
              Lead &amp; IA
            </button>
          </div>

          {/* PANE 1: Thread List & Semantic Stage Filters */}
          <div
            className={`${
              mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
            } lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-r border-[#EAECF0] dark:border-slate-800 flex-col max-h-[74dvh] lg:max-h-[720px] bg-white dark:bg-[#111622]`}
          >
            <div className="p-3 border-b border-[#EAECF0] dark:border-slate-800 space-y-2.5 shrink-0">
              <div className="relative">
                <Search
                  className="h-3.5 w-3.5 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Buscar nome, número ou texto..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-9 w-full rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] pl-8 pr-3 text-xs text-[#101828] placeholder:text-[#98A2B3] focus:border-[#16A36A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#16A36A]/15 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {FILTER_OPTIONS.map((f) => {
                  const active = activeFilter === f.id;
                  const count = filterCounts[f.id];
                  const isApprovalAlert = f.id === 'awaiting_approval' && count > 0;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setActiveFilter(f.id)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-[6px] border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#15803D] dark:border-emerald-800/60 dark:bg-[#16A36A]/15 dark:text-emerald-300'
                          : isApprovalAlert
                            ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300'
                            : 'border-[#EAECF0] bg-white text-[#667085] hover:text-[#101828] dark:border-slate-800 dark:bg-[#111622] dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      <span>{f.label}</span>
                      {count > 0 && (
                        <span className="font-mono text-[10px] opacity-80 tabular-nums">
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 divide-y divide-[#EAECF0] dark:divide-slate-800 overflow-y-auto">
              {filteredThreads.length === 0 ? (
                <p className="p-6 text-center text-xs text-[#667085] dark:text-slate-400">
                  Nenhuma conversa encontrada para este filtro.
                </p>
              ) : (
                filteredThreads.map((thread) => {
                  const isSelected = activeThread?.phone === thread.phone;
                  const normalizedPhone = canonicalPhoneKeyBR(thread.phone);
                  const hasAlert = alertPhonesSet.has(normalizedPhone);
                  const threadSession = sessionsByPhone.get(normalizedPhone);
                  const hasActiveAgent = threadSession?.status === 'active';
                  const isUnread = thread.lastDirection === 'inbound';

                  return (
                    <button
                      key={thread.phone}
                      type="button"
                      onClick={() => {
                        setSelectedPhone(thread.phone);
                        setMobilePane('chat');
                      }}
                      className={`relative w-full text-left px-3.5 py-3 transition-colors duration-150 cursor-pointer flex items-start gap-2.5 ${
                        isSelected
                          ? 'bg-[#F2F4F7] dark:bg-slate-800/80'
                          : hasAlert
                            ? 'bg-[#FFFBEB]/60 hover:bg-[#FFFBEB] dark:bg-amber-950/15'
                            : 'hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40'
                      }`}
                    >
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-[2.5px] rounded-full bg-[#16A36A]"
                        />
                      )}
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border text-xs font-medium ${
                          isSelected
                            ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#15803D] dark:border-emerald-700 dark:bg-[#16A36A]/20 dark:text-emerald-300'
                            : hasActiveAgent
                              ? 'border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9] dark:border-violet-800/60 dark:bg-violet-500/15 dark:text-violet-300'
                              : 'border-[#EAECF0] bg-[#F9FAFB] text-[#475467] dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {getInitials(thread.leadName)}
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold truncate text-[#101828] dark:text-white">
                            {thread.leadName}
                          </p>
                          <span className="text-[10px] font-mono tabular-nums shrink-0 text-[#667085] dark:text-slate-400">
                            {formatMessageTime(thread.items[thread.items.length - 1]?.createdAt)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <p className="font-mono text-[11px] truncate text-[#667085] dark:text-slate-400">
                            {formatPhoneDisplay(thread.phone)}
                          </p>
                          {hasAlert ? (
                            <span className="text-[10px] font-medium text-[#B45309] shrink-0">
                              Aprovação
                            </span>
                          ) : hasActiveAgent ? (
                            <span className="text-[10px] font-medium text-[#16A36A] shrink-0">
                              IA ativa
                            </span>
                          ) : isUnread ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#16A36A] shrink-0" />
                          ) : null}
                        </div>

                        <p className="text-xs truncate text-[#475467] dark:text-slate-300">
                          {thread.lastMessage}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* PANE 2: Live Conversation Area */}
          {activeThread && (
            <div
              className={`${
                mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'
              } lg:col-span-8 xl:col-span-6 flex-col justify-between h-[74dvh] lg:h-auto lg:max-h-[720px] bg-[#F8FAFC] dark:bg-[#0B0F17] xl:border-r border-[#EAECF0] dark:border-slate-800`}
            >
              {/* Conversation Header */}
              <div className="border-b border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-[#111622] px-4 py-3 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobilePane('list')}
                    aria-label="Voltar para lista de conversas"
                    className="lg:hidden inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[7px] border border-[#EAECF0] bg-[#F9FAFB] text-[#101828] dark:border-slate-800 dark:bg-[#0B0F17] dark:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border border-[#A7F3D0] bg-[#ECFDF5] text-xs font-semibold text-[#15803D] dark:border-emerald-800/60 dark:bg-[#16A36A]/20 dark:text-emerald-300">
                    {getInitials(activeThread.leadName)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#101828] dark:text-white truncate">
                      {activeThread.leadName}
                    </p>
                    <p className="font-mono text-[11px] text-[#667085] dark:text-slate-400 truncate">
                      {formatPhoneDisplay(activeThread.phone)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeSession ? (
                    <Badge variant={sessionStatusVariant(activeSession.status)}>
                      <Bot className="h-3 w-3" aria-hidden="true" />
                      <span className="max-w-[120px] sm:max-w-none truncate">
                        {AI_SESSION_STATUS_LABELS[activeSession.status]}
                      </span>
                    </Badge>
                  ) : (
                    <Badge variant="gray">Atendimento direto</Badge>
                  )}

                  {(!activeSession ||
                    !['human_takeover', 'closed', 'opted_out', 'converted'].includes(
                      activeSession.status
                    )) &&
                    (onSessionControl || onManualHumanReply) && (
                      <Button
                        variant={activeSession?.handoffAlertActive ? 'primary' : 'secondary'}
                        size="xs"
                        disabled={controlBusy}
                        onClick={handleManualTakeoverClick}
                      >
                        <UserCheck className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                        <span>{controlBusy ? 'Assumindo...' : 'Assumir conversa'}</span>
                      </Button>
                    )}

                  {activeSession &&
                    onSessionControl &&
                    !['closed', 'opted_out', 'converted'].includes(activeSession.status) && (
                      <Button
                        variant="outline"
                        size="xs"
                        disabled={controlBusy}
                        onClick={() => handleControlClick('close')}
                        title="Encerrar atendimento (o robô volta a atender se o cliente enviar nova mensagem)"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                        <span className="hidden sm:inline">Encerrar</span>
                      </Button>
                    )}
                </div>
              </div>

              {activeSession && activeSession.handoffAlertActive && (
                <div className="border-b border-[#FDE68A] bg-[#FFFBEB] dark:bg-amber-950/30 dark:border-amber-800/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0 flex-1 text-xs">
                    <BellRing className="h-3.5 w-3.5 text-[#D97706] shrink-0" aria-hidden="true" />
                    <span className="font-medium text-[#92400E] dark:text-amber-200 truncate">
                      {activeSession.handoffAlertReason ||
                        'Interesse detectado — aguardando decisão ou aprovação.'}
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
                        Assumir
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

              {/* Message Stream */}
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
                        className={`max-w-[82%] rounded-[10px] px-3.5 py-2.5 text-[13px] space-y-1 border ${
                          isOut
                            ? 'bg-[#ECFDF5] text-[#101828] border-[#A7F3D0] dark:bg-[#16A36A]/20 dark:text-white dark:border-emerald-800/60'
                            : 'bg-white text-[#101828] border-[#EAECF0] shadow-[0_1px_2px_rgba(16,24,40,0.02)] dark:bg-[#111622] dark:text-slate-100 dark:border-slate-800'
                        }`}
                      >
                        <p className="whitespace-pre-wrap leading-relaxed">{item.body}</p>
                        <p
                          className={`text-[10px] font-medium flex items-center justify-between gap-3 ${
                            isOut
                              ? 'text-[#15803D] dark:text-emerald-300'
                              : 'text-[#667085] dark:text-slate-400'
                          }`}
                        >
                          <span>
                            {item.status === 'failed'
                              ? `Falha: ${item.errorMessage}`
                              : isOut
                                ? item.aiAgentId
                                  ? 'Agente IA'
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

              {/* Composer */}
              <form
                onSubmit={handleSend}
                className="border-t border-[#EAECF0] dark:border-slate-800 p-3.5 bg-white dark:bg-[#111622] space-y-2 shrink-0"
              >
                {replyError && (
                  <p role="alert" className="text-xs font-medium text-[#DC2626] dark:text-red-400">
                    {replyError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setScreenshotModalOpen(true)}
                    title="Enviar print caso o WhatsApp esteja fora do ar"
                    className="h-9 shrink-0"
                  >
                    <Camera className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                    <span className="hidden sm:inline">Print</span>
                  </Button>
                  <input
                    type="text"
                    placeholder="Escreva uma resposta..."
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    className="h-9 flex-1 min-w-0 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3 text-[13px] text-[#101828] placeholder:text-[#98A2B3] focus:border-[#16A36A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#16A36A]/15 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={sending || !replyText.trim()}
                    className="h-9 shrink-0"
                  >
                    <Send className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                    <span>{sending ? 'Enviando...' : 'Enviar'}</span>
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* PANE 3: Lead Info & AI Agent Controls */}
          {activeThread && (
            <div
              className={`${
                mobilePane === 'info' ? 'flex' : 'hidden lg:flex'
              } lg:col-span-12 xl:col-span-3 border-t xl:border-t-0 border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-[#111622] flex-col divide-y divide-[#EAECF0] dark:divide-slate-800 overflow-y-auto max-h-[75dvh] lg:max-h-[720px]`}
            >
              {/* Lead Metadata & Funnel Stage */}
              <div className="p-4 space-y-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#667085] dark:text-slate-400">
                  Dados do lead
                </p>

                <div className="space-y-1 text-xs">
                  <p className="font-semibold text-[#101828] dark:text-white">
                    {activeThread.leadName}
                  </p>
                  {activeThread.matchedLead?.company && (
                    <p className="text-[#667085] dark:text-slate-400">
                      Empresa: {activeThread.matchedLead.company}
                    </p>
                  )}
                  <p className="font-mono text-[11px] text-[#667085] dark:text-slate-400">
                    {formatPhoneDisplay(activeThread.phone)}
                  </p>
                </div>

                {activeThread.matchedLead && onUpdateLeadStage && (
                  <Select
                    label="Estágio no funil"
                    aria-label={`Alterar estágio de ${activeThread.leadName}`}
                    value={activeThread.matchedLead.stage}
                    onChange={(e) =>
                      onUpdateLeadStage(activeThread.matchedLead!, e.target.value as LeadStage)
                    }
                    className="text-xs"
                  >
                    {(Object.keys(STAGE_LABELS) as LeadStage[]).map((st) => (
                      <option key={st} value={st}>
                        {STAGE_LABELS[st]}
                      </option>
                    ))}
                  </Select>
                )}

                <Select
                  label="Instância de envio"
                  aria-label="Selecionar WhatsApp para responder"
                  value={selectedInstanceId || activeThread.instanceId}
                  onChange={(e) => setSelectedInstanceId(e.target.value)}
                  className="text-xs"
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
                    <span>Orçamento e estratégia</span>
                  </Button>
                )}
              </div>

              {/* Human Takeover & Ticket Closure Actions */}
              {(onSessionControl || onManualHumanReply) &&
                activeSession?.status !== 'opted_out' &&
                activeSession?.status !== 'converted' && (
                  <div className="p-4 space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#667085] dark:text-slate-400">
                      Atendimento
                    </p>
                    {activeSession?.status === 'closed' ? (
                      <div className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3 py-2 text-xs text-[#475467] space-y-1 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
                        <div className="flex items-center gap-2 font-medium text-[#101828] dark:text-white">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A] shrink-0" aria-hidden="true" />
                          <span>Atendimento encerrado</span>
                        </div>
                        <p className="text-[11px] text-[#667085] dark:text-slate-400">
                          Se o cliente enviar uma nova mensagem no futuro, o fluxo automático será reativado do início.
                        </p>
                      </div>
                    ) : (
                      <>
                        {activeSession?.status === 'human_takeover' ? (
                          <div className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-2 text-xs font-medium text-[#1D4ED8] flex items-center gap-2 dark:border-blue-800/60 dark:bg-blue-950/30 dark:text-blue-300">
                            <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Você assumiu esta conversa manualmente.</span>
                          </div>
                        ) : (
                          <>
                            <Button
                              variant={activeSession?.handoffAlertActive ? 'primary' : 'secondary'}
                              size="sm"
                              className="w-full"
                              disabled={controlBusy}
                              onClick={handleManualTakeoverClick}
                            >
                              <UserCheck className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                              <span>{controlBusy ? 'Assumindo...' : 'Assumir conversa'}</span>
                            </Button>
                            <p className="text-[11px] text-[#667085] dark:text-slate-400">
                              Pausa a resposta automática do agente neste contato para você conduzir o atendimento.
                            </p>
                          </>
                        )}

                        {activeSession && onSessionControl && (
                          <div className="pt-1 space-y-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="w-full"
                              disabled={controlBusy}
                              onClick={() => handleControlClick('close')}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                              <span>Encerrar atendimento</span>
                            </Button>
                            <p className="text-[11px] text-[#667085] dark:text-slate-400">
                              Finaliza o chamado atual. Se o cliente retornar depois, o atendimento automático é reativado.
                            </p>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

              {/* Contexto comercial (somente leitura) */}
              {activeSession && (
                <div className="p-4 space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#667085] dark:text-slate-400">
                    Contexto comercial
                  </p>

                  <div className="space-y-2 text-xs">
                    <div>
                      <span className="text-[11px] text-[#667085] dark:text-slate-400 block">
                        Estado comercial
                      </span>
                      <span className="font-medium text-[#101828] dark:text-white">
                        {activeSession.commercialState
                          ? AI_COMMERCIAL_STATE_LABELS[activeSession.commercialState] ||
                            activeSession.commercialState
                          : AI_SALES_STAGE_LABELS[activeSession.salesStage]}
                      </span>
                    </div>

                    {activeSession.identifiedNeeds && (
                      <div>
                        <span className="text-[11px] text-[#667085] dark:text-slate-400 block">
                          Necessidade
                        </span>
                        <span className="text-[#344054] dark:text-slate-200">
                          {activeSession.identifiedNeeds}
                        </span>
                      </div>
                    )}

                    {activeSession.objections && activeSession.objections.length > 0 && (
                      <div>
                        <span className="text-[11px] text-[#667085] dark:text-slate-400 block">
                          Objeções
                        </span>
                        <span className="text-[#344054] dark:text-slate-200">
                          {activeSession.objections.join(', ')}
                        </span>
                      </div>
                    )}

                    {activeSession.presentedOffer && (
                      <div>
                        <span className="text-[11px] text-[#667085] dark:text-slate-400 block">
                          Oferta
                        </span>
                        <span className="text-[#344054] dark:text-slate-200">
                          {activeSession.presentedOffer}
                        </span>
                      </div>
                    )}

                    {activeSession.activeAuthorization && (
                      <div>
                        <span className="text-[11px] text-[#16A36A] block font-medium">
                          Autorização ativa
                        </span>
                        <span className="text-[#15803D] dark:text-emerald-300">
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
                preferredAgentId: activeSession?.agentId,
              }
            : undefined
        }
        onUseReply={activeThread ? (text) => setReplyText(text) : undefined}
      />
    </div>
  );
}
