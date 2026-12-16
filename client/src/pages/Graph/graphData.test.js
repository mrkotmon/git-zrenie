import { describe, expect, it } from 'vitest';
import { COMMITS } from './graphData.js';

const byBranch = (name) =>
  COMMITS.filter((commit) => commit.branch === name).sort(
    (a, b) => Date.parse(a.date) - Date.parse(b.date),
  );

describe('graphData', () => {
  it('связывает ветку с main ответвлением и слиянием', () => {
    const bySha = new Map(COMMITS.map((commit) => [commit.sha, commit]));
    const main = byBranch('main');
    const feature = byBranch('feature/search');

    const forkParent = bySha.get(feature[0].parents[0]);
    expect(forkParent?.branch).toBe('main');

    const head = feature[feature.length - 1];
    const mergeCommit = main.find((commit) => commit.parents.includes(head.sha));
    expect(mergeCommit).toBeDefined();
    expect(mergeCommit.parents.length).toBeGreaterThan(1);
  });

  it('оставляет заброшенную ветку без слияния, а ветки запоминают родителей', () => {
    const abandoned = byBranch('feature/graph-v2');
    const head = abandoned[abandoned.length - 1];

    expect(COMMITS.some((commit) => commit.parents.includes(head.sha))).toBe(false);
    expect(abandoned.every((commit) => Array.isArray(commit.parents))).toBe(true);
    expect(byBranch('main').some((commit) => commit.parents.length > 1)).toBe(true);
  });
});
