import { useMemo, useState } from 'react';
import {
  Plus,
  Play,
  Pause,
  Trash2,
  Edit3,
  Copy,
  RefreshCw,
  Clock,
  MessageSquareText,
  CheckCircle2,
  AlertCircle,
  FlaskConical,
  Shuffle,
  Workflow,
  ChevronDown,
  ChevronUp,
  Sparkles,
  History,
  ListChecks,
  HelpCircle,
  ArrowRight,
  ArrowLeft,
  MessageCircleReply,
  TimerReset,
  ShieldCheck,
} from 'lucide-react';
import type {
  AutomationLog,
  AutomationMatchMode,
  AutomationNextStage,
  AutomationRule,
  AutomationTriggerType,
  CampaignMode,
  DrawStrategy,
  Lead,
  MessageLog,
  WhatsAppInstance,
} from '../types';
import {
  DRAW_STRATEGY_LABELS,
  MATCH_MODE_LABELS,
  STAGE_LABELS,
  TRIGGER_TYPE_LABELS,
} from '../types';
import {
  formatPhoneDisplay,
  pickMessageFromPool,
  renderProspectingMessage,
  resolveEffectivePool,
} from '../lib/spintax';
import {
  canExecuteRuleForLead,
  findUnansweredFollowups,
  formatMinutesDuration,
  isWithinBusinessHours,
  matchesReplyCondition,
} from '../lib/automationEngine';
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

export interface AutomationRuleInput {
  name: string;
  enabled: boolean;
  triggerType: AutomationTriggerType;
  instanceId: string;
  targetStage: AutomationRule['targetStage'];
  matchMode: AutomationMatchMode;
  keywords: string;
  waitMinutes: number;
  delayBeforeSendSec: number;
  maxExecutionsPerLead: number;
  cooldownMinutes: number;
  onlyBusinessHours: boolean;
  startHour: number;
  endHour: number;
  messageTemplate: string;
  drawStrategy: DrawStrategy;
  messagePool: string[];
  nextStage: AutomationNextStage;
  mode: CampaignMode;
}

interface AutomationsTabProps {
  automations: AutomationRule[];
  automationLogs: AutomationLog[];
  instances: WhatsAppInstance[];
  leads: Lead[];
  messages: MessageLog[];
  autoEngineEnabled: boolean;
  onToggleAutoEngine: (enabled: boolean) => void;
  onCreateAutomation: (data: AutomationRuleInput) => Promise<void>;
  onUpdateAutomation: (id: string, data: AutomationRuleInput) => Promise<void>;
  onToggleRuleEnabled: (rule: AutomationRule) => Promise<void>;
  onDeleteAutomation: (rule: AutomationRule) => Promise<void>;
  onScanFollowupsNow: () => Promise<{ scanned: number; executed: number; message: string }>;
  onTestSimulateReply: (params: {
    phone: string;
    leadId: string;
    leadName: string;
    instanceId: string;
    incomingText: string;
    executeActions: boolean;
  }) => Promise<{ matchedRules: string[]; executedCount: number; details: string[] }>;
}

interface PresetBlueprint {
  title: string;
  subtitle: string;
  data: AutomationRuleInput;
}

const PRESET_BLUEPRINTS: PresetBlueprint[] = [
  {
    title: 'Resposta Positiva → Qualificar',
    subtitle: 'Detecta interesse (sim, valor, preço, agendar) e sorteia resposta natural.',
    data: {
      name: 'Qualificação por Interesse Positivo',
      enabled: true,
      triggerType: 'on_reply',
      instanceId: 'all',
      targetStage: 'todos',
      matchMode: 'contains_any',
      keywords:
        'sim, quero, interesse, valor, preco, preço, orcamento, orçamento, agendar, pode',
      waitMinutes: 60,
      delayBeforeSendSec: 12,
      maxExecutionsPerLead: 1,
      cooldownMinutes: 1440,
      onlyBusinessHours: false,
      startHour: 8,
      endHour: 19,
      messageTemplate:
        '{Perfeito|Ótimo}, {{nome}}! Para adiantarmos o atendimento, preferem uma conversa rápida de 10 minutos hoje à tarde ou amanhã de manhã?',
      drawStrategy: 'shuffle_no_repeat',
      messagePool: [
        '{Perfeito|Ótimo}, {{nome}}! Para adiantarmos o atendimento, preferem uma conversa rápida de 10 minutos hoje à tarde ou amanhã de manhã?',
        '{{saudacao}}, {{nome}}! Que bom que fez sentido. Posso enviar os horários livres de amanhã para falarmos 10 min?',
      ],
      nextStage: 'qualificado',
      mode: 'real',
    },
  },
  {
    title: 'Opt-out Automático (Sair / Parar)',
    subtitle: 'Respeita pedidos de remoção, confirma descadastro e move para Descartado.',
    data: {
      name: 'Opt-out e Descadastramento',
      enabled: true,
      triggerType: 'on_reply',
      instanceId: 'all',
      targetStage: 'todos',
      matchMode: 'contains_any',
      keywords:
        'sair, parar, pare, remover, nao quero, não quero, cancelar, bloqueia',
      waitMinutes: 60,
      delayBeforeSendSec: 6,
      maxExecutionsPerLead: 1,
      cooldownMinutes: 4320,
      onlyBusinessHours: false,
      startHour: 8,
      endHour: 19,
      messageTemplate:
        'Combinado, {{nome}}. Já removemos o contato da nossa lista de prospecção. Pedimos desculpas pelo incômodo.',
      drawStrategy: 'shuffle_no_repeat',
      messagePool: [
        'Combinado, {{nome}}. Já removemos o contato da nossa lista de prospecção. Pedimos desculpas pelo incômodo.',
        'Sem problemas, {{nome}}! O número já foi retirado da nossa cadência agora mesmo. Obrigado pelo retorno.',
      ],
      nextStage: 'descartado',
      mode: 'real',
    },
  },
  {
    title: 'Follow-up 1 (4h sem resposta)',
    subtitle: 'Reenvia lembrete sorteado se o lead não responder em 4 horas no horário comercial.',
    data: {
      name: 'Follow-up 01 — Lembrete 4h',
      enabled: true,
      triggerType: 'no_reply_timeout',
      instanceId: 'all',
      targetStage: 'contatado',
      matchMode: 'any',
      keywords: '',
      waitMinutes: 240,
      delayBeforeSendSec: 0,
      maxExecutionsPerLead: 1,
      cooldownMinutes: 720,
      onlyBusinessHours: true,
      startHour: 8,
      endHour: 19,
      messageTemplate:
        '{Oi|Olá}, {{nome}}, tudo bem? Passando só para saber se conseguiram dar uma olhada na minha mensagem anterior.',
      drawStrategy: 'shuffle_no_repeat',
      messagePool: [
        '{Oi|Olá}, {{nome}}, tudo bem? Passando só para saber se conseguiram dar uma olhada na minha mensagem anterior.',
        '{{saudacao}}, {{nome}}! Sei que a rotina por aí é corrida — minha mensagem anterior acabou descendo no WhatsApp?',
      ],
      nextStage: 'keep',
      mode: 'real',
    },
  },
  {
    title: 'Follow-up 2 — Break-up (2 dias)',
    subtitle: 'Última tentativa após 48h de silêncio encerrando o ciclo de abordagem.',
    data: {
      name: 'Follow-up 02 — Encerramento 48h',
      enabled: true,
      triggerType: 'no_reply_timeout',
      instanceId: 'all',
      targetStage: 'contatado',
      matchMode: 'any',
      keywords: '',
      waitMinutes: 2880,
      delayBeforeSendSec: 0,
      maxExecutionsPerLead: 1,
      cooldownMinutes: 4320,
      onlyBusinessHours: true,
      startHour: 9,
      endHour: 18,
      messageTemplate:
        '{{nome}}, como não tivemos retorno nos últimos dias, imagino que não seja prioridade agora. Vou encerrar por aqui, mas ficamos à disposição caso faça sentido no futuro.',
      drawStrategy: 'shuffle_no_repeat',
      messagePool: [
        '{{nome}}, como não tivemos retorno nos últimos dias, imagino que não seja prioridade agora. Vou encerrar por aqui, mas ficamos à disposição caso faça sentido no futuro.',
        '{{saudacao}}, {{nome}}! Para não lotar sua caixa, vou fechar nosso contato por aqui hoje. Se precisarem no futuro, é só chamar.',
      ],
      nextStage: 'descartado',
      mode: 'real',
    },
  },
];

const EMPTY_FORM: AutomationRuleInput = {
  name: '',
  enabled: true,
  triggerType: 'on_reply',
  instanceId: 'all',
  targetStage: 'todos',
  matchMode: 'contains_any',
  keywords: 'sim, quero, valor, orçamento',
  waitMinutes: 240,
  delayBeforeSendSec: 10,
  maxExecutionsPerLead: 1,
  cooldownMinutes: 1440,
  onlyBusinessHours: true,
  startHour: 8,
  endHour: 19,
  messageTemplate:
    '{Olá|Oi}, {{nome}}! Obrigado pelo retorno. Como posso ajudar vocês hoje?',
  drawStrategy: 'shuffle_no_repeat',
  messagePool: [
    '{Olá|Oi}, {{nome}}! Obrigado pelo retorno. Como posso ajudar vocês hoje?',
    '{{saudacao}}, {{nome}}! Recebi sua mensagem por aqui. Qual dúvida posso esclarecer?',
  ],
  nextStage: 'keep',
  mode: 'real',
};

const HOW_TO_AUTOMATION_STEPS = [
  {
    step: '01. Gatilho',
    title: 'Escolha quando o robô age',
    desc: 'Defina se a resposta sai quando o cliente responder algo (ex: preço) ou quando ficar horas sem responder.',
  },
  {
    step: '02. Resposta',
    title: 'Escreva a mensagem pronta',
    desc: 'Monte o texto usando botões rápidos para colocar o nome do cliente e veja a prévia antes de salvar.',
  },
  {
    step: '03. Regras',
    title: 'Defina horário e ative',
    desc: 'Escolha se o lead muda de etapa (ex: Qualificado) e ligue a regra. Depois você acompanha tudo no Histórico.',
  },
];

const NEXT_STAGE_LABELS: Record<AutomationNextStage, string> = {
  keep: 'Manter onde o lead está',
  novo: 'Mover para Novo',
  contatado: 'Mover para Contatado',
  respondeu: 'Mover para Respondeu',
  qualificado: 'Mover para Qualificado',
  descartado: 'Mover para Descartado',
};

export function AutomationsTab({
  automations,
  automationLogs,
  instances,
  leads,
  messages,
  autoEngineEnabled,
  onToggleAutoEngine,
  onCreateAutomation,
  onUpdateAutomation,
  onToggleRuleEnabled,
  onDeleteAutomation,
  onScanFollowupsNow,
  onTestSimulateReply,
}: AutomationsTabProps) {
  const [subTab, setSubTab] = useState<'rules' | 'presets' | 'simulator' | 'logs'>('rules');
  const [showHowTo, setShowHowTo] = useState(automations.length === 0);
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderStep, setBuilderStep] = useState<1 | 2 | 3>(1);
  const [activeVarIdx, setActiveVarIdx] = useState(0);
  const [showAdvancedRuleOpts, setShowAdvancedRuleOpts] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AutomationRuleInput>(EMPTY_FORM);
  const [waitValue, setWaitValue] = useState<number>(4);
  const [waitUnit, setWaitUnit] = useState<'minutes' | 'hours' | 'days'>('hours');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [drawnPreview, setDrawnPreview] = useState<{ index: number; text: string } | null>(
    null
  );

  const [scanning, setScanning] = useState(false);
  const [scanFeedback, setScanFeedback] = useState('');

  const [simLeadId, setSimLeadId] = useState<string>(leads[0]?.id || 'custom');
  const [simIncomingText, setSimIncomingText] = useState(
    'Sim, tenho interesse! Qual o valor?'
  );
  const [simRunning, setSimRunning] = useState(false);
  const [simOutput, setSimOutput] = useState<string[]>([]);

  const [logFilter, setLogFilter] = useState<'all' | 'sent' | 'simulated' | 'failed'>('all');

  const activeCount = automations.filter((a) => a.enabled).length;
  const replyRulesCount = automations.filter((a) => a.triggerType === 'on_reply').length;
  const timeoutRulesCount = automations.filter(
    (a) => a.triggerType === 'no_reply_timeout'
  ).length;

  const pendingFollowupsNow = useMemo(
    () =>
      findUnansweredFollowups({
        rules: automations,
        leads,
        messages,
        logs: automationLogs,
      }),
    [automations, leads, messages, automationLogs]
  );

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return automationLogs;
    return automationLogs.filter((l) => l.status === logFilter);
  }, [automationLogs, logFilter]);

  const sampleLead = useMemo(
    () =>
      leads[0] || {
        name: 'Barreto Advogados',
        company: 'Barreto Advogados',
        role: 'Advocacia',
      },
    [leads]
  );

  const safeActiveVarIdx = Math.min(activeVarIdx, Math.max(0, form.messagePool.length - 1));

  const previewRenderedMessage = useMemo(() => {
    if (drawnPreview) return drawnPreview;
    const pool = resolveEffectivePool(form.messagePool, form.messageTemplate);
    const targetIdx = Math.min(safeActiveVarIdx, Math.max(0, pool.length - 1));
    return {
      index: targetIdx,
      text: renderProspectingMessage(pool[targetIdx] || pool[0] || '', sampleLead),
    };
  }, [drawnPreview, form.messagePool, form.messageTemplate, safeActiveVarIdx, sampleLead]);

  function computeWaitMinutes(val: number, unit: 'minutes' | 'hours' | 'days'): number {
    const clean = Math.max(1, Math.round(val || 1));
    if (unit === 'days') return Math.min(43200, clean * 1440);
    if (unit === 'hours') return Math.min(43200, clean * 60);
    return Math.min(43200, clean);
  }

  const plainLanguageSummary = useMemo(() => {
    const validMsgsCount = form.messagePool.filter((m) => m.trim().length >= 3).length || 1;
    const triggerText =
      form.triggerType === 'on_reply'
        ? form.matchMode === 'any'
          ? 'SE o cliente enviar qualquer resposta'
          : `SE o cliente responder palavras como "${form.keywords.trim() || '...'}"`
        : `SE o cliente ficar ${formatMinutesDuration(computeWaitMinutes(waitValue, waitUnit))} sem responder`;

    const actionText =
      form.triggerType === 'on_reply' && form.delayBeforeSendSec > 0
        ? `ENTÃO espera ${form.delayBeforeSendSec}s e envia ${validMsgsCount > 1 ? `uma das ${validMsgsCount} mensagens` : 'sua mensagem'}`
        : `ENTÃO envia ${validMsgsCount > 1 ? `uma das ${validMsgsCount} mensagens` : 'sua mensagem'}`;

    const stageText = NEXT_STAGE_LABELS[form.nextStage];
    return `${triggerText} → ${actionText} → DEPOIS: ${stageText.toLowerCase()}.`;
  }, [form, waitValue, waitUnit]);

  function openNewBuilder(preset?: AutomationRuleInput) {
    const base = preset
      ? {
          ...preset,
          messagePool: resolveEffectivePool(preset.messagePool, preset.messageTemplate),
          drawStrategy: preset.drawStrategy || 'shuffle_no_repeat',
        }
      : {
          ...EMPTY_FORM,
          messagePool: [...EMPTY_FORM.messagePool],
        };
    setEditingId(null);
    setForm(base);
    setDrawnPreview(null);
    setActiveVarIdx(0);
    setBuilderStep(1);
    if (base.waitMinutes >= 1440 && base.waitMinutes % 1440 === 0) {
      setWaitUnit('days');
      setWaitValue(base.waitMinutes / 1440);
    } else if (base.waitMinutes >= 60 && base.waitMinutes % 60 === 0) {
      setWaitUnit('hours');
      setWaitValue(base.waitMinutes / 60);
    } else {
      setWaitUnit('minutes');
      setWaitValue(base.waitMinutes);
    }
    setFormError('');
    setShowAdvancedRuleOpts(false);
    setSubTab('rules');
    setShowBuilder(true);
  }

  function openEditBuilder(rule: AutomationRule) {
    setEditingId(rule.id);
    const pool = resolveEffectivePool(rule.messagePool, rule.messageTemplate);
    setForm({
      name: rule.name,
      enabled: rule.enabled,
      triggerType: rule.triggerType,
      instanceId: rule.instanceId,
      targetStage: rule.targetStage,
      matchMode: rule.matchMode,
      keywords: rule.keywords,
      waitMinutes: rule.waitMinutes,
      delayBeforeSendSec: rule.delayBeforeSendSec,
      maxExecutionsPerLead: rule.maxExecutionsPerLead,
      cooldownMinutes: rule.cooldownMinutes,
      onlyBusinessHours: rule.onlyBusinessHours,
      startHour: rule.startHour,
      endHour: rule.endHour,
      messageTemplate: pool[0] || rule.messageTemplate,
      drawStrategy: rule.drawStrategy || 'shuffle_no_repeat',
      messagePool: pool,
      nextStage: rule.nextStage,
      mode: rule.mode,
    });
    setDrawnPreview(null);
    setActiveVarIdx(0);
    setBuilderStep(1);
    if (rule.waitMinutes >= 1440 && rule.waitMinutes % 1440 === 0) {
      setWaitUnit('days');
      setWaitValue(rule.waitMinutes / 1440);
    } else if (rule.waitMinutes >= 60 && rule.waitMinutes % 60 === 0) {
      setWaitUnit('hours');
      setWaitValue(rule.waitMinutes / 60);
    } else {
      setWaitUnit('minutes');
      setWaitValue(rule.waitMinutes);
    }
    setFormError('');
    setShowAdvancedRuleOpts(false);
    setSubTab('rules');
    setShowBuilder(true);
  }

  function handleUpdatePoolItem(idx: number, val: string) {
    setForm((f) => {
      const nextPool = f.messagePool.map((item, i) => (i === idx ? val : item));
      return {
        ...f,
        messagePool: nextPool,
        messageTemplate: nextPool[0] || f.messageTemplate,
      };
    });
    setDrawnPreview(null);
  }

  function handleInsertVariable(token: string) {
    setForm((f) => {
      const nextPool = f.messagePool.map((item, i) =>
        i === safeActiveVarIdx
          ? item + (item.endsWith(' ') || item.length === 0 ? '' : ' ') + token
          : item
      );
      return {
        ...f,
        messagePool: nextPool,
        messageTemplate: nextPool[0] || f.messageTemplate,
      };
    });
    setDrawnPreview(null);
  }

  function handleAddPoolVariation() {
    setForm((f) => {
      if (f.messagePool.length >= 10) return f;
      const nextIdx = f.messagePool.length;
      setActiveVarIdx(nextIdx);
      return {
        ...f,
        messagePool: [
          ...f.messagePool,
          '{{saudacao}}, {{nome}}! Só confirmando se ficou alguma dúvida por aí.',
        ],
      };
    });
    setDrawnPreview(null);
  }

  function handleRemovePoolVariation(idx: number) {
    setForm((f) => {
      if (f.messagePool.length <= 1) return f;
      const nextPool = f.messagePool.filter((_, i) => i !== idx);
      setActiveVarIdx(Math.max(0, idx - 1));
      return {
        ...f,
        messagePool: nextPool,
        messageTemplate: nextPool[0] || f.messageTemplate,
      };
    });
    setDrawnPreview(null);
  }

  function handleTestDrawPreview() {
    const valid = form.messagePool.map((m) => m.trim()).filter((m) => m.length >= 3);
    if (valid.length === 0) return;
    const picked = pickMessageFromPool(
      valid,
      form.drawStrategy,
      drawnPreview?.index ?? -1,
      (drawnPreview?.index ?? -1) + 1
    );
    setDrawnPreview({
      index: picked.index,
      text: renderProspectingMessage(picked.template, sampleLead),
    });
  }

  function validateStep(step: 1 | 2): boolean {
    setFormError('');
    if (step === 1) {
      if (form.name.trim().length < 2) {
        setFormError('Dê um nome para sua automação (ex: Responder Preço) antes de continuar.');
        return false;
      }
      if (
        form.triggerType === 'on_reply' &&
        form.matchMode !== 'any' &&
        !form.keywords.trim()
      ) {
        setFormError(
          'Informe pelo menos uma palavra-chave (ou escolha "Qualquer mensagem recebida").'
        );
        return false;
      }
      return true;
    }

    if (step === 2) {
      const cleanPool = form.messagePool
        .map((m) => m.trim())
        .filter((m) => m.length >= 3);
      if (cleanPool.length === 0) {
        setFormError('Escreva pelo menos 1 mensagem de resposta (mínimo 3 caracteres).');
        return false;
      }
      return true;
    }

    return true;
  }

  function handleNextBuilderStep() {
    if (builderStep === 1 && validateStep(1)) {
      setBuilderStep(2);
    } else if (builderStep === 2 && validateStep(2)) {
      setBuilderStep(3);
    }
  }

  function handleJumpToStep(target: 1 | 2 | 3) {
    if (target <= builderStep) {
      setFormError('');
      setBuilderStep(target);
      return;
    }
    if (builderStep === 1 && !validateStep(1)) return;
    if (target === 3 && !validateStep(2)) return;
    setFormError('');
    setBuilderStep(target);
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    if (!validateStep(1)) {
      setBuilderStep(1);
      return;
    }
    if (!validateStep(2)) {
      setBuilderStep(2);
      return;
    }

    const cleanPool = form.messagePool
      .map((m) => m.trim().slice(0, 2000))
      .filter((m) => m.length >= 3)
      .slice(0, 10);

    const payload: AutomationRuleInput = {
      ...form,
      name: form.name.trim().slice(0, 120),
      keywords: form.keywords.trim().slice(0, 500),
      messageTemplate: cleanPool[0],
      drawStrategy: form.drawStrategy || 'shuffle_no_repeat',
      messagePool: cleanPool,
      waitMinutes: computeWaitMinutes(waitValue, waitUnit),
      delayBeforeSendSec: Math.min(300, Math.max(0, Number(form.delayBeforeSendSec) || 0)),
      maxExecutionsPerLead: Math.min(
        20,
        Math.max(1, Number(form.maxExecutionsPerLead) || 1)
      ),
      cooldownMinutes: Math.min(10080, Math.max(0, Number(form.cooldownMinutes) || 0)),
      startHour: Math.min(23, Math.max(0, Number(form.startHour) || 0)),
      endHour: Math.min(23, Math.max(0, Number(form.endHour) || 0)),
    };

    setSaving(true);
    try {
      if (editingId) {
        await onUpdateAutomation(editingId, payload);
      } else {
        await onCreateAutomation(payload);
      }
      setShowBuilder(false);
      setEditingId(null);
      setBuilderStep(1);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar automação.');
    } finally {
      setSaving(false);
    }
  }

  async function handleScanNow() {
    setScanning(true);
    setScanFeedback('');
    try {
      const res = await onScanFollowupsNow();
      setScanFeedback(res.message);
    } catch (err) {
      setScanFeedback(err instanceof Error ? err.message : 'Erro ao verificar follow-ups.');
    } finally {
      setScanning(false);
    }
  }

  async function handleRunSimulator(executeActions: boolean) {
    const selectedLead = leads.find((l) => l.id === simLeadId);
    const phone = selectedLead?.phone || '5511999998888';
    const leadId = selectedLead?.id || 'sim_lead';
    const leadName = selectedLead?.name || 'Lead de Teste';
    const instId =
      instances.find((i) => i.status === 'connected')?.id || instances[0]?.id || 'all';

    if (executeActions) {
      setSimRunning(true);
      try {
        const res = await onTestSimulateReply({
          phone,
          leadId,
          leadName,
          instanceId: instId,
          incomingText: simIncomingText,
          executeActions: true,
        });
        setSimOutput(
          res.details.length > 0
            ? res.details
            : ['Nenhuma regra ativa de resposta casou com esta mensagem.']
        );
      } finally {
        setSimRunning(false);
      }
      return;
    }

    const replyRules = automations.filter((r) => r.triggerType === 'on_reply');
    if (replyRules.length === 0) {
      setSimOutput(['Nenhuma regra do tipo "Quando cliente responder" cadastrada ainda.']);
      return;
    }
    const lines: string[] = [];
    for (const rule of replyRules) {
      if (!rule.enabled) {
        lines.push(`[Pausada] ${rule.name}: regra está desativada.`);
        continue;
      }
      if (!isWithinBusinessHours(rule)) {
        lines.push(`[Horário] ${rule.name}: fora do horário comercial configurado.`);
        continue;
      }
      if (
        selectedLead &&
        rule.targetStage !== 'todos' &&
        selectedLead.stage !== rule.targetStage
      ) {
        lines.push(
          `[Estágio] ${rule.name}: lead está em "${selectedLead.stage}", regra exige "${rule.targetStage}".`
        );
        continue;
      }
      const match = matchesReplyCondition(rule.matchMode, rule.keywords, simIncomingText);
      if (!match.matched) {
        lines.push(`[Sem match] ${rule.name}: ${match.reason}.`);
        continue;
      }
      const elig = canExecuteRuleForLead(rule, phone, automationLogs);
      if (!elig.allowed) {
        lines.push(`[Bloqueado] ${rule.name}: ${elig.reason}.`);
        continue;
      }
      const pool = resolveEffectivePool(rule.messagePool, rule.messageTemplate);
      const picked = pickMessageFromPool(
        pool,
        rule.drawStrategy || 'shuffle_no_repeat',
        -1,
        rule.triggeredCount || 0
      );
      const rendered = renderProspectingMessage(
        picked.template,
        selectedLead || { name: leadName, company: 'Empresa Exemplo', role: 'Diretor' }
      );
      lines.push(
        `[DISPARARIA] ${rule.name} (${match.reason} · Sorteio #${picked.index + 1}/${pool.length}) → "${rendered}"`
      );
    }
    setSimOutput(lines);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={<Workflow className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        iconTone="green"
        title="Automações & Follow-up"
        subtitle="Configure o robô em 3 passos para responder dúvidas sozinho ou cobrar quem não respondeu."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowHowTo((v) => !v)}>
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>{showHowTo ? 'Ocultar guia' : 'Como funciona'}</span>
            </Button>

            <Button
              variant={autoEngineEnabled ? 'subtle' : 'secondary'}
              size="sm"
              onClick={() => onToggleAutoEngine(!autoEngineEnabled)}
            >
              {autoEngineEnabled ? (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Robô: Ativo</span>
                </>
              ) : (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  <span>Robô: Pausado</span>
                </>
              )}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleScanNow}
              disabled={scanning}
            >
              <RefreshCw
                className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {scanning
                  ? 'Verificando...'
                  : `Verificar Follow-ups (${pendingFollowupsNow.length})`}
              </span>
            </Button>

            <Button
              variant={showBuilder ? 'carbon' : 'primary'}
              onClick={() => (showBuilder ? setShowBuilder(false) : openNewBuilder())}
            >
              <Plus className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
              <span>{showBuilder ? 'Fechar Assistente' : 'Criar Automação'}</span>
            </Button>
          </div>
        }
      />

      {/* Unified 4-Cell Rule Telemetry Strip */}
      <div className="rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E5EB] dark:divide-slate-800 overflow-hidden">
        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
            <span>Regras ativas</span>
          </div>
          <p className="text-2xl font-bold text-[#090D16] dark:text-white font-display tabular-nums">
            {activeCount}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300 tabular-nums">
            de {automations.length} cadastrada(s)
          </p>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <MessageCircleReply className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
            <span>Por resposta do cliente</span>
          </div>
          <p className="text-2xl font-bold text-[#2563EB] dark:text-blue-400 font-display tabular-nums">
            {replyRulesCount}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            Gatilhos de palavras-chave
          </p>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <TimerReset className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
            <span>Follow-up por silêncio</span>
          </div>
          <p className="text-2xl font-bold text-[#D97706] dark:text-amber-400 font-display tabular-nums">
            {timeoutRulesCount}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            Reengajamento automático
          </p>
        </div>

        <div className="p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
            <History className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
            <span>Mensagens enviadas</span>
          </div>
          <p className="text-2xl font-bold text-[#7C3AED] dark:text-violet-400 font-display tabular-nums">
            {automationLogs.length}
          </p>
          <p className="text-xs text-[#475569] dark:text-slate-300">
            Total no histórico de regras
          </p>
        </div>
      </div>

      {/* Architectural 3-Step Guide Strip */}
      {showHowTo && (
        <div className="rounded-[12px] border border-[#E2E5EB] bg-white dark:border-slate-800 dark:bg-[#101726] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E5EB] bg-[#F8F9FB] px-5 py-3 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <h3 className="text-xs font-semibold text-[#090D16] dark:text-white">
                Como funciona a automatização (do zero em 3 passos)
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Você decide o gatilho, escreve a mensagem uma única vez e a Outvance trabalha automaticamente.
              </p>
            </div>
            {!showBuilder && (
              <Button variant="secondary" size="xs" onClick={() => openNewBuilder()}>
                <span>Começar passo a passo</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#E2E5EB] dark:divide-slate-800">
            {HOW_TO_AUTOMATION_STEPS.map((item) => (
              <div key={item.step} className="p-4 space-y-1.5">
                <p className="text-xs font-semibold text-[#16A34A] dark:text-emerald-400 font-mono">
                  {item.step}
                </p>
                <p className="text-sm font-semibold text-[#090D16] dark:text-white">
                  {item.title}
                </p>
                <p className="text-xs text-[#475569] leading-relaxed dark:text-slate-300">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {scanFeedback && <Alert variant="info">{scanFeedback}</Alert>}

      {/* Underline Sub-Tab Navigation */}
      <div className="border-b border-[#E2E5EB] dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1">
          {[
            {
              id: 'rules' as const,
              label: `Minhas Regras (${automations.length})`,
              icon: ListChecks,
            },
            {
              id: 'presets' as const,
              label: `Modelos Prontos (${PRESET_BLUEPRINTS.length})`,
              icon: Sparkles,
            },
            {
              id: 'simulator' as const,
              label: 'Simulador de Teste',
              icon: FlaskConical,
            },
            {
              id: 'logs' as const,
              label: `Histórico (${automationLogs.length})`,
              icon: History,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-2 border-b-2 -mb-px px-4 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? 'border-[#16A34A] text-[#090D16] font-semibold dark:text-white'
                    : 'border-transparent text-[#64748B] hover:text-[#090D16] dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-Tab 3: Live Rule Simulator */}
      {subTab === 'simulator' && (
        <Card padding="none" className="overflow-hidden">
          <CardHeader
            title="Simulador de Resposta Recebida"
            subtitle="Digite uma frase como se fosse um cliente para testar qual regra seria acionada antes de ativar."
          />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <div className="md:col-span-4">
                <Select
                  id="sim-lead"
                  label="Lead de referência"
                  value={simLeadId}
                  onChange={(e) => setSimLeadId(e.target.value)}
                >
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({STAGE_LABELS[l.stage]})
                    </option>
                  ))}
                  <option value="custom">Lead fictício (Teste padrão)</option>
                </Select>
              </div>

              <div className="md:col-span-5">
                <Input
                  id="sim-text"
                  label="Mensagem simulada que o cliente enviou"
                  type="text"
                  value={simIncomingText}
                  onChange={(e) => setSimIncomingText(e.target.value)}
                />
              </div>

              <div className="md:col-span-3 flex gap-2">
                <Button
                  variant="secondary"
                  onClick={() => handleRunSimulator(false)}
                  className="flex-1"
                >
                  Testar sem enviar
                </Button>
                <Button
                  variant="primary"
                  disabled={simRunning}
                  onClick={() => handleRunSimulator(true)}
                  className="flex-1"
                >
                  {simRunning ? 'Executando...' : 'Executar Fluxo'}
                </Button>
              </div>
            </div>

            {simOutput.length > 0 && (
              <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-1.5 text-xs text-[#090D16] font-mono dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-200">
                {simOutput.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Sub-Tab 2: Preset Templates Grid */}
      {subTab === 'presets' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#090D16] dark:text-white">
              Escolha um modelo pronto e personalize passo a passo
            </h3>
            <span className="text-xs text-[#64748B] dark:text-slate-400">
              Ao clicar em um modelo, os 3 passos já abrem preenchidos para você revisar
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PRESET_BLUEPRINTS.map((preset) => {
              const isReply = preset.data.triggerType === 'on_reply';
              return (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => openNewBuilder(preset.data)}
                  className="rounded-[12px] border border-[#E2E5EB] bg-white p-5 text-left space-y-2 cursor-pointer hover:border-[#090D16] transition-colors duration-150 dark:border-slate-800 dark:bg-[#101726] dark:hover:border-slate-500"
                >
                  <Badge variant={isReply ? 'blue' : 'amber'}>
                    {isReply ? 'Quando o cliente responder' : 'Quando ficar sem resposta'}
                  </Badge>
                  <p className="text-base font-semibold text-[#090D16] pt-1 dark:text-white font-display">
                    {preset.title}
                  </p>
                  <p className="text-xs text-[#475569] leading-relaxed dark:text-slate-300">
                    {preset.subtitle}
                  </p>
                  <p className="text-xs font-semibold text-[#16A34A] pt-1 dark:text-emerald-400">
                    Usar e revisar este modelo →
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-Tab 1: 3-Step Guided Automation Wizard */}
      {subTab === 'rules' && showBuilder && (
        <Card padding="none" className="overflow-hidden">
          <form onSubmit={handleSaveRule}>
            <div className="space-y-4 border-b border-[#E2E5EB] bg-[#F8F9FB] p-5 dark:border-slate-800 dark:bg-[#0D1321]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#090D16] dark:text-white font-display">
                    {editingId
                      ? `Editando automação: ${form.name || 'Regra'}`
                      : 'Criar automação do zero — passo a passo'}
                  </h3>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    Siga os 3 passos abaixo. Tudo fica traduzido em linguagem simples.
                  </p>
                </div>
                <Button variant="ghost" size="xs" onClick={() => setSubTab('presets')}>
                  Prefere usar um modelo pronto?
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    step: 1 as const,
                    title: '1. Quando disparar',
                    subtitle: 'Gatilho e quem recebe',
                  },
                  {
                    step: 2 as const,
                    title: '2. O que responder',
                    subtitle: 'Texto e prévia no WhatsApp',
                  },
                  {
                    step: 3 as const,
                    title: '3. Regras e ativação',
                    subtitle: 'Etapa do lead e horário',
                  },
                ].map((item) => {
                  const isActive = builderStep === item.step;
                  const isDone = builderStep > item.step;
                  return (
                    <button
                      key={item.step}
                      type="button"
                      onClick={() => handleJumpToStep(item.step)}
                      className={`flex items-center justify-between rounded-[8px] border px-3.5 py-2.5 text-left transition-colors duration-150 cursor-pointer ${
                        isActive
                          ? 'border-[#090D16] bg-[#090D16] text-white dark:border-white dark:bg-white dark:text-[#090D16]'
                          : isDone
                            ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534] dark:border-emerald-800/60 dark:bg-[#16A34A]/20 dark:text-emerald-300'
                            : 'border-[#E2E5EB] bg-white text-[#475569] hover:text-[#090D16] dark:border-slate-800 dark:bg-[#101726] dark:text-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{item.title}</p>
                        <p
                          className={`text-[11px] truncate ${
                            isActive
                              ? 'text-slate-300 dark:text-slate-600'
                              : isDone
                                ? 'text-[#166534]/80 dark:text-emerald-200/80'
                                : 'text-[#64748B] dark:text-slate-400'
                          }`}
                        >
                          {item.subtitle}
                        </p>
                      </div>
                      {isDone && (
                        <CheckCircle2 className="h-4 w-4 shrink-0 ml-2" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-[8px] border border-[#E2E5EB] bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#101726]">
                <p className="text-xs font-semibold text-[#64748B] mb-0.5 dark:text-slate-400">
                  Como essa regra vai funcionar na prática:
                </p>
                <p className="text-xs font-medium text-[#090D16] leading-relaxed dark:text-slate-100">
                  {plainLanguageSummary}
                </p>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* STEP 1 */}
              {builderStep === 1 && (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                      A. O que faz essa automação disparar?
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, triggerType: 'on_reply' }))}
                        className={`rounded-[10px] border p-4 text-left transition-colors duration-150 cursor-pointer space-y-1.5 ${
                          form.triggerType === 'on_reply'
                            ? 'border-[#090D16] bg-[#090D16] text-white dark:border-white dark:bg-white dark:text-[#090D16]'
                            : 'border-[#E2E5EB] bg-[#F8F9FB] text-[#090D16] hover:bg-white dark:border-slate-800 dark:bg-[#0D1321] dark:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-sm font-semibold">
                            <MessageCircleReply
                              className={`h-4 w-4 ${
                                form.triggerType === 'on_reply'
                                  ? 'text-[#16A34A]'
                                  : 'text-[#64748B]'
                              }`}
                              aria-hidden="true"
                            />
                            Quando o cliente responder
                          </span>
                          {form.triggerType === 'on_reply' && (
                            <Badge variant="green">Selecionado</Badge>
                          )}
                        </div>
                        <p
                          className={`text-xs leading-relaxed ${
                            form.triggerType === 'on_reply'
                              ? 'text-slate-300 dark:text-slate-600'
                              : 'text-[#475569] dark:text-slate-300'
                          }`}
                        >
                          O cliente mandou uma mensagem no WhatsApp (ex: perguntou preço, disse &quot;sim&quot; ou pediu para sair). O robô responde automaticamente.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, triggerType: 'no_reply_timeout' }))}
                        className={`rounded-[10px] border p-4 text-left transition-colors duration-150 cursor-pointer space-y-1.5 ${
                          form.triggerType === 'no_reply_timeout'
                            ? 'border-[#090D16] bg-[#090D16] text-white dark:border-white dark:bg-white dark:text-[#090D16]'
                            : 'border-[#E2E5EB] bg-[#F8F9FB] text-[#090D16] hover:bg-white dark:border-slate-800 dark:bg-[#0D1321] dark:text-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-sm font-semibold">
                            <TimerReset
                              className={`h-4 w-4 ${
                                form.triggerType === 'no_reply_timeout'
                                  ? 'text-[#16A34A]'
                                  : 'text-[#64748B]'
                              }`}
                              aria-hidden="true"
                            />
                            Quando ficar sem resposta (Follow-up)
                          </span>
                          {form.triggerType === 'no_reply_timeout' && (
                            <Badge variant="green">Selecionado</Badge>
                          )}
                        </div>
                        <p
                          className={`text-xs leading-relaxed ${
                            form.triggerType === 'no_reply_timeout'
                              ? 'text-slate-300 dark:text-slate-600'
                              : 'text-[#475569] dark:text-slate-300'
                          }`}
                        >
                          Você mandou mensagem e o cliente não respondeu depois de algumas horas ou dias. O robô envia um lembrete automático.
                        </p>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="auto-name"
                        className="text-xs font-semibold text-[#090D16] dark:text-white"
                      >
                        B. Dê um nome fácil para lembrar dessa regra
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-[#64748B] dark:text-slate-400">
                          Sugestões:
                        </span>
                        {(form.triggerType === 'on_reply'
                          ? [
                              'Responder interesse / preço',
                              'Confirmar agendamento',
                              'Descadastrar quem pedir sair',
                            ]
                          : [
                              'Follow-up 4 horas',
                              'Lembrete 1 dia sem resposta',
                              'Última tentativa 48h',
                            ]
                        ).map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            onClick={() => setForm((f) => ({ ...f, name: suggestion }))}
                            className="rounded-[6px] border border-[#E2E5EB] bg-[#F8F9FB] px-2.5 py-0.5 text-xs font-medium text-[#475569] hover:border-[#090D16] hover:text-[#090D16] cursor-pointer whitespace-nowrap transition-colors dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-white dark:hover:text-white"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Input
                      id="auto-name"
                      type="text"
                      required
                      placeholder={
                        form.triggerType === 'on_reply'
                          ? 'Ex: Responder quem perguntar preço'
                          : 'Ex: Follow-up após 4 horas sem resposta'
                      }
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    />
                  </div>

                  {form.triggerType === 'on_reply' ? (
                    <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-4 dark:border-slate-800 dark:bg-[#0D1321]">
                      <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                        C. Quais palavras do cliente ativam essa resposta?
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        <div className="md:col-span-4">
                          <Select
                            id="auto-match"
                            label="Tipo de verificação"
                            value={form.matchMode}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                matchMode: e.target.value as AutomationMatchMode,
                              }))
                            }
                          >
                            {(Object.keys(MATCH_MODE_LABELS) as AutomationMatchMode[]).map((m) => (
                              <option key={m} value={m}>
                                {MATCH_MODE_LABELS[m]}
                              </option>
                            ))}
                          </Select>
                        </div>

                        <div className="md:col-span-5 space-y-1.5">
                          <Input
                            id="auto-kw"
                            label="Palavras-chave (separadas por vírgula)"
                            type="text"
                            disabled={form.matchMode === 'any'}
                            placeholder="sim, quero, orçamento, preço, agendar"
                            value={form.keywords}
                            onChange={(e) => setForm((f) => ({ ...f, keywords: e.target.value }))}
                          />
                          {form.matchMode !== 'any' && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((f) => ({
                                    ...f,
                                    keywords:
                                      'sim, quero, interesse, valor, preço, orçamento, agendar',
                                  }))
                                }
                                className="rounded-[6px] border border-[#E2E5EB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#475569] hover:border-[#090D16] hover:text-[#090D16] cursor-pointer transition-colors dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300"
                              >
                                + Interesse / Preço
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((f) => ({
                                    ...f,
                                    keywords: 'sair, parar, pare, remover, não quero, cancelar',
                                  }))
                                }
                                className="rounded-[6px] border border-[#E2E5EB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#475569] hover:border-[#090D16] hover:text-[#090D16] cursor-pointer transition-colors dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300"
                              >
                                + Pedidos de sair
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="md:col-span-3 space-y-1">
                          <Input
                            id="auto-delay"
                            label="Espera antes de responder (seg)"
                            type="number"
                            min={0}
                            max={300}
                            value={form.delayBeforeSendSec}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, delayBeforeSendSec: Number(e.target.value) }))
                            }
                            className="tabular-nums"
                          />
                          <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                            Simula leitura humana para não parecer robô.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-4 dark:border-slate-800 dark:bg-[#0D1321]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                          C. Quanto tempo esperar antes de cobrar o cliente?
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[
                            { label: '2 horas', val: 2, unit: 'hours' as const },
                            { label: '4 horas', val: 4, unit: 'hours' as const },
                            { label: '1 dia', val: 1, unit: 'days' as const },
                            { label: '2 dias', val: 2, unit: 'days' as const },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => {
                                setWaitValue(preset.val);
                                setWaitUnit(preset.unit);
                              }}
                              className={`rounded-[6px] border px-2.5 py-1 text-xs font-semibold cursor-pointer whitespace-nowrap tabular-nums transition-colors ${
                                waitValue === preset.val && waitUnit === preset.unit
                                  ? 'border-[#090D16] bg-[#090D16] text-white dark:border-white dark:bg-white dark:text-[#090D16]'
                                  : 'border-[#E2E5EB] bg-white text-[#475569] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                        <div className="md:col-span-3">
                          <Input
                            id="wait-val"
                            label="Quantidade"
                            type="number"
                            min={1}
                            max={365}
                            value={waitValue}
                            onChange={(e) => setWaitValue(Number(e.target.value))}
                            className="tabular-nums"
                          />
                        </div>

                        <div className="md:col-span-3">
                          <Select
                            id="wait-unit"
                            label="Unidade"
                            value={waitUnit}
                            onChange={(e) =>
                              setWaitUnit(e.target.value as 'minutes' | 'hours' | 'days')
                            }
                          >
                            <option value="minutes">Minutos</option>
                            <option value="hours">Horas</option>
                            <option value="days">Dias</option>
                          </Select>
                        </div>

                        <div className="md:col-span-6 text-xs text-[#475569] leading-relaxed pt-2 md:pt-4 dark:text-slate-300">
                          Se a última mensagem da conversa foi sua e o lead não respondeu após{' '}
                          <strong className="font-semibold text-[#090D16] tabular-nums dark:text-white">
                            {formatMinutesDuration(computeWaitMinutes(waitValue, waitUnit))}
                          </strong>
                          , o lembrete será enviado automaticamente.
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Select
                      id="auto-instance"
                      label="D. Qual WhatsApp vai responder?"
                      value={form.instanceId}
                      onChange={(e) => setForm((f) => ({ ...f, instanceId: e.target.value }))}
                    >
                      <option value="all">Todos os WhatsApps conectados</option>
                      {instances.map((inst) => (
                        <option key={inst.id} value={inst.id}>
                          {inst.name} ({inst.status === 'connected' ? 'Online' : 'Offline'})
                        </option>
                      ))}
                    </Select>

                    <Select
                      id="auto-stage"
                      label="E. Para quais leads essa regra vale?"
                      value={form.targetStage}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          targetStage: e.target.value as AutomationRule['targetStage'],
                        }))
                      }
                    >
                      <option value="todos">Qualquer lead ativo (recomendado)</option>
                      <option value="novo">Somente leads Novos</option>
                      <option value="contatado">Somente já Contatados</option>
                      <option value="respondeu">Somente quem já Respondeu</option>
                      <option value="qualificado">Somente Qualificados</option>
                    </Select>
                  </div>
                </div>
              )}

              {/* STEP 2 */}
              {builderStep === 2 && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#090D16] tabular-nums dark:text-white">
                        Escreva a mensagem que o robô vai enviar ({form.messagePool.length}/10 opções)
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400">
                        Crie 2 ou 3 opções parecidas para o sistema alternar os textos e manter a conversa natural.
                      </p>
                    </div>

                    {form.messagePool.length > 1 && (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#64748B] whitespace-nowrap dark:text-slate-400">
                          Alternar como:
                        </span>
                        <Select
                          aria-label="Modo de alternância das mensagens"
                          value={form.drawStrategy}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, drawStrategy: e.target.value as DrawStrategy }))
                          }
                          className="h-9 text-xs"
                        >
                          {(Object.keys(DRAW_STRATEGY_LABELS) as DrawStrategy[]).map((key) => (
                            <option key={key} value={key}>
                              {DRAW_STRATEGY_LABELS[key]}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-7 space-y-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {form.messagePool.map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setActiveVarIdx(idx);
                              setDrawnPreview(null);
                            }}
                            className={`rounded-[8px] px-3 py-1.5 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                              safeActiveVarIdx === idx
                                ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                                : 'border border-[#E2E5EB] bg-white text-[#475569] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300'
                            }`}
                          >
                            Mensagem {idx + 1}
                          </button>
                        ))}
                        {form.messagePool.length < 10 && (
                          <Button variant="secondary" size="xs" onClick={handleAddPoolVariation}>
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Adicionar opção</span>
                          </Button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-[#64748B] mr-1 dark:text-slate-400">
                          Inserir no texto:
                        </span>
                        {[
                          { label: '+ Saudação (Bom dia/tarde)', token: '{{saudacao}}' },
                          { label: '+ Nome do cliente', token: '{{nome}}' },
                          { label: '+ Empresa', token: '{{empresa}}' },
                          { label: '+ Oi / Olá variado', token: '{Oi|Olá}' },
                        ].map((btn) => (
                          <button
                            key={btn.token}
                            type="button"
                            onClick={() => handleInsertVariable(btn.token)}
                            className="rounded-[6px] border border-[#E2E5EB] bg-[#F8F9FB] px-2.5 py-1 text-xs font-medium text-[#475569] hover:border-[#090D16] hover:text-[#090D16] cursor-pointer whitespace-nowrap transition-colors dark:border-slate-700 dark:bg-[#0D1321] dark:text-slate-300 dark:hover:border-white dark:hover:text-white"
                          >
                            {btn.label}
                          </button>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor={`auto-var-${safeActiveVarIdx}`}
                            className="text-xs font-semibold text-[#090D16] dark:text-white"
                          >
                            Texto da Mensagem {safeActiveVarIdx + 1}
                          </label>
                          {form.messagePool.length > 1 && (
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => handleRemovePoolVariation(safeActiveVarIdx)}
                              className="text-[#DC2626]"
                            >
                              Remover esta opção
                            </Button>
                          )}
                        </div>
                        <Textarea
                          id={`auto-var-${safeActiveVarIdx}`}
                          rows={5}
                          value={form.messagePool[safeActiveVarIdx] || ''}
                          onChange={(e) => handleUpdatePoolItem(safeActiveVarIdx, e.target.value)}
                          placeholder="Ex: {{saudacao}}, {{nome}}! Obrigado pelo retorno. Posso te passar os detalhes?"
                        />
                      </div>
                    </div>

                    <div className="lg:col-span-5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                          Como o cliente vai receber no WhatsApp
                        </p>
                        {form.messagePool.length > 1 && (
                          <Button variant="secondary" size="xs" onClick={handleTestDrawPreview}>
                            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Sortear outra</span>
                          </Button>
                        )}
                      </div>

                      <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-3 min-h-[175px] dark:border-slate-800 dark:bg-[#0D1321]">
                        <div className="flex items-center justify-between text-xs text-[#64748B] border-b border-[#E2E5EB] pb-2 dark:border-slate-800 dark:text-slate-400">
                          <span>Simulando para: {sampleLead.name}</span>
                          <Badge variant="green">
                            Opção #{previewRenderedMessage.index + 1}/{form.messagePool.length}
                          </Badge>
                        </div>

                        <div className="ml-auto max-w-[92%] rounded-[10px] rounded-tr-xs border border-[#BBF7D0] bg-[#DCFCE7] px-3.5 py-2.5 text-sm text-[#090D16] whitespace-pre-wrap leading-relaxed dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-slate-100">
                          {previewRenderedMessage.text || 'Digite sua mensagem ao lado para visualizar aqui...'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3 */}
              {builderStep === 3 && (
                <div className="space-y-5">
                  <div className="rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 space-y-2 dark:border-slate-800 dark:bg-[#0D1321]">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                      <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                        Revise antes de salvar sua automação
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                      <div>
                        <p className="text-[#64748B] dark:text-slate-400">Nome</p>
                        <p className="font-semibold text-[#090D16] truncate dark:text-white">
                          {form.name || 'Sem nome'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B] dark:text-slate-400">Gatilho</p>
                        <p className="font-semibold text-[#090D16] dark:text-slate-200">
                          {TRIGGER_TYPE_LABELS[form.triggerType]}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B] dark:text-slate-400">Mensagens prontas</p>
                        <p className="font-semibold text-[#166534] tabular-nums dark:text-emerald-300">
                          {form.messagePool.filter((m) => m.trim().length >= 3).length} opção(ões)
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-[10px] border border-[#E2E5EB] bg-white p-4 space-y-2 dark:border-slate-800 dark:bg-[#101726]">
                      <Select
                        id="auto-next"
                        label="Depois que o robô enviar, o que fazer com o lead?"
                        value={form.nextStage}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            nextStage: e.target.value as AutomationNextStage,
                          }))
                        }
                      >
                        <option value="keep">Manter no estágio atual</option>
                        <option value="qualificado">Mover para Qualificado (recomendado p/ interesse)</option>
                        <option value="contatado">Mover para Contatado</option>
                        <option value="respondeu">Mover para Respondeu</option>
                        <option value="novo">Mover para Novo</option>
                        <option value="descartado">Mover para Descartado (recomendado p/ sair)</option>
                      </Select>
                      <p className="text-xs text-[#64748B] dark:text-slate-400">
                        Organiza sua Base de Leads automaticamente sem você precisar mudar manualmente.
                      </p>
                    </div>

                    <div className="rounded-[10px] border border-[#E2E5EB] bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-[#101726]">
                      <span className="block text-xs font-semibold text-[#090D16] dark:text-white">
                        Horário de funcionamento desta regra
                      </span>
                      <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={form.onlyBusinessHours}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, onlyBusinessHours: e.target.checked }))
                          }
                          className="rounded border-[#CBD5E1] accent-[#16A34A]"
                        />
                        <span>Enviar somente em horário comercial (Segunda a Sexta)</span>
                      </label>

                      {form.onlyBusinessHours ? (
                        <div className="flex items-center gap-2 text-xs text-[#475569] tabular-nums dark:text-slate-300">
                          <span>Das</span>
                          <input
                            aria-label="Hora inicial"
                            type="number"
                            min={0}
                            max={23}
                            value={form.startHour}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, startHour: Number(e.target.value) }))
                            }
                            className="w-16 rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] px-2 py-1.5 text-center text-[#090D16] tabular-nums dark:border-slate-700 dark:bg-[#0D1321] dark:text-white"
                          />
                          <span>h até</span>
                          <input
                            aria-label="Hora final"
                            type="number"
                            min={0}
                            max={23}
                            value={form.endHour}
                            onChange={(e) =>
                              setForm((f) => ({ ...f, endHour: Number(e.target.value) }))
                            }
                            className="w-16 rounded-[8px] border border-[#E2E5EB] bg-[#F8F9FB] px-2 py-1.5 text-center text-[#090D16] tabular-nums dark:border-slate-700 dark:bg-[#0D1321] dark:text-white"
                          />
                          <span>h</span>
                        </div>
                      ) : (
                        <p className="text-xs text-[#64748B] dark:text-slate-400">
                          Desmarcado: o robô responde 24 horas por dia, inclusive fins de semana.
                        </p>
                      )}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-4 rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] px-4 py-3 cursor-pointer dark:border-slate-800 dark:bg-[#0D1321]">
                    <div>
                      <p className="text-xs font-semibold text-[#090D16] dark:text-white">
                        Deixar essa automação ativa assim que salvar
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-slate-400">
                        Você pode pausar ou ativar qualquer regra a qualquer momento.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={form.enabled}
                      onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                      className="h-4 w-4 rounded border-[#CBD5E1] accent-[#16A34A]"
                    />
                  </label>

                  <div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setShowAdvancedRuleOpts((v) => !v)}
                    >
                      {showAdvancedRuleOpts ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ocultar limites extras anti-spam</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ajustes extras de proteção anti-spam e modo teste (opcional)</span>
                        </>
                      )}
                    </Button>

                    {showAdvancedRuleOpts && (
                      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] p-4 dark:border-slate-800 dark:bg-[#0D1321]">
                        <Input
                          id="auto-max"
                          label="Máximo de envios por cliente"
                          type="number"
                          min={1}
                          max={20}
                          value={form.maxExecutionsPerLead}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, maxExecutionsPerLead: Number(e.target.value) }))
                          }
                          className="tabular-nums"
                        />

                        <Input
                          id="auto-cool"
                          label="Intervalo mínimo p/ repetir (min)"
                          type="number"
                          min={0}
                          max={10080}
                          value={form.cooldownMinutes}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, cooldownMinutes: Number(e.target.value) }))
                          }
                          className="tabular-nums"
                        />

                        <Select
                          id="auto-mode"
                          label="Modo de execução"
                          value={form.mode}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, mode: e.target.value as CampaignMode }))
                          }
                        >
                          <option value="real">Disparo Real (WhatsApp)</option>
                          <option value="simulacao">Modo Teste (sem enviar)</option>
                        </Select>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {formError && <Alert variant="error">{formError}</Alert>}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E5EB] pt-4 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setShowBuilder(false);
                      setEditingId(null);
                      setFormError('');
                    }}
                  >
                    Cancelar
                  </Button>
                  {builderStep > 1 && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setFormError('');
                        setBuilderStep((s) => (s === 3 ? 2 : 1));
                      }}
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Voltar</span>
                    </Button>
                  )}
                </div>

                {builderStep < 3 ? (
                  <Button variant="carbon" onClick={handleNextBuilderStep}>
                    <span>Próximo passo</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button type="submit" variant="primary" disabled={saving}>
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {saving
                        ? 'Salvando...'
                        : editingId
                          ? 'Salvar Alterações'
                          : 'Salvar e Finalizar Regra'}
                    </span>
                  </Button>
                )}
              </div>
            </div>
          </form>
        </Card>
      )}

      {/* Rules List */}
      {subTab === 'rules' && (
        <Card padding="none" className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E5EB] bg-[#F8F9FB] px-5 py-3.5 dark:border-slate-800 dark:bg-[#0D1321]">
            <h3 className="text-sm font-semibold text-[#090D16] dark:text-white font-display">
              Regras Configuradas
            </h3>
            <Badge variant="gray">{automations.length} regra(s)</Badge>
          </div>

          {automations.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText className="h-6 w-6" aria-hidden="true" />}
              title="Nenhuma regra automática criada ainda"
              description="Crie sua primeira regra do zero em 3 passos simples ou comece com um dos nossos 4 modelos prontos."
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button variant="primary" onClick={() => openNewBuilder()}>
                    <span>Criar passo a passo do zero</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" onClick={() => setSubTab('presets')}>
                    Ver Modelos Prontos
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="divide-y divide-[#E2E5EB] dark:divide-slate-800">
              {automations.map((rule) => {
                const instName =
                  rule.instanceId === 'all'
                    ? 'Todas as instâncias'
                    : instances.find((i) => i.id === rule.instanceId)?.name ||
                      'Instância removida';

                return (
                  <div
                    key={rule.id}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F8F9FB] transition-colors duration-150 dark:hover:bg-[#161F33]"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={rule.enabled ? 'green' : 'gray'}>
                          {rule.enabled ? (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{rule.enabled ? 'Ativa' : 'Pausada'}</span>
                        </Badge>
                        <h4 className="text-sm font-semibold text-[#090D16] dark:text-white">
                          {rule.name}
                        </h4>
                        <Badge variant="blue">{TRIGGER_TYPE_LABELS[rule.triggerType]}</Badge>
                        {rule.mode === 'simulacao' && (
                          <Badge variant="amber">Modo Simulação</Badge>
                        )}
                      </div>

                      <p className="text-xs text-[#475569] dark:text-slate-300">
                        {rule.triggerType === 'on_reply' ? (
                          <>
                            Se responder:{' '}
                            <strong className="font-semibold text-[#090D16] dark:text-white">
                              {MATCH_MODE_LABELS[rule.matchMode]}
                            </strong>
                            {rule.matchMode !== 'any' && rule.keywords && (
                              <> ({rule.keywords})</>
                            )}
                            {' · '}Espera:{' '}
                            <span className="font-semibold text-[#090D16] tabular-nums dark:text-white">
                              {rule.delayBeforeSendSec}s
                            </span>
                          </>
                        ) : (
                          <>
                            Após{' '}
                            <strong className="font-semibold text-[#090D16] tabular-nums dark:text-white">
                              {formatMinutesDuration(rule.waitMinutes)}
                            </strong>{' '}
                            sem resposta
                          </>
                        )}
                        {' · '}WhatsApp: {instName}
                        {' · '}Máx/lead:{' '}
                        <span className="font-semibold text-[#090D16] tabular-nums dark:text-white">
                          {rule.maxExecutionsPerLead}x
                        </span>
                        {rule.onlyBusinessHours && (
                          <>
                            {' · '}Comercial:{' '}
                            <span className="font-semibold text-[#090D16] tabular-nums dark:text-white">
                              {rule.startHour}h–{rule.endHour}h
                            </span>
                          </>
                        )}
                      </p>

                      <p className="text-xs text-[#64748B] truncate max-w-3xl dark:text-slate-400">
                        Resposta:{' '}
                        <span className="font-medium text-[#090D16] tabular-nums dark:text-slate-200">
                          {resolveEffectivePool(rule.messagePool, rule.messageTemplate).length}{' '}
                          opção(ões)
                        </span>{' '}
                        · &quot;{rule.messageTemplate}&quot;
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Badge variant="gray">{rule.triggeredCount} disparo(s)</Badge>

                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => onToggleRuleEnabled(rule)}
                      >
                        {rule.enabled ? 'Pausar' : 'Ativar'}
                      </Button>

                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => openEditBuilder(rule)}
                        aria-label={`Editar ${rule.name}`}
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>

                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() =>
                          openNewBuilder({
                            name: `${rule.name} (Cópia)`,
                            enabled: false,
                            triggerType: rule.triggerType,
                            instanceId: rule.instanceId,
                            targetStage: rule.targetStage,
                            matchMode: rule.matchMode,
                            keywords: rule.keywords,
                            waitMinutes: rule.waitMinutes,
                            delayBeforeSendSec: rule.delayBeforeSendSec,
                            maxExecutionsPerLead: rule.maxExecutionsPerLead,
                            cooldownMinutes: rule.cooldownMinutes,
                            onlyBusinessHours: rule.onlyBusinessHours,
                            startHour: rule.startHour,
                            endHour: rule.endHour,
                            messageTemplate: rule.messageTemplate,
                            drawStrategy: rule.drawStrategy || 'shuffle_no_repeat',
                            messagePool: resolveEffectivePool(
                              rule.messagePool,
                              rule.messageTemplate
                            ),
                            nextStage: rule.nextStage,
                            mode: rule.mode,
                          })
                        }
                        aria-label={`Duplicar ${rule.name}`}
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>

                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => onDeleteAutomation(rule)}
                        aria-label={`Excluir ${rule.name}`}
                        className="text-[#64748B] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Sub-Tab 4: Audit Logs */}
      {subTab === 'logs' && (
        <Card padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E5EB] bg-[#F8F9FB] px-5 py-3.5 dark:border-slate-800 dark:bg-[#0D1321]">
            <div>
              <h3 className="text-sm font-semibold text-[#090D16] dark:text-white font-display">
                Histórico de Execuções Automáticas
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Registro de cada resposta automática e follow-up disparado.
              </p>
            </div>

            <div className="inline-flex items-center gap-0.5 rounded-[8px] border border-[#E2E5EB] bg-white p-0.5 dark:border-slate-700 dark:bg-[#101726]">
              {(['all', 'sent', 'simulated', 'failed'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setLogFilter(status)}
                  className={`rounded-[6px] px-3 py-1 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    logFilter === status
                      ? 'bg-[#090D16] text-white dark:bg-white dark:text-[#090D16]'
                      : 'text-[#64748B] hover:text-[#090D16] dark:text-slate-400'
                  }`}
                >
                  {status === 'all'
                    ? 'Todos'
                    : status === 'sent'
                      ? 'Enviados'
                      : status === 'simulated'
                        ? 'Simulados'
                        : 'Falhas'}
                </button>
              ))}
            </div>
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={<Clock className="h-6 w-6" aria-hidden="true" />}
              title="Nenhuma execução registrada"
              description="Nenhuma execução encontrada para este filtro até o momento."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E2E5EB] bg-[#F8F9FB] text-xs font-semibold text-[#475569] dark:border-slate-800 dark:bg-[#0D1321] dark:text-slate-300">
                    <th className="px-4 py-3">Regra</th>
                    <th className="px-4 py-3">Lead</th>
                    <th className="px-4 py-3">Motivo do Gatilho</th>
                    <th className="px-4 py-3">Mensagem Disparada</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E5EB] text-xs dark:divide-slate-800">
                  {filteredLogs.slice(0, 30).map((log) => (
                    <tr
                      key={log.id}
                      className="hover:bg-[#F8F9FB] transition-colors duration-150 dark:hover:bg-[#161F33]"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-semibold text-[#090D16] dark:text-white">
                          {log.automationName}
                        </p>
                        <p className="text-xs text-[#64748B] dark:text-slate-400">
                          {log.triggerType === 'on_reply' ? 'Por resposta' : 'Por silêncio'}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-semibold text-[#090D16] dark:text-slate-100">
                          {log.leadName}
                        </p>
                        <p className="font-mono text-xs text-[#64748B] dark:text-slate-400">
                          {formatPhoneDisplay(log.phone)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-[#475569] max-w-[200px] truncate dark:text-slate-300">
                        {log.matchedContext || '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#475569] max-w-[260px] truncate dark:text-slate-300">
                        {log.sentBody}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Badge
                          variant={
                            log.status === 'sent'
                              ? 'green'
                              : log.status === 'simulated'
                                ? 'blue'
                                : 'red'
                          }
                        >
                          {log.status === 'failed' ? (
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {log.status === 'sent'
                              ? 'Enviada'
                              : log.status === 'simulated'
                                ? 'Simulada'
                                : `Falha${log.errorMessage ? `: ${log.errorMessage}` : ''}`}
                          </span>
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
