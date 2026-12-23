import { describe, expect, it } from 'vitest';
import { searchCommits } from './searchCommits.js';

const commits = [
  { sha: 'abc1234', author: 'ada', message: 'Отчёт по спринту', date: '2026-06-01T10:00:00Z' },
  { sha: 'def5678', author: 'Eve', message: 'Поиск\n\nCloses #12', date: '2026-06-03T10:00:00Z' },
  { sha: '9990000', message: undefined, date: '2026-06-02T10:00:00Z' },
];
const found = (query) => searchCommits(commits, query)?.map(({ sha }) => sha) ?? null;

describe('searchCommits', () => {
  it('ищет по автору, хешу и всему тексту сообщения', () => {
    expect(found('EVE')).toEqual(['def5678']);
    expect(found('abc12')).toEqual(['abc1234']);
    expect(found('closes #12')).toEqual(['def5678']);
    expect(found('отчет ada')).toEqual(['abc1234']);
  });

  it('хеш сравнивает с начала, а слова ищет все сразу', () => {
    expect(found('1234')).toEqual([]);
    expect(found('поиск ada')).toEqual([]);
  });

  it('новые коммиты идут первыми, короткий запрос не ищет', () => {
    expect(found('по')).toEqual(['def5678', 'abc1234']);
    expect(found(' п ')).toBeNull();
    expect(found('')).toBeNull();
  });
});
