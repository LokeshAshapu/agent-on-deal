import { BRAND_COLORS } from './tokens';

export const tailwindBrandPreset = {
  theme: {
    extend: {
      colors: {
        brand: {
          red: BRAND_COLORS.primaryRed,
          'deep-red': BRAND_COLORS.deepRed,
          black: BRAND_COLORS.black,
          surface: BRAND_COLORS.darkSurface,
          elevated: BRAND_COLORS.elevatedDarkSurface,
          white: BRAND_COLORS.white,
          bg: BRAND_COLORS.lightBackground,
          border: BRAND_COLORS.border,
          muted: BRAND_COLORS.mutedText,
          'muted-aaa': BRAND_COLORS.aaaMutedText,
          success: BRAND_COLORS.success,
          warning: BRAND_COLORS.warning,
          info: BRAND_COLORS.info,
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'var(--font-manrope)', 'system-ui', 'sans-serif'],
        display: ['var(--font-manrope)', 'var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(16, 16, 16, 0.06), 0 1px 2px rgba(16, 16, 16, 0.04)',
        elevated: '0 10px 25px -5px rgba(16, 16, 16, 0.08), 0 4px 10px -4px rgba(16, 16, 16, 0.04)',
      },
    },
  },
} as const;
