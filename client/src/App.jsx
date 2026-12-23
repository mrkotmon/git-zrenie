import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Route, Routes, useLocation } from 'react-router-dom';
import RequireAuth from './components/RequireAuth.jsx';
import Snowfall from './festive/Snowfall.jsx';
import Graph from './pages/Graph/Graph.jsx';
import RepoGraph from './pages/Graph/RepoGraph.jsx';
import Landing from './pages/Landing/Landing.jsx';
import Lead from './pages/Lead/Lead.jsx';
import Login from './pages/Login/Login.jsx';
import Onboarding from './pages/Onboarding/Onboarding.jsx';
import Repo from './pages/Repo/Repo.jsx';
import Runs from './pages/Runs/Runs.jsx';
import Settings from './pages/Settings/Settings.jsx';
import { fetchCurrentUser, logoutUser } from './store/authSlice.js';
import { loadSettings } from './store/settingsSlice.js';
import { setGithubViaServer } from './api/githubTransport.js';
import { trackPage } from './monitoring/analytics.js';

export default function App() {
  const dispatch = useDispatch();
  const location = useLocation();

  const initialized = useSelector((state) => state.auth.initialized);
  const logoutRequested = useSelector((state) => state.auth.logoutRequested);
  const githubConnected = useSelector((state) => Boolean(state.auth.user?.github_connected));
  const userId = useSelector((state) => state.auth.user?.id);

  useEffect(() => {
    if (userId) dispatch(loadSettings());
  }, [dispatch, userId]);

  const logoutStarted = useRef(false);

  // Просмотр страницы в Метрике при каждой смене маршрута.
  useEffect(() => {
    trackPage();
  }, [location.pathname]);

  // При запуске приложения проверяем, есть ли действующая сессия.
  useEffect(() => {
    if (!initialized) {
      dispatch(fetchCurrentUser());
    }
  }, [dispatch, initialized]);

  // Сессия известна — решаем, читать GitHub через сервер или напрямую.
  useEffect(() => {
    if (initialized) setGithubViaServer(githubConnected);
  }, [initialized, githubConnected]);

  // Запускаем запрос выхода, когда пользователь уже перешёл на главную.
  useEffect(() => {
    if (!logoutRequested || location.pathname !== '/' || logoutStarted.current) {
      return;
    }

    logoutStarted.current = true;

    dispatch(logoutUser()).finally(() => {
      logoutStarted.current = false;
    });
  }, [dispatch, location.pathname, logoutRequested]);

  return (
    <>
      <Snowfall />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/graph" element={<Graph />} />
        <Route path="/repo/:owner/:name/graph" element={<RepoGraph />} />
        <Route path="/repo/:owner/:name/onboarding" element={<Onboarding />} />
        <Route path="/repo/:owner/:name/lead" element={<Lead />} />
        <Route path="/repo/:owner/:name" element={<Repo />} />
        <Route
          path="/settings/*"
          element={
            <RequireAuth>
              <Settings />
            </RequireAuth>
          }
        />
        <Route
          path="/runs"
          element={
            <RequireAuth>
              <Runs />
            </RequireAuth>
          }
        />
        <Route path="*" element={<Landing />} />
      </Routes>
    </>
  );
}
