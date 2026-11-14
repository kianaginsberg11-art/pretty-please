/**
 * Pretty Please design tokens. One source for web (via tokens.css) and the
 * future Expo app (via this module). Replace values here when final brand
 * assets arrive; components only reference token names.
 */

export const colors = {
  bg: "#FBF7F3",
  surface: "#FFFFFF",
  surfaceMuted: "#F5EFE9",
  ink: "#2B2A2E",
  inkMuted: "#6B6670",
  border: "#E8DFD7",
  blush: "#E8B4B8",
  blushStrong: "#A84D5D",
  blushTint: "#F8E6E7",
  success: "#3F7D5A",
  warning: "#B7791F",
  danger: "#B23A48",
  info: "#3F6C8F",
} as const;

export const radii = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

/** 4px base scale. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

export const fontSizes = { xs: 12, sm: 14, base: 16, lg: 18, xl: 22, "2xl": 28, "3xl": 36 } as const;

export const fonts = {
  /** Interface text. */
  sans: "Inter",
  /** Wordmark and large page titles only. */
  display: "Fraunces",
} as const;

export const touchTarget = 44;
