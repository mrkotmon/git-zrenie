import { configureStore } from '@reduxjs/toolkit';
import analysisReducer from './analysisSlice.js';
import authReducer from './authSlice.js';
import landingReducer from './landingSlice.js';
import repoReducer from './repoSlice.js';
import runsReducer from './runsSlice.js';
import uiReducer from './uiSlice.js';
import settingsReducer from './settingsSlice.js';

export function createStore(preloadedState) {
  return configureStore({
    reducer: {
      landing: landingReducer,
      auth: authReducer,
      repo: repoReducer,
      runs: runsReducer,
      ui: uiReducer,
      settings: settingsReducer,
      analysis: analysisReducer,
    },
    preloadedState,
  });
}

export const store = createStore();
