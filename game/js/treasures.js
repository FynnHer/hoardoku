/**
 * Everything that can be dug up, in four sets of six. The pictures are in img/materials/finds.webp,
 * photographed museum pieces in the order of SPRITES (see CREDITS.md there).
 */
const METALS = ['Golden', 'Silver', 'Copper'];
const GEMS = ['Ruby', 'Emerald', 'Sapphire', 'Amethyst'];

/* sound: coins, gem, goblet, pearl, relic or bell. rarity: 1 common, 2 rare, 3 legendary */
const K = (id, name, sound, rarity, lore) => ({
  id, name, sound, rarity, lore,
  variants: name.includes('{metal}') ? METALS : name.includes('{gem}') ? GEMS : [''],
});

export const SETS = [
  {
    id: 'cabin',
    name: 'The captain’s cabin',
    story: [
      'Captain Isa Vane never drew a chart she could not walk. When the Gannet went down off Gull Rock, her cabin floated ashore piece by piece.',
      'The chart had one cross too many. Seven marked where she had buried her prize. The eighth, in a shaking hand, marked where something had taken her crew.',
    ],
    kinds: [
      K('spyglass', '{metal} spyglass', 'relic', 1, 'Scratched inside the lid: “Look twice.”'),
      K('hourglass', '{metal} hourglass', 'relic', 1, 'Runs four minutes exactly. One watch on deck was sixty turns.'),
      K('lantern', '{metal} lantern', 'bell', 1, 'Swung twice from the bow, it meant friend. Three times meant run.'),
      K('scroll', 'Torn chart', 'relic', 1, 'The torn half shows open water, and a drawing of an eye.'),
      K('compass', '{metal} compass', 'relic', 2, 'It points a little west of north, and always toward the sea.'),
      K('ship', 'Ship in a bottle', 'goblet', 3, 'The Gannet, down to the last rope. Even the crew is aboard.'),
    ],
  },
  {
    id: 'queen',
    name: 'The drowned queen',
    story: [
      'The prize was never gold. It was a wedding chest, sent across the sea to a queen who did not want the wedding.',
      'She paid Isa Vane to steal it. Then she came aboard herself, in a sailor’s coat, and was never called queen again.',
    ],
    kinds: [
      K('stone', 'Cut {gem}', 'gem', 1, 'Cut by candlelight. One side is always a little less perfect.'),
      K('goblet', '{metal} goblet', 'goblet', 1, 'Two were made for the wedding. The other one was thrown.'),
      K('ring', '{gem} ring', 'gem', 1, 'Too large for a queen. Just right for a captain.'),
      K('necklace', 'String of pearls', 'pearl', 2, 'Forty pearls. She counted the days of the crossing on them.'),
      K('crown', '{metal} crown', 'relic', 2, 'Found upside down, with a gull’s nest inside.'),
      K('amulet', '{gem} amulet', 'gem', 2, 'Opens with a thumbnail. Inside is a lock of red hair.'),
    ],
  },
  {
    id: 'sea',
    name: 'Gifts of the sea',
    story: [
      'What the sea takes, it pays for. Every storm that year left something on the sand: a pearl, a star, a letter with no name.',
      'The letter said: “It sleeps under the ship. Do not knock five times.”',
    ],
    kinds: [
      K('shell', 'Pearl shell', 'pearl', 1, 'Closed for thirty years. It opened for you.'),
      K('starfish', 'Dried starfish', 'pearl', 1, 'Sailors kept one in a pocket against getting lost.'),
      K('bottle', 'Message in a bottle', 'goblet', 1, '“Still here. Still happy. Send lemons.”'),
      K('anchor', '{metal} anchor charm', 'bell', 2, 'Given to a sailor who promised to come back.'),
      K('parrot', '{gem} parrot', 'gem', 2, 'Carved from life. The real one knew eleven swear words.'),
      K('eye', 'Kraken’s eye', 'gem', 3, 'Warm to the touch. It blinks when you are not looking.'),
    ],
  },
  {
    id: 'crew',
    name: 'The crew’s share',
    story: [
      'Every hand got an equal share, down to the cook. It was the first rule of the Gannet, and the only one nobody broke.',
      'They spent it all in one winter at Fort Mercy. The golden skull was the bill for the party.',
    ],
    kinds: [
      K('coins', '{metal} coins', 'coins', 1, 'Struck in Port Sable. The king’s nose is worn flat.'),
      K('key', '{metal} key', 'relic', 1, 'Fits no lock on any island. Yet.'),
      K('dagger', '{metal} dagger', 'relic', 1, 'Mostly used for cheese.'),
      K('bell', '{metal} ship’s bell', 'bell', 1, 'Rings by itself before a storm.'),
      K('idol', '{metal} idol', 'relic', 2, 'It was smiling when they found it. It is not smiling now.'),
      K('skullgold', 'Skull of gold', 'relic', 3, 'Nobody will say whose it was. The teeth are real.'),
    ],
  },
];

export const KINDS = SETS.flatMap((set) => set.kinds);
export const RARITY = { 1: 'common', 2: 'rare', 3: 'legendary' };
const WORTH = { 1: 10, 2: 40, 3: 150 };

/** The easiest maps that hold these. All others lie on every map. */
const LIES_ON = {
  lantern: 'medium', bell: 'medium', compass: 'medium', amulet: 'medium', ship: 'medium',
  hourglass: 'hard', crown: 'hard', idol: 'hard', parrot: 'hard', skullgold: 'hard',
};
const LEVELS = ['easy', 'medium', 'hard', 'expert'];
export const liesOn = (kindId) => LIES_ON[kindId] ?? 'easy';

/** Gold and amethyst turn up least. */
const METAL_ODDS = [1, 3, 6];
const GEM_ODDS = [4, 3, 2, 1];
function drawVariant({ variants }) {
  const odds = variants === METALS ? METAL_ODDS : variants === GEMS ? GEM_ODDS : [1];
  let roll = Math.random() * odds.reduce((sum, n) => sum + n);
  return odds.findIndex((n) => (roll -= n) < 0);
}
export const SECRET_KIND = 'eye';

/** Every picture in img/materials/finds.webp, row by row. */
export const SPRITES = [...KINDS.flatMap((k) => k.variants.map((_, v) => k.id + v)), 'chest0', 'coin0'];
export const SPRITE_COLUMNS = 10;

const byId = Object.fromEntries(KINDS.map((k) => [k.id, k]));
const any = (list) => list[Math.floor(Math.random() * list.length)];

/** Saves from before variants had a metal and a gem instead. */
const variantOf = ({ kind, variant, metal = 0, gem = 0 }) => variant ?? [0, 0, 0, metal, gem][byId[kind].variants.length] ?? 0;

/**
 * Picks a treasure at random, never the same kind twice on one map until all
 * are used. `owned` is { kindId: [count per variant] }; new ones are a little more
 * likely. Harder maps hold more rare finds, and the last treasure of a map dug
 * without hints or mistakes (`rareForSure`) is always one. Golden maps draw `fromAnywhere`, or they would repeat themselves.
 */
const RARE_SHARE = { easy: 0.08, medium: 0.14, hard: 0.2, expert: 0.28 };

export function drawTreasure(onThisMap, owned, difficulty, rareForSure, fromAnywhere = false) {
  const roll = Math.random() * (rareForSure ? RARE_SHARE[difficulty] : 1);
  const rarity = roll < RARE_SHARE[difficulty] / 9 ? 3 : roll < RARE_SHARE[difficulty] ? 2 : 1;
  const here = KINDS.filter((k) => k.id !== SECRET_KIND && (fromAnywhere || LEVELS.indexOf(liesOn(k.id)) <= LEVELS.indexOf(difficulty)));
  const best = Math.min(rarity, Math.max(...here.map((k) => k.rarity)));
  const pool = here.filter((k) => k.rarity === best);
  const fresh = pool.filter((k) => !onThisMap.includes(k.id));
  const others = here.filter((k) => k.rarity > 1 === best > 1 && !onThisMap.includes(k.id));
  const options = [fresh, others, pool].find((list) => list.length);
  const unseen = options.filter((k) => !owned[k.id]);
  const kind = unseen.length && Math.random() < 0.1 ? any(unseen) : any(options);
  return { kind: kind.id, variant: drawVariant(kind) };
}

export const kindOf = (find) => byId[find.kind];
export const worthOf = (find) => WORTH[kindOf(find).rarity];

export function nameOf(find) {
  const { name, variants } = kindOf(find);
  const variant = variants[variantOf(find)];
  const text = name.replace('{metal}', variant).replace('{gem}', variant);
  return text[0] + text.slice(1).toLowerCase();
}

/** The name without its metal or stone, such as "Goblet". */
export function plainName({ name }) {
  const text = name.replace(/\{\w+\} ?/, '').trim();
  return text === 'Cut' ? 'Cut stone' : text[0].toUpperCase() + text.slice(1);
}

export function sprite(id) {
  const i = SPRITES.indexOf(id);
  return `<i class="find" style="--x:${i % SPRITE_COLUMNS};--y:${Math.floor(i / SPRITE_COLUMNS)}"></i>`;
}
export const drawingOf = (find) => sprite(find.kind + variantOf(find));
export const keyOf = (find) => [find.kind, variantOf(find)];

export const setOf = (kindId) => SETS.find((set) => set.kinds.some((k) => k.id === kindId));
export const foundIn = (set, counts) => set.kinds.filter((k) => counts[k.id]).length;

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
