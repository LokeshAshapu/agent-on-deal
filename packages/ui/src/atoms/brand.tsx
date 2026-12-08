'use client';

import * as React from 'react';
import { cn } from '../lib/cn';

export function BrandLogo({
  brandName = 'AGENT ON DEAL',
  variant = 'light',
  subtitle,
  compact = false,
  className,
}: {
  brandName?: string;
  variant?: 'light' | 'dark';
  subtitle?: string;
  compact?: boolean;
  className?: string;
}) {
  const isDark = variant === 'dark';

  return (
    <div className={cn('inline-flex shrink-0 flex-col items-start gap-1', className)}>
      <div
        className={cn(
          'inline-flex shrink-0 items-center',
          isDark && 'rounded-xl bg-white px-2.5 py-1.5 shadow-xs',
        )}
      >
        <img
          src="/images/brand-logo.png"
          alt={brandName}
          className={cn('w-auto shrink-0 object-contain select-none', compact ? 'h-8' : 'h-11')}
        />
      </div>
      {subtitle && (
        <div
          className={cn(
            'text-[10px] font-semibold uppercase tracking-widest',
            isDark ? 'text-[#D4D4D8]' : 'text-[#525252]',
          )}
        >
          {subtitle}
        </div>
      )}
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
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#E5E5E5] bg-white px-6 py-12 text-center',
        className,
      )}
    >
      {icon && <div className="mb-3 rounded-xl bg-[#F8F8F8] p-3 text-[#525252]">{icon}</div>}
      <h3 className="text-base font-bold tracking-tight text-[#101010]">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#525252]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
