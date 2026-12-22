import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hover?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingMap = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export const Card: React.FC<CardProps> = ({
  className = '',
  hover = false,
  padding = 'md',
  children,
  ...props
}) => (
  <div
    className={[
      'rounded-[10px] border border-[#EAECF0] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.03)] dark:border-slate-800 dark:bg-[#111622]',
      'transition-colors duration-150',
      hover ? 'hover:border-[#D0D5DD] dark:hover:border-slate-700' : '',
      paddingMap[padding],
      className,
    ]
      .filter(Boolean)
      .join(' ')}
    {...props}
  >
    {children}
  </div>
);

export interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export const CardHeader: React.FC<CardHeaderProps> = ({
  className = '',
  title,
  subtitle,
  action,
  children,
  ...props
}) => (
  <div
    className={`flex flex-wrap items-start justify-between gap-3 border-b border-[#EAECF0] px-5 py-4 dark:border-slate-800 ${className}`}
    {...props}
  >
    {children ? (
      children
    ) : (
      <>
        <div className="min-w-0 space-y-0.5">
          {title && (
            <h3 className="text-[14px] font-semibold tracking-tight text-[#101828] dark:text-white">
              {title}
            </h3>
          )}
          {subtitle && (
            <p className="text-xs text-[#667085] dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </>
    )}
  </div>
);

export const CardBody: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className = '',
  children,
  ...props
}) => (
  <div className={`p-5 ${className}`} {...props}>
    {children}
  </div>
);
