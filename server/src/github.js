export class GithubAuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'GithubAuthError';
  }
}

export class GithubRepositoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GithubRepositoryError';
    this.code = code;
  }
}

// Только чтение. read:project нужен, чтобы сопоставить задачи спринта с кодом.
// Права repo не просим: приватные репозитории не поддерживаются.
const SCOPES = 'read:user read:project';

/** Вход через GitHub OAuth: ссылка на страницу GitHub, обмен кода на токен, профиль. */
export function createGithubClient({ clientId, clientSecret, redirectUri, fetchImpl = fetch }) {
  return {
    authorizeUrl(state) {
      const url = new URL('https://github.com/login/oauth/authorize');
      url.searchParams.set('client_id', clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', SCOPES);
      url.searchParams.set('state', state);
      return url.toString();
    },

    async exchangeCode(code) {
      const response = await fetchImpl('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          redirect_uri: redirectUri,
        }),
      });
      const data = await response.json().catch(() => ({}));
      // При неверном коде GitHub отвечает 200, но с полем error.
      if (!response.ok || data.error || !data.access_token) {
        throw new GithubAuthError(data.error_description ?? 'GitHub не выдал токен');
      }
      return data.access_token;
    },

    async fetchProfile(token) {
      const response = await fetchImpl('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'git-zrenie',
          'X-GitHub-Api-Version': '2026-03-10',
        },
      });
      if (!response.ok) throw new GithubAuthError(`GitHub вернул ${response.status} на /user`);
      const user = await response.json();
      return { githubId: user.id, login: user.login, avatarUrl: user.avatar_url };
    },

    /** token необязателен: с ним запрос идёт в лимит пользователя, а не общий для сервера. */
    async fetchPublicRepository(owner, name, token = null) {
      let response;
      try {
        response = await fetchImpl(
          `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
          {
            headers: {
              Accept: 'application/vnd.github+json',
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              'User-Agent': 'git-zrenie',
              'X-GitHub-Api-Version': '2026-03-10',
            },
          },
        );
      } catch {
        throw new GithubRepositoryError('github_unavailable', 'GitHub временно недоступен');
      }
      if (response.status === 404) {
        throw new GithubRepositoryError('repository_not_found', 'Публичный репозиторий не найден');
      }
      if (response.status === 403 || response.status === 429) {
        throw new GithubRepositoryError('github_unavailable', 'GitHub временно недоступен');
      }
      if (!response.ok) {
        throw new GithubRepositoryError('github_unavailable', 'Не удалось получить данные GitHub');
      }
      const repository = await response.json();
      if (repository.private) {
        throw new GithubRepositoryError(
          'private_repository',
          'Приватные репозитории не поддерживаются',
        );
      }
      return {
        githubId: repository.id,
        ownerLogin: repository.owner.login,
        name: repository.name,
        url: repository.html_url,
        isPrivate: false,
        defaultBranch: repository.default_branch ?? null,
        githubCreatedAt: repository.created_at ?? null,
      };
    },
  };
}
