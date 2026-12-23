import { test, expect } from '@playwright/test';

const commit = (sha, message, date, parents = []) => ({
  sha,
  parents: parents.map((parent) => ({ sha: parent })),
  author: { login: 'ada' },
  commit: { message, author: { name: 'Ada', date }, committer: { date } },
});

test('гость создаёт спринт, фильтрует по нему граф и находит его после перезагрузки', async ({
  page,
}) => {
  await page.route('https://api.github.com/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/rate_limit')
      return route.fulfill({ json: { resources: { core: { remaining: 50 } } } });
    if (pathname.endsWith('/branches'))
      return route.fulfill({ json: [{ name: 'main', commit: { sha: 'c2' } }] });
    if (/\/(pulls|issues|releases)$/.test(pathname)) return route.fulfill({ json: [] });
    if (pathname.includes('/commits/'))
      return route.fulfill({ json: { stats: { additions: 1, deletions: 0 }, files: [] } });
    if (pathname.endsWith('/commits'))
      return route.fulfill({
        json: [
          commit('c2', 'Второй', '2026-11-20T10:00:00Z', ['c1']),
          commit('c1', 'Первый', '2026-11-03T10:00:00Z'),
        ],
      });
    return route.fulfill({ json: { default_branch: 'main', tree: [] } });
  });

  // Короткая запись owner/name работает и на главной.
  await page.goto('/');
  await page.getByLabel('Ссылка на репозиторий GitHub').fill('acme/app');
  await page.getByRole('button', { name: 'Разобрать' }).click();
  await expect(page).toHaveURL(/\/repo\/acme\/app\/graph$/);

  const search = page.getByRole('searchbox', { name: 'Поиск по коммитам' });
  await search.fill('первый');
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: 'Первый' })).toBeVisible();
  await search.press('Escape');

  await page.getByRole('button', { name: /Добавить спринт/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Спринты acme/app' });
  await dialog.getByLabel('Первый день').fill('2026-11-02');
  await dialog.getByLabel('Последний день').fill('2026-11-15');
  await dialog.getByRole('button', { name: 'Добавить спринт' }).click();
  // Выбор спринта в списке закрывает окно и включает фильтр.
  await dialog.getByRole('button', { name: /^Спринт 1/ }).click();

  const card = page.getByRole('button', { name: /Спринт 1.*02\.11–15\.11.*1 комм\./ });
  await expect(card).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/· спринт 1 ·/)).toBeVisible();

  await page.reload();
  await expect(card).toBeVisible();

  // Тот же спринт открывается на экране тимлида.
  await page.getByRole('link', { name: 'Тимлиду и скрам-мастеру' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Спринт 1' })).toBeVisible();
  const people = page.getByRole('region', { name: 'Участие в спринте' });
  await expect(people.getByText('ada')).toBeVisible();
});
