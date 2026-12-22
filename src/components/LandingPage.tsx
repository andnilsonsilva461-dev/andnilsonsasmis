import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Dices,
  ExternalLink,
  LockKeyhole,
  Mail,
  MapPin,
  MessageSquare,
  QrCode,
  Send,
  ShieldCheck,
  Users,
  Workflow,
} from 'lucide-react';
import { resolveApiUrl } from '../lib/apiClient';
import type { SaaSPlanId } from '../lib/plans';
import { Alert, Badge, Button, Card, Input, Textarea } from './ui';

interface LandingPageProps {
  onSignIn: () => Promise<void>;
  authLoading: boolean;
  authError: string;
}

interface DemoProspect {
  id: string;
  businessName: string;
  category: string;
  phoneDisplay: string;
  city: string;
  variations: string[];
  sampleReply: string;
  autoReply: string;
}

interface SubmittedRegistration {
  fullName: string;
  email: string;
  whatsapp: string;
  companyName: string;
  requestedPlan: SaaSPlanId;
  notes: string;
  ownerEmail: string;
  notifiedChannels: string[];
  alreadyApproved?: boolean;
}

const DEFAULT_OWNER_EMAIL = 'andnilsoncorporativopg@gmail.com';

const DEMO_PROSPECTS: DemoProspect[] = [
  {
    id: 'clinica',
    businessName: 'Clínica Odontológica Sorriso Prime',
    category: 'Odontologia Estética',
    phoneDisplay: '(11) 99412-8830',
    city: 'São Paulo · SP',
    variations: [
      'Bom dia, equipe da Clínica Odontológica Sorriso Prime! Vi o perfil de vocês no Google Maps e notei ótimo fluxo de avaliações. Como vocês estão captando novos pacientes particulares hoje?',
      'Olá! Tudo bem com o pessoal da Clínica Odontológica Sorriso Prime? Encontrei vocês pelo Maps aqui em São Paulo e separei uma ideia rápida para lotar a agenda de implantes.',
      'Oi, equipe da Clínica Odontológica Sorriso Prime! Trabalhamos com automação comercial para clínicas e queríamos mostrar como responder pacientes em menos de 10 segundos.',
    ],
    sampleReply: 'Quanto custa para implementar aqui na clínica?',
    autoReply:
      'Excelente pergunta, Clínica Odontológica Sorriso Prime! Nosso plano Pro já libera até 3 números conectados e 15 fluxos automáticos. Posso te mandar os horários de demonstração?',
  },
  {
    id: 'imobiliaria',
    businessName: 'Construtora & Imobiliária Horizonte Sul',
    category: 'Mercado Imobiliário',
    phoneDisplay: '(41) 98755-4190',
    city: 'Curitiba · PR',
    variations: [
      'Boa tarde, time da Construtora & Imobiliária Horizonte Sul! Vi os empreendimentos de vocês no Google Maps e preparei um fluxo de WhatsApp para reativar leads antigos sem bloqueio.',
      'Olá, Construtora & Imobiliária Horizonte Sul! Vocês já usam rodízio de chips e sorteio de mensagens para abordar proprietários e compradores em Curitiba?',
      'Tudo bem, Construtora & Imobiliária Horizonte Sul? Conectamos seu atendimento comercial direto no WhatsApp com follow-up automático se o cliente demorar para responder.',
    ],
    sampleReply: 'Tenho interesse, como funciona o anti-bloqueio?',
    autoReply:
      'Funciona com sorteio de até 10 variações sem repetir, simulação de digitação humana e pausas automáticas em lote. Quer ativar sua conta agora no Plano Pro?',
  },
  {
    id: 'autocenter',
    businessName: 'Auto Center Paulista Premium',
    category: 'Serviços Automotivos',
    phoneDisplay: '(31) 99204-7715',
    city: 'Belo Horizonte · MG',
    variations: [
      'Olá, equipe da Auto Center Paulista Premium! Localizei a oficina de vocês no Google Maps e queria apresentar uma forma prática de lembrar clientes de revisão preventiva no WhatsApp.',
      'Bom dia, Auto Center Paulista Premium! Com nossa cadência inteligente, vocês importam sua lista de clientes em CSV e disparam lembretes personalizados sem parecer robô.',
      'Oi, time da Auto Center Paulista Premium! Posso mostrar em 2 minutos como outras oficinas em BH estão dobrando o retorno de orçamentos pelo WhatsApp?',
    ],
    sampleReply: 'Sim, pode mandar detalhes!',
    autoReply:
      'Perfeito, Auto Center Paulista Premium! Acabei de marcar seu contato como Qualificado no funil e liberar o acesso ao painel de demonstração.',
  },
];

export function LandingPage({ onSignIn, authLoading, authError }: LandingPageProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [mapsImgFailed, setMapsImgFailed] = useState(false);
  const [flowImgFailed, setFlowImgFailed] = useState(false);

  const [selectedDemoId, setSelectedDemoId] = useState<string>(DEMO_PROSPECTS[0].id);
  const [variationIndex, setVariationIndex] = useState<number>(0);
  const [showSimulatedReply, setShowSimulatedReply] = useState<boolean>(true);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [requestedPlan, setRequestedPlan] = useState<SaaSPlanId>('pro');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submitted, setSubmitted] = useState<SubmittedRegistration | null>(null);

  const activeDemo =
    DEMO_PROSPECTS.find((d) => d.id === selectedDemoId) || DEMO_PROSPECTS[0];
  const activeMessage =
    activeDemo.variations[variationIndex % activeDemo.variations.length];

  function handleNextVariation() {
    setVariationIndex((prev) => (prev + 1) % activeDemo.variations.length);
  }

  function jumpToRegistration(plan?: SaaSPlanId) {
    if (plan) {
      setRequestedPlan(plan);
    }
    const target = document.getElementById('cadastro');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function handleSubmitRegistration(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      const res = await fetch(resolveApiUrl('/api/public/registrations'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          whatsapp,
          companyName,
          requestedPlan,
          notes,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        ownerEmail?: string;
        notifiedChannels?: string[];
        alreadyApproved?: boolean;
      };
      if (!res.ok || json.ok === false) {
        throw new Error(json.error || 'Não foi possível enviar seu cadastro.');
      }

      setSubmitted({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        whatsapp: whatsapp.trim(),
        companyName: companyName.trim(),
        requestedPlan,
        notes: notes.trim(),
        ownerEmail: json.ownerEmail || DEFAULT_OWNER_EMAIL,
        notifiedChannels: json.notifiedChannels || ['painel_admin'],
        alreadyApproved: Boolean(json.alreadyApproved),
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao enviar cadastro.');
    } finally {
      setSubmitting(false);
    }
  }

  function buildMailtoHref(reg: SubmittedRegistration): string {
    const subject = encodeURIComponent(
      `Novo Cadastro Outvance — ${reg.fullName} (${reg.companyName})`
    );
    const body = encodeURIComponent(
      [
        'Solicitação de acesso ao painel Outvance:',
        `Nome completo: ${reg.fullName}`,
        `E-mail Google: ${reg.email}`,
        `WhatsApp: ${reg.whatsapp}`,
        `Empresa / Agência: ${reg.companyName}`,
        `Plano desejado: ${reg.requestedPlan === 'escala' ? 'Escala (R$ 349/mês)' : 'Pro (R$ 149/mês)'}`,
        reg.notes ? `Observações: ${reg.notes}` : '',
      ]
        .filter(Boolean)
        .join('\n')
    );
    return `mailto:${reg.ownerEmail}?subject=${subject}&body=${body}`;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#101828]">
      {/* Strict 3-Zone 56px Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#EAECF0] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-8 px-6">
          {/* Zone 1: Single-line Brand wordmark */}
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-[#101828] whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/outvance_2f0c123e.jpeg"
              alt="Outvance"
              referrerPolicy="no-referrer"
              className="h-7 w-7 rounded-[6px] object-cover border border-[#EAECF0] shrink-0"
            />
            <span>Outvance</span>
          </a>

          {/* Zone 2: 5 single-line text nav links */}
          <nav
            aria-label="Navegação da página"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#475467]"
          >
            <a
              href="#como-funciona"
              className="hover:text-[#101828] hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Como funciona
            </a>
            <a
              href="#simulador"
              className="hover:text-[#101828] hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Simulador
            </a>
            <a
              href="#recursos"
              className="hover:text-[#101828] hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Recursos
            </a>
            <a
              href="#planos"
              className="hover:text-[#101828] hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Planos
            </a>
            <a
              href="#cadastro"
              className="hover:text-[#101828] hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Cadastro
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onSignIn}
              disabled={authLoading}
              className="whitespace-nowrap shrink-0"
            >
              {authLoading ? 'Conectando...' : 'Entrar com Google'}
            </Button>
          </div>
        </div>
      </header>

      {/* Architectural Light Silver-Paper Hero */}
      <section id="top" className="border-b border-[#EAECF0] bg-white">
        <div className="mx-auto max-w-[1200px] px-6 py-14 md:py-20 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#475467]">
                  <span className="font-semibold text-[#16A34A]">Prospecção B2B via WhatsApp</span>
                  <span aria-hidden="true">·</span>
                  <span>Acesso privado sob aprovação</span>
                </div>

                <h1
                  className="font-display font-bold tracking-tight text-[#101828] leading-[1.06] [text-wrap:balance]"
                  style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.25rem)' }}
                >
                  Prospecção no WhatsApp com sorteio anti-ban, Google Maps e agente 24/7
                </h1>

                <p className="text-base sm:text-[17px] text-[#475467] leading-relaxed max-w-[56ch]">
                  Importe empresas do Google Maps, sorteie até 10 variações reais de mensagem para preservar seus chips e conduza negociações pelo Inbox e agentes de IA em um único workspace.
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="primary"
                    size="lg"
                    onClick={() => jumpToRegistration()}
                  >
                    <span>Solicitar Cadastro de Acesso</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>

                  <a
                    href="#simulador"
                    className="inline-flex h-11 items-center rounded-[8px] border border-[#EAECF0] bg-white px-5 text-sm font-medium text-[#101828] hover:bg-[#F9FAFB] transition-colors duration-150 whitespace-nowrap shrink-0"
                  >
                    Ver simulador interativo
                  </a>
                </div>

                {authError && <Alert variant="error">{authError}</Alert>}

                <p className="text-xs text-[#667085]">
                  Já teve seu cadastro aprovado? Clique em{' '}
                  <button
                    type="button"
                    onClick={onSignIn}
                    disabled={authLoading}
                    className="text-[#16A34A] font-semibold underline underline-offset-2 hover:text-[#15803D] cursor-pointer"
                  >
                    Entrar com Google
                  </button>{' '}
                  no topo para abrir seu painel.
                </p>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[340px] overflow-hidden rounded-[12px] border border-[#EAECF0] bg-[#0B0F17]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_3d_cadence_hub_1794837311650.jpg"
                    alt="Central de conexão WhatsApp por QR Code e métricas em tempo real da Outvance"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[340px] flex-col items-center justify-center bg-[#0B0F17] p-8 text-center">
                    <div className="flex h-14 w-14 items-center justify-center rounded-[10px] border border-slate-800 bg-[#111622] text-[#16A34A] mb-3">
                      <QrCode className="h-8 w-8" aria-hidden="true" />
                    </div>
                    <p className="font-display text-lg font-bold text-white">
                      Central Multi-Device Outvance
                    </p>
                    <p className="mt-1 text-sm text-slate-300 max-w-sm">
                      Motor Baileys nativo e gateway REST integrados em painel único.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Unified Full-Width 4-Cell Quantified Strip */}
          <div className="rounded-[12px] border border-[#EAECF0] bg-[#F9FAFB] overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#EAECF0]">
            <div className="p-5 space-y-1">
              <p className="font-display text-2xl font-bold text-[#101828] tabular-nums">
                Até 10 chips
              </p>
              <p className="text-sm font-semibold text-[#101828]">Conexões simultâneas</p>
              <p className="text-xs text-[#667085]">
                Rodízio automático entre aparelhos conectados no servidor.
              </p>
            </div>

            <div className="p-5 space-y-1">
              <p className="font-display text-2xl font-bold text-[#16A34A] tabular-nums">
                Fila contínua
              </p>
              <p className="text-sm font-semibold text-[#101828]">Cadência inteligente</p>
              <p className="text-xs text-[#667085]">
                Pausas em lote, intervalos randômicos, retentativas e digitação simulada.
              </p>
            </div>

            <div className="p-5 space-y-1">
              <p className="font-display text-2xl font-bold text-[#2563EB] tabular-nums">
                10 variações
              </p>
              <p className="text-sm font-semibold text-[#101828]">Sorteio anti-bloqueio</p>
              <p className="text-xs text-[#667085]">
                Baralho sem repetição + Spintax para textos únicos por lead.
              </p>
            </div>

            <div className="p-5 space-y-1">
              <p className="font-display text-2xl font-bold text-[#7C3AED] tabular-nums">
                24/7 no Inbox
              </p>
              <p className="text-sm font-semibold text-[#101828]">Follow-up automático</p>
              <p className="text-xs text-[#667085]">
                Gatilhos por palavra-chave, contexto ou tempo sem resposta.
              </p>
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-[1200px] px-6 py-16 md:py-20 space-y-20">
        {/* 01 / 02 / 03 Architectural Workflow Matrix */}
        <section id="como-funciona" className="space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#16A34A]">
              Arquitetura operacional
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101828] [text-wrap:balance]">
              Da leitura do QR Code à reunião marcada em 3 etapas diretas
            </h2>
            <p className="text-sm sm:text-base text-[#475467]">
              Painel construído para conduzir campanhas completas sem planilhas desconectadas nem rotinas manuais repetitivas.
            </p>
          </div>

          <div className="rounded-[12px] border border-[#EAECF0] bg-white overflow-hidden grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECF0]">
            <div className="p-6 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[#16A34A] tabular-nums">
                  01 · Conexão Multi-Device
                </span>
                <QrCode className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#101828]">
                Pareamento instantâneo por QR Code
              </h3>
              <p className="text-sm text-[#475467] leading-relaxed">
                Conecte seu WhatsApp em segundos pelo motor nativo Baileys ou integre sua Evolution API v2, WPPConnect ou Z-API.
              </p>
            </div>

            <div className="p-6 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
                  02 · Captação Google Maps
                </span>
                <Users className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#101828]">
                Importação Instant Data Scraper
              </h3>
              <p className="text-sm text-[#475467] leading-relaxed">
                Suba o CSV do Google Maps com nome da empresa, telefone e link do mapa preservados. Exporte sua base filtrada quando quiser.
              </p>
            </div>

            <div className="p-6 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[#7C3AED] tabular-nums">
                  03 · Escala Anti-Ban
                </span>
                <Send className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-[#101828]">
                Sorteio, digitação e follow-up
              </h3>
              <p className="text-sm text-[#475467] leading-relaxed">
                O motor sorteia variações de texto sem repetir, simula digitação humana e aciona o agente ou regra quando o lead responde.
              </p>
            </div>
          </div>
        </section>

        {/* Interactive Obsidian Navy Prospecting Simulator */}
        <section
          id="simulador"
          className="rounded-[12px] border border-slate-800 bg-[#0B0F17] p-6 sm:p-10 text-white"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-emerald-400">
                  Simulador interativo ao vivo
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                  Veja como cada empresa do Google Maps recebe uma abordagem única
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Selecione um segmento abaixo, sorteie variações de texto e teste a resposta automática do sistema antes de solicitar seu cadastro.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-400">
                  1. Escolha um lead extraído do Google Maps
                </p>
                <div className="flex flex-col gap-2">
                  {DEMO_PROSPECTS.map((demo) => {
                    const isSelected = demo.id === activeDemo.id;
                    return (
                      <button
                        key={demo.id}
                        type="button"
                        onClick={() => {
                          setSelectedDemoId(demo.id);
                          setVariationIndex(0);
                        }}
                        className={`w-full rounded-[10px] border px-4 py-3 text-left transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-[#16A34A] bg-[#16A34A]/15 text-white'
                            : 'border-slate-800 bg-[#111622] text-slate-300 hover:border-slate-600 hover:text-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{demo.businessName}</p>
                          <p className="text-xs truncate text-slate-400">
                            {demo.category} · {demo.city}
                          </p>
                        </div>
                        <MapPin
                          className={`h-4 w-4 shrink-0 ${
                            isSelected ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" variant="primary" onClick={handleNextVariation}>
                  <Dices className="h-4 w-4" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    Sortear variação ({variationIndex + 1}/{activeDemo.variations.length})
                  </span>
                </Button>

                <button
                  type="button"
                  onClick={() => setShowSimulatedReply((prev) => !prev)}
                  className={`inline-flex h-10 items-center gap-2 rounded-[8px] border px-4 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    showSimulatedReply
                      ? 'border-emerald-500/50 bg-[#16A34A]/15 text-emerald-300'
                      : 'border-slate-700 bg-[#111622] text-slate-300 hover:text-white'
                  }`}
                >
                  <Workflow className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {showSimulatedReply ? 'Ocultar resposta automática' : 'Simular resposta do cliente'}
                  </span>
                </button>
              </div>
            </div>

            {/* Clean Chat Preview */}
            <div className="lg:col-span-7">
              <div className="rounded-[12px] border border-slate-800 bg-[#111622] overflow-hidden">
                <div className="border-b border-slate-800 bg-[#0E131D] px-5 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {activeDemo.businessName}
                    </p>
                    <p className="font-mono text-xs text-slate-400">
                      {activeDemo.phoneDisplay} · Nome completo via Google Maps
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 whitespace-nowrap shrink-0">
                    <MapPin className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    <span>Google Maps</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </span>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                  <div className="ml-auto max-w-[88%] rounded-[10px] border border-[#16A34A]/40 bg-[#16A34A]/15 px-4 py-3 text-sm text-white space-y-1.5">
                    <p className="font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                      Disparo sorteado · Variação #{variationIndex + 1} de {activeDemo.variations.length}
                    </p>
                    <p className="leading-relaxed">{activeMessage}</p>
                  </div>

                  {showSimulatedReply && (
                    <>
                      <div className="mr-auto max-w-[80%] rounded-[10px] border border-slate-700 bg-[#0E131D] px-4 py-3 text-sm text-slate-100 space-y-1">
                        <p className="text-[11px] font-semibold text-slate-400">
                          Cliente respondeu
                        </p>
                        <p>{activeDemo.sampleReply}</p>
                      </div>

                      <div className="ml-auto max-w-[88%] rounded-[10px] border border-[#16A34A]/40 bg-[#16A34A]/15 px-4 py-3 text-sm text-white space-y-1.5">
                        <p className="text-[11px] font-semibold text-emerald-300">
                          Automatização disparada em 5s · Palavra-chave detectada
                        </p>
                        <p className="leading-relaxed">{activeDemo.autoReply}</p>
                      </div>
                    </>
                  )}
                </div>

                <div className="border-t border-slate-800 bg-[#0E131D] px-5 py-3 flex items-center justify-between gap-3 text-xs text-slate-400">
                  <span className="flex items-center gap-2 truncate">
                    <MessageSquare className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      Simulação de digitação humana ativa antes do envio
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToRegistration()}
                    className="text-emerald-400 font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Solicitar meu acesso
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Asymmetric 7/5 Bento Grid of Capabilities */}
        <section id="recursos" className="space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#16A34A]">
              Engenharia e produtividade
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101828] [text-wrap:balance]">
              Tudo que um time comercial precisa em um painel único
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <Card padding="none" className="lg:col-span-7 overflow-hidden flex flex-col justify-between">
              <div className="p-6 sm:p-7 space-y-2">
                <p className="text-xs font-medium text-[#2563EB]">
                  Google Maps · Instant Data Scraper · CSV
                </p>
                <h3 className="font-display text-xl font-bold text-[#101828]">
                  Importação inteligente de leads do Google Maps e CRM com funil
                </h3>
                <p className="text-sm text-[#475467] leading-relaxed">
                  Suba arquivos CSV extraídos direto do Google Maps preservando nome completo da empresa, WhatsApp e link do mapa. Filtre por estágio e exporte a base completa ou filtrada em 1 clique.
                </p>
              </div>
              <div className="h-64 sm:h-72 border-t border-[#EAECF0] bg-[#F9FAFB] overflow-hidden">
                {!mapsImgFailed ? (
                  <img
                    src="/src/assets/images/bento_3d_maps_leads_1794837312094.jpg"
                    alt="Visualização de pinos do Google Maps convertendo em cartões de leads organizados no CRM"
                    referrerPolicy="no-referrer"
                    onError={() => setMapsImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-[#F9FAFB] p-6 text-center">
                    <MapPin className="h-6 w-6 text-[#2563EB] mr-2" aria-hidden="true" />
                    <span className="font-semibold text-[#101828]">
                      Leads do Google Maps organizados no CRM
                    </span>
                  </div>
                )}
              </div>
            </Card>

            <Card padding="none" className="lg:col-span-5 overflow-hidden flex flex-col justify-between">
              <div className="p-6 sm:p-7 space-y-2">
                <p className="text-xs font-medium text-[#7C3AED]">
                  Respostas, Inbox ao vivo e Print por IA
                </p>
                <h3 className="font-display text-xl font-bold text-[#101828]">
                  Agentes IA na conversa ou por print de tela
                </h3>
                <p className="text-sm text-[#475467] leading-relaxed">
                  Coloque um agente para atender direto no WhatsApp conectado com limite de orçamento ou envie o print da conversa se o celular cair e receba a resposta pronta.
                </p>
              </div>
              <div className="h-64 sm:h-72 border-t border-[#EAECF0] bg-[#F9FAFB] overflow-hidden">
                {!flowImgFailed ? (
                  <img
                    src="/src/assets/images/bento_3d_automation_flow_1794837312099.jpg"
                    alt="Fluxo de automações inteligentes conectando gatilhos e condições"
                    referrerPolicy="no-referrer"
                    onError={() => setFlowImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center bg-[#F9FAFB] p-6 text-center">
                    <Workflow className="h-6 w-6 text-[#7C3AED] mr-2" aria-hidden="true" />
                    <span className="font-semibold text-[#101828]">
                      Motor de Automatização Outvance
                    </span>
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Supported Engines Table */}
          <Card padding="none" className="overflow-hidden grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-5 p-6 sm:p-8 bg-[#0B0F17] text-white flex flex-col justify-center space-y-3">
              <p className="text-xs font-semibold text-emerald-400">
                Compatibilidade multi-motor
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-bold">
                Use o motor nativo ou conecte seu próprio servidor
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Total liberdade de infraestrutura: pareie direto no painel com Baileys ou plugue sua Evolution API v2, WPPConnect ou Z-API.
              </p>
            </div>
            <div className="lg:col-span-7 overflow-x-auto bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-xs font-semibold text-[#475467]">
                    <th className="px-5 py-3.5">Motor / Gateway</th>
                    <th className="px-5 py-3.5">Autenticação</th>
                    <th className="px-5 py-3.5">Infraestrutura</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECF0] text-sm">
                  <tr className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3.5 font-semibold text-[#101828]">
                      Baileys Multi-Device
                    </td>
                    <td className="px-5 py-3.5 text-[#475467]">
                      QR Code · Código 8 dígitos
                    </td>
                    <td className="px-5 py-3.5 text-[#16A34A] font-semibold">
                      Integrado no servidor
                    </td>
                  </tr>
                  <tr className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3.5 font-semibold text-[#101828]">
                      Evolution API v2
                    </td>
                    <td className="px-5 py-3.5 text-[#475467]">API Key + Webhook</td>
                    <td className="px-5 py-3.5 text-[#475467] font-medium">
                      VPS / Docker próprio
                    </td>
                  </tr>
                  <tr className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3.5 font-semibold text-[#101828]">
                      WPPConnect Server
                    </td>
                    <td className="px-5 py-3.5 text-[#475467]">
                      Bearer Token + QR Base64
                    </td>
                    <td className="px-5 py-3.5 text-[#475467]">
                      Servidor Node externo
                    </td>
                  </tr>
                  <tr className="hover:bg-[#F9FAFB]">
                    <td className="px-5 py-3.5 font-semibold text-[#101828]">Z-API</td>
                    <td className="px-5 py-3.5 text-[#475467]">
                      Instance ID + Client-Token
                    </td>
                    <td className="px-5 py-3.5 text-[#475467] font-medium">
                      Gateway gerenciado
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </Card>
        </section>

        {/* Paid Plans Comparison */}
        <section id="planos" className="space-y-8">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold text-[#16A34A]">
              Assinatura mensal sem fidelidade
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101828] [text-wrap:balance]">
              Escolha o plano ideal para o volume da sua operação
            </h2>
            <p className="text-sm sm:text-base text-[#475467]">
              Todos os planos passam por cadastro prévio e validação da equipe para manter a reputação e estabilidade dos envios.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card padding="lg" className="flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[#667085]">
                      Para empresas e SDRs individuais
                    </p>
                    <h3 className="font-display text-2xl font-bold text-[#101828] mt-1">
                      Plano Pro
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="font-display text-3xl font-bold text-[#101828] tabular-nums">
                      R$ 149
                    </span>
                    <span className="text-xs text-[#667085]">/mês</span>
                  </div>
                </div>

                <p className="text-sm text-[#475467]">
                  Liberação exclusiva do Disparador em massa no WhatsApp com proteção de chip e fila persistente contínua.
                </p>

                <ul className="space-y-2.5 border-t border-[#EAECF0] pt-4 text-sm text-[#475467]">
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Acesso exclusivo ao Disparador em massa</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Até 3 conexões WhatsApp simultâneas</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Até 5.000 leads no CRM com Google Maps</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Fila persistente contínua sem teto diário artificial</span>
                  </li>
                </ul>
              </div>

              <Button
                type="button"
                variant="carbon"
                size="lg"
                onClick={() => jumpToRegistration('pro')}
                className="w-full"
              >
                Solicitar cadastro no Plano Pro
              </Button>
            </Card>

            <Card
              padding="lg"
              className="border-[#16A36A] ring-1 ring-[#16A36A]/20 flex flex-col justify-between space-y-6"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-medium text-[#667085]">
                        Para assessorias e times comerciais
                      </p>
                      <Badge variant="green">Recomendado</Badge>
                    </div>
                    <h3 className="font-display text-2xl font-bold text-[#101828] mt-1">
                      Plano Escala
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="font-display text-3xl font-bold text-[#101828] tabular-nums">
                      R$ 349
                    </span>
                    <span className="text-xs text-[#667085]">/mês</span>
                  </div>
                </div>

                <p className="text-sm text-[#475467]">
                  Acesso completo ao Disparador + Agentes de IA vendedores, Inbox ao vivo, Automações e Responder por Print.
                </p>

                <ul className="space-y-2.5 border-t border-[#EAECF0] pt-4 text-sm text-[#475467]">
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Disparador + Agentes IA, Inbox e Funil Autônomo</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Até 10 conexões WhatsApp simultâneas</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Até 25.000 leads na base multi-tenant</span>
                  </li>
                  <li className="flex items-center gap-2.5">
                    <Check className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">Até 100 fluxos completos de automatização e Responder por Print</span>
                  </li>
                </ul>
              </div>

              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={() => jumpToRegistration('escala')}
                className="w-full"
              >
                Solicitar cadastro no Plano Escala
              </Button>
            </Card>
          </div>
        </section>

        {/* Split-Pane Access Registration Section */}
        <section
          id="cadastro"
          className="rounded-[12px] border border-[#EAECF0] bg-white p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-10"
        >
          <div className="lg:col-span-5 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#475467]">
              <LockKeyhole className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
              <span>Acesso exclusivo mediante aprovação</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#101828] [text-wrap:balance]">
              Faça seu cadastro para liberar o acesso ao painel
            </h2>
            <p className="text-sm text-[#475467] leading-relaxed">
              O painel Outvance não é aberto para visitantes aleatórios. Preencha os dados ao lado e sua solicitação será enviada imediatamente para a análise de{' '}
              <span className="font-semibold text-[#101828]">{DEFAULT_OWNER_EMAIL}</span>.
            </p>

            <div className="space-y-3 border-t border-[#EAECF0] pt-5 text-sm text-[#475467]">
              <div className="flex items-start gap-3">
                <span className="font-mono text-xs font-bold text-[#16A34A] tabular-nums mt-0.5">
                  01
                </span>
                <span>Envie seu cadastro com o mesmo e-mail Google que usará no login.</span>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-xs font-bold text-[#16A34A] tabular-nums mt-0.5">
                  02
                </span>
                <span>Sua ficha chega direto na fila administrativa do proprietário para validação.</span>
              </div>
              <div className="flex items-start gap-3">
                <span className="font-mono text-xs font-bold text-[#16A34A] tabular-nums mt-0.5">
                  03
                </span>
                <span>Após aprovado, entre com sua conta Google e acesse todas as ferramentas.</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            {submitted ? (
              <div className="rounded-[10px] border border-[#16A34A]/35 bg-[#DCFCE7]/30 p-6 sm:p-8 space-y-5">
                <div className="flex items-start gap-3.5">
                  <CheckCircle2
                    className="h-6 w-6 text-[#16A34A] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <h3 className="font-display text-xl font-bold text-[#101828]">
                      {submitted.alreadyApproved
                        ? 'Seu e-mail já está aprovado!'
                        : 'Cadastro enviado para aprovação!'}
                    </h3>
                    <p className="text-sm text-[#475467]">
                      {submitted.alreadyApproved
                        ? 'Você já possui acesso liberado. Clique abaixo para entrar com sua conta Google.'
                        : `Recebemos os dados de ${submitted.fullName} (${submitted.companyName}). O pedido já foi encaminhado para ${submitted.ownerEmail}.`}
                    </p>
                  </div>
                </div>

                <div className="rounded-[10px] border border-[#EAECF0] bg-white p-4 text-xs text-[#475467] space-y-1.5">
                  <p>
                    <span className="font-semibold text-[#101828]">E-mail cadastrado:</span>{' '}
                    <span className="font-mono">{submitted.email}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-[#101828]">WhatsApp:</span>{' '}
                    <span className="font-mono">{submitted.whatsapp}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-[#101828]">Plano escolhido:</span>{' '}
                    {submitted.requestedPlan === 'escala' ? 'Plano Escala' : 'Plano Pro'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="primary"
                    onClick={onSignIn}
                    disabled={authLoading}
                  >
                    <span>
                      {submitted.alreadyApproved
                        ? 'Entrar no Painel agora'
                        : 'Entrar com Google para acompanhar'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>

                  <a
                    href={buildMailtoHref(submitted)}
                    className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-[#EAECF0] bg-white px-4 text-sm font-medium text-[#101828] hover:bg-[#F9FAFB] transition-colors"
                  >
                    <Mail className="h-4 w-4 text-[#475467]" aria-hidden="true" />
                    <span>Enviar cópia por e-mail</span>
                  </a>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSubmitted(null)}
                  >
                    Enviar outro cadastro
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitRegistration} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    id="reg-fullname"
                    label="Nome completo"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex: Marcos Oliveira"
                  />

                  <Input
                    id="reg-email"
                    label="E-mail Google (usado para login)"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seuemail@gmail.com"
                  />

                  <Input
                    id="reg-whatsapp"
                    label="WhatsApp com DDD"
                    type="tel"
                    required
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(11) 99999-9999"
                  />

                  <Input
                    id="reg-company"
                    label="Empresa ou Agência"
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Nome da sua empresa"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#475467]">
                    Plano desejado
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setRequestedPlan('pro')}
                      className={`rounded-[10px] border px-4 py-3 text-left transition-colors duration-150 cursor-pointer ${
                        requestedPlan === 'pro'
                          ? 'border-[#16A36A] bg-[#ECFDF5]/60 text-[#101828]'
                          : 'border-[#EAECF0] bg-white text-[#475467] hover:border-slate-300'
                      }`}
                    >
                      <span className="block text-sm font-bold text-[#101828]">
                        Plano Pro · R$ 149/mês
                      </span>
                      <span className="block text-xs text-[#667085] tabular-nums">
                        3 chips · 5.000 leads · Fila contínua
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setRequestedPlan('escala')}
                      className={`rounded-[10px] border px-4 py-3 text-left transition-colors duration-150 cursor-pointer ${
                        requestedPlan === 'escala'
                          ? 'border-[#16A36A] bg-[#ECFDF5]/60 text-[#101828]'
                          : 'border-[#EAECF0] bg-white text-[#475467] hover:border-slate-300'
                      }`}
                    >
                      <span className="block text-sm font-bold text-[#101828]">
                        Plano Escala · R$ 349/mês
                      </span>
                      <span className="block text-xs text-[#667085] tabular-nums">
                        10 chips · 25.000 leads · Fila ilimitada
                      </span>
                    </button>
                  </div>
                </div>

                <Textarea
                  id="reg-notes"
                  label="Conte brevemente sobre sua operação (opcional)"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Prospectamos clínicas odontológicas via Google Maps com 2 atendentes."
                />

                {formError && <Alert variant="error">{formError}</Alert>}

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={submitting}
                  >
                    <span>
                      {submitting ? 'Enviando cadastro...' : 'Enviar Cadastro para Aprovação'}
                    </span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>

                  <span className="text-xs text-[#667085]">
                    Envio direto para aprovação administrativa
                  </span>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Quiet Editorial Footer */}
        <footer
          id="seguranca"
          className="border-t border-[#EAECF0] pt-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
        >
          <div className="flex items-start gap-3.5 max-w-2xl">
            <ShieldCheck className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-[#101828]">
                Proteção anti-bloqueio incorporada no motor de envio
              </h3>
              <p className="text-sm text-[#475467]">
                Utilize chips aquecidos, ative o baralho de 3 a 10 variações com Spintax e mantenha pausas automáticas em lote para preservar a reputação dos seus números.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-6 text-xs text-[#667085] whitespace-nowrap shrink-0">
            <a href="#planos" className="hover:text-[#101828] hover:underline">
              Planos
            </a>
            <a href="#cadastro" className="hover:text-[#101828] hover:underline">
              Cadastro
            </a>
            <span>Outvance · Prospecção B2B</span>
          </div>
        </footer>
      </main>
    </div>
  );
}
