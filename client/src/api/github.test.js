import { describe, expect, it, vi } from 'vitest';
import {
  getCommitDetails,
  getRateLimit,
  getRepoBranches,
  getRepoCommits,
  getRepoMeta,
  GitHubApiError,
  GITHUB_ERROR,
} from './github.js';

const sampleCommit = {
  sha: 'abc123',
  parents: [{ sha: 'def456' }],
  commit: { message: 'Add the graph', author: { name: 'Ada', date: '2026-11-10T10:00:00Z' } },
  html_url: 'https://github.com/team/app/commit/abc123',
};

function mockResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  };
}

describe('P3.17: getRepoCommits', () => {
  it('загружает коммиты публичного репозитория без токена', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, [sampleCommit]));
    const commits = await getRepoCommits('team', 'app', { fetchImpl });

    expect(commits).toEqual([sampleCommit]);
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/team/app/commits?per_page=100');
    expect(options.method).toBe('GET');
    expect(options.headers.Accept).toBe('application/vnd.github+json');
    expect(options.headers).not.toHaveProperty('Authorization');
  });

  it('не возвращает более 100 коммитов', async () => {
    const list = Array.from({ length: 101 }, (_, index) => ({
      ...sampleCommit,
      sha: String(index),
    }));
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, list));

    expect(await getRepoCommits('team', 'app', { fetchImpl })).toHaveLength(100);
  });

  it('передаёт AbortSignal в fetch', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, []));
    await getRepoCommits('team', 'app', { signal: controller.signal, fetchImpl });

    expect(fetchImpl.mock.calls[0][1].signal).toBe(controller.signal);
  });

  it('сообщает о репозитории, который не найден (404)', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(404, { message: 'Not Found' }));

    await expect(getRepoCommits('team', 'missing', { fetchImpl })).rejects.toMatchObject({
      name: 'GitHubApiError',
      code: GITHUB_ERROR.NOT_FOUND,
      status: 404,
    });
  });

  it.each([403, 429])('обрабатывает ограничение GitHub API (%s)', async (status) => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(status, {}));
    await expect(getRepoCommits('team', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.RATE_LIMIT,
      status,
    });
  });

  it('отличает отсутствие сети от HTTP-ошибки', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(getRepoCommits('team', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.NETWORK,
      status: null,
    });
  });

  it('не превращает отмену запроса в ошибку сети', async () => {
    const abortError = new Error('Aborted');
    abortError.name = 'AbortError';
    const fetchImpl = vi.fn().mockRejectedValue(abortError);

    await expect(getRepoCommits('team', 'app', { fetchImpl })).rejects.toBe(abortError);
  });

  it('не превращает отмену при чтении JSON в ошибку формата', async () => {
    const abortError = new Error('Aborted while reading response');
    abortError.name = 'AbortError';
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockRejectedValue(abortError),
    });

    await expect(getRepoCommits('team', 'app', { fetchImpl })).rejects.toBe(abortError);
  });

  it('возвращает пустой массив, если коммитов нет', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, []));
    await expect(getRepoCommits('team', 'app', { fetchImpl })).resolves.toEqual([]);
  });

  it('обрабатывает неожиданный статус GitHub', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(502, {}));
    await expect(getRepoCommits('team', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.HTTP,
      status: 502,
    });
  });

  it('отклоняет ответ, который не является списком коммитов', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, { error: 'unexpected' }));
    await expect(getRepoCommits('team', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_RESPONSE,
    });
  });

  it('отклоняет невалидный JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: vi.fn().mockRejectedValue(new SyntaxError('Invalid JSON')),
    });
    await expect(getRepoCommits('team', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_RESPONSE,
    });
  });

  it('не принимает . и .. как имена владельца или репозитория', async () => {
    const fetchImpl = vi.fn();

    await expect(getRepoCommits('team', '..', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_REPOSITORY,
    });
    await expect(getRepoCommits('.', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_REPOSITORY,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('не позволяет внедрить дополнительные сегменты URL', async () => {
    const fetchImpl = vi.fn();
    await expect(getRepoCommits('team/other', 'app', { fetchImpl })).rejects.toBeInstanceOf(
      GitHubApiError,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('getRepoMeta', () => {
  it('возвращает основную ветку', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, { default_branch: 'main' }));

    await expect(getRepoMeta('team', 'app', { fetchImpl })).resolves.toEqual({
      defaultBranch: 'main',
    });
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.github.com/repos/team/app');
  });

  it('отклоняет ответ без default_branch', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, {}));
    await expect(getRepoMeta('team', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_RESPONSE,
    });
  });
});

describe('getRepoBranches', () => {
  it('возвращает имя и sha последнего коммита ветки', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      mockResponse(200, [
        { name: 'main', commit: { sha: 'a1' } },
        { name: 'feature/x', commit: { sha: 'b2' } },
      ]),
    );

    await expect(getRepoBranches('team', 'app', { fetchImpl })).resolves.toEqual([
      { name: 'main', sha: 'a1' },
      { name: 'feature/x', sha: 'b2' },
    ]);
    expect(fetchImpl.mock.calls[0][0]).toBe(
      'https://api.github.com/repos/team/app/branches?per_page=100',
    );
  });

  it('отклоняет ответ, который не является списком веток', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, {}));
    await expect(getRepoBranches('team', 'app', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_RESPONSE,
    });
  });
});

describe('getCommitDetails', () => {
  const sha = 'a1b2c3d';

  it('возвращает статистику и список файлов коммита', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      mockResponse(200, {
        stats: { additions: 5, deletions: 2 },
        files: [{ filename: 'README.md' }, { filename: 'old.js', status: 'removed' }],
      }),
    );

    await expect(getCommitDetails('team', 'app', sha, { fetchImpl })).resolves.toEqual({
      message: '',
      author: null,
      date: null,
      htmlUrl: null,
      parents: [],
      additions: 5,
      deletions: 2,
      files: ['README.md', 'old.js'],
      deletedFiles: ['old.js'],
    });
    expect(fetchImpl.mock.calls[0][0]).toBe(`https://api.github.com/repos/team/app/commits/${sha}`);
  });

  it('возвращает автора, дату, сообщение и ссылку на коммит', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      mockResponse(200, {
        commit: {
          message: 'Добавить граф',
          author: { name: 'Ada', date: '2026-11-10T10:00:00Z' },
          committer: { date: '2026-11-11T10:00:00Z' },
        },
        author: { login: 'ada' },
        html_url: 'https://github.com/team/app/commit/a1b2c3d',
        parents: [{ sha: 'def456' }],
        stats: { additions: 1, deletions: 0 },
        files: [],
      }),
    );

    await expect(getCommitDetails('team', 'app', sha, { fetchImpl })).resolves.toMatchObject({
      message: 'Добавить граф',
      author: 'ada',
      date: '2026-11-10T10:00:00Z',
      htmlUrl: 'https://github.com/team/app/commit/a1b2c3d',
      parents: ['def456'],
    });
  });

  it('использует имя автора и дату коммиттера, если других данных нет', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      mockResponse(200, {
        commit: {
          message: 'Без аккаунта',
          author: { name: 'Ada' },
          committer: { date: '2026-11-12T10:00:00Z' },
        },
        stats: { additions: 1, deletions: 0 },
      }),
    );

    await expect(getCommitDetails('team', 'app', sha, { fetchImpl })).resolves.toMatchObject({
      message: 'Без аккаунта',
      author: 'Ada',
      date: '2026-11-12T10:00:00Z',
      htmlUrl: null,
    });
  });

  it('проверяет sha до запроса', async () => {
    const fetchImpl = vi.fn();
    await expect(getCommitDetails('team', 'app', '../bad', { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_REPOSITORY,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('отклоняет ответ без статистики', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(200, {}));
    await expect(getCommitDetails('team', 'app', sha, { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.INVALID_RESPONSE,
    });
  });

  it('сообщает о ненайденном коммите', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(404, {}));
    await expect(getCommitDetails('team', 'app', sha, { fetchImpl })).rejects.toMatchObject({
      code: GITHUB_ERROR.NOT_FOUND,
      status: 404,
    });
  });
});

describe('getRateLimit', () => {
  it('возвращает остаток лимита', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(mockResponse(200, { resources: { core: { remaining: 37 } } }));
    await expect(getRateLimit({ fetchImpl })).resolves.toBe(37);
  });

  it('возвращает null, если лимит не удалось узнать', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(mockResponse(500, {}));
    await expect(getRateLimit({ fetchImpl })).resolves.toBeNull();
    const broken = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(getRateLimit({ fetchImpl: broken })).resolves.toBeNull();
  });
});
