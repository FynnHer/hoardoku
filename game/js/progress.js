/**
 * How a player gets better over time. Maps are only ever compared with maps of the same kind (size and
 * difficulty), or moving on to bigger ones would look like getting slower. No interface code here.
 */
export const ENOUGH = 6; // maps of a kind before it says anything
const SMOOTH = 5; // the line is the average of this many maps

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
function median(list) {
  const sorted = [...list].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}
const halves = (list) => [list.slice(0, list.length >> 1), list.slice(Math.ceil(list.length / 2))];

function byKind(runs) {
  const kinds = {};
  for (const run of runs) (kinds[run.kind] ??= []).push(run);
  return kinds;
}
const won = (runs) => runs.filter((r) => r.ms > 0);

/** The kinds with enough wins to show, most played first. */
export const kindsToShow = (runs) =>
  Object.entries(byKind(won(runs))).filter(([, list]) => list.length >= ENOUGH).sort((a, b) => b[1].length - a[1].length).map(([kind]) => kind);

/** How many more wins the most played kind needs. */
export const stillMissing = (runs) => ENOUGH - Math.max(0, ...Object.values(byKind(won(runs))).map((list) => list.length));

/**
 * runs: [{ at, kind, ms, mistakes }], oldest first, ms 0 for a lost map. kind: one kind, or null for all together.
 * Returns
 *   points: won maps as { ...run, value }, where value is the time in ms, or for all kinds the share of the
 *     player's own average for that kind
 *   line: the average of the last few values at every point
 *   faster: by which share later times are shorter than earlier ones, negative when they are longer
 *   digs: wrong digs per map, [earlier, later]
 * Earlier and later are the two halves of the maps of each kind.
 */
export function progressOf(runs, kind = null) {
  const shown = kind ? [kind] : kindsToShow(runs);
  const groups = byKind(runs);
  let logs = 0;
  let maps = 0;
  const digs = [0, 0];
  const average = {};
  for (const name of shown) {
    const wins = won(groups[name]);
    average[name] = mean(wins.map((r) => r.ms));
    const [early, late] = halves(wins).map((half) => median(half.map((r) => r.ms)));
    logs += Math.log(late / early) * wins.length;
    maps += wins.length;
    halves(groups[name]).forEach((half, i) => (digs[i] += mean(half.map((r) => r.mistakes)) * wins.length));
  }
  const points = won(runs).filter((r) => shown.includes(r.kind)).map((r) => ({ ...r, value: kind ? r.ms : r.ms / average[r.kind] }));
  const line = points.map((_, i) => mean(points.slice(Math.max(0, i - SMOOTH + 1), i + 1).map((p) => p.value)));
  return { points, line, faster: 1 - Math.exp(logs / maps), digs: digs.map((d) => d / maps) };
}
