import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronUp,
  Download,
  FileCheck2,
  FlaskConical,
  Info,
  KeyRound,
  Pause,
  Play,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import {
  ENGINE_LABELS,
  STATUS_LABELS,
  toTimestampMs,
  type AIAgent,
  type AuditReportData,
  type Campaign,
  type ProtectionLevel,
  type SecurityControlsState,
  type SecurityOverviewData,
  type SecurityTestSuiteReport,
  type TimestampValue,
  type WhatsAppInstance,
  type WorkspaceTab,
} from '../types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Input,
  KpiCard,
  PageHeader,
  Select,
} from './ui';

interface SecurityCenterTabProps {
  instances: WhatsAppInstance[];
  campaigns: Campaign[];
  aiAgents: AIAgent[];
  onToggleInstancePause: (inst: WhatsAppInstance) => Promise<void>;
  onPauseCampaign: (campaignId: string) => Promise<void>;
  onResumeCampaign: (campaignId: string) => Promise<void>;
  onToggleAgentPause: (agent: AIAgent) => Promise<void>;
  onControlsUpdated?: (controls: SecurityControlsState) => void;
  onNavigate?: (tab: WorkspaceTab) => void;
}

const PROTECTION_META: Record<
  ProtectionLevel,
  {
    label: string;
    badgeVariant: 'green' | 'amber' | 'red';
    border: string;
    iconBg: string;
  }
> = {
  normal: {
    label: 'Operação Estável',
    badgeVariant: 'green',
    border: 'border-[#86EFAC] dark:border-emerald-700/60',
    iconBg: 'bg-[#DCFCE7] text-[#16A34A] dark:bg-[#16A34A]/15 dark:text-emerald-400',
  },
  attention: {
    label: 'Atenção Moderada',
    badgeVariant: 'amber',
    border: 'border-[#FCD34D] dark:border-amber-700/60',
    iconBg: 'bg-[#FEF3C7] text-[#D97706] dark:bg-amber-500/15 dark:text-amber-400',
  },
  risk: {
    label: 'Risco Elevado',
    badgeVariant: 'amber',
    border: 'border-[#FCD34D] dark:border-amber-700/60',
    iconBg: 'bg-[#FEF3C7] text-[#D97706] dark:bg-amber-500/15 dark:text-amber-400',
  },
  critical: {
    label: 'Proteção Crítica Ativa',
    badgeVariant: 'red',
    border: 'border-[#FCA5A5] dark:border-red-700/60',
    iconBg: 'bg-[#FEE2E2] text-[#DC2626] dark:bg-red-500/15 dark:text-red-400',
  },
};

function formatDateTime(val: TimestampValue): string {
  const ms = toTimestampMs(val);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SecurityCenterTab({
  instances,
  campaigns,
  aiAgents,
  onToggleInstancePause,
  onPauseCampaign,
  onResumeCampaign,
  onToggleAgentPause,
  onControlsUpdated,
  onNavigate,
}: SecurityCenterTabProps) {
  const [overview, setOverview] = useState<SecurityOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // 6 Filters
  const [periodDays, setPeriodDays] = useState(30);
  const [filterInstanceId, setFilterInstanceId] = useState('');
  const [filterCampaignId, setFilterCampaignId] = useState('');
  const [filterAgentId, setFilterAgentId] = useState('');
  const [filterErrorType, setFilterErrorType] = useState('');
  const [filterConnectionStatus, setFilterConnectionStatus] = useState('');

  // Emergency controls
  const [pauseReason, setPauseReason] = useState('');
  const [showPauseInput, setShowPauseInput] = useState(false);
  const [emergencyBusy, setEmergencyBusy] = useState(false);
  const [busyControlId, setBusyControlId] = useState<string | null>(null);

  // Tests & Audit & Backup
  const [runningTests, setRunningTests] = useState(false);
  const [testSuite, setTestSuite] = useState<SecurityTestSuiteReport | null>(null);
  const [auditReport, setAuditReport] = useState<AuditReportData | null>(null);
  const [showAuditReport, setShowAuditReport] = useState(false);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set('periodDays', String(periodDays));
      if (filterInstanceId) qs.set('instanceId', filterInstanceId);
      if (filterCampaignId) qs.set('campaignId', filterCampaignId);
      if (filterAgentId) qs.set('agentId', filterAgentId);
      if (filterErrorType) qs.set('errorType', filterErrorType);
      if (filterConnectionStatus) qs.set('connectionStatus', filterConnectionStatus);

      const res = await apiFetch<{ ok: boolean; overview: SecurityOverviewData }>(
        `/api/saas/security/overview?${qs.toString()}`
      );
      if (res.overview) {
        setOverview(res.overview);
        onControlsUpdated?.(res.overview.controls);
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao carregar Central de Segurança.',
      });
    } finally {
      setLoading(false);
    }
  }, [
    periodDays,
    filterInstanceId,
    filterCampaignId,
    filterAgentId,
    filterErrorType,
    filterConnectionStatus,
    onControlsUpdated,
  ]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function handleEmergencyPause() {
    setEmergencyBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        controls?: SecurityControlsState;
        pausedCampaigns?: number;
      }>('/api/saas/security/emergency-pause', {
        method: 'POST',
        body: JSON.stringify({
          reason:
            pauseReason.trim() ||
            'Parada de emergência acionada manualmente pelo administrador.',
        }),
      });
      if (res.controls) onControlsUpdated?.(res.controls);
      setShowPauseInput(false);
      setPauseReason('');
      setFeedback({
        ok: true,
        text: `Todos os disparos e respostas automáticas foram pausados (${res.pausedCampaigns ?? 0} campanha(s) pausada(s)).`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Falha ao acionar pausa de emergência.',
      });
    } finally {
      setEmergencyBusy(false);
    }
  }

  async function handleEmergencyResume(resolveOpenIncidents: boolean) {
    setEmergencyBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; controls: SecurityControlsState }>(
        '/api/saas/security/emergency-resume',
        {
          method: 'POST',
          body: JSON.stringify({ resolveOpenIncidents }),
        }
      );
      if (res.controls) onControlsUpdated?.(res.controls);
      setFeedback({
        ok: true,
        text: 'Operação segura retomada. Campanhas podem ser reiniciadas individualmente.',
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        ok: false,
        text:
          err instanceof Error
            ? err.message
            : 'Resolva os incidentes abertos ou marque a opção para resolver antes de retomar.',
      });
    } finally {
      setEmergencyBusy(false);
    }
  }

  async function handleResolveIncident(incidentId: string) {
    setBusyControlId(incidentId);
    setFeedback(null);
    try {
      await apiFetch(`/api/saas/security/incidents/${encodeURIComponent(incidentId)}/resolve`, {
        method: 'POST',
      });
      setFeedback({ ok: true, text: 'Incidente marcado como resolvido.' });
      await loadOverview();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao resolver incidente.',
      });
    } finally {
      setBusyControlId(null);
    }
  }

  async function handleRunTests() {
    setRunningTests(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        suite: SecurityTestSuiteReport;
        controls: SecurityControlsState;
      }>('/api/saas/security/run-tests', { method: 'POST' });
      setTestSuite(res.suite);
      if (res.controls) onControlsUpdated?.(res.controls);
      setFeedback({
        ok: res.suite.ok,
        text: res.suite.ok
          ? `Todos os ${res.suite.passedCount}/${res.suite.totalCount} testes de segurança passaram em sandbox isolado.`
          : `${res.suite.passedCount}/${res.suite.totalCount} testes passaram — revise os itens com falha.`,
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao executar testes de segurança.',
      });
    } finally {
      setRunningTests(false);
    }
  }

  async function handleToggleAuditReport() {
    if (showAuditReport) {
      setShowAuditReport(false);
      return;
    }
    setLoadingAudit(true);
    try {
      const res = await apiFetch<{ ok: boolean; report: AuditReportData }>(
        '/api/saas/security/audit-report'
      );
      setAuditReport(res.report);
      setShowAuditReport(true);
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao carregar relatório técnico.',
      });
    } finally {
      setLoadingAudit(false);
    }
  }

  async function handleExportBackup() {
    setExportingBackup(true);
    try {
      const res = await apiFetch<{ ok: boolean; backup: unknown }>('/api/saas/security/backup');
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `outvance-backup-seguro-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setFeedback({
        ok: true,
        text: 'Backup seguro JSON exportado (chaves e sessões privadas mascaradas).',
      });
      await loadOverview();
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao exportar backup.',
      });
    } finally {
      setExportingBackup(false);
    }
  }

  const controls = overview?.controls;
  const summary = overview?.summary;
  const protectionMeta = PROTECTION_META[controls?.protectionLevel || 'normal'];
  const displayInstances = overview?.instances?.length ? overview.instances : instances;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<ShieldCheck className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        title="Central de Segurança & Confiabilidade"
        subtitle="Monitoramento de sessões WhatsApp (QR Code / Gateways), proteção automática, fila segura e auditoria."
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadOverview()}
              disabled={loading}
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Atualizar</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleToggleAuditReport}
              disabled={loadingAudit}
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              <span>{showAuditReport ? 'Ocultar Auditoria' : 'Relatório Técnico'}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleExportBackup}
              disabled={exportingBackup}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{exportingBackup ? 'Exportando...' : 'Backup JSON Seguro'}</span>
            </Button>
          </>
        }
      />

      {feedback && (
        <Alert
          variant={feedback.ok ? 'success' : 'error'}
          action={
            <Button type="button" variant="ghost" size="xs" onClick={() => setFeedback(null)}>
              Fechar
            </Button>
          }
        >
          {feedback.text}
        </Alert>
      )}

      {/* Global Protection & Emergency Kill Switch */}
      <Card
        className={`space-y-4 ${
          controls?.emergencyPauseAll
            ? 'border-[#FCA5A5] dark:border-red-700/60'
            : protectionMeta.border
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${
                controls?.emergencyPauseAll
                  ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-red-500/15 dark:text-red-400'
                  : protectionMeta.iconBg
              }`}
            >
              <ShieldAlert className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                  {controls?.emergencyPauseAll
                    ? 'Parada de Emergência Ativa — Envios Pausados'
                    : protectionMeta.label}
                </h3>
                <Badge
                  variant={controls?.emergencyPauseAll ? 'red' : protectionMeta.badgeVariant}
                >
                  Índice de risco: {controls?.internalRiskEstimate ?? 0}/100
                </Badge>
              </div>
              <p className="text-xs text-[#475569] dark:text-slate-300">
                {controls?.emergencyPauseAll
                  ? controls.emergencyPauseReason ||
                    'Todos os disparos de campanhas e respostas automáticas estão bloqueados.'
                  : controls?.autoProtectionReason ||
                    'Monitoramento ativo: locks por instância, prevenção de duplicidade, timeouts e reconexão segura.'}
              </p>
              {controls?.internalRiskDisclaimer && (
                <p className="text-[11px] text-[#64748B] flex items-center gap-1.5 dark:text-slate-400">
                  <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{controls.internalRiskDisclaimer}</span>
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!controls?.emergencyPauseAll ? (
              <Button
                type="button"
                variant="danger"
                disabled={emergencyBusy}
                onClick={() => setShowPauseInput((v) => !v)}
              >
                <Pause className="h-4 w-4" aria-hidden="true" />
                <span>PAUSAR TODOS OS ENVIOS</span>
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="primary"
                  disabled={emergencyBusy}
                  onClick={() => void handleEmergencyResume(false)}
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Retomar Operação Segura</span>
                </Button>
                {(summary?.openIncidents ?? 0) > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={emergencyBusy}
                    onClick={() => void handleEmergencyResume(true)}
                  >
                    <CheckCircle2 className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                    <span>Resolver incidentes e retomar</span>
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {showPauseInput && !controls?.emergencyPauseAll && (
          <div className="rounded-[12px] border border-[#FCA5A5] bg-[#FEE2E2]/40 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center dark:border-red-700/60 dark:bg-red-950/30">
            <Input
              type="text"
              value={pauseReason}
              onChange={(e) => setPauseReason(e.target.value)}
              placeholder="Motivo da pausa de emergência (ex: manutenção no chip ou revisão de campanha)..."
              className="flex-1"
            />
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowPauseInput(false)}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={emergencyBusy}
                onClick={() => void handleEmergencyPause()}
              >
                {emergencyBusy ? 'Pausando...' : 'Confirmar pausa geral'}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          icon={<Smartphone className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
          tone="green"
          label="Conexões WhatsApp"
          value={
            <>
              {summary?.connectedCount ?? 0}
              <span className="text-base font-medium text-[#64748B] dark:text-slate-400">
                /{summary?.totalConnections ?? displayInstances.length}
              </span>
            </>
          }
          description={`${summary?.disconnectedCount ?? 0} desconectada(s) · ${summary?.pausedInstancesCount ?? 0} pausada(s)`}
        />

        <KpiCard
          icon={<Send className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
          tone="blue"
          label={`Envios hoje (${periodDays}d)`}
          value={summary?.sentToday ?? 0}
          description={`Falha: ${summary?.failureRate ?? 0}% · Opt-out: ${summary?.optOutRate ?? 0}%`}
        />

        <KpiCard
          icon={<Bot className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
          tone="purple"
          label="Campanhas & Agentes IA"
          value={summary?.activeCampaigns ?? 0}
          description={`${summary?.activeAgents ?? 0} agente(s) ativo(s) · ${summary?.aiBlockedReplies ?? 0} bloqueio(s) IA`}
        />

        <KpiCard
          icon={<Activity className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
          tone={(summary?.openIncidents ?? 0) > 0 ? 'amber' : 'gray'}
          label="Incidentes abertos"
          value={summary?.openIncidents ?? 0}
          description={`Testes: ${controls?.securityTestsPassed ? 'Aprovados' : 'Pendente execução'}`}
        />
      </div>

      {/* Filters */}
      <Card padding="sm" className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <Select
            id="sec-period"
            label="Período"
            value={periodDays}
            onChange={(e) => setPeriodDays(Number(e.target.value))}
          >
            <option value={1}>Últimas 24h</option>
            <option value={7}>Últimos 7 dias</option>
            <option value={30}>Últimos 30 dias</option>
            <option value={90}>Últimos 90 dias</option>
          </Select>

          <Select
            id="sec-inst"
            label="Conexão WhatsApp"
            value={filterInstanceId}
            onChange={(e) => setFilterInstanceId(e.target.value)}
          >
            <option value="">Todas as conexões</option>
            {displayInstances.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </Select>

          <Select
            id="sec-camp"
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
            id="sec-agent"
            label="Agente IA"
            value={filterAgentId}
            onChange={(e) => setFilterAgentId(e.target.value)}
          >
            <option value="">Todos os agentes</option>
            {aiAgents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>

          <Select
            id="sec-conn-status"
            label="Status conexão"
            value={filterConnectionStatus}
            onChange={(e) => setFilterConnectionStatus(e.target.value)}
          >
            <option value="">Todos</option>
            <option value="connected">Conectados</option>
            <option value="disconnected">Desconectados / Erro</option>
          </Select>

          <Input
            id="sec-err-type"
            label="Tipo de erro / evento"
            type="text"
            value={filterErrorType}
            onChange={(e) => setFilterErrorType(e.target.value)}
            placeholder="Ex: timeout, auth, rate..."
          />
        </div>
      </Card>

      {/* Individual Pause / Resume Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* WhatsApp Instances */}
        <Card padding="none" className="flex flex-col">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Sessões WhatsApp ({displayInstances.length})
              </h3>
              {onNavigate && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => onNavigate('connections')}
                >
                  Abrir Conexões
                </Button>
              )}
            </div>
          </CardHeader>
          <CardBody>
            {displayInstances.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Nenhuma conexão cadastrada.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {displayInstances.map((inst) => (
                  <div
                    key={inst.id}
                    className="rounded-[12px] border border-[#E5E7EB] bg-[#F8FAFC] p-3 flex items-center justify-between gap-3 dark:border-slate-800 dark:bg-[#0B1220]"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-bold text-[#0F172A] truncate dark:text-white">
                        {inst.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400">
                        <span>{ENGINE_LABELS[inst.engine]}</span>
                        <Badge
                          variant={
                            inst.pausedManually
                              ? 'gray'
                              : inst.status === 'connected'
                                ? 'green'
                                : 'red'
                          }
                        >
                          {inst.pausedManually ? 'Pausado' : STATUS_LABELS[inst.status]}
                        </Badge>
                      </div>
                      {inst.hasAccessToken && (
                        <p className="inline-flex items-center gap-1 text-[10px] font-mono text-[#64748B] dark:text-slate-400">
                          <KeyRound className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                          <span>Chave protegida ({inst.tokenMasked || 'AES-256'})</span>
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={busyControlId === inst.id}
                      onClick={async () => {
                        setBusyControlId(inst.id);
                        try {
                          await onToggleInstancePause(inst);
                          await loadOverview();
                        } finally {
                          setBusyControlId(null);
                        }
                      }}
                    >
                      {inst.pausedManually ? (
                        <>
                          <Play className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                          <span>Retomar</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3 w-3" aria-hidden="true" />
                          <span>Pausar</span>
                        </>
                      )}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {/* Campaigns Individual Control */}
        <Card padding="none" className="flex flex-col">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Campanhas ({campaigns.length})
              </h3>
              {onNavigate && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => onNavigate('campaigns')}
                >
                  Abrir Campanhas
                </Button>
              )}
            </div>
          </CardHeader>
          <CardBody>
            {campaigns.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Nenhuma campanha criada.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {campaigns.slice(0, 12).map((camp) => {
                  const isRunning = camp.status === 'em_execucao';
                  const canToggle =
                    camp.status === 'em_execucao' ||
                    camp.status === 'pausada' ||
                    camp.status === 'erro';
                  return (
                    <div
                      key={camp.id}
                      className="rounded-[12px] border border-[#E5E7EB] bg-[#F8FAFC] p-3 flex items-center justify-between gap-3 dark:border-slate-800 dark:bg-[#0B1220]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-bold text-[#0F172A] truncate dark:text-white">
                          {camp.name}
                        </p>
                        <p className="text-[11px] text-[#64748B] tabular-nums dark:text-slate-400">
                          {camp.status} · {camp.sentCount}/{camp.totalLeads} env.
                        </p>
                      </div>
                      {canToggle && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={busyControlId === camp.id}
                          onClick={async () => {
                            setBusyControlId(camp.id);
                            try {
                              if (isRunning) {
                                await onPauseCampaign(camp.id);
                              } else {
                                await onResumeCampaign(camp.id);
                              }
                              await loadOverview();
                            } finally {
                              setBusyControlId(null);
                            }
                          }}
                        >
                          {isRunning ? (
                            <>
                              <Pause className="h-3 w-3" aria-hidden="true" />
                              <span>Pausar</span>
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                              <span>Retomar</span>
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardBody>
        </Card>

        {/* AI Agents Individual Control */}
        <Card padding="none" className="flex flex-col">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Agentes IA ({aiAgents.length})
              </h3>
              {onNavigate && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => onNavigate('ai_agents')}
                >
                  Abrir Agentes
                </Button>
              )}
            </div>
          </CardHeader>
          <CardBody>
            {aiAgents.length === 0 ? (
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Nenhum agente configurado.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {aiAgents.map((agent) => (
                  <div
                    key={agent.id}
                    className="rounded-[12px] border border-[#E5E7EB] bg-[#F8FAFC] p-3 flex items-center justify-between gap-3 dark:border-slate-800 dark:bg-[#0B1220]"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-bold text-[#0F172A] truncate dark:text-white">
                        {agent.name}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400">
                        <span className="truncate">{agent.companyName}</span>
                        <Badge
                          variant={
                            agent.pausedManually
                              ? 'amber'
                              : agent.enabled
                                ? 'purple'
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
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={busyControlId === agent.id}
                      onClick={async () => {
                        setBusyControlId(agent.id);
                        try {
                          await onToggleAgentPause(agent);
                          await loadOverview();
                        } finally {
                          setBusyControlId(null);
                        }
                      }}
                    >
                      {agent.pausedManually ? (
                        <>
                          <Play className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                          <span>Retomar</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3 w-3" aria-hidden="true" />
                          <span>Pausar</span>
                        </>
                      )}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Incidents & Audit Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card padding="none">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Incidentes de Segurança &amp; Conexão ({overview?.incidents.length ?? 0})
              </h3>
              <Badge variant={(summary?.openIncidents ?? 0) > 0 ? 'amber' : 'gray'}>
                {summary?.openIncidents ?? 0} em aberto
              </Badge>
            </div>
          </CardHeader>
          <CardBody>
            {!overview?.incidents.length ? (
              <EmptyState
                icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
                title="Nenhum incidente registrado"
                description="Não há incidentes de conexão ou segurança para os filtros atuais."
              />
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {overview.incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className={`rounded-[12px] border p-3.5 space-y-2 ${
                      inc.resolved
                        ? 'border-[#E5E7EB] bg-[#F8FAFC] opacity-80 dark:border-slate-800 dark:bg-[#0B1220]'
                        : inc.severity === 'critical'
                          ? 'border-[#FCA5A5] bg-[#FEE2E2]/40 dark:border-red-700/60 dark:bg-red-950/30'
                          : 'border-[#FCD34D] bg-[#FEF3C7]/40 dark:border-amber-700/60 dark:bg-amber-950/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5 dark:text-white">
                          <AlertTriangle
                            className={`h-3.5 w-3.5 shrink-0 ${
                              inc.resolved
                                ? 'text-[#64748B]'
                                : inc.severity === 'critical'
                                  ? 'text-[#DC2626]'
                                  : 'text-[#D97706]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{inc.title}</span>
                        </p>
                        <p className="text-xs text-[#475569] leading-relaxed dark:text-slate-300">
                          {inc.description}
                        </p>
                        <p className="text-[11px] text-[#64748B] tabular-nums dark:text-slate-400">
                          <span className="font-mono">{inc.incidentType}</span> ·{' '}
                          {formatDateTime(inc.createdAt)}
                          {inc.autoPaused ? ' · Pausa automática aplicada' : ''}
                        </p>
                      </div>
                      {!inc.resolved ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          disabled={busyControlId === inc.id}
                          onClick={() => void handleResolveIncident(inc.id)}
                        >
                          Marcar resolvido
                        </Button>
                      ) : (
                        <Badge variant="green">Resolvido</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {/* Detailed Event Audit Log */}
        <Card padding="none">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Auditoria Detalhada de Eventos ({overview?.auditLogs.length ?? 0})
              </h3>
              <Badge variant="gray">Opt-outs: {overview?.optOutCount ?? 0}</Badge>
            </div>
          </CardHeader>
          <CardBody>
            {!overview?.auditLogs.length ? (
              <EmptyState
                icon={<Activity className="h-6 w-6" aria-hidden="true" />}
                title="Sem registros de auditoria"
                description="Ajuste os filtros de período ou instância para visualizar eventos."
              />
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {overview.auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-[12px] border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2.5 space-y-1 dark:border-slate-800 dark:bg-[#0B1220]"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono font-semibold text-[#0F172A] truncate dark:text-white">
                        {log.action}
                      </span>
                      <span className="text-[#64748B] tabular-nums shrink-0 dark:text-slate-400">
                        {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#475569] dark:text-slate-300">{log.details}</p>
                    <p className="font-mono text-[10px] text-[#64748B] truncate dark:text-slate-400">
                      {log.targetType}:{log.targetId || '—'} · {log.actorEmail || 'sistema'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Sandbox Security Test Runner */}
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#EDE9FE] text-[#7C3AED] dark:bg-violet-500/15 dark:text-violet-400">
              <FlaskConical className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                Suíte de Testes de Segurança (Sandbox Isolado)
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Valida criptografia de credenciais, locks de concorrência, idempotência anti-duplicação, anti-SSRF, timeouts, auto-pausa e preservação de Baileys/Gateways.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            disabled={runningTests}
            onClick={() => void handleRunTests()}
          >
            <FlaskConical className="h-4 w-4" aria-hidden="true" />
            <span>{runningTests ? 'Executando testes...' : 'Executar 14 testes agora'}</span>
          </Button>
        </div>

        {testSuite && (
          <div className="space-y-3 border-t border-[#E5E7EB] pt-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <Badge variant={testSuite.ok ? 'green' : 'red'}>
                Resultado: {testSuite.passedCount}/{testSuite.totalCount} testes aprovados
              </Badge>
              <span className="text-[#64748B] tabular-nums dark:text-slate-400">
                Executado em {new Date(testSuite.executedAt).toLocaleString('pt-BR')}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {testSuite.results.map((t) => (
                <div
                  key={t.id}
                  className={`rounded-[12px] border p-3 flex items-start justify-between gap-3 ${
                    t.passed
                      ? 'border-[#86EFAC] bg-[#DCFCE7]/30 dark:border-emerald-800/50 dark:bg-emerald-950/20'
                      : 'border-[#FCA5A5] bg-[#FEE2E2]/40 dark:border-red-800/50 dark:bg-red-950/20'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5 dark:text-white">
                      {t.passed ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 text-[#16A34A] shrink-0"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="h-3.5 w-3.5 text-[#DC2626] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate">
                        #{t.id} {t.name}
                      </span>
                    </p>
                    <p className="text-[11px] text-[#475569] dark:text-slate-300">{t.details}</p>
                  </div>
                  <span className="text-[11px] font-semibold text-[#64748B] tabular-nums shrink-0 dark:text-slate-400">
                    {t.durationMs}ms
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>

      {/* Collapsible Technical Audit Report */}
      {showAuditReport && auditReport && (
        <Card className="space-y-5">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
                Relatório Técnico de Arquitetura &amp; Salvaguardas
              </h3>
              <p className="text-xs text-[#64748B] tabular-nums dark:text-slate-400">
                Gerado em {new Date(auditReport.generatedAt).toLocaleString('pt-BR')}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setShowAuditReport(false)}
            >
              <span>Recolher</span>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                Provedores &amp; Fluxos Preservados
              </p>
              <div className="space-y-2">
                {auditReport.preservedProviders.map((p) => (
                  <div
                    key={p.item}
                    className="rounded-[12px] border border-[#E5E7EB] bg-[#F8FAFC] p-3 space-y-1 dark:border-slate-800 dark:bg-[#0B1220]"
                  >
                    <p className="text-xs font-bold text-[#0F172A] dark:text-white">{p.item}</p>
                    <p className="text-xs text-[#475569] dark:text-slate-300">{p.details}</p>
                    <p className="font-mono text-[10px] text-[#64748B] dark:text-slate-400">
                      {p.location}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                10 Salvaguardas Implementadas
              </p>
              <ul className="space-y-1.5 rounded-[12px] border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 text-xs text-[#475569] dark:border-slate-800 dark:bg-[#0B1220] dark:text-slate-300">
                {auditReport.implementedSafeguards.map((s) => (
                  <li key={s} className="flex items-start gap-2">
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-[#16A34A] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
