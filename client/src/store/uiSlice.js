import { createSlice } from '@reduxjs/toolkit';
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

const uiSlice = createSlice({
  name: 'ui',
  initialState: { theme: readInitialTheme() },
  reducers: {
    themeChanged(state, action) {
      if (THEME_IDS.includes(action.payload)) {
        state.theme = action.payload;
      }
    },
  },
});

export const { themeChanged } = uiSlice.actions;
export default uiSlice.reducer;
