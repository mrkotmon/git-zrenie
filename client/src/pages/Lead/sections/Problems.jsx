import MoreButton, { useExtra } from '../../../components/MoreButton.jsx';

const branchUrl = (owner, name, branch) =>
  `https://github.com/${owner}/${name}/tree/${branch.split('/').map(encodeURIComponent).join('/')}`;

export default function Problems({ owner, name, data: { problems, sprint } }) {
  const extra = useExtra(problems.length);
  return (
    <section className="report-panel lead-problems" aria-labelledby="lead-problems-title">
      <h2 id="lead-problems-title" className="report-panel__title">
        Проблемные ветки и PR
      </h2>
      {problems.length === 0 ? (
        <p className="report-panel__text">
          {sprint.phase === 'planned'
            ? 'Спринт ещё не начался.'
            : 'Всё в порядке: ни один PR не ждёт дольше 3 дней.'}
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th scope="col">Ветка</th>
              <th scope="col">Проблема</th>
              <th scope="col">Ответственный</th>
              <th scope="col">Что сделать</th>
            </tr>
          </thead>
          <tbody>
            {problems.map((row, index) => (
              <tr key={`${row.kind}-${row.pull ?? row.branch}`} className={extra.classOf(index)}>
                <td data-label="Ветка">
                  <a
                    href={row.url ?? branchUrl(owner, name, row.branch)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {row.branch}
                  </a>
                </td>
                <td data-label="Проблема" className="lead-problems__problem">
                  {row.problem}
                </td>
                <td data-label="Ответственный">{row.owner ?? '—'}</td>
                <td data-label="Что сделать">{row.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <MoreButton {...extra} />
      {sprint.phase === 'finished' && (
        <p className="report-panel__text lead-page__footnote">
          Спринт прошёл: здесь PR, которые ждали на его последний день. Заброшенные ветки видны
          только в текущем спринте, их прошлое состояние GitHub не хранит.
        </p>
      )}
    </section>
  );
}
