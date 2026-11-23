import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  QrCode,
  Users,
  Send,
  MessageSquare,
  Workflow,
  CreditCard,
  UserCheck,
  LogOut,
  X,
  Bot,
  Sparkles,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { SAAS_PLANS } from '../lib/plans';
import type { UserProfile, WorkspaceTab } from '../types';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  user: User;
  profile: UserProfile | null;
  onSignOut: () => Promise<void>;
  connectedCount: number;
  leadsCount: number;
  templatesCount?: number;
  pendingAiTemplatesCount?: number;
  pendingNoticesCount?: number;
  campaignsCount: number;
  inboundCount: number;
  activeAutomationsCount: number;
  activeAiSessionsCount?: number;
  handoffAlertsCount?: number;
  pendingRegistrationsCount?: number;
  sentTodayTotal?: number;
  dailyLimit?: number;
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemDef {
  id: WorkspaceTab;
  label: string;
  stepPrefix?: string;
  icon: typeof LayoutDashboard;
}

interface NavSection {
  title: string;
  items: NavItemDef[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'OPERAÇÃO',
    items: [
      {
        id: 'overview',
        label: 'Visão Geral',
        icon: LayoutDashboard,
      },
      {
        id: 'inbox',
        label: 'Conversas (Inbox)',
        icon: MessageSquare,
      },
      {
        id: 'ai_agents',
        label: 'Agentes IA & Funil',
        icon: Sparkles,
      },
      {
        id: 'templates',
        label: 'Modelos de Envio',
        icon: FileText,
      },
    ],
  },
  {
    title: 'FLUXO DE EXECUÇÃO',
    items: [
      {
        id: 'connections',
        stepPrefix: '1',
        label: 'Conectar WhatsApp',
        icon: QrCode,
      },
      {
        id: 'leads',
        stepPrefix: '2',
        label: 'Base de Leads',
        icon: Users,
      },
      {
        id: 'campaigns',
        stepPrefix: '3',
        label: 'Campanhas',
        icon: Send,
      },
      {
        id: 'automations',
        stepPrefix: '4',
        label: 'Automações',
        icon: Workflow,
      },
      {
        id: 'simulator',
        stepPrefix: '5',
        label: 'Teste & Agente IA',
        icon: Bot,
      },
    ],
  },
];

const ACCOUNT_ITEMS: NavItemDef[] = [
  {
    id: 'billing',
    label: 'Plano & Limites',
    icon: CreditCard,
  },
];

const ADMIN_NAV_ITEM: NavItemDef = {
  id: 'admin',
  label: 'Painel Admin',
  icon: UserCheck,
};

export function Sidebar({
  activeTab,
  onSelectTab,
  user,
  profile,
  onSignOut,
  connectedCount,
  leadsCount,
  templatesCount = 0,
  pendingAiTemplatesCount = 0,
  pendingNoticesCount = 0,
  campaignsCount,
  inboundCount,
  activeAutomationsCount,
  activeAiSessionsCount = 0,
  handoffAlertsCount = 0,
  pendingRegistrationsCount = 0,
  sentTodayTotal = 0,
  dailyLimit = 1000,
  theme = 'light',
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('outvance_rail_collapsed') === '1';
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('outvance_rail_collapsed', collapsed ? '1' : '0');
    } catch {
      // ignore storage error
    }
  }, [collapsed]);

  const planName = profile ? SAAS_PLANS[profile.plan]?.name || 'Pro' : 'Pro';
  const accountItems =
    profile?.role === 'admin' ? [...ACCOUNT_ITEMS, ADMIN_NAV_ITEM] : ACCOUNT_ITEMS;

  const sections: NavSection[] = [
    ...NAV_SECTIONS,
    {
      title: 'CONTA',
      items: accountItems,
    },
  ];

  const usagePercent = Math.min(100, Math.round((sentTodayTotal / Math.max(1, dailyLimit)) * 100));

  function getMetricText(id: WorkspaceTab): string | null {
    switch (id) {
      case 'connections':
        return connectedCount > 0 ? `${connectedCount} on` : null;
      case 'leads':
        return leadsCount > 0 ? `${leadsCount}` : null;
      case 'templates':
        if (pendingNoticesCount > 0) return `${pendingNoticesCount}!`;
        if (pendingAiTemplatesCount > 0) return `${templatesCount}+${pendingAiTemplatesCount}`;
        return templatesCount > 0 ? `${templatesCount}` : null;
      case 'campaigns':
        return campaignsCount > 0 ? `${campaignsCount}` : null;
      case 'automations':
        return activeAutomationsCount > 0 ? `${activeAutomationsCount}` : null;
      case 'ai_agents':
        if (handoffAlertsCount > 0) return `${handoffAlertsCount}!`;
        return activeAiSessionsCount > 0 ? `${activeAiSessionsCount}` : null;
      case 'inbox':
        if (handoffAlertsCount > 0) return `${handoffAlertsCount}!`;
        return inboundCount > 0 ? `${inboundCount}` : null;
      case 'admin':
        return pendingRegistrationsCount > 0 ? `${pendingRegistrationsCount}!` : null;
      case 'billing':
        return planName;
      default:
        return null;
    }
  }

  const renderRailContent = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div
        className={`flex h-full flex-col justify-between border-r border-[#E2E5EB] bg-white transition-[width] duration-200 dark:border-slate-800 dark:bg-[#101726] ${
          isCompact ? 'w-[70px]' : 'w-[248px]'
        }`}
      >
        {/* Top Brand + Collapse Control */}
        <div className="flex flex-col min-h-0 flex-1">
          <div
            className={`flex h-14 shrink-0 items-center border-b border-[#E2E5EB] px-3.5 dark:border-slate-800 ${
              isCompact ? 'justify-center' : 'justify-between'
            }`}
          >
            {!isCompact ? (
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src="/assets/aistudio/outvance_2f0c123e.jpeg"
                  alt="Outvance"
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 shrink-0 rounded-[8px] border border-[#E2E5EB] object-cover dark:border-slate-700"
                />
                <div className="min-w-0">
                  <span className="font-display block truncate text-[15px] font-bold tracking-tight text-[#090D16] dark:text-white">
                    Outvance
                  </span>
                  {profile?.companyName && (
                    <span className="block truncate text-[11px] font-medium text-[#64748B] dark:text-slate-400">
                      {profile.companyName}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                title="Expandir menu Outvance"
                className="cursor-pointer rounded-[8px] focus:outline-none"
              >
                <img
                  src="/assets/aistudio/outvance_2f0c123e.jpeg"
                  alt="Outvance"
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-[8px] border border-[#E2E5EB] object-cover dark:border-slate-700"
                />
              </button>
            )}

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Fechar menu"
                className="cursor-pointer rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#F1F3F5] hover:text-[#090D16] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-[18px] w-[18px] stroke-[1.75]" />
              </button>
            ) : (
              !isCompact && (
                <button
                  type="button"
                  onClick={() => setCollapsed(true)}
                  title="Recolher barra lateral"
                  aria-label="Recolher barra lateral"
                  className="hidden lg:inline-flex cursor-pointer rounded-[8px] p-1.5 text-[#64748B] transition-colors hover:bg-[#F1F3F5] hover:text-[#090D16] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <PanelLeftClose className="h-4 w-4 stroke-[1.75]" />
                </button>
              )
            )}
          </div>

          {isCompact && (
            <div className="flex justify-center border-b border-[#E2E5EB] py-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                title="Expandir barra lateral"
                aria-label="Expandir barra lateral"
                className="cursor-pointer rounded-[8px] p-1.5 text-[#64748B] transition-colors hover:bg-[#F1F3F5] hover:text-[#090D16] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <PanelLeftOpen className="h-4 w-4 stroke-[1.75]" />
              </button>
            </div>
          )}

          {/* Navigation Sections */}
          <nav
            aria-label="Navegação principal"
            className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5"
          >
            {sections.map((section) => (
              <div key={section.title} className="space-y-1">
                {!isCompact && (
                  <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748B] dark:text-slate-500">
                    {section.title}
                  </p>
                )}
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    const metricText = getMetricText(item.id);
                    const isAlertBadge =
                      (handoffAlertsCount > 0 && (item.id === 'ai_agents' || item.id === 'inbox')) ||
                      (pendingNoticesCount > 0 && item.id === 'templates') ||
                      (pendingRegistrationsCount > 0 && item.id === 'admin');

                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={isCompact ? item.label : undefined}
                        onClick={() => {
                          onSelectTab(item.id);
                          onCloseMobile();
                        }}
                        className={`group flex w-full cursor-pointer items-center rounded-[8px] text-[13px] transition-colors duration-150 whitespace-nowrap ${
                          isCompact ? 'justify-center px-2 py-2.5' : 'justify-between px-2.5 py-2'
                        } ${
                          isActive
                            ? 'bg-[#090D16] font-semibold text-white dark:bg-white dark:text-[#090D16]'
                            : 'font-medium text-[#475569] hover:bg-[#F1F3F5] hover:text-[#090D16] dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-[17px] w-[17px] shrink-0 stroke-[1.75] ${
                              isActive
                                ? 'text-white dark:text-[#090D16]'
                                : 'text-[#64748B] group-hover:text-[#090D16] dark:text-slate-400 dark:group-hover:text-white'
                            }`}
                            aria-hidden="true"
                          />
                          {!isCompact && (
                            <span className="truncate">
                              {item.stepPrefix ? (
                                <>
                                  <span
                                    className={`mr-1.5 font-mono text-[11px] tabular-nums ${
                                      isActive
                                        ? 'text-slate-300 dark:text-slate-500'
                                        : 'text-[#64748B] dark:text-slate-500'
                                    }`}
                                  >
                                    {item.stepPrefix}.
                                  </span>
                                  {item.label}
                                </>
                              ) : (
                                item.label
                              )}
                            </span>
                          )}
                        </span>

                        {!isCompact && metricText && (
                          <span
                            className={`ml-2 shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                              isAlertBadge
                                ? isActive
                                  ? 'text-amber-300 dark:text-amber-600'
                                  : 'text-[#D97706] dark:text-amber-400'
                                : isActive
                                  ? 'text-slate-300 dark:text-slate-600'
                                  : 'text-[#64748B] dark:text-slate-400'
                            }`}
                          >
                            {metricText}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Integrated Workspace Console Footer (Quota + Theme + Account) */}
        <div className="shrink-0 space-y-2.5 border-t border-[#E2E5EB] bg-[#F8F9FB] p-3 dark:border-slate-800 dark:bg-[#0D1321]">
          {!isCompact && (
            <button
              type="button"
              onClick={() => {
                onSelectTab('billing');
                onCloseMobile();
              }}
              className="w-full cursor-pointer rounded-[8px] border border-[#E2E5EB] bg-white px-2.5 py-2 text-left transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-[#101726] dark:hover:border-slate-700"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-medium text-[#475569] dark:text-slate-400">
                  Envios hoje
                </span>
                <span className="font-mono font-semibold tabular-nums text-[#090D16] dark:text-white">
                  {sentTodayTotal}/{dailyLimit}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-[4px] bg-[#E2E5EB] dark:bg-slate-800">
                <div
                  className={`h-full transition-all duration-150 ${
                    usagePercent >= 85 ? 'bg-[#D97706]' : 'bg-[#16A34A]'
                  }`}
                  style={{ width: `${usagePercent}%` }}
                />
              </div>
            </button>
          )}

          {/* User Profile Row */}
          <div className={`flex items-center ${isCompact ? 'justify-center' : 'gap-2.5 px-1'}`}>
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={profile?.displayName || user.displayName || 'Usuário'}
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-[8px] border border-[#E2E5EB] object-cover dark:border-slate-700"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[#090D16] text-xs font-bold text-white dark:bg-white dark:text-[#090D16]">
                {(profile?.displayName || user.displayName || user.email || 'U')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            )}
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#090D16] dark:text-white">
                  {profile?.displayName || user.displayName || 'Operador'}
                </p>
                <p className="truncate text-[11px] text-[#64748B] dark:text-slate-400">
                  {user.email}
                </p>
              </div>
            )}
          </div>

          {/* Theme + Sign Out Utility Strip */}
          <div className={`flex items-center gap-1.5 ${isCompact ? 'flex-col' : ''}`}>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
                aria-label={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
                className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#E2E5EB] bg-white px-2.5 text-xs font-medium text-[#475569] transition-colors hover:bg-[#F1F3F5] hover:text-[#090D16] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white ${
                  isCompact ? 'w-10' : 'flex-1'
                }`}
              >
                {theme === 'light' ? (
                  <Moon className="h-3.5 w-3.5 stroke-[1.75]" />
                ) : (
                  <Sun className="h-3.5 w-3.5 stroke-[1.75]" />
                )}
                {!isCompact && <span>{theme === 'light' ? 'Escuro' : 'Claro'}</span>}
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              title="Sair da conta"
              aria-label="Sair da conta"
              className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#E2E5EB] bg-white px-2.5 text-xs font-medium text-[#475569] transition-colors hover:border-red-200 hover:bg-[#FEE2E2]/50 hover:text-[#B91C1C] dark:border-slate-700 dark:bg-[#101726] dark:text-slate-300 dark:hover:border-red-900 dark:hover:bg-red-950/30 dark:hover:text-red-300 ${
                isCompact ? 'w-10' : 'flex-1'
              }`}
            >
              <LogOut className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden="true" />
              {!isCompact && <span>Sair</span>}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <>
      <aside className="sticky top-0 hidden h-screen shrink-0 lg:block">
        {renderRailContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-[100dvh] max-w-[85vw]">{renderRailContent(true)}</aside>
        </div>
      )}
    </>
  );
}
