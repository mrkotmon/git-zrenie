/**
 * В форме спринт — это первый и последний день, а хранится он как [startAt, endAt):
 * endAt — полночь дня после последнего. Дни считаем по часам пользователя.
 */
const pad = (value) => String(value).padStart(2, '0');

export const toDay = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function midnight(day, shift = 0) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day ?? '');
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + shift);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function shiftDay(day, days) {
  return toDay(midnight(day, days));
}

export function periodOf(firstDay, lastDay) {
  return {
    startAt: midnight(firstDay)?.toISOString() ?? null,
    endAt: midnight(lastDay, 1)?.toISOString() ?? null,
  };
}

export function daysOf(sprint) {
  return {
    firstDay: toDay(new Date(sprint.startAt)),
    lastDay: toDay(new Date(Date.parse(sprint.endAt) - 1)),
  };
}

/** «16.06–29.06», а для прошлых лет — «16.06–29.06.2025». */
export function sprintRange(sprint, now = new Date()) {
  const { firstDay, lastDay } = daysOf(sprint);
  const short = (day) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
  const year = lastDay.slice(0, 4);
  const suffix = Number(year) === now.getFullYear() ? '' : `.${year}`;
  return `${short(firstDay)}–${short(lastDay)}${suffix}`;
}

const LENGTH = 14;

/** Заготовка следующего спринта: сразу после последнего, той же длины и с номером на один больше. */
export function nextSprint(sprints, now = new Date()) {
  const last = sprints.at(-1);
  if (!last) {
    const firstDay = toDay(now);
    return { name: 'Спринт 1', firstDay, lastDay: shiftDay(firstDay, LENGTH - 1), branch: '' };
  }
  const { firstDay, lastDay } = daysOf(last);
  // Сутки перевода часов короче или длиннее обычных, поэтому округляем.
  const length = Math.round((midnight(lastDay) - midnight(firstDay)) / 86_400_000);
  const start = shiftDay(lastDay, 1);
  return {
    name: last.name.replace(/(\d+)(?!.*\d)/, (number) => String(Number(number) + 1)),
    firstDay: start,
    lastDay: shiftDay(start, length),
    branch: last.branch ?? '',
  };
}

/** Текст ошибки формы или null. */
export function sprintFormError({ name, firstDay, lastDay }) {
  if (!name.trim()) return 'Введите название спринта.';
  const start = midnight(firstDay);
  const end = midnight(lastDay);
  if (!start || !end) return 'Укажите первый и последний день.';
  if (start > end) return 'Последний день раньше первого.';
  if (end - start > 365 * 86_400_000) return 'Спринт не может длиться больше года.';
  return null;
}

/** Итерации GitHub Projects заданы днями в UTC — переводим в те же дни у пользователя. */
export function fromIteration({ name, startAt, endAt }) {
  const lastDay = new Date(Date.parse(endAt) - 1).toISOString().slice(0, 10);
  return { name: name.slice(0, 60), ...periodOf(startAt.slice(0, 10), lastDay), branch: null };
}

/** Итерации, которых ещё нет среди спринтов: сравниваем по датам, название могли поменять. */
export function newIterations(suggested, sprints) {
  const known = new Set(sprints.map((sprint) => Date.parse(sprint.startAt)));
  return suggested.map(fromIteration).filter((item) => !known.has(Date.parse(item.startAt)));
}

export function sprintAt(sprints, date) {
  const at = Date.parse(date);
  return sprints.find((item) => at >= Date.parse(item.startAt) && at < Date.parse(item.endAt));
}
