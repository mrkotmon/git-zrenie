import { test, expect } from '@playwright/test';

const commits = [
  {
    sha: 'a1b2c3d4e5f6',
    parents: [{ sha: 'f6' }],
    author: { login: 'ada' },
    commit: {
      message: 'Добавить граф\n\nПодробное описание',
      author: { name: 'Ada', date: '2026-11-03T10:00:00Z' },
    },
    html_url: 'https://github.com/acme/app/commit/a1b2c3d4e5f6',
  },
];

const branches = [
  { name: 'main', commit: { sha: 'a1b2c3d4e5f6' } },
  { name: 'feature/search', commit: { sha: 'b2c3d4e5f6a1' } },
];

const details = {
  stats: { additions: 10, deletions: 3 },
  files: [{ filename: 'README.md' }],
};

const branchDetails = {
  commit: { message: 'Поиск по ветке' },
  author: { login: 'ada' },
  html_url: 'https://github.com/acme/app/commit/b2c3d4e5f6a1',
  stats: { additions: 4, deletions: 1 },
  files: [{ filename: 'search.js' }],
};

const pulls = [
  {
    number: 7,
    state: 'closed',
    created_at: '2026-11-01T10:00:00Z',
    merged_at: '2026-11-02T10:00:00Z',
    head: { ref: 'feature/search', sha: 'b2c3d4e5f6a1' },
    base: { ref: 'main' },
  },
];

test('ссылка на репозиторий открывает граф с данными репозитория', async ({ page }) => {
  await page.route('https://api.github.com/rate_limit', (route) =>
    route.fulfill({ json: { resources: { core: { remaining: 50 } } } }),
  );
  await page.route('https://api.github.com/repos/acme/app**', async (route) => {
    const url = route.request().url();

    if (url.includes('/branches')) {
      return route.fulfill({ json: branches });
    }
    if (url.includes('/pulls')) {
      return route.fulfill({ json: pulls });
    }
    if (url.includes('/commits/') && !url.includes('/commits?')) {
      if (url.includes('b2c3d4e5f6a1')) {
        return route.fulfill({ json: branchDetails });
      }
      return route.fulfill({ json: details });
    }
    if (url.includes('/commits')) {
      return route.fulfill({ json: commits });
    }
    return route.fulfill({ json: { default_branch: 'main' } });
  });

  await page.goto('/');
  await page.getByLabel('Ссылка на репозиторий GitHub').fill('github.com/acme/app');
  await page.getByRole('button', { name: 'Разобрать' }).click();

  await expect(page).toHaveURL(/\/repo\/acme\/app\/graph$/);
  await expect(page.getByRole('heading', { name: 'Ветки' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'feature/search, Слита' })).toBeVisible();
  // Статус ветки посчитал Web Worker, а не основной поток.
  expect(page.workers().some((worker) => worker.url().includes('analysis.worker'))).toBe(true);
  await expect(page.getByRole('heading', { name: 'Выбранный коммит' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Добавить граф' })).toBeVisible();
  await expect(page.getByText('README.md')).toBeVisible();

  await page.getByRole('button', { name: 'feature/search, Слита' }).click();
  await expect(page.getByRole('heading', { name: 'Поиск по ветке' })).toBeVisible();
  await expect(page.getByText('search.js')).toBeVisible();
});
