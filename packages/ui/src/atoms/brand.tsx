'use client';

import * as React from 'react';
import { Building2 } from 'lucide-react';
import { cn } from '../lib/cn';

export function BrandLogo({
  brandName = 'AGENT ON DEAL',
  variant = 'light',
  subtitle,
  className,
}: {
  brandName?: string;
  variant?: 'light' | 'dark';
  subtitle?: string;
  className?: string;
}) {
  const isDark = variant === 'dark';
  return (
    <div className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#DC2626] text-white shadow-xs">
        <Building2 className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="leading-none">
        <div className={cn('text-sm font-extrabold tracking-tight', isDark ? 'text-white' : 'text-[#101010]')}>
          {brandName}
        </div>
        {subtitle && (
          <div className={cn('mt-0.5 text-[10px] font-semibold uppercase tracking-widest', isDark ? 'text-[#E5E5E5]/80' : 'text-[#525252]')}>
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E5E5] bg-white px-6 py-12 text-center',
        className,
      )}
    >
      {icon && <div className="mb-3 rounded-full bg-[#F7F7F8] p-3 text-[#525252]">{icon}</div>}
      <h3 className="text-base font-bold text-[#101010]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[#525252]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
