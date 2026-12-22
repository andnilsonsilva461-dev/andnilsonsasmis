import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const sizeMap = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  size = 'md',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#101828]/45 p-0 sm:p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className={`flex max-h-[92vh] w-full ${sizeMap[size]} flex-col overflow-hidden rounded-t-[14px] sm:rounded-[12px] border border-[#EAECF0] bg-white shadow-[0_20px_48px_rgba(16,24,40,0.16)] dark:border-slate-800 dark:bg-[#111622]`}
      >
        {(title || subtitle) && (
          <div className="flex items-start justify-between gap-4 border-b border-[#EAECF0] px-5 py-4 dark:border-slate-800">
            <div className="min-w-0">
              {title && (
                <h2 className="font-display text-base font-semibold tracking-tight text-[#101828] dark:text-white">
                  {title}
                </h2>
              )}
              {subtitle && (
                <p className="mt-0.5 text-xs text-[#667085] dark:text-slate-400">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] text-[#667085] transition-colors hover:bg-[#F2F4F7] hover:text-[#101828] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#EAECF0] bg-[#F9FAFB] px-5 py-3.5 dark:border-slate-800 dark:bg-[#0E131D]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
