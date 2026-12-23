import { request } from './request.js';

const FALLBACK = 'Не удалось сохранить или загрузить спринты.';
const repoUrl = ({ owner, name }) =>
  `/api/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/sprints`;
const body = ({ name, startAt, endAt, branch }) => ({ name, startAt, endAt, branch });

/** Спринты вошедшего пользователя: хранятся на сервере. */
export const serverSprints = {
  list: async (repo) => (await request(repoUrl(repo), {}, FALLBACK)).sprints,
  add: async (repo, sprints) =>
    (
      await request(
        repoUrl(repo),
        { method: 'POST', body: JSON.stringify({ sprints: sprints.map(body) }) },
        FALLBACK,
      )
    ).sprints,
  async change(repo, sprint) {
    await request(
      `/api/sprints/${sprint.id}`,
      { method: 'PUT', body: JSON.stringify(body(sprint)) },
      FALLBACK,
    );
    return serverSprints.list(repo);
  },
  async remove(repo, id) {
    await request(`/api/sprints/${id}`, { method: 'DELETE' }, FALLBACK);
    return serverSprints.list(repo);
  },
};

const KEY = 'gz:sprints';
const repoKey = ({ owner, name }) => `${owner}/${name}`.toLowerCase();

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function write(repo, sprints) {
  const all = readAll();
  const sorted = sprints.toSorted((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  if (sorted.length > 0) all[repoKey(repo)] = sorted;
  else delete all[repoKey(repo)];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    throw new Error('Браузер не дал сохранить спринты. Войдите, чтобы хранить их на сервере.');
  }
  return sorted;
}

/** Спринты гостя: хранятся в этом браузере, чтобы фильтр работал и без входа. */
export const localSprints = {
  async list(repo) {
    const list = readAll()[repoKey(repo)];
    return Array.isArray(list) ? list : [];
  },
  async add(repo, sprints) {
    const current = await localSprints.list(repo);
    const from = Math.max(0, ...current.map(({ id }) => id)) + 1;
    const added = sprints.map((sprint, index) => ({ ...body(sprint), id: from + index }));
    return write(repo, [...current, ...added]);
  },
  async change(repo, sprint) {
    const current = await localSprints.list(repo);
    return write(
      repo,
      current.map((item) => (item.id === sprint.id ? { ...body(sprint), id: item.id } : item)),
    );
  },
  async remove(repo, id) {
    const current = await localSprints.list(repo);
    return write(
      repo,
      current.filter((item) => item.id !== id),
    );
  },
};
