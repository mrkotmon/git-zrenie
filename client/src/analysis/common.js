export const DAY = 24 * 60 * 60 * 1000;

/** Пороги в днях. Собраны вместе, чтобы экраны и расчёты называли одни и те же числа. */
export const LIMITS = Object.freeze({
  staleBranch: 14, // ветка без коммитов считается заброшенной
  reviewWait: 3, // PR слишком долго ждёт ревью
  noCode: 2, // задача «в работе», а кода всё нет
  stuckTask: 7, // по задаче давно не было коммитов
  soleOwnerShare: 0.8, // доля строк, с которой владелец считается единственным
  soleOwnerCommits: 3, // …если в папке было хотя бы столько коммитов
});

export function time(value) {
  const result = value ? Date.parse(value) : NaN;
  return Number.isNaN(result) ? null : result;
}

export function daysBetween(from, to) {
  return Math.max(0, Math.floor((to - from) / DAY));
}

/** plural(5, 'коммит', 'коммита', 'коммитов') → «5 коммитов» */
export function plural(count, one, few, many) {
  const tens = Math.abs(count) % 100;
  const units = tens % 10;
  let word = many;
  if (tens < 11 || tens > 14) {
    if (units === 1) word = one;
    else if (units >= 2 && units <= 4) word = few;
  }
  return `${count} ${word}`;
}

export const daysText = (days) => `${days} дн.`;

export function headline(message) {
  return String(message ?? '')
    .split('\n')[0]
    .trim();
}

export function isBot(name) {
  return /\[bot\]$/i.test(name ?? '') || /^(dependabot|renovate|github-actions)$/i.test(name ?? '');
}

export const isMerge = (commit) => commit.parents.length > 1;

/**
 * Имя автора коммита. Логин есть не всегда: если почта не привязана к GitHub, остаётся
 * только имя из git. По другим коммитам с тем же именем восстанавливаем логин, чтобы
 * один человек не раздваивался.
 */
export function createAuthorResolver(commits) {
  const logins = new Map();
  for (const { author } of commits) {
    if (author.login && author.name && !logins.has(author.name)) {
      logins.set(author.name, author.login);
    }
  }
  return (commit) =>
    commit.author.login ??
    logins.get(commit.author.name) ??
    commit.author.name ??
    'Неизвестный автор';
}
