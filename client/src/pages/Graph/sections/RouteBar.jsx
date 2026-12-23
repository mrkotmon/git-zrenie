import { useState } from 'react';

/** Полоса «Маршрут чтения» над сценой: шаг открывает коммит, где файл меняли последним. */
export default function RouteBar({ route, shown, onSelect, onClose }) {
  const [active, setActive] = useState(null);
  const steps = route.steps ?? [];
  const step = steps[active];

  let hint = 'Номер на графе — коммит, в котором файл меняли последним. Нажмите на шаг.';
  if (route.status === 'failed') hint = route.error?.message ?? 'Не удалось собрать маршрут.';
  else if (steps.length === 0) {
    hint = route.status === 'loading' ? 'Собираем маршрут…' : 'Файлов для маршрута не нашли.';
  } else if (step) {
    hint = step.reason;
    if (!shown.has(step.sha)) hint += ' Коммит старый, на графе его нет — детали справа.';
  }

  return (
    <section className="route-bar" aria-label="Маршрут чтения">
      <ol>
        {steps.map(({ path, sha }, index) => (
          <li key={path}>
            <button
              type="button"
              aria-pressed={active === index}
              disabled={!sha}
              title={sha ? path : `${path}: неизвестно, в каком коммите его меняли`}
              onClick={() => {
                setActive(index);
                onSelect(sha);
              }}
            >
              <span>{index + 1}</span>
              {path.split('/').filter(Boolean).at(-1)}
            </button>
          </li>
        ))}
      </ol>
      <p role="status">{hint}</p>
      <button type="button" className="route-bar__close" onClick={onClose}>
        Закрыть маршрут
      </button>
    </section>
  );
}
