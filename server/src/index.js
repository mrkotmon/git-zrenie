import { buildApp } from './app.js';
import { isLoginConfigured, loadConfig } from './config.js';
import { createDb, migrate } from './db.js';
import { createGithubClient } from './github.js';

const config = loadConfig();
if (!config.sessionSecret) {
  console.error('Не задан SESSION_SECRET. Скопируйте server/.env.example в server/.env.');
  process.exit(1);
}
const loginEnabled = isLoginConfigured(config);
if (!loginEnabled) {
  console.warn('Не заданы GITHUB_CLIENT_ID и GITHUB_CLIENT_SECRET: вход через GitHub отключён.');
}

const db = await createDb(config);
if (await migrate(db)) console.log('База создана по database/initialBd.sql');

const github = createGithubClient({
  clientId: config.githubClientId,
  clientSecret: config.githubClientSecret,
  redirectUri: config.oauthRedirectUri,
});

const app = buildApp({ db, github, config: { ...config, loginEnabled }, logger: true });

async function shutdown() {
  await app.close();
  await db.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: config.port, host: config.host });
