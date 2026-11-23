import React from 'react';

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => (
  <div
    className={`flex flex-col items-center justify-center rounded-[12px] border border-dashed border-[#D1D5DB] bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-[#101726] ${className}`}
  >
    <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#E2E5EB] bg-[#F8F9FB] text-[#475569] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
      {icon}
    </div>
    <h3 className="mt-4 text-sm font-semibold text-[#090D16] dark:text-white">{title}</h3>
    {description && (
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
        {description}
      </p>
    )}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
