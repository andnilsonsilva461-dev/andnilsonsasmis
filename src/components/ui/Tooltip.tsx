import React from 'react';

export interface TooltipProps {
  content: string;
  children: React.ReactNode;
  className?: string;
}

export const Tooltip: React.FC<TooltipProps> = ({ content, children, className = '' }) => (
  <span className={`group relative inline-flex items-center ${className}`} title={content}>
    {children}
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 hidden -translate-x-1/2 whitespace-nowrap rounded-[6px] bg-[#101828] px-2 py-1 text-[11px] font-medium text-white shadow-sm group-hover:block dark:bg-slate-800"
    >
      {content}
    </span>
  </span>
);
