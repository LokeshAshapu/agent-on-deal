'use client';

import * as React from 'react';
import { cn } from '../lib/cn';

export interface StepProgressPillProps {
  stepNumber: number;
  label: string;
  state: 'completed' | 'active' | 'pending' | 'blocked';
}

export function StepProgressPill({ stepNumber, label, state }: StepProgressPillProps) {
  const styles =
    state === 'completed'
      ? 'border-[#16A34A] bg-[#DCFCE7] text-[#14532D]'
      : state === 'active'
        ? 'border-[#991B1B] bg-[#FEF2F2] text-[#991B1B]'
        : state === 'blocked'
          ? 'border-[#D97706] bg-[#FEF3C7] text-[#78350F]'
          : 'border-[#E5E5E5] bg-[#F7F7F8] text-[#525252]';

  return (
    <div
      aria-current={state === 'active' ? 'step' : undefined}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
        styles,
      )}
    >
      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-white/90 text-[11px] font-extrabold text-[#101010]">
        {state === 'completed' ? '✓' : stepNumber}
      </span>
      <span>{label}</span>
    </div>
  );
}

export interface ScoreMeterBarProps {
  label: string;
  score: number;
  max?: number;
  hint?: string;
}

export function ScoreMeterBar({ label, score, max = 100, hint }: ScoreMeterBarProps) {
  const pct = Math.max(0, Math.min(100, (score / max) * 100));
  const barColor = pct >= 80 ? 'bg-[#16A34A]' : pct >= 55 ? 'bg-[#D97706]' : 'bg-[#DC2626]';
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-[#101010]">{label}</span>
        <span className="font-bold tabular-nums text-[#101010]">
          {score} / {max}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.round(score)}
        aria-valuemin={0}
        aria-valuemax={max}
        className="h-2.5 w-full overflow-hidden rounded-full bg-[#E5E5E5]"
      >
        <div className={cn('h-full rounded-full transition-all duration-300', barColor)} style={{ width: `${pct}%` }} />
      </div>
      {hint && <p className="text-[11px] text-[#525252]">{hint}</p>}
    </div>
  );
}

export function StatusTimelineDot({
  tone,
  label,
}: {
  tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
  label: string;
}) {
  const dot =
    tone === 'success'
      ? 'bg-[#16A34A]'
      : tone === 'warning'
        ? 'bg-[#F59E0B]'
        : tone === 'danger'
          ? 'bg-[#DC2626]'
          : tone === 'info'
            ? 'bg-[#2563EB]'
            : 'bg-[#737373]';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#101010]">
      <span className={cn('h-2 w-2 rounded-full', dot)} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
