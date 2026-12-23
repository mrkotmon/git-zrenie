const hours = (value) => {
  if (value === null) return '—';
  if (value < 1) return 'меньше часа';
  return value < 48 ? `${value} ч` : `${Math.round(value / 24)} дн.`;
};

export default function Retro({ data: { retro, coverage } }) {
  const facts = [
    ['Коммиты', retro.commits],
    // Без входа размер коммитов неизвестен: ноль выглядел бы как вывод.
    retro.additions + retro.deletions > 0 && ['Строки', `+${retro.additions} −${retro.deletions}`],
    ['PR открыто', retro.createdPulls],
    ['PR слито', retro.mergedPulls.length],
    ['Задач закрыто', retro.closedTasks],
    ['PR живёт до слияния', hours(retro.medianMergeHours)],
    coverage.reviews && ['Первый ответ на PR', hours(retro.medianFirstReviewHours)],
  ].filter(Boolean);

  return (
    <section className="report-panel" aria-labelledby="lead-retro-title">
      <h2 id="lead-retro-title" className="report-panel__title">
        К ретроспективе
      </h2>
      <dl className="lead-retro">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {retro.mergedPulls.length > 0 && (
        <>
          <h3 className="lead-retro__subtitle">Что вошло</h3>
          <ul className="lead-retro__pulls">
            {retro.mergedPulls.map((pull) => (
              <li key={pull.number}>
                <a href={pull.url} target="_blank" rel="noreferrer">
                  #{pull.number} {pull.title}
                </a>{' '}
                <span>{pull.author}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
