import { useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import CssBaseline from '@mui/material/CssBaseline';
import { ThemeProvider } from '@mui/material/styles';
import { THEME_STORAGE_KEY } from '../store/uiSlice.js';
import { createAppTheme } from './theme.js';

/** Применяет выбранную тему ко всему приложению: MUI-тема, CSS-переменные и data-theme на html. */
export default function ThemeRoot({ children }) {
  const themeName = useSelector((state) => state.ui.theme);
  const muiTheme = useMemo(() => createAppTheme(themeName), [themeName]);

  useEffect(() => {
    document.documentElement.dataset.theme = themeName;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeName);
    } catch {
      // Хранилище может быть недоступно — тогда тема просто не сохранится.
    }
  }, [themeName]);

  return (
    <ThemeProvider theme={muiTheme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
