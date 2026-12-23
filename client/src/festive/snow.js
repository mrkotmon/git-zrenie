/**
 * Снегопад без привязки к React и DOM: снежинки, сугробы и гирлянда.
 * Сугроб — массив высот с шагом CELL. У каждой карточки он свой, поэтому при прокрутке
 * снег остаётся лежать на ней.
 */
export const CELL = 4;
export const FLOOR_DEPTH = 22;
export const LEDGE_DEPTH = 9;

const GROWTH = 1.1;
const SLOPE = 1.6;
const BULBS = ['#ff5f57', '#ffc247', '#41c987', '#4aa3ff', '#e76bd0'];

// Насколько далеко от курсора шевелится снег и как быстро успокаивается, в долях за секунду.
const REACH = 130;
const CALM = 2.2;
const MAX_WIND = 900;

/** Насколько верхний край карточки опущен в точке x из-за скруглённых углов. */
export function edgeDrop(x, width, radii = [0, 0]) {
  const [left, right] = radii;
  const inside = x < left ? left - x : x > width - right ? x - (width - right) : 0;
  const radius = x < left ? left : right;
  return inside > 0 ? radius - Math.sqrt(Math.max(0, radius ** 2 - inside ** 2)) : 0;
}

/**
 * radii — скругления левого и правого верхних углов. На крутой части дуги снег не держится,
 * поэтому сугроб начинается там, где наклон меньше 45°.
 */
export function createDrift(width, depth, radii = [0, 0]) {
  const slope = 1 - Math.SQRT1_2;
  return {
    heights: new Float32Array(Math.max(1, Math.ceil(width / CELL))),
    depth,
    width,
    radii,
    first: Math.ceil((radii[0] * slope) / CELL),
    last: Math.max(1, Math.ceil(width / CELL)) - 1 - Math.ceil((radii[1] * slope) / CELL),
  };
}

/** Кладёт снежинку в сугроб. Лишний снег осыпается к соседям, у краёв сугроб сходит на нет. */
export function addSnow({ heights, depth, first, last }, x, amount) {
  let cell = Math.min(last, Math.max(first, Math.floor(x / CELL)));
  for (let moves = 0; moves < 60; moves += 1) {
    const left = cell > first ? heights[cell - 1] : Infinity;
    const right = cell < last ? heights[cell + 1] : Infinity;
    const lower = left <= right ? cell - 1 : cell + 1;
    if (heights[cell] + amount - Math.min(left, right) <= SLOPE) break;
    cell = lower;
  }
  const edge = Math.min(1, (Math.min(cell - first, last - cell) + 1) / 6);
  heights[cell] = Math.min(depth * edge, heights[cell] + amount);
}

/** От 0 до 1: сильнее всего у курсора, на расстоянии REACH почти незаметно. */
function influence(wind, x, y) {
  return Math.exp(-((x - wind.x) ** 2 + (y - wind.y) ** 2) / (REACH * REACH * 0.5));
}

export function createSnow({ width, height, random = Math.random }) {
  const snow = {
    width,
    height,
    time: 0,
    flakes: [],
    floor: createDrift(width, FLOOR_DEPTH),
    // Ветер от мышки: где она прошла и с какой скоростью.
    wind: { x: 0, y: 0, vx: 0, vy: 0 },
  };

  const reset = (flake, y) => {
    flake.x = random() * snow.width;
    flake.y = y;
    flake.size = 1 + random() * 2.2;
    // Крупные ближе к зрителю, поэтому падают быстрее.
    flake.speed = 22 + flake.size * 16 + random() * 14;
    flake.sway = 8 + random() * 16;
    flake.phase = random() * Math.PI * 2;
    flake.vx = 0;
    flake.vy = 0;
    return flake;
  };

  snow.resize = (nextWidth, nextHeight) => {
    if (nextWidth !== snow.width) snow.floor = createDrift(nextWidth, FLOOR_DEPTH);
    snow.width = nextWidth;
    snow.height = nextHeight;
    const count = Math.round(Math.min(150, Math.max(35, (nextWidth * nextHeight) / 10000)));
    while (snow.flakes.length < count) snow.flakes.push(reset({}, random() * nextHeight));
    snow.flakes.length = count;
  };

  /** Мышка сдвинулась: vx и vy — её скорость в пикселях за секунду. */
  snow.blow = (x, y, vx, vy) => {
    const limit = (value) => Math.max(-MAX_WIND, Math.min(MAX_WIND, value));
    snow.wind = { x, y, vx: limit(vx), vy: limit(vy) };
  };

  /** ledges: [{ x, y, width, drift }] — верхние края карточек в координатах окна. */
  snow.step = (seconds, ledges = []) => {
    snow.time += seconds;
    const { wind } = snow;
    const calm = Math.exp(-CALM * seconds);
    for (const flake of snow.flakes) {
      const before = flake.y;
      const near = influence(wind, flake.x, flake.y);
      // Мелкие снежинки легче, их сдувает сильнее.
      flake.vx = (flake.vx + (wind.vx * near * seconds * 6) / flake.size) * calm;
      flake.vy = (flake.vy + (wind.vy * near * seconds * 3) / flake.size) * calm;
      flake.y += (flake.speed + flake.vy) * seconds;
      flake.x +=
        flake.vx * seconds + Math.sin(snow.time * 0.8 + flake.phase) * flake.sway * seconds;

      const ledge = ledges.find(
        ({ x, y, width: span, drift }) =>
          flake.x >= x &&
          flake.x <= x + span &&
          before <= y + edgeDrop(flake.x - x, span, drift.radii) &&
          flake.y > y + edgeDrop(flake.x - x, span, drift.radii),
      );
      if (ledge) {
        addSnow(ledge.drift, flake.x - ledge.x, flake.size * GROWTH);
        reset(flake, -5);
      } else if (flake.y >= snow.height) {
        addSnow(snow.floor, flake.x, flake.size * GROWTH);
        reset(flake, -5);
      } else if (flake.x < -40 || flake.x > snow.width + 40) {
        reset(flake, -5);
      }
    }
    wind.vx *= calm;
    wind.vy *= calm;
  };

  snow.resize(width, height);
  return snow;
}

/**
 * Поверхность сугроба: точки { x, base, top } только там, где лежит снег. base повторяет край
 * карточки вместе со скруглением, top качается, когда рядом проходит мышка.
 */
export function driftSurface({ heights, first, last, width, radii, depth }, x, y, snow) {
  const { wind, time } = snow;
  const strength = Math.min(1, Math.hypot(wind.vx, wind.vy) / 500);
  const points = [];
  for (let i = first; i <= last; i += 1) {
    // Среднее по соседям сглаживает отдельные комки: сугроб выглядит пологим.
    let total = 0;
    for (let k = -3; k <= 3; k += 1) total += heights[i + k] ?? 0;
    // К краям сугроб сходит на нет плавно, без ступеньки.
    const height = (total / 7) * Math.min(1, Math.min(i - first, last - i) / 5);
    const at = Math.min(width, i * CELL);
    const base = y + edgeDrop(at, width, radii);
    const near = strength > 0.01 ? strength * influence(wind, x + at, base) : 0;
    const wave = Math.sin((x + at) * 0.06 - time * 9) * near * Math.min(height, depth) * 0.45;
    points.push({ x: x + at, base, top: base - Math.max(0, height + wave) });
  }
  return points;
}

function drawDrift(ctx, drift, x, y, snow, colors) {
  const points = driftSurface(drift, x, y, snow);
  if (!points.some(({ base, top }) => base - top > 0.4)) return;

  ctx.beginPath();
  points.forEach(({ x: at, top }, i) => (i === 0 ? ctx.moveTo(at, top) : ctx.lineTo(at, top)));
  for (const { x: at, base } of points.toReversed()) ctx.lineTo(at, base);
  ctx.closePath();
  ctx.fillStyle = colors.drift;
  ctx.fill();

  // Контур ведём только по снегу: на пустом месте он выглядел бы лишней чертой.
  ctx.beginPath();
  let drawing = false;
  for (const { x: at, base, top } of points) {
    const covered = base - top > 0.6;
    if (covered && drawing) ctx.lineTo(at, top);
    else if (covered) ctx.moveTo(at, top);
    drawing = covered;
  }
  ctx.strokeStyle = colors.shade;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Гирлянда под шапкой. Лампочки разгораются плавно: частое мигание мешает и небезопасно. */
function drawGarland(ctx, { y, width }, time) {
  const span = 120;
  const sag = 5;
  ctx.strokeStyle = 'rgba(90, 120, 105, 0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let x = 0; x < width; x += span) {
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + span / 2, y + sag * 2, x + span, y);
  }
  ctx.stroke();

  for (let index = 0, x = 15; x < width; index += 1, x += 30) {
    const t = (x % span) / span;
    const bulbY = y + 4 * sag * t * (1 - t) + 3;
    ctx.fillStyle = BULBS[index % BULBS.length];
    const glow = 0.5 + 0.5 * Math.sin(time * 1.3 + index * 1.7);
    ctx.globalAlpha = 0.12 + glow * 0.2;
    ctx.beginPath();
    ctx.arc(x, bulbY, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.6 + glow * 0.4;
    ctx.beginPath();
    ctx.ellipse(x, bulbY, 2.8, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

export function drawSnow(ctx, snow, { ledges = [], garland = null, colors }) {
  ctx.clearRect(0, 0, snow.width, snow.height);
  if (garland) drawGarland(ctx, garland, snow.time);
  for (const { x, y, drift } of ledges) drawDrift(ctx, drift, x, y, snow, colors);
  drawDrift(ctx, snow.floor, 0, snow.height, snow, colors);

  ctx.fillStyle = colors.flake;
  for (const { x, y, size } of snow.flakes) {
    ctx.globalAlpha = 0.35 + size * 0.17;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
