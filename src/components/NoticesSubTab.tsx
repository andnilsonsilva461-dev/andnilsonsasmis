import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Textarea,
  type BadgeVariant,
} from './ui';
import {
  NOTICE_TYPE_LABELS,
  toTimestampMs,
  type AgentNotice,
  type AgentNoticePriority,
  type AgentNoticeStatus,
  type LeadAIConfig,
} from '../types';

interface NoticesSubTabProps {
  notices: AgentNotice[];
  leadConfigs: LeadAIConfig[];
  onAuthorizeNotice: (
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
  ) => Promise<void>;
  onRejectNotice: (noticeId: string, reason: string) => Promise<void>;
  onTakeoverNotice: (notice: AgentNotice) => Promise<void>;
  onOpenLeadConfig: (target: {
    leadId: string;
    phone: string;
    leadName: string;
    companyName?: string;
    initialTab?: 'budget' | 'history';
  }) => void;
  onOpenConversation: (phone: string) => void;
  onRefreshNotices: () => Promise<void>;
}

const STATUS_BADGES: Record<AgentNoticeStatus, { label: string; variant: BadgeVariant }> = {
  pending: {
    label: 'Aguardando decisão',
    variant: 'amber',
  },
  authorized: {
    label: 'Autorizado p/ agente',
    variant: 'green',
  },
  taken_over: {
    label: 'Assumido por humano',
    variant: 'blue',
  },
  rejected: {
    label: 'Recusado',
    variant: 'red',
  },
  resolved: {
    label: 'Resolvido',
    variant: 'gray',
  },
};

const PRIORITY_BADGES: Record<AgentNoticePriority, { label: string; variant: BadgeVariant }> = {
  alta: { label: 'Prioridade Alta', variant: 'red' },
  media: { label: 'Prioridade Média', variant: 'amber' },
  baixa: { label: 'Prioridade Baixa', variant: 'gray' },
};

function formatDateTime(val: AgentNotice['createdAt']): string {
  const ms = toTimestampMs(val);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function NoticesSubTab({
  notices,
  leadConfigs,
  onAuthorizeNotice,
  onRejectNotice,
  onTakeoverNotice,
  onOpenLeadConfig,
  onOpenConversation,
  onRefreshNotices,
}: NoticesSubTabProps) {
  const [statusFilter, setStatusFilter] = useState<'pending' | 'all' | AgentNoticeStatus>('pending');
  const [priorityFilter, setPriorityFilter] = useState<'all' | AgentNoticePriority>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [authorizingNoticeId, setAuthorizingNoticeId] = useState<string | null>(null);
  const [authNote, setAuthNote] = useState('');
  const [authPrice, setAuthPrice] = useState('');
  const [authDiscount, setAuthDiscount] = useState('');
  const [authPaymentTerms, setAuthPaymentTerms] = useState('');
  const [authInstallments, setAuthInstallments] = useState('');
  const [applyToLeadConfig, setApplyToLeadConfig] = useState(true);
  const [sendImmediateReply, setSendImmediateReply] = useState(true);
  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const pendingCount = useMemo(
    () => notices.filter((n) => n.status === 'pending').length,
    [notices]
  );

  const summaryCounts = useMemo(() => {
    let authorized = 0;
    let takenOver = 0;
    let rejected = 0;
    for (const n of notices) {
      if (n.status === 'authorized') authorized += 1;
      else if (n.status === 'taken_over') takenOver += 1;
      else if (n.status === 'rejected') rejected += 1;
    }
    return { authorized, takenOver, rejected };
  }, [notices]);

  const filteredNotices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notices.filter((n) => {
      if (statusFilter !== 'all' && n.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && n.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        n.leadName.toLowerCase().includes(q) ||
        n.companyName.toLowerCase().includes(q) ||
        n.campaignName.toLowerCase().includes(q) ||
        n.agentName.toLowerCase().includes(q) ||
        n.reason.toLowerCase().includes(q) ||
        n.phone.includes(q)
      );
    });
  }, [notices, statusFilter, priorityFilter, searchQuery]);

  function openAuthorizeForm(notice: AgentNotice) {
    const cfg = leadConfigs.find(
      (c) =>
        (notice.leadId && c.leadId === notice.leadId) ||
        normalizePhoneBR(c.phone) === normalizePhoneBR(notice.phone)
    );
    setAuthorizingNoticeId(notice.id);
    setAuthNote(notice.suggestedNextAction || '');
    setAuthPrice(cfg && cfg.standardPrice > 0 ? String(cfg.standardPrice) : '');
    setAuthDiscount(cfg && cfg.maxDiscountPercent > 0 ? String(cfg.maxDiscountPercent) : '');
    setAuthPaymentTerms(cfg?.authorizedPaymentTerms || '');
    setAuthInstallments(cfg?.installmentLimit || '');
    setApplyToLeadConfig(true);
    setSendImmediateReply(true);
    setErrorMsg('');
  }

  async function submitAuthorization(notice: AgentNotice) {
    setBusyNoticeId(notice.id);
    setErrorMsg('');
    setFeedback('');
    try {
      const limits: Record<string, string | number | boolean> = {};
      if (authPrice.trim()) limits['Valor autorizado (R$)'] = Number(authPrice);
      if (authDiscount.trim()) limits['Desconto máximo (%)'] = Number(authDiscount);
      if (authPaymentTerms.trim()) limits['Pagamento'] = authPaymentTerms.trim();
      if (authInstallments.trim()) limits['Parcelamento'] = authInstallments.trim();

      const hasBudgetEdits =
        applyToLeadConfig &&
        (authPrice.trim() ||
          authDiscount.trim() ||
          authPaymentTerms.trim() ||
          authInstallments.trim());

      await onAuthorizeNotice(notice.id, {
        authorizationNote:
          authNote.trim() ||
          `Autorizado executar somente: ${notice.requestedActionDetails || notice.suggestedNextAction || notice.reason}`,
        authorizationLimits: limits,
        applyToLeadConfig: hasBudgetEdits
          ? {
              ...(authPrice.trim() ? { standardPrice: Number(authPrice) } : {}),
              ...(authDiscount.trim() ? { maxDiscountPercent: Number(authDiscount) } : {}),
              ...(authPaymentTerms.trim() ? { authorizedPaymentTerms: authPaymentTerms.trim() } : {}),
              ...(authInstallments.trim() ? { installmentLimit: authInstallments.trim() } : {}),
              allowNegotiation: true,
              ...(authPrice.trim() ? { priceDisclosureMode: 'present_configured_price' } : {}),
            }
          : undefined,
        sendImmediateReply,
      });

      setAuthorizingNoticeId(null);
      setFeedback(
        `Autorização registrada para ${notice.companyName || notice.leadName}. O agente atuará estritamente dentro dos limites definidos.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao autorizar agente.');
    } finally {
      setBusyNoticeId(null);
    }
  }

  async function handleTakeover(notice: AgentNotice) {
    setBusyNoticeId(notice.id);
    setErrorMsg('');
    try {
      await onTakeoverNotice(notice);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao assumir conversa.');
    } finally {
      setBusyNoticeId(null);
    }
  }

  async function handleReject(notice: AgentNotice) {
    setBusyNoticeId(notice.id);
    setErrorMsg('');
    try {
      await onRejectNotice(notice.id, 'Solicitação recusada pelo responsável.');
      setFeedback(`Aviso de ${notice.companyName || notice.leadName} marcado como recusado.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao recusar aviso.');
    } finally {
      setBusyNoticeId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + 4-Cell Notice Telemetry + Controls */}
      <Card padding="none" className="overflow-hidden">
        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FEF3C7] text-[#D97706] dark:bg-amber-500/15 dark:text-amber-400">
              <BellRing className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#090D16] dark:text-white tabular-nums font-display">
                Central de Avisos Inteligentes ({pendingCount} pendente{pendingCount === 1 ? '' : 's'})
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                Quando o agente identifica interesse real, pedido de desconto, condição especial ou algo fora do orçamento configurado, ele pausa apenas aquele lead e abre um aviso aqui para sua decisão.
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              try {
                await onRefreshNotices();
              } finally {
                setRefreshing(false);
              }
            }}
          >
            <RefreshCw
              className={`h-[18px] w-[18px] stroke-[1.75] ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Atualizar avisos</span>
          </Button>
        </div>

        {/* 4-cell Hairline Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 border-y border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321]">
          <div className="px-4 py-2.5">
            <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">Pendentes</p>
            <p className="text-lg font-bold text-[#D97706] dark:text-amber-400 tabular-nums font-display">
              {pendingCount}
            </p>
          </div>
          <div className="px-4 py-2.5">
            <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">Autorizados</p>
            <p className="text-lg font-bold text-[#16A34A] dark:text-emerald-400 tabular-nums font-display">
              {summaryCounts.authorized}
            </p>
          </div>
          <div className="px-4 py-2.5">
            <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">Assumidos</p>
            <p className="text-lg font-bold text-[#2563EB] dark:text-blue-400 tabular-nums font-display">
              {summaryCounts.takenOver}
            </p>
          </div>
          <div className="px-4 py-2.5">
            <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">Recusados</p>
            <p className="text-lg font-bold text-[#090D16] dark:text-white tabular-nums font-display">
              {summaryCounts.rejected}
            </p>
          </div>
        </div>

        {/* Filter bar */}
        <div className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'pending' as const, label: `Pendentes (${pendingCount})` },
              { id: 'all' as const, label: `Todos (${notices.length})` },
              { id: 'authorized' as const, label: 'Autorizados' },
              { id: 'taken_over' as const, label: 'Assumidos' },
              { id: 'rejected' as const, label: 'Recusados' },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 cursor-pointer tabular-nums ${
                  statusFilter === f.id
                    ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                    : 'border border-[#E2E5EB] bg-white text-[#475569] hover:bg-[#F8F9FB] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filtrar por prioridade"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | AgentNoticePriority)}
              className="w-auto min-w-[160px]"
            >
              <option value="all">Todas prioridades</option>
              <option value="alta">Prioridade Alta</option>
              <option value="media">Prioridade Média</option>
              <option value="baixa">Prioridade Baixa</option>
            </Select>

            <div className="relative">
              <Search
                className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar lead, campanha ou motivo..."
                className="h-9 rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] pl-9 pr-3 text-sm text-[#090D16] placeholder:text-[#94A3B8] focus:border-[#16A34A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#16A34A]/20 w-60 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>
          </div>
        </div>
      </Card>

      {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

      {feedback && (
        <Alert
          variant="success"
          action={
            <Button variant="ghost" size="xs" onClick={() => setFeedback('')}>
              Fechar
            </Button>
          }
        >
          {feedback}
        </Alert>
      )}

      {/* Notices List */}
      {filteredNotices.length === 0 ? (
        <EmptyState
          icon={<BellRing className="h-6 w-6 stroke-[1.75]" aria-hidden="true" />}
          title="Nenhum aviso neste filtro"
          description="Assim que um agente identificar interesse real em contratar, pedido de desconto, condição especial ou necessidade fora das permissões configuradas, o aviso aparecerá aqui."
        />
      ) : (
        <div className="space-y-4">
          {filteredNotices.map((notice) => {
            const statusBadge = STATUS_BADGES[notice.status] || STATUS_BADGES.pending;
            const priorityBadge = PRIORITY_BADGES[notice.priority] || PRIORITY_BADGES.alta;
            const typeLabel = NOTICE_TYPE_LABELS[notice.noticeType] || notice.noticeType;
            const isBusy = busyNoticeId === notice.id;
            const isAuthorizingThis = authorizingNoticeId === notice.id;

            return (
              <Card
                key={notice.id}
                padding="none"
                className={`overflow-hidden ${
                  notice.status === 'pending'
                    ? 'border-[#FCD34D] dark:border-amber-700/60'
                    : ''
                }`}
              >
                {/* Top Metadata Row */}
                <div className="p-5 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-bold text-[#090D16] dark:text-white font-display">
                        {notice.companyName || notice.leadName}
                      </h4>
                      <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                      <Badge variant={priorityBadge.variant}>{priorityBadge.label}</Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B] dark:text-slate-400">
                      <span>
                        Contato: <strong className="text-[#090D16] dark:text-slate-200">{notice.leadName}</strong> (
                        <span className="font-mono">{formatPhoneDisplay(notice.phone)}</span>)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Campanha:{' '}
                        <strong className="text-[#090D16] dark:text-slate-200">
                          {notice.campaignName || 'Atendimento Direto'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Agente:{' '}
                        <strong className="text-[#7C3AED] dark:text-violet-300">
                          {notice.agentName || 'Agente IA'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums font-mono">{formatDateTime(notice.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        onOpenLeadConfig({
                          leadId: notice.leadId,
                          phone: notice.phone,
                          leadName: notice.leadName,
                          companyName: notice.companyName,
                          initialTab: 'budget',
                        })
                      }
                    >
                      <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Orçamento &amp; Estratégia</span>
                    </Button>

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenConversation(notice.phone)}
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ver conversa</span>
                    </Button>
                  </div>
                </div>

                {/* Unified 2x2 Diagnostic Hairline Grid (no nested floating boxes) */}
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-x divide-[#E2E5EB] dark:divide-slate-800 border-y border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] text-xs">
                  <div className="p-4 space-y-1">
                    <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      Situação · {typeLabel}
                    </p>
                    <p className="text-[#090D16] dark:text-white font-semibold leading-relaxed">
                      {notice.reason}
                    </p>
                    {notice.requestedActionDetails &&
                      notice.requestedActionDetails !== notice.reason && (
                        <p className="text-[#475569] dark:text-slate-400">
                          Pedido: <span className="text-[#090D16] dark:text-slate-200">{notice.requestedActionDetails}</span>
                        </p>
                      )}
                  </div>

                  <div className="p-4 space-y-1">
                    <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      Necessidade Identificada
                    </p>
                    <p className="text-[#090D16] dark:text-slate-200 leading-relaxed">
                      {notice.identifiedNeed || 'Em levantamento consultivo'}
                    </p>
                  </div>

                  <div className="p-4 space-y-1">
                    <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      Resumo da Conversa
                    </p>
                    <p className="text-[#475569] dark:text-slate-300 leading-relaxed">
                      {notice.conversationSummary || 'Histórico disponível na aba Conversas.'}
                    </p>
                  </div>

                  <div className="p-4 space-y-1">
                    <p className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                      Próxima Ação Sugerida
                    </p>
                    <p className="text-[#090D16] dark:text-slate-200 leading-relaxed">
                      {notice.suggestedNextAction ||
                        'Autorizar condições dentro do orçamento ou assumir a conversa.'}
                    </p>
                  </div>
                </div>

                {/* Footer Actions / Scoped Authorization */}
                <div className="p-5 space-y-4">
                  {notice.status === 'authorized' && notice.authorizationNote && (
                    <Alert
                      variant="success"
                      icon={<ShieldCheck className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
                      title={`Autorizado por ${notice.authorizedBy || 'Responsável'} em ${formatDateTime(notice.authorizedAt)}`}
                    >
                      {notice.authorizationNote}
                    </Alert>
                  )}

                  {notice.status === 'pending' && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <Button
                          variant="primary"
                          disabled={isBusy}
                          onClick={() =>
                            isAuthorizingThis ? setAuthorizingNoticeId(null) : openAuthorizeForm(notice)
                          }
                        >
                          <CheckCircle2 className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                          <span>Autorizar agente</span>
                        </Button>

                        <Button
                          variant="secondary"
                          disabled={isBusy}
                          onClick={() => handleTakeover(notice)}
                        >
                          <UserCheck className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                          <span>Assumir conversa</span>
                        </Button>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleReject(notice)}
                      >
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Recusar solicitação</span>
                      </Button>
                    </div>
                  )}

                  {isAuthorizingThis && notice.status === 'pending' && (
                    <div className="rounded-[10px] border border-[#BBF7D0] bg-[#F0FDF4] dark:border-emerald-700/60 dark:bg-emerald-950/20 p-4 space-y-4">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="h-[18px] w-[18px] text-[#D97706] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div className="text-xs">
                          <p className="font-semibold text-[#090D16] dark:text-white">
                            Autorização com Escopo Definido (não libera permissões ilimitadas)
                          </p>
                          <p className="text-[#475569] dark:text-slate-400 mt-0.5">
                            Defina exatamente o que o agente pode oferecer ou fazer neste caso. Qualquer pedido fora deste escopo gerará um novo aviso.
                          </p>
                        </div>
                      </div>

                      <Textarea
                        label="Instrução / Limite autorizado para esta ação"
                        rows={2}
                        value={authNote}
                        onChange={(e) => setAuthNote(e.target.value)}
                        placeholder="Ex: Pode apresentar o valor de R$ 1.290 com até 10% de desconto no PIX à vista, sem parcelamento acima de 3x."
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <Input
                          label="Valor autorizado (R$)"
                          type="number"
                          min={0}
                          step="0.01"
                          value={authPrice}
                          onChange={(e) => setAuthPrice(e.target.value)}
                          placeholder="Ex: 1290"
                        />
                        <Input
                          label="Desconto máx (%)"
                          type="number"
                          min={0}
                          max={100}
                          step="0.5"
                          value={authDiscount}
                          onChange={(e) => setAuthDiscount(e.target.value)}
                          placeholder="Ex: 10"
                        />
                        <Input
                          label="Pagamento autorizado"
                          type="text"
                          value={authPaymentTerms}
                          onChange={(e) => setAuthPaymentTerms(e.target.value)}
                          placeholder="Ex: PIX ou Cartão"
                        />
                        <Input
                          label="Parcelamento máx"
                          type="text"
                          value={authInstallments}
                          onChange={(e) => setAuthInstallments(e.target.value)}
                          placeholder="Ex: Até 3x sem juros"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569] dark:text-slate-300">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={applyToLeadConfig}
                            onChange={(e) => setApplyToLeadConfig(e.target.checked)}
                            className="accent-[#16A34A]"
                          />
                          <span>Salvar estes valores no orçamento deste lead</span>
                        </label>

                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={sendImmediateReply}
                            onChange={(e) => setSendImmediateReply(e.target.checked)}
                            className="accent-[#16A34A]"
                          />
                          <span>Enviar resposta do agente agora no WhatsApp dentro deste limite</span>
                        </label>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <Button variant="secondary" onClick={() => setAuthorizingNoticeId(null)}>
                          Cancelar
                        </Button>
                        <Button
                          variant="primary"
                          disabled={isBusy}
                          onClick={() => submitAuthorization(notice)}
                        >
                          <ShieldCheck className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                          <span>{isBusy ? 'Autorizando...' : 'Confirmar Autorização do Agente'}</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
