import { LIMITS, daysBetween, daysText, time } from './common.js';

const INTEGRATION = /^(develop|development|dev)$/i;
const RELEASE = /^(release|releases|support|maintenance)[/_-]|^v?\d+(\.\d+)*\.x$/i;
const HOTFIX = /^(hotfix|hot-fix)[/_-]/i;

export function branchRole(branch, { gitflow = false } = {}) {
  // Git Flow: команда работает в develop, а main хранит только релизы.
  if (gitflow && /^(main|master)$/.test(branch.name)) return 'main';
  if (INTEGRATION.test(branch.name)) return 'develop';
  if (branch.isDefault) return 'main';
  if (RELEASE.test(branch.name)) return 'release';
  if (HOTFIX.test(branch.name)) return 'hotfix';
  return 'feature';
}

/** Ветки, которые живут долго: их нельзя назвать слитыми или заброшенными. */
export const isLongLived = (role) => role === 'main' || role === 'develop' || role === 'release';

/** Порядок версий по убыванию: release/2.10 новее release/2.9. */
function compareVersions(a, b) {
  return b.localeCompare(a, 'en', { numeric: true });
}

/** Ожидает ли PR ревью: открыт, не черновик, и никто, кроме автора, ещё не ответил. */
export function reviewState(pull, asOf) {
  const reviews = pull.reviews.filter(
    (review) => review.author !== pull.author && time(review.submittedAt) <= asOf,
  );
  const last = new Map();
  for (const review of reviews.toSorted((a, b) => time(a.submittedAt) - time(b.submittedAt))) {
    // Комментарий не отменяет вынесенного решения.
    if (review.state === 'commented' && last.has(review.author)) continue;
    last.set(review.author, review);
  }
  const decisions = [...last.values()];
  const changes = decisions.filter((review) => review.state === 'changes_requested');
  const approvals = decisions.filter((review) => review.state === 'approved');
  if (changes.length > 0) {
    return { state: 'changes', since: Math.max(...changes.map((r) => time(r.submittedAt))) };
  }
  if (approvals.length > 0) {
    return { state: 'approved', since: Math.min(...approvals.map((r) => time(r.submittedAt))) };
  }
  if (reviews.length > 0) {
    return { state: 'commented', since: Math.max(...reviews.map((r) => time(r.submittedAt))) };
  }
  return { state: 'waiting', since: time(pull.createdAt) };
}

export function isOpenAt(pull, asOf) {
  const closed = time(pull.closedAt ?? pull.mergedAt);
  return time(pull.createdAt) <= asOf && (closed === null || closed > asOf);
}

const STATUS = {
  main: { status: 'Основная', tone: 'neutral' },
  develop: { status: 'Интеграция', tone: 'info' },
  active: { status: 'Активна', tone: 'info' },
  merged: { status: 'Слита', tone: 'success' },
  unknown: { status: 'Ветка', tone: 'info' },
};

/**
 * Роль и состояние каждой ветки.
 * kind: main | develop | release | support | active | review | merged | stale | unknown
 */
export function classifyBranches(snapshot, { now = Date.now() } = {}) {
  // Форки пропускаем: их ветка может называться так же, как наша.
  const pulls = snapshot.pullRequests.filter((pull) => !pull.isFork);
  const gitflow = snapshot.branches.some((b) => b.isDefault && INTEGRATION.test(b.name));
  // Список PR мог загрузиться не весь (или только с начала спринта).
  // Про ветки старше него нельзя сказать, слиты ли они.
  const pullsKnownSince =
    snapshot.truncated?.pullRequests || snapshot.since
      ? Math.min(...snapshot.pullRequests.map((pull) => time(pull.updatedAt)))
      : -Infinity;
  const reviewsKnown = snapshot.source === 'server';
  const releases = snapshot.branches
    .filter((branch) => branchRole(branch) === 'release')
    .map((branch) => branch.name)
    .sort(compareVersions);

  return snapshot.branches.map((branch) => {
    const role = branchRole(branch, { gitflow });
    const own = pulls.filter((pull) => pull.headRef === branch.name);
    const open = own.find((pull) => pull.state === 'open') ?? null;
    // После squash ветка формально «впереди» основной, поэтому смотрим и на слитый PR.
    // headSha сверяем: после слияния в ветку могли добавить новые коммиты.
    const mergedPull =
      own.find((pull) => pull.state === 'merged' && pull.headSha === branch.headSha) ?? null;
    const lastCommitAt = time(branch.lastCommitAt);
    const idleDays = lastCommitAt === null ? null : daysBetween(lastCommitAt, now);
    const contained = branch.aheadBy === 0 && branch.behindBy > 0;

    let kind;
    let label;
    if (role === 'main' || role === 'develop') {
      kind = role;
      label = branch.isDefault ? STATUS.main : STATUS[role];
    } else if (role === 'release') {
      const latest = releases[0] === branch.name;
      kind = latest ? 'release' : 'support';
      label = { status: latest ? 'Стабилизация' : 'Поддержка', tone: 'warning' };
    } else if (open) {
      const waiting = reviewsKnown && !open.isDraft && reviewState(open, now).state === 'waiting';
      kind = waiting ? 'review' : 'active';
      label = waiting
        ? { status: 'PR ждёт ревью', tone: 'warning' }
        : { status: open.isDraft ? 'Черновик PR' : 'PR открыт', tone: 'info' };
    } else if (mergedPull || contained) {
      kind = 'merged';
      label = STATUS.merged;
    } else if (idleDays === null) {
      kind = 'unknown';
      label = STATUS.unknown;
    } else if (idleDays >= LIMITS.staleBranch && lastCommitAt < pullsKnownSince) {
      kind = 'unknown';
      label = STATUS.unknown;
    } else if (idleDays >= LIMITS.staleBranch) {
      kind = 'stale';
      label = { status: `Заброшена · ${daysText(idleDays)}`, tone: 'danger' };
    } else {
      kind = 'active';
      label = STATUS.active;
    }

    return {
      name: branch.name,
      role,
      kind,
      ...label,
      headSha: branch.headSha,
      lastCommitAt: branch.lastCommitAt,
      lastAuthor: branch.lastAuthor,
      idleDays,
      ownCommits: branch.isDefault ? null : (branch.aheadBy ?? branch.commits.length),
      pull: (open ?? mergedPull)?.number ?? null,
    };
  });
}
