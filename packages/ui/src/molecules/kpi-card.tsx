'use client';

import * as React from 'react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Card, CardContent, Skeleton } from '../atoms/primitives';
import { cn } from '../lib/cn';

export function KpiMetricCard({
  label,
  value,
  hint,
  trendPct,
  icon,
  loading = false,
  highlightHint = false,
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  trendPct?: number;
  icon?: React.ReactNode;
  loading?: boolean;
  highlightHint?: boolean;
  className?: string;
}) {
  if (loading) {
    return (
      <Card className={className}>
        <CardContent className="space-y-3 p-5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-3 w-36" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn('hover:border-[#A3A3A3] transition-colors', className)}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-medium text-[#525252]">{label}</p>
          {icon && <div className="rounded-xl bg-[#F8F8F8] p-2 text-[#101010]">{icon}</div>}
        </div>
        <div className="mt-2 flex items-baseline gap-2.5">
          <span className="text-3xl font-bold tracking-tight text-[#101010] tabular-nums">{value}</span>
          {typeof trendPct === 'number' && (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 text-xs font-bold tabular-nums',
                trendPct >= 0 ? 'text-[#14532D]' : 'text-[#991B1B]',
              )}
            >
              {trendPct >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
              {Math.abs(trendPct)}%
            </span>
          )}
        </div>
        {hint && (
          <p className={cn('mt-1 text-[11px]', highlightHint ? 'font-semibold text-[#991B1B]' : 'text-[#525252]')}>
            {hint}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
