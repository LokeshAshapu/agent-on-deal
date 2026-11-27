'use client';

import * as React from 'react';
import { cn } from '../lib/cn';

export type ButtonVariant =
  | 'primary'
  | 'dark'
  | 'outline'
  | 'outlineDark'
  | 'ghost'
  | 'ghostDark'
  | 'destructive'
  | 'subtle';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#991B1B] hover:bg-[#7F1D1D] active:bg-[#651313] text-white border border-[#991B1B] hover:border-[#7F1D1D] shadow-xs active:translate-y-[0.5px]',
  dark: 'bg-[#101010] hover:bg-[#222222] active:bg-[#000000] text-white border border-[#101010] shadow-xs',
  outline:
    'bg-white hover:bg-[#F7F7F8] active:bg-[#EFEFEF] text-[#101010] border border-[#D4D4D8] hover:border-[#101010] shadow-xs',
  outlineDark:
    'bg-[#181818] hover:bg-[#222222] active:bg-[#2E2E2E] text-white border border-white/35 hover:border-white shadow-xs',
  subtle: 'bg-[#F7F7F8] hover:bg-[#E5E5E5] active:bg-[#D4D4D8] text-[#101010] border border-[#D4D4D8]',
  ghost: 'bg-transparent hover:bg-[#F7F7F8] active:bg-[#E5E5E5] text-[#101010] border border-transparent',
  ghostDark: 'bg-transparent hover:bg-[#222222] active:bg-[#2E2E2E] text-white border border-transparent',
  destructive:
    'bg-[#7F1D1D] hover:bg-[#651313] active:bg-[#4C0D0D] text-white border border-[#7F1D1D] hover:border-[#651313] shadow-xs',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs font-medium rounded-md',
  md: 'h-10 px-4 text-sm font-semibold rounded-md',
  lg: 'h-12 px-6 text-base font-semibold rounded-lg',
  icon: 'h-9 w-9 p-0 rounded-md inline-flex items-center justify-center',
};

const BASE_BUTTON_CLASSES =
  'inline-flex items-center justify-center gap-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#DC2626] disabled:pointer-events-none disabled:opacity-60 cursor-pointer select-none whitespace-nowrap';

export function buttonVariants({
  variant = 'primary',
  size = 'md',
  className,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return cn(BASE_BUTTON_CLASSES, VARIANT_STYLES[variant], SIZE_STYLES[size], className);
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading = false, disabled, children, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={buttonVariants({ variant, size, className })}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';
