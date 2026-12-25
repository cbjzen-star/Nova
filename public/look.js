/**
 * Shared bot appearance and avatar system.
 *
 * Shared by the bot editor, agent cards and chat. Keep this file in sync with the
 * look editor in app.js.
 */

/* Legacy palette — indices 0..7 are persisted on existing bots, keep stable. */
export const AV_PALETTE = [
  ['#3ddc6a', '#1e9e46'], // green
  ['#4aa8ff', '#2563eb'], // blue
  ['#38d3d3', '#159a9a'], // teal
  ['#9a7bff', '#6d4aff'], // purple
  ['#ff9a4a', '#e06a1f'], // orange
  ['#ff6b9a', '#d13d72'], // pink
  ['#ffd24a', '#e0a51f'], // yellow
  ['#6ee7b7', '#059669'], // mint
];

/* Auto colours for bots with no explicit palette pick. Coral is weighted
   (and is what the editor's new-bot preview lands on) to match the default
   reference look. */
export const AV_AUTO_POOL = [
  ['#4aa8ff', '#2563eb'], // blue
  ['#a184ff', '#6d4aff'], // violet
  ['#ff6464', '#e0434f'], // coral
  ['#38d3d3', '#149a9a'], // teal
  ['#ffd24a', '#dfa21e'], // sunny
  ['#ff8fc7', '#e25599'], // pink
  ['#6ee7b7', '#0b9a6c'], // mint
  ['#ff9a4a', '#e06a1f'], // orange
  ['#3ddc6a', '#1e9e46'], // green
  ['#ff6464', '#e0434f'], // coral (reference default)
  ['#b8a6ff', '#7c5cf0'], // lavender
  ['#ff6464', '#e0434f'], // coral
];

/* Legacy face options (kept for old saved bots, templates and tests). */
export const AV_FACES = [
  ['classic', 'Classic'],
  ['happy', 'Happy'],
  ['cool', 'Cool'],
  ['wink', 'Wink'],
  ['sleepy', 'Chill'],
];

export const AV_FACE_KEYS = AV_FACES.map(([id]) => id);

/* Appearance options — keep in sync with server/store.js cleanSettings(). */
export const THEMES = [
  { id: 'midnight', label: 'Midnight', desc: 'Soft dark — the default' },
  { id: 'daylight', label: 'Daylight', desc: 'Bright and easy on the eyes' },
  { id: 'amoled', label: 'AMOLED', desc: 'True black for OLED screens' },
  { id: 'system', label: 'System', desc: 'Follows Windows light / dark' },
];

export const ACCENTS = [
  { id: 'violet', label: 'Slate', swatch: 'linear-gradient(140deg, #c0ccd8, #8495a8)' },
  { id: 'emerald', label: 'Emerald', swatch: 'linear-gradient(140deg, #8ef0c0, #3dd68c)' },
  { id: 'ocean', label: 'Ocean', swatch: 'linear-gradient(140deg, #8bdcff, #38bdf8)' },
  { id: 'sunset', label: 'Sunset', swatch: 'linear-gradient(140deg, #ffc38a, #fb923c)' },
  { id: 'rose', label: 'Rose', swatch: 'linear-gradient(140deg, #ffb3d9, #f472b6)' },
];

export const BACKDROPS = [
  { id: 'aurora', label: 'Aurora' },
  { id: 'soft', label: 'Soft glow' },
  { id: 'flat', label: 'Flat' },
];

export const DENSITIES = [
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'compact', label: 'Compact' },
];

export const TEXT_SIZES = [
  { id: 'default', label: 'Default' },
  { id: 'large', label: 'Large' },
];

export const APPEARANCE_DEFAULTS = {
  theme: 'midnight',
  accent: 'violet',
  density: 'comfortable',
  backdrop: 'flat',
  textSize: 'default',
};

export const LOOK_BUILDS = [
  ['chubby', 'Chubby'],
  ['mochi', 'Mochi'],
  ['bean', 'Bean'],
  ['egg', 'Egg'],
  ['itty', 'Tiny'],
  ['boxy', 'Boxy'],
];
export const LOOK_PATTERNS = [
  ['none', 'Plain'],
  ['belly', 'Belly'],
  ['spots', 'Spots'],
  ['stripes', 'Stripes'],
  ['patch', 'Patch'],
  ['stars', 'Stars'],
];
export const LOOK_EYES = [
  ['bright', 'Bright'],
  ['sparkle', 'Sparkle'],
  ['happy', 'Happy'],
  ['sleepy', 'Chill'],
  ['cool', 'Shades'],
  ['wink', 'Wink'],
  ['star', 'Star'],
  ['heart', 'Heart'],
  ['dot', 'Dot'],
  ['pixel', 'Pixel'],
];
export const LOOK_EYE_SIZES = [
  ['small', 'Small'],
  ['medium', 'Medium'],
  ['big', 'Big'],
];
export const LOOK_MOUTHS = [
  ['none', 'None'],
  ['smile', 'Smile'],
  ['open', 'Open'],
  ['cat', 'Cat'],
  ['grin', 'Grin'],
  ['o', 'O'],
  ['smirk', 'Smirk'],
  ['fangs', 'Fangs'],
  ['wavy', 'Wavy'],
];
export const LOOK_TOPS = [
  ['antennae', 'Antennae'],
  ['sprout', 'Sprout'],
  ['cat', 'Cat ears'],
  ['bunny', 'Bunny'],
  ['horns', 'Horns'],
  ['halo', 'Halo'],
  ['crown', 'Crown'],
  ['cap', 'Cap'],
  ['beanie', 'Beanie'],
  ['party', 'Party hat'],
  ['bow', 'Bow'],
  ['flower', 'Flower'],
  ['headphones', 'Headphones'],
  ['wizard', 'Wizard hat'],
  ['none', 'None'],
];
export const LOOK_OUTFITS = [
  ['none', 'None'],
  ['scarf', 'Scarf'],
  ['hoodie', 'Hoodie'],
  ['tie', 'Necktie'],
  ['collar', 'Collar'],
  ['overalls', 'Overalls'],
  ['dress', 'Dress'],
  ['cape', 'Cape'],
  ['wizard', 'Wizard robe'],
  ['raincoat', 'Raincoat'],
];
export const LOOK_EXTRAS = [
  ['blush', 'Blush'],
  ['freckles', 'Freckles'],
  ['glasses', 'Glasses'],
  ['tail', 'Tail'],
  ['wings', 'Wings'],
  ['sparkles', 'Sparkles'],
];
export const LOOK_WALKS = [
  ['waddle', 'Waddle'],
  ['bounce', 'Bounce'],
  ['zip', 'Zoomies'],
  ['float', 'Float'],
  ['shuffle', 'Shuffle'],
];

/* ---- collectible looks available in the Customization Studio ----------------
   Base LOOK_* options above stay free for every bot. Everything below is
   available to equip on any bot, except *_TOPS/OUTFITS hidden values
   used internally by a full-character set. */

export const RARE_TOPS = [
  ['tophat', 'Top hat'],
  ['pirate', 'Pirate hat'],
  ['astro', 'Astro helmet'],
  ['phoenix', 'Phoenix crown'],
  ['redcap', 'Red cap'],
  ['bluecap', 'Blue cap'],
  ['bucket', 'Bucket hat'],
  ['bandana', 'Bandana'],
  ['flowercrown', 'Flower crown'],
  ['propeller', 'Propeller cap'],
  ['beret', 'Artist beret'],
  ['cowboy', 'Cowboy hat'],
  ['ushanka', 'Winter ushanka'],
  ['gradhat', 'Graduation cap'],
  ['policecap', 'Police cap'],
  ['chefhat', 'Chef hat'],
  ['trafficcone', 'Traffic cone'],
  ['firehelmet', 'Firefighter helmet'],
  ['vikinghelm', 'Viking helmet'],
  ['knighthelm', 'Knight helmet'],
  ['sombrero', 'Sombrero'],
  ['jester', 'Jester hat'],
  ['pot', 'Cooking pot'],
  ['samuraihelm', 'Samurai helmet'],
  ['strawhat', 'Straw hat'],
  ['leafband', 'Leaf headband'],
  ['ninjaband', 'Ninja headband'],
  ['foxmask', 'Fox mask'],
  ['saiyanhair', 'Saiyan hair'],
  ['ironhelmet', 'Iron helmet'],
  ['pantherhelm', 'Panther helm'],
  ['spideymask', 'Spider mask'],
  ['deadpoolmask', 'Merc mask'],
  ['lokicrown', 'Loki crown'],
  ['thorhelm', 'Thor helmet'],
  ['capcowl', 'Captain cowl'],
  ['symbiotemask', 'Symbiote mask'],
];
export const RARE_OUTFITS = [
  ['tuxedo', 'Tuxedo'],
  ['armor', 'Knight armor'],
  ['royal', 'Royal robe'],
  ['space', 'Space suit'],
  ['cowboyvest', 'Cowboy vest'],
  ['chefapron', 'Chef apron'],
  ['policeuniform', 'Police uniform'],
  ['firecoat', 'Firefighter coat'],
  ['gradgown', 'Graduation gown'],
  ['vikingfurs', 'Viking furs'],
  ['bomber', 'Bomber jacket'],
  ['trenchcoat', 'Trench coat'],
  ['santa', 'Santa suit'],
  ['vampirecape', 'Vampire cape'],
  ['dinonesie', 'Dino onesie'],
  ['sharkonesie', 'Shark onesie'],
  ['cyberjacket', 'Cyber jacket'],
  ['toga', 'Toga'],
  ['piratecoat', 'Pirate coat'],
  ['jestersuit', 'Jester suit'],
  ['kimono', 'Kimono'],
  ['ninjasuit', 'Ninja suit'],
  ['saiyanarmor', 'Saiyan armor'],
  ['scoutcloak', 'Scout cloak'],
  ['shinigamirobe', 'Soul Reaper robe'],
  ['sailoruniform', 'Sailor uniform'],
  ['haori', 'Checkered haori'],
  ['animeherosuit', 'Anime hero suit'],
  ['arcarmor', 'Arc armor'],
  ['asgardianarmor', 'Asgardian armor'],
  ['vibraniumsuit', 'Vibranium suit'],
  ['symbiotesuit', 'Symbiote suit'],
  ['sorcererrobe', 'Sorcerer robe'],
  ['xsuitsuit', 'X-Men suit'],
  ['mercsuit', 'Merc suit'],
  ['starlordjacket', 'Space outlaw jacket'],
];
export const RARE_EXTRAS = [
  ['monocle', 'Monocle'],
  ['aura', 'Golden aura'],
  ['eyepatch', 'Eyepatch'],
  ['moustache', 'Dapper moustache'],
  ['beard', 'Lumberjack beard'],
  ['visor', 'Neon visor'],
  ['blindfold', 'Blindfold'],
  ['jetpack', 'Jetpack'],
];

/* Hidden pieces used only by full-character presets. `character` items
   override every look field at render time; keeping these out of RARE_TOPS /
   RARE_OUTFITS stops the editor from offering them as standalone looks. */
export const CHARACTER_TOPS = [
  ['gojohair', 'White spiky hair'],
  ['narutohair', 'Spiky ninja hair'],
  ['gokuhair', 'Saiyan spikes'],
  ['zorohair', 'Moss-green hair'],
  ['tanjirohair', 'Burgundy hair'],
  ['nezukohair', 'Long dark hair'],
  ['zenitsuhair', 'Lightning hair'],
  ['levihair', 'Undercut'],
  ['erenhair', 'Tied-back hair'],
  ['ichigohair', 'Strawberry hair'],
  ['sailorhair', 'Odango pigtails'],
  ['anyahair', 'Pink bob'],
  ['frierenhair', 'Elf twin-tails'],
  ['lighthair', 'Neat brown hair'],
  ['ironmanhelm', 'Armoured faceplate'],
  ['strangehair', 'Silver-templed hair'],
  ['wolverinemask', 'Wolverine mask'],
  ['blackwidowhair', 'Red bob'],
  ['hawkeyehair', 'Short blond hair'],
  ['scarletcrown', 'Red crown'],
  ['starlordhelm', 'Star-Lord helmet'],
  ['hulkhair', 'Short black hair'],
];
export const CHARACTER_OUTFITS = [
  ['orangegi', 'Orange gi'],
  ['luffyvest', 'Straw-hat vest'],
  ['zorocoat', 'Swordsman coat'],
  ['hulkpants', 'Torn purple pants'],
  ['spideysuit', 'Web-slinger suit'],
  ['capsuit', 'Super-soldier suit'],
  ['thorsuit', 'Thunder god armour'],
  ['panthersuit', 'Vibranium habit'],
  ['strangesuit', 'Mystic tunic'],
  ['wolverinesuit', 'X-Men suit'],
  ['deadpoolsuit', 'Merc suit'],
  ['thanosarmor', 'Titan armour'],
  ['lokisuit', 'God of Mischief suit'],
  ['widowsuit', 'Spy suit'],
  ['hawkeyesuit', 'Archer suit'],
  ['scarletsuit', 'Scarlet coat'],
];

/* Colour/style presets. Equipping a style overlays these colours, pattern and
   accent on the bot; "none" keeps the bot's own colours. */
export const LOOK_STYLES = [
  ['sunrise', 'Sunrise'],
  ['ocean', 'Ocean'],
  ['mint', 'Mint'],
  ['grape', 'Grape'],
  ['lemon', 'Lemon'],
  ['rose', 'Rose'],
  ['midnight', 'Midnight'],
  ['sakura', 'Sakura'],
  ['frost', 'Frost'],
  ['camo', 'Camo'],
  ['coffee', 'Coffee'],
  ['retro', 'Retro'],
  ['lava', 'Lava'],
  ['neon', 'Neon'],
  ['cyber', 'Cyber'],
  ['candy', 'Candy'],
  ['storm', 'Storm'],
  ['galaxy', 'Galaxy'],
  ['gold', 'Gold'],
  ['vampire', 'Vampire'],
  ['zombie', 'Zombie'],
  ['toxic', 'Toxic'],
  ['rainbow', 'Rainbow'],
  ['angel', 'Angel'],
];
export const STYLE_PRESETS = {
  sunrise: { apply: { pattern: 'belly', bodyColor: '#ffb36b', patternColor: '#fff0c2', accentColor: '#ff8a5c', eyeColor: '#fff0c2' } },
  ocean: { apply: { pattern: 'belly', bodyColor: '#4fb7ff', patternColor: '#d6f4ff', accentColor: '#2a7fff', eyeColor: '#bff0ff' } },
  mint: { apply: { pattern: 'spots', bodyColor: '#6ee7b7', patternColor: '#eafff5', accentColor: '#18b981', eyeColor: '#d8fff0' } },
  grape: { apply: { pattern: 'stars', bodyColor: '#a184ff', patternColor: '#eadfff', accentColor: '#7c5cf0', eyeColor: '#e6dcff' } },
  lemon: { apply: { pattern: 'stripes', bodyColor: '#ffe066', patternColor: '#fff8cc', accentColor: '#f4b63f', eyeColor: '#fffbe0' } },
  rose: { apply: { pattern: 'belly', bodyColor: '#ff8fb8', patternColor: '#ffe0ec', accentColor: '#e25599', eyeColor: '#ffe3ef' } },
  midnight: { apply: { pattern: 'stars', bodyColor: '#1d2b5e', patternColor: '#8fb7ff', accentColor: '#7cecff', eyeColor: '#bff0ff' } },
  sakura: { apply: { pattern: 'belly', bodyColor: '#ff9ec7', patternColor: '#fff0f6', accentColor: '#ff6fae', eyeColor: '#ffe1ef' } },
  frost: { apply: { pattern: 'spots', bodyColor: '#bfe7ff', patternColor: '#ffffff', accentColor: '#7cc8ff', eyeColor: '#d9f5ff' } },
  camo: { apply: { pattern: 'spots', bodyColor: '#6b7f4e', patternColor: '#3f4d2f', accentColor: '#a3b57d', eyeColor: '#e6f0c8' } },
  coffee: { apply: { pattern: 'belly', bodyColor: '#8a5a3c', patternColor: '#f1d9bd', accentColor: '#5b3823', eyeColor: '#ffe8cf' } },
  retro: { apply: { pattern: 'stripes', bodyColor: '#ff8a5c', patternColor: '#ffd75e', accentColor: '#2bb7b0', eyeColor: '#fff3c4' } },
  lava: { apply: { pattern: 'stripes', bodyColor: '#3b1d2a', patternColor: '#ff7a2f', accentColor: '#ffd23f', eyeColor: '#ffd9a8' } },
  neon: { apply: { pattern: 'patch', bodyColor: '#111827', patternColor: '#39ff88', accentColor: '#ff3fd1', eyeColor: '#7dfcff' } },
  cyber: { apply: { pattern: 'patch', bodyColor: '#0f2a36', patternColor: '#38e8ff', accentColor: '#ff5bd8', eyeColor: '#9ef7ff' } },
  candy: { apply: { pattern: 'stripes', bodyColor: '#ff9ad5', patternColor: '#7cf5ff', accentColor: '#fff4b0', eyeColor: '#ffffff' } },
  storm: { apply: { pattern: 'stripes', bodyColor: '#4a5a7a', patternColor: '#d7e6ff', accentColor: '#9dc8ff', eyeColor: '#e6f4ff' } },
  galaxy: { apply: { pattern: 'stars', bodyColor: '#2a2466', patternColor: '#ffb3ff', accentColor: '#7cecff', eyeColor: '#ffe9ff' } },
  gold: { apply: { pattern: 'belly', bodyColor: '#e8b93a', patternColor: '#fff0a8', accentColor: '#a66f0f', eyeColor: '#fff3c4' } },
  vampire: { apply: { pattern: 'patch', bodyColor: '#4a2f5e', patternColor: '#9b7bc7', accentColor: '#c92f56', eyeColor: '#ffb3c7' } },
  zombie: { apply: { pattern: 'spots', bodyColor: '#6fae5e', patternColor: '#3f6b3b', accentColor: '#b9d66b', eyeColor: '#e9ffd0' } },
  toxic: { apply: { pattern: 'spots', bodyColor: '#b6ff3f', patternColor: '#1b2a1b', accentColor: '#39ff88', eyeColor: '#d6ff7a' } },
  rainbow: { apply: { pattern: 'stripes', bodyColor: '#ff7ab8', patternColor: '#ffe66b', accentColor: '#51d7ff', eyeColor: '#fff8e1' } },
  angel: { apply: { pattern: 'belly', bodyColor: '#fff5e6', patternColor: '#ffd75e', accentColor: '#ffe9a8', eyeColor: '#b7e6ff' } },
};

/* Full-character sets. Equipping one overrides hair/headwear, outfit, body
   colour and face extras so the whole character reads at once. */
export const LOOK_CHARACTERS = [
  ['gojo', 'Gojo'],
  ['naruto', 'Naruto'],
  ['goku', 'Goku'],
  ['luffy', 'Luffy'],
  ['zoro', 'Zoro'],
  ['tanjiro', 'Tanjiro'],
  ['nezuko', 'Nezuko'],
  ['zenitsu', 'Zenitsu'],
  ['levi', 'Levi'],
  ['eren', 'Eren'],
  ['ichigo', 'Ichigo'],
  ['sailormoon', 'Sailor Moon'],
  ['saitama', 'Saitama'],
  ['anya', 'Anya'],
  ['frieren', 'Frieren'],
  ['light', 'Light'],
  ['ironman', 'Iron Man'],
  ['spiderman', 'Spider-Man'],
  ['captain', 'Captain America'],
  ['thor', 'Thor'],
  ['hulk', 'Hulk'],
  ['panther', 'Black Panther'],
  ['strange', 'Doctor Strange'],
  ['wolverine', 'Wolverine'],
  ['deadpool', 'Deadpool'],
  ['thanos', 'Thanos'],
  ['loki', 'Loki'],
  ['blackwidow', 'Black Widow'],
  ['hawkeye', 'Hawkeye'],
  ['scarlet', 'Scarlet Witch'],
  ['venom', 'Venom'],
  ['starlord', 'Star-Lord'],
];

/* Full-character presets. Each one overrides hair/headwear, outfit, body
   colour, face and extras so the whole character reads at once. Tops/outfits
   may be public collectibles or hidden CHARACTER_* pieces. */
const SKIN_FAIR = '#ffe2cf';
export const CHARACTER_PRESETS = {
  gojo: { apply: { top: 'gojohair', outfit: 'sorcererrobe', blindfold: true, bodyColor: SKIN_FAIR, limbColor: '#232b4a', eyeColor: '#8fdcff', eyes: 'bright', mouth: 'smirk' } },
  naruto: { apply: { top: 'narutohair', outfit: 'orangegi', bodyColor: '#ffd2a8', limbColor: '#ff8a1f', eyeColor: '#4f9dff', eyes: 'bright', mouth: 'grin' } },
  goku: { apply: { top: 'gokuhair', outfit: 'orangegi', bodyColor: '#ffd2a8', limbColor: '#ff8a1f', eyeColor: '#3b3b3b', eyes: 'bright', mouth: 'grin', accentColor: '#ff8a1f', patternColor: '#2a55b8' } },
  luffy: { apply: { top: 'strawhat', outfit: 'luffyvest', bodyColor: '#ffd2a8', accentColor: '#ffd75e', patternColor: '#2a55b8', eyeColor: '#3b2a20', eyes: 'bright', mouth: 'grin' } },
  zoro: { apply: { top: 'zorohair', outfit: 'zorocoat', bodyColor: '#ffd2a8', limbColor: '#2f4a36', eyeColor: '#48525c', eyes: 'bright', mouth: 'smirk' } },
  tanjiro: { apply: { top: 'tanjirohair', outfit: 'haori', bodyColor: '#ffd7b8', limbColor: '#1f2a3d', eyeColor: '#7a3b2a', eyes: 'bright', mouth: 'smile' } },
  nezuko: { apply: { top: 'nezukohair', outfit: 'kimono', bodyColor: '#ffe2d2', accentColor: '#f28bb3', patternColor: '#ffe0ee', eyeColor: '#ff8fb8', eyes: 'bright', mouth: 'smile' } },
  zenitsu: { apply: { top: 'zenitsuhair', outfit: 'haori', bodyColor: '#ffd7b8', accentColor: '#f7b733', patternColor: '#fff3b0', eyeColor: '#8a5a2b', eyes: 'bright', mouth: 'wavy' } },
  levi: { apply: { top: 'levihair', outfit: 'scoutcloak', bodyColor: '#ffe0c8', eyeColor: '#7f96ad', eyes: 'bright', mouth: 'smirk' } },
  eren: { apply: { top: 'erenhair', outfit: 'scoutcloak', bodyColor: '#ffd7b8', eyeColor: '#5ba86b', eyes: 'bright', mouth: 'smirk' } },
  ichigo: { apply: { top: 'ichigohair', outfit: 'shinigamirobe', bodyColor: '#ffd7b8', limbColor: '#14141c', eyeColor: '#7a4b2a', eyes: 'bright', mouth: 'smirk' } },
  sailormoon: { apply: { top: 'sailorhair', outfit: 'sailoruniform', bodyColor: '#ffe4d4', accentColor: '#2f56d8', patternColor: '#ff3d6e', eyeColor: '#4f8dff', eyes: 'sparkle', mouth: 'smile' } },
  saitama: { apply: { top: 'none', outfit: 'animeherosuit', bodyColor: '#ffe0c8', limbColor: '#f2c53d', eyes: 'dot', mouth: 'smirk' } },
  anya: { apply: { top: 'anyahair', outfit: 'dress', bodyColor: '#ffe2d2', accentColor: '#1c1c28', patternColor: '#ffd75e', eyeColor: '#4fd48a', eyes: 'star', mouth: 'smile' } },
  frieren: { apply: { top: 'frierenhair', outfit: 'dress', bodyColor: '#ffe8dc', accentColor: '#f4f1ff', patternColor: '#e6b94a', eyeColor: '#59c98b', eyes: 'bright', mouth: 'smile' } },
  light: { apply: { top: 'lighthair', outfit: 'tuxedo', bodyColor: '#ffe0cc', limbColor: '#1c1c24', eyeColor: '#7a4b2a', eyes: 'bright', mouth: 'smirk' } },
  ironman: { apply: { top: 'ironmanhelm', outfit: 'arcarmor', bodyColor: '#b91f24', eyes: 'cool', mouth: 'smirk' } },
  spiderman: { apply: { top: 'spideymask', outfit: 'spideysuit', bodyColor: '#d92b2b', limbColor: '#2a4fb5', eyes: 'bright', mouth: 'smile' } },
  captain: { apply: { top: 'capcowl', outfit: 'capsuit', bodyColor: '#ffd7b8', limbColor: '#2f5fb3', eyes: 'bright', eyeColor: '#5b9dff', mouth: 'smile' } },
  thor: { apply: { top: 'thorhelm', outfit: 'thorsuit', bodyColor: '#ffd7b8', limbColor: '#aeb8c4', eyeColor: '#6fb6ff', eyes: 'bright', mouth: 'smile' } },
  hulk: { apply: { top: 'hulkhair', outfit: 'hulkpants', bodyColor: '#5fae4b', eyeColor: '#b6ff7a', eyes: 'bright', mouth: 'grin' } },
  panther: { apply: { top: 'pantherhelm', outfit: 'panthersuit', bodyColor: '#1b1b24', eyes: 'bright', mouth: 'smirk' } },
  strange: { apply: { top: 'strangehair', outfit: 'strangesuit', bodyColor: '#ffd7b8', limbColor: '#1c2a5e', eyeColor: '#8fc8ff', eyes: 'bright', mouth: 'smirk' } },
  wolverine: { apply: { top: 'wolverinemask', outfit: 'wolverinesuit', bodyColor: '#ffd7b8', limbColor: '#2a55b8', eyes: 'bright', mouth: 'grin' } },
  deadpool: { apply: { top: 'deadpoolmask', outfit: 'deadpoolsuit', bodyColor: '#c92a2a', eyes: 'bright', mouth: 'grin' } },
  thanos: { apply: { top: 'none', outfit: 'thanosarmor', bodyColor: '#8f6fb8', eyeColor: '#d7b7ff', eyes: 'bright', mouth: 'smirk' } },
  loki: { apply: { top: 'lokicrown', outfit: 'lokisuit', bodyColor: '#ffd7b8', limbColor: '#2f6b4a', eyeColor: '#4fd48a', eyes: 'bright', mouth: 'smirk' } },
  blackwidow: { apply: { top: 'blackwidowhair', outfit: 'widowsuit', bodyColor: '#ffe0cc', limbColor: '#1c1c24', eyes: 'bright', mouth: 'smirk' } },
  hawkeye: { apply: { top: 'hawkeyehair', outfit: 'hawkeyesuit', bodyColor: '#ffd7b8', limbColor: '#26263e', eyeColor: '#6fb6ff', eyes: 'bright', mouth: 'smirk' } },
  scarlet: { apply: { top: 'scarletcrown', outfit: 'scarletsuit', bodyColor: '#ffe0cc', eyeColor: '#ff5b6e', eyes: 'bright', mouth: 'smirk' } },
  venom: { apply: { top: 'symbiotemask', outfit: 'symbiotesuit', bodyColor: '#14141c', eyes: 'bright', mouth: 'grin' } },
  starlord: { apply: { top: 'starlordhelm', outfit: 'starlordjacket', bodyColor: '#ffd7b8', limbColor: '#6b4a34', eyes: 'bright', mouth: 'smirk' } },
};

/* Composer mascot acts: eight free starter greetings. No earnable animations. */
export const BASE_ACTS = ['wave', 'smile', 'cheer', 'twirl', 'dance', 'stretch', 'shy', 'giggle'];
export const RARE_ACTS = [];
export const ACT_KEYS = [...BASE_ACTS];

/* Every new bot starts as the plain pink mascot. */
export const DEFAULT_BOT_APPEARANCE = {
  color: 5,
  shape: 'round',
  face: 'classic',
  build: 'chubby',
  pattern: 'none',
  bodyColor: null,
  patternColor: null,
  accentColor: null,
  eyeColor: null,
  eyes: 'bright',
  eyeSize: 'medium',
  mouth: 'smile',
  top: 'antennae',
  outfit: 'none',
  walk: 'waddle',
  style: 'none',
  character: 'none',
  blush: false,
  freckles: false,
  glasses: false,
  tail: false,
  wings: false,
  sparkles: false,
  monocle: false,
  aura: false,
  blindfold: false,
  eyepatch: false,
  visor: false,
  moustache: false,
  beard: false,
  jetpack: false,
  act: 'auto',
};

export const LOOK_BUILD_KEYS = LOOK_BUILDS.map(([id]) => id);
export const LOOK_PATTERN_KEYS = LOOK_PATTERNS.map(([id]) => id);
export const LOOK_EYE_KEYS = LOOK_EYES.map(([id]) => id);
export const LOOK_EYE_SIZE_KEYS = LOOK_EYE_SIZES.map(([id]) => id);
export const LOOK_MOUTH_KEYS = LOOK_MOUTHS.map(([id]) => id);
export const LOOK_TOP_KEYS = [...LOOK_TOPS, ...RARE_TOPS, ...CHARACTER_TOPS].map(([id]) => id);
export const LOOK_OUTFIT_KEYS = [...LOOK_OUTFITS, ...RARE_OUTFITS, ...CHARACTER_OUTFITS].map(([id]) => id);
export const LOOK_EXTRA_KEYS = [...LOOK_EXTRAS, ...RARE_EXTRAS].map(([id]) => id);
export const LOOK_STYLE_KEYS = ['none', ...LOOK_STYLES.map(([id]) => id)];
export const LOOK_CHARACTER_KEYS = ['none', ...LOOK_CHARACTERS.map(([id]) => id)];
export const LOOK_WALK_KEYS = LOOK_WALKS.map(([id]) => id);

/* Legacy shape / face <-> new look mappings. */
export const BUILD_FROM_SHAPE = { round: 'chubby', soft: 'mochi', square: 'boxy' };
export const SHAPE_FROM_BUILD = { chubby: 'round', mochi: 'soft', boxy: 'square', bean: 'round', egg: 'round', itty: 'round' };
export const EYES_FROM_FACE = { classic: 'bright', happy: 'happy', cool: 'cool', wink: 'wink', sleepy: 'sleepy' };
export const MOUTH_FROM_FACE = { classic: 'none', happy: 'smile', cool: 'smirk', wink: 'smile', sleepy: 'none' };
export const FACE_FROM_EYES = { bright: 'classic', sparkle: 'classic', star: 'classic', heart: 'classic', dot: 'classic', pixel: 'classic', happy: 'happy', cool: 'cool', wink: 'wink', sleepy: 'sleepy' };

export const LOOK_WALK_SPEED = { waddle: 1.05, bounce: 0.72, zip: 0.46, float: 2.6, shuffle: 1.5 };

/* ---- tiny colour helpers ---- */

export function parseHexColor(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  let x = m[1].toLowerCase();
  if (x.length === 3) x = x.split('').map((c) => c + c).join('');
  const n = parseInt(x, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function cleanHexColor(v) {
  const p = parseHexColor(v);
  if (!p) return null;
  return `#${[p.r, p.g, p.b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function mixHexColor(a, b, t = 0.5) {
  const A = parseHexColor(a);
  const B = parseHexColor(b);
  if (!A || !B) return a || b || '#888888';
  return rgbToHex(A.r + (B.r - A.r) * t, A.g + (B.g - A.g) * t, A.b + (B.b - A.b) * t);
}

function rgbToHslColor({ r, g, b }) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function hslToHexColor(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(100, s)) / 100;
  l = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function autoAccentColor(hex) {
  const p = parseHexColor(hex);
  if (!p) return '#ffd86b';
  const [h, s, l] = rgbToHslColor(p);
  return hslToHexColor(h + 155, Math.max(52, Math.min(78, s * 0.85 + 10)), Math.max(56, Math.min(72, l * 0.9 + 6)));
}

/** Normalise any stored/legacy appearance into the full look record. */
export function normalizeAppearance(appearance, seed = 'noru') {
  const a = appearance && typeof appearance === 'object' ? appearance : {};
  let color = null;
  if (a.color !== null && a.color !== undefined && a.color !== '' && a.color !== 'auto') {
    const n = Number(a.color);
    if (Number.isFinite(n)) color = Math.max(0, Math.min(AV_PALETTE.length - 1, Math.trunc(n)));
  }
  const hasBuild = LOOK_BUILD_KEYS.includes(a.build);
  const rawShape = ['round', 'soft', 'square'].includes(a.shape) ? a.shape : null;
  const lookBuild = hasBuild ? a.build : rawShape ? BUILD_FROM_SHAPE[rawShape] : 'chubby';
  const shape = hasBuild ? SHAPE_FROM_BUILD[lookBuild] || 'round' : rawShape || SHAPE_FROM_BUILD[lookBuild] || 'round';
  const hasEyes = LOOK_EYE_KEYS.includes(a.eyes);
  const rawFace = AV_FACE_KEYS.includes(a.face) ? a.face : null;
  const eyes = hasEyes ? a.eyes : rawFace ? EYES_FROM_FACE[rawFace] : 'bright';
  const face = hasEyes ? FACE_FROM_EYES[eyes] || 'classic' : rawFace || FACE_FROM_EYES[eyes] || 'classic';
  const mouth = LOOK_MOUTH_KEYS.includes(a.mouth)
    ? a.mouth
    : rawFace && !hasEyes
      ? MOUTH_FROM_FACE[rawFace] || 'none'
      : 'none';
  return {
    color,
    shape,
    face,
    build: lookBuild,
    pattern: LOOK_PATTERN_KEYS.includes(a.pattern) ? a.pattern : 'none',
    bodyColor: cleanHexColor(a.bodyColor),
    patternColor: cleanHexColor(a.patternColor),
    accentColor: cleanHexColor(a.accentColor),
    eyeColor: cleanHexColor(a.eyeColor),
    eyes,
    eyeSize: LOOK_EYE_SIZE_KEYS.includes(a.eyeSize) ? a.eyeSize : 'medium',
    mouth,
    top: LOOK_TOP_KEYS.includes(a.top) ? a.top : 'antennae',
    outfit: LOOK_OUTFIT_KEYS.includes(a.outfit) ? a.outfit : 'none',
    walk: LOOK_WALK_KEYS.includes(a.walk) ? a.walk : 'waddle',
    style: LOOK_STYLE_KEYS.includes(a.style) ? a.style : 'none',
    character: LOOK_CHARACTER_KEYS.includes(a.character) ? a.character : 'none',
    blush: a.blush === true,
    freckles: a.freckles === true,
    glasses: a.glasses === true,
    tail: a.tail === true,
    wings: a.wings === true,
    sparkles: a.sparkles === true,
    monocle: a.monocle === true,
    aura: a.aura === true,
    blindfold: a.blindfold === true,
    eyepatch: a.eyepatch === true,
    visor: a.visor === true,
    moustache: a.moustache === true,
    beard: a.beard === true,
    jetpack: a.jetpack === true,
    act: ACT_KEYS.includes(a.act) ? a.act : 'auto',
  };
}

/** Resolve every colour and geometry value a character needs. */
export function resolveCharacter(seed, appearance = null) {
  const str = String(seed ?? 'noru');
  const h = hashStr(str);
  const look = normalizeAppearance(appearance, str);
  // Colour styles overlay body/pattern/accent/eye colours.
  if (look.style !== 'none' && STYLE_PRESETS[look.style]?.apply) {
    Object.assign(look, STYLE_PRESETS[look.style].apply);
  }
  // Full-character sets override every cosmetic field so the character reads
  // as one complete look. Build/walk stay under the user's control.
  if (look.character !== 'none' && CHARACTER_PRESETS[look.character]?.apply) {
    Object.assign(look, {
      pattern: 'none', bodyColor: null, patternColor: null, accentColor: null, eyeColor: null,
      eyes: 'bright', mouth: 'smile', top: 'antennae', outfit: 'none',
      blush: false, freckles: false, glasses: false, tail: false, wings: false, sparkles: false,
      monocle: false, aura: false, blindfold: false, eyepatch: false, visor: false,
      moustache: false, beard: false, jetpack: false,
      ...CHARACTER_PRESETS[look.character].apply,
    });
  }
  const pair =
    look.color !== null
      ? AV_PALETTE[look.color]
      : AV_AUTO_POOL[h % AV_AUTO_POOL.length];
  const body = look.bodyColor || pair[0];
  const bodyShade = look.bodyColor ? mixHexColor(look.bodyColor, '#221126', 0.26) : pair[1];
  const bodyLight = mixHexColor(body, '#ffffff', 0.24);
  const bodyDeep = mixHexColor(bodyShade, '#1a0e20', 0.34);
  // Limbs can use a suit colour while the head/body base keeps its skin tone
  // (e.g. Captain America's blue suit, Spider-Man's blue arms and legs).
  const limb = look.limbColor || body;
  const limbShade = look.limbColor ? mixHexColor(look.limbColor, '#1a0e20', 0.3) : bodyShade;
  const limbLight = mixHexColor(limb, '#ffffff', 0.22);
  const limbDeep = mixHexColor(limbShade, '#120a18', 0.34);
  const ink = mixHexColor(bodyShade, '#1b0c18', 0.78);
  const pattern = look.patternColor || mixHexColor(body, '#fff8ec', 0.72);
  const accent = look.accentColor || autoAccentColor(body);
  const eye = look.eyeColor || '#7cecff';
  const geo = CHAR_BUILDS[look.build] || CHAR_BUILDS.chubby;
  return {
    seed: str,
    h,
    look,
    body,
    bodyShade,
    bodyLight,
    bodyDeep,
    limb,
    limbLight,
    limbShade,
    limbDeep,
    ink,
    pattern,
    accent,
    accentDark: mixHexColor(accent, '#1a1326', 0.36),
    accentLight: mixHexColor(accent, '#ffffff', 0.38),
    eye,
    eyeLo: mixHexColor(eye, '#0b2b48', 0.42),
    geo,
    cx: 50,
  };
}


/* ---- body builds (viewBox 0 0 100 112, feet near y=104) ---- */

export const CHAR_BUILDS = {
  chubby: {
    path: 'M50 36 C69 36 82 49 82 66 C82 85 68 98 50 98 C32 98 18 85 18 66 C18 49 31 36 50 36 Z',
    top: 36, bottom: 98, halfW: 32, eyeY: 64, eyeGap: 13, eyeRx: 6.6, eyeRy: 8.3, mouthY: 81,
    outfitY: 88, outfitHalf: 23.5, shoulderY: 73, shoulderHalf: 30, armLen: 14, armW: 9.4,
    hipX: 12.5, hipY: 93, legLen: 10, legW: 11, eyeSide: 31.3, shadowRx: 25,
  },
  mochi: {
    path: 'M50 45 C69 45 84 57 84 72 C84 88 69 99 50 99 C31 99 16 88 16 72 C16 57 31 45 50 45 Z',
    top: 45, bottom: 99, halfW: 34, eyeY: 70, eyeGap: 13.5, eyeRx: 6.2, eyeRy: 7.8, mouthY: 86,
    outfitY: 92, outfitHalf: 23, shoulderY: 79, shoulderHalf: 31.5, armLen: 12.5, armW: 9.2,
    hipX: 13, hipY: 94, legLen: 9, legW: 11, eyeSide: 33, shadowRx: 27,
  },
  bean: {
    path: 'M50 28 C65 28 75 43 75 63 C75 84 65 98 50 98 C35 98 25 84 25 63 C25 43 35 28 50 28 Z',
    top: 28, bottom: 98, halfW: 25, eyeY: 57, eyeGap: 10.5, eyeRx: 5.6, eyeRy: 7.5, mouthY: 72,
    outfitY: 80, outfitHalf: 22, shoulderY: 69, shoulderHalf: 23, armLen: 16, armW: 8.8,
    hipX: 9, hipY: 94, legLen: 9, legW: 10, eyeSide: 24, shadowRx: 20,
  },
  egg: {
    path: 'M50 34 C63 34 70 46 73 62 C77 80 67 98 50 98 C33 98 23 80 27 62 C30 46 37 34 50 34 Z',
    top: 34, bottom: 98, halfW: 27.5, eyeY: 61, eyeGap: 11.5, eyeRx: 6, eyeRy: 7.9, mouthY: 76,
    outfitY: 85, outfitHalf: 26, shoulderY: 73, shoulderHalf: 26, armLen: 15, armW: 9.2,
    hipX: 11, hipY: 94, legLen: 9, legW: 10.5, eyeSide: 25.5, shadowRx: 23,
  },
  itty: {
    path: 'M50 54 C62.5 54 72 63.5 72 76 C72 88.5 62.5 98 50 98 C37.5 98 28 88.5 28 76 C28 63.5 37.5 54 50 54 Z',
    top: 54, bottom: 98, halfW: 22, eyeY: 74, eyeGap: 9, eyeRx: 5.2, eyeRy: 6.4, mouthY: 86,
    outfitY: 90, outfitHalf: 17, shoulderY: 81, shoulderHalf: 20, armLen: 11, armW: 8.2,
    hipX: 8, hipY: 94, legLen: 9, legW: 9.5, eyeSide: 21.5, shadowRx: 18,
  },
  boxy: {
    path: 'M41 38 H59 Q80 38 80 59 V77 Q80 98 59 98 H41 Q20 98 20 77 V59 Q20 38 41 38 Z',
    top: 38, bottom: 98, halfW: 30, eyeY: 65, eyeGap: 12, eyeRx: 6.4, eyeRy: 7.9, mouthY: 81,
    outfitY: 88, outfitHalf: 28, shoulderY: 73, shoulderHalf: 29, armLen: 15, armW: 9.4,
    hipX: 13, hipY: 94, legLen: 9, legW: 11, eyeSide: 29.5, shadowRx: 24,
  },
};

export function fmt(n) {
  return Number(Number(n).toFixed(2));
}

export function starPath(cx, cy, rOuter, rInner, points = 5, rot = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? rOuter : rInner;
    const a = rot + (i * Math.PI) / points;
    pts.push(`${i === 0 ? 'M' : 'L'}${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`);
  }
  return `${pts.join(' ')} Z`;
}

function eyeMetrics(look, geo) {
  const es = look.eyeSize === 'small' ? 0.8 : look.eyeSize === 'big' ? 1.24 : 1;
  return { es, rx: geo.eyeRx * es, ry: geo.eyeRy * es };
}

/* ---- face ---- */

function renderEyes(look, ch, id) {
  const g = ch.geo;
  const { rx, ry } = eyeMetrics(look, g);
  const cy = g.eyeY;
  const lx = ch.cx - g.eyeGap;
  const rxc = ch.cx + g.eyeGap;
  const eye = ch.eye;
  const out = '#142033';
  const white = '#ffffff';
  const openEye = (x) => `<g>
      <ellipse cx="${fmt(x)}" cy="${fmt(cy)}" rx="${fmt(rx + 1.3)}" ry="${fmt(ry + 1.3)}" fill="${eye}" opacity=".26"/>
      <ellipse cx="${fmt(x)}" cy="${fmt(cy)}" rx="${fmt(rx)}" ry="${fmt(ry)}" fill="url(#${id}e)" stroke="${out}" stroke-width="1.7"/>
      <ellipse cx="${fmt(x - rx * 0.3)}" cy="${fmt(cy - ry * 0.34)}" rx="${fmt(rx * 0.34)}" ry="${fmt(ry * 0.3)}" fill="${white}" opacity=".95"/>
      <circle cx="${fmt(x + rx * 0.32)}" cy="${fmt(cy + ry * 0.38)}" r="${fmt(rx * 0.17)}" fill="${white}" opacity=".72"/>
    </g>`;
  let content = '';
  let blink = true;
  switch (look.eyes) {
    case 'happy':
      blink = false;
      content = `<g fill="none" stroke="${ch.ink}" stroke-width="3" stroke-linecap="round">
        <path d="M${fmt(lx - rx)} ${fmt(cy + 2)} Q${fmt(lx)} ${fmt(cy - ry - 3)} ${fmt(lx + rx)} ${fmt(cy + 2)}"/>
        <path d="M${fmt(rxc - rx)} ${fmt(cy + 2)} Q${fmt(rxc)} ${fmt(cy - ry - 3)} ${fmt(rxc + rx)} ${fmt(cy + 2)}"/>
      </g>`;
      break;
    case 'sleepy':
      blink = false;
      content = `<g fill="none" stroke="${ch.ink}" stroke-width="3" stroke-linecap="round">
        <path d="M${fmt(lx - rx)} ${fmt(cy - 1.5)} Q${fmt(lx)} ${fmt(cy + ry * 0.8)} ${fmt(lx + rx)} ${fmt(cy - 1.5)}"/>
        <path d="M${fmt(rxc - rx)} ${fmt(cy - 1.5)} Q${fmt(rxc)} ${fmt(cy + ry * 0.8)} ${fmt(rxc + rx)} ${fmt(cy - 1.5)}"/>
        <path d="M${fmt(lx - rx - 1)} ${fmt(cy - 1.2)} l-2 1.2 M${fmt(rxc + rx + 1)} ${fmt(cy - 1.2)} l2 1.2" stroke-width="1.8" opacity=".65"/>
      </g>`;
      break;
    case 'cool': {
      blink = false;
      const x0 = lx - rx - 2.4;
      const w = rxc + rx + 2.4 - x0;
      const h = ry * 1.48;
      content = `<g>
        <rect x="${fmt(x0)}" y="${fmt(cy - h / 2)}" width="${fmt(w)}" height="${fmt(h)}" rx="4.2" fill="#1b2436" opacity=".96"/>
        <path d="M${fmt(lx - rx * 0.9)} ${fmt(cy - ry * 0.5)} l${fmt(rx * 1.25)} 0" stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M${fmt(rxc - rx * 0.9)} ${fmt(cy - ry * 0.5)} l${fmt(rx * 1.25)} 0" stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/>
      </g>`;
      break;
    }
    case 'wink':
      content = `${openEye(lx)}<g fill="none" stroke="${ch.ink}" stroke-width="3" stroke-linecap="round"><path d="M${fmt(rxc - rx)} ${fmt(cy + 1)} Q${fmt(rxc)} ${fmt(cy - ry - 2)} ${fmt(rxc + rx)} ${fmt(cy + 1)}"/></g>`;
      break;
    case 'star':
      content = [lx, rxc]
        .map(
          (x) => `<path d="${starPath(x, cy, ry * 1.32, ry * 0.62, 5)}" fill="url(#${id}e)" stroke="${out}" stroke-width="1.5" stroke-linejoin="round"/><circle cx="${fmt(x - rx * 0.25)}" cy="${fmt(cy - ry * 0.25)}" r="${fmt(rx * 0.2)}" fill="#fff" opacity=".9"/>`,
        )
        .join('');
      break;
    case 'heart':
      content = [lx, rxc]
        .map((x) => {
          const d = `M${fmt(x)} ${fmt(cy + ry * 0.85)} C${fmt(x - rx * 1.6)} ${fmt(cy - ry * 0.1)} ${fmt(x - rx * 0.75)} ${fmt(cy - ry * 1.25)} ${fmt(x)} ${fmt(cy - ry * 0.32)} C${fmt(x + rx * 0.75)} ${fmt(cy - ry * 1.25)} ${fmt(x + rx * 1.6)} ${fmt(cy - ry * 0.1)} ${fmt(x)} ${fmt(cy + ry * 0.85)} Z`;
          const hx = x - rx * 0.38;
          const hy = cy - ry * 0.42;
          return `<path d="${d}" fill="url(#${id}e)" stroke="${out}" stroke-width="1.5"/><ellipse cx="${fmt(hx)}" cy="${fmt(hy)}" rx="${fmt(rx * 0.22)}" ry="${fmt(ry * 0.16)}" fill="#fff" opacity=".85" transform="rotate(-25 ${fmt(hx)} ${fmt(hy)})"/>`;
        })
        .join('');
      break;
    case 'dot':
      content = [lx, rxc]
        .map(
          (x) => `<ellipse cx="${fmt(x)}" cy="${fmt(cy)}" rx="${fmt(rx * 0.72)}" ry="${fmt(ry * 0.78)}" fill="${ch.ink}"/><circle cx="${fmt(x - rx * 0.22)}" cy="${fmt(cy - ry * 0.3)}" r="${fmt(rx * 0.2)}" fill="#fff" opacity=".85"/>`,
        )
        .join('');
      break;
    case 'pixel':
      content = [lx, rxc]
        .map((x) => {
          const sw = rx * 1.85;
          const sh = ry * 1.72;
          return `<rect x="${fmt(x - sw / 2)}" y="${fmt(cy - sh / 2)}" width="${fmt(sw)}" height="${fmt(sh)}" rx="1.2" fill="url(#${id}e)" stroke="${out}" stroke-width="1.6"/><rect x="${fmt(x - sw * 0.32)}" y="${fmt(cy - sh * 0.32)}" width="${fmt(sw * 0.26)}" height="${fmt(sh * 0.24)}" fill="#fff" opacity=".95"/><rect x="${fmt(x + sw * 0.1)}" y="${fmt(cy + sh * 0.08)}" width="${fmt(sw * 0.18)}" height="${fmt(sh * 0.18)}" fill="${ch.eyeLo}" opacity=".7"/>`;
        })
        .join('');
      break;
    case 'sparkle':
      content = `${openEye(lx)}${openEye(rxc)}<path d="${starPath(lx + rx * 0.85, cy - ry * 0.95, rx * 0.5, rx * 0.17, 4)}" fill="#fff" opacity=".95"/><path d="${starPath(rxc + rx * 0.85, cy - ry * 0.95, rx * 0.5, rx * 0.17, 4)}" fill="#fff" opacity=".95"/>`;
      break;
    default:
      content = openEye(lx) + openEye(rxc);
  }
  return `<g class="m-eyes ${blink ? 'm-eyes-blink' : 'm-eyes-static'}" style="transform-origin:${ch.cx}px ${fmt(cy)}px">${content}</g>`;
}

function renderMouth(look, ch) {
  const ink = ch.ink;
  let inner = '';
  switch (look.mouth) {
    case 'smile':
      inner = `<path d="M-6.5 0 Q0 5.6 6.5 0" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`;
      break;
    case 'open':
      inner = `<path d="M-5 -0.5 Q0 -1.8 5 -0.5 Q4.4 6.4 0 6.8 Q-4.4 6.4 -5 -0.5 Z" fill="${ink}"/><path d="M-2.6 4.4 Q0 6.2 2.6 4.4 Q1.4 3.6 0 4 Q-1.4 3.6 -2.6 4.4 Z" fill="#ff7d9c"/>`;
      break;
    case 'cat':
      inner = `<path d="M-7 0.2 Q-3.5 4.8 0 0.4 Q3.5 4.8 7 0.2" fill="none" stroke="${ink}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case 'grin':
      inner = `<path d="M-8 0 Q0 8.5 8 0 Z" fill="${ink}"/><path d="M-6.3 0.5 Q0 2 6.3 0.5 L5.7 2.3 Q0 3.6 -5.7 2.3 Z" fill="#fff" opacity=".95"/>`;
      break;
    case 'o':
      inner = `<ellipse cx="0" cy="2" rx="3.2" ry="3.9" fill="${ink}"/>`;
      break;
    case 'smirk':
      inner = `<path d="M-6 1.6 Q1 5.2 7 -0.8" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`;
      break;
    case 'fangs':
      inner = `<path d="M-7 0 Q0 6.2 7 0" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/><path d="M-4.8 1.8 L-3.1 1.9 L-3.9 5.2 Z M4.8 1.8 L3.1 1.9 L3.9 5.2 Z" fill="#fff" stroke="${ink}" stroke-width=".5"/>`;
      break;
    case 'wavy':
      inner = `<path d="M-6 1.5 Q-3 -1.5 0 1.2 Q3 3.8 6 0.6" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`;
      break;
    default:
      inner = '';
  }
  return `<g transform="translate(${ch.cx} ${fmt(ch.geo.mouthY)})"><g class="m-mouth">${inner}</g></g>`;
}

/* Character-specific facial marks and signature accessories. */
function renderCharacterDetails(look, ch) {
  const g = ch.geo, cx = ch.cx, cy = g.eyeY, my = g.mouthY, cid = look.character;
  if (!cid || cid === 'none') return '';
  const { rx, ry } = eyeMetrics(look, g);
  const lx = cx - g.eyeGap, rxc = cx + g.eyeGap;
  const out = [];
  if (cid === 'naruto') {
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const x = cx + s * (g.eyeSide - 4 + k * 1.2), y = cy + ry * 0.45 + k * 2.6;
      out.push(`<path d="M${fmt(x)} ${fmt(y)} l${fmt(s * 4.2)} ${fmt(k === 1 ? 0.4 : -0.4)}" stroke="#b5764a" stroke-width="1.15" stroke-linecap="round" opacity=".85"/>`);
    }
  }
  if (cid === 'tanjiro') {
    const sx = cx + g.eyeGap * 0.85, sy = cy - ry - 5.5;
    out.push(`<path d="M${fmt(sx - 4)} ${fmt(sy - 2)} L${fmt(sx + 1)} ${fmt(sy - 4)} L${fmt(sx + 3.4)} ${fmt(sy)} L${fmt(sx - 1)} ${fmt(sy + 3)} L${fmt(sx + 1.4)} ${fmt(sy + 5.6)} L${fmt(sx - 3.4)} ${fmt(sy + 4.4)} Z" fill="#c2463d" stroke="#8a2a24" stroke-width=".8"/>`);
  }
  if (cid === 'luffy') {
    const sx = lx, sy = cy + ry + 3.6;
    out.push(`<path d="M${fmt(sx - 3.4)} ${fmt(sy)} Q${fmt(sx)} ${fmt(sy + 2.5)} ${fmt(sx + 3.4)} ${fmt(sy - 0.4)}" fill="none" stroke="#9c4a3a" stroke-width="1.3" stroke-linecap="round"/><path d="M${fmt(sx - 2)} ${fmt(sy - 1.6)} V${fmt(sy + 2.4)} M${fmt(sx + 2)} ${fmt(sy - 1.4)} V${fmt(sy + 1.8)}" stroke="#9c4a3a" stroke-width="1" stroke-linecap="round"/>`);
  }
  if (cid === 'zoro') {
    out.push(`<path d="M${fmt(rxc)} ${fmt(cy - ry - 2)} V${fmt(cy + ry + 2)}" stroke="#a8433b" stroke-width="1.8" stroke-linecap="round" opacity=".9"/><path d="M${fmt(rxc - 2.4)} ${fmt(cy)} h4.8" stroke="#a8433b" stroke-width="1.2" stroke-linecap="round"/>`);
  }
  if (cid === 'hulk') {
    out.push(`<path d="M${fmt(lx - rx - 1)} ${fmt(cy - ry * 0.5)} L${fmt(lx + rx * 0.9)} ${fmt(cy - ry * 1.15)} M${fmt(rxc + rx + 1)} ${fmt(cy - ry * 0.5)} L${fmt(rxc - rx * 0.9)} ${fmt(cy - ry * 1.15)}" stroke="#1c2a18" stroke-width="2.8" stroke-linecap="round"/>`);
  }
  if (cid === 'nezuko') {
    const bw = Math.min(11, g.eyeGap + rx - 1);
    out.push(`<g class="m-muzzle"><rect x="${fmt(cx - bw)}" y="${fmt(my - 4.4)}" width="${fmt(bw * 2)}" height="9" rx="4.4" fill="#9cc478" stroke="#587a3c" stroke-width="1.2"/><path d="M${fmt(cx - bw * 0.45)} ${fmt(my - 4.4)} V${fmt(my + 4.6)} M${fmt(cx + bw * 0.45)} ${fmt(my - 4.4)} V${fmt(my + 4.6)}" stroke="#6f9152" stroke-width="1" opacity=".8"/><path d="M${fmt(cx - bw * 0.72)} ${fmt(my - 2.6)} Q${fmt(cx - bw * 0.55)} ${fmt(my - 0.6)} ${fmt(cx - bw * 0.42)} ${fmt(my - 2.4)}" fill="none" stroke="#cfe6b4" stroke-width="1" opacity=".7"/></g>`);
  }
  if (cid === 'thanos') {
    for (let k = -1; k <= 1; k++) out.push(`<path d="M${fmt(cx + k * 3.6)} ${fmt(my + 5.5)} V${fmt(my + 10)}" stroke="${ch.ink}" stroke-width="1.1" stroke-linecap="round" opacity=".45"/>`);
  }
  return out.join('');
}

/* ---- patterns (clipped to the body) ---- */

function renderPattern(look, ch) {
  if (look.pattern === 'none') return '';
  const g = ch.geo;
  const cx = ch.cx;
  const h = g.bottom - g.top;
  const hw = g.halfW;
  const pat = ch.pattern;
  switch (look.pattern) {
    case 'belly':
      return `<ellipse cx="${cx}" cy="${fmt(g.bottom + 3)}" rx="${fmt(hw * 0.66)}" ry="${fmt(h * 0.44)}" fill="${pat}"/><ellipse cx="${cx}" cy="${fmt(g.bottom + 4)}" rx="${fmt(hw * 0.46)}" ry="${fmt(h * 0.29)}" fill="#ffffff" opacity=".28"/>`;
    case 'spots': {
      const spots = [
        [cx - hw * 0.55, g.top + h * 0.24, 5.2],
        [cx + hw * 0.62, g.top + h * 0.34, 4.2],
        [cx - hw * 0.74, g.top + h * 0.72, 5.8],
        [cx + hw * 0.58, g.top + h * 0.82, 4.8],
        [cx + hw * 0.16, g.top + h * 0.13, 3.6],
        [cx - hw * 0.34, g.top + h * 0.52, 3.2],
      ];
      const jitter = (ch.h % 5) * 0.4;
      return spots
        .map(([x, y, r], i) => `<circle cx="${fmt(x + (i % 2 ? jitter : -jitter))}" cy="${fmt(y)}" r="${fmt(r)}" fill="${pat}" opacity=".92"/>`)
        .join('');
    }
    case 'stripes':
      return [0.26, 0.46, 0.66, 0.86]
        .map((f) => {
          const y = g.top + h * f;
          return `<path d="M${fmt(cx - hw - 4)} ${fmt(y)} Q${cx} ${fmt(y + 4.5)} ${fmt(cx + hw + 4)} ${fmt(y)}" fill="none" stroke="${pat}" stroke-width="5" stroke-linecap="round" opacity=".9"/>`;
        })
        .join('');
    case 'patch': {
      const right = ch.h % 2 === 0;
      const px = cx + (right ? 1 : -1) * hw * 0.42;
      const py = g.top + h * 0.34;
      return `<circle cx="${fmt(px)}" cy="${fmt(py)}" r="${fmt(hw * 0.5)}" fill="${pat}" opacity=".95"/><circle cx="${fmt(cx - (right ? 1 : -1) * hw * 0.5)}" cy="${fmt(g.top + h * 0.78)}" r="${fmt(hw * 0.2)}" fill="${pat}" opacity=".85"/>`;
    }
    case 'stars': {
      const spots = [
        [cx - hw * 0.56, g.top + h * 0.28, 4.8],
        [cx + hw * 0.56, g.top + h * 0.42, 5.6],
        [cx - hw * 0.38, g.top + h * 0.76, 4.2],
        [cx + hw * 0.46, g.top + h * 0.84, 4.6],
        [cx + hw * 0.08, g.top + h * 0.16, 3.6],
      ];
      return spots
        .map(([x, y, r], i) => `<path d="${starPath(x, y, r, r * 0.45, 5, -Math.PI / 2 + i * 0.5)}" fill="${pat}" opacity=".94"/>`)
        .join('');
    }
    default:
      return '';
  }
}


/* ---- headwear ---- */

/* ---- collectible headwear, character hair and full-face masks ---- */

const HAIR_ART = {
  gojohair: { color: '#f4f6ff', shade: '#c3c9e6', style: 'spiky', spikes: 7 },
  narutohair: { color: '#ffe066', shade: '#d9a520', style: 'spiky', spikes: 7, headband: '#2f5fb3' },
  gokuhair: { color: '#1e1e28', shade: '#3a3a4c', style: 'spiky', spikes: 8 },
  zorohair: { color: '#5fbf6b', shade: '#2f7d45', style: 'spiky', spikes: 4, earrings: true },
  tanjirohair: { color: '#8f2d33', shade: '#5a171d', style: 'spiky', spikes: 5, hanafuda: true },
  nezukohair: { color: '#241c24', shade: '#4a3328', style: 'long', long: true, tips: '#ff8a3d', ribbon: '#ff7aa8' },
  zenitsuhair: { color: '#ffcf4a', shade: '#e08a1f', style: 'spiky', spikes: 7 },
  levihair: { color: '#1b1b22', shade: '#3b3b48', style: 'parted', fringe: 'side' },
  erenhair: { color: '#6b452f', shade: '#3f2618', style: 'parted', bun: true, fringe: 'side' },
  ichigohair: { color: '#ff8a2b', shade: '#c9520e', style: 'spiky', spikes: 8 },
  sailorhair: { color: '#ffe27a', shade: '#e0aa1f', style: 'odango', long: true, twinTails: true, tiara: true, buns: true },
  anyahair: { color: '#ffb3c7', shade: '#d97a9a', style: 'bob', cones: true },
  frierenhair: { color: '#f4f2ff', shade: '#c8c2e6', style: 'bob', twinTails: true, elfEars: true, circlet: true },
  lighthair: { color: '#9b6a45', shade: '#5f3d24', style: 'parted', fringe: 'side' },
  strangehair: { color: '#2a2a33', shade: '#555566', style: 'parted', temples: true },
  blackwidowhair: { color: '#c0392b', shade: '#7a1f16', style: 'bob' },
  hawkeyehair: { color: '#b9925a', shade: '#7a5a2a', style: 'spiky', spikes: 3 },
  scarletcrown: { color: '#8a3a2a', shade: '#5a2218', style: 'long', long: true, crown: true },
  hulkhair: { color: '#1c1c22', shade: '#3a3a48', style: 'spiky', spikes: 4 },
};

const MASK_TOPS = new Set(['spideymask', 'deadpoolmask', 'symbiotemask', 'ironmanhelm', 'starlordhelm', 'wolverinemask', 'pantherhelm', 'foxmask']);

function renderHairBack(art, ch) {
  if (!art) return '';
  const g = ch.geo, cx = ch.cx, ty = g.top, hw = g.halfW, out = [];
  const longBottom = g.bottom - 2;
  if (art.long) {
    const d = `M${fmt(cx - hw * 0.98)} ${fmt(ty + 4)} Q${fmt(cx - hw * 1.2)} ${fmt(g.eyeY + 10)} ${fmt(cx - hw * 1.06)} ${fmt(longBottom)} L${fmt(cx + hw * 1.06)} ${fmt(longBottom)} Q${fmt(cx + hw * 1.2)} ${fmt(g.eyeY + 10)} ${fmt(cx + hw * 0.98)} ${fmt(ty + 4)} Z`;
    out.push(`<path d="${d}" fill="${art.color}" stroke="${art.shade}" stroke-width="1.4"/>`);
    if (art.tips) {
      const td = `M${fmt(cx - hw * 1.06)} ${fmt(longBottom - 22)} Q${fmt(cx - hw)} ${fmt(longBottom - 6)} ${fmt(cx - hw * 0.9)} ${fmt(longBottom)} L${fmt(cx + hw * 0.9)} ${fmt(longBottom)} Q${fmt(cx + hw)} ${fmt(longBottom - 6)} ${fmt(cx + hw * 1.06)} ${fmt(longBottom - 22)} L${fmt(cx + hw * 0.82)} ${fmt(longBottom - 4)} L${fmt(cx - hw * 0.82)} ${fmt(longBottom - 4)} Z`;
      out.push(`<path d="${td}" fill="${art.tips}" opacity=".92"/>`);
    }
  }
  if (art.twinTails) {
    for (const s of [-1, 1]) {
      const d = `M${fmt(cx + s * hw * 0.55)} ${fmt(ty + 1)} Q${fmt(cx + s * (hw + 15))} ${fmt(ty + 18)} ${fmt(cx + s * (hw + 12))} ${fmt(longBottom - 14)} Q${fmt(cx + s * (hw + 4))} ${fmt(longBottom)} ${fmt(cx + s * hw * 0.72)} ${fmt(longBottom - 12)} Q${fmt(cx + s * (hw + 3))} ${fmt(g.eyeY + 18)} ${fmt(cx + s * hw * 0.4)} ${fmt(ty + 22)} Z`;
      out.push(`<path d="${d}" fill="${art.color}" stroke="${art.shade}" stroke-width="1.3"/>`);
    }
  }
  if (art.bun) out.push(`<circle cx="${fmt(cx)}" cy="${fmt(ty - 9)}" r="8" fill="${art.color}" stroke="${art.shade}" stroke-width="1.3"/>`);
  return out.join('');
}

function renderHairFront(art, look, ch) {
  const g = ch.geo, cx = ch.cx, ty = g.top, hw = g.halfW * 0.94, out = [];
  const col = art.color, sh = art.shade;
  if (art.style === 'bob' || art.long) {
    for (const s of [-1, 1]) {
      out.push(`<path d="M${fmt(cx + s * (hw - 1))} ${fmt(ty + 4)} Q${fmt(cx + s * (hw + 6))} ${fmt(ty + 18)} ${fmt(cx + s * (hw + 1))} ${fmt(g.eyeY + 10)} L${fmt(cx + s * (hw - 9))} ${fmt(g.eyeY + 8)} Q${fmt(cx + s * (hw - 6))} ${fmt(ty + 16)} ${fmt(cx + s * (hw - 12))} ${fmt(ty + 6)} Z" fill="${col}" stroke="${sh}" stroke-width="1.2"/>`);
    }
  }
  const spikes = art.spikes || 0;
  for (let i = 0; i < spikes; i++) {
    const t = spikes === 1 ? 0.5 : i / (spikes - 1);
    const x = cx - hw * 0.84 + t * hw * 1.68;
    const dir = t < 0.5 ? -1 : 1;
    const tipX = x + dir * (5 + ((i * 3) % 3) * 2.2);
    const tipY = ty - 13 - ((i * 7) % 9);
    const w = 7.2;
    out.push(`<path d="M${fmt(x - w)} ${fmt(ty + 2)} L${fmt(tipX)} ${fmt(tipY)} L${fmt(x + w)} ${fmt(ty + 2)} Z" fill="${col}" stroke="${sh}" stroke-width="1.2" stroke-linejoin="round"/>`);
  }
  out.push(`<path d="M${fmt(cx - hw)} ${fmt(ty + 10)} Q${fmt(cx - hw)} ${fmt(ty - 8)} ${fmt(cx)} ${fmt(ty - 8)} Q${fmt(cx + hw)} ${fmt(ty - 8)} ${fmt(cx + hw)} ${fmt(ty + 10)} Q${fmt(cx)} ${fmt(ty + 2)} ${fmt(cx - hw)} ${fmt(ty + 10)} Z" fill="${col}" stroke="${sh}" stroke-width="1.4" stroke-linejoin="round"/>`);
  if (art.style === 'parted' || art.fringe === 'side') {
    out.push(`<path d="M${fmt(cx - hw + 1)} ${fmt(ty + 8)} Q${fmt(cx - hw * 0.3)} ${fmt(ty + 12)} ${fmt(cx + hw * 0.9)} ${fmt(ty + 3)} Q${fmt(cx + hw * 0.6)} ${fmt(ty + 15)} ${fmt(cx + hw * 0.08)} ${fmt(ty + 13)} Q${fmt(cx - hw * 0.5)} ${fmt(ty + 16)} ${fmt(cx - hw + 1)} ${fmt(ty + 8)} Z" fill="${col}" stroke="${sh}" stroke-width="1.1"/>`);
  } else if (art.style === 'spiky') {
    const pts = [-0.96, -0.66, -0.38, -0.08, 0.22, 0.52, 0.8, 0.98];
    let d = `M${fmt(cx + pts[0] * hw)} ${fmt(ty + 5)}`;
    for (let i = 1; i < pts.length; i++) d += ` L${fmt(cx + pts[i] * hw)} ${fmt(ty + (i % 2 ? 15 : 9))}`;
    d += ` L${fmt(cx + hw)} ${fmt(ty + 1)} L${fmt(cx - hw)} ${fmt(ty + 1)} Z`;
    out.push(`<path d="${d}" fill="${col}" stroke="${sh}" stroke-width="1.2" stroke-linejoin="round"/>`);
  } else if (art.style === 'bob') {
    out.push(`<path d="M${fmt(cx - hw + 1)} ${fmt(ty + 4)} Q${fmt(cx)} ${fmt(ty + 11)} ${fmt(cx + hw - 1)} ${fmt(ty + 4)} L${fmt(cx + hw - 2)} ${fmt(ty + 13)} Q${fmt(cx)} ${fmt(ty + 16)} ${fmt(cx - hw + 2)} ${fmt(ty + 13)} Z" fill="${col}" stroke="${sh}" stroke-width="1.1"/>`);
  }
  if (art.headband) {
    out.push(`<path d="M${fmt(cx - hw)} ${fmt(ty + 7)} Q${fmt(cx)} ${fmt(ty + 11)} ${fmt(cx + hw)} ${fmt(ty + 7)} L${fmt(cx + hw)} ${fmt(ty + 12)} Q${fmt(cx)} ${fmt(ty + 16)} ${fmt(cx - hw)} ${fmt(ty + 12)} Z" fill="${art.headband}" stroke="#17356b" stroke-width="1.1"/>`);
    out.push(`<rect x="${fmt(cx - 9)}" y="${fmt(ty + 7.5)}" width="18" height="7" rx="2" fill="#c9d2dc" stroke="#6c7a8a" stroke-width="1"/><path d="M${fmt(cx - 2)} ${fmt(ty + 13)} Q${fmt(cx - 3)} ${fmt(ty + 8.5)} ${fmt(cx + 2)} ${fmt(ty + 9)} Q${fmt(cx + 5)} ${fmt(ty + 11)} ${fmt(cx + 2)} ${fmt(ty + 13)}" fill="none" stroke="#4b5a6b" stroke-width="1.1"/>`);
  }
  if (art.buns) {
    for (const s of [-1, 1]) {
      out.push(`<circle cx="${fmt(cx + s * hw * 0.74)}" cy="${fmt(ty - 6)}" r="8.2" fill="${col}" stroke="${sh}" stroke-width="1.3"/><path d="M${fmt(cx + s * hw * 0.74 - 3.4)} ${fmt(ty - 7)} Q${fmt(cx + s * hw * 0.74)} ${fmt(ty - 11)} ${fmt(cx + s * hw * 0.74 + 3.4)} ${fmt(ty - 7)}" fill="none" stroke="${sh}" stroke-width="1" opacity=".7"/>`);
    }
  }
  if (art.tiara) out.push(`<path d="M${fmt(cx - hw * 0.7)} ${fmt(ty + 6)} Q${fmt(cx)} ${fmt(ty + 10)} ${fmt(cx + hw * 0.7)} ${fmt(ty + 6)}" fill="none" stroke="#ffd75e" stroke-width="2.6" stroke-linecap="round"/><path d="${starPath(cx, ty + 8, 3.2, 1.4, 5)}" fill="#ff3d6e"/><circle cx="${fmt(cx)}" cy="${fmt(ty + 8)}" r="1.5" fill="#fff3b0"/>`);
  if (art.circlet) out.push(`<path d="M${fmt(cx - hw * 0.68)} ${fmt(ty + 7)} Q${fmt(cx)} ${fmt(ty + 10)} ${fmt(cx + hw * 0.68)} ${fmt(ty + 7)}" fill="none" stroke="#ffd75e" stroke-width="1.8" stroke-linecap="round"/>`);
  if (art.ribbon) out.push(`<g transform="translate(${fmt(cx + hw * 0.62)} ${fmt(ty + 1)})"><ellipse cx="-5" cy="0" rx="5" ry="3.4" fill="${art.ribbon}" stroke="#c94a7c" stroke-width="1"/><ellipse cx="5" cy="0" rx="5" ry="3.4" fill="${art.ribbon}" stroke="#c94a7c" stroke-width="1"/><circle cx="0" cy="0" r="2.2" fill="#ffd0e0" stroke="#c94a7c" stroke-width="1"/></g>`);
  if (art.hanafuda) {
    for (const s of [-1, 1]) {
      const ex = cx + s * (hw + 1.5), ey = g.eyeY + 2;
      out.push(`<rect x="${fmt(ex - 4)}" y="${fmt(ey - 6)}" width="8" height="12" rx="2" fill="#fff8ee" stroke="#d0a25e" stroke-width="1"/><circle cx="${fmt(ex)}" cy="${fmt(ey)}" r="2.6" fill="#e03a3a"/>`);
    }
  }
  if (art.earrings) for (let i = 0; i < 3; i++) out.push(`<circle cx="${fmt(cx - hw - 1)}" cy="${fmt(g.eyeY + 1 + i * 3.2)}" r="1.5" fill="#ffd75e" stroke="#c98f12" stroke-width=".6"/>`);
  if (art.elfEars) {
    for (const s of [-1, 1]) out.push(`<path d="M${fmt(cx + s * (hw + 1))} ${fmt(g.eyeY - 4)} L${fmt(cx + s * (hw + 12))} ${fmt(g.eyeY - 10)} L${fmt(cx + s * (hw + 2))} ${fmt(g.eyeY + 3)} Z" fill="${ch.body}" stroke="${ch.bodyShade}" stroke-width="1.1" stroke-linejoin="round"/>`);
  }
  if (art.cones) {
    for (const s of [-1, 1]) out.push(`<path d="M${fmt(cx + s * hw * 0.56 - 3.6)} ${fmt(ty - 5)} L${fmt(cx + s * hw * 0.56)} ${fmt(ty - 20)} L${fmt(cx + s * hw * 0.56 + 3.6)} ${fmt(ty - 5)} Z" fill="#1c1c24" stroke="#3a3a4a" stroke-width="1"/>`);
  }
  if (art.temples) for (const s of [-1, 1]) out.push(`<path d="M${fmt(cx + s * hw * 0.86)} ${fmt(ty + 2)} Q${fmt(cx + s * hw * 0.78)} ${fmt(ty + 9)} ${fmt(cx + s * hw * 0.9)} ${fmt(ty + 13)}" fill="none" stroke="#c9ccd8" stroke-width="2.2" stroke-linecap="round"/>`);
  if (art.crown) out.push(`<path d="M${fmt(cx - 13)} ${fmt(ty - 3)} L${fmt(cx - 14)} ${fmt(ty - 15)} L${fmt(cx - 6)} ${fmt(ty - 8)} L${fmt(cx)} ${fmt(ty - 18)} L${fmt(cx + 6)} ${fmt(ty - 8)} L${fmt(cx + 14)} ${fmt(ty - 15)} L${fmt(cx + 13)} ${fmt(ty - 3)} Z" fill="#d92b2b" stroke="#ffd75e" stroke-width="1.6" stroke-linejoin="round"/><circle cx="${fmt(cx)}" cy="${fmt(ty - 8)}" r="2.2" fill="#ffe27a" stroke="#a11d1d" stroke-width=".8"/>`);
  return out.join('');
}

function renderCollectibleTopFront(look, ch) {
  if (HAIR_ART[look.top]) return renderHairFront(HAIR_ART[look.top], look, ch);
  if (MASK_TOPS.has(look.top)) return '';
  const g = ch.geo, cx = ch.cx, ty = g.top, hw = g.halfW * 0.94;
  const by = ty + 3;
  const out = [];
  const capDome = (fill, stroke, extra = '') => `<g><path d="M${fmt(cx - hw)} ${fmt(ty + 6)} Q${fmt(cx - hw)} ${fmt(ty - 11)} ${fmt(cx)} ${fmt(ty - 11)} Q${fmt(cx + hw)} ${fmt(ty - 11)} ${fmt(cx + hw)} ${fmt(ty + 6)} Q${fmt(cx)} ${fmt(ty + 9)} ${fmt(cx - hw)} ${fmt(ty + 6)} Z" fill="${fill}" stroke="${stroke}" stroke-width="1.3" stroke-linejoin="round"/>${extra}</g>`;
  switch (look.top) {
    case 'redcap':
    case 'bluecap': {
      const c = look.top === 'redcap' ? '#d93a3a' : '#3a6bd9';
      const d = look.top === 'redcap' ? '#8f1c1c' : '#1f3f8f';
      out.push(capDome(c, d, `<path d="M${fmt(cx + 2)} ${fmt(ty + 4)} Q${fmt(cx + hw + 7)} ${fmt(ty + 3)} ${fmt(cx + hw + 10)} ${fmt(ty + 9)} Q${fmt(cx + hw * 0.5)} ${fmt(ty + 12)} ${fmt(cx + 2)} ${fmt(ty + 7)} Z" fill="${d}" stroke="${d}" stroke-width="1"/><circle cx="${cx}" cy="${fmt(ty - 11)}" r="2.4" fill="${c}" stroke="${d}" stroke-width="1"/>`));
      break;
    }
    case 'bucket':
      out.push(`<g><ellipse cx="${cx}" cy="${fmt(ty + 5)}" rx="${fmt(hw + 9)}" ry="6" fill="#b79f6a" stroke="#7d6938" stroke-width="1.3"/><path d="M${fmt(cx - hw * 0.8)} ${fmt(ty + 4)} Q${fmt(cx - hw * 0.7)} ${fmt(ty - 12)} ${cx} ${fmt(ty - 12)} Q${fmt(cx + hw * 0.7)} ${fmt(ty - 12)} ${fmt(cx + hw * 0.8)} ${fmt(ty + 4)} Z" fill="#d6c28f" stroke="#7d6938" stroke-width="1.3"/><path d="M${fmt(cx - hw * 0.82)} ${fmt(ty + 1)} Q${cx} ${fmt(ty + 4)} ${fmt(cx + hw * 0.82)} ${fmt(ty + 1)}" fill="none" stroke="#8b6b3e" stroke-width="2.2"/></g>`);
      break;
    case 'bandana':
      out.push(`<g><path d="M${fmt(cx - hw)} ${fmt(ty + 5)} Q${cx} ${fmt(ty + 9)} ${fmt(cx + hw)} ${fmt(ty + 5)} L${fmt(cx + hw)} ${fmt(ty + 11)} Q${cx} ${fmt(ty + 15)} ${fmt(cx - hw)} ${fmt(ty + 11)} Z" fill="#c0392b" stroke="#7a1f16" stroke-width="1.2"/><path d="M${fmt(cx + hw - 1)} ${fmt(ty + 8)} L${fmt(cx + hw + 9)} ${fmt(ty + 4)} L${fmt(cx + hw + 6)} ${fmt(ty + 11)} Z M${fmt(cx + hw - 1)} ${fmt(ty + 9)} L${fmt(cx + hw + 8)} ${fmt(ty + 14)} L${fmt(cx + hw + 3)} ${fmt(ty + 15)} Z" fill="#c0392b" stroke="#7a1f16" stroke-width="1.1"/><circle cx="${fmt(cx + hw - 1)}" cy="${fmt(ty + 8.5)}" r="2.2" fill="#e05a4b"/></g>`);
      break;
    case 'flowercrown': {
      const cols = ['#ff8fb8', '#ffe27a', '#fff8ee', '#b48cff', '#ff9a4a'];
      let flowers = '';
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const fx = cx - hw * 0.82 + t * hw * 1.64;
        const fy = ty + 3 - Math.sin(t * Math.PI) * 5;
        flowers += `<g transform="translate(${fmt(fx)} ${fmt(fy)})"><circle cx="-3.4" cy="0" r="3.2" fill="${cols[i]}"/><circle cx="3.4" cy="0" r="3.2" fill="${cols[i]}"/><circle cx="0" cy="-3.4" r="3.2" fill="${cols[i]}"/><circle cx="0" cy="3.2" r="3.2" fill="${cols[i]}"/><circle cx="0" cy="0" r="2.4" fill="#ffd75e"/></g>`;
      }
      out.push(`<g>${flowers}</g>`);
      break;
    }
    case 'propeller':
      out.push(capDome('#e05a4b', '#8f2a20', `<path d="M${cx} ${fmt(ty - 11)} V${fmt(ty - 19)}" stroke="#6c7a8a" stroke-width="2"/><ellipse cx="${fmt(cx - 7)}" cy="${fmt(ty - 20)}" rx="8" ry="2.6" fill="#4aa8ff" stroke="#1f5fa8" stroke-width="1" transform="rotate(-12 ${fmt(cx - 7)} ${fmt(ty - 20)})"/><ellipse cx="${fmt(cx + 7)}" cy="${fmt(ty - 20)}" rx="8" ry="2.6" fill="#ffd24a" stroke="#a87512" stroke-width="1" transform="rotate(12 ${fmt(cx + 7)} ${fmt(ty - 20)})"/><circle cx="${cx}" cy="${fmt(ty - 19)}" r="2" fill="#fff3b0"/><rect x="${fmt(cx - hw)}" y="${fmt(ty + 2)}" width="${fmt(hw * 2)}" height="4.5" rx="2.2" fill="#ffd24a" opacity=".85"/>`));
      break;
    case 'beret':
      out.push(`<g transform="rotate(-7 ${cx} ${fmt(ty + 2)})"><ellipse cx="${fmt(cx + 1)}" cy="${fmt(ty - 1)}" rx="${fmt(hw + 3)}" ry="11" fill="#b83a4b" stroke="#7a2030" stroke-width="1.3"/><path d="M${fmt(cx - hw * 0.7)} ${fmt(ty + 1)} Q${cx} ${fmt(ty + 7)} ${fmt(cx + hw * 0.75)} ${fmt(ty + 3)}" fill="none" stroke="#7a2030" stroke-width="1.6" opacity=".6"/><path d="M${fmt(cx + 3)} ${fmt(ty - 11)} q1 -5 5 -4" fill="none" stroke="#7a2030" stroke-width="2" stroke-linecap="round"/></g>`);
      break;
    case 'cowboy':
      out.push(`<g><path d="M${fmt(cx - hw - 8)} ${fmt(by)} Q${fmt(cx - hw - 4)} ${fmt(by - 5)} ${fmt(cx - hw + 1)} ${fmt(by - 1)} L${fmt(cx - hw * 0.62)} ${fmt(by - 14)} Q${cx} ${fmt(by - 19)} ${fmt(cx + hw * 0.62)} ${fmt(by - 14)} L${fmt(cx + hw - 1)} ${fmt(by - 1)} Q${fmt(cx + hw + 4)} ${fmt(by - 5)} ${fmt(cx + hw + 8)} ${fmt(by)} Q${cx} ${fmt(by + 8)} ${fmt(cx - hw - 8)} ${fmt(by)} Z" fill="#a9713d" stroke="#6b431f" stroke-width="1.3"/><path d="M${fmt(cx - hw * 0.62)} ${fmt(by - 8)} Q${cx} ${fmt(by - 5)} ${fmt(cx + hw * 0.62)} ${fmt(by - 8)}" fill="none" stroke="#5a3517" stroke-width="2.6"/><ellipse cx="${cx}" cy="${fmt(by - 14)}" rx="${fmt(hw * 0.5)}" ry="2.4" fill="#6b431f" opacity=".6"/></g>`);
      break;
    case 'ushanka':
      out.push(`<g>${capDome('#8a6a48', '#4f3822', `<rect x="${fmt(cx - hw)}" y="${fmt(ty - 3)}" width="${fmt(hw * 2)}" height="7" rx="3.5" fill="#c9b08a" stroke="#7d6444" stroke-width="1"/><rect x="${fmt(cx - hw - 2)}" y="${fmt(ty + 1)}" width="8" height="16" rx="4" fill="#a98a62" stroke="#4f3822" stroke-width="1.1"/><rect x="${fmt(cx + hw - 6)}" y="${fmt(ty + 1)}" width="8" height="16" rx="4" fill="#a98a62" stroke="#4f3822" stroke-width="1.1"/><circle cx="${cx}" cy="${fmt(ty - 5)}" r="3" fill="#c0392b" stroke="#7a1f16" stroke-width="1"/>`)}</g>`);
      break;
    case 'gradhat':
      out.push(`<g><path d="M${fmt(cx - hw * 0.78)} ${fmt(ty - 3)} L${cx} ${fmt(ty - 16)} L${fmt(cx + hw * 0.78)} ${fmt(ty - 3)} L${cx} ${fmt(ty + 4)} Z" fill="#23232d" stroke="#0d0d12" stroke-width="1.3" stroke-linejoin="round"/><path d="M${fmt(cx - hw * 0.56)} ${fmt(ty - 1)} V${fmt(ty + 8)} Q${cx} ${fmt(ty + 12)} ${fmt(cx + hw * 0.56)} ${fmt(ty + 8)} V${fmt(ty - 1)} Z" fill="#2f2f3b" stroke="#0d0d12" stroke-width="1.2"/><path d="M${fmt(cx + hw * 0.78)} ${fmt(ty - 3)} Q${fmt(cx + hw + 2)} ${fmt(ty + 2)} ${fmt(cx + hw + 4)} ${fmt(ty + 9)}" fill="none" stroke="#ffd24a" stroke-width="1.8" stroke-linecap="round"/><circle cx="${fmt(cx + hw * 0.78)}" cy="${fmt(ty - 3)}" r="2.2" fill="#ffd24a"/></g>`);
      break;
    case 'policecap':
      out.push(`<g>${capDome('#23365c', '#101b33', `<path d="M${fmt(cx - hw - 2)} ${fmt(ty + 4)} Q${cx} ${fmt(ty + 11)} ${fmt(cx + hw + 2)} ${fmt(ty + 4)} L${fmt(cx + hw + 2)} ${fmt(ty + 7)} Q${cx} ${fmt(ty + 14)} ${fmt(cx - hw - 2)} ${fmt(ty + 7)} Z" fill="#11141c"/><path d="M${fmt(cx - hw)} ${fmt(ty + 2)} H${fmt(cx + hw)}" stroke="#ffd24a" stroke-width="2.2"/><path d="${starPath(cx, ty - 4, 4.4, 2, 5)}" fill="#ffd24a" stroke="#a87512" stroke-width=".8"/>`)}</g>`);
      break;
    case 'chefhat':
      out.push(`<g><rect x="${fmt(cx - hw * 0.76)}" y="${fmt(ty - 3)}" width="${fmt(hw * 1.52)}" height="10" rx="2.5" fill="#f4f4f4" stroke="#b9b9c4" stroke-width="1.2"/><circle cx="${fmt(cx - hw * 0.5)}" cy="${fmt(ty - 6)}" r="8" fill="#fff" stroke="#b9b9c4" stroke-width="1.2"/><circle cx="${fmt(cx + hw * 0.5)}" cy="${fmt(ty - 6)}" r="8" fill="#fff" stroke="#b9b9c4" stroke-width="1.2"/><circle cx="${cx}" cy="${fmt(ty - 10)}" r="9.4" fill="#fff" stroke="#b9b9c4" stroke-width="1.2"/><path d="M${fmt(cx - hw * 0.6)} ${fmt(ty + 1)} H${fmt(cx + hw * 0.6)}" stroke="#d6d6e0" stroke-width="1.2"/></g>`);
      break;
    case 'trafficcone':
      out.push(`<g><path d="M${fmt(cx - hw * 0.7)} ${fmt(ty + 5)} L${cx} ${fmt(ty - 21)} L${fmt(cx + hw * 0.7)} ${fmt(ty + 5)} Z" fill="#ff7a1f" stroke="#b54a0c" stroke-width="1.3" stroke-linejoin="round"/><path d="M${fmt(cx - hw * 0.48)} ${fmt(ty - 6)} L${fmt(cx + hw * 0.48)} ${fmt(ty - 6)}" stroke="#fff" stroke-width="4"/><path d="M${fmt(cx - hw * 0.58)} ${fmt(ty + 1)} L${fmt(cx + hw * 0.58)} ${fmt(ty + 1)}" stroke="#fff" stroke-width="3"/><rect x="${fmt(cx - hw * 0.9)}" y="${fmt(ty + 4)}" width="${fmt(hw * 1.8)}" height="5" rx="2.5" fill="#e06310" stroke="#b54a0c" stroke-width="1"/></g>`);
      break;
    case 'firehelmet':
      out.push(`<g><path d="M${fmt(cx - hw)} ${fmt(ty + 5)} Q${fmt(cx - hw)} ${fmt(ty - 12)} ${cx} ${fmt(ty - 12)} Q${fmt(cx + hw)} ${fmt(ty - 12)} ${fmt(cx + hw)} ${fmt(ty + 5)} L${fmt(cx + hw + 5)} ${fmt(ty + 10)} Q${cx} ${fmt(ty + 8)} ${fmt(cx - hw)} ${fmt(ty + 5)} Z" fill="#c0392b" stroke="#7a1f16" stroke-width="1.3" stroke-linejoin="round"/><path d="M${fmt(cx - hw)} ${fmt(ty + 5)} H${fmt(cx + hw)}" stroke="#ffd24a" stroke-width="2.2"/><path d="M${cx - 5} ${fmt(ty - 2)} L${cx + 5} ${fmt(ty - 2)} L${cx + 4} ${fmt(ty + 6)} L${cx} ${fmt(ty + 8)} L${cx - 4} ${fmt(ty + 6)} Z" fill="#ffd24a" stroke="#a87512" stroke-width="1"/></g>`);
      break;
    case 'vikinghelm':
      out.push(`<g>${capDome('#aeb8c4', '#5c6878', `<path d="M${fmt(cx - hw)} ${fmt(ty - 2)} H${fmt(cx + hw)}" stroke="#6c7a8a" stroke-width="2.4"/>`)}<path d="M${fmt(cx - hw - 1)} ${fmt(ty - 3)} Q${fmt(cx - hw - 16)} ${fmt(ty - 6)} ${fmt(cx - hw - 12)} ${fmt(ty - 19)} Q${fmt(cx - hw - 2)} ${fmt(ty - 12)} ${fmt(cx - hw + 3)} ${fmt(ty - 5)} Z" fill="#f4e6c8" stroke="#b59a6a" stroke-width="1.2"/><path d="M${fmt(cx + hw + 1)} ${fmt(ty - 3)} Q${fmt(cx + hw + 16)} ${fmt(ty - 6)} ${fmt(cx + hw + 12)} ${fmt(ty - 19)} Q${fmt(cx + hw + 2)} ${fmt(ty - 12)} ${fmt(cx + hw - 3)} ${fmt(ty - 5)} Z" fill="#f4e6c8" stroke="#b59a6a" stroke-width="1.2"/></g>`);
      break;
    case 'knighthelm':
    case 'ironhelmet': {
      const c = look.top === 'ironhelmet' ? '#9aa6b8' : '#c9d4e2';
      out.push(`<g><path d="M${fmt(cx - hw)} ${fmt(ty + 8)} Q${fmt(cx - hw)} ${fmt(ty - 13)} ${cx} ${fmt(ty - 13)} Q${fmt(cx + hw)} ${fmt(ty - 13)} ${fmt(cx + hw)} ${fmt(ty + 8)} L${fmt(cx + hw + 1)} ${fmt(ty + 19)} L${fmt(cx + hw - 7)} ${fmt(ty + 19)} L${fmt(cx + hw - 8)} ${fmt(ty + 6)} L${fmt(cx - hw + 8)} ${fmt(ty + 6)} L${fmt(cx - hw + 7)} ${fmt(ty + 19)} L${fmt(cx - hw - 1)} ${fmt(ty + 19)} Z" fill="${c}" stroke="#5c6878" stroke-width="1.4" stroke-linejoin="round"/><rect x="${cx - 3}" y="${fmt(ty - 8)}" width="6" height="22" rx="2" fill="#aeb8c4" stroke="#5c6878" stroke-width="1.1"/><path d="M${fmt(cx - hw + 3)} ${fmt(ty - 1)} H${fmt(cx + hw - 3)}" stroke="#6c7a8a" stroke-width="1.6" opacity=".7"/><circle cx="${fmt(cx - hw + 6)}" cy="${fmt(ty + 11)}" r="1.4" fill="#5c6878"/><circle cx="${fmt(cx + hw - 6)}" cy="${fmt(ty + 11)}" r="1.4" fill="#5c6878"/></g>`);
      break;
    }
    case 'sombrero':
      out.push(`<g><ellipse cx="${cx}" cy="${fmt(ty + 3)}" rx="${fmt(hw + 13)}" ry="8.5" fill="#d9b36a" stroke="#8f6a2f" stroke-width="1.4"/><path d="M${fmt(cx - hw * 0.55)} ${fmt(ty + 2)} Q${fmt(cx - hw * 0.6)} ${fmt(ty - 17)} ${cx} ${fmt(ty - 17)} Q${fmt(cx + hw * 0.6)} ${fmt(ty - 17)} ${fmt(cx + hw * 0.55)} ${fmt(ty + 2)} Z" fill="#e8c987" stroke="#8f6a2f" stroke-width="1.3"/><path d="M${fmt(cx - hw * 0.57)} ${fmt(ty - 3)} L${fmt(cx - hw * 0.3)} ${fmt(ty - 8)} L${cx} ${fmt(ty - 3)} L${fmt(cx + hw * 0.3)} ${fmt(ty - 8)} L${fmt(cx + hw * 0.57)} ${fmt(ty - 3)}" fill="none" stroke="#c0392b" stroke-width="2.6" stroke-linejoin="round"/><ellipse cx="${cx}" cy="${fmt(ty + 4)}" rx="${fmt(hw + 13)}" ry="8.5" fill="none" stroke="#8f6a2f" stroke-width="1"/></g>`);
      break;
    case 'jester': {
      const c1 = '#d94a5a', c2 = '#4a6bd9';
      out.push(`<g><path d="M${fmt(cx - hw * 0.7)} ${fmt(ty + 3)} Q${fmt(cx - hw - 16)} ${fmt(ty - 2)} ${fmt(cx - hw - 12)} ${fmt(ty - 14)} Q${fmt(cx - hw - 2)} ${fmt(ty - 10)} ${fmt(cx - hw * 0.2)} ${fmt(ty - 8)} Z" fill="${c1}" stroke="#7a2030" stroke-width="1.2"/><path d="M${fmt(cx + hw * 0.7)} ${fmt(ty + 3)} Q${fmt(cx + hw + 16)} ${fmt(ty - 2)} ${fmt(cx + hw + 12)} ${fmt(ty - 14)} Q${fmt(cx + hw + 2)} ${fmt(ty - 10)} ${fmt(cx + hw * 0.2)} ${fmt(ty - 8)} Z" fill="${c2}" stroke="#1f3a8a" stroke-width="1.2"/><path d="M${fmt(cx - hw * 0.78)} ${fmt(ty + 4)} Q${cx} ${fmt(ty - 14)} ${fmt(cx + hw * 0.78)} ${fmt(ty + 4)} Q${cx} ${fmt(ty + 10)} ${fmt(cx - hw * 0.78)} ${fmt(ty + 4)} Z" fill="#ffd24a" stroke="#a87512" stroke-width="1.2"/><circle cx="${fmt(cx - hw - 12)}" cy="${fmt(ty - 15)}" r="3.4" fill="#ffd24a" stroke="#a87512" stroke-width="1"/><circle cx="${fmt(cx + hw + 12)}" cy="${fmt(ty - 15)}" r="3.4" fill="#ffd24a" stroke="#a87512" stroke-width="1"/><circle cx="${cx}" cy="${fmt(ty - 10)}" r="3.2" fill="#ff7a9a" stroke="#a87512" stroke-width="1"/></g>`);
      break;
    }
    case 'pot':
      out.push(`<g><path d="M${fmt(cx - hw - 2)} ${fmt(ty + 8)} Q${fmt(cx - hw - 2)} ${fmt(ty - 12)} ${cx} ${fmt(ty - 12)} Q${fmt(cx + hw + 2)} ${fmt(ty - 12)} ${fmt(cx + hw + 2)} ${fmt(ty + 8)} Z" fill="#6c7480" stroke="#3b414c" stroke-width="1.4"/><rect x="${fmt(cx - hw - 5)}" y="${fmt(ty + 6)}" width="${fmt(hw * 2 + 10)}" height="5" rx="2.5" fill="#8791a0" stroke="#3b414c" stroke-width="1.2"/><path d="M${fmt(cx - hw - 5)} ${fmt(ty + 3)} q-7 0 -6 5 M${fmt(cx + hw + 5)} ${fmt(ty + 3)} q7 0 6 5" fill="none" stroke="#3b414c" stroke-width="2.4" stroke-linecap="round"/><path d="M${fmt(cx - hw * 0.5)} ${fmt(ty - 8)} Q${fmt(cx - hw * 0.42)} ${fmt(ty - 2)} ${fmt(cx - hw * 0.55)} ${fmt(ty + 3)}" fill="none" stroke="#fff" stroke-width="2" opacity=".35" stroke-linecap="round"/></g>`);
      break;
    case 'samuraihelm':
      out.push(`<g><path d="M${fmt(cx - hw)} ${fmt(ty + 7)} Q${fmt(cx - hw)} ${fmt(ty - 12)} ${cx} ${fmt(ty - 12)} Q${fmt(cx + hw)} ${fmt(ty - 12)} ${fmt(cx + hw)} ${fmt(ty + 7)} Z" fill="#2b3242" stroke="#11151f" stroke-width="1.4"/><path d="M${fmt(cx - hw - 4)} ${fmt(ty + 4)} L${fmt(cx - hw - 10)} ${fmt(ty + 18)} L${fmt(cx - hw + 2)} ${fmt(ty + 12)} Z M${fmt(cx + hw + 4)} ${fmt(ty + 4)} L${fmt(cx + hw + 10)} ${fmt(ty + 18)} L${fmt(cx + hw - 2)} ${fmt(ty + 12)} Z" fill="#394358" stroke="#11151f" stroke-width="1.2"/><path d="M${fmt(cx - 13)} ${fmt(ty - 8)} Q${cx} ${fmt(ty - 22)} ${fmt(cx + 13)} ${fmt(ty - 8)} Q${cx} ${fmt(ty - 13)} ${fmt(cx - 13)} ${fmt(ty - 8)} Z" fill="none" stroke="#ffd24a" stroke-width="2.4" stroke-linejoin="round"/><path d="M${fmt(cx - hw + 3)} ${fmt(ty + 6)} Q${cx} ${fmt(ty + 10)} ${fmt(cx + hw - 3)} ${fmt(ty + 6)}" fill="none" stroke="#c0392b" stroke-width="2.2"/></g>`);
      break;
    case 'strawhat':
      out.push(`<g><ellipse cx="${cx}" cy="${fmt(ty + 4)}" rx="${fmt(hw + 11)}" ry="7.6" fill="#f0d27a" stroke="#b08a3a" stroke-width="1.4"/><path d="M${fmt(cx - hw * 0.66)} ${fmt(ty + 3)} Q${fmt(cx - hw * 0.72)} ${fmt(ty - 15)} ${cx} ${fmt(ty - 15)} Q${fmt(cx + hw * 0.72)} ${fmt(ty - 15)} ${fmt(cx + hw * 0.66)} ${fmt(ty + 3)} Z" fill="#f7dd8c" stroke="#b08a3a" stroke-width="1.3"/><path d="M${fmt(cx - hw * 0.68)} ${fmt(ty - 2)} Q${cx} ${fmt(ty + 2)} ${fmt(cx + hw * 0.68)} ${fmt(ty - 2)}" fill="none" stroke="#d93636" stroke-width="3.4"/><path d="M${fmt(cx - hw * 0.5)} ${fmt(ty - 9)} Q${cx} ${fmt(ty - 12)} ${fmt(cx + hw * 0.5)} ${fmt(ty - 9)}" fill="none" stroke="#c9a24a" stroke-width="1.1" opacity=".7"/></g>`);
      break;
    case 'leafband':
    case 'ninjaband': {
      const band = look.top === 'leafband' ? '#2a4a8a' : '#1c1c24';
      const stroke = look.top === 'leafband' ? '#142a55' : '#000';
      out.push(`<g><path d="M${fmt(cx - hw)} ${fmt(ty + 5)} Q${cx} ${fmt(ty + 10)} ${fmt(cx + hw)} ${fmt(ty + 5)} L${fmt(cx + hw)} ${fmt(ty + 12)} Q${cx} ${fmt(ty + 17)} ${fmt(cx - hw)} ${fmt(ty + 12)} Z" fill="${band}" stroke="${stroke}" stroke-width="1.2"/><path d="M${fmt(cx - hw - 2)} ${fmt(ty + 8)} L${fmt(cx - hw - 10)} ${fmt(ty + 6)} L${fmt(cx - hw - 6)} ${fmt(ty + 14)} Z" fill="${band}" stroke="${stroke}" stroke-width="1.1"/><rect x="${fmt(cx - 10)}" y="${fmt(ty + 5)}" width="20" height="8" rx="2.4" fill="#c9d2dc" stroke="#5c6878" stroke-width="1.1"/><path d="M${fmt(cx - 2.5)} ${fmt(ty + 11.5)} Q${fmt(cx - 3.5)} ${fmt(ty + 7)} ${fmt(cx + 2)} ${fmt(ty + 7.5)} Q${fmt(cx + 5.5)} ${fmt(ty + 9.5)} ${fmt(cx + 2.5)} ${fmt(ty + 11.5)}" fill="none" stroke="#39475a" stroke-width="1.2" stroke-linecap="round"/></g>`);
      break;
    }
    case 'saiyanhair':
      out.push(renderHairFront({ color: '#1e1e28', shade: '#3a3a4c', style: 'spiky', spikes: 8 }, look, ch));
      break;
    case 'lokicrown':
      out.push(renderHairFront({ color: '#1a1a24', shade: '#3c3c4c', style: 'parted', fringe: 'side' }, look, ch));
      out.push(`<g><path d="M${fmt(cx - 13)} ${fmt(ty + 3)} Q${fmt(cx - 16)} ${fmt(ty - 10)} ${fmt(cx - 22)} ${fmt(ty - 20)} Q${fmt(cx - 8)} ${fmt(ty - 14)} ${fmt(cx - 5)} ${fmt(ty - 6)} L${cx} ${fmt(ty - 22)} L${fmt(cx + 5)} ${fmt(ty - 6)} Q${fmt(cx + 8)} ${fmt(ty - 14)} ${fmt(cx + 22)} ${fmt(ty - 20)} Q${fmt(cx + 16)} ${fmt(ty - 10)} ${fmt(cx + 13)} ${fmt(ty + 3)} Z" fill="#d7a92c" stroke="#8f6a10" stroke-width="1.2" stroke-linejoin="round"/><path d="M${fmt(cx - 11)} ${fmt(ty - 0.5)} H${fmt(cx + 11)}" stroke="#fff3b0" stroke-width="1.4" opacity=".7"/><circle cx="${cx}" cy="${fmt(ty - 13)}" r="2.2" fill="#4fd48a" stroke="#8f6a10" stroke-width=".8"/></g>`);
      break;
    case 'thorhelm':
      out.push(`<g>${capDome('#b9c4d4', '#5c6878', `<path d="M${fmt(cx - hw)} ${fmt(ty + 2)} Q${cx} ${fmt(ty + 6)} ${fmt(cx + hw)} ${fmt(ty + 2)}" fill="none" stroke="#ffd75e" stroke-width="2"/><path d="M${fmt(cx - hw * 0.64)} ${fmt(ty - 3)} Q${fmt(cx - hw * 0.86)} ${fmt(ty - 16)} ${fmt(cx - hw * 0.5)} ${fmt(ty - 21)} Q${fmt(cx - hw * 0.24)} ${fmt(ty - 12)} ${fmt(cx - hw * 0.24)} ${fmt(ty - 5)} Z M${fmt(cx + hw * 0.64)} ${fmt(ty - 3)} Q${fmt(cx + hw * 0.86)} ${fmt(ty - 16)} ${fmt(cx + hw * 0.5)} ${fmt(ty - 21)} Q${fmt(cx + hw * 0.24)} ${fmt(ty - 12)} ${fmt(cx + hw * 0.24)} ${fmt(ty - 5)} Z" fill="#d9e2ee" stroke="#7c8a9c" stroke-width="1.1"/><circle cx="${cx}" cy="${fmt(ty - 2)}" r="2.2" fill="#ffd75e"/><path d="M${fmt(cx - 9)} ${fmt(ty - 8)} L${fmt(cx - 6)} ${fmt(ty - 3)} L${fmt(cx - 3)} ${fmt(ty - 8)} M${fmt(cx + 9)} ${fmt(ty - 8)} L${fmt(cx + 6)} ${fmt(ty - 3)} L${fmt(cx + 3)} ${fmt(ty - 8)}" fill="none" stroke="#7c8a9c" stroke-width="1.2"/>`)}</g>`);
      break;
    case 'capcowl':
      out.push(`<g><path d="M${fmt(cx - hw * 0.94)} ${fmt(ty + 6)} Q${fmt(cx - hw * 0.94)} ${fmt(ty - 8)} ${cx} ${fmt(ty - 8)} Q${fmt(cx + hw * 0.94)} ${fmt(ty - 8)} ${fmt(cx + hw * 0.94)} ${fmt(ty + 6)} Q${cx} ${fmt(ty + 1)} ${fmt(cx - hw * 0.94)} ${fmt(ty + 6)} Z" fill="#2f5fb3" stroke="#1a3a78" stroke-width="1.3"/><path d="M${fmt(cx - 4.4)} ${fmt(ty + 2)} L${cx} ${fmt(ty - 6)} L${fmt(cx + 4.4)} ${fmt(ty + 2)} M${fmt(cx - 2.6)} ${fmt(ty - 0.8)} H${fmt(cx + 2.6)}" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M${fmt(cx - hw * 0.8)} ${fmt(ty + 5)} Q${cx} ${fmt(ty + 2)} ${fmt(cx + hw * 0.8)} ${fmt(ty + 5)}" fill="none" stroke="#d92b2b" stroke-width="1.6" opacity=".9"/></g>`);
      break;
    case 'phoenix':
    case 'astro':
    case 'tophat':
    case 'pirate':
      break;
    case 'crown':
    default:
      break;
  }
  return out.join('');
}

/** Full-face masks render after the eyes/mouth so they cover the whole face. */
function renderFaceMasks(look, ch, id) {
  const top = look.top;
  if (!MASK_TOPS.has(top)) return '';
  const g = ch.geo, cx = ch.cx, ty = g.top, mw = g.halfW * 0.94;
  const lx = cx - g.eyeGap, rxc = cx + g.eyeGap, cy = g.eyeY;
  const mTop = ty - (top === 'pantherhelm' ? 12 : 2);
  const mBot = g.mouthY + 14;
  const facePath = `M${fmt(cx - mw)} ${fmt(ty + 13)} Q${fmt(cx - mw)} ${fmt(mTop)} ${cx} ${fmt(mTop)} Q${fmt(cx + mw)} ${fmt(mTop)} ${fmt(cx + mw)} ${fmt(ty + 13)} L${fmt(cx + mw * 0.86)} ${fmt(mBot - 8)} Q${cx} ${fmt(mBot + 6)} ${fmt(cx - mw * 0.86)} ${fmt(mBot - 8)} Z`;
  if (top === 'spideymask') {
    const wy = g.eyeY - 2;
    const webs = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      webs.push(`<path d="M${fmt(cx)} ${fmt(wy)} L${fmt(cx + Math.cos(a) * 50)} ${fmt(wy + Math.sin(a) * 54)}" stroke="#5a0b12" stroke-width="1" opacity=".9"/>`);
    }
    for (let r = 10; r <= 40; r += 10) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const rr = r * (i % 2 ? 1.07 : 0.94);
        pts.push(`${fmt(cx + Math.cos(a) * rr)} ${fmt(wy + Math.sin(a) * rr * 1.08)}`);
      }
      webs.push(`<path d="M${pts.join(' L')} Z" fill="none" stroke="#5a0b12" stroke-width=".9" opacity=".85"/>`);
    }
    const eye = (ex, rot) => `<g transform="rotate(${rot} ${fmt(ex)} ${fmt(cy)})"><path d="M${fmt(ex - 10.5)} ${fmt(cy + 1.8)} Q${fmt(ex - 6)} ${fmt(cy - 9)} ${fmt(ex + 7.5)} ${fmt(cy - 6.2)} Q${fmt(ex + 11)} ${fmt(cy - 0.5)} ${fmt(ex + 5.5)} ${fmt(cy + 6)} Q${fmt(ex - 3)} ${fmt(cy + 8.2)} ${fmt(ex - 10.5)} ${fmt(cy + 1.8)} Z" fill="#ffffff" stroke="#0e0e14" stroke-width="2.6" stroke-linejoin="round"/></g>`;
    return `<g class="m-face-mask"><clipPath id="${id}fm"><path d="${facePath}"/></clipPath><path d="${facePath}" fill="#d92b2b" stroke="#6e0d12" stroke-width="1.6"/><g clip-path="url(#${id}fm)">${webs.join('')}</g>${eye(lx, -20)}${eye(rxc, 20)}</g>`;
  }
  if (top === 'deadpoolmask') {
    return `<g class="m-face-mask"><path d="${facePath}" fill="#c92a2a" stroke="#6e1010" stroke-width="1.6"/><ellipse cx="${fmt(lx)}" cy="${fmt(cy)}" rx="11" ry="9" fill="#16161c" transform="rotate(-12 ${fmt(lx)} ${fmt(cy)})"/><ellipse cx="${fmt(rxc)}" cy="${fmt(cy)}" rx="11" ry="9" fill="#16161c" transform="rotate(12 ${fmt(rxc)} ${fmt(cy)})"/><ellipse cx="${fmt(lx)}" cy="${fmt(cy)}" rx="6.4" ry="4.4" fill="#fff" transform="rotate(-12 ${fmt(lx)} ${fmt(cy)})"/><ellipse cx="${fmt(rxc)}" cy="${fmt(cy)}" rx="6.4" ry="4.4" fill="#fff" transform="rotate(12 ${fmt(rxc)} ${fmt(cy)})"/><path d="M${fmt(cx - 12)} ${fmt(g.mouthY)} Q${cx} ${fmt(g.mouthY + 4)} ${fmt(cx + 12)} ${fmt(g.mouthY)}" fill="none" stroke="#16161c" stroke-width="2"/><path d="M${cx} ${fmt(mTop + 4)} V${fmt(mBot - 4)}" stroke="#16161c" stroke-width="1.1" opacity=".55"/></g>`;
  }
  if (top === 'symbiotemask') {
    return `<g class="m-face-mask"><path d="${facePath}" fill="#121218" stroke="#343442" stroke-width="1.6"/><path d="M${fmt(lx - 10)} ${fmt(cy - 2)} Q${fmt(lx + 2)} ${fmt(cy - 10)} ${fmt(lx + 11)} ${fmt(cy + 1)} Q${fmt(lx + 1)} ${fmt(cy + 10)} ${fmt(lx - 10)} ${fmt(cy - 2)} Z" fill="#fff"/><path d="M${fmt(rxc - 11)} ${fmt(cy + 1)} Q${fmt(rxc - 2)} ${fmt(cy - 10)} ${fmt(rxc + 10)} ${fmt(cy - 2)} Q${fmt(rxc + 1)} ${fmt(cy + 10)} ${fmt(rxc - 11)} ${fmt(cy + 1)} Z" fill="#fff"/><path d="M${fmt(cx - 15)} ${fmt(g.mouthY - 3)} Q${cx} ${fmt(g.mouthY + 4)} ${fmt(cx + 15)} ${fmt(g.mouthY - 3)} L${fmt(cx + 12)} ${fmt(g.mouthY + 10)} Q${cx} ${fmt(g.mouthY + 16)} ${fmt(cx - 12)} ${fmt(g.mouthY + 10)} Z" fill="#f4f4f8"/><path d="M${fmt(cx - 11)} ${fmt(g.mouthY + 1)} L${fmt(cx - 7)} ${fmt(g.mouthY + 8)} L${fmt(cx - 3)} ${fmt(g.mouthY + 2)} L${fmt(cx + 1)} ${fmt(g.mouthY + 9)} L${fmt(cx + 5)} ${fmt(g.mouthY + 2)} L${fmt(cx + 9)} ${fmt(g.mouthY + 8)} L${fmt(cx + 12)} ${fmt(g.mouthY)}" fill="none" stroke="#121218" stroke-width="1.4" stroke-linejoin="round"/></g>`;
  }
  if (top === 'ironmanhelm') {
    const shellW = g.halfW * 0.99;
    const shell = `M${fmt(cx - shellW)} ${fmt(ty + 14)} Q${fmt(cx - shellW)} ${fmt(ty - 8)} ${cx} ${fmt(ty - 8)} Q${fmt(cx + shellW)} ${fmt(ty - 8)} ${fmt(cx + shellW)} ${fmt(ty + 14)} L${fmt(cx + shellW * 0.78)} ${fmt(mBot - 4)} Q${cx} ${fmt(mBot + 6)} ${fmt(cx - shellW * 0.78)} ${fmt(mBot - 4)} Z`;
    return `<g class="m-face-mask"><path d="${shell}" fill="#c92025" stroke="#6e0f12" stroke-width="1.7"/><path d="M${fmt(cx - shellW * 0.7)} ${fmt(ty + 8)} Q${cx} ${fmt(ty + 1)} ${fmt(cx + shellW * 0.7)} ${fmt(ty + 8)} L${fmt(cx + shellW * 0.62)} ${fmt(g.mouthY + 8)} Q${cx} ${fmt(g.mouthY + 16)} ${fmt(cx - shellW * 0.62)} ${fmt(g.mouthY + 8)} Z" fill="#e8b93a" stroke="#9a6f10" stroke-width="1.4"/><path d="M${fmt(lx - 8)} ${fmt(cy)} Q${fmt(lx)} ${fmt(cy - 5)} ${fmt(lx + 8)} ${fmt(cy)} Q${fmt(lx)} ${fmt(cy + 4)} ${fmt(lx - 8)} ${fmt(cy)} Z" fill="#9ef7ff" stroke="#2f7f9a" stroke-width="1.2"/><path d="M${fmt(rxc - 8)} ${fmt(cy)} Q${fmt(rxc)} ${fmt(cy - 5)} ${fmt(rxc + 8)} ${fmt(cy)} Q${fmt(rxc)} ${fmt(cy + 4)} ${fmt(rxc - 8)} ${fmt(cy)} Z" fill="#9ef7ff" stroke="#2f7f9a" stroke-width="1.2"/><path d="M${fmt(cx - 9)} ${fmt(g.mouthY + 1)} H${fmt(cx + 9)}" stroke="#9a6f10" stroke-width="2" stroke-linecap="round"/><path d="M${fmt(cx - shellW * 0.6)} ${fmt(ty + 5)} Q${cx} ${fmt(ty - 1)} ${fmt(cx + shellW * 0.4)} ${fmt(ty + 2)}" fill="none" stroke="#fff" stroke-width="2.2" opacity=".3" stroke-linecap="round"/></g>`;
  }
  if (top === 'starlordhelm') {
    return `<g class="m-face-mask"><path d="${facePath}" fill="#7d8798" stroke="#3b4250" stroke-width="1.6"/><path d="M${fmt(cx - mw)} ${fmt(ty + 10)} H${fmt(cx + mw)}" stroke="#c92025" stroke-width="3"/><path d="M${fmt(cx - 12)} ${fmt(mTop)} Q${cx} ${fmt(mTop - 8)} ${fmt(cx + 12)} ${fmt(mTop)}" fill="#c92025" stroke="#6e0f12" stroke-width="1.2"/><path d="M${fmt(lx - 9)} ${fmt(cy)} Q${fmt(lx)} ${fmt(cy - 5)} ${fmt(lx + 9)} ${fmt(cy)} Q${fmt(lx)} ${fmt(cy + 4)} ${fmt(lx - 9)} ${fmt(cy)} Z" fill="#ff3b3b" stroke="#6e0f12" stroke-width="1.3"/><path d="M${fmt(rxc - 9)} ${fmt(cy)} Q${fmt(rxc)} ${fmt(cy - 5)} ${fmt(rxc + 9)} ${fmt(cy)} Q${fmt(rxc)} ${fmt(cy + 4)} ${fmt(rxc - 9)} ${fmt(cy)} Z" fill="#ff3b3b" stroke="#6e0f12" stroke-width="1.3"/><path d="M${fmt(cx - 12)} ${fmt(g.mouthY + 2)} H${fmt(cx + 12)} M${fmt(cx - 10)} ${fmt(g.mouthY + 6)} H${fmt(cx + 10)}" stroke="#3b4250" stroke-width="1.6" stroke-linecap="round"/></g>`;
  }
  if (top === 'wolverinemask') {
    return `<g class="m-face-mask"><path d="M${fmt(cx - mw * 0.9)} ${fmt(ty + 2)} L${fmt(cx - mw - 13)} ${fmt(ty - 16)} L${fmt(cx - mw * 0.5)} ${fmt(ty - 5)} Z" fill="#1c1c24"/><path d="M${fmt(cx + mw * 0.9)} ${fmt(ty + 2)} L${fmt(cx + mw + 13)} ${fmt(ty - 16)} L${fmt(cx + mw * 0.5)} ${fmt(ty - 5)} Z" fill="#1c1c24"/><path d="${facePath}" fill="#f2c53d" stroke="#8f6a10" stroke-width="1.6"/><path d="M${fmt(lx - 12)} ${fmt(cy)} Q${fmt(lx)} ${fmt(cy - 11)} ${fmt(lx + 11)} ${fmt(cy)} Q${fmt(lx)} ${fmt(cy + 9)} ${fmt(lx - 12)} ${fmt(cy)} Z" fill="#1c1c24"/><path d="M${fmt(rxc - 11)} ${fmt(cy)} Q${fmt(rxc)} ${fmt(cy - 11)} ${fmt(rxc + 12)} ${fmt(cy)} Q${fmt(rxc)} ${fmt(cy + 9)} ${fmt(rxc - 11)} ${fmt(cy)} Z" fill="#1c1c24"/><ellipse cx="${fmt(lx)}" cy="${fmt(cy)}" rx="5.8" ry="3.4" fill="#fff"/><ellipse cx="${fmt(rxc)}" cy="${fmt(cy)}" rx="5.8" ry="3.4" fill="#fff"/><path d="M${fmt(cx - 10)} ${fmt(g.mouthY + 2)} Q${cx} ${fmt(g.mouthY + 8)} ${fmt(cx + 10)} ${fmt(g.mouthY + 2)}" fill="none" stroke="#8f6a10" stroke-width="2"/></g>`;
  }
  if (top === 'pantherhelm') {
    return `<g class="m-face-mask"><path d="M${fmt(cx - mw * 0.66)} ${fmt(ty - 3)} L${fmt(cx - mw * 0.86)} ${fmt(ty - 21)} L${fmt(cx - mw * 0.34)} ${fmt(ty - 10)} Z" fill="#14141c" stroke="#3d2e63" stroke-width="1.2"/><path d="M${fmt(cx + mw * 0.66)} ${fmt(ty - 3)} L${fmt(cx + mw * 0.86)} ${fmt(ty - 21)} L${fmt(cx + mw * 0.34)} ${fmt(ty - 10)} Z" fill="#14141c" stroke="#3d2e63" stroke-width="1.2"/><path d="${facePath}" fill="#181820" stroke="#3d2e63" stroke-width="1.6"/><path d="M${fmt(cx - mw * 0.7)} ${fmt(ty + 8)} Q${cx} ${fmt(ty + 1)} ${fmt(cx + mw * 0.7)} ${fmt(ty + 8)}" fill="none" stroke="#6f5bb8" stroke-width="1.8" opacity=".8"/><path d="M${fmt(lx - 9)} ${fmt(cy)} Q${fmt(lx + 1)} ${fmt(cy - 6)} ${fmt(lx + 10)} ${fmt(cy + 1)} Q${fmt(lx + 1)} ${fmt(cy + 6)} ${fmt(lx - 9)} ${fmt(cy)} Z" fill="#fff"/><path d="M${fmt(rxc - 10)} ${fmt(cy + 1)} Q${fmt(rxc - 1)} ${fmt(cy - 6)} ${fmt(rxc + 9)} ${fmt(cy)} Q${fmt(rxc + 1)} ${fmt(cy + 6)} ${fmt(rxc - 10)} ${fmt(cy + 1)} Z" fill="#fff"/><path d="M${fmt(cx - 9)} ${fmt(g.mouthY + 2)} Q${cx} ${fmt(g.mouthY + 6)} ${fmt(cx + 9)} ${fmt(g.mouthY + 2)}" fill="none" stroke="#6f5bb8" stroke-width="1.8" stroke-linecap="round"/></g>`;
  }
  /* fox mask */
  return `<g class="m-face-mask"><path d="M${fmt(cx - mw * 0.62)} ${fmt(ty - 2)} L${fmt(cx - mw * 0.82)} ${fmt(ty - 19)} L${fmt(cx - mw * 0.3)} ${fmt(ty - 8)} Z" fill="#fff8ee" stroke="#d0a25e" stroke-width="1.3"/><path d="M${fmt(cx + mw * 0.62)} ${fmt(ty - 2)} L${fmt(cx + mw * 0.82)} ${fmt(ty - 19)} L${fmt(cx + mw * 0.3)} ${fmt(ty - 8)} Z" fill="#fff8ee" stroke="#d0a25e" stroke-width="1.3"/><path d="${facePath}" fill="#fff8ee" stroke="#d0a25e" stroke-width="1.5"/><path d="M${fmt(lx - 9)} ${fmt(cy - 1)} Q${fmt(lx)} ${fmt(cy - 5)} ${fmt(lx + 9)} ${fmt(cy + 2)} Q${fmt(lx)} ${fmt(cy + 4)} ${fmt(lx - 9)} ${fmt(cy - 1)} Z" fill="#2a1c1c"/><path d="M${fmt(rxc - 9)} ${fmt(cy + 2)} Q${fmt(rxc)} ${fmt(cy - 5)} ${fmt(rxc + 9)} ${fmt(cy - 1)} Q${fmt(rxc)} ${fmt(cy + 4)} ${fmt(rxc - 9)} ${fmt(cy + 2)} Z" fill="#2a1c1c"/><path d="M${cx} ${fmt(cy + 8)} l-4 5 h8 Z" fill="#e03a3a"/><path d="M${fmt(cx - 8)} ${fmt(g.mouthY + 2)} Q${cx} ${fmt(g.mouthY + 7)} ${fmt(cx + 8)} ${fmt(g.mouthY + 2)}" fill="none" stroke="#e03a3a" stroke-width="1.8" stroke-linecap="round"/><path d="M${fmt(lx)} ${fmt(cy - 7)} l4 -3 M${fmt(rxc)} ${fmt(cy - 7)} l-4 -3" stroke="#e03a3a" stroke-width="2" stroke-linecap="round"/></g>`;
}

function renderTopBehind(look, ch, id) {
  const g = ch.geo;
  const cx = ch.cx;
  const ty = g.top;
  const spread = Math.min(g.halfW * 0.46, 13);
  const out = [];
  switch (look.top) {
    case 'antennae': {
      const orbY = ty - 11;
      const leftAttach = cx - spread + 1;
      const rightAttach = cx + spread - 1;
      out.push(`<g class="m-ant">
        <path d="M${fmt(leftAttach)} ${fmt(ty + 5)} C${fmt(leftAttach - 1)} ${fmt(ty - 2)} ${fmt(leftAttach - 5)} ${fmt(ty - 6)} ${fmt(leftAttach - 8.5)} ${fmt(orbY)}" fill="none" stroke="${ch.bodyShade}" stroke-width="2.8" stroke-linecap="round"/>
        <path d="M${fmt(rightAttach)} ${fmt(ty + 5)} C${fmt(rightAttach + 1)} ${fmt(ty - 2)} ${fmt(rightAttach + 5)} ${fmt(ty - 6)} ${fmt(rightAttach + 8.5)} ${fmt(orbY)}" fill="none" stroke="${ch.bodyShade}" stroke-width="2.8" stroke-linecap="round"/>
        <circle cx="${fmt(leftAttach - 8.5)}" cy="${fmt(orbY)}" r="3.7" fill="${ch.bodyLight}" stroke="${ch.bodyShade}" stroke-width="1.3"/>
        <circle cx="${fmt(rightAttach + 8.5)}" cy="${fmt(orbY)}" r="3.7" fill="${ch.bodyLight}" stroke="${ch.bodyShade}" stroke-width="1.3"/>
        <circle class="m-orb" cx="${fmt(leftAttach - 9.6)}" cy="${fmt(orbY - 1.2)}" r="1.2" fill="#fff" opacity=".8"/>
        <circle class="m-orb" cx="${fmt(rightAttach + 7.4)}" cy="${fmt(orbY - 1.2)}" r="1.2" fill="#fff" opacity=".8"/>
      </g>`);
      break;
    }
    case 'cat': {
      for (const s of [-1, 1]) {
        const bxOuter = cx + s * (spread + 2);
        const bxInner = cx + s * (spread - 9);
        const apexX = cx + s * (spread + 1);
        const apexY = ty - 8;
        out.push(`<g>
          <path d="M${fmt(bxOuter)} ${fmt(ty + 6)} L${fmt(apexX)} ${fmt(apexY)} L${fmt(bxInner)} ${fmt(ty + 2.5)} Z" fill="url(#${id}g)" stroke="${ch.bodyShade}" stroke-width="1.3" stroke-linejoin="round"/>
          <path d="M${fmt(bxOuter - s * 3.6)} ${fmt(ty + 3.6)} L${fmt(apexX - s * 1.3)} ${fmt(apexY + 4)} L${fmt(bxInner + s * 2.2)} ${fmt(ty + 2.4)} Z" fill="#ffb6cf" opacity=".92"/>
        </g>`);
      }
      break;
    }
    case 'bunny': {
      for (const s of [-1, 1]) {
        const ex = cx + s * Math.min(8, spread * 0.65);
        const ey = ty - 8;
        out.push(`<g transform="rotate(${s * 11} ${fmt(ex)} ${fmt(ey)})">
          <ellipse cx="${fmt(ex)}" cy="${fmt(ey)}" rx="5.2" ry="15" fill="url(#${id}g)" stroke="${ch.bodyShade}" stroke-width="1.3"/>
          <ellipse cx="${fmt(ex)}" cy="${fmt(ey + 1)}" rx="2.6" ry="10.2" fill="#ffc0d6" opacity=".92"/>
        </g>`);
      }
      break;
    }
    case 'horns': {
      for (const s of [-1, 1]) {
        const bx = cx + s * (spread - 2);
        out.push(`<path d="M${fmt(bx - s * 3)} ${fmt(ty + 5)} Q${fmt(bx + s * 4)} ${fmt(ty - 1)} ${fmt(bx + s * 5.5)} ${fmt(ty - 9)} Q${fmt(bx + s * 8.5)} ${fmt(ty - 1)} ${fmt(bx + s * 6.5)} ${fmt(ty + 5)} Z" fill="#ffe8c8" stroke="#d6ae84" stroke-width="1.2" stroke-linejoin="round"/>`);
      }
      break;
    }
    case 'halo':
      out.push(`<g class="m-halo">
        <ellipse cx="${cx}" cy="${fmt(ty - 11)}" rx="14.5" ry="4.4" fill="#ffd75e" opacity=".24"/>
        <ellipse cx="${cx}" cy="${fmt(ty - 12)}" rx="13" ry="3.7" fill="none" stroke="#ffd75e" stroke-width="3"/>
        <ellipse cx="${cx}" cy="${fmt(ty - 12)}" rx="13" ry="3.7" fill="none" stroke="#fff4bd" stroke-width="1" opacity=".85"/>
      </g>`);
      break;
    case 'headphones': {
      const cupL = cx - g.eyeSide - 0.5;
      const cupR = cx + g.eyeSide + 0.5;
      const cupTop = g.eyeY - 8.5;
      out.push(`<path d="M${fmt(cupL)} ${fmt(cupTop + 1)} Q${fmt(cupL)} ${fmt(ty - 6)} ${cx} ${fmt(ty - 6)} Q${fmt(cupR)} ${fmt(ty - 6)} ${fmt(cupR)} ${fmt(cupTop + 1)}" fill="none" stroke="${ch.accentDark}" stroke-width="3.8" stroke-linecap="round"/>`);
      break;
    }
    case 'astro': {
      /* transparisteel bubble helmet that sits behind the face */
      const hy = g.eyeY;
      const hrx = Math.min(34, g.halfW + 6);
      const hry = hrx * 1.04;
      out.push(`<g class="m-helmet">
        <ellipse cx="${cx}" cy="${fmt(hy - 1)}" rx="${fmt(hrx)}" ry="${fmt(hry)}" fill="#dff4ff" opacity=".26" stroke="#9fd8ff" stroke-width="1.8"/>
        <ellipse cx="${fmt(cx - hrx * 0.36)}" cy="${fmt(hy - hry * 0.42)}" rx="${fmt(hrx * 0.24)}" ry="${fmt(hry * 0.14)}" fill="#fff" opacity=".5" transform="rotate(-28 ${fmt(cx - hrx * 0.36)} ${fmt(hy - hry * 0.42)})"/>
      </g>`);
      break;
    }
    case 'phoenix': {
      /* fiery wings behind the crown */
      const fy = ty + 1;
      out.push(`<g class="m-ant">
        <path d="M${cx - 16} ${fmt(fy)} Q${cx - 26} ${fmt(fy - 14)} ${cx - 13} ${fmt(fy - 19)} Q${cx - 12} ${fmt(fy - 9)} ${cx - 5} ${fmt(fy - 6)} Z" fill="#ff9a3d" opacity=".85"/>
        <path d="M${cx + 16} ${fmt(fy)} Q${cx + 26} ${fmt(fy - 14)} ${cx + 13} ${fmt(fy - 19)} Q${cx + 12} ${fmt(fy - 9)} ${cx + 5} ${fmt(fy - 6)} Z" fill="#ff9a3d" opacity=".85"/>
        <path d="M${cx} ${fmt(fy - 2)} Q${cx - 10} ${fmt(fy - 16)} ${cx} ${fmt(fy - 25)} Q${cx + 10} ${fmt(fy - 16)} ${cx} ${fmt(fy - 2)} Z" fill="#ffd75e" stroke="#f08a24" stroke-width="1.2"/>
      </g>`);
      break;
    }
    case 'lokicrown':
      out.push(renderHairBack({ color: '#1a1a24', shade: '#3c3c4c', style: 'parted' }, ch));
      break;
    default:
      out.push(renderHairBack(HAIR_ART[look.top], ch));
      break;
  }
  return out.join('');
}

function renderTopFront(look, ch, id) {
  const g = ch.geo;
  const cx = ch.cx;
  const ty = g.top;
  const spread = Math.min(g.halfW * 0.46, 13);
  const out = [];
  switch (look.top) {
    case 'sprout':
      out.push(`<g class="m-top-wiggle">
        <path d="M${cx} ${fmt(ty + 2)} Q${cx - 1.5} ${fmt(ty - 4)} ${cx} ${fmt(ty - 8)}" fill="none" stroke="#3a9d5c" stroke-width="2.6" stroke-linecap="round"/>
        <path d="M${cx} ${fmt(ty - 7)} C${cx - 11} ${fmt(ty - 13)} ${cx - 13} ${fmt(ty - 3)} ${cx - 1} ${fmt(ty - 3)} Z" fill="#6fe08e" stroke="#2f8f4f" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M${cx} ${fmt(ty - 8)} C${cx + 9} ${fmt(ty - 16)} ${cx + 14} ${fmt(ty - 5)} ${cx + 1} ${fmt(ty - 4)} Z" fill="#7ee89a" stroke="#2f8f4f" stroke-width="1.1" stroke-linejoin="round"/>
      </g>`);
      break;
    case 'crown':
      out.push(`<g>
        <path d="M${cx - 12} ${fmt(ty + 2)} L${cx - 13} ${fmt(ty - 9)} L${cx - 6} ${fmt(ty - 3)} L${cx} ${fmt(ty - 12)} L${cx + 6} ${fmt(ty - 3)} L${cx + 13} ${fmt(ty - 9)} L${cx + 12} ${fmt(ty + 2)} Z" fill="#ffcf4a" stroke="#c98f12" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M${cx - 12} ${fmt(ty + 0.5)} H${cx + 12}" stroke="#c98f12" stroke-width="1.2" opacity=".6"/>
        <circle cx="${cx - 6}" cy="${fmt(ty - 1.6)}" r="1.7" fill="#ff7aa8"/>
        <circle cx="${cx}" cy="${fmt(ty - 4.6)}" r="1.9" fill="#7cecff"/>
        <circle cx="${cx + 6}" cy="${fmt(ty - 1.6)}" r="1.7" fill="#ff7aa8"/>
        <circle cx="${cx - 13}" cy="${fmt(ty - 9.2)}" r="1.6" fill="#fff3b0"/>
        <circle cx="${cx}" cy="${fmt(ty - 12.2)}" r="1.8" fill="#fff3b0"/>
        <circle cx="${cx + 13}" cy="${fmt(ty - 9.2)}" r="1.6" fill="#fff3b0"/>
      </g>`);
      break;
    case 'cap':
      out.push(`<g>
        <path d="M${cx - 15} ${fmt(ty + 3)} Q${cx - 16} ${fmt(ty - 12)} ${cx} ${fmt(ty - 12)} Q${cx + 16} ${fmt(ty - 12)} ${cx + 15} ${fmt(ty + 3)} Z" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M${cx - 15} ${fmt(ty + 2.5)} Q${cx} ${fmt(ty + 0.5)} ${cx + 15} ${fmt(ty + 2.5)}" fill="none" stroke="${ch.accentDark}" stroke-width="1.2" opacity=".65"/>
        <path d="M${cx + 2} ${fmt(ty + 1.5)} Q${cx + 21} ${fmt(ty + 0.5)} ${cx + 24} ${fmt(ty + 6.5)} Q${cx + 12} ${fmt(ty + 9)} ${cx + 2} ${fmt(ty + 4.5)} Z" fill="${ch.accentDark}" stroke="${ch.accentDark}" stroke-width="1" stroke-linejoin="round"/>
        <path d="M${cx} ${fmt(ty - 12)} Q${cx - 4} ${fmt(ty - 4)} ${cx - 7} ${fmt(ty + 1.6)}" fill="none" stroke="${ch.accentDark}" stroke-width="1" opacity=".45"/>
        <path d="M${cx} ${fmt(ty - 12)} Q${cx + 4} ${fmt(ty - 4)} ${cx + 7} ${fmt(ty + 1.6)}" fill="none" stroke="${ch.accentDark}" stroke-width="1" opacity=".45"/>
        <circle cx="${cx}" cy="${fmt(ty - 12.2)}" r="2.6" fill="${ch.accentLight}" stroke="${ch.accentDark}" stroke-width="1.1"/>
      </g>`);
      break;
    case 'beanie':
      out.push(`<g>
        <path d="M${cx - 15} ${fmt(ty + 4)} Q${cx - 16} ${fmt(ty - 10)} ${cx} ${fmt(ty - 13)} Q${cx + 16} ${fmt(ty - 10)} ${cx + 15} ${fmt(ty + 4)} Z" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M${cx - 6} ${fmt(ty - 9.5)} Q${cx - 8} ${fmt(ty - 2)} ${cx - 8} ${fmt(ty + 2)} M${cx} ${fmt(ty - 11)} V${fmt(ty + 2)} M${cx + 6} ${fmt(ty - 9.5)} Q${cx + 8} ${fmt(ty - 2)} ${cx + 8} ${fmt(ty + 2)}" fill="none" stroke="${ch.accentDark}" stroke-width="1" opacity=".35"/>
        <rect x="${cx - 16}" y="${fmt(ty - 2.5)}" width="32" height="7" rx="3.5" fill="${ch.accentLight}" stroke="${ch.accentDark}" stroke-width="1.2"/>
        <path d="M${cx - 10} ${fmt(ty + 0.8)} v3 M${cx - 4} ${fmt(ty + 0.8)} v3 M${cx + 2} ${fmt(ty + 0.8)} v3 M${cx + 8} ${fmt(ty + 0.8)} v3" stroke="${ch.accentDark}" stroke-width="1" opacity=".3"/>
        <circle cx="${cx}" cy="${fmt(ty - 15)}" r="4.2" fill="${ch.accentLight}" stroke="${ch.accentDark}" stroke-width="1.2"/>
      </g>`);
      break;
    case 'party': {
      const apexY = ty + 2 - Math.min(22, Math.max(14, ty - 7));
      out.push(`<g>
        <path d="M${cx - 11} ${fmt(ty + 2)} L${fmt(cx + 2)} ${fmt(apexY)} L${cx + 11} ${fmt(ty + 2)} Z" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1.3" stroke-linejoin="round"/>
        <circle cx="${fmt(cx - 1.8)}" cy="${fmt(ty - 4)}" r="1.8" fill="#fff" opacity=".85"/>
        <circle cx="${fmt(cx + 3.8)}" cy="${fmt(ty - 8)}" r="1.6" fill="#fff" opacity=".8"/>
        <circle cx="${fmt(cx + 1.8)}" cy="${fmt(ty - 1.6)}" r="1.6" fill="#ffd75e"/>
        <circle cx="${fmt(cx - 5.6)}" cy="${fmt(ty - 0.2)}" r="1.4" fill="#fff" opacity=".75"/>
        <circle cx="${fmt(cx + 1.6)}" cy="${fmt(apexY - 1.2)}" r="3.1" fill="#fff3b0" stroke="${ch.accentDark}" stroke-width="1"/>
      </g>`);
      break;
    }
    case 'bow':
      out.push(`<g>
        <ellipse cx="${cx - 7}" cy="${fmt(ty - 3)}" rx="7.2" ry="4.6" transform="rotate(-20 ${cx - 7} ${fmt(ty - 3)})" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1.2"/>
        <ellipse cx="${cx + 7}" cy="${fmt(ty - 3)}" rx="7.2" ry="4.6" transform="rotate(20 ${cx + 7} ${fmt(ty - 3)})" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1.2"/>
        <path d="M${cx - 9} ${fmt(ty - 3.4)} Q${cx - 6} ${fmt(ty - 2.6)} ${cx - 3.4} ${fmt(ty - 2.4)} M${cx + 9} ${fmt(ty - 3.4)} Q${cx + 6} ${fmt(ty - 2.6)} ${cx + 3.4} ${fmt(ty - 2.4)}" fill="none" stroke="${ch.accentLight}" stroke-width="1.2" opacity=".7"/>
        <circle cx="${cx}" cy="${fmt(ty - 2.2)}" r="3.3" fill="${ch.accentLight}" stroke="${ch.accentDark}" stroke-width="1.2"/>
      </g>`);
      break;
    case 'flower': {
      const fx = cx + Math.min(spread - 1, 9);
      const fy = ty + 0.5;
      const petals = [];
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        petals.push(`<circle cx="${fmt(fx + Math.cos(a) * 4.3)}" cy="${fmt(fy + Math.sin(a) * 4.3)}" r="3.5" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1"/>`);
      }
      out.push(`<g class="m-top-wiggle">${petals.join('')}<circle cx="${fmt(fx)}" cy="${fmt(fy)}" r="2.9" fill="#ffd75e" stroke="#c98f12" stroke-width="1"/></g>`);
      break;
    }
    case 'headphones': {
      for (const s of [-1, 1]) {
        const x = cx + s * (g.eyeSide + 0.5);
        const y = g.eyeY - 8.4;
        out.push(`<g>
          <rect x="${fmt(x - 4.8)}" y="${fmt(y)}" width="9.6" height="16.8" rx="4.6" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1.3"/>
          <rect x="${fmt(x - 2.4)}" y="${fmt(y + 3)}" width="4.8" height="10.8" rx="2.4" fill="${ch.accentLight}" opacity=".55"/>
        </g>`);
      }
      break;
    }
    case 'wizard': {
      const apexY = ty + 2 - Math.min(30, Math.max(16, ty - 6));
      const starY = apexY + (ty + 2 - apexY) * 0.45;
      out.push(`<g>
        <ellipse cx="${cx}" cy="${fmt(ty + 3)}" rx="20" ry="5.2" fill="${ch.accentDark}" stroke="${ch.accentDark}" stroke-width="1"/>
        <path d="M${cx - 11} ${fmt(ty + 2)} Q${cx - 5} ${fmt(ty - 12)} ${fmt(cx + 2)} ${fmt(apexY)} Q${cx + 8} ${fmt(ty - 12)} ${cx + 11} ${fmt(ty + 2)} Z" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M${cx - 10.4} ${fmt(ty - 1.5)} Q${cx} ${fmt(ty + 0.8)} ${cx + 10.4} ${fmt(ty - 1.5)} L${cx + 11} ${fmt(ty + 2)} Q${cx} ${fmt(ty + 4)} ${cx - 11} ${fmt(ty + 2)} Z" fill="#ffd75e" opacity=".95"/>
        <path d="${starPath(cx - 1, starY, 3.4, 1.4, 5)}" fill="#fff3b0"/>
        <path d="${starPath(cx + 4.4, starY + 8, 2, 0.85, 5)}" fill="#fff3b0" opacity=".9"/>
      </g>`);
      break;
    }
    case 'tophat': {
      const by = ty + 3;
      out.push(`<g class="m-top-wiggle">
        <path d="M${cx - 17} ${fmt(by)} Q${cx} ${fmt(by - 4)} ${cx + 17} ${fmt(by)} Q${cx + 12} ${fmt(by + 4)} ${cx} ${fmt(by + 4)} Q${cx - 12} ${fmt(by + 4)} ${cx - 17} ${fmt(by)} Z" fill="#24212e" stroke="#0f0d16" stroke-width="1.2"/>
        <rect x="${cx - 11.5}" y="${fmt(by - 19)}" width="23" height="19" rx="2.5" fill="#2e2a3a" stroke="#0f0d16" stroke-width="1.3"/>
        <rect x="${cx - 11.5}" y="${fmt(by - 5.5)}" width="23" height="4.4" fill="${ch.accent}" stroke="${ch.accentDark}" stroke-width=".8"/>
        <rect x="${cx - 11.5}" y="${fmt(by - 19)}" width="23" height="2.2" fill="#fff" opacity=".12"/>
      </g>`);
      break;
    }
    case 'pirate': {
      const by = ty + 3;
      out.push(`<g class="m-top-wiggle">
        <path d="M${cx - 20} ${fmt(by + 1)} Q${cx - 16} ${fmt(by - 13)} ${cx - 4} ${fmt(by - 12)} L${cx} ${fmt(by - 17)} L${cx + 4} ${fmt(by - 12)} Q${cx + 16} ${fmt(by - 13)} ${cx + 20} ${fmt(by + 1)} Q${cx + 10} ${fmt(by + 5)} ${cx} ${fmt(by + 3)} Q${cx - 10} ${fmt(by + 5)} ${cx - 20} ${fmt(by + 1)} Z" fill="#26222e" stroke="#0f0d16" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M${cx - 17.5} ${fmt(by)} Q${cx} ${fmt(by + 3.4)} ${cx + 17.5} ${fmt(by)}" fill="none" stroke="#ffd75e" stroke-width="1.4" opacity=".9"/>
        <circle cx="${cx}" cy="${fmt(by - 5.4)}" r="3.6" fill="#fff6e0"/>
        <circle cx="${cx - 1.35}" cy="${fmt(by - 5.8)}" r=".95" fill="#1a1420"/>
        <circle cx="${cx + 1.35}" cy="${fmt(by - 5.8)}" r=".95" fill="#1a1420"/>
        <path d="M${cx - 1.6} ${fmt(by - 3.6)} h3.2" stroke="#1a1420" stroke-width="1" stroke-linecap="round"/>
      </g>`);
      break;
    }
    case 'astro': {
      const hy = g.eyeY;
      const hrx = Math.min(34, g.halfW + 6);
      const hry = hrx * 1.04;
      out.push(`<g class="m-helmet-rim">
        <path d="M${fmt(cx - hrx * 0.78)} ${fmt(hy + hry * 0.72)} Q${cx} ${fmt(hy + hry * 0.94)} ${fmt(cx + hrx * 0.78)} ${fmt(hy + hry * 0.72)}" fill="none" stroke="#9fd8ff" stroke-width="2.6" stroke-linecap="round" opacity=".9"/>
        <path d="M${cx - 12} ${fmt(ty + 1)} Q${cx} ${fmt(ty - 4)} ${cx + 12} ${fmt(ty + 1)}" fill="none" stroke="#e8f7ff" stroke-width="2.8" stroke-linecap="round"/>
        <circle class="m-orb" cx="${cx}" cy="${fmt(ty - 11)}" r="3" fill="${ch.accent}" stroke="#9fd8ff" stroke-width="1.2"/>
      </g>`);
      break;
    }
    case 'phoenix': {
      const by = ty + 2;
      out.push(`<g class="m-top-wiggle">
        <path d="M${cx - 13} ${fmt(by)} L${cx - 14} ${fmt(by - 8)} L${cx - 7} ${fmt(by - 4)} L${cx} ${fmt(by - 11)} L${cx + 7} ${fmt(by - 4)} L${cx + 14} ${fmt(by - 8)} L${cx + 13} ${fmt(by)} Z" fill="#ffb13d" stroke="#c9741a" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M${cx} ${fmt(by - 9)} Q${cx - 5} ${fmt(by - 19)} ${cx + 1} ${fmt(by - 24)} Q${cx + 3} ${fmt(by - 16)} ${cx + 5} ${fmt(by - 17)} Q${cx + 5} ${fmt(by - 11)} ${cx} ${fmt(by - 9)} Z" fill="#ffe27a" stroke="#f08a24" stroke-width="1"/>
        <circle cx="${cx - 7.5}" cy="${fmt(by - 2)}" r="1.8" fill="#ff5c7a"/>
        <circle cx="${cx + 7.5}" cy="${fmt(by - 2)}" r="1.8" fill="#ff5c7a"/>
        <circle cx="${cx}" cy="${fmt(by - 3.2)}" r="2" fill="#7cecff"/>
      </g>`);
      break;
    }
    default:
      out.push(renderCollectibleTopFront(look, ch));
      break;
  }
  return out.join('');
}

/* ---- outfits ---- */

const CAPE_STYLES = {
  vampirecape: { fill: '#1c141f', stroke: '#08060c', trim: '#b3202f' },
  scoutcloak: { fill: '#3f6b3a', stroke: '#203a1e', trim: '#e8e2c8' },
  sorcererrobe: { fill: '#1c2340', stroke: '#0d1226', trim: '#4b5ea8' },
  strangesuit: { fill: '#c22a2a', stroke: '#7a1414', trim: '#ffd75e' },
  animeherosuit: { fill: '#f4f4f2', stroke: '#b9b9c4', trim: '#ffd13b' },
  asgardianarmor: { fill: '#c22a2a', stroke: '#7a1414', trim: '#ffd75e' },
  scarletsuit: { fill: '#a81f2b', stroke: '#5a0f16', trim: '#ff5b6e' },
  thorsuit: { fill: '#c92025', stroke: '#7a0f12', trim: '#ffd75e' },
  lokisuit: { fill: '#1f4a34', stroke: '#0f2a1c', trim: '#e8c34a' },
};

const OUTFIT_ART = {
  cowboyvest: { c: '#8a5a34', d: '#4f2f18', t: '#ffd75e', style: 'vest', em: 'star' },
  chefapron: { c: '#f4f4f0', d: '#b9b9b2', t: '#d93a3a', style: 'apron', em: 'none' },
  policeuniform: { c: '#23365c', d: '#101b33', t: '#ffd24a', style: 'suit', em: 'badge' },
  firecoat: { c: '#c0392b', d: '#7a1f16', t: '#ffd24a', style: 'jacket', em: 'stripe' },
  gradgown: { c: '#23232d', d: '#0d0d12', t: '#ffd24a', style: 'gown', em: 'stole' },
  vikingfurs: { c: '#7a5a3a', d: '#3f2c18', t: '#c9b08a', style: 'vest', em: 'fur' },
  bomber: { c: '#3f5a48', d: '#22352a', t: '#ff9a4a', style: 'jacket', em: 'zipper' },
  trenchcoat: { c: '#a98a5f', d: '#6b4f2c', t: '#3b2a16', style: 'jacket', em: 'belt' },
  santa: { c: '#c92025', d: '#7a0f12', t: '#f4f4f2', style: 'jacket', em: 'belt' },
  vampirecape: { c: '#1c141f', d: '#08060c', t: '#b3202f', style: 'jacket', em: 'collar' },
  dinonesie: { c: '#5fae4b', d: '#2f6b26', t: '#ffe27a', style: 'onesie', em: 'spots' },
  sharkonesie: { c: '#7fa8c9', d: '#3f6280', t: '#f4f4f8', style: 'onesie', em: 'teeth' },
  cyberjacket: { c: '#162a3a', d: '#0a1520', t: '#38e8ff', style: 'jacket', em: 'cyber' },
  toga: { c: '#f4f0e6', d: '#c9c0a8', t: '#ffd75e', style: 'robe', em: 'sash' },
  piratecoat: { c: '#7a1f2b', d: '#3f0e16', t: '#ffd75e', style: 'jacket', em: 'buttons' },
  jestersuit: { c: '#d94a5a', d: '#7a2030', t: '#4a6bd9', style: 'suit', em: 'diamond' },
  kimono: { c: '#ff8fb8', d: '#c94a7c', t: '#ffe27a', style: 'robe', em: 'wrap' },
  ninjasuit: { c: '#1c1c28', d: '#08080c', t: '#8a93a6', style: 'robe', em: 'wrap' },
  saiyanarmor: { c: '#f4f4f2', d: '#b9b9c4', t: '#ffd24a', style: 'suit', em: 'plates' },
  scoutcloak: { c: '#3f6b3a', d: '#203a1e', t: '#e8e2c8', style: 'jacket', em: 'wings' },
  shinigamirobe: { c: '#14141c', d: '#050508', t: '#f4f4f8', style: 'robe', em: 'wrap' },
  sailoruniform: { c: '#f4f6ff', d: '#b9c2e8', t: '#2f56d8', style: 'suit', em: 'sailor' },
  haori: { c: '#2f6b4a', d: '#173a26', t: '#f4e6c8', style: 'jacket', em: 'checker' },
  animeherosuit: { c: '#ffd13b', d: '#c99a12', t: '#fff4e6', style: 'onesie', em: 'belt' },
  arcarmor: { c: '#c92025', d: '#7a0f12', t: '#ffd75e', style: 'suit', em: 'arc' },
  asgardianarmor: { c: '#b9c4d4', d: '#5c6878', t: '#c92025', style: 'suit', em: 'plates' },
  vibraniumsuit: { c: '#181820', d: '#06060a', t: '#b48cff', style: 'suit', em: 'claws' },
  symbiotesuit: { c: '#121218', d: '#040408', t: '#f4f4f8', style: 'suit', em: 'spider' },
  sorcererrobe: { c: '#1c2340', d: '#0d1226', t: '#4b5ea8', style: 'robe', em: 'wrap' },
  xsuitsuit: { c: '#e8b93a', d: '#8f6a10', t: '#2a55b8', style: 'suit', em: 'x' },
  mercsuit: { c: '#c92a2a', d: '#6e1010', t: '#181820', style: 'suit', em: 'belts' },
  starlordjacket: { c: '#6b4a34', d: '#33221a', t: '#c92025', style: 'jacket', em: 'lapel' },
  orangegi: { c: '#ff8a1f', d: '#b8540c', t: '#2a55b8', style: 'suit', em: 'belt' },
  luffyvest: { c: '#c92025', d: '#7a0f12', t: '#ffd75e', style: 'vest', em: 'none' },
  zorocoat: { c: '#2f4a36', d: '#152318', t: '#f4f4f0', style: 'jacket', em: 'belt' },
  hulkpants: { c: '#6b3fa0', d: '#3b2060', t: '#8f5fc0', style: 'pants', em: 'none' },
  spideysuit: { c: '#d92b2b', d: '#7a0f0f', t: '#181820', style: 'suit', em: 'web' },
  capsuit: { c: '#2f5fb3', d: '#1a3a78', t: '#f4f4f8', style: 'suit', em: 'star' },
  thorsuit: { c: '#b9c4d4', d: '#5c6878', t: '#e8c34a', style: 'suit', em: 'plates' },
  panthersuit: { c: '#181820', d: '#06060a', t: '#b48cff', style: 'suit', em: 'claws' },
  strangesuit: { c: '#1c2a5e', d: '#0c1430', t: '#ffd75e', style: 'robe', em: 'sash' },
  wolverinesuit: { c: '#e8b93a', d: '#8f6a10', t: '#e8eef5', style: 'suit', em: 'claws' },
  deadpoolsuit: { c: '#c92a2a', d: '#6e1010', t: '#181820', style: 'suit', em: 'belts' },
  thanosarmor: { c: '#3b3550', d: '#1a1628', t: '#d7b75e', style: 'suit', em: 'plates' },
  lokisuit: { c: '#2f6b4a', d: '#173a26', t: '#e8c34a', style: 'jacket', em: 'lapel' },
  widowsuit: { c: '#181820', d: '#06060a', t: '#c92025', style: 'suit', em: 'belt' },
  hawkeyesuit: { c: '#26263e', d: '#101020', t: '#c9a23a', style: 'suit', em: 'none' },
  scarletsuit: { c: '#a81f2b', d: '#5a0f16', t: '#ff5b6e', style: 'jacket', em: 'sash' },
};

function renderGenericOutfit(look, ch) {
  const art = OUTFIT_ART[look.outfit];
  if (!art) return { clip: '', front: '' };
  const g = ch.geo, cx = ch.cx, oy = g.outfitY, oh = g.outfitHalf, bottom = g.bottom;
  const { c, d, t } = art;
  const shape = `M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 8)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)} L${fmt(cx + oh + 6)} ${fmt(bottom + 4)} L${fmt(cx - oh - 6)} ${fmt(bottom + 4)} Z`;
  let clip = '', front = '';
  if (art.style === 'pants') {
    clip = `<rect x="${fmt(cx - oh - 6)}" y="${fmt(oy + 8)}" width="${fmt(oh * 2 + 12)}" height="${fmt(bottom - oy + 8)}" fill="${c}"/><path d="M${fmt(cx - oh - 6)} ${fmt(oy + 8)} H${fmt(cx + oh + 6)}" stroke="${d}" stroke-width="2"/><path d="M${fmt(cx - oh * 0.4)} ${fmt(oy + 11)} l5.5 -3 l-2 7 Z M${fmt(cx + oh * 0.4)} ${fmt(oy + 11)} l-5.5 -3 l2 7 Z" fill="${t}"/>`;
  } else if (art.style === 'apron') {
    clip = `<rect x="${fmt(cx - oh - 6)}" y="${fmt(oy + 2)}" width="${fmt(oh * 2 + 12)}" height="${fmt(bottom - oy + 6)}" fill="${c}" stroke="${d}" stroke-width="1"/>`;
    front = `<path d="M${fmt(cx - oh * 0.45)} ${fmt(oy - 4)} L${fmt(cx - oh * 0.3)} ${fmt(oy + 2)} M${fmt(cx + oh * 0.45)} ${fmt(oy - 4)} L${fmt(cx + oh * 0.3)} ${fmt(oy + 2)}" stroke="${d}" stroke-width="2.2" stroke-linecap="round"/><path d="M${fmt(cx - 10)} ${fmt(oy - 3)} H${fmt(cx + 10)} V${fmt(oy + 4)} H${fmt(cx - 10)} Z" fill="${c}" stroke="${d}" stroke-width="1"/><circle cx="${cx}" cy="${fmt(oy + 9)}" r="2.2" fill="${t}"/><circle cx="${cx}" cy="${fmt(oy + 16)}" r="2.2" fill="${t}"/>`;
  } else {
    clip = `<path d="${shape}" fill="${c}" stroke="${d}" stroke-width="1.1"/>`;
    if (look.outfit === 'spideysuit') {
      const b1 = '#2a4fb5', b2 = '#1b3688';
      clip += `<path d="M${fmt(cx - oh - 6)} ${fmt(oy + 1)} Q${fmt(cx - oh * 0.74)} ${fmt(oy + 10)} ${fmt(cx - oh * 0.72)} ${fmt(bottom + 4)} L${fmt(cx - oh - 6)} ${fmt(bottom + 4)} Z" fill="${b1}"/>`;
      clip += `<path d="M${fmt(cx + oh + 6)} ${fmt(oy + 1)} Q${fmt(cx + oh * 0.74)} ${fmt(oy + 10)} ${fmt(cx + oh * 0.72)} ${fmt(bottom + 4)} L${fmt(cx + oh + 6)} ${fmt(bottom + 4)} Z" fill="${b1}"/>`;
      clip += `<path d="M${fmt(cx - oh - 6)} ${fmt(oy + 1)} H${fmt(cx + oh + 6)}" stroke="${b2}" stroke-width="1.2" opacity=".55"/>`;
      for (let i = -2; i <= 2; i++) clip += `<path d="M${fmt(cx)} ${fmt(oy + 9)} Q${fmt(cx + i * 9)} ${fmt(oy + 15)} ${fmt(cx + i * 12)} ${fmt(bottom + 4)}" fill="none" stroke="#5a0b12" stroke-width=".8" opacity=".7"/>`;
      for (let r = 6; r <= 26; r += 8) clip += `<path d="M${fmt(cx - r)} ${fmt(oy + 9 + r * 0.35)} Q${cx} ${fmt(oy + 13 + r * 0.35)} ${fmt(cx + r)} ${fmt(oy + 9 + r * 0.35)}" fill="none" stroke="#5a0b12" stroke-width=".8" opacity=".65"/>`;
      front += `<g fill="#101016" stroke="#101016" stroke-width="1.4" stroke-linecap="round"><ellipse cx="${cx}" cy="${fmt(oy + 10.5)}" rx="2.6" ry="4.2"/><path d="M${cx} ${fmt(oy + 7)} l-6 -4 M${cx} ${fmt(oy + 7)} l6 -4 M${cx} ${fmt(oy + 10)} l-7.5 -1 M${cx} ${fmt(oy + 10)} l7.5 -1 M${cx} ${fmt(oy + 12.5)} l-6.5 4 M${cx} ${fmt(oy + 12.5)} l6.5 4 M${cx} ${fmt(oy + 14)} l-4.5 6 M${cx} ${fmt(oy + 14)} l4.5 6" fill="none"/></g>`;
      return { clip, front: `<g>${front}</g>` };
    }
    if (look.outfit === 'luffyvest') {
      clip += `<path d="M${fmt(cx - 7)} ${fmt(oy - 6)} L${fmt(cx + 7)} ${fmt(oy - 6)} L${fmt(cx + 3)} ${fmt(bottom + 4)} L${fmt(cx - 3)} ${fmt(bottom + 4)} Z" fill="${ch.body}" stroke="${d}" stroke-width="1"/>`;
      clip += `<rect x="${fmt(cx - oh - 6)}" y="${fmt(bottom - 8)}" width="${fmt(oh * 2 + 12)}" height="16" fill="#2a55b8"/><path d="M${fmt(cx - oh - 4)} ${fmt(bottom - 7)} H${fmt(cx + oh + 4)}" stroke="#ffd75e" stroke-width="1.4" opacity=".7"/>`;
      front += `<circle cx="${fmt(cx - 10)}" cy="${fmt(oy + 4)}" r="1.9" fill="${t}" stroke="${d}" stroke-width=".7"/><circle cx="${fmt(cx + 10)}" cy="${fmt(oy + 4)}" r="1.9" fill="${t}" stroke="${d}" stroke-width=".7"/><circle cx="${fmt(cx - 10)}" cy="${fmt(oy + 11)}" r="1.9" fill="${t}" stroke="${d}" stroke-width=".7"/><circle cx="${fmt(cx + 10)}" cy="${fmt(oy + 11)}" r="1.9" fill="${t}" stroke="${d}" stroke-width=".7"/>`;
    }
    if (look.outfit === 'haori' && look.character === 'tanjiro') {
      clip += `<rect x="${fmt(cx - oh - 10)}" y="${fmt(oy - 12)}" width="${fmt(oh * 2 + 20)}" height="${fmt(bottom - oy + 26)}" fill="#2f6b4a"/>`;
      const cell = Math.max(6, oh * 0.34);
      let sq = '';
      for (let r = 0; r < 8; r++) for (let c = -4; c < 4; c++) if ((r + c + 12) % 2 === 0) sq += `<rect x="${fmt(cx + c * cell)}" y="${fmt(oy - 10 + r * cell)}" width="${fmt(cell)}" height="${fmt(cell)}" fill="#16241c"/>`;
      clip += sq;
    }
    if (look.outfit === 'haori' && look.character === 'zenitsu') {
      clip += `<rect x="${fmt(cx - oh - 10)}" y="${fmt(oy - 12)}" width="${fmt(oh * 2 + 20)}" height="${fmt(bottom - oy + 26)}" fill="#f2b53a"/>`;
      let tri = '';
      for (let r = 0; r < 5; r++) {
        const ry2 = oy - 6 + r * 9;
        for (let c = -2; c <= 2; c++) {
          const tx = cx + c * 12 + (r % 2 ? 6 : 0);
          tri += `<path d="M${fmt(tx - 5)} ${fmt(ry2 + 6)} L${fmt(tx)} ${fmt(ry2)} L${fmt(tx + 5)} ${fmt(ry2 + 6)} Z" fill="none" stroke="#fff8e8" stroke-width="1.5" stroke-linejoin="round"/>`;
        }
      }
      clip += tri;
    }
    if (look.outfit === 'sailoruniform' && look.character === 'sailormoon') {
      clip += `<rect x="${fmt(cx - oh - 8)}" y="${fmt(bottom - 9)}" width="${fmt(oh * 2 + 16)}" height="16" fill="#2f56d8"/><path d="M${fmt(cx - oh - 4)} ${fmt(bottom - 4)} H${fmt(cx + oh + 4)}" stroke="#fff" stroke-width="1.4" opacity=".65"/>`;
    }
    if (art.style === 'vest') {
      clip += `<path d="M${fmt(cx - 9)} ${fmt(oy - 4)} L${cx} ${fmt(oy + 11)} L${fmt(cx + 9)} ${fmt(oy - 4)} Z" fill="#000" opacity=".22"/><path d="M${fmt(cx - 9)} ${fmt(oy - 4)} L${cx} ${fmt(oy + 11)} L${fmt(cx + 9)} ${fmt(oy - 4)}" fill="none" stroke="${d}" stroke-width="1.6"/>`;
    }
    if (art.style === 'onesie') clip += `<ellipse cx="${cx}" cy="${fmt(oy + 10)}" rx="${fmt(oh * 0.62)}" ry="11" fill="${t}" opacity=".55"/>`;
    if (art.style === 'gown' || art.style === 'robe') clip += `<path d="M${cx} ${fmt(oy - 4)} V${fmt(bottom + 3)}" stroke="${d}" stroke-width="1.3" opacity=".6"/><path d="M${fmt(cx - oh + 2)} ${fmt(bottom + 1)} H${fmt(cx + oh - 2)}" stroke="${t}" stroke-width="2" opacity=".8"/>`;
    if (art.em === 'web') {
      for (let i = -2; i <= 2; i++) clip += `<path d="M${cx} ${fmt(oy)} Q${fmt(cx + i * 11)} ${fmt(oy + 8)} ${fmt(cx + i * 13)} ${fmt(bottom + 2)}" fill="none" stroke="${t}" stroke-width="1" opacity=".6"/><path d="M${fmt(cx - oh - 4)} ${fmt(oy + 6 + (i + 2) * 4)} Q${cx} ${fmt(oy + 10 + (i + 2) * 4)} ${fmt(cx + oh + 4)} ${fmt(oy + 6 + (i + 2) * 4)}" fill="none" stroke="${t}" stroke-width="1" opacity=".6"/>`;
    }
    if (art.style === 'jacket') front += `<path d="M${fmt(cx - 8)} ${fmt(oy - 4)} L${cx} ${fmt(oy + 8)} L${fmt(cx + 8)} ${fmt(oy - 4)}" fill="none" stroke="${d}" stroke-width="2"/><path d="M${cx} ${fmt(oy + 8)} V${fmt(bottom)}" stroke="${d}" stroke-width="1.3" opacity=".55"/>`;
    if (art.em === 'star') front += `<path d="${starPath(cx, oy + 9, 4.6, 2, 5)}" fill="${t}" stroke="${d}" stroke-width=".8"/>`;
    if (art.em === 'badge') front += `<path d="${starPath(cx - oh * 0.5, oy + 7, 3.4, 1.4, 5)}" fill="${t}"/>`;
    if (art.em === 'arc') front += `<circle cx="${cx}" cy="${fmt(oy + 9)}" r="6.2" fill="${t}" stroke="${d}" stroke-width="1.3"/><circle cx="${cx}" cy="${fmt(oy + 9)}" r="3.2" fill="#bff6ff" stroke="${d}" stroke-width="1"/><path d="M${fmt(cx - oh - 5)} ${fmt(oy + 2)} H${fmt(cx + oh + 5)}" stroke="${t}" stroke-width="2" opacity=".8"/>`;
    if (art.em === 'spider') front += `<path d="M${cx} ${fmt(oy + 4)} v11 M${fmt(cx - 8)} ${fmt(oy + 6)} l16 7 M${fmt(cx + 8)} ${fmt(oy + 6)} l-16 7 M${fmt(cx - 7)} ${fmt(oy + 13)} l14 -7 M${fmt(cx + 7)} ${fmt(oy + 13)} l-14 -7" stroke="${t}" stroke-width="1.8" stroke-linecap="round"/>`;
    if (art.em === 'x') front += `<path d="M${fmt(cx - 7)} ${fmt(oy + 3)} L${fmt(cx + 7)} ${fmt(oy + 13)} M${fmt(cx + 7)} ${fmt(oy + 3)} L${fmt(cx - 7)} ${fmt(oy + 13)}" stroke="${t}" stroke-width="3" stroke-linecap="round"/>`;
    if (art.em === 'claws') front += `<path d="M${fmt(cx - oh - 2)} ${fmt(oy + 5)} H${fmt(cx + oh + 2)}" stroke="${t}" stroke-width="2.2" opacity=".9"/><path d="M${fmt(cx - 6)} ${fmt(oy + 12)} l6 -6 l6 6 M${fmt(cx - 6)} ${fmt(oy + 17)} l6 -6 l6 6" fill="none" stroke="${t}" stroke-width="1.4" opacity=".8"/>`;
    if (art.em === 'belts') front += `<path d="M${fmt(cx - oh - 4)} ${fmt(oy + 5)} H${fmt(cx + oh + 4)} M${fmt(cx - oh - 4)} ${fmt(oy + 11)} H${fmt(cx + oh + 4)}" stroke="${t}" stroke-width="2.4"/><rect x="${fmt(cx - 4)}" y="${fmt(oy + 3.4)}" width="8" height="9" rx="1.5" fill="${c}" stroke="${t}" stroke-width="1.2"/>`;
    if (art.em === 'stripe' || art.em === 'belt') front += `<path d="M${fmt(cx - oh - 4)} ${fmt(oy + 8)} H${fmt(cx + oh + 4)}" stroke="${t}" stroke-width="3.2" opacity=".9"/><rect x="${fmt(cx - 3.4)}" y="${fmt(oy + 5.4)}" width="6.8" height="5.2" rx="1.2" fill="${t}" stroke="${d}" stroke-width=".8"/>`;
    if (art.em === 'sailor') { const sc = look.character === 'sailormoon' ? '#2f56d8' : t; const sb = look.character === 'sailormoon' ? '#ff3d6e' : t; front += `<path d="M${fmt(cx - 13)} ${fmt(oy - 4)} L${cx} ${fmt(oy + 8)} L${fmt(cx + 13)} ${fmt(oy - 4)} L${fmt(cx + 7)} ${fmt(oy - 5)} L${cx} ${fmt(oy + 2)} L${fmt(cx - 7)} ${fmt(oy - 5)} Z" fill="${sc}" stroke="${d}" stroke-width="1"/><path d="M${fmt(cx - 6)} ${fmt(oy + 9)} L${cx} ${fmt(oy + 16)} L${fmt(cx + 6)} ${fmt(oy + 9)} Z" fill="${sb}" stroke="${d}" stroke-width=".8"/>`; }
    if (art.em === 'checker' && look.character !== 'tanjiro' && look.character !== 'zenitsu') front += `<path d="M${fmt(cx - 10)} ${fmt(oy + 2)} V${fmt(bottom)} M${fmt(cx + 10)} ${fmt(oy + 2)} V${fmt(bottom)}" stroke="${t}" stroke-width="1.2" opacity=".35"/>`;
    if (art.em === 'sash' || art.em === 'wrap') front += `<path d="M${fmt(cx - oh)} ${fmt(oy - 2)} L${fmt(cx + oh * 0.2)} ${fmt(oy + 8)} L${fmt(cx - oh * 0.2)} ${fmt(bottom)}" fill="none" stroke="${t}" stroke-width="2.2" opacity=".85"/><path d="M${fmt(cx + oh)} ${fmt(oy - 2)} L${fmt(cx - oh * 0.2)} ${fmt(oy + 6)}" fill="none" stroke="${t}" stroke-width="2" opacity=".85"/>`;
    if (art.em === 'stole' || art.em === 'lapel' || art.em === 'collar') front += `<path d="M${fmt(cx - 10)} ${fmt(oy - 4)} L${fmt(cx - 5)} ${fmt(oy + 12)} L${fmt(cx)} ${fmt(oy + 3)} L${fmt(cx + 5)} ${fmt(oy + 12)} L${fmt(cx + 10)} ${fmt(oy - 4)}" fill="none" stroke="${t}" stroke-width="${art.em === 'stole' ? 2.4 : 1.8}"/><path d="M${fmt(cx - oh * 0.3)} ${fmt(oy - 2)} V${fmt(bottom)} M${fmt(cx + oh * 0.3)} ${fmt(oy - 2)} V${fmt(bottom)}" stroke="${t}" stroke-width="1.2" opacity=".5"/>`;
    if (art.em === 'buttons' || art.em === 'zipper') front += `${[0, 1, 2, 3].map((i) => `<circle cx="${fmt(cx + 4)}" cy="${fmt(oy + 6 + i * 5.4)}" r="1.6" fill="${t}" stroke="${d}" stroke-width=".6"/>`).join('')}`;
    if (art.em === 'fur') front += `<path d="M${fmt(cx - 12)} ${fmt(oy - 4)} Q${cx} ${fmt(oy + 1)} ${fmt(cx + 12)} ${fmt(oy - 4)}" fill="none" stroke="${t}" stroke-width="4.4" stroke-linecap="round" stroke-dasharray="2.4 2.2"/>`;
    if (art.em === 'diamond') front += `<path d="M${cx} ${fmt(oy + 6)} l6 6 l-6 6 l-6 -6 Z" fill="${t}" stroke="${d}" stroke-width="1"/><path d="M${cx} ${fmt(oy + 1)} l3 3 l-3 3 l-3 -3 Z" fill="${t}" opacity=".7"/>`;
    if (art.em === 'plates') front += `<path d="M${fmt(cx - oh * 0.6)} ${fmt(oy + 4)} H${fmt(cx + oh * 0.6)} M${fmt(cx - oh * 0.5)} ${fmt(oy + 9)} H${fmt(cx + oh * 0.5)} M${fmt(cx - oh * 0.4)} ${fmt(oy + 14)} H${fmt(cx + oh * 0.4)}" stroke="${t}" stroke-width="1.8" opacity=".85"/><path d="M${cx} ${fmt(oy - 3)} V${fmt(bottom)}" stroke="${t}" stroke-width="1.4" opacity=".6"/>`;
    if (art.em === 'teeth') front += `<path d="M${fmt(cx - 14)} ${fmt(oy + 6)} l4 5 l4 -5 l4 5 l4 -5 l4 5 l4 -5 l4 5 l4 -5" fill="none" stroke="${t}" stroke-width="1.8" stroke-linejoin="round"/>`;
    if (art.em === 'spots') front += `<circle cx="${fmt(cx - 8)}" cy="${fmt(oy + 8)}" r="2.4" fill="${t}"/><circle cx="${fmt(cx + 7)}" cy="${fmt(oy + 13)}" r="2.6" fill="${t}"/><circle cx="${fmt(cx - 2)}" cy="${fmt(oy + 17)}" r="2.2" fill="${t}"/>`;
    if (art.em === 'wings') front += `<path d="M${fmt(cx - 9)} ${fmt(oy + 4)} l-6 -2 l6 -2 l-5 4 Z M${fmt(cx + 9)} ${fmt(oy + 4)} l6 -2 l-6 -2 l5 4 Z" fill="${t}" opacity=".9"/>`;
    if (art.em === 'cyber') front += `<path d="M${fmt(cx - 10)} ${fmt(oy + 5)} l4 -3 v6 Z M${fmt(cx + 10)} ${fmt(oy + 5)} l-4 -3 v6 Z" fill="${t}"/><path d="M${fmt(cx - oh - 4)} ${fmt(oy + 12)} H${fmt(cx + oh + 4)}" stroke="${t}" stroke-width="1.6" opacity=".8"/>`;
    if (look.outfit === 'strangesuit') front += `<circle cx="${cx}" cy="${fmt(oy + 5)}" r="3.4" fill="#ffd75e" stroke="#8f6a10" stroke-width="1"/><circle cx="${cx}" cy="${fmt(oy + 5)}" r="1.5" fill="#4fd48a"/>`;
    if (look.outfit === 'scoutcloak' && look.character === 'levi') front += `<path d="M${fmt(cx - 7)} ${fmt(oy - 5)} L${cx} ${fmt(oy + 4)} L${fmt(cx + 7)} ${fmt(oy - 5)} L${cx} ${fmt(oy - 1)} Z" fill="#f4f1e6" stroke="#cfc8b4" stroke-width=".9"/>`;
  }
  return { clip, front: `<g>${front}</g>` };
}

function renderOutfitBehind(look, ch) {
  const g = ch.geo;
  const cx = ch.cx;
  const h = g.bottom - g.top;
  const topY = g.top + h * 0.26;
  const fan = g.halfW + 12;
  if (look.outfit === 'royal') {
    return `<g class="m-cape">
      <path d="M${fmt(cx - g.halfW * 0.72)} ${fmt(topY)} Q${fmt(cx - g.halfW * 1.05)} ${fmt(topY + 4)} ${fmt(cx - fan)} ${fmt(g.bottom + 2)} Q${cx} ${fmt(g.bottom + 8)} ${fmt(cx + fan)} ${fmt(g.bottom + 2)} Q${fmt(cx + g.halfW * 1.05)} ${fmt(topY + 4)} ${fmt(cx + g.halfW * 0.72)} ${fmt(topY)} Z" fill="#6a3fd0" stroke="#3c2190" stroke-width="1.2" opacity=".97"/>
      <path d="M${fmt(cx - fan + 4)} ${fmt(g.bottom + 1)} Q${cx} ${fmt(g.bottom + 6)} ${fmt(cx + fan - 4)} ${fmt(g.bottom + 1)}" fill="none" stroke="#ffd75e" stroke-width="2.4" opacity=".95"/>
      <path d="M${fmt(cx - fan + 8)} ${fmt(topY + 10)} Q${fmt(cx - fan + 2)} ${fmt((topY + g.bottom) / 2)} ${fmt(cx - fan + 6)} ${fmt(g.bottom - 4)} M${fmt(cx + fan - 8)} ${fmt(topY + 10)} Q${fmt(cx + fan - 2)} ${fmt((topY + g.bottom) / 2)} ${fmt(cx + fan - 6)} ${fmt(g.bottom - 4)}" fill="none" stroke="#ffd75e" stroke-width="1.2" opacity=".55"/>
    </g>`;
  }
  if (look.outfit === 'zorocoat') {
    const cols = ['#f4f4f0', '#7a1f2b', '#2a2340'];
    return `<g class="m-cape">${[-1, 0, 1].map((k, i) => { const hx = cx - g.halfW - 4 + k * 7; const hy = g.bottom - 15 + k * 2; return `<g transform="rotate(${-28 - k * 6} ${fmt(hx)} ${fmt(hy)})"><rect x="${fmt(hx - 2.4)}" y="${fmt(hy - 30)}" width="4.8" height="26" rx="2" fill="${cols[i]}" stroke="#1a1420" stroke-width="1"/><path d="M${fmt(hx - 5)} ${fmt(hy - 29)} H${fmt(hx + 5)}" stroke="#e8c34a" stroke-width="2.2" stroke-linecap="round"/><circle cx="${fmt(hx)}" cy="${fmt(hy - 4)}" r="2.6" fill="#e8c34a" stroke="#8f6a10" stroke-width=".7"/></g>`; }).join('')}</g>`;
  }
  if (look.outfit === 'deadpoolsuit') {
    const sword = (ang) => `<g transform="rotate(${ang} ${cx} ${fmt(g.bottom - 20)})"><rect x="${fmt(cx - 2.6)}" y="${fmt(g.top + 2)}" width="5.2" height="${fmt(g.bottom - g.top - 12)}" rx="2.4" fill="#dfe6ef" stroke="#7c8796" stroke-width="1.1"/><rect x="${fmt(cx - 3.4)}" y="${fmt(g.top - 8)}" width="6.8" height="18" rx="2.4" fill="#1c1c26" stroke="#0a0a10" stroke-width="1"/><path d="M${fmt(cx - 3.4)} ${fmt(g.top - 3)} H${fmt(cx + 3.4)} M${fmt(cx - 3.4)} ${fmt(g.top + 2)} H${fmt(cx + 3.4)}" stroke="#c92025" stroke-width="1.6"/></g>`;
    return `<g class="m-cape">${sword(32)}${sword(-32)}</g>`;
  }
  if (look.outfit === 'hawkeyesuit') {
    const qx = cx + g.halfW * 0.62;
    return `<g class="m-cape">
      <g transform="rotate(16 ${fmt(qx)} ${fmt(g.top + 20)})"><rect x="${fmt(qx - 5)}" y="${fmt(g.top + 6)}" width="10" height="${fmt(g.bottom - g.top - 30)}" rx="4" fill="#4a3324" stroke="#25180f" stroke-width="1.2"/>${[-3, 0, 3].map((dx) => `<path d="M${fmt(qx + dx)} ${fmt(g.top + 8)} V${fmt(g.top - 10)}" stroke="#c9b08a" stroke-width="1.6" stroke-linecap="round"/><path d="M${fmt(qx + dx)} ${fmt(g.top - 10)} l3 4 l-3 3 l-3 -3 Z" fill="#c92025"/>`).join('')}</g>
      <path d="M${fmt(cx - g.halfW - 10)} ${fmt(g.top + 24)} Q${fmt(cx - g.halfW - 24)} ${fmt(g.eyeY + 12)} ${fmt(cx - g.halfW - 8)} ${fmt(g.bottom - 14)}" fill="none" stroke="#6b3a1e" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M${fmt(cx - g.halfW - 10)} ${fmt(g.top + 24)} L${fmt(cx - g.halfW - 8)} ${fmt(g.bottom - 14)}" fill="none" stroke="#d9c7a6" stroke-width=".9" opacity=".7"/>
    </g>`;
  }
  if (look.outfit === 'thanosarmor') {
    return `<g class="m-cape">${[-1, 1].map((s) => `<path d="M${fmt(cx + s * (g.halfW * 0.55))} ${fmt(topY - 2)} Q${fmt(cx + s * (g.halfW + 9))} ${fmt(topY - 12)} ${fmt(cx + s * (g.halfW + 10))} ${fmt(topY + 4)} Q${fmt(cx + s * (g.halfW + 2))} ${fmt(topY + 12)} ${fmt(cx + s * (g.halfW * 0.5))} ${fmt(topY + 8)} Z" fill="#d7b75e" stroke="#8f6a10" stroke-width="1.2"/>`).join('')}</g>`;
  }
  const cfg = look.outfit === 'cape' ? { fill: ch.accent, stroke: ch.accentDark, trim: ch.accentDark } : CAPE_STYLES[look.outfit];
  if (!cfg) return '';
  const collar = look.outfit === 'vampirecape'
    ? `<path d="M${fmt(cx - g.halfW * 0.72)} ${fmt(topY)} L${fmt(cx - g.halfW * 0.95)} ${fmt(topY - 13)} L${fmt(cx - 9)} ${fmt(g.top + 2)} Z M${fmt(cx + g.halfW * 0.72)} ${fmt(topY)} L${fmt(cx + g.halfW * 0.95)} ${fmt(topY - 13)} L${fmt(cx + 9)} ${fmt(g.top + 2)} Z" fill="#3a1018" stroke="#08060c" stroke-width="1.2"/>`
    : '';
  return `<g class="m-cape">
    <path d="M${fmt(cx - g.halfW * 0.72)} ${fmt(topY)} Q${fmt(cx - g.halfW * 1.05)} ${fmt(topY + 4)} ${fmt(cx - fan)} ${fmt(g.bottom + 2)} Q${cx} ${fmt(g.bottom + 8)} ${fmt(cx + fan)} ${fmt(g.bottom + 2)} Q${fmt(cx + g.halfW * 1.05)} ${fmt(topY + 4)} ${fmt(cx + g.halfW * 0.72)} ${fmt(topY)} Z" fill="${cfg.fill}" stroke="${cfg.stroke}" stroke-width="1.2" opacity=".96"/>
    <path d="M${fmt(cx - fan + 4)} ${fmt(g.bottom + 1)} Q${cx} ${fmt(g.bottom + 6)} ${fmt(cx + fan - 4)} ${fmt(g.bottom + 1)}" fill="none" stroke="${cfg.trim}" stroke-width="2.2" opacity=".9"/>
    ${collar}
  </g>`;
}

function renderOutfitFront(look, ch) {
  const g = ch.geo;
  const cx = ch.cx;
  const oy = g.outfitY;
  const oh = g.outfitHalf;
  const bottom = g.bottom;
  const h = bottom - g.top;
  const accent = ch.accent;
  const accentDark = ch.accentDark;
  const accentLight = ch.accentLight;
  let clip = '';
  let front = '';
  switch (look.outfit) {
    case 'scarf':
      clip = `<rect x="${fmt(cx - oh - 6)}" y="${fmt(oy - 4.5)}" width="${fmt(oh * 2 + 12)}" height="9" rx="4.5" fill="${accent}"/>
        <rect x="${fmt(cx - oh - 6)}" y="${fmt(oy - 1.2)}" width="${fmt(oh * 2 + 12)}" height="2.2" fill="${accentLight}" opacity=".55"/>
        <path d="M${fmt(cx - oh * 0.55)} ${fmt(oy - 3.4)} v7 M${fmt(cx - oh * 0.2)} ${fmt(oy - 3.4)} v7" stroke="${accentDark}" stroke-width="1.1" opacity=".3"/>`;
      front = `<g>
        <path d="M${fmt(cx + oh * 0.34)} ${fmt(oy + 1)} l4.4 15.2 l-8.6 -2.6 z" fill="${accent}" stroke="${accentDark}" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M${fmt(cx + oh * 0.34 - 1.4)} ${fmt(oy + 5)} l6.6 1.8 M${fmt(cx + oh * 0.34 - 2.6)} ${fmt(oy + 8.4)} l6.8 1.8" stroke="${accentLight}" stroke-width="1.1" opacity=".65" stroke-linecap="round"/>
      </g>`;
      break;
    case 'hoodie':
      clip = `<path d="M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 8)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)} L${fmt(cx + oh + 6)} ${fmt(bottom + 4)} L${fmt(cx - oh - 6)} ${fmt(bottom + 4)} Z" fill="${accent}" opacity=".96"/>
        <rect x="${cx - Math.min(10, oh * 0.55)}" y="${fmt(bottom - 10)}" width="${fmt(Math.min(20, oh * 1.1))}" height="7.5" rx="3" fill="none" stroke="${accentDark}" stroke-width="1.3" opacity=".55"/>`;
      front = `<g>
        <path d="M${fmt(cx - 8)} ${fmt(oy - 5.2)} Q${cx} ${fmt(oy - 1.2)} ${fmt(cx + 8)} ${fmt(oy - 5.2)}" fill="none" stroke="${accentDark}" stroke-width="1.8" stroke-linecap="round"/>
        <path d="M${cx - 3.4} ${fmt(oy - 3.6)} Q${cx - 4} ${fmt(oy + 1)} ${cx - 4.4} ${fmt(oy + 5)} M${cx + 3.4} ${fmt(oy - 3.6)} Q${cx + 4} ${fmt(oy + 1)} ${cx + 4.4} ${fmt(oy + 5)}" fill="none" stroke="${accentLight}" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="${cx - 4.5}" cy="${fmt(oy + 5.8)}" r="1.5" fill="${accentLight}"/>
        <circle cx="${cx + 4.5}" cy="${fmt(oy + 5.8)}" r="1.5" fill="${accentLight}"/>
      </g>`;
      break;
    case 'tie': {
      const tl = Math.min(15, Math.max(8, bottom - oy + 1));
      front = `<g>
        <path d="M${fmt(cx - 8)} ${fmt(oy - 8)} L${fmt(cx - 1.4)} ${fmt(oy - 3)} L${fmt(cx - 6.2)} ${fmt(oy + 1)} Z" fill="#fff8ea" stroke="#d9cdb8" stroke-width="1" stroke-linejoin="round"/>
        <path d="M${fmt(cx + 8)} ${fmt(oy - 8)} L${fmt(cx + 1.4)} ${fmt(oy - 3)} L${fmt(cx + 6.2)} ${fmt(oy + 1)} Z" fill="#fff8ea" stroke="#d9cdb8" stroke-width="1" stroke-linejoin="round"/>
        <path d="M${fmt(cx - 2.4)} ${fmt(oy - 3.4)} L${fmt(cx + 2.4)} ${fmt(oy - 3.4)} L${fmt(cx + 3)} ${fmt(oy + 0.4)} L${fmt(cx - 3)} ${fmt(oy + 0.4)} Z" fill="${accent}" stroke="${accentDark}" stroke-width="1"/>
        <path d="M${fmt(cx - 2.6)} ${fmt(oy + 0.8)} L${fmt(cx + 2.6)} ${fmt(oy + 0.8)} L${fmt(cx + 4.2)} ${fmt(oy + tl)} L${cx} ${fmt(oy + tl + 4)} L${fmt(cx - 4.2)} ${fmt(oy + tl)} Z" fill="${accent}" stroke="${accentDark}" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M${fmt(cx - 1.5)} ${fmt(oy + 3)} L${fmt(cx - 2)} ${fmt(oy + tl - 1)}" stroke="${accentLight}" stroke-width="1" opacity=".55"/>
      </g>`;
      break;
    }
    case 'collar':
      front = `<g>
        <path d="M${fmt(cx - 7.5)} ${fmt(oy - 7)} L${fmt(cx - 1.4)} ${fmt(oy - 3)} L${fmt(cx - 6)} ${fmt(oy + 0.6)} Z" fill="#fff8ea" stroke="#d9cdb8" stroke-width="1" stroke-linejoin="round"/>
        <path d="M${fmt(cx + 7.5)} ${fmt(oy - 7)} L${fmt(cx + 1.4)} ${fmt(oy - 3)} L${fmt(cx + 6)} ${fmt(oy + 0.6)} Z" fill="#fff8ea" stroke="#d9cdb8" stroke-width="1" stroke-linejoin="round"/>
        <circle cx="${cx}" cy="${fmt(oy + 3.4)}" r="2" fill="${accent}" stroke="${accentDark}" stroke-width="1"/>
      </g>`;
      break;
    case 'overalls':
      clip = `<rect x="${fmt(cx - oh - 6)}" y="${fmt(oy - 2)}" width="${fmt(oh * 2 + 12)}" height="${fmt(bottom - oy + 8)}" fill="${accent}"/>
        <rect x="${fmt(cx - oh * 0.72 - 2.5)}" y="${fmt(g.top + h * 0.3)}" width="5" height="${fmt(oy - (g.top + h * 0.3) + 2)}" rx="2.5" fill="${accent}"/>
        <rect x="${fmt(cx + oh * 0.72 - 2.5)}" y="${fmt(g.top + h * 0.3)}" width="5" height="${fmt(oy - (g.top + h * 0.3) + 2)}" rx="2.5" fill="${accent}"/>
        <path d="M${fmt(cx - oh - 6)} ${fmt(oy - 2)} H${fmt(cx + oh + 6)}" stroke="${accentLight}" stroke-width="1.6" opacity=".5"/>
        <rect x="${cx - Math.min(9, oh * 0.5)}" y="${fmt(oy + 4)}" width="${fmt(Math.min(18, oh))}" height="8" rx="2.5" fill="none" stroke="${accentDark}" stroke-width="1.2" opacity=".55"/>`;
      front = `<g>
        <circle cx="${fmt(cx - oh * 0.34)}" cy="${fmt(oy + 0.5)}" r="2.5" fill="${accentLight}" stroke="${accentDark}" stroke-width="1"/>
        <circle cx="${fmt(cx + oh * 0.34)}" cy="${fmt(oy + 0.5)}" r="2.5" fill="${accentLight}" stroke="${accentDark}" stroke-width="1"/>
      </g>`;
      break;
    case 'dress':
      front = `<g>
        <path d="M${fmt(cx - oh + 2)} ${fmt(oy - 3)} Q${cx} ${fmt(oy - 6.5)} ${fmt(cx + oh - 2)} ${fmt(oy - 3)} L${fmt(cx + oh + 6)} ${fmt(bottom + 3)} Q${cx} ${fmt(bottom + 8)} ${fmt(cx - oh - 6)} ${fmt(bottom + 3)} Z" fill="${accent}" stroke="${accentDark}" stroke-width="1.3" stroke-linejoin="round"/>
        <path d="M${fmt(cx - oh - 2.4)} ${fmt(bottom + 1.1)} Q${cx} ${fmt(bottom + 5.4)} ${fmt(cx + oh + 2.4)} ${fmt(bottom + 1.1)}" fill="none" stroke="${accentLight}" stroke-width="1.9" opacity=".8"/>
        <ellipse cx="${cx - 4}" cy="${fmt(oy - 3.4)}" rx="4.2" ry="2.7" transform="rotate(-18 ${cx - 4} ${fmt(oy - 3.4)})" fill="${accentLight}" stroke="${accentDark}" stroke-width="1"/>
        <ellipse cx="${cx + 4}" cy="${fmt(oy - 3.4)}" rx="4.2" ry="2.7" transform="rotate(18 ${cx + 4} ${fmt(oy - 3.4)})" fill="${accentLight}" stroke="${accentDark}" stroke-width="1"/>
        <circle cx="${cx}" cy="${fmt(oy - 3.4)}" r="2.2" fill="${accent}" stroke="${accentDark}" stroke-width="1"/>
      </g>`;
      break;
    case 'wizard':
      clip = `<rect x="${fmt(cx - oh - 6)}" y="${fmt(oy - 4.5)}" width="${fmt(oh * 2 + 12)}" height="${fmt(bottom - oy + 10)}" fill="${accent}" opacity=".96"/>
        <path d="${starPath(cx - oh * 0.42, oy + 5.5, 3.4, 1.4, 5)}" fill="#ffe27a" opacity=".95"/>
        <path d="${starPath(cx + oh * 0.34, oy + 10.5, 2.7, 1.1, 5)}" fill="#ffe27a" opacity=".9"/>
        <path d="${starPath(cx + oh * 0.05, oy + 2.5, 2.1, 0.9, 5)}" fill="#ffe27a" opacity=".8"/>`;
      front = `<g>
        <path d="M${fmt(cx - oh - 3)} ${fmt(oy - 2.4)} Q${cx} ${fmt(oy + 1.6)} ${fmt(cx + oh + 3)} ${fmt(oy - 2.4)}" fill="none" stroke="${accentLight}" stroke-width="2.2" stroke-linecap="round" opacity=".85"/>
        <circle cx="${cx}" cy="${fmt(oy + 0.4)}" r="2.6" fill="#ffd75e" stroke="${accentDark}" stroke-width="1"/>
      </g>`;
      break;
    case 'raincoat': {
      const rc = look.accentColor ? accent : '#ffd34d';
      const rcDark = look.accentColor ? accentDark : '#c98f12';
      const rcLight = look.accentColor ? accentLight : '#fff0b0';
      clip = `<path d="M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 8.5)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)} L${fmt(cx + oh + 6)} ${fmt(bottom + 4)} L${fmt(cx - oh - 6)} ${fmt(bottom + 4)} Z" fill="${rc}" stroke="${rcDark}" stroke-width="1.1"/>
        <path d="M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 8.5)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)}" fill="none" stroke="${rcLight}" stroke-width="1.8" opacity=".7"/>`;
      front = `<g>
        <path d="M${cx} ${fmt(oy - 2.6)} V${fmt(bottom + 1)}" stroke="${rcDark}" stroke-width="1.3" opacity=".55"/>
        <circle cx="${cx}" cy="${fmt(oy + 4.5)}" r="1.8" fill="${rcDark}"/>
        <circle cx="${cx}" cy="${fmt((oy + bottom) / 2 + 2)}" r="1.8" fill="${rcDark}"/>
        <circle cx="${cx}" cy="${fmt(bottom - 2.5)}" r="1.8" fill="${rcDark}"/>
        <path d="M${fmt(cx - 7.5)} ${fmt(oy - 4.6)} Q${cx} ${fmt(oy - 0.4)} ${fmt(cx + 7.5)} ${fmt(oy - 4.6)}" fill="none" stroke="${rcDark}" stroke-width="1.4" opacity=".65"/>
      </g>`;
      break;
    }
    case 'tuxedo':
      clip = `<path d="M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 8)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)} L${fmt(cx + oh + 6)} ${fmt(bottom + 4)} L${fmt(cx - oh - 6)} ${fmt(bottom + 4)} Z" fill="#1f2030" opacity=".97"/>`;
      front = `<g>
        <path d="M${fmt(cx - 11)} ${fmt(oy - 5)} L${cx} ${fmt(oy + 8)} L${fmt(cx + 11)} ${fmt(oy - 5)} L${fmt(cx + 5)} ${fmt(oy - 6)} L${cx} ${fmt(oy - 1)} L${fmt(cx - 5)} ${fmt(oy - 6)} Z" fill="#f6f4f8"/>
        <path d="M${fmt(cx - 8.5)} ${fmt(oy - 3.4)} L${fmt(cx - 1.8)} ${fmt(oy - 1)} L${fmt(cx - 4.4)} ${fmt(oy + 2.4)} Z" fill="#16161f" stroke="#0c0c12" stroke-width="1" stroke-linejoin="round"/>
        <path d="M${fmt(cx + 8.5)} ${fmt(oy - 3.4)} L${fmt(cx + 1.8)} ${fmt(oy - 1)} L${fmt(cx + 4.4)} ${fmt(oy + 2.4)} Z" fill="#16161f" stroke="#0c0c12" stroke-width="1" stroke-linejoin="round"/>
        <rect x="${cx - 2.4}" y="${fmt(oy - 1.8)}" width="4.8" height="4.2" rx="1.2" fill="#262637" stroke="#0c0c12" stroke-width=".8"/>
        ${[0, 1, 2].map((i) => `<circle cx="${cx}" cy="${fmt(oy + 11 + i * 7.5)}" r="1.7" fill="#ffd75e"/>`).join('')}
      </g>`;
      break;
    case 'armor':
      clip = `<path d="M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 8)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)} L${fmt(cx + oh + 6)} ${fmt(bottom + 4)} L${fmt(cx - oh - 6)} ${fmt(bottom + 4)} Z" fill="#b9c6d8"/>
        <path d="M${cx} ${fmt(oy - 4)} V${fmt(bottom + 3)}" stroke="#6c7a90" stroke-width="1.4" opacity=".55"/>
        <path d="M${fmt(cx - oh * 0.5)} ${fmt(oy + 3)} H${fmt(cx - 4)} M${fmt(cx + 4)} ${fmt(oy + 3)} H${fmt(cx + oh * 0.5)}" stroke="#eef4fc" stroke-width="1.3" opacity=".8"/>`;
      front = `<g>
        <path d="M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 1.5)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)}" fill="none" stroke="#6c7a90" stroke-width="2.2"/>
        <path d="M${fmt(cx - oh - 5)} ${fmt(oy + 2)} H${fmt(cx + oh + 5)}" stroke="${accent}" stroke-width="3" opacity=".9"/>
        <rect x="${cx - 5}" y="${fmt(oy + 0.5)}" width="10" height="7" rx="2" fill="${accent}" stroke="${accentDark}" stroke-width="1"/>
        <circle cx="${fmt(cx - oh * 0.55)}" cy="${fmt(oy + 8)}" r="2.2" fill="#6c7a90"/>
        <circle cx="${fmt(cx + oh * 0.55)}" cy="${fmt(oy + 8)}" r="2.2" fill="#6c7a90"/>
      </g>`;
      break;
    case 'royal':
      clip = `<rect x="${fmt(cx - oh - 6)}" y="${fmt(oy - 4)}" width="${fmt(oh * 2 + 12)}" height="9" rx="3" fill="#fff4e6" stroke="#e3cba8" stroke-width="1"/>
        <path d="M${fmt(cx + oh * 0.2)} ${fmt(oy + 2)} L${fmt(cx + oh * 0.55)} ${fmt(bottom + 2)}" stroke="#ffd75e" stroke-width="7" opacity=".95"/>
        <path d="M${fmt(cx + oh * 0.2)} ${fmt(oy + 2)} L${fmt(cx + oh * 0.55)} ${fmt(bottom + 2)}" stroke="#fff3b0" stroke-width="2" opacity=".8"/>`;
      front = `<g>
        <path d="M${fmt(cx - oh * 0.78)} ${fmt(oy + 5)} Q${cx} ${fmt(oy + 17)} ${fmt(cx + oh * 0.78)} ${fmt(oy + 5)}" fill="none" stroke="#ffd75e" stroke-width="2.2" stroke-dasharray="3 2.2"/>
        <circle cx="${cx}" cy="${fmt(oy + 12)}" r="4.4" fill="#ffd75e" stroke="#c98f12" stroke-width="1.2"/>
        <circle cx="${cx}" cy="${fmt(oy + 12)}" r="1.8" fill="#7cecff"/>
      </g>`;
      break;
    case 'space':
      clip = `<path d="M${fmt(cx - oh - 6)} ${fmt(oy - 4)} Q${cx} ${fmt(oy - 8)} ${fmt(cx + oh + 6)} ${fmt(oy - 4)} L${fmt(cx + oh + 6)} ${fmt(bottom + 4)} L${fmt(cx - oh - 6)} ${fmt(bottom + 4)} Z" fill="#eef2f8" stroke="#c3ccda" stroke-width="1"/>
        <rect x="${fmt(cx - oh * 0.55)}" y="${fmt(oy - 1)}" width="${fmt(oh * 1.1)}" height="14" rx="3" fill="#2c3550" stroke="#141a2c" stroke-width="1"/>
        <circle cx="${fmt(cx - oh * 0.28)}" cy="${fmt(oy + 4.5)}" r="1.7" fill="#ff6b8a"/>
        <circle cx="${cx}" cy="${fmt(oy + 4.5)}" r="1.7" fill="#ffd75e"/>
        <circle cx="${fmt(cx + oh * 0.28)}" cy="${fmt(oy + 4.5)}" r="1.7" fill="#4ad9ff"/>
        <rect x="${fmt(cx - oh * 0.42)}" y="${fmt(oy + 8)}" width="${fmt(oh * 0.84)}" height="2.4" rx="1.2" fill="#7cecff" opacity=".8"/>`;
      front = `<g>
        <rect x="${fmt(cx - oh - 4)}" y="${fmt(oy + 15)}" width="${fmt(oh * 2 + 8)}" height="5" rx="2.5" fill="#c9d3e4" stroke="#9aa8bf" stroke-width="1"/>
        <rect x="${cx - 4}" y="${fmt(oy + 15.8)}" width="8" height="3.4" rx="1.2" fill="#ffd75e"/>
      </g>`;
      break;
    default: {
      const generic = renderGenericOutfit(look, ch);
      clip = generic.clip;
      front = generic.front;
      break;
    }
  }
  return { clip, front };
}

/* ---- extras ---- */

function renderExtrasBehind(look, ch) {
  const g = ch.geo;
  const cx = ch.cx;
  const out = [];
  if (look.aura) {
    const midY = g.top + (g.bottom - g.top) * 0.55;
    out.push(`<g class="m-aura">
      <ellipse cx="${cx}" cy="${fmt(midY)}" rx="${fmt(g.halfW + 16)}" ry="${fmt((g.bottom - g.top) * 0.63)}" fill="#ffe27a" opacity=".16"/>
      <ellipse cx="${cx}" cy="${fmt(midY)}" rx="${fmt(g.halfW + 12)}" ry="${fmt((g.bottom - g.top) * 0.58)}" fill="none" stroke="#ffd75e" stroke-width="2.2" opacity=".6" stroke-dasharray="5 6"/>
    </g>`);
  }
  if (look.wings) {
    const ww = Math.min(17, g.halfW * 0.55);
    for (const s of [-1, 1]) {
      const x0 = cx + s * (g.eyeSide - 1.5);
      const y0 = g.eyeY - 1;
      const tip = x0 + s * ww;
      out.push(`<g class="m-wings">
        <path d="M${fmt(x0)} ${fmt(y0 - 2)} C${fmt(x0 + s * ww * 0.45)} ${fmt(y0 - 16)} ${fmt(tip)} ${fmt(y0 - 10)} ${fmt(tip - s * ww * 0.08)} ${fmt(y0 - 1)} C${fmt(x0 + s * ww * 0.78)} ${fmt(y0 + 2)} ${fmt(x0 + s * ww * 0.48)} ${fmt(y0 + 5)} ${fmt(x0 + s * ww * 0.2)} ${fmt(y0 + 8)} Z" fill="#ffffff" opacity=".9" stroke="#cfd9ee" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M${fmt(x0 + s * 2)} ${fmt(y0)} Q${fmt(x0 + s * ww * 0.55)} ${fmt(y0 - 6)} ${fmt(x0 + s * ww * 0.82)} ${fmt(y0 - 3)}" fill="none" stroke="#cfd9ee" stroke-width="1" opacity=".8"/>
      </g>`);
    }
  }
  if (look.tail) {
    const sx = cx + g.halfW * 0.74;
    const sy = g.bottom - 14;
    const d = `M${fmt(sx)} ${fmt(sy)} C${fmt(sx + 12)} ${fmt(sy - 2)} ${fmt(sx + 17)} ${fmt(sy - 12)} ${fmt(sx + 10)} ${fmt(sy - 19)}`;
    out.push(`<g class="m-tail">
      <path d="${d}" fill="none" stroke="${ch.bodyShade}" stroke-width="5.6" stroke-linecap="round"/>
      <path d="${d}" fill="none" stroke="${ch.body}" stroke-width="3.2" stroke-linecap="round"/>
    </g>`);
  }
  if (look.jetpack) {
    const ty = g.top + (g.bottom - g.top) * 0.3;
    const by = g.bottom - 18;
    for (const s of [-1, 1]) {
      const x = cx + s * (g.halfW + 1.5);
      out.push(`<g class="m-jetpack">
        <rect x="${fmt(x - 4.4)}" y="${fmt(ty)}" width="8.8" height="${fmt(by - ty)}" rx="4.2" fill="#8b95a6" stroke="#3b4250" stroke-width="1.3"/>
        <rect x="${fmt(x - 4.4)}" y="${fmt(ty + 4)}" width="8.8" height="4" fill="#d93a3a"/>
        <path d="M${fmt(x - 4)} ${fmt(by)} L${fmt(x + 4)} ${fmt(by)} L${fmt(x + 5.4)} ${fmt(by + 4)} L${fmt(x - 5.4)} ${fmt(by + 4)} Z" fill="#4a5160" stroke="#2a2f3a" stroke-width="1"/>
        <path d="M${fmt(x - 3.4)} ${fmt(by + 5)} Q${fmt(x)} ${fmt(by + 21)} ${fmt(x + 3.4)} ${fmt(by + 5)} Z" fill="#ff9a3d" opacity=".92"/>
        <path d="M${fmt(x - 1.8)} ${fmt(by + 5)} Q${fmt(x)} ${fmt(by + 15)} ${fmt(x + 1.8)} ${fmt(by + 5)} Z" fill="#ffe27a"/>
      </g>`);
    }
  }
  return out.join('');
}

function renderCheeks(look, ch) {
  const g = ch.geo;
  const cx = ch.cx;
  const { rx, ry } = eyeMetrics(look, g);
  const cy = g.eyeY + ry + 4.6;
  const dx = Math.min(g.eyeSide - 7, g.eyeGap + rx + 4);
  const out = [];
  if (look.blush) {
    out.push(`<ellipse cx="${fmt(cx - dx)}" cy="${fmt(cy)}" rx="4.4" ry="2.6" fill="#ff8fb6" opacity=".5"/>
      <ellipse cx="${fmt(cx + dx)}" cy="${fmt(cy)}" rx="4.4" ry="2.6" fill="#ff8fb6" opacity=".5"/>`);
  }
  if (look.freckles) {
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const fx = cx + s * (Math.min(g.eyeSide - 6, g.eyeGap + rx + 1.8) + k * 2.5);
        const fy = cy - 0.6 + (k % 2) * 1.7;
        out.push(`<circle cx="${fmt(fx)}" cy="${fmt(fy)}" r=".95" fill="${ch.ink}" opacity=".5"/>`);
      }
    }
  }
  return out.join('');
}

function renderGlasses(look, ch) {
  const g = ch.geo;
  const { rx, ry } = eyeMetrics(look, g);
  const cy = g.eyeY;
  const lx = ch.cx - g.eyeGap;
  const rxc = ch.cx + g.eyeGap;
  const r = Math.max(rx, ry) + 2.3;
  let out = '';
  if (look.blindfold) {
    const x0 = ch.cx - g.eyeSide + 1;
    const w = (g.eyeSide - 1) * 2;
    const y0 = cy - ry - 4.4;
    const h = ry * 2 + 8.8;
    out += `<g class="m-blindfold">
      <rect x="${fmt(x0)}" y="${fmt(y0)}" width="${fmt(w)}" height="${fmt(h)}" rx="4.4" fill="#1b1b25" stroke="#08080c" stroke-width="1.4"/>
      <path d="M${fmt(x0 + w * 0.18)} ${fmt(y0 + 2)} Q${fmt(x0 + w * 0.5)} ${fmt(y0 + 5)} ${fmt(x0 + w * 0.82)} ${fmt(y0 + 2)} M${fmt(x0 + w * 0.18)} ${fmt(y0 + h - 2)} Q${fmt(x0 + w * 0.5)} ${fmt(y0 + h - 5)} ${fmt(x0 + w * 0.82)} ${fmt(y0 + h - 2)}" fill="none" stroke="#3d3d52" stroke-width="1.2" opacity=".8"/>
    </g>`;
  }
  if (look.visor) {
    const vx = g.eyeGap + rx + 7;
    out += `<g class="m-visor">
      <rect x="${fmt(ch.cx - vx)}" y="${fmt(cy - ry - 4)}" width="${fmt(vx * 2)}" height="${fmt(ry * 2 + 8)}" rx="5.2" fill="rgba(56,232,255,.34)" stroke="#101826" stroke-width="2.2"/>
      <rect x="${fmt(ch.cx - vx + 3)}" y="${fmt(cy - ry - 2)}" width="${fmt(vx * 2 - 6)}" height="${fmt(ry * 2 + 4)}" rx="3.6" fill="none" stroke="#7dfcff" stroke-width="1.2" opacity=".8"/>
      <path d="M${fmt(ch.cx - vx * 0.55)} ${fmt(cy - ry - 1)} L${fmt(ch.cx - vx * 0.22)} ${fmt(cy - ry - 1)}" stroke="#fff" stroke-width="1.8" opacity=".7" stroke-linecap="round"/>
    </g>`;
  }
  if (look.eyepatch) {
    const ex = rxc;
    out += `<g class="m-eyepatch">
      <path d="M${fmt(ex - 10)} ${fmt(cy - 1)} L${fmt(ch.cx - g.eyeSide + 3)} ${fmt(cy - ry - 3)} M${fmt(ex + 10)} ${fmt(cy - 1)} L${fmt(ch.cx + g.eyeSide - 1)} ${fmt(cy - ry - 3)}" stroke="#16161e" stroke-width="2" stroke-linecap="round"/>
      <ellipse cx="${fmt(ex)}" cy="${fmt(cy)}" rx="${fmt(rx + 3.6)}" ry="${fmt(ry + 3.6)}" fill="#181820" stroke="#08080c" stroke-width="1.3"/>
      <path d="M${fmt(ex - 4)} ${fmt(cy - ry * 0.5)} Q${fmt(ex)} ${fmt(cy - ry * 0.8)} ${fmt(ex + 4)} ${fmt(cy - ry * 0.5)}" fill="none" stroke="#4a4a60" stroke-width="1.2" opacity=".8"/>
    </g>`;
  }
  if (look.glasses) {
    out += `<g class="m-glasses" fill="rgba(255,255,255,.14)" stroke="#232a3d" stroke-width="2">
      <circle cx="${fmt(lx)}" cy="${fmt(cy)}" r="${fmt(r)}"/>
      <circle cx="${fmt(rxc)}" cy="${fmt(cy)}" r="${fmt(r)}"/>
      <path d="M${fmt(lx + r)} ${fmt(cy - 0.6)} Q${ch.cx} ${fmt(cy - 2.8)} ${fmt(rxc - r)} ${fmt(cy - 0.6)}" fill="none"/>
      <path d="M${fmt(lx - r)} ${fmt(cy - 1)} L${fmt(ch.cx - g.eyeSide + 1)} ${fmt(cy - 3)} M${fmt(rxc + r)} ${fmt(cy - 1)} L${fmt(ch.cx + g.eyeSide - 1)} ${fmt(cy - 3)}" fill="none" stroke-linecap="round"/>
    </g>`;
  }
  if (look.moustache) {
    const my = g.mouthY;
    out += `<g class="m-moustache">
      <path d="M${fmt(ch.cx - 10)} ${fmt(my - 4)} Q${fmt(ch.cx - 5)} ${fmt(my - 7)} ${fmt(ch.cx)} ${fmt(my - 3.6)} Q${fmt(ch.cx + 5)} ${fmt(my - 7)} ${fmt(ch.cx + 10)} ${fmt(my - 4)} Q${fmt(ch.cx + 6)} ${fmt(my + 1.4)} ${fmt(ch.cx)} ${fmt(my - 0.6)} Q${fmt(ch.cx - 6)} ${fmt(my + 1.4)} ${fmt(ch.cx - 10)} ${fmt(my - 4)} Z" fill="#3a2a22" stroke="#1c130f" stroke-width="1"/>
    </g>`;
  }
  if (look.beard) {
    const my = g.mouthY;
    const chinY = Math.min(g.bottom - 2, my + 17);
    out += `<g class="m-beard">
      <path d="M${fmt(ch.cx - 12)} ${fmt(my - 2)} Q${fmt(ch.cx - 15)} ${fmt(my + 10)} ${fmt(ch.cx)} ${fmt(chinY)} Q${fmt(ch.cx + 15)} ${fmt(my + 10)} ${fmt(ch.cx + 12)} ${fmt(my - 2)} Q${fmt(ch.cx + 7)} ${fmt(my + 5)} ${fmt(ch.cx)} ${fmt(my + 4)} Q${fmt(ch.cx - 7)} ${fmt(my + 5)} ${fmt(ch.cx - 12)} ${fmt(my - 2)} Z" fill="#4a3324" stroke="#2a1a10" stroke-width="1.1"/>
      <path d="M${fmt(ch.cx - 12)} ${fmt(my - 2)} Q${fmt(ch.cx - 16)} ${fmt(my - 8)} ${fmt(ch.cx - 17)} ${fmt(cy + 2)} L${fmt(ch.cx - 13)} ${fmt(cy + 3)} Q${fmt(ch.cx - 11)} ${fmt(my - 7)} ${fmt(ch.cx - 8)} ${fmt(my - 6)} Z M${fmt(ch.cx + 12)} ${fmt(my - 2)} Q${fmt(ch.cx + 16)} ${fmt(my - 8)} ${fmt(ch.cx + 17)} ${fmt(cy + 2)} L${fmt(ch.cx + 13)} ${fmt(cy + 3)} Q${fmt(ch.cx + 11)} ${fmt(my - 7)} ${fmt(ch.cx + 8)} ${fmt(my - 6)} Z" fill="#4a3324" stroke="#2a1a10" stroke-width="1"/>
    </g>`;
  }
  if (look.monocle) {
    const mr = Math.max(rx, ry) + 3.2;
    out += `<g class="m-monocle">
      <circle cx="${fmt(rxc)}" cy="${fmt(cy)}" r="${fmt(mr)}" fill="rgba(255,244,190,.18)" stroke="#ffd75e" stroke-width="2.4"/>
      <circle cx="${fmt(rxc)}" cy="${fmt(cy)}" r="${fmt(mr - 1.2)}" fill="none" stroke="#fff3b0" stroke-width=".9" opacity=".8"/>
      <path d="M${fmt(rxc + mr * 0.72)} ${fmt(cy + mr * 0.74)} Q${fmt(rxc + mr * 1.2)} ${fmt(cy + mr * 2.2)} ${fmt(rxc + 2)} ${fmt(cy + mr * 2.9)}" fill="none" stroke="#ffd75e" stroke-width="1.5" stroke-linecap="round"/>
    </g>`;
  }
  return out;
}

function renderSparkles(look, ch) {
  if (!look.sparkles) return '';
  const g = ch.geo;
  const cx = ch.cx;
  const pts = [
    [cx - g.halfW - 8, g.top + 2, 4.6],
    [cx + g.halfW + 7, g.top + 16, 5.2],
    [cx + g.halfW - 3, g.bottom - 24, 3.8],
    [cx - g.halfW + 3, g.top + 26, 3.4],
  ];
  return `<g class="m-sparkles">${pts
    .map(([x, y, r], i) => {
      const px = Math.max(8, Math.min(92, x));
      const py = Math.max(8, Math.min(100, y));
      return `<path class="m-sparkle m-sparkle-${i}" d="${starPath(px, py, r, r * 0.3, 4)}" fill="${i % 2 ? '#fff6c9' : '#ffe27a'}"/>`;
    })
    .join('')}</g>`;
}


let avUid = 0;

export function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/* Animated full-body mascot: a little creature that walks in place (legs,
   arms, body bounce), blinks, wiggles its headwear and chatters while its
   bot is replying. Each seed gets deterministic colours, timing offsets and
   micro-variation so a list of bots never moves in lockstep. */
export function characterSvg(seed, size = 64, extraClass = '', appearance = null) {
  const ch = resolveCharacter(seed, appearance);
  const look = ch.look;
  const g = ch.geo;
  const id = `av${++avUid}`;
  const blink = (3.4 + (ch.h % 27) / 10).toFixed(2);
  const bob = (2.8 + (ch.h % 19) / 10).toFixed(2);
  const phase = `-${((ch.h % 43) / 10).toFixed(1)}s`;
  const walkBase = LOOK_WALK_SPEED[look.walk] || 1.05;
  const walkDur = (walkBase * (0.9 + (ch.h % 7) * 0.035)).toFixed(2);
  const stepPhase = `-${((ch.h % 31) / 10).toFixed(1)}s`;
  const cx = ch.cx;
  const shLx = cx - g.shoulderHalf;
  const shRx = cx + g.shoulderHalf;
  const legLX = cx - g.hipX;
  const legRX = cx + g.hipX;
  const aW = g.armW;
  const aL = g.armLen;
  const topBehind = renderTopBehind(look, ch, id);
  const topFront = renderTopFront(look, ch, id);
  const outfit = renderOutfitFront(look, ch);
  const eyeY = fmt(g.eyeY);
  const armY = fmt(g.shoulderY);
  const legY = fmt(g.hipY);
  const redGloves = look.outfit === 'spideysuit' || look.character === 'saitama';
  const footFill = redGloves ? '#d92b2b' : ch.limbDeep;
  const handL = redGloves ? '#d92b2b' : look.character === 'thanos' ? '#e8c34a' : null;
  const handR = redGloves ? '#d92b2b' : null;
  const handEdge = (fill) => fill === '#e8c34a' ? '#8f6a10' : '#7a0f0f';
  return `<svg xmlns="http://www.w3.org/2000/svg" class="mascot ${extraClass}" width="${size}" height="${size}" viewBox="0 0 100 112" preserveAspectRatio="xMidYMid meet" style="--blink:${blink}s;--bob:${bob}s;--phase:${phase};--walk-dur:${walkDur}s;--step-phase:${stepPhase};--eye-y:${eyeY}px;--arm-lx:${fmt(shLx)}px;--arm-rx:${fmt(shRx)}px;--arm-y:${armY}px;--leg-lx:${fmt(legLX)}px;--leg-rx:${fmt(legRX)}px;--leg-y:${legY}px" data-build="${look.build}" data-walk="${look.walk}" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="${id}g" x1="0.15" y1="0" x2="0.85" y2="1">
        <stop offset="0" stop-color="${ch.bodyLight}"/>
        <stop offset="0.42" stop-color="${ch.body}"/>
        <stop offset="1" stop-color="${ch.bodyShade}"/>
      </linearGradient>
      <linearGradient id="${id}l" x1="0.15" y1="0" x2="0.85" y2="1">
        <stop offset="0" stop-color="${ch.limbLight}"/>
        <stop offset="0.42" stop-color="${ch.limb}"/>
        <stop offset="1" stop-color="${ch.limbShade}"/>
      </linearGradient>
      <radialGradient id="${id}e" cx="0.38" cy="0.28" r="0.86">
        <stop offset="0" stop-color="${mixHexColor(ch.eye, '#ffffff', 0.55)}"/>
        <stop offset="0.55" stop-color="${ch.eye}"/>
        <stop offset="1" stop-color="${ch.eyeLo}"/>
      </radialGradient>
      <radialGradient id="${id}s" cx="0.28" cy="0.16" r="0.86">
        <stop offset="0" stop-color="#ffffff" stop-opacity="0.36"/>
        <stop offset="0.5" stop-color="#ffffff" stop-opacity="0.04"/>
        <stop offset="1" stop-color="#1a0c22" stop-opacity="0.22"/>
      </radialGradient>
      <clipPath id="${id}c"><path d="${g.path}"/></clipPath>
    </defs>
    <ellipse class="m-shadow" cx="${cx}" cy="105.6" rx="${fmt(g.shadowRx)}" ry="4" fill="#07060c" opacity="0.32"/>
    <g class="m-char m-walk-${look.walk}">
      ${renderExtrasBehind(look, ch)}
      ${renderOutfitBehind(look, ch)}
      <g class="m-legs">
        <g class="m-leg m-leg-l" style="transform-origin:${fmt(legLX)}px ${legY}px">
          <rect x="${fmt(legLX - g.legW / 2)}" y="${fmt(g.hipY - 5)}" width="${fmt(g.legW)}" height="${fmt(g.legLen + 5)}" rx="${fmt(g.legW / 2)}" fill="${ch.limbShade}"/>
          <ellipse cx="${fmt(legLX)}" cy="${fmt(g.hipY + g.legLen - 1.6)}" rx="${fmt(g.legW / 2 + 0.6)}" ry="3.3" fill="${footFill}"/>
        </g>
        <g class="m-leg m-leg-r" style="transform-origin:${fmt(legRX)}px ${legY}px">
          <rect x="${fmt(legRX - g.legW / 2)}" y="${fmt(g.hipY - 5)}" width="${fmt(g.legW)}" height="${fmt(g.legLen + 5)}" rx="${fmt(g.legW / 2)}" fill="${ch.limbShade}"/>
          <ellipse cx="${fmt(legRX)}" cy="${fmt(g.hipY + g.legLen - 1.6)}" rx="${fmt(g.legW / 2 + 0.6)}" ry="3.3" fill="${footFill}"/>
        </g>
      </g>
      <g class="m-arms">
        <g class="m-arm m-arm-l" style="transform-origin:${fmt(shLx)}px ${armY}px">
          <g transform="rotate(36 ${fmt(shLx)} ${armY})">
            <rect x="${fmt(shLx - aW / 2)}" y="${fmt(g.shoulderY - aW / 2)}" width="${fmt(aW)}" height="${fmt(aL + aW)}" rx="${fmt(aW / 2)}" fill="url(#${id}l)"/>
            ${handL ? `<circle cx="${fmt(shLx)}" cy="${fmt(g.shoulderY + aL + aW / 2)}" r="${fmt(aW / 2)}" fill="${handL}" stroke="${handEdge(handL)}" stroke-width=".8"/>` : ''}
            <path d="M${fmt(shLx - aW * 0.18)} ${fmt(g.shoulderY + aL * 0.35)} V${fmt(g.shoulderY + aL * 0.82)}" stroke="${ch.limbLight}" stroke-opacity=".35" stroke-width="1.4" stroke-linecap="round"/>
          </g>
        </g>
        <g class="m-arm m-arm-r" style="transform-origin:${fmt(shRx)}px ${armY}px">
          <g transform="rotate(-36 ${fmt(shRx)} ${armY})">
            <rect x="${fmt(shRx - aW / 2)}" y="${fmt(g.shoulderY - aW / 2)}" width="${fmt(aW)}" height="${fmt(aL + aW)}" rx="${fmt(aW / 2)}" fill="url(#${id}l)"/>
            ${handR ? `<circle cx="${fmt(shRx)}" cy="${fmt(g.shoulderY + aL + aW / 2)}" r="${fmt(aW / 2)}" fill="${handR}" stroke="${handEdge(handR)}" stroke-width=".8"/>` : ''}
            <path d="M${fmt(shRx + aW * 0.18)} ${fmt(g.shoulderY + aL * 0.35)} V${fmt(g.shoulderY + aL * 0.82)}" stroke="${ch.limbLight}" stroke-opacity=".35" stroke-width="1.4" stroke-linecap="round"/>
          </g>
        </g>
      </g>
      <g class="m-body">
        ${topBehind}
        <path class="m-body-shape" d="${g.path}" fill="url(#${id}g)"/>
        <path d="${g.path}" fill="url(#${id}s)"/>
        <g clip-path="url(#${id}c)">
          ${renderPattern(look, ch)}
          ${outfit.clip}
        </g>
        ${outfit.front}
        ${topFront}
        ${renderCheeks(look, ch)}
        ${renderEyes(look, ch, id)}
        ${renderMouth(look, ch)}
        ${renderCharacterDetails(look, ch)}
        ${renderFaceMasks(look, ch, id)}
        ${renderGlasses(look, ch)}
      </g>
    </g>
    ${renderSparkles(look, ch)}
  </svg>`;
}

/* Keep the historic signature: avatarSvg(seed, size, round, extraClass, appearance). */
export function avatarSvg(seed, size = 64, round = true, extraClass = '', appearance = null) {
  return characterSvg(seed, size, extraClass, appearance);
}
