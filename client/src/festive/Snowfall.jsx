import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { LEDGE_DEPTH, createDrift, createSnow, drawSnow } from './snow.js';
import { SNOW_STORAGE_KEY, isSnowAvailable } from './season.js';
import './festive.css';

// Карточки, на верхнем крае которых лежит снег.
const LEDGES = [
  '.graph-stage',
  '.branches__help',
  '.sprint',
  '.hero__card',
  '.card',
  '.cta__card',
  '.security__card',
  '.login__card',
  '.repo-card',
  '.repo-panel',
  '.stat-card',
  '.report-panel',
  '.runs-card',
  '.settings-card',
].join(',');
const HEADERS = '.app-header, .graph-header, .header, .login-header';
const MIN_LEDGE = 60;

const COLORS = {
  dark: { flake: '#eef5ff', drift: '#eef4fc', shade: 'rgba(170, 195, 225, 0.6)' },
  light: { flake: '#a9c3e2', drift: '#dbe7f5', shade: 'rgba(130, 160, 200, 0.75)' },
};

function runSnow(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;

  const drifts = new WeakMap();
  const root = document.documentElement;
  let snow = null;
  let elements = [];
  let header = null;
  let searchedAt = -Infinity;
  let last = null;
  let frame = 0;

  const resize = () => {
    const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
    const width = root.clientWidth;
    const height = globalThis.innerHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (snow) snow.resize(width, height);
    else snow = createSnow({ width, height });
  };

  const ledgeOf = (element) => {
    const { left: x, top: y, width } = element.getBoundingClientRect();
    if (width < MIN_LEDGE || y < 0 || y > snow.height) return null;
    // Карточка в прокручиваемом ряду видна не целиком: снег не должен висеть за её краем.
    if (x + width > element.parentElement.getBoundingClientRect().right + 1) return null;
    let entry = drifts.get(element);
    if (!entry || Math.abs(entry.width - width) > 1) {
      const style = getComputedStyle(element);
      const radii = [style.borderTopLeftRadius, style.borderTopRightRadius].map(
        (value) => Number.parseFloat(value) || 0,
      );
      entry = { width, drift: createDrift(width, LEDGE_DEPTH, radii) };
      drifts.set(element, entry);
    }
    return { x, y, width, drift: entry.drift };
  };

  const tick = (now) => {
    // Экраны меняются без перезагрузки, поэтому карточки ищем заново, но не каждый кадр.
    if (now - searchedAt > 500) {
      elements = [...document.querySelectorAll(LEDGES)];
      header = document.querySelector(HEADERS);
      searchedAt = now;
    }
    const ledges = elements.map(ledgeOf).filter(Boolean);
    const edge = header?.getBoundingClientRect();
    // После возврата на вкладку проходит много времени: ограничиваем шаг.
    snow.step(Math.min(0.05, last === null ? 0 : (now - last) / 1000), ledges);
    last = now;
    drawSnow(ctx, snow, {
      ledges,
      garland: edge && edge.bottom > 0 ? { y: edge.bottom, width: snow.width } : null,
      colors: root.dataset.theme === 'paper' ? COLORS.light : COLORS.dark,
    });
    frame = requestAnimationFrame(tick);
  };

  let pointer = null;
  const move = ({ clientX: x, clientY: y, timeStamp: at }) => {
    const seconds = pointer ? (at - pointer.at) / 1000 : 0;
    // После паузы скорость не вычислить: начинаем отсчёт заново.
    if (seconds > 0 && seconds < 0.2) {
      snow.blow(x, y, (x - pointer.x) / seconds, (y - pointer.y) / seconds);
    }
    pointer = { x, y, at };
  };

  resize();
  globalThis.addEventListener('resize', resize);
  globalThis.addEventListener('pointermove', move, { passive: true });
  frame = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(frame);
    globalThis.removeEventListener('resize', resize);
    globalThis.removeEventListener('pointermove', move);
  };
}

/** Снег поверх страницы. Клики проходят насквозь, программы чтения с экрана его не видят. */
export default function Snowfall() {
  const canvasRef = useRef(null);
  const enabled = useSelector((state) => state.ui.snow);
  const [available] = useState(() => isSnowAvailable());
  const visible = enabled && available;

  useEffect(() => {
    try {
      localStorage.setItem(SNOW_STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {
      // Хранилище может быть недоступно — тогда выбор просто не сохранится.
    }
  }, [enabled]);

  useEffect(() => (visible ? runSnow(canvasRef.current) : undefined), [visible]);

  return visible ? <canvas ref={canvasRef} className="snowfall" aria-hidden="true" /> : null;
}
