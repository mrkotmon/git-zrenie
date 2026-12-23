import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAnalysis, runAnalysis } from './client.js';
import { createEngine } from './engine.js';
import { NOW, SPRINT, commit, snapshot } from '../test/snapshotFactory.js';

const data = snapshot({ main: ['1'], commits: [commit('1', '2026-06-20')] });

describe('engine', () => {
  it('пересчитывает отчёт по датам, не требуя снимок заново', () => {
    const run = createEngine();
    run('load', { key: 'a', snapshot: data });
    const commits = (sprint) => run('sprint', { key: 'a', now: NOW, sprint }).retro.commits;
    expect(commits(SPRINT)).toBe(1);
    expect(commits({ ...SPRINT, endAt: '2026-06-16T00:00:00Z' })).toBe(0);
    expect(run('addFiles', { key: 'a', files: { 1: [] } })).toBe(1);
    expect(run('onboarding', { key: 'a', now: NOW }).modules.coverage.commits).toBe(1);
  });

  it('помнит два последних репозитория', () => {
    const run = createEngine();
    for (const key of ['a', 'b', 'c']) run('load', { key, snapshot: data });
    expect(() => run('branches', { key: 'a', now: NOW })).toThrow('не загружены');
    expect(run('branches', { key: 'b', now: NOW })).toHaveLength(1);
    expect(() => run('toString', {})).toThrow('Неизвестная команда');
  });
});

describe('runAnalysis', () => {
  let workers;
  beforeEach(() => {
    resetAnalysis();
    workers = [];
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          this.postMessage = vi.fn();
          this.terminate = vi.fn();
          workers.push(this);
        }
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    resetAnalysis();
  });

  it('сопоставляет ответы воркера с запросами в любом порядке', async () => {
    const first = runAnalysis('branches', { key: 'a' });
    const second = runAnalysis('branches', { key: 'b' });
    const [worker] = workers;
    expect(workers).toHaveLength(1);
    worker.onmessage({ data: { id: 1, result: 'b' } });
    worker.onmessage({ data: { id: 0, error: 'нет данных' } });
    await expect(second).resolves.toBe('b');
    await expect(first).rejects.toThrow('нет данных');
  });

  it('после сбоя завершает ожидание и запускает новый воркер', async () => {
    const lost = runAnalysis('branches', { key: 'a' });
    workers[0].onerror();
    await expect(lost).rejects.toThrow('Расчёт прервался');
    expect(workers[0].terminate).toHaveBeenCalled();
    runAnalysis('branches', { key: 'a' });
    expect(workers).toHaveLength(2);
  });

  it('без поддержки Worker считает в основном потоке', async () => {
    vi.stubGlobal('Worker', undefined);
    await runAnalysis('load', { key: 'a', snapshot: data });
    await expect(runAnalysis('branches', { key: 'a', now: NOW })).resolves.toHaveLength(1);
    await expect(runAnalysis('branches', { key: 'z', now: NOW })).rejects.toThrow('не загружены');
  });
});

describe('analysis.worker', () => {
  it('отвечает на сообщение результатом или текстом ошибки', async () => {
    const postMessage = vi.spyOn(self, 'postMessage').mockImplementation(() => {});
    await import('./analysis.worker.js');
    self.onmessage({ data: { id: 1, command: 'load', payload: { key: 'a', snapshot: data } } });
    self.onmessage({ data: { id: 2, command: 'nope', payload: {} } });
    expect(postMessage.mock.calls).toEqual([
      [{ id: 1, result: { sprints: [] } }],
      [{ id: 2, error: 'Неизвестная команда nope' }],
    ]);
    self.onmessage = null;
    postMessage.mockRestore();
  });
});
