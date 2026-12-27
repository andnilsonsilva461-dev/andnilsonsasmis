import { MapsSearch } from './MapsSearch';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  Download,
  ChevronDown,
  Trash2,
  Users,
  FileSpreadsheet,
  MapPin,
  ExternalLink,
  ArrowUpRight,
  FolderOpen,
  Layers,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import type { Lead, LeadStage, WorkspaceTab } from '../types';
import { STAGE_LABELS } from '../types';
import { formatPhoneDisplay, normalizePhoneBR } from '../lib/spintax';
import { parseLeadsCsv, type ParsedCsvLead } from '../lib/csvLeadParser';
import { downloadLeadsCsv } from '../lib/csvLeadExporter';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  Td,
  Textarea,
  Th,
} from './ui';

interface LeadsTabProps {
  leads: Lead[];
  onAddLead: (data: {
    name: string;
    phone: string;
    company: string;
    role: string;
    notes: string;
    niche?: string;
    mapsUrl?: string;
  }) => Promise<void>;
  onBulkAddLeads: (items: ParsedCsvLead[], niche?: string) => Promise<number>;
  onBulkDeleteLeads: (options: {
    ids?: string[];
    niche?: string;
    all?: boolean;
  }) => Promise<number>;
  onUpdateStage: (lead: Lead, stage: LeadStage) => Promise<void>;
  onUpdatePhone?: (lead: Lead, phone: string) => Promise<void>;
  onNormalizePhones?: () => Promise<{ checkedCount: number; fixedCount: number; invalidCount: number }>;
  onDeleteLead: (lead: Lead) => Promise<void>;
  onNavigate?: (tab: WorkspaceTab) => void;
}

const STAGE_FILTERS: { id: 'todos' | LeadStage; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  { id: 'novo', label: 'Novo' },
  { id: 'contatado', label: 'Contatado' },
  { id: 'respondeu', label: 'Respondeu' },
  { id: 'qualificado', label: 'Qualificado' },
  { id: 'descartado', label: 'Descartado' },
];

const LEADS_PAGE_SIZE = 25;

const STAGE_SELECT_STYLES: Record<LeadStage, string> = {
  novo: 'border-[#BFDBFE] bg-[#DBEAFE]/60 text-[#1D4ED8] dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300',
  contatado: 'border-[#EAECF0] bg-[#F9FAFB] text-[#475467] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  respondeu: 'border-[#BBF7D0] bg-[#ECFDF5] text-[#166534] dark:border-emerald-800/60 dark:bg-[#16A36A]/20 dark:text-emerald-300',
  qualificado: 'border-[#16A36A] bg-[#16A36A] text-white dark:border-emerald-600 dark:bg-[#15803D]',
  descartado: 'border-[#FECACA] bg-[#FEE2E2]/70 text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300',
};

function getLeadNiche(lead: Lead): string {
  return (lead.niche || '').trim() || 'Geral';
}

function suggestNicheFromFilename(filename: string, sampleLeads: ParsedCsvLead[]): string {
  const base = filename
    .replace(/\.(csv|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(instant data scraper|google maps|maps|google|export|leads|lista|planilha|results?)\b/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (base.length >= 2) {
    return base
      .split(' ')
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ')
      .slice(0, 80);
  }

  const roleFreq = new Map<string, number>();
  for (const item of sampleLeads.slice(0, 40)) {
    const r = (item.role || '').trim();
    if (r && r.toLowerCase() !== 'agendamento on-line') {
      roleFreq.set(r, (roleFreq.get(r) || 0) + 1);
    }
  }
  let topRole = '';
  let topCount = 0;
  for (const [role, count] of roleFreq.entries()) {
    if (count > topCount) {
      topRole = role;
      topCount = count;
    }
  }
  return topRole ? topRole.slice(0, 80) : 'Novo Nicho CSV';
}

export function LeadsTab({
  leads,
  onAddLead,
  onBulkAddLeads,
  onBulkDeleteLeads,
  onUpdateStage,
  onUpdatePhone,
  onNormalizePhones,
  onDeleteLead,
  onNavigate,
}: LeadsTabProps) {
  const [search, setSearch] = useState('');
  const [nicheFilter, setNicheFilter] = useState<string>('ALL');
  const [stageFilter, setStageFilter] = useState<'todos' | LeadStage>('todos');
  const [page, setPage] = useState(1);
  const [modalMode, setModalMode] = useState<'none' | 'single' | 'bulk'>('none');

  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [confirmDeleteMode, setConfirmDeleteMode] = useState<
    null | 'selected' | 'niche' | 'all'
  >(null);
  const [deletingBulk, setDeletingBulk] = useState(false);
  const [normalizingPhones, setNormalizingPhones] = useState(false);
  const [editingPhoneLeadId, setEditingPhoneLeadId] = useState<string | null>(null);
  const [editingPhoneValue, setEditingPhoneValue] = useState('');
  const [savingPhoneId, setSavingPhoneId] = useState<string | null>(null);

  // Single lead state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [singleNiche, setSingleNiche] = useState('');
  const [notes, setNotes] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  // Bulk CSV state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportFeedback, setExportFeedback] = useState('');
  const [selectedFileName, setSelectedFileName] = useState('');
  const [bulkNiche, setBulkNiche] = useState('');
  const [isDraggingCsv, setIsDraggingCsv] = useState(false);
  const [bulkText, setBulkText] = useState(
    'Mariana Costa, 11988887777, Grupo Atlântico, Diretora Comercial\nCarlos Eduardo, 21977776666, TechSul Ltda, Head de Vendas'
  );
  const [bulkResult, setBulkResult] = useState('');

  const nicheSummaries = useMemo(() => {
    const map = new Map<string, { name: string; total: number; novo: number }>();
    for (const lead of leads) {
      const n = getLeadNiche(lead);
      const cur = map.get(n) || { name: n, total: 0, novo: 0 };
      cur.total += 1;
      if (lead.stage === 'novo') cur.novo += 1;
      map.set(n, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [leads]);

  const existingNiches = useMemo(() => nicheSummaries.map((n) => n.name), [nicheSummaries]);

  useEffect(() => {
    if (nicheFilter !== 'ALL' && !existingNiches.includes(nicheFilter)) {
      setNicheFilter('ALL');
    }
  }, [nicheFilter, existingNiches]);

  const leadsInActiveNiche = useMemo(() => {
    if (nicheFilter === 'ALL') return leads;
    return leads.filter((l) => getLeadNiche(l) === nicheFilter);
  }, [leads, nicheFilter]);

  const nonStandardPhoneCount = useMemo(() => {
    let total = 0;
    for (const l of leads) {
      const normalized = normalizePhoneBR(l.phone || '');
      if (!normalized || normalized !== l.phone) {
        total += 1;
      }
    }
    return total;
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leadsInActiveNiche.filter((lead) => {
      if (stageFilter !== 'todos' && lead.stage !== stageFilter) return false;
      if (!q) return true;
      return (
        lead.name.toLowerCase().includes(q) ||
        lead.phone.includes(q) ||
        lead.company.toLowerCase().includes(q) ||
        lead.role.toLowerCase().includes(q) ||
        getLeadNiche(lead).toLowerCase().includes(q)
      );
    });
  }, [leadsInActiveNiche, search, stageFilter]);

  const stageCounts = useMemo(() => {
    const counts = {
      total: leadsInActiveNiche.length,
      novo: 0,
      contatado: 0,
      respondeu: 0,
      qualificado: 0,
    };
    for (const l of leadsInActiveNiche) {
      if (l.stage === 'novo') counts.novo += 1;
      else if (l.stage === 'contatado') counts.contatado += 1;
      else if (l.stage === 'respondeu') counts.respondeu += 1;
      else if (l.stage === 'qualificado') counts.qualificado += 1;
    }
    return counts;
  }, [leadsInActiveNiche]);

  useEffect(() => {
    const validIds = new Set(leads.map((l) => l.id));
    setSelectedLeadIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [leads]);

  useEffect(() => {
    setPage(1);
  }, [search, nicheFilter, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLeads.length / LEADS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedLeads = useMemo(
    () =>
      filteredLeads.slice(
        (safePage - 1) * LEADS_PAGE_SIZE,
        safePage * LEADS_PAGE_SIZE
      ),
    [filteredLeads, safePage]
  );

  const allVisibleSelected =
    paginatedLeads.length > 0 && paginatedLeads.every((l) => selectedLeadIds.has(l.id));

  const isFiltered =
    nicheFilter !== 'ALL' || stageFilter !== 'todos' || search.trim().length > 0;

  useEffect(() => {
    if (!exportMenuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') setExportMenuOpen(false);
    }
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [exportMenuOpen]);

  function handleExportCsv(scope: 'filtered' | 'all') {
    const target = scope === 'filtered' ? filteredLeads : leads;
    if (target.length === 0) return;
    const filename = downloadLeadsCsv(target, scope);
    setExportMenuOpen(false);
    setExportFeedback(`${target.length} lead(s) exportado(s) para ${filename}.`);
    setTimeout(() => setExportFeedback(''), 4500);
  }

  const parsedCsv = useMemo(() => parseLeadsCsv(bulkText), [bulkText]);
  const parsedBulkPreview = parsedCsv.leads;

  async function readCsvFile(file: File) {
    setFormError('');
    setBulkResult('');
    try {
      const content = await file.text();
      const cleanedText = content.replace(/^\uFEFF/, '').trim();
      const preview = parseLeadsCsv(cleanedText);
      const suggested = suggestNicheFromFilename(file.name, preview.leads);
      setSelectedFileName(file.name);
      setBulkText(cleanedText);
      setBulkNiche(suggested);
      setModalMode('bulk');
    } catch {
      setFormError(
        'Não foi possível ler o arquivo selecionado. Verifique se é um .csv ou .txt válido.'
      );
    }
  }

  function handleCsvFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      readCsvFile(file);
    }
    e.target.value = '';
  }

  function handleOpenCsvImport() {
    setFormError('');
    setModalMode('bulk');
    fileInputRef.current?.click();
  }

  function toggleSelectLead(leadId: string) {
    setConfirmDeleteMode(null);
    setSelectedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) next.delete(leadId);
      else next.add(leadId);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setConfirmDeleteMode(null);
    if (allVisibleSelected) {
      setSelectedLeadIds((prev) => {
        const next = new Set(prev);
        for (const l of paginatedLeads) next.delete(l.id);
        return next;
      });
    } else {
      setSelectedLeadIds((prev) => {
        const next = new Set(prev);
        for (const l of paginatedLeads) next.add(l.id);
        return next;
      });
    }
  }

  async function handleConfirmBulkDelete() {
    if (!confirmDeleteMode) return;
    setDeletingBulk(true);
    setFormError('');
    try {
      let deletedCount = 0;
      if (confirmDeleteMode === 'selected') {
        const ids = Array.from(selectedLeadIds);
        deletedCount = await onBulkDeleteLeads({ ids });
        setSelectedLeadIds(new Set());
        setExportFeedback(`${deletedCount} lead(s) selecionado(s) removido(s) da base.`);
      } else if (confirmDeleteMode === 'niche' && nicheFilter !== 'ALL') {
        const targetNiche = nicheFilter;
        deletedCount = await onBulkDeleteLeads({ niche: targetNiche });
        setNicheFilter('ALL');
        setExportFeedback(
          `Base do nicho "${targetNiche}" removida (${deletedCount} lead(s) excluído(s)).`
        );
      } else if (confirmDeleteMode === 'all') {
        deletedCount = await onBulkDeleteLeads({ all: true });
        setNicheFilter('ALL');
        setSelectedLeadIds(new Set());
        setExportFeedback(`Toda a base de leads foi limpa (${deletedCount} lead(s) removido(s)).`);
      }
      setConfirmDeleteMode(null);
      setTimeout(() => setExportFeedback(''), 5000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao remover leads da base.');
    } finally {
      setDeletingBulk(false);
    }
  }

  async function handleSingleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const normalized = normalizePhoneBR(phone);
    if (normalized.length < 10) {
      setFormError('Informe um WhatsApp válido com DDD (mínimo 10 dígitos).');
      return;
    }
    setSaving(true);
    try {
      const savedName = name.trim();
      const targetNiche =
        singleNiche.trim() || (nicheFilter !== 'ALL' ? nicheFilter : 'Geral');
      await onAddLead({
        name: savedName,
        phone: normalized,
        company: company.trim(),
        role: role.trim(),
        notes: notes.trim(),
        niche: targetNiche,
        mapsUrl: mapsUrl.trim(),
      });
      setName('');
      setPhone('');
      setCompany('');
      setRole('');
      setSingleNiche('');
      setNotes('');
      setMapsUrl('');
      setStageFilter('todos');
      setNicheFilter(targetNiche);
      setSearch('');
      setModalMode('none');
      setExportFeedback(`Lead "${savedName}" salvo no nicho "${targetNiche}".`);
      setTimeout(() => setExportFeedback(''), 5000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar lead.');
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    if (parsedBulkPreview.length === 0) {
      setFormError(
        'Nenhum contato com telefone válido encontrado. Use CSV padrão ou exportação do Instant Data Scraper.'
      );
      return;
    }
    const chosenNiche =
      bulkNiche.trim() ||
      (selectedFileName
        ? suggestNicheFromFilename(selectedFileName, parsedBulkPreview)
        : 'Importação CSV');
    if (chosenNiche.length < 2) {
      setFormError('Informe um nome para o nicho deste CSV (mínimo 2 caracteres).');
      return;
    }
    setSaving(true);
    try {
      const count = await onBulkAddLeads(parsedBulkPreview, chosenNiche);
      setStageFilter('todos');
      setNicheFilter(chosenNiche);
      setSearch('');
      setBulkResult(`${count} lead(s) salvos no nicho "${chosenNiche}".`);
      setExportFeedback(`${count} lead(s) importado(s) no nicho "${chosenNiche}".`);
      setTimeout(() => setExportFeedback(''), 6000);
      setTimeout(() => {
        setBulkResult('');
        setSelectedFileName('');
        setBulkNiche('');
        setModalMode('none');
      }, 900);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Falha na importação em lote.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <datalist id="lead-niches-datalist">
        {existingNiches.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      <input
        id="leads-csv-file-input"
        ref={fileInputRef}
        type="file"
        accept=".csv,.txt,text/csv,text/plain"
        onChange={handleCsvFileChange}
        className="sr-only"
        aria-label="Selecionar arquivo CSV de leads"
      />

      <PageHeader
        icon={<Users className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />}
        breadcrumbs={[{ label: 'Operação' }, { label: 'Base de leads' }]}
        title="Base de Leads & Nichos"
        subtitle="Organize contatos importados do Google Maps em pastas por nicho e gerencie o funil."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative" ref={exportMenuRef}>
              <Button
                variant="secondary"
                size="sm"
                disabled={leads.length === 0}
                onClick={() => setExportMenuOpen((prev) => !prev)}
                aria-expanded={exportMenuOpen}
                aria-haspopup="menu"
              >
                <Download className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                <span>Exportar CSV</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#667085]" aria-hidden="true" />
              </Button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-[10px] border border-[#EAECF0] bg-white p-1.5 shadow-lg z-30 dark:border-slate-700 dark:bg-[#111622]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={filteredLeads.length === 0}
                    onClick={() => handleExportCsv('filtered')}
                    className="w-full rounded-[8px] px-3 py-2 text-left hover:bg-[#F9FAFB] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-between gap-2 dark:hover:bg-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#101828] dark:text-white">
                        {isFiltered ? 'Exportar nicho / filtro atual' : 'Exportar visualização atual'}
                      </p>
                      <p className="text-xs text-[#667085] truncate dark:text-slate-400">
                        {nicheFilter !== 'ALL' ? `Nicho: ${nicheFilter}` : 'Visualização atual da tabela'}
                      </p>
                    </div>
                    <Badge variant="blue">{filteredLeads.length}</Badge>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExportCsv('all')}
                    className="w-full rounded-[8px] px-3 py-2 text-left hover:bg-[#F9FAFB] cursor-pointer flex items-center justify-between gap-2 border-t border-[#EAECF0] mt-1 pt-2 dark:border-slate-800 dark:hover:bg-slate-800"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#101828] dark:text-white">
                        Exportar base completa
                      </p>
                      <p className="text-xs text-[#667085] dark:text-slate-400">
                        Todos os nichos cadastrados
                      </p>
                    </div>
                    <Badge variant="gray">{leads.length}</Badge>
                  </button>
                </div>
              )}
            </div>

            <Button variant="secondary" size="sm" onClick={handleOpenCsvImport}>
              <Upload className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Importar CSV</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setFormError('');
                if (modalMode !== 'single' && nicheFilter !== 'ALL') {
                  setSingleNiche(nicheFilter);
                }
                setModalMode(modalMode === 'single' ? 'none' : 'single');
              }}
            >
              <Plus className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
              <span>Novo Lead</span>
            </Button>
          </div>
        }
      />

      <MapsSearch leads={leads} onImport={onBulkAddLeads} />

      {exportFeedback && (
        <Alert
          variant="success"
          action={
            <Button variant="ghost" size="xs" onClick={() => setExportFeedback('')}>
              Fechar
            </Button>
          }
        >
          {exportFeedback}
        </Alert>
      )}

      {onNormalizePhones && nonStandardPhoneCount > 0 && modalMode === 'none' && (
        <Alert
          variant="warning"
          action={
            <Button
              variant="secondary"
              size="xs"
              disabled={normalizingPhones}
              onClick={async () => {
                setNormalizingPhones(true);
                setFormError('');
                try {
                  const res = await onNormalizePhones();
                  setExportFeedback(
                    res.invalidCount > 0
                      ? `${res.fixedCount} número(s) padronizado(s) para 55+DDD. ${res.invalidCount} lead(s) possuem número inválido/incompleto e precisam de revisão manual.`
                      : `${res.fixedCount} número(s) corrigido(s) e padronizado(s) para WhatsApp (55 + DDD).`
                  );
                  setTimeout(() => setExportFeedback(''), 7000);
                } catch (err) {
                  setFormError(err instanceof Error ? err.message : 'Erro ao padronizar números.');
                } finally {
                  setNormalizingPhones(false);
                }
              }}
            >
              {normalizingPhones ? 'Padronizando...' : 'Corrigir números agora'}
            </Button>
          }
        >
          Detectamos <strong className="tabular-nums">{nonStandardPhoneCount}</strong> lead(s) com telefone fora do padrão WhatsApp (55 + DDD).
        </Alert>
      )}

      {/* Unified 5-Cell Hairline Telemetry Ribbon */}
      {leadsInActiveNiche.length > 0 && (
        <Card padding="none" className="overflow-hidden">
          <div className="grid grid-cols-2 divide-y divide-[#EAECF0] sm:grid-cols-5 sm:divide-x sm:divide-y-0 dark:divide-slate-800">
            {[
              {
                id: 'todos' as const,
                label: nicheFilter === 'ALL' ? 'Total na base' : `Nicho: ${nicheFilter}`,
                count: stageCounts.total,
                toneClass: 'text-[#101828] dark:text-white',
              },
              {
                id: 'novo' as const,
                label: 'Novos',
                count: stageCounts.novo,
                toneClass: 'text-[#2563EB] dark:text-blue-400',
              },
              {
                id: 'contatado' as const,
                label: 'Contatados',
                count: stageCounts.contatado,
                toneClass: 'text-[#475467] dark:text-slate-300',
              },
              {
                id: 'respondeu' as const,
                label: 'Responderam',
                count: stageCounts.respondeu,
                toneClass: 'text-[#16A36A] dark:text-emerald-400',
              },
              {
                id: 'qualificado' as const,
                label: 'Qualificados',
                count: stageCounts.qualificado,
                toneClass: 'text-[#7C3AED] dark:text-violet-400',
              },
            ].map((item) => {
              const active = stageFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStageFilter(item.id)}
                  className={`px-4 py-3.5 text-left transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'border-b-[#16A36A] bg-[#ECFDF5]/70 dark:border-b-emerald-400 dark:bg-[#16A36A]/15'
                      : 'border-b-transparent hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40'
                  }`}
                >
                  <p
                    className={`text-[11px] font-semibold uppercase tracking-wider truncate ${
                      active
                        ? 'text-[#166534] dark:text-emerald-300'
                        : 'text-[#667085] dark:text-slate-400'
                    }`}
                  >
                    {item.label}
                  </p>
                  <p className={`mt-1 text-2xl font-bold font-display tabular-nums ${item.toneClass}`}>
                    {item.count}
                  </p>
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {onNavigate && stageCounts.novo > 0 && modalMode === 'none' && (
        <Alert
          variant="info"
          action={
            <Button variant="secondary" size="xs" onClick={() => onNavigate('campaigns')}>
              <span>Criar campanha</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          }
        >
          Você tem <strong className="tabular-nums">{stageCounts.novo}</strong> lead(s) novo(s)
          {nicheFilter !== 'ALL' ? ` no nicho "${nicheFilter}"` : ''} pronto(s) para o primeiro contato.
        </Alert>
      )}

      {/* Add Single Lead Form */}
      {modalMode === 'single' && (
        <Card>
          <CardBody>
            <form onSubmit={handleSingleSubmit} className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#EAECF0] pb-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                  Adicionar contato individual
                </h3>
                <Button variant="ghost" size="xs" onClick={() => setModalMode('none')}>
                  Fechar
                </Button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <Input
                  id="lead-name"
                  label="Nome completo"
                  type="text"
                  required
                  placeholder="Ex: João Almeida"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  id="lead-phone"
                  label="WhatsApp (com DDD)"
                  type="text"
                  required
                  placeholder="11999998888"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="font-mono"
                />
                <Input
                  id="lead-company"
                  label="Empresa"
                  type="text"
                  placeholder="Ex: Construtora Alfa"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
                <Input
                  id="lead-niche"
                  label="Nicho / Base"
                  type="text"
                  list="lead-niches-datalist"
                  placeholder="Ex: Dentistas SP"
                  value={singleNiche}
                  onChange={(e) => setSingleNiche(e.target.value)}
                />
                <Input
                  id="lead-role"
                  label="Cargo / Segmento"
                  type="text"
                  placeholder="Ex: Sócio-Diretor"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  id="lead-maps"
                  label="Link do Google Maps (opcional)"
                  type="url"
                  placeholder="https://www.google.com/maps/place/..."
                  value={mapsUrl}
                  onChange={(e) => setMapsUrl(e.target.value)}
                />
                <Input
                  id="lead-notes"
                  label="Observações de abordagem (opcional)"
                  type="text"
                  placeholder="Origem do lead, segmento ou dor principal..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              {formError && <Alert variant="error">{formError}</Alert>}

              <div className="flex justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setModalMode('none')}>
                  Cancelar
                </Button>
                <Button type="submit" variant="primary" size="sm" disabled={saving}>
                  {saving ? 'Salvando...' : 'Salvar Lead'}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Bulk CSV Import Form */}
      {modalMode === 'bulk' && (
        <Card>
          <CardBody>
            <form onSubmit={handleBulkSubmit} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAECF0] pb-3 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-semibold text-[#101828] dark:text-white">
                    Importar CSV em base separada por nicho
                  </h3>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Formato detectado:{' '}
                    <strong className="font-semibold text-[#101828] dark:text-white">
                      {parsedCsv.format === 'instant_data_scraper'
                        ? 'Instant Data Scraper (Google Maps: Link Maps + Empresa + Telefone)'
                        : 'CSV Padrão (Nome, WhatsApp, Empresa, Cargo)'}
                    </strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Badge variant="green">
                    {parsedBulkPreview.length} contato(s) válido(s)
                  </Badge>
                  {parsedCsv.skippedWithoutPhone > 0 && (
                    <Badge variant="amber">
                      {parsedCsv.skippedWithoutPhone} linha(s) sem telefone
                    </Badge>
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={saving || parsedBulkPreview.length === 0}
                  >
                    {saving
                      ? 'Salvando...'
                      : `Salvar ${parsedBulkPreview.length} Lead(s)`}
                  </Button>
                </div>
              </div>

              <div className="rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-center dark:border-slate-800 dark:bg-[#0E131D]">
                <div className="md:col-span-5 space-y-1">
                  <label
                    htmlFor="bulk-niche"
                    className="block text-xs font-semibold text-[#101828] dark:text-white"
                  >
                    Nome do nicho específico deste CSV
                  </label>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Cada CSV fica agrupado em sua pasta para filtrar, disparar ou remover facilmente.
                  </p>
                </div>
                <div className="md:col-span-7 space-y-2">
                  <Input
                    id="bulk-niche"
                    type="text"
                    required
                    list="lead-niches-datalist"
                    value={bulkNiche}
                    onChange={(e) => setBulkNiche(e.target.value)}
                    placeholder="Ex: Clínicas Odontológicas Curitiba, Barbearias SP..."
                  />
                  {existingNiches.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="text-[#667085] dark:text-slate-400">Existentes:</span>
                      {existingNiches.slice(0, 6).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setBulkNiche(n)}
                          className="rounded-[6px] border border-[#EAECF0] bg-white px-2.5 py-0.5 text-xs font-medium text-[#475467] hover:border-[#16A36A] hover:text-[#166534] cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingCsv(true);
                }}
                onDragLeave={() => setIsDraggingCsv(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingCsv(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) {
                    readCsvFile(file);
                  }
                }}
                className={`flex flex-wrap items-center justify-between gap-4 rounded-[10px] border border-dashed p-4 transition-colors duration-150 ${
                  isDraggingCsv
                    ? 'border-[#16A36A] bg-[#ECFDF5]/60 dark:bg-[#16A36A]/10'
                    : 'border-[#D0D5DD] bg-[#F9FAFB] dark:border-slate-700 dark:bg-[#0E131D]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 items-center justify-center rounded-[8px] bg-[#ECFDF5] text-[#166534] shrink-0 dark:bg-[#16A36A]/20 dark:text-emerald-300">
                    <FileSpreadsheet className="h-[18px] w-[18px] stroke-[1.75]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#101828] truncate dark:text-white">
                      {selectedFileName
                        ? `Arquivo carregado: ${selectedFileName}`
                        : 'Arraste o CSV do Instant Data Scraper aqui ou clique para selecionar'}
                    </p>
                    <p className="text-xs text-[#667085] dark:text-slate-400">
                      Preenche automaticamente o nome do nicho a partir do arquivo CSV e extrai empresa, telefone e Maps.
                    </p>
                  </div>
                </div>

                <label
                  htmlFor="leads-csv-file-input"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-[10px] border border-[#EAECF0] bg-white px-3 text-xs font-semibold text-[#101828] hover:bg-[#F9FAFB] transition-colors cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{selectedFileName ? 'Trocar .CSV' : 'Escolher .CSV'}</span>
                </label>
              </div>

              {parsedBulkPreview.length > 0 && (
                <div className="rounded-[10px] border border-[#EAECF0] overflow-hidden bg-white dark:border-slate-800 dark:bg-[#111622]">
                  <div className="bg-[#F9FAFB] border-b border-[#EAECF0] px-3.5 py-2 flex items-center justify-between dark:border-slate-800 dark:bg-[#0E131D]">
                    <span className="text-xs font-semibold text-[#101828] tabular-nums dark:text-white">
                      Pré-visualização ({Math.min(parsedBulkPreview.length, 8)} de{' '}
                      {parsedBulkPreview.length})
                    </span>
                    <Badge variant="blue">
                      Nicho: {bulkNiche.trim() || 'Automático'}
                    </Badge>
                  </div>
                  <div className="max-h-52 overflow-y-auto overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[#475467] font-semibold dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-300">
                          <th className="px-3 py-2">Empresa / Cliente</th>
                          <th className="px-3 py-2">Número</th>
                          <th className="px-3 py-2">Maps do Cliente</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAECF0] dark:divide-slate-800">
                        {parsedBulkPreview.slice(0, 8).map((item, idx) => (
                          <tr key={idx} className="hover:bg-[#F9FAFB] dark:hover:bg-slate-800/40">
                            <td className="px-3 py-2 font-semibold text-[#101828] max-w-[260px] truncate dark:text-white">
                              {item.company || item.name}
                              {item.role && (
                                <span className="block text-xs font-normal text-[#667085] dark:text-slate-400">
                                  {item.role}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-[#475467] whitespace-nowrap dark:text-slate-300">
                              {formatPhoneDisplay(item.phone)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {item.mapsUrl ? (
                                <a
                                  href={item.mapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-medium dark:text-blue-400"
                                >
                                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Abrir no Maps</span>
                                </a>
                              ) : (
                                <span className="text-[#98A2B3]">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <Textarea
                id="bulk-csv-text"
                label="Conteúdo bruto do CSV (editável)"
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                className="font-mono text-xs"
              />

              {formError && <Alert variant="error">{formError}</Alert>}
              {bulkResult && <Alert variant="success">{bulkResult}</Alert>}

              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelectedFileName('');
                    setBulkNiche('');
                    setModalMode('none');
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={saving || parsedBulkPreview.length === 0}
                >
                  {saving ? 'Importando...' : `Importar ${parsedBulkPreview.length} Lead(s)`}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Main Asymmetric Workspace: Left Folder Rail (3 cols) + Right Spreadsheet Table (9 cols) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left Niche Folder Rail */}
        {leads.length > 0 && (
          <div className="space-y-4 lg:col-span-3">
            <Card padding="none" className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#EAECF0] bg-[#F9FAFB] px-4 py-3 dark:border-slate-800 dark:bg-[#0E131D]">
                <div className="flex items-center gap-1.5">
                  <FolderOpen className="h-3.5 w-3.5 text-[#16A36A]" aria-hidden="true" />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#667085] dark:text-slate-400">
                    Pastas de Nicho ({nicheSummaries.length})
                  </span>
                </div>
              </div>

              <div className="divide-y divide-[#EAECF0] max-h-[340px] overflow-y-auto dark:divide-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setNicheFilter('ALL');
                    setConfirmDeleteMode(null);
                    setSelectedLeadIds(new Set());
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition-colors border-l-2 ${
                    nicheFilter === 'ALL'
                      ? 'border-l-[#16A36A] bg-[#ECFDF5]/70 text-[#101828] font-semibold dark:border-l-emerald-400 dark:bg-[#16A36A]/10 dark:text-white'
                      : 'border-l-transparent font-medium text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-300 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Todos os Nichos</span>
                  </span>
                  <span className="font-mono text-[11px] tabular-nums opacity-80">
                    {leads.length}
                  </span>
                </button>

                {nicheSummaries.map((niche) => {
                  const active = nicheFilter === niche.name;
                  return (
                    <button
                      key={niche.name}
                      type="button"
                      onClick={() => {
                        setNicheFilter(niche.name);
                        setConfirmDeleteMode(null);
                        setSelectedLeadIds(new Set());
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition-colors border-l-2 ${
                        active
                          ? 'border-l-[#16A36A] bg-[#ECFDF5]/70 text-[#101828] font-semibold dark:border-l-emerald-400 dark:bg-[#16A36A]/10 dark:text-white'
                          : 'border-l-transparent font-medium text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-300 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <span className="truncate">{niche.name}</span>
                      <span className="font-mono text-[11px] tabular-nums opacity-80 shrink-0">
                        {niche.total}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Base Maintenance Footer */}
              <div className="border-t border-[#EAECF0] bg-[#F9FAFB] p-3 dark:border-slate-800 dark:bg-[#0E131D]">
                {nicheFilter !== 'ALL' ? (
                  confirmDeleteMode === 'niche' ? (
                    <div className="space-y-2 rounded-[8px] border border-[#FECACA] bg-[#FEE2E2]/60 p-2.5 text-xs dark:border-red-900/60 dark:bg-red-950/50">
                      <p className="font-semibold text-[#B91C1C] dark:text-red-300">
                        Remover {leadsInActiveNiche.length} lead(s) de &quot;{nicheFilter}&quot;?
                      </p>
                      <div className="flex gap-1.5">
                        <Button
                          variant="danger"
                          size="xs"
                          disabled={deletingBulk}
                          onClick={handleConfirmBulkDelete}
                          className="flex-1"
                        >
                          {deletingBulk ? 'Removendo...' : 'Confirmar'}
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => setConfirmDeleteMode(null)}
                        >
                          Cancelar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => setConfirmDeleteMode('niche')}
                      className="w-full text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Excluir nicho ({leadsInActiveNiche.length})</span>
                    </Button>
                  )
                ) : confirmDeleteMode === 'all' ? (
                  <div className="space-y-2 rounded-[8px] border border-[#FECACA] bg-[#FEE2E2]/60 p-2.5 text-xs dark:border-red-900/60 dark:bg-red-950/50">
                    <p className="font-semibold text-[#B91C1C] dark:text-red-300">
                      Apagar toda a base ({leads.length} leads)?
                    </p>
                    <div className="flex gap-1.5">
                      <Button
                        variant="danger"
                        size="xs"
                        disabled={deletingBulk}
                        onClick={handleConfirmBulkDelete}
                        className="flex-1"
                      >
                        {deletingBulk ? 'Limpando...' : 'Confirmar'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => setConfirmDeleteMode(null)}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setConfirmDeleteMode('all')}
                    className="w-full text-[#DC2626]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Limpar toda a base ({leads.length})</span>
                  </Button>
                )}
              </div>
            </Card>
          </div>
        )}

        {/* Right Main Spreadsheet Area */}
        <div className={`space-y-4 ${leads.length > 0 ? 'lg:col-span-9' : 'lg:col-span-12'}`}>
          {/* Stage Tabs & Search Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <Tabs
              variant="segmented"
              value={stageFilter}
              onChange={(v) => setStageFilter(v as 'todos' | LeadStage)}
              items={STAGE_FILTERS.map((f) => ({ id: f.id, label: f.label }))}
            />

            <div className="relative w-full md:w-72">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, telefone, nicho..."
                className="pl-9"
              />
            </div>
          </div>

          {/* Bulk Selected Bar */}
          {selectedLeadIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#86EFAC] bg-[#ECFDF5] px-4 py-2.5 text-xs dark:border-emerald-700/60 dark:bg-[#16A36A]/15">
              <span className="font-semibold text-[#166534] tabular-nums dark:text-emerald-300">
                {selectedLeadIds.size} lead(s) selecionado(s)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {confirmDeleteMode === 'selected' ? (
                  <>
                    <Button
                      variant="danger"
                      size="xs"
                      disabled={deletingBulk}
                      onClick={handleConfirmBulkDelete}
                    >
                      {deletingBulk ? 'Excluindo...' : `Excluir ${selectedLeadIds.size} selecionado(s)`}
                    </Button>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => setConfirmDeleteMode(null)}
                    >
                      Cancelar
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => setConfirmDeleteMode('selected')}
                      className="text-[#DC2626]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Excluir selecionados</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => setSelectedLeadIds(new Set())}
                    >
                      Limpar seleção
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Spreadsheet Table */}
          {filteredLeads.length === 0 ? (
            <Card padding="none" className="overflow-hidden">
              <EmptyState
                icon={<Users className="h-6 w-6" aria-hidden="true" />}
                title={leads.length === 0 ? 'Sua base de leads está vazia' : 'Nenhum lead encontrado'}
                description={
                  leads.length === 0
                    ? 'Adicione um contato ou importe planilhas CSV separadas por nicho para começar.'
                    : 'Tente ajustar o nicho, o termo de busca ou o filtro de estágio.'
                }
                action={
                  leads.length === 0 ? (
                    <Button variant="primary" onClick={handleOpenCsvImport}>
                      <Upload className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
                      <span>Importar CSV por Nicho</span>
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow className="hover:bg-transparent dark:hover:bg-transparent">
                    <Th className="pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos os leads visíveis"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="rounded border-[#D0D5DD] accent-[#16A36A] cursor-pointer"
                      />
                    </Th>
                    <Th>Empresa / Contato</Th>
                    <Th>Nicho</Th>
                    <Th>WhatsApp</Th>
                    <Th>Segmento &amp; Maps</Th>
                    <Th>Estágio</Th>
                    <Th className="text-right">Ação</Th>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {paginatedLeads.map((lead) => {
                    const checked = selectedLeadIds.has(lead.id);
                    const leadNiche = getLeadNiche(lead);
                    return (
                      <TableRow
                        key={lead.id}
                        className={checked ? 'bg-[#ECFDF5]/60 dark:bg-[#16A36A]/10' : ''}
                      >
                        <Td className="pl-4 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Selecionar ${lead.name}`}
                            checked={checked}
                            onChange={() => toggleSelectLead(lead.id)}
                            className="rounded border-[#D0D5DD] accent-[#16A36A] cursor-pointer"
                          />
                        </Td>
                        <Td>
                          <p className="font-semibold text-[#101828] dark:text-white">
                            {lead.name}
                          </p>
                          {lead.company && lead.company !== lead.name && (
                            <p className="text-xs text-[#475467] dark:text-slate-300">
                              {lead.company}
                            </p>
                          )}
                          {lead.notes && (
                            <p className="text-xs text-[#667085] truncate max-w-[240px] dark:text-slate-400">
                              {lead.notes}
                            </p>
                          )}
                        </Td>
                        <Td>
                          <button
                            type="button"
                            onClick={() => setNicheFilter(leadNiche)}
                            className="inline-flex items-center rounded-[6px] border border-[#EAECF0] bg-[#F9FAFB] px-2 py-0.5 text-xs font-medium text-[#475467] hover:border-[#16A36A] hover:text-[#166534] cursor-pointer whitespace-nowrap transition-colors duration-150 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {leadNiche}
                          </button>
                        </Td>
                        <Td className="font-mono text-xs text-[#101828] whitespace-nowrap dark:text-slate-200">
                          {editingPhoneLeadId === lead.id && onUpdatePhone ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={editingPhoneValue}
                                onChange={(e) => setEditingPhoneValue(e.target.value)}
                                placeholder="5511999998888"
                                className="h-7 w-36 rounded-[6px] border border-[#D0D5DD] bg-white px-2 font-mono text-xs text-[#101828] focus:border-[#16A36A] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                              />
                              <button
                                type="button"
                                disabled={savingPhoneId === lead.id}
                                onClick={async () => {
                                  setSavingPhoneId(lead.id);
                                  setFormError('');
                                  try {
                                    await onUpdatePhone(lead, editingPhoneValue);
                                    setEditingPhoneLeadId(null);
                                    setExportFeedback('Número do lead atualizado com sucesso.');
                                    setTimeout(() => setExportFeedback(''), 4000);
                                  } catch (err) {
                                    setFormError(
                                      err instanceof Error ? err.message : 'Telefone inválido.'
                                    );
                                  } finally {
                                    setSavingPhoneId(null);
                                  }
                                }}
                                aria-label="Salvar telefone"
                                className="rounded p-1 text-[#16A36A] hover:bg-[#ECFDF5] dark:hover:bg-emerald-950/40"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingPhoneLeadId(null)}
                                aria-label="Cancelar edição de telefone"
                                className="rounded p-1 text-[#667085] hover:bg-[#F2F4F7] dark:hover:bg-slate-800"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <span
                                className={
                                  !normalizePhoneBR(lead.phone || '')
                                    ? 'text-[#DC2626] dark:text-red-400'
                                    : ''
                                }
                              >
                                {formatPhoneDisplay(lead.phone)}
                              </span>
                              {onUpdatePhone && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPhoneLeadId(lead.id);
                                    setEditingPhoneValue(lead.phone || '');
                                  }}
                                  aria-label={`Editar telefone de ${lead.name}`}
                                  className="rounded p-0.5 text-[#98A2B3] hover:text-[#101828] dark:hover:text-white"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </Td>
                        <Td>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {lead.role && (
                              <span className="text-[#475467] dark:text-slate-300">
                                {lead.role}
                              </span>
                            )}
                            {lead.mapsUrl && (
                              <a
                                href={lead.mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[#2563EB] hover:underline font-medium whitespace-nowrap dark:text-blue-400"
                              >
                                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Maps</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            )}
                            {!lead.role && !lead.mapsUrl && (
                              <span className="text-[#98A2B3]">—</span>
                            )}
                          </div>
                        </Td>
                        <Td>
                          <select
                            aria-label={`Alterar estágio de ${lead.name}`}
                            value={lead.stage}
                            onChange={(e) => onUpdateStage(lead, e.target.value as LeadStage)}
                            className={`rounded-[6px] border px-2.5 py-1 text-xs font-semibold focus:outline-none cursor-pointer ${
                              STAGE_SELECT_STYLES[lead.stage]
                            }`}
                          >
                            {(Object.keys(STAGE_LABELS) as LeadStage[]).map((st) => (
                              <option key={st} value={st}>
                                {STAGE_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </Td>
                        <Td className="text-right">
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => onDeleteLead(lead)}
                            aria-label={`Excluir ${lead.name}`}
                            className="text-[#667085] hover:text-[#DC2626]"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </Td>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filteredLeads.length}
                pageSize={LEADS_PAGE_SIZE}
                onPageChange={setPage}
              />
            </TableContainer>
          )}
        </div>
      </div>
    </div>
  );
}
