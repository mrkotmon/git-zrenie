import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { createStore } from '../../store/store.js';
import Graph from '../Graph/Graph.jsx';
import AppearanceSettings from './AppearanceSettings.jsx';
import { renderApp, signedInState, signedOutState } from '../../test/renderWithStore.jsx';
import { SETTINGS_DEFAULTS } from '../../store/settingsSlice.js';
import { readAvatar } from './ProfileSettings.jsx';

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ ...SETTINGS_DEFAULTS }) }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('Настройки', () => {
  it('открывает вкладки по адресу и через навигацию', async () => {
    renderApp({ url: '/settings', preloadedState: signedInState });
    expect(await screen.findByRole('heading', { name: 'Профиль' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Внешний вид' }));
    expect(screen.getByRole('heading', { name: 'Тема интерфейса' })).toBeInTheDocument();
  });

  it('направляет гостя на вход', () => {
    renderApp({ url: '/settings/profile', preloadedState: signedOutState });
    expect(screen.getByTestId('path')).toHaveTextContent('/login');
  });

  it('сохраняет имя и первый экран', async () => {
    const store = renderApp({ url: '/settings/profile', preloadedState: signedInState });
    await screen.findByRole('heading', { name: 'Профиль' });
    const name = screen.getByLabelText('Отображаемое имя');
    fireEvent.change(name, { target: { value: 'Ада' } });
    fireEvent.blur(name);
    expect(store.getState().settings.values.display_name).toBe('Ада');
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        '/api/settings',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Тимлиду' }));
    expect(screen.getByRole('button', { name: 'Тимлиду' })).toHaveAttribute('aria-pressed', 'true');
    expect(store.getState().settings.values.default_screen).toBe('lead');
  });

  it('проверяет фото и читает допустимый файл', async () => {
    await expect(readAvatar(new File(['x'], 'a.txt', { type: 'text/plain' }))).rejects.toThrow();
    await expect(readAvatar(new File(['x'], 'a.png', { type: 'image/png' }))).resolves.toMatch(
      /^data:image\/png/,
    );
  });

  it('загружает фото и возвращает аватар GitHub', async () => {
    const store = renderApp({ url: '/settings/profile', preloadedState: signedInState });
    await screen.findByRole('heading', { name: 'Профиль' });
    const input = screen.getByLabelText('Загрузить фото');
    fireEvent.change(input, {
      target: { files: [new File(['photo'], 'photo.png', { type: 'image/png' })] },
    });
    await waitFor(() =>
      expect(store.getState().settings.values.custom_avatar_url).toMatch(/^data:image\/png/),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Взять из GitHub' }));
    expect(store.getState().settings.values.custom_avatar_url).toBeNull();
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'x.txt', { type: 'text/plain' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Выберите PNG или JPG');
  });

  it('сообщает об ошибке удаления', async () => {
    vi.mocked(fetch).mockImplementation(async (url) =>
      url === '/api/settings/account'
        ? { ok: false }
        : { ok: true, json: async () => SETTINGS_DEFAULTS },
    );
    renderApp({ url: '/settings/profile', preloadedState: signedInState });
    await screen.findByRole('heading', { name: 'Профиль' });
    fireEvent.click(screen.getByRole('button', { name: 'Удалить аккаунт' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));
    await waitFor(() =>
      expect(
        screen
          .getAllByRole('alert')
          .some((item) => item.textContent.includes('выполнить действие')),
      ).toBe(true),
    );
  });

  it('подтверждает очистку истории и отменяет удаление аккаунта', async () => {
    renderApp({ url: '/settings/profile', preloadedState: signedInState });
    await screen.findByRole('heading', { name: 'Профиль' });
    fireEvent.click(screen.getByRole('button', { name: 'Удалить аккаунт' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    fireEvent.click(screen.getByRole('button', { name: 'Очистить историю' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));
    expect(fetch).toHaveBeenCalledWith(
      '/api/settings/history',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('связывает выбор темы и параметров с графом в обе стороны', () => {
    const store = createStore();
    const { container } = render(
      <Provider store={store}>
        <MemoryRouter>
          <div data-testid="appearance">
            <AppearanceSettings />
          </div>
          <Graph />
        </MemoryRouter>
      </Provider>,
    );
    const appearance = within(screen.getByTestId('appearance'));
    fireEvent.click(appearance.getByRole('button', { name: 'Бумага' }));
    expect(container.querySelector('.graph-page')).toHaveAttribute('data-theme', 'paper');
    fireEvent.click(
      within(container.querySelector('.graph-page')).getByRole('button', { name: 'Сверху' }),
    );
    expect(appearance.getByRole('button', { name: 'Сверху' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    // Подсказка видна сразу: без неё граф трудно прочитать.
    expect(screen.getByRole('heading', { name: 'Как читать' })).toBeInTheDocument();
    fireEvent.click(appearance.getByRole('switch', { name: 'Подсказка «Как читать»' }));
    expect(screen.queryByRole('heading', { name: 'Как читать' })).not.toBeInTheDocument();
    fireEvent.click(appearance.getByLabelText('Подсказка «Как читать»'));
    expect(screen.getByRole('heading', { name: 'Как читать' })).toBeInTheDocument();
    fireEvent.click(appearance.getByRole('button', { name: 'Синий' }));
    expect(store.getState().settings.values.accent_color).toBe('blue');
    const stage = container.querySelector('.graph-stage');
    expect(stage.style.getPropertyValue('--g-accent')).toBe('#4978f5');
  });
});
