import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { searchCommits } from '../../lib/searchCommits.js';
import BranchesPanel from './sections/BranchesPanel.jsx';
import CommitPanel from './sections/CommitPanel.jsx';
import CommitSearch from './sections/CommitSearch.jsx';
import GraphHeader from './sections/GraphHeader.jsx';
import GraphStage from './sections/GraphStage.jsx';
import GraphToolbar from './sections/GraphToolbar.jsx';
import SprintsPanel from './sections/SprintsPanel.jsx';
import {
  BRANCHES,
  COMMITS,
  NODE_STYLES,
  REPOSITORY,
  SELECTED_COMMIT,
  SPRINTS,
  VIEWS,
} from './graphData.js';
import { filterCommits } from '../../lib/graphScene.js';
import { updateSettings } from '../../store/settingsSlice.js';
import './Graph.css';

const DEFAULT_CAMERA = { view: 'iso', yaw: 324, pitch: 36, zoom: 100 };

export default function Graph({
  repository = REPOSITORY,
  branches = BRANCHES,
  commits = COMMITS,
  sprints = SPRINTS,
  commit,
  mode = 'demo',
  sprintId,
  onSelectSprint,
  onManageSprints,
  marks,
  banner,
  onBranchSelected,
  onSelectCommit,
  onDeselectCommit,
}) {
  const dispatch = useDispatch();
  const theme = useSelector((state) => state.ui.theme);
  const {
    node_style: nodeStyle,
    graph_shadows: shadows,
    graph_view: view,
    accent_color: accent,
    show_graph_legend: showLegend,
  } = useSelector((state) => state.settings.values);
  const [cameraOverride, setCameraOverride] = useState(null);
  const preset = VIEWS.find((option) => option.id === view) ?? VIEWS[0];
  const camera = cameraOverride ?? {
    ...DEFAULT_CAMERA,
    view: preset.id,
    yaw: preset.yaw,
    pitch: preset.pitch,
  };
  const setCamera = (change) =>
    setCameraOverride((current) =>
      typeof change === 'function' ? change(current ?? camera) : change,
    );
  const update = (patch) => dispatch(updateSettings(patch));
  const preferredBranch =
    branches.find((item) => item.name === 'feature/search')?.name ?? branches[0]?.name ?? null;
  const [selectedBranch, setSelectedBranch] = useState(preferredBranch);
  const activeBranch = branches.some((item) => item.name === selectedBranch)
    ? selectedBranch
    : preferredBranch;
  const [selectedSha, setSelectedSha] = useState(SELECTED_COMMIT.sha);
  const [panY, setPanY] = useState(0);
  const [hiddenBranches, setHiddenBranches] = useState(() => new Set());
  const [demoSprint, setDemoSprint] = useState('all');
  // У репозитория выбранный спринт хранится в Redux: его же открывает экран тимлида.
  const isRepo = mode === 'repo';
  const selectedSprint = isRepo ? (sprintId ?? 'all') : demoSprint;
  const [query, setQuery] = useState('');
  const [showFiles, setShowFiles] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const changeView = (viewId) => {
    update({ graph_view: viewId });
    setCameraOverride(null);
  };

  const changeZoom = (delta) => {
    setCamera((current) => ({
      ...current,
      zoom: Math.min(200, Math.max(25, current.zoom + delta)),
    }));
  };

  const panBy = (delta) => {
    setPanY((current) => Math.min(180, Math.max(-180, current + delta)));
  };

  const resetCamera = () => {
    setCamera({ ...DEFAULT_CAMERA });
    setPanY(0);
  };

  const rotateCamera = (deltaYaw, deltaPitch) => {
    setCamera((current) => ({
      ...current,
      view: 'custom',
      yaw: ((Math.round(current.yaw + deltaYaw) % 360) + 360) % 360,
      pitch: Math.min(86, Math.max(0, Math.round(current.pitch + deltaPitch))),
    }));
  };

  const selectCommit = (sha) => {
    if (mode === 'demo') setSelectedSha(sha);
    const found = commits.find((item) => item.sha === sha);
    if (found) setSelectedBranch(found.branch);
    onSelectCommit?.(sha);
  };

  const deselectCommit = () => {
    if (mode === 'demo') setSelectedSha(null);
    onDeselectCommit?.();
  };

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      if (mode === 'demo') setSelectedSha(null);
      onDeselectCommit?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, onDeselectCommit]);

  const selectBranch = (name) => {
    setSelectedBranch(name);
    if (mode === 'demo') {
      const last = commits
        .filter((item) => item.branch === name)
        .reduce(
          (latest, item) =>
            !latest || Date.parse(item.date) > Date.parse(latest.date) ? item : latest,
          null,
        );
      if (last) setSelectedSha(last.sha);
    }
    onBranchSelected?.(branches.find((item) => item.name === name) ?? { name });
  };

  const selectedCommit = useMemo(() => {
    if (mode === 'repo') return commit ?? null;
    if (commit) return commit;
    if (!selectedSha) return null;
    if (selectedSha === SELECTED_COMMIT.sha) return SELECTED_COMMIT;
    const item = commits.find((entry) => entry.sha === selectedSha);
    if (!item) return SELECTED_COMMIT;

    const branch = branches.find((entry) => entry.name === item.branch);
    const [year, month, day] = item.date.slice(0, 10).split('-');
    const author = item.author ?? 'Участник команды';
    const initials = author
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

    return {
      branch: item.branch,
      branchColor: branch?.color,
      title: item.message ?? `Коммит ${item.sha}`,
      sha: item.sha,
      date: `${day}.${month}.${year}`,
      sprint: item.sprint ? `спринт ${item.sprint.split('-')[1]}` : undefined,
      author,
      authorInitials: initials,
      added: item.added,
      removed: item.removed,
      files: item.files ?? [],
    };
  }, [mode, commit, selectedSha, commits, branches]);

  const toggleBranchVisibility = (name) => {
    setHiddenBranches((current) => {
      const next = new Set(current);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
  };

  // Ищем среди того, что видно на графе: выбранный спринт и нескрытые ветки.
  const matches = useMemo(
    () =>
      searchCommits(
        filterCommits(commits, { selectedSprint: isRepo ? 'all' : selectedSprint, hiddenBranches }),
        query,
      ),
    [commits, isRepo, selectedSprint, hiddenBranches, query],
  );
  const found = useMemo(() => matches && new Set(matches.map((item) => item.sha)), [matches]);

  const sprint = sprints.find((item) => item.id === selectedSprint);
  const sprintLabel =
    sprints.length === 0 ? 'все коммиты' : sprint ? sprint.label.toLowerCase() : 'все спринты';
  const stageNote =
    sprint && commits.length === 0
      ? `${sprint.label}: ${sprint.emptyText ?? 'коммитов нет'}`
      : null;
  const nodeStyleLabel = NODE_STYLES.find((item) => item.id === nodeStyle).label.toLowerCase();

  return (
    <div className="graph-page" data-theme={theme}>
      <GraphHeader repository={repository} mode={mode} />
      <div className="graph-layout">
        <BranchesPanel
          branches={branches}
          showLegend={showLegend}
          selectedBranch={activeBranch}
          hiddenBranches={hiddenBranches}
          onSelectBranch={selectBranch}
          onToggleBranch={toggleBranchVisibility}
        />

        <main className="graph-main">
          <GraphToolbar
            theme={theme}
            onThemeChange={(next) => update({ graph_theme: next })}
            nodeStyle={nodeStyle}
            onNodeStyleChange={(next) => update({ node_style: next })}
            shadows={shadows}
            onShadowsChange={() => update({ graph_shadows: !shadows })}
            view={camera.view}
            onViewChange={changeView}
            yaw={camera.yaw}
            pitch={camera.pitch}
            zoom={camera.zoom}
          >
            <CommitSearch
              query={query}
              onQueryChange={setQuery}
              matches={matches}
              selectedSha={selectedCommit?.fullSha ?? selectedCommit?.sha}
              onSelect={selectCommit}
            />
          </GraphToolbar>

          {banner}

          <GraphStage
            accent={accent}
            commits={commits}
            branches={branches}
            selectedCommit={selectedCommit}
            showFiles={showFiles}
            selectedBranch={activeBranch}
            hiddenBranches={hiddenBranches}
            // Коммиты репозитория уже отобраны по датам спринта.
            selectedSprint={isRepo ? 'all' : selectedSprint}
            nodeStyle={nodeStyle}
            shadows={shadows}
            theme={theme}
            yaw={camera.yaw}
            pitch={camera.pitch}
            panY={panY}
            expanded={expanded}
            nodeStyleLabel={nodeStyleLabel}
            sprintLabel={sprintLabel}
            note={stageNote}
            marks={marks}
            found={found}
            zoom={camera.zoom}
            onReset={resetCamera}
            onRotate={rotateCamera}
            onPanUp={() => panBy(-28)}
            onPanDown={() => panBy(28)}
            onZoomBy={changeZoom}
            onZoomIn={() => changeZoom(25)}
            onZoomOut={() => changeZoom(-25)}
            onSelectCommit={selectCommit}
            onDeselectCommit={deselectCommit}
            onToggleExpanded={() => setExpanded((value) => !value)}
          />

          <SprintsPanel
            sprints={sprints}
            selectedSprint={selectedSprint}
            onSelectSprint={(id) =>
              isRepo ? onSelectSprint?.(id === 'all' ? null : id) : setDemoSprint(id)
            }
            onManage={onManageSprints}
          />
        </main>

        <CommitPanel
          commit={selectedCommit}
          showFiles={showFiles}
          onToggleFiles={() => setShowFiles((value) => !value)}
        />
      </div>
    </div>
  );
}
