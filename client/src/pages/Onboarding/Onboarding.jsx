import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router-dom';
import { Button } from '@mui/material';
import { plural } from '../../analysis/common.js';
import MoreButton, { useExtra } from '../../components/MoreButton.jsx';
import RepoLayout, { ReportNotes, ReportState, StatCard } from '../../components/RepoLayout.jsx';
import { compareBranches, withColors } from '../../lib/branchColors.js';
import { githubPathUrl } from '../../lib/githubFileUrl.js';
import { loadOnboarding } from '../../store/analysisSlice.js';
import { sprintSelected } from '../../store/sprintsSlice.js';
import './Onboarding.css';

const MODULES_SHOWN = 6;
const percent = (share) => `${Math.round(share * 100)}%`;
const join = (parts) => parts.filter(Boolean).join(' · ');
const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function Cards({ cards: { branches, versions, modules, people } }) {
  return (
    <section className="stat-cards" aria-label="Проект в цифрах">
      <StatCard
        value={plural(branches.total, 'ветка', 'ветки', 'веток')}
        hint={join([
          `активных ${branches.active}`,
          `слито ${branches.merged}`,
          branches.stale > 0 && `заброшено ${branches.stale}`,
          branches.unknown > 0 && `статус неизвестен ${branches.unknown}`,
        ])}
      />
      <StatCard
        value={plural(versions.length, 'версия', 'версии', 'версий')}
        hint={
          join(
            versions.slice(0, 3).map(({ name, status }) => `${name}: ${status.toLowerCase()}`),
          ) || 'релизных веток нет'
        }
      />
      <StatCard
        value={plural(modules.total, 'модуль', 'модуля', 'модулей')}
        hint={modules.core.length > 0 ? `больше всего правок: ${modules.core.join(', ')}` : ''}
      />
      <StatCard
        value={plural(people.total, 'человек', 'человека', 'человек')}
        hint={`активны за 30 дней: ${people.activeLast30}`}
      />
    </section>
  );
}

function Route({ route, repoUrl }) {
  return (
    <section className="report-panel" aria-labelledby="onboarding-route">
      <h2 id="onboarding-route" className="report-panel__title">
        Маршрут чтения
      </h2>
      <p className="report-panel__text">От общего к деталям: с чего начать знакомство с кодом.</p>
      {route.length === 0 ? (
        <p className="report-panel__text">Подходящих файлов не нашли.</p>
      ) : (
        <ol className="onboarding-route">
          {route.map(({ path, reason }) => (
            <li key={path}>
              <a href={githubPathUrl(repoUrl, path)} target="_blank" rel="noreferrer">
                {path}
              </a>
              <p>{reason}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Branches({ branches, flow }) {
  const extra = useExtra(branches.length);
  // Цвета те же, что на графе: их раздаёт один и тот же порядок веток.
  const colors = new Map(
    withColors(branches.toSorted(compareBranches)).map(({ name, color }) => [name, color]),
  );
  const mainName = branches.find((branch) => branch.role === 'main')?.name ?? 'main';
  const names = { feature: 'feature/*', develop: 'develop', release: 'release/*', main: mainName };

  return (
    <section className="report-panel" aria-labelledby="onboarding-branches">
      <h2 id="onboarding-branches" className="report-panel__title">
        Какие ветки живые
      </h2>
      {flow.length > 1 && (
        <ol className="onboarding-flow" aria-label="Путь изменений">
          {flow.map((role) => (
            <li key={role}>{names[role]}</li>
          ))}
        </ol>
      )}
      <ul className="onboarding-branches">
        {branches.map((branch, index) => (
          <li key={branch.name} className={extra.classOf(index)}>
            <i style={{ background: colors.get(branch.name) }} aria-hidden="true" />
            <div>
              <strong>{branch.name}</strong>
              <p>{branch.hint}</p>
            </div>
            <span className={`report-badge report-badge--${branch.tone}`}>{branch.status}</span>
          </li>
        ))}
      </ul>
      <MoreButton {...extra} />
    </section>
  );
}

function Owners({ modules: { items, coverage } }) {
  return (
    <section className="report-panel" aria-labelledby="onboarding-owners">
      <h2 id="onboarding-owners" className="report-panel__title">
        Кого спросить
      </h2>
      <p className="report-panel__text">
        Кто изменил больше строк за последний год.
        {coverage.commits < coverage.total &&
          ` Посчитано по ${coverage.commits} из ${coverage.total} коммитов.`}
      </p>
      {items.length > 0 && (
        <ul className="onboarding-owners">
          {items.slice(0, MODULES_SHOWN).map(({ path, owners, soleOwner }) => (
            <li key={path} className={soleOwner ? 'onboarding-owners__sole' : ''}>
              <div>
                <span>{path === '/' ? 'корень проекта' : path}</span>
                <span>
                  {owners[0].author} · {percent(owners[0].share)}
                </span>
              </div>
              <b aria-hidden="true">
                <i style={{ width: percent(owners[0].share) }} />
              </b>
              {soleOwner && <p>Единственный владелец — остальные этот код почти не трогали</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Timeline({ events }) {
  if (events.length === 0) return null;
  return (
    <section className="report-panel" aria-labelledby="onboarding-timeline">
      <h2 id="onboarding-timeline" className="report-panel__title">
        Как проект рос
      </h2>
      <ol className="onboarding-timeline">
        {events.map((event) => (
          <li key={`${event.at}-${event.title}`}>
            <time dateTime={event.at}>{dateFormat.format(new Date(event.at))}</time>
            {event.url ? (
              <a href={event.url} target="_blank" rel="noreferrer">
                {event.title}
              </a>
            ) : (
              <span>{event.title}</span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Onboarding() {
  const { owner, name } = useParams();
  const dispatch = useDispatch();
  const initialized = useSelector((state) => state.auth.initialized);
  const report = useSelector((state) => state.analysis.onboarding);

  // Пока не известно, вошёл ли пользователь, не ясно, откуда читать данные.
  useEffect(() => {
    if (initialized) dispatch(loadOnboarding({ owner, name }));
  }, [dispatch, initialized, owner, name]);

  const current = report.key === `${owner}/${name}`.toLowerCase() ? report : null;
  const data = current?.status === 'failed' ? null : current?.data;
  const repoUrl = `https://github.com/${owner}/${name}`;
  const base = `/repo/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

  return (
    <RepoLayout owner={owner} name={name} opened={Boolean(data)}>
      <header className="repo-layout__head">
        <h1 className="repo-layout__title">
          Первый день в{' '}
          <em>
            {owner}/{name}
          </em>
        </h1>
        {data?.route.length > 0 && (
          <Button
            variant="contained"
            component={Link}
            to={`${base}/graph?route=1`}
            // Маршрут идёт по всей истории, фильтр по спринту его бы спрятал.
            onClick={() => dispatch(sprintSelected(null))}
          >
            Показать маршрут на графе
          </Button>
        )}
      </header>

      {data ? (
        <>
          <ReportNotes report={current} />
          <Cards cards={data.cards} />
          <div className="onboarding-grid">
            <Route route={data.route} repoUrl={repoUrl} />
            <Branches branches={data.branches} flow={data.flow} />
            <div className="onboarding-grid__column">
              <Owners modules={data.modules} />
              <Timeline events={data.timeline} />
            </div>
          </div>
        </>
      ) : (
        <ReportState
          report={current ?? { status: 'loading' }}
          onRetry={() => dispatch(loadOnboarding({ owner, name }))}
        />
      )}
    </RepoLayout>
  );
}
