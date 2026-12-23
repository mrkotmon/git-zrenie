/** Поиск по коммитам графа: Enter — следующий, Shift+Enter — предыдущий, Esc — очистить. */
export default function CommitSearch({ query, onQueryChange, matches, selectedSha, onSelect }) {
  const total = matches?.length ?? 0;
  const current = selectedSha
    ? (matches ?? []).findIndex(({ sha }) => sha.startsWith(selectedSha))
    : -1;

  const go = (step) => {
    if (total === 0) return;
    // Пока выбран посторонний коммит, начинаем с самого нового из найденных.
    const next = current === -1 ? 0 : (current + step + total) % total;
    onSelect(matches[next].sha);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      go(event.shiftKey ? -1 : 1);
    }
    if (event.key === 'Escape' && query) {
      // Иначе Esc заодно снял бы выбор коммита.
      event.stopPropagation();
      onQueryChange('');
    }
  };

  return (
    <div className="commit-search" role="search">
      <input
        type="search"
        aria-label="Поиск по коммитам"
        placeholder="Автор, хеш или слова"
        autoComplete="off"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={handleKeyDown}
      />
      {matches && (
        <>
          <span role="status">
            {total === 0
              ? 'не найдено'
              : current === -1
                ? `найдено ${total}`
                : `${current + 1} из ${total}`}
          </span>
          <button
            type="button"
            aria-label="Предыдущий найденный коммит"
            disabled={total === 0}
            onClick={() => go(-1)}
          >
            ↑
          </button>
          <button
            type="button"
            aria-label="Следующий найденный коммит"
            disabled={total === 0}
            onClick={() => go(1)}
          >
            ↓
          </button>
        </>
      )}
    </div>
  );
}
