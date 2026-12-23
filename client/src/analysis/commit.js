import { classifyBranches } from './branches.js';
import { headline } from './common.js';
import { ownerOfPath, isGenerated, modulePath } from './modules.js';
import { linkTask } from './tasks.js';

/** PR коммита: по коммиту слияния, по ветке или по «(#12)», которое GitHub дописывает при squash. */
function pullOf(commit, branch, snapshot) {
  const pulls = snapshot.pullRequests.filter((pull) => !pull.isFork);
  const squash = /\(#(\d+)\)$/.exec(headline(commit.message));
  return (
    snapshot.pullRequests.find((pull) => pull.mergeSha === commit.sha) ??
    (squash && snapshot.pullRequests.find((pull) => pull.number === Number(squash[1]))) ??
    (branch && !branch.isDefault
      ? (pulls.find((pull) => pull.headRef === branch.name && pull.state === 'open') ??
        pulls.find((pull) => pull.headRef === branch.name && pull.headSha === branch.headSha))
      : null) ??
    null
  );
}

/** Владелец папки, в которой коммит изменил больше всего строк. */
function ownerOf(files, modules) {
  const lines = new Map();
  for (const file of files ?? []) {
    if (isGenerated(file.path)) continue;
    const module = modulePath(file.path);
    lines.set(module, (lines.get(module) ?? 0) + file.additions + file.deletions);
  }
  const [main] = [...lines].sort((a, b) => b[1] - a[1]);
  const owner = main && ownerOfPath(modules, `${main[0] === '/' ? '' : main[0]}file`);
  return owner ? { login: owner.author, share: owner.share, module: main[0] } : null;
}

/** Доля строк коммита среди всех коммитов его ветки. */
function contributionOf(commit, siblings, bySha) {
  const size = ({ additions, deletions }) => additions + deletions;
  const known = siblings.map((sha) => bySha.get(sha)).filter(Boolean);
  const total = known.reduce((sum, item) => sum + size(item), 0);
  return known.includes(commit) && total > 0 ? size(commit) / total : null;
}

/**
 * Детали коммита для панели графа: задача, PR, кого спросить и состояние ветки.
 * branchName и siblings — ветка коммита на графе и все её коммиты, paths — его файлы, если
 * сервер не прочитал их вместе с остальными (так бывает у merge и старых коммитов).
 */
export function describeCommit(
  snapshot,
  files,
  modules,
  { sha, branchName = null, siblings = [], paths = [], now = Date.now() },
) {
  const bySha = new Map(snapshot.commits.map((commit) => [commit.sha, commit]));
  const commit = bySha.get(sha);
  if (!commit) return null;
  const branch = snapshot.branches.find((item) => item.name === branchName) ?? null;
  const pull = pullOf(commit, branch, snapshot);
  const status = branch && classifyBranches(snapshot, { now }).find((b) => b.name === branch.name);

  const tasks = snapshot.issues.filter((issue) => {
    const { commits, pulls } = linkTask(issue, snapshot);
    return commits.includes(commit) || pulls.includes(pull);
  });

  return {
    sha,
    tasks: tasks.map(({ number, title, url }) => ({ number, title, url })),
    pull: pull && {
      number: pull.number,
      title: pull.title,
      url: pull.url,
      state: pull.state,
      headRef: pull.headRef,
      baseRef: pull.baseRef,
      mergedAt: pull.mergedAt,
      isMerge: pull.mergeSha === sha,
    },
    owner: ownerOf(
      files[sha] ?? paths.map((path) => ({ path, additions: 1, deletions: 0 })),
      modules,
    ),
    // Без входа у ветки виден один коммит: его доля ничего бы не значила.
    contribution:
      branch && !branch.isDefault && !branch.truncated && snapshot.source === 'server'
        ? contributionOf(commit, siblings, bySha)
        : null,
    branch: status && { kind: status.kind, idleDays: status.idleDays },
  };
}
