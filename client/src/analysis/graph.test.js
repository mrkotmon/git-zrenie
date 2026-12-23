import { describe, expect, it } from 'vitest';
import { classifyBranches } from './branches.js';
import { buildGraph, historyStart, NO_LIMITS } from './graph.js';
import { NOW, branch, commit, merged, snapshot } from '../test/snapshotFactory.js';

const at = (sha, day, ...parents) => commit(sha, `2026-06-${day}`, { parents });

/** Основная ветка m1 ← m2 ← m3 ← m4. */
const line = [at('m4', '20', 'm3'), at('m3', '15', 'm2'), at('m2', '10', 'm1'), at('m1', '01')];

function graph(parts) {
  const data = snapshot({ main: ['m4', 'm3', 'm2', 'm1'], ...parts });
  data.commits = [...line, ...(parts.commits ?? [])];
  data.branches[0].headSha = 'm4';
  const commits = buildGraph(data, classifyBranches(data, { now: NOW }));
  return new Map(commits.map((item) => [item.sha, item]));
}

describe('buildGraph', () => {
  it('показывает все коммиты ветки, место отхода и слияние через squash', () => {
    const commits = graph({
      commits: [at('a2', '14', 'a1'), at('a1', '12', 'm2')],
      branches: [branch('feature/a', '2026-06-14', ['a2', 'a1'])],
      pullRequests: [merged(1, 'feature/a', '2026-06-15', { headSha: 'a2', mergeSha: 'm3' })],
    });
    expect(commits.get('a1')).toMatchObject({ branch: 'feature/a', parents: ['m2'] });
    expect(commits.get('a2')).toMatchObject({ branch: 'feature/a', parents: ['a1'] });
    // В git у squash-коммита один родитель, а графу нужна линия возврата.
    expect(commits.get('m3').parents).toEqual(['m2', 'a2']);
    expect(commits.get('m4').parents).toEqual(['m3']);
  });

  it('восстанавливает ветку, слитую обычным merge', () => {
    const data = snapshot({
      main: ['m3', 'a2', 'a1', 'm2', 'm1'],
      branches: [branch('feature/a', '2026-06-14', [], { headSha: 'a2', behindBy: 1 })],
    });
    data.commits = [
      at('m3', '15', 'm2', 'a2'),
      at('a2', '14', 'a1'),
      at('a1', '12', 'm1'),
      at('m2', '10', 'm1'),
      at('m1', '01'),
    ];
    data.branches[0].headSha = 'm3';
    const commits = buildGraph(data, classifyBranches(data, { now: NOW }));
    const names = Object.fromEntries(commits.map((item) => [item.sha, item.branch]));
    expect(names).toEqual({ m3: 'main', m2: 'main', m1: 'main', a2: 'feature/a', a1: 'feature/a' });
    const find = (sha) => commits.find((item) => item.sha === sha);
    expect(find('a1').parents).toEqual(['m1']);
    expect(find('m3')).toMatchObject({ parents: ['m2', 'a2'], merge: true });
  });

  it('отдаёт общие коммиты ветке, от которой отошла вторая', () => {
    const commits = graph({
      commits: [at('b1', '16', 'a1'), at('a1', '12', 'm2')],
      branches: [
        branch('feature/b', '2026-06-16', ['b1', 'a1']),
        branch('feature/a', '2026-06-12', ['a1']),
      ],
    });
    expect(commits.get('a1').branch).toBe('feature/a');
    expect(commits.get('b1')).toMatchObject({ branch: 'feature/b', parents: ['a1'] });
  });

  it('не показывает внутри ветки обновления из основной', () => {
    const commits = graph({
      commits: [at('a3', '18', 'u'), at('u', '16', 'a1', 'm3'), at('a1', '12', 'm2')],
      branches: [branch('feature/a', '2026-06-18', ['a3', 'u', 'a1'])],
    });
    expect(commits.has('u')).toBe(false);
    expect(commits.get('a3').parents).toEqual(['a1']);
    expect(commits.get('a1').parents).toEqual(['m2']);
  });

  it('без родителя находит место отхода по числу отставших коммитов или по дате', () => {
    const commits = graph({
      commits: [at('a9', '18', 'unknown'), at('b9', '12', 'unknown')],
      branches: [
        branch('feature/a', '2026-06-18', ['a9'], { behindBy: 2 }),
        branch('feature/b', '2026-06-12', ['b9'], { behindBy: null }),
      ],
    });
    expect(commits.get('a9').parents).toEqual(['m2']);
    expect(commits.get('b9').parents).toEqual(['m2']);
  });

  it('пропускает ветку без своих коммитов и пустой репозиторий', () => {
    const commits = graph({
      branches: [branch('fresh', '2026-06-20', [], { headSha: 'm4', behindBy: 0 })],
    });
    expect([...commits.values()].every((item) => item.branch === 'main')).toBe(true);
    expect(buildGraph({ commits: [], branches: [], pullRequests: [] }, [])).toEqual([]);
  });
});

describe('история для спринтов', () => {
  it('без ограничений отдаёт все коммиты, а не последние сто', () => {
    const shas = Array.from({ length: 130 }, (_, i) => `m${i}`);
    const data = snapshot({
      main: shas,
      commits: shas.map((sha, i) => commit(sha, '2026-06-01', { parents: [`m${i + 1}`] })),
    });
    data.branches[0].headSha = 'm0';
    expect(buildGraph(data, [])).toHaveLength(100);
    expect(buildGraph(data, [], NO_LIMITS)).toHaveLength(130);
  });

  it('знает, с какой даты загружена история', () => {
    const data = snapshot({ main: ['m4', 'm3'], commits: line.slice(0, 2) });
    expect(historyStart(data)).toBeNull();
    data.truncated.commits = true;
    expect(historyStart(data)).toBe('2026-06-15T10:00:00.000Z');
    // Сервер читал с этой даты: раньше неё смотреть нечего, позже — всё загружено.
    data.since = '2026-06-01T00:00:00Z';
    expect(historyStart(data)).toBe('2026-06-01T00:00:00.000Z');
  });
});
