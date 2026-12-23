import { branchRole, classifyBranches, isOpenAt, reviewState } from './branches.js';
import {
  LIMITS,
  createAuthorResolver,
  daysBetween,
  daysText,
  headline,
  isBot,
  isMerge,
  plural,
  time,
} from './common.js';
import { inSprint, sprintBounds, sprintPhase } from './sprint.js';
import { checkTask, isSprintTask } from './tasks.js';

const SERVICE_COMMIT = /^(bump|release|version|chore\(release\)|v?\d+\.\d+\.\d+)/i;

/** Ветка, куда команда сливает работу спринта: заданная в спринте, develop или основная. */
function targetBranch(snapshot, sprint) {
  if (sprint.branch) {
    const chosen = snapshot.branches.find((branch) => branch.name === sprint.branch);
    if (chosen) return chosen;
  }
  return (
    snapshot.branches.find((branch) => branchRole(branch) === 'develop') ??
    snapshot.branches.find((branch) => branch.isDefault) ??
    null
  );
}

/** Исправления из релизных и hotfix-веток, которых нет в целевой ветке. */
function notPorted(branch, target, { snapshot, bySha, targetShas }) {
  const present = [...targetShas].map((sha) => bySha.get(sha)).filter(Boolean);
  if (present.length === 0) return [];
  const titles = new Set(present.map((commit) => headline(commit.message)));
  const picked = present.map((commit) => commit.message).join('\n');
  const base = snapshot.branches.find((item) => item.isDefault);
  // История прочитана не вся: про более старые коммиты нельзя сказать, перенесены ли они.
  const oldest =
    base?.truncated || snapshot.since
      ? Math.min(...present.map((c) => time(c.committedAt)))
      : -Infinity;

  return branch.commits
    .map((sha) => bySha.get(sha))
    .filter(
      (commit) =>
        commit &&
        !targetShas.has(commit.sha) &&
        !isMerge(commit) &&
        !SERVICE_COMMIT.test(headline(commit.message)) &&
        time(commit.committedAt) >= oldest &&
        !titles.has(headline(commit.message)) &&
        !picked.includes(`cherry picked from commit ${commit.sha}`),
    );
}

/** Строка таблицы для открытого PR или null, если с ним всё в порядке. */
function pullProblem(pull, asOf, reviewsKnown) {
  if (pull.isDraft) return null;
  if (!reviewsKnown) {
    const age = daysBetween(time(pull.createdAt), asOf);
    if (age < LIMITS.reviewWait) return null;
    return {
      branch: pull.headRef,
      pull: pull.number,
      url: pull.url,
      owner: pull.author,
      days: age,
      severity: 'warning',
      kind: 'open',
      problem: `PR #${pull.number} открыт ${daysText(age)}`,
      action: 'Проверить, кто его смотрит',
    };
  }
  const review = reviewState(pull, asOf);
  const days = daysBetween(review.since, asOf);
  if (days < LIMITS.reviewWait) return null;
  const row = {
    branch: pull.headRef,
    pull: pull.number,
    url: pull.url,
    owner: pull.author,
    days,
    severity: 'warning',
  };
  if (review.state === 'waiting') {
    const asked = pull.requestedReviewers;
    return {
      ...row,
      kind: 'review',
      problem: `PR #${pull.number} ждёт ревью ${daysText(days)}`,
      action: asked.length > 0 ? `Напомнить: ${asked.join(', ')}` : 'Назначить ревьюера',
    };
  }
  if (review.state === 'changes') {
    return {
      ...row,
      kind: 'changes',
      problem: `PR #${pull.number}: замечания ждут ответа ${daysText(days)}`,
      action: 'Внести правки и запросить ревью',
    };
  }
  if (review.state === 'approved') {
    return {
      ...row,
      kind: 'approved',
      problem: `PR #${pull.number} одобрен ${daysText(days)} назад, но не слит`,
      action: `Слить в ${pull.baseRef}`,
    };
  }
  return {
    ...row,
    kind: 'discussion',
    problem: `PR #${pull.number}: обсуждение без решения ${daysText(days)}`,
    action: 'Одобрить или запросить правки',
  };
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const HOUR = 60 * 60 * 1000;

/**
 * Данные экрана «Тимлиду» для одного спринта.
 * sprint: { name, startAt, endAt, branch? }, endAt не входит в спринт.
 *
 * Прошедший спринт оценивается на момент его окончания: открытые тогда PR показываем
 * открытыми, даже если сейчас они слиты. Сегодняшнее состояние веток и досок в прошлое
 * не переносим — GitHub не хранит, какими они были.
 */
export function analyzeSprint(snapshot, modules, sprint, { now = Date.now() } = {}) {
  const bounds = sprintBounds(sprint);
  const phase = sprintPhase(sprint, now);
  const asOf = Math.min(now, bounds.end);
  const target = targetBranch(snapshot, sprint);
  const base = snapshot.branches.find((branch) => branch.isDefault);
  const bySha = new Map(snapshot.commits.map((commit) => [commit.sha, commit]));
  const targetShas = new Set([...(target?.commits ?? []), ...(base?.commits ?? [])]);
  const authorOf = createAuthorResolver(snapshot.commits);
  // Без входа GitHub не отдаёт ревью одним запросом: не выдаём незнание за их отсутствие.
  const reviewsKnown = snapshot.source === 'server';
  const branches = classifyBranches(snapshot, { now });
  const rawBranch = new Map(snapshot.branches.map((branch) => [branch.name, branch]));

  // Если у спринта своя ветка, PR в другие ветки к нему не относятся.
  const pulls = snapshot.pullRequests.filter(
    (pull) => !isBot(pull.author) && (!sprint.branch || pull.baseRef === sprint.branch),
  );
  const open = pulls.filter((pull) => isOpenAt(pull, asOf));

  // 1. Проблемные ветки и PR.
  const problems = open.map((pull) => pullProblem(pull, asOf, reviewsKnown)).filter(Boolean);
  const withPull = new Set(open.filter((pull) => !pull.isFork).map((pull) => pull.headRef));
  if (phase === 'active') {
    for (const branch of branches) {
      if (branch.kind === 'stale' && !withPull.has(branch.name)) {
        problems.push({
          branch: branch.name,
          pull: null,
          url: null,
          owner: branch.lastAuthor,
          days: branch.idleDays,
          severity: 'warning',
          kind: 'stale',
          problem: `${daysText(branch.idleDays)} без коммитов, не слита`,
          action: 'Закрыть или вернуть в план',
        });
      }
      const carriesFixes =
        branch.role === 'release' || (branch.role === 'hotfix' && branch.kind !== 'merged');
      if (!carriesFixes || !target || branch.name === target.name) continue;
      const missing = notPorted(rawBranch.get(branch.name), target, {
        snapshot,
        bySha,
        targetShas,
      });
      if (missing.length > 0) {
        problems.push({
          branch: branch.name,
          pull: null,
          url: null,
          owner: authorOf(missing[0]),
          days: daysBetween(time(missing.at(-1).committedAt), now),
          severity: 'warning',
          kind: 'not_ported',
          problem: `Не перенесено в ${target.name}: ${plural(missing.length, 'исправление', 'исправления', 'исправлений')}`,
          action: `Cherry-pick в ${target.name}`,
          commits: missing.map((commit) => commit.sha),
        });
      }
    }
  }
  // Сначала PR: в них ждёт человек. Старые ветки могут подождать, а их бывает много.
  problems.sort(
    (a, b) =>
      Boolean(b.pull) - Boolean(a.pull) || b.days - a.days || a.branch.localeCompare(b.branch),
  );

  // 2. Задачи спринта и код.
  const order = {
    no_code: 0,
    stuck: 1,
    not_in_target: 2,
    ok: 3,
    fresh: 4,
    todo: 5,
    done_no_code: 6,
  };
  const tasks = snapshot.issues
    .filter((issue) => isSprintTask(issue, sprint, now))
    .map((issue) => checkTask(issue, snapshot, { target: target?.name, targetShas, now: asOf }))
    .sort((a, b) => order[a.verdict] - order[b.verdict] || a.number - b.number);

  // 3. Участие. Коммиты слитых веток уже есть в целевой (после squash — одним коммитом),
  // поэтому сами такие ветки пропускаем, иначе работа посчиталась бы дважды.
  const merged = new Set(branches.filter((b) => b.kind === 'merged').map((b) => b.name));
  const shas = new Set(targetShas);
  for (const branch of snapshot.branches) {
    if (!merged.has(branch.name)) for (const sha of branch.commits) shas.add(sha);
  }
  const commits = [...shas]
    .map((sha) => bySha.get(sha))
    .filter(
      (commit) =>
        commit &&
        !isMerge(commit) &&
        !isBot(authorOf(commit)) &&
        inSprint(commit.committedAt, bounds),
    );

  const people = new Map();
  const person = (login) => {
    if (!people.has(login)) people.set(login, { login, commits: 0, pulls: 0, reviews: 0 });
    return people.get(login);
  };
  for (const commit of commits) person(authorOf(commit)).commits += 1;
  const createdPulls = pulls.filter((pull) => inSprint(pull.createdAt, bounds));
  for (const pull of createdPulls) if (pull.author) person(pull.author).pulls += 1;

  // Ревью считаем по PR, а не по отправкам: пять комментариев к одному PR — одно ревью.
  let reviewed = 0;
  for (const pull of pulls) {
    const reviewers = new Set(
      pull.reviews
        .filter(
          (review) =>
            review.author &&
            review.author !== pull.author &&
            !isBot(review.author) &&
            inSprint(review.submittedAt, bounds),
        )
        .map((review) => review.author),
    );
    if (reviewers.size > 0) reviewed += 1;
    for (const reviewer of reviewers) person(reviewer).reviews += 1;
  }
  const participation = [...people.values()].sort(
    (a, b) =>
      b.commits + b.pulls + b.reviews - (a.commits + a.pulls + a.reviews) ||
      a.login.localeCompare(b.login),
  );
  const top = participation.toSorted((a, b) => b.reviews - a.reviews)[0];
  const concentrated =
    participation.length > 2 && reviewed >= 4 && top.reviews / reviewed > 0.5
      ? {
          login: top.login,
          reviews: top.reviews,
          total: reviewed,
          text: `${top.login}: ревью ${top.reviews} из ${reviewed} PR — проверка держится на одном человеке.`,
        }
      : null;

  // 4. Сводка к ретроспективе.
  const mergedPulls = pulls.filter((pull) => inSprint(pull.mergedAt, bounds));
  const firstReviews = createdPulls
    .map((pull) => {
      const first = pull.reviews
        .filter((review) => review.author !== pull.author && !isBot(review.author))
        .map((review) => time(review.submittedAt));
      return first.length > 0 ? Math.min(...first) - time(pull.createdAt) : null;
    })
    .filter((value) => value !== null);
  const toHours = (value) => (value === null ? null : Math.round(value / HOUR));

  const soleOwners = modules.items.filter((entry) => entry.soleOwner);
  const review = problems.filter((row) => row.kind === 'review');
  const countKind = (kind) => problems.filter((row) => row.kind === kind).length;
  const countVerdict = (verdict) => tasks.filter((task) => task.verdict === verdict).length;

  return {
    sprint: { ...sprint, phase, target: target?.name ?? null },
    asOf: new Date(asOf).toISOString(),
    cards: {
      openPulls: { total: open.length, overdue: reviewsKnown ? review.length : null },
      branches: {
        // Карточка — про ветки: PR посчитаны в соседней.
        total: countKind('stale') + countKind('not_ported'),
        stale: countKind('stale'),
        notPorted: countKind('not_ported'),
      },
      tasks: {
        total: tasks.length,
        noCode: countVerdict('no_code'),
        stuck: countVerdict('stuck'),
        notInTarget: countVerdict('not_in_target'),
      },
      soleOwners: { total: soleOwners.length, modules: soleOwners.map((entry) => entry.path) },
    },
    problems,
    tasks,
    participation,
    reviewConcentration: concentrated,
    retro: {
      commits: commits.length,
      additions: commits.reduce((sum, commit) => sum + commit.additions, 0),
      deletions: commits.reduce((sum, commit) => sum + commit.deletions, 0),
      createdPulls: createdPulls.length,
      mergedPulls: mergedPulls.map(({ number, title, url, author }) => ({
        number,
        title,
        url,
        author,
      })),
      closedTasks: tasks.filter((task) => task.stage === 'done').length,
      medianMergeHours: toHours(
        median(mergedPulls.map((pull) => time(pull.mergedAt) - time(pull.createdAt))),
      ),
      medianFirstReviewHours: toHours(median(firstReviews)),
    },
    // Экран обязан сказать, если вывод сделан по неполным данным.
    coverage: {
      files: modules.coverage,
      truncated: snapshot.truncated,
      projectAccess: snapshot.projectAccess,
      reviews: reviewsKnown,
    },
  };
}
