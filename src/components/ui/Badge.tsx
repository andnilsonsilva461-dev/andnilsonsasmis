import React from 'react';

export type BadgeVariant = 'green' | 'darkGreen' | 'blue' | 'amber' | 'red' | 'purple' | 'gray' | 'carbon';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

const variantClasses: Record<BadgeVariant, string> = {
  green:
    'border-[#A7F3D0] bg-[#ECFDF5] text-[#15803D] dark:border-emerald-800/60 dark:bg-[#16A36A]/15 dark:text-emerald-300',
  darkGreen:
    'border-[#16A36A] bg-[#16A36A] text-white dark:border-emerald-600 dark:bg-[#16A36A] dark:text-white',
  blue:
    'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] dark:border-blue-800/60 dark:bg-blue-500/15 dark:text-blue-300',
  amber:
    'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] dark:border-amber-800/60 dark:bg-amber-500/15 dark:text-amber-300',
  red:
    'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-red-800/60 dark:bg-red-500/15 dark:text-red-300',
  purple:
    'border-[#DDD6FE] bg-[#F5F3FF] text-[#6D28D9] dark:border-violet-800/60 dark:bg-violet-500/15 dark:text-violet-300',
  gray:
    'border-[#EAECF0] bg-[#F9FAFB] text-[#475467] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300',
  carbon:
    'border-[#101828] bg-[#101828] text-white dark:border-slate-200 dark:bg-white dark:text-[#101828]',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'gray',
  className = '',
  children,
  ...props
}) => (
  <span
    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[6px] border px-2 py-0.5 text-[11px] font-medium leading-tight tabular-nums ${variantClasses[variant]} ${className}`}
    {...props}
  >
    {children}
  </span>
);
