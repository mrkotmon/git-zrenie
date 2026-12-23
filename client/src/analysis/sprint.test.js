import { describe, expect, it } from 'vitest';
import {
  countSprintCommits,
  inSprint,
  sprintBounds,
  sprintPhase,
  suggestSprints,
} from './sprint.js';
import { NOW, SPRINT, issue, onBoard, snapshot } from '../test/snapshotFactory.js';

const at = (committedAt) => ({ committedAt });

describe('спринт', () => {
  it('включает первый день целиком и не включает дату окончания', () => {
    const bounds = sprintBounds(SPRINT);
    expect(inSprint('2026-06-15T00:00:00Z', bounds)).toBe(true);
    expect(inSprint('2026-06-28T23:59:59Z', bounds)).toBe(true);
    expect(inSprint('2026-06-29T00:00:00Z', bounds)).toBe(false);
    expect(inSprint(null, bounds)).toBe(false);
  });

  it('отклоняет пустые и перепутанные даты', () => {
    expect(() => sprintBounds({ startAt: '', endAt: SPRINT.endAt })).toThrow(RangeError);
    expect(() => sprintBounds({ startAt: SPRINT.endAt, endAt: SPRINT.startAt })).toThrow(
      RangeError,
    );
  });

  it('знает, идёт спринт, закончился или ещё впереди', () => {
    expect(sprintPhase(SPRINT, NOW)).toBe('active');
    expect(sprintPhase(SPRINT, Date.parse('2026-06-29T00:00:00Z'))).toBe('finished');
    expect(sprintPhase(SPRINT, Date.parse('2026-06-01T00:00:00Z'))).toBe('planned');
  });

  it('считает коммит на границе ровно в одном из соседних спринтов', () => {
    const next = { name: '25', startAt: SPRINT.endAt, endAt: '2026-07-13T00:00:00Z' };
    const commits = [at('2026-06-28T23:00:00Z'), at('2026-06-29T00:00:00Z')];
    expect(countSprintCommits(commits, [SPRINT, next])).toEqual([1, 1]);
  });

  it('предлагает спринты из итераций доски без повторов', () => {
    const iteration = { title: 'Sprint 3', startDate: '2026-06-15', durationDays: 14 };
    const earlier = { title: 'Sprint 2', startDate: '2026-06-01', durationDays: 14 };
    const data = snapshot({
      issues: [
        issue(1, { project: onBoard('Todo', '2026-06-16', iteration) }),
        issue(2, { project: onBoard('Done', '2026-06-16', iteration) }),
        issue(3, { project: onBoard('Done', '2026-06-10', earlier) }),
        issue(4),
      ],
    });
    expect(suggestSprints(data)).toEqual([
      { name: 'Sprint 2', startAt: '2026-06-01T00:00:00.000Z', endAt: '2026-06-15T00:00:00.000Z' },
      { name: 'Sprint 3', startAt: '2026-06-15T00:00:00.000Z', endAt: '2026-06-29T00:00:00.000Z' },
    ]);
  });
});
