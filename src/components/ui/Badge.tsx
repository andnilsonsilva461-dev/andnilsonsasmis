import React from 'react';

export type BadgeVariant = 'green' | 'darkGreen' | 'blue' | 'amber' | 'red' | 'purple' | 'gray' | 'carbon';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  green:
    'border-[#BBF7D0] bg-[#DCFCE7]/70 text-[#166534] dark:border-emerald-800/60 dark:bg-[#16A34A]/15 dark:text-emerald-300',
  darkGreen:
    'border-[#15803D] bg-[#16A34A] text-white dark:border-emerald-600 dark:bg-[#15803D] dark:text-white',
  blue:
    'border-[#BFDBFE] bg-[#DBEAFE]/70 text-[#1D4ED8] dark:border-blue-800/60 dark:bg-blue-500/15 dark:text-blue-300',
  amber:
    'border-[#FDE68A] bg-[#FEF3C7]/75 text-[#B45309] dark:border-amber-800/60 dark:bg-amber-500/15 dark:text-amber-300',
  red:
    'border-[#FECACA] bg-[#FEE2E2]/75 text-[#B91C1C] dark:border-red-800/60 dark:bg-red-500/15 dark:text-red-300',
  purple:
    'border-[#DDD6FE] bg-[#EDE9FE]/75 text-[#6D28D9] dark:border-violet-800/60 dark:bg-violet-500/15 dark:text-violet-300',
  gray:
    'border-[#E2E5EB] bg-[#F1F3F5] text-[#475569] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  carbon:
    'border-[#0F172A] bg-[#0F172A] text-white dark:border-slate-200 dark:bg-white dark:text-[#090D16]',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'gray',
  className = '',
  children,
  ...props
}) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold tracking-tight tabular-nums ${variantClasses[variant]} ${className}`}
    {...props}
  >
    {children}
  </span>
);
