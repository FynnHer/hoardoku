/** The voyage: eight islands with five maps each. Every map is drawn anew, only its kind is set here. */

const M = (size, difficulty, special = null) => ({ size, difficulty, special });

/* x and y place an island on the sea chart, from 0 to 1. look: what its last map unlocks. */
export const ISLANDS = [
  { id: 'gull', name: 'Gull Rock', x: 0.17, y: 0.83, r: 0.8, sign: 'palm', look: 'sand',
    text: 'The Gannet broke up here. Its captain’s chart washed ashore, and now it is yours.',
    maps: [M(6, 'easy'), M(6, 'easy'), M(7, 'easy'), M(6, 'medium'), M(7, 'medium', 'golden')] },
  { id: 'palm', name: 'Palm Haven', x: 0.52, y: 0.86, r: 1, sign: 'palms', look: 'dawn',
    text: 'Fresh water, shade, and an old man who sells spades and says nothing about the holes.',
    maps: [M(7, 'easy'), M(8, 'easy'), M(7, 'medium'), M(8, 'easy'), M(10, 'easy', 'giant')] },
  { id: 'cove', name: 'Smugglers’ Cove', x: 0.84, y: 0.74, r: 0.95, sign: 'cave', look: 'moss',
    text: 'Someone has been digging before you. They left in a hurry, and left their boots.',
    maps: [M(8, 'easy'), M(8, 'medium'), M(7, 'hard'), M(8, 'medium'), M(8, 'easy', 'cursed')] },
  { id: 'skull', name: 'Skull Reef', x: 0.53, y: 0.6, r: 0.85, sign: 'skull', look: 'bone',
    text: 'At low tide the rock grins. Isa Vane buried only the good pieces here.',
    maps: [M(8, 'medium'), M(9, 'easy'), M(8, 'hard'), M(9, 'medium'), M(8, 'medium', 'golden')] },
  { id: 'fort', name: 'Fort Mercy', x: 0.16, y: 0.53, r: 1, sign: 'fort', look: 'velvet',
    text: 'The guns still point out to sea. The crew’s favourite tavern was right behind them.',
    maps: [M(9, 'medium'), M(8, 'hard'), M(10, 'easy'), M(9, 'hard'), M(12, 'easy', 'giant')] },
  { id: 'cinder', name: 'Mount Cinder', x: 0.2, y: 0.22, r: 1.05, sign: 'volcano', look: 'ember',
    text: 'The ground is warm. Dig quickly, and do not lean on the spade.',
    maps: [M(9, 'hard'), M(10, 'medium'), M(8, 'expert'), M(10, 'medium'), M(8, 'medium', 'cursed')] },
  { id: 'lagoon', name: 'Lost Lagoon', x: 0.54, y: 0.2, r: 0.95, sign: 'lagoon', look: 'lagoon',
    text: 'On no other chart. The seventh cross, and the last one in a steady hand.',
    maps: [M(10, 'hard'), M(9, 'expert'), M(12, 'medium'), M(10, 'hard'), M(9, 'hard', 'golden')] },
  { id: 'deep', name: 'Kraken’s Deep', x: 0.85, y: 0.17, r: 0.8, sign: 'deep', look: 'deep',
    text: 'The eighth cross. No sand, no palms. Only something very old, holding very still.',
    maps: [M(10, 'expert'), M(12, 'hard'), M(9, 'expert'), M(12, 'hard'), M(14, 'medium', 'giant')] },
];

export const PER_ISLAND = 5;
export const TOTAL_MAPS = ISLANDS.length * PER_ISLAND;

/** The island and the place on it of voyage map number n. */
export const placeOf = (n) => ({ island: Math.floor(n / PER_ISLAND), stop: n % PER_ISLAND });
export function mapOf(n) {
  const map = ISLANDS[placeOf(n).island].maps[placeOf(n).stop];
  // 14 fields in a row are too small to hit on a narrow phone.
  return map.size > 12 && globalThis.innerWidth < 400 ? { ...map, size: 12 } : map;
}

/* After the last island: routes of ten maps each on the open sea. */
export const MAPS_PER_ROUTE = 10;
const E = 'easy';
const D = 'medium';
const HARD = 'hard';
const X = 'expert';
/* mix: the kinds of map on it. special: one that turns up more often than others. */
export const ROUTES = [
  { name: 'The Amber Passage', text: 'Calm water, low sun, and gold on every other sandbank.', mix: [[7, D], [8, E], [8, D], [9, E]], special: 'golden' },
  { name: 'The Widow’s Current', text: 'It pulls to the left. So did he, she says.', mix: [[7, HARD], [8, HARD], [8, D], [9, D]], special: 'cursed' },
  { name: 'The Long Quiet', text: 'Nothing for days. Then one very large island.', mix: [[10, E], [10, D], [12, E], [9, D]], special: 'giant' },
  { name: 'The Lemon Run', text: 'Somebody asked for lemons. Small harbours, quick stops.', mix: [[6, HARD], [6, X], [7, HARD], [7, X]], special: 'golden' },
  { name: 'The Gannet’s Way', text: 'Her old route, port for port. She did not take the easy one.', mix: [[8, X], [9, HARD], [9, X], [10, HARD]], special: 'giant' },
  { name: 'The Lantern Line', text: 'Swing it twice for friend. Nobody swings back tonight.', mix: [[8, HARD], [9, HARD], [8, X], [7, X]], special: 'cursed' },
  { name: 'The Queen’s Detour', text: 'Three weeks longer, and every bay worth it.', mix: [[9, D], [10, D], [10, HARD], [12, D]], special: 'golden' },
  { name: 'The Way Home', text: 'You could sail it with your eyes shut. Please do not.', mix: [[10, HARD], [10, X], [12, D], [9, X]], special: 'giant' },
];
export const routeOf = (i) => ROUTES[i % ROUTES.length];
export const routeName = (i) => routeOf(i).name + (i < ROUTES.length ? '' : ` ${Math.floor(i / ROUTES.length) + 1}`);
export const starsOn = (voyage, island) =>
  Array.from({ length: PER_ISLAND }, (_, i) => voyage.stars[island * PER_ISLAND + i] ?? 0);
export const allStars = (voyage) => Object.values(voyage.stars).reduce((sum, n) => sum + n, 0);

/* Time for the third star: a calm but steady pace. */
const PACE = { easy: 2.2, medium: 3, hard: 4.2, expert: 5.5 }; // seconds per field
export const parMs = ({ size, difficulty }) => Math.round((size * size * PACE[difficulty]) / 10) * 10_000;

/** [solved, no wrong dig, in time]. Hints cost time, so they count against the third. */
export const starsFor = ({ mistakes, timeMs, size, difficulty }) => [true, mistakes === 0, timeMs <= parMs({ size, difficulty })];

export const LOOKS = [
  { id: 'cabin', name: 'Captain’s cabin' },
  ...ISLANDS.filter((i) => i.look).map((i) => ({
    id: i.look,
    island: ISLANDS.indexOf(i),
    name: { sand: 'Warm sand', dawn: 'Pale dawn', moss: 'Smugglers’ green', bone: 'Driftwood', velvet: 'Tavern red', ember: 'Embers', lagoon: 'Lagoon blue', deep: 'The deep' }[i.look],
  })),
];
export const isUnlocked = (look, voyage) => look.island === undefined || voyage.done >= (look.island + 1) * PER_ISLAND;
