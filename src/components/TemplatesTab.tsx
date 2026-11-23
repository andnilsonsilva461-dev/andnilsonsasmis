import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BellRing,
  BookOpen,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileText,
  Filter,
  Lightbulb,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/apiClient';
import { extractTemplateVariables, renderProspectingMessage } from '../lib/spintax';
import { NoticesSubTab } from './NoticesSubTab';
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
} from './ui';
import {
  TEMPLATE_CATEGORIES,
  type AgentNotice,
  type AIAgent,
  type Campaign,
  type LeadAIConfig,
  type MessageLog,
  type MessageTemplate,
  type TemplateAnalyticsResponse,
  type TemplatePerformanceRow,
} from '../types';

export type TemplatesSubTab = 'library' | 'notices' | 'analytics' | 'intelligence';

interface TemplatesTabProps {
  templates: MessageTemplate[];
  campaigns: Campaign[];
  aiAgents: AIAgent[];
  messages: MessageLog[];
  notices?: AgentNotice[];
  leadConfigs?: LeadAIConfig[];
  initialSubTab?: TemplatesSubTab;
  onClearInitialSubTab?: () => void;
  sellerName?: string;
  onRefreshTemplates: () => Promise<void>;
  onRefreshNotices?: () => Promise<void>;
  onAuthorizeNotice?: (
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
  onRejectNotice?: (noticeId: string, reason: string) => Promise<void>;
  onTakeoverNotice?: (notice: AgentNotice) => Promise<void>;
  onOpenLeadConfig?: (target: {
    leadId: string;
    phone: string;
    leadName: string;
    companyName?: string;
    initialTab?: 'budget' | 'history';
  }) => void;
  onOpenConversation?: (phone: string) => void;
  onUseInCampaign?: (template: MessageTemplate) => void;
}

const VARIABLE_TOKENS = [
  { token: '{{saudacao}}', label: 'Bom dia / Boa tarde' },
  { token: '{{nome_contato}}', label: 'Nome do contato' },
  { token: '{{nome_empresa}}', label: 'Nome da empresa' },
  { token: '{{segmento}}', label: 'Segmento' },
  { token: '{{cidade}}', label: 'Cidade' },
  { token: '{{servico}}', label: 'Serviço' },
  { token: '{{nome_vendedor}}', label: 'Nome do vendedor' },
];

interface TooltipPayloadEntry {
  name?: string;
  value?: number | string;
  color?: string;
}

function CustomChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-[10px] border border-[#E2E5EB] dark:border-slate-700 bg-white dark:bg-[#101726] px-3.5 py-2.5 text-xs shadow-sm space-y-1">
      {label && <p className="font-semibold text-[#090D16] dark:text-white">{label}</p>}
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4">
          <span className="text-[#475569] dark:text-slate-300">{entry.name}:</span>
          <span className="font-semibold tabular-nums text-[#090D16] dark:text-white">
            {entry.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[",;\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function TemplatesTab({
  templates,
  campaigns,
  aiAgents,
  messages,
  notices = [],
  leadConfigs = [],
  initialSubTab,
  onClearInitialSubTab,
  sellerName,
  onRefreshTemplates,
  onRefreshNotices,
  onAuthorizeNotice,
  onRejectNotice,
  onTakeoverNotice,
  onOpenLeadConfig,
  onOpenConversation,
  onUseInCampaign,
}: TemplatesTabProps) {
  const [subTab, setSubTab] = useState<TemplatesSubTab>(initialSubTab || 'library');
  const [statusNote, setStatusNote] = useState('');
  const [errorNote, setErrorNote] = useState('');

  useEffect(() => {
    if (initialSubTab) {
      setSubTab(initialSubTab);
      onClearInitialSubTab?.();
    }
  }, [initialSubTab, onClearInitialSubTab]);

  const pendingNoticesCount = useMemo(
    () => notices.filter((n) => n.status === 'pending').length,
    [notices]
  );

  // Library filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<string>(TEMPLATE_CATEGORIES[0]);
  const [formGoal, setFormGoal] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formFavorite, setFormFavorite] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [previewCompleteLead, setPreviewCompleteLead] = useState(true);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Analytics filters
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterCampaignId, setFilterCampaignId] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterTemplateId, setFilterTemplateId] = useState('');
  const [filterAgentId, setFilterAgentId] = useState('');
  const [filterSegment, setFilterSegment] = useState('');
  const [analytics, setAnalytics] = useState<TemplateAnalyticsResponse | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // AI Optimizer state
  const [aiFocusCategory, setAiFocusCategory] = useState<string>(TEMPLATE_CATEGORIES[0]);
  const [aiObjective, setAiObjective] = useState(
    'Gerar variações consultivas naturais para aumentar taxa de resposta e vendas'
  );
  const [generatingAi, setGeneratingAi] = useState(false);

  const pendingAiTemplates = useMemo(
    () => templates.filter((t) => t.status === 'pending_approval'),
    [templates]
  );

  const activeTemplates = useMemo(
    () => templates.filter((t) => t.status !== 'pending_approval' && t.status !== 'archived'),
    [templates]
  );

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeTemplates.filter((tpl) => {
      if (selectedCategory !== 'ALL' && tpl.category !== selectedCategory) return false;
      if (favoritesOnly && !tpl.isFavorite) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        tpl.body.toLowerCase().includes(q) ||
        tpl.commercialGoal.toLowerCase().includes(q)
      );
    });
  }, [activeTemplates, searchQuery, selectedCategory, favoritesOnly]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tpl of activeTemplates) {
      map.set(tpl.category, (map.get(tpl.category) || 0) + 1);
    }
    return map;
  }, [activeTemplates]);

  const fetchAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    try {
      const qs = new URLSearchParams();
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      if (filterCampaignId) qs.set('campaignId', filterCampaignId);
      if (filterCategory) qs.set('category', filterCategory);
      if (filterTemplateId) qs.set('templateId', filterTemplateId);
      if (filterAgentId) qs.set('agentId', filterAgentId);
      if (filterSegment) qs.set('segment', filterSegment);

      const queryStr = qs.toString();
      const res = await apiFetch<{ ok: boolean; analytics: TemplateAnalyticsResponse }>(
        `/api/saas/templates/analytics${queryStr ? `?${queryStr}` : ''}`
      );
      if (res.analytics) {
        setAnalytics(res.analytics);
      }
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Erro ao carregar analytics dos modelos.');
    } finally {
      setLoadingAnalytics(false);
    }
  }, [
    dateFrom,
    dateTo,
    filterCampaignId,
    filterCategory,
    filterTemplateId,
    filterAgentId,
    filterSegment,
  ]);

  useEffect(() => {
    if (subTab === 'analytics' || subTab === 'intelligence') {
      fetchAnalytics().catch(() => {});
    }
  }, [subTab, fetchAnalytics]);

  function openNewTemplateEditor() {
    setEditingTemplateId(null);
    setFormName('');
    setFormCategory(selectedCategory !== 'ALL' ? selectedCategory : TEMPLATE_CATEGORIES[0]);
    setFormGoal('');
    setFormBody('');
    setFormFavorite(false);
    setErrorNote('');
    setEditorOpen(true);
  }

  function openEditTemplateEditor(tpl: MessageTemplate) {
    setEditingTemplateId(tpl.id);
    setFormName(tpl.name);
    setFormCategory(tpl.category);
    setFormGoal(tpl.commercialGoal || '');
    setFormBody(tpl.body);
    setFormFavorite(Boolean(tpl.isFavorite));
    setErrorNote('');
    setEditorOpen(true);
  }

  function insertVariableIntoForm(token: string) {
    setFormBody((prev) => prev + (prev.length === 0 || prev.endsWith(' ') ? '' : ' ') + token);
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setErrorNote('');
    if (formName.trim().length < 2) {
      setErrorNote('Informe um nome para o modelo (mínimo 2 caracteres).');
      return;
    }
    if (formBody.trim().length < 5) {
      setErrorNote('Escreva o texto da mensagem (mínimo 5 caracteres).');
      return;
    }

    setSavingForm(true);
    try {
      if (editingTemplateId) {
        await apiFetch(`/api/saas/templates/${encodeURIComponent(editingTemplateId)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: formName.trim(),
            category: formCategory,
            commercialGoal: formGoal.trim(),
            body: formBody.trim(),
            isFavorite: formFavorite,
          }),
        });
        setStatusNote(`Modelo "${formName.trim()}" atualizado com sucesso.`);
      } else {
        await apiFetch('/api/saas/templates', {
          method: 'POST',
          body: JSON.stringify({
            name: formName.trim(),
            category: formCategory,
            commercialGoal: formGoal.trim(),
            body: formBody.trim(),
            isFavorite: formFavorite,
          }),
        });
        setStatusNote(`Novo modelo "${formName.trim()}" adicionado à biblioteca.`);
      }
      setEditorOpen(false);
      await onRefreshTemplates();
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Erro ao salvar modelo.');
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleFavorite(tpl: MessageTemplate) {
    setBusyActionId(tpl.id);
    try {
      await apiFetch(`/api/saas/templates/${encodeURIComponent(tpl.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ isFavorite: !tpl.isFavorite }),
      });
      await onRefreshTemplates();
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Erro ao atualizar favorito.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDuplicateTemplate(tpl: MessageTemplate) {
    setBusyActionId(tpl.id);
    setErrorNote('');
    try {
      await apiFetch(`/api/saas/templates/${encodeURIComponent(tpl.id)}/duplicate`, {
        method: 'POST',
      });
      setStatusNote(`Cópia de "${tpl.name}" criada na biblioteca.`);
      await onRefreshTemplates();
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Erro ao duplicar modelo.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDeleteTemplate(tpl: MessageTemplate) {
    setBusyActionId(tpl.id);
    setErrorNote('');
    try {
      await apiFetch(`/api/saas/templates/${encodeURIComponent(tpl.id)}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      setStatusNote(`Modelo "${tpl.name}" removido.`);
      await onRefreshTemplates();
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Erro ao excluir modelo.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleApproveAiSuggestion(tpl: MessageTemplate) {
    setBusyActionId(tpl.id);
    setErrorNote('');
    try {
      await apiFetch(`/api/saas/templates/${encodeURIComponent(tpl.id)}/approve`, {
        method: 'POST',
      });
      setStatusNote(`Sugestão "${tpl.name}" aprovada e liberada na biblioteca ativa.`);
      await onRefreshTemplates();
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Erro ao aprovar sugestão.');
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleGenerateAiSuggestions() {
    setGeneratingAi(true);
    setErrorNote('');
    setStatusNote('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        createdTemplates: MessageTemplate[];
        message: string;
      }>('/api/saas/templates/ai-suggest', {
        method: 'POST',
        body: JSON.stringify({
          focusCategory: aiFocusCategory,
          objective: aiObjective,
        }),
      });
      setStatusNote(
        res.message ||
          `${res.createdTemplates?.length || 0} variação(ões) criada(s) aguardando aprovação na Biblioteca.`
      );
      await onRefreshTemplates();
      setSubTab('library');
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Erro ao gerar sugestões com IA.');
    } finally {
      setGeneratingAi(false);
    }
  }

  function handleExportCsv() {
    if (!analytics) return;
    const headers = [
      'Modelo',
      'Categoria',
      'Status',
      'Favorito',
      'Enviados',
      'Entregues',
      'Falhas',
      'Respostas',
      'Taxa de Resposta (%)',
      'Interessados',
      'Taxa de Interesse (%)',
      'Propostas Enviadas',
      'Vendas Confirmadas',
      'Taxa de Conversao (%)',
      'Taxa de Erro (%)',
    ];

    const rows = analytics.byTemplate.map((row) => [
      row.templateName,
      row.category,
      row.status,
      row.isFavorite ? 'Sim' : 'Não',
      row.sent,
      row.delivered,
      row.failed,
      row.replies,
      row.replyRate,
      row.interested,
      row.interestRate,
      row.proposals,
      row.sales,
      row.conversionRate,
      row.errorRate,
    ]);

    const summaryRow = [
      'TOTAL GERAL (FILTRADO)',
      filterCategory || 'Todas',
      '-',
      '-',
      analytics.summary.totalSent,
      analytics.summary.totalDelivered,
      analytics.summary.totalFailed,
      analytics.summary.totalReplies,
      analytics.summary.replyRate,
      analytics.summary.totalInterested,
      analytics.summary.interestRate,
      analytics.summary.totalProposals,
      analytics.summary.totalSales,
      analytics.summary.conversionRate,
      analytics.summary.errorRate,
    ];

    const csvLines = [
      headers.map(escapeCsvCell).join(';'),
      ...rows.map((r) => r.map(escapeCsvCell).join(';')),
      summaryRow.map(escapeCsvCell).join(';'),
    ];

    const blob = new Blob([`\uFEFF${csvLines.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `outvance-relatorio-modelos-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusNote('Relatório CSV de desempenho exportado com os filtros atuais.');
  }

  const previewSampleText = useMemo(() => {
    const raw = formBody || 'Olá, {{nome_contato}}! Vi a {{nome_empresa}} em {{cidade}}...';
    if (previewCompleteLead) {
      return renderProspectingMessage(raw, {
        name: 'Carlos Mendes',
        company: 'Clínica Odonto Prime',
        role: 'Odontologia',
        city: 'Curitiba',
        service: 'criação de site profissional',
        sellerName: sellerName || 'Equipe Outvance',
      });
    }
    return renderProspectingMessage(raw, {
      name: 'Studio Bela Forma',
      company: 'Studio Bela Forma',
      role: '',
      city: '',
      service: 'criação de site profissional',
      sellerName: sellerName || 'Equipe Outvance',
    });
  }, [formBody, previewCompleteLead, sellerName]);

  const categoryChartData = useMemo(() => {
    if (!analytics) return [];
    return analytics.byCategory
      .filter((c) => c.sent > 0)
      .map((c) => ({
        name: c.category.length > 18 ? `${c.category.slice(0, 16)}…` : c.category,
        'Resposta %': c.replyRate,
        'Interesse %': c.interestRate,
        'Conversão %': c.conversionRate,
      }));
  }, [analytics]);

  const modelChartData = useMemo(() => {
    if (!analytics) return [];
    return analytics.byTemplate
      .filter((t) => t.sent > 0)
      .sort((a, b) => b.conversionRate - a.conversionRate || b.replyRate - a.replyRate || b.sent - a.sent)
      .slice(0, 8)
      .map((t) => ({
        name: t.templateName.length > 18 ? `${t.templateName.slice(0, 16)}…` : t.templateName,
        'Resposta %': t.replyRate,
        'Interesse %': t.interestRate,
        'Conversão %': t.conversionRate,
      }));
  }, [analytics]);

  const campaignChartData = useMemo(() => {
    if (!analytics) return [];
    return analytics.byCampaign.slice(0, 8).map((c) => ({
      name: c.campaignName.length > 18 ? `${c.campaignName.slice(0, 16)}…` : c.campaignName,
      Enviadas: c.sent,
      Respostas: c.replies,
      Vendas: c.sales,
    }));
  }, [analytics]);

  const favoritesCount = useMemo(
    () => activeTemplates.filter((t) => t.isFavorite).length,
    [activeTemplates]
  );

  const testedTemplatesCount = useMemo(
    () => activeTemplates.filter((t) => (t.sentCount || 0) > 0).length,
    [activeTemplates]
  );

  const totalOutboundTagged = useMemo(
    () => messages.filter((m) => m.direction === 'outbound' && Boolean(m.templateId)).length,
    [messages]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<FileText className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        title="Modelos de Envio & Inteligência"
        subtitle="Mais de 50 modelos comerciais prontos, distribuição inteligente sem repetição e métricas reais de conversão."
        actions={
          <>
            <Button variant="secondary" onClick={() => setSubTab('intelligence')}>
              <Sparkles className="h-[18px] w-[18px] stroke-[1.75] text-[#7C3AED]" aria-hidden="true" />
              <span>IA Otimizadora</span>
            </Button>
            <Button variant="primary" onClick={openNewTemplateEditor}>
              <Plus className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
              <span>Novo Modelo</span>
            </Button>
          </>
        }
      />

      {/* Unified 4-Cell Catalog Telemetry Strip */}
      <div className="rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 overflow-hidden">
        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <BookOpen className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
            <span>Modelos Ativos</span>
          </div>
          <p className="text-2xl font-bold text-[#090D16] dark:text-white font-display tabular-nums">
            {activeTemplates.length}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            {TEMPLATE_CATEGORIES.length} categorias comerciais
          </p>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <Star className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
            <span>Favoritos</span>
          </div>
          <p className="text-2xl font-bold text-[#D97706] dark:text-amber-400 font-display tabular-nums">
            {favoritesCount}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            Acesso rápido em campanhas
          </p>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <BarChart3 className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
            <span>Modelos Testados</span>
          </div>
          <p className="text-2xl font-bold text-[#16A34A] dark:text-emerald-400 font-display tabular-nums">
            {testedTemplatesCount}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300 tabular-nums">
            {totalOutboundTagged} disparo(s) rastreado(s)
          </p>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <Sparkles className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
            <span>Sugestões IA Pendentes</span>
          </div>
          <p className="text-2xl font-bold text-[#7C3AED] dark:text-violet-400 font-display tabular-nums">
            {pendingAiTemplates.length}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            Exigem aprovação do admin
          </p>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[#E2E5EB] dark:border-slate-800">
        {[
          { id: 'library' as const, label: 'Biblioteca de Modelos', icon: BookOpen, badge: 0 },
          {
            id: 'notices' as const,
            label: 'Avisos',
            icon: BellRing,
            badge: pendingNoticesCount,
          },
          { id: 'analytics' as const, label: 'Dashboard de Desempenho', icon: BarChart3, badge: 0 },
          { id: 'intelligence' as const, label: 'Ranking & Otimização IA', icon: Award, badge: 0 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`relative inline-flex items-center gap-2 px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 -mb-px ${
                active
                  ? 'border-[#16A34A] text-[#090D16] font-semibold dark:text-white'
                  : 'border-transparent text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <Badge variant={active ? 'green' : 'amber'}>{tab.badge}</Badge>
              )}
            </button>
          );
        })}
      </div>

      {/* Notifications */}
      {statusNote && (
        <Alert
          variant="success"
          action={
            <Button variant="ghost" size="xs" onClick={() => setStatusNote('')}>
              Fechar
            </Button>
          }
        >
          {statusNote}
        </Alert>
      )}

      {errorNote && (
        <Alert
          variant="error"
          action={
            <Button variant="ghost" size="xs" onClick={() => setErrorNote('')}>
              Fechar
            </Button>
          }
        >
          {errorNote}
        </Alert>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 1: LIBRARY (Asymmetric 3/9 Catalog Workbench)             */}
      {/* ================================================================= */}
      {subTab === 'library' && (
        <div className="space-y-6">
          {/* Pending AI Approvals Banner */}
          {pendingAiTemplates.length > 0 && (
            <Card className="border-[#C4B5FD] bg-[#F5F3FF]/60 dark:border-violet-800/60 dark:bg-violet-950/20 space-y-4">
              <div className="flex items-center gap-2.5">
                <Sparkles className="h-[18px] w-[18px] text-[#7C3AED] shrink-0" aria-hidden="true" />
                <div>
                  <h3 className="text-sm font-bold text-[#090D16] dark:text-white">
                    Sugestões geradas pela IA aguardando sua aprovação ({pendingAiTemplates.length})
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    Modelos sugeridos pela IA não entram em campanhas até você aprovar abaixo.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingAiTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-[10px] border border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold text-[#7C3AED] dark:text-violet-300">
                          {tpl.category}
                        </span>
                        <h4 className="text-sm font-bold text-[#090D16] dark:text-white">{tpl.name}</h4>
                      </div>
                      <Badge variant="amber">Pendente</Badge>
                    </div>

                    {tpl.aiRationale && (
                      <p className="text-xs text-[#475569] dark:text-slate-300">
                        <strong className="text-[#090D16] dark:text-white">Racional da IA:</strong> {tpl.aiRationale}
                      </p>
                    )}

                    <p className="text-xs text-[#090D16] dark:text-slate-200 bg-[#F8F9FB] dark:bg-[#0D1321] border border-[#E2E5EB] dark:border-slate-800 rounded-[8px] p-3 leading-relaxed">
                      {tpl.body}
                    </p>

                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyActionId === tpl.id}
                        onClick={() => handleDeleteTemplate(tpl)}
                      >
                        Descartar
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busyActionId === tpl.id}
                        onClick={() => handleApproveAiSuggestion(tpl)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Aprovar na biblioteca</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Create / Edit Template Form */}
          {editorOpen && (
            <Card padding="none" className="overflow-hidden">
              <form onSubmit={handleSaveTemplate}>
                <div className="flex items-center justify-between gap-3 border-b border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] px-5 py-3.5">
                  <h3 className="text-sm font-bold text-[#090D16] dark:text-white font-display">
                    {editingTemplateId ? 'Editar Modelo de Mensagem' : 'Criar Novo Modelo de Mensagem'}
                  </h3>
                  <Button variant="ghost" size="sm" onClick={() => setEditorOpen(false)}>
                    Fechar
                  </Button>
                </div>

                <div className="p-5 sm:p-6 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Input
                      id="tpl-name"
                      label="Nome do modelo"
                      type="text"
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Ex: Diagnóstico Digital Consultivo"
                    />

                    <Select
                      id="tpl-category"
                      label="Categoria comercial"
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                    >
                      {TEMPLATE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </Select>

                    <Input
                      id="tpl-goal"
                      label="Objetivo comercial"
                      type="text"
                      value={formGoal}
                      onChange={(e) => setFormGoal(e.target.value)}
                      placeholder="Ex: Conseguir primeira resposta do decisor"
                    />
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <div className="lg:col-span-7 space-y-2.5">
                      <Textarea
                        id="tpl-body"
                        label="Texto da mensagem (personalização real sem inventar dados)"
                        rows={5}
                        required
                        value={formBody}
                        onChange={(e) => setFormBody(e.target.value)}
                        placeholder="{{saudacao}}, {{nome_contato}}! Vi que a {{nome_empresa}} atua no segmento {{segmento}} em {{cidade}}..."
                        className="leading-relaxed"
                      />
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-[#64748B] dark:text-slate-400 mr-1">
                          Inserir variável:
                        </span>
                        {VARIABLE_TOKENS.map((item) => (
                          <button
                            key={item.token}
                            type="button"
                            onClick={() => insertVariableIntoForm(item.token)}
                            className="rounded-[6px] border border-[#E2E5EB] dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0D1321] px-2.5 py-1 font-mono text-[11px] font-medium text-[#090D16] dark:text-slate-200 hover:border-[#090D16] dark:hover:border-white cursor-pointer transition-colors"
                          >
                            + {item.token}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="lg:col-span-5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#475569] dark:text-slate-300">
                          Prévia de personalização inteligente
                        </span>
                        <button
                          type="button"
                          onClick={() => setPreviewCompleteLead((v) => !v)}
                          className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {previewCompleteLead
                            ? 'Simular lead sem cidade/segmento'
                            : 'Simular lead completo'}
                        </button>
                      </div>

                      <div className="rounded-[10px] border border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] p-4 space-y-2">
                        <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                          {previewCompleteLead
                            ? 'Lead completo: Clínica Odonto Prime · Curitiba'
                            : 'Lead parcial: apenas Studio Bela Forma (campos vazios são omitidos)'}
                        </p>
                        <div className="rounded-[10px] rounded-tr-xs bg-[#DCFCE7] border border-[#BBF7D0] dark:bg-[#16A34A]/20 dark:border-emerald-700/50 px-3.5 py-2.5 text-xs text-[#090D16] dark:text-white whitespace-pre-wrap leading-relaxed">
                          {previewSampleText}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E5EB] dark:border-slate-800 pt-4">
                    <label className="inline-flex items-center gap-2 text-xs text-[#475569] dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formFavorite}
                        onChange={(e) => setFormFavorite(e.target.checked)}
                        className="accent-[#16A34A]"
                      />
                      <span>Marcar este modelo como favorito</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <Button variant="secondary" onClick={() => setEditorOpen(false)}>
                        Cancelar
                      </Button>
                      <Button type="submit" variant="primary" disabled={savingForm}>
                        {savingForm
                          ? 'Salvando...'
                          : editingTemplateId
                            ? 'Salvar Alterações'
                            : 'Criar Modelo'}
                      </Button>
                    </div>
                  </div>
                </div>
              </form>
            </Card>
          )}

          {/* Asymmetric 3/9 Catalog Workbench */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 3-Col Category Index Rail */}
            <aside className="lg:col-span-3 rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#090D16] dark:text-white">
                  Categorias
                </span>
                <button
                  type="button"
                  onClick={() => setFavoritesOnly((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-semibold cursor-pointer transition-colors ${
                    favoritesOnly
                      ? 'bg-[#FEF3C7] text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300'
                      : 'text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Star className={`h-3 w-3 ${favoritesOnly ? 'fill-current' : ''}`} aria-hidden="true" />
                  <span>Favoritos ({favoritesCount})</span>
                </button>
              </div>

              <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`w-full px-4 py-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    selectedCategory === 'ALL'
                      ? 'bg-[#090D16] text-white font-semibold dark:bg-white dark:text-[#090D16]'
                      : 'text-[#475569] hover:bg-[#F8F9FB] dark:text-slate-300 dark:hover:bg-[#161F33]'
                  }`}
                >
                  <span className="truncate">Todas as categorias</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-80">
                    {activeTemplates.length}
                  </span>
                </button>

                {TEMPLATE_CATEGORIES.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`w-full px-4 py-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#090D16] text-white font-semibold dark:bg-white dark:text-[#090D16]'
                          : 'text-[#475569] hover:bg-[#F8F9FB] dark:text-slate-300 dark:hover:bg-[#161F33]'
                      }`}
                    >
                      <span className="truncate">{cat}</span>
                      <span className="font-mono text-[11px] tabular-nums opacity-80">
                        {categoryCounts.get(cat) || 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right 9-Col Search + Models Catalog */}
            <div className="lg:col-span-9 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] p-3">
                <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
                  <Search
                    className="h-4 w-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por nome, objetivo ou texto do modelo..."
                    className="h-9 w-full rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] pl-9 pr-3 text-sm text-[#090D16] placeholder:text-[#94A3B8] focus:border-[#16A34A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#16A34A]/20 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-100 dark:placeholder:text-slate-500"
                  />
                </div>

                <span className="text-xs text-[#64748B] dark:text-slate-400 tabular-nums px-2">
                  {filteredLibrary.length} modelo(s) exibido(s)
                </span>
              </div>

              {filteredLibrary.length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-6 w-6 stroke-[1.75]" aria-hidden="true" />}
                  title="Nenhum modelo encontrado com os filtros atuais"
                  description="Ajuste a busca ou crie um novo modelo personalizado para sua equipe."
                  action={
                    <Button variant="primary" onClick={openNewTemplateEditor}>
                      <Plus className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                      <span>Novo Modelo</span>
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {filteredLibrary.map((tpl) => {
                    const vars =
                      tpl.variables && tpl.variables.length > 0
                        ? tpl.variables
                        : extractTemplateVariables(tpl.body);
                    const isConfirmingDelete = confirmDeleteId === tpl.id;

                    return (
                      <Card
                        key={tpl.id}
                        hover
                        padding="none"
                        className="flex flex-col justify-between overflow-hidden"
                      >
                        <div className="p-4 sm:p-5 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                                <span className="text-[#2563EB] dark:text-blue-400 font-semibold">
                                  {tpl.category}
                                </span>
                                {tpl.aiGenerated && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#7C3AED] dark:text-violet-300 font-semibold">
                                      IA Aprovada
                                    </span>
                                  </>
                                )}
                              </div>
                              <h3 className="text-sm font-bold text-[#090D16] dark:text-white truncate font-display">
                                {tpl.name}
                              </h3>
                              {tpl.commercialGoal && (
                                <p className="text-xs text-[#64748B] dark:text-slate-400">
                                  {tpl.commercialGoal}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={busyActionId === tpl.id}
                              onClick={() => handleToggleFavorite(tpl)}
                              aria-label={
                                tpl.isFavorite ? 'Remover dos favoritos' : 'Marcar como favorito'
                              }
                              className={`rounded-[8px] border p-2 transition-colors shrink-0 cursor-pointer ${
                                tpl.isFavorite
                                  ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#D97706] dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                  : 'border-[#E2E5EB] bg-[#F8F9FB] text-[#94A3B8] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#0D1321] dark:hover:text-white'
                              }`}
                            >
                              <Star
                                className={`h-4 w-4 ${tpl.isFavorite ? 'fill-current' : ''}`}
                                aria-hidden="true"
                              />
                            </button>
                          </div>

                          <p className="text-xs text-[#090D16] dark:text-slate-200 bg-[#F8F9FB] dark:bg-[#0D1321] border border-[#E2E5EB] dark:border-slate-800 rounded-[8px] p-3.5 leading-relaxed whitespace-pre-wrap">
                            {tpl.body}
                          </p>

                          {vars.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                                Variáveis:
                              </span>
                              {vars.map((v) => (
                                <span
                                  key={v}
                                  className="rounded-[6px] border border-[#E2E5EB] dark:border-slate-700 bg-[#F8F9FB] dark:bg-[#0D1321] px-2 py-0.5 font-mono text-[11px] text-[#475569] dark:text-slate-300"
                                >
                                  {`{{${v}}}`}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          {/* Unified 4-cell Hairline Metric Strip */}
                          <div className="grid grid-cols-4 divide-x divide-[#E2E5EB] dark:divide-slate-800 border-y border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] text-center">
                            <div className="px-2 py-2">
                              <p className="text-[10px] text-[#64748B] dark:text-slate-400">Enviados</p>
                              <p className="text-xs font-bold text-[#090D16] dark:text-white tabular-nums">
                                {tpl.sentCount ?? 0}
                              </p>
                            </div>
                            <div className="px-2 py-2">
                              <p className="text-[10px] text-[#64748B] dark:text-slate-400">Resposta</p>
                              <p className="text-xs font-bold text-[#16A34A] dark:text-emerald-400 tabular-nums">
                                {tpl.replyRate ?? 0}%
                              </p>
                            </div>
                            <div className="px-2 py-2">
                              <p className="text-[10px] text-[#64748B] dark:text-slate-400">Interesse</p>
                              <p className="text-xs font-bold text-[#2563EB] dark:text-blue-400 tabular-nums">
                                {tpl.interestRate ?? 0}%
                              </p>
                            </div>
                            <div className="px-2 py-2">
                              <p className="text-[10px] text-[#64748B] dark:text-slate-400">Conversão</p>
                              <p className="text-xs font-bold text-[#7C3AED] dark:text-violet-400 tabular-nums">
                                {tpl.conversionRate ?? 0}%
                              </p>
                            </div>
                          </div>

                          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="xs"
                                onClick={() => openEditTemplateEditor(tpl)}
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Editar</span>
                              </Button>

                              <Button
                                variant="secondary"
                                size="xs"
                                disabled={busyActionId === tpl.id}
                                onClick={() => handleDuplicateTemplate(tpl)}
                              >
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Duplicar</span>
                              </Button>

                              {!isConfirmingDelete ? (
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() => setConfirmDeleteId(tpl.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
                                  <span>Excluir</span>
                                </Button>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    variant="danger"
                                    size="xs"
                                    disabled={busyActionId === tpl.id}
                                    onClick={() => handleDeleteTemplate(tpl)}
                                  >
                                    Confirmar
                                  </Button>
                                  <Button
                                    variant="secondary"
                                    size="xs"
                                    onClick={() => setConfirmDeleteId(null)}
                                  >
                                    Não
                                  </Button>
                                </div>
                              )}
                            </div>

                            {onUseInCampaign && (
                              <Button
                                variant="primary"
                                size="xs"
                                onClick={() => onUseInCampaign(tpl)}
                              >
                                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Usar em Campanha</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 2: ANALYTICS DASHBOARD                                    */}
      {/* ================================================================= */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Filter className="h-[18px] w-[18px] text-[#475569] stroke-[1.75]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#090D16] dark:text-white font-display">
                  Filtros de Desempenho Real
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                    setFilterCampaignId('');
                    setFilterCategory('');
                    setFilterTemplateId('');
                    setFilterAgentId('');
                    setFilterSegment('');
                  }}
                >
                  Limpar filtros
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!analytics}
                  onClick={handleExportCsv}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Exportar CSV</span>
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Input
                id="ana-date-from"
                label="Data inicial"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
              <Input
                id="ana-date-to"
                label="Data final"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
              <Select
                id="ana-campaign"
                label="Campanha"
                value={filterCampaignId}
                onChange={(e) => setFilterCampaignId(e.target.value)}
              >
                <option value="">Todas as campanhas</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              <Select
                id="ana-category"
                label="Categoria"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
              >
                <option value="">Todas as categorias</option>
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
              <Select
                id="ana-template"
                label="Modelo específico"
                value={filterTemplateId}
                onChange={(e) => setFilterTemplateId(e.target.value)}
              >
                <option value="">Todos os modelos</option>
                {activeTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
              <Select
                id="ana-agent"
                label="Agente IA"
                value={filterAgentId}
                onChange={(e) => setFilterAgentId(e.target.value)}
              >
                <option value="">Todos os agentes</option>
                {aiAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.companyName})
                  </option>
                ))}
              </Select>
              <div className="sm:col-span-2">
                <Select
                  id="ana-segment"
                  label="Segmento do lead"
                  value={filterSegment}
                  onChange={(e) => setFilterSegment(e.target.value)}
                >
                  <option value="">Todos os segmentos</option>
                  {(analytics?.availableSegments || []).map((seg) => (
                    <option key={seg} value={seg}>
                      {seg}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </Card>

          {loadingAnalytics && !analytics ? (
            <Card className="p-10 text-center text-sm text-[#64748B] dark:text-slate-400">
              Calculando métricas reais no banco de dados...
            </Card>
          ) : analytics ? (
            <>
              {/* Unified 7-Cell Hairline Summary Ribbon */}
              <div className="rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 overflow-hidden">
                {[
                  { label: 'Enviadas', val: analytics.summary.totalSent, sub: 'Mensagens reais', tone: 'text-[#090D16] dark:text-white' },
                  { label: 'Entregues', val: analytics.summary.totalDelivered, sub: 'Confirmadas', tone: 'text-[#2563EB] dark:text-blue-400' },
                  { label: 'Respostas', val: analytics.summary.totalReplies, sub: `${analytics.summary.replyRate}% taxa`, tone: 'text-[#16A34A] dark:text-emerald-400' },
                  { label: 'Interessados', val: analytics.summary.totalInterested, sub: `${analytics.summary.interestRate}% taxa`, tone: 'text-[#D97706] dark:text-amber-400' },
                  { label: 'Propostas', val: analytics.summary.totalProposals, sub: 'Enviadas', tone: 'text-[#7C3AED] dark:text-violet-400' },
                  { label: 'Vendas Reais', val: analytics.summary.totalSales, sub: `${analytics.summary.conversionRate}% conv.`, tone: 'text-[#15803D] dark:text-emerald-300' },
                  { label: 'Erros', val: analytics.summary.totalFailed, sub: `${analytics.summary.errorRate}% taxa`, tone: 'text-[#DC2626] dark:text-red-400' },
                ].map((k) => (
                  <div key={k.label} className="p-3.5 space-y-0.5">
                    <p className="text-[11px] font-medium text-[#64748B] dark:text-slate-400">{k.label}</p>
                    <p className={`text-xl font-bold tabular-nums font-display ${k.tone}`}>{k.val}</p>
                    <p className="text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums">{k.sub}</p>
                  </div>
                ))}
              </div>

              <Alert variant="info">
                Auditoria real: respostas simples não contam como venda. Apenas sessões com venda confirmada no funil incrementam Vendas Reais e Taxa de Conversão.
              </Alert>

              {/* Comparative Recharts Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Card className="space-y-3 lg:col-span-2">
                  <h4 className="text-sm font-bold text-[#090D16] dark:text-white font-display">
                    Comparativo por Modelo (%) — Top Testados
                  </h4>
                  {modelChartData.length === 0 ? (
                    <div className="h-[220px] flex items-center justify-center text-xs text-[#64748B] dark:text-slate-400">
                      Envie campanhas utilizando modelos da biblioteca para comparar o desempenho individual de cada modelo.
                    </div>
                  ) : (
                    <div className="h-[260px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={modelChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E5EB" strokeOpacity={0.6} />
                          <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                          <YAxis stroke="#64748B" fontSize={11} unit="%" />
                          <Tooltip content={<CustomChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar dataKey="Resposta %" fill="#16A34A" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Interesse %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Conversão %" fill="#7C3AED" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>

                <Card className="space-y-3">
                  <h4 className="text-sm font-bold text-[#090D16] dark:text-white font-display">
                    Comparativo por Categoria (%)
                  </h4>
                  {categoryChartData.length === 0 ? (
                    <div className="h-[240px] flex items-center justify-center text-xs text-[#64748B] dark:text-slate-400">
                      Envie campanhas usando os modelos para comparar categorias.
                    </div>
                  ) : (
                    <div className="h-[260px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={categoryChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E5EB" strokeOpacity={0.6} />
                          <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                          <YAxis stroke="#64748B" fontSize={11} unit="%" />
                          <Tooltip content={<CustomChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar dataKey="Resposta %" fill="#16A34A" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Interesse %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Conversão %" fill="#15803D" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>

                <Card className="space-y-3">
                  <h4 className="text-sm font-bold text-[#090D16] dark:text-white font-display">
                    Comparativo por Campanha (Volume &amp; Vendas)
                  </h4>
                  {campaignChartData.length === 0 ? (
                    <div className="h-[240px] flex items-center justify-center text-xs text-[#64748B] dark:text-slate-400">
                      Nenhuma campanha com envios rastreados pelos filtros atuais.
                    </div>
                  ) : (
                    <div className="h-[260px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={campaignChartData}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E5EB" strokeOpacity={0.6} />
                          <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                          <YAxis stroke="#64748B" fontSize={11} />
                          <Tooltip content={<CustomChartTooltip />} />
                          <Legend wrapperStyle={{ fontSize: '12px' }} />
                          <Bar dataKey="Enviadas" fill="#2563EB" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Respostas" fill="#16A34A" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="Vendas" fill="#D97706" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </Card>
              </div>

              {/* Per-Template Detailed Breakdown Table */}
              <Card padding="none" className="overflow-hidden">
                <div className="px-5 py-3.5 border-b border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[#090D16] dark:text-white tabular-nums font-display">
                    Desempenho Detalhado por Modelo ({analytics.byTemplate.length})
                  </h4>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] text-[#64748B] dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Modelo</th>
                        <th className="px-4 py-3 font-semibold">Categoria</th>
                        <th className="px-3 py-3 font-semibold text-right">Envios</th>
                        <th className="px-3 py-3 font-semibold text-right">Entregues</th>
                        <th className="px-3 py-3 font-semibold text-right">Respostas</th>
                        <th className="px-3 py-3 font-semibold text-right">Interesse</th>
                        <th className="px-3 py-3 font-semibold text-right">Propostas</th>
                        <th className="px-3 py-3 font-semibold text-right">Vendas</th>
                        <th className="px-3 py-3 font-semibold text-right">Conversão</th>
                        <th className="px-4 py-3 font-semibold text-right">Erro</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
                      {analytics.byTemplate.map((row) => (
                        <tr
                          key={row.templateId}
                          className="hover:bg-[#F8F9FB] dark:hover:bg-[#161F33] transition-colors"
                        >
                          <td className="px-4 py-3 font-semibold text-[#090D16] dark:text-white">
                            {row.templateName}
                          </td>
                          <td className="px-4 py-3 text-[#64748B] dark:text-slate-400">{row.category}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-[#090D16] dark:text-slate-200">
                            {row.sent}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-[#475569] dark:text-slate-300">
                            {row.delivered}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-[#16A34A] dark:text-emerald-400 font-medium">
                            {row.replies} ({row.replyRate}%)
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-[#2563EB] dark:text-blue-400 font-medium">
                            {row.interested} ({row.interestRate}%)
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-[#475569] dark:text-slate-300">
                            {row.proposals}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums font-bold text-[#166534] dark:text-emerald-300">
                            {row.sales}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums font-bold text-[#7C3AED] dark:text-violet-300">
                            {row.conversionRate}%
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-[#DC2626] dark:text-red-400">
                            {row.errorRate}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          ) : null}
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-TAB 3: RANKING & AI OPTIMIZER                                 */}
      {/* ================================================================= */}
      {subTab === 'intelligence' && (
        <div className="space-y-6">
          {analytics?.rankings.topConverter ? (
            <Alert
              variant="success"
              icon={<Award className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />}
              title="Modelo Campeão em Conversão Real"
            >
              <div className="space-y-1">
                <p className="text-base font-bold text-[#090D16] dark:text-white">
                  {analytics.rankings.topConverter.templateName}
                </p>
                <p className="text-xs text-[#166534] dark:text-emerald-200 tabular-nums">
                  Categoria: {analytics.rankings.topConverter.category} ·{' '}
                  <strong>{analytics.rankings.topConverter.sent} envio(s)</strong> ·{' '}
                  <strong>{analytics.rankings.topConverter.replyRate}% resposta</strong> ·{' '}
                  <strong>
                    {analytics.rankings.topConverter.sales} venda(s) ({analytics.rankings.topConverter.conversionRate}%)
                  </strong>
                </p>
              </div>
            </Alert>
          ) : (
            <Alert variant="info">
              Ainda não há envios suficientes com venda confirmada para destacar um modelo campeão. Dispare campanhas usando a biblioteca para alimentar o ranking automático.
            </Alert>
          )}

          {/* Real Pattern Insights + Gemini Suggestion Generator */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <Card padding="none" className="lg:col-span-6 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] flex items-center gap-2">
                <Lightbulb className="h-[18px] w-[18px] text-[#D97706] stroke-[1.75]" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[#090D16] dark:text-white font-display">
                  Padrões Reais Identificados
                </h3>
              </div>
              <ul className="divide-y divide-[#E2E5EB] dark:divide-slate-800 text-xs text-[#475569] dark:text-slate-300">
                {(analytics?.insights || [
                  'Carregando análise real da base de mensagens...',
                ]).map((insight, idx) => (
                  <li key={idx} className="px-5 py-3 leading-relaxed">
                    {insight}
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="lg:col-span-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[8px] bg-[#EDE9FE] text-[#7C3AED] dark:bg-violet-500/20 dark:text-violet-300">
                  <Sparkles className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#090D16] dark:text-white font-display">
                    Gerar Novas Variações com IA
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    A IA lê os modelos campeões e cria 2 sugestões com status &quot;Aguardando aprovação&quot;.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <Select
                  id="ai-focus-cat"
                  label="Categoria foco"
                  value={aiFocusCategory}
                  onChange={(e) => setAiFocusCategory(e.target.value)}
                >
                  {TEMPLATE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </Select>

                <Input
                  id="ai-obj"
                  label="Objetivo da otimização"
                  type="text"
                  value={aiObjective}
                  onChange={(e) => setAiObjective(e.target.value)}
                />

                <Button
                  variant="primary"
                  disabled={generatingAi}
                  onClick={handleGenerateAiSuggestions}
                  className="w-full"
                >
                  <Sparkles className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                  <span>
                    {generatingAi
                      ? 'Analisando métricas e gerando variações...'
                      : 'Gerar 2 Variações (Aguardando Aprovação)'}
                  </span>
                </Button>
              </div>
            </Card>
          </div>

          {/* 5 Ranking Cards */}
          {analytics && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  title: 'Melhores por Resposta',
                  icon: TrendingUp,
                  iconTone: 'text-[#16A34A]',
                  rows: analytics.rankings.bestByReplies,
                  metricLabel: (r: TemplatePerformanceRow) =>
                    `${r.replyRate}% (${r.replies}/${r.sent})`,
                },
                {
                  title: 'Melhores por Interesse',
                  icon: Sparkles,
                  iconTone: 'text-[#7C3AED]',
                  rows: analytics.rankings.bestByInterest,
                  metricLabel: (r: TemplatePerformanceRow) =>
                    `${r.interestRate}% (${r.interested}/${r.sent})`,
                },
                {
                  title: 'Melhores por Vendas',
                  icon: Award,
                  iconTone: 'text-[#D97706]',
                  rows: analytics.rankings.bestBySales,
                  metricLabel: (r: TemplatePerformanceRow) =>
                    `${r.sales} venda(s) (${r.conversionRate}%)`,
                },
                {
                  title: 'Baixo Desempenho',
                  icon: TrendingDown,
                  iconTone: 'text-[#DC2626]',
                  rows: analytics.rankings.lowPerforming,
                  metricLabel: (r: TemplatePerformanceRow) =>
                    `${r.replyRate}% resp. (${r.sent} envios)`,
                },
                {
                  title: 'Modelos Sem Resultados',
                  icon: TrendingDown,
                  iconTone: 'text-[#64748B]',
                  rows: analytics.rankings.noResults,
                  metricLabel: (r: TemplatePerformanceRow) =>
                    `${r.sent} envios · 0 respostas`,
                },
              ].map((block) => {
                const Icon = block.icon;
                return (
                  <Card key={block.title} padding="none" className="overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] flex items-center gap-2">
                      <Icon className={`h-4 w-4 stroke-[1.75] ${block.iconTone}`} aria-hidden="true" />
                      <h4 className="text-xs font-bold text-[#090D16] dark:text-white">
                        {block.title}
                      </h4>
                    </div>

                    {block.rows.length === 0 ? (
                      <p className="p-4 text-xs text-[#64748B] dark:text-slate-400">
                        Nenhum modelo neste critério no período selecionado.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
                        {block.rows.slice(0, 5).map((r, i) => (
                          <div
                            key={r.templateId}
                            className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-[#F8F9FB] dark:hover:bg-[#161F33] transition-colors"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#090D16] dark:text-white truncate">
                                <span className="text-[#64748B] dark:text-slate-400 mr-1.5 tabular-nums font-mono">
                                  #{i + 1}
                                </span>
                                {r.templateName}
                              </p>
                              <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
                                {r.category}
                              </p>
                            </div>
                            <span className="text-[11px] font-semibold text-[#090D16] dark:text-slate-200 tabular-nums shrink-0 font-mono">
                              {block.metricLabel(r)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'notices' && (
        <NoticesSubTab
          notices={notices}
          leadConfigs={leadConfigs}
          onAuthorizeNotice={
            onAuthorizeNotice ||
            (async () => {
              throw new Error('Handler de autorização não configurado.');
            })
          }
          onRejectNotice={
            onRejectNotice ||
            (async () => {
              throw new Error('Handler de recusa não configurado.');
            })
          }
          onTakeoverNotice={
            onTakeoverNotice ||
            (async () => {
              throw new Error('Handler de atendimento não configurado.');
            })
          }
          onOpenLeadConfig={onOpenLeadConfig || (() => {})}
          onOpenConversation={onOpenConversation || (() => {})}
          onRefreshNotices={onRefreshNotices || onRefreshTemplates}
        />
      )}
    </div>
  );
}
