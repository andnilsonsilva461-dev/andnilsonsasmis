import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface DropdownMenuItem {
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
}

export interface DropdownMenuProps {
  items: DropdownMenuItem[];
  trigger?: React.ReactNode;
  align?: 'left' | 'right';
  label?: string;
}

export const DropdownMenu: React.FC<DropdownMenuProps> = ({
  items,
  trigger,
  align = 'right',
  label = 'Ações',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[7px] border border-[#EAECF0] bg-white text-[#667085] transition-colors hover:bg-[#F9FAFB] hover:text-[#101828] dark:border-slate-800 dark:bg-[#111622] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        {trigger ?? <MoreHorizontal className="h-4 w-4" />}
      </button>

      {open && (
        <div
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } z-40 mt-1.5 w-48 origin-top-right rounded-[9px] border border-[#EAECF0] bg-white p-1 shadow-[0_10px_28px_rgba(16,24,40,0.1)] dark:border-slate-800 dark:bg-[#111622]`}
        >
          {items.map((item, idx) => (
            <React.Fragment key={`${item.label}-${idx}`}>
              {item.dividerBefore && (
                <div className="my-1 h-px bg-[#EAECF0] dark:bg-slate-800" />
              )}
              <button
                type="button"
                disabled={item.disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  item.onClick();
                }}
                className={`flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  item.danger
                    ? 'text-[#DC2626] hover:bg-[#FEF2F2] dark:text-red-400 dark:hover:bg-red-500/10'
                    : 'text-[#344054] hover:bg-[#F9FAFB] hover:text-[#101828] dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white'
                } disabled:pointer-events-none disabled:opacity-40`}
              >
                {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
};
