'use client';

import * as React from 'react';

interface TagPillInputProps {
  id?: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  maxItems?: number;
  minItemLength?: number;
  maxItemLength?: number;
}

export function TagPillInput({
  id,
  values,
  onChange,
  placeholder = 'Type and press Enter…',
  suggestions = [],
  maxItems = 15,
  minItemLength = 2,
  maxItemLength = 60,
}: TagPillInputProps) {
  const [draft, setDraft] = React.useState('');
  const inputRef = React.useRef<HTMLInputElement>(null);

  const commitValue = (raw: string) => {
    const cleaned = raw.trim().slice(0, maxItemLength);
    if (cleaned.length < minItemLength) return;
    if (values.length >= maxItems) return;
    if (values.some((v) => v.toLowerCase() === cleaned.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...values, cleaned]);
    setDraft('');
  };

  const removeAt = (index: number) => {
    onChange(values.filter((_, i) => i !== index));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commitValue(draft);
      return;
    }
    if (e.key === 'Backspace' && draft === '' && values.length > 0) {
      e.preventDefault();
      removeAt(values.length - 1);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    if (next.includes(',')) {
      const parts = next.split(',');
      const last = parts.pop() ?? '';
      let updated = [...values];
      for (const part of parts) {
        const cleaned = part.trim().slice(0, maxItemLength);
        if (
          cleaned.length >= minItemLength &&
          updated.length < maxItems &&
          !updated.some((v) => v.toLowerCase() === cleaned.toLowerCase())
        ) {
          updated = [...updated, cleaned];
        }
      }
      onChange(updated);
      setDraft(last);
      return;
    }
    setDraft(next);
  };

  const availableSuggestions = suggestions.filter(
    (s) => !values.some((v) => v.toLowerCase() === s.toLowerCase()),
  );

  return (
    <div className="space-y-2">
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-[44px] flex-wrap items-center gap-1.5 rounded-xl border border-[#E5E5E5] bg-white px-2.5 py-2 transition-colors focus-within:border-[#DC2626] focus-within:ring-2 focus-within:ring-[#DC2626]/20 cursor-text"
      >
        {values.map((item, idx) => (
          <span
            key={item}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-2.5 py-1 text-xs font-semibold text-white"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeAt(idx);
              }}
              aria-label={`Remove ${item}`}
              className="inline-flex h-4 w-4 items-center justify-center rounded text-white/90 hover:bg-[#991B1B] hover:text-white transition-colors"
            >
              ×
            </button>
            <span>{item}</span>
          </span>
        ))}

        <input
          ref={inputRef}
          id={id}
          type="text"
          value={draft}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (draft.trim().length >= minItemLength) {
              commitValue(draft);
            }
          }}
          disabled={values.length >= maxItems}
          placeholder={
            values.length >= maxItems
              ? `Maximum ${maxItems} added`
              : values.length === 0
                ? placeholder
                : 'Add another…'
          }
          className="min-w-[140px] flex-1 bg-transparent py-0.5 text-sm text-[#101010] placeholder:text-[#737373] focus:outline-none disabled:cursor-not-allowed"
        />

        {draft.trim().length >= minItemLength && values.length < maxItems && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              commitValue(draft);
            }}
            className="rounded-lg bg-[#101010] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#262626] transition-colors"
          >
            + Add
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {availableSuggestions.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {availableSuggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => commitValue(suggestion)}
                disabled={values.length >= maxItems}
                className="rounded-lg border border-[#E5E5E5] bg-white px-2 py-0.5 text-[11px] font-medium text-[#525252] hover:border-[#DC2626] hover:text-[#DC2626] transition-colors disabled:opacity-50"
              >
                + {suggestion}
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        <span className="text-[11px] text-[#525252] tabular-nums">
          {values.length}/{maxItems}
        </span>
      </div>
    </div>
  );
}
