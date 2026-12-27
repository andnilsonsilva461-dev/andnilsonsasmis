import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { Button, Input } from './ui';

type Status = { personal: boolean; shared: boolean };

export function MapsKeySettings({ onChange }: { onChange?: () => void }) {
  const [status, setStatus] = useState<Status>();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const endpoint = '/api/saas/maps-key';
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<Status>(endpoint, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setStatus(data); }).catch(() => {
        if (!controller.signal.aborted) setNotice('Não foi possível conferir a configuração.');
      });
    return () => controller.abort();
  }, []);

  async function checkSaved() {
    setBusy(true);
    setNotice('Chave salva. Testando a conexão com o Google…');
    try {
      const { issue } = await apiFetch<{ issue: string }>(endpoint, { method: 'POST' });
      setNotice(issue ? 'Chave salva. ' + issue : 'Chave salva e aceita pelo Google. Você já pode buscar empresas.');
      if (!issue) onChange?.();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Falha ao testar a chave salva.');
    } finally {
      setBusy(false);
    }
  }

  async function update(method: 'PUT' | 'DELETE') {
    if (busy) return;
    if (method === 'DELETE' && !window.confirm('Remover a chave do Google Maps da sua conta?')) return;
    setBusy(true);
    setNotice('');
    try {
      const result = await apiFetch<Status>(endpoint, {
        method, body: method === 'PUT' ? JSON.stringify({ key: key.trim() }) : undefined,
      });
      setStatus(result);
      setOpen(false);
      setKey('');
      onChange?.();
      if (method === 'PUT') await checkSaved();
      else setNotice('Chave pessoal removida.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Não foi possível alterar a chave.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 text-xs text-slate-600 dark:text-slate-300">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy} aria-expanded={open} onClick={() => {
          setOpen(!open); setKey(''); setNotice('');
        }}>
          <KeyRound className="size-4" />
          {open ? 'Fechar' : status?.personal ? 'Gerenciar chave' : 'Configurar chave'}
        </Button>
        {status?.personal && <Button size="sm" disabled={busy} onClick={checkSaved}>Testar chave salva</Button>}
        {status && <span>{status.personal ? 'Chave salva nesta conta' : status.shared
          ? 'Chave do servidor disponível' : 'Nenhuma chave salva nesta conta.'}</span>}
      </div>
      {open && <form className="mt-3 space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-700"
        onSubmit={e => { e.preventDefault(); if (key.trim()) void update('PUT'); }}>
        <Input id="maps-api-key" label={status?.personal ? 'Nova chave do Google Maps' : 'Chave de API do Google Maps'}
          type="password" autoComplete="new-password" spellCheck={false} maxLength={200}
          placeholder="Cole a chave da Places API (New)" value={key} disabled={busy}
          onChange={e => setKey(e.target.value)} />
        <p>Use uma chave de servidor restrita à Places API (New), sem restrição por site. A chave fica criptografada na sua conta.
          {' '}<a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" className="underline">Abrir Google Cloud</a></p>
        <p>A primeira chave fica salva mesmo se o teste falhar. Uma nova chave só substitui a anterior após passar no teste. As pesquisas podem gerar cobranças na sua conta Google Cloud.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" variant="primary" disabled={busy || !key.trim()}>{busy ? 'Aguarde…' : 'Salvar e testar'}</Button>
          {status?.personal && <Button size="sm" disabled={busy} onClick={() => update('DELETE')}>Remover chave</Button>}
        </div>
      </form>}
      {notice && <p className="mt-2 rounded-lg bg-slate-100 p-3 text-sm font-medium text-slate-900 dark:bg-slate-800 dark:text-white" role="status">{notice}</p>}
    </div>
  );
}
