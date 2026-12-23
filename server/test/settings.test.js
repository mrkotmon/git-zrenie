import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify from 'fastify';
import { createDb, migrate } from '../src/db.js';
import { registerSettingsRoutes } from '../src/settingsRoutes.js';
import { validSettingsPatch } from '../src/userSettings.js';

describe('Настройки пользователя', () => {
  let db;
  let app;
  let signedIn = true;

  beforeAll(async () => {
    db = await createDb();
    await migrate(db);
    await db.query('INSERT INTO users (github_id, login) VALUES ($1, $2)', [1, 'ada']);
    app = Fastify();
    registerSettingsRoutes(app, { db, currentUser: async () => (signedIn ? { id: 1 } : null) });
  });
  afterAll(async () => {
    await app?.close();
    await db?.close();
  });

  it('возвращает значения по умолчанию и сохраняет отдельные поля', async () => {
    expect((await app.inject('/api/settings')).json().graph_theme).toBe('graphite');
    const result = await app.inject({
      method: 'PATCH',
      url: '/api/settings',
      payload: { display_name: 'Ада', graph_view: 'top' },
    });
    expect(result.json()).toMatchObject({ display_name: 'Ада', graph_view: 'top' });
    const next = await app.inject({
      method: 'PATCH',
      url: '/api/settings',
      payload: { graph_shadows: false },
    });
    expect(next.json()).toMatchObject({ display_name: 'Ада', graph_shadows: false });
  });

  it('отклоняет неизвестные значения', async () => {
    expect(validSettingsPatch({ display_name: '' })).toBe(false);
    expect(validSettingsPatch({ custom_avatar_url: 'bad' })).toBe(false);
    expect(validSettingsPatch({ custom_avatar_url: 'data:image/png;base64,eA==' })).toBe(true);
    expect(
      (await app.inject({ method: 'PATCH', url: '/api/settings', payload: { graph_view: 'bad' } }))
        .statusCode,
    ).toBe(400);
  });

  it('очищает историю и удаляет аккаунт', async () => {
    expect((await app.inject({ method: 'DELETE', url: '/api/settings/history' })).statusCode).toBe(
      204,
    );
    expect((await app.inject({ method: 'DELETE', url: '/api/settings/account' })).statusCode).toBe(
      204,
    );
  });

  it('требует вход для операций', async () => {
    signedIn = false;
    for (const [method, url] of [
      ['GET', '/api/settings'],
      ['PATCH', '/api/settings'],
      ['DELETE', '/api/settings/history'],
      ['DELETE', '/api/settings/account'],
    ]) {
      expect(
        (await app.inject({ method, url, ...(method === 'PATCH' ? { payload: {} } : {}) }))
          .statusCode,
      ).toBe(401);
    }
  });
});
