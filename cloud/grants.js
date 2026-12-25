import crypto from 'node:crypto';

/**
 * Legacy hosted-token bonus balance for Nova Cloud.
 *
 * Gifting was removed. Existing bonus tokens (if any) still sit on top of the
 * daily plan allowance and are spent internally after the daily allowance is
 * used up. Records live in the gateway data file (`data.grants`) as an array:
 *   { id, discordId, tokens, remaining, expiresAt, revokedAt, ... }
 */

export function ensureGrantsShape(data) {
  if (!data || typeof data !== 'object') return [];
  if (!Array.isArray(data.grants)) data.grants = [];
  data.grants = data.grants.filter((g) => g && typeof g === 'object');
  return data.grants;
}

function normalizeGrant(g, nowMs = Date.now()) {
  g.id = String(g.id || `gr_${crypto.randomBytes(5).toString('hex')}`);
  g.discordId = String(g.discordId ?? '').trim();
  g.tokens = Math.max(0, Math.floor(Number(g.tokens) || 0));
  g.remaining =
    g.remaining === undefined || g.remaining === null
      ? g.tokens
      : Math.max(0, Math.floor(Number(g.remaining) || 0));
  const expiresMs = g.expiresAt ? Date.parse(g.expiresAt) : NaN;
  g.expiresAt = Number.isFinite(expiresMs) ? new Date(expiresMs).toISOString() : null;
  g.revokedAt = g.revokedAt || null;
  g.lastUsedAt = g.lastUsedAt || null;
  return g;
}

function isActive(grant, nowMs) {
  if (grant.revokedAt) return false;
  const exp = grant.expiresAt ? Date.parse(grant.expiresAt) || 0 : 0;
  if (exp && exp <= nowMs) return false;
  return (Number(grant.remaining) || 0) > 0;
}

function activeGrantRecords(data, discordId, nowMs = Date.now()) {
  const id = String(discordId ?? '').trim();
  if (!id) return [];
  return ensureGrantsShape(data)
    .map((g) => normalizeGrant(g, nowMs))
    .filter((g) => g.discordId === id && isActive(g, nowMs))
    .sort((a, b) => {
      const ae = a.expiresAt ? Date.parse(a.expiresAt) || Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
      const be = b.expiresAt ? Date.parse(b.expiresAt) || Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
      if (ae !== be) return ae - be;
      return String(grantedAtOf(a)).localeCompare(String(grantedAtOf(b)));
    });
}

const grantedAtOf = (g) => g.grantedAt || '';

/** Remaining legacy bonus tokens for one Discord id (internal quota accounting). */
export function bonusSummaryFor(data, discordId, { now = Date.now() } = {}) {
  const active = activeGrantRecords(data, discordId, now);
  return { remaining: active.reduce((sum, g) => sum + (Number(g.remaining) || 0), 0) };
}

/** Spend legacy bonus tokens after the daily allowance. Caller saves data. */
export function chargeBonus(data, discordId, amount, { now = Date.now() } = {}) {
  let left = Math.max(0, Math.floor(Number(amount) || 0));
  if (left <= 0) return 0;
  const active = activeGrantRecords(data, discordId, now);
  let charged = 0;
  for (const grant of active) {
    if (left <= 0) break;
    const take = Math.min(grant.remaining, left);
    if (take <= 0) continue;
    grant.remaining -= take;
    grant.lastUsedAt = new Date(now).toISOString();
    left -= take;
    charged += take;
  }
  return charged;
}
