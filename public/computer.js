/* Nova — a bot's personal computer (live desktop embedded in the app). */

const q = new URLSearchParams(location.search);
const botId = q.get('bot') || '';
const embed = q.get('embed') === '1';
const botName = q.get('name') || 'Bot';

const viewportEl = document.getElementById('viewport');
const screenEl = document.getElementById('screen');
const wallEl = document.getElementById('wall');
const windowsEl = document.getElementById('windows');
const webLayerEl = document.getElementById('webLayer');
const taskbarEl = document.getElementById('taskbar');
const startMenuEl = document.getElementById('startMenu');
const sleepEl = document.getElementById('sleep');
const sleepTitleEl = document.getElementById('sleepTitle');

/* A real Chromium <webview> powers the Browser app in the full viewer
   (Electron with webviewTag). Inside the app the viewer is an iframe, and
   Electron only registers <webview> in the top-level frame, so the real
   webviews are hosted by the app window (window.parent.NovaWebHost) and
   overlaid on this iframe. Opened standalone, this page hosts them itself.
   Without any live backend (panel thumbnail, plain browsers) the browser
   falls back to the server-fetched text page. */
function parentWebHost() {
  if (embed) return null;
  try {
    if (window.parent !== window && window.parent.NovaWebHost?.live) return window.parent.NovaWebHost;
  } catch {
    /* cross-origin parent */
  }
  return null;
}
const remoteHost = parentWebHost();
const localLive = (() => {
  if (embed || remoteHost) return false;
  try {
    return typeof document.createElement('webview').loadURL === 'function';
  } catch {
    return false;
  }
})();
const embedCapable = !!(remoteHost || localLive);
const embeddedViewer = !embed && window.parent !== window;
const startPageUrl = `${location.origin}/browser-start.html`;

/* Narrow desktop bridge exposed by Electron's preload in the top window.
   Inside the embedded viewer iframe, read it from the same-origin parent. */
function findDesktopBridge() {
  try {
    if (window.NovaDesktop?.isDesktop) return window.NovaDesktop;
    if (window.parent && window.parent !== window && window.parent.NovaDesktop?.isDesktop) {
      return window.parent.NovaDesktop;
    }
  } catch {
    /* cross-origin parent */
  }
  return null;
}
const desktop = findDesktopBridge();

/* Browser settings from Settings → Browser (engine, home page, control). */
let browserCfg = { control: true, engine: 'builtin', homePage: '', approval: 'always' };
let browserCfgAt = 0;

function browserEngine() {
  return browserCfg.engine === 'chrome' ? 'chrome' : 'builtin';
}

function homeUrl() {
  const home = String(browserCfg.homePage || '').trim();
  return /^https?:\/\//i.test(home) ? home : startPageUrl;
}

function liveBrowser() {
  return embedCapable && browserEngine() === 'builtin';
}

async function refreshBrowserConfig(force = false) {
  if (!force && Date.now() - browserCfgAt < 1500) return browserCfg;
  try {
    const res = await fetch('/api/browser/config', { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      const next = {
        control: data.control !== false,
        engine: data.engine === 'chrome' ? 'chrome' : 'builtin',
        homePage:
          typeof data.homePage === 'string' && /^https?:\/\//i.test(data.homePage) ? data.homePage : '',
        approval: data.approval === 'ask' ? 'ask' : 'always',
      };
      const changed = JSON.stringify(next) !== JSON.stringify(browserCfg);
      browserCfg = next;
      browserCfgAt = Date.now();
      if (changed && state) render();
    }
  } catch {
    /* keep defaults: built-in browser, start page */
  }
  return browserCfg;
}

/* Address-bar input → real URL. Bare domains/localhost pass through, anything
   else becomes a Google search. Mirrors normalizeBrowseInput on the server. */
function normalizeBrowseInput(raw) {
  const input = String(raw ?? '').trim();
  if (!input) return '';
  if (/^https?:\/\//i.test(input)) return input;
  if (/^(javascript|data|file|about|blob|vbscript|view-source|chrome|devtools):/i.test(input)) return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) return '';
  const hostPort = /^(localhost|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d{1,5})?(?:[/?#].*)?$/i;
  if (!/\s/.test(input) && hostPort.test(input)) return `https://${input}`;
  return `https://www.google.com/search?q=${encodeURIComponent(input)}`;
}

function isStartUrl(u) {
  if (!u) return true;
  const s = String(u);
  if (s === startPageUrl || s.startsWith(startPageUrl)) return true;
  const home = String(browserCfg.homePage || '').trim();
  return !!home && canonUrl(s) === canonUrl(home);
}

function canonUrl(u) {
  const s = String(u || '').trim();
  if (!s) return 'start:';
  try {
    return new URL(s).href.replace(/\/+$/, '') || 'start:';
  } catch {
    return s;
  }
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);

const ICONS = {
  grid: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/></svg>',
  files: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>',
  terminal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M7 9.5l3 2.7-3 2.7"/><path d="M12.5 15h4.5"/></svg>',
  browser: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.9 5.2 3.9 8.5s-1.3 6.1-3.9 8.5c-2.6-2.4-3.9-5.2-3.9-8.5s1.3-6.1 3.9-8.5z"/></svg>',
  notes: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19.5h3.6L19 9.1a2 2 0 0 0-2.8-2.8L5.8 16.7V19.5z"/><path d="M14.8 7.8l2.8 2.8"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h8M17 7h3M4 17h3M11 17h9"/><circle cx="14.5" cy="7" r="2.2"/><circle cx="8.5" cy="17" r="2.2"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg>',
  fwd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg>',
  reload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4.2h-4.2"/></svg>',
};

const APPS = [
  { id: 'files', name: 'Files', glyph: '🗂' },
  { id: 'terminal', name: 'Terminal', glyph: '>_' },
  { id: 'browser', name: 'Browser', glyph: '🌐' },
  { id: 'notes', name: 'Notes', glyph: '✎' },
  { id: 'settings', name: 'Settings', glyph: '⚙' },
];
const APP_BY_ID = Object.fromEntries(APPS.map((a) => [a.id, a]));
const WALLPAPERS = [
  ['flow', 'Flow'],
  ['dusk', 'Dusk'],
  ['aurora', 'Aurora'],
  ['ocean', 'Ocean'],
  ['ember', 'Ember'],
  ['forest', 'Forest'],
];

let state = null;
let scale = 1;
let topWinId = null;
let wakePending = false;

const drafts = { term: '', notes: {} }; // notes[winId] = { content, dirty, path }
const noteTimers = {};
const previews = {}; // files previews by winId
const filesData = {}; // winId -> { path, entries, error, fetchedAt }
const filesLoading = new Set();
const webviews = new Map(); // winId -> live browser entry
const chromeOpened = new Map(); // winId -> last URL handed to system Chrome
const browNotices = {}; // winId -> inline browser notice
let browDraft = null; // { winId, value } while the user is editing the address bar

function setBrowNotice(winId, text) {
  if (text) browNotices[winId] = String(text);
  else delete browNotices[winId];
  if (state) render();
}

/** Open a URL in system Chrome (or the default browser). Never called by bots. */
async function openExternalBrowser(rawUrl, { blank = false } = {}) {
  const target = String(rawUrl ?? '').trim();
  if (!/^https?:\/\//i.test(target) && !(blank && !target)) {
    return { ok: false, error: 'Enter a web address like example.com first.' };
  }
  if (desktop?.openChrome) {
    try {
      const res = await desktop.openChrome(target);
      return res?.ok
        ? { ok: true, engine: res.engine || 'chrome' }
        : { ok: false, error: res?.error || 'Could not open Chrome.' };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }
  if (!target) return { ok: false, error: 'Enter a web address like example.com first.' };
  try {
    window.open(target, '_blank', 'noopener');
    return { ok: true, engine: 'default' };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

async function post(name, body) {
  const res = await fetch(`/api/bots/${botId}/computer/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  if (data.computer) {
    state = data.computer;
    render();
  }
  return data;
}

function canInteract() {
  return !embed && state?.controller === 'user';
}

/* ------------------------------------------------------------------ */
/* Layout / scaling                                                    */
/* ------------------------------------------------------------------ */

function fit() {
  const w = viewportEl.clientWidth;
  const h = viewportEl.clientHeight;
  if (!w || !h) return;
  scale = Math.min(w / 1280, h / 720);
  const x = Math.round((w - 1280 * scale) / 2);
  const y = Math.round((h - 720 * scale) / 2);
  screenEl.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
}
new ResizeObserver(() => {
  fit();
  syncWebviews();
}).observe(viewportEl);

/* ------------------------------------------------------------------ */
/* Clock                                                               */
/* ------------------------------------------------------------------ */

function updateClock() {
  const el = document.getElementById('clock');
  if (!el) return;
  const d = new Date();
  const wd = d.toLocaleDateString(undefined, { weekday: 'short' });
  const mo = d.toLocaleDateString(undefined, { month: 'short' });
  const t = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  el.textContent = `${wd} ${mo} ${d.getDate()} ${t}`;
}
setInterval(updateClock, 10_000);

/* ------------------------------------------------------------------ */
/* Focus preservation across re-renders                                */
/* ------------------------------------------------------------------ */

function captureFocus() {
  const a = document.activeElement;
  if (!a || !a.getAttribute) return null;
  const key = a.getAttribute('data-focus');
  if (!key) return null;
  let start = null;
  let end = null;
  try {
    start = a.selectionStart;
    end = a.selectionEnd;
  } catch {
    /* not a text field */
  }
  return { key, start, end };
}

function restoreFocus(f) {
  if (!f) return;
  const el = windowsEl.querySelector(`[data-focus="${CSS.escape(f.key)}"]`);
  if (!el) return;
  el.focus({ preventScroll: true });
  try {
    if (f.start != null) el.setSelectionRange(f.start, f.end ?? f.start);
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function render() {
  if (!state) return;
  const interactive = canInteract();
  const cls = [];
  if (state.power !== 'awake') cls.push('asleep');
  if (interactive) cls.push('interactive');
  if (state.controller === 'user') cls.push('control');
  if (embed) cls.push('embed');
  if (embeddedViewer) cls.push('embedded');
  screenEl.className = cls.join(' ');
  wallEl.className = `wall wall-${state.wallpaper || 'flow'}`;

  const focus = captureFocus();
  renderWindows(interactive);
  syncWebviews();
  renderTaskbar(interactive);

  sleepTitleEl.textContent = embed ? 'Asleep' : `${botName}’s computer is asleep`;
  document.getElementById('sleepHint').textContent = 'Click to wake this computer';
  restoreFocus(focus);
  if (!interactive) startMenuEl.classList.add('hidden');
}

function winGeometry(w) {
  const x = Math.max(-150, Math.min(1210, Number.isFinite(w.x) ? w.x : 90));
  const y = Math.max(6, Math.min(660, Number.isFinite(w.y) ? w.y : 60));
  const wd = Math.max(290, Math.min(1260, Number.isFinite(w.w) ? w.w : 560));
  const ht = Math.max(190, Math.min(720 - 46 - y - 4, Number.isFinite(w.h) ? w.h : 420));
  return { x, y, w: wd, h: ht };
}

function winBarHtml(w) {
  return `<div class="win-bar" data-win-bar="${esc(w.id)}">
    <span class="win-ic">${ICONS[w.app] || ''}</span>
    <span class="win-title">${esc(w.title || APP_BY_ID[w.app]?.name || w.app)}</span>
    <button class="win-close" type="button" data-win-close="${esc(w.id)}" title="Close" tabindex="-1">×</button>
  </div>`;
}

function winBodyHtml(w, interactive) {
  const d = w.data || {};
  if (w.app === 'terminal') {
    const lines = (d.lines || [])
      .map((l) => `<span class="tl ${esc(l.kind || 'out')}">${esc(l.text ?? '')}</span>`)
      .join('');
    return `<div class="win-body">
      <div class="term" data-term-win="${esc(w.id)}">${lines || '<span class="tl info">Terminal ready.</span>'}</div>
      ${
        interactive
          ? `<form class="term-form" data-term-form="${esc(w.id)}" autocomplete="off">
              <span class="ps">you@nova:~$</span>
              <input data-focus="term" type="text" spellcheck="false" autocomplete="off" value="${esc(drafts.term)}" aria-label="Terminal command" />
            </form>`
          : ''
      }
    </div>`;
  }
  if (w.app === 'browser') {
    const loading = !!d.loading;
    const entry = webviews.get(w.id);
    const chromeMode = browserEngine() === 'chrome';
    const startHere = isStartUrl(d.url);
    const addr = browDraft && browDraft.winId === w.id ? browDraft.value : startHere ? '' : d.url || '';
    const notice = browNotices[w.id] || '';
    return `<div class="win-body">
      <div class="brow-bar">
        <div class="brow-nav">
          <button class="brow-icbtn" type="button" data-brow-back="${esc(w.id)}" title="Back" aria-label="Back" tabindex="-1" ${entry?.canBack ? '' : 'disabled'}>${ICONS.back}</button>
          <button class="brow-icbtn" type="button" data-brow-fwd="${esc(w.id)}" title="Forward" aria-label="Forward" tabindex="-1" ${entry?.canFwd ? '' : 'disabled'}>${ICONS.fwd}</button>
          <button class="brow-icbtn" type="button" data-brow-reload="${esc(w.id)}" title="Reload" aria-label="Reload" tabindex="-1">${ICONS.reload}</button>
        </div>
        <input class="brow-url${loading ? ' loading' : ''}" data-focus="brow" data-brow-win="${esc(w.id)}" type="text" spellcheck="false" placeholder="Search or type a URL" value="${esc(addr)}" ${interactive ? '' : 'readonly'} aria-label="Address" />
        ${interactive ? `<button class="brow-go" type="button" data-brow-go="${esc(w.id)}">Go</button>` : ''}
      </div>
      ${notice ? `<div class="brow-notice" role="alert">${esc(notice)}</div>` : ''}
      <div class="brow-page${!chromeMode && liveBrowser() ? ' live' : ''}">
        <h3>${esc(loading ? 'Loading…' : d.title || (chromeMode ? 'Google Chrome' : 'Browser'))}</h3>
        <div class="host">${esc(d.url || (chromeMode ? browserCfg.homePage || 'New tab' : ''))}</div>
        <p>${esc(d.text || (chromeMode ? 'Browser pages open in system Google Chrome.' : 'Type a web address above and press Enter.'))}</p>
        ${chromeMode ? `<button type="button" class="brow-open-chrome" data-brow-external="${esc(w.id)}">Open in Chrome</button>` : ''}
      </div>
    </div>`;
  }
  if (w.app === 'files') {
    return `<div class="win-body"><div class="files" data-files-win="${esc(w.id)}"><div class="files-head"><span class="files-crumb">Loading…</span></div></div></div>`;
  }
  if (w.app === 'notes') {
    const winId = w.id;
    const draft = drafts.notes[winId];
    const path = draft?.path || d.path || 'Desktop/notes.txt';
    let content;
    if (draft?.dirty) content = draft.content;
    else {
      content = d.content ?? '';
      delete drafts.notes[winId];
    }
    return `<div class="win-body">
      <textarea class="notes" data-focus="note:${esc(winId)}" data-note-win="${esc(winId)}" data-note-path="${esc(path)}" spellcheck="false" ${interactive ? '' : 'readonly'} aria-label="Note">${esc(content)}</textarea>
      <div class="notes-bar"><span>${esc(path)}</span>${interactive ? `<button class="notes-save" type="button" data-note-save="${esc(winId)}">Save</button>` : '<span>read only</span>'}</div>
    </div>`;
  }
  if (w.app === 'settings') {
    const cur = state?.wallpaper || 'flow';
    return `<div class="win-body"><div class="set-body">
      <div class="set-h">Wallpaper</div>
      <div class="wall-grid">
        ${WALLPAPERS.map(
          ([id, label]) =>
            `<div class="wall-tile wall-${id} ${id === cur ? 'sel' : ''}" data-wall-pick="${id}" title="${label}"><span>${label}</span></div>`,
        ).join('')}
      </div>
      <div class="set-h">Power</div>
      <button class="set-btn" type="button" data-sleep-btn="1">Put computer to sleep</button>
    </div></div>`;
  }
  return `<div class="win-body"><div class="set-body"><p style="color:#8b909a;font-size:12px">Unknown app.</p></div></div>`;
}

function renderWindows(interactive) {
  const wins = (state.windows || []).slice().sort((a, b) => (a.z || 0) - (b.z || 0));
  topWinId = wins.at(-1)?.id || null;
  windowsEl.innerHTML = wins
    .map((w) => {
      const g = winGeometry(w);
      return `<div class="win" data-win="${esc(w.id)}" data-app="${esc(w.app)}" style="left:${g.x}px;top:${g.y}px;width:${g.w}px;height:${g.h}px;z-index:${w.z || 1}">
        ${winBarHtml(w)}
        ${winBodyHtml(w, interactive)}
      </div>`;
    })
    .join('');

  for (const w of wins) {
    if (w.app === 'terminal') {
      const term = windowsEl.querySelector(`[data-term-win="${CSS.escape(w.id)}"]`);
      if (term) term.scrollTop = term.scrollHeight;
    }
    if (w.app === 'files') paintFiles(w.id, true);
  }
}

/* ------------------------------------------------------------------ */
/* Live browser (<webview> layer over the Browser window's page area)  */
/* ------------------------------------------------------------------ */

function browInput(winId) {
  return windowsEl.querySelector(`[data-brow-win="${CSS.escape(winId)}"]`);
}

function paintBrowAddress(entry) {
  const input = browInput(entry.winId);
  if (!input) return;
  input.classList.toggle('loading', !!entry.loading);
  const editing = document.activeElement === input || (browDraft && browDraft.winId === entry.winId);
  if (!editing) input.value = isStartUrl(entry.currentUrl) ? '' : entry.currentUrl || '';
}

function refreshNavButtons(entry) {
  if (entry.remote) {
    const st = remoteHost?.navState(entry.winId) || {};
    entry.canBack = !!st.back;
    entry.canFwd = !!st.fwd;
  } else {
    try {
      entry.canBack = typeof entry.el.canGoBack === 'function' ? !!entry.el.canGoBack() : false;
      entry.canFwd = typeof entry.el.canGoForward === 'function' ? !!entry.el.canGoForward() : false;
    } catch {
      entry.canBack = false;
      entry.canFwd = false;
    }
  }
  const back = windowsEl.querySelector(`[data-brow-back="${CSS.escape(entry.winId)}"]`);
  const fwd = windowsEl.querySelector(`[data-brow-fwd="${CSS.escape(entry.winId)}"]`);
  if (back) back.disabled = !entry.canBack;
  if (fwd) fwd.disabled = !entry.canFwd;
}

function syncPayload(entry) {
  const onStart = isStartUrl(entry.currentUrl);
  const url = onStart ? '' : entry.currentUrl || '';
  let title = onStart ? 'New Tab' : entry.title || '';
  if (!onStart && !title) {
    try {
      title = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      title = 'Page';
    }
  }
  return { url, title, loading: !!entry.loading };
}

function scheduleServerSync(entry, delay = 80) {
  clearTimeout(entry.syncTimer);
  entry.syncTimer = setTimeout(() => sendServerSync(entry), delay);
}

async function sendServerSync(entry) {
  if (!webviews.has(entry.winId)) return;
  if (entry.syncing) {
    entry.syncAgain = true;
    return;
  }
  const payload = syncPayload(entry);
  const key = JSON.stringify(payload);
  if (key === entry.sent) return;
  entry.syncing = true;
  entry.sent = key;
  try {
    const res = await fetch(`/api/bots/${encodeURIComponent(botId)}/computer/browser-state`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ windowId: entry.winId, ...payload }),
    });
    if (!res.ok) entry.sent = '';
  } catch {
    entry.sent = '';
  }
  entry.syncing = false;
  if (entry.syncAgain) {
    entry.syncAgain = false;
    sendServerSync(entry);
  }
}

function navCommand(entry, action, arg) {
  if (!entry) return;
  try {
    let p;
    if (entry.remote) remoteHost?.nav(entry.winId, action, arg);
    else if (action === 'load') p = entry.el.loadURL(String(arg || ''));
    else if (action === 'back') p = entry.el.goBack();
    else if (action === 'forward') p = entry.el.goForward();
    else if (action === 'reload') p = entry.el.reload();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    /* ignore */
  }
}

function webLoadNow(entry, url) {
  if (entry.remote) {
    remoteHost?.nav(entry.winId, 'load', url);
    return;
  }
  try {
    const p = entry.el.loadURL(url);
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch {
    entry.pendingUrl = url;
  }
}

function webLoad(entry, url) {
  entry.loading = true;
  entry.loadingTarget = canonUrl(url);
  entry.currentUrl = url;
  entry.title = '';
  paintBrowAddress(entry);
  if (entry.ready) webLoadNow(entry, url);
  else entry.pendingUrl = url;
}

const WEB_EVENTS = [
  'dom-ready',
  'did-start-loading',
  'did-stop-loading',
  'did-navigate',
  'did-navigate-in-page',
  'page-title-updated',
  'did-fail-load',
];

/* Shared by the local <webview> listeners and for remote events relayed from
   the app window's host (window.__novaWebEvent). */
function applyWebEvent(entry, type, e = {}) {
  if (type === 'dom-ready') {
    entry.ready = true;
    const want = entry.pendingUrl;
    entry.pendingUrl = null;
    if (want) webLoadNow(entry, want);
    refreshNavButtons(entry);
  } else if (type === 'did-start-loading') {
    entry.loading = true;
    paintBrowAddress(entry);
  } else if (type === 'did-stop-loading') {
    entry.loading = false;
    paintBrowAddress(entry);
    refreshNavButtons(entry);
    scheduleServerSync(entry, 0);
    // catch up if the bot navigated while this page was busy loading
    syncWebviews();
  } else if (type === 'did-navigate') {
    entry.currentUrl = e.url || '';
    entry.loadingTarget = '';
    paintBrowAddress(entry);
    refreshNavButtons(entry);
    scheduleServerSync(entry, 60);
  } else if (type === 'did-navigate-in-page') {
    if (e.isMainFrame === false) return;
    entry.currentUrl = e.url || entry.currentUrl;
    entry.loadingTarget = '';
    paintBrowAddress(entry);
    refreshNavButtons(entry);
    scheduleServerSync(entry, 60);
  } else if (type === 'page-title-updated') {
    const raw = String(e.title || '').replace(/\s+/g, ' ').trim();
    entry.title = isStartUrl(entry.currentUrl) ? '' : raw.slice(0, 120);
    scheduleServerSync(entry, 90);
  } else if (type === 'did-fail-load') {
    if (e.errorCode === -3) return; // aborted: replaced by another navigation
    entry.loading = false;
    if (e.isMainFrame !== false && e.validatedURL) {
      entry.currentUrl = e.validatedURL;
      entry.title = '';
    }
    entry.loadingTarget = '';
    paintBrowAddress(entry);
    refreshNavButtons(entry);
    scheduleServerSync(entry, 60);
  }
}

window.__novaWebEvent = (evt) => {
  const entry = evt && webviews.get(evt.winId);
  if (entry) applyWebEvent(entry, evt.type, evt);
};

function wireWebview(entry) {
  const el = entry.el;
  for (const type of WEB_EVENTS) {
    el.addEventListener(type, (e) => {
      applyWebEvent(entry, type, {
        url: e.url,
        title: e.title,
        errorCode: e.errorCode,
        isMainFrame: e.isMainFrame,
        validatedURL: e.validatedURL,
      });
    });
  }
}

function createWebview(winId, initialSrc) {
  const entry = {
    winId,
    el: null,
    remote: !!remoteHost,
    ready: false,
    loading: true,
    loadingTarget: canonUrl(initialSrc),
    currentUrl: initialSrc,
    title: '',
    canBack: false,
    canFwd: false,
    pendingUrl: null,
    serverUrl: initialSrc,
    serverNav: null,
    sent: '',
    syncTimer: null,
    syncing: false,
    syncAgain: false,
    baseLeft: NaN,
    baseTop: NaN,
  };
  webviews.set(winId, entry);
  if (entry.remote) {
    remoteHost.ensure(winId, initialSrc);
    return entry;
  }
  const el = document.createElement('webview');
  el.className = 'brow-web';
  el.setAttribute('data-web-win', winId);
  el.setAttribute('partition', 'persist:nova-web');
  el.setAttribute('webpreferences', 'contextIsolation=yes,sandbox=yes,nodeIntegration=no');
  el.setAttribute('src', initialSrc);
  entry.el = el;
  wireWebview(entry);
  webLayerEl.appendChild(el);
  return entry;
}

/* With a remote host, the real webviews float above the whole viewer iframe,
   so a browser window must not be covered by a higher-z window from this
   page. Returns true when another window with a higher z overlaps the page. */
function pageOccluded(w, page) {
  if (!page) return false;
  const pr = page.getBoundingClientRect();
  if (pr.width < 2 || pr.height < 2) return true;
  const z = w.z || 1;
  for (const other of state?.windows || []) {
    if (other.id === w.id || (other.z || 1) <= z) continue;
    const el = windowsEl.querySelector(`.win[data-win="${CSS.escape(other.id)}"]`);
    if (!el) continue;
    const or = el.getBoundingClientRect();
    if (or.left < pr.right - 1 && or.right > pr.left + 1 && or.top < pr.bottom - 1 && or.bottom > pr.top + 1) {
      return true;
    }
  }
  return false;
}

/* Called after every render: creates/positions the live webviews, hides them
   while asleep, and navigates them when the server-side window URL changed
   (e.g. the bot browsed somewhere). */
/* Layout payload for the top-level webview host. Coordinates are in this
   iframe's viewport pixels; the host adds the iframe offset. A browser page
   covered by a higher-z window is left out (its text fallback shows instead)
   because remote webviews sit above the whole iframe. */
function remoteLayoutPayload() {
  const awake = state?.power === 'awake';
  const interactive = canInteract();
  const list = [];
  for (const w of (state?.windows || []).filter((x) => x.app === 'browser')) {
    const winEl = windowsEl.querySelector(`.win[data-win="${CSS.escape(w.id)}"]`);
    const page = winEl?.querySelector('.brow-page');
    if (!page) continue;
    if (!awake || pageOccluded(w, page)) {
      page.classList.remove('live');
      continue;
    }
    page.classList.add('live');
    const pr = page.getBoundingClientRect();
    if (pr.width < 2 || pr.height < 2) continue;
    list.push({ id: w.id, left: pr.left, top: pr.top, width: pr.width, height: pr.height, z: w.z || 1 });
  }
  return { awake, interactive, windows: list };
}

function pushRemoteLayout() {
  if (!remoteHost) return;
  remoteHost.layout(remoteLayoutPayload());
}

function clearWebviewEntries() {
  for (const [winId, entry] of [...webviews]) {
    clearTimeout(entry.syncTimer);
    if (entry.remote) remoteHost?.remove(winId);
    else {
      try {
        entry.el.remove();
      } catch {
        /* ignore */
      }
    }
    webviews.delete(winId);
  }
}

/* Chrome engine: each browser window hands its URL (or the home page / a
   new tab) to system Chrome once, then follows server-side URL changes. */
function syncChromeWindows() {
  if (webviews.size) clearWebviewEntries();
  const wins = (state?.windows || []).filter((w) => w.app === 'browser');
  const alive = new Set(wins.map((w) => w.id));
  for (const winId of [...chromeOpened.keys()]) {
    if (!alive.has(winId)) chromeOpened.delete(winId);
  }
  if (remoteHost) {
    remoteHost.layout({ awake: state?.power === 'awake', interactive: canInteract(), windows: [] });
  }
  if (!state || state.power !== 'awake') return;
  const home = String(browserCfg.homePage || '').trim();
  const hasHome = /^https?:\/\//i.test(home);
  for (const w of wins) {
    const rawUrl = String(w.data?.url || '').trim();
    const explicit = /^https?:\/\//i.test(rawUrl);
    const target = explicit ? rawUrl : hasHome ? home : '';
    const key = target ? `url:${canonUrl(target)}` : 'newtab';
    if (chromeOpened.get(w.id) === key) continue;
    chromeOpened.set(w.id, key);
    if (target) {
      openExternalBrowser(target).then((res) => {
        if (!res.ok && chromeOpened.get(w.id) === key) chromeOpened.delete(w.id);
      });
    } else if (desktop?.openChrome) {
      desktop
        .openChrome('')
        .then((res) => {
          if (!res?.ok && chromeOpened.get(w.id) === key) chromeOpened.delete(w.id);
        })
        .catch(() => {
          if (chromeOpened.get(w.id) === key) chromeOpened.delete(w.id);
        });
    }
  }
}

function syncWebviews() {
  if (browserEngine() === 'chrome') {
    syncChromeWindows();
    return;
  }
  if (!liveBrowser()) return;
  const wins = (state?.windows || []).filter((w) => w.app === 'browser');
  const alive = new Set(wins.map((w) => w.id));
  for (const [winId, entry] of [...webviews]) {
    if (!alive.has(winId)) {
      clearTimeout(entry.syncTimer);
      if (entry.remote) remoteHost?.remove(winId);
      else {
        try {
          entry.el.remove();
        } catch {
          /* ignore */
        }
      }
      webviews.delete(winId);
    }
  }
  if (!wins.length) {
    if (remoteHost) remoteHost.layout({ awake: state?.power === 'awake', interactive: canInteract(), windows: [] });
    return;
  }
  const awake = state.power === 'awake';
  const interactive = canInteract();

  for (const w of wins) {
    const d = w.data || {};
    const rawUrl = String(d.url || '').trim();
    const wantUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : homeUrl();
    let entry = webviews.get(w.id);
    if (!entry) {
      entry = createWebview(w.id, wantUrl);
      const initUrl = isStartUrl(wantUrl) ? '' : wantUrl;
      entry.sent = JSON.stringify({ url: initUrl, title: isStartUrl(wantUrl) ? 'New Tab' : '', loading: true });
    }

    const winEl = windowsEl.querySelector(`.win[data-win="${CSS.escape(w.id)}"]`);
    const page = winEl?.querySelector('.brow-page');

    if (entry.remote) {
      if (page && awake) page.classList.add('live');
    } else {
      entry.el.style.display = awake ? 'flex' : 'none';
      if (!awake && document.activeElement === entry.el) {
        try {
          entry.el.blur();
        } catch {
          /* ignore */
        }
      }
      if (page) {
        page.classList.add('live');
        if (awake) {
          const sr = screenEl.getBoundingClientRect();
          const pr = page.getBoundingClientRect();
          entry.baseLeft = (pr.left - sr.left) / scale;
          entry.baseTop = (pr.top - sr.top) / scale;
          if (!drag || drag.id !== w.id) {
            entry.el.style.left = `${entry.baseLeft}px`;
            entry.el.style.top = `${entry.baseTop}px`;
          }
          entry.el.style.width = `${pr.width / scale}px`;
          entry.el.style.height = `${pr.height / scale}px`;
        }
      } else {
        const g = winGeometry(w);
        entry.baseLeft = g.x + 1;
        entry.baseTop = g.y + 78;
        if (!drag || drag.id !== w.id) {
          entry.el.style.left = `${entry.baseLeft}px`;
          entry.el.style.top = `${entry.baseTop}px`;
        }
        entry.el.style.width = `${g.w - 2}px`;
        entry.el.style.height = `${g.h - 79}px`;
      }
      entry.el.style.zIndex = String(w.z || 1);
    }

    // Only follow URLs the server tells us about (e.g. the bot browsed);
    // our own navigations reach the server later through browser-state sync.
    if (wantUrl !== entry.serverUrl) {
      entry.serverUrl = wantUrl;
      entry.serverNav = wantUrl;
    }
    if (awake && entry.serverNav && !entry.loading) {
      const next = entry.serverNav;
      entry.serverNav = null;
      if (canonUrl(next) !== canonUrl(entry.currentUrl || homeUrl())) webLoad(entry, next);
    }

    paintBrowAddress(entry);
    refreshNavButtons(entry);
  }

  if (remoteHost) {
    pushRemoteLayout();
    return;
  }

  if (!interactive) {
    for (const entry of webviews.values()) {
      if (document.activeElement === entry.el) {
        try {
          entry.el.blur();
        } catch {
          /* ignore */
        }
      }
    }
  }
}

function renderTaskbar(interactive) {
  const open = new Set((state.windows || []).map((w) => w.app));
  taskbarEl.innerHTML = `
    <div id="brandmark"><span class="bm-star">✦</span><span>${esc(botName)}’s computer</span></div>
    <button class="tb-btn" type="button" data-tb-open="__start" title="Apps" aria-label="Start">${ICONS.grid}</button>
    <div class="tb-sep"></div>
    ${APPS.map(
      (a) =>
        `<button class="tb-btn ${open.has(a.id) ? 'open' : ''} ${state.activeApp === a.id ? 'active' : ''}" type="button" data-tb-open="${a.id}" title="${esc(a.name)}" aria-label="${esc(a.name)}">${ICONS[a.id]}</button>`,
    ).join('')}
    <div id="clock"></div>`;
  updateClock();

  startMenuEl.innerHTML = `
    <div class="start-head">${esc(botName)}’s apps</div>
    ${APPS.map(
      (a) =>
        `<button class="start-item" type="button" data-tb-open="${a.id}"><span class="si-ic">${ICONS[a.id]}</span><span>${esc(a.name)}</span><em>open</em></button>`,
    ).join('')}`;
}

/* ------------------------------------------------------------------ */
/* Files app                                                           */
/* ------------------------------------------------------------------ */

function fmtSize(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
  return `${(v / 1024 / 1024).toFixed(1)} MB`;
}

function paintFiles(winId, fromRender = false) {
  const el = windowsEl.querySelector(`[data-files-win="${CSS.escape(winId)}"]`);
  const w = state?.windows?.find((x) => x.id === winId);
  if (!el || !w) return;
  const path = w.data?.path || '';
  const fd = filesData[winId];
  const stale = fd && Date.now() - (fd.fetchedAt || 0) > 2500;
  if (!fd || fd.path !== path) {
    el.innerHTML = `<div class="files-head"><span class="files-crumb">${esc(path || 'Home')}</span></div><div class="fe"><span class="fname" style="color:#7c818b">Loading…</span></div>`;
    if (!filesLoading.has(`${winId}|${path}`)) loadFiles(winId, path);
    else if (fromRender) {
      /* a fetch is in flight; it will repaint when done */
    }
    return;
  }
  if (stale && !filesLoading.has(`${winId}|${path}`)) loadFiles(winId, path);
  const pv = previews[winId];
  const entries = fd.entries || [];
  el.innerHTML = `
    <div class="files-head"><span class="files-crumb">${esc(path || 'Home')}</span><span>· ${entries.length} item${entries.length === 1 ? '' : 's'}</span></div>
    ${path ? `<div class="fe" data-files-up="${esc(winId)}"><span class="fic">↩</span><span class="fname">..</span></div>` : ''}
    ${
      fd.error
        ? `<div class="fe"><span class="fname" style="color:#e06c75">${esc(fd.error)}</span></div>`
        : entries.length
          ? entries
              .map(
                (en) =>
                  `<div class="fe" data-files-entry="${esc(winId)}" data-path="${esc(en.path)}" data-dir="${en.dir ? '1' : '0'}"><span class="fic">${en.dir ? '📁' : '📄'}</span><span class="fname">${esc(en.name)}</span><span class="fsize">${en.dir ? '' : esc(fmtSize(en.size))}</span></div>`,
              )
              .join('')
          : '<div class="fe"><span class="fname" style="color:#7c818b">This folder is empty</span></div>'
    }
    ${
      pv
        ? `<div class="files-preview">
            <div class="files-preview-head">
              <b>${esc(String(pv.path || '').split('/').pop())}</b>
              ${pv.path && /\.(txt|md|json|js|mjs|cjs|css|html|csv|log|yml|yaml)$/i.test(pv.path) ? `<button class="fe-open" type="button" data-open-note="${esc(winId)}" data-path="${esc(pv.path)}">Open in Notes</button>` : ''}
            </div>
            ${esc(pv.error || pv.content || '')}
          </div>`
        : ''
    }`;
}

async function loadFiles(winId, path) {
  const key = `${winId}|${path}`;
  if (filesLoading.has(key)) return;
  filesLoading.add(key);
  let next;
  try {
    const res = await fetch(`/api/bots/${botId}/computer/files?path=${encodeURIComponent(path)}`);
    const data = await res.json().catch(() => ({}));
    next = { path, entries: res.ok ? data.entries || [] : [], error: res.ok ? null : data.error || 'Could not open folder', fetchedAt: Date.now() };
  } catch (err) {
    next = { path, entries: [], error: err?.message || 'Could not open folder', fetchedAt: Date.now() };
  }
  filesLoading.delete(key);
  filesData[winId] = next;
  const w = state?.windows?.find((x) => x.id === winId);
  if (w && (w.data?.path || '') === path) paintFiles(winId, false);
}

/* ------------------------------------------------------------------ */
/* Notes + terminal helpers                                            */
/* ------------------------------------------------------------------ */

function saveNote(winId) {
  const d = drafts.notes[winId];
  if (!d || !d.dirty) return;
  d.dirty = false;
  const path = d.path || state?.windows?.find((w) => w.id === winId)?.data?.path || 'Desktop/notes.txt';
  post('file', { path, content: d.content })
    .then(() => {
      const w = state?.windows?.find((x) => x.id === winId);
      if (w) w.data = { ...(w.data || {}), path, content: d.content };
    })
    .catch(() => {
      d.dirty = true;
    });
}

async function runTerminalCommand(winId, command) {
  drafts.term = '';
  try {
    await post('terminal', { command });
  } catch (err) {
    const w = state?.windows?.find((x) => x.id === winId);
    if (w) {
      w.data = w.data || {};
      w.data.lines = [...(w.data.lines || []), { kind: 'info', text: `error: ${err?.message || err}` }];
      render();
    }
  }
}

async function navigateBrowser(winId, rawUrl) {
  const target = normalizeBrowseInput(rawUrl);
  if (!target) return;
  browDraft = null;
  try {
    browInput(winId)?.blur();
  } catch {
    /* ignore */
  }
  const w = state?.windows?.find((x) => x.id === winId);
  if (!w) return;
  delete browNotices[winId];
  if (browserEngine() === 'chrome') {
    const res = await openExternalBrowser(target);
    if (!res.ok) {
      setBrowNotice(winId, res.error || 'Could not open Chrome.');
      return;
    }
    chromeOpened.set(winId, `url:${canonUrl(target)}`);
    w.data = { ...(w.data || {}), url: target, title: 'Opened in Chrome', loading: false, text: 'Opened in Google Chrome.' };
    render();
    try {
      await fetch(`/api/bots/${encodeURIComponent(botId)}/computer/browser-state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ windowId: winId, url: target, title: '', loading: false }),
      });
    } catch {
      /* the local window already reflects the navigation */
    }
    return;
  }
  if (liveBrowser()) {
    const entry = webviews.get(winId);
    if (entry) {
      webLoad(entry, target);
      return;
    }
  }
  w.data = { ...(w.data || {}), url: target, title: 'Loading…', text: 'Loading…', loading: true };
  render();
  try {
    await post('browse', { url: target });
  } catch (err) {
    const cur = state?.windows?.find((x) => x.id === winId);
    if (cur) {
      cur.data = { ...(cur.data || {}), loading: false, title: 'Could not load page', text: String(err?.message || err) };
      render();
    }
  }
}

async function focusWin(winId) {
  if (!canInteract() || winId === topWinId) return;
  const w = state?.windows?.find((x) => x.id === winId);
  if (!w) return;
  topWinId = winId;
  const el = windowsEl.querySelector(`.win[data-win="${CSS.escape(winId)}"]`);
  if (el) el.style.zIndex = '400';
  const entry = webviews.get(winId);
  if (entry?.el) entry.el.style.zIndex = '400';
  try {
    await post('input', { type: 'focus', windowId: winId });
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Event wiring (delegated — nodes are replaced on each render)        */
/* ------------------------------------------------------------------ */

windowsEl.addEventListener('click', async (e) => {
  const t = e.target;
  const closeBtn = t.closest('[data-win-close]');
  if (closeBtn) {
    if (!canInteract()) return;
    try {
      await post('input', { type: 'close', windowId: closeBtn.dataset.winClose });
    } catch {
      /* ignore */
    }
    return;
  }
  if (!canInteract()) return;

  const saveBtn = t.closest('[data-note-save]');
  if (saveBtn) return saveNote(saveBtn.dataset.noteSave);

  const goBtn = t.closest('[data-brow-go]');
  if (goBtn) {
    const winId = goBtn.dataset.browGo;
    const input = windowsEl.querySelector(`[data-brow-win="${CSS.escape(winId)}"]`);
    return navigateBrowser(winId, input?.value || '');
  }

  const backBtn = t.closest('[data-brow-back]');
  if (backBtn) {
    const entry = webviews.get(backBtn.dataset.browBack);
    if (entry?.canBack) navCommand(entry, 'back');
    return;
  }
  const fwdBtn = t.closest('[data-brow-fwd]');
  if (fwdBtn) {
    const entry = webviews.get(fwdBtn.dataset.browFwd);
    if (entry?.canFwd) navCommand(entry, 'forward');
    return;
  }
  const reloadBtn = t.closest('[data-brow-reload]');
  if (reloadBtn) {
    const entry = webviews.get(reloadBtn.dataset.browReload);
    if (entry) navCommand(entry, 'reload');
    return;
  }
  const extBtn = t.closest('[data-brow-external]');
  if (extBtn) {
    const winId = extBtn.dataset.browExternal;
    const w = state?.windows?.find((x) => x.id === winId);
    const raw = String(w?.data?.url || '').trim();
    const hasHome = /^https?:\/\//i.test(browserCfg.homePage || '');
    const target = /^https?:\/\//i.test(raw) ? raw : hasHome ? browserCfg.homePage : '';
    openExternalBrowser(target, { blank: true }).then((res) => {
      if (!res.ok) {
        setBrowNotice(winId, res.error || 'Could not open Chrome.');
        return;
      }
      delete browNotices[winId];
      if (target) chromeOpened.set(winId, `url:${canonUrl(target)}`);
      if (state) render();
    });
    return;
  }

  const entry = t.closest('[data-files-entry]');
  if (entry) {
    const winId = entry.dataset.filesEntry;
    const path = entry.dataset.path;
    const w = state?.windows?.find((x) => x.id === winId);
    if (entry.dataset.dir === '1') {
      try {
        await post('input', { type: 'open', app: 'files', path });
      } catch {
        /* ignore */
      }
    } else {
      try {
        const res = await fetch(`/api/bots/${botId}/computer/file?path=${encodeURIComponent(path)}`);
        const data = await res.json().catch(() => ({}));
        previews[winId] = res.ok ? { path, content: data.content || '' } : { path, error: data.error || 'Could not open file' };
      } catch (err) {
        previews[winId] = { path, error: String(err?.message || err) };
      }
      if (w) paintFiles(winId, false);
    }
    return;
  }

  const up = t.closest('[data-files-up]');
  if (up) {
    const winId = up.dataset.filesUp;
    const w = state?.windows?.find((x) => x.id === winId);
    const cur = w?.data?.path || '';
    const parent = cur.split('/').slice(0, -1).join('/');
    try {
      await post('input', { type: 'open', app: 'files', path: parent });
    } catch {
      /* ignore */
    }
    return;
  }

  const openNote = t.closest('[data-open-note]');
  if (openNote) {
    try {
      await post('input', { type: 'open', app: 'notes', path: openNote.dataset.path });
    } catch {
      /* ignore */
    }
    return;
  }

  const wallPick = t.closest('[data-wall-pick]');
  if (wallPick) {
    try {
      await post('wallpaper', { wallpaper: wallPick.dataset.wallPick });
    } catch {
      /* ignore */
    }
    return;
  }

  if (t.closest('[data-sleep-btn]')) {
    try {
      await post('sleep', {});
    } catch {
      /* ignore */
    }
  }
});

windowsEl.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-term-form]');
  if (!form) return;
  e.preventDefault();
  if (!canInteract()) return;
  const input = form.querySelector('input');
  const cmd = input?.value.trim();
  if (!cmd) return;
  runTerminalCommand(form.dataset.termForm, cmd);
});

windowsEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('[data-brow-win]')) {
    e.preventDefault();
    if (canInteract()) navigateBrowser(e.target.dataset.browWin, e.target.value);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    const note = e.target.closest?.('.notes');
    if (note && canInteract()) {
      e.preventDefault();
      const winId = note.dataset.noteWin;
      const d = drafts.notes[winId];
      if (d) {
        d.content = note.value;
        d.dirty = true;
      }
      saveNote(winId);
    }
  }
});

windowsEl.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches?.('[data-focus="term"]')) {
    drafts.term = t.value;
    return;
  }
  if (t.matches?.('[data-brow-win]')) {
    browDraft = { winId: t.dataset.browWin, value: t.value };
    return;
  }
  if (t.matches?.('.notes')) {
    if (!canInteract()) return;
    const winId = t.dataset.noteWin;
    drafts.notes[winId] = { content: t.value, dirty: true, path: t.dataset.notePath };
    clearTimeout(noteTimers[winId]);
    noteTimers[winId] = setTimeout(() => saveNote(winId), 1100);
  }
});

windowsEl.addEventListener(
  'blur',
  (e) => {
    if (e.target.matches?.('.notes')) saveNote(e.target.dataset.noteWin);
    if (e.target.matches?.('[data-brow-win]') && browDraft && browDraft.winId === e.target.dataset.browWin) {
      // keep whatever was typed (the Go button click reads it after blur)
      browDraft = null;
    }
  },
  true,
);

/* dragging + focus */
let drag = null;
windowsEl.addEventListener('pointerdown', (e) => {
  if (!canInteract()) return;
  if (e.button !== 0) return;
  const winEl = e.target.closest('.win');
  if (!winEl) return;
  const winId = winEl.dataset.win;
  if (!e.target.closest('[data-win-close]')) focusWin(winId);
  const bar = e.target.closest('[data-win-bar]');
  if (!bar || e.target.closest('[data-win-close]')) return;
  const w = state?.windows?.find((x) => x.id === winId);
  if (!w) return;
  e.preventDefault();
  drag = {
    id: winId,
    bar,
    el: winEl,
    pointerId: e.pointerId,
    sx: e.clientX,
    sy: e.clientY,
    ox: winEl.offsetLeft,
    oy: winEl.offsetTop,
  };
  try {
    bar.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
});
windowsEl.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const dx = (e.clientX - drag.sx) / scale;
  const dy = (e.clientY - drag.sy) / scale;
  const wx = Math.max(-150, drag.ox + dx);
  const wy = Math.max(6, drag.oy + dy);
  drag.el.style.left = `${wx}px`;
  drag.el.style.top = `${wy}px`;
  const entry = webviews.get(drag.id);
  if (entry?.remote) {
    pushRemoteLayout();
  } else if (entry?.el && Number.isFinite(entry.baseLeft) && Number.isFinite(entry.baseTop)) {
    entry.el.style.left = `${wx + (entry.baseLeft - drag.ox)}px`;
    entry.el.style.top = `${wy + (entry.baseTop - drag.oy)}px`;
  }
});
async function endDrag(e) {
  if (!drag || e.pointerId !== drag.pointerId) return;
  const d = drag;
  drag = null;
  const dx = (e.clientX - d.sx) / scale;
  const dy = (e.clientY - d.sy) / scale;
  const x = Math.round(Math.max(-150, Math.min(1210, d.ox + dx)));
  const y = Math.round(Math.max(6, Math.min(660, d.oy + dy)));
  try {
    await post('input', { type: 'move', windowId: d.id, x, y });
  } catch {
    /* ignore */
  }
}
windowsEl.addEventListener('pointerup', endDrag);
windowsEl.addEventListener('pointercancel', () => {
  drag = null;
});

/* taskbar + start menu */
async function openFromTaskbar(app) {
  if (!canInteract()) return;
  startMenuEl.classList.add('hidden');
  try {
    await post('input', { type: 'open', app });
  } catch (err) {
    /* ignore */
  }
}
taskbarEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tb-open]');
  if (!btn || !canInteract()) return;
  const app = btn.dataset.tbOpen;
  if (app === '__start') {
    startMenuEl.classList.toggle('hidden');
    return;
  }
  openFromTaskbar(app);
});
startMenuEl.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-tb-open]');
  if (btn) openFromTaskbar(btn.dataset.tbOpen);
});
document.addEventListener('pointerdown', (e) => {
  if (!startMenuEl.classList.contains('hidden') && !e.target.closest('#startMenu') && !e.target.closest('[data-tb-open="__start"]')) {
    startMenuEl.classList.add('hidden');
  }
});

/* sleep overlay: click to wake (full mode) */
sleepEl.addEventListener('click', async () => {
  if (embed || wakePending || state?.power === 'awake') return;
  wakePending = true;
  try {
    await post('wake', {});
  } catch {
    /* ignore */
  }
  wakePending = false;
});

/* keyboard: Alt Alt releases control, Esc releases or exits viewer */
let lastAlt = 0;
window.addEventListener('keydown', (e) => {
  if (embed) return;
  if (e.key === 'Alt' && !e.repeat) {
    const now = Date.now();
    if (now - lastAlt < 700 && state?.controller === 'user') {
      lastAlt = 0;
      e.preventDefault();
      if (window.parent !== window) window.parent.postMessage({ type: 'nova-release-control' }, '*');
    } else {
      lastAlt = now;
    }
    return;
  }
  if (e.key === 'Escape') {
    if (window.parent !== window) {
      e.preventDefault();
      if (state?.controller === 'user') window.parent.postMessage({ type: 'nova-release-control' }, '*');
      else window.parent.postMessage({ type: 'nova-exit-viewer' }, '*');
    }
  }
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function applyState(next) {
  state = next;
  render();
}

window.addEventListener('pagehide', () => {
  try {
    remoteHost?.clear?.();
  } catch {
    /* ignore */
  }
});
window.addEventListener('resize', () => {
  syncWebviews();
});
window.addEventListener('focus', () => {
  refreshBrowserConfig();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshBrowserConfig();
});

(async function boot() {
  fit();
  await refreshBrowserConfig(true);
  if (!botId) {
    screenEl.innerHTML = '<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#9aa0aa;font-size:14px">No bot selected.</div>';
    return;
  }
  fetch(`/api/bots/${encodeURIComponent(botId)}/computer`)
    .then((r) => r.json())
    .then((data) => {
      if (data.computer) applyState(data.computer);
    })
    .catch(() => {
      /* SSE will retry with initial state */
    });

  try {
    const es = new EventSource(`/api/bots/${encodeURIComponent(botId)}/computer/events`);
    es.onmessage = (e) => {
      let ev;
      try {
        ev = JSON.parse(e.data);
      } catch {
        return;
      }
      if (ev.type === 'computer' && ev.state) applyState(ev.state);
    };
  } catch {
    /* ignore */
  }
})();
