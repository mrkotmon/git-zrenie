async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: {
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw Object.assign(new Error('Нет связи с сервером.'), { code: 'network' });
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message ?? 'Не удалось выполнить запрос к истории разборов.');
    error.code = body.error ?? 'request_failed';
    error.status = response.status;
    throw error;
  }
  return body;
}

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
