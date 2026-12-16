// Яндекс Метрика. Номер счётчика берётся из VITE_YM_ID; без него все функции ничего не делают,
// поэтому локальная разработка и тесты не шлют данные.
// Список целей и зачем они нужны — в docs/analytics.md.

export const GOALS = Object.freeze({
  REPO_SUBMIT: 'repo_submit',
  REPO_OPENED: 'repo_opened',
  REPO_ERROR: 'repo_error',
  COMMIT_SELECTED: 'commit_selected',
  LOGIN_START: 'login_start',
  LOGIN_SUCCESS: 'login_success',
});

let counterId = null;

export function initAnalytics(
  id = import.meta.env.VITE_YM_ID,
  { win = window, doc = document } = {},
) {
  const n = Number(String(id ?? '').trim());
  if (!Number.isInteger(n) || n <= 0) return false;
  counterId = n;

  // Очередь вызовов до загрузки tag.js — как в официальном коде счётчика.
  if (!win.ym) {
    win.ym = function () {
      (win.ym.a = win.ym.a || []).push(arguments);
    };
    win.ym.l = Date.now();
    const script = doc.createElement('script');
    script.async = true;
    script.src = 'https://mc.yandex.ru/metrika/tag.js';
    doc.head.appendChild(script);
  }

  // defer: просмотры отправляем сами при смене маршрута (это SPA).
  win.ym(n, 'init', { defer: true, clickmap: true, trackLinks: true, accurateTrackBounce: true });
  return true;
}

/** Просмотр страницы. Без параметров адреса: в ?code= при входе лежит одноразовый код GitHub. */
export function trackPage(url = window.location.href) {
  if (!counterId) return;
  window.ym(counterId, 'hit', String(url).split(/[?#]/)[0]);
}

export function reachGoal(goal, params) {
  if (!counterId) return;
  window.ym(counterId, 'reachGoal', goal, params);
}

// Только для тестов.
export function resetAnalytics() {
  counterId = null;
}
