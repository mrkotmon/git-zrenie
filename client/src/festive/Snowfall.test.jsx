import { act, fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore } from '../store/store.js';
import { SNOW_STORAGE_KEY } from './season.js';
import Snowfall from './Snowfall.jsx';
import SnowSwitch from './SnowSwitch.jsx';

let frames;
const show = () =>
  render(
    <Provider store={createStore()}>
      <header className="app-header" />
      <article className="card" />
      <Snowfall />
      <SnowSwitch />
    </Provider>,
  );
const canvas = () => document.querySelector('.snowfall');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 24) });
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (callback) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const ctx = new Proxy({}, { get: (target, key) => (target[key] ??= vi.fn()) });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('новогоднее оформление', () => {
  it('идёт в сезон и выключается кнопкой', () => {
    show();
    expect(canvas()).toHaveAttribute('aria-hidden', 'true');
    act(() => frames.shift()(1000));
    act(() => frames.shift()(1016));
    fireEvent.pointerMove(window, { clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 10 });
    act(() => frames.shift()(1032));
    expect(frames).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'Снег и гирлянда' }));
    expect(canvas()).toBeNull();
    expect(cancelAnimationFrame).toHaveBeenCalled();
    expect(localStorage.getItem(SNOW_STORAGE_KEY)).toBe('off');
  });

  it('исчезает вместе с кнопкой после января', () => {
    vi.setSystemTime(new Date(2027, 1, 1));
    show();
    expect(canvas()).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('не показывается тем, кто отключил анимацию', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    show();
    expect(canvas()).toBeNull();
  });
});
