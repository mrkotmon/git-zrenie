import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { snowToggled } from '../store/uiSlice.js';
import { isSnowAvailable } from './season.js';
import './festive.css';

/** Кнопка-снежинка в шапке. Вне новогоднего сезона её нет. */
export default function SnowSwitch() {
  const dispatch = useDispatch();
  const enabled = useSelector((state) => state.ui.snow);
  const [available] = useState(() => isSnowAvailable());
  if (!available) return null;

  return (
    <button
      type="button"
      className="snow-switch"
      aria-pressed={enabled}
      aria-label="Снег и гирлянда"
      title={enabled ? 'Выключить снег' : 'Включить снег'}
      onClick={() => dispatch(snowToggled())}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9.5 3.8 12 6l2.5-2.2M9.5 20.2 12 18l2.5 2.2M3.5 10.6l3.2-1-.7-3.3M20.5 13.4l-3.2 1 .7 3.3M20.5 10.6l-3.2-1 .7-3.3M3.5 13.4l3.2 1-.7 3.3" />
      </svg>
    </button>
  );
}
