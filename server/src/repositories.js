export async function upsertRepository(db, repository) {
  const { rows } = await db.query(
    `INSERT INTO repositories
       (github_id, owner_login, name, url, is_private, default_branch, github_created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (github_id) DO UPDATE SET
       owner_login = EXCLUDED.owner_login,
       name = EXCLUDED.name,
       url = EXCLUDED.url,
       is_private = EXCLUDED.is_private,
       default_branch = EXCLUDED.default_branch,
       github_created_at = EXCLUDED.github_created_at
     RETURNING id, github_id, owner_login, name, url, is_private, default_branch,
       github_created_at, created_at`,
    [
      repository.githubId,
      repository.ownerLogin,
      repository.name,
      repository.url,
      repository.isPrivate,
      repository.defaultBranch,
      repository.githubCreatedAt,
    ],
  );
  return rows[0];
}
