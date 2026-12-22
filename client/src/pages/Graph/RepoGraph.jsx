import { useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router-dom';
import { Button, CircularProgress } from '@mui/material';
import AppHeader from '../../components/AppHeader.jsx';
import { authorName, commitDate, firstLine } from '../../lib/commitStats.js';
import { rememberRepo } from '../../lib/recentRepos.js';
import { REPO_ERROR_FALLBACK, REPO_ERROR_TEXT } from '../../lib/repoErrors.js';
import { GOALS, reachGoal } from '../../monitoring/analytics.js';
import {
  branchSelected,
  commitSelected,
  loadCommitDetails,
  loadCommits,
  loadRepoMeta,
  selectSelectedCommit,
} from '../../store/repoSlice.js';
import Graph from './Graph.jsx';
import '../Repo/Repo.css';

const BRANCH_COLORS = [
  '#dfe4ec',
  '#ff5f57',
  '#e89a3c',
  '#d8c44a',
  '#3f8fe8',
  '#41c987',
  '#a06af5',
  '#7f8794',
  '#ef7db4',
];

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function parsedDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() === 0 ? null : date;
}

export default function RepoGraph() {
  const { owner, name } = useParams();
  const dispatch = useDispatch();
  const {
    status,
    commits,
    error,
    key,
    branches,
    defaultBranch,
    metaStatus,
    details,
    selectedSha,
    selectedBranch,
  } = useSelector((state) => state.repo);
  const selected = useSelector(selectSelectedCommit);

  useEffect(() => {
    const commitsRequest = dispatch(loadCommits({ owner, name }));
    const metaRequest = dispatch(loadRepoMeta({ owner, name }));

    return () => {
      commitsRequest.abort();
      metaRequest.abort();
    };
  }, [dispatch, owner, name]);

  const ready = status === 'succeeded' && key === `${owner}/${name}`;
  const activeSha = selectedSha ?? commits[0]?.sha ?? null;

  // Форма на лендинге ведёт сразу в граф, поэтому запоминаем репозиторий и здесь.
  useEffect(() => {
    if (ready) {
      rememberRepo({ owner, name });
      reachGoal(GOALS.REPO_OPENED, { commits: commits.length });
    }
  }, [ready, owner, name, commits.length]);

  useEffect(() => {
    if (status === 'failed') reachGoal(GOALS.REPO_ERROR, { code: error?.code ?? 'unknown' });
  }, [status, error]);

  useEffect(() => {
    if (!ready || !activeSha) return undefined;
    const request = dispatch(loadCommitDetails({ owner, name, sha: activeSha }));
    return () => request.abort();
  }, [dispatch, owner, name, ready, activeSha]);

  const graphBranches = useMemo(() => {
    const ordered = [...branches].sort((a, b) => {
      if (a.name === defaultBranch) return -1;
      if (b.name === defaultBranch) return 1;
      return a.name.localeCompare(b.name);
    });

    return ordered.map((branch, index) => ({
      name: branch.name,
      sha: branch.sha ?? null,
      color: BRANCH_COLORS[index % BRANCH_COLORS.length],
      status: branch.name === defaultBranch ? 'Основная' : 'Ветка',
      tone: branch.name === defaultBranch ? 'neutral' : 'info',
    }));
  }, [branches, defaultBranch]);

  const repository = useMemo(
    () => ({
      owner,
      name,
      branches: branches.length,
      commits: commits.length,
      members: new Set(commits.map(authorName)).size,
    }),
    [owner, name, branches.length, commits],
  );

  const source = useMemo(() => {
    if (selected) {
      return {
        sha: selected.sha,
        message: selected.commit?.message,
        author: authorName(selected),
        date: parsedDate(commitDate(selected)),
        htmlUrl: selected.html_url,
      };
    }

    if (selectedSha && details.sha === selectedSha && details.status === 'succeeded') {
      return {
        sha: details.sha,
        message: details.message,
        author: details.author || undefined,
        date: parsedDate(details.date),
        htmlUrl: details.htmlUrl,
      };
    }

    if (!selectedSha && commits[0]) {
      const first = commits[0];
      return {
        sha: first.sha,
        message: first.commit?.message,
        author: authorName(first),
        date: parsedDate(commitDate(first)),
        htmlUrl: first.html_url,
      };
    }

    return null;
  }, [selected, selectedSha, details, commits]);

  const commit = useMemo(() => {
    const branchName = selectedBranch ?? defaultBranch ?? undefined;
    const branchColor = graphBranches.find((item) => item.name === branchName)?.color;

    if (!source) {
      if (!selectedSha) return null;
      return {
        title: details.status === 'failed' ? 'Не удалось загрузить коммит' : 'Загружаем коммит…',
        sha: selectedSha.slice(0, 7),
        branch: branchName,
        branchColor,
      };
    }

    const author = source.author || undefined;
    const initials = author
      ?.split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
    const hasDetails = details.sha === source.sha && details.status === 'succeeded';

    return {
      title: firstLine(source.message),
      sha: source.sha.slice(0, 7),
      date: source.date ? dateFormat.format(source.date) : undefined,
      author,
      authorInitials: initials,
      added: hasDetails ? details.additions : undefined,
      removed: hasDetails ? details.deletions : undefined,
      files: hasDetails ? details.files : undefined,
      githubUrl: source.htmlUrl ?? undefined,
      branch: branchName,
      branchColor,
    };
  }, [source, selectedSha, details, selectedBranch, defaultBranch, graphBranches]);

  const retry = () => {
    dispatch(loadCommits({ owner, name }));
    dispatch(loadRepoMeta({ owner, name }));
  };

  const selectBranch = (branch) => {
    dispatch(branchSelected(branch.name));
    if (branch.sha) {
      dispatch(commitSelected(branch.sha));
    }
  };

  if (status === 'loading' || status === 'idle') {
    return (
      <div className="repo-page">
        <AppHeader>
          <div className="repo-header">
            <h1 className="repo-header__title">
              <span>{owner}</span>
              <span className="repo-header__slash">/</span>
              <strong>{name}</strong>
            </h1>
          </div>
        </AppHeader>
        <main className="repo-main">
          <div className="repo-state" role="status">
            <CircularProgress size={32} color="inherit" />
            <p>Загружаем коммиты из GitHub…</p>
          </div>
        </main>
      </div>
    );
  }

  if (status === 'failed') {
    return (
      <div className="repo-page">
        <AppHeader>
          <div className="repo-header">
            <h1 className="repo-header__title">
              <span>{owner}</span>
              <span className="repo-header__slash">/</span>
              <strong>{name}</strong>
            </h1>
          </div>
        </AppHeader>
        <main className="repo-main">
          <div className="repo-state repo-state--error" role="alert">
            <p>{REPO_ERROR_TEXT[error?.code] ?? REPO_ERROR_FALLBACK}</p>
            <div className="repo-state__actions">
              <Button variant="contained" onClick={retry}>
                Попробовать снова
              </Button>
              <Button variant="outlined" color="inherit" component={Link} to="/">
                На главную
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (ready && commits.length === 0) {
    return (
      <div className="repo-page">
        <AppHeader>
          <div className="repo-header">
            <h1 className="repo-header__title">
              <span>{owner}</span>
              <span className="repo-header__slash">/</span>
              <strong>{name}</strong>
            </h1>
          </div>
        </AppHeader>
        <main className="repo-main">
          <div className="repo-state" role="status">
            <p>В репозитории пока нет коммитов.</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <Graph
      repository={repository}
      branches={metaStatus === 'succeeded' ? graphBranches : []}
      sprints={[]}
      commit={commit}
      mode="repo"
      onBranchSelected={selectBranch}
    />
  );
}
