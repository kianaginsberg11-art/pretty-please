/**
 * Pretty Please design tokens. One source for web (via tokens.css) and the
 * future Expo app (via this module). Replace values here when final brand
 * assets arrive; components only reference token names.
 */

export const colors = {
  bg: "#FAF9F5",
  surface: "#FFFFFF",
  surfaceMuted: "#F6E7E2",
  ink: "#2B2A2E",
  inkMuted: "#6B6670",
  border: "#F0E4E0",
  blush: "#E3C3B9",
  blushStrong: "#3B2A20",
  blushTint: "#F6E7E2",
  accent: "#A86A5C",
  accentText: "#7A4436",
  success: "#3F7D5A",
  warning: "#B7791F",
  danger: "#B23A48",
  info: "#3F6C8F",
} as const;

export const radii = { sm: 0, md: 0, lg: 0, pill: 999 } as const;

/** 4px base scale. */
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

export const fontSizes = { xs: 12, sm: 14, base: 16, lg: 18, xl: 22, "2xl": 28, "3xl": 36 } as const;

export const fonts = {
  /** Interface text. */
  sans: "Source Serif 4",
  /** Page titles (same family as the interface). */
  display: "Source Serif 4",
} as const;

export const touchTarget = 44;
