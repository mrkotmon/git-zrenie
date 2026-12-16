import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from '../store/store.js';
import { themeChanged, THEME_STORAGE_KEY } from '../store/uiSlice.js';
import ThemeRoot from './ThemeRoot.jsx';

describe('ThemeRoot', () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
  });

  it('применяет тему к html, сохраняет её и реагирует на смену', () => {
    const store = createStore();

    render(
      <Provider store={store}>
        <ThemeRoot>
          <p>Контент</p>
        </ThemeRoot>
      </Provider>,
    );

    expect(screen.getByText('Контент')).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe('graphite');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('graphite');

    act(() => {
      store.dispatch(themeChanged('paper'));
    });

    expect(document.documentElement.dataset.theme).toBe('paper');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('paper');
  });
});
