/**
 * Tiny semver helpers shared by the app (update checks) and Nova Cloud
 * (picking the newest installer published in the update folder).
 *
 * Accepts `1.2.3`, `v1.2.3` and optional `-prerelease`/`+build` suffixes.
 */

export function parseVersion(raw) {
  const s = String(raw ?? '')
    .trim()
    .replace(/^v/i, '');
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(s);
  if (!m) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    pre: m[4] || '',
  };
}

/** -1 when a < b, 0 when equal, 1 when a > b. Unparseable versions sort lowest. */
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pa[key] > pb[key] ? 1 : -1;
  }
  if (pa.pre === pb.pre) return 0;
  // A release is newer than any prerelease of the same version.
  if (!pa.pre) return 1;
  if (!pb.pre) return -1;
  const compared = pa.pre.localeCompare(pb.pre, 'en', { numeric: true });
  return compared > 0 ? 1 : compared < 0 ? -1 : 0;
}

export function isNewerVersion(candidate, current) {
  return compareVersions(candidate, current) > 0;
}
