/**
 * Real Banco Central do Brasil EMV Pix BR Code payload generator (Copia e Cola / QR Code).
 * Computes CRC16-CCITT (0x1021, initial value 0xFFFF) per EMVCo / BACEN specification.
 */

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function normalizeAsciiText(input: string, maxLen: number, fallback: string): string {
  const cleaned = (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 .,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function normalizePixKeyValue(keyType: string, rawKey: string): string {
  const trimmed = (rawKey || '').trim();
  if (!trimmed) return '';
  if (keyType === 'cpf' || keyType === 'cnpj') {
    return trimmed.replace(/\D/g, '');
  }
  if (keyType === 'telefone') {
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) return '';
    return digits.startsWith('55') ? `+${digits}` : `+55${digits}`;
  }
  if (keyType === 'email') {
    return trimmed.toLowerCase();
  }
  return trimmed;
}

export function sanitizePixTxid(rawTxid: string): string {
  const cleaned = (rawTxid || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 25);
  return cleaned || `OUTVANCE${Date.now().toString().slice(-12)}`;
}

export function computeEmvCrc16(payloadWithoutCrc: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrc.length; i++) {
    crc ^= payloadWithoutCrc.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function buildPixBrCodePayload(params: {
  pixKeyType: string;
  pixKey: string;
  beneficiaryName: string;
  city: string;
  amountBrl: number;
  txid: string;
  description?: string;
}): string {
  const normalizedKey = normalizePixKeyValue(params.pixKeyType, params.pixKey);
  if (!normalizedKey) {
    throw new Error('Chave Pix não configurada.');
  }

  const merchantName = normalizeAsciiText(params.beneficiaryName, 25, 'OUTVANCE PIXEL');
  const merchantCity = normalizeAsciiText(params.city, 15, 'SAO PAULO').toUpperCase();
  const safeTxid = sanitizePixTxid(params.txid);
  const amount = Math.max(1, Number(params.amountBrl) || 0).toFixed(2);

  const gui = tlv('00', 'br.gov.bcb.pix');
  const keyField = tlv('01', normalizedKey.slice(0, 77));
  const descField = params.description
    ? tlv('02', normalizeAsciiText(params.description, 40, 'Site Profissional'))
    : '';

  const merchantAccountInfo = tlv('26', `${gui}${keyField}${descField}`);
  const additionalData = tlv('62', tlv('05', safeTxid));

  const body =
    tlv('00', '01') + // Payload Format Indicator
    merchantAccountInfo + // Merchant Account Information (Pix)
    tlv('52', '0000') + // Merchant Category Code
    tlv('53', '986') + // Transaction Currency (BRL)
    tlv('54', amount) + // Transaction Amount
    tlv('58', 'BR') + // Country Code
    tlv('59', merchantName) + // Merchant Name
    tlv('60', merchantCity) + // Merchant City
    additionalData + // Additional Data (TXID)
    '6304'; // CRC16 header

  const crc = computeEmvCrc16(body);
  return `${body}${crc}`;
}
