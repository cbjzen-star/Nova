/**
 * Local neural text-to-speech for live voice calls.
 *
 * Uses Piper (https://github.com/rhasspy/piper) with compact ONNX voices
 * bundled under vendor/tts (and copied next to the app via extraResources in
 * packaged builds). One warm Piper process is kept per voice preset and fed
 * JSON lines over stdin, so after the model loads each sentence synthesizes
 * in a few hundred milliseconds. Speed changes are applied by the renderer
 * with HTMLAudioElement.playbackRate, which keeps the voice natural.
 *
 *   POST /api/voice/tts { text, voice, lang } -> audio/wav
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HOME } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isWin = process.platform === 'win32';

const VOICE_DIR = path.join(HOME, 'voice');
const CACHE_DIR = path.join(VOICE_DIR, 'tts-cache');
const MAX_TEXT_CHARS = 1200;
const SYNTH_TIMEOUT_MS = 20_000;
const IDLE_KILL_MS = 120_000;
const CACHE_LIMIT = 240;

export const DEFAULT_TTS_VOICE = 'liora';

export class TtsError extends Error {
  constructor(message, status = 400, code = '') {
    super(message);
    this.name = 'TtsError';
    this.status = status;
    this.code = code;
  }
}

/* ------------------------------------------------------------------ */
/* Voice presets -> Piper models + prosody                             */
/* ------------------------------------------------------------------ */

// Model keys map to vendor/tts/voices/<key>.onnx (+ .onnx.json).
const MODELS = {
  kristin: 'Kristin',
  norman: 'Norman',
};

// Every voice from server/store.js gets its own neural character:
// `length` is Piper's length_scale (higher = slower), `noise`/`noiseW` add
// warmth and lively variation. The friendly, upbeat voices are the default.
export const TTS_PRESETS = {
  liora: { model: 'kristin', length: 0.98, noise: 0.78, noiseW: 0.9 },
  ursa: { model: 'kristin', length: 1.05, noise: 0.72, noiseW: 0.82 },
  sirius: { model: 'kristin', length: 0.94, noise: 0.85, noiseW: 0.95 },
  rigel: { model: 'norman', length: 0.99, noise: 0.62, noiseW: 0.74 },
  sal: { model: 'norman', length: 1.04, noise: 0.64, noiseW: 0.78 },
  zagan: { model: 'norman', length: 1.12, noise: 0.64, noiseW: 0.8 },
  zenith: { model: 'norman', length: 0.92, noise: 0.56, noiseW: 0.7 },
  clavdia: { model: 'kristin', length: 1.05, noise: 0.64, noiseW: 0.76 },
};

/* ------------------------------------------------------------------ */
/* Runtime discovery                                                   */
/* ------------------------------------------------------------------ */

function candidateRoots() {
  const roots = [];
  if (process.resourcesPath) roots.push(process.resourcesPath);
  roots.push(path.resolve(__dirname, '..', 'vendor'));
  return roots;
}

let infoCache = null;

export function ttsInfo(force = false) {
  if (infoCache && !force && Date.now() - infoCache.at < 5000) return infoCache;
  let piperDir = String(process.env.NORU_TTS_PIPER_DIR || '');
  let voicesDir = String(process.env.NORU_TTS_VOICES_DIR || '');
  for (const root of candidateRoots()) {
    if (!piperDir) {
      const d = path.join(root, 'tts', 'piper');
      if (fs.existsSync(path.join(d, isWin ? 'piper.exe' : 'piper'))) piperDir = d;
    }
    if (!voicesDir) {
      const d = path.join(root, 'tts', 'voices');
      if (fs.existsSync(d)) voicesDir = d;
    }
  }
  const exe = piperDir ? path.join(piperDir, isWin ? 'piper.exe' : 'piper') : '';
  const espeak = piperDir ? path.join(piperDir, 'espeak-ng-data') : '';
  const models = {};
  for (const name of Object.keys(MODELS)) {
    const model = voicesDir ? path.join(voicesDir, `${name}.onnx`) : '';
    const config = model ? `${model}.json` : '';
    if (model && fs.existsSync(model) && config && fs.existsSync(config)) models[name] = { model, config };
  }
  const ok = !!(exe && fs.existsSync(exe) && espeak && fs.existsSync(espeak) && Object.keys(models).length);
  infoCache = { at: Date.now(), ok, exe, espeak, piperDir, voicesDir, models };
  return infoCache;
}

export function ttsStatus() {
  const info = ttsInfo();
  const voices = info.ok ? Object.keys(TTS_PRESETS).filter((id) => info.models[TTS_PRESETS[id].model]) : [];
  const available = !!info.ok && voices.length > 0;
  return {
    available,
    engine: available ? 'piper' : 'none',
    label: available ? 'Nova neural voices' : 'No neural voice',
    detail: available ? 'On-device neural text-to-speech' : 'Neural voices are not installed.',
    voices,
  };
}

/* ------------------------------------------------------------------ */
/* Warm Piper workers                                                  */
/* ------------------------------------------------------------------ */

const workers = new Map(); // voiceId -> worker
const inflight = new Map(); // cacheKey -> Promise<result>
let seq = 0;
let cacheOps = 0;

function normPath(p) {
  try {
    return path.resolve(String(p || ''));
  } catch {
    return String(p || '');
  }
}

function killWorker(w) {
  if (!w) return;
  clearTimeout(w.idleTimer);
  w.idleTimer = null;
  w.intentional = true;
  if (workers.get(w.key) === w) workers.delete(w.key);
  try {
    w.proc.stdin.write('\n');
  } catch {
    /* ignore */
  }
  try {
    w.proc.kill();
  } catch {
    /* ignore */
  }
}

function finishPending(w, p, err, outputPath) {
  const i = w.pending.indexOf(p);
  if (i !== -1) w.pending.splice(i, 1);
  clearTimeout(p.timer);
  if (err) p.reject(err);
  else p.resolve(outputPath);
  if (!w.exited && !w.pending.length) {
    clearTimeout(w.idleTimer);
    w.idleTimer = setTimeout(() => {
      if (!w.pending.length && workers.get(w.key) === w) killWorker(w);
    }, IDLE_KILL_MS);
    try {
      w.idleTimer.unref?.();
    } catch {
      /* ignore */
    }
  }
}

function getWorker(voiceId, preset, info) {
  const existing = workers.get(voiceId);
  if (existing && !existing.exited) {
    clearTimeout(existing.idleTimer);
    existing.idleTimer = null;
    return existing;
  }
  let modelName = preset.model;
  if (!info.models[modelName]) modelName = Object.keys(info.models)[0];
  const m = info.models[modelName];
  if (!m) throw new TtsError('Neural voices are not installed.', 503, 'tts_unavailable');
  const args = [
    '--model',
    m.model,
    '--config',
    m.config,
    '--json-input',
    '--output_dir',
    CACHE_DIR,
    '--espeak_data',
    info.espeak,
    '--length_scale',
    String(preset.length),
    '--noise_scale',
    String(preset.noise),
    '--noise_w',
    String(preset.noiseW),
    '--sentence_silence',
    '0.1',
  ];
  let proc;
  try {
    proc = spawn(info.exe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (err) {
    throw new TtsError(`Could not start the voice engine: ${err?.message || err}`, 503, 'tts_unavailable');
  }
  const w = {
    key: voiceId,
    modelName,
    proc,
    buf: '',
    errbuf: '',
    pending: [],
    exited: false,
    intentional: false,
    stderr: '',
    idleTimer: null,
  };
  workers.set(voiceId, w);

  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    w.buf += chunk;
    let idx;
    while ((idx = w.buf.indexOf('\n')) !== -1) {
      const line = w.buf.slice(0, idx).replace(/\r$/, '').trim();
      w.buf = w.buf.slice(idx + 1);
      if (!line) continue;
      const p = w.pending[0];
      if (!p) continue;
      if (/\.wav$/i.test(line)) {
        finishPending(w, p, null, line);
      }
    }
  });
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (chunk) => {
    w.stderr = (w.stderr + chunk).slice(-3000);
    w.errbuf += chunk;
    let idx;
    while ((idx = w.errbuf.indexOf('\n')) !== -1) {
      const line = w.errbuf.slice(0, idx);
      w.errbuf = w.errbuf.slice(idx + 1);
      if (/\[error\]/i.test(line)) {
        const p = w.pending[0];
        if (p) finishPending(w, p, new TtsError('Could not synthesize that line of speech.', 502, 'tts_failed'));
      }
    }
  });
  proc.stdin.on('error', () => {});
  const failAll = (err) => {
    if (w.exited) return;
    w.exited = true;
    clearTimeout(w.idleTimer);
    w.idleTimer = null;
    if (workers.get(voiceId) === w) workers.delete(voiceId);
    for (const p of w.pending.splice(0)) finishPending(w, p, err);
  };
  proc.on('error', (err) => failAll(new TtsError(`Voice engine failed: ${err?.message || err}`, 503, 'tts_unavailable')));
  proc.on('exit', (code) => {
    if (w.exited) return;
    const detail = (w.stderr.trim().split(/\r?\n/).filter(Boolean).pop() || '').slice(0, 200);
    failAll(new TtsError(detail || `Voice engine stopped (exit ${code ?? '?'}).`, 503, 'tts_unavailable'));
  });
  return w;
}

/* ------------------------------------------------------------------ */
/* Synthesis                                                           */
/* ------------------------------------------------------------------ */

function sanitizeText(raw) {
  let t = String(raw ?? '');
  t = t.replace(/```[\s\S]*?```/g, ' ');
  t = t.replace(/https?:\/\/\S+/g, ' ');
  t = t.replace(/<[^>]+>/g, ' ');
  t = t.replace(/[*_`~|#<>]/g, ' ');
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, ' ');
  t = t.replace(/[\u0000-\u001f\u007f]/g, ' ');
  t = t.replace(/\s+/g, ' ').trim();
  if (t.length > MAX_TEXT_CHARS) t = t.slice(0, MAX_TEXT_CHARS).trim();
  return t;
}

async function pruneCache() {
  try {
    const names = await fsp.readdir(CACHE_DIR);
    const wavs = names.filter((n) => n.endsWith('.wav'));
    if (wavs.length <= CACHE_LIMIT) return;
    const rows = [];
    for (const n of wavs) {
      try {
        const st = await fsp.stat(path.join(CACHE_DIR, n));
        rows.push({ n, t: st.mtimeMs });
      } catch {
        /* ignore */
      }
    }
    rows.sort((a, b) => a.t - b.t);
    for (const r of rows.slice(0, rows.length - CACHE_LIMIT)) {
      await fsp.unlink(path.join(CACHE_DIR, r.n)).catch(() => {});
    }
  } catch {
    /* best effort */
  }
}

async function renderSpeech({ voiceId, preset, text, info, cacheFile }) {
  await fsp.mkdir(CACHE_DIR, { recursive: true });
  const out = path.join(CACHE_DIR, `t${process.pid.toString(36)}-${Date.now().toString(36)}-${(seq++).toString(36)}.wav`);
  const w = getWorker(voiceId, preset, info);
  const outputPath = await new Promise((resolve, reject) => {
    const p = { resolve, reject, timer: null, out };
    p.timer = setTimeout(() => {
      finishPending(w, p, new TtsError('The voice took too long to respond.', 504, 'tts_timeout'));
      // A wedged worker cannot be trusted with later lines.
      w.exited = true;
      if (workers.get(voiceId) === w) workers.delete(voiceId);
      try {
        w.proc.kill();
      } catch {
        /* ignore */
      }
    }, SYNTH_TIMEOUT_MS);
    try {
      p.timer.unref?.();
    } catch {
      /* ignore */
    }
    w.pending.push(p);
    const line = JSON.stringify({ text, output_file: out });
    try {
      w.proc.stdin.write(`${line}\n`);
    } catch (err) {
      finishPending(w, p, new TtsError(`Voice engine write failed: ${err?.message || err}`, 503, 'tts_unavailable'));
    }
  });
  let buffer;
  try {
    buffer = await fsp.readFile(outputPath);
  } catch (err) {
    throw new TtsError(`Voice audio was not written: ${err?.message || err}`, 502, 'tts_failed');
  }
  await fsp.unlink(outputPath).catch(() => {});
  if (!buffer || buffer.length < 512) throw new TtsError('The voice returned empty audio.', 502, 'tts_failed');
  // Cache only if no newer render for the same key won the race.
  try {
    const exists = await fsp.access(cacheFile).then(() => true, () => false);
    if (!exists) await fsp.writeFile(cacheFile, buffer);
  } catch {
    /* caching is best effort */
  }
  if (++cacheOps % 25 === 0) pruneCache();
  return buffer;
}

/**
 * Synthesize speech for a phrase.
 * @param {{text?: string, voice?: string, lang?: string}} body
 * @returns {Promise<{buffer: Buffer, contentType: string, engine: string, model: string, voice: string, cached: boolean}>}
 */
export async function synthesizeSpeech(body = {}) {
  const info = ttsInfo();
  if (!info.ok) throw new TtsError('Neural text-to-speech is not available on this device.', 503, 'tts_unavailable');
  const text = sanitizeText(body.text);
  if (!text) throw new TtsError('No text to speak.', 400, 'empty_text');
  const lang = String(body.lang || 'auto').toLowerCase();
  if (lang && lang !== 'auto' && !lang.startsWith('en')) {
    throw new TtsError('Neural voices currently speak English.', 422, 'language_not_supported');
  }
  const voiceId = String(body.voice || DEFAULT_TTS_VOICE);
  const preset = TTS_PRESETS[voiceId];
  if (!preset) throw new TtsError(`Unknown voice: ${voiceId}`, 400, 'unknown_voice');
  const modelName = info.models[preset.model] ? preset.model : Object.keys(info.models)[0];
  const key = crypto.createHash('sha1').update(`${voiceId}\n${modelName}\n${text}`).digest('hex').slice(0, 28);
  const cacheFile = path.join(CACHE_DIR, `${key}.wav`);
  try {
    const st = await fsp.stat(cacheFile);
    if (st.size > 512) {
      const buffer = await fsp.readFile(cacheFile);
      return { buffer, contentType: 'audio/wav', engine: 'piper', model: modelName, voice: voiceId, cached: true };
    }
  } catch {
    /* not cached yet */
  }
  let pending = inflight.get(key);
  if (!pending) {
    pending = renderSpeech({ voiceId, preset, text, info, cacheFile })
      .then((buffer) => {
        const model = workers.get(voiceId)?.modelName || modelName;
        return { buffer, contentType: 'audio/wav', engine: 'piper', model, voice: voiceId, cached: false };
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}

/** Release warm Piper processes (server shutdown). */
export function stopTts() {
  const all = [...workers.values()];
  workers.clear();
  for (const w of all) killWorker(w);
  inflight.clear();
}
