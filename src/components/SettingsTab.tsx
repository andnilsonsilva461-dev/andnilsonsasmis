import { useState, type FormEvent } from 'react';
import { Check, Copy, Moon, Sun, ShieldCheck, Webhook } from 'lucide-react';
import type { UserProfile, WhatsAppInstance, WorkspaceTab } from '../types';
import { SAAS_PLANS } from '../lib/plans';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  PageHeader,
} from './ui';

interface SettingsTabProps {
  profile: UserProfile | null;
  instances: WhatsAppInstance[];
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  autoEngineEnabled: boolean;
  onToggleAutoEngine: (enabled: boolean) => void;
  onUpdateWorkspace: (data: { displayName: string; companyName: string }) => Promise<void>;
  onNavigate: (tab: WorkspaceTab) => void;
}

export function SettingsTab({
  profile,
  instances,
  theme,
  onToggleTheme,
  autoEngineEnabled,
  onToggleAutoEngine,
  onUpdateWorkspace,
  onNavigate,
}: SettingsTabProps) {
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [companyName, setCompanyName] = useState(profile?.companyName || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const planName = profile ? SAAS_PLANS[profile.plan]?.name || 'Pro' : 'Pro';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      await onUpdateWorkspace({ displayName, companyName });
      setFeedback({ type: 'success', text: 'Configurações do workspace salvas com sucesso.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao atualizar configurações.',
      });
    } finally {
      setSaving(false);
    }
  }

  function copyWebhook(instId: string, url: string) {
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedId(instId);
    setTimeout(() => setCopiedId(null), 1800);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Configurações"
        subtitle="Gerencie dados da conta, preferências visuais, motor de automação e URLs de webhook."
        actions={
          <Button variant="secondary" size="sm" onClick={() => onNavigate('billing')}>
            Plano {planName}
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <div className="space-y-6 lg:col-span-7">
          <Card padding="none">
            <CardHeader
              title="Organização e operador"
              subtitle="Informações exibidas na assinatura e cabeçalho da operação."
            />
            <CardBody>
              <form onSubmit={handleSave} className="space-y-4">
                {feedback && (
                  <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
                    {feedback.text}
                  </Alert>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    id="settings-display-name"
                    label="Nome do operador"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Seu nome completo"
                  />
                  <Input
                    id="settings-company-name"
                    label="Nome da empresa"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Ex: Nexora Digital"
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Input
                    label="E-mail da conta"
                    value={profile?.email || ''}
                    disabled
                  />
                  <Input
                    label="WhatsApp cadastrado"
                    value={profile?.whatsapp || 'Não informado'}
                    disabled
                  />
                </div>
                <div className="flex justify-end pt-1">
                  <Button type="submit" variant="primary" size="sm" disabled={saving}>
                    {saving ? 'Salvando...' : 'Salvar alterações'}
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>

          <Card padding="none">
            <CardHeader
              title="Webhooks de recebimento"
              subtitle="Endpoints disponíveis para gateways externos (Evolution, WPPConnect e Z-API)."
            />
            <CardBody className="space-y-3">
              {instances.length === 0 ? (
                <p className="text-xs text-[#667085] dark:text-slate-400">
                  Nenhuma instância cadastrada ainda. Conecte seu WhatsApp primeiro.
                </p>
              ) : (
                <div className="divide-y divide-[#EAECF0] rounded-[8px] border border-[#EAECF0] dark:divide-slate-800 dark:border-slate-800">
                  {instances.map((inst) => {
                    const webhookUrl = `${origin}/api/webhooks/whatsapp/${inst.id}`;
                    return (
                      <div
                        key={inst.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <Webhook className="h-3.5 w-3.5 text-[#667085]" />
                            <span className="text-xs font-medium text-[#101828] dark:text-white">
                              {inst.name}
                            </span>
                          </div>
                          <p className="truncate font-mono text-[11px] text-[#667085] dark:text-slate-400">
                            {webhookUrl}
                          </p>
                        </div>
                        <Button
                          size="xs"
                          variant="secondary"
                          onClick={() => copyWebhook(inst.id, webhookUrl)}
                        >
                          {copiedId === inst.id ? (
                            <>
                              <Check className="h-3 w-3 text-[#16A36A]" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copiar</span>
                            </>
                          )}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <Card padding="none">
            <CardHeader title="Aparência e preferências" />
            <CardBody className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className="text-[13px] font-medium text-[#101828] dark:text-white">
                    Tema da interface
                  </p>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Alterne entre modo claro corporativo e modo escuro.
                  </p>
                </div>
                <Button variant="secondary" size="sm" onClick={onToggleTheme}>
                  {theme === 'light' ? (
                    <>
                      <Moon className="h-3.5 w-3.5" />
                      <span>Modo escuro</span>
                    </>
                  ) : (
                    <>
                      <Sun className="h-3.5 w-3.5" />
                      <span>Modo claro</span>
                    </>
                  )}
                </Button>
              </div>

              <div className="border-t border-[#EAECF0] pt-4 flex items-center justify-between gap-4 dark:border-slate-800">
                <div>
                  <p className="text-[13px] font-medium text-[#101828] dark:text-white">
                    Motor de automação em tempo real
                  </p>
                  <p className="text-xs text-[#667085] dark:text-slate-400">
                    Processa respostas recebidas e follow-ups automáticos no navegador.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant={autoEngineEnabled ? 'subtle' : 'secondary'}
                  onClick={() => onToggleAutoEngine(!autoEngineEnabled)}
                >
                  {autoEngineEnabled ? 'Ativo' : 'Pausado'}
                </Button>
              </div>
            </CardBody>
          </Card>

          <Card padding="none">
            <CardHeader title="Status da conta e segurança" />
            <CardBody className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#667085] dark:text-slate-400">Plano atual</span>
                <Badge variant={profile?.plan === 'escala' ? 'green' : 'gray'}>
                  Plano {planName}
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#667085] dark:text-slate-400">Acesso</span>
                <Badge variant="green">
                  <ShieldCheck className="h-3 w-3" />
                  Aprovado
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#667085] dark:text-slate-400">Fila de disparos</span>
                <span className="font-medium text-[#101828] dark:text-white">
                  Contínua (sem limite diário fixo)
                </span>
              </div>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
