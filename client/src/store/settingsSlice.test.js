import { afterEach, describe, expect, it, vi } from 'vitest';
import { createStore } from './store.js';
import { loadSettings, SETTINGS_DEFAULTS, updateSettings } from './settingsSlice.js';
import { signedInState } from '../test/renderWithStore.jsx';

afterEach(() => vi.unstubAllGlobals());

describe('Настройки пользователя', () => {
  it('загружает предпочтения и применяет стиль сцены', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ...SETTINGS_DEFAULTS, graph_theme: 'paper' }),
      }),
    );
    const store = createStore(signedInState);
    await store.dispatch(loadSettings());
    expect(store.getState().settings.status).toBe('ready');
    expect(store.getState().ui.theme).toBe('paper');
    await store.dispatch(loadSettings());
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('показывает ошибки загрузки и сохранения и позволяет повторить', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true, json: async () => SETTINGS_DEFAULTS })
      .mockResolvedValue({ ok: false });
    vi.stubGlobal('fetch', request);
    const store = createStore(signedInState);
    await store.dispatch(loadSettings());
    expect(store.getState().settings.status).toBe('failed');
    await store.dispatch(loadSettings());
    await store.dispatch(updateSettings({ accent_color: 'blue' }));
    expect(store.getState().settings.error).toMatch(/сохранить/);
    expect(store.getState().settings.saving).toBe(0);
    expect(store.getState().settings.values.accent_color).toBe('blue');
  });

  it('сохраняет изменения последовательно', async () => {
    let finish;
    const request = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue({ ok: true, json: async () => SETTINGS_DEFAULTS });
    vi.stubGlobal('fetch', request);
    const store = createStore(signedInState);
    const first = store.dispatch(updateSettings({ graph_view: 'top' }));
    const second = store.dispatch(updateSettings({ graph_view: 'side' }));
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    finish({ ok: true, json: async () => SETTINGS_DEFAULTS });
    await Promise.all([first, second]);
    expect(request).toHaveBeenCalledTimes(2);
    expect(store.getState().settings.values.graph_view).toBe('side');
  });
});
