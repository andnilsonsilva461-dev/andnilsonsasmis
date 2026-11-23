import React from 'react';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className = '', label, id, children, ...props }, ref) => {
    const selectEl = (
      <select
        ref={ref}
        id={id}
        className={[
          'h-9 w-full rounded-[8px] border border-[#E2E5EB] bg-white px-3 text-sm text-[#090D16] transition-colors duration-150',
          'focus:border-[#16A34A] focus:outline-none focus:ring-[3px] focus:ring-[#16A34A]/15',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-100',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      >
        {children}
      </select>
    );

    if (!label) return selectEl;

    return (
      <div className="space-y-1.5">
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
        >
          {label}
        </label>
        {selectEl}
      </div>
    );
  }
);

Select.displayName = 'Select';
