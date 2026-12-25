/* Nova sounds — original WebAudio-synthesised tones (no audio assets needed).
 * Volumes live in settings.sound and are read lazily on every play so changes
 * in Settings apply immediately. Sounds never stack: repeated triggers of the
 * same sound inside a short window are coalesced. */

let getSettings = () => ({});
let ctx = null;
let unlocked = false;
const lastAt = new Map();

/** Each sound is a tiny sequence of shaped oscillator notes. */
const SOUNDS = {
  // --- interface ---
  'ui.tap': { cat: 'interface', notes: [[520, 0, 0.045, 'sine', 0.10]] },
  'ui.toggle': { cat: 'interface', notes: [[440, 0, 0.05, 'triangle', 0.10], [660, 0.045, 0.06, 'triangle', 0.08]] },
  'ui.confirm': { cat: 'interface', notes: [[523, 0, 0.05, 'sine', 0.10], [784, 0.05, 0.06, 'sine', 0.09], [1046, 0.11, 0.1, 'sine', 0.08]] },
  'ui.open': { cat: 'interface', notes: [[392, 0, 0.07, 'sine', 0.10], [587, 0.06, 0.09, 'sine', 0.09]] },
  'ui.close': { cat: 'interface', notes: [[587, 0, 0.06, 'sine', 0.08], [392, 0.05, 0.08, 'sine', 0.08]] },
  'chat.send': { cat: 'interface', notes: [[660, 0, 0.06, 'sine', 0.11], [880, 0.055, 0.09, 'sine', 0.09]] },
  'chat.receive': { cat: 'interface', notes: [[784, 0, 0.07, 'sine', 0.09], [1046, 0.07, 0.11, 'sine', 0.08]] },
  // --- notifications ---
  'notify.info': { cat: 'notification', notes: [[784, 0, 0.08, 'sine', 0.10], [988, 0.09, 0.12, 'sine', 0.09]] },
  'notify.success': { cat: 'notification', notes: [[523, 0, 0.09, 'triangle', 0.10], [659, 0.09, 0.09, 'triangle', 0.10], [784, 0.18, 0.16, 'triangle', 0.11]] },
  'notify.warn': { cat: 'notification', notes: [[440, 0, 0.11, 'triangle', 0.11], [349, 0.12, 0.16, 'triangle', 0.10]] },
  'notify.error': { cat: 'notification', notes: [[220, 0, 0.16, 'sawtooth', 0.07], [196, 0.16, 0.22, 'sawtooth', 0.06]] },
  'task.done': { cat: 'notification', notes: [[523, 0, 0.08, 'sine', 0.10], [659, 0.08, 0.08, 'sine', 0.10], [784, 0.16, 0.08, 'sine', 0.10], [1046, 0.24, 0.2, 'sine', 0.11]] },
  'approval.request': { cat: 'notification', notes: [[698, 0, 0.1, 'triangle', 0.11], [698, 0.14, 0.1, 'triangle', 0.10], [880, 0.28, 0.18, 'triangle', 0.10]] },
  'question.ask': { cat: 'notification', notes: [[587, 0, 0.09, 'sine', 0.10], [740, 0.1, 0.12, 'sine', 0.10], [880, 0.22, 0.16, 'sine', 0.09]] },
  'live.ack': { cat: 'interface', notes: [[740, 0, 0.05, 'sine', 0.08], [988, 0.05, 0.07, 'sine', 0.07]] },
  'afk.on': { cat: 'notification', notes: [[392, 0, 0.1, 'sine', 0.09], [523, 0.1, 0.1, 'sine', 0.09], [659, 0.2, 0.16, 'sine', 0.09]] },
  'afk.off': { cat: 'notification', notes: [[659, 0, 0.1, 'sine', 0.09], [523, 0.1, 0.1, 'sine', 0.09], [392, 0.2, 0.16, 'sine', 0.09]] },
  'lockin.start': { cat: 'notification', notes: [[262, 0, 0.16, 'triangle', 0.11], [392, 0.14, 0.16, 'triangle', 0.11], [523, 0.28, 0.18, 'triangle', 0.11], [784, 0.44, 0.3, 'sine', 0.11]] },
  'lockin.complete': { cat: 'notification', notes: [[523, 0, 0.12, 'sine', 0.11], [659, 0.12, 0.12, 'sine', 0.11], [784, 0.24, 0.12, 'sine', 0.11], [1046, 0.36, 0.34, 'sine', 0.12]] },
  // --- agent families ---
  'family.new': { cat: 'character', notes: [[523, 0, 0.09, 'sine', 0.10], [659, 0.09, 0.09, 'sine', 0.10], [880, 0.18, 0.14, 'triangle', 0.10]] },
  'family.stage': { cat: 'notification', notes: [[587, 0, 0.09, 'sine', 0.10], [784, 0.09, 0.09, 'sine', 0.10], [988, 0.18, 0.16, 'sine', 0.10], [1175, 0.3, 0.2, 'sine', 0.09]] },
  // --- companion / character ---
  'pet.happy': { cat: 'character', notes: [[880, 0, 0.07, 'sine', 0.10], [1175, 0.07, 0.1, 'sine', 0.09]] },
  'pick.up': { cat: 'character', notes: [[523, 0, 0.06, 'sine', 0.09], [784, 0.06, 0.09, 'sine', 0.08]] },
  'drop.thud': { cat: 'character', notes: [[160, 0, 0.09, 'sine', 0.12], [110, 0.03, 0.12, 'sine', 0.10]] },
  'egg.sparkle': { cat: 'character', notes: [[1046, 0, 0.06, 'sine', 0.08], [1318, 0.06, 0.06, 'sine', 0.08], [1568, 0.12, 0.14, 'sine', 0.08]] },
  // --- companion sound packs (profile-specific pet / drop / egg) ---
  'pet.spider': { cat: 'character', notes: [[980, 0, 0.05, 'triangle', 0.09], [1480, 0.05, 0.07, 'sine', 0.08], [1170, 0.11, 0.06, 'sine', 0.07]] },
  'pet.naruto': { cat: 'character', notes: [[523, 0, 0.06, 'triangle', 0.10], [659, 0.05, 0.06, 'triangle', 0.09], [784, 0.1, 0.08, 'triangle', 0.09], [1046, 0.16, 0.12, 'sine', 0.08]] },
  'pet.ironman': { cat: 'character', notes: [[196, 0, 0.08, 'sawtooth', 0.07], [392, 0.06, 0.08, 'square', 0.05], [784, 0.12, 0.1, 'sine', 0.08]] },
  'pet.batman': { cat: 'character', notes: [[147, 0, 0.1, 'triangle', 0.12], [110, 0.08, 0.14, 'sine', 0.10]] },
  'pet.sonic': { cat: 'character', notes: [[1046, 0, 0.05, 'square', 0.05], [1568, 0.04, 0.05, 'square', 0.05], [2093, 0.08, 0.12, 'sine', 0.07]] },
  'pet.wizard': { cat: 'character', notes: [[784, 0, 0.06, 'sine', 0.08], [1175, 0.05, 0.06, 'sine', 0.08], [1568, 0.1, 0.08, 'sine', 0.08], [2093, 0.17, 0.14, 'triangle', 0.06]] },
  'pet.robot': { cat: 'character', notes: [[220, 0, 0.05, 'square', 0.06], [440, 0.06, 0.05, 'square', 0.06], [220, 0.13, 0.08, 'square', 0.05]] },
  'pet.anime': { cat: 'character', notes: [[659, 0, 0.06, 'triangle', 0.09], [988, 0.05, 0.06, 'triangle', 0.09], [1318, 0.1, 0.12, 'sine', 0.08], [1760, 0.18, 0.12, 'sine', 0.06]] },
  'pet.nova': { cat: 'character', notes: [[880, 0, 0.07, 'sine', 0.10], [1175, 0.07, 0.1, 'sine', 0.09], [1568, 0.16, 0.12, 'sine', 0.07]] },
  'egg.spider': { cat: 'character', notes: [[392, 0, 0.05, 'triangle', 0.09], [587, 0.05, 0.05, 'triangle', 0.08], [784, 0.1, 0.08, 'sine', 0.08], [1175, 0.18, 0.12, 'sine', 0.07]] },
  'egg.naruto': { cat: 'character', notes: [[440, 0, 0.05, 'triangle', 0.09], [660, 0.05, 0.05, 'triangle', 0.09], [880, 0.1, 0.05, 'triangle', 0.09], [1320, 0.16, 0.14, 'sine', 0.08]] },
  'egg.ironman': { cat: 'character', notes: [[130, 0, 0.16, 'sawtooth', 0.06], [196, 0.12, 0.16, 'sawtooth', 0.06], [98, 0.26, 0.2, 'sawtooth', 0.07], [1568, 0.34, 0.16, 'sine', 0.07]] },
  'egg.batman': { cat: 'character', notes: [[196, 0, 0.12, 'triangle', 0.10], [147, 0.12, 0.18, 'triangle', 0.10], [98, 0.28, 0.26, 'sine', 0.10]] },
  'egg.sonic': { cat: 'character', notes: [[523, 0, 0.04, 'square', 0.05], [784, 0.04, 0.04, 'square', 0.05], [1046, 0.08, 0.04, 'square', 0.05], [1568, 0.12, 0.08, 'square', 0.05], [2093, 0.2, 0.14, 'sine', 0.07]] },
  'egg.wizard': { cat: 'character', notes: [[659, 0, 0.06, 'sine', 0.08], [988, 0.06, 0.06, 'sine', 0.08], [1318, 0.12, 0.06, 'sine', 0.08], [1976, 0.18, 0.2, 'triangle', 0.07]] },
  'egg.robot': { cat: 'character', notes: [[330, 0, 0.07, 'square', 0.06], [330, 0.12, 0.05, 'square', 0.05], [494, 0.2, 0.08, 'square', 0.06], [659, 0.3, 0.14, 'sine', 0.07]] },
  'egg.anime': { cat: 'character', notes: [[784, 0, 0.06, 'triangle', 0.09], [1175, 0.05, 0.06, 'triangle', 0.09], [1568, 0.1, 0.06, 'triangle', 0.09], [2093, 0.16, 0.16, 'sine', 0.08], [1568, 0.32, 0.2, 'sine', 0.07]] },
  // --- character rig moves: cast whoosh and landing impact ---
  'move.web': { cat: 'character', notes: [[1318, 0, 0.05, 'triangle', 0.08], [988, 0.05, 0.05, 'triangle', 0.08], [1480, 0.1, 0.08, 'sine', 0.07]] },
  'move.ninja': { cat: 'character', notes: [[440, 0, 0.05, 'triangle', 0.09], [660, 0.04, 0.05, 'sine', 0.08], [330, 0.09, 0.06, 'sine', 0.07]] },
  'move.portal': { cat: 'character', notes: [[392, 0, 0.14, 'sine', 0.07], [523, 0.08, 0.14, 'sine', 0.07], [784, 0.16, 0.16, 'sine', 0.06]] },
  'move.flight': { cat: 'character', notes: [[196, 0, 0.12, 'sawtooth', 0.05], [262, 0.08, 0.14, 'sawtooth', 0.05], [392, 0.18, 0.14, 'sine', 0.06]] },
  'move.jet': { cat: 'character', notes: [[147, 0, 0.14, 'sawtooth', 0.06], [196, 0.1, 0.14, 'sawtooth', 0.06], [294, 0.22, 0.16, 'sawtooth', 0.05]] },
  'move.dash': { cat: 'character', notes: [[1046, 0, 0.04, 'sawtooth', 0.05], [659, 0.04, 0.05, 'sawtooth', 0.05], [440, 0.09, 0.08, 'sine', 0.06]] },
  'move.roll': { cat: 'character', notes: [[349, 0, 0.06, 'square', 0.05], [523, 0.05, 0.06, 'square', 0.05], [784, 0.1, 0.08, 'triangle', 0.07]] },
  'move.wave': { cat: 'character', notes: [[587, 0, 0.08, 'sine', 0.08], [784, 0.06, 0.08, 'sine', 0.07], [1175, 0.12, 0.12, 'sine', 0.06]] },
  'move.leap': { cat: 'character', notes: [[220, 0, 0.06, 'triangle', 0.10], [440, 0.05, 0.08, 'triangle', 0.09], [660, 0.12, 0.1, 'sine', 0.07]] },
  'move.float': { cat: 'character', notes: [[784, 0, 0.08, 'sine', 0.07], [988, 0.08, 0.08, 'sine', 0.07], [1175, 0.16, 0.14, 'sine', 0.06]] },
  'move.skip': { cat: 'character', notes: [[659, 0, 0.05, 'sine', 0.08], [880, 0.07, 0.05, 'sine', 0.08], [1109, 0.14, 0.08, 'sine', 0.07]] },
  'move.stride': { cat: 'character', notes: [[294, 0, 0.04, 'triangle', 0.08], [392, 0.07, 0.04, 'triangle', 0.08], [294, 0.14, 0.05, 'triangle', 0.07]] },
  'move.grapple': { cat: 'character', notes: [[659, 0, 0.04, 'sawtooth', 0.05], [523, 0.05, 0.05, 'triangle', 0.07], [1046, 0.11, 0.08, 'sine', 0.07]] },
  'move.stretch': { cat: 'character', notes: [[330, 0, 0.1, 'triangle', 0.09], [494, 0.08, 0.1, 'triangle', 0.08], [740, 0.18, 0.12, 'sine', 0.07]] },
  'land.web': { cat: 'character', notes: [[220, 0, 0.06, 'sine', 0.10], [880, 0.02, 0.05, 'triangle', 0.07], [1175, 0.09, 0.08, 'sine', 0.06]] },
  'land.ninja': { cat: 'character', notes: [[196, 0, 0.07, 'triangle', 0.10], [392, 0.04, 0.05, 'square', 0.05], [784, 0.1, 0.08, 'sine', 0.06]] },
  'land.portal': { cat: 'character', notes: [[330, 0, 0.1, 'sine', 0.08], [494, 0.07, 0.1, 'sine', 0.07], [659, 0.15, 0.12, 'sine', 0.06]] },
  'land.flight': { cat: 'character', notes: [[130, 0, 0.12, 'sine', 0.12], [98, 0.06, 0.14, 'sine', 0.10], [392, 0.14, 0.08, 'triangle', 0.06]] },
  'land.jet': { cat: 'character', notes: [[98, 0, 0.14, 'sawtooth', 0.07], [82, 0.08, 0.16, 'sine', 0.10], [330, 0.18, 0.08, 'triangle', 0.06]] },
  'land.dash': { cat: 'character', notes: [[196, 0, 0.06, 'triangle', 0.10], [523, 0.03, 0.05, 'triangle', 0.07], [784, 0.08, 0.06, 'sine', 0.06]] },
  'land.roll': { cat: 'character', notes: [[160, 0, 0.07, 'triangle', 0.10], [392, 0.05, 0.05, 'sine', 0.07], [523, 0.1, 0.07, 'sine', 0.06]] },
  'land.wave': { cat: 'character', notes: [[330, 0, 0.08, 'sine', 0.09], [440, 0.05, 0.06, 'sine', 0.07], [740, 0.1, 0.1, 'sine', 0.06]] },
  'land.leap': { cat: 'character', notes: [[110, 0, 0.09, 'sine', 0.12], [165, 0.04, 0.09, 'sine', 0.09], [330, 0.1, 0.08, 'triangle', 0.06]] },
  'land.float': { cat: 'character', notes: [[523, 0, 0.08, 'sine', 0.08], [659, 0.06, 0.08, 'sine', 0.07], [880, 0.12, 0.12, 'sine', 0.06]] },
  'land.skip': { cat: 'character', notes: [[523, 0, 0.05, 'sine', 0.09], [659, 0.05, 0.05, 'sine', 0.08], [523, 0.1, 0.06, 'sine', 0.07]] },
  'land.stride': { cat: 'character', notes: [[196, 0, 0.05, 'triangle', 0.09], [262, 0.04, 0.05, 'triangle', 0.08], [392, 0.08, 0.06, 'sine', 0.06]] },
  'land.grapple': { cat: 'character', notes: [[147, 0, 0.06, 'sawtooth', 0.06], [262, 0.03, 0.05, 'triangle', 0.08], [659, 0.08, 0.08, 'sine', 0.06]] },
  'land.stretch': { cat: 'character', notes: [[262, 0, 0.07, 'triangle', 0.10], [392, 0.04, 0.06, 'triangle', 0.08], [523, 0.09, 0.08, 'sine', 0.07]] },
  'move.symbiote': { cat: 'character', notes: [[146, 0, 0.12, 'sawtooth', 0.07], [220, 0.06, 0.1, 'triangle', 0.07], [330, 0.14, 0.14, 'sine', 0.06]] },
  'land.symbiote': { cat: 'character', notes: [[110, 0, 0.1, 'sawtooth', 0.08], [165, 0.05, 0.1, 'triangle', 0.08], [247, 0.12, 0.1, 'sine', 0.06]] },
  'move.blade': { cat: 'character', notes: [[1760, 0, 0.04, 'triangle', 0.06], [1318, 0.035, 0.05, 'sawtooth', 0.05], [988, 0.08, 0.08, 'sine', 0.06]] },
  'land.blade': { cat: 'character', notes: [[1318, 0, 0.04, 'triangle', 0.07], [880, 0.03, 0.05, 'triangle', 0.07], [196, 0.07, 0.08, 'sine', 0.08]] },
  'move.thunder': { cat: 'character', notes: [[880, 0, 0.03, 'square', 0.06], [1760, 0.02, 0.04, 'sawtooth', 0.05], [440, 0.08, 0.1, 'triangle', 0.07]] },
  'land.thunder': { cat: 'character', notes: [[98, 0, 0.14, 'sawtooth', 0.1], [196, 0.04, 0.1, 'square', 0.05], [523, 0.12, 0.08, 'triangle', 0.06]] },
  'move.smash': { cat: 'character', notes: [[131, 0, 0.1, 'triangle', 0.1], [196, 0.05, 0.08, 'square', 0.06], [98, 0.12, 0.12, 'sine', 0.09]] },
  'land.smash': { cat: 'character', notes: [[73, 0, 0.16, 'sine', 0.13], [110, 0.05, 0.14, 'triangle', 0.1], [220, 0.12, 0.1, 'sawtooth', 0.05]] },
  'move.shield': { cat: 'character', notes: [[660, 0, 0.04, 'triangle', 0.08], [990, 0.04, 0.05, 'triangle', 0.08], [1320, 0.09, 0.08, 'sine', 0.06]] },
  'land.shield': { cat: 'character', notes: [[392, 0, 0.05, 'triangle', 0.09], [784, 0.04, 0.05, 'triangle', 0.08], [523, 0.09, 0.08, 'sine', 0.07]] },
  'move.shadow': { cat: 'character', notes: [[196, 0, 0.07, 'sine', 0.08], [294, 0.05, 0.07, 'triangle', 0.06], [146, 0.12, 0.1, 'sine', 0.07]] },
  'land.shadow': { cat: 'character', notes: [[131, 0, 0.08, 'sine', 0.1], [262, 0.04, 0.06, 'triangle', 0.07], [392, 0.1, 0.08, 'sine', 0.06]] },
  'move.arrow': { cat: 'character', notes: [[1480, 0, 0.03, 'sawtooth', 0.05], [988, 0.04, 0.04, 'triangle', 0.07], [784, 0.09, 0.06, 'sine', 0.06]] },
  'land.arrow': { cat: 'character', notes: [[988, 0, 0.04, 'triangle', 0.07], [659, 0.04, 0.05, 'triangle', 0.07], [294, 0.09, 0.07, 'sine', 0.07]] },
  'move.chaos': { cat: 'character', notes: [[523, 0, 0.12, 'sawtooth', 0.05], [740, 0.07, 0.12, 'triangle', 0.06], [988, 0.14, 0.14, 'sine', 0.07]] },
  'land.chaos': { cat: 'character', notes: [[659, 0, 0.09, 'sawtooth', 0.05], [494, 0.06, 0.09, 'triangle', 0.07], [330, 0.13, 0.12, 'sine', 0.08]] },
  'move.ice': { cat: 'character', notes: [[1175, 0, 0.08, 'sine', 0.07], [1568, 0.06, 0.08, 'sine', 0.07], [2093, 0.12, 0.14, 'triangle', 0.05]] },
  'land.ice': { cat: 'character', notes: [[1568, 0, 0.06, 'sine', 0.07], [1175, 0.05, 0.07, 'triangle', 0.06], [784, 0.11, 0.12, 'sine', 0.07]] },
  'status.celebrate': { cat: 'character', notes: [[659, 0, 0.08, 'triangle', 0.10], [880, 0.07, 0.08, 'triangle', 0.10], [1318, 0.14, 0.1, 'triangle', 0.09], [1760, 0.24, 0.2, 'sine', 0.08]] },
};

export const SOUND_NAMES = Object.keys(SOUNDS);

/** Sound packs: character profiles map to characteristic pet / egg / drop cues. */
export const SOUND_PACKS = {
  spider: { pet: 'pet.spider', egg: 'egg.spider' },
  naruto: { pet: 'pet.naruto', egg: 'egg.naruto' },
  ironman: { pet: 'pet.ironman', egg: 'egg.ironman' },
  batman: { pet: 'pet.batman', egg: 'egg.batman' },
  sonic: { pet: 'pet.sonic', egg: 'egg.sonic' },
  wizard: { pet: 'pet.wizard', egg: 'egg.wizard' },
  robot: { pet: 'pet.robot', egg: 'egg.robot' },
  anime: { pet: 'pet.anime', egg: 'egg.anime' },
  nova: { pet: 'pet.nova', egg: 'egg.sparkle' },
};
const RIGS = ['web','ninja','portal','flight','jet','dash','roll','wave','leap','float','skip','stride','grapple','stretch','symbiote','blade','thunder','smash','shield','shadow','arrow','chaos','ice'];
export const RIG_SOUNDS = Object.fromEntries(RIGS.map((rig) => [rig, { move: `move.${rig}`, land: `land.${rig}` }]));

export function soundCategory(name) {
  return SOUNDS[name]?.cat || null;
}
export function hasSound(name) {
  return Object.hasOwn(SOUNDS, name);
}
export function soundsByCategory(category) {
  return Object.keys(SOUNDS).filter((n) => SOUNDS[n].cat === category);
}

function audioCtor() {
  return typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
}

function ensureCtx() {
  if (ctx) return ctx;
  const Ctor = audioCtor();
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    ctx = null;
  }
  return ctx;
}

function unlock() {
  const c = ensureCtx();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  unlocked = true;
}

/** Wire a one-time user-gesture unlock so browsers allow audio later. */
export function initSounds(getter) {
  if (typeof getter === 'function') getSettings = getter;
  if (typeof window === 'undefined' || unlocked) return;
  const onGesture = () => {
    unlock();
    window.removeEventListener('pointerdown', onGesture, true);
    window.removeEventListener('keydown', onGesture, true);
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
}

/** Effective volume for a category (0..1), 0 when muted/disabled. */
export function categoryVolume(category = 'interface') {
  const s = getSettings() || {};
  const snd = s.sound || {};
  if (snd.muted === true) return 0;
  if (snd[`${category}Muted`] === true) return 0;
  const master = clamp01(snd.master, 0.7);
  const cat = clamp01(snd[category], 0.6);
  return master * cat;
}

function clamp01(v, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

/**
 * Play a named sound. Returns true when it was actually scheduled.
 * Options: { category, gain, minIntervalMs, force }
 */
export function playSound(name, opts = {}) {
  const def = SOUNDS[name];
  if (!def) return false;
  const settings = getSettings() || {};
  if (settings.sound?.muted === true) return false;
  const cat = opts.category || def.cat;
  const vol = categoryVolume(cat) * (Number.isFinite(opts.gain) ? opts.gain : 1);
  if (vol <= 0.001) return false;
  const now = Date.now();
  const gap = Number.isFinite(opts.minIntervalMs) ? opts.minIntervalMs : 70;
  if (!opts.force && now - (lastAt.get(name) || 0) < gap) return false;
  lastAt.set(name, now);
  const c = ensureCtx();
  if (!c) return false;
  if (c.state === 'suspended') c.resume().catch(() => {});
  if (c.state === 'closed') {
    ctx = null;
    return false;
  }
  try {
    const base = c.currentTime + 0.01;
    for (const [freq, offset, dur, type, amp] of def.notes) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, base + offset);
      const peak = Math.max(0.0001, vol * (amp || 0.1));
      gain.gain.setValueAtTime(0.0001, base + offset);
      gain.gain.exponentialRampToValueAtTime(peak, base + offset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, base + offset + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(base + offset);
      osc.stop(base + offset + dur + 0.03);
    }
    return true;
  } catch {
    return false;
  }
}
