// Основная ветка берёт цвет текста, чтобы её было видно и на тёмной, и на светлой теме.
export const MAIN_COLOR = 'var(--g-text)';

const PALETTE = [
  '#ff5f57',
  '#3f8fe8',
  '#e89a3c',
  '#a06af5',
  '#41c987',
  '#ef7db4',
  '#c9a227',
  '#2fb8c6',
];

const ORDER = ['main', 'develop', 'review', 'active', 'release', 'support', 'unknown', 'merged'];
const rank = (kind) => (ORDER.includes(kind) ? ORDER.indexOf(kind) : ORDER.length);

/** Сначала то, что требует внимания: ветки в работе ближе к main, слитые и заброшенные ниже. */
export function compareBranches(a, b) {
  return (
    rank(a.kind) - rank(b.kind) ||
    (b.lastCommitAt ?? '').localeCompare(a.lastCommitAt ?? '') ||
    a.name.localeCompare(b.name)
  );
}

/**
 * Раздаёт веткам цвета по порядку на экране: соседние дорожки всегда разные.
 * Состояние ветки показывает не цвет, а вид линии.
 */
export function withColors(branches) {
  let next = 0;
  return branches.map((branch) => ({
    ...branch,
    color: branch.kind === 'main' ? MAIN_COLOR : PALETTE[next++ % PALETTE.length],
  }));
}
