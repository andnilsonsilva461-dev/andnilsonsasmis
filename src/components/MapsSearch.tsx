import { FreeMapsSearch } from './FreeMapsSearch';
import { MapsKeySettings } from './MapsKeySettings';
import { useState } from 'react';
import { ExternalLink, MapPin, Search } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';
import type { ParsedCsvLead } from '../lib/csvLeadParser';
import type { Lead } from '../types';
import { Button, Card, CardBody, Input } from './ui';

interface Place {
  name: string;
  sourceUrl: string;
  phone: string;
  address: string;
  currentWebsite: string;
  notes: string;
  rating?: number;
  userRatingCount?: number;
}

interface Props {
  leads: Lead[];
  onImport: (items: ParsedCsvLead[], niche?: string) => Promise<number>;
}

export function MapsSearch(props: Props) {
  return <FreeMapsSearch {...props} />;
}

function PlacesApiSearch({ leads, onImport }: Props) {
  const [niche, setNiche] = useState('');
  const [city, setCity] = useState('');
  const [places, setPlaces] = useState<Place[]>([]);
  const [next, setNext] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [noSite, setNoSite] = useState(false);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const ready = !!(niche.trim() && city.trim());
  const query = [niche.trim(), city.trim(), 'Brasil'].filter(Boolean).join(', ');
  const known = new Set(leads.map(l => normalizePhoneBR(l.phone)));
  const visible = places.filter(p => !noSite || !p.currentWebsite);
  const seen = new Set<string>();
  const rows = visible.map(p => {
    const reason = !p.phone ? 'Sem telefone válido' : known.has(p.phone) ? 'Já cadastrado'
      : seen.has(p.phone) ? 'Telefone repetido' : '';
    seen.add(p.phone);
    return { p, reason };
  });
  const available = rows.filter(r => !r.reason).map(r => r.p);
  const chosen = available.filter(p => picked.includes(p.sourceUrl));

  function clearSearch() {
    setPlaces([]);
    setPicked([]);
    setNext('');
    setMessage('');
  }

  async function search(pageToken?: string) {
    if (busy || !ready) return;
    if (!pageToken) clearSearch();
    setBusy('search');
    setMessage('');
    try {
      const data = await apiFetch<{ candidates: Place[]; nextPageToken?: string }>(
        '/api/saas/leads/maps', {
          method: 'POST',
          body: JSON.stringify({ niche: niche.trim(), city: city.trim(), pageToken }),
        }
      );
      const combined = new Map((pageToken ? places : []).map(p => [p.sourceUrl, p]));
      for (const p of data.candidates) combined.set(p.sourceUrl, p);
      setPlaces([...combined.values()]);
      setNext(data.nextPageToken || '');
      if (!combined.size) setMessage('Nenhum contato com telefone brasileiro publicado nesta página.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Falha ao pesquisar no Google Maps.');
    } finally {
      setBusy('');
    }
  }

  async function save() {
    if (!chosen.length || busy) return;
    setBusy('save');
    setMessage('');
    try {
      const count = await onImport(chosen.map(p => ({
        name: p.name, company: p.name, phone: p.phone, mapsUrl: p.sourceUrl,
        role: '', notes: [p.address, p.currentWebsite, p.notes].filter(Boolean).join(' · '),
      })), niche.trim());
      setPicked([]);
      setMessage(count + ' de ' + chosen.length + ' contatos adicionados ao nicho ' + niche.trim() + '.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Falha ao salvar os contatos.');
    } finally {
      setBusy('');
    }
  }

  return (
    <Card>
      <CardBody>
        <h2 className="flex items-center gap-2 text-sm font-semibold dark:text-white">
          <MapPin className="size-4 text-emerald-600" /> Prospectar no Google Maps
        </h2>
        <MapsKeySettings onChange={() => setMessage('')} />
        <form className="mt-3 grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto_auto]"
          onSubmit={e => { e.preventDefault(); void search(); }}>
          <Input id="maps-niche" label="Nicho" placeholder="Ex. clínicas odontológicas" maxLength={120}
            value={niche} disabled={!!busy} onChange={e => { clearSearch(); setNiche(e.target.value); }} />
          <Input id="maps-city" label="Cidade ou bairro" placeholder="Ex. Centro, Recife – PE" maxLength={120}
            value={city} disabled={!!busy} onChange={e => { clearSearch(); setCity(e.target.value); }} />
          <Button type="submit" variant="primary" disabled={!ready || !!busy}>
            <Search className="size-4" />{busy === 'search' ? 'Buscando…' : 'Buscar empresas'}
          </Button>
          <a className="flex h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 text-sm dark:text-white"
            href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query)}
            target="_blank" rel="noopener noreferrer">Abrir no Maps <ExternalLink className="size-4" /></a>
        </form>
        {message && <p role="status" className="mt-3 text-sm dark:text-white">{message}</p>}
        {!!places.length && <>
          <div className="my-4 flex flex-wrap items-center gap-4 text-xs dark:text-white">
            <strong>Google Maps · {visible.length} empresas</strong>
            <label><input type="checkbox" checked={noSite} disabled={!!busy}
              onChange={() => { setNoSite(!noSite); setPicked([]); }} /> Sem site próprio listado</label>
            <label><input type="checkbox" disabled={!!busy || !available.length}
              checked={!!available.length && chosen.length === available.length}
              onChange={e => setPicked(e.target.checked ? available.map(p => p.sourceUrl) : [])} /> Selecionar disponíveis ({available.length})</label>
            <Button size="sm" variant="primary" disabled={!!busy || !chosen.length} onClick={save}>
              {busy === 'save' ? 'Salvando…' : 'Importar para Leads (' + chosen.length + ')'}
            </Button>
          </div>
          <div className="max-h-96 divide-y divide-slate-200 overflow-auto dark:divide-slate-700">
            {rows.map(({p, reason}) => (
              <div key={p.sourceUrl} className="flex items-center gap-3 py-3 text-xs dark:text-white">
                <input aria-label={'Selecionar ' + p.name} type="checkbox" disabled={!!busy || !!reason}
                  checked={!reason && picked.includes(p.sourceUrl)}
                  onChange={e => setPicked(e.target.checked ? [...picked, p.sourceUrl] : picked.filter(id => id !== p.sourceUrl))} />
                <div className="min-w-0 flex-1">
                  <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold hover:underline">
                    {p.name} <ExternalLink className="inline size-3" />
                  </a>
                  {p.rating != null && <span> · ★ {p.rating} {p.userRatingCount != null && '(' + p.userRatingCount + ')'}</span>}
                  <p className="mt-1 text-slate-500 dark:text-slate-400">{p.address}</p>
                  <p className="mt-1">{p.phone && formatPhoneDisplay(p.phone)} {reason}
                    {p.currentWebsite && <a className="ml-2 underline" target="_blank" rel="noopener noreferrer" href={p.currentWebsite}>Site</a>}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Confira a ficha pelo nome da empresa. O telefone publicado não confirma uma conta de WhatsApp.</p>
        </>}
        {next && <Button className="mt-3" onClick={() => search(next)} disabled={!!busy}>Carregar mais empresas</Button>}
      </CardBody>
    </Card>
  );
}
