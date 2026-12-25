import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { HOME, botWorkspace } from './store.js';
import { readJson, writeJson, uid, nowIso, confine, truncate } from './util.js';
import { checkBrowseAllowed, blockedSiteMessage, noteSiteVisit } from './browser-sites.js';

/**
 * Every bot gets its own computer — an isolated desktop environment that
 * lives under ~/.noru/computers/<botId>/ and works out of the bot's own
 * workspace folder (~/.noru/workspace/<botId>/):
 *
 *   desktop.json   power, wallpaper, open windows, who has control
 *   activity.json  recent activity feed for this bot
 *   library.json   screenshots & artifacts + library/<file>
 *
 * The bot's desktop is a real web desktop served at /computer.html?bot=<id>.
 * The app embeds it as a live thumbnail in the bot panel and full-screen in
 * the computer viewer. Changes stream to every viewer over SSE.
 */

export const COMPUTERS_DIR = path.join(HOME, 'computers');

const MAX_ACTIVITY = 200;
const MAX_LIBRARY = 120;
const MAX_WINDOWS = 7;
const MAX_FILE_BYTES = 300_000;
const MAX_TERMINAL_LINES = 80;
const BROWSER_TEXT_MAX = 7000;
const IDLE_SLEEP_MS = 10 * 60_000;
const TERMINAL_TIMEOUT_MS = 20_000;

export const WALLPAPERS = ['flow', 'dusk', 'aurora', 'ocean', 'ember', 'forest'];
export const COMPUTER_APPS = [
  { id: 'files', name: 'Files', glyph: '📁' },
  { id: 'terminal', name: 'Terminal', glyph: '>_' },
  { id: 'browser', name: 'Browser', glyph: '🌐' },
  { id: 'notes', name: 'Notes', glyph: '📝' },
  { id: 'settings', name: 'Settings', glyph: '⚙' },
];
const APP_IDS = COMPUTER_APPS.map((a) => a.id);
const APP_TITLES = Object.fromEntries(COMPUTER_APPS.map((a) => [a.id, a.name]));

const WINDOW_DEFAULTS = {
  files: { w: 560, h: 400 },
  terminal: { w: 590, h: 370 },
  browser: { w: 660, h: 470 },
  notes: { w: 520, h: 420 },
  settings: { w: 480, h: 400 },
};

const safeId = (botId) => {
  const id = String(botId ?? '');
  if (!/^[\w-]{1,80}$/.test(id)) throw new Error('invalid bot id');
  return id;
};

const computerDir = (botId) => path.join(COMPUTERS_DIR, safeId(botId));
const desktopFile = (botId) => path.join(computerDir(botId), 'desktop.json');
const activityFile = (botId) => path.join(computerDir(botId), 'activity.json');
const libraryFile = (botId) => path.join(computerDir(botId), 'library.json');
const libraryDir = (botId) => path.join(computerDir(botId), 'library');

const nowMs = () => Date.now();

function defaultDesktop(botId) {
  return {
    botId,
    power: 'asleep',
    wallpaper: 'flow',
    windows: [],
    zTop: 1,
    controller: null,
    controllerSince: null,
    activeApp: null,
    bootedAt: null,
    lastActiveAt: null,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

export function ensureComputer(botId) {
  const id = safeId(botId);
  fs.mkdirSync(computerDir(id), { recursive: true });
  fs.mkdirSync(libraryDir(id), { recursive: true });
  const ws = botWorkspace(id);
  for (const sub of ['Desktop', 'Documents', 'Downloads']) {
    try {
      fs.mkdirSync(path.join(ws, sub), { recursive: true });
    } catch {
      /* ignore */
    }
  }
  const file = desktopFile(id);
  let d = readJson(file, null);
  if (!d) {
    d = defaultDesktop(id);
    writeJson(file, d);
    // First boot seeds a friendly welcome note on the desktop.
    const welcome = path.join(ws, 'Desktop', 'welcome.txt');
    if (!fs.existsSync(welcome)) {
      try {
        fs.writeFileSync(
          welcome,
          'Welcome to your computer!\n\nThis desktop belongs to your bot.\nFiles you create here show up in the Files app, terminal commands run in this workspace, and screenshots are saved to the Library.\n',
          'utf8',
        );
      } catch {
        /* ignore */
      }
    }
  }
  d.windows ??= [];
  d.zTop ??= 1;
  d.controller ??= null;
  d.wallpaper = WALLPAPERS.includes(d.wallpaper) ? d.wallpaper : 'flow';
  d.power = d.power === 'awake' ? 'awake' : 'asleep';
  return d;
}

function readDesktop(botId) {
  return ensureComputer(botId);
}

function writeDesktop(botId, d) {
  d.updatedAt = nowIso();
  writeJson(desktopFile(botId), d);
  return d;
}

/* ------------------------------------------------------------------ */
/* Activity + Library                                                  */
/* ------------------------------------------------------------------ */

function readList(file, fallback = []) {
  const v = readJson(file, fallback);
  return Array.isArray(v) ? v : fallback;
}

export function listActivity(botId, limit = 60) {
  const id = safeId(botId);
  ensureComputer(id);
  const all = readList(activityFile(id));
  return all.slice(-Math.max(1, Math.min(500, limit))).reverse();
}

export function recordActivity(botId, { type = 'system', title = '', detail = '', meta = null } = {}) {
  let id;
  try {
    id = safeId(botId);
    ensureComputer(id);
  } catch {
    return null;
  }
  const item = {
    id: uid('act_'),
    type,
    title: String(title || '').slice(0, 160),
    detail: String(detail || '').slice(0, 400),
    meta: meta && typeof meta === 'object' ? meta : undefined,
    at: nowIso(),
  };
  const all = readList(activityFile(id));
  all.push(item);
  if (all.length > MAX_ACTIVITY) all.splice(0, all.length - MAX_ACTIVITY);
  try {
    writeJson(activityFile(id), all);
  } catch {
    /* ignore */
  }
  broadcast(id, { type: 'activity', item });
  return item;
}

function publicLibraryItem(botId, item) {
  return {
    id: item.id,
    kind: item.kind || 'screenshot',
    title: item.title,
    at: item.at,
    width: item.width || 1280,
    height: item.height || 720,
    url: `/api/bots/${botId}/library/${item.id}`,
    meta: item.meta || {},
  };
}

export function listLibrary(botId) {
  const id = safeId(botId);
  ensureComputer(id);
  const all = readList(libraryFile(id));
  return all.slice().reverse().map((it) => publicLibraryItem(id, it));
}

export function libraryFileFor(botId, itemId) {
  const id = safeId(botId);
  const all = readList(libraryFile(id));
  const item = all.find((it) => it.id === itemId);
  if (!item) return null;
  const file = confine(libraryDir(id), item.file);
  return { item, file };
}

export function deleteLibraryItem(botId, itemId) {
  const id = safeId(botId);
  const all = readList(libraryFile(id));
  const item = all.find((it) => it.id === itemId);
  if (!item) return false;
  try {
    fs.rmSync(confine(libraryDir(id), item.file), { force: true });
  } catch {
    /* ignore */
  }
  writeJson(
    libraryFile(id),
    all.filter((it) => it.id !== itemId),
  );
  broadcast(id, { type: 'library' });
  return true;
}

/* ------------------------------------------------------------------ */
/* SSE broadcast                                                       */
/* ------------------------------------------------------------------ */

const clients = new Map(); // botId -> Set<out>

function broadcast(botId, event) {
  const set = clients.get(botId);
  if (!set || !set.size) return;
  for (const out of [...set]) {
    if (out.isClosed()) {
      set.delete(out);
      continue;
    }
    try {
      out.send(event);
    } catch {
      set.delete(out);
    }
  }
}

export function subscribeComputer(botId, out) {
  const id = safeId(botId);
  let set = clients.get(id);
  if (!set) clients.set(id, (set = new Set()));
  set.add(out);
  out.send({ type: 'computer', state: publicComputer(id) });
  return () => {
    set.delete(out);
    if (!set.size) clients.delete(id);
  };
}

/* ------------------------------------------------------------------ */
/* Public state                                                        */
/* ------------------------------------------------------------------ */

export function publicComputer(botId) {
  const d = readDesktop(botId);
  return {
    botId: d.botId,
    power: d.power,
    wallpaper: d.wallpaper,
    windows: d.windows,
    activeApp: d.activeApp,
    controller: d.controller,
    controllerSince: d.controllerSince,
    bootedAt: d.bootedAt,
    lastActiveAt: d.lastActiveAt,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    apps: COMPUTER_APPS,
    wallpapers: WALLPAPERS,
    activity: listActivity(botId, 6),
    libraryCount: readList(libraryFile(safeId(botId))).length,
  };
}

function pushState(botId, d) {
  broadcast(botId, { type: 'computer', state: publicComputer(botId) });
  return d;
}

function touch(d) {
  d.lastActiveAt = nowIso();
}

/* ------------------------------------------------------------------ */
/* Power & control                                                     */
/* ------------------------------------------------------------------ */

export function wakeComputer(botId, { by = 'user' } = {}) {
  const d = readDesktop(botId);
  if (d.power !== 'awake') {
    d.power = 'awake';
    d.bootedAt = nowIso();
    touch(d);
    writeDesktop(botId, d);
    recordActivity(botId, {
      type: 'computer',
      title: by === 'bot' ? 'Woke up the computer' : 'Computer woke up',
      detail: by === 'bot' ? 'Started by the bot to get work done' : 'Started by you',
    });
    pushState(botId, d);
  } else {
    touch(d);
    writeDesktop(botId, d);
  }
  return publicComputer(botId);
}

export function sleepComputer(botId, { by = 'user' } = {}) {
  const d = readDesktop(botId);
  if (d.power === 'asleep' && !d.controller) return publicComputer(botId);
  d.power = 'asleep';
  d.controller = null;
  d.controllerSince = null;
  d.activeApp = null;
  writeDesktop(botId, d);
  recordActivity(botId, {
    type: 'computer',
    title: by === 'idle' ? 'Computer went to sleep' : 'Computer went to sleep',
    detail: by === 'bot' ? 'The bot put it to sleep' : by === 'idle' ? 'Slept after being idle' : 'Put to sleep by you',
  });
  pushState(botId, d);
  return publicComputer(botId);
}

export function takeControl(botId) {
  const d = readDesktop(botId);
  if (d.power !== 'awake') wakeComputer(botId, { by: 'user' });
  const cur = readDesktop(botId);
  if (cur.controller === 'user') return publicComputer(botId);
  cur.controller = 'user';
  cur.controllerSince = nowIso();
  touch(cur);
  writeDesktop(botId, cur);
  recordActivity(botId, {
    type: 'computer',
    title: 'You took control',
    detail: 'Use the keyboard and mouse on this computer until you hand it back',
  });
  pushState(botId, cur);
  return publicComputer(botId);
}

export function releaseControl(botId) {
  const d = readDesktop(botId);
  if (d.controller !== 'user') return publicComputer(botId);
  d.controller = null;
  d.controllerSince = null;
  touch(d);
  writeDesktop(botId, d);
  recordActivity(botId, {
    type: 'computer',
    title: 'You handed control back',
    detail: 'The bot can use its computer again',
  });
  pushState(botId, d);
  return publicComputer(botId);
}

/* ------------------------------------------------------------------ */
/* Windows                                                             */
/* ------------------------------------------------------------------ */

function nextGeometry(d, app, index = 0) {
  const base = WINDOW_DEFAULTS[app] || { w: 560, h: 400 };
  const cascade = (d.windows.length % 5) * 28;
  return {
    w: base.w,
    h: base.h,
    x: 90 + cascade + (index % 2) * 24,
    y: 60 + cascade,
  };
}

function pushLine(win, kind, text) {
  win.data ??= {};
  win.data.lines ??= [];
  win.data.lines.push({ kind, text: String(text ?? '') });
  if (win.data.lines.length > MAX_TERMINAL_LINES) {
    win.data.lines.splice(0, win.data.lines.length - MAX_TERMINAL_LINES);
  }
}

function workspaceNotePath(botId, rel = 'Desktop/notes.txt') {
  return confine(botWorkspace(botId), rel);
}

export function openApp(botId, app, opts = {}, { by = 'user' } = {}) {
  const id = safeId(botId);
  if (!APP_IDS.includes(app)) throw new Error(`unknown app "${app}"`);
  if (by !== 'poll') wakeComputer(id, { by: by === 'bot' ? 'bot' : 'user' });
  const d = readDesktop(id);
  const existing = d.windows.find((w) => w.app === app);
  let win = existing;
  if (!win) {
    if (d.windows.length >= MAX_WINDOWS) {
      const victim = d.windows.slice().sort((a, b) => a.z - b.z)[0];
      d.windows = d.windows.filter((w) => w.id !== victim.id);
    }
    const geo = nextGeometry(d, app);
    win = {
      id: uid('win_'),
      app,
      title: APP_TITLES[app] || app,
      ...geo,
      z: ++d.zTop,
      openedAt: nowIso(),
      data: {},
    };
    d.windows.push(win);
  }
  win.z = ++d.zTop;
  d.activeApp = app;
  win.data ??= {};
  if (app === 'files') {
    if (typeof opts.path === 'string') win.data.path = opts.path;
    else win.data.path ??= '';
  } else if (app === 'terminal') {
    win.data.lines ??= [];
  } else if (app === 'browser') {
    if (typeof opts.url === 'string' && opts.url.trim()) {
      try {
        win.data.url = normalizeBrowseInput(opts.url);
        const host = new URL(win.data.url).hostname.replace(/^www\./, '').toLowerCase();
        if (host) noteSiteVisit(host, { source: 'auto' });
      } catch {
        win.data.url = opts.url;
      }
    } else if (win.data.url === undefined) win.data.url = '';
    win.data.title ??= 'Browser';
    win.data.text ??= '';
  } else if (app === 'notes') {
    const rel = typeof opts.path === 'string' && opts.path ? opts.path : win.data.path || 'Desktop/notes.txt';
    win.data.path = rel;
    try {
      const file = workspaceNotePath(id, rel);
      win.data.content = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').slice(0, MAX_FILE_BYTES) : '';
    } catch {
      win.data.content = '';
    }
    win.title = `Notes — ${rel.split('/').pop()}`;
  } else if (app === 'settings') {
    win.data.wallpaper = d.wallpaper;
  }
  touch(d);
  writeDesktop(id, d);
  if (by !== 'poll') {
    recordActivity(id, {
      type: 'computer',
      title: by === 'bot' ? `Opened ${APP_TITLES[app] || app}` : `Opened ${APP_TITLES[app] || app}`,
      detail: by === 'bot' ? 'On the bot’s computer' : 'On the computer',
    });
    pushState(id, d);
  }
  return win;
}

export function focusWindow(botId, windowId) {
  const d = readDesktop(botId);
  const win = d.windows.find((w) => w.id === windowId);
  if (!win) throw new Error('window not found');
  win.z = ++d.zTop;
  d.activeApp = win.app;
  touch(d);
  writeDesktop(botId, d);
  pushState(botId, d);
  return win;
}

export function closeWindow(botId, windowId) {
  const d = readDesktop(botId);
  const win = d.windows.find((w) => w.id === windowId);
  if (!win) throw new Error('window not found');
  d.windows = d.windows.filter((w) => w.id !== windowId);
  const top = d.windows.slice().sort((a, b) => b.z - a.z)[0];
  d.activeApp = top?.app ?? null;
  touch(d);
  writeDesktop(botId, d);
  pushState(botId, d);
  return { ok: true };
}

export function moveWindow(botId, windowId, rect = {}) {
  const d = readDesktop(botId);
  const win = d.windows.find((w) => w.id === windowId);
  if (!win) throw new Error('window not found');
  const num = (v, fallback, lo, hi) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.round(n))) : fallback;
  };
  win.x = num(rect.x, win.x, -200, 2400);
  win.y = num(rect.y, win.y, 0, 1400);
  win.w = num(rect.w, win.w, 300, 1600);
  win.h = num(rect.h, win.h, 200, 1100);
  touch(d);
  writeDesktop(botId, d);
  pushState(botId, d);
  return win;
}

export function setWallpaper(botId, wallpaper) {
  if (!WALLPAPERS.includes(wallpaper)) throw new Error('unknown wallpaper');
  const d = readDesktop(botId);
  d.wallpaper = wallpaper;
  for (const w of d.windows) if (w.app === 'settings') w.data = { ...(w.data || {}), wallpaper };
  touch(d);
  writeDesktop(botId, d);
  pushState(botId, d);
  return publicComputer(botId);
}

/** Apply an input sent by a person who has taken control. */
export function applyInput(botId, input = {}) {
  const d = readDesktop(botId);
  if (d.controller !== 'user') {
    throw new Error('take control of the computer first');
  }
  const type = String(input.type || '');
  if (type === 'open') {
    openApp(botId, input.app, input, { by: 'user' });
    return publicComputer(botId);
  }
  if (type === 'close') return closeWindow(botId, input.windowId) && publicComputer(botId);
  if (type === 'focus') return focusWindow(botId, input.windowId) && publicComputer(botId);
  if (type === 'move') return moveWindow(botId, input.windowId, input) && publicComputer(botId);
  if (type === 'wallpaper') return setWallpaper(botId, input.wallpaper);
  if (type === 'sleep') return sleepComputer(botId, { by: 'user' });
  throw new Error(`unknown input "${type}"`);
}

/* ------------------------------------------------------------------ */
/* Terminal                                                            */
/* ------------------------------------------------------------------ */

function runShell(command, cwd, timeoutMs) {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const child = isWin
      ? spawn('cmd.exe', ['/d', '/s', '/c', command], { cwd, windowsHide: true })
      : spawn('/bin/sh', ['-c', command], { cwd });
    let out = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (out += d.toString()));
    child.on('error', (err) => finish({ code: -1, out: `spawn failed: ${err.message}` }));
    child.on('close', (code) => finish({ code: code ?? -1, out }));
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already dead */
      }
      finish({ code: -1, out: `${out}\n[timed out after ${timeoutMs}ms]` });
    }, timeoutMs);
  });
}

export async function runTerminal(botId, command, { by = 'user', actorName = '' } = {}) {
  const id = safeId(botId);
  const cmd = String(command ?? '').trim();
  if (!cmd) throw new Error('empty command');
  if (cmd.length > 2000) throw new Error('command too long');
  const win = openApp(id, 'terminal', {}, { by: by === 'bot' ? 'bot' : 'poll' });
  if (by !== 'bot') {
    const d = readDesktop(id);
    if (d.power !== 'awake') wakeComputer(id, { by: 'user' });
  }
  const shellWin = openApp(id, 'terminal', {}, { by: 'poll' });
  pushLine(shellWin, 'cmd', `${actorName || (by === 'bot' ? 'bot' : 'you')}@nova:${win.id ? '~' : ''}$ ${cmd}`);
  broadcast(id, { type: 'computer', state: publicComputer(id) });

  const { code, out } = await runShell(cmd, botWorkspace(id), TERMINAL_TIMEOUT_MS);
  const d = readDesktop(id);
  const w = d.windows.find((x) => x.id === shellWin.id);
  if (w) {
    const text = truncate(out || '(no output)', 6000);
    pushLine(w, 'out', text);
    pushLine(w, 'info', `exit ${code}`);
    touch(d);
    writeDesktop(id, d);
  }
  recordActivity(id, {
    type: 'computer',
    title: by === 'bot' ? 'Ran a terminal command' : 'Terminal command',
    detail: cmd.slice(0, 200),
  });
  pushState(id, d);
  return { ok: code === 0, code, output: truncate(out || '(no output)', 12_000) };
}

/* ------------------------------------------------------------------ */
/* Browser                                                             */
/* ------------------------------------------------------------------ */

function stripHtml(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();
}

function titleOf(html, fallback) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  const t = m ? stripHtml(m[1]).replace(/\s+/g, ' ').trim() : '';
  return (t || fallback || 'Page').slice(0, 120);
}

/**
 * Turn whatever was typed in the address bar into a real URL: full http(s)
 * URLs and bare domains/localhost pass through, anything else becomes a
 * Google search (so the browser works both as a browser and a search box).
 */
export function normalizeBrowseInput(raw) {
  const input = String(raw ?? '').trim();
  if (!input) throw new Error('url required');
  if (/^https?:\/\//i.test(input)) return input;
  if (/^(javascript|data|file|about|blob|vbscript|view-source|chrome|devtools):/i.test(input)) throw new Error('only http(s) URLs are allowed');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) throw new Error('only http(s) URLs are allowed');
  const hostPort = /^(localhost|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d{1,5})?(?:[/?#].*)?$/i;
  if (!/\s/.test(input) && hostPort.test(input)) return `https://${input}`;
  return `https://www.google.com/search?q=${encodeURIComponent(input)}`;
}

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

export async function browseUrl(botId, rawUrl, { by = 'user' } = {}) {
  const id = safeId(botId);
  const url = normalizeBrowseInput(rawUrl);
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('invalid URL');
  }
  if (!/^https?:$/.test(parsed.protocol)) throw new Error('only http(s) URLs are allowed');
  const startHost = parsed.hostname.replace(/^www\./, '');
  if (by === 'bot') {
    const policy = checkBrowseAllowed(url);
    if (!policy.allowed) {
      const err = new Error(blockedSiteMessage(policy.host || startHost));
      err.code = 'site_blocked';
      err.status = 403;
      throw err;
    }
  }
  if (startHost) noteSiteVisit(startHost, { source: 'auto' });
  openApp(id, 'browser', { url }, { by: by === 'bot' ? 'bot' : 'poll' });
  const d = readDesktop(id);
  const win = d.windows.find((w) => w.app === 'browser');
  if (win) {
    win.data = { ...(win.data || {}), url, title: startHost, text: 'Loading…', loading: true, status: 'loading' };
    win.title = `Browser — ${startHost}`;
    touch(d);
    writeDesktop(id, d);
    pushState(id, d);
  }
  let title = startHost;
  let text = '';
  let error = null;
  let finalUrl = url;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(20_000),
      redirect: 'follow',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.6',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    finalUrl = res.url || url;
    const body = await res.text();
    const ct = res.headers.get('content-type') || '';
    if (/html/i.test(ct) || /<html|<body|<title/i.test(body)) {
      title = titleOf(body, startHost);
      text = stripHtml(body);
    } else {
      title = startHost;
      text = body;
    }
    text = truncate(text.slice(0, BROWSER_TEXT_MAX * 2), BROWSER_TEXT_MAX);
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (err) {
    error = err?.message ?? String(err);
    text = `Could not load ${url}\n${error}`;
  }
  const d2 = readDesktop(id);
  const w2 = d2.windows.find((x) => x.id === win?.id) || d2.windows.find((x) => x.app === 'browser');
  if (w2) {
    w2.data = { ...(w2.data || {}), url: finalUrl, title, text, error: error || null, loading: false, status: error ? 'error' : 'ok', live: false };
    w2.title = `Browser — ${title}`;
    touch(d2);
    writeDesktop(id, d2);
  }
  let finalHost = startHost;
  try {
    finalHost = new URL(finalUrl).hostname.replace(/^www\./, '');
  } catch {
    /* keep start host */
  }
  recordActivity(id, {
    type: 'computer',
    title: by === 'bot' ? `Browsed ${finalHost}` : `Visited ${finalHost}`,
    detail: title,
    meta: { url: finalUrl },
  });
  pushState(id, d2);
  return { url: finalUrl, title, text, error };
}

/**
 * Record the live browser's current URL/title (sent by the desktop when the
 * embedded real browser navigates) without fetching the page again.
 */
export function syncBrowserWindow(botId, input = {}) {
  const id = safeId(botId);
  const d = readDesktop(id);
  const win =
    (input.windowId && d.windows.find((w) => w.id === input.windowId && w.app === 'browser')) ||
    d.windows.find((w) => w.app === 'browser');
  if (!win) throw new Error('browser window not found');
  let u = String(input.url || '').trim();
  if (u) {
    try {
      const parsed = new URL(u);
      if (!/^https?:$/.test(parsed.protocol)) u = '';
    } catch {
      u = '';
    }
  }
  let host = '';
  try {
    host = u ? new URL(u).hostname.replace(/^www\./, '') : '';
  } catch {
    host = '';
  }
  const title = String(input.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || host || 'New tab';
  const loading = !!input.loading;
  win.data = win.data || {};
  const prevHost = win.data.syncedHost || '';
  const before = JSON.stringify([win.data.url, win.data.title, !!win.data.loading, prevHost, win.title]);
  win.data.url = u;
  win.data.title = title;
  win.data.loading = loading;
  win.data.live = true;
  win.data.text = u ? `${title}\n${u}` : 'New tab';
  const visit = !loading && !!u && !!host && host !== prevHost && !/^(127\.0\.0\.1|localhost)$/i.test(host);
  if (visit) {
    win.data.syncedHost = host;
    noteSiteVisit(host, { source: 'auto' });
  }
  win.title = `Browser — ${title}`;
  const after = JSON.stringify([win.data.url, win.data.title, !!win.data.loading, win.data.syncedHost || '', win.title]);
  if (before !== after) {
    touch(d);
    writeDesktop(id, d);
    pushState(id, d);
  }
  if (visit) {
    recordActivity(id, {
      type: 'computer',
      title: `Visited ${host}`,
      detail: title.slice(0, 120),
      meta: { url: u },
    });
  }
  return { window: win, computer: publicComputer(id) };
}

/* ------------------------------------------------------------------ */
/* Files on the computer                                               */
/* ------------------------------------------------------------------ */

export function listFiles(botId, rel = '') {
  const id = safeId(botId);
  ensureComputer(id);
  const root = botWorkspace(id);
  const dir = confine(root, rel || '.');
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('folder not found');
  const entries = fs.readdirSync(dir, { withFileTypes: true }).map((e) => {
    const full = path.join(dir, e.name);
    let size = 0;
    let mtime = null;
    try {
      const st = fs.statSync(full);
      size = st.size;
      mtime = st.mtime.toISOString();
    } catch {
      /* ignore */
    }
    const relPath = path.relative(root, full).split(path.sep).join('/');
    return { name: e.name, path: relPath, dir: e.isDirectory(), size, mtime };
  });
  entries.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  return { path: String(rel || '').replace(/\\/g, '/'), entries };
}

export function readWorkspaceFile(botId, rel) {
  const id = safeId(botId);
  const root = botWorkspace(id);
  const file = confine(root, rel);
  const st = fs.statSync(file);
  if (st.isDirectory()) throw new Error('that is a folder');
  if (st.size > MAX_FILE_BYTES) throw new Error('file is too large to preview');
  const buf = fs.readFileSync(file);
  if (buf.includes(0)) throw new Error('binary file — cannot preview');
  return { path: String(rel || '').replace(/\\/g, '/'), content: buf.toString('utf8'), size: st.size };
}

export function writeWorkspaceFile(botId, rel, content, { by = 'user' } = {}) {
  const id = safeId(botId);
  const root = botWorkspace(id);
  const file = confine(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, String(content ?? ''), 'utf8');
  const relPath = path.relative(root, file).split(path.sep).join('/');
  if (by !== 'poll') {
    recordActivity(id, { type: 'file', title: `Saved ${relPath.split('/').pop()}`, detail: relPath });
  }
  return { path: relPath, size: Buffer.byteLength(String(content ?? '')) };
}

/* ------------------------------------------------------------------ */
/* Screenshots → Library                                               */
/* ------------------------------------------------------------------ */

const WALLPAPER_PAINT = {
  flow: { a: '#c9ccd4', b: '#5c606b', c: '#8e939e', ink: '#1d1f24', bar: 'rgba(20,22,28,.72)' },
  dusk: { a: '#ff9a7a', b: '#3f2a6b', c: '#b05b8a', ink: '#1b1430', bar: 'rgba(24,16,44,.72)' },
  aurora: { a: '#4fd1c5', b: '#1b2350', c: '#7c5cff', ink: '#0d1026', bar: 'rgba(10,14,36,.72)' },
  ocean: { a: '#8fd3ff', b: '#0f2a52', c: '#2f6fb0', ink: '#081a33', bar: 'rgba(8,20,40,.72)' },
  ember: { a: '#ffb347', b: '#3a1410', c: '#c2410c', ink: '#210c08', bar: 'rgba(34,12,8,.72)' },
  forest: { a: '#86efac', b: '#0f2f22', c: '#2f855a', ink: '#07211a', bar: 'rgba(8,30,22,.72)' },
};

function escXml(s) {
  return String(s ?? '').replace(/[<>&"']/g, (c) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;',
  })[c]);
}

function wrapText(text, width = 46, maxLines = 12) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = (cur + ' ' + w).trim();
    }
    if (lines.length >= maxLines) break;
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

function renderScreenSvg(bot, d, { title = '', at = new Date() } = {}) {
  const W = 1280;
  const H = 720;
  const p = WALLPAPER_PAINT[d.wallpaper] || WALLPAPER_PAINT.flow;
  const botName = escXml(bot?.name || 'Nova');
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Segoe UI, Inter, Arial, sans-serif">`);
  parts.push(`<defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.a}"/><stop offset="0.55" stop-color="${p.c}"/><stop offset="1" stop-color="${p.b}"/></linearGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.55"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
    <linearGradient id="win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#202127"/><stop offset="1" stop-color="#141519"/></linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="42"/></filter>
  </defs>`);
  parts.push(`<rect width="${W}" height="${H}" fill="url(#bg)"/>`);
  // abstract wallpaper shapes
  parts.push(`<g filter="url(#blur)" opacity="0.85">
    <ellipse cx="${W * 0.22}" cy="${H * 0.15}" rx="${W * 0.4}" ry="${H * 0.32}" fill="${p.a}" opacity="0.75" transform="rotate(-18 ${W * 0.22} ${H * 0.15})"/>
    <ellipse cx="${W * 0.8}" cy="${H * 0.82}" rx="${W * 0.42}" ry="${H * 0.38}" fill="${p.b}" opacity="0.75"/>
    <ellipse cx="${W * 0.55}" cy="${H * 0.4}" rx="${W * 0.3}" ry="${H * 0.2}" fill="${p.c}" opacity="0.55" transform="rotate(24 ${W * 0.55} ${H * 0.4})"/>
  </g>`);
  parts.push(`<path d="M -80 ${H * 0.62} C ${W * 0.25} ${H * 0.38}, ${W * 0.5} ${H * 0.55}, ${W + 80} ${H * 0.18} L ${W + 80} 0 L -80 0 Z" fill="url(#sheen)" opacity="0.28"/>`);
  parts.push(`<path d="M -80 ${H * 0.78} C ${W * 0.3} ${H * 0.52}, ${W * 0.62} ${H * 0.7}, ${W + 80} ${H * 0.34} L ${W + 80} ${H + 80} L -80 ${H + 80} Z" fill="${p.ink}" opacity="0.22"/>`);

  // windows
  const wins = (d.windows || []).slice().sort((a, b) => a.z - b.z);
  for (const w of wins) {
    const x = 110 + (w.x - 90) * 1.05;
    const y = 60 + (w.y - 60) * 0.9;
    const ww = Math.min(820, Math.max(380, w.w * 1.05));
    const hh = Math.min(470, Math.max(250, w.h * 1.02));
    parts.push(`<g>
      <rect x="${x - 6}" y="${y - 4}" width="${ww + 12}" height="${hh + 16}" rx="16" fill="#000" opacity="0.35"/>
      <rect x="${x}" y="${y}" width="${ww}" height="${hh}" rx="12" fill="url(#win)" stroke="#ffffff" stroke-opacity="0.14"/>
      <rect x="${x}" y="${y}" width="${ww}" height="36" rx="12" fill="#2a2c33"/>
      <rect x="${x}" y="${y + 24}" width="${ww}" height="12" fill="#2a2c33"/>
      <circle cx="${x + ww - 22}" cy="${y + 18}" r="5" fill="#ff6369"/>
      <circle cx="${x + ww - 40}" cy="${y + 18}" r="5" fill="#f5c451" opacity="0.8"/>
      <text x="${x + 16}" y="${y + 23}" fill="#e9eaee" font-size="13" font-weight="600">${escXml(w.title || w.app)}</text>`);
    if (w.app === 'terminal') {
      parts.push(`<rect x="${x + 8}" y="${y + 44}" width="${ww - 16}" height="${hh - 52}" rx="6" fill="#0b0c0f"/>`);
      let ly = y + 64;
      for (const line of (w.data?.lines || []).slice(-14)) {
        const color = line.kind === 'cmd' ? '#7ee787' : line.kind === 'info' ? '#8b949e' : '#d5d8de';
        for (const seg of wrapText(line.text, Math.floor((ww - 44) / 7.2), 4)) {
          parts.push(`<text x="${x + 20}" y="${ly}" fill="${color}" font-size="12" font-family="Consolas, monospace">${escXml(seg)}</text>`);
          ly += 16;
        }
        if (ly > y + hh - 14) break;
      }
    } else if (w.app === 'browser') {
      parts.push(`<rect x="${x + 14}" y="${y + 46}" width="${ww - 28}" height="26" rx="13" fill="#1b1d23" stroke="#ffffff" stroke-opacity="0.08"/>`);
      parts.push(`<text x="${x + 28}" y="${y + 63}" fill="#a9adb7" font-size="11.5">${escXml(String(w.data?.url || '').slice(0, 78) || 'Start page')}</text>`);
      let ly = y + 94;
      parts.push(`<text x="${x + 18}" y="${ly}" fill="#f2f3f5" font-size="14" font-weight="650">${escXml(w.data?.title || 'Browser')}</text>`);
      ly += 22;
      for (const seg of wrapText(w.data?.text || 'Search or type a URL to browse the web.', Math.floor((ww - 44) / 7.4), 16)) {
        parts.push(`<text x="${x + 18}" y="${ly}" fill="#b6bac4" font-size="12">${escXml(seg)}</text>`);
        ly += 18;
        if (ly > y + hh - 14) break;
      }
    } else if (w.app === 'files') {
      const lines = wrapText(w.data?.listing || 'Desktop/   Documents/   Downloads/\nwelcome.txt', 40, 14);
      let ly = y + 66;
      for (const seg of lines) {
        parts.push(`<text x="${x + 18}" y="${ly}" fill="#c9ccd4" font-size="12.5">${escXml(seg)}</text>`);
        ly += 20;
      }
    } else if (w.app === 'notes') {
      const lines = wrapText(w.data?.content || '(empty note)', Math.floor((ww - 40) / 7.2), 16);
      let ly = y + 66;
      for (const seg of lines) {
        parts.push(`<text x="${x + 18}" y="${ly}" fill="#c9ccd4" font-size="12.5">${escXml(seg)}</text>`);
        ly += 19;
      }
    } else {
      parts.push(`<text x="${x + 18}" y="${y + 66}" fill="#b6bac4" font-size="12.5">${escXml(w.app === 'settings' ? 'Wallpaper: ' + d.wallpaper : '')}</text>`);
    }
    parts.push('</g>');
  }

  // taskbar
  parts.push(`<rect x="0" y="${H - 46}" width="${W}" height="46" fill="${p.bar}"/>`);
  const icons = ['⊞', '▤', '▣', '◉', '✎'];
  icons.forEach((ic, i) => {
    const cx = W / 2 - 96 + i * 48;
    parts.push(`<g><circle cx="${cx}" cy="${H - 23}" r="15" fill="${i === 1 ? '#ffffff' : '#ffffff'}" opacity="${i === 1 ? 0.2 : 0.08}"/><text x="${cx}" y="${H - 18}" text-anchor="middle" fill="#e8eaf0" font-size="14">${ic}</text></g>`);
  });
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const date = at.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  parts.push(`<text x="${W - 18}" y="${H - 24}" text-anchor="end" fill="#e8eaf0" font-size="12">${escXml(date)} · ${escXml(time)}</text>`);
  parts.push(`<text x="20" y="${H - 17}" fill="#ffffff" fill-opacity="0.75" font-size="12" font-weight="600">${botName}’s computer</text>`);
  if (d.controller === 'user') {
    parts.push(`<rect x="${W / 2 - 88}" y="20" width="176" height="30" rx="15" fill="#111318" opacity="0.82"/><text x="${W / 2}" y="40" text-anchor="middle" fill="#f5f6f8" font-size="13" font-weight="600">You’re in control</text>`);
  }
  if (d.power !== 'awake') {
    parts.push(`<rect width="${W}" height="${H}" fill="#050608" opacity="0.72"/>`);
    parts.push(`<text x="${W / 2}" y="${H / 2 - 6}" text-anchor="middle" fill="#d9dbe2" font-size="24" font-weight="650">${botName}’s computer is asleep</text>`);
    parts.push(`<text x="${W / 2}" y="${H / 2 + 22}" text-anchor="middle" fill="#8d919c" font-size="14">Wake it up to watch or take control.</text>`);
  }
  parts.push('</svg>');
  return parts.join('\n');
}

export function takeScreenshot(botId, { title = '', by = 'user', getBot = null } = {}) {
  const id = safeId(botId);
  const d = readDesktop(id);
  const bot = typeof getBot === 'function' ? getBot(id) : getBot || { name: 'Nova' };
  const at = new Date();
  const svg = renderScreenSvg(bot, d, { at });
  const itemId = uid('lib_');
  const fileName = `${itemId}.svg`;
  fs.mkdirSync(libraryDir(id), { recursive: true });
  fs.writeFileSync(path.join(libraryDir(id), fileName), svg, 'utf8');
  const label =
    String(title || '').trim().slice(0, 90) ||
    (d.power === 'awake'
      ? `${bot?.name || 'Bot'}’s screen — ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : `${bot?.name || 'Bot'}’s computer (asleep)`);
  const entry = {
    id: itemId,
    kind: 'screenshot',
    title: label,
    at: nowIso(),
    width: 1280,
    height: 720,
    file: fileName,
    meta: { wallpaper: d.wallpaper, power: d.power, windows: (d.windows || []).map((w) => w.app) },
  };
  const all = readList(libraryFile(id));
  all.push(entry);
  if (all.length > MAX_LIBRARY) all.splice(0, all.length - MAX_LIBRARY);
  writeJson(libraryFile(id), all);
  recordActivity(id, {
    type: 'library',
    title: by === 'bot' ? 'Saved a screenshot to Library' : 'Saved a screenshot',
    detail: label,
  });
  broadcast(id, { type: 'library' });
  return publicLibraryItem(id, entry);
}

/* ------------------------------------------------------------------ */
/* Cleanup + idle watcher                                              */
/* ------------------------------------------------------------------ */

export function deleteComputer(botId) {
  try {
    fs.rmSync(computerDir(botId), { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  const set = clients.get(safeId(botId));
  if (set) for (const out of set) out.close();
  clients.delete(safeId(botId));
}

let watcherStarted = false;
export function startComputerWatcher() {
  if (watcherStarted) return;
  watcherStarted = true;
  const timer = setInterval(() => {
    let ids = [];
    try {
      ids = fs.readdirSync(COMPUTERS_DIR);
    } catch {
      return;
    }
    for (const id of ids) {
      try {
        if (!/^[\w-]+$/.test(id)) continue;
        const d = readJson(desktopFile(id), null);
        if (!d || d.power !== 'awake' || d.controller === 'user') continue;
        const last = Date.parse(d.lastActiveAt || d.updatedAt || 0) || 0;
        if (nowMs() - last > IDLE_SLEEP_MS) sleepComputer(id, { by: 'idle' });
      } catch {
        /* ignore */
      }
    }
  }, 60_000);
  timer.unref?.();
}

/* ------------------------------------------------------------------ */
/* Agent tool: computer                                                */
/* ------------------------------------------------------------------ */

/**
 * Clear browser data on the server side: wipe every bot's Browser window
 * page data back to a fresh start tab, drop browser-related activity entries
 * and push the reset state to live viewers. The Electron shell also clears
 * the persist:nova-web partition (cookies, storage, cache) over IPC.
 */
export function clearBrowserData() {
  const result = { bots: 0, windowsReset: 0, activityRemoved: 0 };
  let ids = [];
  try {
    ids = fs
      .readdirSync(COMPUTERS_DIR, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /^[\w-]{1,80}$/.test(e.name))
      .map((e) => e.name);
  } catch {
    return result;
  }
  for (const id of ids) {
    result.bots++;
    const desktopPath = desktopFile(id);
    if (fs.existsSync(desktopPath)) {
      try {
        const d = readDesktop(id);
        let touched = false;
        for (const w of d.windows || []) {
          if (w.app !== 'browser') continue;
          w.data = { url: '', title: 'Browser', text: '', loading: false };
          w.title = 'Browser';
          result.windowsReset++;
          touched = true;
        }
        if (touched) {
          touch(d);
          writeDesktop(id, d);
          pushState(id, d);
        }
      } catch {
        /* skip unreadable bot desktop */
      }
    }
    const actPath = activityFile(id);
    const all = readList(actPath);
    if (all.length) {
      const kept = all.filter((item) => {
        const title = String(item?.title || '');
        const isBrowser =
          Boolean(item?.meta?.url) ||
          /^(Visited|Browsed|Opened Browser)\b/i.test(title) ||
          /\bBrowser\b/.test(title) && /visitor|visited|opened/i.test(title);
        return !isBrowser;
      });
      if (kept.length !== all.length) {
        result.activityRemoved += all.length - kept.length;
        try {
          writeJson(actPath, kept);
        } catch {
          /* ignore */
        }
      }
    }
  }
  return result;
}

export const COMPUTER_ACTIONS = ['open_app', 'type', 'terminal', 'browse', 'screenshot', 'sleep'];

function browserControlError(settings) {
  return settings && settings.browserControl === false
    ? 'Browser control is turned off in Settings → Browser. The user can re-enable it there.'
    : '';
}

export async function runComputerTool(args = {}, { bot, settings } = {}) {
  if (!bot?.id) return 'error: no bot for this computer';
  const action = String(args.action || '').toLowerCase();
  try {
    switch (action) {
      case 'open_app': {
        const app = String(args.app || '').toLowerCase();
        if (!APP_IDS.includes(app)) {
          return `error: unknown app. Choose one of: ${APP_IDS.join(', ')}`;
        }
        if (app === 'browser') {
          const denied = browserControlError(settings);
          if (denied) return `error: ${denied}`;
          if (typeof args.url === 'string' && args.url.trim()) {
            let normalized = '';
            try {
              normalized = normalizeBrowseInput(args.url);
            } catch (err) {
              return `error: ${err?.message || String(err)}`;
            }
            const policy = checkBrowseAllowed(normalized);
            if (!policy.allowed) return `error: ${blockedSiteMessage(policy.host)}`;
          }
        }
        wakeComputer(bot.id, { by: 'bot' });
        const win = openApp(bot.id, app, { url: args.url, path: args.path, query: args.query }, { by: 'bot' });
        return `opened ${APP_TITLES[app]} on ${bot.name}'s computer (window "${win.title}")`;
      }
      case 'type': {
        const text = String(args.text ?? '');
        if (!text) return 'error: nothing to type';
        wakeComputer(bot.id, { by: 'bot' });
        const win = openApp(bot.id, 'notes', {}, { by: 'bot' });
        const rel = win.data?.path || 'Desktop/notes.txt';
        const file = workspaceNotePath(bot.id, rel);
        const prev = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
        const next = (prev && !prev.endsWith('\n') ? prev + '\n' : prev) + text + '\n';
        writeWorkspaceFile(bot.id, rel, next, { by: 'poll' });
        const d = readDesktop(bot.id);
        const w = d.windows.find((x) => x.id === win.id);
        if (w) {
          w.data = { ...(w.data || {}), path: rel, content: next.slice(0, MAX_FILE_BYTES) };
          w.title = `Notes — ${rel.split('/').pop()}`;
          w.z = ++d.zTop;
          d.activeApp = 'notes';
          touch(d);
          writeDesktop(bot.id, d);
        }
        recordActivity(bot.id, {
          type: 'computer',
          title: 'Typed in Notes',
          detail: plainOneLine(text, 120),
        });
        pushState(bot.id, d);
        return `typed into ${rel} on ${bot.name}'s computer`;
      }
      case 'terminal': {
        const command = String(args.command ?? '').trim();
        if (!command) return 'error: command required';
        wakeComputer(bot.id, { by: 'bot' });
        const res = await runTerminal(bot.id, command, { by: 'bot' });
        return truncate(`exit ${res.code}\n${res.output}`, 6000);
      }
      case 'browse': {
        const denied = browserControlError(settings);
        if (denied) return `error: ${denied}`;
        const url = String(args.url ?? '').trim();
        if (!url) return 'error: url required';
        wakeComputer(bot.id, { by: 'bot' });
        const res = await browseUrl(bot.id, url, { by: 'bot' });
        return truncate(`title: ${res.title}\nurl: ${res.url}${res.error ? `\nerror: ${res.error}` : ''}\n\n${res.text}`, 6000);
      }
      case 'screenshot': {
        const item = takeScreenshot(bot.id, {
          title: args.title,
          by: 'bot',
          getBot: () => bot,
        });
        return `saved screenshot to Library: "${item.title}" (${item.id})`;
      }
      case 'sleep': {
        sleepComputer(bot.id, { by: 'bot' });
        return `${bot.name}'s computer is now asleep`;
      }
      default:
        return `error: unknown computer action "${action}". Use one of: ${COMPUTER_ACTIONS.join(', ')}`;
    }
  } catch (err) {
    return `error: ${err?.message ?? String(err)}`;
  }
}

function plainOneLine(text, max = 120) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}
