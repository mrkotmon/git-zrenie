import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import Runs from './Runs.jsx';
import { settingsPatched } from '../../store/settingsSlice.js';
import { renderApp, renderWithStore, signedInState } from '../../test/renderWithStore.jsx';

function renderRuns(runs = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ runs }) }),
  );
  return renderWithStore(<Runs />, {
    path: '/runs',
    preloadedState: signedInState,
  });
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe('Мои разборы', () => {
  it('показывает профиль пользователя из базы', () => {
    renderRuns();

    const profile = screen.getByRole('complementary', {
      name: 'Профиль',
    });

    expect(profile).toHaveTextContent('@ada');
    expect(profile).toHaveTextContent('В Git Зрении с 15 сентября 2026');

    expect(screen.getByRole('link', { name: /github\.com\/ada/ })).toHaveAttribute(
      'href',
      'https://github.com/ada',
    );
  });

  it('без истории предлагает примеры', async () => {
    renderRuns();

    expect(
      await screen.findByRole('heading', {
        name: 'Разберём ваш первый репозиторий',
      }),
    ).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /vitejs\/vite/ }));

    expect(screen.getByTestId('path')).toHaveTextContent('/repo/vitejs/vite/graph');
  });

  it('открывает репозиторий по ссылке или owner/name', () => {
    renderRuns();

    fireEvent.change(screen.getByLabelText('Репозиторий GitHub'), {
      target: {
        value: 'https://github.com/facebook/react',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Разобрать' }));

    expect(screen.getByTestId('path')).toHaveTextContent('/repo/facebook/react/graph');
  });

  it('показывает ошибку для неверного ввода и сбрасывает её при правке', () => {
    renderRuns();

    const input = screen.getByLabelText('Репозиторий GitHub');

    fireEvent.change(input, {
      target: { value: 'не репозиторий' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Разобрать' }));

    expect(screen.getByRole('alert')).toHaveTextContent('owner/name');

    fireEvent.change(input, {
      target: { value: 'acme/app' },
    });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('открывает экран, который выбран первым в настройках', async () => {
    const store = renderRuns();
    act(() => store.dispatch(settingsPatched({ default_screen: 'lead' })));
    fireEvent.click(await screen.findByRole('button', { name: /vitejs\/vite/ }));
    expect(screen.getByTestId('path')).toHaveTextContent('/repo/vitejs/vite/lead');
  });

  it('показывает серверную историю и открывает выбранный репозиторий', async () => {
    renderRuns([
      { id: 1, owner_login: 'acme', name: 'app', created_at: '2026-11-01T10:00:00Z' },
      { id: 2, owner_login: 'vitejs', name: 'vite', created_at: '2026-11-02T10:00:00Z' },
    ]);

    expect(await screen.findByRole('heading', { name: /Недавно открытые/ })).toHaveTextContent('2');
    expect(screen.getByText('acme/app')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Открыть' })[0]);
    expect(screen.getByTestId('path')).toHaveTextContent('/repo/acme/app/graph');
  });

  it('удаляет разбор из серверной истории', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            runs: [{ id: 1, owner_login: 'acme', name: 'app', created_at: '2026-11-01T10:00:00Z' }],
          }),
      })
      .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({}) });
    vi.stubGlobal('fetch', fetchMock);
    renderWithStore(<Runs />, { path: '/runs', preloadedState: signedInState });
    fireEvent.click(await screen.findByRole('button', { name: 'Убрать acme/app из списка' }));
    await waitFor(() => expect(screen.queryByText('acme/app')).not.toBeInTheDocument());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/runs/1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('кнопка «Выйти» завершает сессию', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve(''),
    });

    vi.stubGlobal('fetch', fetchMock);

    const store = renderApp({
      url: '/runs',
      preloadedState: signedInState,
    });

    fireEvent.click(screen.getByRole('button', { name: /Выйти/ }));

    await waitFor(() => {
      expect(screen.getByTestId('path')).toHaveTextContent('/');
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/auth/logout',
        expect.objectContaining({ method: 'POST' }),
      );
      expect(store.getState().auth.isAuthenticated).toBe(false);
    });
  });
});
