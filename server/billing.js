import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, providerBase, saveConfig } from './store.js';
import { clearCooldowns } from './providers.js';

/**
 * Plans & hosted usage.
 *
 *   Free : a genuinely great free plan — bring your own API keys (Claude,
 *          OpenAI, Gemini, …) or local Ollama, unlimited and never metered by
 *          us, plus a daily token allowance of the built-in hosted Nova Cloud
 *          models. Works without Discord. Bigger tasks and longer chats use
 *          more tokens, so they draw down the daily budget faster.
 *   Plus : Nova Plus Pro ($5/month). Adds a lot more — a much larger daily
 *          hosted token budget (500K/day by default), the hosted models across
 *          every chat, group and routine, and priority access to new Pro
 *          features. Activation is handled by connecting a Discord account
 *          through the Nova bot and having the Discord server owner whitelist
 *          that account (`/whitelist @user`). Legacy keys still work.
 *   Business : Nova Business ($10/month). For power users, teams and heavy
 *          daily workloads — 1M hosted tokens/day (2× Plus, 20× Free), all
 *          four hosted models, and everything in Plus. Activated the same way
 *          (`/whitelist @user plan:business`) or with a Business license key.
 *
 * Budgets reset at midnight UTC. The gateway is the source of truth for token
 * usage, Discord link state and whitelist validity; this module just talks to
 * it.
 */

const num = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    tokens: num(process.env.NORU_FREE_TOKENS, 50_000),
    price: '$0',
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    tokens: num(process.env.NORU_PLUS_TOKENS, 500_000),
    price: process.env.NORU_PLUS_PRICE || '$5 / month',
  },
  business: {
    id: 'business',
    name: 'Business',
    tokens: num(process.env.NORU_BUSINESS_TOKENS, 1_000_000),
    price: process.env.NORU_BUSINESS_PRICE || '$10 / month',
  },
};

export function cloudUrl(cfg) {
  return providerBase(cfg, 'noru').replace(/\/+$/, '');
}

/** App version reported in presence heartbeats (falls back if package.json is unavailable). */
const APP_VERSION = (() => {
  try {
    const pkg = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
    const v = JSON.parse(fs.readFileSync(pkg, 'utf8'))?.version;
    return String(v || '0.2.0').slice(0, 32);
  } catch {
    return '0.2.0';
  }
})();

function maskKey(key) {
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

async function cloudFetch(cfg, path, { licenseKey, method = 'GET', body, timeout = 4500 } = {}) {
  const key = licenseKey === undefined ? cfg.billing?.licenseKey || '' : licenseKey;
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (key) headers.Authorization = `Bearer ${key}`;
  if (cfg.billing?.deviceId) headers['X-Noru-Device'] = cfg.billing.deviceId;
  return fetch(`${cloudUrl(cfg)}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
}

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

const emptyDiscord = () => ({
  linked: false,
  id: null,
  username: null,
  globalName: null,
  displayName: null,
  whitelisted: false,
  whitelistedAt: null,
  whitelistedBy: null,
  linkedAt: null,
  bot: null,
});

function cleanFeatures(raw) {
  return Array.isArray(raw) ? raw.map((x) => String(x)) : null;
}

/** Ask the gateway who we are (plan + today's usage + Discord link). Never throws. */
export async function fetchMe(cfg, { licenseKey, timeout } = {}) {
  try {
    const res = await cloudFetch(cfg, '/me', { licenseKey, timeout });
    const j = await readJson(res);
    if (res.ok && j) {
      const unlimited = j.unlimited === true;
      return {
        online: true,
        valid: true,
        plan: j.plan === 'business' ? 'business' : j.plan === 'plus' ? 'plus' : 'free',
        unlimited,
        limit: unlimited ? null : Number(j.limit) || PLANS.free.tokens,
        used: Number(j.used) || 0,
        remaining: unlimited ? null : Math.max(0, Number(j.remaining ?? 0)),
        planRemaining: unlimited
          ? null
          : Math.max(0, Number(j.planRemaining ?? Math.max(0, (Number(j.limit) || PLANS.free.tokens) - (Number(j.used) || 0)))),
        owner: j.owner === true,
        features: cleanFeatures(j.features),
        featureLog: Array.isArray(j.featureLog) ? j.featureLog : null,
        resetsAt: unlimited ? null : j.resetsAt ?? null,
        usageUnit: j.usage === 'messages' ? 'messages' : 'tokens',
        requestsToday: Number.isFinite(Number(j.requestsToday)) ? Number(j.requestsToday) : null,
        license: j.license ?? null,
        discord: j.discord ?? emptyDiscord(),
        plans: j.plans ?? null,
      };
    }
    return {
      online: true,
      valid: false,
      status: res.status,
      plan: 'free',
      unlimited: false,
      limit: PLANS.free.tokens,
      used: null,
      remaining: null,
      owner: false,
      features: null,
      featureLog: null,
      discord: j?.discord ?? emptyDiscord(),
      error: j?.error?.message ?? j?.message ?? `Nova Cloud returned ${res.status}`,
    };
  } catch {
    return {
      online: false,
      valid: true,
      plan: 'free',
      unlimited: false,
      limit: PLANS.free.tokens,
      used: null,
      remaining: null,
      owner: false,
      features: null,
      featureLog: null,
      discord: emptyDiscord(),
      error: null,
    };
  }
}

/** Short-lived feature/owner access cache for server-side UI gating. */
const FEATURE_CACHE_STALE_MS = 5 * 60_000;
let featureCache = { at: 0, key: '', value: null };
let featureEpoch = 0;
let featureRefresh = { key: '', promise: null };

export function clearFeatureCache() {
  featureEpoch++;
  featureCache = { at: 0, key: '', value: null };
  featureRefresh = { key: '', promise: null };
}

const featureCacheKey = (cfg) =>
  `${cloudUrl(cfg)}|${cfg.billing?.deviceId || ''}|${cfg.billing?.licenseKey || ''}`;

function cacheFeatureAccess(cfg, value) {
  featureEpoch++;
  featureCache = { at: Date.now(), key: featureCacheKey(cfg), value };
}

function accessValueFromMe(me) {
  return me.online && me.valid && Array.isArray(me.features)
    ? { online: true, owner: me.owner === true, unlimited: me.unlimited === true, features: me.features }
    : { online: Boolean(me.online), owner: false, unlimited: false, features: null };
}

function refreshFeatureAccess(cfg, key) {
  if (featureRefresh.promise && featureRefresh.key === key) return featureRefresh.promise;
  const epoch = featureEpoch;
  let promise;
  promise = (async () => {
    const me = await fetchMe(cfg, { timeout: 2500 });
    const value = accessValueFromMe(me);
    if (featureEpoch === epoch && featureCacheKey(cfg) === key) cacheFeatureAccess(cfg, value);
    return value;
  })()
    .catch(() => {
      const value = { online: false, owner: false, unlimited: false, features: null };
      if (featureEpoch === epoch && featureCacheKey(cfg) === key) cacheFeatureAccess(cfg, value);
      return value;
    })
    .finally(() => {
      if (featureRefresh.promise === promise) featureRefresh = { key: '', promise: null };
    });
  featureRefresh = { key, promise };
  return promise;
}

export async function getFeatureAccess(cfg, { maxAgeMs = 15_000, maxStaleMs = FEATURE_CACHE_STALE_MS } = {}) {
  const key = featureCacheKey(cfg);
  if (featureCache.value && featureCache.key === key) {
    const age = Date.now() - featureCache.at;
    if (age < maxAgeMs) return featureCache.value;
    if (age < maxStaleMs) {
      // Stale-while-revalidate: don't put a billing round-trip on the reply
      // path while a recent answer is available; refresh in the background.
      void refreshFeatureAccess(cfg, key);
      return featureCache.value;
    }
  }
  return refreshFeatureAccess(cfg, key);
}

/** Read the gateway admin key from env or ~/.noru/cloud-env.json (never exposed to the UI). */
export function getAdminKey() {
  const fromEnv = String(process.env.NORU_ADMIN_KEY || '').trim();
  if (fromEnv) return fromEnv;
  try {
    const raw = fs.readFileSync(path.join(HOME, 'cloud-env.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return String(parsed?.NORU_ADMIN_KEY || '').trim();
  } catch {
    return '';
  }
}

export function hasAdminKey() {
  return Boolean(getAdminKey());
}

function adminBase(cfg) {
  return cloudUrl(cfg).replace(/\/v1\/?$/i, '');
}

/** Call a gateway /admin/* endpoint with the admin key. Throws on errors. */
export async function adminFetch(cfg, adminPath, { method = 'GET', body, timeout = 9000 } = {}) {
  const key = getAdminKey();
  if (!key) {
    throw Object.assign(new Error('Owner admin key is not configured on this app (set NORU_ADMIN_KEY in the environment or ~/.noru/cloud-env.json).'), {
      status: 503,
      code: 'admin_disabled',
    });
  }
  const p = String(adminPath || '').startsWith('/') ? adminPath : `/${adminPath}`;
  const headers = { 'x-admin-key': key };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await fetch(`${adminBase(cfg)}${p}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    throw Object.assign(new Error(`Cannot reach Nova Cloud admin (${err.message || 'network error'}).`), {
      status: 502,
      code: 'gateway_unreachable',
    });
  }
  const data = await readJson(res);
  if (!res.ok) {
    const message = data?.error?.message || data?.message || `Nova Cloud admin returned ${res.status}`;
    const code = data?.error?.code || 'admin_error';
    throw Object.assign(new Error(message), { status: res.status, code, data });
  }
  return data;
}

export async function getBilling(cfg) {
  const me = await fetchMe(cfg);
  const key = cfg.billing?.licenseKey || '';
  const validMe = me.online && me.valid;
  const unlimited = validMe && me.unlimited === true;
  const usage = validMe
    ? {
        used: me.used ?? 0,
        limit: unlimited ? null : me.limit,
        remaining: unlimited ? null : me.remaining ?? 0,
        planRemaining: unlimited
          ? null
          : me.planRemaining ?? Math.max(0, Number(me.limit || 0) - Number(me.used || 0)),
        unlimited,
        resetsAt: unlimited ? null : me.resetsAt ?? null,
        unit: me.usageUnit || 'tokens',
        requestsToday: me.requestsToday ?? null,
      }
    : null;
  // Gateway plan budgets (tokens/day) win over the app's built-in defaults.
  const freeTokens = Number(me.plans?.free) > 0 ? Number(me.plans.free) : PLANS.free.tokens;
  const plusTokens = Number(me.plans?.plus) > 0 ? Number(me.plans.plus) : PLANS.plus.tokens;
  const businessTokens = Number(me.plans?.business) > 0 ? Number(me.plans.business) : PLANS.business.tokens;
  const discord = me.discord ?? emptyDiscord();
  const bot = discord.bot ?? null;
  const billing = {
    plan: me.online && me.valid ? me.plan : 'free',
    online: me.online,
    licenseValid: me.valid,
    error: me.online ? (me.valid ? null : me.error) : null,
    gateway: cloudUrl(cfg),
    deviceId: cfg.billing?.deviceId || '',
    licenseKey: key ? maskKey(key) : null,
    hasLicense: Boolean(key),
    license: me.license ?? null,
    owner: me.online && me.valid ? me.owner === true : false,
    unlimited,
    features: me.online && me.valid ? (me.features ?? null) : null,
    featureLog: me.online && me.valid ? (me.featureLog ?? null) : null,
    usage,
    freeTokens,
    plusTokens,
    businessTokens,
    // Legacy field names kept so older UI/tests still read token budgets.
    freeDaily: freeTokens,
    plusDaily: plusTokens,
    usageUnit: 'tokens',
    plusPrice: PLANS.plus.price,
    businessPrice: PLANS.business.price,
    discord: { ...discord, bot: undefined },
    bot,
  };
  // A fresh /api/billing poll also refreshes the access cache used by
  // /api/state and connector/voice gating (e.g. right after /connect).
  cacheFeatureAccess(cfg, {
    online: Boolean(billing.online),
    owner: Boolean(billing.online && billing.licenseValid && billing.owner),
    unlimited: Boolean(billing.online && billing.licenseValid && billing.unlimited),
    features: Array.isArray(billing.features) ? billing.features : null,
  });
  return billing;
}

/**
 * Create a one-time linking code for this device. The user types it into
 * Discord with `/connect code:XXXX-XXXX` to tie their Discord account to Nova.
 */
export async function startDiscordLink(cfg) {
  let res;
  try {
    res = await cloudFetch(cfg, '/discord/link', { method: 'POST', timeout: 8000, licenseKey: '' });
  } catch {
    throw new Error('cannot reach Nova Cloud to start Discord linking');
  }
  const j = await readJson(res);
  if (!res.ok || !j?.code) {
    throw new Error(j?.error?.message || j?.message || `Nova Cloud returned ${res.status}`);
  }
  return {
    code: j.code,
    expiresAt: j.expiresAt,
    expiresInSeconds: j.expiresInSeconds,
    bot: j.bot ?? null,
    discord: j.discord ?? emptyDiscord(),
  };
}

export async function unlinkDiscord(cfg) {
  try {
    await cloudFetch(cfg, '/discord/link', { method: 'DELETE', timeout: 8000 });
  } catch {
    throw new Error('cannot reach Nova Cloud to unlink Discord');
  }
  clearCooldowns();
  clearFeatureCache();
  return getBilling(cfg);
}

export async function activateLicense(cfg, rawKey) {
  const key = String(rawKey ?? '').trim();
  if (!key) throw new Error('paste a license key first');
  const me = await fetchMe(cfg, { licenseKey: key, timeout: 8000 });
  if (!me.online) throw new Error('cannot reach Nova Cloud to verify the key');
  if (!me.valid) throw new Error(me.error || 'invalid license key');
  if (me.plan !== 'plus' && me.plan !== 'business') throw new Error('that key is not an active Nova Plus Pro or Business license');
  cfg.billing ??= {};
  cfg.billing.licenseKey = key;
  saveConfig(cfg);
  clearCooldowns();
  clearFeatureCache();
  return getBilling(cfg);
}

export async function clearLicense(cfg) {
  if (cfg.billing) delete cfg.billing.licenseKey;
  saveConfig(cfg);
  clearCooldowns();
  clearFeatureCache();
  return getBilling(cfg);
}

/* ------------------------------------------------------------------ */
/* Presence heartbeat (CCU + "who's online" in the owner console)      */
/* ------------------------------------------------------------------ */

let presenceTimer = null;

/**
 * Tell the hosted Nova Cloud gateway this app is online. Every download sends
 * this heartbeat every ~30s while it is running; the gateway uses it for the
 * owner console's CCU count and online-member list. Only display metadata is
 * sent (app version, device name, platform) - never chat or prompt content.
 */
export async function sendPresenceHeartbeat(cfg) {
  const res = await cloudFetch(cfg, '/presence', {
    method: 'POST',
    timeout: 5000,
    body: {
      appVersion: APP_VERSION,
      deviceName: os.hostname().slice(0, 80),
      platform: process.platform,
    },
  });
  return res.ok;
}

/** Start heartbeating while the app server is running. Failures stay silent. */
export function startPresenceHeartbeat(cfg, { intervalMs = 30_000, retryMs = 8_000 } = {}) {
  stopPresenceHeartbeat();
  let stopped = false;
  const schedule = (delay) => {
    if (stopped) return;
    presenceTimer = setTimeout(async () => {
      const ok = await sendPresenceHeartbeat(cfg).catch(() => false);
      schedule(ok ? intervalMs : retryMs);
    }, delay);
    presenceTimer.unref?.();
  };
  schedule(0);
  return {
    stop() {
      stopped = true;
      stopPresenceHeartbeat();
    },
  };
}

export function stopPresenceHeartbeat() {
  if (presenceTimer) {
    clearTimeout(presenceTimer);
    presenceTimer = null;
  }
}
