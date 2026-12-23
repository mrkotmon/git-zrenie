/**
 * Куда уходят запросы к GitHub API.
 * Вошедший пользователь читает GitHub через наш сервер с собственным токеном (5000 запросов
 * в час), остальные — напрямую и без токена (60 в час). На GitHub Pages сервера нет, там
 * всегда прямой путь.
 */
const DIRECT = 'https://api.github.com';
const VIA_SERVER = '/api/github';
const HEADERS = {
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2026-03-10',
};
const MAX_WAIT_MS = 3000;

let viaServer = false;
let ready = null;
let release = null;

/**
 * Задерживает запросы, пока не известно, вошёл ли пользователь: иначе первые запросы страницы
 * ушли бы без токена. Если сервер молчит, через 3 секунды работаем напрямую.
 */
export function waitForSession(maxWait = MAX_WAIT_MS) {
  ready = new Promise((resolve) => {
    release = resolve;
  });
  setTimeout(release, maxWait);
}

export function setGithubViaServer(enabled) {
  viaServer = Boolean(enabled);
  release?.();
  ready = null;
}

export function isGithubViaServer() {
  return viaServer;
}

export async function sessionKnown(signal) {
  if (!ready) return;
  await ready;
  signal?.throwIfAborted();
}

/** path начинается с «/», например /repos/team/app/commits. */
export async function githubFetch(path, { signal, fetchImpl = fetch } = {}) {
  await sessionKnown(signal);

  if (viaServer) {
    const response = await fetchImpl(`${VIA_SERVER}${path}`, {
      method: 'GET',
      credentials: 'include',
      signal,
    });
    // 401 — кончилась сессия, 409 — отозван токен. Публичные данные доступны и без них.
    if (response.status !== 401 && response.status !== 409) return response;
    viaServer = false;
  }

  return fetchImpl(`${DIRECT}${path}`, { method: 'GET', headers: HEADERS, signal });
}
