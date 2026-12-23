import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { createDb, migrate } from '../src/db.js';
import { GithubApiError } from '../src/githubApi.js';
import { fakeGithubApi } from './fakeGithub.js';

const config = { sessionSecret: 'test-secret-test-secret-test-secret', secureCookies: false };
const databaseUrl = process.env.TEST_DATABASE_URL;
const SHA = 'a'.repeat(40);

let db;
let app;
let githubApi;
let cookie;

async function login() {
  const start = await app.inject('/api/auth/github');
  const state = new URL(start.headers.location).searchParams.get('state');
  const callback = await app.inject({
    method: 'POST',
    url: '/api/auth/github/callback',
    headers: { cookie: `gz_oauth_state=${start.cookies[0].value}` },
    payload: { code: 'c', state },
  });
  expect(callback.json().user.github_connected).toBe(true);
  return `gz_session=${callback.cookies.find((item) => item.name === 'gz_session').value}`;
}

const get = (url) => app.inject({ url, headers: { cookie } });

beforeEach(async () => {
  db = await createDb({ databaseUrl });
  if (databaseUrl) await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await migrate(db);
  githubApi = fakeGithubApi();
  const github = {
    authorizeUrl: (state) => `https://github.com/login/oauth/authorize?state=${state}`,
    exchangeCode: vi.fn().mockResolvedValue('user-token'),
    fetchProfile: vi.fn().mockResolvedValue({ githubId: 42, login: 'ada', avatarUrl: null }),
  };
  app = buildApp({ db, github, githubApi, config });
  cookie = await login();
});

afterEach(async () => {
  await app.close();
  await db.close();
});

describe('/api/github', () => {
  it('без входа ничего не запрашивает у GitHub', async () => {
    const response = await app.inject('/api/github/repos/team/app');
    expect(response.statusCode).toBe(401);
    expect(githubApi.rest).not.toHaveBeenCalled();
  });

  it('передаёт запросы страниц с токеном пользователя', async () => {
    expect((await get('/api/github/repos/team/app/commits?per_page=100')).json()).toEqual({
      path: '/repos/team/app/commits?per_page=100',
    });
    await get('/api/github/repos/team/app/branches');
    await get('/api/github/repos/team/app');
    await get(`/api/github/repos/team/app/commits/${SHA}`);
    await get('/api/github/rate_limit');
    expect(githubApi.rest.mock.calls).toEqual([
      ['user-token', '/repos/team/app/commits?per_page=100'],
      ['user-token', '/repos/team/app/branches'],
      ['user-token', '/repos/team/app'],
      ['user-token', `/repos/team/app/commits/${SHA}`],
      ['user-token', '/rate_limit'],
    ]);
  });

  it('не выпускает запрос за пределы репозитория', async () => {
    for (const url of [
      '/api/github/repos/team/%2e%2e',
      '/api/github/repos/te%2Fam/app',
      '/api/github/repos/team/app/commits/main',
      '/api/github/repos/team/app/commits?per_page=1000',
      '/api/github/repos/team/app/snapshot?since=yesterday',
      '/api/github/repos/team/app/snapshot?since=2026-99-99',
    ]) {
      expect((await get(url)).statusCode, url).toBeGreaterThanOrEqual(400);
    }
    expect(githubApi.rest).not.toHaveBeenCalled();
    expect(githubApi.graphql).not.toHaveBeenCalled();
  });

  it('снимок кэширует, а fresh=1 читает заново', async () => {
    const url = '/api/github/repos/team/app/snapshot';
    const [first] = await Promise.all([get(url), get(url)]);
    expect(first.statusCode).toBe(200);
    expect(first.json().branches).toHaveLength(2);
    const calls = githubApi.graphql.mock.calls.length;
    await get(url);
    expect(githubApi.graphql).toHaveBeenCalledTimes(calls);
    await get(`${url}?fresh=1`);
    expect(githubApi.graphql).toHaveBeenCalledTimes(calls * 2);
    await get(`${url}?since=2026-12-01`);
    expect(githubApi.graphql).toHaveBeenCalledTimes(calls * 3);
  });

  it('неудачный снимок не остаётся в кэше', async () => {
    const url = '/api/github/repos/team/app/snapshot';
    githubApi.graphql.mockRejectedValueOnce(new GithubApiError('rate_limit', 'лимит', 429));
    expect((await get(url)).json()).toEqual({ error: 'rate_limit', message: 'лимит' });
    expect((await get(url)).statusCode).toBe(200);
  });

  it('отдаёт файлы коммитов и проверяет список', async () => {
    const send = (shas) =>
      app.inject({
        method: 'POST',
        url: '/api/github/repos/team/app/commit-files',
        headers: { cookie },
        payload: { shas },
      });
    expect((await send([SHA])).json().files[SHA]).toHaveLength(1);
    expect((await send([])).statusCode).toBe(400);
    expect((await send(['main'])).statusCode).toBe(400);
  });

  it('после отзыва токена просит войти заново', async () => {
    githubApi.rest.mockRejectedValueOnce(new GithubApiError('github_token_missing', 'вход', 409));
    expect((await get('/api/github/repos/team/app')).statusCode).toBe(409);
    expect((await get('/api/auth/me')).json().github_connected).toBe(false);
    githubApi.rest.mockClear();
    expect((await get('/api/github/repos/team/app')).statusCode).toBe(409);
    expect(githubApi.rest).not.toHaveBeenCalled();
  });

  it('неожиданную ошибку не выдаёт за ошибку GitHub', async () => {
    githubApi.rest.mockRejectedValueOnce(new Error('boom'));
    expect((await get('/api/github/repos/team/app')).statusCode).toBe(500);
  });
});
