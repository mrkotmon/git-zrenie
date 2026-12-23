/**
 * Раскладка коммитов для графа 2.5D: X — порядок во времени, Z — ветка, Y — объём изменений.
 * Чистые функции без DOM — их удобно тестировать и переносить в Web Worker.
 */

/** @typedef {{ sha: string, branch: string, date: string, added: number, removed: number }} Commit */

/**
 * Порядок дорожек: main сверху, затем develop, release/*, hotfix/*, остальные по алфавиту.
 * Если передан order, он важнее: так экран поднимает ветки в работе ближе к main.
 * @param {string[]} branches
 * @param {string[]} [order]
 * @returns {Map<string, number>}
 */
export function assignLanes(branches, order = []) {
  const position = new Map(order.map((name, index) => [name, index]));
  const rank = (name) => {
    if (name === 'main' || name === 'master') return 0;
    if (name.startsWith('hotfix/')) return 1;
    if (name.startsWith('release/')) return 2;
    if (name === 'develop') return 3;
    return 4;
  };
  const sorted = [...new Set(branches)].sort(
    (a, b) =>
      (position.get(a) ?? order.length) - (position.get(b) ?? order.length) ||
      rank(a) - rank(b) ||
      a.localeCompare(b),
  );
  return new Map(sorted.map((name, i) => [name, i]));
}

/**
 * Высота столбика коммита: логарифм числа изменённых строк, чтобы крупные коммиты
 * не «улетали» вверх. Пустой коммит — 0.
 * @param {number} added
 * @param {number} removed
 */
export function commitHeight(added, removed) {
  const lines = Math.max(0, added) + Math.max(0, removed);
  return lines === 0 ? 0 : Math.round(Math.log10(lines + 1) * 100) / 100;
}

/**
 * Порядковый номер каждого коммита: по дате, но родитель всегда раньше потомка.
 * Дате верить нельзя: после rebase или со сбитыми часами потомок бывает «старше» родителя.
 */
export function orderCommits(commits) {
  const bySha = new Map(commits.map((commit) => [commit.sha, commit]));
  const byDate = [...commits].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const order = new Map();
  const open = new Set();

  for (const start of byDate) {
    const stack = [start];
    while (stack.length > 0) {
      const commit = stack.at(-1);
      open.add(commit.sha);
      const next = (commit.parents ?? []).find(
        (sha) => bySha.has(sha) && !order.has(sha) && !open.has(sha),
      );
      if (next) {
        stack.push(bySha.get(next));
        continue;
      }
      stack.pop();
      open.delete(commit.sha);
      if (!order.has(commit.sha)) order.set(commit.sha, order.size);
    }
  }
  return order;
}

/**
 * Координаты коммитов в мировой системе сцены. Шаг по X одинаковый: если откладывать дни,
 * десяток коммитов за один день сливается в точку. Даты подписаны на оси.
 * @param {Commit[]} commits
 * @param {string[]} [laneOrder]
 * @returns {{ sha: string, x: number, y: number, z: number }[]}
 */
export function layoutCommits(commits, laneOrder) {
  if (commits.length === 0) return [];
  const lanes = assignLanes(
    commits.map((c) => c.branch),
    laneOrder,
  );
  const order = orderCommits(commits);
  return commits.map((c) => ({
    sha: c.sha,
    x: order.get(c.sha),
    y: commitHeight(c.added, c.removed),
    z: lanes.get(c.branch),
  }));
}

/**
 * Проекция точки сцены на экран: поворот вокруг вертикали (yaw) и наклон (pitch).
 * @param {{ x: number, y: number, z: number }} p
 * @param {number} yaw
 * @param {number} pitch
 */
export function project(p, yaw, pitch) {
  const rx = p.x * Math.cos(yaw) - p.z * Math.sin(yaw);
  const rz = p.x * Math.sin(yaw) + p.z * Math.cos(yaw);
  return {
    sx: Math.round(rx * 1000) / 1000,
    sy: Math.round((rz * Math.sin(pitch) - p.y * Math.cos(pitch)) * 1000) / 1000,
    depth: rz,
  };
}
