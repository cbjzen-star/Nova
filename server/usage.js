import path from 'node:path';
import { HOME } from './store.js';
import { readJson, writeJson, nowIso } from './util.js';

/**
 * Local usage ledger for the Usage screen.
 *
 * Every completed agent turn records its request count and token usage per
 * model under ~/.noru/usage.json, bucketed by UTC day (the same midnight-UTC
 * reset the hosted budget uses). This powers the 30-day Activity chart and
 * By model breakdown even when Nova Cloud is offline or a bot runs on local
 * Ollama / personal API keys. The daily plan card merges the gateway's
 * authoritative usage when online, falling back to today's ledger otherwise.
 */

export const USAGE_FILE = path.join(HOME, 'usage.json');
export const DAYS_SHOWN = 30;
const KEEP_DAYS = 90;

const int = (v) => Math.max(0, Math.floor(Number(v) || 0));

export function dayKey(at = new Date()) {
  const d = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function nextMidnightUtc(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)).toISOString();
}

function cleanModelEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const provider = String(raw.provider || '').trim().slice(0, 80);
  const model = String(raw.model || '').trim().slice(0, 200);
  if (!provider || !model) return null;
  return {
    provider,
    model,
    requests: int(raw.requests),
    tokens: int(raw.tokens),
  };
}

function cleanDay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const models = {};
  const rawModels = raw.models && typeof raw.models === 'object' ? raw.models : {};
  for (const [key, value] of Object.entries(rawModels)) {
    const entry = cleanModelEntry(value);
    if (entry) models[key] = entry;
  }
  return { requests: int(raw.requests), tokens: int(raw.tokens), models };
}

function loadLedger() {
  const raw = readJson(USAGE_FILE, null);
  const days = {};
  if (raw && typeof raw === 'object' && raw.days && typeof raw.days === 'object') {
    for (const [key, value] of Object.entries(raw.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
      const day = cleanDay(value);
      if (day) days[key] = day;
    }
  }
  return { version: 1, days, updatedAt: raw?.updatedAt || null };
}

function pruneDays(ledger, now = new Date()) {
  const cutoff = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - KEEP_DAYS),
  )
    .toISOString()
    .slice(0, 10);
  for (const key of Object.keys(ledger.days)) {
    if (key < cutoff) delete ledger.days[key];
  }
}

function saveLedger(ledger) {
  pruneDays(ledger);
  ledger.updatedAt = nowIso();
  try {
    writeJson(USAGE_FILE, ledger);
  } catch {
    /* usage tracking must never break a chat */
  }
  return ledger;
}

/**
 * Record one completed turn.
 * `models`: [{ providerId|provider, model, tokens }] for each model that
 * answered during the turn (tokens are prompt+completion).
 */
export function recordUsage({ models = [], at = new Date() } = {}) {
  try {
    const when = at instanceof Date ? at : new Date(at);
    const key = dayKey(when);
    const agg = new Map();
    for (const raw of Array.isArray(models) ? models : []) {
      if (!raw || typeof raw !== 'object') continue;
      const provider = String(raw.providerId ?? raw.provider ?? '').trim().slice(0, 80);
      const model = String(raw.model ?? '').trim().slice(0, 200);
      if (!provider || !model) continue;
      const mapKey = `${provider}:${model}`;
      const prev = agg.get(mapKey) || { provider, model, tokens: 0 };
      prev.tokens += int(raw.tokens);
      agg.set(mapKey, prev);
    }
    if (!agg.size) return null;
    const ledger = loadLedger();
    const day = ledger.days[key] || { requests: 0, tokens: 0, models: {} };
    day.models = day.models && typeof day.models === 'object' ? day.models : {};
    day.requests += 1;
    for (const [mapKey, entry] of agg) {
      day.tokens += entry.tokens;
      const prev = day.models[mapKey] || {
        provider: entry.provider,
        model: entry.model,
        requests: 0,
        tokens: 0,
      };
      prev.provider = entry.provider;
      prev.model = entry.model;
      prev.requests += 1;
      prev.tokens += entry.tokens;
      day.models[mapKey] = prev;
    }
    ledger.days[key] = day;
    saveLedger(ledger);
    return { date: key, requests: day.requests, tokens: day.tokens };
  } catch {
    return null;
  }
}

/** Last N UTC days, oldest first, always including empty days. */
export function recentDays(ledger, now = new Date(), count = DAYS_SHOWN) {
  const d = now instanceof Date ? now : new Date(now);
  const out = [];
  for (let i = count - 1; i >= 0; i--) {
    const key = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - i))
      .toISOString()
      .slice(0, 10);
    const day = ledger.days[key];
    out.push({ date: key, requests: day?.requests || 0, tokens: day?.tokens || 0 });
  }
  return out;
}

/** Build the full Usage screen payload. `billing` is getBilling(cfg) or null. */
export function usageSummary({ billing = null, now = new Date() } = {}) {
  const when = now instanceof Date ? now : new Date(now);
  const ledger = loadLedger();
  const days = recentDays(ledger, when, DAYS_SHOWN);
  const today = days[days.length - 1] || { date: dayKey(when), requests: 0, tokens: 0 };
  const totals = days.reduce(
    (acc, d) => {
      acc.requests += d.requests;
      acc.tokens += d.tokens;
      return acc;
    },
    { requests: 0, tokens: 0 },
  );
  const peak = days.reduce((m, d) => Math.max(m, d.requests), 0);
  const peakTokens = days.reduce((m, d) => Math.max(m, d.tokens), 0);

  // Aggregate the 30-day window by model.
  const windowKeys = new Set(days.map((d) => d.date));
  const models = new Map();
  for (const [key, day] of Object.entries(ledger.days)) {
    if (!windowKeys.has(key)) continue;
    for (const entry of Object.values(day.models || {})) {
      const mapKey = `${entry.provider}:${entry.model}`;
      const prev = models.get(mapKey) || {
        key: mapKey,
        provider: entry.provider,
        model: entry.model,
        label: entry.model.split('/').slice(-1)[0] || entry.model,
        requests: 0,
        tokens: 0,
      };
      prev.requests += entry.requests;
      prev.tokens += entry.tokens;
      models.set(mapKey, prev);
    }
  }
  const byModel = [...models.values()].sort(
    (a, b) => b.tokens - a.tokens || b.requests - a.requests || a.key.localeCompare(b.key),
  );

  const online = Boolean(billing?.online);
  const valid = billing?.licenseValid !== false;
  const plan = online && valid && billing?.plan ? billing.plan : 'free';
  const owner = online && valid && billing?.owner === true;
  const cloudUsage = online && valid ? billing?.usage || null : null;
  const limits = {
    free: int(billing?.freeTokens) || 50_000,
    plus: int(billing?.plusTokens) || 500_000,
    business: int(billing?.businessTokens) || 1_000_000,
  };
  const planLimit = plan === 'business' ? limits.business : plan === 'plus' ? limits.plus : limits.free;
  const unlimited = Boolean(cloudUsage?.unlimited === true || (online && valid && billing?.unlimited === true));
  const used = cloudUsage ? int(cloudUsage.used) : today.tokens;
  const limit = unlimited ? null : cloudUsage && cloudUsage.limit != null ? int(cloudUsage.limit) : planLimit;
  const remaining = unlimited ? null : cloudUsage && cloudUsage.remaining != null ? int(cloudUsage.remaining) : Math.max(0, (limit ?? 0) - used);
  const resetsAt = unlimited
    ? null
    : cloudUsage?.resetsAt || nextMidnightUtc(when);
  const requestsToday =
    cloudUsage && cloudUsage.requestsToday != null ? int(cloudUsage.requestsToday) : today.requests;

  return {
    ok: true,
    generatedAt: nowIso(),
    plan,
    online,
    owner,
    unlimited,
    credits: {
      used,
      limit,
      remaining,
      unlimited,
      plan,
      resetsAt,
      requestsToday,
      source: cloudUsage ? 'cloud' : 'local',
      limits,
      planLimit,
      owner,
      online,
    },
    activity: {
      days,
      totals,
      today,
      peak,
      peakTokens,
    },
    byModel,
    ledger: { file: 'usage.json', days: Object.keys(ledger.days).length, updatedAt: ledger.updatedAt },
  };
}
