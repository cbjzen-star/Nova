/**
 * Pictures in chat (early access) — image attachments + image generation.
 *
 * Attachments (user uploads and bot-generated pictures) live on disk under
 * ~/.noru/attachments as `<id>.<ext>` with a small `<id>.json` sidecar. Chat
 * messages only store lightweight metadata ({id, name, mime, size, width,
 * height, url}) so state.json stays small; the image bytes are read on demand
 * when a model needs to see them or the UI renders them.
 *
 * Image generation uses a free keyless provider (Pollinations) by default and
 * falls back to the user's own OpenAI key if one is configured. Tests can
 * point `NORU_IMAGE_BASE_URL` at a local mock.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HOME, providerKey, providerBase } from './store.js';
import { nowIso } from './util.js';

export const ATTACHMENTS_DIR = path.join(HOME, 'attachments');
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_MESSAGE = 4;
export const MAX_IMAGE_PROMPT = 2000;

export const IMAGE_TOOL_SCHEMA = {
  type: 'function',
  function: {
    name: 'generate_image',
    description:
      'Create a new picture from a text prompt and show it to the user in the chat. Use this whenever the user asks you to draw, generate, create, design or make an image, illustration, logo, photo, wallpaper, icon, diagram-art or any other picture. The finished picture appears in the chat automatically — do not paste image URLs or base64 in your reply.',
    parameters: {
      type: 'object',
      properties: {
        prompt: {
          type: 'string',
          description:
            'Detailed description of the picture to create: subject, setting, style, lighting, colors and mood.',
        },
        aspect: {
          type: 'string',
          enum: ['square', 'landscape', 'portrait'],
          description: 'Picture shape: square (default), landscape (wide) or portrait (tall).',
        },
      },
      required: ['prompt'],
    },
  },
};

const EXT_BY_MIME = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};
export const ALLOWED_IMAGE_MIMES = Object.keys(EXT_BY_MIME);

const ID_RE = /^att_[a-f0-9]{16}$/;

/* ------------------------------------------------------------------ */
/* Image sniffing (never trust the client's Content-Type)              */
/* ------------------------------------------------------------------ */

function jpegSize(buf) {
  let pos = 2;
  while (pos + 9 < buf.length) {
    if (buf[pos] !== 0xff) {
      pos++;
      continue;
    }
    while (pos < buf.length && buf[pos] === 0xff) pos++;
    const marker = buf[pos++];
    if (marker === undefined) break;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break;
    if (pos + 1 >= buf.length) break;
    const len = buf.readUInt16BE(pos);
    if (len < 2 || pos + len > buf.length) break;
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      return { height: buf.readUInt16BE(pos + 3), width: buf.readUInt16BE(pos + 5) };
    }
    pos += len;
  }
  return { width: 0, height: 0 };
}

function webpSize(buf) {
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X' && buf.length >= 30) {
    const width = 1 + buf.readUIntLE(24, 3);
    const height = 1 + buf.readUIntLE(27, 3);
    return { width, height };
  }
  if (chunk === 'VP8 ' && buf.length >= 30) {
    for (let i = 20; i + 9 < buf.length && i < 40; i++) {
      if (buf[i] === 0x9d && buf[i + 1] === 0x01 && buf[i + 2] === 0x2a) {
        return {
          width: buf.readUInt16LE(i + 6) & 0x3fff,
          height: buf.readUInt16LE(i + 8) & 0x3fff,
        };
      }
    }
  }
  if (chunk === 'VP8L' && buf.length >= 25) {
    const b0 = buf[21];
    const b1 = buf[22];
    const b2 = buf[23];
    const b3 = buf[24];
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return { width, height };
  }
  return { width: 0, height: 0 };
}

/** Identify PNG / JPEG / WebP / GIF bytes and read their dimensions. */
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  // PNG
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return {
      mime: 'image/png',
      ext: 'png',
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }
  // GIF
  const head6 = buf.toString('ascii', 0, 6);
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return {
      mime: 'image/gif',
      ext: 'gif',
      width: buf.readUInt16LE(6),
      height: buf.readUInt16LE(8),
    };
  }
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    const dim = jpegSize(buf);
    return { mime: 'image/jpeg', ext: 'jpg', ...dim };
  }
  // WebP
  if (
    buf.length >= 16 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const dim = webpSize(buf);
    return { mime: 'image/webp', ext: 'webp', ...dim };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Attachment storage                                                  */
/* ------------------------------------------------------------------ */

function ensureDir() {
  fs.mkdirSync(ATTACHMENTS_DIR, { recursive: true });
}

function cleanName(raw, ext) {
  let name = String(raw ?? '').trim();
  if (!name) return `image.${ext}`;
  // Drop path components and control characters; keep it short.
  name = name.replace(/^.*[\\/]/, '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!name) return `image.${ext}`;
  if (!/\.[a-z0-9]{2,5}$/i.test(name)) name += `.${ext}`;
  return name.slice(0, 120);
}

/** Public, serializable view of an attachment (safe to store in messages). */
export function attachmentPublic(meta) {
  if (!meta) return null;
  const out = {
    id: meta.id,
    name: meta.name,
    mime: meta.mime,
    size: meta.size,
    width: meta.width || 0,
    height: meta.height || 0,
    url: `/api/attachments/${meta.id}`,
    kind: meta.kind || 'upload',
    createdAt: meta.createdAt || '',
  };
  if (meta.prompt) out.prompt = meta.prompt;
  return out;
}

/**
 * Validate + store an image. Throws Error with `.status` on invalid input.
 * `mime` is only a hint: the actual bytes decide the stored type.
 */
export function saveAttachment({
  buffer,
  mime = '',
  name = '',
  kind = 'upload',
  prompt = '',
  width = 0,
  height = 0,
}) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw Object.assign(new Error('The picture is empty.'), { status: 400, code: 'empty_image' });
  }
  if (buffer.length > MAX_ATTACHMENT_BYTES) {
    throw Object.assign(new Error('That picture is too large (max 10 MB).'), {
      status: 413,
      code: 'image_too_large',
    });
  }
  const sniffed = sniffImage(buffer);
  if (!sniffed) {
    throw Object.assign(
      new Error('That file is not a supported picture. Use PNG, JPEG, WebP or GIF.'),
      { status: 400, code: 'unsupported_image' },
    );
  }
  // Reject a declared non-image type outright (defence in depth).
  const declared = String(mime || '').split(';')[0].trim().toLowerCase();
  if (declared && !declared.startsWith('image/') && declared !== 'application/octet-stream') {
    throw Object.assign(new Error('Only picture files can be attached.'), {
      status: 400,
      code: 'unsupported_image',
    });
  }
  ensureDir();
  const id = `att_${crypto.randomBytes(8).toString('hex')}`;
  const meta = {
    id,
    name: cleanName(name, sniffed.ext),
    mime: sniffed.mime,
    ext: sniffed.ext,
    size: buffer.length,
    width: Number(width) || sniffed.width || 0,
    height: Number(height) || sniffed.height || 0,
    kind: kind === 'generated' ? 'generated' : 'upload',
    prompt: String(prompt || '').slice(0, MAX_IMAGE_PROMPT),
    createdAt: nowIso(),
  };
  fs.writeFileSync(path.join(ATTACHMENTS_DIR, `${id}.${meta.ext}`), buffer);
  fs.writeFileSync(path.join(ATTACHMENTS_DIR, `${id}.json`), JSON.stringify(meta));
  return attachmentPublic(meta);
}

/** Look up an attachment's metadata. Returns null when missing/corrupt. */
export function getAttachmentMeta(id) {
  const key = String(id || '');
  if (!ID_RE.test(key)) return null;
  try {
    const raw = fs.readFileSync(path.join(ATTACHMENTS_DIR, `${key}.json`), 'utf8');
    const meta = JSON.parse(raw);
    if (!meta || meta.id !== key) return null;
    const ext = String(meta.ext || '');
    if (!MIME_BY_EXT[ext]) return null;
    if (!fs.existsSync(path.join(ATTACHMENTS_DIR, `${key}.${ext}`))) return null;
    meta.mime = MIME_BY_EXT[ext];
    return meta;
  } catch {
    return null;
  }
}

/** Read an attachment's metadata + bytes. Returns null when missing. */
export function readAttachment(id) {
  const meta = getAttachmentMeta(id);
  if (!meta) return null;
  try {
    const buffer = fs.readFileSync(path.join(ATTACHMENTS_DIR, `${meta.id}.${meta.ext}`));
    return { meta, buffer };
  } catch {
    return null;
  }
}

/** OpenAI-style data URL for a stored attachment, or '' when missing. */
export function loadAttachmentDataUrl(id) {
  const found = readAttachment(id);
  if (!found) return '';
  return `data:${found.meta.mime};base64,${found.buffer.toString('base64')}`;
}

/** Raw base64 payload (for Ollama's native `images` field), or ''. */
export function loadAttachmentBase64(id) {
  const found = readAttachment(id);
  if (!found) return '';
  return found.buffer.toString('base64');
}

/* ------------------------------------------------------------------ */
/* Image generation                                                    */
/* ------------------------------------------------------------------ */

function aspectSize(aspect) {
  const a = String(aspect || 'square').trim().toLowerCase();
  if (['landscape', 'wide', '16:9', '4:3', 'horizontal'].includes(a)) {
    return { width: 1024, height: 768 };
  }
  if (['portrait', 'tall', '9:16', '3:4', 'vertical'].includes(a)) {
    return { width: 768, height: 1024 };
  }
  return { width: 1024, height: 1024 };
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('stopped'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('stopped'), { name: 'AbortError' }));
    };
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });

function timeoutSignal(ms, outer) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error('timed out')), ms);
  timer.unref?.();
  const onOuter = () => controller.abort(outer.reason || new Error('stopped'));
  if (outer) {
    if (outer.aborted) controller.abort(outer.reason || new Error('stopped'));
    else outer.addEventListener?.('abort', onOuter, { once: true });
  }
  return {
    signal: controller.signal,
    done() {
      clearTimeout(timer);
      outer?.removeEventListener?.('abort', onOuter);
    },
  };
}

async function fetchImageBuffer(url, { headers = {}, signal, timeoutMs = 120_000 } = {}) {
  const t = timeoutSignal(timeoutMs, signal);
  try {
    const res = await fetch(url, { headers, signal: t.signal });
    const buf = Buffer.from(await res.arrayBuffer());
    return { res, buf };
  } finally {
    t.done();
  }
}

/** Parse "Retry after 40s" from Pollinations' free-limit error. */
function retryAfterSeconds(text) {
  const m = /retry after\s+(\d+)\s*s/i.exec(String(text || ''));
  return m ? Number(m[1]) : 0;
}

async function generateViaPollinations({ prompt, width, height, seed, signal }) {
  const apiKey = String(process.env.POLLINATIONS_API_KEY || '').trim();
  const base = String(process.env.NORU_IMAGE_BASE_URL || 'https://image.pollinations.ai').replace(
    /\/+$/,
    '',
  );
  const buildUrl = () =>
    `${base}/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&seed=${seed}&nologo=true`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { res, buf } = await fetchImageBuffer(buildUrl(), {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal,
      timeoutMs: 120_000,
    });
    if (res.ok) {
      const sniffed = sniffImage(buf);
      if (!sniffed) throw new Error('the image service did not return a picture');
      return { buffer: buf, mime: sniffed.mime, width: sniffed.width, height: sniffed.height, provider: 'pollinations' };
    }
    const text = buf.toString('utf8').slice(0, 600);
    // Free tier allows one image every ~45s per network. Wait out a short
    // cooldown once so a second image in the same request still succeeds.
    if (res.status === 402 && /FREE_LIMIT|free limit/i.test(text) && attempt === 0) {
      const wait = Math.min(55, Math.max(3, retryAfterSeconds(text) || 40));
      await sleep((wait + 1) * 1000, signal);
      continue;
    }
    if (res.status === 402 && /FREE_LIMIT|free limit/i.test(text)) {
      const wait = retryAfterSeconds(text) || 40;
      throw new Error(
        `the free image service is cooling down — try again in about ${wait}s (it allows one free image every 45 seconds)`,
      );
    }
    let detail = text;
    try {
      const j = JSON.parse(text);
      detail = j?.error?.message || j?.message || detail;
    } catch {
      /* keep raw */
    }
    throw new Error(`image service error (${res.status}): ${String(detail).slice(0, 200)}`);
  }
  throw new Error('image service is unavailable');
}

function openAiImageSize(width, height) {
  if (width > height) return '1536x1024';
  if (height > width) return '1024x1536';
  return '1024x1024';
}

async function generateViaOpenAI({ cfg, prompt, width, height, signal }) {
  const key = providerKey(cfg, 'openai');
  if (!key) throw new Error('no OpenAI key');
  const base = providerBase(cfg, 'openai').replace(/\/+$/, '');
  const models = [process.env.NOVA_OPENAI_IMAGE_MODEL || 'gpt-image-1', 'dall-e-3'];
  let lastErr = null;
  for (const model of models) {
    const body = {
      model,
      prompt,
      n: 1,
      size: openAiImageSize(width, height),
    };
    if (model === 'dall-e-3') body.response_format = 'b64_json';
    const t = timeoutSignal(120_000, signal);
    try {
      const res = await fetch(`${base}/images/generations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
        signal: t.signal,
      });
      const text = await res.text();
      if (!res.ok) {
        let detail = text.slice(0, 300);
        try {
          const j = JSON.parse(text);
          detail = j?.error?.message || detail;
        } catch {
          /* keep raw */
        }
        lastErr = new Error(`OpenAI image error (${res.status}): ${detail}`);
        continue;
      }
      const j = JSON.parse(text);
      const item = j?.data?.[0] || {};
      let buf = null;
      if (item.b64_json) buf = Buffer.from(item.b64_json, 'base64');
      else if (item.url) {
        const got = await fetchImageBuffer(item.url, { signal, timeoutMs: 90_000 });
        if (!got.res.ok) throw new Error(`could not download generated image (${got.res.status})`);
        buf = got.buf;
      }
      const sniffed = buf ? sniffImage(buf) : null;
      if (!sniffed) throw new Error('OpenAI returned no usable image');
      return { buffer: buf, mime: sniffed.mime, width: sniffed.width, height: sniffed.height, provider: 'openai' };
    } catch (err) {
      lastErr = err;
    } finally {
      t.done();
    }
  }
  throw lastErr || new Error('OpenAI image generation failed');
}

// One generation at a time so concurrent tool calls don't trip the free-tier
// rate limit against each other.
let generationQueue = Promise.resolve();
function enqueue(task) {
  const run = generationQueue.then(task, task);
  generationQueue = run.catch(() => {});
  return run;
}

/** Generate a picture. Returns {buffer, mime, width, height, provider}. */
export async function generateImage({ cfg, prompt, aspect = 'square', seed, signal } = {}) {
  const cleanPrompt = String(prompt ?? '').trim().slice(0, MAX_IMAGE_PROMPT);
  if (!cleanPrompt) throw Object.assign(new Error('a prompt is required'), { status: 400 });
  const { width, height } = aspectSize(aspect);
  const useSeed =
    Number.isFinite(Number(seed)) && Number(seed) > 0
      ? Math.floor(Number(seed)) % 2_000_000_000
      : crypto.randomInt(1, 2_000_000_000);
  return enqueue(async () => {
    let firstErr = null;
    try {
      return await generateViaPollinations({ prompt: cleanPrompt, width, height, seed: useSeed, signal });
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      firstErr = err;
    }
    if (providerKey(cfg, 'openai')) {
      try {
        return await generateViaOpenAI({ cfg, prompt: cleanPrompt, width, height, signal });
      } catch (err) {
        if (err?.name === 'AbortError' || signal?.aborted) throw err;
        // Prefer the free service's clearer error if both fail.
      }
    }
    throw firstErr || new Error('no image provider is available');
  });
}

function imageNameFromPrompt(prompt) {
  const slug = String(prompt || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `nova-${slug || 'image'}.png`;
}

/** Tool runner: generate an image, store it, and return a marker the agent
 *  loop turns into an inline picture in the chat. */
export async function runGenerateImageTool(cfg, args = {}) {
  const prompt = String(args?.prompt ?? '').trim().slice(0, MAX_IMAGE_PROMPT);
  if (!prompt) return 'error: describe the picture you want in `prompt`';
  try {
    const img = await generateImage({ cfg, prompt, aspect: args?.aspect, seed: args?.seed });
    const meta = saveAttachment({
      buffer: img.buffer,
      name: imageNameFromPrompt(prompt),
      kind: 'generated',
      prompt,
      width: img.width,
      height: img.height,
    });
    return `IMAGE_GENERATED:${JSON.stringify({ ...meta, provider: img.provider })}`;
  } catch (err) {
    return `error: could not generate the picture — ${err?.message || String(err)}`;
  }
}

/** Parse a generate_image tool result. Returns image metadata or null. */
export function parseGeneratedImageResult(result) {
  const s = String(result ?? '');
  if (!s.startsWith('IMAGE_GENERATED:')) return null;
  try {
    const j = JSON.parse(s.slice('IMAGE_GENERATED:'.length));
    if (!j || !j.id || !j.url) return null;
    return {
      id: j.id,
      name: j.name || 'image.png',
      mime: j.mime || 'image/png',
      size: j.size || 0,
      width: j.width || 0,
      height: j.height || 0,
      url: j.url,
      kind: 'generated',
      prompt: j.prompt || '',
      provider: j.provider || '',
      createdAt: j.createdAt || nowIso(),
    };
  } catch {
    return null;
  }
}
