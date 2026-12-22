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
  Lock,
  BarChart3,
  Settings,
  Scale,
  Globe,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { SAAS_PLANS, isTabAllowedForPlan } from '../lib/plans';
import { isLegalProcessExclusiveUser } from '../lib/legalProcess';
import { isSiteStudioExclusiveUser } from '../lib/siteStudioAccess';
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
  theme?: 'light' | 'dark';
  onToggleTheme?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemDef {
  id: WorkspaceTab;
  label: string;
  icon: typeof LayoutDashboard;
}

interface NavSection {
  title: string;
  items: NavItemDef[];
}

const BASE_NAV_SECTIONS: NavSection[] = [
  {
    title: 'OPERAÇÃO',
    items: [
      { id: 'overview', label: 'Visão geral', icon: LayoutDashboard },
      { id: 'inbox', label: 'Conversas (Inbox)', icon: MessageSquare },
      { id: 'ai_agents', label: 'Agentes IA', icon: Sparkles },
      { id: 'templates', label: 'Modelos de envio', icon: FileText },
      { id: 'leads', label: 'Base de leads', icon: Users },
    ],
  },
  {
    title: 'EXECUÇÃO',
    items: [
      { id: 'connections', label: 'Conexões WhatsApp', icon: QrCode },
      { id: 'campaigns', label: 'Campanhas', icon: Send },
      { id: 'automations', label: 'Automações', icon: Workflow },
      { id: 'simulator', label: 'Testes e agente IA', icon: Bot },
    ],
  },
];

const MANAGEMENT_ITEMS: NavItemDef[] = [
  { id: 'reports', label: 'Relatórios', icon: BarChart3 },
  { id: 'billing', label: 'Plano e limites', icon: CreditCard },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

const ADMIN_NAV_ITEM: NavItemDef = {
  id: 'admin',
  label: 'Painel administrativo',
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
  const currentUserEmail = profile?.email || user?.email;
  const isLegalExclusive = isLegalProcessExclusiveUser(currentUserEmail);
  const isSiteStudioExclusive = isSiteStudioExclusiveUser(currentUserEmail);
  const managementItems =
    profile?.role === 'admin' ? [...MANAGEMENT_ITEMS, ADMIN_NAV_ITEM] : MANAGEMENT_ITEMS;

  const baseSections = BASE_NAV_SECTIONS.map((section) => {
    if (section.title === 'EXECUÇÃO') {
      const extraItems: NavItemDef[] = [];
      if (isSiteStudioExclusive) {
        extraItems.push({ id: 'site_studio' as WorkspaceTab, label: 'Site com IA', icon: Globe });
      }
      if (isLegalExclusive) {
        extraItems.push({ id: 'legal_process' as WorkspaceTab, label: 'Processos (DataJud)', icon: Scale });
      }
      if (extraItems.length > 0) {
        return {
          ...section,
          items: [...section.items, ...extraItems],
        };
      }
    }
    return section;
  });

  const sections: NavSection[] = [
    ...baseSections,
    {
      title: 'GESTÃO',
      items: managementItems,
    },
  ];

  function getMetricText(id: WorkspaceTab): string | null {
    switch (id) {
      case 'connections':
        return connectedCount > 0 ? `${connectedCount}` : null;
      case 'leads':
        return leadsCount > 0 ? `${leadsCount}` : null;
      case 'templates':
        if (pendingNoticesCount > 0) return `${pendingNoticesCount}`;
        if (pendingAiTemplatesCount > 0) return `${templatesCount + pendingAiTemplatesCount}`;
        return templatesCount > 0 ? `${templatesCount}` : null;
      case 'campaigns':
        return campaignsCount > 0 ? `${campaignsCount}` : null;
      case 'automations':
        return activeAutomationsCount > 0 ? `${activeAutomationsCount}` : null;
      case 'ai_agents':
        if (handoffAlertsCount > 0) return `${handoffAlertsCount}`;
        return activeAiSessionsCount > 0 ? `${activeAiSessionsCount}` : null;
      case 'inbox':
        if (handoffAlertsCount > 0) return `${handoffAlertsCount}`;
        return inboundCount > 0 ? `${inboundCount}` : null;
      case 'admin':
        return pendingRegistrationsCount > 0 ? `${pendingRegistrationsCount}` : null;
      default:
        return null;
    }
  }

  const renderRailContent = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div
        className={`flex h-full flex-col justify-between border-r border-[#EAECF0] bg-white transition-[width] duration-200 dark:border-slate-800 dark:bg-[#111622] ${
          isCompact ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          {/* Brand + Collapse Header */}
          <div
            className={`flex h-14 shrink-0 items-center border-b border-[#EAECF0] px-3.5 dark:border-slate-800 ${
              isCompact ? 'justify-center' : 'justify-between'
            }`}
          >
            {!isCompact ? (
              <div className="flex min-w-0 items-center gap-2.5">
                <img
                  src="/assets/aistudio/outvance_2f0c123e.jpeg"
                  alt="Outvance"
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 shrink-0 rounded-[7px] border border-[#EAECF0] object-cover dark:border-slate-700"
                />
                <div className="min-w-0">
                  <span className="font-display block truncate text-[14px] font-semibold tracking-tight text-[#101828] dark:text-white">
                    Outvance
                  </span>
                  {profile?.companyName && (
                    <span className="block truncate text-[11px] text-[#667085] dark:text-slate-400">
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
                className="cursor-pointer rounded-[7px] focus:outline-none"
              >
                <img
                  src="/assets/aistudio/outvance_2f0c123e.jpeg"
                  alt="Outvance"
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 rounded-[7px] border border-[#EAECF0] object-cover dark:border-slate-700"
                />
              </button>
            )}

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Fechar menu"
                className="cursor-pointer rounded-[7px] p-1.5 text-[#667085] hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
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
                  className="hidden lg:inline-flex cursor-pointer rounded-[7px] p-1.5 text-[#667085] transition-colors hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <PanelLeftClose className="h-4 w-4 stroke-[1.75]" />
                </button>
              )
            )}
          </div>

          {isCompact && (
            <div className="flex justify-center border-b border-[#EAECF0] py-2 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                title="Expandir barra lateral"
                aria-label="Expandir barra lateral"
                className="cursor-pointer rounded-[7px] p-1.5 text-[#667085] transition-colors hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <PanelLeftOpen className="h-4 w-4 stroke-[1.75]" />
              </button>
            </div>
          )}

          {/* Categorized Navigation */}
          <nav
            aria-label="Navegação principal"
            className="flex-1 overflow-y-auto px-2.5 py-3.5 space-y-4"
          >
            {sections.map((section, sIdx) => (
              <div
                key={section.title}
                className={
                  sIdx > 0 ? 'border-t border-[#EAECF0]/80 pt-3.5 dark:border-slate-800/80' : ''
                }
              >
                {!isCompact && (
                  <p className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-[#667085] dark:text-slate-500">
                    {section.title}
                  </p>
                )}
                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    const isLockedByPlan = !isTabAllowedForPlan(item.id, profile?.plan);
                    const metricText = isLockedByPlan ? null : getMetricText(item.id);
                    const isAlertBadge =
                      !isLockedByPlan &&
                      ((handoffAlertsCount > 0 && (item.id === 'ai_agents' || item.id === 'inbox')) ||
                        (pendingNoticesCount > 0 && item.id === 'templates') ||
                        (pendingRegistrationsCount > 0 && item.id === 'admin'));

                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={
                          isCompact
                            ? isLockedByPlan
                              ? `${item.label} (Plano Escala)`
                              : item.label
                            : undefined
                        }
                        onClick={() => {
                          onSelectTab(item.id);
                          onCloseMobile();
                        }}
                        className={`group relative flex w-full cursor-pointer items-center rounded-[7px] text-[13px] transition-colors duration-150 whitespace-nowrap ${
                          isCompact ? 'justify-center px-2 py-2.5' : 'justify-between px-2.5 py-[7px]'
                        } ${
                          isActive
                            ? 'bg-[#F2F4F7] font-medium text-[#101828] dark:bg-slate-800/90 dark:text-white'
                            : isLockedByPlan
                              ? 'font-normal text-[#667085] hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800/50 dark:hover:text-white'
                              : 'font-normal text-[#475467] hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-300 dark:hover:bg-slate-800/50 dark:hover:text-white'
                        }`}
                      >
                        {isActive && !isCompact && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-[#16A36A]"
                          />
                        )}
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className={`h-4 w-4 shrink-0 stroke-[1.75] ${
                              isActive
                                ? 'text-[#16A36A] dark:text-emerald-400'
                                : 'text-[#667085] group-hover:text-[#101828] dark:text-slate-400 dark:group-hover:text-white'
                            }`}
                            aria-hidden="true"
                          />
                          {!isCompact && <span className="truncate">{item.label}</span>}
                        </span>

                        {!isCompact && isLockedByPlan && (
                          <span className="ml-2 inline-flex shrink-0 items-center gap-1 rounded-[5px] border border-[#FDE68A] bg-[#FFFBEB] px-1.5 py-0.5 text-[10px] font-medium text-[#B45309] dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
                            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>Escala</span>
                          </span>
                        )}

                        {!isCompact && !isLockedByPlan && metricText && (
                          <span
                            className={`ml-2 shrink-0 rounded-[5px] px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                              isAlertBadge
                                ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] dark:bg-amber-950/40 dark:border-amber-800/60 dark:text-amber-300'
                                : isActive
                                  ? 'bg-white text-[#101828] border border-[#EAECF0] dark:bg-slate-900 dark:border-slate-700 dark:text-slate-200'
                                  : 'text-[#667085] dark:text-slate-400'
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

        {/* Clean Footer: Profile + Plan + Account Status + Utilities */}
        <div className="shrink-0 space-y-2.5 border-t border-[#EAECF0] bg-[#F9FAFB] p-3 dark:border-slate-800 dark:bg-[#0E131D]">
          {!isCompact && (
            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#EAECF0] bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-[#111622]">
              <button
                type="button"
                onClick={() => {
                  onSelectTab('billing');
                  onCloseMobile();
                }}
                className="flex items-center gap-1.5 text-[11px] font-medium text-[#101828] hover:text-[#16A36A] transition-colors dark:text-slate-200"
              >
                <span>Plano {planName}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectTab('connections');
                  onCloseMobile();
                }}
                className="inline-flex items-center gap-1.5 text-[11px] text-[#667085] hover:text-[#101828] transition-colors dark:text-slate-400 dark:hover:text-white"
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    connectedCount > 0 ? 'bg-[#16A36A]' : 'bg-[#D97706]'
                  }`}
                  aria-hidden="true"
                />
                <span className="tabular-nums">
                  {connectedCount > 0
                    ? `${connectedCount} online`
                    : profile?.accessStatus === 'approved' || profile?.role === 'admin'
                      ? 'Conta ativa'
                      : 'Pendente'}
                </span>
              </button>
            </div>
          )}

          {/* Profile */}
          <div className={`flex items-center ${isCompact ? 'justify-center' : 'gap-2.5 px-0.5'}`}>
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={profile?.displayName || user.displayName || 'Usuário'}
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-[7px] border border-[#EAECF0] object-cover dark:border-slate-700"
              />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] bg-[#101828] text-[11px] font-semibold text-white dark:bg-white dark:text-[#101828]">
                {(profile?.displayName || user.displayName || user.email || 'U')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
            )}
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[#101828] dark:text-white">
                  {profile?.displayName || user.displayName || 'Operador'}
                </p>
                <p className="truncate text-[11px] text-[#667085] dark:text-slate-400">
                  {user.email}
                </p>
              </div>
            )}
          </div>

          {/* Theme + Sign Out */}
          <div className={`flex items-center gap-1.5 ${isCompact ? 'flex-col' : ''}`}>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                title={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
                aria-label={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}
                className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] border border-[#EAECF0] bg-white px-2.5 text-xs font-medium text-[#475467] transition-colors hover:bg-[#F9FAFB] hover:text-[#101828] dark:border-slate-800 dark:bg-[#111622] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white ${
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
              className={`inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] border border-[#EAECF0] bg-white px-2.5 text-xs font-medium text-[#475467] transition-colors hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C] dark:border-slate-800 dark:bg-[#111622] dark:text-slate-300 dark:hover:border-red-900 dark:hover:bg-red-950/30 dark:hover:text-red-300 ${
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
            className="fixed inset-0 bg-[#101828]/40 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 h-[100dvh] max-w-[85vw]">{renderRailContent(true)}</aside>
        </div>
      )}
    </>
  );
}
