import { createPool } from './index.ts';
import { encryptSecret, decryptSecret } from '../lib/cryptoVault.ts';

let ready: Promise<void> | undefined;
async function keyStore() {
  const pool = createPool();
  ready ??= pool.query(
    'CREATE TABLE IF NOT EXISTS maps_credentials (owner_uid text PRIMARY KEY, encrypted_key text NOT NULL)'
  ).then(() => {}).catch(err => { ready = undefined; throw err; });
  await ready;
  return pool;
}

export async function readMapsKey(uid: string) {
  const pool = await keyStore();
  const { rows } = await pool.query('SELECT encrypted_key FROM maps_credentials WHERE owner_uid = $1', [uid]);
  if (!rows.length) return '';
  if (!process.env.CREDENTIAL_ENCRYPTION_KEY?.trim()) throw new Error('Cofre indisponível');
  return decryptSecret(rows[0].encrypted_key);
}

export async function removeMapsKey(uid: string) {
  const pool = await keyStore();
  await pool.query('DELETE FROM maps_credentials WHERE owner_uid = $1', [uid]);
}

export async function mapsFailure(response: Response) {
  const data = await response.json().catch(() => null) as {
    error?: { details?: { reason?: string }[] }
  } | null;
  const messages: Record<string, string> = {
    API_KEY_INVALID: 'O Google não reconheceu esta chave. Confira se copiou a chave completa.',
    SERVICE_DISABLED: 'Ative a Places API (New) no projeto da chave no Google Cloud.',
    BILLING_DISABLED: 'Ative o faturamento no projeto da chave no Google Cloud.',
    API_KEY_SERVICE_BLOCKED: 'Inclua a Places API (New) nas APIs permitidas para a chave.',
    API_KEY_HTTP_REFERRER_BLOCKED: 'A chave é restrita a sites. Use uma chave de servidor para a Places API (New).',
    API_KEY_IP_ADDRESS_BLOCKED: 'A restrição de IP da chave não permite o servidor da plataforma.',
    API_KEY_EXPIRED: 'A chave expirou. Substitua a chave no painel.',
  };
  for (const detail of data?.error?.details || []) {
    if (detail.reason && Object.hasOwn(messages, detail.reason)) return messages[detail.reason];
  }
  if (response.status === 429) return 'Cota do Google atingida (429). Tente mais tarde.';
  return 'O Google recusou a consulta (HTTP ' + response.status + '). Confira a Places API (New), o faturamento e as restrições da chave.';
}

export async function testMapsKey(key: string) {
  try {
    const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST', signal: AbortSignal.timeout(12000), redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id' },
      body: JSON.stringify({ textQuery: 'São Paulo, Brasil', pageSize: 1 }),
    });
    if (!response.ok) return await mapsFailure(response);
    const data = await response.json() as { places?: { id?: string }[] };
    return data.places?.[0]?.id ? '' : 'O Google não retornou resultados para o teste.';
  } catch {
    return 'O teste não recebeu resposta do Google. Tente novamente.';
  }
}

export async function validateAndSaveMapsKey(uid: string, value: unknown) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!/^[a-zA-Z0-9_-]{20,200}$/.test(key)) return 'Confira se você colou a chave completa.';
  if (!process.env.CREDENTIAL_ENCRYPTION_KEY?.trim()) return 'O armazenamento seguro está indisponível. A chave não foi salva.';
  const previous = await readMapsKey(uid);
  if (previous === key) return '';
  const pool = await keyStore();
  if (previous) {
    const error = await testMapsKey(key);
    if (error) return 'Chave anterior mantida. ' + error;
    await pool.query('UPDATE maps_credentials SET encrypted_key = $2 WHERE owner_uid = $1', [uid, encryptSecret(key)]);
  } else {
    await pool.query('INSERT INTO maps_credentials (owner_uid, encrypted_key) VALUES ($1, $2) ON CONFLICT (owner_uid) DO NOTHING', [uid, encryptSecret(key)]);
  }
  return (await readMapsKey(uid)) === key ? '' : 'Não foi possível confirmar a gravação. Atualize a página.';
}
