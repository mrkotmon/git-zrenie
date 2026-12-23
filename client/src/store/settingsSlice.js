import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { logoutUser } from './authSlice.js';
import { readInitialTheme, themeChanged } from './uiSlice.js';

export const COLOR_MODE_STORAGE_KEY = 'gz-color-mode';

function readInitialColorMode() {
  try {
    const saved = localStorage.getItem(COLOR_MODE_STORAGE_KEY);
    if (['dark', 'light', 'system'].includes(saved)) return saved;
  } catch {
    // Хранилище может быть недоступно.
  }
  return readInitialTheme() === 'paper' ? 'light' : 'dark';
}

export const SETTINGS_DEFAULTS = {
  display_name: null,
  custom_avatar_url: null,
  default_screen: 'graph',
  color_mode: 'dark',
  accent_color: 'red',
  graph_theme: 'graphite',
  node_style: 'spheres',
  graph_view: 'iso',
  graph_shadows: true,
  // Без подсказки граф трудно прочитать, а гость включить её в настройках не может.
  show_graph_legend: true,
};

async function settingsRequest(method, body) {
  const response = await fetch('/api/settings', {
    method,
    credentials: 'include',
    ...(body
      ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {}),
  });
  if (!response.ok) throw new Error('Не удалось сохранить или загрузить настройки');
  return response.json();
}

export const loadSettings = createAsyncThunk(
  'settings/load',
  async (_, { dispatch }) => {
    const settings = await settingsRequest('GET');
    dispatch(themeChanged(settings.graph_theme));
    return settings;
  },
  { condition: (_, { getState }) => ['idle', 'failed'].includes(getState().settings.status) },
);

const pendingWrites = new WeakMap();

export const updateSettings = createAsyncThunk(
  'settings/update',
  async (patch, { dispatch, getState }) => {
    const changes = patch.graph_theme
      ? { ...patch, color_mode: patch.graph_theme === 'paper' ? 'light' : 'dark' }
      : patch;
    dispatch(settingsPatched(changes));
    if (patch.graph_theme) dispatch(themeChanged(patch.graph_theme));
    if (!getState().auth.isAuthenticated) return;
    const previous = pendingWrites.get(dispatch) ?? Promise.resolve();
    const write = previous.catch(() => {}).then(() => settingsRequest('PATCH', changes));
    pendingWrites.set(dispatch, write);
    try {
      await write;
    } finally {
      if (pendingWrites.get(dispatch) === write) pendingWrites.delete(dispatch);
    }
  },
);

const initialState = { values: { ...SETTINGS_DEFAULTS }, status: 'idle', saving: 0, error: null };

const settingsSlice = createSlice({
  name: 'settings',
  initialState: () => ({
    ...initialState,
    values: { ...SETTINGS_DEFAULTS, color_mode: readInitialColorMode() },
  }),
  reducers: {
    settingsPatched(state, action) {
      Object.assign(state.values, action.payload);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loadSettings.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(loadSettings.fulfilled, (state, action) => {
        state.status = 'ready';
        state.values = { ...SETTINGS_DEFAULTS, ...action.payload };
      })
      .addCase(loadSettings.rejected, (state) => {
        state.status = 'failed';
        state.error = 'Не удалось загрузить настройки. Попробуйте ещё раз.';
      })
      .addCase(updateSettings.pending, (state) => {
        state.saving += 1;
        state.error = null;
      })
      .addCase(updateSettings.fulfilled, (state) => {
        state.saving -= 1;
      })
      .addCase(updateSettings.rejected, (state) => {
        state.saving -= 1;
        state.error = 'Не удалось сохранить изменения. Попробуйте ещё раз.';
      })
      .addCase(logoutUser.fulfilled, () => ({ ...initialState, values: { ...SETTINGS_DEFAULTS } }));
  },
});

export const { settingsPatched } = settingsSlice.actions;
export default settingsSlice.reducer;
