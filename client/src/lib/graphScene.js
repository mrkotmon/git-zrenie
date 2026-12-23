import { layoutCommits, project } from './layout.js';

const DEG = Math.PI / 180;
const MIN_STEP = 26;
const MAX_STEP = 120;
const HEIGHT_SCALE = 150;
const LANE_SPACING = 150;
// Подписи дат и спринтов — перед последней дорожкой, где нет коммитов.
const DATES_OFFSET = LANE_SPACING * 0.75;
const SPRINTS_OFFSET = LANE_SPACING * 1.8;
// Справа поверх canvas лежат кнопки управления сценой.
const CONTROLS_WIDTH = 76;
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
  const {
    yaw = 324,
    pitch = 36,
    zoom = 100,
    width = 800,
    height = 500,
    padding = 60,
    laneOrder,
  } = options;
  const layout = layoutCommits(commits, laneOrder);
  const yawRad = yaw * DEG;
  const pitchRad = pitch * DEG;
  const maxLines = commits.reduce((max, commit) => Math.max(max, changedLines(commit)), 0);
  const scaleMax = maxLines > 0 ? maxLines : 600;

  const lastLane = layout.reduce((max, point) => Math.max(max, point.z), 0);
  const lastStep = layout.reduce((max, point) => Math.max(max, point.x), 0);
  // Чем больше веток, тем глубже сцена. Растягиваем и время, иначе коммиты жмутся друг к другу.
  const step = Math.min(
    MAX_STEP,
    Math.max(MIN_STEP, (lastLane * LANE_SPACING * 1.5) / Math.max(1, lastStep)),
  );

  const points = layout.map((point, index) => {
    const commit = commits[index];
    return {
      commit,
      lane: point.z,
      x: point.x * step,
      y: heightForLines(commit.added, commit.removed, scaleMax) * HEIGHT_SCALE,
      z: point.z * LANE_SPACING,
    };
  });

  const maxLane = points.reduce((max, point) => Math.max(max, point.lane), 0);
  const maxX = points.reduce((max, point) => Math.max(max, point.x), 0);
  const maxZ = maxLane * LANE_SPACING;
  const maxY = Math.max(3.2, ...points.map((point) => point.y / HEIGHT_SCALE));
  const axisMaxY = maxY * HEIGHT_SCALE;
  const axisMaxX = Math.max(maxX * 1.06, maxX + step * 2, MIN_STEP * 12);
  const axisMaxZ = maxZ + LANE_SPACING * 0.5;

  const rawNodes = points.map((point) => ({
    point,
    world: project({ x: point.x, y: point.y, z: point.z }, yawRad, pitchRad),
  }));

  const hasSprints = commits.some((commit) => commit.sprint);
  const frontZ = maxZ + (hasSprints ? SPRINTS_OFFSET : DATES_OFFSET);
  const worldCorners = [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: frontZ },
    { x: maxX, y: 0, z: frontZ },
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
    point: projectWorld(group.sum / group.count, 0, maxZ + SPRINTS_OFFSET),
  }));

  return {
    nodes,
    sprints,
    dates: dateMarks(nodes).map(({ label, worldX }) => ({
      label,
      worldX,
      point: projectWorld(worldX, 0, maxZ + DATES_OFFSET),
    })),
    scale: fit,
    maxLane,
    maxX,
    maxZ,
    laneSpacing: LANE_SPACING,
    step,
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

const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });

/** Первый коммит каждого дня: шаг по оси одинаковый, поэтому даты подписываем у коммитов. */
function dateMarks(nodes) {
  const marks = [];
  for (const node of [...nodes].sort((a, b) => a.worldX - b.worldX)) {
    const label = dayFormat.format(new Date(node.commit.date)).replace('.', '');
    if (!marks.some((mark) => mark.label === label)) marks.push({ label, worldX: node.worldX });
  }
  return marks;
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

const LABEL_GAP = 11;

/**
 * Рисует подписи по порядку важности. У подписи может быть несколько мест: берём первое, где
 * нет ни текста, ни коммитов (nodes), затем просто без текста. Если заняты все — пропускаем.
 * drawn общий на всю сцену, чтобы разные группы подписей не пересекались.
 */
function drawLabels(ctx, labels, { drawn, nodes = [], halo, maxX = Infinity }) {
  for (const { text, places, font, color } of labels) {
    ctx.font = font;
    const width = textWidth(ctx, text);
    const free = places
      .map(({ x, y, align }) => {
        const left = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
        return { x, y, align, left: left - 4, right: left + width + 4 };
      })
      .filter(
        (box) =>
          box.left >= 0 &&
          box.right <= maxX &&
          drawn.every(
            (other) =>
              Math.abs(other.y - box.y) >= LABEL_GAP ||
              other.left >= box.right ||
              box.left >= other.right,
          ),
      );
    const covers = (box, node) =>
      Math.abs(node.y - box.y) < 9 && node.x > box.left - 2 && node.x < box.right + 2;
    const box = free.find((item) => !nodes.some((node) => covers(item, node))) ?? free[0];
    if (!box) continue;
    drawn.push(box);
    ctx.textAlign = box.align;
    if (halo) {
      // Обводка цветом фона: подпись читается, даже если под ней проходит линия.
      ctx.strokeStyle = halo;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeText?.(text, box.x, box.y);
    }
    ctx.fillStyle = color;
    ctx.fillText(text, box.x, box.y);
  }
}

/** Плавный переход между дорожками: лента отходит вдоль времени и так же возвращается. */
function transition(scene, from, to, floor) {
  const middle = (from.worldX + to.worldX) / 2;
  const at = (x, node) => scene.projectWorld(x, floor ? 0 : node.worldY, node.worldZ);
  return [at(middle, from), at(middle, to), floor ? to.floor : to];
}

/** Путь ветки: отход от основной, её коммиты и возврат. floor — тот же путь по плоскости,
 * move = false продолжает уже начатый контур. */
function traceBranch(ctx, scene, { forkNode, list, mergeNode }, floor = false, move = true) {
  const point = (node) => (floor ? node.floor : node);
  const start = point(forkNode ?? list[0]);
  if (move) ctx.moveTo(start.x, start.y);
  const curve = ([a, b, end]) => ctx.bezierCurveTo(a.x, a.y, b.x, b.y, end.x, end.y);
  if (forkNode) curve(transition(scene, forkNode, list[0], floor));
  appendSmoothPath(ctx, list.map(point));
  if (mergeNode) curve(transition(scene, list.at(-1), mergeNode, floor));
}

function drawAxes(ctx, scene, palette, drawn) {
  const { axis } = scene;
  drawArrow(ctx, axis.origin, axis.xEnd, palette.text2);
  drawArrow(ctx, axis.origin, axis.zEnd, palette.text2);
  drawArrow(ctx, axis.origin, axis.yEnd, palette.border);

  ctx.fillStyle = palette.text2;
  ctx.font = `600 11px ${FONT}`;
  ctx.textBaseline = 'middle';

  ctx.textAlign = 'left';
  ctx.fillText('Время', axis.xEnd.x + 6, axis.xEnd.y - 10);
  ctx.textAlign = 'right';
  ctx.fillText('Ветки', axis.zEnd.x - 10, axis.zEnd.y - 14);
  ctx.textAlign = 'left';
  // При взгляде сверху высота не видна, и её подписи слиплись бы в одну точку.
  if (Math.hypot(axis.yEnd.x - axis.origin.x, axis.yEnd.y - axis.origin.y) < 24) return;
  ctx.fillText('Строк в коммите', axis.yEnd.x + 8, axis.yEnd.y - 8);

  ctx.strokeStyle = palette.text2;
  ctx.lineWidth = 1;
  for (const tick of axis.ticks) line(ctx, { x: tick.point.x - 5, y: tick.point.y }, tick.point);
  drawLabels(
    ctx,
    axis.ticks.toReversed().map(({ label, point }) => ({
      text: label,
      places: [{ x: point.x - 9, y: point.y, align: 'right' }],
      font: `11px ${FONT}`,
      color: palette.text2,
    })),
    { drawn },
  );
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
  const placeRight = node.x + 24 + width <= scene.width - CONTROLS_WIDTH;
  const left = placeRight ? node.x + 24 : Math.max(12, node.x - width - 24);
  return { rows, fileCount: files?.length ?? null, width, left, top: node.y - 24 };
}

/** Номера шагов маршрута над узлами. */
function drawMarks(ctx, nodes, marks, palette) {
  ctx.font = `700 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const placed = [];
  for (const node of nodes) {
    const text = marks.get(node.commit.sha);
    if (!text) continue;
    const half = Math.max(11, textWidth(ctx, text) / 2 + 7);
    let y = node.y - 28;
    // Соседние коммиты стоят тесно: номер поднимаем, пока он не перестанет закрывать другие.
    const covers = (mark) =>
      Math.abs(mark.y - y) < 24 && Math.abs(mark.x - node.x) < mark.half + half;
    while (y >= 14 && placed.some(covers)) y -= 24;
    // У верхнего края места нет — ставим номер под узлом.
    if (y < 14) {
      y = node.y + 28;
      while (placed.some(covers)) y += 24;
    }
    const up = y < node.y ? 1 : -1;
    placed.push({ x: node.x, y, half });
    ctx.fillStyle = palette.accent;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1.5;
    line(ctx, { x: node.x, y: y + 11 * up }, { x: node.x, y: node.y - 8 * up });
    ctx.beginPath();
    ctx.arc(node.x - half + 11, y, 11, Math.PI / 2, Math.PI * 1.5);
    ctx.arc(node.x + half - 11, y, 11, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, node.x, y + 1);
  }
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
    // Номера шагов маршрута новичка: sha → «1» или «1, 3».
    marks = null,
    // sha найденных поиском коммитов: остальные бледнеют.
    found = null,
    emptyText = 'Нет коммитов для выбранных фильтров',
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
  // Цвет основной ветки задан переменной темы, а canvas понимает только готовое значение.
  const branchColors = new Map(
    branches.map(({ name, color }) => [name, color?.startsWith('var(') ? palette.text : color]),
  );
  const kinds = new Map(branches.map((branch) => [branch.name, branch.kind]));
  const nodes = scene.nodes;

  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (nodes.length === 0) {
    ctx.fillStyle = palette.text2;
    ctx.fillText(emptyText, scene.width / 2, scene.height / 2);
    return;
  }

  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  for (const { worldX, point } of scene.dates) {
    line(ctx, scene.projectWorld(worldX, 0, 0), point);
  }
  for (let lane = 0; lane <= scene.maxLane; lane += 1) {
    const z = lane * scene.laneSpacing;
    line(ctx, scene.projectWorld(0, 0, z), scene.projectWorld(scene.maxX, 0, z));
  }

  const drawn = [];
  drawAxes(ctx, scene, palette, drawn);

  const byBranch = new Map();
  for (const node of nodes) {
    const name = node.commit.branch;
    if (!byBranch.has(name)) byBranch.set(name, []);
    byBranch.get(name).push(node);
  }
  for (const list of byBranch.values()) list.sort((a, b) => a.worldX - b.worldX);

  const nodeBySha = new Map(nodes.map((node) => [node.commit.sha, node]));
  // Кто в какой коммит слит: { sha последнего коммита ветки → коммит слияния }.
  const mergedInto = new Map();
  for (const node of nodes) {
    for (const sha of (node.commit.parents ?? []).slice(1)) {
      if (nodeBySha.get(sha)?.commit.branch !== node.commit.branch) mergedInto.set(sha, node);
    }
  }

  const branchPaths = [...byBranch].map(([name, list]) => {
    const kind = kinds.get(name);
    const active = selectedBranch === name;
    const isMain = kind === 'main' || name === 'main';
    const done = kind === 'merged' || kind === 'stale';
    return {
      name,
      list,
      color: branchColors.get(name) ?? palette.accent,
      active,
      isMain,
      stale: kind === 'stale',
      // Законченные ветки бледнее, чтобы взгляд падал на те, что в работе.
      strength: active ? 1 : done ? 0.6 : 0.95,
      forkNode: isMain
        ? null
        : ((list[0].commit.parents ?? [])
            .map((sha) => nodeBySha.get(sha))
            .find((parent) => parent && parent.commit.branch !== name) ?? null),
      mergeNode: mergedInto.get(list.at(-1).commit.sha) ?? null,
    };
  });
  const strengths = new Map(branchPaths.map(({ name, strength }) => [name, strength]));

  // Законченные ветки рисуем первыми: те, что в работе, и выбранная ложатся поверх.
  branchPaths.sort((a, b) => a.strength - b.strength);
  for (const path of branchPaths) {
    const { color, active, isMain, stale, strength } = path;
    // Лента между коммитами и плоскостью: туда по верху, обратно по низу.
    ctx.beginPath();
    traceBranch(ctx, scene, path);
    const nodesOfPath = [path.forkNode, ...path.list, path.mergeNode].filter(Boolean);
    if (nodesOfPath.length > 1) {
      const last = nodesOfPath.at(-1).floor;
      ctx.lineTo(last.x, last.y);
      const back = {
        forkNode: path.mergeNode,
        list: path.list.toReversed(),
        mergeNode: path.forkNode,
      };
      traceBranch(ctx, scene, back, true, false);
      ctx.closePath();
      ctx.fillStyle = rgba(color, isMain ? 0.07 : active ? 0.24 : 0.14 * strength);
      ctx.fill();
    }

    if (stale) ctx.setLineDash?.([5, 5]);
    ctx.strokeStyle = rgba(color, strength);
    ctx.lineWidth = active || isMain ? 2.6 : 1.9;
    ctx.beginPath();
    traceBranch(ctx, scene, path, true);
    ctx.stroke();
    ctx.lineWidth = active ? 2.2 : 1.6;
    ctx.beginPath();
    traceBranch(ctx, scene, path);
    ctx.stroke();
    ctx.setLineDash?.([]);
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

  // Найденные поиском рисуем последними, чтобы их не закрыли соседи.
  const isFound = (node) => (found?.has(node.commit.sha) ? 1 : 0);
  const ordered = [...nodes].sort((a, b) => isFound(a) - isFound(b) || a.depth - b.depth);
  const selectedFullSha = selectedCommit ? (selectedCommit.fullSha ?? selectedCommit.sha) : null;
  for (const node of ordered) {
    const color = branchColors.get(node.commit.branch) ?? palette.accent;
    const lines = Math.max(0, node.commit.added ?? 0) + Math.max(0, node.commit.removed ?? 0);
    const radius = 5 + Math.min(4, Math.log10(lines + 1));
    const selected =
      selectedFullSha &&
      (node.commit.sha === selectedFullSha || node.commit.sha.startsWith(selectedFullSha));
    const matched = found?.has(node.commit.sha);
    const dim = found && !matched ? 0.25 : 1;
    if (matched) {
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 9, 0, TAU);
      ctx.stroke();
    }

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

    ctx.globalAlpha = dim * (selected ? 1 : Math.max(0.7, strengths.get(node.commit.branch)));
    drawNode(ctx, node, { color, radius, style: nodeStyle, surface: palette.surface });
    ctx.globalAlpha = 1;

    if (node.commit.merge || (node.commit.parents?.length ?? 0) > 1) {
      ctx.strokeStyle = rgba(color, 0.85 * dim);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(node.x, node.y, radius + 4, 0, TAU);
      ctx.stroke();
    }
  }

  ctx.textBaseline = 'middle';
  const importance = ({ active, isMain, strength }) => (active ? 3 : isMain ? 2 : strength);
  const branchLabels = [...branchPaths]
    .sort((a, b) => importance(b) - importance(a))
    .map(({ name, list, color, active, isMain }) => {
      const { x, y } = list.at(-1).floor;
      const start = list[0].floor;
      const before = { x: start.x - 11, y: start.y + 9, align: 'right' };
      const places = [
        { x: x + 11, y: y + 9, align: 'left' },
        before,
        { x: x + 11, y: y - 9, align: 'left' },
        { x: start.x - 11, y: start.y - 9, align: 'right' },
        { x, y: y + 20, align: 'center' },
      ];
      return {
        text: name,
        // Основную ветку подписываем в начале: у её конца обычно тесно от свежей работы.
        places: isMain ? [before, ...places] : places,
        font: active ? `600 12px ${FONT}` : `12px ${FONT}`,
        color,
      };
    });
  drawLabels(ctx, branchLabels, {
    drawn,
    nodes,
    halo: palette.surface,
    maxX: scene.width - CONTROLS_WIDTH,
  });

  drawLabels(
    ctx,
    scene.dates.map(({ label, point }) => ({
      text: label,
      places: [{ x: point.x, y: point.y, align: 'center' }],
      font: `11px ${FONT}`,
      color: palette.text2,
    })),
    { drawn },
  );

  drawLabels(
    ctx,
    scene.sprints.map(({ label, point }) => ({
      text: label,
      places: [{ x: point.x, y: point.y, align: 'center' }],
      font: `600 11px ${FONT}`,
      color: palette.text2,
    })),
    { drawn },
  );

  if (marks) drawMarks(ctx, nodes, marks, palette);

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
    const placeRight = selectedNode.x + 24 + boxWidth <= scene.width - CONTROLS_WIDTH;
    const x = placeRight
      ? selectedNode.x + 24
      : Math.min(scene.width - boxWidth - 12, Math.max(12, selectedNode.x - boxWidth - 24));
    const y = Math.min(
      scene.height - boxHeight - 12,
      Math.max(12, selectedNode.y - boxHeight - 18),
    );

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
