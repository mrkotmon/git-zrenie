import { test, expect } from '@playwright/test';

test('страница графа показывает окружение и заглушку сцены', async ({ page }) => {
  await page.goto('/graph');

  await expect(page).toHaveTitle('Git Зрение');
  await expect(page.getByRole('heading', { name: 'Ветки' })).toBeVisible();
  await expect(page.getByText('Здесь будет граф веток и коммитов')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Выбранный коммит' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Спринт 8/ })).toBeVisible();
});

test('на странице графа переключается тема', async ({ page }) => {
  await page.goto('/graph');
  await page.getByRole('button', { name: 'Бумага' }).click();

  await expect(page.locator('.graph-page')).toHaveAttribute('data-theme', 'paper');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
  await expect(page.getByRole('button', { name: 'Бумага' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('выбранная тема сохраняется на других страницах', async ({ page }) => {
  await page.goto('/graph');
  await page.getByRole('button', { name: 'Бумага' }).click();

  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(241, 236, 227)');
});

test('на лендинге можно сменить тему кнопкой в шапке', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Сменить тему/ }).click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'paper');
});

test('кнопка «Попробовать» прокручивает к форме ввода ссылки', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Попробовать' }).click();

  await expect(page).toHaveURL(/#cta$/);
  await expect(page.getByLabel('Ссылка на репозиторий GitHub')).toBeInViewport();
});
