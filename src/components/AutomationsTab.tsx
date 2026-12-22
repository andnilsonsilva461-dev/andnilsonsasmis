import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  FlaskConical,
  HelpCircle,
  History,
  ListChecks,
  MessageCircleReply,
  MessageSquareText,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  TimerReset,
  Trash2,
  Workflow,
  X,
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
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Select,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Td,
  Th,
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
  categoryLabel: string;
  title: string;
  subtitle: string;
  specs: {
    trigger: string;
    audience: string;
    action: string;
    limits: string;
  };
  data: AutomationRuleInput;
}

const PRESET_BLUEPRINTS: PresetBlueprint[] = [
  {
    categoryLabel: 'Resposta imediata · Qualificação',
    title: 'Qualificação por Interesse Positivo',
    subtitle:
      'Identifica sinais comerciais na resposta do lead (sim, valor, preço, orçamento, agendar) e responde automaticamente com variação natural.',
    specs: {
      trigger: 'Quando cliente responder palavras-chave de interesse',
      audience: 'Leads ativos · Canal e etapa configuráveis',
      action: 'Aguarda 12s, envia resposta sorteada e move para Qualificado',
      limits: 'Máx. 1 envio por lead · Cooldown 24h · Ativo 24/7',
    },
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
    categoryLabel: 'Resposta imediata · Compliance / LGPD',
    title: 'Opt-out e Descadastramento Automático',
    subtitle:
      'Reconhece pedidos explícitos de remoção ou bloqueio, confirma o descadastro com cordialidade e move o contato para Descartado.',
    specs: {
      trigger: 'Quando cliente responder "sair", "parar", "cancelar" ou similar',
      audience: 'Todos os contatos ativos · Canal configurável',
      action: 'Aguarda 6s, confirma remoção e move para Descartado',
      limits: 'Máx. 1 envio por lead · Cooldown 72h · Ativo 24/7',
    },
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
    categoryLabel: 'Follow-up por silêncio · 1ª tentativa',
    title: 'Follow-up 01 — Lembrete após 4 horas',
    subtitle:
      'Retoma contato automaticamente quando o último envio foi seu e o lead permaneceu 4 horas sem responder dentro do horário comercial.',
    specs: {
      trigger: 'Após 4 horas sem resposta após sua última mensagem',
      audience: 'Leads na etapa Contatado · Canal configurável',
      action: 'Envia lembrete natural e mantém o estágio atual',
      limits: 'Máx. 1 envio por lead · Janela 08h–19h (Seg–Sex)',
    },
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
    categoryLabel: 'Follow-up por silêncio · Encerramento',
    title: 'Follow-up 02 — Break-up após 48 horas',
    subtitle:
      'Último toque cordial após 2 dias sem retorno para encerrar a cadência comercial sem insistência excessiva e higienizar o funil.',
    specs: {
      trigger: 'Após 48 horas (2 dias) sem resposta do lead',
      audience: 'Leads na etapa Contatado · Canal configurável',
      action: 'Envia mensagem de encerramento e move para Descartado',
      limits: 'Máx. 1 envio por lead · Janela 09h–18h (Seg–Sex)',
    },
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
    step: '01. Gatilho e público',
    title: 'Defina quando a regra atua',
    desc: 'Escolha entre responder palavras-chave recebidas ou retomar contatos parados após X horas, selecionando instância e etapa alvo.',
  },
  {
    step: '02. Mensagens e variações',
    title: 'Personalize o conteúdo',
    desc: 'Escreva até 10 variações com variáveis dinâmicas ({{nome}}, {{empresa}}, {{saudacao}}) e confira a prévia exata antes de ativar.',
  },
  {
    step: '03. Fluxo e limites',
    title: 'Controle horário e frequência',
    desc: 'Determine a etapa de destino no funil, janela comercial, máximo de envios por lead e modo real ou simulação.',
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
  const [ruleSearch, setRuleSearch] = useState('');
  const [ruleTypeFilter, setRuleTypeFilter] = useState<'all' | 'on_reply' | 'no_reply_timeout'>('all');
  const [showHowTo, setShowHowTo] = useState(false);
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderStep, setBuilderStep] = useState<1 | 2 | 3>(1);
  const [activeVarIdx, setActiveVarIdx] = useState(0);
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
  const [logPage, setLogPage] = useState(1);
  const LOGS_PAGE_SIZE = 20;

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

  const filteredRules = useMemo(() => {
    const query = ruleSearch.trim().toLowerCase();
    return automations.filter((rule) => {
      if (ruleTypeFilter !== 'all' && rule.triggerType !== ruleTypeFilter) {
        return false;
      }
      if (!query) return true;
      return (
        rule.name.toLowerCase().includes(query) ||
        rule.keywords.toLowerCase().includes(query) ||
        rule.messageTemplate.toLowerCase().includes(query)
      );
    });
  }, [automations, ruleSearch, ruleTypeFilter]);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return automationLogs;
    return automationLogs.filter((l) => l.status === logFilter);
  }, [automationLogs, logFilter]);

  const logTotalPages = Math.max(1, Math.ceil(filteredLogs.length / LOGS_PAGE_SIZE));
  const safeLogPage = Math.min(logPage, logTotalPages);
  const paginatedLogs = useMemo(
    () =>
      filteredLogs.slice(
        (safeLogPage - 1) * LOGS_PAGE_SIZE,
        safeLogPage * LOGS_PAGE_SIZE
      ),
    [filteredLogs, safeLogPage]
  );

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

  const configuredSpecRows = useMemo(() => {
    const validMsgsCount = form.messagePool.filter((m) => m.trim().length >= 3).length;
    const instanceLabel =
      form.instanceId === 'all'
        ? 'Todos os WhatsApps conectados'
        : instances.find((i) => i.id === form.instanceId)?.name || 'Instância selecionada';

    const criterionLabel =
      form.triggerType === 'on_reply'
        ? form.matchMode === 'any'
          ? 'Qualquer mensagem recebida'
          : `${MATCH_MODE_LABELS[form.matchMode]} (${form.keywords.trim() || 'não definido'})`
        : `${formatMinutesDuration(computeWaitMinutes(waitValue, waitUnit))} sem retorno`;

    const targetStageLabel =
      form.targetStage === 'todos' ? 'Todos os leads ativos' : STAGE_LABELS[form.targetStage];

    const windowLabel = form.onlyBusinessHours
      ? `${form.startHour}h às ${form.endHour}h (Seg–Sex)`
      : '24 horas por dia (7 dias)';

    return [
      { label: 'Regra', value: form.name.trim() || 'Ainda sem nome' },
      { label: 'Gatilho', value: TRIGGER_TYPE_LABELS[form.triggerType] },
      { label: 'Critério', value: criterionLabel },
      { label: 'Canal WhatsApp', value: instanceLabel },
      { label: 'Público-alvo', value: targetStageLabel },
      {
        label: 'Mensagens',
        value: `${validMsgsCount} variação(ões) · ${
          form.triggerType === 'on_reply' ? `Espera ${form.delayBeforeSendSec}s` : 'Envio no scan'
        }`,
      },
      { label: 'Pós-envio', value: NEXT_STAGE_LABELS[form.nextStage] },
      { label: 'Janela', value: windowLabel },
      {
        label: 'Proteção',
        value: `Máx. ${form.maxExecutionsPerLead}x/lead · Intervalo ${formatMinutesDuration(form.cooldownMinutes)}`,
      },
      {
        label: 'Execução',
        value: `${form.mode === 'real' ? 'Disparo Real' : 'Modo Simulação'} · ${
          form.enabled ? 'Ativa ao salvar' : 'Pausada ao salvar'
        }`,
      },
    ];
  }, [form, waitValue, waitUnit, instances]);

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
        setFormError('Informe um nome identificador para esta automação antes de avançar.');
        return false;
      }
      if (
        form.triggerType === 'on_reply' &&
        form.matchMode !== 'any' &&
        !form.keywords.trim()
      ) {
        setFormError(
          'Defina pelo menos uma palavra-chave (ou selecione "Qualquer mensagem recebida").'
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
        setFormError('Escreva pelo menos 1 variação de resposta com no mínimo 3 caracteres.');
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
        breadcrumbs={[{ label: 'Execução' }, { label: 'Automações' }]}
        icon={<Workflow className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        title="Automações & Follow-up"
        subtitle="Especifique e configure manualmente cada regra de resposta automática, cadência de follow-up e janela de envio."
        status={
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${
              autoEngineEnabled
                ? 'text-[#15803D] dark:text-emerald-400'
                : 'text-[#667085] dark:text-slate-400'
            }`}
          >
            {autoEngineEnabled ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{autoEngineEnabled ? 'Motor ativo' : 'Motor pausado'}</span>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowHowTo((v) => !v)}
              className="whitespace-nowrap shrink-0"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>{showHowTo ? 'Ocultar guia' : 'Como funciona'}</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => onToggleAutoEngine(!autoEngineEnabled)}
              className="whitespace-nowrap shrink-0"
            >
              {autoEngineEnabled ? (
                <>
                  <Pause className="h-4 w-4" aria-hidden="true" />
                  <span>Pausar motor</span>
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Ativar motor</span>
                </>
              )}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleScanNow}
              disabled={scanning}
              className="whitespace-nowrap shrink-0 tabular-nums"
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
              variant={showBuilder ? 'secondary' : 'primary'}
              onClick={() => (showBuilder ? setShowBuilder(false) : openNewBuilder())}
              className="whitespace-nowrap shrink-0"
            >
              {showBuilder ? (
                <>
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>Fechar Configurador</span>
                </>
              ) : (
                <>
                  <Plus className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                  <span>Nova Automação</span>
                </>
              )}
            </Button>
          </div>
        }
      />

      {/* Enterprise 4-Column Summary Bar */}
      <div className="rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622] grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#EAECF0] dark:divide-slate-800 overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
        <div className="p-4 sm:px-5 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Regras ativas
          </p>
          <p className="text-2xl font-semibold text-[#101828] dark:text-white font-display tabular-nums tracking-tight">
            {activeCount}
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400 tabular-nums">
            de {automations.length} configurada(s)
          </p>
        </div>

        <div className="p-4 sm:px-5 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Gatilhos por resposta
          </p>
          <p className="text-2xl font-semibold text-[#101828] dark:text-white font-display tabular-nums tracking-tight">
            {replyRulesCount}
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400">
            Palavras-chave e intenção
          </p>
        </div>

        <div className="p-4 sm:px-5 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Follow-ups por silêncio
          </p>
          <p className="text-2xl font-semibold text-[#101828] dark:text-white font-display tabular-nums tracking-tight">
            {timeoutRulesCount}
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400 tabular-nums">
            {pendingFollowupsNow.length} pendente(s) para envio
          </p>
        </div>

        <div className="p-4 sm:px-5 space-y-1">
          <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
            Execuções registradas
          </p>
          <p className="text-2xl font-semibold text-[#101828] dark:text-white font-display tabular-nums tracking-tight">
            {automationLogs.length}
          </p>
          <p className="text-xs text-[#667085] dark:text-slate-400">
            Histórico real e simulado
          </p>
        </div>
      </div>

      {/* Collapsible Setup Overview */}
      {showHowTo && (
        <div className="rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622] overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAECF0] bg-[#F9FAFB] px-5 py-3 dark:border-slate-800 dark:bg-[#0E131D]">
            <div>
              <h3 className="text-xs font-semibold text-[#101828] dark:text-white">
                Estrutura de configuração manual em 3 etapas
              </h3>
              <p className="text-xs text-[#667085] dark:text-slate-400">
                Cada regra possui especificação transparente e só entra em operação após você salvar e ativar.
              </p>
            </div>
            {!showBuilder && (
              <Button variant="secondary" size="xs" onClick={() => openNewBuilder()}>
                <span>Configurar nova regra</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[#EAECF0] dark:divide-slate-800">
            {HOW_TO_AUTOMATION_STEPS.map((item) => (
              <div key={item.step} className="p-5 space-y-1.5">
                <p className="text-xs font-semibold text-[#16A36A] dark:text-emerald-400">
                  {item.step}
                </p>
                <p className="text-sm font-semibold text-[#101828] dark:text-white">
                  {item.title}
                </p>
                <p className="text-xs text-[#475467] leading-relaxed dark:text-slate-300">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {scanFeedback && <Alert variant="info">{scanFeedback}</Alert>}

      {/* Primary Workspace Sub-Navigation */}
      <Tabs
        variant="underline"
        value={subTab}
        onChange={(id) => setSubTab(id as typeof subTab)}
        items={[
          {
            id: 'rules',
            label: 'Minhas Regras',
            count: automations.length,
            icon: <ListChecks className="h-4 w-4" aria-hidden="true" />,
          },
          {
            id: 'presets',
            label: 'Catálogo de Especificações',
            count: PRESET_BLUEPRINTS.length,
            icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
          },
          {
            id: 'simulator',
            label: 'Simulador',
            icon: <FlaskConical className="h-4 w-4" aria-hidden="true" />,
          },
          {
            id: 'logs',
            label: 'Histórico',
            count: automationLogs.length,
            icon: <History className="h-4 w-4" aria-hidden="true" />,
          },
        ]}
      />

      {/* Sub-Tab 1: User Configuration Studio (when open) */}
      {subTab === 'rules' && showBuilder && (
        <Card padding="none" className="overflow-hidden">
          <form onSubmit={handleSaveRule}>
            {/* Studio Header & Stepper */}
            <div className="border-b border-[#EAECF0] bg-[#F9FAFB] px-6 py-4 dark:border-slate-800 dark:bg-[#0E131D] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#101828] dark:text-white font-display">
                    {editingId
                      ? `Configurar automação: ${form.name || 'Regra existente'}`
                      : 'Configurar nova automação'}
                  </h3>
                  <p className="text-xs text-[#667085] dark:text-slate-400 mt-0.5">
                    Defina cada critério manualmente. A especificação ao lado atualiza em tempo real conforme suas escolhas.
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setSubTab('presets')}
                  className="whitespace-nowrap shrink-0"
                >
                  Consultar catálogo de modelos
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  {
                    step: 1 as const,
                    title: '01. Gatilho e público',
                    subtitle: 'Quando dispara e para quem',
                  },
                  {
                    step: 2 as const,
                    title: '02. Mensagem e variações',
                    subtitle: 'Texto enviado e rodízio',
                  },
                  {
                    step: 3 as const,
                    title: '03. Fluxo, janela e limites',
                    subtitle: 'Etapa, horário e anti-spam',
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
                          ? 'border-[#16A36A] bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-[#16A36A] dark:bg-[#111622] dark:text-white'
                          : isDone
                            ? 'border-[#BBF7D0] bg-[#ECFDF5]/60 text-[#15803D] dark:border-emerald-800/60 dark:bg-[#16A36A]/10 dark:text-emerald-300'
                            : 'border-[#EAECF0] bg-white/70 text-[#475467] hover:text-[#101828] dark:border-slate-800 dark:bg-[#111622]/70 dark:text-slate-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{item.title}</p>
                        <p
                          className={`text-[11px] truncate ${
                            isActive
                              ? 'text-[#667085] dark:text-slate-400'
                              : isDone
                                ? 'text-[#15803D]/80 dark:text-emerald-200/80'
                                : 'text-[#667085] dark:text-slate-400'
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
            </div>

            {/* 2-Column Studio Body: Left = Controls, Right = Live Specification & WhatsApp Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-[#EAECF0] dark:divide-slate-800">
              <div className="lg:col-span-7 p-6 space-y-6">
                {/* STEP 1 */}
                {builderStep === 1 && (
                  <div className="space-y-6">
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-[#101828] dark:text-white">
                        Tipo de gatilho
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, triggerType: 'on_reply' }))}
                          className={`rounded-[8px] border p-4 text-left transition-colors duration-150 cursor-pointer space-y-1.5 ${
                            form.triggerType === 'on_reply'
                              ? 'border-[#16A36A] bg-[#ECFDF5]/50 text-[#101828] dark:border-[#16A36A] dark:bg-[#16A36A]/15 dark:text-white'
                              : 'border-[#EAECF0] bg-white text-[#101828] hover:border-[#D0D5DD] dark:border-slate-800 dark:bg-[#0E131D] dark:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-sm font-semibold">
                              <MessageCircleReply
                                className={`h-4 w-4 ${
                                  form.triggerType === 'on_reply'
                                    ? 'text-[#16A36A]'
                                    : 'text-[#667085]'
                                }`}
                                aria-hidden="true"
                              />
                              Quando o cliente responder
                            </span>
                            {form.triggerType === 'on_reply' && (
                              <CheckCircle2 className="h-4 w-4 text-[#16A36A] shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <p className="text-xs leading-relaxed text-[#667085] dark:text-slate-400">
                            Dispara automaticamente ao detectar palavras-chave ou qualquer resposta recebida no WhatsApp.
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setForm((f) => ({ ...f, triggerType: 'no_reply_timeout' }))
                          }
                          className={`rounded-[8px] border p-4 text-left transition-colors duration-150 cursor-pointer space-y-1.5 ${
                            form.triggerType === 'no_reply_timeout'
                              ? 'border-[#16A36A] bg-[#ECFDF5]/50 text-[#101828] dark:border-[#16A36A] dark:bg-[#16A36A]/15 dark:text-white'
                              : 'border-[#EAECF0] bg-white text-[#101828] hover:border-[#D0D5DD] dark:border-slate-800 dark:bg-[#0E131D] dark:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-sm font-semibold">
                              <TimerReset
                                className={`h-4 w-4 ${
                                  form.triggerType === 'no_reply_timeout'
                                    ? 'text-[#16A36A]'
                                    : 'text-[#667085]'
                                }`}
                                aria-hidden="true"
                              />
                              Follow-up por silêncio
                            </span>
                            {form.triggerType === 'no_reply_timeout' && (
                              <CheckCircle2 className="h-4 w-4 text-[#16A36A] shrink-0" aria-hidden="true" />
                            )}
                          </div>
                          <p className="text-xs leading-relaxed text-[#667085] dark:text-slate-400">
                            Envia lembrete automático se o último contato foi seu e o lead ficar X tempo sem responder.
                          </p>
                        </button>
                      </div>
                    </div>

                    <div className="border-t border-[#EAECF0] pt-5 dark:border-slate-800 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="auto-name"
                          className="text-xs font-semibold text-[#101828] dark:text-white"
                        >
                          Nome identificador da automação
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(form.triggerType === 'on_reply'
                            ? [
                                'Responder interesse / preço',
                                'Confirmar agendamento',
                                'Opt-out automático',
                              ]
                            : [
                                'Follow-up 4 horas',
                                'Lembrete 1 dia',
                                'Encerramento 48h',
                              ]
                          ).map((suggestion) => (
                            <button
                              key={suggestion}
                              type="button"
                              onClick={() => setForm((f) => ({ ...f, name: suggestion }))}
                              className="rounded-[6px] border border-[#EAECF0] bg-[#F9FAFB] px-2.5 py-1 text-xs font-medium text-[#475467] hover:border-[#16A36A] hover:text-[#101828] cursor-pointer whitespace-nowrap transition-colors dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300 dark:hover:border-[#16A36A] dark:hover:text-white"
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
                            ? 'Ex: Qualificação ao perguntar orçamento'
                            : 'Ex: Follow-up após 4 horas sem resposta'
                        }
                        value={form.name}
                        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      />
                    </div>

                    <div className="border-t border-[#EAECF0] pt-5 dark:border-slate-800 space-y-4">
                      {form.triggerType === 'on_reply' ? (
                        <>
                          <p className="text-xs font-semibold text-[#101828] dark:text-white">
                            Condição de leitura da resposta
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                            <div className="md:col-span-5">
                              <Select
                                id="auto-match"
                                label="Critério de correspondência"
                                value={form.matchMode}
                                onChange={(e) =>
                                  setForm((f) => ({
                                    ...f,
                                    matchMode: e.target.value as AutomationMatchMode,
                                  }))
                                }
                              >
                                {(Object.keys(MATCH_MODE_LABELS) as AutomationMatchMode[]).map(
                                  (m) => (
                                    <option key={m} value={m}>
                                      {MATCH_MODE_LABELS[m]}
                                    </option>
                                  )
                                )}
                              </Select>
                            </div>

                            <div className="md:col-span-7 space-y-1.5">
                              <Input
                                id="auto-kw"
                                label="Palavras-chave (separadas por vírgula)"
                                type="text"
                                disabled={form.matchMode === 'any'}
                                placeholder="sim, quero, orçamento, preço, agendar"
                                value={form.keywords}
                                onChange={(e) =>
                                  setForm((f) => ({ ...f, keywords: e.target.value }))
                                }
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
                                    className="rounded-[6px] border border-[#EAECF0] bg-[#F9FAFB] px-2.5 py-0.5 text-[11px] font-medium text-[#475467] hover:border-[#16A36A] hover:text-[#101828] cursor-pointer whitespace-nowrap transition-colors dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300"
                                  >
                                    + Interesse / Preço
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setForm((f) => ({
                                        ...f,
                                        keywords:
                                          'sair, parar, pare, remover, não quero, cancelar',
                                      }))
                                    }
                                    className="rounded-[6px] border border-[#EAECF0] bg-[#F9FAFB] px-2.5 py-0.5 text-[11px] font-medium text-[#475467] hover:border-[#16A36A] hover:text-[#101828] cursor-pointer whitespace-nowrap transition-colors dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300"
                                  >
                                    + Pedidos de sair
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="max-w-xs">
                            <Input
                              id="auto-delay"
                              label="Atraso antes de responder (segundos)"
                              type="number"
                              min={0}
                              max={300}
                              value={form.delayBeforeSendSec}
                              onChange={(e) =>
                                setForm((f) => ({
                                  ...f,
                                  delayBeforeSendSec: Number(e.target.value),
                                }))
                              }
                              hint="Simula tempo natural de leitura humana (0 a 300s)."
                              className="tabular-nums"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#101828] dark:text-white">
                              Tempo de silêncio para disparar follow-up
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
                                  className={`rounded-[6px] border px-2.5 py-1 text-xs font-medium cursor-pointer whitespace-nowrap tabular-nums transition-colors ${
                                    waitValue === preset.val && waitUnit === preset.unit
                                      ? 'border-[#16A36A] bg-[#ECFDF5] text-[#15803D] dark:border-[#16A36A] dark:bg-[#16A36A]/20 dark:text-emerald-300'
                                      : 'border-[#EAECF0] bg-[#F9FAFB] text-[#475467] hover:text-[#101828] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300'
                                  }`}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
                            <div className="sm:col-span-4">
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

                            <div className="sm:col-span-4">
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

                            <div className="sm:col-span-4 pb-2 text-xs text-[#667085] tabular-nums dark:text-slate-400">
                              Total:{' '}
                              <strong className="font-semibold text-[#101828] dark:text-white">
                                {formatMinutesDuration(computeWaitMinutes(waitValue, waitUnit))}
                              </strong>
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="border-t border-[#EAECF0] pt-5 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Select
                        id="auto-instance"
                        label="Canal WhatsApp responsável"
                        value={form.instanceId}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, instanceId: e.target.value }))
                        }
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
                        label="Etapa alvo na Base de Leads"
                        value={form.targetStage}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            targetStage: e.target.value as AutomationRule['targetStage'],
                          }))
                        }
                      >
                        <option value="todos">Todos os leads ativos</option>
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
                        <p className="text-xs font-semibold text-[#101828] tabular-nums dark:text-white">
                          Variações da mensagem ({form.messagePool.length}/10)
                        </p>
                        <p className="text-xs text-[#667085] dark:text-slate-400">
                          Configure múltiplas variações para evitar repetições idênticas nos disparos.
                        </p>
                      </div>

                      {form.messagePool.length > 1 && (
                        <div className="min-w-[220px]">
                          <Select
                            aria-label="Modo de alternância das mensagens"
                            value={form.drawStrategy}
                            onChange={(e) =>
                              setForm((f) => ({
                                ...f,
                                drawStrategy: e.target.value as DrawStrategy,
                              }))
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

                    <div className="flex flex-wrap items-center gap-1.5">
                      {form.messagePool.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setActiveVarIdx(idx);
                            setDrawnPreview(null);
                          }}
                          className={`rounded-[7px] border px-3 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap tabular-nums ${
                            safeActiveVarIdx === idx
                              ? 'border-[#16A36A] bg-[#ECFDF5] text-[#15803D] dark:border-[#16A36A] dark:bg-[#16A36A]/20 dark:text-emerald-300'
                              : 'border-[#EAECF0] bg-white text-[#475467] hover:text-[#101828] dark:border-slate-700 dark:bg-[#111622] dark:text-slate-300'
                          }`}
                        >
                          Variação {idx + 1}
                        </button>
                      ))}
                      {form.messagePool.length < 10 && (
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={handleAddPoolVariation}
                          className="whitespace-nowrap shrink-0"
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Adicionar variação</span>
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EAECF0] pt-4 dark:border-slate-800">
                      <span className="text-xs font-medium text-[#667085] mr-1 dark:text-slate-400">
                        Variáveis dinâmicas:
                      </span>
                      {[
                        { label: '+ Saudação', token: '{{saudacao}}' },
                        { label: '+ Nome do lead', token: '{{nome}}' },
                        { label: '+ Empresa', token: '{{empresa}}' },
                        { label: '+ Oi / Olá', token: '{Oi|Olá}' },
                      ].map((btn) => (
                        <button
                          key={btn.token}
                          type="button"
                          onClick={() => handleInsertVariable(btn.token)}
                          className="rounded-[6px] border border-[#EAECF0] bg-[#F9FAFB] px-2.5 py-1 text-xs font-medium text-[#475467] hover:border-[#16A36A] hover:text-[#101828] cursor-pointer whitespace-nowrap transition-colors dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-300 dark:hover:border-[#16A36A] dark:hover:text-white"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor={`auto-var-${safeActiveVarIdx}`}
                          className="text-xs font-semibold text-[#101828] dark:text-white"
                        >
                          Conteúdo da Variação {safeActiveVarIdx + 1}
                        </label>
                        {form.messagePool.length > 1 && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => handleRemovePoolVariation(safeActiveVarIdx)}
                            className="text-[#DC2626] whitespace-nowrap"
                          >
                            Remover variação
                          </Button>
                        )}
                      </div>
                      <Textarea
                        id={`auto-var-${safeActiveVarIdx}`}
                        rows={6}
                        value={form.messagePool[safeActiveVarIdx] || ''}
                        onChange={(e) => handleUpdatePoolItem(safeActiveVarIdx, e.target.value)}
                        placeholder="Ex: {{saudacao}}, {{nome}}! Obrigado pelo retorno. Posso te passar os detalhes?"
                      />
                    </div>
                  </div>
                )}

                {/* STEP 3 */}
                {builderStep === 3 && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <Select
                        id="auto-next"
                        label="Movimentação no funil pós-envio"
                        value={form.nextStage}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            nextStage: e.target.value as AutomationNextStage,
                          }))
                        }
                        hint="Atualiza automaticamente o estágio do lead após o disparo."
                      >
                        <option value="keep">Manter no estágio atual</option>
                        <option value="qualificado">Mover para Qualificado</option>
                        <option value="contatado">Mover para Contatado</option>
                        <option value="respondeu">Mover para Respondeu</option>
                        <option value="novo">Mover para Novo</option>
                        <option value="descartado">Mover para Descartado</option>
                      </Select>

                      <Select
                        id="auto-mode"
                        label="Modo de operação"
                        value={form.mode}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, mode: e.target.value as CampaignMode }))
                        }
                        hint="Use Simulação para validar logs sem enviar no WhatsApp."
                      >
                        <option value="real">Disparo Real (WhatsApp)</option>
                        <option value="simulacao">Modo Simulação (apenas registro)</option>
                      </Select>
                    </div>

                    <div className="border-t border-[#EAECF0] pt-5 dark:border-slate-800 space-y-3">
                      <p className="text-xs font-semibold text-[#101828] dark:text-white">
                        Janela de horário permitida
                      </p>
                      <label className="flex items-center gap-2 text-xs text-[#475467] cursor-pointer dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={form.onlyBusinessHours}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, onlyBusinessHours: e.target.checked }))
                          }
                          className="h-4 w-4 rounded border-[#CBD5E1] accent-[#16A36A]"
                        />
                        <span>Restringir envios ao horário comercial (Segunda a Sexta)</span>
                      </label>

                      {form.onlyBusinessHours ? (
                        <div className="flex items-center gap-2 text-xs text-[#475467] tabular-nums dark:text-slate-300 pt-1">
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
                            className="w-16 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-2 py-1.5 text-center text-[#101828] tabular-nums dark:border-slate-700 dark:bg-[#0E131D] dark:text-white"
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
                            className="w-16 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-2 py-1.5 text-center text-[#101828] tabular-nums dark:border-slate-700 dark:bg-[#0E131D] dark:text-white"
                          />
                          <span>h</span>
                        </div>
                      ) : (
                        <p className="text-xs text-[#667085] dark:text-slate-400">
                          Regra liberada para operar 24 horas por dia, incluindo fins de semana.
                        </p>
                      )}
                    </div>

                    <div className="border-t border-[#EAECF0] pt-5 dark:border-slate-800 space-y-3">
                      <p className="text-xs font-semibold text-[#101828] dark:text-white">
                        Limites anti-spam e repetição
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Input
                          id="auto-max"
                          label="Máximo de disparos por lead"
                          type="number"
                          min={1}
                          max={20}
                          value={form.maxExecutionsPerLead}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              maxExecutionsPerLead: Number(e.target.value),
                            }))
                          }
                          className="tabular-nums"
                        />

                        <Input
                          id="auto-cool"
                          label="Intervalo mínimo para repetir (minutos)"
                          type="number"
                          min={0}
                          max={10080}
                          value={form.cooldownMinutes}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              cooldownMinutes: Number(e.target.value),
                            }))
                          }
                          className="tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="border-t border-[#EAECF0] pt-5 dark:border-slate-800">
                      <label className="flex items-center justify-between gap-4 cursor-pointer">
                        <div>
                          <p className="text-xs font-semibold text-[#101828] dark:text-white">
                            Ativar esta automação imediatamente ao salvar
                          </p>
                          <p className="text-xs text-[#667085] dark:text-slate-400">
                            Se desmarcado, a regra fica salva como pausada para revisão posterior.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={form.enabled}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, enabled: e.target.checked }))
                          }
                          className="h-4 w-4 rounded border-[#CBD5E1] accent-[#16A36A] shrink-0"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {formError && <Alert variant="error">{formError}</Alert>}
              </div>

              {/* Right Column: Live Specification Sheet + WhatsApp Preview */}
              <div className="lg:col-span-5 bg-[#F9FAFB] p-6 space-y-6 dark:bg-[#0E131D]">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-[#101828] dark:text-white">
                      Especificação da regra
                    </h4>
                    <span className="text-[11px] font-medium text-[#667085] tabular-nums dark:text-slate-400">
                      Etapa {builderStep}/3
                    </span>
                  </div>

                  <dl className="divide-y divide-[#EAECF0] border-y border-[#EAECF0] dark:divide-slate-800 dark:border-slate-800 text-xs">
                    {configuredSpecRows.map((row) => (
                      <div
                        key={row.label}
                        className="flex items-baseline justify-between gap-4 py-2"
                      >
                        <dt className="text-[#667085] shrink-0 dark:text-slate-400">
                          {row.label}
                        </dt>
                        <dd className="text-right font-medium text-[#101828] truncate dark:text-slate-100">
                          {row.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#101828] dark:text-white">
                      Prévia no WhatsApp
                    </p>
                    {form.messagePool.length > 1 && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={handleTestDrawPreview}
                        className="whitespace-nowrap shrink-0"
                      >
                        <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Sortear variação</span>
                      </Button>
                    )}
                  </div>

                  <div className="rounded-[10px] border border-[#EAECF0] bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-[#111622]">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#667085] border-b border-[#EAECF0] pb-2 dark:border-slate-800 dark:text-slate-400">
                      <span className="truncate">Lead: {sampleLead.name}</span>
                      <span className="font-mono text-[11px] tabular-nums shrink-0">
                        Variação {previewRenderedMessage.index + 1}/{form.messagePool.length}
                      </span>
                    </div>

                    <div className="ml-auto max-w-[95%] rounded-[10px] rounded-tr-xs border border-[#BBF7D0] bg-[#ECFDF5] px-3.5 py-2.5 text-[13px] text-[#101828] whitespace-pre-wrap leading-relaxed dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-slate-100">
                      {previewRenderedMessage.text ||
                        'Digite sua mensagem no passo 2 para visualizar a prévia...'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Studio Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EAECF0] bg-[#F9FAFB] px-6 py-4 dark:border-slate-800 dark:bg-[#0E131D]">
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowBuilder(false);
                    setEditingId(null);
                    setFormError('');
                  }}
                  className="whitespace-nowrap shrink-0"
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
                    className="whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    <span>Voltar</span>
                  </Button>
                )}
              </div>

              {builderStep < 3 ? (
                <Button
                  variant="primary"
                  onClick={handleNextBuilderStep}
                  className="whitespace-nowrap shrink-0"
                >
                  <span>Avançar</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  variant="primary"
                  disabled={saving}
                  className="whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {saving
                      ? 'Salvando...'
                      : editingId
                        ? 'Salvar Alterações'
                        : 'Salvar Automação'}
                  </span>
                </Button>
              )}
            </div>
          </form>
        </Card>
      )}

      {/* Sub-Tab 1: Organized Rules List with Full Specification per Automation */}
      {subTab === 'rules' && (
        <Card padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] bg-[#F9FAFB] px-5 py-3.5 dark:border-slate-800 dark:bg-[#0E131D]">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white font-display">
                Automações Configuradas
              </h3>
              <span className="text-xs text-[#667085] tabular-nums dark:text-slate-400">
                {filteredRules.length} de {automations.length} regra(s)
              </span>
            </div>

            {automations.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative w-56">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#98A2B3]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={ruleSearch}
                    onChange={(e) => setRuleSearch(e.target.value)}
                    placeholder="Buscar regra ou palavra..."
                    aria-label="Buscar automação"
                    className="h-8 w-full rounded-[8px] border border-[#EAECF0] bg-white pl-8 pr-3 text-xs text-[#101828] placeholder-[#98A2B3] focus:border-[#16A36A] focus:outline-none dark:border-slate-700 dark:bg-[#111622] dark:text-white"
                  />
                </div>

                <Tabs
                  variant="segmented"
                  value={ruleTypeFilter}
                  onChange={(id) => setRuleTypeFilter(id as typeof ruleTypeFilter)}
                  items={[
                    { id: 'all', label: 'Todas' },
                    { id: 'on_reply', label: 'Por Resposta' },
                    { id: 'no_reply_timeout', label: 'Follow-up' },
                  ]}
                />
              </div>
            )}
          </div>

          {automations.length === 0 ? (
            <EmptyState
              icon={<MessageSquareText className="h-6 w-6" aria-hidden="true" />}
              title="Nenhuma automação configurada"
              description="Crie sua primeira regra do zero definindo gatilho, mensagem e limites, ou abra o catálogo para configurar um modelo especificado."
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button variant="primary" onClick={() => openNewBuilder()}>
                    <span>Configurar do zero</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" onClick={() => setSubTab('presets')}>
                    Ver catálogo especificado
                  </Button>
                </div>
              }
            />
          ) : filteredRules.length === 0 ? (
            <EmptyState
              icon={<Search className="h-6 w-6" aria-hidden="true" />}
              title="Nenhuma regra encontrada para este filtro"
              description="Ajuste os termos de busca ou o filtro de tipo de gatilho."
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setRuleSearch('');
                    setRuleTypeFilter('all');
                  }}
                >
                  Limpar filtros
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-[#EAECF0] dark:divide-slate-800">
              {filteredRules.map((rule) => {
                const instName =
                  rule.instanceId === 'all'
                    ? 'Todas as instâncias'
                    : instances.find((i) => i.id === rule.instanceId)?.name ||
                      'Instância removida';
                const pool = resolveEffectivePool(rule.messagePool, rule.messageTemplate);

                return (
                  <div
                    key={rule.id}
                    className="p-5 sm:px-6 space-y-4 hover:bg-[#F9FAFB]/70 transition-colors duration-150 dark:hover:bg-slate-800/30"
                  >
                    {/* Rule Header Row */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <h4 className="text-[15px] font-semibold text-[#101828] dark:text-white font-display truncate">
                          {rule.name}
                        </h4>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#667085] dark:text-slate-400">
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              rule.enabled
                                ? 'text-[#15803D] dark:text-emerald-400'
                                : 'text-[#667085] dark:text-slate-400'
                            }`}
                          >
                            {rule.enabled ? (
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>{rule.enabled ? 'Ativa' : 'Pausada'}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{TRIGGER_TYPE_LABELS[rule.triggerType]}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              rule.mode === 'simulacao'
                                ? 'font-medium text-[#B45309] dark:text-amber-400'
                                : ''
                            }
                          >
                            {rule.mode === 'simulacao' ? 'Modo Simulação' : 'Disparo Real'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums font-medium text-[#344054] dark:text-slate-300">
                            {rule.triggeredCount} disparo(s)
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => onToggleRuleEnabled(rule)}
                          className="whitespace-nowrap shrink-0"
                        >
                          {rule.enabled ? 'Pausar' : 'Ativar'}
                        </Button>

                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => openEditBuilder(rule)}
                          className="whitespace-nowrap shrink-0"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Configurar</span>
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
                              messagePool: pool,
                              nextStage: rule.nextStage,
                              mode: rule.mode,
                            })
                          }
                          aria-label={`Duplicar ${rule.name}`}
                          title="Duplicar regra"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>

                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => onDeleteAutomation(rule)}
                          aria-label={`Excluir ${rule.name}`}
                          title="Excluir regra"
                          className="text-[#667085] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {/* 4-Column Specification Matrix */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-[#EAECF0] pt-3.5 text-xs dark:border-slate-800">
                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                          Gatilho & Critério
                        </p>
                        {rule.triggerType === 'on_reply' ? (
                          <>
                            <p className="font-medium text-[#101828] dark:text-slate-100">
                              {MATCH_MODE_LABELS[rule.matchMode]}
                            </p>
                            <p className="text-[#475467] truncate dark:text-slate-300 tabular-nums">
                              {rule.matchMode !== 'any' && rule.keywords
                                ? `Palavras: ${rule.keywords}`
                                : 'Qualquer texto recebido'}{' '}
                              · Espera {rule.delayBeforeSendSec}s
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="font-medium text-[#101828] tabular-nums dark:text-slate-100">
                              Após {formatMinutesDuration(rule.waitMinutes)} sem resposta
                            </p>
                            <p className="text-[#475467] dark:text-slate-300">
                              Disparo automático após último envio seu
                            </p>
                          </>
                        )}
                      </div>

                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                          Canal & Público-alvo
                        </p>
                        <p className="font-medium text-[#101828] truncate dark:text-slate-100">
                          {instName}
                        </p>
                        <p className="text-[#475467] dark:text-slate-300">
                          Etapa:{' '}
                          {rule.targetStage === 'todos'
                            ? 'Todos os leads ativos'
                            : STAGE_LABELS[rule.targetStage]}
                        </p>
                      </div>

                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                          Fluxo, Janela & Limites
                        </p>
                        <p className="font-medium text-[#101828] truncate dark:text-slate-100">
                          {NEXT_STAGE_LABELS[rule.nextStage]}
                        </p>
                        <p className="text-[#475467] tabular-nums dark:text-slate-300">
                          {rule.onlyBusinessHours
                            ? `${rule.startHour}h–${rule.endHour}h (Seg–Sex)`
                            : '24h / 7 dias'}{' '}
                          · Máx. {rule.maxExecutionsPerLead}x/lead
                        </p>
                      </div>

                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400 tabular-nums">
                          Mensagem Configurada ({pool.length} variação(ões))
                        </p>
                        <p className="font-medium text-[#101828] truncate dark:text-slate-100">
                          {DRAW_STRATEGY_LABELS[rule.drawStrategy || 'shuffle_no_repeat']}
                        </p>
                        <p className="text-[#475467] truncate dark:text-slate-300">
                          &quot;{rule.messageTemplate}&quot;
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      )}

      {/* Sub-Tab 2: Specified Catalog (User-Configurable Blueprints) */}
      {subTab === 'presets' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAECF0] pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white font-display">
                Especificações disponíveis para configuração manual
              </h3>
              <p className="text-xs text-[#667085] dark:text-slate-400">
                Cada modelo detalha exatamente gatilho, público, ação e limites. Ao selecionar, você configura todos os parâmetros antes de ativar.
              </p>
            </div>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => openNewBuilder()}
              className="whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Criar regra em branco</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {PRESET_BLUEPRINTS.map((preset) => (
              <div
                key={preset.title}
                className="rounded-[10px] border border-[#EAECF0] bg-white p-5 flex flex-col justify-between gap-4 dark:border-slate-800 dark:bg-[#111622] shadow-[0_1px_2px_rgba(16,24,40,0.03)]"
              >
                <div className="space-y-3">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
                      {preset.categoryLabel}
                    </p>
                    <h4 className="text-[15px] font-semibold text-[#101828] dark:text-white font-display">
                      {preset.title}
                    </h4>
                    <p className="text-xs text-[#475467] leading-relaxed dark:text-slate-300">
                      {preset.subtitle}
                    </p>
                  </div>

                  <dl className="divide-y divide-[#EAECF0] border-y border-[#EAECF0] dark:divide-slate-800 dark:border-slate-800 text-xs">
                    <div className="grid grid-cols-3 gap-2 py-2">
                      <dt className="text-[#667085] dark:text-slate-400">Gatilho</dt>
                      <dd className="col-span-2 font-medium text-[#101828] dark:text-slate-200">
                        {preset.specs.trigger}
                      </dd>
                    </div>
                    <div className="grid grid-cols-3 gap-2 py-2">
                      <dt className="text-[#667085] dark:text-slate-400">Público & Canal</dt>
                      <dd className="col-span-2 font-medium text-[#101828] dark:text-slate-200">
                        {preset.specs.audience}
                      </dd>
                    </div>
                    <div className="grid grid-cols-3 gap-2 py-2">
                      <dt className="text-[#667085] dark:text-slate-400">Ação</dt>
                      <dd className="col-span-2 font-medium text-[#101828] dark:text-slate-200">
                        {preset.specs.action}
                      </dd>
                    </div>
                    <div className="grid grid-cols-3 gap-2 py-2">
                      <dt className="text-[#667085] dark:text-slate-400">Janela & Limites</dt>
                      <dd className="col-span-2 font-medium text-[#101828] tabular-nums dark:text-slate-200">
                        {preset.specs.limits}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-[#667085] dark:text-slate-400">
                    Revisão e personalização obrigatórias
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openNewBuilder(preset.data)}
                    className="whitespace-nowrap shrink-0"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Configurar esta automação</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Clean Split-Pane Rule Simulator */}
      {subTab === 'simulator' && (
        <Card padding="none" className="overflow-hidden">
          <div className="border-b border-[#EAECF0] bg-[#F9FAFB] px-6 py-4 dark:border-slate-800 dark:bg-[#0E131D]">
            <h3 className="text-sm font-semibold text-[#101828] dark:text-white font-display">
              Simulador de Regras por Resposta
            </h3>
            <p className="text-xs text-[#667085] dark:text-slate-400 mt-0.5">
              Valide quais das suas regras configuradas seriam acionadas para uma mensagem recebida antes de colocá-las em produção.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 lg:divide-x divide-[#EAECF0] dark:divide-slate-800">
            <div className="lg:col-span-5 p-6 space-y-4">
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

              <Textarea
                id="sim-text"
                label="Mensagem simulada enviada pelo cliente"
                rows={3}
                value={simIncomingText}
                onChange={(e) => setSimIncomingText(e.target.value)}
              />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="secondary"
                  onClick={() => handleRunSimulator(false)}
                  className="flex-1 whitespace-nowrap"
                >
                  Avaliar sem registrar
                </Button>
                <Button
                  variant="primary"
                  disabled={simRunning}
                  onClick={() => handleRunSimulator(true)}
                  className="flex-1 whitespace-nowrap"
                >
                  {simRunning ? 'Executando...' : 'Executar Fluxo'}
                </Button>
              </div>
            </div>

            <div className="lg:col-span-7 p-6 bg-[#F9FAFB] dark:bg-[#0E131D] space-y-3">
              <p className="text-xs font-semibold text-[#101828] dark:text-white">
                Diagnóstico por regra configurada
              </p>

              {simOutput.length === 0 ? (
                <div className="rounded-[8px] border border-dashed border-[#D0D5DD] bg-white p-6 text-center dark:border-slate-700 dark:bg-[#111622]">
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Escolha um lead, digite uma mensagem de exemplo e clique em{' '}
                    <strong className="font-medium text-[#101828] dark:text-white">
                      Avaliar sem registrar
                    </strong>{' '}
                    para ver o comportamento de cada regra.
                  </p>
                </div>
              ) : (
                <div className="rounded-[8px] border border-[#EAECF0] bg-white divide-y divide-[#EAECF0] dark:border-slate-800 dark:bg-[#111622] dark:divide-slate-800">
                  {simOutput.map((line, i) => {
                    const isPositive = line.startsWith('[DISPARARIA]');
                    return (
                      <div
                        key={i}
                        className={`px-4 py-3 text-xs leading-relaxed ${
                          isPositive
                            ? 'text-[#15803D] font-medium bg-[#ECFDF5]/40 dark:bg-[#16A36A]/10 dark:text-emerald-300'
                            : 'text-[#475467] dark:text-slate-300'
                        }`}
                      >
                        {line}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Sub-Tab 4: Execution Audit History */}
      {subTab === 'logs' && (
        <TableContainer>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] bg-[#F9FAFB] px-5 py-3.5 dark:border-slate-800 dark:bg-[#0E131D]">
            <div>
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white font-display">
                Histórico de Execuções Automáticas
              </h3>
              <p className="text-xs text-[#667085] dark:text-slate-400">
                Auditoria completa de cada resposta e follow-up disparado pelas suas regras.
              </p>
            </div>

            <Tabs
              variant="segmented"
              value={logFilter}
              onChange={(id) => {
                setLogFilter(id as typeof logFilter);
                setLogPage(1);
              }}
              items={[
                { id: 'all', label: 'Todos' },
                { id: 'sent', label: 'Enviados' },
                { id: 'simulated', label: 'Simulados' },
                { id: 'failed', label: 'Falhas' },
              ]}
            />
          </div>

          {filteredLogs.length === 0 ? (
            <EmptyState
              icon={<Clock className="h-6 w-6" aria-hidden="true" />}
              title="Nenhuma execução registrada"
              description="Nenhuma execução encontrada para este filtro até o momento."
            />
          ) : (
            <>
              <Table>
                <TableHead>
                  <TableRow>
                    <Th>Regra</Th>
                    <Th>Lead</Th>
                    <Th>Motivo do Gatilho</Th>
                    <Th>Mensagem Disparada</Th>
                    <Th className="text-right">Status</Th>
                  </TableRow>
                </TableHead>
                <TableBody className="text-xs">
                  {paginatedLogs.map((log) => (
                    <TableRow key={log.id}>
                      <Td className="whitespace-nowrap">
                        <p className="font-semibold text-[#101828] dark:text-white">
                          {log.automationName}
                        </p>
                        <p className="text-xs text-[#667085] dark:text-slate-400">
                          {log.triggerType === 'on_reply' ? 'Por resposta' : 'Por silêncio'}
                        </p>
                      </Td>
                      <Td className="whitespace-nowrap">
                        <p className="font-semibold text-[#101828] dark:text-slate-100">
                          {log.leadName}
                        </p>
                        <p className="font-mono text-xs text-[#667085] dark:text-slate-400 tabular-nums">
                          {formatPhoneDisplay(log.phone)}
                        </p>
                      </Td>
                      <Td className="text-xs text-[#475467] max-w-[200px] truncate dark:text-slate-300">
                        {log.matchedContext || '—'}
                      </Td>
                      <Td className="text-xs text-[#475467] max-w-[260px] truncate dark:text-slate-300">
                        {log.sentBody}
                      </Td>
                      <Td className="text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            log.status === 'sent'
                              ? 'text-[#15803D] dark:text-emerald-400'
                              : log.status === 'simulated'
                                ? 'text-[#1D4ED8] dark:text-blue-400'
                                : 'text-[#B91C1C] dark:text-red-400'
                          }`}
                        >
                          {log.status === 'failed' ? (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {log.status === 'sent'
                              ? 'Enviada'
                              : log.status === 'simulated'
                                ? 'Simulada'
                                : `Falha${log.errorMessage ? `: ${log.errorMessage}` : ''}`}
                          </span>
                        </span>
                      </Td>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pagination
                page={safeLogPage}
                totalPages={logTotalPages}
                totalItems={filteredLogs.length}
                pageSize={LOGS_PAGE_SIZE}
                onPageChange={setLogPage}
              />
            </>
          )}
        </TableContainer>
      )}
    </div>
  );
}
