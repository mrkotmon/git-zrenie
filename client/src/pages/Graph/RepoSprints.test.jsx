import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import RepoGraph from './RepoGraph.jsx';
import {
  getCommitDetails,
  getRepoBranches,
  getRepoCommits,
  getRepoMeta,
} from '../../api/github.js';
import { setGithubViaServer } from '../../api/githubTransport.js';
import { periodOf } from '../../lib/sprintDates.js';
import { resetLoadedSnapshots } from '../../store/analysisSlice.js';
import { renderWithStore, signedInState } from '../../test/renderWithStore.jsx';
import { branch, commit, issue, merged, onBoard, snapshot } from '../../test/snapshotFactory.js';

vi.mock('../../api/github.js', () => ({
  getRepoCommits: vi.fn(),
  getRepoMeta: vi.fn(),
  getRepoBranches: vi.fn(),
  getCommitDetails: vi.fn(),
  getRateLimit: vi.fn(),
  getRepoJson: vi.fn(),
}));
vi.mock('../../monitoring/analytics.js', () => ({ GOALS: {}, reachGoal: vi.fn() }));

const JUNE = { id: 1, name: 'Спринт 1', ...periodOf('2026-06-01', '2026-06-14'), branch: null };
const OLD = { id: 2, name: 'Спринт 0', ...periodOf('2026-01-10', '2026-01-20'), branch: null };

const base = snapshot({
  main: ['m2', 'm1'],
  commits: [
    commit('m2', '2026-06-20', { parents: ['m1'] }),
    commit('m1', '2026-06-10', { parents: ['m0'] }),
    commit('a1', '2026-06-12', { parents: ['m1'] }),
  ],
  branches: [branch('feature/search', '2026-06-12', ['a1'])],
});

let sprints;
let data;
let fetchMock;

/** Сервер: снимок репозитория и спринты. */
function answer(url, { method = 'GET', body } = {}) {
  if (url.includes('/snapshot')) return data(url);
  if (url.includes('/commit-files')) {
    return { files: { m1: [{ path: 'README.md', additions: 1, deletions: 0 }] } };
  }
  if (method === 'DELETE') {
    sprints = sprints.filter(({ id }) => !url.endsWith(`/${id}`));
    return undefined;
  }
  if (method === 'POST' && url.endsWith('/sprints')) {
    const added = JSON.parse(body).sprints.map((item, i) => ({ ...item, id: 50 + i }));
    sprints = [...sprints, ...added];
  }
  if (method === 'PUT') {
    sprints = sprints.map((item) =>
      url.endsWith(`/${item.id}`) ? { ...JSON.parse(body), id: item.id } : item,
    );
  }
  return { sprints };
}

function open(search = '') {
  return renderWithStore(<RepoGraph />, {
    path: '/repo/:owner/:name/graph',
    url: `/repo/acme/app/graph${search}`,
    preloadedState: signedInState,
  });
}

const bar = () => screen.findByRole('region', { name: 'Фильтр по спринтам' });
const card = async (name) => within(await bar()).findByRole('button', { name });

describe('спринты на графе репозитория', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-06-24T12:00:00Z'), toFake: ['Date'] });
    localStorage.clear();
    resetLoadedSnapshots();
    setGithubViaServer(true);
    sprints = [JUNE];
    data = () => base;
    fetchMock = vi.fn(async (url, options) => {
      const result = answer(url, options);
      return result ? Response.json(result) : new Response(null, { status: 204 });
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(getRepoCommits).mockResolvedValue([
      {
        sha: 'm2',
        html_url: 'https://github.com/acme/app/commit/abc1234',
        commit: { message: 'm2', author: { name: 'ada', date: '2026-06-20' } },
      },
    ]);
    vi.mocked(getRepoMeta).mockResolvedValue({ defaultBranch: 'main' });
    vi.mocked(getRepoBranches).mockResolvedValue([
      { name: 'main', sha: 'm2' },
      { name: 'feature/search', sha: 'a1' },
    ]);
    vi.mocked(getCommitDetails).mockResolvedValue({ additions: 1, deletions: 1, files: [] });
  });
  afterEach(() => {
    setGithubViaServer(false);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('считает коммиты спринта и запоминает выбор', async () => {
    const store = open();
    const sprint = await card(/Спринт 1.*01\.06–14\.06.*2 комм\./);
    fireEvent.click(sprint);
    expect(sprint).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Узлы: .* · спринт 1 ·/)).toBeInTheDocument();
    expect(store.getState().sprints.selectedId).toBe(1);

    fireEvent.click(await card('Все'));
    expect(store.getState().sprints.selectedId).toBeNull();
  });

  it('дочитывает историю для спринта старше загруженной', async () => {
    sprints = [OLD, JUNE];
    const old = commit('m0', '2026-01-15', { parents: [] });
    data = (url) =>
      url.includes('since=')
        ? {
            ...base,
            since: OLD.startAt,
            commits: [...base.commits, old],
            branches: [{ ...base.branches[0], commits: ['m2', 'm1', 'm0'] }, base.branches[1]],
          }
        : { ...base, truncated: { ...base.truncated, commits: true } };
    open();
    fireEvent.click(await card(/Спринт 0.*история не загружена/));
    expect(await card(/Спринт 0.*1 комм\./)).toHaveAttribute('aria-pressed', 'true');
    const urls = fetchMock.mock.calls.map(([url]) => url).filter((url) => url.includes('since='));
    expect(urls).toHaveLength(1);
  });

  it('на удалённый файл не ставит ссылку, которая открыла бы 404', async () => {
    vi.mocked(getCommitDetails).mockResolvedValue({
      additions: 1,
      deletions: 9,
      files: ['new.js', 'old.js'],
      deletedFiles: ['old.js'],
      htmlUrl: 'https://github.com/acme/app/commit/abc1234',
    });
    open();
    expect(await screen.findByRole('link', { name: 'new.js' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'old.js' })).not.toBeInTheDocument();
    expect(screen.getByText('· удалён')).toBeInTheDocument();
  });

  it('пишет, что в выбранном спринте нет коммитов', async () => {
    sprints = [OLD];
    open();
    fireEvent.click(await card(/Спринт 0/));
    expect(screen.getByText('Спринт 0: коммитов нет')).toBeInTheDocument();
  });

  it('создаёт, изменяет и удаляет спринт', async () => {
    sprints = [];
    open();
    fireEvent.click(await card(/Добавить спринт/));
    const dialog = await screen.findByRole('dialog', { name: /Спринты acme\/app/ });
    const field = (name) => within(dialog).getByLabelText(name);
    const click = (name) => fireEvent.click(within(dialog).getByRole('button', { name }));
    const type = (name, value) => fireEvent.change(field(name), { target: { value } });

    type('Первый день', '2026-06-15');
    type('Последний день', '2026-06-01');
    click('Добавить спринт');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('раньше первого');
    type('Последний день', '2026-06-28');
    type('Куда сливаются задачи', 'feature/search');
    click('Добавить спринт');

    expect(await within(dialog).findByText('15.06–28.06 · в feature/search')).toBeInTheDocument();
    // Форма уже предлагает следующий спринт.
    expect(field('Название')).toHaveValue('Спринт 2');
    expect(field('Первый день')).toHaveValue('2026-06-29');

    click('Изменить Спринт 1');
    type('Название', 'Релиз');
    click('Сохранить');
    await within(dialog).findByText('Релиз');
    expect(sprints).toEqual([
      { id: 50, name: 'Релиз', ...periodOf('2026-06-15', '2026-06-28'), branch: 'feature/search' },
    ]);

    click('Изменить Релиз');
    click('Отмена');
    click('Удалить Релиз');
    await waitFor(() => expect(within(dialog).queryByText('Релиз')).not.toBeInTheDocument());
    click('Закрыть');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('предлагает итерации с доски GitHub Projects и открывает спринт из списка', async () => {
    sprints = [];
    const iteration = { title: 'Итерация 7', startDate: '2026-06-15', durationDays: 14 };
    data = () => ({
      ...base,
      issues: [issue(1, { project: onBoard('Todo', '2026-06-16', iteration) })],
    });
    const store = open();
    fireEvent.click(await card(/Добавить спринт/));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Добавить с доски' }));
    fireEvent.click(await within(dialog).findByRole('button', { name: /Итерация 7.*28\.06/ }));
    expect(store.getState().sprints.selectedId).toBe(50);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('показывает на графе маршрут новичка', async () => {
    data = () => ({
      ...base,
      tree: [
        { path: 'README.md', size: 1 },
        { path: 'src/index.js', size: 1 },
      ],
    });
    open('?route=1');
    const route = within(await screen.findByRole('region', { name: 'Маршрут чтения' }));
    const first = await route.findByRole('button', { name: '1 README.md' });
    await waitFor(() => expect(first).toBeEnabled());
    fireEvent.click(first);
    expect(route.getByText(/С чего всё начинается/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'm1' })).toBeInTheDocument();
    // Файл не меняли в прочитанных коммитах: вести некуда.
    expect(route.getByRole('button', { name: '2 index.js' })).toBeDisabled();

    fireEvent.click(route.getByRole('button', { name: 'Закрыть маршрут' }));
    expect(screen.queryByRole('region', { name: 'Маршрут чтения' })).not.toBeInTheDocument();
  });

  it('показывает задачу, PR, эксперта и вклад выбранного коммита', async () => {
    data = () => ({
      ...base,
      issues: [issue(12, { title: 'Поиск' })],
      pullRequests: [
        merged(7, 'feature/search', '2026-06-13', {
          headSha: 'a1',
          baseRef: 'main',
          closesIssues: [12],
        }),
      ],
    });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'feature/search, Слита' }));
    expect(await screen.findByRole('link', { name: '#12 Поиск' })).toHaveAttribute(
      'href',
      'https://github.com/acme/app/issues/12',
    );
    expect(screen.getByRole('link', { name: '#7' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Меню пользователя @ada' })).toBeInTheDocument();
    expect(screen.getByText('100% строк')).toBeInTheDocument();
    expect(screen.getByText(/Слита в main в спринте «Спринт 1»/)).toBeInTheDocument();
    expect(screen.queryByText('Кого спросить')).not.toBeInTheDocument();

    // Файлы сервер прочитал только для m1.
    fireEvent.click(screen.getByRole('button', { name: 'main, Основная' }));
    await waitFor(() => expect(screen.queryByText('100% строк')).not.toBeInTheDocument());
  });

  it('ищет коммиты на графе и переходит между найденными', async () => {
    data = () => ({
      ...base,
      commits: [
        { ...base.commits[0], message: 'Поиск: кнопка' },
        { ...base.commits[1], message: 'Начало' },
        { ...base.commits[2], message: 'Поиск по графу' },
      ],
    });
    const store = open();
    const chosen = () => store.getState().repo.selectedSha;
    const field = await screen.findByRole('searchbox', { name: 'Поиск по коммитам' });
    await card(/Спринт 1.*2 комм/);
    const status = () => within(screen.getByRole('search')).getByRole('status');

    fireEvent.change(field, { target: { value: 'начало' } });
    expect(status()).toHaveTextContent('найдено 1');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(chosen()).toBe('m1');
    expect(status()).toHaveTextContent('1 из 1');

    fireEvent.change(field, { target: { value: 'поиск' } });
    fireEvent.click(screen.getByRole('button', { name: 'Следующий найденный коммит' }));
    expect(chosen()).toBe('m2');
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(chosen()).toBe('a1');
    fireEvent.keyDown(field, { key: 'Enter', shiftKey: true });
    expect(chosen()).toBe('m2');

    // Скрытая ветка и коммиты вне спринта в поиск не попадают.
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть ветку feature/search' }));
    expect(status()).toHaveTextContent('1 из 1');
    fireEvent.click(await card(/Спринт 1/));
    expect(status()).toHaveTextContent('не найдено');
    expect(screen.getByRole('button', { name: 'Следующий найденный коммит' })).toBeDisabled();

    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field).toHaveValue('');
    expect(chosen()).toBe('m2');
  });
});
