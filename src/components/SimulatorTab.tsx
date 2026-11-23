import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Send,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Sparkles,
  Copy,
  Check,
  Clock,
  Workflow,
  User,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { copyTextToClipboard } from '../lib/clipboard';
import type {
  AutomationLog,
  AutomationNextStage,
  AutomationRule,
  Lead,
  LeadStage,
  WhatsAppInstance,
  WorkspaceTab,
} from '../types';
import { STAGE_LABELS, TRIGGER_TYPE_LABELS } from '../types';
import {
  canExecuteRuleForLead,
  formatMinutesDuration,
  isWithinBusinessHours,
  matchesReplyCondition,
} from '../lib/automationEngine';
import {
  pickMessageFromPool,
  renderProspectingMessage,
  resolveEffectivePool,
} from '../lib/spintax';
import type { AutomationRuleInput } from './AutomationsTab';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  Select,
} from './ui';

interface SimulatorTabProps {
  automations: AutomationRule[];
  instances: WhatsAppInstance[];
  leads: Lead[];
  onCreateAutomation: (data: AutomationRuleInput) => Promise<void>;
  onNavigate: (tab: WorkspaceTab) => void;
}

type TestResponseMode = 'closer_auto' | 'automations_then_closer' | 'automations_only';
type RightInspectorTab = 'closer' | 'xray' | 'ai_customer';

interface SimChatMessage {
  id: string;
  sender: 'customer' | 'agent' | 'automation';
  text: string;
  ruleName?: string;
  drawInfo?: string;
  timestamp: string;
}

interface RuleDiagnosticItem {
  ruleId: string;
  ruleName: string;
  triggerType: AutomationRule['triggerType'];
  triggered: boolean;
  reason: string;
  renderedReply?: string;
  nextStage?: AutomationNextStage;
}

interface ObjectionCoachResponse {
  salesStage: string;
  detectedObjection: string;
  hiddenBarrier: string;
  temperature: string;
  tacticalAnalysis: string;
  nextCommercialAction: string;
  suggestedKeywords: string;
  recommendedStage: string;
  responses: Array<{
    technique: string;
    whyItWorks: string;
    message: string;
  }>;
}

interface CloserLiveState {
  salesStage: string;
  closingTechnique: string;
  nextCommercialGoal: string;
}

const PERSONA_PRESETS = [
  {
    id: 'skeptic_price',
    label: 'Está Muito Caro',
    prompt:
      'Empresário cético e direto. Pergunta quanto custa logo de cara, diz que está muito caro e compara com alternativas mais baratas.',
  },
  {
    id: 'think_later',
    label: 'Vou Pensar / Depois',
    prompt:
      'Decisor indeciso que diz "vou pensar e te aviso" ou "vou deixar para depois" para evitar se comprometer agora.',
  },
  {
    id: 'need_partner',
    label: 'Falar com Sócio',
    prompt:
      'Gestor interessado mas que usa a objeção "preciso conversar com meu sócio antes de decidir".',
  },
  {
    id: 'afraid_risk',
    label: 'Medo de Não Funcionar',
    prompt:
      'Cliente que já teve experiência ruim antes e tem medo de contratar e não ter resultado.',
  },
  {
    id: 'has_provider',
    label: 'Já Tem Fornecedor',
    prompt:
      'Diretor comercial que afirma já ter outra empresa ou equipe interna cuidando do WhatsApp.',
  },
  {
    id: 'ready_to_close',
    label: 'Quase Fechando',
    prompt:
      'Lead quente interessado em contratar, perguntando sobre próximos passos e condições para fechar hoje.',
  },
];

const QUICK_CUSTOMER_PHRASES = [
  'Quanto custa?',
  'Achei muito caro',
  'Vou pensar e te aviso',
  'Preciso falar com meu sócio',
  'Quero fechar, como começamos?',
];

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function SimulatorTab({
  automations,
  instances,
  leads,
  onCreateAutomation,
  onNavigate,
}: SimulatorTabProps) {
  const [responseMode, setResponseMode] = useState<TestResponseMode>('closer_auto');
  const [rightTab, setRightTab] = useState<RightInspectorTab>('closer');

  const [selectedLeadId, setSelectedLeadId] = useState<string>(leads[0]?.id || 'custom');
  const [customLeadName, setCustomLeadName] = useState('Clínica Sorriso Prime');
  const [simStage, setSimStage] = useState<LeadStage>(leads[0]?.stage || 'contatado');
  const [selectedInstanceId, setSelectedInstanceId] = useState<string>(
    instances.find((i) => i.status === 'connected')?.id || instances[0]?.id || 'sim_inst'
  );
  const [personaId, setPersonaId] = useState<string>(PERSONA_PRESETS[0].id);
  const [offerContext, setOfferContext] = useState(
    'Outvance: plataforma de prospecção e automação de WhatsApp para agendar mais clientes todos os dias. Planos a partir de R$ 197/mês, sem fidelidade.'
  );

  const [chatHistory, setChatHistory] = useState<SimChatMessage[]>([
    {
      id: 'init_1',
      sender: 'agent',
      text: 'Olá! Tudo bem? Vi que vocês atendem clientes pelo WhatsApp. Hoje vocês já usam alguma automação para responder mais rápido ou ainda é tudo manual?',
      ruleName: 'Abertura Comercial',
      timestamp: nowTimeLabel(),
    },
  ]);
  const [simLogs, setSimLogs] = useState<AutomationLog[]>([]);
  const [composerText, setComposerText] = useState('');
  const [silenceHours, setSilenceHours] = useState<number>(4);
  const [diagnostics, setDiagnostics] = useState<RuleDiagnosticItem[]>([]);

  const [closerReplying, setCloserReplying] = useState(false);
  const [simulatingCustomer, setSimulatingCustomer] = useState(false);
  const [closerLive, setCloserLive] = useState<CloserLiveState | null>(null);
  const [customerMood, setCustomerMood] = useState<string>('Aguardando sua fala');
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState('');
  const [coachAnalysis, setCoachAnalysis] = useState<ObjectionCoachResponse | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [savedRuleFeedback, setSavedRuleFeedback] = useState<string>('');
  const [savingRuleIdx, setSavingRuleIdx] = useState<number | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory, closerReplying, simulatingCustomer]);

  const selectedPersona = useMemo(
    () => PERSONA_PRESETS.find((p) => p.id === personaId) || PERSONA_PRESETS[0],
    [personaId]
  );

  const activeLead = useMemo(() => {
    const found = leads.find((l) => l.id === selectedLeadId);
    if (found) {
      return {
        id: found.id,
        name: found.name,
        company: found.company || found.name,
        role: found.role || 'Decisor',
        phone: found.phone,
      };
    }
    return {
      id: 'sim_lead',
      name: customLeadName.trim() || 'Clínica Sorriso Prime',
      company: customLeadName.trim() || 'Clínica Sorriso Prime',
      role: 'Empresário',
      phone: '5511999998888',
    };
  }, [leads, selectedLeadId, customLeadName]);

  function handleSelectLead(val: string) {
    setSelectedLeadId(val);
    const found = leads.find((l) => l.id === val);
    if (found) setSimStage(found.stage);
  }

  function handleResetConversation() {
    const opening = renderProspectingMessage(
      '{{saudacao}}, {{nome}}! Tudo bem? Vi o perfil de vocês e queria saber: hoje o atendimento no WhatsApp já é automatizado ou vocês respondem tudo manualmente?',
      activeLead
    );
    setChatHistory([
      {
        id: `agent_${Date.now()}`,
        sender: 'agent',
        text: opening,
        ruleName: 'Abertura Comercial',
        timestamp: nowTimeLabel(),
      },
    ]);
    setSimLogs([]);
    setDiagnostics([]);
    setCoachAnalysis(null);
    setCloserLive(null);
    setCoachError('');
    setCustomerMood('Conversa reiniciada');
    setSavedRuleFeedback('');
    const found = leads.find((l) => l.id === selectedLeadId);
    setSimStage(found?.stage || 'contatado');
  }

  function evaluateReplyAutomationsLocally(incomingText: string) {
    const replyRules = automations.filter((r) => r.triggerType === 'on_reply');
    const items: RuleDiagnosticItem[] = [];
    const triggeredMessages: SimChatMessage[] = [];
    const newSimLogs: AutomationLog[] = [];
    let currentStage = simStage;

    for (const rule of replyRules) {
      if (!rule.enabled) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: 'Regra pausada (ative em Automações).',
        });
        continue;
      }

      if (rule.instanceId !== 'all' && rule.instanceId !== selectedInstanceId) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: 'Regra vinculada a outro WhatsApp.',
        });
        continue;
      }

      if (rule.targetStage !== 'todos' && currentStage !== rule.targetStage) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: `Lead está em "${STAGE_LABELS[currentStage]}", regra exige "${STAGE_LABELS[rule.targetStage]}".`,
        });
        continue;
      }

      if (!isWithinBusinessHours(rule)) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: `Fora do horário (${rule.startHour}h–${rule.endHour}h).`,
        });
        continue;
      }

      const match = matchesReplyCondition(rule.matchMode, rule.keywords, incomingText);
      if (!match.matched) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: match.reason,
        });
        continue;
      }

      const elig = canExecuteRuleForLead(rule, activeLead.phone, simLogs);
      if (!elig.allowed) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: elig.reason,
        });
        continue;
      }

      const pool = resolveEffectivePool(rule.messagePool, rule.messageTemplate);
      const picked = pickMessageFromPool(
        pool,
        rule.drawStrategy || 'shuffle_no_repeat',
        -1,
        simLogs.filter((l) => l.automationId === rule.id).length
      );
      const rendered = renderProspectingMessage(picked.template, activeLead);

      triggeredMessages.push({
        id: `auto_${Date.now()}_${rule.id}`,
        sender: 'automation',
        text: rendered,
        ruleName: `Automação: ${rule.name}`,
        drawInfo: `Variação #${picked.index + 1}/${pool.length}`,
        timestamp: nowTimeLabel(),
      });

      newSimLogs.push({
        id: `simlog_${Date.now()}_${rule.id}`,
        ownerUid: 'sim',
        automationId: rule.id,
        automationName: rule.name,
        triggerType: rule.triggerType,
        leadId: activeLead.id,
        leadName: activeLead.name,
        phone: activeLead.phone,
        instanceId: selectedInstanceId,
        matchedContext: match.reason,
        sentBody: rendered,
        status: 'simulated',
        errorMessage: '',
        createdAt: new Date().toISOString(),
      });

      if (rule.nextStage !== 'keep') {
        currentStage = rule.nextStage;
      }

      items.push({
        ruleId: rule.id,
        ruleName: rule.name,
        triggerType: rule.triggerType,
        triggered: true,
        reason: `${match.reason} · Variação #${picked.index + 1}/${pool.length}`,
        renderedReply: rendered,
        nextStage: rule.nextStage,
      });
    }

    const anyRuleChangedStage = items.some(
      (i) => i.triggered && i.nextStage && i.nextStage !== 'keep'
    );
    if (!anyRuleChangedStage && (currentStage === 'novo' || currentStage === 'contatado')) {
      currentStage = 'respondeu';
    }

    setSimStage(currentStage);
    setDiagnostics(items);
    if (newSimLogs.length > 0) {
      setSimLogs((prev) => [...newSimLogs, ...prev]);
    }

    return triggeredMessages;
  }

  async function requestCloserReply(historyForAi: SimChatMessage[]) {
    setCloserReplying(true);
    setCoachError('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        closerReply: {
          replyMessage: string;
          salesStage: string;
          closingTechnique: string;
          nextCommercialGoal: string;
        };
      }>('/api/ai/objection-coach', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'closer_reply',
          offerContext,
          lead: {
            name: activeLead.name,
            company: activeLead.company,
            role: activeLead.role,
            stage: simStage,
          },
          messages: historyForAi.map((m) => ({ sender: m.sender, text: m.text })),
        }),
      });

      if (res.closerReply?.replyMessage) {
        setCloserLive({
          salesStage: res.closerReply.salesStage,
          closingTechnique: res.closerReply.closingTechnique,
          nextCommercialGoal: res.closerReply.nextCommercialGoal,
        });
        setChatHistory((prev) => [
          ...prev,
          {
            id: `closer_${Date.now()}`,
            sender: 'agent',
            text: res.closerReply.replyMessage,
            ruleName: `CLOSER ELITE · ${res.closerReply.salesStage}`,
            drawInfo: `${res.closerReply.closingTechnique} → ${res.closerReply.nextCommercialGoal}`,
            timestamp: nowTimeLabel(),
          },
        ]);
      }
    } catch (err) {
      setCoachError(
        err instanceof Error ? err.message : 'Erro ao responder com o CLOSER ELITE.'
      );
    } finally {
      setCloserReplying(false);
    }
  }

  async function handleSendCustomerMessage(textRaw: string) {
    const text = textRaw.trim();
    if (!text) return;

    const customerMsg: SimChatMessage = {
      id: `cust_${Date.now()}`,
      sender: 'customer',
      text,
      timestamp: nowTimeLabel(),
    };

    setComposerText('');
    setCoachError('');

    const autoReplies = evaluateReplyAutomationsLocally(text);

    if (responseMode === 'automations_only') {
      setChatHistory((prev) => [...prev, customerMsg, ...autoReplies]);
      return;
    }

    if (responseMode === 'automations_then_closer') {
      const nextHistory = [...chatHistory, customerMsg, ...autoReplies];
      setChatHistory(nextHistory);
      if (autoReplies.length === 0) {
        await requestCloserReply(nextHistory);
      }
      return;
    }

    const nextHistory = [...chatHistory, customerMsg];
    setChatHistory(nextHistory);
    await requestCloserReply(nextHistory);
  }

  function handleSendAgentMessage(textRaw: string) {
    const text = textRaw.trim();
    if (!text) return;

    setChatHistory((prev) => [
      ...prev,
      {
        id: `agent_${Date.now()}`,
        sender: 'agent',
        text,
        timestamp: nowTimeLabel(),
      },
    ]);
    setComposerText('');
  }

  function handleTestSilenceFollowup() {
    const timeoutRules = automations.filter((r) => r.triggerType === 'no_reply_timeout');
    const simulatedMinutes = Math.max(1, Math.round(silenceHours * 60));
    const items: RuleDiagnosticItem[] = [];
    const triggeredMessages: SimChatMessage[] = [];
    const newSimLogs: AutomationLog[] = [];
    let currentStage = simStage;

    const lastMsg = chatHistory[chatHistory.length - 1];
    const lastWasOurs = lastMsg && (lastMsg.sender === 'agent' || lastMsg.sender === 'automation');

    for (const rule of timeoutRules) {
      if (!rule.enabled) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: 'Regra pausada.',
        });
        continue;
      }
      if (!lastWasOurs) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: 'Última mensagem foi do cliente (follow-up dispara após fala sua sem resposta).',
        });
        continue;
      }
      if (rule.targetStage !== 'todos' && currentStage !== rule.targetStage) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: `Estágio atual "${STAGE_LABELS[currentStage]}", regra exige "${STAGE_LABELS[rule.targetStage]}".`,
        });
        continue;
      }
      if (simulatedMinutes < rule.waitMinutes) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: `Silêncio (${formatMinutesDuration(simulatedMinutes)}) menor que ${formatMinutesDuration(rule.waitMinutes)}.`,
        });
        continue;
      }
      if (!isWithinBusinessHours(rule)) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: `Fora do horário (${rule.startHour}h–${rule.endHour}h).`,
        });
        continue;
      }

      const elig = canExecuteRuleForLead(rule, activeLead.phone, simLogs);
      if (!elig.allowed) {
        items.push({
          ruleId: rule.id,
          ruleName: rule.name,
          triggerType: rule.triggerType,
          triggered: false,
          reason: elig.reason,
        });
        continue;
      }

      const pool = resolveEffectivePool(rule.messagePool, rule.messageTemplate);
      const picked = pickMessageFromPool(pool, rule.drawStrategy || 'shuffle_no_repeat', -1, 0);
      const rendered = renderProspectingMessage(picked.template, activeLead);

      triggeredMessages.push({
        id: `auto_to_${Date.now()}_${rule.id}`,
        sender: 'automation',
        text: rendered,
        ruleName: `Follow-up (${silenceHours}h): ${rule.name}`,
        drawInfo: `Variação #${picked.index + 1}/${pool.length}`,
        timestamp: nowTimeLabel(),
      });

      newSimLogs.push({
        id: `simlog_to_${Date.now()}_${rule.id}`,
        ownerUid: 'sim',
        automationId: rule.id,
        automationName: rule.name,
        triggerType: rule.triggerType,
        leadId: activeLead.id,
        leadName: activeLead.name,
        phone: activeLead.phone,
        instanceId: selectedInstanceId,
        matchedContext: `Silêncio simulado de ${silenceHours}h`,
        sentBody: rendered,
        status: 'simulated',
        errorMessage: '',
        createdAt: new Date().toISOString(),
      });

      if (rule.nextStage !== 'keep') currentStage = rule.nextStage;

      items.push({
        ruleId: rule.id,
        ruleName: rule.name,
        triggerType: rule.triggerType,
        triggered: true,
        reason: `Silêncio de ${formatMinutesDuration(simulatedMinutes)} (>= ${formatMinutesDuration(rule.waitMinutes)})`,
        renderedReply: rendered,
        nextStage: rule.nextStage,
      });
    }

    setSimStage(currentStage);
    setDiagnostics(items);
    if (newSimLogs.length > 0) setSimLogs((prev) => [...newSimLogs, ...prev]);
    if (triggeredMessages.length > 0) {
      setChatHistory((prev) => [...prev, ...triggeredMessages]);
    }
  }

  async function runAiCustomerTurn() {
    setSimulatingCustomer(true);
    setCoachError('');
    try {
      const res = await apiFetch<{ ok: boolean; customerReply: string; mood: string }>(
        '/api/ai/objection-coach',
        {
          method: 'POST',
          body: JSON.stringify({
            mode: 'simulate_prospect',
            persona: selectedPersona.prompt,
            offerContext,
            lead: {
              name: activeLead.name,
              company: activeLead.company,
              role: activeLead.role,
              stage: simStage,
            },
            messages: chatHistory.map((m) => ({ sender: m.sender, text: m.text })),
          }),
        }
      );

      if (res.customerReply) {
        setCustomerMood(res.mood || 'Em conversa');
        await handleSendCustomerMessage(res.customerReply);
      }
    } catch (err) {
      setCoachError(
        err instanceof Error ? err.message : 'Erro ao simular fala do cliente.'
      );
    } finally {
      setSimulatingCustomer(false);
    }
  }

  async function runAiObjectionCoach() {
    setCoachLoading(true);
    setCoachError('');
    setSavedRuleFeedback('');
    try {
      const res = await apiFetch<{ ok: boolean; analysis: ObjectionCoachResponse }>(
        '/api/ai/objection-coach',
        {
          method: 'POST',
          body: JSON.stringify({
            mode: 'analyze_and_coach',
            offerContext,
            lead: {
              name: activeLead.name,
              company: activeLead.company,
              role: activeLead.role,
              stage: simStage,
            },
            messages: chatHistory.map((m) => ({ sender: m.sender, text: m.text })),
          }),
        }
      );

      if (res.analysis) {
        setCoachAnalysis(res.analysis);
        setRightTab('closer');
      }
    } catch (err) {
      setCoachError(
        err instanceof Error ? err.message : 'Erro ao consultar CLOSER ELITE.'
      );
    } finally {
      setCoachLoading(false);
    }
  }

  async function handleCopyResponse(idx: number, text: string) {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex(null), 1800);
    }
  }

  async function handleSaveCoachResponseAsRule(idx: number, messageText: string, technique: string) {
    if (!coachAnalysis) return;
    setSavingRuleIdx(idx);
    setSavedRuleFeedback('');
    setCoachError('');

    const validStage: AutomationNextStage =
      coachAnalysis.recommendedStage === 'novo' ||
      coachAnalysis.recommendedStage === 'contatado' ||
      coachAnalysis.recommendedStage === 'respondeu' ||
      coachAnalysis.recommendedStage === 'qualificado' ||
      coachAnalysis.recommendedStage === 'descartado'
        ? coachAnalysis.recommendedStage
        : 'keep';

    try {
      await onCreateAutomation({
        name: `Quebra: ${coachAnalysis.detectedObjection} (${technique})`.slice(0, 120),
        enabled: true,
        triggerType: 'on_reply',
        instanceId: 'all',
        targetStage: 'todos',
        matchMode: 'contains_any',
        keywords: (coachAnalysis.suggestedKeywords || 'caro, valor, preço').slice(0, 500),
        waitMinutes: 60,
        delayBeforeSendSec: 12,
        maxExecutionsPerLead: 1,
        cooldownMinutes: 1440,
        onlyBusinessHours: false,
        startHour: 8,
        endHour: 19,
        messageTemplate: messageText.slice(0, 2000),
        drawStrategy: 'shuffle_no_repeat',
        messagePool: [messageText.slice(0, 2000)],
        nextStage: validStage,
        mode: 'real',
      });
      setSavedRuleFeedback(
        `Regra "Quebra: ${coachAnalysis.detectedObjection}" criada e ativada nas suas Automações!`
      );
    } catch (err) {
      setCoachError(err instanceof Error ? err.message : 'Erro ao criar regra.');
    } finally {
      setSavingRuleIdx(null);
    }
  }

  const triggeredCount = diagnostics.filter((d) => d.triggered).length;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Bot className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="purple"
        title="Laboratório de Teste — Você como Cliente & Agentes"
        subtitle="Converse como se fosse o cliente abaixo: o agente escolhido responde na hora para você validar vendas e automações."
        actions={
          <Button variant="secondary" size="sm" onClick={handleResetConversation}>
            <RotateCcw className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            <span>Limpar / Reiniciar Conversa</span>
          </Button>
        }
      />

      {/* Setup Strip */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-5 py-4 bg-white dark:bg-[#101726]">
          <div>
            <p className="text-sm font-semibold text-[#090D16] dark:text-slate-100">
              Quem deve responder você automaticamente no chat?
            </p>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Ao enviar qualquer mensagem como cliente, a resposta aparece sozinha na hora.
            </p>
          </div>
          <div className="inline-flex flex-wrap gap-1 rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-1 dark:border-slate-800 dark:bg-[#0D1321]">
            {(
              [
                { id: 'closer_auto', label: '1. CLOSER ELITE (IA)' },
                { id: 'automations_then_closer', label: '2. Automações + CLOSER' },
                { id: 'automations_only', label: '3. Só Automações' },
              ] as Array<{ id: TestResponseMode; label: string }>
            ).map((opt) => {
              const active = responseMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResponseMode(opt.id)}
                  className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                      : 'text-[#475569] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[#E2E5EB] bg-[#F8F9FB] px-5 py-4 dark:border-slate-800 dark:bg-[#0D1321]">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6">
              <Input
                id="sim-offer-input"
                label="O que você vende / Preço real (o Closer usa isso para fechar)"
                type="text"
                value={offerContext}
                onChange={(e) => setOfferContext(e.target.value)}
                placeholder="Ex: Plano Pro R$ 197/mês, automação de WhatsApp sem fidelidade..."
              />
            </div>

            <div className="md:col-span-3">
              <Select
                id="sim-lead-select"
                label="Você está simulando qual cliente?"
                value={selectedLeadId}
                onChange={(e) => handleSelectLead(e.target.value)}
              >
                <option value="custom">Cliente Fictício ({customLeadName})</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({STAGE_LABELS[l.stage]})
                  </option>
                ))}
              </Select>
            </div>

            <div className="md:col-span-3">
              <Select
                id="sim-stage-select"
                label="Estágio atual do cliente"
                value={simStage}
                onChange={(e) => setSimStage(e.target.value as LeadStage)}
              >
                {(Object.keys(STAGE_LABELS) as LeadStage[]).map((st) => (
                  <option key={st} value={st}>
                    {STAGE_LABELS[st]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>
      </Card>

      {coachError && (
        <Alert variant="error" title="Não foi possível gerar resposta">
          {coachError}
        </Alert>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): Live WhatsApp Sandbox */}
        <Card padding="none" className="xl:col-span-7 overflow-hidden flex flex-col">
          {/* Chat Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E5EB] bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-[#101726]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] text-[#090D16] shrink-0 dark:border-slate-700 dark:bg-[#0D1321] dark:text-white">
                <User className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#090D16] truncate dark:text-slate-100">
                  {activeLead.name}
                </p>
                <p className="text-xs text-[#64748B] truncate dark:text-slate-400">
                  {closerReplying ? (
                    <span className="text-[#7C3AED] font-semibold dark:text-violet-300">
                      CLOSER ELITE digitando resposta...
                    </span>
                  ) : responseMode === 'closer_auto' ? (
                    <span>
                      Estágio: <strong className="text-[#090D16] dark:text-white">{STAGE_LABELS[simStage]}</strong> · CLOSER ELITE responde ao vivo
                    </span>
                  ) : responseMode === 'automations_then_closer' ? (
                    <span>
                      Estágio: <strong className="text-[#090D16] dark:text-white">{STAGE_LABELS[simStage]}</strong> · Regras primeiro, Closer de apoio
                    </span>
                  ) : (
                    <span>
                      Estágio: <strong className="text-[#090D16] dark:text-white">{STAGE_LABELS[simStage]}</strong> · Testando só suas regras
                    </span>
                  )}
                </p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => requestCloserReply(chatHistory)}
              disabled={closerReplying || simulatingCustomer}
            >
              <Sparkles className="h-4 w-4 stroke-[1.75] text-[#7C3AED]" aria-hidden="true" />
              <span>{closerReplying ? 'Respondendo...' : 'Pedir fala do Closer'}</span>
            </Button>
          </div>

          {/* Chat Feed */}
          <div className="bg-[#F8F9FB] p-5 space-y-3 h-[430px] overflow-y-auto dark:bg-[#0D1321]">
            {chatHistory.map((msg) => {
              const isCustomer = msg.sender === 'customer';
              const isAuto = msg.sender === 'automation';
              const isCloserAi = msg.sender === 'agent' && Boolean(msg.ruleName);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isCustomer ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-[10px] px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                      isCustomer
                        ? 'border border-[#E2E5EB] bg-white text-[#090D16] dark:border-slate-800 dark:bg-[#101726] dark:text-slate-100'
                        : isAuto
                          ? 'border border-[#2563EB]/25 bg-[#DBEAFE]/60 text-[#090D16] dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-slate-100'
                          : isCloserAi
                            ? 'border border-[#16A34A]/25 bg-[#DCFCE7]/70 text-[#090D16] dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-slate-100'
                            : 'border border-[#090D16] bg-[#090D16] text-white dark:border-slate-700 dark:bg-white dark:text-[#090D16]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 mb-1 text-[11px]">
                      <span
                        className={`font-semibold ${
                          isCustomer
                            ? 'text-[#475569] dark:text-slate-300'
                            : isAuto
                              ? 'text-[#1D4ED8] dark:text-blue-300'
                              : isCloserAi
                                ? 'text-[#166534] dark:text-emerald-300'
                                : 'text-slate-300 dark:text-slate-600'
                        }`}
                      >
                        {isCustomer
                          ? `Você (como ${activeLead.name})`
                          : msg.ruleName
                            ? msg.ruleName
                            : 'Você (Vendedor)'}
                      </span>
                      <span
                        className={`font-mono tabular-nums ${
                          isCustomer || isAuto || isCloserAi
                            ? 'text-[#64748B] dark:text-slate-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {msg.timestamp}
                      </span>
                    </div>
                    <p>{msg.text}</p>
                    {msg.drawInfo && (
                      <p className="mt-1.5 text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                        {msg.drawInfo}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {closerReplying && (
              <div className="flex flex-col items-end">
                <div className="rounded-[10px] border border-[#16A34A]/25 bg-[#DCFCE7]/60 px-4 py-2.5 text-xs font-medium text-[#166534] dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  CLOSER ELITE digitando...
                </div>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Chat Composer */}
          <div className="border-t border-[#E2E5EB] bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-[#101726]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-[#64748B] mr-1 dark:text-slate-400">
                Falar rápido como cliente:
              </span>
              {QUICK_CUSTOMER_PHRASES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  disabled={closerReplying}
                  onClick={() => handleSendCustomerMessage(phrase)}
                  className="rounded-[6px] border border-[#E2E5EB] bg-[#F8F9FB] px-2.5 py-1 text-xs font-medium text-[#475569] hover:border-[#090D16] hover:text-[#090D16] hover:bg-white disabled:opacity-50 cursor-pointer whitespace-nowrap transition-colors duration-150 dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white"
                >
                  &quot;{phrase}&quot;
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                type="text"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendCustomerMessage(composerText);
                  }
                }}
                placeholder="Digite aqui como CLIENTE (Enter para enviar e receber resposta do agente)..."
              />
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  onClick={() => handleSendCustomerMessage(composerText)}
                  disabled={!composerText.trim() || closerReplying}
                >
                  <Send className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                  <span>Enviar como Cliente</span>
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => handleSendAgentMessage(composerText)}
                  disabled={!composerText.trim()}
                  title="Enviar como se você fosse o vendedor humano"
                >
                  <span>Vendedor</span>
                </Button>
              </div>
            </div>
          </div>
        </Card>

        {/* RIGHT COLUMN (5 cols): 3-Tab Inspector */}
        <Card padding="none" className="xl:col-span-5 overflow-hidden">
          <div className="grid grid-cols-3 border-b border-[#E2E5EB] bg-white px-2 pt-1.5 dark:border-slate-800 dark:bg-[#101726]">
            {[
              { id: 'closer' as const, label: 'Closer Elite' },
              {
                id: 'xray' as const,
                label: `Raio-X Regras${diagnostics.length > 0 ? ` (${triggeredCount})` : ''}`,
              },
              { id: 'ai_customer' as const, label: 'Cliente IA' },
            ].map((tab) => {
              const active = rightTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightTab(tab.id)}
                  className={`border-b-2 px-2.5 py-2.5 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'border-[#16A34A] text-[#090D16] dark:text-white'
                      : 'border-transparent text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: CLOSER ELITE COPILOT */}
          {rightTab === 'closer' && (
            <div className="p-5 space-y-4">
              {closerLive && (
                <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-3.5 space-y-1.5 dark:border-slate-800 dark:bg-[#0D1321]">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="purple">{closerLive.salesStage}</Badge>
                    <span className="text-xs font-medium text-[#475569] dark:text-slate-300">
                      {closerLive.closingTechnique}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] dark:text-slate-300">
                    Objetivo atual:{' '}
                    <strong className="text-[#090D16] dark:text-white">
                      {closerLive.nextCommercialGoal}
                    </strong>
                  </p>
                </div>
              )}

              <Button
                variant="primary"
                onClick={runAiObjectionCoach}
                disabled={coachLoading}
                className="w-full"
              >
                <Sparkles className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span>
                  {coachLoading
                    ? 'Analisando conversa...'
                    : 'Gerar 3 Respostas & Virar Automação'}
                </span>
              </Button>

              {savedRuleFeedback && (
                <Alert
                  variant="success"
                  action={
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => onNavigate('automations')}
                    >
                      <span>Ver regra em Automações</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  }
                >
                  {savedRuleFeedback}
                </Alert>
              )}

              {!coachAnalysis && !coachLoading && (
                <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-2 text-xs text-[#475569] dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300">
                  <p className="font-semibold text-[#090D16] dark:text-white">Como funciona:</p>
                  <p>
                    • No chat ao lado, digite qualquer objeção como se você fosse o cliente — o{' '}
                    <strong className="text-[#090D16] dark:text-white">CLOSER ELITE</strong> responde na hora.
                  </p>
                  <p>
                    • Se quiser ver 3 alternativas de fechamento e salvar uma delas como{' '}
                    <strong className="text-[#090D16] dark:text-white">regra automática</strong>, clique no botão verde acima.
                  </p>
                </div>
              )}

              {coachAnalysis && (
                <div className="space-y-3.5 max-h-[430px] overflow-y-auto pr-1">
                  <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-3.5 space-y-2 dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge variant="purple">{coachAnalysis.salesStage}</Badge>
                      <Badge variant="amber">{coachAnalysis.temperature}</Badge>
                    </div>
                    <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                      {coachAnalysis.detectedObjection}
                    </p>
                    {coachAnalysis.hiddenBarrier && (
                      <p className="text-xs text-[#64748B] dark:text-slate-400">
                        Motivo real:{' '}
                        <span className="text-[#475569] dark:text-slate-200">
                          {coachAnalysis.hiddenBarrier}
                        </span>
                      </p>
                    )}
                    <p className="text-xs text-[#475569] leading-relaxed dark:text-slate-300">
                      {coachAnalysis.tacticalAnalysis}
                    </p>
                  </div>

                  <div className="divide-y divide-[#E2E5EB] rounded-[10px] border border-[#E2E5EB] bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#101726]">
                    {(coachAnalysis.responses || []).map((item, idx) => (
                      <div key={idx} className="p-3.5 space-y-2.5">
                        <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                          {idx + 1}. {item.technique}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400">
                          {item.whyItWorks}
                        </p>
                        <div className="rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] p-2.5 text-xs text-[#090D16] whitespace-pre-wrap dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-100">
                          {item.message}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="subtle"
                            size="xs"
                            onClick={() => handleSendAgentMessage(item.message)}
                          >
                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Enviar no chat</span>
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => handleCopyResponse(idx, item.message)}
                          >
                            {copiedIndex === idx ? (
                              <>
                                <Check className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
                                <span>Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Copiar</span>
                              </>
                            )}
                          </Button>
                          <Button
                            variant="outline"
                            size="xs"
                            disabled={savingRuleIdx === idx}
                            onClick={() =>
                              handleSaveCoachResponseAsRule(idx, item.message, item.technique)
                            }
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {savingRuleIdx === idx ? 'Salvando...' : 'Virar Automação'}
                            </span>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: AUTOMATIONS X-RAY & FOLLOW-UP TESTER */}
          {rightTab === 'xray' && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                    Diagnóstico das suas Automações ({automations.length} regras)
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    Veja se suas regras cadastradas dispararam na última fala.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => onNavigate('automations')}
                >
                  <Workflow className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Editar regras</span>
                </Button>
              </div>

              {instances.length > 0 && (
                <Select
                  id="xray-instance"
                  label="WhatsApp simulado"
                  value={selectedInstanceId}
                  onChange={(e) => setSelectedInstanceId(e.target.value)}
                >
                  <option value="sim_inst">Qualquer conexão</option>
                  {instances.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </Select>
              )}

              {diagnostics.length === 0 ? (
                <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 text-xs text-[#64748B] dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-400">
                  Envie uma mensagem como cliente no chat ao lado para ver quais regras dispararam e por quê.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E5EB] rounded-[10px] border border-[#E2E5EB] bg-white px-3.5 max-h-[250px] overflow-y-auto dark:divide-slate-800 dark:border-slate-800 dark:bg-[#101726]">
                  {diagnostics.map((item) => (
                    <div key={item.ruleId} className="py-2.5 space-y-1">
                      <div className="flex items-center gap-2">
                        {item.triggered ? (
                          <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-4 w-4 text-[#94A3B8] shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-xs font-semibold text-[#090D16] truncate dark:text-white">
                          {item.ruleName}
                        </span>
                        <Badge variant={item.triggered ? 'green' : 'gray'} className="ml-auto shrink-0">
                          {TRIGGER_TYPE_LABELS[item.triggerType]}
                        </Badge>
                      </div>
                      <p
                        className={`text-xs ${
                          item.triggered
                            ? 'font-medium text-[#166534] dark:text-emerald-300'
                            : 'text-[#64748B] dark:text-slate-400'
                        }`}
                      >
                        {item.triggered ? `DISPAROU: ${item.reason}` : item.reason}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-3.5 space-y-2.5 dark:border-slate-800 dark:bg-[#0D1321]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#090D16] dark:text-white">
                  <Clock className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  <span>Testar Follow-up (Cliente ficou em silêncio)</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {[1, 4, 24, 48].map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setSilenceHours(h)}
                      className={`rounded-[6px] px-2.5 py-1 text-xs font-semibold font-mono tabular-nums cursor-pointer transition-colors duration-150 ${
                        silenceHours === h
                          ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                          : 'border border-[#E2E5EB] bg-white text-[#475569] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300'
                      }`}
                    >
                      {h}h
                    </button>
                  ))}
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={handleTestSilenceFollowup}
                    className="ml-auto"
                  >
                    Simular {silenceHours}h sem resposta
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: AI CUSTOMER SIMULATOR */}
          {rightTab === 'ai_customer' && (
            <div className="p-5 space-y-4">
              <div>
                <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                  Fazer a IA interpretar o Cliente (opcional)
                </p>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Escolha um perfil difícil para ver o cliente simulado falar e o CLOSER ELITE responder automaticamente.
                </p>
              </div>

              {selectedLeadId === 'custom' && (
                <Input
                  id="ai-custom-name"
                  label="Nome da empresa fictícia"
                  type="text"
                  value={customLeadName}
                  onChange={(e) => setCustomLeadName(e.target.value)}
                />
              )}

              <div className="space-y-2">
                <p className="text-xs font-medium text-[#475569] dark:text-slate-300">
                  Personalidade do cliente ({customerMood}):
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {PERSONA_PRESETS.map((p) => {
                    const active = personaId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPersonaId(p.id)}
                        className={`rounded-[8px] border px-3 py-2 text-xs font-medium text-left transition-colors duration-150 cursor-pointer ${
                          active
                            ? 'border-[#090D16] bg-[#090D16] text-white dark:border-white dark:bg-white dark:text-[#090D16]'
                            : 'border-[#E2E5EB] bg-white text-[#475569] hover:bg-[#F8F9FB] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:text-white'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Button
                variant="primary"
                onClick={runAiCustomerTurn}
                disabled={simulatingCustomer || closerReplying}
                className="w-full"
              >
                <User className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span>
                  {simulatingCustomer
                    ? 'Cliente IA digitando...'
                    : closerReplying
                      ? 'Closer respondendo...'
                      : 'Gerar próxima fala do Cliente (IA)'}
                </span>
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
