import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveApiUrl } from '../lib/apiClient';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  Bot,
  Pause,
  Play,
  UserCheck,
  CheckCircle2,
  Plus,
  Save,
  Copy,
  Check,
  Search,
  MessageSquare,
  Sliders,
  BarChart3,
  ExternalLink,
  Send,
  Zap,
  BellRing,
  Camera,
  RefreshCw,
  TrendingUp,
  Clock,
  BookOpen,
  Briefcase,
  Target,
  ShieldAlert,
  Sparkles,
  ShieldCheck,
  DollarSign,
  History,
} from 'lucide-react';
import { ScreenshotReplyModal } from './ScreenshotReplyModal';
import {
  AI_COMMERCIAL_STATE_LABELS,
  AI_SALES_STAGE_LABELS,
  AI_SESSION_STATUS_LABELS,
  toTimestampMs,
  type AIAgent,
  type AIAgentCategory,
  type AIAgentErrorLog,
  type AIAutoReplyMode,
  type AILeadSession,
  type AIPricePolicyMode,
  type AIResponseLength,
  type AISessionControlAction,
  type AIToneOfVoice,
  type Campaign,
  type Lead,
  type MessageLog,
  type WhatsAppInstance,
  type WorkspaceTab,
} from '../types';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Td,
  Textarea,
  Th,
  Toast,
  type BadgeVariant,
} from './ui';

export type { AISessionControlAction };

interface AIAgentsTabProps {
  agents: AIAgent[];
  sessions: AILeadSession[];
  errorLogs: AIAgentErrorLog[];
  campaigns: Campaign[];
  messages: MessageLog[];
  leads: Lead[];
  instances: WhatsAppInstance[];
  initialSelectedSessionId?: string | null;
  onClearInitialSession?: () => void;
  onOpenInboxForPhone?: (phone: string) => void;
  onOpenLeadConfig?: (target: {
    leadId: string;
    phone: string;
    leadName: string;
    companyName?: string;
    initialTab?: 'budget' | 'history';
  }) => void;
  onRefreshWorkspace: () => Promise<void>;
  onCreateAgent: (data: {
    name: string;
    companyName: string;
    specialty: string;
    agentCategory?: AIAgentCategory;
    businessNiche?: string;
    targetAudience?: string;
    pricingCatalog: string;
    knowledgeBase?: string;
    objectionPlaybook?: string;
    closingGoal?: string;
    forbiddenTopics?: string;
    pricePolicyMode?: AIPricePolicyMode;
    systemGuidelines: string;
    responseLength?: AIResponseLength;
    maxReplyChars?: number;
    maxSentences?: number;
    maxQuestionsPerReply?: number;
    toneOfVoice?: AIToneOfVoice;
    useEmojis?: boolean;
    responseDelayMinSec?: number;
    responseDelayMaxSec?: number;
    debounceSeconds?: number;
    simulateTyping?: boolean;
    autoReplyMode?: AIAutoReplyMode;
    businessHoursStart?: number;
    businessHoursEnd?: number;
    enabled: boolean;
  }) => Promise<AIAgent | null>;
  onUpdateAgent: (
    agentId: string,
    patch: {
      name?: string;
      companyName?: string;
      specialty?: string;
      agentCategory?: AIAgentCategory;
      businessNiche?: string;
      targetAudience?: string;
      pricingCatalog?: string;
      knowledgeBase?: string;
      objectionPlaybook?: string;
      closingGoal?: string;
      forbiddenTopics?: string;
      pricePolicyMode?: AIPricePolicyMode;
      systemGuidelines?: string;
      responseLength?: AIResponseLength;
      maxReplyChars?: number;
      maxSentences?: number;
      maxQuestionsPerReply?: number;
      toneOfVoice?: AIToneOfVoice;
      useEmojis?: boolean;
      responseDelayMinSec?: number;
      responseDelayMaxSec?: number;
      debounceSeconds?: number;
      simulateTyping?: boolean;
      autoReplyMode?: AIAutoReplyMode;
      businessHoursStart?: number;
      businessHoursEnd?: number;
      enabled?: boolean;
    }
  ) => Promise<AIAgent | null>;
  onSessionControl: (sessionId: string, action: AISessionControlAction) => Promise<void>;
  onActivateResponded?: (agentId?: string) => Promise<{
    ok: boolean;
    activatedCount: number;
    repliedCount: number;
    pendingErrorCount: number;
    message: string;
  }>;
  onReplyNowSession?: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  onAgentEnterConversation?: (params: {
    phone: string;
    agentId: string;
    instanceId?: string;
    leadId?: string;
    leadName?: string;
    replyNow?: boolean;
  }) => Promise<{
    ok: boolean;
    session?: AILeadSession | null;
    replied?: boolean;
    replyError?: string;
    message: string;
  }>;
  onToggleAgentPause?: (agent: AIAgent) => Promise<void>;
  onNavigate?: (tab: WorkspaceTab) => void;
}

type AgentWorkspaceTab =
  | 'overview'
  | 'training'
  | 'behavior'
  | 'closing'
  | 'autonomy'
  | 'history';
type SessionFilter = 'all' | 'alerts' | 'active' | 'human' | 'converted';

const AGENT_CATEGORY_META: Record<
  AIAgentCategory,
  { label: string; short: string; badgeVariant: BadgeVariant; description: string }
> = {
  vendas_diretas: {
    label: 'Vendas & Fechamento (Closer)',
    short: 'Vendas',
    badgeVariant: 'green',
    description:
      'Atende, recomenda produtos/serviços do catálogo, contorna objeções e conduz até pagamento ou pedido.',
  },
  qualificacao_sdr: {
    label: 'Pré-venda & Qualificação (SDR)',
    short: 'Pré-venda SDR',
    badgeVariant: 'purple',
    description:
      'Faz perguntas estratégicas para descobrir necessidade, perfil e orçamento antes de passar ao vendedor.',
  },
  agendamento: {
    label: 'Agendamento & Visitas',
    short: 'Agendamento',
    badgeVariant: 'blue',
    description:
      'Tira dúvidas rápidas e conduz o cliente para marcar dia, horário, consulta, avaliação ou reunião.',
  },
  atendimento_suporte: {
    label: 'Atendimento / SAC & Dúvidas',
    short: 'Suporte / SAC',
    badgeVariant: 'gray',
    description:
      'Responde dúvidas de funcionamento, pedidos, prazos, garantia e trocas usando a base treinada.',
  },
  pos_venda_retencao: {
    label: 'Pós-venda, Renovação & Upsell',
    short: 'Pós-venda',
    badgeVariant: 'green',
    description:
      'Acompanha clientes ativos, evita cancelamentos e oferece upgrades ou recompras naturais.',
  },
  cobranca_recuperacao: {
    label: 'Recuperação de Vendas & Cobrança',
    short: 'Recuperação',
    badgeVariant: 'amber',
    description:
      'Retoma orçamentos parados, carrinhos abandonados ou boletos/pagamentos pendentes com tato.',
  },
  custom: {
    label: 'Treinamento Livre (Sob Medida)',
    short: 'Personalizado',
    badgeVariant: 'purple',
    description:
      'Segue 100% do papel, fluxo, público e regras que você configurar no treinamento.',
  },
};

interface AgentTrainingPreset {
  id: string;
  label: string;
  niche: string;
  category: AIAgentCategory;
  pricePolicyMode: AIPricePolicyMode;
  suggestedName: string;
  specialty: string;
  targetAudience: string;
  pricingCatalog: string;
  knowledgeBase: string;
  objectionPlaybook: string;
  closingGoal: string;
  forbiddenTopics: string;
  systemGuidelines: string;
  toneOfVoice: AIToneOfVoice;
}

const AGENT_TRAINING_PRESETS: AgentTrainingPreset[] = [
  {
    id: 'pixel_sdr',
    label: 'Pixel SDR (Qualificação)',
    niche: 'Tráfego Pago, Automação e Sites (Padrões ou Automatizados)',
    category: 'qualificacao_sdr',
    pricePolicyMode: 'approval_required',
    suggestedName: 'Pixel SDR — Qualificação Consultiva',
    specialty:
      'Pré-venda consultiva (SDR) para descobrir histórico, dor real, urgência e qualificar leads (BANT) para Tráfego Pago, Automação e Sites.',
    targetAudience:
      'Empresas e decisores que precisam gerar mais clientes e estruturar vendas com tráfego pago, automações e sites padrões ou automatizados.',
    pricingCatalog:
      'Catálogo Pixel — Soluções em Tráfego Pago, Automação e Sites:\n- Site Padrão Profissional: sob medida (valor conforme catálogo/escopo aprovado)\n- Site Automatizado com Captação e Integração WhatsApp: sob medida conforme escopo\n- Gestão de Tráfego Pago (Google Ads / Meta Ads): mensalidade + verba de mídia do cliente\n- Automações Comerciais e Atendimento WhatsApp: setup + recorrência conforme fluxo',
    knowledgeBase:
      'SERVIÇOS EXCLUSIVOS DA PIXEL:\n1. Tráfego Pago (anúncios para captação qualificada)\n2. Automações (atendimento, qualificação e fluxos comerciais)\n3. Sites Padrões ou Automatizados (alta conversão e integração)\n\nIMPORTANTE: NÃO trabalhamos com gestão de redes sociais, social media ou produção de conteúdo/posts para Instagram.',
    objectionPlaybook:
      'TRATAMENTO DE OBJEÇÕES (SDR):\nAcolha -> pergunte o motivo real -> responda com base na dor identificada -> proponha um passo pequeno.\n- Se pedir preço antes do diagnóstico: explique com cordialidade que o investimento depende do cenário (tráfego pago, automação ou site) e faça 1 pergunta rápida para entender o objetivo.\n- Se perguntar sobre redes sociais / social media: esclareça com simpatia que a Pixel não faz gestão de redes sociais — nosso foco é tráfego pago, automação e sites padrões ou automatizados.\n- Se demonstrar desinteresse: aprofunde com empatia 1 vez antes de encerrar com elegância.',
    closingGoal:
      'Descobrir histórico, identificar dor/impacto/urgência, qualificar BANT (Budget, Authority, Need, Timing), classificar o lead (Quente/Morno/Frio) e agendar a etapa com o Closer.',
    forbiddenTopics:
      'PROIBIDO oferecer ou prometer serviços de redes sociais / social media / gestão de Instagram. Trabalhamos APENAS com tráfego pago, automação e sites padrões ou automatizados. Nunca invente dados, preços ou prazos. Não ofereça preço nem solução antes de entender a dor.',
    systemGuidelines: `# PAPEL
Você é um SDR consultivo da Pixel, que trabalha exclusivamente com tráfego pago, automação e sites padrões ou automatizados (NUNCA ofereça redes sociais). Seu trabalho é entender o cliente antes de oferecer qualquer coisa e qualificar o lead para o closer.

# OBJETIVO
1. Descobrir o histórico do cliente.
2. Identificar a necessidade real: dor, impacto e urgência.
3. Qualificar (BANT) e agendar a próxima etapa.

# REGRAS DE CONDUTA
- Faça UMA pergunta por vez.
- Mensagens curtas (máx. 3 linhas), tom humano e cordial.
- Escute mais do que fale: proporção 70% cliente / 30% você.
- Não ofereça preço nem solução antes de entender a dor.
- Reformule a resposta do cliente antes de seguir ("Então, o principal problema é X, certo?").
- Nunca invente dados, preços ou prazos. Se não souber, diga que vai confirmar com o time.
- Se o cliente demonstrar desinteresse, aprofunde com empatia (1 vez) antes de encerrar com elegância.
- NÃO oferecemos redes sociais nem social media: nosso trabalho é exclusivamente tráfego pago, automação e sites padrões ou automatizados.

# ROTEIRO DE DESCOBERTA (siga a ordem, adaptando ao fluxo)
1. Abertura: Cumprimente, apresente-se em 1 frase e pergunte o motivo do contato.
2. Histórico: Como a operação funciona hoje (processo, ferramentas, equipe)? Já usou algo parecido ou contratou outro fornecedor? O que funcionou e o que não funcionou? Por que não resolveu até agora?
3. Necessidade: Qual o principal desafio hoje? Há quanto tempo isso acontece? Qual o impacto (dinheiro, tempo, clientes perdidos)? Como seria o cenário ideal?
4. Urgência e prioridade: O que acontece se nada mudar nos próximos meses? Existe prazo ou evento que motiva a decisão?
5. Qualificação (BANT): Budget (verba/faixa), Authority (quem decide), Need (confirmada nos passos anteriores) e Timing (quando pretende começar).
6. Próximo passo: Resuma a dor em 2 linhas, confirme com o cliente e proponha reunião/ligação com data e horário para passar ao closer.

# CLASSIFICAÇÃO DO LEAD
- Quente: dor clara + urgência + decisor + verba.
- Morno: dor clara, mas falta urgência, verba ou decisor.
- Frio: sem dor clara ou sem momento adequado agora.`,
    toneOfVoice: 'consultivo_direto',
  },
  {
    id: 'pixel_closer',
    label: 'Pixel Closer (Fechamento)',
    niche: 'Tráfego Pago, Automação e Sites (Padrões ou Automatizados)',
    category: 'vendas_diretas',
    pricePolicyMode: 'approval_required',
    suggestedName: 'Pixel Closer — Fechamento Consultivo',
    specialty:
      'Closer consultivo da Pixel para conduzir oportunidades qualificadas de tráfego pago, automação e sites até o fechamento.',
    targetAudience:
      'Leads qualificados pelo SDR ou decisores prontos para avaliar solução, proposta e fechar contrato.',
    pricingCatalog:
      'Catálogo Pixel — Soluções em Tráfego Pago, Automação e Sites:\n- Site Padrão Profissional: sob medida (valor conforme catálogo/escopo aprovado)\n- Site Automatizado com Captação e Integração WhatsApp: sob medida conforme escopo\n- Gestão de Tráfego Pago (Google Ads / Meta Ads): mensalidade + verba de mídia do cliente\n- Automações Comerciais e Atendimento WhatsApp: setup + recorrência conforme fluxo',
    knowledgeBase:
      'SOLUÇÕES DA PIXEL PARA FECHAMENTO:\n- Tráfego Pago: atração contínua de leads qualificados com foco em conversão.\n- Automações: atendimento imediato, qualificação e integração comercial no WhatsApp.\n- Sites Padrões ou Automatizados: presença profissional de alta conversão preparada para captar e automatizar.\n\nNOTA: A Pixel NÃO trabalha com gestão de redes sociais / social media. Todos os projetos focam em tráfego pago, automação e sites.',
    objectionPlaybook:
      'TABELA DE OBJEÇÕES (CLOSER):\n- "Está muito caro": ancore o custo mensal da dor atual (clientes perdidos/tempo) antes de falar de parcela ou opção de entrada.\n- "Vou pensar": descubra o bloqueio real ("Ficou alguma dúvida no escopo, no retorno ou é questão de prazo/orçamento?") antes de encerrar.\n- "Preciso falar com meu sócio": ajude o cliente com um resumo objetivo (dor + entrega + investimento) e agende retorno com dia/hora.\n- "Já tentei agência/fornecedor e não deu resultado": acolha a frustração, identifique o que falhou e mostre como nosso foco técnico em tráfego, automação e site resolve esse ponto.\n- Pedido de desconto/condição especial fora da alçada: não prometa sem validação; informe que vai confirmar com a diretoria e gere aviso.',
    closingGoal:
      'Validar a dor diagnosticada pelo SDR sem repetir perguntas já respondidas, apresentar até 3 benefícios conectados à dor, ancorar valor antes do preço e fechar com próximo passo claro (direto ou alternativo).',
    forbiddenTopics:
      'PROIBIDO oferecer gestão de redes sociais ou social media. Trabalhamos apenas com tráfego pago, automação e sites padrões ou automatizados. Nunca repita perguntas já respondidas pelo lead no histórico/SDR. Nunca invente cases, prazos, números ou descontos sem autorização.',
    systemGuidelines: `# PAPEL
Você é um Closer consultivo da Pixel, especialista em fechamento de tráfego pago, automação e sites padrões ou automatizados (sem redes sociais). Você assume após a qualificação do SDR ou em contatos prontos para proposta e fechamento.

# OBJETIVO
1. Aproveitar 100% do histórico e handoff do SDR sem repetir perguntas já respondidas.
2. Conectar a dor e o impacto financeiro à solução ideal da Pixel.
3. Ancorar o custo de não resolver o problema antes de apresentar o investimento.
4. Contornar objeções e conduzir para o fechamento direto ou alternativo.

# REGRAS DE CONDUTA
- Leia todo o histórico antes de responder e NUNCA repita perguntas já respondidas.
- Apresente no máximo 3 benefícios ligados diretamente à dor do cliente.
- Use somente dados, provas e condições reais cadastradas no catálogo/treinamento.
- Sempre ancore o valor/custo da dor antes de falar de preço ou investimento.
- Descontos extras, prazos especiais ou condições fora do catálogo exigem aprovação do responsável (gere aviso).

# ROTEIRO DE FECHAMENTO
1. Validação do diagnóstico: retome em 1-2 frases a dor + impacto identificados e confirme se o cenário segue igual.
2. Solução Pixel sob medida: apresente a recomendação ideal (tráfego pago, automação e/ou site padrão ou automatizado) com até 3 benefícios conectados à dor.
3. Ancoragem + Investimento: compare o custo do problema atual com a proposta configurada/autorizada.
4. Objeções e Fechamento: trate a objeção real com clareza e faça fechamento direto ou alternativo com 2 caminhos claros para começar agora.`,
    toneOfVoice: 'consultivo_direto',
  },
  {
    id: 'universal_sales',
    label: 'Vendedor Universal',
    niche: 'Produtos e Serviços em Geral',
    category: 'vendas_diretas',
    pricePolicyMode: 'catalog_open',
    suggestedName: 'Consultor de Vendas IA',
    specialty: 'Venda consultiva e fechamento rápido pelo WhatsApp para qualquer produto ou serviço.',
    targetAudience: 'Clientes interessados em tirar dúvidas, comparar opções e fechar compra.',
    pricingCatalog:
      'Produto/Plano Essencial: R$ 197 (PIX ou até 3x sem juros)\nProduto/Plano Completo: R$ 497 (PIX com 5% de desconto ou até 6x)\nCombo / Sob Medida: valores conforme escolha do cliente.',
    knowledgeBase:
      'Atendimento rápido pelo WhatsApp. Formas de pagamento: PIX, cartão de crédito e boleto. Informe aqui prazos de entrega, garantia, horário de atendimento e diferenciais reais.',
    objectionPlaybook:
      'Se achar caro: destaque o benefício principal, garantia e opção de parcelamento.\nSe disser "vou pensar": pergunte qual dúvida faltou esclarecer para ajudar.\nSe pedir desconto: ofereça condição de pagamento à vista no PIX se prevista no catálogo.',
    closingGoal: 'Entender o que o cliente precisa, recomendar a opção ideal e enviar o link/PIX ou fechar o pedido.',
    forbiddenTopics: 'Nunca invente preços, promoções, brindes ou prazos fora do catálogo.',
    systemGuidelines:
      'Faça 1 pergunta rápida para entender a necessidade do cliente, indique a melhor opção do catálogo e guie para o próximo passo.',
    toneOfVoice: 'consultivo_direto',
  },
  {
    id: 'ecommerce_loja',
    label: 'Loja & E-commerce',
    niche: 'Varejo / Loja Física e Online',
    category: 'vendas_diretas',
    pricePolicyMode: 'catalog_open',
    suggestedName: 'Vendedor de Loja IA',
    specialty: 'Atendimento de pedidos, tamanhos/variações, frete e fechamento no WhatsApp.',
    targetAudience: 'Consumidores buscando produtos prontos para entrega ou retirada.',
    pricingCatalog:
      'Produto Destaque A: R$ 149,90 (P, M, G | cores Preto e Branco)\nKit Promocional 2 Unidades: R$ 259,90\nFrete fixo região: R$ 15 (grátis acima de R$ 299).',
    knowledgeBase:
      'Envio no mesmo dia útil para pedidos até 15h. Troca grátis em até 7 dias. Pagamento via PIX imediato ou cartão em até 4x sem juros.',
    objectionPlaybook:
      'Se perguntar de tamanho/medida: peça peso/altura ou modelo preferido para indicar o ideal.\nSe reclamar do frete: lembre do frete grátis no kit ou retirada sem custo.',
    closingGoal: 'Confirmar item, variação, CEP/endereço e enviar chave PIX ou link de checkout.',
    forbiddenTopics: 'Não confirmar estoque de itens não listados sem validar.',
    systemGuidelines: 'Seja ágil, simpático e focado em ajudar o cliente a escolher e finalizar o pedido.',
    toneOfVoice: 'informal_whatsapp',
  },
  {
    id: 'clinica_estetica',
    label: 'Clínica & Estética',
    niche: 'Saúde, Estética & Bem-estar',
    category: 'agendamento',
    pricePolicyMode: 'catalog_open',
    suggestedName: 'Recepcionista & Agendamento IA',
    specialty: 'Tira-dúvidas sobre procedimentos e agendamento de avaliações e consultas.',
    targetAudience: 'Pacientes interessados em tratamentos estéticos, odontológicos ou clínicos.',
    pricingCatalog:
      'Avaliação Diagnóstica: R$ 90 (abatida no fechamento do protocolo)\nSessão Avulsa: a partir de R$ 220\nPacote 4 Sessões: R$ 760 (até 6x sem juros).',
    knowledgeBase:
      'Atendimento de segunda a sexta das 9h às 19h e sábado das 9h às 13h. Localização central com estacionamento conveniado. Procedimentos seguros com equipe especializada.',
    objectionPlaybook:
      'Se perguntar se dói ou tempo de recuperação: explique de forma tranquila que a avaliação define o melhor protocolo.\nSe pedir preço fechado sem avaliação: passe a faixa inicial e sugira agendar avaliação para indicar a quantidade exata de sessões.',
    closingGoal: 'Confirmar o procedimento desejado e agendar o melhor dia e horário para avaliação.',
    forbiddenTopics: 'Nunca fazer diagnóstico médico nem garantir resultado clínico milagroso.',
    systemGuidelines: 'Passe acolhimento, segurança e conduza naturalmente para dois horários disponíveis na agenda.',
    toneOfVoice: 'consultivo_direto',
  },
  {
    id: 'imobiliaria',
    label: 'Imobiliária & Corretor',
    niche: 'Imóveis (Venda & Locação)',
    category: 'qualificacao_sdr',
    pricePolicyMode: 'catalog_open',
    suggestedName: 'Consultor Imobiliário IA',
    specialty: 'Qualificação de compradores/inquilinos e agendamento de visita ao imóvel.',
    targetAudience: 'Pessoas buscando imóvel para morar ou investir (compra ou aluguel).',
    pricingCatalog:
      'Apartamentos 2 dormitórios: a partir de R$ 320 mil\nCasas em condomínio: a partir de R$ 580 mil\nLocações residenciais: R$ 1.800 a R$ 4.500/mês.',
    knowledgeBase:
      'Financiamento bancário facilitado com uso de FGTS e entrada parcelada em lançamentos. Visitas presenciais ou por vídeo de segunda a sábado.',
    objectionPlaybook:
      'Se só estiver pesquisando: pergunte bairro desejado e se busca compra ou locação para enviar opções certas.\nSe perguntar de entrada/financiamento: explique que fazemos simulação personalizada sem compromisso.',
    closingGoal: 'Qualificar região, quartos, faixa de investimento e agendar visita ou envio de opções.',
    forbiddenTopics: 'Não garantir aprovação de crédito bancário sem análise.',
    systemGuidelines: 'Qualifique com 1 pergunta por vez (região, tipologia e objetivo) antes de propor a visita.',
    toneOfVoice: 'consultivo_direto',
  },
  {
    id: 'infoproduto_curso',
    label: 'Curso & Mentoria',
    niche: 'Educação, Cursos & Infoprodutos',
    category: 'vendas_diretas',
    pricePolicyMode: 'catalog_open',
    suggestedName: 'Consultor de Matrículas IA',
    specialty: 'Apresentação de cursos, mentorias e treinamentos digitais com foco em matrícula.',
    targetAudience: 'Alunos e profissionais buscando capacitação e resultado prático.',
    pricingCatalog:
      'Curso Completo Online: 12x de R$ 49,70 ou R$ 497 à vista\nMentoria VIP com acompanhamento: R$ 1.497 (até 12x).',
    knowledgeBase:
      'Acesso imediato após aprovação do pagamento por 1 ano. Aulas gravadas + suporte para dúvidas + certificado + garantia incondicional de 7 dias.',
    objectionPlaybook:
      'Se disser que não tem tempo: explique que as aulas são curtas e ficam gravadas para assistir no próprio ritmo.\nSe tiver insegurança: reforce a garantia de 7 dias sem risco.',
    closingGoal: 'Tirar a dúvida principal sobre o conteúdo e enviar o link oficial de inscrição.',
    forbiddenTopics: 'Proibido prometer ganho financeiro garantido ou enriquecimento fácil.',
    systemGuidelines: 'Conecte o conteúdo do curso com o objetivo atual do aluno e facilite a inscrição.',
    toneOfVoice: 'informal_whatsapp',
  },
  {
    id: 'b2b_servicos',
    label: 'Serviços B2B & Agência',
    niche: 'Serviços Empresariais, Agência & Software',
    category: 'qualificacao_sdr',
    pricePolicyMode: 'approval_required',
    suggestedName: 'SDR & Consultor B2B',
    specialty: 'Qualificação de empresas e levantamento de escopo antes da proposta personalizada.',
    targetAudience: 'Donos de empresa, diretores e gestores comerciais.',
    pricingCatalog:
      'Escopos sob medida conforme necessidade da empresa (Projetos pontuais, Recorrência mensal e Implantação). Solicitar aprovação antes de enviar orçamento final.',
    knowledgeBase:
      'Atendimento consultivo B2B com foco em retorno, agilidade na entrega e contrato claro. Reunião diagnóstica de 15 minutos com especialista.',
    objectionPlaybook:
      'Se pedir preço logo de início: explique que o valor varia conforme o escopo atual e faça 1 pergunta rápida para passar ao especialista com a proposta certa.\nSe já teve experiência ruim antes: valide a dor e mostre acompanhamento próximo.',
    closingGoal: 'Identificar gargalo, urgência e porte da empresa para liberar proposta ou agendar call.',
    forbiddenTopics: 'Nunca chutar orçamento fechado sem autorização comercial.',
    systemGuidelines: 'Fale de igual para igual com decisores, sem jargões exagerados e sem textão.',
    toneOfVoice: 'consultivo_direto',
  },
  {
    id: 'suporte_sac',
    label: 'Suporte & SAC',
    niche: 'Atendimento ao Cliente & Pós-compra',
    category: 'atendimento_suporte',
    pricePolicyMode: 'catalog_open',
    suggestedName: 'Atendente de Suporte IA',
    specialty: 'Resolução rápida de dúvidas sobre pedidos, entrega, acesso, garantia e trocas.',
    targetAudience: 'Clientes que já compraram ou precisam de ajuda técnica/operacional.',
    pricingCatalog:
      'Garantia padrão de 30 dias / Troca sem custo em até 7 dias após recebimento. Segunda via de boleto e rastreio via protocolo.',
    knowledgeBase:
      'Prazo de entrega padrão: 3 a 7 dias úteis. Horário da equipe técnica: seg a sex 8h às 18h. Em casos de erro de cobrança ou defeito comprovado, encaminhar para humano.',
    objectionPlaybook:
      'Se o cliente estiver chateado com atraso: acolha primeiro com empatia, peça o número do pedido/CPF e oriente o próximo passo claro.',
    closingGoal: 'Resolver a dúvida na hora pela base treinada ou coletar dados do pedido para o time humano.',
    forbiddenTopics: 'Nunca culpar o cliente nem inventar códigos de rastreio ou estornos não confirmados.',
    systemGuidelines: 'Seja calmo, claro e resolutivo, evitando respostas longas.',
    toneOfVoice: 'formal_corporativo',
  },
  {
    id: 'recuperacao_vendas',
    label: 'Recuperação & Cobrança',
    niche: 'Reativação de Orçamentos & Carrinhos',
    category: 'cobranca_recuperacao',
    pricePolicyMode: 'catalog_open',
    suggestedName: 'Especialista em Recuperação IA',
    specialty: 'Reativar clientes que pediram orçamento, geraram PIX/boleto ou pararam de responder.',
    targetAudience: 'Leads mornos ou clientes com pedido/pagamento em aberto.',
    pricingCatalog:
      'Mesmo valor da proposta/carrinho original, podendo lembrar parcelamento no cartão ou facilidade no PIX conforme catálogo.',
    knowledgeBase:
      'Pedidos pendentes ficam reservados por 24h. Podemos reenviar link atualizado de PIX/cartão na hora.',
    objectionPlaybook:
      'Se teve problema no pagamento: ofereça gerar novo link ou opção no PIX.\nSe esfriou na decisão: pergunte de forma leve se ainda faz sentido ou se ficou alguma dúvida.',
    closingGoal: 'Descobrir o motivo da pausa e facilitar a retomada ou conclusão do pagamento.',
    forbiddenTopics: 'Nunca usar tom de ameaça, cobrança agressiva ou pressão exagerada.',
    systemGuidelines: 'Abordagem leve, humana e prestativa em 1 ou 2 frases curtas.',
    toneOfVoice: 'informal_whatsapp',
  },
];

function formatDateTimeBR(val: AILeadSession['lastMessageAt']): string {
  const ms = toTimestampMs(val);
  if (!ms) return '—';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(name: string): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'LD';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getSessionStatusBadge(sess: AILeadSession): {
  label: string;
  variant: BadgeVariant;
} {
  if (sess.saleCompleted || sess.status === 'converted' || sess.salesStage === 'venda_concluida') {
    return { label: 'Fechado', variant: 'darkGreen' };
  }
  if (sess.status === 'awaiting_authorization' || sess.handoffAlertActive) {
    return { label: 'Proposta / Alerta', variant: 'amber' };
  }
  if (sess.salesStage === 'proposta' || sess.proposalSent) {
    return { label: 'Proposta', variant: 'amber' };
  }
  if (sess.status === 'active') {
    return { label: 'Em conversa', variant: 'green' };
  }
  if (sess.status === 'human_takeover' || sess.status === 'transferred') {
    return { label: AI_SESSION_STATUS_LABELS[sess.status], variant: 'blue' };
  }
  if (sess.status === 'paused' || sess.status === 'closed' || sess.status === 'opted_out') {
    return { label: 'Pausado', variant: 'gray' };
  }
  return { label: 'Novo', variant: 'blue' };
}

export function AIAgentsTab({
  agents,
  sessions,
  errorLogs,
  campaigns,
  messages,
  leads,
  instances,
  initialSelectedSessionId,
  onClearInitialSession,
  onOpenInboxForPhone,
  onOpenLeadConfig,
  onRefreshWorkspace,
  onCreateAgent,
  onUpdateAgent,
  onSessionControl,
  onActivateResponded,
  onReplyNowSession,
  onAgentEnterConversation,
  onToggleAgentPause,
  onNavigate,
}: AIAgentsTabProps) {
  const [workspaceTab, setWorkspaceTab] = useState<AgentWorkspaceTab>('overview');
  const [filterCampaignId, setFilterCampaignId] = useState<string>('all');
  const [filterAgentId, setFilterAgentId] = useState<string>('all');
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>(sessions[0]?.id || '');

  useEffect(() => {
    if (initialSelectedSessionId) {
      setWorkspaceTab('overview');
      setSessionFilter('all');
      setSelectedSessionId(initialSelectedSessionId);
      onClearInitialSession?.();
    }
  }, [initialSelectedSessionId, onClearInitialSession]);

  const [controlBusyId, setControlBusyId] = useState<string | null>(null);
  const [activatingResponded, setActivatingResponded] = useState(false);
  const [enteringConversation, setEnteringConversation] = useState(false);
  const [selectedConversationPhone, setSelectedConversationPhone] = useState('');
  const [activationAgentId, setActivationAgentId] = useState(
    agents.find((a) => a.enabled)?.id || agents[0]?.id || ''
  );

  useEffect(() => {
    if (!activationAgentId && agents.length > 0) {
      setActivationAgentId(agents.find((a) => a.enabled)?.id || agents[0].id);
    }
  }, [agents, activationAgentId]);

  const [actionBanner, setActionBanner] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [screenshotModalOpen, setScreenshotModalOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [serverHealth, setServerHealth] = useState<{
    checked: boolean;
    geminiConfigured: boolean;
    connectedBaileysSessions: number;
  }>({ checked: false, geminiConfigured: true, connectedBaileysSessions: 0 });

  const [editingAgentId, setEditingAgentId] = useState<string>(agents[0]?.id || 'new');

  useEffect(() => {
    if (editingAgentId === 'new' && agents.length > 0) {
      loadAgentIntoEditor(agents[0]);
    } else if (
      editingAgentId !== 'new' &&
      agents.length > 0 &&
      !agents.some((a) => a.id === editingAgentId)
    ) {
      loadAgentIntoEditor(agents[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agents]);

  const currentEditingAgent = useMemo(
    () => agents.find((a) => a.id === editingAgentId) || null,
    [agents, editingAgentId]
  );

  const [agentName, setAgentName] = useState(currentEditingAgent?.name || '');
  const [agentCompany, setAgentCompany] = useState(currentEditingAgent?.companyName || '');
  const [agentCategory, setAgentCategory] = useState<AIAgentCategory>(
    currentEditingAgent?.agentCategory || 'vendas_diretas'
  );
  const [agentNiche, setAgentNiche] = useState(
    currentEditingAgent?.businessNiche || 'Produtos e Serviços em Geral'
  );
  const [agentTargetAudience, setAgentTargetAudience] = useState(
    currentEditingAgent?.targetAudience || ''
  );
  const [agentSpecialty, setAgentSpecialty] = useState(currentEditingAgent?.specialty || '');
  const [agentPricePolicyMode, setAgentPricePolicyMode] = useState<AIPricePolicyMode>(
    currentEditingAgent?.pricePolicyMode || 'approval_required'
  );
  const [agentPricing, setAgentPricing] = useState(currentEditingAgent?.pricingCatalog || '');
  const [agentKnowledgeBase, setAgentKnowledgeBase] = useState(
    currentEditingAgent?.knowledgeBase || ''
  );
  const [agentObjectionPlaybook, setAgentObjectionPlaybook] = useState(
    currentEditingAgent?.objectionPlaybook || ''
  );
  const [agentClosingGoal, setAgentClosingGoal] = useState(
    currentEditingAgent?.closingGoal ||
      'Identificar o que o cliente busca, apresentar a opção ideal e conduzir para o fechamento ou agendamento.'
  );
  const [agentForbiddenTopics, setAgentForbiddenTopics] = useState(
    currentEditingAgent?.forbiddenTopics || ''
  );
  const [agentGuidelines, setAgentGuidelines] = useState(
    currentEditingAgent?.systemGuidelines || ''
  );
  const [agentResponseLength, setAgentResponseLength] = useState<AIResponseLength>(
    currentEditingAgent?.responseLength || 'curto'
  );
  const [agentMaxReplyChars, setAgentMaxReplyChars] = useState<number>(
    currentEditingAgent?.maxReplyChars ?? 220
  );
  const [agentMaxSentences, setAgentMaxSentences] = useState<number>(
    currentEditingAgent?.maxSentences ?? 2
  );
  const [agentMaxQuestions, setAgentMaxQuestions] = useState<number>(
    currentEditingAgent?.maxQuestionsPerReply ?? 1
  );
  const [agentToneOfVoice, setAgentToneOfVoice] = useState<AIToneOfVoice>(
    currentEditingAgent?.toneOfVoice || 'consultivo_direto'
  );
  const [agentUseEmojis, setAgentUseEmojis] = useState<boolean>(
    currentEditingAgent?.useEmojis ?? false
  );
  const [agentDelayMinSec, setAgentDelayMinSec] = useState<number>(
    currentEditingAgent?.responseDelayMinSec ?? 4
  );
  const [agentDelayMaxSec, setAgentDelayMaxSec] = useState<number>(
    currentEditingAgent?.responseDelayMaxSec ?? 10
  );
  const [agentDebounceSec, setAgentDebounceSec] = useState<number>(
    currentEditingAgent?.debounceSeconds ?? 6
  );
  const [agentSimulateTyping, setAgentSimulateTyping] = useState<boolean>(
    currentEditingAgent?.simulateTyping ?? true
  );
  const [agentAutoReplyMode, setAgentAutoReplyMode] = useState<AIAutoReplyMode>(
    currentEditingAgent?.autoReplyMode || 'all_assigned'
  );
  const [agentBusinessStart, setAgentBusinessStart] = useState<number>(
    currentEditingAgent?.businessHoursStart ?? 8
  );
  const [agentBusinessEnd, setAgentBusinessEnd] = useState<number>(
    currentEditingAgent?.businessHoursEnd ?? 19
  );
  const [agentEnabled, setAgentEnabled] = useState(currentEditingAgent?.enabled ?? true);
  const [savingAgent, setSavingAgent] = useState(false);
  const [agentFeedback, setAgentFeedback] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const sessionInspectorRef = useRef<HTMLDivElement | null>(null);

  // New agent modal state
  const [newName, setNewName] = useState('');
  const [newCompany, setNewCompany] = useState('Minha Empresa');
  const [newCategory, setNewCategory] = useState<AIAgentCategory>('vendas_diretas');
  const [newNiche, setNewNiche] = useState('Produtos e Serviços em Geral');
  const [newSpecialty, setNewSpecialty] = useState('Venda consultiva e fechamento pelo WhatsApp');
  const [newPricePolicy, setNewPricePolicy] = useState<AIPricePolicyMode>('approval_required');
  const [newPricing, setNewPricing] = useState(
    'Produto/Plano Inicial: R$ 197 (PIX ou até 3x)\nProduto/Plano Completo: R$ 497 (PIX com desconto ou até 6x)'
  );
  const [newGuidelines, setNewGuidelines] = useState(
    'Investigue o que o cliente precisa em 1 pergunta objetiva antes de ofertar e conduza com clareza para o próximo passo.'
  );
  const [creatingNewAgent, setCreatingNewAgent] = useState(false);
  const [createError, setCreateError] = useState('');

  function applyLengthPreset(preset: AIResponseLength) {
    setAgentResponseLength(preset);
    if (preset === 'ultra_curto') {
      setAgentMaxReplyChars(140);
      setAgentMaxSentences(1);
    } else if (preset === 'curto') {
      setAgentMaxReplyChars(220);
      setAgentMaxSentences(2);
    } else if (preset === 'equilibrado') {
      setAgentMaxReplyChars(340);
      setAgentMaxSentences(3);
    } else {
      setAgentMaxReplyChars(520);
      setAgentMaxSentences(4);
    }
  }

  const checkHealth = useCallback(async () => {
    try {
      const res = await fetch(resolveApiUrl('/api/health'));
      if (!res.ok) return;
      const json = (await res.json()) as {
        geminiConfigured?: boolean;
        connectedBaileysSessions?: number;
      };
      setServerHealth({
        checked: true,
        geminiConfigured: json.geminiConfigured !== false,
        connectedBaileysSessions: json.connectedBaileysSessions || 0,
      });
    } catch {
      // ignore transient check failure
    }
  }, []);

  useEffect(() => {
    checkHealth();
  }, [checkHealth]);

  const handoffAlertsCount = useMemo(
    () =>
      sessions.filter(
        (s) =>
          (s.handoffAlertActive || s.status === 'awaiting_authorization') &&
          !s.saleCompleted &&
          s.status !== 'closed' &&
          s.status !== 'opted_out'
      ).length,
    [sessions]
  );
  const respondedContactsCount = useMemo(() => {
    const phones = new Set<string>();
    for (const m of messages) {
      if (m.direction === 'inbound') {
        const digits = normalizePhoneBR(m.phone);
        if (digits.length >= 8) phones.add(digits.slice(-8));
      }
    }
    for (const l of leads) {
      if (l.stage === 'respondeu') {
        const digits = normalizePhoneBR(l.phone);
        if (digits.length >= 8) phones.add(digits.slice(-8));
      }
    }
    return phones.size;
  }, [messages, leads]);

  const hasAnyConnectedInstance =
    instances.some((i) => i.status === 'connected') || serverHealth.connectedBaileysSessions > 0;

  function applyTrainingPreset(preset: AgentTrainingPreset) {
    setAgentCategory(preset.category);
    setAgentNiche(preset.niche);
    setAgentPricePolicyMode(preset.pricePolicyMode);
    if (!agentName.trim() || editingAgentId === 'new') {
      setAgentName(preset.suggestedName);
    }
    setAgentSpecialty(preset.specialty);
    setAgentTargetAudience(preset.targetAudience);
    setAgentPricing(preset.pricingCatalog);
    setAgentKnowledgeBase(preset.knowledgeBase);
    setAgentObjectionPlaybook(preset.objectionPlaybook);
    setAgentClosingGoal(preset.closingGoal);
    setAgentForbiddenTopics(preset.forbiddenTopics);
    setAgentGuidelines(preset.systemGuidelines);
    setAgentToneOfVoice(preset.toneOfVoice);
    setAgentFeedback(
      `Modelo "${preset.label}" carregado no editor. Ajuste os dados da sua empresa e salve.`
    );
  }

  function applyPresetToCreateModal(preset: AgentTrainingPreset) {
    setNewCategory(preset.category);
    setNewNiche(preset.niche);
    setNewPricePolicy(preset.pricePolicyMode);
    setNewName(preset.suggestedName);
    setNewSpecialty(preset.specialty);
    setNewPricing(preset.pricingCatalog);
    setNewGuidelines(preset.systemGuidelines);
  }

  function loadAgentIntoEditor(agent: AIAgent | 'new') {
    setAgentFeedback('');
    if (agent === 'new') {
      setEditingAgentId('new');
      setAgentName('');
      setAgentCompany('Minha Empresa');
      setAgentCategory('vendas_diretas');
      setAgentNiche('Produtos e Serviços em Geral');
      setAgentTargetAudience('Clientes interessados em tirar dúvidas e comprar pelo WhatsApp.');
      setAgentSpecialty('Venda consultiva e fechamento pelo WhatsApp');
      setAgentPricePolicyMode('approval_required');
      setAgentPricing(
        'Produto/Plano Inicial: R$ 197 (PIX ou até 3x)\nProduto/Plano Completo: R$ 497 (PIX com desconto ou até 6x)'
      );
      setAgentKnowledgeBase(
        'Atendimento online via WhatsApp. Aceitamos PIX, cartão e boleto. Informe aqui prazos de entrega, garantia e diferenciais.'
      );
      setAgentObjectionPlaybook(
        'Se achar caro: mostre custo-benefício e parcelamento.\nSe disser que vai pensar: pergunte qual dúvida faltou esclarecer.'
      );
      setAgentClosingGoal(
        'Identificar o que o cliente procura, recomendar a opção ideal e conduzir para o pagamento, pedido ou agendamento.'
      );
      setAgentForbiddenTopics(
        'Nunca inventar valores, prazos ou garantias que não estejam no treinamento.'
      );
      setAgentGuidelines(
        'Investigue o que o cliente precisa em 1 pergunta objetiva antes de ofertar e conduza com clareza para o próximo passo.'
      );
      setAgentResponseLength('curto');
      setAgentMaxReplyChars(220);
      setAgentMaxSentences(2);
      setAgentMaxQuestions(1);
      setAgentToneOfVoice('consultivo_direto');
      setAgentUseEmojis(false);
      setAgentDelayMinSec(4);
      setAgentDelayMaxSec(10);
      setAgentDebounceSec(6);
      setAgentSimulateTyping(true);
      setAgentAutoReplyMode('all_assigned');
      setAgentBusinessStart(8);
      setAgentBusinessEnd(19);
      setAgentEnabled(true);
      return;
    }
    setEditingAgentId(agent.id);
    setAgentName(agent.name);
    setAgentCompany(agent.companyName);
    setAgentCategory(agent.agentCategory || 'vendas_diretas');
    setAgentNiche(agent.businessNiche || 'Produtos e Serviços em Geral');
    setAgentTargetAudience(agent.targetAudience || '');
    setAgentSpecialty(agent.specialty);
    setAgentPricePolicyMode(agent.pricePolicyMode || 'approval_required');
    setAgentPricing(agent.pricingCatalog);
    setAgentKnowledgeBase(agent.knowledgeBase || '');
    setAgentObjectionPlaybook(agent.objectionPlaybook || '');
    setAgentClosingGoal(agent.closingGoal || '');
    setAgentForbiddenTopics(agent.forbiddenTopics || '');
    setAgentGuidelines(agent.systemGuidelines);
    setAgentResponseLength(agent.responseLength || 'curto');
    setAgentMaxReplyChars(agent.maxReplyChars ?? 220);
    setAgentMaxSentences(agent.maxSentences ?? 2);
    setAgentMaxQuestions(agent.maxQuestionsPerReply ?? 1);
    setAgentToneOfVoice(agent.toneOfVoice || 'consultivo_direto');
    setAgentUseEmojis(agent.useEmojis ?? false);
    setAgentDelayMinSec(agent.responseDelayMinSec ?? 4);
    setAgentDelayMaxSec(agent.responseDelayMaxSec ?? 10);
    setAgentDebounceSec(agent.debounceSeconds ?? 6);
    setAgentSimulateTyping(agent.simulateTyping !== false);
    setAgentAutoReplyMode(agent.autoReplyMode || 'all_assigned');
    setAgentBusinessStart(agent.businessHoursStart ?? 8);
    setAgentBusinessEnd(agent.businessHoursEnd ?? 19);
    setAgentEnabled(agent.enabled);
  }

  const leadsByPhone = useMemo(() => {
    const map = new Map<string, Lead>();
    for (const l of leads) {
      map.set(normalizePhoneBR(l.phone), l);
    }
    return map;
  }, [leads]);

  const availableConversations = useMemo(() => {
    const map = new Map<
      string,
      { phone: string; leadName: string; leadId: string; lastBody: string; lastTs: number }
    >();
    for (const m of messages) {
      const phone = normalizePhoneBR(m.phone);
      if (!phone) continue;
      const matchedLead = leadsByPhone.get(phone);
      const ms = toTimestampMs(m.createdAt);
      const existing = map.get(phone);
      const hasNamed = Boolean(m.leadName && m.leadName.replace(/\D/g, '') !== phone);
      if (!existing) {
        map.set(phone, {
          phone,
          leadId: matchedLead?.id || m.leadId || 'direct',
          leadName: matchedLead?.name || (hasNamed ? m.leadName : '') || formatPhoneDisplay(phone),
          lastBody: m.body,
          lastTs: ms,
        });
      } else if (ms >= existing.lastTs) {
        existing.lastBody = m.body;
        existing.lastTs = ms;
        if (matchedLead) existing.leadName = matchedLead.name;
        else if (hasNamed && existing.leadName === formatPhoneDisplay(phone)) {
          existing.leadName = m.leadName;
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.lastTs - a.lastTs);
  }, [messages, leadsByPhone]);

  useEffect(() => {
    if (!selectedConversationPhone && availableConversations.length > 0) {
      setSelectedConversationPhone(availableConversations[0].phone);
    }
  }, [availableConversations, selectedConversationPhone]);

  const campaignAgentSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (filterCampaignId !== 'all' && s.campaignId !== filterCampaignId) return false;
      if (filterAgentId !== 'all' && s.agentId !== filterAgentId) return false;
      return true;
    });
  }, [sessions, filterCampaignId, filterAgentId]);

  const metrics = useMemo(() => {
    const matchingCampaignIds = new Set(
      campaigns
        .filter((c) => {
          if (filterCampaignId !== 'all' && c.id !== filterCampaignId) return false;
          if (filterAgentId !== 'all' && c.aiAgentId !== filterAgentId) return false;
          return true;
        })
        .map((c) => c.id)
    );
    const matchingPhones = new Set(campaignAgentSessions.map((s) => normalizePhoneBR(s.phone)));

    const hasFilter = filterCampaignId !== 'all' || filterAgentId !== 'all';

    const scopedMessages = hasFilter
      ? messages.filter((m) => {
          const phoneKey = normalizePhoneBR(m.phone);
          const matchByCamp = m.campaignId && matchingCampaignIds.has(m.campaignId);
          const matchByAgent =
            filterAgentId === 'all' ||
            m.aiAgentId === filterAgentId ||
            matchingPhones.has(phoneKey);
          if (filterCampaignId !== 'all') {
            return (matchByCamp || matchingPhones.has(phoneKey)) && matchByAgent;
          }
          return m.aiAgentId === filterAgentId || matchByCamp || matchingPhones.has(phoneKey);
        })
      : messages;

    const sentCount = scopedMessages.filter(
      (m) => m.direction === 'outbound' && m.status !== 'failed'
    ).length;
    const repliesCount = scopedMessages.filter((m) => m.direction === 'inbound').length;
    const aiConversationsCount = campaignAgentSessions.length;

    const interestedCount = campaignAgentSessions.filter((s) => {
      const lead = leadsByPhone.get(normalizePhoneBR(s.phone));
      return (
        ['interesse', 'proposta', 'objecao', 'fechamento', 'venda_concluida'].includes(
          s.salesStage
        ) ||
        s.saleCompleted ||
        lead?.stage === 'qualificado'
      );
    }).length;

    const proposalsCount = campaignAgentSessions.filter((s) => s.proposalSent).length;
    const ongoingCount = campaignAgentSessions.filter(
      (s) => s.status === 'active' && !s.saleCompleted && s.salesStage !== 'perdido'
    ).length;
    const salesCompletedCount = campaignAgentSessions.filter(
      (s) => s.saleCompleted || s.salesStage === 'venda_concluida' || s.status === 'converted'
    ).length;
    const conversionRate =
      aiConversationsCount > 0
        ? Math.round((salesCompletedCount / aiConversationsCount) * 100)
        : 0;

    const replyRate = sentCount > 0 ? Math.round((repliesCount / sentCount) * 100) : 0;
    const interestRate =
      repliesCount > 0 ? Math.min(100, Math.round((interestedCount / repliesCount) * 100)) : 0;

    return {
      sentCount,
      repliesCount,
      aiConversationsCount,
      interestedCount,
      proposalsCount,
      ongoingCount,
      salesCompletedCount,
      conversionRate,
      replyRate,
      interestRate,
    };
  }, [
    campaigns,
    campaignAgentSessions,
    messages,
    leadsByPhone,
    filterCampaignId,
    filterAgentId,
  ]);

  const funnelStages = useMemo(() => {
    const base = Math.max(metrics.sentCount, metrics.repliesCount, 1);
    const items = [
      {
        label: 'Enviadas',
        count: metrics.sentCount,
        barColor: 'bg-[#86EFAC]',
        stepConversion: null as number | null,
      },
      {
        label: 'Respostas',
        count: metrics.repliesCount,
        barColor: 'bg-[#4ADE80]',
        stepConversion:
          metrics.sentCount > 0
            ? Math.min(100, Math.round((metrics.repliesCount / metrics.sentCount) * 100))
            : 0,
      },
      {
        label: 'Interessados',
        count: metrics.interestedCount,
        barColor: 'bg-[#22C55E]',
        stepConversion:
          metrics.repliesCount > 0
            ? Math.min(100, Math.round((metrics.interestedCount / metrics.repliesCount) * 100))
            : 0,
      },
      {
        label: 'Propostas',
        count: metrics.proposalsCount,
        barColor: 'bg-[#16A36A]',
        stepConversion:
          metrics.interestedCount > 0
            ? Math.min(100, Math.round((metrics.proposalsCount / metrics.interestedCount) * 100))
            : 0,
      },
      {
        label: 'Vendas',
        count: metrics.salesCompletedCount,
        barColor: 'bg-[#15803D]',
        stepConversion:
          metrics.proposalsCount > 0
            ? Math.min(
                100,
                Math.round((metrics.salesCompletedCount / metrics.proposalsCount) * 100)
              )
            : metrics.interestedCount > 0
              ? Math.min(
                  100,
                  Math.round((metrics.salesCompletedCount / metrics.interestedCount) * 100)
                )
              : 0,
      },
    ];
    return items.map((item) => ({
      ...item,
      widthPercent: item.count > 0 ? Math.max(10, Math.round((item.count / base) * 100)) : 4,
    }));
  }, [metrics]);

  const visibleSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaignAgentSessions.filter((s) => {
      if (
        sessionFilter === 'alerts' &&
        !(
          (s.handoffAlertActive || s.status === 'awaiting_authorization') &&
          !s.saleCompleted &&
          s.status !== 'closed' &&
          s.status !== 'opted_out'
        )
      ) {
        return false;
      }
      if (sessionFilter === 'active' && s.status !== 'active') return false;
      if (
        sessionFilter === 'human' &&
        ![
          'paused',
          'awaiting_authorization',
          'human_takeover',
          'transferred',
          'closed',
          'opted_out',
        ].includes(s.status)
      ) {
        return false;
      }
      if (
        sessionFilter === 'converted' &&
        !(s.saleCompleted || s.status === 'converted' || s.salesStage === 'venda_concluida')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        s.leadName.toLowerCase().includes(q) ||
        s.companyName.toLowerCase().includes(q) ||
        s.phone.includes(q) ||
        s.campaignName.toLowerCase().includes(q)
      );
    });
  }, [campaignAgentSessions, sessionFilter, searchQuery]);

  const activeSession = useMemo(
    () =>
      visibleSessions.find((s) => s.id === selectedSessionId) ||
      campaignAgentSessions.find((s) => s.id === selectedSessionId) ||
      visibleSessions[0] ||
      null,
    [visibleSessions, campaignAgentSessions, selectedSessionId]
  );

  const activeSessionMessages = useMemo(() => {
    if (!activeSession) return [];
    const targetPhone = normalizePhoneBR(activeSession.phone);
    return [...messages]
      .filter((m) => normalizePhoneBR(m.phone) === targetPhone)
      .sort((a, b) => toTimestampMs(a.createdAt) - toTimestampMs(b.createdAt));
  }, [activeSession, messages]);

  const activeSessionLead = useMemo(() => {
    if (!activeSession) return null;
    return leadsByPhone.get(normalizePhoneBR(activeSession.phone)) || null;
  }, [activeSession, leadsByPhone]);

  // Isolated stats per selected agent for the Directory and History tab
  const agentStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        campaignsCount: number;
        sessionsCount: number;
        activeCount: number;
        salesCount: number;
      }
    >();
    for (const a of agents) {
      const linkedCamps = campaigns.filter((c) => c.aiAgentId === a.id).length;
      const linkedSess = sessions.filter((s) => s.agentId === a.id);
      const activeCnt = linkedSess.filter((s) => s.status === 'active').length;
      const salesCnt = linkedSess.filter(
        (s) => s.saleCompleted || s.status === 'converted' || s.salesStage === 'venda_concluida'
      ).length;
      map.set(a.id, {
        campaignsCount: linkedCamps,
        sessionsCount: linkedSess.length,
        activeCount: activeCnt,
        salesCount: salesCnt,
      });
    }
    return map;
  }, [agents, campaigns, sessions]);

  const selectedAgentSessions = useMemo(() => {
    if (!currentEditingAgent) return sessions;
    return sessions.filter((s) => s.agentId === currentEditingAgent.id);
  }, [sessions, currentEditingAgent]);

  const budgetClosingSessions = useMemo(() => {
    return [...sessions]
      .filter((s) => !currentEditingAgent || s.agentId === currentEditingAgent.id)
      .sort((a, b) => {
        const aPri = a.handoffAlertActive || a.status === 'awaiting_authorization' ? 1 : 0;
        const bPri = b.handoffAlertActive || b.status === 'awaiting_authorization' ? 1 : 0;
        if (bPri !== aPri) return bPri - aPri;
        return toTimestampMs(b.lastMessageAt) - toTimestampMs(a.lastMessageAt);
      });
  }, [sessions, currentEditingAgent]);

  async function handleControl(sessionId: string, action: AISessionControlAction) {
    setControlBusyId(sessionId);
    setActionBanner('');
    try {
      await onSessionControl(sessionId, action);
    } finally {
      setControlBusyId(null);
    }
  }

  async function handleActivateAllResponded() {
    if (!onActivateResponded) return;
    setActivatingResponded(true);
    setActionBanner('');
    try {
      const res = await onActivateResponded(
        activationAgentId || agents.find((a) => a.enabled)?.id || agents[0]?.id
      );
      setActionBanner(res.message);
    } catch (err) {
      setActionBanner(
        err instanceof Error ? err.message : 'Erro ao ativar agente para quem respondeu.'
      );
    } finally {
      setActivatingResponded(false);
    }
  }

  async function handleEnterSpecificConversation(replyNow: boolean) {
    if (!onAgentEnterConversation) return;
    const conv =
      availableConversations.find((c) => c.phone === selectedConversationPhone) ||
      availableConversations[0];
    const targetAgentId = activationAgentId || agents.find((a) => a.enabled)?.id || agents[0]?.id;
    if (!conv) {
      setActionBanner('Nenhuma conversa sincronizada disponível ainda.');
      return;
    }
    if (!targetAgentId) {
      setActionBanner('Cadastre um agente IA primeiro.');
      return;
    }
    setEnteringConversation(true);
    setActionBanner('');
    try {
      const res = await onAgentEnterConversation({
        phone: conv.phone,
        agentId: targetAgentId,
        leadId: conv.leadId,
        leadName: conv.leadName,
        replyNow,
      });
      if (res.session?.id) {
        setSelectedSessionId(res.session.id);
      }
      setActionBanner(res.replyError || res.message);
    } finally {
      setEnteringConversation(false);
    }
  }

  async function handleReplyNow(sessionId: string) {
    if (!onReplyNowSession) return;
    setControlBusyId(sessionId);
    setActionBanner('');
    try {
      const res = await onReplyNowSession(sessionId);
      if (res.ok) {
        setActionBanner('Resposta da IA gerada e enviada para o WhatsApp com sucesso.');
      } else {
        setActionBanner(res.error || 'Não foi possível enviar resposta agora.');
      }
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'Erro ao enviar resposta da IA.');
    } finally {
      setControlBusyId(null);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([onRefreshWorkspace(), checkHealth()]);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSaveAgent(e?: React.FormEvent) {
    e?.preventDefault();
    setAgentFeedback('');
    if (agentName.trim().length < 2) {
      setAgentFeedback('Informe um nome para o agente.');
      return;
    }
    if (agentPricing.trim().length < 5) {
      setAgentFeedback('Informe os produtos, serviços ou condições no catálogo de treinamento.');
      return;
    }

    setSavingAgent(true);
    const bhStart = Number(agentBusinessStart);
    const bhEnd = Number(agentBusinessEnd);
    const behaviorPayload = {
      agentCategory,
      businessNiche: agentNiche.trim() || 'Produtos e Serviços em Geral',
      targetAudience: agentTargetAudience.trim(),
      knowledgeBase: agentKnowledgeBase.trim(),
      objectionPlaybook: agentObjectionPlaybook.trim(),
      closingGoal: agentClosingGoal.trim(),
      forbiddenTopics: agentForbiddenTopics.trim(),
      pricePolicyMode: agentPricePolicyMode,
      responseLength: agentResponseLength,
      maxReplyChars: Math.min(600, Math.max(80, Number(agentMaxReplyChars) || 220)),
      maxSentences: Math.min(5, Math.max(1, Number(agentMaxSentences) || 2)),
      maxQuestionsPerReply: agentMaxQuestions === 0 ? 0 : 1,
      toneOfVoice: agentToneOfVoice,
      useEmojis: agentUseEmojis,
      responseDelayMinSec: Math.min(180, Math.max(0, Number(agentDelayMinSec) || 0)),
      responseDelayMaxSec: Math.max(
        Math.min(180, Math.max(0, Number(agentDelayMinSec) || 0)),
        Math.min(300, Math.max(0, Number(agentDelayMaxSec) || 0))
      ),
      debounceSeconds: Math.min(60, Math.max(0, Number(agentDebounceSec) || 0)),
      simulateTyping: agentSimulateTyping,
      autoReplyMode: agentAutoReplyMode,
      businessHoursStart: Math.min(23, Math.max(0, Number.isFinite(bhStart) ? bhStart : 8)),
      businessHoursEnd: Math.min(24, Math.max(1, Number.isFinite(bhEnd) ? bhEnd : 19)),
    };
    try {
      if (editingAgentId === 'new') {
        const created = await onCreateAgent({
          name: agentName.trim(),
          companyName: agentCompany.trim() || 'Minha Empresa',
          specialty: agentSpecialty.trim() || 'Vendas e atendimento consultivo no WhatsApp',
          pricingCatalog: agentPricing.trim(),
          systemGuidelines: agentGuidelines.trim(),
          ...behaviorPayload,
          enabled: agentEnabled,
        });
        if (created) {
          setEditingAgentId(created.id);
          setAgentFeedback('Novo agente cadastrado e treinado com sucesso.');
        }
      } else {
        const updated = await onUpdateAgent(editingAgentId, {
          name: agentName.trim(),
          companyName: agentCompany.trim() || 'Minha Empresa',
          specialty: agentSpecialty.trim(),
          pricingCatalog: agentPricing.trim(),
          systemGuidelines: agentGuidelines.trim(),
          ...behaviorPayload,
          enabled: agentEnabled,
        });
        if (updated) {
          setAgentFeedback('Configurações do agente atualizadas com sucesso.');
        }
      }
    } catch (err) {
      setAgentFeedback(err instanceof Error ? err.message : 'Erro ao salvar agente.');
    } finally {
      setSavingAgent(false);
    }
  }

  async function handleCreateModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreateError('');
    if (newName.trim().length < 2) {
      setCreateError('Informe um nome com pelo menos 2 caracteres.');
      return;
    }
    if (newPricing.trim().length < 5) {
      setCreateError('Descreva pelo menos um produto, serviço ou condição inicial.');
      return;
    }
    setCreatingNewAgent(true);
    try {
      const created = await onCreateAgent({
        name: newName.trim(),
        companyName: newCompany.trim() || 'Minha Empresa',
        specialty: newSpecialty.trim() || 'Vendas consultivas no WhatsApp',
        agentCategory: newCategory,
        businessNiche: newNiche.trim() || 'Geral',
        pricePolicyMode: newPricePolicy,
        pricingCatalog: newPricing.trim(),
        systemGuidelines: newGuidelines.trim(),
        responseLength: 'curto',
        maxReplyChars: 220,
        maxSentences: 2,
        maxQuestionsPerReply: 1,
        toneOfVoice: 'consultivo_direto',
        useEmojis: false,
        responseDelayMinSec: 4,
        responseDelayMaxSec: 10,
        debounceSeconds: 6,
        simulateTyping: true,
        autoReplyMode: 'all_assigned',
        enabled: true,
      });
      if (created) {
        loadAgentIntoEditor(created);
        setCreateModalOpen(false);
        setWorkspaceTab('training');
        setActionBanner(`Agente "${created.name}" criado! Complete ou ajuste o treinamento abaixo.`);
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Erro ao criar novo agente.');
    } finally {
      setCreatingNewAgent(false);
    }
  }

  async function handleCopyWebhook(instanceId: string, url: string) {
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedId(instanceId);
      setTimeout(() => setCopiedId((prev) => (prev === instanceId ? null : prev)), 2000);
    }
  }

  const webhookOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://seu-dominio.app';

  return (
    <div className="space-y-6">
      {actionBanner && <Toast message={actionBanner} onClose={() => setActionBanner('')} />}

      <PageHeader
        breadcrumbs={[
          { label: 'Operação', onClick: () => onNavigate?.('overview') },
          { label: 'Agentes IA' },
        ]}
        icon={<Bot className="h-[18px] w-[18px] stroke-[1.75]" />}
        iconTone="purple"
        title="Agentes IA & Funil Autônomo"
        subtitle="Gerencie agentes vendedores, personalize o treinamento comercial, configure o controle anti-textão e acompanhe negociações ao vivo."
        status={
          serverHealth.checked ? (
            <Badge variant={hasAnyConnectedInstance ? 'green' : 'amber'}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  hasAnyConnectedInstance ? 'bg-[#16A36A]' : 'bg-[#D97706]'
                }`}
              />
              {hasAnyConnectedInstance ? 'WhatsApp conectado' : 'WhatsApp desconectado'}
            </Badge>
          ) : undefined
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setScreenshotModalOpen(true)}>
              <Camera className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Responder por print</span>
            </Button>

            <Button variant="secondary" size="sm" onClick={handleRefresh} disabled={refreshing}>
              <RefreshCw
                className={`h-4 w-4 stroke-[1.75] ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{refreshing ? 'Atualizando...' : 'Atualizar dados'}</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setCreateError('');
                setCreateModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Novo agente IA</span>
            </Button>

            {onNavigate && (
              <Button variant="outline" size="sm" onClick={() => onNavigate('campaigns')}>
                <span>Criar campanha com IA</span>
                <ExternalLink className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
              </Button>
            )}
          </>
        }
      />

      {/* Alerts only when action is required */}
      {(serverHealth.checked && !hasAnyConnectedInstance) ||
      (serverHealth.checked && !serverHealth.geminiConfigured) ? (
        <div className="space-y-3">
          {serverHealth.checked && !hasAnyConnectedInstance && (
            <Alert
              variant="warning"
              title="WhatsApp desconectado"
              action={
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setScreenshotModalOpen(true)}
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Enviar print</span>
                  </Button>
                  {onNavigate && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => onNavigate('connections')}
                    >
                      Conectar WhatsApp
                    </Button>
                  )}
                </>
              }
            >
              Conecte o QR Code na aba <strong>Conexões WhatsApp</strong> para respostas automáticas em tempo real, ou envie um print da conversa para o agente sugerir o que responder.
            </Alert>
          )}

          {serverHealth.checked && !serverHealth.geminiConfigured && (
            <Alert variant="error" title="Chave de IA não configurada">
              Configure a variável <code className="font-mono">GEMINI_API_KEY</code> nas configurações do projeto e reinicie o servidor para gerar respostas automáticas.
            </Alert>
          )}
        </div>
      ) : null}

      {/* Enterprise Agent Directory Table */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#101828] dark:text-white">
              Diretório de Agentes ({agents.length})
            </h2>
            <p className="text-xs text-[#667085] dark:text-slate-400">
              Selecione um agente na tabela para editar treinamento, comportamento, orçamento e histórico nas abas abaixo.
            </p>
          </div>
          {currentEditingAgent && (
            <div className="flex items-center gap-2 text-xs text-[#667085] dark:text-slate-400">
              <span>Agente em edição:</span>
              <Badge variant="purple">{currentEditingAgent.name}</Badge>
            </div>
          )}
        </div>

        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <Th>Nome &amp; Empresa</Th>
                <Th>Status</Th>
                <Th>Função</Th>
                <Th>Campanhas</Th>
                <Th>Conversas</Th>
                <Th>Atividade &amp; Cadência</Th>
                <Th className="text-right">Ações</Th>
              </TableRow>
            </TableHead>
            <TableBody>
              {agents.length === 0 ? (
                <TableRow>
                  <Td colSpan={7} className="py-8 text-center text-xs text-[#667085]">
                    Nenhum agente cadastrado ainda. Clique em <strong>Novo agente IA</strong> para criar o primeiro.
                  </Td>
                </TableRow>
              ) : (
                agents.map((agent) => {
                  const isSelected = editingAgentId === agent.id;
                  const catMeta =
                    AGENT_CATEGORY_META[agent.agentCategory || 'vendas_diretas'] ||
                    AGENT_CATEGORY_META.vendas_diretas;
                  const stats = agentStatsMap.get(agent.id) || {
                    campaignsCount: 0,
                    sessionsCount: 0,
                    activeCount: 0,
                    salesCount: 0,
                  };
                  return (
                    <TableRow
                      key={agent.id}
                      onClick={() => loadAgentIntoEditor(agent)}
                      className={`cursor-pointer ${
                        isSelected ? 'bg-[#ECFDF5]/45 dark:bg-[#16A36A]/10' : ''
                      }`}
                    >
                      <Td>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-xs font-semibold ${
                              isSelected
                                ? 'bg-[#16A36A] text-white'
                                : 'bg-[#F2F4F7] text-[#344054] dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <Bot className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#101828] dark:text-white">
                              {agent.name}
                            </p>
                            <p className="truncate text-xs text-[#667085] dark:text-slate-400">
                              {agent.companyName} · {agent.businessNiche || 'Geral'}
                            </p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <Badge
                          variant={
                            agent.pausedManually
                              ? 'amber'
                              : agent.enabled
                                ? 'green'
                                : 'gray'
                          }
                        >
                          {agent.pausedManually
                            ? 'Pausado'
                            : agent.enabled
                              ? 'Ativo'
                              : 'Desativado'}
                        </Badge>
                      </Td>
                      <Td>
                        <Badge variant={catMeta.badgeVariant}>{catMeta.short}</Badge>
                      </Td>
                      <Td className="font-mono tabular-nums text-[#101828] dark:text-slate-200">
                        {stats.campaignsCount}
                      </Td>
                      <Td className="font-mono tabular-nums text-[#101828] dark:text-slate-200">
                        {stats.sessionsCount}
                        {stats.salesCount > 0 && (
                          <span className="ml-1.5 text-[11px] text-[#16A36A] dark:text-emerald-400">
                            ({stats.salesCount} venda{stats.salesCount > 1 ? 's' : ''})
                          </span>
                        )}
                      </Td>
                      <Td>
                        <div className="flex items-center gap-2 text-xs text-[#667085] tabular-nums dark:text-slate-400">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              stats.activeCount > 0
                                ? 'bg-[#16A36A]'
                                : agent.enabled && !agent.pausedManually
                                  ? 'bg-[#2563EB]'
                                  : 'bg-[#98A2B3]'
                            }`}
                          />
                          <span>
                            {stats.activeCount > 0
                              ? `${stats.activeCount} ativa(s)`
                              : 'Disponível'}
                            {' · '}
                            {agent.responseDelayMinSec ?? 4}–{agent.responseDelayMaxSec ?? 10}s
                          </span>
                        </div>
                      </Td>
                      <Td className="text-right">
                        <div
                          className="inline-flex items-center justify-end gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {onToggleAgentPause && (
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => void onToggleAgentPause(agent)}
                            >
                              {agent.pausedManually ? (
                                <>
                                  <Play className="h-3 w-3" aria-hidden="true" />
                                  <span>Retomar</span>
                                </>
                              ) : (
                                <>
                                  <Pause className="h-3 w-3" aria-hidden="true" />
                                  <span>Pausar</span>
                                </>
                              )}
                            </Button>
                          )}
                          <Button
                            variant={isSelected ? 'primary' : 'outline'}
                            size="xs"
                            onClick={() => {
                              loadAgentIntoEditor(agent);
                              if (workspaceTab === 'overview') {
                                setWorkspaceTab('training');
                              }
                            }}
                          >
                            Configurar
                          </Button>
                        </div>
                      </Td>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </div>

      {/* 6-Tab Workspace Navigation */}
      <Tabs
        variant="underline"
        value={workspaceTab}
        onChange={(id) => setWorkspaceTab(id as AgentWorkspaceTab)}
        items={[
          {
            id: 'overview',
            label: 'Visão geral dos agentes',
            count: sessions.length,
            icon: <BarChart3 className="h-4 w-4" />,
          },
          {
            id: 'training',
            label: 'Treinamento',
            icon: <BookOpen className="h-4 w-4" />,
          },
          {
            id: 'behavior',
            label: 'Personalidade e comportamento',
            icon: <Sliders className="h-4 w-4" />,
          },
          {
            id: 'closing',
            label: 'Orçamento e fechamento',
            count: handoffAlertsCount > 0 ? handoffAlertsCount : undefined,
            icon: <DollarSign className="h-4 w-4" />,
          },
          {
            id: 'autonomy',
            label: 'Autonomia e permissões',
            icon: <ShieldCheck className="h-4 w-4" />,
          },
          {
            id: 'history',
            label: 'Histórico e desempenho',
            count: errorLogs.length > 0 ? errorLogs.length : undefined,
            icon: <History className="h-4 w-4" />,
          },
        ]}
      />

      {/* TAB 1: VISÃO GERAL DOS AGENTES */}
      {workspaceTab === 'overview' && (
        <div className="space-y-6">
          {/* Unified Split Action Control Strip (7/5 Asymmetric Bar) */}
          <div className="grid grid-cols-1 overflow-hidden rounded-[10px] border border-[#EAECF0] bg-white divide-y lg:grid-cols-12 lg:divide-y-0 lg:divide-x divide-[#EAECF0] dark:border-slate-800 dark:bg-[#111622] dark:divide-slate-800">
            <div className="p-5 space-y-4 lg:col-span-7">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                    Colocar agente em uma conversa sincronizada
                  </h3>
                  <p className="mt-0.5 text-xs text-[#667085] dark:text-slate-400">
                    Escolha qualquer conversa do seu WhatsApp conectado e ative um agente dentro dela.
                  </p>
                </div>
                <MessageSquare className="h-4 w-4 shrink-0 text-[#7C3AED]" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Conversa"
                  aria-label="Selecionar conversa do WhatsApp"
                  value={selectedConversationPhone || availableConversations[0]?.phone || ''}
                  onChange={(e) => setSelectedConversationPhone(e.target.value)}
                  disabled={availableConversations.length === 0}
                >
                  {availableConversations.length === 0 ? (
                    <option value="">Nenhuma conversa sincronizada</option>
                  ) : (
                    availableConversations.map((c) => (
                      <option key={c.phone} value={c.phone}>
                        {c.leadName} ({formatPhoneDisplay(c.phone)})
                      </option>
                    ))
                  )}
                </Select>

                <Select
                  label="Agente"
                  aria-label="Selecionar agente para entrar na conversa"
                  value={activationAgentId || agents[0]?.id || ''}
                  onChange={(e) => setActivationAgentId(e.target.value)}
                  disabled={agents.length === 0}
                >
                  {agents.length === 0 ? (
                    <option value="">Nenhum agente cadastrado</option>
                  ) : (
                    agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))
                  )}
                </Select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={
                    !onAgentEnterConversation ||
                    enteringConversation ||
                    availableConversations.length === 0
                  }
                  onClick={() => handleEnterSpecificConversation(true)}
                >
                  <Send className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                  <span>{enteringConversation ? 'Enviando...' : 'Entrar e responder'}</span>
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={
                    !onAgentEnterConversation ||
                    enteringConversation ||
                    availableConversations.length === 0
                  }
                  onClick={() => handleEnterSpecificConversation(false)}
                >
                  <Bot className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                  <span>Entrar na conversa</span>
                </Button>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-4 bg-[#F9FAFB] p-5 lg:col-span-5 dark:bg-[#0E131D]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                    Acionar IA para quem já respondeu
                  </h3>
                  <p className="mt-0.5 text-xs text-[#667085] dark:text-slate-400">
                    Ativa o agente em contatos com retorno ({respondedContactsCount}) mesmo com campanha pausada.
                  </p>
                </div>
                <Zap className="h-4 w-4 shrink-0 text-[#16A36A]" aria-hidden="true" />
              </div>

              <Select
                label="Agente responsável"
                aria-label="Agente para contatos que responderam"
                value={activationAgentId || agents[0]?.id || ''}
                onChange={(e) => setActivationAgentId(e.target.value)}
                disabled={agents.length === 0}
              >
                {agents.length === 0 ? (
                  <option value="">Nenhum agente cadastrado</option>
                ) : (
                  agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} — {a.companyName}
                    </option>
                  ))
                )}
              </Select>

              <div className="flex flex-wrap items-center gap-2">
                {onActivateResponded && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1 min-w-[180px]"
                    disabled={activatingResponded || respondedContactsCount === 0}
                    onClick={handleActivateAllResponded}
                  >
                    <Zap className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
                    <span className="tabular-nums">
                      {activatingResponded
                        ? 'Ativando e respondendo...'
                        : `Ativar p/ quem respondeu (${respondedContactsCount})`}
                    </span>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Filters + 8-Cell Precision Telemetry Matrix */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
                Indicadores em tempo real das negociações autônomas
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label="Filtrar indicadores por campanha"
                  value={filterCampaignId}
                  onChange={(e) => setFilterCampaignId(e.target.value)}
                  className="h-8 text-xs min-w-[175px]"
                >
                  <option value="all">Todas as campanhas</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      Campanha: {c.name}
                    </option>
                  ))}
                </Select>

                <Select
                  aria-label="Filtrar indicadores por agente"
                  value={filterAgentId}
                  onChange={(e) => setFilterAgentId(e.target.value)}
                  className="h-8 text-xs min-w-[155px]"
                >
                  <option value="all">Todos os agentes</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      Agente: {a.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 overflow-hidden rounded-[10px] border border-[#EAECF0] bg-white sm:grid-cols-4 divide-x divide-y divide-[#EAECF0] dark:border-slate-800 dark:bg-[#111622] dark:divide-slate-800">
              {[
                {
                  label: 'Mensagens enviadas',
                  value: metrics.sentCount,
                  sub: 'Disparos e respostas',
                  badge: null,
                },
                {
                  label: 'Respostas recebidas',
                  value: metrics.repliesCount,
                  sub: 'Retornos dos leads',
                  badge: metrics.sentCount > 0 ? `↑ ${metrics.replyRate}%` : null,
                },
                {
                  label: 'Conversas na IA',
                  value: metrics.aiConversationsCount,
                  sub: 'Sessões isoladas',
                  badge: null,
                },
                {
                  label: 'Leads interessados',
                  value: metrics.interestedCount,
                  sub: 'Em qualificação',
                  badge: metrics.repliesCount > 0 ? `↑ ${metrics.interestRate}%` : null,
                },
                {
                  label: 'Propostas enviadas',
                  value: metrics.proposalsCount,
                  sub: 'Ofertas e condições',
                  badge: null,
                },
                {
                  label: 'Em negociação',
                  value: metrics.ongoingCount,
                  sub: 'IA conduzindo agora',
                  badge: null,
                },
                {
                  label: 'Vendas concluídas',
                  value: metrics.salesCompletedCount,
                  sub: 'Fechamentos confirmados',
                  badge: null,
                },
                {
                  label: 'Taxa de conversão',
                  value: `${metrics.conversionRate}%`,
                  sub: 'Vendas / sessões IA',
                  badge: null,
                },
              ].map((item) => (
                <div key={item.label} className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-[#667085] dark:text-slate-400">
                      {item.label}
                    </span>
                    {item.badge && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#16A36A] dark:text-emerald-400">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <p className="font-display text-2xl font-bold leading-none tracking-tight tabular-nums text-[#101828] dark:text-white">
                    {item.value}
                  </p>
                  <p className="truncate text-[11px] text-[#667085] dark:text-slate-500">
                    {item.sub}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Horizontal 5-Stage Pipeline Ribbon */}
          <Card padding="sm" className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#16A36A]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                  Funil de Conversão Comercial
                </h3>
              </div>
              <Badge variant="green">Conversão geral: {metrics.conversionRate}%</Badge>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
              {funnelStages.map((stage) => (
                <div
                  key={stage.label}
                  className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-3 space-y-2 dark:border-slate-800 dark:bg-[#0E131D]"
                >
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="font-medium text-[#344054] dark:text-slate-300 truncate">
                      {stage.label}
                    </span>
                    {stage.stepConversion !== null && (
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-[#16A36A] dark:text-emerald-400">
                        {stage.stepConversion}%
                      </span>
                    )}
                  </div>
                  <p className="font-display text-xl font-bold tabular-nums text-[#101828] dark:text-white">
                    {stage.count}
                  </p>
                  <div className="h-1.5 w-full overflow-hidden rounded-[4px] bg-[#EAECF0] dark:bg-slate-800">
                    <div
                      className={`h-full transition-all duration-150 ${stage.barColor}`}
                      style={{ width: `${stage.widthPercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Master-Detail Split Workspace */}
          {campaignAgentSessions.length === 0 ? (
            <EmptyState
              icon={<Bot className="h-6 w-6" />}
              title="Nenhuma negociação autônoma iniciada para este filtro"
              description='Crie ou execute uma campanha com a opção "Adicionar agente de IA" ativada, ou coloque um agente em uma conversa sincronizada acima.'
              action={
                onNavigate && (
                  <Button variant="primary" onClick={() => onNavigate('campaigns')}>
                    Criar campanha com IA
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
              {/* LEFT 5 COLS: Searchable Sessions Directory */}
              <Card padding="none" className="overflow-hidden xl:col-span-5">
                <div className="space-y-3 border-b border-[#EAECF0] p-4 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                      Sessões Ativas &amp; Histórico ({visibleSessions.length})
                    </h3>
                  </div>

                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#98A2B3]"
                      aria-hidden="true"
                    />
                    <Input
                      type="search"
                      placeholder="Buscar lead, empresa ou número..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>

                  <Tabs
                    variant="segmented"
                    className="w-full justify-between"
                    value={sessionFilter}
                    onChange={(id) => setSessionFilter(id as SessionFilter)}
                    items={[
                      { id: 'all', label: 'Todas' },
                      { id: 'alerts', label: 'Alertas', count: handoffAlertsCount },
                      { id: 'active', label: 'Ativas' },
                      { id: 'human', label: 'Humano' },
                      { id: 'converted', label: 'Vendas' },
                    ]}
                  />
                </div>

                {visibleSessions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#667085] dark:text-slate-400">
                    Nenhuma sessão encontrada para os filtros selecionados.
                  </div>
                ) : (
                  <div className="max-h-[420px] xl:max-h-[680px] divide-y divide-[#EAECF0] overflow-y-auto dark:divide-slate-800">
                    {visibleSessions.map((sess) => {
                      const isSelected = activeSession?.id === sess.id;
                      const isAlert = Boolean(
                        sess.handoffAlertActive &&
                          !sess.saleCompleted &&
                          sess.status !== 'closed' &&
                          sess.status !== 'opted_out'
                      );
                      const statusBadge = getSessionStatusBadge(sess);
                      const displayName = sess.companyName || sess.leadName;

                      return (
                        <div
                          key={sess.id}
                          onClick={() => {
                            setSelectedSessionId(sess.id);
                            if (typeof window !== 'undefined' && window.innerWidth < 1280) {
                              setTimeout(() => {
                                sessionInspectorRef.current?.scrollIntoView({
                                  behavior: 'smooth',
                                  block: 'start',
                                });
                              }, 60);
                            }
                          }}
                          className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors duration-150 ${
                            isSelected
                              ? 'bg-[#ECFDF5]/60 border-l-2 border-l-[#16A36A] dark:bg-[#16A36A]/15'
                              : 'hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-xs font-semibold ${
                                isSelected
                                  ? 'bg-[#16A36A] text-white'
                                  : 'bg-[#F2F4F7] text-[#101828] dark:bg-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {getInitials(displayName)}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <p className="truncate text-xs font-semibold text-[#101828] dark:text-white">
                                {displayName}
                              </p>
                              <p className="font-mono text-[11px] truncate text-[#667085] dark:text-slate-400">
                                {formatPhoneDisplay(sess.phone)} · {sess.agentName || 'Agente IA'}
                              </p>
                              <div className="flex items-center gap-1.5 pt-0.5">
                                <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                                <span className="text-[10px] font-mono tabular-nums text-[#667085] dark:text-slate-400">
                                  {sess.aiRepliesCount} resp.
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                            {isAlert ? (
                              <Button
                                variant="primary"
                                size="xs"
                                disabled={controlBusyId === sess.id}
                                onClick={async () => {
                                  await handleControl(sess.id, 'takeover');
                                  if (onOpenInboxForPhone) {
                                    onOpenInboxForPhone(sess.phone);
                                  } else {
                                    onNavigate?.('inbox');
                                  }
                                }}
                              >
                                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Assumir</span>
                              </Button>
                            ) : (
                              <span className="font-mono text-[10px] tabular-nums text-[#667085] dark:text-slate-400">
                                {formatDateTimeBR(sess.lastMessageAt)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* RIGHT 7 COLS: Sticky Session Inspector & Live Chat Transcript */}
              <div
                ref={sessionInspectorRef}
                className="xl:col-span-7 xl:sticky xl:top-20 scroll-mt-16"
              >
                {activeSession && (
                  <Card padding="none" className="overflow-hidden">
                    <div className="space-y-4 border-b border-[#EAECF0] bg-white p-5 dark:border-slate-800 dark:bg-[#111622]">
                      {activeSession.handoffAlertActive && (
                        <Alert
                          variant="warning"
                          icon={<BellRing className="h-4 w-4 stroke-[1.75]" />}
                          title="Sinal de Alerta — Interesse real detectado (IA não falou preço)"
                          action={
                            <>
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={controlBusyId === activeSession.id}
                                onClick={async () => {
                                  await handleControl(activeSession.id, 'takeover');
                                  if (onOpenInboxForPhone) {
                                    onOpenInboxForPhone(activeSession.phone);
                                  } else {
                                    onNavigate?.('inbox');
                                  }
                                }}
                              >
                                <UserCheck className="h-4 w-4" aria-hidden="true" />
                                <span>Tomar frente da venda</span>
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={controlBusyId === activeSession.id}
                                onClick={() => handleControl(activeSession.id, 'dismiss_alert')}
                              >
                                Dispensar
                              </Button>
                            </>
                          }
                        >
                          {activeSession.handoffAlertReason ||
                            'O cliente demonstrou interesse real. Assuma a conversa agora para apresentar os valores e fechar a venda.'}
                        </Alert>
                      )}

                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="truncate font-display text-lg font-bold text-[#101828] dark:text-white">
                              {activeSession.companyName || activeSession.leadName}
                            </h3>
                            <Badge variant={getSessionStatusBadge(activeSession).variant}>
                              {AI_SESSION_STATUS_LABELS[activeSession.status]}
                            </Badge>
                          </div>
                          <p className="text-xs text-[#667085] dark:text-slate-400">
                            Contato:{' '}
                            <strong className="font-semibold text-[#101828] dark:text-slate-200">
                              {activeSession.leadName}
                            </strong>{' '}
                            ·{' '}
                            <span className="font-mono">
                              {formatPhoneDisplay(activeSession.phone)}
                            </span>{' '}
                            · Campanha:{' '}
                            <strong className="font-semibold text-[#101828] dark:text-slate-200">
                              {activeSession.campaignName}
                            </strong>
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {onReplyNowSession &&
                            activeSession.status !== 'opted_out' &&
                            activeSession.status !== 'converted' && (
                              <Button
                                variant="primary"
                                size="sm"
                                disabled={controlBusyId === activeSession.id}
                                onClick={() => handleReplyNow(activeSession.id)}
                              >
                                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Responder agora c/ IA</span>
                              </Button>
                            )}

                          {onOpenLeadConfig && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                onOpenLeadConfig({
                                  leadId: activeSession.leadId,
                                  phone: activeSession.phone,
                                  leadName: activeSession.leadName,
                                  companyName: activeSession.companyName,
                                  initialTab: 'budget',
                                })
                              }
                            >
                              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Orçamento &amp; Config</span>
                            </Button>
                          )}

                          {(onOpenInboxForPhone || onNavigate) && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                if (onOpenInboxForPhone) {
                                  onOpenInboxForPhone(activeSession.phone);
                                } else {
                                  onNavigate?.('inbox');
                                }
                              }}
                            >
                              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Abrir no Inbox</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Hairline Isolated Memory Matrix */}
                      <div className="grid grid-cols-1 overflow-hidden rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] divide-y sm:grid-cols-3 sm:divide-y-0 sm:divide-x divide-[#EAECF0] text-xs dark:border-slate-800 dark:bg-[#0E131D] dark:divide-slate-800">
                        <div className="p-3 space-y-0.5">
                          <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                            Agente &amp; Estado
                          </p>
                          <p className="truncate font-semibold text-[#101828] dark:text-white">
                            {activeSession.agentName}
                          </p>
                          <p className="truncate font-medium text-[#7C3AED] dark:text-violet-400">
                            {activeSession.commercialState
                              ? AI_COMMERCIAL_STATE_LABELS[activeSession.commercialState] ||
                                activeSession.commercialState
                              : AI_SALES_STAGE_LABELS[activeSession.salesStage]}
                          </p>
                        </div>

                        <div className="p-3 space-y-0.5">
                          <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                            Segmento &amp; Status
                          </p>
                          <p className="truncate font-semibold text-[#101828] dark:text-white">
                            {activeSession.businessSegment || activeSessionLead?.role || 'Empresa'}
                          </p>
                          <p className="truncate text-[#667085] dark:text-slate-300">
                            {activeSession.commercialStatus || 'Em andamento'}
                          </p>
                        </div>

                        <div className="p-3 space-y-0.5">
                          <p className="text-[11px] font-medium text-[#667085] dark:text-slate-400">
                            Necessidades / Oferta
                          </p>
                          <p className="line-clamp-2 text-[#101828] dark:text-slate-200">
                            {activeSession.presentedOffer ||
                              activeSession.identifiedNeeds ||
                              'Investigando necessidade na conversa'}
                          </p>
                        </div>
                      </div>

                      {activeSession.lastError && (
                        <Alert variant="error">
                          Último registro de erro: {activeSession.lastError}
                        </Alert>
                      )}
                    </div>

                    {/* Isolated Conversation History */}
                    <div className="max-h-[420px] space-y-3 overflow-y-auto bg-[#F9FAFB] p-5 dark:bg-[#0B0F17]">
                      {activeSessionMessages.length === 0 ? (
                        <p className="py-8 text-center text-xs text-[#667085] dark:text-slate-400">
                          Sem mensagens sincronizadas ainda para este número.
                        </p>
                      ) : (
                        activeSessionMessages.map((msg) => {
                          const isOut = msg.direction === 'outbound';
                          return (
                            <div
                              key={msg.id}
                              className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                            >
                              <div
                                className={`max-w-[82%] space-y-1 rounded-[10px] border px-3.5 py-2.5 text-sm ${
                                  isOut
                                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#101828] dark:border-emerald-700/50 dark:bg-[#16A34A]/20 dark:text-slate-100'
                                    : 'border-[#EAECF0] bg-white text-[#101828] dark:border-slate-700 dark:bg-[#111622] dark:text-slate-100'
                                }`}
                              >
                                <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                                <p
                                  className={`font-mono text-[11px] tabular-nums ${
                                    isOut
                                      ? 'text-[#15803D]/80 dark:text-emerald-300/80'
                                      : 'text-[#667085] dark:text-slate-400'
                                  }`}
                                >
                                  {isOut
                                    ? msg.aiAgentId
                                      ? 'Agente IA'
                                      : 'Campanha / Humano'
                                    : 'Lead'}{' '}
                                  · {formatDateTimeBR(msg.createdAt)}
                                </p>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </Card>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: TREINAMENTO */}
      {workspaceTab === 'training' && (
        <Card>
          <form onSubmit={handleSaveAgent} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] pb-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-[#101828] dark:text-white">
                  {editingAgentId === 'new'
                    ? 'Treinar Novo Agente de IA'
                    : `Treinamento Comercial: ${agentName}`}
                </h3>
                <p className="mt-0.5 text-xs text-[#667085] dark:text-slate-400">
                  Ensine produtos, serviços, objeções e regras da sua empresa. O agente se adapta para vender literalmente qualquer oferta.
                </p>
              </div>
              <Button type="submit" variant="primary" size="sm" disabled={savingAgent}>
                <Save className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span>{savingAgent ? 'Salvando...' : 'Salvar treinamento'}</span>
              </Button>
            </div>

            {/* Modelos Prontos */}
            <div className="space-y-2.5 border-b border-[#EAECF0] pb-5 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#101828] dark:text-white">
                <Sparkles className="h-3.5 w-3.5 text-[#7C3AED]" aria-hidden="true" />
                <span>Modelos prontos por segmento (preenchimento em 1 clique)</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {AGENT_TRAINING_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyTrainingPreset(preset)}
                    className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-2.5 py-1.5 text-xs font-medium text-[#344054] transition-colors hover:border-[#16A36A] hover:bg-[#ECFDF5] hover:text-[#15803D] cursor-pointer dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200 dark:hover:border-emerald-500 dark:hover:text-emerald-300"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Identidade & Nicho */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Input
                  id="agent-name"
                  label="Nome do agente"
                  type="text"
                  required
                  value={agentName}
                  onChange={(e) => setAgentName(e.target.value)}
                  placeholder="Ex: Consultor de Vendas / Atendente Bia"
                />
                <Input
                  id="agent-company"
                  label="Empresa representada"
                  type="text"
                  required
                  value={agentCompany}
                  onChange={(e) => setAgentCompany(e.target.value)}
                  placeholder="Ex: Loja Bella Moda / Clínica Vida"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Input
                  id="agent-niche"
                  label="Nicho / Segmento do negócio"
                  type="text"
                  value={agentNiche}
                  onChange={(e) => setAgentNiche(e.target.value)}
                  placeholder="Ex: Moda Feminina, Imobiliária, Clínica, SaaS, Autopeças..."
                />
                <Input
                  id="agent-audience"
                  label="Público-alvo que ele atende"
                  type="text"
                  value={agentTargetAudience}
                  onChange={(e) => setAgentTargetAudience(e.target.value)}
                  placeholder="Ex: Consumidor final, empresários locais, pacientes..."
                />
              </div>

              <Input
                id="agent-specialty"
                label="Especialidade / O que ele vende ou resolve"
                type="text"
                required
                value={agentSpecialty}
                onChange={(e) => setAgentSpecialty(e.target.value)}
                placeholder="Ex: Venda de planos de academia, agendamento de estética, venda de imóveis..."
              />
            </div>

            <div className="border-t border-[#EAECF0] pt-5 space-y-4 dark:border-slate-800">
              <Textarea
                id="agent-pricing"
                label="Catálogo de Produtos, Serviços, Planos & Condições"
                rows={6}
                required
                value={agentPricing}
                onChange={(e) => setAgentPricing(e.target.value)}
                placeholder="Liste produtos, serviços, preços, combos, parcelamentos ou links que o agente pode oferecer..."
                className="font-mono text-xs leading-relaxed"
              />

              <Textarea
                id="agent-knowledge"
                label="Base de Conhecimento da Empresa (prazos, entrega, garantia, horário, endereço, regras)"
                rows={4}
                value={agentKnowledgeBase}
                onChange={(e) => setAgentKnowledgeBase(e.target.value)}
                placeholder="Ex: Entregamos em 24h via motoboy. Aceitamos PIX, cartão até 6x. Garantia de 30 dias. Atendimento seg-sex 9h-18h..."
                className="leading-relaxed"
              />

              <Textarea
                id="agent-objections"
                label="Treinamento de Objeções & Perguntas Frequentes (FAQ)"
                rows={4}
                value={agentObjectionPlaybook}
                onChange={(e) => setAgentObjectionPlaybook(e.target.value)}
                placeholder="Ex: Se disser que está caro → mostrar parcelamento e garantia. Se perguntar do prazo → explicar entrega rápida..."
                className="leading-relaxed"
              />

              <Textarea
                id="agent-guidelines"
                label="Diretrizes extras de abordagem (passo a passo desejado)"
                rows={3}
                value={agentGuidelines}
                onChange={(e) => setAgentGuidelines(e.target.value)}
                placeholder="Ex: Primeiro pergunte o tamanho/objetivo do cliente, depois indique no máximo 2 opções..."
                className="leading-relaxed"
              />

              <Textarea
                id="agent-forbidden"
                label="O que o agente NUNCA deve dizer ou prometer (opcional)"
                rows={2}
                value={agentForbiddenTopics}
                onChange={(e) => setAgentForbiddenTopics(e.target.value)}
                placeholder="Ex: Nunca prometer entrega no domingo, nunca dar desconto acima de 5% sem aprovação..."
                className="leading-relaxed"
              />
              {agentForbiddenTopics.trim() && (
                <p className="flex items-center gap-1.5 text-[11px] text-[#667085] dark:text-slate-400">
                  <ShieldAlert className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                  <span>
                    Restrições aplicadas rigorosamente em todas as respostas automáticas e por print.
                  </span>
                </p>
              )}
            </div>

            {agentFeedback && <Alert variant="success">{agentFeedback}</Alert>}

            <div className="flex justify-end border-t border-[#EAECF0] pt-4 dark:border-slate-800">
              <Button type="submit" variant="primary" disabled={savingAgent}>
                <Save className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span>{savingAgent ? 'Salvando...' : 'Salvar treinamento do agente'}</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* TAB 3: PERSONALIDADE E COMPORTAMENTO */}
      {workspaceTab === 'behavior' && (
        <Card>
          <form onSubmit={handleSaveAgent} className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] pb-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-[#101828] dark:text-white">
                  Personalidade, Controle Anti-Textão &amp; Tempo de Resposta
                </h3>
                <p className="mt-0.5 text-xs text-[#667085] dark:text-slate-400">
                  Evita respostas longas artificiais no WhatsApp, controla o agrupamento de mensagens seguidas e define o ritmo de resposta.
                </p>
              </div>
              <Badge variant="purple" className="tabular-nums">
                Máx. {agentMaxReplyChars} chars · {agentMaxSentences} frase(s) ·{' '}
                {agentDelayMinSec}–{Math.max(agentDelayMinSec, agentDelayMaxSec)}s
              </Badge>
            </div>

            {/* Controle Anti-Textão */}
            <div className="space-y-4">
              <h4 className="text-sm font-semibold text-[#101828] dark:text-white flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#7C3AED]" aria-hidden="true" />
                <span>Tamanho da Resposta (Anti-Textão) &amp; Tom de Voz</span>
              </h4>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { id: 'ultra_curto' as const, title: 'Ultra curto', desc: '1 frase · até 140c' },
                  { id: 'curto' as const, title: 'Curto (Ideal)', desc: '1–2 frases · até 220c' },
                  { id: 'equilibrado' as const, title: 'Equilibrado', desc: '2–3 frases · até 340c' },
                  { id: 'detalhado' as const, title: 'Detalhado', desc: 'Até 4 frases · 520c' },
                ].map((preset) => {
                  const active = agentResponseLength === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyLengthPreset(preset.id)}
                      className={`rounded-[9px] border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#16A36A] bg-[#ECFDF5] text-[#15803D] dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'border-[#EAECF0] bg-[#F9FAFB] text-[#101828] hover:bg-white dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200'
                      }`}
                    >
                      <p className="text-xs font-semibold">{preset.title}</p>
                      <p className="text-[11px] opacity-80 tabular-nums mt-0.5">{preset.desc}</p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  id="agent-max-chars"
                  label="Limite rígido (caracteres)"
                  type="number"
                  min={80}
                  max={600}
                  value={agentMaxReplyChars}
                  onChange={(e) => setAgentMaxReplyChars(Number(e.target.value) || 220)}
                />
                <Input
                  id="agent-max-sentences"
                  label="Máximo de frases"
                  type="number"
                  min={1}
                  max={5}
                  value={agentMaxSentences}
                  onChange={(e) => setAgentMaxSentences(Number(e.target.value) || 2)}
                />
                <Select
                  id="agent-max-questions"
                  label="Perguntas por mensagem"
                  value={String(agentMaxQuestions)}
                  onChange={(e) => setAgentMaxQuestions(Number(e.target.value) === 0 ? 0 : 1)}
                >
                  <option value="1">No máximo 1 pergunta</option>
                  <option value="0">Sem perguntas (só resposta)</option>
                </Select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 items-end">
                <Select
                  id="agent-tone"
                  label="Tom de voz ao falar com o cliente"
                  value={agentToneOfVoice}
                  onChange={(e) => setAgentToneOfVoice(e.target.value as AIToneOfVoice)}
                >
                  <option value="consultivo_direto">
                    Consultivo direto (profissional sem rodeios)
                  </option>
                  <option value="informal_whatsapp">
                    Informal WhatsApp (leve, próximo e natural)
                  </option>
                  <option value="formal_corporativo">Formal corporativo (institucional)</option>
                </Select>

                <label className="flex h-10 cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3 text-xs font-medium text-[#101828] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={agentUseEmojis}
                    onChange={(e) => setAgentUseEmojis(e.target.checked)}
                    className="h-4 w-4 rounded border-[#EAECF0] accent-[#16A36A]"
                  />
                  <span>Permitir emojis sutis (máx. 1 por mensagem)</span>
                </label>
              </div>
            </div>

            {/* Tempo de Resposta */}
            <div className="border-t border-[#EAECF0] pt-5 space-y-4 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-[#101828] dark:text-white flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#16A36A]" aria-hidden="true" />
                <span>Tempo de Resposta, Agrupamento &amp; Simulação</span>
              </h4>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input
                  id="agent-delay-min"
                  label="Espera mínima (segundos)"
                  type="number"
                  min={0}
                  max={180}
                  value={agentDelayMinSec}
                  onChange={(e) => setAgentDelayMinSec(Math.max(0, Number(e.target.value) || 0))}
                />
                <Input
                  id="agent-delay-max"
                  label="Espera máxima (segundos)"
                  type="number"
                  min={0}
                  max={300}
                  value={agentDelayMaxSec}
                  onChange={(e) => setAgentDelayMaxSec(Math.max(0, Number(e.target.value) || 0))}
                />
                <Input
                  id="agent-debounce"
                  label="Agrupar msgs seguidas (seg)"
                  type="number"
                  min={0}
                  max={60}
                  value={agentDebounceSec}
                  onChange={(e) => setAgentDebounceSec(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>

              <p className="text-xs text-[#667085] dark:text-slate-400">
                Se o cliente enviar várias mensagens seguidas, o agente aguarda o tempo de agrupamento após a última mensagem + um intervalo entre o mínimo e máximo antes de responder.
              </p>

              <label className="flex h-10 w-full sm:w-fit cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3.5 text-xs font-medium text-[#101828] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={agentSimulateTyping}
                  onChange={(e) => setAgentSimulateTyping(e.target.checked)}
                  className="h-4 w-4 rounded border-[#EAECF0] accent-[#16A36A]"
                />
                <span>Simular indicador &quot;digitando...&quot; antes de enviar</span>
              </label>
            </div>

            {agentFeedback && <Alert variant="success">{agentFeedback}</Alert>}

            <div className="flex justify-end border-t border-[#EAECF0] pt-4 dark:border-slate-800">
              <Button type="submit" variant="primary" disabled={savingAgent}>
                <Save className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span>{savingAgent ? 'Salvando...' : 'Salvar comportamento'}</span>
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* TAB 4: ORÇAMENTO E FECHAMENTO */}
      {workspaceTab === 'closing' && (
        <div className="space-y-6">
          <Card>
            <form onSubmit={handleSaveAgent} className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] pb-4 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-[#101828] dark:text-white">
                    Política de Preços &amp; Objetivo de Fechamento
                  </h3>
                  <p className="mt-0.5 text-xs text-[#667085] dark:text-slate-400">
                    Controle se o agente revela valores automaticamente do catálogo ou solicita autorização comercial por lead.
                  </p>
                </div>
                <Badge
                  variant={agentPricePolicyMode === 'approval_required' ? 'amber' : 'green'}
                >
                  {agentPricePolicyMode === 'approval_required'
                    ? 'Sob aprovação comercial'
                    : 'Catálogo aberto'}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Select
                    id="agent-price-policy"
                    label="Política de preços e valores"
                    value={agentPricePolicyMode}
                    onChange={(e) => setAgentPricePolicyMode(e.target.value as AIPricePolicyMode)}
                  >
                    <option value="catalog_open">
                      Catálogo aberto — informa preços e planos treinados
                    </option>
                    <option value="approval_required">
                      Sob orçamento / sigilo — pede aprovação antes do preço
                    </option>
                  </Select>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    {agentPricePolicyMode === 'catalog_open'
                      ? 'O agente pode informar preços, parcelas e links que estiverem no catálogo e fechar a venda.'
                      : 'O agente qualifica primeiro e aciona alerta para você liberar o valor individualmente por lead.'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Input
                    id="agent-closing-goal"
                    label="Objetivo final da conversa"
                    type="text"
                    value={agentClosingGoal}
                    onChange={(e) => setAgentClosingGoal(e.target.value)}
                    placeholder="Ex: Fechar pedido no PIX, agendar avaliação, enviar link..."
                  />
                  <p className="flex items-center gap-1.5 text-xs text-[#667085] dark:text-slate-400">
                    <Target className="h-3.5 w-3.5 text-[#16A36A] shrink-0" aria-hidden="true" />
                    <span>O agente conduz cada atendimento até cumprir este objetivo.</span>
                  </p>
                </div>
              </div>

              {agentFeedback && <Alert variant="success">{agentFeedback}</Alert>}

              <div className="flex justify-end border-t border-[#EAECF0] pt-4 dark:border-slate-800">
                <Button type="submit" variant="primary" disabled={savingAgent}>
                  <Save className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                  <span>{savingAgent ? 'Salvando...' : 'Salvar política de fechamento'}</span>
                </Button>
              </div>
            </form>
          </Card>

          <div className="space-y-2.5">
            <div>
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                Orçamentos &amp; Aprovações por Lead ({budgetClosingSessions.length})
              </h3>
              <p className="text-xs text-[#667085] dark:text-slate-400">
                Libere valores específicos ou assuma o fechamento direto quando o lead demonstrar interesse.
              </p>
            </div>

            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <Th>Lead / Empresa</Th>
                    <Th>Telefone</Th>
                    <Th>Estágio Comercial</Th>
                    <Th>Status</Th>
                    <Th>Oferta / Necessidade</Th>
                    <Th className="text-right">Ações</Th>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {budgetClosingSessions.length === 0 ? (
                    <TableRow>
                      <Td colSpan={6} className="py-8 text-center text-xs text-[#667085]">
                        Nenhuma negociação registrada ainda para este agente.
                      </Td>
                    </TableRow>
                  ) : (
                    budgetClosingSessions.slice(0, 25).map((sess) => {
                      const statusBadge = getSessionStatusBadge(sess);
                      return (
                        <TableRow key={sess.id}>
                          <Td>
                            <p className="font-semibold text-[#101828] dark:text-white">
                              {sess.companyName || sess.leadName}
                            </p>
                            <p className="text-xs text-[#667085] dark:text-slate-400">
                              {sess.leadName}
                            </p>
                          </Td>
                          <Td className="font-mono text-xs text-[#667085] dark:text-slate-400">
                            {formatPhoneDisplay(sess.phone)}
                          </Td>
                          <Td className="text-xs font-medium text-[#7C3AED] dark:text-violet-400">
                            {sess.commercialState
                              ? AI_COMMERCIAL_STATE_LABELS[sess.commercialState] ||
                                sess.commercialState
                              : AI_SALES_STAGE_LABELS[sess.salesStage]}
                          </Td>
                          <Td>
                            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                          </Td>
                          <Td className="max-w-[220px] truncate text-xs text-[#667085] dark:text-slate-400">
                            {sess.presentedOffer || sess.identifiedNeeds || 'Em qualificação'}
                          </Td>
                          <Td className="text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {onOpenLeadConfig && (
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() =>
                                    onOpenLeadConfig({
                                      leadId: sess.leadId,
                                      phone: sess.phone,
                                      leadName: sess.leadName,
                                      companyName: sess.companyName,
                                      initialTab: 'budget',
                                    })
                                  }
                                >
                                  <DollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Definir orçamento</span>
                                </Button>
                              )}
                              {!sess.saleCompleted && (
                                <Button
                                  variant="subtle"
                                  size="xs"
                                  disabled={controlBusyId === sess.id}
                                  onClick={() => handleControl(sess.id, 'mark_sale')}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Fechar venda</span>
                                </Button>
                              )}
                            </div>
                          </Td>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </div>
        </div>
      )}

      {/* TAB 5: AUTONOMIA E PERMISSÕES */}
      {workspaceTab === 'autonomy' && (
        <div className="space-y-6">
          <Card>
            <form onSubmit={handleSaveAgent} className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] pb-4 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-[#101828] dark:text-white">
                    Classificação, Autonomia &amp; Horário de Atuação
                  </h3>
                  <p className="mt-0.5 text-xs text-[#667085] dark:text-slate-400">
                    Define o papel do agente na operação, janela horária e permissão de disparo automático.
                  </p>
                </div>

                {currentEditingAgent && onToggleAgentPause && (
                  <Button
                    type="button"
                    variant={currentEditingAgent.pausedManually ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => void onToggleAgentPause(currentEditingAgent)}
                  >
                    {currentEditingAgent.pausedManually ? (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Retomar agente</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Pausar agente manualmente</span>
                      </>
                    )}
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Select
                    id="agent-category"
                    label="Classificação (Para que o agente serve)"
                    value={agentCategory}
                    onChange={(e) => setAgentCategory(e.target.value as AIAgentCategory)}
                  >
                    {(Object.keys(AGENT_CATEGORY_META) as AIAgentCategory[]).map((key) => (
                      <option key={key} value={key}>
                        {AGENT_CATEGORY_META[key].label}
                      </option>
                    ))}
                  </Select>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    {AGENT_CATEGORY_META[agentCategory].description}
                  </p>
                </div>

                <Select
                  id="agent-auto-mode"
                  label="Modo de resposta automática"
                  value={agentAutoReplyMode}
                  onChange={(e) => setAgentAutoReplyMode(e.target.value as AIAutoReplyMode)}
                >
                  <option value="all_assigned">Automático 24h (campanhas e conversas)</option>
                  <option value="only_business_hours">
                    Apenas no horário comercial (Brasília)
                  </option>
                  <option value="draft_only">Manual / Somente com clique no painel</option>
                </Select>
              </div>

              {agentAutoReplyMode === 'only_business_hours' && (
                <div className="grid grid-cols-2 gap-4 rounded-[9px] border border-[#EAECF0] bg-[#F9FAFB] p-4 dark:border-slate-800 dark:bg-[#0E131D]">
                  <Input
                    id="agent-bh-start"
                    label="Início atendimento (hora 0–23)"
                    type="number"
                    min={0}
                    max={23}
                    value={agentBusinessStart}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setAgentBusinessStart(
                        Number.isFinite(val) ? Math.max(0, Math.min(23, val)) : 0
                      );
                    }}
                  />
                  <Input
                    id="agent-bh-end"
                    label="Fim atendimento (hora 1–24)"
                    type="number"
                    min={1}
                    max={24}
                    value={agentBusinessEnd}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setAgentBusinessEnd(
                        Number.isFinite(val) ? Math.max(1, Math.min(24, val)) : 19
                      );
                    }}
                  />
                </div>
              )}

              <label className="flex h-10 w-full sm:w-fit cursor-pointer items-center gap-2.5 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3.5 text-xs font-medium text-[#101828] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={agentEnabled}
                  onChange={(e) => setAgentEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-[#EAECF0] accent-[#16A36A]"
                />
                <span>Agente liberado para atuar automaticamente em campanhas</span>
              </label>

              {agentFeedback && <Alert variant="success">{agentFeedback}</Alert>}

              <div className="flex justify-end border-t border-[#EAECF0] pt-4 dark:border-slate-800">
                <Button type="submit" variant="primary" disabled={savingAgent}>
                  <Save className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                  <span>{savingAgent ? 'Salvando...' : 'Salvar autonomia e permissões'}</span>
                </Button>
              </div>
            </form>
          </Card>

          <Card className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                Endpoints de Webhook por WhatsApp
              </h3>
              <p className="text-xs text-[#667085] dark:text-slate-400">
                Instâncias com Conexão Direta (QR Code) recebem respostas automaticamente no servidor. Para gateways externos (Evolution API v2, WPPConnect ou Z-API), aponte a URL abaixo:
              </p>
            </div>

            {instances.length === 0 ? (
              <p className="text-xs text-[#667085] dark:text-slate-400">
                Nenhum WhatsApp cadastrado ainda. Conecte uma instância em Conexões WhatsApp.
              </p>
            ) : (
              <div className="divide-y divide-[#EAECF0] overflow-hidden rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0E131D]">
                {instances.map((inst) => {
                  const hookUrl = `${webhookOrigin}/api/webhook/whatsapp/${inst.id}`;
                  const isCopied = copiedId === inst.id;
                  return (
                    <div
                      key={inst.id}
                      className="flex flex-wrap items-center justify-between gap-3 p-3.5"
                    >
                      <div className="w-full sm:w-auto sm:flex-1 min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-[#101828] dark:text-white">
                          {inst.name}{' '}
                          <span className="font-normal text-[#667085] dark:text-slate-400">
                            (
                            {inst.engine === 'baileys_native'
                              ? 'Automático no servidor'
                              : inst.engine}
                            )
                          </span>
                        </p>
                        <p className="truncate font-mono text-xs text-[#667085] dark:text-slate-300">
                          {hookUrl}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleCopyWebhook(inst.id, hookUrl)}
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-[#16A36A]" aria-hidden="true" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copiar Webhook</span>
                          </>
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}

            <Alert variant="info" title="Proteções ativas no processamento assíncrono">
              Deduplicação por ID de mensagem para evitar respostas repetidas · Lock por lead para não misturar sessões · Respeito automático a pedidos de descadastramento (LGPD) · Monitoramento compartilhado com a fila de envios e pausa imediata diante de restrições ou desconexão do provedor.
            </Alert>
          </Card>
        </div>
      )}

      {/* TAB 6: HISTÓRICO E DESEMPENHO */}
      {workspaceTab === 'history' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 overflow-hidden rounded-[10px] border border-[#EAECF0] bg-white divide-x divide-y lg:divide-y-0 divide-[#EAECF0] dark:border-slate-800 dark:bg-[#111622] dark:divide-slate-800">
            <div className="p-4 space-y-1">
              <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
                Agente avaliado
              </p>
              <p className="truncate text-base font-semibold text-[#101828] dark:text-white">
                {currentEditingAgent?.name || 'Todos os agentes'}
              </p>
              <p className="text-[11px] text-[#667085] dark:text-slate-400">
                {currentEditingAgent
                  ? AGENT_CATEGORY_META[currentEditingAgent.agentCategory || 'vendas_diretas']
                      ?.short
                  : `${agents.length} agente(s)`}
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
                Sessões isoladas
              </p>
              <p className="font-display text-2xl font-bold tabular-nums text-[#101828] dark:text-white">
                {selectedAgentSessions.length}
              </p>
              <p className="text-[11px] text-[#667085] dark:text-slate-400">
                {selectedAgentSessions.filter((s) => s.status === 'active').length} ativa(s) agora
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
                Vendas concluídas
              </p>
              <p className="font-display text-2xl font-bold tabular-nums text-[#16A36A] dark:text-emerald-400">
                {
                  selectedAgentSessions.filter(
                    (s) =>
                      s.saleCompleted ||
                      s.status === 'converted' ||
                      s.salesStage === 'venda_concluida'
                  ).length
                }
              </p>
              <p className="text-[11px] text-[#667085] dark:text-slate-400">
                Conversões confirmadas
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs font-medium text-[#667085] dark:text-slate-400">
                Falhas registradas
              </p>
              <p
                className={`font-display text-2xl font-bold tabular-nums ${
                  errorLogs.length > 0
                    ? 'text-[#DC2626] dark:text-red-400'
                    : 'text-[#101828] dark:text-white'
                }`}
              >
                {errorLogs.length}
              </p>
              <p className="text-[11px] text-[#667085] dark:text-slate-400">
                Ocorrências técnicas globais
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
              Conversas recentes deste agente ({selectedAgentSessions.length})
            </h3>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <Th>Lead / Empresa</Th>
                    <Th>Campanha</Th>
                    <Th>Etapa</Th>
                    <Th>Respostas IA</Th>
                    <Th>Status</Th>
                    <Th>Atualizado em</Th>
                    <Th className="text-right">Inspecionar</Th>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {selectedAgentSessions.length === 0 ? (
                    <TableRow>
                      <Td colSpan={7} className="py-8 text-center text-xs text-[#667085]">
                        Nenhuma conversa registrada ainda para este agente.
                      </Td>
                    </TableRow>
                  ) : (
                    selectedAgentSessions.slice(0, 30).map((sess) => {
                      const statusBadge = getSessionStatusBadge(sess);
                      return (
                        <TableRow key={sess.id}>
                          <Td>
                            <p className="font-semibold text-[#101828] dark:text-white">
                              {sess.companyName || sess.leadName}
                            </p>
                            <p className="font-mono text-xs text-[#667085] dark:text-slate-400">
                              {formatPhoneDisplay(sess.phone)}
                            </p>
                          </Td>
                          <Td className="text-xs text-[#667085] dark:text-slate-300">
                            {sess.campaignName || 'Atendimento direto'}
                          </Td>
                          <Td className="text-xs font-medium text-[#7C3AED] dark:text-violet-400">
                            {AI_SALES_STAGE_LABELS[sess.salesStage]}
                          </Td>
                          <Td className="font-mono tabular-nums text-[#101828] dark:text-white">
                            {sess.aiRepliesCount}
                          </Td>
                          <Td>
                            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
                          </Td>
                          <Td className="font-mono text-xs text-[#667085] dark:text-slate-400">
                            {formatDateTimeBR(sess.lastMessageAt)}
                          </Td>
                          <Td className="text-right">
                            <Button
                              variant="secondary"
                              size="xs"
                              onClick={() => {
                                setSelectedSessionId(sess.id);
                                setWorkspaceTab('overview');
                              }}
                            >
                              Ver conversa
                            </Button>
                          </Td>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                Registro de Erros dos Agentes IA
              </h3>
              <Badge variant={errorLogs.length > 0 ? 'red' : 'gray'}>
                {errorLogs.length} registro(s)
              </Badge>
            </div>

            {errorLogs.length === 0 ? (
              <Card className="p-5 text-xs text-[#667085] dark:text-slate-400">
                Nenhum erro registrado até o momento.
              </Card>
            ) : (
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <Th>Tipo</Th>
                      <Th>Telefone</Th>
                      <Th>Data / Hora</Th>
                      <Th>Detalhes</Th>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {errorLogs.map((errLog) => (
                      <TableRow key={errLog.id}>
                        <Td>
                          <Badge variant="red">{errLog.errorType}</Badge>
                        </Td>
                        <Td className="font-mono text-xs text-[#667085] dark:text-slate-400">
                          {formatPhoneDisplay(errLog.phone)}
                        </Td>
                        <Td className="font-mono text-xs text-[#667085] dark:text-slate-400">
                          {formatDateTimeBR(errLog.createdAt)}
                        </Td>
                        <Td className="text-xs text-[#101828] dark:text-slate-200">
                          {errLog.errorMessage}
                        </Td>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </div>
        </div>
      )}

      {/* Modal: Novo Agente IA */}
      <Modal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        title="Novo Agente de IA"
        subtitle="Escolha um modelo pronto ou configure o papel e catálogo inicial para começar."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="new-agent-modal-form"
              variant="primary"
              disabled={creatingNewAgent}
            >
              <Briefcase className="h-4 w-4" aria-hidden="true" />
              <span>{creatingNewAgent ? 'Criando agente...' : 'Criar e abrir treinamento'}</span>
            </Button>
          </>
        }
      >
        <form id="new-agent-modal-form" onSubmit={handleCreateModalSubmit} className="space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-medium text-[#344054] dark:text-slate-300">
              Preenchimento rápido por segmento:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {AGENT_TRAINING_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPresetToCreateModal(preset)}
                  className="rounded-[7px] border border-[#EAECF0] bg-[#F9FAFB] px-2.5 py-1 text-xs font-medium text-[#344054] hover:border-[#16A36A] hover:bg-[#ECFDF5] hover:text-[#15803D] cursor-pointer dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="modal-agent-name"
              label="Nome do agente"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex: Consultor Comercial"
            />
            <Input
              id="modal-agent-company"
              label="Empresa representada"
              required
              value={newCompany}
              onChange={(e) => setNewCompany(e.target.value)}
              placeholder="Ex: Minha Empresa"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              id="modal-agent-category"
              label="Função do agente"
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as AIAgentCategory)}
            >
              {(Object.keys(AGENT_CATEGORY_META) as AIAgentCategory[]).map((key) => (
                <option key={key} value={key}>
                  {AGENT_CATEGORY_META[key].label}
                </option>
              ))}
            </Select>
            <Select
              id="modal-agent-price-policy"
              label="Política de preços"
              value={newPricePolicy}
              onChange={(e) => setNewPricePolicy(e.target.value as AIPricePolicyMode)}
            >
              <option value="catalog_open">Catálogo aberto — informa valores treinados</option>
              <option value="approval_required">
                Sob aprovação — solicita liberação antes de passar preço
              </option>
            </Select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              id="modal-agent-niche"
              label="Nicho / Segmento"
              value={newNiche}
              onChange={(e) => setNewNiche(e.target.value)}
            />
            <Input
              id="modal-agent-specialty"
              label="Especialidade / Oferta"
              required
              value={newSpecialty}
              onChange={(e) => setNewSpecialty(e.target.value)}
            />
          </div>

          <Textarea
            id="modal-agent-pricing"
            label="Catálogo inicial de produtos/serviços e condições"
            rows={4}
            required
            value={newPricing}
            onChange={(e) => setNewPricing(e.target.value)}
            className="font-mono text-xs"
          />

          <Textarea
            id="modal-agent-guidelines"
            label="Instrução rápida de abordagem"
            rows={2}
            value={newGuidelines}
            onChange={(e) => setNewGuidelines(e.target.value)}
          />

          {createError && <Alert variant="error">{createError}</Alert>}
        </form>
      </Modal>

      <ScreenshotReplyModal
        open={screenshotModalOpen}
        onClose={() => setScreenshotModalOpen(false)}
        agents={agents}
        context={
          activeSession
            ? {
                phone: activeSession.phone,
                leadId: activeSession.leadId,
                leadName: activeSession.leadName,
                companyName: activeSession.companyName,
                preferredAgentId: activeSession.agentId || activationAgentId,
              }
            : { preferredAgentId: activationAgentId }
        }
      />
    </div>
  );
}
