import { describe, expect, it } from 'vitest';
import { daysOf, periodOf } from '../../lib/sprintDates.js';
import { chooseSprint, phaseText } from './chooseSprint.js';

const now = new Date(2026, 5, 20, 12);
const make = (id, firstDay, lastDay) => ({ id, name: `С${id}`, ...periodOf(firstDay, lastDay) });
const past = make(1, '2026-05-01', '2026-05-14');
const recent = make(2, '2026-06-01', '2026-06-14');
const active = make(3, '2026-06-15', '2026-06-28');
const planned = make(4, '2026-06-29', '2026-07-12');

describe('chooseSprint', () => {
  it('берёт выбранный, текущий, последний прошедший, затем ближайший будущий', () => {
    expect(chooseSprint([past, recent, active, planned], past, now)).toBe(past);
    expect(chooseSprint([past, recent, active, planned], null, now)).toBe(active);
    expect(chooseSprint([past, recent, planned], null, now)).toBe(recent);
    expect(chooseSprint([planned], null, now)).toBe(planned);
  });

  it('без спринтов показывает последние две недели', () => {
    const sprint = chooseSprint([], null, now);
    expect(sprint.id).toBeNull();
    expect(daysOf(sprint)).toEqual({ firstDay: '2026-06-07', lastDay: '2026-06-20' });
  });

  it('объясняет, в какой стадии спринт', () => {
    expect(phaseText(active, now.getTime())).toBe('идёт, осталось 9 дн.');
    expect(phaseText(active, new Date(2026, 5, 28, 12).getTime())).toBe('последний день');
    expect(phaseText(planned, now.getTime())).toBe('начнётся через 9 дн.');
    expect(phaseText(past, now.getTime())).toContain('закончился');
  });
});
