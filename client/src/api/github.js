export const GITHUB_ERROR = Object.freeze({
  INVALID_REPOSITORY: 'invalid_repository',
  NOT_FOUND: 'not_found',
  RATE_LIMIT: 'rate_limit',
  NETWORK: 'network',
  HTTP: 'http_error',
  INVALID_RESPONSE: 'invalid_response',
});

export class GitHubApiError extends Error {
  constructor(code, message, options = {}) {
    super(message, { cause: options.cause });
    this.name = 'GitHubApiError';
    this.code = code;
    this.status = options.status ?? null;
  }
}

function validateRepositoryPart(value) {
  return (
    typeof value === 'string' && value !== '.' && value !== '..' && /^[a-zA-Z0-9_.-]+$/.test(value)
  );
}

// Для G4 получаем до 100 коммитов из основной ветки публичного репозитория.
export async function getRepoCommits(owner, repo, { signal, fetchImpl = fetch } = {}) {
  if (!validateRepositoryPart(owner) || !validateRepositoryPart(repo)) {
    throw new GitHubApiError(
      GITHUB_ERROR.INVALID_REPOSITORY,
      'Некорректное имя владельца или репозитория.',
    );
  }

  const url =
    `https://api.github.com/repos/${encodeURIComponent(owner)}/` +
    `${encodeURIComponent(repo)}/commits?per_page=100`;
  let response;

  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10',
      },
      signal,
    });
  } catch (cause) {
    // Отмена запроса не считается сетевой ошибкой.
    if (cause?.name === 'AbortError') throw cause;
    throw new GitHubApiError(GITHUB_ERROR.NETWORK, 'Нет сети. Проверьте подключение.', { cause });
  }

  if (response.status === 404) {
    throw new GitHubApiError(GITHUB_ERROR.NOT_FOUND, 'Репозиторий не найден.', { status: 404 });
  }

  if (response.status === 403 || response.status === 429) {
    // Для G4 оба статуса показываем как ограничение запросов.
    throw new GitHubApiError(
      GITHUB_ERROR.RATE_LIMIT,
      'GitHub временно ограничил запросы. Попробуйте позже.',
      { status: response.status },
    );
  }

  if (!response.ok) {
    throw new GitHubApiError(
      GITHUB_ERROR.HTTP,
      'GitHub не смог обработать запрос. Попробуйте позже.',
      { status: response.status },
    );
  }

  let commits;
  try {
    commits = await response.json();
  } catch (cause) {
    if (cause?.name === 'AbortError') throw cause;
    throw new GitHubApiError(GITHUB_ERROR.INVALID_RESPONSE, 'GitHub вернул некорректные данные.', {
      status: response.status,
      cause,
    });
  }

  if (!Array.isArray(commits)) {
    throw new GitHubApiError(GITHUB_ERROR.INVALID_RESPONSE, 'GitHub вернул некорректные данные.', {
      status: response.status,
    });
  }

  return commits.slice(0, 100);
}

/** Общий разбор ответа GitHub API: сеть, 404, лимиты, HTTP-ошибки, JSON. */
async function fetchGitHubJson(url, { signal, fetchImpl = fetch } = {}) {
  let response;

  try {
    response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10',
      },
      signal,
    });
  } catch (cause) {
    if (cause?.name === 'AbortError') throw cause;
    throw new GitHubApiError(GITHUB_ERROR.NETWORK, 'Нет сети. Проверьте подключение.', { cause });
  }

  if (response.status === 404) {
    throw new GitHubApiError(GITHUB_ERROR.NOT_FOUND, 'Репозиторий не найден.', { status: 404 });
  }

  if (response.status === 403 || response.status === 429) {
    throw new GitHubApiError(
      GITHUB_ERROR.RATE_LIMIT,
      'GitHub временно ограничил запросы. Попробуйте позже.',
      { status: response.status },
    );
  }

  if (!response.ok) {
    throw new GitHubApiError(
      GITHUB_ERROR.HTTP,
      'GitHub не смог обработать запрос. Попробуйте позже.',
      { status: response.status },
    );
  }

  try {
    return await response.json();
  } catch (cause) {
    if (cause?.name === 'AbortError') throw cause;
    throw new GitHubApiError(GITHUB_ERROR.INVALID_RESPONSE, 'GitHub вернул некорректные данные.', {
      status: response.status,
      cause,
    });
  }
}

function assertValidRepository(owner, repo) {
  if (!validateRepositoryPart(owner) || !validateRepositoryPart(repo)) {
    throw new GitHubApiError(
      GITHUB_ERROR.INVALID_REPOSITORY,
      'Некорректное имя владельца или репозитория.',
    );
  }
}

function repoUrl(owner, repo, suffix = '') {
  return (
    `https://api.github.com/repos/${encodeURIComponent(owner)}/` +
    `${encodeURIComponent(repo)}${suffix}`
  );
}

/** Остаток лимита GitHub API. Эндпоинт /rate_limit сам лимит не расходует. */
export async function getRateLimit({ signal, fetchImpl = fetch } = {}) {
  try {
    const response = await fetchImpl('https://api.github.com/rate_limit', {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2026-03-10',
      },
      signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    const remaining = data?.resources?.core?.remaining;
    return typeof remaining === 'number' ? remaining : null;
  } catch (cause) {
    if (cause?.name === 'AbortError') throw cause;
    return null;
  }
}

/** Метаданные репозитория: сейчас нужна только основная ветка. */
export async function getRepoMeta(owner, repo, { signal, fetchImpl } = {}) {
  assertValidRepository(owner, repo);
  const data = await fetchGitHubJson(repoUrl(owner, repo), { signal, fetchImpl });

  if (!data || typeof data !== 'object' || typeof data.default_branch !== 'string') {
    throw new GitHubApiError(GITHUB_ERROR.INVALID_RESPONSE, 'GitHub вернул некорректные данные.');
  }

  return { defaultBranch: data.default_branch };
}

/** Ветки репозитория: имя и sha последнего коммита в ветке. */
export async function getRepoBranches(owner, repo, { signal, fetchImpl } = {}) {
  assertValidRepository(owner, repo);
  const data = await fetchGitHubJson(repoUrl(owner, repo, '/branches?per_page=100'), {
    signal,
    fetchImpl,
  });

  if (!Array.isArray(data)) {
    throw new GitHubApiError(GITHUB_ERROR.INVALID_RESPONSE, 'GitHub вернул некорректные данные.');
  }

  return data
    .filter((item) => item && typeof item.name === 'string')
    .map((item) => ({ name: item.name, sha: item.commit?.sha ?? null }))
    .slice(0, 100);
}

/** Детали коммита: добавленные/удалённые строки и изменённые файлы. */
export async function getCommitDetails(owner, repo, sha, { signal, fetchImpl } = {}) {
  assertValidRepository(owner, repo);

  if (!/^[0-9a-f]{7,40}$/i.test(String(sha ?? ''))) {
    throw new GitHubApiError(
      GITHUB_ERROR.INVALID_REPOSITORY,
      'Некорректный идентификатор коммита.',
    );
  }

  const data = await fetchGitHubJson(repoUrl(owner, repo, `/commits/${encodeURIComponent(sha)}`), {
    signal,
    fetchImpl,
  });

  if (!data || typeof data !== 'object' || !data.stats || typeof data.stats !== 'object') {
    throw new GitHubApiError(GITHUB_ERROR.INVALID_RESPONSE, 'GitHub вернул некорректные данные.');
  }

  return {
    message: typeof data.commit?.message === 'string' ? data.commit.message : '',
    author: data.author?.login ?? data.commit?.author?.name ?? null,
    date: data.commit?.author?.date ?? data.commit?.committer?.date ?? null,
    htmlUrl: typeof data.html_url === 'string' ? data.html_url : null,
    parents: Array.isArray(data.parents)
      ? data.parents.map((parent) => parent?.sha).filter((sha) => typeof sha === 'string')
      : [],
    additions: Number(data.stats.additions ?? 0),
    deletions: Number(data.stats.deletions ?? 0),
    files: Array.isArray(data.files)
      ? data.files.map((file) => file.filename).filter((name) => typeof name === 'string')
      : [],
  };
}
