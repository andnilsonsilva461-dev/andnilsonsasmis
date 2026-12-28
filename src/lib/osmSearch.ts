import { mapsPhoneBR } from './spintax.ts';
import { categories } from './osmCategories.ts';

interface Element {
  id: number;
  type: string;
  tags?: Record<string,string>;
}

export function contactsFromOsm(elements: Element[], category: string) {
  const seen = new Set<string>();
  const contacts = [];
  for (const e of elements) {
    const t = e.tags;
    if (!t?.name?.trim() || !Number.isSafeInteger(e.id) || !['node','way','relation'].includes(e.type)) continue;
    if (t.disused === 'yes' || t.abandoned === 'yes' || t.access === 'private') continue;
    if (category === 'Barbearias' && !/barber|barbear|barbeir/i.test(t.name) &&
        t['hairdresser:barber'] !== 'yes' && !(t.male === 'yes' && t.female === 'no')) continue;
    const phone = ['contact:mobile','mobile','contact:whatsapp','whatsapp','contact:phone','phone']
      .flatMap(k => (t[k] || '').split(/[;,]/)).map(n => mapsPhoneBR(n.trim())).find(Boolean);
    if (!phone || seen.has(phone)) continue;
    seen.add(phone);
    const address = [t['addr:street'], t['addr:housenumber'], t['addr:suburb']].filter(Boolean).join(', ');
    contacts.push({
      name: t.name.trim().slice(0,140), phone, address: address.slice(0,200),
      source: 'https://www.openstreetmap.org/' + e.type + '/' + e.id,
    });
  }
  return contacts.sort((a,b) => a.name.localeCompare(b.name,'pt-BR'));
}

const cache = new Map<string,{ expires: number; data: ReturnType<typeof contactsFromOsm> }>();
const active = new Map<string,Promise<ReturnType<typeof contactsFromOsm>>>();

async function query(code: string, category: keyof typeof categories) {
  const [key,value] = categories[category];
  const filter = value.includes('|') ? '["'+key+'"~"^('+value+')$"]' : '["'+key+'"="'+value+'"]';
  const data = '[out:json][timeout:14][maxsize:67108864];area["IBGE:GEOCODIGO"="'+code+'"]->.a;' +
    'nwr(area.a)' + filter + ';out tags 3000;';
  for (const endpoint of ['https://maps.mail.ru/osm/tools/overpass/api/interpreter','https://overpass.private.coffee/api/interpreter']) {
    try {
      const r = await fetch(endpoint, {
        method: 'POST', body: new URLSearchParams({data}), signal: AbortSignal.timeout(18000),
        headers: { 'User-Agent': 'Outvance/1.0 (+https://andnilsonsasmis.vercel.app)' },
      });
      if (!r.ok) continue;
      const json = await r.json() as { remark?: string; elements?: Element[] };
      if (json.remark || !Array.isArray(json.elements)) continue;
      return contactsFromOsm(json.elements,category);
    } catch { /* Try the other public Overpass service. */ }
  }
  throw new Error('OpenStreetMap indisponível');
}

export async function searchOsm(code: string, category: keyof typeof categories) {
  if (!/^\d{7}$/.test(code) || !Object.hasOwn(categories,category)) throw new Error('Consulta inválida');
  const id = code + ':' + category;
  const cached = cache.get(id);
  if (cached && cached.expires > Date.now()) return cached.data;
  const running = active.get(id);
  if (running) return running;
  const pending = query(code,category).then(data => {
    if (cache.size >= 50) cache.delete(cache.keys().next().value!);
    cache.set(id, { data, expires: Date.now() + 900000 });
    return data;
  }).finally(() => active.delete(id));
  active.set(id,pending);
  return pending;
}
