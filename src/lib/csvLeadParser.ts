import { normalizePhoneBR } from './spintax';

export interface ParsedCsvLead {
  name: string;
  phone: string;
  company: string;
  role: string;
  mapsUrl: string;
  notes: string;
}

export interface CsvParseSummary {
  format: 'instant_data_scraper' | 'standard';
  leads: ParsedCsvLead[];
  skippedWithoutPhone: number;
  skippedEmptyRows: number;
}

export function parseCsvLine(line: string, sep: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === sep && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function detectCsvSeparator(sampleLine: string): string {
  // Count separators outside quotes
  const counts: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;
  for (let i = 0; i < sampleLine.length; i++) {
    const ch = sampleLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes && (ch === ',' || ch === ';' || ch === '\t')) {
      counts[ch] += 1;
    }
  }
  if (counts[';'] > counts[','] && counts[';'] >= counts['\t']) return ';';
  if (counts['\t'] > counts[','] && counts['\t'] > counts[';']) return '\t';
  return ',';
}

function isGoogleMapsUrl(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    lower.includes('google.com/maps') ||
    lower.includes('maps.app.goo.gl') ||
    lower.includes('goo.gl/maps')
  );
}

function extractNameFromMapsUrl(mapsUrl: string): string {
  const match = mapsUrl.match(/\/maps\/place\/([^/]+)/i);
  if (!match?.[1]) return '';
  try {
    return decodeURIComponent(match[1].replace(/\+/g, ' ')).trim();
  } catch {
    return match[1].replace(/\+/g, ' ').trim();
  }
}

function extractPhoneFromWhatsAppLink(url: string): string {
  const match = url.match(/(?:wa\.me\/|phone=)(\d{10,14})/i);
  return match?.[1] ? normalizePhoneBR(match[1]) : '';
}

function extractPhoneFromCell(val: string, explicitPhoneColumn = false): string {
  const trimmed = val.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return extractPhoneFromWhatsAppLink(trimmed);
  }
  // Reject decimal coordinates, hex IDs, or Unix timestamps (10-13 digits starting with 15..19)
  if (/^-?\d+\.\d+$/.test(trimmed)) return '';
  if (/^0x[0-9a-f]+/i.test(trimmed)) return '';
  if (/^\d+$/.test(trimmed)) {
    if (/^1[5-9]\d{8,11}$/.test(trimmed)) return '';
    if (
      !explicitPhoneColumn &&
      trimmed.length !== 10 &&
      trimmed.length !== 11 &&
      !(trimmed.startsWith('55') && (trimmed.length === 12 || trimmed.length === 13))
    ) {
      return '';
    }
    const normalizedDigits = normalizePhoneBR(trimmed);
    return normalizedDigits.length >= 10 ? normalizedDigits : '';
  }

  if (explicitPhoneColumn) {
    const fullCellNormalized = normalizePhoneBR(trimmed);
    if (fullCellNormalized.length >= 10) return fullCellNormalized;
  }

  // Try extracting formatted BR/international phone pattern inside mixed text cells
  const patternMatch = trimmed.match(
    /(?:^|[\s:;|,])((?:\+?\s*55[\s.-]*)?(?:\(\s*0?\d{2}\s*\)|0?\d{2}[\s.-]+)(?:\s*9\s*)?\d{4}[\s.-]?\d{4})\b/
  );
  if (patternMatch?.[1]) {
    const normalized = normalizePhoneBR(patternMatch[1]);
    if (normalized.length >= 12) return normalized;
  }

  if (!explicitPhoneColumn) {
    return '';
  }

  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 14) return '';
  const normalized = normalizePhoneBR(trimmed);
  return normalized.length >= 10 ? normalized : '';
}

function isNoiseOrIconCell(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed || trimmed === '·' || trimmed === '-' || trimmed === '|') return true;
  // Private-use Unicode icons from Google Maps / Material font (e.g.  U+E934, )
  if (trimmed.length <= 2 && /[\uE000-\uF8FF]/.test(trimmed)) return true;
  return false;
}

function isInstantDataScraperHeader(cols: string[]): boolean {
  const joined = cols.join(' ').toLowerCase();
  return (
    joined.includes('hfpxzc') ||
    joined.includes('xxvwce') ||
    joined.includes('usdlk') ||
    joined.includes('lcr4fd') ||
    joined.includes('dojotc') ||
    joined.includes('doj0zc') ||
    joined.includes('doJozc'.toLowerCase()) ||
    joined.includes('w4efsd') ||
    joined.includes('qbf1pd') ||
    joined.includes('ah5ghc')
  );
}

function isStandardHeaderRow(cols: string[]): boolean {
  const joined = cols.slice(0, 4).join(' ').toLowerCase();
  return (
    (joined.includes('nome') ||
      joined.includes('name') ||
      joined.includes('empresa') ||
      joined.includes('company') ||
      joined.includes('contato')) &&
    (joined.includes('tel') ||
      joined.includes('whats') ||
      joined.includes('phone') ||
      joined.includes('numero') ||
      joined.includes('número') ||
      joined.includes('celular') ||
      joined.includes('maps'))
  );
}

export function parseLeadsCsv(rawText: string): CsvParseSummary {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      format: 'standard',
      leads: [],
      skippedWithoutPhone: 0,
      skippedEmptyRows: 0,
    };
  }

  const sep = detectCsvSeparator(lines[0]);
  const parsedRows = lines.map((line) => parseCsvLine(line, sep));
  const firstRow = parsedRows[0] || [];

  const hasScraperHeader = isInstantDataScraperHeader(firstRow);
  const hasStandardHeader = isStandardHeaderRow(firstRow);
  const containsMapsUrls = parsedRows
    .slice(0, 15)
    .some((cols) => cols.some((c) => isGoogleMapsUrl(c)));

  const isScraperMode = hasScraperHeader || (!hasStandardHeader && containsMapsUrls);
  const startIndex = hasScraperHeader || hasStandardHeader ? 1 : 0;

  // Locate explicit header column indices when Instant Data Scraper or standard headers exist
  let mapsColIdx = -1;
  let nameColIdx = -1;
  let companyColIdx = -1;
  let phoneColIdx = -1;
  let roleColIdx = -1;
  let notesColIdx = -1;
  let websiteColIdx = -1;
  let categoryColIdx = -1;

  if (hasScraperHeader) {
    firstRow.forEach((header, idx) => {
      const h = header.toLowerCase();
      if (mapsColIdx === -1 && h.includes('hfpxzc')) mapsColIdx = idx;
      if (companyColIdx === -1 && (h.includes('xxvwce') || h.includes('qbf1pd') || h.includes('headline'))) {
        companyColIdx = idx;
      }
      if (phoneColIdx === -1 && h.includes('usdlk')) phoneColIdx = idx;
      if (websiteColIdx === -1 && h.includes('lcr4fd')) websiteColIdx = idx;
      if (categoryColIdx === -1 && h.includes('ah5ghc')) categoryColIdx = idx;
    });
  } else if (hasStandardHeader) {
    firstRow.forEach((header, idx) => {
      const h = header.toLowerCase();
      if (mapsColIdx === -1 && h.includes('maps')) mapsColIdx = idx;
      if (nameColIdx === -1 && (h.includes('nome') || h.includes('name') || h.includes('contato'))) {
        nameColIdx = idx;
      }
      if (companyColIdx === -1 && (h.includes('empresa') || h.includes('company'))) {
        companyColIdx = idx;
      }
      if (roleColIdx === -1 && (h.includes('cargo') || h.includes('segmento') || h.includes('role'))) {
        roleColIdx = idx;
      }
      if (notesColIdx === -1 && (h.includes('obs') || h.includes('nota') || h.includes('note'))) {
        notesColIdx = idx;
      }
      if (
        phoneColIdx === -1 &&
        (h.includes('tel') ||
          h.includes('whats') ||
          h.includes('phone') ||
          h.includes('numero') ||
          h.includes('número') ||
          h.includes('celular'))
      ) {
        phoneColIdx = idx;
      }
    });
    if (companyColIdx === -1) companyColIdx = nameColIdx;
  }

  const leads: ParsedCsvLead[] = [];
  let skippedWithoutPhone = 0;
  let skippedEmptyRows = 0;

  for (let r = startIndex; r < parsedRows.length; r++) {
    const cols = parsedRows[r];
    if (!cols || cols.every((c) => !c.trim())) {
      skippedEmptyRows += 1;
      continue;
    }

    if (isScraperMode) {
      // 1. Maps URL
      let mapsUrl =
        mapsColIdx >= 0 && cols[mapsColIdx] && isGoogleMapsUrl(cols[mapsColIdx])
          ? cols[mapsColIdx].trim()
          : '';
      if (!mapsUrl) {
        mapsUrl = cols.find((c) => isGoogleMapsUrl(c))?.trim() || '';
      }

      // 2. Phone number (explicit UsdlK column first, then scan other cells, then WhatsApp URL fallback)
      let phone = phoneColIdx >= 0 ? extractPhoneFromCell(cols[phoneColIdx] || '', true) : '';
      if (!phone) {
        for (let i = 0; i < cols.length; i++) {
          const candidate = extractPhoneFromCell(cols[i] || '');
          if (candidate) {
            phone = candidate;
            break;
          }
        }
      }

      // 3. Company name
      let company =
        companyColIdx >= 0 && cols[companyColIdx] && !isNoiseOrIconCell(cols[companyColIdx])
          ? cols[companyColIdx].trim()
          : '';
      if (!company) {
        company =
          cols.find(
            (c) =>
              !isNoiseOrIconCell(c) &&
              !c.toLowerCase().startsWith('http') &&
              !extractPhoneFromCell(c)
          )?.trim() || '';
      }
      if (!company && mapsUrl) {
        company = extractNameFromMapsUrl(mapsUrl);
      }

      // 4. Optional Website / WhatsApp link & Category
      const website =
        websiteColIdx >= 0
          ? (cols[websiteColIdx] || '').trim()
          : cols.find((c) => c.toLowerCase().startsWith('http') && !isGoogleMapsUrl(c))?.trim() || '';

      const category =
        categoryColIdx >= 0
          ? (cols[categoryColIdx] || '').trim()
          : '';

      if (!phone) {
        if (company || mapsUrl) {
          skippedWithoutPhone += 1;
        } else {
          skippedEmptyRows += 1;
        }
        continue;
      }

      const cleanCompany = (company || 'Empresa Google Maps').slice(0, 120);
      const noteParts: string[] = [];
      if (website) noteParts.push(`Link: ${website}`);
      if (category && category.toLowerCase() !== 'agendamento on-line') {
        noteParts.push(`Segmento: ${category}`);
      }

      leads.push({
        name: cleanCompany,
        phone,
        company: cleanCompany,
        role: category.slice(0, 100),
        mapsUrl: mapsUrl.slice(0, 1000),
        notes: noteParts.join(' · ').slice(0, 1000),
      });
    } else {
      // Standard CSV: header-mapped, positional (Nome, WhatsApp, Empresa, Cargo, Maps), or cell-scanned
      const mappedPhone =
        phoneColIdx >= 0 ? extractPhoneFromCell(cols[phoneColIdx] || '', true) : '';
      const positionalPhone = extractPhoneFromCell(cols[1] || '');
      let phone = mappedPhone || positionalPhone;
      if (!phone) {
        for (let i = 0; i < cols.length; i++) {
          const candidate = extractPhoneFromCell(cols[i] || '');
          if (candidate) {
            phone = candidate;
            break;
          }
        }
      }

      const rawName =
        (nameColIdx >= 0 ? (cols[nameColIdx] || '').trim() : '') ||
        (companyColIdx >= 0 ? (cols[companyColIdx] || '').trim() : '') ||
        cols.find((c) => !extractPhoneFromCell(c) && !isGoogleMapsUrl(c) && !isNoiseOrIconCell(c))?.trim() ||
        '';
      const rawCompany =
        (companyColIdx >= 0 ? (cols[companyColIdx] || '').trim() : (cols[2] || '').trim()) || rawName;
      const rawRole =
        roleColIdx >= 0 ? (cols[roleColIdx] || '').trim() : (cols[3] || '').trim();
      const rawNotes =
        notesColIdx >= 0 ? (cols[notesColIdx] || '').trim() : '';
      const rawMaps =
        mapsColIdx >= 0
          ? (cols[mapsColIdx] || '').trim()
          : cols.find((c) => isGoogleMapsUrl(c))?.trim() || '';

      if (phone.length < 10) {
        skippedWithoutPhone += 1;
        continue;
      }

      leads.push({
        name: (rawName || rawCompany || phone).slice(0, 120),
        phone,
        company: (rawCompany || rawName || '').slice(0, 120),
        role: rawRole.slice(0, 100),
        mapsUrl: rawMaps.slice(0, 1000),
        notes: rawNotes.slice(0, 1000),
      });
    }
  }

  return {
    format: isScraperMode ? 'instant_data_scraper' : 'standard',
    leads,
    skippedWithoutPhone,
    skippedEmptyRows,
  };
}
