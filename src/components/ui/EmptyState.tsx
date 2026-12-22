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
    className={`flex flex-col items-center justify-center rounded-[10px] border border-dashed border-[#D0D5DD] bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-[#111622] ${className}`}
  >
    <div className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#EAECF0] bg-[#F9FAFB] text-[#667085] dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
      {icon}
    </div>
    <h3 className="mt-3.5 text-sm font-semibold text-[#101828] dark:text-white">{title}</h3>
    {description && (
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#667085] dark:text-slate-400">
        {description}
      </p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);
