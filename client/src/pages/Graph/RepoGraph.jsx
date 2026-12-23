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
  loadGraphExtras,
  loadRepoMeta,
  selectSelectedCommit,
} from '../../store/repoSlice.js';
import { loadBranchStatuses } from '../../store/analysisSlice.js';
import { registerRun } from '../../store/runsSlice.js';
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
  const isAuthenticated = useSelector((state) => state.auth.isAuthenticated);
  const branchStatuses = useSelector((state) => state.analysis.branches);
  const {
    status,
    commits,
    error,
    key,
    branches,
    defaultBranch,
    metaStatus,
    details,
    graphDetails,
    extrasStatus,
    selectedSha,
    selectionCleared,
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
  const activeSha = selectionCleared ? null : (selectedSha ?? commits[0]?.sha ?? null);

  useEffect(() => {
    if (ready && isAuthenticated) dispatch(registerRun({ owner, name }));
  }, [dispatch, ready, isAuthenticated, owner, name]);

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

  const graphShas = useMemo(() => {
    const ordered = [];
    const seen = new Set();
    // Головы веток нужны для узлов веток, поэтому при нехватке лимита GitHub
    // запрашиваем их раньше длинного списка коммитов.
    for (const branch of branches) {
      if (branch.name === defaultBranch || !branch.sha || seen.has(branch.sha)) continue;
      seen.add(branch.sha);
      ordered.push(branch.sha);
    }
    for (const commit of commits) {
      if (seen.has(commit.sha)) continue;
      seen.add(commit.sha);
      ordered.push(commit.sha);
    }
    return ordered;
  }, [commits, branches, defaultBranch]);

  useEffect(() => {
    if (!ready || metaStatus === 'loading' || metaStatus === 'idle' || graphShas.length === 0) {
      return undefined;
    }
    const request = dispatch(loadGraphExtras({ owner, name, shas: graphShas }));
    return () => request.abort();
  }, [dispatch, owner, name, ready, metaStatus, graphShas]);

  // Статусы веток считает Web Worker. Ждём статистику коммитов: в ней даты последних коммитов.
  useEffect(() => {
    if (!ready || metaStatus !== 'succeeded' || extrasStatus !== 'succeeded') return undefined;
    const request = dispatch(loadBranchStatuses({ owner, name }));
    return () => request.abort();
  }, [dispatch, owner, name, ready, metaStatus, extrasStatus]);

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

    const statuses =
      branchStatuses.key === `${owner}/${name}`.toLowerCase() ? branchStatuses.items : {};
    return ordered.map((branch, index) => ({
      name: branch.name,
      sha: branch.sha ?? null,
      color: BRANCH_COLORS[index % BRANCH_COLORS.length],
      status:
        statuses[branch.name]?.status ?? (branch.name === defaultBranch ? 'Основная' : 'Ветка'),
      tone: statuses[branch.name]?.tone ?? (branch.name === defaultBranch ? 'neutral' : 'info'),
    }));
  }, [branches, defaultBranch, branchStatuses, owner, name]);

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
        fullSha: selected.sha,
        message: selected.commit?.message,
        author: authorName(selected),
        date: parsedDate(commitDate(selected)),
        htmlUrl: selected.html_url,
      };
    }

    if (selectedSha && details.sha === selectedSha && details.status === 'succeeded') {
      return {
        sha: details.sha,
        fullSha: details.sha,
        message: details.message,
        author: details.author || undefined,
        date: parsedDate(details.date),
        htmlUrl: details.htmlUrl,
      };
    }

    if (selectedSha && graphDetails[selectedSha]) {
      const extra = graphDetails[selectedSha];
      return {
        sha: selectedSha,
        fullSha: selectedSha,
        message: extra.message,
        author: extra.author || undefined,
        date: parsedDate(extra.date),
        htmlUrl: extra.htmlUrl,
      };
    }

    if (!selectedSha && commits[0]) {
      const first = commits[0];
      return {
        sha: first.sha,
        fullSha: first.sha,
        message: first.commit?.message,
        author: authorName(first),
        date: parsedDate(commitDate(first)),
        htmlUrl: first.html_url,
      };
    }

    return null;
  }, [selected, selectedSha, details, commits, graphDetails]);

  const commit = useMemo(() => {
    if (selectionCleared) return null;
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
    const extra = graphDetails[source.sha];

    return {
      title: firstLine(source.message),
      sha: source.sha.slice(0, 7),
      fullSha: source.fullSha,
      date: source.date ? dateFormat.format(source.date) : undefined,
      author,
      authorInitials: initials,
      added: hasDetails ? details.additions : extra?.additions,
      removed: hasDetails ? details.deletions : extra?.deletions,
      files: hasDetails ? details.files : extra?.files,
      githubUrl:
        source.htmlUrl ??
        `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commit/${source.fullSha}`,
      branch: branchName,
      branchColor,
    };
  }, [
    source,
    selectionCleared,
    selectedSha,
    details,
    selectedBranch,
    defaultBranch,
    graphBranches,
    graphDetails,
    owner,
    name,
  ]);

  const retry = () => {
    dispatch(loadCommits({ owner, name }));
    dispatch(loadRepoMeta({ owner, name }));
  };

  const graphCommits = useMemo(() => {
    const branchName = defaultBranch ?? 'main';
    const mainNodes = commits.map((item) => {
      const extra = graphDetails[item.sha];
      const hasDetails = details.sha === item.sha && details.status === 'succeeded';
      const date = commitDate(item);
      const validDate = !Number.isNaN(date.getTime()) && date.getTime() > 0;
      return {
        sha: item.sha,
        branch: branchName,
        date: validDate ? date.toISOString() : new Date(0).toISOString(),
        added: extra?.additions ?? (hasDetails ? details.additions : 0),
        removed: extra?.deletions ?? (hasDetails ? details.deletions : 0),
        parents: Array.isArray(item.parents)
          ? item.parents.map((parent) => parent.sha).filter(Boolean)
          : [],
      };
    });

    const nodeShas = new Set(mainNodes.map((node) => node.sha));
    const branchNodes = [];
    for (const branch of branches) {
      if (branch.name === defaultBranch || !branch.sha || nodeShas.has(branch.sha)) continue;
      const info = graphDetails[branch.sha];
      if (!info || !info.date) continue;
      const branchDate = new Date(info.date);
      if (Number.isNaN(branchDate.getTime())) continue;

      let parents = (info.parents ?? []).filter((sha) => nodeShas.has(sha));
      if (parents.length === 0) {
        let fork = null;
        for (const node of mainNodes) {
          if (
            Date.parse(node.date) <= branchDate.getTime() &&
            (!fork || Date.parse(node.date) > Date.parse(fork.date))
          ) {
            fork = node;
          }
        }
        if (fork) parents = [fork.sha];
      }

      const node = {
        sha: branch.sha,
        branch: branch.name,
        date: branchDate.toISOString(),
        added: info.additions ?? 0,
        removed: info.deletions ?? 0,
        parents,
      };
      branchNodes.push(node);
      nodeShas.add(node.sha);
    }

    return [...mainNodes, ...branchNodes];
  }, [commits, branches, defaultBranch, details, graphDetails]);

  const selectBranch = (branch) => {
    dispatch(branchSelected(branch.name));
    if (branch.sha) {
      dispatch(commitSelected(branch.sha));
    }
  };

  const selectCommit = (sha) => {
    dispatch(commitSelected(sha));
    const found = graphCommits.find((item) => item.sha === sha);
    if (found) dispatch(branchSelected(found.branch));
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
      commits={graphCommits}
      sprints={[]}
      commit={commit}
      mode="repo"
      onBranchSelected={selectBranch}
      onSelectCommit={selectCommit}
      onDeselectCommit={() => dispatch(commitSelected(null))}
    />
  );
}
