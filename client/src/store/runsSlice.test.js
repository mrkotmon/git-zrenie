import { afterEach, describe, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { deleteRun as deleteRunApi, fetchRuns, saveRun } from '../api/runs.js';
import runsReducer, { clearSaveError, deleteRun, loadRuns, registerRun } from './runsSlice.js';

vi.mock('../api/runs.js', () => ({ fetchRuns: vi.fn(), saveRun: vi.fn(), deleteRun: vi.fn() }));

afterEach(() => vi.clearAllMocks());

function createRunsStore() {
  return configureStore({ reducer: { runs: runsReducer } });
}

describe('runsSlice', () => {
  it('удаляет запись только после успешного ответа', async () => {
    const store = createRunsStore();
    store.dispatch(loadRuns.fulfilled([{ id: 1 }, { id: 2 }], 'request-id'));
    vi.mocked(deleteRunApi).mockRejectedValueOnce(new Error('offline'));
    await store.dispatch(deleteRun(1));
    expect(store.getState().runs.items).toHaveLength(2);
    expect(store.getState().runs.error).toMatchObject({ message: 'offline' });
    vi.mocked(deleteRunApi).mockResolvedValueOnce({});
    await store.dispatch(deleteRun(1));
    expect(store.getState().runs.items).toEqual([{ id: 2 }]);
    expect(store.getState().runs.error).toBeNull();
  });

  it('loads server history and updates the loading state', async () => {
    const runs = [{ id: 1, owner_login: 'octocat', name: 'hello-world' }];
    vi.mocked(fetchRuns).mockResolvedValue({ runs });
    const store = createRunsStore();

    const request = store.dispatch(loadRuns());
    expect(store.getState().runs.status).toBe('loading');
    await request;

    expect(store.getState().runs).toMatchObject({ items: runs, status: 'succeeded', error: null });
  });

  it('keeps API error details when history loading fails', async () => {
    vi.mocked(fetchRuns).mockRejectedValue(
      Object.assign(new Error('offline'), { code: 'network' }),
    );
    const store = createRunsStore();

    await store.dispatch(loadRuns());

    expect(store.getState().runs).toMatchObject({
      status: 'failed',
      error: { code: 'network', message: 'offline' },
    });
  });

  it('uses fallback error information for an unexpected rejected load action', () => {
    const state = runsReducer(undefined, loadRuns.rejected(new Error('unexpected'), 'request-id'));

    expect(state).toMatchObject({
      status: 'failed',
      error: { code: 'request_failed', message: 'Не удалось загрузить историю.' },
    });
  });

  it('clears the save error after a successful registration', async () => {
    vi.mocked(saveRun).mockResolvedValue({ id: 3 });
    const store = createRunsStore();
    store.dispatch({
      type: 'runs/register/rejected',
      payload: { code: 'offline', message: 'offline' },
    });

    await store.dispatch(registerRun({ owner: 'octocat', name: 'hello-world' }));

    expect(saveRun).toHaveBeenCalledWith({ owner: 'octocat', name: 'hello-world' });
    expect(store.getState().runs.saveError).toBeNull();
  });

  it('stores registration errors and can clear them', async () => {
    vi.mocked(saveRun).mockRejectedValue(new Error('unavailable'));
    const store = createRunsStore();

    await store.dispatch(registerRun({ owner: 'octocat', name: 'hello-world' }));

    expect(store.getState().runs.saveError).toEqual({
      code: 'request_failed',
      message: 'unavailable',
    });
    store.dispatch(clearSaveError());
    expect(store.getState().runs.saveError).toBeNull();
  });

  it('uses a fallback message for an unexpected rejected registration action', () => {
    const state = runsReducer(
      undefined,
      registerRun.rejected(new Error('unexpected'), 'request-id'),
    );

    expect(state.saveError).toEqual({
      code: 'request_failed',
      message: 'Не удалось сохранить разбор.',
    });
  });
});
