import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className = '', label, id, ...props }, ref) => {
    const el = (
      <input
        ref={ref}
        id={id}
        className={[
          'h-9 w-full rounded-[8px] border border-[#E2E5EB] bg-white px-3 text-sm text-[#090D16] transition-colors duration-150',
          'placeholder:text-[#94A3B8] focus:border-[#16A34A] focus:outline-none focus:ring-[3px] focus:ring-[#16A34A]/15',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-100 dark:placeholder:text-slate-500',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />
    );

    if (!label) return el;

    return (
      <div className="space-y-1.5">
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
        >
          {label}
        </label>
        {el}
      </div>
    );
  }
);

Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className = '', label, id, ...props }, ref) => {
    const el = (
      <textarea
        ref={ref}
        id={id}
        className={[
          'w-full rounded-[8px] border border-[#E2E5EB] bg-white px-3 py-2.5 text-sm text-[#090D16] transition-colors duration-150',
          'placeholder:text-[#94A3B8] focus:border-[#16A34A] focus:outline-none focus:ring-[3px] focus:ring-[#16A34A]/15',
          'disabled:cursor-not-allowed disabled:opacity-50',
          'dark:border-slate-700 dark:bg-[#0A0F1A] dark:text-slate-100 dark:placeholder:text-slate-500',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      />
    );

    if (!label) return el;

    return (
      <div className="space-y-1.5">
        <label
          htmlFor={id}
          className="block text-xs font-semibold text-[#475569] dark:text-slate-300"
        >
          {label}
        </label>
        {el}
      </div>
    );
  }
);

Textarea.displayName = 'Textarea';
