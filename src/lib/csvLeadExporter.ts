import { STAGE_LABELS, toTimestampMs, type Lead } from '../types';

function escapeCsvCell(raw: string, protectFormula = false): string {
  let value = (raw ?? '').replace(/\r\n|\r|\n/g, ' ').trim();
  if (protectFormula && /^[=+\-@]/.test(value)) {
    value = `'${value}`;
  }
  if (/[",;\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function formatDateBr(isoOrTimestamp: string | number): string {
  const ms =
    typeof isoOrTimestamp === 'number'
      ? isoOrTimestamp
      : Date.parse(isoOrTimestamp);
  if (!ms || Number.isNaN(ms)) return '';
  return new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildLeadsCsvContent(leads: Lead[]): string {
  const headers = [
    'Nome',
    'WhatsApp',
    'Empresa',
    'Nicho / Base',
    'Cargo / Segmento',
    'Estágio',
    'Google Maps',
    'Observações',
    'Último Contato',
    'Data de Cadastro',
  ];

  const rows = leads.map((lead) => {
    const stageLabel = STAGE_LABELS[lead.stage] || lead.stage;
    const createdMs = toTimestampMs(lead.createdAt);
    const createdStr = createdMs > 0 ? formatDateBr(createdMs) : '';
    const lastContactStr = lead.lastContactIso ? formatDateBr(lead.lastContactIso) : '';

    return [
      escapeCsvCell(lead.name, true),
      escapeCsvCell(lead.phone, false),
      escapeCsvCell(lead.company, true),
      escapeCsvCell(lead.niche || 'Geral', true),
      escapeCsvCell(lead.role, true),
      escapeCsvCell(stageLabel, false),
      escapeCsvCell(lead.mapsUrl || '', false),
      escapeCsvCell(lead.notes, true),
      escapeCsvCell(lastContactStr, false),
      escapeCsvCell(createdStr, false),
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\r\n');
}

export function downloadLeadsCsv(
  leads: Lead[],
  scope: 'filtered' | 'all'
): string {
  const csvBody = buildLeadsCsvContent(leads);
  const blob = new Blob([`\uFEFF${csvBody}`], {
    type: 'text/csv;charset=utf-8;',
  });

  const dateTag = new Date().toISOString().slice(0, 10);
  const filename =
    scope === 'filtered'
      ? `outvance-leads-filtrados-${dateTag}.csv`
      : `outvance-leads-completos-${dateTag}.csv`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
