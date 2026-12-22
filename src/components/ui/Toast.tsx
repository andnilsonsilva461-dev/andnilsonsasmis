import React from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastProps {
  message: string;
  variant?: 'success' | 'error' | 'info';
  onClose?: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, variant = 'success', onClose }) => {
  const isError = variant === 'error';
  const isInfo = variant === 'info';
  return (
    <div className="fixed top-14 inset-x-3 sm:inset-x-auto sm:right-6 z-[70] sm:w-full sm:max-w-md animate-[fadeIn_150ms_ease-out]">
      <div
        className={`flex items-start gap-3 rounded-[10px] border bg-white p-3.5 shadow-[0_8px_24px_rgba(16,24,40,0.08)] dark:bg-[#111622] ${
          isError
            ? 'border-[#FECACA] dark:border-red-800/60'
            : isInfo
              ? 'border-[#BFDBFE] dark:border-blue-800/60'
              : 'border-[#A7F3D0] dark:border-emerald-800/60'
        }`}
      >
        <span
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] ${
            isError
              ? 'bg-[#FEF2F2] text-[#DC2626] dark:bg-red-500/20 dark:text-red-400'
              : isInfo
                ? 'bg-[#EFF6FF] text-[#2563EB] dark:bg-blue-500/20 dark:text-blue-400'
                : 'bg-[#ECFDF5] text-[#16A36A] dark:bg-[#16A36A]/20 dark:text-emerald-400'
          }`}
        >
          {isError ? (
            <AlertTriangle className="h-3.5 w-3.5 stroke-[1.75]" />
          ) : isInfo ? (
            <Info className="h-3.5 w-3.5 stroke-[1.75]" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75]" />
          )}
        </span>
        <p className="flex-1 text-[13px] font-medium leading-snug text-[#101828] dark:text-slate-100">
          {message}
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar notificação"
            className="rounded-[6px] p-1 text-[#667085] transition-colors hover:bg-[#F2F4F7] hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
