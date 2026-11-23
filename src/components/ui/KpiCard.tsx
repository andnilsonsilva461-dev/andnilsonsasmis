import React from 'react';

export type KpiTone = 'blue' | 'green' | 'purple' | 'amber' | 'red' | 'gray';

export interface KpiCardProps {
  icon: React.ReactNode;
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
  green: 'text-[#16A34A] dark:text-emerald-400',
  purple: 'text-[#7C3AED] dark:text-violet-400',
  amber: 'text-[#D97706] dark:text-amber-400',
  red: 'text-[#DC2626] dark:text-red-400',
  gray: 'text-[#475569] dark:text-slate-300',
};

const deltaClasses: Record<'up' | 'down' | 'neutral', string> = {
  up: 'text-[#16A34A] dark:text-emerald-400',
  down: 'text-[#DC2626] dark:text-red-400',
  neutral: 'text-[#64748B] dark:text-slate-400',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  icon,
  tone = 'blue',
  label,
  value,
  description,
  delta,
  deltaTone = 'up',
  className = '',
}) => (
  <div
    className={`flex flex-col justify-between gap-3 rounded-[12px] border border-[#E2E5EB] bg-white p-4 sm:p-5 transition-colors duration-150 hover:border-slate-300 dark:border-slate-800 dark:bg-[#101726] dark:hover:border-slate-700 ${className}`}
  >
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className={`shrink-0 ${toneClasses[tone]}`}>{icon}</span>
        <span className="truncate text-xs font-medium text-[#475569] dark:text-slate-400">
          {label}
        </span>
      </div>
      {delta && (
        <span className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${deltaClasses[deltaTone]}`}>
          {delta}
        </span>
      )}
    </div>

    <div className="space-y-1">
      <div className="font-display text-[28px] font-bold leading-none tracking-tight tabular-nums text-[#090D16] dark:text-white">
        {value}
      </div>
      {description && (
        <p className="text-xs text-[#64748B] dark:text-slate-400 truncate">{description}</p>
      )}
    </div>
  </div>
);
