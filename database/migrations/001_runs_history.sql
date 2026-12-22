CREATE UNIQUE INDEX IF NOT EXISTS runs_user_repository_unique_idx
    ON runs (user_id, repository_id);

CREATE INDEX IF NOT EXISTS runs_user_completed_idx
    ON runs (user_id, completed_at DESC);
