import { describe, expect, it } from 'vitest';
import {
  daysOf,
  fromIteration,
  newIterations,
  nextSprint,
  periodOf,
  shiftDay,
  sprintAt,
  sprintFormError,
  sprintRange,
} from './sprintDates.js';

const sprint = (name, firstDay, lastDay, rest = {}) => ({
  name,
  ...periodOf(firstDay, lastDay),
  ...rest,
});

describe('даты спринта', () => {
  it('последний день входит в спринт целиком', () => {
    const { startAt, endAt } = periodOf('2026-06-15', '2026-06-28');
    expect(new Date(startAt)).toEqual(new Date(2026, 5, 15));
    expect(new Date(endAt)).toEqual(new Date(2026, 5, 29));
    expect(daysOf({ startAt, endAt })).toEqual({ firstDay: '2026-06-15', lastDay: '2026-06-28' });
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('показывает год только у спринтов прошлых лет', () => {
    const now = new Date(2026, 6, 1);
    expect(sprintRange(sprint('С', '2026-06-16', '2026-06-29'), now)).toBe('16.06–29.06');
    expect(sprintRange(sprint('С', '2025-06-16', '2025-06-29'), now)).toBe('16.06–29.06.2025');
  });

  it('предлагает следующий спринт той же длины', () => {
    expect(nextSprint([], new Date(2026, 5, 1))).toEqual({
      name: 'Спринт 1',
      firstDay: '2026-06-01',
      lastDay: '2026-06-14',
      branch: '',
    });
    const list = [sprint('Релиз 2 · спринт 9', '2026-06-01', '2026-06-07', { branch: 'develop' })];
    expect(nextSprint(list)).toEqual({
      name: 'Релиз 2 · спринт 10',
      firstDay: '2026-06-08',
      lastDay: '2026-06-14',
      branch: 'develop',
    });
  });

  it('объясняет, что не так в форме', () => {
    const form = { name: 'Спринт', firstDay: '2026-06-01', lastDay: '2026-06-14' };
    expect(sprintFormError(form)).toBeNull();
    expect(sprintFormError({ ...form, lastDay: '2026-06-01' })).toBeNull();
    expect(sprintFormError({ ...form, name: ' ' })).toContain('название');
    expect(sprintFormError({ ...form, lastDay: '' })).toContain('день');
    expect(sprintFormError({ ...form, lastDay: '2026-05-01' })).toContain('раньше');
    expect(sprintFormError({ ...form, lastDay: '2028-05-01' })).toContain('года');
  });

  it('переводит итерации доски в те же календарные дни', () => {
    const iteration = {
      name: 'Итерация 3',
      startAt: '2026-06-15T00:00:00.000Z',
      endAt: '2026-06-29T00:00:00.000Z',
    };
    const saved = fromIteration(iteration);
    expect(daysOf(saved)).toEqual({ firstDay: '2026-06-15', lastDay: '2026-06-28' });
    expect(newIterations([iteration], [])).toEqual([saved]);
    expect(newIterations([iteration], [{ ...saved, name: 'Переименован' }])).toEqual([]);
  });

  it('находит спринт по дате, граница принадлежит следующему', () => {
    const list = [
      sprint('Первый', '2026-06-01', '2026-06-14'),
      sprint('Второй', '2026-06-15', '2026-06-28'),
    ];
    expect(sprintAt(list, new Date(2026, 5, 14, 23, 59)).name).toBe('Первый');
    expect(sprintAt(list, new Date(2026, 5, 15)).name).toBe('Второй');
    expect(sprintAt(list, new Date(2026, 6, 15))).toBeUndefined();
  });
});
