import { branchRole, classifyBranches } from './branches.js';
import { DAY, createAuthorResolver, headline, isBot, isMerge, plural, time } from './common.js';
import { isGenerated } from './modules.js';

const FIX = /\b(fix|bug|hotfix)|исправ|почин|баг/i;
const TEST = /(^|\/)(tests?|e2e|__tests__|spec)\/|\.(test|spec)\.[a-z]+$/i;
const CODE =
  /\.(jsx?|tsx?|mjs|cjs|vue|svelte|py|go|rs|java|kt|rb|php|cs|cpp|cc|c|h|swift|dart|scala)$/i;
const MIGRATIONS = /(^|\/)(migrations?|database|db|schema)\//i;
const ROUTE_SIZE = 6;

// Столько релизов и хотфиксов уже рассказывают историю проекта сами.
const ENOUGH_VERSIONS = 3;
const MONTHS = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

const depth = (path) => path.split('/').length;
const byDepth = (a, b) => depth(a) - depth(b) || a.localeCompare(b);

/** Сколько раз меняли каждый файл и сколько из этих правок — исправления. */
function fileActivity(snapshot, files) {
  const activity = new Map();
  for (const commit of snapshot.commits) {
    if (isMerge(commit)) continue;
    const fix = FIX.test(headline(commit.message));
    for (const { path } of files[commit.sha] ?? []) {
      const entry = activity.get(path) ?? { path, changes: 0, fixes: 0 };
      entry.changes += 1;
      if (fix) entry.fixes += 1;
      activity.set(path, entry);
    }
  }
  return activity;
}

/** Маршрут чтения: от описания проекта к точкам входа и самым изменяемым файлам. */
export function readingRoute(snapshot, files) {
  const paths = snapshot.tree.map((file) => file.path).filter((path) => !isGenerated(path));
  const exists = new Set(paths);
  const route = [];
  const add = (path, reason) => {
    if (path && route.length < ROUTE_SIZE && !route.some((step) => step.path === path)) {
      route.push({ path, reason });
    }
  };
  const find = (pattern, limit = 1) =>
    paths
      .filter((p) => pattern.test(p))
      .sort(byDepth)
      .slice(0, limit);

  const [readme] = find(/^readme(\.\w+)?$/i);
  add(readme, 'С чего всё начинается: зачем проект и как его запустить.');

  for (const entry of find(
    /(^|\/)(main|index|app|server|cli|__main__|program)\.(jsx?|tsx?|mjs|py|go|rs|java|kt|rb|php|cs|dart)$/i,
    40,
  )
    .filter((path) => !TEST.test(path) && depth(path) <= 4)
    .slice(0, 2)) {
    add(entry, 'Точка входа: отсюда видно, из чего собран проект.');
  }

  const hot = [...fileActivity(snapshot, files).values()]
    .filter(
      ({ path, changes }) =>
        changes >= 3 && exists.has(path) && CODE.test(path) && !TEST.test(path),
    )
    .sort((a, b) => b.changes - a.changes || a.path.localeCompare(b.path));
  for (const { path, changes, fixes } of hot.slice(0, 3)) {
    add(
      path,
      fixes > 0
        ? `Горячая точка: ${plural(changes, 'правка', 'правки', 'правок')}, из них исправлений — ${fixes}.`
        : `Часто меняется: ${plural(changes, 'правка', 'правки', 'правок')}.`,
    );
  }

  const schema = paths.filter(
    (path) => MIGRATIONS.test(path) && /\.(sql|prisma|py|rb|js|ts)$/i.test(path),
  );
  if (schema.length > 0) {
    const folder = `${schema.sort(byDepth)[0].split('/').slice(0, -1).join('/')}/`;
    add(folder, 'Схема данных: какие сущности хранит проект.');
  }
  const [contributing] = find(/(^|\/)contributing(\.\w+)?$/i);
  add(contributing, 'Правила команды: ветки, ревью, проверки.');
  return route;
}

/** Коммит, с которого стоит смотреть файл или папку на графе: последний, где их меняли. */
function lastCommitOf(snapshot, files, path) {
  const inside = path.endsWith('/')
    ? (file) => file.path.startsWith(path)
    : (file) => file.path === path;
  let latest = null;
  for (const commit of snapshot.commits) {
    if (!files[commit.sha]?.some(inside)) continue;
    if (!latest || time(commit.committedAt) > time(latest.committedAt)) latest = commit;
  }
  return latest?.sha ?? null;
}

function branchHint(branch, { hasDevelop }) {
  if (branch.role === 'main') {
    return hasDevelop
      ? 'Только релизы. Напрямую не коммитить.'
      : 'Основная ветка. Сюда пойдёт ваш первый PR.';
  }
  if (branch.role === 'develop') return 'Сюда пойдёт ваш первый PR.';
  if (branch.kind === 'release') return 'Готовится к выпуску, только исправления.';
  if (branch.kind === 'support') return 'Старая версия на поддержке, только исправления.';
  if (branch.kind === 'merged') return 'Уже слита, ветку можно удалить.';
  if (branch.kind === 'stale') return 'Не ориентируйтесь на неё: заброшена.';
  if (branch.kind === 'unknown') return 'Дата последнего коммита неизвестна.';
  const who = branch.lastAuthor ? `В работе у ${branch.lastAuthor}` : 'В работе';
  return branch.pull ? `${who}, PR #${branch.pull}.` : `${who}.`;
}

/**
 * По одному PR на месяц: самый крупный, а если размеры неизвестны (без входа) — последний.
 * Нужны проектам без релизов: иначе вся их история — дата создания.
 */
function monthlyPulls(snapshot, shown) {
  const months = new Map();
  for (const pull of snapshot.pullRequests) {
    if (pull.state !== 'merged' || !pull.mergedAt || shown.has(pull.url)) continue;
    const date = new Date(pull.mergedAt);
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    if (!months.has(key)) months.set(key, { month: MONTHS[date.getMonth()], pulls: [] });
    months.get(key).pulls.push(pull);
  }
  const size = (pull) => (pull.additions ?? 0) + (pull.deletions ?? 0);
  return [...months.values()].map(({ month, pulls }) => {
    const [main] = pulls.toSorted(
      (a, b) => size(b) - size(a) || time(b.mergedAt) - time(a.mergedAt),
    );
    const label = size(main) > 0 ? 'Крупнейший' : 'Последний';
    const count = plural(pulls.length, 'PR', 'PR', 'PR');
    return {
      at: main.mergedAt,
      kind: 'pull',
      title:
        pulls.length === 1
          ? `PR #${main.number}: ${main.title}`
          : `${label} из ${count} ${month} — #${main.number}: ${main.title}`,
      url: main.url,
    };
  });
}

/** «Как проект рос»: создание, релизы, слитые хотфиксы, а если их мало — главные PR по месяцам. */
function timeline(snapshot) {
  const events = [];
  if (snapshot.repository.createdAt) {
    events.push({ at: snapshot.repository.createdAt, kind: 'start', title: 'Создан репозиторий' });
  }
  for (const release of snapshot.releases) {
    events.push({
      at: release.publishedAt,
      kind: 'release',
      title: `Релиз ${release.name || release.tag}`,
      url: release.url,
    });
  }
  for (const pull of snapshot.pullRequests) {
    if (pull.state !== 'merged' || pull.isFork) continue;
    if (branchRole({ name: pull.headRef, isDefault: false }) !== 'hotfix') continue;
    events.push({
      at: pull.mergedAt,
      kind: 'hotfix',
      title: `Hotfix: ${pull.title}`,
      url: pull.url,
    });
  }
  const versions = events.filter((event) => event.kind !== 'start');
  if (versions.length < ENOUGH_VERSIONS) {
    events.push(...monthlyPulls(snapshot, new Set(versions.map((event) => event.url))));
  }
  const sorted = events.filter((event) => event.at).sort((a, b) => time(a.at) - time(b.at));
  // Начало проекта важно показать даже у долгой истории.
  return sorted.length <= 12 ? sorted : [sorted[0], ...sorted.slice(-11)];
}

/** Данные экрана «Новичку». */
export function analyzeOnboarding(snapshot, files, modules, { now = Date.now() } = {}) {
  const branches = classifyBranches(snapshot, { now });
  const count = (...kinds) => branches.filter((branch) => kinds.includes(branch.kind)).length;
  const hasDevelop = branches.some((branch) => branch.role === 'develop');
  const authorOf = createAuthorResolver(snapshot.commits);
  const people = new Map();
  for (const commit of snapshot.commits) {
    const author = authorOf(commit);
    if (!isBot(author))
      people.set(author, Math.max(people.get(author) ?? 0, time(commit.committedAt)));
  }

  const roles = new Set(branches.map((branch) => branch.role));
  const order = {
    main: 0,
    develop: 1,
    release: 2,
    support: 3,
    review: 4,
    active: 5,
    unknown: 6,
    stale: 7,
    merged: 8,
  };
  return {
    cards: {
      branches: {
        total: branches.length,
        active: count('main', 'develop', 'release', 'support', 'active', 'review'),
        merged: count('merged'),
        stale: count('stale'),
        unknown: count('unknown'),
      },
      versions: branches
        .filter((branch) => branch.role === 'release')
        .map((branch) => ({ name: branch.name, status: branch.status })),
      modules: {
        total: modules.items.length,
        core: modules.items.slice(0, 3).map((entry) => entry.path),
      },
      people: {
        total: people.size,
        activeLast30: [...people.values()].filter((last) => last >= now - 30 * DAY).length,
      },
    },
    flow: ['feature', 'develop', 'release', 'main'].filter((role) => roles.has(role)),
    branches: branches
      .map((branch) => ({ ...branch, hint: branchHint(branch, { hasDevelop }) }))
      .sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name)),
    route: readingRoute(snapshot, files).map((step) => ({
      ...step,
      sha: lastCommitOf(snapshot, files, step.path),
    })),
    modules,
    timeline: timeline(snapshot),
  };
}
