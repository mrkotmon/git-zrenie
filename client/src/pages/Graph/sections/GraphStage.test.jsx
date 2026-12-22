import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import GraphStage from './GraphStage.jsx';
import { BRANCHES, COMMITS, SELECTED_COMMIT } from '../graphData.js';
import { buildGraphScene } from '../../../lib/graphScene.js';

function fakeContext() {
  return {
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    fillText: vi.fn(),
    measureText: vi.fn((text) => ({ width: String(text).length * 6 })),
  };
}

function renderStage(props = {}) {
  return render(
    <GraphStage
      commits={COMMITS}
      branches={BRANCHES}
      selectedCommit={SELECTED_COMMIT}
      selectedBranch="feature/search"
      selectedSprint="all"
      nodeStyle="commits"
      shadows
      theme="graphite"
      yaw={324}
      pitch={36}
      expanded={false}
      nodeStyleLabel="коммиты"
      sprintLabel="все спринты"
      zoom={100}
      onReset={vi.fn()}
      onRotate={vi.fn()}
      onPanUp={vi.fn()}
      onPanDown={vi.fn()}
      onZoomBy={vi.fn()}
      onZoomIn={vi.fn()}
      onZoomOut={vi.fn()}
      onSelectCommit={vi.fn()}
      onToggleExpanded={vi.fn()}
      {...props}
    />,
  );
}

describe('GraphStage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('снимает выделение при клике на пустое место', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(fakeContext());
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
    const onDeselectCommit = vi.fn();
    renderStage({ onDeselectCommit });
    const canvas = screen.getByRole('img', { name: 'Граф веток и коммитов 2.5D' });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0 });
    fireEvent(canvas, new MouseEvent('pointerdown', { clientX: 0, clientY: 0, bubbles: true }));
    fireEvent(canvas, new MouseEvent('pointerup', { clientX: 0, clientY: 0, bubbles: true }));
    expect(onDeselectCommit).toHaveBeenCalledOnce();
  });

  it('показывает файлы выбранного коммита на сцене по запросу', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);

    const { rerender } = renderStage();
    expect(screen.queryByRole('region', { name: 'Файлы коммита' })).not.toBeInTheDocument();
    const files = Array.from({ length: 7 }, (_, index) => `file-${index}.js`);
    rerender(
      <GraphStage
        commits={COMMITS}
        branches={BRANCHES}
        selectedCommit={{
          ...SELECTED_COMMIT,
          files,
        }}
        showFiles
        zoom={100}
      />,
    );
    expect(screen.getByText('file-0.js')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'file-0.js' })).toHaveAttribute(
      'href',
      'https://github.com/acme/payments-service/blob/062ef5a/file-0.js',
    );
    expect(screen.getByRole('link', { name: 'file-0.js' })).toHaveAttribute('target', '_blank');
    expect(screen.getByText('file-6.js')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ещё|Свернуть/ })).not.toBeInTheDocument();
    const scroll = screen.getByText('file-0.js').closest('.graph-file-list__scroll');
    expect(scroll).toHaveClass('graph-file-list__scroll--fade-bottom');
    expect(screen.getByText('Файлов в коммите · 7')).toBeInTheDocument();
    Object.defineProperty(scroll, 'scrollHeight', { value: 126 });
    scroll.scrollTop = 100;
    fireEvent.scroll(scroll);
    expect(scroll).toHaveClass('graph-file-list__scroll--fade-top');
    expect(scroll).not.toHaveClass('graph-file-list__scroll--fade-bottom');
  });

  it('рисует граф на canvas и показывает подпись сцены', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);

    renderStage();

    expect(screen.getByRole('img', { name: 'Граф веток и коммитов 2.5D' })).toBeInTheDocument();
    expect(screen.getByText('Узлы: коммиты · все спринты · масштаб 100%')).toBeInTheDocument();
    expect(ctx.setTransform).toHaveBeenCalled();
    expect(ctx.fillText).toHaveBeenCalled();
  });

  it('показывает сообщение на canvas, если фильтры скрыли все коммиты', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);

    renderStage({ commits: [] });

    expect(ctx.fillText).toHaveBeenCalledWith('Нет коммитов для выбранных фильтров', 400, 250);
  });

  it('не рисует, пока у сцены нет размеров', () => {
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(0);

    renderStage();

    expect(getContext).not.toHaveBeenCalled();
  });

  it('вращает камеру перетаскиванием мышью', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
    const onRotate = vi.fn();

    renderStage({ onRotate });
    const canvas = screen.getByRole('img', { name: 'Граф веток и коммитов 2.5D' });

    fireEvent(canvas, new MouseEvent('pointerdown', { clientX: 100, clientY: 100, bubbles: true }));
    fireEvent(canvas, new MouseEvent('pointermove', { clientX: 150, clientY: 120, bubbles: true }));
    fireEvent(canvas, new MouseEvent('pointerup', { bubbles: true }));

    expect(onRotate).toHaveBeenCalledWith(-20, 6);
  });

  it('меняет масштаб колесиком мыши', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
    const onZoomBy = vi.fn();

    renderStage({ onZoomBy });
    const canvas = screen.getByRole('img', { name: 'Граф веток и коммитов 2.5D' });

    fireEvent.wheel(canvas, { deltaY: -120 });
    fireEvent.wheel(canvas, { deltaY: 120 });

    expect(onZoomBy).toHaveBeenNthCalledWith(1, 10);
    expect(onZoomBy).toHaveBeenNthCalledWith(2, -10);
  });

  it('выбирает коммит кликом по ближайшему узлу', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
    const onSelectCommit = vi.fn();
    const scene = buildGraphScene(COMMITS, { width: 800, height: 500 });
    const target = scene.nodes[5];

    renderStage({ onSelectCommit });
    const canvas = screen.getByRole('img', { name: 'Граф веток и коммитов 2.5D' });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0 });

    fireEvent(
      canvas,
      new MouseEvent('pointerdown', { clientX: target.x, clientY: target.y, bubbles: true }),
    );
    fireEvent(
      canvas,
      new MouseEvent('pointerup', { clientX: target.x, clientY: target.y, bubbles: true }),
    );

    expect(onSelectCommit).toHaveBeenCalledWith(target.commit.sha);
  });

  it('учитывает сдвиг графа при выборе коммита кликом', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
    const onSelectCommit = vi.fn();
    const scene = buildGraphScene(COMMITS, { width: 800, height: 500 });
    const target = scene.nodes[5];
    const panY = 60;

    renderStage({ onSelectCommit, panY });
    const canvas = screen.getByRole('img', { name: 'Граф веток и коммитов 2.5D' });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0 });

    fireEvent(
      canvas,
      new MouseEvent('pointerdown', {
        clientX: target.x,
        clientY: target.y + panY,
        bubbles: true,
      }),
    );
    fireEvent(
      canvas,
      new MouseEvent('pointerup', {
        clientX: target.x,
        clientY: target.y + panY,
        bubbles: true,
      }),
    );

    expect(onSelectCommit).toHaveBeenCalledWith(target.commit.sha);
  });

  it('сдвигает граф по вертикали и передаёт смещение в отрисовку', () => {
    const ctx = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
    const onPanUp = vi.fn();
    const onPanDown = vi.fn();

    renderStage({ panY: 20, onPanUp, onPanDown });

    expect(ctx.translate).toHaveBeenCalledWith(0, 20);
    fireEvent.click(screen.getByRole('button', { name: 'Сдвинуть граф вверх' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сдвинуть граф вниз' }));
    expect(onPanUp).toHaveBeenCalled();
    expect(onPanDown).toHaveBeenCalled();
  });
});
