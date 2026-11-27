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
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  trendPct?: number;
  icon?: React.ReactNode;
  loading?: boolean;
  className?: string;
}) {
  if (loading) {
    return (
      <Card className={className}>
        <CardContent className="space-y-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-3 w-36" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn('hover:border-[#101010]/30 transition-colors', className)}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#525252]">{label}</p>
          {icon && <div className="rounded-lg bg-[#F7F7F8] p-2 text-[#101010]">{icon}</div>}
        </div>
        <div className="mt-2 flex items-baseline gap-2.5">
          <span className="text-2xl font-extrabold tracking-tight text-[#101010] tabular-nums">{value}</span>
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
        {hint && <p className="mt-1 text-xs text-[#525252]">{hint}</p>}
      </CardContent>
    </Card>
  );
}
