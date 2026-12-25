import { getBilling } from './billing.js';
import { efficiencyDef } from './efficiency.js';

/**
 * Smart model routing (Nova Plus Pro & Nova Business).
 *
 * `smart` behaves like `auto` in that it is not pinned to a single model, but
 * instead of walking a fixed fallback chain it scores every available model
 * for each agent step: what the task needs (coding, deep reasoning, research,
 * writing or tool use), how fast the model is, how much context it can hold,
 * the bot's efficiency level and what happened on earlier steps.
 *
 * The first step of a tool task favours a fast, reliable planner/tool caller;
 * once tool results are back, the next step favours the strongest model for
 * synthesis. That is how Smart switches models mid-task. If a model fails it
 * is skipped for the rest of the run and the next-best candidate is tried.
 */

export const SMART_MODEL_ID = 'smart';
export const SMART_PLAN_IDS = ['plus', 'business'];
export const SMART_PLAN_REQUIRED_MESSAGE =
  'Smart is available on Nova Plus Pro and Nova Business. Upgrade your plan, or switch to Auto in Settings → Model.';

export function isSmartModel(model) {
  return String(model ?? '').trim().toLowerCase() === SMART_MODEL_ID;
}

/** True only for an active, valid Nova Plus Pro or Nova Business plan with Smart enabled. */
export function isSmartPlan(billing) {
  if (!billing || billing.licenseValid === false) return false;
  if (billing.plan !== 'plus' && billing.plan !== 'business') return false;
  if (Array.isArray(billing.features) && !billing.features.includes('smart_routing')) return false;
  return true;
}

/** Fresh plan check for gating settings, bots and chats. Never throws. */
export async function checkSmartAccess(cfg) {
  let billing = null;
  try {
    billing = await getBilling(cfg);
  } catch {
    billing = null;
  }
  const allowed = isSmartPlan(billing);
  return {
    allowed,
    plan: billing?.plan || 'free',
    message: allowed ? '' : SMART_PLAN_REQUIRED_MESSAGE,
  };
}

const AXES = ['coding', 'reasoning', 'writing', 'research', 'tools', 'speed'];
const FAST_PROVIDERS = new Set(['groq', 'cerebras']);

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const round = (n, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

function profile(partial) {
  const base = {
    label: '',
    smarts: 60,
    speed: 60,
    coding: 60,
    reasoning: 60,
    writing: 60,
    research: 60,
    tools: 60,
    context: 64_000,
    tier: 1,
    strengths: ['general chat'],
    weaknesses: ['specialist tasks'],
    ...partial,
  };
  for (const axis of AXES) base[axis] = clamp(Number(base[axis]) || 0, 0, 100);
  base.smarts = clamp(Number(base.smarts) || 0, 0, 100);
  base.context = Math.max(4_000, Number(base.context) || 64_000);
  base.tier = clamp(Number(base.tier) || 0, 0, 3);
  return base;
}

/* ------------------------------------------------------------------ */
/* Model profiles — strengths & weaknesses by model family             */
/* ------------------------------------------------------------------ */

const NORU_PROFILES = {
  'noru-1-lite': profile({
    label: 'Nova 1 Lite',
    smarts: 42,
    speed: 95,
    coding: 34,
    reasoning: 34,
    writing: 48,
    research: 54,
    tools: 46,
    context: 32_000,
    tier: 0,
    strengths: ['quick replies', 'simple lookups', 'light rewrites'],
    weaknesses: ['deep reasoning', 'large code changes', 'long tool chains'],
  }),
  'noru-1': profile({
    label: 'Nova 1',
    smarts: 68,
    speed: 76,
    coding: 66,
    reasoning: 64,
    writing: 72,
    research: 72,
    tools: 72,
    context: 64_000,
    tier: 1,
    strengths: ['everyday chat', 'balanced tool use', 'writing'],
    weaknesses: ['hard math & architecture', 'very large coding tasks'],
  }),
  'noru-1-pro': profile({
    label: 'Nova 1 Pro',
    smarts: 88,
    speed: 46,
    coding: 87,
    reasoning: 89,
    writing: 82,
    research: 84,
    tools: 86,
    context: 128_000,
    tier: 2,
    strengths: ['coding & debugging', 'multi-step tools', 'planning'],
    weaknesses: ['slower than Nova 1', 'deepest reasoning left to Max'],
  }),
  'noru-1-max': profile({
    label: 'Nova 1 Max',
    smarts: 97,
    speed: 24,
    coding: 93,
    reasoning: 98,
    writing: 86,
    research: 90,
    tools: 90,
    context: 160_000,
    tier: 3,
    strengths: ['deepest reasoning', 'architecture', 'hard debugging', 'final synthesis'],
    weaknesses: ['slowest', 'overkill for quick chat'],
  }),
  'noru-2-swift': profile({
    label: 'Nova 2 Swift',
    smarts: 58,
    speed: 98,
    coding: 52,
    reasoning: 46,
    writing: 56,
    research: 56,
    tools: 54,
    context: 128_000,
    tier: 1,
    strengths: ['instant replies', 'quick tool calls', 'light rewrites'],
    weaknesses: ['deep reasoning', 'large code changes'],
  }),
  'noru-2-prism': profile({
    label: 'Nova 2 Prism',
    smarts: 76,
    speed: 78,
    coding: 72,
    reasoning: 70,
    writing: 78,
    research: 78,
    tools: 76,
    context: 260_000,
    tier: 2,
    strengths: ['vision & screenshots', 'balanced tool use', 'everyday writing'],
    weaknesses: ['deepest reasoning left to Sage', 'very large refactors'],
  }),
  'noru-2-sage': profile({
    label: 'Nova 2 Sage',
    smarts: 94,
    speed: 36,
    coding: 88,
    reasoning: 95,
    writing: 82,
    research: 90,
    tools: 86,
    context: 1_000_000,
    tier: 3,
    strengths: ['deep reasoning', 'long-context analysis', 'architecture', 'hard debugging'],
    weaknesses: ['slower than Swift/Prism', 'overkill for quick chat'],
  }),
};

/** Local Ollama models that appear as Nova 4.x tiers in the app. */
const LOCAL_NOVA_PROFILES = {
  'llama3.2:3b': profile({
    label: 'Nova 4',
    smarts: 34,
    speed: 88,
    coding: 26,
    reasoning: 28,
    writing: 40,
    research: 42,
    tools: 32,
    context: 32_000,
    tier: 0,
    strengths: ['fast local chat'],
    weaknesses: ['coding', 'deep reasoning', 'tool reliability'],
  }),
  'gemma:latest': profile({
    label: 'Nova 4.2',
    smarts: 58,
    speed: 70,
    coding: 42,
    reasoning: 48,
    writing: 68,
    research: 52,
    tools: 50,
    context: 32_000,
    tier: 1,
    strengths: ['warm local writing', 'summaries'],
    weaknesses: ['coding', 'complex tools'],
  }),
  'gemma4:12b': profile({
    label: 'Nova 4.4',
    smarts: 76,
    speed: 52,
    coding: 66,
    reasoning: 72,
    writing: 80,
    research: 70,
    tools: 64,
    context: 64_000,
    tier: 2,
    strengths: ['deep local writing', 'analysis'],
    weaknesses: ['slower than smaller local models', 'long tool chains'],
  }),
  'qwen3.8:27b': profile({
    label: 'Nova 4.5',
    smarts: 86,
    speed: 32,
    coding: 86,
    reasoning: 84,
    writing: 78,
    research: 78,
    tools: 80,
    context: 128_000,
    tier: 3,
    strengths: ['heavyweight local coding', 'big tasks'],
    weaknesses: ['slow on most machines'],
  }),
  'qwen4:latest': profile({
    label: 'Nova 4.6',
    smarts: 94,
    speed: 20,
    coding: 92,
    reasoning: 94,
    writing: 86,
    research: 86,
    tools: 86,
    context: 128_000,
    tier: 3,
    strengths: ['hardest local reasoning', 'coding'],
    weaknesses: ['slowest local model'],
  }),
};

const CLAUDE_OPUS = {
  label: 'Claude Opus',
  smarts: 97,
  speed: 32,
  coding: 94,
  reasoning: 96,
  writing: 93,
  research: 88,
  tools: 94,
  context: 200_000,
  tier: 3,
  strengths: ['hardest coding', 'deep reasoning', 'complex tool use', 'polished writing'],
  weaknesses: ['slower', 'higher cost on your own key'],
};
const CLAUDE_SONNET = {
  label: 'Claude Sonnet',
  smarts: 90,
  speed: 60,
  coding: 93,
  reasoning: 87,
  writing: 90,
  research: 86,
  tools: 93,
  context: 200_000,
  tier: 2,
  strengths: ['coding', 'tool use', 'long-form writing'],
  weaknesses: ['deepest math trails Opus', 'slower than Haiku'],
};
const CLAUDE_HAIKU = {
  label: 'Claude Haiku',
  smarts: 70,
  speed: 91,
  coding: 70,
  reasoning: 62,
  writing: 75,
  research: 72,
  tools: 80,
  context: 200_000,
  tier: 1,
  strengths: ['fast high-quality chat', 'quick tool calls', 'large context'],
  weaknesses: ['hard reasoning', 'large refactors'],
};

const BYOK_RULES = [
  {
    test: /claude.*opus|opus.*claude/,
    ...CLAUDE_OPUS,
  },
  {
    test: /claude.*sonnet|sonnet.*claude/,
    ...CLAUDE_SONNET,
  },
  {
    test: /claude.*haiku|haiku.*claude/,
    ...CLAUDE_HAIKU,
  },
  {
    test: /(?:^|[/:])o[134](?:-|$)|gpt-5/,
    label: 'OpenAI reasoning',
    smarts: 95,
    speed: 34,
    coding: 93,
    reasoning: 97,
    writing: 80,
    research: 82,
    tools: 86,
    context: 200_000,
    tier: 3,
    strengths: ['hard math & logic', 'complex coding'],
    weaknesses: ['slow', 'less conversational'],
  },
  {
    test: /gpt-4o-mini|gpt-4\.1-mini|gpt-4\.1-nano|gpt-4-turbo-mini/,
    label: 'GPT-4o mini',
    smarts: 65,
    speed: 90,
    coding: 62,
    reasoning: 58,
    writing: 74,
    research: 70,
    tools: 78,
    context: 128_000,
    tier: 1,
    strengths: ['fast everyday help', 'reliable tool calls'],
    weaknesses: ['deep reasoning', 'large refactors'],
  },
  {
    test: /gpt-4\.1|gpt-4o|gpt-4-turbo|(?:^|[/:])gpt-4(?:-|$)/,
    label: 'GPT-4 class',
    smarts: 86,
    speed: 62,
    coding: 86,
    reasoning: 80,
    writing: 88,
    research: 82,
    tools: 88,
    context: 128_000,
    tier: 2,
    strengths: ['coding', 'writing', 'tool use'],
    weaknesses: ['frontier reasoning is slower on o-series'],
  },
  {
    test: /gemini.*pro/,
    label: 'Gemini Pro',
    smarts: 89,
    speed: 52,
    coding: 84,
    reasoning: 89,
    writing: 82,
    research: 92,
    tools: 82,
    context: 1_000_000,
    tier: 3,
    strengths: ['huge context', 'research', 'reasoning'],
    weaknesses: ['slower than Flash', 'tool loops can be less precise'],
  },
  {
    test: /gemini-2\.5-flash/,
    label: 'Gemini 2.5 Flash',
    smarts: 78,
    speed: 88,
    coding: 72,
    reasoning: 74,
    writing: 74,
    research: 80,
    tools: 80,
    context: 1_000_000,
    tier: 2,
    strengths: ['fast long-context research', 'balanced quality'],
    weaknesses: ['hardest reasoning', 'large multi-file refactors'],
  },
  {
    test: /gemini.*flash|gemini-1\.5/,
    label: 'Gemini Flash',
    smarts: 64,
    speed: 94,
    coding: 58,
    reasoning: 54,
    writing: 68,
    research: 72,
    tools: 70,
    context: 1_000_000,
    tier: 1,
    strengths: ['very fast replies', 'long-context lookups'],
    weaknesses: ['deep reasoning', 'hard coding'],
  },
  {
    test: /deepseek.*(r1|reasoner)/,
    label: 'DeepSeek R1',
    smarts: 92,
    speed: 32,
    coding: 88,
    reasoning: 96,
    writing: 78,
    research: 76,
    tools: 66,
    context: 64_000,
    tier: 3,
    strengths: ['step-by-step math & reasoning', 'algorithmic coding'],
    weaknesses: ['slow', 'weaker tool calling'],
  },
  {
    test: /deepseek.*(coder|chat|v3)/,
    label: 'DeepSeek',
    smarts: 83,
    speed: 74,
    coding: 88,
    reasoning: 78,
    writing: 76,
    research: 72,
    tools: 80,
    context: 64_000,
    tier: 2,
    strengths: ['coding', 'fast reasoning'],
    weaknesses: ['writing polish', 'research depth'],
  },
  {
    test: /kimi-k2|kimi.*k2/,
    label: 'Kimi K2',
    smarts: 88,
    speed: 50,
    coding: 84,
    reasoning: 86,
    writing: 82,
    research: 82,
    tools: 84,
    context: 128_000,
    tier: 3,
    strengths: ['agentic coding', 'reasoning'],
    weaknesses: ['slower than small models'],
  },
  {
    test: /qwen.*72b|qwen-2\.5-72b/,
    label: 'Qwen 72B',
    smarts: 78,
    speed: 58,
    coding: 76,
    reasoning: 78,
    writing: 76,
    research: 74,
    tools: 70,
    context: 128_000,
    tier: 2,
    strengths: ['open-model reasoning', 'multilingual help'],
    weaknesses: ['tool reliability', 'slower'],
  },
  {
    test: /qwen-?3|qwen3|qwq/,
    label: 'Qwen 3',
    smarts: 78,
    speed: 80,
    coding: 78,
    reasoning: 80,
    writing: 68,
    research: 68,
    tools: 74,
    context: 64_000,
    tier: 2,
    strengths: ['reasoning & coding', 'fast open model'],
    weaknesses: ['creative writing', 'tool reliability'],
  },
  {
    test: /llama-?3\.?[13].*70b|llama.*70b/,
    label: 'Llama 70B',
    smarts: 76,
    speed: 76,
    coding: 74,
    reasoning: 72,
    writing: 76,
    research: 74,
    tools: 72,
    context: 128_000,
    tier: 2,
    strengths: ['strong open model', 'fast on Groq/Cerebras'],
    weaknesses: ['below frontier reasoning', 'tool loops'],
  },
  {
    test: /llama-?3.*8b|llama3.*8b/,
    label: 'Llama 8B',
    smarts: 52,
    speed: 92,
    coding: 48,
    reasoning: 46,
    writing: 58,
    research: 52,
    tools: 50,
    context: 128_000,
    tier: 1,
    strengths: ['very fast replies'],
    weaknesses: ['reasoning', 'coding', 'tool reliability'],
  },
  {
    test: /devstral/,
    label: 'Devstral',
    smarts: 80,
    speed: 82,
    coding: 86,
    reasoning: 74,
    writing: 64,
    research: 64,
    tools: 82,
    context: 128_000,
    tier: 2,
    strengths: ['coding agents', 'tool use'],
    weaknesses: ['long-form writing', 'deep theory'],
  },
  {
    test: /mistral-large/,
    label: 'Mistral Large',
    smarts: 84,
    speed: 56,
    coding: 78,
    reasoning: 82,
    writing: 84,
    research: 80,
    tools: 78,
    context: 128_000,
    tier: 2,
    strengths: ['multilingual writing', 'balanced reasoning'],
    weaknesses: ['slower', 'coding agents'],
  },
  {
    test: /mistral-(?:small|nemo)|open-mistral|mixtral/,
    label: 'Mistral',
    smarts: 66,
    speed: 90,
    coding: 62,
    reasoning: 60,
    writing: 68,
    research: 66,
    tools: 66,
    context: 128_000,
    tier: 1,
    strengths: ['fast chat', 'lightweight tasks'],
    weaknesses: ['hard reasoning', 'large coding tasks'],
  },
];

function paramBillions(label) {
  const m = /(\d+(?:\.\d+)?)\s*b\b/i.exec(String(label ?? ''));
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function localProfile(providerId, model) {
  const lower = String(model ?? '').toLowerCase();
  if (LOCAL_NOVA_PROFILES[lower]) return { ...LOCAL_NOVA_PROFILES[lower] };
  // Match alias names without a tag too (e.g. qwen4, deepseek-r1).
  const base = lower.split(':')[0];
  for (const [id, p] of Object.entries(LOCAL_NOVA_PROFILES)) {
    if (base === id.split(':')[0]) return { ...p };
  }
  const sizeB = paramBillions(model);
  const thinking = /r1|reason|think|qwq/i.test(lower);
  const coder = /coder|code|devstral/i.test(lower);
  const math = /math/i.test(lower);
  if (sizeB == null) {
    return profile({
      label: model,
      smarts: 48,
      speed: 58,
      coding: coder ? 62 : 42,
      reasoning: thinking || math ? 62 : 40,
      writing: 46,
      research: 44,
      tools: 40,
      context: 32_000,
      tier: 1,
      strengths: ['local privacy'],
      weaknesses: ['reasoning', 'tool use', 'consistency'],
    });
  }
  const smarts = clamp(30 + sizeB * 4.2 + (thinking ? 6 : 0), 28, 88);
  const speed = clamp(88 - sizeB * 2.3, 20, 88);
  return profile({
    label: model,
    smarts,
    speed,
    coding: clamp(smarts + (coder ? 10 : -4), 20, 92),
    reasoning: clamp(smarts + (thinking ? 8 : math ? 5 : -2), 20, 94),
    writing: clamp(smarts + 4, 20, 88),
    research: clamp(smarts - 2, 20, 86),
    tools: clamp(smarts - 8 + (coder ? 8 : 0), 18, 82),
    context: sizeB >= 14 ? 64_000 : 32_000,
    tier: sizeB < 3.5 ? 0 : sizeB < 9 ? 1 : sizeB < 20 ? 2 : 3,
    strengths: [thinking ? 'local step-by-step reasoning' : coder ? 'local coding' : 'local privacy'],
    weaknesses: [speed < 35 ? 'slow on most machines' : 'below frontier quality', 'weaker tool use'],
  });
}

const profileCache = new Map();

/** Routing profile (strengths, weaknesses, speed, context) for any model. */
export function modelProfile(providerId, model) {
  const pid = String(providerId ?? '').trim().toLowerCase();
  const raw = String(model ?? '').trim();
  const key = `${pid}:${raw.toLowerCase()}`;
  const cached = profileCache.get(key);
  if (cached) return cached;

  let out = null;
  const lower = raw.toLowerCase();
  if (pid === 'noru') {
    out = NORU_PROFILES[lower] ? { ...NORU_PROFILES[lower] } : null;
  }
  if (!out && pid === 'ollama') {
    out = localProfile(pid, raw);
  }
  if (!out) {
    for (const rule of BYOK_RULES) {
      if (rule.test.test(lower)) {
        const { test, ...rest } = rule;
        out = profile({ ...rest, label: rule.label || raw });
        break;
      }
    }
  }
  if (!out) {
    if (pid === 'noru') {
      out = profile({
        label: raw,
        smarts: 66,
        speed: 64,
        coding: 64,
        reasoning: 64,
        writing: 68,
        research: 68,
        tools: 68,
        context: 64_000,
        tier: 1,
        strengths: ['Nova Cloud hosted model'],
        weaknesses: ['unknown tier'],
      });
    } else {
      out = profile({
        label: raw,
        smarts: 62,
        speed: FAST_PROVIDERS.has(pid) ? 92 : 64,
        coding: 60,
        reasoning: 60,
        writing: 62,
        research: 58,
        tools: 58,
        context: 64_000,
        tier: 1,
        strengths: ['general chat'],
        weaknesses: ['specialist tasks'],
      });
    }
  }
  // Groq and Cerebras serve open models with very low latency.
  if (FAST_PROVIDERS.has(pid) && pid !== 'noru') {
    out = { ...out, speed: Math.min(99, out.speed + 18) };
  }
  profileCache.set(key, out);
  return out;
}

/* ------------------------------------------------------------------ */
/* Task inspection                                                     */
/* ------------------------------------------------------------------ */

const CODE_RE =
  /\b(code|coding|program|script|function|method|class|bug|debug|fix(?:ing)?|error|exception|stack\s?trace|typescript|javascript|python|node(?:\.js)?|react|html|css|sql|regex|refactor|compile|build|npm|git|repo(?:sitory)?|commit|pull\s?request|api|backend|frontend|component|endpoint|unit\s?tests?|tests?|test\s?suite|implement|algorithm|data\s?structure|files?|workspace|folder|directory|shell|terminal|powershell|bash|cmd|lint|deploy)\b|(?:^|\s)[\w./-]+\.(?:js|mjs|cjs|ts|tsx|jsx|py|json|html|css|scss|md|txt|csv|yml|yaml|sh|bat|ps1|java|cpp|c|rs|go|rb|php|sql|xml|lua)\b/i;

const REASON_RE =
  /\b(reason(?:ing)?|think|prove|derive|solve|calculate|math(?:ematics)?|equation|logic|puzzle|analy[sz]e|analysis|architecture|design|strategy|plan|roadmap|compare|trade-?offs?|root\s?cause|why\s+does|explain\s+(?:how|why)|step[- ]by[- ]step|deep\s?dive|complex|hard|tricky|optimi[sz]e|theorem|statistics|probability|algorithm|evaluate|decide|decision)\b/i;

const RESEARCH_RE =
  /\b(research|look\s?up|search(?:\s+the\s+web|\s+online)?|google|find\s+out|find\s+information|sources?|cite|citations?|latest|news|current\s+events?|investigate|fact[- ]?check|verify|browse|website|web\s?page|url|https?:\/\/|wikipedia|weather|forecast)\b/i;

const WRITING_RE =
  /\b(write|draft|rewrite|reword|proofread|edit|polish|email|letter|essay|article|blog|story|poem|song|lyrics|copy|tagline|summary|summari[sz]e|outline|title|headline|caption|message|reply|respond|announcement|post|newsletter|script|speech|cover\s+letter|resume)\b/i;

const CONNECTOR_RE =
  /\b(email|e-?mail|inbox|gmail|calendar|events?|sheets?|spreadsheet|docs?|notion|issues?|pull\s?request|github|gitlab|slack|channel|discord|telegram|stripe|payments?|customers?|figma|canva|miro|todoist|asana|linear|jira|atlassian|deploy(?:ments?)?|vercel|sentry|supabase|cloudflare|drive|onedrive|dropbox|hubspot|zoom|meeting|spotify|schedule|book|unread|remind)\b/i;

const QUICK_RE =
  /^(?:hi|hello|hey|yo|sup|thanks?|thank\s+you|thx|ok(?:ay)?|cool|nice|great|got\s+it|yes|no|sure|bye|good\s+(?:morning|afternoon|evening|night)|how\s+are\s+you|what'?s\s+up|who\s+are\s+you|what\s+can\s+you\s+do)\b[\s!,.?]*$/i;

const WORKSPACE_TOOLS = ['read_file', 'write_file', 'edit_file', 'list_dir', 'shell'];
const WEB_TOOLS = ['fetch_url', 'web_read_url', 'wiki_search', 'wiki_summary', 'weather_current', 'weather_forecast'];
const CONNECTOR_TOOLS = ['use_app'];

const KIND_WEIGHTS = {
  quick: { coding: 0.06, reasoning: 0.08, writing: 0.14, research: 0.05, tools: 0.11, speed: 0.56 },
  coding: { coding: 0.38, reasoning: 0.24, writing: 0.04, research: 0.04, tools: 0.22, speed: 0.08 },
  reasoning: { coding: 0.1, reasoning: 0.52, writing: 0.15, research: 0.07, tools: 0.1, speed: 0.06 },
  research: { coding: 0.04, reasoning: 0.12, writing: 0.18, research: 0.36, tools: 0.22, speed: 0.08 },
  writing: { coding: 0.04, reasoning: 0.18, writing: 0.48, research: 0.14, tools: 0.06, speed: 0.1 },
  tools: { coding: 0.14, reasoning: 0.15, writing: 0.08, research: 0.15, tools: 0.42, speed: 0.06 },
  general: { coding: 0.1, reasoning: 0.22, writing: 0.24, research: 0.18, tools: 0.14, speed: 0.12 },
};

const TASK_LABELS = {
  quick: 'quick reply',
  coding: 'coding task',
  reasoning: 'reasoning task',
  research: 'research task',
  writing: 'writing task',
  tools: 'tool/app task',
  general: 'general task',
};

function toolNamesOf(tools) {
  const out = new Set();
  for (const t of tools || []) {
    const name = typeof t === 'string' ? t : t?.function?.name ?? t?.name ?? '';
    if (name) out.add(String(name));
  }
  return out;
}

function countMatches(text, re) {
  const m = text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`));
  return m ? m.length : 0;
}

/**
 * Inspect the user's task (and the tools offered for it) to work out which
 * model strengths matter most. Pure and deterministic for easy testing.
 */
export function classifyTask({ text = '', tools = [] } = {}) {
  const raw = String(text ?? '').trim();
  const lower = raw.toLowerCase();
  const names = toolNamesOf(tools);
  const has = (list) => list.some((n) => names.has(n));
  const workspace = has(WORKSPACE_TOOLS);
  const web = has(WEB_TOOLS);
  const app = has(CONNECTOR_TOOLS);

  const scores = { general: 1 };
  const add = (kind, n) => {
    scores[kind] = (scores[kind] || 0) + n;
  };

  const codeHits = countMatches(lower, CODE_RE);
  const reasonHits = countMatches(lower, REASON_RE);
  const researchHits = countMatches(lower, RESEARCH_RE);
  const writingHits = countMatches(lower, WRITING_RE);
  const connectorHits = countMatches(lower, CONNECTOR_RE);

  if (workspace) add('coding', 2.8);
  if (codeHits) add('coding', 2.5 + Math.min(1.2, (codeHits - 1) * 0.3));
  if (web) add('research', 2.4);
  if (researchHits) add('research', 2.3 + Math.min(1.0, (researchHits - 1) * 0.25));
  if (app) add('tools', 3.2);
  if (connectorHits) add('tools', 1.8 + Math.min(0.8, (connectorHits - 1) * 0.2));
  if (reasonHits) add('reasoning', 2.1 + Math.min(1.0, (reasonHits - 1) * 0.25));
  if (writingHits) add('writing', 2.1 + Math.min(0.9, (writingHits - 1) * 0.25));
  if (QUICK_RE.test(raw) || (raw.length <= 24 && /^(hi|hello|hey|thanks|thank you|ok|okay|yes|no|cool|nice|great|bye)[\s!,.?]*$/i.test(raw))) {
    add('quick', 5);
  }

  const priority = ['tools', 'coding', 'research', 'reasoning', 'writing', 'general', 'quick'];
  let kind = 'general';
  let best = -1;
  for (const k of priority) {
    const v = scores[k] ?? 0;
    if (v > best) {
      best = v;
      kind = k;
    }
  }
  // A greeting or thanks with no task signals above general should stay quick.
  if (kind === 'general' && (scores.quick ?? 0) > (scores.general ?? 0)) kind = 'quick';
  // Explicit quick greeting shouldn't lose to a stray keyword unless another
  // category has a genuinely strong signal.
  if ((scores.quick ?? 0) >= 5 && best <= 2.2) kind = 'quick';

  const words = raw ? raw.split(/\s+/).length : 0;
  const sentences = raw ? raw.split(/[.!?]+(?:\s+|$)/).filter((s) => s.trim()).length : 0;
  let complexity = 0;
  if (words > 35) complexity += 0.15;
  if (words > 120) complexity += 0.2;
  if (words > 300) complexity += 0.15;
  if (sentences > 2) complexity += 0.12;
  if (
    /\b(step[- ]by[- ]step|thorough|detailed|deep|complex|architecture|production|entire|full|comprehensive|refactor|debug|root\s?cause|prove|derive|compare|trade-?offs?|plan|optimize|optimi[sz]e)\b/i.test(
      raw,
    )
  ) {
    complexity += 0.28;
  }
  if (['coding', 'reasoning', 'research', 'tools'].includes(kind) && raw.length > 20) complexity += 0.12;
  if (kind === 'quick') complexity = 0;
  complexity = round(clamp(complexity, 0, 1), 2);

  return {
    kind,
    label: TASK_LABELS[kind] || kind,
    scores: Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, round(v, 2)])),
    complexity,
    flags: {
      hasTools: names.size > 0,
      workspace,
      web,
      app,
      toolCount: names.size,
    },
  };
}

/** Turn a task profile + step phase + bot efficiency into axis weights. */
export function weightsForStep(task, { step = 0, efficiency = 'medium', toolErrors = 0 } = {}) {
  // Greetings, thanks and quick acknowledgements should be answered right
  // away. Never apply efficiency or step adjustments here: a Max/High bot
  // asking "hello" should not pay for a slow reasoning model or extra depth.
  if (task?.kind === 'quick') {
    const quick = { coding: 0.02, reasoning: 0.03, writing: 0.07, research: 0.03, tools: 0.08, speed: 0.77 };
    const sum = AXES.reduce((s, a) => s + quick[a], 0) || 1;
    const out = {};
    for (const a of AXES) out[a] = round(quick[a] / sum, 4);
    return out;
  }
  const w = { ...(KIND_WEIGHTS[task?.kind] || KIND_WEIGHTS.general) };
  const flags = task?.flags || {};
  const complexity = Number(task?.complexity) || 0;

  if (step > 0) {
    // Tool results are back: shift from fast planning/acting to the strongest
    // model for synthesis, debugging or writing.
    w.speed *= 0.38;
    w.reasoning *= 1.18;
    w.coding *= 1.14;
    w.writing *= 1.12;
    w.research *= 1.12;
    w.tools *= 0.92;
    if (toolErrors > 0) {
      w.reasoning += 0.1;
      w.tools += 0.06;
      w.speed *= 0.55;
    }
  } else {
    if (flags.hasTools && task?.kind !== 'quick') {
      // First step with tools: a responsive, reliable tool caller gets the
      // planning / first action; synthesis happens after the tool result.
      w.speed = w.speed * 1.2 + 0.12;
      w.tools = w.tools * 1.16 + 0.02;
    }
    if (complexity > 0.55) {
      w.speed *= 0.86;
      w.reasoning *= 1.08;
      w.coding *= 1.04;
    }
  }

  const eff = efficiencyDef(efficiency).id;
  if (eff === 'low') {
    w.speed *= 1.55;
    w.reasoning *= 0.9;
    w.coding *= 0.92;
  } else if (eff === 'high') {
    w.speed *= 0.72;
    w.reasoning *= 1.12;
    w.coding *= 1.08;
    w.tools *= 1.05;
  } else if (eff === 'max') {
    w.speed *= 0.42;
    w.reasoning *= 1.18;
    w.coding *= 1.1;
    w.tools *= 1.06;
    w.research *= 1.06;
  }

  const sum = AXES.reduce((s, a) => s + (w[a] || 0), 0) || 1;
  const out = {};
  for (const a of AXES) out[a] = round((w[a] || 0) / sum, 4);
  return out;
}

const AXIS_LABELS = {
  coding: 'coding',
  reasoning: 'deep reasoning',
  writing: 'writing',
  research: 'research',
  tools: 'tool use',
  speed: 'speed',
};

/**
 * Rank pool candidates for one agent step. Returns candidates sorted best
 * first, each with its profile, weighted score and a human-readable reason.
 */
export function rankSmartCandidates({
  pool = [],
  task = null,
  text = '',
  tools = [],
  step = 0,
  contextTokens = 0,
  efficiency = 'medium',
  toolErrors = 0,
  failed = new Set(),
  previous = null,
  phase = null,
} = {}) {
  const classified = task || classifyTask({ text, tools });
  const eff = efficiencyDef(efficiency).id;
  const weights = weightsForStep(classified, { step, efficiency: eff, toolErrors });
  const failedSet = failed instanceof Set ? failed : new Set(failed || []);
  const entries = (pool || [])
    .map((p, index) => {
      const providerId = p.providerId;
      const model = p.model;
      return {
        providerId,
        model,
        key: `${providerId}:${model}`,
        profile: p.profile || modelProfile(providerId, model),
        order: index,
      };
    })
    .filter((e) => e.providerId && e.model && !failedSet.has(e.key));

  if (!entries.length) return [];

  const hasHosted = entries.some((e) => e.providerId === 'noru');
  let considered = entries;
  if (Number(contextTokens) > 0) {
    const fits = entries.filter((e) => contextTokens <= e.profile.context * 0.94);
    if (fits.length) considered = fits;
    else considered = [...entries].sort((a, b) => b.profile.context - a.profile.context);
  }

  const resolvedPhase = phase || (step > 0 ? 'synthesize' : classified.flags?.hasTools && classified.kind !== 'quick' ? 'plan' : 'direct');
  const ranked = considered.map((e) => {
    const p = e.profile;
    let weighted = 0;
    for (const axis of AXES) weighted += (weights[axis] || 0) * (Number(p[axis]) || 0);
    let bonus = 0;
    if (e.providerId === 'noru') bonus += 2;
    // Raw local models duplicate the built-in hosted aliases; keep them as a
    // fallback rather than racing the same weights twice.
    if (hasHosted && e.providerId === 'ollama') bonus -= 7;
    // Quick chat stays on the fastest model at every efficiency level; the
    // tier preference only applies to real tasks that benefit from depth.
    if (classified.kind !== 'quick' && (e.providerId === 'noru' || e.providerId === 'ollama')) {
      const tier = Number(p.tier) || 0;
      if (eff === 'low') bonus -= Math.max(0, tier - 1) * 2.2;
      else if (eff === 'high') bonus += tier * 0.5;
      else if (eff === 'max') bonus += tier * 1.8;
    }
    const score = round(weighted + bonus, 2);
    let topAxis = 'reasoning';
    let topValue = -1;
    for (const axis of AXES) {
      const contribution = (weights[axis] || 0) * (Number(p[axis]) || 0);
      if (contribution > topValue) {
        topValue = contribution;
        topAxis = axis;
      }
    }
    const phaseNote =
      resolvedPhase === 'synthesize'
        ? toolErrors > 0
          ? 'recovering after a tool error'
          : 'synthesis after tool results'
        : resolvedPhase === 'plan'
          ? 'planning & tool use'
          : 'direct answer';
    const weakness = p.weaknesses?.[0] ? `; watch: ${p.weaknesses[0]}` : '';
    const reason = `${p.label || e.model} — ${AXIS_LABELS[topAxis] || topAxis} ${round(p[topAxis], 0)} for ${classified.label} (${phaseNote})${weakness}`;
    return { ...e, weights, weighted: round(weighted, 2), bonus, score, phase: resolvedPhase, topAxis, reason };
  });

  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      b.profile.smarts - a.profile.smarts ||
      b.profile.speed - a.profile.speed ||
      a.order - b.order,
  );
  return ranked;
}

/** Stateful helper used by the agent loop. */
export function createSmartRouter({ pool = [], text = '', tools = [], efficiency = 'medium', bot = null } = {}) {
  const task = classifyTask({ text, tools });
  const failed = new Set();
  let previous = null;
  let phase = 'plan';

  return {
    task,
    botId: bot?.id ?? null,
    get previous() {
      return previous;
    },
    get phase() {
      return phase;
    },
    get failed() {
      return failed;
    },
    rank({ step = 0, contextTokens = 0, toolErrors = 0 } = {}) {
      phase = step > 0 ? 'synthesize' : task.flags?.hasTools && task.kind !== 'quick' ? 'plan' : 'direct';
      return rankSmartCandidates({
        pool,
        task,
        step,
        contextTokens,
        efficiency,
        toolErrors,
        failed,
        previous,
        phase,
      });
    },
    noteSuccess(providerId, model) {
      previous = { providerId, model, key: `${providerId}:${model}` };
    },
    noteFailure(providerId, model) {
      failed.add(`${providerId}:${model}`);
    },
  };
}
