import React from 'react';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  hint?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className = '', label, hint, id, children, ...props }, ref) => {
    const selectEl = (
      <select
        ref={ref}
        id={id}
        className={[
          'h-9 w-full rounded-[8px] border border-[#EAECF0] bg-white px-3 text-[13px] text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.02)] transition-colors duration-150',
          'focus:border-[#16A36A] focus:outline-none focus:ring-[3px] focus:ring-[#16A36A]/15',
          'disabled:cursor-not-allowed disabled:bg-[#F9FAFB] disabled:opacity-60',
          'dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      >
        {children}
      </select>
    );

    if (!label && !hint) return selectEl;

    return (
      <div className="space-y-1.5">
        {label && (
          <label
            htmlFor={id}
            className="block text-xs font-medium text-[#344054] dark:text-slate-300"
          >
            {label}
          </label>
        )}
        {selectEl}
        {hint && <p className="text-[11px] text-[#667085] dark:text-slate-400">{hint}</p>}
      </div>
    );
  }
);

Select.displayName = 'Select';
