import { describe, expect, it, vi } from 'vitest';
import { buildGraphScene, drawGraphScene, filterCommits } from './graphScene.js';

const commits = [
  { sha: 'a1', branch: 'main', date: '2026-10-01T10:00:00Z', added: 9, removed: 0, sprint: 's1' },
  {
    sha: 'b2',
    branch: 'develop',
    date: '2026-10-03T10:00:00Z',
    added: 12,
    removed: 3,
    sprint: 's2',
  },
  { sha: 'c3', branch: 'main', date: '2026-10-05T10:00:00Z', added: 0, removed: 0, sprint: 's2' },
];

const branches = [
  { name: 'main', color: '#ffffff' },
  { name: 'develop', color: '#3f8fe8' },
];

function fakeContext() {
  return {
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((text) => ({ width: String(text).length * 6 })),
  };
}

describe('filterCommits', () => {
  it('фильтрует коммиты по спринту и скрытым веткам', () => {
    expect(filterCommits(commits, { selectedSprint: 's2' })).toHaveLength(2);
    expect(filterCommits(commits, { hiddenBranches: new Set(['develop']) })).toHaveLength(2);
    expect(filterCommits(commits)).toHaveLength(3);
  });
});

describe('buildGraphScene', () => {
  it('раскладывает коммиты в экранные координаты', () => {
    const scene = buildGraphScene(commits, { width: 800, height: 500 });

    expect(scene.nodes).toHaveLength(3);
    expect(scene.maxLane).toBe(1);
    for (const node of scene.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(Number.isFinite(node.floor.x)).toBe(true);
    }
    expect(scene.projectWorld(0, 0, 0)).toMatchObject({
      x: expect.any(Number),
      y: expect.any(Number),
    });
  });

  it('возвращает пустую сцену без коммитов', () => {
    const scene = buildGraphScene([], { width: 640, height: 360 });
    expect(scene.nodes).toEqual([]);
  });

  it('масштабирует ось высоты под максимальный коммит', () => {
    const scene = buildGraphScene(
      [
        {
          sha: 'a',
          branch: 'main',
          date: '2026-10-01T10:00:00Z',
          added: 400000,
          removed: 100000,
        },
        {
          sha: 'b',
          branch: 'main',
          date: '2026-10-03T10:00:00Z',
          added: 100,
          removed: 0,
        },
      ],
      { width: 800, height: 500 },
    );
    const topTick = scene.axis.ticks[scene.axis.ticks.length - 1];

    expect(topTick.label).toBe('500к');
    expect(scene.axis.ticks[0].label).toBe('125к');
    expect(scene.nodes[0].worldY).toBeCloseTo(450);
    expect(scene.nodes[1].worldY).toBeLessThan(1);
  });

  it('меняет проекцию при повороте камеры и масштабе', () => {
    const base = buildGraphScene(commits, { width: 800, height: 500 });
    const rotated = buildGraphScene(commits, { width: 800, height: 500, yaw: 0, pitch: 0 });
    const zoomed = buildGraphScene(commits, { width: 800, height: 500, zoom: 150 });

    expect(rotated.nodes[2].x).not.toBe(base.nodes[2].x);
    expect(zoomed.nodes[2].x).not.toBe(base.nodes[2].x);
  });

  it('сохраняет масштаб сцены при повороте камеры', () => {
    const base = buildGraphScene(commits, { width: 800, height: 500 });
    const rotated = buildGraphScene(commits, { width: 800, height: 500, yaw: 0, pitch: 0 });
    const tilted = buildGraphScene(commits, { width: 800, height: 500, yaw: 135, pitch: 70 });
    const zoomed = buildGraphScene(commits, { width: 800, height: 500, zoom: 150 });

    expect(rotated.scale).toBeCloseTo(base.scale);
    expect(tilted.scale).toBeCloseTo(base.scale);
    expect(zoomed.scale).toBeCloseTo(base.scale * 1.5);
  });
});

describe('drawGraphScene', () => {
  it('пишет подсказку, если после фильтров нет коммитов', () => {
    const ctx = fakeContext();
    drawGraphScene(ctx, buildGraphScene([], { width: 400, height: 300 }));

    expect(ctx.fillText).toHaveBeenCalledWith('Нет коммитов для выбранных фильтров', 200, 150);
  });

  it('рисует узлы во всех стилях, подписи веток и выбранный коммит', () => {
    const scene = buildGraphScene(commits, { width: 800, height: 500 });
    const selectedCommit = {
      sha: 'a1',
      title: 'Очень длинное название коммита '.repeat(6),
      author: 'Ada',
    };

    for (const nodeStyle of ['commits', 'spheres', 'rings', 'flat']) {
      const ctx = fakeContext();
      expect(() =>
        drawGraphScene(ctx, scene, {
          branches,
          nodeStyle,
          shadows: nodeStyle === 'spheres',
          selectedCommit,
          selectedBranch: 'main',
        }),
      ).not.toThrow();

      const labels = ctx.fillText.mock.calls.map((call) => call[0]);
      expect(labels).toContain('main');
      expect(labels).toContain('develop');
      expect(labels.some((label) => label.endsWith('…'))).toBe(true);
    }
  });

  it('проводит плавную кривую через цепочку коммитов', () => {
    const chain = [
      { sha: 'a', branch: 'main', date: '2026-10-01T10:00:00Z', added: 10, removed: 2 },
      { sha: 'b', branch: 'main', date: '2026-10-03T10:00:00Z', added: 20, removed: 5 },
      { sha: 'c', branch: 'main', date: '2026-10-05T10:00:00Z', added: 30, removed: 1 },
    ];
    chain[1].parents = ['a'];
    chain[2].parents = ['b'];
    const ctx = fakeContext();

    drawGraphScene(ctx, buildGraphScene(chain, { width: 800, height: 500 }), { branches });

    expect(ctx.bezierCurveTo).toHaveBeenCalled();
  });

  it('выделяет найденные поиском коммиты и приглушает остальные', () => {
    const scene = buildGraphScene(commits, { width: 800, height: 500 });
    const ctx = fakeContext();
    const alphas = [];
    Object.defineProperty(ctx, 'globalAlpha', {
      set(value) {
        alphas.push(value);
      },
    });
    drawGraphScene(ctx, scene, { branches, found: new Set([commits[0].sha]) });
    const dimmed = alphas.filter((value) => value <= 0.25);
    expect(dimmed).toHaveLength(commits.length - 1);
  });

  it('ставит номера маршрута над узлами и разводит соседние', () => {
    const scene = buildGraphScene(commits, { width: 800, height: 500 });
    const [first, second] = scene.nodes;
    second.x = first.x;
    second.y = first.y;
    const marks = new Map([
      [first.commit.sha, 'шаг 1, 3'],
      [second.commit.sha, 'шаг 2'],
      ['нет на графе', 'шаг 4'],
    ]);
    const ctx = fakeContext();
    drawGraphScene(ctx, scene, { branches, marks });
    const drawn = ctx.fillText.mock.calls.filter(([text]) => [...marks.values()].includes(text));
    expect(drawn.map(([text]) => text)).toEqual(['шаг 1, 3', 'шаг 2']);
    expect(drawn[0][2] - drawn[1][2]).toBe(24);

    // У верхнего края сцены номер уходит под узел, а не за край.
    first.y = 20;
    second.y = 20;
    ctx.fillText.mockClear();
    drawGraphScene(ctx, scene, { branches, marks });
    const top = ctx.fillText.mock.calls.filter(([text]) => [...marks.values()].includes(text));
    expect(top.map(([, , y]) => y)).toEqual([49, 73]);
  });

  it('работает без measureText у контекста', () => {
    const ctx = fakeContext();
    delete ctx.measureText;
    const scene = buildGraphScene(commits, { width: 800, height: 500 });

    expect(() => drawGraphScene(ctx, scene, { branches })).not.toThrow();
  });

  describe('линии веток', () => {
    const history = [
      { sha: 'm1', branch: 'main', date: '2026-10-01T10:00:00Z', added: 5, parents: [] },
      { sha: 'f1', branch: 'feature', date: '2026-10-01T11:00:00Z', added: 5, parents: ['m1'] },
      { sha: 'f2', branch: 'feature', date: '2026-10-01T12:00:00Z', added: 5, parents: ['f1'] },
      { sha: 'm2', branch: 'main', date: '2026-10-02T10:00:00Z', added: 5, parents: ['m1', 'f2'] },
    ];
    const draw = (commits, kind, camera = { yaw: 0, pitch: 60 }) => {
      const ctx = { ...fakeContext(), setLineDash: vi.fn() };
      const scene = buildGraphScene(commits, { width: 900, height: 600, ...camera });
      drawGraphScene(ctx, scene, {
        branches: [
          { name: 'main', kind: 'main', color: 'var(--g-text)' },
          { name: 'feature', kind, color: '#41c987' },
        ],
        colors: { text: '#123456' },
      });
      return { ctx, scene, labels: ctx.fillText.mock.calls.map(([text]) => text) };
    };

    it('рисует и отход, и возврат в основную ветку', () => {
      const { ctx } = draw(history, 'merged');
      // Отход, участок между коммитами и возврат: по верху ленты и обратно по плоскости.
      const { ctx: single } = draw(
        history.map((commit) => ({ ...commit, parents: commit.parents.slice(0, 1) })),
        'merged',
      );
      expect(ctx.bezierCurveTo.mock.calls.length).toBeGreaterThan(
        single.bezierCurveTo.mock.calls.length,
      );
      expect(ctx.setLineDash).not.toHaveBeenCalledWith([5, 5]);
    });

    it('заброшенную ветку рисует пунктиром без возврата', () => {
      const { ctx } = draw(
        history.map((commit) => ({ ...commit, parents: commit.parents.slice(0, 1) })),
        'stale',
      );
      expect(ctx.setLineDash).toHaveBeenCalledWith([5, 5]);
    });

    it('не закрывает подписью коммиты, если рядом есть свободное место', () => {
      const { ctx, scene } = draw(history, 'merged');
      const [, x, y] = ctx.fillText.mock.calls.find(([text]) => text === 'feature');
      const width = 'feature'.length * 6;
      const hit = scene.nodes.filter(
        (node) => Math.abs(node.y - y) < 9 && node.x > x && node.x < x + width,
      );
      expect(hit).toEqual([]);
    });

    it('подписывает каждый день один раз', () => {
      const { scene, labels } = draw(history, 'merged');
      expect(scene.dates).toHaveLength(2);
      expect(labels).toEqual(expect.arrayContaining(['1 окт', '2 окт']));
    });

    it('при взгляде сверху прячет шкалу строк', () => {
      expect(draw(history, 'merged').labels).toContain('Строк в коммите');
      expect(draw(history, 'merged', { yaw: 0, pitch: 90 }).labels).not.toContain(
        'Строк в коммите',
      );
    });

    it('не накладывает подписи веток друг на друга', () => {
      const many = Array.from({ length: 40 }, (_, index) => ({
        sha: `s${index}`,
        branch: `feature/${index}`,
        date: '2026-10-01T10:00:00Z',
        added: 1,
      }));
      const { ctx, labels } = draw([history[0], ...many], 'active', { yaw: 0, pitch: 2 });
      expect(labels).toContain('main');
      expect(labels.length).toBeLessThan(many.length);

      const rows = ctx.fillText.mock.calls
        .filter(([text]) => text.startsWith('feature/'))
        .map(([, , y]) => Math.round(y));
      const sameRow = rows.filter((y, index) => rows.some((o, k) => k > index && o === y));
      // В одной строке экрана помещаются не больше двух имён: слева и справа от коммита.
      expect(sameRow.length).toBeLessThanOrEqual(rows.length / 2);
    });
  });
});
