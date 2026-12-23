import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';

describe('собранный сайт', () => {
  let app;
  let dir;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'gz-site-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'), '<div id="root"></div>');
    await writeFile(join(dir, 'assets', 'app-1a2b.js'), 'export {}');
    app = buildApp({
      db: {},
      github: {},
      config: {
        sessionSecret: 'test-secret-test-secret-test-secret',
        secureCookies: false,
        loginEnabled: false,
        staticDir: dir,
      },
    });
  });
  afterAll(async () => {
    await app.close();
    await rm(dir, { recursive: true });
  });

  it.each(['/', '/login?code=1', '/repo/acme/my.app/graph'])(
    'отдаёт страницу по %s',
    async (url) => {
      const response = await app.inject(url);
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain('id="root"');
      expect(response.headers['cache-control']).toBe('no-cache');
    },
  );

  it('разрешает долго хранить файлы с хешем в имени', async () => {
    const response = await app.inject('/assets/app-1a2b.js');
    expect(response.headers['cache-control']).toContain('immutable');
  });

  it.each(['/api/unknown', '/assets/old.js'])('не подменяет страницей %s', async (url) => {
    const response = await app.inject(url);
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: 'not_found' });
  });

  it('не выдаёт файлы вне папки сайта', async () => {
    const response = await app.inject('/..%2f..%2fetc%2fpasswd');
    expect(response.body).not.toContain('root:');
  });

  it('без ключей OAuth возвращает на страницу входа с объяснением', async () => {
    const response = await app.inject('/api/auth/github');
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe('/login?error=not_configured');
  });
});
