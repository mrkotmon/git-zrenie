import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Button } from '@mui/material';
import searchIcon from '../../assets/icons/search.svg';
import AppHeader from '../../components/AppHeader.jsx';
import GithubIcon from '../../components/icons/GithubIcon.jsx';
import { parseRepoInput, repoPath } from '../../lib/repoInput.js';
import { requestLogout } from '../../store/authSlice.js';
import { deleteRun, loadRuns } from '../../store/runsSlice.js';
import { GOALS, reachGoal } from '../../monitoring/analytics.js';
import './Runs.css';

const EXAMPLES = [
  { owner: 'facebook', name: 'react', note: 'большой проект' },
  { owner: 'vitejs', name: 'vite', note: 'много релизных веток' },
  { owner: 'mrkotmon', name: 'git-zrenie', note: 'наш проект' },
];

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const dateTimeFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

function ProfileCard({ user, preferences, recentCount, onLogout }) {
  if (!user) {
    return null;
  }

  return (
    <aside className="runs-side" aria-label="Профиль">
      <section className="runs-card runs-profile">
        <div className="runs-profile__head">
          {(preferences.custom_avatar_url || user.avatar_url) && (
            <img
              className="runs-profile__avatar"
              src={preferences.custom_avatar_url || user.avatar_url}
              alt=""
            />
          )}

          <div>
            <h2 className="runs-profile__name">{preferences.display_name || user.login}</h2>
            <p className="runs-profile__login">@{user.login}</p>
          </div>
        </div>

        <a
          className="runs-profile__github"
          href={`https://github.com/${user.login}`}
          target="_blank"
          rel="noreferrer"
        >
          <GithubIcon size={16} />
          github.com/{user.login}
        </a>

        {user.created_at && (
          <p className="runs-profile__since">
            В Git Зрении с {dateFormat.format(new Date(user.created_at))}
          </p>
        )}

        <div className="runs-profile__stat">
          <span className="runs-profile__stat-value">{recentCount}</span>
          <span className="runs-profile__stat-label">недавних репозиториев</span>
        </div>
      </section>

      <button type="button" className="runs-logout" onClick={onLogout}>
        Выйти
      </button>
    </aside>
  );
}

export default function Runs() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const user = useSelector((state) => state.auth.user);
  const preferences = useSelector((state) => state.settings.values);
  const {
    items,
    status,
    error: historyError,
  } = useSelector((state) => state.runs ?? { items: [], status: 'idle', error: null });
  const runs = items ?? [];

  const [query, setQuery] = useState('');
  const [error, setError] = useState(null);
  useEffect(() => {
    dispatch(loadRuns());
  }, [dispatch]);

  const open = (repo) => {
    navigate(`${repoPath(repo)}/${preferences.default_screen}`);
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    const repo = parseRepoInput(query);

    if (!repo) {
      setError('Введите ссылку на репозиторий GitHub или owner/name');
      return;
    }

    reachGoal(GOALS.REPO_SUBMIT, { source: 'runs' });
    open(repo);
  };

  const logout = () => {
    dispatch(requestLogout());
    navigate('/', { replace: true });
  };

  return (
    <div className="runs-page">
      <AppHeader />

      <main className="runs-main">
        <ProfileCard
          user={user}
          preferences={preferences}
          recentCount={runs.length}
          onLogout={logout}
        />

        <div className="runs-content">
          <h1 className="runs-title">Мои разборы</h1>

          <p className="runs-subtitle">
            Вставьте ссылку — увидите коммиты, авторов и активность по дням.
          </p>

          <form className="runs-search" onSubmit={handleSubmit} noValidate>
            <img className="runs-search__icon" src={searchIcon} alt="" width="22" height="22" />

            <label className="visually-hidden" htmlFor="runs-repo">
              Репозиторий GitHub
            </label>

            <input
              id="runs-repo"
              className="runs-search__input"
              placeholder="Вставьте ссылку на репозиторий или owner/name…"
              autoComplete="off"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setError(null);
              }}
              aria-invalid={error ? 'true' : 'false'}
              aria-describedby={error ? 'runs-repo-error' : undefined}
            />

            <Button type="submit" variant="contained" size="large">
              Разобрать
            </Button>
          </form>

          {error && (
            <p id="runs-repo-error" className="runs-search__error" role="alert">
              {error}
            </p>
          )}

          {status === 'loading' && <p role="status">Загружаем историю разборов…</p>}

          {status === 'failed' && (
            <p role="alert">{historyError?.message ?? 'Не удалось загрузить историю разборов.'}</p>
          )}
          {status === 'succeeded' && historyError && (
            <p role="alert">Не удалось удалить разбор. Попробуйте ещё раз.</p>
          )}

          {status === 'succeeded' ? (
            runs.length > 0 ? (
              <section className="runs-card runs-history" aria-labelledby="runs-history-title">
                <div className="runs-history__head">
                  <h2 id="runs-history-title" className="runs-history__title">
                    Недавно открытые <span>{runs.length}</span>
                  </h2>

                  <p className="runs-history__hint">История хранится на сервере</p>
                </div>

                <ul className="runs-history__list">
                  {runs.map((run) => (
                    <li key={run.id} className="runs-history__item">
                      <div className="runs-history__repo">
                        <span className="runs-history__name">
                          {run.owner_login}/{run.name}
                        </span>

                        <span className="runs-history__date">
                          {dateTimeFormat.format(new Date(run.completed_at ?? run.created_at))}
                        </span>
                      </div>

                      <Button
                        variant="outlined"
                        color="inherit"
                        onClick={() => open({ owner: run.owner_login, name: run.name })}
                      >
                        Открыть
                      </Button>
                      <button
                        type="button"
                        className="runs-history__remove"
                        aria-label={`Убрать ${run.owner_login}/${run.name} из списка`}
                        onClick={() => dispatch(deleteRun(run.id))}
                      >
                        ✕
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <section className="runs-card runs-empty" aria-labelledby="runs-empty-title">
                <h2 id="runs-empty-title" className="runs-empty__title">
                  Разберём ваш первый репозиторий
                </h2>

                <p className="runs-empty__text">Вставьте ссылку выше или попробуйте на примере.</p>

                <div className="runs-empty__examples">
                  {EXAMPLES.map((repo) => (
                    <button
                      key={repo.name}
                      type="button"
                      className="runs-example"
                      onClick={() => open(repo)}
                    >
                      <span className="runs-example__name">
                        {repo.owner}/{repo.name}
                      </span>

                      <span className="runs-example__note">{repo.note}</span>
                    </button>
                  ))}
                </div>
              </section>
            )
          ) : null}
        </div>
      </main>
    </div>
  );
}
