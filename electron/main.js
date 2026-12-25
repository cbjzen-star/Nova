import { app, BrowserWindow, Menu, ipcMain, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { downloadUpdate, launchInstaller, sha256File } from './updater.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.setName('Nova');

// Packaged builds ship pointing at the public Nova Cloud gateway so anyone who
// installs Nova can use the hosted models. This is only a default: an explicit
// NORU_CLOUD_URL env var or a base URL saved in Models → Nova Cloud still wins.
// Local development/tests keep the localhost gateway default unless set.
const DEFAULT_HOSTED_GATEWAY_URL = 'https://playport.tail7b2964.ts.net/v1';
if (app.isPackaged && !String(process.env.NORU_DEFAULT_CLOUD_URL || '').trim()) {
  process.env.NORU_DEFAULT_CLOUD_URL = DEFAULT_HOSTED_GATEWAY_URL;
}

let mainWindow = null;
let appUrl = null;
let serverPort = 0;

const WEB_PARTITION = 'persist:nova-web';

/* ------------------------------------------------------------------ */
/* Self-update: check via local server, download + install here        */
/* ------------------------------------------------------------------ */

const updateState = {
  phase: 'idle', // idle | downloading | ready | installing | error
  version: '',
  received: 0,
  total: 0,
  percent: 0,
  error: '',
};
let pendingUpdate = null; // { manifest, filePath }
let updateAbort = null;
let updateInFlight = null;
let updateCancelled = false;

function updateSnapshot() {
  return {
    ...updateState,
    readyVersion: pendingUpdate?.manifest?.version || '',
    canInstall: process.platform === 'win32',
    desktop: true,
  };
}

function broadcastUpdateState() {
  const payload = updateSnapshot();
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue;
    try {
      win.webContents.send('nova:update-progress', payload);
    } catch {
      /* window went away */
    }
  }
}

/** Ask the local app server (which knows the cloud URL + device id). */
async function localUpdateCheck() {
  const fallback = { currentVersion: app.getVersion() };
  if (!serverPort) {
    return { ok: false, ...fallback, error: 'Nova is still starting up. Try again in a moment.' };
  }
  try {
    const res = await fetch(`http://127.0.0.1:${serverPort}/api/update/check`, {
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data) {
      return { ok: false, ...fallback, error: `Could not check for updates (HTTP ${res.status}).` };
    }
    // A previously downloaded pending update only stays valid while it is
    // still the newest offer. If the manifest moved on (or vanished), drop it
    // so the next "Update now" downloads the right version.
    const offered = data.updateAvailable && data.latest ? data.latest.version : '';
    if (pendingUpdate && offered !== pendingUpdate.manifest.version) {
      pendingUpdate = null;
      if (updateState.phase === 'ready') {
        updateState.phase = 'idle';
        updateState.readyVersion = '';
        updateState.percent = 0;
        broadcastUpdateState();
      }
    }
    return { ...data, desktop: true, platform: process.platform, canInstall: process.platform === 'win32' };
  } catch {
    return { ok: false, ...fallback, error: 'Could not reach the local Nova server to check for updates.' };
  }
}

ipcMain.handle('nova:update-state', (event) => {
  if (!isAppSender(event)) return { ok: false, error: 'forbidden' };
  return { ok: true, ...updateSnapshot() };
});

ipcMain.handle('nova:update-check', async (event) => {
  if (!isAppSender(event)) return { ok: false, error: 'forbidden' };
  return localUpdateCheck();
});

ipcMain.handle('nova:update-download', async (event) => {
  if (!isAppSender(event)) return { ok: false, error: 'forbidden' };
  if (updateInFlight) return updateInFlight;
  if (pendingUpdate && updateState.phase === 'ready') {
    return { ok: true, phase: 'ready', version: pendingUpdate.manifest.version };
  }
  updateInFlight = (async () => {
    const check = await localUpdateCheck();
    if (!check.ok) {
      updateState.phase = 'error';
      updateState.error = check.error || 'Could not check for updates.';
      updateState.version = '';
      broadcastUpdateState();
      return { ok: false, error: updateState.error };
    }
    if (!check.updateAvailable || !check.latest) {
      updateState.phase = 'idle';
      updateState.error = '';
      broadcastUpdateState();
      return { ok: false, error: 'Nova is already up to date.' };
    }
    const manifest = check.latest;
    const controller = new AbortController();
    updateAbort = controller;
    updateCancelled = false;
    updateState.phase = 'downloading';
    updateState.version = manifest.version;
    updateState.received = 0;
    updateState.total = manifest.size;
    updateState.percent = 0;
    updateState.error = '';
    broadcastUpdateState();
    let lastPercent = -1;
    try {
      const result = await downloadUpdate({
        url: manifest.url,
        destDir: path.join(app.getPath('temp'), 'nova-update'),
        fileName: manifest.fileName,
        version: manifest.version,
        expectedSha256: manifest.sha256,
        expectedSize: manifest.size,
        signal: controller.signal,
        onProgress: (p) => {
          const percent = Math.max(0, Math.min(100, Number(p.percent) || 0));
          if (percent === lastPercent && percent < 100) return;
          lastPercent = percent;
          updateState.received = Number(p.received) || 0;
          updateState.total = Number(p.total) || manifest.size;
          updateState.percent = percent;
          broadcastUpdateState();
        },
      });
      pendingUpdate = { manifest, filePath: result.filePath };
      updateState.phase = 'ready';
      updateState.received = result.size;
      updateState.total = result.size;
      updateState.percent = 100;
      updateState.error = '';
      broadcastUpdateState();
      return { ok: true, phase: 'ready', version: manifest.version };
    } catch (err) {
      if (updateCancelled || err?.code === 'cancelled') {
        updateState.phase = 'idle';
        updateState.version = '';
        updateState.received = 0;
        updateState.total = 0;
        updateState.percent = 0;
        updateState.error = '';
        broadcastUpdateState();
        return { ok: false, cancelled: true };
      }
      updateState.phase = 'error';
      updateState.error = err?.message || 'The update download failed.';
      broadcastUpdateState();
      return { ok: false, error: updateState.error };
    } finally {
      updateAbort = null;
      updateInFlight = null;
    }
  })();
  return updateInFlight;
});

ipcMain.handle('nova:update-cancel', (event) => {
  if (!isAppSender(event)) return { ok: false, error: 'forbidden' };
  if (updateState.phase !== 'downloading') return { ok: false, error: 'No download is running.' };
  updateCancelled = true;
  try {
    updateAbort?.abort();
  } catch {
    /* ignore */
  }
  return { ok: true };
});

ipcMain.handle('nova:update-install', async (event) => {
  if (!isAppSender(event)) return { ok: false, error: 'forbidden' };
  const pending = pendingUpdate;
  if (!pending) return { ok: false, error: 'No downloaded update is ready to install.' };
  if (process.platform !== 'win32') {
    return { ok: false, error: 'Automatic install is available in the Windows desktop app.' };
  }
  if (updateState.phase === 'installing') {
    return { ok: true, phase: 'installing', version: pending.manifest.version };
  }
  try {
    const st = await fs.promises.stat(pending.filePath);
    if (!st.isFile() || st.size !== pending.manifest.size) {
      throw new Error('The downloaded update is incomplete. Please download it again.');
    }
    const digest = await sha256File(pending.filePath);
    if (digest !== pending.manifest.sha256) {
      throw new Error('The downloaded update failed its integrity check. Please download it again.');
    }
  } catch (err) {
    pendingUpdate = null;
    updateState.phase = 'error';
    updateState.error = err?.message || 'The downloaded update is no longer available. Please download it again.';
    broadcastUpdateState();
    return { ok: false, error: updateState.error };
  }
  // Isolated UI tests set NORU_UPDATE_TEST_MODE=1: report success without
  // launching an installer or quitting.
  if (process.env.NORU_UPDATE_TEST_MODE === '1') {
    updateState.phase = 'installing';
    updateState.error = '';
    broadcastUpdateState();
    return { ok: true, phase: 'installing', version: pending.manifest.version, simulated: true };
  }
  try {
    launchInstaller({ pid: process.pid, installerPath: pending.filePath, exePath: app.getPath('exe') });
  } catch (err) {
    updateState.phase = 'error';
    updateState.error = err?.message || 'Could not start the update installer.';
    broadcastUpdateState();
    return { ok: false, error: updateState.error };
  }
  updateState.phase = 'installing';
  updateState.error = '';
  broadcastUpdateState();
  // Give the IPC reply + UI a moment to render, then quit so the installer
  // can replace files. The detached helper waits for this PID, installs
  // silently and reopens Nova.
  setTimeout(() => {
    try {
      app.quit();
    } catch {
      app.exit(0);
    }
  }, 900);
  return { ok: true, phase: 'installing', version: pending.manifest.version };
});

/* ------------------------------------------------------------------ */
/* Desktop bridge: browser data clearing + system Chrome               */
/* ------------------------------------------------------------------ */

function isAppSender(event) {
  if (!appUrl) return false;
  const frameUrl = String(event?.senderFrame?.url || '');
  if (frameUrl) return frameUrl.startsWith(appUrl);
  try {
    return String(event?.sender?.getURL?.() || '').startsWith(appUrl);
  } catch {
    return false;
  }
}

function findChromeBin() {
  const candidates = [];
  const override = String(process.env.NORU_CHROME_BIN || '').trim();
  if (override) candidates.push(override);
  if (process.platform === 'win32') {
    const roots = [
      process.env.LOCALAPPDATA,
      process.env.PROGRAMFILES,
      process.env['PROGRAMFILES(X86)'],
      process.env.PROGRAMW6432,
    ].filter(Boolean);
    for (const root of roots) {
      candidates.push(path.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      candidates.push(path.join(root, 'Chromium', 'Application', 'chrome.exe'));
    }
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/snap/bin/chromium',
    );
  }
  for (const c of candidates) {
    try {
      if (c && fs.statSync(c).isFile()) return c;
    } catch {
      /* keep looking */
    }
  }
  return '';
}

ipcMain.handle('nova:clear-browser-data', async (event) => {
  if (!isAppSender(event)) return { ok: false, error: 'forbidden' };
  try {
    const webSession = session.fromPartition(WEB_PARTITION);
    await Promise.all([
      webSession.clearStorageData(),
      webSession.clearCache(),
      webSession.clearAuthCache(),
    ]);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
});

ipcMain.handle('nova:open-chrome', async (event, rawUrl) => {
  if (!isAppSender(event)) return { ok: false, error: 'forbidden' };
  if (process.env.NORU_NO_EXTERNAL_BROWSER === '1') {
    return { ok: false, error: 'Opening external browsers is disabled in this session.' };
  }
  let url = '';
  const raw = String(rawUrl || '').trim();
  if (raw) {
    try {
      const u = new URL(raw);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return { ok: false, error: 'Only http(s) URLs can be opened in Chrome.' };
      }
      url = u.href;
    } catch {
      return { ok: false, error: 'Invalid URL.' };
    }
  }
  const bin = findChromeBin() || (process.platform === 'linux' ? 'google-chrome' : '');
  if (bin) {
    try {
      const args = ['--new-tab'];
      if (url) args.push(url);
      const child = spawn(bin, args, { detached: true, stdio: 'ignore' });
      await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('spawn', resolve);
      });
      child.unref();
      return { ok: true, engine: 'chrome' };
    } catch {
      /* Chrome launch failed: fall back to the default browser below */
    }
  }
  try {
    await shell.openExternal(url || 'https://www.google.com/');
    return { ok: true, engine: 'default' };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
});

/* ------------------------------------------------------------------ */
/* Embedded browser (the bot's computer Browser app)                   */
/* ------------------------------------------------------------------ */

// A <webview> runs untrusted web pages, so lock it down: no preload, no
// Node, sandboxed, http(s) only, popups load in the same tab, and risky
// permissions (camera, mic, location, notifications, …) are denied.
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    delete webPreferences.preloadURL;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.experimentalFeatures = false;
    delete params.allowpopups;
    delete params.preload;
    const src = String(params.src || '');
    const ok =
      /^https?:\/\//i.test(src) ||
      (appUrl && src.startsWith(appUrl)) ||
      /^about:blank$/i.test(src);
    if (!ok) event.preventDefault();
  });

  if (contents.getType() === 'webview') {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) contents.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (!/^https?:\/\//i.test(url) && !/^about:blank$/i.test(url)) event.preventDefault();
    });
  }
});

// one window per install — a second launch focuses the first
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 940,
    minHeight: 600,
    backgroundColor: '#0f0f10',
    title: 'Nova',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  // open external links in the default browser, never inside the app
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (appUrl && !url.startsWith(appUrl)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(appUrl);
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);

  // Clean Chrome-like UA + strict permissions for the embedded browser.
  try {
    const webSession = session.fromPartition(WEB_PARTITION);
    const cleanUa = String(app.userAgentFallback || '')
      .replace(/\s(?:Electron|nova|Nova)\/\S+/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (cleanUa) webSession.setUserAgent(cleanUa);
    const allow = new Set(['fullscreen', 'clipboard-sanitized-write']);
    const decide = (permission) => allow.has(String(permission || ''));
    webSession.setPermissionRequestHandler((_wc, permission, callback) => callback(decide(permission)));
    webSession.setPermissionCheckHandler((_wc, permission) => decide(permission));
  } catch {
    /* ignore */
  }

  // The Nova window itself needs the microphone for live voice calls (and
  // media playback for neural voices). The embedded browser partition above
  // stays locked down, so only the local app origin is allowed here.
  try {
    const appSession = session.defaultSession;
    const isAppOrigin = (value) => {
      try {
        const u = new URL(String(value || ''));
        return (u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
      } catch {
        return false;
      }
    };
    const allowed = new Set(['audioCapture', 'speaker-selection', 'fullscreen', 'clipboard-sanitized-write']);
    appSession.setPermissionRequestHandler((wc, permission, callback, details) => {
      const url = details?.requestingUrl || wc?.getURL?.() || '';
      if (!isAppOrigin(url)) return callback(false);
      if (permission === 'media') {
        const types = Array.isArray(details?.mediaTypes) ? details.mediaTypes : [];
        return callback(!types.includes('video'));
      }
      return callback(allowed.has(String(permission || '')));
    });
    appSession.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => {
      const origin = requestingOrigin || wc?.getURL?.() || '';
      if (!isAppOrigin(origin)) return false;
      if (permission === 'media') return details?.mediaType !== 'video';
      return allowed.has(String(permission || ''));
    });
  } catch {
    /* ignore */
  }

  const { startServer } = await import('../server/index.js');
  const { port } = await startServer(0); // OS-assigned free port, no conflicts
  serverPort = port;
  appUrl = `http://127.0.0.1:${port}`;

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.on('window-all-closed', () => {
  app.quit();
});
