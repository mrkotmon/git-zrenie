import MoreButton, { useExtra } from '../../../components/MoreButton.jsx';

const VERDICTS = {
  ok: { label: 'в порядке', tone: 'success' },
  no_code: { label: 'нет кода', tone: 'warning' },
  stuck: { label: 'застряла', tone: 'warning' },
  fresh: { label: 'только взяли', tone: 'neutral' },
  todo: { label: 'не начата', tone: 'neutral' },
  done_no_code: { label: 'без кода', tone: 'neutral' },
};

export default function Tasks({ data: { tasks, sprint } }) {
  const extra = useExtra(tasks.length);
  const verdictOf = ({ verdict }) =>
    VERDICTS[verdict] ?? { label: `не в ${sprint.target}`, tone: 'warning' };

  return (
    <section className="report-panel" aria-labelledby="lead-tasks-title">
      <h2 id="lead-tasks-title" className="report-panel__title">
        Задачи спринта и код
      </h2>
      {tasks.length === 0 ? (
        <p className="report-panel__text">
          Задач не нашли. Сюда попадают issues из итерации GitHub Projects с теми же датами, а без
          доски — закрытые за спринт и те, у которых есть исполнитель.
        </p>
      ) : (
        <ul className="lead-tasks">
          {tasks.map((task, index) => {
            const { label, tone } = verdictOf(task);
            return (
              <li key={task.number} className={extra.classOf(index)}>
                <div>
                  <a href={task.url} target="_blank" rel="noreferrer">
                    <span className="lead-tasks__number">#{task.number}</span> {task.title}
                  </a>
                  <p>{[task.text, task.assignees.join(', ')].filter(Boolean).join(' · ')}</p>
                </div>
                <span className={`report-badge report-badge--${tone}`}>{label}</span>
              </li>
            );
          })}
        </ul>
      )}
      <MoreButton {...extra} />
    </section>
  );
}
