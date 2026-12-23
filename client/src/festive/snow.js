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

export function createDrift(width, depth) {
  return { heights: new Float32Array(Math.max(1, Math.ceil(width / CELL))), depth };
}

/** Кладёт снежинку в сугроб. Лишний снег осыпается к соседям, у краёв сугроб сходит на нет. */
export function addSnow({ heights, depth }, x, amount) {
  const last = heights.length - 1;
  let cell = Math.min(last, Math.max(0, Math.floor(x / CELL)));
  for (let moves = 0; moves < 60; moves += 1) {
    const left = cell > 0 ? heights[cell - 1] : Infinity;
    const right = cell < last ? heights[cell + 1] : Infinity;
    const lower = left <= right ? cell - 1 : cell + 1;
    if (heights[cell] + amount - Math.min(left, right) <= SLOPE) break;
    cell = lower;
  }
  const edge = Math.min(1, (Math.min(cell, last - cell) + 1) / 6);
  heights[cell] = Math.min(depth * edge, heights[cell] + amount);
}

export function createSnow({ width, height, random = Math.random }) {
  const snow = { width, height, time: 0, flakes: [], floor: createDrift(width, FLOOR_DEPTH) };

  const reset = (flake, y) => {
    flake.x = random() * snow.width;
    flake.y = y;
    flake.size = 1 + random() * 2.2;
    // Крупные ближе к зрителю, поэтому падают быстрее.
    flake.speed = 22 + flake.size * 16 + random() * 14;
    flake.sway = 8 + random() * 16;
    flake.phase = random() * Math.PI * 2;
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

  /** ledges: [{ x, y, width, drift }] — верхние края карточек в координатах окна. */
  snow.step = (seconds, ledges = []) => {
    snow.time += seconds;
    for (const flake of snow.flakes) {
      const before = flake.y;
      flake.y += flake.speed * seconds;
      flake.x += Math.sin(snow.time * 0.8 + flake.phase) * flake.sway * seconds;

      const ledge = ledges.find(
        ({ x, y, width: span }) =>
          before <= y && flake.y > y && flake.x >= x && flake.x <= x + span,
      );
      if (ledge) {
        addSnow(ledge.drift, flake.x - ledge.x, flake.size * GROWTH);
        reset(flake, -5);
      } else if (flake.y >= snow.height) {
        addSnow(snow.floor, flake.x, flake.size * GROWTH);
        reset(flake, -5);
      }
    }
  };

  snow.resize(width, height);
  return snow;
}

function drawDrift(ctx, { heights }, x, y, width, colors) {
  if (!heights.some((value) => value > 0.4)) return;
  // Среднее по соседям сглаживает отдельные комки: сугроб выглядит пологим.
  const surface = (index) => {
    let total = 0;
    for (let k = -3; k <= 3; k += 1) total += heights[index + k] ?? 0;
    return y - total / 7;
  };
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 1; i < heights.length; i += 1) ctx.lineTo(x + i * CELL, surface(i));
    ctx.lineTo(x + width, y);
  };
  trace();
  ctx.closePath();
  ctx.fillStyle = colors.drift;
  ctx.fill();
  trace();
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
  for (const { x, y, width, drift } of ledges) drawDrift(ctx, drift, x, y, width, colors);
  drawDrift(ctx, snow.floor, 0, snow.height, snow.width, colors);

  ctx.fillStyle = colors.flake;
  for (const { x, y, size } of snow.flakes) {
    ctx.globalAlpha = 0.35 + size * 0.17;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
