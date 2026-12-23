-- Токен GitHub хранится только в зашифрованном виде (AES-256-GCM, см. server/src/tokens.js).
CREATE TABLE IF NOT EXISTS github_tokens (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token_encrypted TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
