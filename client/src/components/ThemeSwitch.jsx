import { useDispatch, useSelector } from 'react-redux';
import { PALETTES, THEME_IDS } from '../theme/theme.js';
import { themeChanged } from '../store/uiSlice.js';
import './ThemeSwitch.css';

export default function ThemeSwitch({ className = '' }) {
  const dispatch = useDispatch();
  const theme = useSelector((state) => state.ui.theme);
  const label = PALETTES[theme]?.label ?? theme;
  const next = THEME_IDS[(THEME_IDS.indexOf(theme) + 1) % THEME_IDS.length];

  return (
    <button
      type="button"
      className={`theme-switch${className ? ` ${className}` : ''}`}
      onClick={() => dispatch(themeChanged(next))}
      aria-label={`Сменить тему, сейчас: ${label}`}
      title="Сменить тему"
    >
      {label}
    </button>
  );
}
