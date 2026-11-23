import { useEffect, useState } from 'react';
import {
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
  Check,
  Send,
  Smartphone,
  Unplug,
  Radio,
} from 'lucide-react';
import type { EngineType, WhatsAppInstance } from '../types';
import { ENGINE_LABELS, STATUS_LABELS } from '../types';
import { formatPhoneDisplay } from '../lib/spintax';
import { copyTextToClipboard } from '../lib/clipboard';
import { Alert, Badge, Button, Card, EmptyState, Input, PageHeader, Select } from './ui';

export interface LiveSessionVisual {
  status: WhatsAppInstance['status'];
  qrDataUrl: string | null;
  pairingCode: string | null;
  phoneNumber: string;
  pushName: string;
  lastError: string;
}

interface ConnectionsTabProps {
  instances: WhatsAppInstance[];
  liveSessions: Record<string, LiveSessionVisual>;
  onCreateInstance: (data: {
    name: string;
    engine: EngineType;
    gatewayUrl: string;
    gatewayApiKey: string;
    gatewayInstanceName: string;
    dailyLimit: number;
  }) => Promise<string>;
  onDeleteInstance: (instance: WhatsAppInstance) => Promise<void>;
  onConnectInstance: (instance: WhatsAppInstance, pairingPhone?: string) => Promise<void>;
  onRefreshStatus: (instance: WhatsAppInstance) => Promise<void>;
  onDisconnectInstance: (instance: WhatsAppInstance) => Promise<void>;
  onSendTestMessage: (
    instance: WhatsAppInstance,
    phone: string,
    text: string
  ) => Promise<{ ok: boolean; error?: string; messageId?: string }>;
}

export function ConnectionsTab({
  instances,
  liveSessions,
  onCreateInstance,
  onDeleteInstance,
  onConnectInstance,
  onRefreshStatus,
  onDisconnectInstance,
  onSendTestMessage,
}: ConnectionsTabProps) {
  const [selectedId, setSelectedId] = useState<string>(instances[0]?.id || '');
  const [showCreateForm, setShowCreateForm] = useState(instances.length === 0);

  // Create form state
  const [name, setName] = useState('');
  const [engine, setEngine] = useState<EngineType>('baileys_native');
  const [gatewayUrl, setGatewayUrl] = useState('');
  const [gatewayApiKey, setGatewayApiKey] = useState('');
  const [gatewayInstanceName, setGatewayInstanceName] = useState('');
  const [dailyLimit, setDailyLimit] = useState(120);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Pairing mode state
  const [authMethod, setAuthMethod] = useState<'qr' | 'pairing'>('qr');
  const [pairingPhone, setPairingPhone] = useState('');
  const [connectingAction, setConnectingAction] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [showWebhookBox, setShowWebhookBox] = useState(false);

  // Quick 1-to-1 test send state
  const [testPhone, setTestPhone] = useState('');
  const [testText, setTestText] = useState('Olá! Teste de envio pela Outvance.');
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!selectedId && instances.length > 0) {
      setSelectedId(instances[0].id);
    } else if (selectedId && !instances.some((i) => i.id === selectedId)) {
      setSelectedId(instances[0]?.id || '');
    }
  }, [instances, selectedId]);

  const selected = instances.find((i) => i.id === selectedId) || null;
  const live = selected ? liveSessions[selected.id] : undefined;
  const effectiveStatus = live?.status || selected?.status || 'disconnected';
  const effectivePhone = live?.phoneNumber || selected?.phoneNumber || '';
  const effectivePushName = live?.pushName || selected?.pushName || '';
  const effectiveError = live?.lastError || selected?.lastError || '';

  const connectedCount = instances.filter(
    (inst) => (liveSessions[inst.id]?.status || inst.status) === 'connected'
  ).length;

  const webhookUrl =
    typeof window !== 'undefined' && selected
      ? `${window.location.origin}/api/webhook/whatsapp/${selected.id}`
      : '';

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    if (name.trim().length < 2) {
      setCreateError('Informe um nome com pelo menos 2 caracteres.');
      return;
    }
    if (engine !== 'baileys_native' && (!gatewayUrl.trim() || !gatewayInstanceName.trim())) {
      setCreateError('Para gateway externo, informe a URL da API e o nome da instância.');
      return;
    }
    setCreating(true);
    try {
      const newId = await onCreateInstance({
        name: name.trim(),
        engine,
        gatewayUrl: gatewayUrl.trim(),
        gatewayApiKey: gatewayApiKey.trim(),
        gatewayInstanceName: gatewayInstanceName.trim(),
        dailyLimit: Number(dailyLimit) || 120,
      });
      setSelectedId(newId);
      setShowCreateForm(false);
      setName('');
      setGatewayUrl('');
      setGatewayApiKey('');
      setGatewayInstanceName('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Falha ao criar instância.');
    } finally {
      setCreating(false);
    }
  }

  async function handleTriggerConnect() {
    if (!selected) return;
    if (authMethod === 'pairing' && pairingPhone.replace(/\D/g, '').length < 10) {
      return;
    }
    setConnectingAction(true);
    try {
      await onConnectInstance(selected, authMethod === 'pairing' ? pairingPhone : undefined);
    } finally {
      setConnectingAction(false);
    }
  }

  async function handleCopyWebhook() {
    if (!webhookUrl) return;
    const ok = await copyTextToClipboard(webhookUrl);
    if (ok) {
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    }
  }

  async function handleTestSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setTestResult(null);
    setSendingTest(true);
    try {
      const res = await onSendTestMessage(selected, testPhone, testText);
      if (res.ok) {
        setTestResult({
          ok: true,
          message: `Mensagem entregue na fila do WhatsApp (ID: ${res.messageId || 'enviado'}).`,
        });
      } else {
        setTestResult({
          ok: false,
          message: res.error || 'Falha ao enviar mensagem.',
        });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Erro inesperado ao enviar.',
      });
    } finally {
      setSendingTest(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<QrCode className="h-[18px] w-[18px] stroke-[1.75]" />}
        iconTone="green"
        title="1. Conectar WhatsApp"
        subtitle="Gerencie chips conectados, gere QR Code ou código de 8 dígitos e valide o envio real."
        actions={
          <div className="flex items-center gap-2.5">
            <Badge variant={connectedCount > 0 ? 'green' : 'amber'}>
              <Radio className="h-3 w-3" aria-hidden="true" />
              <span className="tabular-nums">
                {connectedCount}/{instances.length} online
              </span>
            </Badge>
            <Button
              variant={showCreateForm ? 'secondary' : 'primary'}
              onClick={() => setShowCreateForm((v) => !v)}
            >
              <Plus className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>{showCreateForm ? 'Fechar formulário' : 'Adicionar WhatsApp'}</span>
            </Button>
          </div>
        }
      />

      {showCreateForm && (
        <Card padding="none" className="overflow-hidden">
          <form onSubmit={handleCreateSubmit}>
            <div className="flex items-center justify-between border-b border-[#E2E5EB] bg-[#F8F9FB] px-5 py-3.5 dark:border-slate-800 dark:bg-[#0D1321]">
              <div>
                <h3 className="text-sm font-bold text-[#090D16] dark:text-white">
                  Cadastrar novo número de WhatsApp
                </h3>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Escolha o motor de pareamento e a cota diária de proteção do chip.
                </p>
              </div>
              <Badge variant="green">Pronto em segundos</Badge>
            </div>

            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <Input
                  id="inst-name"
                  label="Apelido para identificar o chip"
                  type="text"
                  required
                  placeholder="Ex: Comercial Principal"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />

                <Select
                  id="inst-engine"
                  label="Como deseja conectar?"
                  value={engine}
                  onChange={(e) => setEngine(e.target.value as EngineType)}
                >
                  <option value="baileys_native">QR Code direto no celular (Recomendado)</option>
                  <option value="evolution_api">Servidor externo — Evolution API v2</option>
                  <option value="wppconnect">Servidor externo — WPPConnect</option>
                  <option value="z_api">Gateway externo — Z-API</option>
                </Select>

                <Input
                  id="inst-limit"
                  label="Limite diário anti-ban (envios)"
                  type="number"
                  min={10}
                  max={2000}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(Number(e.target.value))}
                  className="tabular-nums"
                />
              </div>

              {engine !== 'baileys_native' && (
                <div className="grid grid-cols-1 gap-4 border-t border-[#E2E5EB] pt-4 md:grid-cols-3 dark:border-slate-800">
                  <Input
                    id="gw-url"
                    label="URL Base do Servidor"
                    type="url"
                    required
                    placeholder="https://api.seudominio.com.br"
                    value={gatewayUrl}
                    onChange={(e) => setGatewayUrl(e.target.value)}
                    className="font-mono text-xs"
                  />

                  <Input
                    id="gw-instance"
                    label="ID / Nome da Instância no Gateway"
                    type="text"
                    required
                    placeholder="prospeccao_01"
                    value={gatewayInstanceName}
                    onChange={(e) => setGatewayInstanceName(e.target.value)}
                    className="font-mono text-xs"
                  />

                  <Input
                    id="gw-key"
                    label="API Key / Token"
                    type="password"
                    placeholder="Chave secreta do gateway"
                    value={gatewayApiKey}
                    onChange={(e) => setGatewayApiKey(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              )}

              {createError && <Alert variant="error">{createError}</Alert>}

              <div className="flex items-center justify-end gap-2.5 border-t border-[#E2E5EB] pt-4 dark:border-slate-800">
                <Button variant="secondary" size="sm" onClick={() => setShowCreateForm(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={creating}>
                  {creating ? 'Salvando...' : 'Salvar e gerar QR Code'}
                </Button>
              </div>
            </div>
          </form>
        </Card>
      )}

      {instances.length === 0 ? (
        <EmptyState
          icon={<QrCode className="h-6 w-6" />}
          title="Nenhum WhatsApp cadastrado ainda"
          description="Cadastre um apelido (ex: Comercial) para gerar seu QR Code e conectar em segundos."
          action={
            !showCreateForm ? (
              <Button variant="primary" onClick={() => setShowCreateForm(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Adicionar WhatsApp</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left Rail: Instance Selector */}
          <Card padding="none" className="overflow-hidden lg:col-span-4">
            <div className="flex items-center justify-between border-b border-[#E2E5EB] bg-[#F8F9FB] px-4 py-3 dark:border-slate-800 dark:bg-[#0D1321]">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#64748B] dark:text-slate-400">
                Chips Cadastrados ({instances.length})
              </span>
              <span className="font-mono text-[11px] text-[#64748B] tabular-nums dark:text-slate-400">
                {connectedCount} ativos
              </span>
            </div>

            <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
              {instances.map((inst) => {
                const itemLive = liveSessions[inst.id];
                const itemStatus = itemLive?.status || inst.status;
                const isSelected = selected?.id === inst.id;
                const phoneDisplay = itemLive?.phoneNumber || inst.phoneNumber;

                return (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => setSelectedId(inst.id)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                        : 'hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            itemStatus === 'connected'
                              ? 'bg-[#16A34A]'
                              : itemStatus === 'error'
                                ? 'bg-[#DC2626]'
                                : 'bg-[#D97706]'
                          }`}
                          aria-hidden="true"
                        />
                        <p
                          className={`truncate text-sm font-semibold ${
                            isSelected
                              ? 'text-white dark:text-[#090D16]'
                              : 'text-[#090D16] dark:text-white'
                          }`}
                        >
                          {inst.name}
                        </p>
                      </div>
                      <p
                        className={`truncate pl-4 text-xs ${
                          isSelected
                            ? 'text-slate-300 dark:text-slate-600'
                            : 'text-[#64748B] dark:text-slate-400'
                        }`}
                      >
                        {ENGINE_LABELS[inst.engine]}
                      </p>
                      <p
                        className={`pl-4 font-mono text-[11px] tabular-nums ${
                          isSelected
                            ? 'text-slate-300 dark:text-slate-700'
                            : 'text-[#475569] dark:text-slate-400'
                        }`}
                      >
                        {phoneDisplay ? formatPhoneDisplay(phoneDisplay) : 'Aguardando pareamento'}
                      </p>
                    </div>

                    <div className="shrink-0 text-right space-y-1">
                      <Badge
                        variant={
                          itemStatus === 'connected'
                            ? 'green'
                            : itemStatus === 'error'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {STATUS_LABELS[itemStatus]}
                      </Badge>
                      <p
                        className={`font-mono text-[11px] tabular-nums ${
                          isSelected
                            ? 'text-slate-400 dark:text-slate-600'
                            : 'text-[#64748B] dark:text-slate-500'
                        }`}
                      >
                        {inst.sentToday}/{inst.dailyLimit} hoje
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Right Pane: Workbench & Pairing Stage */}
          {selected && (
            <div className="lg:col-span-8">
              <Card padding="none" className="overflow-hidden">
                {/* Workbench Top Header */}
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E5EB] bg-[#F8F9FB] px-5 py-4 dark:border-slate-800 dark:bg-[#0D1321]">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-base font-bold text-[#090D16] dark:text-white">
                        {selected.name}
                      </h3>
                      <Badge
                        variant={
                          effectiveStatus === 'connected'
                            ? 'green'
                            : effectiveStatus === 'error'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {effectiveStatus === 'connected' ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : effectiveStatus === 'error' ? (
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Clock className="h-3 w-3" aria-hidden="true" />
                        )}
                        {STATUS_LABELS[effectiveStatus]}
                      </Badge>
                    </div>
                    <p className="text-xs text-[#64748B] dark:text-slate-400">
                      {ENGINE_LABELS[selected.engine]} · Uso diário{' '}
                      <span className="font-mono font-semibold tabular-nums text-[#090D16] dark:text-white">
                        {selected.sentToday}/{selected.dailyLimit}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onRefreshStatus(selected)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Atualizar</span>
                    </Button>

                    {effectiveStatus === 'connected' && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onDisconnectInstance(selected)}
                      >
                        <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Desconectar</span>
                      </Button>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onDeleteInstance(selected)}
                      aria-label="Excluir instância"
                      className="text-[#DC2626] hover:border-[#FCA5A5] hover:bg-[#FEE2E2]/60 dark:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Excluir</span>
                    </Button>
                  </div>
                </div>

                {effectiveError && (
                  <div className="px-5 pt-4">
                    <Alert variant="error">{effectiveError}</Alert>
                  </div>
                )}

                {effectiveStatus === 'connected' ? (
                  <div>
                    {/* Connected 3-Cell Hairline Telemetry Strip */}
                    <div className="grid grid-cols-1 divide-y divide-[#E2E5EB] border-b border-[#E2E5EB] sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-slate-800 dark:border-slate-800">
                      <div className="px-5 py-4">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          Número pareado
                        </p>
                        <p className="mt-1 font-mono text-sm font-bold text-[#090D16] tabular-nums dark:text-white">
                          {effectivePhone ? formatPhoneDisplay(effectivePhone) : 'Conectado'}
                        </p>
                      </div>
                      <div className="px-5 py-4">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          Perfil WhatsApp
                        </p>
                        <p className="mt-1 text-sm font-bold text-[#090D16] truncate dark:text-white">
                          {effectivePushName || 'Conta Ativa'}
                        </p>
                      </div>
                      <div className="px-5 py-4">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          Status de Disparo
                        </p>
                        <p className="mt-1 text-sm font-bold text-[#16A34A] dark:text-emerald-400">
                          Pronto para campanhas e IA
                        </p>
                      </div>
                    </div>

                    {/* 1-to-1 Test Message Form */}
                    <form onSubmit={handleTestSend} className="p-5 space-y-4">
                      <div className="space-y-0.5">
                        <h4 className="text-sm font-bold text-[#090D16] dark:text-white">
                          Testar envio real (1-para-1)
                        </h4>
                        <p className="text-xs text-[#64748B] dark:text-slate-400">
                          Valide a entrega imediata enviando uma mensagem para o seu próprio número ou contato de teste.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                        <div className="sm:col-span-4">
                          <Input
                            id="test-phone"
                            label="WhatsApp destino"
                            type="text"
                            required
                            placeholder="5511999999999"
                            value={testPhone}
                            onChange={(e) => setTestPhone(e.target.value)}
                            className="font-mono"
                          />
                        </div>
                        <div className="space-y-1.5 sm:col-span-8">
                          <label
                            htmlFor="test-msg"
                            className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
                          >
                            Mensagem
                          </label>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <Input
                              id="test-msg"
                              type="text"
                              required
                              value={testText}
                              onChange={(e) => setTestText(e.target.value)}
                              className="flex-1 min-w-0"
                            />
                            <Button type="submit" variant="primary" disabled={sendingTest} className="w-full sm:w-auto">
                              <Send className="h-4 w-4" aria-hidden="true" />
                              <span>{sendingTest ? 'Enviando...' : 'Enviar teste'}</span>
                            </Button>
                          </div>
                        </div>
                      </div>

                      {testResult && (
                        <Alert variant={testResult.ok ? 'success' : 'error'}>
                          {testResult.message}
                        </Alert>
                      )}
                    </form>
                  </div>
                ) : (
                  /* Disconnected / QR Ready / Pairing Flow */
                  <div className="grid grid-cols-1 items-stretch divide-y divide-[#E2E5EB] md:grid-cols-12 md:divide-x md:divide-y-0 dark:divide-slate-800">
                    <div className="p-5 space-y-5 md:col-span-6">
                      <div className="inline-flex items-center gap-1 rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] p-1 dark:border-slate-700 dark:bg-[#0D1321]">
                        <button
                          type="button"
                          onClick={() => setAuthMethod('qr')}
                          className={`cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                            authMethod === 'qr'
                              ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                              : 'text-[#475569] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          QR Code
                        </button>
                        <button
                          type="button"
                          onClick={() => setAuthMethod('pairing')}
                          className={`cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                            authMethod === 'pairing'
                              ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                              : 'text-[#475569] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          Código por Número
                        </button>
                      </div>

                      {authMethod === 'qr' ? (
                        <div className="space-y-4">
                          <ol className="space-y-2.5 rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 text-xs text-[#475569] dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300">
                            <li className="flex gap-2">
                              <span className="font-mono font-bold text-[#090D16] dark:text-white">
                                01
                              </span>
                              <span>
                                Clique em{' '}
                                <strong className="text-[#090D16] dark:text-white">
                                  Gerar QR Code
                                </strong>{' '}
                                abaixo para abrir uma sessão segura.
                              </span>
                            </li>
                            <li className="flex gap-2">
                              <span className="font-mono font-bold text-[#090D16] dark:text-white">
                                02
                              </span>
                              <span>
                                No celular, abra o WhatsApp →{' '}
                                <strong className="text-[#090D16] dark:text-white">
                                  Aparelhos conectados &gt; Conectar aparelho
                                </strong>{' '}
                                e aponte a câmera.
                              </span>
                            </li>
                          </ol>
                          <Button
                            variant="primary"
                            onClick={handleTriggerConnect}
                            disabled={connectingAction}
                          >
                            <QrCode className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {connectingAction ? 'Preparando...' : 'Gerar QR Code'}
                            </span>
                          </Button>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <p className="text-xs leading-relaxed text-[#475569] dark:text-slate-300">
                            Prefere conectar sem câmera? Informe o número completo com DDI e DDD (ex:{' '}
                            <span className="font-mono font-semibold text-[#090D16] dark:text-white">
                              5511999999999
                            </span>
                            ) para receber um código de 8 dígitos.
                          </p>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <Input
                              type="text"
                              placeholder="5511999999999"
                              value={pairingPhone}
                              onChange={(e) => setPairingPhone(e.target.value)}
                              className="flex-1 min-w-0 font-mono"
                            />
                            <Button
                              variant="primary"
                              onClick={handleTriggerConnect}
                              className="w-full sm:w-auto"
                              disabled={
                                connectingAction || pairingPhone.replace(/\D/g, '').length < 10
                              }
                            >
                              <Smartphone className="h-4 w-4" aria-hidden="true" />
                              <span>{connectingAction ? 'Gerando...' : 'Gerar Código'}</span>
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* High-contrast QR Stage */}
                    <div className="flex min-h-[280px] flex-col items-center justify-center bg-[#F8F9FB] p-6 md:col-span-6 dark:bg-[#0D1321]">
                      {live?.pairingCode ? (
                        <div className="space-y-3 text-center">
                          <p className="text-xs font-medium text-[#475569] dark:text-slate-300">
                            Digite no WhatsApp em &quot;Conectar com número de telefone&quot;
                          </p>
                          <div className="rounded-[10px] border-2 border-[#16A34A] bg-white px-6 py-4 font-mono text-2xl font-bold tracking-[0.2em] text-[#090D16]">
                            {live.pairingCode}
                          </div>
                          <p className="text-xs text-[#64748B] dark:text-slate-400">
                            Aguardando confirmação do aparelho...
                          </p>
                        </div>
                      ) : live?.qrDataUrl ? (
                        <div className="space-y-3 text-center">
                          <div className="inline-block rounded-[10px] border border-[#E2E5EB] bg-white p-3">
                            <img
                              src={live.qrDataUrl}
                              alt={`QR Code WhatsApp para ${selected.name}`}
                              className="h-52 w-52 object-contain"
                            />
                          </div>
                          <p className="text-xs font-semibold text-[#16A34A] dark:text-emerald-400">
                            QR Code pronto · Escaneie agora pelo WhatsApp
                          </p>
                        </div>
                      ) : effectiveStatus === 'connecting' ? (
                        <div className="space-y-2 text-center">
                          <RefreshCw
                            className="mx-auto h-7 w-7 animate-spin text-[#16A34A]"
                            aria-hidden="true"
                          />
                          <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                            Preparando seu QR Code...
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-slate-400">
                            Ele aparecerá aqui em poucos segundos.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2 text-center">
                          <QrCode
                            className="mx-auto h-10 w-10 text-[#94A3B8]"
                            aria-hidden="true"
                          />
                          <p className="text-sm font-semibold text-[#090D16] dark:text-slate-200">
                            Pronto para gerar QR Code
                          </p>
                          <p className="text-xs text-[#64748B] dark:text-slate-400">
                            Clique em &quot;Gerar QR Code&quot; ao lado para conectar.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Webhook Endpoint Bar */}
                {selected.engine !== 'baileys_native' || showWebhookBox ? (
                  <div className="border-t border-[#E2E5EB] bg-[#F8F9FB] px-5 py-3.5 dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                          URL de Webhook (Evolution / WPPConnect / Z-API)
                        </p>
                        <p className="truncate font-mono text-xs text-[#090D16] dark:text-slate-200">
                          {webhookUrl}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Button variant="secondary" size="sm" onClick={handleCopyWebhook}>
                          {copiedWebhook ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copiar URL</span>
                            </>
                          )}
                        </Button>
                        {selected.engine === 'baileys_native' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setShowWebhookBox(false)}
                          >
                            Ocultar
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between border-t border-[#E2E5EB] bg-[#F8F9FB] px-5 py-3 text-xs dark:border-slate-800 dark:bg-[#0D1321]">
                    <span className="text-[#64748B] dark:text-slate-400">
                      Conexão direta via QR Code não exige configuração de Webhook.
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowWebhookBox(true)}
                      className="cursor-pointer font-semibold text-[#16A34A] hover:underline dark:text-emerald-400"
                    >
                      Ver Webhook avançado
                    </button>
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
