import { createCache } from './cache.js';
import { GithubApiError } from './githubApi.js';
import { buildSnapshot, readCommitFiles } from './snapshot.js';
import { deleteToken, readToken } from './tokens.js';

const MINUTE = 60 * 1000;

const repositoryParams = {
  type: 'object',
  required: ['owner', 'name'],
  properties: {
    owner: { type: 'string', maxLength: 255, pattern: '^[A-Za-z0-9_-]+$' },
    // Отдельно запрещаем «.» и «..»: иначе путь запроса к GitHub ушёл бы на уровень выше.
    name: { type: 'string', maxLength: 255, pattern: '^(?!\\.{1,2}$)[A-Za-z0-9_.-]+$' },
  },
};

const SHA = '^[0-9a-f]{40}$';

const listQuery = {
  type: 'object',
  additionalProperties: false,
  properties: {
    per_page: { type: 'integer', minimum: 1, maximum: 100 },
    page: { type: 'integer', minimum: 1, maximum: 100 },
  },
};

/**
 * Маршруты /api/github/*: читают GitHub с токеном вошедшего пользователя.
 * Пути к GitHub собираются здесь из проверенных частей — произвольный адрес запросить нельзя.
 */
export function registerGithubRoutes(app, { db, vault, api, currentUser }) {
  const files = createCache({ max: 5000, ttlMs: 60 * MINUTE });
  const snapshots = createCache({ max: 50, ttlMs: 2 * MINUTE });

  /** Общая обёртка: сессия, токен и единый вид ошибок. */
  function withToken(handler) {
    return async (request, reply) => {
      const user = await currentUser(request);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      try {
        const token = await readToken(db, vault, user.id);
        if (!token) {
          throw new GithubApiError('github_token_missing', 'Войдите через GitHub ещё раз.', 409);
        }
        return await handler({ request, token, user });
      } catch (error) {
        if (!(error instanceof GithubApiError)) throw error;
        // Токен отозван или устарел: удаляем, чтобы клиент предложил войти заново.
        if (error.code === 'github_token_missing') await deleteToken(db, user.id);
        return reply.code(error.status).send({ error: error.code, message: error.message });
      }
    };
  }

  const repoPath = ({ owner, name }) =>
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const search = (query) => {
    const text = new URLSearchParams(query).toString();
    return text ? `?${text}` : '';
  };

  app.get(
    '/api/github/rate_limit',
    withToken(({ token }) => api.rest(token, '/rate_limit')),
  );

  app.get(
    '/api/github/repos/:owner/:name',
    { schema: { params: repositoryParams } },
    withToken(({ request, token }) => api.rest(token, repoPath(request.params))),
  );

  for (const list of ['commits', 'branches']) {
    app.get(
      `/api/github/repos/:owner/:name/${list}`,
      { schema: { params: repositoryParams, querystring: listQuery } },
      withToken(({ request, token }) =>
        api.rest(token, `${repoPath(request.params)}/${list}${search(request.query)}`),
      ),
    );
  }

  app.get(
    '/api/github/repos/:owner/:name/commits/:sha',
    {
      schema: {
        params: {
          ...repositoryParams,
          required: ['owner', 'name', 'sha'],
          properties: {
            ...repositoryParams.properties,
            sha: { type: 'string', pattern: '^[0-9a-fA-F]{7,40}$' },
          },
        },
      },
    },
    withToken(({ request, token }) =>
      api.rest(token, `${repoPath(request.params)}/commits/${request.params.sha}`),
    ),
  );

  app.get(
    '/api/github/repos/:owner/:name/snapshot',
    {
      schema: {
        params: repositoryParams,
        querystring: {
          type: 'object',
          additionalProperties: false,
          properties: {
            since: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}(T[0-9:.]+Z)?$' },
            fresh: { type: 'string', enum: ['1'] },
          },
        },
      },
    },
    withToken(async ({ request, token, user }) => {
      const { owner, name } = request.params;
      let since = null;
      if (request.query.since) {
        const date = new Date(request.query.since);
        if (Number.isNaN(date.getTime())) {
          throw new GithubApiError('invalid_since', 'Некорректная дата начала периода.', 400);
        }
        since = date.toISOString();
      }
      // Доски Projects видны не всем, поэтому снимок кэшируем отдельно для каждого пользователя.
      const key = `${user.id}:${owner}/${name}:${since ?? ''}`.toLowerCase();
      if (request.query.fresh) snapshots.delete(key);
      let pending = snapshots.get(key);
      if (!pending) {
        // В кэше лежит обещание: одновременные запросы трёх экранов читают GitHub один раз.
        pending = buildSnapshot(api, token, {
          owner,
          name,
          since,
          onWarning: (details) =>
            request.log.warn({ repo: key, ...details }, 'GitHub отдал не все ветки'),
        });
        snapshots.set(key, pending);
        pending.catch(() => snapshots.delete(key));
      }
      return pending;
    }),
  );

  app.post(
    '/api/github/repos/:owner/:name/commit-files',
    {
      schema: {
        params: repositoryParams,
        body: {
          type: 'object',
          required: ['shas'],
          additionalProperties: false,
          properties: {
            shas: {
              type: 'array',
              minItems: 1,
              maxItems: 100,
              items: { type: 'string', pattern: SHA },
            },
          },
        },
      },
    },
    withToken(async ({ request, token }) => ({
      files: await readCommitFiles(api, token, {
        ...request.params,
        shas: request.body.shas,
        cache: files,
      }),
    })),
  );
}
