import { describe, expect, it, vi } from 'vitest';
import { CELL, FLOOR_DEPTH, addSnow, createDrift, createSnow, drawSnow } from './snow.js';
import { isFestiveSeason } from './season.js';

const sum = (heights) => heights.reduce((total, value) => total + value, 0);

describe('сезон', () => {
  it('длится с 1 декабря по 31 января', () => {
    expect(isFestiveSeason(new Date(2026, 10, 30))).toBe(false);
    expect(isFestiveSeason(new Date(2026, 11, 1))).toBe(true);
    expect(isFestiveSeason(new Date(2027, 0, 31))).toBe(true);
    expect(isFestiveSeason(new Date(2027, 1, 1))).toBe(false);
  });
});

describe('сугроб', () => {
  it('осыпается в стороны, а не растёт столбом', () => {
    const drift = createDrift(200, 20);
    for (let i = 0; i < 40; i += 1) addSnow(drift, 100, 1);
    const middle = 100 / CELL;
    expect(sum(drift.heights)).toBeCloseTo(40);
    expect(drift.heights[middle]).toBeLessThan(10);
    expect(drift.heights[middle - 3]).toBeGreaterThan(0);
    expect(drift.heights[middle + 3]).toBeGreaterThan(0);
  });

  it('не выше предела и сходит на нет у краёв', () => {
    const drift = createDrift(200, 9);
    for (let i = 0; i < 5000; i += 1) addSnow(drift, (i * 7) % 200, 1);
    expect(Math.max(...drift.heights)).toBeLessThanOrEqual(9);
    expect(drift.heights[0]).toBeLessThan(2);
    expect(drift.heights.at(-1)).toBeLessThan(2);
  });
});

describe('снегопад', () => {
  const run = (snow, seconds, ledges) => {
    for (let i = 0; i < seconds * 20; i += 1) snow.step(0.05, ledges);
  };

  it('копится на карточке и внизу окна', () => {
    const snow = createSnow({ width: 600, height: 400 });
    const card = { x: 100, y: 200, width: 200, drift: createDrift(200, 9) };
    run(snow, 60, [card]);
    expect(sum(card.drift.heights)).toBeGreaterThan(10);
    expect(sum(snow.floor.heights)).toBeGreaterThan(10);
    expect(Math.max(...snow.floor.heights)).toBeLessThanOrEqual(FLOOR_DEPTH);
  });

  it('при изменении размера окна держит разумное число снежинок', () => {
    const snow = createSnow({ width: 320, height: 500 });
    expect(snow.flakes).toHaveLength(35);
    snow.resize(4000, 3000);
    expect(snow.flakes).toHaveLength(150);
    expect(snow.floor.heights).toHaveLength(4000 / CELL);
  });

  it('рисует снежинки, сугроб и гирлянду', () => {
    const ctx = new Proxy({}, { get: (target, key) => (target[key] ??= vi.fn()) });
    const snow = createSnow({ width: 320, height: 200 });
    run(snow, 30);
    drawSnow(ctx, snow, {
      garland: { y: 64, width: 320 },
      colors: { flake: '#fff', drift: '#fff', shade: '#ccc' },
    });
    expect(ctx.ellipse).toHaveBeenCalled();
    expect(ctx.closePath).toHaveBeenCalled();
    expect(ctx.arc.mock.calls.length).toBeGreaterThan(snow.flakes.length);
  });
});
