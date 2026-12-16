import { beforeEach, describe, expect, it } from 'vitest';
import reducer, { readInitialTheme, THEME_STORAGE_KEY, themeChanged } from './uiSlice.js';
import { DEFAULT_THEME } from '../theme/theme.js';

describe('uiSlice', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('по умолчанию включает graphite', () => {
    expect(reducer(undefined, { type: 'init' })).toEqual({ theme: DEFAULT_THEME });
  });

  it('меняет тему и игнорирует неизвестную', () => {
    expect(reducer({ theme: 'graphite' }, themeChanged('paper'))).toEqual({ theme: 'paper' });
    expect(reducer({ theme: 'paper' }, themeChanged('unknown'))).toEqual({ theme: 'paper' });
  });

  it('читает сохранённую тему из localStorage', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'blueprint');
    expect(readInitialTheme()).toBe('blueprint');
  });

  it('возвращает тему по умолчанию для неизвестного значения в хранилище', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'unknown');
    expect(readInitialTheme()).toBe(DEFAULT_THEME);
  });
});
