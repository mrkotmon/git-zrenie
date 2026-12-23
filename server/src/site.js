import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';

/** Отдаёт собранный клиент. Адреса вроде /repo/acme/app/graph разбирает React Router. */
export function registerSite(app, dir) {
  app.register(fastifyStatic, {
    root: resolve(dir),
    // index.html перечитываем всегда, а у файлов Vite в имени хеш: их можно хранить вечно.
    cacheControl: false,
    setHeaders(reply, path) {
      const hashed = /[\\/]assets[\\/]/.test(path);
      reply.header('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });

  app.setNotFoundHandler((request, reply) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const isPage =
      request.method === 'GET' &&
      pathname !== '/api' &&
      !pathname.startsWith('/api/') &&
      !pathname.startsWith('/assets/');
    if (isPage) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'not_found' });
  });
}
