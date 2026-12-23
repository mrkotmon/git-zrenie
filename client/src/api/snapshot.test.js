import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCommitFiles, getSnapshot } from './snapshot.js';
import { setGithubViaServer } from './githubTransport.js';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const sha = (letter) => letter.repeat(40);
const API = 'https://api.github.com/repos/acme/app';

const restCommit = (id, date) => ({
  sha: id,
  parents: [],
  author: { login: 'ada', avatar_url: 'a.png' },
  commit: { message: 'Правка', author: { name: 'Ada', date }, committer: { date } },
});
const details = {
  ...restCommit(sha('c'), '2026-06-20T00:00:00Z'),
  stats: { additions: 9, deletions: 3 },
};
const restPull = {
  number: 5,
  title: 'Поиск',
  body: null,
  html_url: 'u',
  state: 'closed',
  merged_at: '2026-06-19T00:00:00Z',
  closed_at: '2026-06-19T00:00:00Z',
  created_at: '2026-06-18T00:00:00Z',
  updated_at: '2026-06-19T00:00:00Z',
  merge_commit_sha: sha('a'),
  user: { login: 'bob' },
  head: { ref: 'search', sha: sha('b'), repo: { full_name: 'acme/app' } },
  base: { ref: 'main', repo: { full_name: 'acme/app' } },
};

let routes;
let requests;
beforeEach(() => {
  requests = [];
  routes = {
    [API]: { default_branch: 'main', created_at: '2025-01-01T00:00:00Z' },
    [`${API}/commits?per_page=100`]: [restCommit(sha('a'), '2026-06-19T00:00:00Z')],
    [`${API}/branches?per_page=100`]: [
      { name: 'main', commit: { sha: sha('a') } },
      { name: 'search', commit: { sha: sha('b') } },
      { name: 'wip', commit: { sha: sha('c') } },
    ],
    [`${API}/pulls?state=all&sort=updated&direction=desc&per_page=100`]: [restPull],
    [`${API}/issues?state=all&sort=updated&per_page=100`]: [
      { number: 5, pull_request: {} },
      { number: 6, title: 'Задача', state: 'open', assignees: [{ login: 'ada' }], labels: [] },
    ],
    [`${API}/git/trees/main?recursive=1`]: {
      tree: [
        { path: 'src', type: 'tree' },
        { path: 'src/a.js', type: 'blob', size: 3 },
      ],
    },
    [`${API}/commits/${sha('c')}`]: {
      ...details,
      files: [{ filename: 'a.js' }, { filename: 'b.js' }],
    },
    'https://api.github.com/rate_limit': { resources: { core: { remaining: 60 } } },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, options) => {
      requests.push([options?.method ?? 'GET', url, options?.body]);
      const answer = routes[url];
      return answer instanceof Response
        ? answer
        : json(answer ?? { message: 'нет' }, answer ? 200 : 404);
    }),
  );
});
afterEach(() => {
  setGithubViaServer(false);
  vi.unstubAllGlobals();
});

describe('getSnapshot без входа', () => {
  it('собирает снимок из открытого API в формате сервера', async () => {
    const snapshot = await getSnapshot('acme', 'app');
    expect(snapshot).toMatchObject({
      source: 'public',
      repository: { defaultBranch: 'main', createdAt: '2025-01-01T00:00:00Z' },
      projectAccess: 'unavailable',
      releases: [],
      tree: [{ path: 'src/a.js', size: 3 }],
    });
    expect(snapshot.issues.map((item) => item.number)).toEqual([6]);
    expect(snapshot.pullRequests[0]).toMatchObject({
      state: 'merged',
      headRef: 'search',
      isFork: false,
    });
    expect(
      snapshot.branches.map(({ name, lastCommitAt, commits }) => [name, lastCommitAt, commits]),
    ).toEqual([
      ['main', '2026-06-19T00:00:00Z', [sha('a')]],
      // Слита через PR: тратить на неё запрос незачем.
      ['search', null, []],
      ['wip', '2026-06-20T00:00:00Z', [sha('c')]],
    ]);
  });

  it('без списка PR сообщает об ошибке, а не строит неверные выводы', async () => {
    routes[`${API}/pulls?state=all&sort=updated&direction=desc&per_page=100`] = undefined;
    await expect(getSnapshot('acme', 'app')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('не тратит последние запросы на детали', async () => {
    routes['https://api.github.com/rate_limit'].resources.core.remaining = 20;
    const snapshot = await getSnapshot('acme', 'app');
    expect(snapshot.branches[2]).toMatchObject({ name: 'wip', lastCommitAt: null });
  });
});

describe('через сервер', () => {
  beforeEach(() => setGithubViaServer(true));
  const url = '/api/github/repos/acme/app/snapshot';

  it('делает один запрос и передаёт начало спринта', async () => {
    routes[`${url}?since=2026-01-01T00%3A00%3A00Z`] = { source: 'server' };
    expect(await getSnapshot('acme', 'app', { since: '2026-01-01T00:00:00Z' })).toEqual({
      source: 'server',
    });
    expect(requests).toHaveLength(1);
  });

  it.each([401, 409])('при ответе %i читает публичные данные', async (status) => {
    routes[url] = json({ error: 'unauthorized' }, status);
    expect((await getSnapshot('acme', 'app')).source).toBe('public');
  });

  it('передаёт понятную ошибку сервера', async () => {
    routes[url] = json({ error: 'rate_limit', message: 'Лимит исчерпан.' }, 429);
    await expect(getSnapshot('acme', 'app')).rejects.toMatchObject({
      code: 'rate_limit',
      status: 429,
      message: 'Лимит исчерпан.',
    });
  });

  it('просит файлы пачками по сто коммитов', async () => {
    routes['/api/github/repos/acme/app/commit-files'] = json({ files: { x: [] } });
    fetch.mockImplementation(async (_url, { body }) => {
      requests.push(JSON.parse(body).shas.length);
      return json({ files: { [`n${requests.length}`]: [] } });
    });
    const shas = Array.from({ length: 350 }, (_, i) => String(i));
    const files = await getCommitFiles('acme', 'app', shas, { viaServer: true });
    expect(requests).toEqual([100, 100, 100]);
    expect(Object.keys(files)).toHaveLength(3);
  });
});

it('без входа делит строки коммита между его файлами', async () => {
  const files = await getCommitFiles('acme', 'app', [sha('c'), sha('d')], { viaServer: false });
  // Второй коммит не нашёлся — остальные всё равно полезны.
  expect(files).toEqual({
    [sha('c')]: [
      { path: 'a.js', additions: 5, deletions: 2 },
      { path: 'b.js', additions: 5, deletions: 2 },
    ],
  });
});
