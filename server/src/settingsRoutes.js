import { getUserSettings, updateUserSettings, validSettingsPatch } from './userSettings.js';

export function registerSettingsRoutes(app, { db, currentUser }) {
  app.get('/api/settings', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    return getUserSettings(db, user.id);
  });

  app.patch('/api/settings', { bodyLimit: 3000000 }, async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    if (!validSettingsPatch(request.body))
      return reply.code(400).send({ error: 'invalid_settings' });
    return updateUserSettings(db, user.id, request.body);
  });

  app.delete('/api/settings/history', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    await db.query('DELETE FROM runs WHERE user_id = $1', [user.id]);
    return reply.code(204).send();
  });

  app.delete('/api/settings/account', async (request, reply) => {
    const user = await currentUser(request);
    if (!user) return reply.code(401).send({ error: 'unauthorized' });
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
    return reply.code(204).send();
  });
}
