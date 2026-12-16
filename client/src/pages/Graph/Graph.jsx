import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import BranchesPanel from './sections/BranchesPanel.jsx';
import CommitPanel from './sections/CommitPanel.jsx';
import GraphHeader from './sections/GraphHeader.jsx';
import GraphStage from './sections/GraphStage.jsx';
import GraphToolbar from './sections/GraphToolbar.jsx';
import SprintsPanel from './sections/SprintsPanel.jsx';
import { BRANCHES, NODE_STYLES, REPOSITORY, SELECTED_COMMIT, SPRINTS, VIEWS } from './graphData.js';
import { themeChanged } from '../../store/uiSlice.js';
import './Graph.css';

const DEFAULT_CAMERA = { view: 'iso', yaw: 324, pitch: 36, zoom: 100 };

export default function Graph({
  repository = REPOSITORY,
  branches = BRANCHES,
  sprints = SPRINTS,
  commit = SELECTED_COMMIT,
  mode = 'demo',
  onBranchSelected,
}) {
  const dispatch = useDispatch();
  const theme = useSelector((state) => state.ui.theme);
  const [nodeStyle, setNodeStyle] = useState('commits');
  const [shadows, setShadows] = useState(true);
  const [camera, setCamera] = useState(() => ({ ...DEFAULT_CAMERA }));
  const preferredBranch =
    branches.find((item) => item.name === 'feature/search')?.name ?? branches[0]?.name ?? null;
  const [selectedBranch, setSelectedBranch] = useState(preferredBranch);
  const activeBranch = branches.some((item) => item.name === selectedBranch)
    ? selectedBranch
    : preferredBranch;
  const [hiddenBranches, setHiddenBranches] = useState(() => new Set());
  const [selectedSprint, setSelectedSprint] = useState('all');
  const [showFiles, setShowFiles] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const changeView = (viewId) => {
    const preset = VIEWS.find((option) => option.id === viewId);
    setCamera((current) => ({
      ...current,
      view: viewId,
      yaw: preset.yaw,
      pitch: preset.pitch,
    }));
  };

  const changePitch = (delta) => {
    setCamera((current) => ({
      ...current,
      view: 'custom',
      pitch: Math.min(86, Math.max(0, current.pitch + delta)),
    }));
  };

  const changeZoom = (delta) => {
    setCamera((current) => ({
      ...current,
      zoom: Math.min(200, Math.max(25, current.zoom + delta)),
    }));
  };

  const resetCamera = () => {
    setCamera({ ...DEFAULT_CAMERA });
    setRefreshKey((key) => key + 1);
  };

  const refreshScene = () => setRefreshKey((key) => key + 1);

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

  const selectBranch = (name) => {
    setSelectedBranch(name);
    if (onBranchSelected) {
      onBranchSelected(branches.find((item) => item.name === name) ?? { name });
    }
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
            expanded={expanded}
            refreshKey={refreshKey}
            nodeStyleLabel={nodeStyleLabel}
            sprintLabel={sprintLabel}
            zoom={camera.zoom}
            onReset={resetCamera}
            onRefresh={refreshScene}
            onPitchUp={() => changePitch(6)}
            onPitchDown={() => changePitch(-6)}
            onZoomIn={() => changeZoom(25)}
            onZoomOut={() => changeZoom(-25)}
            onToggleExpanded={() => setExpanded((value) => !value)}
          />

          <SprintsPanel
            sprints={sprints}
            selectedSprint={selectedSprint}
            onSelectSprint={setSelectedSprint}
          />
        </main>

        <CommitPanel
          commit={commit}
          showFiles={showFiles}
          onToggleFiles={() => setShowFiles((value) => !value)}
        />
      </div>
    </div>
  );
}
