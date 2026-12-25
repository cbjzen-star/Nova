/**
 * Feature release log for Nova Cloud.
 *
 * Every feature/update has a visibility:
 *   owner    — only the owner's linked account/install gets it (default for new features)
 *   everyone — available to every Nova download
 *
 * Built-in entries describe the features that already shipped. New entries
 * added from the owner panel start `owner` until the owner opens them up.
 * Records live in the gateway data file (`data.features`) so toggles persist.
 */

export const FEATURE_VISIBILITIES = ['owner', 'everyone'];

export const BUILTIN_FEATURES = [
  {
    id: 'smart_routing',
    title: 'Smart model routing',
    description:
      'Smart inspects every task, picks the best model for each step and switches mid-task. Included with Nova Plus Pro and Nova Business.',
    version: '1.0',
    releasedAt: '2026-12-17',
    area: 'Models',
    visibility: 'everyone',
    locked: false,
  },
  {
    id: 'gmail_connector',
    title: 'Gmail App Password connector',
    description:
      'Connect a Gmail account with an App Password — read, search and send mail from bots without OAuth setup.',
    version: '1.0',
    releasedAt: '2026-12-19',
    area: 'Connectors',
    visibility: 'everyone',
    locked: false,
  },
  {
    id: 'live_voice',
    title: 'Live voice calls',
    description: 'Talk to a bot in a live voice call with spoken replies and barge-in.',
    version: '1.0',
    releasedAt: '2026-12-16',
    area: 'Voice',
    visibility: 'everyone',
    locked: false,
  },
  {
    id: 'final_replies_only',
    title: 'Final replies only in chat',
    description:
      'Hidden reasoning, failed attempts and pre-tool narration stay out of the chat — only the real final reply appears.',
    version: '1.0',
    releasedAt: '2026-12-19',
    area: 'Chat',
    visibility: 'everyone',
    locked: false,
  },
  {
    id: 'background_chat',
    title: 'Background replies across chats',
    description: 'Replies keep streaming while you switch bots, groups or tabs.',
    version: '1.0',
    releasedAt: '2026-12-19',
    area: 'Chat',
    visibility: 'everyone',
    locked: false,
  },
  {
    id: 'ollama_native_context',
    title: 'Long-chat Ollama fixes',
    description:
      'Local Ollama models now get a proper context window, native thinking and no more empty replies on long chats.',
    version: '1.0',
    releasedAt: '2026-12-19',
    area: 'Models',
    visibility: 'everyone',
    locked: false,
  },
  {
    id: 'live_presence_ccu',
    title: "Live CCU & who's online",
    description:
      'Every Nova app and download now sends a lightweight presence heartbeat to Nova Cloud, so the Owner console shows live concurrent users (CCU) and exactly who is online.',
    version: '1.0',
    releasedAt: '2026-12-19',
    area: 'Cloud',
    visibility: 'everyone',
    locked: false,
  },
  {
    id: 'image_tools',
    title: 'Pictures in chat',
    description:
      'Attach pictures for bots to see, and let bots generate new images right in the chat.',
    version: '1.0',
    releasedAt: '2026-12-21',
    area: 'Chat',
    visibility: 'owner',
    locked: true,
  },
  {
    id: 'mcp_servers',
    title: 'MCP server connections',
    description:
      'Connect Model Context Protocol servers — local commands or remote HTTP endpoints — and let bots use their tools in chat.',
    version: '1.0',
    releasedAt: '2026-12-21',
    area: 'Connectors',
    visibility: 'owner',
    locked: true,
  },
  {
    id: 'owner_console',
    title: 'Owner console',
    description:
      'Private owner panel for release toggles, whitelist and license controls, and gateway stats.',
    version: '1.0',
    releasedAt: '2026-12-19',
    area: 'Owner',
    visibility: 'owner',
    locked: true,
  },
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}/;
const todayIso = () => new Date().toISOString().slice(0, 10);

export function slugifyFeatureId(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function normalizeDate(value, fallback = todayIso()) {
  const s = String(value ?? '').trim();
  if (!s) return fallback;
  if (DATE_RE.test(s) && Number.isFinite(Date.parse(s))) return s.slice(0, s.length > 10 ? 24 : 10);
  return fallback;
}

function normalizeFeatureRecord(f, nowIso = new Date().toISOString()) {
  f.id = String(f.id || '').trim();
  f.title = String(f.title || f.id || 'Untitled feature').slice(0, 120);
  f.description = String(f.description || '').slice(0, 600);
  f.version = String(f.version || '1.0').slice(0, 24);
  f.releasedAt = normalizeDate(f.releasedAt, String(f.createdAt || nowIso).slice(0, 10));
  f.area = String(f.area || 'Update').slice(0, 40);
  f.locked = Boolean(f.locked);
  f.builtin = Boolean(f.builtin);
  // Owner-only features are never released to everyone by accident.
  f.visibility = f.locked || f.visibility !== 'everyone' ? 'owner' : 'everyone';
  f.createdAt ||= nowIso;
  f.updatedAt ||= f.createdAt;
  return f;
}

/** Make sure data.features exists and contains every built-in definition. */
export function ensureFeatures(data) {
  if (!data || typeof data !== 'object') return [];
  if (!Array.isArray(data.features)) data.features = [];
  const list = data.features;
  const nowIso = new Date().toISOString();
  const seen = new Set();
  const retired = new Set(['chests', 'bonus_tokens']);
  // Drop malformed/duplicate rows and retired built-ins first.
  for (let i = list.length - 1; i >= 0; i--) {
    const id = String(list[i]?.id || '').trim();
    if (!id || seen.has(id) || retired.has(id)) list.splice(i, 1);
    else seen.add(id);
  }
  for (const def of BUILTIN_FEATURES) {
    const existing = list.find((f) => f?.id === def.id);
    if (!existing) {
      list.push(
        normalizeFeatureRecord(
          {
            ...def,
            builtin: true,
            createdAt: `${def.releasedAt}T00:00:00.000Z`,
            updatedAt: nowIso,
          },
          nowIso,
        ),
      );
    } else {
      existing.builtin = true;
      existing.title = def.title || existing.title;
      existing.description = def.description || existing.description;
      existing.version = def.version || existing.version;
      existing.releasedAt = def.releasedAt || existing.releasedAt;
      existing.area = def.area || existing.area;
      if (def.locked) {
        existing.locked = true;
        existing.visibility = 'owner';
      }
      normalizeFeatureRecord(existing, nowIso);
    }
  }
  // Normalize custom entries and any leftovers.
  for (const f of list) normalizeFeatureRecord(f, nowIso);
  return list;
}

/** Features visible to a caller. Owner sees everything; everyone else only `everyone` entries. */
export function listFeatures(data, { isOwner = false } = {}) {
  const list = ensureFeatures(data);
  const sorted = list.slice().sort((a, b) => {
    const dateCmp = String(b.releasedAt || '').localeCompare(String(a.releasedAt || ''));
    if (dateCmp) return dateCmp;
    return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
  });
  if (isOwner) return sorted.map((f) => ({ ...f, enabled: true }));
  return sorted
    .filter((f) => !f.locked && f.visibility === 'everyone')
    .map((f) => ({ ...f, enabled: true }));
}

export function enabledFeatureIds(data, isOwner = false) {
  return listFeatures(data, { isOwner }).map((f) => f.id);
}

export function featureEnabledFor(data, id, isOwner = false) {
  return enabledFeatureIds(data, isOwner).includes(String(id || ''));
}

/**
 * Create or update a feature/update entry.
 *   Existing id -> update supplied fields (title/description/version/releasedAt/visibility).
 *   No matching id -> create a new entry (defaults to owner-only).
 */
export function saveFeature(data, patch = {}, { by = 'owner' } = {}) {
  const list = ensureFeatures(data);
  const nowIso = new Date().toISOString();
  const inputId = patch.id !== undefined && patch.id !== null ? String(patch.id).trim() : '';
  const existing = inputId ? list.find((f) => f.id === inputId) : null;
  const hasVisibility = patch.visibility !== undefined && patch.visibility !== null && patch.visibility !== '';
  if (hasVisibility && !FEATURE_VISIBILITIES.includes(String(patch.visibility))) {
    return { ok: false, error: 'visibility must be "owner" or "everyone".' };
  }

  if (existing) {
    if (patch.visibility !== undefined && patch.visibility !== null && patch.visibility !== '') {
      if (existing.locked && patch.visibility !== 'owner') {
        return { ok: false, error: `${existing.title} is always owner-only.` };
      }
      existing.visibility = patch.visibility === 'everyone' ? 'everyone' : 'owner';
    }
    if (patch.title !== undefined) existing.title = String(patch.title).trim().slice(0, 120) || existing.title;
    if (patch.description !== undefined) existing.description = String(patch.description ?? '').slice(0, 600);
    if (patch.version !== undefined) existing.version = String(patch.version || '1.0').slice(0, 24);
    if (patch.releasedAt !== undefined) existing.releasedAt = normalizeDate(patch.releasedAt, existing.releasedAt);
    if (patch.area !== undefined) existing.area = String(patch.area || existing.area || 'Update').slice(0, 40);
    existing.updatedAt = nowIso;
    existing.updatedBy = by;
    normalizeFeatureRecord(existing, nowIso);
    return { ok: true, created: false, feature: { ...existing, enabled: true } };
  }

  const title = String(patch.title ?? '').trim();
  if (!title) return { ok: false, error: 'A feature title is required.' };
  let id = inputId ? slugifyFeatureId(inputId) : slugifyFeatureId(title);
  if (inputId && !id) return { ok: false, error: 'Feature id must contain letters or numbers.' };
  if (!id) id = `feature_${Date.now().toString(36)}`;
  if (list.some((f) => f.id === id)) {
    if (inputId) {
      // Explicit id collides with something we did not find above (should not happen).
      return { ok: false, error: `A feature with id "${id}" already exists.` };
    }
    let n = 2;
    while (list.some((f) => f.id === `${id}_${n}`)) n++;
    id = `${id}_${n}`;
  }
  const feature = normalizeFeatureRecord(
    {
      id,
      title,
      description: String(patch.description ?? '').slice(0, 600),
      version: String(patch.version || '1.0').slice(0, 24),
      releasedAt: normalizeDate(patch.releasedAt, todayIso()),
      area: String(patch.area || 'Update').slice(0, 40),
      visibility: patch.visibility === 'everyone' ? 'everyone' : 'owner',
      locked: false,
      builtin: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      updatedBy: by,
      createdBy: by,
    },
    nowIso,
  );
  list.push(feature);
  return { ok: true, created: true, feature: { ...feature, enabled: true } };
}

export function deleteFeature(data, id) {
  const list = ensureFeatures(data);
  const key = String(id ?? '').trim();
  const idx = list.findIndex((f) => f.id === key);
  if (idx === -1) return { ok: false, error: 'Feature not found.' };
  const target = list[idx];
  if (target.builtin) {
    return { ok: false, error: 'Built-in release-log entries cannot be deleted — switch them to owner-only instead.' };
  }
  if (target.locked) return { ok: false, error: 'This feature is locked to owner-only and cannot be deleted.' };
  list.splice(idx, 1);
  return { ok: true, deleted: target.id };
}
