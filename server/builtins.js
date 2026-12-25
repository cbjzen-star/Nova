import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HOME } from './store.js';
import { readJson, writeJson } from './util.js';
import {
  robloxBridgeStatus,
  robloxBridgeCommand,
  robloxInstallBridge,
  defaultRobloxPluginsDir,
} from './roblox-bridge.js';
import { ACCOUNTS_PROMPT, ACCOUNTS_TOOL } from './bot-accounts.js';

/**
 * Built-in abilities that used to ship as starter plugins.
 *
 * Everything here is a normal tool in the core app: no plugin loader, no
 * sandbox, no user-authored tool code. Groups are only offered when the
 * user's message is about that kind of task, so casual chat stays tool-free.
 */

const NOTES_FILE = path.join(HOME, 'notes.json');
const OBSIDIAN_PREFS_FILE = path.join(HOME, 'obsidian.json');
const OBSIDIAN_API =
  process.env.NOVA_OBSIDIAN_RELEASE_API ||
  'https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest';

/* ------------------------------------------------------------------ */
/* Small filesystem helpers                                            */
/* ------------------------------------------------------------------ */

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function readText(file, maxBytes = 200_000) {
  const buf = fs.readFileSync(file);
  return buf.subarray(0, Math.max(0, maxBytes)).toString('utf8');
}

function normKey(p) {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/* ------------------------------------------------------------------ */
/* Nova Notes (local short notes)                                      */
/* ------------------------------------------------------------------ */

function readNotes() {
  const data = readJson(NOTES_FILE, null);
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.notes)) return data.notes;
  return [];
}

function saveNotes(notes) {
  writeJson(NOTES_FILE, { notes });
}

/* ------------------------------------------------------------------ */
/* Obsidian install, vault registry, and note helpers                  */
/* ------------------------------------------------------------------ */

function obsidianConfigFile() {
  if (process.env.NOVA_OBSIDIAN_CONFIG) return path.resolve(process.env.NOVA_OBSIDIAN_CONFIG);
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'obsidian', 'obsidian.json');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json');
  }
  return path.join(os.homedir(), '.config', 'obsidian', 'obsidian.json');
}

function obsidianExeCandidates() {
  const home = os.homedir();
  const out = [];
  if (process.env.NOVA_OBSIDIAN_EXE) out.push(process.env.NOVA_OBSIDIAN_EXE);
  if (process.platform === 'win32') {
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    out.push(
      path.join(local, 'Obsidian', 'Obsidian.exe'),
      path.join(local, 'Programs', 'Obsidian', 'Obsidian.exe'),
      path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Obsidian', 'Obsidian.exe'),
      path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Obsidian', 'Obsidian.exe'),
    );
  } else if (process.platform === 'darwin') {
    out.push('/Applications/Obsidian.app/Contents/MacOS/Obsidian');
  } else {
    out.push('/usr/bin/obsidian', '/usr/local/bin/obsidian', '/opt/Obsidian/obsidian', '/snap/bin/obsidian');
  }
  return out;
}

function findObsidianExe() {
  for (const candidate of obsidianExeCandidates()) {
    if (candidate && isFile(candidate)) return path.resolve(candidate);
  }
  return null;
}

function readObsidianRegistry() {
  const raw = readJson(obsidianConfigFile(), null);
  if (!raw || typeof raw !== 'object' || !raw.vaults || typeof raw.vaults !== 'object') {
    return { vaults: {} };
  }
  return raw;
}

function registryVaults() {
  const reg = readObsidianRegistry();
  const out = [];
  for (const [id, v] of Object.entries(reg.vaults || {})) {
    if (!v || typeof v !== 'object' || typeof v.path !== 'string' || !v.path.trim()) continue;
    out.push({
      id,
      path: path.resolve(v.path),
      ts: Number(v.ts) || 0,
      open: Boolean(v.open),
    });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

function discoverCommonVaults() {
  const home = os.homedir();
  const bases = [
    path.join(home, 'Documents', 'Obsidian'),
    path.join(home, 'Obsidian'),
    path.join(home, 'OneDrive', 'Documents', 'Obsidian'),
    path.join(home, 'OneDrive', 'Obsidian'),
  ];
  const out = [];
  for (const base of bases) {
    if (!isDir(base)) continue;
    let children = [];
    try {
      children = fs.readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.'));
    } catch {
      children = [];
    }
    const subVaults = children
      .map((e) => path.join(base, e.name))
      .filter((p) => isDir(path.join(p, '.obsidian')));
    if (subVaults.length) {
      out.push(...subVaults);
    } else {
      out.push(base);
    }
  }
  return out;
}

function readObsidianPrefs() {
  const prefs = readJson(OBSIDIAN_PREFS_FILE, {});
  return prefs && typeof prefs === 'object' ? prefs : {};
}

function setPreferredVault(vaultPath) {
  const prefs = readObsidianPrefs();
  prefs.vaultPath = path.resolve(vaultPath);
  writeJson(OBSIDIAN_PREFS_FILE, prefs);
}

function allObsidianVaults() {
  const reg = registryVaults();
  const seen = new Set(reg.map((v) => normKey(v.path)));
  const discovered = discoverCommonVaults();
  for (const p of discovered) {
    const key = normKey(p);
    if (seen.has(key)) continue;
    seen.add(key);
    reg.push({ id: null, path: path.resolve(p), ts: 0, open: false, discovered: true });
  }
  const prefs = readObsidianPrefs();
  const exe = findObsidianExe();
  // Mirrors resolveObsidianVault(): explicit selection, then the vault marked
  // open, then any registered vault, then the first vault found on disk.
  const existing = reg.filter((v) => isDir(v.path));
  const picked =
    (prefs.vaultPath && isDir(prefs.vaultPath) ? path.resolve(prefs.vaultPath) : '') ||
    existing.find((v) => v.open)?.path ||
    existing.find((v) => v.id)?.path ||
    existing[0]?.path ||
    '';
  const activeKey = picked ? normKey(picked) : '';
  return reg.map((v) => ({
    id: v.id,
    name: path.basename(v.path),
    path: v.path,
    exists: isDir(v.path),
    registered: Boolean(v.id),
    open: v.open,
    active: Boolean(activeKey && normKey(v.path) === activeKey),
    obsidianInstalled: Boolean(exe),
  }));
}

function registerObsidianVault(vaultPath) {
  const resolved = path.resolve(vaultPath);
  const file = obsidianConfigFile();
  const reg = readObsidianRegistry();
  reg.vaults ||= {};
  const existingId = Object.keys(reg.vaults).find((id) => {
    const v = reg.vaults[id];
    return v && typeof v.path === 'string' && normKey(v.path) === normKey(resolved);
  });
  if (existingId) return existingId;
  const id = path.basename(resolved).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).padStart(8, 'v') + Math.random().toString(16).slice(2, 10);
  reg.vaults[id] = { path: resolved, ts: Date.now() };
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeJson(file, reg);
  } catch (err) {
    throw new Error(`could not update Obsidian's vault list: ${err.message}`);
  }
  return id;
}

function findVaultFromList(ref) {
  const raw = String(ref ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const vaults = allObsidianVaults().filter((v) => v.exists);
  return (
    vaults.find((v) => normKey(v.path) === normKey(raw)) ||
    vaults.find((v) => v.name.toLowerCase() === lower) ||
    vaults.find((v) => v.path.toLowerCase() === lower) ||
    null
  );
}

function resolveObsidianVault(args = {}, { noteTool = false } = {}) {
  // Note tools carry a `path` argument that is relative to the vault, never a
  // vault selector — only `vault` / `vaultPath` choose the vault for them.
  const explicit = String(args.vault || (noteTool ? '' : args.path) || args.vaultPath || '').trim();
  if (explicit) {
    if (isDir(explicit) && (path.isAbsolute(explicit) || /[\\/]/.test(explicit))) {
      return path.resolve(explicit);
    }
    const found = findVaultFromList(explicit);
    if (found) return found.path;
    if (isDir(explicit)) return path.resolve(explicit);
    throw obsidianError(`vault "${explicit}" was not found. Use obsidian_list_vaults to see available vaults.`, 404);
  }
  const prefs = readObsidianPrefs();
  if (prefs.vaultPath && isDir(prefs.vaultPath)) return path.resolve(prefs.vaultPath);
  const vaults = allObsidianVaults().filter((v) => v.exists);
  const openVault = vaults.find((v) => v.open);
  if (openVault) return openVault.path;
  const registered = vaults.find((v) => v.registered);
  if (registered) return registered.path;
  if (vaults.length) return vaults[0].path;
  throw obsidianError('No Obsidian vault found yet. Create one with obsidian_create_vault, then call obsidian_open_vault.', 404);
}

function obsidianInside(vault, target) {
  const root = path.resolve(vault);
  const resolved = path.resolve(target);
  const rel = path.relative(root, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('note path must stay inside the vault');
  }
  return resolved;
}

function obsidianNotePath(vault, rel) {
  const clean = String(rel || '').replace(/^[\/\\]+/, '').trim();
  if (!clean) throw new Error('note path is required');
  const withExt = /\.md$/i.test(clean) ? clean : `${clean}.md`;
  return obsidianInside(vault, path.join(vault, withExt));
}

function walkMarkdown(dir, out, depth = 0, limit = 500) {
  if (out.length >= limit || depth > 6) return;
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkMarkdown(full, out, depth + 1, limit);
    else if (entry.isFile() && /\.md$/i.test(entry.name)) out.push(full);
  }
}

function vaultRel(vault, file) {
  return path.relative(vault, file).replace(/\\/g, '/');
}

function runInstaller(file, args, timeoutMs = 300_000) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(file, args, { stdio: 'ignore', windowsHide: true });
    } catch (err) {
      reject(err);
      return;
    }
    let settled = false;
    const done = (err, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(result);
    };
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      done(new Error('installer timed out'));
    }, timeoutMs);
    child.on('error', (err) => done(err));
    child.on('exit', (code) => done(null, { code }));
  });
}

async function downloadObsidianInstaller() {
  const res = await fetch(OBSIDIAN_API, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'nova-desktop',
    },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`could not check the latest Obsidian release (HTTP ${res.status})`);
  const release = await res.json();
  const version = String(release.tag_name || '').replace(/^v/i, '');
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const wanted = `Obsidian-${version}.exe`;
  const asset =
    assets.find((a) => String(a.name || '').toLowerCase() === wanted.toLowerCase()) ||
    assets.find((a) => /^Obsidian-[\d.]+\.exe$/i.test(String(a.name || '')) && !/arm64/i.test(a.name || '')) ||
    assets.find((a) => /\.exe$/i.test(String(a.name || '')) && !/arm64/i.test(a.name || ''));
  if (!asset?.browser_download_url) throw new Error('no Windows Obsidian installer was found in the latest release');
  const url = process.env.NOVA_OBSIDIAN_INSTALLER_URL || asset.browser_download_url;
  const target = path.join(os.tmpdir(), `nova-obsidian-installer-${Date.now()}.exe`);
  const dl = await fetch(url, {
    headers: { 'User-Agent': 'nova-desktop' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15 * 60_000),
  });
  if (!dl.ok || !dl.body) throw new Error(`Obsidian download failed (HTTP ${dl.status})`);
  await pipeline(Readable.fromWeb(dl.body), fs.createWriteStream(target));
  const size = fs.statSync(target).size;
  // A test/mock installer URL may point at a tiny local file; only enforce the
  // real-world download size for the official GitHub asset.
  if (size < 1_000_000 && !process.env.NOVA_OBSIDIAN_INSTALLER_URL) {
    try {
      fs.rmSync(target, { force: true });
    } catch {
      /* ignore */
    }
    throw new Error('Obsidian download was unexpectedly small');
  }
  return { file: target, size, version, name: asset.name, url };
}

async function installObsidian() {
  const existing = findObsidianExe();
  if (existing) return { installed: true, alreadyInstalled: true, exePath: existing };
  if (process.platform !== 'win32') {
    throw new Error('automatic Obsidian installation is only supported on Windows. Install Obsidian from https://obsidian.md/download and try again.');
  }
  const got = await downloadObsidianInstaller();
  try {
    const result = await runInstaller(got.file, ['/S'], 5 * 60_000);
    if (result.code !== 0) throw new Error(`Obsidian installer exited with code ${result.code}`);
    let exe = null;
    for (let i = 0; i < 30 && !exe; i++) {
      exe = findObsidianExe();
      if (!exe) await new Promise((r) => setTimeout(r, 500));
    }
    if (!exe) {
      throw new Error('Obsidian installer finished, but Obsidian.exe could not be found. Try opening Obsidian once manually.');
    }
    return {
      installed: true,
      alreadyInstalled: false,
      exePath: exe,
      version: got.version,
      installer: got.name,
      note: 'Obsidian is installed. Call obsidian_open_vault to launch the vault.',
    };
  } finally {
    try {
      fs.rmSync(got.file, { force: true });
    } catch {
      /* ignore */
    }
  }
}

/**
 * The Obsidian app, its registry and a vault on disk mean note requests can
 * go straight to the user's real vault. Checked cheaply for intent routing.
 */
export function obsidianReady() {
  try {
    if (findObsidianExe()) return true;
    const prefs = readObsidianPrefs();
    if (prefs.vaultPath && isDir(prefs.vaultPath)) return true;
    return allObsidianVaults().some((v) => v.exists);
  } catch {
    return false;
  }
}

/** State shown by obsidian_status and Settings → Obsidian. */
export function obsidianOverview() {
  const exe = findObsidianExe();
  const vaults = allObsidianVaults();
  let active = null;
  try {
    active = resolveObsidianVault({});
  } catch {
    active = null;
  }
  return {
    installed: Boolean(exe),
    exePath: exe,
    configFile: obsidianConfigFile(),
    prefsFile: OBSIDIAN_PREFS_FILE,
    obsidianProtocolReady: Boolean(exe),
    activeVault: active,
    activeVaultName: active ? path.basename(active) : null,
    vaults,
    hint: exe
      ? active
        ? 'Obsidian is installed and a vault is selected. Use obsidian_open_vault to open it.'
        : 'Obsidian is installed. Use obsidian_list_vaults or obsidian_create_vault.'
      : 'Obsidian is not installed yet. Call obsidian_install to download and install it.',
  };
}

/**
 * Read explicitly authorized Markdown notes (or a bounded search) from a
 * chosen Obsidian vault for Town 2.0 news/library ingestion. Paths are kept
 * inside the vault and only Markdown files are returned.
 */
export function obsidianReadDocuments({ vault = '', paths = [], query = '', folder = '', limit = 12 } = {}) {
  const vaultPath = resolveObsidianVault(vault ? { vault } : {});
  const cap = Math.max(1, Math.min(25, Number(limit) || 12));
  const out = [];
  const pushFile = (file) => {
    if (out.length >= cap) return;
    if (!isFile(file) || !/\.md$/i.test(file)) return;
    const rel = vaultRel(vaultPath, file);
    const content = readText(file, 60_000).slice(0, 24_000);
    const title = rel.split('/').pop().replace(/\.md$/i, '').slice(0, 160);
    out.push({ title: title || rel, path: rel, content });
  };
  const requested = Array.isArray(paths) ? paths.map((p) => String(p || '').trim()).filter(Boolean).slice(0, cap) : [];
  if (requested.length) {
    for (const rel of requested) pushFile(obsidianNotePath(vaultPath, rel));
    return { vault: { name: path.basename(vaultPath), path: vaultPath }, documents: out };
  }
  const start = folder ? obsidianInside(vaultPath, path.join(vaultPath, String(folder))) : vaultPath;
  if (!isDir(start)) throw obsidianError(`not a folder: ${folder}`, 404);
  const files = [];
  walkMarkdown(start, files, 0, 800);
  const q = String(query || '').trim().toLowerCase();
  if (q) {
    for (const file of files) {
      if (out.length >= cap) break;
      let content = '';
      try { content = readText(file, 60_000); } catch { continue; }
      if (vaultRel(vaultPath, file).toLowerCase().includes(q) || content.toLowerCase().includes(q)) pushFile(file);
    }
  } else {
    for (const file of files) pushFile(file);
  }
  return { vault: { name: path.basename(vaultPath), path: vaultPath }, documents: out };
}

/** Register an existing vault with Obsidian and make it the active vault. */
export function obsidianSelectVault(ref) {
  const raw = String(ref ?? '').trim();
  if (!raw) throw obsidianError('Choose a vault first.', 400);
  let vaultPath = '';
  const found = findVaultFromList(raw);
  if (found) vaultPath = found.path;
  if (!vaultPath && isDir(raw)) vaultPath = path.resolve(raw);
  if (!vaultPath) throw obsidianError(`No vault named or at "${raw}". Use obsidian_list_vaults first.`, 404);
  const id = registerObsidianVault(vaultPath);
  setPreferredVault(vaultPath);
  return { id, name: path.basename(vaultPath), path: vaultPath };
}

/** Create a new vault folder, register it, select it, and optionally open it. */
export async function obsidianCreateVault({ name = '', path: targetPath = '', open = false } = {}) {
  const vaultName = String(name ?? '').trim();
  if (!vaultName) throw obsidianError('Vault name is required.', 400);
  let target = String(targetPath ?? '').trim();
  if (target) {
    target = path.resolve(target);
  } else {
    const safe = vaultName.replace(/[<>:"/\\|?*]+/g, ' ').trim() || 'Obsidian Vault';
    target = path.join(os.homedir(), 'Documents', 'Obsidian', safe);
  }
  if (isFile(target)) throw obsidianError(`A file is already in the way at ${target}`, 409);
  fs.mkdirSync(path.join(target, '.obsidian'), { recursive: true });
  const welcome = path.join(target, 'Welcome.md');
  if (!fs.existsSync(welcome)) {
    fs.writeFileSync(
      welcome,
      `# ${vaultName}\n\nThis vault was created by Nova. Ask me to add, search, or edit notes here anytime.\n`,
      'utf8',
    );
  }
  const id = registerObsidianVault(target);
  setPreferredVault(target);
  let opened = false;
  if (open === true && findObsidianExe()) {
    await launchObsidianVault(target);
    opened = true;
  }
  return { created: true, name: vaultName, path: target, id, selected: true, opened };
}

/** Launch Obsidian on a vault (the active one unless a vault is named). */
export async function obsidianOpenVault(ref = '') {
  const exe = findObsidianExe();
  if (!exe) {
    throw obsidianError('Obsidian is not installed yet. Install Obsidian first, then try opening the vault again.', 400);
  }
  const vault = resolveObsidianVault(ref ? { vault: ref } : {});
  if (!isDir(vault)) throw obsidianError(`Vault folder does not exist: ${vault}`, 404);
  registerObsidianVault(vault);
  setPreferredVault(vault);
  await launchObsidianVault(vault);
  return { vault, name: path.basename(vault) };
}

/** Return or install the Obsidian desktop app. */
export async function obsidianInstall() {
  return installObsidian();
}

function obsidianError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function launchObsidianVault(vault) {
  // Isolated tests set NOVA_OBSIDIAN_NO_LAUNCH so they never open a real app.
  if (process.env.NOVA_OBSIDIAN_NO_LAUNCH === '1') return;
  await openExternalUrl(`obsidian://open?path=${encodeURIComponent(vault)}`);
}

function openExternalUrl(url) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      if (process.platform === 'win32') {
        child = spawn('cmd.exe', ['/d', '/c', 'start', '', url], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
      } else if (process.platform === 'darwin') {
        child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      } else {
        child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      }
    } catch (err) {
      reject(err);
      return;
    }
    let settled = false;
    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      child.unref();
      resolve();
    });
  });
}

/* ------------------------------------------------------------------ */
/* Shared tool builders                                                */
/* ------------------------------------------------------------------ */

const GREETINGS = new Set(['hi', 'hello', 'hey', 'yo', 'sup']);

function makeGroup(id, name, prompt, intent, rawTools) {
  const tools = rawTools.map((t) => ({
    group: id,
    name: t.name,
    title: t.title,
    description: t.description,
    parameters: t.parameters || { type: 'object', properties: {} },
    risky: Boolean(t.risky),
    run: t.run,
  }));
  return { id, name, prompt, intent, tools };
}

/* ------------------------------------------------------------------ */
/* Obsidian tools                                                      */
/* ------------------------------------------------------------------ */

// Explicit Obsidian/vault talk always offers the Obsidian tools, even when
// nothing is installed yet (so "install Obsidian and make a vault" works).
const OBSIDIAN_EXPLICIT_INTENT =
  /\b(obsidian|vaults?|daily note|second brain|markdown notes?|zettelkasten|wikilinks?|wiki\s?links?|backlinks?)\b/i;
// Everyday note talk ("my notes", "write a note about…", "journal") only goes
// to Obsidian when Obsidian or a vault is actually on this machine; otherwise
// Nova Notes keeps handling quick notes. Quick/Nova notes are never hijacked.
const OBSIDIAN_NOTES_INTENT =
  /\b(?:my|your|our)\s+notes?\b|\bnotes?\s+(?:about|on|for|from|in)\b|\b(?:write|save|add|append|create|make|jot|note|put|take|keep)\s+(?:it\s+|this\s+|that\s+|a\s+|some\s+)?down\b|\b(?:write|save|add|append|create|make|jot(?:\s+down)?|note\s+down|edit|update|check|read|search|find|open|list|review|organize|sort|summarize|delete|remove|put|take|keep|look\s+(?:at|through)|go\s+through|catch\s+me\s+up\s+on)\b[^.?!\n]{0,45}\bnotes?\b|\bjournal(?:ing|ed)?\b/i;
const OBSIDIAN_QUICK_NOTES = /\b(?:nova|quick)\s+notes?\b/i;
const OBSIDIAN_OTHER_NOTES = /\b(?:release|show|speaker|liner|sticky|bank|promissory)\s+notes?\b/i;

function obsidianIntent(text, ready) {
  if (OBSIDIAN_EXPLICIT_INTENT.test(text)) return true;
  if (!ready) return false;
  if (OBSIDIAN_QUICK_NOTES.test(text) || OBSIDIAN_OTHER_NOTES.test(text)) return false;
  return OBSIDIAN_NOTES_INTENT.test(text);
}

const OBSIDIAN_GROUP = makeGroup(
  'obsidian',
  'Obsidian & vault notes',
  "You are connected to the user's real Obsidian vault and can read and edit its Markdown notes. Don't ask the user where their vault is or make them set anything up: call obsidian_status first — it reports whether Obsidian is installed, which vaults exist and which one is active. If Obsidian is not installed, call obsidian_install (it downloads and silently installs the official Windows app). If a vault exists, use the active one (or the one the user names with obsidian_use_vault); if there is no vault yet, create one with obsidian_create_vault. Call obsidian_open_vault to launch Obsidian on the vault so the user can see it, then use obsidian_list_notes / obsidian_search_notes / obsidian_read_note to inspect notes and obsidian_write_note / obsidian_daily_note to add or edit them. The read tool requires a non-empty relative note path: if you don't know the exact path, list or search notes first and pass the returned path; never call it with empty arguments. Do the actual work in the vault instead of only explaining how, always read a note before overwriting it, and keep note paths relative to the vault and ending in .md.",
  OBSIDIAN_EXPLICIT_INTENT,
  [
    {
      name: 'obsidian_status',
      title: 'Obsidian status',
      description:
        'Check whether Obsidian is installed, where its app and vault list live, which vault is active and what vaults exist. Call this first for any vault or note request.',
      parameters: { type: 'object', properties: {} },
      async run() {
        return JSON.stringify(obsidianOverview(), null, 2);
      },
    },
    {
      name: 'obsidian_install',
      title: 'Install Obsidian',
      description:
        'Download and silently install the official Obsidian desktop app for Windows if it is not already installed. Can take a few minutes.',
      parameters: { type: 'object', properties: {} },
      risky: true,
      async run() {
        return JSON.stringify(await obsidianInstall(), null, 2);
      },
    },
    {
      name: 'obsidian_list_vaults',
      title: 'List Obsidian vaults',
      description: 'List known Obsidian vaults from Obsidian\'s vault registry and common folders. Also returns the active vault.',
      parameters: { type: 'object', properties: {} },
      async run() {
        const vaults = allObsidianVaults();
        let active = null;
        try {
          active = resolveObsidianVault({});
        } catch {
          active = null;
        }
        if (!vaults.length) {
          return `No Obsidian vaults found yet. Use obsidian_create_vault to make one.\nActive vault: none`;
        }
        const lines = vaults.map((v) => {
          const tags = [v.active ? 'active' : '', v.open ? 'open in Obsidian' : '', v.registered ? 'registered' : 'found on disk']
            .filter(Boolean)
            .join(', ');
          return `- ${v.name}: ${v.path}${tags ? ` (${tags})` : ''}`;
        });
        return `Vaults:\n${lines.join('\n')}\nActive vault: ${active || 'none'}`;
      },
    },
    {
      name: 'obsidian_use_vault',
      title: 'Select an Obsidian vault',
      description: 'Choose which vault the other Obsidian note tools use. Pass a vault name or folder path.',
      parameters: {
        type: 'object',
        properties: {
          vault: { type: 'string', description: 'Vault name or full folder path' },
        },
        required: ['vault'],
      },
      risky: true,
      async run(args) {
        const vaultPath = obsidianSelectVault(args.vault).path;
        return `Selected vault "${path.basename(vaultPath)}" at ${vaultPath}.`;
      },
    },
    {
      name: 'obsidian_create_vault',
      title: 'Create an Obsidian vault',
      description:
        'Create a new vault folder, register it with Obsidian, and select it. Optionally open it in Obsidian right away.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Vault name, e.g. "Second Brain"' },
          path: { type: 'string', description: 'Optional full folder path. Defaults to Documents/Obsidian/<name>' },
          open: { type: 'boolean', description: 'Also launch Obsidian on the new vault (default false)' },
        },
        required: ['name'],
      },
      risky: true,
      async run(args) {
        const result = await obsidianCreateVault({
          name: args.name,
          path: args.path,
          open: args.open === true,
        });
        return JSON.stringify(result, null, 2);
      },
    },
    {
      name: 'obsidian_open_vault',
      title: 'Open vault in Obsidian',
      description:
        'Launch Obsidian and open a vault (uses the active vault unless one is named). Requires Obsidian to be installed; call obsidian_install first if it is missing.',
      parameters: {
        type: 'object',
        properties: {
          vault: { type: 'string', description: 'Optional vault name or path. Defaults to the active vault.' },
        },
      },
      async run(args) {
        const opened = await obsidianOpenVault(args.vault || '');
        return `Opened vault "${opened.name}" in Obsidian (${opened.vault}).`;
      },
    },
    {
      name: 'obsidian_list_notes',
      title: 'List vault notes',
      description: 'List Markdown notes in the Obsidian vault, optionally inside one folder.',
      parameters: {
        type: 'object',
        properties: {
          folder: { type: 'string', description: 'Optional folder inside the vault' },
          limit: { type: 'integer', description: 'Maximum notes to list (default 50)' },
        },
      },
      async run(args) {
        const vault = resolveObsidianVault(args);
        const limit = Math.max(1, Math.min(500, Number(args.limit) || 50));
        const folder = String(args.folder || '').trim();
        const start = folder ? obsidianInside(vault, path.join(vault, folder)) : vault;
        if (!isDir(start)) throw new Error(`not a folder: ${folder}`);
        const files = [];
        walkMarkdown(start, files, 0);
        if (!files.length) return `No Markdown notes found in ${path.relative(vault, start) || '.'}.`;
        const lines = files.slice(0, limit).map((file) => {
          const info = fs.statSync(file);
          return `${vaultRel(vault, file)}  (${Math.max(1, Math.round(info.size / 1024))} KB)`;
        });
        return lines.join('\n') + (files.length > limit ? `\n… ${files.length - limit} more` : '');
      },
    },
    {
      name: 'obsidian_read_note',
      title: 'Read a vault note',
      description: 'Read one Markdown note from the Obsidian vault. Pass a non-empty path relative to the vault (for example Projects/Nova.md), using an exact path returned by obsidian_list_notes or obsidian_search_notes. If the path is omitted, returns available paths instead of failing.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Note path relative to the vault, e.g. Projects/Nova.md' },
        },
        required: ['path'],
      },
      async run(args) {
        const vault = resolveObsidianVault(args, { noteTool: true });
        const noteRef = args.path ?? args.notePath ?? args.note ?? args.file;
        if (!String(noteRef ?? '').trim()) {
          const files = [];
          walkMarkdown(vault, files, 0);
          if (!files.length) return 'No Markdown notes found in this vault. Use obsidian_list_notes after notes are added.';
          const paths = files.slice(0, 100).map((file) => vaultRel(vault, file));
          return `No note path was provided, so no note was opened. Pass one of these exact relative paths to obsidian_read_note:\n${paths.join('\n')}${files.length > paths.length ? `\n… ${files.length - paths.length} more; use obsidian_list_notes to see the rest` : ''}`;
        }
        const file = obsidianNotePath(vault, noteRef);
        if (!isFile(file)) throw new Error(`note not found: ${vaultRel(vault, file)}`);
        const content = readText(file, 120_000);
        return `# ${vaultRel(vault, file)}\n\n${content}`;
      },
    },
    {
      name: 'obsidian_search_notes',
      title: 'Search vault notes',
      description: 'Search every Markdown note in the Obsidian vault for a word or phrase.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Text to search for' },
          limit: { type: 'integer', description: 'Maximum matches (default 30)' },
        },
        required: ['query'],
      },
      async run(args) {
        const query = String(args.query || '').trim();
        if (!query) throw new Error('query is required');
        const vault = resolveObsidianVault(args);
        const limit = Math.max(1, Math.min(100, Number(args.limit) || 30));
        const needle = query.toLowerCase();
        const files = [];
        walkMarkdown(vault, files, 0);
        const hits = [];
        for (const file of files) {
          if (hits.length >= limit) break;
          let content = '';
          try {
            content = readText(file, 200_000);
          } catch {
            continue;
          }
          const lines = content.split(/\r?\n/);
          for (let i = 0; i < lines.length && hits.length < limit; i++) {
            if (lines[i].toLowerCase().includes(needle)) {
              hits.push(`${vaultRel(vault, file)}:${i + 1}: ${lines[i].trim().slice(0, 220)}`);
            }
          }
        }
        if (!hits.length) return `No notes matched "${query}".`;
        return hits.join('\n');
      },
    },
    {
      name: 'obsidian_write_note',
      title: 'Write a vault note',
      description:
        'Create or overwrite a Markdown note in the Obsidian vault. Use mode=append to add to an existing note. Read the note first if editing.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Note path relative to the vault, e.g. Ideas/Nova.md' },
          content: { type: 'string', description: 'Markdown content to write' },
          mode: { type: 'string', enum: ['overwrite', 'append'], description: 'overwrite (default) or append' },
        },
        required: ['path', 'content'],
      },
      risky: true,
      async run(args) {
        const vault = resolveObsidianVault(args, { noteTool: true });
        const file = obsidianNotePath(vault, args.path);
        const mode = String(args.mode || 'overwrite').toLowerCase();
        if (mode !== 'overwrite' && mode !== 'append') throw new Error('mode must be overwrite or append');
        const existed = isFile(file);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        if (mode === 'append') {
          const prefix = existed ? '\n' : '';
          fs.appendFileSync(file, `${prefix}${String(args.content || '')}\n`, 'utf8');
        } else {
          fs.writeFileSync(file, `${String(args.content || '')}\n`, 'utf8');
        }
        return `${mode === 'append' ? 'Appended to ' : existed ? 'Updated ' : 'Created '}${vaultRel(vault, file)}.`;
      },
    },
    {
      name: 'obsidian_daily_note',
      title: 'Daily note',
      description: "Append a line to today's daily note in the Obsidian vault (or read it when no text is given).",
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Text to append to the daily note' },
          date: { type: 'string', description: 'Date as YYYY-MM-DD (default today)' },
        },
      },
      risky: true,
      async run(args) {
        const vault = resolveObsidianVault(args, { noteTool: true });
        const folder = String(readObsidianPrefs().dailyFolder || 'Daily').trim() || 'Daily';
        const date = String(args.date || '').trim() || new Date().toISOString().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must look like 2026-05-01');
        const file = obsidianNotePath(vault, path.join(folder, date));
        const text = String(args.text || '').trim();
        if (!text) {
          if (!isFile(file)) return `No daily note for ${date} yet.`;
          return `# ${vaultRel(vault, file)}\n\n${readText(file, 60_000)}`;
        }
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const stamp = new Date().toTimeString().slice(0, 5);
        const prefix = isFile(file) ? '' : `# ${date}\n`;
        fs.appendFileSync(file, `${prefix}\n- ${stamp} ${text}\n`, 'utf8');
        return `Added to ${vaultRel(vault, file)}: ${text}`;
      },
    },
  ],
);

/* ------------------------------------------------------------------ */
/* Notes, text, units, weather, web, wiki, time, color, Roblox tools   */
/* ------------------------------------------------------------------ */

const NOTES_GROUP = makeGroup(
  'notes',
  'Nova Notes (quick local notes)',
  "Nova Notes keeps the user's short local notes (separate from Obsidian vaults). Use notes_add when the user asks to save a note, notes_list to show them, notes_search to find one, and notes_delete only when asked. Never invent note contents — read them with a tool first.",
  /\b(nova notes?|save (?:a |this )?note|add (?:a )?note|quick note|my notes|list (?:my |the )?notes|search (?:my |the )?notes|delete (?:a |the )?note|find (?:my |a )?note)\b/i,
  [
    {
      name: 'notes_add',
      title: 'Save a quick note',
      description: 'Save a short local note. Optionally attach a single tag.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The note text to save' },
          tag: { type: 'string', description: 'Optional single tag, e.g. work or idea' },
        },
        required: ['text'],
      },
      async run(args) {
        const text = String(args.text ?? '').trim();
        if (!text) throw new Error('note text is required');
        const max = 500;
        const notes = readNotes();
        if (notes.length >= max) throw new Error(`note limit reached (${max}) — delete a note first`);
        const next = notes.reduce((n, x) => Math.max(n, Number(x.id) || 0), 0) + 1;
        const note = {
          id: next,
          text: text.slice(0, 2000),
          tag: String(args.tag ?? '').trim().slice(0, 32),
          at: new Date().toISOString(),
        };
        notes.push(note);
        saveNotes(notes);
        return `Saved note #${note.id}${note.tag ? ` [${note.tag}]` : ''}: ${note.text}`;
      },
    },
    {
      name: 'notes_list',
      title: 'List quick notes',
      description: 'List saved quick notes, optionally filtered by tag.',
      parameters: {
        type: 'object',
        properties: {
          tag: { type: 'string', description: 'Only show notes with this tag' },
          limit: { type: 'integer', description: 'Maximum notes to show (default 20)' },
        },
      },
      async run(args) {
        const notes = readNotes();
        if (!notes.length) return 'No notes saved yet.';
        const tag = String(args.tag ?? '').trim().toLowerCase();
        const filtered = notes.filter((n) => !tag || String(n.tag || '').toLowerCase() === tag);
        if (!filtered.length) return `No notes found with tag "${tag}".`;
        const limit = Math.max(1, Math.min(100, Number(args.limit) || 20));
        return filtered
          .slice(0, limit)
          .map((n) => `#${n.id}${n.tag ? ` [${n.tag}]` : ''} ${n.text}`)
          .join('\n');
      },
    },
    {
      name: 'notes_search',
      title: 'Search quick notes',
      description: 'Search saved quick notes for a word or phrase.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Text to search for' } },
        required: ['query'],
      },
      async run(args) {
        const q = String(args.query ?? '').trim().toLowerCase();
        if (!q) throw new Error('query is required');
        const notes = readNotes();
        const hits = notes.filter((n) => `${String(n.text)} ${String(n.tag || '')}`.toLowerCase().includes(q));
        if (!hits.length) return `No notes matched "${q}".`;
        return hits
          .slice(0, 30)
          .map((n) => `#${n.id}${n.tag ? ` [${n.tag}]` : ''} ${n.text}`)
          .join('\n');
      },
    },
    {
      name: 'notes_delete',
      title: 'Delete a quick note',
      description: 'Delete a saved quick note by its number (shown by notes_list).',
      parameters: {
        type: 'object',
        properties: { id: { type: 'integer', description: 'The note number shown by notes_list' } },
        required: ['id'],
      },
      risky: true,
      async run(args) {
        const id = Number(args.id);
        if (!Number.isInteger(id) || id < 1) throw new Error('a numeric note id is required');
        const notes = readNotes();
        const next = notes.filter((n) => Number(n.id) !== id);
        if (next.length === notes.length) throw new Error(`note #${id} was not found`);
        saveNotes(next);
        return `Deleted note #${id}.`;
      },
    },
  ],
);

const TEXT_GROUP = makeGroup(
  'text',
  'Text helpers',
  'Text helpers give exact word/character counts, case transforms and URL slugs. Use them when the user asks for an exact count, a case conversion or a slug instead of estimating.',
  /\b(word count|character count|count (?:the )?(?:words|characters|sentences|lines)|how many (?:words|characters|letters|sentences|lines)|uppercase|lowercase|title case|sentence case|reverse (?:the )?text|slugify|url slug|slug|transform (?:the )?text|trim (?:the )?text|text tools?)\b/i,
  [
    {
      name: 'text_count',
      title: 'Count text',
      description: 'Count words, characters, sentences and lines in a piece of text.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'The text to measure' } },
        required: ['text'],
      },
      async run(args) {
        const text = String(args.text ?? '');
        const words = (text.trim().match(/\S+/g) || []).length;
        const sentences = (text.trim().match(/[^.!?]+[.!?]+|[^.!?]+$/g) || []).filter((s) => s.trim()).length;
        const characters = text.length;
        const charactersNoSpaces = text.replace(/\s/g, '').length;
        const lines = text ? text.split(/\r?\n/).length : 0;
        return JSON.stringify({ words, characters, charactersNoSpaces, sentences, lines }, null, 2);
      },
    },
    {
      name: 'text_transform',
      title: 'Transform text',
      description: 'Change text case or clean whitespace. Modes: upper, lower, title, sentence, reverse, trim.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'The text to transform' },
          mode: {
            type: 'string',
            enum: ['upper', 'lower', 'title', 'sentence', 'reverse', 'trim'],
            description: 'Which transformation to apply',
          },
        },
        required: ['text', 'mode'],
      },
      async run(args) {
        const text = String(args.text ?? '');
        const mode = String(args.mode ?? '').toLowerCase();
        if (mode === 'upper') return text.toUpperCase();
        if (mode === 'lower') return text.toLowerCase();
        if (mode === 'trim') return text.trim().replace(/\s+/g, ' ');
        if (mode === 'reverse') return [...text].reverse().join('');
        if (mode === 'title') return text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
        if (mode === 'sentence') {
          const t = text.toLowerCase().trim();
          return t ? t[0].toUpperCase() + t.slice(1) : t;
        }
        throw new Error('mode must be one of: upper, lower, title, sentence, reverse, trim');
      },
    },
    {
      name: 'text_slugify',
      title: 'Make URL slug',
      description: 'Turn a title into a lowercase, hyphen-separated URL slug.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'Title or phrase to slugify' } },
        required: ['text'],
      },
      async run(args) {
        const slug = String(args.text ?? '')
          .normalize('NFKD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 80);
        if (!slug) throw new Error('nothing slugifiable in that text');
        return slug;
      },
    },
  ],
);

const UNITS_GROUP = makeGroup(
  'units',
  'Unit converter',
  'Unit converter converts measurements exactly. Use units_convert for conversions and units_list to see supported units.',
  /\b(convert|conversion|how many .* (?:in|per)|units?|km|kilometers?|kilometres?|miles?|lbs?|pounds?|kg|kilograms?|celsius|fahrenheit|kelvin|meters?|metres?|feet|foot|inches|cm|mm|gallons?|liters?|litres?|ounces?|oz|mb|gb|tb|kib|mib|gib|mph|kmh|knots?|degrees?)\b/i,
  [
    {
      name: 'units_convert',
      title: 'Convert units',
      description:
        'Convert a numeric value from one unit to another. Supports length, mass, temperature, volume, data, speed and time.',
      parameters: {
        type: 'object',
        properties: {
          value: { type: 'number', description: 'The number to convert' },
          from: { type: 'string', description: 'Source unit, e.g. km, lb, c, gb' },
          to: { type: 'string', description: 'Target unit, e.g. mi, kg, f, mb' },
        },
        required: ['value', 'from', 'to'],
      },
      async run(args) {
        const n = Number(args.value);
        if (!Number.isFinite(n)) throw new Error('value must be a number');
        const norm = (u) => String(u ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
        const from = norm(args.from);
        const to = norm(args.to);
        if (!from || !to) throw new Error('from and to units are required');
        const temp = {
          c: { family: 'temp', toBase: (v) => v, fromBase: (v) => v },
          celsius: { family: 'temp', toBase: (v) => v, fromBase: (v) => v },
          f: { family: 'temp', toBase: (v) => ((v - 32) * 5) / 9, fromBase: (v) => (v * 9) / 5 + 32 },
          fahrenheit: { family: 'temp', toBase: (v) => ((v - 32) * 5) / 9, fromBase: (v) => (v * 9) / 5 + 32 },
          k: { family: 'temp', toBase: (v) => v - 273.15, fromBase: (v) => v + 273.15 },
          kelvin: { family: 'temp', toBase: (v) => v - 273.15, fromBase: (v) => v + 273.15 },
        };
        const units = {
          mm: ['length', 0.001], cm: ['length', 0.01], m: ['length', 1], km: ['length', 1000],
          in: ['length', 0.0254], inch: ['length', 0.0254], ft: ['length', 0.3048], foot: ['length', 0.3048],
          yd: ['length', 0.9144], mi: ['length', 1609.344], mile: ['length', 1609.344],
          mg: ['mass', 0.000001], g: ['mass', 0.001], kg: ['mass', 1], t: ['mass', 1000],
          oz: ['mass', 0.028349523125], lb: ['mass', 0.45359237], lbs: ['mass', 0.45359237], stone: ['mass', 6.35029318],
          ml: ['volume', 0.001], l: ['volume', 1], liter: ['volume', 1], litre: ['volume', 1],
          gal: ['volume', 3.785411784], gallon: ['volume', 3.785411784], cup: ['volume', 0.2365882365],
          b: ['data', 1], kb: ['data', 1000], mb: ['data', 1000000], gb: ['data', 1000000000], tb: ['data', 1000000000000],
          kib: ['data', 1024], mib: ['data', 1048576], gib: ['data', 1073741824], tib: ['data', 1099511627776],
          mps: ['speed', 1], kmh: ['speed', 0.2777777778], mph: ['speed', 0.44704], knot: ['speed', 0.5144444444], kt: ['speed', 0.5144444444],
          ms: ['time', 0.001], s: ['time', 1], sec: ['time', 1], min: ['time', 60], h: ['time', 3600], hr: ['time', 3600], day: ['time', 86400],
        };
        const a = temp[from] || (units[from] ? { family: units[from][0], toBase: (v) => v * units[from][1], fromBase: (v) => v / units[from][1] } : null);
        const b = temp[to] || (units[to] ? { family: units[to][0], toBase: (v) => v * units[to][1], fromBase: (v) => v / units[to][1] } : null);
        if (!a) throw new Error(`unknown unit: ${args.from}`);
        if (!b) throw new Error(`unknown unit: ${args.to}`);
        if (a.family !== b.family) throw new Error(`cannot convert ${a.family} to ${b.family}`);
        const out = b.fromBase(a.toBase(n));
        const rounded = Number(out.toPrecision(10));
        return `${n} ${args.from} = ${rounded} ${args.to}`;
      },
    },
    {
      name: 'units_list',
      title: 'List supported units',
      description: 'List the unit names supported by units_convert, grouped by category.',
      parameters: { type: 'object', properties: {} },
      async run() {
        return [
          'length: mm, cm, m, km, in, ft, yd, mi',
          'mass: mg, g, kg, t, oz, lb, stone',
          'temperature: c, f, k',
          'volume: ml, l, gal, cup',
          'data: b, kb, mb, gb, tb, kib, mib, gib, tib',
          'speed: mps, kmh, mph, knot',
          'time: ms, s, min, h, day',
        ].join('\n');
      },
    },
  ],
);

const WEATHER_CODES = {
  0: 'clear sky', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'freezing fog',
  51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain',
  71: 'light snow', 73: 'snow', 75: 'heavy snow', 80: 'rain showers', 81: 'rain showers', 82: 'violent rain showers',
  95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'severe thunderstorm',
};

async function geocodePlace(place) {
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=${encodeURIComponent(place)}`,
    { signal: AbortSignal.timeout(20_000) },
  );
  if (!res.ok) throw new Error(`geocoding failed (${res.status})`);
  const geo = await res.json();
  const hit = geo.results && geo.results[0];
  if (!hit) throw new Error(`could not find a place called "${place}"`);
  return hit;
}

const WEATHER_GROUP = makeGroup(
  'weather',
  'Weather',
  'Live weather comes from Open-Meteo. Use weather_current for current conditions and weather_forecast for daily forecasts instead of guessing, with a city or place name as location.',
  /\b(weather|forecast|temperature|raining|rain|snow|wind|humidity|storm|sunny|cloudy)\b/i,
  [
    {
      name: 'weather_current',
      title: 'Current weather',
      description: 'Current temperature, wind and conditions for a place.',
      parameters: {
        type: 'object',
        properties: {
          location: { type: 'string', description: 'City or place name, e.g. Seattle or Paris, France' },
          units: { type: 'string', enum: ['metric', 'imperial'], description: 'Units (default metric)' },
        },
        required: ['location'],
      },
      async run(args) {
        const place = String(args.location || '').trim();
        if (!place) throw new Error('location is required');
        const hit = await geocodePlace(place);
        const imperial = String(args.units || 'metric') === 'imperial';
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}` +
          '&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m' +
          `&temperature_unit=${imperial ? 'fahrenheit' : 'celsius'}` +
          `&wind_speed_unit=${imperial ? 'mph' : 'kmh'}` +
          '&timezone=auto';
        const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`weather lookup failed (${res.status})`);
        const data = await res.json();
        const cur = data.current || {};
        const deg = imperial ? '°F' : '°C';
        const speed = imperial ? 'mph' : 'km/h';
        const where = [hit.name, hit.admin1, hit.country].filter(Boolean).join(', ');
        return (
          `${where} — ${WEATHER_CODES[cur.weather_code] || 'conditions unknown'}\n` +
          `Temperature: ${cur.temperature_2m}${deg} (feels like ${cur.apparent_temperature}${deg})\n` +
          `Humidity: ${cur.relative_humidity_2m}%\n` +
          `Wind: ${cur.wind_speed_10m} ${speed}\n` +
          `Precipitation: ${cur.precipitation} mm\n` +
          `Local time: ${String(cur.time || '').replace('T', ' ')}`
        );
      },
    },
    {
      name: 'weather_forecast',
      title: 'Weather forecast',
      description: 'Daily high/low, rain chance and conditions for the next few days.',
      parameters: {
        type: 'object',
        properties: {
          location: { type: 'string', description: 'City or place name' },
          days: { type: 'integer', description: 'How many days (1-14, default 5)' },
          units: { type: 'string', enum: ['metric', 'imperial'], description: 'Units (default metric)' },
        },
        required: ['location'],
      },
      async run(args) {
        const place = String(args.location || '').trim();
        if (!place) throw new Error('location is required');
        const days = Math.max(1, Math.min(14, Number(args.days) || 5));
        const hit = await geocodePlace(place);
        const imperial = String(args.units || 'metric') === 'imperial';
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}` +
          '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum' +
          `&forecast_days=${days}&temperature_unit=${imperial ? 'fahrenheit' : 'celsius'}&timezone=auto`;
        const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`forecast lookup failed (${res.status})`);
        const data = await res.json();
        const daily = data.daily || {};
        const deg = imperial ? '°F' : '°C';
        const where = [hit.name, hit.admin1, hit.country].filter(Boolean).join(', ');
        const lines = (daily.time || []).map(
          (date, i) =>
            `${date}: ${WEATHER_CODES[daily.weather_code[i]] || '—'}, ${daily.temperature_2m_min[i]}–${daily.temperature_2m_max[i]}${deg}, ${daily.precipitation_probability_max[i] ?? 0}% rain (${daily.precipitation_sum[i] ?? 0} mm)`,
        );
        return `${where}\n${lines.join('\n')}`;
      },
    },
  ],
);

const WEB_GROUP = makeGroup(
  'web',
  'Web reader',
  'Web reader fetches a specific URL and returns clean readable text as web_read_url. Use it when the user gives a link or asks what a page says; it cannot search the web.',
  /https?:\/\/|www\.|\b(read (?:this|the) (?:page|url|link|website)|web ?page|fetch (?:this|the) (?:page|url|link)|what does (?:this|the) (?:page|site|link|article) say)\b/i,
  [
    {
      name: 'web_read_url',
      title: 'Read web page',
      description: 'Download a web page and return its main text without HTML markup.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'http(s) URL to read' },
          maxChars: { type: 'integer', description: 'Maximum characters to return (default 6000)' },
        },
        required: ['url'],
      },
      async run(args) {
        const raw = String(args.url || '').trim();
        if (!/^https?:\/\//i.test(raw)) throw new Error('url must start with http:// or https://');
        const maxChars = Math.max(500, Math.min(30_000, Number(args.maxChars) || 6000));
        const res = await fetch(raw, {
          headers: { Accept: 'text/html,application/xhtml+xml,text/plain' },
          signal: AbortSignal.timeout(25_000),
        });
        if (!res.ok) throw new Error(`page returned HTTP ${res.status}`);
        const type = String(res.headers.get('content-type') || '');
        if (!/text|html|json|xml/i.test(type)) throw new Error(`not a readable page (${type})`);
        let body = await res.text();
        if (/html/i.test(type) || /<html|<body/i.test(body.slice(0, 2000))) {
          body = body
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
            .replace(/<\/(p|div|li|h[1-6]|tr|section|article|header|footer)>/gi, '\n')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&#39;/gi, "'");
        }
        const text = body.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
        if (!text) throw new Error('the page had no readable text');
        return text.slice(0, maxChars) + (text.length > maxChars ? `\n… truncated (${text.length} chars total)` : '');
      },
    },
  ],
);

const WIKI_GROUP = makeGroup(
  'wiki',
  'Wikipedia',
  'Wikipedia tools provide article summaries and search results with links back to the article. Use wiki_summary for a direct topic and wiki_search when the exact title is unclear.',
  /\b(wikipedia|wiki)\b/i,
  [
    {
      name: 'wiki_summary',
      title: 'Wikipedia summary',
      description: 'Get the opening summary of a Wikipedia article.',
      parameters: {
        type: 'object',
        properties: {
          topic: { type: 'string', description: 'Article title or topic' },
          language: { type: 'string', description: 'Wikipedia language code (default en)' },
        },
        required: ['topic'],
      },
      async run(args) {
        const topic = String(args.topic || '').trim();
        if (!topic) throw new Error('topic is required');
        const lang = String(args.language || 'en').toLowerCase().replace(/[^a-z-]/g, '') || 'en';
        const res = await fetch(
          `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic.replace(/ /g, '_'))}`,
          {
            headers: { Accept: 'application/json', 'User-Agent': 'nova-wikipedia/1.0' },
            signal: AbortSignal.timeout(20_000),
          },
        );
        if (res.status === 404) return `No Wikipedia article found for "${topic}". Try wiki_search.`;
        if (!res.ok) throw new Error(`Wikipedia returned HTTP ${res.status}`);
        const data = await res.json();
        const text = String(data.extract || '').trim();
        if (!text) return 'That article has no summary text.';
        return `${data.title}\n${text}${data.content_urls?.desktop?.page ? `\n${data.content_urls.desktop.page}` : ''}`;
      },
    },
    {
      name: 'wiki_search',
      title: 'Search Wikipedia',
      description: 'Search Wikipedia and list matching article titles with short snippets.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search terms' },
          limit: { type: 'integer', description: 'Maximum results (default 5)' },
          language: { type: 'string', description: 'Wikipedia language code (default en)' },
        },
        required: ['query'],
      },
      async run(args) {
        const query = String(args.query || '').trim();
        if (!query) throw new Error('query is required');
        const limit = Math.max(1, Math.min(20, Number(args.limit) || 5));
        const lang = String(args.language || 'en').toLowerCase().replace(/[^a-z-]/g, '') || 'en';
        const res = await fetch(
          `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${limit}&srsearch=${encodeURIComponent(query)}`,
          {
            headers: { Accept: 'application/json', 'User-Agent': 'nova-wikipedia/1.0' },
            signal: AbortSignal.timeout(20_000),
          },
        );
        if (!res.ok) throw new Error(`Wikipedia returned HTTP ${res.status}`);
        const data = await res.json();
        const hits = data.query?.search ? data.query.search : [];
        if (!hits.length) return `No Wikipedia results for "${query}".`;
        return hits.map((hit) => `- ${hit.title}: ${String(hit.snippet || '').replace(/<[^>]+>/g, '')}`).join('\n');
      },
    },
  ],
);

const TIME_GROUP = makeGroup(
  'time',
  'Date & time',
  'Date & time tools answer clock and calendar questions exactly. Use time_now for the current time in a named time zone and days_between for exact date differences.',
  /\b(what time|current time|time (?:is it|in)\b|what(?:'s| is) the (?:date|time)|today'?s date|days? between|how many (?:days|weekdays|weeks)|date difference|time ?zone)\b/i,
  [
    {
      name: 'time_now',
      title: 'Current time',
      description: 'Current date and time in a named IANA time zone (default local).',
      parameters: {
        type: 'object',
        properties: {
          timeZone: { type: 'string', description: 'IANA zone, e.g. Europe/London or America/New_York' },
        },
      },
      async run(args) {
        const zone = String(args.timeZone || '').trim();
        const date = new Date();
        let resolvedZone = zone;
        if (zone) {
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(date);
          } catch {
            throw new Error(`unknown time zone "${zone}"`);
          }
        } else {
          resolvedZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        }
        const text = new Intl.DateTimeFormat('en-US', {
          timeZone: resolvedZone,
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          second: '2-digit',
          timeZoneName: 'short',
        }).format(date);
        return `${text} (${resolvedZone})\nISO: ${date.toISOString()}`;
      },
    },
    {
      name: 'days_between',
      title: 'Days between dates',
      description: 'Count whole days between two dates, optionally excluding weekends.',
      parameters: {
        type: 'object',
        properties: {
          start: { type: 'string', description: 'Start date, YYYY-MM-DD or any parseable date' },
          end: { type: 'string', description: 'End date, YYYY-MM-DD or any parseable date' },
          weekdaysOnly: { type: 'boolean', description: 'Skip Saturdays and Sundays' },
        },
        required: ['start', 'end'],
      },
      async run(args) {
        const start = Date.parse(String(args.start || ''));
        const end = Date.parse(String(args.end || ''));
        if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error('start and end must be valid dates');
        const day = 86_400_000;
        const sign = end >= start ? 1 : -1;
        const from = Math.min(start, end);
        const to = Math.max(start, end);
        let days = Math.round((to - from) / day);
        let label = `${days} day${days === 1 ? '' : 's'}`;
        if (args.weekdaysOnly === true) {
          let count = 0;
          for (let t = from; t < to; t += day) {
            const dow = new Date(t).getUTCDay();
            if (dow !== 0 && dow !== 6) count++;
          }
          days = count;
          label = `${count} weekday${count === 1 ? '' : 's'}`;
        }
        return `${label} between ${new Date(from).toISOString().slice(0, 10)} and ${new Date(to).toISOString().slice(0, 10)}${sign < 0 ? ' (end is earlier)' : ''}`;
      },
    },
  ],
);

function parseColor(input) {
  const value = String(input || '').trim().toLowerCase();
  let m = /^#?([0-9a-f]{3})$/.exec(value);
  if (m) {
    const h = m[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  m = /^#?([0-9a-f]{6})$/.exec(value);
  if (m) {
    const h = m[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(value);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  m = /^hsla?\(\s*(-?[\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/.exec(value);
  if (m) return hslToRgb(Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100);
  throw new Error('could not read that color — use #rrggbb, rgb(...) or hsl(...)');
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

function hslToRgb(h, s, l) {
  h = ((((h % 360) + 360) % 360) / 360);
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(hue(h + 1 / 3) * 255), Math.round(hue(h) * 255), Math.round(hue(h - 1 / 3) * 255)];
}

function rgbHex(rgb) {
  return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

const COLOR_GROUP = makeGroup(
  'color',
  'Color tools',
  'Color tools convert colors between hex, RGB and HSL and build palettes. Use them for design or CSS questions instead of estimating color values.',
  /\b(colou?r (?:convert|conversion|code|value|palette|scheme|picker)|convert (?:a |the )?colou?r|palette|hex colou?r|rgb\(|hsl\(|#[0-9a-f]{3,6}\b|tints?|shades?|complementary|analogous|triadic|monochrome)\b/i,
  [
    {
      name: 'color_convert',
      title: 'Convert color',
      description: 'Convert a color between hex, rgb() and hsl().',
      parameters: {
        type: 'object',
        properties: {
          color: { type: 'string', description: 'Color as #rrggbb, rgb(255,136,0) or hsl(30,100%,50%)' },
        },
        required: ['color'],
      },
      async run(args) {
        const rgb = parseColor(args.color);
        const hsl = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        return JSON.stringify(
          {
            hex: rgbHex(rgb),
            rgb: `rgb(${rgb.join(', ')})`,
            hsl: `hsl(${hsl[0]}, ${hsl[1]}%, ${hsl[2]}%)`,
            channels: { r: rgb[0], g: rgb[1], b: rgb[2], h: hsl[0], s: hsl[1], l: hsl[2] },
          },
          null,
          2,
        );
      },
    },
    {
      name: 'color_palette',
      title: 'Build palette',
      description: 'Build a color palette from a base color: complementary, analogous, triadic, monochrome or tints.',
      parameters: {
        type: 'object',
        properties: {
          color: { type: 'string', description: 'Base color as #rrggbb' },
          scheme: {
            type: 'string',
            enum: ['complementary', 'analogous', 'triadic', 'monochrome', 'tints'],
            description: 'Palette style',
          },
        },
        required: ['color'],
      },
      async run(args) {
        const value = String(args.color || '').trim().replace(/^#/, '');
        const m = /^([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
        if (!m) throw new Error('color must be a hex value like #7c8aff');
        const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
        const base = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
        const [hue, sat, light] = rgbToHsl(base[0], base[1], base[2]);
        const scheme = String(args.scheme || 'analogous').toLowerCase();
        const shifts = {
          complementary: [0, 180],
          analogous: [-30, 0, 30],
          triadic: [0, 120, 240],
          monochrome: [0, 0, 0],
          tints: [0, 0, 0, 0, 0],
        };
        if (!shifts[scheme]) throw new Error('scheme must be complementary, analogous, triadic, monochrome or tints');
        const out = shifts[scheme].map((shift, i) => {
          let l = light;
          if (scheme === 'monochrome') l = Math.max(0.12, Math.min(0.88, light + (i - 1) * 0.18));
          if (scheme === 'tints') l = Math.max(0.12, Math.min(0.9, 0.18 + i * 0.16));
          return rgbHex(hslToRgb(hue + shift, sat, l));
        });
        return `${scheme}: ${out.join(', ')} (base ${rgbHex(base)})`;
      },
    },
  ],
);

const ROBLOX_PROJECTS = () =>
  process.env.NOVA_ROBLOX_PROJECTS_DIR || path.join(os.homedir(), 'Documents', 'Nova Roblox');
const ROBLOX_PLUGINS = () => process.env.NOVA_ROBLOX_PLUGINS_DIR || defaultRobloxPluginsDir();

const ROBLOX_GROUP = makeGroup(
  'roblox',
  'Roblox Studio',
  'Roblox Studio works with a real Roblox Studio install. Use roblox_status first to see whether the bridge is connected. roblox_install_bridge writes the companion plugin into the Studio Plugins folder; the user then restarts Studio and enables Allow HTTP Requests under Game Settings → Security. roblox_studio talks to the open place (ping, tree, inspect, script, create_part, set_properties, create_script, delete, select, selection). roblox_list_plugins and roblox_list_places inspect local folders; roblox_save_script writes Luau files to Documents/Nova Roblox.',
  /\b(roblox|rbxlx?|studio|luau|create[_-]?part|spawnlocation|allow http requests|place file)\b/i,
  [
    {
      name: 'roblox_status',
      title: 'Roblox bridge status',
      description: 'Check whether Roblox Studio is connected to Nova and where the companion plugin lives.',
      parameters: { type: 'object', properties: {} },
      async run() {
        const pluginsDir = path.resolve(ROBLOX_PLUGINS());
        const info = await robloxBridgeStatus({ pluginsDir });
        info.projectsDir = path.resolve(ROBLOX_PROJECTS());
        info.installedPlugins = [];
        try {
          for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
            if (entry.isFile() && /\.(lua|luau|rbxm|rbxmx)$/i.test(entry.name)) info.installedPlugins.push(entry.name);
          }
        } catch (err) {
          info.pluginsDirError = err.message;
        }
        return JSON.stringify(info, null, 2);
      },
    },
    {
      name: 'roblox_install_bridge',
      title: 'Install Studio bridge',
      description: 'Write the Nova companion plugin into the Roblox Studio Plugins folder.',
      parameters: { type: 'object', properties: {} },
      risky: true,
      async run() {
        const result = await robloxInstallBridge({ pluginsDir: path.resolve(ROBLOX_PLUGINS()) });
        return JSON.stringify(result, null, 2);
      },
    },
    {
      name: 'roblox_list_plugins',
      title: 'List installed Studio plugins',
      description: 'List plugin files already installed in the Roblox Studio Plugins folder.',
      parameters: { type: 'object', properties: {} },
      async run() {
        const dir = path.resolve(ROBLOX_PLUGINS());
        if (!isDir(dir)) return `No Plugins folder yet at ${dir}. Run roblox_install_bridge to create it.`;
        const files = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).slice(0, 200);
        if (!files.length) return `The Plugins folder is empty: ${dir}`;
        return files
          .map((e) => {
            const size = fs.statSync(path.join(dir, e.name)).size;
            return `${e.name}  (${Math.max(1, Math.round(size / 1024))} KB)`;
          })
          .join('\n');
      },
    },
    {
      name: 'roblox_list_places',
      title: 'List local place files',
      description: 'Find .rbxl/.rbxlx place files under the Roblox documents folder.',
      parameters: {
        type: 'object',
        properties: { limit: { type: 'integer', description: 'Maximum files to list (default 40)' } },
      },
      async run(args) {
        const root = path.resolve(path.join(os.homedir(), 'Documents', 'Roblox'));
        if (!isDir(root)) return `No Roblox documents folder at ${root}.`;
        const limit = Math.max(1, Math.min(200, Number(args.limit) || 40));
        const found = [];
        const walk = (dir, depth) => {
          if (found.length >= limit || depth > 5) return;
          let entries = [];
          try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
          } catch {
            return;
          }
          for (const entry of entries) {
            if (entry.name.startsWith('.')) continue;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full, depth + 1);
            else if (entry.isFile() && /\.(rbxl|rbxlx)$/i.test(entry.name)) found.push(full);
          }
        };
        walk(root, 0);
        if (!found.length) return `No place files found under ${root}.`;
        return found.map((file) => path.relative(root, file)).join('\n');
      },
    },
    {
      name: 'roblox_studio',
      title: 'Talk to Roblox Studio',
      description:
        'Run an action in the open Roblox Studio place: ping, tree, inspect, script, create_part, set_properties, create_script, delete, select, selection.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['ping', 'tree', 'inspect', 'script', 'create_part', 'set_properties', 'create_script', 'delete', 'select', 'selection'],
            description: 'What to do in Studio',
          },
          path: { type: 'string', description: 'Instance path, e.g. Workspace/Baseplate' },
          parent: { type: 'string', description: 'Parent path for create actions (default Workspace)' },
          name: { type: 'string', description: 'Instance name for create actions' },
          className: { type: 'string', description: 'Instance class for create_part, e.g. Part or SpawnLocation' },
          type: { type: 'string', enum: ['Script', 'LocalScript', 'ModuleScript'], description: 'Script type' },
          source: { type: 'string', description: 'Luau source for create_script' },
          properties: { type: 'object', description: 'Properties for set_properties' },
          position: { type: 'array', items: { type: 'number' }, description: '[x, y, z] for create_part' },
          size: { type: 'array', items: { type: 'number' }, description: '[x, y, z] for create_part' },
          color: { type: 'string', description: 'Hex color for create_part, e.g. #ff8800' },
          depth: { type: 'integer', description: 'Tree depth (1-6)' },
        },
        required: ['action'],
      },
      risky: true,
      async run(args) {
        const map = {
          ping: 'ping',
          tree: 'tree',
          inspect: 'get',
          script: 'get_script',
          create_part: 'create_part',
          set_properties: 'set_properties',
          create_script: 'create_script',
          delete: 'delete',
          select: 'select',
          selection: 'selection',
        };
        const action = String(args.action || '').toLowerCase();
        const tool = map[action];
        if (!tool) throw new Error(`unknown action "${action}"`);
        const payload = {};
        for (const key of ['path', 'parent', 'name', 'className', 'type', 'source', 'properties', 'position', 'size', 'color', 'depth']) {
          if (args[key] !== undefined && args[key] !== null && args[key] !== '') payload[key] = args[key];
        }
        const result = await robloxBridgeCommand(tool, payload, 15_000);
        return JSON.stringify(result, null, 2);
      },
    },
    {
      name: 'roblox_save_script',
      title: 'Save Luau script',
      description: 'Write a Luau script file into the local Roblox project folder (Documents/Nova Roblox).',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'File name or relative path, e.g. src/CoinSpin.lua' },
          source: { type: 'string', description: 'Luau source code' },
        },
        required: ['path', 'source'],
      },
      risky: true,
      async run(args) {
        const root = path.resolve(ROBLOX_PROJECTS());
        const rel = String(args.path || '').trim().replace(/^[\/\\]+/, '');
        if (!rel) throw new Error('path is required');
        const withExt = /\.(lua|luau|txt)$/i.test(rel) ? rel : `${rel}.lua`;
        const file = path.resolve(path.join(root, withExt));
        if (file !== root && !file.startsWith(root + path.sep)) throw new Error('path must stay inside the project folder');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, String(args.source || ''), 'utf8');
        const lines = String(args.source || '').split(/\r?\n/).length;
        return `Saved ${path.relative(root, file)} (${lines} lines) in ${root}.`;
      },
    },
  ],
);

/* ------------------------------------------------------------------ */
/* Accounts group (per-bot app accounts)                               */
/* ------------------------------------------------------------------ */

const ACCOUNTS_GROUP = {
  id: 'accounts',
  name: 'Your accounts',
  prompt: ACCOUNTS_PROMPT,
  intent:
    /\b(accounts?|connected apps?|connect(?:ed)? (?:apps?|accounts?)|sign ?in|log ?in|login|oauth|credentials?|my (?:gmail|google|email|github|slack|drive|calendar)|your (?:own )?(?:account|email|gmail|google|github|slack|drive|calendar)|own (?:account|email|google|gmail|github|slack|drive)|switch (?:account|email)|which (?:account|email)|active account|use (?:my|your) (?:account|email|gmail|google|github|slack)|(?:google|gmail|outlook|microsoft|github|slack|discord|notion)\s+account)\b/i,
  tools: [
    {
      group: 'accounts',
      name: ACCOUNTS_TOOL.name,
      title: ACCOUNTS_TOOL.title,
      description: ACCOUNTS_TOOL.description,
      parameters: ACCOUNTS_TOOL.parameters,
      risky: false,
      run: ACCOUNTS_TOOL.run,
    },
  ],
};

const GROUPS = [
  OBSIDIAN_GROUP,
  NOTES_GROUP,
  TEXT_GROUP,
  UNITS_GROUP,
  WEATHER_GROUP,
  WEB_GROUP,
  WIKI_GROUP,
  TIME_GROUP,
  COLOR_GROUP,
  ROBLOX_GROUP,
  ACCOUNTS_GROUP,
];

const BY_NAME = new Map();
const RISKY = new Set();
for (const group of GROUPS) {
  for (const tool of group.tools) {
    BY_NAME.set(tool.name, tool);
    if (tool.risky) RISKY.add(tool.name);
  }
}

export const BUILTIN_TOOL_NAMES = [...BY_NAME.keys()];
export const BUILTIN_GROUP_IDS = GROUPS.map((g) => g.id);

export function isBuiltinTool(name) {
  return BY_NAME.has(String(name || ''));
}

export function isBuiltinRiskyTool(name) {
  return RISKY.has(String(name || ''));
}

function toSchema(tool) {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: `${tool.group} · ${tool.description}`,
      parameters: tool.parameters,
    },
  };
}

/**
 * Pick built-in tool groups relevant to this message.
 * Returns OpenAI-style schemas plus prompt guidance for just those groups.
 * `obsidian` overrides the on-disk readiness check (tests, callers that know).
 */
export function selectBuiltins(text, { includeAccounts = false, obsidian = undefined } = {}) {
  const source = String(text ?? '');
  const obsidianOnDisk = obsidian === undefined ? obsidianReady() : Boolean(obsidian);
  const matched = [];
  for (const group of GROUPS) {
    let on = false;
    if (group.id === 'accounts') on = includeAccounts || group.intent.test(source);
    else if (group.id === 'obsidian') on = obsidianIntent(source, obsidianOnDisk);
    else on = group.intent.test(source);
    if (on) matched.push(group);
  }
  // Obsidian (and other vault note requests) already cover "notes"; avoid
  // offering the separate quick-notes group unless the user said "Nova notes".
  if (matched.some((g) => g.id === 'obsidian') && !/\bnova notes?\b/i.test(source)) {
    const i = matched.findIndex((g) => g.id === 'notes');
    if (i >= 0) matched.splice(i, 1);
  }
  const schemas = [];
  const guidance = [];
  for (const group of matched) {
    const tools = group.tools.map((t) => t.name);
    schemas.push(...group.tools.map(toSchema));
    guidance.push({ id: group.id, name: group.name, prompt: group.prompt, tools });
  }
  return { schemas, guidance, groups: matched.map((g) => g.id) };
}

/** Run a built-in tool. Always resolves to text; errors start with "error:". */
export async function runBuiltinTool(name, args = {}, ctx = {}) {
  if (GREETINGS.has(String(name || '').toLowerCase())) return 'error: unknown tool';
  const tool = BY_NAME.get(String(name || ''));
  if (!tool) return `error: unknown tool "${name}"`;
  try {
    const result = await tool.run(args && typeof args === 'object' ? args : {}, ctx);
    return String(result ?? '');
  } catch (err) {
    return `error: ${err?.message ?? String(err)}`;
  }
}
