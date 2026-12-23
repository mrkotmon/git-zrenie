import { classifyBranches } from './branches.js';
import { describeCommit } from './commit.js';
import { buildGraph, historyStart, NO_LIMITS } from './graph.js';
import { analyzeSprint } from './lead.js';
import { analyzeModules } from './modules.js';
import { analyzeOnboarding } from './onboarding.js';
import { suggestSprints } from './sprint.js';

/**
 * Хранит снимки репозиториев и отвечает на запросы экранов. Работает внутри Web Worker:
 * снимок передаётся один раз, при смене спринта уходят только его даты.
 */
export function createEngine() {
  const repositories = new Map();

  function repository(key) {
    const entry = repositories.get(key);
    if (!entry) throw new Error(`Данные ${key} не загружены`);
    return entry;
  }

  function modulesOf(entry, now) {
    entry.modules ??= analyzeModules(entry.snapshot, entry.files, { now });
    return entry.modules;
  }

  const commands = {
    load({ key, snapshot }) {
      const files = repositories.get(key)?.files ?? {};
      repositories.delete(key);
      repositories.set(key, { snapshot, files, modules: null });
      // Держим два последних репозитория: больше одновременно не открывают.
      while (repositories.size > 2) repositories.delete(repositories.keys().next().value);
      return { sprints: suggestSprints(snapshot) };
    },
    addFiles({ key, files }) {
      const entry = repository(key);
      Object.assign(entry.files, files);
      entry.modules = null;
      return Object.keys(entry.files).length;
    },
    graph({ key, now }) {
      const { snapshot } = repository(key);
      const branches = classifyBranches(snapshot, { now });
      return {
        branches,
        commits: buildGraph(snapshot, branches),
        history: buildGraph(snapshot, branches, NO_LIMITS),
        historyFrom: historyStart(snapshot),
        sprints: suggestSprints(snapshot),
      };
    },
    commit({ key, now, ...options }) {
      const entry = repository(key);
      const modules = modulesOf(entry, now);
      return describeCommit(entry.snapshot, entry.files, modules, { ...options, now });
    },
    onboarding({ key, now }) {
      const entry = repository(key);
      return analyzeOnboarding(entry.snapshot, entry.files, modulesOf(entry, now), { now });
    },
    sprint({ key, sprint, now }) {
      const entry = repository(key);
      return {
        ...analyzeSprint(entry.snapshot, modulesOf(entry, now), sprint, { now }),
        // Для выбора ветки в настройках спринта.
        branchNames: entry.snapshot.branches.map((branch) => branch.name),
      };
    },
  };

  return function run(command, payload) {
    if (!Object.hasOwn(commands, command)) throw new Error(`Неизвестная команда ${command}`);
    return commands[command](payload);
  };
}
