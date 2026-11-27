import { describe, expect, it } from 'vitest';
import { formatArea, formatCurrencyAmount, formatPricePerSqFt } from '@aod/design-system';

describe('Design System Formatters', () => {
  it('formats INR amounts in Crores and Lakhs accurately', () => {
    expect(formatCurrencyAmount(145000000, 'INR', true)).toBe('₹14.50 Cr');
    expect(formatCurrencyAmount(225000, 'INR', true)).toBe('₹2.25 L');
    expect(formatCurrencyAmount(45000, 'INR', true)).toBe('₹45 K');
  });

  it('formats areas and price-per-sq.ft cleanly', () => {
    expect(formatArea(2180)).toContain('2,180 sq.ft');
    expect(formatPricePerSqFt(20000000, 2000, 'INR')).toContain('10,000/sq.ft');
  });
});
