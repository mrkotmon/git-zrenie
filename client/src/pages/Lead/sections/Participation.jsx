const SERIES = [
  { key: 'commits', label: 'коммиты' },
  { key: 'pulls', label: 'PR' },
  { key: 'reviews', label: 'ревью' },
];

export default function Participation({ data: { participation, reviewConcentration, coverage } }) {
  const total = (person) => SERIES.reduce((sum, { key }) => sum + person[key], 0);
  const max = Math.max(1, ...participation.map(total));
  const series = coverage.reviews ? SERIES : SERIES.slice(0, 2);

  return (
    <section className="report-panel" aria-labelledby="lead-people-title">
      <div className="lead-people__head">
        <h2 id="lead-people-title" className="report-panel__title">
          Участие в спринте
        </h2>
        <span>распределение нагрузки, а не рейтинг</span>
      </div>
      {participation.length === 0 ? (
        <p className="report-panel__text">За этот период нет ни коммитов, ни PR.</p>
      ) : (
        <>
          <ul className="lead-people__legend" aria-hidden="true">
            {series.map(({ key, label }) => (
              <li key={key} className={`lead-people__key lead-people__key--${key}`}>
                {label}
              </li>
            ))}
          </ul>
          <ul className="lead-people">
            {participation.map((person) => (
              <li
                key={person.login}
                aria-label={`${person.login}: ${series.map(({ key, label }) => `${label} ${person[key]}`).join(', ')}`}
              >
                <span className="lead-people__name">{person.login}</span>
                <span className="lead-people__bar" aria-hidden="true">
                  {series.map(({ key }) =>
                    person[key] > 0 ? (
                      <i
                        key={key}
                        className={`lead-people__part lead-people__part--${key}`}
                        style={{ width: `${(person[key] / max) * 100}%` }}
                      />
                    ) : null,
                  )}
                </span>
                <span className="lead-people__numbers" aria-hidden="true">
                  {series.map(({ key }) => person[key]).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
          {reviewConcentration && (
            <p className="lead-people__warning">{reviewConcentration.text}</p>
          )}
        </>
      )}
    </section>
  );
}
