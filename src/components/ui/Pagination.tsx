import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

export interface PaginationProps {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  className?: string;
}

export const Pagination: React.FC<PaginationProps> = ({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  className = '',
}) => {
  if (totalItems <= 0) return null;
  const safeTotalPages = Math.max(1, totalPages);
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-t border-[#EAECF0] px-4 py-3 text-xs text-[#667085] dark:border-slate-800 dark:text-slate-400 ${className}`}
    >
      <span className="tabular-nums">
        Exibindo <strong className="font-medium text-[#101828] dark:text-slate-200">{start}–{end}</strong> de{' '}
        <strong className="font-medium text-[#101828] dark:text-slate-200">{totalItems}</strong>
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          size="xs"
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Anterior
        </Button>
        <span className="px-2 font-mono text-[11px] tabular-nums text-[#344054] dark:text-slate-300">
          {page} / {safeTotalPages}
        </span>
        <Button
          size="xs"
          variant="secondary"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Próxima
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
};
