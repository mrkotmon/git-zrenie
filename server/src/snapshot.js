import { GithubApiError } from './githubApi.js';
import {
  HISTORY_QUERY,
  ISSUES_QUERY,
  PROJECTS_QUERY,
  PULLS_QUERY,
  REPOSITORY_QUERY,
  branchHistoryQuery,
  compareQuery,
} from './snapshotQueries.js';

const DEFAULT_COMMITS = 300;
// Для старого спринта историю читаем от его начала, но не бесконечно.
const MAX_COMMITS_SINCE = 1000;
const MAX_BRANCH_PAGES = 3;
const MAX_COMPARED_BRANCHES = 40;
const COMPARE_BATCH = 5;
const COMMITS_PER_BRANCH = 30;
const MAX_LIST_PAGES = 2;
const MAX_LIST_PAGES_SINCE = 6;
const MAX_TREE_FILES = 5000;
const MESSAGE_LIMIT = 2000;
const MIN_PAGE = 20;

const nodes = (connection) => (connection?.nodes ?? []).filter(Boolean);

function toCommit(node) {
  return {
    sha: node.oid,
    message: String(node.message ?? '').slice(0, MESSAGE_LIMIT),
    author: {
      login: node.author?.user?.login ?? null,
      name: node.author?.name ?? null,
      avatarUrl: node.author?.avatarUrl ?? null,
    },
    authoredAt: node.authoredDate,
    committedAt: node.committedDate,
    additions: node.additions ?? 0,
    deletions: node.deletions ?? 0,
    changedFiles: node.changedFilesIfAvailable ?? null,
    parents: nodes(node.parents).map((parent) => parent.oid),
  };
}

function toPull(node) {
  return {
    number: node.number,
    title: node.title,
    body: String(node.body ?? '').slice(0, MESSAGE_LIMIT),
    url: node.url,
    state: node.state.toLowerCase(),
    isDraft: node.isDraft,
    // Ветка форка может называться так же, как наша, — связывать их нельзя.
    isFork: node.isCrossRepository,
    headRef: node.headRefName,
    headSha: node.headRefOid,
    baseRef: node.baseRefName,
    author: node.author?.login ?? null,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    mergedAt: node.mergedAt,
    closedAt: node.closedAt,
    mergeSha: node.mergeCommit?.oid ?? null,
    additions: node.additions,
    deletions: node.deletions,
    reviewDecision: node.reviewDecision?.toLowerCase() ?? null,
    requestedReviewers: nodes(node.reviewRequests)
      .map((request) => request.requestedReviewer?.login)
      .filter(Boolean),
    reviews: nodes(node.reviews)
      .filter((review) => review.submittedAt)
      .map((review) => ({
        author: review.author?.login ?? null,
        state: review.state.toLowerCase(),
        submittedAt: review.submittedAt,
      })),
    closesIssues: nodes(node.closingIssuesReferences).map((issue) => issue.number),
  };
}

function toIssue(node) {
  return {
    number: node.number,
    title: node.title,
    url: node.url,
    state: node.state.toLowerCase(),
    stateReason: node.stateReason?.toLowerCase() ?? null,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    closedAt: node.closedAt,
    assignees: nodes(node.assignees).map((user) => user.login),
    labels: nodes(node.labels).map((label) => label.name),
    project: null,
  };
}

/** Статус и итерация задачи на доске. Если досок несколько, берём первую со статусом. */
function toProject(items) {
  const boards = nodes(items)
    .filter((item) => !item.isArchived && item.project)
    .map((item) => {
      const values = nodes(item.fieldValues);
      const status = values.find(
        (value) =>
          value.__typename === 'ProjectV2ItemFieldSingleSelectValue' &&
          /^(status|статус)$/i.test(value.field?.name ?? ''),
      );
      const iteration = values.find(
        (value) => value.__typename === 'ProjectV2ItemFieldIterationValue',
      );
      return {
        title: item.project.title,
        url: item.project.url,
        status: status?.name ?? null,
        statusChangedAt: status?.updatedAt ?? null,
        iteration: iteration
          ? {
              title: iteration.title,
              startDate: iteration.startDate,
              durationDays: iteration.duration,
            }
          : null,
      };
    });
  return boards.find((board) => board.status) ?? boards[0] ?? null;
}

/**
 * Собственные коммиты ветки. Лучший источник — сравнение с основной. Если GitHub его не дал,
 * берём последние коммиты ветки без тех, что есть в основной, а в крайнем случае — один последний.
 */
function branchCommits(ref, { comparison, recent, mainOrder, knownFrom }) {
  if (comparison) {
    const own = nodes(comparison.commits);
    const { aheadBy, behindBy } = comparison;
    return { own, aheadBy, behindBy, truncated: aheadBy > own.length };
  }
  const behind = mainOrder.get(ref.target?.oid);
  if (behind !== undefined) return { own: [], aheadBy: 0, behindBy: behind, truncated: false };

  const list = recent ?? (ref.target?.committedDate ? [ref.target] : []);
  const own = list.filter((node) => !mainOrder.has(node.oid) && node.committedDate >= knownFrom);
  // Дошли до общего с основной коммита — значит, прочитали ветку целиком.
  const complete = list.some((node) => mainOrder.has(node.oid));
  return { own, aheadBy: complete ? own.length : null, behindBy: null, truncated: !complete };
}

async function mapLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/**
 * Снимок публичного репозитория: всё, что нужно графу, экрану новичка и экрану спринта.
 * Формат описан в docs/api-github.md. since — начало самого раннего нужного спринта.
 */
export async function buildSnapshot(
  api,
  token,
  { owner, name, since = null, onWarning = () => {} },
) {
  const variables = { owner, name };

  /** Читает страницы списка; если GitHub не успевает ответить, уменьшает страницу. */
  async function readPages({ query, extra = {}, pick, first, maxItems, done = () => false }) {
    const items = [];
    let after = null;
    let size = first;
    for (;;) {
      let result;
      try {
        result = await api.graphql(token, query, { ...variables, ...extra, first: size, after });
      } catch (error) {
        if (error.code !== 'github_unavailable' || size <= MIN_PAGE) throw error;
        size = Math.max(MIN_PAGE, Math.floor(size / 2));
        continue;
      }
      const page = pick(result.data);
      if (!page) return { items, truncated: false, errors: result.errors };
      items.push(...nodes(page));
      if (!page.pageInfo.hasNextPage || done(items)) return { items, truncated: false, errors: [] };
      if (items.length >= maxItems) return { items, truncated: true, errors: [] };
      after = page.pageInfo.endCursor;
    }
  }

  // 1. Репозиторий, список веток, релизы.
  const refs = [];
  let repository = null;
  let refsAfter = null;
  let branchesTruncated = false;
  for (let page = 0; page < MAX_BRANCH_PAGES; page += 1) {
    const { data, errors } = await api.graphql(token, REPOSITORY_QUERY, {
      ...variables,
      refsAfter,
    });
    if (!data?.repository) {
      if (errors.some((error) => error.type === 'NOT_FOUND') || errors.length === 0) {
        throw new GithubApiError('not_found', 'Публичный репозиторий не найден.', 404);
      }
      throw new GithubApiError('github_unavailable', 'GitHub не отдал данные репозитория.', 503);
    }
    repository ??= data.repository;
    const connection = data.repository.refs;
    refs.push(...nodes(connection));
    branchesTruncated = connection?.pageInfo.hasNextPage ?? false;
    if (!branchesTruncated) break;
    refsAfter = connection.pageInfo.endCursor;
  }
  if (repository.isPrivate) {
    throw new GithubApiError('not_found', 'Приватные репозитории не поддерживаются.', 404);
  }

  const defaultBranch = repository.defaultBranchRef?.name ?? null;
  const base = `refs/heads/${defaultBranch}`;
  const others = refs
    .filter((ref) => ref.name !== defaultBranch)
    .sort((a, b) =>
      String(b.target?.committedDate ?? '').localeCompare(String(a.target?.committedDate ?? '')),
    );

  // 2. Остальное не зависит друг от друга и читается параллельно.
  const listLimit = 50 * (since ? MAX_LIST_PAGES_SINCE : MAX_LIST_PAGES);
  // Списки отсортированы по дате изменения: дошли до записей старше спринта — хватит.
  const reachedSince = (items) => Boolean(since) && items.at(-1)?.updatedAt < since;

  const readHistory = () =>
    readPages({
      query: HISTORY_QUERY,
      extra: { ref: base, since },
      pick: (data) => data?.repository?.ref?.target?.history,
      first: 100,
      maxItems: since ? MAX_COMMITS_SINCE : DEFAULT_COMMITS,
    });

  /**
   * Читает ветки пачками. ask строит запрос, pick достаёт ответ по ветке или null.
   * Возвращает найденное; о пропусках сообщает в журнал — иначе ветки пропадали бы молча.
   */
  const readBranches = async (refsToRead, size, { step, ask, pick }) => {
    const batches = [];
    for (let i = 0; i < refsToRead.length; i += size) batches.push(refsToRead.slice(i, i + size));
    const result = new Map();
    const problems = new Set();
    await mapLimit(batches, 3, async (batch) => {
      try {
        const { data, errors } = await ask(batch);
        for (const error of errors) problems.add(error.message ?? error.type);
        batch.forEach((ref, index) => {
          const found = pick(data, index);
          if (found) result.set(ref.name, found);
        });
      } catch (error) {
        // Без ответа ветка останется в списке с одним последним коммитом.
        if (error.code !== 'github_unavailable') throw error;
        problems.add(error.message);
      }
    });
    const missing = refsToRead.length - result.size;
    if (missing > 0) onWarning({ step, missing, problems: [...problems].slice(0, 5) });
    return result;
  };

  const readComparisons = (list) =>
    readBranches(list, COMPARE_BATCH, {
      step: 'compare',
      ask: (batch) =>
        api.graphql(token, compareQuery(batch.length), {
          ...variables,
          base,
          commits: COMMITS_PER_BRANCH,
          ...Object.fromEntries(batch.map((ref, i) => [`h${i}`, ref.name])),
        }),
      pick: (data, index) => {
        const comparison = data?.repository?.ref?.[`b${index}`];
        // Бывает, что счётчик пришёл, а сами коммиты — нет: такой ответ неполный.
        const empty = comparison?.aheadBy > 0 && nodes(comparison.commits).length === 0;
        return empty ? null : comparison;
      },
    });

  const readBranchHistory = (list) =>
    readBranches(list, COMPARE_BATCH, {
      step: 'branch-history',
      ask: (batch) =>
        api.graphql(token, branchHistoryQuery(batch.length), {
          ...variables,
          commits: COMMITS_PER_BRANCH,
          ...Object.fromEntries(batch.map((ref, i) => [`h${i}`, `refs/heads/${ref.name}`])),
        }),
      pick: (data, index) => {
        const found = nodes(data?.repository?.[`b${index}`]?.target?.history);
        return found.length > 0 ? found : null;
      },
    });

  const readList = (query, field, extraDone) =>
    readPages({
      query,
      pick: (data) => data?.repository?.[field],
      first: 50,
      maxItems: listLimit,
      done: extraDone,
    });

  const readProjects = async () => {
    try {
      const { items, errors } = await readPages({
        query: PROJECTS_QUERY,
        pick: (data) => data?.repository?.issues,
        first: 50,
        maxItems: listLimit,
      });
      if (errors.length > 0) {
        const denied = errors.some((error) => error.type === 'INSUFFICIENT_SCOPES');
        return { access: denied ? 'missing_scope' : 'unavailable', items: [] };
      }
      return { access: 'ok', items };
    } catch (error) {
      if (error.code !== 'github_unavailable') throw error;
      return { access: 'unavailable', items: [] };
    }
  };

  const [history, comparisons, pulls, issues, projects] = await Promise.all([
    defaultBranch ? readHistory() : { items: [], truncated: false },
    defaultBranch ? readComparisons(others.slice(0, MAX_COMPARED_BRANCHES)) : new Map(),
    readList(PULLS_QUERY, 'pullRequests', reachedSince),
    readList(ISSUES_QUERY, 'issues', reachedSince),
    readProjects(),
  ]);

  const notCompared = defaultBranch
    ? others.slice(0, MAX_COMPARED_BRANCHES).filter((ref) => !comparisons.has(ref.name))
    : [];
  const branchHistory = await readBranchHistory(notCompared);

  // 3. Дерево файлов нужно маршруту чтения; без него остальной снимок всё равно полезен.
  let tree = [];
  let treeTruncated = false;
  const headSha = refs.find((ref) => ref.name === defaultBranch)?.target?.oid;
  const treeSha = headSha ?? history.items[0]?.oid;
  if (treeSha) {
    try {
      const raw = await api.rest(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/git/trees/${treeSha}?recursive=1`,
      );
      const files = (raw.tree ?? []).filter((item) => item.type === 'blob');
      tree = files.slice(0, MAX_TREE_FILES).map((item) => ({ path: item.path, size: item.size }));
      treeTruncated = Boolean(raw.truncated) || files.length > MAX_TREE_FILES;
    } catch (error) {
      if (!['github_unavailable', 'not_found'].includes(error.code)) throw error;
    }
  }

  const commits = new Map(history.items.map((node) => [node.oid, toCommit(node)]));
  const branches = [];
  if (defaultBranch) {
    branches.push({
      name: defaultBranch,
      isDefault: true,
      headSha: treeSha ?? null,
      lastCommitAt: history.items[0]?.committedDate ?? null,
      lastAuthor: history.items[0]?.author?.user?.login ?? history.items[0]?.author?.name ?? null,
      aheadBy: 0,
      behindBy: 0,
      commits: history.items.map((node) => node.oid),
      truncated: history.truncated,
    });
  }
  const mainOrder = new Map(history.items.map((node, index) => [node.oid, index]));
  // Раньше этой даты история основной ветки не прочитана: чьи коммиты старше, сказать нельзя.
  const knownFrom = history.truncated ? history.items.at(-1).committedDate : '';
  for (const ref of others) {
    const { own, aheadBy, behindBy, truncated } = branchCommits(ref, {
      comparison: comparisons.get(ref.name),
      recent: branchHistory.get(ref.name),
      mainOrder,
      knownFrom,
    });
    for (const node of own) if (!commits.has(node.oid)) commits.set(node.oid, toCommit(node));
    branches.push({
      name: ref.name,
      isDefault: false,
      headSha: ref.target?.oid ?? null,
      lastCommitAt: ref.target?.committedDate ?? null,
      lastAuthor: ref.target?.author?.user?.login ?? ref.target?.author?.name ?? null,
      // null — GitHub не сравнил ветку с основной.
      aheadBy,
      behindBy,
      // Только собственные коммиты ветки, которых нет в основной; новые идут первыми.
      commits: own
        .toSorted((a, b) => b.committedDate.localeCompare(a.committedDate))
        .map((node) => node.oid),
      truncated,
    });
  }

  const boards = new Map(projects.items.map((node) => [node.number, toProject(node.projectItems)]));

  return {
    version: 1,
    source: 'server',
    fetchedAt: new Date().toISOString(),
    since,
    repository: {
      owner: repository.owner.login,
      name: repository.name,
      url: repository.url,
      description: repository.description,
      defaultBranch,
      createdAt: repository.createdAt,
      pushedAt: repository.pushedAt,
    },
    branches,
    commits: [...commits.values()],
    pullRequests: pulls.items.map(toPull),
    issues: issues.items.map((node) => ({
      ...toIssue(node),
      project: boards.get(node.number) ?? null,
    })),
    projectAccess: projects.access,
    releases: nodes(repository.releases)
      .filter((release) => !release.isDraft)
      .map((release) => ({
        tag: release.tagName,
        name: release.name,
        url: release.url,
        publishedAt: release.publishedAt ?? release.createdAt,
        isPrerelease: release.isPrerelease,
      })),
    tree,
    truncated: {
      branches: branchesTruncated,
      commits: history.truncated,
      pullRequests: pulls.truncated,
      issues: issues.truncated,
      tree: treeTruncated,
    },
  };
}

/** Файлы коммитов: GraphQL их не отдаёт, поэтому по одному запросу REST на коммит. */
export async function readCommitFiles(api, token, { owner, name, shas, cache }) {
  const files = {};
  const repo = `${owner}/${name}`.toLowerCase();
  let failure = null;
  await mapLimit([...new Set(shas)], 8, async (sha) => {
    const key = `${repo}:${sha}`;
    const cached = cache.get(key);
    if (cached) {
      files[sha] = cached;
      return;
    }
    if (failure) return;
    try {
      const commit = await api.rest(
        token,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commits/${sha}`,
      );
      files[sha] = (commit.files ?? []).map((file) => ({
        path: file.filename,
        additions: file.additions ?? 0,
        deletions: file.deletions ?? 0,
        status: file.status,
      }));
      cache.set(key, files[sha]);
    } catch (error) {
      // Не нашли один коммит — остальные нужны; кончился лимит или токен — дальше бесполезно.
      if (error.code !== 'not_found') failure = error;
    }
  });
  if (failure && Object.keys(files).length === 0) throw failure;
  return files;
}
