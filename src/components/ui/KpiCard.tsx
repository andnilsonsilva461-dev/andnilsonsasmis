import React from 'react';

export type KpiTone = 'blue' | 'green' | 'purple' | 'amber' | 'red' | 'gray';

export interface KpiCardProps {
  icon?: React.ReactNode;
  tone?: KpiTone;
  label: string;
  value: React.ReactNode;
  description?: string;
  delta?: string;
  deltaTone?: 'up' | 'down' | 'neutral';
  className?: string;
}

const toneClasses: Record<KpiTone, string> = {
  blue: 'text-[#2563EB] dark:text-blue-400',
  green: 'text-[#16A36A] dark:text-emerald-400',
  purple: 'text-[#7C3AED] dark:text-violet-400',
  amber: 'text-[#D97706] dark:text-amber-400',
  red: 'text-[#DC2626] dark:text-red-400',
  gray: 'text-[#667085] dark:text-slate-400',
};

const deltaClasses: Record<'up' | 'down' | 'neutral', string> = {
  up: 'text-[#15803D] bg-[#ECFDF5] border-[#A7F3D0] dark:text-emerald-300 dark:bg-emerald-500/10 dark:border-emerald-800/60',
  down: 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA] dark:text-red-300 dark:bg-red-500/10 dark:border-red-800/60',
  neutral: 'text-[#475467] bg-[#F9FAFB] border-[#EAECF0] dark:text-slate-300 dark:bg-slate-800 dark:border-slate-700',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  icon,
  tone = 'gray',
  label,
  value,
  description,
  delta,
  deltaTone = 'neutral',
  className = '',
}) => (
  <div
    className={`flex flex-col justify-between gap-2.5 rounded-[10px] border border-[#EAECF0] bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.03)] transition-colors duration-150 hover:border-[#D0D5DD] dark:border-slate-800 dark:bg-[#111622] dark:hover:border-slate-700 ${className}`}
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 min-w-0">
        {icon && <span className={`shrink-0 ${toneClasses[tone]}`}>{icon}</span>}
        <span className="truncate text-xs font-medium text-[#667085] dark:text-slate-400">
          {label}
        </span>
      </div>
      {delta && (
        <span
          className={`shrink-0 rounded-[5px] border px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums ${deltaClasses[deltaTone]}`}
        >
          {delta}
        </span>
      )}
    </div>

    <div className="space-y-1">
      <div className="font-display text-[24px] sm:text-[26px] font-semibold leading-none tracking-[-0.02em] tabular-nums text-[#101828] dark:text-white">
        {value}
      </div>
      {description && (
        <p className="text-[11px] leading-snug text-[#667085] dark:text-slate-400 truncate">
          {description}
        </p>
      )}
    </div>
  </div>
);
