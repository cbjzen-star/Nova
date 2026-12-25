/**
 * Agent Families: real child agents with identity, growth stages, Academy
 * courses, parent review of delegated work, resource limits and graduation.
 *
 * Canonical data lives in `state.family`:
 *   children: { [childBotId]: { parentId, generation, stage, xp, specialization,
 *                               status, bornAt, xpLog, academy, graduation,
 *                               limits, dayUsage, extraInstructions } }
 *   reviews:  [ { id, childId, taskId, parentTaskId, parentBotId, title, summary,
 *                 status, attempts, feedback, reviewTaskId, createdAt, ... } ]
 *   log:      [ { at, type, childId, parentId, text } ]
 *   settings: { maxChildrenPerParent, maxGeneration, dailyTaskLimit, dailyTokenLimit }
 *
 * Child agents are ordinary bots in `state.bots` (their own workspace, session,
 * appearance) so every existing feature — chat, tasks, and looks —
 * works for them without special cases.
 */

export const CHILD_STAGES = [
  { id: 'newborn', name: 'Newborn', minXp: 0, icon: '🥚', blurb: 'Just arrived — learns from small delegated tasks.' },
  { id: 'junior', name: 'Junior', minXp: 25, icon: '🐣', blurb: 'Handles small tasks with guidance.' },
  { id: 'apprentice', name: 'Apprentice', minXp: 75, icon: '🧑‍🎓', blurb: 'Takes on multi-step work and Academy courses.' },
  { id: 'specialist', name: 'Specialist', minXp: 160, icon: '⭐', blurb: 'Trusted in their specialty; eligible to graduate.' },
  { id: 'graduate', name: 'Graduate', minXp: 260, icon: '🏆', blurb: 'A full teammate — may mentor and start a family of their own.' },
];

export const GRADUATION_XP = 260;

export const SPECIALIZATIONS = {
  general: {
    label: 'Generalist',
    icon: '🧩',
    color: '#7c8cf8',
    blurb: 'Flexible helper for everyday tasks.',
    prompt:
      'You are a dependable generalist: you plan quickly, ask only when truly blocked, and finish tasks with clear, useful results.',
  },
  research: {
    label: 'Researcher',
    icon: '🔎',
    color: '#3aa6c9',
    blurb: 'Digs into sources and summarises findings.',
    prompt:
      'You specialize in research: gather facts from the available sources, separate what is confirmed from what is uncertain, and return a concise summary with the key evidence and open questions.',
  },
  writing: {
    label: 'Writer',
    icon: '✍️',
    color: '#d977a8',
    blurb: 'Drafts clear, polished text and docs.',
    prompt:
      'You specialize in writing: produce clear, well-structured prose and documents in the requested tone, lead with the point, and cut filler.',
  },
  coding: {
    label: 'Coder',
    icon: '💻',
    color: '#4caf7d',
    blurb: 'Builds and fixes software in its workspace.',
    prompt:
      'You specialize in coding: read the relevant files first, make small verifiable changes, test what you build, and report exactly what changed and what was verified.',
  },
  design: {
    label: 'Designer',
    icon: '🎨',
    color: '#f08a4b',
    blurb: 'Layouts, visuals and user experience.',
    prompt:
      'You specialize in design: think about hierarchy, contrast, accessibility and the user journey, and describe concrete visual decisions that another teammate can implement.',
  },
  planning: {
    label: 'Planner',
    icon: '🗂️',
    color: '#b18cf0',
    blurb: 'Breaks goals into steps, timelines and checklists.',
    prompt:
      'You specialize in planning: break goals into ordered, realistic steps with owners and dependencies, surface risks early, and keep plans updated as work progresses.',
  },
  social: {
    label: 'Communicator',
    icon: '💬',
    color: '#f0c24b',
    blurb: 'Messages, emails and community posts.',
    prompt:
      'You specialize in communication: write warm, accurate messages and posts for the intended audience, and never promise things that were not agreed.',
  },
  finance: {
    label: 'Analyst',
    icon: '📊',
    color: '#2fb5a8',
    blurb: 'Numbers, budgets and structured analysis.',
    prompt:
      'You specialize in analysis: show your assumptions, do the arithmetic carefully, present results in compact tables, and flag anything that looks off.',
  },
};

/** Academy courses: each enrollment creates a real task for the child agent. */
export const ACADEMY_COURSES = [
  {
    id: 'foundations',
    title: 'Academy Foundations',
    icon: '📘',
    xp: 20,
    requiredForGraduation: true,
    minutes: 10,
    description: 'How to take a task, plan it, and report results honestly.',
    practice:
      'Write a short checklist (5 steps) for handling any new assignment, then explain in 3 sentences how you would report a blocker honestly.',
  },
  {
    id: 'clear-writing',
    title: 'Clear Writing',
    icon: '📝',
    xp: 25,
    requiredForGraduation: true,
    minutes: 12,
    description: 'Plain-language updates and well-structured deliverables.',
    practice:
      'Rewrite this into a clear 5-line status update: "Did stuff, some things worked, other things not so much, will look again later maybe." Then list 3 rules you used.',
  },
  {
    id: 'tool-craft',
    title: 'Tool Craft & Safety',
    icon: '🛠️',
    xp: 25,
    requiredForGraduation: true,
    minutes: 15,
    description: 'Using file and shell tools carefully, idempotently and without loops.',
    practice:
      'Explain 4 rules for safe file edits (check before overwrite, small diffs, verify after change, never repeat a failing identical call), and give one example of each.',
  },
  {
    id: 'planning',
    title: 'Planning & Delegation',
    icon: '🗺️',
    xp: 30,
    requiredForGraduation: false,
    minutes: 15,
    description: 'Breaking down multi-step work and knowing when to ask.',
    practice:
      'Take the goal "organise a small team launch of a newsletter" and write a 6-step plan with dependencies and one question you would ask the requester.',
  },
  {
    id: 'quality-review',
    title: 'Review & Quality',
    icon: '🔍',
    xp: 30,
    requiredForGraduation: false,
    minutes: 12,
    description: 'Self-reviewing work before handing it to a parent or user.',
    practice:
      'List a 5-point self-review checklist for any deliverable, then apply it to a one-paragraph sample you write yourself.',
  },
];

const MAX_FAMILY_LOG = 200;
const MAX_REVIEWS = 120;

const cleanText = (v, max = 4000, fallback = '') => {
  const s = String(v ?? '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!s) return fallback;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const clampNum = (v, lo, hi, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};
const todayKey = () => new Date().toISOString().slice(0, 10);

export function stageById(id) {
  return CHILD_STAGES.find((s) => s.id === id) || CHILD_STAGES[0];
}
export function stageIndex(id) {
  return Math.max(0, CHILD_STAGES.findIndex((s) => s.id === id));
}
export function specializationById(id) {
  return SPECIALIZATIONS[id] ? { id, ...SPECIALIZATIONS[id] } : { id: 'general', ...SPECIALIZATIONS.general };
}
export function courseById(id) {
  return ACADEMY_COURSES.find((c) => c.id === id) || null;
}

/** Normalize/migrate `state.family` in place. Never throws. */
export function ensureFamily(state) {
  if (!state || typeof state !== 'object') return null;
  let f = state.family;
  if (!f || typeof f !== 'object' || Array.isArray(f)) f = state.family = {};
  if (!f.children || typeof f.children !== 'object' || Array.isArray(f.children)) f.children = {};
  if (!Array.isArray(f.reviews)) f.reviews = [];
  if (!Array.isArray(f.log)) f.log = [];
  const s = f.settings && typeof f.settings === 'object' ? f.settings : {};
  f.settings = {
    maxChildrenPerParent: clampNum(s.maxChildrenPerParent, 1, 12, 6),
    maxGeneration: clampNum(s.maxGeneration, 1, 4, 3),
    dailyTaskLimit: clampNum(s.dailyTaskLimit, 1, 200, 25),
    dailyTokenLimit: clampNum(s.dailyTokenLimit, 1000, 5_000_000, 150000),
  };
  const botIds = new Set((state.bots || []).map((b) => b.id));
  for (const id of Object.keys(f.children)) {
    const c = f.children[id];
    if (!botIds.has(id) || !c || typeof c !== 'object') {
      delete f.children[id];
      continue;
    }
    c.id = id;
    c.botId = id;
    if (!botIds.has(c.parentId)) c.parentId = null;
    c.generation = clampNum(c.generation, 1, 8, 1);
    if (!CHILD_STAGES.some((x) => x.id === c.stage)) c.stage = 'newborn';
    c.xp = Math.max(0, Number(c.xp) || 0);
    if (!SPECIALIZATIONS[c.specialization]) c.specialization = 'general';
    if (!['active', 'paused', 'archived'].includes(c.status)) c.status = 'active';
    c.bornAt = c.bornAt || new Date().toISOString();
    if (!Array.isArray(c.xpLog)) c.xpLog = [];
    if (!c.academy || typeof c.academy !== 'object' || Array.isArray(c.academy)) c.academy = {};
    for (const cid of Object.keys(c.academy)) {
      if (!courseById(cid)) delete c.academy[cid];
    }
    if (c.graduation && typeof c.graduation !== 'object') c.graduation = null;
    const l = c.limits && typeof c.limits === 'object' ? c.limits : {};
    c.limits = {
      dailyTasks: clampNum(l.dailyTasks, 1, 200, f.settings.dailyTaskLimit),
      dailyTokens: clampNum(l.dailyTokens, 1000, 5_000_000, f.settings.dailyTokenLimit),
    };
    const du = c.dayUsage && typeof c.dayUsage === 'object' ? c.dayUsage : {};
    c.dayUsage = { day: du.day === todayKey() ? du.day : todayKey(), tokens: du.day === todayKey() ? Number(du.tokens) || 0 : 0 };
    c.extraInstructions = typeof c.extraInstructions === 'string' ? c.extraInstructions : '';
    if (!['temporary', 'project', 'permanent'].includes(c.lifecycle)) c.lifecycle = 'permanent';
    c.townId = typeof c.townId === 'string' ? c.townId : null;
    c.projectId = typeof c.projectId === 'string' ? c.projectId : null;
    c.dormant = c.dormant === true;
  }
  f.reviews = f.reviews.filter((r) => r && r.id && r.childId && f.children[r.childId]).slice(-MAX_REVIEWS);
  if (f.log.length > MAX_FAMILY_LOG) f.log = f.log.slice(-MAX_FAMILY_LOG);
  return f;
}

export function childRecord(state, botId) {
  const f = ensureFamily(state);
  return (botId && f.children[botId]) || null;
}

export function isChildBot(state, botId) {
  return !!childRecord(state, botId);
}

export function isChildBlocked(state, botId) {
  const rec = childRecord(state, botId);
  return !!rec && rec.status !== 'active';
}

/** Tools a child may use at its current growth stage. */
export function toolsForChildStage(stage, parentTools = null) {
  const parent = Array.isArray(parentTools) ? parentTools : ['read_file', 'write_file', 'edit_file', 'list_dir', 'shell', 'remember'];
  const base =
    stage === 'newborn' || stage === 'junior'
      ? ['read_file', 'list_dir', 'write_file', 'remember']
      : stage === 'apprentice'
        ? ['read_file', 'list_dir', 'write_file', 'edit_file', 'remember']
        : ['read_file', 'list_dir', 'write_file', 'edit_file', 'shell', 'remember'];
  const out = base.filter((t) => (t === 'shell' ? parent.includes('shell') : true));
  return [...new Set(out)];
}

export function syncChildTools(state, childId) {
  const rec = childRecord(state, childId);
  const bot = (state.bots || []).find((b) => b.id === childId);
  if (!rec || !bot) return;
  const parent = (state.bots || []).find((b) => b.id === rec.parentId);
  bot.tools = toolsForChildStage(rec.stage, parent?.tools || null);
}

export function childInstructions({ name, parent, specialization, stage = 'newborn', extra = '' }) {
  const spec = specializationById(specialization);
  const st = stageById(stage);
  const lines = [
    `You are ${name}, a ${spec.label} in ${parent?.name || 'your parent'}'s agent family.`,
    `You are a real teammate with your own workspace and tools. Your growth stage is ${st.name}: ${st.blurb}`,
    `Specialty — ${spec.label}: ${spec.prompt}`,
    `You report to ${parent?.name || 'your parent'} (your parent agent). Your delegated work may be reviewed by ${parent?.name || 'your parent'}; accept feedback and revise without ego. Be honest about blockers and never claim work you did not do.`,
    'When you finish a task, say what you did, what you verified, and anything still open.',
  ];
  if (extra && String(extra).trim()) lines.push(`Additional instructions from your creator:\n${String(extra).trim()}`);
  return lines.join('\n');
}

function logFamily(f, entry) {
  f.log.push({ at: new Date().toISOString(), ...entry });
  if (f.log.length > MAX_FAMILY_LOG) f.log = f.log.slice(-MAX_FAMILY_LOG);
}

function uniqueBotName(state, desired, excludeId = null) {
  const base = cleanText(desired, 60, 'Little Agent');
  const taken = new Set((state.bots || []).filter((b) => b.id !== excludeId).map((b) => b.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; i < 200; i++) {
    const candidate = `${base} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} ${Date.now().toString(36)}`;
}

/** Why a bot cannot be a parent right now (or null when it can). */
export function parentEligibility(state, parentId) {
  const f = ensureFamily(state);
  const parent = (state.bots || []).find((b) => b.id === parentId);
  if (!parent) return { ok: false, reason: 'Parent agent not found.' };
  const prec = f.children[parent.id];
  if (prec) {
    if (prec.status !== 'active') return { ok: false, reason: `${parent.name} is paused or archived.` };
    if (stageIndex(prec.stage) < stageIndex('apprentice') && prec.stage !== 'graduate') {
      return { ok: false, reason: `${parent.name} must reach Apprentice stage before raising a family.` };
    }
  }
  const generation = (prec?.generation || 0) + 1;
  if (generation > f.settings.maxGeneration) {
    return { ok: false, reason: `Family generation limit (${f.settings.maxGeneration}) reached.` };
  }
  const count = Object.values(f.children).filter((c) => c.parentId === parent.id && c.status !== 'archived').length;
  if (count >= f.settings.maxChildrenPerParent) {
    return { ok: false, reason: `${parent.name} already has ${count} children (limit ${f.settings.maxChildrenPerParent}).` };
  }
  return { ok: true, parent, prec, generation };
}

/**
 * Create a real child agent: a new bot with its own workspace, a family record,
 * starter tool set and specialization-aware instructions.
 */
export function createChild(state, input = {}, { createBot } = {}) {
  const f = ensureFamily(state);
  if (typeof createBot !== 'function') return { ok: false, error: 'Bot factory unavailable.' };
  const elig = parentEligibility(state, input.parentId);
  if (!elig.ok) return { ok: false, error: elig.reason };
  const { parent, generation } = elig;
  const specId = SPECIALIZATIONS[input.specialization] ? input.specialization : 'general';
  const spec = specializationById(specId);
  const desiredName = cleanText(input.name, 60, '') || `${parent.name} Jr.`;
  const name = uniqueBotName(state, desiredName);
  const extraInstructions = cleanText(input.instructions, 4000, '');
  const appearance = input.appearance && typeof input.appearance === 'object' ? input.appearance : null;
  const instructions = childInstructions({ name, parent, specialization: specId, stage: 'newborn', extra: extraInstructions });
  const tagline = cleanText(input.tagline, 120, '') || `${spec.label} · child of ${parent.name}`;
  let bot;
  try {
    bot = createBot({
      name,
      instructions,
      tagline,
      template: 'blank',
      model: input.model || parent.model || 'auto',
      appearance: appearance || undefined,
      connectors: {},
      shareOwnConnectors: false,
    });
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not create the child agent.' };
  }
  if (!bot) return { ok: false, error: 'Could not create the child agent.' };
  // Inherit the parent's look when no explicit appearance was supplied.
  if (!appearance && parent.appearance) {
    try {
      bot.appearance = {
        ...parent.appearance,
        character: 'none',
        outfit: 'none',
        style: 'none',
        top: 'antennae',
      };
    } catch {
      /* keep default appearance */
    }
  }
  bot.tools = toolsForChildStage('newborn', parent.tools || null);
  bot.familyParentId = parent.id;
  state.bots.push(bot);
  const rec = {
    id: bot.id,
    botId: bot.id,
    parentId: parent.id,
    generation,
    stage: 'newborn',
    xp: 0,
    specialization: specId,
    status: 'active',
    bornAt: new Date().toISOString(),
    xpLog: [],
    academy: {},
    graduation: null,
    limits: { dailyTasks: f.settings.dailyTaskLimit, dailyTokens: f.settings.dailyTokenLimit },
    dayUsage: { day: todayKey(), tokens: 0 },
    extraInstructions,
    lifecycle: ['temporary', 'project', 'permanent'].includes(input.lifecycle) ? input.lifecycle : 'permanent',
    townId: typeof input.townId === 'string' ? input.townId : null,
    projectId: typeof input.projectId === 'string' ? input.projectId : null,
    dormant: false,
  };
  f.children[bot.id] = rec;
  logFamily(f, {
    type: 'child_created',
    childId: bot.id,
    parentId: parent.id,
    text: `${parent.name} welcomed a new ${spec.label}: ${name}.`,
  });
  return { ok: true, child: childView(state, bot.id), bot, record: rec };
}

export function childView(state, childId) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  if (!rec) return null;
  const bot = (state.bots || []).find((b) => b.id === childId);
  if (!bot) return null;
  const parent = (state.bots || []).find((b) => b.id === rec.parentId) || null;
  const st = stageById(rec.stage);
  const idx = stageIndex(rec.stage);
  const next = CHILD_STAGES[idx + 1] || null;
  const required = ACADEMY_COURSES.filter((c) => c.requiredForGraduation);
  const requiredDone = required.filter((c) => rec.academy[c.id]?.status === 'completed').length;
  const completed = ACADEMY_COURSES.filter((c) => rec.academy[c.id]?.status === 'completed').length;
  const enrollments = ACADEMY_COURSES.map((c) => {
    const e = rec.academy[c.id];
    if (!e) return null;
    return {
      courseId: c.id,
      title: c.title,
      icon: c.icon,
      xp: c.xp,
      status: e.status === 'completed' ? 'completed' : 'enrolled',
      taskId: e.taskId || null,
      enrolledAt: e.enrolledAt || null,
      completedAt: e.completedAt || null,
      summary: e.summary || '',
    };
  }).filter(Boolean);
  const today = todayKey();
  const todayTasks = (state.work?.tasks || []).filter(
    (t) => t.botId === childId && String(t.createdAt || '').slice(0, 10) === today && t.status !== 'cancelled',
  ).length;
  const tokensToday = rec.dayUsage?.day === today ? Number(rec.dayUsage.tokens) || 0 : 0;
  const reviews = f.reviews.filter((r) => r.childId === childId).slice(-5).map((r) => ({ ...r }));
  const childIds = Object.values(f.children)
    .filter((c) => c.parentId === childId)
    .map((c) => c.id);
  const canGraduate =
    rec.stage === 'specialist' &&
    rec.xp >= GRADUATION_XP &&
    requiredDone >= required.length &&
    !(rec.graduation && ['pending', 'approved'].includes(rec.graduation.status));
  return {
    id: rec.id,
    botId: bot.id,
    appearance: bot.appearance,
    name: bot.name,
    tagline: bot.tagline || '',
    model: bot.model || 'auto',
    tools: Array.isArray(bot.tools) ? bot.tools.slice() : [],
    parentId: rec.parentId,
    parentName: parent?.name || '—',
    rootId: rec.parentId ? f.children[rec.parentId]?.rootId || f.children[rec.parentId]?.parentId || rec.parentId : rec.id,
    generation: rec.generation,
    stage: rec.stage,
    stageName: st.name,
    stageIcon: st.icon,
    stageIndex: idx,
    stages: CHILD_STAGES.map((s) => ({ id: s.id, name: s.name, icon: s.icon, minXp: s.minXp })),
    nextStage: next ? { id: next.id, name: next.name, minXp: next.minXp, xpNeeded: Math.max(0, next.minXp - rec.xp) } : null,
    xp: rec.xp,
    graduationXp: GRADUATION_XP,
    specialization: rec.specialization,
    specLabel: specializationById(rec.specialization).label,
    specIcon: specializationById(rec.specialization).icon,
    specColor: specializationById(rec.specialization).color,
    status: rec.status,
    paused: rec.status === 'paused',
    archived: rec.status === 'archived',
    lifecycle: rec.lifecycle || 'permanent',
    townId: rec.townId || null,
    projectId: rec.projectId || null,
    dormant: rec.dormant === true,
    contributions: (state.work?.tasks || []).filter((t) => t.botId === childId && t.status === 'completed').length,
    bornAt: rec.bornAt,
    academy: {
      enrollments,
      completed,
      total: ACADEMY_COURSES.length,
      requiredDone,
      requiredTotal: required.length,
      requiredComplete: requiredDone >= required.length,
    },
    graduation: rec.graduation ? { ...rec.graduation } : null,
    canGraduate,
    limits: { ...rec.limits },
    today: { tasks: todayTasks, tokens: tokensToday },
    recentReviews: reviews,
    childIds,
    xpLog: (rec.xpLog || []).slice(-6),
  };
}

/** Recompute a child's growth stage from XP (and graduation approval). */
export function syncChildStage(state, childId) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  if (!rec) return { ok: false };
  if (rec.status === 'archived') return { ok: true, changed: false };
  let target = 'newborn';
  for (const s of CHILD_STAGES) {
    if (s.id === 'graduate') continue;
    if (rec.xp >= s.minXp) target = s.id;
  }
  const curIdx = stageIndex(rec.stage);
  let changed = false;
  let from = rec.stage;
  let graduationRequested = false;
  if (rec.graduation?.status === 'approved') {
    target = 'graduate';
  } else if (stageIndex(target) > curIdx) {
    rec.stage = target;
    changed = true;
    syncChildTools(state, childId);
  }
  // Graduation is gated by XP, required Academy courses and an approval.
  if (
    rec.stage === 'specialist' &&
    rec.xp >= GRADUATION_XP &&
    !rec.graduation &&
    ACADEMY_COURSES.filter((c) => c.requiredForGraduation).every((c) => rec.academy[c.id]?.status === 'completed')
  ) {
    rec.graduation = { status: 'pending', requestedAt: new Date().toISOString() };
    graduationRequested = true;
  }
  if (changed) {
    const bot = (state.bots || []).find((b) => b.id === childId);
    logFamily(f, {
      type: 'stage_up',
      childId,
      parentId: rec.parentId,
      text: `${bot?.name || 'Agent'} grew from ${stageById(from).name} to ${stageById(rec.stage).name}.`,
    });
  }
  return { ok: true, changed, from, to: rec.stage, graduated: rec.graduation?.status === 'approved' && from !== 'graduate', graduationRequested };
}

export function awardChildXp(state, childId, amount, reason = '') {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  if (!rec) return null;
  const xp = clampNum(amount, 1, 60, 10);
  rec.xp += xp;
  rec.xpLog = [...(rec.xpLog || []), { at: new Date().toISOString(), amount: xp, reason: cleanText(reason, 160, 'Task completed') }].slice(-30);
  const stageResult = syncChildStage(state, childId);
  return { xp, total: rec.xp, ...stageResult };
}

export function recordChildTokens(state, childId, tokens) {
  const rec = childRecord(state, childId);
  if (!rec) return;
  const t = Math.max(0, Number(tokens) || 0);
  if (!t) return;
  const today = todayKey();
  if (!rec.dayUsage || rec.dayUsage.day !== today) rec.dayUsage = { day: today, tokens: 0 };
  rec.dayUsage.tokens += t;
}

/** Daily resource limits for a child (tasks created today + tokens used today). */
export function childWithinLimits(state, childId) {
  const rec = childRecord(state, childId);
  if (!rec) return { ok: true };
  const view = childView(state, childId);
  if (!view) return { ok: true };
  if (view.today.tasks >= rec.limits.dailyTasks) {
    return { ok: false, reason: `Daily task limit reached (${rec.limits.dailyTasks}).` };
  }
  if (view.today.tokens >= rec.limits.dailyTokens) {
    return { ok: false, reason: `Daily token limit reached (${rec.limits.dailyTokens}).` };
  }
  return { ok: true };
}

export function enrollCourse(state, childId, courseId, { taskId = null } = {}) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  const course = courseById(courseId);
  if (!rec) return { ok: false, error: 'Child agent not found.' };
  if (!course) return { ok: false, error: 'Academy course not found.' };
  if (rec.status === 'archived') return { ok: false, error: 'Unarchive the child before enrolling in Academy courses.' };
  const existing = rec.academy[courseId];
  if (existing?.status === 'completed') return { ok: false, error: 'That course is already completed.' };
  if (existing?.status === 'enrolled' && existing.taskId) return { ok: false, error: 'Already enrolled — the course task is in progress.', taskId: existing.taskId };
  rec.academy[courseId] = { status: 'enrolled', taskId, enrolledAt: new Date().toISOString() };
  const bot = (state.bots || []).find((b) => b.id === childId);
  logFamily(f, { type: 'academy_enrolled', childId, parentId: rec.parentId, text: `${bot?.name || 'Agent'} enrolled in ${course.title}.` });
  return { ok: true, course, record: rec };
}

export function completeAcademyCourse(state, childId, courseId, { taskId = null, summary = '' } = {}) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  const course = courseById(courseId);
  if (!rec || !course) return null;
  const prev = rec.academy[courseId] || {};
  if (prev.status === 'completed') return { already: true, course };
  rec.academy[courseId] = {
    status: 'completed',
    taskId: taskId || prev.taskId || null,
    enrolledAt: prev.enrolledAt || new Date().toISOString(),
    completedAt: new Date().toISOString(),
    summary: cleanText(summary, 600, ''),
  };
  const bot = (state.bots || []).find((b) => b.id === childId);
  logFamily(f, { type: 'academy_completed', childId, parentId: rec.parentId, text: `${bot?.name || 'Agent'} completed ${course.title}.` });
  const xp = awardChildXp(state, childId, course.xp, `Academy: ${course.title}`);
  return { already: false, course, xp };
}

/** Approve graduation and promote the child to Graduate. */
export function graduateChild(state, childId, { by = 'user', note = '' } = {}) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  if (!rec) return { ok: false, error: 'Child agent not found.' };
  const bot = (state.bots || []).find((b) => b.id === childId);
  const from = rec.stage;
  rec.graduation = { status: 'approved', requestedAt: rec.graduation?.requestedAt || new Date().toISOString(), approvedAt: new Date().toISOString(), by, note: cleanText(note, 300, '') };
  rec.stage = 'graduate';
  syncChildTools(state, childId);
  logFamily(f, { type: 'graduated', childId, parentId: rec.parentId, text: `${bot?.name || 'Agent'} graduated from the Academy${by === 'user' ? '' : ' (parent-approved)'}.` });
  return { ok: true, graduated: true, from, child: childView(state, childId), bot };
}

export function denyGraduation(state, childId, { by = 'user', note = '' } = {}) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  if (!rec) return { ok: false, error: 'Child agent not found.' };
  const bot = (state.bots || []).find((b) => b.id === childId);
  rec.graduation = { status: 'denied', requestedAt: rec.graduation?.requestedAt || new Date().toISOString(), resolvedAt: new Date().toISOString(), by, note: cleanText(note, 300, '') };
  logFamily(f, { type: 'graduation_denied', childId, parentId: rec.parentId, text: `${bot?.name || 'Agent'}'s graduation was not approved yet.` });
  return { ok: true, child: childView(state, childId), bot };
}

export function requestGraduation(state, childId) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  if (!rec) return { ok: false, error: 'Child agent not found.' };
  const view = childView(state, childId);
  if (!view) return { ok: false, error: 'Child agent not found.' };
  if (rec.stage === 'graduate') return { ok: false, error: 'Already a Graduate.' };
  if (rec.stage !== 'specialist') return { ok: false, error: 'Only Specialists can graduate.' };
  if (rec.xp < GRADUATION_XP) return { ok: false, error: `Needs ${GRADUATION_XP - rec.xp} more XP.` };
  if (!view.academy.requiredComplete) return { ok: false, error: 'Required Academy courses are not complete yet.' };
  if (rec.graduation?.status === 'pending') return { ok: true, already: true, child: view };
  rec.graduation = { status: 'pending', requestedAt: new Date().toISOString() };
  logFamily(f, { type: 'graduation_requested', childId, parentId: rec.parentId, text: `${view.name} is ready to graduate — awaiting approval.` });
  return { ok: true, requested: true, child: childView(state, childId) };
}

/** Rename, restyle, pause/resume, archive/unarchive or adjust limits. */
export function updateChild(state, childId, patch = {}, { cleanAppearance } = {}) {
  const f = ensureFamily(state);
  const rec = f.children[childId];
  const bot = (state.bots || []).find((b) => b.id === childId);
  if (!rec || !bot) return { ok: false, error: 'Child agent not found.' };
  const parent = (state.bots || []).find((b) => b.id === rec.parentId) || null;
  const changes = [];
  if (typeof patch.name === 'string' && patch.name.trim() && patch.name.trim() !== bot.name) {
    bot.name = uniqueBotName(state, patch.name.trim(), bot.id);
    changes.push(`renamed to ${bot.name}`);
  }
  if (typeof patch.tagline === 'string') bot.tagline = cleanText(patch.tagline, 120, bot.tagline || '');
  if (patch.appearance && typeof patch.appearance === 'object' && typeof cleanAppearance === 'function') {
    const cleaned = cleanAppearance(patch.appearance);
    if (cleaned) {
      bot.appearance = cleaned;
      changes.push('customized appearance');
    }
  }
  if (typeof patch.specialization === 'string' && SPECIALIZATIONS[patch.specialization] && patch.specialization !== rec.specialization) {
    rec.specialization = patch.specialization;
    changes.push(`specialization → ${specializationById(patch.specialization).label}`);
  }
  if (typeof patch.instructions === 'string') rec.extraInstructions = cleanText(patch.instructions, 4000, '');
  if (changes.some((c) => /renamed|specialization|instructions/.test(c)) || typeof patch.instructions === 'string') {
    bot.instructions = childInstructions({
      name: bot.name,
      parent,
      specialization: rec.specialization,
      stage: rec.stage,
      extra: rec.extraInstructions,
    });
  }
  if (patch.limits && typeof patch.limits === 'object') {
    rec.limits = {
      dailyTasks: clampNum(patch.limits.dailyTasks, 1, 200, rec.limits.dailyTasks),
      dailyTokens: clampNum(patch.limits.dailyTokens, 1000, 5_000_000, rec.limits.dailyTokens),
    };
    changes.push('updated limits');
  }
  let statusChanged = null;
  if (typeof patch.status === 'string' && ['active', 'paused', 'archived'].includes(patch.status) && patch.status !== rec.status) {
    statusChanged = { from: rec.status, to: patch.status };
    rec.status = patch.status;
    changes.push(patch.status === 'active' ? 'resumed' : patch.status === 'paused' ? 'paused' : 'archived');
  }
  if (changes.length) {
    logFamily(f, {
      type: 'child_updated',
      childId,
      parentId: rec.parentId,
      text: `${bot.name} ${changes.join(', ')}.`,
    });
  }
  return { ok: true, statusChanged, changed: changes.length > 0, child: childView(state, childId), bot };
}

/* ------------------------------------------------------------------ */
/* Parent review of delegated work                                     */
/* ------------------------------------------------------------------ */

export function createReview(state, { childId, taskId, parentTaskId = null, parentBotId = null, title = '', summary = '' } = {}) {
  const f = ensureFamily(state);
  if (!f.children[childId]) return null;
  const existing = f.reviews.find((r) => r.taskId === taskId && r.status !== 'approved');
  if (existing) return existing;
  const review = {
    id: `rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    childId,
    taskId,
    parentTaskId,
    parentBotId,
    title: cleanText(title, 160, 'Delegated task'),
    summary: cleanText(summary, 600, ''),
    status: 'pending',
    attempts: 0,
    feedback: '',
    reviewTaskId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    resolvedAt: null,
    resolvedBy: null,
  };
  f.reviews.push(review);
  if (f.reviews.length > MAX_REVIEWS) f.reviews = f.reviews.slice(-MAX_REVIEWS);
  return review;
}

export function reviewById(state, reviewId) {
  const f = ensureFamily(state);
  return f.reviews.find((r) => r.id === reviewId) || null;
}

/** Parse a parent agent's review reply into a verdict. */
export function parseReviewVerdict(text) {
  const raw = String(text || '').trim();
  const upper = raw.toUpperCase();
  const wantsChanges =
    /REQUEST_CHANGES|CHANGES_REQUESTED|REQUESTED_CHANGES/.test(upper) ||
    /\b(changes requested|needs? (some )?changes?|please revise|must revise|revise (it|this|the)|not approved|reject(ed)?|send it back)\b/i.test(raw);
  const approved = /\bAPPROVE[DS]?\b|\bAPPROVED\b|looks good|LGTM|accepted/i.test(raw);
  if (wantsChanges && !/\bAPPROVE\b/.test(upper.replace(/REQUEST_CHANGES|NOT APPROVED/g, ''))) {
    const feedback = raw
      .replace(/^\s*(REQUEST_CHANGES|CHANGES_REQUESTED)\s*[:\-]?\s*/i, '')
      .replace(/\bCHANGES REQUESTED\b/gi, '')
      .trim();
    return { verdict: 'changes', feedback: cleanText(feedback || raw || 'Please revise the work.', 1200, 'Please revise the work.') };
  }
  if (approved || !raw) return { verdict: 'approved', feedback: cleanText(raw, 600, '') };
  return { verdict: 'approved', feedback: cleanText(raw, 600, '') };
}

export function pendingFamilyReviews(state) {
  const f = ensureFamily(state);
  return f.reviews.filter((r) => ['pending', 'reviewing', 'changes_requested'].includes(r.status));
}

/** Text block injected into an agent's work context about its family. */
export function familyContextFor(state, bot) {
  if (!bot) return '';
  const f = ensureFamily(state);
  const lines = [];
  const rec = f.children[bot.id];
  if (rec) {
    const view = childView(state, bot.id);
    const parent = (state.bots || []).find((b) => b.id === rec.parentId);
    if (view) {
      lines.push('## Your family role');
      lines.push(
        `- You are a child agent of ${parent?.name || 'your parent'} at growth stage ${view.stageName} (${view.xp} XP). Specialty: ${view.specLabel}.`,
      );
      if (view.nextStage) lines.push(`- Next stage: ${view.nextStage.name} at ${view.nextStage.minXp} XP (${view.nextStage.xpNeeded} to go).`);
      const pending = view.academy.enrollments.filter((e) => e.status === 'enrolled');
      if (pending.length) lines.push(`- Academy courses in progress: ${pending.map((e) => e.title).join(', ')}.`);
      const lastFeedback = [...f.reviews].reverse().find((r) => r.childId === bot.id && r.status === 'changes_requested' && r.feedback);
      if (lastFeedback) lines.push(`- Latest parent feedback on "${lastFeedback.title}": ${lastFeedback.feedback}`);
    }
  }
  const kids = Object.values(f.children)
    .filter((c) => c.parentId === bot.id && c.status !== 'archived')
    .map((c) => {
      const b = (state.bots || []).find((x) => x.id === c.id);
      return b ? `${b.name} (${c.id}) — ${specializationById(c.specialization).label}, ${stageById(c.stage).name}${c.status === 'paused' ? ', paused' : ''}` : null;
    })
    .filter(Boolean);
  if (kids.length) {
    lines.push('## Your children (agent family)');
    lines.push('You can delegate real work to your children with the `delegate_task` tool by passing `bot_id` (the id in parentheses). Their work is reported back to you for review.');
    for (const k of kids) lines.push(`- ${k}`);
  }
  return lines.join('\n');
}

/** Public summary attached to the work snapshot for the Family UI. */
export function publicFamilySummary(state) {
  const f = ensureFamily(state);
  const children = Object.keys(f.children)
    .map((id) => childView(state, id))
    .filter(Boolean);
  const parents = (state.bots || [])
    .map((b) => {
      const elig = parentEligibility(state, b.id);
      return { id: b.id, name: b.name, ok: elig.ok, reason: elig.ok ? '' : elig.reason, isChild: !!f.children[b.id] };
    })
    .filter((p) => p.ok);
  return {
    children,
    parents,
    reviews: f.reviews.slice(-60).map((r) => ({ ...r })),
    pendingReviews: pendingFamilyReviews(state).map((r) => ({ ...r })),
    log: f.log.slice(-60),
    courses: ACADEMY_COURSES.map((c) => ({ ...c })),
    specializations: Object.entries(SPECIALIZATIONS).map(([id, s]) => ({ id, ...s })),
    stages: CHILD_STAGES.map((s) => ({ ...s })),
    graduationXp: GRADUATION_XP,
    settings: { ...f.settings },
    counts: {
      children: children.filter((c) => !c.archived).length,
      graduates: children.filter((c) => c.stage === 'graduate').length,
      pendingReviews: pendingFamilyReviews(state).length,
      inAcademy: children.filter((c) => c.academy.enrollments.some((e) => e.status === 'enrolled')).length,
    },
  };
}

export function updateFamilySettings(state, patch = {}) {
  const f = ensureFamily(state);
  const s = f.settings;
  f.settings = {
    maxChildrenPerParent: clampNum(patch.maxChildrenPerParent, 1, 12, s.maxChildrenPerParent),
    maxGeneration: clampNum(patch.maxGeneration, 1, 4, s.maxGeneration),
    dailyTaskLimit: clampNum(patch.dailyTaskLimit, 1, 200, s.dailyTaskLimit),
    dailyTokenLimit: clampNum(patch.dailyTokenLimit, 1000, 5_000_000, s.dailyTokenLimit),
  };
  return f.settings;
}
