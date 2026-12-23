import { isMerge, time } from './common.js';

// Больше ста коммитов основной ветки на экране уже не разглядеть.
const MAX_MAIN = 100;
const MAX_PER_BRANCH = 40;
const LIMITS = { main: MAX_MAIN, branch: MAX_PER_BRANCH };
// Для фильтра по спринтам нужны все коммиты: на экран попадёт только выбранный период.
export const NO_LIMITS = { main: Infinity, branch: Infinity };

/** Коммиты основной линии: только первые родители, без коммитов, пришедших через merge. */
function firstParentLine(branch, bySha) {
  const line = [];
  const seen = new Set();
  let sha = branch.headSha;
  while (sha && bySha.has(sha) && !seen.has(sha)) {
    seen.add(sha);
    line.push(sha);
    sha = bySha.get(sha).parents[0];
  }
  return line;
}

/** Коммиты ветки, уже слитой обычным merge: от её последнего коммита до основной линии. */
function walkBack(headSha, bySha, taken) {
  const found = [];
  const queue = [headSha];
  const seen = new Set();
  while (queue.length > 0) {
    const sha = queue.shift();
    if (seen.has(sha) || taken.has(sha) || !bySha.has(sha)) continue;
    seen.add(sha);
    found.push(sha);
    queue.push(...bySha.get(sha).parents);
  }
  return found.sort((a, b) => time(bySha.get(b).committedAt) - time(bySha.get(a).committedAt));
}

/**
 * Готовит коммиты для графа: каждый принадлежит ровно одной ветке, первый коммит ветки
 * ссылается на место, откуда она отошла, а коммит слияния — на её последний коммит.
 * Так граф показывает и слияние через squash, о котором сам git не помнит.
 *
 * branches — результат classifyBranches, по нему узнаём слитые PR.
 */
export function buildGraph(snapshot, branches, limits = LIMITS) {
  const bySha = new Map(snapshot.commits.map((commit) => [commit.sha, commit]));
  const base = snapshot.branches.find((branch) => branch.isDefault);
  if (!base) return [];

  const full = firstParentLine(base, bySha);
  // Снимок может не содержать родителей: тогда берём порядок, в котором их отдал GitHub.
  const line = full.length > 1 ? full : base.commits;
  const shown = line.slice(0, limits.main);
  const owner = new Map(shown.map((sha) => [sha, base.name]));
  // Коммиты основной ветки старше показанных тоже заняты: другим веткам они не принадлежат.
  const taken = new Set(line);
  const parents = new Map();

  const kinds = new Map(branches.map((branch) => [branch.name, branch]));
  const own = snapshot.branches
    .filter((branch) => !branch.isDefault)
    .map((branch) => ({
      branch,
      commits:
        branch.commits.length > 0 || taken.has(branch.headSha)
          ? branch.commits
          : walkBack(branch.headSha, bySha, taken),
    }))
    // Ветка может начинаться от другой ветки. Общие коммиты принадлежат той, что короче.
    .sort((a, b) => a.commits.length - b.commits.length);

  const lines = [];
  for (const { branch, commits } of own) {
    const free = commits.filter((sha) => bySha.has(sha) && !owner.has(sha) && !taken.has(sha));
    // Merge основной ветки в свою — не работа над задачей, а обновление: на графе это шум.
    const work = free.filter((sha) => !isMerge(bySha.get(sha)) || sha === branch.headSha);
    const visible = work.slice(0, limits.branch);
    if (visible.length === 0) continue;
    for (const sha of visible) owner.set(sha, branch.name);
    lines.push({ branch, visible, oldest: free.at(-1) });
  }

  for (const { branch, visible, oldest } of lines) {
    visible.forEach((sha, index) =>
      parents.set(sha, visible[index + 1] ? [visible[index + 1]] : []),
    );

    const start = bySha.get(oldest).parents.find((sha) => owner.has(sha) && sha !== oldest);
    const isOther = start && owner.get(start) !== branch.name;
    // behindBy — сколько коммитов основной ветки появилось после отхода. Если в истории были
    // обычные merge, в это число входят и коммиты других веток, тогда берём ближайший по дате.
    const linear = line.length === base.commits.length;
    const byCount = linear && branch.behindBy !== null ? line[branch.behindBy] : undefined;
    const byDate = shown.find(
      (sha) => time(bySha.get(sha)?.committedAt) <= time(bySha.get(visible.at(-1)).committedAt),
    );
    const fork = isOther ? start : [byCount, byDate].find((sha) => sha && owner.has(sha));
    if (fork) parents.get(visible.at(-1)).push(fork);
  }

  const mergedHeads = new Map();
  for (const { branch, visible } of lines) {
    const status = kinds.get(branch.name);
    if (status?.kind !== 'merged') continue;
    const pull = snapshot.pullRequests.find((item) => item.number === status.pull);
    const target =
      pull?.mergeSha && owner.has(pull.mergeSha)
        ? pull.mergeSha
        : shown.find((sha) =>
            bySha
              .get(sha)
              .parents.slice(1)
              .some((parent) => owner.get(parent) === branch.name),
          );
    if (!target) continue;
    if (!mergedHeads.has(target)) mergedHeads.set(target, []);
    mergedHeads.get(target).push(visible[0]);
  }

  return [...owner].map(([sha, name]) => {
    const commit = bySha.get(sha);
    const index = shown.indexOf(sha);
    const before = index >= 0 ? [shown[index + 1]].filter(Boolean) : parents.get(sha);
    return {
      sha,
      branch: name,
      date: commit.committedAt ?? new Date(0).toISOString(),
      added: commit.additions,
      removed: commit.deletions,
      message: commit.message,
      author: commit.author.login ?? commit.author.name ?? undefined,
      parents: [...before, ...(mergedHeads.get(sha) ?? [])],
      merge: isMerge(commit),
    };
  });
}

/**
 * Дата, раньше которой коммиты не загружены, или null, если история полная.
 * По ней видно, что старый спринт пуст не потому, что в нём не работали.
 */
export function historyStart(snapshot) {
  if (!snapshot.truncated?.commits) return null;
  const base = snapshot.branches.find((branch) => branch.isDefault);
  const shas = new Set(base?.commits ?? []);
  const dates = snapshot.commits.filter((c) => shas.has(c.sha)).map((c) => time(c.committedAt));
  if (snapshot.since) dates.push(time(snapshot.since));
  const oldest = Math.min(...dates.filter((date) => date !== null));
  return Number.isFinite(oldest) ? new Date(oldest).toISOString() : null;
}
