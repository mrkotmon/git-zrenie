import { describe, expect, it } from 'vitest';
import { describeCommit } from './commit.js';
import { analyzeModules } from './modules.js';
import { NOW, branch, commit, issue, merged, pull, snapshot } from '../test/snapshotFactory.js';

const file = (path, additions) => ({ path, additions, deletions: 0 });

const data = snapshot({
  main: ['m2', 'm1'],
  commits: [
    commit('m2', '2026-06-20', { message: 'Поиск (#7)' }),
    commit('m1', '2026-06-01', { message: 'Начало' }),
    commit('a2', '2026-06-19', { additions: 60, deletions: 0, message: 'Пагинация, #12' }),
    commit('a1', '2026-06-18', { additions: 40, deletions: 0 }),
    commit('b1', '2026-06-18'),
    commit('c1', '2026-01-10'),
  ],
  branches: [
    branch('feature/search', '2026-06-19', ['a2', 'a1']),
    branch('feature/export', '2026-06-18', ['b1']),
    branch('feature/old', '2026-01-10', ['c1']),
  ],
  pullRequests: [
    merged(7, 'feature/search', '2026-06-20', {
      headSha: 'a2',
      mergeSha: 'm2',
      baseRef: 'main',
      closesIssues: [13],
    }),
    pull(8, 'feature/export', { headSha: 'b1' }),
  ],
  issues: [issue(12, { title: 'Пагинация' }), issue(13, { title: 'Поиск' }), issue(99)],
});
const files = {
  a2: [file('src/search/index.js', 50), file('README.md', 5), file('package-lock.json', 900)],
  a1: [file('src/search/query.js', 40)],
  m1: [file('README.md', 5)],
};
const modules = analyzeModules(data, files, { now: NOW });
const of = (sha, options, source = data) =>
  describeCommit(source, files, modules, { sha, now: NOW, ...options });

describe('describeCommit', () => {
  it('связывает коммит ветки с задачей, PR, владельцем и вкладом', () => {
    const result = of('a2', { branchName: 'feature/search', siblings: ['a2', 'a1'] });
    expect(result.tasks.map((task) => task.number)).toEqual([12, 13]);
    expect(result.pull).toMatchObject({ number: 7, state: 'merged', isMerge: false });
    expect(result.owner).toEqual({ login: 'ada', share: 1, module: 'src/search/' });
    expect(result.contribution).toBe(0.6);
    expect(result.branch.kind).toBe('merged');
  });

  it('узнаёт коммит слияния и PR по номеру в заголовке', () => {
    expect(of('m2', { branchName: 'main' })).toMatchObject({
      pull: { number: 7, isMerge: true },
      contribution: null,
      owner: null,
    });
    const squash = { ...data, pullRequests: [{ ...data.pullRequests[0], mergeSha: null }] };
    expect(of('m2', { branchName: 'main' }, squash).pull).toMatchObject({ number: 7 });
  });

  it('если файлы коммита не прочитаны, берёт их список из деталей', () => {
    expect(of('b1', { paths: ['src/search/form.js'] }).owner).toMatchObject({ login: 'ada' });
    expect(of('b1', { paths: [] }).owner).toBeNull();
  });

  it('не приписывает чужие задачи и PR', () => {
    expect(of('m1', { branchName: 'main' })).toMatchObject({ tasks: [], pull: null });
    expect(of('b1', { branchName: 'feature/export', siblings: ['b1'] })).toMatchObject({
      tasks: [],
      pull: { number: 8 },
      branch: { kind: 'review' },
    });
    expect(of('c1', { branchName: 'feature/old', siblings: ['c1'] })).toMatchObject({
      pull: null,
      branch: { kind: 'stale' },
    });
  });

  it('без входа не считает вклад, а незнакомый коммит пропускает', () => {
    const guest = { ...data, source: 'public' };
    const options = { branchName: 'feature/search', siblings: ['a2'] };
    expect(of('a2', options, guest).contribution).toBeNull();
    expect(of('нет', {})).toBeNull();
    expect(of('a1', {})).toMatchObject({ branch: null, pull: null });
  });
});
