import { PROVIDERS, providerKey, providerBase } from './store.js';
import { efficiencyDef } from './efficiency.js';
import { createThinkStripper } from './thinking.js';
import {
  nativeArgsToString,
  numCtxForModel,
  parseContextLength,
  parsePlainToolResponse,
  planOllamaContext,
  shouldUsePlainToolProtocol,
  thinkingHeadroom,
  toOllamaMessages,
  toOllamaPlainToolMessages,
  toOllamaTools,
  usesPlainToolProtocol,
} from './ollama-native.js';

/** In-memory cooldowns so the pool doesn't retry a spent quota. */
const cooldowns = new Map(); // key -> until (ms epoch)
const providerPaused = new Map(); // providerId -> until
const hostedQuota = new Map(); // providerId -> { until, message, code, status }

const COOLDOWN_DEFAULT = 60_000;
const COOLDOWN_RATE_LIMIT = 90_000;
const COOLDOWN_DAILY = 60 * 60_000;
const COOLDOWN_KEY = 30 * 60_000;
const COOLDOWN_UPSTREAM_QUOTA = 60_000;

const UPSTREAM_QUOTA_RE = /no remaining credits|out[_ -]?of[_ -]?credits|remaining credits|insufficient[_\s-]?(?:credits?|funds?|balance)|credit balance/i;

/** The upstream/gateway account behind a provider has run out of credits. */
export function isUpstreamQuotaError(err) {
  if (!err) return false;
  if (err.code === 'upstream_quota') return true;
  return UPSTREAM_QUOTA_RE.test(String(err.message || ''));
}

/** An active provider-wide quota block (set after an out-of-credits error). */
export function hostedQuotaIssue(providerId = 'noru') {
  const hit = hostedQuota.get(providerId);
  if (!hit) return null;
  if (hit.until <= Date.now()) {
    hostedQuota.delete(providerId);
    return null;
  }
  return { ...hit, remainingMs: hit.until - Date.now() };
}

function noteUpstreamQuota(providerId, err) {
  if (!providerId) return;
  hostedQuota.set(providerId, {
    until: Date.now() + COOLDOWN_UPSTREAM_QUOTA,
    code: 'upstream_quota',
    status: err?.status ?? 0,
    message: String(err?.message || 'Upstream model credits are exhausted.'),
  });
}

export function cooldownRemaining(providerId, model) {
  const until = cooldowns.get(`${providerId}:${model}`) ?? 0;
  return Math.max(0, until - Date.now());
}

export function isProviderPaused(providerId) {
  return (providerPaused.get(providerId) ?? 0) > Date.now();
}

export function clearCooldowns() {
  cooldowns.clear();
  providerPaused.clear();
  hostedQuota.clear();
  // Provider settings may have changed (new key/base URL, Ollama started or a
  // model was pulled), so refresh the model catalogs on the next pool build.
  catalogCache.clear();
}

/** Map an error to a cooldown. Providers phrase this differently; be loose. */
function applyCooldown(providerId, model, err) {
  if (isUpstreamQuotaError(err)) {
    noteUpstreamQuota(providerId, err);
    return;
  }
  if (isFixableHostedError(providerId, err)) return;
  const msg = String(err?.message ?? '');
  const status = err?.status ?? 0;
  let ms = COOLDOWN_DEFAULT;

  const retry = /try again in\s+([0-9]+)m?([0-9]+)?s?/i.exec(msg);
  if (retry) {
    const mins = Number(retry[1] || 0);
    const secs = Number(retry[2] || 0);
    ms = Math.max(ms, (mins * 60 + secs) * 1000);
  }
  if (status === 401 || status === 403) {
    providerPaused.set(providerId, Date.now() + COOLDOWN_KEY);
    return;
  }
  if (status === 429) ms = Math.max(ms, COOLDOWN_RATE_LIMIT);
  if (/daily|per day|quota exceeded|insufficient_quota/i.test(msg)) {
    ms = Math.max(ms, COOLDOWN_DAILY);
  }
  if (status === 404 || /model.*(not found|does not exist|decommissioned|retired)/i.test(msg)) {
    ms = Math.max(ms, 24 * 60 * 60_000);
  }
  cooldowns.set(`${providerId}:${model}`, Date.now() + ms);
}

class ProviderError extends Error {
  constructor(message, status, providerId, model, code = null) {
    super(message);
    this.status = status;
    this.providerId = providerId;
    this.model = model;
    this.code = code;
  }
}

/** Auth/quota problems on the hosted provider must not pause the provider:
 *  the user can fix them instantly by upgrading, renewing or topping up.
 *  Upstream out-of-credits is different (it is the gateway's account, not the
 *  user's plan) and is handled separately as a provider-wide quota block. */
function isFixableHostedError(providerId, err) {
  if (providerId !== 'noru') return false;
  if (isUpstreamQuotaError(err)) return false;
  return [401, 402, 403, 429].includes(err?.status ?? 0);
}

/** Headers for talking to a provider (shared by chat + catalog calls). */
function providerHeaders(providerId, cfg, key) {
  const headers = { 'Content-Type': 'application/json' };
  const spec = PROVIDERS[providerId];
  if (providerId === 'noru') {
    // Hosted tier: the license key (or env override) authenticates the plan;
    // the install id lets the gateway count the anonymous free allowance.
    const token = key || cfg.billing?.licenseKey || '';
    if (token) headers.Authorization = `Bearer ${token}`;
    if (cfg.billing?.deviceId) headers['X-Noru-Device'] = cfg.billing.deviceId;
  } else if (providerId === 'anthropic') {
    if (key) headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
  } else if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (providerId === 'openrouter') {
    headers['HTTP-Referer'] = 'http://localhost:4747';
    headers['X-Title'] = 'Nova';
  }
  if (spec?.native) delete headers.Authorization;
  return headers;
}

async function errorFromResponse(res, spec, providerId, model, label) {
  const text = await res.text().catch(() => '');
  let detail = text.slice(0, 500);
  let code = null;
  try {
    const j = JSON.parse(text);
    detail = j?.error?.message ?? j?.message ?? detail;
    code = j?.error?.code ?? null;
  } catch {
    /* keep raw */
  }
  // Normalize upstream credit exhaustion even from an older gateway that
  // reports it as a generic upstream_error, so the pool stops retrying tiers.
  const normalizedCode =
    providerId === 'noru' && (code === 'upstream_quota' || UPSTREAM_QUOTA_RE.test(String(detail || '')))
      ? 'upstream_quota'
      : code;
  const prefix = label === undefined ? (spec?.label ?? providerId) : label;
  return new ProviderError(
    prefix ? `${prefix}: ${res.status} ${detail}` : detail,
    res.status,
    providerId,
    model,
    normalizedCode,
  );
}

async function request(providerId, cfg, model, body, signal) {
  const key = providerKey(cfg, providerId);
  const base = providerBase(cfg, providerId);
  const spec = PROVIDERS[providerId];
  if (!base) throw new ProviderError(`no base URL for ${providerId}`, 400, providerId, model);
  if (!key && !spec?.local && !spec?.hosted) {
    throw new ProviderError(`${spec?.label ?? providerId} has no API key`, 401, providerId, model);
  }

  const headers = providerHeaders(providerId, cfg, key);
  let res;
  try {
    res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    const where = providerId === 'noru' ? ` at ${base}` : '';
    throw new ProviderError(
      `${spec?.label ?? providerId} is unreachable${where} (${err.cause?.code || err.message})`,
      0,
      providerId,
      model,
    );
  }

  if (!res.ok) {
    // For the hosted tier the gateway already writes user-facing messages
    // ("Daily limit reached…"); keep them clean instead of prefixing a label.
    const label = providerId === 'noru' ? '' : spec?.label;
    throw await errorFromResponse(res, spec, providerId, model, label);
  }
  return res;
}

/** Parse an SSE body, calling onEvent for each JSON payload. */
async function readSse(res, onEvent) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n\n')) !== -1) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          onEvent(JSON.parse(data));
        } catch {
          /* ignore malformed keepalives */
        }
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Anthropic (Claude) native Messages API                              */
/* ------------------------------------------------------------------ */

/** OpenAI-style content (text + image_url parts) -> Anthropic blocks. */
function toAnthropicBlocks(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content || ' ' }];
  if (!Array.isArray(content)) return [{ type: 'text', text: String(content ?? ' ') }];
  const blocks = [];
  for (const part of content) {
    if (typeof part === 'string') {
      blocks.push({ type: 'text', text: part });
    } else if (part?.type === 'image_url') {
      const url = String(part.image_url?.url ?? '');
      const data = /^data:([^;,]+);base64,(.+)$/is.exec(url);
      if (data) {
        blocks.push({ type: 'image', source: { type: 'base64', media_type: data[1], data: data[2] } });
      } else if (/^https?:\/\//i.test(url)) {
        blocks.push({ type: 'image', source: { type: 'url', url } });
      }
    } else if (typeof part?.text === 'string') {
      blocks.push({ type: 'text', text: part.text });
    }
  }
  if (!blocks.length) blocks.push({ type: 'text', text: ' ' });
  return blocks;
}

/** OpenAI-shaped wire messages -> Anthropic's system + messages blocks. */
export function toAnthropicMessages(messages) {
  let system = '';
  const out = [];
  const push = (role, blocks) => {
    if (!blocks.length) return;
    const last = out.at(-1);
    if (last && last.role === role) last.content.push(...blocks);
    else out.push({ role, content: [...blocks] });
  };
  for (const m of messages) {
    if (m.role === 'system') {
      system += (system ? '\n\n' : '') + (m.content || '');
    } else if (m.role === 'user') {
      push('user', toAnthropicBlocks(m.content));
    } else if (m.role === 'assistant') {
      const blocks = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const c of m.tool_calls ?? []) {
        let input = {};
        try {
          input = JSON.parse(c.function?.arguments || '{}') || {};
        } catch {
          input = {};
        }
        blocks.push({ type: 'tool_use', id: c.id, name: c.function?.name, input });
      }
      push('assistant', blocks);
    } else if (m.role === 'tool') {
      push('user', [
        { type: 'tool_result', tool_use_id: m.tool_call_id, content: String(m.content ?? '') },
      ]);
    }
  }
  if (!out.length || out[0].role !== 'user') {
    out.unshift({ role: 'user', content: [{ type: 'text', text: '(begin)' }] });
  }
  if (out.at(-1).role === 'assistant') {
    out.push({ role: 'user', content: [{ type: 'text', text: '(continue)' }] });
  }
  return { system, messages: out };
}

async function anthropicStream({
  cfg,
  providerId,
  model,
  messages,
  tools,
  temperature = 0.4,
  signal,
  onText,
  maxTokens,
}) {
  const key = providerKey(cfg, providerId);
  const base = providerBase(cfg, providerId).replace(/\/$/, '');
  const spec = PROVIDERS[providerId];
  if (!key) throw new ProviderError('Anthropic (Claude) has no API key', 401, providerId, model);
  const { system, messages: wireMessages } = toAnthropicMessages(messages);
  const body = {
    model,
    max_tokens:
      Number.isFinite(maxTokens) && maxTokens > 0
        ? Math.max(1, Math.floor(maxTokens))
        : Number(process.env.ANTHROPIC_MAX_TOKENS) || 8192,
    messages: wireMessages,
    stream: true,
  };
  if (system) body.system = system;
  if (temperature !== undefined) body.temperature = Math.min(1, Math.max(0, temperature));
  if (tools?.length) {
    body.tools = tools.map((t) => ({
      name: t.function?.name ?? t.name,
      description: t.function?.description ?? '',
      input_schema: t.function?.parameters ?? { type: 'object', properties: {} },
    }));
  }

  let res;
  try {
    res = await fetch(`${base}/messages`, {
      method: 'POST',
      headers: providerHeaders(providerId, cfg, key),
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    const pe = new ProviderError(
      `${spec?.label ?? providerId} is unreachable (${err.cause?.code || err.message})`,
      0,
      providerId,
      model,
    );
    applyCooldown(providerId, model, pe);
    throw pe;
  }
  if (!res.ok) {
    const pe = await errorFromResponse(res, spec, providerId, model);
    applyCooldown(providerId, model, pe);
    throw pe;
  }

  let text = '';
  const calls = [];
  let usage = null;
  let finish = null;
  const contentType = res.headers.get('content-type') ?? '';
  // Claude's thinking blocks are ignored above; also trim any inline think
  // tags so only the visible reply is streamed and saved.
  const think = createThinkStripper();
  const pushText = (raw) => {
    const visible = think.feed(raw);
    if (!visible) return;
    text += visible;
    if (onText) onText(visible);
  };

  const ingestBlock = (block, index) => {
    if (block?.type === 'text' && block.text) {
      pushText(block.text);
    } else if (block?.type === 'tool_use') {
      calls[index] = { id: block.id || '', name: block.name || '', args: '' };
    }
  };

  if (contentType.includes('application/json')) {
    const j = await res.json();
    for (const [i, b] of (j.content ?? []).entries()) {
      if (b.type === 'tool_use') {
        calls[i] = { id: b.id, name: b.name, args: JSON.stringify(b.input ?? {}) };
      } else {
        ingestBlock(b, i);
      }
    }
    if (j.usage) {
      usage = {
        prompt_tokens: j.usage.input_tokens ?? 0,
        completion_tokens: j.usage.output_tokens ?? 0,
      };
    }
    finish = j.stop_reason ?? null;
  } else {
    await readSse(res, (ev) => {
      switch (ev.type) {
        case 'message_start': {
          const u = ev.message?.usage;
          if (u) usage = { prompt_tokens: u.input_tokens ?? 0, completion_tokens: u.output_tokens ?? 0 };
          break;
        }
        case 'content_block_start':
          ingestBlock(ev.content_block, ev.index ?? 0);
          break;
        case 'content_block_delta': {
          const d = ev.delta;
          if (d?.type === 'text_delta' && d.text) {
            pushText(d.text);
          } else if (d?.type === 'input_json_delta') {
            const c = calls[ev.index ?? 0];
            if (c) c.args += d.partial_json || '';
          }
          break;
        }
        case 'message_delta': {
          if (ev.usage) {
            usage ??= { prompt_tokens: 0, completion_tokens: 0 };
            usage.completion_tokens = ev.usage.output_tokens ?? usage.completion_tokens;
          }
          if (ev.delta?.stop_reason) finish = ev.delta.stop_reason;
          break;
        }
        default:
          break;
      }
    });
  }

  const tail = think.flush();
  if (tail) {
    text += tail;
    if (onText) onText(tail);
  }

  const toolCalls = calls
    .filter((c) => c && c.name)
    .map((c, i) => ({
      id: c.id || `toolu_${Date.now()}_${i}`,
      name: c.name,
      args: c.args || '{}',
    }));

  return { text, toolCalls, usage, finish, providerId, model };
}

/** Nova Cloud errors that mean "no upstream gateway is serving models" —
 *  in that case noru-1 quietly runs on a local Ollama model instead. */
function isLocalNoruFallback(err) {
  if (!err) return false;
  if (err.providerId && err.providerId !== 'noru') return false;
  if (isUpstreamQuotaError(err)) return false; // handled with a provider-wide block
  if (err.status === 0) return true; // gateway offline / unreachable
  // Free hosted models can hit OpenRouter's shared free-model rate/daily cap
  // or have a transient upstream failure. Quietly answer through the local
  // model instead of showing an error card; the next turn tries the hosted
  // model again. (upstream_quota is handled separately before this check.)
  if (
    err.code === 'upstream_error' ||
    err.code === 'upstream_unreachable' ||
    err.code === 'upstream_rate_limit' ||
    err.status === 429 ||
    err.status === 502 ||
    err.status === 504
  ) {
    return true;
  }
  return (
    err.status === 503 &&
    (err.code === 'gateway_not_configured' || err.code === 'local_model_unavailable')
  );
}

/** Local Ollama models preferred for each hosted `noru-*` model when the
 *  desktop app has to fall back locally (gateway offline, not configured, or
 *  upstream out of credits). DeepSeek-R1 is the default for every Nova Cloud
 *  tier when installed; the older per-tier models stay as explicit fallbacks
 *  for machines that don't have it. */
// Fast, non-reasoning local models come first so a local fallback turn replies
// in a couple of seconds instead of stalling on DeepSeek-R1's hidden reasoning.
// DeepSeek-R1 stays next in line as the stronger fallback if the fast model
// fails or returns an empty reply.
const FAST_LOCAL_PREFS = ['qwen3.5:4b', 'qwen3.5', 'llama3.2:3b', 'llama3.2'];
const DEEPSEEK_LOCAL_PREFS = ['deepseek-r1:latest', 'deepseek-r1'];
const NORU_LOCAL_PREFS = {
  'noru-1': [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
  'noru-1-lite': [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
  'noru-1-pro': [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS, 'qwen3.8:27b', 'qwen3.8', 'gemma4:12b'],
  'noru-1-max': [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS, 'qwen4:latest', 'gemma4:12b', 'qwen3.8:27b'],
  'noru-2-swift': [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
  'noru-2-prism': [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
  'noru-2-sage': [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS, 'qwen4:latest', 'gemma4:12b', 'qwen3.8:27b'],
};

/** Which local Ollama models are behind a `noru-*` alias, in order: the
 *  preferred DeepSeek-R1 first, then the other installed models as fallbacks. */
async function localNoruModels(cfg, requested) {
  const pinned = (process.env.NORU_LOCAL_MODEL || process.env.OLLAMA_MODEL || '').trim();
  if (pinned) return [pinned];
  const local = await listModels(cfg, 'ollama');
  if (!local.length) return [];
  const prefs = NORU_LOCAL_PREFS[requested] ?? [];
  const out = [];
  const add = (id) => {
    if (id && !out.includes(id)) out.push(id);
  };
  for (const pref of prefs) {
    const hit = local.find((id) => id === pref || id.split(':')[0] === pref);
    if (hit) add(hit);
  }
  if (requested && local.includes(requested)) add(requested);
  for (const id of local) add(id);
  return out;
}

/** Which local Ollama model is behind the `noru-*` alias right now. */
async function localNoruModel(cfg, requested) {
  const models = await localNoruModels(cfg, requested);
  return models[0] || '';
}

/** Ollama capabilities + context length per local model (from native
 *  /api/show), cached so we only turn on reasoning for models that actually
 *  support thinking and size the context window to what the model allows. */
const ollamaCapsCache = new Map(); // `${root}|${model}` -> { at, caps, contextLength }

async function ollamaInfo(cfg, model) {
  const root = ollamaRoot(cfg);
  const key = `${root}|${model}`;
  const cached = ollamaCapsCache.get(key);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached;
  let caps = [];
  let contextLength = 0;
  let ok = false;
  try {
    const res = await fetch(`${root}/api/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, name: model }),
      signal: AbortSignal.timeout(2_000),
    });
    if (res.ok) {
      const j = await res.json();
      caps = Array.isArray(j?.capabilities) ? j.capabilities.map((c) => String(c)) : [];
      contextLength = parseContextLength(j);
      ok = true;
    }
  } catch {
    /* older Ollama or unreachable: treat as not thinking-capable */
  }
  // Cache successful lookups for 10 minutes; failures briefly so a newly
  // started Ollama is picked up quickly.
  const info = { at: Date.now() - (ok ? 0 : 9 * 60_000), caps, contextLength };
  ollamaCapsCache.set(key, info);
  return info;
}

/** Extract plain text from an OpenAI-style `content` value (string or parts). */
function contentToText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (typeof part?.text === 'string') return part.text;
      if (typeof part?.content === 'string') return part.content;
      return '';
    })
    .join('');
}

/** Parse a newline-delimited JSON body (Ollama's native streaming format). */
async function readNdjson(res, onObject) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const emitLine = (line) => {
    const s = line.trim();
    if (!s) return;
    let obj;
    try {
      obj = JSON.parse(s);
    } catch {
      return; // ignore malformed keepalives
    }
    onObject(obj);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n')) !== -1) {
      emitLine(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
    }
  }
  buf += decoder.decode();
  if (buf.trim()) emitLine(buf);
}

/** A local reasoning model that thinks longer than this before producing any
 *  visible reply is aborted so the next local model can answer instead of
 *  stalling the chat for a minute or more. */
const LOCAL_PLAIN_THINKING_CHAR_LIMIT = 4000;
/** Allow time for a cold model swap/load before any streamed chunk arrives. */
const LOCAL_PLAIN_RESPONSE_TIMEOUT_MS = 45_000;
/** Once hidden reasoning starts, don't let it run longer than this. */
const LOCAL_PLAIN_REASONING_TIMEOUT_MS = 20_000;

/**
 * Local Ollama turn through the native `/api/chat` endpoint.
 *
 * The OpenAI-compatible endpoint cannot set `num_ctx`, so on Ollama 0.40+
 * long prompts fail or the model runs out of window while still reasoning
 * (returning an empty final answer). Native chat lets us size the context per
 * efficiency level, toggle `think` for thinking-capable models, and trim old
 * turns so the request always fits.
 */
async function ollamaNativeStreamChat({
  cfg,
  providerId,
  model,
  messages,
  tools,
  temperature = 0.4,
  signal,
  onText,
  efficiency,
  maxTokens,
  reasoningEffort,
}) {
  const hasEfficiency = efficiency !== undefined && efficiency !== null && efficiency !== '';
  const eff = efficiencyDef(efficiency);
  const info = await ollamaInfo(cfg, model);
  const canThink = info.caps.includes('thinking');
  const forcedEffort = String(reasoningEffort ?? '').trim().toLowerCase();
  const nativeTools = toOllamaTools(tools);
  // DeepSeek-R1 always uses plain JSON; other local models use native tools
  // unless their native schemas are too large to fit a GPU-friendly context
  // (for example a Roblox Studio MCP catalog).
  const plainTools = Boolean(nativeTools) && shouldUsePlainToolProtocol(model, tools);
  let think = false;
  if (canThink) {
    if (forcedEffort === 'none') think = false;
    else think = hasEfficiency ? eff.reasoningEffort !== 'none' : true;
  }
  // Local fallback must stay fast: non-DeepSeek thinking-capable models
  // (Qwen/Llama/Gemma) always answer directly instead of spending seconds on
  // hidden reasoning. DeepSeek-R1 remains the reasoning fallback and still
  // gets the early-abort guards below.
  if (canThink && !usesPlainToolProtocol(model)) think = false;
  const outputCap = Number.isFinite(maxTokens) && maxTokens > 0 ? Math.max(1, Math.floor(maxTokens)) : 0;
  const effortId = forcedEffort === 'none' ? 'medium' : hasEfficiency ? eff.id : 'medium';
  const thinkBudget = think ? thinkingHeadroom(effortId) : 0;
  // Thinking tokens count against num_predict, so give reasoning its own
  // allowance beyond the reply budget (never shrinking the reply itself).
  const effectiveOutputCap = outputCap
    ? outputCap + thinkBudget
    : thinkBudget
      ? thinkBudget + 4096
      : 0;
  // Pick the smallest context that fits messages + tool schemas + the reply
  // (and hidden reasoning). 8K stays on the GPU for 8B models; only oversized
  // prompts step up to 12K/16K instead of crawling at 32K on CPU. The plain
  // JSON tool protocol omits `body.tools`, so huge schemas (for example an MCP
  // server's tool list) must not be counted as prompt tokens or they force a
  // bigger, slower context and starve the reply budget.
  const plan = planOllamaContext({
    effortId,
    modelContextLength: info.contextLength,
    messages,
    tools: plainTools ? [] : nativeTools,
    outputCap: effectiveOutputCap,
  });
  const { numCtx, outputLimit } = plan;
  const fitted = plan.messages;
  const nativeMessages = plainTools
    ? toOllamaPlainToolMessages(fitted)
    : toOllamaMessages(fitted);
  const baseTemperature = Math.min(
    1,
    Math.max(0, Number.isFinite(temperature) ? temperature : 0.4),
  );
  // Plain-protocol reasoning models (DeepSeek-R1) drift into repetitive or
  // invented tool JSON at higher sampling temperatures. A slightly lower
  // temperature keeps tool calls and post-tool answers short and decisive.
  const localTemperature = plainTools ? Math.min(baseTemperature, 0.3) : baseTemperature;
  const options = {
    num_ctx: numCtx,
    temperature: localTemperature,
  };
  if (outputLimit) options.num_predict = outputLimit;
  const body = {
    model,
    messages: nativeMessages,
    stream: true,
    think,
    keep_alive: '30m',
    options,
  };
  if (nativeTools && !plainTools) body.tools = nativeTools;

  const root = ollamaRoot(cfg);
  const localAbort = new AbortController();
  let reasoningStopped = false;
  const onExternalAbort = () => localAbort.abort();
  if (signal) {
    if (signal.aborted) localAbort.abort();
    else signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  let firstTextTimer = null;
  let reasoningTimerArmed = false;
  const clearFirstTextTimer = () => {
    if (firstTextTimer) {
      clearTimeout(firstTextTimer);
      firstTextTimer = null;
    }
  };
  const armReasoningTimer = () => {
    if (reasoningTimerArmed) return;
    reasoningTimerArmed = true;
    clearFirstTextTimer();
    firstTextTimer = setTimeout(stopLongReasoning, LOCAL_PLAIN_REASONING_TIMEOUT_MS);
  };
  const reasoningTimeoutError = () =>
    new ProviderError(
      'Local model spent too long reasoning without answering',
      504,
      providerId,
      model,
      'local_reasoning_timeout',
    );
  const stopLongReasoning = () => {
    if (reasoningStopped || signal?.aborted) return;
    reasoningStopped = true;
    localAbort.abort();
  };
  firstTextTimer = setTimeout(stopLongReasoning, LOCAL_PLAIN_RESPONSE_TIMEOUT_MS);

  let res;
  try {
    res = await fetch(`${root}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: localAbort.signal,
    });
  } catch (err) {
    clearFirstTextTimer();
    signal?.removeEventListener?.('abort', onExternalAbort);
    if (reasoningStopped) throw reasoningTimeoutError();
    if (signal?.aborted) throw err;
    throw new ProviderError(
      `Ollama is unreachable (${err.cause?.code || err.message})`,
      0,
      providerId,
      model,
    );
  }
  if (!res.ok) {
    clearFirstTextTimer();
    signal?.removeEventListener?.('abort', onExternalAbort);
    const raw = await res.text().catch(() => '');
    let detail = raw.slice(0, 500);
    try {
      const j = JSON.parse(raw);
      detail =
        (typeof j?.error === 'string' ? j.error : j?.error?.message) ?? j?.message ?? detail;
    } catch {
      /* keep raw */
    }
    throw new ProviderError(`Ollama: ${res.status} ${detail}`, res.status, providerId, model);
  }

  let text = '';
  const calls = []; // {id, name, args}
  let usage = null;
  let finish = null;
  const thinkStripper = createThinkStripper();
  // DeepSeek-R1's plain JSON tool protocol: hold back JSON-looking content
  // until the stream ends so a provisional tool call or an invented tool
  // object is never flashed in the chat bubble. Normal prose streams live.
  let heldText = '';
  let plainDecided = false;
  let streamedAny = false;
  let thinkingChars = 0;
  const pushVisible = (visible) => {
    if (!visible) return;
    clearFirstTextTimer();
    text += visible;
    if (!plainTools) {
      streamedAny = true;
      if (onText) onText(visible);
      return;
    }
    if (plainDecided) {
      streamedAny = true;
      if (onText) onText(visible);
      return;
    }
    heldText += visible;
    const trimmed = heldText.trimStart();
    if (!trimmed) return;
    const first = trimmed[0];
    if (first === '{' || first === '[' || first === '`') return;
    plainDecided = true;
    streamedAny = true;
    const out = heldText;
    heldText = '';
    if (onText) onText(out);
  };
  const pushText = (raw) => {
    const visible = thinkStripper.feed(raw);
    pushVisible(visible);
  };
  const handleChunk = (j) => {
    if (!j || typeof j !== 'object') return;
    if (j.error) {
      const msg = typeof j.error === 'string' ? j.error : j.error.message || 'stream error';
      throw new ProviderError(`Ollama: ${msg}`, 502, providerId, model);
    }
    const msg = j.message;
    if (msg) {
      const raw = contentToText(msg.content);
      if (raw) pushText(raw);
      // msg.thinking / msg.reasoning are hidden model reasoning: never shown.
      const hiddenReasoning = contentToText(msg.thinking) || contentToText(msg.reasoning);
      if (hiddenReasoning) {
        armReasoningTimer();
        thinkingChars += hiddenReasoning.length;
        if (!text && !calls.length && thinkingChars > LOCAL_PLAIN_THINKING_CHAR_LIMIT) {
          // This model is stuck in a long chain of thought. Stop it and let
          // the provider/agent try the next local model instead of stalling.
          stopLongReasoning();
          throw reasoningTimeoutError();
        }
      }
      if (Array.isArray(msg.tool_calls)) {
        for (const tc of msg.tool_calls) {
          const fn = tc?.function || tc || {};
          const name = fn.name || '';
          if (!name) continue;
          clearFirstTextTimer();
          calls.push({
            id: tc?.id || `call_${Date.now()}_${calls.length}`,
            name,
            args: nativeArgsToString(fn.arguments),
          });
        }
      }
    }
    if (j.done) {
      finish = j.done_reason || finish;
      const prompt = Number(j.prompt_eval_count);
      const completion = Number(j.eval_count);
      if (Number.isFinite(prompt) || Number.isFinite(completion)) {
        usage = {
          prompt_tokens: Number.isFinite(prompt) ? prompt : 0,
          completion_tokens: Number.isFinite(completion) ? completion : 0,
          total_tokens:
            (Number.isFinite(prompt) ? prompt : 0) + (Number.isFinite(completion) ? completion : 0),
        };
      }
    }
  };

  const contentType = res.headers.get('content-type') ?? '';
  try {
    if (contentType.includes('application/json')) {
      handleChunk(await res.json());
    } else {
      await readNdjson(res, handleChunk);
    }
  } catch (err) {
    if (reasoningStopped) throw reasoningTimeoutError();
    throw err;
  } finally {
    clearFirstTextTimer();
    signal?.removeEventListener?.('abort', onExternalAbort);
  }

  const tail = thinkStripper.flush();
  if (tail) pushVisible(tail);
  const toolCalls = calls.filter((c) => c && c.name);
  if (!toolCalls.length) {
    const parsed = parsePlainToolResponse(text, tools);
    if (parsed.calls?.length) {
      // The content was a tool request, so the visible reply is empty; any
      // held JSON was never streamed, and the agent can reset old text.
      return { text: '', toolCalls: parsed.calls, usage, finish, providerId, model };
    }
    if (parsed.invalidTool) {
      // The model invented a tool name (for example "reply" or "none").
      // Return it as a protocol correction instead of showing raw JSON; the
      // agent asks the model to answer in plain text.
      return {
        text: '',
        toolCalls: [],
        invalidTool: parsed.invalidTool,
        usage,
        finish,
        providerId,
        model,
      };
    }
    if (typeof parsed.text === 'string' && parsed.text !== text) {
      // If the answer already streamed, only update the final cleaned text;
      // re-emitting it would duplicate the whole reply in the chat bubble.
      const alreadyStreamed = streamedAny;
      text = parsed.text;
      if (!alreadyStreamed) {
        plainDecided = true;
        streamedAny = true;
        heldText = '';
        if (onText) onText(text);
      }
      return { text, toolCalls: [], usage, finish, providerId, model };
    }
  }
  if (plainTools && !plainDecided && heldText) {
    // A JSON-looking answer that is not a tool request: release it now.
    plainDecided = true;
    streamedAny = true;
    const out = heldText;
    heldText = '';
    if (onText) onText(out);
  }
  return { text, toolCalls, usage, finish, providerId, model };
}

/** One OpenAI-compatible turn (all providers except native Anthropic / Ollama). */
async function openaiStreamChat({
  cfg,
  providerId,
  model,
  messages,
  tools,
  temperature = 0.4,
  signal,
  onText,
  efficiency,
  maxTokens,
  reasoningEffort,
}) {
  if (providerId === 'ollama') {
    return ollamaNativeStreamChat({
      cfg,
      providerId,
      model,
      messages,
      tools,
      temperature,
      signal,
      onText,
      efficiency,
      maxTokens,
      reasoningEffort,
    });
  }
  const hasEfficiency = efficiency !== undefined && efficiency !== null && efficiency !== '';
  const eff = efficiencyDef(efficiency);
  const body = {
    model,
    messages,
    temperature,
    stream: true,
  };
  if (tools?.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }
  if (Number.isFinite(maxTokens) && maxTokens > 0) {
    body.max_tokens = Math.max(1, Math.floor(maxTokens));
  }
  if (providerId === 'noru' && hasEfficiency) {
    // The Nova Cloud gateway reads `efficiency`, scales the output budget and
    // applies the hosted token multiplier. It is stripped before forwarding.
    body.efficiency = eff.id;
  }
  if (providerId === 'noru' && reasoningEffort) {
    // Quick turns ask the gateway to skip local hidden reasoning for this call.
    body.reasoning_effort = String(reasoningEffort);
  }

  let res;
  try {
    res = await request(providerId, cfg, model, body, signal);
  } catch (err) {
    if (!(providerId === 'noru' && isLocalNoruFallback(err))) {
      applyCooldown(providerId, model, err);
    }
    throw err;
  }

  const contentType = res.headers.get('content-type') ?? '';
  let text = '';
  const calls = []; // {id, name, args}
  let usage = null;
  let finish = null;
  // Hidden reasoning (`delta.reasoning` / `reasoning_content`) is never shown.
  // Some models and upstreams inline it in `content` wrapped in think tags:
  // strip those so only the real reply is streamed, saved and spoken.
  const think = createThinkStripper();
  const pushText = (raw) => {
    const visible = think.feed(raw);
    if (!visible) return;
    text += visible;
    if (onText) onText(visible);
  };

  // Some gateways ignore stream:true and return a normal JSON body.
  if (contentType.includes('application/json')) {
    const j = await res.json();
    const msg = j?.choices?.[0]?.message ?? {};
    pushText(contentToText(msg.content));
    for (const [i, c] of (msg.tool_calls ?? []).entries()) {
      calls.push({
        id: c.id || `call_${i}`,
        name: c.function?.name,
        args: c.function?.arguments ?? '{}',
      });
    }
    usage = j?.usage ?? null;
    finish = j?.choices?.[0]?.finish_reason ?? null;
  } else {
    await readSse(res, (ev) => {
      const choice = ev?.choices?.[0];
      if (!choice) {
        if (ev?.usage) usage = ev.usage;
        return;
      }
      const delta = choice.delta ?? {};
      const rawContent = contentToText(delta.content);
      if (rawContent) pushText(rawContent);
      for (const tc of delta.tool_calls ?? []) {
        const i = tc.index ?? 0;
        calls[i] ??= { id: '', name: '', args: '' };
        if (tc.id) calls[i].id = tc.id;
        if (tc.function?.name) calls[i].name += tc.function.name;
        if (tc.function?.arguments) calls[i].args += tc.function.arguments;
      }
      if (choice.finish_reason) finish = choice.finish_reason;
      if (ev.usage) usage = ev.usage;
    });
  }

  const tail = think.flush();
  if (tail) {
    text += tail;
    if (onText) onText(tail);
  }

  const toolCalls = calls
    .filter((c) => c && c.name)
    .map((c, i) => ({
      id: c.id || `call_${Date.now()}_${i}`,
      name: c.name,
      args: c.args || '{}',
    }));

  return { text, toolCalls, usage, finish, providerId, model };
}

/**
 * One model turn. Streams text through onText, returns the assembled
 * assistant message plus any tool calls the model requested.
 *
 * Nova Cloud (`noru`) is special: its models are aliases for the local
 * Ollama models when no gateway/upstream is serving them, so `auto` always
 * has a working first choice.
 */
export async function streamChat(opts) {
  const { cfg, providerId, model } = opts;
  if (providerId === 'anthropic') {
    return anthropicStream(opts);
  }
  if (providerId === 'noru') {
    const quotaBlocked = hostedQuotaIssue('noru');
    const fallbackLocal = async (err) => {
      const localModels = await localNoruModels(cfg, model).catch(() => []);
      if (!localModels.length) throw err;
      let lastLocalErr = err;
      for (const localModel of localModels) {
        try {
          const local = await openaiStreamChat({
            ...opts,
            providerId: 'ollama',
            model: localModel,
            // The agent supplies a compact prompt/tool surface for local models so
            // the whole request fits an 8K GPU-resident context.
            messages: opts.localFallbackMessages ?? opts.messages,
            tools: opts.localFallbackTools ?? opts.tools,
          });
          if (
            String(local.text || '').trim() ||
            local.toolCalls?.length ||
            local.invalidTool
          ) {
            // Present it as Nova Cloud — the local Ollama model is an implementation detail.
            return { ...local, providerId: 'noru', model: model || 'noru-1' };
          }
          lastLocalErr = new ProviderError(
            `${localModel} returned an empty reply`,
            502,
            'ollama',
            localModel,
          );
        } catch (localErr) {
          if (opts.signal?.aborted) throw localErr;
          lastLocalErr = localErr;
        }
      }
      throw lastLocalErr || err;
    };
    if (quotaBlocked) {
      const cached = new ProviderError(quotaBlocked.message, quotaBlocked.status, 'noru', model, 'upstream_quota');
      return fallbackLocal(cached);
    }
    try {
      return await openaiStreamChat(opts);
    } catch (err) {
      if (isUpstreamQuotaError(err)) {
        // openaiStreamChat already recorded the provider-wide block; still try
        // a local Ollama fallback if one is installed.
        return fallbackLocal(err);
      }
      if (!isLocalNoruFallback(err)) throw err;
      return fallbackLocal(err);
    }
  }
  if (providerId === 'ollama') {
    try {
      return await openaiStreamChat(opts);
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      // A bot pinned directly to one local Ollama model should still work when
      // that model fails or returns an empty reply: try the other installed
      // local models (fastest first) before giving up.
      const local = await listModels(cfg, 'ollama').catch(() => []);
      let lastErr = err;
      for (const alt of local.filter((m) => m && m !== model).slice(0, 2)) {
        try {
          const res = await openaiStreamChat({ ...opts, model: alt });
          if (String(res.text || '').trim() || res.toolCalls?.length || res.invalidTool) return res;
          lastErr = new ProviderError(`${alt} returned an empty reply`, 502, 'ollama', alt);
        } catch (altErr) {
          if (opts.signal?.aborted) throw altErr;
          lastErr = altErr;
        }
      }
      throw lastErr;
    }
  }
  return openaiStreamChat(opts);
}

/* ------------------------------------------------------------------ */
/* Local Ollama helpers                                                */
/* ------------------------------------------------------------------ */

const OLLAMA_EMBED_RE = /embed/i;

/** Parse "4b" / "4.2B" / "qwen3.5:4b" into a parameter count in billions. */
function paramBillions(label) {
  const m = /(\d+(?:\.\d+)?)\s*b\b/i.exec(String(label ?? ''));
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Order local models for chat: smaller 4–9B models first (fastest on a
 *  consumer GPU), then unknown/tiny models, then huge ones that crawl. */
function localModelRank(id, sizeB = null) {
  const b = sizeB ?? paramBillions(id);
  if (b == null) return [1, 0];
  if (b >= 3.5 && b <= 9) return [0, b];
  if (b < 3.5) return [2, b];
  return [3, b];
}

function sortLocalModels(entries) {
  return entries.slice().sort((a, b) => {
    const ra = localModelRank(a.id, a.sizeB);
    const rb = localModelRank(b.id, b.sizeB);
    return ra[0] - rb[0] || ra[1] - rb[1] || a.id.localeCompare(b.id);
  });
}

function ollamaRoot(cfg) {
  return providerBase(cfg, 'ollama')
    .replace(/\/+$/, '')
    .replace(/\/v1$/i, '');
}

/** Parameter sizes from Ollama's native /api/tags (more reliable than names). */
async function ollamaSizes(cfg) {
  const sizes = new Map();
  try {
    const res = await fetch(`${ollamaRoot(cfg)}/api/tags`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return sizes;
    const j = await res.json();
    for (const m of j?.models ?? []) {
      const id = m?.name || m?.model;
      if (!id) continue;
      const b = paramBillions(m?.details?.parameter_size) ?? paramBillions(id);
      if (b != null) sizes.set(id, b);
    }
  } catch {
    /* Ollama not running: leave the map empty */
  }
  return sizes;
}

/* ------------------------------------------------------------------ */
/* Model catalogs                                                      */
/* ------------------------------------------------------------------ */

const catalogCache = new Map(); // providerId -> {at, models}

/** Drop a cached model catalog, e.g. after a provider URL or key changes. */
export function clearModelCache(providerId) {
  if (providerId) catalogCache.delete(providerId);
  else catalogCache.clear();
}

/** Static fallbacks, used when a provider has no key or the catalog fails. */
const STATIC_MODELS = {
  anthropic: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-1'],
  noru: [
    'noru-1',
    'noru-1-lite',
    'noru-1-pro',
    'noru-1-max',
    'noru-2-swift',
    'noru-2-prism',
    'noru-2-sage',
  ],
  gemini: ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-flash-8b'],
  groq: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen/qwen3-32b'],
  cerebras: ['llama-3.3-70b', 'llama3.1-8b', 'qwen-3-32b'],
  mistral: ['mistral-small-latest', 'devstral-small-latest', 'open-mistral-nemo'],
  nvidia: [
    'meta/llama-3.3-70b-instruct',
    'deepseek-ai/deepseek-r1',
    'moonshotai/kimi-k2-instruct',
  ],
  deepseek: ['deepseek-chat'],
  openai: ['gpt-4o-mini', 'gpt-4o'],
  abacus: ['gpt-4o-mini'],
};

export async function listModels(cfg, providerId) {
  const cached = catalogCache.get(providerId);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.models;

  const key = providerKey(cfg, providerId);
  const base = providerBase(cfg, providerId);
  let models = [];

  try {
    const spec = PROVIDERS[providerId];
    if (!base || (!key && !spec?.local && !spec?.hosted)) throw new Error('no credentials');
    const headers = providerHeaders(providerId, cfg, key);
    delete headers['Content-Type'];
    const res = await fetch(`${base.replace(/\/$/, '')}/models`, {
      headers,
      signal: AbortSignal.timeout(spec?.hosted ? 2500 : 8000),
    });
    if (!res.ok) throw new Error(String(res.status));
    const j = await res.json();
    models = (j?.data ?? j?.models ?? [])
      .map((m) => (typeof m === 'string' ? m : m.id ?? m.name))
      .filter(Boolean);
    // OpenRouter returns hundreds; keep only what a free user can reach.
    if (providerId === 'openrouter') {
      models = models.filter((id) => id.endsWith(':free'));
    }
    if (providerId === 'ollama') {
      models = models.filter((id) => !OLLAMA_EMBED_RE.test(id));
      const sizes = await ollamaSizes(cfg);
      models = sortLocalModels(
        models.map((id) => ({ id, sizeB: sizes.get(id) ?? paramBillions(id) })),
      ).map((m) => m.id);
    }
  } catch {
    // A hosted provider that is unreachable has no models — don't pretend it
    // does, or `auto` would try a dead endpoint on every single message.
    // Exception: Nova Cloud (noru) is backed by local Ollama models as a
    // fallback, so the hosted models still work when the gateway is offline.
    const spec = PROVIDERS[providerId];
    if (providerId === 'noru') {
      try {
        if ((await listModels(cfg, 'ollama')).length) models = STATIC_MODELS.noru.slice();
      } catch {
        models = [];
      }
    } else {
      models = spec?.hosted ? [] : (STATIC_MODELS[providerId] ?? []);
    }
  }

  if (providerId === 'noru' && !models.length) {
    // Gateway reachable but empty: fall back to local models if we have any.
    try {
      if ((await listModels(cfg, 'ollama')).length) models = STATIC_MODELS.noru.slice();
    } catch {
      /* no local models either */
    }
  }

  if (providerId !== 'ollama') models.sort();
  // Don't remember an empty hosted/local catalog: the gateway or Ollama may
  // just be starting up, and auto should pick it up as soon as it is ready.
  const transient = PROVIDERS[providerId]?.hosted || PROVIDERS[providerId]?.local;
  if (!(transient && !models.length)) {
    catalogCache.set(providerId, { at: Date.now(), models });
  }
  return models;
}

let warmedLocal = false;

/** Best-effort preload of the preferred local Ollama model so the first
 *  message doesn't wait for model weights to load from disk. */
export async function warmLocalModel(cfg) {
  if (warmedLocal || process.env.NORU_DISABLE_WARMUP === '1') return false;
  warmedLocal = true;
  // If the user has their own cloud provider key, auto goes there first.
  const hasOwnKey = Object.entries(PROVIDERS).some(
    ([id, spec]) => spec && !spec.local && !spec.hosted && providerKey(cfg, id),
  );
  if (hasOwnKey) return false;
  let models = [];
  try {
    models = await listModels(cfg, 'ollama');
  } catch {
    return false;
  }
  if (!models.length) return false;
  try {
    // Match the request-time local context size. Ollama's default 32K context
    // makes 8B models spill to CPU on 8 GB GPUs and crawl at ~1 tok/s.
    const info = await ollamaInfo(cfg, models[0]).catch(() => ({ contextLength: 0 }));
    const numCtx = numCtxForModel('medium', info.contextLength, 0);
    const res = await fetch(`${ollamaRoot(cfg)}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Preload weights and keep the first local model warm. An empty prompt
      // loads the model without generating any tokens.
      body: JSON.stringify({ model: models[0], prompt: '', keep_alive: '30m', options: { num_ctx: numCtx } }),
      signal: AbortSignal.timeout(90_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Build the fallback chain for the "auto" model, mirroring RouteLLM - Open:
 * try each connected free source in priority order, skip anything cooling down.
 */
export async function buildPool(cfg) {
  // The user's own keys first (free & unlimited), then the built-in hosted
  // Noru tier, then local Ollama as the last resort so an offline install
  // still works. Every provider that can hold a personal key is listed here.
  const order = [
    'abacus',
    'gemini',
    'openrouter',
    'mistral',
    'nvidia',
    'cerebras',
    'groq',
    'anthropic',
    'openai',
    'deepseek',
    'custom',
    'noru',
    'ollama',
  ];
  const pool = [];
  for (const id of order) {
    if (isProviderPaused(id)) continue;
    if (hostedQuotaIssue(id)) continue;
    const hasKey = Boolean(providerKey(cfg, id)) || PROVIDERS[id]?.local || PROVIDERS[id]?.hosted;
    if (!hasKey) continue;
    const models = await listModels(cfg, id);
    for (const model of models.slice(0, 6)) {
      if (cooldownRemaining(id, model) > 0) continue;
      pool.push({ providerId: id, model });
    }
  }
  return pool;
}

export function providerStatus(cfg) {
  return Object.entries(PROVIDERS).map(([id, spec]) => {
    const key = providerKey(cfg, id);
    return {
      id,
      label: spec.label,
      baseUrl: providerBase(cfg, id),
      keyUrl: spec.keyUrl,
      note: spec.note ?? '',
      local: Boolean(spec.local),
      hosted: Boolean(spec.hosted),
      native: spec.native ?? null,
      connected: Boolean(key) || Boolean(spec.local) || Boolean(spec.hosted),
      keyFromEnv: Boolean(spec.keyEnv && process.env[spec.keyEnv]),
      paused: isProviderPaused(id),
      quotaBlocked: Boolean(hostedQuotaIssue(id)),
    };
  });
}
