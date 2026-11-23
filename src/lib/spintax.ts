import type { DrawStrategy } from '../types.ts';

export function getGreetingByHour(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

export interface RenderLeadVariables {
  name?: string;
  company?: string;
  role?: string;
  city?: string;
  mapsUrl?: string;
  service?: string;
  sellerName?: string;
}

export function extractTemplateVariables(template: string): string[] {
  const matches = template.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g);
  const found = new Set<string>();
  for (const m of matches) {
    if (m[1]) found.add(m[1].toLowerCase());
  }
  return Array.from(found);
}

/**
 * Resolves spintax blocks like {Olá|Oi|Tudo bem} randomly per dispatch
 * and interpolates {{saudacao}}, {{nome}}, {{nome_contato}}, {{empresa}}, {{nome_empresa}},
 * {{cargo}}, {{segmento}}, {{cidade}}, {{servico}}, {{nome_vendedor}}.
 * Strictly never invents fake values when a lead field is empty — cleans up orphaned punctuation cleanly.
 */
export function renderProspectingMessage(
  template: string,
  lead: RenderLeadVariables
): string {
  const rawName = (lead.name || '').trim();
  const rawCompany = (lead.company || '').trim();
  const contactName = rawName || rawCompany;
  const companyName = rawCompany || rawName;
  const segment = (lead.role || '').trim();
  const city = (lead.city || '').trim();
  const service = (lead.service || '').trim();
  const sellerName = (lead.sellerName || '').trim();
  const saudacao = getGreetingByHour();

  // Replace variables using placeholders first so we can cleanly strip orphaned prepositions when a variable is empty
  const emptyVars = {
    segmento: !segment,
    cidade: !city,
    servico: !service,
    nome_vendedor: !sellerName,
    nome_contato: !contactName,
    nome_empresa: !companyName,
  };

  let prepared = template;
  if (emptyVars.segmento) {
    prepared = prepared.replace(/\b(no segmento(?: de)?|do segmento(?: de)?|em|de|da|do|no|na|para)\s+\{\{\s*(segmento|cargo)\s*\}\}/gi, '');
  }
  if (emptyVars.cidade) {
    prepared = prepared.replace(/\b(na cidade(?: de)?|em|de|da|do|no|na|para)\s+\{\{\s*cidade\s*\}\}/gi, '');
  }
  if (emptyVars.servico) {
    prepared = prepared.replace(/\b(com|em|de|para)\s+\{\{\s*servico\s*\}\}/gi, '');
  }
  if (emptyVars.nome_vendedor) {
    prepared = prepared.replace(/(?:,\s*|\b(?:aqui é|sou|com)\s+)\{\{\s*nome_vendedor\s*\}\}/gi, '');
  }

  const withVariables = prepared
    .replace(/\{\{\s*saudacao\s*\}\}/gi, saudacao)
    .replace(/\{\{\s*primeiro_nome\s*\}\}/gi, contactName)
    .replace(/\{\{\s*nome_contato\s*\}\}/gi, contactName)
    .replace(/\{\{\s*nome\s*\}\}/gi, contactName)
    .replace(/\{\{\s*nome_empresa\s*\}\}/gi, companyName)
    .replace(/\{\{\s*empresa\s*\}\}/gi, companyName)
    .replace(/\{\{\s*segmento\s*\}\}/gi, segment)
    .replace(/\{\{\s*cargo\s*\}\}/gi, segment)
    .replace(/\{\{\s*cidade\s*\}\}/gi, city)
    .replace(/\{\{\s*servico\s*\}\}/gi, service)
    .replace(/\{\{\s*nome_vendedor\s*\}\}/gi, sellerName);

  const resolvedSpintax = withVariables.replace(
    /\{([^{}]+\|[^{}]*)\}/g,
    (_match, group: string) => {
      const options = group.split('|').map((s) => s.trim()).filter(Boolean);
      if (options.length === 0) return '';
      return options[Math.floor(Math.random() * options.length)];
    }
  );

  // Gracefully clean orphaned punctuation or double prepositions when optional lead variables were empty
  return resolvedSpintax
    .replace(/\b(em|de|da|do|no|na|com|para)\s+([,.!?]|$)/gi, '$2')
    .replace(/,\s*([,.!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/^[,\s]+/, '')
    .trim();
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function resolveEffectivePool(messagePool: string[] | undefined, fallbackTemplate: string): string[] {
  const cleaned = (messagePool || [])
    .map((m) => m.trim())
    .filter(Boolean)
    .slice(0, 10);
  if (cleaned.length > 0) return cleaned;
  const single = fallbackTemplate.trim();
  return single ? [single] : [''];
}

export function createPoolDrawer(
  pool: string[],
  strategy: DrawStrategy = 'shuffle_no_repeat'
): () => { index: number; template: string } {
  const safePool = pool.map((m) => m.trim()).filter(Boolean);
  const items = safePool.length > 0 ? safePool : [''];

  let deck: number[] = [];
  let lastPickedIndex = -1;
  let roundIndex = 0;

  function refillDeck() {
    const indices = items.map((_, i) => i);
    deck = shuffleArray(indices);
    if (items.length > 1 && deck[0] === lastPickedIndex) {
      const swapIdx = 1 + Math.floor(Math.random() * (deck.length - 1));
      [deck[0], deck[swapIdx]] = [deck[swapIdx], deck[0]];
    }
  }

  return () => {
    if (items.length === 1) {
      lastPickedIndex = 0;
      return { index: 0, template: items[0] };
    }

    if (strategy === 'round_robin') {
      const idx = roundIndex % items.length;
      roundIndex += 1;
      lastPickedIndex = idx;
      return { index: idx, template: items[idx] };
    }

    if (strategy === 'random') {
      let idx = Math.floor(Math.random() * items.length);
      if (idx === lastPickedIndex) {
        idx = (idx + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length;
      }
      lastPickedIndex = idx;
      return { index: idx, template: items[idx] };
    }

    // shuffle_no_repeat (Fisher-Yates deck without immediate repeat across deck boundaries)
    if (deck.length === 0) {
      refillDeck();
    }
    const idx = deck.shift() ?? 0;
    lastPickedIndex = idx;
    return { index: idx, template: items[idx] };
  };
}

export function pickMessageFromPool(
  pool: string[],
  strategy: DrawStrategy = 'shuffle_no_repeat',
  lastIndex = -1,
  sequenceCounter = 0
): { index: number; template: string } {
  const safePool = pool.map((m) => m.trim()).filter(Boolean);
  const items = safePool.length > 0 ? safePool : [''];
  if (items.length === 1) return { index: 0, template: items[0] };

  if (strategy === 'round_robin') {
    const idx = sequenceCounter % items.length;
    return { index: idx, template: items[idx] };
  }

  let idx = Math.floor(Math.random() * items.length);
  if (idx === lastIndex) {
    idx = (idx + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length;
  }
  return { index: idx, template: items[idx] };
}

export function normalizePhoneBR(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
}

export function formatPhoneDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12 && digits.startsWith('55')) {
    return `+55 (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length >= 10) {
    return `+${digits}`;
  }
  return raw;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}
