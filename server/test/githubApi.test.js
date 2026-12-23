import { describe, expect, it, vi } from 'vitest';
import { createGithubApi } from '../src/githubApi.js';

const response = (status, body) => ({
  ok: status < 300,
  status,
  json: () => Promise.resolve(body),
});

describe('createGithubApi', () => {
  it('отправляет токен и возвращает JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(200, { ok: 1 }));
    await expect(createGithubApi({ fetchImpl }).rest('tok', '/rate_limit')).resolves.toEqual({
      ok: 1,
    });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.github.com/rate_limit');
    expect(options.headers.Authorization).toBe('Bearer tok');
  });

  it.each([
    [401, 'github_token_missing', 409],
    [403, 'rate_limit', 429],
    [404, 'not_found', 404],
    [429, 'rate_limit', 429],
    [502, 'github_unavailable', 503],
  ])('ответ GitHub %i превращает в ошибку %s', async (status, code, answer) => {
    const api = createGithubApi({ fetchImpl: vi.fn().mockResolvedValue(response(status, {})) });
    await expect(api.rest('tok', '/x')).rejects.toMatchObject({ code, status: answer });
    await expect(api.graphql('tok', 'query')).rejects.toMatchObject({ code, status: answer });
  });

  it('сообщает о сетевом сбое', async () => {
    const api = createGithubApi({ fetchImpl: vi.fn().mockRejectedValue(new Error('offline')) });
    await expect(api.rest('tok', '/x')).rejects.toMatchObject({ code: 'github_unavailable' });
  });

  it('GraphQL: частичный ответ возвращает вместе с ошибками, лимит считает ошибкой', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(response(200, { data: { a: 1 }, errors: [{ type: 'NOT_FOUND' }] }))
      .mockResolvedValueOnce(response(200, { errors: [{ type: 'RATE_LIMITED' }] }))
      .mockResolvedValueOnce(response(200, {}));
    const api = createGithubApi({ fetchImpl });

    await expect(api.graphql('tok', 'query', { x: 1 })).resolves.toEqual({
      data: { a: 1 },
      errors: [{ type: 'NOT_FOUND' }],
    });
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
      query: 'query',
      variables: { x: 1 },
    });
    await expect(api.graphql('tok', 'query')).rejects.toMatchObject({ code: 'rate_limit' });
    await expect(api.graphql('tok', 'query')).rejects.toMatchObject({ code: 'github_unavailable' });
  });
});
