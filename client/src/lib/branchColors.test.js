import { describe, expect, it } from 'vitest';
import { MAIN_COLOR, compareBranches, withColors } from './branchColors.js';

describe('цвета и порядок веток', () => {
  it('даёт соседним веткам разные цвета, а основной — цвет текста темы', () => {
    const branches = withColors([
      { name: 'main', kind: 'main' },
      ...Array.from({ length: 20 }, (_, index) => ({ name: `f/${index}`, kind: 'merged' })),
    ]);
    expect(branches[0].color).toBe(MAIN_COLOR);
    for (let i = 1; i < branches.length; i += 1) {
      expect(branches[i].color).not.toBe(branches[i - 1].color);
    }
  });

  it('поднимает ветки в работе, а слитые и заброшенные опускает', () => {
    const names = [
      { name: 'old', kind: 'stale' },
      { name: 'done-1', kind: 'merged', lastCommitAt: '2026-06-01' },
      { name: 'done-2', kind: 'merged', lastCommitAt: '2026-06-02' },
      { name: 'wip', kind: 'active' },
      { name: 'main', kind: 'main' },
    ]
      .sort(compareBranches)
      .map((branch) => branch.name);
    expect(names).toEqual(['main', 'wip', 'done-2', 'done-1', 'old']);
  });
});
