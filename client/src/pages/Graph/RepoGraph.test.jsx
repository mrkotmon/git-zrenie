import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import RepoGraph from './RepoGraph.jsx';
import { createStore } from '../../store/store.js';
import { setUser } from '../../store/authSlice.js';
import { saveRun } from '../../api/runs.js';
import { theme } from '../../theme/theme.js';
import {
  getCommitDetails,
  getRateLimit,
  getRepoBranches,
  getRepoJson,
  getRepoCommits,
  getRepoMeta,
} from '../../api/github.js';
import { loadRecentRepos } from '../../lib/recentRepos.js';
import { reachGoal } from '../../monitoring/analytics.js';

vi.mock('../../api/github.js', () => ({
  getRepoCommits: vi.fn(),
  getRepoMeta: vi.fn(),
  getRepoBranches: vi.fn(),
  getCommitDetails: vi.fn(),
  getRateLimit: vi.fn(),
  getRepoJson: vi.fn(),
}));
vi.mock('../../api/runs.js', () => ({ saveRun: vi.fn(), fetchRuns: vi.fn(), deleteRun: vi.fn() }));
vi.mock('../../monitoring/analytics.js', () => ({
  GOALS: {
    REPO_OPENED: 'repo_opened',
    REPO_ERROR: 'repo_error',
  },
  reachGoal: vi.fn(),
}));

const commits = [
  {
    sha: 'a1b2c3d4e5f6',
    parents: [{ sha: 'f6' }],
    author: { login: 'ada' },
    commit: {
      message: 'Добавить граф\n\nПодробное описание',
      author: { name: 'Ada', date: '2026-11-03T10:00:00Z' },
    },
    html_url: 'https://github.com/acme/app/commit/a1b2c3d4e5f6',
  },
  {
    sha: 'f6e5d4c3b2a1',
    parents: [],
    author: null,
    commit: { message: 'Начало', author: { name: 'Bob', date: '2026-11-01T10:00:00Z' } },
  },
];

function renderGraph(store = createStore()) {
  render(
    <Provider store={store}>
      <ThemeProvider theme={theme}>
        <MemoryRouter initialEntries={['/repo/acme/app/graph']}>
          <Routes>
            <Route path="/repo/:owner/:name/graph" element={<RepoGraph />} />
          </Routes>
        </MemoryRouter>
      </ThemeProvider>
    </Provider>,
  );
  return store;
}

describe('RepoGraph', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(saveRun).mockReset();
    vi.mocked(saveRun).mockResolvedValue({});
    vi.mocked(getRepoCommits).mockReset();
    vi.mocked(getRepoMeta).mockReset();
    vi.mocked(getRepoBranches).mockReset();
    vi.mocked(getCommitDetails).mockReset();
    vi.mocked(reachGoal).mockClear();
    vi.mocked(getRateLimit).mockReset();
    vi.mocked(getRateLimit).mockResolvedValue(60);
    vi.mocked(getRepoJson).mockReset();
    vi.mocked(getRepoJson).mockRejectedValue(new Error('Нет сети'));

    vi.mocked(getRepoMeta).mockResolvedValue({ defaultBranch: 'main' });
    vi.mocked(getRepoBranches).mockResolvedValue([
      { name: 'feature/search', sha: 'a1' },
      { name: 'main', sha: 'a1' },
    ]);
    vi.mocked(getCommitDetails).mockResolvedValue({
      additions: 10,
      deletions: 3,
      files: ['README.md'],
    });
  });

  it('сохраняет разбор графа в истории авторизованного пользователя', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    const store = createStore();
    store.dispatch(setUser({ login: 'ada' }));
    renderGraph(store);
    await waitFor(() => expect(saveRun).toHaveBeenCalledWith({ owner: 'acme', name: 'app' }));
    expect(saveRun).toHaveBeenCalledTimes(1);
  });

  it('не сохраняет разбор без авторизации', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    renderGraph();
    await screen.findByRole('heading', { name: 'Ветки' });
    expect(saveRun).not.toHaveBeenCalled();
  });

  it('показывает граф репозитория с ветками и выбранным коммитом', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    renderGraph();

    expect(screen.getByRole('status')).toHaveTextContent('Загружаем коммиты');

    expect(await screen.findByRole('heading', { name: 'Ветки' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'main, Основная' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'feature/search, Ветка' })).toBeInTheDocument();
    expect(screen.getByText(/2 ветки · 2 коммита · 2 участника/)).toBeInTheDocument();

    expect(screen.getByRole('heading', { name: 'Добавить граф' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Выбранный коммит' })).toBeInTheDocument();

    expect(await screen.findByText('README.md')).toBeInTheDocument();
    expect(screen.getByText('+10')).toBeInTheDocument();
    expect(screen.getByText('−3')).toBeInTheDocument();
  });

  it('заменяет «Ветка» на настоящий статус из расчётов', async () => {
    const shaOf = (letter) => letter.repeat(12);
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    vi.mocked(getRepoBranches).mockResolvedValue([
      { name: 'main', sha: 'a1b2c3d4e5f6' },
      { name: 'feature/done', sha: shaOf('b') },
      { name: 'feature/old', sha: shaOf('c') },
    ]);
    vi.mocked(getCommitDetails).mockResolvedValue({
      additions: 1,
      deletions: 0,
      files: [],
      date: '2020-01-01T00:00:00Z',
      parents: [],
    });
    vi.mocked(getRepoJson).mockResolvedValue([
      {
        number: 1,
        state: 'closed',
        created_at: '2020-01-01T00:00:00Z',
        merged_at: '2020-01-02T00:00:00Z',
        head: { ref: 'feature/done', sha: shaOf('b') },
        base: { ref: 'main' },
      },
    ]);
    renderGraph();
    expect(await screen.findByRole('button', { name: 'feature/done, Слита' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^feature\/old, Заброшена/ })).toBeInTheDocument();
    expect(getRepoJson).toHaveBeenCalledTimes(1);
  });

  it('при выборе ветки показывает её последний коммит', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    vi.mocked(getRepoBranches).mockResolvedValue([
      { name: 'main', sha: 'a1b2c3d4e5f6' },
      { name: 'feature/search', sha: 'b2c3d4e5f6a1' },
    ]);
    vi.mocked(getCommitDetails).mockImplementation((_owner, _name, sha) => {
      if (sha === 'b2c3d4e5f6a1') {
        return Promise.resolve({
          message: 'Поиск по ветке\n\nДетали',
          author: 'ada',
          date: '2026-11-05T10:00:00Z',
          htmlUrl: 'https://github.com/acme/app/commit/b2c3d4e5f6a1',
          additions: 4,
          deletions: 1,
          files: ['search.js'],
        });
      }
      return Promise.resolve({ additions: 10, deletions: 3, files: ['README.md'] });
    });

    renderGraph();
    expect(await screen.findByRole('heading', { name: 'Добавить граф' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'feature/search, Ветка' }));

    expect(await screen.findByRole('heading', { name: 'Поиск по ветке' })).toBeInTheDocument();
    expect(screen.getByText('search.js')).toBeInTheDocument();
    expect(screen.getByText(/b2c3d4e/)).toBeInTheDocument();
    expect(screen.getByText('ada')).toBeInTheDocument();
  });

  it('загружает статистику для всех коммитов, а не только для последних 30', async () => {
    const manyCommits = Array.from({ length: 35 }, (_, index) => ({
      sha: `c${String(index).padStart(6, '0')}`,
      parents: [],
      author: { login: 'ada' },
      commit: {
        message: `Коммит ${index}`,
        author: {
          name: 'Ada',
          date: new Date(Date.UTC(2026, 10, 1, 10, index)).toISOString(),
        },
      },
    }));
    vi.mocked(getRepoCommits).mockResolvedValue(manyCommits);
    renderGraph();

    await screen.findByRole('heading', { name: 'Ветки' });
    await waitFor(() =>
      expect(getCommitDetails).toHaveBeenCalledWith(
        'acme',
        'app',
        manyCommits[34].sha,
        expect.any(Object),
      ),
    );
  });

  it('загружает головы веток раньше коммитов, чтобы не потерять ветки при лимите', async () => {
    const manyCommits = Array.from({ length: 40 }, (_, index) => ({
      sha: `c${String(index).padStart(6, '0')}`,
      parents: [],
      author: { login: 'ada' },
      commit: {
        message: `Коммит ${index}`,
        author: {
          name: 'Ada',
          date: new Date(Date.UTC(2026, 10, 1, 10, index)).toISOString(),
        },
      },
    }));
    vi.mocked(getRepoCommits).mockResolvedValue(manyCommits);
    vi.mocked(getRepoBranches).mockResolvedValue([
      { name: 'main', sha: manyCommits[0].sha },
      { name: 'feature/search', sha: 'branchhead123' },
    ]);
    vi.mocked(getRateLimit).mockResolvedValue(25);
    renderGraph();

    await screen.findByRole('heading', { name: 'Ветки' });
    await waitFor(() =>
      expect(getCommitDetails).toHaveBeenCalledWith(
        'acme',
        'app',
        'branchhead123',
        expect.any(Object),
      ),
    );
  });

  it('запоминает открытый репозиторий для «Моих разборов»', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    renderGraph();

    await screen.findByRole('heading', { name: 'Ветки' });
    expect(loadRecentRepos()).toMatchObject([{ owner: 'acme', name: 'app' }]);
  });

  it('отправляет в Метрику открытие графа репозитория', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    renderGraph();

    await screen.findByRole('heading', { name: 'Ветки' });
    expect(reachGoal).toHaveBeenCalledWith('repo_opened', { commits: 2 });
  });

  it('отправляет в Метрику код ошибки загрузки', async () => {
    vi.mocked(getRepoCommits).mockRejectedValue(
      Object.assign(new Error('x'), { code: 'rate_limit' }),
    );
    renderGraph();

    await screen.findByRole('alert');
    expect(reachGoal).toHaveBeenCalledWith('repo_error', { code: 'rate_limit' });
  });

  it('показывает ошибку и повторяет загрузку по кнопке', async () => {
    vi.mocked(getRepoCommits)
      .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'not_found' }))
      .mockResolvedValueOnce(commits);

    renderGraph();

    expect(await screen.findByRole('alert')).toHaveTextContent('Репозиторий не найден');

    fireEvent.click(screen.getByRole('button', { name: 'Попробовать снова' }));
    expect(await screen.findByRole('heading', { name: 'Ветки' })).toBeInTheDocument();
  });
});
