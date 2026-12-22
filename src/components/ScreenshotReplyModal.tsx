import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  ImagePlus,
  Loader2,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { copyTextToClipboard } from '../lib/clipboard';
import { formatPhoneDisplay } from '../lib/spintax';
import type { AIAgent } from '../types';
import { Alert, Badge, Button, Input, Select, Textarea } from './ui';

export interface ScreenshotReplyContext {
  phone?: string;
  leadId?: string;
  leadName?: string;
  companyName?: string;
  preferredAgentId?: string;
}

interface ScreenshotReplyModalProps {
  open: boolean;
  onClose: () => void;
  agents: AIAgent[];
  context?: ScreenshotReplyContext | null;
  onUseReply?: (replyText: string) => void;
}

interface UploadedScreenshot {
  id: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
  previewUrl: string;
}

interface ScreenshotCoachResponse {
  ok: boolean;
  agentUsed: {
    id: string;
    name: string;
    companyName: string;
  };
  result: {
    clientTranscript: string;
    detectedStage: string;
    strategySummary: string;
    suggestedReply: string;
    alternativeReplies: Array<{
      label: string;
      message: string;
    }>;
  };
}

const MAX_IMAGES = 3;
const MAX_DIM = 1400;
const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|heic|heif|avif|bmp|gif)$/i;

function isLikelyImageFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase().trim();
  if (mime.startsWith('image/')) return true;
  if (!mime && IMAGE_EXT_REGEX.test(file.name || '')) return true;
  // Many Android/iOS pickers omit MIME or send generic octet-stream for gallery images
  if (mime === 'application/octet-stream' && IMAGE_EXT_REGEX.test(file.name || '')) return true;
  return !mime && file.size > 0;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('INVALID_IMAGE_DECODE'));
    image.src = src;
  });
}

async function fileToCompressedScreenshot(file: File): Promise<UploadedScreenshot> {
  const rawType = (file.type || '').toLowerCase().trim();
  const isNativeSupported =
    rawType === 'image/png' ||
    rawType === 'image/jpeg' ||
    rawType === 'image/jpg' ||
    rawType === 'image/webp';

  let objectUrl: string | null = null;
  let loadedImg: HTMLImageElement | null = null;
  let fallbackDataUrl: string | null = null;

  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      objectUrl = URL.createObjectURL(file);
      try {
        loadedImg = await loadImageElement(objectUrl);
      } catch {
        // Fallback to FileReader below
        loadedImg = null;
      }
    }

    if (!loadedImg) {
      fallbackDataUrl = await readFileAsDataUrl(file);
      loadedImg = await loadImageElement(fallbackDataUrl);
    }
  } catch (err) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const isHeic =
      rawType.includes('heic') ||
      rawType.includes('heif') ||
      /\.(heic|heif)$/i.test(file.name || '');
    if (isHeic) {
      throw new Error(
        'Formato HEIC não suportado neste navegador. Envie um print padrão (PNG/JPG) da galeria.'
      );
    }
    throw new Error(
      err instanceof Error && err.message !== 'INVALID_IMAGE_DECODE'
        ? err.message
        : 'Não foi possível abrir esta imagem. Tente selecionar um print em PNG ou JPG.'
    );
  }

  try {
    const imgW = loadedImg.naturalWidth || loadedImg.width || 1;
    const imgH = loadedImg.naturalHeight || loadedImg.height || 1;
    const scale = Math.min(1, MAX_DIM / Math.max(imgW, imgH));
    const needsConversion = !isNativeSupported || scale < 1 || file.size > 1_200_000;

    let finalMime: 'image/png' | 'image/jpeg' | 'image/webp' =
      rawType === 'image/png'
        ? 'image/png'
        : rawType === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';

    let finalDataUrl = '';

    if (needsConversion) {
      const targetW = Math.max(1, Math.round(imgW * scale));
      const targetH = Math.max(1, Math.round(imgH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(loadedImg, 0, 0, targetW, targetH);
        finalMime = rawType === 'image/png' && file.size <= 900_000 ? 'image/png' : 'image/jpeg';
        finalDataUrl = canvas.toDataURL(finalMime, 0.84);
      }
    }

    if (!finalDataUrl) {
      finalDataUrl = fallbackDataUrl || (await readFileAsDataUrl(file));
    }

    const commaIdx = finalDataUrl.indexOf(',');
    const base64Data = commaIdx >= 0 ? finalDataUrl.slice(commaIdx + 1) : finalDataUrl;

    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: file.name || `print-${new Date().toLocaleTimeString('pt-BR')}.jpg`,
      mimeType: finalMime,
      base64Data,
      previewUrl: finalDataUrl,
    };
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

export function ScreenshotReplyModal({
  open,
  onClose,
  agents,
  context,
  onUseReply,
}: ScreenshotReplyModalProps) {
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  const [images, setImages] = useState<UploadedScreenshot[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string>(
    context?.preferredAgentId || agents.find((a) => a.enabled)?.id || agents[0]?.id || ''
  );
  const [extraNote, setExtraNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const [processingFiles, setProcessingFiles] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [coachData, setCoachData] = useState<ScreenshotCoachResponse | null>(null);
  const [editableReply, setEditableReply] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [supportsClipboardRead, setSupportsClipboardRead] = useState(false);

  useEffect(() => {
    setSupportsClipboardRead(
      typeof navigator !== 'undefined' &&
        typeof navigator.clipboard?.read === 'function'
    );
  }, []);

  // Only reset selectedAgentId/error when modal transitions from closed -> open
  // so background polling of agents doesn't overwrite user's choice.
  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setSelectedAgentId(
        context?.preferredAgentId ||
          agents.find((a) => a.enabled)?.id ||
          agents[0]?.id ||
          ''
      );
      setErrorMsg('');
    }
    wasOpenRef.current = open;
  }, [open, context?.preferredAgentId, agents]);

  const appendFiles = useCallback(
    async (files: FileList | File[]) => {
      const candidates = Array.from(files).filter(isLikelyImageFile);
      if (candidates.length === 0) {
        setErrorMsg('Selecione uma imagem válida da galeria ou arquivos (PNG, JPG, WEBP).');
        return;
      }

      setErrorMsg('');
      const remainingSlots = Math.max(0, MAX_IMAGES - images.length);
      if (remainingSlots === 0) {
        setErrorMsg(
          `Limite de ${MAX_IMAGES} prints por análise. Remova um print para adicionar outro.`
        );
        return;
      }

      const chosen = candidates.slice(0, remainingSlots);
      setProcessingFiles(true);
      try {
        const processed = await Promise.all(chosen.map(fileToCompressedScreenshot));
        setImages((prev) => [...prev, ...processed].slice(0, MAX_IMAGES));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar imagem selecionada.');
      } finally {
        setProcessingFiles(false);
      }
    },
    [images.length]
  );

  useEffect(() => {
    if (!open) return;
    function handleWindowPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        appendFiles(pastedFiles);
      }
    }

    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape' && !analyzing) {
        onClose();
      }
    }

    window.addEventListener('paste', handleWindowPaste);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('paste', handleWindowPaste);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open, analyzing, appendFiles, onClose]);

  if (!open) return null;

  async function handlePasteButton() {
    setErrorMsg('');
    if (!navigator.clipboard?.read) {
      setErrorMsg('Use "Escolher print" para selecionar a imagem direto da sua galeria.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          const ext = imgType.split('/')[1] || 'png';
          files.push(new File([blob], `print-colado.${ext}`, { type: imgType }));
        }
      }
      if (files.length === 0) {
        setErrorMsg('Nenhuma imagem encontrada na área de transferência. Selecione da galeria.');
        return;
      }
      await appendFiles(files);
    } catch {
      setErrorMsg(
        'Seu navegador bloqueou acesso automático ao colar. Toque em "Escolher print da galeria".'
      );
    }
  }

  async function handleAnalyze() {
    if (images.length === 0) {
      setErrorMsg('Envie pelo menos 1 print do que o cliente disse.');
      return;
    }

    setAnalyzing(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<ScreenshotCoachResponse>('/api/saas/ai/screenshot-coach', {
        method: 'POST',
        body: JSON.stringify({
          agentId: selectedAgentId || undefined,
          images: images.map((img) => ({
            mimeType: img.mimeType,
            data: img.base64Data,
          })),
          extraNote: extraNote.trim() || undefined,
          phone: context?.phone || undefined,
          leadId: context?.leadId || undefined,
          leadName: context?.leadName || undefined,
          companyName: context?.companyName || undefined,
        }),
      });
      setCoachData(res);
      setEditableReply(res.result.suggestedReply || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao analisar print com o agente.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleCopy(key: string, text: string) {
    if (!text.trim()) return;
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } else {
      setErrorMsg('Não foi possível copiar automaticamente. Selecione e copie o texto da caixa.');
    }
  }

  function handleResetAnalysis() {
    setImages([]);
    setExtraNote('');
    setCoachData(null);
    setEditableReply('');
    setErrorMsg('');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#101828]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="screenshot-coach-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !analyzing) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[94dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[16px] border border-[#EAECF0] bg-white shadow-2xl sm:max-h-[90dvh] sm:rounded-[12px] dark:border-slate-700 dark:bg-[#111622]">
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#EAECF0] bg-[#F9FAFB] px-4 py-3.5 sm:px-5 sm:py-4 dark:border-slate-800 dark:bg-[#0E131D]">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-[#EAECF0] bg-white text-[#16A36A] dark:border-slate-700 dark:bg-[#111622] dark:text-emerald-400">
              <Camera className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="screenshot-coach-title"
                className="font-display text-sm sm:text-base font-semibold text-[#101828] dark:text-white leading-snug"
              >
                Responder por Print (WhatsApp fora do ar)
              </h3>
              <p className="text-xs text-[#475467] dark:text-slate-400">
                Envie o print do que o cliente disse e o agente gera exatamente o que você deve responder.
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="icon"
            onClick={onClose}
            disabled={analyzing}
            aria-label="Fechar janela de print"
            className="h-11 w-11 sm:h-9 sm:w-9 shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pb-6 sm:p-5">
          {context?.phone && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-[#0E131D]">
              <span className="text-[#475467] dark:text-slate-300">
                Conversa vinculada:{' '}
                <strong className="text-[#101828] dark:text-white">
                  {context.leadName || formatPhoneDisplay(context.phone)}
                </strong>{' '}
                <span className="font-mono text-[#667085] dark:text-slate-400">
                  ({formatPhoneDisplay(context.phone)})
                </span>
              </span>
              <span className="text-[#667085] dark:text-slate-400">
                Preços e histórico do lead aplicados automaticamente
              </span>
            </div>
          )}

          {/* Upload / Drop / Tap Area (uses native label -> sr-only input for 100% iOS/Android compatibility) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files?.length) {
                appendFiles(e.dataTransfer.files);
              }
            }}
            className={`rounded-[10px] border border-dashed p-4 sm:p-5 text-center transition-colors ${
              dragging
                ? 'border-[#16A36A] bg-[#ECFDF5]/60 dark:bg-[#16A36A]/10'
                : 'border-[#D0D5DD] bg-[#F9FAFB] hover:border-[#98A2B3] dark:border-slate-700 dark:bg-[#0E131D]'
            }`}
          >
            <input
              id={fileInputId}
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) {
                  appendFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />

            <div className="space-y-2.5">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#EAECF0] bg-white text-[#16A36A] dark:border-slate-700 dark:bg-[#111622] dark:text-emerald-400">
                {processingFiles ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
                )}
              </div>

              <p className="text-sm font-semibold text-[#101828] dark:text-white">
                <span className="sm:hidden">Toque abaixo para enviar o print da galeria</span>
                <span className="hidden sm:inline">
                  Arraste o(s) print(s) aqui ou aperte{' '}
                  <kbd className="rounded-[6px] border border-[#EAECF0] bg-white px-1.5 py-0.5 font-mono text-xs text-[#101828] dark:border-slate-700 dark:bg-[#111622] dark:text-slate-100">
                    Ctrl+V
                  </kbd>{' '}
                  para colar
                </span>
              </p>

              <p className="text-xs text-[#667085] dark:text-slate-400">
                Aceita até {MAX_IMAGES} imagens da conversa do cliente (PNG, JPG ou WEBP).
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <label
                  htmlFor={fileInputId}
                  className="inline-flex min-h-[44px] sm:min-h-[36px] cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-[#EAECF0] bg-white px-4 py-2 text-xs sm:text-sm font-medium text-[#101828] transition-colors hover:border-slate-300 hover:bg-[#F9FAFB] dark:border-slate-700 dark:bg-[#111622] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <ImagePlus className="h-4 w-4 text-[#16A36A]" aria-hidden="true" />
                  <span>{processingFiles ? 'Carregando imagem...' : 'Escolher print da galeria'}</span>
                </label>

                {supportsClipboardRead && (
                  <Button
                    variant="secondary"
                    size="md"
                    onClick={handlePasteButton}
                    disabled={processingFiles}
                    className="min-h-[44px] sm:min-h-[36px]"
                  >
                    <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
                    <span>Colar imagem</span>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Image Thumbnails */}
          {images.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#667085] dark:text-slate-400">
                <span className="font-mono tabular-nums">
                  {images.length} {images.length === 1 ? 'print anexado' : 'prints anexados'} (máx. {MAX_IMAGES})
                </span>
                <button
                  type="button"
                  onClick={() => setImages([])}
                  className="cursor-pointer py-1 font-medium text-[#475467] underline hover:text-[#101828] dark:text-slate-300 dark:hover:text-white"
                >
                  Limpar imagens
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                {images.map((img, index) => (
                  <div
                    key={img.id}
                    className="relative overflow-hidden rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] dark:border-slate-800 dark:bg-[#0E131D]"
                  >
                    <img
                      src={img.previewUrl}
                      alt={`Print ${index + 1} da conversa`}
                      referrerPolicy="no-referrer"
                      className="h-28 sm:h-36 w-full bg-[#F9FAFB] object-contain dark:bg-[#0B0F17]"
                    />
                    <div className="flex items-center justify-between gap-2 border-t border-[#EAECF0] px-2.5 py-1.5 text-xs dark:border-slate-800">
                      <span className="truncate font-medium text-[#475467] dark:text-slate-300">
                        Print {index + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setImages((prev) => prev.filter((item) => item.id !== img.id))
                        }
                        aria-label={`Remover print ${index + 1}`}
                        className="inline-flex h-8 w-8 sm:h-6 sm:w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[#667085] hover:bg-[#FEE2E2]/60 hover:text-[#DC2626] dark:text-slate-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Agent & Extra Note */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {agents.length > 0 ? (
              <Select
                id="screenshot-agent-select"
                label="Agente que vai sugerir a resposta"
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
                className="min-h-[42px] sm:min-h-0"
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — {a.companyName}
                  </option>
                ))}
              </Select>
            ) : (
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#344054] dark:text-slate-300">
                  Agente que vai sugerir a resposta
                </span>
                <div className="flex min-h-[42px] sm:h-10 items-center rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] px-3 text-xs text-[#667085] dark:border-slate-700 dark:bg-[#0E131D] dark:text-slate-400">
                  Consultor Padrão Outvance (nenhum agente extra cadastrado)
                </div>
              </div>
            )}

            <Input
              id="screenshot-extra-note"
              label="Observação opcional para o agente"
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder="Ex: Cliente achou caro, manter valor cheio..."
              className="min-h-[42px] sm:min-h-0"
            />
          </div>

          {errorMsg && <Alert variant="error">{errorMsg}</Alert>}

          {/* Action Buttons */}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            {coachData ? (
              <Button
                variant="secondary"
                size="md"
                onClick={handleResetAnalysis}
                disabled={analyzing}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0"
              >
                Limpar e enviar outro print
              </Button>
            ) : (
              <span className="text-xs text-[#667085] dark:text-slate-400">
                <span className="hidden sm:inline">
                  Dica: você pode colar prints direto da área de transferência com Ctrl+V.
                </span>
                <span className="sm:hidden">
                  Tire o print no WhatsApp, toque em &quot;Escolher print da galeria&quot; e clique abaixo.
                </span>
              </span>
            )}

            <Button
              variant="primary"
              size="lg"
              disabled={analyzing || processingFiles || images.length === 0}
              onClick={handleAnalyze}
              className="w-full sm:w-auto min-h-[46px] sm:min-h-[40px]"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Lendo print e gerando resposta...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Analisar print e gerar resposta</span>
                </>
              )}
            </Button>
          </div>

          {/* Result Panel */}
          {coachData && (
            <div className="space-y-4 border-t border-[#EAECF0] pt-4 dark:border-slate-800">
              <div className="grid grid-cols-1 gap-0 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#EAECF0] dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0E131D]">
                <div className="space-y-1.5 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#667085] dark:text-slate-400">
                      O que o cliente disse no print
                    </span>
                    <Badge variant="blue">{coachData.result.detectedStage}</Badge>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#101828] dark:text-slate-200">
                    {coachData.result.clientTranscript}
                  </p>
                </div>

                <div className="space-y-1.5 p-3.5">
                  <span className="block text-xs font-semibold text-[#667085] dark:text-slate-400">
                    Leitura do agente ({coachData.agentUsed.name})
                  </span>
                  <p className="text-xs leading-relaxed text-[#475467] dark:text-slate-300">
                    {coachData.result.strategySummary}
                  </p>
                </div>
              </div>

              {/* Main Suggested Reply */}
              <div className="space-y-2.5 rounded-[10px] border border-[#16A36A]/35 bg-[#ECFDF5]/60 p-3.5 sm:p-4 dark:border-emerald-700/60 dark:bg-[#16A36A]/10">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <label
                    htmlFor="screenshot-suggested-reply"
                    className="text-xs font-semibold text-[#166534] dark:text-emerald-300"
                  >
                    O que você vai responder (pronto para enviar)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleCopy('main', editableReply)}
                      className="min-h-[40px] sm:min-h-0 flex-1 sm:flex-none"
                    >
                      {copiedKey === 'main' ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copiado!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copiar resposta</span>
                        </>
                      )}
                    </Button>

                    {onUseReply && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          onUseReply(editableReply.trim());
                          onClose();
                        }}
                        className="min-h-[40px] sm:min-h-0 flex-1 sm:flex-none"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Usar no envio</span>
                      </Button>
                    )}
                  </div>
                </div>

                <Textarea
                  id="screenshot-suggested-reply"
                  rows={4}
                  value={editableReply}
                  onChange={(e) => setEditableReply(e.target.value)}
                />
              </div>

              {/* Alternative Replies */}
              {coachData.result.alternativeReplies.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#475467] dark:text-slate-300">
                    Outras opções de resposta
                  </p>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {coachData.result.alternativeReplies.map((alt, idx) => {
                      const altKey = `alt-${idx}`;
                      return (
                        <div
                          key={altKey}
                          className="flex flex-col justify-between space-y-2 rounded-[10px] border border-[#EAECF0] bg-[#F9FAFB] p-3.5 dark:border-slate-800 dark:bg-[#0E131D]"
                        >
                          <div className="space-y-1.5">
                            <Badge variant="purple">{alt.label}</Badge>
                            <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#101828] dark:text-slate-200">
                              {alt.message}
                            </p>
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleCopy(altKey, alt.message)}
                              className="min-h-[38px] sm:min-h-0"
                            >
                              {copiedKey === altKey ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#16A36A]" aria-hidden="true" />
                                  <span>Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Copiar</span>
                                </>
                              )}
                            </Button>
                            {onUseReply && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  onUseReply(alt.message);
                                  onClose();
                                }}
                                className="min-h-[38px] sm:min-h-0"
                              >
                                Usar esta
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
