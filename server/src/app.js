import { randomBytes } from 'node:crypto';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { findUserById, upsertUser } from './users.js';
import { GithubRepositoryError } from './github.js';
import { upsertRepository } from './repositories.js';
import { deleteRun, listRuns, upsertRun } from './runs.js';
import { createGithubApi } from './githubApi.js';
import { registerGithubRoutes } from './githubRoutes.js';
import { registerSettingsRoutes } from './settingsRoutes.js';
import { registerSite } from './site.js';
import { registerSprintRoutes } from './sprintRoutes.js';
import { createTokenVault, readToken, saveToken } from './tokens.js';

const SESSION_COOKIE = 'gz_session';
const STATE_COOKIE = 'gz_oauth_state';
const WEEK = 7 * 24 * 60 * 60;

export function buildApp({ db, github, config, githubApi = createGithubApi(), logger = false }) {
  const app = Fastify({ logger });
  const vault = createTokenVault(config.sessionSecret);
  app.register(cookie, { secret: config.sessionSecret });

  // Подписанная cookie: подделать id пользователя без SESSION_SECRET нельзя,
  // а JavaScript страницы её не видит (httpOnly).
  const cookieOptions = {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: config.secureCookies,
    signed: true,
  };

  function readSignedCookie(request, name) {
    const raw = request.cookies[name];
    if (!raw) return null;
    const result = request.unsignCookie(raw);
    return result.valid ? result.value : null;
  }

  app.get('/api/health', async () => ({ ok: true }));

  // Шаг 1: отправляем пользователя на GitHub. state защищает от подмены входа (CSRF).
  app.get('/api/auth/github', async (request, reply) => {
    // Сюда переходят по кнопке «Войти», поэтому возвращаем на страницу, а не показываем JSON.
    if (config.loginEnabled === false) return reply.redirect('/login?error=not_configured');
    const state = randomBytes(16).toString('hex');
    reply.setCookie(STATE_COOKIE, state, { ...cookieOptions, maxAge: 600 });
    return reply.redirect(github.authorizeUrl(state));
  });

  // Шаг 2: GitHub вернул пользователя на /login?code=…&state=…, клиент присылает их сюда.
  app.post(
    '/api/auth/github/callback',
    {
      schema: {
        body: {
          type: 'object',
          required: ['code', 'state'],
          properties: {
            code: { type: 'string', minLength: 1 },
            state: { type: 'string', minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      const expectedState = readSignedCookie(request, STATE_COOKIE);
      reply.clearCookie(STATE_COOKIE, { path: '/' });
      if (!expectedState || expectedState !== request.body.state) {
        return reply.code(400).send({
          error: 'invalid_state',
          message: 'Сессия входа устарела. Начните вход заново.',
        });
      }

      let token;
      let profile;
      try {
        token = await github.exchangeCode(request.body.code);
        profile = await github.fetchProfile(token);
      } catch (error) {
        request.log.warn({ err: error }, 'GitHub OAuth failed');
        return reply.code(401).send({
          error: 'github_auth_failed',
          message: 'GitHub не подтвердил вход. Попробуйте ещё раз.',
        });
      }

      const user = await upsertUser(db, profile);
      await saveToken(db, vault, user.id, token);
      reply.setCookie(SESSION_COOKIE, String(user.id), { ...cookieOptions, maxAge: WEEK });
      return { user: { ...user, github_connected: true } };
    },
  );

  app.get('/api/auth/me', async (request, reply) => {
    const userId = Number(readSignedCookie(request, SESSION_COOKIE));
    const user = userId ? await findUserById(db, userId) : null;
    if (!user) {
      // Чистим только испорченную или устаревшую cookie. Если cookie не было, ответ без
      // Set-Cookie: иначе запоздавший 401 стёр бы сессию, только что выданную при входе.
      if (request.cookies[SESSION_COOKIE]) reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return reply.code(401).send({ error: 'unauthorized' });
    }
    // Токена нет у тех, кто вошёл до его появления, и после отзыва доступа на GitHub.
    const token = await readToken(db, vault, user.id);
    return { ...user, github_connected: token !== null };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.code(204).send();
  });

  async function currentUser(request) {
    const userId = Number(readSignedCookie(request, SESSION_COOKIE));
    return userId ? findUserById(db, userId) : null;
  }

  app.post(
    '/api/runs',
    {
      schema: {
        body: {
          type: 'object',
          required: ['owner', 'name'],
          additionalProperties: false,
          properties: {
            owner: { type: 'string', minLength: 1, maxLength: 255, pattern: '^[A-Za-z0-9-]+$' },
            name: { type: 'string', minLength: 1, maxLength: 255, pattern: '^[A-Za-z0-9_.-]+$' },
          },
        },
      },
    },
    async (request, reply) => {
      const user = await currentUser(request);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      let metadata;
      try {
        metadata = await github.fetchPublicRepository(
          request.body.owner,
          request.body.name,
          await readToken(db, vault, user.id),
        );
      } catch (error) {
        if (error instanceof GithubRepositoryError) {
          const status = error.code === 'repository_not_found' ? 404 : 503;
          return reply.code(status).send({ error: error.code, message: error.message });
        }
        request.log.error({ err: error }, 'Could not fetch repository metadata');
        return reply
          .code(503)
          .send({ error: 'github_unavailable', message: 'Не удалось получить данные GitHub' });
      }
      try {
        const repository = await upsertRepository(db, metadata);
        const run = await upsertRun(db, { userId: user.id, repositoryId: Number(repository.id) });
        return { ...run, repository };
      } catch (error) {
        request.log.error({ err: error }, 'Could not save repository run');
        return reply.code(500).send({ error: 'run_save_failed' });
      }
    },
  );

  app.get('/api/runs', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    return { runs: await listRuns(db, user.id) };
  });

  app.delete(
    '/api/runs/:id',
    {
      schema: {
        params: {
          type: 'object',
          properties: { id: { type: 'string', pattern: '^[1-9][0-9]{0,17}$' } },
          required: ['id'],
        },
      },
    },
    async (request, reply) => {
      const user = await currentUser(request);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      if (!(await deleteRun(db, user.id, request.params.id))) {
        return reply.code(404).send({ error: 'run_not_found' });
      }
      return reply.code(204).send();
    },
  );

  registerGithubRoutes(app, { db, vault, api: githubApi, currentUser });
  registerSettingsRoutes(app, { db, currentUser });
  registerSprintRoutes(app, { db, vault, github, currentUser });
  if (config.staticDir) registerSite(app, config.staticDir);

  return app;
}
