import { createEngine } from './engine.js';

let ask = null;

function startWorker() {
  const worker = new Worker(new URL('./analysis.worker.js', import.meta.url), { type: 'module' });
  const pending = new Map();
  let nextId = 0;

  worker.onmessage = ({ data: { id, result, error } }) => {
    const request = pending.get(id);
    pending.delete(id);
    if (error === undefined) request?.resolve(result);
    else request?.reject(new Error(error));
  };
  worker.onerror = () => {
    for (const request of pending.values()) request.reject(new Error('Расчёт прервался'));
    pending.clear();
    worker.terminate();
    ask = null;
  };

  return (command, payload) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      worker.postMessage({ id, command, payload });
    });
}

/** Выполняет команду engine.js в Web Worker; где его нет (тесты) — в этом же потоке. */
export function runAnalysis(command, payload) {
  if (!ask) {
    if (typeof Worker === 'undefined') {
      const run = createEngine();
      ask = async (...args) => run(...args);
    } else {
      ask = startWorker();
    }
  }
  return ask(command, payload);
}

/** Только для тестов. */
export function resetAnalysis() {
  ask = null;
}
