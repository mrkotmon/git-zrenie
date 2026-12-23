import { describe, expect, it } from 'vitest';
import { analyzeSprint } from './lead.js';
import {
  NOW,
  SPRINT,
  branch,
  commit,
  issue,
  merged,
  noModules,
  onBoard,
  pull,
  review,
  snapshot,
} from '../test/snapshotFactory.js';

const report = (parts, sprint = SPRINT, now = NOW) =>
  analyzeSprint(snapshot(parts), noModules, sprint, { now });
const rows = (parts, sprint, now) =>
  report(parts, sprint, now).problems.map(({ kind, problem, action }) => [kind, problem, action]);

describe('проблемные ветки и PR', () => {
  it('напоминает о ревью с третьего дня', () => {
    expect(
      rows({
        pullRequests: [
          pull(1, 'a', { createdAt: '2026-06-20T10:00:00Z' }),
          pull(2, 'b', { createdAt: '2026-06-18T10:00:00Z', requestedReviewers: ['bob'] }),
          pull(3, 'c', { createdAt: '2026-06-23T10:00:00Z' }),
          pull(4, 'd', { createdAt: '2026-06-01T10:00:00Z', isDraft: true }),
        ],
      }),
    ).toEqual([
      ['review', 'PR #2 ждёт ревью 6 дн.', 'Напомнить: bob'],
      ['review', 'PR #1 ждёт ревью 4 дн.', 'Назначить ревьюера'],
    ]);
  });

  it('отличает замечания без ответа, одобренный и обсуждаемый PR', () => {
    const createdAt = '2026-06-16T10:00:00Z';
    const reviews = (state) => ({ createdAt, reviews: [review('bob', state, '2026-06-19')] });
    expect(
      rows({
        pullRequests: [
          pull(1, 'a', reviews('changes_requested')),
          pull(2, 'b', reviews('approved')),
          pull(3, 'c', reviews('commented')),
        ],
      }).map(([kind, , action]) => [kind, action]),
    ).toEqual([
      ['changes', 'Внести правки и запросить ревью'],
      ['approved', 'Слить в develop'],
      ['discussion', 'Одобрить или запросить правки'],
    ]);
  });

  it('показывает одну строку, если у заброшенной ветки есть PR', () => {
    const result = report({
      branches: [branch('a', '2026-05-01', ['a']), branch('b', '2026-05-01', ['b'])],
      pullRequests: [pull(1, 'a', { createdAt: '2026-06-01T10:00:00Z' })],
    });
    expect(result.problems.map((row) => [row.branch, row.kind])).toEqual([
      ['a', 'review'],
      ['b', 'stale'],
    ]);
    expect(result.cards.branches).toEqual({ total: 1, stale: 1, notPorted: 0 });
    expect(result.cards.openPulls).toEqual({ total: 1, overdue: 1 });
  });

  it('находит исправления релиза, которых нет в develop', () => {
    const result = report({
      commits: [
        commit('r1', '2026-06-20', { message: 'Исправить оплату', login: 'eve' }),
        commit('r2', '2026-06-20', { message: 'Исправить вход' }),
        commit('r3', '2026-06-20', { message: 'Исправить поиск' }),
        commit('r4', '2026-06-20', { message: 'Bump version to 2.1' }),
        commit('d1', '2026-06-21', { message: 'Исправить вход' }),
        commit('d2', '2026-06-21', {
          message: 'Поиск\n\n(cherry picked from commit r3)',
        }),
      ],
      branches: [
        branch('develop', '2026-06-21', ['d2', 'd1']),
        branch('release/2.1', '2026-06-20', ['r1', 'r2', 'r3', 'r4']),
      ],
    });
    expect(result.problems).toEqual([
      expect.objectContaining({
        branch: 'release/2.1',
        kind: 'not_ported',
        owner: 'eve',
        problem: 'Не перенесено в develop: 1 исправление',
        action: 'Cherry-pick в develop',
        commits: ['r1'],
      }),
    ]);
  });

  it('без входа говорит только о возрасте PR', () => {
    const result = report({
      source: 'public',
      pullRequests: [pull(1, 'a', { createdAt: '2026-06-18T10:00:00Z' })],
    });
    expect(result.problems[0].problem).toBe('PR #1 открыт 6 дн.');
    expect(result.cards.openPulls).toEqual({ total: 1, overdue: null });
  });
});

describe('логика спринта', () => {
  const later = Date.parse('2026-07-20T00:00:00Z');

  it('оценивает прошедший спринт на момент его окончания', () => {
    const result = report(
      {
        branches: [branch('old', '2026-05-01', ['o'])],
        pullRequests: [
          merged(1, 'a', '2026-07-05', { createdAt: '2026-06-22T00:00:00Z' }),
          pull(2, 'b', { createdAt: '2026-07-10T00:00:00Z' }),
        ],
      },
      SPRINT,
      later,
    );
    expect(result.sprint.phase).toBe('finished');
    expect(result.asOf).toBe('2026-06-29T00:00:00.000Z');
    // Тогда PR #1 ещё ждал ревью, а PR #2 не существовало. О ветках в прошлом судить нельзя.
    expect(result.problems.map((row) => row.problem)).toEqual(['PR #1 ждёт ревью 7 дн.']);
  });

  it('ограничивает спринт его веткой', () => {
    const parts = {
      branches: [branch('develop', '2026-06-20'), branch('v2', '2026-06-20')],
      pullRequests: [
        pull(1, 'a', { baseRef: 'v2', createdAt: '2026-06-18T10:00:00Z' }),
        pull(2, 'b', { createdAt: '2026-06-18T10:00:00Z' }),
      ],
    };
    const limited = report(parts, { ...SPRINT, branch: 'v2' });
    expect(limited.sprint.target).toBe('v2');
    expect(limited.cards.openPulls.total).toBe(1);
    expect(report(parts).cards.openPulls.total).toBe(2);
    // Ветку спринта удалили — используем develop, а не падаем.
    expect(report(parts, { ...SPRINT, branch: 'gone' }).sprint.target).toBe('develop');
  });

  it('первыми показывает задачи без кода', () => {
    const { tasks, cards } = report({
      issues: [
        issue(1, { project: onBoard('In Progress', '2026-06-24') }),
        issue(2, { project: onBoard('In Progress', '2026-06-18') }),
        issue(3, { state: 'closed', closedAt: '2026-05-01T00:00:00Z' }),
      ],
    });
    expect(tasks.map((task) => [task.number, task.verdict])).toEqual([
      [2, 'no_code'],
      [1, 'fresh'],
    ]);
    expect(cards.tasks).toEqual({ total: 2, noCode: 1, stuck: 0, notInTarget: 0 });
  });
});

describe('участие команды', () => {
  it('считает коммиты спринта, не удваивая squash и не считая merge и ботов', () => {
    const { participation, retro } = report({
      main: ['s1', 'm1', 'old', 'bot'],
      commits: [
        commit('s1', '2026-06-20', { message: 'Поиск (#1)' }),
        commit('m1', '2026-06-20', { parents: ['x', 'y'] }),
        commit('old', '2026-06-01'),
        commit('bot', '2026-06-20', { login: 'dependabot[bot]' }),
        commit('a1', '2026-06-19'),
        commit('w1', '2026-06-21', { login: 'bob' }),
      ],
      branches: [branch('done', '2026-06-19', ['a1']), branch('wip', '2026-06-21', ['w1'])],
      pullRequests: [
        merged(1, 'done', '2026-06-20', { headSha: 'a1', createdAt: '2026-06-19T10:00:00Z' }),
      ],
    });
    expect(participation).toEqual([
      { login: 'ada', commits: 1, pulls: 1, reviews: 0 },
      { login: 'bob', commits: 1, pulls: 0, reviews: 0 },
    ]);
    expect(retro).toMatchObject({
      commits: 2,
      additions: 20,
      createdPulls: 1,
      medianMergeHours: 24,
    });
  });

  it('объединяет автора с логином и без него', () => {
    const { participation } = report({
      main: ['a', 'b'],
      commits: [
        commit('a', '2026-06-20', { author: { login: 'ada', name: 'Ada L' } }),
        commit('b', '2026-06-20', { author: { login: null, name: 'Ada L' } }),
      ],
    });
    expect(participation).toEqual([{ login: 'ada', commits: 2, pulls: 0, reviews: 0 }]);
  });

  it('предупреждает, если почти все ревью делает один человек', () => {
    const by = (number, author, ...names) =>
      pull(number, `b${number}`, {
        author,
        reviews: names.flatMap((name) => [
          review(name, 'commented', '2026-06-23'),
          review(name, 'approved', '2026-06-23'),
        ]),
      });
    const result = report({
      pullRequests: [
        by(1, 'ada', 'bob'),
        by(2, 'ada', 'bob'),
        by(3, 'eve', 'bob', 'ada'),
        by(4, 'eve', 'ada'),
      ],
    });
    expect(result.reviewConcentration).toMatchObject({ login: 'bob', reviews: 3, total: 4 });
    expect(report({ pullRequests: [by(1, 'ada', 'bob')] }).reviewConcentration).toBeNull();
  });
});
