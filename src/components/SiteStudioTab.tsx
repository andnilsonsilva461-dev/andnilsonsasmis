import { FreeMapsSearch } from './FreeMapsSearch';
import { MapsKeySettings } from './MapsKeySettings';
/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Laptop,
  Loader2,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Settings2,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { apiFetch } from '../lib/apiClient';
import { formatPhoneDisplay, mapsPhoneBR, normalizePhoneBR } from '../lib/spintax';
import type {
  AIAgent,
  Lead,
  SitePixCharge,
  SiteProject,
  SiteProjectStatus,
  SiteStudioConfig,
  SiteStudioMetrics,
  SiteTemplateKey,
  WhatsAppInstance,
  WorkspaceTab,
} from '../types';
import { Alert, Button, Card, CardBody, CardHeader, Input, KpiCard, PageHeader, Select, Tabs, Textarea } from './ui';

const GOOGLE_MAPS_API_KEY: string = ''; // Free search uses Maps URLs only.
const GMP_ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

interface SiteStudioTabProps {
  instances: WhatsAppInstance[];
  leads: Lead[];
  aiAgents: AIAgent[];
  isEscala: boolean;
  onRefreshBootstrap: () => Promise<void>;
  onNavigate: (tab: WorkspaceTab) => void;
}

type StudioSubTab = 'overview' | 'prospect' | 'factory' | 'settings';

interface ProspectedCandidate {
  name: string;
  phone: string;
  rawPhone?: string;
  address: string;
  currentWebsite: string;
  hasWebsite: boolean;
  sourceUrl: string;
  notes: string;
  lat?: number;
  lng?: number;
  rating?: number;
  userRatingCount?: number;
  selected?: boolean;
}

function classifyNormalizedPhone(digits: string): 'mobile' | 'landline' | 'other' | 'none' {
  if (!digits) return 'none';
  if (/^55\d{2}9\d{8}$/.test(digits)) return 'mobile';
  if (/^55\d{2}[2-5]\d{7}$/.test(digits)) return 'landline';
  return digits.length >= 10 ? 'other' : 'none';
}

function GooglePlacesBridge({
  placesRef,
}: {
  placesRef: MutableRefObject<google.maps.PlacesLibrary | null>;
}) {
  const placesLib = useMapsLibrary('places');
  useEffect(() => {
    placesRef.current = placesLib ?? null;
  }, [placesLib, placesRef]);
  return null;
}

function GoogleProspectMap({
  candidates,
  activeIdx,
  onSelectIdx,
}: {
  candidates: ProspectedCandidate[];
  activeIdx: number | null;
  onSelectIdx: (idx: number | null) => void;
}) {
  const mapped = useMemo(
    () =>
      candidates
        .map((c, idx) => ({ ...c, idx }))
        .filter((c) => typeof c.lat === 'number' && typeof c.lng === 'number'),
    [candidates]
  );

  if (mapped.length === 0) return null;

  const first = mapped[0];
  const defaultCenter = { lat: first.lat as number, lng: first.lng as number };
  const mapResetKey = `${mapped.length}:${defaultCenter.lat.toFixed(4)}:${defaultCenter.lng.toFixed(4)}`;
  const activeItem =
    activeIdx !== null ? mapped.find((m) => m.idx === activeIdx) || null : null;

  return (
    <div className="h-[300px] w-full overflow-hidden rounded-[8px] border border-[#EAECF0] dark:border-slate-800">
      <GoogleMap
        key={mapResetKey}
        mapId="DEMO_MAP_ID"
        internalUsageAttributionIds={[GMP_ATTRIBUTION_ID]}
        defaultCenter={defaultCenter}
        defaultZoom={12}
        gestureHandling="cooperative"
        mapTypeControl={false}
        streetViewControl={false}
        className="h-full w-full"
      >
        {mapped.map((cand) => {
          const kind = classifyNormalizedPhone(cand.phone);
          const bg =
            kind === 'mobile'
              ? '#16A36A'
              : kind === 'landline'
                ? '#D97706'
                : '#64748B';
          const border =
            kind === 'mobile'
              ? '#14532D'
              : kind === 'landline'
                ? '#92400E'
                : '#334155';
          return (
            <AdvancedMarker
              key={`${cand.name}-${cand.idx}`}
              position={{ lat: cand.lat as number, lng: cand.lng as number }}
              title={cand.name}
              onClick={() => onSelectIdx(cand.idx)}
            >
              <Pin background={bg} borderColor={border} glyphColor="#FFFFFF" />
            </AdvancedMarker>
          );
        })}

        {activeItem && (
          <InfoWindow
            position={{ lat: activeItem.lat as number, lng: activeItem.lng as number }}
            onCloseClick={() => onSelectIdx(null)}
          >
            <div className="max-w-[230px] space-y-1 p-0.5 text-xs text-[#101828]">
              <p className="font-semibold leading-snug">{activeItem.name}</p>
              <p className="font-mono text-[11px] font-medium text-[#15803D]">
                {activeItem.phone
                  ? formatPhoneDisplay(activeItem.phone)
                  : activeItem.rawPhone
                    ? `Sem WhatsApp (${activeItem.rawPhone})`
                    : 'Sem telefone no Google Maps'}
              </p>
              {activeItem.rating !== undefined && (
                <p className="text-[11px] text-[#475467]">
                  Avaliação: {activeItem.rating.toFixed(1)}
                  {activeItem.userRatingCount ? ` (${activeItem.userRatingCount})` : ''}
                </p>
              )}
              <p className="text-[11px] text-[#667085]">{activeItem.address}</p>
              {activeItem.sourceUrl && (
                <a
                  href={activeItem.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block pt-0.5 text-[11px] font-medium text-[#16A36A] underline"
                >
                  Abrir ficha no Google Maps
                </a>
              )}
            </div>
          </InfoWindow>
        )}
      </GoogleMap>
    </div>
  );
}

const QUICK_NICHES = [
  'Barbearias',
  'Cabeleireiros',
  'Clínicas Odontológicas',
  'Advocacia',
  'Delivery e Restaurantes',
  'Farmácias',
  'Clínicas de Estética',
];

const STATUS_LABELS: Record<SiteProjectStatus, { label: string; colorClass: string }> = {
  rascunho: { label: 'Rascunho', colorClass: 'text-[#667085] dark:text-slate-400' },
  previa_gerada: { label: 'Prévia pronta', colorClass: 'text-[#2563EB] dark:text-blue-400' },
  abordado: { label: 'Abordado', colorClass: 'text-[#7C3AED] dark:text-violet-400' },
  interessado: { label: 'Interessado', colorClass: 'text-[#D97706] dark:text-amber-400' },
  aguardando_pix: { label: 'Aguardando Pix', colorClass: 'text-[#B45309] dark:text-amber-300' },
  pago: { label: 'Pix Pago', colorClass: 'text-[#15803D] dark:text-emerald-400' },
  entregue: { label: 'Entregue', colorClass: 'text-[#16A36A] dark:text-emerald-400' },
};

const TEMPLATE_OPTIONS: Array<{ value: SiteTemplateKey; label: string }> = [
  { value: 'barbearia_estetica', label: 'Barbearia & Estética (Escuro Premium)' },
  { value: 'clinica_saude', label: 'Clínica & Saúde (Claro Confiável)' },
  { value: 'advocacia_servicos', label: 'Advocacia & Consultoria (Executivo)' },
  { value: 'delivery_local', label: 'Delivery & Gastronomia (Conversão Rápida)' },
  { value: 'negocio_local', label: 'Negócio Local (Versátil)' },
];

function formatBrl(val: number): string {
  return `R$ ${Number(val || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function SiteStudioTab({
  instances,
  leads,
  aiAgents,
  isEscala,
  onRefreshBootstrap,
  onNavigate,
}: SiteStudioTabProps) {
  const [subTab, setSubTab] = useState<StudioSubTab>('overview');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(
    null
  );

  const [config, setConfig] = useState<SiteStudioConfig | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [projects, setProjects] = useState<SiteProject[]>([]);
  const [charges, setCharges] = useState<SitePixCharge[]>([]);
  const [metrics, setMetrics] = useState<SiteStudioMetrics>({
    todayBrl: 0,
    yesterdayBrl: 0,
    last7DaysBrl: 0,
    last30DaysBrl: 0,
    totalBrl: 0,
    paidCount: 0,
    pendingCount: 0,
    totalProjects: 0,
    previewsReadyCount: 0,
    deliveredCount: 0,
  });

  // Prospecting state
  const placesLibRef = useRef<google.maps.PlacesLibrary | null>(null);
  const [prospectNiche, setProspectNiche] = useState('Barbearias');
  const [prospectCity, setProspectCity] = useState('São Paulo');
  const [prospectLimit, setProspectLimit] = useState(15);
  const [candidates, setCandidates] = useState<ProspectedCandidate[]>([]);
  const [citations, setCitations] = useState<string[]>([]);
  const [activeMapIdx, setActiveMapIdx] = useState<number | null>(null);
  const [prospectSourceLabel, setProspectSourceLabel] = useState<string>('');
  const [crmImportNiche, setCrmImportNiche] = useState('todos');

  // Manual project state
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualNiche, setManualNiche] = useState('Barbearias');
  const [manualCity, setManualCity] = useState('');

  // Factory state
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [iframeNonce, setIframeNonce] = useState(1);

  // Selected project editor fields
  const [editHeadline, setEditHeadline] = useState('');
  const [editSubheadline, setEditSubheadline] = useState('');
  const [editCtaText, setEditCtaText] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNiche, setEditNiche] = useState('');

  // Reduz a foto no navegador e guarda junto com o site (não precisa de link).
  async function handlePhotoFiles(files: FileList | null) {
    if (!files?.length) return;
    try {
      const urls = await Promise.all(
        Array.from(files).map(async (file) => {
          const img = await createImageBitmap(file);
          const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/jpeg', 0.78);
        })
      );
      setEditPhotos((prev) => [...prev.split('\n').filter(Boolean), ...urls].slice(0, 8).join('\n'));
    } catch {
      setFeedback({ type: 'error', message: 'Não consegui ler a foto. Use JPG, PNG ou WebP.' });
    }
  }
  const [editLogoUrl, setEditLogoUrl] = useState('');
  const [editPhotos, setEditPhotos] = useState('');
  const [editServices, setEditServices] = useState('');
  const [editDifferential, setEditDifferential] = useState('');
  const [editPriceBrl, setEditPriceBrl] = useState('497');
  const [editBrandColor, setEditBrandColor] = useState('#16A36A');
  const [editTemplateKey, setEditTemplateKey] = useState<SiteTemplateKey>('negocio_local');
  const [waMessageDraft, setWaMessageDraft] = useState('');
  const [waInstanceId, setWaInstanceId] = useState('');

  // Active Pix Modal/Box inside Factory
  const [activePixResult, setActivePixResult] = useState<{
    charge: SitePixCharge;
    qrDataUrl: string;
    checkoutUrl: string;
  } | null>(null);

  // Campaign Launcher panel
  const [showCampaignBox, setShowCampaignBox] = useState(false);
  const [campName, setCampName] = useState('');
  const [campInstanceId, setCampInstanceId] = useState('');
  const [campAgentId, setCampAgentId] = useState('');
  const [campNiche, setCampNiche] = useState('todos');
  const [campMode, setCampMode] = useState<'real' | 'simulacao'>('real');
  const [campTemplate, setCampTemplate] = useState(
    '{Olá|Oi} {{nome}}, tudo bem? Analisei a presença digital da {{empresa}} e preparei uma prévia exclusiva de site para vocês: {{site_preview_url}} — Posso te mostrar como funciona para atrair mais clientes aí na cidade?'
  );

  // Settings form state
  const [pixKeyType, setPixKeyType] = useState<SiteStudioConfig['pixKeyType']>('cpf');
  const [pixKey, setPixKey] = useState('');
  const [pixBeneficiaryName, setPixBeneficiaryName] = useState('');
  const [pixCity, setPixCity] = useState('SAO PAULO');
  const [defaultPriceBrl, setDefaultPriceBrl] = useState('497');
  const [gatewayProvider, setGatewayProvider] =
    useState<SiteStudioConfig['gatewayProvider']>('pix_estatico_manual');
  const [newWebhookToken, setNewWebhookToken] = useState('');
  const [newGatewayAccessToken, setNewGatewayAccessToken] = useState('');
  const [defaultInstanceId, setDefaultInstanceId] = useState('');
  const [defaultAgentId, setDefaultAgentId] = useState('');
  const [dailyProspectLimit, setDailyProspectLimit] = useState('30');
  const [autoDeliverOnPix, setAutoDeliverOnPix] = useState(true);
  const [deliveryTemplate, setDeliveryTemplate] = useState('');

  const [copiedId, setCopiedId] = useState('');

  const copyText = useCallback((id: string, value: string) => {
    if (!value) return;
    navigator.clipboard
      .writeText(value)
      .then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId((prev) => (prev === id ? '' : prev)), 2000);
      })
      .catch(() => {});
  }, []);

  const loadState = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        ok: boolean;
        config: SiteStudioConfig;
        webhookUrl: string;
        projects: SiteProject[];
        charges: SitePixCharge[];
        metrics: SiteStudioMetrics;
      }>('/api/saas/site-studio/state');
      setConfig(data.config);
      setWebhookUrl(data.webhookUrl || '');
      setProjects(data.projects || []);
      setCharges(data.charges || []);
      setMetrics(data.metrics);

      // Sync settings form
      setPixKeyType(data.config.pixKeyType);
      setPixKey(data.config.pixKey);
      setPixBeneficiaryName(data.config.pixBeneficiaryName);
      setPixCity(data.config.pixCity);
      setDefaultPriceBrl(String(data.config.defaultPriceBrl || 497));
      setGatewayProvider(data.config.gatewayProvider);
      setDefaultInstanceId(data.config.defaultInstanceId || '');
      setDefaultAgentId(data.config.defaultAgentId || '');
      setDailyProspectLimit(String(data.config.dailyProspectLimit || 30));
      setAutoDeliverOnPix(Boolean(data.config.autoDeliverOnPix));
      setDeliveryTemplate(data.config.deliveryMessageTemplate || '');

      if (data.projects.length > 0) {
        setSelectedProjectId((prev) =>
          prev && data.projects.some((p) => p.id === prev) ? prev : data.projects[0].id
        );
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao carregar Site com IA.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const connectedInstances = useMemo(
    () => instances.filter((i) => i.status === 'connected' && !i.pausedManually),
    [instances]
  );

  useEffect(() => {
    if (!waInstanceId && (defaultInstanceId || connectedInstances[0]?.id)) {
      setWaInstanceId(defaultInstanceId || connectedInstances[0]?.id || '');
    }
    if (!campInstanceId && (defaultInstanceId || connectedInstances[0]?.id || instances[0]?.id)) {
      setCampInstanceId(defaultInstanceId || connectedInstances[0]?.id || instances[0]?.id || '');
    }
    if (!campAgentId && (defaultAgentId || aiAgents[0]?.id)) {
      setCampAgentId(defaultAgentId || aiAgents[0]?.id || '');
    }
  }, [aiAgents, campAgentId, campInstanceId, connectedInstances, defaultAgentId, defaultInstanceId, instances, waInstanceId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  useEffect(() => {
    if (!selectedProject) return;
    setEditHeadline(selectedProject.sitePayload?.headline || '');
    setEditSubheadline(selectedProject.sitePayload?.subheadline || '');
    setEditCtaText(selectedProject.sitePayload?.ctaText || '');
    setEditPhone(selectedProject.phone || '');
    setEditNiche(selectedProject.niche || '');
    const client = selectedProject.sitePayload?.client;
    setEditLogoUrl(client?.logoUrl || '');
    setEditPhotos((client?.photos || []).join('\n'));
    setEditServices(client?.services || '');
    setEditDifferential(client?.differential || '');
    setEditPriceBrl(String(selectedProject.priceBrl || 497));
    setEditBrandColor(selectedProject.brandColor || '#16A36A');
    setEditTemplateKey((selectedProject.templateKey as SiteTemplateKey) || 'negocio_local');
    setWaMessageDraft(
      `Olá ${selectedProject.contactName || selectedProject.businessName}! Preparei uma prévia exclusiva de site profissional para a ${selectedProject.businessName}: {{site_preview_url}}\n\nSe curtir o layout, consigo ativar hoje mesmo para vocês.`
    );
    setActivePixResult(null);
  }, [selectedProject]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (statusFilter !== 'todos' && p.status !== statusFilter) return false;
      return true;
    });
  }, [projects, statusFilter]);

  const distinctLeadNiches = useMemo(() => {
    const set = new Set<string>();
    for (const l of leads) {
      if (l.niche) set.add(l.niche);
    }
    return Array.from(set).sort();
  }, [leads]);

  const distinctProjectNiches = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) {
      if (p.niche) set.add(p.niche);
    }
    return Array.from(set).sort();
  }, [projects]);

  const selectedChargesForProject = useMemo(() => {
    if (!selectedProject) return [];
    return charges.filter((c) => c.projectId === selectedProject.id);
  }, [charges, selectedProject]);

  async function handleProspectSearch() {
    const cleanNiche = prospectNiche.trim();
    const cleanCity = prospectCity.trim();
    if (!cleanNiche || !cleanCity) {
      setFeedback({ type: 'error', message: 'Informe nicho e cidade para buscar no Google Maps.' });
      return;
    }
    setCandidates([]);
    setCitations([]);
    setProspectSourceLabel('');
    setBusyAction('prospect');
    setFeedback(null);
    setActiveMapIdx(null);

    try {
      // Preferred path: Direct client-side Google Maps Places API (New) via @vis.gl/react-google-maps
      if (GOOGLE_MAPS_API_KEY && placesLibRef.current) {
        const { places } = await placesLibRef.current.Place.searchByText({
          textQuery: `${cleanNiche} em ${cleanCity}, Brasil`,
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'googleMapsURI',
            'nationalPhoneNumber',
            'internationalPhoneNumber',
            'websiteURI',
            'rating',
            'userRatingCount',
            'businessStatus',
          ],
          language: 'pt-BR',
          region: 'br',
          maxResultCount: Math.min(20, Math.max(3, Number(prospectLimit) || 15)),
          internalUsageAttributionIds: [GMP_ATTRIBUTION_ID],
        });

        const seen = new Set<string>();
        const mapped: ProspectedCandidate[] = [];

        for (const p of places || []) {
          if (p.businessStatus === 'CLOSED_PERMANENTLY') continue;
          const cleanName = String(p.displayName || '').trim().slice(0, 140);
          if (!cleanName || !p.id) continue;
          const key = p.id;
          if (seen.has(key)) continue;
          seen.add(key);

          const rawPhone = String(p.internationalPhoneNumber || p.nationalPhoneNumber || '').trim();
          const normalizedPhone = mapsPhoneBR(rawPhone);
          if (!normalizedPhone) continue;
          const rawWebsite = String(p.websiteURI || '').trim();
          const isSocialOnly =
            Boolean(rawWebsite) &&
            /instagram\.com|facebook\.com|wa\.me|linktr\.ee|api\.whatsapp\.com/i.test(rawWebsite);
          const currentWebsite = isSocialOnly ? '' : rawWebsite;
          const hasWebsite = Boolean(currentWebsite);
          const sourceUrl =
            String(p.googleMapsURI || '').trim() ||
            `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${cleanName} ${p.formattedAddress || cleanCity}`
            )}&query_place_id=${encodeURIComponent(p.id || '')}`;

          const notesParts: string[] = [];
          if (hasWebsite) notesParts.push('Possui site no Google Maps');
          else if (isSocialOnly) notesParts.push('Link social listado no Google Maps');
          else notesParts.push('Site não informado no Google Maps');



          mapped.push({
            name: cleanName,
            phone: normalizedPhone,
            rawPhone,
            address: String(p.formattedAddress || '').trim().slice(0, 200),
            currentWebsite,
            hasWebsite,
            sourceUrl,
            notes: notesParts.join(' · '),
            lat: typeof p.location?.lat === 'function' ? p.location.lat() : undefined,
            lng: typeof p.location?.lng === 'function' ? p.location.lng() : undefined,
            rating: typeof p.rating === 'number' ? p.rating : undefined,
            userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : undefined,
            selected: normalizedPhone.length >= 10,
          });
        }

        mapped.sort((a, b) => {
          const scoreKind = (c: ProspectedCandidate) => {
            const k = classifyNormalizedPhone(c.phone);
            return (k === 'mobile' ? 4 : k === 'landline' ? 2 : 0) + (!c.hasWebsite ? 1 : 0);
          };
          return scoreKind(b) - scoreKind(a);
        });

        const withPhoneCount = mapped.filter((m) => m.phone.length >= 10).length;
        setCandidates(mapped);
        setCitations(mapped.map((m) => m.sourceUrl).filter(Boolean).slice(0, 12));
        setProspectSourceLabel('Google Maps Places API (oficial)');
        setFeedback({
          type: mapped.length > 0 ? 'success' : 'info',
          message:
            mapped.length > 0
              ? `${mapped.length} empresa(s) encontrada(s) direto no Google Maps em ${cleanCity} (${withPhoneCount} com telefone válido).`
              : `Nenhuma empresa com telefone brasileiro publicado no Google Maps para "${cleanNiche}" em ${cleanCity}.`,
        });
        return;
      }

      // Consulta oficial pelo servidor.
      const res = await apiFetch<{
        ok: boolean;
        source?: string;
        notice?: string;
        candidates: ProspectedCandidate[];
        citations: string[];
      }>('/api/saas/site-studio/prospect', {
        method: 'POST',
        body: JSON.stringify({
          niche: cleanNiche,
          city: cleanCity,
          limit: prospectLimit,
          saveToWorkspace: false,
        }),
      });
      const normalizedList = (res.candidates || []).map((c) => {
        const norm = normalizePhoneBR(c.phone || '');
        return {
          ...c,
          phone: norm,
          rawPhone: c.phone || '',
          selected: norm.length >= 10,
        };
      });
      setCandidates(normalizedList);
      setCitations(res.citations || []);
      setProspectSourceLabel('Google Maps Places API (oficial)');
      setFeedback({
        type: 'info',
        message: res.notice
          ? `${normalizedList.length} empresa(s) em ${cleanCity}. ${res.notice}`
          : `${normalizedList.length} empresa(s) encontrada(s) em ${cleanCity}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err || '');
      if (/429|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|quota/i.test(msg)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        setFeedback({
          type: 'error',
          message:
            'Limite de consultas do Google Maps atingido no momento (Quota/429). Aguarde antes de tentar novamente.',
        });
      } else {
        setFeedback({
          type: 'error',
          message: msg || 'Falha na prospecção do Google Maps.',
        });
      }
    } finally {
      setBusyAction('');
    }
  }

  async function handleImportSelectedCandidates() {
    const chosenRaw = candidates.filter((c) => c.selected);
    if (chosenRaw.length === 0) {
      setFeedback({ type: 'error', message: 'Selecione pelo menos uma empresa para importar.' });
      return;
    }

    const chosen = chosenRaw.map((c) => ({
      ...c,
      phone: normalizePhoneBR(c.phone),
    }));
    const validPhoneCount = chosen.filter((c) => c.phone.length >= 10).length;

    setBusyAction('import_candidates');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        createdCount: number;
        savedLeadsCount: number;
        projects: SiteProject[];
        metrics: SiteStudioMetrics;
      }>('/api/saas/site-studio/import-leads', {
        method: 'POST',
        body: JSON.stringify({
          candidates: chosen,
          nicheLabel: prospectNiche.trim(),
          cityLabel: prospectCity.trim(),
        }),
      });
      setProjects(res.projects || []);
      setMetrics(res.metrics);
      if (res.projects?.[0]) setSelectedProjectId(res.projects[0].id);
      await onRefreshBootstrap();
      setSubTab('factory');
      setFeedback({
        type: 'success',
        message: `${res.createdCount} projeto(s) de site criados e ${res.savedLeadsCount} contato(s) salvos na Base de Leads com WhatsApp/DDD padronizado (${validPhoneCount} selecionados com telefone válido).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao importar empresas.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleImportFromCrmLeads() {
    setBusyAction('import_crm');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        createdCount: number;
        projects: SiteProject[];
        metrics: SiteStudioMetrics;
      }>('/api/saas/site-studio/import-leads', {
        method: 'POST',
        body: JSON.stringify({ niche: crmImportNiche }),
      });
      setProjects(res.projects || []);
      setMetrics(res.metrics);
      if (res.projects?.[0]) setSelectedProjectId(res.projects[0].id);
      setSubTab('factory');
      setFeedback({
        type: 'success',
        message:
          res.createdCount > 0
            ? `${res.createdCount} leads importados para a Fábrica de Sites.`
            : 'Todos os leads elegíveis desse filtro já possuem projeto criado.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao importar leads do CRM.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleCreateManualProject(e: React.FormEvent) {
    e.preventDefault();
    if (!manualName.trim()) return;
    setBusyAction('manual_create');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        project: SiteProject;
        metrics: SiteStudioMetrics;
      }>('/api/saas/site-studio/projects', {
        method: 'POST',
        body: JSON.stringify({
          businessName: manualName.trim(),
          phone: manualPhone.trim(),
          niche: manualNiche.trim() || 'Negócios Locais',
          city: manualCity.trim(),
          autoGenerateAi: true,
        }),
      });
      setProjects((prev) => [res.project, ...prev]);
      setMetrics(res.metrics);
      setSelectedProjectId(res.project.id);
      setManualName('');
      setManualPhone('');
      setSubTab('factory');
      setFeedback({
        type: 'success',
        message: `Prévia gerada com IA para ${res.project.businessName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao criar projeto.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleGenerateSingle(projectId: string) {
    setBusyAction(`gen_${projectId}`);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        usedAi: boolean;
        project: SiteProject;
        metrics: SiteStudioMetrics;
      }>(`/api/saas/site-studio/projects/${encodeURIComponent(projectId)}/generate`, {
        method: 'POST',
      });
      setProjects((prev) => prev.map((p) => (p.id === projectId ? res.project : p)));
      setMetrics(res.metrics);
      setIframeNonce((n) => n + 1);
      setFeedback({
        type: 'success',
        message: res.usedAi
          ? `Copy gerada com IA para ${res.project.businessName}.`
          : `Prévia estruturada gerada para ${res.project.businessName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao gerar prévia.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleBatchGenerate() {
    setBusyAction('batch_gen');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        generatedCount: number;
        projects: SiteProject[];
        metrics: SiteStudioMetrics;
      }>('/api/saas/site-studio/projects/batch-generate', {
        method: 'POST',
        body: JSON.stringify({ onlyDrafts: true }),
      });
      setProjects(res.projects || []);
      setMetrics(res.metrics);
      setIframeNonce((n) => n + 1);
      setFeedback({
        type: 'success',
        message:
          res.generatedCount > 0
            ? `${res.generatedCount} prévias de sites geradas em lote.`
            : 'Não há rascunhos pendentes de geração no momento.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro na geração em lote.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleSaveProjectEdits() {
    if (!selectedProject) return;
    setBusyAction('save_project');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        project: SiteProject;
        metrics: SiteStudioMetrics;
      }>(`/api/saas/site-studio/projects/${encodeURIComponent(selectedProject.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          phone: editPhone,
          niche: editNiche,
          priceBrl: Number(editPriceBrl) || selectedProject.priceBrl,
          brandColor: editBrandColor,
          templateKey: editTemplateKey,
          sitePayload: {
            ...selectedProject.sitePayload,
            headline: editHeadline,
            subheadline: editSubheadline,
            ctaText: editCtaText,
            client: {
              logoUrl: editLogoUrl.trim(),
              photos: editPhotos.split('\n').map((u) => u.trim()).filter(Boolean),
              services: editServices,
              differential: editDifferential,
            },
          },
        }),
      });
      setProjects((prev) => prev.map((p) => (p.id === selectedProject.id ? res.project : p)));
      setMetrics(res.metrics);
      setIframeNonce((n) => n + 1);
      setFeedback({ type: 'success', message: 'Alterações salvas na prévia.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao salvar alterações.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleDeleteProject(projectId: string) {
    setBusyAction(`del_${projectId}`);
    try {
      const res = await apiFetch<{ ok: boolean; metrics: SiteStudioMetrics }>(
        `/api/saas/site-studio/projects/${encodeURIComponent(projectId)}`,
        { method: 'DELETE' }
      );
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);
      setMetrics(res.metrics);
      if (selectedProjectId === projectId) {
        setSelectedProjectId(remaining[0]?.id || '');
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao remover projeto.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleSendPreviewWhatsapp() {
    if (!selectedProject) return;
    setBusyAction('send_wa');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        project: SiteProject;
        metrics: SiteStudioMetrics;
      }>(`/api/saas/site-studio/projects/${encodeURIComponent(selectedProject.id)}/send-whatsapp`, {
        method: 'POST',
        body: JSON.stringify({
          instanceId: waInstanceId,
          message: waMessageDraft,
        }),
      });
      setProjects((prev) => prev.map((p) => (p.id === selectedProject.id ? res.project : p)));
      setMetrics(res.metrics);
      setFeedback({
        type: 'success',
        message: `Prévia enviada no WhatsApp para ${selectedProject.businessName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Falha ao enviar prévia no WhatsApp.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleGeneratePix(sendWhatsapp: boolean) {
    if (!selectedProject) return;
    setBusyAction(sendWhatsapp ? 'pix_send' : 'pix_gen');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        charge: SitePixCharge;
        qrDataUrl: string;
        checkoutUrl: string;
        project: SiteProject;
        metrics: SiteStudioMetrics;
        whatsappSent: boolean;
        whatsappError?: string;
      }>(`/api/saas/site-studio/projects/${encodeURIComponent(selectedProject.id)}/pix`, {
        method: 'POST',
        body: JSON.stringify({
          amountBrl: Number(editPriceBrl) || selectedProject.priceBrl,
          sendWhatsapp,
          instanceId: waInstanceId,
        }),
      });
      setActivePixResult({
        charge: res.charge,
        qrDataUrl: res.qrDataUrl,
        checkoutUrl: res.checkoutUrl,
      });
      setCharges((prev) => [res.charge, ...prev]);
      if (res.project) {
        setProjects((prev) => prev.map((p) => (p.id === res.project.id ? res.project : p)));
      }
      setMetrics(res.metrics);
      setFeedback({
        type: sendWhatsapp && !res.whatsappSent ? 'info' : 'success',
        message: sendWhatsapp
          ? res.whatsappSent
            ? 'Cobrança Pix gerada e enviada no WhatsApp do cliente.'
            : `Cobrança Pix gerada, mas não enviada no WhatsApp: ${res.whatsappError || 'verifique a conexão.'}`
          : 'Cobrança Pix gerada com QR Code e Copia e Cola.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao gerar cobrança Pix.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleConfirmChargePaid(chargeId: string) {
    setBusyAction(`confirm_${chargeId}`);
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        charge: SitePixCharge;
        project: SiteProject;
        delivery?: { sent: boolean; reason?: string } | null;
        charges: SitePixCharge[];
        projects: SiteProject[];
        metrics: SiteStudioMetrics;
      }>(`/api/saas/site-studio/charges/${encodeURIComponent(chargeId)}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ deliverNow: true }),
      });
      setCharges(res.charges || []);
      setProjects(res.projects || []);
      setMetrics(res.metrics);
      setActivePixResult((prev) =>
        prev && prev.charge.id === chargeId ? { ...prev, charge: res.charge } : prev
      );
      setFeedback({
        type: 'success',
        message: res.delivery?.sent
          ? 'Pix confirmado, site publicado e entrega automática enviada no WhatsApp!'
          : `Pix confirmado e site publicado! ${res.delivery?.reason ? `(${res.delivery.reason})` : ''}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao confirmar pagamento Pix.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleLaunchCampaign() {
    setBusyAction('launch_camp');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        campaign: { id: string; name: string };
        eligibleCount: number;
      }>('/api/saas/site-studio/launch-campaign', {
        method: 'POST',
        body: JSON.stringify({
          name: campName.trim() || undefined,
          instanceId: campInstanceId,
          aiAgentId: isEscala ? campAgentId : undefined,
          niche: campNiche,
          messageTemplate: campTemplate,
          mode: campMode,
          autoStart: true,
        }),
      });
      await onRefreshBootstrap();
      setShowCampaignBox(false);
      setFeedback({
        type: 'success',
        message: `Campanha "${res.campaign.name}" iniciada com ${res.eligibleCount} empresas e links individuais de prévia.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao iniciar campanha.',
      });
    } finally {
      setBusyAction('');
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setBusyAction('save_settings');
    setFeedback(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        config: SiteStudioConfig;
        webhookUrl: string;
      }>('/api/saas/site-studio/config', {
        method: 'PATCH',
        body: JSON.stringify({
          pixKeyType,
          pixKey,
          pixBeneficiaryName,
          pixCity,
          defaultPriceBrl: Number(defaultPriceBrl) || 497,
          gatewayProvider,
          ...(newWebhookToken.trim() ? { gatewayWebhookToken: newWebhookToken.trim() } : {}),
          ...(newGatewayAccessToken.trim()
            ? { gatewayAccessToken: newGatewayAccessToken.trim() }
            : {}),
          defaultInstanceId,
          defaultAgentId,
          dailyProspectLimit: Number(dailyProspectLimit) || 30,
          autoDeliverOnPix,
          deliveryMessageTemplate: deliveryTemplate,
        }),
      });
      setConfig(res.config);
      setWebhookUrl(res.webhookUrl);
      setNewWebhookToken('');
      setNewGatewayAccessToken('');
      setFeedback({ type: 'success', message: 'Configurações de Pix e entrega salvas.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao salvar configurações.',
      });
    } finally {
      setBusyAction('');
    }
  }

  if (loading && !config) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-[10px] border border-[#EAECF0] bg-white dark:border-slate-800 dark:bg-[#111622]">
        <Loader2 className="h-5 w-5 animate-spin text-[#16A36A]" />
      </div>
    );
  }

  const wrapWithMapsProvider = (children: ReactNode) => {
    if (!GOOGLE_MAPS_API_KEY) return children;
    return (
      <APIProvider
        apiKey={GOOGLE_MAPS_API_KEY}
        version="weekly"
        language="pt-BR"
        region="BR"
      >
        <GooglePlacesBridge placesRef={placesLibRef} />
        {children}
      </APIProvider>
    );
  };

  return wrapWithMapsProvider(
    <div className="space-y-6">
      <PageHeader
        icon={<Globe className="h-4.5 w-4.5 stroke-[1.75]" />}
        iconTone="green"
        title="Site com IA · Prospecção & Pix"
        subtitle="Pipeline completo no Outvance: descubra empresas por nicho e cidade, gere prévias hospedadas com IA, dispare no WhatsApp com SDR e receba via Pix com entrega automática."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => loadState()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => setSubTab('prospect')}>
              <Search className="h-3.5 w-3.5" />
              <span>Nova Prospecção</span>
            </Button>
          </div>
        }
      />

      {feedback && (
        <Alert variant={feedback.type} title={feedback.type === 'error' ? 'Atenção' : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{feedback.message}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs underline opacity-80 hover:opacity-100"
            >
              Fechar
            </button>
          </div>
        </Alert>
      )}

      <Tabs
        value={subTab}
        onChange={(id) => setSubTab(id as StudioSubTab)}
        items={[
          { id: 'overview', label: 'Painel & Vendas Pix', icon: <Wallet className="h-3.5 w-3.5" /> },
          { id: 'prospect', label: 'Prospecção (Nicho + Cidade)', icon: <Search className="h-3.5 w-3.5" /> },
          {
            id: 'factory',
            label: 'Fábrica de Sites & Disparos',
            count: projects.length,
            icon: <Sparkles className="h-3.5 w-3.5" />,
          },
          { id: 'settings', label: 'Recebimento Pix & Entrega', icon: <Settings2 className="h-3.5 w-3.5" /> },
        ]}
      />

      {/* ===================================================================== */}
      {/* SUBTAB 1: OVERVIEW & REAL PIX LEDGER                                  */}
      {/* ===================================================================== */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          {!config?.pixKey && (
            <Alert
              variant="warning"
              title="Cadastre sua chave Pix para liberar os checkouts"
              action={
                <Button variant="carbon" size="xs" onClick={() => setSubTab('settings')}>
                  Configurar chave Pix
                </Button>
              }
            >
              Defina sua chave Pix e favorecido para que cada prévia de site tenha um checkout Pix Copia e Cola e QR Code real.
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              icon={<Wallet className="h-4 w-4" />}
              tone="green"
              label="Vendas Pix hoje"
              value={<span className="font-mono">{formatBrl(metrics.todayBrl)}</span>}
              description={`Ontem: ${formatBrl(metrics.yesterdayBrl)}`}
            />
            <KpiCard
              icon={<Wallet className="h-4 w-4" />}
              tone="blue"
              label="Últimos 7 / 30 dias"
              value={<span className="font-mono">{formatBrl(metrics.last30DaysBrl)}</span>}
              description={`Últimos 7 dias: ${formatBrl(metrics.last7DaysBrl)}`}
            />
            <KpiCard
              icon={<CheckCircle2 className="h-4 w-4" />}
              tone="purple"
              label="Sites pagos / entregues"
              value={metrics.deliveredCount}
              description={`${metrics.paidCount} confirmações · ${metrics.pendingCount} pendentes`}
            />
            <KpiCard
              icon={<Globe className="h-4 w-4" />}
              tone="amber"
              label="Prévias hospedadas"
              value={metrics.previewsReadyCount}
              description={`${metrics.totalProjects} projetos no pipeline`}
            />
          </div>

          <Card>
            <CardHeader
              title="Arquitetura de 6 camadas no Outvance"
              subtitle="Operação auditável sem caixa-preta: cada lead, prévia, disparo WhatsApp e Pix fica registrado no seu banco."
            />
            <CardBody>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6 text-xs">
                {[
                  { step: '1. Coleta', desc: 'Busca por nicho e cidade ou importação de leads', action: () => setSubTab('prospect') },
                  { step: '2. Prévia IA', desc: 'Landing page única hospedada por empresa', action: () => setSubTab('factory') },
                  { step: '3. Campanha', desc: 'Fila segura com {{site_preview_url}}', action: () => setSubTab('factory') },
                  { step: '4. Canal WhatsApp', desc: `${connectedInstances.length} conexão(ões) ativa(s)`, action: () => onNavigate('connections') },
                  { step: '5. Checkout Pix', desc: config?.pixKey ? 'Chave Pix configurada' : 'Configurar chave Pix', action: () => setSubTab('settings') },
                  { step: '6. Entrega', desc: config?.autoDeliverOnPix ? 'Envio automático no WhatsApp' : 'Entrega manual', action: () => setSubTab('settings') },
                ].map((item) => (
                  <button
                    key={item.step}
                    type="button"
                    onClick={item.action}
                    className="rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-3 text-left transition-colors hover:border-[#16A36A] dark:border-slate-800 dark:bg-[#0E131D]"
                  >
                    <p className="font-semibold text-[#101828] dark:text-white">{item.step}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#667085] dark:text-slate-400">
                      {item.desc}
                    </p>
                  </button>
                ))}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Cobranças e confirmações Pix"
              subtitle="Totais acima refletem apenas cobranças reais registradas e confirmadas nesta conta."
              action={
                <Button variant="secondary" size="xs" onClick={() => setSubTab('factory')}>
                  Gerenciar sites
                </Button>
              }
            />
            <CardBody className="p-0 overflow-x-auto">
              {charges.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#667085] dark:text-slate-400">
                  Nenhuma cobrança Pix gerada ainda. Gere uma prévia na Fábrica de Sites e clique em Gerar Cobrança Pix.
                </div>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-medium text-[#667085] dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2.5">TXID / Empresa</th>
                      <th className="px-4 py-2.5">Valor</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Entrega WhatsApp</th>
                      <th className="px-4 py-2.5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECF0] dark:divide-slate-800">
                    {charges.slice(0, 20).map((ch) => {
                      const proj = projects.find((p) => p.id === ch.projectId);
                      return (
                        <tr key={ch.id} className="hover:bg-[#F9FAFB]/60 dark:hover:bg-slate-800/30">
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#101828] dark:text-white">
                              {proj?.businessName || ch.payerName || 'Projeto'}
                            </p>
                            <p className="font-mono text-[11px] text-[#667085] dark:text-slate-400">
                              {ch.txid} · {ch.createdAt ? new Date(String(ch.createdAt)).toLocaleString('pt-BR') : 'Agora'}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono font-semibold tabular-nums text-[#101828] dark:text-white">
                            {formatBrl(ch.amountBrl)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-medium ${
                                ch.status === 'paid'
                                  ? 'text-[#16A36A] dark:text-emerald-400'
                                  : 'text-[#D97706] dark:text-amber-400'
                              }`}
                            >
                              {ch.status === 'paid' ? 'Pago' : 'Aguardando Pix'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#667085] dark:text-slate-400">
                            {ch.deliveredViaWhatsapp ? 'Entregue no WhatsApp' : ch.status === 'paid' ? 'Publicado' : 'Pendente'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => copyText(ch.id, ch.pixPayload)}
                              >
                                {copiedId === ch.id ? <Check className="h-3.5 w-3.5 text-[#16A36A]" /> : <Copy className="h-3.5 w-3.5" />}
                                <span>Copia e Cola</span>
                              </Button>
                              {ch.status !== 'paid' && (
                                <Button
                                  variant="primary"
                                  size="xs"
                                  disabled={busyAction === `confirm_${ch.id}`}
                                  onClick={() => handleConfirmChargePaid(ch.id)}
                                >
                                  {busyAction === `confirm_${ch.id}` ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                  )}
                                  <span>Confirmar & Entregar</span>
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUBTAB 2: PROSPECTING (NICHE + CITY + CRM IMPORT + MANUAL)            */}
      {/* ===================================================================== */}
      {subTab === 'prospect' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <FreeMapsSearch leads={leads} onImport={async (items, niche) => {
              const response = await apiFetch<{ insertedCount: number }>('/api/saas/leads/bulk', {
                method: 'POST', body: JSON.stringify({ items, niche }),
              });
              await onRefreshBootstrap().catch(() => setFeedback({ type: 'info', message: 'Atualize a base para ver os contatos salvos.' }));
              return response.insertedCount;
            }} />
            {GOOGLE_MAPS_API_KEY && <Card>
              <CardHeader
                title="Buscar empresas direto no Google Maps"
                subtitle="Consulta oficial na Google Maps Places API para localizar negócios reais com telefone, site e localização quando disponíveis."
              />
              <CardBody className="space-y-4">
                <MapsKeySettings onChange={() => setFeedback(null)} />
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_NICHES.map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setProspectNiche(n)}
                      className={`rounded-[7px] border px-2.5 py-1 text-xs transition-colors ${
                        prospectNiche === n
                          ? 'border-[#16A36A] bg-[#ECFDF5] font-medium text-[#15803D] dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-[#EAECF0] bg-white text-[#475467] hover:bg-[#F9FAFB] dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input
                    label="Nicho de atuação"
                    value={prospectNiche}
                    onChange={(e) => setProspectNiche(e.target.value)}
                    placeholder="Ex: Barbearias, Clínicas..."
                  />
                  <Input
                    label="Cidade / Região"
                    value={prospectCity}
                    onChange={(e) => setProspectCity(e.target.value)}
                    placeholder="Ex: São Paulo, Campinas..."
                  />
                  <Input
                    label="Quantidade (máx. 20 por busca Maps)"
                    type="number"
                    min={3}
                    max={20}
                    value={prospectLimit}
                    onChange={(e) => setProspectLimit(Math.min(20, Math.max(3, Number(e.target.value) || 15)))}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[#667085] dark:text-slate-400">
                    Para proteger o número contra bloqueios no WhatsApp, mantenha o teto em 20–30 abordagens/dia por chip.
                  </span>
                  <Button
                    variant="primary"
                    size="md"
                    disabled={busyAction === 'prospect'}
                    onClick={handleProspectSearch}
                  >
                    {busyAction === 'prospect' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MapPin className="h-4 w-4" />
                    )}
                    <span>Buscar no Google Maps</span>
                  </Button>
                </div>

                {candidates.length > 0 && (
                  <div className="space-y-3 pt-3 border-t border-[#EAECF0] dark:border-slate-800">
                    {GOOGLE_MAPS_API_KEY && (
                      <GoogleProspectMap
                        candidates={candidates}
                        activeIdx={activeMapIdx}
                        onSelectIdx={setActiveMapIdx}
                      />
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <p className="text-xs font-semibold text-[#101828] dark:text-white">
                          {candidates.filter((c) => c.selected).length} de {candidates.length} empresas selecionadas
                        </p>
                        {prospectSourceLabel && (
                          <p className="text-[11px] text-[#667085] dark:text-slate-400">
                            Origem: {prospectSourceLabel}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() =>
                            setCandidates((prev) =>
                              prev.map((c) => ({ ...c, selected: c.phone.length >= 10 }))
                            )
                          }
                        >
                          Selecionar todos com telefone
                        </Button>
                        <Button
                          variant="carbon"
                          size="sm"
                          disabled={busyAction === 'import_candidates'}
                          onClick={handleImportSelectedCandidates}
                        >
                          {busyAction === 'import_candidates' ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          <span>Salvar nos Leads + Criar Prévias</span>
                        </Button>
                      </div>
                    </div>

                    <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                      {candidates.map((cand, idx) => {
                        const phoneKind = classifyNormalizedPhone(cand.phone);
                        return (
                          <div
                            key={`${cand.name}-${idx}`}
                            className={`flex flex-col gap-2 rounded-[8px] border p-3 sm:flex-row sm:items-center sm:justify-between ${
                              activeMapIdx === idx
                                ? 'border-[#16A36A] bg-[#ECFDF5]/60 dark:border-emerald-600 dark:bg-emerald-950/20'
                                : 'border-[#EAECF0] bg-[#F9FAFB] dark:border-slate-800 dark:bg-[#0E131D]'
                            }`}
                          >
                            <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(cand.selected)}
                                onChange={(e) =>
                                  setCandidates((prev) =>
                                    prev.map((c, i) => (i === idx ? { ...c, selected: e.target.checked } : c))
                                  )
                                }
                                className="mt-1 h-4 w-4 rounded border-[#D0D5DD] accent-[#16A36A]"
                              />
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="truncate text-xs font-semibold text-[#101828] dark:text-white">
                                    {cand.name}
                                  </p>
                                  {cand.rating !== undefined && (
                                    <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#D97706]">
                                      <Star className="h-3 w-3 fill-current" />
                                      <span>{cand.rating.toFixed(1)}</span>
                                      {cand.userRatingCount ? (
                                        <span className="text-[#667085] dark:text-slate-400">
                                          ({cand.userRatingCount})
                                        </span>
                                      ) : null}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#667085] dark:text-slate-400">
                                  {cand.address || 'Endereço não informado'} ·{' '}
                                  {cand.hasWebsite ? 'Já possui site' : 'Sem site próprio detectado'}
                                </p>
                                <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                                  {cand.sourceUrl && (
                                    <a
                                      href={cand.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] text-[#16A36A] hover:underline"
                                    >
                                      <span>Ver no Google Maps</span>
                                      <ExternalLink className="h-2.5 w-2.5" />
                                    </a>
                                  )}
                                  {typeof cand.lat === 'number' && typeof cand.lng === 'number' && (
                                    <button
                                      type="button"
                                      onClick={(ev) => {
                                        ev.preventDefault();
                                        setActiveMapIdx(idx);
                                      }}
                                      className="inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:underline dark:text-blue-400"
                                    >
                                      <MapPin className="h-2.5 w-2.5" />
                                      <span>Focar no mapa</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            </label>
                            <div className="w-full sm:w-48 shrink-0 space-y-1">
                              <Input
                                value={cand.phone}
                                onChange={(e) =>
                                  setCandidates((prev) =>
                                    prev.map((c, i) => (i === idx ? { ...c, phone: e.target.value } : c))
                                  )
                                }
                                onBlur={(e) => {
                                  const cleaned = normalizePhoneBR(e.target.value);
                                  if (cleaned !== cand.phone) {
                                    setCandidates((prev) =>
                                      prev.map((c, i) =>
                                        i === idx
                                          ? { ...c, phone: cleaned, selected: cleaned.length >= 10 ? true : c.selected }
                                          : c
                                      )
                                    );
                                  }
                                }}
                                placeholder="WhatsApp (55119...)"
                                className="h-8 text-xs font-mono"
                              />
                              <p
                                className={`text-[10px] font-medium ${
                                  phoneKind === 'mobile'
                                    ? 'text-[#15803D] dark:text-emerald-400'
                                    : phoneKind === 'landline'
                                      ? 'text-[#B45309] dark:text-amber-400'
                                      : 'text-[#667085] dark:text-slate-400'
                                }`}
                              >
                                {phoneKind === 'mobile'
                                  ? `Celular/WhatsApp · ${formatPhoneDisplay(cand.phone)}`
                                  : phoneKind === 'landline'
                                    ? `Telefone fixo · ${formatPhoneDisplay(cand.phone)}`
                                    : phoneKind === 'other'
                                      ? formatPhoneDisplay(cand.phone)
                                      : cand.rawPhone
                                        ? `Ignorado (${cand.rawPhone})`
                                        : 'Sem telefone no Google Maps'}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {citations.length > 0 && (
                      <p className="text-[11px] text-[#667085] dark:text-slate-400">
                        Fichas consultadas: {citations.length} resultados do Google Maps.
                      </p>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>}
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader
                title="Importar da Base de Leads"
                subtitle="Transforme leads já cadastrados no Outvance em projetos de site."
              />
              <CardBody className="space-y-3">
                <Select
                  label="Filtrar por nicho dos leads"
                  value={crmImportNiche}
                  onChange={(e) => setCrmImportNiche(e.target.value)}
                >
                  <option value="todos">Todos os leads ({leads.length})</option>
                  {distinctLeadNiches.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
                <Button
                  variant="secondary"
                  size="md"
                  className="w-full"
                  disabled={busyAction === 'import_crm' || leads.length === 0}
                  onClick={handleImportFromCrmLeads}
                >
                  {busyAction === 'import_crm' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  <span>Importar leads para Fábrica</span>
                </Button>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Criar prévia manual rápida"
                subtitle="Ideal para testar na hora com um cliente específico."
              />
              <CardBody>
                <form onSubmit={handleCreateManualProject} className="space-y-3">
                  <Input
                    label="Nome da empresa"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="Ex: Barbearia Dom Pedro"
                    required
                  />
                  <Input
                    label="WhatsApp"
                    value={manualPhone}
                    onChange={(e) => setManualPhone(e.target.value)}
                    placeholder="5511999999999"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="Nicho"
                      value={manualNiche}
                      onChange={(e) => setManualNiche(e.target.value)}
                    />
                    <Input
                      label="Cidade"
                      value={manualCity}
                      onChange={(e) => setManualCity(e.target.value)}
                      placeholder="São Paulo"
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    className="w-full"
                    disabled={busyAction === 'manual_create'}
                  >
                    {busyAction === 'manual_create' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    <span>Gerar prévia com IA</span>
                  </Button>
                </form>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUBTAB 3: SITE FACTORY, PREVIEW, WHATSAPP DISPATCH & PIX CHECKOUT     */}
      {/* ===================================================================== */}
      {subTab === 'factory' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#EAECF0] bg-white p-3.5 dark:border-slate-800 dark:bg-[#111622]">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-48"
              >
                <option value="todos">Todos os estágios ({projects.length})</option>
                {Object.entries(STATUS_LABELS).map(([k, info]) => (
                  <option key={k} value={k}>
                    {info.label}
                  </option>
                ))}
              </Select>

              <Button
                variant="secondary"
                size="sm"
                disabled={busyAction === 'batch_gen'}
                onClick={handleBatchGenerate}
              >
                {busyAction === 'batch_gen' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-[#16A36A]" />
                )}
                <span>Gerar Prévias IA em lote</span>
              </Button>
            </div>

            <Button
              variant="primary"
              size="sm"
              onClick={() => setShowCampaignBox((v) => !v)}
            >
              <Rocket className="h-3.5 w-3.5" />
              <span>Disparar Campanha com Prévia + SDR</span>
            </Button>
          </div>

          {showCampaignBox && (
            <Card>
              <CardHeader
                title="Lançar campanha de prospecção no Outvance"
                subtitle="Cada contato recebe automaticamente o seu link exclusivo {{site_preview_url}} e, se responder, seu agente SDR assume."
                action={
                  <Button variant="ghost" size="xs" onClick={() => setShowCampaignBox(false)}>
                    Fechar
                  </Button>
                }
              />
              <CardBody className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Input
                    label="Nome da campanha"
                    value={campName}
                    onChange={(e) => setCampName(e.target.value)}
                    placeholder="Site com IA · Lote 01"
                  />
                  <Select
                    label="Conexão WhatsApp"
                    value={campInstanceId}
                    onChange={(e) => setCampInstanceId(e.target.value)}
                  >
                    <option value="">Selecione um WhatsApp...</option>
                    {instances.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.status === 'connected' ? 'online' : 'offline'})
                      </option>
                    ))}
                  </Select>
                  <Select
                    label="Agente SDR (opcional)"
                    value={campAgentId}
                    onChange={(e) => setCampAgentId(e.target.value)}
                    disabled={!isEscala}
                  >
                    <option value="">
                      {isEscala ? 'Sem agente automático' : 'Agente automático (Plano Escala)'}
                    </option>
                    {aiAgents.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name}
                      </option>
                    ))}
                  </Select>
                  <Select
                    label="Filtrar nicho / Modo"
                    value={campNiche}
                    onChange={(e) => setCampNiche(e.target.value)}
                  >
                    <option value="todos">Todos os nichos</option>
                    {distinctProjectNiches.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </Select>
                </div>

                <Textarea
                  label="Mensagem de abordagem (suporta spintax e {{site_preview_url}})"
                  rows={3}
                  value={campTemplate}
                  onChange={(e) => setCampTemplate(e.target.value)}
                />

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={campMode === 'real'}
                        onChange={() => setCampMode('real')}
                        className="accent-[#16A36A]"
                      />
                      <span>Disparo Real no WhatsApp</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={campMode === 'simulacao'}
                        onChange={() => setCampMode('simulacao')}
                        className="accent-[#16A36A]"
                      />
                      <span>Simulação Segura</span>
                    </label>
                  </div>
                  <Button
                    variant="primary"
                    size="md"
                    disabled={busyAction === 'launch_camp'}
                    onClick={handleLaunchCampaign}
                  >
                    {busyAction === 'launch_camp' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span>Iniciar fila de disparos (máx {config?.dailyProspectLimit || 30}/dia)</span>
                  </Button>
                </div>
              </CardBody>
            </Card>
          )}

          {projects.length === 0 ? (
            <Card>
              <CardBody className="py-12 text-center space-y-3">
                <p className="text-sm font-medium text-[#101828] dark:text-white">
                  Nenhum projeto de site criado ainda
                </p>
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Faça uma busca por nicho e cidade ou importe seus leads cadastrados para gerar as prévias com IA.
                </p>
                <Button variant="primary" size="sm" onClick={() => setSubTab('prospect')}>
                  Ir para Prospecção
                </Button>
              </CardBody>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left Project List */}
              <div className="lg:col-span-4 space-y-2 max-h-[820px] overflow-y-auto pr-1">
                {filteredProjects.map((proj) => {
                  const active = proj.id === selectedProject?.id;
                  const statusMeta = STATUS_LABELS[proj.status as SiteProjectStatus] || STATUS_LABELS.rascunho;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => setSelectedProjectId(proj.id)}
                      className={`w-full rounded-[10px] border p-3.5 text-left transition-colors ${
                        active
                          ? 'border-[#16A36A] bg-[#ECFDF5]/60 dark:border-emerald-500 dark:bg-emerald-950/20'
                          : 'border-[#EAECF0] bg-white hover:border-[#D0D5DD] dark:border-slate-800 dark:bg-[#111622] dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-[#101828] dark:text-white">
                          {proj.businessName}
                        </p>
                        <span className={`shrink-0 text-[11px] font-medium ${statusMeta.colorClass}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-[#667085] dark:text-slate-400">
                        {proj.niche} · {proj.city || 'Brasil'}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-[#667085] dark:text-slate-400">
                        <span className="font-mono tabular-nums">{proj.phone || 'Sem telefone'}</span>
                        <span className="font-mono font-medium tabular-nums text-[#101828] dark:text-slate-200">
                          {formatBrl(proj.priceBrl)}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Workspace: Live Preview + Editor + WhatsApp + Pix */}
              {selectedProject && (
                <div className="lg:col-span-8 space-y-4">
                  <Card>
                    <CardHeader
                      title={selectedProject.businessName}
                      subtitle={`${selectedProject.niche} · ${selectedProject.city || 'Brasil'} · ${selectedProject.previewViews || 0} visualizações na prévia`}
                      action={
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={busyAction === `gen_${selectedProject.id}`}
                            onClick={() => handleGenerateSingle(selectedProject.id)}
                          >
                            {busyAction === `gen_${selectedProject.id}` ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5 text-[#16A36A]" />
                            )}
                            <span>Regerar Copy IA</span>
                          </Button>
                          <a
                            href={`/site-preview/${encodeURIComponent(selectedProject.slug)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#EAECF0] bg-white px-2.5 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200"
                          >
                            <span>Abrir prévia</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          <a
                            href={`/site/${encodeURIComponent(selectedProject.slug)}/download`}
                            className="inline-flex h-7 items-center gap-1 rounded-[7px] border border-[#EAECF0] bg-white px-2.5 text-xs font-medium text-[#344054] hover:bg-[#F9FAFB] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-200"
                          >
                            <Download className="h-3 w-3" />
                            <span>HTML</span>
                          </a>
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => handleDeleteProject(selectedProject.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" />
                          </Button>
                        </div>
                      }
                    />
                    <CardBody className="space-y-4">
                      {/* Responsive Iframe Preview */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1 rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] p-0.5 dark:border-slate-800 dark:bg-[#0E131D]">
                            <button
                              type="button"
                              onClick={() => setPreviewViewport('desktop')}
                              className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-xs ${
                                previewViewport === 'desktop'
                                  ? 'bg-white font-medium text-[#101828] shadow-xs dark:bg-[#111622] dark:text-white'
                                  : 'text-[#667085] dark:text-slate-400'
                              }`}
                            >
                              <Laptop className="h-3.5 w-3.5" />
                              <span>Desktop</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPreviewViewport('mobile')}
                              className={`inline-flex items-center gap-1 rounded-[6px] px-2.5 py-1 text-xs ${
                                previewViewport === 'mobile'
                                  ? 'bg-white font-medium text-[#101828] shadow-xs dark:bg-[#111622] dark:text-white'
                                  : 'text-[#667085] dark:text-slate-400'
                              }`}
                            >
                              <Smartphone className="h-3.5 w-3.5" />
                              <span>Mobile</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-2 text-xs">
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() =>
                                copyText(
                                  'preview_link',
                                  `${window.location.origin}/site-preview/${selectedProject.slug}`
                                )
                              }
                            >
                              {copiedId === 'preview_link' ? (
                                <Check className="h-3.5 w-3.5 text-[#16A36A]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                              <span>Copiar link da prévia</span>
                            </Button>
                          </div>
                        </div>

                        <div className="flex justify-center rounded-[10px] border border-[#EAECF0] bg-[#F2F4F7] p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
                          <iframe
                            key={`${selectedProject.id}-${iframeNonce}`}
                            title={`Prévia ${selectedProject.businessName}`}
                            src={`/site-preview/${encodeURIComponent(selectedProject.slug)}?v=${iframeNonce}`}
                            className={`h-[420px] rounded-[8px] border border-[#EAECF0] bg-white transition-all dark:border-slate-700 ${
                              previewViewport === 'mobile' ? 'w-[390px]' : 'w-full'
                            }`}
                          />
                        </div>
                      </div>

                      {/* Inline Quick Editor */}
                      <div className="grid grid-cols-1 gap-3 border-t border-[#EAECF0] pt-4 sm:grid-cols-2 dark:border-slate-800">
                        <Input
                          label="Título principal (Headline)"
                          value={editHeadline}
                          onChange={(e) => setEditHeadline(e.target.value)}
                        />
                        <Input
                          label="Botão WhatsApp (CTA)"
                          value={editCtaText}
                          onChange={(e) => setEditCtaText(e.target.value)}
                        />
                        <div className="sm:col-span-2">
                          <Textarea
                            label="Subtítulo"
                            rows={2}
                            value={editSubheadline}
                            onChange={(e) => setEditSubheadline(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Textarea
                            label="Serviços do cliente (um por linha)"
                            rows={3}
                            value={editServices}
                            onChange={(e) => setEditServices(e.target.value)}
                            placeholder="Corte degradê"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Textarea
                            label="Diferencial do negócio"
                            rows={3}
                            value={editDifferential}
                            onChange={(e) => setEditDifferential(e.target.value)}
                            placeholder="O que o cliente faz de diferente"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <Input
                            label="Nicho (depois de mudar, salve e clique em Regerar Copy IA)"
                            value={editNiche}
                            onChange={(e) => setEditNiche(e.target.value)}
                          />
                        </div>
                        <div className="sm:col-span-2 space-y-2 text-xs">
                          <label className="block font-medium">Fotos, em ordem: topo, sobre, 3 serviços, galeria</label>
                          <input type="file" accept="image/*" multiple onChange={(e) => { void handlePhotoFiles(e.target.files); e.target.value = ''; }} />
                          <div className="flex flex-wrap gap-2">
                            {editPhotos.split('\n').filter(Boolean).map((url, i) => (
                              <button type="button" key={i} title="Remover foto" onClick={() => setEditPhotos((prev) => prev.split('\n').filter(Boolean).filter((_, j) => j !== i).join('\n'))}>
                                <img src={url} alt={`Foto ${i + 1}`} className="h-14 w-14 rounded object-cover" />
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="sm:col-span-2">
                          <Input
                            label="Logo (link https)"
                            value={editLogoUrl}
                            onChange={(e) => setEditLogoUrl(e.target.value)}
                            placeholder="https://..."
                          />
                        </div>
                        <Input
                          label="Telefone / WhatsApp"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="5511999999999"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            label="Valor do site (R$)"
                            type="number"
                            min={1}
                            value={editPriceBrl}
                            onChange={(e) => setEditPriceBrl(e.target.value)}
                          />
                          <div>
                            <label className="block text-xs font-medium text-[#344054] dark:text-slate-300 mb-1.5">
                              Cor principal
                            </label>
                            <input
                              type="color"
                              value={editBrandColor}
                              onChange={(e) => setEditBrandColor(e.target.value)}
                              className="h-9 w-full cursor-pointer rounded-[8px] border border-[#EAECF0] bg-white p-1 dark:border-slate-800 dark:bg-[#0B0F17]"
                            />
                          </div>
                        </div>
                        <Select
                          label="Modelo visual (Nicho)"
                          value={editTemplateKey}
                          onChange={(e) => setEditTemplateKey(e.target.value as SiteTemplateKey)}
                        >
                          {TEMPLATE_OPTIONS.map((t) => (
                            <option key={t.value} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </Select>
                        <div className="flex items-end">
                          <Button
                            variant="secondary"
                            size="md"
                            className="w-full"
                            disabled={busyAction === 'save_project'}
                            onClick={handleSaveProjectEdits}
                          >
                            {busyAction === 'save_project' ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Check className="h-4 w-4" />
                            )}
                            <span>Salvar ajustes na prévia</span>
                          </Button>
                        </div>
                      </div>

                      {/* 1-to-1 WhatsApp Send & Pix Checkout */}
                      <div className="grid grid-cols-1 gap-4 border-t border-[#EAECF0] pt-4 lg:grid-cols-2 dark:border-slate-800">
                        <div className="space-y-2.5 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] p-3.5 dark:border-slate-800 dark:bg-[#0E131D]">
                          <p className="text-xs font-semibold text-[#101828] dark:text-white flex items-center gap-1.5">
                            <Bot className="h-3.5 w-3.5 text-[#16A36A]" />
                            <span>Enviar prévia 1-para-1 no WhatsApp</span>
                          </p>
                          <Select
                            value={waInstanceId}
                            onChange={(e) => setWaInstanceId(e.target.value)}
                          >
                            <option value="">Selecione a conexão WhatsApp...</option>
                            {instances.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.status === 'connected' ? 'online' : 'offline'})
                              </option>
                            ))}
                          </Select>
                          <Textarea
                            rows={3}
                            value={waMessageDraft}
                            onChange={(e) => setWaMessageDraft(e.target.value)}
                          />
                          <Button
                            variant="primary"
                            size="sm"
                            className="w-full"
                            disabled={busyAction === 'send_wa'}
                            onClick={handleSendPreviewWhatsapp}
                          >
                            {busyAction === 'send_wa' ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            <span>Enviar prévia no WhatsApp</span>
                          </Button>
                        </div>

                        <div className="space-y-2.5 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] p-3.5 dark:border-slate-800 dark:bg-[#0E131D]">
                          <p className="text-xs font-semibold text-[#101828] dark:text-white flex items-center gap-1.5">
                            <QrCode className="h-3.5 w-3.5 text-[#16A36A]" />
                            <span>Cobrança Pix & Publicação ({formatBrl(Number(editPriceBrl) || selectedProject.priceBrl)})</span>
                          </p>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            <Button
                              variant="carbon"
                              size="sm"
                              disabled={busyAction === 'pix_gen'}
                              onClick={() => handleGeneratePix(false)}
                            >
                              {busyAction === 'pix_gen' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <QrCode className="h-3.5 w-3.5" />
                              )}
                              <span>Gerar QR Pix</span>
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={busyAction === 'pix_send'}
                              onClick={() => handleGeneratePix(true)}
                            >
                              {busyAction === 'pix_send' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              <span>Gerar + Enviar Pix</span>
                            </Button>
                          </div>

                          {activePixResult && (
                            <div className="mt-2 space-y-2 rounded-[8px] border border-[#EAECF0] bg-white p-3 dark:border-slate-800 dark:bg-[#111622]">
                              <div className="flex items-center gap-3">
                                <img
                                  src={activePixResult.qrDataUrl}
                                  alt="QR Code Pix"
                                  className="h-20 w-20 rounded border border-[#EAECF0]"
                                />
                                <div className="min-w-0 flex-1 space-y-1 text-xs">
                                  <p className="font-mono font-semibold text-[#101828] dark:text-white">
                                    {formatBrl(activePixResult.charge.amountBrl)} · {activePixResult.charge.txid}
                                  </p>
                                  <div className="flex flex-wrap gap-1.5">
                                    <Button
                                      variant="secondary"
                                      size="xs"
                                      onClick={() => copyText('pix_payload', activePixResult.charge.pixPayload)}
                                    >
                                      {copiedId === 'pix_payload' ? (
                                        <Check className="h-3 w-3 text-[#16A36A]" />
                                      ) : (
                                        <Copy className="h-3 w-3" />
                                      )}
                                      <span>Copiar Pix</span>
                                    </Button>
                                    <a
                                      href={activePixResult.checkoutUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#EAECF0] px-2 text-xs hover:bg-[#F9FAFB] dark:border-slate-700"
                                    >
                                      <span>Checkout</span>
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  </div>
                                </div>
                              </div>
                              {activePixResult.charge.status !== 'paid' && (
                                <Button
                                  variant="primary"
                                  size="xs"
                                  className="w-full"
                                  disabled={busyAction === `confirm_${activePixResult.charge.id}`}
                                  onClick={() => handleConfirmChargePaid(activePixResult.charge.id)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Confirmar Pix Recebido & Entregar Site</span>
                                </Button>
                              )}
                            </div>
                          )}

                          {!activePixResult && selectedChargesForProject[0] && (
                            <div className="rounded-[8px] border border-[#EAECF0] bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-[#111622]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] text-[#667085]">
                                  Última cobrança: {selectedChargesForProject[0].txid}
                                </span>
                                <span
                                  className={`font-medium ${
                                    selectedChargesForProject[0].status === 'paid'
                                      ? 'text-[#16A36A]'
                                      : 'text-[#D97706]'
                                  }`}
                                >
                                  {selectedChargesForProject[0].status === 'paid' ? 'Pago' : 'Pendente'}
                                </span>
                              </div>
                              {selectedChargesForProject[0].status !== 'paid' && (
                                <Button
                                  variant="primary"
                                  size="xs"
                                  className="mt-2 w-full"
                                  disabled={busyAction === `confirm_${selectedChargesForProject[0].id}`}
                                  onClick={() => handleConfirmChargePaid(selectedChargesForProject[0].id)}
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Confirmar recebimento & Entregar</span>
                                </Button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </CardBody>
                  </Card>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SUBTAB 4: PIX RECEIVING, WEBHOOK & WHATSAPP DELIVERY SETTINGS         */}
      {/* ===================================================================== */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <Alert variant="warning" title="Transparência operacional & segurança de chip">
            Conexões WhatsApp via QR Code utilizam sessão não oficial e exigem ritmo humano (20–30 leads/dia por chip com intervalos variáveis). Os valores exibidos no Painel refletem exclusivamente cobranças Pix confirmadas no banco de dados.
          </Alert>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Chave Pix de recebimento"
                subtitle="Usada para gerar QR Codes BACEN EMV e códigos Copia e Cola em cada site."
              />
              <CardBody className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Select
                    label="Tipo de chave Pix"
                    value={pixKeyType}
                    onChange={(e) => setPixKeyType(e.target.value as SiteStudioConfig['pixKeyType'])}
                  >
                    <option value="cpf">CPF</option>
                    <option value="cnpj">CNPJ</option>
                    <option value="email">E-mail</option>
                    <option value="telefone">Telefone</option>
                    <option value="aleatoria">Chave aleatória (EVP)</option>
                  </Select>
                  <Input
                    label="Valor padrão por site (R$)"
                    type="number"
                    min={1}
                    value={defaultPriceBrl}
                    onChange={(e) => setDefaultPriceBrl(e.target.value)}
                  />
                </div>
                <Input
                  label="Chave Pix"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  placeholder="Digite sua chave Pix real"
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Nome do favorecido"
                    value={pixBeneficiaryName}
                    onChange={(e) => setPixBeneficiaryName(e.target.value)}
                    placeholder="Nome ou razão social"
                  />
                  <Input
                    label="Cidade do recebedor"
                    value={pixCity}
                    onChange={(e) => setPixCity(e.target.value)}
                    placeholder="SAO PAULO"
                  />
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Webhook Pix & entrega automática"
                subtitle="Receba confirmação automática de gateway (Mercado Pago, Asaas, Pagar.me) ou confirme manualmente."
              />
              <CardBody className="space-y-3">
                <Select
                  label="Provedor de confirmação Pix"
                  value={gatewayProvider}
                  onChange={(e) =>
                    setGatewayProvider(e.target.value as SiteStudioConfig['gatewayProvider'])
                  }
                >
                  <option value="pix_estatico_manual">Pix Direto + Confirmação Manual / Webhook Próprio</option>
                  <option value="mercadopago">Mercado Pago (Webhook)</option>
                  <option value="asaas">Asaas (Webhook)</option>
                  <option value="pagarme">Pagar.me (Webhook)</option>
                </Select>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-[#344054] dark:text-slate-300">
                    URL do Webhook (envie o cabeçalho X-Webhook-Token)
                  </label>
                  <div className="flex gap-2">
                    <Input value={webhookUrl} readOnly className="font-mono text-xs" />
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => copyText('wh_url', webhookUrl)}
                    >
                      {copiedId === 'wh_url' ? <Check className="h-4 w-4 text-[#16A36A]" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label={`Token secreto do Webhook ${config?.hasWebhookToken ? `(${config.webhookTokenMasked})` : ''}`}
                    type="password"
                    value={newWebhookToken}
                    onChange={(e) => setNewWebhookToken(e.target.value)}
                    placeholder={config?.hasWebhookToken ? 'Preencha para rotacionar' : 'Defina um segredo'}
                  />
                  <Input
                    label={`Access Token Gateway ${config?.hasGatewayAccessToken ? `(${config.gatewayAccessTokenMasked})` : '(opcional)'}`}
                    type="password"
                    value={newGatewayAccessToken}
                    onChange={(e) => setNewGatewayAccessToken(e.target.value)}
                    placeholder="Criptografado no servidor"
                  />
                </div>
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Padrões de disparo WhatsApp, SDR e mensagem de entrega"
              subtitle="Defina qual instância e agente SDR atendem as respostas e a mensagem enviada quando o Pix for confirmado."
            />
            <CardBody className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Select
                  label="WhatsApp padrão"
                  value={defaultInstanceId}
                  onChange={(e) => setDefaultInstanceId(e.target.value)}
                >
                  <option value="">Usar primeira conexão ativa</option>
                  {instances.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.status === 'connected' ? 'online' : 'offline'})
                    </option>
                  ))}
                </Select>
                <Select
                  label="Agente SDR padrão"
                  value={defaultAgentId}
                  onChange={(e) => setDefaultAgentId(e.target.value)}
                >
                  <option value="">Selecionar manualmente</option>
                  {aiAgents.map((ag) => (
                    <option key={ag.id} value={ag.id}>
                      {ag.name}
                    </option>
                  ))}
                </Select>
                <Input
                  label="Teto diário por campanha (leads/dia)"
                  type="number"
                  min={5}
                  max={200}
                  value={dailyProspectLimit}
                  onChange={(e) => setDailyProspectLimit(e.target.value)}
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#101828] dark:text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDeliverOnPix}
                  onChange={(e) => setAutoDeliverOnPix(e.target.checked)}
                  className="h-4 w-4 rounded border-[#D0D5DD] accent-[#16A36A]"
                />
                <span>Publicar site e enviar link + arquivo HTML automaticamente no WhatsApp ao confirmar Pix</span>
              </label>

              <Textarea
                label="Mensagem de entrega pós-pagamento (variáveis: {nome}, {empresa}, {site_url}, {download_url})"
                rows={3}
                value={deliveryTemplate}
                onChange={(e) => setDeliveryTemplate(e.target.value)}
              />

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={busyAction === 'save_settings'}
                >
                  {busyAction === 'save_settings' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Check className="h-4 w-4" />
                  )}
                  <span>Salvar configurações Pix e entrega</span>
                </Button>
              </div>
            </CardBody>
          </Card>
        </form>
      )}
    </div>
  );
}
