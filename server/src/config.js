export function loadConfig(env = process.env) {
  return {
    port: Number(env.PORT ?? 3001),
    host: env.HOST ?? '127.0.0.1',
    githubClientId: env.GITHUB_CLIENT_ID ?? '',
    githubClientSecret: env.GITHUB_CLIENT_SECRET ?? '',
    // Куда GitHub вернёт пользователя после входа: страница /login клиента.
    oauthRedirectUri: env.OAUTH_REDIRECT_URI ?? 'http://localhost:5173/login',
    sessionSecret: env.SESSION_SECRET ?? '',
    // Если DATABASE_URL не задан, используем встроенный PostgreSQL (PGlite) в папке .data.
    databaseUrl: env.DATABASE_URL ?? '',
    dataDir: env.PGLITE_DIR ?? '.data/pglite',
    // Secure-cookie браузер отдаёт только по https. Для make run (http://localhost) отключаем.
    secureCookies: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production',
    // Папка собранного клиента. Пусто — сайт отдаёт Vite, сервер отвечает только на /api.
    staticDir: env.STATIC_DIR ?? '',
  };
}

/** Без ключей OAuth App сайт работает, но вход через GitHub недоступен. */
export function isLoginConfigured(config) {
  return Boolean(config.githubClientId && config.githubClientSecret);
}
