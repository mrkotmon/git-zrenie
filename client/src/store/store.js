import { configureStore } from '@reduxjs/toolkit';
import landingReducer from './landingSlice.js';
import authReducer from './authSlice.js';
import repoReducer from './repoSlice.js';
import runsReducer from './runsSlice.js';

export function createStore(preloadedState) {
  return configureStore({
    reducer: {
      landing: landingReducer,
      auth: authReducer,
      repo: repoReducer,
      runs: runsReducer,
    },
    preloadedState,
  });
}

export const store = createStore();
