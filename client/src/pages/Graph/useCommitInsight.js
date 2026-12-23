import { useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { daysText } from '../../analysis/common.js';
import { sprintAt } from '../../lib/sprintDates.js';
import { loadCommitInsight } from '../../store/analysisSlice.js';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });
const percent = (share) => (share < 0.01 ? 'меньше 1%' : `${Math.round(share * 100)}%`);

/** Подсказка о ветке: что с ней стало и что можно сделать. */
export function branchNote({ branch, pull }, sprints) {
  if (pull?.isMerge) return `Этим коммитом слита ветка ${pull.headRef}.`;
  if (branch?.kind === 'merged') {
    if (!pull?.mergedAt) return 'Ветка слита, её можно удалить.';
    const sprint = sprintAt(sprints, pull.mergedAt);
    const when = sprint
      ? `в спринте «${sprint.name}»`
      : dateFormat.format(new Date(pull.mergedAt)).replace('.', '');
    return `Слита в ${pull.baseRef} ${when}. Ветку можно удалить.`;
  }
  if (branch?.kind === 'stale') {
    return `Ветка заброшена: ${daysText(branch.idleDays)} без коммитов.`;
  }
  if (branch?.kind === 'review') return 'Ветка готова и ждёт ревью.';
  return undefined;
}

/** Факты о выбранном коммите для панели справа. */
export function useCommitInsight({ owner, name, sha, ready, history, sprints }) {
  const dispatch = useDispatch();
  const data = useSelector((state) => state.analysis.commit.data);

  // Список файлов нужен, чтобы понять, кого спросить; он приходит вместе с деталями коммита.
  const hasFiles = useSelector(
    ({ repo }) => repo.details.sha === sha && repo.details.status === 'succeeded',
  );

  const branchName = history?.find((item) => item.sha === sha)?.branch ?? null;
  useEffect(() => {
    if (!ready || !sha || !history) return;
    const siblings = history.filter((item) => item.branch === branchName).map((item) => item.sha);
    dispatch(loadCommitInsight({ owner, name, sha, branchName, siblings }));
  }, [dispatch, owner, name, ready, sha, branchName, history, hasFiles]);

  return useMemo(() => {
    if (!data || data.sha !== sha) return {};
    const { tasks, pull, owner: expert, contribution } = data;
    return {
      task:
        tasks.length > 0
          ? tasks.map(({ number, title, url }) => ({ text: `#${number} ${title}`, url }))
          : undefined,
      pullRequest: pull ? { text: `#${pull.number}`, url: pull.url } : undefined,
      reviewer: expert ? `${expert.login} · ${percent(expert.share)} ${expert.module}` : undefined,
      contribution: contribution === null ? undefined : `${percent(contribution)} строк`,
      note: branchNote(data, sprints),
    };
  }, [data, sha, sprints]);
}
