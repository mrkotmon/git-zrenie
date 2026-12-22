import { test, expect } from '@playwright/test';

test('страница графа показывает окружение и canvas сцены', async ({ page }) => {
  await page.goto('/graph');

  await expect(page).toHaveTitle('Git Зрение');
  await expect(page.getByRole('heading', { name: 'Ветки' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Граф веток и коммитов 2.5D' })).toBeVisible();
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

test('граф вращается перетаскиванием мыши', async ({ page }) => {
  await page.goto('/graph');
  const hint = page.locator('.graph-toolbar__hint');
  await expect(hint).toContainText('поворот 324°, наклон 36°');

  const canvas = page.getByRole('img', { name: 'Граф веток и коммитов 2.5D' });
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 20, { steps: 4 });
  await page.mouse.up();

  await expect(hint).not.toContainText('поворот 324°, наклон 36°');
});

test('масштаб графа меняется колесиком мыши', async ({ page }) => {
  await page.goto('/graph');
  const hint = page.locator('.graph-toolbar__hint');
  await expect(hint).toContainText('масштаб 100%');

  const canvas = page.getByRole('img', { name: 'Граф веток и коммитов 2.5D' });
  await canvas.hover();
  await page.mouse.wheel(0, -120);

  await expect(hint).toContainText('масштаб 110%');
});
