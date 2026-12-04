const envBrandName =
  typeof globalThis !== 'undefined'
    ? (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
        ?.NEXT_PUBLIC_BRAND_NAME
    : undefined;
export const BRAND_NAME = envBrandName || 'AGENT ON DEAL';

export const BRAND_COLORS = {
  primaryRed: '#DC2626',
  primaryRedHover: '#B91C1C',
  deepRed: '#991B1B',
  softRedTint: '#E5A4A4',
  black: '#101010',
  sidebarBg: '#111111',
  sidebarSurface: '#1C1C1C',
  sidebarBorder: '#262626',
  darkSurface: '#181818',
  elevatedDarkSurface: '#222222',
  white: '#FFFFFF',
  workspaceBackground: '#FAFAFA',
  lightBackground: '#F7F7F8',
  insetSurface: '#F8F8F8',
  border: '#E5E5E5',
  mutedText: '#616161',
  aaaMutedText: '#525252',
  success: '#16A34A',
  successInk: '#14532D',
  warning: '#F59E0B',
  info: '#2563EB',
  infoInk: '#1E40AF',
} as const;

export const SPACING_TOKENS = {
  xs: '0.25rem',
  sm: '0.5rem',
  md: '1rem',
  lg: '1.5rem',
  xl: '2rem',
  '2xl': '3rem',
  '3xl': '4rem',
} as const;

export function formatCurrencyAmount(amount: number, currency = 'INR', compact = false): string {
  if (!Number.isFinite(amount)) return '—';

  if (currency.toUpperCase() === 'INR') {
    if (compact) {
      if (amount >= 10000000) {
        return `₹${(amount / 10000000).toFixed(2).replace(/\.00$/, '')} Cr`;
      }
      if (amount >= 100000) {
        return `₹${(amount / 100000).toFixed(2).replace(/\.00$/, '')} L`;
      }
      if (amount >= 1000) {
        return `₹${(amount / 1000).toFixed(1).replace(/\.0$/, '')} K`;
      }
    }
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount);
  }

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 1 : 0,
  }).format(amount);
}

export function formatArea(sqFt?: number | null, unit: 'sq.ft' | 'sq.m' = 'sq.ft'): string {
  if (!sqFt || !Number.isFinite(sqFt)) return '—';
  const value = unit === 'sq.m' ? sqFt * 0.092903 : sqFt;
  return `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(Math.round(value))} ${unit}`;
}

export function formatPricePerSqFt(price: number, areaSqFt?: number | null, currency = 'INR'): string {
  if (!areaSqFt || areaSqFt <= 0) return '—';
  const perSqFt = Math.round(price / areaSqFt);
  return `${formatCurrencyAmount(perSqFt, currency)}/sq.ft`;
}
