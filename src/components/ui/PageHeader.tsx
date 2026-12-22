import React from 'react';
import { ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

export interface PageHeaderProps {
  icon?: React.ReactNode;
  iconTone?: 'green' | 'blue' | 'purple' | 'amber' | 'gray';
  title: string;
  subtitle?: string;
  breadcrumbs?: BreadcrumbItem[];
  status?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

const iconToneMap = {
  green: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#16A36A] dark:border-emerald-800/60 dark:bg-[#16A36A]/15 dark:text-emerald-400',
  blue: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#2563EB] dark:border-blue-800/60 dark:bg-blue-500/15 dark:text-blue-400',
  purple: 'border-[#DDD6FE] bg-[#F5F3FF] text-[#7C3AED] dark:border-violet-800/60 dark:bg-violet-500/15 dark:text-violet-400',
  amber: 'border-[#FDE68A] bg-[#FFFBEB] text-[#D97706] dark:border-amber-800/60 dark:bg-amber-500/15 dark:text-amber-400',
  gray: 'border-[#EAECF0] bg-[#F9FAFB] text-[#475467] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon,
  iconTone = 'gray',
  title,
  subtitle,
  breadcrumbs,
  status,
  actions,
  className = '',
}) => (
  <div
    className={`flex flex-col gap-3 border-b border-[#EAECF0] pb-4 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800 ${className}`}
  >
    <div className="min-w-0 space-y-1.5">
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#667085] dark:text-slate-400">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <ChevronRight className="h-3 w-3 text-[#98A2B3]" />}
              {crumb.onClick ? (
                <button
                  type="button"
                  onClick={crumb.onClick}
                  className="hover:text-[#101828] dark:hover:text-white transition-colors"
                >
                  {crumb.label}
                </button>
              ) : (
                <span className={idx === breadcrumbs.length - 1 ? 'font-medium text-[#344054] dark:text-slate-200' : ''}>
                  {crumb.label}
                </span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] border ${iconToneMap[iconTone]}`}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[20px] sm:text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[#101828] dark:text-white">
              {title}
            </h1>
            {status && <div className="shrink-0">{status}</div>}
          </div>
          {subtitle && (
            <p className="mt-1 text-[13px] leading-relaxed text-[#667085] dark:text-slate-400 max-w-3xl">
              {subtitle}
            </p>
          )}
        </div>
      </div>
    </div>
    {actions && (
      <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
    )}
  </div>
);
