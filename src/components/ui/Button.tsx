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
    'bg-[#16A34A] text-white border border-transparent hover:bg-[#15803D] focus-visible:ring-[3px] focus-visible:ring-[#16A34A]/25',
  carbon:
    'bg-[#090D16] text-white border border-[#090D16] hover:bg-[#1E293B] focus-visible:ring-[3px] focus-visible:ring-[#0F172A]/20 dark:bg-white dark:text-[#090D16] dark:border-white dark:hover:bg-slate-200',
  secondary:
    'bg-white text-[#090D16] border border-[#E2E5EB] hover:bg-[#F8F9FB] hover:border-slate-300 focus-visible:ring-[3px] focus-visible:ring-[#16A34A]/20 dark:bg-[#101726] dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
  outline:
    'bg-transparent text-[#090D16] border border-[#E2E5EB] hover:bg-[#F8F9FB] hover:border-slate-300 focus-visible:ring-[3px] focus-visible:ring-[#16A34A]/20 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800',
  ghost:
    'bg-transparent text-[#475569] border border-transparent hover:bg-[#F1F3F5] hover:text-[#090D16] focus-visible:ring-[3px] focus-visible:ring-[#16A34A]/20 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white',
  danger:
    'bg-[#DC2626] text-white border border-transparent hover:bg-[#B91C1C] focus-visible:ring-[3px] focus-visible:ring-[#DC2626]/25',
  subtle:
    'bg-[#DCFCE7] text-[#166534] border border-[#BBF7D0] hover:bg-[#BBF7D0] focus-visible:ring-[3px] focus-visible:ring-[#16A34A]/25 dark:bg-[#16A34A]/15 dark:border-emerald-800/60 dark:text-emerald-300 dark:hover:bg-[#16A34A]/25',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs font-medium',
  sm: 'h-8 px-3 text-xs font-medium',
  md: 'h-9 px-3.5 text-sm font-medium',
  lg: 'h-11 px-5 text-sm font-semibold',
  icon: 'h-9 w-9 p-0',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className = '', variant = 'secondary', size = 'md', type = 'button', children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={[
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-[8px] transition-colors duration-150',
        'focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 select-none',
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
