import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  githubFetch,
  isGithubViaServer,
  setGithubViaServer,
  waitForSession,
} from './githubTransport.js';

const answer = (status) => ({ status, ok: status < 300 });

describe('githubFetch', () => {
  afterEach(() => {
    setGithubViaServer(false);
    vi.useRealTimers();
  });

  it('без входа идёт напрямую в GitHub', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(answer(200));
    await githubFetch('/rate_limit', { fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.github.com/rate_limit');
  });

  it('после входа идёт через сервер с cookie и без заголовков GitHub', async () => {
    setGithubViaServer(true);
    const fetchImpl = vi.fn().mockResolvedValue(answer(200));
    await githubFetch('/repos/team/app', { fetchImpl });
    expect(fetchImpl.mock.calls[0]).toEqual([
      '/api/github/repos/team/app',
      { method: 'GET', credentials: 'include', signal: undefined },
    ]);
  });

  it.each([401, 409])('при ответе сервера %i переключается на прямой путь', async (status) => {
    setGithubViaServer(true);
    const fetchImpl = vi.fn().mockResolvedValueOnce(answer(status)).mockResolvedValue(answer(200));
    expect((await githubFetch('/repos/team/app', { fetchImpl })).status).toBe(200);
    expect(fetchImpl.mock.calls[1][0]).toBe('https://api.github.com/repos/team/app');
    expect(isGithubViaServer()).toBe(false);
  });

  it('ждёт проверки сессии, чтобы первый запрос ушёл с токеном', async () => {
    waitForSession();
    const fetchImpl = vi.fn().mockResolvedValue(answer(200));
    const request = githubFetch('/repos/team/app', { fetchImpl });
    await Promise.resolve();
    expect(fetchImpl).not.toHaveBeenCalled();
    setGithubViaServer(true);
    await request;
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/github/repos/team/app');
  });

  it('не ждёт молчащий сервер дольше отведённого', async () => {
    vi.useFakeTimers();
    waitForSession(100);
    const fetchImpl = vi.fn().mockResolvedValue(answer(200));
    const request = githubFetch('/x', { fetchImpl });
    await vi.advanceTimersByTimeAsync(100);
    await request;
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.github.com/x');
  });

  it('отменённый во время ожидания запрос не отправляет', async () => {
    waitForSession();
    const controller = new AbortController();
    const fetchImpl = vi.fn();
    const request = githubFetch('/x', { signal: controller.signal, fetchImpl });
    controller.abort();
    setGithubViaServer(false);
    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
