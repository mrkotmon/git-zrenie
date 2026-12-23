import { sprintPhase } from '../../analysis/sprint.js';
import { periodOf, shiftDay, toDay } from '../../lib/sprintDates.js';

const RECENT_DAYS = 14;

/**
 * Какой спринт показать: выбранный, текущий, последний закончившийся или ближайший будущий.
 * Пока спринтов нет, показываем последние две недели, чтобы экран был полезен сразу.
 */
export function chooseSprint(sprints, selected, now = new Date()) {
  if (selected) return selected;
  const phaseOf = (sprint) => sprintPhase(sprint, now.getTime());
  const found =
    sprints.findLast((item) => phaseOf(item) === 'active') ??
    sprints.findLast((item) => phaseOf(item) === 'finished') ??
    sprints[0];
  if (found) return found;
  const today = toDay(now);
  return {
    id: null,
    name: 'Последние две недели',
    ...periodOf(shiftDay(today, 1 - RECENT_DAYS), today),
    branch: null,
  };
}

/** «идёт, осталось 5 дн.» и подобное для подзаголовка. */
export function phaseText(sprint, now = Date.now()) {
  const days = (ms) => Math.ceil(ms / 86_400_000);
  const phase = sprintPhase(sprint, now);
  if (phase === 'planned') return `начнётся через ${days(Date.parse(sprint.startAt) - now)} дн.`;
  if (phase === 'finished') return 'закончился, данные на последний день';
  const left = days(Date.parse(sprint.endAt) - now);
  return left === 1 ? 'последний день' : `идёт, осталось ${left} дн.`;
}
