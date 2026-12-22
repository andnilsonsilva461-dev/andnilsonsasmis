import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  Clock,
  FileText,
  HelpCircle,
  ListChecks,
  Lock,
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Square,
  Trash2,
} from 'lucide-react';
import {
  DRAW_STRATEGY_LABELS,
  STAGE_LABELS,
  TEMPLATE_CATEGORIES,
  toTimestampMs,
  type AIAgent,
  type Campaign,
  type CampaignIntervalMode,
  type CampaignIntervalPreset,
  type CampaignMode,
  type CampaignQueueItem,
  type DrawStrategy,
  type Lead,
  type MessageTemplate,
  type TemplateSelectionMode,
  type TimestampValue,
  type WhatsAppInstance,
  type WorkspaceTab,
} from '../types';
import { renderProspectingMessage, resolveEffectivePool } from '../lib/spintax';
import type { LiveSessionVisual } from './ConnectionsTab';
import {
  Alert,
  Badge,
  Button,
  Card,
  DropdownMenu,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Td,
  Textarea,
  Th,
  Toast,
  type BadgeVariant,
  type DropdownMenuItem,
} from './ui';

interface CampaignsTabProps {
  campaigns: Campaign[];
  instances: WhatsAppInstance[];
  liveSessions: Record<string, LiveSessionVisual>;
  leads: Lead[];
  aiAgents: AIAgent[];
  messageTemplates: MessageTemplate[];
  initialSelectedTemplateId?: string;
  onClearInitialTemplate?: () => void;
  sellerName?: string;
  isEscala?: boolean;
  onNavigate?: (tab: WorkspaceTab) => void;
  onCreateCampaign: (data: {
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
    intervalMode: CampaignIntervalMode;
    intervalPreset: CampaignIntervalPreset;
    minDelaySec: number;
    maxDelaySec: number;
    mode: CampaignMode;
    totalLeads: number;
    aiAgentEnabled: boolean;
    aiAgentId: string;
    templateSelectionMode: TemplateSelectionMode;
    selectedTemplateIds: string[];
    selectedTemplateCategory: string;
  }) => Promise<Campaign | null | void>;
  onStartCampaign: (campaignId: string) => Promise<void>;
  onPauseCampaign: (campaignId: string) => Promise<void>;
  onResumeCampaign: (campaignId: string) => Promise<void>;
  onRetryFailedCampaign?: (
    campaignId: string
  ) => Promise<{ requeuedCount?: number; campaign?: Campaign }>;
  onCancelCampaign: (campaignId: string) => Promise<void>;
  onUpdateCampaignIntervals: (
    campaignId: string,
    patch: {
      intervalMode: CampaignIntervalMode;
      intervalPreset: CampaignIntervalPreset;
      minDelaySec: number;
      maxDelaySec: number;
      batchSize?: number;
      batchPauseSec?: number;
    }
  ) => Promise<void>;
  onFetchCampaignQueue: (campaignId: string) => Promise<CampaignQueueItem[]>;
  onToggleCampaignAI: (
    campaignId: string,
    aiAgentEnabled: boolean,
    aiAgentId: string
  ) => Promise<void>;
  onDeleteCampaign: (campaign: Campaign) => Promise<void>;
}

type CampaignFilterStatus = 'all' | 'running' | 'paused' | 'completed' | 'failed';

const DEFAULT_POOL = [
  '{{saudacao}}, {{nome_contato}}! Tudo bem? Vi o trabalho da {{nome_empresa}} em {{cidade}} e queria saber se hoje vocês já usam um site profissional para gerar novos clientes.',
  '{Oi|Olá}, {{nome_contato}}! Aqui é {{nome_vendedor}} da Outvance. Notei oportunidades na presença digital da {{nome_empresa}} e queria trocar uma ideia rápida.',
  '{{saudacao}}! Tudo certo aí na {{nome_empresa}}? Ajudamos empresas de {{segmento}} a atrair clientes todos os dias com soluções profissionais de alta conversão.',
];

const INTERVAL_PRESETS: Array<{
  id: CampaignIntervalPreset;
  label: string;
  fixedSec: number;
  varMinSec: number;
  varMaxSec: number;
  desc: string;
}> = [
  { id: '5s', label: '5 segundos', fixedSec: 5, varMinSec: 5, varMaxSec: 10, desc: 'Mínimo seguro (5s)' },
  { id: '30s', label: '30 segundos', fixedSec: 30, varMinSec: 25, varMaxSec: 40, desc: 'Ritmo equilibrado' },
  { id: '60s', label: '1 minuto', fixedSec: 60, varMinSec: 45, varMaxSec: 75, desc: 'Estável recomendado' },
  { id: '120s', label: '2 minutos', fixedSec: 120, varMinSec: 90, varMaxSec: 150, desc: 'Cadência moderada' },
  { id: '180s', label: '3 minutos', fixedSec: 180, varMinSec: 150, varMaxSec: 210, desc: 'Conservador' },
  { id: '300s', label: '5 minutos', fixedSec: 300, varMinSec: 240, varMaxSec: 360, desc: 'Alta integridade' },
  { id: '600s', label: '10 minutos', fixedSec: 600, varMinSec: 500, varMaxSec: 700, desc: 'Cadência longa' },
  { id: '900s', label: '15 minutos', fixedSec: 900, varMinSec: 780, varMaxSec: 1020, desc: 'Ultra conservador' },
  { id: 'custom', label: 'Personalizado', fixedSec: 45, varMinSec: 20, varMaxSec: 60, desc: 'Definido por você' },
];

function formatDelayLabel(sec: number): string {
  const clean = Math.max(0, Math.round(sec));
  if (clean >= 60 && clean % 60 === 0) {
    const mins = clean / 60;
    return `${mins} min`;
  }
  if (clean >= 60) {
    const mins = Math.floor(clean / 60);
    const rem = clean % 60;
    return `${mins}m ${rem}s`;
  }
  return `${clean}s`;
}

const HOW_TO_USE_STEPS = [
  {
    step: '01. Público e IA',
    title: 'Defina público e canal',
    desc: 'Escolha o WhatsApp conectado, o segmento de leads e se um Agente IA assume quando o cliente responder.',
  },
  {
    step: '02. Mensagens',
    title: 'Escolha os modelos',
    desc: 'Use 1 modelo, vários modelos ou uma categoria inteira da Biblioteca Outvance para distribuir sem repetir à toa.',
  },
  {
    step: '03. Cadência',
    title: 'Configure intervalos',
    desc: 'Defina envio fixo ou faixa variável respeitando a estabilidade da conta e os retornos do provedor WhatsApp.',
  },
  {
    step: '04. Fila no servidor',
    title: 'Controle a execução',
    desc: 'Inicie, pause ou retome a fila persistida a qualquer momento com monitoramento de saúde da conta.',
  },
];

const TARGET_STAGE_LABELS: Record<Campaign['targetStage'], string> = {
  novo: 'Somente leads Novos',
  contatado: 'Já Contatados (Follow-up)',
  respondeu: 'Leads que Responderam',
  qualificado: 'Leads Qualificados',
  todos: 'Todos os leads ativos',
};

const QUEUE_STATUS_META: Record<
  CampaignQueueItem['status'],
  { label: string; variant: BadgeVariant }
> = {
  pending: { label: 'Pendente', variant: 'gray' },
  processing: { label: 'Processando', variant: 'blue' },
  accepted_by_api: { label: 'Aceita no envio', variant: 'blue' },
  sent: { label: 'Enviada', variant: 'green' },
  delivered: { label: 'Entregue', variant: 'green' },
  read: { label: 'Lida', variant: 'darkGreen' },
  failed: { label: 'Falhou', variant: 'red' },
  rejected: { label: 'Rejeitada (provedor)', variant: 'red' },
  unknown: { label: 'Status desconhecido', variant: 'gray' },
  skipped_replied: { label: 'Pulada (já respondeu)', variant: 'amber' },
  skipped_optout: { label: 'Descadastrado', variant: 'amber' },
  skipped_duplicate: { label: 'Duplicada evitada', variant: 'gray' },
  cancelled: { label: 'Cancelada', variant: 'gray' },
};

function getCampaignStatusBadge(status: Campaign['status']): {
  label: string;
  variant: BadgeVariant;
  Icon: typeof Activity;
} {
  switch (status) {
    case 'em_execucao':
      return { label: 'Em execução', variant: 'green', Icon: Activity };
    case 'pausada':
      return { label: 'Pausada', variant: 'amber', Icon: Pause };
    case 'concluida':
      return { label: 'Concluída', variant: 'darkGreen', Icon: CheckCircle2 };
    case 'cancelada':
      return { label: 'Cancelada', variant: 'gray', Icon: Square };
    case 'erro':
      return { label: 'Pausada p/ proteção', variant: 'red', Icon: ShieldAlert };
    default:
      return { label: 'Rascunho', variant: 'gray', Icon: Clock };
  }
}

function formatDurationExact(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '< 1s';
  const totalSec = Math.floor(ms / 1000);
  if (totalSec === 0) return '< 1s';
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${String(mins).padStart(2, '0')}min`;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}min ${String(secs).padStart(2, '0')}s`;
  }
  if (mins > 0) return `${mins}min ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

function formatDateTimeFull(val?: TimestampValue | null): string {
  const ms = toTimestampMs(val ?? undefined);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatTimeShort(val?: TimestampValue | null): string {
  const ms = toTimestampMs(val ?? undefined);
  if (!ms) return '—';
  return new Date(ms).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function computeCampaignTiming(camp: Campaign, nowMs: number) {
  const startedMs = toTimestampMs(camp.startedAt);
  const completedMs = toTimestampMs(camp.completedAt);
  const pausedMs = toTimestampMs(camp.pausedAt);
  const updatedMs = toTimestampMs(camp.updatedAt);

  let endMs = 0;
  let durationLabel = 'Aguardando início';
  let durationSub = 'Fila ainda não iniciada';

  if (startedMs > 0) {
    if (completedMs >= startedMs) {
      endMs = completedMs;
      durationLabel = formatDurationExact(completedMs - startedMs);
      durationSub = 'Do 1º disparo à conclusão';
    } else if (camp.status === 'em_execucao') {
      endMs = Math.max(startedMs, nowMs);
      durationLabel = formatDurationExact(endMs - startedMs);
      const pending =
        camp.pendingCount ??
        Math.max(
          0,
          camp.totalLeads -
            (camp.sentCount + camp.failedCount + (camp.rejectedCount ?? 0) + (camp.skippedCount ?? 0))
        );
      const estSecPerMsg =
        camp.avgIntervalSec && camp.avgIntervalSec > 0
          ? camp.avgIntervalSec
          : camp.intervalMode === 'fixed'
            ? camp.minDelaySec
            : Math.round((camp.minDelaySec + camp.maxDelaySec) / 2);
      const etaMs = pending * estSecPerMsg * 1000;
      durationSub =
        pending > 0 ? `Em curso · Restante est. ~${formatDurationExact(etaMs)}` : 'Finalizando...';
    } else if (
      (camp.status === 'pausada' || camp.status === 'cancelada' || camp.status === 'erro') &&
      (pausedMs >= startedMs || updatedMs >= startedMs)
    ) {
      endMs = pausedMs >= startedMs ? pausedMs : updatedMs;
      durationLabel = formatDurationExact(endMs - startedMs);
      durationSub = camp.status === 'cancelada' ? 'Até o cancelamento' : 'Tempo ativo até a pausa';
    } else if (updatedMs >= startedMs) {
      endMs = updatedMs;
      durationLabel = formatDurationExact(updatedMs - startedMs);
      durationSub = 'Até a última atualização';
    }
  }

  const avgSec =
    camp.avgIntervalSec && camp.avgIntervalSec > 0
      ? camp.avgIntervalSec
      : camp.intervalMode === 'fixed'
        ? camp.minDelaySec
        : Math.round((camp.minDelaySec + camp.maxDelaySec) / 2);
  const msgsPerHour = avgSec > 0 ? Math.max(1, Math.round(3600 / avgSec)) : 0;

  return {
    startedMs,
    completedMs,
    pausedMs,
    endMs,
    durationLabel,
    durationSub,
    avgSec,
    msgsPerHour,
  };
}

export function CampaignsTab({
  campaigns,
  instances,
  liveSessions,
  leads,
  aiAgents,
  messageTemplates,
  initialSelectedTemplateId,
  onClearInitialTemplate,
  sellerName,
  isEscala = true,
  onNavigate,
  onCreateCampaign,
  onStartCampaign,
  onPauseCampaign,
  onResumeCampaign,
  onRetryFailedCampaign,
  onCancelCampaign,
  onUpdateCampaignIntervals,
  onFetchCampaignQueue,
  onToggleCampaignAI,
  onDeleteCampaign,
}: CampaignsTabProps) {
  const activeLibraryTemplates = useMemo(
    () =>
      messageTemplates.filter(
        (t) => t.status !== 'pending_approval' && t.status !== 'archived'
      ),
    [messageTemplates]
  );

  const [showHowTo, setShowHowTo] = useState(false);
  const [showBuilder, setShowBuilder] = useState(Boolean(initialSelectedTemplateId));
  const [builderStep, setBuilderStep] = useState<1 | 2 | 3>(1);

  const [statusFilter, setStatusFilter] = useState<CampaignFilterStatus>('all');
  const [campaignSearch, setCampaignSearch] = useState('');

  const [name, setName] = useState('');
  const [instanceId, setInstanceId] = useState(instances[0]?.id || 'auto_rotate');
  const [targetStage, setTargetStage] = useState<Campaign['targetStage']>('novo');
  const [targetNiche, setTargetNiche] = useState<string>('');
  const defaultAgent = aiAgents.find((a) => a.enabled) || aiAgents[0];
  const [aiAgentEnabled, setAiAgentEnabled] = useState(
    () => Boolean(isEscala && aiAgents.length > 0)
  );
  const [aiAgentId, setAiAgentId] = useState(defaultAgent?.id || '');
  const userToggledAiRef = useRef(false);

  useEffect(() => {
    if (defaultAgent?.id && !aiAgentId) {
      setAiAgentId(defaultAgent.id);
    }
    if (isEscala && aiAgents.length > 0 && !userToggledAiRef.current && !aiAgentEnabled) {
      setAiAgentEnabled(true);
    }
  }, [isEscala, aiAgents.length, defaultAgent?.id, aiAgentId, aiAgentEnabled]);

  // Step 2
  const [templateSelectionMode, setTemplateSelectionMode] = useState<TemplateSelectionMode>(
    initialSelectedTemplateId ? 'single' : activeLibraryTemplates.length > 0 ? 'multiple' : 'custom'
  );
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<string[]>(
    initialSelectedTemplateId ? [initialSelectedTemplateId] : []
  );
  const [selectedTemplateCategory, setSelectedTemplateCategory] = useState<string>(
    TEMPLATE_CATEGORIES[0]
  );
  const [tplSearch, setTplSearch] = useState('');
  const [tplCatFilter, setTplCatFilter] = useState<string>('ALL');

  const [messagePool, setMessagePool] = useState<string[]>(DEFAULT_POOL);
  const [drawStrategy, setDrawStrategy] = useState<DrawStrategy>('shuffle_no_repeat');
  const [shuffleLeads, setShuffleLeads] = useState(true);

  // Step 3
  const [intervalMode, setIntervalMode] = useState<CampaignIntervalMode>('variable');
  const [intervalPreset, setIntervalPreset] = useState<CampaignIntervalPreset>('60s');
  const [builderDelayUnit, setBuilderDelayUnit] = useState<'seconds' | 'minutes'>('minutes');
  const [minDelaySec, setMinDelaySec] = useState(45);
  const [maxDelaySec, setMaxDelaySec] = useState(75);
  const [minDelayDraft, setMinDelayDraft] = useState('0.75');
  const [maxDelayDraft, setMaxDelayDraft] = useState('1.25');
  const [batchSize, setBatchSize] = useState(15);
  const [batchPauseSec, setBatchPauseSec] = useState(120);
  const [mode, setMode] = useState<CampaignMode>('real');
  const [activeVarIdx, setActiveVarIdx] = useState(0);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');
  const enteredStep3AtRef = useRef<number>(0);
  const startAfterCreateRef = useRef<boolean>(false);

  // Campaign Control & Inspectors
  const [executionToast, setExecutionToast] = useState<{
    message: string;
    variant: 'success' | 'error' | 'info';
  } | null>(null);
  const [queueActionError, setQueueActionError] = useState('');
  const [intervalError, setIntervalError] = useState('');
  const [actionBusyCampId, setActionBusyCampId] = useState<string | null>(null);
  const [togglingAiCampId, setTogglingAiCampId] = useState<string | null>(null);
  const [editingIntervalCampId, setEditingIntervalCampId] = useState<string | null>(null);
  const [editIntMode, setEditIntMode] = useState<CampaignIntervalMode>('variable');
  const [editIntPreset, setEditIntPreset] = useState<CampaignIntervalPreset>('60s');
  const [editDelayUnit, setEditDelayUnit] = useState<'seconds' | 'minutes'>('minutes');
  const [editIntMin, setEditIntMin] = useState(60);
  const [editIntMax, setEditIntMax] = useState(90);
  const [editIntMinDraft, setEditIntMinDraft] = useState('1');
  const [editIntMaxDraft, setEditIntMaxDraft] = useState('1.5');
  const [editBatchSize, setEditBatchSize] = useState(15);
  const [editBatchPause, setEditBatchPause] = useState(120);

  const [queueCampId, setQueueCampId] = useState<string | null>(null);
  const [queueItemsMap, setQueueItemsMap] = useState<Record<string, CampaignQueueItem[]>>({});
  const [loadingQueueId, setLoadingQueueId] = useState<string | null>(null);
  const [confirmDeleteCamp, setConfirmDeleteCamp] = useState<Campaign | null>(null);
  const [queueStatusFilter, setQueueStatusFilter] = useState<
    'all' | 'sent' | 'failed' | 'skipped' | 'pending'
  >('all');
  const [queueSearch, setQueueSearch] = useState('');
  const [expandedBodyItemIds, setExpandedBodyItemIds] = useState<Record<string, boolean>>({});
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const hasRunningCampaign = useMemo(
    () => campaigns.some((c) => c.status === 'em_execucao'),
    [campaigns]
  );

  useEffect(() => {
    if (!hasRunningCampaign) return;
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasRunningCampaign]);

  useEffect(() => {
    if (initialSelectedTemplateId) {
      setShowBuilder(true);
      setTemplateSelectionMode('single');
      setSelectedTemplateIds([initialSelectedTemplateId]);
      onClearInitialTemplate?.();
    }
  }, [initialSelectedTemplateId, onClearInitialTemplate]);

  useEffect(() => {
    if (instances.length === 0) return;
    if (
      instanceId !== 'auto_rotate' &&
      (!instanceId || !instances.some((i) => i.id === instanceId))
    ) {
      setInstanceId(instances[0].id);
    }
  }, [instances, instanceId]);

  const connectedInstances = useMemo(
    () => instances.filter((i) => (liveSessions[i.id]?.status || i.status) === 'connected'),
    [instances, liveSessions]
  );

  const selectedInstanceId =
    instanceId || (connectedInstances.length > 1 ? 'auto_rotate' : instances[0]?.id || '');

  const effectiveAgentId = aiAgentId || defaultAgent?.id || '';
  const selectedAgent = useMemo(
    () => aiAgents.find((a) => a.id === effectiveAgentId) || defaultAgent || null,
    [aiAgents, effectiveAgentId, defaultAgent]
  );

  const safeActiveVarIdx = Math.min(activeVarIdx, Math.max(0, messagePool.length - 1));

  const availableNiches = useMemo(() => {
    const counts = new Map<string, number>();
    for (const l of leads) {
      if (l.stage === 'descartado') continue;
      const n = (l.niche || '').trim() || 'Geral';
      counts.set(n, (counts.get(n) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([nameNiche, total]) => ({ name: nameNiche, total }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [leads]);

  const matchingLeadsForBuilder = useMemo(() => {
    return leads.filter((l) => {
      if (l.stage === 'descartado') return false;
      if (targetStage !== 'todos' && l.stage !== targetStage) return false;
      if (targetNiche && ((l.niche || '').trim() || 'Geral') !== targetNiche) return false;
      return true;
    });
  }, [leads, targetStage, targetNiche]);

  const sampleLead = useMemo(() => {
    const base = matchingLeadsForBuilder[0] || leads[0];
    if (base) {
      return {
        name: base.name,
        company: base.company || base.name,
        role: base.role || '',
        city: base.city || '',
        service: 'solução profissional',
        sellerName: sellerName || 'Equipe Outvance',
      };
    }
    return {
      name: 'Carlos Mendes',
      company: 'Clínica Odonto Prime',
      role: 'Odontologia',
      city: 'Curitiba',
      service: 'solução profissional',
      sellerName: sellerName || 'Equipe Outvance',
    };
  }, [matchingLeadsForBuilder, leads, sellerName]);

  const resolvedLibraryTemplates = useMemo(() => {
    if (templateSelectionMode === 'custom') return [];
    if (templateSelectionMode === 'category') {
      return activeLibraryTemplates.filter((t) => t.category === selectedTemplateCategory);
    }
    return activeLibraryTemplates.filter((t) => selectedTemplateIds.includes(t.id));
  }, [
    templateSelectionMode,
    activeLibraryTemplates,
    selectedTemplateCategory,
    selectedTemplateIds,
  ]);

  const filteredTemplatesPicker = useMemo(() => {
    const q = tplSearch.trim().toLowerCase();
    return activeLibraryTemplates.filter((t) => {
      if (tplCatFilter !== 'ALL' && t.category !== tplCatFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q)
      );
    });
  }, [activeLibraryTemplates, tplSearch, tplCatFilter]);

  const activePreviewText = useMemo(() => {
    if (templateSelectionMode !== 'custom') {
      const firstTpl = resolvedLibraryTemplates[0];
      if (!firstTpl) return 'Selecione pelo menos 1 modelo da biblioteca ao lado para visualizar.';
      return renderProspectingMessage(firstTpl.body, sampleLead);
    }
    const currentTpl = messagePool[safeActiveVarIdx] || messagePool[0] || '';
    return renderProspectingMessage(currentTpl, sampleLead);
  }, [
    templateSelectionMode,
    resolvedLibraryTemplates,
    messagePool,
    safeActiveVarIdx,
    sampleLead,
  ]);

  const fleetTelemetry = useMemo(() => {
    let running = 0;
    let paused = 0;
    let completed = 0;
    let withFailures = 0;
    let pending = 0;
    let sent = 0;
    let delivered = 0;
    let failed = 0;
    let rejected = 0;
    for (const c of campaigns) {
      if (c.status === 'em_execucao') running += 1;
      if (c.status === 'pausada' || c.status === 'erro') paused += 1;
      if (c.status === 'concluida') completed += 1;
      const rej = c.rejectedCount ?? 0;
      if (c.status === 'erro' || c.failedCount > 0 || rej > 0) withFailures += 1;
      const skp = c.skippedCount ?? 0;
      pending +=
        c.pendingCount ?? Math.max(0, c.totalLeads - (c.sentCount + c.failedCount + rej + skp));
      sent += c.sentCount;
      delivered += c.deliveredCount ?? 0;
      failed += c.failedCount;
      rejected += rej;
    }
    const deliveryRate = sent > 0 ? Math.round((delivered / sent) * 100) : 0;
    return {
      total: campaigns.length,
      running,
      paused,
      completed,
      withFailures,
      pending,
      sent,
      delivered,
      failed,
      rejected,
      deliveryRate,
    };
  }, [campaigns]);

  const visibleCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (statusFilter === 'running' && c.status !== 'em_execucao') return false;
      if (statusFilter === 'paused' && c.status !== 'pausada' && c.status !== 'erro') return false;
      if (statusFilter === 'completed' && c.status !== 'concluida') return false;
      if (
        statusFilter === 'failed' &&
        c.status !== 'erro' &&
        c.failedCount === 0 &&
        (c.rejectedCount ?? 0) === 0
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.targetNiche || '').toLowerCase().includes(q) ||
        (c.pauseReason || '').toLowerCase().includes(q)
      );
    });
  }, [campaigns, statusFilter, campaignSearch]);

  const inspectedCampaign = useMemo(
    () => (queueCampId ? campaigns.find((c) => c.id === queueCampId) || null : null),
    [campaigns, queueCampId]
  );

  const editingIntervalCampaign = useMemo(
    () =>
      editingIntervalCampId
        ? campaigns.find((c) => c.id === editingIntervalCampId) || null
        : null,
    [campaigns, editingIntervalCampId]
  );

  function formatUnitDraft(sec: number, unit: 'seconds' | 'minutes'): string {
    return unit === 'minutes' ? String(Number((sec / 60).toFixed(2))) : String(Math.round(sec));
  }

  function handleSelectPreset(preset: (typeof INTERVAL_PRESETS)[number]) {
    setIntervalPreset(preset.id);
    if (preset.id === 'custom') return;
    const nextUnit: 'seconds' | 'minutes' = preset.fixedSec >= 60 ? 'minutes' : 'seconds';
    setBuilderDelayUnit(nextUnit);
    if (intervalMode === 'fixed') {
      setMinDelaySec(preset.fixedSec);
      setMaxDelaySec(preset.fixedSec);
      setMinDelayDraft(formatUnitDraft(preset.fixedSec, nextUnit));
      setMaxDelayDraft(formatUnitDraft(preset.fixedSec, nextUnit));
    } else {
      setMinDelaySec(preset.varMinSec);
      setMaxDelaySec(preset.varMaxSec);
      setMinDelayDraft(formatUnitDraft(preset.varMinSec, nextUnit));
      setMaxDelayDraft(formatUnitDraft(preset.varMaxSec, nextUnit));
    }
  }

  function handleSelectEditPreset(preset: (typeof INTERVAL_PRESETS)[number]) {
    setEditIntPreset(preset.id);
    if (preset.id === 'custom') return;
    const nextUnit: 'seconds' | 'minutes' = preset.fixedSec >= 60 ? 'minutes' : 'seconds';
    setEditDelayUnit(nextUnit);
    if (editIntMode === 'fixed') {
      setEditIntMin(preset.fixedSec);
      setEditIntMax(preset.fixedSec);
      setEditIntMinDraft(formatUnitDraft(preset.fixedSec, nextUnit));
      setEditIntMaxDraft(formatUnitDraft(preset.fixedSec, nextUnit));
    } else {
      setEditIntMin(preset.varMinSec);
      setEditIntMax(preset.varMaxSec);
      setEditIntMinDraft(formatUnitDraft(preset.varMinSec, nextUnit));
      setEditIntMaxDraft(formatUnitDraft(preset.varMaxSec, nextUnit));
    }
  }

  function handleChangeIntervalMode(nextMode: CampaignIntervalMode) {
    setIntervalMode(nextMode);
    if (nextMode === 'fixed') {
      const safeVal = Math.max(5, minDelaySec);
      setMinDelaySec(safeVal);
      setMaxDelaySec(safeVal);
      setMinDelayDraft(formatUnitDraft(safeVal, builderDelayUnit));
      setMaxDelayDraft(formatUnitDraft(safeVal, builderDelayUnit));
    } else {
      const safeMin = Math.max(5, minDelaySec);
      const safeMax = Math.max(safeMin + 10, maxDelaySec);
      setMinDelaySec(safeMin);
      setMaxDelaySec(safeMax);
      setMinDelayDraft(formatUnitDraft(safeMin, builderDelayUnit));
      setMaxDelayDraft(formatUnitDraft(safeMax, builderDelayUnit));
    }
  }

  function handleToggleTemplatePick(tplId: string) {
    if (templateSelectionMode === 'single') {
      setSelectedTemplateIds([tplId]);
      return;
    }
    setSelectedTemplateIds((prev) =>
      prev.includes(tplId) ? prev.filter((id) => id !== tplId) : [...prev, tplId]
    );
  }

  function handleUpdatePoolItem(idx: number, val: string) {
    setMessagePool((prev) => prev.map((item, i) => (i === idx ? val : item)));
  }

  function handleInsertVariable(token: string) {
    setMessagePool((prev) =>
      prev.map((item, i) =>
        i === safeActiveVarIdx
          ? item + (item.endsWith(' ') || item.length === 0 ? '' : ' ') + token
          : item
      )
    );
  }

  function handleAddVariation() {
    if (messagePool.length >= 10) return;
    const nextIndex = messagePool.length;
    setMessagePool((prev) => [
      ...prev,
      '{{saudacao}}, {{nome_contato}}! Tudo bem por aí na {{nome_empresa}}?',
    ]);
    setActiveVarIdx(nextIndex);
  }

  function handleRemoveVariation(idx: number) {
    if (messagePool.length <= 1) return;
    setMessagePool((prev) => prev.filter((_, i) => i !== idx));
    setActiveVarIdx(Math.max(0, idx - 1));
  }

  function handleNextStep() {
    setFormError('');
    if (builderStep === 1) {
      if (name.trim().length < 2) {
        setFormError('Dê um nome para sua campanha (mínimo 2 letras) antes de avançar.');
        return;
      }
      setBuilderStep(2);
      return;
    }
    if (builderStep === 2) {
      if (templateSelectionMode === 'custom') {
        const valid = messagePool.map((m) => m.trim()).filter((m) => m.length >= 3);
        if (valid.length === 0) {
          setFormError('Escreva pelo menos 1 mensagem antes de avançar.');
          return;
        }
      } else if (resolvedLibraryTemplates.length === 0) {
        setFormError('Selecione pelo menos 1 modelo da biblioteca antes de avançar.');
        return;
      }
      enteredStep3AtRef.current = Date.now();
      setBuilderStep(3);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (builderStep < 3) {
      handleNextStep();
      return;
    }
    if (Date.now() - enteredStep3AtRef.current < 350) {
      return;
    }
    setFormError('');
    if (name.trim().length < 2) {
      setBuilderStep(1);
      setFormError('Informe um nome para a campanha.');
      return;
    }
    if (!selectedInstanceId) {
      setBuilderStep(1);
      setFormError(
        'Cadastre e selecione um WhatsApp na aba "Conexões WhatsApp" antes de criar.'
      );
      return;
    }

    let finalPool: string[] = [];
    let finalIds: string[] = [];

    if (templateSelectionMode === 'custom') {
      finalPool = messagePool
        .map((m) => m.trim().slice(0, 2000))
        .filter((m) => m.length >= 3)
        .slice(0, 10);
      if (finalPool.length === 0) {
        setBuilderStep(2);
        setFormError('Escreva pelo menos 1 mensagem com no mínimo 3 caracteres.');
        return;
      }
    } else {
      if (resolvedLibraryTemplates.length === 0) {
        setBuilderStep(2);
        setFormError('Selecione pelo menos 1 modelo da biblioteca.');
        return;
      }
      finalIds = resolvedLibraryTemplates.map((t) => t.id);
      finalPool = resolvedLibraryTemplates.map((t) => t.body).slice(0, 15);
    }

    const safeMin = Math.max(5, Math.round(Number(minDelaySec) || 5));
    const safeMax =
      intervalMode === 'fixed'
        ? safeMin
        : Math.max(safeMin, Math.round(Number(maxDelaySec) || safeMin));

    setCreating(true);
    const shouldStartNow = startAfterCreateRef.current;
    startAfterCreateRef.current = false;
    try {
      const created = await onCreateCampaign({
        name: name.trim(),
        instanceId: selectedInstanceId,
        targetStage,
        targetNiche: targetNiche || '',
        messageTemplate: finalPool[0],
        drawStrategy,
        messagePool: finalPool,
        shuffleLeads,
        batchSize: Math.min(500, Math.max(0, Number(batchSize) || 0)),
        batchPauseSec: Math.min(1800, Math.max(0, Number(batchPauseSec) || 0)),
        intervalMode,
        intervalPreset,
        minDelaySec: safeMin,
        maxDelaySec: safeMax,
        mode,
        totalLeads: matchingLeadsForBuilder.length,
        aiAgentEnabled: isEscala ? aiAgentEnabled : false,
        aiAgentId: isEscala && aiAgentEnabled ? effectiveAgentId : '',
        templateSelectionMode,
        selectedTemplateIds: finalIds,
        selectedTemplateCategory:
          templateSelectionMode === 'category' ? selectedTemplateCategory : '',
      });
      setName('');
      setTargetNiche('');
      userToggledAiRef.current = false;
      setAiAgentEnabled(Boolean(isEscala && aiAgents.length > 0));
      setBuilderStep(1);
      setShowBuilder(false);

      if (shouldStartNow && created?.id) {
        try {
          await onStartCampaign(created.id);
          setExecutionToast({
            variant: 'success',
            message: `Campanha "${created.name}" criada e disparo iniciado no servidor!`,
          });
        } catch (startErr) {
          setExecutionToast({
            variant: 'error',
            message:
              startErr instanceof Error
                ? `Campanha salva, mas não iniciou: ${startErr.message}`
                : 'Campanha salva como rascunho, mas falhou ao iniciar.',
          });
        }
      } else {
        setExecutionToast({
          variant: 'success',
          message:
            isEscala && aiAgentEnabled
              ? 'Campanha salva com Agente IA ativo: clique em Iniciar quando quiser disparar.'
              : 'Campanha salva com fila inteligente pronta para disparo controlado.',
        });
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao criar campanha.');
    } finally {
      setCreating(false);
    }
  }

  async function handleQueueAction(
    camp: Campaign,
    action: 'start' | 'pause' | 'resume' | 'cancel' | 'retry_failed'
  ) {
    setActionBusyCampId(camp.id);
    setExecutionToast(null);
    setQueueActionError('');
    try {
      if (action === 'start') {
        await onStartCampaign(camp.id);
        setExecutionToast({
          variant: 'success',
          message: `Fila controlada da campanha "${camp.name}" iniciada no servidor.`,
        });
      } else if (action === 'pause') {
        await onPauseCampaign(camp.id);
        setExecutionToast({
          variant: 'info',
          message: camp.aiAgentEnabled
            ? `Disparo da campanha "${camp.name}" pausado. O Agente IA segue respondendo os contatos já abordados.`
            : `Disparo da campanha "${camp.name}" pausado com segurança.`,
        });
      } else if (action === 'resume') {
        await onResumeCampaign(camp.id);
        setExecutionToast({
          variant: 'success',
          message: `Fila da campanha "${camp.name}" retomada do ponto exato onde parou.`,
        });
      } else if (action === 'retry_failed') {
        if (!onRetryFailedCampaign) return;
        const res = await onRetryFailedCampaign(camp.id);
        setExecutionToast({
          variant: 'success',
          message: `${res.requeuedCount || 'Os'} contato(s) com falha recolocados na fila da campanha "${camp.name}".`,
        });
      } else {
        await onCancelCampaign(camp.id);
        setExecutionToast({
          variant: 'info',
          message: `Campanha "${camp.name}" cancelada.`,
        });
      }
      if (queueCampId === camp.id) {
        const items = await onFetchCampaignQueue(camp.id);
        setQueueItemsMap((prev) => ({ ...prev, [camp.id]: items }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao executar ação na campanha.';
      setExecutionToast({ variant: 'error', message: msg });
      if (queueCampId === camp.id) {
        setQueueActionError(msg);
      }
    } finally {
      setActionBusyCampId(null);
    }
  }

  async function handleOpenInspectQueue(camp: Campaign) {
    setQueueCampId(camp.id);
    setQueueActionError('');
    setQueueStatusFilter('all');
    setQueueSearch('');
    setLoadingQueueId(camp.id);
    try {
      const items = await onFetchCampaignQueue(camp.id);
      setQueueItemsMap((prev) => ({ ...prev, [camp.id]: items }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar fila.';
      setQueueActionError(msg);
      setExecutionToast({ variant: 'error', message: msg });
    } finally {
      setLoadingQueueId(null);
    }
  }

  function openIntervalEditor(camp: Campaign) {
    const safeMin = Math.max(5, camp.minDelaySec || 30);
    const safeMax = Math.max(safeMin, camp.maxDelaySec || safeMin);
    const unit: 'seconds' | 'minutes' = safeMin >= 60 ? 'minutes' : 'seconds';
    setIntervalError('');
    setEditingIntervalCampId(camp.id);
    setEditIntMode(camp.intervalMode || 'variable');
    setEditIntPreset(camp.intervalPreset || 'custom');
    setEditDelayUnit(unit);
    setEditIntMin(safeMin);
    setEditIntMax(safeMax);
    setEditIntMinDraft(formatUnitDraft(safeMin, unit));
    setEditIntMaxDraft(formatUnitDraft(safeMax, unit));
    setEditBatchSize(camp.batchSize ?? 15);
    setEditBatchPause(camp.batchPauseSec ?? 120);
  }

  async function handleSaveCampaignIntervals(campId: string) {
    setActionBusyCampId(campId);
    setIntervalError('');
    try {
      const safeMin = Math.max(5, Math.round(Number(editIntMin) || 5));
      const safeMax =
        editIntMode === 'fixed'
          ? safeMin
          : Math.max(safeMin, Math.round(Number(editIntMax) || safeMin));
      await onUpdateCampaignIntervals(campId, {
        intervalMode: editIntMode,
        intervalPreset: editIntPreset,
        minDelaySec: safeMin,
        maxDelaySec: safeMax,
        batchSize: Math.max(0, Number(editBatchSize) || 0),
        batchPauseSec: Math.max(0, Number(editBatchPause) || 0),
      });
      setEditingIntervalCampId(null);
      setExecutionToast({ variant: 'success', message: 'Intervalos de envio atualizados.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao salvar intervalos.';
      setIntervalError(msg);
      setExecutionToast({ variant: 'error', message: msg });
    } finally {
      setActionBusyCampId(null);
    }
  }

  async function handleToggleCardAI(
    camp: Campaign,
    nextEnabled: boolean,
    nextAgentId: string
  ) {
    setTogglingAiCampId(camp.id);
    try {
      const resolvedAgentId = nextEnabled
        ? nextAgentId || defaultAgent?.id || ''
        : nextAgentId || camp.aiAgentId || '';
      await onToggleCampaignAI(camp.id, nextEnabled, resolvedAgentId);
      setExecutionToast({
        variant: 'success',
        message: nextEnabled
          ? `Agente IA ativado na campanha "${camp.name}". Quem responder (mesmo após pausar o disparo) será atendido automaticamente.`
          : `Agente IA desativado na campanha "${camp.name}".`,
      });
    } catch (err) {
      setExecutionToast({
        variant: 'error',
        message:
          err instanceof Error ? err.message : 'Erro ao atualizar Agente IA da campanha.',
      });
    } finally {
      setTogglingAiCampId(null);
    }
  }

  const selectedWhatsappLabel =
    selectedInstanceId === 'auto_rotate'
      ? `Revezar entre conectados (${connectedInstances.length} online)`
      : instances.find((i) => i.id === selectedInstanceId)?.name || 'Nenhum selecionado';

  const summaryMessageCount =
    templateSelectionMode === 'custom' ? messagePool.length : resolvedLibraryTemplates.length;

  return (
    <div className="space-y-6">
      {executionToast && (
        <Toast
          message={executionToast.message}
          variant={executionToast.variant}
          onClose={() => setExecutionToast(null)}
        />
      )}

      <PageHeader
        breadcrumbs={[
          { label: 'Execução', onClick: () => onNavigate?.('overview') },
          { label: 'Campanhas' },
        ]}
        icon={<Send className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        title="Campanhas & Fila Inteligente"
        subtitle="Disparos sequenciais controlados no servidor com fila contínua persistente, proteção à saúde da conta e distribuição de modelos."
        status={
          <Badge variant={connectedInstances.length > 0 ? 'green' : 'amber'}>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                connectedInstances.length > 0 ? 'bg-[#16A36A]' : 'bg-[#D97706]'
              }`}
            />
            {connectedInstances.length}/{instances.length} WhatsApp(s) online
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {onNavigate && (
              <Button variant="secondary" size="sm" onClick={() => onNavigate('templates')}>
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Biblioteca ({activeLibraryTemplates.length})</span>
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setShowHowTo((v) => !v)}>
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>{showHowTo ? 'Ocultar guia' : 'Como funciona'}</span>
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setFormError('');
                setBuilderStep(1);
                setShowBuilder(true);
              }}
            >
              <Plus className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Nova Campanha</span>
            </Button>
          </div>
        }
      />

      {/* Unified 4-Cell Fleet Telemetry Strip */}
      <div className="rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] dark:divide-slate-800 overflow-hidden">
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Situação da fila
          </p>
          <p className="text-2xl font-bold text-[#101828] dark:text-white font-display tabular-nums">
            {fleetTelemetry.running > 0
              ? `${fleetTelemetry.running} ativa(s)`
              : fleetTelemetry.paused > 0
                ? `${fleetTelemetry.paused} pausada(s)`
                : `${fleetTelemetry.total} salva(s)`}
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400 tabular-nums">
            {connectedInstances.length}/{instances.length} WhatsApp(s) conectados
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Contatos pendentes
          </p>
          <p className="text-2xl font-bold text-[#101828] dark:text-white font-display tabular-nums">
            {fleetTelemetry.pending}
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400">
            Fila contínua sem limite diário fixo
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Enviadas &amp; Entregues
          </p>
          <p className="text-2xl font-bold text-[#16A36A] dark:text-emerald-400 font-display tabular-nums">
            {fleetTelemetry.sent}
            <span className="ml-2 text-sm font-semibold text-[#2563EB] dark:text-blue-400">
              · {fleetTelemetry.delivered} entr.
            </span>
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400 tabular-nums">
            {fleetTelemetry.deliveryRate}% entrega confirmada
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Falhas &amp; Rejeições
          </p>
          <p className="text-2xl font-bold text-[#DC2626] dark:text-red-400 font-display tabular-nums">
            {fleetTelemetry.rejected}
            <span className="ml-2 text-sm font-semibold text-[#667085] dark:text-slate-400">
              rej. · {fleetTelemetry.failed} falhas
            </span>
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400">
            Rejeitadas pelo provedor / falhas
          </p>
        </div>
      </div>

      {/* Collapsible 4-Step Architectural Guide */}
      {showHowTo && (
        <div className="rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622] overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#EAECF0] px-5 py-3 bg-[#F9FAFB] dark:border-slate-800 dark:bg-[#0E131D]">
            <h3 className="text-xs font-semibold text-[#101828] dark:text-white">
              Arquitetura de Disparos Controlados
            </h3>
            <Button variant="ghost" size="xs" onClick={() => setShowHowTo(false)}>
              Ocultar guia
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] dark:divide-slate-800">
            {HOW_TO_USE_STEPS.map((item) => (
              <div key={item.step} className="p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[#16A36A] dark:text-emerald-400 font-mono">
                  {item.step}
                </p>
                <p className="text-sm font-semibold text-[#101828] dark:text-white">
                  {item.title}
                </p>
                <p className="text-xs text-[#667085] leading-relaxed dark:text-slate-400">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {(connectedInstances.length === 0 || leads.length === 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {connectedInstances.length === 0 && (
            <Alert
              variant="warning"
              action={
                onNavigate ? (
                  <Button variant="primary" size="xs" onClick={() => onNavigate('connections')}>
                    <span>Conectar WhatsApp</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                ) : undefined
              }
            >
              <strong>Falta conectar o WhatsApp:</strong> leia o QR Code para poder iniciar o disparo real.
            </Alert>
          )}

          {leads.length === 0 && (
            <Alert
              variant="info"
              action={
                onNavigate ? (
                  <Button variant="secondary" size="xs" onClick={() => onNavigate('leads')}>
                    <span>Importar Leads</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                ) : undefined
              }
            >
              <strong>Falta importar contatos:</strong> adicione ou importe leads antes de disparar.
            </Alert>
          )}
        </div>
      )}

      {/* Filter Tabs + Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs
          variant="underline"
          value={statusFilter}
          onChange={(id) => setStatusFilter(id as CampaignFilterStatus)}
          items={[
            { id: 'all', label: 'Todas', count: fleetTelemetry.total },
            { id: 'running', label: 'Em execução', count: fleetTelemetry.running },
            { id: 'paused', label: 'Pausadas', count: fleetTelemetry.paused },
            { id: 'completed', label: 'Concluídas', count: fleetTelemetry.completed },
            { id: 'failed', label: 'Com falhas', count: fleetTelemetry.withFailures },
          ]}
        />

        <div className="relative w-full sm:w-64 shrink-0">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#98A2B3]"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={campaignSearch}
            onChange={(e) => setCampaignSearch(e.target.value)}
            placeholder="Buscar campanha..."
            className="pl-9 h-9 text-xs"
          />
        </div>
      </div>

      {/* Campaigns Execution Ledger Table */}
      {campaigns.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Send className="h-6 w-6" aria-hidden="true" />}
            title="Nenhuma campanha salva ainda"
            description="Monte sua primeira campanha em 3 etapas com envio sequencial controlado e fila persistente no servidor."
            action={
              <Button
                variant="primary"
                onClick={() => {
                  setFormError('');
                  setBuilderStep(1);
                  setShowBuilder(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Nova Campanha</span>
              </Button>
            }
          />
        </Card>
      ) : visibleCampaigns.length === 0 ? (
        <Card className="p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#101828] dark:text-white">
            Nenhuma campanha encontrada para este filtro
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400">
            Ajuste o filtro de status ou a busca acima para visualizar suas campanhas.
          </p>
        </Card>
      ) : (
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <Th>Campanha &amp; Público</Th>
                <Th>Instância</Th>
                <Th>Status</Th>
                <Th>Progresso</Th>
                <Th>Enviadas / Entr.</Th>
                <Th>Pendentes / Falhas</Th>
                <Th>Agente IA</Th>
                <Th className="text-right">Ações</Th>
              </TableRow>
            </TableHead>
            <TableBody>
              {visibleCampaigns.map((camp) => {
                const inst =
                  camp.instanceId === 'auto_rotate'
                    ? null
                    : instances.find((i) => i.id === camp.instanceId);
                const liveInstStatus =
                  camp.instanceId === 'auto_rotate'
                    ? connectedInstances.length > 0
                      ? 'connected'
                      : 'disconnected'
                    : inst
                      ? liveSessions[inst.id]?.status || inst.status
                      : 'disconnected';
                const statusBadge = getCampaignStatusBadge(camp.status);
                const StatusIcon = statusBadge.Icon;
                const rejectedCount = camp.rejectedCount ?? 0;
                const deliveredCount = camp.deliveredCount ?? 0;
                const skippedCount = camp.skippedCount ?? 0;
                const pendingCount =
                  camp.pendingCount ??
                  Math.max(
                    0,
                    camp.totalLeads - (camp.sentCount + camp.failedCount + rejectedCount + skippedCount)
                  );
                const progress =
                  camp.totalLeads > 0
                    ? Math.min(
                        100,
                        Math.round(
                          ((camp.sentCount + camp.failedCount + rejectedCount + skippedCount) /
                            camp.totalLeads) *
                            100
                        )
                      )
                    : 0;
                const isBusy = actionBusyCampId === camp.id;
                const assignedAgent = aiAgents.find((a) => a.id === camp.aiAgentId);

                const menuItems: DropdownMenuItem[] = [
                  {
                    label: 'Detalhes & Fila de contatos',
                    icon: <ListChecks className="h-3.5 w-3.5" />,
                    onClick: () => void handleOpenInspectQueue(camp),
                  },
                  {
                    label: 'Ajustar intervalos',
                    icon: <Sliders className="h-3.5 w-3.5" />,
                    onClick: () => openIntervalEditor(camp),
                  },
                  ...(onRetryFailedCampaign &&
                  camp.status !== 'em_execucao' &&
                  camp.status !== 'cancelada' &&
                  camp.failedCount + (camp.rejectedCount ?? 0) > 0
                    ? [
                        {
                          label: `Reenviar falhas (${camp.failedCount + (camp.rejectedCount ?? 0)})`,
                          icon: <RotateCcw className="h-3.5 w-3.5" />,
                          onClick: () => void handleQueueAction(camp, 'retry_failed'),
                        },
                      ]
                    : []),
                  ...(camp.status === 'em_execucao' ||
                  camp.status === 'pausada' ||
                  camp.status === 'erro'
                    ? [
                        {
                          label: 'Cancelar campanha',
                          icon: <Square className="h-3.5 w-3.5" />,
                          onClick: () => void handleQueueAction(camp, 'cancel'),
                        },
                      ]
                    : []),
                  ...(isEscala
                    ? [
                        {
                          label: camp.aiAgentEnabled ? 'Desativar Agente IA' : 'Ativar Agente IA',
                          icon: <Bot className="h-3.5 w-3.5" />,
                          disabled: togglingAiCampId === camp.id,
                          onClick: () =>
                            void handleToggleCardAI(
                              camp,
                              !camp.aiAgentEnabled,
                              camp.aiAgentId || defaultAgent?.id || ''
                            ),
                        },
                      ]
                    : [
                        {
                          label: 'Agente IA (Plano Escala)',
                          icon: <Lock className="h-3.5 w-3.5" />,
                          onClick: () => onNavigate?.('billing'),
                        },
                      ]),
                  {
                    label: 'Excluir campanha',
                    icon: <Trash2 className="h-3.5 w-3.5" />,
                    danger: true,
                    disabled: camp.status === 'em_execucao',
                    dividerBefore: true,
                    onClick: () => setConfirmDeleteCamp(camp),
                  },
                ];

                return (
                  <TableRow
                    key={camp.id}
                    onClick={() => void handleOpenInspectQueue(camp)}
                    className="cursor-pointer"
                  >
                    <Td>
                      <div className="min-w-0 max-w-[240px] space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate font-semibold text-[#101828] dark:text-white">
                            {camp.name}
                          </p>
                          {camp.mode === 'simulacao' && (
                            <Badge variant="amber">Simulação</Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-[#667085] dark:text-slate-400">
                          {STAGE_LABELS[camp.targetStage as keyof typeof STAGE_LABELS] || 'Todos'}
                          {camp.targetNiche ? ` · ${camp.targetNiche}` : ''} ·{' '}
                          {camp.intervalMode === 'fixed'
                            ? `${camp.minDelaySec}s`
                            : `${camp.minDelaySec}–${camp.maxDelaySec}s`}
                        </p>
                        {camp.pauseReason && (
                          <p className="truncate text-[11px] font-medium text-[#B45309] dark:text-amber-400">
                            Pausa: {camp.pauseReason}
                          </p>
                        )}
                      </div>
                    </Td>

                    <Td>
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            inst?.pausedManually
                              ? 'bg-[#D97706]'
                              : liveInstStatus === 'connected'
                                ? 'bg-[#16A36A]'
                                : 'bg-[#DC2626]'
                          }`}
                        />
                        <span className="text-xs font-medium text-[#344054] dark:text-slate-200">
                          {camp.instanceId === 'auto_rotate'
                            ? 'Revezar conectados'
                            : inst?.name || 'Removido'}
                        </span>
                      </div>
                    </Td>

                    <Td>
                      <Badge variant={statusBadge.variant}>
                        <StatusIcon className="h-3 w-3" aria-hidden="true" />
                        <span>{statusBadge.label}</span>
                      </Badge>
                    </Td>

                    <Td>
                      <div className="w-28 space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#667085] dark:text-slate-400">
                          <span className="font-semibold text-[#101828] dark:text-white">
                            {progress}%
                          </span>
                          <span>{camp.totalLeads}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAECF0] dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-[#16A36A] transition-all duration-300"
                            style={{ width: `${progress}%` }}
                          />
                        </div>
                      </div>
                    </Td>

                    <Td className="font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-[#16A36A] dark:text-emerald-400">
                        {camp.sentCount}
                      </span>
                      <span className="text-[#667085] dark:text-slate-400">
                        {' '}
                        / {deliveredCount} entr.
                      </span>
                    </Td>

                    <Td className="font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-[#101828] dark:text-white">
                        {pendingCount}
                      </span>
                      <span className="text-[#667085] dark:text-slate-400"> pend.</span>
                      {(camp.failedCount > 0 || rejectedCount > 0) && (
                        <span className="ml-1.5 text-[#DC2626] dark:text-red-400">
                          · {camp.failedCount + rejectedCount} falhas
                        </span>
                      )}
                    </Td>

                    <Td>
                      {!isEscala ? (
                        <span className="inline-flex items-center gap-1 text-xs text-[#667085] dark:text-slate-400">
                          <Lock className="h-3 w-3 text-[#D97706]" aria-hidden="true" />
                          <span>Plano Escala</span>
                        </span>
                      ) : camp.aiAgentEnabled ? (
                        <Badge variant="purple">
                          <Bot className="h-3 w-3" aria-hidden="true" />
                          <span>{assignedAgent?.name || 'IA Ativa'}</span>
                        </Badge>
                      ) : (
                        <span className="text-xs text-[#667085] dark:text-slate-400">
                          Disparo direto
                        </span>
                      )}
                    </Td>

                    <Td className="text-right">
                      <div
                        className="inline-flex items-center justify-end gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {camp.status === 'rascunho' && (
                          <Button
                            variant="primary"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => void handleQueueAction(camp, 'start')}
                          >
                            <Play className="h-3 w-3" aria-hidden="true" />
                            <span>Iniciar</span>
                          </Button>
                        )}
                        {camp.status === 'em_execucao' && (
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => void handleQueueAction(camp, 'pause')}
                          >
                            <Pause className="h-3 w-3 text-[#D97706]" aria-hidden="true" />
                            <span>Pausar</span>
                          </Button>
                        )}
                        {(camp.status === 'pausada' || camp.status === 'erro') && (
                          <Button
                            variant="primary"
                            size="xs"
                            disabled={isBusy}
                            onClick={() => void handleQueueAction(camp, 'resume')}
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            <span>Retomar</span>
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => void handleOpenInspectQueue(camp)}
                        >
                          Fila
                        </Button>
                        <DropdownMenu items={menuItems} />
                      </div>
                    </Td>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* MODAL: 3-STEP GUIDED WIZARD BUILDER */}
      <Modal
        open={showBuilder}
        onClose={() => setShowBuilder(false)}
        title="Nova Campanha com Fila Inteligente"
        subtitle="Configure público, modelos de envio e cadência em 3 etapas guiadas."
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div>
              {builderStep > 1 ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setFormError('');
                    setBuilderStep((s) => (s === 3 ? 2 : 1));
                  }}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Voltar</span>
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setShowBuilder(false)}>
                  Cancelar
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="gray" className="tabular-nums">
                {matchingLeadsForBuilder.length} lead(s) no público
              </Badge>
              {builderStep < 3 ? (
                <Button key="wizard-next-step" type="button" variant="carbon" onClick={handleNextStep}>
                  <span>{builderStep === 1 ? 'Próximo: Modelos' : 'Próximo: Intervalos'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    key="wizard-save-draft"
                    type="submit"
                    form="campaign-wizard-form"
                    variant="secondary"
                    disabled={creating}
                    onClick={() => {
                      startAfterCreateRef.current = false;
                    }}
                  >
                    <span>{creating ? 'Salvando...' : 'Salvar Rascunho'}</span>
                  </Button>
                  <Button
                    key="wizard-submit-campaign"
                    type="submit"
                    form="campaign-wizard-form"
                    variant="primary"
                    disabled={creating}
                    onClick={() => {
                      startAfterCreateRef.current = true;
                    }}
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>{creating ? 'Iniciando...' : 'Salvar e Iniciar Agora'}</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        }
      >
        <form id="campaign-wizard-form" onSubmit={handleCreateSubmit} className="space-y-5">
          {/* Stepper Header */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#EAECF0] pb-4 dark:border-slate-800">
            {[
              { num: 1 as const, label: '1. Público, WhatsApp e IA' },
              { num: 2 as const, label: `2. Modelos & Mensagens (${summaryMessageCount})` },
              { num: 3 as const, label: '3. Intervalos & Proteção' },
            ].map((st) => {
              const isActive = builderStep === st.num;
              const isDone = builderStep > st.num;
              return (
                <button
                  key={st.num}
                  type="button"
                  onClick={() => {
                    setFormError('');
                    if (st.num === 3) {
                      enteredStep3AtRef.current = Date.now();
                    }
                    setBuilderStep(st.num);
                  }}
                  className={`inline-flex items-center gap-2 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#101828] text-white dark:bg-white dark:text-[#101828]'
                      : isDone
                        ? 'bg-[#ECFDF5] text-[#15803D] border border-[#A7F3D0] dark:bg-[#16A36A]/20 dark:text-emerald-300 dark:border-emerald-800/60'
                        : 'bg-[#F9FAFB] text-[#667085] border border-[#EAECF0] hover:text-[#101828] dark:bg-[#0E131D] dark:text-slate-300 dark:border-slate-700'
                  }`}
                >
                  {isDone && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  <span>{st.label}</span>
                </button>
              );
            })}
          </div>

          {/* STEP 1 */}
          {builderStep === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  id="camp-name"
                  label="Nome da campanha"
                  type="text"
                  required
                  placeholder="Ex: Prospecção Clínicas — Curitiba"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />

                <Select
                  id="camp-instance"
                  label="WhatsApp remetente"
                  value={selectedInstanceId}
                  onChange={(e) => setInstanceId(e.target.value)}
                >
                  {instances.length === 0 ? (
                    <option value="">Nenhum WhatsApp cadastrado</option>
                  ) : (
                    <>
                      <option value="auto_rotate">
                        Revezar entre conectados ({connectedInstances.length} online)
                      </option>
                      {instances.map((inst) => {
                        const online =
                          (liveSessions[inst.id]?.status || inst.status) === 'connected';
                        return (
                          <option key={inst.id} value={inst.id}>
                            {inst.name} ({online ? 'Conectado' : 'Offline'})
                          </option>
                        );
                      })}
                    </>
                  )}
                </Select>

                <Select
                  id="camp-niche"
                  label="Nicho / Base de CSV"
                  value={targetNiche}
                  onChange={(e) => setTargetNiche(e.target.value)}
                >
                  <option value="">Todos os nichos da base</option>
                  {availableNiches.map((n) => (
                    <option key={n.name} value={n.name}>
                      {n.name} ({n.total})
                    </option>
                  ))}
                </Select>

                <Select
                  id="camp-stage"
                  label="Estágio dos leads"
                  value={targetStage}
                  onChange={(e) => setTargetStage(e.target.value as Campaign['targetStage'])}
                >
                  {(Object.keys(TARGET_STAGE_LABELS) as Campaign['targetStage'][]).map((key) => (
                    <option key={key} value={key}>
                      {TARGET_STAGE_LABELS[key]}
                    </option>
                  ))}
                </Select>
              </div>

              {!isEscala ? (
                <Alert
                  variant="warning"
                  icon={<Lock className="h-4 w-4" />}
                  title="Agente de IA disponível no Plano Escala"
                  action={
                    onNavigate ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          setShowBuilder(false);
                          onNavigate('billing');
                        }}
                      >
                        Ver Plano Escala
                      </Button>
                    ) : undefined
                  }
                >
                  Você precisa ter o Plano Escala para adicionar um Agente de IA às campanhas. No Plano Pro apenas o Disparador está liberado.
                </Alert>
              ) : (
                <div
                  className={`rounded-[10px] border p-4 space-y-4 transition-colors duration-150 ${
                    aiAgentEnabled
                      ? 'border-[#DDD6FE] bg-[#F5F3FF]/60 dark:border-violet-800/60 dark:bg-violet-950/20'
                      : 'border-[#EAECF0] bg-[#F9FAFB] dark:border-slate-800 dark:bg-[#0E131D]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={`h-9 w-9 rounded-[8px] flex items-center justify-center shrink-0 ${
                          aiAgentEnabled
                            ? 'bg-[#EDE9FE] text-[#7C3AED] dark:bg-violet-500/20 dark:text-violet-300'
                            : 'bg-white border border-[#EAECF0] text-[#667085] dark:bg-[#111622] dark:border-slate-700 dark:text-slate-400'
                        }`}
                      >
                        <Bot className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                      </div>
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-[#101828] dark:text-white">
                          Adicionar agente de IA
                        </p>
                        <p className="text-xs text-[#667085] dark:text-slate-400">
                          {aiAgentEnabled
                            ? 'O agente recebe o modelo inicial enviado e continua a negociação no WhatsApp automaticamente quando o lead responder.'
                            : 'Desativado: apenas envia a fila programada, sem resposta automática da IA.'}
                        </p>
                      </div>
                    </div>

                    <Button
                      variant={aiAgentEnabled ? 'subtle' : 'secondary'}
                      size="sm"
                      role="switch"
                      aria-checked={aiAgentEnabled}
                      onClick={() => {
                        userToggledAiRef.current = true;
                        const next = !aiAgentEnabled;
                        setAiAgentEnabled(next);
                        if (next && !aiAgentId && defaultAgent) {
                          setAiAgentId(defaultAgent.id);
                        }
                      }}
                    >
                      {aiAgentEnabled ? 'IA Ativada' : 'Ativar agente de IA'}
                    </Button>
                  </div>

                  {aiAgentEnabled && (
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-[#DDD6FE]/70 items-start dark:border-violet-800/40">
                      <div className="md:col-span-5">
                        <Select
                          id="camp-ai-agent"
                          label="Selecionar agente responsável"
                          value={effectiveAgentId}
                          onChange={(e) => setAiAgentId(e.target.value)}
                        >
                          {aiAgents.length === 0 ? (
                            <option value="">Agente Comercial Padrão</option>
                          ) : (
                            aiAgents.map((agent) => (
                              <option key={agent.id} value={agent.id}>
                                {agent.name} — {agent.companyName}
                              </option>
                            ))
                          )}
                        </Select>
                      </div>

                      <div className="md:col-span-7 rounded-[8px] border border-[#EAECF0] bg-white p-3.5 text-xs space-y-1 dark:border-slate-800 dark:bg-[#111622]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#101828] dark:text-white">
                            {selectedAgent?.name || 'Agente IA Padrão'} (
                            {selectedAgent?.companyName || 'Minha Empresa'})
                          </span>
                          {onNavigate && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowBuilder(false);
                                onNavigate('ai_agents');
                              }}
                              className="text-[#7C3AED] hover:underline font-semibold cursor-pointer dark:text-violet-300"
                            >
                              Editar treinamento →
                            </button>
                          )}
                        </div>
                        <p className="text-[#667085] dark:text-slate-300">
                          {selectedAgent?.specialty ||
                            'Especialista consultivo na venda de serviços e atendimento comercial.'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 2 */}
          {builderStep === 2 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  {
                    id: 'single' as const,
                    title: '1 Modelo da Biblioteca',
                    desc: 'Usa o mesmo modelo aprovado em toda a fila',
                  },
                  {
                    id: 'multiple' as const,
                    title: 'Vários Modelos',
                    desc: 'Distribui aleatoriamente sem repetir abordagem',
                  },
                  {
                    id: 'category' as const,
                    title: 'Categoria Inteira',
                    desc: 'Roda todos os modelos ativos da categoria',
                  },
                  {
                    id: 'custom' as const,
                    title: 'Texto Livre Manual',
                    desc: 'Escrever variações próprias na hora',
                  },
                ].map((opt) => {
                  const active = templateSelectionMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setTemplateSelectionMode(opt.id);
                        setFormError('');
                        if (opt.id === 'single' && selectedTemplateIds.length > 1) {
                          setSelectedTemplateIds([selectedTemplateIds[0]]);
                        }
                      }}
                      className={`rounded-[9px] border p-3 text-left transition-colors duration-150 cursor-pointer space-y-1 ${
                        active
                          ? 'border-[#101828] bg-[#101828] text-white dark:border-white dark:bg-white dark:text-[#101828]'
                          : 'border-[#EAECF0] bg-[#F9FAFB] text-[#101828] hover:bg-white dark:border-slate-800 dark:bg-[#0E131D] dark:text-white'
                      }`}
                    >
                      <p className="text-xs font-semibold">{opt.title}</p>
                      <p
                        className={`text-xs leading-snug ${
                          active
                            ? 'text-slate-300 dark:text-slate-600'
                            : 'text-[#667085] dark:text-slate-400'
                        }`}
                      >
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {templateSelectionMode !== 'custom' ? (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <div className="lg:col-span-7 space-y-3">
                    {templateSelectionMode === 'category' ? (
                      <div className="rounded-[9px] border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-3 dark:border-slate-800 dark:bg-[#0E131D]">
                        <Select
                          id="camp-tpl-cat"
                          label="Selecione a categoria comercial"
                          value={selectedTemplateCategory}
                          onChange={(e) => setSelectedTemplateCategory(e.target.value)}
                        >
                          {TEMPLATE_CATEGORIES.map((cat) => {
                            const countCat = activeLibraryTemplates.filter(
                              (t) => t.category === cat
                            ).length;
                            return (
                              <option key={cat} value={cat}>
                                {cat} ({countCat} modelos ativos)
                              </option>
                            );
                          })}
                        </Select>
                        <p className="text-xs text-[#15803D] font-semibold dark:text-emerald-300 tabular-nums">
                          {resolvedLibraryTemplates.length} modelo(s) desta categoria serão distribuídos entre os leads.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <Input
                            type="text"
                            value={tplSearch}
                            onChange={(e) => setTplSearch(e.target.value)}
                            placeholder="Filtrar modelos por nome ou texto..."
                          />
                          <Select
                            aria-label="Filtrar categoria dos modelos"
                            value={tplCatFilter}
                            onChange={(e) => setTplCatFilter(e.target.value)}
                          >
                            <option value="ALL">Todas as categorias</option>
                            {TEMPLATE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </Select>
                        </div>

                        {templateSelectionMode === 'multiple' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-[#667085] tabular-nums dark:text-slate-400">
                              {selectedTemplateIds.length} modelo(s) selecionado(s)
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() =>
                                  setSelectedTemplateIds((prev) => {
                                    const merged = new Set(prev);
                                    for (const t of filteredTemplatesPicker) merged.add(t.id);
                                    return Array.from(merged);
                                  })
                                }
                              >
                                Selecionar visíveis ({filteredTemplatesPicker.length})
                              </Button>
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() =>
                                  setSelectedTemplateIds(
                                    activeLibraryTemplates
                                      .filter((t) => t.isFavorite)
                                      .map((t) => t.id)
                                  )
                                }
                              >
                                Só favoritos
                              </Button>
                              {selectedTemplateIds.length > 0 && (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setSelectedTemplateIds([])}
                                >
                                  Limpar
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="max-h-[260px] overflow-y-auto divide-y divide-[#EAECF0] dark:divide-slate-800 rounded-[9px] border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-[#111622]">
                          {filteredTemplatesPicker.map((tpl) => {
                            const checked = selectedTemplateIds.includes(tpl.id);
                            return (
                              <label
                                key={tpl.id}
                                className={`flex items-start gap-3 p-3 cursor-pointer transition-colors duration-150 ${
                                  checked
                                    ? 'bg-[#ECFDF5]/60 dark:bg-[#16A36A]/15'
                                    : 'hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40'
                                }`}
                              >
                                <input
                                  type={templateSelectionMode === 'single' ? 'radio' : 'checkbox'}
                                  name="library-template-pick"
                                  checked={checked}
                                  onChange={() => handleToggleTemplatePick(tpl.id)}
                                  className="mt-1 rounded border-[#EAECF0] accent-[#16A36A]"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-semibold text-[#101828] truncate dark:text-white">
                                      {tpl.name}
                                    </p>
                                    <span className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                                      {tpl.category}
                                    </span>
                                  </div>
                                  <p className="text-xs text-[#667085] line-clamp-2 dark:text-slate-400">
                                    {tpl.body}
                                  </p>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5 space-y-2.5">
                    <span className="text-xs font-semibold text-[#344054] flex items-center gap-1.5 dark:text-slate-300">
                      <MessageSquare className="h-4 w-4 text-[#16A36A]" aria-hidden="true" />
                      Prévia personalizada ({resolvedLibraryTemplates.length} selecionado(s))
                    </span>
                    <div className="rounded-[9px] border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-3 min-h-[180px] dark:border-slate-800 dark:bg-[#0E131D]">
                      <p className="text-xs text-[#667085] dark:text-slate-400">
                        Exemplo real:{' '}
                        <span className="font-semibold text-[#101828] dark:text-white">
                          {sampleLead.company}
                        </span>
                        {sampleLead.city ? ` · ${sampleLead.city}` : ''}
                      </p>
                      <div className="rounded-[9px] rounded-tr-xs bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-sm text-[#101828] whitespace-pre-wrap leading-relaxed dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-slate-100">
                        {activePreviewText}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {messagePool.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveVarIdx(idx)}
                          className={`rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                            safeActiveVarIdx === idx
                              ? 'bg-[#101828] text-white dark:bg-white dark:text-[#101828]'
                              : 'border border-[#EAECF0] bg-white text-[#667085] hover:text-[#101828] dark:border-slate-700 dark:bg-[#111622] dark:text-slate-300'
                          }`}
                        >
                          Mensagem #{idx + 1}
                        </button>
                      ))}
                      {messagePool.length < 10 && (
                        <Button variant="secondary" size="sm" onClick={handleAddVariation}>
                          <Plus className="h-4 w-4" aria-hidden="true" />
                          <span>Adicionar opção</span>
                        </Button>
                      )}
                    </div>

                    <div className="w-full sm:w-64">
                      <Select
                        aria-label="Ordem de envio das mensagens"
                        value={drawStrategy}
                        onChange={(e) => setDrawStrategy(e.target.value as DrawStrategy)}
                      >
                        {(Object.keys(DRAW_STRATEGY_LABELS) as DrawStrategy[]).map((key) => (
                          <option key={key} value={key}>
                            {DRAW_STRATEGY_LABELS[key]}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-7 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="active-camp-msg"
                          className="text-xs font-semibold text-[#101828] dark:text-white"
                        >
                          Editando Mensagem #{safeActiveVarIdx + 1}
                        </label>
                        {messagePool.length > 1 && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => handleRemoveVariation(safeActiveVarIdx)}
                            className="text-[#DC2626]"
                          >
                            Remover esta opção
                          </Button>
                        )}
                      </div>
                      <Textarea
                        id="active-camp-msg"
                        rows={5}
                        value={messagePool[safeActiveVarIdx] || ''}
                        onChange={(e) => handleUpdatePoolItem(safeActiveVarIdx, e.target.value)}
                        placeholder="Escreva sua mensagem aqui..."
                      />
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="text-[#667085] mr-1 dark:text-slate-400">
                          Variáveis reais:
                        </span>
                        {[
                          '{{saudacao}}',
                          '{{nome_contato}}',
                          '{{nome_empresa}}',
                          '{{segmento}}',
                          '{{cidade}}',
                          '{{servico}}',
                          '{{nome_vendedor}}',
                        ].map((token) => (
                          <button
                            key={token}
                            type="button"
                            onClick={() => handleInsertVariable(token)}
                            className="rounded-[6px] border border-[#EAECF0] bg-[#F9FAFB] px-2.5 py-1 font-mono text-[11px] font-medium text-[#344054] hover:border-[#101828] hover:text-[#101828] cursor-pointer transition-colors dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300 dark:hover:border-white dark:hover:text-white"
                          >
                            + {token}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-5 space-y-2.5">
                      <span className="text-xs font-semibold text-[#344054] flex items-center gap-1.5 dark:text-slate-300">
                        <MessageSquare className="h-4 w-4 text-[#16A36A]" aria-hidden="true" />
                        Prévia no WhatsApp
                      </span>
                      <div className="rounded-[9px] border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-3 min-h-[168px] dark:border-slate-800 dark:bg-[#0E131D]">
                        <p className="text-xs text-[#667085] dark:text-slate-400">
                          Exemplo:{' '}
                          <span className="font-semibold text-[#101828] dark:text-white">
                            {sampleLead.name}
                          </span>
                        </p>
                        <div className="rounded-[9px] rounded-tr-xs bg-[#ECFDF5] border border-[#A7F3D0] px-4 py-3 text-sm text-[#101828] whitespace-pre-wrap leading-relaxed dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-slate-100">
                          {activePreviewText}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3 */}
          {builderStep === 3 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Escolha um ritmo em segundos ou minutos. Envios respeitam a saúde da conexão e pedidos de descadastramento.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <Tabs
                    variant="segmented"
                    value={builderDelayUnit}
                    onChange={(id) => {
                      const nextUnit = id as 'seconds' | 'minutes';
                      setBuilderDelayUnit(nextUnit);
                      setMinDelayDraft(formatUnitDraft(minDelaySec, nextUnit));
                      setMaxDelayDraft(formatUnitDraft(maxDelaySec, nextUnit));
                    }}
                    items={[
                      { id: 'minutes', label: 'Minutos' },
                      { id: 'seconds', label: 'Segundos' },
                    ]}
                  />
                  <Tabs
                    variant="segmented"
                    value={intervalMode}
                    onChange={(id) => handleChangeIntervalMode(id as CampaignIntervalMode)}
                    items={[
                      { id: 'fixed', label: 'Intervalo Fixo' },
                      { id: 'variable', label: 'Faixa Variável' },
                    ]}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {INTERVAL_PRESETS.map((preset) => {
                  const selected = intervalPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`rounded-[9px] border p-3 text-left transition-colors duration-150 cursor-pointer space-y-1 ${
                        selected
                          ? 'border-[#101828] bg-[#101828] text-white dark:border-white dark:bg-white dark:text-[#101828]'
                          : 'border-[#EAECF0] bg-[#F9FAFB] text-[#101828] hover:bg-white dark:border-slate-800 dark:bg-[#0E131D] dark:text-white'
                      }`}
                    >
                      <p className="text-xs font-semibold tabular-nums">{preset.label}</p>
                      <p
                        className={`text-[11px] leading-tight ${
                          selected
                            ? 'text-slate-300 dark:text-slate-600'
                            : 'text-[#667085] dark:text-slate-400'
                        }`}
                      >
                        {preset.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-[9px] border border-[#EAECF0] bg-[#F9FAFB] p-4 space-y-4 dark:border-slate-800 dark:bg-[#0E131D]">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  <Input
                    id="min-delay"
                    label={
                      builderDelayUnit === 'minutes'
                        ? intervalMode === 'fixed'
                          ? 'Intervalo fixo (min)'
                          : 'Mínimo (min)'
                        : intervalMode === 'fixed'
                          ? 'Intervalo fixo (seg)'
                          : 'Mínimo (seg)'
                    }
                    type="number"
                    step={builderDelayUnit === 'minutes' ? '0.5' : '1'}
                    min={builderDelayUnit === 'minutes' ? 0.1 : 5}
                    max={builderDelayUnit === 'minutes' ? 60 : 3600}
                    value={minDelayDraft}
                    onChange={(e) => {
                      const rawStr = e.target.value;
                      setMinDelayDraft(rawStr);
                      const normalized = rawStr.replace(',', '.');
                      const raw = Number(normalized);
                      if (!rawStr.trim() || !Number.isFinite(raw) || raw <= 0) return;
                      const nextSec =
                        builderDelayUnit === 'minutes'
                          ? Math.min(3600, Math.max(5, Math.round(raw * 60)))
                          : Math.min(3600, Math.max(5, Math.round(raw)));
                      setIntervalPreset('custom');
                      setMinDelaySec(nextSec);
                      if (intervalMode === 'fixed') {
                        setMaxDelaySec(nextSec);
                        setMaxDelayDraft(formatUnitDraft(nextSec, builderDelayUnit));
                      } else if (maxDelaySec < nextSec) {
                        setMaxDelaySec(nextSec);
                        setMaxDelayDraft(formatUnitDraft(nextSec, builderDelayUnit));
                      }
                    }}
                    onBlur={() => {
                      const raw = Number(minDelayDraft.replace(',', '.'));
                      const nextSec =
                        builderDelayUnit === 'minutes'
                          ? Math.min(3600, Math.max(5, Math.round((Number.isFinite(raw) && raw > 0 ? raw : 1) * 60)))
                          : Math.min(3600, Math.max(5, Math.round(Number.isFinite(raw) && raw > 0 ? raw : 5)));
                      setMinDelaySec(nextSec);
                      setMinDelayDraft(formatUnitDraft(nextSec, builderDelayUnit));
                      if (intervalMode === 'fixed') {
                        setMaxDelaySec(nextSec);
                        setMaxDelayDraft(formatUnitDraft(nextSec, builderDelayUnit));
                      } else if (maxDelaySec < nextSec) {
                        setMaxDelaySec(nextSec);
                        setMaxDelayDraft(formatUnitDraft(nextSec, builderDelayUnit));
                      }
                    }}
                    className="tabular-nums"
                  />

                  {intervalMode === 'variable' && (
                    <Input
                      id="max-delay"
                      label={builderDelayUnit === 'minutes' ? 'Máximo (min)' : 'Máximo (seg)'}
                      type="number"
                      step={builderDelayUnit === 'minutes' ? '0.5' : '1'}
                      min={
                        builderDelayUnit === 'minutes'
                          ? Number((minDelaySec / 60).toFixed(2))
                          : minDelaySec
                      }
                      max={builderDelayUnit === 'minutes' ? 120 : 7200}
                      value={maxDelayDraft}
                      onChange={(e) => {
                        const rawStr = e.target.value;
                        setMaxDelayDraft(rawStr);
                        const raw = Number(rawStr.replace(',', '.'));
                        if (!rawStr.trim() || !Number.isFinite(raw) || raw <= 0) return;
                        const nextSec =
                          builderDelayUnit === 'minutes'
                            ? Math.min(7200, Math.max(minDelaySec, Math.round(raw * 60)))
                            : Math.min(7200, Math.max(minDelaySec, Math.round(raw)));
                        setIntervalPreset('custom');
                        setMaxDelaySec(nextSec);
                      }}
                      onBlur={() => {
                        const raw = Number(maxDelayDraft.replace(',', '.'));
                        const nextSec =
                          builderDelayUnit === 'minutes'
                            ? Math.min(7200, Math.max(minDelaySec, Math.round((Number.isFinite(raw) && raw > 0 ? raw : minDelaySec / 60) * 60)))
                            : Math.min(7200, Math.max(minDelaySec, Math.round(Number.isFinite(raw) && raw > 0 ? raw : minDelaySec)));
                        setMaxDelaySec(nextSec);
                        setMaxDelayDraft(formatUnitDraft(nextSec, builderDelayUnit));
                      }}
                      className="tabular-nums"
                    />
                  )}

                  <Input
                    id="batch-size"
                    label="Pausar lote a cada"
                    type="number"
                    min={0}
                    max={500}
                    value={batchSize}
                    onChange={(e) => setBatchSize(Number(e.target.value))}
                    className="tabular-nums"
                  />

                  <Input
                    id="batch-pause"
                    label="Duração pausa (seg)"
                    type="number"
                    min={0}
                    max={1800}
                    value={batchPauseSec}
                    onChange={(e) => setBatchPauseSec(Number(e.target.value))}
                    className="tabular-nums"
                  />

                  <Select
                    id="camp-mode"
                    label="Modo de execução"
                    value={mode}
                    onChange={(e) => setMode(e.target.value as CampaignMode)}
                  >
                    <option value="real">Disparo Real (WhatsApp)</option>
                    <option value="simulacao">Modo Simulação (sem enviar)</option>
                  </Select>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[#344054] cursor-pointer dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={shuffleLeads}
                    onChange={(e) => setShuffleLeads(e.target.checked)}
                    className="rounded border-[#EAECF0] accent-[#16A36A]"
                  />
                  <span>Misturar ordem da fila</span>
                </label>
              </div>

              {/* 4-Cell Review Strip */}
              <div className="rounded-[9px] border border-[#EAECF0] bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] text-xs dark:border-slate-800 dark:bg-[#111622] dark:divide-slate-800 overflow-hidden">
                <div className="p-3.5">
                  <p className="text-[#667085] dark:text-slate-400">Campanha</p>
                  <p className="font-semibold text-[#101828] truncate dark:text-white mt-0.5">
                    {name || 'Sem nome'}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[#667085] dark:text-slate-400">WhatsApp remetente</p>
                  <p className="font-semibold text-[#101828] truncate dark:text-white mt-0.5">
                    {selectedWhatsappLabel}
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[#667085] dark:text-slate-400">Público-alvo</p>
                  <p className="font-semibold text-[#101828] tabular-nums dark:text-white mt-0.5">
                    {matchingLeadsForBuilder.length} lead(s)
                  </p>
                </div>
                <div className="p-3.5">
                  <p className="text-[#667085] dark:text-slate-400">Modelos &amp; Cadência</p>
                  <p className="font-semibold text-[#15803D] tabular-nums dark:text-emerald-300 mt-0.5">
                    {summaryMessageCount} modelo(s) ·{' '}
                    {intervalMode === 'fixed'
                      ? `${formatDelayLabel(minDelaySec)} fixo`
                      : `${formatDelayLabel(minDelaySec)}–${formatDelayLabel(maxDelaySec)} variável`}
                  </p>
                </div>
              </div>
            </div>
          )}

          {formError && <Alert variant="error">{formError}</Alert>}
        </form>
      </Modal>

      {/* MODAL: CAMPAIGN DETAILS & QUEUE INSPECTOR */}
      <Modal
        open={Boolean(inspectedCampaign)}
        onClose={() => setQueueCampId(null)}
        title={inspectedCampaign?.name || 'Detalhes da Campanha'}
        subtitle="Acompanhamento completo da fila persistente, ritmo de envios, Agente IA e retorno do provedor."
        size="xl"
        footer={
          inspectedCampaign && (
            <div className="flex w-full flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {inspectedCampaign.status === 'rascunho' && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={actionBusyCampId === inspectedCampaign.id}
                    onClick={() => void handleQueueAction(inspectedCampaign, 'start')}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Iniciar Fila</span>
                  </Button>
                )}
                {inspectedCampaign.status === 'em_execucao' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={actionBusyCampId === inspectedCampaign.id}
                    onClick={() => void handleQueueAction(inspectedCampaign, 'pause')}
                  >
                    <Pause className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                    <span>Pausar Disparo</span>
                  </Button>
                )}
                {(inspectedCampaign.status === 'pausada' ||
                  inspectedCampaign.status === 'erro') && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={actionBusyCampId === inspectedCampaign.id}
                    onClick={() => void handleQueueAction(inspectedCampaign, 'resume')}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Retomar Fila</span>
                  </Button>
                )}
                {onRetryFailedCampaign &&
                  inspectedCampaign.status !== 'em_execucao' &&
                  inspectedCampaign.status !== 'cancelada' &&
                  inspectedCampaign.failedCount + (inspectedCampaign.rejectedCount ?? 0) > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={actionBusyCampId === inspectedCampaign.id}
                      onClick={() => void handleQueueAction(inspectedCampaign, 'retry_failed')}
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
                      <span>
                        Reenviar falhas (
                        {inspectedCampaign.failedCount + (inspectedCampaign.rejectedCount ?? 0)})
                      </span>
                    </Button>
                  )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openIntervalEditor(inspectedCampaign)}
                >
                  <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ajustar intervalos</span>
                </Button>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setQueueCampId(null)}>
                Fechar
              </Button>
            </div>
          )
        }
      >
        {inspectedCampaign && (() => {
          const camp = inspectedCampaign;
          const queueItems = queueItemsMap[camp.id] || [];
          const rejectedCount = camp.rejectedCount ?? 0;
          const deliveredCount = camp.deliveredCount ?? 0;
          const skippedCount = camp.skippedCount ?? 0;
          const pendingCount =
            camp.pendingCount ??
            Math.max(
              0,
              camp.totalLeads - (camp.sentCount + camp.failedCount + rejectedCount + skippedCount)
            );
          const timing = computeCampaignTiming(camp, nowTickMs);
          const batchLabel =
            camp.batchSize && camp.batchSize > 0 && camp.batchPauseSec && camp.batchPauseSec > 0
              ? `Lote ${camp.batchSize} msgs · pausa ${camp.batchPauseSec}s`
              : 'Sem pausa em lote';

          const processedTimes = queueItems
            .map((it) => toTimestampMs(it.processedAt))
            .filter((ms) => ms > 0)
            .sort((a, b) => a - b);
          const firstProcessedMs = processedTimes[0] || 0;
          const lastProcessedMs = processedTimes[processedTimes.length - 1] || 0;
          const activeWindowMs =
            firstProcessedMs > 0 && lastProcessedMs >= firstProcessedMs
              ? lastProcessedMs - firstProcessedMs
              : 0;

          const appliedIntervals = queueItems
            .map((it) => it.intervalAppliedSec)
            .filter((s) => s > 0);
          const minApplied = appliedIntervals.length > 0 ? Math.min(...appliedIntervals) : 0;
          const maxApplied = appliedIntervals.length > 0 ? Math.max(...appliedIntervals) : 0;
          const avgApplied =
            appliedIntervals.length > 0
              ? Math.round(
                  appliedIntervals.reduce((acc, v) => acc + v, 0) / appliedIntervals.length
                )
              : 0;

          const statusCounts = {
            all: queueItems.length,
            sent: queueItems.filter((it) =>
              ['sent', 'delivered', 'read', 'accepted_by_api'].includes(it.status)
            ).length,
            failed: queueItems.filter((it) => it.status === 'failed' || it.status === 'rejected')
              .length,
            skipped: queueItems.filter((it) =>
              [
                'skipped_replied',
                'skipped_optout',
                'skipped_duplicate',
                'cancelled',
              ].includes(it.status)
            ).length,
            pending: queueItems.filter(
              (it) => it.status === 'pending' || it.status === 'processing'
            ).length,
          };

          const qLower = queueSearch.trim().toLowerCase();
          const visibleQueueItems = queueItems.filter((it) => {
            if (
              queueStatusFilter === 'sent' &&
              !['sent', 'delivered', 'read', 'accepted_by_api'].includes(it.status)
            ) {
              return false;
            }
            if (queueStatusFilter === 'failed' && !['failed', 'rejected'].includes(it.status)) {
              return false;
            }
            if (
              queueStatusFilter === 'skipped' &&
              ![
                'skipped_replied',
                'skipped_optout',
                'skipped_duplicate',
                'cancelled',
              ].includes(it.status)
            ) {
              return false;
            }
            if (
              queueStatusFilter === 'pending' &&
              !['pending', 'processing'].includes(it.status)
            ) {
              return false;
            }
            if (!qLower) return true;
            return (
              it.leadName.toLowerCase().includes(qLower) ||
              it.phone.toLowerCase().includes(qLower) ||
              (it.templateName || '').toLowerCase().includes(qLower) ||
              (it.lastError || '').toLowerCase().includes(qLower) ||
              (it.rejectedReason || '').toLowerCase().includes(qLower) ||
              (it.renderedBody || '').toLowerCase().includes(qLower)
            );
          });

          const anchorStartMs = toTimestampMs(camp.startedAt) || firstProcessedMs;

          return (
            <div className="space-y-5">
              {queueActionError && <Alert variant="error">{queueActionError}</Alert>}
              {camp.pauseReason && (
                <Alert variant="warning">
                  <strong>Motivo da pausa:</strong> {camp.pauseReason}
                </Alert>
              )}

              {/* Status & Health Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={getCampaignStatusBadge(camp.status).variant}>
                    {getCampaignStatusBadge(camp.status).label}
                  </Badge>
                  <Badge
                    variant={
                      camp.accountHealthStatus === 'restricted'
                        ? 'red'
                        : camp.accountHealthStatus === 'warning'
                          ? 'amber'
                          : 'green'
                    }
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {camp.accountHealthStatus === 'restricted'
                        ? 'Restrição do provedor'
                        : camp.accountHealthStatus === 'warning'
                          ? 'Alerta de falhas'
                          : 'Conexão saudável'}
                    </span>
                  </Badge>
                </div>

                <Button
                  variant="secondary"
                  size="xs"
                  onClick={async () => {
                    setLoadingQueueId(camp.id);
                    try {
                      const items = await onFetchCampaignQueue(camp.id);
                      setQueueItemsMap((prev) => ({ ...prev, [camp.id]: items }));
                    } finally {
                      setLoadingQueueId(null);
                    }
                  }}
                >
                  {loadingQueueId === camp.id ? 'Atualizando...' : 'Atualizar fila'}
                </Button>
              </div>

              {/* 7-Cell Counter Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] dark:divide-slate-800 rounded-[9px] border border-[#EAECF0] dark:border-slate-800 bg-[#F9FAFB] dark:bg-[#0E131D] overflow-hidden">
                {[
                  { label: 'Enviadas', val: camp.sentCount, tone: 'text-[#16A36A]' },
                  { label: 'Entregues', val: deliveredCount, tone: 'text-[#2563EB]' },
                  { label: 'Pendentes', val: pendingCount, tone: 'text-[#101828] dark:text-white' },
                  { label: 'Com falha', val: camp.failedCount, tone: 'text-[#DC2626]' },
                  {
                    label: 'Rejeitadas',
                    val: rejectedCount,
                    tone: rejectedCount > 0 ? 'text-[#DC2626]' : 'text-[#667085]',
                  },
                  { label: 'Puladas', val: skippedCount, tone: 'text-[#D97706]' },
                  {
                    label: 'Média envio',
                    val: `${camp.avgIntervalSec ? camp.avgIntervalSec : camp.minDelaySec}s`,
                    tone: 'text-[#101828] dark:text-white',
                  },
                ].map((m) => (
                  <div key={m.label} className="px-3.5 py-2.5">
                    <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                      {m.label}
                    </p>
                    <p className={`text-base font-bold tabular-nums font-display ${m.tone}`}>
                      {m.val}
                    </p>
                  </div>
                ))}
              </div>

              {/* Execution Timing Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] dark:divide-slate-800 rounded-[9px] border border-[#EAECF0] dark:border-slate-800 bg-white dark:bg-[#111622] overflow-hidden">
                <div className="px-3.5 py-3 space-y-0.5">
                  <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                    Duração do envio
                  </p>
                  <p className="text-xs font-bold text-[#101828] font-mono tabular-nums dark:text-white">
                    {timing.durationLabel}
                  </p>
                  <p className="text-[11px] text-[#667085] dark:text-slate-400 truncate">
                    {timing.durationSub}
                  </p>
                </div>
                <div className="px-3.5 py-3 space-y-0.5">
                  <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                    Início &amp; Conclusão
                  </p>
                  <p className="text-xs font-semibold text-[#101828] font-mono tabular-nums dark:text-slate-100">
                    {timing.startedMs ? formatDateTimeFull(camp.startedAt) : 'Não iniciada'}
                  </p>
                  <p className="text-[11px] text-[#667085] font-mono tabular-nums dark:text-slate-400">
                    {timing.completedMs
                      ? `Fim: ${formatDateTimeFull(camp.completedAt)}`
                      : `Atualizada: ${formatDateTimeFull(camp.updatedAt)}`}
                  </p>
                </div>
                <div className="px-3.5 py-3 space-y-0.5">
                  <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                    Janela &amp; Intervalo real
                  </p>
                  <p className="text-xs font-semibold text-[#101828] font-mono tabular-nums dark:text-slate-100">
                    ~{timing.msgsPerHour} msgs/h ({avgApplied > 0 ? `méd ${avgApplied}s` : `${timing.avgSec}s`})
                  </p>
                  <p className="text-[11px] text-[#667085] dark:text-slate-400">
                    {activeWindowMs > 0
                      ? `${formatDurationExact(activeWindowMs)} (${minApplied}–${maxApplied}s)`
                      : batchLabel}
                  </p>
                </div>
                <div className="px-3.5 py-3 space-y-0.5">
                  <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                    Estratégia &amp; Modo
                  </p>
                  <p className="text-xs font-semibold text-[#101828] truncate dark:text-slate-100">
                    {DRAW_STRATEGY_LABELS[camp.drawStrategy || 'shuffle_no_repeat']}
                  </p>
                  <p className="text-[11px] text-[#667085] dark:text-slate-400">
                    {camp.mode === 'simulacao' ? 'Modo Simulação' : 'Disparo Real WhatsApp'}
                  </p>
                </div>
              </div>

              {/* AI Agent Association Control */}
              {!isEscala ? (
                <Alert
                  variant="warning"
                  icon={<Lock className="h-4 w-4" />}
                  title="Agente IA bloqueado no Plano Pro"
                  action={
                    onNavigate ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          setQueueCampId(null);
                          onNavigate('billing');
                        }}
                      >
                        Ver Plano Escala
                      </Button>
                    ) : undefined
                  }
                >
                  Você precisa ter o Plano Escala para acessar e ativar o Agente IA nas campanhas.
                </Alert>
              ) : (
                <div className="rounded-[9px] border border-[#EAECF0] bg-[#F9FAFB] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs dark:border-slate-800 dark:bg-[#0E131D]">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <Bot
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        camp.aiAgentEnabled ? 'text-[#7C3AED]' : 'text-[#98A2B3]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-semibold text-[#101828] dark:text-white">
                        {camp.aiAgentEnabled
                          ? `Agente IA ativo (${
                              aiAgents.find((a) => a.id === camp.aiAgentId)?.name ||
                              'Agente Padrão'
                            })`
                          : 'Agente IA desativado nesta campanha'}
                      </p>
                      <p className="text-xs text-[#667085] dark:text-slate-400">
                        {camp.aiAgentEnabled
                          ? 'Responde automaticamente quando os leads desta campanha interagirem.'
                          : 'Ative para o agente assumir automaticamente quando o lead responder.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {camp.aiAgentEnabled && aiAgents.length > 0 && (
                      <Select
                        aria-label={`Agente de IA da campanha ${camp.name}`}
                        value={camp.aiAgentId || defaultAgent?.id || ''}
                        disabled={togglingAiCampId === camp.id}
                        onChange={(e) => void handleToggleCardAI(camp, true, e.target.value)}
                        className="h-8 text-xs"
                      >
                        {aiAgents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.name} — {agent.companyName}
                          </option>
                        ))}
                      </Select>
                    )}
                    <Button
                      variant={camp.aiAgentEnabled ? 'subtle' : 'secondary'}
                      size="xs"
                      disabled={togglingAiCampId === camp.id}
                      onClick={() =>
                        void handleToggleCardAI(
                          camp,
                          !camp.aiAgentEnabled,
                          camp.aiAgentId || defaultAgent?.id || ''
                        )
                      }
                    >
                      {togglingAiCampId === camp.id
                        ? 'Salvando...'
                        : camp.aiAgentEnabled
                          ? 'Desativar IA'
                          : 'Ativar Agente IA'}
                    </Button>
                  </div>
                </div>
              )}

              {/* Queue Filter & List */}
              {loadingQueueId === camp.id && queueItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#667085]">
                  Carregando fila de contatos...
                </p>
              ) : queueItems.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#667085]">
                  A fila será populada automaticamente ao iniciar a campanha.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <Tabs
                      variant="segmented"
                      value={queueStatusFilter}
                      onChange={(id) =>
                        setQueueStatusFilter(
                          id as 'all' | 'sent' | 'failed' | 'skipped' | 'pending'
                        )
                      }
                      items={[
                        { id: 'all', label: 'Todos', count: statusCounts.all },
                        { id: 'sent', label: 'Enviadas', count: statusCounts.sent },
                        { id: 'failed', label: 'Falhas', count: statusCounts.failed },
                        { id: 'skipped', label: 'Puladas', count: statusCounts.skipped },
                        { id: 'pending', label: 'Pendentes', count: statusCounts.pending },
                      ]}
                    />

                    <div className="w-full sm:w-56">
                      <Input
                        type="search"
                        value={queueSearch}
                        onChange={(e) => setQueueSearch(e.target.value)}
                        placeholder="Buscar contato ou erro..."
                        className="!h-8 text-xs"
                      />
                    </div>
                  </div>

                  <div className="max-h-[340px] overflow-y-auto divide-y divide-[#EAECF0] rounded-[9px] border border-[#EAECF0] bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#111622]">
                    {visibleQueueItems.length === 0 ? (
                      <p className="p-5 text-xs text-[#667085] text-center">
                        Nenhum contato encontrado para este filtro.
                      </p>
                    ) : (
                      visibleQueueItems.map((item) => {
                        const meta = QUEUE_STATUS_META[item.status] || QUEUE_STATUS_META.pending;
                        const itemInstName =
                          instances.find((i) => i.id === item.instanceId)?.name || 'WhatsApp';
                        const processedMs = toTimestampMs(item.processedAt);
                        const elapsedSinceStart =
                          processedMs > 0 && anchorStartMs > 0 && processedMs >= anchorStartMs
                            ? formatDurationExact(processedMs - anchorStartMs)
                            : '';
                        const isBodyOpen = Boolean(expandedBodyItemIds[item.id]);

                        return (
                          <div key={item.id} className="px-4 py-3 space-y-2 text-xs">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0 space-y-1 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-[11px] font-semibold text-[#667085] tabular-nums">
                                    #{item.position}
                                  </span>
                                  <span className="font-semibold text-[#101828] dark:text-white">
                                    {item.leadName}
                                  </span>
                                  <span className="font-mono text-[#667085] dark:text-slate-400">
                                    {item.phone}
                                  </span>
                                  <Badge variant={meta.variant}>{meta.label}</Badge>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#667085] dark:text-slate-400">
                                  <span>Chip: {itemInstName}</span>
                                  <span>·</span>
                                  <span>
                                    Modelo: {item.templateName || 'Mensagem da campanha'}
                                  </span>
                                  {processedMs > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono tabular-nums">
                                        {formatTimeShort(item.processedAt)}
                                        {elapsedSinceStart ? ` (+${elapsedSinceStart})` : ''}
                                      </span>
                                    </>
                                  )}
                                  {item.intervalAppliedSec > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono tabular-nums">
                                        {item.intervalAppliedSec}s
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                              {item.renderedBody && (
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() =>
                                    setExpandedBodyItemIds((prev) => ({
                                      ...prev,
                                      [item.id]: !prev[item.id],
                                    }))
                                  }
                                >
                                  {isBodyOpen ? 'Ocultar texto' : 'Ver texto'}
                                </Button>
                              )}
                            </div>

                            {(item.rejectedReason || item.lastError) && (
                              <p className="rounded-[6px] border border-red-200 bg-[#FEF2F2] px-2.5 py-1.5 text-[11px] text-[#DC2626] dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                                Motivo registrado: {item.rejectedReason || item.lastError}
                              </p>
                            )}

                            {isBodyOpen && item.renderedBody && (
                              <div className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-3 text-xs text-[#101828] whitespace-pre-wrap leading-relaxed dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-200">
                                {item.renderedBody}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* MODAL: REALTIME INTERVAL EDITOR */}
      <Modal
        open={Boolean(editingIntervalCampaign)}
        onClose={() => setEditingIntervalCampId(null)}
        title="Ajustar Intervalos de Envio"
        subtitle={
          editingIntervalCampaign
            ? `Cadência da campanha "${editingIntervalCampaign.name}"`
            : undefined
        }
        size="lg"
        footer={
          editingIntervalCampaign && (
            <>
              <Button variant="secondary" onClick={() => setEditingIntervalCampId(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={actionBusyCampId === editingIntervalCampaign.id}
                onClick={() => void handleSaveCampaignIntervals(editingIntervalCampaign.id)}
              >
                Salvar Intervalo
              </Button>
            </>
          )
        }
      >
        <div className="space-y-4">
          {intervalError && <Alert variant="error">{intervalError}</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs
              variant="segmented"
              value={editDelayUnit}
              onChange={(id) => {
                const nextUnit = id as 'seconds' | 'minutes';
                setEditDelayUnit(nextUnit);
                setEditIntMinDraft(formatUnitDraft(editIntMin, nextUnit));
                setEditIntMaxDraft(formatUnitDraft(editIntMax, nextUnit));
              }}
              items={[
                { id: 'minutes', label: 'Minutos' },
                { id: 'seconds', label: 'Segundos' },
              ]}
            />
            <Tabs
              variant="segmented"
              value={editIntMode}
              onChange={(id) => {
                const nextMode = id as CampaignIntervalMode;
                setEditIntMode(nextMode);
                if (nextMode === 'fixed') {
                  const safeVal = Math.max(5, editIntMin);
                  setEditIntMax(safeVal);
                  setEditIntMaxDraft(formatUnitDraft(safeVal, editDelayUnit));
                } else {
                  const safeMax = Math.max(editIntMin + 10, editIntMax);
                  setEditIntMax(safeMax);
                  setEditIntMaxDraft(formatUnitDraft(safeMax, editDelayUnit));
                }
              }}
              items={[
                { id: 'fixed', label: 'Fixo' },
                { id: 'variable', label: 'Variável' },
              ]}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {INTERVAL_PRESETS.map((preset) => {
              const selected = editIntPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectEditPreset(preset)}
                  className={`rounded-[9px] border p-2.5 text-left transition-colors duration-150 cursor-pointer space-y-0.5 ${
                    selected
                      ? 'border-[#101828] bg-[#101828] text-white dark:border-white dark:bg-white dark:text-[#101828]'
                      : 'border-[#EAECF0] bg-[#F9FAFB] text-[#101828] hover:bg-white dark:border-slate-800 dark:bg-[#0E131D] dark:text-white'
                  }`}
                >
                  <p className="text-xs font-semibold tabular-nums">{preset.label}</p>
                  <p
                    className={`text-[11px] leading-tight ${
                      selected
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-[#667085] dark:text-slate-400'
                    }`}
                  >
                    {preset.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label={
                editDelayUnit === 'minutes'
                  ? editIntMode === 'fixed'
                    ? 'Intervalo (min)'
                    : 'Mínimo (min)'
                  : editIntMode === 'fixed'
                    ? 'Intervalo (seg)'
                    : 'Mínimo (seg)'
              }
              type="number"
              step={editDelayUnit === 'minutes' ? '0.5' : '1'}
              min={editDelayUnit === 'minutes' ? 0.1 : 5}
              max={editDelayUnit === 'minutes' ? 60 : 3600}
              value={editIntMinDraft}
              onChange={(e) => {
                const rawStr = e.target.value;
                setEditIntMinDraft(rawStr);
                const raw = Number(rawStr.replace(',', '.'));
                if (!rawStr.trim() || !Number.isFinite(raw) || raw <= 0) return;
                const val =
                  editDelayUnit === 'minutes'
                    ? Math.min(3600, Math.max(5, Math.round(raw * 60)))
                    : Math.min(3600, Math.max(5, Math.round(raw)));
                setEditIntPreset('custom');
                setEditIntMin(val);
                if (editIntMode === 'fixed') {
                  setEditIntMax(val);
                  setEditIntMaxDraft(formatUnitDraft(val, editDelayUnit));
                } else if (editIntMax < val) {
                  setEditIntMax(val);
                  setEditIntMaxDraft(formatUnitDraft(val, editDelayUnit));
                }
              }}
              onBlur={() => {
                const raw = Number(editIntMinDraft.replace(',', '.'));
                const val =
                  editDelayUnit === 'minutes'
                    ? Math.min(3600, Math.max(5, Math.round((Number.isFinite(raw) && raw > 0 ? raw : 1) * 60)))
                    : Math.min(3600, Math.max(5, Math.round(Number.isFinite(raw) && raw > 0 ? raw : 5)));
                setEditIntMin(val);
                setEditIntMinDraft(formatUnitDraft(val, editDelayUnit));
                if (editIntMode === 'fixed') {
                  setEditIntMax(val);
                  setEditIntMaxDraft(formatUnitDraft(val, editDelayUnit));
                } else if (editIntMax < val) {
                  setEditIntMax(val);
                  setEditIntMaxDraft(formatUnitDraft(val, editDelayUnit));
                }
              }}
              className="tabular-nums"
            />
            {editIntMode === 'variable' && (
              <Input
                label={editDelayUnit === 'minutes' ? 'Máximo (min)' : 'Máximo (seg)'}
                type="number"
                step={editDelayUnit === 'minutes' ? '0.5' : '1'}
                min={editDelayUnit === 'minutes' ? Number((editIntMin / 60).toFixed(2)) : editIntMin}
                max={editDelayUnit === 'minutes' ? 120 : 7200}
                value={editIntMaxDraft}
                onChange={(e) => {
                  const rawStr = e.target.value;
                  setEditIntMaxDraft(rawStr);
                  const raw = Number(rawStr.replace(',', '.'));
                  if (!rawStr.trim() || !Number.isFinite(raw) || raw <= 0) return;
                  const val =
                    editDelayUnit === 'minutes'
                      ? Math.min(7200, Math.max(editIntMin, Math.round(raw * 60)))
                      : Math.min(7200, Math.max(editIntMin, Math.round(raw)));
                  setEditIntPreset('custom');
                  setEditIntMax(val);
                }}
                onBlur={() => {
                  const raw = Number(editIntMaxDraft.replace(',', '.'));
                  const val =
                    editDelayUnit === 'minutes'
                      ? Math.min(7200, Math.max(editIntMin, Math.round((Number.isFinite(raw) && raw > 0 ? raw : editIntMin / 60) * 60)))
                      : Math.min(7200, Math.max(editIntMin, Math.round(Number.isFinite(raw) && raw > 0 ? raw : editIntMin)));
                  setEditIntMax(val);
                  setEditIntMaxDraft(formatUnitDraft(val, editDelayUnit));
                }}
                className="tabular-nums"
              />
            )}
            <Input
              label="Lote (msgs)"
              type="number"
              min={0}
              max={500}
              value={editBatchSize}
              onChange={(e) => setEditBatchSize(Number(e.target.value))}
              className="tabular-nums"
            />
            <Input
              label="Pausa lote (seg)"
              type="number"
              min={0}
              max={1800}
              value={editBatchPause}
              onChange={(e) => setEditBatchPause(Number(e.target.value))}
              className="tabular-nums"
            />
          </div>

          <p className="text-xs text-[#667085] dark:text-slate-400 tabular-nums">
            Ritmo configurado:{' '}
            <strong className="text-[#101828] dark:text-white">
              {editIntMode === 'fixed'
                ? `${formatDelayLabel(editIntMin)} fixo entre envios`
                : `entre ${formatDelayLabel(editIntMin)} e ${formatDelayLabel(editIntMax)} (variável)`}
            </strong>
          </p>
        </div>
      </Modal>

      {/* MODAL: DELETE CONFIRMATION */}
      <Modal
        open={Boolean(confirmDeleteCamp)}
        onClose={() => setConfirmDeleteCamp(null)}
        title="Excluir campanha"
        subtitle={
          confirmDeleteCamp
            ? `Tem certeza que deseja excluir "${confirmDeleteCamp.name}"? Esta ação não pode ser desfeita.`
            : undefined
        }
        size="sm"
        footer={
          confirmDeleteCamp && (
            <>
              <Button variant="secondary" onClick={() => setConfirmDeleteCamp(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  const target = confirmDeleteCamp;
                  setConfirmDeleteCamp(null);
                  await onDeleteCampaign(target);
                }}
              >
                Excluir campanha
              </Button>
            </>
          )
        }
      >
        <p className="text-xs text-[#667085] dark:text-slate-400">
          O histórico de fila associado a esta campanha será removido permanentemente do painel.
        </p>
      </Modal>
    </div>
  );
}
