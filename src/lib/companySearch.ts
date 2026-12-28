import { mapsPhoneBR } from './spintax.ts';
import type { categories } from './osmCategories.ts';

// CNAE principal. Em atividades compartilhadas, confira também o nome comercial.
const activities: Record<keyof typeof categories, number> = {
  'Barbearias': 9602501, 'Cabeleireiros e salões': 9602501,
  'Clínicas odontológicas': 8630504, 'Clínicas e consultórios': 8630503,
  'Restaurantes': 5611201, 'Lanchonetes': 5611203, 'Cafeterias': 5611203,
  'Bares': 5611204, 'Padarias': 4721102, 'Farmácias': 4771701,
  'Oficinas': 4520001, 'Lava-rápidos': 4520005, 'Academias': 9313100,
  'Estética': 9602502, 'Pet shops': 4789004, 'Veterinários': 7500100,
  'Advocacia': 6911701, 'Contabilidade': 6920601, 'Imobiliárias': 6821801,
  'Hotéis e pousadas': 5510801, 'Escolas': 8513900, 'Supermercados': 4711302,
  'Lojas de roupas': 4781400, 'Óticas': 4774100, 'Floriculturas': 4789002,
  'Lojas de móveis': 4754701, 'Materiais de construção': 4744099,
  'Informática': 4751201, 'Celulares': 4752100,
};

type Category = keyof typeof activities;
type Company = {
  cnpj?: string; situacao_cadastral?: number; codigo_municipio_ibge?: number; cnae_fiscal?: number;
  nome_fantasia?: string; razao_social?: string; ddd_telefone_1?: string; ddd_telefone_2?: string;
  descricao_tipo_de_logradouro?: string; logradouro?: string; numero?: string; bairro?: string;
};

export function filterCompanies(rows: Company[], code: string, category: Category) {
  const contacts = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (Number(row.situacao_cadastral) !== 2 || String(row.codigo_municipio_ibge) !== code ||
        Number(row.cnae_fiscal) !== activities[category] || !/^[0-9A-Z]{12}\d{2}$/.test(row.cnpj || '')) continue;
    const name = row.nome_fantasia?.trim() || row.razao_social?.trim();
    if (!name || (category === 'Barbearias' && !/barber|barbear|barbeir/i.test(name)) ||
        (category === 'Cafeterias' && !/caf[eé]|coffee/i.test(name))) continue;
    const phone = [row.ddd_telefone_1, row.ddd_telefone_2].map(n => mapsPhoneBR(String(n || '').trim()))
      .find(n => n && !/(\d)\1{7}$/.test(n));
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    const street = [row.descricao_tipo_de_logradouro,row.logradouro].filter(Boolean).join(' ');
    contacts.push({
      name: name.slice(0,140), phone, address: [street,row.numero,row.bairro].filter(Boolean).join(', ').slice(0,200),
      source: 'https://minhareceita.org/' + row.cnpj,
    });
  }
  return contacts.sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
}

type Results = ReturnType<typeof filterCompanies>;
const cache = new Map<string, { until: number; contacts: Results }>();
const pending = new Map<string, Promise<Results>>();

async function request(code: string, category: Category) {
  const params = new URLSearchParams({ municipio:code, cnae_fiscal:String(activities[category]), limit:'150' });
  const res = await fetch('https://minhareceita.org/?' + params, {
    signal:AbortSignal.timeout(15000),
    headers: { Accept:'application/json', 'User-Agent':'Outvance/1.0 (+https://andnilsonsasmis.vercel.app)' },
  });
  if (!res.ok) throw new Error('Cadastro indisponível');
  const body = await res.json() as { data?: Company[] };
  if (!Array.isArray(body.data)) throw new Error('Resposta incompleta');
  return filterCompanies(body.data, code, category);
}

export async function searchCompanies(code: string, category: Category) {
  if (!/^\d{7}$/.test(code) || !Object.hasOwn(activities,category)) throw new Error('Consulta inválida');
  const key = code + ':' + category;
  const stored = cache.get(key);
  if (stored && stored.until > Date.now()) return stored.contacts;
  const running = pending.get(key);
  if (running) return running;
  const task = request(code,category).then(contacts => {
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(key, {contacts, until:Date.now() + 900000});
    return contacts;
  }).finally(() => pending.delete(key));
  pending.set(key,task);
  return task;
}
