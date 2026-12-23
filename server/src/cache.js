/** Небольшой кэш в памяти: записи живут ttlMs, при переполнении уходит самая старая. */
export function createCache({ max, ttlMs, now = Date.now }) {
  const entries = new Map();
  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (now() - entry.savedAt > ttlMs) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key, value) {
      entries.delete(key);
      if (entries.size >= max) entries.delete(entries.keys().next().value);
      entries.set(key, { value, savedAt: now() });
    },
    delete(key) {
      entries.delete(key);
    },
  };
}
