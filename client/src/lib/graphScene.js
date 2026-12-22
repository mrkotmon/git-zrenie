import { layoutCommits, project } from './layout.js';

const DEG = Math.PI / 180;
const DAY_SPACING = 26;
const HEIGHT_SCALE = 150;
const LANE_SPACING = 150;
const BACK_OFFSET = LANE_SPACING * 0.9;
const TAU = Math.PI * 2;
const FONT = '"IBM Plex Sans Variable", system-ui, sans-serif';
const TICK_FRACTIONS = [0.25, 0.5, 1];
// Опорный ракурс для рамки сцены: вращение камеры не должно менять масштаб графа.
const FRAMING_YAW = 324 * DEG;
const FRAMING_PITCH = 36 * DEG;

function changedLines(commit) {
  return Math.max(0, commit.added ?? 0) + Math.max(0, commit.removed ?? 0);
}

function heightForLines(added, removed, scaleMax) {
  const lines = Math.max(0, added ?? 0) + Math.max(0, removed ?? 0);
  return scaleMax > 0 ? (lines / scaleMax) * 3 : 0;
}

function formatLines(value) {
  if (value >= 1_000_000) {
    const millions = (value / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return `${millions} млн`;
  }
  if (value >= 1_000) {
    const thousands = value / 1_000;
    const formatted =
      thousands >= 100 ? String(Math.round(thousands)) : thousands.toFixed(1).replace(/\.0$/, '');
    return `${formatted}к`;
  }
  return String(Math.round(value));
}

/** Оставляет коммиты выбранного спринта и скрытых веток. */
export function filterCommits(commits, { selectedSprint = 'all', hiddenBranches } = {}) {
  return commits.filter((commit) => {
    if (selectedSprint !== 'all' && commit.sprint !== selectedSprint) return false;
    return !hiddenBranches?.has(commit.branch);
  });
}

function formatSprint(id) {
  const match = /^sprint-(\d+)$/.exec(String(id));
  return match ? `Спринт ${match[1]}` : String(id);
}

/**
 * Собственный мини-движок 2.5D: коммиты живут в мировых координатах
 * (X — время, Z — ветка, Y — высота по числу изменённых строк),
 * а на экран переводятся тригонометрической проекцией с углами yaw и pitch.
 */
export function buildGraphScene(commits, options = {}) {
  const { yaw = 324, pitch = 36, zoom = 100, width = 800, height = 500, padding = 86 } = options;
  const layout = layoutCommits(commits);
  const yawRad = yaw * DEG;
  const pitchRad = pitch * DEG;
  const maxLines = commits.reduce((max, commit) => Math.max(max, changedLines(commit)), 0);
  const scaleMax = maxLines > 0 ? maxLines : 600;

  const points = layout.map((point, index) => {
    const commit = commits[index];
    return {
      commit,
      lane: point.z,
      x: point.x * DAY_SPACING,
      y: heightForLines(commit.added, commit.removed, scaleMax) * HEIGHT_SCALE,
      z: point.z * LANE_SPACING,
    };
  });

  const maxLane = points.reduce((max, point) => Math.max(max, point.lane), 0);
  const maxX = points.reduce((max, point) => Math.max(max, point.x), 0);
  const maxZ = maxLane * LANE_SPACING;
  const maxY = Math.max(3.2, ...points.map((point) => point.y / HEIGHT_SCALE));
  const axisMaxY = maxY * HEIGHT_SCALE;
  const axisMaxX = Math.max(maxX + DAY_SPACING * 9, DAY_SPACING * 12);
  const axisMaxZ = maxZ + LANE_SPACING * 0.9;

  const rawNodes = points.map((point) => ({
    point,
    world: project({ x: point.x, y: point.y, z: point.z }, yawRad, pitchRad),
  }));

  const worldCorners = [
    { x: 0, y: 0, z: -BACK_OFFSET },
    { x: maxX, y: 0, z: -BACK_OFFSET },
    { x: 0, y: 0, z: maxZ },
    { x: maxX, y: 0, z: maxZ },
    { x: axisMaxX, y: 0, z: 0 },
    { x: 0, y: 0, z: axisMaxZ },
    { x: 0, y: axisMaxY, z: 0 },
  ];

  // Масштаб считаем по опорному ракурсу, чтобы при вращении граф не «дышал».
  const framing = [
    ...points.map((point) => project(point, FRAMING_YAW, FRAMING_PITCH)),
    ...worldCorners.map((corner) => project(corner, FRAMING_YAW, FRAMING_PITCH)),
  ];
  const minSx = Math.min(...framing.map((p) => p.sx));
  const maxSx = Math.max(...framing.map((p) => p.sx));
  const minSy = Math.min(...framing.map((p) => p.sy));
  const maxSy = Math.max(...framing.map((p) => p.sy));
  const spanX = Math.max(1, maxSx - minSx);
  const spanY = Math.max(1, maxSy - minSy);
  const fit =
    Math.min(
      Math.max(160, width - padding * 2) / spanX,
      Math.max(160, height - padding * 2) / spanY,
    ) *
    (zoom / 100);

  // Центр берём по текущей проекции, чтобы вращение шло вокруг центра графа,
  // а не вокруг начала координат.
  const current = [
    ...rawNodes.map((node) => node.world),
    ...worldCorners.map((corner) => project(corner, yawRad, pitchRad)),
  ];
  const currentMinSx = Math.min(...current.map((p) => p.sx));
  const currentMaxSx = Math.max(...current.map((p) => p.sx));
  const currentMinSy = Math.min(...current.map((p) => p.sy));
  const currentMaxSy = Math.max(...current.map((p) => p.sy));
  const offsetX = width / 2 - ((currentMinSx + currentMaxSx) / 2) * fit;
  const offsetY = height / 2 - ((currentMinSy + currentMaxSy) / 2) * fit;

  const toScreen = (p) => ({
    x: offsetX + p.sx * fit,
    y: offsetY + p.sy * fit,
    depth: p.depth,
  });
  const projectWorld = (x, y, z) => toScreen(project({ x, y, z }, yawRad, pitchRad));

  const nodes = rawNodes.map(({ point, world }) => ({
    commit: point.commit,
    lane: point.lane,
    worldX: point.x,
    worldY: point.y,
    worldZ: point.z,
    ...toScreen(world),
    floor: projectWorld(point.x, 0, point.z),
  }));

  const sprintGroups = new Map();
  for (const node of nodes) {
    const id = node.commit.sprint;
    if (!id) continue;
    const current = sprintGroups.get(id) ?? { sum: 0, count: 0 };
    current.sum += node.worldX;
    current.count += 1;
    sprintGroups.set(id, current);
  }
  const sprints = [...sprintGroups.entries()].map(([id, group]) => ({
    id,
    label: formatSprint(id),
    point: projectWorld(group.sum / group.count, 0, -BACK_OFFSET),
  }));

  return {
    nodes,
    sprints,
    scale: fit,
    maxLane,
    maxX,
    maxZ,
    laneSpacing: LANE_SPACING,
    projectWorld,
    width,
    height,
    axis: {
      origin: projectWorld(0, 0, 0),
      xEnd: projectWorld(axisMaxX, 0, 0),
      zEnd: projectWorld(0, 0, axisMaxZ),
      yEnd: projectWorld(0, axisMaxY, 0),
      ticks: TICK_FRACTIONS.map((fraction) => ({
        value: scaleMax * fraction,
        label: formatLines(scaleMax * fraction),
        point: projectWorld(0, fraction * 3 * HEIGHT_SCALE, 0),
      })),
    },
  };
}

function rgba(hex, alpha) {
  if (typeof hex !== 'string' || !hex.startsWith('#')) return hex;
  const value = hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex;
  if (value.length !== 7) return hex;
  const r = parseInt(value.slice(1, 3), 16);
  const g = parseInt(value.slice(3, 5), 16);
  const b = parseInt(value.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function line(ctx, from, to) {
  ctx.beginPath();
  ctx.moveTo(from.x, from.y);
  ctx.lineTo(to.x, to.y);
  ctx.stroke();
}

function appendSmoothPath(ctx, points) {
  if (points.length < 2) return;
  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
    return;
  }
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] ?? p2;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p2.x, p2.y);
  }
}

function traceSmoothPath(ctx, points) {
  if (points.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  appendSmoothPath(ctx, points);
}

function drawArrow(ctx, from, to, color) {
  const head = 8;
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  line(ctx, from, to);
  ctx.beginPath();
  ctx.moveTo(to.x - head * Math.cos(angle - 0.45), to.y - head * Math.sin(angle - 0.45));
  ctx.lineTo(to.x, to.y);
  ctx.lineTo(to.x - head * Math.cos(angle + 0.45), to.y - head * Math.sin(angle + 0.45));
  ctx.stroke();
}

function textWidth(ctx, text) {
  if (typeof ctx.measureText === 'function') return ctx.measureText(text).width;
  return String(text).length * 7;
}

function fitText(ctx, text, maxWidth) {
  if (textWidth(ctx, text) <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && textWidth(ctx, `${cut}…`) > maxWidth) cut = cut.slice(0, -1);
  return `${cut}…`;
}

function drawNode(ctx, node, { color, radius, style, surface }) {
  if (style === 'spheres') {
    ctx.fillStyle = rgba(color, 0.2);
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius + 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.beginPath();
    ctx.arc(node.x - radius * 0.32, node.y - radius * 0.32, radius * 0.34, 0, TAU);
    ctx.fill();
    return;
  }

  if (style === 'rings') {
    ctx.fillStyle = surface;
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius + 1, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius + 1, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(node.x, node.y, radius * 0.42, 0, TAU);
    ctx.fill();
    return;
  }

  if (style === 'flat') {
    ctx.fillStyle = color;
    ctx.save();
    ctx.translate(node.x, node.y);
    ctx.scale(1, 0.42);
    ctx.beginPath();
    ctx.arc(0, 0, radius + 1, 0, TAU);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.fillStyle = color;
  ctx.fillRect(node.x - radius, node.y - radius, radius * 2, radius * 2);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(node.x - radius, node.y - radius, radius * 2, radius * 2);
}

function drawAxes(ctx, scene, palette) {
  const { axis } = scene;
  drawArrow(ctx, axis.origin, axis.xEnd, palette.text2);
  drawArrow(ctx, axis.origin, axis.zEnd, palette.text2);
  drawArrow(ctx, axis.origin, axis.yEnd, palette.border);

  ctx.fillStyle = palette.text2;
  ctx.font = `600 11px ${FONT}`;
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText('Время', axis.xEnd.x + 6, axis.xEnd.y - 10);
  ctx.textAlign = 'center';
  ctx.fillText('Ветки', axis.zEnd.x, axis.zEnd.y + 16);
  ctx.textAlign = 'left';
  ctx.fillText('Строк в коммите', axis.yEnd.x + 8, axis.yEnd.y - 8);

  ctx.font = `11px ${FONT}`;
  ctx.textAlign = 'right';
  for (const tick of axis.ticks) {
    ctx.strokeStyle = palette.text2;
    ctx.lineWidth = 1;
    line(ctx, { x: tick.point.x - 5, y: tick.point.y }, tick.point);
    ctx.fillText(tick.label, tick.point.x - 9, tick.point.y);
  }
}

/** Рисует сцену графа на переданном 2D-контексте canvas. */
export function fileListLayout(scene, selectedCommit) {
  const sha = selectedCommit?.fullSha ?? selectedCommit?.sha;
  const node =
    sha && scene?.nodes.find((item) => item.commit.sha === sha || item.commit.sha.startsWith(sha));
  if (!node) return null;
  const files = Array.isArray(selectedCommit.files) ? selectedCommit.files : null;
  const rows =
    files === null
      ? ['Данные о файлах недоступны']
      : files.length === 0
        ? ['Нет изменённых файлов']
        : files;
  const width = Math.min(260, Math.max(1, scene.width - 24));
  const placeRight = node.x + 24 + width <= scene.width - 12;
  const left = placeRight ? node.x + 24 : Math.max(12, node.x - width - 24);
  return { rows, fileCount: files?.length ?? null, width, left, top: node.y - 24 };
}

export function drawGraphScene(ctx, scene, options = {}) {
  const {
    colors = {},
    branches = [],
    nodeStyle = 'spheres',
    shadows = true,
    selectedCommit = null,
    selectedBranch = null,
    hideSelectedLabel = false,
  } = options;
  const palette = {
    grid: colors.grid ?? 'rgba(255, 255, 255, 0.06)',
    text: colors.text ?? '#f3f5f9',
    text2: colors.text2 ?? '#9aa2ae',
    surface: colors.surface ?? '#101318',
    surface2: colors.surface2 ?? '#151a22',
    border: colors.border ?? '#343c4a',
    accent: colors.accent ?? '#d0302a',
  };
  const branchColors = new Map(branches.map((branch) => [branch.name, branch.color]));
  const nodes = scene.nodes;

  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (nodes.length === 0) {
    ctx.fillStyle = palette.text2;
    ctx.fillText('Нет коммитов для выбранных фильтров', scene.width / 2, scene.height / 2);
    return;
  }

  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  const timeSteps = 8;
  for (let i = 0; i <= timeSteps; i += 1) {
    const x = (scene.maxX * i) / timeSteps;
    line(ctx, scene.projectWorld(x, 0, 0), scene.projectWorld(x, 0, scene.maxZ));
  }
  for (let lane = 0; lane <= scene.maxLane; lane += 1) {
    const z = lane * scene.laneSpacing;
    line(ctx, scene.projectWorld(0, 0, z), scene.projectWorld(scene.maxX, 0, z));
  }

  drawAxes(ctx, scene, palette);

  const byBranch = new Map();
  for (const node of nodes) {
    const name = node.commit.branch;
    if (!byBranch.has(name)) byBranch.set(name, []);
    byBranch.get(name).push(node);
  }
  for (const list of byBranch.values()) {
    list.sort((a, b) => Date.parse(a.commit.date) - Date.parse(b.commit.date));
  }

  const nodeBySha = new Map(nodes.map((node) => [node.commit.sha, node]));
  const branchPaths = [];
  for (const [name, list] of byBranch) {
    let forkNode = null;
    let mergeNode = null;
    if (name !== 'main' && list.length > 0) {
      const first = list[0];
      forkNode =
        (first.commit.parents ?? [])
          .map((sha) => nodeBySha.get(sha))
          .find((parent) => parent && parent.commit.branch !== name) ?? null;
      const head = list[list.length - 1];
      mergeNode =
        nodes.find(
          (node) => node.commit.branch !== name && (node.commit.parents ?? []).includes(head.sha),
        ) ?? null;
    }

    const sequence = [];
    if (forkNode) sequence.push(forkNode);
    for (const node of list) {
      if (!sequence.includes(node)) sequence.push(node);
    }
    if (mergeNode && !sequence.includes(mergeNode)) sequence.push(mergeNode);
    branchPaths.push({
      name,
      list,
      color: branchColors.get(name) ?? palette.accent,
      active: selectedBranch === name,
      sequence,
    });
  }

  for (const { name, color, active, sequence } of branchPaths) {
    const alpha = name === 'main' ? 0.07 : active ? 0.2 : 0.13;
    if (sequence.length < 2) {
      const node = sequence[0];
      if (!node) continue;
      const left = scene.projectWorld(node.worldX - DAY_SPACING * 0.9, 0, node.worldZ);
      const right = scene.projectWorld(node.worldX + DAY_SPACING * 0.9, 0, node.worldZ);
      ctx.beginPath();
      ctx.moveTo(node.x, node.y);
      ctx.lineTo(left.x, left.y);
      ctx.lineTo(right.x, right.y);
      ctx.closePath();
      ctx.fillStyle = rgba(color, alpha);
      ctx.fill();
      continue;
    }

    const bottom = sequence.map((node) => node.floor);
    ctx.beginPath();
    ctx.moveTo(sequence[0].x, sequence[0].y);
    appendSmoothPath(ctx, sequence);
    ctx.lineTo(bottom[bottom.length - 1].x, bottom[bottom.length - 1].y);
    appendSmoothPath(ctx, [...bottom].reverse());
    ctx.closePath();
    ctx.fillStyle = rgba(color, alpha);
    ctx.fill();
  }

  for (const { color, active, sequence } of branchPaths) {
    if (sequence.length < 2) continue;
    const floorPoints = sequence.map((node) => node.floor);
    traceSmoothPath(ctx, floorPoints);
    ctx.strokeStyle = rgba(color, active ? 0.95 : 0.7);
    ctx.lineWidth = active ? 2.6 : 2.1;
    ctx.stroke();

    traceSmoothPath(ctx, sequence);
    ctx.strokeStyle = rgba(color, active ? 0.95 : 0.75);
    ctx.lineWidth = active ? 2.2 : 1.7;
    ctx.stroke();
  }

  for (const node of nodes) {
    const color = branchColors.get(node.commit.branch) ?? palette.accent;
    ctx.strokeStyle = rgba(color, 0.5);
    ctx.lineWidth = 1.2;
    line(ctx, node.floor, node);
  }

  if (shadows) {
    for (const node of nodes) {
      const color = branchColors.get(node.commit.branch) ?? palette.accent;
      ctx.fillStyle = rgba(color, 0.16);
      ctx.save();
      ctx.translate(node.floor.x, node.floor.y);
      ctx.scale(1, 0.45);
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  const ordered = [...nodes].sort((a, b) => a.depth - b.depth);
  const selectedFullSha = selectedCommit ? (selectedCommit.fullSha ?? selectedCommit.sha) : null;
  for (const node of ordered) {
    const color = branchColors.get(node.commit.branch) ?? palette.accent;
    const lines = Math.max(0, node.commit.added ?? 0) + Math.max(0, node.commit.removed ?? 0);
    const radius = 5 + Math.min(4, Math.log10(lines + 1));
    const selected =
      selectedFullSha &&
      (node.commit.sha === selectedFullSha || node.commit.sha.startsWith(selectedFullSha));

    if (selected) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 7, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 4, 0, TAU);
      ctx.stroke();
    }

    drawNode(ctx, node, { color, radius, style: nodeStyle, surface: palette.surface });

    if ((node.commit.parents?.length ?? 0) > 1) {
      ctx.strokeStyle = rgba(color, 0.85);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 4, 0, TAU);
      ctx.stroke();
    }
  }

  ctx.font = `600 11px ${FONT}`;
  ctx.fillStyle = palette.text2;
  ctx.textAlign = 'center';
  for (const sprint of scene.sprints) {
    ctx.fillText(sprint.label, sprint.point.x, sprint.point.y);
  }

  ctx.textBaseline = 'middle';
  for (const [name, list] of byBranch) {
    const color = branchColors.get(name) ?? palette.accent;
    const latest = list.reduce(
      (best, node) => (Date.parse(node.commit.date) > Date.parse(best.commit.date) ? node : best),
      list[0],
    );
    const anchor = latest.floor;
    const alignRight = anchor.x > scene.width * 0.72;
    ctx.textAlign = alignRight ? 'right' : 'left';
    ctx.font = selectedBranch === name ? `600 12px ${FONT}` : `12px ${FONT}`;
    ctx.fillStyle = color;
    ctx.fillText(name, anchor.x + (alignRight ? -10 : 10), anchor.y + 8);
  }

  const selectedNode = selectedFullSha
    ? nodes.find(
        (node) =>
          node.commit.sha === selectedFullSha || node.commit.sha.startsWith(selectedFullSha),
      )
    : null;
  if (selectedNode && !hideSelectedLabel) {
    const title = selectedCommit.title || selectedNode.commit.message || selectedCommit.sha;
    const subtitle = [selectedCommit.sha, selectedCommit.author].filter(Boolean).join(' · ');
    ctx.font = `600 13px ${FONT}`;
    const titleWidth = textWidth(ctx, title);
    ctx.font = `12px ${FONT}`;
    const subtitleWidth = textWidth(ctx, subtitle);
    const boxWidth = Math.min(scene.width - 24, Math.max(titleWidth, subtitleWidth) + 24);
    const boxHeight = 48;
    const placeRight = selectedNode.x + 24 + boxWidth <= scene.width - 12;
    const x = placeRight
      ? selectedNode.x + 24
      : Math.min(scene.width - boxWidth - 12, Math.max(12, selectedNode.x - boxWidth - 24));
    const y = Math.min(scene.height - boxHeight - 12, Math.max(12, selectedNode.y - boxHeight / 2));

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    line(ctx, selectedNode, { x: placeRight ? x : x + boxWidth, y: y + boxHeight / 2 });

    ctx.fillStyle = palette.surface2;
    ctx.fillRect(x, y, boxWidth, boxHeight);
    ctx.strokeRect(x, y, boxWidth, boxHeight);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = palette.text;
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(fitText(ctx, title, boxWidth - 24), x + 12, y + 21);
    ctx.fillStyle = palette.text2;
    ctx.font = `12px ${FONT}`;
    ctx.fillText(fitText(ctx, subtitle, boxWidth - 24), x + 12, y + 38);
  }
}
