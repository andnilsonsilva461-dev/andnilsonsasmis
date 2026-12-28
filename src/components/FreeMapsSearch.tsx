import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';
import { parseMapsContacts } from '../lib/mapsContacts';
import type { ParsedCsvLead } from '../lib/csvLeadParser';
import type { Lead } from '../types';
import { Button, Card, Input, Textarea } from './ui';

interface Props {
  leads: Lead[];
  onImport: (items: ParsedCsvLead[], niche?: string) => Promise<number>;
}

export function FreeMapsSearch({ leads, onImport }: Props) {
  const [niche, setNiche] = useState('');
  const [city, setCity] = useState('');
  const [draft, setDraft] = useState('');
  const [skip, setSkip] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [savedKey, setSavedKey] = useState(false);
  const [notice, setNotice] = useState('');
  const ready = Boolean(niche.trim() && city.trim());
  const contacts = useMemo(() => parseMapsContacts(draft), [draft]);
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
        notes: 'Contato inserido manualmente' + (city.trim() ? ' · Região pesquisada: ' + city.trim() : ''),
      })), niche.trim());
      setNotice(count + ' de ' + selected.length + ' contatos salvos na Base de leads.');
      if (count === selected.length && selected.length === rows.length) {
        setDraft('');
        setSkip([]);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível salvar os contatos.');
    } finally { setBusy(false); }
  }

  return <Card className="space-y-4">
    <div className="flex flex-wrap items-center gap-2">
      <MapPin className="size-4 text-emerald-600" />
      <h2 className="text-sm font-semibold dark:text-white">Prospecção no Google Maps</h2>
      <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">Sem chave e sem cobrança de API</span>
    </div>
    <div className="flex flex-wrap gap-2">
      {['Barbearias','Clínicas odontológicas','Restaurantes','Farmácias','Oficinas'].map(n =>
        <Button key={n} size="xs" variant={niche === n ? 'subtle' : 'secondary'} disabled={busy}
          onClick={() => setNiche(n)}>{n}</Button>)}
    </div>
    <form action="https://www.google.com/maps/search/" method="get" target="_blank" rel="noopener noreferrer"
      className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto]">
      <input type="hidden" name="api" value="1" />
      <input type="hidden" name="query" value={[niche.trim(),city.trim(),'Brasil'].join(', ')} />
      <Input id="maps-niche" label="Nicho" required maxLength={80} value={niche} disabled={busy}
        placeholder="Ex. Barbearias" onChange={e => setNiche(e.target.value)} />
      <Input id="maps-city" label="Cidade ou bairro" required maxLength={120} value={city} disabled={busy}
        placeholder="Ex. Centro, Recife – PE" onChange={e => setCity(e.target.value)} />
      <Button type="submit" variant="primary" disabled={!ready || busy}>Abrir Google Maps <ExternalLink className="size-4" /></Button>
    </form>
    <div className="space-y-2 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:text-slate-300">
      <h3 className="text-sm font-semibold dark:text-white">Adicionar contatos encontrados</h3>
      <p>O Maps abre em outra aba. Copie o nome e o telefone com DDD de cada ficha e cole abaixo. Você também pode incluir o link da ficha.</p>
      <Textarea aria-label="Contatos encontrados" rows={4} disabled={busy} value={draft}
        placeholder="Nome da empresa | telefone com DDD | link opcional"
        onChange={e => { setDraft(e.target.value); setSkip([]); setNotice(''); }} />
      <p>Use uma empresa por linha. Se copiar várias linhas da mesma ficha, deixe uma linha em branco entre empresas. Confira os números antes de importar.</p>
    </div>
    {!!rows.length && <>
      <div className="max-h-64 divide-y overflow-auto text-xs dark:text-white">
        {rows.map((c,i) => <label key={i} className="flex items-center gap-2 py-3">
          <input type="checkbox" checked={!c.issue && !skip.includes(i)} disabled={busy || !!c.issue}
            onChange={e => setSkip(e.target.checked ? skip.filter(j => j !== i) : [...skip,i])} />
          <span className="min-w-0 flex-1 break-words">{c.name || 'Sem nome'} {c.phone && ' · ' + formatPhoneDisplay(c.phone)}
            {c.issue && <span className="block text-amber-700 dark:text-amber-300">{c.issue}</span>}</span>
          {c.mapsUrl && <a href={c.mapsUrl} target="_blank" rel="noopener noreferrer" className="underline">Ver ficha</a>}
        </label>)}
      </div>
      <Button variant="primary" disabled={busy || !selected.length || !niche.trim()} onClick={save}>
        {busy ? 'Salvando…' : 'Salvar na Base de leads (' + selected.length + ')'}
      </Button>
      {!niche.trim() && <p className="text-xs">Informe o nicho para salvar.</p>}
    </>}
    {notice && <p role="status" className="text-sm dark:text-white">{notice}</p>}
    {savedKey && <p className="text-xs dark:text-slate-300">A chave anterior não é usada nesta busca. <button type="button" className="underline" onClick={removeKey}>Remover chave salva</button></p>}
  </Card>;
}
