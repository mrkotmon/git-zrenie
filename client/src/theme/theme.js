import { createTheme } from '@mui/material/styles';

export const FONT_FAMILY = "'IBM Plex Sans Variable', 'IBM Plex Sans', system-ui, sans-serif";

export const DEFAULT_THEME = 'graphite';

export const PALETTES = {
  graphite: {
    id: 'graphite',
    label: 'Графит',
    mode: 'dark',
    bg: '#0f1115',
    surface: '#15181e',
    surfaceRaised: '#1a1e27',
    surface3: '#202633',
    surfaceHero: '#101318',
    border: '#272c36',
    borderStrong: '#3a4150',
    text: '#ffffff',
    textSecondary: '#9ba2ac',
    textMuted: '#7b828c',
    accent: '#d0302a',
    accentHover: '#b82823',
    accentSoft: 'rgba(208, 48, 42, 0.14)',
    stage: '#0b0e13',
    grid: 'rgba(255, 255, 255, 0.04)',
    success: '#4bc58a',
    warning: '#e0a63d',
    danger: '#ff6b63',
    info: '#4c8ff0',
    ctaBg: '#1a1214',
    footer: '#000000',
  },
  paper: {
    id: 'paper',
    label: 'Бумага',
    mode: 'light',
    bg: '#f1ece3',
    surface: '#fbf8f1',
    surfaceRaised: '#f6f1e8',
    surface3: '#ece5d8',
    surfaceHero: '#f7f2e8',
    border: '#ddd3c2',
    borderStrong: '#c8bba6',
    text: '#20242b',
    textSecondary: '#5d6470',
    textMuted: '#887f70',
    accent: '#c0392b',
    accentHover: '#a93226',
    accentSoft: 'rgba(192, 57, 43, 0.1)',
    stage: '#f7f2e8',
    grid: 'rgba(32, 36, 43, 0.06)',
    success: '#2f8f61',
    warning: '#a77719',
    danger: '#b83b31',
    info: '#2f6fb3',
    ctaBg: '#f7e5e1',
    footer: '#fbf8f1',
  },
  blueprint: {
    id: 'blueprint',
    label: 'Чертёж',
    mode: 'dark',
    bg: '#07131f',
    surface: '#0b1c2d',
    surfaceRaised: '#10253a',
    surface3: '#163149',
    surfaceHero: '#081725',
    border: '#1d3b58',
    borderStrong: '#2d5278',
    text: '#e9f2ff',
    textSecondary: '#9db4ce',
    textMuted: '#7390ad',
    accent: '#4d8fd6',
    accentHover: '#67a4e4',
    accentSoft: 'rgba(77, 143, 214, 0.16)',
    stage: '#081725',
    grid: 'rgba(130, 180, 230, 0.08)',
    success: '#46c78e',
    warning: '#d9ad4b',
    danger: '#f07b72',
    info: '#6aa8e8',
    ctaBg: '#0b1a2e',
    footer: '#050d18',
  },
};

export const THEME_IDS = Object.keys(PALETTES);

export const ACCENTS = {
  red: '#d0302a',
  blue: '#4978f5',
  turquoise: '#1bb99c',
  pink: '#eb65a7',
  yellow: '#d5ad25',
};

export function appPalette(themeName = DEFAULT_THEME, accentName) {
  const base = PALETTES[themeName] ?? PALETTES[DEFAULT_THEME];
  const accent = ACCENTS[accentName];
  if (!accent) return base;
  return {
    ...base,
    accent,
    accentHover: `color-mix(in srgb, ${accent}, black 15%)`,
    accentSoft: `color-mix(in srgb, ${accent} 14%, transparent)`,
  };
}

export function sceneVariables(themeName, accentName) {
  const p = appPalette(themeName, accentName);
  return {
    '--g-stage': p.stage,
    '--g-grid': p.grid,
    '--g-text': p.text,
    '--g-text-2': p.textSecondary,
    '--g-text-3': p.textMuted,
    '--g-surface': p.surface,
    '--g-surface-2': p.surfaceRaised,
    '--g-surface-3': p.surface3,
    '--g-border': p.border,
    '--g-border-strong': p.borderStrong,
    '--g-accent': p.accent,
    '--g-accent-hover': p.accentHover,
    '--g-accent-soft': p.accentSoft,
    '--g-success': p.success,
    '--g-warning': p.warning,
    '--g-danger': p.danger,
    '--g-info': p.info,
  };
}

export const tokens = PALETTES[DEFAULT_THEME];

export function cssVariables(palette) {
  return {
    '--gz-bg': palette.bg,
    '--gz-surface': palette.surface,
    '--gz-surface-raised': palette.surfaceRaised,
    '--gz-surface-3': palette.surface3,
    '--gz-surface-hero': palette.surfaceHero,
    '--gz-border': palette.border,
    '--gz-border-strong': palette.borderStrong,
    '--gz-text': palette.text,
    '--gz-text-secondary': palette.textSecondary,
    '--gz-text-muted': palette.textMuted,
    '--gz-accent': palette.accent,
    '--gz-accent-hover': palette.accentHover,
    '--gz-accent-soft': palette.accentSoft,
    '--gz-stage': palette.stage,
    '--gz-grid': palette.grid,
    '--gz-success': palette.success,
    '--gz-warning': palette.warning,
    '--gz-danger': palette.danger,
    '--gz-info': palette.info,
    '--gz-cta-bg': palette.ctaBg,
    '--gz-cta-border': palette.accentSoft,
    '--gz-footer': palette.footer,
    '--gz-container': '1328px',
    '--gz-radius-card': '16px',
    '--gz-radius-panel': '12px',
    '--gz-radius-control': '8px',
  };
}

export function createAppTheme(themeName = DEFAULT_THEME, accentName) {
  const palette = appPalette(themeName, accentName);

  return createTheme({
    palette: {
      mode: palette.mode,
      primary: { main: palette.accent, contrastText: '#ffffff' },
      background: { default: palette.bg, paper: palette.surface },
      text: { primary: palette.text, secondary: palette.textSecondary },
      divider: palette.border,
      success: { main: palette.success },
      warning: { main: palette.warning },
      error: { main: palette.danger },
      info: { main: palette.info },
    },
    typography: {
      fontFamily: FONT_FAMILY,
    },
    shape: {
      borderRadius: 12,
    },
    components: {
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: {
            textTransform: 'none',
            fontWeight: 600,
            fontFamily: FONT_FAMILY,
            borderRadius: 8,
            letterSpacing: 0,
          },
          sizeLarge: { height: 52, padding: '0 24px', fontSize: 16 },
          sizeMedium: { height: 40, padding: '0 18px', fontSize: 15 },
          containedPrimary: {
            backgroundColor: palette.accent,
            '&:hover': { backgroundColor: palette.accentHover },
          },
          outlinedPrimary: {
            borderColor: palette.accent,
            color: palette.text,
            '&:hover': {
              borderColor: palette.accentHover,
              backgroundColor: palette.accentSoft,
            },
          },
        },
        // В MUI 9 цвет и вид кнопки больше не складываются в класс outlinedInherit.
        variants: [
          {
            props: { variant: 'outlined', color: 'inherit' },
            style: {
              borderColor: palette.border,
              color: palette.text,
              '&:hover': {
                borderColor: palette.borderStrong,
                backgroundColor: palette.surfaceRaised,
              },
            },
          },
        ],
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            color: palette.text,
            '&:hover': { backgroundColor: palette.surfaceRaised },
          },
        },
      },
      MuiDrawer: {
        styleOverrides: {
          paper: { backgroundColor: palette.surfaceHero, backgroundImage: 'none' },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: { backgroundImage: 'none', border: `1px solid ${palette.border}` },
        },
      },
      MuiCssBaseline: {
        styleOverrides: {
          ':root': cssVariables(palette),
          html: { scrollBehavior: 'smooth', colorScheme: palette.mode },
          body: {
            margin: 0,
            backgroundColor: palette.bg,
            color: palette.text,
            fontFamily: FONT_FAMILY,
            WebkitFontSmoothing: 'antialiased',
            MozOsxFontSmoothing: 'grayscale',
          },
          'section[id]': { scrollMarginTop: '96px' },
          '::selection': { backgroundColor: palette.accentSoft },
        },
      },
    },
  });
}

export const theme = createAppTheme(DEFAULT_THEME);
