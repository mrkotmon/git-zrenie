import { describe, expect, it } from 'vitest';
import { classifyBranches, reviewState } from './branches.js';
import { NOW, branch, merged, pull, review, snapshot } from '../test/snapshotFactory.js';

const status = (data, name) => {
  const found = classifyBranches(data, { now: NOW }).find((item) => item.name === name);
  return [found.kind, found.status, found.tone];
};

describe('classifyBranches', () => {
  it('различает основную, интеграционную и релизные ветки', () => {
    const data = snapshot({
      branches: [
        branch('develop', '2026-06-24'),
        branch('release/2.9', '2026-01-10'),
        branch('release/2.10', '2026-06-22'),
      ],
    });
    expect(status(data, 'main')).toEqual(['main', 'Основная', 'neutral']);
    expect(status(data, 'develop')).toEqual(['develop', 'Интеграция', 'info']);
    expect(status(data, 'release/2.10')).toEqual(['release', 'Стабилизация', 'warning']);
    // Давно без коммитов, но это поддержка старой версии, а не заброшенная работа.
    expect(status(data, 'release/2.9')).toEqual(['support', 'Поддержка', 'warning']);
  });

  it('в Git Flow не считает релизную main заброшенной', () => {
    const data = snapshot({ branches: [] });
    data.branches = [
      branch('develop', '2026-06-24', [], { isDefault: true }),
      branch('main', '2026-03-01', ['m1']),
    ];
    expect(status(data, 'develop')).toEqual(['develop', 'Основная', 'neutral']);
    expect(status(data, 'main')[0]).toBe('main');
  });

  it('считает ветку заброшенной с 14-го дня без коммитов', () => {
    const data = snapshot({
      branches: [
        branch('feature/a', '2026-06-10', ['a']),
        branch('feature/b', '2026-06-11', ['b']),
      ],
    });
    expect(status(data, 'feature/a')).toEqual(['stale', 'Заброшена · 14 дн.', 'danger']);
    expect(status(data, 'feature/b')).toEqual(['active', 'Активна', 'info']);
  });

  it('узнаёт слитую через squash ветку по PR', () => {
    const data = snapshot({
      branches: [branch('feature/a', '2026-05-01', ['a1', 'a0'])],
      pullRequests: [merged(1, 'feature/a', '2026-05-02', { headSha: 'a1' })],
    });
    expect(status(data, 'feature/a')).toEqual(['merged', 'Слита', 'success']);
  });

  it('не считает слитой ветку, в которую после слияния добавили коммиты', () => {
    const data = snapshot({
      branches: [branch('feature/a', '2026-06-23', ['a2', 'a1'])],
      pullRequests: [merged(1, 'feature/a', '2026-06-20', { headSha: 'a1' })],
    });
    expect(status(data, 'feature/a')[0]).toBe('active');
  });

  it('узнаёт ветку, слитую обычным merge без PR', () => {
    const data = snapshot({
      branches: [branch('feature/a', '2026-05-01', [], { aheadBy: 0, behindBy: 7 })],
    });
    expect(status(data, 'feature/a')[0]).toBe('merged');
  });

  it('показывает открытый PR, даже если коммитов давно не было', () => {
    const data = snapshot({
      branches: [branch('a', '2026-05-01', ['a']), branch('b', '2026-05-01', ['b'])],
      pullRequests: [pull(1, 'a'), pull(2, 'b', { isDraft: true })],
    });
    expect(status(data, 'a')).toEqual(['review', 'PR ждёт ревью', 'warning']);
    expect(status(data, 'b')).toEqual(['active', 'Черновик PR', 'info']);
  });

  it('без данных о ревью не утверждает, что PR его ждёт', () => {
    const data = snapshot({
      source: 'public',
      branches: [branch('a', '2026-06-20', ['a'])],
      pullRequests: [pull(1, 'a')],
    });
    expect(status(data, 'a')[1]).toBe('PR открыт');
  });

  it('не путает ветку форка с одноимённой веткой репозитория', () => {
    const data = snapshot({
      branches: [branch('patch-1', '2026-06-23', ['a'])],
      pullRequests: [pull(1, 'patch-1', { isFork: true })],
    });
    expect(status(data, 'patch-1')[0]).toBe('active');
  });

  it('не называет заброшенной ветку без даты или старше загруженных PR', () => {
    const data = snapshot({
      branches: [
        branch('no-date', null, [], { aheadBy: null, behindBy: null }),
        branch('old', '2026-01-01', ['o']),
      ],
      pullRequests: [pull(900, 'other', { updatedAt: '2026-04-01T00:00:00Z' })],
    });
    data.truncated.pullRequests = true;
    expect(status(data, 'no-date')[0]).toBe('unknown');
    expect(status(data, 'old')[0]).toBe('unknown');
    data.truncated.pullRequests = false;
    expect(status(data, 'old')[0]).toBe('stale');
    // Снимок с начала спринта тоже неполный, хотя сервер дочитал всё, что просили.
    data.since = '2026-04-01T00:00:00Z';
    expect(status(data, 'old')[0]).toBe('unknown');
  });
});

describe('reviewState', () => {
  const state = (...reviews) => reviewState(pull(1, 'a', { reviews }), NOW).state;

  it('берёт последнее решение каждого ревьюера', () => {
    expect(state()).toBe('waiting');
    expect(state(review('bob', 'commented', '2026-06-23'))).toBe('commented');
    expect(
      state(
        review('bob', 'changes_requested', '2026-06-21'),
        review('bob', 'approved', '2026-06-22'),
        review('bob', 'commented', '2026-06-23'),
      ),
    ).toBe('approved');
    expect(
      state(
        review('bob', 'approved', '2026-06-22'),
        review('eve', 'changes_requested', '2026-06-21'),
      ),
    ).toBe('changes');
  });

  it('не принимает ответ самого автора и будущие ревью', () => {
    expect(state(review('ada', 'commented', '2026-06-23'))).toBe('waiting');
    expect(state(review('bob', 'approved', '2026-06-30'))).toBe('waiting');
  });
});
