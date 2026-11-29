// Theme tokens for Shu. AMOLED is the default: the island and base surface are pure black
// so they merge with an OLED panel, and elevated surfaces use near-blacks to avoid black smear.
export type ThemeName = 'amoled' | 'graphite' | 'light';

export type TokenName =
  | 'surface0'
  | 'surface1'
  | 'surface2'
  | 'surface3'
  | 'hairline'
  | 'text'
  | 'textMuted'
  | 'accent'
  | 'danger'
  | 'success'
  | 'warning';

export const THEMES: Record<ThemeName, Record<TokenName, string>> = {
  amoled: {
    surface0: '#000000',
    surface1: '#0B0B0D',
    surface2: '#141417',
    surface3: '#1C1C21',
    hairline: 'rgba(255,255,255,0.08)',
    text: '#F5F5F7',
    textMuted: 'rgba(245,245,247,0.64)',
    accent: '#FFFFFF',
    danger: '#F87171',
    success: '#4ADE80',
    warning: '#FBBF24',
  },
  graphite: {
    surface0: '#121214',
    surface1: '#1A1A1E',
    surface2: '#232328',
    surface3: '#2C2C32',
    hairline: 'rgba(255,255,255,0.09)',
    text: '#F5F5F7',
    textMuted: 'rgba(245,245,247,0.62)',
    accent: '#FFFFFF',
    danger: '#F87171',
    success: '#4ADE80',
    warning: '#FBBF24',
  },
  light: {
    surface0: '#FFFFFF',
    surface1: '#F6F7F9',
    surface2: '#ECEEF2',
    surface3: '#E2E5EA',
    hairline: 'rgba(10,11,14,0.08)',
    text: '#0A0B0E',
    textMuted: 'rgba(10,11,14,0.6)',
    accent: '#0A0B0E',
    danger: '#DC2626',
    success: '#16A34A',
    warning: '#D97706',
  },
};

export const THEME_LABELS: Record<ThemeName, string> = {
  amoled: 'Preto AMOLED',
  graphite: 'Grafite',
  light: 'Claro',
};

export function isThemeName(v: unknown): v is ThemeName {
  return v === 'amoled' || v === 'graphite' || v === 'light';
}
