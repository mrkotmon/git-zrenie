/** Короткие описания веток, PR и задач для тестов расчётов. Все даты — в UTC. */
export const NOW = Date.parse('2026-06-24T12:00:00Z');

export const SPRINT = {
  name: 'Спринт 24',
  startAt: '2026-06-15T00:00:00Z',
  endAt: '2026-06-29T00:00:00Z',
};

export const commit = (
  sha,
  date,
  { login = 'ada', message = sha, parents = ['p'], ...rest } = {},
) => ({
  sha,
  message,
  author: { login, name: login, avatarUrl: null },
  authoredAt: `${date}T10:00:00Z`,
  committedAt: `${date}T10:00:00Z`,
  additions: 10,
  deletions: 2,
  changedFiles: 1,
  parents,
  ...rest,
});

export const branch = (name, date, commits = [], rest = {}) => ({
  name,
  isDefault: false,
  headSha: commits[0] ?? `head-${name}`,
  lastCommitAt: date ? `${date}T10:00:00Z` : null,
  lastAuthor: 'ada',
  aheadBy: commits.length,
  behindBy: 1,
  commits,
  truncated: false,
  ...rest,
});

export const pull = (number, headRef, rest = {}) => ({
  number,
  title: `PR ${number}`,
  body: '',
  url: `https://github.com/acme/app/pull/${number}`,
  state: 'open',
  isDraft: false,
  isFork: false,
  headRef,
  headSha: `head-${headRef}`,
  baseRef: 'develop',
  author: 'ada',
  createdAt: '2026-06-23T10:00:00Z',
  updatedAt: '2026-06-23T10:00:00Z',
  mergedAt: null,
  closedAt: null,
  mergeSha: null,
  additions: 5,
  deletions: 1,
  reviewDecision: null,
  requestedReviewers: [],
  reviews: [],
  closesIssues: [],
  ...rest,
});

export const merged = (number, headRef, date, rest = {}) =>
  pull(number, headRef, {
    state: 'merged',
    mergedAt: `${date}T10:00:00Z`,
    closedAt: `${date}T10:00:00Z`,
    ...rest,
  });

export const review = (author, state, date) => ({
  author,
  state,
  submittedAt: `${date}T10:00:00Z`,
});

export const issue = (number, rest = {}) => ({
  number,
  title: `Задача ${number}`,
  url: `https://github.com/acme/app/issues/${number}`,
  state: 'open',
  stateReason: null,
  createdAt: '2026-06-16T10:00:00Z',
  updatedAt: '2026-06-16T10:00:00Z',
  closedAt: null,
  assignees: ['ada'],
  labels: [],
  project: null,
  ...rest,
});

/** Задача на доске: статус и дата, с которой он действует. */
export const onBoard = (status, date, iteration = null) => ({
  title: 'Доска',
  url: null,
  status,
  statusChangedAt: `${date}T10:00:00Z`,
  iteration,
});

export function snapshot(parts = {}) {
  const { main = [], ...rest } = parts;
  return {
    version: 1,
    source: 'server',
    repository: { owner: 'acme', name: 'app', defaultBranch: 'main', createdAt: null },
    commits: [],
    pullRequests: [],
    issues: [],
    projectAccess: 'ok',
    releases: [],
    tree: [],
    truncated: { branches: false, commits: false, pullRequests: false, issues: false, tree: false },
    ...rest,
    branches: [
      branch('main', '2026-06-20', main, { isDefault: true, aheadBy: 0, behindBy: 0 }),
      ...(parts.branches ?? []),
    ],
  };
}

export const noModules = { items: [], coverage: { commits: 0, total: 0 } };
