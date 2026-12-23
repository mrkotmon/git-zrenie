import { useDispatch, useSelector } from 'react-redux';
import { updateSettings } from '../store/settingsSlice.js';
import './ThemeSwitch.css';

export default function ThemeSwitch({ className = '' }) {
  const dispatch = useDispatch();
  const mode = useSelector((state) => state.settings.values.color_mode);
  const modes = ['dark', 'light', 'system'];
  const label = { dark: 'Тёмная', light: 'Светлая', system: 'Как в системе' }[mode];
  const next = modes[(modes.indexOf(mode) + 1) % modes.length];

  return (
    <button
      type="button"
      className={`theme-switch${className ? ` ${className}` : ''}`}
      onClick={() => dispatch(updateSettings({ color_mode: next }))}
      aria-label={`Сменить тему, сейчас: ${label}`}
      title="Сменить тему"
    >
      {label}
    </button>
  );
}
