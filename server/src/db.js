import { mkdir, readFile, readdir } from 'node:fs/promises';

const SCHEMA_FILE = new URL('../../database/initialBd.sql', import.meta.url);
const MIGRATIONS_DIR = new URL('../../database/migrations/', import.meta.url);

/**
 * Подключение к PostgreSQL. С DATABASE_URL — обычный сервер (например, из Docker),
 * без него — PGlite: тот же PostgreSQL, но внутри процесса Node, ставить ничего не нужно.
 * Наружу отдаём одинаковый интерфейс: query(sql, params) → { rows }, exec(sql), close().
 */
export async function createDb({ databaseUrl, dataDir } = {}) {
  if (databaseUrl) {
    const { default: pg } = await import('pg');
    // BIGINT драйвер отдаёт строкой, а PGlite — числом. Наши id далеки от предела точности.
    pg.types.setTypeParser(pg.types.builtins.INT8, Number);
    const pool = new pg.Pool({ connectionString: databaseUrl });
    // Без обработчика перезапуск базы завершил бы и сервер. Пул сам откроет новое соединение.
    pool.on('error', (error) => console.error('Соединение с базой прервано:', error.message));
    return {
      query: (sql, params) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      close: () => pool.end(),
    };
  }

  const { PGlite } = await import('@electric-sql/pglite');
  // PGlite не создаёт родительские папки сам; без dataDir база живёт в памяти (тесты).
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;
  return {
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
  };
}

/**
 * Создаёт таблицы из database/initialBd.sql, если базы ещё нет, иначе применяет новые файлы
 * из database/migrations по порядку имён. initialBd.sql всегда описывает последнюю схему,
 * поэтому для новой базы все миграции сразу отмечаются применёнными.
 * Возвращает true, если база создана с нуля.
 */
export async function migrate(db) {
  const { rows } = await db.query("SELECT to_regclass('public.users') AS name");
  const created = !rows[0].name;
  if (created) await db.exec(await readFile(SCHEMA_FILE, 'utf8'));

  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const { rows: appliedRows } = await db.query('SELECT version FROM schema_migrations');
  const applied = new Set(appliedRows.map((row) => row.version));
  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => file.endsWith('.sql')).sort();

  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.has(version)) continue;
    if (!created) await db.exec(await readFile(new URL(file, MIGRATIONS_DIR), 'utf8'));
    await db.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
  }
  return created;
}
