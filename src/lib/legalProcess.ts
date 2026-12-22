export const LEGAL_PROCESS_EXCLUSIVE_EMAIL = 'andnilsonsilva461@gmail.com';

export function isLegalProcessExclusiveUser(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === LEGAL_PROCESS_EXCLUSIVE_EMAIL;
}

export function stripAccents(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function normalizeCpf(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 11) return digits;
  return '';
}

export function formatCpfDisplay(raw: string): string {
  const digits = normalizeCpf(raw);
  if (!digits) return raw || '—';
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

export function extractCpfFromText(text: string): string {
  if (!text) return '';
  const formattedMatch = text.match(/\b\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[.\s/-]?\d{2}\b/);
  if (formattedMatch) {
    const digits = formattedMatch[0].replace(/\D/g, '');
    if (digits.length === 11) return digits;
  }
  const plainMatch = text.match(/(?:^|\D)(\d{11})(?:\D|$)/);
  if (plainMatch?.[1]) {
    return plainMatch[1];
  }
  return '';
}

export function normalizeProcessDigits(raw: string): string {
  return (raw || '').replace(/\D/g, '').slice(0, 25);
}

export function formatCnjProcess(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length !== 20) return raw.trim();
  return `${digits.slice(0, 7)}-${digits.slice(7, 9)}.${digits.slice(9, 13)}.${digits.slice(13, 14)}.${digits.slice(14, 16)}.${digits.slice(16, 20)}`;
}

export function normalizeTribunalSlug(raw: string): string {
  const clean = stripAccents(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!clean) return '';
  if (clean.startsWith('apipublica')) {
    return clean.replace(/^apipublica/, '');
  }
  return clean;
}

export function formatTribunalDisplay(raw: string): string {
  const slug = normalizeTribunalSlug(raw);
  return slug ? slug.toUpperCase() : raw.trim().toUpperCase();
}

export function doubleCheckClientNameMatch(
  sheetClientName: string,
  providedTextOrName: string
): { matched: boolean; reason: string } {
  const cleanProvided = stripAccents(providedTextOrName || '')
    .replace(/\d/g, ' ')
    .toLowerCase()
    .replace(/\b(meu|nome|e|eh|cpf|numero|processo|sou|o|a|da|de|do|dos|das|sr|sra|oi|ola|bom|dia|boa|tarde|noite|por|favor)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // If the user sent only the CPF (no name tokens in the message), allow CPF key match
  const providedTokens = cleanProvided.split(' ').filter((t) => t.length >= 2);
  if (providedTokens.length === 0) {
    return { matched: true, reason: 'CPF validado diretamente sem nome divergente informado.' };
  }

  const sheetTokens = stripAccents(sheetClientName || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  if (sheetTokens.length === 0) {
    return { matched: true, reason: 'CPF localizado na planilha.' };
  }

  const hasOverlap = providedTokens.some((pt) =>
    sheetTokens.some((st) => st === pt || (pt.length >= 4 && st.startsWith(pt)) || (st.length >= 4 && pt.startsWith(st)))
  );

  if (hasOverlap) {
    return { matched: true, reason: 'Nome completo e CPF confirmados na planilha.' };
  }

  return {
    matched: false,
    reason: `O nome informado não confere com a Coluna A (${sheetClientName}) para este CPF.`,
  };
}

export function detectLegalFinancialInquiry(text: string): boolean {
  const norm = stripAccents(text || '').toLowerCase();
  return /\b(quando\s+(eu\s+)?recebo|vai\s+cair|acordo\s+caiu|cad[eê]\s+(o\s+|meu\s+)?pix|meu\s+pix|mandar\s+pix|chave\s+pix|pagamento|transfer[eê]ncia|banc[aá]ri[ao]|dinheiro|valor\s+do\s+(acordo|processo)|quanto\s+vou\s+receber|receber\s+(o\s+)?dinheiro|honor[aá]rio|boleto|dep[oó]sito|alvar[aá]\s+(caiu|saiu|recebo)|parcela|indeni[zs]a[cç][aã]o\s+caiu)\b/i.test(
    norm
  );
}

export function detectLegalProcessInquiry(text: string): boolean {
  const norm = stripAccents(text || '').toLowerCase();
  return /\b(andamento|processo|meu\s+caso|ficha|audi[eê]ncia|senten[cç]a|tribunal|movimenta[cç][aã]o|consulta|novidade|despacho|juiz|cnj|trt|tst)\b/i.test(
    norm
  );
}

export function detectLegalOtherSubjectOrNewLead(text: string): boolean {
  const norm = stripAccents(text || '').toLowerCase();
  if (detectLegalFinancialInquiry(norm)) return false;
  if (extractCpfFromText(text)) return false;

  return /\b(agendar|reuni[aã]o|marcar\s+hor[aá]rio|problema\s+novo|novo\s+processo|outro\s+assunto|abrir\s+(uma\s+)?a[cç][aã]o|contratar|demiss[aã]o|fui\s+demitido|rescis[aã]o|acidente\s+de\s+trabalho|trabalhista|aposentadoria|inss|previdenci[aá]rio|falar\s+com\s+(um\s+)?advogado|atendimento\s+presencial|an[uú]ncio|instagram|facebook|google)\b/i.test(
    norm
  );
}

const ALLOWED_CLOUD_SHEET_HOSTS = [
  'docs.google.com',
  'sheets.googleapis.com',
  'onedrive.live.com',
  '1drv.ms',
];

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h === '169.254.169.254' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true;
  return false;
}

export function isSafeCloudSheetUrl(rawUrl: string): { valid: boolean; reason?: string; normalizedUrl?: string; provider?: 'google_sheets' | 'onedrive' } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'Informe a URL da planilha Google Sheets ou OneDrive.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'URL da planilha inválida.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'A URL da planilha deve usar protocolo HTTPS.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLocalHostname(host)) {
    return { valid: false, reason: 'Host interno ou local não permitido.' };
  }
  const isGoogle = host === 'docs.google.com' || host === 'sheets.googleapis.com';
  const isOneDrive =
    ALLOWED_CLOUD_SHEET_HOSTS.includes(host) ||
    host === 'sharepoint.com' ||
    host.endsWith('.sharepoint.com');

  if (!isGoogle && !isOneDrive) {
    return {
      valid: false,
      reason: 'Informe uma URL válida do Google Sheets (docs.google.com) ou Microsoft OneDrive/SharePoint.',
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    provider: isGoogle ? 'google_sheets' : 'onedrive',
  };
}

export function buildGoogleSheetsCsvExportUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() === 'docs.google.com') {
      if (parsed.pathname.includes('/export') && parsed.searchParams.get('format') === 'csv') {
        return parsed.toString();
      }
      if (parsed.pathname.includes('/pub') && parsed.searchParams.get('output') === 'csv') {
        return parsed.toString();
      }
      const match = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (match?.[1]) {
        const gid = parsed.searchParams.get('gid') || parsed.hash.replace('#gid=', '') || '0';
        const cleanGid = /^\d+$/.test(gid) ? gid : '0';
        return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv&gid=${cleanGid}`;
      }
    }
    if (
      (parsed.hostname.toLowerCase().includes('onedrive.live.com') ||
        parsed.hostname.toLowerCase().endsWith('.sharepoint.com')) &&
      !parsed.searchParams.has('download')
    ) {
      parsed.searchParams.set('download', '1');
      return parsed.toString();
    }
  } catch {
    return trimmed;
  }
  return trimmed;
}

export interface ParsedLegalSheetRow {
  clientName: string;
  cpfDigits: string;
  processNumber: string;
  tribunal: string;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseSpreadsheetCsv(csvText: string): ParsedLegalSheetRow[] {
  const lines = (csvText || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const delimiter =
    firstLine.includes('\t')
      ? '\t'
      : firstLine.split(';').length > firstLine.split(',').length
        ? ';'
        : ',';

  const parsed: ParsedLegalSheetRow[] = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const cols = splitDelimitedLine(lines[idx], delimiter);
    if (cols.length < 4) continue;

    const colA = (cols[0] || '').trim();
    const colB = (cols[1] || '').trim();
    const colC = (cols[2] || '').trim();
    const colD = (cols[3] || '').trim();

    if (idx === 0) {
      const headerProbe = stripAccents(`${colA} ${colB} ${colC} ${colD}`).toLowerCase();
      if (headerProbe.includes('nome') && headerProbe.includes('cpf')) {
        continue;
      }
    }

    const cpfDigits = normalizeCpf(colB);
    const processDigits = normalizeProcessDigits(colC);
    const tribunalSlug = normalizeTribunalSlug(colD);

    if (!colA || !cpfDigits || !processDigits || !tribunalSlug) continue;

    parsed.push({
      clientName: colA.slice(0, 160),
      cpfDigits,
      processNumber: formatCnjProcess(processDigits),
      tribunal: tribunalSlug.toUpperCase(),
    });
  }

  return parsed;
}
