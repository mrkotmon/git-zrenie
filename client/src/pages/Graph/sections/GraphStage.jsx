import { useEffect, useMemo, useRef, useState } from 'react';
import { githubFileUrl } from '../../../lib/githubFileUrl.js';
import { sceneVariables } from '../../../theme/theme.js';
import {
  ChevronDownIcon,
  ChevronUpIcon,
  FullscreenIcon,
  MinusIcon,
  PlusIcon,
  ResetIcon,
} from '../../../components/icons/GraphIcons.jsx';
import {
  buildGraphScene,
  drawGraphScene,
  fileListLayout,
  filterCommits,
} from '../../../lib/graphScene.js';

function FileList({ layout, commit, panY, height }) {
  const [scrollEdges, setScrollEdges] = useState({ top: false, bottom: true });
  if (!layout) return null;
  const { rows, fileCount, left, top, width } = layout;
  const desiredHeight = 94 + Math.min(rows.length, 5) * 30;
  const y = Math.max(4, Math.min(height - desiredHeight - 4, top + panY));
  return (
    <section
      className="graph-file-list"
      aria-label="Файлы коммита"
      style={{ left, top: y, width, maxHeight: height - y - 4 }}
    >
      <div className="graph-file-list__commit">
        <strong>{commit.title || commit.sha}</strong>
        <small>{[commit.sha, commit.author].filter(Boolean).join(' · ')}</small>
      </div>
      <div
        className={[
          'graph-file-list__scroll',
          rows.length > 5 && scrollEdges.top ? 'graph-file-list__scroll--fade-top' : '',
          rows.length > 5 && scrollEdges.bottom ? 'graph-file-list__scroll--fade-bottom' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        tabIndex={rows.length > 5 ? 0 : undefined}
        onScroll={(event) => {
          const element = event.currentTarget;
          setScrollEdges({
            top: element.scrollTop > 0,
            bottom: element.scrollTop + element.clientHeight < element.scrollHeight - 1,
          });
        }}
      >
        <ul>
          {rows.map((file, index) => {
            const href =
              Array.isArray(commit.files) && commit.files.includes(file)
                ? githubFileUrl(commit, file)
                : null;
            return (
              <li key={`${index}:${file}`} title={file}>
                {href ? (
                  <a href={href} target="_blank" rel="noopener noreferrer">
                    {file}
                  </a>
                ) : (
                  file
                )}
              </li>
            );
          })}
        </ul>
      </div>
      {fileCount !== null && (
        <div className="graph-file-list__count">Файлов в коммите · {fileCount}</div>
      )}
    </section>
  );
}

function readColors(element) {
  const css = getComputedStyle(element);
  const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  return {
    grid: read('--g-grid', 'rgba(255, 255, 255, 0.06)'),
    text: read('--g-text', '#f3f5f9'),
    text2: read('--g-text-2', '#9aa2ae'),
    surface: read('--g-surface', '#101318'),
    surface2: read('--g-surface-2', '#151a22'),
    border: read('--g-border-strong', '#343c4a'),
    accent: read('--g-accent', '#d0302a'),
  };
}

function findNearestNode(scene, x, y, maxDistance = 24) {
  if (!scene) return null;
  let best = null;
  let bestDistance = maxDistance;
  for (const node of scene.nodes) {
    const distance = Math.hypot(node.x - x, node.y - y);
    if (distance <= bestDistance) {
      bestDistance = distance;
      best = node;
    }
  }
  return best;
}

export default function GraphStage({
  commits = [],
  branches = [],
  selectedCommit = null,
  showFiles = false,
  selectedBranch = null,
  hiddenBranches,
  selectedSprint = 'all',
  nodeStyle = 'spheres',
  shadows = true,
  theme = 'graphite',
  accent = 'red',
  yaw = 324,
  pitch = 36,
  panY = 0,
  expanded,
  nodeStyleLabel,
  sprintLabel,
  note,
  marks,
  found,
  zoom,
  onReset,
  onRotate,
  onPanUp,
  onPanDown,
  onZoomBy,
  onZoomIn,
  onZoomOut,
  onSelectCommit,
  onDeselectCommit,
  onToggleExpanded,
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const sceneRef = useRef(null);
  const dragRef = useRef(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const scene = useMemo(() => {
    if (size.width <= 0 || size.height <= 0) return null;
    return buildGraphScene(filterCommits(commits, { selectedSprint, hiddenBranches }), {
      yaw,
      pitch,
      zoom,
      laneOrder: branches.map((branch) => branch.name),
      width: size.width,
      height: size.height,
    });
  }, [commits, branches, selectedSprint, hiddenBranches, yaw, pitch, zoom, size]);
  const fileLayout = showFiles ? fileListLayout(scene, selectedCommit) : null;

  useEffect(() => {
    const update = () => {
      const element = stageRef.current;
      if (!element) return;
      const width = element.clientWidth ?? 0;
      const height = element.clientHeight ?? 0;
      setSize((current) =>
        current.width === width && current.height === height ? current : { width, height },
      );
    };

    update();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(update);
    if (stageRef.current) observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, [expanded]);

  useEffect(() => {
    const element = stageRef.current;
    const canvas = canvasRef.current;
    if (!element || !canvas || size.width <= 0 || size.height <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(0, panY);

    if (!scene) return;
    sceneRef.current = scene;
    drawGraphScene(ctx, scene, {
      colors: readColors(element),
      branches,
      nodeStyle,
      shadows,
      selectedCommit,
      selectedBranch,
      hideSelectedLabel: showFiles,
      marks,
      found,
      // Пояснение о пустом спринте выводим обычным текстом поверх сцены.
      ...(note ? { emptyText: '' } : {}),
    });
  }, [
    size,
    scene,
    commits,
    branches,
    selectedCommit,
    showFiles,
    selectedBranch,
    hiddenBranches,
    selectedSprint,
    nodeStyle,
    shadows,
    yaw,
    pitch,
    zoom,
    panY,
    theme,
    accent,
    note,
    marks,
    found,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !onZoomBy) return undefined;
    const handleWheel = (event) => {
      event.preventDefault();
      onZoomBy(event.deltaY < 0 ? 10 : -10);
    };
    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [onZoomBy]);

  const handlePointerDown = (event) => {
    if (event.button !== 0) return;
    if (!onRotate && !onSelectCommit) return;
    dragRef.current = { x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handlePointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (dx === 0 && dy === 0) return;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (Math.abs(dx) > 1 || Math.abs(dy) > 1) drag.moved = true;
    if (onRotate) onRotate(-dx * 0.4, dy * 0.3);
  };

  const handlePointerUp = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (!drag.moved) {
      const rect = event.currentTarget.getBoundingClientRect();
      // Сцена рисуется со сдвигом panY — переводим клик обратно в её координаты.
      const node = findNearestNode(
        sceneRef.current,
        event.clientX - rect.left,
        event.clientY - rect.top - panY,
      );
      if (node) onSelectCommit?.(node.commit.sha);
      else onDeselectCommit?.();
    }
  };

  return (
    <section
      ref={stageRef}
      className={`graph-stage${expanded ? ' graph-stage--expanded' : ''}`}
      style={sceneVariables(theme, accent)}
      aria-labelledby="graph-stage-title"
    >
      <h2 id="graph-stage-title" className="visually-hidden">
        Сцена графа 2.5D
      </h2>

      <div className="graph-stage__grid" aria-hidden="true" />

      <canvas
        ref={canvasRef}
        className="graph-canvas"
        role="img"
        aria-label="Граф веток и коммитов 2.5D"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      />

      <FileList
        commit={selectedCommit}
        key={showFiles ? (selectedCommit?.fullSha ?? selectedCommit?.sha ?? 'none') : 'hidden'}
        layout={fileLayout}
        panY={panY}
        height={size.height}
      />

      {note && (
        <p className="graph-stage__note" role="status">
          {note}
        </p>
      )}

      <p className="graph-stage__meta">
        Узлы: {nodeStyleLabel} · {sprintLabel} · масштаб {zoom}%
      </p>

      <div className="graph-stage__controls" role="group" aria-label="Управление сценой">
        <button
          type="button"
          className="graph-control"
          aria-label="Сбросить ракурс"
          onClick={onReset}
        >
          <ResetIcon />
        </button>

        <button
          type="button"
          className="graph-control"
          aria-label="Сдвинуть граф вверх"
          onClick={onPanUp}
        >
          <ChevronUpIcon />
        </button>
        <button
          type="button"
          className="graph-control"
          aria-label="Сдвинуть граф вниз"
          onClick={onPanDown}
        >
          <ChevronDownIcon />
        </button>
        <button type="button" className="graph-control" aria-label="Приблизить" onClick={onZoomIn}>
          <PlusIcon />
        </button>
        <button type="button" className="graph-control" aria-label="Отдалить" onClick={onZoomOut}>
          <MinusIcon />
        </button>
        <button
          type="button"
          className="graph-control"
          aria-label={expanded ? 'Свернуть сцену' : 'Развернуть сцену'}
          aria-pressed={expanded}
          onClick={onToggleExpanded}
        >
          <FullscreenIcon />
        </button>
      </div>
    </section>
  );
}
