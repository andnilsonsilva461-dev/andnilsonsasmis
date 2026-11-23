import React from 'react';

export interface PageHeaderProps {
  icon: React.ReactNode;
  iconTone?: 'green' | 'blue' | 'purple' | 'amber' | 'gray';
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  className?: string;
}

const iconToneMap = {
  green: 'border-[#BBF7D0] bg-[#DCFCE7]/65 text-[#16A34A] dark:border-emerald-800/60 dark:bg-[#16A34A]/15 dark:text-emerald-400',
  blue: 'border-[#BFDBFE] bg-[#DBEAFE]/65 text-[#2563EB] dark:border-blue-800/60 dark:bg-blue-500/15 dark:text-blue-400',
  purple: 'border-[#DDD6FE] bg-[#EDE9FE]/65 text-[#7C3AED] dark:border-violet-800/60 dark:bg-violet-500/15 dark:text-violet-400',
  amber: 'border-[#FDE68A] bg-[#FEF3C7]/65 text-[#D97706] dark:border-amber-800/60 dark:bg-amber-500/15 dark:text-amber-400',
  gray: 'border-[#E2E5EB] bg-[#F1F3F5] text-[#475569] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon,
  iconTone = 'green',
  title,
  subtitle,
  actions,
  className = '',
}) => (
  <div
    className={`flex flex-col gap-4 border-b border-[#E2E5EB] pb-5 sm:flex-row sm:items-end sm:justify-between dark:border-slate-800 ${className}`}
  >
    <div className="flex items-start gap-3.5 min-w-0">
      <div
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border ${iconToneMap[iconTone]}`}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <h1 className="font-display text-[22px] sm:text-[26px] font-bold leading-tight tracking-tight text-[#090D16] dark:text-white">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[#475569] dark:text-slate-400 max-w-3xl">{subtitle}</p>
        )}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);
