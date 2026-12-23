import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Lead from './Lead.jsx';
import { getCommitFiles, getSnapshot } from '../../api/snapshot.js';
import { periodOf } from '../../lib/sprintDates.js';
import { resetLoadedSnapshots } from '../../store/analysisSlice.js';
import { renderWithStore, signedInState, signedOutState } from '../../test/renderWithStore.jsx';
import {
  branch,
  commit,
  issue,
  merged,
  onBoard,
  pull,
  review,
  snapshot,
} from '../../test/snapshotFactory.js';

vi.mock('../../api/snapshot.js', async (original) => ({
  ...(await original()),
  getSnapshot: vi.fn(),
  getCommitFiles: vi.fn(),
}));

const CURRENT = { id: 2, name: 'Спринт 24', ...periodOf('2026-06-15', '2026-06-28'), branch: null };
const PREVIOUS = {
  id: 1,
  name: 'Спринт 23',
  ...periodOf('2026-06-01', '2026-06-14'),
  branch: null,
};
const iteration = { title: 'Спринт 24', startDate: '2026-06-15', durationDays: 14 };

const data = (parts = {}) =>
  snapshot({
    main: ['m1'],
    commits: [
      commit('m1', '2026-06-18', { login: 'ada' }),
      commit('w1', '2026-06-19', { login: 'eve' }),
      commit('old', '2026-06-05', { login: 'bob' }),
    ],
    branches: [
      branch('feature/work', '2026-06-19', ['w1']),
      branch('feature/lost', '2026-06-05', ['old']),
    ],
    pullRequests: [
      pull(7, 'feature/work', { createdAt: '2026-06-19T10:00:00Z', baseRef: 'main' }),
      merged(6, 'feature/done', '2026-06-18', {
        title: 'Готовый экран',
        createdAt: '2026-06-16T10:00:00Z',
        reviews: [review('eve', 'approved', '2026-06-17')],
      }),
    ],
    issues: [
      issue(1, { title: 'Лимиты', project: onBoard('In progress', '2026-06-16', iteration) }),
      issue(2, { title: 'Экспорт', project: onBoard('Todo', '2026-06-16', iteration) }),
    ],
    ...parts,
  });

function open(preloadedState = signedInState) {
  return renderWithStore(<Lead />, {
    path: '/repo/:owner/:name/lead',
    url: '/repo/acme/app/lead',
    preloadedState,
  });
}

const region = (name) => screen.findByRole('region', { name });

describe('экран «Тимлиду»', () => {
  let sprints;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ now: Date.parse('2026-06-24T12:00:00Z'), toFake: ['Date'] });
    resetLoadedSnapshots();
    sprints = [PREVIOUS, CURRENT];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ sprints })),
    );
    vi.mocked(getSnapshot).mockReset().mockResolvedValue(data());
    vi.mocked(getCommitFiles).mockReset().mockResolvedValue({});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('открывает текущий спринт и показывает, где нужна помощь', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Спринт 24' })).toBeInTheDocument();
    expect(screen.getByText(/15\.06–28\.06 · идёт, осталось \d дн\./)).toBeInTheDocument();

    const problems = within(await region('Проблемные ветки и PR'));
    const rows = problems.getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('feature/work');
    expect(rows[0]).toHaveTextContent('PR #7 ждёт ревью 5 дн.');
    expect(rows[1]).toHaveTextContent('feature/lost');
    expect(problems.getByRole('link', { name: 'feature/lost' })).toHaveAttribute(
      'href',
      'https://github.com/acme/app/tree/feature/lost',
    );

    const cards = within(await region('Сводка'));
    expect(cards.getByText('ждут ревью от 3 дней: 1')).toBeInTheDocument();
    expect(cards.getByText('заброшено 1')).toBeInTheDocument();

    const tasks = within(await region('Задачи спринта и код'));
    expect(tasks.getByText('нет кода')).toBeInTheDocument();
    expect(tasks.getByText('не начата')).toBeInTheDocument();

    const people = within(await region('Участие в спринте'));
    expect(people.getByLabelText('ada: коммиты 1, PR 2, ревью 0')).toBeInTheDocument();
    expect(people.getByLabelText('eve: коммиты 1, PR 0, ревью 1')).toBeInTheDocument();

    const retro = within(await region('К ретроспективе'));
    expect(retro.getByRole('link', { name: '#6 Готовый экран' })).toBeInTheDocument();
    expect(retro.getByText('2 дн.')).toBeInTheDocument();
  });

  it('переключает спринт и не выдаёт старые числа за новые', async () => {
    const store = open();
    await region('Сводка');
    fireEvent.change(screen.getByRole('combobox', { name: 'Спринт' }), { target: { value: '1' } });
    expect(screen.queryByRole('region', { name: 'Сводка' })).not.toBeInTheDocument();
    expect(await screen.findByText(/Спринт прошёл/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Спринт 23' })).toBeInTheDocument();
    // Репозиторий попал в «Мои разборы», хотя граф не открывали.
    expect(fetch).toHaveBeenCalledWith('/api/runs', expect.objectContaining({ method: 'POST' }));
    // Граф откроется с тем же спринтом.
    expect(store.getState().sprints.selectedId).toBe(1);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
  });

  it('гостю показывает последние две недели и говорит, чего не хватает', async () => {
    vi.mocked(getSnapshot).mockResolvedValue({ ...data(), source: 'public' });
    open(signedOutState);
    expect(await screen.findByText('Последние две недели')).toBeInTheDocument();
    const notes = await screen.findByRole('list', { name: 'Полнота данных' });
    expect(notes).toHaveTextContent('Без входа GitHub отдаёт меньше');
    expect(notes).toHaveTextContent('Спринтов пока нет');
    expect(within(notes).getByRole('link')).toHaveAttribute('href', '/login');
    expect(screen.getByText('ревью видны после входа')).toBeInTheDocument();
    expect(screen.getByText('PR #7 открыт 5 дн.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Создать спринт' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('option', { name: 'feature/work' })).toBeInTheDocument();
  });

  it('предупреждает о неполных данных', async () => {
    sprints = [{ ...CURRENT, branch: 'develop' }];
    vi.mocked(getCommitFiles).mockRejectedValue(new Error('Сбой'));
    vi.mocked(getSnapshot).mockResolvedValue(
      data({
        projectAccess: 'missing_scope',
        truncated: { commits: true, pullRequests: false, issues: false },
        since: '2026-06-01T00:00:00Z',
      }),
    );
    open();
    const notes = await screen.findByRole('list', { name: 'Полнота данных' });
    await waitFor(() => expect(notes).toHaveTextContent('Не удалось узнать, кто менял файлы'));
    expect(notes).toHaveTextContent('Нет доступа к доскам');
    expect(notes).toHaveTextContent('Репозиторий большой');
    expect(notes).toHaveTextContent('Ветки develop больше нет, сравниваем с main');
  });

  it('пустой спринт не выглядит как ошибка', async () => {
    vi.mocked(getSnapshot).mockResolvedValue(snapshot({ main: [], branches: [] }));
    open();
    expect(await screen.findByText(/Всё в порядке/)).toBeInTheDocument();
    expect(screen.getByText(/Задач не нашли/)).toBeInTheDocument();
    expect(screen.getByText(/нет ни коммитов, ни PR/)).toBeInTheDocument();
  });

  it('сворачивает длинный список задач', async () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      issue(i + 1, { project: onBoard('Todo', '2026-06-16', iteration) }),
    );
    vi.mocked(getSnapshot).mockResolvedValue(data({ issues: many }));
    open();
    const button = await screen.findByRole('button', { name: 'Показать все: 10' });
    const last = screen.getByRole('link', { name: '#10 Задача 10' }).closest('li');
    expect(last).toHaveClass('report-extra');
    fireEvent.click(button);
    expect(last).not.toHaveClass('report-extra');
  });

  it('экспортирует в PDF с понятным именем файла', async () => {
    let title;
    const print = vi.fn(() => (title = document.title));
    vi.stubGlobal('print', print);
    document.title = 'Git Зрение';
    open();
    const button = screen.getByRole('button', { name: 'Экспорт в PDF' });
    expect(button).toBeDisabled();
    await region('Сводка');
    fireEvent.click(button);
    expect(title).toBe('acme-app Спринт 24');
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('Git Зрение');
  });

  it('при ошибке предлагает повторить', async () => {
    vi.mocked(getSnapshot).mockRejectedValueOnce(
      Object.assign(new Error('x'), { code: 'not_found' }),
    );
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Репозиторий не найден');
    fireEvent.click(screen.getByRole('button', { name: 'Попробовать снова' }));
    expect(await region('Сводка')).toBeInTheDocument();
  });
});
