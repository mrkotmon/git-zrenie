import { DAY, LIMITS, daysBetween, daysText, plural, time } from './common.js';
import { inSprint, sprintBounds } from './sprint.js';

/** Состояние задачи по статусу на доске; без доски — по исполнителю и закрытию. */
export function taskStage(issue) {
  if (issue.state === 'closed') return 'done';
  const status = issue.project?.status ?? '';
  if (/review|ревью|провер|test/i.test(status)) return 'review';
  if (/progress|doing|в работе|started|wip/i.test(status)) return 'progress';
  if (/done|готов|complete|сделан|closed/i.test(status)) return 'done';
  if (status) return 'todo';
  return issue.assignees.length > 0 ? 'progress' : 'todo';
}

/**
 * Входит ли задача в спринт. Если на доске есть итерации, верим им. Иначе берём задачи,
 * закрытые за спринт, и те, над которыми работали к его концу.
 */
export function isSprintTask(issue, sprint, now) {
  if (issue.stateReason === 'not_planned' || issue.stateReason === 'duplicate') return false;
  const { start, end } = sprintBounds(sprint);
  const iteration = issue.project?.iteration;
  if (iteration) {
    const from = time(iteration.startDate);
    const to = from + iteration.durationDays * DAY;
    // Границы доски и спринта могут отличаться на день, поэтому сравниваем пересечение:
    // задача относится к спринту, если на него приходится больше половины итерации.
    const overlap = Math.min(to, end) - Math.max(from, start);
    return overlap > (to - from) / 2;
  }
  if (issue.closedAt) return inSprint(issue.closedAt, { start, end });
  const stage = taskStage(issue);
  if (stage === 'todo') return false;
  // Открытые задачи относятся к текущему спринту: их состояние в прошлом неизвестно.
  return time(issue.createdAt) < end && now < end;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Упоминание #12 в тексте; #123 и owner/repo#12 не подходят. */
function mentions(text, number) {
  return new RegExp(`(^|[^\\w/])#${number}(?!\\d)`).test(text ?? '');
}

/** Номер задачи в имени ветки: issue-12, 12-export, feature/12_export, но не g3-1-tests. */
function branchMentions(name, number) {
  const id = escape(String(number));
  return (
    new RegExp(`(^|[/_-])(issue|task|gh)[-_/]?${id}(?!\\d)`, 'i').test(name) ||
    new RegExp(`(^|/)#?${id}([-_]|$)`).test(name)
  );
}

/** Весь код, относящийся к задаче: PR, ветки и коммиты. */
export function linkTask(issue, snapshot) {
  const pulls = snapshot.pullRequests.filter(
    (pull) =>
      pull.closesIssues.includes(issue.number) ||
      mentions(pull.title, issue.number) ||
      mentions(pull.body, issue.number) ||
      branchMentions(pull.headRef, issue.number),
  );
  const heads = new Set(pulls.filter((pull) => !pull.isFork).map((pull) => pull.headRef));
  const branches = snapshot.branches.filter(
    (branch) =>
      !branch.isDefault && (heads.has(branch.name) || branchMentions(branch.name, issue.number)),
  );
  const shas = new Set(branches.flatMap((branch) => branch.commits));
  for (const pull of pulls) if (pull.mergeSha) shas.add(pull.mergeSha);
  const commits = snapshot.commits.filter(
    (commit) => shas.has(commit.sha) || mentions(commit.message, issue.number),
  );
  return { pulls, branches, commits };
}

const STAGE_TEXT = { todo: 'Не начата', progress: 'В работе', review: 'На ревью', done: 'Готово' };

/**
 * Сопоставляет задачу с кодом.
 * verdict: ok | no_code | stuck | not_in_target | fresh | done_no_code | todo
 */
export function checkTask(issue, snapshot, { target, targetShas, now }) {
  const { pulls, branches, commits } = linkTask(issue, snapshot);
  const stage = taskStage(issue);
  const dates = [
    ...commits.map((commit) => time(commit.committedAt)),
    ...pulls.map((pull) => time(pull.createdAt)),
  ];
  const lastActivity = dates.length > 0 ? Math.max(...dates) : null;
  const hasCode = commits.length > 0 || pulls.length > 0;
  const where =
    branches.length > 0
      ? `${plural(commits.length, 'коммит', 'коммита', 'коммитов')} в ${branches[0].name}`
      : pulls.length > 0
        ? `PR #${pulls[0].number}`
        : plural(commits.length, 'коммит', 'коммита', 'коммитов');

  let verdict;
  let detail;
  if (stage === 'todo') {
    verdict = 'todo';
    detail = hasCode ? `код уже есть: ${where}` : null;
  } else if (stage === 'done') {
    const merged = pulls.some((pull) => pull.state === 'merged' && pull.baseRef === target);
    const reached = merged || commits.some((commit) => targetShas.has(commit.sha));
    if (!hasCode) {
      verdict = 'done_no_code';
      detail = 'коммитов и PR не нашли';
    } else if (reached) {
      verdict = 'ok';
      detail = where;
    } else {
      verdict = 'not_in_target';
      detail =
        branches.length > 0 ? `код только в ${branches[0].name}` : `код не попал в ${target}`;
    }
  } else if (!hasCode) {
    const days = daysBetween(time(issue.project?.statusChangedAt ?? issue.createdAt), now);
    verdict = days >= LIMITS.noCode ? 'no_code' : 'fresh';
    detail = verdict === 'no_code' ? `${daysText(days)}, ни одного коммита` : 'только взяли';
  } else {
    const idle = daysBetween(lastActivity, now);
    verdict = idle >= LIMITS.stuckTask ? 'stuck' : 'ok';
    detail = verdict === 'stuck' ? `последние изменения ${daysText(idle)} назад` : where;
  }

  return {
    number: issue.number,
    title: issue.title,
    url: issue.url,
    stage,
    verdict,
    text: detail ? `${STAGE_TEXT[stage]} · ${detail}` : STAGE_TEXT[stage],
    assignees: issue.assignees,
    pulls: pulls.map((pull) => pull.number),
    branches: branches.map((branch) => branch.name),
    commits: commits.map((commit) => commit.sha),
  };
}
