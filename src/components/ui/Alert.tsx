import React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

export type AlertVariant = 'warning' | 'success' | 'info' | 'error';

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

const variantStyles: Record<AlertVariant, { box: string; icon: string }> = {
  warning: {
    box: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200',
    icon: 'text-[#D97706] dark:text-amber-400',
  },
  success: {
    box: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#15803D] dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200',
    icon: 'text-[#16A36A] dark:text-emerald-400',
  },
  info: {
    box: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF] dark:border-blue-800/60 dark:bg-blue-950/30 dark:text-blue-200',
    icon: 'text-[#2563EB] dark:text-blue-400',
  },
  error: {
    box: 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] dark:border-red-800/60 dark:bg-red-950/30 dark:text-red-200',
    icon: 'text-[#DC2626] dark:text-red-400',
  },
};

const defaultIcon: Record<AlertVariant, React.ReactNode> = {
  warning: <AlertTriangle className="h-4 w-4 stroke-[1.75]" />,
  success: <CheckCircle2 className="h-4 w-4 stroke-[1.75]" />,
  info: <Info className="h-4 w-4 stroke-[1.75]" />,
  error: <XCircle className="h-4 w-4 stroke-[1.75]" />,
};

export const Alert: React.FC<AlertProps> = ({
  variant = 'info',
  title,
  children,
  action,
  icon,
  className = '',
}) => {
  const styles = variantStyles[variant];
  return (
    <div
      className={`flex flex-col gap-3 rounded-[10px] border px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${styles.box} ${className}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <span className={`mt-0.5 shrink-0 ${styles.icon}`}>{icon ?? defaultIcon[variant]}</span>
        <div className="min-w-0 text-[13px] leading-relaxed">
          {title && <p className="font-semibold">{title}</p>}
          <div className={title ? 'mt-0.5 text-xs opacity-90' : 'text-xs sm:text-[13px]'}>
            {children}
          </div>
        </div>
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
};
