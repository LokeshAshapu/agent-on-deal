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
      ? 'bg-[#991B1B] text-white border-[#991B1B] shadow-xs'
      : 'bg-[#101010] text-white border-[#101010] shadow-xs';

  const inactiveStyle =
    variant === 'container'
      ? 'bg-transparent text-[#525252] border-transparent hover:text-[#101010] hover:bg-[#F7F7F8]'
      : 'bg-white text-[#101010] border-[#D4D4D8] hover:border-[#101010] hover:bg-[#F7F7F8]';

  const sizeStyle = size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm';

  return (
    <div
      className={cn(
        variant === 'container'
          ? 'inline-flex flex-wrap items-center gap-1 rounded-lg border border-[#D4D4D8] bg-white p-1'
          : 'flex flex-wrap items-center gap-2',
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
              'inline-flex items-center gap-1.5 rounded-md border font-semibold transition-colors cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626]',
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
