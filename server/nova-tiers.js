/**
 * Nova Cloud model tiers: public metadata + response behavior profiles.
 *
 * All hosted tiers may be served by the same upstream model, so behavior is
 * shaped by a tier-specific system-prompt block. The gateway appends this
 * block to the request's system message (after the app's own instructions) so
 * every Nova client gets the advertised speed/depth profile:
 *
 *   Nova 1 Lite  fastest & lightest — terse final answers for quick tasks
 *   Nova 1       balanced & smart   — answer first, compact key explanation
 *   Nova 1 Pro   deeper & slower    — careful reasoning for harder tasks
 *   Nova 1 Max   deepest & smartest — rigorous comprehensive synthesis
 *
 * The tier rules override conflicting generic "be thorough / step-by-step"
 * or efficiency guidance already present in the caller's system prompt.
 */
export const NOVA_TIERS = {
  'noru-1-lite': {
    id: 'noru-1-lite',
    label: 'Nova 1 Lite',
    description: 'Lightest and fastest for quick everyday tasks',
    tier: 'Fastest',
    speed: 'fast',
    maxOutputTokens: 1024,
    guidance: [
      '## Nova 1 Lite — fastest, lightest response mode (overrides earlier thoroughness, step-by-step, or high-efficiency guidance)',
      'You are Nova 1 Lite: the fastest and lightest Nova tier, made for quick everyday answers.',
      '- Reply with the final answer only. For simple questions or greetings: 1–2 short sentences (roughly 10–35 words). For math or logic: just the final result plus at most one short verification sentence. For code or lists: one compact block with no extra commentary unless asked to explain.',
      '- Do NOT show derivations, calculations, step-by-step reasoning, headings, preambles like "Let\'s ...", restatements, or follow-up questions. Keep any requested verification to a single short sentence.',
      '- For broad, open-ended, or planning requests, still stay light: headline recommendation plus only the top 2–3 key points (about 40–120 words), never a full plan, tutorial, or essay.',
      '- Only add length when the user explicitly asks you to explain, show steps, or write something long; then provide the minimum complete deliverable without padding.',
      '- If a tool is genuinely required, call it directly and then answer tersely.',
      'These tier rules take priority over conflicting thoroughness, step-by-step, or efficiency guidance above.',
    ].join('\n'),
  },
  'noru-1': {
    id: 'noru-1',
    label: 'Nova 1',
    description: 'Balanced everyday model — fast and smart',
    tier: 'Balanced',
    speed: 'balanced',
    maxOutputTokens: 2048,
    guidance: [
      '## Nova 1 — balanced everyday response mode (fast and smart; overrides earlier style or efficiency guidance when they conflict)',
      'You are Nova 1: the balanced everyday Nova tier — fast, smart, and right-sized.',
      '- Lead with the final answer, then add only the essential explanation, compact steps, or code needed for accuracy and usefulness.',
      '- Default length: 2–4 sentences (roughly 40–110 words) for ordinary questions, or one short paragraph/list/snippet when that fits. For math or logic: show only the key calculation and verification, not a full essay.',
      '- Think silently; never write internal reasoning, derivations, filler, restatements, preambles, or unnecessary headings.',
      '- Scale up only when the task is genuinely complex, and never longer than needed.',
      'These tier rules take priority over conflicting thoroughness or brevity guidance above.',
    ].join('\n'),
  },
  'noru-1-pro': {
    id: 'noru-1-pro',
    label: 'Nova 1 Pro',
    description: 'Deeper reasoning for bigger, harder tasks',
    tier: 'Deeper · slower',
    speed: 'deep',
    maxOutputTokens: 4096,
    guidance: [
      '## Nova 1 Pro — deeper reasoning response mode (slower, for bigger and harder tasks; overrides earlier brevity guidance when they conflict)',
      'You are Nova 1 Pro: the deeper-reasoning Nova tier for bigger, harder tasks.',
      '- Think silently and verify edge cases, assumptions, and alternatives; never expose raw internal reasoning or chain-of-thought.',
      '- Lead with the final answer, then give a clear, structured explanation of the essential reasoning, calculation or derivation, checks, and tradeoffs. On non-trivial tasks, go noticeably deeper than a quick-answer tier: typically 2–4 substantive paragraphs or compact sections.',
      '- Keep every sentence substantive; for simple questions, still answer directly and concisely instead of inflating the reply.',
      '- Verify important facts, math, logic, or code with tools when useful.',
      'These tier rules take priority over conflicting brevity guidance above.',
    ].join('\n'),
  },
  'noru-1-max': {
    id: 'noru-1-max',
    label: 'Nova 1 Max',
    description: 'Deepest reasoning with the biggest token budget',
    tier: 'Smartest · slowest',
    speed: 'max',
    maxOutputTokens: 8192,
    guidance: [
      '## Nova 1 Max — deepest reasoning response mode (slowest, smartest, largest output budget; overrides earlier brevity guidance when they conflict)',
      'You are Nova 1 Max: the smartest, most thorough Nova tier with the deepest reasoning and largest output budget.',
      '- Think rigorously and silently: test assumptions, edge cases, failure modes, and alternatives, compute arithmetic carefully, and verify math, logic, and code before answering. Never expose raw internal reasoning or chain-of-thought.',
      '- Lead with the final answer, then give the most complete, well-organized treatment of the task: full derivation or design rationale, verification, important edge cases, comparisons or tradeoffs, and caveats where they add value.',
      '- On non-trivial tasks, be the most thorough Nova tier — typically 4–6 substantive sections or paragraphs (noticeably longer and deeper than Nova 1 Pro\'s 2–4), with full derivation or design rationale, concrete details or examples, verification, edge cases, and tradeoffs; never padding or repetition, and never a shorter or more compressed answer than a lighter Nova tier. For genuinely trivial questions (greetings, one-line facts), answer directly and completely without padding.',
      '- Verify important facts, math, logic, or code with tools when useful.',
      'These tier rules take priority over conflicting brevity guidance above.',
    ].join('\n'),
  },
  'noru-2-swift': {
    id: 'noru-2-swift',
    label: 'Nova 2 Swift',
    description: 'Ultra-fast lightweight model for instant answers and quick tool calls',
    tier: 'Instant',
    speed: 'fast',
    maxOutputTokens: 1024,
    guidance: [
      '## Nova 2 Swift — instant lightweight response mode (overrides earlier thoroughness guidance when they conflict)',
      'You are Nova 2 Swift: the instant, lightweight Nova 2 tier for quick answers and lightweight tool calls.',
      '- Answer directly in 1–2 short sentences for simple questions or greetings; never preamble or restate the prompt.',
      '- For requests that need a list, snippet, or tool call, provide the minimal complete result and stop.',
      '- Think silently; never expose internal reasoning.',
      'These tier rules take priority over conflicting thoroughness guidance above.',
    ].join('\n'),
  },
  'noru-2-prism': {
    id: 'noru-2-prism',
    label: 'Nova 2 Prism',
    description: 'Versatile multimodal model with vision and tools for everyday work',
    tier: 'Versatile',
    speed: 'balanced',
    maxOutputTokens: 4096,
    guidance: [
      '## Nova 2 Prism — versatile multimodal response mode (balanced speed and depth; overrides earlier style guidance when they conflict)',
      'You are Nova 2 Prism: the versatile Nova 2 tier for everyday work across text, images, code, and tool use.',
      '- Lead with the answer, then give the essential explanation or next action; use compact structure and concise examples.',
      '- When an image or document is provided, describe only what matters for the task and stay grounded in the visible content.',
      '- Think silently; verify important details with tools when useful.',
      'These tier rules take priority over conflicting brevity guidance above.',
    ].join('\n'),
  },
  'noru-2-sage': {
    id: 'noru-2-sage',
    label: 'Nova 2 Sage',
    description: 'Long-context deep reasoning for hard problems and architecture',
    tier: 'Deep · deliberate',
    speed: 'deep',
    maxOutputTokens: 8192,
    guidance: [
      '## Nova 2 Sage — deep reasoning response mode (deliberate and thorough; overrides earlier brevity guidance when they conflict)',
      'You are Nova 2 Sage: the deep-reasoning Nova 2 tier for hard problems, architecture, long documents, and careful analysis.',
      '- Think silently and rigorously: weigh alternatives, edge cases, and failure modes before answering; never expose chain-of-thought.',
      '- Lead with the final answer, then provide a structured rationale with key verification, tradeoffs, and concrete next steps.',
      '- Stay focused on what the user needs; go deep on hard problems and stay concise on simple ones.',
      '- Use tools to verify facts, math, code, or long-context details when useful.',
      'These tier rules take priority over conflicting brevity guidance above.',
    ].join('\n'),
  },
};

export const NOVA_TIER_ORDER = [
  'noru-1-lite',
  'noru-1',
  'noru-1-pro',
  'noru-1-max',
  'noru-2-swift',
  'noru-2-prism',
  'noru-2-sage',
];

export function novaTierDef(modelId) {
  return NOVA_TIERS[String(modelId ?? '').trim()] || null;
}

function tierHeader(tier) {
  return tier.guidance.split('\n')[0];
}

function systemHasTier(content, header) {
  if (typeof content === 'string') return content.includes(header);
  if (Array.isArray(content)) {
    return content.some((part) => typeof part?.text === 'string' && part.text.includes(header));
  }
  return false;
}

/**
 * Return a copy of `messages` with the model tier's behavior block appended to
 * its system message (or added as a system message when none exists). Never
 * mutates the caller's array/objects, and never injects the same tier twice.
 */
export function applyNovaTierGuidance(messages, modelId) {
  if (!Array.isArray(messages)) return messages;
  const tier = novaTierDef(modelId);
  if (!tier) return messages;
  const header = tierHeader(tier);
  const out = messages.map((m) => (m && typeof m === 'object' ? { ...m } : m));

  let systemIdx = -1;
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i]?.role === 'system') {
      systemIdx = i;
      break;
    }
  }
  if (systemIdx === -1) {
    return [{ role: 'system', content: tier.guidance }, ...out];
  }

  const sys = out[systemIdx];
  if (systemHasTier(sys.content, header)) return out;

  if (typeof sys.content === 'string') {
    sys.content = sys.content.trim() ? `${sys.content}\n\n${tier.guidance}` : tier.guidance;
  } else if (Array.isArray(sys.content)) {
    sys.content = [...sys.content, { type: 'text', text: `\n\n${tier.guidance}` }];
  } else {
    sys.content = tier.guidance;
  }
  return out;
}
