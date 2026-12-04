'use client';

import * as React from 'react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';

export interface FloatingToastState {
  id: number;
  tone: 'progress' | 'success' | 'error';
  message: string;
}

const TOAST_STYLE_MAP: Record<
  FloatingToastState['tone'],
  { container: string; bar: string }
> = {
  progress: {
    container: 'border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]',
    bar: 'bg-[#D97706]',
  },
  success: {
    container: 'border-[#86EFAC] bg-[#ECFDF5] text-[#14532D]',
    bar: 'bg-[#16A34A]',
  },
  error: {
    container: 'border-[#FCA5A5] bg-[#FEF2F2] text-[#991B1B]',
    bar: 'bg-[#DC2626]',
  },
};

/**
 * Fixed viewport toast with semantic progress/success/error colors so state is always visible without scrolling.
 */
export function FloatingToast({
  toast,
  onDismiss,
}: {
  toast: FloatingToastState | null;
  onDismiss: () => void;
}) {
  React.useEffect(() => {
    if (!toast || toast.tone === 'progress') return;
    const timer = window.setTimeout(onDismiss, 4500);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const style = TOAST_STYLE_MAP[toast.tone];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-5 right-5 z-50 w-80 max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-xl border shadow-lg transition-all ${style.container}`}
    >
      <div className="flex items-start gap-2.5 px-4 py-3 text-xs font-semibold">
        {toast.tone === 'progress' ? (
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#D97706]" aria-hidden="true" />
        ) : toast.tone === 'success' ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#15803D]" aria-hidden="true" />
        ) : (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
        )}
        <span className="flex-1 leading-relaxed">{toast.message}</span>
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={onDismiss}
          className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="h-1 w-full bg-black/5">
        <div
          className={`h-full transition-all duration-300 ${style.bar} ${
            toast.tone === 'progress' ? 'w-2/3 animate-pulse' : 'w-full'
          }`}
        />
      </div>
    </div>
  );
}
