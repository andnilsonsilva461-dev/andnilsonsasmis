import { categories } from '../lib/osmCategories';
// IBGE, localidades/municipios?view=nivelado (código, nome e UF).
import municipalities from '../lib/municipios.json';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';
import { parseMapsContacts } from '../lib/mapsContacts';
import type { ParsedCsvLead } from '../lib/csvLeadParser';
import type { Lead } from '../types';
import { Button, Card, Input, Textarea } from './ui';

const simple = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const cities = municipalities.map(([id,name,state]) => ({
  code:String(id), label:name + ' - ' + state, match:simple(name + ' ' + state), name:simple(String(name)),
}));
const google = (q: string) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
type Contact = {name:string; phone:string; source:string; address:string};

interface Props {
  leads: Lead[];
  onImport: (items: ParsedCsvLead[], niche?: string) => Promise<number>;
}

export function FreeMapsSearch({ leads, onImport }: Props) {
  const [niche, setNiche] = useState('Barbearias');
  const [city, setCity] = useState('');
  const [draft, setDraft] = useState('');
  const [skip, setSkip] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [savedKey, setSavedKey] = useState(false);
  const [notice, setNotice] = useState('');
  const [found, setFound] = useState<Contact[] | null>(null);
  const currentSearch = useRef<AbortController | null>(null);
  useEffect(() => () => currentSearch.current?.abort(), []);
  const [progress, setProgress] = useState('');
  const term = simple(city);
  const options = term ? cities.filter(c => c.match.startsWith(term)) : [];
  const exact = options.filter(c => c.match === term || c.name === term);
  const place = exact.length === 1 ? exact[0] : undefined;
  function reset() {
    setProgress('');
    setFound(null);
    setSkip([]);
    setNotice('');
  }
  async function search() {
    if (busy || !place) return;
    setBusy(true);
    reset();
    setDraft('');
    setCity(place.label);
    const controller = new AbortController();
    currentSearch.current = controller;
    const combined = new Map<string,Contact>();
    const statuses = ['CNPJ: buscando…', 'OpenStreetMap: buscando…'];
    setProgress(statuses.join(' · '));
    let failures = 0;
    await Promise.all(['companies','openstreetmap'].map(async (endpoint,i) => {
      const label = i === 0 ? 'CNPJ' : 'OpenStreetMap';
      try {
        const result = await apiFetch<{contacts:Contact[]}>('/api/saas/leads/' + endpoint, {
          method:'POST', signal:controller.signal, body:JSON.stringify({code:place.code,category:niche}),
        });
        if (!Array.isArray(result.contacts)) throw new Error();
        for (const contact of result.contacts) {
          if (!combined.has(contact.phone)) combined.set(contact.phone, contact);
        }
        statuses[i] = label + ': ' + result.contacts.length;
        setFound([...combined.values()]);
      } catch {
        failures++;
        statuses[i] = label + (controller.signal.aborted ? ': interrompida' : ': indisponível');
      }
      setProgress(statuses.join(' · '));
    }));
    currentSearch.current = null;
    if (!combined.size) {
      setNotice(failures
        ? 'Busca incompleta. Tente novamente em instantes ou confira a região no Google Maps.'
        : 'As duas fontes responderam, mas não encontramos números com DDD neste recorte. Tente outro nicho ou município.');
    }
    setBusy(false);
  }
  const contacts = useMemo(() => found ? found.map(c => ({
    ...c, issue:'', mapsUrl:google([c.name,c.address,city,'Brasil'].filter(Boolean).join(', ')),
  })) : parseMapsContacts(draft).map(c => ({...c,source:'',address:''})), [draft,found,city]);
  const seen = new Set(leads.map(l => normalizePhoneBR(l.phone)));
  const rows = contacts.map(c => {
    const issue = c.issue || (seen.has(c.phone) ? 'Telefone já cadastrado ou repetido.' : '');
    if (!issue) seen.add(c.phone);
    return { ...c, issue };
  });
  const selected = rows.filter((c,i) => !c.issue && !skip.includes(i));

  useEffect(() => {
    apiFetch<{ personal: boolean }>('/api/saas/maps-key').then(r => setSavedKey(r.personal)).catch(() => {});
  }, []);

  async function removeKey() {
    if (!window.confirm('Remover sua chave salva da plataforma?')) return;
    try {
      await apiFetch('/api/saas/maps-key', { method: 'DELETE' });
      setSavedKey(false);
      setNotice('Chave removida.');
    } catch { setNotice('Não foi possível remover a chave.'); }
  }

  async function save() {
    if (!selected.length || busy || !niche.trim()) return;
    setBusy(true);
    try {
      const count = await onImport(selected.map(c => ({
        name: c.name, company: c.name, phone: c.phone, role: '', mapsUrl: c.mapsUrl,
        notes: c.source ? [c.source.startsWith('https://minhareceita.org/') ? 'Cadastro CNPJ via Minha Receita' : '© colaboradores do OpenStreetMap', c.source, c.address, city].filter(Boolean).join(' · ') : 'Contato inserido manualmente' + (city.trim() ? ' · Região pesquisada: ' + city.trim() : ''),
      })), niche.trim());
      setNotice(count + ' de ' + selected.length + ' contatos salvos na Base de leads.');
      if (count === selected.length && selected.length === rows.length) {
        setDraft('');
        setFound(null);
        setProgress('');
        setSkip([]);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível salvar os contatos.');
    } finally { setBusy(false); }
  }

  return <Card className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <MapPin className="size-4 text-emerald-600" />
      <h2 className="text-sm font-semibold dark:text-white">Buscar empresas com telefone</h2>
      <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">Sem chave e sem cobrança de API</span>
    </div>
    <form onSubmit={e => { e.preventDefault(); void search(); }} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs font-medium dark:text-white">Nicho
          <select value={niche} disabled={busy} onChange={e => { reset(); setNiche(e.target.value); }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm dark:border-slate-700 dark:bg-slate-900">
            {Object.keys(categories).map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        <div>
          <Input id="osm-city" label="Município e UF" maxLength={90} value={city} disabled={busy}
            list="osm-cities" autoComplete="off" placeholder="Ex. São Paulo - SP"
            onChange={e => { reset(); setCity(e.target.value); }} />
          <datalist id="osm-cities">
            {options.slice(0,50).map(c => <option key={c.code} value={c.label} />)}
          </datalist>
          {term && !place && <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">Selecione o município com a UF.</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" disabled={!place || busy}>
          {busy ? 'Aguarde…' : 'Buscar automaticamente'}
        </Button>
        <a href={google([niche,city,'Brasil'].filter(Boolean).join(', '))} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
          Abrir Google Maps <ExternalLink className="size-4" />
        </a>
      </div>
    </form>
    <p className="text-xs text-slate-500 dark:text-slate-400">
      Até 150 cadastros de CNPJ via <a className="underline" href="https://minhareceita.org/" target="_blank" rel="noopener noreferrer">Minha Receita</a> e 3.000 registros de <a className="underline" href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">© colaboradores do OpenStreetMap</a>.
      {' '}Confira os dados no Google Maps. Telefone publicado não confirma WhatsApp ativo.
    </p>
    {progress && <div className="flex flex-wrap items-center gap-2 text-xs font-medium dark:text-white">
      <span role="status">{progress}</span>
      {busy && !!found?.length && progress.includes('buscando') && <Button size="xs"
        onClick={() => currentSearch.current?.abort()}>Usar resultados disponíveis</Button>}
    </div>}
    {found && found.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm dark:text-white">
      <strong>{found.length} contatos · {selected.length} selecionados</strong>
      <Button size="xs" disabled={busy} onClick={() => setSkip(selected.length ? rows.map((_,i) => i) : [])}>
        {selected.length ? 'Desmarcar todos' : 'Selecionar disponíveis'}
      </Button>
    </div>}
    {!found && <details className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
      <summary className="cursor-pointer">Inclusão manual opcional</summary>
      <Textarea aria-label="Contatos encontrados" rows={4} disabled={busy} value={draft}
        placeholder="Nome da empresa | telefone com DDD | link opcional"
        onChange={e => { setDraft(e.target.value); setSkip([]); setNotice(''); }} />
      <p>Use uma empresa por linha. Se copiar várias linhas da mesma ficha, deixe uma linha em branco entre empresas. Confira os números antes de importar.</p>
    </details>}
    {!!rows.length && <>
      <div className="max-h-96 divide-y overflow-auto text-xs dark:text-white">
        {rows.map((c,i) => <label key={i} className="flex items-center gap-2 py-3">
          <input type="checkbox" checked={!c.issue && !skip.includes(i)} disabled={busy || !!c.issue}
            onChange={e => setSkip(e.target.checked ? skip.filter(j => j !== i) : [...skip,i])} />
          <span className="min-w-0 flex-1 break-words">{c.name || 'Sem nome'} {c.phone && ' · ' + formatPhoneDisplay(c.phone)}
            {c.address && <span className="block text-slate-500">{c.address}</span>}
            {c.issue && <span className="block text-amber-700 dark:text-amber-300">{c.issue}</span>}</span>
          <span className="flex shrink-0 flex-col gap-1">
            {c.source && <a href={c.source} target="_blank" rel="noopener noreferrer" className="underline">{c.source.startsWith('https://minhareceita.org/') ? 'CNPJ ' + c.source.split('/').pop() : 'Ficha OSM'}</a>}
            {c.mapsUrl && <a href={c.mapsUrl} target="_blank" rel="noopener noreferrer" className="underline">Google Maps</a>}
          </span>
        </label>)}
      </div>
      <Button variant="primary" disabled={busy || !selected.length || !niche.trim()} onClick={save}>
        {busy ? 'Aguarde…' : 'Salvar na Base de leads (' + selected.length + ')'}
      </Button>
      {!niche.trim() && <p className="text-xs">Informe o nicho para salvar.</p>}
    </>}
    {notice && <p role="status" className="text-sm dark:text-white">{notice}</p>}
    {savedKey && <p className="text-xs dark:text-slate-300">A chave anterior não é usada nesta busca. <button type="button" className="underline" onClick={removeKey}>Remover chave salva</button></p>}
  </Card>;
}
