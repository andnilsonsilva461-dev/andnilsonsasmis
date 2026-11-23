import React from 'react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div
    className={`animate-pulse rounded-[8px] bg-slate-200/75 dark:bg-slate-800 ${className}`}
  />
);
