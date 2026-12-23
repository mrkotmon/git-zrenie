import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';

/**
 * Шифрование токенов GitHub. Ключ выводится из SESSION_SECRET, поэтому копия базы
 * без секрета сервера бесполезна. user_id входит в проверяемые данные: токен,
 * переставленный в строку другого пользователя, не расшифруется.
 */
export function createTokenVault(secret) {
  const key = Buffer.from(hkdfSync('sha256', secret, 'git-zrenie', 'github-token', 32));

  return {
    encrypt(token, userId) {
      const iv = randomBytes(12);
      const cipher = createCipheriv(ALGORITHM, key, iv);
      cipher.setAAD(Buffer.from(String(userId)));
      const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
      return [VERSION, iv, cipher.getAuthTag(), data]
        .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
        .join('.');
    },

    /** Возвращает null, если SESSION_SECRET сменили или запись повреждена: нужен новый вход. */
    decrypt(value, userId) {
      try {
        const [version, iv, tag, data] = value.split('.');
        if (version !== VERSION) return null;
        const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(iv, 'base64url'));
        decipher.setAAD(Buffer.from(String(userId)));
        decipher.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([
          decipher.update(Buffer.from(data, 'base64url')),
          decipher.final(),
        ]).toString('utf8');
      } catch {
        return null;
      }
    },
  };
}

export async function saveToken(db, vault, userId, token) {
  await db.query(
    `INSERT INTO github_tokens (user_id, token_encrypted)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE
       SET token_encrypted = EXCLUDED.token_encrypted, updated_at = NOW()`,
    [userId, vault.encrypt(token, userId)],
  );
}

export async function readToken(db, vault, userId) {
  const { rows } = await db.query('SELECT token_encrypted FROM github_tokens WHERE user_id = $1', [
    userId,
  ]);
  return rows[0] ? vault.decrypt(rows[0].token_encrypted, userId) : null;
}

export async function deleteToken(db, userId) {
  await db.query('DELETE FROM github_tokens WHERE user_id = $1', [userId]);
}
