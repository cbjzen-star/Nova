import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { HOME } from './store.js';
import { confine, nowIso, truncate } from './util.js';

/**
 * Devices — local mobile automation integrations.
 *
 * Detects the iOS simulator (xcrun simctl), Android (adb) and Maestro so the
 * bot can get a real `device` tool when Settings → Devices → Enable device
 * tools is on. Maestro can be installed from the Devices screen: the button
 * downloads the official GitHub release zip, verifies Java 17+ is available,
 * extracts it under ~/.noru/tools/maestro and re-detects. No remote shell
 * script is piped into an interpreter and no user-supplied command is run.
 *
 * Tests / portable installs can point at fixtures with env overrides:
 *   NORU_DEVICE_IOS_BIN, NORU_DEVICE_ADB_BIN, NORU_DEVICE_MAESTRO_BIN,
 *   NORU_JAVA_BIN, NORU_MAESTRO_INSTALL_DIR
 */

export const MAESTRO_ZIP_URL =
  'https://github.com/mobile-dev-inc/maestro/releases/latest/download/maestro.zip';
export const MAESTRO_TOOLS_DIR = path.join(HOME, 'tools', 'maestro');
const DETECT_CACHE_MS = 15_000;
const MAX_COMMAND_OUT = 20_000;

const DEVICE_NAME = {
  ios: 'iOS simulator',
  android: 'Android (adb)',
  maestro: 'Maestro',
};

export function deviceError(message, status = 400, code = 'device_error') {
  return Object.assign(new Error(message), { status, code });
}

/* ------------------------------------------------------------------ */
/* Locating executables                                                */
/* ------------------------------------------------------------------ */

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findOnPath(command, env = process.env, platform = process.platform) {
  if (!command) return '';
  const hasSep = /[\\/]/.test(command);
  if (hasSep) {
    const abs = path.resolve(command);
    if (isFile(abs)) return abs;
  }
  const pathVal = String(env.PATH ?? env.Path ?? process.env.PATH ?? '');
  const dirs = pathVal.split(path.delimiter).filter(Boolean);
  const exts =
    platform === 'win32'
      ? String(env.PATHEXT || '.EXE;.CMD;.BAT;.COM')
          .split(';')
          .filter(Boolean)
      : [''];
  const names = platform === 'win32' && !/\.[a-z0-9]+$/i.test(command)
    ? exts.map((e) => `${command}${e.toLowerCase()}`).concat(exts.map((e) => `${command}${e}`))
    : [command];
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (isFile(candidate)) return candidate;
    }
  }
  return '';
}

function resolveOverride(env, key) {
  const raw = String(env[key] || '').trim();
  if (!raw) return { set: false, path: '' };
  const p = findOnPath(raw, env) || (isFile(raw) ? path.resolve(raw) : '');
  return { set: true, path: p };
}

function resolveMaestro(env = process.env, platform = process.platform) {
  const override = resolveOverride(env, 'NORU_DEVICE_MAESTRO_BIN');
  if (override.set) return override.path;
  const onPath = findOnPath('maestro', env, platform);
  if (onPath) return onPath;
  const toolsDir = env.NORU_MAESTRO_INSTALL_DIR
    ? path.resolve(String(env.NORU_MAESTRO_INSTALL_DIR))
    : MAESTRO_TOOLS_DIR;
  const installed = findMaestroIn(path.join(toolsDir, 'current'), 6);
  if (installed) return installed;
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(toolsDir, 'install.json'), 'utf8'));
    if (meta?.bin && isFile(meta.bin)) return meta.bin;
  } catch {
    /* not installed through the app yet */
  }
  const homeMaestro = path.join(HOME, '.maestro', 'bin', platform === 'win32' ? 'maestro.bat' : 'maestro');
  if (isFile(homeMaestro)) return homeMaestro;
  return '';
}

function resolveAdb(env = process.env, platform = process.platform) {
  const override = resolveOverride(env, 'NORU_DEVICE_ADB_BIN');
  if (override.set) return override.path;
  const exe = platform === 'win32' ? 'adb.exe' : 'adb';
  for (const key of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) {
    const root = String(env[key] || '').trim();
    if (!root) continue;
    const candidate = path.join(root, 'platform-tools', exe);
    if (isFile(candidate)) return candidate;
  }
  return findOnPath('adb', env, platform);
}

function resolveIos(env = process.env, platform = process.platform) {
  const override = resolveOverride(env, 'NORU_DEVICE_IOS_BIN');
  if (override.set) return override.path;
  if (platform !== 'darwin') return '';
  return findOnPath('xcrun', env, platform);
}

/* ------------------------------------------------------------------ */
/* Small process runner (never uses a shell)                           */
/* ------------------------------------------------------------------ */

export function runCommand(cmd, args = [], { timeout = 4000, env = process.env, cwd } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let settled = false;
    let child;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    try {
      child = spawn(cmd, args, {
        cwd,
        env,
        windowsHide: true,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      resolve({ ok: false, code: -1, out: String(err?.message || err) });
      return;
    }
    child.stdout?.on('data', (d) => {
      if (out.length < MAX_COMMAND_OUT) out += d.toString();
    });
    child.stderr?.on('data', (d) => {
      if (out.length < MAX_COMMAND_OUT) out += d.toString();
    });
    child.on('error', (err) => {
      finish({ ok: false, code: -1, out: `spawn failed: ${err?.message || err}` });
    });
    child.on('close', (code) => finish({ ok: code === 0, code: code ?? -1, out }));
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already dead */
      }
      finish({ ok: false, code: -1, out: `${out}\ntimed out` });
    }, timeout);
    timer.unref?.();
  });
}

/* ------------------------------------------------------------------ */
/* Detection                                                           */
/* ------------------------------------------------------------------ */

let detectCache = { at: 0, key: '', value: null };
let detectRefresh = { key: '', promise: null };
let detectEpoch = 0;
const DETECT_STALE_MS = 5 * 60_000;

export function invalidateDevicesCache() {
  detectEpoch++;
  detectCache = { at: 0, key: '', value: null };
  detectRefresh = { key: '', promise: null };
}

function parseVersion(out) {
  const text = String(out || '');
  // Prefer a dotted semantic version, then any standalone number.
  const semver = /\b(\d+\.\d+(?:\.\d+)*)\b/.exec(text);
  if (semver) return semver[1];
  const num = /\b(\d{2,})\b/.exec(text);
  return num ? num[1] : '';
}

async function probeDevice(kind, bin, { env, platform, run }) {
  const installed = Boolean(bin);
  let version = '';
  let detail = '';
  if (installed) {
    const versionCmd =
      kind === 'android'
        ? [bin, ['version']]
        : kind === 'ios'
          ? [bin, ['simctl', 'list', 'devices', 'booted', '--json']]
          : [bin, ['--version']];
    try {
      const res = await run(versionCmd[0], versionCmd[1], { timeout: 2500, env, platform });
      if (res?.ok) {
        if (kind === 'ios') {
          // Booted simulator list is JSON; its presence proves simctl works.
          version = '';
          detail = 'xcrun simctl ready';
        } else {
          version = parseVersion(res.out);
        }
      }
    } catch {
      /* detection is just the binary being present; version is best-effort */
    }
  }
  const entry = {
    id: kind,
    name: DEVICE_NAME[kind],
    installed,
    detected: installed,
    version,
    path: bin || '',
    label: installed ? (version ? `Detected · ${version}` : 'Detected') : 'Not detected',
    detail,
  };
  if (kind === 'ios' && !installed) {
    entry.hint =
      platform === 'darwin'
        ? 'Install Xcode and its command line tools to enable the iOS simulator.'
        : 'iOS simulator is only available on macOS with Xcode.';
  } else if (kind === 'android' && !installed) {
    entry.hint = 'Install Android platform-tools (adb) or set ANDROID_HOME.';
  } else if (kind === 'maestro' && !installed) {
    entry.hint = 'Install Maestro (requires Java 17+) to run mobile flows.';
  }
  return entry;
}

function refreshDevices({ env, platform, run, key, force = false }) {
  if (!force && detectRefresh.promise && detectRefresh.key === key) return detectRefresh.promise;
  detectEpoch++;
  const epoch = detectEpoch;
  let promise;
  promise = (async () => {
    const iosBin = resolveIos(env, platform);
    const adbBin = resolveAdb(env, platform);
    const maestroBin = resolveMaestro(env, platform);
    const [ios, android, maestro] = await Promise.all([
      probeDevice('ios', iosBin, { env, platform, run }),
      probeDevice('android', adbBin, { env, platform, run }),
      probeDevice('maestro', maestroBin, { env, platform, run }),
    ]);
    const java = await checkJava({ env, platform, run }).catch(() => ({ ok: false, version: '' }));
    const value = {
      ios,
      android,
      maestro,
      detected: { ios: ios.installed, android: android.installed, maestro: maestro.installed },
      anyDetected: ios.installed || android.installed || maestro.installed,
      devices: [ios, android, maestro],
      java: { ok: java.ok === true, version: java.version || '' },
      platform,
      checkedAt: nowIso(),
    };
    if (detectEpoch === epoch) detectCache = { at: Date.now(), key, value };
    return value;
  })().finally(() => {
    if (detectRefresh.promise === promise) detectRefresh = { key: '', promise: null };
  });
  detectRefresh = { key, promise };
  return promise;
}

/**
 * Detect installed device integrations. Results are cached briefly; pass
 * `refresh: true` to force a fresh probe. Never throws.
 */
export async function detectDevices({
  refresh = false,
  env = process.env,
  platform = process.platform,
  run = runCommand,
} = {}) {
  const key = JSON.stringify([
    platform,
    env.PATH ?? env.Path ?? '',
    env.PATHEXT ?? '',
    env.ANDROID_HOME ?? '',
    env.ANDROID_SDK_ROOT ?? '',
    env.NORU_DEVICE_IOS_BIN ?? '',
    env.NORU_DEVICE_ADB_BIN ?? '',
    env.NORU_DEVICE_MAESTRO_BIN ?? '',
    env.NORU_MAESTRO_INSTALL_DIR ?? '',
  ]);
  if (!refresh && detectCache.value && detectCache.key === key) {
    const age = Date.now() - detectCache.at;
    if (age < DETECT_CACHE_MS) return detectCache.value;
    if (age < DETECT_STALE_MS) {
      // Stale-while-revalidate: return recent detection immediately and probe
      // in the background so tool setup never blocks a chat reply.
      void refreshDevices({ env, platform, run, key }).catch(() => {});
      return detectCache.value;
    }
  }
  return refreshDevices({ env, platform, run, key, force: refresh });
}

/* ------------------------------------------------------------------ */
/* Java prerequisite + Maestro install                                 */
/* ------------------------------------------------------------------ */

export async function checkJava({ env = process.env, platform = process.platform, run = runCommand } = {}) {
  const override = resolveOverride(env, 'NORU_JAVA_BIN');
  let bin = override.set ? override.path : '';
  if (!override.set) {
    const javaHome = String(env.JAVA_HOME || '').trim();
    if (javaHome) {
      const candidate = path.join(javaHome, 'bin', platform === 'win32' ? 'java.exe' : 'java');
      if (isFile(candidate)) bin = candidate;
    }
  }
  if (!bin) bin = findOnPath('java', env, platform);
  if (!bin) {
    return {
      ok: false,
      version: '',
      code: 'java_required',
      message: 'Maestro needs Java 17 or newer. Install Java 17+ (and set JAVA_HOME), then try again.',
    };
  }
  let res;
  try {
    res = await run(bin, ['-version'], { timeout: 5000, env, platform });
  } catch (err) {
    res = { ok: false, out: String(err?.message || err) };
  }
  const text = String(res?.out || '');
  const m = /version\s+"?(\d+)(?:\.(\d+))?/i.exec(text) || /\b(\d+)(?:\.(\d+))?\.\d+/.exec(text);
  let major = 0;
  if (m) {
    major = Number(m[1]) === 1 ? Number(m[2]) : Number(m[1]);
  }
  if (!major) {
    return {
      ok: false,
      version: '',
      code: 'java_unverified',
      message: `Could not verify Java 17+ (${bin}${res?.ok === false ? ` failed: ${String(res?.out || '').trim().slice(0, 160)}` : ' produced no version'}). Install Java 17+ and set JAVA_HOME, then try again.`,
    };
  }
  if (major < 17) {
    return {
      ok: false,
      version: String(major),
      code: 'java_required',
      message: `Maestro needs Java 17 or newer (found Java ${major}). Update Java and set JAVA_HOME, then try again.`,
    };
  }
  return { ok: true, version: String(major), path: bin };
}

function findMaestroIn(root, maxDepth = 6) {
  if (!root || !fs.existsSync(root)) return '';
  const names = ['maestro.bat', 'maestro.exe', 'maestro.cmd', 'maestro'];
  const exts =
    process.platform === 'win32' ? new Set(['.bat', '.cmd', '.exe', '.ps1']) : new Set(['']);
  let visited = 0;
  const walk = (dir, depth) => {
    if (depth > maxDepth || visited > 800) return '';
    visited++;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return '';
    }
    const files = entries.filter((e) => e.isFile());
    for (const wanted of names) {
      const hit = files.find((e) => e.name.toLowerCase() === wanted.toLowerCase());
      if (hit) {
        if (wanted === 'maestro' && process.platform === 'win32' && !exts.has(path.extname(hit.name).toLowerCase())) {
          /* still usable if it is the only file, but prefer wrappers above */
        }
        return path.join(dir, hit.name);
      }
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const found = walk(path.join(dir, e.name), depth + 1);
      if (found) return found;
    }
    return '';
  };
  return walk(root, 0);
}

function escapePsSingle(value) {
  return String(value || '').replace(/'/g, "''");
}

async function extractZip(zipPath, dest, { run, env, platform }) {
  fs.mkdirSync(dest, { recursive: true });
  if (platform === 'win32') {
    const tar = await run('tar.exe', ['-xf', zipPath, '-C', dest], { timeout: 180_000, env, platform });
    if (tar.ok) return;
    const ps = await run(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `Expand-Archive -LiteralPath '${escapePsSingle(zipPath)}' -DestinationPath '${escapePsSingle(dest)}' -Force`,
      ],
      { timeout: 180_000, env, platform },
    );
    if (ps.ok) return;
    throw deviceError(`Could not extract the Maestro archive: ${truncate(String(ps.out || tar.out || 'extract failed'), 300)}`, 502, 'install_failed');
  }
  const unzip = await run('unzip', ['-q', '-o', zipPath, '-d', dest], { timeout: 180_000, env, platform });
  if (unzip.ok) return;
  const tar = await run('tar', ['-xf', zipPath, '-C', dest], { timeout: 180_000, env, platform });
  if (tar.ok) return;
  throw deviceError(`Could not extract the Maestro archive: ${truncate(String(unzip.out || tar.out || 'extract failed'), 300)}`, 502, 'install_failed');
}

async function downloadMaestroZip({ fetchImpl, url, dest, timeoutMs = 600_000 }) {
  let res;
  try {
    res = await fetchImpl(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': 'nova-desktop' },
    });
  } catch (err) {
    throw deviceError(`Could not download Maestro: ${err?.message || err}. Check your internet connection and try again.`, 502, 'download_failed');
  }
  if (!res.ok || !res.body) {
    throw deviceError(`Could not download Maestro from GitHub (HTTP ${res.status}). Try again later.`, 502, 'download_failed');
  }
  const part = `${dest}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(part));
    fs.renameSync(part, dest);
  } catch (err) {
    try {
      fs.rmSync(part, { force: true });
    } catch {
      /* ignore */
    }
    throw deviceError(`Maestro download failed: ${err?.message || err}`, 502, 'download_failed');
  }
  let size = 0;
  try {
    size = fs.statSync(dest).size;
  } catch {
    /* ignore */
  }
  if (size < 1024) {
    try {
      fs.rmSync(dest, { force: true });
    } catch {
      /* ignore */
    }
    throw deviceError('Maestro download was empty or incomplete. Try again.', 502, 'download_failed');
  }
  return { path: dest, bytes: size };
}

let installInFlight = null;

/**
 * Install (or repair) Maestro using the official release zip.
 * Injectable dependencies make this testable without network/Java:
 *   { env, platform, run, fetchImpl, extract, download, toolsDir }
 */
export async function installMaestro(opts = {}) {
  if (installInFlight) return installInFlight;
  const task = (async () => {
    const env = opts.env || process.env;
    const platform = opts.platform || process.platform;
    const run = opts.run || runCommand;
    const fetchImpl = opts.fetchImpl || globalThis.fetch;
    const toolsDir = opts.toolsDir
      ? path.resolve(opts.toolsDir)
      : env.NORU_MAESTRO_INSTALL_DIR
        ? path.resolve(String(env.NORU_MAESTRO_INSTALL_DIR))
        : MAESTRO_TOOLS_DIR;

    const java = await checkJava({ env, platform, run });
    if (!java.ok) throw deviceError(java.message, 400, java.code);

    fs.mkdirSync(toolsDir, { recursive: true });
    const zipPath = path.join(toolsDir, 'maestro.zip');
    const download = opts.download || downloadMaestroZip;
    const dl = await download({
      fetchImpl,
      url: MAESTRO_ZIP_URL,
      dest: zipPath,
      timeoutMs: opts.timeoutMs || 600_000,
    });

    const staging = path.join(toolsDir, 'staging');
    fs.rmSync(staging, { recursive: true, force: true });
    fs.mkdirSync(staging, { recursive: true });
    const extract = opts.extract || extractZip;
    try {
      await extract(zipPath, staging, { run, env, platform });
    } catch (err) {
      fs.rmSync(staging, { recursive: true, force: true });
      if (err?.status) throw err;
      throw deviceError(`Could not extract the Maestro archive: ${err?.message || err}`, 502, 'install_failed');
    }
    const found = findMaestroIn(staging, 6);
    if (!found) {
      fs.rmSync(staging, { recursive: true, force: true });
      throw deviceError('The Maestro archive did not contain the maestro CLI.', 502, 'install_failed');
    }
    const current = path.join(toolsDir, 'current');
    fs.rmSync(current, { recursive: true, force: true });
    fs.renameSync(staging, current);
    const rel = path.relative(staging, found);
    const bin = path.join(current, rel);
    let version = '';
    try {
      const res = await run(bin, ['--version'], { timeout: 4000, env, platform });
      if (res?.ok) version = parseVersion(res.out);
    } catch {
      /* best effort */
    }
    try {
      fs.writeFileSync(
        path.join(toolsDir, 'install.json'),
        JSON.stringify({ installedAt: nowIso(), bin, version, source: MAESTRO_ZIP_URL }, null, 2),
        'utf8',
      );
    } catch {
      /* ignore */
    }
    invalidateDevicesCache();
    const detection = await detectDevices({ refresh: true, env, platform });
    return {
      ok: true,
      installed: true,
      bin,
      version,
      bytes: dl?.bytes ?? null,
      java: java.version,
      devices: detection,
    };
  })();
  installInFlight = task;
  try {
    return await task;
  } finally {
    if (installInFlight === task) installInFlight = null;
  }
}

/* ------------------------------------------------------------------ */
/* Agent tool: device                                                  */
/* ------------------------------------------------------------------ */

export const DEVICE_ACTIONS = ['status', 'list', 'run_flow'];

function deviceSummaryLines(info) {
  return [info.ios, info.android, info.maestro].map(
    (d) => `${d.name}: ${d.installed ? d.label || 'Detected' : 'Not detected'}${d.path ? ` (${d.path})` : ''}`,
  );
}

export async function runDeviceTool(args = {}, { bot, workspace, settings } = {}) {
  if (!bot?.id) return 'error: no bot for device tools';
  if (settings && settings.deviceTools === false) {
    return 'error: Device tools are turned off in Settings → Devices. Ask the user to enable them there.';
  }
  const action = String(args.action || 'status').toLowerCase();
  try {
    const info = await detectDevices({ refresh: true });
    if (!info.anyDetected) {
      return `error: No device integration is detected. iOS simulator needs macOS + Xcode, Android needs adb, and Maestro can be installed from Settings → Devices.\n${deviceSummaryLines(info).join('\n')}`;
    }
    if (action === 'status') {
      return [
        'Device tools are enabled.',
        ...deviceSummaryLines(info),
        `Java 17+ for Maestro: ${info.java?.ok ? `yes (Java ${info.java.version || '17+'})` : 'no / not verified'}`,
      ].join('\n');
    }
    if (action === 'list') {
      const parts = [];
      if (info.android.installed) {
        const res = await runCommand(info.android.path, ['devices', '-l'], { timeout: 8000 });
        parts.push(`Android (adb):\n${truncate(String(res.out || '(no output)').trim(), 3000) || '(no devices)'}`);
      } else {
        parts.push('Android (adb): not detected');
      }
      if (info.ios.installed) {
        const res =
          process.platform === 'darwin'
            ? await runCommand(info.ios.path, ['simctl', 'list', 'devices', 'booted'], { timeout: 8000 })
            : { ok: false, out: 'iOS simulator is only available on macOS.' };
        parts.push(`iOS simulator:\n${truncate(String(res.out || '(no booted simulators)').trim(), 3000)}`);
      } else {
        parts.push('iOS simulator: not detected');
      }
      if (info.maestro.installed) {
        const res = await runCommand(info.maestro.path, ['--version'], { timeout: 5000 });
        parts.push(`Maestro: ${truncate(String(res.out || 'installed').trim(), 300) || 'installed'}`);
      } else {
        parts.push('Maestro: not detected');
      }
      return parts.join('\n\n');
    }
    if (action === 'run_flow') {
      if (!info.maestro.installed) {
        return 'error: Maestro is not installed or not detected. Install it in Settings → Devices first.';
      }
      const rawFlow = String(args.flow ?? '').trim();
      if (!rawFlow) return 'error: flow path required (a Maestro YAML flow in the workspace)';
      let flowFile;
      try {
        flowFile = confine(workspace, rawFlow);
      } catch {
        return 'error: flow must be inside the workspace';
      }
      let st;
      try {
        st = fs.statSync(flowFile);
      } catch {
        return `error: flow file not found: ${rawFlow}`;
      }
      if (!st.isFile()) return 'error: flow path is not a file';
      if (!/\.(ya?ml)$/i.test(flowFile)) return 'error: Maestro flows must be .yaml or .yml files';
      if (st.size > 200_000) return 'error: flow file is too large (max 200 KB)';
      const timeout = Math.max(5000, Math.min(300_000, Number(args.timeout_ms) || 120_000));
      const res = await runCommand(info.maestro.path, ['test', flowFile], {
        timeout,
        cwd: workspace,
      });
      return truncate(`exit ${res.code}\n${res.out || '(no output)'}`, 10_000);
    }
    return `error: unknown device action "${action}". Use one of: ${DEVICE_ACTIONS.join(', ')}`;
  } catch (err) {
    return `error: ${err?.message ?? String(err)}`;
  }
}
