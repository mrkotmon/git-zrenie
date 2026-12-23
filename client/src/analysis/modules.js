import { DAY, LIMITS, createAuthorResolver, isBot, isMerge, time } from './common.js';

// Папки-обёртки: сами по себе не говорят, о какой части проекта речь.
const CONTAINERS = new Set([
  'app',
  'apps',
  'backend',
  'client',
  'cmd',
  'frontend',
  'internal',
  'lib',
  'main',
  'modules',
  'packages',
  'pkg',
  'server',
  'services',
  'source',
  'src',
  'web',
]);

const GENERATED =
  /(^|\/)(node_modules|dist|build|vendor|coverage|\.next)\/|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|go\.sum|cargo\.lock|composer\.lock|gemfile\.lock)$|\.(min\.js|min\.css|map|snap|svg|png|jpe?g|gif|ico|webp|woff2?|ttf|pdf|lock)$/i;

/** Файлы, правки в которых ничего не говорят о знании кода: сборка, картинки, lock-файлы. */
export const isGenerated = (path) => GENERATED.test(path);

/**
 * Модуль — первая содержательная папка: client/src/pages/Graph/Graph.jsx → client/src/pages/.
 * Файлы из корня относим к «/».
 */
export function modulePath(path) {
  const folders = path.split('/').slice(0, -1);
  if (folders.length === 0) return '/';
  let depth = 1;
  while (depth < folders.length && CONTAINERS.has(folders[depth - 1].toLowerCase())) depth += 1;
  return `${folders.slice(0, depth).join('/')}/`;
}

/**
 * Кто писал каждую папку за последний год: доля изменённых строк.
 * files: { sha: [{ path, additions, deletions }] } — только для части коммитов, поэтому
 * рядом возвращаем охват, чтобы экран честно сказал, на чём основан вывод.
 */
export function analyzeModules(snapshot, files, { now = Date.now() } = {}) {
  const authorOf = createAuthorResolver(snapshot.commits);
  const from = now - 365 * DAY;
  const suitable = snapshot.commits.filter(
    (commit) => !isMerge(commit) && time(commit.committedAt) >= from,
  );
  const modules = new Map();
  // Удалённые папки уже ничего не говорят о рисках проекта.
  const exists =
    snapshot.tree.length > 0 && !snapshot.truncated?.tree
      ? new Set(snapshot.tree.map((file) => modulePath(file.path)))
      : null;
  let covered = 0;

  for (const commit of suitable) {
    const changed = files[commit.sha];
    if (!changed) continue;
    covered += 1;
    const author = authorOf(commit);
    if (isBot(author)) continue;
    const touched = new Set();
    for (const file of changed) {
      if (isGenerated(file.path)) continue;
      const path = modulePath(file.path);
      const entry = modules.get(path) ?? { path, lines: 0, commits: 0, authors: new Map() };
      const lines = file.additions + file.deletions;
      entry.lines += lines;
      entry.authors.set(author, (entry.authors.get(author) ?? 0) + lines);
      modules.set(path, entry);
      touched.add(entry);
    }
    for (const entry of touched) entry.commits += 1;
  }

  const items = [...modules.values()]
    .filter((entry) => entry.lines > 0 && (!exists || exists.has(entry.path)))
    .map(({ authors, ...entry }) => {
      const owners = [...authors]
        .map(([author, lines]) => ({ author, lines, share: lines / entry.lines }))
        .sort((a, b) => b.lines - a.lines || a.author.localeCompare(b.author));
      return {
        ...entry,
        owners,
        soleOwner:
          owners[0].share >= LIMITS.soleOwnerShare && entry.commits >= LIMITS.soleOwnerCommits,
      };
    })
    .sort((a, b) => b.lines - a.lines || a.path.localeCompare(b.path));

  return { items, coverage: { commits: covered, total: suitable.length } };
}

/** Владелец файла по его папке: для блока «Кого спросить» у коммита. */
export function ownerOfPath(modules, path) {
  return modules.items.find((entry) => entry.path === modulePath(path))?.owners[0] ?? null;
}

/** Какие коммиты просить с файлами: свежие и не merge — в merge файлы повторяются. */
export function commitsForFiles(snapshot, { limit, now = Date.now() }) {
  return snapshot.commits
    .filter((commit) => !isMerge(commit) && time(commit.committedAt) >= now - 365 * DAY)
    .toSorted((a, b) => time(b.committedAt) - time(a.committedAt))
    .slice(0, limit)
    .map((commit) => commit.sha);
}
