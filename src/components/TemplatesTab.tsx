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
  Lightbulb,
  Lock,
  Plus,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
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
import { ESCALA_REQUIRED_MESSAGE } from '../lib/plans';
import { extractTemplateVariables, renderProspectingMessage } from '../lib/spintax';
import { NoticesSubTab } from './NoticesSubTab';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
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
  isEscala?: boolean;
  onUpgradeToEscala?: () => void;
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
  { token: '{{saudacao}}', label: 'Saudação' },
  { token: '{{nome_contato}}', label: 'Nome do contato' },
  { token: '{{nome_empresa}}', label: 'Empresa' },
  { token: '{{segmento}}', label: 'Segmento' },
  { token: '{{cidade}}', label: 'Cidade' },
  { token: '{{servico}}', label: 'Serviço' },
  { token: '{{nome_vendedor}}', label: 'Vendedor' },
];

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
  isEscala = true,
  onUpgradeToEscala,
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

  // Editor modal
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

  // AI Optimizer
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
    if (subTab === 'analytics' || (subTab === 'intelligence' && isEscala)) {
      fetchAnalytics().catch(() => {});
    }
  }, [subTab, isEscala, fetchAnalytics]);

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
        setStatusNote(`Modelo "${formName.trim()}" atualizado.`);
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
        setStatusNote(`Modelo "${formName.trim()}" criado.`);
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
      setStatusNote(`Cópia de "${tpl.name}" criada.`);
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
      setStatusNote(`Sugestão "${tpl.name}" aprovada na biblioteca.`);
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
          `${res.createdTemplates?.length || 0} variação(ões) criada(s) para aprovação.`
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
      'Enviados',
      'Entregues',
      'Respostas',
      'Taxa de Resposta (%)',
      'Vendas',
      'Conversão (%)',
    ];
    const rows = analytics.byTemplate.map((r) => [
      r.templateName,
      r.category,
      r.status,
      r.sent,
      r.delivered,
      r.replies,
      r.replyRate,
      r.sales,
      r.conversionRate,
    ]);
    const csv = [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `outvance-modelos-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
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

  const modelChartData = useMemo(() => {
    if (!analytics) return [];
    return analytics.byTemplate
      .filter((t) => t.sent > 0)
      .sort((a, b) => b.conversionRate - a.conversionRate || b.replyRate - a.replyRate)
      .slice(0, 8)
      .map((t) => ({
        name: t.templateName.length > 18 ? `${t.templateName.slice(0, 16)}…` : t.templateName,
        'Resposta %': t.replyRate,
        'Conversão %': t.conversionRate,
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
    <div className="space-y-5">
      <PageHeader
        title="Modelos de envio e avisos"
        subtitle="Separação clara entre sua biblioteca comercial de mensagens e a central de avisos operacionais."
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setSubTab(subTab === 'analytics' ? 'library' : 'analytics')}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{subTab === 'analytics' ? 'Voltar à Biblioteca' : 'Desempenho'}</span>
            </Button>
            <Button variant="primary" size="sm" onClick={openNewTemplateEditor}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Novo modelo</span>
            </Button>
          </>
        }
      />

      {/* Primary Two Sub-tabs: 1. Biblioteca de modelos · 2. Avisos (plus secondary IA/Analytics switcher) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] dark:border-slate-800">
        <div className="flex items-center gap-1">
          {[
            {
              id: 'library' as const,
              label: 'Biblioteca de modelos',
              icon: BookOpen,
              badge: activeTemplates.length,
              escalaOnly: false,
            },
            {
              id: 'notices' as const,
              label: 'Avisos',
              icon: BellRing,
              badge: isEscala ? pendingNoticesCount : 0,
              escalaOnly: true,
              alertTone: pendingNoticesCount > 0,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            const locked = tab.escalaOnly && !isEscala;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`relative inline-flex items-center gap-2 px-3.5 py-2.5 text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer border-b-2 -mb-px ${
                  active
                    ? 'border-[#16A36A] text-[#101828] dark:text-white'
                    : 'border-transparent text-[#667085] hover:text-[#101828] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${active ? 'text-[#16A36A]' : 'text-[#667085]'}`}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {locked ? (
                  <span className="inline-flex items-center gap-1 rounded-[5px] border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-medium text-[#B45309]">
                    <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                    Escala
                  </span>
                ) : (
                  tab.badge > 0 && (
                    <Badge variant={tab.alertTone ? 'amber' : active ? 'green' : 'gray'}>
                      {tab.badge}
                    </Badge>
                  )
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 pb-1.5 sm:pb-0">
          <button
            type="button"
            onClick={() => setSubTab('analytics')}
            className={`inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === 'analytics'
                ? 'bg-[#F2F4F7] text-[#101828] dark:bg-slate-800 dark:text-white'
                : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            <span>Métricas</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('intelligence')}
            className={`inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === 'intelligence'
                ? 'bg-[#F2F4F7] text-[#101828] dark:bg-slate-800 dark:text-white'
                : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
            }`}
          >
            {!isEscala ? <Lock className="h-3 w-3 text-[#D97706]" /> : <Sparkles className="h-3.5 w-3.5 text-[#16A36A]" />}
            <span>IA Otimizadora</span>
          </button>
        </div>
      </div>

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

      {/* SUB-TAB 1: BIBLIOTECA DE MODELOS */}
      {subTab === 'library' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] dark:divide-slate-800 rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622] overflow-hidden">
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#667085]">Modelos ativos</p>
              <p className="font-display text-xl font-semibold tabular-nums text-[#101828] dark:text-white">
                {activeTemplates.length}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#667085]">Favoritos</p>
              <p className="font-display text-xl font-semibold tabular-nums text-[#D97706]">
                {favoritesCount}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#667085]">Testados em envio</p>
              <p className="font-display text-xl font-semibold tabular-nums text-[#16A36A]">
                {testedTemplatesCount}
              </p>
            </div>
            <div className="px-4 py-3">
              <p className="text-[11px] text-[#667085]">Disparos rastreados</p>
              <p className="font-display text-xl font-semibold tabular-nums text-[#101828] dark:text-white">
                {totalOutboundTagged}
              </p>
            </div>
          </div>

          {isEscala && pendingAiTemplates.length > 0 && (
            <Card className="space-y-3 border-[#DDD6FE] bg-[#F5F3FF]/40 dark:border-violet-800/60 dark:bg-violet-950/15">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#7C3AED]" />
                <h3 className="text-xs font-semibold text-[#101828] dark:text-white">
                  Sugestões geradas pela IA aguardando aprovação ({pendingAiTemplates.length})
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingAiTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-[9px] border border-[#EAECF0] bg-white p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-[#111622]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] text-[#667085]">{tpl.category}</span>
                        <p className="text-xs font-semibold text-[#101828] dark:text-white">{tpl.name}</p>
                      </div>
                      <Badge variant="amber">Pendente</Badge>
                    </div>
                    <p className="text-xs text-[#344054] dark:text-slate-200 bg-[#F9FAFB] dark:bg-[#0E131D] rounded-[7px] p-2.5 leading-relaxed">
                      {tpl.body}
                    </p>
                    <div className="flex justify-end gap-2">
                      <Button variant="secondary" size="xs" onClick={() => handleDeleteTemplate(tpl)}>
                        Descartar
                      </Button>
                      <Button variant="primary" size="xs" onClick={() => handleApproveAiSuggestion(tpl)}>
                        <CheckCircle2 className="h-3 w-3" />
                        <span>Aprovar</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Categories Rail */}
            <aside className="lg:col-span-3 rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622] overflow-hidden">
              <div className="px-4 py-3 border-b border-[#EAECF0] dark:border-slate-800 bg-[#F9FAFB] dark:bg-[#0E131D] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#101828] dark:text-white">
                  Categorias
                </span>
                <button
                  type="button"
                  onClick={() => setFavoritesOnly((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
                    favoritesOnly
                      ? 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-500/20 dark:text-amber-300'
                      : 'text-[#667085] hover:text-[#101828] dark:text-slate-400'
                  }`}
                >
                  <Star className={`h-3 w-3 ${favoritesOnly ? 'fill-current' : ''}`} />
                  <span>Favoritos ({favoritesCount})</span>
                </button>
              </div>
              <div className="divide-y divide-[#EAECF0] dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`w-full px-4 py-2.5 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    selectedCategory === 'ALL'
                      ? 'bg-[#F2F4F7] font-medium text-[#101828] dark:bg-slate-800 dark:text-white'
                      : 'text-[#475467] hover:bg-[#F9FAFB] dark:text-slate-300'
                  }`}
                >
                  <span className="truncate">Todas as categorias</span>
                  <span className="font-mono text-[11px] tabular-nums text-[#667085]">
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
                      className={`w-full px-4 py-2.5 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#F2F4F7] font-medium text-[#101828] dark:bg-slate-800 dark:text-white'
                          : 'text-[#475467] hover:bg-[#F9FAFB] dark:text-slate-300'
                      }`}
                    >
                      <span className="truncate">{cat}</span>
                      <span className="font-mono text-[11px] tabular-nums text-[#667085]">
                        {categoryCounts.get(cat) || 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Search + Templates Grid */}
            <div className="lg:col-span-9 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622] p-3">
                <div className="relative w-full sm:flex-1 sm:min-w-[220px]">
                  <Search className="h-3.5 w-3.5 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar por nome, categoria ou texto..."
                    className="h-9 w-full rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] pl-8 pr-3 text-xs text-[#101828] placeholder:text-[#98A2B3] focus:border-[#16A36A] focus:bg-white focus:outline-none focus:ring-[3px] focus:ring-[#16A36A]/15 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                </div>
                <span className="text-xs text-[#667085] tabular-nums px-2">
                  {filteredLibrary.length} modelo(s)
                </span>
              </div>

              {filteredLibrary.length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-5 w-5" />}
                  title="Nenhum modelo encontrado"
                  description="Ajuste a busca ou crie um novo modelo comercial."
                  action={
                    <Button variant="primary" size="sm" onClick={openNewTemplateEditor}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>Novo modelo</span>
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
                        <div className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-[11px] font-medium text-[#667085]">
                                {tpl.category}
                                {tpl.aiGenerated ? ' · Sugestão IA aprovada' : ''}
                              </p>
                              <h3 className="text-sm font-semibold text-[#101828] dark:text-white truncate">
                                {tpl.name}
                              </h3>
                              {tpl.commercialGoal && (
                                <p className="text-xs text-[#667085] truncate">{tpl.commercialGoal}</p>
                              )}
                            </div>

                            <button
                              type="button"
                              disabled={busyActionId === tpl.id}
                              onClick={() => handleToggleFavorite(tpl)}
                              aria-label="Favoritar modelo"
                              className={`rounded-[7px] border p-1.5 transition-colors shrink-0 cursor-pointer ${
                                tpl.isFavorite
                                  ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]'
                                  : 'border-[#EAECF0] bg-white text-[#98A2B3] hover:text-[#101828] dark:border-slate-800 dark:bg-[#111622]'
                              }`}
                            >
                              <Star className={`h-3.5 w-3.5 ${tpl.isFavorite ? 'fill-current' : ''}`} />
                            </button>
                          </div>

                          <p className="text-xs text-[#344054] dark:text-slate-200 bg-[#F9FAFB] dark:bg-[#0E131D] border border-[#EAECF0] dark:border-slate-800 rounded-[8px] p-3 leading-relaxed whitespace-pre-wrap">
                            {tpl.body}
                          </p>

                          {vars.length > 0 && (
                            <p className="font-mono text-[11px] text-[#667085] truncate">
                              Variáveis: {vars.map((v) => `{{${v}}}`).join(' · ')}
                            </p>
                          )}
                        </div>

                        <div>
                          <div className="grid grid-cols-4 divide-x divide-[#EAECF0] dark:divide-slate-800 border-y border-[#EAECF0] dark:border-slate-800 bg-[#F9FAFB] dark:bg-[#0E131D] text-center py-2">
                            <div>
                              <p className="text-[10px] text-[#667085]">Enviados</p>
                              <p className="text-xs font-semibold tabular-nums text-[#101828] dark:text-white">
                                {tpl.sentCount ?? 0}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-[#667085]">Resposta</p>
                              <p className="text-xs font-semibold tabular-nums text-[#16A36A]">
                                {tpl.replyRate ?? 0}%
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-[#667085]">Interesse</p>
                              <p className="text-xs font-semibold tabular-nums text-[#2563EB]">
                                {tpl.interestRate ?? 0}%
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] text-[#667085]">Conversão</p>
                              <p className="text-xs font-semibold tabular-nums text-[#7C3AED]">
                                {tpl.conversionRate ?? 0}%
                              </p>
                            </div>
                          </div>

                          <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                              <Button variant="ghost" size="xs" onClick={() => openEditTemplateEditor(tpl)}>
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>Editar</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="xs"
                                disabled={busyActionId === tpl.id}
                                onClick={() => handleDuplicateTemplate(tpl)}
                              >
                                <Copy className="h-3.5 w-3.5" />
                                <span>Duplicar</span>
                              </Button>
                              {!isConfirmingDelete ? (
                                <Button variant="ghost" size="xs" onClick={() => setConfirmDeleteId(tpl.id)}>
                                  <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                                </Button>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    variant="danger"
                                    size="xs"
                                    disabled={busyActionId === tpl.id}
                                    onClick={() => handleDeleteTemplate(tpl)}
                                  >
                                    Excluir
                                  </Button>
                                  <Button variant="secondary" size="xs" onClick={() => setConfirmDeleteId(null)}>
                                    Não
                                  </Button>
                                </div>
                              )}
                            </div>
                            {onUseInCampaign && (
                              <Button variant="primary" size="xs" onClick={() => onUseInCampaign(tpl)}>
                                <Send className="h-3 w-3" />
                                <span>Usar</span>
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

      {/* SUB-TAB 2: AVISOS (CENTRAL DE NOTIFICAÇÕES) */}
      {subTab === 'notices' && !isEscala && (
        <Card className="p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-[#101828] dark:text-white">
                Você precisa ter o Plano Escala para acessar os Avisos do Agente IA
              </h3>
              <p className="text-sm text-[#667085] dark:text-slate-300">{ESCALA_REQUIRED_MESSAGE}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {onUpgradeToEscala && (
              <Button variant="primary" size="sm" onClick={onUpgradeToEscala}>
                Assinar Plano Escala
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setSubTab('library')}>
              Voltar para Biblioteca
            </Button>
          </div>
        </Card>
      )}

      {subTab === 'notices' && isEscala && (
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

      {/* SUB-TAB 3: MÉTRICAS DE MODELOS */}
      {subTab === 'analytics' && (
        <div className="space-y-5">
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                Filtros de desempenho por modelo
              </h3>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="xs"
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
                  Limpar
                </Button>
                <Button variant="primary" size="xs" disabled={!analytics} onClick={handleExportCsv}>
                  <Download className="h-3.5 w-3.5" />
                  <span>Exportar CSV</span>
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Input label="Data inicial" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              <Input label="Data final" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              <Select label="Campanha" value={filterCampaignId} onChange={(e) => setFilterCampaignId(e.target.value)}>
                <option value="">Todas</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
              <Select label="Categoria" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
                <option value="">Todas</option>
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </Select>
            </div>
          </Card>

          {loadingAnalytics && !analytics ? (
            <Card className="p-8 text-center text-xs text-[#667085]">Calculando métricas...</Card>
          ) : analytics ? (
            <div className="space-y-5">
              <Card>
                <h4 className="text-sm font-semibold text-[#101828] dark:text-white mb-3">
                  Comparativo por modelo (%)
                </h4>
                {modelChartData.length === 0 ? (
                  <p className="text-xs text-[#667085] py-10 text-center">
                    Nenhum envio rastreado com estes filtros.
                  </p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={modelChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#EAECF0" />
                        <XAxis dataKey="name" stroke="#667085" fontSize={11} />
                        <YAxis stroke="#667085" fontSize={11} unit="%" />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="Resposta %" fill="#16A36A" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="Conversão %" fill="#2563EB" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>
          ) : null}
        </div>
      )}

      {/* SUB-TAB 4: IA OTIMIZADORA */}
      {subTab === 'intelligence' && !isEscala && (
        <Card className="p-6 sm:p-8 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-[#101828] dark:text-white">
                Você precisa ter o Plano Escala para acessar a IA Otimizadora
              </h3>
              <p className="text-sm text-[#667085] dark:text-slate-300">{ESCALA_REQUIRED_MESSAGE}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {onUpgradeToEscala && (
              <Button variant="primary" size="sm" onClick={onUpgradeToEscala}>
                Assinar Plano Escala
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => setSubTab('library')}>
              Voltar para Biblioteca
            </Button>
          </div>
        </Card>
      )}

      {subTab === 'intelligence' && isEscala && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <Card padding="none" className="lg:col-span-6 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAECF0] dark:border-slate-800 bg-[#F9FAFB] dark:bg-[#0E131D] flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-[#D97706]" />
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                Insights reais da operação
              </h3>
            </div>
            <ul className="divide-y divide-[#EAECF0] dark:divide-slate-800 text-xs text-[#475467] dark:text-slate-300">
              {(analytics?.insights || ['Carregando análise real...']).map((ins, i) => (
                <li key={i} className="px-5 py-3 leading-relaxed">{ins}</li>
              ))}
            </ul>
            {analytics?.rankings.topConverter && (
              <div className="border-t border-[#EAECF0] p-4 bg-[#ECFDF5]/60 text-xs flex items-center gap-2">
                <Award className="h-4 w-4 text-[#16A36A] shrink-0" />
                <span>
                  Campeão: <strong>{analytics.rankings.topConverter.templateName}</strong> (
                  {analytics.rankings.topConverter.conversionRate}% conversão)
                </span>
              </div>
            )}
          </Card>

          <Card className="lg:col-span-6 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                Gerar novas variações com IA
              </h3>
              <p className="text-xs text-[#667085] mt-0.5">
                Cria 2 variações baseadas nos modelos campeões para aprovação antes do disparo.
              </p>
            </div>
            <Select
              label="Categoria foco"
              value={aiFocusCategory}
              onChange={(e) => setAiFocusCategory(e.target.value)}
            >
              {TEMPLATE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </Select>
            <Input
              label="Objetivo"
              value={aiObjective}
              onChange={(e) => setAiObjective(e.target.value)}
            />
            <Button
              variant="primary"
              size="sm"
              disabled={generatingAi}
              onClick={handleGenerateAiSuggestions}
              className="w-full"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{generatingAi ? 'Gerando...' : 'Gerar 2 variações'}</span>
            </Button>
          </Card>
        </div>
      )}

      {/* Template Create/Edit Modal */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingTemplateId ? 'Editar modelo de envio' : 'Novo modelo de envio'}
        subtitle="Use variáveis dinâmicas para personalizar cada abordagem sem repetição."
        size="lg"
      >
        <form onSubmit={handleSaveTemplate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Nome do modelo"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="Ex: Diagnóstico Consultivo"
            />
            <Select
              label="Categoria"
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value)}
            >
              {TEMPLATE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </Select>
            <Input
              label="Objetivo comercial"
              value={formGoal}
              onChange={(e) => setFormGoal(e.target.value)}
              placeholder="Gerar primeira resposta"
            />
          </div>

          <Textarea
            label="Texto da mensagem"
            rows={5}
            required
            value={formBody}
            onChange={(e) => setFormBody(e.target.value)}
            placeholder="{{saudacao}}, {{nome_contato}}! Tudo bem?"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-[#667085] mr-1">Variáveis:</span>
            {VARIABLE_TOKENS.map((item) => (
              <button
                key={item.token}
                type="button"
                onClick={() => insertVariableIntoForm(item.token)}
                className="rounded-[6px] border border-[#EAECF0] bg-[#F9FAFB] px-2 py-1 font-mono text-[11px] text-[#344054] hover:border-[#16A36A] cursor-pointer dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-200"
              >
                + {item.token}
              </button>
            ))}
          </div>

          <div className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-3.5 space-y-2 dark:border-slate-800 dark:bg-[#0E131D]">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#667085]">Prévia em tempo real</span>
              <button
                type="button"
                onClick={() => setPreviewCompleteLead((v) => !v)}
                className="text-[#16A36A] font-medium hover:underline cursor-pointer"
              >
                {previewCompleteLead ? 'Simular dados parciais' : 'Simular dados completos'}
              </button>
            </div>
            <p className="text-xs text-[#101828] dark:text-white whitespace-pre-wrap leading-relaxed">
              {previewSampleText}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EAECF0] dark:border-slate-800">
            <label className="inline-flex items-center gap-2 text-xs text-[#475467] cursor-pointer">
              <input
                type="checkbox"
                checked={formFavorite}
                onChange={(e) => setFormFavorite(e.target.checked)}
                className="accent-[#16A36A]"
              />
              <span>Marcar como favorito</span>
            </label>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setEditorOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={savingForm}>
                {savingForm ? 'Salvando...' : editingTemplateId ? 'Salvar' : 'Criar modelo'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
