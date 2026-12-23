import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button, CircularProgress } from '@mui/material';
import AppHeader from '../../components/AppHeader.jsx';
import SprintDialog from '../../components/SprintDialog.jsx';
import { buildGraph } from '../../analysis/graph.js';
import { assembleSnapshot } from '../../api/snapshot.js';
import { isGithubViaServer } from '../../api/githubTransport.js';
import { compareBranches, withColors } from '../../lib/branchColors.js';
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
import { loadGraph } from '../../store/analysisSlice.js';
import { registerRun } from '../../store/runsSlice.js';
import { sprintSelected } from '../../store/sprintsSlice.js';
import { sprintAt } from '../../lib/sprintDates.js';
import { useSprintFilter } from './useSprintFilter.js';
import Graph from './Graph.jsx';
import { useCommitInsight } from './useCommitInsight.js';
import { useRoute } from './useRoute.js';
import RouteBar from './sections/RouteBar.jsx';
import '../Repo/Repo.css';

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
  const analysis = useSelector((state) => state.analysis.branches);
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

  // Сервер отдаёт граф одним снимком, вместе с размером каждого коммита. Без него (или если
  // снимок не загрузился) размеры и даты веток читаем отдельными запросами.
  const analysed = analysis.key === `${owner}/${name}`.toLowerCase() ? analysis : null;
  const needsExtras = !isGithubViaServer() || analysed?.status === 'failed';

  useEffect(() => {
    if (!ready || !needsExtras || graphShas.length === 0) return undefined;
    if (metaStatus === 'loading' || metaStatus === 'idle') return undefined;
    const request = dispatch(loadGraphExtras({ owner, name, shas: graphShas }));
    return () => request.abort();
  }, [dispatch, owner, name, ready, needsExtras, metaStatus, graphShas]);

  // Статусы и линии веток считает Web Worker. Без сервера ему нужны даты последних коммитов.
  const canAnalyse =
    ready && metaStatus === 'succeeded' && (isGithubViaServer() || extrasStatus === 'succeeded');

  useEffect(() => {
    if (!canAnalyse) return undefined;
    const request = dispatch(loadGraph({ owner, name }));
    return () => request.abort();
  }, [dispatch, owner, name, canAnalyse]);

  useEffect(() => {
    if (!ready || !activeSha) return undefined;
    const request = dispatch(loadCommitDetails({ owner, name, sha: activeSha }));
    return () => request.abort();
  }, [dispatch, owner, name, ready, activeSha]);

  const graphBranches = useMemo(() => {
    const known = branches
      .map((branch) => {
        const isDefault = branch.name === defaultBranch;
        const info = analysed?.items[branch.name];
        const kind = info?.kind ?? (isDefault ? 'main' : 'unknown');
        return {
          name: branch.name,
          sha: branch.sha ?? null,
          kind,
          status: info?.status ?? (isDefault ? 'Основная' : 'Ветка'),
          tone: info?.tone ?? (isDefault ? 'neutral' : 'info'),
          lastCommitAt: info?.lastCommitAt ?? null,
        };
      })
      .sort(compareBranches);
    return withColors(known);
  }, [branches, defaultBranch, analysed]);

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

  const recentCommits = useMemo(() => {
    const list = analysed?.commits ?? [];
    if (list.length === 0) {
      // Пока расчёта нет, показываем то, что уже загрузилось: основную ветку и концы остальных.
      const heads = Object.fromEntries(
        branches.filter(({ sha }) => graphDetails[sha]).map(({ sha }) => [sha, graphDetails[sha]]),
      );
      const known = {
        owner,
        name,
        defaultBranch: defaultBranch ?? 'main',
        branches: defaultBranch ? branches : [{ name: 'main', sha: commits[0]?.sha }],
        commits,
        heads,
      };
      return commits.length > 0 ? buildGraph(assembleSnapshot(known), []) : [];
    }
    return list;
  }, [analysed, commits, branches, defaultBranch, graphDetails, owner, name]);

  const sprintFilter = useSprintFilter({ owner, name, commits: recentCommits, analysed });
  const [sprintsOpen, setSprintsOpen] = useState(false);

  // Маршрут новичка: /graph?route=1.
  const [search, setSearch] = useSearchParams();
  const route = useRoute({ owner, name, enabled: search.has('route') });

  const graphCommits = useMemo(() => {
    // Открытое API не сообщает размер коммита в общем списке, он приходит с деталями.
    return sprintFilter.commits.map((item) => {
      const extra =
        details.sha === item.sha && details.status === 'succeeded'
          ? details
          : graphDetails[item.sha];
      return extra ? { ...item, added: extra.additions, removed: extra.deletions } : item;
    });
  }, [sprintFilter.commits, details, graphDetails]);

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

    // Коммиты веток из снимка сервера: детали ещё грузятся, но заголовок и автор уже известны.
    const drawn = selectedSha && graphCommits.find((item) => item.sha === selectedSha);
    if (drawn) {
      return {
        sha: drawn.sha,
        fullSha: drawn.sha,
        message: drawn.message,
        author: drawn.author,
        date: parsedDate(drawn.date),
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
  }, [selected, selectedSha, details, commits, graphDetails, graphCommits]);

  const insight = useCommitInsight({
    owner,
    name,
    sha: activeSha,
    ready: analysed?.status === 'succeeded',
    history: analysed?.history,
    sprints: sprintFilter.items,
  });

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
      sprint: source.date ? sprintAt(sprintFilter.items, source.date)?.name : undefined,
      author,
      authorInitials: initials,
      added: hasDetails ? details.additions : extra?.additions,
      removed: hasDetails ? details.deletions : extra?.deletions,
      files: hasDetails ? details.files : extra?.files,
      deletedFiles: hasDetails ? details.deletedFiles : extra?.deletedFiles,
      githubUrl:
        source.htmlUrl ??
        `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/commit/${source.fullSha}`,
      branch: branchName,
      branchColor,
      ...insight,
    };
  }, [
    source,
    insight,
    selectionCleared,
    selectedSha,
    details,
    selectedBranch,
    defaultBranch,
    graphBranches,
    graphDetails,
    sprintFilter.items,
    owner,
    name,
  ]);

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

  const selectCommit = (sha) => {
    reachGoal(GOALS.COMMIT_SELECTED);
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
    <>
      <Graph
        repository={repository}
        branches={metaStatus === 'succeeded' ? graphBranches : []}
        commits={graphCommits}
        sprints={sprintFilter.cards}
        sprintId={sprintFilter.selected?.id}
        onSelectSprint={(id) => dispatch(sprintSelected(id))}
        marks={route.marks}
        banner={
          route.enabled && (
            <RouteBar
              route={route}
              shown={new Set(graphCommits.map((item) => item.sha))}
              onSelect={selectCommit}
              onClose={() => setSearch({}, { replace: true })}
            />
          )
        }
        onManageSprints={() => setSprintsOpen(true)}
        commit={commit}
        mode="repo"
        onBranchSelected={selectBranch}
        onSelectCommit={selectCommit}
        onDeselectCommit={() => dispatch(commitSelected(null))}
      />
      <SprintDialog
        open={sprintsOpen}
        onClose={() => setSprintsOpen(false)}
        owner={owner}
        name={name}
        branches={graphBranches.map((branch) => branch.name)}
        suggested={analysed?.suggestedSprints}
      />
    </>
  );
}
