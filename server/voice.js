/**
 * Live voice calls - speech-to-text for the Call overlay.
 *
 * Engines (auto-picked, best first):
 *   custom  - NORU_STT_URL (OpenAI-compatible /audio/transcriptions)
 *   groq    - Groq API key -> whisper-large-v3-turbo
 *   openai  - OpenAI API key -> gpt-4o-mini-transcribe
 *   local   - bundled whisper.cpp (base.en) running on this device, no keys
 *   windows - built-in Windows speech recognition (System.Speech / SAPI),
 *             streamed from a small PowerShell helper process
 *
 * Online and local engines are "pull": the app records a short WAV clip for
 * each utterance (voice activity detection in the renderer, mono 16 kHz PCM)
 * and posts it to POST /api/voice/transcribe. The Windows engine is "push":
 * the helper listens on the default microphone and streams partial/final
 * phrases to the app over GET /api/voice/events. Setting NORU_VOICE_HELPER
 * (used by tests) forces the push helper.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HOME, providerKey } from './store.js';
import { sse } from './util.js';

const isWin = process.platform === 'win32';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VOICE_DIR = path.join(HOME, 'voice');
export const HELPER_SCRIPT = path.join(VOICE_DIR, 'sapi-listen.ps1');

const HELPER_TIMEOUT_MS = 20_000;
const PAUSE_IDLE_MS = 90_000;
const CLIENT_GONE_MS = 4_000;
export const MAX_AUDIO_BYTES = 12 * 1024 * 1024;

export class VoiceError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'VoiceError';
    this.status = status;
  }
}

/* ------------------------------------------------------------------ */
/* Windows speech helper (PowerShell + C# over System.Speech)          */
/* ------------------------------------------------------------------ */

// C# 5 compatible: Windows PowerShell 5.1 compiles this with the .NET
// Framework compiler. Speech events fire on .NET threads, so lines reach
// stdout immediately even while the main thread waits on stdin.
const HELPER_PS1 = String.raw`$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$source = @'
using System;
using System.Globalization;
using System.Speech.Recognition;
using System.Text;
using System.Threading;

namespace NovaVoice {
  public static class Listener {
    static SpeechRecognitionEngine engine;
    static readonly object gate = new object();
    static volatile bool paused = true;
    static volatile bool quitting = false;

    static string Esc(string s) {
      if (s == null) return "";
      StringBuilder b = new StringBuilder(s.Length + 8);
      foreach (char c in s) {
        if (c == '"') b.Append("\\\"");
        else if (c == '\\') b.Append("\\\\");
        else if (c == '\n') b.Append("\\n");
        else if (c == '\r') b.Append("\\r");
        else if (c == '\t') b.Append("\\t");
        else if (c < ' ') b.Append(" ");
        else b.Append(c);
      }
      return b.ToString();
    }

    static void Emit(string json) {
      lock (gate) {
        try { Console.Out.WriteLine(json); Console.Out.Flush(); } catch { }
      }
    }

    static void StartListening() {
      for (int i = 0; i < 30; i++) {
        try {
          engine.RecognizeAsync(RecognizeMode.Multiple);
          return;
        } catch (InvalidOperationException) {
          Thread.Sleep(80);
        }
      }
      throw new InvalidOperationException("The speech recognizer could not start listening.");
    }

    static void StopListening() {
      for (int i = 0; i < 30; i++) {
        try {
          engine.RecognizeAsyncCancel();
          return;
        } catch (InvalidOperationException) {
          Thread.Sleep(60);
        }
      }
    }

    static void OnHyp(object sender, SpeechHypothesizedEventArgs e) {
      if (paused || quitting || e.Result == null) return;
      string t = (e.Result.Text ?? "").Trim();
      if (t.Length == 0) return;
      Emit("{\"type\":\"partial\",\"text\":\"" + Esc(t) + "\"}");
    }

    static void OnRec(object sender, SpeechRecognizedEventArgs e) {
      if (paused || quitting || e.Result == null) return;
      string t = (e.Result.Text ?? "").Trim();
      if (t.Length == 0) return;
      double c = e.Result.Confidence;
      Emit("{\"type\":\"final\",\"text\":\"" + Esc(t) + "\",\"confidence\":" + c.ToString("0.###", CultureInfo.InvariantCulture) + "}");
    }

    static void OnCompleted(object sender, RecognizeCompletedEventArgs e) {
      if (quitting || paused) return;
      if (e.Error != null) {
        Emit("{\"type\":\"error\",\"message\":\"" + Esc(e.Error.Message) + "\"}");
      }
    }

    public static int Run(string lang) {
      try {
        try { Console.OutputEncoding = new UTF8Encoding(false); } catch { }
        RecognizerInfo pick = null;
        bool first = true;
        foreach (RecognizerInfo ri in SpeechRecognitionEngine.InstalledRecognizers()) {
          if (first) { pick = ri; first = false; }
          if (!string.IsNullOrEmpty(lang) && ri.Culture != null && ri.Culture.Name.StartsWith(lang, StringComparison.OrdinalIgnoreCase)) { pick = ri; break; }
        }
        if (pick == null) {
          Emit("{\"type\":\"error\",\"message\":\"No Windows speech recognizer is installed. Add a language in Windows speech settings.\"}");
          return 2;
        }
        engine = new SpeechRecognitionEngine(pick);
        engine.LoadGrammar(new DictationGrammar());
        engine.SetInputToDefaultAudioDevice();
        engine.InitialSilenceTimeout = TimeSpan.FromSeconds(60);
        engine.BabbleTimeout = TimeSpan.FromSeconds(0);
        engine.EndSilenceTimeout = TimeSpan.FromMilliseconds(650);
        engine.EndSilenceTimeoutAmbiguous = TimeSpan.FromMilliseconds(850);
        engine.MaxAlternates = 1;
        engine.SpeechHypothesized += OnHyp;
        engine.SpeechRecognized += OnRec;
        engine.RecognizeCompleted += OnCompleted;
        paused = true;
        Emit("{\"type\":\"ready\",\"engine\":\"windows\",\"recognizer\":\"" + Esc(pick.Name) + "\",\"culture\":\"" + Esc(pick.Culture != null ? pick.Culture.Name : "") + "\"}");
        string line;
        while ((line = Console.In.ReadLine()) != null) {
          string cmd = line.Trim().ToLowerInvariant();
          if (cmd == "pause") {
            paused = true;
            StopListening();
            Emit("{\"type\":\"paused\"}");
          } else if (cmd == "resume") {
            paused = false;
            try {
              StartListening();
              Emit("{\"type\":\"listening\"}");
            } catch (Exception ex) {
              paused = true;
              Emit("{\"type\":\"error\",\"message\":\"" + Esc(ex.Message) + "\"}");
            }
          } else if (cmd == "quit" || cmd == "exit") {
            quitting = true;
            paused = true;
            StopListening();
            break;
          }
        }
        quitting = true;
        try { engine.Dispose(); } catch { }
        return 0;
      } catch (Exception ex) {
        Emit("{\"type\":\"error\",\"message\":\"" + Esc(ex.Message) + "\"}");
        return 1;
      }
    }
  }
}
'@
Add-Type -TypeDefinition $source -ReferencedAssemblies 'System.Speech'
$rc = [NovaVoice.Listener]::Run([string]$args[0])
exit $rc
`;

function writeHelperScript() {
  fs.mkdirSync(VOICE_DIR, { recursive: true });
  fs.writeFileSync(HELPER_SCRIPT, HELPER_PS1, 'utf8');
}

/** Write the Windows speech helper script to ~/.noru/voice (used on demand). */
export function ensureVoiceHelperScript() {
  writeHelperScript();
  return HELPER_SCRIPT;
}

/* ------------------------------------------------------------------ */
/* Engine detection                                                    */
/* ------------------------------------------------------------------ */

let probeCache = null;
let probePromise = null;

function probeWindowsRecognizer() {
  if (probeCache) return Promise.resolve(probeCache);
  if (!isWin) {
    probeCache = { ok: false, error: 'On-device speech recognition needs Windows. Add a Groq or OpenAI API key, or set NORU_STT_URL, for hosted transcription.' };
    return Promise.resolve(probeCache);
  }
  if (probePromise) return probePromise;
  probePromise = new Promise((resolve) => {
    let out = '';
    let done = false;
    let proc = null;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      probeCache = v;
      resolve(v);
    };
    const timer = setTimeout(() => {
      try {
        proc?.kill();
      } catch {
        /* ignore */
      }
      finish({ ok: false, error: 'Checking Windows speech recognition timed out.' });
    }, 12_000);
    try {
      proc = spawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          "Add-Type -AssemblyName System.Speech; $r = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers(); if ($r.Count -gt 0) { Write-Output ('OK|' + $r[0].Name + '|' + $r[0].Culture.Name) } else { Write-Output 'NONE' }",
        ],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
      );
    } catch (err) {
      finish({ ok: false, error: err?.message || 'Could not start Windows speech recognition.' });
      return;
    }
    proc.stdout.on('data', (d) => (out += d.toString('utf8')));
    proc.on('error', (err) => finish({ ok: false, error: err?.message || 'Could not start Windows speech recognition.' }));
    proc.on('close', () => {
      const m = /OK\|([^|\r\n]+)\|([^\r\n]+)/.exec(out);
      if (m) finish({ ok: true, name: m[1].trim(), culture: m[2].trim() });
      else finish({ ok: false, error: 'No Windows speech recognizer is installed. Add a language under Settings → Time & language → Speech.' });
    });
  });
  return probePromise;
}

/* ------------------------------------------------------------------ */
/* Local whisper.cpp (bundled, no keys, accurate on-device STT)        */
/* ------------------------------------------------------------------ */

let whisperCache = null;

export function whisperInfo(force = false) {
  if (whisperCache && !force && Date.now() - whisperCache.at < 5000) return whisperCache;
  const roots = [];
  if (process.resourcesPath) roots.push(process.resourcesPath);
  roots.push(path.resolve(__dirname, '..', 'vendor'));
  let dir = '';
  for (const root of roots) {
    const d = path.join(root, 'whisper');
    if (fs.existsSync(d)) {
      dir = d;
      break;
    }
  }
  const exeName = isWin ? 'whisper-cli.exe' : 'whisper-cli';
  let bin = String(process.env.NORU_WHISPER_BIN || '').trim();
  if (!bin && dir) bin = path.join(dir, exeName);
  let model = String(process.env.NORU_WHISPER_MODEL || '').trim();
  if (!model && dir) {
    for (const name of ['ggml-base.en-q5_1.bin', 'ggml-base.en.bin', 'ggml-small.en-q5_1.bin', 'ggml-tiny.en.bin']) {
      const p = path.join(dir, name);
      if (fs.existsSync(p)) {
        model = p;
        break;
      }
    }
  }
  const ok = !!(bin && model && fs.existsSync(bin) && fs.existsSync(model));
  const label = model ? path.basename(model) : '';
  whisperCache = { at: Date.now(), ok, bin, model, dir, label };
  return whisperCache;
}

function whisperThreads() {
  const n = os.cpus()?.length || 4;
  return Math.max(2, Math.min(8, n));
}

function cleanWhisperText(raw) {
  let t = String(raw || '');
  t = t.replace(/\[(?:BLANK_AUDIO|SILENCE|MUSIC|NOISE|INAUDIBLE)[^\]]*\]/gi, ' ');
  t = t.replace(/\((?:silence|blank audio|music|noise|inaudible)[^)]*\)/gi, ' ');
  t = t.replace(/^\s*(?:\d+:)?\s*/gm, '');
  t = t.replace(/\s+/g, ' ').trim();
  // Drop common whisper hallucinations on near-silent clips.
  if (/^(you|thank you\.?|thanks for watching\.?|bye\.?|okay\.?)$/i.test(t)) return '';
  return t;
}

function transcribeWithWhisper(eng, buffer, opts = {}) {
  return new Promise((resolve, reject) => {
    if (!/^RIFF/.test(buffer.subarray(0, 4).toString('latin1'))) {
      return reject(new VoiceError('On-device speech recognition needs WAV audio.', 415));
    }
    const tmp = path.join(os.tmpdir(), `nova-whisper-${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.wav`);
    try {
      fs.writeFileSync(tmp, buffer);
    } catch (err) {
      return reject(new VoiceError(`Could not prepare audio for transcription: ${err?.message || err}`, 500));
    }
    const lang = String(opts.language || '').trim().toLowerCase();
    const isEnglishModel = /\.en(?:[-.]|$)/i.test(path.basename(eng.model));
    const args = ['-m', eng.model, '-f', tmp, '-nt', '-np', '-t', String(whisperThreads())];
    if (isEnglishModel) args.push('-l', 'en');
    else if (lang && lang !== 'auto') args.push('-l', lang.slice(0, 2));
    // Bias recognition toward the assistant's name so "Nova" isn't misheard.
    args.push('--prompt', 'Nova, a friendly AI assistant.');
    let proc;
    try {
      proc = spawn(eng.bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err) {
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
      return reject(new VoiceError(`Could not start on-device speech recognition: ${err?.message || err}`, 503));
    }
    let out = '';
    let errOut = '';
    let done = false;
    const finish = (err, text) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { fs.unlinkSync(tmp); } catch { /* ignore */ }
      if (err) reject(err);
      else resolve(text);
    };
    const timer = setTimeout(() => {
      try { proc.kill(); } catch { /* ignore */ }
      finish(new VoiceError('On-device transcription took too long.', 504));
    }, 30_000);
    try { timer.unref?.(); } catch { /* ignore */ }
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (d) => { out = (out + d).slice(-8000); });
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (d) => { errOut = (errOut + d).slice(-2000); });
    proc.on('error', (err) => finish(new VoiceError(`On-device speech recognition failed: ${err?.message || err}`, 503)));
    proc.on('close', (code) => {
      if (code !== 0 && !out.trim()) {
        const detail = errOut.trim().split(/\r?\n/).filter(Boolean).pop() || `exit ${code}`;
        return finish(new VoiceError(`On-device speech recognition failed: ${detail.slice(0, 200)}`, 502));
      }
      finish(null, cleanWhisperText(out));
    });
  });
}

/** Pick the best available speech-to-text engine for this machine. */
async function voiceEngine(cfg) {
  const custom = String(process.env.NORU_STT_URL || '').trim();
  if (custom) {
    const model = String(process.env.NORU_STT_MODEL || 'whisper-1').trim() || 'whisper-1';
    return {
      ok: true,
      engine: 'custom',
      mode: 'pull',
      label: 'Custom speech-to-text',
      detail: model,
      endpoint: custom,
      apiKey: String(process.env.NORU_STT_API_KEY || ''),
      model,
    };
  }
  const groqKey = providerKey(cfg, 'groq');
  if (groqKey) {
    const model = String(process.env.NORU_STT_MODEL || 'whisper-large-v3-turbo').trim();
    return {
      ok: true,
      engine: 'groq',
      mode: 'pull',
      label: 'Whisper via Groq',
      detail: model,
      endpoint: 'https://api.groq.com/openai/v1/audio/transcriptions',
      apiKey: groqKey,
      model,
    };
  }
  const openaiKey = providerKey(cfg, 'openai');
  if (openaiKey) {
    const model = String(process.env.NORU_STT_MODEL || 'gpt-4o-mini-transcribe').trim();
    return {
      ok: true,
      engine: 'openai',
      mode: 'pull',
      label: 'Whisper via OpenAI',
      detail: model,
      endpoint: 'https://api.openai.com/v1/audio/transcriptions',
      apiKey: openaiKey,
      model,
    };
  }
  if (process.env.NORU_VOICE_HELPER) {
    return {
      ok: true,
      engine: 'windows',
      mode: 'push',
      label: 'On-device speech',
      detail: helperInfo.name || 'Windows speech recognition',
    };
  }
  const w = whisperInfo();
  if (w.ok) {
    return {
      ok: true,
      engine: 'local',
      mode: 'pull',
      label: 'On-device Whisper',
      detail: w.label,
      bin: w.bin,
      model: w.model,
    };
  }
  if (isWin) {
    const p = await probeWindowsRecognizer();
    if (p.ok) {
      return {
        ok: true,
        engine: 'windows',
        mode: 'push',
        label: 'On-device speech',
        detail: p.name,
        culture: p.culture,
      };
    }
    return { ok: false, engine: 'none', mode: 'none', label: 'No speech recognition', detail: p.error, error: p.error };
  }
  return {
    ok: false,
    engine: 'none',
    mode: 'none',
    label: 'No speech recognition',
    detail: 'No speech-to-text engine is available.',
    error: 'No speech-to-text engine is available. Add a Groq or OpenAI API key, or set NORU_STT_URL.',
  };
}

/* ------------------------------------------------------------------ */
/* Runtime state                                                       */
/* ------------------------------------------------------------------ */

const clients = new Set(); // sse writers
let helper = null; // { proc, ready, listening, exited, intentional, buf, stderr, startedAt }
let wantListening = false; // user-facing listening state (server side)
let lastError = '';
let idleKillTimer = null;
let goneKillTimer = null;
let helperInfo = { name: '', culture: '' };

function broadcast(payload) {
  if (!clients.size) return;
  const ev = { type: 'voice', ...payload };
  for (const out of [...clients]) {
    if (out.isClosed()) {
      clients.delete(out);
      continue;
    }
    out.send(ev);
  }
}

function broadcastState() {
  broadcast({
    event: 'state',
    listening: !!wantListening,
    active: !!helper,
    helper: !!helper,
  });
}

function clearTimer(t) {
  if (t) clearTimeout(t);
  return null;
}

function helperWrite(cmd) {
  const h = helper;
  if (!h || h.exited) return false;
  try {
    h.proc.stdin.write(`${cmd}\n`);
    return true;
  } catch {
    return false;
  }
}

function handleHelperMessage(h, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (helper !== h && msg.type !== 'error') return;
  switch (msg.type) {
    case 'ready': {
      h.ready = true;
      h.recognizer = String(msg.recognizer || '');
      h.culture = String(msg.culture || '');
      if (h.recognizer) helperInfo = { name: h.recognizer, culture: h.culture };
      h.resolveReady?.(h);
      broadcastState();
      break;
    }
    case 'listening': {
      h.listening = true;
      broadcast({ event: 'listening' });
      break;
    }
    case 'paused': {
      h.listening = false;
      broadcast({ event: 'paused' });
      break;
    }
    case 'partial': {
      const text = String(msg.text || '').trim().slice(0, 600);
      if (text) broadcast({ event: 'partial', text });
      break;
    }
    case 'final': {
      const text = String(msg.text || '').trim().slice(0, 4000);
      if (text) broadcast({ event: 'final', text, confidence: Number(msg.confidence) || 0 });
      break;
    }
    case 'error': {
      const message = String(msg.message || 'Voice recognition error').slice(0, 400);
      lastError = message;
      h.lastError = message;
      if (!h.ready) h.rejectReady?.(new VoiceError(message, 503));
      broadcast({ event: 'error', message });
      break;
    }
    default:
      break;
  }
}

function ensureHelper() {
  if (helper && !helper.exited) {
    if (helper.ready) return Promise.resolve(helper);
    return helper.readyPromise;
  }
  const script = process.env.NORU_VOICE_HELPER || HELPER_SCRIPT;
  if (process.env.NORU_VOICE_HELPER) {
    if (!fs.existsSync(script)) {
      return Promise.reject(new VoiceError(`Voice helper script not found: ${script}`, 503));
    }
  } else {
    try {
      writeHelperScript();
    } catch (err) {
      return Promise.reject(new VoiceError(`Could not write the voice helper: ${err?.message || err}`, 503));
    }
  }
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script];
  if (!process.env.NORU_VOICE_HELPER) args.push('en-US');

  let proc;
  try {
    proc = spawn('powershell.exe', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (err) {
    return Promise.reject(new VoiceError(`Could not start the voice helper: ${err?.message || err}`, 503));
  }
  const h = {
    proc,
    ready: false,
    readyPromise: null,
    resolveReady: null,
    rejectReady: null,
    listening: false,
    exited: false,
    intentional: false,
    buf: '',
    stderr: '',
    lastError: '',
    startedAt: Date.now(),
  };
  helper = h;
  clearTimer(goneKillTimer);
  goneKillTimer = null;

  h.readyPromise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (h.ready) return;
      h.intentional = true;
      try {
        proc.kill();
      } catch {
        /* ignore */
      }
      const detail = (h.lastError || h.stderr.trim().split(/\r?\n/).pop() || '').slice(0, 200);
      reject(new VoiceError(detail || 'Voice recognition took too long to start.', 503));
    }, HELPER_TIMEOUT_MS);
    try {
      timer.unref?.();
    } catch {
      /* ignore */
    }
    h.resolveReady = (v) => {
      clearTimeout(timer);
      resolve(v);
    };
    h.rejectReady = (err) => {
      clearTimeout(timer);
      reject(err);
    };
  });
  // Avoid unhandled rejections when nobody is awaiting (e.g. helper dies after ready).
  h.readyPromise.catch(() => {});

  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    h.buf += chunk;
    let idx;
    while ((idx = h.buf.indexOf('\n')) !== -1) {
      const line = h.buf.slice(0, idx).replace(/\r$/, '').trim();
      h.buf = h.buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      handleHelperMessage(h, msg);
    }
  });
  proc.stderr.setEncoding('utf8');
  proc.stderr.on('data', (chunk) => {
    h.stderr = (h.stderr + chunk).slice(-4000);
  });
  proc.stdin.on('error', () => {});
  proc.on('error', (err) => {
    h.exited = true;
    if (!h.ready) h.rejectReady?.(new VoiceError(`Could not start the voice helper: ${err?.message || err}`, 503));
  });
  proc.on('exit', (code) => {
    const wasReady = h.ready;
    const expected = h.intentional;
    h.exited = true;
    if (!wasReady) {
      const detail = (h.lastError || h.stderr.trim().split(/\r?\n/).filter(Boolean).pop() || '').slice(0, 240);
      h.rejectReady?.(new VoiceError(detail || `Voice recognition stopped (exit ${code ?? '?'}).`, 503));
    }
    if (helper === h) {
      helper = null;
      wantListening = false;
      broadcastState();
      if (wasReady && !expected) {
        const detail = (h.lastError || h.stderr.trim().split(/\r?\n/).filter(Boolean).pop() || '').slice(0, 200);
        lastError = detail || 'Voice recognition stopped unexpectedly.';
        broadcast({ event: 'error', message: lastError });
      }
    }
  });

  return h.readyPromise;
}

function killHelper() {
  clearTimer(idleKillTimer);
  idleKillTimer = null;
  const h = helper;
  helper = null;
  if (!h) return;
  h.intentional = true;
  h.exited = true;
  h.listening = false;
  try {
    h.proc.stdin.write('quit\n');
  } catch {
    /* ignore */
  }
  const t = setTimeout(() => {
    try {
      h.proc.kill();
    } catch {
      /* ignore */
    }
  }, 800);
  try {
    t.unref?.();
  } catch {
    /* ignore */
  }
}

function scheduleKill(ms) {
  clearTimer(idleKillTimer);
  idleKillTimer = setTimeout(() => {
    idleKillTimer = null;
    if (!wantListening) killHelper();
  }, ms);
  try {
    idleKillTimer.unref?.();
  } catch {
    /* ignore */
  }
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

function publicStatus(eng) {
  return {
    available: !!eng.ok,
    engine: eng.engine,
    mode: eng.mode,
    label: eng.label,
    detail: eng.detail || '',
    listening: !!wantListening && !!eng.ok,
    active: !!helper,
    helper: !!helper,
    lastError: lastError || '',
  };
}

export async function voiceStatus(cfg) {
  const eng = await voiceEngine(cfg);
  return publicStatus(eng);
}

/** SSE stream of voice events for the call overlay. */
export function openVoiceEvents(req, res, cfg) {
  const out = sse(res);
  clients.add(out);
  clearTimer(goneKillTimer);
  goneKillTimer = null;
  const ping = setInterval(() => {
    if (out.isClosed()) return;
    try {
      res.write(': ping\n\n');
    } catch {
      /* ignore */
    }
  }, 15_000);
  try {
    ping.unref?.();
  } catch {
    /* ignore */
  }
  const cleanup = () => {
    clearInterval(ping);
    clients.delete(out);
    if (clients.size === 0) {
      // The window that owned the call went away - release the microphone.
      if (helper || wantListening) {
        wantListening = false;
        const h = helper;
        if (h && h.ready && h.listening) {
          helperWrite('pause');
          h.listening = false;
        }
        if (helper) scheduleKill(CLIENT_GONE_MS);
      }
    }
  };
  res.on('close', cleanup);
  res.on('error', cleanup);
  voiceStatus(cfg)
    .then((st) => out.send({ type: 'voice', event: 'state', ...st }))
    .catch(() => {});
}

/** Start / stop listening. `{ on, stop }`; stop also releases the mic helper. */
export async function voiceListen(cfg, body = {}) {
  const eng = await voiceEngine(cfg);
  if (!eng.ok) throw new VoiceError(eng.error || 'Voice calls are not available on this device.', 409);
  const on = !!body.on;
  const stop = !!body.stop;
  clearTimer(idleKillTimer);
  idleKillTimer = null;
  lastError = '';

  if (eng.mode === 'push') {
    if (on) {
      wantListening = true;
      let h;
      try {
        h = await ensureHelper();
      } catch (err) {
        wantListening = false;
        if (helper && !helper.ready) killHelper();
        throw err instanceof VoiceError ? err : new VoiceError(err?.message || String(err), 503);
      }
      if (!h.listening) {
        helperWrite('resume');
        h.listening = true;
      }
      broadcastState();
    } else {
      wantListening = false;
      if (helper && helper.ready) {
        if (helper.listening) {
          helperWrite('pause');
          helper.listening = false;
        }
        scheduleKill(stop ? 600 : PAUSE_IDLE_MS);
      }
      broadcastState();
    }
  } else {
    wantListening = on;
    broadcastState();
  }

  return {
    ok: true,
    listening: wantListening,
    engine: eng.engine,
    mode: eng.mode,
    label: eng.label,
    detail: eng.detail || '',
  };
}

/** End the call: stop listening and release the microphone promptly. */
export function voiceHangup() {
  wantListening = false;
  if (helper) {
    if (helper.ready && helper.listening) {
      helperWrite('pause');
      helper.listening = false;
    }
    scheduleKill(600);
  }
  broadcastState();
  return { ok: true, listening: false };
}

/** Transcribe an uploaded audio clip with a pull engine (OpenAI-compatible). */
export async function transcribeVoice(cfg, buffer, opts = {}) {
  const eng = await voiceEngine(cfg);
  if (eng.mode === 'none') throw new VoiceError(eng.error || 'Speech-to-text is not configured.', 409);
  if (eng.mode !== 'pull') {
    throw new VoiceError('This speech engine transcribes on the device automatically.', 400);
  }
  if (!buffer || !buffer.length) throw new VoiceError('No audio was received.', 400);
  if (buffer.length > MAX_AUDIO_BYTES) throw new VoiceError('Audio clip is too large.', 413);

  if (eng.engine === 'local') {
    const text = await transcribeWithWhisper(eng, buffer, opts);
    return { text, engine: eng.engine, model: path.basename(eng.model) };
  }

  const contentType = String(opts.contentType || 'audio/wav').split(';')[0].trim() || 'audio/wav';
  const form = new FormData();
  const ext = contentType.includes('wav') ? 'wav' : contentType.includes('webm') ? 'webm' : contentType.includes('ogg') ? 'ogg' : contentType.includes('mp4') || contentType.includes('m4a') ? 'm4a' : 'wav';
  form.append('file', new Blob([buffer], { type: contentType }), `speech.${ext}`);
  form.append('model', eng.model);
  form.append('response_format', 'json');
  if (opts.language && opts.language !== 'auto') form.append('language', String(opts.language).slice(0, 8));

  let res;
  try {
    res = await fetch(eng.endpoint, {
      method: 'POST',
      headers: eng.apiKey ? { Authorization: `Bearer ${eng.apiKey}` } : {},
      body: form,
      signal: AbortSignal.timeout(45_000),
    });
  } catch (err) {
    throw new VoiceError(`Speech-to-text request failed (${err?.message || err}).`, 502);
  }
  const raw = await res.text();
  if (!res.ok) {
    let msg = raw.slice(0, 200);
    try {
      const j = JSON.parse(raw);
      msg = j?.error?.message || j?.error || j?.message || msg;
    } catch {
      /* keep raw */
    }
    throw new VoiceError(`Speech-to-text failed (${res.status}): ${msg}`, 502);
  }
  let text = '';
  try {
    const j = JSON.parse(raw);
    text = String(j.text ?? j.transcription ?? '');
  } catch {
    text = raw;
  }
  return { text: text.replace(/\s+/g, ' ').trim(), engine: eng.engine, model: eng.model };
}

/** Release background processes (server shutdown). */
export function stopVoice() {
  clearTimer(goneKillTimer);
  goneKillTimer = null;
  wantListening = false;
  const h = helper;
  helper = null;
  if (h) {
    h.intentional = true;
    h.exited = true;
    try {
      h.proc.stdin.write('quit\n');
    } catch {
      /* ignore */
    }
    try {
      h.proc.kill();
    } catch {
      /* ignore */
    }
  }
  for (const out of [...clients]) {
    try {
      out.close();
    } catch {
      /* ignore */
    }
  }
  clients.clear();
}
