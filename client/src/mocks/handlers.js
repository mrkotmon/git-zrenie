import { http, HttpResponse } from 'msw';

let sprints = [];
let lastSprintId = 0;

/**
 * MSW моки авторизации. Позволяют разрабатывать фронт на React без запущенного бэкенда.
 * Бэкенд позже заменит эти заглушки на реальные запросы к PostgreSQL (таблица users).
 */
export const handlers = [
  // GitHub OAuth старт — в реальности браузер уйдёт на github.com, здесь просто заглушка
  http.get('/api/auth/github', () => {
    return new HttpResponse(null, {
      status: 302,
      headers: {
        Location: 'https://github.com/login/oauth/authorize',
      },
    });
  }),

  // Обмен кода на пользователя — бэкенд пишет в таблицу `users` (github_id, login, avatar_url)
  http.post('/api/auth/github/callback', async ({ request }) => {
    const body = await request.json().catch(() => ({}));
    const { code, state } = body;

    if (!code || !state) {
      return HttpResponse.json({ error: 'code and state are required' }, { status: 400 });
    }

    // Заглушка: как будто бэкенд нашёл/создал пользователя в БД
    return HttpResponse.json({
      user: {
        id: 1,
        github_id: 12345678,
        login: 'demo-user',
        avatar_url: 'https://avatars.githubusercontent.com/u/12345678?v=4',
        created_at: new Date().toISOString(),
      },
    });
  }),

  // Проверка сессии — бэкенд отдаёт текущего пользователя из БД
  http.get('/api/auth/me', () => {
    return HttpResponse.json({
      id: 1,
      github_id: 12345678,
      login: 'demo-user',
      avatar_url: 'https://avatars.githubusercontent.com/u/12345678?v=4',
    });
  }),

  // Выход
  http.post('/api/auth/logout', () => {
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('/api/runs', () => HttpResponse.json({ runs: [] })),

  http.post('/api/runs', async ({ request }) => {
    const { owner, name } = await request.json();
    return HttpResponse.json({
      id: 1,
      repository: { owner_login: owner, name, url: `https://github.com/${owner}/${name}` },
    });
  }),

  // Спринты живут в памяти, пока открыта страница.
  http.get('/api/repos/:owner/:name/sprints', () => HttpResponse.json({ sprints })),

  http.post('/api/repos/:owner/:name/sprints', async ({ request }) => {
    const body = await request.json();
    for (const sprint of body.sprints) sprints.push({ ...sprint, id: ++lastSprintId });
    sprints.sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
    return HttpResponse.json({ sprints }, { status: 201 });
  }),

  http.put('/api/sprints/:id', async ({ request, params }) => {
    const sprint = sprints.find(({ id }) => id === Number(params.id));
    if (!sprint) return HttpResponse.json({ error: 'sprint_not_found' }, { status: 404 });
    return HttpResponse.json(Object.assign(sprint, await request.json()));
  }),

  http.delete('/api/sprints/:id', ({ params }) => {
    sprints = sprints.filter(({ id }) => id !== Number(params.id));
    return new HttpResponse(null, { status: 204 });
  }),
];
