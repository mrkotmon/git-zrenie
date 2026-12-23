import { useEffect, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { inSprint, sprintBounds, sprintPhase } from '../../analysis/sprint.js';
import { isGithubViaServer } from '../../api/githubTransport.js';
import { useSprints } from '../../hooks/useSprints.js';
import { sprintAt, sprintRange } from '../../lib/sprintDates.js';
import { loadGraph } from '../../store/analysisSlice.js';

/** Что известно о спринте, если история репозитория загружена только с даты from. */
function countLabel(commits, sprint, from) {
  const bounds = sprintBounds(sprint);
  const count = commits.filter((commit) => inSprint(commit.date, bounds)).length;
  if (from && Date.parse(from) >= bounds.end) return 'история не загружена';
  return from && Date.parse(from) > bounds.start ? `${count}+ комм.` : `${count} комм.`;
}

/**
 * Полоса спринтов и коммиты для сцены графа.
 * commits — то, что граф показывает без фильтра, analysed — результат расчётов.
 */
export function useSprintFilter({ owner, name, commits, analysed }) {
  const dispatch = useDispatch();
  const { items, selected } = useSprints(owner, name);
  const history = analysed?.history?.length > 0 ? analysed.history : commits;
  const from = analysed?.historyFrom ?? null;

  // Выбран старый спринт, а история до него не дочитана: сервер умеет читать с нужной даты.
  const since =
    selected && from && isGithubViaServer() && Date.parse(from) > Date.parse(selected.startAt)
      ? selected.startAt
      : null;
  useEffect(() => {
    if (since) dispatch(loadGraph({ owner, name, since }));
  }, [dispatch, owner, name, since]);

  const shown = useMemo(() => {
    const list = selected
      ? history.filter((commit) => inSprint(commit.date, sprintBounds(selected)))
      : commits;
    // Подпись спринта под осью времени.
    return list.map((commit) => {
      const sprint = selected ?? sprintAt(items, commit.date);
      return sprint ? { ...commit, sprint: sprint.name } : commit;
    });
  }, [commits, history, items, selected]);

  const cards = useMemo(
    () =>
      items.map((sprint) => {
        const phase = sprintPhase(sprint);
        const count = countLabel(history, sprint, from);
        return {
          id: sprint.id,
          label: sprint.name,
          range: sprintRange(sprint),
          current: phase === 'active',
          count: phase === 'planned' ? 'ещё не начался' : count,
          emptyText: since
            ? 'загружаем историю…'
            : phase === 'planned'
              ? 'ещё не начался'
              : count === 'история не загружена'
                ? 'он старше загруженной истории. Войдите через GitHub, чтобы её дочитать'
                : 'коммитов нет',
        };
      }),
    [items, history, from, since],
  );

  return { commits: shown, cards, selected, items };
}
