import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = '', label, hint, error, id, ...props }, ref) => {
    const el = (
      <input
        ref={ref}
        id={id}
        className={[
          'h-9 w-full rounded-[8px] border bg-white px-3 text-[13px] text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.02)] transition-colors duration-150',
          'placeholder:text-[#98A2B3] focus:outline-none focus:ring-[3px]',
          error
            ? 'border-[#FCA5A5] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
            : 'border-[#EAECF0] focus:border-[#16A36A] focus:ring-[#16A36A]/15',
          'disabled:cursor-not-allowed disabled:bg-[#F9FAFB] disabled:opacity-60',
          'dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100 dark:placeholder:text-slate-500',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />
    );

    if (!label && !hint && !error) return el;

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
        {el}
        {error ? (
          <p className="text-[11px] text-[#DC2626] dark:text-red-400">{error}</p>
        ) : hint ? (
          <p className="text-[11px] text-[#667085] dark:text-slate-400">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className = '', label, hint, error, id, ...props }, ref) => {
    const el = (
      <textarea
        ref={ref}
        id={id}
        className={[
          'w-full rounded-[8px] border bg-white px-3 py-2 text-[13px] leading-relaxed text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.02)] transition-colors duration-150',
          'placeholder:text-[#98A2B3] focus:outline-none focus:ring-[3px]',
          error
            ? 'border-[#FCA5A5] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
            : 'border-[#EAECF0] focus:border-[#16A36A] focus:ring-[#16A36A]/15',
          'disabled:cursor-not-allowed disabled:bg-[#F9FAFB] disabled:opacity-60',
          'dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-100 dark:placeholder:text-slate-500',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />
    );

    if (!label && !hint && !error) return el;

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
        {el}
        {error ? (
          <p className="text-[11px] text-[#DC2626] dark:text-red-400">{error}</p>
        ) : hint ? (
          <p className="text-[11px] text-[#667085] dark:text-slate-400">{hint}</p>
        ) : null}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';
