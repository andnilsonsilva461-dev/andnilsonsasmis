import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  DollarSign,
  History,
  Save,
  ShieldAlert,
  Sliders,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { formatPhoneDisplay } from '../lib/spintax';
import { Alert, Button, EmptyState, Input, Textarea } from './ui';
import {
  toTimestampMs,
  type ClosingStrategyConfig,
  type LeadAIConfig,
  type LeadDecisionLog,
} from '../types';

interface LeadConfigDrawerProps {
  leadId: string;
  phone: string;
  leadName: string;
  companyName?: string;
  initialTab?: 'budget' | 'history';
  onClose: () => void;
  onSaved?: (config: LeadAIConfig, logs: LeadDecisionLog[]) => void;
}

const DEFAULT_STRATEGY: ClosingStrategyConfig = {
  priceDisclosureMode: 'alert_before_price',
  situationAInterest:
    'Continuar qualificando e esclarecer dúvidas até confirmar interesse de contratação.',
  situationBPriceInquiry:
    'Apresentar somente valor e condições configuradas se autorizado; caso contrário gerar aviso.',
  situationCDiscountRequest:
    'Verificar desconto máximo autorizado; se ultrapassar ou exigir aprovação, gerar aviso.',
  situationDPaymentNegotiation:
    'Apresentar apenas opções autorizadas; condições extras geram aviso.',
  situationEReadyToClose:
    'Confirmar intenção e encaminhar apenas etapas autorizadas ou gerar aviso de fechamento.',
  situationFSpecialCondition:
    'Interromper negociação automática neste ponto e abrir aviso para decisão humana.',
  situationGComplexObjection:
    'Esclarecer dentro da capacidade comercial; se exigir decisão especial, abrir aviso.',
};

function formatDateTime(val: LeadDecisionLog['createdAt']): string {
  const ms = toTimestampMs(val);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function LeadConfigDrawer({
  leadId,
  phone,
  leadName,
  companyName,
  initialTab = 'budget',
  onClose,
  onSaved,
}: LeadConfigDrawerProps) {
  const [activeSubTab, setActiveSubTab] = useState<'budget' | 'history'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [interestedService, setInterestedService] = useState('Site Profissional');
  const [standardPrice, setStandardPrice] = useState<string>('0');
  const [minAuthorizedBudget, setMinAuthorizedBudget] = useState<string>('0');
  const [maxAuthorizedBudget, setMaxAuthorizedBudget] = useState<string>('0');
  const [maxDiscountPercent, setMaxDiscountPercent] = useState<string>('0');
  const [authorizedPaymentTerms, setAuthorizedPaymentTerms] = useState('PIX ou Cartão');
  const [installmentLimit, setInstallmentLimit] = useState('Até 3x sem juros');
  const [allowNegotiation, setAllowNegotiation] = useState(false);
  const [requireHumanApprovalForDiscount, setRequireHumanApprovalForDiscount] = useState(true);
  const [commercialNotes, setCommercialNotes] = useState('');
  const [closingStrategy, setClosingStrategy] = useState<ClosingStrategyConfig>(DEFAULT_STRATEGY);

  const [decisionLogs, setDecisionLogs] = useState<LeadDecisionLog[]>([]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setErrorMsg('');
      try {
        const targetId = leadId ? encodeURIComponent(leadId) : 'by-phone';
        const res = await apiFetch<{
          ok: boolean;
          config: LeadAIConfig;
          logs: LeadDecisionLog[];
        }>(`/api/saas/leads/${targetId}/ai-config?phone=${encodeURIComponent(phone)}`);
        if (!mounted) return;
        if (res.config) {
          setInterestedService(res.config.interestedService || 'Site Profissional');
          setStandardPrice(String(res.config.standardPrice ?? 0));
          setMinAuthorizedBudget(String(res.config.minAuthorizedBudget ?? 0));
          setMaxAuthorizedBudget(String(res.config.maxAuthorizedBudget ?? 0));
          setMaxDiscountPercent(String(res.config.maxDiscountPercent ?? 0));
          setAuthorizedPaymentTerms(res.config.authorizedPaymentTerms || 'PIX ou Cartão');
          setInstallmentLimit(res.config.installmentLimit || 'Até 3x sem juros');
          setAllowNegotiation(Boolean(res.config.allowNegotiation));
          setRequireHumanApprovalForDiscount(
            res.config.requireHumanApprovalForDiscount !== false
          );
          setCommercialNotes(res.config.commercialNotes || '');
          setClosingStrategy({
            ...DEFAULT_STRATEGY,
            ...(res.config.closingStrategy || {}),
          });
        }
        setDecisionLogs(res.logs || []);
      } catch (err) {
        if (mounted) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Erro ao carregar configurações do lead.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, [leadId, phone]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    setErrorMsg('');
    try {
      const targetId = leadId ? encodeURIComponent(leadId) : 'by-phone';
      const res = await apiFetch<{
        ok: boolean;
        config: LeadAIConfig;
        logs: LeadDecisionLog[];
      }>(`/api/saas/leads/${targetId}/ai-config`, {
        method: 'PUT',
        body: JSON.stringify({
          leadId,
          phone,
          interestedService: interestedService.trim() || 'Site Profissional',
          standardPrice: Number(standardPrice || 0),
          minAuthorizedBudget: Number(minAuthorizedBudget || 0),
          maxAuthorizedBudget: Number(maxAuthorizedBudget || 0),
          maxDiscountPercent: Math.min(100, Math.max(0, Number(maxDiscountPercent || 0))),
          authorizedPaymentTerms: authorizedPaymentTerms.trim(),
          installmentLimit: installmentLimit.trim(),
          allowNegotiation,
          requireHumanApprovalForDiscount,
          commercialNotes: commercialNotes.trim(),
          closingStrategy,
        }),
      });
      if (res.logs) setDecisionLogs(res.logs);
      setFeedback('Orçamento e estratégia de fechamento salvos para este lead.');
      if (res.config && onSaved) {
        onSaved(res.config, res.logs || []);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar configuração do lead.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-[#090D16]/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Configurações do Lead ${companyName || leadName}`}
        className="relative z-10 w-full max-w-2xl h-[100dvh] bg-[#F3F4F6] dark:bg-[#0A0F1A] border-l border-[#E2E5EB] dark:border-slate-800 flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="border-b border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] text-[#16A34A] dark:border-slate-700 dark:bg-[#0D1321] dark:text-emerald-400 shrink-0">
              <Sliders className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold text-[#090D16] dark:text-white truncate">
                Configurações do Lead — {companyName || leadName}
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400 font-mono truncate">
                {leadName} · {formatPhoneDisplay(phone)}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar configurações"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] text-[#64748B] hover:bg-[#F3F4F6] hover:text-[#090D16] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Subtabs */}
        <div className="border-b border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] px-4 sm:px-6 flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveSubTab('budget')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap -mb-px ${
              activeSubTab === 'budget'
                ? 'border-[#16A34A] text-[#090D16] dark:text-white'
                : 'border-transparent text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <DollarSign className="h-4 w-4" aria-hidden="true" />
            <span>Orçamento e Fechamento</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap -mb-px tabular-nums ${
              activeSubTab === 'history'
                ? 'border-[#16A34A] text-[#090D16] dark:text-white'
                : 'border-transparent text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Histórico de Decisões ({decisionLogs.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5">
          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

          {feedback && (
            <Alert
              variant="success"
              icon={<CheckCircle2 className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
            >
              {feedback}
            </Alert>
          )}

          {loading ? (
            <p className="text-xs text-[#64748B] dark:text-slate-400 py-8 text-center">
              Carregando configurações comerciais do lead...
            </p>
          ) : activeSubTab === 'budget' ? (
            <form onSubmit={handleSave} className="space-y-6">
              {/* 1. Orçamento do Lead */}
              <div className="rounded-[12px] border border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-4">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#090D16] dark:text-white">
                    1. Orçamento do Lead (Limites Individuais)
                  </h4>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                    O agente sempre consulta estas configurações antes de informar valores ou condições e nunca ultrapassa estes limites.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <Input
                      label="Serviço de interesse"
                      type="text"
                      value={interestedService}
                      onChange={(e) => setInterestedService(e.target.value)}
                      placeholder="Ex: Site Profissional + SEO Local"
                    />
                  </div>

                  <Input
                    label="Valor padrão (R$)"
                    type="number"
                    min={0}
                    step="0.01"
                    value={standardPrice}
                    onChange={(e) => setStandardPrice(e.target.value)}
                  />

                  <Input
                    label="Desconto máximo permitido (%)"
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={maxDiscountPercent}
                    onChange={(e) => setMaxDiscountPercent(e.target.value)}
                  />

                  <Input
                    label="Orçamento mínimo autorizado (R$)"
                    type="number"
                    min={0}
                    step="0.01"
                    value={minAuthorizedBudget}
                    onChange={(e) => setMinAuthorizedBudget(e.target.value)}
                  />

                  <Input
                    label="Orçamento máximo autorizado (R$)"
                    type="number"
                    min={0}
                    step="0.01"
                    value={maxAuthorizedBudget}
                    onChange={(e) => setMaxAuthorizedBudget(e.target.value)}
                  />

                  <Input
                    label="Condições de pagamento autorizadas"
                    type="text"
                    value={authorizedPaymentTerms}
                    onChange={(e) => setAuthorizedPaymentTerms(e.target.value)}
                    placeholder="Ex: PIX à vista ou Cartão de crédito"
                  />

                  <Input
                    label="Limite de parcelamento"
                    type="text"
                    value={installmentLimit}
                    onChange={(e) => setInstallmentLimit(e.target.value)}
                    placeholder="Ex: Até 3x sem juros"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <label className="flex items-start gap-2.5 rounded-[10px] border border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowNegotiation}
                      onChange={(e) => setAllowNegotiation(e.target.checked)}
                      className="mt-0.5 accent-[#16A34A]"
                    />
                    <span className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">
                      <strong className="block text-[#090D16] dark:text-white">
                        Permitir negociação pelo agente
                      </strong>
                      Permite ajustar proposta dentro do orçamento mínimo/máximo configurado.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-[10px] border border-[#E2E5EB] dark:border-slate-800 bg-[#F8F9FB] dark:bg-[#0D1321] p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireHumanApprovalForDiscount}
                      onChange={(e) => setRequireHumanApprovalForDiscount(e.target.checked)}
                      className="mt-0.5 accent-[#16A34A]"
                    />
                    <span className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">
                      <strong className="block text-[#090D16] dark:text-white">
                        Exigir aprovação humana p/ desconto
                      </strong>
                      Sempre gera aviso antes de conceder qualquer desconto ao lead.
                    </span>
                  </label>
                </div>

                <Textarea
                  label="Observações comerciais do lead"
                  rows={2}
                  value={commercialNotes}
                  onChange={(e) => setCommercialNotes(e.target.value)}
                  placeholder="Ex: Cliente quer entrega em 10 dias; não incluir tráfego pago neste orçamento."
                />
              </div>

              {/* 2. Estratégia de Fechamento */}
              <div className="rounded-[12px] border border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] p-5 space-y-4">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#090D16] dark:text-white">
                    2. Estratégia de Fechamento & Situações (A–G)
                  </h4>
                  <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
                    Defina como o agente deve conduzir preços, descontos e momentos de decisão comercial.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`rounded-[10px] border p-3.5 cursor-pointer space-y-1 transition-colors ${
                      closingStrategy.priceDisclosureMode === 'alert_before_price'
                        ? 'border-[#16A34A] bg-[#DCFCE7]/50 dark:border-emerald-600 dark:bg-emerald-950/30'
                        : 'border-[#E2E5EB] bg-[#F8F9FB] dark:border-slate-800 dark:bg-[#0D1321]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="priceDisclosureMode"
                        checked={closingStrategy.priceDisclosureMode === 'alert_before_price'}
                        onChange={() =>
                          setClosingStrategy((prev) => ({
                            ...prev,
                            priceDisclosureMode: 'alert_before_price',
                          }))
                        }
                        className="accent-[#16A34A]"
                      />
                      <span className="text-xs font-bold text-[#090D16] dark:text-white">
                        Avisar antes de informar preço
                      </span>
                    </div>
                    <p className="text-[11px] text-[#475569] dark:text-slate-400 pl-5">
                      Padrão seguro: a IA nunca cita preço e gera aviso para você autorizar ou assumir.
                    </p>
                  </label>

                  <label
                    className={`rounded-[10px] border p-3.5 cursor-pointer space-y-1 transition-colors ${
                      closingStrategy.priceDisclosureMode === 'present_configured_price'
                        ? 'border-[#16A34A] bg-[#DCFCE7]/50 dark:border-emerald-600 dark:bg-emerald-950/30'
                        : 'border-[#E2E5EB] bg-[#F8F9FB] dark:border-slate-800 dark:bg-[#0D1321]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="priceDisclosureMode"
                        checked={closingStrategy.priceDisclosureMode === 'present_configured_price'}
                        onChange={() =>
                          setClosingStrategy((prev) => ({
                            ...prev,
                            priceDisclosureMode: 'present_configured_price',
                          }))
                        }
                        className="accent-[#16A34A]"
                      />
                      <span className="text-xs font-bold text-[#090D16] dark:text-white">
                        Apresentar preço configurado
                      </span>
                    </div>
                    <p className="text-[11px] text-[#475569] dark:text-slate-400 pl-5">
                      A IA pode apresentar apenas o valor padrão e condições autorizadas acima.
                    </p>
                  </label>
                </div>

                {closingStrategy.priceDisclosureMode === 'present_configured_price' &&
                  Number(standardPrice || 0) <= 0 && (
                    <Alert
                      variant="warning"
                      icon={<ShieldAlert className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
                    >
                      Informe um Valor padrão maior que R$ 0 acima para que a IA possa apresentar o preço configurado.
                    </Alert>
                  )}

                <div className="space-y-3 pt-1">
                  {[
                    {
                      key: 'situationAInterest' as const,
                      label: 'Situação A — Cliente demonstrou interesse sem fechar',
                    },
                    {
                      key: 'situationBPriceInquiry' as const,
                      label: 'Situação B — Cliente perguntou preço / orçamento',
                    },
                    {
                      key: 'situationCDiscountRequest' as const,
                      label: 'Situação C — Cliente pediu desconto',
                    },
                    {
                      key: 'situationDPaymentNegotiation' as const,
                      label: 'Situação D — Cliente pediu condição de pagamento específica',
                    },
                    {
                      key: 'situationEReadyToClose' as const,
                      label: 'Situação E — Cliente está pronto para fechar',
                    },
                    {
                      key: 'situationFSpecialCondition' as const,
                      label: 'Situação F — Cliente pediu condição fora do padrão',
                    },
                    {
                      key: 'situationGComplexObjection' as const,
                      label: 'Situação G — Cliente apresentou objeção complexa',
                    },
                  ].map((item) => (
                    <Input
                      key={item.key}
                      label={item.label}
                      type="text"
                      value={closingStrategy[item.key]}
                      onChange={(e) =>
                        setClosingStrategy((prev) => ({
                          ...prev,
                          [item.key]: e.target.value,
                        }))
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <Button variant="secondary" onClick={onClose}>
                  Fechar
                </Button>
                <Button type="submit" variant="primary" disabled={saving}>
                  <Save className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                  <span>{saving ? 'Salvando...' : 'Salvar Orçamento e Estratégia'}</span>
                </Button>
              </div>
            </form>
          ) : (
            <div className="rounded-[12px] border border-[#E2E5EB] dark:border-slate-800 bg-white dark:bg-[#101726] overflow-hidden">
              {decisionLogs.length === 0 ? (
                <EmptyState
                  icon={<Clock className="h-6 w-6 stroke-[1.75]" aria-hidden="true" />}
                  title="Nenhuma decisão registrada ainda"
                  description="Avisos, autorizações, pausas, assunções humanas e atualizações de orçamento deste lead aparecerão aqui em ordem cronológica."
                />
              ) : (
                <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
                  {decisionLogs.map((log) => (
                    <div key={log.id} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#090D16] dark:text-white">
                          {log.title}
                        </span>
                        <span className="font-mono text-[11px] text-[#64748B] dark:text-slate-400 tabular-nums shrink-0">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                      {log.description && (
                        <p className="text-xs text-[#475569] dark:text-slate-300 leading-relaxed">
                          {log.description}
                        </p>
                      )}
                      <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                        Responsável: <strong className="text-[#090D16] dark:text-slate-200">{log.actorName || 'Sistema'}</strong> · Evento:{' '}
                        <span className="font-mono">{log.eventType}</span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
