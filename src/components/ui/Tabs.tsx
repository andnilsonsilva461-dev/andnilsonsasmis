import React from 'react';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: 'underline' | 'segmented';
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({
  items,
  value,
  onChange,
  variant = 'underline',
  className = '',
}) => {
  if (variant === 'segmented') {
    return (
      <div
        role="tablist"
        className={`inline-flex flex-wrap items-center gap-1 rounded-[9px] border border-[#EAECF0] bg-[#F9FAFB] p-1 dark:border-slate-800 dark:bg-[#0E131D] ${className}`}
      >
        {items.map((item) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              disabled={item.disabled}
              onClick={() => onChange(item.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 py-1.5 text-xs font-medium transition-all duration-150 ${
                active
                  ? 'bg-white text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.06)] dark:bg-[#111622] dark:text-white'
                  : 'text-[#667085] hover:text-[#101828] dark:text-slate-400 dark:hover:text-slate-200'
              } disabled:pointer-events-none disabled:opacity-45`}
            >
              {item.icon}
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span
                  className={`rounded px-1.5 py-0.2 text-[10px] font-mono tabular-nums ${
                    active
                      ? 'bg-[#ECFDF5] text-[#15803D] dark:bg-[#16A36A]/20 dark:text-emerald-300'
                      : 'bg-[#EAECF0]/80 text-[#475467] dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      className={`flex items-center gap-1 overflow-x-auto border-b border-[#EAECF0] dark:border-slate-800 ${className}`}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 ${
              active
                ? 'text-[#101828] dark:text-white'
                : 'text-[#667085] hover:text-[#101828] dark:text-slate-400 dark:hover:text-slate-200'
            } disabled:pointer-events-none disabled:opacity-45`}
          >
            {item.icon && (
              <span className={active ? 'text-[#16A36A] dark:text-emerald-400' : 'text-[#667085]'}>
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={`rounded-[5px] px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  active
                    ? 'bg-[#ECFDF5] text-[#15803D] dark:bg-[#16A36A]/20 dark:text-emerald-300'
                    : 'bg-[#F2F4F7] text-[#667085] dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {item.count}
              </span>
            )}
            {active && (
              <span className="absolute inset-x-0 -bottom-px h-[2px] bg-[#16A36A] rounded-full" />
            )}
          </button>
        );
      })}
    </div>
  );
};
