'use client';

import * as React from 'react';
import { cn } from '../lib/cn';

export interface SegmentedTabItem<T extends string = string> {
  id: T;
  label: string;
  icon?: React.ReactNode;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  tone = 'dark',
  size = 'md',
  variant = 'pills',
  className,
}: {
  items: ReadonlyArray<SegmentedTabItem<T>>;
  value: T;
  onChange: (next: T) => void;
  tone?: 'brand' | 'dark';
  size?: 'sm' | 'md';
  variant?: 'pills' | 'container';
  className?: string;
}) {
  const activeStyle =
    tone === 'brand'
      ? 'bg-[#DC2626] text-white border-[#DC2626]'
      : 'bg-[#111111] text-white border-[#111111]';

  const inactiveStyle =
    variant === 'container'
      ? 'bg-transparent text-[#525252] border-transparent hover:text-[#101010] hover:bg-[#FAFAFA]'
      : 'bg-white text-[#262626] border-[#E5E5E5] hover:border-[#A3A3A3] hover:bg-[#FAFAFA]';

  const sizeStyle = size === 'sm' ? 'px-3.5 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm';

  return (
    <div
      className={cn(
        variant === 'container'
          ? 'inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#E5E5E5] bg-white p-1'
          : 'flex flex-wrap items-center gap-2.5',
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl border font-semibold transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]',
              sizeStyle,
              active ? activeStyle : inactiveStyle,
            )}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
