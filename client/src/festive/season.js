export const SNOW_STORAGE_KEY = 'gz-snow';

/** Новогоднее оформление показываем с 1 декабря по 31 января, потом оно исчезает само. */
export function isFestiveSeason(date = new Date()) {
  return date.getMonth() === 11 || date.getMonth() === 0;
}

/** Людям, отключившим анимацию в системе, снег не показываем. */
export function prefersStillness() {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export const isSnowAvailable = (date) => isFestiveSeason(date) && !prefersStillness();
