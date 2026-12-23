import { upsertRepository } from './repositories.js';

const DAY = 24 * 60 * 60 * 1000;
export const MAX_SPRINTS = 100;
const MAX_LENGTH = 366 * DAY;

const COLUMNS = 'id, name, start_at, end_at, branch';

const toSprint = (row) => ({
  id: Number(row.id),
  name: row.name,
  startAt: new Date(row.start_at).toISOString(),
  endAt: new Date(row.end_at).toISOString(),
  branch: row.branch,
});

/** Проверяет то, что не выразить JSON-схемой. Возвращает текст ошибки или null. */
export function sprintProblem({ name, startAt, endAt }) {
  if (!name.trim()) return 'Введите название спринта.';
  const start = Date.parse(startAt);
  const end = Date.parse(endAt);
  if (Number.isNaN(start) || Number.isNaN(end)) return 'Укажите даты спринта.';
  if (start >= end) return 'Спринт должен заканчиваться позже, чем начался.';
  if (end - start > MAX_LENGTH) return 'Спринт не может длиться больше года.';
  return null;
}

const values = ({ name, startAt, endAt, branch }) => [
  name.trim(),
  new Date(startAt).toISOString(),
  new Date(endAt).toISOString(),
  branch || null,
];

/** Репозиторий из базы по адресу. GitHub не различает регистр в owner/name. */
export async function findRepository(db, { owner, name }) {
  const { rows } = await db.query(
    `SELECT id FROM repositories
     WHERE LOWER(owner_login) = LOWER($1) AND LOWER(name) = LOWER($2)
     ORDER BY id DESC LIMIT 1`,
    [owner, name],
  );
  return rows[0] ? Number(rows[0].id) : null;
}

export async function saveRepository(db, metadata) {
  return Number((await upsertRepository(db, metadata)).id);
}

export async function listSprints(db, userId, repositoryId) {
  const { rows } = await db.query(
    `SELECT ${COLUMNS} FROM sprints
     WHERE user_id = $1 AND repository_id = $2
     ORDER BY start_at, id`,
    [userId, repositoryId],
  );
  return rows.map(toSprint);
}

/** Добавляет спринты одним запросом: либо сохраняются все, либо ни один. */
export async function createSprints(db, userId, repositoryId, sprints) {
  const params = [userId, repositoryId];
  const tuples = sprints.map((sprint) => {
    const from = params.length;
    params.push(...values(sprint));
    return `($1, $2, $${from + 1}, $${from + 2}, $${from + 3}, $${from + 4})`;
  });
  await db.query(
    `INSERT INTO sprints (user_id, repository_id, name, start_at, end_at, branch)
     VALUES ${tuples.join(', ')}`,
    params,
  );
}

/** Чужой спринт не меняем и не сообщаем, что он существует. */
export async function updateSprint(db, userId, id, sprint) {
  const { rows } = await db.query(
    `UPDATE sprints SET name = $3, start_at = $4, end_at = $5, branch = $6
     WHERE user_id = $1 AND id = $2
     RETURNING ${COLUMNS}`,
    [userId, id, ...values(sprint)],
  );
  return rows[0] ? toSprint(rows[0]) : null;
}

export async function deleteSprint(db, userId, id) {
  const { rows } = await db.query(
    'DELETE FROM sprints WHERE user_id = $1 AND id = $2 RETURNING id',
    [userId, id],
  );
  return rows.length > 0;
}
