import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { createDiscordLinker, ensureDiscordShape, ensureLevelsShape, startDiscordBot } from './discord.js';
import {
  deleteFeature,
  enabledFeatureIds,
  ensureFeatures,
  listFeatures,
  saveFeature,
  slugifyFeatureId,
} from './features.js';
import { bonusSummaryFor, chargeBonus, ensureGrantsShape } from './grants.js';
import {
  ensurePresenceShape,
  presenceDigestLine,
  summarizePresence,
  touchPresence,
  PRESENCE_HEARTBEAT_MS,
  PRESENCE_TTL_MS,
} from './presence.js';
import {
  mapFinishReason,
  nativeContentText,
  nativeToolCallsToOpenAI,
  parseContextLength,
  parsePlainToolResponse,
  planOllamaContext,
  shouldUsePlainToolProtocol,
  thinkingHeadroom,
  toOllamaMessages,
  toOllamaPlainToolMessages,
  toOllamaTools,
} from '../server/ollama-native.js';
import { NOVA_TIERS, applyNovaTierGuidance, novaTierDef } from '../server/nova-tiers.js';
import { compareVersions } from '../server/version.js';

/**
 * Nova Cloud — the tiny self-hostable gateway behind the built-in hosted
 * models (provider id `noru` in the desktop app).
 *
 * It is an OpenAI-compatible /v1/chat/completions endpoint that sits in front
 * of one upstream model you pay for (OpenRouter, OpenAI, Anthropic-compatible
 * proxy, …). It enforces the freemium split with a daily **token** allowance
 * (bigger tasks and longer chats use more tokens, so they consume the daily
 * budget faster):
 *
 *   free     — anonymous installs (X-Noru-Device header): FREE_TOKENS/day
 *   plus     — a Discord account linked to the app through the Nova Discord bot
 *              and whitelisted by the Discord server owner: PLUS_TOKENS/day
 *   business — same Discord flow, whitelisted on the Business plan
 *              (`/whitelist @user plan:business` or an admin-assigned license):
 *              BUSINESS_TOKENS/day
 *
 * Usage resets every UTC day. Users who bring their own API key never touch
 * this server: Nova talks to their provider directly, for free and unmetered.
 *
 * Hosted models (all branded Nova, no Ollama names leak):
 *   noru-1-lite   Nova 1 Lite   fastest / lightest model
 *   noru-1        Nova 1        balanced everyday model
 *   noru-1-pro    Nova 1 Pro    deeper reasoning (slower, for bigger tasks)
 *   noru-1-max    Nova 1 Max    slowest / smartest model with the biggest budget
 *   noru-2-swift  Nova 2 Swift  instant lightweight model for quick work
 *   noru-2-prism  Nova 2 Prism  versatile multimodal model with vision/tools
 *   noru-2-sage   Nova 2 Sage   long-context deep reasoning model
 *
 * Bots also have an efficiency level (low | medium | high | max, default
 * medium) sent as `body.efficiency`. Higher levels get a larger output token
 * budget, optional local reasoning, and a hosted token multiplier
 * (0.5x / 1x / 1.5x / 2x). Requests without `efficiency` keep the legacy
 * 1x behaviour.
 *
 * Zero dependencies. Run with `node cloud/server.js` (Node 22+ for the
 * built-in Discord bot WebSocket), or deploy the folder to any Node host
 * (Render, Railway, Fly, a VPS) and point the desktop app at it with
 * NORU_CLOUD_URL (or Models → Nova Cloud → base url).
 *
 * Env:
 *   PORT                     listen port (default 8787)
 *   HOST                     bind address (default 127.0.0.1; use 0.0.0.0 on a host)
 *   NORU_DATA_FILE           JSON storage path (default ./data.json next to this file)
 *   NORU_UPSTREAM_BASE_URL   e.g. https://openrouter.ai/api/v1
 *   NORU_UPSTREAM_API_KEY    your key for the upstream provider
 *   NORU_UPSTREAM_MODEL      e.g. anthropic/claude-sonnet-4.5  or  gpt-4o-mini
 *   NORU_UPSTREAM_MODEL_LITE optional upstream model for noru-1-lite
 *   NORU_UPSTREAM_MODEL_PRO  optional upstream model for noru-1-pro
 *   NORU_UPSTREAM_MODEL_MAX  optional upstream model for noru-1-max
 *   NORU_UPSTREAM_MODEL_SWIFT optional upstream model for noru-2-swift
 *   NORU_UPSTREAM_MODEL_PRISM optional upstream model for noru-2-prism
 *   NORU_UPSTREAM_MODEL_SAGE  optional upstream model for noru-2-sage
 *   NORU_LOCAL_MODEL         pin one Ollama model for every noru-* in local mode
 *   NORU_LOCAL_MODEL_LITE    optional per-tier Ollama model in local mode
 *   NORU_LOCAL_MODEL_PRO     optional per-tier Ollama model in local mode
 *   NORU_LOCAL_MODEL_MAX     optional per-tier Ollama model in local mode
 *   NORU_ADMIN_KEY           secret for /admin/* endpoints (stats, whitelist fallback)
 *   NORU_OWNER_DISCORD_ID    Discord user id of the app owner (owner panel + owner-only features);
 *                            learned automatically when the server owner uses /whitelist, …
 *   NORU_FREE_TOKENS         free hosted tokens per device per day (default 50000)
 *   NORU_PLUS_TOKENS         Plus hosted tokens per whitelisted Discord user/day (default 500000)
 *   NORU_BUSINESS_TOKENS     Business hosted tokens per whitelisted Discord user/day (default 1000000)
 *   NORU_UPDATE_DIR          folder holding published `Nova Setup X.Y.Z.exe` installers
 *                            served by /v1/update/latest + /v1/update/download (default ./dist)
 *   NORU_UPDATE_NOTES        optional short release notes shown in the app's Update panel
 *   DISCORD_BOT_TOKEN        Discord bot token (Developer Portal → Bot → Reset Token)
 *   DISCORD_CLIENT_ID        Discord application id (Developer Portal → General Information)
 *   DISCORD_GUILD_ID         optional server id: registers slash commands there instantly
 *   DISCORD_INVITE_URL       optional server invite shown in the desktop app
 *   DISCORD_BOT_INVITE_URL   optional override for the bot install link
 *   DISCORD_BOT_NAME         display name used in instructions (default Nova)
 *   DISCORD_LINK_TTL_MINUTES link code lifetime (default 10)
 *   DISCORD_BOT_AUTOSTART    set to 0 to run the HTTP API without connecting the bot
 *   DISCORD_WELCOME_CHANNEL_ID default welcome channel id (the /welcome command overrides it)
 *   DISCORD_LEVEL_CHANNEL_ID optional channel for level-up announcements (default: #bot-commands style channel, else the chat channel)
 *   DISCORD_WELCOME_AUTOCREATE set to 0 to disable auto-creating #welcome (default on)
 *   DISCORD_INTENTS          override the gateway intents bitmask (default: guilds + members + messages + content)
 *   DISCORD_API_BASE         override Discord API base (testing only)
 *   DISCORD_GATEWAY_URL      override Discord gateway URL (testing only)
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';
const DATA_FILE = process.env.NORU_DATA_FILE || path.join(__dirname, 'data.json');
const UPSTREAM_BASE = (process.env.NORU_UPSTREAM_BASE_URL || '').replace(/\/+$/, '');
const UPSTREAM_KEY = process.env.NORU_UPSTREAM_API_KEY || '';
const UPSTREAM_MODEL = (process.env.NORU_UPSTREAM_MODEL || '').trim();
// Best free, fast OpenRouter models (checked December 2026): all support tool
// calling and hidden reasoning, all cost $0 per token, and all have roughly
// 1M-token context windows. Each Nova tier gets a distinct model so free-tier
// rate limits are spread across models while preserving the speed ladder:
//   Lite   -> Nemotron 3.5 Lightning (high-throughput agentic, ~57 tok/s)
//   Nova 1 -> Particle-1 (fast agentic/coding, ~54 tok/s, 1M ctx)
//   Pro    -> INTELLECT-4 (fastest free model, ~174 tok/s, 1M ctx)
//   Max    -> Nemotron 3.5 Super VL (highest free intelligence, ~53 tok/s)
//   Swift  -> LFM-3 1.7B (ultra-fast lightweight, ~165 tok/s)
//   Prism  -> Gemma-4 26B A4B (vision + tools, balanced, 262K ctx)
//   Sage   -> GLM-5.3 (deep reasoning, tools, 1M ctx; slower)
const OPENROUTER_FREE_FAST_MODELS = {
  'noru-1-lite': 'nvidia/nemotron-3.5-lightning:free',
  'noru-1': 'particle-ai/particle-1:free',
  'noru-1-pro': 'prime-intellect/intellect-4:free',
  'noru-1-max': 'nvidia/nemotron-3.5-super-vl:free',
  'noru-2-swift': 'liquid/lfm-3-1.7b:free',
  'noru-2-prism': 'google/gemma-4-26b-a4b-it:free',
  'noru-2-sage': 'z-ai/glm-5.3:free',
};
const UPSTREAM_IS_OPENROUTER = /openrouter\.ai/i.test(UPSTREAM_BASE);
function defaultUpstreamModel() {
  return UPSTREAM_MODEL || (UPSTREAM_IS_OPENROUTER ? OPENROUTER_FREE_FAST_MODELS['noru-1'] : '');
}
const ADMIN_KEY = process.env.NORU_ADMIN_KEY || '';
const envDiscordId = (name) => {
  const v = String(process.env[name] || '').trim();
  return /^\d{5,25}$/.test(v) ? v : '';
};
const OWNER_ENV_ID = envDiscordId('NORU_OWNER_DISCORD_ID');
const envPositiveInt = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};
// Daily hosted token budgets (reset at midnight UTC). Bigger prompts, longer
// chats and longer answers consume more tokens, so a bigger task costs more.
const FREE_TOKENS = envPositiveInt('NORU_FREE_TOKENS', 50_000);
const PLUS_TOKENS = envPositiveInt('NORU_PLUS_TOKENS', 500_000);
const BUSINESS_TOKENS = envPositiveInt('NORU_BUSINESS_TOKENS', 1_000_000);
const normalizePlan = (plan) => (plan === 'business' ? 'business' : 'plus');
const planLimit = (plan) => (plan === 'business' ? BUSINESS_TOKENS : plan === 'plus' ? PLUS_TOKENS : FREE_TOKENS);
const planLabel = (plan) => (plan === 'business' ? 'Nova Business' : 'Nova Plus Pro');

// When the configured upstream account runs out of credits (429/402 with a
// credit/billing/quota message), every Nova Cloud tier fails the same way.
// Remember it briefly so repeated requests from the pool fail fast instead of
// hammering the upstream, and tag the response with `upstream_quota` so the
// desktop app can stop walking its hosted tiers and surface an actionable card.
const UPSTREAM_QUOTA_COOLDOWN_MS = envPositiveInt('NORU_UPSTREAM_QUOTA_COOLDOWN_MS', 60_000);
const UPSTREAM_QUOTA_RE = /no remaining credits|out[_ -]?of[_ -]?credits|remaining credits|insufficient[_\s-]?(?:credits?|funds?|balance)|credit balance|payment required/i;
let upstreamQuotaBlock = null; // { until, status, detail }

function isUpstreamQuotaFailure(status, detail) {
  const code = Number(status) || 0;
  if (code !== 402 && code !== 429 && code !== 403 && code !== 400) return false;
  if (UPSTREAM_QUOTA_RE.test(String(detail || ''))) return true;
  return code === 402;
}

// When no paid upstream is configured, every Nova Cloud model is served by a
// local Ollama model in disguise (no Ollama names leak into the app).
const OLLAMA_BASE = (process.env.NORU_OLLAMA_BASE_URL || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
const LOCAL_MODEL_ENV = (process.env.NORU_LOCAL_MODEL || process.env.OLLAMA_MODEL || '').trim();
// Optional per-tier local-mode overrides. They take precedence over the
// shared NORU_LOCAL_MODEL pin, so a machine can keep the small fast tiers and
// swap only the heavier ones (for example run Pro/Max on a model that fits its
// GPU instead of a huge one that spills to CPU).
const LOCAL_MODEL_TIER_ENV = {
  'noru-1-lite': (process.env.NORU_LOCAL_MODEL_LITE || '').trim(),
  'noru-1-pro': (process.env.NORU_LOCAL_MODEL_PRO || '').trim(),
  'noru-1-max': (process.env.NORU_LOCAL_MODEL_MAX || '').trim(),
  'noru-2-swift': (process.env.NORU_LOCAL_MODEL_SWIFT || '').trim(),
  'noru-2-prism': (process.env.NORU_LOCAL_MODEL_PRISM || '').trim(),
  'noru-2-sage': (process.env.NORU_LOCAL_MODEL_SAGE || '').trim(),
};

/**
 * Public Nova Cloud models. Each one is a branded alias: when an upstream is
 * configured it maps to an upstream model (optionally per tier), otherwise it
 * maps to a local Ollama model the user already has installed.
 */
const FAST_LOCAL_PREFS = ['qwen3.5:4b', 'qwen3.5', 'llama3.2:3b', 'llama3.2'];
const DEEPSEEK_LOCAL_PREFS = ['deepseek-r1:latest', 'deepseek-r1'];
const tierUpstreamModel = (tierId, envName) => {
  const explicit = (process.env[envName] || '').trim();
  if (explicit) return explicit;
  if (tierId && UPSTREAM_IS_OPENROUTER) return OPENROUTER_FREE_FAST_MODELS[tierId];
  return UPSTREAM_MODEL;
};
const NOVA_MODEL_DEFS = [
  {
    id: 'noru-1',
    label: NOVA_TIERS['noru-1'].label,
    description: NOVA_TIERS['noru-1'].description,
    tier: NOVA_TIERS['noru-1'].tier,
    speed: NOVA_TIERS['noru-1'].speed,
    maxOutputTokens: NOVA_TIERS['noru-1'].maxOutputTokens,
    localPrefs: [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
    upstream: tierUpstreamModel('noru-1', 'NORU_UPSTREAM_MODEL'),
  },
  {
    id: 'noru-1-lite',
    label: NOVA_TIERS['noru-1-lite'].label,
    description: NOVA_TIERS['noru-1-lite'].description,
    tier: NOVA_TIERS['noru-1-lite'].tier,
    speed: NOVA_TIERS['noru-1-lite'].speed,
    maxOutputTokens: NOVA_TIERS['noru-1-lite'].maxOutputTokens,
    localPrefs: [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
    upstream: tierUpstreamModel('noru-1-lite', 'NORU_UPSTREAM_MODEL_LITE'),
  },
  {
    id: 'noru-1-pro',
    label: NOVA_TIERS['noru-1-pro'].label,
    description: NOVA_TIERS['noru-1-pro'].description,
    tier: NOVA_TIERS['noru-1-pro'].tier,
    speed: NOVA_TIERS['noru-1-pro'].speed,
    maxOutputTokens: NOVA_TIERS['noru-1-pro'].maxOutputTokens,
    localPrefs: [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS, 'qwen3.8:27b', 'qwen3.8', 'gemma4:12b'],
    upstream: tierUpstreamModel('noru-1-pro', 'NORU_UPSTREAM_MODEL_PRO'),
  },
  {
    id: 'noru-1-max',
    label: NOVA_TIERS['noru-1-max'].label,
    description: NOVA_TIERS['noru-1-max'].description,
    tier: NOVA_TIERS['noru-1-max'].tier,
    speed: NOVA_TIERS['noru-1-max'].speed,
    maxOutputTokens: NOVA_TIERS['noru-1-max'].maxOutputTokens,
    localPrefs: [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS, 'qwen4:latest', 'gemma4:12b', 'qwen3.8:27b'],
    upstream: tierUpstreamModel('noru-1-max', 'NORU_UPSTREAM_MODEL_MAX'),
  },
  {
    id: 'noru-2-swift',
    label: NOVA_TIERS['noru-2-swift'].label,
    description: NOVA_TIERS['noru-2-swift'].description,
    tier: NOVA_TIERS['noru-2-swift'].tier,
    speed: NOVA_TIERS['noru-2-swift'].speed,
    maxOutputTokens: NOVA_TIERS['noru-2-swift'].maxOutputTokens,
    localPrefs: [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
    upstream: tierUpstreamModel('noru-2-swift', 'NORU_UPSTREAM_MODEL_SWIFT'),
  },
  {
    id: 'noru-2-prism',
    label: NOVA_TIERS['noru-2-prism'].label,
    description: NOVA_TIERS['noru-2-prism'].description,
    tier: NOVA_TIERS['noru-2-prism'].tier,
    speed: NOVA_TIERS['noru-2-prism'].speed,
    maxOutputTokens: NOVA_TIERS['noru-2-prism'].maxOutputTokens,
    localPrefs: [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS],
    upstream: tierUpstreamModel('noru-2-prism', 'NORU_UPSTREAM_MODEL_PRISM'),
  },
  {
    id: 'noru-2-sage',
    label: NOVA_TIERS['noru-2-sage'].label,
    description: NOVA_TIERS['noru-2-sage'].description,
    tier: NOVA_TIERS['noru-2-sage'].tier,
    speed: NOVA_TIERS['noru-2-sage'].speed,
    maxOutputTokens: NOVA_TIERS['noru-2-sage'].maxOutputTokens,
    localPrefs: [...FAST_LOCAL_PREFS, ...DEEPSEEK_LOCAL_PREFS, 'qwen4:latest', 'gemma4:12b', 'qwen3.8:27b'],
    upstream: tierUpstreamModel('noru-2-sage', 'NORU_UPSTREAM_MODEL_SAGE'),
  },
];
const PUBLIC_MODELS = NOVA_MODEL_DEFS.map((m) => m.id);

/** Efficiency levels understood by the gateway. `medium` is the default and
 *  keeps 1x token metering; higher levels get a larger output cap, optional
 *  local reasoning, and a higher hosted-token multiplier. */
const EFFICIENCY_DEFS = {
  low: { tokenScale: 0.5, maxOutputTokens: 512, reasoningEffort: 'none' },
  medium: { tokenScale: 1, maxOutputTokens: 1536, reasoningEffort: 'none' },
  high: { tokenScale: 1.5, maxOutputTokens: 4096, reasoningEffort: 'high' },
  max: { tokenScale: 2, maxOutputTokens: 8192, reasoningEffort: 'max' },
};
const normalizeEfficiency = (v) => {
  const id = String(v ?? '').trim().toLowerCase();
  return Object.hasOwn(EFFICIENCY_DEFS, id) ? id : 'medium';
};

const DISCORD_BOT_TOKEN = process.env.DISCORD_BOT_TOKEN || '';
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '';
const DISCORD_GUILD_ID = process.env.DISCORD_GUILD_ID || '';
const DISCORD_INVITE_URL = process.env.DISCORD_INVITE_URL || '';
const DISCORD_BOT_INVITE_URL = process.env.DISCORD_BOT_INVITE_URL || '';
const DISCORD_BOT_NAME = process.env.DISCORD_BOT_NAME || 'Nova';
const DISCORD_LINK_TTL_MS = (Number(process.env.DISCORD_LINK_TTL_MINUTES) || 10) * 60_000;
const DISCORD_BOT_AUTOSTART = process.env.DISCORD_BOT_AUTOSTART !== '0';
const DISCORD_API_BASE = process.env.DISCORD_API_BASE || 'https://discord.com/api/v10';
const DISCORD_GATEWAY_URL = process.env.DISCORD_GATEWAY_URL || '';
const DISCORD_WELCOME_CHANNEL_ID = process.env.DISCORD_WELCOME_CHANNEL_ID || '';
const DISCORD_LEVEL_CHANNEL_ID = process.env.DISCORD_LEVEL_CHANNEL_ID || '';
const DISCORD_WELCOME_AUTOCREATE = process.env.DISCORD_WELCOME_AUTOCREATE !== '0';
const DISCORD_INTENTS = Number.isFinite(Number(process.env.DISCORD_INTENTS)) && process.env.DISCORD_INTENTS
  ? Number(process.env.DISCORD_INTENTS)
  : undefined;

/* ------------------------------------------------------------------ */
/* local Ollama backend (Nova Cloud models in disguise)                */
/* ------------------------------------------------------------------ */

function upstreamConfigured() {
  return Boolean(UPSTREAM_BASE && UPSTREAM_KEY && defaultUpstreamModel());
}

function paramBillions(label) {
  const m = /(\d+(?:\.\d+)?)\s*b\b/i.exec(String(label ?? ''));
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function localModelRank(id, sizeB = null) {
  const b = sizeB ?? paramBillions(id);
  if (b == null) return [1, 0];
  if (b >= 3.5 && b <= 9) return [0, b];
  if (b < 3.5) return [2, b];
  return [3, b];
}

let localModelCache = { at: 0, models: [] };
let localModelsOffline = false;

/** Chat models installed in local Ollama, best fast model (4–9B) first. */
async function listLocalModels() {
  if (localModelCache.models.length && Date.now() - localModelCache.at < 30_000) {
    return localModelCache.models;
  }
  let entries = [];
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (res.ok) {
      const j = await res.json();
      entries = (j?.models ?? [])
        .map((m) => {
          const id = m?.name || m?.model || '';
          const sizeB = paramBillions(m?.details?.parameter_size) ?? paramBillions(id);
          return { id, sizeB };
        })
        .filter((m) => m.id && !/embed/i.test(m.id));
      entries.sort((a, b) => {
        const ra = localModelRank(a.id, a.sizeB);
        const rb = localModelRank(b.id, b.sizeB);
        return ra[0] - rb[0] || ra[1] - rb[1] || a.id.localeCompare(b.id);
      });
      localModelsOffline = false;
    } else {
      localModelsOffline = true;
    }
  } catch {
    /* Ollama not running */
    localModelsOffline = true;
  }
  localModelCache = { at: entries.length ? Date.now() : 0, models: entries };
  return entries;
}

/** Resolve the Ollama model behind a Nova Cloud model (or the default one).
 *  Prefers the tier's own model, then falls back to the best installed one. */
async function resolveLocalModel(def = null) {
  const tierOverride = def?.id ? LOCAL_MODEL_TIER_ENV[def.id] : '';
  if (tierOverride) return tierOverride;
  if (LOCAL_MODEL_ENV) return LOCAL_MODEL_ENV;
  const models = await listLocalModels();
  if (!models.length) return '';
  const prefs = def?.localPrefs ?? NOVA_MODEL_DEFS[0].localPrefs;
  for (const pref of prefs) {
    const hit = models.find((m) => m.id === pref || m.id.split(':')[0] === pref);
    if (hit) return hit.id;
  }
  // That tier's model isn't installed: use the best fast model available so
  // every Nova model keeps working.
  return models[0].id;
}

/** Local Ollama model facts (thinking support + context length) from native
 *  /api/show. Used to enable thinking only on capable models and to pick a
 *  context window big enough for the prompt, history and reply. */
const localInfoCache = new Map(); // model -> { at, thinking, contextLength }

async function localModelInfo(modelId) {
  if (!modelId) return { at: 0, thinking: false, contextLength: 0 };
  const cached = localInfoCache.get(modelId);
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached;
  let thinking = false;
  let contextLength = 0;
  let ok = false;
  try {
    const res = await fetch(`${OLLAMA_BASE}/api/show`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: modelId, name: modelId }),
      signal: AbortSignal.timeout(2_000),
    });
    if (res.ok) {
      const j = await res.json();
      thinking = Array.isArray(j?.capabilities) && j.capabilities.includes('thinking');
      contextLength = parseContextLength(j);
      ok = true;
    }
  } catch {
    /* older Ollama or unreachable: stay on the fast direct-answer path */
  }
  const info = { at: Date.now() - (ok ? 0 : 9 * 60_000), thinking, contextLength };
  localInfoCache.set(modelId, info);
  return info;
}

/** Build the OpenAI-compatible non-streaming response from a native one. */
function nativeJsonToOpenAI(j, modelId, fallbackPromptTokens, localOpts = {}) {
  const msg = j?.message ?? {};
  let content = nativeContentText(msg.content) || '';
  let calls = nativeToolCallsToOpenAI(msg.tool_calls);
  // Local models on the compact plain JSON tool protocol (DeepSeek-R1 or any
  // model whose native schema catalog is too large) return a JSON tool request
  // as normal content. Convert it into real OpenAI tool_calls before the app
  // sees it so raw protocol JSON never reaches the chat bubble.
  if (!calls.length && localOpts.plainTools) {
    const parsed = parsePlainToolResponse(content, localOpts.tools);
    if (parsed.calls?.length) {
      calls = parsed.calls.map((c, i) => ({
        id: c.id || `call_local_${Date.now()}_${i}`,
        type: 'function',
        function: {
          name: c.name,
          arguments: typeof c.args === 'string' ? c.args : JSON.stringify(c.args || {}),
        },
      }));
      content = '';
    } else if (parsed.invalidTool) {
      content = '';
    } else if (typeof parsed.text === 'string') {
      content = parsed.text;
    }
  }
  const message = { role: 'assistant', content };
  if (calls.length) message.tool_calls = calls;
  const prompt = Number.isFinite(Number(j?.prompt_eval_count))
    ? Number(j.prompt_eval_count)
    : fallbackPromptTokens;
  const completion = Number.isFinite(Number(j?.eval_count)) ? Number(j.eval_count) : 0;
  return {
    id: `chatcmpl-${Date.now()}`,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: modelId,
    choices: [
      {
        index: 0,
        message,
        finish_reason: mapFinishReason(j?.done_reason, calls.length > 0),
      },
    ],
    usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion },
  };
}

/**
 * Translate Ollama's native NDJSON stream into OpenAI-style SSE chunks so the
 * app (and any other OpenAI client) sees the same wire format as before while
 * the gateway benefits from a proper context window and native thinking.
 */
function nativeStreamToOpenAI(upBody, modelId, fallbackPromptTokens, localOpts = {}) {
  const encoder = new TextEncoder();
  const id = `chatcmpl-${Date.now()}`;
  const created = Math.floor(Date.now() / 1000);
  const plainTools = Boolean(localOpts.plainTools);
  return new ReadableStream({
    async start(controller) {
      let closed = false;
      const write = (s) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(s));
        } catch {
          closed = true;
        }
      };
      const sendData = (obj) => write(`data: ${JSON.stringify(obj)}\n\n`);
      const sendChunk = (delta, finishReason = null, extra = {}) =>
        sendData({
          id,
          object: 'chat.completion.chunk',
          created,
          model: modelId,
          choices: [{ index: 0, delta, finish_reason: finishReason }],
          ...extra,
        });
      let doneSent = false;
      let toolIndex = 0;
      let toolCallsSeen = false;
      let fullText = '';
      let heldText = '';
      let plainDecided = false;
      let streamedAny = false;
      const pushContent = (content) => {
        if (!content) return;
        fullText += content;
        if (!plainTools) {
          streamedAny = true;
          sendChunk({ content });
          return;
        }
        if (plainDecided) {
          streamedAny = true;
          sendChunk({ content });
          return;
        }
        // Hold JSON-looking content until the stream ends so a plain-protocol
        // tool call or invented tool JSON is never flashed as chat text.
        heldText += content;
        const trimmed = heldText.trimStart();
        if (!trimmed) return;
        const first = trimmed[0];
        if (first === '{' || first === '[' || first === '`') return;
        plainDecided = true;
        streamedAny = true;
        const out = heldText;
        heldText = '';
        sendChunk({ content: out });
      };
      const sendToolCalls = (list) => {
        const openaiCalls = list.map((c, i) => ({
          id: c.id || c.function?.id || `call_local_${Date.now()}_${i}`,
          type: 'function',
          function: c.function
            ? { name: c.function.name, arguments: c.function.arguments || '{}' }
            : {
                name: c.name,
                arguments: typeof c.args === 'string' ? c.args : JSON.stringify(c.args || {}),
              },
        }));
        if (!openaiCalls.length) return;
        toolCallsSeen = true;
        sendChunk({
          tool_calls: openaiCalls.map((c) => ({
            index: toolIndex++,
            id: c.id,
            type: 'function',
            function: c.function,
          })),
        });
      };
      const handleObj = (j) => {
        if (!j || typeof j !== 'object' || doneSent) return;
        if (j.error) {
          const msg = typeof j.error === 'string' ? j.error : j.error.message || 'local model error';
          sendData({ error: { message: msg, type: 'local_model_error' } });
          return;
        }
        const msg = j.message;
        if (msg) {
          const content = nativeContentText(msg.content);
          if (content) pushContent(content);
          // msg.thinking is hidden reasoning: never forwarded to the client.
          if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
            const openaiCalls = nativeToolCallsToOpenAI(msg.tool_calls, Date.now());
            if (openaiCalls.length) sendToolCalls(openaiCalls);
          }
        }
        if (j.done) {
          if (plainTools && !toolCallsSeen) {
            const parsed = parsePlainToolResponse(fullText, localOpts.tools);
            if (parsed.calls?.length) {
              sendToolCalls(parsed.calls);
            } else if (parsed.invalidTool) {
              // Invented tool name: never stream raw protocol JSON.
            } else if (typeof parsed.text === 'string') {
              if (!streamedAny) {
                plainDecided = true;
                streamedAny = true;
                heldText = '';
                if (parsed.text) sendChunk({ content: parsed.text });
              }
            } else if (!streamedAny && heldText) {
              plainDecided = true;
              streamedAny = true;
              const out = heldText;
              heldText = '';
              sendChunk({ content: out });
            }
          } else if (plainTools && !plainDecided && heldText) {
            plainDecided = true;
            streamedAny = true;
            const out = heldText;
            heldText = '';
            sendChunk({ content: out });
          }
          const prompt = Number.isFinite(Number(j.prompt_eval_count))
            ? Number(j.prompt_eval_count)
            : fallbackPromptTokens;
          const completion = Number.isFinite(Number(j.eval_count)) ? Number(j.eval_count) : 0;
          const usage = {
            prompt_tokens: prompt,
            completion_tokens: completion,
            total_tokens: prompt + completion,
          };
          sendChunk({}, mapFinishReason(j.done_reason, toolCallsSeen));
          sendData({
            id,
            object: 'chat.completion.chunk',
            created,
            model: modelId,
            choices: [],
            usage,
          });
          write('data: [DONE]\n\n');
          doneSent = true;
        }
      };
      try {
        const reader = upBody.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        const emitLine = (line) => {
          const s = line.trim();
          if (!s) return;
          try {
            handleObj(JSON.parse(s));
          } catch {
            /* ignore malformed line */
          }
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
        if (!doneSent) {
          sendChunk({}, 'stop');
          write('data: [DONE]\n\n');
          doneSent = true;
        }
      } catch (err) {
        if (!doneSent) {
          sendData({ error: { message: String(err?.message || err), type: 'local_model_error' } });
          write('data: [DONE]\n\n');
          doneSent = true;
        }
      } finally {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
}

/* ------------------------------------------------------------------ */
/* token metering                                                      */
/* ------------------------------------------------------------------ */

/** Rough token estimate for text (≈ 4 characters per token, minimum 1 for a
 *  reply). Used only as a fallback when the upstream omits usage, and to
 *  pre-check a request against the remaining daily budget. */
function estimateTextTokens(text) {
  if (text == null) return 0;
  const s = typeof text === 'string' ? text : JSON.stringify(text);
  return s ? Math.ceil(s.length / 4) : 0;
}

function estimateRequestPromptTokens(body) {
  let total = 2;
  for (const m of body?.messages ?? []) {
    total += 4;
    const c = m?.content;
    if (typeof c === 'string') total += estimateTextTokens(c);
    else if (Array.isArray(c)) {
      for (const part of c) {
        if (part?.type === 'image_url') total += 1100;
        else total += estimateTextTokens(part?.text ?? part?.content ?? '');
      }
    }
    if (m?.tool_calls) total += estimateTextTokens(JSON.stringify(m.tool_calls));
    if (m?.name) total += estimateTextTokens(m.name);
  }
  // Tool schemas are deliberately left out: they are fixed client overhead
  // that the user cannot remove, and the real cost is metered from the
  // upstream usage report. Counting them here would block ordinary short
  // messages on the free tier just because the app advertises plugins.
  return Math.max(1, total);
}

/** Parse an OpenAI-style SSE stream (or a full JSON body) as it is relayed to
 *  the client and work out how many tokens the reply actually used. */
function createUsageMeter(estimatedPromptTokens) {
  const decoder = new StringDecoder('utf8');
  let buf = '';
  let reported = null;
  let completionChars = 0;

  const noteUsage = (u) => {
    if (!u) return;
    const prompt = Number(u.prompt_tokens ?? u.input_tokens) || 0;
    const completion = Number(u.completion_tokens ?? u.output_tokens) || 0;
    const total = Number(u.total_tokens) || prompt + completion;
    if (total > 0) reported = { prompt, completion, total };
  };
  const noteChunk = (j) => {
    noteUsage(j?.usage);
    const choice = j?.choices?.[0];
    if (!choice) return;
    const d = choice.delta ?? choice.message ?? {};
    if (typeof d.content === 'string') completionChars += d.content.length;
    else if (Array.isArray(d.content)) {
      for (const part of d.content) if (typeof part?.text === 'string') completionChars += part.text.length;
    }
    if (typeof d.reasoning_content === 'string') completionChars += d.reasoning_content.length;
    if (typeof d.reasoning === 'string') completionChars += d.reasoning.length;
    for (const tc of d.tool_calls ?? []) {
      if (tc?.function?.name) completionChars += String(tc.function.name).length;
      if (tc?.function?.arguments) completionChars += String(tc.function.arguments).length;
    }
  };
  const handleLine = (line) => {
    const s = line.replace(/\r$/, '').trim();
    if (!s) return;
    if (s.startsWith('data:')) {
      const payload = s.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        noteChunk(JSON.parse(payload));
      } catch {
        /* keepalive or partial line */
      }
    }
  };

  return {
    feed(chunk) {
      buf += decoder.write(chunk);
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        handleLine(buf.slice(0, idx));
        buf = buf.slice(idx + 1);
      }
      // Guard against a malformed upstream sending an endless line.
      if (buf.length > 2 * 1024 * 1024) buf = buf.slice(-2 * 1024 * 1024);
    },
    noteFull(text) {
      try {
        noteChunk(JSON.parse(text));
      } catch {
        /* not JSON after all */
      }
    },
    finish() {
      buf += decoder.end();
      if (buf) handleLine(buf);
      const prompt = reported?.prompt || estimatedPromptTokens;
      const completion = reported?.completion || Math.max(1, Math.ceil(completionChars / 4));
      const total = reported?.total || prompt + completion;
      return { prompt, completion, total: Math.max(1, Math.round(total)), reported: Boolean(reported) };
    },
  };
}

/* ------------------------------------------------------------------ */
/* storage                                                             */
/* ------------------------------------------------------------------ */

function normalizeData(d) {
  d ??= {};
  d.licenses ??= [];
  d.usage ??= {}; // tokens per UTC day per subject
  d.requests ??= {}; // hosted requests per UTC day per subject (stats only)
  if (!d.owner || typeof d.owner !== 'object') d.owner = {};
  d.owner.discordId = typeof d.owner.discordId === 'string' && /^\d{5,25}$/.test(d.owner.discordId.trim())
    ? d.owner.discordId.trim()
    : null;
  d.owner.username = d.owner.username ? String(d.owner.username).slice(0, 100) : null;
  d.owner.setAt ||= null;
  d.owner.setBy ||= null;
  d.owner.source ||= null;
  ensureDiscordShape(d);
  ensureLevelsShape(d);
  ensureFeatures(d);
  ensureGrantsShape(d);
  // Coin grants were removed; drop any legacy records.
  delete d.coinGrants;
  ensurePresenceShape(d);
  return d;
}

function loadData() {
  try {
    return normalizeData(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
  } catch {
    return normalizeData({});
  }
}

const data = loadData();
let lastPresenceSaveAt = 0;

function saveData() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('nova-cloud: could not save data:', err.message);
  }
}

const dayKey = () => new Date().toISOString().slice(0, 10);

function nextResetIso() {
  const d = new Date();
  d.setUTCHours(24, 0, 0, 0);
  return d.toISOString();
}

/* ------------------------------------------------------------------ */
/* Owner identity                                                      */
/* ------------------------------------------------------------------ */

function storedOwnerId() {
  const id = String(data.owner?.discordId || '').trim();
  return /^\d{5,25}$/.test(id) ? id : '';
}

/** Effective owner Discord id: NORU_OWNER_DISCORD_ID env wins over stored. */
function ownerDiscordId() {
  return OWNER_ENV_ID || storedOwnerId();
}

function isOwnerDiscordId(id) {
  const owner = ownerDiscordId();
  const who = String(id ?? '').trim();
  return Boolean(owner && who && owner === who);
}

function ownerPublic() {
  return {
    discordId: ownerDiscordId() || null,
    storedDiscordId: storedOwnerId() || null,
    envOverride: Boolean(OWNER_ENV_ID),
    username: data.owner?.username || null,
    setAt: data.owner?.setAt || null,
    setBy: data.owner?.setBy || null,
    source: OWNER_ENV_ID ? 'env' : data.owner?.source || null,
  };
}

function setStoredOwner({ discordId, username = null, by = 'admin', source = 'admin' } = {}) {
  const raw = String(discordId ?? '').trim();
  if (!raw) {
    data.owner = {
      discordId: null,
      username: null,
      setAt: new Date().toISOString(),
      setBy: String(by ?? 'admin').slice(0, 100),
      source: String(source ?? 'admin').slice(0, 40),
    };
    saveData();
    return { ok: true, owner: ownerPublic() };
  }
  if (!/^\d{5,25}$/.test(raw)) {
    return { ok: false, error: 'A valid Discord user id is required.' };
  }
  const user = data.discord.users[raw];
  data.owner = {
    discordId: raw,
    username: username
      ? String(username).slice(0, 100)
      : user?.globalName || user?.username || data.owner?.username || null,
    setAt: new Date().toISOString(),
    setBy: String(by ?? 'admin').slice(0, 100),
    source: String(source ?? 'admin').slice(0, 40),
  };
  saveData();
  return { ok: true, owner: ownerPublic() };
}

/** Hosted tokens a subject has used today (UTC). */
function usedToday(subject) {
  return data.usage[`${dayKey()}|${subject}`] || 0;
}

/** Hosted requests a subject has made today (UTC) — shown in stats only. */
function requestsToday(subject) {
  return data.requests[`${dayKey()}|${subject}`] || 0;
}

function pruneOldDays(map, today) {
  const keys = Object.keys(map);
  if (keys.length > 4000) {
    for (const key of keys) if (!key.startsWith(`${today}|`)) delete map[key];
  }
}

/** Record a finished hosted request: `tokens` against the daily budget and
 *  one request for the admin stats. */
function addUsage(subject, tokens, requests = 1) {
  const today = dayKey();
  const k = `${today}|${subject}`;
  data.usage[k] = (data.usage[k] || 0) + Math.max(0, Math.round(tokens));
  data.requests[k] = (data.requests[k] || 0) + Math.max(0, Math.round(requests));
  pruneOldDays(data.usage, today);
  pruneOldDays(data.requests, today);
  saveData();
}

const fmtTokens = (n) => Number(n || 0).toLocaleString('en-US');

function upgradeHint() {
  return `Nova Plus Pro ($5/month: ${fmtTokens(PLUS_TOKENS)} hosted tokens a day) or Nova Business ($10/month: ${fmtTokens(BUSINESS_TOKENS)} hosted tokens a day)`;
}

/** User-facing quota message for free, Plus and Business plans. */
function quotaMessage(caller) {
  const discord = caller.discord || {};
  if (caller.plan === 'free') {
    return discord.linked
      ? `Daily free token limit reached (${fmtTokens(caller.limit)} hosted tokens). Your Discord account @${discord.displayName || discord.username || 'you'} is linked — ask the server owner to run /whitelist for you to activate ${upgradeHint()}. Or connect your own API key in Models for free, unlimited chats.`
      : `Daily free token limit reached (${fmtTokens(caller.limit)} hosted tokens). Bigger tasks and longer chats use more tokens. You can keep chatting free with your own API key or local Ollama in Models. Want more from the hosted model? ${upgradeHint()} — open Plan & access in Nova, connect Discord, and ask the server owner to run /whitelist.`;
  }
  return `Daily ${planLabel(caller.plan)} token limit reached (${fmtTokens(caller.limit)} hosted tokens). It resets at midnight UTC — or connect your own API key in Models for unlimited use.`;
}

function insufficientTokensMessage(caller, remaining, needed) {
  if (caller.plan === 'free') {
    return `Not enough free hosted tokens left today for this task (about ${fmtTokens(needed)} needed, ${fmtTokens(remaining)} remaining of ${fmtTokens(caller.limit)}). Bigger tasks use more tokens. You can keep chatting free with your own API key or local Ollama in Models, or upgrade to ${upgradeHint()} — open Plan & access in Nova, connect Discord, and ask the server owner to run /whitelist.`;
  }
  return `Not enough hosted tokens left today for this task (about ${fmtTokens(needed)} needed, ${fmtTokens(remaining)} remaining of ${fmtTokens(caller.limit)}). The daily budget resets at midnight UTC — or connect your own API key in Models for unlimited use.`;
}

function genKey() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i++) {
    if (i && i % 4 === 0) s += '-';
    s += alphabet[bytes[i] % alphabet.length];
  }
  return `NOVA-${s}`;
}

/* ------------------------------------------------------------------ */
/* Discord linking + bot                                               */
/* ------------------------------------------------------------------ */

function discordConfigured() {
  return Boolean(DISCORD_BOT_TOKEN && DISCORD_CLIENT_ID);
}

let discordRuntime = null;

function botInviteUrl() {
  if (DISCORD_BOT_INVITE_URL) return DISCORD_BOT_INVITE_URL;
  if (!DISCORD_CLIENT_ID) return '';
  const params = new URLSearchParams({
    client_id: DISCORD_CLIENT_ID,
    scope: 'bot applications.commands',
    // View Channels, Send Messages, Manage Channels, Embed Links, Read Message
    // History, Manage Roles — needed for /welcome + fun level roles.
    permissions: '268520464',
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

function publicBotInfo() {
  return {
    name: DISCORD_BOT_NAME,
    configured: discordConfigured(),
    inviteUrl: botInviteUrl(),
    serverInviteUrl: DISCORD_INVITE_URL,
    online: Boolean(discordRuntime?.ready),
    username: discordRuntime?.user?.username || null,
  };
}

export const discordLinker = createDiscordLinker({
  data,
  save: saveData,
  getBotInfo: publicBotInfo,
  isOwner: isOwnerDiscordId,
  linkTtlMs: DISCORD_LINK_TTL_MS,
});

/* ------------------------------------------------------------------ */
/* http helpers                                                        */
/* ------------------------------------------------------------------ */

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(obj));
}

function fail(res, status, message, code, extra = {}) {
  sendJson(res, status, { error: { message, code, type: code, ...extra } });
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) {
      throw Object.assign(new Error('body too large'), { status: 413 });
    }
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid JSON body'), { status: 400 });
  }
}

function bearerOf(req) {
  const auth = req.headers.authorization || '';
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
}

function deviceOf(req) {
  return String(req.headers['x-noru-device'] || '').trim();
}

/* ------------------------------------------------------------------ */
/* app update publishing                                               */
/* ------------------------------------------------------------------ */

// Drop a new `Nova Setup X.Y.Z.exe` into UPDATE_DIR (default: the project's
// dist folder) and restart the gateway to publish it. The newest version wins.
const UPDATE_DIR = path.resolve(process.env.NORU_UPDATE_DIR || path.join(__dirname, '..', 'dist'));
const UPDATE_NOTES = String(process.env.NORU_UPDATE_NOTES || '')
  .replace(/\r\n/g, '\n')
  .trim()
  .slice(0, 1200);
const INSTALLER_RE = /^(?:Nova|Noru) Setup (\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.exe$/i;
const installerHashCache = new Map();

function listInstallers() {
  let names = [];
  try {
    names = fs.readdirSync(UPDATE_DIR);
  } catch {
    return [];
  }
  const out = [];
  for (const name of names) {
    const m = INSTALLER_RE.exec(name);
    if (!m) continue;
    const filePath = path.join(UPDATE_DIR, name);
    try {
      const st = fs.statSync(filePath);
      if (!st.isFile() || st.size <= 0) continue;
      out.push({ fileName: name, filePath, version: m[1], size: st.size, mtimeMs: st.mtimeMs });
    } catch {
      /* skip unreadable files */
    }
  }
  out.sort((a, b) => compareVersions(b.version, a.version) || b.mtimeMs - a.mtimeMs);
  return out;
}

function latestInstaller() {
  return listInstallers()[0] || null;
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function installerDigest(info) {
  const cached = installerHashCache.get(info.filePath);
  if (cached && cached.size === info.size && cached.mtimeMs === info.mtimeMs) return cached.sha256;
  const sha256 = await sha256File(info.filePath);
  installerHashCache.set(info.filePath, { size: info.size, mtimeMs: info.mtimeMs, sha256 });
  return sha256;
}

function updateManifestFor(info, sha256) {
  return {
    ok: true,
    version: info.version,
    fileName: info.fileName,
    size: info.size,
    sha256,
    downloadUrl: '/v1/update/download',
    publishedAt: new Date(info.mtimeMs).toISOString(),
    notes: UPDATE_NOTES,
  };
}

/** Who is calling: a whitelisted Discord account, legacy license, or free device. */
function resolveCaller(req) {
  const device = deviceOf(req);
  const discord = discordLinker.publicStateForDevice(device);
  const discordUserId = discord?.linked && discord?.id ? String(discord.id) : null;
  const bearer = bearerOf(req);
  if (bearer) {
    const lic = data.licenses.find((l) => l.key === bearer);
    if (!lic) {
      return {
        error: {
          status: 401,
          code: 'invalid_license',
          message:
            'Invalid license key. Activate Nova Plus Pro ($5/month) under Plan & access, or connect your own API key in Models for free.',
        },
      };
    }
    if (lic.revoked) {
      return {
        error: {
          status: 403,
          code: 'license_revoked',
          message: 'This legacy Nova Plus license was revoked. Activate Nova Plus Pro ($5/month) under Plan & access, or connect your own API key in Models for free.',
        },
      };
    }
    if (lic.expiresAt && Date.parse(lic.expiresAt) < Date.now()) {
      return {
        error: {
          status: 403,
          code: 'license_expired',
          message: 'Your legacy Nova Plus license has expired. Activate Nova Plus Pro ($5/month) under Plan & access, or connect your own API key in Models for free.',
        },
      };
    }
    const plan = normalizePlan(lic.plan);
    return {
      subject: `lic:${lic.key}`,
      plan,
      limit: planLimit(plan),
      license: { plan, expiresAt: lic.expiresAt ?? null, since: lic.createdAt },
      discord,
      discordUserId,
    };
  }
  if (device) {
    const user = discordLinker.userForDevice(device);
    if (user?.whitelisted) {
      const plan = normalizePlan(user.plan);
      return {
        subject: `discord:${user.id}`,
        plan,
        limit: planLimit(plan),
        license: null,
        discord,
        discordUserId: user.id,
      };
    }
    return {
      subject: `dev:${device}`,
      plan: 'free',
      limit: FREE_TOKENS,
      license: null,
      discord,
      discordUserId: user?.id || discordUserId,
    };
  }
  return {
    error: {
      status: 401,
      code: 'no_device',
      message: 'Missing device id. Update Nova, or connect your own API key in Models for free.',
    },
  };
}

/** Optional caller lookup for public endpoints that vary for the owner. */
function optionalCaller(req) {
  try {
    const c = resolveCaller(req);
    return c && !c.error ? c : null;
  } catch {
    return null;
  }
}

function callerIsOwner(caller) {
  return Boolean(caller && !caller.error && isOwnerDiscordId(caller.discordUserId));
}

/** The gateway owner's linked account gets unlimited hosted tokens — no daily cap. */
function callerUnlimited(caller) {
  return callerIsOwner(caller);
}

function isAdmin(req) {
  if (!ADMIN_KEY) return false;
  const supplied = req.headers['x-admin-key'] || bearerOf(req);
  return supplied === ADMIN_KEY;
}

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const route = `${req.method} ${url.pathname}`;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Noru-Device, X-Admin-Key',
      'Access-Control-Max-Age': '86400',
    });
    res.end();
    return;
  }

  try {
    if (route === 'GET /health') {
      const hasUpstream = upstreamConfigured();
      const localModels = hasUpstream ? [] : (await listLocalModels()).map((m) => m.id);
      const models = await Promise.all(
        NOVA_MODEL_DEFS.map(async (d) => ({
          id: d.id,
          label: d.label,
          description: d.description,
          speed: d.speed,
          tier: d.tier,
          maxOutputTokens: d.maxOutputTokens,
          local: hasUpstream ? null : (await resolveLocalModel(d)) || null,
          upstream: hasUpstream ? d.upstream : null,
        })),
      );
      return sendJson(res, 200, {
        ok: true,
        service: 'nova-cloud',
        configured: hasUpstream,
        local: { available: localModels.length > 0, model: localModels[0] || null, models: localModels },
        models,
        efficiency: Object.entries(EFFICIENCY_DEFS).map(([id, e]) => ({
          id,
          tokenScale: e.tokenScale,
          maxOutputTokens: e.maxOutputTokens,
        })),
        plans: { free: FREE_TOKENS, plus: PLUS_TOKENS, business: BUSINESS_TOKENS, unit: 'tokens' },
        discord: {
          configured: discordConfigured(),
          online: Boolean(discordRuntime?.ready),
          bot: discordRuntime?.user?.username || null,
        },
      });
    }

    if (route === 'GET /v1/models') {
      return sendJson(res, 200, {
        object: 'list',
        data: NOVA_MODEL_DEFS.map((m) => ({ id: m.id, object: 'model', owned_by: 'noru' })),
      });
    }

    // App self-update: manifest for the newest published installer, then the
    // installer bytes themselves. Public (installers are public downloads).
    if (route === 'GET /v1/update/latest') {
      const info = latestInstaller();
      if (!info) return fail(res, 404, 'No update package has been published yet.', 'no_update');
      const sha256 = await installerDigest(info);
      return sendJson(res, 200, updateManifestFor(info, sha256));
    }

    if (route === 'GET /v1/update/download' || route === 'HEAD /v1/update/download') {
      const info = latestInstaller();
      if (!info) return fail(res, 404, 'No update package has been published yet.', 'no_update');
      const headers = {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${info.fileName}"`,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      };
      let start = 0;
      let end = info.size - 1;
      let status = 200;
      const range = String(req.headers.range || '').trim();
      if (range) {
        const m = /^bytes=(\d*)-(\d*)$/.exec(range);
        if (m && (m[1] || m[2])) {
          if (m[1]) {
            start = Number(m[1]);
            end = m[2] ? Math.min(Number(m[2]), info.size - 1) : info.size - 1;
          } else {
            start = Math.max(0, info.size - Number(m[2]));
            end = info.size - 1;
          }
          if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= info.size) {
            res.writeHead(416, {
              'Content-Range': `bytes */${info.size}`,
              'Access-Control-Allow-Origin': '*',
            });
            res.end();
            return;
          }
          status = 206;
          headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
        }
      }
      headers['Content-Length'] = String(end - start + 1);
      res.writeHead(status, headers);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(info.filePath, { start, end });
      stream.on('error', () => {
        try {
          res.destroy();
        } catch {
          /* ignore */
        }
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    if (route === 'POST /v1/discord/link') {
      if (!discordConfigured()) {
        return fail(
          res,
          503,
          'Discord linking is not configured on Nova Cloud yet. Set DISCORD_BOT_TOKEN and DISCORD_CLIENT_ID on the gateway.',
          'discord_not_configured',
        );
      }
      const device = deviceOf(req);
      if (!device) return fail(res, 400, 'Missing device id.', 'no_device');
      try {
        const link = discordLinker.startLink(device);
        return sendJson(res, 200, link);
      } catch (err) {
        return fail(res, err?.status || 400, err?.message || 'Could not create a Discord link code.', err?.code || 'bad_request');
      }
    }

    if (route === 'DELETE /v1/discord/link') {
      const device = deviceOf(req);
      if (!device) return fail(res, 400, 'Missing device id.', 'no_device');
      const result = discordLinker.unlinkDevice(device);
      return sendJson(res, 200, { ok: true, discord: result.discord });
    }

    if (route === 'GET /v1/features') {
      const caller = optionalCaller(req);
      const owner = callerIsOwner(caller);
      return sendJson(res, 200, {
        owner,
        features: listFeatures(data, { isOwner: owner }),
        enabled: enabledFeatureIds(data, owner),
      });
    }

    // Presence heartbeat: every Nova app/download calls this every ~30s while
    // it is running so the owner console can show live CCU and who is online.
    // The body only carries display metadata (app version, device name,
    // platform); identity comes from the device header / license, like /v1/me.
    if (route === 'POST /v1/presence') {
      const caller = resolveCaller(req);
      if (caller.error) return fail(res, caller.error.status, caller.error.message, caller.error.code);
      let body = {};
      try {
        body = await readBody(req);
      } catch {
        return fail(res, 400, 'invalid JSON body', 'bad_request');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
      const device = deviceOf(req);
      const discord = caller.discord || {};
      const nowMs = Date.now();
      const key = device ? `dev:${device}` : caller.subject;
      const r = touchPresence(
        data,
        {
          key,
          deviceId: device || null,
          subject: caller.subject,
          discordId: caller.discordUserId || discord.id || null,
          username: discord.username || discord.displayName || null,
          displayName: discord.displayName || discord.globalName || discord.username || null,
          plan: caller.plan,
          isOwner: callerIsOwner(caller),
          appVersion: body.appVersion ?? body.version ?? null,
          deviceName: body.deviceName ?? body.hostname ?? null,
          platform: body.platform ?? null,
        },
        { now: nowMs },
      );
      if (!r.ok) return fail(res, 400, r.error || 'could not record presence', 'bad_request');
      // Persist new sessions right away; routine heartbeats are batched so a
      // popular gateway isn't rewriting the data file every second.
      if (r.isNew || nowMs - lastPresenceSaveAt > 15_000) {
        lastPresenceSaveAt = nowMs;
        saveData();
      }
      return sendJson(res, 200, {
        ok: true,
        ccu: r.ccu,
        peakToday: r.peakToday,
        plan: caller.plan,
        owner: callerIsOwner(caller),
        ttlSeconds: Math.round(PRESENCE_TTL_MS / 1000),
        heartbeatSeconds: Math.round(PRESENCE_HEARTBEAT_MS / 1000),
        serverTime: new Date(nowMs).toISOString(),
      });
    }

    if (route === 'GET /v1/me') {
      const caller = resolveCaller(req);
      if (caller.error) return fail(res, caller.error.status, caller.error.message, caller.error.code);
      const used = usedToday(caller.subject);
      const owner = callerIsOwner(caller);
      const unlimited = callerUnlimited(caller);
      const planRemaining = unlimited ? null : Math.max(0, caller.limit - used);
      return sendJson(res, 200, {
        plan: caller.plan,
        limit: unlimited ? null : caller.limit,
        used,
        remaining: unlimited ? null : planRemaining,
        planRemaining,
        owner,
        unlimited,
        features: enabledFeatureIds(data, owner),
        featureLog: listFeatures(data, { isOwner: owner }),
        resetsAt: unlimited ? null : nextResetIso(),
        usage: 'tokens',
        requestsToday: requestsToday(caller.subject),
        license: caller.license,
        discord: caller.discord,
        plans: { free: FREE_TOKENS, plus: PLUS_TOKENS, business: BUSINESS_TOKENS, unit: 'tokens' },
      });
    }

    if (route === 'POST /v1/chat/completions') {
      const caller = resolveCaller(req);
      if (caller.error) return fail(res, caller.error.status, caller.error.message, caller.error.code);

      const body = await readBody(req);
      if (!Array.isArray(body.messages)) {
        return fail(res, 400, 'messages must be an array', 'bad_request');
      }

      const requestedModelId = String(body.model || 'noru-1');
      const modelDef = NOVA_MODEL_DEFS.find((d) => d.id === requestedModelId);
      if (!modelDef) {
        return fail(
          res,
          404,
          `Unknown Nova model "${requestedModelId}". Available models: ${PUBLIC_MODELS.join(', ')}.`,
          'model_not_found',
          { models: PUBLIC_MODELS },
        );
      }

      // Efficiency is a Nova extension; strip it before forwarding upstream.
      const efficiencyGiven =
        body.efficiency !== undefined && body.efficiency !== null && String(body.efficiency).trim() !== '';
      const efficiency = normalizeEfficiency(body.efficiency);
      const effDef = EFFICIENCY_DEFS[efficiency];
      const tokenScale = efficiencyGiven ? effDef.tokenScale : 1;
      const { efficiency: _omitEfficiency, ...cleanBody } = body;

      // Every hosted model tier gets its own behavior guidance appended to the
      // system prompt so aliases served by the same upstream still behave like
      // their descriptions (Lite fastest/lightest -> Max deepest/smartest).
      const tierDef = novaTierDef(modelDef.id);
      const tierMessages = applyNovaTierGuidance(cleanBody.messages, modelDef.id);

      const unlimited = callerUnlimited(caller);
      const used = usedToday(caller.subject);
      const bonusInfo = bonusSummaryFor(data, caller.discordUserId);
      const planRemaining = Math.max(0, caller.limit - used);
      // The owner's linked account is unlimited: Infinity skips the quota checks
      // and never clamps the reply budget, while usage is still metered for stats.
      const remaining = unlimited ? Infinity : planRemaining + bonusInfo.remaining;
      // Estimate the caller's own prompt for the pre-flight guard/output
      // budget. The tier behavior block is server-side guidance and is still
      // metered through real upstream usage, but shouldn't make a tiny request
      // look too large to start when only a few tokens remain.
      const estimatedPromptTokens = estimateRequestPromptTokens(cleanBody);
      const estimatedCost = Math.max(1, Math.ceil(estimatedPromptTokens * tokenScale));
      const quotaExtra = {
        limit: caller.limit,
        used,
        remaining,
        planRemaining,
        plan: caller.plan,
        unlimited,
        usage: 'tokens',
        efficiency,
        tokenScale,
      };

      if (!unlimited && remaining <= 0) {
        return fail(res, 402, quotaMessage(caller), 'quota_exceeded', quotaExtra);
      }
      // Bigger tasks (long history, big prompts, big tool payloads) need more
      // tokens — and High/Max efficiency draws more per actual token. Don't
      // start a task that can't fit in today's remaining budget. The owner is
      // unlimited, so nothing to check.
      if (!unlimited && estimatedCost > remaining) {
        return fail(res, 402, insufficientTokensMessage(caller, remaining, estimatedCost), 'quota_exceeded', {
          ...quotaExtra,
          required: estimatedCost,
        });
      }

      const hasUpstream = upstreamConfigured();
      const wantsStream = body.stream !== false;
      let targetUrl;
      let upstreamBody;
      const headers = { 'Content-Type': 'application/json' };

      // Keep the reply inside today's remaining token budget, after applying
      // the efficiency token multiplier to the whole request. The owner is
      // unlimited: there is no output budget or efficiency reply cap — only an
      // explicit max_tokens sent by the caller is honored.
      const outputBudget = unlimited
        ? Infinity
        : Math.max(1, Math.floor(remaining / tokenScale) - estimatedPromptTokens);
      const requestedMax = Number(cleanBody.max_tokens ?? cleanBody.max_completion_tokens);
      let outputCap = null;
      if (unlimited) {
        if (Number.isFinite(requestedMax) && requestedMax > 0) {
          outputCap = Math.max(1, Math.floor(requestedMax));
        }
      } else if (Number.isFinite(requestedMax) && requestedMax > 0) {
        let cap = Math.min(Math.floor(requestedMax), outputBudget);
        if (efficiencyGiven) cap = Math.min(cap, effDef.maxOutputTokens);
        outputCap = Math.max(1, cap);
      } else if (efficiencyGiven) {
        outputCap = Math.max(1, Math.min(effDef.maxOutputTokens, outputBudget));
      } else if (outputBudget < 8192) {
        outputCap = Math.max(1, outputBudget);
      }
      // Non-owner replies are also bounded by the tier's own output budget, so
      // the tiers keep their advertised ladder (Lite lightest -> Max biggest).
      // The owner is unlimited and never hits this cap.
      if (!unlimited && tierDef?.maxOutputTokens) {
        outputCap = Math.max(1, outputCap == null ? tierDef.maxOutputTokens : Math.min(outputCap, tierDef.maxOutputTokens));
      }

      // Local Ollama runs go through the native chat API so we can set
      // num_ctx (the OpenAI-compatible endpoint cannot) and let thinking
      // models finish their reasoning instead of truncating to an empty reply.
      let localNative = null;
      if (hasUpstream) {
        targetUrl = `${UPSTREAM_BASE}/chat/completions`;
        upstreamBody = {
          ...cleanBody,
          messages: tierMessages,
          model: modelDef.upstream || defaultUpstreamModel(),
          stream: wantsStream,
        };
        // `reasoning_effort: 'none'` is Nova's local quick-reply hint; don't
        // forward it to an upstream that may not accept that value.
        if (String(upstreamBody.reasoning_effort ?? '').trim().toLowerCase() === 'none') {
          delete upstreamBody.reasoning_effort;
        }
        headers.Authorization = `Bearer ${UPSTREAM_KEY}`;
        if (UPSTREAM_BASE.includes('openrouter.ai')) {
          headers['HTTP-Referer'] = 'https://nova.app';
          headers['X-Title'] = 'Nova Cloud';
        }
        if (outputCap != null) upstreamBody.max_tokens = outputCap;
        if (wantsStream) {
          upstreamBody.stream_options = { ...(cleanBody.stream_options || {}), include_usage: true };
        }
      } else {
        const localModel = await resolveLocalModel(modelDef);
        if (!localModel) {
          if (localModelsOffline) {
            return fail(
              res,
              503,
              'Local Ollama is unreachable. Start Ollama (or configure an upstream model on the gateway) and try again.',
              'local_model_unreachable',
            );
          }
          return fail(
            res,
            503,
            'Nova Cloud has no upstream model and no local Ollama models are installed. Pull one (for example: ollama pull qwen3.5:4b) or set NORU_UPSTREAM_BASE_URL, NORU_UPSTREAM_API_KEY and NORU_UPSTREAM_MODEL on the gateway.',
            'local_model_unavailable',
          );
        }
        // Low/Medium keep Ollama on its fast direct-answer path; High/Max turn
        // on native thinking only for models whose /api/show advertises it.
        // An explicit reasoning_effort (e.g. `none` for a quick greeting) wins.
        const info = await localModelInfo(localModel);
        const explicitReasoning = String(cleanBody.reasoning_effort ?? '').trim().toLowerCase();
        let localReasoning = explicitReasoning || 'none';
        if (!explicitReasoning && efficiencyGiven && effDef.reasoningEffort !== 'none') {
          if (info.thinking) localReasoning = effDef.reasoningEffort;
        }
        const thinkOn = Boolean(info.thinking && localReasoning && localReasoning !== 'none');
        const effortKey =
          localReasoning === 'max'
            ? 'max'
            : localReasoning === 'high'
              ? 'high'
              : explicitReasoning === 'none'
                ? 'medium'
                : efficiencyGiven
                  ? efficiency
                  : 'medium';
        // Hidden reasoning shares num_predict with the reply, so add headroom
        // when thinking is enabled to avoid truncating before the answer.
        const thinkBudget = thinkOn ? thinkingHeadroom(effortKey) : 0;
        const effectiveOutputCap =
          outputCap != null
            ? outputCap + thinkBudget
            : thinkBudget
              ? thinkBudget + 4096
              : 0;
        const nativeTools = toOllamaTools(cleanBody.tools);
        const plainTools = Boolean(nativeTools) && shouldUsePlainToolProtocol(localModel, cleanBody.tools);
        const plan = planOllamaContext({
          effortId: effortKey,
          modelContextLength: info.contextLength,
          messages: tierMessages,
          // The plain JSON tool protocol omits `body.tools`, so schemas are not
          // part of the prompt and must not inflate the context plan.
          tools: plainTools ? [] : nativeTools,
          outputCap: effectiveOutputCap,
        });
        const { numCtx, outputLimit } = plan;
        const fitted = plan.messages;
        const nativeBody = {
          model: localModel,
          messages: plainTools ? toOllamaPlainToolMessages(fitted) : toOllamaMessages(fitted),
          stream: wantsStream,
          think: thinkOn,
          keep_alive: '30m',
          options: { num_ctx: numCtx },
        };
        if (Number.isFinite(Number(cleanBody.temperature))) {
          nativeBody.options.temperature = Math.min(1, Math.max(0, Number(cleanBody.temperature)));
        }
        if (outputLimit) nativeBody.options.num_predict = outputLimit;
        if (nativeTools && !plainTools) nativeBody.tools = nativeTools;
        targetUrl = `${OLLAMA_BASE}/api/chat`;
        upstreamBody = nativeBody;
        localNative = {
          modelId: modelDef.id,
          estimatedPromptTokens,
          plainTools,
          tools: cleanBody.tools,
        };
      }

      const activeQuotaBlock =
        hasUpstream && upstreamQuotaBlock && upstreamQuotaBlock.until > Date.now()
          ? upstreamQuotaBlock
          : null;
      if (hasUpstream && upstreamQuotaBlock && !activeQuotaBlock) upstreamQuotaBlock = null;
      if (activeQuotaBlock) {
        return fail(
          res,
          502,
          `Upstream model error (${activeQuotaBlock.status}): ${activeQuotaBlock.detail}`,
          'upstream_quota',
          { upstreamStatus: activeQuotaBlock.status, retryable: false, cached: true },
        );
      }

      let up;
      try {
        up = await fetch(targetUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(upstreamBody),
          signal: AbortSignal.timeout(300_000),
        });
      } catch (err) {
        return fail(
          res,
          502,
          hasUpstream
            ? `Upstream model is unreachable (${err.message}).`
            : `Local Ollama is unreachable (${err.message}).`,
          hasUpstream ? 'upstream_unreachable' : 'local_model_unreachable',
        );
      }

      if (!up.ok) {
        const text = await up.text().catch(() => '');
        let detail = text.slice(0, 400);
        try {
          const j = JSON.parse(text);
          detail = (typeof j?.error === 'string' ? j.error : j?.error?.message) ?? j?.message ?? detail;
        } catch {
          /* keep raw */
        }
        const quotaOut = hasUpstream && isUpstreamQuotaFailure(up.status, detail);
        if (quotaOut) {
          upstreamQuotaBlock = {
            until: Date.now() + UPSTREAM_QUOTA_COOLDOWN_MS,
            status: up.status,
            detail,
          };
        }
        // Never leak upstream 401/402 as if they were the caller's licence
        // problem — that is the gateway owner's key/quota.
        return fail(
          res,
          502,
          hasUpstream
            ? `Upstream model error (${up.status}): ${detail}`
            : `Local model error (${up.status}): ${detail}`,
          hasUpstream ? (quotaOut ? 'upstream_quota' : 'upstream_error') : 'local_model_error',
          quotaOut ? { upstreamStatus: up.status, retryable: false } : {},
        );
      }
      if (hasUpstream && upstreamQuotaBlock) upstreamQuotaBlock = null;

      if (localNative) {
        if (!wantsStream) {
          let nativeJson;
          try {
            nativeJson = await up.json();
          } catch (err) {
            return fail(res, 502, `Local model error: ${err.message}`, 'local_model_error');
          }
          const openai = nativeJsonToOpenAI(
            nativeJson,
            localNative.modelId,
            localNative.estimatedPromptTokens,
            localNative,
          );
          up = new Response(JSON.stringify(openai), {
            status: 200,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          });
        } else if (up.body) {
          const sse = nativeStreamToOpenAI(
            up.body,
            localNative.modelId,
            localNative.estimatedPromptTokens,
            localNative,
          );
          up = new Response(sse, {
            status: 200,
            headers: { 'content-type': 'text/event-stream; charset=utf-8' },
          });
        }
      }

      const projectedRemaining = unlimited ? null : Math.max(0, remaining - estimatedPromptTokens);
      res.writeHead(200, {
        'Content-Type': up.headers.get('content-type') || 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
        'X-Noru-Plan': caller.plan,
        'X-Noru-Model': modelDef.id,
        'X-Noru-Usage': 'tokens',
        'X-Noru-Limit': unlimited ? 'unlimited' : String(caller.limit),
        'X-Noru-Used': String(used),
        'X-Noru-Remaining': unlimited ? 'unlimited' : String(projectedRemaining),
        'X-Noru-Unlimited': unlimited ? '1' : '0',
      });

      const meter = createUsageMeter(estimatedPromptTokens);
      const isJson = (up.headers.get('content-type') || '').includes('application/json');
      let nodeStream = null;
      if (!isJson && up.body) {
        nodeStream = Readable.fromWeb(up.body);
        nodeStream.on('error', () => {});
        res.on('close', () => {
          try {
            nodeStream.destroy();
          } catch {
            /* noop */
          }
        });
      }
      try {
        if (isJson) {
          const raw = await up.text();
          meter.noteFull(raw);
          if (!res.writableEnded) res.end(raw);
        } else if (nodeStream) {
          for await (const chunk of nodeStream) {
            meter.feed(chunk);
            if (res.writableEnded || res.destroyed) break;
            res.write(chunk);
          }
          if (!res.writableEnded) res.end();
        } else {
          res.end();
        }
      } catch {
        try {
          if (!res.writableEnded) res.end();
        } catch {
          /* already closed */
        }
      } finally {
        const tokens = meter.finish();
        // Higher efficiency levels draw more from the daily budget per token;
        // omitted efficiency keeps the legacy 1x meter.
        const charged = Math.max(0, Math.round(tokens.total * tokenScale));
        addUsage(caller.subject, charged, 1);
        // The daily plan allowance is consumed first; anything beyond it spills
        // into the user's bonus token grants (legacy expiry first, then oldest).
        // The owner is unlimited, so their requests never touch bonus grants.
        const overflow = Math.max(0, charged - planRemaining);
        if (!unlimited && overflow > 0 && caller.discordUserId) {
          const usedBonus = chargeBonus(data, caller.discordUserId, overflow);
          if (usedBonus > 0) saveData();
        }
      }
      return;
    }

    /* ---------------- admin ---------------- */

    if (url.pathname.startsWith('/admin/')) {
      if (!ADMIN_KEY) {
        return fail(res, 503, 'Admin is disabled: set NORU_ADMIN_KEY on the gateway.', 'admin_disabled');
      }
      if (!isAdmin(req)) {
        return fail(res, 401, 'Admin key required (x-admin-key header).', 'admin_unauthorized');
      }

      if (route === 'GET /admin/discord/users') {
        const users = discordLinker.listUsers().map((u) => {
          const plan = normalizePlan(u.plan);
          return {
            ...u,
            usedToday: usedToday(`discord:${u.id}`),
            usedTokensToday: usedToday(`discord:${u.id}`),
            requestsToday: requestsToday(`discord:${u.id}`),
            plan,
            dailyLimit: planLimit(plan),
            unit: 'tokens',
            isOwner: isOwnerDiscordId(u.id),
            unlimited: isOwnerDiscordId(u.id),
          };
        });
        return sendJson(res, 200, { users, owner: ownerPublic() });
      }

      if (route === 'GET /admin/discord/levels') {
        const guildId = url.searchParams.get('guildId') || null;
        return sendJson(res, 200, { levels: discordLinker.levelOverview({ guildId }) });
      }

      if (route === 'POST /admin/discord/whitelist') {
        const body = await readBody(req);
        const r = discordLinker.setWhitelisted({
          targetId: body.userId ?? body.id,
          targetName: body.username ?? null,
          whitelist: body.whitelist !== false,
          plan: body.plan ? normalizePlan(body.plan) : undefined,
          byId: 'admin',
          byName: String(body.by ?? 'admin').slice(0, 100),
        });
        if (!r.ok) return fail(res, 400, r.error || 'invalid user', 'bad_request');
        return sendJson(res, 200, {
          user: r.discord,
          already: r.already,
          linkedDevices: r.linkedDevices,
        });
      }

      /* ---- owner identity ---- */
      if (route === 'GET /admin/owner') {
        return sendJson(res, 200, { owner: ownerPublic() });
      }

      if (route === 'POST /admin/owner') {
        const body = await readBody(req);
        const clear =
          body.clear === true ||
          body.discordId === null ||
          body.discordId === '' ||
          body.userId === null ||
          body.userId === '';
        const r = setStoredOwner({
          discordId: clear ? null : (body.discordId ?? body.userId ?? body.id),
          username: body.username ?? null,
          by: body.by ?? 'admin',
          source: body.source ?? 'admin',
        });
        if (!r.ok) return fail(res, 400, r.error, 'bad_request');
        return sendJson(res, 200, { ok: true, owner: r.owner });
      }

      /* ---- feature release log ---- */
      if (route === 'GET /admin/features') {
        return sendJson(res, 200, {
          owner: ownerPublic(),
          features: listFeatures(data, { isOwner: true }),
        });
      }

      if (route === 'POST /admin/features' || route === 'POST /admin/features/add') {
        const body = await readBody(req);
        const payload = { ...body };
        if (route.endsWith('/add')) {
          // New update-log entries are always created fresh (id slugged from
          // the title unless one is supplied) and default to owner-only.
          if (payload.id !== undefined && payload.id !== null && String(payload.id).trim() !== '') {
            const wanted = String(payload.id).trim();
            if (data.features.some((f) => f.id === wanted || f.id === slugifyFeatureId(wanted))) {
              return fail(res, 409, `A feature with id "${wanted}" already exists.`, 'already_exists');
            }
          }
          if (payload.visibility === undefined) payload.visibility = 'owner';
        }
        const r = saveFeature(data, payload, { by: String(body.by ?? 'owner').slice(0, 100) });
        if (!r.ok) return fail(res, 400, r.error || 'could not save feature', 'bad_request');
        saveData();
        return sendJson(res, 200, {
          ok: true,
          created: r.created,
          feature: r.feature,
          features: listFeatures(data, { isOwner: true }),
        });
      }

      if (route === 'POST /admin/features/delete') {
        const body = await readBody(req);
        const r = deleteFeature(data, body.id);
        if (!r.ok) return fail(res, 400, r.error || 'could not delete feature', 'bad_request');
        saveData();
        return sendJson(res, 200, {
          ok: true,
          deleted: r.deleted,
          features: listFeatures(data, { isOwner: true }),
        });
      }

      if (route === 'GET /admin/licenses') {
        return sendJson(res, 200, {
          licenses: data.licenses.map((l) => {
            const plan = normalizePlan(l.plan);
            return {
              ...l,
              plan,
              usedToday: usedToday(`lic:${l.key}`),
              usedTokensToday: usedToday(`lic:${l.key}`),
              requestsToday: requestsToday(`lic:${l.key}`),
              dailyLimit: planLimit(plan),
              unit: 'tokens',
            };
          }),
        });
      }

      if (route === 'POST /admin/licenses') {
        const body = await readBody(req);
        const days = body.days === null || body.days === undefined ? null : Math.max(1, Number(body.days) || 30);
        const license = {
          key: genKey(),
          plan: normalizePlan(body.plan),
          createdAt: new Date().toISOString(),
          expiresAt: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null,
          note: String(body.note ?? '').slice(0, 200),
          revoked: false,
        };
        data.licenses.push(license);
        saveData();
        return sendJson(res, 200, { license });
      }

      if (route === 'POST /admin/licenses/revoke') {
        const body = await readBody(req);
        const lic = data.licenses.find((l) => l.key === String(body.key ?? '').trim());
        if (!lic) return fail(res, 404, 'license not found', 'not_found');
        lic.revoked = true;
        lic.revokedAt = new Date().toISOString();
        saveData();
        return sendJson(res, 200, { license: lic });
      }

      if (route === 'GET /admin/presence') {
        const presence = summarizePresence(data);
        return sendJson(res, 200, { ok: true, presence, digest: presenceDigestLine(presence) });
      }

      if (route === 'GET /admin/stats') {
        const today = dayKey();
        const isPaidSubject = (subject) => subject.startsWith('lic:') || subject.startsWith('discord:');
        const businessSubjects = new Set();
        for (const l of data.licenses) {
          if (normalizePlan(l.plan) === 'business') businessSubjects.add(`lic:${l.key}`);
        }
        for (const u of Object.values(data.discord.users)) {
          if (u.whitelisted && normalizePlan(u.plan) === 'business') businessSubjects.add(`discord:${u.id}`);
        }
        let plusTokens = 0;
        let businessTokens = 0;
        let freeTokens = 0;
        for (const [k, v] of Object.entries(data.usage)) {
          if (!k.startsWith(`${today}|`)) continue;
          const subject = k.slice(today.length + 1);
          if (businessSubjects.has(subject)) businessTokens += v;
          else if (isPaidSubject(subject)) plusTokens += v;
          else freeTokens += v;
        }
        let plusMessages = 0;
        let businessMessages = 0;
        let freeMessages = 0;
        for (const [k, v] of Object.entries(data.requests)) {
          if (!k.startsWith(`${today}|`)) continue;
          const subject = k.slice(today.length + 1);
          if (businessSubjects.has(subject)) businessMessages += v;
          else if (isPaidSubject(subject)) plusMessages += v;
          else freeMessages += v;
        }
        const discordUsers = Object.values(data.discord.users);
        const hasUpstream = upstreamConfigured();
        const localModels = hasUpstream ? [] : (await listLocalModels()).map((m) => m.id);
        const modelMap = await Promise.all(
          NOVA_MODEL_DEFS.map(async (d) => ({
            id: d.id,
            local: hasUpstream ? null : (await resolveLocalModel(d)) || null,
            upstream: hasUpstream ? d.upstream : null,
          })),
        );
        const allFeatures = listFeatures(data, { isOwner: true });
        return sendJson(res, 200, {
          owner: ownerPublic(),
          presence: summarizePresence(data),
          licenses: data.licenses.length,
          activeLicenses: data.licenses.filter(
            (l) => !l.revoked && (!l.expiresAt || Date.parse(l.expiresAt) > Date.now()),
          ).length,
          features: {
            total: allFeatures.length,
            everyone: allFeatures.filter((f) => f.visibility === 'everyone' && !f.locked).length,
            ownerOnly: allFeatures.filter((f) => f.locked || f.visibility === 'owner').length,
            enabledForOwner: enabledFeatureIds(data, true).length,
            latest: allFeatures.slice(0, 3).map((f) => ({
              id: f.id,
              title: f.title,
              version: f.version,
              releasedAt: f.releasedAt,
              visibility: f.locked ? 'owner' : f.visibility,
            })),
          },
          discord: {
            users: discordUsers.length,
            whitelisted: discordUsers.filter((u) => u.whitelisted).length,
            linkedDevices: Object.keys(data.discord.devices).length,
            botConfigured: discordConfigured(),
            botOnline: Boolean(discordRuntime?.ready),
            levels: discordLinker.levelStats(),
          },
          today: { plusTokens, businessTokens, freeTokens, plusMessages, businessMessages, freeMessages },
          plans: { freeTokens: FREE_TOKENS, plusTokens: PLUS_TOKENS, businessTokens: BUSINESS_TOKENS },
          models: modelMap,
          upstream: {
            base: UPSTREAM_BASE,
            model: defaultUpstreamModel(),
            configured: hasUpstream,
            quotaBlocked: Boolean(upstreamQuotaBlock && upstreamQuotaBlock.until > Date.now()),
            quotaRetryAt:
              upstreamQuotaBlock && upstreamQuotaBlock.until > Date.now()
                ? new Date(upstreamQuotaBlock.until).toISOString()
                : null,
            localModels,
            localModel: localModels[0] || null,
          },
        });
      }
    }

    return fail(res, 404, 'not found', 'not_found');
  } catch (err) {
    if (!res.headersSent) {
      return fail(res, err?.status || 500, err?.message ?? String(err), 'server_error');
    }
    try {
      res.end();
    } catch {
      /* noop */
    }
  }
});

export function startCloud(port = PORT, host = HOST) {
  return new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    server.listen(port, host, () => {
      server.removeListener('error', onError);
      const addr = server.address();
      if (discordConfigured() && DISCORD_BOT_AUTOSTART && !discordRuntime) {
        discordRuntime = startDiscordBot({
          token: DISCORD_BOT_TOKEN,
          clientId: DISCORD_CLIENT_ID,
          guildId: DISCORD_GUILD_ID,
          apiBase: DISCORD_API_BASE,
          gatewayUrl: DISCORD_GATEWAY_URL,
          welcomeChannelId: DISCORD_WELCOME_CHANNEL_ID,
          levelChannelId: DISCORD_LEVEL_CHANNEL_ID,
          autoCreateWelcome: DISCORD_WELCOME_AUTOCREATE,
          ...(DISCORD_INTENTS !== undefined ? { intents: DISCORD_INTENTS } : {}),
          handlers: discordLinker.botHandlers,
          logger: console,
        });
        discordRuntime.start();
      }
      resolve({ port: addr.port, server, discord: discordRuntime });
    });
  });
}

/** Start the gateway (also used by cloud/start.js, which loads a local env file). */
export function main() {
  if (!upstreamConfigured()) {
    console.log('nova-cloud: no upstream model configured — Nova Cloud models will run on local Ollama models.');
  }
  if (!ADMIN_KEY) console.warn('nova-cloud: NORU_ADMIN_KEY not set — admin endpoints are disabled.');
  if (!discordConfigured()) {
    console.warn('nova-cloud: Discord bot not configured — desktop Discord linking will return 503.');
    console.warn('  set DISCORD_BOT_TOKEN and DISCORD_CLIENT_ID');
  }
  return startCloud()
    .then(({ port }) => {
      console.log(`\n  nova-cloud  →  http://localhost:${port}`);
      console.log(
        `  free ${fmtTokens(FREE_TOKENS)} tokens/day · plus ${fmtTokens(PLUS_TOKENS)} tokens/day · business ${fmtTokens(BUSINESS_TOKENS)} tokens/day · data ${DATA_FILE}`,
      );
      if (!upstreamConfigured()) {
        Promise.all(
          NOVA_MODEL_DEFS.map(async (d) => `${d.id} → ${(await resolveLocalModel(d)) || '(none installed)'}`),
        ).then((lines) => {
          console.log(`  local models → ${lines.join(' · ')}`);
        });
      } else {
        console.log(
          `  upstream models → ${NOVA_MODEL_DEFS.map((d) => `${d.id} → ${d.upstream || '(none)'}`).join(' · ')}`,
        );
      }
      if (discordConfigured()) {
        const mode = DISCORD_BOT_AUTOSTART
          ? DISCORD_GUILD_ID
            ? `guild commands ${DISCORD_GUILD_ID}`
            : 'per-guild commands (auto)'
          : 'configured, autostart disabled';
        console.log(`  discord bot → connecting (${mode})\n`);
      }
    })
    .catch((err) => {
      console.error(`could not start nova-cloud: ${err.message}`);
      process.exit(1);
    });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) main();
