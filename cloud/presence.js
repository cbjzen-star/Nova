/**
 * Presence heartbeats for Nova Cloud.
 *
 * Powers the owner console's live CCU (concurrent users) counter and the
 * "Who's online" list. Every Nova app/install (every download) posts a small
 * heartbeat to POST /v1/presence every ~30 seconds with its X-Noru-Device
 * header (and optional legacy license). The body carries only display
 * metadata: app version, device name and platform. No chat, prompt or file
 * content is ever sent with a heartbeat.
 *
 * The gateway keeps one record per device in memory and persists it in
 * `data.presence` so a restart does not lose the daily peak:
 *   data.presence = {
 *     devices: {
 *       [key]: { key, deviceId, subject, discordId, username, displayName,
 *                plan, isOwner, appVersion, deviceName, platform,
 *                connectedAt, lastSeen }
 *     },
 *     daily: { 'YYYY-MM-DD': { peak } } // peak CCU per UTC day
 *   }
 *
 * A device is online while its last heartbeat is within PRESENCE_TTL_MS.
 */

export const PRESENCE_TTL_MS = 90_000; // drops offline 90s after the last heartbeat
export const PRESENCE_HEARTBEAT_MS = 30_000; // every app heartbeats every 30s
export const PRESENCE_KEEP_MS = 7 * 86_400_000; // keep offline device rows for a week
export const PRESENCE_DAILY_KEEP_DAYS = 14; // keep daily CCU peaks for two weeks
export const PRESENCE_MAX_DEVICES = 2000;

const PLAN_IDS = new Set(['free', 'plus', 'business']);
const DISCORD_ID_RE = /^\d{5,25}$/;

function cleanText(value, max) {
  const s = String(value ?? '').trim();
  return s ? s.slice(0, max) : null;
}

function validIso(value) {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function presenceDayKey(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function ensurePresenceShape(data) {
  if (!data || typeof data !== 'object') return { devices: {}, daily: {} };
  if (!data.presence || typeof data.presence !== 'object') data.presence = {};
  if (!data.presence.devices || typeof data.presence.devices !== 'object') data.presence.devices = {};
  if (!data.presence.daily || typeof data.presence.daily !== 'object') data.presence.daily = {};
  return data.presence;
}

function isOnlineRecord(rec, nowMs, ttlMs) {
  const last = Date.parse(rec?.lastSeen || '') || 0;
  return last > 0 && nowMs - last <= ttlMs;
}

function prunePresence(presence, nowMs) {
  const devices = presence.devices;
  for (const [key, rec] of Object.entries(devices)) {
    const last = Date.parse(rec?.lastSeen || '') || 0;
    if (!last || nowMs - last > PRESENCE_KEEP_MS) delete devices[key];
  }
  const keys = Object.keys(devices);
  if (keys.length > PRESENCE_MAX_DEVICES) {
    keys
      .sort((a, b) => (Date.parse(devices[a]?.lastSeen || '') || 0) - (Date.parse(devices[b]?.lastSeen || '') || 0))
      .slice(0, keys.length - PRESENCE_MAX_DEVICES)
      .forEach((key) => delete devices[key]);
  }
  const today = presenceDayKey(nowMs);
  const cutoffMs = nowMs - PRESENCE_DAILY_KEEP_DAYS * 86_400_000;
  const cutoff = presenceDayKey(cutoffMs);
  for (const day of Object.keys(presence.daily)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today || day < cutoff) delete presence.daily[day];
  }
}

/**
 * Record one heartbeat for a device/session.
 *   input: { key, deviceId, subject, discordId, username, displayName, plan,
 *            isOwner, appVersion, deviceName, platform }
 * Returns { ok, isNew, key, ccu, peakToday }.
 */
export function touchPresence(data, input = {}, { now = Date.now(), ttlMs = PRESENCE_TTL_MS } = {}) {
  const key = cleanText(input.key, 200);
  if (!key) return { ok: false, error: 'Presence key is required.' };
  const presence = ensurePresenceShape(data);
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const previous = presence.devices[key];
  const wasOnline = isOnlineRecord(previous, nowMs, ttlMs);

  const plan = PLAN_IDS.has(input.plan) ? input.plan : 'free';
  const discordRaw = String(input.discordId ?? '').trim();
  const discordId = DISCORD_ID_RE.test(discordRaw) ? discordRaw : null;
  const subject = cleanText(input.subject, 160);

  const rec = {
    key,
    deviceId: cleanText(input.deviceId, 120),
    subject,
    discordId,
    username: cleanText(input.username, 100),
    displayName: cleanText(input.displayName, 100),
    plan,
    isOwner: input.isOwner === true,
    appVersion: cleanText(input.appVersion, 32),
    deviceName: cleanText(input.deviceName, 80),
    platform: cleanText(input.platform, 32),
    connectedAt: wasOnline && previous?.connectedAt ? previous.connectedAt : nowIso,
    lastSeen: nowIso,
  };
  if (!wasOnline) rec.firstSeen = nowIso;
  presence.devices[key] = rec;

  prunePresence(presence, nowMs);

  let ccu = 0;
  for (const dev of Object.values(presence.devices)) {
    if (isOnlineRecord(dev, nowMs, ttlMs)) ccu++;
  }
  const day = presenceDayKey(nowMs);
  const entry = presence.daily[day] && typeof presence.daily[day] === 'object' ? presence.daily[day] : { peak: 0 };
  entry.peak = Math.max(0, Math.floor(Number(entry.peak) || 0), ccu);
  presence.daily[day] = entry;

  return { ok: true, isNew: !wasOnline, key, ccu, peakToday: entry.peak };
}

function publicOnlineRecord(rec, nowMs) {
  const connectedMs = Date.parse(rec.connectedAt || '') || nowMs;
  const lastMs = Date.parse(rec.lastSeen || '') || nowMs;
  const plan = PLAN_IDS.has(rec.plan) ? rec.plan : 'free';
  return {
    username: rec.username || null,
    displayName: rec.displayName || null,
    discordId: rec.discordId || null,
    plan,
    isOwner: rec.isOwner === true,
    appVersion: rec.appVersion || null,
    deviceName: rec.deviceName || null,
    platform: rec.platform || null,
    connectedAt: new Date(connectedMs).toISOString(),
    lastSeen: new Date(lastMs).toISOString(),
    onlineForSeconds: Math.max(0, Math.round((nowMs - connectedMs) / 1000)),
    idleSeconds: Math.max(0, Math.round((nowMs - lastMs) / 1000)),
  };
}

/**
 * Live CCU snapshot for the owner console and admin API.
 * Counts only sessions whose heartbeat is within `ttlMs`; never leaks device
 * ids, license keys or subjects.
 */
export function summarizePresence(data, { now = Date.now(), ttlMs = PRESENCE_TTL_MS } = {}) {
  const presence = ensurePresenceShape(data);
  const nowMs = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const onlineRecs = Object.values(presence.devices).filter((rec) => isOnlineRecord(rec, nowMs, ttlMs));
  const byPlan = { free: 0, plus: 0, business: 0 };
  const people = new Set();
  for (const rec of onlineRecs) {
    const plan = PLAN_IDS.has(rec.plan) ? rec.plan : 'free';
    byPlan[plan]++;
    people.add(rec.subject || rec.key || rec.deviceId || String(rec.discordId || ''));
  }
  const online = onlineRecs
    .map((rec) => publicOnlineRecord(rec, nowMs))
    .sort((a, b) => {
      if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
      return String(a.username || a.displayName || a.deviceName || '').localeCompare(
        String(b.username || b.displayName || b.deviceName || ''),
      );
    });
  const day = presenceDayKey(nowMs);
  const storedPeak = Math.max(0, Math.floor(Number(presence.daily[day]?.peak) || 0));
  const ccu = online.length;
  return {
    ccu,
    uniquePeople: people.size,
    peakToday: Math.max(storedPeak, ccu),
    ttlSeconds: Math.round(ttlMs / 1000),
    heartbeatSeconds: Math.round(PRESENCE_HEARTBEAT_MS / 1000),
    updatedAt: new Date(nowMs).toISOString(),
    byPlan,
    online,
  };
}

/** Names for a compact digest line: "@alice (Business), @bob (Free)". */
export function presenceDigestLine(presence) {
  const p = presence || {};
  const online = Array.isArray(p.online) ? p.online : [];
  const names = online.map((o) => {
    const who = o.username ? `@${String(o.username).replace(/^@/, '')}` : o.displayName || o.deviceName || 'Nova app';
    const plan = o.plan === 'business' ? 'Business' : o.plan === 'plus' ? 'Plus' : 'Free';
    return `${who} (${plan})`;
  });
  return `Online now (CCU): ${Number(p.ccu) || 0} · peak today ${Number(p.peakToday) || 0}${names.length ? ` · ${names.join(', ')}` : ''}`;
}
