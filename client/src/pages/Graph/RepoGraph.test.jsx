import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import RepoGraph from './RepoGraph.jsx';
import { createStore } from '../../store/store.js';
import { theme } from '../../theme/theme.js';
import {
  getCommitDetails,
  getRateLimit,
  getRepoBranches,
  getRepoCommits,
  getRepoMeta,
} from '../../api/github.js';

vi.mock('../../api/github.js', () => ({
  getRepoCommits: vi.fn(),
  getRepoMeta: vi.fn(),
  getRepoBranches: vi.fn(),
  getCommitDetails: vi.fn(),
  getRateLimit: vi.fn(),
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
    vi.mocked(getRepoCommits).mockReset();
    vi.mocked(getRepoMeta).mockReset();
    vi.mocked(getRepoBranches).mockReset();
    vi.mocked(getCommitDetails).mockReset();
    vi.mocked(getRateLimit).mockReset();
    vi.mocked(getRateLimit).mockResolvedValue(50);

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
