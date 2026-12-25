/**
 * App update checks.
 *
 * Nova Cloud publishes a manifest at `<gateway>/v1/update/latest` describing
 * the newest installer (version, size, sha256, download link). This module
 * asks the gateway whether a newer version exists and normalises the answer
 * for the app server (`GET /api/update/check`), the desktop shell, and the
 * Update panel. Downloading + installing happens in `electron/updater.js`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cloudUrl } from './billing.js';
import { compareVersions, parseVersion } from './version.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Version from package.json (falls back if the file is unavailable). */
export function appVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    return String(pkg?.version || '0.2.0').slice(0, 32);
  } catch {
    return '0.2.0';
  }
}

export const APP_VERSION = appVersion();

const SHA256_RE = /^[a-f0-9]{64}$/i;

function cleanFileName(raw, version) {
  const base = path.basename(String(raw || '').trim()).replace(/[^\w .+-]/g, '_');
  if (/\.exe$/i.test(base)) return base.slice(0, 120);
  return `Nova Setup ${version}.exe`;
}

/**
 * Validate and normalise a manifest returned by the update gateway.
 * Throws a user-readable Error when the manifest is unusable.
 */
export function normalizeUpdateManifest(raw, { baseUrl = '', currentVersion = APP_VERSION } = {}) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('The update service returned an invalid response.');
  }
  const version = String(raw.version ?? raw.latestVersion ?? '')
    .trim()
    .replace(/^v/i, '');
  if (!parseVersion(version)) {
    throw new Error('The update service returned an invalid version.');
  }
  const rawUrl = String(raw.downloadUrl ?? raw.url ?? '').trim();
  if (!rawUrl) throw new Error('The update service did not provide a download link.');
  let url;
  try {
    const base = baseUrl ? (baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`) : undefined;
    url = new URL(rawUrl, base);
  } catch {
    throw new Error('The update download link is invalid.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('The update download link must be http or https.');
  }
  const sha256 = String(raw.sha256 ?? '')
    .trim()
    .toLowerCase();
  if (!SHA256_RE.test(sha256)) {
    throw new Error('The update service did not provide a valid checksum.');
  }
  const size = Number(raw.size);
  if (!Number.isFinite(size) || size <= 0) {
    throw new Error('The update service did not provide the update size.');
  }
  const fileName = cleanFileName(raw.fileName ?? raw.file, version);
  const notes = String(raw.notes ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, 1200);
  let publishedAt = '';
  if (raw.publishedAt) {
    const d = new Date(raw.publishedAt);
    if (Number.isFinite(d.getTime())) publishedAt = d.toISOString();
  }
  return {
    version,
    url: url.href,
    fileName,
    size: Math.floor(size),
    sha256,
    notes,
    publishedAt,
    updateAvailable: compareVersions(version, currentVersion) > 0,
  };
}

/**
 * Ask Nova Cloud for the newest published version. Never throws: always
 * resolves to a JSON-friendly status the API route can return as-is.
 */
export async function checkForUpdate(
  cfg,
  { timeout = 10000, currentVersion = APP_VERSION, fetchImpl = fetch } = {},
) {
  const checkedAt = new Date().toISOString();
  const base = cloudUrl(cfg);
  let res;
  try {
    const headers = { Accept: 'application/json' };
    if (cfg?.billing?.deviceId) headers['X-Noru-Device'] = cfg.billing.deviceId;
    res = await fetchImpl(`${base}/update/latest`, {
      headers,
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    return {
      ok: false,
      currentVersion,
      checkedAt,
      error: 'Could not reach Nova Cloud to check for updates. Check your connection and try again.',
    };
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (res.status === 404 && (data?.error?.code === 'no_update' || data?.code === 'no_update')) {
    return {
      ok: true,
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      noUpdatePublished: true,
      checkedAt,
      latest: null,
    };
  }
  if (!res.ok) {
    const msg = data?.error?.message || data?.error || `HTTP ${res.status}`;
    return {
      ok: false,
      currentVersion,
      checkedAt,
      error: `Could not check for updates: ${String(msg).slice(0, 200)}`,
    };
  }
  try {
    const latest = normalizeUpdateManifest(data, { baseUrl: base, currentVersion });
    return {
      ok: true,
      currentVersion,
      latestVersion: latest.version,
      updateAvailable: latest.updateAvailable,
      noUpdatePublished: false,
      checkedAt,
      latest,
    };
  } catch (err) {
    return {
      ok: false,
      currentVersion,
      checkedAt,
      error: err?.message || 'The update service returned an invalid response.',
    };
  }
}
