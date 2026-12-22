import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import BranchesPanel from './sections/BranchesPanel.jsx';
import CommitPanel from './sections/CommitPanel.jsx';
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
import { themeChanged } from '../../store/uiSlice.js';
import './Graph.css';

const DEFAULT_CAMERA = { view: 'iso', yaw: 324, pitch: 36, zoom: 100 };

export default function Graph({
  repository = REPOSITORY,
  branches = BRANCHES,
  commits = COMMITS,
  sprints = SPRINTS,
  commit,
  mode = 'demo',
  onBranchSelected,
  onSelectCommit,
  onDeselectCommit,
}) {
  const dispatch = useDispatch();
  const theme = useSelector((state) => state.ui.theme);
  const [nodeStyle, setNodeStyle] = useState('spheres');
  const [shadows, setShadows] = useState(true);
  const [camera, setCamera] = useState(() => ({ ...DEFAULT_CAMERA }));
  const preferredBranch =
    branches.find((item) => item.name === 'feature/search')?.name ?? branches[0]?.name ?? null;
  const [selectedBranch, setSelectedBranch] = useState(preferredBranch);
  const activeBranch = branches.some((item) => item.name === selectedBranch)
    ? selectedBranch
    : preferredBranch;
  const [selectedSha, setSelectedSha] = useState(SELECTED_COMMIT.sha);
  const [panY, setPanY] = useState(0);
  const [hiddenBranches, setHiddenBranches] = useState(() => new Set());
  const [selectedSprint, setSelectedSprint] = useState('all');
  const [showFiles, setShowFiles] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const changeView = (viewId) => {
    const preset = VIEWS.find((option) => option.id === viewId);
    setCamera((current) => ({
      ...current,
      view: viewId,
      yaw: preset.yaw,
      pitch: preset.pitch,
    }));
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

  const sprint = sprints.find((item) => item.id === selectedSprint);
  const sprintLabel =
    sprints.length === 0 ? 'все коммиты' : sprint ? sprint.label.toLowerCase() : 'все спринты';
  const nodeStyleLabel = NODE_STYLES.find((item) => item.id === nodeStyle).label.toLowerCase();

  return (
    <div className="graph-page" data-theme={theme}>
      <GraphHeader repository={repository} mode={mode} />
      <div className="graph-layout">
        <BranchesPanel
          branches={branches}
          selectedBranch={activeBranch}
          hiddenBranches={hiddenBranches}
          onSelectBranch={selectBranch}
          onToggleBranch={toggleBranchVisibility}
        />

        <main className="graph-main">
          <GraphToolbar
            theme={theme}
            onThemeChange={(next) => dispatch(themeChanged(next))}
            nodeStyle={nodeStyle}
            onNodeStyleChange={setNodeStyle}
            shadows={shadows}
            onShadowsChange={() => setShadows((value) => !value)}
            view={camera.view}
            onViewChange={changeView}
            yaw={camera.yaw}
            pitch={camera.pitch}
            zoom={camera.zoom}
          />

          <GraphStage
            commits={commits}
            branches={branches}
            selectedCommit={selectedCommit}
            showFiles={showFiles}
            selectedBranch={activeBranch}
            hiddenBranches={hiddenBranches}
            selectedSprint={selectedSprint}
            nodeStyle={nodeStyle}
            shadows={shadows}
            theme={theme}
            yaw={camera.yaw}
            pitch={camera.pitch}
            panY={panY}
            expanded={expanded}
            nodeStyleLabel={nodeStyleLabel}
            sprintLabel={sprintLabel}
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
            onSelectSprint={setSelectedSprint}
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
