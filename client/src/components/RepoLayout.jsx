import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { Button, CircularProgress } from '@mui/material';
import { rememberRepo } from '../lib/recentRepos.js';
import { REPO_ERROR_TEXT } from '../lib/repoErrors.js';
import { registerRun } from '../store/runsSlice.js';
import AnalysisNav from './AnalysisNav.jsx';
import AppHeader from './AppHeader.jsx';
import './RepoLayout.css';

/**
 * Страница репозитория: шапка с вкладками и содержимое.
 * opened — данные прочитаны: репозиторий попадает в «Мои разборы», даже если граф не открывали.
 */
export default function RepoLayout({ owner, name, opened, className = '', children }) {
  const dispatch = useDispatch();
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);

  useEffect(() => {
    if (!opened) return;
    rememberRepo({ owner, name });
    if (isAuthenticated) dispatch(registerRun({ owner, name }));
  }, [dispatch, opened, isAuthenticated, owner, name]);

  return (
    <div className={`repo-layout ${className}`}>
      <AppHeader>
        <p className="repo-layout__repo">
          {owner} / <strong>{name}</strong>
        </p>
        <AnalysisNav owner={owner} name={name} />
      </AppHeader>
      <main className="repo-layout__main">{children}</main>
    </div>
  );
}

const ERROR_TEXT = { ...REPO_ERROR_TEXT, unauthorized: 'Сессия закончилась. Войдите ещё раз.' };

/** Что показать вместо отчёта, пока данных нет: загрузку или ошибку. */
export function ReportState({ report, onRetry }) {
  if (report.status === 'failed') {
    return (
      <div className="repo-layout__state" role="alert">
        <p>
          {ERROR_TEXT[report.error?.code] ?? report.error?.message ?? 'Не удалось собрать отчёт.'}
        </p>
        <div className="repo-layout__actions">
          <Button variant="contained" onClick={onRetry}>
            Попробовать снова
          </Button>
          <Button variant="outlined" color="inherit" component={Link} to="/">
            На главную
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="repo-layout__state" role="status">
      <CircularProgress size={32} color="inherit" />
      <p>Читаем репозиторий и считаем…</p>
    </div>
  );
}

/** Чего не хватает в отчёте. Без этой строки неполные данные выглядели бы как вывод. */
export function ReportNotes({ report, notes = [] }) {
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const list = [...notes];
  if (report.source === 'public') {
    list.unshift(
      isAuthenticated
        ? 'Данные прочитаны без вашего токена GitHub, поэтому ревью и доски Projects не видны. Выйдите и войдите ещё раз.'
        : 'Без входа GitHub отдаёт меньше: нет ревью, досок Projects и коммитов внутри веток.',
    );
  }
  if (report.status === 'partial') list.push('Дочитываем, кто менял файлы…');
  if (report.filesError) {
    list.push('Не удалось узнать, кто менял файлы: данные о владельцах модулей неполные.');
  }
  if (list.length === 0) return null;

  return (
    <ul className="repo-layout__notes" aria-label="Полнота данных">
      {list.map((note) => (
        <li key={note}>{note}</li>
      ))}
      {report.source === 'public' && !isAuthenticated && (
        <li>
          <Link to="/login">Войти через GitHub</Link>
        </li>
      )}
    </ul>
  );
}

export function StatCard({ label, value, hint, warning = false }) {
  return (
    <div className="stat-card">
      {label && <span className="stat-card__label">{label}</span>}
      <strong className="stat-card__value">{value}</strong>
      <span className={`stat-card__hint${warning ? ' stat-card__hint--warning' : ''}`}>{hint}</span>
    </div>
  );
}
