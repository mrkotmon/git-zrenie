import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { createDb, migrate } from '../src/db.js';
import { GithubRepositoryError } from '../src/github.js';

const config = { sessionSecret: 'test-secret-test-secret-test-secret', secureCookies: false };
const databaseUrl = process.env.TEST_DATABASE_URL;
const URL_SPRINTS = '/api/repos/octocat/hello/sprints';

const sprint = (name, startAt, endAt, rest = {}) => ({
  name,
  startAt: `${startAt}T00:00:00.000Z`,
  endAt: `${endAt}T00:00:00.000Z`,
  ...rest,
});
const FIRST = sprint('Спринт 1', '2026-06-01', '2026-06-15');
const SECOND = sprint('Спринт 2', '2026-06-15', '2026-06-29', { branch: 'develop' });

let db;
let app;
let github;

beforeEach(async () => {
  db = await createDb({ databaseUrl });
  if (databaseUrl) await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(db);
  github = {
    authorizeUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
    exchangeCode: vi.fn().mockResolvedValue('token-123'),
    fetchProfile: vi.fn().mockResolvedValue({ githubId: 42, login: 'ada', avatarUrl: null }),
    fetchPublicRepository: vi.fn(async (owner, name) => ({
      githubId: 101,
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

async function login() {
  const start = await app.inject('/api/auth/github');
  const state = new URL(start.headers.location).searchParams.get('state');
  const value = start.cookies.find((cookie) => cookie.name === 'gz_oauth_state').value;
  const callback = await app.inject({
    method: 'POST',
    url: '/api/auth/github/callback',
    headers: { cookie: `gz_oauth_state=${value}` },
    payload: { code: 'code', state },
  });
  return `gz_session=${callback.cookies.find((cookie) => cookie.name === 'gz_session').value}`;
}

const call = (cookie, method, url, payload) =>
  app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });

describe('спринты', () => {
  it('сохраняет несколько спринтов сразу и отдаёт их по порядку', async () => {
    const cookie = await login();
    expect((await call(cookie, 'GET', URL_SPRINTS)).json()).toEqual({ sprints: [] });

    const created = await call(cookie, 'POST', URL_SPRINTS, { sprints: [SECOND, FIRST] });
    expect(created.statusCode).toBe(201);
    expect(created.json().sprints).toEqual([
      { id: expect.any(Number), ...FIRST, branch: null },
      { id: expect.any(Number), ...SECOND },
    ]);
    // Адрес репозитория в GitHub не зависит от регистра.
    const same = await call(cookie, 'GET', '/api/repos/OctoCat/Hello/sprints');
    expect(same.json()).toEqual(created.json());
    expect((await call(cookie, 'GET', '/api/repos/octocat/other/sprints')).json().sprints).toEqual(
      [],
    );
  });

  it('изменяет и удаляет спринт', async () => {
    const cookie = await login();
    const { sprints } = (await call(cookie, 'POST', URL_SPRINTS, { sprints: [FIRST] })).json();
    const url = `/api/sprints/${sprints[0].id}`;
    const changed = await call(cookie, 'PUT', url, { ...SECOND, name: '  Релиз  ' });
    expect(changed.json()).toEqual({ ...SECOND, id: sprints[0].id, name: 'Релиз' });
    expect((await call(cookie, 'DELETE', url)).statusCode).toBe(204);
    expect((await call(cookie, 'DELETE', url)).statusCode).toBe(404);
    expect((await call(cookie, 'PUT', url, FIRST)).statusCode).toBe(404);
  });

  it('не показывает и не отдаёт чужие спринты', async () => {
    const ada = await login();
    const { sprints } = (await call(ada, 'POST', URL_SPRINTS, { sprints: [FIRST] })).json();
    github.fetchProfile.mockResolvedValue({ githubId: 43, login: 'eve', avatarUrl: null });
    const eve = await login();
    const url = `/api/sprints/${sprints[0].id}`;
    expect((await call(eve, 'GET', URL_SPRINTS)).json().sprints).toEqual([]);
    expect((await call(eve, 'PUT', url, SECOND)).statusCode).toBe(404);
    expect((await call(eve, 'DELETE', url)).statusCode).toBe(404);
    expect((await call(ada, 'GET', URL_SPRINTS)).json().sprints).toHaveLength(1);
  });

  it.each([
    ['GET', URL_SPRINTS],
    ['POST', URL_SPRINTS, { sprints: [FIRST] }],
    ['PUT', '/api/sprints/1', FIRST],
    ['DELETE', '/api/sprints/1'],
  ])('без входа отвечает 401 на %s %s', async (method, url, payload) => {
    expect((await call(null, method, url, payload)).statusCode).toBe(401);
  });

  it.each([
    ['конец раньше начала', { ...FIRST, endAt: '2026-05-01T00:00:00Z' }, 'позже'],
    ['пустое название', { ...FIRST, name: '   ' }, 'название'],
    ['больше года', { ...FIRST, endAt: '2028-01-01T00:00:00Z' }, 'года'],
  ])('объясняет ошибку: %s', async (_name, body, text) => {
    const cookie = await login();
    const response = await call(cookie, 'POST', URL_SPRINTS, { sprints: [SECOND, body] });
    expect(response.statusCode).toBe(400);
    expect(response.json().message).toContain(text);
    // Ошибка в одном спринте не оставляет сохранённой половину списка.
    expect((await call(cookie, 'GET', URL_SPRINTS)).json().sprints).toEqual([]);
  });

  it('отклоняет лишние поля и неверный формат даты', async () => {
    const cookie = await login();
    const bad = await call(cookie, 'POST', URL_SPRINTS, {
      sprints: [{ ...FIRST, startAt: 'вчера' }],
    });
    expect(bad.statusCode).toBe(400);
    expect((await call(cookie, 'POST', URL_SPRINTS, { sprints: [] })).statusCode).toBe(400);
  });

  it('ограничивает число спринтов в репозитории', async () => {
    const cookie = await login();
    const many = Array.from({ length: 100 }, () => FIRST);
    expect((await call(cookie, 'POST', URL_SPRINTS, { sprints: many })).statusCode).toBe(201);
    const extra = await call(cookie, 'POST', URL_SPRINTS, { sprints: [SECOND] });
    expect(extra.json().message).toContain('не больше 100');
  });

  it('не создаёт спринты для несуществующего репозитория', async () => {
    const cookie = await login();
    github.fetchPublicRepository.mockRejectedValue(
      new GithubRepositoryError('repository_not_found', 'Репозиторий не найден'),
    );
    const response = await call(cookie, 'POST', URL_SPRINTS, { sprints: [FIRST] });
    expect(response.statusCode).toBe(404);
  });

  it('удаляет спринты вместе с аккаунтом', async () => {
    const cookie = await login();
    await call(cookie, 'POST', URL_SPRINTS, { sprints: [FIRST] });
    await call(cookie, 'DELETE', '/api/settings/account');
    const { rows } = await db.query('SELECT COUNT(*)::int AS count FROM sprints');
    expect(rows[0].count).toBe(0);
  });

  it('добавляет таблицу спринтов в базу прошлой версии', async () => {
    await db.exec('DROP TABLE sprints');
    await db.exec("DELETE FROM schema_migrations WHERE version = '004_sprints'");
    expect(await migrate(db)).toBe(false);
    const cookie = await login();
    const created = await call(cookie, 'POST', URL_SPRINTS, { sprints: [FIRST] });
    expect(created.statusCode).toBe(201);
  });
});
