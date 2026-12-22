import type { WorkspaceTab } from '../types';

export type SaaSPlanId = 'pro' | 'escala';

export interface SaaSPlanConfig {
  id: SaaSPlanId;
  name: string;
  priceMonthlyBRL: number;
  tagline: string;
  maxInstances: number;
  maxLeads: number;
  dailyMessageLimit: number;
  maxAutomations: number;
  features: string[];
  excludedFeatures?: string[];
}

export const SAAS_PLANS: Record<SaaSPlanId, SaaSPlanConfig> = {
  pro: {
    id: 'pro',
    name: 'Pro',
    priceMonthlyBRL: 149,
    tagline: 'Liberação exclusiva do Disparador em massa no WhatsApp com proteção de chip.',
    maxInstances: 3,
    maxLeads: 5000,
    dailyMessageLimit: 0,
    maxAutomations: 0,
    features: [
      'Acesso exclusivo ao Disparador em massa no WhatsApp',
      'Até 3 conexões WhatsApp simultâneas via QR Code / API',
      'Até 5.000 leads no CRM com importação Google Maps e planilhas',
      'Fila persistente contínua sem limite diário artificial e rodízio automático de chips',
      'Modelos manuais, baralho anti-repetição, pausas em lote e simulação de digitação',
    ],
    excludedFeatures: [
      'Agentes IA & Funil Autônomo (exclusivo Plano Escala)',
      'Automações por resposta/silêncio (exclusivo Plano Escala)',
      'Conversas (Inbox) & Responder por Print (exclusivo Plano Escala)',
      'Teste & Simulador IA (exclusivo Plano Escala)',
    ],
  },
  escala: {
    id: 'escala',
    name: 'Escala',
    priceMonthlyBRL: 349,
    tagline: 'Disparador completo + Agentes IA, Automações, Inbox e Funil Autônomo.',
    maxInstances: 10,
    maxLeads: 25000,
    dailyMessageLimit: 0,
    maxAutomations: 100,
    features: [
      'Tudo do Disparador + Agentes IA, Automações, Inbox e Funil Autônomo',
      'Até 10 conexões WhatsApp (Baileys, Evolution API, WPPConnect, Z-API)',
      'Até 25.000 leads na base multi-tenant',
      'Disparos contínuos na fila sem teto diário fixo com balanceamento automático',
      'Até 100 fluxos de automação, Responder por Print e Treinamento de Agentes',
    ],
  },
};

export function getPlanConfig(plan: string | undefined | null): SaaSPlanConfig {
  if (plan === 'escala') return SAAS_PLANS.escala;
  return SAAS_PLANS.pro;
}

export function isEscalaPlan(plan: string | undefined | null): boolean {
  return plan === 'escala';
}

const PRO_ALLOWED_TABS: ReadonlySet<WorkspaceTab> = new Set([
  'overview',
  'connections',
  'leads',
  'templates',
  'campaigns',
  'reports',
  'billing',
  'settings',
  'admin',
  'legal_process',
  'site_studio',
]);

export function isTabAllowedForPlan(
  tab: WorkspaceTab,
  plan: string | undefined | null
): boolean {
  if (isEscalaPlan(plan)) return true;
  return PRO_ALLOWED_TABS.has(tab);
}

export const ESCALA_REQUIRED_MESSAGE =
  'Você precisa ter o Plano Escala para acessar este recurso. No Plano Pro apenas o Disparador está liberado.';

export const ESCALA_ONLY_TAB_INFO: Record<
  'inbox' | 'ai_agents' | 'automations' | 'simulator',
  { title: string; description: string }
> = {
  inbox: {
    title: 'Você precisa ter o Plano Escala para acessar o Inbox (Conversas)',
    description:
      'No Plano Pro apenas o Disparador está liberado (Conexões, Base de Leads, Modelos manuais e Campanhas). Você precisa ter o Plano Escala para atender no Inbox ao vivo e acionar agentes.',
  },
  ai_agents: {
    title: 'Você precisa ter o Plano Escala para acessar o Agente de IA',
    description:
      'No Plano Pro apenas o Disparador está liberado. Você precisa ter o Plano Escala para criar, treinar e ativar Agentes de IA, funil autônomo e Responder por Print.',
  },
  automations: {
    title: 'Você precisa ter o Plano Escala para acessar as Automações',
    description:
      'No Plano Pro apenas o Disparador está liberado. Você precisa ter o Plano Escala para ativar fluxos automáticos por palavra-chave e follow-up de silêncio.',
  },
  simulator: {
    title: 'Você precisa ter o Plano Escala para acessar o Teste & Agente IA',
    description:
      'No Plano Pro apenas o Disparador está liberado. Você precisa ter o Plano Escala para usar o simulador e treinador de objeções com IA.',
  },
};
