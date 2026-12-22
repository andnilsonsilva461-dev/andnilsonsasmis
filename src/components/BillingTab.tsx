import { useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Building2,
  Check,
  CreditCard,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { SAAS_PLANS, type SaaSPlanId } from '../lib/plans';
import type { SaaSUsage, UserProfile } from '../types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  Input,
  PageHeader,
} from './ui';

interface BillingTabProps {
  profile: UserProfile | null;
  usage: SaaSUsage;
  onUpdateWorkspace: (data: { displayName: string; companyName: string }) => Promise<void>;
  onSelectPlan: (plan: SaaSPlanId) => Promise<void>;
}

function UsageQuotaCell({
  label,
  used,
  limit,
  unit,
  barColor,
}: {
  label: string;
  used: number;
  limit: number;
  unit: string;
  barColor: string;
}) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const nearLimit = pct >= 85;
  return (
    <div className="p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#667085] dark:text-slate-400">{label}</span>
        <span className="font-mono text-xs text-[#667085] tabular-nums dark:text-slate-400">
          {pct}%
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={`font-display text-xl font-bold tabular-nums ${
            nearLimit
              ? 'text-[#D97706] dark:text-amber-400'
              : 'text-[#101828] dark:text-white'
          }`}
        >
          {used}
        </span>
        <span className="font-mono text-xs text-[#667085] tabular-nums dark:text-slate-400">
          / {limit} {unit}
        </span>
      </div>
      <div className="h-1.5 w-full rounded-[4px] bg-[#EAECF0] overflow-hidden dark:bg-slate-800">
        <div
          className={`h-full rounded-[4px] transition-all duration-300 ${
            nearLimit ? 'bg-[#D97706]' : barColor
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export function BillingTab({
  profile,
  usage,
  onUpdateWorkspace,
  onSelectPlan,
}: BillingTabProps) {
  const [companyName, setCompanyName] = useState(
    profile?.companyName || 'Minha Operação B2B'
  );
  const [displayName, setDisplayName] = useState(profile?.displayName || 'Operador');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [switchingPlan, setSwitchingPlan] = useState<SaaSPlanId | null>(null);
  const [planFeedback, setPlanFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const currentPlanId: SaaSPlanId = profile?.plan === 'escala' ? 'escala' : 'pro';
  const currentPlan = SAAS_PLANS[currentPlanId];

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileFeedback(null);
    setSavingProfile(true);
    try {
      await onUpdateWorkspace({ displayName, companyName });
      setProfileFeedback({
        type: 'success',
        text: 'Dados da organização atualizados com sucesso.',
      });
    } catch (err) {
      setProfileFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao salvar dados.',
      });
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChoosePlan(planId: SaaSPlanId) {
    if (planId === currentPlanId) return;
    setPlanFeedback(null);
    setSwitchingPlan(planId);
    try {
      await onSelectPlan(planId);
      setPlanFeedback({
        type: 'success',
        text: `Assinatura alterada para o plano ${SAAS_PLANS[planId].name}. Limites liberados imediatamente.`,
      });
    } catch (err) {
      setPlanFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao atualizar assinatura.',
      });
    } finally {
      setSwitchingPlan(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<CreditCard className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        breadcrumbs={[{ label: 'Gestão' }, { label: 'Plano e limites' }]}
        title="Plano & Limites"
        subtitle="Acompanhe o consumo em tempo real do workspace, gerencie dados da empresa e ajuste sua assinatura."
      />

      {/* Top SaaS Summary + Workspace Identity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <Card padding="none" className="lg:col-span-7 overflow-hidden flex flex-col justify-between">
          <div className="border-b border-[#EAECF0] px-5 py-4 dark:border-slate-800">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] text-[#16A34A] dark:border-slate-700 dark:bg-[#0E131D] dark:text-emerald-400">
                  <CreditCard className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-[#667085] dark:text-slate-400">
                      Assinatura ativa
                    </span>
                    <Badge variant={profile?.subscriptionStatus === 'active' ? 'green' : 'amber'}>
                      {profile?.subscriptionStatus === 'active' ? 'Ativa' : 'Em avaliação'}
                    </Badge>
                  </div>
                  <h2 className="font-display text-lg font-bold text-[#101828] dark:text-white">
                    Plano {currentPlan.name}
                  </h2>
                  <p className="text-sm text-[#475467] dark:text-slate-400">
                    {currentPlan.tagline}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="font-display text-2xl font-bold text-[#101828] tabular-nums dark:text-white">
                  R$ {currentPlan.priceMonthlyBRL}
                  <span className="text-xs font-medium text-[#667085] dark:text-slate-400">/mês</span>
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-[#EAECF0] dark:divide-slate-800 flex-1 bg-[#F9FAFB] dark:bg-[#0E131D]">
            <div className="sm:border-b sm:border-r border-[#EAECF0] dark:border-slate-800">
              <UsageQuotaCell
                label="Números de WhatsApp"
                used={usage.instancesCount}
                limit={profile?.maxInstances ?? currentPlan.maxInstances}
                unit="chips"
                barColor="bg-[#16A34A]"
              />
            </div>
            <div className="sm:border-b border-[#EAECF0] dark:border-slate-800">
              <UsageQuotaCell
                label="Base de Leads CRM"
                used={usage.leadsCount}
                limit={profile?.maxLeads ?? currentPlan.maxLeads}
                unit="leads"
                barColor="bg-[#2563EB]"
              />
            </div>
            <div className="sm:border-r border-[#EAECF0] dark:border-slate-800">
              <div className="p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#667085] dark:text-slate-400">
                    Mensagens enviadas hoje
                  </span>
                  <span className="text-[11px] font-semibold text-[#16A34A] dark:text-emerald-400">
                    Sem teto fixo
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-xl font-bold tabular-nums text-[#101828] dark:text-white">
                    {usage.sentTodayTotal}
                  </span>
                  <span className="text-xs text-[#667085] dark:text-slate-400">
                    envios processados
                  </span>
                </div>
                <p className="text-[11px] text-[#667085] dark:text-slate-400">
                  Fila contínua regulada exclusivamente pela saúde da conexão e retorno do WhatsApp.
                </p>
              </div>
            </div>
            <div>
              {currentPlanId === 'pro' ? (
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#667085] dark:text-slate-400">
                      Agentes IA, Automações &amp; Inbox
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D97706] dark:text-amber-400">
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      Plano Escala
                    </span>
                  </div>
                  <p className="font-display text-base font-bold text-[#101828] dark:text-white">
                    Apenas Disparador liberado
                  </p>
                  <p className="text-[11px] text-[#667085] dark:text-slate-400">
                    Você precisa ter o Plano Escala para acessar Agentes IA, Inbox e Automações.
                  </p>
                </div>
              ) : (
                <UsageQuotaCell
                  label="Regras de Automação"
                  used={usage.automationsCount}
                  limit={profile?.maxAutomations ?? currentPlan.maxAutomations}
                  unit="regras"
                  barColor="bg-[#7C3AED]"
                />
              )}
            </div>
          </div>
        </Card>

        <Card padding="none" className="lg:col-span-5 overflow-hidden">
          <form onSubmit={handleSaveProfile} className="flex h-full flex-col justify-between">
            <div className="border-b border-[#EAECF0] px-5 py-4 flex items-center gap-3 dark:border-slate-800">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] text-[#2563EB] dark:border-slate-700 dark:bg-[#0E131D] dark:text-blue-400">
                <Building2 className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-[#101828] dark:text-white">
                  Conta &amp; Organização
                </h3>
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Identidade exibida no seu painel Outvance
                </p>
              </div>
            </div>

            <CardBody className="space-y-4 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <Input
                  id="ws-company"
                  label="Nome da empresa / operação"
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Ex: Agência Alpha Prospecção"
                />

                <Input
                  id="ws-display"
                  label="Nome do responsável"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />

                <div className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-xs text-[#475467] dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-300">
                  E-mail autenticado:{' '}
                  <span className="font-mono font-semibold text-[#101828] dark:text-white">
                    {profile?.email || '—'}
                  </span>
                </div>

                {profileFeedback && (
                  <Alert variant={profileFeedback.type}>{profileFeedback.text}</Alert>
                )}
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={savingProfile}
                className="w-full"
              >
                {savingProfile ? 'Salvando...' : 'Salvar dados da conta'}
              </Button>
            </CardBody>
          </form>
        </Card>
      </div>

      {/* SaaS Plan Tier Selector */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#101828] dark:text-white">
              Planos de Escala Outvance
            </h2>
            <p className="text-sm text-[#475467] dark:text-slate-400">
              Altere seu plano a qualquer momento para liberar mais números conectados, leads no CRM e regras de automação.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-[#667085] dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
            <span>Dados privados e isolados por empresa</span>
          </div>
        </div>

        {planFeedback && <Alert variant={planFeedback.type}>{planFeedback.text}</Alert>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {(['pro', 'escala'] as SaaSPlanId[]).map((planId) => {
            const plan = SAAS_PLANS[planId];
            const isCurrent = planId === currentPlanId;
            const isEscala = planId === 'escala';

            return (
              <Card
                key={plan.id}
                padding="lg"
                className={`flex flex-col justify-between space-y-6 ${
                  isCurrent
                    ? 'border-[#16A36A] ring-1 ring-[#16A36A]/20 dark:border-emerald-500'
                    : ''
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
                        {isEscala ? 'Para assessorias e times multi-campanha' : 'Para SDRs e operações individuais'}
                      </p>
                      <h3 className="font-display text-xl font-bold text-[#101828] mt-0.5 dark:text-white">
                        {plan.name}
                      </h3>
                    </div>
                    {isCurrent ? (
                      <Badge variant="green">Plano atual</Badge>
                    ) : (
                      <Badge variant={isEscala ? 'carbon' : 'blue'}>
                        {isEscala ? 'Alta Escala' : 'Mais escolhido'}
                      </Badge>
                    )}
                  </div>

                  <div>
                    <p className="font-display text-3xl font-bold text-[#101828] tabular-nums dark:text-white">
                      R$ {plan.priceMonthlyBRL}
                      <span className="text-xs font-medium text-[#667085] dark:text-slate-400">
                        /mês
                      </span>
                    </p>
                    <p className="text-xs text-[#475467] mt-1 dark:text-slate-400">
                      {plan.tagline}
                    </p>
                  </div>

                  <ul className="space-y-2.5 border-t border-[#EAECF0] pt-4 dark:border-slate-800">
                    {plan.features.map((feat) => (
                      <li
                        key={feat}
                        className="flex items-start gap-2.5 text-sm text-[#475467] dark:text-slate-300"
                      >
                        <Check
                          className="h-4 w-4 text-[#16A34A] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{feat}</span>
                      </li>
                    ))}
                    {plan.excludedFeatures?.map((excl) => (
                      <li
                        key={excl}
                        className="flex items-start gap-2.5 text-xs text-[#667085] dark:text-slate-400"
                      >
                        <Lock
                          className="h-3.5 w-3.5 text-[#D97706] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{excl}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Button
                  type="button"
                  variant={isCurrent ? 'secondary' : isEscala ? 'primary' : 'carbon'}
                  disabled={isCurrent || switchingPlan !== null}
                  onClick={() => handleChoosePlan(plan.id)}
                  className="w-full"
                >
                  {switchingPlan === plan.id ? (
                    'Atualizando plano...'
                  ) : isCurrent ? (
                    'Ativo neste workspace'
                  ) : (
                    <>
                      <span>Selecionar {plan.name}</span>
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </Card>
            );
          })}
        </div>
      </div>
    </div>
  );
}
