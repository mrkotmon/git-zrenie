import { createEngine } from './engine.js';

const run = createEngine();

self.onmessage = ({ data: { id, command, payload } }) => {
  try {
    self.postMessage({ id, result: run(command, payload) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
