import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Onboarding from './Onboarding.jsx';
import { getCommitFiles, getSnapshot } from '../../api/snapshot.js';
import { resetLoadedSnapshots } from '../../store/analysisSlice.js';
import { sprintSelected } from '../../store/sprintsSlice.js';
import { renderWithStore, signedInState, signedOutState } from '../../test/renderWithStore.jsx';
import { branch, commit, merged, snapshot } from '../../test/snapshotFactory.js';

vi.mock('../../api/snapshot.js', async (original) => ({
  ...(await original()),
  getSnapshot: vi.fn(),
  getCommitFiles: vi.fn(),
}));

const today = new Date().toISOString().slice(0, 10);
const data = (parts = {}) =>
  snapshot({
    repository: {
      owner: 'acme',
      name: 'app',
      defaultBranch: 'main',
      createdAt: '2026-01-05T00:00:00Z',
    },
    main: ['c1', 'c2', 'c3'],
    commits: [
      commit('c1', today, { login: 'ada', message: 'fix: вход' }),
      commit('c2', today, { login: 'ada' }),
      commit('c3', today, { login: 'ada' }),
    ],
    branches: [
      branch('develop', today, ['c3']),
      branch('release/1.x', '2020-01-01', ['r1']),
      branch('feature/old', '2020-01-01', ['o1']),
    ],
    pullRequests: [merged(4, 'hotfix/pay', '2026-03-01', { title: 'двойное списание' })],
    releases: [
      { tag: 'v1', name: '1.0', url: 'https://github.com/r', publishedAt: '2026-02-01T00:00:00Z' },
    ],
    tree: ['README.md', 'src/index.js', 'src/pay.js', 'db/migrations/001.sql'].map((path) => ({
      path,
      size: 1,
    })),
    ...parts,
  });
const files = Object.fromEntries(
  ['c1', 'c2', 'c3'].map((sha) => [sha, [{ path: 'src/pay.js', additions: 5, deletions: 1 }]]),
);

function open(preloadedState = signedInState) {
  return renderWithStore(<Onboarding />, {
    path: '/repo/:owner/:name/onboarding',
    url: '/repo/acme/app/onboarding',
    preloadedState,
  });
}
const region = async (name) => within(await screen.findByRole('region', { name }));

describe('экран «Новичку»', () => {
  beforeEach(() => {
    resetLoadedSnapshots();
    vi.mocked(getSnapshot).mockReset().mockResolvedValue(data());
    vi.mocked(getCommitFiles).mockReset().mockResolvedValue(files);
  });

  it('показывает маршрут, живые ветки, владельцев и историю', async () => {
    open();
    const route = await region('Маршрут чтения');
    expect(route.getByRole('link', { name: 'README.md' })).toHaveAttribute(
      'href',
      'https://github.com/acme/app/blob/HEAD/README.md',
    );
    expect(route.getByRole('link', { name: 'db/migrations/' })).toHaveAttribute(
      'href',
      'https://github.com/acme/app/tree/HEAD/db/migrations',
    );
    expect(await route.findByText(/Горячая точка: 3 правки/)).toBeInTheDocument();

    const branches = await region('Какие ветки живые');
    expect(branches.getByRole('list', { name: 'Путь изменений' })).toHaveTextContent(
      'feature/*developrelease/*main',
    );
    expect(branches.getByText('Сюда пойдёт ваш первый PR.')).toBeInTheDocument();
    expect(branches.getByText(/^Заброшена · \d+ дн\.$/)).toBeInTheDocument();

    const owners = await region('Кого спросить');
    expect(owners.getByText('ada · 100%')).toBeInTheDocument();
    expect(owners.getByText(/Единственный владелец/)).toBeInTheDocument();

    const timeline = await region('Как проект рос');
    expect(timeline.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '05.01.2026Создан репозиторий',
      '01.02.2026Релиз 1.0',
      '01.03.2026Hotfix: двойное списание',
    ]);

    const cards = await region('Проект в цифрах');
    expect(cards.getByText('4 ветки')).toBeInTheDocument();
    expect(cards.getByText('1 версия')).toBeInTheDocument();
    expect(cards.getByText('release/1.x: стабилизация')).toBeInTheDocument();
  });

  it('ведёт на граф с маршрутом и снимает фильтр по спринту', async () => {
    const store = open();
    store.dispatch(sprintSelected(3));
    fireEvent.click(await screen.findByRole('link', { name: 'Показать маршрут на графе' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/repo/acme/app/graph');
    expect(store.getState().sprints.selectedId).toBeNull();
  });

  it('пустой репозиторий и неполные данные гостя не ломают экран', async () => {
    vi.mocked(getSnapshot).mockResolvedValue({
      ...snapshot({ branches: [branch('fresh', null, [], { aheadBy: null })] }),
      source: 'public',
    });
    open(signedOutState);
    expect(await screen.findByText('Подходящих файлов не нашли.')).toBeInTheDocument();
    expect(screen.getByText(/Без входа GitHub отдаёт меньше/)).toBeInTheDocument();
    expect(screen.getByText(/статус неизвестен 1/)).toBeInTheDocument();
    expect(screen.getByText('релизных веток нет')).toBeInTheDocument();
    expect(screen.queryByText('Показать маршрут на графе')).not.toBeInTheDocument();
  });

  it('показывает ошибку и повторяет загрузку', async () => {
    vi.mocked(getSnapshot).mockRejectedValueOnce(new Error('GitHub не ответил'));
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('GitHub не ответил');
    fireEvent.click(screen.getByRole('button', { name: 'Попробовать снова' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    await region('Маршрут чтения');
  });
});
