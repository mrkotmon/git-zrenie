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

  it('сохраняет масштаб и центр сцены при повороте камеры', () => {
    const base = buildGraphScene(commits, { width: 800, height: 500 });
    const rotated = buildGraphScene(commits, { width: 800, height: 500, yaw: 0, pitch: 0 });
    const tilted = buildGraphScene(commits, { width: 800, height: 500, yaw: 135, pitch: 70 });
    const zoomed = buildGraphScene(commits, { width: 800, height: 500, zoom: 150 });

    expect(rotated.scale).toBeCloseTo(base.scale);
    expect(tilted.scale).toBeCloseTo(base.scale);
    expect(rotated.projectWorld(0, 0, 0)).toEqual(base.projectWorld(0, 0, 0));
    expect(tilted.projectWorld(0, 0, 0)).toEqual(base.projectWorld(0, 0, 0));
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

  it('работает без measureText у контекста', () => {
    const ctx = fakeContext();
    delete ctx.measureText;
    const scene = buildGraphScene(commits, { width: 800, height: 500 });

    expect(() => drawGraphScene(ctx, scene, { branches })).not.toThrow();
  });
});
