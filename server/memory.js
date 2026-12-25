/**
 * Long-term bot memory helpers.
 *
 * A bot's memory is a plain newline list in `bot.memory` (mirrored to
 * `MEMORY.md` in its workspace) and is shown to the model under "## Memory".
 * Besides the `remember` tool, clear self-disclosures in user messages
 * ("my name is…", "I prefer…", "remember that…") are captured automatically
 * so bots remember things reliably even when the model forgets to call the
 * tool or the user never says "remember".
 */
import fs from 'node:fs';
import path from 'node:path';

const FACT_PREFIX = /^-\s*\(\d{4}-\d{2}-\d{2}\)\s*/;
export const MAX_MEMORY_FACTS = 200;
export const MAX_FACT_LENGTH = 400;
const MAX_FACTS_PER_MESSAGE = 4;

/** Lowercase alphanumerics only, for comparing facts. */
export function normalizeFact(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Facts stored in bot.memory without their "- (date)" prefixes. */
export function memoryLines(bot) {
  return String(bot?.memory ?? '')
    .split('\n')
    .map((line) => line.replace(FACT_PREFIX, '').trim())
    .filter(Boolean);
}

/**
 * Append a durable fact to bot.memory unless an equivalent fact is already
 * known. Keeps the newest MAX_MEMORY_FACTS entries. Returns
 * `{ added, text, line?, reason? }`; never throws.
 */
export function rememberFact(bot, rawText, { date = new Date() } = {}) {
  if (!bot || typeof bot !== 'object') return { added: false, reason: 'no bot', text: '' };
  let text = String(rawText ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[-*•]\s*/, '');
  if (!text) return { added: false, reason: 'empty', text: '' };
  if (text.length > MAX_FACT_LENGTH) {
    text = text.slice(0, MAX_FACT_LENGTH);
    const cut = text.lastIndexOf(' ');
    if (cut > MAX_FACT_LENGTH * 0.6) text = text.slice(0, cut);
    text = text.trim();
  }
  const norm = normalizeFact(text);
  if (!norm) return { added: false, reason: 'empty', text: '' };
  const known = memoryLines(bot);
  const dup = known.some((line) => {
    const n = normalizeFact(line);
    if (!n) return false;
    if (n === norm) return true;
    // Already covered by a longer memory (e.g. existing fact mentions it).
    if (n.includes(norm) && norm.length >= 6) return true;
    // New fact repeats an existing one with a little extra detail.
    if (norm.includes(n) && n.length >= 12) return true;
    return false;
  });
  if (dup) return { added: false, reason: 'duplicate', text };
  const stamp = date.toISOString().slice(0, 10);
  const line = `- (${stamp}) ${text}`;
  const lines = String(bot.memory || '')
    .split('\n')
    .filter((l) => l.trim());
  lines.push(line);
  bot.memory = (lines.length > MAX_MEMORY_FACTS ? lines.slice(lines.length - MAX_MEMORY_FACTS) : lines).join('\n');
  return { added: true, text, line };
}

/** Structured view of stored facts for the memory manager UI/API. */
export function memoryFacts(bot) {
  const lines = String(bot?.memory ?? '')
    .split('\n')
    .filter((l) => l.trim());
  return lines.map((raw, index) => ({ index, text: raw.replace(FACT_PREFIX, '').trim(), raw }));
}

/** Remove a single stored fact by its index in memoryFacts(bot). */
export function forgetFact(bot, index) {
  if (!bot) return false;
  const lines = String(bot.memory ?? '')
    .split('\n')
    .filter((l) => l.trim());
  const i = Number(index);
  if (!Number.isInteger(i) || i < 0 || i >= lines.length) return false;
  lines.splice(i, 1);
  bot.memory = lines.join('\n');
  return true;
}

/** Forget every stored fact for a bot. */
export function clearMemory(bot) {
  if (!bot) return false;
  bot.memory = '';
  return true;
}

/** Mirror bot.memory into `MEMORY.md` inside the bot's workspace. */
export function writeMemoryFile(workspace, bot) {
  if (!workspace || !bot) return;
  try {
    fs.mkdirSync(workspace, { recursive: true });
    fs.writeFileSync(path.join(workspace, 'MEMORY.md'), `# Memory\n\n${bot.memory || ''}\n`, 'utf8');
  } catch {
    /* read-only workspaces keep memory in state.json */
  }
}

/* ------------------------------------------------------------------ */
/* Automatic fact extraction from a user message                       */
/* ------------------------------------------------------------------ */

// "Remember that X", "don't forget X", "save this: X", "note that X", …
const REMEMBER_COMMAND =
  /^(?:please\s+)?(?:(?:remember|note)\b|save\s+(?:this|that)\b|keep\s+(?:in\s+mind|this\s+in\s+mind)\b|don'?t\s+forget\b|do\s+not\s+forget\b|make\s+a\s+note\b)(?:\s+(?:this|that|down))?[\s:,-]*(?:that\s+)?/i;

// High-confidence durable self-disclosures. Deliberately conservative so
// small talk does not fill memory with noise; the model still has the
// `remember` tool for anything else worth keeping.
const DURABLE_PATTERNS = [
  /\bmy\s+name(?:'s|\s+is)\b/i,
  /\b(?:you\s+can\s+)?call\s+me\b/i,
  /\b(?:my|our)\s+(?:wife|husband|partner|girlfriend|boyfriend|fianc[eé]e?|son|daughter|child|children|kids?|baby|mom|mother|mum|dad|father|parents?|brother|sister|siblings?|family|best\s+friend|friend|boss|manager|doctor|therapist|dog|cat|pet|birthday|anniversary|time\s?zone|email|phone(?:\s+number)?|address|job|company|team|school|college|university|major|hobby|allerg(?:y|ies))\b/i,
  /\bmy\s+favou?rite\b/i,
  /\bi(?:'m| am)\s+(?:allergic\s+to|based\s+in|from|originally\s+from|living\s+in|married|engaged|retired|vegetarian|vegan|left-?handed|a\s+(?:[\w-]+\s+){0,2}(?:parent|mom|mother|dad|father|teacher|doctor|nurse|engineer|designer|developer|programmer|student|founder|writer|artist|musician|freelancer|veteran|researcher|scientist|lawyer|accountant|consultant|manager|photographer|chef|athlete|coach))\b/i,
  /\bi\s+(?:live|work|study|grew\s+up|moved|relocated)\s+(?:in|at|for|as|to|near|from)\b/i,
  /\bi\s+(?:prefer|love|like|enjoy|hate|dislike|avoid|can'?t\s+stand|don'?t\s+like|do\s+not\s+like)\b/i,
  /\bi\s+(?:always|never|usually|normally)\b/i,
  /\bi(?:'m| am)\s+(?:learning|working\s+on|building|planning|training\s+for|studying)\b/i,
  /\bi\s+(?:don'?t|do\s+not)\s+(?:eat|drink|use)\b/i,
  /\bi\s+have\s+(?:a|an|one|two|three|four|five|\d+)\s+(?:kids?|children|sons?|daughters?|dogs?|cats?|pets?|sisters?|brothers?|allerg(?:y|ies))\b/i,
  /\bfrom\s+now\s+on\b/i,
];

// "I like it", "I love that idea", "I like how you…" are passing reactions.
const TRIVIAL_PREFERENCE =
  /\bi\s+(?:prefer|love|like|enjoy|hate|dislike|avoid|can'?t\s+stand|don'?t\s+like|do\s+not\s+like)\s+(?:it|that|this|these|those|you|your|him|her|them|here|there|when|how|what|the\s+(?:idea|thought|sound|look|way|fact|news))\b/i;
const TRIVIAL_TO =
  /\bi\s+(?:love|like|enjoy|hate|dislike)\s+to\s+(?:think|say|hear|see)\b/i;
const TRIVIAL_WORKING =
  /\bi(?:'m| am)\s+(?:working\s+on|building|planning|learning|studying)\s+(?:it|that|this|these|those|them|something|anything|stuff)\b/i;
const TRANSIENT_PREF =
  /\bi\s+(?:always|never|usually|normally)\s+(?:thought|wanted|knew|said|heard|saw|felt|wondered|forget|remember)\b/i;

function splitSentences(text) {
  return String(text ?? '')
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter(Boolean);
}

function cleanFact(s) {
  return String(s ?? '')
    .replace(/^[\s,;:–—-]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
}

/**
 * Pull durable facts out of a user message. Handles explicit "remember…"
 * commands (always kept, minus the command words) and clear self-disclosures
 * (name, family/pets, location, work, allergies/diet, preferences, "from now
 * on…"). Returns plain fact sentences in order (at most `max`).
 */
export function autoMemoryFacts(text, { max = MAX_FACTS_PER_MESSAGE } = {}) {
  const source = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (!source) return [];
  const out = [];
  const seen = new Set();
  const push = (raw) => {
    const fact = cleanFact(raw);
    if (fact.length < 4 || fact.length > 320) return;
    if (/\?\s*$/.test(fact)) return;
    const norm = normalizeFact(fact);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    out.push(fact);
  };
  for (const rawSentence of splitSentences(source)) {
    const sentence = cleanFact(rawSentence);
    if (!sentence) continue;
    const cmd = REMEMBER_COMMAND.exec(sentence);
    if (cmd) {
      const rest = cleanFact(sentence.slice(cmd[0].length));
      // "remember to…", "remember when…", "remember what…" are reminders or
      // recall questions, not durable facts.
      if (rest && !/^(?:when|what|how|who|where|why|if|whether|to|about)\b/i.test(rest) && !/\?\s*$/.test(rest)) {
        push(rest);
      }
      continue;
    }
    // "remember when…?" / "do you remember…" are recall questions.
    if (/^(?:(?:do|did|can|could|would|will)\s+you\s+)?remember\b/i.test(sentence)) continue;
    if (/\?\s*$/.test(sentence)) continue;
    if (
      TRIVIAL_PREFERENCE.test(sentence) ||
      TRIVIAL_TO.test(sentence) ||
      TRIVIAL_WORKING.test(sentence) ||
      TRANSIENT_PREF.test(sentence)
    ) {
      continue;
    }
    if (!DURABLE_PATTERNS.some((re) => re.test(sentence))) continue;
    push(sentence);
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}
