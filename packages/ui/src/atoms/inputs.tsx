'use client';

import * as React from 'react';
import { cn } from '../lib/cn';

export const Label = React.forwardRef<HTMLLabelElement, React.LabelHTMLAttributes<HTMLLabelElement>>(
  ({ className, ...props }, ref) => (
    <label ref={ref} className={cn('block text-xs font-semibold text-[#262626] mb-1.5', className)} {...props} />
  ),
);
Label.displayName = 'Label';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, error, ...props }, ref) => (
  <div className="w-full">
    <input
      ref={ref}
      aria-invalid={Boolean(error)}
      className={cn(
        'flex h-10 w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-[#101010] placeholder:text-[#616161] transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#DC2626] disabled:cursor-not-allowed disabled:bg-[#F8F8F8] disabled:opacity-70',
        error ? 'border-[#DC2626]' : 'border-[#E5E5E5] hover:border-[#A3A3A3]',
        className,
      )}
      {...props}
    />
    {error && <p className="mt-1 text-xs font-medium text-[#991B1B]">{error}</p>}
  </div>
));
Input.displayName = 'Input';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: string;
}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, error, ...props }, ref) => (
  <div className="w-full">
    <textarea
      ref={ref}
      aria-invalid={Boolean(error)}
      className={cn(
        'flex min-h-[88px] w-full rounded-xl border bg-[#F8F8F8] focus:bg-white px-3.5 py-2.5 text-sm text-[#101010] placeholder:text-[#616161] transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#DC2626] disabled:cursor-not-allowed disabled:bg-[#F8F8F8]',
        error ? 'border-[#DC2626]' : 'border-[#E5E5E5] hover:border-[#A3A3A3]',
        className,
      )}
      {...props}
    />
    {error && <p className="mt-1 text-xs font-medium text-[#991B1B]">{error}</p>}
  </div>
));
Textarea.displayName = 'Textarea';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  error?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({ className, error, children, ...props }, ref) => (
  <div className="w-full">
    <select
      ref={ref}
      aria-invalid={Boolean(error)}
      className={cn(
        'flex h-10 w-full rounded-xl border bg-white px-3.5 py-2 text-sm text-[#101010] transition-colors focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#DC2626] disabled:cursor-not-allowed disabled:bg-[#F8F8F8]',
        error ? 'border-[#DC2626]' : 'border-[#E5E5E5] hover:border-[#A3A3A3]',
        className,
      )}
      {...props}
    >
      {children}
    </select>
    {error && <p className="mt-1 text-xs font-medium text-[#991B1B]">{error}</p>}
  </div>
));
Select.displayName = 'Select';
