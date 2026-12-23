import { describe, expect, it } from 'vitest';
import { isLoginConfigured, loadConfig } from '../src/config.js';

describe('config', () => {
  it('берёт значения по умолчанию для локального запуска', () => {
    const config = loadConfig({});
    expect(config).toMatchObject({
      port: 3001,
      oauthRedirectUri: 'http://localhost:5173/login',
      databaseUrl: '',
      secureCookies: false,
    });
  });

  it('включает вход, только если заданы оба ключа OAuth App', () => {
    expect(isLoginConfigured(loadConfig({ GITHUB_CLIENT_ID: 'x' }))).toBe(false);
    expect(
      isLoginConfigured(loadConfig({ GITHUB_CLIENT_ID: 'x', GITHUB_CLIENT_SECRET: 'y' })),
    ).toBe(true);
  });

  it('в production требует https для cookie, но make run может это отключить', () => {
    const secure = (env) => loadConfig(env).secureCookies;
    expect(secure({ NODE_ENV: 'production' })).toBe(true);
    expect(secure({ NODE_ENV: 'production', COOKIE_SECURE: 'false' })).toBe(false);
    expect(secure({ COOKIE_SECURE: 'true' })).toBe(true);
  });
});
