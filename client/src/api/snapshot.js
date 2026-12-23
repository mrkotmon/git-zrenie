import { isGithubViaServer, sessionKnown, setGithubViaServer } from './githubTransport.js';
import { getCommitDetails, getRateLimit, getRepoJson, GitHubApiError } from './github.js';

/**
 * Снимок репозитория для расчётов, формат — docs/api-github.md.
 * После входа его собирает сервер. Без входа собираем здесь из открытого REST API:
 * это 7 запросов вместо одного, без ревью, досок Projects и собственных коммитов веток.
 */

const RESERVE = 20;
const MAX_PUBLIC_HEADS = 10;
const MAX_PUBLIC_FILES = 25;
const MAX_SERVER_FILES = 300;
const FILES_BATCH = 100;

export function fromRestCommit(item) {
  return {
    sha: item.sha,
    message: item.commit?.message ?? '',
    author: {
      login: item.author?.login ?? null,
      name: item.commit?.author?.name ?? null,
      avatarUrl: item.author?.avatar_url ?? null,
    },
    authoredAt: item.commit?.author?.date ?? null,
    committedAt: item.commit?.committer?.date ?? item.commit?.author?.date ?? null,
    additions: 0,
    deletions: 0,
    changedFiles: null,
    parents: (item.parents ?? []).map((parent) => parent.sha),
  };
}

function fromRestPull(item) {
  return {
    number: item.number,
    title: item.title,
    body: item.body ?? '',
    url: item.html_url,
    state: item.merged_at ? 'merged' : item.state,
    isDraft: Boolean(item.draft),
    isFork: item.head?.repo?.full_name !== item.base?.repo?.full_name,
    headRef: item.head?.ref,
    headSha: item.head?.sha,
    baseRef: item.base?.ref,
    author: item.user?.login ?? null,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    mergedAt: item.merged_at,
    closedAt: item.closed_at,
    mergeSha: item.merged_at ? item.merge_commit_sha : null,
    additions: 0,
    deletions: 0,
    reviewDecision: null,
    requestedReviewers: (item.requested_reviewers ?? []).map((user) => user.login),
    reviews: [],
    closesIssues: [],
  };
}

function fromRestIssue(item) {
  return {
    number: item.number,
    title: item.title,
    url: item.html_url,
    state: item.state,
    stateReason: item.state_reason ?? null,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    closedAt: item.closed_at,
    assignees: (item.assignees ?? []).map((user) => user.login),
    labels: (item.labels ?? []).map((label) => label.name),
    project: null,
  };
}

/**
 * Собирает снимок из частей REST API.
 * heads: { sha: детали коммита } — для веток, чьи последние коммиты не входят в основную.
 */
export function assembleSnapshot({
  owner,
  name,
  repository = {},
  defaultBranch,
  branches,
  commits,
  pulls = [],
  issues = [],
  releases = [],
  tree = [],
  heads = {},
}) {
  const list = commits.map(fromRestCommit);
  const known = new Map(list.map((commit) => [commit.sha, commit]));

  const branchItems = branches.map((branch) => {
    const isDefault = branch.name === defaultBranch;
    const inDefault = known.get(branch.sha);
    const head = heads[branch.sha];
    return {
      name: branch.name,
      isDefault,
      headSha: branch.sha,
      lastCommitAt: inDefault?.committedAt ?? head?.date ?? null,
      lastAuthor: inDefault?.author.login ?? inDefault?.author.name ?? head?.author ?? null,
      // Последний коммит ветки уже в основной — значит, своих коммитов у неё нет.
      aheadBy: isDefault || inDefault ? 0 : null,
      behindBy: isDefault ? 0 : inDefault ? list.indexOf(inDefault) : null,
      commits: isDefault
        ? list.map((commit) => commit.sha)
        : !inDefault && head
          ? [branch.sha]
          : [],
      truncated: isDefault ? list.length >= 100 : !inDefault,
    };
  });

  for (const [sha, head] of Object.entries(heads)) {
    if (known.has(sha)) continue;
    list.push({
      sha,
      message: head.message ?? '',
      author: { login: head.author ?? null, name: null, avatarUrl: null },
      authoredAt: head.date,
      committedAt: head.date,
      additions: head.additions ?? 0,
      deletions: head.deletions ?? 0,
      changedFiles: head.files?.length ?? null,
      parents: head.parents ?? [],
    });
  }

  return {
    version: 1,
    source: 'public',
    fetchedAt: new Date().toISOString(),
    since: null,
    repository: {
      owner,
      name,
      url: `https://github.com/${owner}/${name}`,
      description: repository.description ?? null,
      defaultBranch,
      createdAt: repository.created_at ?? null,
      pushedAt: repository.pushed_at ?? null,
    },
    branches: branchItems,
    commits: list,
    pullRequests: pulls.map(fromRestPull),
    // В REST API pull request тоже приходит в списке issues.
    issues: issues.filter((item) => !item.pull_request).map(fromRestIssue),
    projectAccess: 'unavailable',
    releases: releases
      .filter((item) => !item.draft)
      .map((item) => ({
        tag: item.tag_name,
        name: item.name,
        url: item.html_url,
        publishedAt: item.published_at ?? item.created_at,
        isPrerelease: Boolean(item.prerelease),
      })),
    tree: (tree ?? [])
      .filter((item) => item.type === 'blob')
      .slice(0, 5000)
      .map((item) => ({ path: item.path, size: item.size })),
    truncated: {
      branches: branches.length >= 100,
      commits: commits.length >= 100,
      pullRequests: pulls.length >= 100,
      issues: issues.length >= 100,
      tree: false,
    },
  };
}

async function readPublicSnapshot(owner, name, { signal }) {
  const read = (suffix) => getRepoJson(owner, name, suffix, { signal });
  // Без релизов или задач снимок всё равно полезен; без самого репозитория — нет.
  const optional = (suffix, fallback) =>
    read(suffix).catch((error) => {
      if (error?.name === 'AbortError' || error.code === 'rate_limit') throw error;
      return fallback;
    });

  const repository = await read('');
  const [commits, branchList, pulls, issues, releases, tree] = await Promise.all([
    read('/commits?per_page=100'),
    read('/branches?per_page=100'),
    // Без списка PR слитая через squash ветка выглядела бы заброшенной, поэтому он обязателен.
    read('/pulls?state=all&sort=updated&direction=desc&per_page=100'),
    optional('/issues?state=all&sort=updated&per_page=100', []),
    optional('/releases?per_page=30', []),
    optional(`/git/trees/${encodeURIComponent(repository.default_branch)}?recursive=1`, {}),
  ]);

  const branches = branchList.map((item) => ({ name: item.name, sha: item.commit?.sha ?? null }));
  const inDefault = new Set(commits.map((commit) => commit.sha));
  const merged = new Set(pulls.filter((pull) => pull.merged_at).map((pull) => pull.head?.sha));
  // Дата последнего коммита нужна только веткам, про которые ещё ничего не известно.
  const unknown = branches
    .filter((branch) => branch.sha && !inDefault.has(branch.sha) && !merged.has(branch.sha))
    .map((branch) => branch.sha);
  const heads = await readDetails(owner, name, unknown, { signal, max: MAX_PUBLIC_HEADS });

  return assembleSnapshot({
    owner,
    name,
    repository,
    defaultBranch: repository.default_branch,
    branches,
    commits,
    pulls,
    issues,
    releases,
    tree: tree.tree,
    heads,
  });
}

/** Детали коммитов без входа: не больше max и не в ущерб следующим репозиториям. */
async function readDetails(owner, name, shas, { signal, max }) {
  if (shas.length === 0) return {};
  const remaining = await getRateLimit({ signal });
  if (remaining === null) return {};
  const queue = [...new Set(shas)].slice(0, Math.min(max, Math.max(0, remaining - RESERVE)));
  const result = {};
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length > 0) {
        const sha = queue.shift();
        try {
          result[sha] = await getCommitDetails(owner, name, sha, { signal });
        } catch (error) {
          if (error?.name === 'AbortError') throw error;
          if (error.code === 'rate_limit') queue.length = 0;
        }
      }
    }),
  );
  return result;
}

const SERVER_CODES = { unauthorized: 'unauthorized', github_unavailable: 'http_error' };

async function askServer(path, { signal, body } = {}) {
  let response;
  try {
    response = await fetch(`/api/github${path}`, {
      method: body ? 'POST' : 'GET',
      credentials: 'include',
      signal,
      ...(body
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : {}),
    });
  } catch (cause) {
    if (cause?.name === 'AbortError') throw cause;
    throw new GitHubApiError('network', 'Нет связи с сервером.', { cause });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    const code = data?.error ?? 'http_error';
    throw new GitHubApiError(
      SERVER_CODES[code] ?? code,
      data?.message ?? 'Сервер не смог прочитать GitHub.',
      { status: response.status },
    );
  }
  return data;
}

const repoPath = (owner, name) => `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;

/** Сессия кончилась или токен отозван: публичные данные можно прочитать и без них. */
const lostAccess = (error) => error.status === 401 || error.status === 409;

/** since — дата начала спринта, если его нет в последних 300 коммитах. */
export async function getSnapshot(owner, name, { signal, since = null } = {}) {
  await sessionKnown(signal);
  if (isGithubViaServer()) {
    try {
      const query = since ? `?since=${encodeURIComponent(since)}` : '';
      return await askServer(`${repoPath(owner, name)}/snapshot${query}`, { signal });
    } catch (error) {
      if (!lostAccess(error)) throw error;
      setGithubViaServer(false);
    }
  }
  return readPublicSnapshot(owner, name, { signal });
}

/** Файлы коммитов: { sha: [{ path, additions, deletions }] }, самые свежие — первыми. */
export async function getCommitFiles(owner, name, shas, { signal, viaServer }) {
  if (viaServer) {
    const files = {};
    const wanted = shas.slice(0, MAX_SERVER_FILES);
    for (let i = 0; i < wanted.length; i += FILES_BATCH) {
      const part = await askServer(`${repoPath(owner, name)}/commit-files`, {
        signal,
        body: { shas: wanted.slice(i, i + FILES_BATCH) },
      });
      Object.assign(files, part.files);
    }
    return files;
  }

  const details = await readDetails(owner, name, shas, { signal, max: MAX_PUBLIC_FILES });
  return Object.fromEntries(
    Object.entries(details).map(([sha, item]) => {
      return [sha, splitLines(item)];
    }),
  );
}

/** Без входа строки известны только для коммита целиком: делим их между файлами поровну. */
export function splitLines({ files = [], additions = 0, deletions = 0 }) {
  const share = files.length > 0 ? 1 / files.length : 0;
  return files.map((path) => ({
    path,
    additions: Math.round(additions * share),
    deletions: Math.round(deletions * share),
  }));
}
