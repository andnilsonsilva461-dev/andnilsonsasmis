import crypto from 'node:crypto';

const ENC_PREFIX = 'enc_v1:';
let warnedMissingKey = false;

function getVaultKey(): Buffer {
  const configured = (process.env.CREDENTIAL_ENCRYPTION_KEY || '').trim();
  if (configured) {
    if (/^[0-9a-fA-F]{64}$/.test(configured)) {
      return Buffer.from(configured, 'hex');
    }
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }

  if (!warnedMissingKey) {
    warnedMissingKey = true;
    console.warn(
      '[CryptoVault] CREDENTIAL_ENCRYPTION_KEY não configurada no ambiente. Usando chave derivada local temporária (configure CREDENTIAL_ENCRYPTION_KEY em produção).'
    );
  }

  const fallbackSeed = [
    process.env.SQL_PASSWORD || '',
    process.env.SESSION_SECRET || '',
    'facilitazap-credential-vault-v1',
  ].join('|');

  return crypto.createHash('sha256').update(fallbackSeed, 'utf8').digest();
}

export function encryptSecret(plaintext: string): string {
  const clean = String(plaintext || '').trim();
  if (!clean) return '';
  if (clean.startsWith(ENC_PREFIX)) return clean;

  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(stored: string): string {
  const raw = String(stored || '').trim();
  if (!raw) return '';
  if (!raw.startsWith(ENC_PREFIX)) {
    return raw;
  }

  const parts = raw.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Formato de credencial criptografada inválido.');
  }

  const [ivHex, tagHex, cipherHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(cipherHex, 'hex');

  const key = getVaultKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskSecret(storedOrPlaintext: string): string {
  const raw = String(storedOrPlaintext || '').trim();
  if (!raw) return '';
  let plain = '';
  try {
    plain = decryptSecret(raw);
  } catch {
    return '••••(chave protegida)';
  }
  if (!plain) return '';
  if (plain.length <= 6) return '••••••';
  return `••••${plain.slice(-4)}`;
}

export function generateWebhookVerifyToken(): string {
  return `fz_wh_${crypto.randomBytes(16).toString('hex')}`;
}

export function hashPayloadSha256(payload: Buffer | string): string {
  return crypto.createHash('sha256').update(payload).digest('hex');
}
