import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useParams } from 'react-router-dom';
import { Button } from '@mui/material';
import RepoLayout, { ReportNotes, ReportState, StatCard } from '../../components/RepoLayout.jsx';
import SprintDialog from '../../components/SprintDialog.jsx';
import { useSprints } from '../../hooks/useSprints.js';
import { sprintRange } from '../../lib/sprintDates.js';
import { loadSprintReport } from '../../store/analysisSlice.js';
import { sprintSelected } from '../../store/sprintsSlice.js';
import { chooseSprint, phaseText } from './chooseSprint.js';
import Participation from './sections/Participation.jsx';
import Problems from './sections/Problems.jsx';
import Retro from './sections/Retro.jsx';
import Tasks from './sections/Tasks.jsx';
import './Lead.css';

const join = (parts) => parts.filter(Boolean).join(' · ');

function Cards({ cards }) {
  const { openPulls, branches, tasks, soleOwners } = cards;
  const modules = soleOwners.modules.slice(0, 3).join(' · ');
  const more = soleOwners.total > 3 ? ` и ещё ${soleOwners.total - 3}` : '';
  return (
    <section className="stat-cards" aria-label="Сводка">
      <StatCard
        label="Открытые PR"
        value={openPulls.total}
        warning={openPulls.overdue > 0}
        hint={
          openPulls.overdue === null
            ? 'ревью видны после входа'
            : openPulls.overdue > 0
              ? `ждут ревью от 3 дней: ${openPulls.overdue}`
              : 'никто не ждёт ревью дольше 3 дней'
        }
      />
      <StatCard
        label="Проблемные ветки"
        value={branches.total}
        warning={branches.total > 0}
        hint={
          join([
            branches.stale > 0 && `заброшено ${branches.stale}`,
            branches.notPorted > 0 && `не перенесены исправления ${branches.notPorted}`,
          ]) || 'заброшенных нет'
        }
      />
      <StatCard
        label="Задачи без кода"
        value={tasks.noCode}
        warning={tasks.noCode + tasks.stuck + tasks.notInTarget > 0}
        hint={
          join([
            tasks.noCode > 0 && 'статус не совпадает с веткой',
            tasks.stuck > 0 && `застряли ${tasks.stuck}`,
            tasks.notInTarget > 0 && `не дошли до ветки ${tasks.notInTarget}`,
          ]) || (tasks.total > 0 ? `всего задач ${tasks.total}` : 'задач в спринте нет')
        }
      />
      <StatCard
        label="Модули с одним владельцем"
        value={soleOwners.total}
        hint={soleOwners.total > 0 ? modules + more : 'знания распределены'}
      />
    </section>
  );
}

function coverageNotes({ coverage, sprint }, report) {
  const notes = [];
  if (sprint.id === null) {
    notes.push('Спринтов пока нет, показаны последние 14 дней. Создайте спринт со своими датами.');
  }
  if (report.source === 'server' && coverage.projectAccess === 'missing_scope') {
    notes.push('Нет доступа к доскам GitHub Projects: статусы задач взяты по исполнителю.');
  }
  if (coverage.truncated.commits || coverage.truncated.pullRequests || coverage.truncated.issues) {
    notes.push('Репозиторий большой: прочитаны последние коммиты, PR и задачи, а не все.');
  }
  if (sprint.branch && sprint.target !== sprint.branch) {
    notes.push(`Ветки ${sprint.branch} больше нет, сравниваем с ${sprint.target}.`);
  }
  return notes;
}

/** Печать в PDF: имя файла браузер берёт из заголовка страницы. */
function printReport(title) {
  const previous = document.title;
  document.title = title;
  window.addEventListener('afterprint', () => (document.title = previous), { once: true });
  window.print();
}

export default function Lead() {
  const { owner, name } = useParams();
  const dispatch = useDispatch();
  const { items, selected, status: sprintsStatus, error: sprintsError } = useSprints(owner, name);
  const report = useSelector((state) => state.analysis.sprint);
  const [dialogOpen, setDialogOpen] = useState(false);

  const sprint = useMemo(() => chooseSprint(items, selected), [items, selected]);
  const sprintsReady = sprintsStatus === 'succeeded' || sprintsStatus === 'failed';

  useEffect(() => {
    if (sprintsReady) dispatch(loadSprintReport({ owner, name, sprint }));
  }, [dispatch, owner, name, sprint, sprintsReady]);

  const current = report.key === `${owner}/${name}`.toLowerCase() ? report : null;
  const data = current?.data;
  // Пока считается другой спринт, на экране ещё старые числа: не выдаём их за новые.
  const stale =
    data && ['startAt', 'endAt', 'branch'].some((field) => data.sprint[field] !== sprint[field]);
  const shown = stale || current?.status === 'failed' ? null : data;
  const range = sprintRange(sprint);

  return (
    <RepoLayout owner={owner} name={name} opened={Boolean(data)} className="lead-page">
      <header className="repo-layout__head">
        <div>
          <h1 className="repo-layout__title">{sprint.name}</h1>
          <p className="repo-layout__subtitle">
            {join([
              range,
              sprint.id !== null && phaseText(sprint),
              shown?.sprint.target && `задачи сливаются в ${shown.sprint.target}`,
            ])}
          </p>
        </div>
        <div className="lead-page__actions">
          {items.length > 1 && (
            <label className="lead-page__select">
              <span className="visually-hidden">Спринт</span>
              <select
                value={sprint.id ?? ''}
                onChange={(event) => dispatch(sprintSelected(Number(event.target.value)))}
              >
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {sprintRange(item)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <Button variant="outlined" color="inherit" onClick={() => setDialogOpen(true)}>
            {items.length > 0 ? 'Настройки для спринта' : 'Создать спринт'}
          </Button>
          <Button
            variant="contained"
            disabled={!shown}
            onClick={() => printReport(`${owner}-${name} ${sprint.name}`)}
          >
            Экспорт в PDF
          </Button>
        </div>
      </header>

      {sprintsError && !dialogOpen && (
        <p className="report-panel__text" role="alert">
          {sprintsError.message}
        </p>
      )}

      {shown ? (
        <>
          <ReportNotes report={current} notes={coverageNotes(shown, current)} />
          <Cards cards={shown.cards} />
          <div className="lead-page__grid">
            <div className="lead-page__column">
              <Problems owner={owner} name={name} data={shown} />
              <Participation data={shown} />
            </div>
            <div className="lead-page__column">
              <Tasks data={shown} />
              <Retro data={shown} />
            </div>
          </div>
        </>
      ) : (
        <ReportState
          report={current ?? { status: 'loading' }}
          onRetry={() => dispatch(loadSprintReport({ owner, name, sprint }))}
        />
      )}

      <SprintDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        owner={owner}
        name={name}
        branches={data?.branchNames ?? []}
        suggested={current?.suggestedSprints}
      />
    </RepoLayout>
  );
}
