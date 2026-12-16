async function request(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.message ?? 'Не удалось загрузить историю разборов.');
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
