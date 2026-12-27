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

export async function validateAndSaveMapsKey(uid: string, value: unknown) {
  const key = typeof value === 'string' ? value.trim() : '';
  if (!/^[a-zA-Z0-9_-]{20,200}$/.test(key)) return 'Confira se você colou a chave completa.';
  if (!process.env.CREDENTIAL_ENCRYPTION_KEY?.trim()) return 'O armazenamento seguro está indisponível. A chave não foi salva.';
  const response = await fetch('https://places.googleapis.com/v1/places:searchText', {
    method: 'POST', signal: AbortSignal.timeout(12000), redirect: 'error',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id' },
    body: JSON.stringify({ textQuery: 'São Paulo, Brasil', pageSize: 1 }),
  });
  if (response.status === 429) return 'Cota do Google atingida. Tente novamente mais tarde.';
  if (!response.ok) return 'O Google recusou o teste. Confira a chave, a Places API (New), o faturamento e as restrições de servidor.';
  const data = await response.json() as { places?: { id?: string }[] };
  if (!data.places?.[0]?.id) return 'O Google não confirmou a consulta. Tente novamente.';
  const pool = await keyStore();
  await pool.query(
    'INSERT INTO maps_credentials (owner_uid, encrypted_key) VALUES ($1, $2) ON CONFLICT (owner_uid) DO UPDATE SET encrypted_key = EXCLUDED.encrypted_key',
    [uid, encryptSecret(key)]
  );
  return '';
}
