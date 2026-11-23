import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BellRing,
  Check,
  Clock,
  ExternalLink,
  QrCode,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import type { SaaSPlanId } from '../lib/plans';
import type { LiveSessionVisual } from './ConnectionsTab';
import {
  toTimestampMs,
  type AccessRequest,
  type UserProfile,
  type WhatsAppInstance,
} from '../types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  PageHeader,
  Select,
  Skeleton,
} from './ui';

interface AdminApprovalsTabProps {
  profile: UserProfile;
  instances: WhatsAppInstance[];
  liveSessions?: Record<string, LiveSessionVisual>;
  onRefreshBootstrap: () => Promise<void>;
  onPendingCountChange: (count: number) => void;
  onGoToConnections?: () => void;
}

interface GoogleAccountRow {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  companyName: string;
  accessStatus: string;
  createdAt: string;
}

type StatusFilter = 'todos' | 'pending' | 'approved' | 'rejected';

const CHANNEL_LABELS: Record<string, string> = {
  painel_admin: 'Painel Admin',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  webhook: 'Webhook',
};

export function AdminApprovalsTab({
  profile,
  instances,
  liveSessions = {},
  onRefreshBootstrap,
  onPendingCountChange,
  onGoToConnections,
}: AdminApprovalsTabProps) {
  const [registrations, setRegistrations] = useState<AccessRequest[]>([]);
  const [googleAccounts, setGoogleAccounts] = useState<GoogleAccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('todos');
  const [search, setSearch] = useState('');
  const [planChoices, setPlanChoices] = useState<Record<string, SaaSPlanId>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [manualEmail, setManualEmail] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualCompany, setManualCompany] = useState('');
  const [manualPlan, setManualPlan] = useState<SaaSPlanId>('pro');
  const [savingManual, setSavingManual] = useState(false);
  const [manualFeedback, setManualFeedback] = useState('');

  const initialIsCustom =
    Boolean(profile.adminAlertPhone) && profile.adminAlertPhone !== '__self__';
  const [targetMode, setTargetMode] = useState<'self' | 'custom'>(
    initialIsCustom ? 'custom' : 'self'
  );
  const [alertPhone, setAlertPhone] = useState(
    initialIsCustom ? profile.adminAlertPhone || '' : ''
  );
  const [alertInstanceId, setAlertInstanceId] = useState(
    profile.adminAlertInstanceId || 'auto'
  );
  const [savingAlert, setSavingAlert] = useState(false);
  const [testingAlert, setTestingAlert] = useState(false);
  const [alertFeedback, setAlertFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  async function loadRegistrations() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        registrations: AccessRequest[];
        googleAccounts?: GoogleAccountRow[];
      }>('/api/admin/registrations');
      const list = res.registrations || [];
      setRegistrations(list);
      setGoogleAccounts(res.googleAccounts || []);
      onPendingCountChange(list.filter((r) => r.status === 'pending').length);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao carregar lista de cadastros.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRegistrations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const isCustom =
      Boolean(profile.adminAlertPhone) && profile.adminAlertPhone !== '__self__';
    setTargetMode(isCustom ? 'custom' : 'self');
    setAlertPhone(isCustom ? profile.adminAlertPhone || '' : '');
    setAlertInstanceId(profile.adminAlertInstanceId || 'auto');
  }, [profile.adminAlertPhone, profile.adminAlertInstanceId]);

  const counts = useMemo(
    () => ({
      total: registrations.length,
      pending: registrations.filter((r) => r.status === 'pending').length,
      approved: registrations.filter((r) => r.status === 'approved').length,
      rejected: registrations.filter((r) => r.status === 'rejected').length,
    }),
    [registrations]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return registrations.filter((r) => {
      if (statusFilter !== 'todos' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.fullName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.companyName.toLowerCase().includes(q) ||
        r.whatsapp.toLowerCase().includes(q)
      );
    });
  }, [registrations, statusFilter, search]);

  async function handleReview(
    reg: AccessRequest,
    decision: 'approved' | 'rejected'
  ) {
    setProcessingId(reg.id);
    setError('');
    try {
      const chosenPlan = planChoices[reg.id] || reg.requestedPlan || 'pro';
      const res = await apiFetch<{ registration: AccessRequest }>(
        `/api/admin/registrations/${encodeURIComponent(reg.id)}/review`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            plan: chosenPlan,
          }),
        }
      );
      if (res.registration) {
        const nextList = registrations.map((item) =>
          item.id === res.registration.id ? res.registration : item
        );
        setRegistrations(nextList);
        onPendingCountChange(nextList.filter((r) => r.status === 'pending').length);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível atualizar a solicitação.'
      );
    } finally {
      setProcessingId(null);
    }
  }

  async function handleManualAccess(e: FormEvent) {
    e.preventDefault();
    setSavingManual(true);
    setManualFeedback('');
    setError('');
    try {
      await apiFetch('/api/admin/registrations/manual', {
        method: 'POST',
        body: JSON.stringify({
          email: manualEmail.trim(),
          fullName: manualName.trim(),
          companyName: manualCompany.trim(),
          plan: manualPlan,
          decision: 'approved',
        }),
      });
      setManualEmail('');
      setManualName('');
      setManualCompany('');
      setManualFeedback('Usuário confirmado e acesso liberado com sucesso.');
      await loadRegistrations();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao liberar acesso manual.'
      );
    } finally {
      setSavingManual(false);
    }
  }

  async function handleReviewGoogleAccount(
    acc: GoogleAccountRow,
    decision: 'approved' | 'rejected'
  ) {
    setProcessingId(acc.uid);
    setError('');
    try {
      await apiFetch('/api/admin/registrations/manual', {
        method: 'POST',
        body: JSON.stringify({
          email: acc.email,
          fullName: acc.displayName,
          companyName: acc.companyName,
          plan: planChoices[acc.uid] || 'pro',
          decision,
        }),
      });
      await loadRegistrations();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Erro ao atualizar acesso da conta.'
      );
    } finally {
      setProcessingId(null);
    }
  }

  const connectedInstances = useMemo(
    () =>
      instances.filter(
        (inst) => (liveSessions[inst.id]?.status || inst.status) === 'connected'
      ),
    [instances, liveSessions]
  );

  async function handleSaveAlertSettings(e: FormEvent) {
    e.preventDefault();
    setSavingAlert(true);
    setAlertFeedback(null);
    const resolvedPhone = targetMode === 'self' ? '__self__' : alertPhone.trim();
    if (
      alertInstanceId !== 'off' &&
      targetMode === 'custom' &&
      resolvedPhone.replace(/\D/g, '').length < 10
    ) {
      setAlertFeedback({
        type: 'error',
        text: 'Informe um número de WhatsApp válido com DDD ou selecione "Para mim mesmo".',
      });
      setSavingAlert(false);
      return;
    }

    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          adminAlertPhone: resolvedPhone,
          adminAlertInstanceId: alertInstanceId.trim() || 'auto',
        }),
      });
      await onRefreshBootstrap();
      setAlertFeedback({
        type: 'success',
        text:
          alertInstanceId === 'off'
            ? 'Alerta no WhatsApp desativado. Os cadastros continuam chegando na fila abaixo.'
            : targetMode === 'self'
              ? 'Configurado! Sempre que alguém se cadastrar, seu próprio WhatsApp enviará os dados para você mesmo.'
              : 'Preferência salva! Os novos cadastros serão enviados para o número informado.',
      });
    } catch (err) {
      setAlertFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar configuração de alerta.',
      });
    } finally {
      setSavingAlert(false);
    }
  }

  async function handleTestWhatsAppAlert() {
    setTestingAlert(true);
    setAlertFeedback(null);
    const resolvedPhone = targetMode === 'self' ? '__self__' : alertPhone.trim();
    try {
      const res = await apiFetch<{
        ok: boolean;
        targetDisplay?: string;
        instanceName?: string;
        selfChat?: boolean;
      }>('/api/admin/settings/test-whatsapp', {
        method: 'POST',
        body: JSON.stringify({
          adminAlertPhone: resolvedPhone,
          adminAlertInstanceId: alertInstanceId.trim() || 'auto',
        }),
      });
      setAlertFeedback({
        type: 'success',
        text: `Mensagem de teste enviada via "${res.instanceName || 'WhatsApp'}" para ${res.targetDisplay || 'seu WhatsApp'}! Confira seu celular.`,
      });
    } catch (err) {
      setAlertFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Não foi possível enviar o teste no WhatsApp.',
      });
    } finally {
      setTestingAlert(false);
    }
  }

  function formatWaHref(rawPhone: string): string {
    const digits = rawPhone.replace(/\D/g, '');
    const withBr =
      (digits.length === 10 || digits.length === 11) && !digits.startsWith('55')
        ? `55${digits}`
        : digits;
    return `https://wa.me/${withBr}`;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<ShieldCheck className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="purple"
        title="Painel Admin · Liberação de Acessos"
        subtitle={`Logado como administrador (${profile.email}). Nenhuma pessoa cadastrada entra no sistema sem sua confirmação.`}
        actions={
          <Button
            type="button"
            variant="secondary"
            onClick={loadRegistrations}
            disabled={loading}
          >
            <RefreshCw
              className={`h-4 w-4 stroke-[1.75] ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Atualizar cadastros</span>
          </Button>
        }
      />

      {/* Unified 3-cell Admin Telemetry Ribbon */}
      <Card padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800">
          <div className="p-5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                Aguardando confirmação
              </span>
              {counts.pending > 0 && <Badge variant="amber">Fila ativa</Badge>}
            </div>
            <p className="font-display text-3xl font-bold text-[#090D16] tabular-nums dark:text-white">
              {counts.pending}
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Solicitações pendentes na fila
            </p>
          </div>

          <div className="p-5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                Acessos confirmados
              </span>
              <Badge variant="green">Liberados</Badge>
            </div>
            <p className="font-display text-3xl font-bold text-[#16A34A] tabular-nums dark:text-emerald-400">
              {counts.approved}
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Contas ativas no workspace
            </p>
          </div>

          <div className="p-5 space-y-1">
            <span className="block text-xs font-medium text-[#64748B] dark:text-slate-400">
              Total de cadastros
            </span>
            <p className="font-display text-3xl font-bold text-[#090D16] tabular-nums dark:text-white">
              {counts.total}
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Solicitações recebidas pela plataforma
            </p>
          </div>
        </div>
      </Card>

      {/* Manual Pre-approval / Direct User Release */}
      <Card padding="none" className="overflow-hidden">
        <form onSubmit={handleManualAccess}>
          <div className="flex items-start gap-3 border-b border-[#E2E5EB] px-5 py-4 dark:border-slate-800">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] text-[#2563EB] dark:border-slate-700 dark:bg-[#0D1321] dark:text-blue-400">
              <UserPlus className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <h3 className="font-display text-sm font-bold text-[#090D16] dark:text-white">
                Liberar acesso manualmente por e-mail Google
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Se quiser autorizar alguém antes mesmo de enviar o formulário, informe o e-mail Google da pessoa e confirme abaixo.
              </p>
            </div>
          </div>

          <div className="bg-[#F8F9FB] p-5 space-y-4 dark:bg-[#0D1321]">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <Input
                id="manual-email"
                label="E-mail Google"
                type="email"
                required
                value={manualEmail}
                onChange={(e) => setManualEmail(e.target.value)}
                placeholder="cliente@gmail.com"
              />

              <Input
                id="manual-name"
                label="Nome completo"
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Nome do cliente"
              />

              <Input
                id="manual-company"
                label="Empresa"
                type="text"
                value={manualCompany}
                onChange={(e) => setManualCompany(e.target.value)}
                placeholder="Empresa (opcional)"
              />

              <Select
                id="manual-plan"
                label="Plano liberado"
                value={manualPlan}
                onChange={(e) => setManualPlan(e.target.value as SaaSPlanId)}
              >
                <option value="pro">Plano Pro (R$ 149)</option>
                <option value="escala">Plano Escala (R$ 349)</option>
              </Select>

              <Button
                type="submit"
                variant="primary"
                disabled={savingManual}
                className="w-full whitespace-nowrap"
              >
                {savingManual ? 'Confirmando...' : 'Confirmar e Liberar'}
              </Button>
            </div>

            {manualFeedback && <Alert variant="success">{manualFeedback}</Alert>}
          </div>
        </form>
      </Card>

      {/* Unrequested Google accounts that tried to sign in */}
      {googleAccounts.length > 0 && (
        <Card padding="none" className="overflow-hidden border-amber-300 dark:border-amber-700/60">
          <div className="border-b border-[#E2E5EB] bg-white px-5 py-4 space-y-0.5 dark:border-slate-800 dark:bg-[#101726]">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-[#090D16] dark:text-white">
                Contas Google que acessaram sem ficha completa
              </h3>
              <Badge variant="amber">{googleAccounts.length} bloqueadas</Badge>
            </div>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Estes usuários entraram com Google e estão bloqueados aguardando confirmação. Você pode confirmar ou recusar direto por aqui.
            </p>
          </div>

          <div className="divide-y divide-[#E2E5EB] bg-[#F8F9FB] dark:divide-slate-800 dark:bg-[#0D1321]">
            {googleAccounts.map((acc) => (
              <div
                key={acc.uid}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-[#090D16] truncate dark:text-white">
                    {acc.displayName}
                  </p>
                  <p className="text-xs text-[#64748B] truncate dark:text-slate-400">
                    <span className="font-mono">{acc.email}</span> · Status atual:{' '}
                    <span className="font-semibold text-[#475569] dark:text-slate-300">
                      {acc.accessStatus}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Select
                    aria-label={`Plano para ${acc.email}`}
                    value={planChoices[acc.uid] || 'pro'}
                    onChange={(e) =>
                      setPlanChoices((prev) => ({
                        ...prev,
                        [acc.uid]: e.target.value as SaaSPlanId,
                      }))
                    }
                    className="!h-8 !w-auto text-xs"
                  >
                    <option value="pro">Plano Pro</option>
                    <option value="escala">Plano Escala</option>
                  </Select>

                  {acc.accessStatus !== 'approved' && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => handleReviewGoogleAccount(acc, 'approved')}
                      disabled={processingId === acc.uid}
                    >
                      Confirmar e Liberar
                    </Button>
                  )}

                  {acc.accessStatus !== 'rejected' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleReviewGoogleAccount(acc, 'rejected')}
                      disabled={processingId === acc.uid}
                    >
                      {acc.accessStatus === 'approved' ? 'Revogar Acesso' : 'Recusar'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Automatic WhatsApp Alert Forwarding Configuration */}
      <Card padding="none" className="overflow-hidden">
        <form onSubmit={handleSaveAlertSettings}>
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E5EB] px-5 py-4 dark:border-slate-800">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] text-[#16A34A] dark:border-slate-700 dark:bg-[#0D1321] dark:text-emerald-400">
                <BellRing className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-sm font-bold text-[#090D16] dark:text-white">
                  Receber novos cadastros direto no seu WhatsApp (para você mesmo)
                </h3>
                <p className="text-xs text-[#475569] dark:text-slate-400 max-w-2xl">
                  Seu próprio número conectado pode enviar na hora para você mesmo (na conversa &quot;Você&quot; do WhatsApp) todos os dados de quem pedir cadastro, incluindo link direto para conversar.
                </p>
              </div>
            </div>

            {connectedInstances.length > 0 ? (
              <Badge variant="green">
                {connectedInstances.length} WhatsApp conectado(s)
                {connectedInstances[0].phoneNumber
                  ? ` · ${connectedInstances[0].phoneNumber}`
                  : ''}
              </Badge>
            ) : (
              onGoToConnections && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onGoToConnections}
                >
                  <QrCode className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                  <span>Conectar meu WhatsApp (QR Code)</span>
                </Button>
              )
            )}
          </div>

          <div className="bg-[#F8F9FB] p-5 space-y-4 dark:bg-[#0D1321]">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
              <div className="lg:col-span-4">
                <Select
                  id="admin-alert-instance"
                  label="Instância que envia o aviso"
                  value={alertInstanceId}
                  onChange={(e) => setAlertInstanceId(e.target.value)}
                >
                  <option value="auto">
                    Automático: usar meu WhatsApp conectado (Recomendado)
                  </option>
                  {instances.map((inst) => {
                    const liveStatus = liveSessions[inst.id]?.status || inst.status;
                    const livePhone =
                      liveSessions[inst.id]?.phoneNumber || inst.phoneNumber;
                    return (
                      <option key={inst.id} value={inst.id}>
                        {inst.name} ({liveStatus === 'connected' ? 'Conectado' : 'Desconectado'}
                        {livePhone ? ` · ${livePhone}` : ''})
                      </option>
                    );
                  })}
                  <option value="off">Desativado (somente fila do painel)</option>
                </Select>
              </div>

              <div className="lg:col-span-4 space-y-1.5">
                <span className="block text-xs font-medium text-[#475569] dark:text-slate-300">
                  Quem recebe no WhatsApp
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-[8px] border border-[#E2E5EB] bg-white p-1 dark:border-slate-700 dark:bg-[#101726]">
                  <button
                    type="button"
                    onClick={() => setTargetMode('self')}
                    className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-[6px] px-2.5 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      targetMode === 'self'
                        ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                        : 'text-[#475569] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Para mim mesmo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetMode('custom')}
                    className={`inline-flex h-8 items-center justify-center rounded-[6px] px-2.5 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                      targetMode === 'custom'
                        ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                        : 'text-[#475569] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    Outro número
                  </button>
                </div>
              </div>

              {targetMode === 'custom' ? (
                <div className="lg:col-span-4">
                  <Input
                    id="admin-alert-phone"
                    label="Número de destino (com DDD)"
                    type="tel"
                    value={alertPhone}
                    onChange={(e) => setAlertPhone(e.target.value)}
                    placeholder="Ex: (11) 99999-9999"
                  />
                </div>
              ) : (
                <div className="lg:col-span-4 rounded-[8px] border border-[#E2E5EB] bg-white px-3 py-2 text-xs text-[#475569] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300">
                  <span className="font-semibold text-[#090D16] dark:text-white">
                    Modo próprio número ativo:
                  </span>{' '}
                  envia direto para a sua própria conversa &quot;Você&quot; no WhatsApp conectado.
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button type="submit" variant="primary" disabled={savingAlert}>
                {savingAlert ? 'Salvando...' : 'Salvar preferência'}
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={handleTestWhatsAppAlert}
                disabled={testingAlert || alertInstanceId === 'off'}
              >
                <Send className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                <span>
                  {testingAlert ? 'Enviando teste...' : 'Enviar teste para meu WhatsApp'}
                </span>
              </Button>
            </div>

            {alertFeedback && (
              <Alert variant={alertFeedback.type}>{alertFeedback.text}</Alert>
            )}
          </div>
        </form>
      </Card>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 border-b border-[#E2E5EB] dark:border-slate-800">
          {(
            [
              ['todos', 'Todos', counts.total],
              ['pending', 'Pendentes', counts.pending],
              ['approved', 'Confirmados', counts.approved],
              ['rejected', 'Recusados', counts.rejected],
            ] as const
          ).map(([key, label, count]) => {
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[#16A34A] text-[#090D16] font-semibold dark:text-white'
                    : 'border-transparent text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <span>{label}</span>
                <span className="font-mono text-xs text-[#64748B] tabular-nums dark:text-slate-400">
                  ({count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, e-mail ou empresa..."
            className="pl-9"
          />
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {/* Registrations List */}
      <Card padding="none" className="overflow-hidden">
        {loading ? (
          <CardBody className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </CardBody>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
            title="Nenhum cadastro encontrado neste filtro"
            description="Novas solicitações enviadas pela página inicial aparecerão aqui para você confirmar."
          />
        ) : (
          <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
            {filtered.map((reg) => {
              const selectedPlan = planChoices[reg.id] || reg.requestedPlan || 'pro';
              const createdMs = toTimestampMs(reg.createdAt);
              const dateText = createdMs
                ? new Date(createdMs).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';

              return (
                <div
                  key={reg.id}
                  className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F8F9FB] transition-colors duration-150 dark:hover:bg-[#0D1321]/70"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-sm font-bold text-[#090D16] dark:text-white">
                        {reg.fullName}
                      </span>
                      <span className="text-xs font-medium text-[#475569] dark:text-slate-300">
                        · {reg.companyName}
                      </span>
                      <Badge
                        variant={
                          reg.status === 'approved'
                            ? 'green'
                            : reg.status === 'rejected'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {reg.status === 'approved' ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : reg.status === 'rejected' ? (
                          <X className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Clock className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>
                          {reg.status === 'approved'
                            ? 'Acesso liberado'
                            : reg.status === 'rejected'
                              ? 'Recusado / Bloqueado'
                              : 'Aguardando confirmação'}
                        </span>
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B] dark:text-slate-400">
                      <span className="font-mono text-[#090D16] dark:text-slate-200">
                        {reg.email}
                      </span>
                      {reg.whatsapp && reg.whatsapp !== 'Não informado' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <a
                            href={formatWaHref(reg.whatsapp)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[#16A34A] hover:underline dark:text-emerald-400"
                          >
                            <span>{reg.whatsapp}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </>
                      )}
                      {dateText && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{dateText}</span>
                        </>
                      )}
                      {Array.isArray(reg.notifiedChannels) &&
                        reg.notifiedChannels.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              Canal:{' '}
                              {reg.notifiedChannels
                                .map((c) => CHANNEL_LABELS[c] || c)
                                .join(', ')}
                            </span>
                          </>
                        )}
                    </div>

                    {reg.notes && (
                      <p className="text-xs text-[#475569] bg-[#F8F9FB] border border-[#E2E5EB] rounded-[8px] px-3 py-2 max-w-2xl dark:bg-[#0D1321] dark:border-slate-800 dark:text-slate-300">
                        {reg.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Select
                      aria-label={`Plano para ${reg.fullName}`}
                      value={selectedPlan}
                      onChange={(e) =>
                        setPlanChoices((prev) => ({
                          ...prev,
                          [reg.id]: e.target.value as SaaSPlanId,
                        }))
                      }
                      disabled={processingId === reg.id}
                      className="!h-9 !w-auto text-xs"
                    >
                      <option value="pro">Plano Pro (R$ 149)</option>
                      <option value="escala">Plano Escala (R$ 349)</option>
                    </Select>

                    {reg.status !== 'approved' && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => handleReview(reg, 'approved')}
                        disabled={processingId === reg.id}
                        className="whitespace-nowrap"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Confirmar e Liberar</span>
                      </Button>
                    )}

                    {reg.status !== 'rejected' && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleReview(reg, 'rejected')}
                        disabled={processingId === reg.id}
                        className="whitespace-nowrap text-[#DC2626] hover:bg-[#FEE2E2]/50 hover:border-[#FCA5A5] dark:text-red-400"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{reg.status === 'approved' ? 'Revogar Acesso' : 'Recusar'}</span>
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
