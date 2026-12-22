import React from 'react';

export const TableContainer: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <div
    className={`overflow-hidden rounded-[10px] border border-[#EAECF0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.03)] dark:border-slate-800 dark:bg-[#111622] ${className}`}
    {...props}
  >
    <div className="overflow-x-auto">{children}</div>
  </div>
);

export const Table: React.FC<React.TableHTMLAttributes<HTMLTableElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <table className={`w-full border-collapse text-left text-[13px] ${className}`} {...props}>
    {children}
  </table>
);

export const TableHead: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <thead
    className={`border-b border-[#EAECF0] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.04em] text-[#667085] dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-400 ${className}`}
    {...props}
  >
    {children}
  </thead>
);

export const TableBody: React.FC<React.HTMLAttributes<HTMLTableSectionElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <tbody className={`divide-y divide-[#EAECF0] dark:divide-slate-800 ${className}`} {...props}>
    {children}
  </tbody>
);

export const TableRow: React.FC<React.HTMLAttributes<HTMLTableRowElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <tr
    className={`transition-colors duration-100 hover:bg-[#F9FAFB]/80 dark:hover:bg-slate-800/40 ${className}`}
    {...props}
  >
    {children}
  </tr>
);

export const Th: React.FC<React.ThHTMLAttributes<HTMLTableCellElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <th className={`whitespace-nowrap px-4 py-3 font-medium ${className}`} {...props}>
    {children}
  </th>
);

export const Td: React.FC<React.TdHTMLAttributes<HTMLTableCellElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <td className={`px-4 py-3.5 align-middle text-[#344054] dark:text-slate-200 ${className}`} {...props}>
    {children}
  </td>
);
