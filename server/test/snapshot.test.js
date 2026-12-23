import { describe, expect, it, vi } from 'vitest';
import { createCache } from '../src/cache.js';
import { GithubApiError } from '../src/githubApi.js';
import { buildSnapshot, readCommitFiles } from '../src/snapshot.js';
import { commit, fakeGithubApi, page, unavailable } from './fakeGithub.js';

const repo = { owner: 'team', name: 'app' };
const historyAnswer = (connection) => ({
  data: { repository: { ref: { target: { history: connection } } } },
  errors: [],
});

describe('buildSnapshot', () => {
  it('собирает ветки, коммиты, PR с ревью, задачи с доской, релизы и дерево', async () => {
    const snapshot = await buildSnapshot(fakeGithubApi(), 'tok', repo);

    expect(snapshot.repository).toMatchObject({
      owner: 'team',
      name: 'app',
      defaultBranch: 'main',
    });
    expect(snapshot.branches).toEqual([
      expect.objectContaining({ name: 'main', isDefault: true, commits: ['m2', 'm1'] }),
      expect.objectContaining({
        name: 'feature/a',
        isDefault: false,
        headSha: 'a2',
        lastAuthor: 'Bob',
        aheadBy: 2,
        behindBy: 1,
        commits: ['a2', 'a1'],
        truncated: false,
      }),
    ]);
    expect(snapshot.commits.map((item) => item.sha).sort()).toEqual(['a1', 'a2', 'm1', 'm2']);
    expect(snapshot.pullRequests[0]).toMatchObject({
      number: 5,
      state: 'open',
      headRef: 'feature/a',
      requestedReviewers: ['ada'],
      reviews: [{ author: 'ada', state: 'commented', submittedAt: '2026-12-13T00:00:00Z' }],
      closesIssues: [9],
    });
    expect(snapshot.projectAccess).toBe('ok');
    expect(snapshot.issues[0].project).toEqual({
      title: 'Board',
      url: 'p',
      status: 'In progress',
      statusChangedAt: '2026-12-05T00:00:00Z',
      iteration: { title: 'Sprint 1', startDate: '2026-12-01', durationDays: 14 },
    });
    expect(snapshot.releases.map((release) => release.tag)).toEqual(['v1']);
    expect(snapshot.tree).toEqual([{ path: 'src/index.js', size: 10 }]);
  });

  it('без права read:project оставляет задачи, но без доски', async () => {
    const api = fakeGithubApi({
      graphql: { Projects: () => ({ data: null, errors: [{ type: 'INSUFFICIENT_SCOPES' }] }) },
    });
    const snapshot = await buildSnapshot(api, 'tok', repo);
    expect(snapshot.projectAccess).toBe('missing_scope');
    expect(snapshot.issues[0]).toMatchObject({ number: 9, project: null });
  });

  it('читает историю от начала спринта и листает страницы', async () => {
    const calls = [];
    const api = fakeGithubApi({
      graphql: {
        History: (variables) => {
          calls.push(variables);
          return historyAnswer(
            variables.after
              ? page([commit('m1', '2026-12-01T00:00:00Z')])
              : page([commit('m2', '2026-12-10T00:00:00Z')], 'next'),
          );
        },
      },
    });
    const snapshot = await buildSnapshot(api, 'tok', {
      ...repo,
      since: '2026-12-01T00:00:00.000Z',
    });
    expect(calls.map((call) => [call.after, call.since])).toEqual([
      [null, '2026-12-01T00:00:00.000Z'],
      ['next', '2026-12-01T00:00:00.000Z'],
    ]);
    expect(snapshot.branches[0].commits).toEqual(['m2', 'm1']);
    expect(snapshot.since).toBe('2026-12-01T00:00:00.000Z');
  });

  it('отмечает, что история прочитана не вся', async () => {
    const many = Array.from({ length: 100 }, (_, i) => commit(`c${i}`, '2026-12-01T00:00:00Z'));
    const api = fakeGithubApi({
      graphql: { History: () => historyAnswer(page(many, 'next')) },
    });
    const snapshot = await buildSnapshot(api, 'tok', repo);
    expect(snapshot.truncated.commits).toBe(true);
    expect(snapshot.branches[0].truncated).toBe(true);
  });

  it('уменьшает страницу, если GitHub не успевает ответить', async () => {
    const sizes = [];
    const api = fakeGithubApi({
      graphql: {
        History: ({ first }) => {
          sizes.push(first);
          if (first > 25) throw unavailable();
          return historyAnswer(page([commit('m2', '2026-12-10T00:00:00Z')]));
        },
      },
    });
    await buildSnapshot(api, 'tok', repo);
    expect(sizes).toEqual([100, 50, 25]);
  });

  it('без сравнения веток и дерева файлов отдаёт остальное', async () => {
    const api = fakeGithubApi({
      graphql: {
        Compare: () => {
          throw unavailable();
        },
        BranchHistory: () => {
          throw unavailable();
        },
        Projects: () => {
          throw unavailable();
        },
      },
      rest: () => {
        throw unavailable();
      },
    });
    const snapshot = await buildSnapshot(api, 'tok', repo);
    expect(snapshot.branches[1]).toMatchObject({
      name: 'feature/a',
      aheadBy: null,
      // От ветки остаётся хотя бы последний коммит, иначе на графе её не было бы.
      commits: ['a2'],
      truncated: true,
      lastCommitAt: '2026-12-12T00:00:00Z',
    });
    expect(snapshot.tree).toEqual([]);
    expect(snapshot.projectAccess).toBe('unavailable');
  });

  describe('когда GitHub не сравнил ветки', () => {
    const answers = {
      'не ответил': () => {
        throw unavailable();
      },
      'вернул null с ошибкой': () => ({
        data: { repository: { ref: { b0: null } } },
        errors: [{ type: 'RESOURCE_LIMITS_EXCEEDED', message: 'Resource limits exceeded' }],
      }),
      'посчитал коммиты, но не отдал их': () => ({
        data: { repository: { ref: { b0: { aheadBy: 2, behindBy: 1, commits: { nodes: [] } } } } },
        errors: [],
      }),
    };

    it.each(Object.entries(answers))('%s — читает историю самой ветки', async (_name, Compare) => {
      const onWarning = vi.fn();
      const asked = vi.fn();
      const api = fakeGithubApi({
        graphql: {
          Compare,
          BranchHistory: (variables) => {
            asked(variables);
            const recent = ['a2', 'a1', 'm1'].map((oid, i) =>
              commit(oid, `2026-12-${12 - i}T00:00:00Z`),
            );
            return {
              data: { repository: { b0: { target: { history: { nodes: recent } } } } },
              errors: [],
            };
          },
        },
      });
      const snapshot = await buildSnapshot(api, 'tok', { ...repo, onWarning });
      expect(snapshot.branches[1]).toMatchObject({
        commits: ['a2', 'a1'],
        aheadBy: 2,
        behindBy: null,
        truncated: false,
      });
      expect(snapshot.commits.map(({ sha }) => sha)).toEqual(['m2', 'm1', 'a2', 'a1']);
      expect(asked).toHaveBeenCalledWith(expect.objectContaining({ h0: 'refs/heads/feature/a' }));
      expect(onWarning).toHaveBeenCalledWith(
        expect.objectContaining({ step: 'compare', missing: 1 }),
      );
    });
  });

  it('не отдаёт приватный и несуществующий репозиторий', async () => {
    const missing = fakeGithubApi({
      graphql: {
        Repository: () => ({ data: { repository: null }, errors: [{ type: 'NOT_FOUND' }] }),
      },
    });
    await expect(buildSnapshot(missing, 'tok', repo)).rejects.toMatchObject({ status: 404 });

    const broken = fakeGithubApi({
      graphql: { Repository: () => ({ data: null, errors: [{ type: 'INTERNAL' }] }) },
    });
    await expect(buildSnapshot(broken, 'tok', repo)).rejects.toMatchObject({ status: 503 });

    const secret = fakeGithubApi({
      graphql: { Repository: () => ({ data: { repository: { isPrivate: true } }, errors: [] }) },
    });
    await expect(buildSnapshot(secret, 'tok', repo)).rejects.toMatchObject({ status: 404 });
  });

  it('пустой репозиторий не считает ошибкой', async () => {
    const api = fakeGithubApi({
      graphql: {
        Repository: () => ({
          data: {
            repository: {
              name: 'app',
              owner: { login: 'team' },
              defaultBranchRef: null,
              refs: null,
            },
          },
          errors: [],
        }),
      },
    });
    const snapshot = await buildSnapshot(api, 'tok', repo);
    expect(snapshot.branches).toEqual([]);
    expect(snapshot.commits).toEqual([]);
  });
});

describe('readCommitFiles', () => {
  const cache = () => createCache({ max: 10, ttlMs: 1000 });

  it('читает каждый коммит один раз', async () => {
    const api = fakeGithubApi();
    const shared = cache();
    const options = { ...repo, shas: ['a', 'a', 'b'], cache: shared };
    const files = await readCommitFiles(api, 'tok', options);
    expect(files.a).toEqual([
      { path: 'src/index.js', additions: 3, deletions: 1, status: 'modified' },
    ]);
    await readCommitFiles(api, 'tok', options);
    expect(api.rest).toHaveBeenCalledTimes(2);
  });

  it('пропускает ненайденный коммит, но сообщает об исчерпанном лимите', async () => {
    const missing = fakeGithubApi({
      rest: (path) => {
        if (path.endsWith('/x')) throw new GithubApiError('not_found', '', 404);
      },
    });
    const files = await readCommitFiles(missing, 'tok', {
      ...repo,
      shas: ['x', 'y'],
      cache: cache(),
    });
    expect(Object.keys(files)).toEqual(['y']);

    const limited = fakeGithubApi({
      rest: () => {
        throw new GithubApiError('rate_limit', '', 429);
      },
    });
    await expect(
      readCommitFiles(limited, 'tok', { ...repo, shas: ['x'], cache: cache() }),
    ).rejects.toMatchObject({ code: 'rate_limit' });
  });
});
