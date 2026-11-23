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
}

export const SAAS_PLANS: Record<SaaSPlanId, SaaSPlanConfig> = {
  pro: {
    id: 'pro',
    name: 'Pro',
    priceMonthlyBRL: 149,
    tagline: 'Para operações comerciais ativas com múltiplos chips e automações.',
    maxInstances: 3,
    maxLeads: 5000,
    dailyMessageLimit: 1000,
    maxAutomations: 15,
    features: [
      'Até 3 conexões WhatsApp simultâneas via API não oficial',
      'Até 5.000 leads no CRM com importação Google Maps',
      '1.000 mensagens reais/dia com rodízio automático de chips',
      'Até 15 regras de automatização por resposta ou silêncio',
      'Pausas em lote, baralho anti-repetição e simulação de digitação',
    ],
  },
  escala: {
    id: 'escala',
    name: 'Escala',
    priceMonthlyBRL: 349,
    tagline: 'Infraestrutura de alta capacidade para times comerciais e agências.',
    maxInstances: 10,
    maxLeads: 25000,
    dailyMessageLimit: 5000,
    maxAutomations: 100,
    features: [
      'Até 10 conexões WhatsApp (Baileys, Evolution API, WPPConnect, Z-API)',
      'Até 25.000 leads na base multi-tenant',
      '5.000 mensagens reais/dia com balanceamento automático',
      'Até 100 fluxos completos de automatização',
      'Importação em lote de alta escala via Instant Data Scraper',
    ],
  },
};

export function getPlanConfig(plan: string | undefined | null): SaaSPlanConfig {
  if (plan === 'escala') return SAAS_PLANS.escala;
  return SAAS_PLANS.pro;
}
