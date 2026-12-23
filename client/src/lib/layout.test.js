import { describe, it, expect } from 'vitest';
import { assignLanes, commitHeight, layoutCommits, orderCommits, project } from './layout.js';

describe('assignLanes', () => {
  it('ставит main первой, затем hotfix, release, develop и фичи по алфавиту', () => {
    const lanes = assignLanes([
      'feature/b',
      'develop',
      'release/1.x',
      'main',
      'feature/a',
      'hotfix/1',
    ]);
    expect([...lanes.keys()]).toEqual([
      'main',
      'hotfix/1',
      'release/1.x',
      'develop',
      'feature/a',
      'feature/b',
    ]);
  });

  it('убирает дубликаты и понимает master', () => {
    const lanes = assignLanes(['dev', 'master', 'dev']);
    expect(lanes.get('master')).toBe(0);
    expect(lanes.size).toBe(2);
  });
});

describe('commitHeight', () => {
  it('возвращает 0 для пустого коммита', () => {
    expect(commitHeight(0, 0)).toBe(0);
  });

  it('растёт логарифмически', () => {
    expect(commitHeight(9, 0)).toBe(1);
    expect(commitHeight(60, 39)).toBe(2);
  });

  it('игнорирует отрицательные значения', () => {
    expect(commitHeight(-5, 9)).toBe(1);
  });
});

describe('layoutCommits', () => {
  it('пустой список — пустой результат', () => {
    expect(layoutCommits([])).toEqual([]);
  });

  it('ставит коммиты с равным шагом и считает дорожку ветки', () => {
    const result = layoutCommits([
      { sha: 'a1', branch: 'main', date: '2026-10-01T10:00:00Z', added: 9, removed: 0 },
      { sha: 'b2', branch: 'develop', date: '2026-10-03T10:00:00Z', added: 0, removed: 0 },
    ]);
    expect(result).toEqual([
      { sha: 'a1', x: 0, y: 1, z: 0 },
      { sha: 'b2', x: 1, y: 0, z: 1 },
    ]);
  });
});

describe('project', () => {
  it('без поворота и наклона оставляет X и поднимает Y вверх', () => {
    expect(project({ x: 3, y: 2, z: 5 }, 0, 0)).toEqual({ sx: 3, sy: -2, depth: 5 });
  });

  it('при наклоне 90° смотрит сверху: высота не влияет на экран', () => {
    const p = project({ x: 1, y: 7, z: 4 }, 0, Math.PI / 2);
    expect(p.sx).toBe(1);
    expect(p.sy).toBe(4);
  });
});

describe('orderCommits', () => {
  const at = (sha, date, ...parents) => ({ sha, date, parents });

  it('не сливает коммиты одного дня', () => {
    const order = orderCommits([
      at('c', '2026-11-12T12:00:00Z', 'b'),
      at('a', '2026-11-12T08:00:00Z'),
      at('b', '2026-11-12T10:00:00Z', 'a'),
    ]);
    expect([...order]).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 2],
    ]);
  });

  it('ставит родителя раньше потомка, даже если даты говорят обратное', () => {
    const order = orderCommits([
      at('child', '2026-11-01T00:00:00Z', 'parent'),
      at('parent', '2026-11-05T00:00:00Z'),
    ]);
    expect(order.get('parent')).toBeLessThan(order.get('child'));
  });

  it('не зависает на зацикленных связях', () => {
    const order = orderCommits([
      at('a', '2026-11-01T00:00:00Z', 'b'),
      at('b', '2026-11-02T00:00:00Z', 'a'),
    ]);
    expect(order.size).toBe(2);
  });
});

describe('порядок дорожек с экрана', () => {
  it('важнее алфавита, а незнакомые ветки идут в конец', () => {
    const lanes = assignLanes(['a', 'main', 'z', 'x'], ['main', 'z', 'a']);
    expect([...lanes.keys()]).toEqual(['main', 'z', 'a', 'x']);
  });
});
