import { describe, expect, it, vi } from 'vitest';
import {
  CELL,
  FLOOR_DEPTH,
  addSnow,
  createDrift,
  createSnow,
  drawSnow,
  driftSurface,
  edgeDrop,
} from './snow.js';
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

  it('повторяет скруглённые углы карточки и не свисает за них', () => {
    expect(edgeDrop(100, 200, [16, 16])).toBe(0);
    expect(edgeDrop(0, 200, [16, 16])).toBe(16);
    expect(edgeDrop(200, 200, [16, 16])).toBe(16);

    const drift = createDrift(200, 9, [16, 16]);
    for (let i = 0; i < 5000; i += 1) addSnow(drift, (i * 7) % 200, 1);
    const points = driftSurface(drift, 50, 300, createSnow({ width: 400, height: 400 }));
    // На крутой части дуги снега нет, а в начале сугроба основание лежит ниже верха карточки.
    expect(points[0].x).toBeGreaterThan(50 + 4);
    expect(points.at(-1).x).toBeLessThan(250 - 4);
    expect(points[0].base).toBeGreaterThan(300);
    expect(points[Math.floor(points.length / 2)].base).toBe(300);
    expect(drift.heights[0]).toBe(0);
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

  it('от мышки сдувает ближние снежинки, а дальние не трогает', () => {
    const paths = [false, true].map((windy) => {
      const snow = createSnow({ width: 1200, height: 800, random: () => 0.5 });
      Object.assign(snow.flakes[0], { x: 300, y: 300 });
      Object.assign(snow.flakes[1], { x: 1000, y: 300 });
      if (windy) snow.blow(300, 300, 5000, 0);
      run(snow, 0.5);
      return snow.flakes.map((flake) => flake.x);
    });
    expect(paths[1][0] - paths[0][0]).toBeGreaterThan(15);
    expect(paths[1][1]).toBeCloseTo(paths[0][1], 1);
  });

  it('сугроб качается рядом с мышкой и успокаивается', () => {
    const snow = createSnow({ width: 600, height: 400 });
    const drift = createDrift(400, 9);
    drift.heights.fill(6);
    const tops = () => driftSurface(drift, 0, 200, snow).map(({ top }) => top);
    const still = tops();
    snow.blow(200, 200, 600, 0);
    snow.step(0.016);
    const shift = tops().map((top, index) => Math.abs(top - still[index]));
    expect(Math.max(...shift)).toBeGreaterThan(1);
    expect(shift[0]).toBeLessThan(0.3);
    run(snow, 5);
    expect(tops()).toEqual(still);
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
