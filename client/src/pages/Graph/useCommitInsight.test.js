import { describe, expect, it } from 'vitest';
import { branchNote } from './useCommitInsight.js';
import { periodOf } from '../../lib/sprintDates.js';

const sprints = [{ name: 'Спринт 5', ...periodOf('2026-06-15', '2026-06-28') }];
const pull = { headRef: 'feature/a', baseRef: 'develop', mergedAt: '2026-06-20T10:00:00Z' };

describe('branchNote', () => {
  it('говорит, когда и куда слита ветка', () => {
    const branch = { kind: 'merged' };
    expect(branchNote({ branch, pull }, sprints)).toBe(
      'Слита в develop в спринте «Спринт 5». Ветку можно удалить.',
    );
    expect(branchNote({ branch, pull }, [])).toContain('Слита в develop 20 июн');
    expect(branchNote({ branch, pull: null }, [])).toContain('можно удалить');
  });

  it('объясняет остальные состояния и молчит о живой ветке', () => {
    expect(branchNote({ pull: { ...pull, isMerge: true } }, [])).toContain('feature/a');
    expect(branchNote({ branch: { kind: 'stale', idleDays: 20 } }, [])).toContain('20 дн.');
    expect(branchNote({ branch: { kind: 'review' } }, [])).toContain('ревью');
    expect(branchNote({ branch: { kind: 'active' } }, [])).toBeUndefined();
  });
});
