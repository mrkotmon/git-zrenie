import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { localSprints, serverSprints } from '../api/sprints.js';
import { logoutUser } from './authSlice.js';

const keyOf = ({ owner, name }) => `${owner}/${name}`.toLowerCase();

/** Вошедший хранит спринты на сервере, гость — в браузере. */
const isServer = (getState) => getState().auth.isAuthenticated;

function sprintsThunk(type, run) {
  return createAsyncThunk(type, async (arg, { getState, rejectWithValue }) => {
    const onServer = isServer(getState);
    try {
      return await run(onServer ? serverSprints : localSprints, arg, onServer);
    } catch (error) {
      const message =
        error.status === 401 ? 'Сессия закончилась. Войдите через GitHub ещё раз.' : error.message;
      return rejectWithValue({ code: error.code ?? 'unknown', message });
    }
  });
}

/** Спринты, созданные до входа, переносим в аккаунт, если там для репозитория ещё пусто. */
async function moveToServer(repo) {
  const guest = await localSprints.list(repo);
  if (guest.length === 0) return [];
  const saved = await serverSprints.add(repo, guest);
  for (const { id } of guest) await localSprints.remove(repo, id);
  return saved;
}

/** Все действия принимают { owner, name } репозитория и возвращают его новый список спринтов. */
export const loadSprints = sprintsThunk('sprints/load', async (storage, repo, onServer) => {
  const list = await storage.list(repo);
  return list.length === 0 && onServer ? moveToServer(repo) : list;
});
export const addSprints = sprintsThunk('sprints/add', (storage, { sprints, ...repo }) =>
  storage.add(repo, sprints),
);
export const changeSprint = sprintsThunk('sprints/change', (storage, { sprint, ...repo }) =>
  storage.change(repo, sprint),
);
export const removeSprint = sprintsThunk('sprints/remove', (storage, { id, ...repo }) =>
  storage.remove(repo, id),
);

const initialState = {
  key: null,
  items: [],
  status: 'idle',
  saving: false,
  error: null,
  // Общий для графа и экрана тимлида; null — все спринты.
  selectedId: null,
};

const sprintsSlice = createSlice({
  name: 'sprints',
  initialState,
  reducers: {
    sprintSelected(state, { payload }) {
      state.selectedId = payload;
    },
  },
  extraReducers: (builder) => {
    const accept = (state, { payload, meta }) => {
      if (state.key !== keyOf(meta.arg)) return;
      state.items = payload;
      state.saving = false;
      if (!payload.some(({ id }) => id === state.selectedId)) state.selectedId = null;
    };
    const fail = (state, { payload, meta }) => {
      if (state.key !== keyOf(meta.arg)) return;
      state.saving = false;
      state.error = payload;
    };

    builder
      .addCase(loadSprints.pending, (state, { meta }) => {
        const key = keyOf(meta.arg);
        const same = state.key === key;
        return {
          ...(same ? state : initialState),
          key,
          status: 'loading',
          error: null,
        };
      })
      .addCase(loadSprints.fulfilled, (state, action) => {
        accept(state, action);
        if (state.key === keyOf(action.meta.arg)) state.status = 'succeeded';
      })
      .addCase(loadSprints.rejected, (state, action) => {
        fail(state, action);
        if (state.key === keyOf(action.meta.arg)) state.status = 'failed';
      })
      .addCase(logoutUser.fulfilled, () => initialState);

    for (const thunk of [addSprints, changeSprint, removeSprint]) {
      builder
        .addCase(thunk.pending, (state) => {
          state.saving = true;
          state.error = null;
        })
        .addCase(thunk.fulfilled, accept)
        .addCase(thunk.rejected, fail);
    }
  },
});

export const { sprintSelected } = sprintsSlice.actions;
export default sprintsSlice.reducer;
