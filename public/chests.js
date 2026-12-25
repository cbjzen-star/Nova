/**
 * Shared cosmetic catalog for the bot editor Customization Studio.
 * Pure data + helpers, no DOM and no currency.
 */

import {
  LOOK_STYLES,
  STYLE_PRESETS,
  RARE_TOPS,
  RARE_OUTFITS,
  RARE_EXTRAS,
  LOOK_CHARACTERS,
} from './look.js';

/** Composer-mascot acts every bot knows from the start. */
export const BASE_ACT_IDS = ['wave', 'smile', 'cheer', 'twirl', 'dance', 'stretch', 'shy', 'giggle'];

export const RARITIES = {
  common: { id: 'common', label: 'Common', color: '#9aa4b2', glow: 'rgba(154,164,178,.35)', order: 0 },
  rare: { id: 'rare', label: 'Rare', color: '#4aa8ff', glow: 'rgba(74,168,255,.4)', order: 1 },
  epic: { id: 'epic', label: 'Epic', color: '#b48cff', glow: 'rgba(180,140,255,.45)', order: 2 },
  legendary: { id: 'legendary', label: 'Legendary', color: '#ffd24a', glow: 'rgba(255,210,74,.5)', order: 3 },
  mythic: { id: 'mythic', label: 'Mythic', color: '#ff6b9a', glow: 'rgba(255,107,154,.5)', order: 4 },
};
export const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];

export const CHEST_GROUPS = [
  { id: 'starter', label: 'Starter', desc: 'A mix of looks across the whole catalog.' },
  { id: 'style', label: 'Style & Gear', desc: 'Colour styles, headwear, outfits and trinkets.' },
  { id: 'anime', label: 'Anime', desc: 'Anime gear and full-character sets (Gojo, Goku, Naruto, Luffy and more).' },
  { id: 'marvel', label: 'Marvel', desc: 'Marvel gear and full-character sets (Iron Man, Spider-Man, Thanos and more).' },
];

/* ---- catalog --------------------------------------------------------------- */

const CHEST_ITEMS = [];

function addItem(kind, value, name, rarity, desc, extra = {}) {
  CHEST_ITEMS.push({
    id: `${kind}_${value}`,
    name,
    kind,
    value,
    rarity,
    desc,
    ...extra,
  });
}

/* 24 colour styles: 10 common, 8 rare, 4 epic, 2 legendary. */
const STYLE_RARITIES = [
  ...Array(10).fill('common'),
  ...Array(8).fill('rare'),
  ...Array(4).fill('epic'),
  ...Array(2).fill('legendary'),
];
LOOK_STYLES.forEach(([id, label], i) => {
  addItem('style', id, `${label} Style`, STYLE_RARITIES[i] || 'common',
    `A ${label.toLowerCase()} colour style for your bot.`, { apply: STYLE_PRESETS[id]?.apply || {} });
});

/* 37 collectible hats/headwear/masks: 14 rare, 16 epic, 7 legendary. */
const TOP_RARITIES = [
  ...Array(14).fill('rare'),
  ...Array(16).fill('epic'),
  ...Array(7).fill('legendary'),
];
RARE_TOPS.forEach(([id, label], i) => {
  addItem('top', id, label, TOP_RARITIES[i] || 'rare', `Collectible headwear: ${label}.`);
});

/* 36 collectible outfits: 12 rare, 15 epic, 9 legendary. */
const OUTFIT_RARITIES = [
  ...Array(12).fill('rare'),
  ...Array(15).fill('epic'),
  ...Array(9).fill('legendary'),
];
RARE_OUTFITS.forEach(([id, label], i) => {
  addItem('outfit', id, label, OUTFIT_RARITIES[i] || 'rare', `Collectible outfit: ${label}.`);
});

/* 8 small extras: 5 rare, 3 epic. */
const EXTRA_RARITIES = {
  monocle: 'rare', aura: 'epic', eyepatch: 'rare', moustache: 'rare',
  beard: 'rare', visor: 'rare', blindfold: 'epic', jetpack: 'epic',
};
RARE_EXTRAS.forEach(([id, label]) => {
  addItem('extra', id, label, EXTRA_RARITIES[id] || 'rare', `A little extra: ${label}.`);
});

/* 32 full-character sets. */
const CHARACTER_RARITIES = {
  gojo: 'mythic', naruto: 'epic', goku: 'mythic', luffy: 'rare', zoro: 'epic',
  tanjiro: 'rare', nezuko: 'rare', zenitsu: 'rare', levi: 'epic', eren: 'rare',
  ichigo: 'epic', sailormoon: 'legendary', saitama: 'epic', anya: 'rare', frieren: 'epic', light: 'epic',
  ironman: 'epic', spiderman: 'epic', captain: 'rare', thor: 'legendary', hulk: 'rare',
  panther: 'epic', strange: 'epic', wolverine: 'rare', deadpool: 'legendary', thanos: 'mythic',
  loki: 'legendary', blackwidow: 'rare', hawkeye: 'rare', scarlet: 'legendary', venom: 'mythic', starlord: 'rare',
};
LOOK_CHARACTERS.forEach(([id, label]) => {
  const rarity = CHARACTER_RARITIES[id] || 'rare';
  addItem('character', id, `${label} Full Set`, rarity,
    `The full ${label} character set - hair, outfit, colours and extras in one equippable look.`);
});

/* ---- collection packs ------------------------------------------------------- */

const ANIME_CHARS = new Set(['gojo', 'naruto', 'goku', 'luffy', 'zoro', 'tanjiro', 'nezuko', 'zenitsu', 'levi', 'eren', 'ichigo', 'sailormoon', 'saitama', 'anya', 'frieren', 'light']);
const MARVEL_CHARS = new Set(['ironman', 'spiderman', 'captain', 'thor', 'hulk', 'panther', 'strange', 'wolverine', 'deadpool', 'thanos', 'loki', 'blackwidow', 'hawkeye', 'scarlet', 'venom', 'starlord']);
const ANIME_GEAR = {
  tops: new Set(['strawhat', 'leafband', 'ninjaband', 'foxmask', 'saiyanhair', 'samuraihelm']),
  outfits: new Set(['kimono', 'ninjasuit', 'saiyanarmor', 'scoutcloak', 'shinigamirobe', 'sailoruniform', 'haori', 'animeherosuit', 'sorcererrobe']),
  styles: new Set(['sakura', 'sunrise', 'midnight', 'neon', 'retro', 'candy', 'galaxy', 'gold', 'rainbow', 'angel']),
  extras: new Set(['blindfold']),
};
const MARVEL_GEAR = {
  tops: new Set(['ironhelmet', 'pantherhelm', 'spideymask', 'deadpoolmask', 'lokicrown', 'thorhelm', 'capcowl', 'symbiotemask']),
  outfits: new Set(['arcarmor', 'asgardianarmor', 'vibraniumsuit', 'symbiotesuit', 'xsuitsuit', 'mercsuit', 'starlordjacket']),
  styles: new Set(['midnight', 'frost', 'camo', 'retro', 'cyber', 'lava', 'storm', 'neon', 'gold', 'toxic', 'vampire', 'zombie']),
  extras: new Set(['visor', 'jetpack']),
};
const isAnime = (item) => (item.kind === 'character' && ANIME_CHARS.has(item.value))
  || (item.kind === 'top' && ANIME_GEAR.tops.has(item.value))
  || (item.kind === 'outfit' && ANIME_GEAR.outfits.has(item.value))
  || (item.kind === 'style' && ANIME_GEAR.styles.has(item.value))
  || (item.kind === 'extra' && ANIME_GEAR.extras.has(item.value));
const isMarvel = (item) => (item.kind === 'character' && MARVEL_CHARS.has(item.value))
  || (item.kind === 'top' && MARVEL_GEAR.tops.has(item.value))
  || (item.kind === 'outfit' && MARVEL_GEAR.outfits.has(item.value))
  || (item.kind === 'style' && MARVEL_GEAR.styles.has(item.value))
  || (item.kind === 'extra' && MARVEL_GEAR.extras.has(item.value));

/** Collection groups used by the Customization Studio filters. */
export const CHEST_TIERS = [
  { group: 'starter', pool: CHEST_ITEMS.map((it) => it.id) },
  { group: 'style', pool: CHEST_ITEMS.filter((it) => ['style', 'top', 'outfit', 'extra'].includes(it.kind)).map((it) => it.id) },
  { group: 'anime', pool: CHEST_ITEMS.filter(isAnime).map((it) => it.id) },
  { group: 'marvel', pool: CHEST_ITEMS.filter(isMarvel).map((it) => it.id) },
];

export { CHEST_ITEMS };

/* Character-themed accessories preview as an identical copy of their
   character rather than the anonymous pink mascot. */
export const ACCESSORY_CHARACTER_PREVIEW = {
  top_strawhat: 'luffy',
  top_leafband: 'naruto',
  top_ninjaband: 'naruto',
  top_foxmask: 'tanjiro',
  top_saiyanhair: 'goku',
  top_samuraihelm: 'zoro',
  top_ironhelmet: 'ironman',
  top_pantherhelm: 'panther',
  top_spideymask: 'spiderman',
  top_deadpoolmask: 'deadpool',
  top_lokicrown: 'loki',
  top_thorhelm: 'thor',
  top_capcowl: 'captain',
  top_symbiotemask: 'venom',
  outfit_tuxedo: 'light',
  outfit_kimono: 'nezuko',
  outfit_ninjasuit: 'naruto',
  outfit_saiyanarmor: 'goku',
  outfit_scoutcloak: 'levi',
  outfit_shinigamirobe: 'ichigo',
  outfit_sailoruniform: 'sailormoon',
  outfit_haori: 'tanjiro',
  outfit_animeherosuit: 'saitama',
  outfit_arcarmor: 'ironman',
  outfit_asgardianarmor: 'thor',
  outfit_vibraniumsuit: 'panther',
  outfit_symbiotesuit: 'venom',
  outfit_sorcererrobe: 'gojo',
  outfit_xsuitsuit: 'wolverine',
  outfit_mercsuit: 'deadpool',
  outfit_starlordjacket: 'starlord',
  extra_blindfold: 'gojo',
  extra_aura: 'goku',
};

const ITEM_BY_ID = new Map(CHEST_ITEMS.map((item) => [item.id, item]));
const ITEM_BY_KIND_VALUE = new Map(CHEST_ITEMS.map((item) => [`${item.kind}:${item.value}`, item]));

export const chestItem = (id) => ITEM_BY_ID.get(String(id ?? '')) || null;
export const chestItemFor = (kind, value) => ITEM_BY_KIND_VALUE.get(`${kind}:${value}`) || null;
export const itemsForKind = (kind) => CHEST_ITEMS.filter((item) => item.kind === kind);
export const itemsForRarity = (rarity) => CHEST_ITEMS.filter((item) => item.rarity === rarity);

export function ownedSet(owned) {
  if (owned instanceof Set) return owned;
  return new Set(Array.isArray(owned) ? owned : []);
}

/** Items available in the bot editor: only explicitly request all/locked for inventory browsing. */
export function itemsForOwnership(items, owned, filter = 'owned') {
  if (filter === 'all') return items;
  const have = ownedSet(owned);
  return items.filter((item) => filter === 'locked' ? !have.has(item.id) : have.has(item.id));
}

/** Composer mascot animation pool. */
export function animationPool() {
  return [...BASE_ACT_IDS];
}
