import { SPRINTS } from '../graphData.js';

export default function SprintsPanel({
  selectedSprint,
  onSelectSprint,
  onManage,
  sprints = SPRINTS,
}) {
  if (sprints.length === 0 && !onManage) return null;

  return (
    <section className="sprints" aria-label="Фильтр по спринтам">
      {sprints.length > 0 && (
        <button
          type="button"
          className={`sprint sprint--all${selectedSprint === 'all' ? ' sprint--active' : ''}`}
          aria-pressed={selectedSprint === 'all'}
          onClick={() => onSelectSprint('all')}
        >
          Все
        </button>
      )}

      {sprints.map((sprint) => (
        <button
          key={sprint.id}
          type="button"
          className={['sprint', selectedSprint === sprint.id ? 'sprint--active' : '']
            .filter(Boolean)
            .join(' ')}
          aria-pressed={selectedSprint === sprint.id}
          onClick={() => onSelectSprint(sprint.id)}
        >
          <span className="sprint__name">{sprint.label}</span>
          <span className="sprint__range">{sprint.range}</span>
          <span className="sprint__count">
            {sprint.count ?? (sprint.current ? 'идёт сейчас' : `${sprint.commits} комм.`)}
            {sprint.current && (
              <span
                className="sprint__dot"
                title="Идёт сейчас"
                role={sprint.count ? 'img' : undefined}
                aria-label={sprint.count ? 'идёт сейчас' : undefined}
                aria-hidden={sprint.count ? undefined : 'true'}
              />
            )}
          </span>
        </button>
      ))}

      {onManage && (
        <button type="button" className="sprint sprint--manage" onClick={onManage}>
          <span className="sprint__name">
            {sprints.length > 0 ? 'Настроить спринты' : '+ Добавить спринт'}
          </span>
          <span className="sprint__range">
            {sprints.length > 0 ? 'добавить, изменить' : 'и смотреть граф по периодам'}
          </span>
        </button>
      )}
    </section>
  );
}
