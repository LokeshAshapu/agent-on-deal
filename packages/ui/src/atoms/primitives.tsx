'use client';

import * as React from 'react';
import { cn } from '../lib/cn';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'red' | 'dark' | 'success' | 'warning' | 'info';
}

export function Badge({ className, tone = 'neutral', ...props }: BadgeProps) {
  const toneClasses: Record<NonNullable<BadgeProps['tone']>, string> = {
    neutral: 'bg-[#F8F8F8] text-[#101010] border-[#E5E5E5]',
    red: 'bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]',
    dark: 'bg-[#111111] text-white border-[#111111]',
    success: 'bg-[#ECFDF5] text-[#14532D] border-[#BBF7D0]',
    warning: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
    info: 'bg-[#EFF6FF] text-[#1E40AF] border-[#BFDBFE]',
  };

  return (
    <span
      className={cn(
        'inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide',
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
      className={cn('rounded-2xl border border-[#E5E5E5] bg-white', className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1 border-b border-[#F1F1F1] px-5 py-4 sm:px-6', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-base font-bold tracking-tight text-[#101010]', className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-xs text-[#525252]', className)} {...props} />;
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5 sm:p-6', className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-center justify-between border-t border-[#F1F1F1] px-5 py-3.5 sm:px-6', className)} {...props} />;
}

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('animate-pulse rounded-xl bg-[#E5E5E5]/70', className)} {...props} />;
}
