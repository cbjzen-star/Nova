/**
 * Per-bot efficiency levels.
 *
 * Higher levels deliberately spend more tokens and effort to produce smarter
 * answers: a larger output budget, a longer history window, more tool steps,
 * optional reasoning on thinking-capable local models, and a higher hosted
 * token multiplier (applied by the Nova Cloud gateway). `medium` keeps the
 * original behaviour so existing bots and tests are unaffected.
 */
export const EFFICIENCY_LEVELS = ['low', 'medium', 'high', 'max'];
export const DEFAULT_EFFICIENCY = 'medium';

export const EFFICIENCY = {
  low: {
    id: 'low',
    label: 'Low',
    summary: 'Fast & concise',
    desc: 'Quick, concise answers. Up to 512 reply tokens, fewer tool steps, and 0.5× hosted token use.',
    tokenScale: 0.5,
    tokenLabel: '0.5×',
    maxOutputTokens: 512,
    stepScale: 0.5,
    historyTokens: 8_000,
    reasoningEffort: 'none',
    guidance: [
      '- Efficiency level LOW (fast and concise): think briefly, then give the shortest complete answer that fully solves the request.',
      '- Skip optional analysis, extra examples, and long tool chains. Use tools only when essential and call them directly with no preamble.',
    ],
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    summary: 'Balanced',
    desc: 'Balanced speed and depth. Up to 1,536 reply tokens, full tool steps, and 1× hosted token use.',
    tokenScale: 1,
    tokenLabel: '1×',
    maxOutputTokens: 1536,
    stepScale: 1,
    historyTokens: 30_000,
    reasoningEffort: 'none',
    guidance: [
      '- Efficiency level MEDIUM (balanced): think silently before replying, then answer clearly and completely with just enough detail to be useful.',
      '- Check your work once before replying. Use tools when they genuinely improve accuracy or are needed to finish the task.',
    ],
  },
  high: {
    id: 'high',
    label: 'High',
    summary: 'Deeper & smarter',
    desc: 'Thinks harder and verifies more. Up to 4,096 reply tokens, extra tool steps, and 1.5× hosted token use.',
    tokenScale: 1.5,
    tokenLabel: '1.5×',
    maxOutputTokens: 4096,
    stepScale: 1.5,
    historyTokens: 50_000,
    reasoningEffort: 'high',
    guidance: [
      '- Efficiency level HIGH (deliberate): think through the problem carefully before answering (never write your thinking in the reply), break hard problems into steps, and check edge cases and assumptions.',
      '- Use tools to verify important facts, calculations, or code when useful, then give a clear, well-structured answer with only the detail the task needs — no padding or long essays — and review it for mistakes before sending.',
    ],
  },
  max: {
    id: 'max',
    label: 'Max',
    summary: 'Slowest & smartest',
    desc: 'Maximum reasoning and rigor. Up to 8,192 reply tokens, most tool steps, and 2× hosted token use.',
    tokenScale: 2,
    tokenLabel: '2×',
    maxOutputTokens: 8192,
    stepScale: 2.5,
    historyTokens: 80_000,
    reasoningEffort: 'max',
    guidance: [
      '- Efficiency level MAX (deepest): plan carefully and reason rigorously (show only the final reply), compare alternatives, challenge your own assumptions, and test your logic.',
      '- Verify every important claim and calculation with tools or tests whenever possible, then give a precise, comprehensive answer with no padding or repetition.',
    ],
  },
};

export function cleanEfficiency(value, fallback = DEFAULT_EFFICIENCY) {
  const id = String(value ?? '').trim().toLowerCase();
  if (EFFICIENCY_LEVELS.includes(id)) return id;
  const fb = String(fallback ?? '').trim().toLowerCase();
  return EFFICIENCY_LEVELS.includes(fb) ? fb : DEFAULT_EFFICIENCY;
}

export function efficiencyDef(value) {
  return EFFICIENCY[cleanEfficiency(value)];
}

/** Public, UI-friendly view of all efficiency levels. */
export function publicEfficiencyLevels() {
  return EFFICIENCY_LEVELS.map((id) => {
    const e = EFFICIENCY[id];
    return {
      id: e.id,
      label: e.label,
      summary: e.summary,
      desc: e.desc,
      tokenScale: e.tokenScale,
      tokenLabel: e.tokenLabel,
      maxOutputTokens: e.maxOutputTokens,
    };
  });
}
