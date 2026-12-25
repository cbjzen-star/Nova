/**
 * Nova on your phone (PWA) - LAN listener + pairing.
 *
 * The desktop app keeps its own server on 127.0.0.1 with no auth. Phone access
 * is a separate HTTP listener bound to 0.0.0.0 that is ONLY started when the
 * owner turns it on in Settings -> Phone & tablet. Every request arriving on
 * that listener is treated as remote: static app assets and /api/* require a
 * paired-device cookie, so an unpaired device on the same Wi-Fi can only see
 * the pairing page. The owner's desktop server is never exposed directly.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { json, nowIso } from './util.js';

export const DEFAULT_MOBILE_PORT = 41730;
const COOKIE_NAME = 'nova_phone';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;
const MAX_SESSIONS = 10;
const SESSION_DAYS = 365;
const FAIL_WINDOW_MS = 10 * 60 * 1000;
const FAIL_LIMIT = 8;

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomHex = (n) => crypto.randomBytes(n).toString('hex');

function newPairingCode() {
  const bytes = crypto.randomBytes(CODE_LENGTH);
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

function normalizeCode(code) {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length || !ab.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function normalizeMobile(raw) {
  const m = raw && typeof raw === 'object' ? raw : {};
  const out = {
    enabled: m.enabled === true,
    port: Number.isFinite(Number(m.port)) && Number(m.port) > 0 ? Number(m.port) : 0,
    code: /^[A-Z0-9]{6,16}$/.test(String(m.code || '')) ? String(m.code) : '',
    sessions: [],
    updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : nowIso(),
  };
  if (Array.isArray(m.sessions)) {
    out.sessions = m.sessions
      .filter((s) => s && typeof s === 'object' && typeof s.tokenHash === 'string' && s.tokenHash)
      .map((s) => ({
        id: String(s.id || `ph_${randomHex(5)}`),
        tokenHash: s.tokenHash,
        name: String(s.name || 'Phone').slice(0, 40),
        ua: String(s.ua || '').slice(0, 200),
        createdAt: s.createdAt || nowIso(),
        lastSeenAt: s.lastSeenAt || s.createdAt || nowIso(),
      }))
      .slice(-MAX_SESSIONS);
  }
  return out;
}

function deviceNameFromUa(ua = '') {
  const s = String(ua);
  if (/iPad/i.test(s)) return 'iPad';
  if (/iPhone/i.test(s)) return 'iPhone';
  if (/Android/i.test(s) && /Mobile/i.test(s)) return 'Android phone';
  if (/Android/i.test(s)) return 'Android tablet';
  if (/Macintosh/i.test(s)) return 'Mac';
  if (/Windows/i.test(s)) return 'Windows PC';
  return 'Phone';
}

/** Non-internal IPv4 addresses, home-LAN ranges first. */
export function lanAddresses() {
  const out = [];
  let ifaces = {};
  try {
    ifaces = os.networkInterfaces();
  } catch {
    ifaces = {};
  }
  for (const [name, list] of Object.entries(ifaces)) {
    for (const a of list || []) {
      if (!a || a.internal) continue;
      const fam = typeof a.family === 'string' ? a.family : a.family === 4 ? 'IPv4' : 'IPv6';
      if (fam !== 'IPv4') continue;
      const address = String(a.address || '');
      if (!address || address.startsWith('169.254.')) continue;
      let rank = 5;
      if (/^192\.168\./.test(address)) rank = 0;
      else if (/^10\./.test(address)) rank = 1;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(address)) rank = 2;
      else if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(address)) rank = 3;
      out.push({ name, address, rank });
    }
  }
  out.sort((a, b) => a.rank - b.rank || a.address.localeCompare(b.address));
  return out.map(({ name, address }) => ({ name, address }));
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      out[k] = part.slice(i + 1).trim();
    }
  }
  return out;
}

function cookieHeader(token, maxAgeSec = SESSION_DAYS * 24 * 3600) {
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`;
}

function clearCookieHeader() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

async function readJsonBody(req, limit = 16 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return v && typeof v === 'object' ? v : {};
  } catch {
    throw new Error('invalid JSON body');
  }
}

/**
 * @param {object} opts
 * @param {object} opts.cfg                 live config object (cfg.mobile is managed here)
 * @param {(cfg:object)=>void} opts.saveConfig
 * @param {(req:object,res:object)=>any} opts.handler  the app's main request handler
 * @param {string} opts.publicDir
 */
export function createMobileAccess({ cfg, saveConfig, handler, publicDir }) {
  cfg.mobile = normalizeMobile(cfg.mobile);

  let server = null;
  let running = false;
  let port = 0;
  let lastError = '';
  let lastSeenSave = 0;
  const fails = new Map(); // ip -> [timestamps]
  let pairPageCache = null;

  const save = () => {
    cfg.mobile.updatedAt = nowIso();
    try {
      saveConfig(cfg);
    } catch {
      /* keep running even if the config file is read-only */
    }
  };

  function codeMatches(input) {
    const code = normalizeCode(input);
    const want = normalizeCode(cfg.mobile.code);
    if (!code || !want) return false;
    return safeEqual(code, want);
  }

  function recentFails(ip) {
    const now = Date.now();
    const list = (fails.get(ip) || []).filter((t) => now - t < FAIL_WINDOW_MS);
    if (list.length) fails.set(ip, list);
    else fails.delete(ip);
    return list;
  }

  function auth(req) {
    const cookies = parseCookies(req.headers?.cookie);
    const token = cookies[COOKIE_NAME];
    if (!token) return null;
    const hash = sha256(token);
    const session = cfg.mobile.sessions.find((s) => safeEqual(s.tokenHash, hash));
    if (!session) return null;
    session.lastSeenAt = nowIso();
    const now = Date.now();
    if (now - lastSeenSave > 60_000) {
      lastSeenSave = now;
      save();
    }
    return session;
  }

  function createSession({ ua = '', name = '', ip = '' } = {}) {
    const token = crypto.randomBytes(32).toString('base64url');
    const cleanName = String(name || '').trim().slice(0, 40) || deviceNameFromUa(ua);
    const session = {
      id: `ph_${randomHex(5)}`,
      tokenHash: sha256(token),
      name: cleanName,
      ua: String(ua || '').slice(0, 200),
      ip: String(ip || '').slice(0, 64),
      createdAt: nowIso(),
      lastSeenAt: nowIso(),
    };
    cfg.mobile.sessions.push(session);
    while (cfg.mobile.sessions.length > MAX_SESSIONS) cfg.mobile.sessions.shift();
    save();
    return { token, session };
  }

  function pair({ code, ua = '', name = '', ip = '' } = {}) {
    if (!cfg.mobile.enabled || !running) {
      return { ok: false, status: 403, error: 'Phone access is turned off on this computer.', code: 'mobile_off' };
    }
    const list = recentFails(ip);
    if (list.length >= FAIL_LIMIT) {
      return {
        ok: false,
        status: 429,
        error: 'Too many wrong pairing codes. Wait a few minutes and try again.',
        code: 'mobile_rate_limited',
      };
    }
    if (!codeMatches(code)) {
      list.push(Date.now());
      fails.set(ip, list);
      return { ok: false, status: 401, error: 'That pairing code is not right. Check the code on your computer.', code: 'mobile_bad_code' };
    }
    fails.delete(ip);
    const { token, session } = createSession({ ua, name, ip });
    return { ok: true, token, session };
  }

  function pairPageHtml() {
    if (pairPageCache) return pairPageCache;
    const file = path.join(publicDir, 'pair.html');
    pairPageCache = fs.readFileSync(file, 'utf8');
    return pairPageCache;
  }

  function servePairPage(req, res, status = 200) {
    let html;
    try {
      html = pairPageHtml();
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Pairing page is missing. Open Nova on your computer and check Settings.');
      return;
    }
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    });
    res.end(html);
  }

  function redirect(res, location, extraHeaders = {}) {
    res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...extraHeaders });
    res.end();
  }

  const PUBLIC_PREFIXES = ['/manifest.webmanifest', '/sw.js', '/mobile.css', '/mobile.js', '/vendor/qrcode.js', '/icons/'];

  function isPublicAsset(pathname) {
    if (pathname === '/apple-touch-icon.png' || pathname === '/apple-touch-icon-precomposed.png') return true;
    if (pathname === '/favicon.ico') return true;
    return PUBLIC_PREFIXES.some((p) => (p.endsWith('/') ? pathname.startsWith(p) : pathname === p));
  }

  async function lanHandler(req, res) {
    req.novaLan = true;
    let url;
    try {
      url = new URL(req.url, 'http://x');
    } catch {
      res.writeHead(400).end('bad request');
      return;
    }
    const pathname = url.pathname;
    const method = req.method || 'GET';
    const ip = String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
    const ua = String(req.headers?.['user-agent'] || '');
    const wantsHtml = (req.headers?.accept || '').includes('text/html');

    try {
      // ---- pairing entry points (no session yet) ----
      if (method === 'GET' && pathname.startsWith('/p/')) {
        let code = '';
        try {
          code = decodeURIComponent(pathname.slice(3));
        } catch {
          code = '';
        }
        const result = pair({ code, ua, ip });
        if (result.ok) {
          redirect(res, '/m/', { 'Set-Cookie': cookieHeader(result.token) });
        } else {
          const q = result.status === 429 ? 'slow' : 'bad';
          redirect(res, `/m/?e=${q}`);
        }
        return;
      }

      if (method === 'POST' && pathname === '/api/mobile/pair') {
        let body;
        try {
          body = await readJsonBody(req);
        } catch {
          return json(res, 400, { error: 'invalid request', code: 'bad_request' });
        }
        const result = pair({ code: body.code, name: body.name, ua, ip });
        if (!result.ok) return json(res, result.status, { error: result.error, code: result.code });
        res.setHeader('Set-Cookie', cookieHeader(result.token));
        return json(res, 200, { ok: true, device: result.session.name });
      }

      if (method === 'GET' && pathname === '/api/mobile/session') {
        const session = auth(req);
        return json(res, 200, { paired: Boolean(session), device: session?.name || null });
      }

      if (method === 'GET' && (pathname === '/pair' || pathname === '/pair/')) {
        servePairPage(req, res);
        return;
      }

      // ---- phone page: pairing screen until this device is paired ----
      if (method === 'GET' && (pathname === '/m' || pathname === '/m/')) {
        if (!auth(req)) {
          servePairPage(req, res);
          return;
        }
        return handler(req, res);
      }

      // ---- public PWA assets (no secrets in these) ----
      if (method === 'GET' && isPublicAsset(pathname)) {
        return handler(req, res);
      }

      // ---- admin routes never available from the LAN ----
      if (pathname === '/api/mobile' || (pathname.startsWith('/api/mobile/') && pathname !== '/api/mobile/session')) {
        return json(res, 403, { error: 'This action is only available on the computer running Nova.', code: 'desktop_only' });
      }

      // ---- everything else needs a paired device ----
      if (!auth(req)) {
        if (pathname.startsWith('/api/')) {
          return json(res, 401, { error: 'Pair this device with Nova first.', code: 'mobile_unpaired' });
        }
        if (method === 'GET' && wantsHtml) {
          redirect(res, '/m/');
          return;
        }
        res.writeHead(401, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Pair this device with Nova first.');
        return;
      }

      return handler(req, res);
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: err?.message || String(err) }));
      } else {
        try {
          res.end();
        } catch {
          /* ignore */
        }
      }
    }
  }

  function listenOnce(wantPort) {
    return new Promise((resolve, reject) => {
      const s = http.createServer(lanHandler);
      const onError = (err) => {
        s.removeListener('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        s.removeListener('error', onError);
        resolve(s);
      };
      s.once('error', onError);
      s.once('listening', onListening);
      s.listen(wantPort, '0.0.0.0');
    });
  }

  async function start() {
    if (running && server) return;
    const preferred = Number(cfg.mobile.port) || DEFAULT_MOBILE_PORT;
    let s = null;
    let used = preferred;
    try {
      s = await listenOnce(preferred);
    } catch (err) {
      if (err?.code !== 'EADDRINUSE' && err?.code !== 'EACCES') throw err;
      s = await listenOnce(0);
      used = s.address().port;
    }
    server = s;
    running = true;
    port = s.address().port;
    lastError = '';
    if (cfg.mobile.port !== port) {
      cfg.mobile.port = port;
      save();
    }
    server.on('error', (err) => {
      lastError = err?.message || String(err);
      running = false;
    });
  }

  async function stop() {
    const s = server;
    server = null;
    running = false;
    port = 0;
    if (!s) return;
    await new Promise((resolve) => {
      try {
        s.close(() => resolve());
      } catch {
        resolve();
      }
      // Do not wait forever on keep-alive phone connections.
      setTimeout(resolve, 1500).unref?.();
    });
  }

  async function enable() {
    if (!cfg.mobile.code) cfg.mobile.code = newPairingCode();
    cfg.mobile.enabled = true;
    save();
    try {
      await start();
    } catch (err) {
      lastError = err?.message || String(err);
      running = false;
      cfg.mobile.enabled = false;
      save();
      throw err;
    }
    return status();
  }

  async function disable() {
    cfg.mobile.enabled = false;
    cfg.mobile.sessions = [];
    save();
    await stop();
    return status();
  }

  function rotate() {
    cfg.mobile.code = newPairingCode();
    cfg.mobile.sessions = [];
    save();
    return status();
  }

  function revoke(id) {
    const before = cfg.mobile.sessions.length;
    cfg.mobile.sessions = cfg.mobile.sessions.filter((s) => s.id !== id);
    if (cfg.mobile.sessions.length !== before) save();
    return status();
  }

  function status() {
    const addresses = lanAddresses();
    const base = (address) => (running && port ? `http://${address}:${port}` : '');
    const urls = addresses.map((a) => ({ ...a, url: base(a.address) ? `${base(a.address)}/m/` : '', pairUrl: base(a.address) && cfg.mobile.code ? `${base(a.address)}/p/${cfg.mobile.code}` : '' }));
    const primary = urls[0] || null;
    return {
      enabled: cfg.mobile.enabled === true,
      running,
      port: running ? port : cfg.mobile.port || null,
      code: cfg.mobile.code || '',
      urls,
      url: primary?.url || '',
      pairUrl: primary?.pairUrl || '',
      address: primary?.address || '',
      sessions: cfg.mobile.sessions.map((s) => ({
        id: s.id,
        name: s.name,
        ua: s.ua,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
      })),
      error: lastError || '',
    };
  }

  async function startIfEnabled() {
    if (!cfg.mobile.enabled) return;
    try {
      await start();
    } catch (err) {
      lastError = err?.message || String(err);
      running = false;
      console.error('[mobile] could not start phone access listener:', lastError);
    }
  }

  return { status, enable, disable, rotate, revoke, startIfEnabled, stop, pair, auth, get running() { return running; } };
}
