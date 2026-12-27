/** Gets levels from a background worker, one of them ahead of time. */
import { formatLevelCode, generateLevel, randomSeed } from './generator.js';

let worker = null;
let job = null; // { code, promise } being generated right now
let ready = null; // finished level waiting to be played

function stop() {
  worker?.terminate();
  worker = null;
  job = null;
}

function run(options) {
  const code = formatLevelCode(options);
  if (job?.code === code) return job.promise;
  stop();
  const promise = new Promise((resolve) => {
    const onThisThread = () => {
      stop();
      setTimeout(() => resolve(generateLevel(options)), 50);
    };
    try {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    } catch {
      onThisThread();
      return;
    }
    worker.onerror = onThisThread;
    worker.onmessage = ({ data }) => {
      stop();
      resolve(data);
    };
    worker.postMessage(options);
  });
  job = { code, promise };
  return promise;
}

export async function getLevel(options) {
  if (ready?.code === formatLevelCode(options)) return ready;
  return run(options);
}

let planned = null;

/** Starts making the next random level of this kind, so it opens at once. */
export function prepareNext(size, difficulty) {
  if (planned?.size === size && planned.difficulty === difficulty) return;
  const plan = { size, difficulty, seed: randomSeed() };
  planned = plan;
  run(plan).then((level) => {
    if (planned === plan) ready = level;
  });
}

/** Options for a random level: the prepared one if it fits. */
export function takeNext(size, difficulty) {
  const plan =
    planned?.size === size && planned.difficulty === difficulty
      ? planned
      : { size, difficulty, seed: randomSeed() };
  planned = null;
  return plan;
}
