import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOALS, initAnalytics, reachGoal, resetAnalytics, trackPage } from './analytics.js';

afterEach(() => {
  resetAnalytics();
  delete window.ym;
  document.head.querySelectorAll('script[src*="mc.yandex.ru"]').forEach((s) => s.remove());
});

describe('analytics', () => {
  it('без номера счётчика ничего не подключает и не отправляет', () => {
    expect(initAnalytics('')).toBe(false);
    expect(initAnalytics('abc')).toBe(false);
    trackPage('https://site/');
    reachGoal(GOALS.REPO_SUBMIT);

    expect(window.ym).toBeUndefined();
    expect(document.querySelector('script[src*="mc.yandex.ru"]')).toBeNull();
  });

  it('подключает tag.js и инициализирует счётчик без автоматического просмотра', () => {
    expect(initAnalytics(' 12345 ')).toBe(true);

    expect(
      document.querySelector('script[src="https://mc.yandex.ru/metrika/tag.js"]'),
    ).not.toBeNull();
    const [args] = window.ym.a;
    expect([...args]).toEqual([12345, 'init', expect.objectContaining({ defer: true })]);
  });

  it('отправляет просмотр без параметров адреса', () => {
    window.ym = vi.fn();
    initAnalytics(7);

    trackPage('https://site/git-zrenie/login?code=secret&state=x#top');

    expect(window.ym).toHaveBeenLastCalledWith(7, 'hit', 'https://site/git-zrenie/login');
  });

  it('отправляет цель с параметрами', () => {
    window.ym = vi.fn();
    initAnalytics(7);

    reachGoal(GOALS.REPO_OPENED, { commits: 42 });

    expect(window.ym).toHaveBeenLastCalledWith(7, 'reachGoal', 'repo_opened', { commits: 42 });
  });
});
