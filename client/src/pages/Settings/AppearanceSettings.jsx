import { useDispatch, useSelector } from 'react-redux';
import { NODE_STYLES, THEMES, VIEWS } from '../Graph/graphData.js';
import { ACCENTS, PALETTES } from '../../theme/theme.js';
import { updateSettings } from '../../store/settingsSlice.js';

const MODES = [
  ['dark', 'Тёмная'],
  ['light', 'Светлая'],
  ['system', 'Как в системе'],
];
const ACCENT_LABELS = {
  red: 'Красный',
  blue: 'Синий',
  turquoise: 'Бирюзовый',
  pink: 'Розовый',
  yellow: 'Жёлтый',
};

function Choices({ label, value, options, onChange }) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  );
  return (
    <div className="settings-choice-row">
      <span>{label}</span>
      <div
        className="settings-segments"
        role="group"
        aria-label={label}
        style={{ '--segments': options.length, '--selected': selectedIndex }}
      >
        <span className="settings-segments__highlight" aria-hidden="true" />
        {options.map(({ id, label: text }) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function AppearanceSettings() {
  const dispatch = useDispatch();
  const values = useSelector((state) => state.settings.values);
  const theme = useSelector((state) => state.ui.theme);
  const change = (key, value) => dispatch(updateSettings({ [key]: value }));
  return (
    <>
      <section className="settings-card">
        <h2>Тема интерфейса</h2>
        <p>Меняет оформление всех страниц.</p>
        <div className="settings-modes">
          {MODES.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={values.color_mode === id}
              onClick={() => change('color_mode', id)}
            >
              <span className={`settings-preview settings-preview--${id}`} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              {label}
            </button>
          ))}
        </div>
      </section>
      <section className="settings-card">
        <h2>Цвет акцента</h2>
        <p>Кнопки, выделения и активные вкладки.</p>
        <div className="settings-accents">
          {Object.entries(ACCENTS).map(([id, color]) => (
            <button
              type="button"
              key={id}
              aria-pressed={values.accent_color === id}
              onClick={() => change('accent_color', id)}
            >
              <span style={{ backgroundColor: color }} aria-hidden="true">
                {values.accent_color === id ? '✓' : ''}
              </span>
              {ACCENT_LABELS[id]}
            </button>
          ))}
        </div>
      </section>
      <section className="settings-card">
        <h2>Граф по умолчанию</h2>
        <p>Применяется при открытии нового графа. На графе параметры тоже можно менять.</p>
        <Choices
          label="Стиль сцены"
          value={theme}
          options={THEMES.map((item) => ({ ...item, label: PALETTES[item.id].label }))}
          onChange={(value) => change('graph_theme', value)}
        />
        <Choices
          label="Вид коммитов"
          value={values.node_style}
          options={NODE_STYLES}
          onChange={(value) => change('node_style', value)}
        />
        <Choices
          label="Тип"
          value={values.graph_view}
          options={VIEWS}
          onChange={(value) => change('graph_view', value)}
        />
        <label className="settings-toggle">
          <span>Тени под коммитами</span>
          <input
            type="checkbox"
            role="switch"
            checked={values.graph_shadows}
            onChange={(event) => change('graph_shadows', event.target.checked)}
          />
        </label>
        <label className="settings-toggle">
          <span>Подсказка «Как читать»</span>
          <input
            type="checkbox"
            role="switch"
            checked={values.show_graph_legend}
            onChange={(event) => change('show_graph_legend', event.target.checked)}
          />
        </label>
      </section>
    </>
  );
}
