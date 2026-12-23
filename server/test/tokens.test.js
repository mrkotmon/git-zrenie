import { describe, expect, it } from 'vitest';
import { createCache } from '../src/cache.js';
import { createDb, migrate } from '../src/db.js';
import { createTokenVault, deleteToken, readToken, saveToken } from '../src/tokens.js';

const databaseUrl = process.env.TEST_DATABASE_URL;

describe('хранение токена GitHub', () => {
  it('расшифровывает токен только тем же секретом и для того же пользователя', () => {
    const vault = createTokenVault('secret-1');
    const encrypted = vault.encrypt('gho_token', 7);

    expect(encrypted).not.toContain('gho_token');
    expect(vault.encrypt('gho_token', 7)).not.toBe(encrypted);
    expect(vault.decrypt(encrypted, 7)).toBe('gho_token');
    expect(vault.decrypt(encrypted, 8)).toBeNull();
    expect(createTokenVault('secret-2').decrypt(encrypted, 7)).toBeNull();
    expect(vault.decrypt('мусор', 7)).toBeNull();
    expect(vault.decrypt(encrypted.replace('v1', 'v0'), 7)).toBeNull();
  });

  it('добавляет таблицу токенов в базу прошлой версии и не теряет данные', async () => {
    const db = await createDb({ databaseUrl });
    if (databaseUrl) await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await migrate(db);
    // Возвращаем базу к состоянию до патча: таблицы токенов и отметки о миграции нет.
    await db.exec('DROP TABLE github_tokens');
    await db.exec("DELETE FROM schema_migrations WHERE version = '002_github_tokens'");
    await db.query("INSERT INTO users (id, github_id, login) VALUES (1, 42, 'ada')");

    expect(await migrate(db)).toBe(false);
    const vault = createTokenVault('secret');
    await saveToken(db, vault, 1, 'first');
    await saveToken(db, vault, 1, 'second');
    expect(await readToken(db, vault, 1)).toBe('second');
    const { rows } = await db.query('SELECT token_encrypted FROM github_tokens');
    expect(rows).toHaveLength(1);
    expect(rows[0].token_encrypted).not.toContain('second');

    await deleteToken(db, 1);
    expect(await readToken(db, vault, 1)).toBeNull();
    expect(await migrate(db)).toBe(false);
    await db.close();
  });
});

describe('createCache', () => {
  it('забывает старые записи и не растёт бесконечно', () => {
    let time = 0;
    const cache = createCache({ max: 2, ttlMs: 10, now: () => time });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
    time = 11;
    expect(cache.get('c')).toBeUndefined();
    cache.set('d', 4);
    cache.delete('d');
    expect(cache.get('d')).toBeUndefined();
  });
});
