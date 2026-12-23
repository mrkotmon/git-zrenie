import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from './store.js';
import { logoutUser } from './authSlice.js';
import {
  addSprints,
  changeSprint,
  loadSprints,
  removeSprint,
  sprintSelected,
} from './sprintsSlice.js';
import { signedInState, signedOutState } from '../test/renderWithStore.jsx';

const repo = { owner: 'acme', name: 'app' };
const make = (name, month) => ({
  name,
  startAt: `2026-${month}-01T00:00:00.000Z`,
  endAt: `2026-${month}-15T00:00:00.000Z`,
  branch: null,
});
const FIRST = make('Первый', '05');
const SECOND = make('Второй', '06');

/** Маленький сервер спринтов в памяти. */
function fakeServer(list = [], { status } = {}) {
  let sprints = list;
  return vi.fn(async (url, { method = 'GET', body } = {}) => {
    if (status) return new Response('{}', { status });
    const id = Number(url.split('/').at(-1));
    if (method === 'POST') {
      const added = JSON.parse(body).sprints;
      sprints = [...sprints, ...added.map((item, i) => ({ ...item, id: 100 + i }))];
    }
    if (method === 'PUT')
      sprints = sprints.map((s) => (s.id === id ? { ...JSON.parse(body), id } : s));
    if (method === 'DELETE') sprints = sprints.filter((s) => s.id !== id);
    if (method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json({ sprints });
  });
}

const names = (store) => store.getState().sprints.items.map(({ name }) => name);

describe('sprintsSlice', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('гость хранит спринты в браузере, сервер не вызывается', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const store = createStore(signedOutState);
    await store.dispatch(loadSprints(repo));
    await store.dispatch(addSprints({ ...repo, sprints: [SECOND, FIRST] }));
    expect(names(store)).toEqual(['Первый', 'Второй']);
    const [first, second] = store.getState().sprints.items;
    expect(first.id).not.toBe(second.id);

    await store.dispatch(changeSprint({ ...repo, sprint: { ...first, name: 'Старт' } }));
    await store.dispatch(removeSprint({ ...repo, id: second.id }));

    const reopened = createStore(signedOutState);
    await reopened.dispatch(loadSprints({ owner: 'Acme', name: 'App' }));
    expect(names(reopened)).toEqual(['Старт']);
    await reopened.dispatch(loadSprints({ owner: 'acme', name: 'other' }));
    expect(names(reopened)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('вошедший хранит спринты на сервере', async () => {
    vi.stubGlobal('fetch', fakeServer([{ ...FIRST, id: 7 }]));
    const store = createStore(signedInState);
    await store.dispatch(loadSprints(repo));
    expect(names(store)).toEqual(['Первый']);
    await store.dispatch(changeSprint({ ...repo, sprint: { ...FIRST, id: 7, name: 'Старт' } }));
    await store.dispatch(addSprints({ ...repo, sprints: [SECOND] }));
    expect(names(store)).toEqual(['Старт', 'Второй']);
    await store.dispatch(removeSprint({ ...repo, id: 7 }));
    expect(names(store)).toEqual(['Второй']);
    expect(localStorage.getItem('gz:sprints')).toBeNull();
  });

  it('после входа переносит спринты гостя в аккаунт', async () => {
    const guest = createStore(signedOutState);
    await guest.dispatch(loadSprints(repo));
    await guest.dispatch(addSprints({ ...repo, sprints: [FIRST] }));

    vi.stubGlobal('fetch', fakeServer());
    const store = createStore(signedInState);
    await store.dispatch(loadSprints(repo));
    expect(names(store)).toEqual(['Первый']);
    expect(localStorage.getItem('gz:sprints')).toBe('{}');
  });

  it('сбрасывает выбор, когда выбранный спринт удалён', async () => {
    const store = createStore(signedOutState);
    await store.dispatch(loadSprints(repo));
    await store.dispatch(addSprints({ ...repo, sprints: [FIRST, SECOND] }));
    const [first, second] = store.getState().sprints.items;
    store.dispatch(sprintSelected(first.id));
    await store.dispatch(removeSprint({ ...repo, id: second.id }));
    expect(store.getState().sprints.selectedId).toBe(first.id);
    await store.dispatch(removeSprint({ ...repo, id: first.id }));
    expect(store.getState().sprints.selectedId).toBeNull();
  });

  it('объясняет, что сессия закончилась, и не теряет список', async () => {
    vi.stubGlobal('fetch', fakeServer([{ ...FIRST, id: 7 }]));
    const store = createStore(signedInState);
    await store.dispatch(loadSprints(repo));
    vi.stubGlobal('fetch', fakeServer([], { status: 401 }));
    await store.dispatch(addSprints({ ...repo, sprints: [SECOND] }));
    expect(store.getState().sprints.error.message).toContain('Войдите');
    expect(names(store)).toEqual(['Первый']);
    await store.dispatch(loadSprints(repo));
    expect(store.getState().sprints.status).toBe('failed');
  });

  it('переживает испорченное и недоступное хранилище', async () => {
    localStorage.setItem('gz:sprints', '{сломано');
    const store = createStore(signedOutState);
    await store.dispatch(loadSprints(repo));
    expect(names(store)).toEqual([]);
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    await store.dispatch(addSprints({ ...repo, sprints: [FIRST] }));
    expect(store.getState().sprints.error.message).toContain('Браузер не дал');
    setItem.mockRestore();
  });

  it('после выхода не показывает чужие спринты', async () => {
    vi.stubGlobal('fetch', fakeServer([{ ...FIRST, id: 7 }]));
    const store = createStore(signedInState);
    await store.dispatch(loadSprints(repo));
    store.dispatch({ type: logoutUser.fulfilled.type });
    expect(store.getState().sprints).toMatchObject({ items: [], selectedId: null, key: null });
  });
});
