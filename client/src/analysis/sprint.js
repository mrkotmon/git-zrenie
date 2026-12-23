import { DAY, time } from './common.js';

/**
 * Границы спринта для расчётов: startAt включительно, endAt — нет.
 * Спринт с 16 по 29 июня хранится как 16.06 00:00 → 30.06 00:00: так коммит вечером
 * последнего дня попадает в свой спринт, а соседние спринты не пересекаются.
 */
export function sprintBounds(sprint) {
  const start = time(sprint.startAt);
  const end = time(sprint.endAt);
  if (start === null || end === null || start >= end) {
    throw new RangeError('Некорректные даты спринта');
  }
  return { start, end };
}

export function inSprint(value, { start, end }) {
  const at = time(value);
  return at !== null && at >= start && at < end;
}

/** planned — ещё не начался, active — идёт, finished — закончился. */
export function sprintPhase(sprint, now = Date.now()) {
  const { start, end } = sprintBounds(sprint);
  if (now < start) return 'planned';
  return now < end ? 'active' : 'finished';
}

/** Число коммитов каждого спринта для полосы фильтра на графе. */
export function countSprintCommits(commits, sprints) {
  return sprints.map((sprint) => {
    const bounds = sprintBounds(sprint);
    return commits.filter((commit) => inSprint(commit.committedAt, bounds)).length;
  });
}

/** Итерации досок GitHub Projects — готовые спринты, которые можно предложить сохранить. */
export function suggestSprints(snapshot) {
  const found = new Map();
  for (const { project } of snapshot.issues) {
    const iteration = project?.iteration;
    if (!iteration) continue;
    const start = time(iteration.startDate);
    if (start === null) continue;
    found.set(`${iteration.title}:${iteration.startDate}`, {
      name: iteration.title,
      startAt: new Date(start).toISOString(),
      endAt: new Date(start + iteration.durationDays * DAY).toISOString(),
    });
  }
  return [...found.values()].sort((a, b) => time(a.startAt) - time(b.startAt));
}
