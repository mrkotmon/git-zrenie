import { EyeIcon, EyeOffIcon } from '../../../components/icons/GraphIcons.jsx';
import { BRANCHES } from '../graphData.js';

const LINES = [
  { id: 'active', label: 'в работе' },
  { id: 'merged', label: 'слита' },
  { id: 'stale', label: 'заброшена' },
];

export default function BranchesPanel({
  selectedBranch,
  hiddenBranches,
  onSelectBranch,
  onToggleBranch,
  showLegend = true,
  branches = BRANCHES,
}) {
  return (
    <aside className="branches" aria-labelledby="branches-title">
      <div className="branches__head">
        <h2 id="branches-title" className="branches__title">
          Ветки
        </h2>
        <p className="branches__hint">клик — последний коммит</p>
      </div>

      <ul className="branches__list">
        {branches.map((branch) => {
          const isHidden = hiddenBranches.has(branch.name);
          const isSelected = selectedBranch === branch.name;

          return (
            <li
              key={branch.name}
              className={[
                'branch',
                isSelected ? 'branch--selected' : '',
                isHidden ? 'branch--hidden' : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <button
                type="button"
                className="branch__select"
                aria-pressed={isSelected}
                aria-label={`${branch.name}, ${branch.status}`}
                onClick={() => onSelectBranch(branch.name)}
              >
                <span
                  className="branch__dot"
                  style={{ backgroundColor: branch.color }}
                  aria-hidden="true"
                />
                <span className="branch__body">
                  <span className="branch__name">{branch.name}</span>
                  <span className={`branch__status branch__status--${branch.tone}`}>
                    {branch.status}
                  </span>
                </span>
              </button>

              <button
                type="button"
                className="branch__eye"
                aria-pressed={!isHidden}
                aria-label={`${isHidden ? 'Показать' : 'Скрыть'} ветку ${branch.name}`}
                onClick={() => onToggleBranch(branch.name)}
              >
                {isHidden ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </li>
          );
        })}
      </ul>

      {showLegend && (
        <section className="branches__help" aria-labelledby="branches-help-title">
          <h3 id="branches-help-title">Как читать</h3>
          <p>
            Цветная лента — ветка. Она отходит от основной там, где начали работу, кружки на ней —
            коммиты по порядку. Лента вернулась обратно — ветку слили, оборвалась — нет.
          </p>
          <ul className="branches__legend">
            {LINES.map(({ id, label }) => (
              <li key={id}>
                <span className={`branches__line branches__line--${id}`} aria-hidden="true" />
                {label}
              </li>
            ))}
          </ul>
          <p>
            Чем выше и крупнее кружок, тем больше строк изменили. Двойное кольцо — merge. Шаг между
            коммитами одинаковый, даты подписаны внизу.
          </p>
        </section>
      )}
    </aside>
  );
}
