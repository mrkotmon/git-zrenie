import { MAIN_COLOR } from '../../lib/branchColors.js';

export const REPOSITORY = Object.freeze({
  owner: 'acme',
  name: 'payments-service',
  branches: 9,
  commits: 49,
  members: 5,
});

export const BRANCHES = [
  { name: 'main', color: MAIN_COLOR, kind: 'main', status: 'Основная', tone: 'neutral' },
  { name: 'develop', color: '#3f8fe8', kind: 'develop', status: 'Интеграция', tone: 'info' },
  {
    name: 'feature/export',
    color: '#ef7db4',
    kind: 'review',
    status: 'PR ждёт ревью',
    tone: 'warning',
  },
  {
    name: 'release/2.x',
    color: '#c9a227',
    kind: 'release',
    status: 'Стабилизация',
    tone: 'warning',
  },
  {
    name: 'release/1.x',
    color: '#e89a3c',
    kind: 'support',
    status: 'Поддержка 1.x',
    tone: 'warning',
  },
  { name: 'feature/search', color: '#a06af5', kind: 'merged', status: 'Слита', tone: 'success' },
  { name: 'hotfix/1.4.1', color: '#ff5f57', kind: 'merged', status: 'Слита', tone: 'success' },
  { name: 'feature/auth', color: '#41c987', kind: 'merged', status: 'Слита', tone: 'success' },
  {
    name: 'feature/graph-v2',
    color: '#7f8794',
    kind: 'stale',
    status: 'Заброшена · 17 дн.',
    tone: 'danger',
  },
];

export const THEMES = [
  { id: 'graphite', label: 'Граф' },
  { id: 'paper', label: 'Бумага' },
  { id: 'blueprint', label: 'Чертёж' },
];

export const NODE_STYLES = [
  { id: 'commits', label: 'Коммиты' },
  { id: 'spheres', label: 'Сферы' },
  { id: 'rings', label: 'Кольца' },
  { id: 'flat', label: 'Плоские' },
];

export const VIEWS = [
  { id: 'iso', label: 'Изометрия', yaw: 324, pitch: 36 },
  { id: 'top', label: 'Сверху', yaw: 0, pitch: 86 },
  { id: 'side', label: 'Сбоку', yaw: 0, pitch: 6 },
];

export const SPRINTS = [
  { id: 'sprint-1', label: 'Спринт 1', range: '16.06–29.06', commits: 5 },
  { id: 'sprint-2', label: 'Спринт 2', range: '30.06–13.07', commits: 5 },
  { id: 'sprint-3', label: 'Спринт 3', range: '14.07–27.07', commits: 5 },
  { id: 'sprint-4', label: 'Спринт 4', range: '28.07–10.08', commits: 6 },
  { id: 'sprint-5', label: 'Спринт 5', range: '11.08–24.08', commits: 8 },
  { id: 'sprint-6', label: 'Спринт 6', range: '25.08–07.09', commits: 6 },
  { id: 'sprint-7', label: 'Спринт 7', range: '08.09–21.09', commits: 6 },
  { id: 'sprint-8', label: 'Спринт 8', range: '22.09–05.10', commits: 0, current: true },
];

export const SELECTED_COMMIT = {
  branch: 'feature/search',
  branchColor: '#a06af5',
  title: 'Пагинация результатов',
  sha: '062ef5a',
  date: '08.08.2026',
  sprint: 'спринт 4',
  author: 'Анна Смирнова',
  authorInitials: 'АС',
  added: 56,
  removed: 26,
  files: ['src/search/index.ts', 'src/search/query.ts'],
  task: 'PAY-225',
  pullRequest: '—',
  reviewer: 'Анна Смирнова',
  contribution: '55% строк',
  note: 'Слита в develop в спринте 5. Ветку можно удалить.',
  githubUrl: 'https://github.com/acme/payments-service/commit/062ef5a',
};

const SPRINT_DATES = [
  ['2026-06-16', '2026-06-29'],
  ['2026-06-30', '2026-07-13'],
  ['2026-07-14', '2026-07-27'],
  ['2026-07-28', '2026-08-10'],
  ['2026-08-11', '2026-08-24'],
  ['2026-08-25', '2026-09-07'],
  ['2026-09-08', '2026-09-21'],
  ['2026-09-22', '2026-10-05'],
];

const SPRINT_BRANCHES = [
  ['main', 'feature/auth', 'main', 'feature/auth', 'main'],
  ['main', 'develop', 'feature/auth', 'main', 'develop'],
  ['main', 'hotfix/1.4.1', 'main', 'feature/search', 'main'],
  ['main', 'develop', 'feature/search', 'main', 'hotfix/1.4.1', 'main'],
  [
    'main',
    'develop',
    'feature/search',
    'feature/graph-v2',
    'main',
    'release/1.x',
    'develop',
    'main',
  ],
  ['main', 'release/1.x', 'develop', 'feature/search', 'main', 'feature/export'],
  ['main', 'release/2.x', 'feature/export', 'main', 'release/2.x', 'main'],
];

const AUTHORS = [
  'Анна Смирнова',
  'Иван Петров',
  'Мария Орлова',
  'Олег Кузнецов',
  'Дина Хабибуллина',
];

const UNMERGED_BRANCHES = new Set([
  'feature/graph-v2',
  'feature/export',
  'develop',
  'release/1.x',
  'release/2.x',
]);

function findLatestBefore(list, date) {
  let found = null;
  for (const commit of list) {
    if (Date.parse(commit.date) <= Date.parse(date)) found = commit;
    else break;
  }
  return found;
}

function linkParents(commits) {
  const byBranch = new Map();
  for (const commit of commits) {
    commit.parents = [];
    if (!byBranch.has(commit.branch)) byBranch.set(commit.branch, []);
    byBranch.get(commit.branch).push(commit);
  }
  for (const list of byBranch.values()) {
    list.sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  }

  const mainCommits = byBranch.get('main') ?? [];
  mainCommits.forEach((commit, index) => {
    if (index > 0) commit.parents.push(mainCommits[index - 1].sha);
  });

  for (const [branch, list] of byBranch) {
    if (branch === 'main') continue;
    list.forEach((commit, index) => {
      if (index > 0) {
        commit.parents.push(list[index - 1].sha);
        return;
      }
      const forkFrom = findLatestBefore(mainCommits, commit.date);
      if (forkFrom) commit.parents.push(forkFrom.sha);
    });
  }

  for (const [branch, list] of byBranch) {
    if (branch === 'main' || UNMERGED_BRANCHES.has(branch)) continue;
    const head = list[list.length - 1];
    const mergeInto = mainCommits.find((commit) => Date.parse(commit.date) > Date.parse(head.date));
    if (mergeInto) mergeInto.parents.push(head.sha);
  }
}

function buildDemoCommits() {
  const commits = [];
  let index = 0;

  SPRINTS.forEach((sprint, sprintIndex) => {
    const [from, to] = SPRINT_DATES[sprintIndex];
    const start = Date.parse(`${from}T09:00:00Z`);
    const end = Date.parse(`${to}T18:00:00Z`);
    const branchList = SPRINT_BRANCHES[sprintIndex] ?? [];

    for (let i = 0; i < sprint.commits; i += 1) {
      const date = new Date(start + ((end - start) * (i + 0.5)) / sprint.commits).toISOString();
      const changed = 30 + ((index * 137) % 550);
      const removed = Math.round(changed * 0.28);
      const branch = branchList[i] ?? 'main';
      commits.push({
        sha: (0x4a00000 + index * 7919).toString(16).padStart(7, '0'),
        branch,
        date,
        added: changed - removed,
        removed,
        sprint: sprint.id,
        message: `Обновление ветки ${branch}`,
        author: AUTHORS[index % AUTHORS.length],
        files: [`src/${branch.replace('/', '-')}.js`],
      });
      index += 1;
    }
  });

  const selected = commits.find(
    (commit) => commit.sprint === 'sprint-4' && commit.branch === 'feature/search',
  );
  if (selected) {
    Object.assign(selected, {
      sha: SELECTED_COMMIT.sha,
      branch: SELECTED_COMMIT.branch,
      date: '2026-08-08T12:00:00Z',
      added: SELECTED_COMMIT.added,
      removed: SELECTED_COMMIT.removed,
    });
  }

  linkParents(commits);
  return Object.freeze(commits.map((commit) => Object.freeze(commit)));
}

export const COMMITS = buildDemoCommits();
