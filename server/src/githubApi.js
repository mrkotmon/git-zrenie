const API = 'https://api.github.com';
const TIMEOUT_MS = 20_000;

/** Ошибка запроса к GitHub от имени пользователя. code понимает клиент, status — HTTP-ответ. */
export class GithubApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'GithubApiError';
    this.code = code;
    this.status = status;
  }
}

function headers(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'User-Agent': 'git-zrenie',
    'X-GitHub-Api-Version': '2026-03-10',
  };
}

function statusError(status) {
  if (status === 401) {
    return new GithubApiError('github_token_missing', 'Войдите через GitHub ещё раз.', 409);
  }
  if (status === 404) {
    return new GithubApiError('not_found', 'Публичный репозиторий не найден.', 404);
  }
  if (status === 403 || status === 429) {
    return new GithubApiError('rate_limit', 'GitHub временно ограничил запросы.', 429);
  }
  return new GithubApiError('github_unavailable', 'GitHub временно недоступен.', 503);
}

/** Запросы к GitHub API с токеном пользователя: лимит 5000 в час вместо 60. */
export function createGithubApi({ fetchImpl = fetch } = {}) {
  async function send(url, options) {
    try {
      return await fetchImpl(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new GithubApiError('github_unavailable', 'GitHub временно недоступен.', 503);
    }
  }

  return {
    /** GET к REST API. path начинается с «/» и собирается только на сервере. */
    async rest(token, path) {
      const response = await send(`${API}${path}`, { headers: headers(token) });
      if (!response.ok) throw statusError(response.status);
      return response.json();
    },

    /**
     * GraphQL-запрос. Частичный ответ (data вместе с errors) не считается сбоем:
     * errors возвращаются рядом, решает вызывающий код.
     */
    async graphql(token, query, variables = {}) {
      const response = await send(`${API}/graphql`, {
        method: 'POST',
        headers: { ...headers(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }),
      });
      if (!response.ok) throw statusError(response.status);
      const body = await response.json();
      const errors = body.errors ?? [];
      if (errors.some((error) => error.type === 'RATE_LIMITED')) throw statusError(429);
      if (!body.data && errors.length === 0) throw statusError(502);
      return { data: body.data ?? null, errors };
    },
  };
}
