import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Scale,
  RefreshCw,
  Upload,
  Plus,
  Trash2,
  Pencil,
  Search,
  Send,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  FileSpreadsheet,
  Power,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { formatCnjProcess, formatCpfDisplay, formatTribunalDisplay } from '../lib/legalProcess';
import {
  toTimestampMs,
  type LegalClientRecord,
  type LegalConsultationLog,
  type LegalConsultationOutcome,
  type LegalProcessConfig,
  type WhatsAppInstance,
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
  PageHeader,
  Select,
  Textarea,
} from './ui';

interface LegalProcessTabProps {
  config: LegalProcessConfig | null;
  clients: LegalClientRecord[];
  consultations: LegalConsultationLog[];
  instances: WhatsAppInstance[];
  onConfigChange: (next: LegalProcessConfig) => void;
  onClientsChange: (next: LegalClientRecord[]) => void;
  onConsultationsChange: (next: LegalConsultationLog[]) => void;
  onOpenInbox?: (phone: string) => void;
  onRefreshWorkspace?: () => Promise<void>;
}

type LegalSubTab = 'sheet' | 'consultations' | 'simulator';

interface SimChatItem {
  id: string;
  sender: 'client' | 'bot' | 'system';
  text: string;
  outcome?: string;
  rawMovement?: string;
  note?: string;
  sessionStatus?: string;
  legalState?: string;
  timestamp: string;
}

const OUTCOME_LABELS: Record<
  LegalConsultationOutcome,
  { label: string; variant: 'green' | 'amber' | 'red' | 'blue' | 'gray' }
> = {
  awaiting_identity: { label: 'Aguardando Nome/CPF', variant: 'blue' },
  consulted_success: { label: 'Consultado no DataJud', variant: 'green' },
  cpf_not_found: { label: 'CPF / Nome não localizado', variant: 'amber' },
  datajud_not_found: { label: 'Não encontrado no DataJud', variant: 'amber' },
  datajud_error: { label: 'Erro DataJud / Tradução', variant: 'red' },
  financial_handoff: { label: 'Transbordo Financeiro', variant: 'red' },
  other_subject_handoff: { label: 'Transbordo Especialista', variant: 'amber' },
};

function formatDateTime(ts: LegalConsultationLog['createdAt'] | LegalProcessConfig['lastSyncedAt']): string {
  const ms = toTimestampMs(ts);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LegalProcessTab({
  config,
  clients,
  consultations,
  instances,
  onConfigChange,
  onClientsChange,
  onConsultationsChange,
  onOpenInbox,
  onRefreshWorkspace,
}: LegalProcessTabProps) {
  const [subTab, setSubTab] = useState<LegalSubTab>('sheet');
  const [loadingState, setLoadingState] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Config controls
  const [sheetUrl, setSheetUrl] = useState(config?.sheetUrl || '');
  const [savingConfig, setSavingConfig] = useState(false);
  const [syncingSheet, setSyncingSheet] = useState(false);

  // Manual CRUD & CSV import
  const [showCsvPanel, setShowCsvPanel] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [replaceAllCsv, setReplaceAllCsv] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);

  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [formClientName, setFormClientName] = useState('');
  const [formCpf, setFormCpf] = useState('');
  const [formProcessNumber, setFormProcessNumber] = useState('');
  const [formTribunal, setFormTribunal] = useState('TRT2');
  const [savingClient, setSavingClient] = useState(false);
  const [deletingClientId, setDeletingClientId] = useState<string | null>(null);
  const [clientSearch, setClientSearch] = useState('');

  // Consultations log filtering
  const [consultationSearch, setConsultationSearch] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<string>('all');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Simulator
  const [simPhone, setSimPhone] = useState('5511999990001');
  const [simSenderName, setSimSenderName] = useState('Cliente Teste');
  const [simMessage, setSimMessage] = useState('');
  const [simBusy, setSimBusy] = useState(false);
  const [simMessages, setSimMessages] = useState<SimChatItem[]>([]);
  const simEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSheetUrl(config?.sheetUrl || '');
  }, [config?.sheetUrl]);

  useEffect(() => {
    simEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [simMessages.length]);

  async function refreshLegalState() {
    setLoadingState(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        config: LegalProcessConfig;
        clients: LegalClientRecord[];
        consultations: LegalConsultationLog[];
      }>('/api/saas/legal-process/state');
      if (res.config) onConfigChange(res.config);
      if (res.clients) onClientsChange(res.clients);
      if (res.consultations) onConsultationsChange(res.consultations);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao atualizar estado do módulo.',
      });
    } finally {
      setLoadingState(false);
    }
  }

  async function handlePatchConfig(patch: {
    enabled?: boolean;
    instanceId?: string;
    sheetUrl?: string;
    autoSyncOnMessage?: boolean;
  }) {
    setSavingConfig(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; config: LegalProcessConfig }>(
        '/api/saas/legal-process/config',
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
        }
      );
      if (res.config) onConfigChange(res.config);
      setFeedback({ type: 'success', text: 'Configuração do fluxo jurídico atualizada.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar configuração.',
      });
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleSyncSheetNow() {
    setSyncingSheet(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        importedCount: number;
        message: string;
        config: LegalProcessConfig;
        clients: LegalClientRecord[];
      }>('/api/saas/legal-process/sync-sheet', {
        method: 'POST',
        body: JSON.stringify({ sheetUrl: sheetUrl.trim() }),
      });
      if (res.config) onConfigChange(res.config);
      if (res.clients) onClientsChange(res.clients);
      setFeedback({
        type: 'success',
        text: res.message || `Planilha sincronizada com ${res.importedCount} registro(s).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao sincronizar planilha em nuvem.',
      });
    } finally {
      setSyncingSheet(false);
    }
  }

  async function handleImportCsv(e: React.FormEvent) {
    e.preventDefault();
    if (!csvText.trim()) return;
    setImportingCsv(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        importedCount: number;
        clients: LegalClientRecord[];
      }>('/api/saas/legal-process/clients/import', {
        method: 'POST',
        body: JSON.stringify({ csvText, replaceAll: replaceAllCsv }),
      });
      if (res.clients) onClientsChange(res.clients);
      setCsvText('');
      setShowCsvPanel(false);
      setFeedback({
        type: 'success',
        text: `${res.importedCount} cliente(s) processado(s) e salvos na base.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao importar dados.',
      });
    } finally {
      setImportingCsv(false);
    }
  }

  function handleCsvFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
        setShowCsvPanel(true);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  }

  async function handleSaveManualClient(e: React.FormEvent) {
    e.preventDefault();
    setSavingClient(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; clients: LegalClientRecord[] }>(
        '/api/saas/legal-process/clients',
        {
          method: 'POST',
          body: JSON.stringify({
            id: editingClientId || undefined,
            clientName: formClientName.trim(),
            cpf: formCpf.trim(),
            processNumber: formProcessNumber.trim(),
            tribunal: formTribunal.trim(),
          }),
        }
      );
      if (res.clients) onClientsChange(res.clients);
      setEditingClientId(null);
      setFormClientName('');
      setFormCpf('');
      setFormProcessNumber('');
      setFormTribunal('TRT2');
      setFeedback({ type: 'success', text: 'Cadastro do cliente salvo com sucesso.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar cadastro.',
      });
    } finally {
      setSavingClient(false);
    }
  }

  function startEditClient(c: LegalClientRecord) {
    setEditingClientId(c.id);
    setFormClientName(c.clientName);
    setFormCpf(formatCpfDisplay(c.cpfDigits));
    setFormProcessNumber(c.processNumber);
    setFormTribunal(c.tribunal);
  }

  async function handleDeleteClient(id: string) {
    setDeletingClientId(id);
    setFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; clients: LegalClientRecord[] }>(
        `/api/saas/legal-process/clients/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      if (res.clients) onClientsChange(res.clients);
      if (editingClientId === id) {
        setEditingClientId(null);
        setFormClientName('');
        setFormCpf('');
        setFormProcessNumber('');
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao excluir registro.',
      });
    } finally {
      setDeletingClientId(null);
    }
  }

  async function handleSendSimulation(customText?: string) {
    const text = (customText !== undefined ? customText : simMessage).trim();
    if (!text) return;
    setSimBusy(true);
    setFeedback(null);

    const nowLabel = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });

    setSimMessages((prev) => [
      ...prev,
      {
        id: `cli_${Date.now()}_${Math.random()}`,
        sender: 'client',
        text,
        timestamp: nowLabel,
      },
    ]);
    if (customText === undefined) setSimMessage('');

    try {
      const res = await apiFetch<{
        ok: boolean;
        result: {
          handled: boolean;
          outcome?: string;
          replyText?: string;
          rawMovement?: string;
          note?: string;
          sessionStatus?: string;
          legalState?: string;
          error?: string;
        };
        consultations?: LegalConsultationLog[];
      }>('/api/saas/legal-process/simulate', {
        method: 'POST',
        body: JSON.stringify({
          action: 'message',
          phone: simPhone.trim() || '5511999990001',
          senderName: simSenderName.trim() || 'Cliente Teste',
          message: text,
        }),
      });

      if (res.consultations) onConsultationsChange(res.consultations);
      onRefreshWorkspace?.().catch(() => {});

      const r = res.result;
      setSimMessages((prev) => [
        ...prev,
        {
          id: `bot_${Date.now()}_${Math.random()}`,
          sender: r.replyText ? 'bot' : 'system',
          text:
            r.replyText ||
            r.note ||
            'Robô em silêncio — conversa sob atendimento humano / autorização.',
          outcome: r.outcome,
          rawMovement: r.rawMovement,
          note: r.note,
          sessionStatus: r.sessionStatus,
          legalState: r.legalState,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } catch (err) {
      setSimMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          sender: 'system',
          text: err instanceof Error ? err.message : 'Erro ao executar simulação.',
          timestamp: nowLabel,
        },
      ]);
    } finally {
      setSimBusy(false);
    }
  }

  async function handleCloseSimSession() {
    setSimBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>(
        '/api/saas/legal-process/simulate',
        {
          method: 'POST',
          body: JSON.stringify({
            action: 'close_session',
            phone: simPhone.trim() || '5511999990001',
          }),
        }
      );
      onRefreshWorkspace?.().catch(() => {});
      setSimMessages((prev) => [
        ...prev,
        {
          id: `sys_${Date.now()}`,
          sender: 'system',
          text: res.message,
          timestamp: new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao encerrar sessão de teste.',
      });
    } finally {
      setSimBusy(false);
    }
  }

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    if (!q) return clients;
    return clients.filter((c) => {
      const nameMatch = c.clientName.toLowerCase().includes(q);
      const cpfMatch = digits ? c.cpfDigits.includes(digits) : false;
      const procMatch = c.processNumber.toLowerCase().includes(q) || (digits && c.processNumber.replace(/\D/g, '').includes(digits));
      const tribMatch = c.tribunal.toLowerCase().includes(q);
      return nameMatch || cpfMatch || Boolean(procMatch) || tribMatch;
    });
  }, [clients, clientSearch]);

  const filteredConsultations = useMemo(() => {
    const q = consultationSearch.trim().toLowerCase();
    return consultations.filter((log) => {
      if (outcomeFilter !== 'all' && log.outcome !== outcomeFilter) return false;
      if (!q) return true;
      return (
        log.senderName.toLowerCase().includes(q) ||
        log.clientNameMatched.toLowerCase().includes(q) ||
        log.phone.includes(q) ||
        log.cpfQueried.includes(q.replace(/\D/g, '') || '__') ||
        log.processNumber.toLowerCase().includes(q) ||
        log.tribunal.toLowerCase().includes(q) ||
        log.translatedReply.toLowerCase().includes(q)
      );
    });
  }, [consultations, consultationSearch, outcomeFilter]);

  const firstSampleClient = clients[0];

  return (
    <div className="space-y-5">
      <PageHeader
        icon={<Scale className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        title="Processos & DataJud"
        subtitle="Concierge jurídico automático: coleta Nome + CPF, consulta a planilha em nuvem (Colunas A–D), busca na API pública do CNJ (DataJud) e traduz o andamento para linguagem humana."
        status={
          <Badge variant={config?.enabled ? 'green' : 'gray'}>
            {config?.enabled ? 'Atendimento ativo' : 'Desativado'}
          </Badge>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              disabled={loadingState}
              onClick={refreshLegalState}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 stroke-[1.75] ${loadingState ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Atualizar</span>
            </Button>
            <Button
              variant={config?.enabled ? 'secondary' : 'primary'}
              size="sm"
              disabled={savingConfig}
              onClick={() => handlePatchConfig({ enabled: !config?.enabled })}
            >
              <Power className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
              <span>{config?.enabled ? 'Pausar fluxo' : 'Ativar fluxo'}</span>
            </Button>
          </>
        }
      />

      {!config?.datajudConfigured ? (
        <Alert
          variant="warning"
          title="Chave pública do CNJ DataJud não configurada no servidor"
        >
          Para consultas reais na API pública do DataJud (TRT2, TRT15, TST e demais tribunais), adicione a variável de ambiente{' '}
          <code className="rounded bg-[#FEF3C7] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#92400E] dark:bg-amber-900/50 dark:text-amber-200">
            DATAJUD_API_KEY
          </code>{' '}
          em Configurações &gt; Secrets no ambiente do servidor.
        </Alert>
      ) : (
        <Alert variant="success" title="Integração DataJud (CNJ) pronta no servidor">
          A autenticação com o servidor público do CNJ está ativa via ambiente seguro, e a tradução de juridiquês para linguagem humana está conectada.
        </Alert>
      )}

      {feedback && (
        <Alert
          variant={feedback.type === 'success' ? 'success' : 'error'}
          title={feedback.type === 'success' ? 'Operação concluída' : 'Atenção'}
        >
          {feedback.text}
        </Alert>
      )}

      {/* Top Runtime Configuration */}
      <Card padding="md">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-5">
            <Select
              label="Instância WhatsApp para atendimento jurídico"
              value={config?.instanceId || 'all'}
              disabled={savingConfig}
              onChange={(e) => handlePatchConfig({ instanceId: e.target.value })}
            >
              <option value="all">Todas as instâncias conectadas</option>
              {instances.map((inst) => (
                <option key={inst.id} value={inst.id}>
                  {inst.name} ({inst.status === 'connected' ? 'Online' : 'Offline'})
                </option>
              ))}
            </Select>
          </div>

          <div className="md:col-span-4">
            <label className="flex h-9 cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3 text-xs font-medium text-[#344054] dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200">
              <input
                type="checkbox"
                checked={Boolean(config?.autoSyncOnMessage ?? true)}
                disabled={savingConfig}
                onChange={(e) =>
                  handlePatchConfig({ autoSyncOnMessage: e.target.checked })
                }
                className="h-4 w-4 rounded border-[#D0D5DD] text-[#16A36A] focus:ring-[#16A36A]"
              />
              <span>Atualizar planilha em nuvem antes de cada busca</span>
            </label>
          </div>

          <div className="md:col-span-3 flex flex-col items-start md:items-end justify-center text-xs text-[#667085] dark:text-slate-400">
            <span className="font-medium text-[#101828] dark:text-white tabular-nums">
              {clients.length} cliente(s) na base
            </span>
            <span className="text-[11px] tabular-nums">
              Última sincronização: {formatDateTime(config?.lastSyncedAt)}
            </span>
          </div>
        </div>
      </Card>

      {/* Sub-tab Navigation */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EAECF0] pb-2.5 dark:border-slate-800">
        {(
          [
            { id: 'sheet', label: `Planilha de Clientes (${clients.length})` },
            { id: 'consultations', label: `Consultas & Transbordos (${consultations.length})` },
            { id: 'simulator', label: 'Simulador do Fluxo' },
          ] as Array<{ id: LegalSubTab; label: string }>
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`cursor-pointer rounded-[8px] px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#101828] text-white dark:bg-white dark:text-[#101828]'
                  : 'bg-white border border-[#EAECF0] text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828] dark:border-slate-800 dark:bg-[#111622] dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: PLANILHA DE CLIENTES (A-D) */}
      {subTab === 'sheet' && (
        <div className="space-y-5">
          {/* Cloud Sync Card */}
          <Card padding="none">
            <CardHeader
              title="Planilha em Nuvem (Google Sheets ou Microsoft OneDrive)"
              subtitle="Padronização obrigatória: Coluna A (Nome do Cliente) · Coluna B (CPF) · Coluna C (Número do Processo CNJ) · Coluna D (Tribunal, ex: TRT2, TRT15, TST)."
              action={
                <div className="flex items-center gap-2">
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[8px] border border-[#EAECF0] bg-white px-3 text-xs font-medium text-[#101828] hover:bg-[#F9FAFB] dark:border-slate-800 dark:bg-[#111622] dark:text-slate-100">
                    <Upload className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                    <span>Carregar CSV</span>
                    <input
                      type="file"
                      accept=".csv,.tsv,.txt"
                      onChange={handleCsvFileUpload}
                      className="hidden"
                    />
                  </label>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowCsvPanel((v) => !v)}
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                    <span>{showCsvPanel ? 'Fechar importação' : 'Colar CSV / Planilha'}</span>
                  </Button>
                </div>
              }
            />
            <CardBody className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Input
                    label="URL pública ou compartilhada da planilha (Google Sheets / OneDrive)"
                    placeholder="https://docs.google.com/spreadsheets/d/.../edit?usp=sharing"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    hint={config?.lastSyncStatus || 'Aceita link padrão do Google Sheets (compartilhado para leitura) ou link de download do OneDrive/SharePoint.'}
                  />
                </div>
                <Button
                  variant="primary"
                  size="md"
                  disabled={syncingSheet || !sheetUrl.trim()}
                  onClick={handleSyncSheetNow}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 stroke-[1.75] ${syncingSheet ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{syncingSheet ? 'Sincronizando...' : 'Salvar e sincronizar'}</span>
                </Button>
              </div>

              {showCsvPanel && (
                <form
                  onSubmit={handleImportCsv}
                  className="space-y-3 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] p-4 dark:border-slate-800 dark:bg-[#0B0F17]"
                >
                  <Textarea
                    label="Cole aqui as linhas da planilha (CSV, ponto-e-vírgula ou separado por Tab do Excel)"
                    rows={5}
                    placeholder={'Nome do Cliente,CPF,Número do Processo,Tribunal\nMaria da Silva,12345678901,1000123-45.2024.5.02.0001,TRT2'}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-xs text-[#475467] dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={replaceAllCsv}
                        onChange={(e) => setReplaceAllCsv(e.target.checked)}
                        className="h-4 w-4 rounded border-[#D0D5DD] text-[#16A36A] focus:ring-[#16A36A]"
                      />
                      <span>Substituir toda a lista anterior pelos dados importados</span>
                    </label>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={importingCsv || !csvText.trim()}
                    >
                      {importingCsv ? 'Importando...' : 'Importar para a base'}
                    </Button>
                  </div>
                </form>
              )}
            </CardBody>
          </Card>

          {/* Manual Client Form */}
          <Card padding="none">
            <CardHeader
              title={editingClientId ? 'Editar registro na planilha' : 'Adicionar cliente manualmente'}
              subtitle="Preencha exatamente as 4 colunas usadas pelo fluxo de busca e validação."
              action={
                editingClientId ? (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => {
                      setEditingClientId(null);
                      setFormClientName('');
                      setFormCpf('');
                      setFormProcessNumber('');
                      setFormTribunal('TRT2');
                    }}
                  >
                    Cancelar edição
                  </Button>
                ) : undefined
              }
            />
            <CardBody>
              <form
                onSubmit={handleSaveManualClient}
                className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 items-end"
              >
                <div className="lg:col-span-4">
                  <Input
                    label="Coluna A — Nome completo do cliente"
                    placeholder="Ex: João Carlos Pereira"
                    required
                    value={formClientName}
                    onChange={(e) => setFormClientName(e.target.value)}
                  />
                </div>
                <div className="lg:col-span-2">
                  <Input
                    label="Coluna B — CPF"
                    placeholder="000.000.000-00"
                    required
                    value={formCpf}
                    onChange={(e) => setFormCpf(e.target.value)}
                  />
                </div>
                <div className="lg:col-span-3">
                  <Input
                    label="Coluna C — Processo (CNJ)"
                    placeholder="0000000-00.2024.5.02.0001"
                    required
                    value={formProcessNumber}
                    onChange={(e) => setFormProcessNumber(e.target.value)}
                  />
                </div>
                <div className="lg:col-span-2">
                  <Input
                    label="Coluna D — Tribunal"
                    placeholder="TRT2, TRT15, TST..."
                    required
                    value={formTribunal}
                    onChange={(e) => setFormTribunal(e.target.value)}
                  />
                </div>
                <div className="lg:col-span-1">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="w-full"
                    disabled={savingClient}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{savingClient ? '...' : editingClientId ? 'Salvar' : 'Incluir'}</span>
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          {/* Clients Table */}
          <Card padding="none">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] px-5 py-3.5 dark:border-slate-800">
              <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[#667085] dark:text-slate-400">
                Clientes cadastrados ({filteredClients.length})
              </p>
              <div className="relative w-full sm:w-72">
                <Search
                  className="h-3.5 w-3.5 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  placeholder="Filtrar por nome, CPF, processo ou tribunal..."
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  className="h-8 w-full rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] pl-8 pr-3 text-xs text-[#101828] placeholder:text-[#98A2B3] focus:border-[#16A36A] focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </div>
            </div>

            {filteredClients.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<FileSpreadsheet className="h-5 w-5" aria-hidden="true" />}
                  title="Nenhum cliente na planilha local"
                  description="Sincronize sua planilha Google Sheets / OneDrive acima, importe um CSV ou cadastre um cliente manualmente para começar."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#667085] dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">Col A · Nome do Cliente</th>
                      <th className="px-4 py-2.5">Col B · CPF</th>
                      <th className="px-4 py-2.5">Col C · Processo CNJ</th>
                      <th className="px-4 py-2.5">Col D · Tribunal</th>
                      <th className="px-4 py-2.5">Origem</th>
                      <th className="px-4 py-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0] dark:divide-slate-800">
                    {filteredClients.map((client) => (
                      <tr
                        key={client.id}
                        className="hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3 font-medium text-[#101828] dark:text-white">
                          {client.clientName}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-[#344054] dark:text-slate-300">
                          {formatCpfDisplay(client.cpfDigits)}
                        </td>
                        <td className="px-4 py-3 font-mono tabular-nums text-[#344054] dark:text-slate-300">
                          {formatCnjProcess(client.processNumber)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="blue">{formatTribunalDisplay(client.tribunal)}</Badge>
                        </td>
                        <td className="px-4 py-3 text-[#667085] dark:text-slate-400">
                          {client.source === 'google_sheets'
                            ? 'Google Sheets'
                            : client.source === 'onedrive'
                              ? 'OneDrive'
                              : client.source === 'csv_import'
                                ? 'Importação CSV'
                                : 'Manual'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => startEditClient(client)}
                              title="Editar"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              disabled={deletingClientId === client.id}
                              onClick={() => handleDeleteClient(client.id)}
                              title="Remover"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* SUBTAB 2: CONSULTAS & TRANSBORDOS */}
      {subTab === 'consultations' && (
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] px-5 py-3.5 dark:border-slate-800">
            <div className="relative w-full sm:w-72">
              <Search
                className="h-3.5 w-3.5 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Buscar por nome, telefone, CPF ou processo..."
                value={consultationSearch}
                onChange={(e) => setConsultationSearch(e.target.value)}
                className="h-8 w-full rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] pl-8 pr-3 text-xs text-[#101828] placeholder:text-[#98A2B3] focus:border-[#16A36A] focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100"
              />
            </div>

            <div className="w-full sm:w-56">
              <Select
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value)}
                className="h-8 text-xs"
              >
                <option value="all">Todos os desfechos</option>
                <option value="consulted_success">Consultados no DataJud</option>
                <option value="cpf_not_found">CPF / Nome não localizado</option>
                <option value="financial_handoff">Transbordo Financeiro</option>
                <option value="other_subject_handoff">Transbordo Especialista</option>
                <option value="datajud_not_found">Não encontrado no DataJud</option>
                <option value="datajud_error">Erro DataJud / Tradução</option>
              </Select>
            </div>
          </div>

          {filteredConsultations.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Scale className="h-5 w-5" aria-hidden="true" />}
                title="Nenhuma consulta registrada ainda"
                description="Quando um cliente consultar o processo pelo WhatsApp ou pelo Simulador ao lado, o histórico completo com o texto bruto do DataJud e a tradução humanizada aparecerá aqui."
              />
            </div>
          ) : (
            <div className="divide-y divide-[#EAECF0] dark:divide-slate-800">
              {filteredConsultations.map((log) => {
                const outcomeMeta =
                  OUTCOME_LABELS[log.outcome as LegalConsultationOutcome] || {
                    label: log.outcome,
                    variant: 'gray' as const,
                  };
                const expanded = expandedLogId === log.id;
                return (
                  <div key={log.id} className="px-5 py-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#101828] dark:text-white">
                            {log.clientNameMatched || log.senderName || log.phone}
                          </span>
                          <Badge variant={outcomeMeta.variant}>{outcomeMeta.label}</Badge>
                          {log.tribunal && <Badge variant="blue">{log.tribunal}</Badge>}
                        </div>
                        <p className="font-mono text-[11px] text-[#667085] dark:text-slate-400 tabular-nums">
                          {formatDateTime(log.createdAt)} · Tel: {log.phone}
                          {log.cpfQueried ? ` · CPF: ${formatCpfDisplay(log.cpfQueried)}` : ''}
                          {log.processNumber ? ` · Proc: ${log.processNumber}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {onOpenInbox && log.phone && (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => onOpenInbox(log.phone)}
                          >
                            <span>Abrir no Inbox</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setExpandedLogId(expanded ? null : log.id)}
                        >
                          <span>{expanded ? 'Ocultar detalhes' : 'Ver tradução & DataJud'}</span>
                          {expanded ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                    </div>

                    {expanded && (
                      <div className="grid grid-cols-1 gap-3 pt-1 lg:grid-cols-2">
                        <div className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-3 text-xs dark:border-slate-800 dark:bg-[#0B0F17]">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.05em] text-[#667085] dark:text-slate-400">
                            Dado bruto recebido (DataJud / Gatilho)
                          </p>
                          <p className="whitespace-pre-wrap text-[#344054] dark:text-slate-300">
                            {log.rawMovement || 'Nenhum dado técnico registrado.'}
                          </p>
                        </div>
                        <div className="rounded-[8px] border border-[#A7F3D0] bg-[#ECFDF5]/70 p-3 text-xs dark:border-emerald-800/50 dark:bg-emerald-950/20">
                          <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.05em] text-[#15803D] dark:text-emerald-300">
                            Resposta humanizada enviada ao cliente
                          </p>
                          <p className="whitespace-pre-wrap text-[#101828] dark:text-slate-100">
                            {log.translatedReply || '—'}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* SUBTAB 3: SIMULADOR DO FLUXO */}
      {subTab === 'simulator' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-4">
            <Card padding="md" className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                  Parâmetros da simulação
                </h3>
                <p className="mt-1 text-xs text-[#667085] dark:text-slate-400">
                  Valide todas as etapas sem disparar WhatsApp real: abertura, dupla checagem Nome + CPF, consulta DataJud, transbordo financeiro, silêncio e reativação pós-encerramento.
                </p>
              </div>

              <Input
                label="Telefone simulado"
                value={simPhone}
                onChange={(e) => setSimPhone(e.target.value)}
              />
              <Input
                label="Nome de perfil no WhatsApp"
                value={simSenderName}
                onChange={(e) => setSimSenderName(e.target.value)}
              />

              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#667085] dark:text-slate-400">
                  Atalhos de teste rápido
                </p>
                <div className="flex flex-col gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    className="justify-start text-left"
                    disabled={simBusy}
                    onClick={() => handleSendSimulation('Quero saber o andamento do meu processo.')}
                  >
                    1. Pedir andamento do processo
                  </Button>
                  {firstSampleClient && (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="justify-start text-left"
                      disabled={simBusy}
                      onClick={() =>
                        handleSendSimulation(
                          `Meu nome é ${firstSampleClient.clientName} e meu CPF é ${formatCpfDisplay(
                            firstSampleClient.cpfDigits
                          )}`
                        )
                      }
                    >
                      2. Enviar Nome + CPF ({firstSampleClient.clientName.split(' ')[0]})
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    className="justify-start text-left"
                    disabled={simBusy}
                    onClick={() => handleSendSimulation('Quando vai cair o Pix do meu acordo?')}
                  >
                    3. Pergunta financeira (bloqueio imediato)
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="justify-start text-left"
                    disabled={simBusy}
                    onClick={() =>
                      handleSendSimulation('Quero agendar uma reunião sobre um problema novo.')
                    }
                  >
                    4. Novo assunto / especialista
                  </Button>
                </div>
              </div>

              <div className="border-t border-[#EAECF0] pt-3 space-y-2 dark:border-slate-800">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={simBusy}
                  onClick={handleCloseSimSession}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" aria-hidden="true" />
                  <span>Encerrar atendimento (testar reativação)</span>
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  className="w-full"
                  onClick={() => setSimMessages([])}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Limpar janela do chat</span>
                </Button>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-8">
            <Card padding="none" className="flex h-[560px] flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#EAECF0] bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#111622]">
                <div>
                  <p className="text-xs font-semibold text-[#101828] dark:text-white">
                    Simulador WhatsApp — Concierge Jurídico
                  </p>
                  <p className="font-mono text-[11px] text-[#667085] dark:text-slate-400">
                    {simPhone} · {simSenderName}
                  </p>
                </div>
                {onOpenInbox && (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => onOpenInbox(simPhone)}
                  >
                    <span>Ver no Inbox</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-4 space-y-3 dark:bg-[#0B0F17]">
                {simMessages.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-center text-xs text-[#667085] dark:text-slate-400">
                    Envie uma mensagem ou clique em um atalho à esquerda para simular o roteiro completo.
                  </div>
                ) : (
                  simMessages.map((m) => {
                    if (m.sender === 'system') {
                      return (
                        <div key={m.id} className="flex justify-center">
                          <div className="max-w-lg rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-center text-[11px] text-[#92400E] dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                            <div className="flex items-center justify-center gap-1.5 font-medium">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>{m.text}</span>
                            </div>
                          </div>
                        </div>
                      );
                    }
                    const isClient = m.sender === 'client';
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isClient ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-[10px] border px-3.5 py-2.5 text-[13px] space-y-1.5 ${
                            isClient
                              ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#101828] dark:border-emerald-800/60 dark:bg-[#16A36A]/20 dark:text-white'
                              : 'border-[#EAECF0] bg-white text-[#101828] dark:border-slate-800 dark:bg-[#111622] dark:text-slate-100'
                          }`}
                        >
                          <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                          {(m.outcome || m.note) && (
                            <div className="border-t border-[#EAECF0]/80 pt-1.5 text-[10px] text-[#667085] dark:border-slate-800 dark:text-slate-400">
                              {m.outcome && <span className="font-mono">Resultado: {m.outcome}</span>}
                              {m.note && <span className="block">{m.note}</span>}
                            </div>
                          )}
                          <p className="text-right font-mono text-[10px] text-[#667085] dark:text-slate-400">
                            {m.timestamp}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={simEndRef} />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendSimulation();
                }}
                className="flex items-center gap-2 border-t border-[#EAECF0] bg-white p-3 dark:border-slate-800 dark:bg-[#111622]"
              >
                <input
                  type="text"
                  placeholder="Simular mensagem do cliente..."
                  value={simMessage}
                  onChange={(e) => setSimMessage(e.target.value)}
                  className="h-9 flex-1 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3 text-[13px] text-[#101828] placeholder:text-[#98A2B3] focus:border-[#16A36A] focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={simBusy || !simMessage.trim()}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{simBusy ? 'Processando...' : 'Enviar'}</span>
                </Button>
              </form>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
