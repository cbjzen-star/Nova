import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { HOME } from './store.js';
import { readJson, writeJson } from './util.js';

/**
 * Local bridge between Nova and the companion Roblox Studio plugin.
 *
 * The Studio plugin (NovaBridge.lua, installed by the Roblox Studio starter
 * plugin) polls this loopback-only HTTP server for tool commands and posts the
 * results back. Requests must carry the per-install token stored in
 * `~/.noru/roblox-bridge.json`. The server starts lazily the first time a
 * plugin tool (or install_bridge) needs it and falls back to the next free
 * port if the default is busy (so two Nova instances can run side by side).
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LUA_TEMPLATE_FILE = path.join(HERE, 'roblox-bridge-plugin.lua');
const NOVA_DIR = HOME;
const STATE_FILE = path.join(NOVA_DIR, 'roblox-bridge.json');
const DEFAULT_PORT = Math.max(1024, Number(process.env.NOVA_ROBLOX_BRIDGE_PORT) || 47821);
const HOST = '127.0.0.1';
const PLUGIN_VERSION = '1.0.0';
const CONNECTED_WINDOW_MS = 6_000;

let server = null;
let actualPort = null;
let deleting = false;
let token = null;
let startingPromise = null;
let lastSeenAt = 0;
let place = null;
let cmdSeq = 0;

const queue = [];
const pending = new Map(); // id -> { resolve, reject, timer, tool }

function loadToken() {
  if (token) return token;
  const saved = readJson(STATE_FILE, null);
  let value = saved && typeof saved.token === 'string' ? saved.token : '';
  if (!/^rbx_[a-z0-9]{12,64}$/.test(value)) {
    value = `rbx_${crypto.randomBytes(12).toString('hex')}`;
    try {
      writeJson(STATE_FILE, { token: value, createdAt: new Date().toISOString() });
    } catch {
      /* read-only home: keep the generated token in memory */
    }
  }
  token = value;
  return token;
}

function keyOk(candidate) {
  if (typeof candidate !== 'string' || !candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(token || '');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body ?? {});
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJsonBody(req, limit = 2 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('invalid JSON body');
  }
}

function markSeen() {
  lastSeenAt = Date.now();
}

async function handleRequest(req, res) {
  const url = new URL(req.url || '/', 'http://127.0.0.1');

  if (req.method === 'GET' && url.pathname === '/poll') {
    if (!keyOk(url.searchParams.get('key'))) return sendJson(res, 403, { ok: false, error: 'bad key' });
    markSeen();
    const command = queue.shift() || null;
    return sendJson(res, 200, { ok: true, command, pluginVersion: PLUGIN_VERSION });
  }

  if (req.method === 'POST' && url.pathname === '/hello') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
    if (!keyOk(body.key)) return sendJson(res, 403, { ok: false, error: 'bad key' });
    markSeen();
    const p = body.place && typeof body.place === 'object' ? body.place : {};
    place = {
      name: String(p.name ?? 'Untitled').slice(0, 200),
      placeId: Number(p.placeId) || 0,
    };
    return sendJson(res, 200, { ok: true, bridge: 'nova', pluginVersion: PLUGIN_VERSION });
  }

  if (req.method === 'POST' && url.pathname === '/result') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
    if (!keyOk(body.key)) return sendJson(res, 403, { ok: false, error: 'bad key' });
    markSeen();
    const id = String(body.id ?? '');
    const waiting = pending.get(id);
    if (waiting) {
      pending.delete(id);
      clearTimeout(waiting.timer);
      if (body.ok === false) {
        waiting.reject(new Error(String(body.result ?? 'Roblox Studio command failed').slice(0, 4000)));
      } else {
        waiting.resolve(body.result);
      }
    }
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { ok: false, error: 'not found' });
}

function listenOn(srv, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      srv.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      srv.removeListener('error', onError);
      resolve();
    };
    srv.once('error', onError);
    srv.once('listening', onListening);
    srv.listen(port, HOST);
  });
}

async function ensureBridge() {
  if (server) return { port: actualPort, token: loadToken() };
  if (startingPromise) return startingPromise;
  startingPromise = (async () => {
    loadToken();
    let lastErr = null;
    for (let offset = 0; offset < 12; offset++) {
      const port = DEFAULT_PORT + offset;
      const srv = http.createServer((req, res) => {
        handleRequest(req, res).catch((err) => {
          try {
            sendJson(res, 500, { ok: false, error: err?.message ?? String(err) });
          } catch {
            /* response already gone */
          }
        });
      });
      try {
        await listenOn(srv, port);
        srv.on('error', () => {});
        server = srv;
        actualPort = port;
        return { port, token };
      } catch (err) {
        lastErr = err;
        try {
          srv.close();
        } catch {
          /* ignore */
        }
        if (err?.code !== 'EADDRINUSE') break;
      }
    }
    throw new Error(`Could not start the Roblox Studio bridge: ${lastErr?.message || 'no free port'}`);
  })();
  try {
    return await startingPromise;
  } finally {
    startingPromise = null;
  }
}

export function defaultRobloxPluginsDir() {
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(local, 'Roblox', 'Plugins');
  }
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Documents', 'Roblox', 'Plugins');
  return path.join(os.homedir(), '.local', 'share', 'Roblox', 'Plugins');
}

function bridgeState() {
  const now = Date.now();
  const connected = Boolean(lastSeenAt && now - lastSeenAt < CONNECTED_WINDOW_MS);
  return {
    running: Boolean(server),
    port: actualPort,
    connected,
    place,
    lastSeenAt: lastSeenAt ? new Date(lastSeenAt).toISOString() : null,
    lastSeenAgoMs: lastSeenAt ? now - lastSeenAt : null,
    queued: queue.length,
    pending: pending.size,
    pluginVersion: PLUGIN_VERSION,
  };
}

/** Safe status view for plugin tools (never includes the auth token). */
export async function robloxBridgeStatus(opts = {}) {
  try {
    await ensureBridge();
    const pluginsDir = opts.pluginsDir ? path.resolve(String(opts.pluginsDir)) : defaultRobloxPluginsDir();
    const pluginFile = path.join(pluginsDir, 'NovaBridge.lua');
    return {
      ok: true,
      ...bridgeState(),
      pluginFile,
      pluginInstalled: fs.existsSync(pluginFile),
      hint: 'Run install_bridge once, then restart Roblox Studio and enable Allow HTTP Requests (Game Settings -> Security).',
    };
  } catch (err) {
    return { ok: false, running: false, connected: false, error: err?.message ?? String(err) };
  }
}

/** Queue a tool command for the Studio plugin and wait for its result. */
export async function robloxBridgeCommand(tool, args = {}, timeoutMs = 10_000) {
  await ensureBridge();
  const id = `cmd_${Date.now().toString(36)}_${++cmdSeq}`;
  const waitMs = Math.max(500, Math.min(30_000, Number(timeoutMs) || 10_000));
  return await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      const idx = queue.findIndex((c) => c.id === id);
      if (idx >= 0) queue.splice(idx, 1);
      reject(
        new Error(
          'Roblox Studio did not answer in time. Open Studio with a place, run install_bridge if you have not yet, and enable Game Settings -> Security -> Allow HTTP Requests.',
        ),
      );
    }, waitMs);
    pending.set(id, {
      tool: String(tool),
      resolve: (value) => resolve(value),
      reject: (err) => reject(err),
      timer,
    });
    queue.push({ id, tool: String(tool), args: args && typeof args === 'object' ? args : {} });
  });
}

/** Write NovaBridge.lua with the current bridge URL and token into Plugins. */
export async function robloxInstallBridge({ pluginsDir } = {}) {
  const { port } = await ensureBridge();
  const template = fs.readFileSync(LUA_TEMPLATE_FILE, 'utf8');
  const lua = template
    .replace(/__BASE_URL__/g, `http://127.0.0.1:${port}`)
    .replace(/__TOKEN__/g, loadToken());
  const dir = pluginsDir ? path.resolve(String(pluginsDir)) : defaultRobloxPluginsDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'NovaBridge.lua');
  fs.writeFileSync(file, lua, 'utf8');
  return {
    installed: true,
    file,
    dir,
    port,
    bytes: Buffer.byteLength(lua),
    note: 'Restart Roblox Studio (or reload the plugin), then enable Allow HTTP Requests under Game Settings -> Security.',
  };
}

/** Stop the bridge server (used by tests / clean shutdown). */
export async function closeRobloxBridge() {
  if (!server) return;
  const srv = server;
  server = null;
  actualPort = null;
  for (const [, waiting] of pending) {
    clearTimeout(waiting.timer);
    waiting.reject(new Error('Roblox Studio bridge stopped'));
  }
  pending.clear();
  queue.length = 0;
  await new Promise((resolve) => {
    try {
      srv.close(() => resolve());
    } catch {
      resolve();
    }
    setTimeout(resolve, 500);
  });
}
