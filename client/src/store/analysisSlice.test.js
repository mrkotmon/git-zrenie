import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from './store.js';
import {
  loadBranchStatuses,
  loadOnboarding,
  loadSprintReport,
  resetLoadedSnapshots,
} from './analysisSlice.js';
import { getCommitFiles, getSnapshot } from '../api/snapshot.js';
import { setGithubViaServer } from '../api/githubTransport.js';
import { resetAnalysis } from '../analysis/client.js';
import { branch, commit, snapshot } from '../test/snapshotFactory.js';

vi.mock('../api/snapshot.js', async (original) => ({
  ...(await original()),
  getSnapshot: vi.fn(),
  getCommitFiles: vi.fn(),
}));

const repo = { owner: 'Acme', name: 'app' };
const sprint = { name: '1', startAt: '2026-06-15T00:00:00Z', endAt: '2026-06-29T00:00:00Z' };
const data = (parts = {}) =>
  snapshot({ main: ['1'], commits: [commit('1', '2026-06-20')], ...parts });

let store;
beforeEach(() => {
  resetLoadedSnapshots();
  resetAnalysis();
  setGithubViaServer(false);
  store = createStore();
  vi.mocked(getSnapshot).mockReset().mockResolvedValue(data());
  vi.mocked(getCommitFiles)
    .mockReset()
    .mockResolvedValue({ 1: [{ path: 'api/a.js', additions: 1, deletions: 0 }] });
});

describe('analysisSlice', () => {
  it('сначала показывает отчёт без файлов, затем уточняет его', async () => {
    let deliver;
    vi.mocked(getCommitFiles).mockReturnValue(new Promise((resolve) => (deliver = resolve)));
    const request = store.dispatch(loadSprintReport({ ...repo, sprint }));
    await vi.waitFor(() => expect(store.getState().analysis.sprint.status).toBe('partial'));
    expect(store.getState().analysis.sprint.data.retro.commits).toBe(1);
    expect(store.getState().analysis.sprint.data.coverage.files.commits).toBe(0);
    deliver({ 1: [] });
    await request;
    expect(store.getState().analysis.sprint).toMatchObject({
      status: 'succeeded',
      source: 'server',
    });
  });

  it('при смене спринта и экрана не читает GitHub повторно', async () => {
    await store.dispatch(loadSprintReport({ ...repo, sprint }));
    await store.dispatch(
      loadSprintReport({ ...repo, sprint: { ...sprint, startAt: '2026-06-21T00:00:00Z' } }),
    );
    expect(store.getState().analysis.sprint.data.retro.commits).toBe(0);
    await store.dispatch(loadOnboarding(repo));
    expect(store.getState().analysis.onboarding.data.cards.people.total).toBe(1);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(getCommitFiles).toHaveBeenCalledTimes(1);
  });

  it('для старого спринта дочитывает историю с его начала', async () => {
    const short = data();
    short.truncated.commits = true;
    const long = { ...structuredClone(short), since: sprint.startAt };
    vi.mocked(getSnapshot).mockResolvedValueOnce(short).mockResolvedValue(long);
    await store.dispatch(loadSprintReport({ ...repo, sprint }));
    await store.dispatch(loadSprintReport({ ...repo, sprint }));
    expect(getSnapshot).toHaveBeenCalledTimes(2);
    expect(getSnapshot).toHaveBeenLastCalledWith('Acme', 'app', { since: sprint.startAt });
  });

  it('не подменяет выбранный спринт ответом на предыдущий', async () => {
    const first = store.dispatch(loadSprintReport({ ...repo, sprint }));
    const second = store.dispatch(loadSprintReport({ ...repo, sprint: { ...sprint, name: '2' } }));
    await Promise.all([first, second]);
    expect(store.getState().analysis.sprint.data.sprint.name).toBe('2');
  });

  it('сохраняет отчёт, если не загрузились только файлы', async () => {
    vi.mocked(getCommitFiles).mockRejectedValueOnce(
      Object.assign(new Error('Лимит'), { code: 'rate_limit' }),
    );
    await store.dispatch(loadSprintReport({ ...repo, sprint }));
    const { status, data: result, filesError } = store.getState().analysis.sprint;
    expect([status, result.retro.commits]).toEqual(['succeeded', 1]);
    expect(filesError).toEqual({ code: 'rate_limit', message: 'Лимит' });
  });

  it('после ошибки позволяет повторить загрузку', async () => {
    vi.mocked(getSnapshot).mockRejectedValueOnce(new Error('Нет сети'));
    await store.dispatch(loadOnboarding(repo));
    expect(store.getState().analysis.onboarding).toMatchObject({
      status: 'failed',
      error: { message: 'Нет сети' },
    });
    await store.dispatch(loadOnboarding(repo));
    expect(store.getState().analysis.onboarding.status).toBe('succeeded');
  });

  it('после входа берёт статусы веток из снимка сервера', async () => {
    setGithubViaServer(true);
    vi.mocked(getSnapshot).mockResolvedValue(
      data({ branches: [branch('old', '2026-01-01', ['o'])] }),
    );
    await store.dispatch(loadBranchStatuses(repo));
    expect(store.getState().analysis.branches.items.old).toMatchObject({
      kind: 'stale',
      tone: 'danger',
    });
  });
});
