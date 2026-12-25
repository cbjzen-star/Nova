import path from 'node:path';
import { HOME } from './store.js';
import { readJson, writeJson, nowIso } from './util.js';

/**
 * Connected sites for the bot browser.
 *
 * This is a per-install registry under ~/.noru/browser-sites.json of sites
 * reached in the browser (auto-tracked when the live browser reports a new
 * host, and manually addable from Settings → Browser). Each site has an
 * `allowed` flag saying whether bots may use it. Banks, payments, health and
 * government sites are heuristically marked sensitive and start blocked.
 * Bots can never silently use a blocked site: server-side browse checks
 * refuse it with a clear error the model can relay to the user.
 */

export const SITES_FILE = path.join(HOME, 'browser-sites.json');

/* ------------------------------------------------------------------ */
/* Host normalization                                                  */
/* ------------------------------------------------------------------ */

export function normalizeHost(raw) {
  let s = String(raw ?? '').trim().toLowerCase();
  if (!s) return '';
  if (s.length > 2048) s = s.slice(0, 2048);
  if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) {
    try {
      const u = new URL(s);
      if (!/^https?:$/.test(u.protocol)) return '';
      s = u.hostname;
    } catch {
      return '';
    }
  } else {
    s = s.replace(/^\/+/, '').split(/[/?#]/)[0];
    if (s.includes('@')) s = s.split('@').pop();
    s = s.replace(/:\d+$/, '');
  }
  s = s.replace(/^www\./, '').replace(/\.$/, '');
  if (!s || s.length > 253) return '';
  if (
    s === 'localhost' ||
    s === '127.0.0.1' ||
    s === '::1' ||
    s === '[::1]' ||
    s.endsWith('.localhost') ||
    s.endsWith('.local') ||
    s.endsWith('.internal')
  ) {
    return '';
  }
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(s) || s.includes(':')) return '';
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(s)) {
    return '';
  }
  return s;
}

/* ------------------------------------------------------------------ */
/* Sensitive-site heuristic                                            */
/* ------------------------------------------------------------------ */

const SENSITIVE_SUFFIXES = [
  '.gov',
  '.mil',
  '.gov.uk',
  '.gov.au',
  '.gov.ca',
  '.gc.ca',
  '.gouv.fr',
  '.gob.es',
  '.go.jp',
  '.gov.in',
  '.govt.nz',
  '.gouv.qc.ca',
];

// Exact labels or hyphen-separated tokens that are clearly sensitive.
const SENSITIVE_TOKENS = new Set([
  'bank',
  'banking',
  'chase',
  'wellsfargo',
  'citibank',
  'citi',
  'hsbc',
  'barclays',
  'santander',
  'lloyds',
  'natwest',
  'paypal',
  'venmo',
  'cashapp',
  'coinbase',
  'binance',
  'kraken',
  'robinhood',
  'schwab',
  'fidelity',
  'vanguard',
  'amex',
  'visa',
  'mastercard',
  'discover',
  'irs',
  'dmv',
  'ssa',
  'nhs',
  'uscis',
  'medicare',
  'medicaid',
  'mychart',
  'kaiser',
  'epic',
  'cerner',
  'labcorp',
  'questdiagnostics',
  'gov',
  'mil',
  'tax',
  'taxes',
  'payments',
  'wallet',
]);

// Substrings long/specific enough to be safe inside a squashed hostname
// (e.g. "mybank", "kaiserpermanente", "mychart").
const SENSITIVE_SUBSTRINGS = [
  'bank',
  'health',
  'hospital',
  'medical',
  'clinic',
  'pharmacy',
  'medicare',
  'medicaid',
  'paypal',
  'venmo',
  'cashapp',
  'coinbase',
  'binance',
  'revolut',
  'monzo',
  'wellsfargo',
  'citibank',
  'barclays',
  'santander',
  'mastercard',
  'americanexpress',
  'mychart',
  'kaiser',
  'patient',
  'passport',
  'medline',
  'anthem',
  'cigna',
  'aetna',
  'humana',
  'turbotax',
  'taxact',
  'hrblock',
  'treasury',
  'uscis',
  'healthcare',
  'insurance',
];

export function isSensitiveHost(rawHost) {
  const h = String(rawHost ?? '').trim().toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  if (!h) return false;
  if (SENSITIVE_SUFFIXES.some((suffix) => h === suffix.slice(1) || h.endsWith(suffix))) return true;
  const labels = h.split('.').filter(Boolean);
  for (const label of labels) {
    if (SENSITIVE_TOKENS.has(label)) return true;
  }
  const squashed = labels.join('');
  for (const word of SENSITIVE_SUBSTRINGS) {
    if (squashed.includes(word)) return true;
  }
  // Government-style prefixes: gov.uk handled above; mygov / gov-* labels.
  if (labels.some((l) => /^gov[-.]|[-.]gov$|^govt?$/.test(l))) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Registry persistence                                                */
/* ------------------------------------------------------------------ */

function cleanSite(raw) {
  const host = normalizeHost(raw?.host);
  if (!host) return null;
  const addedAt = typeof raw.addedAt === 'string' ? raw.addedAt : nowIso();
  const lastSeenAt = typeof raw.lastSeenAt === 'string' ? raw.lastSeenAt : addedAt;
  return {
    host,
    allowed: raw.allowed === true,
    sensitive: raw.sensitive === true || isSensitiveHost(host),
    source: raw.source === 'manual' ? 'manual' : 'auto',
    addedAt,
    lastSeenAt,
  };
}

function loadRegistry() {
  const raw = readJson(SITES_FILE, null);
  const list = Array.isArray(raw?.sites) ? raw.sites : Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const sites = [];
  for (const item of list) {
    const site = cleanSite(item);
    if (!site || seen.has(site.host)) continue;
    seen.add(site.host);
    sites.push(site);
  }
  return { version: 1, updatedAt: raw?.updatedAt || null, sites };
}

function saveRegistry(reg) {
  reg.updatedAt = nowIso();
  writeJson(SITES_FILE, { version: 1, updatedAt: reg.updatedAt, sites: reg.sites });
  return reg;
}

function sortedSites(sites) {
  return sites
    .slice()
    .sort((a, b) => String(b.lastSeenAt || b.addedAt || '').localeCompare(String(a.lastSeenAt || a.addedAt || '')));
}

export function listSites() {
  return sortedSites(loadRegistry().sites);
}

export function sitesState() {
  const reg = loadRegistry();
  const sites = sortedSites(reg.sites);
  return {
    sites,
    count: sites.length,
    blocked: sites.filter((s) => !s.allowed).length,
    updatedAt: reg.updatedAt,
  };
}

export function getSite(rawHost) {
  const host = normalizeHost(rawHost);
  if (!host) return null;
  return loadRegistry().sites.find((s) => s.host === host) || null;
}

/**
 * Record that a browser reached this host. First sight auto-creates the entry
 * (sensitive hosts start blocked). Existing allow/block choices are preserved.
 */
export function noteSiteVisit(rawHost, { source = 'auto', at = null } = {}) {
  const host = normalizeHost(rawHost);
  if (!host) return null;
  const reg = loadRegistry();
  const stamp = typeof at === 'string' && at ? at : nowIso();
  let site = reg.sites.find((s) => s.host === host);
  let changed = false;
  if (!site) {
    const sensitive = isSensitiveHost(host);
    site = {
      host,
      allowed: !sensitive,
      sensitive,
      source: source === 'manual' ? 'manual' : 'auto',
      addedAt: stamp,
      lastSeenAt: stamp,
    };
    reg.sites.push(site);
    changed = true;
  } else {
    if (site.lastSeenAt !== stamp) {
      site.lastSeenAt = stamp;
      changed = true;
    }
    if (!site.sensitive && isSensitiveHost(host)) {
      site.sensitive = true;
      changed = true;
    }
  }
  if (changed) saveRegistry(reg);
  return site;
}

export function addSite(rawHost) {
  const host = normalizeHost(rawHost);
  if (!host) {
    const err = new Error('Enter a website like example.com');
    err.status = 400;
    err.code = 'invalid_host';
    throw err;
  }
  const reg = loadRegistry();
  const stamp = nowIso();
  let site = reg.sites.find((s) => s.host === host);
  let existed = false;
  if (site) {
    existed = true;
    site.source = 'manual';
    site.lastSeenAt = stamp;
  } else {
    const sensitive = isSensitiveHost(host);
    site = {
      host,
      allowed: !sensitive,
      sensitive,
      source: 'manual',
      addedAt: stamp,
      lastSeenAt: stamp,
    };
    reg.sites.push(site);
  }
  saveRegistry(reg);
  return { site, existed, ...sitesState() };
}

export function setSiteAllowed(rawHost, allowed) {
  const host = normalizeHost(rawHost);
  const reg = loadRegistry();
  const site = host ? reg.sites.find((s) => s.host === host) : null;
  if (!site) {
    const err = new Error('site not found');
    err.status = 404;
    err.code = 'site_not_found';
    throw err;
  }
  site.allowed = allowed === true;
  saveRegistry(reg);
  return { site, ...sitesState() };
}

export function removeSite(rawHost) {
  const host = normalizeHost(rawHost);
  const reg = loadRegistry();
  const before = reg.sites.length;
  reg.sites = reg.sites.filter((s) => s.host !== host);
  if (reg.sites.length !== before) saveRegistry(reg);
  return { removed: reg.sites.length !== before, ...sitesState() };
}

export function clearSites() {
  const reg = loadRegistry();
  const removed = reg.sites.length;
  saveRegistry({ version: 1, updatedAt: nowIso(), sites: [] });
  return { removed, ...sitesState() };
}

/* ------------------------------------------------------------------ */
/* Bot policy                                                          */
/* ------------------------------------------------------------------ */

/**
 * May a bot use this URL/host? Blocked registry entries refuse, and unknown
 * sensitive hosts refuse by default (sensitive sites are opt-in).
 */
export function checkBrowseAllowed(rawUrlOrHost) {
  let host = '';
  const raw = String(rawUrlOrHost ?? '').trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try {
      host = normalizeHost(new URL(raw).hostname);
    } catch {
      host = '';
    }
  } else {
    host = normalizeHost(raw);
  }
  if (!host) return { allowed: true, host: '', sensitive: false, known: false };
  const reg = loadRegistry();
  const site = reg.sites.find((s) => s.host === host);
  const sensitive = site ? site.sensitive : isSensitiveHost(host);
  if (site) {
    return { allowed: site.allowed === true, host, sensitive, known: true, source: site.source };
  }
  return { allowed: !sensitive, host, sensitive, known: false, reason: sensitive ? 'sensitive_default' : '' };
}

export function blockedSiteMessage(host) {
  return `The user has blocked bots from using ${host} in Settings → Browser → Connected sites. Do not try another way around it; tell the user it is blocked and let them allow it there.`;
}

/** Browser settings projected for the browser client/computer. */
export function browserConfigFromSettings(settings = {}) {
  return {
    control: settings.browserControl !== false,
    engine: settings.browserEngine === 'chrome' ? 'chrome' : 'builtin',
    homePage: typeof settings.browserHomePage === 'string' && settings.browserHomePage ? settings.browserHomePage : '',
    approval: settings.browserApproval === 'ask' ? 'ask' : 'always',
  };
}
