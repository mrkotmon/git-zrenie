import { vi } from 'vitest';
import { GithubApiError } from '../src/githubApi.js';

const page = (nodes, next = null) => ({
  nodes,
  pageInfo: { hasNextPage: next !== null, endCursor: next },
});

export function commit(oid, date, extra = {}) {
  return {
    oid,
    message: `commit ${oid}`,
    authoredDate: date,
    committedDate: date,
    additions: 10,
    deletions: 2,
    changedFilesIfAvailable: 1,
    parents: { nodes: [] },
    author: { name: 'Ada', avatarUrl: null, user: { login: 'ada' } },
    ...extra,
  };
}

/** GitHub для тестов: отвечает на запросы snapshotQueries.js по имени операции. */
export function fakeGithubApi(overrides = {}) {
  const answers = {
    Repository: () => ({
      data: {
        repository: {
          databaseId: 1,
          name: 'app',
          owner: { login: 'team' },
          url: 'https://github.com/team/app',
          description: null,
          isPrivate: false,
          createdAt: '2026-01-01T00:00:00Z',
          pushedAt: '2026-12-20T00:00:00Z',
          defaultBranchRef: { name: 'main' },
          refs: page([
            { name: 'main', target: { oid: 'm2', committedDate: '2026-12-10T00:00:00Z' } },
            {
              name: 'feature/a',
              target: {
                oid: 'a2',
                committedDate: '2026-12-12T00:00:00Z',
                author: { name: 'Bob', user: null },
              },
            },
          ]),
          releases: {
            nodes: [
              {
                tagName: 'v1',
                name: 'One',
                url: 'u',
                createdAt: '2026-02-01',
                isPrerelease: false,
              },
              { tagName: 'v2', name: 'Draft', isDraft: true },
            ],
          },
        },
      },
      errors: [],
    }),
    History: () => ({
      data: {
        repository: {
          ref: {
            target: {
              history: page([
                commit('m2', '2026-12-10T00:00:00Z'),
                commit('m1', '2026-12-01T00:00:00Z'),
              ]),
            },
          },
        },
      },
      errors: [],
    }),
    Compare: () => ({
      data: {
        repository: {
          ref: {
            b0: {
              aheadBy: 2,
              behindBy: 1,
              commits: {
                nodes: [commit('a1', '2026-12-11T00:00:00Z'), commit('a2', '2026-12-12T00:00:00Z')],
              },
            },
          },
        },
      },
      errors: [],
    }),
    Pulls: () => ({
      data: {
        repository: {
          pullRequests: page([
            {
              number: 5,
              title: 'A',
              body: null,
              url: 'u5',
              state: 'OPEN',
              isDraft: false,
              isCrossRepository: false,
              headRefName: 'feature/a',
              headRefOid: 'a2',
              baseRefName: 'main',
              createdAt: '2026-12-12T00:00:00Z',
              updatedAt: '2026-12-13T00:00:00Z',
              mergedAt: null,
              closedAt: null,
              additions: 1,
              deletions: 1,
              reviewDecision: 'REVIEW_REQUIRED',
              author: { login: 'bob' },
              mergeCommit: null,
              reviewRequests: {
                nodes: [
                  { requestedReviewer: { __typename: 'User', login: 'ada' } },
                  { requestedReviewer: { __typename: 'Team' } },
                ],
              },
              reviews: {
                nodes: [
                  {
                    state: 'COMMENTED',
                    submittedAt: '2026-12-13T00:00:00Z',
                    author: { login: 'ada' },
                  },
                  { state: 'PENDING', submittedAt: null, author: { login: 'ada' } },
                ],
              },
              closingIssuesReferences: { nodes: [{ number: 9 }] },
            },
          ]),
        },
      },
      errors: [],
    }),
    Issues: () => ({
      data: {
        repository: {
          issues: page([
            {
              number: 9,
              title: 'Task',
              url: 'u9',
              state: 'OPEN',
              stateReason: null,
              createdAt: '2026-12-01T00:00:00Z',
              updatedAt: '2026-12-13T00:00:00Z',
              closedAt: null,
              assignees: { nodes: [{ login: 'bob' }] },
              labels: { nodes: [{ name: 'bug' }] },
            },
          ]),
        },
      },
      errors: [],
    }),
    Projects: () => ({
      data: {
        repository: {
          issues: page([
            {
              number: 9,
              projectItems: {
                nodes: [
                  {
                    isArchived: false,
                    project: { number: 3, title: 'Board', url: 'p' },
                    fieldValues: {
                      nodes: [
                        { __typename: 'ProjectV2ItemFieldTextValue' },
                        {
                          __typename: 'ProjectV2ItemFieldSingleSelectValue',
                          name: 'In progress',
                          updatedAt: '2026-12-05T00:00:00Z',
                          field: { name: 'Status' },
                        },
                        {
                          __typename: 'ProjectV2ItemFieldIterationValue',
                          title: 'Sprint 1',
                          startDate: '2026-12-01',
                          duration: 14,
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ]),
        },
      },
      errors: [],
    }),
    ...overrides.graphql,
  };

  return {
    graphql: vi.fn(async (_token, query, variables) => {
      const operation = query.match(/query (\w+)/)[1];
      return answers[operation](variables);
    }),
    rest: vi.fn(async (_token, path) => {
      if (overrides.rest) {
        const answer = overrides.rest(path);
        if (answer !== undefined) return answer;
      }
      if (path.includes('/git/trees/')) {
        return {
          truncated: false,
          tree: [
            { type: 'tree', path: 'src' },
            { type: 'blob', path: 'src/index.js', size: 10 },
          ],
        };
      }
      if (path.includes('/commits/')) {
        return {
          files: [{ filename: 'src/index.js', additions: 3, deletions: 1, status: 'modified' }],
        };
      }
      return { path };
    }),
  };
}

export const unavailable = () => new GithubApiError('github_unavailable', 'нет ответа', 503);
export { page };
