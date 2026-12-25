/**
 * Update download + install helpers for the desktop shell.
 *
 * Pure Node (no Electron imports) so they can be unit-tested directly.
 * The renderer never supplies URLs or file paths: `electron/main.js` gets the
 * manifest from the local app server (which talks to Nova Cloud), downloads
 * the installer into the temp folder, verifies size + SHA-256, and only then
 * lets the user install it.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export function sanitizeUpdateFileName(name, version = '') {
  const base = path
    .basename(String(name || '').trim())
    .replace(/[^\w .+-]/g, '_')
    .slice(0, 120);
  if (/\.exe$/i.test(base)) return base;
  const ver = String(version || '').replace(/[^\w.+-]/g, '');
  return `Nova Setup ${ver || 'update'}.exe`.slice(0, 120);
}

export function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Download the installer into `destDir`, checking size + SHA-256 as it goes
 * and writing through a `.part` file so an interrupted download never looks
 * complete. Returns `{ filePath, size, sha256, reused? }`.
 */
export async function downloadUpdate({
  url,
  destDir,
  fileName,
  version = '',
  expectedSha256 = '',
  expectedSize = 0,
  onProgress = () => {},
  signal,
  fetchImpl = fetch,
  idleTimeoutMs = 45000,
} = {}) {
  if (!url) throw new Error('No update download link was provided.');
  if (!destDir) throw new Error('No download folder was provided.');
  const sha = String(expectedSha256 || '')
    .trim()
    .toLowerCase();
  const size = Number(expectedSize) > 0 ? Math.floor(Number(expectedSize)) : 0;
  await fsp.mkdir(destDir, { recursive: true });
  const finalPath = path.join(destDir, sanitizeUpdateFileName(fileName, version));
  const partPath = `${finalPath}.part`;

  // A verified copy from an earlier attempt (e.g. the user retried after a
  // failed install) can be reused without downloading it again.
  if (sha && size) {
    try {
      const st = await fsp.stat(finalPath);
      if (st.isFile() && st.size === size && (await sha256File(finalPath)) === sha) {
        onProgress({ phase: 'download', received: st.size, total: size, percent: 100, reused: true });
        return { filePath: finalPath, size: st.size, sha256: sha, reused: true };
      }
    } catch {
      /* download a fresh copy below */
    }
  }

  await fsp.rm(partPath, { force: true }).catch(() => {});
  const controller = new AbortController();
  let outerAborted = false;
  let stalled = false;
  let idleTimer = null;
  const armIdle = () => {
    if (!(idleTimeoutMs > 0)) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      stalled = true;
      controller.abort();
    }, idleTimeoutMs);
  };
  const onOuterAbort = () => {
    outerAborted = true;
    controller.abort();
  };
  if (signal) {
    if (signal.aborted) onOuterAbort();
    else signal.addEventListener('abort', onOuterAbort, { once: true });
  }

  const hash = crypto.createHash('sha256');
  let received = 0;
  let lastEmit = 0;
  try {
    armIdle();
    let res;
    try {
      res = await fetchImpl(url, { signal: controller.signal, redirect: 'follow' });
    } catch {
      throw new Error('Could not download the update. Check your connection and try again.');
    }
    if (!res.ok) throw new Error(`The update server returned HTTP ${res.status}.`);
    if (!res.body) throw new Error('The update download was empty.');
    if (size) {
      const declared = Number(res.headers?.get?.('content-length') || 0);
      if (declared && declared !== size) {
        throw new Error('The update package size does not match the manifest.');
      }
    }
    const meter = new Transform({
      transform(chunk, _enc, cb) {
        armIdle();
        received += chunk.length;
        if (size && received > size) {
          cb(new Error('The update package is larger than expected.'));
          return;
        }
        hash.update(chunk);
        const now = Date.now();
        if (now - lastEmit >= 150) {
          lastEmit = now;
          onProgress({
            phase: 'download',
            received,
            total: size || received,
            percent: size ? Math.min(100, Math.floor((received / size) * 100)) : 0,
            reused: false,
          });
        }
        cb(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body), meter, fs.createWriteStream(partPath, { flags: 'w' }));
    if (size && received !== size) {
      throw new Error(`The update download was incomplete (${received} of ${size} bytes).`);
    }
    const digest = hash.digest('hex');
    if (sha && digest !== sha) throw new Error('The downloaded update failed its integrity check.');
    await fsp.rm(finalPath, { force: true }).catch(() => {});
    await fsp.rename(partPath, finalPath);
    onProgress({ phase: 'download', received, total: size || received, percent: 100, reused: false });
    return { filePath: finalPath, size: received, sha256: digest };
  } catch (err) {
    await fsp.rm(partPath, { force: true }).catch(() => {});
    if (outerAborted) {
      throw Object.assign(new Error('Update cancelled.'), { code: 'cancelled' });
    }
    if (stalled) {
      throw new Error('The update download stalled. Check your connection and try again.');
    }
    if (err && /^(The update|The downloaded|Could not download)/.test(String(err.message || ''))) throw err;
    throw new Error('The update download was interrupted. Check your connection and try again.');
  } finally {
    clearTimeout(idleTimer);
    if (signal) signal.removeEventListener?.('abort', onOuterAbort);
  }
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * PowerShell that outlives this app process: waits for Nova to exit, runs the
 * installer silently, then reopens Nova. Encoded as UTF-16LE so paths with
 * spaces/quotes never need shell escaping.
 */
export function buildInstallScript({ pid, installerPath, exePath }) {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `Wait-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue`,
    'Start-Sleep -Milliseconds 700',
    `Start-Process -FilePath ${psQuote(installerPath)} -ArgumentList '/S' -Wait -WindowStyle Hidden`,
    'Start-Sleep -Milliseconds 500',
    `Start-Process -FilePath ${psQuote(exePath)}`,
  ].join('\r\n');
}

/** Spawn the detached installer helper. Returns `{ ok, script }`. */
export function launchInstaller({ pid, installerPath, exePath, platform = process.platform, spawnImpl = spawn } = {}) {
  if (platform !== 'win32') {
    throw new Error('Automatic updates are available in the Windows desktop app.');
  }
  if (!pid || !installerPath || !exePath) throw new Error('Missing installer details.');
  if (!fs.existsSync(installerPath)) throw new Error('The downloaded update package was not found.');
  const script = buildInstallScript({ pid, installerPath, exePath });
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const child = spawnImpl(
    'powershell.exe',
    [
      '-NoLogo',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-EncodedCommand',
      encoded,
    ],
    { detached: true, stdio: 'ignore', windowsHide: true },
  );
  child.unref?.();
  return { ok: true, script };
}
