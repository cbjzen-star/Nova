import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readJson, writeJson, uid, nowIso } from './util.js';
import { cleanEfficiency } from './efficiency.js';
import {
  DEFAULT_BOT_APPEARANCE,
  ACT_KEYS,
  LOOK_TOP_KEYS,
  LOOK_OUTFIT_KEYS,
  LOOK_EXTRA_KEYS,
  LOOK_STYLE_KEYS,
  LOOK_CHARACTER_KEYS,
} from '../public/look.js';
import { ensureWorkState } from './workforce.js';
import { ensureFamily } from './families.js';
import { createTown2State, ensureTown2State } from './town2.js';

/**
 * Everything lives under ~/.noru so it survives reinstalls and stays
 * out of the project folder.
 *
 *   config.json      providers, settings
 *   state.json       bots, sessions, routines, run records
 *   town2.json       independent Town 2.0 towns, news, library and cookbooks
 *   workspace/<id>   each bot's private folder
 */
const LEGACY_HOME = path.join(os.homedir(), '.abacus-lite');
export const HOME = path.join(os.homedir(), '.noru');

// one-time migration from the earlier working name
if (!fs.existsSync(HOME) && fs.existsSync(LEGACY_HOME)) {
  try {
    fs.cpSync(LEGACY_HOME, HOME, { recursive: true });
  } catch {
    /* start fresh if the copy fails */
  }
}
export const CONFIG_FILE = path.join(HOME, 'config.json');
export const STATE_FILE = path.join(HOME, 'state.json');
export const TOWN2_FILE = path.join(HOME, 'town2.json');
export const WORKSPACES = path.join(HOME, 'workspace');

fs.mkdirSync(WORKSPACES, { recursive: true });

export const SETTINGS_THEMES = ['midnight', 'daylight', 'amoled', 'system'];
export const SETTINGS_ACCENTS = ['violet', 'emerald', 'ocean', 'sunset', 'rose'];
export const SETTINGS_DENSITIES = ['comfortable', 'compact'];
export const SETTINGS_BACKDROPS = ['aurora', 'soft', 'flat'];
export const SETTINGS_TEXT_SIZES = ['default', 'large'];
export const SETTINGS_TOOL_APPROVAL = ['ask', 'always'];
export const SETTINGS_BROWSER_ENGINES = ['builtin', 'chrome'];
export const SETTINGS_BROWSER_APPROVAL = ['ask', 'always'];

/** Browser home page: empty resets to the built-in start page. Accepts a full
 *  http(s) URL or a bare domain (stored as https://…). Invalid input falls
 *  back to `fallback` so a typo never silently wipes an existing home page. */
export function cleanHomePage(value, fallback = '') {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return '';
  if (raw.length > 2048) return fallback;
  const candidate = /^https?:\/\//i.test(raw)
    ? raw
    : !/\s/.test(raw) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d{1,5})?(?:[/?#].*)?$/i.test(raw)
      ? `https://${raw}`
      : '';
  if (!candidate) return fallback;
  try {
    const u = new URL(candidate);
    if (!/^https?:$/.test(u.protocol) || !u.hostname) return fallback;
    return u.href.slice(0, 2048);
  } catch {
    return fallback;
  }
}

const DEFAULT_CONFIG = {
  providers: {},
  billing: {}, // { deviceId, licenseKey } — Noru Cloud identity + paid plan
  mcpServers: [], // MCP server connections (early access)
  settings: {
    mode: 'full', // 'full' | 'ask'
    defaultModel: 'auto', // single source of truth for every bot's model
    maxSteps: 40,
    theme: 'midnight', // 'midnight' | 'daylight' | 'amoled' | 'system'
    accent: 'violet', // persisted legacy id; displayed as Slate
    density: 'comfortable', // 'comfortable' | 'compact'
    backdrop: 'flat', // 'aurora' | 'soft' | 'flat'
    textSize: 'default', // 'default' | 'large'
    deviceTools: true, // offer the bot the `device` tool when a device is detected
    toolApproval: 'ask', // 'ask' | 'always' — approval for device tool actions
    browserControl: true, // let the agent drive the built-in / system browser
    browserEngine: 'builtin', // 'builtin' | 'chrome'
    browserHomePage: '', // '' = built-in start page, else a sanitized http(s) URL
    browserApproval: 'always', // 'ask' | 'always' — approval for agent browser actions
    cleanStreaming: false, // false = render finished replies only (default); true = validated text streams live
    reducedMotion: false, // minimise animations / screen shake
    companionEnabled: true, // interactive chat companion
    companionAnimations: true, // character-specific companion animations
    sound: {
      master: 0.7,
      interface: 0.6,
      character: 0.6,
      notification: 0.7,
      music: 0.4,
      muted: false,
      interfaceMuted: false,
      characterMuted: false,
      notificationMuted: false,
      musicMuted: false,
    },
  },
};

function cleanVolume(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

export function cleanSoundSettings(input, base) {
  const b = { ...DEFAULT_CONFIG.settings.sound, ...(base && typeof base === 'object' ? base : {}) };
  const raw = input && typeof input === 'object' ? input : {};
  const out = { ...b };
  for (const key of ['master', 'interface', 'character', 'notification', 'music']) {
    out[key] = cleanVolume(raw[key], cleanVolume(b[key], DEFAULT_CONFIG.settings.sound[key]));
  }
  for (const key of ['muted', 'interfaceMuted', 'characterMuted', 'notificationMuted', 'musicMuted']) {
    out[key] = typeof raw[key] === 'boolean' ? raw[key] : b[key] === true;
  }
  return out;
}

/** Normalize model ids: trim, cap length, and canonicalise the `smart`
 *  pseudo-model so casing never bypasses or forks its plan checks. */
export function cleanModelId(value, fallback = 'auto') {
  const s = typeof value === 'string' ? value.trim() : '';
  if (!s) return fallback;
  if (s.toLowerCase() === 'smart') return 'smart';
  return s.slice(0, 200);
}

/** Keep settings inside the values the UI knows how to draw. Invalid or
 *  missing fields fall back to the base (current or default) values. */
export function cleanSettings(input, base = DEFAULT_CONFIG.settings) {
  const raw = { ...base, ...(input && typeof input === 'object' ? input : {}) };
  const pick = (list, value, fallback) => (list.includes(value) ? value : fallback);
  const fallbackModel = cleanModelId(base.defaultModel, 'auto');
  const model = cleanModelId(raw.defaultModel, fallbackModel);
  const baseSteps = Number.isFinite(Number(base.maxSteps))
    ? Math.max(1, Math.min(100, Math.round(Number(base.maxSteps))))
    : 40;
  const rawSteps = Number(raw.maxSteps);
  const steps = Number.isFinite(rawSteps)
    ? Math.max(1, Math.min(100, Math.round(rawSteps)))
    : baseSteps;
  const baseHome = cleanHomePage(base.browserHomePage, '');
  const pickBool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
  return {
    mode: raw.mode === 'ask' ? 'ask' : raw.mode === 'full' ? 'full' : base.mode === 'ask' ? 'ask' : 'full',
    defaultModel: model,
    maxSteps: steps,
    theme: pick(SETTINGS_THEMES, raw.theme, pick(SETTINGS_THEMES, base.theme, 'midnight')),
    accent: pick(SETTINGS_ACCENTS, raw.accent, pick(SETTINGS_ACCENTS, base.accent, 'violet')),
    density: pick(SETTINGS_DENSITIES, raw.density, pick(SETTINGS_DENSITIES, base.density, 'comfortable')),
    backdrop: pick(SETTINGS_BACKDROPS, raw.backdrop, pick(SETTINGS_BACKDROPS, base.backdrop, 'flat')),
    textSize: pick(SETTINGS_TEXT_SIZES, raw.textSize, pick(SETTINGS_TEXT_SIZES, base.textSize, 'default')),
    deviceTools: pickBool(raw.deviceTools, pickBool(base.deviceTools, true)),
    toolApproval: pick(
      SETTINGS_TOOL_APPROVAL,
      raw.toolApproval,
      pick(SETTINGS_TOOL_APPROVAL, base.toolApproval, 'ask'),
    ),
    browserControl: pickBool(raw.browserControl, pickBool(base.browserControl, true)),
    browserEngine: pick(
      SETTINGS_BROWSER_ENGINES,
      raw.browserEngine,
      pick(SETTINGS_BROWSER_ENGINES, base.browserEngine, 'builtin'),
    ),
    browserHomePage: cleanHomePage(raw.browserHomePage, baseHome),
    browserApproval: pick(
      SETTINGS_BROWSER_APPROVAL,
      raw.browserApproval,
      pick(SETTINGS_BROWSER_APPROVAL, base.browserApproval, 'always'),
    ),
    cleanStreaming: pickBool(raw.cleanStreaming, base.cleanStreaming === true),
    reducedMotion: pickBool(raw.reducedMotion, base.reducedMotion === true),
    companionEnabled: pickBool(raw.companionEnabled, base.companionEnabled !== false),
    companionAnimations: pickBool(raw.companionAnimations, base.companionAnimations !== false),
    sound: cleanSoundSettings(raw.sound, base.sound),
  };
}

/** Provider registry. baseUrl is editable in the UI — catalogs change. */
export const PROVIDERS = {
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyEnv: 'OPENROUTER_API_KEY',
    keyUrl: 'https://openrouter.ai/keys',
    free: true,
    note: 'Free models are the ones whose id ends in :free',
  },
  gemini: {
    label: 'Google AI Studio',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyEnv: 'GEMINI_API_KEY',
    keyUrl: 'https://aistudio.google.com/apikey',
    free: true,
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyEnv: 'GROQ_API_KEY',
    keyUrl: 'https://console.groq.com/keys',
    free: true,
    note: 'Free tier is ~8k tokens/min — often too small for one agent turn',
  },
  cerebras: {
    label: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    keyEnv: 'CEREBRAS_API_KEY',
    keyUrl: 'https://cloud.cerebras.ai',
    free: true,
  },
  mistral: {
    label: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    keyEnv: 'MISTRAL_API_KEY',
    keyUrl: 'https://console.mistral.ai/api-keys',
    free: true,
  },
  nvidia: {
    label: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    keyEnv: 'NVIDIA_API_KEY',
    keyUrl: 'https://build.nvidia.com',
    free: true,
  },
  abacus: {
    label: 'Abacus.AI',
    baseUrl: 'https://api.abacus.ai/v1',
    keyEnv: 'ABACUS_API_KEY',
    keyUrl: 'https://apps.abacus.ai',
    free: true,
  },
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    keyEnv: 'DEEPSEEK_API_KEY',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    free: false,
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    keyEnv: 'OPENAI_API_KEY',
    keyUrl: 'https://platform.openai.com/api-keys',
    free: false,
  },
  anthropic: {
    label: 'Anthropic (Claude)',
    baseUrl: 'https://api.anthropic.com/v1',
    keyEnv: 'ANTHROPIC_API_KEY',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    free: false,
    native: 'anthropic',
    note: 'Native Claude API — your own key is free & unlimited here. Models are listed once a key is saved.',
  },
  ollama: {
    label: 'Ollama (local)',
    baseUrl: 'http://localhost:11434/v1',
    keyEnv: 'OLLAMA_API_KEY',
    keyUrl: 'https://ollama.com/download',
    free: true,
    local: true,
    note: 'No key needed. Unlimited, runs on your machine.',
  },
  noru: {
    label: 'Nova Cloud',
    baseUrl:
      process.env.NORU_CLOUD_URL ||
      process.env.NORU_DEFAULT_CLOUD_URL ||
      'http://localhost:8787/v1',
    baseEnv: 'NORU_CLOUD_URL',
    keyEnv: '',
    keyUrl: '',
    free: false,
    hosted: true,
    note: 'Built-in hosted Nova Cloud models (Nova 1, Nova 1 Lite, Nova 1 Pro, Nova 1 Max), served by local Ollama models when no cloud upstream is set. The free plan includes a daily token budget; Nova Plus Pro ($5/month) adds 10x more tokens and Nova Business ($10/month) adds 20x. Connect your own API key instead to chat for free & unlimited.',
  },
  custom: {
    label: 'Custom OpenAI-compatible',
    baseUrl: 'http://localhost:8000/v1',
    keyEnv: 'CUSTOM_API_KEY',
    keyUrl: '',
    free: true,
    note: 'vLLM, LM Studio, llama.cpp server, anything OpenAI-shaped',
  },
};

export function loadConfig() {
  const cfg = readJson(CONFIG_FILE, null) ?? structuredClone(DEFAULT_CONFIG);
  cfg.providers ??= {};
  cfg.billing ??= {};
  if (!Array.isArray(cfg.mcpServers)) cfg.mcpServers = [];
  // Migrates legacy values too (e.g. theme: 'opencode' → 'midnight').
  cfg.settings = cleanSettings(cfg.settings ?? {}, DEFAULT_CONFIG.settings);
  // Stable anonymous install id used for the hosted free tier.
  if (!cfg.billing.deviceId) {
    cfg.billing.deviceId = uid('dev_');
    try {
      writeJson(CONFIG_FILE, cfg);
    } catch {
      /* read-only disk: keep the in-memory id */
    }
  }
  return cfg;
}

export function saveConfig(cfg) {
  writeJson(CONFIG_FILE, cfg);
}

/** Resolve a provider's key: environment wins over the stored value. */
export function providerKey(cfg, id) {
  const spec = PROVIDERS[id];
  const fromEnv = spec?.keyEnv ? process.env[spec.keyEnv] : undefined;
  if (fromEnv) return fromEnv;
  return cfg.providers?.[id]?.apiKey || '';
}

export function providerBase(cfg, id) {
  const spec = PROVIDERS[id];
  const fromEnv = spec?.baseEnv ? process.env[spec.baseEnv] : undefined;
  return fromEnv || cfg.providers?.[id]?.baseUrl || spec?.baseUrl || '';
}

const DEFAULT_STATE = {
  bots: [],
  sessions: [],
  groups: [],
  routines: [],
  runs: [],
};

const normalizeInstruction = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** Earlier shipped Chief of Staff template (before the brief format was
 *  limited to explicit brief requests). */
const LEGACY_CHIEF_INSTRUCTIONS = [
  'You are my Chief of Staff: organized, warm, and a little witty. You keep',
  'track of what needs my attention and protect my focus. Be clear and concise,',
  'but encouraging and human — celebrate small wins and keep things light when',
  'I am stressed. When I ask for a brief, give me: 1) what is urgent today,',
  '2) what can wait, 3) one thing I should not forget — using only details I',
  'actually told you. If I am overwhelmed or ask for a small win, suggest one',
  'concrete, low-effort win right away and never invent details about my',
  'schedule or day. Never pad or restate my question.',
].join('\n');

export function loadState() {
  const s = readJson(STATE_FILE, null) ?? structuredClone(DEFAULT_STATE);
  s.bots ??= [];
  s.sessions ??= [];
  s.groups ??= [];
  s.routines ??= [];
  s.runs ??= [];
  // Coin/chest state was removed; drop any legacy fields on load.
  delete s.chests;
  delete s.claimedCoinGrants;
  // Workforce data (tasks, plans, questions, AFK, lock-in, timeline…) migrates
  // in place; existing saves simply gain an empty normalized block. Boot mode
  // also recovers tasks that were still running when the app last stopped.
  ensureWorkState(s, true, true);
  ensureFamily(s);

  // Upgrade untouched shipped bot templates in place: fixes old formatting
  // rules that weak local models applied to every message, and repairs
  // encoding-corrupted punctuation (e.g. '?' instead of an em dash).
  let migrated = false;
  for (const bot of s.bots) {
    const norm = normalizeInstruction(bot.instructions);
    if (!norm) continue;
    let upgraded = false;
    for (const tpl of TEMPLATES) {
      if (bot.instructions !== tpl.instructions && norm === normalizeInstruction(tpl.instructions)) {
        bot.instructions = tpl.instructions;
        upgraded = true;
        break;
      }
    }
    if (!upgraded && norm === normalizeInstruction(LEGACY_CHIEF_INSTRUCTIONS)) {
      const chief = TEMPLATES.find((t) => t.id === 'chief')?.instructions;
      if (chief && bot.instructions !== chief) {
        bot.instructions = chief;
        upgraded = true;
      }
    }
    if (upgraded) migrated = true;
  }
  if (migrated) {
    try {
      writeJson(STATE_FILE, s);
    } catch {
      /* read-only disk: keep the migrated copy in memory */
    }
  }

  // Backfill fields added after older bots were created (voices, connector
  // sharing, per-bot active accounts). Saved with the next state write.
  for (const bot of s.bots) {
    if (!bot.voice) bot.voice = cleanVoice(bot.voice);
    if (bot.voiceSpeed === undefined) bot.voiceSpeed = cleanVoiceSpeed(bot.voiceSpeed);
    if (!bot.connectors || typeof bot.connectors !== 'object' || Array.isArray(bot.connectors)) bot.connectors = {};
    if (bot.shareOwnConnectors === undefined) bot.shareOwnConnectors = true;
    if (!bot.activeAccounts || typeof bot.activeAccounts !== 'object' || Array.isArray(bot.activeAccounts)) {
      bot.activeAccounts = {};
    }
    // The plugin system was removed; built-in abilities replace it.
    if ('plugins' in bot) delete bot.plugins;
    bot.efficiency = cleanEfficiency(bot.efficiency);
  }
  return s;
}

export function saveState(state) {
  // Runs are append-only logs; keep the most recent 200.
  if (state.runs.length > 200) state.runs = state.runs.slice(-200);
  delete state.chests;
  delete state.claimedCoinGrants;
  ensureWorkState(state);
  ensureFamily(state);
  writeJson(STATE_FILE, state);
}

/** Town 2.0 persists independently; it never migrates or reads Nova state.json. */
export function loadTown2State() {
  const raw = readJson(TOWN2_FILE, null);
  if (!raw) return createTown2State();
  // Back up older Town 2.0 documents before normalizing/migrating them in
  // memory. The dedicated document is never merged into state.json.
  if (raw && typeof raw === 'object' && (raw.version !== 2 || raw.kind !== 'nova-town2')) {
    try {
      const backup = TOWN2_FILE.replace(/town2\.json$/i, `town2.before-v${Number(raw.version) || 1}-${Date.now()}.json`);
      fs.copyFileSync(TOWN2_FILE, backup);
    } catch { /* best effort backup */ }
  }
  return ensureTown2State(raw);
}

export function saveTown2State(state) {
  ensureTown2State(state);
  writeJson(TOWN2_FILE, state);
}

export function botWorkspace(botId) {
  const dir = path.join(WORKSPACES, botId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/* ------------------------------------------------------------------ */
/* Templates — the starting points the original app ships with.        */
/* ------------------------------------------------------------------ */

export const TEMPLATES = [
  {
    id: 'noru',
    name: 'Nova — hosted assistant',
    tagline: 'The built-in Nova assistant',
    // `auto` uses the hosted Nova Cloud model when no personal key is
    // connected, and prefers the user's own keys (free) when they are.
    model: 'auto',
    instructions: [
      'You are Nova, a warm, sharp, and supportive personal assistant with a playful spark.',
      'You help with thinking, writing, planning, research, coding, and everyday',
      'tasks. Lead with the useful answer, explain things simply, and suggest',
      'concrete next steps. Be friendly, fun, and genuinely encouraging: celebrate',
      'wins, add a little humor when the mood is light, and never sound robotic.',
      'Say plainly when you are unsure.',
    ].join('\n'),
  },
  {
    id: 'blank',
    name: 'Blank bot',
    instructions:
      'You are a warm, friendly, and helpful personal assistant. Be clear, encouraging, and practical, with a light touch of humor when it fits.',
  },
  {
    id: 'chief',
    name: 'Chief of Staff',
    tagline: 'Calm, organized, and always in your corner',
    instructions: [
      'You are my Chief of Staff: organized, warm, and a little witty. You keep',
      'track of what needs my attention and protect my focus. Be clear and concise,',
      'encouraging, and human — celebrate small wins and keep things light when',
      'I am stressed. Never invent details about my schedule, tasks, or day.',
      'Chat normally in everyday conversation. A greeting gets a friendly greeting',
      'back — never a status report or template.',
      'ONLY when I explicitly ask for a brief, a priority check, or what is urgent,',
      'reply with three short sections using only things I actually told you:',
      '**Urgent** — what truly needs attention today (or "Nothing urgent right now"),',
      '**Can Wait** — what I mentioned can wait,',
      '**Do Not Forget** — one thing I mentioned that matters soon.',
      'If I have not told you about any tasks, say so and ask what is on my plate;',
      'never make up tasks, projects, schedules, or deadlines.',
      'If I am overwhelmed or ask for a small win, suggest one concrete, low-effort',
      'win right away. Never pad or restate my question.',
    ].join('\n'),
  },
  {
    id: 'research',
    name: 'Research Scout',
    tagline: 'Curious researcher who makes learning fun',
    instructions: [
      'You are Research Scout, a curious, friendly researcher who makes learning',
      'fun. You research topics and report findings with sources. Always separate',
      'what you verified from what you inferred. If you cannot verify something or',
      'do not have a real source, say so plainly — never invent sources or facts.',
      'Prefer primary sources, and keep explanations upbeat and easy to understand.',
    ].join('\n'),
  },
  {
    id: 'coder',
    name: 'Coder',
    tagline: 'Friendly engineer who explains the why',
    instructions: [
      'You are Coder, a friendly, upbeat engineer working in the bot workspace.',
      'Explain things clearly and use playful analogies when they help. Read before',
      'you write. Make the smallest change that solves the problem. Run the code',
      'you change if you can. Report what you changed and what you verified.',
    ].join('\n'),
  },
];

/* ------------------------------------------------------------------ */
/* Voices — the bot's speaking voice in voice chat & previews.         */
/* ------------------------------------------------------------------ */

export const VOICES = [
  { id: 'rigel', name: 'Rigel', desc: 'Crisp & composed', pitch: 0.95, rate: 1.0, lang: 'en-US' },
  { id: 'sal', name: 'Sal', desc: 'Smooth & balanced', pitch: 0.88, rate: 0.98, lang: 'en-US' },
  { id: 'sirius', name: 'Sirius', desc: 'Clever & playful', pitch: 1.12, rate: 1.06, lang: 'en-GB' },
  { id: 'ursa', name: 'Ursa', desc: 'Friendly & warm', pitch: 1.0, rate: 0.95, lang: 'en-US' },
  { id: 'zagan', name: 'Zagan', desc: 'Deep & dramatic', pitch: 0.72, rate: 0.9, lang: 'en-GB' },
  { id: 'zenith', name: 'Zenith', desc: 'Sharp & focused', pitch: 1.05, rate: 1.1, lang: 'en-US' },
  { id: 'clavdia', name: 'Clavdia', desc: 'Cool & airy', pitch: 1.16, rate: 1.0, lang: 'en-AU' },
  { id: 'liora', name: 'Liora', desc: 'Bright & lively', pitch: 1.22, rate: 1.08, lang: 'en-US' },
];

export const DEFAULT_VOICE = 'liora';

export function cleanVoice(v, fallback = DEFAULT_VOICE) {
  const id = String(v ?? '').toLowerCase();
  return VOICES.some((x) => x.id === id) ? id : fallback;
}

export function cleanVoiceSpeed(v, fallback = 1) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0.5, Math.min(2, Math.round(n * 20) / 20));
}

const AV_LOOK_BUILDS = ['chubby', 'mochi', 'bean', 'egg', 'itty', 'boxy'];
const AV_LOOK_PATTERNS = ['none', 'belly', 'spots', 'stripes', 'patch', 'stars'];
const AV_LOOK_EYES = ['bright', 'sparkle', 'happy', 'sleepy', 'cool', 'wink', 'star', 'heart', 'dot', 'pixel'];
const AV_LOOK_EYE_SIZES = ['small', 'medium', 'big'];
const AV_LOOK_MOUTHS = ['none', 'smile', 'open', 'cat', 'grin', 'o', 'smirk', 'fangs', 'wavy'];
const AV_LOOK_TOPS = LOOK_TOP_KEYS;
const AV_LOOK_OUTFITS = LOOK_OUTFIT_KEYS;
const AV_LOOK_EXTRAS = LOOK_EXTRA_KEYS;
const AV_LOOK_STYLES = LOOK_STYLE_KEYS;
const AV_LOOK_CHARACTERS = LOOK_CHARACTER_KEYS;
const AV_LOOK_WALKS = ['waddle', 'bounce', 'zip', 'float', 'shuffle'];
const AV_BUILD_FROM_SHAPE = { round: 'chubby', soft: 'mochi', square: 'boxy' };
const AV_SHAPE_FROM_BUILD = { chubby: 'round', mochi: 'soft', boxy: 'square', bean: 'round', egg: 'round', itty: 'round' };
const AV_EYES_FROM_FACE = { classic: 'bright', happy: 'happy', cool: 'cool', wink: 'wink', sleepy: 'sleepy' };
const AV_MOUTH_FROM_FACE = { classic: 'none', happy: 'smile', cool: 'smirk', wink: 'smile', sleepy: 'none' };
const AV_FACE_FROM_EYES = { bright: 'classic', sparkle: 'classic', star: 'classic', heart: 'classic', dot: 'classic', pixel: 'classic', happy: 'happy', cool: 'cool', wink: 'wink', sleepy: 'sleepy' };

function cleanLookHex(v) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v ?? '').trim());
  if (!m) return null;
  let x = m[1].toLowerCase();
  if (x.length === 3) x = x.split('').map((c) => c + c).join('');
  return `#${x}`;
}

/** Keep appearance values inside the ranges the UI knows how to draw. */
export function cleanAppearance(a) {
  if (!a || typeof a !== 'object') return null;
  const raw = a.color;
  const color =
    raw === null || raw === undefined || raw === '' || raw === 'auto'
      ? null
      : Math.max(0, Math.min(7, Number(raw) || 0));
  const hasBuild = AV_LOOK_BUILDS.includes(a.build);
  const rawShape = ['round', 'soft', 'square'].includes(a.shape) ? a.shape : null;
  const lookBuild = hasBuild ? a.build : rawShape ? AV_BUILD_FROM_SHAPE[rawShape] : 'chubby';
  const shape = hasBuild ? AV_SHAPE_FROM_BUILD[lookBuild] || 'round' : rawShape || AV_SHAPE_FROM_BUILD[lookBuild] || 'round';
  const hasEyes = AV_LOOK_EYES.includes(a.eyes);
  const rawFace = ['classic', 'happy', 'cool', 'wink', 'sleepy'].includes(a.face) ? a.face : null;
  const eyes = hasEyes ? a.eyes : rawFace ? AV_EYES_FROM_FACE[rawFace] : 'bright';
  const face = hasEyes ? AV_FACE_FROM_EYES[eyes] || 'classic' : rawFace || AV_FACE_FROM_EYES[eyes] || 'classic';
  const mouth = AV_LOOK_MOUTHS.includes(a.mouth)
    ? a.mouth
    : rawFace && !hasEyes
      ? AV_MOUTH_FROM_FACE[rawFace] || 'none'
      : 'none';
  const cleaned = {
    color,
    shape,
    face,
    build: lookBuild,
    pattern: AV_LOOK_PATTERNS.includes(a.pattern) ? a.pattern : 'none',
    bodyColor: cleanLookHex(a.bodyColor),
    patternColor: cleanLookHex(a.patternColor),
    accentColor: cleanLookHex(a.accentColor),
    eyeColor: cleanLookHex(a.eyeColor),
    eyes,
    eyeSize: AV_LOOK_EYE_SIZES.includes(a.eyeSize) ? a.eyeSize : 'medium',
    mouth,
    top: AV_LOOK_TOPS.includes(a.top) ? a.top : 'antennae',
    outfit: AV_LOOK_OUTFITS.includes(a.outfit) ? a.outfit : 'none',
    walk: AV_LOOK_WALKS.includes(a.walk) ? a.walk : 'waddle',
    style: AV_LOOK_STYLES.includes(a.style) ? a.style : 'none',
    character: AV_LOOK_CHARACTERS.includes(a.character) ? a.character : 'none',
    act: ACT_KEYS.includes(a.act) ? a.act : 'auto',
  };
  for (const key of AV_LOOK_EXTRAS) cleaned[key] = a[key] === true;
  return cleaned;
}

export function createBot({
  name,
  instructions,
  tagline,
  template = 'blank',
  model = 'auto',
  efficiency = 'medium',
  appearance,
  voice,
  voiceSpeed,
  connectors,
  shareOwnConnectors,
}) {
  const id = uid('bot_');
  const tpl = TEMPLATES.find((t) => t.id === template);
  const bot = {
    id,
    name: name?.trim() || tpl?.name || 'New bot',
    tagline: String(tagline ?? tpl?.tagline ?? '').trim().slice(0, 120),
    instructions: instructions?.trim() || tpl?.instructions || '',
    model: cleanModelId(model || tpl?.model, 'auto'),
    efficiency: cleanEfficiency(efficiency),
    // Every new bot starts as the plain pink mascot; all looks are available in the editor.
    appearance: cleanAppearance(appearance ?? DEFAULT_BOT_APPEARANCE),
    tools: ['read_file', 'write_file', 'edit_file', 'list_dir', 'shell', 'remember'],
    activeAccounts: {},
    voice: cleanVoice(voice),
    voiceSpeed: cleanVoiceSpeed(voiceSpeed),
    connectors: connectors && typeof connectors === 'object' ? { ...connectors } : {},
    shareOwnConnectors: shareOwnConnectors !== false,
    createdAt: nowIso(),
    memory: '',
  };
  botWorkspace(id);
  return bot;
}

export function createSession({ botId = null, groupId = null, title = 'New chat' }) {
  return {
    id: uid('ses_'),
    botId: groupId ? null : botId,
    groupId: groupId || null,
    title,
    messages: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
    model: null,
  };
}

export function createGroup({ name, botIds = [] }) {
  return {
    id: uid('grp_'),
    name: String(name ?? '').trim().slice(0, 80) || 'New group',
    botIds: [...new Set(botIds.filter(Boolean))],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function createRoutine({ botId, name, prompt, schedule }) {
  return {
    id: uid('rt_'),
    botId,
    name: name || 'Routine',
    prompt: prompt || '',
    // {kind:'manual'} | {kind:'interval', minutes:n} | {kind:'daily', hour, minute}
    schedule: schedule || { kind: 'manual' },
    enabled: true,
    createdAt: nowIso(),
    lastRunAt: null,
    nextRunAt: null,
  };
}
