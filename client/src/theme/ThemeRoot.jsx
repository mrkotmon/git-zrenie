import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { THEME_STORAGE_KEY } from '../store/uiSlice.js';
import { COLOR_MODE_STORAGE_KEY } from '../store/settingsSlice.js';
import { createAppTheme } from './theme.js';

/** Применяет выбранную тему ко всему приложению: MUI-тема, CSS-переменные и data-theme на html. */
export default function ThemeRoot({ children }) {
  const themeName = useSelector((state) => state.ui.theme);
  const { color_mode: mode, accent_color: accent } = useSelector((state) => state.settings.values);
  const [systemLight, setSystemLight] = useState(
    () => globalThis.matchMedia?.('(prefers-color-scheme: light)').matches ?? false,
  );
  const effectiveTheme =
    mode === 'light' || (mode === 'system' && systemLight)
      ? 'paper'
      : themeName === 'blueprint'
        ? 'blueprint'
        : 'graphite';
  const muiTheme = useMemo(() => createAppTheme(effectiveTheme, accent), [effectiveTheme, accent]);

  useEffect(() => {
    const media = globalThis.matchMedia?.('(prefers-color-scheme: light)');
    if (!media) return undefined;
    const change = (event) => setSystemLight(event.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = effectiveTheme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeName);
      localStorage.setItem(COLOR_MODE_STORAGE_KEY, mode);
    } catch {
      // Хранилище может быть недоступно — тогда тема просто не сохранится.
    }
  }, [themeName, effectiveTheme, mode]);

  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
