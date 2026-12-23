const MIN_LENGTH = 2;
const normalize = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replaceAll('ё', 'е');

/**
 * Ищет коммиты по автору, хешу или словам в сообщении. Все слова запроса должны найтись.
 * Возвращает коммиты от новых к старым или null, если запрос слишком короткий.
 */
export function searchCommits(commits, query) {
  const text = normalize(query).trim();
  if (text.length < MIN_LENGTH) return null;
  const words = text.split(/\s+/);
  return commits
    .filter((commit) => {
      const haystack = normalize(`${commit.message ?? ''} ${commit.author ?? ''}`);
      return words.every((word) => haystack.includes(word) || commit.sha.startsWith(word));
    })
    .toSorted((a, b) => Date.parse(b.date) - Date.parse(a.date));
}
