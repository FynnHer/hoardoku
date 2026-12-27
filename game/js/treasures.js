/**
 * Everything that can be dug up. Each drawing uses CSS colours that change per
 * find: --m, --ml, --md metal (plain, light, dark) and --g, --gl, --gd gem.
 */

const METALS = [
  { name: 'golden', m: '#f0b23a', ml: '#ffe08a', md: '#a8670c' },
  { name: 'silver', m: '#c3ccd1', ml: '#f6fafb', md: '#6f7f88' },
  { name: 'copper', m: '#d5814f', ml: '#f7bf92', md: '#8a4420' },
];
const GEMS = [
  { name: 'ruby', g: '#d5283f', gl: '#ff8d8d', gd: '#84102a' },
  { name: 'emerald', g: '#1f9d63', gl: '#8ceab4', gd: '#0c5b3c' },
  { name: 'sapphire', g: '#2c6fd1', gl: '#9ccbff', gd: '#173c86' },
  { name: 'amethyst', g: '#8f4cc4', gl: '#d9b0ff', gd: '#4f2280' },
];

/* sound: coins, gem, goblet, pearl, relic or bell. rarity: 1 common, 2 rare, 3 legendary */
const K = (id, name, sound, rarity, art) => ({ id, name, sound, rarity, art });

export const KINDS = [
  K('coins', 'coin stack', 'coins', 1, '<path d="M8 31v7c0 3 6 5 12 5s12-2 12-5v-7z" fill="var(--md)"/><path d="M8 35c2 3 6 4 12 4s10-1 12-4" fill="none"/><ellipse cx="20" cy="30" rx="12" ry="5" fill="var(--ml)"/><path d="M19 19v8c0 3 5 5 11 5s11-2 11-5v-8z" fill="var(--md)"/><path d="M19 23c2 3 6 4 11 4s9-1 11-4" fill="none"/><ellipse cx="30" cy="18" rx="11" ry="5" fill="var(--ml)"/><ellipse cx="30" cy="18" rx="6" ry="2.300" fill="var(--m)" stroke-width="1"/>'),
  K('stone', 'cut {gem}', 'gem', 1, '<path d="M14 11h20l8 10-18 21L6 21z" fill="var(--g)"/><path d="M14 11l4 10h12l4-10z" fill="var(--gl)"/><path d="M18 21l6 21 6-21z" fill="var(--gl)" opacity=".55"/><path d="M6 21l12 0 6 21z" fill="var(--gd)" opacity=".5"/><path d="M6 21h36M14 11l4 10 6 21 6-21 4-10" fill="none" stroke-width="1.300"/>'),
  K('goblet', '{metal} goblet', 'goblet', 1, '<path d="M12 7h24c1 13-3 20-12 21C15 27 11 20 12 7z" fill="var(--m)"/><path d="M16 9c0 8 1 12 5 15" fill="none" stroke="var(--ml)" stroke-width="3"/><path d="M22 28h4v8h-4z" fill="var(--md)"/><path d="M14 42c0-4 4-6 10-6s10 2 10 6z" fill="var(--m)"/><ellipse cx="24" cy="7" rx="12" ry="2.500" fill="var(--md)"/><circle cx="25" cy="17" r="3.500" fill="var(--g)"/>'),
  K('shell', 'pearl oyster', 'pearl', 1, '<path d="M6 25C6 11 15 5 24 5s18 6 18 20z" fill="#d9a4b4"/><path d="M24 6v18M15 8l5 16M33 8l-5 16M9 14l8 10M39 14l-8 10" fill="none" stroke-width="1.200"/><path d="M5 27h38c0 10-9 15-19 15S5 37 5 27z" fill="#a86d84"/><ellipse cx="24" cy="27" rx="17" ry="4.500" fill="#f8dfe2"/><circle cx="24" cy="24" r="6" fill="#fff"/><circle cx="22" cy="22" r="1.700" fill="#fff" stroke="#c9b9d6" stroke-width="1"/>'),
  K('key', '{metal} key', 'relic', 1, '<path d="M21 21L39 39l-4 4-3-3-2.500 2.500-4-4L28 36 17 25z" fill="var(--m)"/><circle cx="16" cy="16" r="10.500" fill="var(--m)"/><circle cx="16" cy="16" r="4.500" fill="var(--g)"/><path d="M9 14c1-3 3-5 6-5" fill="none" stroke="var(--ml)" stroke-width="2.500"/>'),
  K('bottle', 'message in a bottle', 'goblet', 1, '<path d="M20 5h8v11c7 3 9 8 9 14v8c0 3-2 5-5 5H16c-3 0-5-2-5-5v-8c0-6 2-11 9-14z" fill="#8fc7a5"/><path d="M19 4h10v5H19z" fill="#a56a3c"/><path d="M17 24l12-2 3 15-12 2z" fill="#f5e3b5"/><path d="M20 28l7-1M21 32l7-1" fill="none" stroke-width="1.400"/><path d="M15 26c-1 4-1 7 0 11" fill="none" stroke="#dff5e6" stroke-width="2.500"/>'),
  K('ring', '{gem} ring', 'gem', 1, '<path fill-rule="evenodd" d="M24 17a13 13 0 1 0 .01 0zM24 22a8.500 8.500 0 1 1-.01 0z" fill="var(--m)"/><path d="M14 27c1-4 4-6 7-7" fill="none" stroke="var(--ml)" stroke-width="2"/><path d="M17 4h14l5 6-12 11L12 10z" fill="var(--g)"/><path d="M17 4l3 6h8l3-6z" fill="var(--gl)"/>'),
  K('hourglass', '{metal} hourglass', 'relic', 1, '<path d="M13 9h22c0 9-5 11-8 15 3 4 8 6 8 15H13c0-9 5-11 8-15-3-4-8-6-8-15z" fill="#d6eef0"/><path d="M16 15h16c-1 4-5 6-8 9-3-3-7-5-8-9zM16 38c1-5 5-6 8-8 3 2 7 3 8 8z" fill="#eebf62" stroke="none"/><path d="M10 4h28v6H10zM10 38h28v6H10z" fill="var(--m)"/><path d="M13 6h14M13 40h14" fill="none" stroke="var(--ml)"/>'),
  K('dagger', '{metal} dagger', 'relic', 1, '<path d="M42 5L20 32l-5-5z" fill="#dfe8ea"/><path d="M42 5L17.500 29.500" fill="none" stroke-width="1.300"/><path d="M10 20l17 17-3 3L7 23z" fill="var(--m)"/><path d="M13 29l5 5-7 7-5-5z" fill="#7a3b22"/><circle cx="8" cy="40" r="4" fill="var(--g)"/>'),
  K('bell', "ship's bell", 'bell', 1, '<path d="M20 8a4 4 0 0 1 8 0" fill="none" stroke-width="3"/><path d="M24 7c9 0 11 7 11 15 0 7 2 10 6 13H7c4-3 6-6 6-13 0-8 2-15 11-15z" fill="var(--m)"/><path d="M18 13c-2 3-2 9-3 15" fill="none" stroke="var(--ml)" stroke-width="3"/><path d="M6 34h36v4H6z" fill="var(--md)"/><path d="M20 38a4 4 0 0 0 8 0z" fill="var(--m)"/>'),
  K('spyglass', '{metal} spyglass', 'relic', 1, '<path d="M5 35l9-9 6 6-9 9z" fill="var(--m)"/><path d="M13 25l12-11 8 8-11 12z" fill="#7a3b22"/><path d="M23 13l9-9 12 12-9 9z" fill="var(--m)"/><path d="M27 13l6-6" fill="none" stroke="var(--ml)" stroke-width="2.500"/><path d="M32 4l12 12" fill="none" stroke-width="4"/><path d="M33 5l10 10" fill="none" stroke="#a5dbe6" stroke-width="2"/>'),
  K('starfish', 'dried starfish', 'pearl', 1, '<path d="M24 4l5.500 13L43 18 33 27.500 36 42l-12-7.500L12 42l3-14.500L5 18l13.500-1z" fill="#ef7f4d"/><path d="M24 11v12M37 21l-12 4M32 36l-7-10M16 36l7-10M11 21l12 4" fill="none" stroke="#ffd0a3" stroke-width="2.200" stroke-dasharray="1 4"/>'),
  K('scroll', 'torn chart', 'relic', 1, '<path d="M10 9h28v30H10z" fill="#f3dda6"/><path d="M7 5h34v7H7zM7 36h34v7H7z" fill="#d6ab66"/><path d="M15 32c2-8 8-3 10-9" fill="none" stroke-dasharray="3 3"/><path d="M27 15l6 6M33 15l-6 6" fill="none" stroke="#b3202f" stroke-width="3"/>'),
  K('lantern', '{metal} lantern', 'bell', 1, '<path d="M17 10a7 7 0 0 1 14 0" fill="none" stroke-width="3"/><path d="M15 10h18l3 7H12z" fill="var(--m)"/><path d="M13 17h22v19H13z" fill="#ffe9a3"/><path d="M24 20c5 6 4 12 0 13-4-1-5-7 0-13z" fill="#f08a2c"/><path d="M20 17v19M28 17v19" fill="none" stroke-width="1.500"/><path d="M10 36h28v7H10z" fill="var(--m)"/><path d="M13 39h12" fill="none" stroke="var(--ml)"/>'),
  K('necklace', 'string of pearls', 'pearl', 2, '<path d="M8 8c0 20 6 28 16 28S40 28 40 8" fill="none" stroke-width="1.500"/><g fill="#fff"><circle cx="8" cy="9" r="4"/><circle cx="9.500" cy="18" r="4.200"/><circle cx="13" cy="26" r="4.600"/><circle cx="40" cy="9" r="4"/><circle cx="38.500" cy="18" r="4.200"/><circle cx="35" cy="26" r="4.600"/></g><path d="M24 26l8 8-8 10-8-10z" fill="var(--g)"/><path d="M24 26l3 8h-6z" fill="var(--gl)" stroke-width="1"/>'),
  K('crown', '{metal} crown', 'relic', 2, '<path d="M6 36L4 13l11 9 9-16 9 16 11-9-2 23z" fill="var(--m)"/><path d="M9 32L8 19" fill="none" stroke="var(--ml)" stroke-width="2.500"/><path d="M6 35h36v7H6z" fill="var(--md)"/><circle cx="24" cy="28" r="4.500" fill="var(--g)"/><circle cx="24" cy="6" r="3" fill="var(--gl)"/><circle cx="4.500" cy="13" r="2.500" fill="var(--gl)"/><circle cx="43.500" cy="13" r="2.500" fill="var(--gl)"/>'),
  K('compass', 'captain’s compass', 'relic', 2, '<circle cx="24" cy="26" r="18" fill="var(--m)"/><path d="M20 3h8v6h-8z" fill="var(--md)"/><circle cx="24" cy="26" r="13" fill="#fbf0d2"/><path d="M24 15v3M24 34v3M13 26h3M32 26h3" fill="none"/><path d="M32 18l-5 11-3-3z" fill="#d5283f"/><path d="M16 34l5-11 3 3z" fill="#2d4a56"/>'),
  K('idol', '{metal} idol', 'relic', 2, '<path d="M13 8h22l4 8v14l-6 6H15l-6-6V16z" fill="var(--m)"/><path d="M12 36h24v7H12z" fill="var(--md)"/><path d="M15 15h7v6h-7zM26 15h7v6h-7z" fill="var(--g)"/><path d="M24 19l-3 7h6z" fill="var(--ml)"/><path d="M16 30h16v3H16z" fill="#2b170d"/><path d="M16 8l3-5h10l3 5z" fill="var(--g)"/>'),
  K('amulet', '{gem} amulet', 'gem', 2, '<path d="M10 4l11 17M38 4L27 21" fill="none" stroke="var(--md)" stroke-width="3.500" stroke-dasharray="3 1"/><path d="M24 15l12 7v12l-12 9-12-9V22z" fill="var(--m)"/><path d="M24 20l7.500 4.500v7L24 37l-7.500-5.500v-7z" fill="var(--g)"/><path d="M24 20l7.500 4.500L24 28l-7.500-3.500z" fill="var(--gl)" stroke-width="1"/>'),
  K('parrot', '{gem} parrot', 'gem', 2, '<path d="M22 27l-7 17 7-2 3-13z" fill="var(--gd)"/><path d="M15 16C15 8 21 4 27 4c7 0 11 5 11 11 0 10-6 17-15 17-6 0-8-8-8-16z" fill="var(--g)"/><path d="M17 17c7 0 11 5 9 14-7 0-10-6-9-14z" fill="var(--gl)"/><path d="M34 11c6-1 9 3 8 10-4-1-7-3-8-6z" fill="var(--m)"/><circle cx="30" cy="12" r="2.800" fill="#fff"/><circle cx="30.500" cy="12" r="1" fill="#2b170d" stroke="none"/><path d="M8 38h30" fill="none" stroke-width="4"/>'),
  K('anchor', '{metal} anchor charm', 'bell', 2, '<path d="M21 14h6v23h-6z" fill="var(--m)"/><path d="M13 17h22v5H13z" fill="var(--m)"/><path fill-rule="evenodd" d="M24 3a6 6 0 1 0 .01 0zM24 7a2.300 2.300 0 1 1-.01 0z" fill="var(--m)"/><path d="M4 28l10-1-3 4c3 4 7 6 13 6s10-2 13-6l-3-4 10 1c-2 10-9 16-20 16S6 38 4 28z" fill="var(--m)"/><circle cx="24" cy="26" r="3" fill="var(--g)"/>'),
  K('skullgold', 'skull of gold', 'relic', 3, '<path d="M24 4C13 4 7 11 7 20c0 6 2 9 6 11v8c0 2 2 4 4 4h14c2 0 4-2 4-4v-8c4-2 6-5 6-11 0-9-6-16-17-16z" fill="#f0b23a"/><path d="M12 19c0-6 4-10 9-11" fill="none" stroke="#fff0b5" stroke-width="3"/><circle cx="17" cy="22" r="5" fill="var(--g)"/><circle cx="31" cy="22" r="5" fill="var(--g)"/><path d="M24 27l-3 5h6zM20 37v6M24 37v6M28 37v6" fill="#2b170d"/>'),
  K('ship', 'ship in a bottle', 'goblet', 3, '<path d="M4 17c0-4 3-6 7-6h19c5 0 6 4 9 4h6v13h-6c-3 0-4 5-9 5H11c-4 0-7-2-7-6z" fill="#bfe3e4"/><path d="M42 14h4v15h-4z" fill="#a56a3c"/><path d="M10 26h20l-3 5H13z" fill="#7a3b22"/><path d="M19 13v13" fill="none"/><path d="M20 14c5 2 6 6 5 10h-5zM18 15c-5 2-6 5-6 9h6z" fill="#fff6dc"/><path d="M10 34h22v7H10z" fill="var(--m)"/>'),
  K('eye', 'kraken’s eye', 'gem', 3, '<circle cx="24" cy="24" r="19" fill="var(--gd)"/><circle cx="24" cy="24" r="14" fill="var(--g)"/><path d="M12 17c3-5 7-7 12-7" fill="none" stroke="var(--gl)" stroke-width="3"/><path d="M24 11c5 8 5 18 0 26-5-8-5-18 0-26z" fill="#120a14"/><circle cx="29" cy="18" r="2.500" fill="#fff" stroke="none"/>'),
];

export const RARITY = { 1: 'common', 2: 'rare', 3: 'legendary' };
const WORTH = { 1: 10, 2: 40, 3: 150 };
export const SECRET_KIND = 'eye';

const byId = Object.fromEntries(KINDS.map((k) => [k.id, k]));
const any = (list) => list[Math.floor(Math.random() * list.length)];

/**
 * Picks a treasure at random, never the same kind twice on one map until all
 * are used. `owned` is { kindId: count }; new kinds are a little more likely.
 * Harder maps hold more rare finds, and the last treasure of a map dug without
 * hints or mistakes (`flawlessLast`) is always one.
 */
const RARE_SHARE = { easy: 0.08, medium: 0.14, hard: 0.2, expert: 0.28 };

export function drawTreasure(onThisMap, owned, difficulty, flawlessLast) {
  const roll = Math.random() * (flawlessLast ? RARE_SHARE[difficulty] : 1);
  const rarity = roll < RARE_SHARE[difficulty] / 9 ? 3 : roll < RARE_SHARE[difficulty] ? 2 : 1;
  const pool = KINDS.filter((k) => k.rarity === rarity && k.id !== SECRET_KIND);
  const fresh = pool.filter((k) => !onThisMap.includes(k.id));
  const options = fresh.length ? fresh : pool;
  const unseen = options.filter((k) => !owned[k.id]);
  const kind = unseen.length && Math.random() < 0.35 ? any(unseen) : any(options);
  return { kind: kind.id, metal: Math.floor(Math.random() * METALS.length), gem: Math.floor(Math.random() * GEMS.length) };
}

export const kindOf = (find) => byId[find.kind];
export const worthOf = (find) => WORTH[kindOf(find).rarity];

export function nameOf(find) {
  const text = kindOf(find).name.replace('{metal}', METALS[find.metal].name).replace('{gem}', GEMS[find.gem].name);
  return text[0].toUpperCase() + text.slice(1);
}

export function drawingOf(find) {
  const { m, ml, md } = METALS[find.metal];
  const { g, gl, gd } = GEMS[find.gem];
  return `<svg class="find" viewBox="0 0 48 48" aria-hidden="true" style="--m:${m};--ml:${ml};--md:${md};--g:${g};--gl:${gl};--gd:${gd}"><g stroke="#2b170d" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${kindOf(find).art}</g></svg>`;
}

/* Ranks, by the worth of everything ever dug up */

const RANKS = [
  [0, 'Stowaway'],
  [100, 'Deckhand'],
  [400, 'Sailor'],
  [1000, 'Gunner'],
  [2200, 'Bosun'],
  [4500, 'Quartermaster'],
  [8000, 'First mate'],
  [14000, 'Captain'],
  [24000, 'Commodore'],
  [40000, 'Pirate king'],
];

/** { name, next, share, missing }: share is the way to the next rank, 0 to 1. */
export function rankOf(worth) {
  let i = RANKS.length - 1;
  while (RANKS[i][0] > worth) i--;
  const [from, name] = RANKS[i];
  if (i === RANKS.length - 1) return { name, next: null, share: 1, missing: 0 };
  const [to, next] = RANKS[i + 1];
  return { name, next, share: (worth - from) / (to - from), missing: to - worth };
}
