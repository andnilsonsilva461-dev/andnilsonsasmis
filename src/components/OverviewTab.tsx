import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Users,
  Send,
  MessageSquare,
  TrendingUp,
  Lock,
  Sparkles,
  CheckCheck,
  Target,
  Award,
  Activity,
} from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  STAGE_LABELS,
  toTimestampMs,
  type AIAgent,
  type AILeadSession,
  type Campaign,
  type Lead,
  type LeadStage,
  type MessageLog,
  type WhatsAppInstance,
  type WorkspaceTab,
  ENGINE_LABELS,
  STATUS_LABELS,
} from '../types';
import { formatPhoneDisplay } from '../lib/spintax';
import { Badge, Button, Card, PageHeader, Skeleton } from './ui';

interface OverviewTabProps {
  instances: WhatsAppInstance[];
  leads: Lead[];
  campaigns: Campaign[];
  messages: MessageLog[];
  aiAgents?: AIAgent[];
  aiLeadSessions?: AILeadSession[];
  loading: boolean;
  isEscala?: boolean;
  onNavigate: (tab: WorkspaceTab) => void;
}

type PeriodDays = 7 | 14 | 30;

const STAGE_CHART_COLORS: Record<
  LeadStage,
  { stroke: string; text: string; bgBar: string }
> = {
  novo: {
    stroke: '#2563EB',
    text: 'text-[#1D4ED8] dark:text-blue-400',
    bgBar: 'bg-[#2563EB]',
  },
  contatado: {
    stroke: '#667085',
    text: 'text-[#475467] dark:text-slate-300',
    bgBar: 'bg-[#667085]',
  },
  respondeu: {
    stroke: '#16A36A',
    text: 'text-[#15803D] dark:text-emerald-400',
    bgBar: 'bg-[#16A36A]',
  },
  qualificado: {
    stroke: '#7C3AED',
    text: 'text-[#6D28D9] dark:text-violet-400',
    bgBar: 'bg-[#7C3AED]',
  },
  descartado: {
    stroke: '#98A2B3',
    text: 'text-[#667085] dark:text-slate-400',
    bgBar: 'bg-[#98A2B3]',
  },
};

interface DailyCadencePoint {
  key: string;
  label: string;
  weekday: string;
  outbound: number;
  delivered: number;
  inbound: number;
  responseRate: number;
}

const WEEKDAY_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function formatDeltaPct(current: number, previous: number): {
  text: string;
  tone: 'up' | 'down' | 'neutral';
} {
  if (previous <= 0 && current <= 0) {
    return { text: '0% vs ant.', tone: 'neutral' };
  }
  if (previous <= 0) {
    return { text: `+${current} no período`, tone: 'up' };
  }
  const diff = Math.round(((current - previous) / previous) * 100);
  if (diff > 0) return { text: `+${diff}% vs ant.`, tone: 'up' };
  if (diff < 0) return { text: `${diff}% vs ant.`, tone: 'down' };
  return { text: '0% vs ant.', tone: 'neutral' };
}

function CadenceChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: DailyCadencePoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="min-w-[196px] space-y-1.5 rounded-[9px] border border-[#EAECF0] bg-white px-3.5 py-2.5 shadow-[0_8px_24px_rgba(16,24,40,0.08)] dark:border-slate-700 dark:bg-[#111622]">
      <div className="flex items-center justify-between gap-3 border-b border-[#EAECF0] pb-1.5 dark:border-slate-800">
        <span className="text-xs font-semibold text-[#101828] dark:text-white">
          {point.label}
        </span>
        <span className="text-[11px] text-[#667085] dark:text-slate-400">{point.weekday}</span>
      </div>
      <div className="space-y-1 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#667085] dark:text-slate-300">Enviadas</span>
          <span className="font-mono font-medium tabular-nums text-[#101828] dark:text-white">
            {point.outbound}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#667085] dark:text-slate-300">Respostas</span>
          <span className="font-mono font-medium tabular-nums text-[#16A36A] dark:text-emerald-400">
            {point.inbound}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-[#EAECF0] pt-1 dark:border-slate-800">
          <span className="font-medium text-[#101828] dark:text-slate-200">Taxa de resposta</span>
          <span className="font-mono font-semibold tabular-nums text-[#2563EB] dark:text-blue-400">
            {point.responseRate}%
          </span>
        </div>
      </div>
    </div>
  );
}

export function OverviewTab({
  instances,
  leads,
  campaigns,
  messages,
  aiAgents = [],
  aiLeadSessions = [],
  loading,
  isEscala = true,
  onNavigate,
}: OverviewTabProps) {
  const [periodDays, setPeriodDays] = useState<PeriodDays>(7);
  const [chartView, setChartView] = useState<'bar' | 'area'>('bar');

  const connectedInstances = instances.filter((i) => i.status === 'connected').length;
  const outboundMessages = useMemo(
    () => messages.filter((m) => m.direction === 'outbound' && m.status !== 'failed'),
    [messages]
  );
  const inboundMessages = useMemo(
    () => messages.filter((m) => m.direction === 'inbound'),
    [messages]
  );

  const operationalQueueStats = useMemo(() => {
    let campSent = 0;
    let campDelivered = 0;
    let campPending = 0;
    let campFailed = 0;
    let campRejected = 0;
    let runningCount = 0;
    let pausedCount = 0;
    const pauseNotices: Array<{ source: string; reason: string; tone: 'error' | 'warning' }> = [];

    for (const c of campaigns) {
      campSent += c.sentCount || 0;
      campDelivered += c.deliveredCount ?? 0;
      const rej = c.rejectedCount ?? 0;
      const skp = c.skippedCount ?? 0;
      campPending +=
        c.pendingCount ?? Math.max(0, c.totalLeads - (c.sentCount + c.failedCount + rej + skp));
      campFailed += c.failedCount || 0;
      campRejected += rej;
      if (c.status === 'em_execucao') runningCount += 1;
      if (c.status === 'pausada' || c.status === 'erro') {
        pausedCount += 1;
        if (c.pauseReason) {
          pauseNotices.push({
            source: `Campanha "${c.name}"`,
            reason: c.pauseReason,
            tone: c.accountHealthStatus === 'restricted' || c.status === 'erro' ? 'error' : 'warning',
          });
        }
      }
    }

    for (const inst of instances) {
      if (inst.restrictionReason) {
        pauseNotices.push({
          source: `Chip "${inst.name}"`,
          reason: inst.restrictionReason,
          tone: 'error',
        });
      } else if (inst.pausedManually) {
        pauseNotices.push({
          source: `Chip "${inst.name}"`,
          reason: 'Instância pausada manualmente pelo operador.',
          tone: 'warning',
        });
      } else if (inst.status === 'error' && inst.lastError) {
        pauseNotices.push({
          source: `Chip "${inst.name}"`,
          reason: inst.lastError,
          tone: 'error',
        });
      }
    }

    const totalDeliveredLogs = messages.filter(
      (m) => m.direction === 'outbound' && (m.status === 'delivered' || m.status === 'read')
    ).length;
    const totalFailedLogs = messages.filter(
      (m) => m.direction === 'outbound' && m.status === 'failed'
    ).length;

    const totalSent = Math.max(outboundMessages.length, campSent);
    const totalDelivered = Math.max(campDelivered, totalDeliveredLogs);
    const totalFailed = Math.max(campFailed, totalFailedLogs);

    const queueStatusLabel =
      runningCount > 0
        ? `${runningCount} em execução`
        : campPending > 0 && pausedCount > 0
          ? `${pausedCount} pausada(s)`
          : campPending > 0
            ? 'Aguardando disparo'
            : campaigns.length > 0
              ? 'Filas concluídas'
              : 'Sem filas ativas';

    return {
      totalSent,
      totalDelivered,
      campPending,
      totalFailed,
      campRejected,
      runningCount,
      pausedCount,
      queueStatusLabel,
      pauseNotices,
    };
  }, [campaigns, instances, messages, outboundMessages.length]);

  const commercialMetrics = useMemo(() => {
    const interestedPhones = new Set<string>();
    for (const lead of leads) {
      if (lead.stage === 'respondeu' || lead.stage === 'qualificado') {
        interestedPhones.add(lead.phone.replace(/\D/g, ''));
      }
    }
    const soldPhones = new Set<string>();
    for (const s of aiLeadSessions) {
      const clean = s.phone.replace(/\D/g, '');
      if (
        s.salesStage === 'interesse' ||
        s.salesStage === 'proposta' ||
        s.salesStage === 'fechamento' ||
        s.salesStage === 'venda_concluida' ||
        s.commercialState === 'interesse_demonstrado' ||
        s.commercialState === 'servico_apresentado' ||
        s.commercialState === 'preco_apresentado' ||
        s.commercialState === 'negociacao_em_andamento' ||
        s.commercialState === 'pronto_para_fechar' ||
        s.commercialState === 'venda_concluida'
      ) {
        if (clean) interestedPhones.add(clean);
      }
      if (
        s.saleCompleted ||
        s.status === 'converted' ||
        s.salesStage === 'venda_concluida' ||
        s.commercialState === 'venda_concluida'
      ) {
        if (clean) soldPhones.add(clean);
      }
    }

    const salesCount = soldPhones.size;
    const interestedCount = interestedPhones.size;
    const baseForConversion = leads.length > 0 ? leads.length : interestedCount;
    const conversionRate =
      baseForConversion > 0 ? Math.round((salesCount / baseForConversion) * 1000) / 10 : 0;
    const responseRate =
      operationalQueueStats.totalSent > 0
        ? Math.round((inboundMessages.length / operationalQueueStats.totalSent) * 1000) / 10
        : 0;

    return {
      interestedCount,
      salesCount,
      conversionRate,
      responseRate,
    };
  }, [leads, aiLeadSessions, inboundMessages.length, operationalQueueStats.totalSent]);

  // Period-over-period comparisons computed from real timestamps
  const periodStats = useMemo(() => {
    const nowMs = Date.now();
    const spanMs = periodDays * 24 * 60 * 60 * 1000;
    const currentStart = nowMs - spanMs;
    const prevStart = nowMs - spanMs * 2;

    let currLeads = 0;
    let prevLeads = 0;
    for (const l of leads) {
      const ms = toTimestampMs(l.createdAt);
      if (ms >= currentStart) currLeads += 1;
      else if (ms >= prevStart && ms < currentStart) prevLeads += 1;
    }

    let currSent = 0;
    let prevSent = 0;
    let currDelivered = 0;
    let prevDelivered = 0;
    let currReplies = 0;
    let prevReplies = 0;

    for (const m of messages) {
      const ms = toTimestampMs(m.createdAt);
      if (!ms) continue;
      const inCurr = ms >= currentStart;
      const inPrev = ms >= prevStart && ms < currentStart;
      if (!inCurr && !inPrev) continue;

      if (m.direction === 'inbound') {
        if (inCurr) currReplies += 1;
        else prevReplies += 1;
      } else if (m.status !== 'failed') {
        if (inCurr) currSent += 1;
        else prevSent += 1;
        if (m.status === 'delivered' || m.status === 'read') {
          if (inCurr) currDelivered += 1;
          else prevDelivered += 1;
        }
      }
    }

    let currSales = 0;
    let prevSales = 0;
    for (const s of aiLeadSessions) {
      if (
        !(
          s.saleCompleted ||
          s.status === 'converted' ||
          s.salesStage === 'venda_concluida' ||
          s.commercialState === 'venda_concluida'
        )
      ) {
        continue;
      }
      const ms = toTimestampMs(s.updatedAt || s.createdAt);
      if (ms >= currentStart) currSales += 1;
      else if (ms >= prevStart && ms < currentStart) prevSales += 1;
    }

    return {
      currSent,
      prevSent,
      currReplies,
      prevReplies,
      currLeads,
      prevLeads,
      currDelivered,
      prevDelivered,
      currSales,
      prevSales,
      leadsDelta: formatDeltaPct(currLeads, prevLeads),
      sentDelta: formatDeltaPct(currSent, prevSent),
      deliveredDelta: formatDeltaPct(currDelivered, prevDelivered),
      repliesDelta: formatDeltaPct(currReplies, prevReplies),
      salesDelta: formatDeltaPct(currSales, prevSales),
    };
  }, [periodDays, leads, messages, aiLeadSessions]);

  const periodSeries = useMemo<DailyCadencePoint[]>(() => {
    const days: DailyCadencePoint[] = [];
    const now = new Date();
    for (let offset = periodDays - 1; offset >= 0; offset--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      days.push({
        key: `${yyyy}-${mm}-${dd}`,
        label: `${dd}/${mm}`,
        weekday: WEEKDAY_SHORT_PT[d.getDay()] || '',
        outbound: 0,
        delivered: 0,
        inbound: 0,
        responseRate: 0,
      });
    }

    const indexByKey = new Map(days.map((d, i) => [d.key, i]));
    for (const msg of messages) {
      const ms = toTimestampMs(msg.createdAt);
      if (!ms) continue;
      const d = new Date(ms);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const idx = indexByKey.get(`${yyyy}-${mm}-${dd}`);
      if (idx === undefined) continue;
      if (msg.direction === 'inbound') {
        days[idx].inbound += 1;
      } else if (msg.status !== 'failed') {
        days[idx].outbound += 1;
        if (msg.status === 'delivered' || msg.status === 'read') {
          days[idx].delivered += 1;
        }
      }
    }

    return days.map((day) => ({
      ...day,
      responseRate:
        day.outbound > 0 ? Math.round((day.inbound / day.outbound) * 100) : 0,
    }));
  }, [messages, periodDays]);

  const seriesTotals = useMemo(() => {
    const sent = periodSeries.reduce((acc, d) => acc + d.outbound, 0);
    const replies = periodSeries.reduce((acc, d) => acc + d.inbound, 0);
    const avgRate = sent > 0 ? Math.round((replies / sent) * 100) : 0;
    return {
      sent,
      replies,
      avgRate,
      hasActivity: sent > 0 || replies > 0,
    };
  }, [periodSeries]);

  const funnelDistribution = useMemo(() => {
    const stages: LeadStage[] = [
      'novo',
      'contatado',
      'respondeu',
      'qualificado',
      'descartado',
    ];
    const total = leads.length;
    return stages.map((stage) => {
      const count = leads.filter((l) => l.stage === stage).length;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      return {
        stage,
        label: STAGE_LABELS[stage],
        count,
        pct,
        colors: STAGE_CHART_COLORS[stage],
      };
    });
  }, [leads]);

  const activeCampaigns = useMemo(
    () =>
      campaigns
        .filter((c) => c.status === 'em_execucao' || c.status === 'pausada')
        .slice(0, 4),
    [campaigns]
  );

  const activeAgentsList = useMemo(
    () => aiAgents.filter((a) => a.enabled && !a.pausedManually),
    [aiAgents]
  );

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-16 w-full" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 xl:grid-cols-7">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Skeleton className="h-80 lg:col-span-8" />
          <Skeleton className="h-80 lg:col-span-4" />
        </div>
      </div>
    );
  }

  const nextActionStep: { label: string; tab: WorkspaceTab } =
    connectedInstances === 0
      ? { label: 'Conectar WhatsApp', tab: 'connections' }
      : leads.length === 0
        ? { label: 'Importar leads', tab: 'leads' }
        : campaigns.length === 0
          ? { label: 'Nova campanha', tab: 'campaigns' }
          : { label: 'Gerenciar campanhas', tab: 'campaigns' };

  const primaryKpis = [
    {
      label: 'Leads cadastrados',
      value: leads.length,
      delta: periodStats.leadsDelta,
      icon: <Users className="h-3.5 w-3.5 text-[#667085]" />,
      sub: `${leads.filter((l) => l.stage === 'novo').length} novos na base`,
    },
    {
      label: 'Mensagens enviadas',
      value: operationalQueueStats.totalSent,
      delta: periodStats.sentDelta,
      icon: <Send className="h-3.5 w-3.5 text-[#667085]" />,
      sub: `${campaigns.length} campanha(s)`,
    },
    {
      label: 'Mensagens entregues',
      value: operationalQueueStats.totalDelivered,
      delta: periodStats.deliveredDelta,
      icon: <CheckCheck className="h-3.5 w-3.5 text-[#16A36A]" />,
      sub: `${operationalQueueStats.campPending} na fila`,
    },
    {
      label: 'Respostas recebidas',
      value: inboundMessages.length,
      delta: periodStats.repliesDelta,
      icon: <MessageSquare className="h-3.5 w-3.5 text-[#2563EB]" />,
      sub: `${commercialMetrics.responseRate}% taxa resp.`,
    },
    {
      label: 'Leads interessados',
      value: commercialMetrics.interestedCount,
      delta: { text: 'Qualif. / Resp.', tone: 'neutral' as const },
      icon: <Target className="h-3.5 w-3.5 text-[#16A36A]" />,
      sub: 'Em conversa ativa',
    },
    {
      label: 'Vendas concluídas',
      value: commercialMetrics.salesCount,
      delta: periodStats.salesDelta,
      icon: <Award className="h-3.5 w-3.5 text-[#16A36A]" />,
      sub: 'Fechamentos confirmados',
    },
    {
      label: 'Taxa de conversão',
      value: `${commercialMetrics.conversionRate}%`,
      delta: { text: 'Sobre base', tone: 'neutral' as const },
      icon: <TrendingUp className="h-3.5 w-3.5 text-[#7C3AED]" />,
      sub: `${commercialMetrics.salesCount} de ${leads.length || 0} leads`,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visão geral"
        subtitle="Indicadores comerciais, desempenho de fila contínua e estado das conexões WhatsApp."
        status={
          <Badge variant={connectedInstances > 0 ? 'green' : 'amber'}>
            {connectedInstances > 0
              ? `${connectedInstances}/${instances.length} WhatsApp online`
              : 'WhatsApp desconectado'}
          </Badge>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => onNavigate('reports')}>
              Relatórios
            </Button>
            <Button variant="primary" size="sm" onClick={() => onNavigate(nextActionStep.tab)}>
              <span>{nextActionStep.label}</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </>
        }
      />

      {/* 7 Enterprise Commercial & Dispatch KPIs */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {primaryKpis.map((kpi) => (
          <div
            key={kpi.label}
            className="flex flex-col justify-between gap-2.5 rounded-[10px] border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] dark:border-slate-800 dark:bg-[#111622]"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="truncate text-[11px] font-medium text-[#667085] dark:text-slate-400">
                {kpi.label}
              </span>
              <span className="shrink-0">{kpi.icon}</span>
            </div>
            <div className="space-y-1">
              <div className="font-display text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#101828] dark:text-white">
                {kpi.value}
              </div>
              <div className="flex items-center justify-between gap-1 text-[10px]">
                <span className="truncate text-[#667085] dark:text-slate-400">{kpi.sub}</span>
                <span
                  className={`shrink-0 font-mono font-medium tabular-nums ${
                    kpi.delta.tone === 'up'
                      ? 'text-[#16A36A] dark:text-emerald-400'
                      : kpi.delta.tone === 'down'
                        ? 'text-[#DC2626] dark:text-red-400'
                        : 'text-[#667085] dark:text-slate-400'
                  }`}
                >
                  {kpi.delta.text}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Real-time Continuous Queue Health Strip (No artificial daily cap) */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] bg-[#F9FAFB] px-5 py-3 dark:border-slate-800 dark:bg-[#0E131D]">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#16A36A]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[#101828] dark:text-white">
              Estado da fila e integridade do provedor
            </span>
          </div>
          <Badge
            variant={
              operationalQueueStats.runningCount > 0
                ? 'green'
                : operationalQueueStats.pausedCount > 0
                  ? 'amber'
                  : 'gray'
            }
          >
            {operationalQueueStats.queueStatusLabel}
          </Badge>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] dark:divide-slate-800">
          {[
            { label: 'Total enviadas', value: operationalQueueStats.totalSent, cls: 'text-[#101828] dark:text-white' },
            { label: 'Entregues', value: operationalQueueStats.totalDelivered, cls: 'text-[#16A36A] dark:text-emerald-400' },
            { label: 'Pendentes', value: operationalQueueStats.campPending, cls: 'text-[#2563EB] dark:text-blue-400' },
            {
              label: 'Com falha',
              value: operationalQueueStats.totalFailed,
              cls: operationalQueueStats.totalFailed > 0 ? 'text-[#DC2626]' : 'text-[#667085]',
            },
            {
              label: 'Rejeitadas (provedor)',
              value: operationalQueueStats.campRejected,
              cls: operationalQueueStats.campRejected > 0 ? 'text-[#DC2626]' : 'text-[#667085]',
            },
          ].map((stat) => (
            <div key={stat.label} className="px-4 py-3 space-y-0.5">
              <p className="text-[11px] text-[#667085] dark:text-slate-400">{stat.label}</p>
              <p className={`font-display text-lg font-semibold tabular-nums ${stat.cls}`}>
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        {operationalQueueStats.pauseNotices.length > 0 && (
          <div className="border-t border-[#EAECF0] bg-[#FFFBEB] px-5 py-2.5 space-y-1 dark:border-slate-800 dark:bg-amber-950/20">
            {operationalQueueStats.pauseNotices.map((notice, idx) => (
              <p
                key={`${notice.source}_${idx}`}
                className={`text-xs ${
                  notice.tone === 'error'
                    ? 'text-[#B91C1C] dark:text-red-300'
                    : 'text-[#92400E] dark:text-amber-200'
                }`}
              >
                <strong className="font-semibold">{notice.source}:</strong> {notice.reason}
              </p>
            ))}
          </div>
        )}
      </Card>

      {/* Main Split: 8 cols Performance Chart & Recent Activity | 4 cols Operations Rail */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div className="space-y-5 lg:col-span-8">
          {/* Performance Chart with Period Toggle */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAECF0] pb-4 dark:border-slate-800">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
                  Desempenho por período ({periodDays} dias)
                </h2>
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#667085] dark:text-slate-400">
                  <span>
                    Enviadas:{' '}
                    <strong className="font-mono font-medium tabular-nums text-[#101828] dark:text-white">
                      {seriesTotals.sent}
                    </strong>{' '}
                    <span className="text-[11px]">({periodStats.sentDelta.text})</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Respostas:{' '}
                    <strong className="font-mono font-medium tabular-nums text-[#16A36A] dark:text-emerald-400">
                      {seriesTotals.replies}
                    </strong>{' '}
                    <span className="text-[11px]">({periodStats.repliesDelta.text})</span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Taxa média:{' '}
                    <strong className="font-mono font-medium tabular-nums text-[#2563EB] dark:text-blue-400">
                      {seriesTotals.avgRate}%
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Period Switcher */}
                <div className="inline-flex items-center rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-0.5 dark:border-slate-800 dark:bg-[#0E131D]">
                  {([7, 14, 30] as PeriodDays[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setPeriodDays(d)}
                      className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
                        periodDays === d
                          ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-[#111622] dark:text-white'
                          : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>

                {/* Chart Mode Switcher */}
                <div className="inline-flex items-center rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-0.5 dark:border-slate-800 dark:bg-[#0E131D]">
                  <button
                    type="button"
                    onClick={() => setChartView('bar')}
                    className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
                      chartView === 'bar'
                        ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-[#111622] dark:text-white'
                        : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
                    }`}
                  >
                    Barras
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartView('area')}
                    className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
                      chartView === 'area'
                        ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-[#111622] dark:text-white'
                        : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
                    }`}
                  >
                    Área
                  </button>
                </div>
              </div>
            </div>

            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height={256}>
                <ComposedChart
                  data={periodSeries}
                  margin={{ top: 8, right: 6, left: -18, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="outvanceAreaGreen" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#16A36A" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#16A36A" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="rgba(152, 162, 179, 0.22)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#667085', fontSize: 11 }}
                    axisLine={{ stroke: '#EAECF0' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="volume"
                    allowDecimals={false}
                    tick={{ fill: '#667085', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={40}
                  />
                  <YAxis
                    yAxisId="rate"
                    orientation="right"
                    domain={[0, (max: number) => Math.max(25, Math.ceil((max || 0) * 1.15))]}
                    tickFormatter={(value: number) => `${value}%`}
                    tick={{ fill: '#2563EB', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(22, 163, 106, 0.05)' }}
                    content={<CadenceChartTooltip />}
                  />
                  {chartView === 'bar' ? (
                    <Bar
                      yAxisId="volume"
                      dataKey="outbound"
                      name="Enviadas"
                      fill="#16A36A"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={26}
                    />
                  ) : (
                    <Area
                      yAxisId="volume"
                      type="monotone"
                      dataKey="outbound"
                      name="Enviadas"
                      stroke="#16A36A"
                      strokeWidth={2}
                      fill="url(#outvanceAreaGreen)"
                      activeDot={{ r: 4.5, fill: '#16A36A', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  )}
                  <Line
                    yAxisId="rate"
                    type="monotone"
                    dataKey="responseRate"
                    name="Taxa de resposta"
                    stroke="#2563EB"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 5, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {!seriesTotals.hasActivity && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EAECF0] pt-3 text-xs dark:border-slate-800">
                <p className="text-[#667085] dark:text-slate-400">
                  Sem envios registrados nos últimos {periodDays} dias.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('campaigns')}
                  className="cursor-pointer font-medium text-[#16A36A] hover:underline"
                >
                  Criar ou iniciar campanha →
                </button>
              </div>
            )}
          </Card>

          {/* Recent Activity Feed */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
                  Atividades recentes
                </h2>
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Últimos envios e respostas capturadas em tempo real
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('inbox')}
                className="inline-flex items-center gap-1 cursor-pointer text-xs font-medium text-[#16A36A] hover:underline dark:text-emerald-400"
              >
                {!isEscala && <Lock className="h-3 w-3 text-[#D97706]" aria-hidden="true" />}
                <span>{isEscala ? 'Abrir Inbox' : 'Inbox (Escala)'}</span>
              </button>
            </div>

            {messages.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Nenhuma atividade registrada até o momento.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-medium uppercase tracking-[0.04em] text-[#667085] dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-400">
                      <th className="px-4 py-2.5">Contato</th>
                      <th className="px-4 py-2.5">Direção</th>
                      <th className="px-4 py-2.5">Mensagem</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0] text-xs dark:divide-slate-800">
                    {messages.slice(0, 8).map((msg) => (
                      <tr
                        key={msg.id}
                        className="transition-colors hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40"
                      >
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <p className="font-medium text-[#101828] dark:text-white">
                            {msg.leadName || 'Contato'}
                          </p>
                          <p className="font-mono text-[11px] text-[#667085] dark:text-slate-400">
                            {formatPhoneDisplay(msg.phone)}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <Badge variant={msg.direction === 'outbound' ? 'gray' : 'green'}>
                            {msg.direction === 'outbound' ? 'Enviada' : 'Recebida'}
                          </Badge>
                        </td>
                        <td className="max-w-[280px] truncate px-4 py-2.5 text-[#475467] dark:text-slate-300">
                          {msg.body}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <Badge
                            variant={
                              msg.status === 'failed' || msg.status === 'rejected'
                                ? 'red'
                                : msg.status === 'received' ||
                                    msg.status === 'delivered' ||
                                    msg.status === 'read' ||
                                    msg.status === 'sent'
                                  ? 'green'
                                  : 'gray'
                            }
                          >
                            {msg.status === 'failed'
                              ? 'Falha'
                              : msg.status === 'rejected'
                                ? 'Rejeitada'
                                : msg.status === 'received'
                                  ? 'Recebida'
                                  : msg.status === 'delivered' || msg.status === 'read'
                                    ? 'Entregue'
                                    : msg.status === 'sent'
                                      ? 'Enviada'
                                      : 'Na fila'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        {/* Right 4 Cols: Active Campaigns, Active Agents, WhatsApp Connections, Funnel */}
        <div className="space-y-5 lg:col-span-4">
          {/* Active Campaigns */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
                Campanhas em andamento
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('campaigns')}
                className="cursor-pointer text-xs font-medium text-[#16A36A] hover:underline"
              >
                Ver todas
              </button>
            </div>
            {activeCampaigns.length === 0 ? (
              <div className="p-5 text-center space-y-2.5">
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Nenhuma campanha ativa ou pausada no momento.
                </p>
                <Button variant="secondary" size="xs" onClick={() => onNavigate('campaigns')}>
                  Ir para Campanhas
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-[#EAECF0] dark:divide-slate-800">
                {activeCampaigns.map((camp) => {
                  const total = Math.max(1, camp.totalLeads || 1);
                  const processed = camp.sentCount + camp.failedCount + (camp.rejectedCount ?? 0);
                  const pct = Math.min(100, Math.round((processed / total) * 100));
                  return (
                    <button
                      key={camp.id}
                      type="button"
                      onClick={() => onNavigate('campaigns')}
                      className="w-full cursor-pointer px-5 py-3 text-left transition-colors hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#101828] dark:text-white">
                          {camp.name}
                        </span>
                        <Badge variant={camp.status === 'em_execucao' ? 'green' : 'amber'}>
                          {camp.status === 'em_execucao' ? 'Em execução' : 'Pausada'}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#667085] tabular-nums dark:text-slate-400">
                        <span>
                          {camp.sentCount}/{camp.totalLeads} enviadas
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-[#EAECF0] dark:bg-slate-800">
                        <div
                          className={`h-full transition-all ${
                            camp.status === 'em_execucao' ? 'bg-[#16A36A]' : 'bg-[#D97706]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Active AI Agents */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
                  Agentes ativos
                </h2>
                {!isEscala && <Lock className="h-3.5 w-3.5 text-[#D97706]" />}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('ai_agents')}
                className="cursor-pointer text-xs font-medium text-[#16A36A] hover:underline"
              >
                {isEscala ? 'Gerenciar' : 'Ver Escala'}
              </button>
            </div>
            {!isEscala ? (
              <div className="p-5 space-y-2">
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Agentes IA estão disponíveis exclusivamente no Plano Escala. No Plano Pro o Disparador permanece liberado.
                </p>
                <Button variant="secondary" size="xs" onClick={() => onNavigate('billing')}>
                  Conhecer Plano Escala
                </Button>
              </div>
            ) : activeAgentsList.length === 0 ? (
              <div className="p-5 text-center space-y-2.5">
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Nenhum agente de IA ativado no momento.
                </p>
                <Button variant="secondary" size="xs" onClick={() => onNavigate('ai_agents')}>
                  Configurar Agente IA
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-[#EAECF0] dark:divide-slate-800">
                {activeAgentsList.slice(0, 4).map((agent) => {
                  const activeChats = aiLeadSessions.filter(
                    (s) => s.agentId === agent.id && s.status === 'active'
                  ).length;
                  return (
                    <div
                      key={agent.id}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] border border-[#EAECF0] bg-[#F9FAFB] text-[#16A36A] dark:border-slate-800 dark:bg-slate-800">
                          <Sparkles className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-[#101828] dark:text-white">
                            {agent.name}
                          </p>
                          <p className="truncate text-[11px] text-[#667085] dark:text-slate-400">
                            {agent.companyName || agent.businessNiche || 'Atendimento comercial'}
                          </p>
                        </div>
                      </div>
                      <Badge variant="green">{activeChats} ativa(s)</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* WhatsApp Connection States */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#EAECF0] px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
                Conexões WhatsApp
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('connections')}
                className="cursor-pointer text-xs font-medium text-[#16A36A] hover:underline"
              >
                Gerenciar
              </button>
            </div>

            {instances.length === 0 ? (
              <div className="space-y-2.5 p-5 text-center">
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Nenhuma instância conectada ainda.
                </p>
                <Button variant="primary" size="xs" onClick={() => onNavigate('connections')}>
                  Conectar WhatsApp
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-[#EAECF0] dark:divide-slate-800">
                {instances.map((inst) => (
                  <div
                    key={inst.id}
                    className="flex items-center justify-between gap-3 px-5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-[#101828] dark:text-white">
                        {inst.name}
                      </p>
                      <p className="truncate text-[11px] text-[#667085] dark:text-slate-400">
                        {ENGINE_LABELS[inst.engine]}
                        {inst.phoneNumber ? ` · ${formatPhoneDisplay(inst.phoneNumber)}` : ''}
                      </p>
                    </div>
                    <Badge
                      variant={
                        inst.status === 'connected'
                          ? 'green'
                          : inst.status === 'error' || inst.status === 'restricted'
                            ? 'red'
                            : 'gray'
                      }
                    >
                      {inst.status === 'connected' ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : inst.status === 'error' || inst.status === 'restricted' ? (
                        <AlertCircle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Clock className="h-3 w-3" aria-hidden="true" />
                      )}
                      {STATUS_LABELS[inst.status]}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Lead Funnel Breakdown */}
          <Card className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-[#EAECF0] pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
                  Estágio da base
                </h2>
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  {leads.length} lead(s) cadastrados
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leads')}
                className="cursor-pointer text-xs font-medium text-[#16A36A] hover:underline"
              >
                Ver leads
              </button>
            </div>
            <div className="space-y-2.5">
              {funnelDistribution.map((item) => (
                <div key={item.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-medium ${item.colors.text}`}>{item.label}</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#667085] dark:text-slate-300">
                      {item.count} ({item.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F2F4F7] dark:bg-slate-800">
                    <div
                      className={`h-full transition-all duration-150 ${item.colors.bgBar}`}
                      style={{ width: `${item.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
