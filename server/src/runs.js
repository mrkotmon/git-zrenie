export async function upsertRun(db, { userId, repositoryId }) {
  const { rows } = await db.query(
    `INSERT INTO runs (user_id, repository_id, completed_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (user_id, repository_id) DO UPDATE
       SET completed_at = NOW()
     RETURNING id, user_id, repository_id, period_start, period_end, ref_name,
       created_at, completed_at`,
    [userId, repositoryId],
  );
  return rows[0];
}

export async function listRuns(db, userId) {
  const { rows } = await db.query(
    `SELECT runs.id, runs.repository_id, runs.period_start, runs.period_end,
       runs.ref_name, runs.created_at, runs.completed_at,
       repositories.owner_login, repositories.name, repositories.url,
       repositories.default_branch
     FROM runs
     JOIN repositories ON repositories.id = runs.repository_id
     WHERE runs.user_id = $1
     ORDER BY runs.completed_at DESC NULLS LAST, runs.created_at DESC`,
    [userId],
  );
  return rows;
}

export async function deleteRun(db, userId, runId) {
  const { rows } = await db.query(
    'DELETE FROM runs WHERE user_id = $1 AND id = $2 RETURNING id',
    [userId, runId],
  );
  return rows.length > 0;
}
