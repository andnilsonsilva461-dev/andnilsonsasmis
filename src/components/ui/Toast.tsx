import React from 'react';
import { CheckCircle2, AlertTriangle, X } from 'lucide-react';

export interface ToastProps {
  message: string;
  variant?: 'success' | 'error' | 'info';
  onClose?: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, variant = 'success', onClose }) => {
  const isError = variant === 'error';
  return (
    <div className="fixed top-16 inset-x-3 sm:inset-x-auto sm:right-6 z-50 sm:w-full sm:max-w-md animate-[fadeIn_150ms_ease-out]">
      <div
        className={`flex items-start gap-3 rounded-[10px] border bg-white p-3.5 shadow-[0_12px_28px_rgba(9,13,22,0.12)] dark:bg-[#101726] ${
          isError
            ? 'border-[#FCA5A5] dark:border-red-700/60'
            : 'border-[#BBF7D0] dark:border-emerald-700/60'
        }`}
      >
        <span
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] ${
            isError
              ? 'bg-[#FEE2E2] text-[#DC2626] dark:bg-red-500/20 dark:text-red-400'
              : 'bg-[#DCFCE7] text-[#16A34A] dark:bg-[#16A34A]/20 dark:text-emerald-400'
          }`}
        >
          {isError ? (
            <AlertTriangle className="h-3.5 w-3.5 stroke-[1.75]" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 stroke-[1.75]" />
          )}
        </span>
        <p className="flex-1 text-sm font-medium leading-snug text-[#090D16] dark:text-slate-100">
          {message}
        </p>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar notificação"
            className="rounded-[6px] p-1 text-[#64748B] transition-colors hover:bg-[#F1F3F5] hover:text-[#090D16] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
};
