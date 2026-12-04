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
    'bg-[#DC2626] hover:bg-[#B91C1C] active:bg-[#991B1B] text-white border border-[#DC2626] hover:border-[#B91C1C] active:translate-y-[0.5px]',
  dark: 'bg-[#111111] hover:bg-[#222222] active:bg-[#000000] text-white border border-[#111111]',
  outline:
    'bg-white hover:bg-[#FAFAFA] active:bg-[#F5F5F5] text-[#101010] border border-[#E5E5E5] hover:border-[#A3A3A3]',
  outlineDark:
    'bg-[#1C1C1C] hover:bg-[#262626] active:bg-[#303030] text-white border border-white/25 hover:border-white/50',
  subtle: 'bg-[#F7F7F7] hover:bg-[#EBEBEB] active:bg-[#E5E5E5] text-[#101010] border border-[#E5E5E5]',
  ghost: 'bg-transparent hover:bg-[#F7F7F8] active:bg-[#E5E5E5] text-[#101010] border border-transparent',
  ghostDark: 'bg-transparent hover:bg-[#1C1C1C] active:bg-[#262626] text-white border border-transparent',
  destructive:
    'bg-[#991B1B] hover:bg-[#7F1D1D] active:bg-[#651313] text-white border border-[#991B1B] hover:border-[#7F1D1D]',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-xs font-semibold rounded-xl',
  md: 'h-10 px-5 text-xs sm:text-sm font-semibold rounded-xl',
  lg: 'h-12 px-6 text-sm sm:text-base font-semibold rounded-xl',
  icon: 'h-9 w-9 p-0 rounded-xl inline-flex items-center justify-center',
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
