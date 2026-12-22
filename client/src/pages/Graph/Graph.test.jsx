import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import Graph from './Graph.jsx';
import { createStore } from '../../store/store.js';

function renderGraph() {
  return render(
    <Provider store={createStore()}>
      <MemoryRouter>
        <Graph />
      </MemoryRouter>
    </Provider>,
  );
}

describe('Graph', () => {
  it('снимает выделение по Escape', () => {
    renderGraph();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('Выберите коммит на графе.')).toBeInTheDocument();
  });
  it('показывает окружение графа и панель выбранного коммита', () => {
    renderGraph();

    expect(screen.getByRole('img', { name: 'Граф веток и коммитов 2.5D' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ветки' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'develop, Интеграция' })).toBeInTheDocument();
    expect(screen.getByText('Пагинация результатов')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Спринт 8/ })).toBeInTheDocument();
    expect(screen.getByText('Выбранный коммит')).toBeInTheDocument();
  });

  it('переключает тему, форму узлов и тени', () => {
    const { container } = renderGraph();

    fireEvent.click(screen.getByRole('button', { name: 'Бумага' }));
    expect(container.querySelector('.graph-page')).toHaveAttribute('data-theme', 'paper');
    expect(screen.getByRole('button', { name: 'Бумага' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Сферы' }));
    expect(screen.getByText(/Узлы: сферы/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Тени: вкл' }));
    expect(screen.getByRole('button', { name: 'Тени: выкл' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('выбирает и скрывает ветку', () => {
    renderGraph();
    const develop = screen.getByRole('button', { name: 'develop, Интеграция' });

    fireEvent.click(develop);
    expect(develop).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Обновление ветки develop' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть ветку develop' }));
    expect(screen.getByRole('button', { name: 'Показать ветку develop' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Показать ветку develop' }));
    expect(screen.getByRole('button', { name: 'Скрыть ветку develop' })).toBeInTheDocument();
  });

  it('управляет ракурсом, масштабом и полноэкранным режимом', () => {
    const { container } = renderGraph();

    fireEvent.click(screen.getByRole('button', { name: 'Сверху' }));
    expect(screen.getByText(/поворот 0°, наклон 86°/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Приблизить' }));
    expect(screen.getByText(/Узлы: сферы · все спринты · масштаб 125%/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отдалить' }));
    expect(screen.getByText(/Узлы: сферы · все спринты · масштаб 100%/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сдвинуть граф вверх' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сдвинуть граф вниз' }));
    expect(screen.getByText(/поворот 0°, наклон 86°/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить ракурс' }));
    expect(screen.getByText(/поворот 324°, наклон 36°/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Развернуть сцену' }));
    expect(container.querySelector('.graph-stage')).toHaveClass('graph-stage--expanded');

    fireEvent.click(screen.getByRole('button', { name: 'Свернуть сцену' }));
    expect(container.querySelector('.graph-stage')).not.toHaveClass('graph-stage--expanded');
  });

  it('фильтрует спринты и переключает подписи файлов', () => {
    renderGraph();

    fireEvent.click(screen.getByRole('button', { name: /Спринт 3/ }));
    expect(screen.getByText(/Узлы: сферы · спринт 3 · масштаб 100%/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Файлы на карте' }));
    expect(screen.getByRole('button', { name: 'Файлы на карте' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Все' }));
    expect(screen.getByText(/все спринты/)).toBeInTheDocument();
  });
});
