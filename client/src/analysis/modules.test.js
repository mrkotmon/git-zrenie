import { describe, expect, it } from 'vitest';
import {
  analyzeModules,
  commitsForFiles,
  isGenerated,
  modulePath,
  ownerOfPath,
} from './modules.js';
import { analyzeOnboarding } from './onboarding.js';
import { NOW, branch, commit, merged, pull, snapshot } from '../test/snapshotFactory.js';

const file = (path, additions = 10) => ({ path, additions, deletions: 0 });

describe('модули', () => {
  it.each([
    ['client/src/pages/Graph/Graph.jsx', 'client/src/pages/'],
    ['server/index.js', 'server/'],
    ['docs/a/b.md', 'docs/'],
    ['README.md', '/'],
  ])('%s относится к %s', (path, expected) => {
    expect(modulePath(path)).toBe(expected);
  });

  it('пропускает lock-файлы, сборку и картинки', () => {
    expect(isGenerated('client/package-lock.json')).toBe(true);
    expect(isGenerated('dist/app.js')).toBe(true);
    expect(isGenerated('src/app.js')).toBe(false);
  });

  it('находит владельца папки и папку с единственным владельцем', () => {
    const data = snapshot({
      commits: [
        commit('1', '2026-06-01'),
        commit('2', '2026-06-02'),
        commit('3', '2026-06-03'),
        commit('4', '2026-06-04', { login: 'bob' }),
        commit('5', '2026-06-05', { parents: ['a', 'b'] }),
        commit('6', '2024-01-01'),
        commit('7', '2026-06-06'),
      ],
    });
    const files = {
      1: [file('api/a.js', 30), file('package-lock.json', 9000)],
      2: [file('api/b.js', 30)],
      3: [file('api/c.js', 30)],
      4: [file('api/a.js', 10), file('ui/x.js', 5)],
      5: [file('ui/x.js', 500)],
      6: [file('ui/x.js', 500)],
    };
    const result = analyzeModules(data, files, { now: NOW });
    expect(result.items).toEqual([
      {
        path: 'api/',
        lines: 100,
        commits: 4,
        owners: [
          { author: 'ada', lines: 90, share: 0.9 },
          { author: 'bob', lines: 10, share: 0.1 },
        ],
        soleOwner: true,
      },
      expect.objectContaining({ path: 'ui/', lines: 5, soleOwner: false }),
    ]);
    // Файлы пятого коммита известны не для всех: экран покажет «4 из 5».
    expect(result.coverage).toEqual({ commits: 4, total: 5 });
    expect(ownerOfPath(result, 'api/new.js').author).toBe('ada');
    expect(ownerOfPath(result, 'nowhere/x.js')).toBeNull();
    expect(commitsForFiles(data, { limit: 2, now: NOW })).toEqual(['7', '4']);
  });

  it('не упоминает удалённые папки', () => {
    const data = snapshot({
      commits: [commit('1', '2026-06-01')],
      tree: [{ path: 'api/a.js', size: 1 }],
    });
    const files = { 1: [file('api/a.js'), file('gone/b.js')] };
    expect(analyzeModules(data, files, { now: NOW }).items.map((m) => m.path)).toEqual(['api/']);
  });
});

describe('экран «Новичку»', () => {
  const data = snapshot({
    repository: { createdAt: '2025-01-01T00:00:00Z', defaultBranch: 'main' },
    commits: [
      commit('1', '2026-06-01', { message: 'Исправить граф' }),
      commit('2', '2026-06-02'),
      commit('3', '2026-06-03', { login: 'bob' }),
      commit('4', '2026-01-03', { login: 'eve' }),
    ],
    branches: [
      branch('develop', '2026-06-20'),
      branch('feature/a', '2026-06-20', ['a'], { lastAuthor: 'bob' }),
      branch('feature/old', '2026-01-20', ['b']),
      branch('release/1.0', '2026-06-20'),
    ],
    pullRequests: [
      pull(7, 'feature/a'),
      merged(3, 'hotfix/login', '2026-02-01', { title: 'Вход' }),
    ],
    releases: [{ tag: 'v1', name: '', url: 'u', publishedAt: '2026-03-01T00:00:00Z' }],
    tree: ['README.md', 'src/main.js', 'src/graph.js', 'src/main.test.js', 'db/1.sql'].map(
      (path) => ({ path, size: 1 }),
    ),
  });
  const files = {
    1: [file('src/graph.js')],
    2: [file('src/graph.js')],
    3: [file('src/graph.js'), file('src/main.test.js')],
  };
  const result = analyzeOnboarding(data, files, analyzeModules(data, files, { now: NOW }), {
    now: NOW,
  });

  it('собирает маршрут чтения и ссылку на граф для каждого шага', () => {
    expect(result.route).toEqual([
      { path: 'README.md', reason: expect.stringContaining('запустить'), sha: null },
      { path: 'src/main.js', reason: expect.stringContaining('Точка входа'), sha: null },
      {
        path: 'src/graph.js',
        reason: 'Горячая точка: 3 правки, из них исправлений — 1.',
        sha: '3',
      },
      { path: 'db/', reason: expect.stringContaining('Схема данных'), sha: null },
    ]);
  });

  it('объясняет, куда отправлять первый PR', () => {
    const hints = Object.fromEntries(result.branches.map((item) => [item.name, item.hint]));
    expect(hints).toEqual({
      main: 'Только релизы. Напрямую не коммитить.',
      develop: 'Сюда пойдёт ваш первый PR.',
      'release/1.0': 'Готовится к выпуску, только исправления.',
      'feature/a': 'В работе у bob, PR #7.',
      'feature/old': 'Не ориентируйтесь на неё: заброшена.',
    });
    expect(result.flow).toEqual(['feature', 'develop', 'release', 'main']);
  });

  it('считает карточки и строит историю проекта', () => {
    expect(result.cards.branches).toEqual({ total: 5, active: 4, merged: 0, stale: 1, unknown: 0 });
    expect(result.cards.people).toEqual({ total: 3, activeLast30: 2 });
    expect(result.timeline.map((event) => event.title)).toEqual([
      'Создан репозиторий',
      'Hotfix: Вход',
      'Релиз v1',
    ]);
  });

  describe('история проекта без релизов', () => {
    const titles = (pullRequests) => {
      const plain = snapshot({ branches: [branch('main', { isDefault: true })], pullRequests });
      const modules = analyzeModules(plain, {}, { now: NOW });
      return analyzeOnboarding(plain, {}, modules, { now: NOW })
        .timeline.filter((event) => event.kind === 'pull')
        .map((event) => event.title);
    };
    const at = (number, mergedAt, additions) =>
      merged(number, `f${number}`, '2026-11-01', {
        title: `T${number}`,
        url: `u${number}`,
        mergedAt,
        additions,
        deletions: 0,
      });

    it('показывает крупнейший PR каждого месяца', () => {
      expect(
        titles([
          at(3, '2026-11-20T12:00:00Z', 5),
          at(2, '2026-11-10T12:00:00Z', 900),
          at(1, '2026-10-10T12:00:00Z', 1),
        ]),
      ).toEqual(['PR #1: T1', 'Крупнейший из 2 PR ноября — #2: T2']);
    });

    it('без размеров PR называет последний, а не крупнейший', () => {
      expect(titles([at(1, '2026-11-10T12:00:00Z', 0), at(2, '2026-11-20T12:00:00Z', 0)])).toEqual([
        'Последний из 2 PR ноября — #2: T2',
      ]);
    });
  });
});
