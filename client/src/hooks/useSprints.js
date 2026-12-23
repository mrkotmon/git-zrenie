import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { loadSprints } from '../store/sprintsSlice.js';

/** Загружает спринты репозитория: с сервера после входа, из браузера без входа. */
export function useSprints(owner, name) {
  const dispatch = useDispatch();
  const initialized = useSelector((state) => state.auth.initialized);
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const sprints = useSelector((state) => state.sprints);
  const current = sprints.key === `${owner}/${name}`.toLowerCase();

  useEffect(() => {
    if (initialized) dispatch(loadSprints({ owner, name }));
  }, [dispatch, initialized, isAuthenticated, owner, name]);

  return {
    items: current ? sprints.items : [],
    selected: current ? (sprints.items.find(({ id }) => id === sprints.selectedId) ?? null) : null,
    status: current ? sprints.status : 'idle',
    error: current ? sprints.error : null,
  };
}
