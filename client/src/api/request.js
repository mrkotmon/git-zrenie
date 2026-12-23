/** Запрос к нашему серверу. Ошибка несёт code и status, а текст можно показать пользователю. */
export async function request(path, options = {}, fallback = 'Не удалось выполнить запрос.') {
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
    const error = new Error(body.message ?? fallback);
    error.code = body.error ?? 'request_failed';
    error.status = response.status;
    throw error;
  }
  return body;
}
