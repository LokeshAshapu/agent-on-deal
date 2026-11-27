'use client';

import * as React from 'react';
import { cn } from '../lib/cn';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'red' | 'dark' | 'success' | 'warning' | 'info';
}

export function Badge({ className, tone = 'neutral', ...props }: BadgeProps) {
  const toneClasses: Record<NonNullable<BadgeProps['tone']>, string> = {
    neutral: 'bg-[#F7F7F8] text-[#101010] border-[#E5E5E5]',
    red: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    dark: 'bg-[#101010] text-white border-[#101010]',
    success: 'bg-[#DCFCE7] text-[#14532D] border-[#BBF7D0]',
    warning: 'bg-[#FEF3C7] text-[#101010] border-[#FDE68A]',
    info: 'bg-[#DBEAFE] text-[#1E40AF] border-[#BFDBFE]',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
        toneClasses[tone],
        className,
      )}
      {...props}
    />
  );
}

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-xl border border-[#E5E5E5] bg-white shadow-[0_1px_3px_rgba(16,16,16,0.05)]', className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1 border-b border-[#E5E5E5] px-5 py-4', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-base font-bold tracking-tight text-[#101010]', className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs text-[#525252]', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center justify-between border-t border-[#E5E5E5] px-5 py-3.5', className)} {...props} />;
}

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-md bg-[#E5E5E5]/70', className)} {...props} />;
}
