/** Gets levels from a background worker, one of them ahead of time. */
import { chooseLevel } from './choose.js';
import { generateLevel } from './generator.js';

let worker = null;
let planned = null; // { size, difficulty, promise, done }: the next random level

/** Options with a seed give that exact level, without one a good random level. */
function run(options) {
  worker?.terminate(); // only one at a time, phones are slow enough
  if (planned && !planned.done) planned = null;
  return new Promise((resolve) => {
    const finish = (level) => {
      worker?.terminate();
      worker = null;
      resolve(level);
    };
    const onThisThread = () => setTimeout(() => finish(options.seed ? generateLevel(options) : chooseLevel(options)), 50);
    try {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    } catch {
      onThisThread();
      return;
    }
    worker.onerror = onThisThread;
    worker.onmessage = ({ data }) => finish(data);
    worker.postMessage(options);
  });
}

export const getLevel = ({ size, difficulty, seed }) => run({ size, difficulty, seed });

const fits = (size, difficulty) => planned?.size === size && planned.difficulty === difficulty;

/** Starts making the next random level of this kind, so it opens at once. */
export function prepareNext(size, difficulty) {
  if (fits(size, difficulty)) return;
  const promise = run({ size, difficulty });
  const plan = { size, difficulty, promise, done: false };
  planned = plan;
  promise.then(() => { plan.done = true; });
}

/** A random level: the prepared one if it fits. */
export function takeNext(size, difficulty) {
  prepareNext(size, difficulty);
  const { promise } = planned;
  // Still being made: keep the plan until it is finished, so that nothing stops it.
  promise.then(() => { if (planned?.promise === promise) planned = null; });
  return promise;
}
