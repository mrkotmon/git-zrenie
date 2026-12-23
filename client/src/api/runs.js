import { request as ask } from './request.js';

const request = (path, options) =>
  ask(path, options, 'Не удалось выполнить запрос к истории разборов.');

export function fetchRuns() {
  return request('/api/runs');
}

export function saveRun({ owner, name }) {
  return request('/api/runs', {
    method: 'POST',
    body: JSON.stringify({ owner, name }),
  });
}

export function deleteRun(id) {
  return request(`/api/runs/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
