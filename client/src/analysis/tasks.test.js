import { describe, expect, it } from 'vitest';
import { checkTask, isSprintTask, linkTask, taskStage } from './tasks.js';
import {
  NOW,
  SPRINT,
  branch,
  commit,
  issue,
  merged,
  onBoard,
  pull,
  snapshot,
} from '../test/snapshotFactory.js';

describe('taskStage', () => {
  it.each([
    ['Todo', 'todo'],
    ['Backlog', 'todo'],
    ['In Progress', 'progress'],
    ['В работе', 'progress'],
    ['In review', 'review'],
    ['На ревью', 'review'],
    ['Готово', 'done'],
  ])('статус доски «%s» → %s', (status, stage) => {
    expect(taskStage(issue(1, { project: onBoard(status, '2026-06-20') }))).toBe(stage);
  });

  it('без доски смотрит на исполнителя и закрытие', () => {
    expect(taskStage(issue(1))).toBe('progress');
    expect(taskStage(issue(1, { assignees: [] }))).toBe('todo');
    expect(taskStage(issue(1, { state: 'closed' }))).toBe('done');
  });
});

describe('isSprintTask', () => {
  const inside = (rest, now = NOW) => isSprintTask(issue(1, rest), SPRINT, now);
  const iteration = (startDate) => ({
    project: onBoard('Todo', '2026-06-16', { title: 'S', startDate, durationDays: 14 }),
  });

  it('верит итерации доски, даже если спринт сдвинут на день', () => {
    expect(inside(iteration('2026-06-16'))).toBe(true);
    expect(inside(iteration('2026-06-01'))).toBe(false);
  });

  it('без итераций берёт закрытые за спринт и начатые задачи', () => {
    expect(inside({ state: 'closed', closedAt: '2026-06-20T10:00:00Z' })).toBe(true);
    expect(inside({ state: 'closed', closedAt: '2026-06-10T10:00:00Z' })).toBe(false);
    expect(inside({})).toBe(true);
    expect(inside({ assignees: [] })).toBe(false);
  });

  it('не приписывает сегодняшние открытые задачи прошедшему спринту', () => {
    expect(inside({}, Date.parse('2026-07-20T00:00:00Z'))).toBe(false);
  });

  it('пропускает отменённые задачи и дубликаты', () => {
    const closedAt = '2026-06-20T10:00:00Z';
    expect(inside({ state: 'closed', closedAt, stateReason: 'not_planned' })).toBe(false);
    expect(inside({ state: 'closed', closedAt, stateReason: 'duplicate' })).toBe(false);
  });
});

describe('связь задачи с кодом', () => {
  it('находит номер в ветке, коммите и PR, но не путает #12 с #123', () => {
    const data = snapshot({
      main: ['c1', 'c2'],
      commits: [
        commit('c1', '2026-06-18', { message: 'Экспорт (#12)' }),
        commit('c2', '2026-06-18', { message: 'Другое (#123), other/repo#12' }),
        commit('b1', '2026-06-19'),
      ],
      branches: [
        branch('feature/12-export', '2026-06-19', ['b1']),
        branch('feature/g12-1-tests', '2026-06-19'),
        branch('issue-120', '2026-06-19'),
      ],
      pullRequests: [
        pull(40, 'x', { closesIssues: [12] }),
        pull(41, 'y', { body: 'Closes #12.' }),
        pull(42, 'z', { title: 'Про #120' }),
      ],
    });
    const linked = linkTask(issue(12), data);
    expect(linked.commits.map((item) => item.sha)).toEqual(['c1', 'b1']);
    expect(linked.branches.map((item) => item.name)).toEqual(['feature/12-export']);
    expect(linked.pulls.map((item) => item.number)).toEqual([40, 41]);
  });
});

describe('checkTask', () => {
  const check = (task, data = snapshot(), targetShas = []) =>
    checkTask(task, data, { target: 'develop', targetShas: new Set(targetShas), now: NOW });
  const working = (date) => ({ project: onBoard('In Progress', date) });

  it('замечает задачу в работе без кода со второго дня', () => {
    expect(check(issue(1, working('2026-06-18')))).toMatchObject({
      verdict: 'no_code',
      text: 'В работе · 6 дн., ни одного коммита',
    });
    expect(check(issue(1, working('2026-06-24'))).verdict).toBe('fresh');
  });

  it('видит работу в ветке и её остановку', () => {
    const data = (date) =>
      snapshot({
        commits: [commit('b1', date)],
        branches: [branch('issue-1', date, ['b1'])],
      });
    expect(check(issue(1, working('2026-06-10')), data('2026-06-22'))).toMatchObject({
      verdict: 'ok',
      text: 'В работе · 1 коммит в issue-1',
    });
    expect(check(issue(1, working('2026-06-10')), data('2026-06-12'))).toMatchObject({
      verdict: 'stuck',
      text: 'В работе · последние изменения 12 дн. назад',
    });
  });

  it('готовая задача должна попасть в целевую ветку', () => {
    const done = issue(1, { state: 'closed', closedAt: '2026-06-20T10:00:00Z' });
    const data = snapshot({
      commits: [commit('b1', '2026-06-18')],
      branches: [branch('issue-1', '2026-06-18', ['b1'])],
    });
    expect(check(done, data)).toMatchObject({
      verdict: 'not_in_target',
      text: 'Готово · код только в issue-1',
    });
    data.pullRequests = [merged(5, 'issue-1', '2026-06-19')];
    expect(check(done, data).verdict).toBe('ok');
  });

  it('готовую задачу без кода отмечает отдельно: это может быть документ или встреча', () => {
    const done = issue(1, { state: 'closed', closedAt: '2026-06-20T10:00:00Z' });
    expect(check(done).verdict).toBe('done_no_code');
  });
});
