import { useEffect, useMemo, useState } from 'react';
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
  MessageSquare,
  Pause,
  Play,
  Plus,
  RotateCcw,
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
import {
  renderProspectingMessage,
  resolveEffectivePool,
} from '../lib/spintax';
import type { LiveSessionVisual } from './ConnectionsTab';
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
  type BadgeVariant,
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
  }) => Promise<void>;
  onStartCampaign: (campaignId: string) => Promise<void>;
  onPauseCampaign: (campaignId: string) => Promise<void>;
  onResumeCampaign: (campaignId: string) => Promise<void>;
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

const DEFAULT_POOL = [
  '{{saudacao}}, {{nome_contato}}! Tudo bem? Vi o trabalho da {{nome_empresa}} em {{cidade}} e queria saber se hoje vocês já usam um site profissional para gerar novos clientes.',
  '{Oi|Olá}, {{nome_contato}}! Aqui é {{nome_vendedor}} da Pixel Graphics. Notei oportunidades na presença digital da {{nome_empresa}} e queria trocar uma ideia rápida.',
  '{{saudacao}}! Tudo certo aí na {{nome_empresa}}? Ajudamos empresas de {{segmento}} a atrair clientes todos os dias com sites profissionais de alta conversão.',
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
  { id: '180s', label: '3 minutos', fixedSec: 180, varMinSec: 150, varMaxSec: 210, desc: 'Conservador' },
  { id: '300s', label: '5 minutos', fixedSec: 300, varMinSec: 240, varMaxSec: 360, desc: 'Alta integridade' },
  { id: '600s', label: '10 minutos', fixedSec: 600, varMinSec: 500, varMaxSec: 700, desc: 'Cadência longa' },
  { id: 'custom', label: 'Personalizado', fixedSec: 45, varMinSec: 20, varMaxSec: 60, desc: 'Definido por você' },
];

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
    desc: 'Defina envio fixo ou faixa variável respeitando a estabilidade da conta e os limites de envio.',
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
  rejected: { label: 'Rejeitada', variant: 'red' },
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
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}min ${String(secs).padStart(2, '0')}s`;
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
        Math.max(0, camp.totalLeads - (camp.sentCount + camp.failedCount + (camp.skippedCount ?? 0)));
      const estSecPerMsg =
        camp.avgIntervalSec && camp.avgIntervalSec > 0
          ? camp.avgIntervalSec
          : camp.intervalMode === 'fixed'
            ? camp.minDelaySec
            : Math.round((camp.minDelaySec + camp.maxDelaySec) / 2);
      const etaMs = pending * estSecPerMsg * 1000;
      durationSub = pending > 0 ? `Em curso · Restante est. ~${formatDurationExact(etaMs)}` : 'Finalizando...';
    } else if ((camp.status === 'pausada' || camp.status === 'cancelada' || camp.status === 'erro') && (pausedMs >= startedMs || updatedMs >= startedMs)) {
      endMs = pausedMs >= startedMs ? pausedMs : updatedMs;
      durationLabel = formatDurationExact(endMs - startedMs);
      durationSub = camp.status === 'cancelada' ? 'Até o cancelamento' : 'Tempo ativo até a pausa';
    } else if (updatedMs >= startedMs) {
      endMs = updatedMs;
      durationLabel = formatDurationExact(updatedMs - startedMs);
      durationSub = 'Até a última atualização';
    }
  }

  const avgSec = camp.avgIntervalSec && camp.avgIntervalSec > 0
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
  onNavigate,
  onCreateCampaign,
  onStartCampaign,
  onPauseCampaign,
  onResumeCampaign,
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

  const [showHowTo, setShowHowTo] = useState(campaigns.length === 0);
  const [showBuilder, setShowBuilder] = useState(
    campaigns.length === 0 || Boolean(initialSelectedTemplateId)
  );
  const [builderStep, setBuilderStep] = useState<1 | 2 | 3>(1);

  const [name, setName] = useState('');
  const [instanceId, setInstanceId] = useState(instances[0]?.id || 'auto_rotate');
  const [targetStage, setTargetStage] = useState<Campaign['targetStage']>('novo');
  const [targetNiche, setTargetNiche] = useState<string>('');
  const [aiAgentEnabled, setAiAgentEnabled] = useState(false);
  const defaultAgent = aiAgents.find((a) => a.enabled) || aiAgents[0];
  const [aiAgentId, setAiAgentId] = useState(defaultAgent?.id || '');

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
  const [minDelaySec, setMinDelaySec] = useState(45);
  const [maxDelaySec, setMaxDelaySec] = useState(75);
  const [batchSize, setBatchSize] = useState(15);
  const [batchPauseSec, setBatchPauseSec] = useState(120);
  const [mode, setMode] = useState<CampaignMode>('real');
  const [activeVarIdx, setActiveVarIdx] = useState(0);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState('');

  // Campaign Control & Inspectors
  const [executionNote, setExecutionNote] = useState('');
  const [actionBusyCampId, setActionBusyCampId] = useState<string | null>(null);
  const [togglingAiCampId, setTogglingAiCampId] = useState<string | null>(null);
  const [editingIntervalCampId, setEditingIntervalCampId] = useState<string | null>(null);
  const [editIntMode, setEditIntMode] = useState<CampaignIntervalMode>('variable');
  const [editIntPreset, setEditIntPreset] = useState<CampaignIntervalPreset>('60s');
  const [editIntMin, setEditIntMin] = useState(30);
  const [editIntMax, setEditIntMax] = useState(60);
  const [editBatchSize, setEditBatchSize] = useState(15);
  const [editBatchPause, setEditBatchPause] = useState(120);

  const [queueCampId, setQueueCampId] = useState<string | null>(null);
  const [queueItemsMap, setQueueItemsMap] = useState<Record<string, CampaignQueueItem[]>>({});
  const [loadingQueueId, setLoadingQueueId] = useState<string | null>(null);
  const [confirmDeleteCampId, setConfirmDeleteCampId] = useState<string | null>(null);
  const [queueStatusFilter, setQueueStatusFilter] = useState<'all' | 'sent' | 'failed' | 'skipped' | 'pending'>('all');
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

  const connectedInstances = useMemo(
    () =>
      instances.filter((i) => (liveSessions[i.id]?.status || i.status) === 'connected'),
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
        service: 'criação de site profissional',
        sellerName: sellerName || 'Equipe Outvance',
      };
    }
    return {
      name: 'Carlos Mendes',
      company: 'Clínica Odonto Prime',
      role: 'Odontologia',
      city: 'Curitiba',
      service: 'criação de site profissional',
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
    let pending = 0;
    let sent = 0;
    let delivered = 0;
    for (const c of campaigns) {
      if (c.status === 'em_execucao') running += 1;
      pending += c.pendingCount ?? Math.max(0, c.totalLeads - (c.sentCount + c.failedCount));
      sent += c.sentCount;
      delivered += c.deliveredCount ?? 0;
    }
    const deliveryRate = sent > 0 ? Math.round((delivered / sent) * 100) : 0;
    return {
      total: campaigns.length,
      running,
      pending,
      sent,
      deliveryRate,
    };
  }, [campaigns]);

  function handleSelectPreset(preset: (typeof INTERVAL_PRESETS)[number]) {
    setIntervalPreset(preset.id);
    if (preset.id === 'custom') return;
    if (intervalMode === 'fixed') {
      setMinDelaySec(preset.fixedSec);
      setMaxDelaySec(preset.fixedSec);
    } else {
      setMinDelaySec(preset.varMinSec);
      setMaxDelaySec(preset.varMaxSec);
    }
  }

  function handleChangeIntervalMode(nextMode: CampaignIntervalMode) {
    setIntervalMode(nextMode);
    if (nextMode === 'fixed') {
      const safeVal = Math.max(5, minDelaySec);
      setMinDelaySec(safeVal);
      setMaxDelaySec(safeVal);
    } else {
      const safeMin = Math.max(5, minDelaySec);
      setMinDelaySec(safeMin);
      setMaxDelaySec(Math.max(safeMin + 10, maxDelaySec));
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
      setBuilderStep(3);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    if (name.trim().length < 2) {
      setBuilderStep(1);
      setFormError('Informe um nome para a campanha.');
      return;
    }
    if (!selectedInstanceId) {
      setBuilderStep(1);
      setFormError('Cadastre e selecione um WhatsApp na aba "Conectar WhatsApp" antes de criar.');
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
    try {
      await onCreateCampaign({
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
        aiAgentEnabled,
        aiAgentId: aiAgentEnabled ? effectiveAgentId : '',
        templateSelectionMode,
        selectedTemplateIds: finalIds,
        selectedTemplateCategory:
          templateSelectionMode === 'category' ? selectedTemplateCategory : '',
      });
      setName('');
      setTargetNiche('');
      setAiAgentEnabled(false);
      setBuilderStep(1);
      setShowBuilder(false);
      setExecutionNote('Campanha salva com fila inteligente pronta para disparo controlado.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao criar campanha.');
    } finally {
      setCreating(false);
    }
  }

  async function handleQueueAction(
    camp: Campaign,
    action: 'start' | 'pause' | 'resume' | 'cancel'
  ) {
    setActionBusyCampId(camp.id);
    setExecutionNote('');
    try {
      if (action === 'start') {
        await onStartCampaign(camp.id);
        setExecutionNote(`Fila controlada da campanha "${camp.name}" iniciada no servidor.`);
      } else if (action === 'pause') {
        await onPauseCampaign(camp.id);
        setExecutionNote(
          camp.aiAgentEnabled
            ? `Disparo da campanha "${camp.name}" pausado. O Agente IA segue respondendo os contatos já abordados.`
            : `Disparo da campanha "${camp.name}" pausado com segurança.`
        );
      } else if (action === 'resume') {
        await onResumeCampaign(camp.id);
        setExecutionNote(`Fila da campanha "${camp.name}" retomada do ponto exato onde parou.`);
      } else {
        await onCancelCampaign(camp.id);
        setExecutionNote(`Campanha "${camp.name}" cancelada.`);
      }
      if (queueCampId === camp.id) {
        const items = await onFetchCampaignQueue(camp.id);
        setQueueItemsMap((prev) => ({ ...prev, [camp.id]: items }));
      }
    } catch (err) {
      setExecutionNote(err instanceof Error ? err.message : 'Erro ao executar ação na campanha.');
    } finally {
      setActionBusyCampId(null);
    }
  }

  async function handleToggleInspectQueue(camp: Campaign) {
    if (queueCampId === camp.id) {
      setQueueCampId(null);
      return;
    }
    setQueueCampId(camp.id);
    setLoadingQueueId(camp.id);
    try {
      const items = await onFetchCampaignQueue(camp.id);
      setQueueItemsMap((prev) => ({ ...prev, [camp.id]: items }));
    } catch (err) {
      setExecutionNote(err instanceof Error ? err.message : 'Erro ao carregar fila.');
    } finally {
      setLoadingQueueId(null);
    }
  }

  function openIntervalEditor(camp: Campaign) {
    if (editingIntervalCampId === camp.id) {
      setEditingIntervalCampId(null);
      return;
    }
    setEditingIntervalCampId(camp.id);
    setEditIntMode(camp.intervalMode || 'variable');
    setEditIntPreset(camp.intervalPreset || 'custom');
    setEditIntMin(Math.max(5, camp.minDelaySec || 30));
    setEditIntMax(Math.max(5, camp.maxDelaySec || 60));
    setEditBatchSize(camp.batchSize ?? 15);
    setEditBatchPause(camp.batchPauseSec ?? 120);
  }

  async function handleSaveCampaignIntervals(campId: string) {
    setActionBusyCampId(campId);
    try {
      const safeMin = Math.max(5, Math.round(Number(editIntMin) || 5));
      const safeMax =
        editIntMode === 'fixed' ? safeMin : Math.max(safeMin, Math.round(Number(editIntMax) || safeMin));
      await onUpdateCampaignIntervals(campId, {
        intervalMode: editIntMode,
        intervalPreset: editIntPreset,
        minDelaySec: safeMin,
        maxDelaySec: safeMax,
        batchSize: Math.max(0, Number(editBatchSize) || 0),
        batchPauseSec: Math.max(0, Number(editBatchPause) || 0),
      });
      setEditingIntervalCampId(null);
      setExecutionNote('Intervalos de envio atualizados.');
    } catch (err) {
      setExecutionNote(err instanceof Error ? err.message : 'Erro ao salvar intervalos.');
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
      setExecutionNote(
        nextEnabled
          ? `Agente IA ativado na campanha "${camp.name}". Quem responder (mesmo após pausar o disparo) será atendido automaticamente.`
          : `Agente IA desativado na campanha "${camp.name}".`
      );
    } catch (err) {
      setExecutionNote(
        err instanceof Error ? err.message : 'Erro ao atualizar Agente IA da campanha.'
      );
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
      <PageHeader
        icon={<Send className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        title="Campanhas & Fila Inteligente"
        subtitle="Disparos sequenciais controlados no servidor com proteção à saúde da conta e distribuição de modelos."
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
              variant={showBuilder ? 'carbon' : 'primary'}
              onClick={() => {
                setShowBuilder((v) => !v);
                setFormError('');
              }}
            >
              <Plus className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
              <span>{showBuilder ? 'Fechar criador' : 'Nova Campanha'}</span>
            </Button>
          </div>
        }
      />

      {/* Unified 4-Cell Fleet Telemetry Strip */}
      <div className="rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 overflow-hidden">
        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Campanhas na conta
          </p>
          <p className="text-2xl font-bold text-[#090D16] dark:text-white font-display tabular-nums">
            {fleetTelemetry.total}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300 tabular-nums">
            {fleetTelemetry.running} em execução agora
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Contatos na fila
          </p>
          <p className="text-2xl font-bold text-[#090D16] dark:text-white font-display tabular-nums">
            {fleetTelemetry.pending}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            Aguardando cadência segura
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Mensagens disparadas
          </p>
          <p className="text-2xl font-bold text-[#16A34A] dark:text-emerald-400 font-display tabular-nums">
            {fleetTelemetry.sent}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300 tabular-nums">
            {connectedInstances.length} WhatsApp(s) online
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Taxa de entrega
          </p>
          <p className="text-2xl font-bold text-[#2563EB] dark:text-blue-400 font-display tabular-nums">
            {fleetTelemetry.deliveryRate}%
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            Monitoramento anti-bloqueio
          </p>
        </div>
      </div>

      {/* Collapsible Architectural 4-Step Guide Strip */}
      {showHowTo && (
        <div className="rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E5EB] px-5 py-3 bg-[#F8F9FB] dark:border-slate-800 dark:bg-[#0D1321]">
            <h3 className="text-xs font-semibold text-[#090D16] dark:text-white">
              Arquitetura de Disparos Controlados
            </h3>
            <Button variant="ghost" size="xs" onClick={() => setShowHowTo(false)}>
              Ocultar guia
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800">
            {HOW_TO_USE_STEPS.map((item) => (
              <div key={item.step} className="p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[#16A34A] dark:text-emerald-400 font-mono">
                  {item.step}
                </p>
                <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                  {item.title}
                </p>
                <p className="text-xs text-[#475569] leading-relaxed dark:text-slate-300">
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

      {executionNote && <Alert variant="info">{executionNote}</Alert>}

      {/* 3-Step Guided Wizard Builder */}
      {showBuilder && (
        <Card padding="none" className="overflow-hidden">
          <form onSubmit={handleCreateSubmit}>
            {/* Carbon Stepper Header */}
            <div className="border-b border-[#E2E5EB] bg-[#F8F9FB] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 dark:border-slate-800 dark:bg-[#0D1321]">
              <div className="flex flex-wrap items-center gap-2">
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
                        setBuilderStep(st.num);
                      }}
                      className={`inline-flex items-center gap-2 rounded-[8px] px-3.5 py-2 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                        isActive
                          ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                          : isDone
                            ? 'bg-[#DCFCE7] text-[#166534] border border-[#BBF7D0] dark:bg-[#16A34A]/20 dark:text-emerald-300 dark:border-emerald-800/60'
                            : 'bg-white text-[#475569] border border-[#E2E5EB] hover:text-[#090D16] dark:bg-[#101726] dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {isDone && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      <span>{st.label}</span>
                    </button>
                  );
                })}
              </div>

              <Badge variant="carbon">{matchingLeadsForBuilder.length} lead(s) no público</Badge>
            </div>

            <div className="p-6 space-y-6">
              {/* STEP 1 */}
              {builderStep === 1 && (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-[#090D16] dark:text-white font-display">
                      Etapa 1 — Nome, WhatsApp remetente e Agente IA
                    </h3>
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      Defina o canal de envio e se um agente autônomo responderá aos leads assim que interagirem.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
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
                      label="WhatsApp que vai enviar"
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

                  {/* AI Agent Toggle Pane */}
                  <div
                    className={`rounded-[10px] border p-4 space-y-4 transition-colors duration-150 ${
                      aiAgentEnabled
                        ? 'border-[#C4B5FD] bg-[#F5F3FF]/60 dark:border-violet-800/60 dark:bg-violet-950/20'
                        : 'border-[#E2E5EB] bg-[#F8F9FB] dark:border-slate-800 dark:bg-[#0D1321]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={`h-9 w-9 rounded-[8px] flex items-center justify-center shrink-0 ${
                            aiAgentEnabled
                              ? 'bg-[#EDE9FE] text-[#7C3AED] dark:bg-violet-500/20 dark:text-violet-300'
                              : 'bg-white border border-[#E2E5EB] text-[#64748B] dark:bg-[#101726] dark:border-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <Bot className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                        </div>
                        <div className="space-y-0.5">
                          <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                            Adicionar agente de IA
                          </p>
                          <p className="text-xs text-[#475569] dark:text-slate-300">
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
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-violet-200/70 items-start dark:border-violet-800/40">
                        <div className="md:col-span-5">
                          <Select
                            id="camp-ai-agent"
                            label="Selecionar agente responsável"
                            value={effectiveAgentId}
                            onChange={(e) => setAiAgentId(e.target.value)}
                          >
                            {aiAgents.length === 0 ? (
                              <option value="">Closer de Sites (Padrão)</option>
                            ) : (
                              aiAgents.map((agent) => (
                                <option key={agent.id} value={agent.id}>
                                  {agent.name} — {agent.companyName}
                                </option>
                              ))
                            )}
                          </Select>
                        </div>

                        <div className="md:col-span-7 rounded-[8px] border border-[#E2E5EB] bg-white p-3.5 text-xs space-y-1 dark:border-slate-800 dark:bg-[#101726]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#090D16] dark:text-white">
                              {selectedAgent?.name || 'Closer de Sites'} (
                              {selectedAgent?.companyName || 'Outvance'})
                            </span>
                            {onNavigate && (
                              <button
                                type="button"
                                onClick={() => onNavigate('ai_agents')}
                                className="text-[#7C3AED] hover:underline font-semibold cursor-pointer dark:text-violet-300"
                              >
                                Editar preços e regras →
                              </button>
                            )}
                          </div>
                          <p className="text-[#475569] dark:text-slate-300">
                            {selectedAgent?.specialty ||
                              'Especialista consultivo na venda de serviços e atendimento comercial.'}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2 */}
              {builderStep === 2 && (
                <div className="space-y-5">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-[#090D16] dark:text-white font-display">
                      Etapa 2 — Escolha os Modelos de Envio ou Escreva Personalizado
                    </h3>
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      Ao escolher vários modelos ou uma categoria inteira, o disparador sorteia automaticamente entre eles sem repetir à toa para contatos já abordados.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                          className={`rounded-[10px] border p-3.5 text-left transition-colors duration-150 cursor-pointer space-y-1 ${
                            active
                              ? 'border-[#090D16] bg-[#090D16] text-white dark:border-white dark:bg-white dark:text-[#090D16]'
                              : 'border-[#E2E5EB] bg-[#F8F9FB] text-[#090D16] hover:bg-white dark:border-slate-800 dark:bg-[#0D1321] dark:text-white dark:hover:bg-[#161F33]'
                          }`}
                        >
                          <p className="text-xs font-semibold">{opt.title}</p>
                          <p
                            className={`text-xs leading-snug ${
                              active
                                ? 'text-slate-300 dark:text-slate-600'
                                : 'text-[#64748B] dark:text-slate-400'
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
                          <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-3 dark:border-slate-800 dark:bg-[#0D1321]">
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
                            <p className="text-xs text-[#166534] font-semibold dark:text-emerald-300 tabular-nums">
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
                                <span className="text-[#64748B] tabular-nums dark:text-slate-400">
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

                            <div className="max-h-[290px] overflow-y-auto divide-y divide-[#E2E5EB] dark:divide-slate-800 rounded-[10px] border border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726]">
                              {filteredTemplatesPicker.map((tpl) => {
                                const checked = selectedTemplateIds.includes(tpl.id);
                                return (
                                  <label
                                    key={tpl.id}
                                    className={`flex items-start gap-3 p-3 cursor-pointer transition-colors duration-150 ${
                                      checked
                                        ? 'bg-[#DCFCE7]/35 dark:bg-[#16A34A]/15'
                                        : 'hover:bg-[#F8F9FB] dark:hover:bg-[#161F33]'
                                    }`}
                                  >
                                    <input
                                      type={templateSelectionMode === 'single' ? 'radio' : 'checkbox'}
                                      name="library-template-pick"
                                      checked={checked}
                                      onChange={() => handleToggleTemplatePick(tpl.id)}
                                      className="mt-1 rounded border-[#CBD5E1] text-[#16A34A] focus:ring-[#16A34A]"
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-xs font-semibold text-[#090D16] truncate dark:text-white">
                                          {tpl.name}
                                        </p>
                                        <span className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                                          {tpl.category}
                                        </span>
                                      </div>
                                      <p className="text-xs text-[#64748B] line-clamp-2 dark:text-slate-400">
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
                        <span className="text-xs font-semibold text-[#475569] flex items-center gap-1.5 dark:text-slate-300">
                          <MessageSquare className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                          Prévia personalizada ({resolvedLibraryTemplates.length} selecionado(s))
                        </span>
                        <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-3 min-h-[180px] dark:border-slate-800 dark:bg-[#0D1321]">
                          <p className="text-xs text-[#64748B] dark:text-slate-400">
                            Exemplo real:{' '}
                            <span className="font-semibold text-[#090D16] dark:text-white">
                              {sampleLead.company}
                            </span>
                            {sampleLead.city ? ` · ${sampleLead.city}` : ''}
                          </p>
                          <div className="rounded-[10px] rounded-tr-xs bg-[#DCFCE7] border border-[#BBF7D0] px-4 py-3 text-sm text-[#090D16] whitespace-pre-wrap leading-relaxed dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-slate-100">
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
                              className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                                safeActiveVarIdx === idx
                                  ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                                  : 'border border-[#E2E5EB] bg-white text-[#475569] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300'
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
                              className="text-xs font-semibold text-[#090D16] dark:text-white"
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
                            <span className="text-[#64748B] mr-1 dark:text-slate-400">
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
                                className="rounded-[6px] border border-[#E2E5EB] bg-[#F8F9FB] px-2.5 py-1 font-mono text-[11px] font-medium text-[#475569] hover:border-[#090D16] hover:text-[#090D16] cursor-pointer transition-colors dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-white dark:hover:text-white"
                              >
                                + {token}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="lg:col-span-5 space-y-2.5">
                          <span className="text-xs font-semibold text-[#475569] flex items-center gap-1.5 dark:text-slate-300">
                            <MessageSquare className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                            Prévia no WhatsApp
                          </span>
                          <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-3 min-h-[168px] dark:border-slate-800 dark:bg-[#0D1321]">
                            <p className="text-xs text-[#64748B] dark:text-slate-400">
                              Exemplo:{' '}
                              <span className="font-semibold text-[#090D16] dark:text-white">
                                {sampleLead.name}
                              </span>
                            </p>
                            <div className="rounded-[10px] rounded-tr-xs bg-[#DCFCE7] border border-[#BBF7D0] px-4 py-3 text-sm text-[#090D16] whitespace-pre-wrap leading-relaxed dark:bg-emerald-950/60 dark:border-emerald-800/60 dark:text-slate-100">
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
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold text-[#090D16] dark:text-white font-display">
                        Etapa 3 — Intervalos de Envio &amp; Integridade da Conta
                      </h3>
                      <p className="text-xs text-[#64748B] dark:text-slate-400">
                        Envios sequenciais controlados respeitam os limites da conexão, monitoramento de falhas e pedidos de descadastramento.
                      </p>
                    </div>

                    <div className="inline-flex rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] p-0.5 dark:border-slate-700 dark:bg-[#0D1321]">
                      <button
                        type="button"
                        onClick={() => handleChangeIntervalMode('fixed')}
                        className={`rounded-[6px] px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors duration-150 ${
                          intervalMode === 'fixed'
                            ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                            : 'text-[#64748B] hover:text-[#090D16] dark:text-slate-400'
                        }`}
                      >
                        Intervalo Fixo
                      </button>
                      <button
                        type="button"
                        onClick={() => handleChangeIntervalMode('variable')}
                        className={`rounded-[6px] px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors duration-150 ${
                          intervalMode === 'variable'
                            ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                            : 'text-[#64748B] hover:text-[#090D16] dark:text-slate-400'
                        }`}
                      >
                        Faixa Variável
                      </button>
                    </div>
                  </div>

                  {/* All 7 Presets */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
                    {INTERVAL_PRESETS.map((preset) => {
                      const selected = intervalPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleSelectPreset(preset)}
                          className={`rounded-[10px] border p-3 text-left transition-colors duration-150 cursor-pointer space-y-1 ${
                            selected
                              ? 'border-[#090D16] bg-[#090D16] text-white dark:border-white dark:bg-white dark:text-[#090D16]'
                              : 'border-[#E2E5EB] bg-[#F8F9FB] text-[#090D16] hover:bg-white dark:border-slate-800 dark:bg-[#0D1321] dark:text-white'
                          }`}
                        >
                          <p className="text-xs font-semibold tabular-nums">{preset.label}</p>
                          <p
                            className={`text-[11px] leading-tight ${
                              selected
                                ? 'text-slate-300 dark:text-slate-600'
                                : 'text-[#64748B] dark:text-slate-400'
                            }`}
                          >
                            {preset.desc}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-4 dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                      <Input
                        id="min-delay"
                        label={intervalMode === 'fixed' ? 'Intervalo fixo (seg)' : 'Mínimo da faixa (seg)'}
                        type="number"
                        min={5}
                        max={3600}
                        value={minDelaySec}
                        onChange={(e) => {
                          const val = Math.max(5, Number(e.target.value) || 5);
                          setIntervalPreset('custom');
                          setMinDelaySec(val);
                          if (intervalMode === 'fixed') setMaxDelaySec(val);
                        }}
                        className="tabular-nums"
                      />

                      {intervalMode === 'variable' && (
                        <Input
                          id="max-delay"
                          label="Máximo da faixa (seg)"
                          type="number"
                          min={minDelaySec}
                          max={7200}
                          value={maxDelaySec}
                          onChange={(e) => {
                            setIntervalPreset('custom');
                            setMaxDelaySec(Math.max(minDelaySec, Number(e.target.value) || minDelaySec));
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
                        label="Duração da pausa (seg)"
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

                    <div className="flex flex-wrap items-center gap-6 text-xs text-[#475569] border-t border-[#E2E5EB] pt-3 dark:border-slate-800 dark:text-slate-300">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={shuffleLeads}
                          onChange={(e) => setShuffleLeads(e.target.checked)}
                          className="rounded border-[#CBD5E1] accent-[#16A34A]"
                        />
                        <span>Misturar ordem da fila</span>
                      </label>
                    </div>
                  </div>

                  {/* Unified 4-cell Review Strip */}
                  <div className="rounded-[10px] border border-[#E2E5EB] bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] text-xs dark:border-slate-800 dark:bg-[#101726] dark:divide-slate-800 overflow-hidden">
                    <div className="p-3.5">
                      <p className="text-[#64748B] dark:text-slate-400">Campanha</p>
                      <p className="font-semibold text-[#090D16] truncate dark:text-white mt-0.5">
                        {name || 'Sem nome'}
                      </p>
                    </div>
                    <div className="p-3.5">
                      <p className="text-[#64748B] dark:text-slate-400">WhatsApp remetente</p>
                      <p className="font-semibold text-[#090D16] truncate dark:text-white mt-0.5">
                        {selectedWhatsappLabel}
                      </p>
                    </div>
                    <div className="p-3.5">
                      <p className="text-[#64748B] dark:text-slate-400">Público-alvo</p>
                      <p className="font-semibold text-[#090D16] tabular-nums dark:text-white mt-0.5">
                        {matchingLeadsForBuilder.length} lead(s)
                      </p>
                    </div>
                    <div className="p-3.5">
                      <p className="text-[#64748B] dark:text-slate-400">Modelos &amp; Cadência</p>
                      <p className="font-semibold text-[#166534] tabular-nums dark:text-emerald-300 mt-0.5">
                        {summaryMessageCount} modelo(s) ·{' '}
                        {intervalMode === 'fixed'
                          ? `${minDelaySec}s fixo`
                          : `${minDelaySec}s–${maxDelaySec}s variável`}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {formError && <Alert variant="error">{formError}</Alert>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E5EB] pt-4 dark:border-slate-800">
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
                  {builderStep < 3 ? (
                    <Button variant="carbon" onClick={handleNextStep}>
                      <span>
                        {builderStep === 1 ? 'Próximo: Modelos' : 'Próximo: Intervalos'}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button type="submit" variant="primary" disabled={creating}>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>{creating ? 'Salvando...' : 'Salvar Campanha'}</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* Campaigns Execution Ledger */}
      {campaigns.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Send className="h-6 w-6" aria-hidden="true" />}
            title="Nenhuma campanha salva ainda"
            description="Complete as 3 etapas acima para montar sua primeira fila inteligente de disparos controlados."
            action={
              !showBuilder ? (
                <Button variant="primary" onClick={() => setShowBuilder(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Nova Campanha</span>
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {campaigns.map((camp) => {
            const inst =
              camp.instanceId === 'auto_rotate'
                ? null
                : instances.find((i) => i.id === camp.instanceId);
            const pool = resolveEffectivePool(camp.messagePool, camp.messageTemplate);
            const statusBadge = getCampaignStatusBadge(camp.status);
            const StatusIcon = statusBadge.Icon;
            const pendingCount =
              camp.pendingCount ??
              Math.max(0, camp.totalLeads - (camp.sentCount + camp.failedCount));
            const deliveredCount = camp.deliveredCount ?? 0;
            const skippedCount = camp.skippedCount ?? 0;
            const progress =
              camp.totalLeads > 0
                ? Math.min(
                    100,
                    Math.round(
                      ((camp.sentCount + camp.failedCount + skippedCount) / camp.totalLeads) * 100
                    )
                  )
                : 0;
            const isBusy = actionBusyCampId === camp.id;
            const queueItems = queueItemsMap[camp.id] || [];

            return (
              <Card key={camp.id} padding="none" className="overflow-hidden">
                {/* Campaign Header Row */}
                <div className="p-5 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-[#090D16] dark:text-white font-display">
                        {camp.name}
                      </h3>

                      <Badge variant={statusBadge.variant}>
                        <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{statusBadge.label}</span>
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
                            ? 'Restrição detectada'
                            : camp.accountHealthStatus === 'warning'
                              ? 'Alerta de falhas'
                              : 'Conta saudável'}
                        </span>
                      </Badge>
                    </div>

                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      WhatsApp:{' '}
                      <strong className="font-semibold text-[#090D16] dark:text-slate-200">
                        {camp.instanceId === 'auto_rotate'
                          ? 'Revezar conectados'
                          : inst?.name || 'Removido'}
                      </strong>{' '}
                      · Cadência:{' '}
                      <span className="font-semibold text-[#090D16] tabular-nums dark:text-slate-200">
                        {camp.intervalMode === 'fixed'
                          ? `${camp.minDelaySec}s fixo`
                          : `${camp.minDelaySec}s–${camp.maxDelaySec}s`}
                      </span>{' '}
                      · Modelos:{' '}
                      <strong className="font-semibold text-[#090D16] tabular-nums dark:text-white">
                        {camp.templateSelectionMode === 'category' && camp.selectedTemplateCategory
                          ? `Categoria ${camp.selectedTemplateCategory}`
                          : camp.selectedTemplateIds && camp.selectedTemplateIds.length > 0
                            ? `${camp.selectedTemplateIds.length} modelo(s) biblioteca`
                            : `${pool.length} variação(ões)`}
                      </strong>{' '}
                      · Público:{' '}
                      <strong className="font-semibold text-[#090D16] dark:text-slate-200">
                        {STAGE_LABELS[camp.targetStage as keyof typeof STAGE_LABELS] || 'Todos'}
                        {camp.targetNiche ? ` · Nicho: ${camp.targetNiche}` : ''}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {camp.status === 'rascunho' && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleQueueAction(camp, 'start')}
                      >
                        <Play className="h-4 w-4" aria-hidden="true" />
                        <span>Iniciar Fila</span>
                      </Button>
                    )}

                    {camp.status === 'em_execucao' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleQueueAction(camp, 'pause')}
                      >
                        <Pause className="h-4 w-4 text-[#D97706]" aria-hidden="true" />
                        <span>Pausar Disparo</span>
                      </Button>
                    )}

                    {(camp.status === 'pausada' || camp.status === 'erro') && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleQueueAction(camp, 'resume')}
                      >
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        <span>Retomar</span>
                      </Button>
                    )}

                    {(camp.status === 'em_execucao' ||
                      camp.status === 'pausada' ||
                      camp.status === 'erro') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleQueueAction(camp, 'cancel')}
                      >
                        <Square className="h-4 w-4 text-[#DC2626]" aria-hidden="true" />
                        <span>Cancelar</span>
                      </Button>
                    )}

                    <Button
                      variant={editingIntervalCampId === camp.id ? 'carbon' : 'secondary'}
                      size="sm"
                      onClick={() => openIntervalEditor(camp)}
                    >
                      <Sliders className="h-4 w-4" aria-hidden="true" />
                      <span>Intervalos</span>
                    </Button>

                    <Button
                      variant={queueCampId === camp.id ? 'carbon' : 'secondary'}
                      size="sm"
                      onClick={() => handleToggleInspectQueue(camp)}
                    >
                      <ListChecks className="h-4 w-4" aria-hidden="true" />
                      <span>{queueCampId === camp.id ? 'Ocultar Detalhes & Fila' : 'Detalhes & Fila'}</span>
                    </Button>

                    {confirmDeleteCampId !== camp.id ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteCampId(camp.id)}
                        disabled={camp.status === 'em_execucao'}
                        aria-label={`Excluir campanha ${camp.name}`}
                        className="text-[#64748B] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="danger"
                          size="xs"
                          onClick={async () => {
                            await onDeleteCampaign(camp);
                            setConfirmDeleteCampId(null);
                          }}
                        >
                          Excluir
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => setConfirmDeleteCampId(null)}
                        >
                          Não
                        </Button>
                      </div>
                    )}
                  </div>
                </div>

                {camp.pauseReason && (
                  <div className="px-5 pb-4">
                    <Alert variant="warning">
                      <strong>Motivo da pausa:</strong> {camp.pauseReason}
                    </Alert>
                  </div>
                )}

                {/* Unified 6-Cell Hairline Metric Ribbon */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 border-y border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321]">
                  {[
                    { label: 'Enviadas', val: camp.sentCount, tone: 'text-[#16A34A]' },
                    { label: 'Pendentes', val: pendingCount, tone: 'text-[#090D16] dark:text-white' },
                    { label: 'Entregues', val: deliveredCount, tone: 'text-[#2563EB]' },
                    { label: 'Com falha', val: camp.failedCount, tone: 'text-[#DC2626]' },
                    { label: 'Puladas / Opt-out', val: skippedCount, tone: 'text-[#D97706]' },
                    {
                      label: 'Tempo médio envio',
                      val: `${camp.avgIntervalSec ? camp.avgIntervalSec : camp.minDelaySec}s`,
                      tone: 'text-[#090D16] dark:text-white',
                    },
                  ].map((m) => (
                    <div key={m.label} className="px-4 py-3">
                      <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                        {m.label}
                      </p>
                      <p className={`text-lg font-bold tabular-nums font-display ${m.tone}`}>
                        {m.val}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Execution Timeline & Cadence Summary Strip */}
                {(() => {
                  const timing = computeCampaignTiming(camp, nowTickMs);
                  const batchLabel =
                    camp.batchSize && camp.batchSize > 0 && camp.batchPauseSec && camp.batchPauseSec > 0
                      ? `Lote ${camp.batchSize} msgs · pausa ${camp.batchPauseSec}s`
                      : 'Sem pausa em lote';
                  const strategyLabel =
                    DRAW_STRATEGY_LABELS[camp.drawStrategy || 'shuffle_no_repeat'] || 'Alternado';

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 border-b border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726]">
                      <div className="px-4 py-3 space-y-0.5">
                        <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                          Duração do envio
                        </p>
                        <p className="text-sm font-bold text-[#090D16] font-mono tabular-nums dark:text-white">
                          {timing.durationLabel}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                          {timing.durationSub}
                        </p>
                      </div>

                      <div className="px-4 py-3 space-y-0.5">
                        <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                          Início &amp; Conclusão
                        </p>
                        <p className="text-xs font-semibold text-[#090D16] font-mono tabular-nums dark:text-slate-100">
                          Início: {timing.startedMs ? formatDateTimeFull(camp.startedAt) : 'Ainda não iniciada'}
                        </p>
                        <p className="text-[11px] text-[#64748B] font-mono tabular-nums dark:text-slate-400">
                          {timing.completedMs
                            ? `Fim: ${formatDateTimeFull(camp.completedAt)}`
                            : camp.status === 'pausada' && timing.pausedMs
                              ? `Pausada: ${formatDateTimeFull(camp.pausedAt)}`
                              : camp.status === 'em_execucao'
                                ? 'Em execução ao vivo'
                                : `Criada: ${formatDateTimeFull(camp.createdAt)}`}
                        </p>
                      </div>

                      <div className="px-4 py-3 space-y-0.5">
                        <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                          Ritmo &amp; Lotes
                        </p>
                        <p className="text-xs font-semibold text-[#090D16] font-mono tabular-nums dark:text-slate-100">
                          ~{timing.msgsPerHour} msgs/h ({timing.avgSec}s/envio)
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                          {batchLabel} · {camp.intervalMode === 'fixed' ? 'Fixo' : 'Aleatório'}
                        </p>
                      </div>

                      <div className="px-4 py-3 space-y-0.5">
                        <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                          Estratégia &amp; Modo
                        </p>
                        <p className="text-xs font-semibold text-[#090D16] truncate dark:text-slate-100">
                          {strategyLabel}
                        </p>
                        <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                          {camp.mode === 'simulacao' ? 'Modo Simulação' : 'Disparo Real WhatsApp'} ·{' '}
                          {camp.shuffleLeads !== false ? 'Fila embaralhada' : 'Ordem da lista'}
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* Progress + AI Control + Expandable Inspectors */}
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="w-full sm:flex-1 sm:min-w-[200px] h-2 rounded-[4px] bg-[#E2E5EB] overflow-hidden dark:bg-slate-800">
                      <div
                        className="h-full bg-[#16A34A] transition-all duration-300 rounded-[4px]"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <span className="text-[#475569] tabular-nums dark:text-slate-300">
                      <strong className="text-[#090D16] dark:text-white">{progress}%</strong> · Total na fila:{' '}
                      <strong className="text-[#090D16] dark:text-white">{camp.totalLeads}</strong>
                    </span>
                  </div>

                  {/* Inline Interval Editor */}
                  {editingIntervalCampId === camp.id && (
                    <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-3 dark:border-slate-800 dark:bg-[#0D1321]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                          Ajustar Intervalo de Envio em Tempo Real
                        </p>
                        <div className="inline-flex rounded-[8px] border border-[#E2E5EB] bg-white p-0.5 text-xs dark:border-slate-700 dark:bg-[#101726]">
                          <button
                            type="button"
                            onClick={() => {
                              setEditIntMode('fixed');
                              setEditIntMax(Math.max(5, editIntMin));
                            }}
                            className={`rounded-[6px] px-2.5 py-1 font-semibold cursor-pointer ${
                              editIntMode === 'fixed'
                                ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                                : 'text-[#64748B]'
                            }`}
                          >
                            Fixo
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditIntMode('variable');
                              setEditIntMax(Math.max(editIntMin + 10, editIntMax));
                            }}
                            className={`rounded-[6px] px-2.5 py-1 font-semibold cursor-pointer ${
                              editIntMode === 'variable'
                                ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                                : 'text-[#64748B]'
                            }`}
                          >
                            Variável
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <Input
                          label={editIntMode === 'fixed' ? 'Intervalo (s)' : 'Mínimo (s)'}
                          type="number"
                          min={5}
                          max={3600}
                          value={editIntMin}
                          onChange={(e) => {
                            const val = Math.max(5, Number(e.target.value) || 5);
                            setEditIntPreset('custom');
                            setEditIntMin(val);
                            if (editIntMode === 'fixed') setEditIntMax(val);
                          }}
                          className="tabular-nums"
                        />
                        {editIntMode === 'variable' && (
                          <Input
                            label="Máximo (s)"
                            type="number"
                            min={editIntMin}
                            max={7200}
                            value={editIntMax}
                            onChange={(e) => {
                              setEditIntPreset('custom');
                              setEditIntMax(Math.max(editIntMin, Number(e.target.value) || editIntMin));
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
                          label="Pausa lote (s)"
                          type="number"
                          min={0}
                          max={1800}
                          value={editBatchPause}
                          onChange={(e) => setEditBatchPause(Number(e.target.value))}
                          className="tabular-nums"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => setEditingIntervalCampId(null)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          variant="primary"
                          size="xs"
                          disabled={isBusy}
                          onClick={() => handleSaveCampaignIntervals(camp.id)}
                        >
                          Salvar Intervalo
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Inline AI Agent Toggle & Selector */}
                  <div
                    className={`rounded-[10px] border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
                      camp.aiAgentEnabled
                        ? 'border-[#C4B5FD] bg-[#F5F3FF]/60 dark:border-violet-800/60 dark:bg-violet-950/20'
                        : 'border-[#E2E5EB] bg-[#F8F9FB] dark:border-slate-800 dark:bg-[#0D1321]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <Bot
                        className={`h-4 w-4 shrink-0 mt-0.5 ${
                          camp.aiAgentEnabled ? 'text-[#7C3AED]' : 'text-[#94A3B8]'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-semibold text-[#090D16] dark:text-white">
                          {camp.aiAgentEnabled
                            ? `Agente IA ativo (${
                                aiAgents.find((a) => a.id === camp.aiAgentId)?.name ||
                                'Closer de Sites'
                              })`
                            : 'Agente IA desativado nesta campanha'}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400">
                          {camp.aiAgentEnabled
                            ? 'Responde automaticamente no WhatsApp usando o contexto do modelo inicial enviado, mesmo se você pausar o disparo.'
                            : 'Ative para o agente assumir automaticamente quando os leads desta campanha responderem.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {camp.aiAgentEnabled && aiAgents.length > 0 && (
                        <Select
                          aria-label={`Agente de IA da campanha ${camp.name}`}
                          value={camp.aiAgentId || defaultAgent?.id || ''}
                          disabled={togglingAiCampId === camp.id}
                          onChange={(e) => handleToggleCardAI(camp, true, e.target.value)}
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
                          handleToggleCardAI(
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

                  {/* Expandable Dispatch Analytics & Detailed Queue Inspector */}
                  {queueCampId === camp.id && (() => {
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
                            appliedIntervals.reduce((acc, v) => acc + v, 0) /
                              appliedIntervals.length
                          )
                        : 0;

                    const totalAttempts = queueItems.reduce((acc, it) => acc + (it.attempts || 0), 0);
                    const triedCount = camp.sentCount + camp.failedCount;
                    const successPct =
                      triedCount > 0 ? Math.round((camp.sentCount / triedCount) * 100) : 0;

                    // Template & chip distribution
                    const tplUsage = new Map<string, number>();
                    const chipUsage = new Map<string, number>();
                    for (const it of queueItems) {
                      if (it.status === 'sent' || it.status === 'delivered' || it.status === 'read') {
                        const tLabel = it.templateName || 'Modelo da campanha';
                        tplUsage.set(tLabel, (tplUsage.get(tLabel) || 0) + 1);
                        const instLabel =
                          instances.find((i) => i.id === it.instanceId)?.name || 'WhatsApp';
                        chipUsage.set(instLabel, (chipUsage.get(instLabel) || 0) + 1);
                      }
                    }

                    const statusCounts = {
                      all: queueItems.length,
                      sent: queueItems.filter(
                        (it) =>
                          it.status === 'sent' ||
                          it.status === 'delivered' ||
                          it.status === 'read' ||
                          it.status === 'accepted_by_api'
                      ).length,
                      failed: queueItems.filter(
                        (it) => it.status === 'failed' || it.status === 'rejected'
                      ).length,
                      skipped: queueItems.filter(
                        (it) =>
                          it.status === 'skipped_replied' ||
                          it.status === 'skipped_optout' ||
                          it.status === 'skipped_duplicate' ||
                          it.status === 'cancelled'
                      ).length,
                      pending: queueItems.filter(
                        (it) => it.status === 'pending' || it.status === 'processing'
                      ).length,
                    };

                    const qLower = queueSearch.trim().toLowerCase();
                    const visibleQueueItems = queueItems.filter((it) => {
                      if (queueStatusFilter === 'sent') {
                        if (
                          !['sent', 'delivered', 'read', 'accepted_by_api'].includes(it.status)
                        ) {
                          return false;
                        }
                      } else if (queueStatusFilter === 'failed') {
                        if (!['failed', 'rejected'].includes(it.status)) return false;
                      } else if (queueStatusFilter === 'skipped') {
                        if (
                          ![
                            'skipped_replied',
                            'skipped_optout',
                            'skipped_duplicate',
                            'cancelled',
                          ].includes(it.status)
                        ) {
                          return false;
                        }
                      } else if (queueStatusFilter === 'pending') {
                        if (!['pending', 'processing'].includes(it.status)) return false;
                      }

                      if (!qLower) return true;
                      return (
                        it.leadName.toLowerCase().includes(qLower) ||
                        it.phone.toLowerCase().includes(qLower) ||
                        (it.templateName || '').toLowerCase().includes(qLower) ||
                        (it.lastError || '').toLowerCase().includes(qLower) ||
                        (it.renderedBody || '').toLowerCase().includes(qLower)
                      );
                    });

                    const anchorStartMs = toTimestampMs(camp.startedAt) || firstProcessedMs;

                    return (
                      <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] overflow-hidden dark:border-slate-800 dark:bg-[#0D1321]">
                        {/* Header Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E5EB] bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#101726]">
                          <div>
                            <p className="text-xs font-semibold text-[#090D16] tabular-nums dark:text-white">
                              Relatório Completo do Envio &amp; Fila ({queueItems.length} contatos)
                            </p>
                            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                              Horários reais por contato, duração do disparo, chip utilizado e conteúdo exato enviado.
                            </p>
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
                            {loadingQueueId === camp.id ? 'Atualizando...' : 'Atualizar dados'}
                          </Button>
                        </div>

                        {loadingQueueId === camp.id && queueItems.length === 0 ? (
                          <p className="text-xs text-[#64748B] p-5 dark:text-slate-400">
                            Carregando histórico detalhado do envio...
                          </p>
                        ) : queueItems.length === 0 ? (
                          <p className="text-xs text-[#64748B] p-5 dark:text-slate-400">
                            A fila será populada automaticamente ao clicar em Iniciar Fila.
                          </p>
                        ) : (
                          <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
                            {/* Computed Execution Telemetry Strip */}
                            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321]">
                              <div className="p-3.5 space-y-0.5">
                                <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                                  Janela real de disparos
                                </p>
                                <p className="text-sm font-bold text-[#090D16] font-mono tabular-nums dark:text-white">
                                  {activeWindowMs > 0 ? formatDurationExact(activeWindowMs) : '—'}
                                </p>
                                <p className="text-[11px] text-[#64748B] font-mono tabular-nums dark:text-slate-400">
                                  {firstProcessedMs > 0
                                    ? `${formatTimeShort(firstProcessedMs)} → ${formatTimeShort(lastProcessedMs)}`
                                    : 'Sem envios registrados'}
                                </p>
                              </div>

                              <div className="p-3.5 space-y-0.5">
                                <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                                  Intervalos reais aplicados
                                </p>
                                <p className="text-sm font-bold text-[#090D16] font-mono tabular-nums dark:text-white">
                                  {avgApplied > 0 ? `Média ${avgApplied}s` : '—'}
                                </p>
                                <p className="text-[11px] text-[#64748B] font-mono tabular-nums dark:text-slate-400">
                                  {appliedIntervals.length > 0
                                    ? `Mín ${minApplied}s · Máx ${maxApplied}s`
                                    : 'Sem intervalos registrados'}
                                </p>
                              </div>

                              <div className="p-3.5 space-y-0.5">
                                <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                                  Efetividade &amp; Tentativas
                                </p>
                                <p className="text-sm font-bold text-[#16A34A] font-mono tabular-nums dark:text-emerald-400">
                                  {successPct}% de sucesso
                                </p>
                                <p className="text-[11px] text-[#64748B] font-mono tabular-nums dark:text-slate-400">
                                  {totalAttempts} tentativa(s) no servidor
                                </p>
                              </div>

                              <div className="p-3.5 space-y-0.5">
                                <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                                  Chips &amp; Modelos usados
                                </p>
                                <p className="text-xs font-semibold text-[#090D16] truncate dark:text-white">
                                  {chipUsage.size > 0
                                    ? Array.from(chipUsage.entries())
                                        .map(([k, v]) => `${k} (${v})`)
                                        .join(' · ')
                                    : 'Nenhum envio concluído'}
                                </p>
                                <p className="text-[11px] text-[#64748B] truncate dark:text-slate-400">
                                  {tplUsage.size > 0
                                    ? `${tplUsage.size} modelo(s) sorteado(s)`
                                    : '—'}
                                </p>
                              </div>
                            </div>

                            {/* Template Usage Breakdown */}
                            {tplUsage.size > 0 && (
                              <div className="px-4 py-2.5 bg-white dark:bg-[#101726] flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                                <span className="font-semibold text-[#475569] dark:text-slate-300">
                                  Modelos sorteados:
                                </span>
                                {Array.from(tplUsage.entries()).map(([tName, count]) => (
                                  <span
                                    key={tName}
                                    className="text-[#64748B] dark:text-slate-400"
                                  >
                                    {tName}{' '}
                                    <strong className="font-mono text-[#090D16] tabular-nums dark:text-white">
                                      ({count}x)
                                    </strong>
                                  </span>
                                ))}
                              </div>
                            )}

                            {/* Filter & Search Bar */}
                            <div className="px-4 py-3 bg-white dark:bg-[#101726] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {(
                                  [
                                    ['all', 'Todos', statusCounts.all],
                                    ['sent', 'Enviadas', statusCounts.sent],
                                    ['failed', 'Falhas', statusCounts.failed],
                                    ['skipped', 'Puladas', statusCounts.skipped],
                                    ['pending', 'Pendentes', statusCounts.pending],
                                  ] as const
                                ).map(([fKey, fLabel, fCount]) => {
                                  const active = queueStatusFilter === fKey;
                                  return (
                                    <button
                                      key={fKey}
                                      type="button"
                                      onClick={() => setQueueStatusFilter(fKey)}
                                      className={`rounded-[6px] px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap ${
                                        active
                                          ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                                          : 'border border-[#E2E5EB] bg-[#F8F9FB] text-[#475569] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300'
                                      }`}
                                    >
                                      {fLabel}{' '}
                                      <span className="font-mono tabular-nums opacity-80">
                                        ({fCount})
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="w-full sm:w-64">
                                <Input
                                  type="search"
                                  value={queueSearch}
                                  onChange={(e) => setQueueSearch(e.target.value)}
                                  placeholder="Buscar contato, telefone ou erro..."
                                  className="!h-8 text-xs"
                                />
                              </div>
                            </div>

                            {/* Queue Contacts Timeline List */}
                            <div className="max-h-[420px] overflow-y-auto divide-y divide-[#E2E5EB] bg-white dark:divide-slate-800 dark:bg-[#101726]">
                              {visibleQueueItems.length === 0 ? (
                                <p className="p-5 text-xs text-[#64748B] text-center dark:text-slate-400">
                                  Nenhum contato encontrado para este filtro.
                                </p>
                              ) : (
                                visibleQueueItems.map((item) => {
                                  const meta = QUEUE_STATUS_META[item.status] || QUEUE_STATUS_META.pending;
                                  const itemInstName =
                                    instances.find((i) => i.id === item.instanceId)?.name || 'WhatsApp';
                                  const processedMs = toTimestampMs(item.processedAt);
                                  const deliveredMs = toTimestampMs(item.deliveredAt);
                                  const elapsedSinceStart =
                                    processedMs > 0 && anchorStartMs > 0 && processedMs >= anchorStartMs
                                      ? formatDurationExact(processedMs - anchorStartMs)
                                      : '';
                                  const isBodyOpen = Boolean(expandedBodyItemIds[item.id]);

                                  return (
                                    <div key={item.id} className="px-4 py-3 space-y-2 text-xs">
                                      <div className="flex flex-wrap items-start justify-between gap-3">
                                        <div className="min-w-0 space-y-1 flex-1">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-mono text-[11px] font-semibold text-[#64748B] tabular-nums">
                                              #{item.position}
                                            </span>
                                            <span className="font-semibold text-[#090D16] dark:text-white">
                                              {item.leadName}
                                            </span>
                                            <span className="font-mono text-[#64748B] dark:text-slate-400">
                                              {item.phone}
                                            </span>
                                            <Badge variant={meta.variant}>{meta.label}</Badge>
                                          </div>

                                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#64748B] dark:text-slate-400">
                                            <span>
                                              Chip:{' '}
                                              <strong className="text-[#090D16] dark:text-slate-200">
                                                {itemInstName}
                                              </strong>
                                            </span>
                                            <span aria-hidden="true">·</span>
                                            <span>
                                              Modelo:{' '}
                                              <strong className="text-[#090D16] dark:text-slate-200">
                                                {item.templateName || 'Mensagem da campanha'}
                                              </strong>
                                              {item.templateCategory ? ` (${item.templateCategory})` : ''}
                                            </span>
                                            {processedMs > 0 && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-mono tabular-nums">
                                                  Horário: {formatDateTimeFull(item.processedAt)}
                                                </span>
                                              </>
                                            )}
                                            {elapsedSinceStart && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-mono tabular-nums text-[#090D16] dark:text-slate-200">
                                                  +{elapsedSinceStart} do início
                                                </span>
                                              </>
                                            )}
                                            {item.intervalAppliedSec > 0 && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-mono tabular-nums">
                                                  Intervalo: {item.intervalAppliedSec}s
                                                </span>
                                              </>
                                            )}
                                            {deliveredMs > 0 && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-mono tabular-nums text-[#16A34A] dark:text-emerald-400">
                                                  Entregue: {formatTimeShort(item.deliveredAt)}
                                                </span>
                                              </>
                                            )}
                                            {item.attempts > 0 && (
                                              <>
                                                <span aria-hidden="true">·</span>
                                                <span className="font-mono tabular-nums">
                                                  {item.attempts} tentativa(s)
                                                </span>
                                              </>
                                            )}
                                          </div>
                                        </div>

                                        {item.renderedBody && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setExpandedBodyItemIds((prev) => ({
                                                ...prev,
                                                [item.id]: !prev[item.id],
                                              }))
                                            }
                                            className="rounded-[6px] border border-[#E2E5EB] bg-[#F8F9FB] px-2.5 py-1 text-[11px] font-medium text-[#475569] hover:text-[#090D16] hover:border-slate-300 cursor-pointer whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:text-white"
                                          >
                                            {isBodyOpen ? 'Ocultar mensagem' : 'Ver mensagem enviada'}
                                          </button>
                                        )}
                                      </div>

                                      {item.lastError && (
                                        <p className="rounded-[6px] border border-red-200 bg-[#FEE2E2]/60 px-2.5 py-1.5 text-[11px] text-[#DC2626] dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                                          Motivo registrado: {item.lastError}
                                        </p>
                                      )}

                                      {isBodyOpen && item.renderedBody && (
                                        <div className="rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] p-3 space-y-1.5 dark:border-slate-800 dark:bg-[#0D1321]">
                                          <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
                                            <span>Mensagem enviada ao contato:</span>
                                            {item.externalMessageId && (
                                              <span className="font-mono">
                                                ID: {item.externalMessageId.slice(0, 22)}
                                              </span>
                                            )}
                                          </div>
                                          <p className="whitespace-pre-wrap text-xs text-[#090D16] leading-relaxed dark:text-slate-200">
                                            {item.renderedBody}
                                          </p>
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
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
