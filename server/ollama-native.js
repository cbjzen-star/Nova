/**
 * Shared helpers for talking to a local Ollama server through its native
 * `/api/chat` endpoint.
 *
 * Why native instead of the OpenAI-compatible `/v1/chat/completions`?
 * Ollama's OpenAI-compatible endpoint has no way to set the context window
 * (`num_ctx`); since Ollama 0.40 it defaults to a small window and rejects or
 * truncates long prompts. The settings panel lives in local Ollama, not in the
 * app, so thinking models would run out of room inside their reasoning and
 * return an empty final answer. The native endpoint accepts `options.num_ctx`
 * and `think`, so both Nova's direct Ollama provider and the Nova Cloud
 * gateway use this module.
 */

/** Extra output tokens granted to hidden reasoning when `think` is on.
 *  Ollama counts thinking inside `num_predict`, so without this headroom a
 *  long chain of thought can use the whole reply budget and still emit no
 *  final answer. */
export function thinkingHeadroom(effortId) {
  const id = String(effortId || '').toLowerCase();
  if (id === 'max') return 8192;
  if (id === 'high') return 4096;
  if (id === 'medium') return 2048;
  return 0;
}

/** Pick a context window for an efficiency level. Keeps the model loaded at
 *  one size per level so chats do not trigger repeated reloads. */
export function numCtxForEffort(effortId, maxTokens = 0) {
  const base = { low: 8192, medium: 8192, high: 16384, max: 32768 };
  const bucket = base[String(effortId || '').toLowerCase()] || 8192;
  const needed = Number(maxTokens) > 0 ? Math.ceil((Number(maxTokens) + 2048) / 4096) * 4096 : 0;
  return Math.max(bucket, needed);
}

/** Local fallback context ceiling. At 32K an 8B model spills out of a typical
 *  8 GB GPU into CPU RAM and drops from ~50 tok/s to ~1 tok/s. Adaptive
 *  planning below normally picks 8K for compact local prompts and at most this
 *  ceiling for unusually large prompts; override with NORU_LOCAL_NUM_CTX. */
export function localContextCap() {
  const raw = Number(process.env.NORU_LOCAL_NUM_CTX || 16384);
  if (Number.isFinite(raw) && raw >= 2048) return Math.min(131072, Math.floor(raw));
  return 16384;
}

/** Clamp a desired context window to what the model actually supports (and to
 *  the local GPU-friendly ceiling). */
export function numCtxForModel(effortId, modelContextLength, maxTokens = 0) {
  let want = numCtxForEffort(effortId, maxTokens);
  const limit = Number(modelContextLength);
  if (Number.isFinite(limit) && limit >= 2048) want = Math.min(want, Math.floor(limit));
  want = Math.min(want, localContextCap());
  return Math.max(2048, want);
}

/** Cap local reply+reasoning output so one slow generation can't monopolize a
 *  small context window. A reasoning model that loses its train of thought
 *  could otherwise generate for a minute or more before answering. */
export const LOCAL_OUTPUT_CEILING = 2048;

/**
 * Choose the smallest GPU-friendly Ollama context that fits the fitted
 * messages, tool schemas and a useful reply budget. 8K stays fully on an 8 GB
 * GPU for 8B models (~60 tok/s here); 12K/16K are only used when the prompt
 * genuinely needs them, avoiding the 32K CPU-spill cliff.
 */
export function planOllamaContext({
  effortId = 'medium',
  modelContextLength = 0,
  messages = [],
  tools = [],
  outputCap = 0,
} = {}) {
  const modelLimit =
    Number.isFinite(Number(modelContextLength)) && Number(modelContextLength) >= 2048
      ? Math.floor(Number(modelContextLength))
      : localContextCap();
  const cap = Math.max(2048, Math.min(modelLimit, localContextCap()));
  const requestedCap = Number(outputCap) > 0 ? Math.floor(Number(outputCap)) : 0;
  const desiredOutput = requestedCap > 0 ? Math.min(requestedCap, LOCAL_OUTPUT_CEILING) : 2048;
  const toolTokens = estimateOllamaTokens([], tools);
  const sizes = [8192, 12288, 16384].filter((size) => size <= cap);
  if (!sizes.length) sizes.push(cap);
  let chosen = sizes[sizes.length - 1];
  let fitted = null;
  for (const size of sizes) {
    const messageBudget = Math.max(1024, size - desiredOutput - toolTokens - 512);
    const candidate = fitMessagesToBudget(messages, messageBudget);
    const promptTokens = estimateOllamaTokens(candidate, tools);
    chosen = size;
    fitted = candidate;
    if (promptTokens + desiredOutput + 512 <= size) break;
  }
  const promptTokens = estimateOllamaTokens(fitted, tools);
  const available = Math.max(512, chosen - promptTokens - 1024);
  // Never hand Ollama a huge num_predict just because the prompt left room:
  // the ceiling keeps worst-case local generation time bounded.
  const outputLimit = Math.max(512, Math.min(desiredOutput, available));
  return { numCtx: chosen, messages: fitted, outputLimit, promptTokens };
}

/** Extract the usable context length from an Ollama `/api/show` payload. */
export function parseContextLength(show) {
  if (!show || typeof show !== 'object') return 0;
  let best = 0;
  const info = show.model_info;
  if (info && typeof info === 'object') {
    for (const [key, value] of Object.entries(info)) {
      if (!/\.context_length$/i.test(key)) continue;
      const n = Number(value);
      if (Number.isFinite(n) && n > best) best = n;
    }
  }
  if (!best) {
    const n = Number(show?.details?.context_length ?? show?.context_length ?? 0);
    if (Number.isFinite(n) && n > 0) best = n;
  }
  return Math.floor(best);
}

/** Flat token allowance for one picture, matching the other estimators so a
 *  photo never looks like tens of thousands of tokens. */
const IMAGE_TOKEN_ESTIMATE = 1100;

function estimateMessageTokens(m) {
  let tokens = Math.ceil(16 / 3.4);
  const c = m?.content;
  if (typeof c === 'string') tokens += Math.ceil(c.length / 3.4);
  else if (Array.isArray(c)) {
    for (const part of c) {
      if (typeof part === 'string') tokens += Math.ceil(part.length / 3.4);
      else if (part?.type === 'image_url') tokens += IMAGE_TOKEN_ESTIMATE;
      else if (typeof part?.text === 'string') tokens += Math.ceil(part.text.length / 3.4);
      else tokens += Math.ceil(JSON.stringify(part ?? '').length / 3.4);
    }
  }
  if (m?.tool_calls) tokens += Math.ceil((JSON.stringify(m.tool_calls).length * 1.2) / 3.4);
  if (m?.name) tokens += Math.ceil(String(m.name).length / 3.4);
  if (Array.isArray(m?.toolCalls)) tokens += Math.ceil((JSON.stringify(m.toolCalls).length * 1.2) / 3.4);
  if (Array.isArray(m?.attachments)) tokens += m.attachments.length * IMAGE_TOKEN_ESTIMATE;
  return tokens;
}

export function estimateOllamaTokens(messages, tools) {
  let total = 8;
  for (const m of messages ?? []) total += estimateMessageTokens(m);
  if (Array.isArray(tools) && tools.length) {
    total += Math.ceil(JSON.stringify(tools).length / 3.4) + 16;
  }
  return total;
}

/**
 * Keep the system prompt and the most recent turns so the request fits in the
 * model's context window. Drops whole old turns (starting at a user message)
 * so tool calls never lose their matching tool result messages.
 */
export function fitMessagesToBudget(messages, budgetTokens) {
  const list = Array.isArray(messages) ? messages.slice() : [];
  const budget = Math.max(512, Math.floor(Number(budgetTokens) || 0));
  if (!list.length) return list;
  let sysEnd = 0;
  while (sysEnd < list.length && list[sysEnd]?.role === 'system') sysEnd++;
  const systems = list.slice(0, sysEnd);
  let rest = list.slice(sysEnd);
  const total = () =>
    systems.reduce((n, m) => n + estimateMessageTokens(m), 16) +
    rest.reduce((n, m) => n + estimateMessageTokens(m), 0);
  let guard = 0;
  while (total() > budget && rest.length > 2 && guard++ < 500) {
    // Find the start of the next user turn. Dropping through just before it
    // removes the oldest complete turn (user + assistant + tool results).
    let nextUser = -1;
    for (let i = 1; i < rest.length; i++) {
      if (rest[i]?.role === 'user') {
        nextUser = i;
        break;
      }
    }
    if (nextUser > 0) {
      rest = rest.slice(nextUser);
      continue;
    }
    // No user turn boundary left: drop one message, and never leave an orphan
    // tool result at the front.
    rest = rest.slice(1);
    while (rest.length > 2 && rest[0]?.role === 'tool') rest = rest.slice(1);
  }
  while (total() > budget && rest.length > 1 && rest[0]?.role !== 'user') {
    rest = rest.slice(1);
    while (rest.length > 1 && rest[0]?.role === 'tool') rest = rest.slice(1);
  }
  return [...systems, ...rest];
}

/** Extract plain text from an OpenAI-style `content` value. */
export function nativeContentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return content == null ? '' : String(content);
  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (typeof part?.text === 'string') return part.text;
      if (typeof part?.content === 'string') return part.content;
      return '';
    })
    .join('');
}

/** Extract raw base64 pictures from an OpenAI-style content value. */
export function nativeContentImages(content) {
  if (!Array.isArray(content)) return [];
  const out = [];
  for (const part of content) {
    if (part?.type !== 'image_url') continue;
    const url = String(part.image_url?.url ?? '');
    const data = /^data:[^;,]+;base64,(.+)$/is.exec(url);
    if (data) out.push(data[1]);
  }
  return out;
}

/** OpenAI-shaped wire messages -> Ollama native `/api/chat` messages. */
export function toOllamaMessages(messages) {
  const out = [];
  const callNames = new Map();
  for (const m of messages ?? []) {
    if (!m || typeof m !== 'object') continue;
    const role = m.role;
    if (role === 'system') {
      const content = nativeContentText(m.content);
      if (content) out.push({ role: 'system', content });
    } else if (role === 'user') {
      const msg = { role: 'user', content: nativeContentText(m.content) };
      const images = nativeContentImages(m.content);
      if (images.length) msg.images = images;
      out.push(msg);
    } else if (role === 'assistant') {
      const msg = { role: 'assistant', content: nativeContentText(m.content) || '' };
      const calls = Array.isArray(m.tool_calls) ? m.tool_calls : [];
      if (calls.length) {
        const nativeCalls = [];
        for (const c of calls) {
          const name = c?.function?.name || c?.name || '';
          if (!name) continue;
          if (c?.id) callNames.set(c.id, name);
          let args = c?.function?.arguments ?? c?.arguments ?? {};
          if (typeof args === 'string') {
            try {
              args = JSON.parse(args);
            } catch {
              args = {};
            }
          }
          if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
          nativeCalls.push({
            ...(c?.id ? { id: c.id } : {}),
            function: { name, arguments: args },
          });
        }
        if (nativeCalls.length) msg.tool_calls = nativeCalls;
      }
      out.push(msg);
    } else if (role === 'tool') {
      const msg = { role: 'tool', content: nativeContentText(m.content) };
      const name = m.tool_name || (m.tool_call_id ? callNames.get(m.tool_call_id) : '') || '';
      if (name) msg.tool_name = name;
      out.push(msg);
    } else if (role === 'assistant_tool') {
      // ignore unknown internal roles
    }
  }
  // Merge consecutive user messages (for example a live steering note or
  // protocol correction appended after the current user turn) so chat
  // templates never see an empty assistant turn between them.
  const merged = [];
  for (const m of out) {
    const prev = merged[merged.length - 1];
    if (m.role === 'user' && prev?.role === 'user') {
      prev.content = `${prev.content}\n\n${m.content}`;
      if (Array.isArray(m.images) && m.images.length) {
        prev.images = [...(prev.images || []), ...m.images];
      }
    } else {
      merged.push({ ...m });
    }
  }
  return merged;
}

/** Local reasoning distills such as DeepSeek-R1 advertise tools in Ollama but
 *  are not trained on the native tool-call template; with tool history the
 *  template can leak reasoning into the reply and repeat calls. Use a plain
 *  JSON tool protocol for them while keeping native tools for Qwen etc. */
export function usesPlainToolProtocol(model) {
  return /deepseek-r1/i.test(String(model || ''));
}

/** Native tool schemas larger than this (for example a Roblox Studio MCP
 *  catalog) cannot fit in a GPU-friendly local context. Any local model falls
 *  back to the compact plain JSON tool protocol for that request. */
export const LOCAL_TOOL_SCHEMA_TOKEN_LIMIT = 2500;

export function shouldUsePlainToolProtocol(model, tools) {
  if (!Array.isArray(tools) || !tools.length) return false;
  if (usesPlainToolProtocol(model)) return true;
  // Accept either raw OpenAI tool definitions or Ollama-normalized ones.
  const normalized = tools.map((t) => ({
    type: 'function',
    function: t?.function || t || {},
  }));
  return estimateOllamaTokens([], normalized) > LOCAL_TOOL_SCHEMA_TOKEN_LIMIT;
}

const PLAIN_TOOL_HINT = [
  '## Tool calls',
  '- Normal answers are plain text. Only output JSON when you actually need one of the listed tools.',
  '- To call a listed tool, output ONLY one JSON object and nothing else (no markdown fence): {"tool":"TOOL_NAME","args":{...}} with an exact tool name. Never invent a tool name such as reply, answer or none.',
  '- Tool paths are relative to the workspace; never prefix them with "workspace/" or the workspace folder name.',
  '- Never pretend you called a tool. Never repeat a tool call whose result you already have.',
  '- After a "[Tool result for NAME]" message, use the result and answer directly in plain text; never echo that marker.',
].join('\n');

const PLAIN_TOOL_RESULT_NOTE =
  'The original user request is above. Do not overthink or repeat reasoning. Use this tool result now. If it answers the request, reply directly to the user in one short plain-text sentence. Only output another tool JSON if you truly need more information; never repeat this tool call whose result you already have.';

/** Convert OpenAI-style tool history into plain alternating chat messages for
 *  models that cannot use Ollama's native tool-call template reliably. */
export function toOllamaPlainToolMessages(messages) {
  const base = toOllamaMessages(messages);
  const out = [];
  let pendingResults = [];
  let sawToolResult = false;
  const flushResults = () => {
    if (!pendingResults.length) return;
    out.push({
      role: 'user',
      content: `${pendingResults.join('\n\n')}\n\n${PLAIN_TOOL_RESULT_NOTE}`,
    });
    pendingResults = [];
    sawToolResult = true;
  };
  for (const m of base) {
    if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      flushResults();
      const calls = m.tool_calls.map((c) => {
        let args = c.function?.arguments ?? {};
        if (typeof args === 'string') {
          try {
            args = JSON.parse(args);
          } catch {
            args = {};
          }
        }
        if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
        return JSON.stringify({ tool: c.function?.name || c.name || '', args });
      });
      const content = [m.content, ...calls].filter(Boolean).join('\n');
      out.push({ role: 'assistant', content });
      continue;
    }
    if (m.role === 'tool') {
      const name = m.tool_name || 'tool';
      pendingResults.push(`[Tool result for ${name}]\n${m.content || '(no result)'}`);
      continue;
    }
    flushResults();
    out.push(m);
  }
  flushResults();
  // Make sure a plain-tool caller is told the JSON format even when it did not
  // use Nova's compact system prompt.
  const sysIndex = out.findIndex((m) => m.role === 'system');
  if (sysIndex >= 0) {
    if (!String(out[sysIndex].content || '').includes('"tool"')) {
      out[sysIndex] = { ...out[sysIndex], content: `${out[sysIndex].content}\n\n${PLAIN_TOOL_HINT}` };
    }
  } else if (sawToolResult) {
    out.unshift({ role: 'system', content: PLAIN_TOOL_HINT });
  }
  return out;
}

/** Keep only the fields Ollama understands from OpenAI function tools. */
export function toOllamaTools(tools) {
  if (!Array.isArray(tools)) return undefined;
  const out = [];
  for (const t of tools) {
    if (!t) continue;
    const fn = t.function || t;
    const name = fn?.name;
    if (!name) continue;
    out.push({
      type: 'function',
      function: {
        name,
        description: fn.description || '',
        parameters:
          fn.parameters && typeof fn.parameters === 'object'
            ? fn.parameters
            : { type: 'object', properties: {} },
      },
    });
  }
  return out.length ? out : undefined;
}

/** Convert one native tool call's arguments to the JSON-string form the
 *  OpenAI wire format (and Nova's agent loop) expects. */
export function nativeArgsToString(args) {
  if (typeof args === 'string') return args || '{}';
  if (args && typeof args === 'object') {
    try {
      return JSON.stringify(args);
    } catch {
      return '{}';
    }
  }
  return '{}';
}

/** Native `/api/chat` response tool calls -> OpenAI tool_calls array. */
export function nativeToolCallsToOpenAI(toolCalls, seed = Date.now()) {
  if (!Array.isArray(toolCalls)) return [];
  const out = [];
  for (const tc of toolCalls) {
    const fn = tc?.function || tc || {};
    const name = fn.name || '';
    if (!name) continue;
    out.push({
      id: tc?.id || `call_${seed}_${out.length}`,
      type: 'function',
      function: { name, arguments: nativeArgsToString(fn.arguments) },
    });
  }
  return out;
}

const PLAIN_ANSWER_KEYS = ['response', 'reply', 'answer', 'text', 'content', 'message', 'result', 'output', 'value'];

/** Strip a leading tool-result marker the model echoed from the transcript. */
export function cleanPlainAnswer(text) {
  return String(text ?? '')
    .replace(/^\s*\[Tool result for [^\]]+\]\s*/i, '')
    .trim();
}

function plainAnswerText(value) {
  if (typeof value === 'string') return cleanPlainAnswer(value);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return '';
  for (const key of PLAIN_ANSWER_KEYS) {
    const v = value[key];
    if (typeof v === 'string' && cleanPlainAnswer(v)) return cleanPlainAnswer(v);
  }
  return '';
}

/**
 * Some local reasoning models (notably DeepSeek-R1 distills served by Ollama)
 * advertise tools but answer with a JSON tool request as text instead of
 * emitting native `message.tool_calls`. Convert a JSON/fenced JSON tool request
 * into a real tool call so the agent can act on it. Invented tool names are
 * reported separately (or unwrapped when the model put the real answer in a
 * response/text field) so raw protocol JSON never reaches the chat.
 *
 * Shared by the desktop provider loop and the Nova Cloud gateway's local mode.
 */
export function parsePlainToolResponse(text, tools) {
  const offered = new Set(
    (Array.isArray(tools) ? tools : [])
      .map((tool) => tool?.function?.name ?? tool?.name)
      .filter(Boolean),
  );
  const convert = (raw) => {
    let cleaned = String(raw ?? '').trim();
    if (!cleaned) return null;
    const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(cleaned);
    if (fence) cleaned = fence[1].trim();
    if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) return null;
    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      return null;
    }
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.tool_calls)
        ? parsed.tool_calls
        : [parsed];
    const calls = [];
    const unknowns = [];
    const answers = [];
    for (const item of list) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const fn = item.function && typeof item.function === 'object' ? item.function : item;
      const hasToolKey = Object.prototype.hasOwnProperty.call(fn, 'tool');
      const hasArgsKey = ['args', 'arguments', 'parameters', 'input'].some((k) =>
        Object.prototype.hasOwnProperty.call(fn, k),
      );
      const hasFunctionName = Boolean(item.function && typeof item.function === 'object');
      const name = String(fn.tool ?? fn.name ?? fn.tool_name ?? fn.function?.name ?? '').trim();
      if (!name) continue;
      // A tool request either uses an offered tool name, the explicit `tool`
      // key, or a function/args shape. A plain JSON answer with a `name` key is
      // left alone.
      if (!hasToolKey && !hasArgsKey && !hasFunctionName && !offered.has(name)) continue;
      let args = fn.args ?? fn.arguments ?? fn.parameters ?? fn.input ?? {};
      if (typeof args === 'string') {
        try {
          args = JSON.parse(args);
        } catch {
          args = {};
        }
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) args = {};
      if (offered.has(name)) {
        calls.push({
          id: String(fn.id || `call_local_${Date.now()}_${calls.length}`),
          name,
          args: JSON.stringify(args),
        });
      } else {
        unknowns.push(name);
        const answer = plainAnswerText(args) || plainAnswerText(fn) || plainAnswerText(item);
        if (answer) answers.push(answer);
      }
    }
    if (calls.length) return { calls };
    if (unknowns.length) {
      if (answers.length === unknowns.length) return { text: cleanPlainAnswer(answers.join('\n')) };
      return { invalidTool: unknowns[0] };
    }
    return null;
  };
  const raw = String(text ?? '').trim();
  if (!raw) return { calls: [], text: raw };
  // 1. The whole reply is a JSON tool request (best case).
  const whole = convert(raw);
  if (whole) return whole;
  // 2. The model added a short preamble and put the request in a fenced block.
  const fences = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)\s*```/gi)].map((m) => m[1]);
  for (let i = fences.length - 1; i >= 0; i--) {
    const found = convert(fences[i]);
    if (found) return found;
  }
  // 3. Unfenced JSON tool request at the end of a prose preamble.
  for (let i = raw.length - 1; i >= 0; i--) {
    const ch = raw[i];
    if (ch !== '{' && ch !== '[') continue;
    const found = convert(raw.slice(i));
    if (found) return found;
  }
  return { calls: [], text: cleanPlainAnswer(raw) };
}

/** Map Ollama's done_reason to the OpenAI finish_reason vocabulary. */
export function mapFinishReason(doneReason, hasToolCalls = false) {
  if (hasToolCalls) return 'tool_calls';
  const r = String(doneReason || '').toLowerCase();
  if (r === 'length') return 'length';
  if (r === 'stop') return 'stop';
  return r || 'stop';
}
