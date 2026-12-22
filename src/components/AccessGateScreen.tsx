import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  Clock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import type { SaaSPlanId } from '../lib/plans';
import type { AccessRequest, UserProfile } from '../types';
import { Alert, Badge, Button, Card, Input, Textarea } from './ui';

interface AccessGateScreenProps {
  user: User;
  profile: UserProfile;
  accessRequest: AccessRequest | null;
  ownerEmail: string;
  onRefreshStatus: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function AccessGateScreen({
  user,
  profile,
  accessRequest,
  ownerEmail,
  onRefreshStatus,
  onSignOut,
}: AccessGateScreenProps) {
  const [fullName, setFullName] = useState(
    accessRequest?.fullName || profile.displayName || user.displayName || ''
  );
  const [whatsapp, setWhatsapp] = useState(
    accessRequest?.whatsapp || profile.whatsapp || ''
  );
  const [companyName, setCompanyName] = useState(
    accessRequest?.companyName ||
      (profile.companyName !== 'Minha Operação B2B' ? profile.companyName : '')
  );
  const [requestedPlan, setRequestedPlan] = useState<SaaSPlanId>(
    accessRequest?.requestedPlan === 'escala' ? 'escala' : 'pro'
  );
  const [notes, setNotes] = useState(accessRequest?.notes || '');
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [resubmitMode, setResubmitMode] = useState(false);

  const status = profile.accessStatus;
  const userEmail = profile.email || user.email || '';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/saas/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          whatsapp,
          companyName,
          requestedPlan,
          notes,
        }),
      });
      setResubmitMode(false);
      await onRefreshStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar seu cadastro.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckNow() {
    setRefreshing(true);
    try {
      await onRefreshStatus();
    } finally {
      setRefreshing(false);
    }
  }

  function buildMailtoHref(): string {
    const subject = encodeURIComponent(
      `Aprovação de Cadastro Outvance — ${fullName || userEmail}`
    );
    const body = encodeURIComponent(
      [
        'Olá, acabei de solicitar meu cadastro no painel Outvance:',
        `Nome: ${fullName || profile.displayName}`,
        `E-mail Google: ${userEmail}`,
        `WhatsApp: ${whatsapp || accessRequest?.whatsapp || ''}`,
        `Empresa: ${companyName || accessRequest?.companyName || ''}`,
        `Plano desejado: ${requestedPlan === 'escala' ? 'Escala' : 'Pro'}`,
      ].join('\n')
    );
    return `mailto:${ownerEmail}?subject=${subject}&body=${body}`;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#101828] flex flex-col dark:bg-[#0B0F17] dark:text-slate-100">
      <header className="h-16 border-b border-[#EAECF0] bg-white px-6 flex items-center dark:border-slate-800 dark:bg-[#111622]">
        <div className="mx-auto flex w-full max-w-[960px] items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <img
              src="/assets/aistudio/outvance_2f0c123e.jpeg"
              alt="Outvance"
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-[8px] object-cover border border-[#EAECF0] shrink-0 dark:border-slate-700"
            />
            <span className="font-display text-base font-bold tracking-tight text-[#101828] dark:text-white">
              Outvance
            </span>
          </div>

          <div className="flex items-center gap-4 min-w-0">
            <span className="hidden sm:inline font-mono text-xs text-[#667085] truncate max-w-[260px] dark:text-slate-400">
              {userEmail}
            </span>
            <Button type="button" variant="secondary" size="sm" onClick={onSignOut}>
              <LogOut className="h-4 w-4 text-[#667085]" aria-hidden="true" />
              <span>Sair da conta</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-6 py-12 flex items-center justify-center">
        <Card padding="lg" className="w-full max-w-[680px] space-y-6">
          {status === 'pending' && !resubmitMode && (
            <>
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-amber-200 bg-[#FEF3C7] text-[#D97706] dark:border-amber-800/60 dark:bg-amber-500/15 dark:text-amber-400">
                  <Clock className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-2xl font-bold tracking-tight text-[#101828] [text-wrap:balance] dark:text-white">
                      Seu cadastro está em análise
                    </h1>
                    <Badge variant="amber">Pendente</Badge>
                  </div>
                  <p className="text-sm text-[#475467] leading-relaxed dark:text-slate-300">
                    Seu acesso ao sistema só será liberado após a confirmação de{' '}
                    <span className="font-semibold text-[#101828] dark:text-white">
                      {ownerEmail}
                    </span>{' '}
                    dentro do Painel Admin.
                  </p>
                </div>
              </div>

              {accessRequest && (
                <div className="rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] divide-y sm:divide-y-0 grid grid-cols-1 sm:grid-cols-2 text-xs overflow-hidden dark:border-slate-800 dark:bg-[#0E131D] dark:divide-slate-800">
                  <div className="p-3.5 sm:border-b sm:border-r border-[#EAECF0] dark:border-slate-800">
                    <span className="text-[#667085] block dark:text-slate-400">
                      Nome completo
                    </span>
                    <span className="font-semibold text-[#101828] dark:text-white">
                      {accessRequest.fullName}
                    </span>
                  </div>
                  <div className="p-3.5 sm:border-b border-[#EAECF0] dark:border-slate-800">
                    <span className="text-[#667085] block dark:text-slate-400">
                      Empresa / Agência
                    </span>
                    <span className="font-semibold text-[#101828] dark:text-slate-200">
                      {accessRequest.companyName}
                    </span>
                  </div>
                  <div className="p-3.5 sm:border-r border-[#EAECF0] dark:border-slate-800">
                    <span className="text-[#667085] block dark:text-slate-400">WhatsApp</span>
                    <span className="font-mono font-semibold text-[#101828] dark:text-slate-200">
                      {accessRequest.whatsapp}
                    </span>
                  </div>
                  <div className="p-3.5">
                    <span className="text-[#667085] block dark:text-slate-400">
                      Plano solicitado
                    </span>
                    <span className="font-semibold text-[#101828] dark:text-white">
                      {accessRequest.requestedPlan === 'escala'
                        ? 'Plano Escala (R$ 349/mês)'
                        : 'Plano Pro (R$ 149/mês)'}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  variant="primary"
                  onClick={handleCheckNow}
                  disabled={refreshing}
                >
                  <RefreshCw
                    className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{refreshing ? 'Verificando...' : 'Verificar aprovação'}</span>
                </Button>

                <a
                  href={buildMailtoHref()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[#EAECF0] bg-white px-4 text-sm font-medium text-[#101828] hover:bg-[#F9FAFB] transition-colors duration-150 dark:border-slate-700 dark:bg-[#111622] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Mail className="h-4 w-4 text-[#475467]" aria-hidden="true" />
                  <span>Enviar e-mail ao proprietário</span>
                </a>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setResubmitMode(true)}
                >
                  Atualizar dados do cadastro
                </Button>
              </div>
            </>
          )}

          {status === 'rejected' && !resubmitMode && (
            <>
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-red-200 bg-[#FEE2E2] text-[#DC2626] dark:border-red-800/60 dark:bg-red-500/15 dark:text-red-400">
                  <XCircle className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-2xl font-bold tracking-tight text-[#101828] [text-wrap:balance] dark:text-white">
                      Solicitação de acesso recusada
                    </h1>
                    <Badge variant="red">Recusada</Badge>
                  </div>
                  <p className="text-sm text-[#475467] leading-relaxed dark:text-slate-300">
                    Seu pedido anterior não foi aprovado pelo administrador ({ownerEmail}). Você pode revisar seus dados e enviar uma nova solicitação ou entrar em contato.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setResubmitMode(true)}
                >
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Enviar novo cadastro</span>
                </Button>

                <a
                  href={buildMailtoHref()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] border border-[#EAECF0] bg-white px-4 text-sm font-medium text-[#101828] hover:bg-[#F9FAFB] transition-colors duration-150 dark:border-slate-700 dark:bg-[#111622] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <Mail className="h-4 w-4 text-[#475467]" aria-hidden="true" />
                  <span>Falar com {ownerEmail}</span>
                </a>
              </div>
            </>
          )}

          {(status === 'unregistered' || resubmitMode) && (
            <>
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-emerald-200 bg-[#DCFCE7] text-[#16A34A] dark:border-emerald-800/60 dark:bg-[#16A34A]/15 dark:text-emerald-400">
                  <ShieldAlert className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-[#101828] [text-wrap:balance] dark:text-white">
                    Complete seu cadastro para acessar o painel
                  </h1>
                  <p className="text-sm text-[#475467] leading-relaxed dark:text-slate-300">
                    O acesso à Outvance é restrito. Preencha seu cadastro abaixo para enviá-lo automaticamente à fila de aprovação de{' '}
                    <span className="font-semibold text-[#101828] dark:text-white">
                      {ownerEmail}
                    </span>
                    .
                  </p>
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="gate-fullname"
                    label="Nome completo"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Seu nome completo"
                  />

                  <Input
                    id="gate-email"
                    label="E-mail da conta Google"
                    type="email"
                    value={userEmail}
                    disabled
                    className="bg-[#F9FAFB] text-[#667085] cursor-not-allowed dark:bg-[#0E131D]"
                  />

                  <Input
                    id="gate-whatsapp"
                    label="WhatsApp com DDD"
                    type="tel"
                    required
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(11) 99999-9999"
                  />

                  <Input
                    id="gate-company"
                    label="Empresa ou Agência"
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Nome da sua empresa"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475467] dark:text-slate-300">
                    Plano desejado
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRequestedPlan('pro')}
                      className={`rounded-[10px] border px-4 py-3 text-left transition-colors duration-150 cursor-pointer ${
                        requestedPlan === 'pro'
                          ? 'border-[#16A36A] bg-[#ECFDF5]/60 text-[#101828] dark:border-emerald-500 dark:bg-[#16A36A]/10 dark:text-white'
                          : 'border-[#EAECF0] bg-white text-[#475467] hover:border-slate-300 dark:border-slate-700 dark:bg-[#111622] dark:text-slate-300'
                      }`}
                    >
                      <span className="block text-sm font-bold text-[#101828] dark:text-white">
                        Plano Pro · R$ 149/mês
                      </span>
                      <span className="block text-xs text-[#667085] font-mono tabular-nums dark:text-slate-400">
                        3 conexões · 5.000 leads
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRequestedPlan('escala')}
                      className={`rounded-[10px] border px-4 py-3 text-left transition-colors duration-150 cursor-pointer ${
                        requestedPlan === 'escala'
                          ? 'border-[#16A36A] bg-[#ECFDF5]/60 text-[#101828] dark:border-emerald-500 dark:bg-[#16A36A]/10 dark:text-white'
                          : 'border-[#EAECF0] bg-white text-[#475467] hover:border-slate-300 dark:border-slate-700 dark:bg-[#111622] dark:text-slate-300'
                      }`}
                    >
                      <span className="block text-sm font-bold text-[#101828] dark:text-white">
                        Plano Escala · R$ 349/mês
                      </span>
                      <span className="block text-xs text-[#667085] font-mono tabular-nums dark:text-slate-400">
                        10 conexões · 25.000 leads
                      </span>
                    </button>
                  </div>
                </div>

                <Textarea
                  id="gate-notes"
                  label="Observações (opcional)"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Segmento em que atua ou quantidade de chips"
                />

                {error && <Alert variant="error">{error}</Alert>}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button type="submit" variant="primary" disabled={submitting}>
                    {submitting ? 'Enviando...' : 'Enviar Cadastro para Aprovação'}
                  </Button>

                  {resubmitMode && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setResubmitMode(false)}
                    >
                      Cancelar
                    </Button>
                  )}
                </div>
              </form>
            </>
          )}
        </Card>
      </main>
    </div>
  );
}
