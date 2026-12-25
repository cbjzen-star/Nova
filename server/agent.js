import { streamChat, buildPool, hostedQuotaIssue, isUpstreamQuotaError } from './providers.js';
import { efficiencyDef } from './efficiency.js';
import { getFeatureAccess } from './billing.js';
import { isSmartModel, checkSmartAccess, classifyTask, createSmartRouter } from './smart.js';
import { TOOL_SCHEMAS, runTool, RISKY_TOOLS } from './tools.js';
import { buildSystemPrompt } from './prompt.js';
import { selectBuiltins, isBuiltinRiskyTool } from './builtins.js';
import { connectorSchemasForBot, connectorGuidance, connectorToolRisk } from './connectors.js';
import { mcpSchemas, mcpGuidance, runMcpTool } from './mcp.js';
import { IMAGE_TOOL_SCHEMA, loadAttachmentDataUrl, parseGeneratedImageResult } from './images.js';
import { recordActivity } from './computers.js';
import { detectDevices } from './devices.js';
import { recordUsage } from './usage.js';
import { autoRecallHistory, CHAT_RECALL_INTENT } from './chat-history.js';
import { autoMemoryFacts, rememberFact, writeMemoryFile } from './memory.js';
import { estTokens, nowIso, truncate } from './util.js';
import { createLoopDetector, reviewPromptForLoop } from './workforce.js';

const DEFAULT_HISTORY_TOKENS = 30_000;
const MAX_PERSISTED_RESULT = 4_000;

// File tools for the bot's workspace. Like remember/search_chat they are
// always offered in normal chats, so bots can read and save files on any
// turn (including follow-ups like "save that" or "now try"). The tool
// descriptions and system prompt steer them away from creating files for
// ordinary chat replies. Closed surfaces (onlyExtraTools callers such as
// callers can still use a closed tool surface when needed.
const FILE_TOOLS = new Set(['read_file', 'write_file', 'edit_file', 'list_dir', 'shell']);

// The chat-history and memory tools (search_chat, read_chat, remember) are
// always offered: looking back at earlier messages and saving lasting facts
// are core behavior, not rare intents. Small local models are steered with
// the tool descriptions and system prompt instead of hiding the tools.
const FETCH_INTENT =
  /https?:\/\/|www\.|\b(fetch|browse|look\s+(?:it\s+|this\s+)?up|web\s+search|google|check\s+(?:online|the\s+web|this\s+(?:site|page|link|url))|search\s+(?:the\s+)?(?:web|online|internet)|latest\s+(?:news|updates?|version|on|in|about)|current\s+(?:news|price|weather|events?)|today'?s\s+(?:news|weather)|weather|news|website|webpage|web\s+page|url|link)\b/i;

// The bot's own computer is offered for hands-on work the user can watch:
// desktop/site/terminal requests, and everyday "do it" asks like writing a
// document, creating or organizing files, running a project or researching
// something online. Casual chat (jokes, ideas, advice, explanations) stays
// text-only.
const COMPUTER_OBJECTS =
  '(?:files?|folders?|director(?:y|ies)|documents?|docs?|spreadsheets?|slides?|presentations?|pdfs?|scripts?|programs?|commands?|projects?|websites?|web\\s?pages?|webpages?|screenshots?|downloads?|archives?|zips?|photos?|pictures?|images?|charts?|graphs?|diagrams?|code|apps?|games|videos?|templates?|invoices?|resumes?|cvs?)';
const COMPUTER_VERBS =
  '(?:open|launch|run|execute|start|type|write|create|make|build|save|edit|rename|move|copy|delete|remove|download|install|unzip|zip|organize|clean\\s?up|preview|test|try|inspect|fix|debug|update|convert|upload|generate|draft|prepare|type\\s+up|jot|put\\s+together|set\\s+up|compile|export|back\\s?up|sort)';
// Direct desktop talk, links, named apps and click/type instructions.
const COMPUTER_DIRECT_INTENT = new RegExp(
  [
    String.raw`\b(?:computer|desktop|screenshot|screen\s?shot|screen\s+recording|record\s+(?:your|the)\s+screen|terminal|powershell|command\s?prompt|console|browser|browse|navigate|website|web\s?page|webpage|take\s+a\s+(?:look|screenshot)|wake\s+up|show\s+(?:me\s+)?(?:your|the)\s+screen|type\s+(?:this|that|it|into)|click\s+on|open\s+(?:the\s+)?(?:browser|terminal|files?|notes?|settings|desktop|app|application|folder|window))\b`,
    String.raw`https?:\/\/|www\.`,
    // "on your computer", "use your PC", "on the computer".
    String.raw`\b(?:on|in|with|using|from)\s+(?:your|my|our|its\s+own|the\s+bot'?s?)\s+(?:computer|desktop|pc|laptop|terminal|browser)\b|\b(?:on|use|wake|show)\s+(?:up\s+)?(?:the|my|your)\s+(?:computer|desktop|pc|laptop)\b`,
  ].join('|'),
  'i',
);
// Everyday hands-on tasks worth doing on the bot's desktop.
const COMPUTER_TASK_INTENT = new RegExp(
  [
    // Verb + thing to make or change on the computer.
    String.raw`\b` +
      COMPUTER_VERBS +
      String.raw`\s+(?:(?:a|an|the|my|our|some|new|quick|small|simple|whole|entire|me|us|up|down|out)\s+){0,3}(?:[\w-]+\s+){0,3}` +
      COMPUTER_OBJECTS +
      String.raw`\b`,
    // Media, tests/builds and online lookups.
    String.raw`\bplay\s+(?:some\s+)?(?:music|songs?|videos?)\b`,
    String.raw`\brun\s+(?:the\s+)?(?:tests?|test\s+suite|build|server|dev\s+server|benchmarks?|checks?)\b`,
    String.raw`\b(?:search|look\s+(?:it\s+|this\s+|that\s+|them\s+)?up|find|research|check|google|compare|shop|buy|order)\b[^.?!\n]{0,60}\b(?:online|on\s+the\s+(?:web|internet)|the\s+web|internet)\b`,
    String.raw`\bgoogle\s+(?!(?:docs?|sheets?|slides?|drive|calendar|gmail|keep|forms?|meet|classroom|maps|translate|photos?)\b)[a-z0-9]`,
    String.raw`\b(?:go\s+to|head\s+to|visit|open|check(?:\s+out)?)\s+(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|io|dev|ai|co|app|gg|xyz|gov|edu|me|tv|fm|info|site|online|store|shop)(?:[\/\\:]\S*)?\b`,
  ].join('|'),
  'i',
);
const GOOGLE_WORKSPACE = /\bgoogle\s+(?:docs?|sheets?|slides?|drive|calendar|gmail|keep|forms?|meet|classroom|maps|translate|photos?)\b/i;

/** True when the message plausibly asks for hands-on work on the bot's computer. */
export function allowsComputerTools(text) {
  const source = String(text ?? '');
  if (COMPUTER_DIRECT_INTENT.test(source)) return true;
  if (GOOGLE_WORKSPACE.test(source)) return false;
  return COMPUTER_TASK_INTENT.test(source);
}

const CONNECTOR_WORDS =
  /\b(email|e-mail|inbox|gmail|calendar|event|events|sheet|sheets|spreadsheet|doc|docs|document|documents|notion|page|pages|issue|issues|pull\s?request|pr|repo|repository|github|gitlab|slack|channel|channels|message|messages|discord|telegram|teams|stripe|payment|payments|customer|customers|figma|design|designs|canva|miro|board|task|tasks|todoist|asana|linear|jira|atlassian|project|projects|deploy|deployments|vercel|sentry|errors|supabase|cloudflare|drive|onedrive|dropbox|hubspot|intercom|zoom|meeting|meetings|spotify|send|post|create|list|look\s?up|find|read|update|add|schedule|book|file|files|search)\b/i;

function connectorIntent(text, guidance) {
  if (!guidance.length) return false;
  if (CONNECTOR_WORDS.test(text)) return true;
  const lower = String(text || '').toLowerCase();
  return guidance.some((line) => {
    const m = /^(.+?) \(app id: "([^"]+)"\)/.exec(line);
    if (!m) return false;
    const name = m[1].toLowerCase();
    const id = m[2].toLowerCase().replace(/_/g, ' ');
    return lower.includes(name) || lower.includes(m[2].toLowerCase()) || lower.includes(id);
  });
}

// Explicit memory language is safe to honour without waiting for a model to
// choose the remember tool. This makes "don't forget this" reliable even with
// smaller local models.
function explicitMemory(text) {
  const source = String(text ?? '').replace(/\r\n/g, '\n');
  const lines = source.split('\n');
  const kept = lines
    .filter((line) => /^\s*(do not forget|don't forget|remember|keep in mind|save this)\s*:/i.test(line))
    .map((line) => line.replace(/^\s*(do not forget|don't forget|remember|keep in mind|save this)\s*:\s*/i, '').trim())
    .filter(Boolean);
  if (kept.length) return kept.join(' ');
  if (/\b(do not forget|don't forget|remember this|keep this in mind|save this)\b/i.test(source)) {
    return source.trim();
  }
  return '';
}

/** Index of the user message that started the current turn when the caller
 *  (group chats) already pushed it into the session. Falls back to the end. */
function currentTurnStartIndex(session, text) {
  const messages = Array.isArray(session?.messages) ? session.messages : [];
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === 'user' && m.content === text) return i;
  }
  return messages.length;
}

/** Merge a new user-side message into the previous user message's content. */
function appendUserContent(prev, next) {
  if (typeof prev === 'string' && typeof next === 'string') return `${prev}\n\n${next}`;
  const prevArr = Array.isArray(prev) ? prev.slice() : [{ type: 'text', text: String(prev ?? '') }];
  const nextArr = Array.isArray(next) ? next : [{ type: 'text', text: String(next ?? '') }];
  const last = prevArr.at(-1);
  if (last?.type === 'text') prevArr[prevArr.length - 1] = { ...last, text: `${last.text}\n\n` };
  else prevArr.push({ type: 'text', text: '\n\n' });
  prevArr.push(...nextArr);
  return prevArr;
}

/** Build the OpenAI-style user content for a stored message. Attached
 *  pictures become image_url parts (data URLs) when the feature is enabled;
 *  without the feature (or with no attachments) it stays a plain string. */
function userContentFor(m, imagesAllowed) {
  const text = String(m.content ?? '');
  const ids = (Array.isArray(m.attachments) ? m.attachments : [])
    .map((a) => (typeof a === 'string' ? a : a?.id))
    .filter(Boolean);
  if (!imagesAllowed || !ids.length) return text;
  const parts = [];
  if (text.trim()) parts.push({ type: 'text', text });
  let added = 0;
  for (const id of ids.slice(0, 4)) {
    const dataUrl = loadAttachmentDataUrl(id);
    if (!dataUrl) continue;
    parts.push({ type: 'image_url', image_url: { url: dataUrl } });
    added++;
  }
  if (!added) return text;
  if (!text.trim()) parts.unshift({ type: 'text', text: 'Look at the attached picture.' });
  return parts;
}

/** Expand stored messages into the OpenAI wire format.
 *  In group chats a bot sees its own turns verbatim (including tool calls),
 *  while teammates' replies are handed over as a user-side transcript note.
 *  Most chat templates treat a trailing assistant message as the model's own
 *  words, so peers must not use the assistant role or the bot will try to
 *  speak for them instead of answering. */
function toWire(messages, system, currentBot, offeredTools, { imagesAllowed = false } = {}) {
  const wire = [{ role: 'system', content: system }];
  let peerBuf = [];

  const pushUser = (content) => {
    const last = wire.at(-1);
    if (last && last.role === 'user') last.content = appendUserContent(last.content, content);
    else wire.push({ role: 'user', content });
  };
  const flushPeers = () => {
    if (!peerBuf.length) return;
    pushUser(peerBuf.join('\n\n'));
    peerBuf = [];
  };

  for (const m of messages) {
    if (m.role === 'user') {
      flushPeers();
      pushUser(userContentFor(m, imagesAllowed));
    } else if (m.role === 'assistant') {
      const mine = !m.botId || !currentBot || m.botId === currentBot.id;
      if (!mine) {
        const text = (m.content || '').trim();
        if (text) peerBuf.push(`[${m.botName || 'Teammate'} replied]:\n${text}`);
        continue;
      }
      flushPeers();
      // Never replay tool calls for tools that are not offered this turn
      // (e.g. retired tools or old turns) — weak models imitate them and
      // providers reject tool messages without matching definitions.
      const keptCalls = (m.toolCalls ?? []).filter(
        (c) => !offeredTools || offeredTools.has(c.name),
      );
      const content = m.content || '';
      if (!content && !keptCalls.length) continue;
      const msg = { role: 'assistant', content };
      if (keptCalls.length) {
        msg.tool_calls = keptCalls.map((c) => ({
          id: c.id,
          type: 'function',
          function: { name: c.name, arguments: c.args || '{}' },
        }));
      }
      wire.push(msg);
      for (const c of keptCalls) {
        wire.push({
          role: 'tool',
          tool_call_id: c.id,
          content: c.result ?? '(no result)',
        });
      }
    }
  }
  return wire;
}

/** Rough token cost of one stored/wire message. Pictures are counted as a
 *  flat allowance instead of their base64 length so trimming never drops a
 *  whole conversation just because the user attached a photo. */
const IMAGE_TOKEN_ESTIMATE = 1100;
function estimateMessageTokens(m) {
  let total = 8;
  const content = m?.content;
  if (typeof content === 'string') total += estTokens(content);
  else if (Array.isArray(content)) {
    for (const part of content) {
      if (typeof part === 'string') total += estTokens(part);
      else if (part?.type === 'image_url') total += IMAGE_TOKEN_ESTIMATE;
      else if (typeof part?.text === 'string') total += estTokens(part.text);
      else total += estTokens(JSON.stringify(part ?? ''));
    }
  }
  if (m?.tool_calls?.length) total += estTokens(JSON.stringify(m.tool_calls));
  for (const c of m?.toolCalls ?? []) total += estTokens(String(c.result ?? ''));
  if (Array.isArray(m?.attachments)) total += m.attachments.length * IMAGE_TOKEN_ESTIMATE;
  return total;
}

/** Drop the oldest turns until we're under budget. System prompt is kept. */
function trimHistory(messages, budgetTokens = DEFAULT_HISTORY_TOKENS) {
  let total = messages.reduce((n, m) => n + estimateMessageTokens(m), 0);
  const out = messages.slice();
  while (total > budgetTokens && out.length > 2) {
    const dropped = out.shift();
    total -= estimateMessageTokens(dropped);
  }
  return out;
}

/** In `auto` mode, efficiency steers which hosted Nova tier is tried first:
 *  Low prefers Lite, High prefers Pro, Max prefers Max. BYOK providers stay
 *  in their configured order, and Medium keeps the original pool order. */
const POOL_PREFS_BY_EFFICIENCY = {
  low: ['noru-2-swift', 'noru-1-lite', 'noru-1', 'noru-2-prism', 'noru-1-pro', 'noru-2-sage', 'noru-1-max'],
  high: ['noru-2-sage', 'noru-1-pro', 'noru-2-prism', 'noru-1', 'noru-1-lite', 'noru-2-swift', 'noru-1-max'],
  max: ['noru-2-sage', 'noru-1-max', 'noru-1-pro', 'noru-2-prism', 'noru-1', 'noru-1-lite', 'noru-2-swift'],
};

function orderPoolForEfficiency(pool, efficiencyId) {
  const pref = POOL_PREFS_BY_EFFICIENCY[efficiencyId];
  if (!pref) return pool;
  const hosted = pool
    .filter((p) => p.providerId === 'noru')
    .sort((a, b) => {
      const ia = pref.indexOf(a.model);
      const ib = pref.indexOf(b.model);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  let next = 0;
  return pool.map((p) => (p.providerId === 'noru' ? hosted[next++] ?? p : p));
}

function parseArgs(raw) {
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return null;
  }
}

function plainSnippet(text, max = 120) {
  const clean = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/** Friendly, actionable explanation for a hosted upstream credit failure. */
export function upstreamQuotaMessage() {
  return "Nova Cloud's hosted model account is out of credits right now, so hosted models can't answer. This isn't a limit on your Nova plan or license — Nova stopped retrying the other hosted models. Add your own free API key or use a local Ollama model in Settings → Model, or ask the gateway owner to top up the upstream account.";
}

/** Turn the last provider failure into something a person can act on. */
export function describeModelFailure(err) {
  if (!err) return 'Model call failed.';
  const code = err.code || '';
  const msg = String(err.message || '');
  if (isUpstreamQuotaError(err) || /no remaining credits/i.test(msg)) {
    return upstreamQuotaMessage();
  }
  if (code === 'local_model_unreachable' || /Local Ollama is unreachable/i.test(msg)) {
    return "Nova can't reach your local Ollama model. Start Ollama (or choose another model in Settings → Model) and try again.";
  }
  if (code === 'local_model_unavailable' || /no local Ollama models are installed/i.test(msg)) {
    return 'No local Ollama model is ready. Start Ollama and make sure a model is installed (or choose another model in Settings → Model), then try again.';
  }
  return `Every model in the pool failed. Last error: ${err.message}`;
}

/**
 * The agent loop.
 *
 * emit(event) pushes to the client:
 *   {type:'model', provider, model}
 *   {type:'text', delta}
 *   {type:'text_reset'}   (discard provisional text: failed attempt / tool step)
 *   {type:'tool_start', id, name, args}
 *   {type:'tool_end', id, name, result, ok}
 *   {type:'notice', level, text}
 *   {type:'done', usage}
 *   {type:'error', message}
 */
export async function runAgent({
  cfg,
  bot,
  session,
  workspace,
  text,
  emit,
  signal,
  requestApproval,
  addUser = true,
  group = null,
  voice = false,
  extraTools = [],
  extraToolRunner = null,
  townContext = '',
  townTools = [],
  townToolRunner = null,
  onlyExtraTools = false,
  attachments = [],
  sessions = null,
  groups = null,
  autoRemember = true,
  work = null,
}) {
  const settings = cfg.settings || {};
  const mode = settings.mode;
  const browserControl = settings.browserControl !== false;
  const browserApproval = settings.browserApproval === 'ask' ? 'ask' : 'always';
  const toolApproval = settings.toolApproval === 'always' ? 'always' : 'ask';
  let deviceAvailable = false;
  if (settings.deviceTools !== false) {
    try {
      deviceAvailable = Boolean((await detectDevices()).anyDetected);
    } catch {
      deviceAvailable = false;
    }
  }
  const efficiency = efficiencyDef(bot.efficiency);
  // Memory: explicit "remember this" notes and clear self-disclosures (name,
  // preferences, people, location…) are saved as soon as the user shares
  // them, so bots remember things even when the model doesn't call `remember`.
  if (!onlyExtraTools) {
    const memoryRequest = explicitMemory(text);
    const autoFacts = autoRemember ? autoMemoryFacts(text) : [];
    // autoMemoryFacts already understands explicit "remember…" commands, so
    // only fall back to the raw explicitMemory text when it extracted nothing
    // (for example a reminder like "remember to…").
    const facts = [...autoFacts, ...(memoryRequest && !autoFacts.length ? [memoryRequest] : [])];
    let memoryChanged = false;
    for (const fact of facts) {
      if (!fact) continue;
      if (rememberFact(bot, fact).added) memoryChanged = true;
    }
    if (memoryChanged) writeMemoryFile(workspace, bot);
  }
  // Some callers need a closed tool surface: ONLY their own
  // extra tools, never workspace, shell, built-in, connector or MCP tools.
  const isAuto = !bot.model || bot.model === 'auto';
  const isSmart = isSmartModel(bot.model);
  const isRouting = isAuto || isSmart;
  const appGuidance = onlyExtraTools ? [] : connectorGuidance(bot);
  const wantApps = !onlyExtraTools && connectorIntent(text, appGuidance);
  const builtins = onlyExtraTools ? { schemas: [], guidance: [] } : selectBuiltins(text, { includeAccounts: wantApps });
  // MCP server tools are an early-access feature. When the gateway is offline
  // (features unknown) keep them available for the owner's local servers.
  let featureAccess = null;
  try {
    featureAccess = await getFeatureAccess(cfg);
  } catch {
    featureAccess = null;
  }
  const mcpAllowed = !onlyExtraTools && (!Array.isArray(featureAccess?.features) || featureAccess.features.includes('mcp_servers'));
  // Pictures in chat is an early-access feature too: attached images are sent
  // to the model and the generate_image tool is offered only when it's on.
  const imagesAllowed =
    !onlyExtraTools && (!Array.isArray(featureAccess?.features) || featureAccess.features.includes('image_tools'));
  const mcpTools = mcpAllowed ? await mcpSchemas(cfg).catch(() => []) : [];
  const mcpLines = mcpAllowed ? await mcpGuidance(cfg).catch(() => []) : [];
  const allSchemas = onlyExtraTools
    ? [...extraTools]
    : [
        ...TOOL_SCHEMAS,
        ...townTools,
        ...(imagesAllowed ? [IMAGE_TOOL_SCHEMA] : []),
        ...builtins.schemas,
        ...(wantApps ? connectorSchemasForBot(bot) : []),
        ...mcpTools,
      ];
  const tools = onlyExtraTools ? allSchemas : allSchemas.filter((tool) => {
    const name = tool.function?.name ?? tool.name;
    if (name === 'fetch_url') return FETCH_INTENT.test(text);
    if (name === 'computer') return allowsComputerTools(text);
    if (name === 'device') return settings.deviceTools !== false && deviceAvailable;
    if (name === 'use_app') return wantApps;
    return true;
  });
  const offeredTools = new Set(tools.map((tool) => tool.function?.name ?? tool.name));
  const extraToolNames = new Set(extraTools.map((tool) => tool.function?.name ?? tool.name));
  const townToolNames = new Set(townTools.map((tool) => tool.function?.name ?? tool.name));
  // Quick greetings shouldn't trigger hidden reasoning or a long reply even
  // on High/Max efficiency. Keep the reply short and turn thinking off for
  // this turn; metering still follows the bot's efficiency level.
  const quickTurn = classifyTask({ text, tools }).kind === 'quick';
  // The gateway owner is unlimited with no caps: don't trim history or clamp
  // reply tokens by efficiency — let the model answer as fully as it needs.
  const ownerUnlimited = Boolean(featureAccess?.owner && featureAccess?.unlimited);
  const replyMaxTokens = ownerUnlimited
    ? undefined
    : quickTurn
      ? Math.min(efficiency.maxOutputTokens, 512)
      : efficiency.maxOutputTokens;
  const historyBudget = ownerUnlimited ? Infinity : efficiency.historyTokens;
  // Older messages that have fallen out of the visible history window (and
  // earlier chats) can be auto-retrieved for this request, so bots still have
  // the relevant context even when the model does not call `search_chat`.
  const projectedMessages = addUser
    ? [...session.messages, { role: 'user', content: text }]
    : session.messages;
  let firstVisibleIndex = 0;
  {
    const kept = trimHistory(projectedMessages, historyBudget);
    if (!kept.length) firstVisibleIndex = projectedMessages.length;
    else if (kept[0] !== projectedMessages[0]) {
      const idx = projectedMessages.indexOf(kept[0]);
      firstVisibleIndex = idx > 0 ? idx : 0;
    }
  }
  const recalledHistory = onlyExtraTools
    ? ''
    : autoRecallHistory({
        bot,
        currentSession: session,
        sessions: sessions || [session],
        groups: groups || [],
        text,
        firstVisibleIndex,
        // addUser=false callers (group chats) already pushed this turn's user
        // message; solo callers push it after the prompt is built.
        excludeFromIndex: addUser ? session.messages.length : currentTurnStartIndex(session, text),
      });
  const promptArgs = {
    bot,
    workspace,
    mode,
    group,
    offeredTools,
    builtinGuidance: builtins.guidance,
    connectorGuidance: wantApps ? appGuidance : [],
    mcpGuidance: mcpLines,
    imagesAllowed,
    voice,
    efficiency: efficiency.id,
    deviceAvailable: offeredTools.has('device'),
    browserControl,
    browserApproval,
    toolApproval,
    recalledHistory,
    workContext: work?.context || '',
    townContext,
  };
  const system = buildSystemPrompt(promptArgs);
  // Local Ollama models get a compact system prompt (and, for transparent
  // Nova Cloud fallback, the same prompt passed as localFallbackMessages) so
  // the request + tool schemas + reply fit in an 8K GPU-resident context.
  // Auto-retrieved older chats are omitted unless the user actually asks about
  // past conversation: those snippets distract small local models, make them
  // repeat tool calls and can trigger very long hidden reasoning.
  const localSystem = buildSystemPrompt({
    ...promptArgs,
    recalledHistory: CHAT_RECALL_INTENT.test(text) ? recalledHistory : '',
    compact: true,
  });

  let turnStartIndex = null;
  if (addUser) {
    const userMessage = { role: 'user', content: text, at: nowIso() };
    if (imagesAllowed && Array.isArray(attachments) && attachments.length) {
      userMessage.attachments = attachments.slice(0, 4);
    }
    session.messages.push(userMessage);
    if (session.title === 'New chat' && text.trim()) {
      session.title = text.trim().slice(0, 60);
    }
    emit({ type: 'user', message: userMessage });
    turnStartIndex = session.messages.length - 1;
  } else {
    turnStartIndex = currentTurnStartIndex(session, text);
  }

  /** Persist an upgrade card in the transcript once per code per 120s, so
   *  group chats don't stack identical cards. `toWire` ignores role:'event'. */
  const persistUpgrade = (code, message) => {
    const recent = session.messages.slice(-6);
    const dup = recent.some(
      (m) =>
        m.role === 'event' &&
        m.event === 'upgrade_required' &&
        m.code === code &&
        Date.now() - Date.parse(m.at) < 120_000,
    );
    if (!dup) {
      session.messages.push({
        role: 'event',
        event: 'upgrade_required',
        code,
        message,
        at: nowIso(),
      });
    }
  };

  // Smart routing is a paid-plan feature, and the plan can change (or a
  // license be revoked) after a bot was already switched to Smart. Check on
  // every Smart turn so the UI shows a friendly upgrade card instead of an
  // opaque failure — and never runs Smart on Free/offline.
  if (isSmart) {
    const access = await checkSmartAccess(cfg);
    if (!access.allowed) {
      emit({ type: 'upgrade_required', code: 'plan_required', message: access.message });
      persistUpgrade('plan_required', access.message);
      try {
        work?.onEnd?.({ error: access.message || 'Upgrade required', text: '' });
      } catch {
        /* ignore */
      }
      emit({ type: 'done', usage: { prompt_tokens: 0, completion_tokens: 0 } });
      return;
    }
  }

  const rawPool = isRouting ? await buildPool(cfg) : [];
  const pool = orderPoolForEfficiency(rawPool, efficiency.id);
  if (!pool.length && isRouting) {
    const quotaIssue = hostedQuotaIssue('noru');
    if (quotaIssue) {
      // The hosted upstream account is out of credits and no fallback model
      // exists. Show one actionable card instead of retrying every tier.
      const message = upstreamQuotaMessage();
      emit({ type: 'upgrade_required', code: 'upstream_quota', message });
      persistUpgrade('upstream_quota', message);
      try {
        work?.onEnd?.({ error: message, text: '' });
      } catch {
        /* ignore */
      }
      emit({ type: 'done', usage: { prompt_tokens: 0, completion_tokens: 0 } });
      return;
    }
    emit({
      type: 'error',
      message:
        'No model is available right now. Open Settings → Model to choose a model, or add a free API key, start Nova Cloud, or run a local Ollama model.',
    });
    try {
      work?.onEnd?.({ error: 'No model is available right now.', text: '' });
    } catch {
      /* ignore */
    }
    emit({ type: 'done' });
    return;
  }

  // Smart inspects the task and re-ranks the whole pool before every agent
  // step, so it can plan with one model and finish with a stronger one.
  const smart =
    isSmart && pool.length
      ? createSmartRouter({ pool, text, tools, efficiency: efficiency.id, bot })
      : null;

  let totalUsage = { prompt_tokens: 0, completion_tokens: 0 };
  let lastPrompt = 0;
  const turnModels = new Map(); // modelKey -> { providerId, model, tokens }
  const baseSteps = Math.max(1, Number(settings.maxSteps) || 40);
  const maxSteps = Math.max(1, Math.min(100, Math.round(baseSteps * efficiency.stepScale)));
  let lastToolErrors = 0;
  let toolSteps = 0;
  let previousModelKey = null;
  let hostedBlockedTurn = false;
  // Workforce integration: live steering inbox, anti-loop recovery, final report.
  const loopDetector = work
    ? createLoopDetector({ retryLimit: work.retryLimit ?? 2 })
    : null;
  const wireExtras = [];
  let pendingLiveQuestion = false;
  let liveReplyCount = 0;
  let invalidToolRetries = 0;
  let liveCancelled = false;
  let livePaused = false;
  let liveSkipRemainingTools = false;
  let loopBlocked = false;
  let loopBlockInfo = null;
  let loopReviewActive = false;
  let qualityReviews = 0;
  let lastReviewedStep = -1;
  let exhausted = false;
  let finalText = '';
  let lastErrorMessage = '';
  let finalReplyMessage = null;
  let cancelledAtStep = false;

  const appendEvent = (event) => {
    // Persist UI-only events (ignored by toWire, which only reads user/assistant).
    session.messages.push({ role: 'event', at: nowIso(), ...event });
  };

  /** Drain messages the user sent while this agent was working. */
  const drainLiveInbox = () => {
    if (!work?.drainInbox) return [];
    const items = work.drainInbox() || [];
    for (const item of items) {
      if (!item) continue;
      if (item.kind === 'cancel') {
        liveCancelled = true;
        cancelledAtStep = true;
      } else if (item.kind === 'pause') {
        livePaused = true;
        cancelledAtStep = true;
      } else if (item.kind === 'question') {
        pendingLiveQuestion = true;
        liveReplyCount = 0;
        wireExtras.push({
          role: 'user',
          content: `[Live message from the user while you are working — answer this question briefly and accurately in your next reply, then continue the original assignment]: ${item.text || ''}`,
        });
      } else if (item.kind === 'correction') {
        // Newer instructions supersede the current step: finish the tool that
        // is already running (safe checkpoint), then re-plan instead of
        // executing the rest of the outdated batch.
        liveSkipRemainingTools = true;
        loopDetector?.reset();
        wireExtras.push({
          role: 'user',
          content: `[URGENT CORRECTION from the user — apply this now at the safe checkpoint; do not continue the outdated approach]: ${item.text || ''}`,
        });
      } else if (item.kind === 'modify' || item.kind === 'info') {
        loopDetector?.reset();
        wireExtras.push({
          role: 'user',
          content: `[Live ${item.kind === 'modify' ? 'modification' : 'information'} from the user — apply it to the current task without discarding completed work]: ${item.text || ''}`,
        });
      } else if (item.kind === 'add') {
        wireExtras.push({
          role: 'user',
          content: `[The user sent an additional assignment while you are working. It was queued separately${item.taskId ? ` (task ${item.taskId})` : ''}; keep working on the current assignment]: ${item.text || ''}`,
        });
      }
    }
    return items;
  };

  const handleLoopOutcome = (outcome, call) => {
    if (!outcome || outcome.action === 'continue') {
      if (loopReviewActive && outcome?.action === 'continue' && outcome.productive) {
        // Productive, materially different work after a review.
        loopReviewActive = false;
        work?.onLoopRecovered?.({ tool: call?.name || null });
      }
      return;
    }
    const info = {
      pattern: outcome.pattern,
      reason: outcome.reason,
      tool: call?.name || null,
      attempt: outcome.recovery || loopDetector?.recoveries || 1,
      maxAttempts: outcome.maxRecoveries || loopDetector?.maxRecoveries || 3,
      fp: outcome.fp || null,
    };
    if (outcome.action === 'review') {
      loopReviewActive = true;
      work?.onLoopReview?.({ ...info, outcome: 'reviewing' });
      emit({
        type: 'loop_review',
        status: 'reviewing',
        pattern: info.pattern,
        reason: info.reason,
        tool: info.tool,
        attempt: info.attempt,
        maxAttempts: info.maxAttempts,
        text: 'Repetitive execution detected. Reviewing the task and previous results.',
      });
      appendEvent({
        event: 'loop_review',
        status: 'reviewing',
        pattern: info.pattern,
        reason: info.reason,
        tool: info.tool,
        attempt: info.attempt,
        maxAttempts: info.maxAttempts,
        message: 'Repetitive execution detected. Reviewing the task and previous results.',
      });
      wireExtras.push({
        role: 'user',
        transient: true,
        content: reviewPromptForLoop(info, {
          originalRequest: work?.originalRequest || text,
          plan: work?.planText?.() || '',
        }),
      });
      return;
    }
    if (outcome.action === 'block') {
      loopBlocked = true;
      loopBlockInfo = info;
      work?.onLoopReview?.({ ...info, outcome: 'blocked' });
      wireExtras.push({
        role: 'user',
        content: `[STOP — the system stopped a repeated ${info.tool || 'tool'} loop (${info.reason}). Do not call any more tools. Report honestly what was completed, what is blocked, and what you tried; completed work is preserved.]`,
      });
      emit({
        type: 'loop_review',
        status: 'blocked',
        pattern: info.pattern,
        reason: info.reason,
        tool: info.tool,
        attempt: info.attempt,
        maxAttempts: info.maxAttempts,
        text: 'Recovery attempts exhausted. Stopping the repeated operation and reporting what is blocking progress.',
      });
      appendEvent({
        event: 'loop_review',
        status: 'blocked',
        pattern: info.pattern,
        reason: info.reason,
        tool: info.tool,
        attempt: info.attempt,
        maxAttempts: info.maxAttempts,
        message: `Recovery attempts exhausted after repeated ${info.tool || 'tool'} calls. The task was stopped safely; completed work is preserved.`,
      });
      emit({
        type: 'notice',
        level: 'warn',
        text: `Stopped a repeated ${info.tool || 'tool'} loop after ${info.attempt} recovery attempt(s). Completed work is preserved.`,
      });
    }
  };

  for (let step = 0; step < maxSteps; step++) {
    if (signal?.aborted) {
      emit({ type: 'notice', level: 'warn', text: 'stopped' });
      cancelledAtStep = true;
      break;
    }
    // Live messages that arrived since the last step are picked up here.
    drainLiveInbox();
    if (liveCancelled || livePaused) break;

    const wireHistory = toWire(trimHistory(session.messages, historyBudget), system, bot, offeredTools, {
      imagesAllowed,
    });
    const messages = wireExtras.length
      ? [...wireHistory, ...wireExtras.map(({ role, content }) => ({ role, content }))]
      : wireHistory;
    const localMessages = messages.map((m, i) =>
      i === 0 && m.role === 'system' ? { ...m, content: localSystem } : m,
    );
    for (let i = wireExtras.length - 1; i >= 0; i--) {
      if (wireExtras[i].transient) wireExtras.splice(i, 1);
    }

    // Smart re-ranks the whole pool for this step; Auto walks the pool in
    // order; a pinned choice tries just that model.
    const candidates = smart
      ? smart
          .rank({
            step,
            contextTokens: messages.reduce((n, m) => n + estTokens(JSON.stringify(m)), 0),
            toolErrors: lastToolErrors,
          })
          .map((r) => ({ providerId: r.providerId, model: r.model, reason: r.reason }))
      : bot.model && bot.model !== 'auto'
        ? [{ providerId: bot.model.split(':')[0], model: bot.model.split(':').slice(1).join(':') }]
        : pool;

    let result = null;
    let lastErr = null;
    let upgradeEmitted = false;
    let hostedMessage = '';
    let deferredHosted = null; // upstream out-of-credits: only show the card if no fallback succeeds
    // Text streamed by the winning candidate of this step. It is cleared from
    // the live view when the step turns out to be a tool-call step (its text
    // is intermediate narration, not the bot's real reply).
    let stepText = '';

    for (const candidate of candidates) {
      const quotaBlocked = candidate.providerId === 'noru' && Boolean(hostedQuotaIssue('noru'));
      // Auto/Smart skip blocked hosted tiers because their pools already carry
      // local Ollama candidates. A pinned Nova Cloud model goes through
      // streamChat instead: it never hits the gateway during a quota block,
      // but can still transparently fall back to local Ollama when installed.
      if (candidate.providerId === 'noru' && (hostedBlockedTurn || (quotaBlocked && isRouting))) {
        if (quotaBlocked) {
          deferredHosted ||= { code: 'upstream_quota', message: upstreamQuotaMessage() };
        }
        continue;
      }
      const candidateKey = `${candidate.providerId}:${candidate.model}`;
      let candidateText = '';
      try {
        emit(
          smart
            ? {
                type: 'model',
                provider: candidate.providerId,
                model: candidate.model,
                smart: true,
                reason: candidate.reason || '',
                switched: Boolean(previousModelKey && previousModelKey !== candidateKey),
                from: previousModelKey,
              }
            : { type: 'model', provider: candidate.providerId, model: candidate.model },
        );
        const candidateResult = await streamChat({
          cfg,
          providerId: candidate.providerId,
          model: candidate.model,
          messages: candidate.providerId === 'ollama' ? localMessages : messages,
          tools,
          // If Nova Cloud has to fall back to local Ollama inside the provider,
          // use the compact local prompt too.
          ...(candidate.providerId === 'noru'
            ? { localFallbackMessages: localMessages, localFallbackTools: tools }
            : {}),
          signal,
          efficiency: efficiency.id,
          maxTokens: replyMaxTokens,
          ...(quickTurn ? { reasoningEffort: 'none' } : {}),
          onText: (delta) => {
            candidateText += delta;
            emit({ type: 'text', delta });
          },
        });
        // A thinking model can spend the whole output budget on hidden
        // reasoning and return no visible text. Treat that as a failed attempt
        // so routing falls through instead of saving an empty assistant reply.
        if (
          !String(candidateResult.text || '').trim() &&
          !(candidateResult.toolCalls?.length) &&
          !candidateResult.invalidTool &&
          toolSteps === 0
        ) {
          throw new Error(
            candidateResult.finish === 'length'
              ? 'returned no final reply (reasoning used the whole output budget)'
              : 'returned an empty reply',
          );
        }
        result = candidateResult;
        stepText = candidateText;
        break;
      } catch (err) {
        // Never let a failed attempt's partial text bleed into the fallback
        // candidate's reply in the live bubble.
        if (candidateText) emit({ type: 'text_reset' });
        if (signal?.aborted) break;
        lastErr = err;
        if (smart) smart.noteFailure(candidate.providerId, candidate.model);
        // Hosted quota / licence problems get a friendly upgrade card instead
        // of a scary provider error, whether or not a fallback model succeeds.
        const upstreamQuota = candidate.providerId === 'noru' && isUpstreamQuotaError(err);
        const planQuota =
          candidate.providerId === 'noru' &&
          (err.code === 'quota_exceeded' || [401, 402, 403].includes(err.status ?? 0));
        if (upstreamQuota || planQuota) {
          // One hosted problem blocks every Nova Cloud tier for the rest of
          // this turn — never walk the pool retrying the same upstream error
          // on later steps.
          hostedBlockedTurn = true;
          if (upstreamQuota) {
            // Upstream account credits are the gateway's, not the user's plan.
            // Defer the card so a working local Ollama fallback answers cleanly.
            deferredHosted = { code: 'upstream_quota', message: upstreamQuotaMessage() };
          } else {
            upgradeEmitted = true;
            const code = err.code || 'hosted_limit';
            hostedMessage = err.message;
            emit({ type: 'upgrade_required', code, message: err.message });
            persistUpgrade(code, err.message);
          }
        } else if (!isRouting || !['noru', 'ollama'].includes(candidate.providerId)) {
          // Auto/Smart silently walk past Nova Cloud / local Ollama hiccups so
          // routine fallback never puts an error banner in front of a good
          // reply. A failed personal key is worth telling the user about.
          emit({
            type: 'notice',
            level: 'warn',
            text: `${candidate.providerId}/${candidate.model} failed — ${err.message.slice(0, 160)}`,
          });
        }
      }
    }

    if (!result) {
      if (deferredHosted) {
        lastErrorMessage = deferredHosted.message;
        emit({ type: 'upgrade_required', code: deferredHosted.code, message: deferredHosted.message });
        persistUpgrade(deferredHosted.code, deferredHosted.message);
      } else if (!upgradeEmitted) {
        const message = describeModelFailure(lastErr);
        lastErrorMessage = message;
        emit({ type: 'error', message });
        // Keep the failure in the transcript so it stays readable after the
        // stream ends and the UI reloads state (an abort isn't an error card).
        if (!signal?.aborted) {
          session.messages.push({
            role: 'event',
            event: 'error',
            code: lastErr?.code || null,
            message,
            at: nowIso(),
          });
        }
      } else if (hostedMessage) {
        // Work tasks must be marked failed, not completed, when only an
        // upgrade-required card was emitted.
        lastErrorMessage = hostedMessage;
      }
      break;
    }

    if (smart) smart.noteSuccess(result.providerId, result.model);
    previousModelKey = `${result.providerId}:${result.model}`;

    // A step that ends in tool calls is intermediate. Remove any narration it
    // streamed so the live view only shows the final reply text; the final
    // transcript hides this intermediate text the same way.
    if (result.toolCalls.length && stepText) emit({ type: 'text_reset' });

    if (result.usage) {
      lastPrompt = result.usage.prompt_tokens ?? 0;
      totalUsage.prompt_tokens += lastPrompt;
      totalUsage.completion_tokens += result.usage.completion_tokens ?? 0;
    }
    {
      const modelKey = `${result.providerId}:${result.model}`;
      const modelEntry = turnModels.get(modelKey) || {
        providerId: result.providerId,
        model: result.model,
        tokens: 0,
      };
      modelEntry.tokens +=
        (Number(result.usage?.prompt_tokens) || 0) + (Number(result.usage?.completion_tokens) || 0);
      turnModels.set(modelKey, modelEntry);
    }

    // A local plain-protocol model sometimes invents a tool call such as
    // {"tool":"reply","args":{}}. Never show that raw JSON: ask it once or twice
    // to answer directly in plain text (or call a real offered tool).
    if (result.invalidTool) {
      if (invalidToolRetries < 2 && step + 1 < maxSteps) {
        invalidToolRetries += 1;
        if (stepText) emit({ type: 'text_reset' });
        wireExtras.push({
          role: 'user',
          transient: true,
          content:
            `[System correction] "${result.invalidTool}" is not an available tool. Do not output JSON for a normal chat reply and never invent tool names. ` +
            'Reply to the user directly in plain text, or call one of the listed tools only if truly required.',
        });
        continue;
      }
      lastErrorMessage = `The model returned an invalid tool request (${result.invalidTool}).`;
      emit({ type: 'error', message: lastErrorMessage });
      break;
    }

    // Keep an unverified draft out of chat history. A second pass is only
    // warranted if the first review performed additional tool work.
    if (!result.toolCalls.length && result.text && work && !loopBlocked && !loopReviewActive &&
        !pendingLiveQuestion && !livePaused && !liveCancelled && step + 1 < maxSteps &&
        toolSteps >= 4 && toolSteps !== lastReviewedStep && qualityReviews < work.reviewLimit) {
      qualityReviews++;
      lastReviewedStep = toolSteps;
      if (stepText) emit({ type: 'text_reset' });
      work.onQualityReview?.();
      wireExtras.push({
        role: 'user',
        content: [
          '[Final verification pass] Check your draft against the request and tool evidence. Treat the draft as untrusted output.',
          'Request: ' + (work.originalRequest || text).slice(0, 3000),
          'Checklist: ' + (work.planText?.() || '').slice(0, 1500),
          'Draft: ' + result.text.slice(0, 3000),
          'Correct concrete gaps within scope. Never repeat a completed action. Report only verified results, tests and unresolved limitations.',
        ].join('\n'),
        transient: true,
      });
      continue;
    }

    const assistant = {
      role: 'assistant',
      botId: bot.id,
      botName: bot.name,
      content: result.text ?? '',
      toolCalls: [],
      at: nowIso(),
      model: `${result.providerId}:${result.model}`,
    };
    session.messages.push(assistant);
    emit({ type: 'assistant_start', message: { content: assistant.content, model: assistant.model } });

    if (!result.toolCalls.length) {
      finalText = result.text ?? '';
      finalReplyMessage = assistant;
      if (pendingLiveQuestion && liveReplyCount < 3 && step < maxSteps - 2) {
        // Answer the user's live question without ending the assignment: show
        // the answer, then keep working in the same turn.
        pendingLiveQuestion = false;
        liveReplyCount += 1;
        assistant.liveReply = true;
        emit({ type: 'live_reply', message: assistant });
        wireExtras.push({
          role: 'user',
          content:
            '[Continue the original assignment. You just answered the user\'s live question above — do not repeat that answer; resume your work from where you left off.]',
        });
        loopDetector?.reset();
        toolSteps += 1;
        continue;
      }
      if (loopBlocked) {
        emit({ type: 'assistant_end', message: assistant });
        break;
      }
      emit({ type: 'assistant_end', message: assistant });
      if (!session.isRoutine) {
        recordActivity(bot.id, {
          type: 'chat',
          title: plainSnippet(text, 70) || `Chat with ${bot.name}`,
          detail: plainSnippet(assistant.content, 150),
        });
      }
      break;
    }

    let stepToolErrors = 0;
    let skippedAfterCorrection = 0;
    for (let callIndex = 0; callIndex < result.toolCalls.length; callIndex++) {
      const call = result.toolCalls[callIndex];
      if (signal?.aborted || liveCancelled || livePaused) break;
      if (loopBlocked) break;
      if (liveSkipRemainingTools) {
        // Safe checkpoint: the tool that was already running has finished;
        // the rest of the outdated batch is skipped so the agent can re-plan.
        skippedAfterCorrection += result.toolCalls.length - callIndex;
        break;
      }
      if (callIndex > 0) {
        // Pick up steering messages that arrived while the previous tool ran.
        drainLiveInbox();
        if (liveCancelled || livePaused || loopBlocked) break;
        if (liveSkipRemainingTools) {
          skippedAfterCorrection += result.toolCalls.length - callIndex;
          break;
        }
      }

      const args = parseArgs(call.args);
      emit({ type: 'tool_start', id: call.id, name: call.name, args: call.args });
      work?.onActivity?.({ state: 'working', tool: call.name, taskId: work.taskId || null });

      const callAction = String(args?.action || '').toLowerCase();
      const browserToolAction =
        call.name === 'computer' &&
        (callAction === 'browse' ||
          (callAction === 'open_app' && String(args?.app || '').toLowerCase() === 'browser'));
      // Feature-level approval settings can ask even in full-access mode; a
      // single check means global Ask mode + feature Ask never prompt twice.
      // Browser and device actions honour their feature toggles first so a
      // disabled feature refuses straight away instead of asking approval.
      const browserGated = browserToolAction && browserControl;
      const deviceGated = call.name === 'device' && settings.deviceTools !== false;
      const mcpGated = call.name.startsWith('mcp__');
      const globalRisky =
        RISKY_TOOLS.has(call.name) ||
        isBuiltinRiskyTool(call.name) ||
        (call.name === 'use_app' && connectorToolRisk(args)) ||
        browserGated ||
        deviceGated ||
        mcpGated;
      const needsApproval =
        (globalRisky && mode === 'ask') ||
        (browserGated && browserApproval === 'ask') ||
        (deviceGated && toolApproval === 'ask');

      let toolResult;
      if (!args) {
        toolResult = 'error: arguments were not valid JSON';
      } else if (!offeredTools.has(call.name)) {
        // Model ignored the offered tool list (common with small local models).
        const workspaceTool = FILE_TOOLS.has(call.name);
        toolResult = workspaceTool
          ? 'error: file and shell tools are not available here. Answer the user directly in chat.'
          : `error: the ${call.name} tool is not available for this message. Answer the user directly in chat.`;
      } else if (needsApproval) {
        emit({ type: 'approval_request', id: call.id, name: call.name, args: call.args });
        const allowed = requestApproval ? await requestApproval(call.id) : true;
        if (!allowed) toolResult = 'error: the user denied this action';
      }

      if (toolResult === undefined) {
        toolResult = townToolNames.has(call.name) && typeof townToolRunner === 'function'
          ? await townToolRunner(call.name, args ?? {})
          : extraToolNames.has(call.name) && typeof extraToolRunner === 'function'
          ? await extraToolRunner(call.name, args ?? {})
          : call.name.startsWith('mcp__')
            ? await runMcpTool(cfg, call.name, args ?? {})
            : await runTool(call.name, args ?? {}, {
                workspace,
                bot,
                cfg,
                settings,
                session,
                sessions: sessions || [session],
                groups: groups || [],
                turnStartIndex,
                work: work?.tools || null,
              });
      }

      const ok = !String(toolResult).startsWith('error:');
      if (!ok) stepToolErrors++;
      assistant.toolCalls.push({
        id: call.id,
        name: call.name,
        args: call.args,
        result: truncate(String(toolResult), MAX_PERSISTED_RESULT),
      });
      emit({ type: 'tool_end', id: call.id, name: call.name, result: toolResult, ok });

      // Anti-loop detection runs on every real tool call (workforce tasks only).
      if (loopDetector && work) {
        const outcome = loopDetector.observe({ name: call.name, args: args ?? {}, result: toolResult, ok });
        if (outcome.audit || outcome.productive && outcome.action === 'review') {
          wireExtras.push({ role: 'user', transient: true, content:
            '[Progress check] Compare the last three ' + call.name + ' results with the original request. Continue distinct productive steps only. Update the plan if needed.' });
        } else {
          handleLoopOutcome(outcome, call);
          // Stop the speculative batch now. A review must happen before
          // another call from this model response can change the workspace.
          if (loopBlocked || outcome.action === 'review') break;
        }
      }
      work?.onToolStep?.({ tool: call.name, ok, taskId: work.taskId || null });

      // A generated picture is part of the bot's reply: keep its metadata on
      // the assistant message (the bytes stay on disk) and tell the UI now so
      // it can appear while the rest of the turn is still streaming.
      if (ok && call.name === 'generate_image') {
        const image = parseGeneratedImageResult(toolResult);
        if (image) {
          if (!assistant.images) assistant.images = [];
          assistant.images.push(image);
          emit({ type: 'image', id: call.id, image, message: assistant });
        }
      }
    }

    if (skippedAfterCorrection > 0) {
      liveSkipRemainingTools = false;
      wireExtras.push({
        role: 'user',
        content:
          '[The user sent new instructions/correction while you were working. The remaining outdated tool calls from the previous step were skipped at a safe checkpoint. Apply the latest instructions now; keep completed work that is still valid.]',
      });
    }
    if (loopBlocked && loopBlockInfo) {
      wireExtras.push({
        role: 'user',
        content: `[STOP — the system stopped a repeated ${loopBlockInfo.tool || 'tool'} loop (${loopBlockInfo.reason}). Do not call any more tools. Report honestly what was completed, what is blocked, and what you tried; completed work is preserved.]`,
      });
    }

    if (step + 1 === maxSteps && !loopBlocked && !livePaused && !liveCancelled) {
      exhausted = true;
      emit({ type: 'notice', level: 'warn', text: 'Step limit reached. Review the saved progress before continuing.' });
    }
    lastToolErrors = stepToolErrors;
    toolSteps++;
    emit({ type: 'assistant_end', message: assistant });
    if (liveCancelled || livePaused) break;
  }

  try {
    work?.onEnd?.({
      text: finalText,
      message: finalReplyMessage,
      error: lastErrorMessage,
      loopBlocked,
      loopBlockInfo,
      cancelled: liveCancelled || cancelledAtStep,
      paused: livePaused,
      aborted: Boolean(signal?.aborted),
      usage: totalUsage,
      lastPrompt,
      models: [...turnModels.values()],
      toolSteps,
      exhausted,
      loopRecoveries: loopDetector?.recoveries || 0,
    });
  } catch {
    // Workforce reporting must never break the chat turn.
  }

  session.updatedAt = nowIso();
  session.tokens = totalUsage;
  if (turnModels.size) {
    recordUsage({ models: [...turnModels.values()], at: new Date() });
  }
  emit({ type: 'done', usage: totalUsage });
}

/** Non-streaming variant used by routines. */
export async function runRoutineTurn({
  cfg,
  bot,
  session,
  workspace,
  text,
  sessions = null,
  groups = null,
  townContext = '',
  townTools = [],
  townToolRunner = null,
}) {
  let out = '';
  const events = [];
  await runAgent({
    cfg,
    bot,
    session,
    workspace,
    text,
    sessions,
    groups,
    townContext,
    townTools,
    townToolRunner,
    autoRemember: false, // a routine prompt is not a chat message from the user
    emit: (ev) => {
      if (ev.type === 'text') out += ev.delta;
      else if (ev.type === 'text_reset') out = '';
      events.push(ev);
    },
    requestApproval: async () => true, // routines are unattended
  });
  return { text: out, events };
}
