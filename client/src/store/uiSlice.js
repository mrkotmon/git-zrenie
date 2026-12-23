import { createSlice } from '@reduxjs/toolkit';
import { SNOW_STORAGE_KEY } from '../festive/season.js';
import { DEFAULT_THEME, THEME_IDS } from '../theme/theme.js';

export const THEME_STORAGE_KEY = 'gz-theme';

export function readInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return THEME_IDS.includes(saved) ? saved : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

function readInitialSnow() {
  try {
    return localStorage.getItem(SNOW_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

const uiSlice = createSlice({
  name: 'ui',
  initialState: { theme: readInitialTheme(), snow: readInitialSnow() },
  reducers: {
    snowToggled(state) {
      state.snow = !state.snow;
    },
    themeChanged(state, action) {
      if (THEME_IDS.includes(action.payload)) {
        state.theme = action.payload;
      }
    },
  },
});

export const { snowToggled, themeChanged } = uiSlice.actions;
export default uiSlice.reducer;
