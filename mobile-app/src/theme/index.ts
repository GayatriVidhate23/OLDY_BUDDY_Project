export const theme = {
  colors: {
    primary: '#0D4744',        // Deep forest teal
    primaryDark: '#083331',
    primaryLight: '#E8F5F3',   // Soft mint teal for active tabs
    secondary: '#F97316',      // Warm orange
    secondarySoft: '#FFEDD5',  // Peach cream badge/pill
    secondaryDark: '#C2410C',
    background: '#FBF9F5',     // Elegant warm ivory background
    surface: '#FFFFFF',        // Card background
    surfaceMuted: '#F5F2EA',   // Light beige container
    text: '#0F172A',           // Deep charcoal text
    textSecondary: '#64748B',  // Slate secondary text
    textWarm: '#78716C',       // Warm stone text
    border: '#E8E3D9',         // Subtle card border
    borderSoft: '#F0EBE1',
    error: '#B91C1C',          // Emergency Crimson Red
    sos: '#B91C1C',
    sosDark: '#991B1B',
    success: '#059669',
    successSoft: '#D1FAE5',
    warning: '#D97706',
    warningSoft: '#FEF3C7',
    info: '#0284C7',
    infoSoft: '#E0F2FE',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 48,
  },
  typography: {
    h1: {
      fontSize: 32,
      fontWeight: '700' as const,
      lineHeight: 40,
    },
    h2: {
      fontSize: 24,
      fontWeight: '700' as const,
      lineHeight: 32,
    },
    h3: {
      fontSize: 20,
      fontWeight: '600' as const,
      lineHeight: 28,
    },
    body: {
      fontSize: 18,
      fontWeight: '400' as const,
      lineHeight: 26,
    },
    bodyBold: {
      fontSize: 18,
      fontWeight: '600' as const,
      lineHeight: 26,
    },
    button: {
      fontSize: 20,
      fontWeight: '700' as const,
    },
    caption: {
      fontSize: 14,
      lineHeight: 20,
    },
  },
  roundness: 20,
  roundnessPill: 9999,
} as const;

export type Theme = typeof theme;
