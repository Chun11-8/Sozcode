export interface ThemeColors {
  primary: string;
  onPrimary: string;
  primarySoft: string;
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  warning: string;
  warningBg: string;
  alert: string;
  alertBg: string;
  info: string;
  infoBg: string;
  success: string;
  successBg: string;
  videoBackdrop: string;
}

// Section 8 palette with WCAG AA contrast (>= 4.5:1 for body text).
export const lightColors: ThemeColors = {
  primary: '#0F6E6E',
  onPrimary: '#FFFFFF',
  primarySoft: '#E3F2F2',
  background: '#F6F8F8',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF3F3',
  text: '#1A1F1F',
  textMuted: '#4E5B5B',
  border: '#CFDADA',
  warning: '#8A5A00',
  warningBg: '#FFF4DC',
  alert: '#B3261E',
  alertBg: '#FCE8E6',
  info: '#0B5370',
  infoBg: '#E6F2F8',
  success: '#146C43',
  successBg: '#E6F4EC',
  videoBackdrop: '#000000',
};

// Tested dark-mode equivalents keeping WCAG AA contrast.
export const darkColors: ThemeColors = {
  primary: '#4DB6B6',
  onPrimary: '#082626',
  primarySoft: '#163636',
  background: '#0F1414',
  surface: '#192121',
  surfaceAlt: '#222C2C',
  text: '#F1F5F5',
  textMuted: '#B0BEBE',
  border: '#324040',
  warning: '#F0B849',
  warningBg: '#3A2A0A',
  alert: '#F28B82',
  alertBg: '#3D1715',
  info: '#7CC7E8',
  infoBg: '#122C38',
  success: '#7AD1A1',
  successBg: '#123322',
  videoBackdrop: '#000000',
};

// 8 dp spacing grid & 48 dp minimum touch targets.
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const type = {
  body: 16,
  bodyLine: 24,
  label: 16,
  title: 20,
  headline: 24,
  minTouch: 48,
} as const;
