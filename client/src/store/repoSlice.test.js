import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from './store.js';
import {
  branchSelected,
  commitSelected,
  loadCommitDetails,
  loadCommits,
  loadGraphExtras,
  loadRepoMeta,
  selectSelectedCommit,
} from './repoSlice.js';
import {
  getCommitDetails,
  getRateLimit,
  getRepoBranches,
  getRepoCommits,
  getRepoMeta,
} from '../api/github.js';

vi.mock('../api/github.js', () => ({
  getRepoCommits: vi.fn(),
  getRepoMeta: vi.fn(),
  getRepoBranches: vi.fn(),
  getCommitDetails: vi.fn(),
  getRateLimit: vi.fn(),
}));

const commits = [{ sha: 'a1' }, { sha: 'b2' }];

describe('repoSlice', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(getRepoCommits).mockReset();
    vi.mocked(getRepoMeta).mockReset();
    vi.mocked(getRepoBranches).mockReset();
    vi.mocked(getCommitDetails).mockReset();
    vi.mocked(getRateLimit).mockReset();
    vi.mocked(getRateLimit).mockResolvedValue(50);
  });

  it('загружает коммиты и запоминает репозиторий', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    const store = createStore();

    const promise = store.dispatch(loadCommits({ owner: 'acme', name: 'app' }));
    expect(store.getState().repo.status).toBe('loading');
    await promise;

    expect(getRepoCommits).toHaveBeenCalledWith('acme', 'app', expect.any(Object));
    expect(store.getState().repo).toMatchObject({
      key: 'acme/app',
      status: 'succeeded',
      commits,
      error: null,
    });
  });

  it('сохраняет код ошибки GitHub', async () => {
    vi.mocked(getRepoCommits).mockRejectedValue(
      Object.assign(new Error('Репозиторий не найден.'), { code: 'not_found' }),
    );
    const store = createStore();
    await store.dispatch(loadCommits({ owner: 'acme', name: 'missing' }));

    expect(store.getState().repo.status).toBe('failed');
    expect(store.getState().repo.error).toEqual({
      code: 'not_found',
      message: 'Репозиторий не найден.',
    });
  });

  it('не показывает ошибку, если запрос отменён', async () => {
    vi.mocked(getRepoCommits).mockImplementation(
      (_owner, _name, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
    );
    const store = createStore();
    const promise = store.dispatch(loadCommits({ owner: 'acme', name: 'app' }));
    promise.abort();
    await promise;

    expect(store.getState().repo.status).toBe('loading');
    expect(store.getState().repo.error).toBeNull();
  });

  it('выбирает коммит по sha', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    const store = createStore();
    await store.dispatch(loadCommits({ owner: 'acme', name: 'app' }));
    store.dispatch(commitSelected('b2'));

    expect(selectSelectedCommit(store.getState())).toEqual({ sha: 'b2' });
    store.dispatch(commitSelected('нет такого'));
    expect(selectSelectedCommit(store.getState())).toBeNull();
  });

  it('запоминает выбранную ветку и сбрасывает её при загрузке другого репозитория', async () => {
    vi.mocked(getRepoCommits).mockResolvedValue(commits);
    const store = createStore();

    store.dispatch(branchSelected('main'));
    expect(store.getState().repo.selectedBranch).toBe('main');

    await store.dispatch(loadCommits({ owner: 'acme', name: 'app' }));
    expect(store.getState().repo.selectedBranch).toBeNull();
  });

  it('загружает ветки и основную ветку репозитория', async () => {
    vi.mocked(getRepoMeta).mockResolvedValue({ defaultBranch: 'main' });
    vi.mocked(getRepoBranches).mockResolvedValue([{ name: 'main', sha: 'a1' }]);
    const store = createStore();

    await store.dispatch(loadRepoMeta({ owner: 'acme', name: 'app' }));

    expect(store.getState().repo).toMatchObject({
      metaStatus: 'succeeded',
      defaultBranch: 'main',
      branches: [{ name: 'main', sha: 'a1' }],
    });
  });

  it('сохраняет ошибку загрузки веток', async () => {
    vi.mocked(getRepoMeta).mockRejectedValue(
      Object.assign(new Error('Нет сети'), { code: 'network' }),
    );
    vi.mocked(getRepoBranches).mockResolvedValue([]);
    const store = createStore();

    await store.dispatch(loadRepoMeta({ owner: 'acme', name: 'app' }));

    expect(store.getState().repo.metaStatus).toBe('failed');
    expect(store.getState().repo.metaError).toEqual({ code: 'network', message: 'Нет сети' });
  });

  it('загружает детали выбранного коммита', async () => {
    vi.mocked(getCommitDetails).mockResolvedValue({
      message: 'Добавить граф',
      author: 'ada',
      date: '2026-11-10T10:00:00Z',
      htmlUrl: 'https://github.com/acme/app/commit/a1b2c3d',
      additions: 3,
      deletions: 1,
      files: ['a.js'],
    });
    const store = createStore();

    await store.dispatch(loadCommitDetails({ owner: 'acme', name: 'app', sha: 'a1b2c3d' }));

    expect(store.getState().repo.details).toEqual({
      sha: 'a1b2c3d',
      status: 'succeeded',
      message: 'Добавить граф',
      author: 'ada',
      date: '2026-11-10T10:00:00Z',
      htmlUrl: 'https://github.com/acme/app/commit/a1b2c3d',
      additions: 3,
      deletions: 1,
      files: ['a.js'],
      error: null,
    });
  });

  it('догружает детали коммитов для графа и берёт повторные из кэша', async () => {
    vi.mocked(getCommitDetails).mockResolvedValue({
      message: 'Коммит',
      author: 'ada',
      date: '2026-11-10T10:00:00Z',
      htmlUrl: null,
      parents: ['p1'],
      additions: 7,
      deletions: 2,
      files: ['a.js'],
    });
    const store = createStore();
    await store.dispatch(loadCommits({ owner: 'acme', name: 'app' }));
    await store.dispatch(loadGraphExtras({ owner: 'acme', name: 'app', shas: ['abc1234'] }));

    expect(store.getState().repo.graphDetails.abc1234).toMatchObject({
      additions: 7,
      deletions: 2,
      parents: ['p1'],
    });
    expect(getCommitDetails).toHaveBeenCalledTimes(1);

    await store.dispatch(loadGraphExtras({ owner: 'acme', name: 'app', shas: ['abc1234'] }));
    expect(getCommitDetails).toHaveBeenCalledTimes(1);
  });
});
