import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { createDb, migrate } from '../src/db.js';
import { GithubRepositoryError } from '../src/github.js';

const config = { sessionSecret: 'test-secret-test-secret-test-secret', production: false };
const databaseUrl = process.env.TEST_DATABASE_URL;

let db;
let app;
let github;

beforeEach(async () => {
  db = await createDb({ databaseUrl });
  if (databaseUrl)
    await db.exec('DROP TABLE IF EXISTS schema_migrations, runs, repositories, users CASCADE');
  await migrate(db);
  github = {
    authorizeUrl: vi.fn((state) => `https://github.com/login/oauth/authorize?state=${state}`),
    exchangeCode: vi.fn().mockResolvedValue('token-123'),
    fetchProfile: vi.fn().mockResolvedValue({ githubId: 42, login: 'ada', avatarUrl: null }),
    fetchPublicRepository: vi.fn(async (owner, name) => ({
      githubId: owner === 'octocat' ? 101 : 102,
      ownerLogin: owner,
      name,
      url: `https://github.com/${owner}/${name}`,
      isPrivate: false,
      defaultBranch: 'main',
      githubCreatedAt: '2020-01-01T00:00:00Z',
    })),
  };
  app = buildApp({ db, github, config });
});

afterEach(async () => {
  await app.close();
  await db.close();
});

async function login(code = 'code-1') {
  const start = await app.inject({ method: 'GET', url: '/api/auth/github' });
  const state = new URL(start.headers.location).searchParams.get('state');
  const stateCookie = start.cookies.find((cookie) => cookie.name === 'gz_oauth_state');
  const callback = await app.inject({
    method: 'POST',
    url: '/api/auth/github/callback',
    headers: { cookie: `gz_oauth_state=${stateCookie.value}` },
    payload: { code, state },
  });
  const session = callback.cookies.find((cookie) => cookie.name === 'gz_session');
  return `gz_session=${session.value}`;
}

describe('история разборов API', () => {
  it('удаляет только собственный разбор', async () => {
    const cookie = await login();
    const saved = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie },
      payload: { owner: 'octocat', name: 'hello-world' },
    });
    const url = `/api/runs/${saved.json().id}`;
    github.fetchProfile.mockResolvedValue({ githubId: 43, login: 'grace', avatarUrl: null });
    const otherCookie = await login('grace');
    expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(401);
    expect(
      (await app.inject({ method: 'DELETE', url, headers: { cookie: otherCookie } })).statusCode,
    ).toBe(404);
    expect((await app.inject({ method: 'DELETE', url, headers: { cookie } })).statusCode).toBe(204);
    const history = await app.inject({ method: 'GET', url: '/api/runs', headers: { cookie } });
    expect(history.json().runs).toEqual([]);
  });

  it('сохраняет публичный репозиторий и разбор в базе', async () => {
    const cookie = await login();
    const response = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie },
      payload: { owner: 'octocat', name: 'hello-world' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      repository: { github_id: 101, owner_login: 'octocat' },
    });
    const { rows } = await db.query(`
      SELECT runs.user_id, runs.completed_at, repositories.github_id, repositories.name
      FROM runs JOIN repositories ON repositories.id = runs.repository_id
    `);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ github_id: 101, name: 'hello-world' });
    expect(rows[0].completed_at).toBeTruthy();
  });

  it('повторно открывает тот же репозиторий обновлением одной записи', async () => {
    const cookie = await login();
    const payload = { owner: 'octocat', name: 'hello-world' };
    const first = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie },
      payload,
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie },
      payload,
    });

    expect(second.statusCode).toBe(200);
    expect(second.json().id).toBe(first.json().id);
    const { rows } = await db.query('SELECT id, created_at, completed_at FROM runs');
    expect(rows).toHaveLength(1);
    expect(new Date(rows[0].completed_at).getTime()).toBeGreaterThanOrEqual(
      new Date(rows[0].created_at).getTime(),
    );
  });

  it('возвращает историю свежей сверху и не раскрывает записи другого пользователя', async () => {
    const adaCookie = await login('ada');
    await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie: adaCookie },
      payload: { owner: 'octocat', name: 'first' },
    });
    await db.query("UPDATE runs SET completed_at = NOW() - INTERVAL '1 minute' WHERE user_id = 1");
    await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie: adaCookie },
      payload: { owner: 'vitejs', name: 'second' },
    });

    github.fetchProfile.mockResolvedValue({ githubId: 43, login: 'grace', avatarUrl: null });
    const graceCookie = await login('grace');
    await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie: graceCookie },
      payload: { owner: 'octocat', name: 'first' },
    });

    const response = await app.inject({
      method: 'GET',
      url: '/api/runs',
      headers: { cookie: adaCookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().runs.map((run) => run.name)).toEqual(['second', 'first']);
    expect(response.json().runs).toHaveLength(2);

    const otherHistory = await app.inject({
      method: 'GET',
      url: '/api/runs',
      headers: { cookie: graceCookie },
    });
    expect(otherHistory.json().runs.map((run) => run.name)).toEqual(['first']);
  });

  it('отклоняет анонимный доступ и не вызывает GitHub для сохранения', async () => {
    const save = await app.inject({
      method: 'POST',
      url: '/api/runs',
      payload: { owner: 'octocat', name: 'hello' },
    });
    const list = await app.inject({ method: 'GET', url: '/api/runs' });

    expect(save.statusCode).toBe(401);
    expect(list.statusCode).toBe(401);
    expect(github.fetchPublicRepository).not.toHaveBeenCalled();
  });

  it('отклоняет невалидные данные и дополнительные поля', async () => {
    const cookie = await login();
    for (const payload of [
      { owner: '', name: 'repo' },
      { owner: 'bad/name', name: 'repo' },
    ]) {
      const response = await app.inject({
        method: 'POST',
        url: '/api/runs',
        headers: { cookie },
        payload,
      });
      expect(response.statusCode).toBe(400);
    }
    expect(github.fetchPublicRepository).not.toHaveBeenCalled();
  });

  it('не сохраняет историю, если GitHub недоступен или репозиторий приватный', async () => {
    const cookie = await login();
    github.fetchPublicRepository.mockRejectedValueOnce(
      Object.assign(new Error('offline'), { code: 'github_unavailable' }),
    );
    const unavailable = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie },
      payload: { owner: 'octocat', name: 'repo' },
    });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json().error).toBe('github_unavailable');

    github.fetchPublicRepository.mockRejectedValueOnce(
      new GithubRepositoryError('private_repository', 'private'),
    );
    const privateRepo = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie },
      payload: { owner: 'octocat', name: 'private' },
    });
    expect(privateRepo.statusCode).toBe(503);
    expect(privateRepo.json().error).toBe('private_repository');

    const count = await db.query('SELECT count(*)::int AS count FROM runs');
    expect(count.rows[0].count).toBe(0);
  });

  it('возвращает ошибку сохранения, если база отклоняет запись разбора', async () => {
    const cookie = await login();
    const originalQuery = db.query.bind(db);
    const query = vi.spyOn(db, 'query');
    query.mockImplementation((sql, params) => {
      if (typeof sql === 'string' && sql.includes('INSERT INTO runs'))
        return Promise.reject(new Error('database unavailable'));
      return originalQuery(sql, params);
    });

    const response = await app.inject({
      method: 'POST',
      url: '/api/runs',
      headers: { cookie },
      payload: { owner: 'octocat', name: 'database-error' },
    });

    expect(response.statusCode).toBe(500);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO runs'),
      expect.any(Array),
    );
  });
});
