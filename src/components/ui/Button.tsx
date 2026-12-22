import React from 'react';

export type ButtonVariant =
  | 'primary'
  | 'carbon'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'subtle';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#16A36A] text-white border border-[#16A36A] shadow-[0_1px_2px_rgba(16,24,40,0.05)] hover:bg-[#138A58] hover:border-[#138A58] focus-visible:ring-[3px] focus-visible:ring-[#16A36A]/20',
  carbon:
    'bg-[#101828] text-white border border-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.05)] hover:bg-[#1D2939] focus-visible:ring-[3px] focus-visible:ring-[#101828]/15 dark:bg-white dark:text-[#101828] dark:border-white dark:hover:bg-slate-200',
  secondary:
    'bg-white text-[#101828] border border-[#EAECF0] shadow-[0_1px_2px_rgba(16,24,40,0.03)] hover:bg-[#F9FAFB] hover:border-[#D0D5DD] focus-visible:ring-[3px] focus-visible:ring-[#16A36A]/15 dark:bg-[#111622] dark:text-slate-100 dark:border-slate-800 dark:hover:bg-slate-800/80 dark:hover:border-slate-700',
  outline:
    'bg-transparent text-[#344054] border border-[#EAECF0] hover:bg-[#F9FAFB] hover:text-[#101828] hover:border-[#D0D5DD] focus-visible:ring-[3px] focus-visible:ring-[#16A36A]/15 dark:text-slate-200 dark:border-slate-800 dark:hover:bg-slate-800/80',
  ghost:
    'bg-transparent text-[#667085] border border-transparent hover:bg-[#F2F4F7] hover:text-[#101828] focus-visible:ring-[3px] focus-visible:ring-[#16A36A]/15 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-white',
  danger:
    'bg-[#DC2626] text-white border border-[#DC2626] shadow-[0_1px_2px_rgba(16,24,40,0.05)] hover:bg-[#B91C1C] hover:border-[#B91C1C] focus-visible:ring-[3px] focus-visible:ring-[#DC2626]/20',
  subtle:
    'bg-[#ECFDF5] text-[#15803D] border border-[#A7F3D0] hover:bg-[#D1FAE5] focus-visible:ring-[3px] focus-visible:ring-[#16A36A]/20 dark:bg-[#16A36A]/15 dark:border-emerald-800/60 dark:text-emerald-300 dark:hover:bg-[#16A36A]/25',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs font-medium',
  sm: 'h-8 px-3 text-xs font-medium',
  md: 'h-9 px-3.5 text-[13px] font-medium',
  lg: 'h-10 px-4 text-sm font-semibold',
  icon: 'h-9 w-9 p-0',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = '', variant = 'secondary', size = 'md', type = 'button', children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={[
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[8px] transition-all duration-150',
        'focus-visible:outline-none disabled:pointer-events-none disabled:opacity-45 select-none',
        variantClasses[variant],
        sizeClasses[size],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </button>
  )
);

Button.displayName = 'Button';
