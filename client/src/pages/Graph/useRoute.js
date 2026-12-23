import { useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { loadOnboarding } from '../../store/analysisSlice.js';

/** Маршрут чтения с экрана «Новичку»: шаги и номера для узлов графа. */
export function useRoute({ owner, name, enabled }) {
  const dispatch = useDispatch();
  const report = useSelector((state) => state.analysis.onboarding);
  const current = report.key === `${owner}/${name}`.toLowerCase() ? report : null;
  const missing = enabled && !current;

  // Обычно отчёт уже посчитан экраном «Новичку», но ссылку могли открыть и напрямую.
  useEffect(() => {
    if (missing) dispatch(loadOnboarding({ owner, name }));
  }, [dispatch, owner, name, missing]);

  const steps = enabled ? current?.data?.route : null;
  const marks = useMemo(() => {
    if (!steps) return null;
    const found = new Map();
    steps.forEach(({ sha }, index) => {
      if (sha) found.set(sha, [...(found.get(sha) ?? []), index + 1]);
    });
    return new Map([...found].map(([sha, numbers]) => [sha, numbers.join(', ')]));
  }, [steps]);

  return { enabled, steps, marks, status: current?.status ?? 'loading', error: current?.error };
}
