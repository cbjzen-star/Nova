import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const uid = (prefix = '') =>
  prefix + crypto.randomBytes(8).toString('hex');

export const nowIso = () => new Date().toISOString();

export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

/** Rough token estimate. Good enough for trimming, not for billing. */
export const estTokens = (text = '') => Math.ceil(String(text).length / 4);

/**
 * Atomic write: write to a temp file in the same directory, then rename.
 * Prevents a crash mid-write from truncating the store.
 */
export function writeFileAtomic(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, `.${path.basename(file)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, data, 'utf8');
  fs.renameSync(tmp, file);
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJson(file, value) {
  writeFileAtomic(file, JSON.stringify(value, null, 2));
}

/** Path must stay inside root. Returns the resolved path or throws. */
export function confine(root, target) {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, target ?? '.');
  const rel = path.relative(resolvedRoot, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`path escapes workspace: ${target}`);
  }
  return resolved;
}

/** Create a Server-Sent-Events style writer over a raw node response. */
export function sse(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  let closed = false;
  const send = (event) => {
    if (closed) return;
    try {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    } catch {
      closed = true;
    }
  };
  const close = () => {
    if (closed) return;
    closed = true;
    try {
      res.end();
    } catch {
      /* already gone */
    }
  };
  return { send, close, isClosed: () => closed };
}

export const truncate = (s, n) =>
  s.length <= n ? s : `${s.slice(0, n)}\n… [${s.length - n} chars truncated]`;

export function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
}
