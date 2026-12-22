import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteRun, fetchRuns, saveRun } from './runs.js';

afterEach(() => vi.unstubAllGlobals());

describe('runs API', () => {
  it('deletes a run without declaring a JSON body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      json: () => Promise.reject(new Error('empty body')),
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(deleteRun(1)).resolves.toEqual({});
    expect(fetchMock).toHaveBeenCalledWith('/api/runs/1', {
      method: 'DELETE',
      credentials: 'include',
      headers: {},
    });
  });

  it('requests run history with session credentials', async () => {
    const body = { runs: [{ id: 1 }] };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(body) });
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchRuns()).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/runs',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('posts the selected repository', async () => {
    const result = { id: 2 };
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(result) });
    vi.stubGlobal('fetch', fetchMock);
    const repository = { owner: 'octocat', name: 'hello-world' };

    await expect(saveRun(repository)).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/runs',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(repository),
        credentials: 'include',
      }),
    );
  });

  it('converts a server error response into a coded error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        json: () => Promise.resolve({ error: 'github_unavailable', message: 'GitHub offline' }),
      }),
    );

    await expect(fetchRuns()).rejects.toMatchObject({
      code: 'github_unavailable',
      status: 503,
      message: 'GitHub offline',
    });
  });

  it('uses fallback error text when the error body is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: () => Promise.reject(new Error('invalid json')),
      }),
    );

    await expect(fetchRuns()).rejects.toMatchObject({
      code: 'request_failed',
      status: 500,
      message: 'Не удалось выполнить запрос к истории разборов.',
    });
  });
});
