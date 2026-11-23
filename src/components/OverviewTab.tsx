import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  QrCode,
  Users,
  Send,
  MessageSquare,
  TrendingUp,
  LayoutDashboard,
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
  type Campaign,
  type Lead,
  type LeadStage,
  type MessageLog,
  type WhatsAppInstance,
  type WorkspaceTab,
} from '../types';
import { ENGINE_LABELS, STATUS_LABELS } from '../types';
import { formatPhoneDisplay } from '../lib/spintax';
import { Badge, Button, Card, PageHeader, Skeleton } from './ui';

interface OverviewTabProps {
  instances: WhatsAppInstance[];
  leads: Lead[];
  campaigns: Campaign[];
  messages: MessageLog[];
  loading: boolean;
  onNavigate: (tab: WorkspaceTab) => void;
}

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
    stroke: '#64748B',
    text: 'text-[#475569] dark:text-slate-300',
    bgBar: 'bg-[#64748B]',
  },
  respondeu: {
    stroke: '#16A34A',
    text: 'text-[#166534] dark:text-emerald-400',
    bgBar: 'bg-[#16A34A]',
  },
  qualificado: {
    stroke: '#7C3AED',
    text: 'text-[#6D28D9] dark:text-violet-400',
    bgBar: 'bg-[#7C3AED]',
  },
  descartado: {
    stroke: '#94A3B8',
    text: 'text-[#64748B] dark:text-slate-400',
    bgBar: 'bg-[#94A3B8]',
  },
};

interface DailyCadencePoint {
  key: string;
  label: string;
  weekday: string;
  outbound: number;
  inbound: number;
  responseRate: number;
}

const WEEKDAY_SHORT_PT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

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
    <div className="min-w-[190px] space-y-1.5 rounded-[10px] border border-[#E2E5EB] bg-white px-3.5 py-2.5 shadow-lg dark:border-slate-700 dark:bg-[#101726]">
      <div className="flex items-center justify-between gap-3 border-b border-[#E2E5EB] pb-1.5 dark:border-slate-800">
        <span className="text-xs font-semibold text-[#090D16] dark:text-white">
          {point.label}
        </span>
        <span className="text-[11px] text-[#64748B] dark:text-slate-400">{point.weekday}</span>
      </div>
      <div className="space-y-1 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#475569] dark:text-slate-300">Mensagens enviadas</span>
          <span className="font-mono font-semibold tabular-nums text-[#090D16] dark:text-white">
            {point.outbound}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[#475569] dark:text-slate-300">Respostas recebidas</span>
          <span className="font-mono font-semibold tabular-nums text-[#16A34A] dark:text-emerald-400">
            {point.inbound}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-[#E2E5EB] pt-1 dark:border-slate-800">
          <span className="font-medium text-[#090D16] dark:text-slate-200">Taxa de resposta</span>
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
  loading,
  onNavigate,
}: OverviewTabProps) {
  const [chartView, setChartView] = useState<'bar' | 'area'>('bar');

  const connectedInstances = instances.filter((i) => i.status === 'connected').length;
  const outboundMessages = messages.filter(
    (m) => m.direction === 'outbound' && m.status !== 'failed'
  );
  const inboundMessages = messages.filter((m) => m.direction === 'inbound');
  const repliedLeadsCount = leads.filter(
    (l) => l.stage === 'respondeu' || l.stage === 'qualificado'
  ).length;
  const responseRate =
    outboundMessages.length > 0
      ? Math.round((inboundMessages.length / outboundMessages.length) * 100)
      : 0;

  const sevenDaySeries = useMemo<DailyCadencePoint[]>(() => {
    const days: DailyCadencePoint[] = [];
    const now = new Date();
    for (let offset = 6; offset >= 0; offset--) {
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
      }
    }

    return days.map((day) => ({
      ...day,
      responseRate:
        day.outbound > 0 ? Math.round((day.inbound / day.outbound) * 100) : 0,
    }));
  }, [messages]);

  const sevenDayTotals = useMemo(() => {
    const sent = sevenDaySeries.reduce((acc, d) => acc + d.outbound, 0);
    const replies = sevenDaySeries.reduce((acc, d) => acc + d.inbound, 0);
    const avgRate = sent > 0 ? Math.round((replies / sent) * 100) : 0;
    return {
      sent,
      replies,
      avgRate,
      hasActivity: sent > 0 || replies > 0,
    };
  }, [sevenDaySeries]);

  const funnelDistribution = useMemo(() => {
    const stages: LeadStage[] = [
      'novo',
      'contatado',
      'respondeu',
      'qualificado',
      'descartado',
    ];
    const total = leads.length;
    const radius = 52;
    const circumference = 2 * Math.PI * radius;
    let cumulativeFraction = 0;

    return stages.map((stage) => {
      const count = leads.filter((l) => l.stage === stage).length;
      const fraction = total > 0 ? count / total : 0;
      const dashLength = fraction * circumference;
      const dashOffset = -cumulativeFraction * circumference;
      cumulativeFraction += fraction;
      return {
        stage,
        label: STAGE_LABELS[stage],
        count,
        pct: total > 0 ? Math.round(fraction * 100) : 0,
        dashArray: `${dashLength.toFixed(2)} ${circumference.toFixed(2)}`,
        dashOffset: dashOffset.toFixed(2),
        colors: STAGE_CHART_COLORS[stage],
      };
    });
  }, [leads]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Skeleton className="h-96 lg:col-span-8" />
          <Skeleton className="h-96 lg:col-span-4" />
        </div>
      </div>
    );
  }

  const hasConnectedWhatsapp = connectedInstances > 0;
  const hasLeads = leads.length > 0;
  const hasCampaigns = campaigns.length > 0;
  const hasInboxActivity = inboundMessages.length > 0 || outboundMessages.length > 0;

  const nextActionStep: { label: string; tab: WorkspaceTab } = !hasConnectedWhatsapp
    ? { label: 'Conectar WhatsApp agora', tab: 'connections' }
    : !hasLeads
      ? { label: 'Importar primeiros leads', tab: 'leads' }
      : !hasCampaigns
        ? { label: 'Criar primeira campanha', tab: 'campaigns' }
        : { label: 'Abrir conversas no Inbox', tab: 'inbox' };

  const workflowSteps = [
    {
      num: '01',
      title: 'Conectar WhatsApp',
      status: hasConnectedWhatsapp
        ? `${connectedInstances} número(s) online`
        : instances.length > 0
          ? 'Escaneie o QR Code'
          : 'Nenhum número ainda',
      done: hasConnectedWhatsapp,
      tab: 'connections' as WorkspaceTab,
    },
    {
      num: '02',
      title: 'Base de Leads',
      status: hasLeads ? `${leads.length} contato(s) pronto(s)` : 'Adicione ou importe CSV',
      done: hasLeads,
      tab: 'leads' as WorkspaceTab,
    },
    {
      num: '03',
      title: 'Disparar Campanha',
      status: hasCampaigns
        ? `${campaigns.length} campanha(s) criada(s)`
        : 'Monte sua mensagem',
      done: hasCampaigns,
      tab: 'campaigns' as WorkspaceTab,
    },
    {
      num: '04',
      title: 'Atender no Inbox',
      status: hasInboxActivity
        ? `${inboundMessages.length} resposta(s) recebida(s)`
        : 'Acompanhe respostas aqui',
      done: inboundMessages.length > 0,
      tab: 'inbox' as WorkspaceTab,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<LayoutDashboard className="h-[18px] w-[18px] stroke-[1.75]" />}
        iconTone="gray"
        title="Visão Geral da Operação"
        subtitle="Acompanhamento consolidado de envios, respostas no WhatsApp e evolução do funil comercial."
        actions={
          <>
            <Button variant="secondary" onClick={() => onNavigate('ai_agents')}>
              Agentes IA &amp; Funil
            </Button>
            <Button variant="primary" onClick={() => onNavigate(nextActionStep.tab)}>
              <span>{nextActionStep.label}</span>
              <ArrowUpRight className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            </Button>
          </>
        }
      />

      {/* Unified Architectural 4-Cell Hairline Metric Strip */}
      <div className="grid grid-cols-1 overflow-hidden rounded-[12px] border border-[#E2E5EB] bg-white divide-y divide-[#E2E5EB] sm:grid-cols-2 lg:grid-cols-4 sm:divide-y-0 sm:divide-x dark:border-slate-800 dark:bg-[#101726] dark:divide-slate-800">
        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#475569] dark:text-slate-400">
            <span>WhatsApp conectados</span>
            <QrCode className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
          </div>
          <div className="font-display text-[30px] font-bold leading-none tracking-tight tabular-nums text-[#090D16] dark:text-white">
            {connectedInstances}
            <span className="ml-1 text-base font-medium text-[#64748B] dark:text-slate-400">
              / {instances.length}
            </span>
          </div>
          <p className="text-xs text-[#64748B] dark:text-slate-400">Prontos para envio</p>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#475569] dark:text-slate-400">
            <span>Leads na base</span>
            <Users className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          </div>
          <div className="font-display text-[30px] font-bold leading-none tracking-tight tabular-nums text-[#090D16] dark:text-white">
            {leads.length}
          </div>
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            {repliedLeadsCount} em resposta / qualificados
          </p>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#475569] dark:text-slate-400">
            <span>Mensagens enviadas</span>
            <Send className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
          </div>
          <div className="font-display text-[30px] font-bold leading-none tracking-tight tabular-nums text-[#090D16] dark:text-white">
            {outboundMessages.length}
          </div>
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            {campaigns.length} campanha(s) criada(s)
          </p>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-[#475569] dark:text-slate-400">
            <span>Respostas recebidas</span>
            <MessageSquare className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
          </div>
          <div className="flex items-baseline gap-2.5">
            <span className="font-display text-[30px] font-bold leading-none tracking-tight tabular-nums text-[#090D16] dark:text-white">
              {inboundMessages.length}
            </span>
            {outboundMessages.length > 0 && (
              <span className="font-mono text-xs font-semibold tabular-nums text-[#16A34A] dark:text-emerald-400">
                {responseRate}% taxa
              </span>
            )}
          </div>
          <p className="text-xs text-[#64748B] dark:text-slate-400">Capturadas no Inbox</p>
        </div>
      </div>

      {/* Asymmetric Studio Split Grid (8 cols Analytics & Ledger + 4 cols Sticky Operational Rail) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left 8 Cols: 7-Day Activity Chart + Recent Messages Ledger */}
        <div className="space-y-6 lg:col-span-8">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E5EB] pb-4 dark:border-slate-800">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-[#BFDBFE] bg-[#DBEAFE]/60 text-[#2563EB] dark:border-blue-800/60 dark:bg-blue-500/15 dark:text-blue-400">
                  <TrendingUp className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                    Envios vs. Taxa de Resposta (Últimos 7 dias)
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] dark:text-slate-400">
                    <span>
                      Enviadas:{' '}
                      <strong className="font-mono tabular-nums text-[#090D16] dark:text-white">
                        {sevenDayTotals.sent}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Respostas:{' '}
                      <strong className="font-mono tabular-nums text-[#16A34A] dark:text-emerald-400">
                        {sevenDayTotals.replies}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Taxa média:{' '}
                      <strong className="font-mono tabular-nums text-[#2563EB] dark:text-blue-400">
                        {sevenDayTotals.avgRate}%
                      </strong>
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1 rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] p-0.5 dark:border-slate-700 dark:bg-[#0A0F1A]">
                <button
                  type="button"
                  onClick={() => setChartView('bar')}
                  className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    chartView === 'bar'
                      ? 'bg-white font-semibold text-[#090D16] shadow-2xs dark:bg-[#101726] dark:text-white'
                      : 'text-[#475569] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Barras + Taxa
                </button>
                <button
                  type="button"
                  onClick={() => setChartView('area')}
                  className={`cursor-pointer rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    chartView === 'area'
                      ? 'bg-white font-semibold text-[#090D16] shadow-2xs dark:bg-[#101726] dark:text-white'
                      : 'text-[#475569] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Área + Taxa
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#090D16] dark:text-slate-200">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[#16A34A]" aria-hidden="true" />
                Mensagens enviadas (un.)
              </span>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#475569] dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-[2px] bg-[#2563EB]" aria-hidden="true" />
                Taxa de resposta (%)
              </span>
            </div>

            <div
              className="h-64 w-full min-w-0"
              role="img"
              aria-label="Gráfico comparando mensagens enviadas e taxa de resposta diária nos últimos 7 dias"
            >
              <ResponsiveContainer width="100%" height={256}>
                <ComposedChart
                  data={sevenDaySeries}
                  margin={{ top: 10, right: 6, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="outvanceBarGreen" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#16A34A" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#22C55E" stopOpacity={0.75} />
                    </linearGradient>
                    <linearGradient id="outvanceAreaGreen" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#16A34A" stopOpacity={0.25} />
                      <stop offset="100%" stopColor="#16A34A" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="rgba(148, 163, 184, 0.25)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={{ stroke: 'rgba(148, 163, 184, 0.35)' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="volume"
                    allowDecimals={false}
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <YAxis
                    yAxisId="rate"
                    orientation="right"
                    domain={[0, (max: number) => Math.max(25, Math.ceil((max || 0) * 1.15))]}
                    tickFormatter={(value: number) => `${value}%`}
                    tick={{ fill: '#2563EB', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(22, 163, 74, 0.06)' }}
                    content={<CadenceChartTooltip />}
                  />
                  {chartView === 'bar' ? (
                    <Bar
                      yAxisId="volume"
                      dataKey="outbound"
                      name="Mensagens enviadas"
                      fill="url(#outvanceBarGreen)"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                  ) : (
                    <Area
                      yAxisId="volume"
                      type="monotone"
                      dataKey="outbound"
                      name="Mensagens enviadas"
                      stroke="#16A34A"
                      strokeWidth={2.25}
                      fill="url(#outvanceAreaGreen)"
                      activeDot={{ r: 5, fill: '#16A34A', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  )}
                  <Line
                    yAxisId="rate"
                    type="monotone"
                    dataKey="responseRate"
                    name="Taxa de resposta"
                    stroke="#2563EB"
                    strokeWidth={2.25}
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#2563EB', strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: '#2563EB', stroke: '#FFFFFF', strokeWidth: 2 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            {!sevenDayTotals.hasActivity && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E5EB] pt-3 text-xs dark:border-slate-800">
                <p className="text-[#64748B] dark:text-slate-400">
                  Ainda sem envios nos últimos 7 dias. Dispare sua primeira campanha para acompanhar volume e taxa de resposta.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('campaigns')}
                  className="shrink-0 cursor-pointer font-semibold text-[#16A34A] hover:underline whitespace-nowrap dark:text-emerald-400"
                >
                  Ir para Campanhas
                </button>
              </div>
            )}
          </Card>

          {/* High-Density Recent Message Ledger */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E5EB] px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                Registro recente de mensagens
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('inbox')}
                className="cursor-pointer text-xs font-semibold text-[#16A34A] hover:underline dark:text-emerald-400"
              >
                Abrir Inbox
              </button>
            </div>

            {messages.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-[#64748B] dark:text-slate-400">
                  Nenhuma mensagem enviada ou recebida até o momento.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#E2E5EB] bg-[#F8F9FB] text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-400">
                      <th className="px-4 py-2.5">Lead</th>
                      <th className="px-4 py-2.5">Direção</th>
                      <th className="px-4 py-2.5">Conteúdo</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E5EB] text-xs dark:divide-slate-800">
                    {messages.slice(0, 8).map((msg) => (
                      <tr
                        key={msg.id}
                        className="transition-colors hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40"
                      >
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <p className="font-semibold text-[#090D16] dark:text-white">
                            {msg.leadName || 'Contato'}
                          </p>
                          <p className="font-mono text-[11px] text-[#64748B] dark:text-slate-400">
                            {formatPhoneDisplay(msg.phone)}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5">
                          <Badge variant={msg.direction === 'outbound' ? 'blue' : 'green'}>
                            {msg.direction === 'outbound' ? 'Enviada' : 'Recebida'}
                          </Badge>
                        </td>
                        <td className="max-w-[260px] truncate px-4 py-2.5 text-[#475569] dark:text-slate-300">
                          {msg.body}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <Badge
                            variant={
                              msg.status === 'failed'
                                ? 'red'
                                : msg.status === 'received' ||
                                    msg.status === 'delivered' ||
                                    msg.status === 'sent'
                                  ? 'green'
                                  : 'gray'
                            }
                          >
                            {msg.status === 'failed'
                              ? 'Falha'
                              : msg.status === 'received'
                                ? 'Recebida'
                                : msg.status === 'sent' || msg.status === 'delivered'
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

        {/* Right 4 Cols: Operational Launch Checklist + Lead Funnel + Numbers */}
        <div className="space-y-6 lg:col-span-4">
          {/* 4-Step Vertical Activation Timeline */}
          <Card padding="none" className="overflow-hidden">
            <div className="border-b border-[#E2E5EB] px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                Fluxo de Ativação (4 Passos)
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                Clique em qualquer etapa para configurar
              </p>
            </div>

            <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
              {workflowSteps.map((step) => (
                <button
                  key={step.num}
                  type="button"
                  onClick={() => onNavigate(step.tab)}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] font-mono text-[11px] font-bold tabular-nums ${
                        step.done
                          ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#16A34A]/20 dark:text-emerald-300'
                          : 'bg-[#F1F3F5] text-[#475569] dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {step.done ? (
                        <CheckCircle2 className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                      ) : (
                        step.num
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#090D16] dark:text-white">
                        {step.title}
                      </p>
                      <p className="truncate text-[11px] text-[#64748B] dark:text-slate-400">
                        {step.status}
                      </p>
                    </div>
                  </div>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-[#94A3B8] transition-colors group-hover:text-[#090D16] dark:group-hover:text-white"
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>
          </Card>

          {/* Lead Funnel Breakdown */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E5EB] pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                  Distribuição do Funil
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Estágio atual da base
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('leads')}
                className="cursor-pointer text-xs font-semibold text-[#16A34A] hover:underline dark:text-emerald-400"
              >
                Ver base
              </button>
            </div>

            <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
              <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
                <svg
                  viewBox="0 0 140 140"
                  className="h-32 w-32 -rotate-90"
                  role="img"
                  aria-label="Distribuição de leads por estágio"
                >
                  <circle
                    cx="70"
                    cy="70"
                    r="52"
                    fill="none"
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="14"
                  />
                  {leads.length > 0 &&
                    funnelDistribution.map((item) =>
                      item.count > 0 ? (
                        <circle
                          key={item.stage}
                          cx="70"
                          cy="70"
                          r="52"
                          fill="none"
                          stroke={item.colors.stroke}
                          strokeWidth="14"
                          strokeDasharray={item.dashArray}
                          strokeDashoffset={item.dashOffset}
                          strokeLinecap="butt"
                          className="transition-all duration-700"
                        />
                      ) : null
                    )}
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-display text-xl font-bold tabular-nums text-[#090D16] dark:text-white">
                    {leads.length}
                  </span>
                  <span className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                    Leads
                  </span>
                </div>
              </div>

              <div className="w-full flex-1 space-y-2">
                {funnelDistribution.map((item) => (
                  <div key={item.stage} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className={`font-semibold ${item.colors.text}`}>
                        {item.label}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#475569] dark:text-slate-300">
                        {item.count} ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-[4px] bg-[#F1F3F5] dark:bg-slate-800">
                      <div
                        className={`h-full transition-all duration-150 ${item.colors.bgBar}`}
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Card>

          {/* Connected Instances Status */}
          <Card padding="none" className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E5EB] px-5 py-3.5 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-[#090D16] dark:text-white">
                Números de WhatsApp
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('connections')}
                className="cursor-pointer text-xs font-semibold text-[#16A34A] hover:underline dark:text-emerald-400"
              >
                Gerenciar
              </button>
            </div>

            {instances.length === 0 ? (
              <div className="space-y-3 p-5 text-center">
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Nenhuma instância conectada ainda.
                </p>
                <Button variant="primary" size="sm" onClick={() => onNavigate('connections')}>
                  Conectar primeiro WhatsApp
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
                {instances.map((inst) => (
                  <div
                    key={inst.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#090D16] dark:text-white">
                        {inst.name}
                      </p>
                      <p className="truncate text-[11px] text-[#64748B] dark:text-slate-400">
                        {ENGINE_LABELS[inst.engine]}
                        {inst.phoneNumber ? ` · ${formatPhoneDisplay(inst.phoneNumber)}` : ''}
                      </p>
                    </div>
                    <Badge
                      variant={
                        inst.status === 'connected'
                          ? 'green'
                          : inst.status === 'error'
                            ? 'red'
                            : 'gray'
                      }
                    >
                      {inst.status === 'connected' ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : inst.status === 'error' ? (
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
        </div>
      </div>
    </div>
  );
}
