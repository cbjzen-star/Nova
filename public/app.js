/* Nova client — vanilla JS, no build step. */

import { createTopWebHost } from './webhost.js';
import {
  AV_PALETTE, AV_AUTO_POOL, AV_FACES, AV_FACE_KEYS,
  LOOK_BUILDS, LOOK_PATTERNS, LOOK_EYES, LOOK_EYE_SIZES, LOOK_MOUTHS,
  LOOK_TOPS, LOOK_OUTFITS, LOOK_EXTRAS, LOOK_WALKS,
  LOOK_STYLES, LOOK_CHARACTERS,
  RARE_TOPS, RARE_OUTFITS, RARE_EXTRAS,
  BASE_ACTS, ACT_KEYS, DEFAULT_BOT_APPEARANCE,
  LOOK_BUILD_KEYS, LOOK_PATTERN_KEYS, LOOK_EYE_KEYS, LOOK_EYE_SIZE_KEYS,
  LOOK_MOUTH_KEYS, LOOK_TOP_KEYS, LOOK_OUTFIT_KEYS, LOOK_WALK_KEYS,
  BUILD_FROM_SHAPE, SHAPE_FROM_BUILD, EYES_FROM_FACE, MOUTH_FROM_FACE,
  FACE_FROM_EYES, LOOK_WALK_SPEED, CHAR_BUILDS,
  THEMES, ACCENTS, BACKDROPS, DENSITIES, TEXT_SIZES, APPEARANCE_DEFAULTS,
  parseHexColor, cleanHexColor, mixHexColor, autoAccentColor,
  normalizeAppearance, resolveCharacter, fmt, starPath, hashStr,
  characterSvg, avatarSvg,
} from './look.js';
import {
  CHEST_ITEMS,
  CHEST_TIERS,
  CHEST_GROUPS,
  RARITIES,
  itemsForOwnership,
  chestItem,
  chestItemFor,
  animationPool,
  ACCESSORY_CHARACTER_PREVIEW,
} from './chests.js';
import { initSounds, playSound } from './sounds.js';
import { createCompanion } from './companion.js';
import {
  initWorkUI,
  questionCardHtml,
  attachQuestionArea,
  renderChatPlan,
  openWork,
  openNewTask,
} from './work-ui.js';
import { initTown2UI } from './town2-ui.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);

const S = {
  api: null,
  pane: 'sessions', // sessions (home: bots + chats) | groups | routines
  search: '',
  botId: null,
  groupId: null,
  sessionId: null,
  // Active chat streams keyed by session id. Kept outside the transcript DOM
  // so switching bots or chats never cancels or hides a reply in progress.
  streams: new Map(),
  // Last client-side chat failure per session id (network error / bad HTTP
  // response). RenderTranscript shows it after the turn so it cannot flash
  // for a fraction of a second and vanish when the stream closes.
  chatErrors: new Map(),
  streaming: false,
  // The one mascot woken by a click (see wakeMascot); everything else rests.
  wakeKey: null,
  wakeAct: null,
  wakeActBag: [],
  wakeActLast: '',
  wakeTimer: 0,
  openTools: new Set(),
  openToolGroups: new Set(),
  palette: null,
  overlay: null,
  workUI: null,
  town2UI: null,
  companion: null,
  planLink: null,
  planLinkError: null,
  planSig: null,
  planPrev: null,
  planPoll: null,
  planAccess: null,
  planAccessPromise: null,
  owner: false,
  ownerTab: 'overview',
  ownerData: null,
  ownerStatus: null,
  ownerLoading: false,
  ownerPoll: null,
  settingsTab: 'model',
  settingsDraft: null,
  settingsSaved: null,
  settingsPreview: null,
  settingsModelData: null,
  settingsSaving: false,
  settingsDevices: null,
  settingsDevicesLoading: false,
  settingsDevicesError: '',
  settingsInstallingMaestro: false,
  settingsSites: null,
  settingsSitesLoading: false,
  settingsSitesError: '',
  settingsSiteBusy: false,
  settingsClearingBrowser: false,
  settingsUsage: null,
  settingsUsageLoading: false,
  settingsUsageError: '',
  settingsUsageRefreshing: false,
  settingsMcp: null,
  settingsMcpLoading: false,
  settingsMcpError: '',
  settingsMcpBusy: '',
  settingsMcpDraft: null,
  settingsPhone: null,
  settingsPhoneLoading: false,
  settingsPhoneError: '',
  settingsPhoneBusy: '',
  settingsPhoneDesktopOnly: false,
  settingsObsidian: null,
  settingsObsidianLoading: false,
  settingsObsidianError: '',
  settingsObsidianBusy: '',
  // bot profile panel + personal computer
  botPanelOpen: localStorage.getItem('noru.botPanel') === '1',
  botTab: ['library', 'profile'].includes(localStorage.getItem('noru.botTab')) ? localStorage.getItem('noru.botTab') : 'activity',
  suggestHidden: new Set(parseStoredList('noru.suggestHidden')),
  comp: { botId: null, state: null, es: null },
  activity: { botId: null, items: [] },
  library: { botId: null, items: [], query: '', loaded: false, loading: false },
  bpMemory: { botId: null, facts: [], loading: false, error: '', busy: false },
  viewer: null,
  voicePicker: null,
  call: null,
  botEditor: null,
  botEditorES: null,
  pendingBotEditor: null,
  overlayReturn: null,
  connectApps: null,
  market: null,
};

function parseStoredList(key) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* avatars - little full-body characters                                */
/* ------------------------------------------------------------------ */


function routineIcon() {
  return `<svg width="40" height="40" viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="16" fill="#1e1e21"/>
    <circle cx="32" cy="32" r="13" fill="none" stroke="#e6b450" stroke-width="4"/>
    <path d="M32 24v8l6 4" stroke="#e6b450" stroke-width="4" fill="none" stroke-linecap="round"/>
  </svg>`;
}

/** Stacked mascot avatars for a group of bots. */
function groupAvatarHtml(group, size = 44) {
  const members = (group?.botIds ?? [])
    .map((id) => S.api.bots.find((b) => b.id === id))
    .filter(Boolean);
  const item = Math.round(size * 0.82);
  const shown = members.slice(0, 3);
  const rest = members.length - shown.length;
  return `<span class="group-stack" style="--gs:${item}px;height:${item}px">
    ${shown
      .map(
        (b) =>
          `<span class="gs-item">${avatarSvg(b.id, item, true, '', b.appearance)}</span>`,
      )
      .join('')}
    ${rest > 0 ? `<span class="gs-more" style="width:${item}px;height:${item}px;font-size:${Math.max(10, Math.round(item * 0.3))}px">+${rest}</span>` : ''}
  </span>`;
}

/* Chat mascots rest until clicked. Only the host that was clicked gets the
   short wake (CSS .is-waking + act-*); each click plays a different little
   greeting (wave, smile, cheer, twirl, dance, stretch, shy, giggle). The
   state is remembered so a click that switches chats still wakes the
   matching avatar after the list redraws. */
const WAKE_MS = 3000;
/* Composer mascot greeting acts. */
function wakeActPool() {
  return BASE_ACTS;
}
const ACT_CLASSES = [...new Set([...BASE_ACTS, ...ACT_KEYS])].map((a) => `act-${a}`);

function nextWakeAct(forced = null) {
  const pool = wakeActPool();
  if (forced && pool.includes(forced)) {
    S.wakeActLast = forced;
    return forced;
  }
  // Reshuffle when the animation pool changes (a rare act was just unlocked).
  const poolKey = pool.join('|');
  if (S.wakeActPoolKey !== poolKey) {
    S.wakeActPoolKey = poolKey;
    S.wakeActBag = [];
  }
  if (!S.wakeActBag.length) {
    const bag = [...pool];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    // Shuffle-bag: every act shows once before any repeats, and a new bag
    // never opens with the act that just played.
    if (bag[bag.length - 1] === S.wakeActLast && bag.length > 1) {
      [bag[bag.length - 1], bag[0]] = [bag[0], bag[bag.length - 1]];
    }
    S.wakeActBag = bag;
  }
  const act = S.wakeActBag.pop();
  S.wakeActLast = act;
  return act;
}

/** The bot whose mascot is being woken (for its preferred greeting act). */
function botForWakeKey(key) {
  if (!key || !S.api) return null;
  if (key.startsWith('bot:')) {
    const id = key.slice(4);
    return S.api.bots.find((b) => b.id === id) ?? null;
  }
  if ((key === 'composer' || key === 'header') && !S.groupId) {
    return S.api.bots.find((b) => b.id === S.botId) ?? null;
  }
  return null;
}

function clearWake(root) {
  $$('[data-wake].is-waking', root).forEach((el) => {
    el.classList.remove('is-waking', ...ACT_CLASSES);
  });
}

function wakeMascot(key, host = null) {
  if (!key) return;
  const root = $('#app');
  if (!root) return;
  clearWake(root);
  if (S.wakeTimer) clearTimeout(S.wakeTimer);
  S.wakeKey = key;
  const bot = botForWakeKey(key);
  const preferred = bot?.appearance?.act;
  S.wakeAct = nextWakeAct(preferred && preferred !== 'auto' ? preferred : null);
  const target =
    host?.isConnected ? host : $$('[data-wake]', root).find((el) => el.dataset.wake === key);
  if (target) {
    // Force a style flush so clicking the same mascot again restarts its new act.
    void target.getBoundingClientRect();
    target.classList.add('is-waking', `act-${S.wakeAct}`);
  }
  S.wakeTimer = setTimeout(() => {
    S.wakeTimer = 0;
    if (S.wakeKey === key) S.wakeKey = null;
    clearWake(root);
  }, WAKE_MS);
}

/** Re-apply the wake class after renderPane rebuilt the sidebar avatars. */
function restoreWake() {
  if (!S.wakeKey) return;
  const host = $$('#paneList [data-wake]').find((el) => el.dataset.wake === S.wakeKey);
  if (host && S.wakeAct) host.classList.add('is-waking', `act-${S.wakeAct}`);
}

function composerMascotSignature(bot, group) {
  if (group) {
    const members = groupMembersOf(group)
      .map((b) => `${b.id}:${JSON.stringify(b.appearance ?? null)}`)
      .join(',');
    return `group:${group.id}:${members}`;
  }
  if (bot) return `bot:${bot.id}:${JSON.stringify(bot.appearance ?? null)}`;
  return 'noru';
}

/** The active bot (or group crew) perched just above the message box. */
function renderComposerMascot(bot, group) {
  const host = $('#composerMascot');
  const companionHost = $('#companionHost');
  if (!host) return;
  const sig = composerMascotSignature(bot, group);
  if (host.dataset.sig !== sig) {
    host.dataset.sig = sig;
    host.innerHTML = group
      ? groupAvatarHtml(group, 58)
      : avatarSvg(bot?.id || 'noru', 58, true, '', bot?.appearance);
    host.setAttribute('aria-label', group ? `${group.name} mascot` : `${bot?.name ?? 'Nova'} mascot`);
    host.title = group
      ? `Click to wake ${group.name}`
      : bot
        ? `Click to wake ${bot.name}`
        : 'Click to wake Nova';
  }
  if (companionHost) {
    // The interactive companion mirrors the same character art. The hidden
    // mascot stays in the DOM for accessibility/fallback when it is disabled.
    companionHost.dataset.avatar = host.innerHTML;
    companionHost.dataset.group = group ? '1' : '';
  }
}

/* ------------------------------------------------------------------ */
/* tiny markdown                                                       */
/* ------------------------------------------------------------------ */

function inlineMd(escaped) {
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

function md(src) {
  const text = String(src ?? '').replace(/\r\n/g, '\n');
  const blocks = [];
  let rest = text.replace(/```(\w*)\n?([\s\S]*?)```/g, (_, lang, body) => {
    blocks.push({ lang, body });
    return `\u0000BLOCK${blocks.length - 1}\u0000`;
  });

  const lines = rest.split('\n');
  const out = [];
  let list = null;
  let para = [];

  const flushPara = () => {
    if (para.length) {
      out.push(`<p>${inlineMd(esc(para.join('\n'))).replace(/\n/g, '<br>')}</p>`);
      para = [];
    }
  };
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };

  for (const line of lines) {
    const blockMatch = /^\u0000BLOCK(\d+)\u0000$/.exec(line.trim());
    if (blockMatch) {
      flushPara();
      closeList();
      const b = blocks[Number(blockMatch[1])];
      out.push(`<pre><code>${esc(b.body.replace(/\n$/, ''))}</code></pre>`);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      flushPara();
      closeList();
      out.push(`<h${h[1].length}>${inlineMd(esc(h[2]))}</h${h[1].length}>`);
      continue;
    }
    if (/^\s*[-*]\s+/.test(line)) {
      flushPara();
      if (list !== 'ul') {
        closeList();
        list = 'ul';
        out.push('<ul>');
      }
      out.push(`<li>${inlineMd(esc(line.replace(/^\s*[-*]\s+/, '')))}</li>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      flushPara();
      if (list !== 'ol') {
        closeList();
        list = 'ol';
        out.push('<ol>');
      }
      out.push(`<li>${inlineMd(esc(line.replace(/^\s*\d+\.\s+/, '')))}</li>`);
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      flushPara();
      closeList();
      out.push(`<blockquote>${inlineMd(esc(line.replace(/^\s*>\s?/, '')))}</blockquote>`);
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      flushPara();
      closeList();
      out.push('<hr>');
      continue;
    }
    if (!line.trim()) {
      flushPara();
      closeList();
      continue;
    }
    para.push(line);
  }
  flushPara();
  closeList();
  return out.join('\n');
}

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `${res.status}`);
    err.code = data.code || '';
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(text, isErr = false) {
  const el = document.createElement('div');
  el.className = `toast${isErr ? ' err' : ''}`;
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

/** Settings used for audio previews: the live Settings draft wins while the
 *  Settings panel is open so sliders preview immediately. */
function soundSettings() {
  return (S.settingsDraft && S.overlay === 'settings' ? S.settingsDraft : S.api?.settings) || {};
}

function sfx(name, opts) {
  try {
    return playSound(name, opts);
  } catch {
    /* audio is optional */
    return false;
  }
}

function cleanStreamingOn() {
  return soundSettings().cleanStreaming === true;
}

const currentBot = () => S.api.bots.find((b) => b.id === S.botId) ?? null;
const currentGroup = () => S.api.groups?.find((g) => g.id === S.groupId) ?? null;
const currentSession = () => S.api.sessions.find((s) => s.id === S.sessionId) ?? null;
const hasActiveStream = (sessionId = S.sessionId) => !!sessionId && S.streams.has(sessionId);
const inGroupMode = () => !!currentGroup();
const isGroupSession = () => !!currentSession()?.groupId;
const thinkingPreviewHtml = () => '<span class="thinking-text">Thinking…</span>';

function groupMembersOf(group = currentGroup()) {
  if (!group) return [];
  return (group.botIds ?? []).map((id) => S.api.bots.find((b) => b.id === id)).filter(Boolean);
}

/** Public names/descriptions for the built-in hosted Nova Cloud models.
 *  Ordered from fastest to slowest/smartest so the tier ladder is obvious. */
const NOVA_MODEL_INFO = {
  'noru-1-lite': { label: 'Nova 1 Lite', tier: 'Fastest', desc: 'Lightest and fastest for quick everyday tasks' },
  'noru-1': { label: 'Nova 1', tier: 'Balanced', desc: 'Balanced everyday model — fast and smart' },
  'noru-1-pro': { label: 'Nova 1 Pro', tier: 'Deeper · slower', desc: 'Deeper reasoning for bigger, harder tasks' },
  'noru-1-max': { label: 'Nova 1 Max', tier: 'Smartest · slowest', desc: 'Deepest reasoning with the biggest token budget' },
  'noru-2-swift': { label: 'Nova 2 Swift', tier: 'Instant', desc: 'Ultra-fast lightweight model for instant answers and quick tool calls' },
  'noru-2-prism': { label: 'Nova 2 Prism', tier: 'Versatile', desc: 'Multimodal model with vision and tools for everyday work' },
  'noru-2-sage': { label: 'Nova 2 Sage', tier: 'Deep · deliberate', desc: 'Long-context deep reasoning for hard problems and architecture' },
};

/** Per-bot efficiency levels: higher levels spend more tokens and effort for
 *  smarter, more thorough answers. Mirrors server/efficiency.js. */
const NOVA_MODEL_ORDER = [
  'noru-1-lite',
  'noru-1',
  'noru-1-pro',
  'noru-1-max',
  'noru-2-swift',
  'noru-2-prism',
  'noru-2-sage',
];

/** Local Ollama models that Nova presents as its own model tiers. They are
 *  moved into the Nova Cloud group in Settings -> Model so a Nova model is
 *  simply the Ollama model underneath. Ordered fastest -> slowest/smartest.
 *  Nova 4.1 (qwen3.5:4b) and Nova 4.3 (deepseek-r1:latest) were removed from
 *  the bot list; they remain internal fast local fallbacks only. */
const NOVA_LOCAL_MODEL_INFO = {
  'llama3.2:3b': { label: 'Nova 4', tier: 'Fastest', desc: 'Entry-level local Nova · quick everyday tasks' },
  'gemma:latest': { label: 'Nova 4.2', tier: 'Balanced', desc: 'Warm local Nova · writing and summaries' },
  'gemma4:12b': { label: 'Nova 4.4', tier: 'Deep', desc: 'Deep-writing local Nova · analysis' },
  'qwen3.8:27b': { label: 'Nova 4.5', tier: 'Heavier · slower', desc: 'Thorough heavyweight local Nova · big tasks' },
  'qwen4:latest': { label: 'Nova 4.6', tier: 'Smartest · slowest', desc: 'Top local Nova · the hardest work' },
};

/** Hidden from the model picker even in the raw Ollama group. */
const HIDDEN_LOCAL_MODEL_IDS = new Set(['qwen3.5:4b', 'deepseek-r1:latest']);

const NOVA_MODEL_ORDER_ALL = [...NOVA_MODEL_ORDER, ...Object.keys(NOVA_LOCAL_MODEL_INFO)];

const EFFICIENCY_FALLBACK = [
  { id: 'low', label: 'Low', tokenLabel: '0.5×', tokenScale: 0.5, maxOutputTokens: 512, desc: 'Fast & concise — up to 512 reply tokens, fewer tool steps.' },
  { id: 'medium', label: 'Medium', tokenLabel: '1×', tokenScale: 1, maxOutputTokens: 1536, desc: 'Balanced speed and depth — up to 1,536 reply tokens, full tool steps.' },
  { id: 'high', label: 'High', tokenLabel: '1.5×', tokenScale: 1.5, maxOutputTokens: 4096, desc: 'Thinks harder and verifies more — up to 4,096 reply tokens, extra tool steps.' },
  { id: 'max', label: 'Max', tokenLabel: '2×', tokenScale: 2, maxOutputTokens: 8192, desc: 'Slowest and smartest — up to 8,192 reply tokens, maximum reasoning and tool steps.' },
];

function efficiencyLevels() {
  const live = S.api?.efficiencyLevels;
  return Array.isArray(live) && live.length ? live : EFFICIENCY_FALLBACK;
}

function cleanEfficiencyId(v, fallback = 'medium') {
  const id = String(v ?? '').trim().toLowerCase();
  return efficiencyLevels().some((l) => l.id === id) ? id : fallback;
}

function efficiencyInfo(id) {
  const levels = efficiencyLevels();
  const want = cleanEfficiencyId(id);
  return levels.find((l) => l.id === want) || EFFICIENCY_FALLBACK[1];
}

/* ------------------------------------------------------------------ */
/* Smart model plan access (Nova Plus Pro & Nova Business)             */
/* ------------------------------------------------------------------ */

const SMART_PLAN_REQUIRED_MESSAGE =
  'Smart is available on Nova Plus Pro and Nova Business. Upgrade your plan, or switch to Auto in Settings → Model.';

function isSmartModel(m) {
  return String(m ?? '').trim().toLowerCase() === 'smart';
}

/** True when a release-log feature is enabled for this account/install. */
function featureOn(id) {
  if (id === 'owner_console') return !!S.owner;
  if (!Array.isArray(S.features)) return true; // gateway offline/unknown: don't hide built-ins
  return S.features.includes(id);
}

/** True while a given Settings tab is the visible overlay pane. */
function settingsTabVisible(tab) {
  return S.overlay === 'settings' && S.settingsTab === tab;
}
function keysVisible() {
  return settingsTabVisible('keys');
}
function planVisible() {
  return settingsTabVisible('plan');
}
function updateVisible() {
  return settingsTabVisible('update');
}
function ownerVisible() {
  return settingsTabVisible('owner') && !!S.owner;
}

function setOwnerFlag(on) {
  const next = Boolean(on);
  S.owner = next;
  const ownerTab = $('#panel .settings-tab[data-stab="owner"]');
  const ownerPane = $('#panel .settings-pane[data-spane="owner"]');
  if (ownerTab) ownerTab.classList.toggle('hidden', !next);
  if (ownerPane) ownerPane.classList.toggle('hidden', !next);
  if (!next && S.overlay === 'settings') {
    stopOwnerPolling();
    if (S.settingsTab === 'owner') switchSettingsTab('model');
  }
}

let featureVisibilitySig = null;

function applyFeatureVisibility() {
  const voiceOn = featureOn('live_voice');
  if (!voiceOn) {
    $('#callBtn')?.classList.add('hidden');
    $('#bpCallBtn')?.classList.add('hidden');
  }
  const imagesOn = featureOn('image_tools');
  $('#composerAttach')?.classList.toggle('hidden', !imagesOn);
  if (!imagesOn && pendingAttachments.length) clearPendingAttachments();
  const sig = `${voiceOn}|${featureOn('gmail_connector')}|${imagesOn}`;
  if (featureVisibilitySig === sig) return;
  featureVisibilitySig = sig;
  if (!S.api) return;
  renderTopbar();
  // If the connectors picker is open, re-render it with the new catalog.
  if (S.overlay === 'connect-apps') renderConnectBody?.();
}

/** Paid plans are the only ones where Smart can run; offline/free is locked.
 *  When the gateway sends the enabled feature list, Smart also needs smart_routing. */
function isPaidPlanBilling(b) {
  if (!b || b.licenseValid === false || (b.plan !== 'plus' && b.plan !== 'business')) return false;
  if (Array.isArray(b.features) && !b.features.includes('smart_routing')) return false;
  return true;
}

function setPlanAccessFromBilling(b) {
  S.planAccess = { active: isPaidPlanBilling(b), plan: b?.plan || 'free', at: Date.now() };
  if (b && Array.isArray(b.features)) S.features = b.features;
  if (b && b.online && b.licenseValid !== false && typeof b.owner === 'boolean') setOwnerFlag(b.owner);
  applySmartCardState();
  applyFeatureVisibility();
  return S.planAccess;
}

/** Ask the app server whether this install/account belongs to the Nova owner. */
async function refreshOwnerAccess() {
  try {
    const st = await api('/api/owner/status');
    S.ownerStatus = st;
    if (Array.isArray(st.features)) S.features = st.features;
    setOwnerFlag(st.owner === true);
    if (S.api) applyFeatureVisibility();
    return st;
  } catch {
    S.ownerStatus = null;
    return null;
  }
}

/** Fetch fresh plan access from the app's billing endpoint (never throws). */
async function refreshPlanAccess() {
  if (!S.planAccessPromise) {
    S.planAccessPromise = api('/api/billing')
      .then(({ billing }) => setPlanAccessFromBilling(billing))
      .catch(() => {
        S.planAccess = { active: false, plan: 'free', error: true, at: Date.now() };
        applySmartCardState();
        return S.planAccess;
      })
      .finally(() => {
        S.planAccessPromise = null;
      });
  }
  return S.planAccessPromise;
}

function applySmartCardState() {
  const card = $('#smartModelCard');
  if (!card) return;
  const access = S.planAccess;
  const status = !access ? 'pending' : access.active ? 'active' : 'locked';
  card.dataset.planAccess = status;
  card.classList.toggle('locked', status === 'locked');
  card.setAttribute('aria-disabled', status === 'locked' ? 'true' : 'false');
  const desc = $('#smartModelDesc');
  if (desc) {
    desc.textContent =
      status === 'locked'
        ? 'Inspects each task and switches between the best models mid-task. Available on Nova Plus Pro and Nova Business — click to compare plans, or keep using Auto for free.'
        : 'Task-aware routing across your API keys, Nova Cloud and local Ollama. Picks the model with the right strengths and speed for each step and switches mid-task — planning and tool calls with one, deep reasoning or writing with another.';
  }
}

/** Short, human-friendly model label: drop the provider prefix but keep
 *  model ids that contain their own colons (qwen3.5:4b, ...:free). */
function shortModelName(m) {
  if (!m || m === 'auto') return 'auto';
  if (isSmartModel(m)) return 'smart';
  const idx = m.indexOf(':');
  const rest = idx === -1 ? m : m.slice(idx + 1);
  const tail = rest.split('/').slice(-1)[0] || rest;
  return NOVA_MODEL_INFO[tail]?.label || tail;
}

function groupModelSummary(group = currentGroup()) {
  const members = groupMembersOf(group);
  if (!members.length) return 'no bots';
  const models = [...new Set(members.map((b) => b.model || 'auto'))];
  if (models.length === 1) {
    const m = models[0];
    return m === 'auto' ? 'auto model' : isSmartModel(m) ? 'smart routing' : shortModelName(m);
  }
  return 'mixed models';
}

/* ------------------------------------------------------------------ */
/* appearance                                                          */
/* ------------------------------------------------------------------ */

/** Browser home page input → canonical URL ('' = built-in start page). Mirrors
 *  cleanHomePage() in server/store.js so the draft matches what is saved. */
function cleanHomePageInput(raw) {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 2048) return '';
  const candidate = /^https?:\/\//i.test(s)
    ? s
    : !/\s/.test(s) && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d{1,5})?(?:[/?#].*)?$/i.test(s)
      ? `https://${s}`
      : '';
  if (!candidate) return '';
  try {
    const u = new URL(candidate);
    if (!/^https?:$/.test(u.protocol) || !u.hostname) return '';
    return u.href.slice(0, 2048);
  } catch {
    return '';
  }
}

function normalizeSoundSettings(snd = {}) {
  const src = snd && typeof snd === 'object' ? snd : {};
  const vol = (v, fb) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fb;
  };
  const flag = (v, fb) => (typeof v === 'boolean' ? v : fb);
  return {
    master: vol(src.master, 0.7),
    interface: vol(src.interface, 0.6),
    character: vol(src.character, 0.6),
    notification: vol(src.notification, 0.7),
    music: vol(src.music, 0.4),
    muted: flag(src.muted, false),
    interfaceMuted: flag(src.interfaceMuted, false),
    characterMuted: flag(src.characterMuted, false),
    notificationMuted: flag(src.notificationMuted, false),
    musicMuted: flag(src.musicMuted, false),
  };
}

function normalizeSettings(st = {}) {
  const pick = (list, value, fallback) => (list.some((x) => (x.id ?? x) === value) ? value : fallback);
  const steps = Number(st.maxSteps);
  const rawModel = typeof st.defaultModel === 'string' ? st.defaultModel.trim() : '';
  const defaultModel = !rawModel ? 'auto' : rawModel.toLowerCase() === 'smart' ? 'smart' : rawModel;
  return {
    mode: st.mode === 'ask' ? 'ask' : 'full',
    defaultModel,
    maxSteps: Number.isFinite(steps) ? Math.max(1, Math.min(100, Math.round(steps))) : 40,
    theme: pick(THEMES, st.theme, APPEARANCE_DEFAULTS.theme),
    accent: pick(ACCENTS, st.accent, APPEARANCE_DEFAULTS.accent),
    density: pick(DENSITIES, st.density, APPEARANCE_DEFAULTS.density),
    backdrop: pick(BACKDROPS, st.backdrop, APPEARANCE_DEFAULTS.backdrop),
    textSize: pick(TEXT_SIZES, st.textSize, APPEARANCE_DEFAULTS.textSize),
    deviceTools: st.deviceTools !== false,
    toolApproval: st.toolApproval === 'always' ? 'always' : 'ask',
    browserControl: st.browserControl !== false,
    browserEngine: st.browserEngine === 'chrome' ? 'chrome' : 'builtin',
    browserHomePage: cleanHomePageInput(st.browserHomePage),
    browserApproval: st.browserApproval === 'ask' ? 'ask' : 'always',
    cleanStreaming: st.cleanStreaming === true,
    reducedMotion: st.reducedMotion === true,
    companionEnabled: st.companionEnabled !== false,
    companionAnimations: st.companionAnimations !== false,
    sound: normalizeSoundSettings(st.sound),
  };
}

/** Apply theme / accent / density / backdrop / text size to the document.
 *  Themes are plain CSS variables so switching is instant and works offline. */
function applyAppearance(settings) {
  const a = normalizeSettings(settings ?? S.api?.settings ?? {});
  const root = document.documentElement;
  root.dataset.theme = a.theme;
  root.dataset.accent = a.accent;
  root.dataset.density = a.density;
  root.dataset.backdrop = a.backdrop;
  root.dataset.textSize = a.textSize;
  root.classList.toggle('reduced-motion', a.reducedMotion === true);
  root.classList.toggle('companion-enabled', a.companionEnabled !== false);
}

function modelDisplayLabel(m) {
  if (!m || m === 'auto') return 'Auto';
  if (isSmartModel(m)) return 'Smart';
  const idx = m.indexOf(':');
  const provider = idx === -1 ? '' : m.slice(0, idx);
  const p = S.api?.providers?.find((x) => x.id === provider);
  return p ? `${p.label} · ${shortModelName(m)}` : shortModelName(m);
}

function listTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return d.toTimeString().slice(0, 5);
  const days = (now - d) / 86400000;
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function dateLabel(iso) {
  const d = iso ? new Date(iso) : new Date();
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

function plainPreview(text, max = 52) {
  const clean = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function lastMessageOf(session) {
  const msgs = session?.messages ?? [];
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === 'assistant' || msgs[i].role === 'user') return msgs[i];
  }
  return null;
}

async function refresh() {
  S.api = await api('/api/state');
  applyAppearance(S.api.settings);
  // State carries the caller's owner flag + enabled release-log features.
  if (Array.isArray(S.api.features)) S.features = S.api.features;
  if (S.api.owner === true) setOwnerFlag(true);
  applyFeatureVisibility();
  if (S.api.work) S.workUI?.setWork?.(S.api.work);

  const groupValid = S.groupId && S.api.groups.some((g) => g.id === S.groupId);

  if (groupValid) {
    S.botId = null;
    const inGroup = S.api.sessions
      .filter((s) => s.groupId === S.groupId)
      .sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)));
    if (!inGroup.some((s) => s.id === S.sessionId)) {
      S.sessionId = inGroup.at(-1)?.id ?? null;
      if (!S.sessionId) {
        const { session } = await api('/api/sessions', {
          method: 'POST',
          body: { groupId: S.groupId },
        });
        S.api.sessions.push(session);
        S.sessionId = session.id;
      }
    }
  } else {
    S.groupId = null;
    if (!S.api.bots.some((b) => b.id === S.botId)) {
      S.botId = S.api.bots[0]?.id ?? null;
      S.sessionId = null;
    }
    if (
      S.botId &&
      !S.api.sessions.some((s) => s.id === S.sessionId && s.botId === S.botId && !s.groupId)
    ) {
      const forBot = S.api.sessions
        .filter((s) => s.botId === S.botId && !s.groupId)
        .sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)));
      S.sessionId = forBot.at(-1)?.id ?? null;
      if (!S.sessionId) {
        const { session } = await api('/api/sessions', { method: 'POST', body: { botId: S.botId } });
        S.api.sessions.push(session);
        S.sessionId = session.id;
      }
    }
  }

  localStorage.setItem('noru.bot', S.botId ?? '');
  localStorage.setItem('noru.group', S.groupId ?? '');
  localStorage.setItem('noru.session', S.sessionId ?? '');
  renderAll();
  S.companion?.refresh?.();
}

/* ------------------------------------------------------------------ */
/* rail + list pane                                                    */
/* ------------------------------------------------------------------ */

function renderRail() {
  $$('.rail-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.pane === S.pane);
  });
}

function botItemHtml(b) {
  const sessions = S.api.sessions.filter((s) => s.botId === b.id && !s.groupId);
  const thinking = sessions.some((s) => S.streams.has(s.id));
  const latest = sessions.slice().sort((a, c) => String(c.updatedAt).localeCompare(String(a.updatedAt)))[0];
  const preview =
    plainPreview(lastMessageOf(latest)?.content ?? '') ||
    plainPreview(b.tagline || '') ||
    plainPreview(b.instructions ?? '') ||
    'Say hi to start chatting';
  const active = b.id === S.botId && !S.groupId;
  return `
    <div class="item bot-card ${active ? 'active' : ''}" data-bot="${esc(b.id)}" role="button" tabindex="0" aria-pressed="${active}">
      <span class="ava" data-wake="bot:${esc(b.id)}">${avatarSvg(b.id || b.name, 44, false, '', b.appearance)}</span>
      <div class="item-main">
        <div class="item-title">${esc(b.name)}</div>
        <div class="item-sub">${thinking ? thinkingPreviewHtml() : esc(preview)}</div>
      </div>
      <button class="item-edit" type="button" data-edit-bot="${esc(b.id)}" title="Edit bot &amp; avatar" aria-label="Edit ${esc(b.name)}">
        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" />
          <path d="M13.5 7.5l3 3" />
        </svg>
      </button>
    </div>`;
}

function groupItemHtml(g) {
  const members = groupMembersOf(g);
  const sessions = S.api.sessions.filter((s) => s.groupId === g.id);
  const thinking = sessions.some((s) => S.streams.has(s.id));
  const latest = sessions
    .slice()
    .sort((a, c) => String(c.updatedAt).localeCompare(String(a.updatedAt)))[0];
  const preview =
    plainPreview(lastMessageOf(latest)?.content ?? '') ||
    members.map((b) => b.name).join(', ') ||
    'No bots yet';
  return `
    <div class="item ${g.id === S.groupId ? 'active' : ''}" data-group="${esc(g.id)}">
      <span class="ava" data-wake="group:${esc(g.id)}">${groupAvatarHtml(g, 44)}</span>
      <div class="item-main">
        <div class="item-title">${esc(g.name)}</div>
        <div class="item-sub">${thinking ? thinkingPreviewHtml() : esc(preview)}</div>
      </div>
      <div class="item-side">
        <span class="item-time">${esc(listTime(latest?.updatedAt ?? g.createdAt))}</span>
        <button class="item-edit" type="button" data-edit-group="${esc(g.id)}" title="Edit group" aria-label="Edit ${esc(g.name)}">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" />
            <path d="M13.5 7.5l3 3" />
          </svg>
        </button>
      </div>
    </div>`;
}

function sessionItemHtml(s) {
  const grp = s.groupId ? S.api.groups.find((g) => g.id === s.groupId) : null;
  const bot = s.groupId ? null : S.api.bots.find((b) => b.id === s.botId);
  const preview = plainPreview(lastMessageOf(s)?.content ?? '') || 'No messages yet';
  const streamPreview = S.streams.has(s.id) ? thinkingPreviewHtml() : esc(preview);
  const ava = grp
    ? groupAvatarHtml(grp, 44)
    : avatarSvg(bot?.id || s.botId, 44, false, '', bot?.appearance);
  return `
    <div class="item ${s.id === S.sessionId ? 'active' : ''}" data-session="${esc(s.id)}">
      <span class="ava" data-wake="session:${esc(s.id)}">${ava}</span>
      <div class="item-main">
        <div class="item-title">${esc(s.title || 'New chat')}</div>
        <div class="item-sub">${esc(grp ? `${grp.name} · ` : bot ? `${bot.name} · ` : '')}${streamPreview}</div>
      </div>
      <div class="item-side">
        <span class="item-time">${esc(listTime(s.updatedAt))}</span>
        <button class="item-edit item-del" type="button" data-del-session="${esc(s.id)}" title="Delete chat" aria-label="Delete chat ${esc(s.title || 'New chat')}">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 7h16" />
            <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7" />
            <path d="M6.5 7l.8 11.2A1.8 1.8 0 0 0 9.1 20h5.8a1.8 1.8 0 0 0 1.8-1.8L17.5 7" />
            <path d="M10 11v5M14 11v5" />
          </svg>
        </button>
      </div>
    </div>`;
}

function routineItemHtml(r) {
  return `
    <div class="item" data-routine="${esc(r.id)}">
      <span class="ava">${routineIcon()}</span>
      <div class="item-main">
        <div class="item-title">${esc(r.name)}</div>
        <div class="item-sub">${esc(r.enabled ? r.scheduleText : 'paused')} · ${esc(plainPreview(r.prompt, 34))}</div>
      </div>
      <span class="item-time">${esc(listTime(r.lastRunAt || r.nextRunAt))}</span>
    </div>`;
}

function renderPane() {
  renderRail();
  if (S.pane === 'bots') S.pane = 'sessions';
  const titles = { sessions: 'Chats', groups: 'Groups', routines: 'Routines' };
  $('#paneTitle').textContent = titles[S.pane] ?? 'Chats';
  const hints = {
    sessions: 'Pick a bot or jump back into a conversation.',
    groups: 'Bring two or more bots together in one chat.',
    routines: S.groupId ? 'Routines run on a solo bot.' : 'Scheduled runs for this bot.',
  };
  const hintEl = $('#paneHint');
  if (hintEl) hintEl.textContent = hints[S.pane] ?? '';
  const addBtn = $('#paneAdd');
  if (addBtn) {
    const label = S.pane === 'groups' ? 'New group' : S.pane === 'routines' ? 'New routine' : 'New bot';
    addBtn.title = label;
    addBtn.setAttribute('aria-label', label);
  }
  const q = S.search.trim().toLowerCase();
  const list = $('#paneList');

  if (S.pane === 'sessions') {
    const bots = (S.api.bots ?? [])
      .filter(
        (b) =>
          !q ||
          [b.name, b.tagline, b.instructions].some((t) => String(t || '').toLowerCase().includes(q)),
      )
      .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: 'base' }));
    const sessions = (S.api.sessions ?? [])
      .filter((s) => {
        if (!q) return true;
        const bot = s.botId ? S.api.bots.find((b) => b.id === s.botId) : null;
        const grp = s.groupId ? (S.api.groups ?? []).find((g) => g.id === s.groupId) : null;
        const hay = [s.title, bot?.name, grp?.name, lastMessageOf(s)?.content].join(' ').toLowerCase();
        return hay.includes(q);
      })
      .slice()
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    const botsBlock = `
      <section class="ws-sec ws-sec-bots">
        <div class="ws-sec-head">
          <h3>Your bots</h3>
          <button type="button" class="ws-newbot" id="wsNewBot" title="Create a bot"><span>+</span> New bot</button>
        </div>
        ${
          bots.length
            ? `<div class="ws-bots">${bots.map(botItemHtml).join('')}</div>`
            : '<div class="pane-empty">No bots match your search.</div>'
        }
      </section>`;
    const chatsBlock = `
      <section class="ws-sec ws-sec-chats">
        <div class="ws-sec-head">
          <h3>Recent chats</h3>
          <span class="ws-count">${sessions.length}</span>
        </div>
        ${
          sessions.length
            ? `<div class="ws-chats">${sessions.map(sessionItemHtml).join('')}</div>`
            : `<div class="pane-empty">${q ? 'No chats match your search.' : 'No chats yet. Pick a bot above or tap New chat to start one.'}</div>`
        }
      </section>`;
    list.innerHTML = botsBlock + chatsBlock;
    $$('#paneList .item[data-bot]').forEach((el) => {
      el.addEventListener('click', () => switchBot(el.dataset.bot));
      el.addEventListener('keydown', (e) => {
        if (e.target !== el) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          switchBot(el.dataset.bot);
        }
      });
    });
    $$('#paneList .item-edit[data-edit-bot]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openBotEditor(el.dataset.editBot);
      }),
    );
    $('#wsNewBot')?.addEventListener('click', () => openBotEditor(null));
    $$('#paneList .item[data-session]').forEach((el) =>
      el.addEventListener('click', () => switchSession(el.dataset.session)),
    );
    $$('#paneList .item-del[data-del-session]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteSession(el.dataset.delSession);
      }),
    );
  } else if (S.pane === 'groups') {
    const groups = (S.api.groups ?? []).filter((g) => !q || g.name.toLowerCase().includes(q));
    list.innerHTML = groups.length
        ? groups.map(groupItemHtml).join('')
        : '<div class="pane-empty">No groups yet. Tap + to bring two or more bots together in one chat.</div>';
    $$('#paneList .item[data-group]').forEach((el) =>
      el.addEventListener('click', () => switchGroup(el.dataset.group)),
    );
    $$('#paneList .item-edit[data-edit-group]').forEach((el) =>
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        openGroupEditor(el.dataset.editGroup);
      }),
    );
  } else {
    const routines = S.api.routines
      .filter((r) => r.botId === S.botId)
      .filter((r) => !q || r.name.toLowerCase().includes(q));
    list.innerHTML = routines.length
      ? routines.map(routineItemHtml).join('')
      : `<div class="pane-empty">${S.groupId ? 'Routines run on a single bot. Open a bot to manage its routines.' : 'No routines for this bot yet. Tap + to add one.'}</div>`;
    $$('#paneList .item[data-routine]').forEach((el) =>
      el.addEventListener('click', () => openRoutines()),
    );
  }
  restoreWake();
}

/* ------------------------------------------------------------------ */
/* chat header + topbar                                                */
/* ------------------------------------------------------------------ */

function renderTopbar() {
  const bot = currentBot();
  const group = currentGroup();
  const session = currentSession();
  const av = $('#chatAvatar');

  if (group) {
    const members = groupMembersOf(group);
    av.innerHTML = groupAvatarHtml(group, 44);
    $('#chatTitle').textContent = group.name;
    $('#chatSub').textContent = `${members.length} ${members.length === 1 ? 'bot' : 'bots'} · ${groupModelSummary(group)}${session?.title ? ` · ${session.title}` : ''}`;
    const models = [...new Set(members.map((b) => b.model || 'auto'))];
    $('#modelLabel').textContent = models.length === 1 ? shortModelName(models[0]) : 'mixed';
    $('#statusBot').textContent = `group ${group.name}`;
    $('#statusModel').textContent = `model ${models.length === 1 ? models[0] : 'mixed'}`;
    $('#customizeBtn').title = 'Edit group';
    $('#input').placeholder = `Message ${group.name}…`;
  } else if (bot) {
    av.innerHTML = avatarSvg(bot.id || bot.name, 44, true, '', bot.appearance);
    $('#chatTitle').textContent = bot.name;
    const model =
      bot.model && bot.model !== 'auto'
        ? isSmartModel(bot.model)
          ? 'smart routing'
          : shortModelName(bot.model)
        : 'auto model';
    const eff = efficiencyInfo(bot.efficiency);
    $('#chatSub').textContent = [bot.tagline, model, `${eff.label} efficiency`, session?.title || 'new chat']
      .filter(Boolean)
      .join(' · ');
    const shortModel = shortModelName(bot.model);
    $('#modelLabel').textContent = shortModel;
    $('#statusBot').textContent = `bot ${bot.name}`;
    $('#statusModel').textContent = `model ${bot.model ?? 'auto'}`;
    $('#customizeBtn').title = 'Customize bot';
    $('#input').placeholder = `Message ${bot.name}…`;
  } else {
    av.innerHTML = avatarSvg('noru', 44, true);
    $('#chatTitle').textContent = 'Nova';
    $('#chatSub').textContent = '';
    $('#modelLabel').textContent = 'auto';
    $('#statusBot').textContent = 'no bot';
    $('#statusModel').textContent = 'model auto';
    $('#customizeBtn').title = 'Customize';
    $('#input').placeholder = 'What do you want to know?';
  }
  renderComposerMascot(bot, group);
  S.companion?.refresh?.();
  const callBtn = $('#callBtn');
  if (callBtn) {
    const canCall = !!bot && !group && featureOn('live_voice');
    callBtn.classList.toggle('hidden', !canCall);
    if (canCall) {
      callBtn.title = `Call ${bot.name}`;
      callBtn.setAttribute('aria-label', `Call ${bot.name}`);
    }
  }
  av.classList.toggle('talking', hasActiveStream());

  const mode = S.api.settings.mode;
  const modeEl = $('#modeChip');
  modeEl.textContent = mode === 'full' ? 'full access' : 'ask first';
  modeEl.className = `chip ${mode === 'full' ? 'warn' : ''}`;
  modeEl.title = 'Permission mode — change in Settings';

  const modelChip = $('#modelChip');
  if (modelChip) {
    const groupModels = group ? [...new Set(groupMembersOf(group).map((b) => b.model || 'auto'))] : [];
    const currentLabel = group
      ? groupModels.length === 1
        ? modelDisplayLabel(groupModels[0])
        : 'Mixed models'
      : modelDisplayLabel(bot?.model || S.api.settings?.defaultModel || 'auto');
    modelChip.title = `Model: ${currentLabel} · change in Settings`;
  }

  const tokens = session?.tokens;
  $('#statusTokens').textContent = tokens
    ? `↑${tokens.prompt_tokens ?? 0} ↓${tokens.completion_tokens ?? 0}`
    : '';

  const activeStream = S.sessionId ? S.streams.get(S.sessionId) : null;
  if (activeStream?.ctx?.modelLabel) {
    $('#statusModel').textContent = activeStream.ctx.modelLabel;
    $('#statusModel').title = activeStream.ctx.modelTitle || '';
  }

  syncBotPanel();
  renderBotPanel();
  syncStreamingUi();
}

/* ------------------------------------------------------------------ */
/* transcript                                                          */
/* ------------------------------------------------------------------ */

const TOOL_LABELS = {
  read_file: 'Reading',
  write_file: 'Writing',
  edit_file: 'Editing',
  list_dir: 'Listing files',
  shell: 'Running command',
  remember: 'Saving to memory',
  fetch_url: 'Fetching',
  computer: 'Using computer',
  use_app: 'Using app',
};

function toolLabel(call) {
  return TOOL_LABELS[call.name] || call.name;
}

function toolArg(call) {
  try {
    const a = JSON.parse(call.args || '{}');
    const v = a.path ?? a.url ?? a.command ?? a.text ?? Object.values(a).find((x) => typeof x === 'string');
    if (!v) return '';
    return String(v).replace(/\s+/g, ' ').slice(0, 64);
  } catch {
    return '';
  }
}

function toolHtml(call, stateClass = 'ok') {
  const open = S.openTools.has(call.id) ? ' open' : '';
  return `<div class="tool ${stateClass}${open}" data-tool="${esc(call.id)}" data-tool-name="${esc(call.name || '')}">
    <div class="tool-head">
      <span class="tool-dot"></span>
      <span class="tool-name">${esc(toolLabel(call))}</span>
      <span class="tool-arg">${esc(toolArg(call))}</span>
    </div>
    <div class="tool-body">${esc(call.result ?? call.args ?? '')}</div>
  </div>`;
}

function toolGroupSummary(calls) {
  const counts = new Map();
  for (const c of calls) {
    const label = toolLabel(c);
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, n]) => (n > 1 ? `${label} ?${n}` : label))
    .join(' ? ');
}

function toolGroupHtml(calls, { live = false } = {}) {
  const list = (calls ?? []).filter(Boolean);
  if (!list.length) return '';
  const states = list.map((c) => (c.running ? 'running' : String(c.result ?? '').startsWith('error:') ? 'bad' : 'ok'));
  if (list.length === 1 && !live) return toolHtml(list[0], states[0]);
  const key = live ? 'live' : list[0].id || '';
  const running = states.includes('running');
  const bad = states.includes('bad');
  const open = live || running || S.openToolGroups.has(key);
  return `<div class="tool-group${open ? ' open' : ''}${running ? ' running' : ''}${bad ? ' has-bad' : ''}" data-tool-group="${esc(key)}">
    <button type="button" class="tool-group-head" aria-expanded="${open}">
      <span class="tool-group-chev" aria-hidden="true">?</span>
      <span class="tool-group-dot" aria-hidden="true"></span>
      <span class="tool-group-title">${running ? `Working ? ${list.length} step${list.length === 1 ? '' : 's'}` : `Used ${list.length} tools`}</span>
      <span class="tool-group-sum">${esc(toolGroupSummary(list))}</span>
    </button>
    <div class="tool-group-body">${list.map((c, i) => toolHtml(c, states[i])).join('')}</div>
  </div>`;
}

function updateToolGroup(group) {
  if (!group) return;
  const tools = [...group.querySelectorAll('.tool')];
  if (!tools.length) return;
  const running = tools.some((t) => t.classList.contains('running'));
  const bad = tools.some((t) => t.classList.contains('bad'));
  group.classList.toggle('running', running);
  group.classList.toggle('has-bad', bad);
  const title = $('.tool-group-title', group);
  if (title) title.textContent = running ? `Working ? ${tools.length} step${tools.length === 1 ? '' : 's'}` : `Used ${tools.length} tools`;
  const sum = $('.tool-group-sum', group);
  if (sum) {
    const calls = tools.map((t) => ({ name: t.dataset.toolName || '', args: '{}' }));
    // Tool labels are already rendered inside each row; rebuild the summary from them.
    const labels = tools.map((t) => $('.tool-name', t)?.textContent?.trim() || 'Tool');
    const counts = new Map();
    for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
    sum.textContent = [...counts.entries()].map(([label, n]) => (n > 1 ? `${label} ?${n}` : label)).join(' ? ');
  }
}

function bindTools(root) {
  $$('.tool-head', root).forEach((head) => {
    if (head.dataset.bound) return;
    head.dataset.bound = '1';
    head.addEventListener('click', () => {
      const el = head.closest('.tool');
      el.classList.toggle('open');
      if (el.classList.contains('open')) S.openTools.add(el.dataset.tool);
      else S.openTools.delete(el.dataset.tool);
    });
  });
  $$('.tool-group-head', root).forEach((head) => {
    if (head.dataset.bound) return;
    head.dataset.bound = '1';
    head.addEventListener('click', () => {
      const group = head.closest('.tool-group');
      if (!group) return;
      const open = group.classList.toggle('open');
      head.setAttribute('aria-expanded', String(open));
      const key = group.dataset.toolGroup;
      if (key && key !== 'live') {
        if (open) S.openToolGroups.add(key);
        else S.openToolGroups.delete(key);
      }
    });
  });
}

const UPGRADE_TITLES = {
  quota_exceeded: "You've reached today's hosted token limit",
  invalid_license: 'License key not recognised',
  license_expired: 'Your Nova Plus Pro license has expired',
  license_revoked: 'Your Nova Plus Pro license was revoked',
  plan_required: 'Smart needs Nova Plus Pro or Business',
  upstream_quota: "Nova Cloud's hosted models are out of credits",
  hosted_limit: 'Nova Cloud hosted models are unavailable',
};

function upgradeCardHtml(ev) {
  const planRequired = ev.code === 'plan_required';
  const upstreamOut = ev.code === 'upstream_quota' || ev.code === 'hosted_limit';
  return `<div class="upgrade-card">
    <div class="uc-eyebrow">Nova Cloud</div>
    <div class="uc-title">${esc(UPGRADE_TITLES[ev.code] || 'Hosted limit reached')}</div>
    <div class="uc-msg">${esc(ev.message || '')}</div>
    <div class="uc-actions">
      ${
        upstreamOut
          ? ''
          : '<button type="button" class="btn primary sm" data-uc="plan">Compare plans</button>'
      }
      <button type="button" class="${upstreamOut ? 'btn primary' : 'btn'} sm" data-uc="settings">Switch model in Settings</button>
      <button type="button" class="btn sm" data-uc="key">Use your own key — free</button>
    </div>
  </div>`;
}

function bindUpgradeCards(root) {
  $$('.upgrade-card', root).forEach((card) => {
    if (card.dataset.bound) return;
    card.dataset.bound = '1';
    $('[data-uc="plan"]', card)?.addEventListener('click', () => openPlan());
    $('[data-uc="key"]', card)?.addEventListener('click', () => {
      closeOverlay();
      openSettings('keys');
    });
    $('[data-uc="settings"]', card)?.addEventListener('click', () => {
      closeOverlay();
      openSettings('model');
    });
  });
}

/** Remove inline model-thinking blocks (..., etc.) from reply text. */
function stripThinkBlocks(src) {
  const s = String(src ?? '');
  if (!s) return '';
  // Same tags as the server-side streaming filter (server/thinking.js).
  const re = /<\s*(\/?)\s*(?:think|thinking|thought|reasoning)\b[^>]*>/gi;
  let out = '';
  let pos = 0;
  let depth = 0;
  let m;
  while ((m = re.exec(s))) {
    if (depth === 0) out += s.slice(pos, m.index);
    depth = m[1] ? Math.max(0, depth - 1) : depth + 1;
    pos = re.lastIndex;
  }
  if (depth === 0) out += s.slice(pos);
  return out.trim();
}

function attachmentUrl(a) {
  return a?.url || (a?.id ? `/api/attachments/${encodeURIComponent(a.id)}` : '');
}

/** Thumbnails for pictures the user attached to a message / is about to send. */
function attachmentsHtml(list) {
  const items = Array.isArray(list) ? list.filter(Boolean) : [];
  if (!items.length) return '';
  return `<div class="att-list">${items
    .map((a) => {
      const url = attachmentUrl(a);
      const label = esc(a.name || 'Picture');
      return `<a class="att-img" href="${esc(url)}" target="_blank" rel="noopener" title="${label}"><img src="${esc(url)}" alt="${label}" loading="lazy"></a>`;
    })
    .join('')}</div>`;
}

/** Pictures a bot generated in the chat. */
function imagesHtml(list) {
  const items = Array.isArray(list) ? list.filter(Boolean) : [];
  if (!items.length) return '';
  return `<div class="gen-img-list">${items
    .map((a) => {
      const url = attachmentUrl(a);
      const label = esc(a.prompt || a.name || 'Generated picture');
      return `<figure class="gen-img"><a href="${esc(url)}" target="_blank" rel="noopener" title="${label}"><img src="${esc(url)}" alt="${label}" loading="lazy"></a></figure>`;
    })
    .join('')}</div>`;
}

// Navigation stays outside the replaceable transcript, including while streaming.
const messageIcons = {
  pinned: '<path d="M8 3h8l-1 7 4 4v1H5v-1l4-4-1-7ZM12 15v6"/>',
  bookmarked: '<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4Z"/>',
};
const markIcon = kind => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${messageIcons[kind]}</svg>`;
function messageControls(message,index) {
  return '<div class="message-marks">' + Object.keys(messageIcons).map(kind => {
    const on = message[kind] === true;
    const label = kind==='pinned' ? (on?'Unpin message':'Pin message') : (on?'Remove bookmark':'Bookmark message');
    return `<button type="button" data-mark="${kind}" data-index="${index}" title="${label}" aria-label="${label}" aria-pressed="${on}">${markIcon(kind)}</button>`;
  }).join('')+'</div>';
}
function mountMessageFinder() {
  const log = $('#transcript');
  const nav = document.createElement('nav');
  nav.className = 'message-finder';
  nav.setAttribute('aria-label','Conversation navigation');
  nav.hidden = true;
  nav.innerHTML = `<label>
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
    <input type="search" placeholder="Find in chat" aria-label="Find in chat" autocomplete="off" />
    </label>
    <button type="button" data-filter="pinned" title="Pinned messages" aria-label="Pinned messages" aria-pressed="false">${markIcon('pinned')}<span>0</span></button>
    <button type="button" data-filter="bookmarked" title="Bookmarked messages" aria-label="Bookmarked messages" aria-pressed="false">${markIcon('bookmarked')}<span>0</span></button>
    <div hidden class="finder-results">
      <output aria-live="polite"></output>
      <button type="button" data-step="-1" aria-label="Previous match">↑</button>
      <button type="button" data-step="1" aria-label="Next match">↓</button>
      <button type="button" data-clear aria-label="Clear search">×</button>
    </div>`;
  log.before(nav);
  const input = $('input',nav), results = $('.finder-results',nav);
  let sessionId, filter = '', pos = 0, rows = [], matches = [], delay;
  function jump(scroll) {
    $('.message-target',log)?.classList.remove('message-target');
    const row = matches[pos];
    $('output',nav).textContent = row ? (pos+1)+' / '+matches.length : 'No matches';
    $$('[data-step]',nav).forEach(btn=>btn.disabled = matches.length < 2);
    if (row) {
      row.node.classList.add('message-target');
      if (scroll) row.node.scrollIntoView({block:'center',behavior:S.api?.settings?.reducedMotion ? 'instant':'smooth'});
    }
  }
  function update(scroll=false) {
    clearTimeout(delay); delay=null;
    const term = input.value.trim().toLocaleLowerCase();
    results.hidden = !term && !filter;
    for (const btn of $$('[data-filter]',nav)) {
      const k = btn.dataset.filter;
      btn.setAttribute('aria-pressed',String(k===filter));
      $('span',btn).textContent = rows.filter(row=>row.message[k]).length;
    }
    matches = results.hidden ? [] : rows.filter(row=>(!filter || row.message[filter]) && (!term || row.text.includes(term)));
    pos = Math.min(pos, Math.max(matches.length-1,0));
    jump(scroll);
  }
  function clear() { input.value=''; filter=''; pos=0; update(); }
  function step(by) {
    if (!matches.length) return;
    pos=(pos+by+matches.length)%matches.length;
    jump(true);
  }
  input.addEventListener('input',()=>{pos=0;clearTimeout(delay);delay=setTimeout(()=>update(true),120);});
  nav.addEventListener('keydown',e=>{
    if (e.key==='Escape') {e.preventDefault(); e.stopPropagation();clear();input.blur();}
    if (e.target===input && e.key==='Enter') {
      e.preventDefault();
      if (delay) update(true);
      else step(e.shiftKey?-1:1);
    }
  });
  document.addEventListener('keydown',e=>{
    if (e.key.toLowerCase()!=='f'||!(e.ctrlKey||e.metaKey)||S.overlay||nav.hidden) return;
    e.preventDefault();input.focus();input.select();
  });
  nav.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if (!btn) return;
    if (btn.hasAttribute('data-clear')) return clear();
    if (btn.dataset.step) return step(Number(btn.dataset.step));
    filter = filter===btn.dataset.filter ? '' : btn.dataset.filter;
    pos=0;
    update(true);
  });
  log.addEventListener('click',async e=>{
    const btn=e.target.closest('button[data-mark]');
    if (!btn) return;
    const session=currentSession(), index=Number(btn.dataset.index), kind=btn.dataset.mark;
    const m=session?.messages?.[index];
    if (!m) return;
    const next=!m[kind];
    btn.disabled=true;
    try {
      await api('/api/sessions/'+session.id+'/marks',{method:'PATCH',body:{index,kind,on:next,role:m.role,at:m.at}});
      const record=S.api.sessions.find(s=>s.id===session.id)?.messages?.[index];
      if (record && record.at===m.at) record[kind]=next;
      if (sessionId!==session.id) return;
      const row = rows.find(r=>r.index===index);
      if (!row || row.message.at!==m.at) return;
      row.message[kind]=next;
      $('.message-marks',row.node).outerHTML=messageControls(row.message,index);
      update(Boolean(filter));
    } catch(err) {toast(err.message,true);}
    finally {btn.disabled=false;}
  });
  return session => {
    const changed=sessionId!==session?.id;
    sessionId=session?.id;
    rows = session ? $$('[data-message-index]',log).map(node=>{
      const index=Number(node.dataset.messageIndex);
      return {node,index,message:session.messages[index],text:node.textContent.toLocaleLowerCase()};
    }) : [];
    nav.hidden = rows.length===0;
    if (changed || nav.hidden) clear();
    else update();
  };
}
const syncMessageFinder = mountMessageFinder();

function messageHtml(m, { group = false, index } = {}) {
  if (m.role === 'user') {
    const text = m.content ? `<div class="text">${esc(m.content)}</div>` : '';
    const pics = attachmentsHtml(m.attachments);
    return `<div data-message-index="${index}" class="msg user${pics ? ' has-attachments' : ''}">${text}${pics}${messageControls(m,index)}</div>`;
  }
  if (m.role === 'event' && m.event === 'upgrade_required') {
    return `<div class="msg event">${upgradeCardHtml(m)}</div>`;
  }
  if (m.role === 'event' && m.event === 'error') {
    return `<div class="msg system error">${esc(m.message)}</div>`;
  }
  if (m.role === 'assistant') {
    const tools = (m.toolCalls ?? []).length
      ? toolGroupHtml(
          m.toolCalls.map((c) => ({ ...c, result: c.result })),
        )
      : '';
    const answer = stripThinkBlocks(m.content);
    // Tool-call steps are intermediate work, not the bot's reply — only show
    // the real answer text so the transcript stays clean and predictable.
    const bubble = answer && !(m.toolCalls ?? []).length ? `<div class="text">${md(answer)}</div>` : '';
    const images = imagesHtml(m.images);
    let sender = '';
    if (group) {
      const b = S.api.bots.find((x) => x.id === m.botId);
      const seed = m.botId || 'teammate';
      const av = b
        ? avatarSvg(b.id, 24, false, '', b.appearance)
        : avatarSvg(seed, 24, false);
      sender = `<div class="sender"><span class="sender-ava" data-wake="sender">${av}</span><span>${esc(m.botName || b?.name || 'Agent')}</span></div>`;
    }
    return `<div data-message-index="${index}" class="msg assistant${group ? ' group-msg' : ''}"><div class="assistant-content">${sender}${bubble}${tools}${images}</div>${messageControls(m,index)}</div>`;
  }
  return '';
}

function greetingForNow() {
  const h = new Date().getHours();
  if (h < 5 || h >= 18) return 'Good evening.';
  if (h < 12) return 'Good morning.';
  return 'Good afternoon.';
}

const SUGGESTION_ICONS = [
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="3.2"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19.5h14"/><path d="M12 4v10"/><path d="M8 10l4 4 4-4"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 7.5l3 3"/></svg>',
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h4l2 2h5A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/></svg>',
];

function renderTranscript({ keepScroll = false } = {}) {
  const el = $('#transcript');
  const container = $('.main');
  const suggestHost = $('#startSuggest');
  const prevScroll = el.scrollTop;
  const session = currentSession();
  const group = currentGroup();
  const groupChat = !!session?.groupId || (inGroupMode() && !session);
  const activeStream = session ? S.streams.get(session.id) : null;

  if (!session || (!session.messages.length && !activeStream)) {
    syncMessageFinder(null);
    container?.classList.add('chat-empty');
    const bot = currentBot();
    const members = groupChat ? groupMembersOf(group) : [];
    const suggestions = groupChat
      ? [
          ['Brainstorm three fresh ideas for a weekend project.', 'Brainstorm together'],
          ['Each of you share your take on my top priority today.', 'Get every take'],
          ['Split this task between you and report back.', 'Split a task'],
          ['Give me one bold idea and one safe idea.', 'Compare options'],
        ]
      : [
          ['Help me plan my week and pick my top three priorities.', 'Plan my week'],
          ['Explain how something works in simple, clear terms.', 'Explain something'],
          ['Draft a warm, polished email or message for me.', 'Draft a message'],
          ['Look at what is in my workspace and summarise it.', 'Check my workspace'],
        ];
    const hero = groupChat && group
      ? groupAvatarHtml(group, 62)
      : avatarSvg(bot?.id || 'noru', 62, true, '', bot?.appearance);
    const eyebrow = groupChat
      ? `${group?.name ?? 'Group'} · ${members.length} ${members.length === 1 ? 'bot' : 'bots'} ready`
      : `${bot?.name ?? 'Nova'} is ready`;
    const desc = groupChat
      ? members.map((b) => b.name).join(' · ') || 'Add bots to this group to start talking.'
      : `I'm ${bot?.name ?? 'Nova'}, your personal AI assistant. Ask me anything — from quick questions to big plans.`;
    el.innerHTML = `
      <div class="empty${groupChat ? ' group-empty' : ''}">
        <div class="hero-mascot" data-wake="hero">${hero}</div>
        <div class="empty-eyebrow"><span class="live"></span>${esc(eyebrow)}</div>
        <h2>${groupChat ? 'Ask the whole group.' : esc(greetingForNow())}</h2>
        <p>${esc(desc)}</p>
      </div>`;
    if (suggestHost) {
      suggestHost.innerHTML = suggestions
        .map(
          ([text, title], i) =>
            `<button type="button" class="suggest-chip" data-suggest="${esc(text)}">
              <span class="sug-ic" aria-hidden="true">${SUGGESTION_ICONS[i % SUGGESTION_ICONS.length]}</span>
              <span class="sug-text"><b>${esc(title)}</b><em>${esc(text)}</em></span>
            </button>`,
        )
        .join('');
      $$('[data-suggest]', suggestHost).forEach((card) =>
        card.addEventListener('click', () => {
          const input = $('#input');
          input.value = card.dataset.suggest;
          autosize();
          input.focus();
        }),
      );
    }
    syncStreamingUi();
    return;
  }

  container?.classList.remove('chat-empty');
  if (suggestHost) suggestHost.innerHTML = '';

  const parts = [];
  let lastDay = '';
  const showSender = !!session.groupId;
  // Messages the active stream is currently saving live on the server are
  // rendered from the stream's own view instead, so re-opening the chat shows
  // the running thinking bubble instead of duplicates or stale history.
  const savedLimit = activeStream
    ? Math.min(session.messages.length, activeStream.baseIndex)
    : session.messages.length;
  for (let index=0; index<savedLimit; index++) {
    const m = session.messages[index];
    if (m.role !== 'user' && m.role !== 'assistant' && m.role !== 'event') continue;
    const day = dateLabel(m.at);
    if (day !== lastDay && (m.role === 'user' || !lastDay)) {
      parts.push(`<div class="date-divider">${esc(day)}</div>`);
      lastDay = day;
    }
    parts.push(messageHtml(m, { group: showSender, index }));
  }
  // A client-side failure (no HTTP response / non-stream error) isn't stored
  // in session.messages, so keep it on screen here until the next send.
  const chatError = session ? S.chatErrors.get(session.id) : '';
  if (chatError) parts.push(`<div class="msg system error">${esc(chatError)}</div>`);

  el.innerHTML = `<div class="transcript-inner">${parts.join('')}</div>`;
  syncMessageFinder(session);
  const innerEl = $('.transcript-inner', el);
  if (activeStream?.view) innerEl?.appendChild(activeStream.view);
  // Live checklist / plan host for the active task in this chat.
  const planHostEl = document.createElement('div');
  planHostEl.className = 'chat-plan-host';
  planHostEl.id = 'chatPlanHost';
  innerEl?.appendChild(planHostEl);
  S.workUI?.setPlanHost?.(planHostEl);
  bindTools(el);
  bindUpgradeCards(el);
  syncStreamingUi();
  if (keepScroll) el.scrollTop = prevScroll;
  else el.scrollTop = el.scrollHeight;
}

function scrollToBottom() {
  const el = $('#transcript');
  const near = el.scrollHeight - el.scrollTop - el.clientHeight < 180;
  if (near) el.scrollTop = el.scrollHeight;
}

/** Auto-scroll only when this stream's view is actually on screen. */
function scrollStream(ctx) {
  if (ctx?.inner?.isConnected) scrollToBottom();
}

/* ------------------------------------------------------------------ */
/* send / stream                                                       */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* pictures in chat: attachments to send                               */
/* ------------------------------------------------------------------ */

const MAX_PENDING_IMAGES = 4;
const MAX_IMAGE_UPLOAD = 10 * 1024 * 1024;
let pendingAttachments = [];
let attachBusy = 0;

function renderPendingAttachments() {
  const host = $('#composerAttachments');
  if (!host) return;
  if (!featureOn('image_tools') || !pendingAttachments.length) {
    host.innerHTML = '';
    host.hidden = true;
    return;
  }
  host.hidden = false;
  host.innerHTML = pendingAttachments
    .map((a, i) => {
      const url = attachmentUrl(a);
      return `<div class="pending-att" data-att-index="${i}">
        <img src="${esc(url)}" alt="${esc(a.name || 'Picture')}">
        <button type="button" class="pending-att-remove" data-att-remove="${i}" title="Remove picture" aria-label="Remove picture">×</button>
      </div>`;
    })
    .join('');
  $$('[data-att-remove]', host).forEach((b) =>
    b.addEventListener('click', () => {
      pendingAttachments.splice(Number(b.dataset.attRemove), 1);
      renderPendingAttachments();
    }),
  );
}

function clearPendingAttachments() {
  pendingAttachments = [];
  renderPendingAttachments();
}

async function addAttachmentsFromFiles(files) {
  const list = Array.from(files || []).filter(Boolean);
  if (!list.length || !featureOn('image_tools')) return;
  for (const file of list) {
    if (pendingAttachments.length + attachBusy >= MAX_PENDING_IMAGES) {
      toast(`You can attach up to ${MAX_PENDING_IMAGES} pictures at a time.`, true);
      break;
    }
    if (file.type && !/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
      toast('Only PNG, JPEG, WebP or GIF pictures can be attached.', true);
      continue;
    }
    if (file.size > MAX_IMAGE_UPLOAD) {
      toast('That picture is too large (max 10 MB).', true);
      continue;
    }
    attachBusy++;
    try {
      const res = await fetch('/api/attachments', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(file.name || 'image.png'),
        },
        body: file,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `upload failed (${res.status})`);
      if (j.attachment) pendingAttachments.push(j.attachment);
    } catch (err) {
      toast(`Could not attach ${file.name || 'picture'}: ${err.message}`, true);
    } finally {
      attachBusy--;
    }
  }
  renderPendingAttachments();
}

function userBubbleHtml(text, attachments = []) {
  const pics = attachmentsHtml(attachments);
  const body = text ? `<div class="text">${esc(text)}</div>` : '';
  return `<div class="msg user${pics ? ' has-attachments' : ''}">${body}${pics}</div>`;
}

async function send() {
  const input = $('#input');
  const text = input.value.trim();
  const session = currentSession();
  const pending = pendingAttachments.slice();
  if ((!text && !pending.length) || !session) return;
  if (attachBusy > 0) {
    toast('Still attaching your picture — one moment…');
    return;
  }

  // Live steering: a reply is already streaming for this session. Keep the
  // composer available and send the message to the running agent so it is
  // classified, acknowledged and applied at the next safe checkpoint.
  if (hasActiveStream(session.id)) {
    return sendLive(session, text, pending);
  }

  S.chatErrors.delete(session.id);
  input.value = '';
  autosize();
  pendingAttachments = [];
  renderPendingAttachments();
  sfx('chat.send', { category: 'interface' });
  $('.main')?.classList.remove('chat-empty');
  const startSuggest = $('#startSuggest');
  if (startSuggest) startSuggest.innerHTML = '';

  let inner = $('.transcript-inner', $('#transcript'));
  if (!inner) {
    $('#transcript').innerHTML = '<div class="transcript-inner"></div>';
    inner = $('.transcript-inner', $('#transcript'));
  }

  // Keep this turn's live view in its own wrapper so switching to another
  // bot or chat never destroys it. renderTranscript() re-attaches the wrapper
  // when the user comes back while the reply is still streaming.
  const view = document.createElement('div');
  view.className = 'stream-turn';
  view.insertAdjacentHTML('beforeend', userBubbleHtml(text, pending));

  const groupChat = !!session.groupId;
  const liveBot = currentBot();
  const live = document.createElement('div');
  live.className = `msg assistant live${groupChat ? ' group-msg' : ''}`;
  live.innerHTML = liveTurnHtml(liveBot?.id, liveBot?.name, groupChat);
  view.appendChild(live);

  const pauseBtn = document.createElement('button');
  pauseBtn.className = 'pause-btn';
  pauseBtn.type = 'button';
  pauseBtn.textContent = 'Pause';
  view.appendChild(pauseBtn);

  const ctx = {
    inner: view,
    pauseBtn,
    groupChat,
    allTools: [],
    cur: {
      live,
      liveText: $('.text', live),
      tools: [],
      buffer: '',
      turnStarted: false,
      botId: null,
      botName: null,
    },
  };
  const controller = new AbortController();
  const stream = {
    sessionId: session.id,
    controller,
    view,
    ctx,
    baseIndex: (session.messages ?? []).length,
  };
  pauseBtn.addEventListener('click', () => abortStream(stream));
  S.streams.set(session.id, stream);
  inner.appendChild(view);
  popChatAvatar();
  syncStreamingUi();
  renderPane();
  scrollToBottom();

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.id,
        text,
        ...(pending.length ? { attachments: pending.map((a) => a.id) } : {}),
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error ?? `request failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const line = frame.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let ev;
        try {
          ev = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        handleEvent(ev, ctx);
      }
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      S.chatErrors.set(session.id, err.message);
      liveContent(ctx.cur.live).insertAdjacentHTML(
        'beforeend',
        `<div class="msg system error">${esc(err.message)}</div>`,
      );
      if (!view.isConnected) toast(`A reply failed: ${err.message}`, true);
    }
  } finally {
    pauseBtn.remove();
  }

  try {
    const scrollEl = $('#transcript');
    const atBottom = scrollEl
      ? scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight < 220
      : true;
    S.api = await api('/api/state');
    S.streams.delete(session.id);
    if (S.api.work) S.workUI?.setWork?.(S.api.work);
    renderPane();
    renderTopbar();
    renderTranscript({ keepScroll: true });
    if (atBottom && scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
  } catch {
    S.streams.delete(session.id);
    syncStreamingUi();
  }
}

function liveAckHtml(ev) {
  const kind = String(ev.kind || 'info').replace(/_/g, ' ');
  return `<div class="msg system live-ack kind-${esc(ev.kind || 'info')}" role="status"><span class="live-ack-tag">${esc(kind)}</span> ${esc(ev.ack || 'Received')}</div>`;
}

/** Send a message while the current session's reply is still streaming.
 *  The server classifies it and steers the running agent; this function shows
 *  the user bubble + acknowledgement in the active view and refreshes state. */
async function sendLive(session, text, pending) {
  const input = $('#input');
  input.value = '';
  autosize();
  pendingAttachments = [];
  renderPendingAttachments();
  sfx('chat.send', { category: 'interface' });
  const stream = S.streams.get(session.id);
  const insertIntoView = (html) => {
    if (!stream?.view) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    const el = wrap.firstElementChild;
    if (!el) return;
    stream.view.insertBefore(el, stream.pauseBtn || null);
    scrollStream(stream.ctx);
  };
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.id,
        text,
        ...(pending.length ? { attachments: pending.map((a) => a.id) } : {}),
      }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error ?? `request failed (${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const line = frame.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let ev;
        try {
          ev = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        if (ev.type === 'user' && ev.message) {
          insertIntoView(userBubbleHtml(ev.message.content || text, ev.message.attachments || []));
        } else if (ev.type === 'live_ack') {
          insertIntoView(liveAckHtml(ev));
          sfx('live.ack', { category: 'interface' });
          if (ev.kind === 'add' && ev.taskId) {
            // A separate assignment was queued — it will run after this task.
            toast(`Added to the queue: ${String(text).slice(0, 60)}`);
          }
        }
      }
    }
  } catch (err) {
    toast(`Couldn't deliver that message: ${err.message}`, true);
  }
  try {
    S.api = await api('/api/state');
    if (S.api.work) S.workUI?.setWork?.(S.api.work);
    renderPane();
    renderTranscript({ keepScroll: true });
  } catch {
    /* keep the current view */
  }
}

function senderAvatarHtml(botId) {
  const b = S.api.bots.find((x) => x.id === botId);
  return avatarSvg(botId || 'agent', 26, true, '', b?.appearance);
}

function typingDotsHtml() {
  return '<span class="typing" aria-label="thinking"><i></i><i></i><i></i></span>';
}

function liveTurnHtml(botId, botName, groupChat) {
  if (groupChat) {
    const label = botName
      ? `<div class="sender"><span class="sender-ava" data-wake="sender">${senderAvatarHtml(botId)}</span><span>${esc(botName)}</span></div>`
      : '';
    return `<div class="assistant-content">${label}<div class="text">${typingDotsHtml()}</div></div>`;
  }
  return `<div class="assistant-content"><div class="text">${typingDotsHtml()}</div></div>`;
}

function liveContent(live) {
  return live?.querySelector?.('.assistant-content') || live;
}

/** Only show streamed text in the live bubble when it is plainly a chat
 *  reply — never raw JSON, tool arguments or an unfinished code fence. */
function cleanStreamPreview(buf) {
  const raw = String(buf ?? '');
  if (!raw.trim()) return '';
  const noThink = stripThinkBlocks(raw);
  const t = noThink.trim();
  if (!t) return '';
  if (/^[\[{]/.test(t)) return '';
  if (/"(tool_calls|function_call|arguments|tool_call_id|parameters)"\s*:/.test(t)) return '';
  if ((t.match(/```/g) || []).length % 2 === 1) return '';
  return noThink;
}

function handleEvent(ev, ctx) {
  switch (ev.type) {
    case 'turn_start': {
      const c = ctx.cur;
      if (c.turnStarted) {
        const el = document.createElement('div');
        el.className = `msg assistant live${ctx.groupChat ? ' group-msg' : ''}`;
        el.innerHTML = liveTurnHtml(ev.botId, ev.botName, ctx.groupChat);
        ctx.inner.insertBefore(el, ctx.pauseBtn);
        ctx.cur = {
          live: el,
          liveText: $('.text', el),
          tools: [],
          buffer: '',
          turnStarted: true,
          botId: ev.botId,
          botName: ev.botName ?? null,
        };
      } else {
        c.turnStarted = true;
        c.botId = ev.botId;
        c.botName = ev.botName ?? null;
        c.live.innerHTML = liveTurnHtml(ev.botId, ev.botName, ctx.groupChat);
        c.liveText = $('.text', c.live);
      }
      scrollStream(ctx);
      break;
    }
    case 'model': {
      const label = ev.smart
        ? `smart → ${ev.provider}/${ev.model}`
        : `model ${ev.model}`;
      ctx.modelLabel = label;
      ctx.modelTitle = ev.smart ? ev.reason || 'Smart routing' : '';
      if (ctx.inner.isConnected) {
        const el = $('#statusModel');
        if (el) {
          el.textContent = label;
          el.title = ctx.modelTitle;
        }
      }
      break;
    }
    case 'text': {
      const c = ctx.cur;
      c.buffer += ev.delta;
      if (!c.liveText) c.liveText = $('.text', c.live);
      // Default: buffer the reply and render it finished on assistant_end so
      // raw markdown, code or partial JSON never flashes in the chat.
      // Optional clean streaming shows only plain, safe text.
      if (c.liveText && cleanStreamingOn()) {
        const preview = cleanStreamPreview(c.buffer);
        if (preview) {
          c.liveText.classList.add('streaming-text');
          c.liveText.innerHTML = `${md(preview)}<span class="stream-caret" aria-hidden="true"></span>`;
        }
      }
      scrollStream(ctx);
      break;
    }
    case 'text_reset': {
      // Server discarded provisional text (failed model attempt or a tool
      // step's preamble) — the live bubble should show nothing but dots again.
      const c = ctx.cur;
      c.buffer = '';
      if (!c.liveText) c.liveText = $('.text', c.live);
      if (c.liveText) {
        c.liveText.classList.remove('streaming-text');
        c.liveText.innerHTML = typingDotsHtml();
      }
      break;
    }
    case 'assistant_end': {
      const msg = ev.message || {};
      if ((msg.toolCalls ?? []).length) {
        // A tool-call step is intermediate work: finish this bubble (it keeps
        // only the tool cards) and open a fresh live bubble below it for the
        // bot's real reply, so narration before a tool never looks like the
        // final answer.
        const c = ctx.cur;
        c.buffer = '';
        if (c.liveText) {
          c.liveText.classList.remove('streaming-text');
          c.liveText.innerHTML = '';
        }
        c.live.classList.remove('live');
        const el = document.createElement('div');
        el.className = `msg assistant live${ctx.groupChat ? ' group-msg' : ''}`;
        el.innerHTML = liveTurnHtml(c.botId, c.botName, ctx.groupChat);
        ctx.inner.insertBefore(el, ctx.pauseBtn);
        ctx.cur = {
          live: el,
          liveText: $('.text', el),
          tools: [],
          buffer: '',
          turnStarted: true,
          botId: c.botId,
          botName: c.botName,
        };
        scrollStream(ctx);
        break;
      }
      const c = ctx.cur;
      const full = c.buffer || msg.content || '';
      if (!c.liveText) c.liveText = $('.text', c.live);
      // The turn is finished: drop the `live` marker in the same frame as the
      // final markdown render so a half-styled/live bubble never flashes.
      c.live?.classList.remove('live');
      if (full && c.liveText) {
        c.liveText.classList.remove('streaming-text');
        c.liveText.innerHTML = md(stripThinkBlocks(full));
        sfx('chat.receive', { category: 'interface' });
      }
      scrollStream(ctx);
      break;
    }
    case 'live_reply': {
      // The agent answered a live question mid-task: show the answer without
      // ending the assignment, then reset the working bubble.
      const msg = ev.message || {};
      const c = ctx.cur;
      const el = document.createElement('div');
      el.className = `msg assistant live-reply${ctx.groupChat ? ' group-msg' : ''}`;
      el.innerHTML = `<div class="assistant-content"><div class="live-reply-tag">Live answer</div><div class="text">${md(stripThinkBlocks(msg.content || c.buffer || ''))}</div></div>`;
      ctx.inner.insertBefore(el, ctx.pauseBtn);
      c.buffer = '';
      if (!c.liveText) c.liveText = $('.text', c.live);
      if (c.liveText) {
        c.liveText.classList.remove('streaming-text');
        c.liveText.innerHTML = typingDotsHtml();
      }
      sfx('chat.receive', { category: 'interface' });
      scrollStream(ctx);
      break;
    }
    case 'question': {
      const q = ev.question;
      if (!q) break;
      const wrap = document.createElement('div');
      wrap.innerHTML = questionCardHtml(q);
      const el = wrap.firstElementChild;
      if (el) {
        ctx.inner.insertBefore(el, ctx.pauseBtn);
        attachQuestionArea(el.parentElement || ctx.inner);
      }
      if (!ctx.inner.isConnected) toast(`${q.title || 'A question'} needs your answer`, true);
      sfx('question.ask', { category: 'notification' });
      scrollStream(ctx);
      break;
    }
    case 'report': {
      const r = ev.report || {};
      const el = document.createElement('div');
      el.className = 'msg system live-report';
      el.innerHTML = `<b>${esc(r.title || 'Task report')}</b>${r.summary ? `<div class="lr-summary">${esc(String(r.summary).slice(0, 400))}</div>` : ''}`;
      ctx.inner.insertBefore(el, ctx.pauseBtn);
      scrollStream(ctx);
      break;
    }
    case 'loop_review': {
      const el = document.createElement('div');
      const status = ev.status || 'reviewing';
      el.className = `msg system loop-note ${status === 'blocked' ? 'warn' : status === 'recovered' ? 'ok' : ''}`;
      const tool = ev.tool || 'action';
      el.textContent =
        status === 'blocked'
          ? `Loop check stopped a repeated ${tool} call: ${ev.reason || 'no progress after retries'}. Completed work was kept.`
          : status === 'recovered'
            ? `Recovered from a repeated ${tool} call — continuing with a new approach.`
            : `Reviewing a repeated ${tool} call before continuing…`;
      liveContent(ctx.cur.live).appendChild(el);
      if (status !== 'recovered') sfx('notify.warn', { category: 'notification' });
      scrollStream(ctx);
      break;
    }
    case 'done': {
      const c = ctx.cur;
      if (c?.buffer && c.liveText && c.liveText.querySelector('.typing')) {
        c.liveText.classList.remove('streaming-text');
        c.liveText.innerHTML = md(stripThinkBlocks(c.buffer));
      }
      break;
    }
    case 'notice': {
      const el = document.createElement('div');
      el.className = `msg system ${ev.level === 'warn' ? 'warn' : ''}`;
      el.textContent = ev.text;
      liveContent(ctx.cur.live).appendChild(el);
      scrollStream(ctx);
      break;
    }
    case 'upgrade_required': {
      const card = document.createElement('div');
      card.innerHTML = upgradeCardHtml(ev);
      const el = card.firstElementChild;
      bindUpgradeCards(card);
      liveContent(ctx.cur.live).appendChild(el);
      scrollStream(ctx);
      break;
    }
    case 'error': {
      const el = document.createElement('div');
      el.className = 'msg system error';
      el.textContent = ev.message;
      liveContent(ctx.cur.live).appendChild(el);
      sfx('notify.error', { category: 'notification' });
      scrollStream(ctx);
      break;
    }
    case 'tool_start': {
      const call = { id: ev.id, name: ev.name, args: ev.args, running: true };
      ctx.cur.tools.push(call);
      ctx.allTools.push(call);
      const host = liveContent(ctx.cur.live);
      if (!host) break;
      const tmp = document.createElement('div');
      tmp.innerHTML = toolHtml(call, 'running');
      const el = tmp.firstElementChild;
      let group = host.querySelector('.tool-group[data-tool-group="live"]');
      if (!group) {
        // The first tool renders as a plain row; once a second step starts the
        // steps collapse into one live group so long tool runs stay tidy.
        const singles = [...host.querySelectorAll(':scope > .tool')];
        if (singles.length) {
          const wrap = document.createElement('div');
          wrap.innerHTML = toolGroupHtml(singles.map((s) => ({ id: s.dataset.tool, name: s.dataset.toolName || '', args: '{}', result: '' })), { live: true });
          group = wrap.firstElementChild;
          // Move the real existing tool rows into the group so listeners and state stay intact.
          const body = $('.tool-group-body', group);
          body.innerHTML = '';
          for (const s of singles) body.appendChild(s);
          host.insertBefore(group, host.querySelector('.pause-btn, .live-pause') || null);
          group = host.querySelector('.tool-group[data-tool-group="live"]');
          $('.tool-group-body', group).appendChild(el);
        } else {
          host.appendChild(el);
        }
      } else {
        $('.tool-group-body', group).appendChild(el);
      }
      if (group) {
        updateToolGroup(group);
        // The live group is always open while work is happening.
        group.classList.add('open');
      }
      bindTools(ctx.cur.live);
      scrollStream(ctx);
      break;
    }
    case 'tool_end': {
      const call = ctx.allTools.find((c) => c.id === ev.id);
      if (call) {
        call.result = ev.result;
        call.running = false;
      }
      const el = ctx.inner.querySelector(`.tool[data-tool="${CSS.escape(ev.id)}"]`);
      if (el) {
        el.classList.remove('running');
        el.classList.add(ev.ok ? 'ok' : 'bad');
        $('.tool-body', el).textContent = ev.result;
        const group = el.closest('.tool-group');
        if (group) updateToolGroup(group);
      }
      scrollStream(ctx);
      break;
    }
    case 'image': {
      // A bot generated a picture: show it right away in this turn's bubble.
      if (!ev.image) break;
      const host = liveContent(ctx.cur.live);
      if (host) {
        const wrap = document.createElement('div');
        wrap.innerHTML = imagesHtml([ev.image]);
        const el = wrap.firstElementChild;
        if (el) host.appendChild(el);
      }
      scrollStream(ctx);
      break;
    }
    case 'approval_request': {
      const card = document.createElement('div');
      card.className = 'approval';
      card.dataset.id = ev.id;
      card.innerHTML = `
        <div class="head">approval needed — ${esc(ev.name)}</div>
        <div class="cmd">${esc(ev.args)}</div>
        <div class="actions">
          <button class="allow">allow</button>
          <button class="deny">deny</button>
        </div>`;
      const decide = async (allow) => {
        $$('button', card).forEach((b) => (b.disabled = true));
        $('.head', card).textContent = allow ? `allowed ${ev.name}` : `denied ${ev.name}`;
        await api('/api/approve', { method: 'POST', body: { id: ev.id, allow } });
      };
      $('.allow', card).addEventListener('click', () => decide(true));
      $('.deny', card).addEventListener('click', () => decide(false));
      liveContent(ctx.cur.live).appendChild(card);
      if (!ctx.inner.isConnected) toast(`Approval needed: ${ev.name}`, true);
      scrollStream(ctx);
      break;
    }
    default:
      break;
  }
}

function popChatAvatar() {
  const av = $('#chatAvatar');
  if (!av) return;
  av.classList.remove('pop');
  void av.offsetWidth;
  av.classList.add('pop');
  setTimeout(() => av.classList.remove('pop'), 700);
}

/** Reflect whether the chat currently on screen has an active reply. Other
 *  chats can keep thinking in the background (and new chats can be started). */
function syncStreamingUi() {
  const on = hasActiveStream();
  S.streaming = on;
  document.body.classList.toggle('is-streaming', on);
  const av = $('#chatAvatar');
  if (av) av.classList.toggle('talking', on);
  const sendBtn = $('#send');
  if (sendBtn) {
    // The composer stays available while an agent works: sending then steers
    // the running turn instead of starting a second conflicting one.
    sendBtn.style.display = '';
    sendBtn.title = on ? 'Send (steers the running agent)' : 'Send (enter)';
    sendBtn.classList.toggle('steer', on);
  }
  const streamState = $('#streamState');
  if (streamState) {
    streamState.innerHTML = on
      ? '<span class="working"><span class="spinner"></span> thinking · you can still send a correction</span>'
      : '';
  }
}

async function abortStream(stream) {
  if (!stream) return;
  try {
    await api('/api/abort', { method: 'POST', body: { sessionId: stream.sessionId } });
  } catch {
    /* ignore */
  }
  try {
    stream.controller.abort();
  } catch {
    /* ignore */
  }
}

async function abort() {
  await abortStream(hasActiveStream() ? S.streams.get(S.sessionId) : null);
}

/* ------------------------------------------------------------------ */
/* switching                                                           */
/* ------------------------------------------------------------------ */

async function switchBot(id) {
  S.botId = id;
  S.groupId = null;
  S.sessionId = null;
  await refresh();
}

async function switchGroup(id) {
  S.groupId = id;
  S.botId = null;
  S.sessionId = null;
  S.pane = 'groups';
  await refresh();
}

async function switchSession(id) {
  const s = S.api.sessions.find((x) => x.id === id);
  if (s) {
    S.sessionId = id;
    if (s.groupId) {
      S.groupId = s.groupId;
      S.botId = null;
    } else {
      S.botId = s.botId;
      S.groupId = null;
    }
    localStorage.setItem('noru.bot', S.botId ?? '');
    localStorage.setItem('noru.group', S.groupId ?? '');
    localStorage.setItem('noru.session', id);
  }
  renderPane();
  renderTopbar();
  renderTranscript();
}

async function deleteSession(id) {
  const session = S.api.sessions.find((x) => x.id === id);
  if (!session) return;
  if (!confirm(`Delete “${session.title || 'New chat'}”? This cannot be undone.`)) return;
  try {
    const stream = S.streams.get(id);
    if (stream) {
      await abortStream(stream);
      S.streams.delete(id);
    }
    await api(`/api/sessions/${id}`, { method: 'DELETE' });
    S.chatErrors.delete(id);
    if (S.sessionId === id) S.sessionId = null;
    await refresh();
    toast('chat deleted');
  } catch (err) {
    toast(err.message, true);
  }
}

async function newChat() {
  const body = S.groupId ? { groupId: S.groupId } : { botId: S.botId };
  const { session } = await api('/api/sessions', { method: 'POST', body });
  S.api.sessions.push(session);
  S.sessionId = session.id;
  S.pane = 'sessions';
  localStorage.setItem('noru.session', session.id);
  renderPane();
  renderTopbar();
  renderTranscript();
  $('#input').focus();
}

/* ------------------------------------------------------------------ */
/* overlays                                                            */
/* ------------------------------------------------------------------ */

function openOverlay(html, extraClass = '') {
  $('#panel').className = `panel ${extraClass}`.trim();
  $('#panel').innerHTML = html;
  $('#overlay').classList.remove('hidden');
  bindOverlay();
}

/** Open a named overlay panel (used by the Work Center and notifications). */
function openPanel(html, extraClass = '', overlayName = 'panel') {
  if (overlayName !== 'town') S.town2UI?.closeTown?.();
  S.overlay = overlayName;
  openOverlay(html, extraClass);
  sfx('ui.open', { category: 'interface' });
}

function closePanel() {
  requestCloseOverlay();
}

/** Drop any unsaved live appearance preview when leaving Settings. */
function revertSettingsPreview() {
  if (!S.settingsPreview) return;
  S.settingsPreview = null;
  applyAppearance(S.api?.settings);
}

function closeOverlay() {
  document.querySelectorAll('body > #mcpDialogHost').forEach((n) => n.remove());
  revertSettingsPreview();
  S.settingsDraft = null;
  S.settingsSaved = null;
  S.settingsModelData = null;
  S.settingsSaving = false;
  S.settingsDevices = null;
  S.settingsDevicesLoading = false;
  S.settingsDevicesError = '';
  S.settingsInstallingMaestro = false;
  S.settingsSites = null;
  S.settingsSitesLoading = false;
  S.settingsSitesError = '';
  S.settingsSiteBusy = false;
  S.settingsClearingBrowser = false;
  S.settingsUsage = null;
  S.settingsUsageLoading = false;
  S.settingsUsageError = '';
  S.settingsUsageRefreshing = false;
  S.settingsPhone = null;
  S.settingsPhoneLoading = false;
  S.settingsPhoneError = '';
  S.settingsPhoneBusy = '';
  S.settingsPhoneDesktopOnly = false;
  if (S.botEditorES) {
    try {
      S.botEditorES.close();
    } catch {
      /* ignore */
    }
    S.botEditorES = null;
  }
  S.botEditor = null;
  closeVoicePicker();
  $('#overlay').classList.add('hidden');
  $('#panel').innerHTML = '';
  $('#panel').className = 'panel';
  stopPlanPolling();
  stopOwnerPolling();
  S.town2UI?.closeTown?.();
  S.overlay = null;
  S.palette = null;
  S.planLink = null;
  S.planLinkError = null;
  S.planSig = null;
  S.planPrev = null;
  S.overlayReturn = null;
  S.connectApps = null;
  S.market = null;
  S.ownerData = null;
  S.settingsKeys = null;
  S.settingsPlan = null;
  S.settingsPlanError = '';
  S.settingsPlanLoading = false;
  $('#input')?.focus();
}

/** Closing Settings with unsaved edits saves them first, so nudging a slider
 *  and pressing Esc never loses your look. */
async function requestCloseOverlay() {
  if (S.overlay === 'settings') {
    // A save may still be in flight (button shows "Saving…"); wait for it so
    // closing never drops the click or loses edits.
    for (let i = 0; i < 80 && S.settingsSaving; i++) await new Promise((r) => setTimeout(r, 50));
    if (S.overlay !== 'settings') return;
    if (S.settingsDraft && isSettingsDirty()) {
      const saved = await saveSettings({ close: true });
      if (!saved) return;
      return;
    }
  }
  const ret = S.overlayReturn;
  S.overlayReturn = null;
  closeOverlay();
  if (typeof ret === 'function') ret();
}

function bindOverlay() {
  $$('#panel .close').forEach((b) => b.addEventListener('click', () => requestCloseOverlay()));
}

$('#overlay').addEventListener('click', (e) => {
  if (e.target.id === 'overlay') requestCloseOverlay();
});

/* ---------------- models panel ---------------- */

function providerStatusText(p) {
  if (p.keyFromEnv) return 'from env';
  if (p.hosted) return 'built-in';
  if (p.local) return 'local';
  return p.connected ? 'connected' : 'not connected';
}

/* ---------------- API keys & connections (Settings -> API keys) ---------------- */

async function loadSettingsKeys() {
  S.settingsKeys = null;
  renderSettingsKeys();
  let pool = [];
  try {
    const r = await api('/api/models');
    pool = Array.isArray(r?.pool) ? r.pool : [];
  } catch {
    pool = [];
  }
  if (!keysVisible()) return;
  S.settingsKeys = { providers: [...(S.api?.providers || [])], pool };
  renderSettingsKeys();
}

function renderSettingsKeys() {
  const host = $('#settingsKeysBody');
  if (!host || !keysVisible()) return;
  const data = S.settingsKeys;
  if (!data) {
    host.innerHTML = '<div class="pane-empty">Loading providers.</div>';
    return;
  }
  // Hosted Nova Cloud and Claude first, then anything already connected.
  const rank = (p) => (p.hosted ? 0 : p.id === 'anthropic' ? 1 : p.connected ? 2 : 3);
  const providers = [...data.providers].sort((a, b) => rank(a) - rank(b));
  const pool = data.pool;
  host.innerHTML = `
    <div class="keys-meta">
      <span class="keys-meta-pill">${pool.length} in the auto pool</span>
      <span class="keys-meta-hint">Keys stay on this computer and are only sent to the provider you connect.</span>
    </div>
    <div class="field">
      <label>auto pool (smart fallback order)</label>
      <div class="provider">
        <div class="models" style="margin:0">
          ${
            pool.length
              ? pool.map((p) => `<span>${esc(p.providerId)}/${esc(p.model)}</span>`).join('')
              : '<span style="border:none;padding:0">nothing connected yet - add a key below, or use local Ollama</span>'
          }
        </div>
      </div>
      <div class="sub">Order: your own API keys ? hosted Nova Cloud ? local Ollama. Auto tries them in order and moves to the next one when a model is rate-limited or fails. <b>Smart</b> (Nova Plus Pro &amp; Business) instead inspects each task, ranks the pool by strengths and speed, and switches models mid-task - pick Auto or Smart in <button type="button" class="link-btn" id="modelsOpenModelSettingsInline">Model</button>.</div>
    </div>
    <div class="provider free-note">
      <div class="free-note-main"><b>Free &amp; unlimited with your own key.</b> Claude, OpenAI, Gemini, OpenRouter and more talk straight to the provider - Nova never meters them. No key? The free plan includes a daily hosted Nova Cloud token allowance, Nova Plus Pro ($5/month) adds 500K tokens a day, and Nova Business ($10/month) adds 1M tokens a day. <button type="button" class="link-btn" id="modelsOpenPlan">Plan &amp; access</button> shows your limit and options.</div>
    </div>
    <div id="providerList">
      ${providers
        .map(
          (p) => `
        <div class="provider" data-provider="${esc(p.id)}">
          <div class="provider-head">
            <span class="dot ${p.connected ? 'on' : ''}"></span>
            <span class="label">${esc(p.label)}</span>
            <span class="status ${p.connected ? 'on' : ''}">${providerStatusText(p)}</span>
          </div>
          ${
            p.hosted
              ? `<div class="keyrow">
                  <span class="hosted-badge">built-in ? no API key needed</span>
                  <button class="btn sm" data-save="${esc(p.id)}">save url</button>
                  <button class="btn sm" data-test="${esc(p.id)}">test</button>
                </div>`
              : `<div class="keyrow">
                  <input type="password" placeholder="${p.local ? 'no key needed' : p.id === 'anthropic' ? 'paste Claude API key (sk-ant-?)' : 'paste API key'}" value="" data-key="${esc(p.id)}" autocomplete="off" />
                  <button class="btn sm" data-save="${esc(p.id)}">save</button>
                  <button class="btn sm" data-test="${esc(p.id)}">test</button>
                  ${p.keyUrl ? `<a class="btn sm" href="${esc(p.keyUrl)}" target="_blank" rel="noreferrer">keys ?</a>` : ''}
                </div>`
          }
          <div class="keyrow" style="margin-top:6px">
            <input type="text" value="${esc(p.baseUrl)}" data-base="${esc(p.id)}" placeholder="base url" />
          </div>
          ${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}
          <div class="models" data-models="${esc(p.id)}"></div>
        </div>`,
        )
        .join('')}
    </div>
  `;
}

function bindSettingsKeysShell() {
  const host = $('#settingsKeysBody');
  if (!host) return;
  host.addEventListener('click', async (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (t.closest('#modelsOpenPlan')) return switchSettingsTab('plan');
    if (t.closest('#modelsOpenModelSettings, #modelsOpenModelSettingsInline')) return switchSettingsTab('model');
    const save = t.closest('[data-save]');
    if (save) {
      const id = save.dataset.save;
      const keyEl = host.querySelector(`[data-key="${CSS.escape(id)}"]`);
      const key = keyEl ? keyEl.value.trim() : '';
      const baseEl = host.querySelector(`[data-base="${CSS.escape(id)}"]`);
      const base = baseEl ? baseEl.value.trim() : '';
      const body = { baseUrl: base };
      if (key) body.apiKey = key;
      save.disabled = true;
      try {
        await api(`/api/providers/${id}`, { method: 'POST', body });
        toast(`saved ${id}`);
        S.api = await api('/api/state');
        S.settingsModelData = null;
        await loadSettingsKeys();
      } catch (err) {
        save.disabled = false;
        toast(err.message || `Could not save ${id}`, true);
      }
      return;
    }
    const test = t.closest('[data-test]');
    if (test) {
      const id = test.dataset.test;
      test.textContent = '?';
      try {
        const res = await api(`/api/providers/${id}/test`, { method: 'POST' });
        test.textContent = 'test';
        if (res.ok) {
          toast(`${id}: ${res.count} models`);
          const el = host.querySelector(`[data-models="${CSS.escape(id)}"]`);
          if (el) {
            el.innerHTML =
              res.sample.map((m) => `<span>${esc(m)}</span>`).join('') +
              (res.count > res.sample.length ? `<span>+${res.count - res.sample.length}</span>` : '');
          }
        } else {
          toast(`${id}: ${res.error}`, true);
        }
      } catch (err) {
        test.textContent = 'test';
        toast(`${id}: ${err.message || 'test failed'}`, true);
      }
    }
  });
}

function openModels() {
  if (S.overlay === 'settings') return switchSettingsTab('keys');
  return openSettings('keys');
}

/* ---------------- plan & usage panel ---------------- */

function planResetLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Compact token budget label: 50,000 -> 50K, 500,000 -> 500K, 1,000,000 -> 1M. */
function formatTokens(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return `${Number.isInteger(m) ? m : m.toFixed(m >= 10 ? 0 : 1)}M`;
  }
  if (v >= 10_000) return `${Math.round(v / 1000)}K`;
  if (v >= 1_000) {
    const k = v / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1)}K`;
  }
  return v.toLocaleString();
}

function planUsageHtml(b) {
  if (!b.online) {
    return `<div class="plan-note warn">
      <b>Cloud service offline.</b> The hosted Nova Cloud gateway isn't reachable right now (${esc(b.gateway)}). You can still chat with your own API key or a local Ollama model.
    </div>`;
  }
  if (!b.licenseValid) {
    return `<div class="plan-note bad"><b>License issue:</b> ${esc(b.error || 'the gateway rejected the saved license key')}</div>`;
  }
  const u = b.usage;
  if (!u) return '';
  const used = Math.max(0, Number(u.used) || 0);
  const unit = u.unit === 'messages' ? 'messages' : 'tokens';
  if (u.unlimited === true || b.unlimited === true) {
    return `<div class="usage unlimited">
      <div class="usage-top">
        <span><b>∞ Unlimited</b> hosted ${unit} <span class="usage-owner-tag">Owner account</span></span>
        <span class="usage-left">no daily cap · no reset needed</span>
      </div>
      <div class="usage-bar unlimited"><i style="width:100%"></i></div>
      <div class="usage-note">You're the Nova owner, so hosted models never run out — no daily limit, no quota error and no waiting for midnight UTC. Usage is still tracked for your stats: ${used.toLocaleString()} ${unit} used today.</div>
    </div>`;
  }
  const limit = Math.max(0, Number(u.limit) || 0);
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const cls = pct >= 100 ? 'full' : pct >= 80 ? 'high' : '';
  const planLeft = Math.max(0, Number(u.planRemaining ?? Math.max(0, limit - used)));
  const left = Math.max(0, Number(u.remaining ?? planLeft));
  return `<div class="usage">
    <div class="usage-top">
      <span><b>${used.toLocaleString()}</b> of <b>${limit.toLocaleString()}</b> hosted ${unit} used today</span>
      <span class="usage-left">${left.toLocaleString()} ${unit} remaining${u.resetsAt ? ` · resets ${esc(planResetLabel(u.resetsAt))}` : ''}</span>
    </div>
    <div class="usage-bar ${cls}"><i style="width:${pct}%"></i></div>
    <div class="usage-note">Bigger tasks, longer chats and longer answers use more tokens. Your daily budget resets every day at midnight UTC.</div>
  </div>`;
}

function planFeature(html) {
  return `<li><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${html}</span></li>`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function stopPlanPolling() {
  if (S.planPoll) {
    clearInterval(S.planPoll);
    S.planPoll = null;
  }
}

function planSignature(b) {
  const d = b?.discord || {};
  const bot = b?.bot || {};
  return JSON.stringify({
    online: !!b?.online,
    plan: b?.plan,
    valid: b?.licenseValid,
    hasLicense: !!b?.hasLicense,
    linked: !!d.linked,
    whitelisted: !!d.whitelisted,
    id: d.id || null,
    username: d.username || null,
    used: b?.usage?.used ?? null,
    limit: b?.usage?.limit ?? null,
    unlimited: !!(b?.unlimited || b?.usage?.unlimited),
    owner: !!b?.owner,
    features: Array.isArray(b?.features) ? b.features.join(',') : null,
    featureLog: Array.isArray(b?.featureLog)
      ? b.featureLog.map((f) => `${f.id}:${f.visibility || ''}:${f.updatedAt || ''}`).join(',')
      : null,
    botConfigured: !!bot.configured,
    botOnline: !!bot.online,
  });
}

/** "What's new" update log shown in Plan & access (visible features only). */
function planUpdatesHtml(b) {
  const log = Array.isArray(b?.featureLog) ? b.featureLog : [];
  if (!log.length) return '';
  const items = log
    .slice()
    .sort((a, c) => String(c.releasedAt || '').localeCompare(String(a.releasedAt || '')))
    .slice(0, 12)
    .map((f) => {
      const ownerOnly = f.locked || f.visibility === 'owner';
      return `<li class="plan-update ${ownerOnly ? 'owner-only' : ''}">
        <div class="plan-update-head">
          <b>${esc(f.title || f.id)}</b>
          <span class="plan-update-tags">
            <span class="pu-tag">v${esc(f.version || '1.0')}</span>
            ${f.area ? `<span class="pu-tag">${esc(f.area)}</span>` : ''}
            ${ownerOnly ? '<span class="pu-tag owner">Owner only</span>' : ''}
          </span>
        </div>
        ${f.description ? `<div class="plan-update-desc">${esc(f.description)}</div>` : ''}
      </li>`;
    })
    .join('');
  return `<section class="license-box plan-updates" id="planUpdates">
    <div class="license-head">
      <div>
        <div class="license-title">What's new</div>
        <div class="license-sub">Latest Nova updates enabled for this account. New features can be released to the owner first, then opened to every download.</div>
      </div>
      <span class="license-status">${log.length} update${log.length === 1 ? '' : 's'}</span>
    </div>
    <ul class="plan-update-list">${items}</ul>
  </section>`;
}

function discordAccessHtml(b) {
  const d = b.discord || {};
  const bot = b.bot || d.bot || null;
  const linked = !!d.linked;
  const whitelisted = linked && !!d.whitelisted;
  const handle = linked ? `@${d.username || d.displayName || d.id}` : '';
  const link =
    S.planLink && S.planLink.expiresAt && Date.parse(S.planLink.expiresAt) > Date.now() ? S.planLink : null;
  if (!link) S.planLink = null;

  const botName = bot?.name || 'Nova';
  const inviteUrl = bot?.inviteUrl || '';
  const serverUrl = bot?.serverInviteUrl || '';
  const proPrice = esc(String(b.plusPrice || '$5 / month').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim());
  const bizPrice = esc(String(b.businessPrice || '$10 / month').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim());
  const plusDailyLabel = formatTokens(Number(b.plusTokens ?? b.plusDaily) || 500_000);
  const businessDailyLabel = formatTokens(Number(b.businessTokens) || 1_000_000);

  let botState = '';
  if (b.online) {
    if (bot?.configured && bot?.online) {
      botState = `<div class="discord-bot-state on"><span class="dot"></span><span>${esc(botName)} bot online${bot.username ? ` as @${esc(bot.username)}` : ''}</span></div>`;
    } else if (bot?.configured) {
      botState = `<div class="discord-bot-state warn"><span class="dot"></span><span>The ${esc(botName)} bot is configured but offline right now — commands may not respond until it reconnects.</span></div>`;
    } else {
      botState = `<div class="discord-bot-state warn"><span class="dot"></span><span>Discord linking isn't configured on this Nova Cloud gateway yet. The gateway owner needs to set DISCORD_BOT_TOKEN and DISCORD_CLIENT_ID.</span></div>`;
    }
  }

  const errorHtml = S.planLinkError
    ? `<div class="plan-note bad"><b>Could not start linking:</b> ${esc(S.planLinkError)}</div>`
    : '';

  if (linked) {
    const isBiz = b.plan === 'business';
    const statusLabel = whitelisted ? 'Whitelisted' : 'Linked · pending whitelist';
    const sub = whitelisted
      ? isBiz
        ? `Nova Business is active on this device through your linked Discord account${d.whitelistedBy ? ` (approved by ${esc(d.whitelistedBy)})` : ''}.`
        : `Nova Plus Pro is active on this device through your linked Discord account${d.whitelistedBy ? ` (approved by ${esc(d.whitelistedBy)})` : ''}.`
      : `Your Discord account is linked. A paid plan (Nova Plus Pro ${proPrice}, or Nova Business ${bizPrice}) activates on this device once you're whitelisted — your free plan keeps working in the meantime.`;
    const pendingNote = whitelisted
      ? ''
      : `<div class="plan-note warn"><b>One step left.</b> Ask the Discord server owner to run <code>/whitelist ${esc(handle)}</code> in the server to activate Nova Plus Pro on this device (add <code>plan:business</code> for Nova Business). This panel checks automatically.</div>`;
    const when = whitelisted && d.whitelistedAt
      ? ` · whitelisted ${esc(new Date(d.whitelistedAt).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }))}`
      : '';
    return `<section class="license-box discord-box ${whitelisted ? 'whitelisted' : 'pending'}" id="planDiscordBox">
      <div class="license-head">
        <div>
          <div class="license-title">Discord access</div>
          <div class="license-sub">${sub}</div>
        </div>
        <span class="license-status ${whitelisted ? 'on' : ''}">${statusLabel}</span>
      </div>
      <div class="discord-account">
        <span class="discord-avatar" aria-hidden="true">${esc((d.username || d.displayName || '?').slice(0, 1).toUpperCase())}</span>
        <div>
          <div class="discord-name">${esc(handle)}</div>
          <div class="discord-meta">Discord ID ${esc(d.id)}${when}</div>
        </div>
      </div>
      ${pendingNote}
      ${botState}
      <div class="discord-meta">Server perks: chat to earn XP with <code>/rank</code>, <code>/leaderboard</code> and <code>/levels</code> — new members are greeted in the welcome channel.</div>
      <div class="discord-actions">
        <button type="button" class="btn sm" id="planRefresh">Refresh status</button>
        <button type="button" class="btn sm danger" id="planUnlinkDiscord">Unlink Discord</button>
      </div>
    </section>`;
  }

  const inviteBtns = `
    ${inviteUrl ? `<a class="btn sm" href="${esc(inviteUrl)}" target="_blank" rel="noreferrer">Invite ${esc(botName)} bot ↗</a>` : ''}
    ${serverUrl ? `<a class="btn sm" href="${esc(serverUrl)}" target="_blank" rel="noreferrer">Open Discord server ↗</a>` : ''}
  `;

  if (link) {
    const code = link.code;
    const secs = Math.max(0, Math.round((Date.parse(link.expiresAt) - Date.now()) / 1000));
    const mins = Math.floor(secs / 60);
    const rem = String(secs % 60).padStart(2, '0');
    return `<section class="license-box discord-box" id="planDiscordBox">
      <div class="license-head">
        <div>
          <div class="license-title">Activate Nova Plus Pro or Business with Discord</div>
          <div class="license-sub">Enter this one-time code in Discord with the <code>/connect</code> command, then ask the server owner to whitelist you. This activates your Nova Plus Pro (${proPrice}) or Nova Business (${bizPrice}) plan on this device.</div>
        </div>
        <span class="license-status">Not linked</span>
      </div>
      <div class="discord-code-wrap">
        <div class="discord-code-label">Your one-time link code</div>
        <div class="discord-code" id="planCodeText">${esc(code)}</div>
        <div class="discord-code-exp"><span id="planCodeCountdown">expires in ${mins}:${rem}</span> · single use</div>
      </div>
      <ol class="discord-steps">
        <li>Open Discord and make sure you're in the server with the <b>${esc(botName)}</b> bot. ${inviteBtns}</li>
        <li>Run <code>/connect code:${esc(code)}</code> <button type="button" class="link-btn" id="planCopyCommand">copy command</button></li>
        <li>Ask the Discord server owner to run <code>/whitelist @you</code> in the server (add <code>plan:business</code> for Nova Business).</li>
        <li>This panel refreshes automatically once your account is linked and whitelisted.</li>
      </ol>
      ${botState}
      ${errorHtml}
      <div class="discord-actions">
        <button type="button" class="btn sm primary" id="planRefresh">I've connected — refresh</button>
        <button type="button" class="btn sm" id="planCopyCode">Copy code</button>
        <button type="button" class="btn sm" id="planNewCode">New code</button>
      </div>
    </section>`;
  }

  return `<section class="license-box discord-box" id="planDiscordBox">
    <div class="license-head">
      <div>
        <div class="license-title">Nova Plus Pro &amp; Business activation</div>
        <div class="license-sub">Nova is free to use — no Discord needed. <b>Nova Plus Pro</b> (${proPrice}) gives you ${plusDailyLabel} hosted Nova tokens a day, and <b>Nova Business</b> (${bizPrice}) gives you ${businessDailyLabel} hosted Nova tokens a day — both with the hosted Nova Cloud models across every chat, group and routine, and more headroom for big tasks. To activate a plan on this device, link your Discord account through the <b>${esc(botName)}</b> bot, then have the server owner whitelist you.</div>
      </div>
      <span class="license-status">Not linked</span>
    </div>
    ${botState}
    ${errorHtml}
    <div class="discord-actions">
      <button type="button" class="btn sm primary" id="planConnectDiscord" ${b.online && bot?.configured ? '' : 'disabled'}>Activate with Discord</button>
      ${inviteUrl ? `<a class="btn sm" href="${esc(inviteUrl)}" target="_blank" rel="noreferrer">Invite ${esc(botName)} bot ↗</a>` : ''}
      ${serverUrl ? `<a class="btn sm" href="${esc(serverUrl)}" target="_blank" rel="noreferrer">Open Discord server ↗</a>` : ''}
    </div>
  </section>`;
}

function startPlanPolling() {
  stopPlanPolling();
  S.planPoll = setInterval(async () => {
    if (!planVisible()) {
      stopPlanPolling();
      return;
    }
    if (S.planLink?.expiresAt) {
      const ms = Date.parse(S.planLink.expiresAt) - Date.now();
      const cd = $('#planCodeCountdown');
      if (ms <= 0) {
        S.planLink = null;
        S.planLinkError = 'That link code expired. Generate a new one.';
        await loadSettingsPlan({ quiet: true });
        return;
      }
      if (cd) {
        const secs = Math.max(0, Math.ceil(ms / 1000));
        cd.textContent = `expires in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      }
    }
    try {
      const { billing } = await api('/api/billing');
      if (!planVisible()) return;
      const sig = planSignature(billing);
      if (sig !== S.planSig) {
        const prev = S.planPrev || {};
        if (billing.discord?.linked) {
          if (prev.whitelisted === false && billing.discord.whitelisted) {
            toast(`Whitelisted — ${billing.plan === 'business' ? 'Nova Business' : 'Nova Plus Pro'} is now active on this device.`);
          } else if (!prev.linked) {
            toast('Discord connected. Ask the server owner to whitelist you for Nova Plus Pro or Business.');
          }
          S.planLink = null;
          S.planLinkError = null;
        }
        await loadSettingsPlan({ quiet: true });
      }
    } catch {
      /* gateway hiccup — keep trying quietly */
    }
  }, 4000);
}

async function loadSettingsPlan({ quiet = false } = {}) {
  if (!planVisible()) return;
  S.settingsPlanLoading = true;
  if (!quiet || !S.settingsPlan) {
    S.settingsPlanError = '';
    renderSettingsPlan();
  }
  let b = null;
  let loadErr = null;
  try {
    ({ billing: b } = await api('/api/billing'));
  } catch (err) {
    loadErr = err.message;
  }
  S.settingsPlanLoading = false;
  if (!planVisible()) return;
  if (!b) {
    if (quiet && S.settingsPlan) return;
    S.settingsPlan = null;
    S.settingsPlanError = loadErr || 'Could not load plan information.';
    renderSettingsPlan();
    return;
  }
  S.settingsPlan = b;
  S.settingsPlanError = '';
  const d = b.discord || {};
  const linked = !!d.linked;
  const whitelisted = linked && !!d.whitelisted;
  setPlanAccessFromBilling(b);
  if (linked) {
    S.planLink = null;
    S.planLinkError = null;
  }
  S.planSig = planSignature(b);
  S.planPrev = { linked, whitelisted };
  renderSettingsPlan();
  if (S.planLink) {
    // Bring the one-time link code into view when it was just generated.
    requestAnimationFrame(() => {
      $('#planDiscordBox')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }
  startPlanPolling();
}

function renderSettingsPlan() {
  const host = $('#settingsPlanBody');
  if (!host || !planVisible()) return;
  if (S.settingsPlanError && !S.settingsPlan) {
    host.innerHTML = `<div class="plan-note bad">Could not load plan information: ${esc(S.settingsPlanError)}</div>`;
    return;
  }
  if (!S.settingsPlan) {
    host.innerHTML = '<div class="pane-empty">Loading your plan…</div>';
    return;
  }
  const b = S.settingsPlan;
  const d = b.discord || {};
  const linked = !!d.linked;
  const whitelisted = linked && !!d.whitelisted;

  const planId = b.licenseValid !== false && (b.plan === 'plus' || b.plan === 'business') ? b.plan : 'free';
  const isPlus = planId === 'plus';
  const isBusiness = planId === 'business';
  const isPaid = isPlus || isBusiness;
  // The free card advertises the Free plan budget; an owner's unlimited
  // account reports usage.limit = null, so fall back to the standard 50K.
  const usageLimit = Number(b?.usage?.limit);
  const shownFree =
    Number(b.freeTokens ?? b.freeDaily) || (b.online && Number.isFinite(usageLimit) && usageLimit > 0 ? usageLimit : 50_000);
  const plusTokens = Number(b.plusTokens ?? b.plusDaily) || 500_000;
  const businessTokens = Number(b.businessTokens) || 1_000_000;
  const timesFree = shownFree > 0 && plusTokens / shownFree >= 2 ? Math.round(plusTokens / shownFree) : null;
  const bizTimesFree =
    shownFree > 0 && businessTokens / shownFree >= 2 ? Math.round(businessTokens / shownFree) : null;
  const price = esc(b.plusPrice || '$5 / month');
  const priceParts = price.split(' ');
  const priceNum = priceParts[0] || '$5';
  const pricePer = priceParts.slice(1).join(' ') || 'per month';
  const bizPrice = esc(b.businessPrice || '$10 / month');
  const bizPriceParts = bizPrice.split(' ');
  const bizPriceNum = bizPriceParts[0] || '$10';
  const bizPricePer = bizPriceParts.slice(1).join(' ') || 'per month';
  const planName = isBusiness ? 'Nova Business' : isPlus ? 'Nova Plus Pro' : 'Nova Free';
  const renew = whitelisted
    ? `Whitelisted via Discord${d.whitelistedBy ? ` by ${esc(d.whitelistedBy)}` : ''}`
    : b.license?.expiresAt
      ? `Active until ${esc(new Date(b.license.expiresAt).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }))}`
      : isPaid
        ? 'Active license · verified by Nova Cloud'
        : '';

  const freeCard = `
    <article class="price-card ${!isPaid ? 'current' : ''}">
      <div class="price-card-top">
        <span class="price-tier">Free</span>
        ${!isPlus ? '<span class="price-current-pill">Current plan</span>' : ''}
      </div>
      <div class="price-amount"><span class="price-num">$0</span><span class="price-per">forever</span></div>
      <p class="price-desc">A genuinely great free plan — everything you need to use Nova every day. No credit card, no Discord needed.</p>
      <ul class="price-features">
        ${planFeature(`<b>${formatTokens(shownFree)}</b> hosted Nova tokens per day`)}
        ${planFeature('Nova 1 Lite, Nova 1, Nova 1 Pro &amp; Nova 1 Max hosted models')}
        ${planFeature('Bigger tasks use more tokens — the budget resets daily')}
        ${planFeature('Unlimited chats with your own API key')}
        ${planFeature('Claude, OpenAI, Gemini, OpenRouter, DeepSeek &amp; more')}
        ${planFeature('Local models via Ollama')}
        ${planFeature('Bots, groups, routines, memory &amp; workspace tools included')}
      </ul>
      <div class="price-action">
        <button type="button" class="btn sm" id="planOpenModels">Connect a key</button>
      </div>
    </article>`;

  const plusCard = `
    <article class="price-card featured ${isPlus ? 'current' : ''}">
      <div class="price-card-top">
        <span class="price-tier">Nova Plus Pro</span>
        ${isPlus ? '<span class="price-current-pill gold">Current plan</span>' : '<span class="price-recommend">Most popular</span>'}
      </div>
      <div class="price-amount"><span class="price-num">${priceNum}</span><span class="price-per">${pricePer}</span></div>
      <p class="price-desc">Go Pro when you want a lot more from the hosted Nova Cloud models across every chat, group and routine.</p>
      <ul class="price-features">
        ${planFeature(`<b>${formatTokens(plusTokens)}</b> hosted Nova tokens per day${timesFree ? ` — ${timesFree}× the Free allowance` : ''}`)}
        ${planFeature('Nova 1 Lite, Nova 1, Nova 1 Pro &amp; Nova 1 Max hosted models in every chat, group and routine')}
        ${planFeature('<b>Smart routing</b> — inspects the task, picks the best model by strengths &amp; speed, and switches models mid-task')}
        ${planFeature('Bigger tasks use more tokens — plenty of headroom for long conversations')}
        ${planFeature('Priority access to new Pro features as they launch')}
        ${planFeature('Everything in Free, including unlimited BYOK &amp; local models')}
      </ul>
      <div class="price-action">
        ${
          isPlus
            ? '<button type="button" class="btn sm" disabled>Plan active</button>'
            : isBusiness
              ? '<button type="button" class="btn sm" disabled>Included in Business</button>'
              : linked && !whitelisted
                ? '<button type="button" class="btn sm" disabled>Awaiting whitelist</button>'
                : `<button type="button" class="btn primary sm" id="planPlusConnect">Go Pro — ${priceNum}/month</button>`
        }
      </div>
      ${isPlus && renew ? `<div class="price-foot">${renew}</div>` : '<div class="price-foot">Activation: link Discord in Nova, then get whitelisted by the server owner</div>'}
    </article>`;

  const businessCard = `
    <article class="price-card business ${isBusiness ? 'current' : ''}">
      <div class="price-card-top">
        <span class="price-tier">Nova Business</span>
        ${isBusiness ? '<span class="price-current-pill gold">Current plan</span>' : '<span class="price-current-pill">For heavy use</span>'}
      </div>
      <div class="price-amount"><span class="price-num">${bizPriceNum}</span><span class="price-per">${bizPricePer}</span></div>
      <p class="price-desc">For power users, teams and heavy daily workloads that need the most hosted tokens.</p>
      <ul class="price-features">
        ${planFeature(`<b>${formatTokens(businessTokens)}</b> hosted Nova tokens per day${bizTimesFree ? ` — ${bizTimesFree}× the Free allowance` : ''}`)}
        ${planFeature('Nova 1 Lite, Nova 1, Nova 1 Pro &amp; Nova 1 Max hosted models with the biggest token budget')}
        ${planFeature('<b>Smart routing</b> — inspects the task, picks the best model by strengths &amp; speed, and switches models mid-task')}
        ${planFeature('Built for long conversations, big tasks and heavy daily use')}
        ${planFeature(`${plusTokens > 0 && businessTokens / plusTokens >= 2 ? `${Math.round(businessTokens / plusTokens)}× the Plus allowance` : 'Double the Plus allowance'}`)}
        ${planFeature('Everything in Nova Plus Pro, including unlimited BYOK &amp; local models')}
      </ul>
      <div class="price-action">
        ${
          isBusiness
            ? '<button type="button" class="btn sm" disabled>Plan active</button>'
            : linked && !whitelisted
              ? '<button type="button" class="btn sm" disabled>Awaiting whitelist</button>'
              : `<button type="button" class="btn sm" id="planBusinessConnect">Get Business — ${bizPriceNum}/month</button>`
        }
      </div>
      ${isBusiness && renew ? `<div class="price-foot">${renew}</div>` : '<div class="price-foot">Activation: link Discord, then ask the server owner to run <code>/whitelist @you plan:business</code></div>'}
    </article>`;

  host.innerHTML = `
    <div class="plan-body">
      <section class="plan-current ${isPaid ? 'plus' : ''}">
        <div class="pc-head">
          <div>
            <div class="pc-eyebrow">Current plan</div>
            <div class="pc-name">${planName}</div>
          </div>
          <span class="plan-badge ${isPaid ? 'plus' : ''}">${isPaid ? 'Active' : 'Free forever'}</span>
          <span class="pc-price">${isBusiness ? bizPrice : isPlus ? price : '$0'}</span>
        </div>
        <div class="pc-sub">${
          b.unlimited
            ? "You're the Nova owner — hosted tokens are unlimited on this account, with no daily cap and no reset wait."
            : isBusiness
              ? renew || 'Your Nova Business plan is active on this device.'
              : isPlus
                ? renew || 'Your Nova Plus Pro plan is active on this device.'
                : linked && !whitelisted
                  ? `Your Discord account is linked. Nova Plus Pro (${price}) or Nova Business (${bizPrice}) activates once the server owner whitelists you — your free plan keeps working in the meantime.`
                  : "You're on the free plan — a great way to use Nova every day. Your own API key is always free and unlimited, and the hosted Nova models include a daily token allowance."
        }</div>
        ${planUsageHtml(b)}
      </section>

      ${
        b.owner
          ? `<section class="license-box owner-cta-box" id="planOwnerBox">
              <div class="license-head">
                <div>
                  <div class="license-title">👑 Owner access</div>
                  <div class="license-sub">You're the Nova owner. Manage update rollouts, whitelist and licenses from the Owner console.</div>
                </div>
                <button type="button" class="btn sm primary" id="planOpenOwner">Open owner console</button>
              </div>
            </section>`
          : ''
      }

      ${discordAccessHtml(b)}

      ${planUpdatesHtml(b)}

      <div class="pricing-grid">${freeCard}${plusCard}${businessCard}</div>

      <details class="license-legacy" ${b.hasLicense ? 'open' : ''}>
        <summary>Have a legacy license key?</summary>
        <section class="license-box">
          <div class="license-head">
            <div>
              <div class="license-title">License key</div>
              <div class="license-sub">${
                b.hasLicense
                  ? `Active on this device · <code>${esc(b.licenseKey)}</code>`
                  : 'Older Nova Plus Pro keys still activate this device as a fallback.'
              }</div>
            </div>
            ${b.hasLicense ? '<span class="license-status on">Active</span>' : '<span class="license-status">Not activated</span>'}
          </div>
          <div class="license-row">
            <input type="text" id="planKey" placeholder="NOVA-XXXX-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" aria-label="License key" />
            <button type="button" class="btn sm ${b.hasLicense ? '' : 'primary'}" id="planActivate">${b.hasLicense ? 'Replace key' : 'Activate key'}</button>
          </div>
          ${b.hasLicense ? '<div class="actions-row"><button type="button" class="btn sm danger" id="planDeactivate">Remove license from this device</button></div>' : ''}
        </section>
      </details>

      <div class="plan-foot">
        <span>Nova Cloud</span>
        <span>${esc(b.gateway)}</span>
        ${b.deviceId ? `<span>Device ${esc(b.deviceId)}</span>` : ''}
      </div>
    </div>
  `;
}

async function startPlanDiscordLink(btn) {
  S.planLinkError = null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Starting…';
  }
  try {
    const res = await api('/api/billing/discord/link', { method: 'POST' });
    S.planLink = res.link || null;
    S.planLinkError = null;
    toast('Link code ready — enter it in Discord with /connect.');
    await loadSettingsPlan({ quiet: true });
  } catch (err) {
    S.planLinkError = err.message;
    S.planLink = null;
    await loadSettingsPlan({ quiet: true });
  }
}

async function refreshPlanStatus(btn) {
  const link = S.planLink && S.planLink.expiresAt && Date.parse(S.planLink.expiresAt) > Date.now() ? S.planLink : null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Checking…';
  }
  try {
    const { billing } = await api('/api/billing');
    if (!planVisible()) return;
    if (billing.discord?.linked) {
      if (billing.discord.whitelisted) {
        toast(
          `Whitelisted — ${billing.plan === 'business' ? 'Nova Business' : 'Nova Plus Pro'} is now active on this device.`,
        );
      } else if (!link) toast('Discord connected. Ask the server owner to whitelist you for Nova Plus Pro or Business.');
      S.planLink = null;
      S.planLinkError = null;
      await loadSettingsPlan({ quiet: true });
    } else {
      S.planSig = planSignature(billing);
      if (btn) {
        btn.disabled = false;
        btn.textContent = link ? "I've connected — refresh" : 'Refresh status';
      }
      toast('Not linked yet — run /connect with your code in Discord first.', true);
    }
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = link ? "I've connected — refresh" : 'Refresh status';
    }
    toast(err.message, true);
  }
}

async function activatePlanLicense(btn) {
  const key = $('#planKey')?.value.trim() || '';
  if (!key) return toast('Paste a license key first.', true);
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Activating…';
  }
  try {
    const res = await api('/api/billing/license', { method: 'POST', body: { key } });
    toast(`${res?.billing?.plan === 'business' ? 'Nova Business' : 'Nova Plus Pro'} is now active on this device.`);
    await loadSettingsPlan({ quiet: true });
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Activate key';
    }
    toast(err.message, true);
  }
}

function bindSettingsPlanShell() {
  const host = $('#settingsPlanBody');
  if (!host) return;
  host.addEventListener('click', async (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (t.closest('#planOpenModels')) return switchSettingsTab('keys');
    if (t.closest('#planOpenOwner')) return switchSettingsTab('owner');
    const startBtn = t.closest('#planConnectDiscord, #planNewCode, #planPlusConnect, #planBusinessConnect');
    if (startBtn) {
      if (
        (startBtn.id === 'planPlusConnect' || startBtn.id === 'planBusinessConnect') &&
        S.planLink
      ) {
        $('#planDiscordBox')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      await startPlanDiscordLink(startBtn);
      return;
    }
    if (t.closest('#planCopyCode')) {
      if (!S.planLink?.code) return;
      const ok = await copyText(S.planLink.code);
      toast(ok ? `Copied ${S.planLink.code}` : 'Could not copy — select the code manually.', !ok);
      return;
    }
    if (t.closest('#planCopyCommand')) {
      if (!S.planLink?.code) return;
      const cmd = `/connect code:${S.planLink.code}`;
      const ok = await copyText(cmd);
      toast(ok ? `Copied ${cmd}` : 'Could not copy — type the command shown.', !ok);
      return;
    }
    const refreshBtn = t.closest('#planRefresh');
    if (refreshBtn) {
      await refreshPlanStatus(refreshBtn);
      return;
    }
    if (t.closest('#planUnlinkDiscord')) {
      if (
        !confirm(
          'Unlink your Discord account from this Nova app? Paid plan access ends and this device returns to the free plan until you link and get whitelisted again.',
        )
      )
        return;
      try {
        await api('/api/billing/discord/link', { method: 'DELETE' });
        S.planLink = null;
        S.planLinkError = null;
        toast('Discord unlinked from this device.');
        await loadSettingsPlan({ quiet: true });
      } catch (err) {
        toast(err.message, true);
      }
      return;
    }
    const activateBtn = t.closest('#planActivate');
    if (activateBtn) {
      await activatePlanLicense(activateBtn);
      return;
    }
    if (t.closest('#planDeactivate')) {
      if (!confirm('Remove the Nova license from this device? You can activate it again later with the same key.')) return;
      try {
        await api('/api/billing/license', { method: 'DELETE' });
        toast('License removed from this device.');
        await loadSettingsPlan({ quiet: true });
      } catch (err) {
        toast(err.message, true);
      }
    }
  });
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target instanceof Element && e.target.id === 'planKey') {
      e.preventDefault();
      host.querySelector('#planActivate')?.click();
    }
  });
}

function openPlan() {
  if (S.overlay === 'settings') return switchSettingsTab('plan');
  return openSettings('plan');
}

/* ------------------------------------------------------------------ */
/* Update Nova (Settings -> Update Nova)                               */
/* ------------------------------------------------------------------ */

const UPDATE_ICONS = {
  sync: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" /><path d="M20 20v-4h-4" /></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M8.2 12.3l2.6 2.6 5-5.2" /></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v10" /><path d="M8 10.3l4 4 4-4" /><path d="M4.5 17.8v1.2c0 .8.7 1.5 1.5 1.5h12c.8 0 1.5-.7 1.5-1.5v-1.2" /></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4.6l8.4 14.8H3.6z" /><path d="M12 10v4.2" /><circle cx="12" cy="16.9" r=".8" fill="currentColor" stroke="none" /></svg>',
};

const updateUI = {
  phase: 'idle',
  renderedPhase: '',
  check: null,
  currentVersion: '',
  error: '',
  errorAction: 'check',
  busy: false,
  downloading: null,
  readyVersion: '',
  subscribed: false,
};

function updateBridge() {
  try {
    return window.NovaDesktop?.update || null;
  } catch {
    return null;
  }
}

function formatUpdateSize(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function updateProgressText(d) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(d.percent) || 0)));
  const total = Number(d.total) || 0;
  const received = Number(d.received) || 0;
  if (total > 0 && received > 0) {
    return `${pct}% · ${formatUpdateSize(Math.min(received, total))} of ${formatUpdateSize(total)}`;
  }
  if (total > 0) return `${pct}% · ${formatUpdateSize(total)}`;
  if (received > 0) return formatUpdateSize(received);
  return 'Starting download…';
}

function subscribeUpdateBridge() {
  if (updateUI.subscribed) return;
  const bridge = updateBridge();
  if (!bridge?.onProgress) return;
  updateUI.subscribed = true;
  try {
    bridge.onProgress((st) => onUpdateProgress(st));
  } catch {
    /* ignore */
  }
}

function onUpdateProgress(st) {
  if (!st || typeof st !== 'object') return;
  const prev = updateUI.phase;
  if (st.readyVersion) updateUI.readyVersion = st.readyVersion;
  if (st.phase === 'downloading') {
    updateUI.phase = 'downloading';
    updateUI.downloading = {
      version: st.version || updateUI.check?.latest?.version || updateUI.readyVersion || '',
      received: Number(st.received) || 0,
      total: Number(st.total) || updateUI.check?.latest?.size || 0,
      percent: Number(st.percent) || 0,
    };
    updateUI.error = '';
    if (updateVisible()) {
      if (updateUI.renderedPhase !== 'downloading') renderUpdateBody();
      else paintUpdateProgress();
    }
    return;
  }
  if (st.phase === 'ready') {
    updateUI.phase = 'ready';
    updateUI.readyVersion = st.readyVersion || st.version || updateUI.readyVersion || '';
    updateUI.error = '';
    updateUI.downloading = null;
    if (updateVisible()) renderUpdateBody();
    return;
  }
  if (st.phase === 'installing') {
    updateUI.phase = 'installing';
    updateUI.error = '';
    if (updateVisible()) renderUpdateBody();
    return;
  }
  if (st.phase === 'error') {
    updateUI.phase = 'error';
    updateUI.error = st.error || 'The update failed.';
    updateUI.errorAction = 'download';
    updateUI.downloading = null;
    if (updateVisible()) renderUpdateBody();
    return;
  }
  if (st.phase === 'idle' && prev === 'downloading') {
    // Download was cancelled: go back to the offer.
    updateUI.downloading = null;
    updateUI.phase = updateUI.check?.updateAvailable ? 'available' : updateUI.check ? 'current' : 'idle';
    if (updateVisible()) renderUpdateBody();
  }
}

function paintUpdateProgress() {
  const d = updateUI.downloading;
  if (!d) return;
  const pct = Math.max(0, Math.min(100, Math.round(Number(d.percent) || 0)));
  const bar = $('#updateProgressBar');
  if (bar) bar.style.width = `${pct}%`;
  const wrap = $('#updateProgress');
  if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
  const text = $('#updateProgressText');
  if (text) text.textContent = updateProgressText(d);
}

function renderUpdateBody() {
  const host = $('#updateBody');
  if (!host) return;
  updateUI.renderedPhase = updateUI.phase;
  const bridge = updateBridge();
  const current = updateUI.check?.currentVersion || updateUI.currentVersion || '';
  let html = '';

  if (updateUI.phase === 'checking') {
    html = `
      <div class="update-hero">
        <span class="update-ic big spin-ic">${UPDATE_ICONS.sync}</span>
        <div><h3>Checking for updates…</h3><p>Looking for the newest version of Nova.</p></div>
      </div>
      <div class="update-foot">${current ? `Updates come from Nova Cloud. You're currently on Nova <b>v${esc(current)}</b>.` : 'Updates come from Nova Cloud.'}</div>
    `;
  } else if (updateUI.phase === 'error') {
    const retry =
      updateUI.errorAction === 'download' && updateUI.check?.updateAvailable && bridge ? 'download' : 'check';
    html = `
      <div class="update-hero">
        <span class="update-ic big warn">${UPDATE_ICONS.warn}</span>
        <div><h3>Couldn't finish the update</h3><p>${esc(updateUI.error || 'Something went wrong.')}</p></div>
      </div>
      <div class="update-actions">
        <button type="button" class="btn primary" data-update-action="${retry}">Try again</button>
      </div>
      ${current ? `<div class="update-foot">Current version <b>v${esc(current)}</b></div>` : ''}
    `;
  } else if (updateUI.phase === 'current') {
    const c = updateUI.check || {};
    const ver = c.currentVersion || current;
    const sub = c.noUpdatePublished
      ? `No update package has been published yet. You're running Nova ${esc(ver || '')}.`
      : `Nova ${esc(ver || '')} is the latest version.`;
    html = `
      <div class="update-hero">
        <span class="update-ic big ok">${UPDATE_ICONS.check}</span>
        <div><h3>You're up to date</h3><p>${sub}</p></div>
      </div>
      <div class="update-actions">
        <button type="button" class="btn" data-update-action="check">Check again</button>
      </div>
      <div class="update-foot">Current version <b>v${esc(ver || '')}</b></div>
    `;
  } else if (updateUI.phase === 'available') {
    const c = updateUI.check || {};
    const latest = c.latest || {};
    const size = latest.size ? `${formatUpdateSize(latest.size)} download` : '';
    const canAuto = Boolean(bridge) && c.canInstall !== false;
    let action = '';
    if (canAuto) {
      action = `<button type="button" class="btn primary" data-update-action="download">Update now</button>`;
    } else if (latest.url) {
      action = `<a class="btn primary" href="${esc(latest.url)}" target="_blank" rel="noopener">Download update</a>`;
    }
    const hint = canAuto
      ? 'Nova downloads and verifies the update, then installs it and reopens automatically.'
      : bridge
        ? 'Automatic install is available in the Windows desktop app. Download the installer to update manually.'
        : 'Download the installer and run it to update Nova.';
    html = `
      <div class="update-hero">
        <span class="update-ic big new">${UPDATE_ICONS.download}</span>
        <div><h3>Nova ${esc(latest.version || '')} is available</h3><p>You're on v${esc(c.currentVersion || current || '')}${size ? ` · ${esc(size)}` : ''}</p></div>
      </div>
      ${latest.notes ? `<div class="plan-note update-notes">${esc(latest.notes)}</div>` : ''}
      <div class="update-actions">${action}<button type="button" class="btn" data-update-action="check">Check again</button></div>
      <div class="update-foot">${esc(hint)}</div>
    `;
  } else if (updateUI.phase === 'downloading') {
    const d =
      updateUI.downloading || {
        version: updateUI.check?.latest?.version || updateUI.readyVersion || '',
        received: 0,
        total: updateUI.check?.latest?.size || 0,
        percent: 0,
      };
    const pct = Math.max(0, Math.min(100, Math.round(Number(d.percent) || 0)));
    html = `
      <div class="update-hero">
        <span class="update-ic big new">${UPDATE_ICONS.download}</span>
        <div><h3>Downloading Nova ${esc(d.version || '')}…</h3><p id="updateProgressText">${esc(updateProgressText(d))}</p></div>
      </div>
      <div class="update-progress" id="updateProgress" role="progressbar" aria-label="Update download progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i id="updateProgressBar" style="width:${pct}%"></i></div>
      <div class="update-actions"><button type="button" class="btn" data-update-action="cancel">Cancel</button></div>
      <div class="update-foot">You can close this window — the download keeps going in the background.</div>
    `;
  } else if (updateUI.phase === 'ready') {
    const v = updateUI.readyVersion || updateUI.check?.latest?.version || '';
    html = `
      <div class="update-hero">
        <span class="update-ic big ok">${UPDATE_ICONS.check}</span>
        <div><h3>Nova ${esc(v)} is ready to install</h3><p>The update was downloaded and verified.</p></div>
      </div>
      <div class="plan-note">Nova will close, install the update and reopen automatically. Your chats and settings are kept.</div>
      <div class="update-actions">
        <button type="button" class="btn primary" data-update-action="install">Install &amp; restart</button>
        <button type="button" class="btn" data-update-action="check">Check again</button>
      </div>
    `;
  } else if (updateUI.phase === 'installing') {
    const v = updateUI.readyVersion || updateUI.check?.latest?.version || '';
    html = `
      <div class="update-hero">
        <span class="update-ic big spin-ic">${UPDATE_ICONS.sync}</span>
        <div><h3>Installing Nova ${esc(v)}…</h3><p>Nova will reopen in a moment. Please don't start another copy while it finishes.</p></div>
      </div>
    `;
  }

  host.innerHTML = html;
}

async function runUpdateCheck() {
  if (updateUI.busy) return;
  updateUI.busy = true;
  updateUI.phase = 'checking';
  updateUI.error = '';
  updateUI.errorAction = 'check';
  if (updateVisible()) renderUpdateBody();
  let res = null;
  try {
    const bridge = updateBridge();
    res = bridge ? await bridge.check() : await api('/api/update/check');
  } catch (err) {
    res = { ok: false, error: err?.message || 'Could not check for updates.' };
  } finally {
    updateUI.busy = false;
  }
  if (!updateVisible()) return;
  if (res?.currentVersion) updateUI.currentVersion = res.currentVersion;
  updateUI.check = res && res.ok ? res : updateUI.check && updateUI.check.updateAvailable ? updateUI.check : res || null;
  if (!res || !res.ok) {
    updateUI.phase = 'error';
    updateUI.error = res?.error || 'Could not check for updates.';
    updateUI.errorAction = 'check';
    renderUpdateBody();
    return;
  }
  updateUI.error = '';
  if (res.updateAvailable && res.latest) {
    updateUI.phase = 'available';
  } else {
    updateUI.phase = 'current';
  }
  renderUpdateBody();
}

async function startUpdateDownload() {
  const bridge = updateBridge();
  if (!bridge) return;
  const version = updateUI.check?.latest?.version || '';
  updateUI.phase = 'downloading';
  updateUI.error = '';
  updateUI.downloading = {
    version,
    received: 0,
    total: updateUI.check?.latest?.size || 0,
    percent: 0,
  };
  renderUpdateBody();
  try {
    const res = await bridge.download();
    if (!updateVisible()) return;
    if (!res || !res.ok) {
      if (res?.cancelled) return; // progress event restores the offer
      if (updateUI.phase === 'downloading') {
        updateUI.phase = 'error';
        updateUI.error = res?.error || 'The update download failed.';
        updateUI.errorAction = 'download';
        updateUI.downloading = null;
        renderUpdateBody();
      }
      return;
    }
    if (res.phase === 'ready') {
      updateUI.phase = 'ready';
      updateUI.readyVersion = res.version || version;
      updateUI.downloading = null;
      renderUpdateBody();
    }
  } catch (err) {
    if (!updateVisible()) return;
    updateUI.phase = 'error';
    updateUI.error = err?.message || 'The update download failed.';
    updateUI.errorAction = 'download';
    updateUI.downloading = null;
    renderUpdateBody();
  }
}

async function cancelUpdateDownload() {
  try {
    await updateBridge()?.cancel();
  } catch {
    /* ignore */
  }
}

async function installDownloadedUpdate() {
  const bridge = updateBridge();
  if (!bridge) return;
  updateUI.phase = 'installing';
  updateUI.error = '';
  renderUpdateBody();
  try {
    const res = await bridge.install();
    if (!updateVisible()) return;
    if (!res || !res.ok) {
      updateUI.phase = 'error';
      updateUI.error = res?.error || 'Could not install the update.';
      updateUI.errorAction = 'check';
      renderUpdateBody();
      return;
    }
    updateUI.phase = 'installing';
    renderUpdateBody();
  } catch (err) {
    if (!updateVisible()) return;
    updateUI.phase = 'error';
    updateUI.error = err?.message || 'Could not install the update.';
    updateUI.errorAction = 'check';
    renderUpdateBody();
  }
}

function onUpdateBodyClick(e) {
  const btn = e.target.closest('[data-update-action]');
  if (!btn) return;
  const action = btn.dataset.updateAction;
  if (action === 'check') return runUpdateCheck();
  if (action === 'download') return startUpdateDownload();
  if (action === 'cancel') return cancelUpdateDownload();
  if (action === 'install') return installDownloadedUpdate();
}

/* ------------------------------------------------------------------ */
/* Cosmetic collection helpers (Customization Studio)                  */
/* ------------------------------------------------------------------ */

const ACT_LABELS = {
  auto: 'Auto',
  wave: 'Wave',
  smile: 'Smile',
  cheer: 'Cheer',
  twirl: 'Twirl',
  dance: 'Dance',
  stretch: 'Stretch',
  shy: 'Shy',
  giggle: 'Giggle',
};

const ACT_ICONS = {
  wave: '👋', smile: '😊', cheer: '🙌', twirl: '🌀', dance: '💃', stretch: '🙆', shy: '🙈', giggle: '😆',
};

const CHEST_KIND_LABELS = {
  style: 'Colour style',
  character: 'Full-character set',
  top: 'Headwear',
  outfit: 'Outfit',
  extra: 'Extra',
};

function chestItemPreviewAppearance(item) {
  const itemId = `${item.kind}_${item.value}`;
  if (item.kind === 'character') return normalizeAppearance({ character: item.value }, 'chest-preview');
  const mappedCharacter = ACCESSORY_CHARACTER_PREVIEW[itemId];
  if (mappedCharacter) return normalizeAppearance({ character: mappedCharacter }, 'chest-preview');
  const base = normalizeAppearance(DEFAULT_BOT_APPEARANCE, 'chest-preview');
  if (item.kind === 'style') base.style = item.value;
  else if (item.kind === 'top') base.top = item.value;
  else if (item.kind === 'outfit') base.outfit = item.value;
  else if (item.kind === 'extra') base[item.value] = true;
  return base;
}

function chestItemArtHtml(item, size = 58) {
  return avatarSvg('chest-preview', size, true, '', chestItemPreviewAppearance(item));
}

// Static image thumbnails for grids/menus: one small <img> per item instead of
// hundreds of live animated SVGs. This keeps the collection grid snappy.
const chestPreviewSrcCache = new Map();
function chestItemArtImgHtml(item, size = 58, extraAttrs = '') {
  let src = chestPreviewSrcCache.get(item.id);
  if (!src) {
    const svg = avatarSvg(`chest-preview-${item.id}`, 88, true, '', chestItemPreviewAppearance(item));
    src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    chestPreviewSrcCache.set(item.id, src);
  }
  return `<img class="mascot-img" src="${src}" width="${size}" height="${size}" alt="" draggable="false" decoding="async" ${extraAttrs}/>`;
}

function rarityPillHtml(rarity) {
  const r = RARITIES[rarity] || RARITIES.common;
  return `<span class="rarity-pill" style="--rarity-color:${r.color};--rarity-glow:${r.glow}">${esc(r.label)}</span>`;
}


async function loadSettingsUpdate() {
  updateUI.check = null;
  updateUI.error = '';
  updateUI.errorAction = 'check';
  updateUI.downloading = null;
  updateUI.readyVersion = '';
  updateUI.currentVersion = '';
  updateUI.phase = 'checking';
  updateUI.renderedPhase = '';
  if (!updateVisible()) return;
  renderUpdateBody();
  subscribeUpdateBridge();
  const bridge = updateBridge();
  if (bridge) {
    let st = null;
    try {
      const r = await bridge.state();
      if (r?.ok) st = r;
    } catch {
      /* fall through to a fresh check */
    }
    if (!updateVisible()) return;
    if (st && st.phase === 'downloading') {
      updateUI.phase = 'downloading';
      updateUI.downloading = {
        version: st.version || '',
        received: Number(st.received) || 0,
        total: Number(st.total) || 0,
        percent: Number(st.percent) || 0,
      };
      updateUI.readyVersion = st.readyVersion || '';
      renderUpdateBody();
      return;
    }
    if (st && st.phase === 'ready' && st.readyVersion) {
      updateUI.phase = 'ready';
      updateUI.readyVersion = st.readyVersion;
      renderUpdateBody();
      return;
    }
    if (st && st.phase === 'installing') {
      updateUI.phase = 'installing';
      updateUI.readyVersion = st.readyVersion || st.version || '';
      renderUpdateBody();
      return;
    }
  }
  if (!updateVisible()) return;
  renderUpdateBody();
  await runUpdateCheck();
}

function openUpdate() {
  if (S.overlay === 'settings') return switchSettingsTab('update');
  return openSettings('update');
}
subscribeUpdateBridge();

/* ------------------------------------------------------------------ */
/* Owner console (only on the owner's own linked account/install)      */
/* ------------------------------------------------------------------ */

const OWNER_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'updates', label: 'Update log' },
  { id: 'users', label: 'Users & licenses' },
  { id: 'owner', label: 'Owner identity' },
];

function ownerDate(iso, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
  return withTime
    ? `${date} · ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    : date;
}

function ownerNum(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-US');
}

function ownerShortTokens(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v >= 1_000_000_000) return `${+(v / 1_000_000_000).toFixed(1)}B`;
  if (v >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
  if (v >= 10_000) return `${Math.round(v / 1000)}K`;
  return ownerNum(v);
}

function ownerFeaturePill(f) {
  const ownerOnly = f.locked || f.visibility === 'owner';
  return `<span class="owner-pill ${ownerOnly ? 'owner' : 'live'}">${
    f.locked ? '🔒 Owner locked' : ownerOnly ? 'Owner only' : 'Everyone'
  }</span>`;
}

function ownerFormBusy(form, busy) {
  if (!form) return;
  $$('button, input, select, textarea', form).forEach((el) => {
    if (busy) {
      if (el.dataset.ownerWasDisabled === undefined) {
        el.dataset.ownerWasDisabled = el.disabled ? '1' : '0';
      }
      el.disabled = true;
    } else {
      el.disabled = el.dataset.ownerWasDisabled === '1';
    }
  });
}

function openOwner(tab = S.ownerTab) {
  if (!S.owner) {
    toast('Owner console is only available to the Nova owner.', true);
    return;
  }
  if (!OWNER_TABS.some((t) => t.id === tab)) tab = S.ownerTab || 'overview';
  if (!OWNER_TABS.some((t) => t.id === tab)) tab = 'overview';
  S.ownerTab = tab;
  S.ownerData = null;
  S.ownerError = null;
  S.ownerNewLicense = null;
  S.ownerLoading = false;
  if (S.overlay === 'settings') return switchSettingsTab('owner');
  return openSettings('owner');
}

function stopOwnerPolling() {
  if (S.ownerPoll) {
    clearInterval(S.ownerPoll);
    S.ownerPoll = null;
  }
}

/** Live CCU: while the overview is open, refresh the snapshot every 15s so
 *  "Online now" and "Who's online" stay current without a manual refresh. */
function startOwnerPolling() {
  stopOwnerPolling();
  S.ownerPoll = setInterval(() => {
    if (!ownerVisible()) {
      stopOwnerPolling();
      return;
    }
    if (S.ownerTab !== 'overview' || S.ownerError || !S.ownerData) return;
    if (S.ownerLoading || document.hidden) return;
    loadOwnerData({ silent: true });
  }, 15_000);
}

function bindOwnerShell() {
  const tabs = $('#ownerTabs');
  tabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-owner-tab]');
    if (btn) {
      if (btn.dataset.ownerTab !== S.ownerTab) switchOwnerTab(btn.dataset.ownerTab);
      return;
    }
    if (e.target.closest('#ownerRefresh')) refreshOwnerData();
  });
  const content = $('#ownerContent');
  content?.addEventListener('click', onOwnerContentClick);
  content?.addEventListener('submit', onOwnerContentSubmit);
}

function switchOwnerTab(tab) {
  if (!OWNER_TABS.some((t) => t.id === tab)) return;
  S.ownerTab = tab;
  renderOwnerTabs();
  renderOwnerBody();
  $('#ownerRoot')?.scrollTo?.({ top: 0 });
}

function renderOwnerTabs() {
  const host = $('#ownerTabs');
  if (!host) return;
  host.innerHTML =
    OWNER_TABS.map(
      (t) => `<button type="button" class="owner-tab ${S.ownerTab === t.id ? 'active' : ''}" data-owner-tab="${t.id}">
        <span>${esc(t.label)}</span>
      </button>`,
    ).join('') +
    `<button type="button" class="btn sm owner-refresh" id="ownerRefresh" title="Refresh from the gateway">↻ Refresh</button>`;
}

async function refreshOwnerData() {
  const btn = $('#ownerRefresh');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Refreshing…';
  }
  await loadOwnerData();
  if (!ownerVisible()) return;
  toast('Owner console refreshed');
}

async function loadOwnerData({ silent = false } = {}) {
  if (!ownerVisible()) return;
  if (silent && S.ownerLoading) return;
  S.ownerLoading = true;
  try {
    if (!silent) {
      const st = await refreshOwnerAccess();
      if (!ownerVisible()) return;
      if (st) S.ownerStatus = st;
      if (!S.owner) return;
      if (st && st.adminReady === false) {
        S.ownerData = null;
        S.ownerError = {
          code: 'admin_disabled',
          message: 'Owner admin key is not configured on this app.',
        };
        renderOwnerTabs();
        renderOwnerBody();
        return;
      }
    }
    try {
      const data = await api('/api/owner/overview');
      if (!ownerVisible()) return;
      S.ownerData = data;
      S.ownerError = null;
    } catch (err) {
      if (!ownerVisible()) return;
      // A failed background refresh keeps showing the last good snapshot.
      if (silent) return;
      S.ownerData = null;
      S.ownerError = { code: err.code || '', message: err.message || 'Could not load owner data.' };
    }
    if (!silent) renderOwnerTabs();
    if (silent && S.ownerTab !== 'overview') return;
    const scroller = $('#ownerRoot');
    const keepScroll = silent && scroller ? scroller.scrollTop : 0;
    renderOwnerBody();
    if (scroller && keepScroll) scroller.scrollTop = keepScroll;
  } finally {
    S.ownerLoading = false;
  }
}

function renderOwnerBody() {
  const host = $('#ownerContent');
  if (!host || !ownerVisible()) return;
  if (S.ownerError) {
    host.innerHTML = ownerErrorHtml();
    return;
  }
  if (!S.ownerData) {
    host.innerHTML = '<div class="pane-empty">Loading gateway stats…</div>';
    return;
  }
  const tab = S.ownerTab;
  host.innerHTML =
    tab === 'updates'
      ? ownerUpdatesHtml()
      : tab === 'users'
        ? ownerUsersHtml()
        : tab === 'owner'
          ? ownerIdentityHtml()
          : ownerOverviewHtml();
}

function ownerErrorHtml() {
  const e = S.ownerError || {};
  if (e.code === 'admin_disabled') {
    return `<div class="owner-setup-card">
      <div class="owner-setup-ic">🔑</div>
      <h3>Owner admin key needed</h3>
      <p>You're signed in as the owner, but this app can't reach the gateway's admin endpoints yet. Add the gateway's <code>NORU_ADMIN_KEY</code> to the environment or <code>~/.noru/cloud-env.json</code>, restart Nova, then retry.</p>
      <pre class="owner-code">{
  "NORU_ADMIN_KEY": "same value as the gateway"
}</pre>
      <p class="owner-setup-note">The key is read only by Nova's local server — it's never shown in the UI, sent to the renderer, or included in chats.</p>
      <button type="button" class="btn primary" data-owner-retry>Retry</button>
    </div>`;
  }
  return `<div class="owner-setup-card">
    <div class="owner-setup-ic">⚠️</div>
    <h3>Could not load the owner console</h3>
    <p>${esc(e.message || 'Unknown error')}</p>
    <button type="button" class="btn primary" data-owner-retry>Retry</button>
  </div>`;
}

/* ---------------- owner: overview ---------------- */

function ownerStatCard(label, value, sub, tone = '') {
  return `<div class="owner-stat ${tone}">
    <div class="owner-stat-label">${esc(label)}</div>
    <div class="owner-stat-value">${value}</div>
    <div class="owner-stat-sub">${sub}</div>
  </div>`;
}

function ownerDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

function ownerOnlineRowHtml(o) {
  const name = o.username
    ? `@${String(o.username).replace(/^@/, '')}`
    : o.displayName || o.deviceName || 'Nova app';
  const plan = o.plan === 'business' ? 'Nova Business' : o.plan === 'plus' ? 'Nova Plus Pro' : 'Nova Free';
  const bits = [
    o.deviceName ? esc(o.deviceName) : '',
    o.platform ? esc(o.platform) : '',
    o.appVersion ? `Nova v${esc(o.appVersion)}` : '',
    `online ${ownerDuration(o.onlineForSeconds)}`,
    Number(o.idleSeconds) >= 5 ? `last heartbeat ${ownerDuration(o.idleSeconds)} ago` : 'heartbeat live',
  ].filter(Boolean);
  return `<div class="owner-online-row">
    <span class="owner-dot on"></span>
    <div class="owner-online-main">
      <div class="owner-online-title">
        <b>${esc(name)}</b>
        ${o.isOwner ? '<span class="owner-pill owner">owner</span>' : ''}
        <span class="owner-pill ${o.plan === 'business' ? 'gold' : o.plan === 'plus' ? 'live' : 'muted'}">${esc(plan)}</span>
      </div>
      <div class="owner-online-meta">${bits.join(' · ')}</div>
    </div>
  </div>`;
}

function ownerOverviewHtml() {
  const d = S.ownerData || {};
  const stats = d.stats || {};
  const owner = d.owner?.owner || stats.owner || {};
  const disc = stats.discord || {};
  const today = stats.today || {};
  const feat = stats.features || {};
  const st = d.status || S.ownerStatus || {};
  const features = d.features?.features || [];
  const plans = stats.plans || {};
  const freeTok = Number(today.freeTokens) || 0;
  const plusTok = Number(today.plusTokens) || 0;
  const bizTok = Number(today.businessTokens) || 0;
  const freeMsg = Number(today.freeMessages) || 0;
  const plusMsg = Number(today.plusMessages) || 0;
  const bizMsg = Number(today.businessMessages) || 0;
  const totalTok = freeTok + plusTok + bizTok;
  const totalMsg = freeMsg + plusMsg + bizMsg;
  const ownerName = owner.username ? `@${String(owner.username).replace(/^@/, '')}` : 'Owner';
  const planLabel = st.plan === 'business' ? 'Nova Business' : st.plan === 'plus' ? 'Nova Plus Pro' : 'Nova Free';
  const useRow = (label, tok, msg, limit, cls) => {
    const pct = limit ? Math.min(100, Math.round((tok / limit) * 100)) : 0;
    return `<div class="owner-use-row">
      <div class="owner-use-head">
        <span><b>${esc(label)}</b> · ${ownerNum(tok)} tokens · ${ownerNum(msg)} request${msg === 1 ? '' : 's'}</span>
        <span class="owner-use-limit">limit ${ownerShortTokens(limit)}/day</span>
      </div>
      <div class="owner-use-bar"><i class="${cls}" style="width:${Math.max(pct, tok > 0 ? 2 : 0)}%"></i></div>
    </div>`;
  };
  const latest = features.slice(0, 4);
  const models = Array.isArray(stats.models) ? stats.models : [];
  const pres = stats.presence || {};
  const online = Array.isArray(pres.online) ? pres.online : [];
  const ccu = Math.max(0, Number(pres.ccu) || online.length || 0);
  const peakToday = Math.max(ccu, Number(pres.peakToday) || 0);
  const presPlans = pres.byPlan || {};
  const freeOnline = Number(presPlans.free) || 0;
  const plusOnline = Number(presPlans.plus) || 0;
  const bizOnline = Number(presPlans.business) || 0;
  const heartbeatSec = Number(pres.heartbeatSeconds) || 30;
  const ttlSec = Number(pres.ttlSeconds) || 90;
  return `
    <div class="owner-hero">
      <div class="owner-hero-main">
        <div class="owner-hero-crown">👑</div>
        <div>
          <div class="owner-hero-title">${esc(ownerName)} <span class="owner-pill gold">owner</span></div>
          <div class="owner-hero-sub">
            <span class="owner-dot ${st.online === false ? 'off' : 'on'}"></span>
            ${esc(planLabel)}
            ${owner.discordId ? ` · <code>${esc(owner.discordId)}</code>` : ''}
            ${owner.envOverride ? ' · env override' : ''}
            · admin key ${st.adminReady ? 'ready' : 'missing'}
            · Discord bot ${disc.botOnline ? 'online' : disc.botConfigured ? 'configured, offline' : 'not configured'}
          </div>
        </div>
      </div>
      <div class="owner-hero-actions">
        <button type="button" class="btn sm" data-owner-copy-digest title="Copy a plain-text stats digest">Copy digest</button>
        <button type="button" class="btn sm primary" data-owner-goto="updates">+ New update</button>
      </div>
    </div>

    <div class="owner-stats">
      ${ownerStatCard('Discord members', ownerNum(disc.users), `${ownerNum(disc.whitelisted)} on paid plans · ${ownerNum(disc.linkedDevices)} linked device${Number(disc.linkedDevices) === 1 ? '' : 's'}`)}
      ${ownerStatCard('License keys', `${ownerNum(stats.activeLicenses)} <span class="owner-stat-of">/ ${ownerNum(stats.licenses)}</span>`, 'active / total generated')}
      ${ownerStatCard('Release log', ownerNum(feat.total), `${ownerNum(feat.everyone)} live for everyone · ${ownerNum(feat.ownerOnly)} owner-only`)}
      ${ownerStatCard('Hosted tokens today', ownerShortTokens(totalTok), `Free ${ownerShortTokens(freeTok)} · Plus ${ownerShortTokens(plusTok)} · Business ${ownerShortTokens(bizTok)}`)}
      ${ownerStatCard('Requests today', ownerNum(totalMsg), `Free ${ownerNum(freeMsg)} · Plus ${ownerNum(plusMsg)} · Business ${ownerNum(bizMsg)}`)}
      ${ownerStatCard('Online now (CCU)', ownerNum(ccu), `peak today ${ownerNum(peakToday)} · Free ${ownerNum(freeOnline)} · Plus ${ownerNum(plusOnline)} · Business ${ownerNum(bizOnline)}`, ccu > 0 ? 'live' : '')}
    </div>

    <section class="owner-card owner-online-card">
      <div class="owner-card-head">
        <div>
          <h3>Who's online — ${ownerNum(ccu)} online now</h3>
          <p>Every Nova app, download and install sends a heartbeat every ${ownerNum(heartbeatSec)}s. Sessions drop off ${ownerNum(ttlSec)}s after their last heartbeat. Peak today: <b>${ownerNum(peakToday)}</b>.</p>
        </div>
        <span class="owner-pill ${ccu > 0 ? 'live' : 'muted'}">CCU ${ownerNum(ccu)}</span>
      </div>
      <div class="owner-online-list">
        ${online.length ? online.map(ownerOnlineRowHtml).join('') : '<div class="owner-empty">Nobody is online right now. Apps show up here within ~30s of opening Nova, even if they never chat.</div>'}
      </div>
    </section>

    <div class="owner-grid-2">
      <section class="owner-card">
        <div class="owner-card-head">
          <div>
            <h3>Today's hosted usage</h3>
            <p>Live from the gateway for ${esc(new Date().toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }))} (UTC day).</p>
          </div>
        </div>
        <div class="owner-use-list">
          ${useRow('Free', freeTok, freeMsg, plans.freeTokens || 0, 'free')}
          ${useRow('Nova Plus Pro', plusTok, plusMsg, plans.plusTokens || 0, 'plus')}
          ${useRow('Nova Business', bizTok, bizMsg, plans.businessTokens || 0, 'biz')}
        </div>
        <div class="owner-quick">
          <button type="button" class="owner-quick-btn" data-owner-goto="users"><b>⚡ Whitelist a member</b><span>Activate Plus or Business</span></button>
          <button type="button" class="owner-quick-btn" data-owner-goto="updates"><b>📣 Open an update</b><span>Owner-only → everyone</span></button>
          <button type="button" class="owner-quick-btn" data-owner-goto="owner"><b>🔐 Owner identity</b><span>Who can open this console</span></button>
        </div>
      </section>
      <div class="owner-side">
        <section class="owner-card">
          <div class="owner-card-head">
            <div><h3>Latest updates</h3><p>Most recent entries in the release log.</p></div>
            <button type="button" class="btn sm" data-owner-goto="updates">Manage</button>
          </div>
          <div class="owner-mini-list">
            ${
              latest.length
                ? latest
                    .map(
                      (f) => `<div class="owner-mini-row">
                <div class="owner-mini-main">
                  <b>${esc(f.title || f.id)}</b>
                  <span>v${esc(f.version || '1.0')}${f.area ? ` · ${esc(f.area)}` : ''} · ${esc(ownerDate(f.releasedAt))}</span>
                </div>
                ${ownerFeaturePill(f)}
              </div>`,
                    )
                    .join('')
                : '<div class="owner-empty">No updates yet.</div>'
            }
          </div>
        </section>
        <section class="owner-card">
          <div class="owner-card-head"><div><h3>Gateway &amp; models</h3><p>How hosted models are served right now.</p></div></div>
          <div class="owner-kv">
            <div><span>Upstream</span><b>${stats.upstream?.configured ? `✅ ${esc(stats.upstream.base || '')}${stats.upstream.model ? ` · ${esc(stats.upstream.model)}` : ''}` : 'local Ollama'}</b></div>
            ${models.map((m) => `<div><span><code>${esc(m.id)}</code></span><b><code>${esc(m.upstream || m.local || 'not configured')}</code></b></div>`).join('')}
            <div><span>Owner since</span><b>${owner.setAt ? esc(ownerDate(owner.setAt, true)) : '—'}</b></div>
            <div><span>Discord bot</span><b>${disc.botOnline ? '🟢 online' : disc.botConfigured ? '🟡 configured, offline' : '⚪ not configured'}</b></div>
          </div>
        </section>
      </div>
    </div>`;
}

function ownerDigestText() {
  const d = S.ownerData || {};
  const stats = d.stats || {};
  const disc = stats.discord || {};
  const today = stats.today || {};
  const feat = stats.features || {};
  const owner = d.owner?.owner || {};
  const st = d.status || S.ownerStatus || {};
  const pres = stats.presence || {};
  const online = Array.isArray(pres.online) ? pres.online : [];
  const ccu = Math.max(0, Number(pres.ccu) || online.length || 0);
  const peakToday = Math.max(ccu, Number(pres.peakToday) || 0);
  const onlineNames = online.map((o) => {
    const who = o.username
      ? `@${String(o.username).replace(/^@/, '')}`
      : o.displayName || o.deviceName || 'Nova app';
    const plan = o.plan === 'business' ? 'Business' : o.plan === 'plus' ? 'Plus' : 'Free';
    return `${who} (${plan})`;
  });
  const tok = (Number(today.freeTokens) || 0) + (Number(today.plusTokens) || 0) + (Number(today.businessTokens) || 0);
  const msg = (Number(today.freeMessages) || 0) + (Number(today.plusMessages) || 0) + (Number(today.businessMessages) || 0);
  return [
    `Nova Cloud owner digest — ${new Date().toLocaleString()}`,
    `Owner: ${owner.username ? `@${owner.username} ` : ''}(${owner.discordId || 'not set'}) · plan ${st.plan || 'free'}`,
    `Discord: ${ownerNum(disc.users)} members · ${ownerNum(disc.whitelisted)} on paid plans · ${ownerNum(disc.linkedDevices)} linked devices · bot ${disc.botOnline ? 'online' : 'offline'}`,
    `Online now (CCU): ${ownerNum(ccu)} · peak today ${ownerNum(peakToday)}${onlineNames.length ? ` · ${onlineNames.join(', ')}` : ''}`,
    `Licenses: ${ownerNum(stats.activeLicenses)} active / ${ownerNum(stats.licenses)} total`,
    `Release log: ${ownerNum(feat.total)} features · ${ownerNum(feat.everyone)} live for everyone · ${ownerNum(feat.ownerOnly)} owner-only`,
    `Today: ${ownerNum(tok)} hosted tokens · ${ownerNum(msg)} requests`,
    `  free ${ownerNum(today.freeTokens)} tok / ${ownerNum(today.freeMessages)} req · plus ${ownerNum(today.plusTokens)} tok / ${ownerNum(today.plusMessages)} req · business ${ownerNum(today.businessTokens)} tok / ${ownerNum(today.businessMessages)} req`,
  ].join('\n');
}

/* ---------------- owner: update log ---------------- */

function ownerFeatureRowHtml(f) {
  const ownerOnly = f.locked || f.visibility === 'owner';
  const canToggle = !f.locked;
  return `<article class="owner-row owner-feature-row ${ownerOnly ? 'is-owner' : 'is-live'}" data-feature="${esc(f.id)}">
    <div class="owner-row-main">
      <div class="owner-row-title">
        <b>${esc(f.title || f.id)}</b>
        <span class="owner-tag">v${esc(f.version || '1.0')}</span>
        ${f.area ? `<span class="owner-tag">${esc(f.area)}</span>` : ''}
        ${ownerFeaturePill(f)}
        ${f.builtin ? '<span class="owner-tag subtle">built-in</span>' : ''}
      </div>
      ${f.description ? `<p class="owner-row-desc">${esc(f.description)}</p>` : ''}
      <div class="owner-row-meta">
        <span>id <code>${esc(f.id)}</code></span>
        <span>released ${esc(ownerDate(f.releasedAt))}</span>
        ${f.updatedAt ? `<span>updated ${esc(ownerDate(f.updatedAt))}</span>` : ''}
        ${f.updatedBy ? `<span>by ${esc(f.updatedBy)}</span>` : ''}
      </div>
    </div>
    <div class="owner-row-actions">
      ${
        canToggle
          ? `<button type="button" class="btn sm ${ownerOnly ? 'primary' : ''}" data-owner-feature-vis="${ownerOnly ? 'everyone' : 'owner'}" data-owner-feature-id="${esc(f.id)}">${ownerOnly ? 'Open to everyone' : 'Make owner-only'}</button>`
          : '<span class="owner-lock" title="The Owner console is always private to you">🔒 always owner-only</span>'
      }
      ${!f.builtin ? `<button type="button" class="btn sm danger" data-owner-feature-del="${esc(f.id)}">Delete</button>` : ''}
    </div>
  </article>`;
}

function ownerUpdatesHtml() {
  const d = S.ownerData || {};
  const features = d.features?.features || [];
  const live = features.filter((f) => f.visibility === 'everyone' && !f.locked).length;
  const ownerOnly = features.length - live;
  const today = new Date().toISOString().slice(0, 10);
  return `
    <div class="owner-grid-2 owner-grid-side">
      <section class="owner-card owner-form-card">
        <div class="owner-card-head">
          <div>
            <h3>📣 Ship a new update</h3>
            <p>Add a feature to the update log. New entries start <b>owner-only</b> — only your linked account sees them — until you open them to everyone.</p>
          </div>
        </div>
        <form id="ownerFeatureForm" class="owner-form" autocomplete="off">
          <div class="field">
            <label for="ofTitle">Feature title</label>
            <input id="ofTitle" name="title" type="text" placeholder="e.g. Voice picker for every bot" maxlength="120" required />
          </div>
          <div class="field-row">
            <div class="field">
              <label for="ofArea">Area</label>
              <input id="ofArea" name="area" type="text" placeholder="Update" maxlength="40" />
            </div>
            <div class="field">
              <label for="ofVersion">Version</label>
              <input id="ofVersion" name="version" type="text" placeholder="1.0" maxlength="24" />
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="ofDate">Release date</label>
              <input id="ofDate" name="releasedAt" type="date" value="${today}" />
            </div>
            <div class="field">
              <label for="ofVisibility">Who gets it</label>
              <select id="ofVisibility" name="visibility">
                <option value="owner" selected>Owner only (just me)</option>
                <option value="everyone">Everyone (all downloads)</option>
              </select>
            </div>
          </div>
          <div class="field">
            <label for="ofDesc">What's new</label>
            <textarea id="ofDesc" name="description" rows="3" placeholder="Short description shown in Plan & access → What's new." maxlength="600"></textarea>
          </div>
          <div class="owner-form-actions">
            <button type="submit" class="btn primary">Add to update log</button>
          </div>
        </form>
      </section>
      <section class="owner-card owner-list-card">
        <div class="owner-card-head">
          <div>
            <h3>Release log</h3>
            <p><b>${features.length}</b> entr${features.length === 1 ? 'y' : 'ies'} · <b>${live}</b> live for everyone · <b>${ownerOnly}</b> owner-only. Flip visibility any time; built-ins stay in the log.</p>
          </div>
        </div>
        <div class="owner-list owner-feature-list">
          ${features.map(ownerFeatureRowHtml).join('') || '<div class="owner-empty">No update entries yet.</div>'}
        </div>
      </section>
    </div>`;
}

/* ---------------- owner: users & licenses ---------------- */

function ownerUserRowHtml(u) {
  const name = u.globalName || u.username || 'Discord user';
  const plan = u.plan === 'business' ? 'Nova Business' : u.plan === 'plus' ? 'Nova Plus Pro' : 'Free';
  return `<article class="owner-row owner-user-row" data-user-row="${esc(u.id)}">
    <div class="owner-row-main">
      <div class="owner-row-title">
        <b>${esc(name)}</b>
        ${u.username && u.globalName ? `<span class="owner-mono">@${esc(u.username)}</span>` : ''}
        <span class="owner-mono">${esc(u.id)}</span>
        ${u.isOwner ? '<span class="owner-pill gold">👑 owner</span>' : ''}
        ${u.whitelisted ? `<span class="owner-pill live">${esc(plan)}</span>` : '<span class="owner-pill muted">Free</span>'}
      </div>
      <div class="owner-row-meta">
        <span>${Number(u.linkedDevices) > 0 ? `${Number(u.linkedDevices)} linked device${Number(u.linkedDevices) === 1 ? '' : 's'}` : 'not linked yet'}</span>
        ${u.whitelistedAt ? `<span>since ${esc(ownerDate(u.whitelistedAt))}</span>` : ''}
        ${u.whitelistedBy ? `<span>by ${esc(u.whitelistedBy)}</span>` : ''}
        ${u.isOwner || u.unlimited ? '<span class="owner-unlimited-note">∞ unlimited hosted tokens</span>' : ''}
      </div>
    </div>
    <div class="owner-row-actions">
      <button type="button" class="btn sm" data-owner-user-whitelist="${esc(u.id)}" data-owner-plan="plus">Plus</button>
      <button type="button" class="btn sm" data-owner-user-whitelist="${esc(u.id)}" data-owner-plan="business">Business</button>
      ${u.whitelisted ? `<button type="button" class="btn sm danger" data-owner-user-unwhitelist="${esc(u.id)}">Remove</button>` : ''}
    </div>
  </article>`;
}

function ownerLicenseRowHtml(l) {
  const expired = l.expiresAt && Date.parse(l.expiresAt) <= Date.now();
  const status = l.revoked ? 'revoked' : expired ? 'expired' : 'active';
  const plan = l.plan === 'business' ? 'Nova Business' : 'Nova Plus Pro';
  return `<article class="owner-row owner-license-row" data-license-row>
    <div class="owner-row-main">
      <div class="owner-row-title">
        <b>${esc(plan)}</b>
        <span class="owner-pill ${status === 'active' ? 'live' : status === 'revoked' ? 'bad' : 'muted'}">${status}</span>
        ${l.note ? `<span class="owner-tag">${esc(l.note)}</span>` : ''}
      </div>
      <div class="owner-keyline">
        <code>${esc(l.key)}</code>
        <button type="button" class="btn sm" data-owner-copy-license="${esc(l.key)}">Copy</button>
      </div>
      <div class="owner-row-meta">
        <span>created ${esc(ownerDate(l.createdAt))}</span>
        <span>${l.expiresAt ? `expires ${esc(ownerDate(l.expiresAt))}` : 'never expires'}</span>
        <span>used today ${ownerShortTokens(l.usedToday ?? l.usedTokensToday ?? 0)} / ${ownerShortTokens(l.dailyLimit || 0)}</span>
        ${l.revokedAt ? `<span>revoked ${esc(ownerDate(l.revokedAt))}</span>` : ''}
      </div>
    </div>
    <div class="owner-row-actions">
      ${status === 'active' ? `<button type="button" class="btn sm danger" data-owner-license-revoke="${esc(l.key)}">Revoke</button>` : ''}
    </div>
  </article>`;
}

function ownerUsersHtml() {
  const d = S.ownerData || {};
  const users = (d.users?.users || []).slice().sort((a, b) => {
    if (!!b.whitelisted !== !!a.whitelisted) return b.whitelisted ? 1 : -1;
    if (!!b.isOwner !== !!a.isOwner) return b.isOwner ? 1 : -1;
    return String(a.username || a.globalName || a.id).localeCompare(String(b.username || b.globalName || b.id));
  });
  const licenses = (d.licenses?.licenses || [])
    .slice()
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const newKey = S.ownerNewLicense;
  const activeLic = licenses.filter((l) => !l.revoked && (!l.expiresAt || Date.parse(l.expiresAt) > Date.now())).length;
  return `
    <div class="owner-grid-2 owner-grid-users">
      <section class="owner-card owner-form-card">
        <div class="owner-card-head">
          <div>
            <h3>⚡ Whitelist &amp; plans</h3>
            <p>Activate Nova Plus Pro or Nova Business on a Discord member's Nova app. You can whitelist an id before they link — it unlocks automatically after <code>/connect</code>.</p>
          </div>
        </div>
        <form id="ownerWhitelistForm" class="owner-form" autocomplete="off">
          <div class="field">
            <label for="owUser">Discord user id</label>
            <input id="owUser" name="userId" type="text" inputmode="numeric" placeholder="Discord user id" required />
          </div>
          <div class="field-row">
            <div class="field">
              <label for="owPlan">Plan</label>
              <select id="owPlan" name="plan">
                <option value="plus">Nova Plus Pro — $5/month · 500K tokens/day</option>
                <option value="business">Nova Business — $10/month · 1M tokens/day</option>
              </select>
            </div>
            <div class="field">
              <label for="owName">Display name (optional)</label>
              <input id="owName" name="username" type="text" placeholder="for the user list" maxlength="100" />
            </div>
          </div>
          <div class="owner-form-actions">
            <button type="submit" class="btn primary">Whitelist for plan</button>
            <button type="button" class="btn danger" data-owner-whitelist="off">Remove from whitelist</button>
          </div>
        </form>
      </section>
      <section class="owner-card owner-form-card">
        <div class="owner-card-head">
          <div>
            <h3>🔑 Legacy license keys</h3>
            <p>Generate a license key for someone who doesn't use Discord. Keys activate in Nova → Plan &amp; access → License key.</p>
          </div>
        </div>
        <form id="ownerLicenseForm" class="owner-form" autocomplete="off">
          <div class="field-row">
            <div class="field">
              <label for="olPlan">Plan</label>
              <select id="olPlan" name="plan">
                <option value="plus">Nova Plus Pro — $5/month · 500K tokens/day</option>
                <option value="business">Nova Business — $10/month · 1M tokens/day</option>
              </select>
            </div>
            <div class="field">
              <label for="olDays">Expires after (days, blank = never)</label>
              <input id="olDays" name="days" type="number" min="1" max="3650" step="1" placeholder="never" />
            </div>
          </div>
          <div class="field">
            <label for="olNote">Note</label>
            <input id="olNote" name="note" type="text" placeholder="who is this for?" maxlength="200" />
          </div>
          <div class="owner-form-actions">
            <button type="submit" class="btn primary">Generate license key</button>
          </div>
        </form>
        ${
          newKey
            ? `<div class="owner-newkey" id="ownerNewKey">
                <div class="owner-newkey-label">New ${esc(newKey.plan === 'business' ? 'Nova Business' : 'Nova Plus Pro')} license key — copy it now</div>
                <code id="ownerNewKeyValue">${esc(newKey.key)}</code>
                <button type="button" class="btn sm primary" data-owner-copy-license="${esc(newKey.key)}">Copy key</button>
              </div>`
            : ''
        }
      </section>
    </div>
    <div class="owner-grid-2 owner-grid-users-lists">
      <section class="owner-card owner-list-card">
        <div class="owner-card-head">
          <div>
            <h3>Discord members</h3>
            <p>${users.length} known · ${users.filter((u) => u.whitelisted).length} whitelisted · ${users.filter((u) => Number(u.linkedDevices) > 0).length} linked to Nova</p>
          </div>
        </div>
        <div class="owner-list owner-user-list">
          ${users.map(ownerUserRowHtml).join('') || '<div class="owner-empty">No Discord members yet. They appear here after linking with <code>/connect</code>.</div>'}
        </div>
      </section>
      <section class="owner-card owner-list-card">
        <div class="owner-card-head">
          <div>
            <h3>License keys</h3>
            <p>${licenses.length} total · ${activeLic} active</p>
          </div>
        </div>
        <div class="owner-list owner-license-list">
          ${licenses.map(ownerLicenseRowHtml).join('') || '<div class="owner-empty">No license keys generated yet.</div>'}
        </div>
      </section>
    </div>`;
}

/* ---------------- owner: identity ---------------- */

function ownerIdentityHtml() {
  const d = S.ownerData || {};
  const owner = d.owner?.owner || {};
  const st = d.status || S.ownerStatus || {};
  const me = st.discord || {};
  const storedId = owner.envOverride ? '' : owner.storedDiscordId || owner.discordId || '';
  return `
    <div class="owner-grid-2 owner-grid-side">
      <section class="owner-card owner-form-card">
        <div class="owner-card-head">
          <div>
            <h3>🔐 Owner identity</h3>
            <p>The Owner console and owner-only features unlock only on the linked Nova account whose Discord id matches the owner id. Everyone else stays on the regular app.</p>
          </div>
        </div>
        <div class="owner-owner-card">
          <div class="owner-crown">👑</div>
          <div>
            <div class="owner-owner-name">${esc(owner.username ? `@${String(owner.username).replace(/^@/, '')}` : owner.envOverride ? 'Owner pinned by env' : 'No owner set')}</div>
            <div class="owner-owner-id">
              <code>${esc(owner.discordId || 'none')}</code>
              ${owner.envOverride ? '<span class="owner-pill gold">env override</span>' : owner.discordId ? '<span class="owner-pill live">stored</span>' : ''}
            </div>
            <div class="owner-row-meta">
              ${owner.setAt ? `<span>set ${esc(ownerDate(owner.setAt, true))}</span>` : ''}
              ${owner.setBy ? `<span>by ${esc(owner.setBy)}</span>` : ''}
              ${owner.source ? `<span>source ${esc(owner.source)}</span>` : ''}
            </div>
          </div>
        </div>
        ${
          owner.envOverride
            ? `<div class="owner-callout warn"><b>NORU_OWNER_DISCORD_ID is set on the gateway</b> (<code>${esc(owner.discordId)}</code>), so it overrides any stored owner id. Remove that env var to manage the owner from here.</div>`
            : ''
        }
        <form id="ownerIdentityForm" class="owner-form" autocomplete="off">
          <div class="field">
            <label for="ooId">Owner Discord user id</label>
            <input id="ooId" name="discordId" type="text" inputmode="numeric" placeholder="Discord user id" value="${esc(storedId)}" ${owner.envOverride ? 'disabled' : ''} />
            <div class="sub">Tip: the Discord server owner is remembered automatically whenever they run <code>/whitelist</code> or <code>/unwhitelist</code> in the server.</div>
          </div>
          <div class="field">
            <label for="ooName">Display name (optional)</label>
            <input id="ooName" name="username" type="text" maxlength="100" placeholder="owner" value="${esc(owner.envOverride ? '' : owner.username || '')}" ${owner.envOverride ? 'disabled' : ''} />
          </div>
          <div class="owner-form-actions">
            <button type="submit" class="btn primary" ${owner.envOverride ? 'disabled' : ''}>Save owner</button>
            ${owner.storedDiscordId && !owner.envOverride ? '<button type="button" class="btn danger" data-owner-clear-owner>Clear stored owner</button>' : ''}
          </div>
        </form>
      </section>
      <section class="owner-card">
        <div class="owner-card-head">
          <div>
            <h3>This install</h3>
            <p>Owner controls only ever apply to your own Nova install and linked account.</p>
          </div>
        </div>
        <div class="owner-kv">
          <div><span>Your Discord</span><b>${me.linked ? `${esc(me.displayName || me.username || 'linked')} · ${esc(me.id || '')}` : 'not linked'}</b></div>
          <div><span>Your plan</span><b>${esc(st.plan === 'business' ? 'Nova Business' : st.plan === 'plus' ? 'Nova Plus Pro' : 'Nova Free')}</b></div>
          <div><span>Gateway</span><b><code>${esc(st.gateway || '—')}</code></b></div>
          <div><span>Admin key</span><b>${st.adminReady ? '✅ ready' : '⚠️ not configured'}</b></div>
          ${st.unlimited ? '<div><span>Your hosted tokens</span><b>∞ Unlimited</b></div>' : ''}
        </div>
        <div class="owner-callout">
          <b>How the admin key works:</b> Nova's local server reads <code>NORU_ADMIN_KEY</code> from the environment or <code>~/.noru/cloud-env.json</code> and only uses it after verifying your linked account is the owner. It's never sent to the window or included in chat data.
        </div>
      </section>
    </div>`;
}

/* ---------------- owner: actions ---------------- */

function ownerRefreshFeatureState() {
  applyFeatureVisibility();
  if (S.api) renderTopbar();
}

async function ownerSetFeatureVisibility(id, visibility, btn) {
  if (btn) btn.disabled = true;
  try {
    const res = await api('/api/owner/features', { method: 'POST', body: { id, visibility } });
    const title = res.feature?.title || id;
    toast(
      visibility === 'everyone'
        ? `“${title}” is now live for everyone`
        : `“${title}” is now owner-only`,
    );
    await loadOwnerData();
    ownerRefreshFeatureState();
  } catch (err) {
    toast(err.message, true);
    if (btn) btn.disabled = false;
  }
}

async function ownerDeleteFeature(id, btn) {
  if (!confirm(`Delete “${id}” from the update log? This cannot be undone.`)) return;
  if (btn) btn.disabled = true;
  try {
    await api('/api/owner/features/delete', { method: 'POST', body: { id } });
    toast('Update entry deleted');
    await loadOwnerData();
  } catch (err) {
    toast(err.message, true);
    if (btn) btn.disabled = false;
  }
}

async function ownerWhitelistCall(payload, form, btn) {
  ownerFormBusy(form, true);
  if (btn) btn.disabled = true;
  try {
    const res = await api('/api/owner/whitelist', { method: 'POST', body: payload });
    const who =
      res.user?.globalName || res.user?.username || payload.username || `Discord user ${payload.userId}`;
    toast(
      payload.whitelist === false
        ? `Removed ${who} from the whitelist`
        : `${who} is now on ${payload.plan === 'business' ? 'Nova Business' : 'Nova Plus Pro'}`,
    );
    await loadOwnerData();
  } catch (err) {
    toast(err.message, true);
    ownerFormBusy(form, false);
    if (btn) btn.disabled = false;
  }
}

async function ownerRevokeLicense(key, btn) {
  if (!confirm(`Revoke this license key? Anyone using it will lose hosted paid-plan access.\n\n${key}`)) return;
  if (btn) btn.disabled = true;
  try {
    await api('/api/owner/licenses/revoke', { method: 'POST', body: { key } });
    toast('License revoked');
    await loadOwnerData();
  } catch (err) {
    toast(err.message, true);
    if (btn) btn.disabled = false;
  }
}

async function ownerSaveOwner(payload, trigger) {
  if (trigger) trigger.disabled = true;
  try {
    await api('/api/owner/owner', { method: 'POST', body: payload });
    const st = await refreshOwnerAccess();
    toast(payload.clear ? 'Stored owner cleared' : 'Owner identity saved');
    if (st?.owner && ownerVisible()) {
      await loadOwnerData();
    }
  } catch (err) {
    toast(err.message, true);
    if (trigger) trigger.disabled = false;
  }
}

async function onOwnerContentClick(e) {
  if (e.target.closest('[data-owner-retry]')) {
    await loadOwnerData();
    return;
  }
  const goto = e.target.closest('[data-owner-goto]');
  if (goto) {
    switchOwnerTab(goto.dataset.ownerGoto);
    return;
  }
  if (e.target.closest('[data-owner-copy-digest]')) {
    const ok = await copyText(ownerDigestText());
    toast(ok ? 'Owner digest copied to clipboard' : 'Could not copy — clipboard unavailable', !ok);
    return;
  }
  const copyLic = e.target.closest('[data-owner-copy-license]');
  if (copyLic) {
    const ok = await copyText(copyLic.dataset.ownerCopyLicense || '');
    toast(ok ? 'License key copied' : 'Could not copy — select it manually', !ok);
    return;
  }
  const vis = e.target.closest('[data-owner-feature-vis]');
  if (vis) {
    await ownerSetFeatureVisibility(vis.dataset.ownerFeatureId, vis.dataset.ownerFeatureVis, vis);
    return;
  }
  const delFeat = e.target.closest('[data-owner-feature-del]');
  if (delFeat) {
    await ownerDeleteFeature(delFeat.dataset.ownerFeatureDel, delFeat);
    return;
  }
  const uWhitelist = e.target.closest('[data-owner-user-whitelist]');
  if (uWhitelist) {
    await ownerWhitelistCall(
      {
        userId: uWhitelist.dataset.ownerUserWhitelist,
        plan: uWhitelist.dataset.ownerPlan === 'business' ? 'business' : 'plus',
        whitelist: true,
      },
      null,
      uWhitelist,
    );
    return;
  }
  const uUnwhitelist = e.target.closest('[data-owner-user-unwhitelist]');
  if (uUnwhitelist) {
    if (!confirm('Remove this member from the whitelist? Their linked Nova app returns to the free plan.')) return;
    await ownerWhitelistCall(
      { userId: uUnwhitelist.dataset.ownerUserUnwhitelist, whitelist: false },
      null,
      uUnwhitelist,
    );
    return;
  }
  const licRevoke = e.target.closest('[data-owner-license-revoke]');
  if (licRevoke) {
    await ownerRevokeLicense(licRevoke.dataset.ownerLicenseRevoke, licRevoke);
    return;
  }
  if (e.target.closest('[data-owner-whitelist="off"]')) {
    const id = String($('#owUser')?.value || '').trim();
    if (!/^\d{5,25}$/.test(id)) {
      toast('Enter a valid Discord user id first.', true);
      return;
    }
    if (!confirm(`Remove Discord user ${id} from the whitelist? Their Nova app returns to the free plan.`)) return;
    await ownerWhitelistCall({ userId: id, whitelist: false }, $('#ownerWhitelistForm'), e.target.closest('button'));
    return;
  }
  if (e.target.closest('[data-owner-clear-owner]')) {
    if (
      !confirm(
        'Clear the stored owner? The Owner console locks until NORU_OWNER_DISCORD_ID is set or the Discord server owner runs /whitelist or /unwhitelist again.',
      )
    ) {
      return;
    }
    await ownerSaveOwner({ clear: true }, e.target.closest('button'));
  }
}

async function onOwnerContentSubmit(e) {
  const form = e.target;
  if (!(form instanceof HTMLFormElement)) return;

  if (form.id === 'ownerFeatureForm') {
    e.preventDefault();
    const fd = new FormData(form);
    const title = String(fd.get('title') || '').trim();
    if (!title) {
      toast('Give the update a title first.', true);
      return;
    }
    ownerFormBusy(form, true);
    try {
      const res = await api('/api/owner/features/add', {
        method: 'POST',
        body: {
          title,
          description: String(fd.get('description') || '').trim(),
          area: String(fd.get('area') || '').trim() || 'Update',
          version: String(fd.get('version') || '').trim() || '1.0',
          releasedAt: String(fd.get('releasedAt') || '').trim() || undefined,
          visibility: fd.get('visibility') === 'everyone' ? 'everyone' : 'owner',
        },
      });
      const f = res.feature || {};
      toast(
        `“${f.title || title}” added — ${f.visibility === 'everyone' ? 'live for everyone' : 'owner-only for now'}`,
      );
      await loadOwnerData();
      ownerRefreshFeatureState();
    } catch (err) {
      toast(err.message, true);
      ownerFormBusy(form, false);
    }
    return;
  }

  if (form.id === 'ownerWhitelistForm') {
    e.preventDefault();
    const fd = new FormData(form);
    const userId = String(fd.get('userId') || '').trim();
    if (!/^\d{5,25}$/.test(userId)) {
      toast('Enter a valid Discord user id (numbers only).', true);
      return;
    }
    const plan = fd.get('plan') === 'business' ? 'business' : 'plus';
    const username = String(fd.get('username') || '').trim();
    await ownerWhitelistCall(
      { userId, plan, whitelist: true, ...(username ? { username } : {}) },
      form,
      null,
    );
    return;
  }

  if (form.id === 'ownerLicenseForm') {
    e.preventDefault();
    const fd = new FormData(form);
    const plan = fd.get('plan') === 'business' ? 'business' : 'plus';
    const daysRaw = String(fd.get('days') || '').trim();
    const body = { plan, note: String(fd.get('note') || '').trim() };
    if (daysRaw) {
      const days = Math.floor(Number(daysRaw));
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        toast('Days must be between 1 and 3650 (or blank for never expires).', true);
        return;
      }
      body.days = days;
    }
    ownerFormBusy(form, true);
    try {
      const res = await api('/api/owner/licenses', { method: 'POST', body });
      S.ownerNewLicense = res.license || null;
      toast('License key generated — copy it now');
      await loadOwnerData();
    } catch (err) {
      toast(err.message, true);
      ownerFormBusy(form, false);
    }
    return;
  }

  if (form.id === 'ownerIdentityForm') {
    e.preventDefault();
    const fd = new FormData(form);
    const discordId = String(fd.get('discordId') || '').trim();
    const username = String(fd.get('username') || '').trim();
    if (!/^\d{5,25}$/.test(discordId)) {
      toast('Enter a valid Discord user id (numbers only).', true);
      return;
    }
    const current = S.ownerData?.owner?.owner?.discordId || '';
    if (discordId !== current) {
      const ownId = S.ownerStatus?.discord?.id || S.ownerData?.status?.discord?.id || '';
      const msg =
        discordId === ownId
          ? 'Move Owner console access to your linked Discord account?'
          : `Move Owner console access to Discord ID ${discordId}? Only that linked account can open the Owner console — your current account will lose access.`;
      if (!confirm(msg)) return;
    }
    await ownerSaveOwner({ discordId, ...(username ? { username } : {}) }, form.querySelector('button[type="submit"]'));
  }
}

/* ---------------- settings panel ---------------- */

const SET_ICONS = {
  model:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 7.5 12 12l8-4.5L12 3z"/><path d="M4 12l8 4.5 8-4.5"/><path d="M4 16.5 12 21l8-4.5"/></svg>',
  appearance:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18h1.4a1.6 1.6 0 0 0 1.1-2.8 1.6 1.6 0 0 1 1.1-2.8H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z"/><circle cx="7.7" cy="11" r="1" fill="currentColor" stroke="none"/><circle cx="10.2" cy="7.4" r="1" fill="currentColor" stroke="none"/><circle cx="14.4" cy="7.2" r="1" fill="currentColor" stroke="none"/></svg>',
  behavior:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5.5c0 4.2 2.9 7.8 7 9.5 4.1-1.7 7-5.3 7-9.5V6l-7-3z"/><path d="M9.2 12.1l2.1 2.1 3.6-4"/></svg>',
  workspace:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h4l2 2h5A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/></svg>',
  key:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 8.5a4 4 0 1 0-3.6 2.7L6 17.1V20h3l1-1v-1.6h1.6l1.2-1.2v-1.6h1.6l1.3-1.3"/><circle cx="16.5" cy="7.5" r="1" fill="currentColor" stroke="none"/></svg>',
  plan:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5.5" width="17" height="13" rx="3.5"/><path d="M3.5 10h17"/><path d="M7.5 14.5h3.5"/></svg>',
  folder:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h4l2 2h5A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z"/></svg>',
  shield:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v5.5c0 4.2 2.9 7.8 7 9.5 4.1-1.7 7-5.3 7-9.5V6l-7-3z"/></svg>',
  bolt:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 3 5 13.5h5.5L10 21l8-10.5h-5.5L13 3z"/></svg>',
  spark:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3c.7 4.8 2.8 6.9 7.6 7.6C14.8 11.3 12.7 13.4 12 18.2 11.3 13.4 9.2 11.3 4.4 10.6 9.2 9.9 11.3 7.8 12 3z"/></svg>',
  smart:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h5.5l3.5 5h7"/><path d="M4 17h5.5l3-4.2"/><path d="M17.5 9.5 20.5 12l-3 2.5"/><circle cx="4" cy="7" r="1.4" fill="currentColor" stroke="none"/><circle cx="4" cy="17" r="1.4" fill="currentColor" stroke="none"/></svg>',
  devices:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M10.5 6h3"/><circle cx="12" cy="17.5" r=".9" fill="currentColor" stroke="none"/><path d="M4 8.5h1.5M18.5 8.5H20M4 15.5h1.5M18.5 15.5H20"/></svg>',
  browser:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5z"/></svg>',
  obsidian:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7.5h6M9 11h4"/></svg>',
  usage:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/></svg>',
  mcp:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="7" height="7" rx="2"/><rect x="14" y="3.5" width="7" height="7" rx="2"/><rect x="8.5" y="14" width="7" height="7" rx="2"/><path d="M6.5 10.5v2.2h5M17.5 10.5v2.2h-5"/></svg>',
  phone:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="2.5" width="11" height="19" rx="3"/><path d="M10.5 5.2h3"/><circle cx="12" cy="18.3" r=".9" fill="currentColor" stroke="none"/></svg>',
  update:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v10"/><path d="M8 10.3l4 4 4-4"/><path d="M4.5 17.8v1.2c0 .8.7 1.5 1.5 1.5h12c.8 0 1.5-.7 1.5-1.5v-1.2"/></svg>',
  owner:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8l3.6 3.2L12 5l4.4 6.2L20 8l-1.4 9.5H5.4z"/><path d="M6 20h12"/></svg>',
  chat:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H11l-4.5 3.5V16H6.5A2.5 2.5 0 0 1 4 13.5z"/><path d="M8.5 8.5h7M8.5 11.5h4.5"/></svg>',
};

function isSettingsDirty() {
  if (!S.settingsDraft || !S.settingsSaved) return false;
  return JSON.stringify(normalizeSettings(S.settingsDraft)) !== JSON.stringify(normalizeSettings(S.settingsSaved));
}

/** Update one setting in the draft, preview it live, and refresh the panel. */
function settingsSet(patch) {
  if (!S.settingsDraft) return;
  S.settingsDraft = { ...S.settingsDraft, ...patch };
  S.settingsPreview = { ...S.settingsDraft };
  applyAppearance(S.settingsDraft);
  S.companion?.refresh?.();
  syncSettingsUI();
}

function settingsSoundSet(patch) {
  if (!S.settingsDraft) return;
  const cur = normalizeSoundSettings(S.settingsDraft.sound);
  settingsSet({ sound: { ...cur, ...patch } });
}

function syncSettingsUI() {
  const d = S.settingsDraft;
  const root = $('#panel');
  if (!d || !root || S.overlay !== 'settings') return;

  $$('[data-theme-opt]', root).forEach((el) => el.classList.toggle('sel', el.dataset.themeOpt === d.theme));
  $$('[data-accent-opt]', root).forEach((el) => el.classList.toggle('sel', el.dataset.accentOpt === d.accent));
  $$('[data-backdrop-opt]', root).forEach((el) => el.classList.toggle('sel', el.dataset.backdropOpt === d.backdrop));
  $$('[data-density-opt]', root).forEach((el) => el.classList.toggle('sel', el.dataset.densityOpt === d.density));
  $$('[data-textsize-opt]', root).forEach((el) => el.classList.toggle('sel', el.dataset.textsizeOpt === d.textSize));
  $$('[data-mode-opt]', root).forEach((el) => el.classList.toggle('sel', el.dataset.modeOpt === d.mode));

  const steps = $('#setSteps');
  if (steps && document.activeElement !== steps) steps.value = String(d.maxSteps);

  $$('[data-set-model]', root).forEach((el) => el.classList.toggle('sel', el.dataset.setModel === d.defaultModel));
  const valEl = $('#settingsModelValue');
  if (valEl) valEl.textContent = modelDisplayLabel(d.defaultModel);
  const idEl = $('#settingsModelId');
  if (idEl) idEl.textContent = d.defaultModel;

  // Devices
  $$('[data-device-toggle]', root).forEach((el) => {
    const on = d.deviceTools !== false;
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  $$('[data-tool-approval-opt]', root).forEach((el) =>
    el.classList.toggle('sel', el.dataset.toolApprovalOpt === d.toolApproval),
  );

  // Browser
  $$('[data-browser-toggle]', root).forEach((el) => {
    const on = d.browserControl !== false;
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  $$('[data-browser-engine-opt]', root).forEach((el) =>
    el.classList.toggle('sel', el.dataset.browserEngineOpt === d.browserEngine),
  );
  $$('[data-browser-approval-opt]', root).forEach((el) =>
    el.classList.toggle('sel', el.dataset.browserApprovalOpt === d.browserApproval),
  );
  const homeInput = $('#setBrowserHome');
  if (homeInput && document.activeElement !== homeInput) homeInput.value = d.browserHomePage || '';

  // Sound & companion
  $$('[data-exp-toggle]', root).forEach((el) => {
    const key = el.dataset.expToggle;
    const on = key === 'cleanStreaming' || key === 'reducedMotion' ? d[key] === true : d[key] !== false;
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const sndDraft = d.sound || normalizeSoundSettings({});
  $$('[data-sound-vol]', root).forEach((el) => {
    const key = el.dataset.soundVol;
    const pct = Math.round((Number(sndDraft[key]) || 0) * 100);
    if (document.activeElement !== el) el.value = String(pct);
    const out = root.querySelector(`[data-sound-out="${key}"]`);
    if (out) out.textContent = `${pct}%`;
  });
  $$('[data-sound-mute]', root).forEach((el) => {
    const key = el.dataset.soundMute;
    const muted = key === 'master' ? sndDraft.muted === true : sndDraft[`${key}Muted`] === true;
    el.classList.toggle('on', muted);
    el.setAttribute('aria-checked', muted ? 'true' : 'false');
    el.textContent = muted ? 'Muted' : 'Mute';
  });

  const dirty = isSettingsDirty();
  const status = $('#settingsStatus');
  const statusText = $('#settingsStatusText');
  if (status) status.classList.toggle('dirty', dirty);
  if (statusText) statusText.textContent = dirty ? 'Unsaved changes' : 'All changes saved';
  const saveBtn = $('#saveSettings');
  if (saveBtn && !S.settingsSaving) saveBtn.disabled = !dirty;
  const discard = $('#settingsDiscard');
  if (discard) discard.hidden = !dirty;
}

async function saveSettings({ close = false } = {}) {
  if (!S.settingsDraft || S.settingsSaving) return false;
  S.settingsSaving = true;
  const btn = $('#saveSettings');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving…';
  }
  try {
    const payload = normalizeSettings(S.settingsDraft);
    await api('/api/settings', { method: 'POST', body: payload });
    S.api = await api('/api/state');
    S.settingsSaved = normalizeSettings(S.api.settings || payload);
    S.settingsDraft = { ...S.settingsSaved };
    S.settingsPreview = { ...S.settingsSaved };
    S.settingsSaving = false;
    applyAppearance(S.settingsSaved);
    renderAll();
    if (btn) btn.textContent = 'Save changes';
    syncSettingsUI();
    toast('Settings saved');
    if (close) closeOverlay();
    return true;
  } catch (err) {
    S.settingsSaving = false;
    if (btn) btn.textContent = 'Save changes';
    syncSettingsUI();
    toast(err.message || 'Could not save settings', true);
    return false;
  }
}

async function settingsLeaveTo(action) {
  if (action === 'owner' && !S.owner) return;
  if (!['keys', 'plan', 'update', 'owner', 'model'].includes(action)) return;
  if (isSettingsDirty()) {
    const saved = await saveSettings();
    if (!saved) return;
  }
  switchSettingsTab(action);
}

async function loadSettingsModels() {
  const connected = (S.api.providers || []).filter((p) => p.connected);
  const [pool, ...results] = await Promise.all([
    api('/api/models').then((r) => r.pool || []).catch(() => []),
    ...connected.map(async (p) => {
      try {
        const { models } = await api(`/api/models?provider=${encodeURIComponent(p.id)}`);
        return { provider: p, models: models || [] };
      } catch (err) {
        return { provider: p, models: [], error: err.message };
      }
    }),
  ]);
  if (S.overlay !== 'settings' || !S.settingsDraft) return;
  S.settingsModelData = { pool, results };
  renderSettingsModels();
}

function renderSettingsModels() {
  const data = S.settingsModelData;
  if (!data || S.overlay !== 'settings') return;

  const poolEl = $('#autoPoolChips');
  if (poolEl) {
    poolEl.innerHTML = data.pool.length
      ? data.pool
          .slice(0, 8)
          .map((p) => `<span class="pool-chip">${esc(p.providerId)}/${esc(p.model)}</span>`)
          .join('') + (data.pool.length > 8 ? `<span class="pool-chip">+${data.pool.length - 8} more</span>` : '')
      : '<span class="pool-chip">Nothing connected yet — add a key below</span>';
  }

  const listEl = $('#settingsModelLists');
  if (!listEl) return;
  const results = [...data.results].sort(
    (a, b) =>
      Number(b.provider.hosted) - Number(a.provider.hosted) ||
      Number(a.provider.local) - Number(b.provider.local),
  );

  const ollamaResult = results.find((r) => r.provider.id === 'ollama');
  const ollamaModels = (ollamaResult?.models ?? []).filter((m) => !HIDDEN_LOCAL_MODEL_IDS.has(m));
  const localNovaModels = ollamaModels.filter((m) => NOVA_LOCAL_MODEL_INFO[m]);
  const mergeLocal = localNovaModels.length > 0;
  let html = '';

  if (mergeLocal) {
    const noruResult = results.find((r) => r.provider.id === 'noru');
    const entries = [
      ...(noruResult?.models ?? []).map((model) => ({ providerId: 'noru', model, info: NOVA_MODEL_INFO[model] })),
      ...localNovaModels.map((model) => ({ providerId: 'ollama', model, info: NOVA_LOCAL_MODEL_INFO[model] })),
    ]
      .filter((entry) => entry.info)
      .sort((a, b) => {
        const ia = NOVA_MODEL_ORDER_ALL.indexOf(a.model);
        const ib = NOVA_MODEL_ORDER_ALL.indexOf(b.model);
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
      });
    if (entries.length) {
      const connected = Boolean(noruResult?.provider.connected || ollamaResult?.provider.connected);
      html += `<div class="model-group">
        <div class="mg-head"><span class="dot ${connected ? 'on' : ''}"></span>Nova Cloud<span class="mg-count">${entries.length} models</span></div>
        <div class="model-grid">
          ${entries
            .map(({ providerId, model, info }) => {
              const id = `${providerId}:${model}`;
              return `<button type="button" class="model-choice nova-tier" data-set-model="${esc(id)}" title="${esc(id)}">
                <span class="mc-main"><b>${esc(info.label)}</b><span class="mc-tier">${esc(info.tier)}</span><span class="mc-sub">${esc(`${model} · ${info.tier} · ${info.desc}`)}</span></span>
                <span class="mc-check" aria-hidden="true">✓</span>
              </button>`;
            })
            .join('')}
        </div>
      </div>`;
    }
  }

  for (const { provider: p, models, error } of results) {
    if (mergeLocal && p.id === 'noru') continue;
    let groupModels = models;
    if (mergeLocal && p.id === 'ollama') {
      groupModels = ollamaModels.filter((m) => !NOVA_LOCAL_MODEL_INFO[m]);
      if (!groupModels.length) continue;
    }
    if (p.id === 'ollama' && ollamaModels.length !== models.length) {
      groupModels = groupModels.filter((m) => !HIDDEN_LOCAL_MODEL_IDS.has(m));
    }
    // If Ollama only has models that are hidden or merged into Nova Cloud,
    // don't leave an empty Ollama group behind in the picker.
    if (p.id === 'ollama' && models.length && !groupModels.length) continue;
    if (!groupModels.length) {
      html += `<div class="model-group"><div class="mg-head"><span class="dot ${p.connected ? 'on' : ''}"></span>${esc(p.label)}<span class="mg-count">${error ? 'unavailable' : p.local ? 'no local models found' : 'no models'}</span></div></div>`;
      continue;
    }
    const ordered =
      p.id === 'noru'
        ? [...groupModels].sort((a, b) => {
            const ia = NOVA_MODEL_ORDER.indexOf(a);
            const ib = NOVA_MODEL_ORDER.indexOf(b);
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
          })
        : groupModels;
    const shown = ordered.slice(0, 60);
    html += `<div class="model-group">
      <div class="mg-head"><span class="dot on"></span>${esc(p.label)}<span class="mg-count">${groupModels.length} model${groupModels.length === 1 ? '' : 's'}</span></div>
      <div class="model-grid">
        ${shown
          .map((m) => {
            const id = `${p.id}:${m}`;
            const nova = p.id === 'noru' ? NOVA_MODEL_INFO[m] : null;
            const title = nova?.label || m.split('/').slice(-1)[0];
            const sub = nova ? `${m} · ${nova.tier} · ${nova.desc}` : m;
            return `<button type="button" class="model-choice ${nova ? 'nova-tier' : ''}" data-set-model="${esc(id)}" title="${esc(id)}">
              <span class="mc-main"><b>${esc(title)}</b>${nova ? `<span class="mc-tier">${esc(nova.tier)}</span>` : ''}<span class="mc-sub">${esc(sub)}</span></span>
              <span class="mc-check" aria-hidden="true">✓</span>
            </button>`;
          })
          .join('')}
      </div>
      ${groupModels.length > shown.length ? `<div class="set-hint">Showing first ${shown.length} of ${groupModels.length} — enter the full id under Custom model ID for the rest.</div>` : ''}
    </div>`;
  }
  listEl.innerHTML =
    html ||
    '<div class="pane-empty">No models found yet. Connect a provider under API keys &amp; connections, or use Auto.</div>';
  $$('[data-set-model]', listEl).forEach((el) =>
    el.addEventListener('click', () => settingsSet({ defaultModel: el.dataset.setModel })),
  );

  const tipEl = $('#settingsModelTip');
  if (tipEl) {
    const hasNonLocalModels = results.some((r) => r.models.length && !r.provider.local);
    const onlyLocalModels = !hasNonLocalModels && results.some((r) => r.models.length && r.provider.local);
    tipEl.innerHTML = onlyLocalModels
      ? `<div class="tip-note">
          <b>Only local Ollama models are available right now.</b> They're fast, but noticeably weaker at reasoning and writing. Add your own key — Claude, Gemini, OpenRouter and more, free — under <button type="button" class="link-btn" data-settings-action="keys">API keys &amp; connections</button>, or check <button type="button" class="link-btn" data-settings-action="plan">Plan &amp; usage</button> for Nova Cloud.
        </div>`
      : '';
    $$('[data-settings-action]', tipEl).forEach((el) =>
      el.addEventListener('click', () => settingsLeaveTo(el.dataset.settingsAction)),
    );
  }

  syncSettingsUI();
}

/* ---------------- Settings → Devices / Browser / Usage ---------------- */

function desktopBridge() {
  try {
    if (window.NovaDesktop?.isDesktop) return window.NovaDesktop;
  } catch {
    /* ignore */
  }
  return null;
}

function switchSettingsTab(tab) {
  if (S.overlay !== 'settings') return;
  if (tab === 'owner' && !S.owner) return;
  const btn = $(`#panel .settings-tab[data-stab="${tab}"]`);
  if (!btn) return;
  S.settingsTab = tab;
  if (btn.hidden) {
    $('#settingsSearch').value = '';
    $('#settingsSearch').dispatchEvent(new Event('input'));
  }
  $$('#panel .settings-tab').forEach(b => {
    b.classList.toggle('active', b === btn);
    b.setAttribute('aria-current', String(b === btn));
  });
  btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $$('#panel .settings-pane').forEach((p) => p.classList.toggle('active', p.dataset.spane === tab));
  $('#settingsMain')?.scrollTo({ top: 0 });
  if (tab !== 'plan') stopPlanPolling();
  if (tab !== 'owner') stopOwnerPolling();
  ensureSettingsTabData(tab);
}

function ensureSettingsTabData(tab) {
  if (tab === 'devices') {
    if (!S.settingsDevices) loadSettingsDevices();
    else {
      renderSettingsDevices();
      if (Date.now() - (S.settingsDevicesAt || 0) > 15000) loadSettingsDevices(true);
    }
  } else if (tab === 'browser') {
    loadSettingsSites();
  } else if (tab === 'usage') {
    if (!S.settingsUsage) loadSettingsUsage();
    else renderSettingsUsage();
  } else if (tab === 'mcp') {
    if (!S.settingsMcp) loadSettingsMcp();
    else renderSettingsMcp();
  } else if (tab === 'phone') {
    loadSettingsPhone();
  } else if (tab === 'obsidian') {
    loadSettingsObsidian();
  } else if (tab === 'keys') {
    if (!S.settingsKeys) loadSettingsKeys();
    else renderSettingsKeys();
  } else if (tab === 'plan') {
    if (!S.settingsPlan && !S.settingsPlanLoading) {
      S.settingsPlanError = '';
      loadSettingsPlan();
    } else {
      renderSettingsPlan();
      if (planVisible()) startPlanPolling();
    }
  } else if (tab === 'update') {
    loadSettingsUpdate();
  } else if (tab === 'owner') {
    if (S.owner) {
      if (!S.ownerData && !S.ownerLoading) loadOwnerData();
      else {
        renderOwnerTabs();
        renderOwnerBody();
      }
      if (ownerVisible()) startOwnerPolling();
    }
  }
}

/* ---------- Devices ---------- */

function devicePill(el, dev) {
  if (!el) return;
  if (S.settingsDevicesLoading && !S.settingsDevices) {
    el.textContent = 'Checking…';
    el.className = 'nru-pill';
    el.removeAttribute('title');
    return;
  }
  if (dev?.installed) {
    el.textContent = dev.label || 'Detected';
    el.className = 'nru-pill on';
    if (dev.path) el.title = dev.path;
    else el.removeAttribute('title');
  } else {
    el.textContent = 'Not detected';
    el.className = 'nru-pill';
    el.removeAttribute('title');
  }
}

async function loadSettingsDevices(force = false) {
  if (S.settingsDevicesLoading) return;
  S.settingsDevicesLoading = true;
  S.settingsDevicesError = '';
  renderSettingsDevices();
  try {
    S.settingsDevices = await api(`/api/devices${force ? '?refresh=1' : ''}`);
    S.settingsDevicesAt = Date.now();
  } catch (err) {
    S.settingsDevicesError = err.message || 'Could not check devices';
  } finally {
    S.settingsDevicesLoading = false;
    if (S.overlay === 'settings') renderSettingsDevices();
  }
}

function renderSettingsDevices() {
  if (S.overlay !== 'settings') return;
  const info = S.settingsDevices;
  devicePill($('#setDeviceIosStatus'), info?.ios);
  devicePill($('#setDeviceAndroidStatus'), info?.android);
  devicePill($('#setDeviceMaestroStatus'), info?.maestro);
  const installBtn = $('#setMaestroInstall');
  if (installBtn) {
    const busy = S.settingsInstallingMaestro;
    installBtn.disabled = busy;
    installBtn.textContent = busy ? 'Installing…' : info?.maestro?.installed ? 'Reinstall' : 'Install';
  }
  const note = $('#setDevicesNote');
  if (note) {
    let msg = '';
    let err = false;
    if (S.settingsDevicesError) {
      msg = S.settingsDevicesError;
      err = true;
    } else if (S.settingsDevicesLoading && !info) {
      msg = 'Checking this computer for the iOS simulator, adb and Maestro…';
    } else if (info) {
      if (!info.java?.ok) {
        msg =
          'Maestro needs Java 17 or newer. Install Java 17+, set JAVA_HOME, then try Install again.';
      } else if (!info.maestro?.installed) {
        msg =
          info.platform === 'darwin'
            ? 'Maestro is not installed yet — choose Install to add it. The iOS simulator needs Xcode and Android needs adb.'
            : 'Maestro is not installed yet — choose Install to add it. Android (adb) works from platform-tools; the iOS simulator only runs on macOS with Xcode.';
      } else if (info.platform !== 'darwin' && !info.ios?.installed) {
        msg = 'The iOS simulator is only available on macOS with Xcode.';
      }
    }
    note.textContent = msg;
    note.hidden = !msg;
    note.classList.toggle('err', err);
  }
}

async function installMaestroFromSettings() {
  if (S.settingsInstallingMaestro) return;
  S.settingsInstallingMaestro = true;
  S.settingsDevicesError = '';
  renderSettingsDevices();
  try {
    const res = await api('/api/devices/maestro/install', { method: 'POST' });
    if (res.devices) {
      S.settingsDevices = res.devices;
      S.settingsDevicesAt = Date.now();
    } else if (!S.settingsDevices) {
      S.settingsDevices = await api('/api/devices?refresh=1').catch(() => null);
      S.settingsDevicesAt = Date.now();
    }
    toast(res.version ? `Maestro installed — version ${res.version}` : 'Maestro installed');
  } catch (err) {
    const msg = err.message || 'Could not install Maestro';
    S.settingsDevicesError = msg;
    toast(msg, true);
  } finally {
    S.settingsInstallingMaestro = false;
    if (S.overlay === 'settings') renderSettingsDevices();
  }
}

/* ---------- Browser ---------- */

function applySitesResponse(res) {
  if (!res || !Array.isArray(res.sites)) return;
  S.settingsSites = {
    sites: res.sites,
    count: Number.isFinite(Number(res.count)) ? Number(res.count) : res.sites.length,
    blocked: Number.isFinite(Number(res.blocked))
      ? Number(res.blocked)
      : res.sites.filter((s) => !s.allowed).length,
    updatedAt: res.updatedAt || '',
  };
}

async function loadSettingsSites() {
  if (S.settingsSitesLoading) return;
  S.settingsSitesLoading = true;
  S.settingsSitesError = '';
  if (!S.settingsSites) renderSettingsSites();
  try {
    const res = await api('/api/browser/sites');
    applySitesResponse(res);
  } catch (err) {
    S.settingsSitesError = err.message || 'Could not load connected sites';
  } finally {
    S.settingsSitesLoading = false;
    if (S.overlay === 'settings') renderSettingsSites();
  }
}

function renderSettingsSites() {
  if (S.overlay !== 'settings') return;
  const wrap = $('#setBrowserSites');
  const input = $('#setSiteInput');
  const addBtn = $('#setSiteAdd');
  const clearBtn = $('#setBrowserClear');
  if (clearBtn) {
    clearBtn.disabled = S.settingsClearingBrowser;
    clearBtn.textContent = S.settingsClearingBrowser ? 'Clearing…' : 'Clear all';
  }
  if (addBtn) {
    addBtn.disabled = S.settingsSiteBusy || !String(input?.value || '').trim();
    addBtn.textContent = S.settingsSiteBusy ? 'Adding…' : 'Add site';
  }
  if (!wrap) return;
  const st = S.settingsSites;
  const sites = Array.isArray(st?.sites) ? st.sites : [];
  let html = '';
  if (S.settingsSitesError) {
    html += `<div class="nru-inline-err" role="alert">${esc(S.settingsSitesError)}</div>`;
  }
  if (!st && S.settingsSitesLoading) {
    html += '<div class="nru-empty">Loading connected sites…</div>';
  } else if (!sites.length) {
    if (!S.settingsSitesError) {
      html +=
        '<div class="nru-empty">No sites yet. When a bot reaches a sign-in page and you sign in for it, the site shows up here.</div>';
    }
  } else {
    html += sites
      .map((site) => {
        const host = String(site.host || '');
        const allowed = site.allowed === true;
        const tags = [];
        if (site.sensitive) tags.push('<span class="nru-tag sensitive">Sensitive</span>');
        if (site.source === 'manual') tags.push('<span class="nru-tag">Added by you</span>');
        return `<div class="nru-site-row">
          <div class="nru-site-main">
            <b class="nru-site-host">${esc(host)}</b>
            <span class="nru-site-meta"><span>${allowed ? 'Allowed' : 'Blocked'}</span>${tags.join('')}</span>
          </div>
          <div class="nru-site-actions">
            <button type="button" class="nru-switch nru-switch-sm${allowed ? ' on' : ''}" data-site-toggle="${esc(host)}" role="switch" aria-checked="${allowed}" aria-label="${allowed ? 'Block' : 'Allow'} bots on ${esc(host)}" ${S.settingsSiteBusy ? 'disabled' : ''}><span></span></button>
            <button type="button" class="nru-site-remove" data-site-remove="${esc(host)}" title="Remove ${esc(host)}" aria-label="Remove ${esc(host)}" ${S.settingsSiteBusy ? 'disabled' : ''}>×</button>
          </div>
        </div>`;
      })
      .join('');
  }
  wrap.innerHTML = html;
}

async function addBrowserSiteFromSettings() {
  if (S.settingsSiteBusy) return;
  const input = $('#setSiteInput');
  const raw = String(input?.value || '').trim();
  if (!raw) {
    input?.focus();
    return;
  }
  S.settingsSiteBusy = true;
  S.settingsSitesError = '';
  renderSettingsSites();
  try {
    const res = await api('/api/browser/sites', { method: 'POST', body: { host: raw } });
    applySitesResponse(res);
    if (input) input.value = '';
    toast(
      res.existed
        ? `${res.site?.host || 'That site'} is already in the list`
        : `Added ${res.site?.host || 'site'} to connected sites`,
    );
  } catch (err) {
    toast(err.message || 'Could not add that site', true);
  } finally {
    S.settingsSiteBusy = false;
    if (S.overlay === 'settings') {
      renderSettingsSites();
      input?.focus();
    }
  }
}

async function setBrowserSiteAllowed(host, allowed) {
  if (S.settingsSiteBusy || !host) return;
  S.settingsSiteBusy = true;
  S.settingsSitesError = '';
  renderSettingsSites();
  try {
    const res = await api(`/api/browser/sites/${encodeURIComponent(host)}`, {
      method: 'PATCH',
      body: { allowed: !!allowed },
    });
    applySitesResponse(res);
    toast(allowed ? `Bots may now use ${host}` : `Bots are blocked from ${host}`);
  } catch (err) {
    toast(err.message || 'Could not update that site', true);
    if (err.status === 404) {
      S.settingsSites = null;
      loadSettingsSites();
    }
  } finally {
    S.settingsSiteBusy = false;
    if (S.overlay === 'settings') renderSettingsSites();
  }
}

async function removeBrowserSite(host) {
  if (S.settingsSiteBusy || !host) return;
  S.settingsSiteBusy = true;
  S.settingsSitesError = '';
  renderSettingsSites();
  try {
    const res = await api(`/api/browser/sites/${encodeURIComponent(host)}`, { method: 'DELETE' });
    applySitesResponse(res);
    toast(`Removed ${host}`);
  } catch (err) {
    toast(err.message || 'Could not remove that site', true);
  } finally {
    S.settingsSiteBusy = false;
    if (S.overlay === 'settings') renderSettingsSites();
  }
}

async function clearBrowsingDataFromSettings() {
  if (S.settingsClearingBrowser) return;
  const go = window.confirm(
    `Clear all browsing data?\n\nThis removes every connected site, resets each bot's browser windows, and clears cookies, storage and sign-ins from the built-in browser on this computer. This cannot be undone.`,
  );
  if (!go) return;
  S.settingsClearingBrowser = true;
  S.settingsSitesError = '';
  renderSettingsSites();
  try {
    let desktopErr = '';
    const bridge = desktopBridge();
    if (bridge?.clearBrowserData) {
      try {
        const res = await bridge.clearBrowserData();
        if (res && res.ok === false) desktopErr = res.error || 'desktop browser data could not be cleared';
      } catch (err) {
        desktopErr = String(err?.message || err);
      }
    }
    const res = await api('/api/browser/clear', { method: 'POST' });
    applySitesResponse(res);
    try {
      S.api = await api('/api/state');
      renderAll();
    } catch {
      /* keep the current state */
    }
    if (desktopErr) toast(`Cleared sites and bot browsers, but desktop browser data failed: ${desktopErr}`, true);
    else toast('Browsing data cleared');
  } catch (err) {
    toast(err.message || 'Could not clear browsing data', true);
  } finally {
    S.settingsClearingBrowser = false;
    if (S.overlay === 'settings') renderSettingsSites();
  }
}

function syncBrowserHomeFromInput() {
  const input = $('#setBrowserHome');
  if (!input || !S.settingsDraft) return;
  const raw = input.value.trim();
  const cleaned = cleanHomePageInput(raw);
  if (raw && !cleaned) return;
  if ((S.settingsDraft.browserHomePage || '') === cleaned) return;
  S.settingsDraft = { ...S.settingsDraft, browserHomePage: cleaned };
  S.settingsPreview = { ...S.settingsDraft };
  syncSettingsUI();
}

async function saveBrowserHomeFromSettings() {
  const input = $('#setBrowserHome');
  const raw = String(input?.value || '').trim();
  const cleaned = cleanHomePageInput(raw);
  if (raw && !cleaned) {
    toast('Enter a valid home page like https://example.com, or leave it empty for the built-in start page.', true);
    return;
  }
  if (input) input.value = cleaned;
  if (S.settingsDraft && (S.settingsDraft.browserHomePage || '') !== cleaned) {
    S.settingsDraft = { ...S.settingsDraft, browserHomePage: cleaned };
    S.settingsPreview = { ...S.settingsDraft };
  }
  if (!isSettingsDirty()) {
    syncSettingsUI();
    toast('Home page saved');
    return;
  }
  await saveSettings();
}

/* ---------- Usage ---------- */

function formatUsageTokens(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  if (v >= 1_000_000) return `${Number((v / 1_000_000).toFixed(2))}M`;
  if (v >= 1_000) return `${Number((v / 1_000).toFixed(1))}K`;
  return v.toLocaleString();
}

function usageDayLabel(dateKey) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || ''));
  if (!m) return '';
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function usageResetLabel(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (
    d.getUTCFullYear() === now.getUTCFullYear() &&
    d.getUTCMonth() === now.getUTCMonth() &&
    d.getUTCDate() === now.getUTCDate()
  ) {
    return `Resets ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
  }
  return `Resets ${d.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
}

function usageProviderLabel(provider) {
  const id = String(provider || '').toLowerCase();
  if (id === 'noru') return 'Abacus.AI';
  if (id === 'ollama') return 'Ollama';
  const p = S.api?.providers?.find((x) => x.id === id);
  return p?.label || provider || 'Unknown';
}

function usageModelName(entry) {
  const model = String(entry?.model || '');
  const label = String(entry?.label || '');
  const info =
    NOVA_MODEL_INFO[model] ||
    NOVA_MODEL_INFO[label] ||
    NOVA_LOCAL_MODEL_INFO[model] ||
    NOVA_LOCAL_MODEL_INFO[label];
  if (info?.label) return info.label;
  return shortModelName(model || label);
}

function usagePlanLabel(u) {
  const c = u?.credits || {};
  if (c.unlimited === true || u?.unlimited === true) return 'Unlimited';
  const plan = String(c.plan || u?.plan || 'free').toLowerCase();
  if (plan === 'business') return 'Business';
  if (plan === 'plus') return 'Plus';
  return 'Free';
}

async function loadSettingsUsage() {
  if (S.settingsUsageLoading) return;
  S.settingsUsageLoading = true;
  S.settingsUsageError = '';
  renderSettingsUsage();
  try {
    S.settingsUsage = await api('/api/usage');
  } catch (err) {
    S.settingsUsageError = err.message || 'Could not load usage';
  } finally {
    S.settingsUsageLoading = false;
    if (S.overlay === 'settings') renderSettingsUsage();
  }
}

async function refreshSettingsUsage() {
  if (S.settingsUsageLoading || S.settingsUsageRefreshing) return;
  S.settingsUsageRefreshing = true;
  S.settingsUsageError = '';
  renderSettingsUsage();
  try {
    const res = await api('/api/usage/refresh', { method: 'POST' });
    if (res && res.credits) S.settingsUsage = res;
    else S.settingsUsage = await api('/api/usage');
    toast('Usage refreshed');
  } catch (err) {
    S.settingsUsageError = err.message || 'Could not refresh usage';
    toast(S.settingsUsageError, true);
  } finally {
    S.settingsUsageRefreshing = false;
    if (S.overlay === 'settings') renderSettingsUsage();
  }
}

function renderSettingsUsage() {
  if (S.overlay !== 'settings') return;
  const refreshBtn = $('#setUsageRefresh');
  if (refreshBtn) {
    refreshBtn.disabled = S.settingsUsageLoading || S.settingsUsageRefreshing;
    refreshBtn.textContent = S.settingsUsageRefreshing ? 'Refreshing…' : 'Refresh';
  }
  const body = $('#setUsageBody');
  if (!body) return;
  if (S.settingsUsageLoading && !S.settingsUsage) {
    body.innerHTML =
      '<div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Loading usage…</span></div>';
    return;
  }
  const u = S.settingsUsage;
  if (!u) {
    body.innerHTML = `<div class="nru-card nru-usage-error"><b>Usage unavailable</b><span>${esc(S.settingsUsageError || 'Could not load usage data.')}</span><button type="button" class="btn sm" data-usage-retry>Try again</button></div>`;
    return;
  }
  const c = u.credits || {};
  const a = u.activity || {};
  const days = Array.isArray(a.days) ? a.days : [];
  const totals = a.totals || { requests: 0, tokens: 0 };
  const today = a.today || { requests: 0, tokens: 0 };
  const unlimited = c.unlimited === true || u.unlimited === true;
  const planLabel = usagePlanLabel(u);
  const used = Math.max(0, Number(c.used) || 0);
  const limit = c.limit == null ? null : Math.max(0, Number(c.limit) || 0);
  const remaining = c.remaining == null ? null : Math.max(0, Number(c.remaining) || 0);
  const pct = unlimited ? 100 : limit ? Math.min(100, Math.max(0, (used / limit) * 100)) : 0;
  const trackCls = unlimited ? ' unlimited' : pct >= 100 ? ' full' : pct >= 80 ? ' high' : '';
  const showUpgrade = !unlimited && planLabel !== 'Business';
  const planClass = planLabel.toLowerCase();
  const resetText = unlimited ? 'Never resets' : usageResetLabel(c.resetsAt) || 'Resets midnight UTC';
  const leftText = unlimited
    ? `No daily cap · ${used.toLocaleString()} used today`
    : `${formatUsageTokens(remaining ?? 0)} left`;
  const notes = [];
  if (c.owner || u.owner) notes.push('Owner account — hosted tokens are unlimited.');
  if (u.online === false) notes.push("Nova Cloud is offline — showing today's local usage ledger.");

  const creditsCard = `<div class="nru-card nru-usage-card">
    <div class="nru-credit-top">
      <span class="nru-card-label">Credits</span>
      <span class="nru-badges">
        <span class="nru-badge${unlimited ? ' is-unlimited' : ` plan-${esc(planClass)}`}">${esc(planLabel)}</span>
        ${showUpgrade ? '<button type="button" class="nru-btn-primary nru-btn-sm" id="setUsageUpgrade">Upgrade</button>' : ''}
      </span>
    </div>
    <div class="nru-credit-value-row">
      <span class="nru-credit-value">${unlimited ? '&infin;' : esc(used.toLocaleString())}</span>
      <span class="nru-credit-sub">${unlimited ? 'unlimited hosted tokens used today' : `of ${esc((limit ?? 0).toLocaleString())} tokens used today`}</span>
    </div>
    <div class="nru-usage-track${trackCls}"><i style="width:${unlimited ? 100 : pct.toFixed(1)}%"></i></div>
    <div class="nru-credit-bottom">
      <span>${esc(leftText)}</span>
      <span>${esc(resetText)}</span>
    </div>
    ${notes.map((n) => `<div class="nru-credit-extra">${esc(n)}</div>`).join('')}
  </div>`;

  const reqPeak = Math.max(
    1,
    Number(a.peak) || 0,
    ...days.map((d) => Math.max(0, Number(d.requests) || 0)),
  );
  const bars = days
    .map((d) => {
      const req = Math.max(0, Number(d.requests) || 0);
      const tokens = Math.max(0, Number(d.tokens) || 0);
      const h = req > 0 ? Math.max(5, Math.round((req / reqPeak) * 100)) : 0;
      const label = usageDayLabel(d.date) || d.date || '';
      const tip = `${label}: ${req.toLocaleString()} request${req === 1 ? '' : 's'} · ${formatUsageTokens(tokens)} tokens`;
      return `<span class="nru-bar${req > 0 ? ' has' : ''}" style="height:${h}%" title="${esc(tip)}"></span>`;
    })
    .join('');
  const firstDay = days.length ? usageDayLabel(days[0].date) : '';
  const midDay =
    days.length > 2 ? usageDayLabel(days[Math.floor(days.length / 2) - 1].date) : '';
  const activityCard = `<div class="nru-card nru-usage-card">
    <div class="nru-card-head-row"><b>Activity</b><span class="nru-muted">Last 30 days</span></div>
    <div class="nru-stats">
      <div><span class="nru-stat-label">Requests</span><b class="nru-stat-value">${Number(totals.requests || 0).toLocaleString()}</b></div>
      <div><span class="nru-stat-label">Tokens</span><b class="nru-stat-value">${esc(formatUsageTokens(totals.tokens))}</b></div>
      <div><span class="nru-stat-label">Today</span><b class="nru-stat-value">${Number(today.requests || 0).toLocaleString()}</b></div>
    </div>
    <div class="nru-chart">
      <div class="nru-peak">Peak ${Number(a.peak || 0).toLocaleString()}</div>
      <div class="nru-bars" role="img" aria-label="Requests per day over the last 30 days">${bars}</div>
      <div class="nru-axis"><span>${esc(firstDay)}</span><span>${esc(midDay)}</span><span>Today</span></div>
    </div>
  </div>`;

  const models = Array.isArray(u.byModel) ? u.byModel : [];
  const maxModelTok = Math.max(1, ...models.map((m) => Math.max(0, Number(m.tokens) || 0)));
  const modelRows = models
    .map((m) => {
      const tokens = Math.max(0, Number(m.tokens) || 0);
      const req = Math.max(0, Number(m.requests) || 0);
      const w = tokens > 0 ? Math.max(3, Math.round((tokens / maxModelTok) * 100)) : 0;
      return `<div class="nru-model-row">
        <div class="nru-model-top">
          <span class="nru-model-name"><b>${esc(usageModelName(m))}</b><span class="nru-model-provider">${esc(usageProviderLabel(m.provider))}</span></span>
          <span class="nru-model-meta">${req.toLocaleString()} request${req === 1 ? '' : 's'} · ${esc(formatUsageTokens(tokens))} tokens</span>
        </div>
        <div class="nru-model-track"><i style="width:${w}%"></i></div>
      </div>`;
    })
    .join('');
  const modelCard = `<div class="nru-card nru-usage-card">
    <div class="nru-card-head-row"><b>By model</b><span class="nru-muted">Last 30 days</span></div>
    ${modelRows || '<div class="nru-empty nru-empty-flush">No model usage in the last 30 days yet.</div>'}
  </div>`;

  body.innerHTML = `${S.settingsUsageError ? `<div class="nru-inline-err nru-usage-err" role="alert">${esc(S.settingsUsageError)}</div>` : ''}${creditsCard}${activityCard}${modelCard}`;
}

/* ---------------- Settings → MCP servers (early access) ---------------- */

function parseMcpLines(text, sep) {
  const out = {};
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const i = line.indexOf(sep);
    if (i <= 0) continue;
    const k = line.slice(0, i).trim();
    const v = line.slice(i + sep.length).trim();
    if (k) out[k] = v;
  }
  return out;
}

/** Split a command line into argv, respecting "double" and 'single' quotes. */
function parseMcpCommandLine(text) {
  const tokens = [];
  const s = String(text || '');
  let cur = '';
  let quote = '';
  let has = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      if (ch === quote) {
        quote = '';
        continue;
      }
      if (quote === '"' && ch === '\\' && s[i + 1] === '"') {
        cur += '"';
        i++;
        continue;
      }
      cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      if (has || cur) {
        tokens.push(cur);
        cur = '';
        has = false;
      }
    } else {
      cur += ch;
    }
  }
  if (has || cur) tokens.push(cur);
  return tokens;
}

function mcpServerCard(s) {
  const busy = S.settingsMcpBusy === s.id;
  const statusLabel = s.connected
    ? 'Connected'
    : s.status === 'connecting'
      ? 'Connecting…'
      : s.status === 'error'
        ? 'Failed'
        : s.enabled === false
          ? 'Disabled'
          : 'Not started';
  const statusCls = s.connected ? 'on' : s.status === 'error' ? 'err' : '';
  const target = s.transport === 'http' ? s.url : [s.command, ...(s.args || [])].join(' ');
  const tools = Array.isArray(s.tools) ? s.tools : [];
  const toolNames = tools.slice(0, 12).map((t) => `<code>${esc(t.name)}</code>`).join('');
  return `
    <div class="mcp-card ${s.enabled === false ? 'off' : ''}" data-mcp-id="${esc(s.id)}">
      <div class="mcp-card-head">
        <div class="mcp-card-title">
          <b>${esc(s.name)}</b>
          <span class="mcp-transport">${s.transport === 'http' ? 'HTTP' : 'Local'}</span>
          <span class="nru-pill ${statusCls}">${esc(statusLabel)}</span>
          ${tools.length ? `<span class="mcp-tool-count">${tools.length} tool${tools.length === 1 ? '' : 's'}</span>` : ''}
        </div>
        <div class="mcp-card-actions">
          <button type="button" class="btn sm" data-mcp-action="test" ${busy ? 'disabled' : ''}>${busy ? 'Testing…' : 'Test'}</button>
          <button type="button" class="btn sm" data-mcp-action="toggle" ${busy ? 'disabled' : ''}>${s.enabled === false ? 'Enable' : 'Disable'}</button>
          <button type="button" class="btn sm danger" data-mcp-action="delete" ${busy ? 'disabled' : ''}>Delete</button>
        </div>
      </div>
      <div class="mcp-card-target"><code>${esc(target)}</code></div>
      ${s.error ? `<div class="mcp-card-err" role="alert">${esc(s.error)}</div>` : ''}
      ${toolNames ? `<div class="mcp-card-tools">${toolNames}${tools.length > 12 ? `<span class="mcp-more">+${tools.length - 12} more</span>` : ''}</div>` : ''}
    </div>`;
}

function renderSettingsMcp() {
  if (S.overlay !== 'settings') return;
  const list = $('#settingsMcpList');
  if (!list) return;
  if (S.settingsMcpLoading && !S.settingsMcp) {
    list.innerHTML =
      '<div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Loading MCP servers…</span></div>';
    return;
  }
  if (!S.settingsMcp) {
    list.innerHTML = `<div class="nru-card nru-usage-error"><b>MCP servers unavailable</b><span>${esc(S.settingsMcpError || 'Could not load MCP servers.')}</span><button type="button" class="btn sm" data-mcp-retry>Try again</button></div>`;
    return;
  }
  const servers = Array.isArray(S.settingsMcp.servers) ? S.settingsMcp.servers : [];
  list.innerHTML = `${S.settingsMcpError ? `<div class="nru-inline-err" role="alert">${esc(S.settingsMcpError)}</div>` : ''}${
    servers.length
      ? servers.map(mcpServerCard).join('')
      : '<div class="nru-card mcp-empty"><b>No MCP servers yet</b><span>Click Add MCP server to connect a local command or a web address. Its tools show up for bots as soon as it connects.</span></div>'
  }`;
}

async function loadSettingsMcp() {
  if (S.settingsMcpLoading) return;
  S.settingsMcpLoading = true;
  S.settingsMcpError = '';
  renderSettingsMcp();
  try {
    S.settingsMcp = await api('/api/mcp');
  } catch (err) {
    S.settingsMcpError = err.message || 'Could not load MCP servers';
  } finally {
    S.settingsMcpLoading = false;
    if (S.overlay === 'settings') renderSettingsMcp();
  }
}

function mcpDialogMarkup() {
  return `
    <div class="mcp-dialog-back" data-mcp-dialog-back></div>
    <div class="mcp-dialog" role="dialog" aria-modal="true" aria-labelledby="mcpDialogTitle">
      <button type="button" class="mcp-dialog-x" data-mcp-dialog-close aria-label="Close">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
      <h3 id="mcpDialogTitle">Add MCP server</h3>
      <label class="mcp-dlabel" for="mcpName">Name</label>
      <input class="mcp-dinput" type="text" id="mcpName" placeholder="my-server" autocomplete="off" spellcheck="false" />
      <div class="mcp-mode" role="tablist" aria-label="Connection type">
        <button type="button" class="mcp-mode-opt sel" data-mcp-mode="stdio" role="tab" aria-selected="true">Runs on this computer</button>
        <button type="button" class="mcp-mode-opt" data-mcp-mode="http" role="tab" aria-selected="false">Web address</button>
      </div>
      <div data-mcp-fields="stdio">
        <label class="mcp-dlabel" for="mcpCommand">Command</label>
        <input class="mcp-dinput" type="text" id="mcpCommand" placeholder='program --option "value with spaces"' autocomplete="off" spellcheck="false" />
        <label class="mcp-dlabel" for="mcpEnv">Environment variables (optional)</label>
        <textarea class="mcp-dinput mcp-darea" id="mcpEnv" rows="4" placeholder="NAME=value, one per line" spellcheck="false"></textarea>
      </div>
      <div data-mcp-fields="http" hidden>
        <label class="mcp-dlabel" for="mcpUrl">Web address</label>
        <input class="mcp-dinput" type="url" id="mcpUrl" placeholder="https://example.com/mcp" autocomplete="off" spellcheck="false" />
        <label class="mcp-dlabel" for="mcpHeaders">Headers (optional)</label>
        <textarea class="mcp-dinput mcp-darea" id="mcpHeaders" rows="3" placeholder="Authorization: Bearer …" spellcheck="false"></textarea>
      </div>
      <p class="mcp-dialog-note">An MCP server runs with your account's access, and the model can use its tools. Only add servers you trust.</p>
      <div class="mcp-dialog-foot">
        <button type="button" class="btn" data-mcp-dialog-close>Cancel</button>
        <button type="button" class="btn primary" id="mcpSave" disabled>Save</button>
      </div>
    </div>`;
}

function mcpDialogMode() {
  return document.querySelector('#mcpDialogHost [data-mcp-mode].sel')?.dataset.mcpMode === 'http' ? 'http' : 'stdio';
}

function syncMcpDialog() {
  const host = $('#mcpDialogHost');
  if (!host || !host.firstElementChild) return;
  const mode = mcpDialogMode();
  $$('#mcpDialogHost [data-mcp-fields]').forEach((el) => {
    el.hidden = el.dataset.mcpFields !== mode;
  });
  $$('#mcpDialogHost [data-mcp-mode]').forEach((el) => {
    const on = el.dataset.mcpMode === mode;
    el.classList.toggle('sel', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const name = $('#mcpName')?.value.trim() || '';
  const target = mode === 'http' ? $('#mcpUrl')?.value.trim() || '' : $('#mcpCommand')?.value.trim() || '';
  const save = $('#mcpSave');
  if (save) {
    const busy = S.settingsMcpBusy === '__add';
    save.disabled = busy || !name || !target;
    save.textContent = busy ? 'Saving…' : 'Save';
  }
}

function openMcpDialog() {
  const host = $('#mcpDialogHost');
  if (!host) return;
  // Mount on <body> so no transformed settings ancestor constrains the dialog.
  if (host.parentElement !== document.body) document.body.appendChild(host);
  host.innerHTML = mcpDialogMarkup();
  host.classList.add('open');
  syncMcpDialog();
  setTimeout(() => $('#mcpName')?.focus(), 30);
}

function closeMcpDialog() {
  const host = $('#mcpDialogHost');
  if (!host) return;
  host.classList.remove('open');
  host.innerHTML = '';
}

async function addMcpServerFromSettings() {
  if (S.settingsMcpBusy) return;
  const mode = mcpDialogMode();
  const name = $('#mcpName')?.value.trim() || '';
  const body = { name, transport: mode, enabled: true };
  if (!name) return toast('Give the server a name', true);
  if (mode === 'http') {
    body.url = $('#mcpUrl')?.value.trim() || '';
    body.headers = parseMcpLines($('#mcpHeaders')?.value, ':');
    if (!body.url) return toast('Enter the web address', true);
  } else {
    const parts = parseMcpCommandLine($('#mcpCommand')?.value);
    body.command = parts[0] || '';
    body.args = parts.slice(1);
    body.env = parseMcpLines($('#mcpEnv')?.value, '=');
    if (!body.command) return toast('Enter the command to run', true);
  }
  S.settingsMcpBusy = '__add';
  S.settingsMcpError = '';
  syncMcpDialog();
  renderSettingsMcp();
  try {
    S.settingsMcp = await api('/api/mcp', { method: 'POST', body });
    closeMcpDialog();
    toast('MCP server added');
  } catch (err) {
    S.settingsMcpError = err.message || 'Could not add MCP server';
    toast(S.settingsMcpError, true);
  } finally {
    S.settingsMcpBusy = '';
    syncMcpDialog();
    if (S.overlay === 'settings') renderSettingsMcp();
  }
}

async function mcpServerAction(action, id) {
  if (S.settingsMcpBusy) return;
  const server = (S.settingsMcp?.servers || []).find((s) => s.id === id);
  if (!server) return;
  if (action === 'delete' && !window.confirm(`Delete MCP server "${server.name}"?`)) return;
  S.settingsMcpBusy = id;
  S.settingsMcpError = '';
  renderSettingsMcp();
  try {
    if (action === 'test') {
      S.settingsMcp = await api(`/api/mcp/${encodeURIComponent(id)}/test`, { method: 'POST' });
      const updated = (S.settingsMcp.servers || []).find((s) => s.id === id);
      toast(updated?.connected ? `${server.name} connected` : `${server.name} failed`);
    } else if (action === 'toggle') {
      S.settingsMcp = await api('/api/mcp', {
        method: 'POST',
        body: { ...server, enabled: server.enabled === false },
      });
      toast(server.enabled === false ? `${server.name} enabled` : `${server.name} disabled`);
    } else if (action === 'delete') {
      S.settingsMcp = await api(`/api/mcp/${encodeURIComponent(id)}`, { method: 'DELETE' });
      toast(`${server.name} deleted`);
    }
  } catch (err) {
    S.settingsMcpError = err.message || 'MCP request failed';
    toast(S.settingsMcpError, true);
  } finally {
    S.settingsMcpBusy = '';
    if (S.overlay === 'settings') renderSettingsMcp();
  }
}

/* ---------- Phone & tablet (PWA) ---------- */

function formatPhoneCode(code) {
  const n = String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  return n.length > 5 ? `${n.slice(0, 5)}-${n.slice(5)}` : n;
}

function phoneQrSvg(url) {
  if (!url || typeof window.qrcode !== 'function') return '';
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch {
    return '';
  }
}

function copyTextToClipboard(text, okMessage) {
  const value = String(text ?? '');
  if (!value) return;
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, value.length);
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) toast(okMessage);
      else toast('Could not copy - select it and copy manually', true);
    } catch {
      toast('Could not copy - select it and copy manually', true);
    }
  };
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(value).then(
      () => toast(okMessage),
      fallback,
    );
  } else {
    fallback();
  }
}

function renderSettingsPhone() {
  if (S.overlay !== 'settings') return;
  const body = $('#settingsPhoneBody');
  if (!body) return;
  if (S.settingsPhoneDesktopOnly) {
    body.innerHTML = `
      <div class="info-card phone-managed">
        <div class="ic-title">${SET_ICONS.phone}<span>Managed on your computer</span></div>
        <div class="set-hint" style="margin-top:0">Phone access is turned on and off from the computer running Nova. Open <b>Nova &rarr; Settings &rarr; Phone &amp; tablet</b> on your computer to see the QR code, pairing code and paired devices.</div>
      </div>
      <div class="set-callout">
        <b>You're using Nova on a paired device.</b> Chats and settings on this screen work normally from your phone.
      </div>`;
    return;
  }
  if (S.settingsPhoneLoading && !S.settingsPhone) {
    body.innerHTML =
      '<div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Checking phone access.</span></div>';
    return;
  }
  if (S.settingsPhoneError && !S.settingsPhone) {
    body.innerHTML = `<div class="nru-card nru-usage-error"><b>Phone access unavailable</b><span>${esc(S.settingsPhoneError)}</span><button type="button" class="btn sm" data-phone-retry>Try again</button></div>`;
    return;
  }
  const st = S.settingsPhone;
  if (!st) return;
  const busy = S.settingsPhoneBusy;
  const err = S.settingsPhoneError
    ? `<div class="nru-inline-err phone-err" role="alert">${esc(S.settingsPhoneError)}</div>`
    : '';

  if (!st.enabled || !st.running) {
    const runningNote =
      st.enabled && !st.running
        ? `<div class="nru-inline-err phone-err" role="alert">Phone access is on but could not start${st.error ? `: ${esc(st.error)}` : '.'} Try again, or allow Nova through your firewall.</div>`
        : '';
    body.innerHTML = `
      ${runningNote}
      ${err}
      <div class="phone-hero">
        <div class="phone-hero-ic" aria-hidden="true">${SET_ICONS.phone}</div>
        <div class="phone-hero-text">
          <b>Nova on your phone</b>
          <span>Turn on phone access to get a QR code, a private link and a pairing code for your iPhone, iPad or Android phone on the same Wi-Fi. Pair once, then add Nova to your Home Screen and it opens like an app.</span>
        </div>
        <button type="button" class="btn primary" data-phone-action="enable" ${busy ? 'disabled' : ''}>${busy === 'enable' ? 'Turning on&hellip;' : st.enabled ? 'Try again' : 'Turn on phone access'}</button>
      </div>
      <div class="phone-feats">
        <div class="phone-feat">${SET_ICONS.chat}<b>Chat with bots</b><span>Solo chats, groups and routines, with your bots and history in sync.</span></div>
        <div class="phone-feat">${SET_ICONS.appearance}<b>Settings</b><span>Change the model, appearance, usage and more from your phone.</span></div>
      </div>
      <div class="set-callout">
        <b>Good to know.</b> Your phone connects directly to this computer over your home Wi-Fi - nothing goes through the internet. Keep Nova running and your computer awake while you use your phone. Only pair devices you trust: a paired device can control Nova.
      </div>`;
    return;
  }

  const code = formatPhoneCode(st.code);
  const qr = phoneQrSvg(st.pairUrl || st.url);
  const sessions = Array.isArray(st.sessions) ? st.sessions : [];
  const urls = Array.isArray(st.urls) ? st.urls : [];
  const alts = urls.slice(1).filter((u) => u.url);
  body.innerHTML = `
    ${err}
    <div class="phone-status-row">
      <span class="nru-pill on">On</span>
      <span class="phone-status-text">${st.running ? `Ready on port ${esc(String(st.port || ''))} - waiting for your phone` : 'Not running'}</span>
      <button type="button" class="nru-btn-ghost" data-phone-action="disable" ${busy ? 'disabled' : ''}>${busy === 'disable' ? 'Turning off&hellip;' : 'Turn off'}</button>
    </div>
    <div class="phone-grid">
      <div class="phone-qr-card">
        <div class="phone-qr" aria-label="QR code to pair your phone">${qr || '<span class="phone-qr-missing">QR code unavailable - open the web address below on your phone.</span>'}</div>
        <div class="phone-qr-cap"><b>Scan with your phone's Camera</b><span>Opens Nova and pairs the device automatically.</span></div>
      </div>
      <div class="phone-pair-col">
        <div class="phone-field">
          <label>Web address</label>
          <div class="phone-copy-row">
            <code class="phone-value" id="phoneUrl">${esc(st.url)}</code>
            <button type="button" class="btn sm" data-phone-copy="url">Copy</button>
          </div>
          <span class="phone-hint">Your phone must be on the same Wi-Fi as this computer.</span>
        </div>
        <div class="phone-field">
          <label>Pairing code</label>
          <div class="phone-copy-row">
            <code class="phone-value phone-code" id="phoneCode">${esc(code)}</code>
            <button type="button" class="btn sm" data-phone-copy="code">Copy</button>
          </div>
          <span class="phone-hint">If you can't scan the QR code, open the web address and type this code.</span>
        </div>
        <div class="phone-actions">
          <button type="button" class="btn sm" data-phone-action="rotate" ${busy ? 'disabled' : ''}>${busy === 'rotate' ? 'Creating&hellip;' : 'New pairing code'}</button>
          <span class="phone-hint">A new code signs out every paired device.</span>
        </div>
      </div>
    </div>
    ${
      alts.length
        ? `<div class="phone-alt"><span class="phone-alt-label">Other addresses on this computer</span>${alts
            .map(
              (u) =>
                `<button type="button" class="phone-alt-item" data-phone-copy="alt" data-phone-url="${esc(u.url)}"><code>${esc(u.url)}</code><span>${esc(u.name || '')}</span></button>`,
            )
            .join('')}</div>`
        : ''
    }
    <div class="phone-steps">
      <b>Add Nova to your Home Screen</b>
      <ol>
        <li><b>iPhone &amp; iPad:</b> scan the QR code with the Camera app, open the page in <b>Safari</b>, tap <b>Share</b>, then <b>Add to Home Screen</b>.</li>
        <li><b>Android:</b> scan the QR code, open it in <b>Chrome</b>, tap the <b>menu</b>, then <b>Add to Home screen</b> or <b>Install app</b>.</li>
        <li>Launch <b>Nova</b> from your Home Screen. The device stays paired until you revoke it or turn off phone access.</li>
      </ol>
    </div>
    <div class="phone-devices">
      <div class="phone-devices-head"><b>Paired devices</b><span>${sessions.length} of 10</span></div>
      ${
        sessions.length
          ? sessions
              .map(
                (s) => `
        <div class="phone-device" data-phone-session="${esc(s.id)}">
          <span class="phone-device-ic" aria-hidden="true">${SET_ICONS.phone}</span>
          <div class="phone-device-text">
            <b>${esc(s.name || 'Phone')}</b>
            <span>Paired ${esc(timeAgo(s.createdAt))} &middot; Last seen ${esc(timeAgo(s.lastSeenAt))}</span>
          </div>
          <button type="button" class="btn sm" data-phone-action="revoke" data-phone-id="${esc(s.id)}" ${busy ? 'disabled' : ''}>Revoke</button>
        </div>`,
              )
              .join('')
          : '<div class="phone-empty">No devices paired yet. Scan the QR code or open the web address on your phone to pair it.</div>'
      }
    </div>
    <div class="set-callout">
      <b>Can't connect?</b> Make sure your phone is on the same Wi-Fi as this computer, then allow Nova on <b>private networks</b> in your firewall (Windows Security &rarr; Allow an app through firewall, or macOS Firewall options). Your computer must stay on with Nova running.
    </div>`;
}

async function loadSettingsPhone() {
  if (document.documentElement.dataset.mobile === '1') {
    S.settingsPhoneDesktopOnly = true;
    S.settingsPhone = null;
    S.settingsPhoneError = '';
    S.settingsPhoneLoading = false;
    renderSettingsPhone();
    return;
  }
  S.settingsPhoneDesktopOnly = false;
  if (S.settingsPhoneLoading) return;
  S.settingsPhoneLoading = true;
  S.settingsPhoneError = '';
  renderSettingsPhone();
  try {
    S.settingsPhone = await api('/api/mobile');
  } catch (err) {
    S.settingsPhoneError = err.message || 'Could not load phone access';
  } finally {
    S.settingsPhoneLoading = false;
    if (S.overlay === 'settings') renderSettingsPhone();
  }
}

async function phoneAction(action, id = '') {
  if (S.settingsPhoneBusy) return;
  S.settingsPhoneBusy = action;
  S.settingsPhoneError = '';
  renderSettingsPhone();
  try {
    let st = null;
    if (action === 'enable') st = await api('/api/mobile/enable', { method: 'POST' });
    else if (action === 'disable') st = await api('/api/mobile/disable', { method: 'POST' });
    else if (action === 'rotate') st = await api('/api/mobile/rotate', { method: 'POST' });
    else if (action === 'revoke') st = await api(`/api/mobile/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (st) S.settingsPhone = st;
    if (action === 'enable') toast('Phone access is on - scan the QR code with your phone');
    else if (action === 'disable') toast('Phone access turned off');
    else if (action === 'rotate') toast('New pairing code created - paired devices were signed out');
    else if (action === 'revoke') toast('Device removed');
  } catch (err) {
    S.settingsPhoneError = err.message || 'Something went wrong';
    toast(S.settingsPhoneError, true);
  } finally {
    S.settingsPhoneBusy = '';
    if (S.overlay === 'settings') renderSettingsPhone();
  }
}

/* ---------- Obsidian ---------- */

async function loadSettingsObsidian() {
  if (S.settingsObsidianLoading) return;
  S.settingsObsidianLoading = true;
  S.settingsObsidianError = '';
  renderSettingsObsidian();
  try {
    S.settingsObsidian = await api('/api/obsidian');
  } catch (err) {
    S.settingsObsidianError = err.message || 'Could not check Obsidian';
  } finally {
    S.settingsObsidianLoading = false;
    if (S.overlay === 'settings') renderSettingsObsidian();
  }
}

function renderSettingsObsidian() {
  if (S.overlay !== 'settings') return;
  const body = $('#settingsObsidianBody');
  if (!body) return;
  if (S.settingsObsidianLoading && !S.settingsObsidian) {
    body.innerHTML =
      '<div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Checking Obsidian and your vaults&hellip;</span></div>';
    return;
  }
  if (S.settingsObsidianError && !S.settingsObsidian) {
    body.innerHTML = `<div class="nru-card nru-usage-error"><b>Obsidian status unavailable</b><span>${esc(S.settingsObsidianError)}</span><button type="button" class="btn sm" data-obsidian-retry>Try again</button></div>`;
    return;
  }
  const o = S.settingsObsidian;
  if (!o) return;
  // Keep whatever the user already typed in the "New vault" box across renders.
  const typedName = body.querySelector('#setObsidianVaultName')?.value || '';
  const busy = S.settingsObsidianBusy;
  const installed = Boolean(o.installed);
  const activePath = o.activeVault || '';
  const vaults = Array.isArray(o.vaults) ? o.vaults : [];
  const err = S.settingsObsidianError
    ? `<div class="nru-inline-err obs-err" role="alert">${esc(S.settingsObsidianError)}</div>`
    : '';
  const activeLabel = activePath
    ? o.activeVaultName || activePath.split(/[\\/]/).filter(Boolean).pop() || activePath
    : 'None selected';
  const rows = vaults.length
    ? vaults
        .map((v) => {
          const isActive = Boolean(activePath && v.path === activePath) || Boolean(v.active);
          const missing = v.exists === false;
          const actions = [];
          if (!missing && !isActive) {
            actions.push(
              `<button type="button" class="btn sm" data-obsidian-action="select" data-obsidian-vault="${esc(v.path)}" ${busy ? 'disabled' : ''}>${busy === 'select' ? 'Using&hellip;' : 'Use'}</button>`,
            );
          }
          if (!missing) {
            actions.push(
              `<button type="button" class="btn sm" data-obsidian-action="open" data-obsidian-vault="${esc(v.path)}" ${busy || !installed ? 'disabled' : ''} title="${installed ? 'Open this vault in Obsidian' : 'Install Obsidian first'}">${busy === 'open' ? 'Opening&hellip;' : 'Open in Obsidian'}</button>`,
            );
          }
          return `
        <div class="obs-vault${isActive ? ' active' : ''}${missing ? ' missing' : ''}" data-obsidian-row="${esc(v.path)}">
          <div class="obs-vault-info">
            <div class="obs-vault-name"><b>${esc(v.name || 'Vault')}</b>${isActive ? '<span class="nru-pill on">Active</span>' : ''}${missing ? '<span class="nru-pill">Folder missing</span>' : ''}</div>
            <div class="obs-vault-path" title="${esc(v.path)}">${esc(v.path)}</div>
          </div>
          ${actions.length ? `<div class="nru-row-actions">${actions.join('')}</div>` : ''}
        </div>`;
        })
        .join('')
    : '<div class="nru-empty">No Obsidian vaults found on this computer yet. Create one below and your bots can start using it right away.</div>';

  body.innerHTML = `
    ${err}
    <div class="nru-card obs-status">
      <div class="nru-row">
        <div class="obs-status-text">
          <div class="nru-row-label">Obsidian app</div>
          <span class="obs-status-sub">${installed ? esc(o.exePath || 'Installed') : 'Not installed - bots can still use the built-in Nova Notes until you install it.'}</span>
        </div>
        <div class="nru-row-actions">
          <span class="nru-pill${installed ? ' on' : ''}">${installed ? 'Installed' : 'Not installed'}</span>
          ${installed ? '' : `<button type="button" class="nru-btn-primary nru-btn-sm" data-obsidian-action="install" ${busy ? 'disabled' : ''}>${busy === 'install' ? 'Installing&hellip;' : 'Install Obsidian'}</button>`}
        </div>
      </div>
      <div class="nru-row">
        <div class="nru-row-label">Active vault</div>
        <div class="nru-row-actions"><span class="nru-pill${activePath ? ' on' : ''}">${esc(activeLabel)}</span></div>
      </div>
    </div>
    <div class="set-section">
      <div class="set-label">Your vaults</div>
      <div class="nru-card obs-list">${rows}</div>
      <div class="set-hint">Every bot automatically reads, searches and writes notes in the active vault. Use picks a different vault; Open in Obsidian launches the app on it.</div>
    </div>
    <div class="set-section">
      <div class="set-label">New vault</div>
      <div class="nru-card obs-create">
        <div class="nru-card-head">
          <b>Make a vault for your bots</b>
          <p>Creates a folder with a welcome note and connects it to Obsidian. It lands in Documents/Obsidian and becomes the active vault.</p>
        </div>
        <div class="obs-create-row">
          <input type="text" id="setObsidianVaultName" placeholder="Vault name, e.g. Second Brain" value="${esc(typedName)}" spellcheck="false" autocomplete="off" aria-label="New vault name" />
          <button type="button" class="nru-btn-primary" data-obsidian-action="create" ${busy ? 'disabled' : ''}>${busy === 'create' ? 'Creating&hellip;' : 'Create vault'}</button>
        </div>
      </div>
    </div>
    <div class="set-callout">
      <b>No setup needed in chat.</b> Ask any bot to &ldquo;write a note about &hellip;&rdquo;, &ldquo;search my notes for &hellip;&rdquo; or &ldquo;add this to my daily note&rdquo; and it connects to the active vault on its own. Your notes stay in your vault folder on this computer.
    </div>`;
}

async function obsidianAction(action, vault = '') {
  if (S.settingsObsidianBusy) return;
  let body = {};
  if (action === 'select') body = { vault };
  else if (action === 'open') body = vault ? { vault } : {};
  else if (action === 'create') {
    const name = ($('#setObsidianVaultName')?.value || '').trim();
    if (!name) {
      toast('Type a name for the new vault', true);
      $('#setObsidianVaultName')?.focus();
      return;
    }
    body = { name };
  } else if (action !== 'install') {
    return;
  }
  S.settingsObsidianBusy = action;
  S.settingsObsidianError = '';
  renderSettingsObsidian();
  try {
    const res = await api(`/api/obsidian/${action}`, { method: 'POST', body });
    S.settingsObsidian = res;
    if (action === 'create') {
      const input = $('#setObsidianVaultName');
      if (input) input.value = '';
      toast(`Vault "${res.created?.name || ''}" created and selected`);
    } else if (action === 'select') {
      toast(`Active vault: ${res.selected?.name || body.vault}`);
    } else if (action === 'open') {
      toast(`Opening ${res.opened?.name || 'vault'} in Obsidian`);
    } else if (action === 'install') {
      toast(res.install?.alreadyInstalled ? 'Obsidian is already installed' : 'Obsidian installed');
    }
  } catch (err) {
    S.settingsObsidianError = err.message || 'Something went wrong';
    toast(S.settingsObsidianError, true);
  } finally {
    S.settingsObsidianBusy = '';
    if (S.overlay === 'settings') renderSettingsObsidian();
  }
}

async function openSettings(tab = 'model') {
  S.overlay = 'settings';
  document.querySelectorAll('body > #mcpDialogHost').forEach((n) => n.remove());
  const mcpOn = featureOn('mcp_servers');
  const settingsTabs = [
    ['model', 'Model', 'What powers your bots', SET_ICONS.model],
    ['appearance', 'Appearance', 'Theme, accent & layout', SET_ICONS.appearance],
    ['experience', 'Sound & companion', 'Sounds, motion & companion', SET_ICONS.spark],
    ['behavior', 'Chat & safety', 'Permissions & limits', SET_ICONS.behavior],
    ['devices', 'Devices', 'Emulators, Maestro & approvals', SET_ICONS.devices],
    ['browser', 'Browser', 'Built-in browser, Chrome & sites', SET_ICONS.browser],
    ['obsidian', 'Obsidian', 'Vault notes for every bot', SET_ICONS.obsidian],
    ['phone', 'Phone & tablet', 'Use Nova on iPhone, iPad & Android', SET_ICONS.phone],
    ...(mcpOn ? [['mcp', 'MCP servers', 'Early access · external tools', SET_ICONS.mcp]] : []),
    ['usage', 'Usage', 'Tokens, activity & models', SET_ICONS.usage],
    ['workspace', 'Workspace', 'Files, privacy & plans', SET_ICONS.workspace],
    ['keys', 'API keys', 'Providers & connections', SET_ICONS.key],
    ['plan', 'Plan & usage', 'Free, Plus Pro & Business', SET_ICONS.plan],
    ['update', 'Update Nova', 'Check & install updates', SET_ICONS.update],
    ['owner', 'Owner console', 'Rollouts & licenses', SET_ICONS.owner],
  ];
  const sections = { model: 'Preferences', devices: 'Connections', usage: 'Account & app' };
  const keywords = {
    experience: 'audio volume mute animation reduced motion mascot pet',
    appearance: 'dark light color font size density',
    behavior: 'tools approvals security permissions',
    keys: 'credentials providers tokens',
    update: 'version download install',
    phone: 'mobile pair sync',
  };
  S.settingsTab = settingsTabs.some(([id]) => id === tab) && (tab !== 'owner' || S.owner) ? tab : 'model';
  const saved = normalizeSettings(S.api.settings || {});
  S.settingsSaved = { ...saved };
  S.settingsDraft = { ...saved };
  S.settingsPreview = { ...saved };
  S.settingsModelData = null;
  S.settingsKeys = null;
  S.settingsPlan = null;
  S.settingsPlanError = '';
  S.settingsPlanLoading = false;
  if (S.settingsTab === 'owner') {
    S.ownerData = null;
    S.ownerError = null;
    S.ownerNewLicense = null;
    S.ownerLoading = false;
  }
  S.settingsSaving = false;
  if (!S.planAccess) S.planAccess = null;
  const d = S.settingsDraft;
  const snd = d.sound || normalizeSoundSettings({});
  const expSwitch = (key, on, label, desc) =>
    `<div class="nru-row exp-row">
      <span class="nru-row-label"><b>${label}</b><em>${desc}</em></span>
      <button type="button" class="nru-switch" data-exp-toggle="${key}" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="${label}"><span></span></button>
    </div>`;
  const soundRow = (key, label) => {
    const muted = key === 'master' ? snd.muted === true : snd[`${key}Muted`] === true;
    return `<div class="sound-row" data-sound-row="${key}">
      <span class="sound-row-label">${label}</span>
      <input type="range" class="sound-range" data-sound-vol="${key}" min="0" max="100" step="1" value="${Math.round((Number(snd[key]) || 0) * 100)}" aria-label="${label} volume">
      <output class="sound-out" data-sound-out="${key}">${Math.round((Number(snd[key]) || 0) * 100)}%</output>
      <button type="button" class="sound-mute${muted ? ' on' : ''}" data-sound-mute="${key}" role="switch" aria-checked="${muted ? 'true' : 'false'}" aria-label="Mute ${label}" title="Mute ${label}">${muted ? 'Muted' : 'Mute'}</button>
    </div>`;
  };

  openOverlay(
    `
    <div class="panel-head settings-head">
      <div class="settings-heading">
        <span class="settings-mark" aria-hidden="true">✦</span>
        <div>
          <h2>Settings</h2>
          <div class="settings-tagline">Manage preferences, connections and your account.</div>
        </div>
      </div>
      <input type="search" id="settingsSearch" aria-label="Search settings" autocomplete="off" placeholder="Search settings…">
      <button class="close" title="Close">esc</button>
    </div>
    <div class="settings-shell">
      <nav class="settings-nav" aria-label="Settings sections">
        ${settingsTabs
          .map(
            ([id, label, desc, icon]) => `
          ${sections[id] ? '<div class="settings-category">' + sections[id] + '</div>' : ''}
          <button type="button" aria-current="${S.settingsTab === id}" class="settings-tab ${S.settingsTab === id ? 'active' : ''}${id === 'owner' && !S.owner ? ' hidden' : ''}" data-stab="${id}">
            <span class="stab-ic" aria-hidden="true">${icon}</span>
            <span class="stab-text"><b>${label}</b><em>${desc}</em></span>
          </button>`,
          )
          .join('')}
        <span id="settingsEmpty" role="status" hidden>No matching sections</span>
      </nav>
      <div class="settings-main" id="settingsMain">
        <section class="settings-pane ${S.settingsTab === 'model' ? 'active' : ''}" data-spane="model">
          <div class="sp-head">
            <h3>Model</h3>
            <p>Pick the brain behind every bot, group, and routine. Change it here — every chat and new bot follows automatically.</p>
          </div>
          <div class="set-model-banner">
            <span class="smb-ic" aria-hidden="true">${SET_ICONS.spark}</span>
            <div class="smb-text">
              <div class="smb-label">Model for every bot</div>
              <div class="smb-value" id="settingsModelValue">${esc(modelDisplayLabel(d.defaultModel))}</div>
            </div>
            <code class="smb-id" id="settingsModelId">${esc(d.defaultModel)}</code>
          </div>
          <div class="set-section">
            <div class="set-label">Recommended</div>
            <button type="button" class="set-choice model-auto-choice" data-set-model="auto">
              <span class="sc-ic" aria-hidden="true">${SET_ICONS.spark}</span>
              <span class="sc-body">
                <span class="sc-title">Auto <span class="sc-pill">Recommended</span></span>
                <span class="sc-desc">Smart routing: tries your own API keys first, then Nova Cloud, then local Ollama. Moves to the next one automatically if something is busy or fails.</span>
                <span class="auto-pool" id="autoPoolChips"></span>
              </span>
              <span class="sc-radio" aria-hidden="true"></span>
            </button>
            <button type="button" class="set-choice model-smart-choice" id="smartModelCard" data-set-model="smart" data-plan-access="pending" aria-disabled="true">
              <span class="sc-ic sc-ic-smart" aria-hidden="true">${SET_ICONS.smart}</span>
              <span class="sc-body">
                <span class="sc-title">Smart <span class="sc-pill sc-pill-plan">Plus &amp; Business</span><span class="smart-lock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2.2"/><path d="M8 11V8.5a4 4 0 0 1 8 0V11"/></svg><span>Locked</span></span></span>
                <span class="sc-desc" id="smartModelDesc">Task-aware routing across your API keys, Nova Cloud and local Ollama. Picks the model with the right strengths and speed for each step and switches mid-task — planning and tool calls with one, deep reasoning or writing with another.</span>
                <span class="smart-flow" aria-hidden="true"><span class="smart-flow-chip">inspects task</span><span class="smart-flow-arrow">→</span><span class="smart-flow-chip">picks best model</span><span class="smart-flow-arrow">→</span><span class="smart-flow-chip">switches mid-task</span></span>
              </span>
              <span class="sc-radio" aria-hidden="true"></span>
            </button>
          </div>
          <div id="settingsModelTip"></div>
          <div class="set-section">
            <div class="set-label">Pick a specific model</div>
            <div class="set-hint" style="margin:-2px 0 10px">Tiers run from fastest to slowest and smartest: faster tiers stream more tokens per second, while smarter tiers and higher bot efficiency levels spend more tokens for deeper answers.</div>
            <div id="settingsModelLists" class="model-lists">
              <div class="set-loading"><span class="spinner"></span> Loading available models…</div>
            </div>
          </div>
          <div class="set-section">
            <div class="set-label">Custom model ID</div>
            <div class="model-row">
              <input type="text" id="settingsCustomModel" value="${d.defaultModel !== 'auto' && !isSmartModel(d.defaultModel) ? esc(d.defaultModel) : ''}" placeholder="provider:model — e.g. openrouter:meta-llama/llama-3.3-70b-instruct:free" spellcheck="false" autocomplete="off" />
              <button type="button" class="btn sm" id="settingsUseCustom">Use</button>
            </div>
            <div class="set-hint">Know the exact id? Enter it as <code>provider:model</code>. It’s saved in Settings and applied to every bot.</div>
          </div>
          <div class="set-links">
            <button type="button" class="set-link-card" data-settings-action="keys">
              <span class="slc-ic" aria-hidden="true">${SET_ICONS.key}</span>
              <span><b>API keys &amp; connections</b><em>Claude, OpenAI, Gemini, OpenRouter &amp; more</em></span>
            </button>
            <button type="button" class="set-link-card" data-settings-action="plan">
              <span class="slc-ic" aria-hidden="true">${SET_ICONS.plan}</span>
              <span><b>Plan &amp; usage</b><em>Your daily token budget, Nova Plus Pro &amp; Business</em></span>
            </button>
          </div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'appearance' ? 'active' : ''}" data-spane="appearance">
          <div class="sp-head">
            <h3>Appearance</h3>
            <p>Change how Nova looks. Everything previews live — save to keep it.</p>
          </div>
          <div class="set-section">
            <div class="set-label">Theme</div>
            <div class="theme-grid" id="setThemes">
              ${THEMES.map(
                (t) => `
                <button type="button" class="theme-card" data-theme-opt="${t.id}">
                  <span class="theme-preview tp-${t.id}" aria-hidden="true">
                    <span class="tp-rail"></span>
                    <span class="tp-pane"><i></i><i></i><i></i></span>
                    <span class="tp-main"><i class="tp-bubble"></i><i class="tp-card"></i></span>
                  </span>
                  <span class="theme-meta"><b>${esc(t.label)}</b><em>${esc(t.desc)}</em></span>
                </button>`,
              ).join('')}
            </div>
          </div>
          <div class="set-section">
            <div class="set-label">Accent colour</div>
            <div class="accent-row" id="setAccents">
              ${ACCENTS.map(
                (a) => `
                <button type="button" class="accent-opt" data-accent-opt="${a.id}" title="${esc(a.label)} accent">
                  <span class="accent-dot" style="background:${a.swatch}" aria-hidden="true"></span>
                  <span class="accent-name">${esc(a.label)}</span>
                </button>`,
              ).join('')}
            </div>
          </div>
          <div class="set-grid-2">
            <div class="set-section">
              <div class="set-label">Backdrop</div>
              <div class="seg-control" id="setBackdrop">
                ${BACKDROPS.map(
                  (b) =>
                    `<button type="button" class="seg-opt" data-backdrop-opt="${b.id}"><span class="seg-dot d-${b.id}" aria-hidden="true"></span>${esc(b.label)}</button>`,
                ).join('')}
              </div>
              <div class="set-hint">The subtle glow behind your chats.</div>
            </div>
            <div class="set-section">
              <div class="set-label">Density</div>
              <div class="seg-control" id="setDensity">
                ${DENSITIES.map(
                  (x) => `<button type="button" class="seg-opt" data-density-opt="${x.id}">${esc(x.label)}</button>`,
                ).join('')}
              </div>
              <div class="set-hint">How much breathing room lists and messages get.</div>
            </div>
          </div>
          <div class="set-section">
            <div class="set-label">Text size</div>
            <div class="seg-control" id="setTextSize">
              ${TEXT_SIZES.map(
                (x) => `<button type="button" class="seg-opt" data-textsize-opt="${x.id}">${esc(x.label)}</button>`,
              ).join('')}
            </div>
          </div>
          <div class="set-actions-inline">
            <button type="button" class="btn sm" id="resetAppearance">Reset appearance to defaults</button>
          </div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'experience' ? 'active' : ''}" data-spane="experience">
          <div class="sp-head">
            <h3>Sound &amp; companion</h3>
            <p>Control response streaming, motion, the interactive companion and app sounds.</p>
          </div>
          <div class="set-section">
            <div class="set-label">Responses</div>
            <div class="nru-card">
              ${expSwitch('cleanStreaming', d.cleanStreaming === true, 'Clean streaming', 'Show safe plain text while a reply is written. Off (default) renders the finished reply only — raw markdown, code or structured data never flashes in chat.')}
            </div>
            <div class="set-hint">Buffered rendering is on by default and is the cleanest, most reliable experience.</div>
          </div>
          <div class="set-section">
            <div class="set-label">Companion &amp; motion</div>
            <div class="nru-card">
              ${expSwitch('companionEnabled', d.companionEnabled !== false, 'Interactive companion', 'The character perched above the composer. Click to pet, drag to pick up and drop, double-click for an easter egg.')}
              ${expSwitch('companionAnimations', d.companionAnimations !== false, 'Character animations', 'Character-specific landings, reactions and effects. Turn off for a calmer companion.')}
              ${expSwitch('reducedMotion', d.reducedMotion === true, 'Reduce motion', 'Minimise animations, screen shake and particles across Nova and the companion.')}
            </div>
          </div>
          <div class="set-section">
            <div class="set-label">Sound</div>
            <div class="nru-card sound-card">
              ${soundRow('master', 'Master volume')}
              ${soundRow('interface', 'Interface')}
              ${soundRow('notification', 'Notifications')}
              ${soundRow('character', 'Character & companion')}
              ${soundRow('music', 'Music')}
            </div>
            <div class="set-hint">Original synthesised tones play through WebAudio — no downloads. Repeated sounds are coalesced so they never stack.</div>
          </div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'behavior' ? 'active' : ''}" data-spane="behavior">
          <div class="sp-head">
            <h3>Chat &amp; safety</h3>
            <p>Decide how much Nova can do on its own while it works on your computer.</p>
          </div>
          <div class="set-section">
            <div class="set-label">Permission mode</div>
            <div class="mode-grid" id="setModeGroup">
              <button type="button" class="set-choice" data-mode-opt="full">
                <span class="sc-ic" aria-hidden="true">${SET_ICONS.bolt}</span>
                <span class="sc-body">
                  <span class="sc-title">Full access</span>
                  <span class="sc-desc">Nova can read, write, edit and run commands without stopping to ask. Fastest for everyday use.</span>
                </span>
                <span class="sc-radio" aria-hidden="true"></span>
              </button>
              <button type="button" class="set-choice" data-mode-opt="ask">
                <span class="sc-ic" aria-hidden="true">${SET_ICONS.shield}</span>
                <span class="sc-body">
                  <span class="sc-title">Ask first</span>
                  <span class="sc-desc">Nova pauses for your approval before writing files, editing, or running shell commands.</span>
                </span>
                <span class="sc-radio" aria-hidden="true"></span>
              </button>
            </div>
          </div>
          <div class="set-section">
            <div class="set-label">Maximum tool steps per reply</div>
            <div class="steps-row">
              <button type="button" class="step-btn" id="stepsMinus" aria-label="Fewer steps">−</button>
              <input type="number" id="setSteps" min="1" max="100" value="${d.maxSteps}" aria-label="Maximum tool steps" />
              <button type="button" class="step-btn" id="stepsPlus" aria-label="More steps">+</button>
              <span class="steps-hint">tool actions before Nova wraps up</span>
            </div>
            <div class="set-hint">Higher lets Nova tackle bigger multi-step tasks. 40 is a great default.</div>
          </div>
          <div class="set-callout">
            <b>Routines run unattended.</b> Scheduled routines never pause for approval, even in “Ask first” mode — keep that in mind for anything that writes files or runs commands.
          </div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'devices' ? 'active' : ''}" data-spane="devices">
          <div class="sp-head">
            <h3>Devices</h3>
            <p>Let bots drive iOS simulators and Android devices, and choose when device tools pause for your approval.</p>
          </div>
          <div class="nru-card" id="setDevicesCard">
            <div class="nru-row">
              <span class="nru-row-label">Enable device tools</span>
              <button type="button" class="nru-switch" data-device-toggle role="switch" aria-checked="${d.deviceTools !== false}" aria-label="Enable device tools"><span></span></button>
            </div>
            <div class="nru-row">
              <span class="nru-row-label">iOS simulator</span>
              <span class="nru-pill" id="setDeviceIosStatus">Checking…</span>
            </div>
            <div class="nru-row">
              <span class="nru-row-label">Android (adb)</span>
              <span class="nru-pill" id="setDeviceAndroidStatus">Checking…</span>
            </div>
            <div class="nru-row">
              <span class="nru-row-label">Maestro</span>
              <span class="nru-row-actions">
                <span class="nru-pill" id="setDeviceMaestroStatus">Checking…</span>
                <button type="button" class="nru-btn-primary" id="setMaestroInstall">Install</button>
              </span>
            </div>
            <div class="nru-row">
              <span class="nru-row-label">Tool approval</span>
              <div class="nru-seg" role="group" aria-label="Tool approval">
                <button type="button" class="seg-opt" data-tool-approval-opt="ask">Ask</button>
                <button type="button" class="seg-opt" data-tool-approval-opt="always">Always</button>
              </div>
            </div>
          </div>
          <div class="nru-note" id="setDevicesNote" hidden></div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'browser' ? 'active' : ''}" data-spane="browser">
          <div class="sp-head">
            <h3>Browser</h3>
            <p>Choose the built-in browser or your own Chrome, the start page, and which sites bots may sign in to.</p>
          </div>
          <div class="nru-card">
            <div class="nru-row">
              <span class="nru-row-label">Let the agent control the built-in browser</span>
              <button type="button" class="nru-switch" data-browser-toggle role="switch" aria-checked="${d.browserControl !== false}" aria-label="Let the agent control the built-in browser"><span></span></button>
            </div>
            <div class="nru-row">
              <span class="nru-row-label">Which browser</span>
              <div class="nru-seg" role="group" aria-label="Which browser">
                <button type="button" class="seg-opt" data-browser-engine-opt="builtin">Built in</button>
                <button type="button" class="seg-opt" data-browser-engine-opt="chrome">Chrome</button>
              </div>
            </div>
            <div class="nru-row">
              <label class="nru-row-label" for="setBrowserHome">Home page</label>
              <div class="nru-home-field">
                <input type="text" id="setBrowserHome" value="${esc(d.browserHomePage || '')}" placeholder="https://example.com" spellcheck="false" autocomplete="off" aria-label="Browser home page" />
                <button type="button" class="nru-btn-primary" id="setBrowserHomeSave">Save</button>
              </div>
            </div>
            <div class="nru-row">
              <span class="nru-row-label">Approval</span>
              <div class="nru-seg" role="group" aria-label="Browser approval">
                <button type="button" class="seg-opt" data-browser-approval-opt="ask">Ask</button>
                <button type="button" class="seg-opt" data-browser-approval-opt="always">Always</button>
              </div>
            </div>
            <div class="nru-row">
              <span class="nru-row-label">Browsing data</span>
              <button type="button" class="nru-text-danger" id="setBrowserClear">Clear all</button>
            </div>
          </div>
          <div class="nru-card nru-sites-card">
            <div class="nru-card-head">
              <b>Connected sites</b>
              <p>Sites your bots' browser is signed in to. Choose whether bots may use each sign-in. Banks, payments, health and government sites start blocked.</p>
            </div>
            <div class="nru-sites" id="setBrowserSites"><div class="nru-empty">Loading connected sites…</div></div>
            <div class="nru-site-add">
              <b>Signed in to another site in the Browser pane?</b>
              <div class="nru-site-add-row">
                <input type="text" id="setSiteInput" placeholder="goindigo.in" spellcheck="false" autocomplete="off" aria-label="Add a website to connected sites" />
                <button type="button" class="nru-btn-primary" id="setSiteAdd" disabled>Add site</button>
              </div>
            </div>
          </div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'obsidian' ? 'active' : ''}" data-spane="obsidian">
          <div class="sp-head">
            <h3>Obsidian</h3>
            <p>Connect your vault once and every bot can read, search and write notes when you ask. Nothing else to set up &mdash; bots use the active vault automatically.</p>
          </div>
          <div id="settingsObsidianBody" class="obs-body">
            <div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Checking Obsidian&hellip;</span></div>
          </div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'phone' ? 'active' : ''}" data-spane="phone">
          <div class="sp-head">
            <h3>Phone &amp; tablet</h3>
            <p>Open Nova on your iPhone, iPad or Android phone on the same Wi-Fi. Pair once, then add it to your Home Screen and it opens like an app.</p>
          </div>
          <div id="settingsPhoneBody" class="phone-body">
            <div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Checking phone access.</span></div>
          </div>
        </section>

        ${mcpOn ? `
        <section class="settings-pane ${S.settingsTab === 'mcp' ? 'active' : ''}" data-spane="mcp">
          <div class="sp-head">
            <h3>MCP servers <span class="ea-badge">Early access</span></h3>
            <p>Connect Model Context Protocol servers to give bots extra tools. Local servers run a command on this computer; remote servers use a Streamable HTTP endpoint.</p>
          </div>
          <div class="mcp-toolbar">
            <div class="mcp-toolbar-note">Servers start the first time a bot needs their tools.</div>
            <button type="button" class="btn primary sm" id="mcpOpenAdd">Add MCP server</button>
          </div>
          <div id="settingsMcpList" class="mcp-list">
            <div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Loading MCP servers…</span></div>
          </div>
          <div class="set-callout">
            <b>Early access.</b> MCP tools can change external state, so every call asks for approval in Chat &amp; safety approval mode. Disable a server to hide its tools without deleting it.
          </div>
          <div id="mcpDialogHost" class="mcp-dialog-host"></div>
        </section>` : ''}

        <section class="settings-pane ${S.settingsTab === 'usage' ? 'active' : ''}" data-spane="usage">
          <div class="sp-head nru-usage-head">
            <h3>Usage</h3>
            <button type="button" class="nru-btn-ghost" id="setUsageRefresh">Refresh</button>
          </div>
          <div id="setUsageBody"><div class="nru-card nru-usage-loading"><span class="spinner"></span><span>Loading usage…</span></div></div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'workspace' ? 'active' : ''}" data-spane="workspace">
          <div class="sp-head">
            <h3>Workspace &amp; privacy</h3>
            <p>Where Nova keeps your bots’ files, and how your data stays on this computer.</p>
          </div>
          <div class="info-card">
            <div class="ic-title">${SET_ICONS.folder}<span>Bot workspace</span></div>
            <div class="set-hint" style="margin-top:0">Each bot has its own folder. File tools are confined to it, and shell commands run inside it.</div>
            <div class="path-display">~/.noru/workspace/&lt;bot-id&gt;</div>
          </div>
          <div class="info-card">
            <div class="ic-title">${SET_ICONS.shield}<span>Local-first &amp; private</span></div>
            <div class="set-hint" style="margin-top:0">Your chats, bot memory, API keys and settings are stored on this computer in <code>~/.noru</code>. Only the messages you send to a model are shared with that provider.</div>
          </div>
          <div class="set-callout">
            <b>Want to double-check what leaves your computer?</b> Open <b>API keys &amp; connections</b> in Settings to see which providers are connected, or <b>Plan &amp; usage</b> to review your daily Nova Cloud allowance.
          </div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'keys' ? 'active' : ''}" data-spane="keys">
          <div class="sp-head">
            <h3>API keys &amp; connections</h3>
            <p>Connect Claude, OpenAI, Gemini, OpenRouter and more. Your own keys are unlimited and free - the auto pool uses them before Nova Cloud or local models.</p>
          </div>
          <div id="settingsKeysBody"><div class="pane-empty">Loading providers.</div></div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'plan' ? 'active' : ''}" data-spane="plan">
          <div class="sp-head">
            <h3>Plan &amp; usage</h3>
            <p>Your daily Nova Cloud token budget, Discord access, license key and plan options.</p>
          </div>
          <div id="settingsPlanBody"><div class="pane-empty">Loading your plan.</div></div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'update' ? 'active' : ''}" data-spane="update">
          <div class="sp-head">
            <h3>Update Nova</h3>
            <p>Check for and install the latest version of Nova.</p>
          </div>
          <div class="update-body" id="updateBody"></div>
        </section>

        <section class="settings-pane ${S.settingsTab === 'owner' ? 'active' : ''}${S.owner ? '' : ' hidden'}" data-spane="owner">
          <div class="sp-head">
            <h3>Owner console</h3>
            <p>Private to you - manage update rollouts, whitelist and licenses.</p>
          </div>
          <div class="owner-body" id="ownerRoot">
            <div class="owner-tabs" id="ownerTabs"></div>
            <div class="owner-content" id="ownerContent"><div class="pane-empty">Loading gateway stats.</div></div>
          </div>
        </section>
      </div>
    </div>
    <div class="settings-foot">
      <div class="settings-status" id="settingsStatus"><span class="dot"></span><span id="settingsStatusText">All changes saved</span></div>
      <div class="settings-foot-actions">
        <button type="button" class="btn" id="settingsDiscard" hidden>Discard changes</button>
        <button type="button" class="btn primary" id="saveSettings">Save changes</button>
      </div>
    </div>
  `,
    'settings-panel',
  );

  const search = $('#settingsSearch');
  const tabs = $$('#panel .settings-tab');
  const filterTabs = () => {
    const words = search.value.toLowerCase().trim().split(/\s+/);
    let matches = 0;
    for (const btn of tabs) {
      const text = (btn.textContent + ' ' + (keywords[btn.dataset.stab] || '')).toLowerCase();
      btn.hidden = !words.every(word => text.includes(word));
      if (!btn.hidden && !btn.classList.contains('hidden')) matches++;
    }
    $$('#panel .settings-category').forEach(el => { el.hidden = !!search.value.trim(); });
    $('#settingsEmpty').hidden = matches > 0;
    $('#panel .settings-nav').scrollTop = 0;
  };
  search.addEventListener('input', filterTabs);
  search.addEventListener('keydown', e => {
    if (e.key === 'Escape' && search.value) {
      e.preventDefault();
      e.stopPropagation();
      search.value = '';
      filterTabs();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const match = tabs.find(btn => !btn.hidden && !btn.classList.contains('hidden'));
      match?.click();
      match?.focus();
    }
  });
  $$('#panel .settings-tab').forEach((btn) =>
    btn.addEventListener('click', () => switchSettingsTab(btn.dataset.stab)),
  );
  bindSettingsKeysShell();
  bindSettingsPlanShell();
  bindOwnerShell();
  $('#updateBody')?.addEventListener('click', onUpdateBodyClick);
  subscribeUpdateBridge();

  // MCP servers
  $('#mcpOpenAdd')?.addEventListener('click', () => openMcpDialog());
  const mcpDialogHost = $('#mcpDialogHost');
  mcpDialogHost?.addEventListener('click', (e) => {
    if (e.target.closest('[data-mcp-dialog-back], [data-mcp-dialog-close]')) {
      closeMcpDialog();
      return;
    }
    const modeBtn = e.target.closest('[data-mcp-mode]');
    if (modeBtn) {
      $$('#mcpDialogHost [data-mcp-mode]').forEach((b) => {
        const on = b === modeBtn;
        b.classList.toggle('sel', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      syncMcpDialog();
      return;
    }
    if (e.target.closest('#mcpSave')) addMcpServerFromSettings();
  });
  mcpDialogHost?.addEventListener('input', (e) => {
    if (e.target.closest('.mcp-dinput')) syncMcpDialog();
  });
  mcpDialogHost?.addEventListener('keydown', (e) => {
    if (!mcpDialogHost.classList.contains('open')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMcpDialog();
    } else if (e.key === 'Enter' && e.target.id !== 'mcpEnv' && e.target.id !== 'mcpHeaders') {
      e.preventDefault();
      if (!$('#mcpSave')?.disabled) addMcpServerFromSettings();
    }
  });
  $('#settingsMcpList')?.addEventListener('click', (e) => {
    const retry = e.target.closest('[data-mcp-retry]');
    if (retry) {
      S.settingsMcp = null;
      loadSettingsMcp();
      return;
    }
    const btn = e.target.closest('[data-mcp-action]');
    if (!btn) return;
    const card = btn.closest('[data-mcp-id]');
    if (card) mcpServerAction(btn.dataset.mcpAction, card.dataset.mcpId);
  });

  // Phone & tablet
  $('#settingsPhoneBody')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-phone-retry]')) {
      S.settingsPhone = null;
      loadSettingsPhone();
      return;
    }
    const copy = e.target.closest('[data-phone-copy]');
    if (copy) {
      const kind = copy.dataset.phoneCopy;
      const st = S.settingsPhone;
      const value =
        kind === 'code'
          ? formatPhoneCode(st?.code || '')
          : kind === 'alt'
            ? copy.dataset.phoneUrl || ''
            : st?.url || '';
      copyTextToClipboard(
        value,
        kind === 'code' ? 'Pairing code copied' : kind === 'alt' ? 'Address copied' : 'Web address copied',
      );
      return;
    }
    const btn = e.target.closest('[data-phone-action]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.phoneAction;
    if (action === 'disable' && !window.confirm('Turn off phone access? Every paired device will be signed out.')) return;
    if (action === 'rotate' && !window.confirm('Create a new pairing code? Every paired device will be signed out.')) return;
    if (action === 'revoke' && !window.confirm('Remove this device? It will need the pairing code again.')) return;
    phoneAction(action, btn.dataset.phoneId || '');
  });

  // Obsidian
  $('#settingsObsidianBody')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-obsidian-retry]')) {
      S.settingsObsidian = null;
      loadSettingsObsidian();
      return;
    }
    const btn = e.target.closest('[data-obsidian-action]');
    if (!btn || btn.disabled) return;
    obsidianAction(btn.dataset.obsidianAction, btn.dataset.obsidianVault || '');
  });
  $('#settingsObsidianBody')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'setObsidianVaultName') {
      e.preventDefault();
      obsidianAction('create');
    }
  });

  // Appearance
  $$('#panel [data-theme-opt]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ theme: el.dataset.themeOpt })),
  );
  $$('#panel [data-accent-opt]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ accent: el.dataset.accentOpt })),
  );
  $$('#panel [data-backdrop-opt]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ backdrop: el.dataset.backdropOpt })),
  );
  $$('#panel [data-density-opt]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ density: el.dataset.densityOpt })),
  );
  $$('#panel [data-textsize-opt]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ textSize: el.dataset.textsizeOpt })),
  );
  $('#resetAppearance')?.addEventListener('click', () => {
    settingsSet({ ...APPEARANCE_DEFAULTS });
    toast('Appearance reset to defaults — save to keep it');
  });

  // Sound & companion
  $$('#panel [data-exp-toggle]').forEach((el) =>
    el.addEventListener('click', () => {
      const key = el.dataset.expToggle;
      const cur = S.settingsDraft?.[key];
      const on = key === 'cleanStreaming' || key === 'reducedMotion' ? cur === true : cur !== false;
      settingsSet({ [key]: !on });
      sfx('ui.toggle', { category: 'interface' });
    }),
  );
  $$('#panel [data-sound-vol]').forEach((el) => {
    el.addEventListener('input', () => {
      const key = el.dataset.soundVol;
      const val = Math.max(0, Math.min(1, Number(el.value) / 100));
      settingsSoundSet({ [key]: val });
      const out = el.closest('.sound-row')?.querySelector('.sound-out');
      if (out) out.textContent = `${Math.round(val * 100)}%`;
    });
    el.addEventListener('change', () => {
      const cat = el.dataset.soundVol === 'master' ? 'interface' : el.dataset.soundVol;
      sfx('ui.tap', { category: cat, force: true });
    });
  });
  $$('#panel [data-sound-mute]').forEach((el) =>
    el.addEventListener('click', () => {
      const key = el.dataset.soundMute;
      const sndNow = normalizeSoundSettings(S.settingsDraft?.sound);
      const muted = key === 'master' ? sndNow.muted : sndNow[`${key}Muted`];
      settingsSoundSet({ [key === 'master' ? 'muted' : `${key}Muted`]: !muted });
      sfx('ui.toggle', { category: 'interface' });
    }),
  );

  // Chat & safety
  $$('#panel [data-mode-opt]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ mode: el.dataset.modeOpt })),
  );
  const stepsInput = $('#setSteps');
  const setSteps = (value) => {
    const n = Math.max(1, Math.min(100, Math.round(Number(value) || 40)));
    settingsSet({ maxSteps: n });
  };
  stepsInput?.addEventListener('input', () => {
    if (stepsInput.value === '') return; // let the user clear the field while typing
    const n = Math.max(1, Math.min(100, Math.round(Number(stepsInput.value) || 40)));
    S.settingsDraft = { ...S.settingsDraft, maxSteps: n };
    syncSettingsUI();
  });
  stepsInput?.addEventListener('blur', () => {
    setSteps(stepsInput.value);
    stepsInput.value = String(S.settingsDraft.maxSteps);
  });
  stepsInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') stepsInput.blur();
  });
  $('#stepsMinus')?.addEventListener('click', () => setSteps((S.settingsDraft?.maxSteps || 40) - 1));
  $('#stepsPlus')?.addEventListener('click', () => setSteps((S.settingsDraft?.maxSteps || 40) + 1));

  // Devices
  $$('#panel [data-device-toggle]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ deviceTools: S.settingsDraft?.deviceTools === false })),
  );
  $$('#panel [data-tool-approval-opt]').forEach((el) =>
    el.addEventListener('click', () =>
      settingsSet({ toolApproval: el.dataset.toolApprovalOpt === 'always' ? 'always' : 'ask' }),
    ),
  );
  $('#setMaestroInstall')?.addEventListener('click', () => installMaestroFromSettings());

  // Browser
  $$('#panel [data-browser-toggle]').forEach((el) =>
    el.addEventListener('click', () => settingsSet({ browserControl: S.settingsDraft?.browserControl === false })),
  );
  $$('#panel [data-browser-engine-opt]').forEach((el) =>
    el.addEventListener('click', () =>
      settingsSet({ browserEngine: el.dataset.browserEngineOpt === 'chrome' ? 'chrome' : 'builtin' }),
    ),
  );
  $$('#panel [data-browser-approval-opt]').forEach((el) =>
    el.addEventListener('click', () =>
      settingsSet({ browserApproval: el.dataset.browserApprovalOpt === 'ask' ? 'ask' : 'always' }),
    ),
  );
  const browserHomeInput = $('#setBrowserHome');
  browserHomeInput?.addEventListener('input', () => syncBrowserHomeFromInput());
  browserHomeInput?.addEventListener('blur', () => {
    const raw = browserHomeInput.value.trim();
    if (raw && !cleanHomePageInput(raw)) return; // keep invalid text so Save can flag it
    browserHomeInput.value = cleanHomePageInput(raw);
    syncSettingsUI();
  });
  browserHomeInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveBrowserHomeFromSettings();
    }
  });
  $('#setBrowserHomeSave')?.addEventListener('click', () => saveBrowserHomeFromSettings());
  $('#setBrowserClear')?.addEventListener('click', () => clearBrowsingDataFromSettings());

  const siteInput = $('#setSiteInput');
  const syncSiteAddBtn = () => {
    const btn = $('#setSiteAdd');
    if (btn) btn.disabled = S.settingsSiteBusy || !String(siteInput?.value || '').trim();
  };
  siteInput?.addEventListener('input', syncSiteAddBtn);
  siteInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addBrowserSiteFromSettings();
    }
  });
  $('#setSiteAdd')?.addEventListener('click', () => addBrowserSiteFromSettings());
  $('#setBrowserSites')?.addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-site-toggle]');
    if (toggle) {
      const host = toggle.dataset.siteToggle;
      const site = (S.settingsSites?.sites || []).find((s) => s.host === host);
      setBrowserSiteAllowed(host, !site?.allowed);
      return;
    }
    const remove = e.target.closest('[data-site-remove]');
    if (remove) removeBrowserSite(remove.dataset.siteRemove);
  });

  // Usage
  $('#setUsageRefresh')?.addEventListener('click', () => refreshSettingsUsage());
  $('#setUsageBody')?.addEventListener('click', (e) => {
    if (e.target.closest('#setUsageUpgrade')) {
      settingsLeaveTo('plan');
      return;
    }
    if (e.target.closest('[data-usage-retry]')) {
      S.settingsUsageError = '';
      S.settingsUsage = null;
      loadSettingsUsage();
    }
  });

  // Model
  $$('#panel [data-set-model]').forEach((el) =>
    el.addEventListener('click', async () => {
      const model = el.dataset.setModel;
      if (isSmartModel(model)) {
        // Refresh plan access before selecting Smart so a downgraded plan
        // never selects a locked model, and a fresh upgrade selects right away.
        const access = await refreshPlanAccess();
        if (!access.active) {
          toast(SMART_PLAN_REQUIRED_MESSAGE, true);
          settingsLeaveTo('plan');
          return;
        }
      }
      settingsSet({ defaultModel: model });
    }),
  );
  $('#settingsUseCustom')?.addEventListener('click', async () => {
    const v = $('#settingsCustomModel')?.value.trim();
    if (!v) return toast('Type a model id first', true);
    const model = isSmartModel(v) ? 'smart' : v;
    if (model === 'smart') {
      const access = await refreshPlanAccess();
      if (!access.active) {
        toast(SMART_PLAN_REQUIRED_MESSAGE, true);
        settingsLeaveTo('plan');
        return;
      }
    }
    settingsSet({ defaultModel: model });
    toast(`Model set to ${shortModelName(model)} — save to apply`);
  });
  $('#settingsCustomModel')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('#settingsUseCustom')?.click();
    }
  });

  // Links to other panels (save first so edits are never lost)
  $$('#panel [data-settings-action]').forEach((el) =>
    el.addEventListener('click', () => settingsLeaveTo(el.dataset.settingsAction)),
  );

  // Footer
  $('#settingsDiscard')?.addEventListener('click', () => {
    if (!S.settingsSaved) return;
    S.settingsDraft = { ...S.settingsSaved };
    S.settingsPreview = { ...S.settingsSaved };
    applyAppearance(S.settingsSaved);
    if (stepsInput) stepsInput.value = String(S.settingsSaved.maxSteps);
    const customEl = $('#settingsCustomModel');
    if (customEl) customEl.value = '';
    syncSettingsUI();
    toast('Changes discarded');
  });
  $('#saveSettings')?.addEventListener('click', () => saveSettings());

  syncSettingsUI();
  applySmartCardState();
  refreshPlanAccess();
  loadSettingsModels();
  ensureSettingsTabData(S.settingsTab);
}

/* ---------------- bot editor ---------------- */

/** Snapshot the bot editor form so it can be restored after visiting Connect apps. */
function captureBotDraft() {
  const st = S.botEditor;
  if (!st) return null;
  const domName = $('#botName')?.value;
  const domTag = $('#botTagline')?.value;
  const domInstr = $('#botInstr')?.value;
  return {
    name: domName ?? st.name,
    tagline: domTag ?? st.tagline,
    instructions: domInstr ?? st.instructions,
    appearance: { ...st.appearance },
    efficiency: st.efficiency,
    voice: st.voice,
    voiceSpeed: st.voiceSpeed,
    shareOwn: st.shareOwn,
    connectors: { ...st.connectors },
    activeAccounts: { ...(st.activeAccounts || {}) },
    tab: st.tab,
  };
}

function reopenPendingBotEditor() {
  const p = S.pendingBotEditor;
  S.pendingBotEditor = null;
  if (p) openBotEditor(p.botId, p.draft);
}

function openBotEditor(botId, draft = null) {
  S.overlay = 'bot';
  S.pendingBotEditor = null;
  const child = S.api?.work?.family?.children?.find(c => c.id === botId);
  const bot = child || S.api.bots.find((b) => b.id === botId) || {};
  const isNew = !botId;
  const previewSeed = bot.id || 'noru-preview';
  // New bots start as the plain pink mascot; older bots keep whatever look they saved.
  const look0 = normalizeAppearance(
    draft?.appearance ?? bot.appearance ?? (isNew ? DEFAULT_BOT_APPEARANCE : null),
    previewSeed,
  );
  const ownedChestItems = new Set(CHEST_ITEMS.map((item) => item.id));
  const ownsRare = (kind, value) => {
    const item = chestItemFor(kind, value);
    return !item || ownedChestItems.has(item.id);
  };
  const lookPillOptions = (base, rare, kind, attr, current) =>
    [...base, ...rare]
      .filter(([v]) => {
        const rareItem = chestItemFor(kind, v);
        return !rareItem || ownedChestItems.has(rareItem.id) || current === v;
      })
      .map(([v, l]) => {
        const rareItem = chestItemFor(kind, v);
        const locked = !!rareItem && !ownedChestItems.has(rareItem.id);
        const removeValue = kind === 'top' ? 'antennae' : 'none';
        return `<button type="button" class="look-pill ${current === v ? 'sel' : ''}${rareItem ? ' rare' : ''}${locked ? ' locked' : ''}" data-${attr}="${locked ? removeValue : v}"${locked ? ' title="Not owned - click to remove"' : ''}>${l}${locked ? '<span class="look-lock">Not owned · remove</span>' : ''}</button>`;
      })
      .join('');
  const ownedActPool = animationPool(ownedChestItems);
  const renderActOptions = (current) =>
    ['auto', ...BASE_ACTS]
      .map((v) => {
        const label = ACT_LABELS[v] || v;
        const glyph = v === 'auto' ? '✨' : ACT_ICONS[v] || '';
        return `<button type="button" class="look-pill ${current === v ? 'sel' : ''}" data-act="${v}">${glyph ? `<span class="look-act-ic" aria-hidden="true">${glyph}</span>` : ''}${esc(label)}</button>`;
      })
      .join('');
  const st = {
    botId: botId || null,
    isNew,
    name: draft?.name ?? bot.name ?? '',
    tagline: draft?.tagline ?? bot.tagline ?? '',
    instructions: draft?.instructions ?? bot.instructions ?? '',
    appearance: { ...look0 },
    efficiency: cleanEfficiencyId(draft?.efficiency ?? bot.efficiency ?? 'medium'),
    voice: draft?.voice ?? bot.voice ?? 'liora',
    voiceSpeed: Number(draft?.voiceSpeed ?? bot.voiceSpeed ?? 1) || 1,
    shareOwn: draft?.shareOwn ?? bot.shareOwnConnectors !== false,
    connectors: { ...(draft?.connectors ?? bot.connectors ?? {}) },
    activeAccounts: { ...(draft?.activeAccounts ?? bot.activeAccounts ?? {}) },
    tab: child ? 'look' : draft?.tab === 'knowledge' ? 'knowledge' : draft?.tab === 'look' ? 'look' : 'settings',
  };
  S.botEditor = st;
  const appearance = st.appearance;
  const lookExtraOptions = [...LOOK_EXTRAS, ...RARE_EXTRAS]
    .map(([k, l]) => {
      const rareItem = chestItemFor('extra', k);
      const locked = !!rareItem && !ownedChestItems.has(rareItem.id);
      if (locked && !appearance[k]) return '';
      return `<label class="look-toggle${locked ? ' locked' : ''}"${locked ? ' title="Not owned - uncheck to remove"' : ''}><input type="checkbox" data-look-flag="${k}" ${appearance[k] ? 'checked' : ''} /><span>${l}${locked ? ' <em class="look-lock">Not owned · remove</em>' : ''}</span></label>`;
    })
    .join('');
  const initialCh = resolveCharacter(previewSeed, appearance);
  const voice = voiceById(st.voice);

  openOverlay(
    `
    <div class="bs-wrap">
      <button class="bs-close close" type="button" title="Close" aria-label="Close">
        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <div class="bs-cover" id="bsCover" style="background:${botCoverGradient(bot.id || bot.name, appearance)}">
        <div class="bs-cover-glow"></div>
      </div>
      <div class="bs-body">
        <div class="bs-head">
          <button type="button" class="bs-ava look-open" id="botPreview" title="Customize look" aria-label="Customize look"></button>
          <div class="bs-id">
            <input type="text" id="botName" class="bs-name" value="${esc(st.name)}" placeholder="e.g. Research Scout" maxlength="60" aria-label="Bot name" />
            <div class="bs-private">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>
              <span>Private to you</span>
            </div>
          </div>
        </div>
        <div class="bs-tabs" role="tablist" ${child ? 'style="display:none"' : ''}>
          <button type="button" class="bs-tab ${st.tab === 'settings' ? 'active' : ''}" data-bstab="settings" role="tab" aria-selected="${st.tab === 'settings'}">Settings</button>
          <button type="button" class="bs-tab ${st.tab === 'look' ? 'active' : ''}" data-bstab="look" role="tab" aria-selected="${st.tab === 'look'}">Look</button>
          <button type="button" class="bs-tab ${st.tab === 'knowledge' ? 'active' : ''}" data-bstab="knowledge" role="tab" aria-selected="${st.tab === 'knowledge'}">Knowledge</button>
        </div>
        <div class="bs-pane ${st.tab === 'settings' ? '' : 'hidden'}" data-bspane="settings">
          ${
            isNew
              ? `<div class="field bs-tpl-field">
                  <label>template</label>
                  <select id="botTemplate">
                    ${S.api.templates.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
                  </select>
                </div>`
              : ''
          }
          <section class="bs-sec">
            <div class="bs-sec-head"><h3>Apps &amp; accounts</h3><button type="button" class="bs-link" id="bsConnectApps">Connect apps</button></div>
            <div class="bs-sec-help">This Bot can have its own logins for Gmail, GitHub, Slack and more. Accounts you connect here stay private to this Bot.</div>
            <label class="bs-share-row">
              <input type="checkbox" id="bsShareOwn" ${st.shareOwn ? 'checked' : ''} />
              <span class="bs-share-ic" aria-hidden="true">&#128279;</span>
              <span class="bs-share-text">Your own connectors are also used by this Bot</span>
            </label>
            <div class="bs-apps" id="bsApps"></div>
          </section>
          ${
            isNew
              ? ''
              : `<section class="bs-sec">
                  <div class="bs-sec-head"><h3>Devices</h3></div>
                  <div class="bs-card">
                    <div class="bs-row">
                      <div class="bs-row-main"><b>Bot’s computer</b><span id="bsCompStatus">Asleep</span></div>
                      <button type="button" class="bs-switch" id="bsCompAwake" role="switch" aria-checked="false" title="Wake or sleep this Bot’s computer"><span></span></button>
                    </div>
                    <div class="bs-row bs-row-sub">
                      <div class="bs-row-main"><b>${esc(S.api.deviceName || 'This computer')}</b><span>This computer</span></div>
                    </div>
                  </div>
                </section>`
          }
          <section class="bs-sec">
            <div class="bs-sec-head"><h3>Voice chat</h3></div>
            <div class="bs-card">
              <div class="bs-row">
                <div class="bs-row-main"><b>Voice</b></div>
                <button type="button" class="bs-select" id="bsVoice"><span data-voice-label="${esc(botId || '')}">${esc(voice.name)}</span><span class="chev">⌄</span></button>
              </div>
            </div>
          </section>
          <section class="bs-sec">
            <div class="bs-sec-head"><h3>Efficiency</h3><span class="bs-sec-note" id="botEfficiencyNote"></span></div>
            <div class="seg-control eff-control" id="botEfficiency" role="group" aria-label="Bot efficiency">
              ${efficiencyLevels()
                .map(
                  (l) =>
                    `<button type="button" class="seg-opt" data-bot-efficiency="${esc(l.id)}">${esc(l.label)} <span class="eff-mult">${esc(l.tokenLabel || '')}</span></button>`,
                )
                .join('')}
            </div>
            <div class="set-hint" id="botEfficiencyDesc"></div>
          </section>
          <section class="bs-sec">
            <div class="bs-sec-head"><h3>Profile</h3></div>
            <div class="field">
              <label>tagline <span class="opt">optional</span></label>
              <input type="text" id="botTagline" value="${esc(st.tagline)}" placeholder="One line shown under the bot's name" maxlength="120" />
            </div>
            <div class="look-shortcut-row">
              <span class="look-shortcut-text"><b>Look &amp; wardrobe</b><em>Body, colours, face, outfits, extras and walk style</em></span>
              <button type="button" class="btn sm" id="openLookTab">Customize look</button>
            </div>
          </section>
          <div class="managed-model" id="botModelManaged">
            <span class="mm-ic" aria-hidden="true">${SET_ICONS.spark}</span>
            <span class="mm-text">
              <span class="mm-label">Model <span class="mm-badge">Managed in Settings</span></span>
              <span class="mm-value">${esc(modelDisplayLabel(bot.model ?? S.api.settings?.defaultModel ?? 'auto'))}</span>
              <span class="mm-sub">One model powers every bot, group and routine. Switching it here isn’t possible anymore — change it once in Settings → Model and everything follows.</span>
            </span>
            <button type="button" class="btn sm" id="openModelSettings">Change in Settings</button>
          </div>
        </div>
        <div class="bs-pane ${st.tab === 'look' ? '' : 'hidden'}" data-bspane="look">
          <div class="look-stage" id="lookStage" data-anim="walk">
            <div class="look-stage-sun"></div>
            <div class="look-stage-cloud c1"></div>
            <div class="look-stage-cloud c2"></div>
            <div class="look-stage-char" id="lookStageChar" data-wake="look"></div>
            <div id="studioAnchor" aria-hidden="true"></div><div class="look-stage-ground"></div>
            <div class="look-stage-actions" role="group" aria-label="Preview motion">
              <button type="button" class="look-anim active" data-look-anim="walk">Walk</button>
              <button type="button" class="look-anim" data-look-anim="idle">Idle</button>
              <button type="button" class="look-anim" data-look-anim="talk">Talk</button>
              <button type="button" class="look-anim look-anim-act" id="lookPlayAct" title="Preview the greeting animation">Greeting</button>
            </div>
          </div>
          <div class="look-toolbar">
            <button type="button" class="look-tool" id="lookRandomize" title="Randomize this look">Surprise me</button>
            <button type="button" class="look-tool" id="lookReset" title="Reset to the default look">Reset look</button>
            <span class="look-toolbar-note">Changes preview live — save to keep them.</span>
          </div>
          <div class="studio-ops studio-tools">
            <label>Zoom <input type="range" min="65" max="120" value="100" id="studioZoom"></label>
            <button type="button" class="btn sm" id="studioMirror" aria-pressed="false">Mirror</button>
            <button type="button" class="btn sm" id="studioReturn">Preview return</button>
            <button type="button" class="btn sm" hidden id="studioTrial">Trying on · restore look</button>
          </div>
          <section class="bs-sec look-studio" id="lookStudio" aria-label="Customization Studio">
            <div class="bs-sec-head"><h3>Customization Studio</h3><span class="studio-progress" id="studioProgress"></span></div>
            <div id="studioStats"></div>
            <div class="studio-ops"><b>Wearing</b><div class="studio-ops" id="studioSlots"></div></div>
            <div class="studio-ops"><input class="studio-search" aria-label="Outfit name" id="outfitName" placeholder="Name this outfit" maxlength="48"><button type="button" class="btn sm" id="saveOutfit">Save outfit</button><small>Available to all agents on this device</small></div>
            <div id="studioSaved"></div>
            <div class="studio-toolbar">
              <div class="studio-tabs" role="tablist" aria-label="Studio categories">
                <button type="button" class="studio-tab active" data-studio-cat="all" role="tab" aria-selected="true">All</button>
                <button type="button" class="studio-tab" data-studio-cat="character" role="tab" aria-selected="false">Characters</button>
                <button type="button" class="studio-tab" data-studio-cat="style" role="tab" aria-selected="false">Colour styles</button>
                <button type="button" class="studio-tab" data-studio-cat="top" role="tab" aria-selected="false">Headwear</button>
                <button type="button" class="studio-tab" data-studio-cat="outfit" role="tab" aria-selected="false">Outfits</button>
                <button type="button" class="studio-tab" data-studio-cat="extra" role="tab" aria-selected="false">Extras</button><button type="button" class="studio-tab" data-studio-cat="hair" role="tab" aria-selected="false">Hair</button><button type="button" class="studio-tab" data-studio-cat="masks" role="tab" aria-selected="false">Masks</button><button type="button" class="studio-tab" data-studio-cat="back" role="tab" aria-selected="false">Back</button><button type="button" class="studio-tab" data-studio-cat="effects" role="tab" aria-selected="false">Effects</button>
              </div>
              <div class="studio-filters">
                <input type="search" id="studioSearch" class="studio-search" placeholder="Search cosmetics…" aria-label="Search cosmetics" autocomplete="off" />
                <select id="studioSort" class="studio-select" aria-label="Sort cosmetics">
                  <option value="rarity">Sort: Rarity</option>
                  <option value="name">Sort: Name</option>
                  <option value="kind">Sort: Category</option>
                </select>
                <select id="studioOwned" class="studio-select" aria-label="Filter looks">
                  <option value="all" selected>All looks</option>
                  <option value="favorites">Favorites</option><option value="equipped">Equipped</option>
                </select>
              </div>
            </div>
            <div class="studio-packs" id="studioPacks" role="group" aria-label="Collections"></div>
            <div hidden id="studioDetail"></div><div class="studio-grid" id="studioGrid"></div>
            <div class="studio-empty" id="studioEmpty" hidden>No cosmetics match your filters.</div>
            <div class="sub studio-note">Select a cosmetic to try it. Equip it, then save your agent to keep the look.</div>
          </section>
          <section class="bs-sec look-sec">
            <div class="bs-sec-head"><h3>Body &amp; colour</h3></div>
            <div class="field">
              <label>build</label>
              <div class="look-pills" id="lookBuilds">
                ${LOOK_BUILDS.map(
                  ([v, l]) =>
                    `<button type="button" class="look-pill ${appearance.build === v ? 'sel' : ''}" data-build="${v}">${l}</button>`,
                ).join('')}
              </div>
            </div>
            <div class="field">
              <label>palette colour <span class="opt">used when no custom body colour is set</span></label>
              <div class="swatch-row" id="botColors">
                <button type="button" class="swatch auto" data-color="auto" title="Auto colour">✦</button>
                ${AV_PALETTE.map(
                  ([a, b], i) =>
                    `<button type="button" class="swatch" data-color="${i}" style="background:linear-gradient(140deg,${a},${b})" title="Colour ${i + 1}"></button>`,
                ).join('')}
              </div>
            </div>
            <div class="look-colors">
              <div class="look-color-field">
                <span class="look-color-label">Body colour</span>
                <span class="look-color-controls">
                  <input type="color" class="look-pick" id="lookPick_bodyColor" value="${initialCh.body}" aria-label="Body colour picker" />
                  <input type="text" class="look-hex" id="lookHex_bodyColor" value="${esc(appearance.bodyColor || '')}" placeholder="${initialCh.body}" maxlength="7" spellcheck="false" aria-label="Body colour hex" />
                  <button type="button" class="look-reset-color ${appearance.bodyColor ? 'on' : ''}" data-look-reset="bodyColor" title="Use palette colour">Auto</button>
                </span>
              </div>
              <div class="look-color-field">
                <span class="look-color-label">Pattern colour</span>
                <span class="look-color-controls">
                  <input type="color" class="look-pick" id="lookPick_patternColor" value="${initialCh.pattern}" aria-label="Pattern colour picker" />
                  <input type="text" class="look-hex" id="lookHex_patternColor" value="${esc(appearance.patternColor || '')}" placeholder="${initialCh.pattern}" maxlength="7" spellcheck="false" aria-label="Pattern colour hex" />
                  <button type="button" class="look-reset-color ${appearance.patternColor ? 'on' : ''}" data-look-reset="patternColor" title="Use automatic colour">Auto</button>
                </span>
              </div>
              <div class="look-color-field">
                <span class="look-color-label">Accent colour</span>
                <span class="look-color-controls">
                  <input type="color" class="look-pick" id="lookPick_accentColor" value="${initialCh.accent}" aria-label="Accent colour picker" />
                  <input type="text" class="look-hex" id="lookHex_accentColor" value="${esc(appearance.accentColor || '')}" placeholder="${initialCh.accent}" maxlength="7" spellcheck="false" aria-label="Accent colour hex" />
                  <button type="button" class="look-reset-color ${appearance.accentColor ? 'on' : ''}" data-look-reset="accentColor" title="Use automatic colour">Auto</button>
                </span>
              </div>
            </div>
            <div class="field" style="margin-top:14px">
              <label>pattern</label>
              <div class="look-pills" id="lookPatterns">
                ${LOOK_PATTERNS.map(
                  ([v, l]) =>
                    `<button type="button" class="look-pill ${appearance.pattern === v ? 'sel' : ''}" data-pattern="${v}">${l}</button>`,
                ).join('')}
              </div>
            </div>
          </section>
          <section class="bs-sec look-sec">
            <div class="bs-sec-head"><h3>Face</h3></div>
            <div class="field">
              <label>eyes</label>
              <div class="look-pills" id="lookEyes">
                ${LOOK_EYES.map(
                  ([v, l]) =>
                    `<button type="button" class="look-pill ${appearance.eyes === v ? 'sel' : ''}" data-look-eyes="${v}">${l}</button>`,
                ).join('')}
              </div>
            </div>
            <div class="field">
              <label>eye size</label>
              <div class="look-pills" id="lookEyeSizes">
                ${LOOK_EYE_SIZES.map(
                  ([v, l]) =>
                    `<button type="button" class="look-pill ${appearance.eyeSize === v ? 'sel' : ''}" data-eye-size="${v}">${l}</button>`,
                ).join('')}
              </div>
            </div>
            <div class="look-colors">
              <div class="look-color-field">
                <span class="look-color-label">Eye colour</span>
                <span class="look-color-controls">
                  <input type="color" class="look-pick" id="lookPick_eyeColor" value="${initialCh.eye}" aria-label="Eye colour picker" />
                  <input type="text" class="look-hex" id="lookHex_eyeColor" value="${esc(appearance.eyeColor || '')}" placeholder="${initialCh.eye}" maxlength="7" spellcheck="false" aria-label="Eye colour hex" />
                  <button type="button" class="look-reset-color ${appearance.eyeColor ? 'on' : ''}" data-look-reset="eyeColor" title="Use automatic colour">Auto</button>
                </span>
              </div>
            </div>
            <div class="field" style="margin-top:14px">
              <label>mouth</label>
              <div class="look-pills" id="lookMouths">
                ${LOOK_MOUTHS.map(
                  ([v, l]) =>
                    `<button type="button" class="look-pill ${appearance.mouth === v ? 'sel' : ''}" data-mouth="${v}">${l}</button>`,
                ).join('')}
              </div>
            </div>
          </section>
          <section class="bs-sec look-sec">
            <div class="bs-sec-head"><h3>Full-character sets &amp; colour styles</h3></div>
            <div class="field">
              <label>full-character set</label>
              <div class="look-pills" id="lookCharacters">
                ${lookPillOptions([['none', 'None (custom look)']], LOOK_CHARACTERS, 'character', 'character', appearance.character)}
              </div>
            </div>
            <div class="field">
              <label>colour style</label>
              <div class="look-pills" id="lookStyles">
                ${lookPillOptions([['none', 'None (my colours)']], LOOK_STYLES, 'style', 'style', appearance.style)}
              </div>
            </div>
            <div class="sub">A full-character set dresses your bot as one complete character (hair, outfit and colours together). Colour styles recolour the body, pattern and accent.</div>
          </section>
          <section class="bs-sec look-sec">
            <div class="bs-sec-head"><h3>Headwear &amp; outfit</h3></div>
            <div class="field">
              <label>headwear</label>
              <div class="look-pills" id="lookTops">
                ${lookPillOptions(LOOK_TOPS, RARE_TOPS, 'top', 'top', appearance.top)}
              </div>
            </div>
            <div class="field">
              <label>outfit</label>
              <div class="look-pills" id="lookOutfits">
                ${lookPillOptions(LOOK_OUTFITS, RARE_OUTFITS, 'outfit', 'outfit', appearance.outfit)}
              </div>
            </div>
            <div class="field">
              <label>extras</label>
              <div class="look-toggles" id="lookExtras">
                ${lookExtraOptions}
              </div>
            </div>
            <div class="look-rare-note">Character sets, colour styles, headwear, outfits and extras are all included — <b>${CHEST_ITEMS.length}</b> looks available to customize.</div>
          </section>
          <section class="bs-sec look-sec">
            <div class="bs-sec-head"><h3>Walk style</h3></div>
            <div class="look-pills" id="lookWalks">
              ${LOOK_WALKS.map(
                ([v, l]) =>
                  `<button type="button" class="look-pill ${appearance.walk === v ? 'sel' : ''}" data-walk="${v}">${l}</button>`,
              ).join('')}
            </div>
          </section>
          <section class="bs-sec look-sec">
            <div class="bs-sec-head"><h3>Greeting animation</h3></div>
            <div class="sub">Your bot performs this above the message box when you click it. <b>Auto</b> picks from the eight base greetings; choose one to always play that act.</div>
            <div class="look-pills look-act-pills" id="lookActs">
              ${renderActOptions(appearance.act)}
            </div>
            <div class="look-act-summary" id="lookActSummary">${appearance.act === 'auto' ? `Auto · ${ownedActPool.length} greetings` : `Always plays: ${ACT_LABELS[appearance.act] || appearance.act}`}</div>
          </section>
          <details class="look-classic">
            <summary>Classic avatar basics</summary>
            <div class="look-classic-body">
              <div class="field">
                <label>classic shape</label>
                <div class="shape-row" id="botShapes">
                  ${[
                    ['round', 'Round'],
                    ['soft', 'Soft'],
                    ['square', 'Square'],
                  ]
                    .map(
                      ([v, l]) =>
                        `<button type="button" class="shape-pill" data-shape="${v}">${l}</button>`,
                    )
                    .join('')}
                </div>
              </div>
              <div class="field" style="margin-bottom:4px">
                <label>classic face</label>
                <div class="shape-row" id="botFaces">
                  ${AV_FACES.map(
                    ([v, l]) =>
                      `<button type="button" class="shape-pill" data-face="${v}">${l}</button>`,
                  ).join('')}
                </div>
              </div>
              <div class="sub">Older bots stored these three values. They still work and stay in sync with the look above.</div>
            </div>
          </details>
        </div>
        <div class="bs-pane ${st.tab === 'knowledge' ? '' : 'hidden'}" data-bspane="knowledge">
          <div class="field">
            <label>Instructions</label>
            <textarea id="botInstr" rows="12" placeholder="How should this bot behave?">${esc(st.instructions)}</textarea>
            <div class="sub">This is the bot's system prompt. It shapes how the bot talks, thinks and uses tools.</div>
          </div>
        </div>
        <div class="actions-row bs-actions">
          <button class="btn primary" id="saveBot">${isNew ? 'create bot' : 'save changes'}</button>
          ${!isNew && !child ? '<button class="btn danger" id="deleteBot">delete bot</button>' : ''}
        </div>
      </div>
    </div>
  `,
    'fomo-panel bs-panel',
  );

  const renderPreview = () => {
    clearTrial();
    const ch = resolveCharacter(previewSeed, appearance);
    const pv = $('#botPreview');
    if (pv) pv.innerHTML = avatarSvg(previewSeed, 92, true, '', appearance);
    const stageChar = $('#lookStageChar');
    if (stageChar) stageChar.innerHTML = avatarSvg(previewSeed, 164, true, '', appearance);
    const cover = $('#bsCover');
    if (cover) cover.style.background = botCoverGradient(bot.id || bot.name, appearance);
    $$('#botColors .swatch').forEach((el) => {
      const val = el.dataset.color === 'auto' ? null : Number(el.dataset.color);
      el.classList.toggle('sel', !appearance.bodyColor && val === appearance.color);
    });
    $$('#botShapes .shape-pill').forEach((el) =>
      el.classList.toggle('sel', el.dataset.shape === appearance.shape),
    );
    $$('#botFaces .shape-pill').forEach((el) =>
      el.classList.toggle('sel', el.dataset.face === appearance.face),
    );
    const syncPills = (sel, attr, val) =>
      $$(sel + ' .look-pill').forEach((el) => el.classList.toggle('sel', el.dataset[attr] === val));
    syncPills('#lookBuilds', 'build', appearance.build);
    syncPills('#lookPatterns', 'pattern', appearance.pattern);
    syncPills('#lookEyes', 'lookEyes', appearance.eyes);
    syncPills('#lookEyeSizes', 'eyeSize', appearance.eyeSize);
    syncPills('#lookMouths', 'mouth', appearance.mouth);
    syncPills('#lookTops', 'top', appearance.top);
    syncPills('#lookOutfits', 'outfit', appearance.outfit);
    syncPills('#lookCharacters', 'character', appearance.character);
    syncPills('#lookStyles', 'style', appearance.style);
    syncPills('#lookWalks', 'walk', appearance.walk);
    syncPills('#lookActs', 'act', appearance.act);
    const actSummary = $('#lookActSummary');
    if (actSummary) {
      actSummary.textContent =
        appearance.act === 'auto'
          ? `Auto · ${ownedActPool.length} greetings`
          : `Always plays: ${ACT_LABELS[appearance.act] || appearance.act}`;
    }
    $$('#lookExtras [data-look-flag]').forEach((el) => {
      el.checked = !!appearance[el.dataset.lookFlag];
    });
    const colorMap = { bodyColor: ch.body, patternColor: ch.pattern, accentColor: ch.accent, eyeColor: ch.eye };
    for (const [key, resolved] of Object.entries(colorMap)) {
      const pick = $('#lookPick_' + key);
      const hex = $('#lookHex_' + key);
      const reset = $('#panel [data-look-reset="' + key + '"]');
      if (pick) pick.value = resolved;
      if (hex) {
        hex.value = appearance[key] || '';
        hex.placeholder = resolved;
      }
      if (reset) reset.classList.toggle('on', !!appearance[key]);
    }
    renderStudio();
  };
  const studio = { cat: 'all', pack: 'all', q: '', sort: 'rarity', owned: 'all' };
  const studioRoot = $('#lookStudio');
  const membership = new Map(CHEST_ITEMS.map(item => [item.id, CHEST_GROUPS.filter(group =>
    CHEST_TIERS.some(t => t.group === group.id && t.pool?.includes(item.id)))]));
  const studioPacksFor = item => membership.get(item.id).map(g => g.id);
  const ownedStudioItems = itemsForOwnership(CHEST_ITEMS, ownedChestItems);
  const packIdsByItem = new Map(CHEST_ITEMS.map(item => [item.id, new Set(studioPacksFor(item))]));
  const packName = it => membership.get(it.id).at(-1)?.label || 'Collection';
  const studioEquipped = item => {
    if (appearance.character !== 'none' && item.kind !== 'character') return false;
    return item.kind === 'extra' ? !!appearance[item.value] : appearance[item.kind] === item.value;
  };
  const tryLook = item => {
    const copy = { ...appearance };
    if (item.kind !== 'character') copy.character = 'none';
    if (item.kind === 'extra') copy[item.value] = !studioEquipped(item);
    else copy[item.kind] = studioEquipped(item) ? (item.kind === 'top' ? 'antennae' : 'none') : item.value;
    return copy;
  };
  let wardrobe = { favorites: [], outfits: [] };
  let pending = false;
  const categoryItems = cat => CHEST_ITEMS.filter(item => {
    if (cat === 'all') return true;
    if (cat === 'masks') return /mask|helm|cowl|visor|blindfold|eyepatch/i.test(resolveCharacter(previewSeed, tryLookFor(item)).look.top + ' ' + item.value);
    if (cat === 'hair') return /hair/i.test(resolveCharacter(previewSeed, tryLookFor(item)).look.top);
    if (cat === 'back') return ['jetpack','wings','tail'].includes(item.value);
    if (cat === 'effects') return ['aura','sparkles'].includes(item.value);
    return item.kind === cat;
  });
  const tryLookFor = item => ({ [item.kind]: item.value });
  const categories = new Map($$('[data-studio-cat]',studioRoot).map(b => [b.dataset.studioCat, new Set(categoryItems(b.dataset.studioCat))]));
  const renderWardrobe = () => {
    $('#studioStats').innerHTML = `<span>${CHEST_ITEMS.length} looks available · ${CHEST_GROUPS.length} collections · ${wardrobe.favorites.length} favorites</span>`;
    const slots = CHEST_ITEMS.filter(studioEquipped);
    $('#studioSlots').innerHTML = slots.length ? slots.map(it => `<button type="button" class="btn sm" data-strip="${esc(it.id)}" title="Remove ${esc(it.name)}">${esc(it.name)} ×</button>`).join('') : 'Custom look';
    $('#studioSaved').innerHTML = wardrobe.outfits.map(o => `<div class="studio-saved-look"><button type="button" data-wear="${esc(o.id)}" title="Try ${esc(o.name)}">${avatarSvg(previewSeed,42,true,'',o.appearance)}<span>${esc(o.name)}</span></button><button type="button" data-erase="${esc(o.id)}" aria-label="Delete ${esc(o.name)}">×</button></div>`).join('');
    const item = chestItem(studio.selected);
    const detail = $('#studioDetail');
    detail.hidden = !item;
    if (!item) return;
    const eq = studioEquipped(item);
    const liked = wardrobe.favorites.includes(item.id);
    const mappedCharacter = ACCESSORY_CHARACTER_PREVIEW[item.id];
    const candidate = mappedCharacter ? { ...appearance, character: mappedCharacter } : (eq ? appearance : tryLook(item));
    const resolved = resolveCharacter(previewSeed, candidate).look;
    const pieces = item.kind === 'character' ? [resolved.top, resolved.outfit, ...[...LOOK_EXTRAS,...RARE_EXTRAS].filter(([k])=>resolved[k]).map(([k])=>k)].filter(v=>v && v!=='none') : [];
    const r = RARITIES[item.rarity] || RARITIES.common;
    detail.style.setProperty('--studio-tone',r.color);
    detail.innerHTML = `<div class="studio-fit">${avatarSvg(previewSeed,108,true,'',candidate)}</div>
      <div><small>${esc(packName(item))} · ${esc(r.label)} · ${eq ? 'Equipped' : 'Available'}</small>
      <h3>${esc(item.name)}</h3>
      <p>${esc(item.desc)}</p>
      ${pieces.length ? '<p data-pieces></p>' : ''}
      <div class="studio-ops"><button class="btn sm primary" type="button" data-equip="${esc(item.id)}">${eq ? 'Remove' : 'Equip'}</button>
      <button type="button" class="btn sm" data-favorite="${esc(item.id)}" aria-pressed="${liked}">${liked ? '★ Saved' : '☆ Favorite'}</button>
      <button type="button" class="btn sm" data-inspect>Try on stage</button></div></div>`;
    if (pieces.length) import('./look.js').then(({CHARACTER_TOPS, CHARACTER_OUTFITS}) => {
      if (studio.selected !== item.id || !detail.isConnected) return;
      const labels = new Map([...CHARACTER_TOPS,...CHARACTER_OUTFITS,...LOOK_TOPS,...LOOK_OUTFITS,...LOOK_EXTRAS,...RARE_EXTRAS]);
      const el = detail.querySelector('[data-pieces]');
      if (el) el.textContent = pieces.map(p=>labels.get(p)||p).join(' · ');
    });
  };
  const saveWardrobe = async (body) => {
    if (pending) return;
    pending = true;
    try {
      wardrobe = await api('/api/wardrobe',body ? { method:'POST', body } : {});
      if (!studioRoot.isConnected) return;
      if (body?.action === 'save') $('#outfitName').value = '';
      renderStudio();
    } catch (err) { toast(err.message,true); } finally { pending = false; }
  };
  const renderStudio = () => {
    const grid = $('#studioGrid');
    if (!grid) return;
    const rarityRank = { mythic: 5, legendary: 4, epic: 3, rare: 2, common: 1 };
    const kindOrder = { character: 0, style: 1, top: 2, outfit: 3, extra: 4 };
    const prog = $('#studioProgress');
    if (prog) prog.textContent = `${CHEST_ITEMS.length} looks`;
    $$('#lookStudio [data-studio-cat]').forEach((el) => {
      const cat = el.dataset.studioCat;
      const on = cat === studio.cat;
      el.classList.toggle('active', on);
      el.setAttribute('aria-selected', String(on));
      const pool = categories.get(cat) || new Set(); el.hidden = !pool.size;
      const got = [...pool].filter((it) => ownedChestItems.has(it.id)).length;
      el.innerHTML = `${esc(el.dataset.label || '')}<span class="studio-tab-n">${got}/${pool.size}</span>`;
    });
    const packsHost = $('#studioPacks');
    if (packsHost) {
          const chips = [{ id: 'all', label: 'All collections' }, ...CHEST_GROUPS.map((g) => ({ id: g.id, label: g.label }))];
      packsHost.innerHTML = chips
        .map((c) => {
          const pool = c.id === 'all' ? CHEST_ITEMS : CHEST_ITEMS.filter((it) => studioPacksFor(it).includes(c.id));
          const got = pool.filter((it) => ownedChestItems.has(it.id)).length;
          return `<button type="button" class="studio-pack${studio.pack === c.id ? ' active' : ''}" data-studio-pack="${esc(c.id)}" aria-pressed="${studio.pack === c.id}">${esc(c.label)} <span>${got}/${pool.length}</span></button>`;
        })
        .join('');
    }
    const q = studio.q.trim().toLowerCase();
    const sourceItems = ownedStudioItems;
    let items = sourceItems.filter((it) => {
      if (!categories.get(studio.cat).has(it)) return false;
      if (studio.owned==='favorites' && !wardrobe.favorites.includes(it.id)) return false;
      if (studio.owned==='equipped' && !studioEquipped(it)) return false;
      if (studio.pack !== 'all' && !packIdsByItem.get(it.id).has(studio.pack)) return false;
      if (q) {
        const hay = `${it.name} ${it.value} ${it.kind} ${CHEST_KIND_LABELS[it.kind] || ''} ${it.rarity} ${it.desc || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    items = items.slice().sort((a, b) => {
      const ar = rarityRank[a.rarity] || 0;
      const br = rarityRank[b.rarity] || 0;
      if (studio.sort === 'name') return a.name.localeCompare(b.name);
      if (studio.sort === 'kind') return (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9) || br - ar || a.name.localeCompare(b.name);
      return br - ar || (kindOrder[a.kind] ?? 9) - (kindOrder[b.kind] ?? 9) || a.name.localeCompare(b.name);
    });
    grid.innerHTML = items
      .map((it) => {
        const r = RARITIES[it.rarity] || RARITIES.common;
        const eq = studioEquipped(it);
        return `<button type="button" class="studio-card owned${eq ? ' equipped' : ''}" data-studio-item="${esc(it.id)}" data-studio-kind="${esc(it.kind)}" data-studio-value="${esc(it.value)}" style="--rarity-color:${r.color};--rarity-glow:${r.glow}" title="${esc(it.desc)}" aria-pressed="${eq}">
          <span class="studio-card-art">${chestItemArtImgHtml(it, 68)}</span>
          <span class="studio-card-name">${esc(it.name)}</span>
          <span class="studio-card-meta">${rarityPillHtml(it.rarity)}<em>${esc(CHEST_KIND_LABELS[it.kind] || it.kind)}</em></span>
          <small>${esc(packName(it))}</small>
          <span class="studio-card-state">${wardrobe.favorites.includes(it.id)?'★ ':''}${eq ? 'Equipped' : 'Available'}</span>
        </button>`;
      })
      .join('');
    const empty = $('#studioEmpty');
    if (empty) empty.hidden = items.length > 0;
    renderWardrobe();
  };
  // Keep the original tab label around so re-renders don't accumulate counts.
  $$('#lookStudio [data-studio-cat]').forEach((el) => {
    el.dataset.label = el.textContent.trim();
  });
  let flight;
  let previewItem;
  const clearTrial = () => {
    flight?.dispose();
    flight = null;
    previewItem = null;
    $('#studioTrial').hidden = true;
  };
  $('#studioTrial').onclick = () => renderPreview();
  $('#studioZoom').oninput = e => { $('#lookStageChar').style.scale = String(Number(e.target.value)/100); };
  $('#studioMirror').onclick = (e) => {
    const mirror = e.currentTarget.getAttribute('aria-pressed') !== 'true';
    e.currentTarget.setAttribute('aria-pressed',String(mirror));
    $('#lookStageChar').style.rotate = mirror ? 'y 180deg' : 'none';
  };
  $('#studioReturn').onclick = async () => {
    const settings = S.api.settings || {};
    if (settings.reducedMotion || settings.companionAnimations === false) return toast('Enable companion motion in Settings for this preview.');
    const {liftCompanion,motionProfile} = await import('./companion-motion.js');
    if (!studioRoot.isConnected) return;
    flight?.dispose();
    const anchor = $('#studioAnchor');
    const look = previewItem ? tryLook(previewItem) : appearance;
    anchor.innerHTML = '<div class="companion-stage"><div class="companion-art">'+avatarSvg(previewSeed,58,true,'',look)+'</div></div>';
    const motion = flight = liftCompanion(anchor,anchor.firstChild,motionProfile({appearance:look}),false);
    motion.hold(innerWidth*.68,innerHeight*.32,0);
    motion.release(330,-250,()=>{},()=>{ motion.dispose(); if (flight===motion) flight=null; });
  };
  $('#saveOutfit').onclick = () => saveWardrobe({action:'save', name:$('#outfitName').value, appearance});
  studioRoot.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const d = btn.dataset;
    if (d.studioCat) studio.cat = d.studioCat;
    else if (d.studioPack) studio.pack = d.studioPack;
    else if (d.studioItem) studio.selected = d.studioItem;
    else if (d.favorite) return saveWardrobe({action:'favorite',id:d.favorite,on:!wardrobe.favorites.includes(d.favorite)});
    else if (d.erase) {
      if (confirm('Remove this saved outfit? Agents wearing it keep their look.')) saveWardrobe({action:'remove',id:d.erase});
      return;
    } else if (d.wear) {
      const outfit = wardrobe.outfits.find(o => o.id===d.wear);
      if (outfit) { Object.assign(appearance,normalizeAppearance(outfit.appearance,previewSeed)); renderPreview(); $('#lookStage').scrollIntoView({block:'nearest'}); }
      return;
    } else if (d.equip || d.strip) {
      const item = chestItem(d.equip || d.strip);
      if (!item) return;
      Object.assign(appearance,tryLook(item));
      renderPreview();
      $('#lookStage').scrollIntoView({block:'nearest'});
      return;
    } else if ('inspect' in d) {
      const item = chestItem(studio.selected);
      if (!item) return;
      previewItem = studioEquipped(item) ? null : item;
      $('#lookStageChar').innerHTML = avatarSvg(previewSeed,164,true,'',previewItem ? tryLook(item) : appearance);
      $('#studioTrial').hidden = !previewItem;
      $('#lookStage').scrollIntoView({block:'nearest'});
      return;
    } else return;
    if (d.studioItem) { renderWardrobe(); $('#studioDetail').scrollIntoView({block:'nearest'}); }
    else { studio.selected = null; renderStudio(); }
  });
  saveWardrobe();
  $('#studioSearch')?.addEventListener('input', (e) => { studio.q = e.target.value || ''; renderStudio(); });
  $('#studioSort')?.addEventListener('change', (e) => { studio.sort = e.target.value; renderStudio(); });
  $('#studioOwned')?.addEventListener('change', (e) => { studio.owned = e.target.value; renderStudio(); });

  const renderEfficiency = () => {
    const eff = efficiencyInfo(st.efficiency);
    $$('#botEfficiency [data-bot-efficiency]').forEach((el) =>
      el.classList.toggle('sel', el.dataset.botEfficiency === eff.id),
    );
    const note = $('#botEfficiencyNote');
    const maxTok = Number(eff.maxOutputTokens) || 0;
    if (note)
      note.textContent = `${eff.label} · ${eff.tokenScale ?? 1}× hosted tokens${maxTok ? ` · up to ${maxTok.toLocaleString()} / reply` : ''}`;
    const desc = $('#botEfficiencyDesc');
    if (desc) desc.textContent = eff.desc || '';
  };
  renderPreview();
  renderEfficiency();

  const botScopeId = botId || null;
  const renderApps = () => {
    const host = $('#bsApps');
    if (!host) return;
    const payload =
      st.botCatalog ||
      (botScopeId && S.api.connectors?.botId === botScopeId ? S.api.connectors : null) ||
      (!botScopeId ? S.api.connectors : null);
    if (botScopeId && !payload) {
      host.innerHTML = '<div class="bs-apps-empty">Loading apps and accounts...</div>';
      return;
    }
    const catalog = payload?.catalog ?? [];
    const connected = catalog.filter((c) => c.connected);
    if (!connected.length) {
      host.innerHTML = botScopeId
        ? '<div class="bs-apps-empty">No accounts yet. <button type="button" class="bs-link" data-bs-connect>Connect apps</button> to give this Bot its own login for Gmail, GitHub, Slack and more.</div>'
        : '<div class="bs-apps-empty">No accounts yet. Create this Bot, then open it again to add accounts that belong only to it. <button type="button" class="bs-link" data-bs-connect>Connect apps</button> to add an account you share with your bots.</div>';
      return;
    }
    host.innerHTML = connected
      .map((c) => {
        const on = st.connectors[c.id] !== false;
        const acctList = Array.isArray(c.accounts) ? c.accounts : [];
        const accts = acctList.length;
        const names = acctList.map((a) => a.label || a.email || 'Account').filter(Boolean);
        const shown = names.slice(0, 2).join(', ') + (names.length > 2 ? ` +${names.length - 2} more` : '');
        const own = acctList.filter((a) => a.botId && a.botId === botScopeId).length;
        const shared = acctList.length - own;
        const kind = own && shared
          ? `${own} just for this Bot, ${shared} shared`
          : own
            ? own === 1 ? 'just for this Bot' : `${own} just for this Bot`
            : 'shared with this Bot';
        const meta = `${accts} account${accts === 1 ? '' : 's'}${shown ? `: ${shown}` : ''} (${kind}) - ${on ? 'Available to this Bot' : 'Off for this Bot'}`;
        let selector = '';
        if (botScopeId && acctList.length > 1) {
          const activeId = st.activeAccounts?.[c.id] || acctList[0].id;
          selector = `<select class="bs-acct-select" data-bs-active-account="${esc(c.id)}" title="Default ${esc(c.name)} account for this Bot">${acctList
            .map((a) => `<option value="${esc(a.id)}" ${a.id === activeId ? 'selected' : ''}>${esc(a.label || a.email || 'Account')}${a.botId === botScopeId ? ' (own)' : ' (shared)'}</option>`)
            .join('')}</select>`;
        }
        return `<div class="bs-app-row ${on ? '' : 'off'}" data-bs-app="${esc(c.id)}">
          <span class="bs-app-ic" style="background:${esc(c.col || '#3a3a44')};color:${glyphInk(c.col)}">${esc(c.glyph || c.name.slice(0, 1))}</span>
          <span class="bs-app-main"><b>${esc(c.name)}</b><em title="${esc(meta)}">${esc(meta)}</em>${selector}</span>
          <button type="button" class="bs-switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" data-bs-app-toggle="${esc(c.id)}" title="Use ${esc(c.name)} with this Bot"><span></span></button>
        </div>`;
      })
      .join('');
  };
  renderApps();
  const loadBotCatalog = async () => {
    if (!botScopeId) return;
    if (S.api.connectors?.botId === botScopeId) {
      st.botCatalog = S.api.connectors;
      renderApps();
      return;
    }
    try {
      const data = await api(`/api/connectors?botId=${encodeURIComponent(botScopeId)}`);
      if (S.botEditor !== st) return;
      st.botCatalog = data;
      renderApps();
    } catch {
      if (S.botEditor === st) renderApps();
    }
  };
  loadBotCatalog();

  // tabs
  const setTab = (tab) => {
    st.tab = tab === 'knowledge' || tab === 'look' ? tab : 'settings';
    $$('#panel .bs-tab').forEach((b) => {
      const on = b.dataset.bstab === st.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    $$('#panel .bs-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.bspane !== st.tab));
  };
  $$('#panel .bs-tab').forEach((el) =>
    el.addEventListener('click', () => setTab(el.dataset.bstab)),
  );
  $('#openLookTab')?.addEventListener('click', () => setTab('look'));
  $('#botPreview')?.addEventListener('click', () => setTab('look'));

  // look preview motion
  const setLookAnim = (anim) => {
    const mode = ['walk', 'idle', 'talk'].includes(anim) ? anim : 'walk';
    const stage = $('#lookStage');
    if (stage) stage.dataset.anim = mode;
    $$('#lookStage [data-look-anim]').forEach((el) =>
      el.classList.toggle('active', el.dataset.lookAnim === mode),
    );
  };
  $$('#lookStage [data-look-anim]').forEach((el) =>
    el.addEventListener('click', () => setLookAnim(el.dataset.lookAnim)),
  );

  // appearance
  $$('#botColors .swatch').forEach((el) =>
    el.addEventListener('click', () => {
      appearance.color = el.dataset.color === 'auto' ? null : Number(el.dataset.color);
      appearance.bodyColor = null;
      renderPreview();
    }),
  );
  $$('#botShapes .shape-pill').forEach((el) =>
    el.addEventListener('click', () => {
      appearance.shape = el.dataset.shape;
      appearance.build = BUILD_FROM_SHAPE[appearance.shape] || 'chubby';
      renderPreview();
    }),
  );
  $$('#botFaces .shape-pill').forEach((el) =>
    el.addEventListener('click', () => {
      appearance.face = el.dataset.face;
      appearance.eyes = EYES_FROM_FACE[appearance.face] || 'bright';
      appearance.mouth = MOUTH_FROM_FACE[appearance.face] || 'none';
      renderPreview();
    }),
  );
  const bindLookPills = (sel, attr, apply) => {
      $$(sel + ' .look-pill').forEach((el) =>
        el.addEventListener('click', () => {
        apply(el.classList.contains('locked') ? el.dataset.lockedRemove : el.dataset[attr]);
        renderPreview();
      }),
    );
  };
  bindLookPills('#lookBuilds', 'build', (v) => {
    appearance.build = v;
    appearance.shape = SHAPE_FROM_BUILD[v] || 'round';
  });
  bindLookPills('#lookPatterns', 'pattern', (v) => {
    appearance.pattern = v;
  });
  bindLookPills('#lookEyes', 'lookEyes', (v) => {
    appearance.eyes = v;
    appearance.face = FACE_FROM_EYES[v] || 'classic';
  });
  bindLookPills('#lookEyeSizes', 'eyeSize', (v) => {
    appearance.eyeSize = v;
  });
  bindLookPills('#lookMouths', 'mouth', (v) => {
    appearance.mouth = v;
  });
  bindLookPills('#lookTops', 'top', (v) => {
    appearance.top = v;
  });
  bindLookPills('#lookOutfits', 'outfit', (v) => {
    appearance.outfit = v;
  });
  bindLookPills('#lookCharacters', 'character', (v) => {
    appearance.character = v;
  });
  bindLookPills('#lookStyles', 'style', (v) => {
    appearance.style = v;
  });
  bindLookPills('#lookWalks', 'walk', (v) => {
    appearance.walk = v;
  });
  /* Greeting animation preview on the look stage. */
  let lookActTimer = 0;
  const clearLookAct = () => {
    if (lookActTimer) clearTimeout(lookActTimer);
    lookActTimer = 0;
    const host = $('#lookStageChar');
    if (host) host.classList.remove('is-waking', ...ACT_CLASSES);
  };
  const playLookAct = (actOverride = null) => {
    const host = $('#lookStageChar');
    if (!host) return;
    clearLookAct();
    let act = actOverride || appearance.act;
    if (!act || act === 'auto') {
      act = ownedActPool[Math.floor(Math.random() * ownedActPool.length)] || 'wave';
    }
    const usable = ownedActPool.includes(act) ? act : 'wave';
    void host.offsetWidth;
    host.classList.add('is-waking', `act-${usable}`);
    lookActTimer = setTimeout(() => {
      lookActTimer = 0;
      const el = $('#lookStageChar');
      if (el) el.classList.remove('is-waking', ...ACT_CLASSES);
    }, WAKE_MS);
  };
  $('#lookPlayAct')?.addEventListener('click', () => playLookAct());
  $$('#lookActs .look-pill').forEach((el) =>
    el.addEventListener('click', () => {
      appearance.act = el.dataset.act;
      renderPreview();
      playLookAct(el.dataset.act);
    }),
  );
  $$('#lookExtras [data-look-flag]').forEach((el) =>
    el.addEventListener('change', () => {
      if (el.disabled) {
        el.checked = !!appearance[el.dataset.lookFlag];
        return;
      }
      appearance[el.dataset.lookFlag] = el.checked;
      renderPreview();
    }),
  );
  for (const key of ['bodyColor', 'patternColor', 'accentColor', 'eyeColor']) {
    const pick = $('#lookPick_' + key);
    const hex = $('#lookHex_' + key);
    pick?.addEventListener('input', () => {
      appearance[key] = cleanHexColor(pick.value) || null;
      renderPreview();
    });
    hex?.addEventListener('change', () => {
      const v = hex.value.trim();
      if (!v) appearance[key] = null;
      else {
        const clean = cleanHexColor(v);
        if (clean) appearance[key] = clean;
      }
      renderPreview();
    });
    hex?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        hex.blur();
      }
    });
    $('#panel [data-look-reset="' + key + '"]')?.addEventListener('click', () => {
      appearance[key] = null;
      renderPreview();
    });
  }
  $('#lookReset')?.addEventListener('click', () => {
    const fresh = normalizeAppearance(DEFAULT_BOT_APPEARANCE, previewSeed);
    Object.assign(appearance, fresh);
    renderPreview();
  });
  $('#lookRandomize')?.addEventListener('click', () => {
    const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)][0];
    const randomHex = () =>
      hslToHexColor(Math.floor(Math.random() * 360), 58 + Math.random() * 26, 56 + Math.random() * 14);
    const ownedTops = [
      ...LOOK_TOPS,
      ...RARE_TOPS.filter(([v]) => ownsRare('top', v)),
    ];
    const ownedOutfits = [
      ...LOOK_OUTFITS,
      ...RARE_OUTFITS.filter(([v]) => ownsRare('outfit', v)),
    ];
    const ownedChars = LOOK_CHARACTERS.filter(([v]) => ownsRare('character', v));
    const ownedStyles = LOOK_STYLES.filter(([v]) => ownsRare('style', v));
    const extras = {};
    for (const [k] of RARE_EXTRAS) extras[k] = ownsRare('extra', k) && Math.random() < 0.16;
    const fresh = normalizeAppearance(
      {
        color: Math.random() < 0.55 ? null : Math.floor(Math.random() * AV_PALETTE.length),
        build: pickOne(LOOK_BUILDS),
        pattern: pickOne(LOOK_PATTERNS),
        bodyColor: Math.random() < 0.45 ? randomHex() : null,
        patternColor: null,
        accentColor: Math.random() < 0.3 ? randomHex() : null,
        eyeColor: Math.random() < 0.3 ? randomHex() : null,
        eyes: pickOne(LOOK_EYES),
        eyeSize: pickOne(LOOK_EYE_SIZES),
        mouth: pickOne(LOOK_MOUTHS),
        top: pickOne(ownedTops),
        outfit: pickOne(ownedOutfits),
        walk: pickOne(LOOK_WALKS),
        style: ownedStyles.length && Math.random() < 0.5 ? pickOne(ownedStyles) : 'none',
        character: ownedChars.length && Math.random() < 0.28 ? pickOne(ownedChars) : 'none',
        blush: Math.random() < 0.5,
        freckles: Math.random() < 0.3,
        glasses: Math.random() < 0.25,
        tail: Math.random() < 0.35,
        wings: Math.random() < 0.2,
        sparkles: Math.random() < 0.35,
        ...extras,
        act: appearance.act || 'auto',
      },
      previewSeed,
    );
    Object.assign(appearance, fresh);
    renderPreview();
  });

  // efficiency level
  $$('#botEfficiency [data-bot-efficiency]').forEach((el) =>
    el.addEventListener('click', () => {
      st.efficiency = el.dataset.botEfficiency;
      renderEfficiency();
    }),
  );

  // tagline + name
  $('#botTagline')?.addEventListener('input', (e) => {
    st.tagline = e.target.value;
  });
  $('#botName')?.addEventListener('input', (e) => {
    st.name = e.target.value;
  });

  // connectors
  const leaveForConnectApps = () => {
    S.pendingBotEditor = { botId: botId || null, draft: captureBotDraft() };
    closeOverlay();
    openConnectApps({ botId: botId || null, returnToEditor: true });
  };
  $('#bsConnectApps')?.addEventListener('click', leaveForConnectApps);
  $('#bsShareOwn')?.addEventListener('change', (e) => {
    st.shareOwn = e.target.checked;
  });
  $('#bsApps')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-bs-connect]')) return leaveForConnectApps();
    const btn = e.target.closest('[data-bs-app-toggle]');
    if (!btn) return;
    const id = btn.dataset.bsAppToggle;
    if (st.connectors[id] === false) delete st.connectors[id];
    else st.connectors[id] = false;
    renderApps();
  });
  $('#bsApps')?.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-bs-active-account]');
    if (!sel) return;
    st.activeAccounts = { ...(st.activeAccounts || {}) };
    if (sel.value) st.activeAccounts[sel.dataset.bsActiveAccount] = sel.value;
    else delete st.activeAccounts[sel.dataset.bsActiveAccount];
  });

  // voice
  $('#bsVoice')?.addEventListener('click', (e) => {
    const anchor = e.currentTarget;
    openVoicePicker(anchor, botId || null, {
      voice: st.voice,
      speed: st.voiceSpeed,
      onChange: ({ voice: vid, speed }) => {
        st.voice = vid;
        st.voiceSpeed = speed;
        const label = $('[data-voice-label]', anchor);
        if (label) label.textContent = voiceById(vid).name;
      },
    });
  });

  // devices: bot's computer power
  if (!isNew) {
    let compState = null;
    const updateCompUI = () => {
      const statusEl = $('#bsCompStatus');
      const btn = $('#bsCompAwake');
      if (!statusEl || !btn) return;
      const awake = compState?.power === 'awake';
      statusEl.textContent = awake ? 'Awake' : 'Asleep';
      statusEl.classList.toggle('awake', awake);
      btn.classList.toggle('on', awake);
      btn.setAttribute('aria-checked', String(awake));
    };
    fetch(`/api/bots/${encodeURIComponent(botId)}/computer`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (S.botEditor === st && d?.computer) {
          compState = d.computer;
          updateCompUI();
        }
      })
      .catch(() => {});
    try {
      const es = new EventSource(`/api/bots/${encodeURIComponent(botId)}/computer/events`);
      S.botEditorES = es;
      es.onmessage = (e) => {
        if (S.botEditor !== st) return;
        let ev;
        try {
          ev = JSON.parse(e.data);
        } catch {
          return;
        }
        if (ev.type === 'computer' && ev.state) {
          compState = ev.state;
          updateCompUI();
        }
      };
    } catch {
      /* ignore */
    }
    $('#bsCompAwake')?.addEventListener('click', async () => {
      const awake = compState?.power === 'awake';
      try {
        const d = await api(`/api/bots/${encodeURIComponent(botId)}/computer/${awake ? 'sleep' : 'wake'}`, {
          method: 'POST',
          body: {},
        });
        if (d.computer) {
          compState = d.computer;
          updateCompUI();
        }
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  const tplSelect = $('#botTemplate');
  tplSelect?.addEventListener('change', () => {
    const tpl = S.api.templates.find((t) => t.id === tplSelect.value);
    if (tpl) {
      if (!$('#botName').value) $('#botName').placeholder = tpl.name;
      st.instructions = tpl.instructions;
      const instr = $('#botInstr');
      if (instr) instr.value = tpl.instructions;
    }
  });

  $('#openModelSettings')?.addEventListener('click', () => {
    closeOverlay();
    openSettings('model');
  });

  $('#saveBot').addEventListener('click', async () => {
    const payload = {
      name: $('#botName').value.trim() || st.name.trim() || 'New bot',
      tagline: ($('#botTagline')?.value ?? st.tagline).trim(),
      instructions: ($('#botInstr')?.value ?? st.instructions).trim(),
      appearance: { ...appearance },
      efficiency: st.efficiency,
      voice: st.voice,
      voiceSpeed: st.voiceSpeed,
      shareOwnConnectors: st.shareOwn,
      connectors: Object.fromEntries(Object.entries(st.connectors).filter(([, v]) => v === false)),
      activeAccounts: { ...(st.activeAccounts || {}) },
    };
    try {
      if (isNew) {
        const template = $('#botTemplate')?.value ?? 'blank';
        const { bot: created } = await api('/api/bots', { method: 'POST', body: { ...payload, template } });
        S.botId = created.id;
        S.groupId = null;
        S.sessionId = null;
        S.pane = 'sessions';
        S.pendingBotEditor = null;
        closeOverlay();
        await refresh();
        toast('bot created');
      } else {
        if (child) {
          await api('/api/family/children/' + botId + '/update', {method:'POST', body:{name:payload.name, tagline:payload.tagline, appearance:payload.appearance}});
          S.pendingBotEditor = null;
          await refresh();
          return openWork('family');
        }
        await api(`/api/bots/${botId}`, { method: 'PATCH', body: payload });
        S.pendingBotEditor = null;
        closeOverlay();
        await refresh();
        toast('saved');
      }
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#deleteBot')?.addEventListener('click', async () => {
    if (!confirm(`Delete "${bot.name}" and all its chats?`)) return;
    await api(`/api/bots/${botId}`, { method: 'DELETE' });
    S.botId = null;
    S.pendingBotEditor = null;
    closeOverlay();
    await refresh();
    toast('bot deleted');
  });
}

/* ---------------- group editor ---------------- */

function openGroupEditor(groupId) {
  S.overlay = 'group';
  const group = S.api.groups?.find((g) => g.id === groupId) ?? null;
  const isNew = !group;
  const selected = new Set(group?.botIds ?? []);
  const bots = S.api.bots;

  openOverlay(`
    <div class="panel-head">
      <h2>${isNew ? 'new group' : `edit group — ${esc(group.name)}`}</h2>
      <button class="close">esc</button>
    </div>
    <div class="panel-body">
      <div class="field">
        <label>group name</label>
        <input type="text" id="grpName" value="${esc(group?.name ?? '')}" placeholder="e.g. Launch squad" maxlength="80" />
      </div>
      <div class="field">
        <label>bots in this group <span class="opt">pick at least two</span></label>
        <div class="member-list" id="grpMembers">
          ${
            bots.length
              ? bots
                  .map(
                    (b) => `
            <label class="member-row">
              <input type="checkbox" value="${esc(b.id)}" ${selected.has(b.id) ? 'checked' : ''} />
              <span class="member-ava">${avatarSvg(b.id, 38, true, '', b.appearance)}</span>
              <span class="member-main">
                <span class="member-name">${esc(b.name)}</span>
                <span class="member-sub">${esc(b.tagline || plainPreview(b.instructions, 60) || 'No instructions')}</span>
              </span>
              <span class="member-model">${esc(shortModelName(b.model))}</span>
            </label>`,
                  )
                  .join('')
              : '<div class="pane-empty">Create at least two bots first.</div>'
          }
        </div>
        <div class="sub">This is where your bots come together. Every bot answers each message in turn and can see what teammates already said, while keeping its own workspace and memory. The model is shared and set once in Settings → Model.</div>
      </div>
      <div class="actions-row">
        <button class="btn primary" id="saveGroup">${isNew ? 'create group' : 'save'}</button>
        ${!isNew ? '<button class="btn danger" id="deleteGroup">delete group</button>' : ''}
      </div>
    </div>
  `);

  $('#saveGroup').addEventListener('click', async () => {
    const name = $('#grpName').value.trim();
    const botIds = $$('#grpMembers input:checked').map((i) => i.value);
    if (!name) return toast('give the group a name', true);
    if (botIds.length < 2) return toast('pick at least two bots', true);
    try {
      if (isNew) {
        const { group: created, session } = await api('/api/groups', {
          method: 'POST',
          body: { name, botIds },
        });
        S.api = await api('/api/state');
        S.groupId = created.id;
        S.botId = null;
        S.sessionId = session.id;
        S.pane = 'groups';
        closeOverlay();
        await refresh();
        toast('group created');
      } else {
        await api(`/api/groups/${groupId}`, { method: 'PATCH', body: { name, botIds } });
        S.api = await api('/api/state');
        if (S.groupId === groupId) renderAll();
        else renderPane();
        closeOverlay();
        toast('group saved');
      }
    } catch (err) {
      toast(err.message, true);
    }
  });

  $('#deleteGroup')?.addEventListener('click', async () => {
    if (!confirm(`Delete group "${group.name}" and its group chats? The bots are kept.`)) return;
    await api(`/api/groups/${groupId}`, { method: 'DELETE' });
    if (S.groupId === groupId) {
      S.groupId = null;
      S.botId = null;
      S.sessionId = null;
      const remaining = (S.api.groups ?? []).filter((g) => g.id !== groupId);
      closeOverlay();
      if (remaining.length) {
        await switchGroup(remaining[0].id);
      } else {
        S.pane = 'sessions';
        await refresh();
      }
    } else {
      closeOverlay();
      await refresh();
    }
    toast('group deleted');
  });
}

/* ---------------- routines panel ---------------- */

async function openRoutines() {
  S.overlay = 'routines';
  S.api = await api('/api/state');
  const routines = S.api.routines.filter((r) => r.botId === S.botId);
  const runsByRoutine = {};
  for (const run of S.api.runs) {
    (runsByRoutine[run.routineId] ??= []).push(run);
  }

  openOverlay(`
    <div class="panel-head">
      <h2>routines</h2>
      <span class="hint">bot — ${esc(currentBot()?.name ?? '')}</span>
      <button class="close">esc</button>
    </div>
    <div class="panel-body">
      ${routines
        .map((r) => {
          const runs = (runsByRoutine[r.id] ?? []).slice(-3).reverse();
          return `
          <div class="routine-card" data-routine="${esc(r.id)}">
            <div class="top">
              <span class="dot ${r.enabled ? 'on' : 'paused'}"></span>
              <span class="name">${esc(r.name)}</span>
              <span class="sched">${esc(r.scheduleText)}${r.nextRunAt && r.enabled ? ` · next ${listTime(new Date(r.nextRunAt).toISOString())}` : ''}</span>
              <span class="spacer"></span>
              <button class="btn sm primary" data-run="${esc(r.id)}">run</button>
              <button class="btn sm" data-toggle="${esc(r.id)}">${r.enabled ? 'pause' : 'resume'}</button>
              <button class="btn sm danger" data-del="${esc(r.id)}">delete</button>
            </div>
            <div class="prompt">${esc(r.prompt)}</div>
            ${runs
              .map(
                (run) => `
              <div class="run-row">
                <span class="${run.ok ? 'ok' : 'bad'}">${run.ok ? 'ok' : 'err'}</span>
                <span>${listTime(run.startedAt)}</span>
                <span class="out">${esc(run.ok ? run.output || '(empty)' : run.error || 'failed')}</span>
              </div>`,
              )
              .join('')}
          </div>`;
        })
        .join('')}

      <div class="routine-card" id="newRoutineCard">
        <div class="top"><span class="name">new routine</span></div>
        <div class="field" style="margin-top:8px">
          <label>name</label>
          <input type="text" id="rtName" placeholder="e.g. Morning brief" />
        </div>
        <div class="field">
          <label>prompt</label>
          <textarea id="rtPrompt" rows="3" placeholder="What should the bot do each time?"></textarea>
        </div>
        <div class="field-row">
          <div class="field">
            <label>schedule</label>
            <select id="rtKind">
              <option value="manual">on demand</option>
              <option value="interval">every N minutes</option>
              <option value="daily">daily at</option>
            </select>
          </div>
          <div class="field" id="rtIntervalWrap" style="display:none">
            <label>minutes</label>
            <input type="number" id="rtMinutes" value="60" min="1" />
          </div>
          <div class="field" id="rtDailyWrap" style="display:none">
            <label>time (HH:MM)</label>
            <input type="text" id="rtTime" value="09:00" />
          </div>
        </div>
        <div class="actions-row">
          <button class="btn primary" id="addRoutine">add routine</button>
        </div>
      </div>
    </div>
  `);

  const kind = $('#rtKind');
  kind.addEventListener('change', () => {
    $('#rtIntervalWrap').style.display = kind.value === 'interval' ? '' : 'none';
    $('#rtDailyWrap').style.display = kind.value === 'daily' ? '' : 'none';
  });

  $('#addRoutine').addEventListener('click', async () => {
    const k = kind.value;
    let schedule = { kind: 'manual' };
    if (k === 'interval') schedule = { kind: 'interval', minutes: Number($('#rtMinutes').value) || 60 };
    if (k === 'daily') {
      const [h, m] = ($('#rtTime').value || '09:00').split(':').map(Number);
      schedule = { kind: 'daily', hour: h || 9, minute: m || 0 };
    }
    await api('/api/routines', {
      method: 'POST',
      body: {
        botId: S.botId,
        name: $('#rtName').value.trim() || 'Routine',
        prompt: $('#rtPrompt').value.trim(),
        schedule,
      },
    });
    toast('routine added');
    openRoutines();
  });

  $$('#panel [data-run]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      btn.textContent = '…';
      btn.disabled = true;
      const res = await api(`/api/routines/${btn.dataset.run}/run`, { method: 'POST' });
      toast(res.run.ok ? 'run finished' : `run failed: ${res.run.error}`, !res.run.ok);
      openRoutines();
    }),
  );
  $$('#panel [data-toggle]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const r = S.api.routines.find((x) => x.id === btn.dataset.toggle);
      await api(`/api/routines/${r.id}`, { method: 'PATCH', body: { enabled: !r.enabled } });
      openRoutines();
    }),
  );
  $$('#panel [data-del]').forEach((btn) =>
    btn.addEventListener('click', async () => {
      await api(`/api/routines/${btn.dataset.del}`, { method: 'DELETE' });
      openRoutines();
    }),
  );
}

/* ------------------------------------------------------------------ */
/* bot profile panel (Activity / Library)                              */
/* ------------------------------------------------------------------ */

const ACTIVITY_ICONS = {
  chat: '💬',
  routine: '⏰',
  computer: '🖥',
  connector: '🔌',
  file: '📄',
  library: '📸',
  system: '✦',
};

const CONNECTOR_CATS = [
  'Password managers',
  'Productivity',
  'Communication',
  'Design & media',
  'Developer tools',
  'Finance',
  'Marketing & sales',
  'Customer support',
];

function timeAgo(iso) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  if (diff < 45_000) return 'just now';
  if (diff < 3_600_000) return `${Math.max(1, Math.round(diff / 60_000))}m ago`;
  if (diff < 86_400_000) return `${Math.max(1, Math.round(diff / 3_600_000))}h ago`;
  const d = new Date(t);
  if (diff < 7 * 86_400_000) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fmtDateTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function fmtDate(iso) {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function voiceById(id) {
  const list = S.api?.voices ?? [];
  return (
    list.find((v) => v.id === id) ||
    list.find((v) => v.id === 'liora') ||
    list[0] || { id: 'liora', name: 'Liora', desc: 'Warm & bright', pitch: 1.12, rate: 1.0 }
  );
}

/** Pick a readable ink colour for a connector logo tile background. */
function glyphInk(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#fff';
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.62 ? '#15161a' : '#fff';
}

function shadeHex(hex, amt = 0.45) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return 'rgb(24, 25, 30)';
  const n = parseInt(m[1], 16);
  const r = Math.round(((n >> 16) & 255) * (1 - amt));
  const g = Math.round(((n >> 8) & 255) * (1 - amt));
  const b = Math.round((n & 255) * (1 - amt));
  return `rgb(${r}, ${g}, ${b})`;
}

function botCoverGradient(seed, appearance) {
  const ch = resolveCharacter(seed, appearance);
  const base = ch.bodyShade;
  return `radial-gradient(120% 170% at 16% -10%, ${base} 0%, ${shadeHex(base, 0.4)} 42%, #111217 82%), linear-gradient(120deg, ${shadeHex(base, 0.22)}, #111217)`;
}

function persistSuggestHidden() {
  try {
    localStorage.setItem('noru.suggestHidden', JSON.stringify([...S.suggestHidden]));
  } catch {
    /* ignore */
  }
}

function closeComputerStream() {
  if (S.comp?.es) {
    try {
      S.comp.es.close();
    } catch {
      /* ignore */
    }
  }
  S.comp = { botId: null, state: null, es: null };
}

function syncBotPanel() {
  const bot = !S.groupId ? currentBot() : null;
  if (!bot) {
    closeComputerStream();
    S.activity = { botId: null, items: [] };
    if (S.library.botId) S.library = { botId: null, items: [], query: '', loaded: false, loading: false };
    return;
  }
  ensureComputerStream(bot.id);
}

function ensureComputerStream(botId) {
  if (S.comp.botId === botId && S.comp.es) return;
  closeComputerStream();
  S.comp = { botId, state: null, es: null };
  S.activity = { botId, items: [] };
  const keepQuery = S.library.botId === botId ? S.library.query : '';
  S.library = { botId, items: [], query: keepQuery, loaded: false, loading: false };

  fetch(`/api/bots/${encodeURIComponent(botId)}/computer`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d?.computer && S.comp.botId === botId) {
        S.comp.state = d.computer;
        updateBotPanelComputer();
      }
    })
    .catch(() => {});

  fetch(`/api/bots/${encodeURIComponent(botId)}/activity?limit=40`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (S.comp.botId !== botId || !Array.isArray(d?.activity)) return;
      S.activity = { botId, items: d.activity };
      renderBotActivityList();
    })
    .catch(() => {});

  try {
    const es = new EventSource(`/api/bots/${encodeURIComponent(botId)}/computer/events`);
    S.comp.es = es;
    es.onmessage = (e) => {
      if (S.comp.botId !== botId) return;
      let ev;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      if (ev.type === 'computer' && ev.state) {
        S.comp.state = ev.state;
        updateBotPanelComputer();
      } else if (ev.type === 'activity' && ev.item) {
        const items = S.activity.botId === botId ? S.activity.items : [];
        if (!items.some((x) => x.id === ev.item.id)) items.unshift(ev.item);
        S.activity = { botId, items: items.slice(0, 80) };
        renderBotActivityList();
      } else if (ev.type === 'library') {
        if (S.library.botId !== botId) loadBotLibrary(botId);
        else if (S.overlay !== 'library-item') loadBotLibrary(botId);
      }
    };
  } catch {
    /* ignore */
  }
}

async function loadBotLibrary(botId) {
  if (S.library.botId !== botId) {
    S.library = { botId, items: [], query: '', loaded: false, loading: false };
  }
  if (S.library.loading) return;
  S.library.loading = true;
  try {
    const d = await api(`/api/bots/${encodeURIComponent(botId)}/library`);
    if (S.library.botId !== botId) return;
    S.library.items = Array.isArray(d.items) ? d.items : [];
    S.library.loaded = true;
  } catch {
    /* leave list as-is */
  } finally {
    if (S.library.botId === botId) {
      S.library.loading = false;
      renderBotLibraryList();
    }
  }
}

function updateBotPanelComputer() {
  const el = $('#bpCompStatus');
  if (!el) return;
  const awake = S.comp.state?.power === 'awake';
  el.textContent = awake ? 'Awake' : 'Asleep';
  el.classList.toggle('awake', awake);
  const card = el.closest('.bp-comp-card');
  if (card) card.classList.toggle('awake', awake);
}

function activityRowHtml(item) {
  const icon = ACTIVITY_ICONS[item.type] || '✦';
  return `<div class="bp-act" data-act-type="${esc(item.type || 'system')}">
    <span class="bp-act-ic" aria-hidden="true">${icon}</span>
    <span class="bp-act-main"><b>${esc(item.title || '')}</b>${item.detail ? `<em>${esc(item.detail)}</em>` : ''}</span>
    <span class="bp-act-time">${esc(timeAgo(item.at))}</span>
  </div>`;
}

function renderBotActivityList() {
  const host = $('#bpActivityList');
  if (!host) return;
  const botId = host.dataset.bot;
  if (!botId || S.activity.botId !== botId) return;
  const items = S.activity.items || [];
  if (!items.length) {
    const bot = S.api.bots.find((b) => b.id === botId);
    host.innerHTML = `<div class="bp-empty">Nothing yet. Say hi to ${esc(bot?.name || 'your bot')} or open its computer.</div>`;
    return;
  }
  host.innerHTML = items.slice(0, 30).map(activityRowHtml).join('');
}

function renderBotLibraryList() {
  const host = $('#bpLibraryList');
  if (!host) return;
  const botId = host.dataset.bot;
  if (!botId || S.library.botId !== botId) return;
  if (!S.library.loaded && S.library.loading) {
    host.innerHTML = '<div class="bp-empty">Loading…</div>';
    return;
  }
  const q = (S.library.query || '').trim().toLowerCase();
  const items = (S.library.items || []).filter((it) => !q || String(it.title || '').toLowerCase().includes(q));
  if (!items.length) {
    host.innerHTML = `<div class="bp-empty">${
      S.library.items?.length
        ? 'No screenshots match your search.'
        : 'No screenshots yet. Tap the camera to capture what’s on the bot’s computer.'
    }</div>`;
    return;
  }
  host.innerHTML = items
    .map(
      (it) => `<button type="button" class="bp-lib-item" data-lib-item="${esc(it.id)}">
        <span class="bp-lib-thumb"><img src="${esc(it.url)}" alt="" loading="lazy" /></span>
        <span class="bp-lib-main"><b>${esc(it.title || 'Screenshot')}</b><em>${esc(timeAgo(it.at))}</em></span>
      </button>`,
    )
    .join('');
}

function activityTabHtml(bot, voice) {
  const suggest = S.suggestHidden.has(bot.id)
    ? ''
    : `<section class="bp-sec">
        <div class="bp-sec-head"><h4>Suggested</h4><button type="button" class="bp-link" data-bp="hide-suggest">Hide</button></div>
        <div class="bp-card bp-suggest">
          <button type="button" class="bp-suggest-row" data-bp="routine"><span class="bp-sug-ic" aria-hidden="true">⏱</span><span>Create a routine</span></button>
          <button type="button" class="bp-suggest-row" data-bp="meeting"><span class="bp-sug-ic" aria-hidden="true">📅</span><span>Add to meeting</span></button>
        </div>
      </section>`;
  return `
    ${suggest}
    <section class="bp-sec">
      <div class="bp-sec-head"><h4>Computer</h4></div>
      <button type="button" class="bp-card bp-comp-card" data-bp="computer" title="Open ${esc(bot.name)}’s computer">
        <span class="bp-comp-main"><b>Bot’s computer</b><span class="bp-comp-status" id="bpCompStatus">Asleep</span></span>
        <span class="bp-comp-thumb"><iframe class="bp-comp-frame" src="/computer.html?bot=${encodeURIComponent(bot.id)}&embed=1&name=${encodeURIComponent(bot.name)}" tabindex="-1" aria-hidden="true"></iframe></span>
      </button>
    </section>
    <section class="bp-sec">
      <div class="bp-sec-head"><h4>Voice chat</h4></div>
      <div class="bp-voice-stack">
        <div class="bp-card bp-voice-row">
          <span class="bp-voice-label">Voice</span>
          <button type="button" class="bp-voice-btn" data-bp="voice"><span data-voice-label="${esc(bot.id)}">${esc(voice.name)}</span><span class="chev">⌄</span></button>
        </div>
        <button type="button" class="bp-card bp-call-btn ${featureOn('live_voice') ? '' : 'hidden'}" data-bp="call" id="bpCallBtn" title="Call ${esc(bot.name)}">
          <span class="bp-call-ic" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.8h2.7l1.5 4-1.9 1.4a12.4 12.4 0 0 0 5.9 5.9l1.4-1.9 4 1.5v2.7a1.6 1.6 0 0 1-1.8 1.6C10.9 18.2 5.8 13.1 5 5.6a1.6 1.6 0 0 1 1.6-1.8z"/></svg>
          </span>
          <span class="bp-call-main"><b>Call ${esc(bot.name)}</b><em>Talk live &mdash; just speak</em></span>
          <span class="bp-call-go" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>
          </span>
        </button>
      </div>
    </section>
    <section class="bp-sec">
      <div class="bp-sec-head"><h4>Recent activity</h4></div>
      <div class="bp-activity" id="bpActivityList" data-bot="${esc(bot.id)}"></div>
    </section>`;
}

function libraryTabHtml() {
  return `
    <div class="bp-lib-tools">
      <div class="bp-search">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>
        <input id="bpLibSearch" type="text" placeholder="Search" autocomplete="off" value="${esc(S.library.query || '')}" aria-label="Search library" />
      </div>
      <button type="button" class="bp-icon-btn" data-bp="snap" title="Take a screenshot" aria-label="Take a screenshot">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8.5h3l1.6-2.2h6.8L17 8.5h3v10.5H4z"/><circle cx="12" cy="13.5" r="3.4"/></svg>
      </button>
    </div>
    <div class="bp-lib-head">Older</div>
    <div class="bp-lib-list" id="bpLibraryList" data-bot=""></div>`;
}

function bindBotPanel(bot) {
  $$('#botPanel .bp-tab').forEach((el) =>
    el.addEventListener('click', () => {
      const tab = ['library', 'profile'].includes(el.dataset.bptab) ? el.dataset.bptab : 'activity';
      if (S.botTab === tab) return;
      S.botTab = tab;
      try {
        localStorage.setItem('noru.botTab', tab);
      } catch {
        /* ignore */
      }
      renderBotPanel();
    }),
  );
  $('#botPanel [data-bp="close-panel"]')?.addEventListener('click', () => setBotPanelOpen(false));
  $('#botPanel [data-bp="hide-suggest"]')?.addEventListener('click', () => {
    S.suggestHidden.add(bot.id);
    persistSuggestHidden();
    renderBotPanel();
  });
  $('#botPanel [data-bp="routine"]')?.addEventListener('click', () => openRoutines());
  $('#botPanel [data-bp="meeting"]')?.addEventListener('click', () =>
    toast('Meetings are coming soon — try Voice chat instead.'),
  );
  $('#botPanel [data-bp="computer"]')?.addEventListener('click', () => openComputerViewer(bot.id));
  $('#botPanel [data-bp="voice"]')?.addEventListener('click', (e) => openVoicePicker(e.currentTarget, bot.id));
  $('#botPanel [data-bp="call"]')?.addEventListener('click', () => startCall(bot.id));
  $('#botPanel [data-bp="snap"]')?.addEventListener('click', async () => {
    try {
      const d = await api(`/api/bots/${encodeURIComponent(bot.id)}/computer/screenshot`, {
        method: 'POST',
        body: {},
      });
      if (S.library.botId === bot.id) {
        S.library.items = Array.isArray(d.items) ? d.items : S.library.items;
        S.library.loaded = true;
      }
      renderBotLibraryList();
      toast('Screenshot saved to Library');
    } catch (err) {
      toast(err.message, true);
    }
  });
  const search = $('#bpLibSearch');
  search?.addEventListener('input', () => {
    S.library.query = search.value;
    renderBotLibraryList();
  });
  $('#bpLibraryList')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-lib-item]');
    if (!row) return;
    const item = (S.library.items || []).find((x) => x.id === row.dataset.libItem);
    if (item) openLibraryItem(bot.id, item);
  });
  $('#botPanel [data-bp-look]')?.addEventListener('click', () => openBotEditor(bot.id, {tab:'look'}));
  $('#botPanel [data-bp-family]')?.addEventListener('click', () => openWork('family'));
  $('#botPanel [data-bp="edit"]')?.addEventListener('click', () => openBotEditor(bot.id));
  const memInput = $('#bpMemInput');
  const addMemory = async () => {
    const text = String(memInput?.value || '').trim();
    if (!text || S.bpMemory.busy) return;
    S.bpMemory.busy = true;
    try {
      const d = await api(`/api/bots/${encodeURIComponent(bot.id)}/memory`, { method: 'POST', body: { text } });
      S.bpMemory.facts = Array.isArray(d.facts) ? d.facts : S.bpMemory.facts;
      S.bpMemory.loaded = true;
      if (memInput) memInput.value = '';
      if (d.added === false) toast(d.reason === 'duplicate' ? 'Already remembered' : 'Could not save that memory');
      else toast('Remembered');
      if (d.added) {
        const fresh = S.api?.bots?.find((b) => b.id === bot.id);
        if (fresh) fresh.memory = [fresh.memory || '', text].filter(Boolean).join('\n');
      }
    } catch (err) {
      toast(err?.message || 'Could not save that memory', true);
    }
    S.bpMemory.busy = false;
    renderBotMemoryList();
  };
  $('#botPanel [data-bp-mem-add]')?.addEventListener('click', addMemory);
  memInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addMemory();
    }
  });
  $('#botPanel [data-bp-mem-clear]')?.addEventListener('click', async () => {
    if (!(S.bpMemory.facts || []).length) return;
    if (S.bpMemory.busy) return;
    S.bpMemory.busy = true;
    try {
      const d = await api(`/api/bots/${encodeURIComponent(bot.id)}/memory?all=1`, { method: 'DELETE' });
      S.bpMemory.facts = Array.isArray(d.facts) ? d.facts : [];
      const fresh = S.api?.bots?.find((b) => b.id === bot.id);
      if (fresh) fresh.memory = '';
      toast('Memory cleared');
    } catch (err) {
      toast(err?.message || 'Could not clear memory', true);
    }
    S.bpMemory.busy = false;
    renderBotMemoryList();
  });
  $('#botPanel [data-bp-mem-export]')?.addEventListener('click', () => {
    if (S.bpMemory.botId !== bot.id || !S.bpMemory.facts?.length) return toast('No saved memories.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([S.bpMemory.facts.map(f => f.raw).join('\n')], {type:'text/plain;charset=utf-8'}));
    link.download = 'Nova-' + bot.id + '-memories.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  });
  $('#bpMemList')?.addEventListener('click', async (e) => {
    const row = e.target.closest('[data-mem-index]');
    if (row && e.target.closest('[data-memory-edit]') && !S.bpMemory.busy) {
      const fact = S.bpMemory.facts[Number(row.dataset.memIndex)];
      if (!fact || S.bpMemory.botId !== bot.id) return;
      row.innerHTML = '<form style="width:100%"><textarea rows="3" maxlength="400" class="bp-mem-input" aria-label="Correct memory" style="height:auto;width:100%" required></textarea><button class="bp-link">Save</button> <button type="button" class="bp-link">Cancel</button></form>';
      const input = row.querySelector('textarea');
      input.value = fact.text;
      input.focus();
      row.querySelector('[type=button]').onclick = () => renderBotMemoryList(bot);
      row.querySelector('form').onsubmit = async event => {
        event.preventDefault();
        if (S.bpMemory.busy || S.bpMemory.botId !== bot.id) return;
        const memory = S.bpMemory;
        memory.busy = true;
        try {
          const d = await api('/api/bots/' + encodeURIComponent(bot.id) + '/memory', {method:'PATCH',body:{index:fact.index,original:fact.raw,text:input.value}});
          memory.facts = d.facts;
          bot.memory = d.facts.map(f => f.raw).join('\n');
          if (S.bpMemory === memory) renderBotMemoryList(bot);
        } catch (err) { toast(err.message,true); }
        finally { memory.busy = false; }
      };
      return;
    }
    const btn = e.target.closest('[data-bp-mem-del]');
    if (!btn || S.bpMemory.busy) return;
    const idx = Number(btn.dataset.bpMemDel);
    S.bpMemory.busy = true;
    try {
      const d = await api(`/api/bots/${encodeURIComponent(bot.id)}/memory?index=${encodeURIComponent(idx)}`, { method: 'DELETE' });
      S.bpMemory.facts = Array.isArray(d.facts) ? d.facts : [];
      const fresh = S.api?.bots?.find((b) => b.id === bot.id);
      if (fresh) fresh.memory = S.bpMemory.facts.map((f) => f.raw).join('\n');
    } catch (err) {
      toast(err?.message || 'Could not forget that memory', true);
    }
    S.bpMemory.busy = false;
    renderBotMemoryList();
  });
}

function setBotPanelOpen(open) {
  S.botPanelOpen = !!open;
  try {
    localStorage.setItem('noru.botPanel', S.botPanelOpen ? '1' : '0');
  } catch {
    /* ignore */
  }
  renderBotPanel();
}

function renderBotPanel() {
  const panel = $('#botPanel');
  const main = $('.main');
  if (!panel || !main) return;
  const bot = !S.groupId ? currentBot() : null;
  const show = !!(bot && S.botPanelOpen);
  panel.classList.toggle('hidden', !show);
  panel.classList.toggle('open', show);
  panel.setAttribute('aria-hidden', show ? 'false' : 'true');
  main.classList.toggle('has-side', show);
  const backdrop = $('#botPanelBackdrop');
  if (backdrop) backdrop.classList.toggle('hidden', !show);
  const toggleBtn = $('#botPanelToggle');
  if (toggleBtn) {
    toggleBtn.classList.toggle('hidden', !bot);
    toggleBtn.classList.toggle('on', show);
    toggleBtn.title = show ? 'Hide bot panel' : 'Show bot panel';
    toggleBtn.setAttribute('aria-label', show ? 'Hide bot panel' : 'Show bot panel');
    toggleBtn.setAttribute('aria-pressed', String(show));
  }
  if (!show) {
    panel.innerHTML = '';
    panel.dataset.renderKey = '';
    panel.dataset.bot = '';
    return;
  }
  const tab = ['library', 'profile'].includes(S.botTab) ? S.botTab : 'activity';
  const voice = voiceById(bot.voice);
  const key = [bot.id, tab, bot.name, voice.name, S.suggestHidden.has(bot.id) ? 'h' : 's'].join('|');
  if (panel.dataset.renderKey === key && panel.innerHTML.trim()) {
    updateBotPanelComputer();
    if (tab === 'activity') renderBotActivityList();
    if (tab === 'library') renderBotLibraryList();
    if (tab === 'profile') { loadBotMemory(bot.id); renderBotMemoryList(bot); }
    return;
  }
  panel.dataset.renderKey = key;
  panel.dataset.bot = bot.id;
  panel.dataset.tab = tab;
  panel.innerHTML = `
    <div class="bp-head">
      <button type="button" class="bp-close" data-bp="close-panel" title="Close bot panel" aria-label="Close bot panel">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
      <div class="bp-ava" data-wake="panel:${esc(bot.id)}">${avatarSvg(bot.id || bot.name, 66, true, '', bot.appearance)}</div>
      <div class="bp-name">${esc(bot.name)}</div>
      <div class="bp-tabs" role="tablist">
        <button type="button" class="bp-tab ${tab === 'activity' ? 'active' : ''}" data-bptab="activity" role="tab" aria-selected="${tab === 'activity'}">Activity</button>
        <button type="button" class="bp-tab ${tab === 'library' ? 'active' : ''}" data-bptab="library" role="tab" aria-selected="${tab === 'library'}">Library</button>
        <button type="button" class="bp-tab ${tab === 'profile' ? 'active' : ''}" data-bptab="profile" role="tab" aria-selected="${tab === 'profile'}">Profile</button>
      </div>
    </div>
    <div class="bp-body">
      ${tab === 'activity' ? activityTabHtml(bot, voice) : tab === 'library' ? libraryTabHtml() : profileTabHtml(bot, voice)}
    </div>`;
  bindBotPanel(bot);
  updateBotPanelComputer();
  if (tab === 'activity') {
    renderBotActivityList();
  } else if (tab === 'library') {
    const libList = $('#bpLibraryList');
    if (libList) libList.dataset.bot = bot.id;
    if (S.library.botId !== bot.id) {
      S.library = { botId: bot.id, items: [], query: '', loaded: false, loading: false };
    }
    renderBotLibraryList();
    loadBotLibrary(bot.id);
  } else {
    loadBotMemory(bot.id);
    renderBotMemoryList(bot);
  }
}

/* ------------------------------------------------------------------ */
/* Agent Profile 2.0: identity, stats, family, memory manager          */
/* ------------------------------------------------------------------ */

function botProfileStats(bot) {
  const w = S.api?.work || {};
  const tasks = Array.isArray(w.tasks) ? w.tasks : [];
  const mine = tasks.filter((t) => t.botId === bot.id && !t.ephemeral);
  const completed = mine.filter((t) => t.status === 'completed').length;
  const active = mine.filter((t) => ['queued', 'running', 'paused', 'blocked', 'awaiting_approval'].includes(t.status)).length;
  const deliverables = (w.deliverables || []).filter((d) => d.botId === bot.id).length;
  const timeline = (w.timeline || []).filter((e) => e.botId === bot.id).length;
  const children = (w.family?.children || []).filter((c) => c && c.parentId === bot.id);
  const familySelf = (w.family?.children || []).find((c) => c && c.id === bot.id) || null;
  const ach = w.achievements || S.api?.achievements || null;
  const memoryCount = String(bot.memory || '').split('\n').filter((l) => l.trim()).length;
  return { completed, active, deliverables, timeline, children, familySelf, ach, memoryCount };
}

function profileTabHtml(bot, voice) {
  const st = botProfileStats(bot);
  const modelLabel = modelDisplayLabel(bot.model ?? S.api?.settings?.defaultModel ?? 'auto');
  const created = bot.createdAt ? new Date(bot.createdAt) : null;
  const createdTxt = created && !Number.isNaN(created.getTime()) ? created.toLocaleDateString() : '';
  const info = S.api.work?.byBot?.[bot.id];
  const history = (S.api.work?.tasks || []).filter(t=>t.botId===bot.id && !t.ephemeral).slice(-5).reverse();
  const look = normalizeAppearance(bot.appearance, bot.id);
  const equipped = CHEST_ITEMS.filter(i => i.kind === 'extra' ? look[i.value] === true : look[i.kind] === i.value).map(i=>i.name);
  return `
    <section class="bp-sec">
      <div class="bp-sec-head"><h4>Profile</h4><button type="button" class="bp-link" data-bp="edit">Edit bot</button></div>
      <div class="bp-card bp-profile-card">
        <div class="bp-profile-row"><span>Model</span><b>${esc(modelLabel)}</b></div>
        <div class="bp-profile-row"><span>Voice</span><b>${esc(voice.name)}</b></div>
        <div class="bp-profile-row"><span>Efficiency</span><b>${esc(efficiencyInfo(bot.efficiency).label)}</b></div>
        ${createdTxt ? `<div class="bp-profile-row"><span>Created</span><b>${esc(createdTxt)}</b></div>` : ''}
        <div class="bp-profile-row"><span>Status</span><b>${esc(info?.running?.title || info?.activity?.state || 'Available')}</b></div>
        ${bot.tagline ? '<p>' + esc(bot.tagline) + '</p>' : ''}
        ${bot.instructions ? '<details><summary>Personality and role</summary><p>' + esc(bot.instructions) + '</p></details>' : ''}
        <details><summary>Tools (${bot.tools?.length || 0})</summary><p>${esc((bot.tools || []).join(', ') || 'No enabled tools')}</p></details>
        <details><summary>Recent work</summary>${history.map(t => '<p>' + esc(t.title) + ' · ' + esc(t.status) + '</p>').join('') || '<p>No recent assignments</p>'}</details>
        <p>${esc(equipped.join(' · ') || 'Standard look')}</p>
        <button type="button" class="bp-link" data-bp-look>Try looks and saved outfits</button>
      </div>
    </section>
    <section class="bp-sec">
      <div class="bp-sec-head"><h4>Stats</h4></div>
      <div class="bp-stats">
        <div class="bp-stat"><b>${st.completed}</b><span>completed</span></div>
        <div class="bp-stat"><b>${st.active}</b><span>active</span></div>
        <div class="bp-stat"><b>${st.deliverables}</b><span>deliverables</span></div>
        <div class="bp-stat"><b>${st.memoryCount}</b><span>memories</span></div>
      </div>
      ${st.ach ? `<div class="bp-profile-ach"><span>🏆 ${Number(st.ach.unlocked) || 0}/${Number(st.ach.total) || 0} achievements</span><em>${Number(st.ach.points) || 0} pts</em></div>` : ''}
    </section>
    <section class="bp-sec">
      <div class="bp-sec-head"><h4>Memory</h4><button type="button" class="bp-link" data-bp-mem-export>Export</button><button type="button" class="bp-link" data-bp-mem-clear title="Forget everything this bot remembers">Forget all</button></div>
      <div class="bp-mem-add">
        <input type="text" id="bpMemInput" class="bp-mem-input" placeholder="Add something to remember\u2026" maxlength="400" autocomplete="off" aria-label="Add a memory" />
        <button type="button" class="btn sm primary" data-bp-mem-add>Remember</button>
      </div>
      <div class="bp-mem-list" id="bpMemList" data-bot="${esc(bot.id)}"></div>
      <div class="bp-mem-hint">Facts are shared with this bot in every chat and stored in its workspace MEMORY.md.</div>
    </section>`;
}

async function loadBotMemory(botId) {
  if (!botId) return;
  if (S.bpMemory.botId === botId && (S.bpMemory.loading || S.bpMemory.facts.length || S.bpMemory.loaded)) return;
  S.bpMemory = { botId, facts: [], loading: true, loaded: false, error: '', busy: false };
  try {
    const d = await api(`/api/bots/${encodeURIComponent(botId)}/memory`);
    if (S.bpMemory.botId !== botId) return;
    S.bpMemory.facts = Array.isArray(d.facts) ? d.facts : [];
    S.bpMemory.loaded = true;
    S.bpMemory.loading = false;
    S.bpMemory.error = '';
  } catch (err) {
    if (S.bpMemory.botId !== botId) return;
    S.bpMemory.loading = false;
    S.bpMemory.loaded = true;
    S.bpMemory.error = err?.message || 'Could not load memory';
  }
  renderBotMemoryList();
}

function renderBotMemoryList(bot) {
  const host = $('#bpMemList');
  if (!host) return;
  const botId = host.dataset.bot;
  if (S.bpMemory.botId !== botId) return;
  if (S.bpMemory.loading) {
    host.innerHTML = '<div class="bp-mem-empty">Loading memory\u2026</div>';
    return;
  }
  if (S.bpMemory.error) {
    host.innerHTML = `<div class="bp-mem-empty">${esc(S.bpMemory.error)}</div>`;
    return;
  }
  const facts = S.bpMemory.facts || [];
  if (!facts.length) {
    host.innerHTML = '<div class="bp-mem-empty">Nothing remembered yet. Add a fact above, or say \u201cremember that\u2026\u201d in chat.</div>';
    return;
  }
  host.innerHTML = facts
    .map(
      (f) => `<div class="bp-mem-row" data-mem-index="${Number(f.index)}">
        <span class="bp-mem-text">${esc(f.text)}</span>
        <button type="button" class="bp-link" data-memory-edit>Edit</button>
        <button type="button" class="bp-mem-del" data-bp-mem-del="${Number(f.index)}" title="Forget this" aria-label="Forget this memory">\u2715</button>
      </div>`,
    )
    .join('');
}

/* ------------------------------------------------------------------ */
/* library preview                                                     */
/* ------------------------------------------------------------------ */

function openLibraryItem(botId, item) {
  S.overlay = 'library-item';
  openOverlay(
    `
    <div class="lp-wrap">
      <div class="lp-head">
        <div class="lp-title"><h2>${esc(item.title || 'Screenshot')}</h2><span class="lp-sub">${esc(fmtDateTime(item.at))}</span></div>
        <div class="lp-actions">
          <button type="button" class="btn sm danger" id="lpDelete">Delete</button>
          <button type="button" class="ca-close close" aria-label="Close" title="Close">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
      </div>
      <div class="lp-img"><img src="${esc(item.url)}" alt="${esc(item.title || 'Screenshot')}" /></div>
    </div>`,
    'fomo-panel lp-panel',
  );
  $('#lpDelete')?.addEventListener('click', async () => {
    try {
      await api(`/api/bots/${encodeURIComponent(botId)}/library/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
      });
      if (S.library.botId === botId) {
        S.library.items = (S.library.items || []).filter((x) => x.id !== item.id);
      }
      closeOverlay();
      renderBotLibraryList();
      toast('Screenshot deleted');
    } catch (err) {
      toast(err.message, true);
    }
  });
}

/* ------------------------------------------------------------------ */
/* voice picker popover                                                */
/* ------------------------------------------------------------------ */

const VOICE_LANGS = [
  ['auto', 'Auto-detect'],
  ['en', 'English'],
  ['es', 'Español'],
  ['fr', 'Français'],
  ['de', 'Deutsch'],
  ['pt', 'Português'],
  ['ja', '日本語'],
];

function closeVoicePicker() {
  stopVoicePreview();
  const vp = S.voicePicker;
  if (!vp) return;
  if (vp.outside) document.removeEventListener('pointerdown', vp.outside, true);
  if (vp.reposition) {
    window.removeEventListener('resize', vp.reposition);
    window.removeEventListener('scroll', vp.reposition, true);
  }
  vp.el?.remove();
  S.voicePicker = null;
}

function positionVoicePicker(el, anchor) {
  const r = anchor.getBoundingClientRect();
  const pw = el.offsetWidth || 316;
  const ph = el.offsetHeight || 380;
  const margin = 8;
  let left = Math.min(window.innerWidth - pw - margin, Math.max(margin, r.right - pw));
  let top = r.top - ph - 10;
  if (top < margin) top = r.bottom + 10;
  if (top + ph > window.innerHeight - margin) top = Math.max(margin, window.innerHeight - ph - margin);
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

let previewAudio = null;
let previewAbort = null;

function stopVoicePreview() {
  try {
    previewAbort?.abort();
  } catch {
    /* ignore */
  }
  previewAbort = null;
  if (previewAudio) {
    const a = previewAudio;
    previewAudio = null;
    try {
      a.pause();
    } catch {
      /* ignore */
    }
    try {
      if (String(a.src || '').startsWith('blob:')) URL.revokeObjectURL(a.src);
    } catch {
      /* ignore */
    }
  }
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
  $$('.vp-play.playing').forEach((b) => b.classList.remove('playing'));
}

/**
 * Play a short preview in the selected voice. Uses the same neural TTS as
 * live calls and falls back to the browser's built-in voices when needed.
 */
async function previewVoice(v, speed, lang) {
  if (!v) return;
  stopVoicePreview();
  const ctrl = new AbortController();
  previewAbort = ctrl;
  const rate = Math.max(0.6, Math.min(1.9, (Number(v.rate) || 1) * Number(speed || 1)));
  const speakLang = lang && lang !== 'auto' ? lang : 'auto';
  try {
    const res = await fetch('/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `Hi! I'm ${v.name}. Ready when you are!`, voice: v.id, lang: speakLang, speed }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`tts ${res.status}`);
    const blob = await res.blob();
    if (!blob.size) throw new Error('tts empty');
    if (previewAbort !== ctrl) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    previewAudio = audio;
    audio.playbackRate = rate;
    try {
      audio.preservesPitch = true;
      audio.webkitPreservesPitch = true;
    } catch {
      /* ignore */
    }
    const done = () => {
      if (previewAudio === audio) {
        previewAudio = null;
        try {
          URL.revokeObjectURL(url);
        } catch {
          /* ignore */
        }
        $$('.vp-play.playing').forEach((b) => b.classList.remove('playing'));
      }
    };
    audio.onended = done;
    audio.onerror = done;
    await audio.play();
    return;
  } catch (err) {
    if (err?.name === 'AbortError') return;
  }
  if (previewAbort === ctrl) previewAbort = null;
  if (!('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(`Hi! I'm ${v.name}. Ready when you are!`);
    // Built-in fallback voices still lean bright and friendly instead of scary.
    u.pitch = Math.max(1.0, Math.min(1.6, Number(v.pitch) || 1.1));
    u.rate = Math.max(0.85, Math.min(1.6, (Number(v.rate) || 1) * speed));
    const wantLang = lang && lang !== 'auto' ? lang : v.lang || 'en-US';
    u.lang = wantLang;
    const sys = pickSystemVoice(wantLang, u.pitch);
    if (sys) u.voice = sys;
    window.speechSynthesis.speak(u);
  } catch {
    /* preview is best-effort */
  }
}

/**
 * Floating voice picker. Pass `botId` to save changes straight to the bot,
 * or omit it (new bot editor) and use `onChange` to keep a local draft.
 */
function openVoicePicker(anchorEl, botId, opts = {}) {
  if (S.voicePicker && S.voicePicker.anchor === anchorEl) {
    closeVoicePicker();
    return;
  }
  closeVoicePicker();
  const bot = botId ? S.api.bots.find((b) => b.id === botId) : null;
  const voices = S.api.voices ?? [];
  let selectedId = opts.voice || bot?.voice || 'liora';
  let speed = Math.max(0.5, Math.min(2, Number(opts.speed ?? bot?.voiceSpeed ?? 1) || 1));
  let lang = 'auto';
  try {
    lang = localStorage.getItem('noru.voiceLang') || 'auto';
  } catch {
    /* ignore */
  }
  const persist = !!(botId && bot);

  const el = document.createElement('div');
  el.className = 'vp-pop';
  el.id = 'voicePicker';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Voice chat');
  el.innerHTML = `
    <div class="vp-speed">
      <span class="vp-speed-label">Speed</span>
      <input type="range" id="vpSpeed" min="0.5" max="2" step="0.05" value="${speed}" aria-label="Voice speed" />
      <span class="vp-speed-val" id="vpSpeedVal">${speed.toFixed(1)}x</span>
    </div>
    <div class="vp-grid">
      ${voices
        .map(
          (v) => `<div class="vp-card ${v.id === selectedId ? 'sel' : ''}" data-vp-voice="${esc(v.id)}" role="button" tabindex="0" aria-pressed="${v.id === selectedId}">
            <button type="button" class="vp-play" data-vp-play="${esc(v.id)}" title="Preview ${esc(v.name)}" aria-label="Preview ${esc(v.name)}"><svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg></button>
            <b class="vp-name">${esc(v.name)}</b>
            <em class="vp-desc">${esc(v.desc || '')}</em>
          </div>`,
        )
        .join('')}
    </div>
    <div class="vp-lang">
      <span>Language</span>
      <select id="vpLang" aria-label="Language">
        ${VOICE_LANGS.map(
          ([id, label]) => `<option value="${id}" ${id === lang ? 'selected' : ''}>${label}</option>`,
        ).join('')}
      </select>
    </div>`;
  document.body.appendChild(el);
  positionVoicePicker(el, anchorEl);

  const selectedVoiceObj = () => voices.find((v) => v.id === selectedId) || voiceById(selectedId);

  const choose = async (id) => {
    const v = voices.find((x) => x.id === id);
    if (!v) return;
    selectedId = id;
    try {
      if (persist) {
        await api(`/api/bots/${encodeURIComponent(botId)}`, { method: 'PATCH', body: { voice: id } });
        bot.voice = id;
        $$(`[data-voice-label="${CSS.escape(botId)}"]`).forEach((n) => {
          n.textContent = v.name;
        });
      }
      opts.onChange?.({ voice: id, speed });
      closeVoicePicker();
    } catch (err) {
      toast(err.message, true);
    }
  };

  el.addEventListener('click', (e) => {
    const play = e.target.closest('[data-vp-play]');
    if (play) {
      e.stopPropagation();
      const v = voices.find((x) => x.id === play.dataset.vpPlay);
      if (v) {
        previewVoice(v, speed, lang);
        play.classList.add('playing');
        setTimeout(() => play.classList.remove('playing'), 600);
      }
      return;
    }
    const card = e.target.closest('[data-vp-voice]');
    if (card) choose(card.dataset.vpVoice);
  });
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-vp-voice]')) {
      e.preventDefault();
      choose(e.target.dataset.vpVoice);
    }
  });
  const speedInput = $('#vpSpeed', el);
  const speedVal = $('#vpSpeedVal', el);
  speedInput?.addEventListener('input', () => {
    speed = Math.max(0.5, Math.min(2, Number(speedInput.value) || 1));
    if (speedVal) speedVal.textContent = `${speed.toFixed(1)}x`;
  });
  speedInput?.addEventListener('change', async () => {
    if (!persist) {
      opts.onChange?.({ voice: selectedId, speed });
      return;
    }
    try {
      await api(`/api/bots/${encodeURIComponent(botId)}`, { method: 'PATCH', body: { voiceSpeed: speed } });
      bot.voiceSpeed = speed;
      opts.onChange?.({ voice: selectedId, speed });
    } catch (err) {
      toast(err.message, true);
    }
  });
  $('#vpLang', el)?.addEventListener('change', (e) => {
    lang = e.target.value;
    try {
      localStorage.setItem('noru.voiceLang', lang);
    } catch {
      /* ignore */
    }
  });

  const outside = (e) => {
    if (el.contains(e.target) || anchorEl.contains(e.target)) return;
    closeVoicePicker();
  };
  document.addEventListener('pointerdown', outside, true);
  const reposition = () => {
    if (!S.voicePicker) return;
    positionVoicePicker(el, anchorEl);
  };
  window.addEventListener('resize', reposition);
  window.addEventListener('scroll', reposition, true);
  S.voicePicker = { el, anchor: anchorEl, botId: botId || null, outside, reposition, getSelected: () => ({ voice: selectedId, speed }) };
}

/* ------------------------------------------------------------------ */
/* live voice calls                                                    */
/* ------------------------------------------------------------------ */

const CALL_PHASES = ['connecting', 'listening', 'hearing', 'thinking', 'speaking', 'muted', 'error'];
const CALL_STATUS_TEXT = {
  connecting: 'Calling...',
  listening: 'Listening',
  hearing: 'Hearing you...',
  thinking: 'Thinking...',
  speaking: 'Speaking',
  muted: 'Muted',
  error: 'Call failed',
};

let callStarting = false;
let systemVoices = [];

function refreshSystemVoices() {
  try {
    systemVoices = window.speechSynthesis?.getVoices?.() ?? [];
  } catch {
    systemVoices = [];
  }
  return systemVoices;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  refreshSystemVoices();
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshSystemVoices);
  } catch {
    /* ignore */
  }
}

function callIsActive(call) {
  return !!call && S.call === call && call.active;
}

function callTwo(n) {
  return String(n).padStart(2, '0');
}

function setCallTimerDisplay(call) {
  const el = $('#callTimer');
  if (!el) return;
  const ms = call.connectedAt ? Date.now() - call.connectedAt : 0;
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  el.textContent = h > 0 ? `${h}:${callTwo(m)}:${callTwo(s)}` : `${callTwo(m)}:${callTwo(s)}`;
}

function updateCallControls(call) {
  const mute = $('#callMute');
  const spk = $('#callSpeaker');
  const frozen = !callIsActive(call) || call.phase === 'error';
  if (mute) {
    mute.classList.toggle('on', !!call?.muted);
    mute.setAttribute('aria-pressed', String(!!call?.muted));
    mute.disabled = frozen;
    const lbl = $('.call-ctl-label', mute);
    if (lbl) lbl.textContent = call?.muted ? 'Unmute' : 'Mute';
    mute.title = call?.muted ? 'Unmute microphone' : 'Mute microphone';
  }
  if (spk) {
    spk.classList.toggle('on', !!call?.speakerOff);
    spk.setAttribute('aria-pressed', String(!!call?.speakerOff));
    spk.disabled = frozen;
    const lbl = $('.call-ctl-label', spk);
    if (lbl) lbl.textContent = call?.speakerOff ? 'Speaker off' : 'Speaker';
    spk.title = call?.speakerOff ? 'Turn bot voice back on' : 'Mute bot voice';
  }
  const interrupt = $('#callInterrupt');
  if (interrupt) {
    const canInterrupt =
      callIsActive(call) && (call.phase === 'thinking' || call.phase === 'speaking');
    interrupt.classList.toggle('hidden', !canInterrupt);
  }
}

function updateCallCaptions(call) {
  const userEl = $('#callUserCap');
  const botEl = $('#callBotCap');
  if (!userEl || !botEl) return;
  const userText = call?.userCapText || '';
  const botText = call?.botCapText || '';
  userEl.textContent = userText;
  botEl.textContent = botText;
  userEl.parentElement?.classList.toggle('empty', !userText);
  botEl.parentElement?.classList.toggle('empty', !botText);
}

function setCallPhase(call, phase) {
  if (!call || call !== S.call) return;
  call.phase = phase;
  const ov = $('#callOverlay');
  if (ov) {
    ov.dataset.phase = phase;
    for (const p of CALL_PHASES) ov.classList.toggle(`is-${p}`, p === phase);
  }
  const st = $('#callStatusText');
  if (st) st.textContent = CALL_STATUS_TEXT[phase] || 'Connected';
  if (phase !== 'error') {
    call.errorMessage = '';
    clearTimeout(call.noticeTimer);
    call.noticeTimer = null;
    $('#callError')?.classList.add('hidden');
  }
  updateCallControls(call);
  updateCallCaptions(call);
}

function showCallNotice(call, message, ms = 4200) {
  if (!call || call !== S.call || !call.active) return;
  const box = $('#callError');
  if (!box) return;
  box.textContent = String(message || '');
  box.classList.remove('hidden');
  clearTimeout(call.noticeTimer);
  call.noticeTimer = setTimeout(() => {
    if (!callIsActive(call) || call.phase === 'error') return;
    box.classList.add('hidden');
  }, ms);
}

function setCallError(call, message) {
  if (!call || call !== S.call) return;
  call.phase = 'error';
  call.errorMessage = String(message || 'Call failed');
  clearTimeout(call.noticeTimer);
  call.noticeTimer = null;
  stopCallAudio(call);
  const ov = $('#callOverlay');
  if (ov) {
    ov.dataset.phase = 'error';
    for (const p of CALL_PHASES) ov.classList.toggle(`is-${p}`, p === 'error');
  }
  const st = $('#callStatusText');
  if (st) st.textContent = CALL_STATUS_TEXT.error;
  const box = $('#callError');
  if (box) {
    box.textContent = call.errorMessage;
    box.classList.remove('hidden');
  }
  updateCallControls(call);
  updateCallCaptions(call);
}

function renderCallOverlay(bot, voice) {
  const ov = $('#callOverlay');
  if (!ov) return;
  const seed = bot.id || bot.name;
  const bg = $('#callBg');
  if (bg) bg.style.background = botCoverGradient(seed, bot.appearance);
  const av = $('#callAvatar');
  if (av) av.innerHTML = avatarSvg(seed, 128, true, '', bot.appearance);
  const name = $('#callName');
  if (name) name.textContent = bot.name;
  const sub = $('#callSub');
  if (sub) sub.textContent = `${voice.name} \u00b7 Voice call`;
  const ul = $('#callUserLabel');
  if (ul) ul.textContent = 'You';
  const bl = $('#callBotLabel');
  if (bl) bl.textContent = bot.name;
  const timer = $('#callTimer');
  if (timer) timer.textContent = '00:00';
  const err = $('#callError');
  if (err) {
    err.textContent = '';
    err.classList.add('hidden');
  }
  $('#callInterrupt')?.classList.add('hidden');
  const hint = $('#callHint');
  if (hint) {
    hint.innerHTML =
      'Speak naturally &mdash; Nova listens when you pause. <span class="call-hint-esc"><kbd>esc</kbd> ends the call</span>';
  }
  $$('#callLevel i').forEach((b) => (b.style.height = '10%'));
  ov.classList.remove('hidden');
  ov.setAttribute('aria-hidden', 'false');
  document.body.classList.add('in-call');
  updateCallCaptions(null);
  updateCallControls(null);
}

function makeCall(bot, voice) {
  let speakLang = 'auto';
  try {
    speakLang = localStorage.getItem('noru.voiceLang') || 'auto';
  } catch {
    speakLang = 'auto';
  }
  return {
    active: true,
    ended: false,
    botId: bot.id,
    botName: bot.name,
    voiceId: voice.id,
    voice,
    speed: Math.max(0.5, Math.min(2, Number(bot.voiceSpeed) || 1)),
    speakLang,
    sessionId: null,
    sessionError: '',
    phase: 'connecting',
    muted: false,
    speakerOff: false,
    engine: 'windows',
    mode: 'push',
    engineLabel: 'Voice',
    statusInfo: null,
    ttsAvailable: false,
    connectedAt: 0,
    timer: null,
    es: null,
    listenResumeBusy: false,
    resumeQueued: false,
    turnToken: 0,
    chatAbort: null,
    endTimer: null,
    rawText: '',
    speechBuf: '',
    speechQueue: [],
    speaking: false,
    speakingUtter: null,
    speechAudio: null,
    cancelSpeechAudio: null,
    currentSpeechItem: null,
    sayDone: false,
    userCapText: '',
    botCapText: '',
    audio: null,
    levelTimer: null,
    level: 0,
    noiseFloor: 0.006,
    preroll: [],
    vadRecording: false,
    vadChunks: [],
    vadSampleRate: 48000,
    vadStartedAt: 0,
    vadLastVoice: 0,
    vadLoud: 0,
    errorMessage: '',
    noticeTimer: null,
  };
}

function ensureCallSession(botId) {
  return (async () => {
    const cur = currentSession();
    if (cur && cur.botId === botId && !cur.groupId) return cur;
    const latest = S.api.sessions
      .filter((s) => s.botId === botId && !s.groupId)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
    if (latest) {
      S.botId = botId;
      S.groupId = null;
      S.sessionId = latest.id;
      try {
        localStorage.setItem('noru.bot', botId);
        localStorage.setItem('noru.group', '');
        localStorage.setItem('noru.session', latest.id);
      } catch {
        /* ignore */
      }
      renderPane();
      renderTopbar();
      renderTranscript();
      return latest;
    }
    const { session } = await api('/api/sessions', { method: 'POST', body: { botId } });
    S.api.sessions.push(session);
    S.botId = botId;
    S.groupId = null;
    S.sessionId = session.id;
    try {
      localStorage.setItem('noru.bot', botId);
      localStorage.setItem('noru.group', '');
      localStorage.setItem('noru.session', session.id);
    } catch {
      /* ignore */
    }
    renderPane();
    renderTopbar();
    renderTranscript();
    return session;
  })();
}

/* ---------- call audio + VAD (pull engines) ---------- */

// AudioWorklet tap: collects mono microphone PCM into 4096-sample blocks and
// posts copies to the renderer for VAD + WAV encoding. Runs on the audio
// thread, so it never jitters the UI and avoids the deprecated
// ScriptProcessorNode.
const MIC_TAP_WORKLET = `
class NovaMicTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(4096);
    this.n = 0;
    this.alive = true;
    this.port.onmessage = (e) => { if (e.data === 'stop') this.alive = false; };
  }
  process(inputs) {
    if (!this.alive) return false;
    const ch = inputs[0] && inputs[0][0];
    if (!ch || !ch.length) return true;
    let i = 0;
    while (i < ch.length) {
      const take = Math.min(this.block.length - this.n, ch.length - i);
      this.block.set(ch.subarray(i, i + take), this.n);
      this.n += take;
      i += take;
      if (this.n >= this.block.length) {
        const out = this.block.slice(0);
        this.port.postMessage(out, [out.buffer]);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('nova-mic-tap', NovaMicTap);
`;

async function startCallAudio(call) {
  if (!navigator.mediaDevices?.getUserMedia) {
    call.micError = 'Microphone access is not available.';
    if (call.mode === 'pull') throw new Error('Microphone access is needed for speech-to-text.');
    return false;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    call.micError = err?.message || 'Microphone access was blocked.';
    if (call.mode === 'pull') throw new Error('Microphone access is needed for speech-to-text.');
    return false;
  }
  if (!callIsActive(call)) {
    try {
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    return false;
  }
  let ctx = null;
  let analyser = null;
  let processor = null;
  let sink = null;
  try {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (AudioCtor) {
      ctx = new AudioCtor();
      try {
        ctx.resume?.();
      } catch {
        /* ignore */
      }
      const source = ctx.createMediaStreamSource(stream);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);
      // Raw PCM tap for on-device (pull) speech recognition: voice activity
      // detection + 16 kHz WAV encoding happen right here in the renderer.
      const handleMicChunk = (input) => {
        if (!callIsActive(call) || !call.audio) return;
        const chunk = new Float32Array(input.length);
        chunk.set(input);
        let sum = 0;
        for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
        const rms = Math.sqrt(sum / chunk.length);
        call.micRms = rms;
        if (call.mode === 'pull') pullAudioBlock(call, chunk, rms, call.audio.sampleRate);
      };
      if (ctx.audioWorklet && typeof window.AudioWorkletNode === 'function') {
        const tapUrl = URL.createObjectURL(new Blob([MIC_TAP_WORKLET], { type: 'application/javascript' }));
        try {
          await ctx.audioWorklet.addModule(tapUrl);
        } finally {
          URL.revokeObjectURL(tapUrl);
        }
        if (!callIsActive(call)) {
          try {
            ctx.close();
          } catch {
            /* ignore */
          }
          try {
            stream.getTracks().forEach((t) => t.stop());
          } catch {
            /* ignore */
          }
          return false;
        }
        processor = new window.AudioWorkletNode(ctx, 'nova-mic-tap', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [1],
          channelCount: 1,
          channelCountMode: 'explicit',
        });
        processor.port.onmessage = (e) => {
          if (e.data && typeof e.data.length === 'number') handleMicChunk(e.data);
        };
        sink = ctx.createGain();
        sink.gain.value = 0;
        source.connect(processor);
        processor.connect(sink);
        sink.connect(ctx.destination);
      } else if (typeof ctx.createScriptProcessor === 'function') {
        // Legacy fallback for engines without AudioWorklet support.
        processor = ctx.createScriptProcessor(4096, 1, 1);
        processor.onaudioprocess = (e) => handleMicChunk(e.inputBuffer.getChannelData(0));
        sink = ctx.createGain();
        sink.gain.value = 0;
        source.connect(processor);
        processor.connect(sink);
        sink.connect(ctx.destination);
      }
    }
  } catch {
    try {
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    if (ctx) {
      try {
        ctx.close();
      } catch {
        /* ignore */
      }
    }
    ctx = null;
    analyser = null;
    processor = null;
    sink = null;
  }
  call.audio = { stream, ctx, analyser, processor, sink, sampleRate: ctx?.sampleRate || 48000 };
  call.preroll = [];
  call.vadChunks = [];
  call.noiseFloor = 0.006;
  const time = analyser ? new Uint8Array(analyser.fftSize) : null;
  const bars = $$('#callLevel i');
  const tick = () => {
    if (!callIsActive(call) || !call.audio) return;
    let rms = 0;
    if (analyser && time) {
      analyser.getByteTimeDomainData(time);
      let sum = 0;
      for (let i = 0; i < time.length; i++) {
        const d = (time[i] - 128) / 128;
        sum += d * d;
      }
      rms = Math.sqrt(sum / time.length);
    }
    const meterOn = !call.muted && (call.phase === 'listening' || call.phase === 'hearing');
    const level = meterOn ? Math.min(1, rms * 4.2) : 0;
    call.level = level;
    const ov = $('#callOverlay');
    if (ov) ov.style.setProperty('--call-level', level.toFixed(3));
    for (let i = 0; i < bars.length; i++) {
      const falloff = 1 - Math.abs(i - (bars.length - 1) / 2) / (bars.length / 2 + 1);
      const h = Math.round(10 + level * 90 * falloff);
      bars[i].style.height = `${Math.max(10, Math.min(100, h))}%`;
    }
  };
  call.levelTimer = setInterval(tick, 90);
  return true;
}

function stopCallAudio(call) {
  if (!call) return;
  if (call.levelTimer) {
    clearInterval(call.levelTimer);
    call.levelTimer = null;
  }
  call.vadRecording = false;
  call.vadChunks = [];
  call.preroll = [];
  if (call.audio) {
    const proc = call.audio.processor;
    if (proc) {
      if (proc.port) {
        proc.port.onmessage = null;
        try {
          proc.port.postMessage('stop');
        } catch {
          /* ignore */
        }
      }
      proc.onaudioprocess = null;
      try {
        proc.disconnect();
      } catch {
        /* ignore */
      }
    }
    try {
      call.audio.sink?.disconnect?.();
    } catch {
      /* ignore */
    }
    try {
      call.audio.stream?.getTracks?.().forEach((t) => t.stop());
    } catch {
      /* ignore */
    }
    try {
      call.audio.ctx?.close?.();
    } catch {
      /* ignore */
    }
    call.audio = null;
  }
  const ov = $('#callOverlay');
  if (ov) ov.style.setProperty('--call-level', '0');
  $$('#callLevel i').forEach((b) => (b.style.height = '10%'));
}

function abortVadClip(call) {
  call.vadRecording = false;
  call.vadChunks = [];
  call.preroll = [];
  call.vadLoud = 0;
  call.vadStartedAt = 0;
  call.vadLastVoice = 0;
}

/**
 * Process one block of microphone PCM for pull-mode voice activity detection.
 * A short pre-roll keeps the start of the first word intact, then speech is
 * collected until ~0.9s of silence (or 30s) before being sent to the server.
 */
function pullAudioBlock(call, chunk, rms, sampleRate) {
  if (!callIsActive(call) || !call.audio || call.muted) return;
  if (call.phase !== 'listening' && call.phase !== 'hearing') {
    call.preroll = [];
    call.vadLoud = 0;
    return;
  }
  const rate = sampleRate || call.audio.sampleRate || 48000;
  const floor = Math.max(0.004, Math.min(0.05, Number(call.noiseFloor) || 0.006));
  const threshold = Math.max(0.016, floor * 2.6);
  const voiced = rms > threshold;
  const now = Date.now();
  if (!call.vadRecording) {
    call.preroll.push(chunk);
    let total = 0;
    for (const c of call.preroll) total += c.length;
    const maxPre = Math.round(rate * 0.4);
    while (total > maxPre && call.preroll.length > 1) total -= call.preroll.shift().length;
    if (voiced) {
      call.vadLoud = (call.vadLoud || 0) + 1;
      if (call.vadLoud >= 2) startVadClip(call, rate);
    } else {
      call.vadLoud = 0;
      // Track steady room noise without letting the floor creep up to speech level.
      call.noiseFloor = Math.min(0.03, floor * 0.96 + rms * 0.04);
    }
    return;
  }
  call.vadChunks.push(chunk);
  if (voiced) call.vadLastVoice = now;
  const silence = now - (call.vadLastVoice || now);
  const elapsed = now - (call.vadStartedAt || now);
  if (silence >= 900 || elapsed >= 30000) stopVadClip(call);
}

function startVadClip(call, sampleRate) {
  if (!call.audio || call.vadRecording) return;
  call.vadChunks = call.preroll.slice();
  call.preroll = [];
  call.vadSampleRate = sampleRate || call.audio.sampleRate || 48000;
  call.vadRecording = true;
  call.vadStartedAt = Date.now();
  call.vadLastVoice = Date.now();
  call.vadLoud = 0;
  call.userCapText = '';
  call.botCapText = '';
  setCallPhase(call, 'hearing');
}

function stopVadClip(call) {
  if (!call.vadRecording) return;
  call.vadRecording = false;
  setCallPhase(call, 'thinking');
  finishVadClip(call);
}

/** Encode mono float chunks as 16 kHz PCM16 WAV (whisper.cpp's native input). */
function encodePcm16Wav(chunks, sampleRate) {
  const inputRate = Number(sampleRate) || 48000;
  let totalSamples = 0;
  for (const c of chunks) totalSamples += c.length;
  const targetRate = 16000;
  const ratio = inputRate / targetRate;
  const outLength = totalSamples ? Math.max(1, Math.floor(totalSamples / ratio)) : 0;
  const out = new Int16Array(outLength);
  if (outLength) {
    if (ratio <= 1.01) {
      let idx = 0;
      for (const c of chunks) {
        for (let i = 0; i < c.length && idx < outLength; i++, idx++) {
          const s = Math.max(-1, Math.min(1, c[i]));
          out[idx] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
      }
    } else {
      // Box-filter downsample (averages each input window) for clean anti-aliasing.
      let acc = 0;
      let accN = 0;
      let pos = 0;
      let outIdx = 0;
      for (const c of chunks) {
        for (let i = 0; i < c.length && outIdx < outLength; i++, pos++) {
          acc += c[i];
          accN++;
          if (pos + 1 >= (outIdx + 1) * ratio) {
            const v = accN ? acc / accN : 0;
            const s = Math.max(-1, Math.min(1, v));
            out[outIdx++] = s < 0 ? s * 0x8000 : s * 0x7fff;
            acc = 0;
            accN = 0;
          }
        }
      }
    }
  }
  const dataSize = out.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  if (out.length) new Int16Array(buffer, 44, out.length).set(out);
  return new Blob([buffer], { type: 'audio/wav' });
}

async function finishVadClip(call) {
  if (!callIsActive(call)) return;
  const token = call.turnToken;
  const chunks = call.vadChunks;
  const sampleRate = call.vadSampleRate || call.audio?.sampleRate || 48000;
  call.vadChunks = [];
  call.preroll = [];
  let blob;
  try {
    blob = encodePcm16Wav(chunks, sampleRate);
  } catch {
    blob = null;
  }
  if (!blob || blob.size < 1600) {
    if (callIsActive(call) && token === call.turnToken && call.phase === 'thinking') setCallPhase(call, 'listening');
    return;
  }
  const st = $('#callStatusText');
  if (st) st.textContent = 'Transcribing...';
  try {
    const res = await fetch('/api/voice/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: blob,
    });
    const data = await res.json().catch(() => ({}));
    if (!callIsActive(call) || token !== call.turnToken || call.phase === 'error') return;
    if (!res.ok) throw new Error(data.error || `Transcription failed (${res.status}).`);
    const text = String(data.text || '').replace(/\s+/g, ' ').trim();
    if (!text) {
      setCallPhase(call, 'listening');
      return;
    }
    if (call.muted) {
      setCallPhase(call, 'muted');
      return;
    }
    call.userCapText = text;
    updateCallCaptions(call);
    runCallTurn(call, text);
  } catch (err) {
    if (!callIsActive(call) || token !== call.turnToken) return;
    setCallPhase(call, 'listening');
    showCallNotice(call, err?.message || 'Could not transcribe your speech.');
  }
}

/* ---------- speech output (text-to-speech) ---------- */

function stripForSpeech(raw) {
  let t = String(raw || '');
  t = t.replace(/```[\s\S]*?```/g, ' ');
  t = t.replace(/`([^`]*)`/g, '$1');
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  t = t.replace(/https?:\/\/\S+/g, ' ');
  t = t.replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '');
  t = t.replace(/[*_~]{1,3}/g, '');
  t = t.replace(/\|/g, ' ');
  t = t.replace(/<[^>]+>/g, ' ');
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '');
  t = t.replace(/\s+/g, ' ').trim();
  return t;
}

function pickSystemVoice(lang, pitch) {
  const voices = refreshSystemVoices();
  if (!voices.length) return null;
  const want = String(lang || 'en-US').toLowerCase().replace('_', '-');
  const prefix = want.slice(0, 2);
  const maleRe =
    /(david|mark|guy|ryan|george|james|christopher|eric|brian|andrew|roger|steffan|sean|male)/;
  const femaleRe =
    /(zira|hazel|jenny|aria|susan|samantha|victoria|karen|moira|tessa|michelle|eva|clara|libby|sonia|natasha|maisie|freya|amber|ashley|ana|cora|elizabeth|monica|emma|female)/;
  let best = null;
  let bestScore = -Infinity;
  for (const v of voices) {
    const vl = String(v.lang || '').toLowerCase().replace('_', '-');
    const name = String(v.name || '').toLowerCase();
    let score = 0;
    if (vl === want) score += 60;
    else if (vl.startsWith(prefix)) score += 35;
    else score -= 30;
    if (prefix === 'en' && vl.startsWith('en')) score += 4;
    const isMale = maleRe.test(name) && !/female/.test(name);
    const isFemale = femaleRe.test(name);
    if (pitch < 0.97 && isMale) score += 18;
    if (pitch < 0.97 && isFemale) score -= 8;
    if (pitch >= 1.0 && isFemale) score += 28;
    if (pitch >= 1.04 && isFemale) score += 8;
    if (pitch >= 1.0 && isMale) score -= 14;
    if (/desktop/.test(name)) score += 6;
    if (/natural|online|neural/.test(name)) score += 8;
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

function enqueueCallSpeech(call, piece) {
  if (!callIsActive(call)) return;
  const text = stripForSpeech(piece);
  if (!text) return;
  if (call.speakerOff) return;
  call.speechQueue.push({ text, token: call.turnToken, promise: null, abort: null });
  pumpCallSpeech(call);
}

function feedCallSpeech(call, delta) {
  if (!delta || !callIsActive(call)) return;
  call.speechBuf += delta;
  for (let guard = 0; guard < 20; guard++) {
    const buf = call.speechBuf.replace(/^\s+/, '');
    call.speechBuf = buf;
    const m = /^([\s\S]*?[.!?]+)(?=\s|$)/.exec(buf);
    if (!m) break;
    call.speechBuf = buf.slice(m[0].length).replace(/^\s+/, '');
    enqueueCallSpeech(call, m[1]);
  }
  call.speechBuf = call.speechBuf.replace(/^\s+/, '');
  if (call.speechBuf.trim().length > 240) {
    const buf = call.speechBuf;
    let cut = buf.lastIndexOf(' ', 220);
    if (cut < 80) cut = 220;
    enqueueCallSpeech(call, buf.slice(0, cut));
    call.speechBuf = buf.slice(cut).replace(/^\s+/, '');
  }
}

function flushCallSpeech(call) {
  if (!callIsActive(call)) return;
  const rest = (call.speechBuf || '').trim();
  call.speechBuf = '';
  if (rest) enqueueCallSpeech(call, rest);
  call.sayDone = true;
  pumpCallSpeech(call);
  maybeCallTurnIdle(call, call.turnToken);
}

/** Fetch (and cache per-item) the neural voice clip for one sentence. */
function ensureSpeechItem(call, item) {
  if (!item) return null;
  if (item.blob) return Promise.resolve(item.blob);
  if (item.promise) return item.promise;
  const voiceInfo = call.voice || voiceById('liora');
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  item.abort = ctrl;
  const speakLang = call.speakLang && call.speakLang !== 'auto' ? call.speakLang : 'auto';
  const p = (async () => {
    const res = await fetch('/api/voice/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: item.text, voice: voiceInfo.id, lang: speakLang }),
      signal: ctrl?.signal,
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      const err = new Error(j.error || `Voice failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    const blob = await res.blob();
    if (!blob.size) throw new Error('Voice returned empty audio');
    item.blob = blob;
    return blob;
  })();
  item.promise = p;
  p.catch(() => {});
  return p;
}

/** Drop queued/playing call speech and abort any in-flight voice requests. */
function stopCallSpeechNow(call) {
  if (!call) return;
  try {
    call.cancelSpeechAudio?.();
  } catch {
    /* ignore */
  }
  call.cancelSpeechAudio = null;
  for (const it of call.speechQueue || []) {
    try {
      it.abort?.abort();
    } catch {
      /* ignore */
    }
  }
  if (call.currentSpeechItem) {
    try {
      call.currentSpeechItem.abort?.abort();
    } catch {
      /* ignore */
    }
  }
  call.currentSpeechItem = null;
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
  call.speaking = false;
  call.speakingUtter = null;
  call.speechAudio = null;
}

/** Play one synthesized WAV through an audio element; resolves true when finished. */
function playCallSpeechBlob(call, blob, token) {
  return new Promise((resolve) => {
    if (!callIsActive(call) || token !== call.turnToken) return resolve(false);
    const voiceInfo = call.voice || voiceById('liora');
    const rate = Math.max(0.6, Math.min(1.9, (Number(voiceInfo.rate) || 1) * (call.speed || 1)));
    let url = '';
    let audio;
    try {
      url = URL.createObjectURL(blob);
      audio = new Audio(url);
    } catch {
      return resolve(false);
    }
    audio.playbackRate = rate;
    try {
      audio.preservesPitch = true;
      audio.webkitPreservesPitch = true;
      audio.mozPreservesPitch = true;
    } catch {
      /* ignore */
    }
    let done = false;
    const cancel = () => finish(false);
    const finish = (ok) => {
      if (done) return;
      done = true;
      audio.onplaying = null;
      audio.onended = null;
      audio.onerror = null;
      try {
        audio.pause();
      } catch {
        /* ignore */
      }
      try {
        audio.removeAttribute('src');
        audio.load?.();
      } catch {
        /* ignore */
      }
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
      if (call.speechAudio === audio) call.speechAudio = null;
      if (call.speakingUtter === audio) call.speakingUtter = null;
      if (call.cancelSpeechAudio === cancel) call.cancelSpeechAudio = null;
      if (!ok && callIsActive(call) && token === call.turnToken && !call.speakerOff && call.phase === 'speaking') {
        setCallPhase(call, 'thinking');
      }
      resolve(ok);
    };
    call.speechAudio = audio;
    call.speakingUtter = audio;
    call.cancelSpeechAudio = cancel;
    audio.onplaying = () => {
      if (!callIsActive(call) || token !== call.turnToken || call.speechAudio !== audio) return;
      setCallPhase(call, 'speaking');
    };
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    try {
      const pr = audio.play();
      if (pr && typeof pr.then === 'function') {
        pr.catch(() => {
          // AbortError / NotAllowedError: skip ahead to the fallback voice.
          if (!call.active || call.speakerOff) finish(false);
          else finish(false);
        });
      }
    } catch {
      finish(false);
    }
  });
}

/** Built-in browser speech fallback (prefers brighter, friendlier voices). */
function speakCallSystem(call, text, token) {
  return new Promise((resolve) => {
    if (!callIsActive(call) || token !== call.turnToken || call.speakerOff) return resolve(false);
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return resolve(false);
    let utter;
    try {
      utter = new SpeechSynthesisUtterance(text);
    } catch {
      return resolve(false);
    }
    const voiceInfo = call.voice || voiceById('liora');
    const pitch = Math.max(0.95, Math.min(1.6, Number(voiceInfo.pitch) || 1.1));
    const rate = Math.max(0.75, Math.min(1.8, (Number(voiceInfo.rate) || 1) * (call.speed || 1)));
    utter.pitch = pitch;
    utter.rate = rate;
    utter.volume = 1;
    const baseLang = voiceInfo.lang || 'en-US';
    utter.lang = call.speakLang && call.speakLang !== 'auto' ? call.speakLang : baseLang;
    const sys = pickSystemVoice(utter.lang, pitch);
    if (sys) utter.voice = sys;
    let done = false;
    const cancel = () => finish(false);
    const finish = (ok) => {
      if (done) return;
      done = true;
      utter.onstart = null;
      utter.onend = null;
      utter.onerror = null;
      if (call.cancelSpeechAudio === cancel) call.cancelSpeechAudio = null;
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* ignore */
      }
      if (!ok && callIsActive(call) && token === call.turnToken && !call.speakerOff && call.phase === 'speaking') {
        setCallPhase(call, 'thinking');
      }
      resolve(ok);
    };
    call.cancelSpeechAudio = cancel;
    call.speakingUtter = utter;
    utter.onstart = () => {
      if (callIsActive(call) && token === call.turnToken) setCallPhase(call, 'speaking');
    };
    utter.onend = () => finish(true);
    utter.onerror = () => finish(true);
    try {
      window.speechSynthesis.speak(utter);
    } catch {
      finish(false);
    }
  });
}

async function pumpCallSpeech(call) {
  if (!callIsActive(call) || call.speaking) return;
  const token = call.turnToken;
  if (!call.speechQueue.length) {
    if (call.sayDone) maybeCallTurnIdle(call, token);
    return;
  }
  if (call.speakerOff) {
    call.speechQueue.length = 0;
    if (call.sayDone) maybeCallTurnIdle(call, token);
    return;
  }
  const item = call.speechQueue.shift();
  if (item.token !== token) {
    pumpCallSpeech(call);
    return;
  }
  call.speaking = true;
  call.currentSpeechItem = item;
  // Synthesize the next sentence while this one is being spoken.
  const next = call.speechQueue.find((q) => q.token === token);
  if (next && call.ttsAvailable) ensureSpeechItem(call, next).catch(() => {});
  let spoke = false;
  if (call.ttsAvailable) {
    try {
      const blob = await ensureSpeechItem(call, item);
      if (!callIsActive(call) || token !== call.turnToken || call.speakerOff) return;
      spoke = await playCallSpeechBlob(call, blob, token);
    } catch {
      spoke = false;
    }
  }
  if (call.currentSpeechItem === item) call.currentSpeechItem = null;
  if (!callIsActive(call) || token !== call.turnToken) return;
  if (call.speakerOff) {
    call.speaking = false;
    pumpCallSpeech(call);
    return;
  }
  if (!spoke) {
    // No neural audio available: fall back to built-in voices, or stay silent.
    await speakCallSystem(call, item.text, token);
  }
  if (!callIsActive(call) || token !== call.turnToken) return;
  call.speaking = false;
  pumpCallSpeech(call);
}

/* ---------- call listening helpers + state machine ---------- */

function callListen(call, on) {
  const p = api('/api/voice/listen', { method: 'POST', body: { on: !!on } });
  p.then(
    () => {
      if (call.ended) api('/api/voice/hangup', { method: 'POST', body: {} }).catch(() => {});
    },
    () => {
      if (call.ended) api('/api/voice/hangup', { method: 'POST', body: {} }).catch(() => {});
    },
  );
  return p;
}

function openCallEvents(call) {
  if (typeof EventSource === 'undefined') return;
  try {
    const es = new EventSource('/api/voice/events');
    call.es = es;
    es.onmessage = (e) => {
      if (!callIsActive(call)) return;
      let ev;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      if (ev && ev.type === 'voice') handleCallVoiceEvent(call, ev);
    };
  } catch {
    /* ignore */
  }
}

function closeCallEvents(call) {
  if (call?.es) {
    try {
      call.es.close();
    } catch {
      /* ignore */
    }
    call.es = null;
  }
}

function handleCallVoiceEvent(call, ev) {
  switch (ev.event) {
    case 'listening': {
      call.listening = true;
      break;
    }
    case 'paused': {
      call.listening = false;
      break;
    }
    case 'partial': {
      if (call.muted || call.mode !== 'push') break;
      if (call.phase !== 'listening' && call.phase !== 'hearing') break;
      const text = String(ev.text || '').trim();
      if (!text) break;
      if (call.phase === 'listening') call.botCapText = '';
      call.userCapText = text;
      setCallPhase(call, 'hearing');
      break;
    }
    case 'final': {
      if (call.muted || call.mode !== 'push') break;
      if (call.phase !== 'listening' && call.phase !== 'hearing') break;
      acceptCallUtterance(call, ev.text);
      break;
    }
    case 'error': {
      if (!call.active || call.phase === 'error') break;
      if (call.phase === 'connecting') {
        setCallError(call, ev.message || 'Voice recognition failed.');
      } else {
        showCallNotice(call, ev.message || 'Voice recognition error');
      }
      break;
    }
    default:
      break;
  }
}

function acceptCallUtterance(call, text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean || !callIsActive(call)) return;
  if (call.phase !== 'listening' && call.phase !== 'hearing') return;
  call.userCapText = clean;
  updateCallCaptions(call);
  runCallTurn(call, clean);
}

function cancelCallTurn(call) {
  call.turnToken += 1;
  clearTimeout(call.endTimer);
  call.endTimer = null;
  try {
    call.chatAbort?.abort();
  } catch {
    /* ignore */
  }
  call.chatAbort = null;
  stopCallSpeechNow(call);
  call.speechQueue = [];
  call.speechBuf = '';
  call.sayDone = true;
  call.rawText = '';
}

function maybeCallTurnIdle(call, token) {
  if (!callIsActive(call) || token !== call.turnToken) return;
  if (!call.sayDone || call.speaking || call.speechQueue.length) return;
  finishCallTurn(call, token);
}

function finishCallTurn(call, token) {
  if (!callIsActive(call) || token !== call.turnToken) return;
  if (call.phase !== 'thinking' && call.phase !== 'speaking') return;
  if (call.phase === 'error') return;
  clearTimeout(call.endTimer);
  call.endTimer = null;
  if (call.muted) {
    setCallPhase(call, 'muted');
    return;
  }
  resumeCallListening(call);
}

async function resumeCallListening(call) {
  if (!callIsActive(call) || call.muted || call.phase === 'error') return;
  if (call.speaking) return;
  if (call.listenResumeBusy) {
    call.resumeQueued = true;
    return;
  }
  call.listenResumeBusy = true;
  setCallPhase(call, 'listening');
  try {
    await callListen(call, true);
  } catch (err) {
    if (callIsActive(call)) setCallError(call, err?.message || 'Could not resume listening.');
  } finally {
    call.listenResumeBusy = false;
    if (call.resumeQueued) {
      call.resumeQueued = false;
      if (callIsActive(call) && !call.muted && call.phase === 'listening') resumeCallListening(call);
    }
  }
}

async function runCallTurn(call, text) {
  if (!callIsActive(call)) return;
  const token = ++call.turnToken;
  clearTimeout(call.endTimer);
  call.endTimer = null;
  call.userCapText = text;
  call.botCapText = '';
  call.rawText = '';
  call.speechBuf = '';
  call.speechQueue = [];
  stopCallSpeechNow(call);
  call.sayDone = false;
  setCallPhase(call, 'thinking');
  updateCallCaptions(call);
  callListen(call, false).catch(() => {});

  let session = currentSession();
  if (!session || session.botId !== call.botId || session.groupId) {
    try {
      session = await ensureCallSession(call.botId);
    } catch {
      session = null;
    }
    if (!callIsActive(call) || token !== call.turnToken) return;
    if (!session) {
      call.botCapText = 'Could not open a chat for this call.';
      updateCallCaptions(call);
      call.sayDone = true;
      call.endTimer = setTimeout(() => finishCallTurn(call, token), 1600);
      return;
    }
  }
  call.sessionId = session.id;
  const controller = new AbortController();
  call.chatAbort = controller;
  let streamError = '';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: session.id, text, voice: true }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || `request failed (${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!callIsActive(call) || token !== call.turnToken) {
        try {
          reader.cancel();
        } catch {
          /* ignore */
        }
        break;
      }
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) !== -1) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        const line = frame.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        let ev;
        try {
          ev = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        if (!callIsActive(call) || token !== call.turnToken) break;
        if (ev.type === 'text') {
          const delta = String(ev.delta || '');
          call.rawText += delta;
          call.botCapText = stripForSpeech(call.rawText) || call.rawText.trim();
          updateCallCaptions(call);
          feedCallSpeech(call, delta);
        } else if (ev.type === 'text_reset') {
          // Failed attempt or pre-tool narration: drop its provisional speech.
          call.rawText = '';
          call.speechBuf = '';
          call.speechQueue = [];
          call.botCapText = '';
          stopCallSpeechNow(call);
          updateCallCaptions(call);
        } else if (ev.type === 'assistant_end') {
          const msg = ev.message || {};
          const hasTools = (msg.toolCalls ?? []).length > 0;
          const content = msg.content;
          if (!hasTools) {
            if (typeof content === 'string' && content.trim() && !call.rawText.trim()) {
              call.rawText = content;
              call.botCapText = stripForSpeech(content) || content.trim();
              updateCallCaptions(call);
              feedCallSpeech(call, content);
            }
            flushCallSpeech(call);
          }
        } else if (ev.type === 'error') {
          streamError = String(ev.message || 'Something went wrong.');
        } else if (ev.type === 'upgrade_required') {
          streamError = String(ev.message || 'Hosted limit reached.');
        }
      }
    }
  } catch (err) {
    if (err?.name !== 'AbortError') {
      streamError = String(err?.message || err || 'Connection failed.');
    }
  } finally {
    if (call.chatAbort === controller) call.chatAbort = null;
  }
  if (!callIsActive(call) || token !== call.turnToken) return;
  if (streamError && !call.rawText.trim()) {
    call.botCapText = streamError;
    updateCallCaptions(call);
    setCallPhase(call, 'thinking');
    showCallNotice(call, streamError, 5000);
    call.sayDone = true;
    call.endTimer = setTimeout(() => finishCallTurn(call, token), 1400);
    return;
  }
  if (streamError) showCallNotice(call, streamError, 5000);
  call.sayDone = true;
  flushCallSpeech(call);
  pumpCallSpeech(call);
  maybeCallTurnIdle(call, token);
}

async function toggleCallMute() {
  const call = S.call;
  if (!callIsActive(call) || call.phase === 'error') return;
  call.muted = !call.muted;
  if (call.muted) {
    if (call.phase === 'listening' || call.phase === 'hearing') {
      call.userCapText = '';
      setCallPhase(call, 'muted');
    } else {
      updateCallControls(call);
    }
    abortVadClip(call);
    try {
      await callListen(call, false);
    } catch {
      /* ignore */
    }
  } else {
    updateCallControls(call);
    if (call.phase === 'muted') resumeCallListening(call);
  }
}

function toggleCallSpeaker() {
  const call = S.call;
  if (!callIsActive(call) || call.phase === 'error') return;
  call.speakerOff = !call.speakerOff;
  updateCallControls(call);
  if (call.speakerOff) {
    const wasSpeaking = call.speaking || !!call.speakingUtter || !!call.speechQueue.length;
    stopCallSpeechNow(call);
    call.speechQueue = [];
    if (wasSpeaking) {
      if (call.phase === 'speaking') setCallPhase(call, 'thinking');
      pumpCallSpeech(call);
    }
  }
}

function interruptCall() {
  const call = S.call;
  if (!callIsActive(call)) return;
  if (call.phase !== 'thinking' && call.phase !== 'speaking') return;
  cancelCallTurn(call);
  if (call.muted) {
    setCallPhase(call, 'muted');
    return;
  }
  resumeCallListening(call);
}

async function endCall(reason = 'user') {
  const call = S.call;
  if (!call) return;
  call.active = false;
  call.ended = true;
  call.turnToken += 1;
  if (call.timer) {
    clearInterval(call.timer);
    call.timer = null;
  }
  clearTimeout(call.endTimer);
  call.endTimer = null;
  clearTimeout(call.noticeTimer);
  call.noticeTimer = null;
  try {
    call.chatAbort?.abort();
  } catch {
    /* ignore */
  }
  call.chatAbort = null;
  stopCallSpeechNow(call);
  call.speechQueue = [];
  call.speechBuf = '';
  closeCallEvents(call);
  stopCallAudio(call);
  S.call = null;
  try {
    await api('/api/voice/hangup', { method: 'POST', body: {} });
  } catch {
    /* ignore */
  }
  const ov = $('#callOverlay');
  if (ov) {
    ov.classList.add('hidden');
    ov.setAttribute('aria-hidden', 'true');
    ov.dataset.phase = 'idle';
    for (const p of CALL_PHASES) ov.classList.remove(`is-${p}`);
  }
  document.body.classList.remove('in-call');
  const savedSession = call.sessionId;
  try {
    S.api = await api('/api/state');
    if (savedSession && S.api.sessions.some((s) => s.id === savedSession)) {
      S.sessionId = savedSession;
      const s = S.api.sessions.find((x) => x.id === savedSession);
      if (s && s.botId) S.botId = s.botId;
    }
    renderAll();
    try {
      localStorage.setItem('noru.bot', S.botId ?? '');
      localStorage.setItem('noru.group', S.groupId ?? '');
      localStorage.setItem('noru.session', S.sessionId ?? '');
    } catch {
      /* ignore */
    }
  } catch {
    /* keep the current view if the state refresh fails */
  }
  if (reason === 'error') toast('Call ended', true);
}

async function startCall(botId) {
  if (S.call?.active || callStarting) return;
  const bot = S.api?.bots?.find((b) => b.id === botId);
  if (!bot) {
    toast('Pick a bot to call first.', true);
    return;
  }
  if (S.streams.size) {
    toast('Wait for the current reply to finish, then call.', true);
    return;
  }
  closeVoicePicker();
  callStarting = true;
  try {
    if (S.groupId || S.botId !== bot.id) {
      await switchBot(bot.id);
    }
    if (S.call?.active) return;
    const liveBot = S.api.bots.find((b) => b.id === bot.id) || bot;
    const voice = voiceById(liveBot.voice);
    const call = makeCall(liveBot, voice);
    S.call = call;
    renderCallOverlay(liveBot, voice);
    setCallPhase(call, 'connecting');
    call.timer = setInterval(() => {
      if (callIsActive(call)) setCallTimerDisplay(call);
    }, 500);
    ensureCallSession(bot.id)
      .then((s) => {
        if (callIsActive(call)) call.sessionId = s.id;
      })
      .catch((err) => {
        call.sessionError = err?.message || 'Could not open a chat.';
      });
    openCallEvents(call);
    setCallTimerDisplay(call);
    const st = await api('/api/voice/status');
    if (!callIsActive(call)) return;
    call.statusInfo = st;
    call.engine = st.engine || 'windows';
    call.mode = st.mode || 'push';
    call.engineLabel = st.label || 'Voice';
    call.ttsAvailable = !!st.tts?.available;
    const sub = $('#callSub');
    if (sub) sub.textContent = `${voice.name} \u00b7 ${st.label || 'Voice'}`;
    if (!st.available) {
      setCallError(call, st.detail || 'Voice calls are not available on this device.');
      return;
    }
    if (call.mode === 'pull') {
      await startCallAudio(call);
      if (!callIsActive(call)) return;
      call.connectedAt = Date.now();
      setCallPhase(call, 'listening');
      setCallTimerDisplay(call);
      callListen(call, true).catch(() => {});
    } else {
      await startCallAudio(call).catch(() => {});
      if (!callIsActive(call)) return;
      setCallPhase(call, 'listening');
      callListen(call, true)
        .then(() => {
          if (callIsActive(call) && !call.connectedAt) {
            call.connectedAt = Date.now();
            setCallTimerDisplay(call);
          }
        })
        .catch((err) => {
          if (callIsActive(call)) setCallError(call, err?.message || 'Could not start listening.');
        });
    }
  } catch (err) {
    const call = S.call;
    if (call && call.active) setCallError(call, err?.message || 'Could not start the call.');
  } finally {
    callStarting = false;
  }
}

/* ------------------------------------------------------------------ */
/* connect apps modal                                                  */
/* ------------------------------------------------------------------ */

function connectState() {
  if (!S.connectApps) {
    S.connectApps = {
      query: '',
      category: 'All',
      moreOpen: false,
      expanded: new Set(),
      connectedOnly: false,
      dialog: null,
      botId: null,
      google: { gen: 0, pollTimer: null, url: '', error: '', state: '' },
    };
  }
  if (!S.connectApps.google) S.connectApps.google = { gen: 0, pollTimer: null, url: '', error: '', state: '' };
  return S.connectApps;
}

function googleUi() {
  return connectState().google;
}

function applyConnectorsPayload(data) {
  if (data && Array.isArray(data.catalog)) {
    S.api.connectors = {
      catalog: data.catalog,
      connectedCount: data.connectedCount ?? 0,
      google: data.google || S.api.connectors?.google || null,
      botId: data.botId || null,
    };
  }
}

async function openConnectApps({ botId = null, returnToEditor = false } = {}) {
  S.overlay = 'connect-apps';
  S.connectApps = {
    query: '',
    category: 'All',
    moreOpen: false,
    expanded: new Set(),
    connectedOnly: false,
    dialog: null,
    botId,
  };
  S.market = null;
  S.overlayReturn = returnToEditor ? reopenPendingBotEditor : null;
  try {
    const scoped = botId ? `?botId=${encodeURIComponent(botId)}` : '';
    const data = await api(`/api/connectors${scoped}`);
    applyConnectorsPayload(data);
  } catch {
    /* use cached catalog */
  }
  if (S.overlay !== 'connect-apps') return;
  renderConnectAppsShell();
}

function renderConnectAppsShell() {
  const st = connectState();
  const count = S.api.connectors?.connectedCount ?? 0;
  openOverlay(
    `
    <div class="ca-wrap">
      <div class="ca-head">
        <div class="ca-head-title"><h2 class="ca-title">Connect apps</h2>${st.botId ? `<span class="ca-forbot">Just for ${esc(S.api.bots.find((b) => b.id === st.botId)?.name || 'this bot')} - private to this bot</span>` : '<span class="ca-forbot">Shared with your bots when you allow it</span>'}</div>
        <div class="ca-head-right">
          <button type="button" class="ca-connected-pill ${st.connectedOnly ? 'on' : ''}" id="caConnectedPill" title="Show connected apps"><span class="ca-cp-ic" aria-hidden="true">⚡</span><span id="caConnectedCount">${count} connected</span><span class="ca-cp-chev" aria-hidden="true">›</span></button>
          <button type="button" class="ca-close close" title="Close" aria-label="Close">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
      </div>
      <div class="ca-search-row">
        <div class="ca-search">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>
          <input id="caSearch" type="text" placeholder="Search apps" autocomplete="off" value="${esc(st.query)}" aria-label="Search apps" />
          <button type="button" class="ca-search-clear ${st.query ? '' : 'hidden'}" id="caSearchClear" aria-label="Clear search" title="Clear">×</button>
        </div>
        <button type="button" class="ca-templates" id="caTemplates"><span class="ca-tpl-ic" aria-hidden="true">◉</span><span>Bot templates</span><span class="ca-tpl-arrow" aria-hidden="true">↗</span></button>
      </div>
      <div class="ca-pills" id="caPills"></div>
      <div class="ca-body" id="caBody"></div>
      <div class="ca-dialog-host" id="caDialogHost"></div>
    </div>
    `,
    'fomo-panel ca-panel',
  );
  bindConnectAppsShell();
  renderConnectPills();
  renderConnectBody();
  renderConnectDialog();
}

function bindConnectAppsShell() {
  const st = connectState();
  const search = $('#caSearch');
  search?.addEventListener('input', () => {
    st.query = search.value;
    $('#caSearchClear')?.classList.toggle('hidden', !st.query);
    renderConnectBody();
  });
  $('#caSearchClear')?.addEventListener('click', () => {
    st.query = '';
    if (search) {
      search.value = '';
      search.focus();
    }
    $('#caSearchClear')?.classList.add('hidden');
    renderConnectBody();
  });
  $('#caTemplates')?.addEventListener('click', () => openMarketplace());
  $('#caConnectedPill')?.addEventListener('click', () => {
    st.connectedOnly = !st.connectedOnly;
    st.query = '';
    if (search) search.value = '';
    $('#caSearchClear')?.classList.add('hidden');
    $('#caConnectedPill')?.classList.toggle('on', st.connectedOnly);
    renderConnectBody();
  });
  $('#caPills')?.addEventListener('click', (e) => {
    const catBtn = e.target.closest('[data-ca-cat]');
    if (catBtn) {
      st.category = catBtn.dataset.caCat;
      st.connectedOnly = false;
      st.query = '';
      if (search) search.value = '';
      $('#caSearchClear')?.classList.add('hidden');
      $('#caConnectedPill')?.classList.remove('on');
      renderConnectPills();
      renderConnectBody();
      const body = $('#caBody');
      if (body) body.scrollTop = 0;
      return;
    }
    if (e.target.closest('[data-ca-more]')) {
      const extraActive = CONNECTOR_CATS.slice(5).includes(st.category);
      st.moreOpen = !st.moreOpen && !extraActive;
      if (extraActive && !st.moreOpen) st.category = 'All';
      renderConnectPills();
      renderConnectBody();
    }
  });
  $('#caBody')?.addEventListener('click', (e) => {
    const viewAll = e.target.closest('[data-ca-viewall]');
    if (viewAll) {
      const k = viewAll.dataset.caViewall;
      if (st.expanded.has(k)) st.expanded.delete(k);
      else st.expanded.add(k);
      renderConnectBody();
      return;
    }
    const appPwBtn = e.target.closest('[data-ca-gmail-app-pw]');
    if (appPwBtn) {
      const def = (S.api.connectors?.catalog ?? []).find((c) => c.id === 'gmail_app_password');
      if (def) {
        if (def.connected) openConnectorManage(def);
        else openConnectorCreds(def, null);
      }
      return;
    }
    const gBtn = e.target.closest('[data-ca-google]');
    if (gBtn) {
      openGoogleDialog(gBtn.dataset.caGoogle || 'connect');
      return;
    }
    const connBtn = e.target.closest('[data-ca-connect]');
    const card = e.target.closest('[data-ca-card]');
    if (!connBtn && !card) return;
    const id = connBtn ? connBtn.dataset.caConnect : card.dataset.caCard;
    const def = (S.api.connectors?.catalog ?? []).find((c) => c.id === id);
    if (!def) return;
    if (def.connected) openConnectorManage(def);
    else openConnectorCreds(def, null);
  });
  const host = $('#caDialogHost');
  host?.addEventListener('click', (e) => {
    const dlg = connectState().dialog;
    if (!dlg) return;
    if (e.target.closest('[data-ca-dialog-close]') || e.target.classList?.contains('ca-dialog-back')) {
      st.dialog = null;
      renderConnectDialog();
      return;
    }
    const gAction = e.target.closest('[data-ca-google]');
    if (gAction) {
      openGoogleDialog(gAction.dataset.caGoogle || 'connect');
      return;
    }
    if (dlg.mode === 'google') {
      if (e.target.closest('[data-ca-google-reopen]')) {
        const u = googleUi().url;
        if (u) {
          try {
            window.open(u, '_blank');
          } catch {
            /* ignore */
          }
        }
        return;
      }
      if (e.target.closest('[data-ca-google-retry]')) {
        startGoogleFlow();
        return;
      }
      if (e.target.closest('[data-ca-google-change-client]')) {
        st.dialog = { mode: 'google', step: 'setup' };
        renderConnectDialog();
        return;
      }
      if (e.target.closest('[data-ca-google-disconnect]')) {
        disconnectGoogleAll();
        return;
      }
      if (e.target.closest('[data-ca-google-add]')) {
        startGoogleFlow();
        return;
      }
      return;
    }
    const def = (S.api.connectors?.catalog ?? []).find((c) => c.id === dlg.id);
    if (!def) return;
    const editBtn = e.target.closest('[data-ca-acct-edit]');
    if (editBtn) {
      const acct = (def.accounts || []).find((a) => a.id === editBtn.dataset.caAcctEdit);
      if (acct) openConnectorCreds(def, acct);
      return;
    }
    const addBtn = e.target.closest('[data-ca-acct-add]');
    if (addBtn) {
      openConnectorCreds(def, null);
      return;
    }
    const delBtn = e.target.closest('[data-ca-acct-del]');
    if (delBtn) disconnectConnectorAccount(def, delBtn.dataset.caAcctDel);
  });
  host?.addEventListener('submit', async (e) => {
    const gform = e.target.closest('#caGoogleSetupForm');
    if (gform) {
      e.preventDefault();
      await submitGoogleClient(gform);
      return;
    }
    const form = e.target.closest('#caCredForm');
    if (!form) return;
    e.preventDefault();
    await submitConnectorCreds(form);
  });
}

function renderConnectPills() {
  const host = $('#caPills');
  if (!host) return;
  const st = connectState();
  const main = CONNECTOR_CATS.slice(0, 5);
  const extra = CONNECTOR_CATS.slice(5);
  const showMore = st.moreOpen || extra.includes(st.category);
  const pill = (cat) =>
    `<button type="button" class="ca-pill ${st.category === cat && !st.connectedOnly ? 'active' : ''}" data-ca-cat="${esc(cat)}">${esc(cat)}</button>`;
  host.innerHTML =
    pill('All') +
    main.map(pill).join('') +
    (showMore ? extra.map(pill).join('') : '') +
    `<button type="button" class="ca-pill ca-pill-more" data-ca-more>More <span class="chev" aria-hidden="true">${showMore ? '⌃' : '⌄'}</span></button>`;
}

function connectorMatches(c, q) {
  return `${c.name} ${c.category} ${c.description}`.toLowerCase().includes(q);
}

function connectorCardHtml(c) {
  const col = /^#[0-9a-f]{3,8}$/i.test(c.col || '') ? c.col : '#4a4a55';
  return `<div class="ca-card ${c.connected ? 'connected' : ''}" data-ca-card="${esc(c.id)}">
    <span class="ca-ic" style="background:${esc(col)};color:${glyphInk(col)}">${esc(c.glyph || c.name.slice(0, 1))}</span>
    <span class="ca-card-main"><b>${esc(c.name)}</b><em>${esc(c.description || '')}</em></span>
    <button type="button" class="ca-connect ${c.connected ? 'on' : ''}" data-ca-connect="${esc(c.id)}">${c.connected ? 'Connected' : 'Connect'}</button>
  </div>`;
}

function connectSectionHtml(title, items, viewAll = null, banner = '') {
  const st = connectState();
  const expanded = viewAll ? st.expanded.has(viewAll.key) : false;
  const shown = viewAll && !expanded ? items.slice(0, 4) : items;
  return `<section class="ca-sec">
    ${banner || ''}
    <div class="ca-sec-head">
      <h3>${esc(title)}</h3>
      ${viewAll && items.length > 4 ? `<button type="button" class="ca-viewall" data-ca-viewall="${esc(viewAll.key)}">${expanded ? 'Show less' : 'View all'}</button>` : ''}
    </div>
    <div class="ca-grid">${shown.map(connectorCardHtml).join('')}</div>
  </section>`;
}

function renderConnectBody() {
  const host = $('#caBody');
  if (!host) return;
  const st = connectState();
  const catalog = (S.api.connectors?.catalog ?? []).filter(
    (c) => c.id !== 'gmail_app_password' || featureOn('gmail_connector'),
  );
  const q = st.query.trim().toLowerCase();
  let html = '';
  if (st.connectedOnly) {
    const conn = catalog.filter((c) => c.connected && (!q || connectorMatches(c, q)));
    html = conn.length
      ? connectSectionHtml('Connected apps', conn)
      : `<div class="ca-empty">No connected apps yet. Search or browse below to connect your first one.</div>`;
  } else if (q) {
    const found = catalog.filter((c) => connectorMatches(c, q));
    html = found.length
      ? connectSectionHtml('Results', found)
      : `<div class="ca-empty">No apps match “${esc(st.query.trim())}”. Try a different name.</div>`;
  } else if (st.category !== 'All') {
    const list = catalog.filter((c) => c.category === st.category);
    html = list.length
      ? connectSectionHtml(st.category, list)
      : `<div class="ca-empty">Nothing here yet.</div>`;
  } else {
    const rec = catalog.filter((c) => c.recommended);
    if (rec.length) html += connectSectionHtml('Recommended for you', rec, { key: '__rec' }, googleBandHtml());
    else html += `<section class="ca-sec">${googleBandHtml()}</section>`;
    for (const cat of CONNECTOR_CATS) {
      const list = catalog.filter((c) => c.category === cat);
      if (!list.length) continue;
      html += connectSectionHtml(cat, list, { key: cat });
    }
  }
  host.innerHTML = html;
}

/* ------------------------------------------------------------------ */
/* Google sign-in (Connect apps → one sign-in for Gmail/Drive/Calendar) */
/* ------------------------------------------------------------------ */

function googleBandHtml() {
  const g = S.api.connectors?.google || {};
  const connected = Number(g.connected) > 0;
  const acct = (g.accounts && g.accounts[0]) || null;
  const label = acct?.email || acct?.label || '';
  const configured = g.configured !== false;
  if (connected) {
    return `<div class="ca-gband on" id="caGoogleBand">
      <span class="ca-gband-ic">G</span>
      <div class="ca-gband-main"><b>Google connected</b><span>${esc(label || 'Your Google account')} · Gmail, Drive, Calendar, Docs &amp; Sheets</span></div>
      <button type="button" class="btn" data-ca-google="manage">Manage</button>
    </div>`;
  }
  return `<div class="ca-gband" id="caGoogleBand">
    <span class="ca-gband-ic">G</span>
    <div class="ca-gband-main"><b>Connect Google</b><span>Sign in once to use Gmail, Drive, Calendar, Docs &amp; Sheets. You approve access in your own browser.</span>${featureOn('gmail_connector') ? '<button type="button" class="ca-gband-alt" data-ca-gmail-app-pw>No Google Cloud project? Use a Gmail App Password</button>' : ''}</div>
    <button type="button" class="btn primary" data-ca-google="connect">${configured ? 'Connect Google' : 'Set up Google'}</button>
  </div>`;
}

function openGoogleDialog(mode = 'connect') {
  const st = connectState();
  const g = googleUi();
  const google = S.api.connectors?.google || {};
  g.error = '';
  if (mode === 'manage' && Number(google.connected) > 0) {
    const acct = (google.accounts && google.accounts[0]) || {};
    st.dialog = {
      mode: 'google',
      step: 'connected',
      email: acct.email || acct.label || '',
      name: acct.name || '',
      count: Number(google.connected) || 5,
      manage: true,
    };
    renderConnectDialog();
    return;
  }
  if (google.configured === false) {
    st.dialog = { mode: 'google', step: 'setup' };
    renderConnectDialog();
    return;
  }
  startGoogleFlow();
}

function stopGooglePoll() {
  const g = googleUi();
  if (g.pollTimer) {
    clearInterval(g.pollTimer);
    g.pollTimer = null;
  }
}

async function startGoogleFlow() {
  const st = connectState();
  const g = googleUi();
  stopGooglePoll();
  g.gen += 1;
  const gen = g.gen;
  g.url = '';
  g.state = '';
  g.error = '';
  st.dialog = { mode: 'google', step: 'waiting' };
  renderConnectDialog();
  let flow;
  try {
    flow = await api('/api/oauth/google/start', { method: 'POST', body: { botId: st.botId || undefined } });
  } catch (err) {
    if (gen !== g.gen) return;
    const msg = String(err?.message || 'Could not start Google sign-in');
    if (/not set up|client/i.test(msg)) {
      st.dialog = { mode: 'google', step: 'setup', error: msg };
      renderConnectDialog();
      return;
    }
    g.error = msg;
    st.dialog = { mode: 'google', step: 'error' };
    renderConnectDialog();
    return;
  }
  if (gen !== g.gen) return;
  g.url = flow.url || '';
  g.state = flow.state || '';
  st.dialog = { mode: 'google', step: 'waiting' };
  renderConnectDialog();
  try {
    window.open(flow.url, '_blank');
  } catch {
    /* the user can still use “Open sign-in page again” */
  }
  pollGoogleFlow(gen, flow.state);
}

function pollGoogleFlow(gen, state) {
  const g = googleUi();
  let busy = false;
  const tick = async () => {
    if (busy) return;
    if (gen !== g.gen || S.connectApps?.google !== g) {
      stopGooglePoll();
      return;
    }
    busy = true;
    let data;
    try {
      data = await api(`/api/oauth/google/flow?state=${encodeURIComponent(state)}`);
    } catch (err) {
      busy = false;
      const msg = String(err?.message || '');
      if (/unknown sign-in|expired/i.test(msg)) {
        stopGooglePoll();
        g.error = 'This sign-in link expired. Try again.';
        if (connectState().dialog?.mode === 'google' && connectState().dialog?.step === 'waiting') {
          connectState().dialog = { mode: 'google', step: 'error' };
          renderConnectDialog();
        }
      }
      return;
    }
    busy = false;
    if (gen !== g.gen) return;
    if (data.connectors) applyConnectorsPayload(data.connectors);
    if (data.status === 'connected') {
      stopGooglePoll();
      const email = data.email || data.connected?.email || '';
      const count = data.connected?.apps?.length || (S.api.connectors?.google?.connected ?? 5);
      const cur = connectState().dialog;
      if (cur?.mode === 'google') {
        connectState().dialog = { mode: 'google', step: 'connected', email, name: data.name || '', count };
      }
      refreshConnectAppsViews();
      renderConnectDialog();
      toast(email ? `Google connected — ${email}` : 'Google connected');
    } else if (data.status === 'error') {
      stopGooglePoll();
      g.error = data.error || 'Google sign-in failed';
      const cur = connectState().dialog;
      if (cur?.mode === 'google') {
        connectState().dialog = { mode: 'google', step: 'error' };
      }
      renderConnectDialog();
    }
  };
  g.pollTimer = setInterval(tick, 1100);
  setTimeout(tick, 500);
}

async function submitGoogleClient(form) {
  const g = googleUi();
  const clientId = form.querySelector('#caGoogleClientId')?.value.trim() || '';
  const clientSecret = form.querySelector('#caGoogleClientSecret')?.value.trim() || '';
  const errEl = $('#caGoogleErr');
  const btn = $('#caGoogleSave');
  try {
    if (btn) btn.disabled = true;
    const data = await api('/api/oauth/google/client', { method: 'POST', body: { clientId, clientSecret, botId: connectState().botId || undefined } });
    applyConnectorsPayload(data);
    toast('Google sign-in saved');
    g.gen += 1;
    await startGoogleFlow();
  } catch (err) {
    if (errEl) {
      errEl.textContent = err.message || 'Could not save Google sign-in settings';
      errEl.classList.remove('hidden');
    }
    if (btn) btn.disabled = false;
  }
}

async function disconnectGoogleAll() {
  try {
    const st0 = connectState();
    const data = await api('/api/oauth/google/disconnect', { method: 'POST', body: { botId: st0.botId || null } });
    applyConnectorsPayload(data);
    const st = connectState();
    st.dialog = null;
    renderConnectDialog();
    refreshConnectAppsViews();
    toast('Google disconnected');
  } catch (err) {
    toast(err.message || 'Could not disconnect Google', true);
  }
}

function openConnectorCreds(def, account) {
  const st = connectState();
  st.dialog = { mode: 'creds', id: def.id, accountId: account?.id || null };
  renderConnectDialog();
}

function openConnectorManage(def) {
  const st = connectState();
  st.dialog = { mode: 'manage', id: def.id };
  renderConnectDialog();
}

function renderConnectDialog() {
  const host = $('#caDialogHost');
  if (!host) return;
  const st = connectState();
  const dlg = st.dialog;
  if (!dlg) {
    host.innerHTML = '';
    return;
  }
  if (dlg.mode === 'google') {
    host.innerHTML = renderGoogleDialogHtml(dlg);
    if (dlg.step === 'setup') {
      const inp = host.querySelector('#caGoogleClientId');
      if (inp) setTimeout(() => inp.focus(), 30);
    }
    return;
  }
  const def = (S.api.connectors?.catalog ?? []).find((c) => c.id === dlg.id);
  if (!def) {
    st.dialog = null;
    host.innerHTML = '';
    return;
  }
  const col = /^#[0-9a-f]{3,8}$/i.test(def.col || '') ? def.col : '#4a4a55';
  if (dlg.mode === 'manage') {
    const accts = def.accounts || [];
    if (!accts.length) {
      st.dialog = null;
      host.innerHTML = '';
      return;
    }
    host.innerHTML = `<div class="ca-dialog-back" data-ca-dialog-back></div>
      <div class="ca-dialog" role="dialog" aria-modal="true" aria-label="${esc(def.name)} accounts">
        <div class="ca-dlg-head">
          <span class="ca-ic" style="background:${esc(col)};color:${glyphInk(col)}">${esc(def.glyph || def.name.slice(0, 1))}</span>
          <div class="ca-dlg-title"><b>${esc(def.name)}</b><span>${accts.length} account${accts.length === 1 ? '' : 's'} connected</span></div>
          <button type="button" class="ca-dlg-x" data-ca-dialog-close aria-label="Close" title="Close">×</button>
        </div>
        <div class="ca-accts">
          ${accts
            .map(
              (a) => `<div class="ca-acct" data-acct="${esc(a.id)}">
                <div class="ca-acct-main"><b>${esc(a.label || def.name)}</b><span>Connected ${esc(fmtDate(a.connectedAt))}</span></div>
                <button type="button" class="btn sm" data-ca-acct-edit="${esc(a.id)}">Update</button>
                <button type="button" class="btn sm danger" data-ca-acct-del="${esc(a.id)}">Disconnect</button>
              </div>`,
            )
            .join('')}
        </div>
        <div class="ca-dlg-actions">
          <button type="button" class="btn" data-ca-dialog-close>Done</button>
          <button type="button" class="btn primary" data-ca-acct-add="${esc(def.id)}">Add another account</button>
        </div>
      </div>`;
    return;
  }

  const account = dlg.accountId ? (def.accounts || []).find((a) => a.id === dlg.accountId) : null;
  const fields = (def.fields || [])
    .map((f) => {
      const val = account?.credentials?.[f.key] ?? '';
      const type = f.type === 'text' ? 'text' : 'password';
      return `<label class="ca-field">
        <span>${esc(f.label)}</span>
        <input type="${type}" data-ca-field="${esc(f.key)}" placeholder="${esc(f.placeholder || '')}" value="${esc(val)}" ${type === 'password' ? 'autocomplete="new-password"' : 'autocomplete="off"'} />
        ${f.help ? `<em>${esc(f.help)}</em>` : ''}
      </label>`;
    })
    .join('');
  const googleAlt =
    def.oauth === 'google'
      ? `<div class="ca-galt">
          <button type="button" class="btn ca-galt-btn" data-ca-google="connect"><span class="ca-galt-ic">G</span><span>Sign in with Google</span></button>
          <span class="ca-galt-or">connects all five Google apps at once, or paste an access token below</span>
        </div>`
      : '';
  host.innerHTML = `<div class="ca-dialog-back" data-ca-dialog-back></div>
    <div class="ca-dialog" role="dialog" aria-modal="true" aria-label="Connect ${esc(def.name)}">
      <div class="ca-dlg-head">
        <span class="ca-ic" style="background:${esc(col)};color:${glyphInk(col)}">${esc(def.glyph || def.name.slice(0, 1))}</span>
        <div class="ca-dlg-title"><b>${account ? `Update ${esc(def.name)}` : `Connect ${esc(def.name)}`}</b><span>Credentials stay on this computer</span></div>
        <button type="button" class="ca-dlg-x" data-ca-dialog-close aria-label="Close" title="Close">×</button>
      </div>
      ${googleAlt}
      <form class="ca-form" id="caCredForm" autocomplete="off">
        ${fields}
        <label class="ca-field">
          <span>Account label <em>optional</em></span>
          <input type="text" data-ca-label placeholder="${esc(def.name)}" value="${esc(account?.label || '')}" autocomplete="off" />
        </label>
        <div class="ca-form-err hidden" id="caFormErr"></div>
        <div class="ca-dlg-actions">
          <button type="button" class="btn" data-ca-dialog-close>Cancel</button>
          <button type="submit" class="btn primary" id="caCredSubmit">${account ? 'Save changes' : 'Connect'}</button>
        </div>
      </form>
    </div>`;
  const first = host.querySelector('.ca-form input');
  if (first) setTimeout(() => first.focus(), 30);
}

function renderGoogleDialogHtml(dlg) {
  const g = googleUi();
  const google = S.api.connectors?.google || {};
  const back = `<div class="ca-dialog-back" data-ca-dialog-back></div>`;
  const gIcon = `<span class="ca-ic ca-gicon" style="background:#ffffff;color:#1a73e8">G</span>`;
  const head = (sub) =>
    `<div class="ca-dlg-head">${gIcon}<div class="ca-dlg-title"><b>Google</b><span>${esc(sub)}</span></div><button type="button" class="ca-dlg-x" data-ca-dialog-close aria-label="Close" title="Close">×</button></div>`;

  if (dlg.step === 'setup') {
    const saved = google.configured && google.source === 'saved' ? google.clientId : '';
    return `${back}<div class="ca-dialog ca-dialog-google" role="dialog" aria-modal="true" aria-label="Set up Google sign-in">
      ${head('One-time setup on this computer')}
      <div class="ca-google-body">
        <p class="ca-google-lead">Nova uses your own free Google OAuth client so your sign-in stays on this computer. It takes about two minutes, once.</p>
        <ol class="ca-google-steps">
          <li>Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Google Cloud Console → Credentials</a> and pick or create a project.</li>
          <li>On the OAuth consent screen choose <b>External</b> (Testing) and add your Google account as a test user.</li>
          <li>Click <b>Create credentials → OAuth client ID → Desktop app</b>, then copy the Client ID and Client secret here.</li>
        </ol>
        <form id="caGoogleSetupForm" autocomplete="off">
          <label class="ca-field"><span>Client ID</span><input type="text" id="caGoogleClientId" placeholder="1234567890-abc.apps.googleusercontent.com" value="${esc(saved)}" autocomplete="off" spellcheck="false" /></label>
          <label class="ca-field"><span>Client secret</span><input type="password" id="caGoogleClientSecret" placeholder="GOCSPX-…" autocomplete="new-password" /></label>
          <div class="ca-form-err ${dlg.error ? '' : 'hidden'}" id="caGoogleErr">${esc(dlg.error || '')}</div>
          <div class="ca-dlg-actions">
            <button type="button" class="btn" data-ca-dialog-close>Cancel</button>
            <button type="submit" class="btn primary" id="caGoogleSave">Save &amp; connect</button>
          </div>
        </form>
      </div>
    </div>`;
  }

  if (dlg.step === 'waiting') {
    return `${back}<div class="ca-dialog ca-dialog-google" role="dialog" aria-modal="true" aria-label="Waiting for Google sign-in">
      ${head('Waiting for your browser…')}
      <div class="ca-google-body ca-google-wait">
        <div class="ca-gspin" aria-hidden="true"><span>G</span></div>
        <b>Finish signing in with Google</b>
        <p>We opened Google’s sign-in page in your browser. Choose your account and approve access — this dialog updates by itself.</p>
        <div class="ca-dlg-actions">
          <button type="button" class="btn" data-ca-dialog-close>Cancel</button>
          <button type="button" class="btn primary" data-ca-google-reopen>Open sign-in page again</button>
        </div>
      </div>
    </div>`;
  }

  if (dlg.step === 'connected') {
    const accounts = google.accounts || [];
    const email = dlg.email || accounts[0]?.email || '';
    const apps = (S.api.connectors?.catalog ?? [])
      .filter((c) => c.oauth === 'google' && c.connected)
      .map((c) => c.name);
    const appNames = apps.length ? apps : ['Gmail', 'Google Calendar', 'Google Drive', 'Google Docs', 'Google Sheets'];
    return `${back}<div class="ca-dialog ca-dialog-google" role="dialog" aria-modal="true" aria-label="Google connected">
      ${head('Connected')}
      <div class="ca-google-body ca-google-done">
        <div class="ca-gcheck" aria-hidden="true">✓</div>
        <b>${esc(email || 'Google account')} is connected</b>
        <p>Signed in on this computer. Your bots can use:</p>
        <div class="ca-gapps">${appNames.map((n) => `<span class="ca-gapp">${esc(n)}</span>`).join('')}</div>
        ${accounts.length > 1 ? `<div class="ca-gaccts">${accounts.map((a) => `<span>${esc(a.email || a.label || 'Google account')}</span>`).join('')}</div>` : ''}
        <div class="ca-dlg-actions">
          <button type="button" class="btn danger" data-ca-google-disconnect>Disconnect Google</button>
          <span class="ca-grow"></span>
          <button type="button" class="btn" data-ca-google-add>Add another account</button>
          <button type="button" class="btn primary" data-ca-dialog-close>Done</button>
        </div>
        <button type="button" class="ca-glink" data-ca-google-change-client>Use a different Google OAuth client</button>
      </div>
    </div>`;
  }

  return `${back}<div class="ca-dialog ca-dialog-google" role="dialog" aria-modal="true" aria-label="Google sign-in problem">
    ${head('Could not connect')}
    <div class="ca-google-body ca-google-done">
      <div class="ca-gcheck err" aria-hidden="true">!</div>
      <b>Google sign-in did not finish</b>
      <p>${esc(g.error || 'Something went wrong while talking to Google.')}</p>
      <div class="ca-dlg-actions">
        <button type="button" class="btn" data-ca-dialog-close>Cancel</button>
        <button type="button" class="btn primary" data-ca-google-retry>Try again</button>
      </div>
    </div>
  </div>`;
}

async function submitConnectorCreds(form) {
  const st = connectState();
  const dlg = st.dialog;
  if (!dlg) return;
  const def = (S.api.connectors?.catalog ?? []).find((c) => c.id === dlg.id);
  if (!def) return;
  const errEl = $('#caFormErr');
  const btn = $('#caCredSubmit');
  const credentials = {};
  for (const f of def.fields || []) {
    const input = form.querySelector(`[data-ca-field="${CSS.escape(f.key)}"]`);
    credentials[f.key] = input ? input.value.trim() : '';
  }
  const label = form.querySelector('[data-ca-label]')?.value.trim() || '';
  try {
    if (btn) btn.disabled = true;
    const data = await api(`/api/connectors/${encodeURIComponent(def.id)}/connect`, {
      method: 'POST',
      body: { credentials, label, accountId: dlg.accountId || null, botId: st.botId || null },
    });
    applyConnectorsPayload(data);
    st.dialog = null;
    refreshConnectAppsViews();
    renderConnectDialog();
    toast(`${def.name} connected`);
  } catch (err) {
    if (errEl) {
      errEl.textContent = err.message || 'Could not connect';
      errEl.classList.remove('hidden');
    }
    if (btn) btn.disabled = false;
  }
}

async function disconnectConnectorAccount(def, accountId) {
  const st = connectState();
  try {
    const scope = st.botId ? `&botId=${encodeURIComponent(st.botId)}` : '';
    const data = await api(
      `/api/connectors/${encodeURIComponent(def.id)}?account=${encodeURIComponent(accountId || '')}${scope}`,
      { method: 'DELETE' },
    );
    applyConnectorsPayload(data);
    const fresh = (S.api.connectors?.catalog ?? []).find((c) => c.id === def.id);
    if (st.dialog?.mode === 'manage') {
      if (fresh?.connected) openConnectorManage(fresh);
      else {
        st.dialog = null;
        renderConnectDialog();
      }
    }
    refreshConnectAppsViews();
    toast(`${def.name} disconnected`);
  } catch (err) {
    toast(err.message, true);
  }
}

function refreshConnectAppsViews() {
  if (S.overlay !== 'connect-apps') return;
  const count = S.api.connectors?.connectedCount ?? 0;
  const countEl = $('#caConnectedCount');
  if (countEl) countEl.textContent = `${count} connected`;
  renderConnectPills();
  renderConnectBody();
}

/* ------------------------------------------------------------------ */
/* bot templates / marketplace                                         */
/* ------------------------------------------------------------------ */

function fmtInstalls(n) {
  const v = Number(n) || 0;
  if (v >= 1000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(v);
}

function openMarketplace() {
  S.overlay = 'marketplace';
  S.market = { query: '', category: 'All', installing: null };
  // Keep any overlayReturn (e.g. reopening the bot editor after Connect apps).
  renderMarketplaceShell();
}

function renderMarketplaceShell() {
  const m = S.market || { query: '', category: 'All', installing: null };
  openOverlay(
    `
    <div class="mp-wrap">
      <div class="mp-head">
        <div class="mp-head-text">
          <h2 class="mp-title">Bot templates</h2>
          <p class="mp-sub">Ready-made bots from the Nova team and the people who use it.</p>
        </div>
        <button type="button" class="ca-close close" title="Close" aria-label="Close">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <div class="mp-controls">
        <div class="mp-cats" id="mpCats"></div>
        <div class="ca-search mp-search">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>
          <input id="mpSearch" type="text" placeholder="Search bots &amp; makers" autocomplete="off" value="${esc(m.query)}" aria-label="Search bots and makers" />
        </div>
      </div>
      <div class="mp-body" id="mpBody"></div>
    </div>
    `,
    'fomo-panel mp-panel',
  );
  $('#mpCats')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-mp-cat]');
    if (!chip || !S.market) return;
    S.market.category = chip.dataset.mpCat;
    renderMarketplace();
  });
  $('#mpSearch')?.addEventListener('input', (e) => {
    if (!S.market) return;
    S.market.query = e.target.value;
    renderMarketplace();
  });
  $('#mpBody')?.addEventListener('click', (e) => {
    const add = e.target.closest('[data-mp-add]');
    if (add) installMarketplaceTemplate(add.dataset.mpAdd);
  });
  renderMarketplace();
}

function renderMarketplace() {
  const m = S.market;
  if (!m) return;
  const catsEl = $('#mpCats');
  const bodyEl = $('#mpBody');
  if (!catsEl || !bodyEl) return;
  const mp = S.api.marketplace ?? { categories: ['All'], templates: [] };
  catsEl.innerHTML = (mp.categories || ['All'])
    .map(
      (c) => `<button type="button" class="mp-chip ${m.category === c ? 'active' : ''}" data-mp-cat="${esc(c)}">${esc(c)}</button>`,
    )
    .join('');
  const q = m.query.trim().toLowerCase();
  const list = (mp.templates || []).filter((t) => {
    if (m.category !== 'All' && t.category !== m.category) return false;
    if (!q) return true;
    return `${t.name} ${t.maker} ${t.tagline} ${t.description} ${t.category}`.toLowerCase().includes(q);
  });
  if (!list.length) {
    bodyEl.innerHTML = `<div class="mp-empty">No bot templates match your search.</div>`;
    return;
  }
  bodyEl.innerHTML = `<div class="mp-grid">${list
    .map((t) => {
      const bg = /^#[0-9a-f]{3,8}$/i.test(t.bg || '') ? t.bg : '#2a2a3a';
      const fg = /^#[0-9a-f]{3,8}$/i.test(t.fg || '') ? t.fg : '#fff';
      const busy = m.installing === t.id;
      return `<article class="mp-card" data-mp-card="${esc(t.id)}">
        <div class="mp-cover" style="background:radial-gradient(95% 85% at 50% 30%, ${esc(bg)} 0%, ${shadeHex(bg, 0.62)} 100%);color:${esc(fg)}">
          <span class="mp-glyph" aria-hidden="true">${esc(t.glyph || '✦')}</span>
          <span class="mp-installs">${esc(fmtInstalls(t.installs))} installed</span>
        </div>
        <div class="mp-card-body">
          <div class="mp-card-top"><b class="mp-name">${esc(t.name)}</b><span class="mp-cat">${esc(t.category)}</span></div>
          <div class="mp-maker"><span class="mp-maker-dot" aria-hidden="true">✦</span><span>${esc(t.maker || 'Nova')}</span></div>
          <p class="mp-tagline">${esc(t.tagline || t.description || '')}</p>
          <div class="mp-card-foot">
            <span class="mp-voice">${esc(t.connectors?.length ? `${t.connectors.length} apps` : 'No setup')}</span>
            <button type="button" class="mp-add" data-mp-add="${esc(t.id)}" ${m.installing ? 'disabled' : ''}>${busy ? 'Adding…' : 'Add'}</button>
          </div>
        </div>
      </article>`;
    })
    .join('')}</div>`;
}

async function installMarketplaceTemplate(id) {
  if (S.market?.installing) return;
  S.market.installing = id;
  renderMarketplace();
  try {
    const d = await api(`/api/marketplace/${encodeURIComponent(id)}/install`, { method: 'POST', body: {} });
    S.market = null;
    S.pendingBotEditor = null;
    S.overlayReturn = null;
    S.botId = d.bot.id;
    S.groupId = null;
    S.sessionId = d.session?.id || null;
    S.pane = 'sessions';
    closeOverlay();
    await refresh();
    toast(`${d.bot.name} added`);
  } catch (err) {
    if (S.market) S.market.installing = null;
    renderMarketplace();
    toast(err.message, true);
  }
}

/* ------------------------------------------------------------------ */
/* bot's computer — full-screen viewer                                 */
/* ------------------------------------------------------------------ */

/* Hosts the real browser <webview> elements above the viewer iframe. */
const novaWebHost = createTopWebHost({
  getFrame: () => $('#cvFrame'),
  getLayer: () => $('#novaWebHost'),
});
window.NovaWebHost = novaWebHost;

function focusViewerFrame() {
  const frame = $('#cvFrame');
  if (!frame) return;
  try {
    frame.focus();
    frame.contentWindow?.focus();
  } catch {
    /* ignore */
  }
}

function updateViewerBar() {
  const v = S.viewer;
  if (!v) return;
  const bar = $('#cvBar');
  if (!bar) return;
  const control = v.state?.controller === 'user';
  const mode = control ? 'control' : 'watch';
  if (bar.dataset.mode === mode) return;
  bar.dataset.mode = mode;
  bar.innerHTML = control
    ? `<div class="cv-pill">
         <span class="cv-pill-ic" aria-hidden="true">⌨</span><span class="cv-pill-label">You’re in control</span>
         <span class="cv-keys"><kbd>Alt</kbd><kbd>Alt</kbd> exit</span>
         <button type="button" class="cv-stop-btn" id="cvStop">Stop</button>
       </div>
       <button type="button" class="cv-end-btn" id="cvEnd" title="End session" aria-label="End session"><span></span></button>`
    : `<div class="cv-pill">
         <span class="cv-pill-ic" aria-hidden="true">👁</span><span class="cv-pill-label">Watching</span>
         <span class="cv-keys"><kbd>Esc</kbd> exit</span>
         <button type="button" class="cv-take-btn" id="cvTake">Take control</button>
       </div>
       <button type="button" class="cv-end-btn" id="cvEnd" title="End session" aria-label="End session"><span></span></button>`;
  $('#cvEnd', bar)?.addEventListener('click', () => exitComputerViewer());
  $('#cvTake', bar)?.addEventListener('click', () => takeViewerControl());
  $('#cvStop', bar)?.addEventListener('click', () => releaseViewerControl());
  const screen = $('#screen');
  if (screen) screen.classList.toggle('control', control);
}

function viewerSetState(next) {
  const v = S.viewer;
  if (!v || !next) return;
  v.state = next;
  updateViewerBar();
  const screen = $('#cvFrame')?.contentDocument?.getElementById('screen');
  if (screen) screen.classList.toggle('control', next.controller === 'user');
}

async function takeViewerControl() {
  const v = S.viewer;
  if (!v) return;
  try {
    const d = await api(`/api/bots/${encodeURIComponent(v.botId)}/computer/control`, {
      method: 'POST',
      body: { action: 'take' },
    });
    if (!S.viewer || S.viewer !== v) return;
    if (d.computer) viewerSetState(d.computer);
    focusViewerFrame();
  } catch (err) {
    toast(err.message, true);
  }
}

async function releaseViewerControl() {
  const v = S.viewer;
  if (!v) return;
  try {
    const d = await api(`/api/bots/${encodeURIComponent(v.botId)}/computer/control`, {
      method: 'POST',
      body: { action: 'release' },
    });
    if (!S.viewer || S.viewer !== v) return;
    if (d.computer) viewerSetState(d.computer);
    focusViewerFrame();
  } catch (err) {
    toast(err.message, true);
  }
}

async function exitComputerViewer() {
  const v = S.viewer;
  if (!v) return;
  S.viewer = null;
  clearTimeout(v.timer);
  try {
    v.es?.close();
  } catch {
    /* ignore */
  }
  try {
    window.NovaWebHost?.clear?.();
  } catch {
    /* ignore */
  }
  const ov = $('#computerOverlay');
  if (ov) {
    ov.classList.add('hidden');
    ov.innerHTML = '';
    ov.setAttribute('aria-hidden', 'true');
  }
  if (v.state?.controller === 'user') {
    try {
      await api(`/api/bots/${encodeURIComponent(v.botId)}/computer/control`, {
        method: 'POST',
        body: { action: 'release' },
      });
    } catch {
      /* ignore */
    }
  }
  $('#input')?.focus();
}

function openComputerViewer(botId) {
  const bot = S.api.bots.find((b) => b.id === botId);
  const ov = $('#computerOverlay');
  if (!bot || !ov || S.viewer) return;
  const v = { botId, state: null, es: null, timer: null, stage: 'connecting' };
  S.viewer = v;
  try {
    window.NovaWebHost?.clear?.();
  } catch {
    /* ignore */
  }
  ov.innerHTML = `
    <div class="cv-stage">
      <div class="cv-screen-box">
        <div class="cv-connecting" id="cvConnecting">
          <span class="cv-dots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
          <span>Connecting</span>
        </div>
        <iframe class="cv-frame hidden" id="cvFrame" title="${esc(bot.name)}’s computer" tabindex="0"></iframe>
        <div class="nova-web-host" id="novaWebHost"></div>
      </div>
    </div>
    <div class="cv-bar" id="cvBar" data-mode=""></div>`;
  ov.classList.remove('hidden');
  ov.setAttribute('aria-hidden', 'false');
  updateViewerBar();

  try {
    const es = new EventSource(`/api/bots/${encodeURIComponent(botId)}/computer/events`);
    v.es = es;
    es.onmessage = (e) => {
      if (S.viewer !== v) return;
      let ev;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      if (ev.type === 'computer' && ev.state) viewerSetState(ev.state);
    };
  } catch {
    /* ignore */
  }
  fetch(`/api/bots/${encodeURIComponent(botId)}/computer`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (S.viewer === v && d?.computer) viewerSetState(d.computer);
    })
    .catch(() => {});

  v.timer = setTimeout(async () => {
    if (S.viewer !== v) return;
    try {
      await api(`/api/bots/${encodeURIComponent(botId)}/computer/wake`, { method: 'POST', body: {} });
    } catch {
      /* keep going — the page still loads */
    }
    if (S.viewer !== v) return;
    const frame = $('#cvFrame');
    if (!frame) return;
    frame.addEventListener(
      'load',
      () => {
        if (S.viewer !== v) return;
        $('#cvConnecting')?.classList.add('hidden');
        frame.classList.remove('hidden');
        v.stage = 'live';
        focusViewerFrame();
      },
      { once: true },
    );
    frame.src = `/computer.html?bot=${encodeURIComponent(botId)}&full=1&name=${encodeURIComponent(bot.name)}`;
  }, 900);
}

window.addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  if (!S.viewer) return;
  if (e.data?.type === 'nova-release-control') releaseViewerControl();
  else if (e.data?.type === 'nova-exit-viewer') {
    if (S.viewer.state?.controller === 'user') releaseViewerControl();
    else exitComputerViewer();
  }
});

/* ---------------- command palette ---------------- */

const PALETTE_COMMANDS = [
  {
    kind: 'action',
    label: 'Town 2.0 — living agents, projects, news & construction',
    run: () => S.town2UI?.openTown('town'),
    keys: 'town 2.0 mayor projects family trees children news center construction knowledge cookbook library god mode history world',
  },
  { kind: 'action', label: 'Inspect running tasks', keys: 'running activity agents work', run: () => openWork('activity') },
  {
    kind: 'action',
    label: 'work center — tasks, queue, approvals & AFK',
    run: () => openWork('tasks'),
    keys: 'work tasks queue approvals inbox notifications afk lockin timeline reports checklist agents',
  },
  {
    kind: 'action',
    label: 'new task — queue work for an agent',
    run: () => openNewTask(),
    keys: 'task new queue delegate agent assign background',
  },
  {
    kind: 'action',
    label: 'AFK mode — let agents work in the background',
    run: () => openWork('afk'),
    keys: 'afk away autonomous background auto approve budget emergency stop',
  },
  {
    kind: 'action',
    label: 'lock-in mode — focus agents on your work',
    run: () => openWork('lockin'),
    keys: 'lockin focus agents project tasks',
  },
  {
    kind: 'action',
    label: 'toggle companion',
    run: () => toggleCompanion(),
    keys: 'companion pet mascot character sound motion',
  },
  { kind: 'action', label: 'new chat', chat: true, run: () => newChat(), keys: 'chat new' },
  { kind: 'action', label: 'new bot', run: () => openBotEditor(null), keys: 'bot create customize' },
  {
    kind: 'action',
    label: 'customize current bot',
    run: () => {
      if (S.groupId) openGroupEditor(S.groupId);
      else openBotEditor(S.botId);
    },
    keys: 'customization agent bot edit instructions appearance color avatar',
  },
  { kind: 'action', label: 'new group', run: () => openGroupEditor(null), keys: 'group team agents create' },
  {
    kind: 'action',
    label: 'edit current group',
    run: () => (S.groupId ? openGroupEditor(S.groupId) : toast('open a group first', true)),
    keys: 'group edit members agents',
  },
  {
    kind: 'action',
    label: 'change model — open Settings → Model',
    run: () => openSettings('model'),
    keys: 'model switch change ai settings default',
  },
  {
    kind: 'action',
    label: 'appearance — theme, accent, density',
    run: () => openSettings('appearance'),
    keys: 'appearance theme dark light amoled daylight accent color font density layout look',
  },
  {
    kind: 'action',
    label: 'API keys & connections — connect Claude or your own API keys',
    run: () => openModels(),
    keys: 'api key provider free claude anthropic openai gemini openrouter byok models connect',
  },
  {
    kind: 'action',
    label: 'plan & usage - Free plan, Nova Plus Pro ($5/month), Nova Business ($10/month)',
    run: () => openPlan(),
    keys: 'plan billing upgrade pay pro pricing $5 $10 plus license usage quota limit hosted nova cloud noru cloud discord whitelist connect',
  },
  {
    kind: 'action',
    label: 'owner console - update log, whitelist & licenses',
    run: () => openOwner(),
    keys: 'owner admin update log release features whitelist licenses stats private',
    ownerOnly: true,
  },
  { kind: 'action', label: 'routines', run: () => openRoutines(), keys: 'schedule cron' },
  {
    kind: 'action',
    label: 'connect apps — give bots access to your tools',
    run: () => openConnectApps(),
    keys: 'connectors apps integrations google github slack notion connect accounts',
  },
  {
    kind: 'action',
    label: 'bot templates — ready-made bots',
    run: () => openMarketplace(),
    keys: 'templates marketplace gallery install new bots',
  },
  {
    kind: 'action',
    label: "open this bot's computer",
    run: () => (S.botId && !S.groupId ? openComputerViewer(S.botId) : toast('open a solo bot first', true)),
    keys: 'computer desktop screen control wake view',
  },
  {
    kind: 'action',
    label: "connect apps for this bot",
    run: () => (S.botId && !S.groupId ? openConnectApps({ botId: S.botId, returnToEditor: false }) : openConnectApps()),
    keys: 'bot connectors apps enable',
  },
  {
    kind: 'action',
    label: 'settings',
    run: () => openSettings('model'),
    keys: 'settings preferences options mode permission model appearance workspace',
  },
];

async function executePaletteItem(item) {
  if (!item) return;
  closeOverlay();
  try {
    await item.run();
  } catch (err) {
    toast(err.message || 'Could not run this command.', true);
  }
}

async function pauseAgentTasks(botId) {
  const { work } = await api('/api/work');
  const tasks = work.tasks.filter(t => t.botId === botId && ['running', 'queued'].includes(t.status));
  if (!tasks.length) return toast('This agent has no running or queued tasks.');
  const results = await Promise.allSettled(tasks.map(t =>
    api('/api/work/tasks/' + encodeURIComponent(t.id) + '/pause', { method: 'POST', body: {} })));
  const failures = results.filter(r => r.status === 'rejected').length;
  await openWork('tasks');
  if (failures) toast('Could not pause ' + failures + ' tasks. Check the queue.', true);
  else toast('Pause requested. Running work stops at the next safe checkpoint.');
}

function openPalette() {
  S.overlay = 'palette';
  const state = S.palette = { query: '', index: 0 };
  $('#panel').className = 'panel palette';
  $('#panel').innerHTML = `
    <input id="paletteInput" placeholder="Search commands, agents, conversations and projects…" autocomplete="off"
      aria-label="Search Nova" role="combobox" aria-controls="paletteList" aria-expanded="true" />
    <div class="palette-list" id="paletteList" role="listbox" aria-label="Search results"></div>`;
  $('#overlay').classList.remove('hidden');
  $('#paletteInput').focus();
  renderPalette();
  $('#paletteInput').addEventListener('input', (e) => {
    state.query = e.target.value.trim().toLowerCase();
    state.index = 0;
    renderPalette();
  });
  $('#paletteInput').addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = state.items.length;
      state.index = n ? (state.index + (e.key === 'ArrowUp' ? -1 : 1) + n) % n : 0;
      renderPalette();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executePaletteItem(state.items[state.index]);
    }
  });
}

function paletteItems() {
  const { query } = S.palette;
  const words = query.split(/\s+/);
  const matches = text => {
    const value = text.toLowerCase();
    return words.every(word => value.includes(word));
  };
  const actions = PALETTE_COMMANDS.filter(c =>
    (!c.ownerOnly || S.owner) && matches(c.label + ' ' + c.keys));
  const bots = S.api.bots
    .filter(b => matches('switch bot agent ' + b.name))
    .map(b => ({ kind: 'agent', chat: true, label: b.name, run: () => switchBot(b.id) }));
  const groups = (S.api.groups ?? [])
    .filter(g => matches('switch group ' + g.name))
    .map(g => ({ kind: 'group', chat: true, label: g.name, run: () => switchGroup(g.id) }));
  const pausable = new Set((S.api.work?.tasks || [])
    .filter(t => ['running','queued'].includes(t.status)).map(t => t.botId));
  const pauses = S.api.bots.filter(b => pausable.has(b.id) && matches('pause agent tasks ' + b.name))
    .map(b => ({ kind: 'pause', label: 'Pause current tasks for ' + b.name, run: () => pauseAgentTasks(b.id) }));
  const conversations = (S.api.sessions || []).filter(s =>
    matches('conversation chat history ' + (s.title || 'New chat')) ||
    (query.length >= 3 && s.messages?.some(m => ['user','assistant'].includes(m.role) && typeof m.content === 'string' && matches(m.content))))
    .sort((a,b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0,50)
    .map(s => ({
      kind: 'chat', chat: true,
      label: (s.title || 'New chat') + ' · ' + ((s.groupId ? S.api.groups : S.api.bots)?.find(b => b.id === (s.groupId || s.botId))?.name || 'Nova'),
      run: () => { S.pane = 'sessions'; return switchSession(s.id); },
    }));
  return [...actions, ...groups, ...bots, ...pauses, ...conversations];
}

function renderPalette() {
  const state = S.palette;
  const items = state.items = paletteItems();
  const sel = state.index = Math.min(state.index, Math.max(0, items.length - 1));
  $('#paletteList').innerHTML = items.length
    ? items.map((it,i) => `
        <div class="palette-item ${i === sel ? 'sel' : ''}" data-i="${i}" id="palette-option-${i}" role="option" aria-selected="${i === sel}">
          <span style="overflow-wrap:anywhere">${esc(it.label)}</span>
          <span class="kind">${esc(it.kind)}</span>
        </div>`).join('')
    : '<div class="palette-item" role="status">No matches</div>';
  if (items.length) $('#paletteInput').setAttribute('aria-activedescendant', 'palette-option-' + sel);
  else $('#paletteInput').removeAttribute('aria-activedescendant');
  $('#paletteList .sel')?.scrollIntoView({ block: 'nearest' });
  $('#paletteList').onclick = e => {
    const el = e.target.closest('[data-i]');
    if (el) executePaletteItem(items[Number(el.dataset.i)]);
  };
}

/* ------------------------------------------------------------------ */
/* shell wiring                                                        */
/* ------------------------------------------------------------------ */

function renderAll() {
  renderPane();
  renderTopbar();
  renderTranscript();
}

function autosize() {
  const ta = $('#input');
  ta.style.height = 'auto';
  ta.style.height = `${Math.min(200, ta.scrollHeight)}px`;
}

$('#input').addEventListener('input', () => {
  autosize();
});
$('#input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
});
$('#send').addEventListener('click', send);

/* Clicking a mascot (or the row that owns it) wakes only that mascot. */
$('#app')?.addEventListener('click', (e) => {
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;
  if (target.closest('.item-edit, .item-del')) return;
  const direct = target.closest('[data-wake]');
  if (direct) {
    wakeMascot(direct.dataset.wake, direct);
    return;
  }
  const row = target.closest('.item[data-bot], .item[data-group], .item[data-session]');
  const host = row?.querySelector('.ava[data-wake]');
  if (host) wakeMascot(host.dataset.wake, host);
});
$('#app')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const target =
    e.target instanceof Element ? e.target.closest('[data-wake][role="button"]') : null;
  if (!target) return;
  e.preventDefault();
  wakeMascot(target.dataset.wake, target);
});

/* rail */
$$('.rail-btn').forEach((btn) =>
  btn.addEventListener('click', async () => {
    const pane = btn.dataset.pane;
    if (pane === 'town') return S.town2UI?.openTown('town');
    if (pane === 'update') return openUpdate();
    if (pane === 'owner') return openOwner();
    if (pane === 'plan') return openPlan();
    if (pane === 'models') return openModels();
    if (pane === 'settings') return openSettings();
    if (pane === 'marketplace') return openMarketplace();
    S.pane = pane;
    S.search = '';
    $('#searchInput').value = '';
    // Chats (home) = solo bot mode; Groups page = group mode.
    if (pane === 'sessions' && S.groupId) {
      const lastSolo = S.api.sessions
        .filter((s) => s.botId && !s.groupId)
        .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
      const target = S.api.bots.find((b) => b.id === lastSolo?.botId) || S.api.bots[0];
      if (target) {
        await switchBot(target.id);
        return;
      }
    }
    if (pane === 'groups' && !S.groupId) {
      const groups = S.api.groups ?? [];
      const stamp = (g) => {
        const latest = S.api.sessions
          .filter((s) => s.groupId === g.id)
          .map((s) => String(s.updatedAt))
          .sort()
          .at(-1);
        return latest || String(g.updatedAt || '');
      };
      const target = groups.slice().sort((a, b) => stamp(b).localeCompare(stamp(a)))[0];
      if (target) {
        await switchGroup(target.id);
        return;
      }
    }
    renderPane();
  }),
);

/* pane head */
$('#newChatBtn').addEventListener('click', () => newChat());
$('#composerPlus')?.addEventListener('click', () => openPalette());

/* pictures in chat: attach button, file picker, paste and drag-drop */
$('#composerAttach')?.addEventListener('click', () => $('#attachInput')?.click());
$('#attachInput')?.addEventListener('change', (e) => {
  const input = e.currentTarget;
  const files = Array.from(input.files || []);
  input.value = '';
  if (files.length) addAttachmentsFromFiles(files);
});
$('#input')?.addEventListener('paste', (e) => {
  if (!featureOn('image_tools')) return;
  const files = Array.from(e.clipboardData?.items || [])
    .filter((it) => it.kind === 'file' && String(it.type || '').startsWith('image/'))
    .map((it) => it.getAsFile())
    .filter(Boolean);
  if (!files.length) return;
  e.preventDefault();
  addAttachmentsFromFiles(files);
});
const composerCardEl = $('.composer-card');
if (composerCardEl) {
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  composerCardEl.addEventListener('dragenter', (e) => {
    if (!featureOn('image_tools') || !hasFiles(e)) return;
    e.preventDefault();
    composerCardEl.classList.add('drag-over');
  });
  composerCardEl.addEventListener('dragover', (e) => {
    if (!featureOn('image_tools') || !hasFiles(e)) return;
    e.preventDefault();
    composerCardEl.classList.add('drag-over');
  });
  composerCardEl.addEventListener('dragleave', (e) => {
    if (!composerCardEl.contains(e.relatedTarget)) composerCardEl.classList.remove('drag-over');
  });
  composerCardEl.addEventListener('drop', (e) => {
    if (!featureOn('image_tools')) return;
    e.preventDefault();
    composerCardEl.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length) addAttachmentsFromFiles(files);
  });
}
window.addEventListener('dragover', (e) => {
  if (featureOn('image_tools') && Array.from(e.dataTransfer?.types || []).includes('Files')) {
    e.preventDefault();
  }
});
window.addEventListener('drop', (e) => {
  if (featureOn('image_tools') && Array.from(e.dataTransfer?.types || []).includes('Files')) {
    e.preventDefault();
  }
});

$('#paneSearch').addEventListener('click', () => {
  const wrap = $('#searchWrap');
  const open = wrap.classList.toggle('hidden') === false;
  $('#paneSearch').classList.toggle('on', open);
  if (open) {
    $('#searchInput').focus();
  } else {
    S.search = '';
    $('#searchInput').value = '';
    renderPane();
  }
});

$('#searchInput').addEventListener('input', (e) => {
  S.search = e.target.value.toLowerCase();
  renderPane();
});

$('#paneAdd').addEventListener('click', () => {
  if (S.pane === 'groups') openGroupEditor(null);
  else if (S.pane === 'routines') openRoutines();
  else openBotEditor(null);
});

$('#modelChip').addEventListener('click', () => openSettings('model'));
$('#modeChip').addEventListener('click', () => openSettings('behavior'));
$('#customizeBtn').addEventListener('click', () => {
  if (S.groupId) openGroupEditor(S.groupId);
  else openBotEditor(S.botId);
});

$('#botPanelToggle')?.addEventListener('click', () => {
  setBotPanelOpen(!S.botPanelOpen);
});
$('#botPanelBackdrop')?.addEventListener('click', () => setBotPanelOpen(false));

/* live voice call controls */
$('#callBtn')?.addEventListener('click', () => {
  if (S.botId && !S.groupId) startCall(S.botId);
});
$('#callMute')?.addEventListener('click', () => toggleCallMute());
$('#callSpeaker')?.addEventListener('click', () => toggleCallSpeaker());
$('#callEnd')?.addEventListener('click', () => endCall('user'));
$('#callInterrupt')?.addEventListener('click', () => interruptCall());

window.addEventListener('keydown', (e) => {
  if (S.call?.active) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      endCall('user');
    }
    return;
  }
  if (S.viewer) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (S.viewer.state?.controller === 'user') releaseViewerControl();
      else exitComputerViewer();
    }
    return;
  }
  if (S.voicePicker && e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeVoicePicker();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (S.overlay === 'settings') {
      requestCloseOverlay().then(() => openPalette());
    } else if (S.overlay) requestCloseOverlay();
    else openPalette();
    return;
  }
  if (e.key === 'Escape') {
    if (S.overlay) requestCloseOverlay();
    else if (S.voicePicker) return;
    else if (S.botPanelOpen) setBotPanelOpen(false);
    else abort();
  }
});

/* boot */

async function toggleCompanion() {
  const cur = normalizeSettings(S.api?.settings || {});
  const next = !(cur.companionEnabled !== false);
  try {
    await api('/api/settings', { method: 'POST', body: { ...cur, companionEnabled: next } });
    S.api = await api('/api/state');
    applyAppearance(S.api.settings);
    S.companion?.refresh?.();
    toast(next ? 'Companion enabled' : 'Companion hidden');
  } catch (err) {
    toast(err.message || 'Could not update the companion', true);
  }
}

function handleLockInEvent(lockIn, summary) {
  const active = !!lockIn?.active && !lockIn?.paused;
  document.body.classList.toggle('lockin-active', active);
  try {
    window.dispatchEvent(new CustomEvent('nova:lockin', { detail: { lockIn, summary } }));
  } catch {
    /* ignore */
  }
  if (summary) {
    if (summary.completed) {
      sfx('lockin.complete', { category: 'notification' });
      S.companion?.celebrate?.();
      toast('Lock-In complete — project finished! 🎉');
    } else if (summary.at && Date.now() - Date.parse(summary.at) < 5000) {
      toast('Lock-In session ended.');
    }
  }
}

function initWorkCenter() {
  if (S.workUI) return;
  S.workUI = initWorkUI({
    getState: () => S.api,
    api,
    toast,
    playSound: sfx,
    getBotId: () => S.botId,
    getSessionId: () => S.sessionId,
    getOverlay: () => S.overlay,
    openPanel: (html, extraClass, overlayName) => openPanel(html, extraClass, overlayName),
    closePanel: () => closePanel(),
    avatarHtml: (botId, size) => {
      const b = S.api?.bots?.find((x) => x.id === botId) || S.api?.work?.family?.children?.find(c => c.id === botId);
      return avatarSvg(botId || 'agent', size || 36, true, '', b?.appearance);
    },
    onWork: (work) => {
      if (S.api) S.api.work = work;
      renderRail();
    },
    onActivity: () => {},
    onLiveMessage: (ev) => {
      if (ev?.ack && !(ev.sessionId === S.sessionId && S.streams.has(ev.sessionId))) toast(ev.ack);
    },
    onLockIn: (lockIn, summary) => handleLockInEvent(lockIn, summary),
    onReport: (report) => toast(report?.title ? `${report.title} saved` : 'Report saved'),
    openBotEditor: (botId) => openBotEditor(botId, { tab: 'look' }),
    onFamilyEvent: (ev) => {
      if (ev?.reason === 'stage_up') {
        const c = (S.api?.work?.family?.children || []).find((x) => x.id === ev.childId);
        if (c) toast(`${c.name} grew to ${c.stageName}!`);
      } else if (ev?.reason === 'child_created') {
        refresh().catch(() => {});
      } else if (ev?.reason === 'child_updated' || ev?.reason === 'graduated') {
        refresh().catch(() => {});
      }
    },
    onFamilyChanged: () => {
      refresh().catch(() => {});
    },
  });
  if (S.api?.work?.lockIn) handleLockInEvent(S.api.work.lockIn, null);
}

function initTown2() {
  if (S.town2UI) return;
  S.town2UI = initTown2UI({
    api,
    toast,
    getState: () => S.api,
    getOverlay: () => S.overlay,
    openPanel: (html, extraClass, overlayName) => openPanel(html, extraClass, overlayName),
    refreshState: () => refresh(),
    openWork: (tab) => openWork(tab || 'tasks'),
    openChat: async (botId) => {
      closeOverlay();
      S.pane = 'sessions';
      await switchBot(botId);
      $('#input')?.focus();
    },
    openBotEditor: (botId) => openBotEditor(botId, { tab: 'look' }),
    avatarHtml: (botId, size, appearance) => {
      const b = S.api?.bots?.find((x) => x.id === botId)
        || (S.api?.work?.family?.children || []).find((c) => c.id === botId || c.botId === botId)
        || S.api?.town2?.children?.[botId]
        || null;
      const look = appearance || b?.appearance || null;
      return avatarSvg(botId || 'agent', size || 48, true, '', look);
    },
  });
}

function initCompanion() {
  if (S.companion) return;
  const host = $('#companionHost');
  if (!host) return;
  S.companion = createCompanion({
    host,
    getBot: () => {
      const group = currentGroup();
      if (group) {
        return {
          id: group.id,
          name: group.name,
          tagline: group.name,
          instructions: '',
          appearance: { character: '' },
        };
      }
      const bot = currentBot();
      return bot || { id: 'noru', name: 'Nova', tagline: 'Nova companion' };
    },
    getActivity: (botId) => S.api?.work?.byBot?.[botId]?.activity || null,
    getSettings: soundSettings,
    playSound: sfx,
    getStreaming: () => hasActiveStream(),
  });
  S.companion?.refresh?.();
}

(async function boot() {
  try {
    S.api = await api('/api/state');
    initSounds(soundSettings);
    initWorkCenter();
    initTown2();
    initCompanion();
    S.botId = localStorage.getItem('noru.bot') || localStorage.getItem('al.bot') || S.api.bots[0]?.id || null;
    S.groupId = localStorage.getItem('noru.group') || null;
    S.sessionId = localStorage.getItem('noru.session') || localStorage.getItem('al.session') || null;
    await refresh();
    refreshPlanAccess();
    refreshOwnerAccess();
    $('#input').focus();
  } catch (err) {
    $('#transcript').innerHTML = `<div class="empty"><h2>cannot reach the server</h2><p>${esc(err.message)}</p></div>`;
  }
})();
