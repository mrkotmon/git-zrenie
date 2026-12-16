import { describe, expect, it, vi } from 'vitest';
import { listRuns, upsertRun } from '../src/runs.js';

describe('runs database queries', () => {
  it('returns the upserted run for the user and repository', async () => {
    const run = { id: 4, user_id: 2, repository_id: 8, completed_at: new Date() };
    const db = { query: vi.fn().mockResolvedValue({ rows: [run] }) };

    await expect(upsertRun(db, { userId: 2, repositoryId: 8 })).resolves.toBe(run);
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('ON CONFLICT (user_id, repository_id)'),
      [2, 8],
    );
  });

  it('returns the current user runs joined with repository details', async () => {
    const rows = [{ id: 4, owner_login: 'octocat', name: 'hello-world' }];
    const db = { query: vi.fn().mockResolvedValue({ rows }) };

    await expect(listRuns(db, 2)).resolves.toBe(rows);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('WHERE runs.user_id = $1'), [2]);
  });
});
