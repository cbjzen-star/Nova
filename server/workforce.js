/**
 * Nova workforce runtime — persistent task queues, live steering, plans,
 * question cards, approvals, AFK/background execution, lock-in mode,
 * timeline, deliverables, checkpoints and anti-loop recovery.
 *
 * All state lives in `state.work` and is persisted through the normal state
 * save (so existing user data is preserved and old saves migrate in place).
 */
import { uid, nowIso, truncate } from './util.js';
import { publicFamilySummary } from './families.js';
import { publicAchievements } from './achievements.js';

export const WORK_PRIORITIES = ['low', 'normal', 'high', 'urgent'];
export const TASK_STATUSES = [
  'queued', 'running', 'paused', 'blocked', 'awaiting_approval',
  'completed', 'cancelled', 'failed',
];
export const CHECK_STATES = [
  'pending', 'in_progress', 'completed', 'blocked', 'delegated', 'under_review', 'cancelled',
];
export const TERMINAL_STATUSES = ['completed', 'cancelled', 'failed'];

const MAX_TASKS = 240;
const MAX_TIMELINE = 600;
const MAX_NOTIFICATIONS = 140;
const MAX_QUESTIONS = 200;
const MAX_CHECKPOINTS = 120;
const MAX_DELIVERABLES = 300;
const MAX_RECOVERIES = 120;

export const DEFAULT_WORK_SETTINGS = {
  maxConcurrent: 2,
  maxQueuedPerBot: 12,
  maxActiveSubagents: 4,
  retryLimit: 2,
  reviewLimit: 2,
  apiBudgetTokens: 2_000_000,
  autoCheckpoint: true,
  emergencyStop: false,
};

export const DEFAULT_AFK_SETTINGS = {
  maxDurationMin: 480,
  apiBudgetTokens: 2_000_000,
  maxConcurrentAgents: 2,
  maxActiveSubagents: 4,
  allowedTools: null, // null = normal tool permissions (never bypassed)
  approvedWorkspaces: [],
  retryLimit: 2,
  notifications: true,
  checkpointEverySteps: 8,
};

export function defaultWorkState() {
  return {
    version: 1,
    tasks: [],
    projects: [],
    timeline: [],
    notifications: [],
    questions: [],
    approvals: [],
    checkpoints: [],
    deliverables: [],
    recoveries: [],
    decisions: [],
    afk: {
      enabled: false,
      scope: { kind: 'all' },
      activatedAt: null,
      until: null,
      settings: { ...DEFAULT_AFK_SETTINGS },
      sessionStartedAt: null,
      sessions: [],
      stoppedReason: null,
    },
    lockIn: {
      active: false,
      paused: false,
      scope: { kind: 'all' },
      startedAt: null,
      until: null,
      taskIds: [],
      completedAt: null,
      summary: null,
      celebrate: true,
    },
    settings: { ...DEFAULT_WORK_SETTINGS },
    usage: { turns: 0, tokens: 0, estimatedCost: 0, byBot: {} },
    activity: {},
    reports: [],
  };
}

const asArray = (v) => (Array.isArray(v) ? v : []);
const clampNum = (v, lo, hi, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
};
const cleanText = (v, max = 4000, fallback = '') => {
  const s = String(v ?? '').replace(/\r\n/g, '\n').trim();
  if (!s) return fallback;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

/** Normalize/migrate persisted work state. Never throws; preserves data.
 *  `boot` marks a fresh process start: tasks left "running" are treated as
 *  interrupted (re-queued when AFK was on, paused otherwise). Forced
 *  normalization while the app is live never applies boot recovery. */
export function ensureWorkState(state, force = false, boot = false) {
  if (!state || typeof state !== 'object') return defaultWorkState();
  if (!force && !boot && state.work && state.work.__normalized === 1 && state.work.version === 1) {
    return state.work;
  }
  const base = defaultWorkState();
  const w = state.work && typeof state.work === 'object' && !Array.isArray(state.work) ? state.work : {};
  const out = { ...base, ...w };
  out.version = 1;
  for (const key of ['tasks', 'projects', 'timeline', 'notifications', 'questions', 'approvals', 'checkpoints', 'deliverables', 'recoveries', 'decisions', 'reports']) {
    out[key] = asArray(out[key]).filter((x) => x && typeof x === 'object');
  }
  out.settings = { ...DEFAULT_WORK_SETTINGS, ...(w.settings && typeof w.settings === 'object' ? w.settings : {}) };
  out.settings.maxConcurrent = clampNum(out.settings.maxConcurrent, 1, 8, 2);
  out.settings.maxQueuedPerBot = clampNum(out.settings.maxQueuedPerBot, 1, 50, 12);
  out.settings.maxActiveSubagents = clampNum(out.settings.maxActiveSubagents, 0, 12, 4);
  out.settings.retryLimit = clampNum(out.settings.retryLimit, 0, 6, 2);
  out.settings.reviewLimit = clampNum(out.settings.reviewLimit, 0, 5, 2);
  out.settings.apiBudgetTokens = clampNum(out.settings.apiBudgetTokens, 0, 1e12, 2_000_000);
  out.settings.autoCheckpoint = out.settings.autoCheckpoint !== false;
  out.settings.emergencyStop = out.settings.emergencyStop === true;

  const afk = w.afk && typeof w.afk === 'object' ? w.afk : {};
  out.afk = { ...base.afk, ...afk };
  out.afk.enabled = out.afk.enabled === true;
  out.afk.scope = normalizeScope(afk.scope, { kind: 'all' });
  out.afk.settings = { ...DEFAULT_AFK_SETTINGS, ...(afk.settings && typeof afk.settings === 'object' ? afk.settings : {}) };
  out.afk.settings.maxDurationMin = clampNum(out.afk.settings.maxDurationMin, 1, 24 * 60, 480);
  out.afk.settings.apiBudgetTokens = clampNum(out.afk.settings.apiBudgetTokens, 0, 1e12, 2_000_000);
  out.afk.settings.maxConcurrentAgents = clampNum(out.afk.settings.maxConcurrentAgents, 1, 8, 2);
  out.afk.settings.maxActiveSubagents = clampNum(out.afk.settings.maxActiveSubagents, 0, 12, 4);
  out.afk.settings.retryLimit = clampNum(out.afk.settings.retryLimit, 0, 6, 2);
  out.afk.settings.checkpointEverySteps = clampNum(out.afk.settings.checkpointEverySteps, 1, 100, 8);
  out.afk.settings.allowedTools = Array.isArray(out.afk.settings.allowedTools)
    ? out.afk.settings.allowedTools.map((t) => String(t)).filter(Boolean)
    : null;
  out.afk.settings.approvedWorkspaces = asArray(out.afk.settings.approvedWorkspaces).map(String);
  out.afk.sessions = asArray(out.afk.sessions);
  if (out.afk.enabled && !out.afk.sessionStartedAt) out.afk.sessionStartedAt = nowIso();

  const li = w.lockIn && typeof w.lockIn === 'object' ? w.lockIn : {};
  out.lockIn = { ...base.lockIn, ...li };
  out.lockIn.active = out.lockIn.active === true;
  out.lockIn.paused = out.lockIn.paused === true;
  out.lockIn.scope = normalizeScope(li.scope, { kind: 'all' });
  out.lockIn.taskIds = asArray(out.lockIn.taskIds).map(String);
  out.lockIn.celebrate = out.lockIn.celebrate !== false;

  const usage = w.usage && typeof w.usage === 'object' ? w.usage : {};
  out.usage = {
    tools: Number(usage.tools) || 0,
    toolErrors: Number(usage.toolErrors) || 0,
    lastPrompt: Number(usage.lastPrompt) || 0,
    models: Array.isArray(usage.models) ? usage.models.slice(0,50) : [],
    turns: Number(usage.turns) || 0,
    tokens: Number(usage.tokens) || 0,
    estimatedCost: Number(usage.estimatedCost) || 0,
    byBot: usage.byBot && typeof usage.byBot === 'object' ? usage.byBot : {},
  };
  out.activity = w.activity && typeof w.activity === 'object' ? w.activity : {};

  // Normalize tasks + nested plan/checklist.
  out.tasks = out.tasks.slice(-MAX_TASKS).map((t) => normalizeTask(t));
  out.questions = out.questions.slice(-MAX_QUESTIONS).map((q) => normalizeQuestion(q));
  out.approvals = out.approvals.slice(-200).map((a) => ({
    id: a.id || uid('apv_'),
    kind: a.kind || 'decision',
    status: a.status || 'pending',
    title: cleanText(a.title, 200, 'Approval needed'),
    detail: cleanText(a.detail, 2000, ''),
    taskId: a.taskId || null,
    projectId: a.projectId || null,
    botId: a.botId || null,
    questionId: a.questionId || null,
    createdAt: a.createdAt || nowIso(),
    resolvedAt: a.resolvedAt || null,
    resolvedBy: a.resolvedBy || null,
    decision: a.decision || null,
    payload: a.payload && typeof a.payload === 'object' ? a.payload : null,
  }));
  out.notifications = out.notifications.slice(-MAX_NOTIFICATIONS);
  out.timeline = out.timeline.slice(-MAX_TIMELINE);
  out.checkpoints = out.checkpoints.slice(-MAX_CHECKPOINTS);
  out.deliverables = out.deliverables.slice(-MAX_DELIVERABLES);
  out.recoveries = out.recoveries.slice(-MAX_RECOVERIES);
  out.decisions = out.decisions.slice(-300);
  out.reports = out.reports.slice(-60);

  // Restart recovery: a task left "running" when the app stopped can't still be
  // running in a fresh process. Mark it interrupted and re-queue when AFK was
  // on so it resumes instead of silently vanishing.
  const bootAt = nowIso();
  if (boot) {
    for (const t of out.tasks) {
      if (t.status === 'running' && !t._bootChecked) {
        t.status = out.afk.enabled && !out.afk.stoppedReason ? 'queued' : 'paused';
        t.interruptedAt = bootAt;
        t.updatedAt = bootAt;
        t.note = t.status === 'queued'
          ? 'Interrupted by an app restart — automatically re-queued to resume.'
          : 'Interrupted by an app restart — resume when ready.';
        t._bootChecked = true;
        out.timeline.push({
          id: uid('tl_'),
          at: bootAt,
          type: 'task_recovered',
          title: `Recovered interrupted task: ${t.title}`,
          detail: t.status === 'queued'
            ? 'The app restarted while this task was running; it was re-queued to resume.'
            : 'The app restarted while this task was running; it was paused so you can resume it.',
          taskId: t.id,
          projectId: t.projectId || null,
          botId: t.botId || null,
          meta: { recoveredTo: t.status },
        });
      }
    }
    if (out.timeline.length > MAX_TIMELINE) out.timeline = out.timeline.slice(-MAX_TIMELINE);
  }
  out.__normalized = 1;
  state.work = out;
  return out;
}

function normalizeScope(scope, fallback) {
  const s = scope && typeof scope === 'object' ? scope : {};
  const kind = s.kind === 'town' ? 'all' : ['all', 'agents', 'project', 'tasks', 'bot'].includes(s.kind) ? s.kind : fallback.kind;
  return {
    kind,
    botIds: asArray(s.botIds).map(String),
    taskIds: asArray(s.taskIds).map(String),
    projectId: s.projectId ? String(s.projectId) : null,
  };
}

function normalizeCheckItem(it, i = 0) {
  const src = it && typeof it === 'object' ? it : { title: String(it ?? '') };
  return {
    id: src.id || uid('chk_'),
    title: cleanText(src.title, 240, `Step ${i + 1}`),
    status: CHECK_STATES.includes(src.status) ? src.status : 'pending',
    detail: cleanText(src.detail, 1000, ''),
    note: cleanText(src.note, 600, ''),
    assignedBotId: src.assignedBotId || null,
    assignedBotName: src.assignedBotName || null,
    subtasks: asArray(src.subtasks).map((s, j) => normalizeCheckItem(s, j)),
    updatedAt: src.updatedAt || nowIso(),
  };
}

function normalizeTask(t) {
  const task = t && typeof t === 'object' ? { ...t } : {};
  task.id = task.id || uid('task_');
  task.title = cleanText(task.title, 180, 'Untitled task');
  task.instructions = cleanText(task.instructions, 8000, '');
  task.objective = cleanText(task.objective, 4000, task.instructions);
  task.requirements = asArray(task.requirements).map((r) => cleanText(typeof r === 'string' ? r : r?.text, 1000)).filter(Boolean);
  task.status = TASK_STATUSES.includes(task.status) ? task.status : 'queued';
  task.priority = WORK_PRIORITIES.includes(task.priority) ? task.priority : 'normal';
  task.order = Number.isFinite(Number(task.order)) ? Number(task.order) : 0;
  task.checklist = asArray(task.checklist).map((c, i) => normalizeCheckItem(c, i));
  task.dependsOn = asArray(task.dependsOn).map(String);
  task.labels = asArray(task.labels).map(String);
  task.decisions = asArray(task.decisions);
  task.tests = asArray(task.tests);
  task.files = asArray(task.files);
  task.knownProblems = asArray(task.knownProblems);
  task.events = asArray(task.events).slice(-80);
  task.createdAt = task.createdAt || nowIso();
  task.updatedAt = task.updatedAt || task.createdAt;
  task.attempts = Number(task.attempts) || 0;
  task.reviewCount = Number(task.reviewCount) || 0;
  task.loopRecoveries = Number(task.loopRecoveries) || 0;
  task.afk = task.afk === true;
  task.background = task.background === true;
  task.ephemeral = task.ephemeral === true;
  task.source = task.source || 'chat';
  task.progress = (() => {
    const items = task.checklist;
    if (!items.length) return null;
    const done = items.filter((c) => c.status === 'completed' || c.status === 'cancelled').length;
    return { done, total: items.length };
  })();
  return task;
}

function normalizeQuestion(q) {
  const out = q && typeof q === 'object' ? { ...q } : {};
  out.id = out.id || uid('q_');
  out.title = cleanText(out.title, 200, 'A quick question');
  out.message = cleanText(out.message, 2000, '');
  out.status = ['open', 'answered', 'auto', 'dismissed'].includes(out.status) ? out.status : 'open';
  out.important = out.important === true;
  out.questions = asArray(out.questions).map((item, i) => normalizeQuestionItem(item, i)).slice(0, 12);
  out.createdAt = out.createdAt || nowIso();
  return out;
}

function normalizeQuestionItem(item, i = 0) {
  const src = item && typeof item === 'object' ? item : { prompt: String(item ?? '') };
  const types = ['single', 'multi', 'text', 'confirm', 'slider', 'number', 'dropdown', 'color', 'date'];
  const type = types.includes(src.type) ? src.type : 'single';
  const options = asArray(src.options).map((o) => {
    if (o && typeof o === 'object') {
      return {
        label: cleanText(o.label ?? o.value, 160, ''),
        value: cleanText(o.value ?? o.label, 160, ''),
        description: cleanText(o.description, 300, ''),
        recommended: o.recommended === true || (src.recommended != null && String(src.recommended) === String(o.value ?? o.label)),
        image: typeof o.image === 'string' && o.image.length <= 48000 && /^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/]+=*$/.test(o.image) ? o.image : undefined,
      };
    }
    const s = cleanText(o, 160, '');
    return { label: s, value: s, description: '', recommended: false };
  }).filter((o) => o.label);
  if (type === 'confirm' && !options.length) {
    options.push({ label: 'Yes', value: 'yes', description: '', recommended: src.recommended === 'yes' || src.recommended === true });
    options.push({ label: 'No', value: 'no', description: '', recommended: src.recommended === 'no' });
  }
  return {
    id: src.id || `q${i + 1}`,
    prompt: cleanText(src.prompt ?? src.question, 300, `Question ${i + 1}`),
    type,
    options,
    required: src.required !== false,
    recommended: src.recommended ?? (options.find((o) => o.recommended)?.value ?? null),
    placeholder: cleanText(src.placeholder, 200, ''),
    allowCustom: src.allowCustom !== false && type !== 'confirm' && type !== 'slider' && type !== 'number' && type !== 'color' && type !== 'date',
    min: Number.isFinite(Number(src.min)) ? Number(src.min) : 0,
    max: Number.isFinite(Number(src.max)) ? Number(src.max) : 100,
    step: Number.isFinite(Number(src.step)) ? Number(src.step) : 1,
    default: src.default ?? null,
    important: src.important === true,
  };
}

/* ------------------------------------------------------------------ */
/* Lookups and small helpers                                           */
/* ------------------------------------------------------------------ */

export function workOf(state) {
  return ensureWorkState(state);
}

export function taskById(state, id) {
  return workOf(state).tasks.find((t) => t.id === id) || null;
}

export function openQuestions(state, { taskId = null, botId = null } = {}) {
  return workOf(state).questions.filter((q) => q.status === 'open' && (!taskId || q.taskId === taskId) && (!botId || q.botId === botId));
}

export function pendingApprovals(state) {
  return workOf(state).approvals.filter((a) => a.status === 'pending');
}

export function botNameOf(state, botId) {
  return state?.bots?.find?.((b) => b.id === botId)?.name || 'Agent';
}

export function addTimeline(state, ev = {}) {
  const w = workOf(state);
  const entry = {
    id: uid('tl_'),
    at: ev.at || nowIso(),
    type: ev.type || 'event',
    title: cleanText(ev.title, 220, 'Event'),
    detail: cleanText(ev.detail, 1200, ''),
    taskId: ev.taskId || null,
    projectId: ev.projectId || null,
    botId: ev.botId || null,
    meta: ev.meta && typeof ev.meta === 'object' ? ev.meta : null,
  };
  w.timeline.push(entry);
  if (w.timeline.length > MAX_TIMELINE) w.timeline.splice(0, w.timeline.length - MAX_TIMELINE);
  return entry;
}

export function notify(state, n = {}) {
  const w = workOf(state);
  const entry = {
    id: uid('ntf_'),
    at: nowIso(),
    kind: n.kind || 'info',
    title: cleanText(n.title, 180, 'Update'),
    body: cleanText(n.body, 900, ''),
    level: ['info', 'success', 'warn', 'error'].includes(n.level) ? n.level : 'info',
    taskId: n.taskId || null,
    projectId: n.projectId || null,
    botId: n.botId || null,
    questionId: n.questionId || null,
    approvalId: n.approvalId || null,
    read: false,
    group: n.group || (n.projectId ? `project:${n.projectId}` : n.botId ? `bot:${n.botId}` : 'general'),
  };
  w.notifications.push(entry);
  if (w.notifications.length > MAX_NOTIFICATIONS) w.notifications.splice(0, w.notifications.length - MAX_NOTIFICATIONS);
  return entry;
}

export function addDecision(state, d = {}) {
  const w = workOf(state);
  const entry = {
    id: uid('dec_'),
    at: nowIso(),
    taskId: d.taskId || null,
    projectId: d.projectId || null,
    botId: d.botId || null,
    text: cleanText(d.text, 1200, ''),
    reason: cleanText(d.reason, 600, ''),
    automatic: d.automatic === true,
    reversible: d.reversible !== false,
  };
  if (!entry.text) return null;
  w.decisions.push(entry);
  if (w.decisions.length > 300) w.decisions.splice(0, w.decisions.length - 300);
  const task = entry.taskId ? taskById(state, entry.taskId) : null;
  if (task) task.decisions.push({ id: entry.id, at: entry.at, text: entry.text, reason: entry.reason, automatic: entry.automatic });
  return entry;
}

export function addDeliverable(state, d = {}) {
  const w = workOf(state);
  const entry = {
    id: uid('dlv_'),
    at: nowIso(),
    taskId: d.taskId || null,
    projectId: d.projectId || null,
    botId: d.botId || null,
    kind: d.kind || 'file',
    name: cleanText(d.name, 240, 'deliverable'),
    path: d.path ? String(d.path) : '',
    url: d.url || null,
    status: d.status === 'unfinished' ? 'unfinished' : 'completed',
    meta: d.meta && typeof d.meta === 'object' ? d.meta : null,
  };
  const dup = w.deliverables.find(
    (x) => x.taskId === entry.taskId && x.path === entry.path && x.name === entry.name && x.kind === entry.kind,
  );
  if (dup) {
    dup.at = entry.at;
    dup.status = entry.status;
    return dup;
  }
  w.deliverables.push(entry);
  if (w.deliverables.length > MAX_DELIVERABLES) w.deliverables.splice(0, w.deliverables.length - MAX_DELIVERABLES);
  return entry;
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

export function createTask(state, input = {}) {
  const w = workOf(state);
  const botId = input.botId || null;
  if (botId && !input.allowOverLimit) {
    const queued = w.tasks.filter((t) => t.botId === botId && ['queued', 'running', 'paused'].includes(t.status)).length;
    if (queued >= w.settings.maxQueuedPerBot) {
      const err = new Error(`${botNameOf(state, botId)} already has ${queued} active or queued tasks (limit ${w.settings.maxQueuedPerBot}).`);
      err.code = 'task_limit';
      throw err;
    }
  }
  const now = nowIso();
  const maxOrder = w.tasks.reduce((m, t) => Math.max(m, Number(t.order) || 0), 0);
  const task = normalizeTask({
    id: uid('task_'),
    title: input.title || cleanText(input.instructions, 70, 'New task'),
    instructions: input.instructions || '',
    objective: input.objective || input.instructions || '',
    requirements: input.requirements || [],
    botId,
    botName: input.botName || (botId ? botNameOf(state, botId) : null),
    sessionId: input.sessionId || null,
    projectId: input.projectId || null,
    parentTaskId: input.parentTaskId || null,
    status: input.status || 'queued',
    priority: input.priority || 'normal',
    order: input.order ?? maxOrder + 1,
    dependsOn: input.dependsOn || [],
    labels: input.labels || [],
    source: input.source || 'chat',
    afk: input.afk === true,
    background: input.background === true,
    ephemeral: input.ephemeral === true,
    userMessageAlreadyStored: input.userMessageAlreadyStored === true,
    autoStart: input.autoStart !== false,
    createdAt: now,
    updatedAt: now,
  });
  w.tasks.push(task);
  if (w.tasks.length > MAX_TASKS) w.tasks.splice(0, w.tasks.length - MAX_TASKS);
  if (!task.ephemeral) {
    addTimeline(state, {
      type: 'task_created',
      title: `Task created: ${task.title}`,
      detail: task.instructions.slice(0, 300),
      taskId: task.id,
      projectId: task.projectId,
      botId: task.botId,
    });
  }
  return task;
}

export function updateTask(state, id, patch = {}, { timeline = true } = {}) {
  const task = taskById(state, id);
  if (!task) return null;
  const before = { status: task.status, priority: task.priority, title: task.title };
  if (patch.title !== undefined) task.title = cleanText(patch.title, 180, task.title);
  if (patch.instructions !== undefined) task.instructions = cleanText(patch.instructions, 8000, task.instructions);
  if (patch.objective !== undefined) task.objective = cleanText(patch.objective, 4000, task.objective);
  if (Array.isArray(patch.requirements)) {
    task.requirements = patch.requirements.map((r) => cleanText(typeof r === 'string' ? r : r?.text, 1000)).filter(Boolean);
  }
  if (patch.priority && WORK_PRIORITIES.includes(patch.priority)) task.priority = patch.priority;
  if (patch.status && TASK_STATUSES.includes(patch.status)) task.status = patch.status;
  if (patch.botId !== undefined) {
    task.botId = patch.botId || null;
    task.botName = task.botId ? botNameOf(state, task.botId) : null;
  }
  if (patch.order !== undefined) task.order = Number(patch.order) || 0;
  if (Array.isArray(patch.dependsOn)) task.dependsOn = patch.dependsOn.map(String);
  if (patch.summary !== undefined) task.summary = cleanText(patch.summary, 4000, '');
  if (patch.result !== undefined) task.result = cleanText(patch.result, 8000, '');
  if (patch.error !== undefined) task.error = cleanText(patch.error, 1200, '');
  if (patch.currentStep !== undefined) task.currentStep = cleanText(patch.currentStep, 300, '');
  if (patch.afk !== undefined) task.afk = patch.afk === true;
  if (patch.source !== undefined) task.source = patch.source;
  if (patch.autoStart !== undefined) task.autoStart = patch.autoStart !== false;
  if (patch.pausedReason !== undefined) task.pausedReason = patch.pausedReason;
  if (patch.note !== undefined) task.note = cleanText(patch.note, 600, '');
  if (patch.resumePrompt !== undefined) task.resumePrompt = cleanText(patch.resumePrompt, 4000, '');
  if (patch.awaitingQuestionId !== undefined) task.awaitingQuestionId = patch.awaitingQuestionId || null;
  if (patch.awaitingApprovalId !== undefined) task.awaitingApprovalId = patch.awaitingApprovalId || null;
  if (patch.completedAt !== undefined) task.completedAt = patch.completedAt;
  if (patch.startedAt !== undefined) task.startedAt = patch.startedAt;
  task.updatedAt = nowIso();
  task.progress = (() => {
    const items = task.checklist;
    if (!items.length) return null;
    const done = items.filter((c) => c.status === 'completed' || c.status === 'cancelled').length;
    return { done, total: items.length };
  })();
  if (timeline && !task.ephemeral) {
    if (before.status !== task.status) {
      addTimeline(state, {
        type: `task_${task.status}`,
        title: `Task ${task.status.replace(/_/g, ' ')}: ${task.title}`,
        taskId: task.id,
        projectId: task.projectId,
        botId: task.botId,
        detail: task.error || task.summary || '',
      });
    } else if (before.priority !== task.priority) {
      addTimeline(state, {
        type: 'priority_changed',
        title: `Priority changed: ${task.title} → ${task.priority}`,
        taskId: task.id,
        projectId: task.projectId,
        botId: task.botId,
      });
    } else if (before.title !== task.title) {
      addTimeline(state, { type: 'task_updated', title: `Task renamed: ${task.title}`, taskId: task.id, botId: task.botId });
    }
  }
  return task;
}

export function setPlan(state, taskId, steps = [], { source = 'agent', note = '' } = {}) {
  const task = taskById(state, taskId);
  if (!task) return null;
  const prev = task.checklist;
  const next = asArray(steps).map((s, i) => {
    const src = typeof s === 'string' ? { title: s } : s && typeof s === 'object' ? s : {};
    // Preserve an existing item's id/status when matched by id or title and no
    // explicit status was given.
    const title = cleanText(src.title, 240, '');
    const old = prev.find((c) => (src.id && c.id === src.id) || (title && c.title === title)) || null;
    return normalizeCheckItem(
      {
        ...src,
        id: src.id || old?.id || undefined,
        status: src.status || (old ? old.status : 'pending'),
        detail: src.detail ?? old?.detail ?? '',
        subtasks: src.subtasks ?? old?.subtasks ?? [],
      },
      i,
    );
  });
  task.checklist = next;
  task.updatedAt = nowIso();
  task.progress = next.length
    ? { done: next.filter((c) => c.status === 'completed' || c.status === 'cancelled').length, total: next.length }
    : null;
  addTimeline(state, {
    type: 'plan_updated',
    title: `Plan updated: ${task.title} (${task.progress?.done ?? 0}/${task.progress?.total ?? 0} done)`,
    detail: note || next.map((c) => `${c.status === 'completed' ? '[x]' : '[ ]'} ${c.title}`).join('\n'),
    taskId: task.id,
    projectId: task.projectId,
    botId: task.botId,
    meta: { source },
  });
  if (workOf(state).settings.autoCheckpoint) saveCheckpoint(state, task.id, `Plan updated (${task.progress?.done ?? 0}/${task.progress?.total ?? 0})`);
  return task;
}

export function updateChecklistItem(state, taskId, ref, patch = {}) {
  const task = taskById(state, taskId);
  if (!task) return null;
  const item = task.checklist.find((c) => c.id === ref || c.title.toLowerCase() === String(ref || '').toLowerCase());
  if (!item) return null;
  if (patch.status && CHECK_STATES.includes(patch.status)) item.status = patch.status;
  if (patch.title) item.title = cleanText(patch.title, 240, item.title);
  if (patch.detail !== undefined) item.detail = cleanText(patch.detail, 1000, '');
  if (patch.note !== undefined) item.note = cleanText(patch.note, 600, '');
  if (patch.assignedBotId !== undefined) item.assignedBotId = patch.assignedBotId;
  if (patch.assignedBotName !== undefined) item.assignedBotName = patch.assignedBotName;
  if (Array.isArray(patch.subtasks)) item.subtasks = patch.subtasks.map((s, i) => normalizeCheckItem(s, i));
  item.updatedAt = nowIso();
  task.updatedAt = nowIso();
  task.progress = task.checklist.length
    ? { done: task.checklist.filter((c) => c.status === 'completed' || c.status === 'cancelled').length, total: task.checklist.length }
    : null;
  return item;
}

export function cancelTask(state, id, { reason = 'Cancelled by user', by = 'user' } = {}) {
  const task = taskById(state, id);
  if (!task) return null;
  if (TERMINAL_STATUSES.includes(task.status)) return task;
  task.status = 'cancelled';
  task.error = reason;
  task.completedAt = nowIso();
  task.updatedAt = nowIso();
  task.checklist = task.checklist.map((c) =>
    ['pending', 'in_progress', 'under_review', 'delegated'].includes(c.status)
      ? { ...c, status: 'cancelled', updatedAt: nowIso() }
      : c,
  );
  addTimeline(state, { type: 'task_cancelled', title: `Task cancelled: ${task.title}`, detail: reason, taskId: task.id, botId: task.botId, meta: { by } });
  // Any open question belonging to the task is dismissed.
  const w = workOf(state);
  for (const q of w.questions) {
    if (q.taskId === task.id && q.status === 'open') {
      q.status = 'dismissed';
      q.answeredAt = nowIso();
    }
  }
  return task;
}

export function dependenciesMet(state, task) {
  if (!task.dependsOn?.length) return true;
  return task.dependsOn.every((id) => {
    const d = taskById(state, id);
    return !d || d.status === 'completed';
  });
}

const PRIORITY_WEIGHT = { urgent: 0, high: 1, normal: 2, low: 3 };

/** Pick the next runnable queued task (respecting pause/stop/dependencies). */
export function nextQueuedTask(state, { botId = null, afk = false, exclude = [] } = {}) {
  const w = workOf(state);
  if (w.settings.emergencyStop) return null;
  if (w.afk.stoppedReason) return null;
  const skip = new Set(exclude);
  const candidates = w.tasks.filter((t) => {
    if (t.status !== 'queued') return false;
    if (!t.autoStart) return false;
    if (skip.has(t.id)) return false;
    if (botId && t.botId !== botId) return false;
    if (!botId && !t.botId) return false;
    if (!dependenciesMet(state, t)) return false;
    if (afk && !afkAllowsTask(w, t)) return false;
    return true;
  });
  candidates.sort((a, b) => {
    const p = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    if (p) return p;
    if (a.order !== b.order) return a.order - b.order;
    return String(a.createdAt).localeCompare(String(b.createdAt));
  });
  return candidates[0] || null;
}

export function runningTasks(state) {
  return workOf(state).tasks.filter((t) => t.status === 'running');
}

export function isTaskInScope(work, task, scope) {
  if (!task) return false;
  const s = normalizeScope(scope, { kind: 'all' });
  if (s.kind === 'all') return true;
  if (s.kind === 'project') return task.projectId === s.projectId;
  if (s.kind === 'agents' || s.kind === 'bot') return s.botIds.includes(task.botId);
  if (s.kind === 'tasks') return s.taskIds.includes(task.id);
  return true;
}

export function afkAllowsTask(work, task) {
  if (!work.afk.enabled) return false;
  if (work.afk.until && Date.parse(work.afk.until) <= Date.now()) return false;
  return isTaskInScope(work, task, work.afk.scope);
}

/** Reset checklist items that were mid-flight when a task is resumed. */
export function markTaskRunning(state, taskId) {
  const task = taskById(state, taskId);
  if (!task) return null;
  task.status = 'running';
  task.startedAt = task.startedAt || nowIso();
  task.attempts += 1;
  task.interruptedAt = null;
  task.note = '';
  task._bootChecked = false;
  task.updatedAt = nowIso();
  if (!task.ephemeral) {
    addTimeline(state, { type: 'task_started', title: `Started: ${task.title}`, taskId: task.id, projectId: task.projectId, botId: task.botId });
  }
  return task;
}

export function finishTask(state, taskId, { ok = true, summary = '', result = '', error = '', tests = [], files = [] } = {}) {
  const task = taskById(state, taskId);
  if (!task) return null;
  if (task.status === 'cancelled' || task.status === 'paused') {
    task.summary = summary || task.summary;
    task.updatedAt = nowIso();
    return task;
  }
  task.completedAt = nowIso();
  task.updatedAt = nowIso();
  task._bootChecked = true;
  if (ok) {
    task.status = 'completed';
    task.summary = cleanText(summary, 4000, '');
    task.result = cleanText(result, 8000, '');
    task.error = '';
    if (Array.isArray(tests) && tests.length) task.tests = tests;
    if (Array.isArray(files) && files.length) task.files = [...new Set([...task.files, ...files])];
  } else {
    task.status = 'failed';
    task.error = cleanText(error, 1200, 'The task did not finish.');
    task.summary = cleanText(summary, 4000, '');
  }
  if (!task.ephemeral) {
    addTimeline(state, {
      type: ok ? 'task_completed' : 'task_failed',
      title: ok ? `Completed: ${task.title}` : `Failed: ${task.title}`,
      detail: ok ? task.summary.slice(0, 500) : task.error,
      taskId: task.id,
      projectId: task.projectId,
      botId: task.botId,
    });
  }
  return task;
}

/** Build the final report for a task from its real recorded state. */
export function buildTaskReport(state, taskId) {
  const task = taskById(state, taskId);
  if (!task) return null;
  const w = workOf(state);
  const deliverables = w.deliverables.filter((d) => d.taskId === task.id);
  const recoveries = w.recoveries.filter((r) => r.taskId === task.id);
  const decisions = w.decisions.filter((d) => d.taskId === task.id);
  const report = {
    id: uid('rpt_'),
    taskId: task.id,
    title: task.title,
    botId: task.botId,
    botName: task.botName || (task.botId ? botNameOf(state, task.botId) : null),
    status: task.status,
    requested: task.objective || task.instructions,
    requirements: task.requirements,
    implemented: task.checklist.map((c) => ({ title: c.title, status: c.status, note: c.note || c.detail })),
    summary: task.summary || '',
    result: task.result || '',
    files: [...new Set([...task.files, ...deliverables.map((d) => d.path).filter(Boolean)])],
    deliverables: deliverables.map((d) => ({ kind: d.kind, name: d.name, path: d.path, status: d.status })),
    tests: task.tests,
    decisions: decisions.map((d) => ({ text: d.text, reason: d.reason, automatic: d.automatic })),
    recoveries: recoveries.map((r) => ({ at: r.at, pattern: r.pattern, outcome: r.outcome })),
    limitations: [...task.knownProblems, ...(task.error ? [task.error] : [])],
    nextSteps: task.nextSteps || [],
    createdAt: task.createdAt,
    completedAt: task.completedAt || null,
    at: nowIso(),
  };
  w.reports.push(report);
  if (w.reports.length > 60) w.reports.splice(0, w.reports.length - 60);
  return report;
}

/* ------------------------------------------------------------------ */
/* Checkpoints                                                         */
/* ------------------------------------------------------------------ */

export function saveCheckpoint(state, taskId, label = 'Checkpoint', extra = {}) {
  const task = taskById(state, taskId);
  if (!task) return null;
  const w = workOf(state);
  const session = state.sessions?.find?.((s) => s.id === task.sessionId) || null;
  const cp = {
    id: uid('ckp_'),
    at: nowIso(),
    taskId: task.id,
    projectId: task.projectId,
    botId: task.botId,
    label: cleanText(label, 200, 'Checkpoint'),
    snapshot: {
      objective: task.objective,
      requirements: task.requirements.slice(),
      instructions: task.instructions,
      checklist: task.checklist.map((c) => ({ ...c, subtasks: c.subtasks.map((s) => ({ ...s })) })),
      decisions: task.decisions.slice(-20),
      files: task.files.slice(),
      knownProblems: task.knownProblems.slice(),
      sessionId: task.sessionId,
      sessionMessageIndex: session ? session.messages.length : null,
      summary: task.summary || '',
      ...(extra.snapshot || {}),
    },
  };
  w.checkpoints.push(cp);
  if (w.checkpoints.length > MAX_CHECKPOINTS) w.checkpoints.splice(0, w.checkpoints.length - MAX_CHECKPOINTS);
  addTimeline(state, { type: 'checkpoint', title: `Checkpoint: ${cp.label}`, taskId: task.id, botId: task.botId, detail: cp.id });
  return cp;
}

export function restoreCheckpoint(state, checkpointId, { resume = true } = {}) {
  const w = workOf(state);
  const cp = w.checkpoints.find((c) => c.id === checkpointId);
  if (!cp) return null;
  const task = taskById(state, cp.taskId);
  if (!task) return null;
  const s = cp.snapshot || {};
  task.objective = s.objective ?? task.objective;
  if (Array.isArray(s.requirements)) task.requirements = s.requirements.slice();
  if (typeof s.instructions === 'string') task.instructions = s.instructions;
  if (Array.isArray(s.checklist)) task.checklist = s.checklist.map((c, i) => normalizeCheckItem(c, i));
  if (Array.isArray(s.files)) task.files = s.files.slice();
  if (Array.isArray(s.knownProblems)) task.knownProblems = s.knownProblems.slice();
  if (typeof s.summary === 'string') task.summary = s.summary;
  // Restore the plan, retaining later decisions and the chat transcript.
  updateTask(state, task.id, {}, { timeline: false });
  if (resume && !['running', 'completed', 'cancelled'].includes(task.status)) {
    task.status = 'queued';
    task.autoStart = true;
  }
  addTimeline(state, { type: 'checkpoint_restored', title: `Restored checkpoint: ${cp.label}`, taskId: task.id, botId: task.botId });
  return task;
}

/* ------------------------------------------------------------------ */
/* Questions and approvals                                             */
/* ------------------------------------------------------------------ */

export function normalizeQuestionSpec(input = {}, { title = '', message = '', important = false } = {}) {
  const rawList = Array.isArray(input.questions) ? input.questions : input.question ? [input] : [];
  const questions = rawList.map((q, i) => normalizeQuestionItem(q, i));
  return {
    title: cleanText(input.title || title, 200, 'A quick question'),
    message: cleanText(input.message || message, 2000, ''),
    important: input.important === true || important === true,
    questions,
  };
}

export function createQuestion(state, spec = {}) {
  const w = workOf(state);
  const task = spec.taskId ? taskById(state, spec.taskId) : null;
  // Prevent duplicate unresolved questions for the same task + prompt.
  const firstPrompt = spec.questions?.[0]?.prompt || '';
  const dup = w.questions.find(
    (q) => q.status === 'open' && q.taskId === (spec.taskId || null) && q.title === cleanText(spec.title, 200, 'A quick question') && q.questions?.[0]?.prompt === firstPrompt,
  );
  if (dup) return dup;
  const q = normalizeQuestion({
    id: uid('q_'),
    taskId: spec.taskId || null,
    projectId: spec.projectId || task?.projectId || null,
    botId: spec.botId || task?.botId || null,
    sessionId: spec.sessionId || task?.sessionId || null,
    title: spec.title,
    message: spec.message,
    important: spec.important === true,
    questions: spec.questions,
    status: 'open',
    createdAt: nowIso(),
  });
  w.questions.push(q);
  if (w.questions.length > MAX_QUESTIONS) w.questions.splice(0, w.questions.length - MAX_QUESTIONS);
  addTimeline(state, {
    type: 'question_asked',
    title: `Question for you: ${q.title}`,
    detail: q.questions.map((x) => x.prompt).join(' · ').slice(0, 400),
    taskId: q.taskId,
    projectId: q.projectId,
    botId: q.botId,
  });
  if (q.important) {
    addApproval(state, {
      kind: 'question',
      title: q.title,
      detail: q.message || q.questions.map((x) => x.prompt).join('\n'),
      taskId: q.taskId,
      projectId: q.projectId,
      botId: q.botId,
      questionId: q.id,
    });
  }
  notify(state, {
    kind: 'question',
    level: q.important ? 'warn' : 'info',
    title: q.important ? `Approval needed: ${q.title}` : `Question: ${q.title}`,
    body: q.message || q.questions.map((x) => x.prompt).join(' · '),
    taskId: q.taskId,
    projectId: q.projectId,
    botId: q.botId,
    questionId: q.id,
  });
  return q;
}

/** Pick a reasonable default for AFK auto-resolution (never for important). */
export function defaultAnswerForQuestion(q) {
  const answers = {};
  const notes = [];
  for (const item of q.questions || []) {
    let val = item.recommended ?? item.default ?? null;
    if (item.type === 'single' || item.type === 'dropdown') {
      if (val == null) val = item.options[0]?.value ?? '';
    } else if (item.type === 'multi') {
      if (Array.isArray(val) && val.length) val = val.slice();
      else {
        const rec = item.options.filter((o) => o.recommended).map((o) => o.value);
        val = rec.length ? rec : item.options.length ? [item.options[0].value] : [];
      }
    } else if (item.type === 'confirm') {
      if (val == null) val = item.options[0]?.value ?? 'yes';
    } else if (item.type === 'slider' || item.type === 'number') {
      if (val == null || !Number.isFinite(Number(val))) val = Math.round((Number(item.min) + Number(item.max)) / 2);
      else val = Number(val);
    } else if (item.type === 'color') {
      if (val == null) val = '#6c5ce7';
    } else if (item.type === 'date') {
      if (val == null) val = new Date().toISOString().slice(0, 10);
    } else if (item.type === 'text') {
      if (val == null) val = item.placeholder || '';
    }
    answers[item.id] = val;
    if (val != null && val !== '') notes.push(`${item.prompt}: ${Array.isArray(val) ? val.join(', ') : val}`);
  }
  return { answers, summary: notes.join('; ') };
}

export function answerQuestion(state, id, answers = {}, { by = 'user', automatic = false, summary = '' } = {}) {
  const w = workOf(state);
  const q = w.questions.find((x) => x.id === id);
  if (!q) return null;
  const clean = {};
  for (const item of q.questions) {
    let v = answers[item.id];
    if (Array.isArray(item.options) && item.options.length && item.type === 'single') {
      // Accept option value or label.
      const opt = item.options.find((o) => o.value === v || o.label === v);
      if (opt) v = opt.value;
    }
    if (item.type === 'multi') {
      const arr = Array.isArray(v) ? v : v == null || v === '' ? [] : [v];
      v = arr.map((x) => item.options.find((o) => o.value === x || o.label === x)?.value ?? x);
    }
    if (item.type === 'confirm' && typeof v === 'boolean') v = v ? 'yes' : 'no';
    clean[item.id] = v ?? null;
  }
  q.answers = clean;
  q.status = automatic ? 'auto' : 'answered';
  q.answeredAt = nowIso();
  q.answeredBy = by;
  q.answerSummary = cleanText(summary, 1200, '');
  // Resolve any linked approval.
  for (const a of w.approvals) {
    if (a.questionId === q.id && a.status === 'pending') {
      a.status = 'answered';
      a.resolvedAt = nowIso();
      a.resolvedBy = by;
      a.decision = 'answered';
    }
  }
  const formatted = formatAnswers(q);
  if (automatic) {
    addDecision(state, {
      taskId: q.taskId,
      projectId: q.projectId,
      botId: q.botId,
      text: `${q.title}: ${formatted}`,
      reason: 'Resolved automatically in AFK Mode using the recommended/default option.',
      automatic: true,
    });
  }
  addTimeline(state, {
    type: automatic ? 'question_auto_answered' : 'question_answered',
    title: `${automatic ? 'Auto-resolved' : 'Answered'}: ${q.title}`,
    detail: formatted,
    taskId: q.taskId,
    projectId: q.projectId,
    botId: q.botId,
  });
  // Any task waiting on this question becomes runnable again.
  if (q.taskId) {
    const task = taskById(state, q.taskId);
    if (task && (task.status === 'awaiting_approval' || task.status === 'blocked') && task.awaitingQuestionId === q.id) {
      task.awaitingQuestionId = null;
      task.status = 'queued';
      task.autoStart = true;
      task.note = 'Answer received — continuing.';
      task.resumePrompt = `${questionCardForModel(q, { auto: automatic })}\n\nContinue the task from where you left off. Do not redo completed steps.`;
      task.updatedAt = nowIso();
    }
  }
  return q;
}

export function dismissQuestion(state, id, { by = 'user', note = '' } = {}) {
  const w = workOf(state);
  const q = w.questions.find((x) => x.id === id);
  if (!q) return null;
  if (q.status === 'open') {
    q.status = 'dismissed';
    q.answeredAt = nowIso();
    q.answeredBy = by;
    q.answerSummary = cleanText(note, 600, 'Dismissed by user');
    for (const a of w.approvals) {
      if (a.questionId === q.id && a.status === 'pending') {
        a.status = 'dismissed';
        a.resolvedAt = nowIso();
        a.resolvedBy = by;
        a.decision = 'dismissed';
      }
    }
    addTimeline(state, { type: 'question_dismissed', title: `Question dismissed: ${q.title}`, detail: q.answerSummary, taskId: q.taskId, projectId: q.projectId, botId: q.botId });
    if (q.taskId) {
      const task = taskById(state, q.taskId);
      if (task && task.awaitingQuestionId === q.id) {
        task.awaitingQuestionId = null;
        task.status = 'queued';
        task.autoStart = true;
        task.note = 'Question dismissed — continuing with best judgment.';
        task.resumePrompt = `The user dismissed the question "${q.title}"${note ? ` with note: ${note}` : ''}. Do not ask it again; continue the task with your best judgment and state the assumption you made.`;
        task.updatedAt = nowIso();
      }
    }
  }
  return q;
}

export function formatAnswers(q) {
  if (!q) return '';
  return (q.questions || [])
    .map((item) => {
      const v = q.answers?.[item.id];
      let label = v;
      if (Array.isArray(v)) label = v.join(', ');
      if (v == null || v === '') label = '(skipped)';
      return `${item.prompt} → ${label}`;
    })
    .join('\n');
}

export function addApproval(state, spec = {}) {
  const w = workOf(state);
  const dup = w.approvals.find(
    (a) => a.status === 'pending' && a.kind === (spec.kind || 'decision') && a.taskId === (spec.taskId || null) && a.title === cleanText(spec.title, 200, 'Approval needed'),
  );
  if (dup) return dup;
  const a = {
    id: uid('apv_'),
    kind: spec.kind || 'decision',
    status: 'pending',
    title: cleanText(spec.title, 200, 'Approval needed'),
    detail: cleanText(spec.detail, 2000, ''),
    taskId: spec.taskId || null,
    projectId: spec.projectId || null,
    botId: spec.botId || null,
    questionId: spec.questionId || null,
    createdAt: nowIso(),
    resolvedAt: null,
    resolvedBy: null,
    decision: null,
    payload: spec.payload && typeof spec.payload === 'object' ? spec.payload : null,
  };
  w.approvals.push(a);
  if (w.approvals.length > 200) w.approvals.splice(0, w.approvals.length - 200);
  addTimeline(state, { type: 'approval_requested', title: `Approval requested: ${a.title}`, detail: a.detail, taskId: a.taskId, projectId: a.projectId, botId: a.botId });
  notify(state, { kind: 'approval', level: 'warn', title: `Approval needed: ${a.title}`, body: a.detail, taskId: a.taskId, projectId: a.projectId, botId: a.botId, approvalId: a.id });
  return a;
}

export function resolveApproval(state, id, { decision = 'denied', by = 'user', note = '' } = {}) {
  const w = workOf(state);
  const a = w.approvals.find((x) => x.id === id);
  if (!a) return null;
  if (a.status !== 'pending') return a;
  a.status = decision === 'approved' ? 'approved' : 'denied';
  a.decision = decision;
  a.resolvedAt = nowIso();
  a.resolvedBy = by;
  a.note = cleanText(note, 600, '');
  if (a.kind === 'tool' && a.payload?.approvalId) {
    // Live tool approvals are resolved through the existing /api/approve path.
  }
  if (a.questionId && decision !== 'approved') {
    const q = w.questions.find((x) => x.id === a.questionId);
    if (q && q.status === 'open') {
      q.status = 'dismissed';
      q.answeredAt = nowIso();
    }
  }
  // Non-question approvals (tool/decision/loop) resume the waiting task.
  if (a.taskId && !a.questionId) {
    const task = taskById(state, a.taskId);
    if (task && decision === 'approved' && a.kind === 'tool' && a.payload?.tool) {
      // One-shot grant so the resumed background run may use the approved tool.
      task.grantedTools = [...(task.grantedTools || []), { tool: String(a.payload.tool), args: a.payload.args ?? null }];
    }
    if (task && task.status === 'awaiting_approval' && task.awaitingApprovalId === a.id) {
      task.awaitingApprovalId = null;
      task.status = 'queued';
      task.autoStart = true;
      task.note = decision === 'approved' ? 'Approved — continuing.' : 'Request denied — continuing without it.';
      task.resumePrompt = decision === 'approved'
        ? `The user approved your request "${a.title}"${note ? ` (note: ${note})` : ''}. Continue the task.`
        : `The user denied your request "${a.title}"${note ? ` (note: ${note})` : ''}. Do not repeat that request; continue the task without it (or finish and report the limitation).`;
      task.updatedAt = nowIso();
    }
  }
  addTimeline(state, { type: 'approval_resolved', title: `Approval ${a.status}: ${a.title}`, detail: a.note, taskId: a.taskId, projectId: a.projectId, botId: a.botId });
  return a;
}

export function questionCardForModel(q, { auto = false } = {}) {
  if (auto) {
    const summary = q.answerSummary || formatAnswers(q).replace(/\n/g, '; ');
    return `Question auto-resolved while AFK Mode is on (recorded as a decision): ${summary}`;
  }
  return `User answered "${q.title}":\n${formatAnswers(q)}`;
}

/* ------------------------------------------------------------------ */
/* Live message classification                                         */
/* ------------------------------------------------------------------ */

const QUESTION_START =
  /^(how|what|where|when|why|who|which|is|are|was|were|did|do|does|can|could|would|will|have|has|any|status|progress|update|show me|tell me|give me (a|an|the)? ?(status|update|summary|progress)|what'?s|how'?s|how much|how many|how far|are we|is it)\b/i;
const ADDITIONAL_HINT =
  /\b(also|and also|as well|additionally|on top of that|while you'?re at it|one more thing|another (task|assignment|job|thing|request)|after that,? (?:also )?|plus,? (?:please )?)\b/i;
const CANCEL_HINT =
  /\b(cancel|stop|abort|scrap|drop|kill|never ?mind|forget about)\b/i;
const URGENT_HINT =
  /\b(stop (?:modifying|changing|building|editing|working on|touching)|use the backup|do not touch|don'?t touch|don'?t modify|revert|roll ?back|undo (?:the|that|this)|immediately|right now|asap|urgent|emergency|hold off|pause everything|pause the|halt)\b/i;
const INFO_HINT =
  /\b(remember (?:that|to)?|note that|keep in mind|for (?:your )?context|fyi|from now on|the game takes place|our convention|we (?:always|never|use)|don'?t forget)\b/i;
const MODIFY_HINT =
  /\b(make (?:it|the|this)|change (?:the|it|this)|update (?:the|it|this)|modify|adjust|increase|decrease|bigger|smaller|taller|shorter|add (?:a|an|the|some|more)|remove (?:the|a|that)|rename|move (?:the|it)|replace|instead|switch (?:the|it|to)|prioritize|focus on|use (?:a|an|the) )\b/i;

/**
 * Classify a message sent to an agent that is currently working.
 * Returns { kind, ack, scope, targetText, urgent, priority, title }.
 * kind: modify | add | question | info | correction | cancel | pause
 */
export function classifyLiveMessage(rawText, { activeTask = null, tasks = [] } = {}) {
  const text = String(rawText ?? '').trim();
  const lower = text.toLowerCase();
  const currentTitle = activeTask?.title || 'the current task';

  // Cancellation / pause — check target. A bare "pause" (or "pause the
  // current task") is a pause request, not a cancellation.
  const pauseRequest = /^pause\b/i.test(lower) || /\bpause (?:it|this|that|the current task|the task|the assignment|everything)\b/i.test(lower);
  if ((CANCEL_HINT.test(lower) || pauseRequest) && !/^stop (?:and|to) (?:think|worry)/i.test(lower)) {
    const isPause = (/\bpause\b/i.test(lower) || pauseRequest) && !/\bcancel|abort|scrap|drop|never ?mind\b/i.test(lower);
    // "stop doing X" / "stop modifying X" is an urgent correction, not a cancel.
    const correctionLike = /\b(stop (?:modifying|changing|building|editing|working on|touching|using)|pause (?:modifying|changing|editing|building|touching|using)|don'?t (?:touch|modify|change)|use the backup|instead)\b/i.test(lower);
    if (!correctionLike) {
      const other = tasks.find(
        (t) =>
          t.id !== activeTask?.id &&
          !TERMINAL_STATUSES.includes(t.status) &&
          t.title &&
          lower.includes(t.title.toLowerCase().slice(0, Math.min(18, t.title.length))),
      );
      if (other) {
        return {
          kind: isPause ? 'pause_task' : 'cancel_task',
          ack: `${isPause ? 'Pausing' : 'Cancelling'} task: ${other.title}. Current work continues.`,
          targetTaskId: other.id,
          targetText: other.title,
          urgent: false,
        };
      }
      const everything = /\b(everything|all tasks|all assignments|all work|the whole project|everything else)\b/i.test(lower);
      if (!everything && /\b(cancel|stop|abort|scrap|drop)\b/i.test(lower) && !/\b(current|this|that|the task|the assignment|it)\b/i.test(lower) && activeTask) {
        // Ambiguous "cancel X" with no matching task: treat as cancelling current.
      }
      return {
        kind: isPause ? 'pause' : 'cancel',
        ack: isPause
          ? 'Pausing the current task at the next safe checkpoint.'
          : 'Stopping the current task at the next safe checkpoint. Completed work is preserved.',
        scope: everything ? 'all' : 'current',
        targetText: currentTitle,
        urgent: true,
      };
    }
  }

  // Questions that ask for status / progress.
  const looksLikeQuestion = /\?\s*$/.test(text) || QUESTION_START.test(text);
  const asksAction = /^(please\s+)?(also\s+)?(add|create|make|build|write|generate|list|name|design|prepare|draft|fix|update|change|remove|rename|move|refactor|test|research|find|plan)\b/i.test(text);
  const asksAboutWork = /\b(how much|how many|how far|what(?:'s| is| are) you (?:doing|working)|what are you (?:doing|working)|progress|status|finished|done|complete|remaining|left|current(?:ly)? (?:doing|working|on)|working on|update me|where are you)\b/i.test(lower);
  if (looksLikeQuestion && !asksAction && !ADDITIONAL_HINT.test(lower)) {
    return {
      kind: 'question',
      ack: 'Answering your question using the current project state — work continues.',
      urgent: false,
    };
  }

  // Urgent corrections.
  if (URGENT_HINT.test(lower)) {
    return {
      kind: 'correction',
      ack: 'Urgent correction received — pausing the affected step at a safe checkpoint and applying it.',
      urgent: true,
      priority: 'urgent',
    };
  }

  // Additional assignments.
  if (ADDITIONAL_HINT.test(lower)) {
    const cleaned = text
      .replace(/^(and\s+)?(also|additionally|plus|on top of that|while you'?re at it)[,:]?\s*/i, '')
      .trim();
    return {
      kind: 'add',
      ack: 'Added to the task queue — the current assignment continues.',
      title: cleanText(cleaned, 70, 'Additional assignment'),
      instructions: cleaned || text,
      urgent: false,
    };
  }

  // Information / context update.
  if (INFO_HINT.test(lower)) {
    return {
      kind: 'info',
      ack: 'Context updated for this project and affected work.',
      urgent: false,
    };
  }

  // Modification to the current assignment.
  if (MODIFY_HINT.test(lower) || /\b(change|update|make|add|remove|use|focus|prioritize|reduce|expand|bigger|smaller|style|detail)\b/i.test(lower)) {
    return {
      kind: 'modify',
      ack: 'Current task updated — revising the plan while keeping completed work.',
      urgent: false,
      priority: /\b(prioritize|urgent|first|important)\b/i.test(lower) ? 'high' : null,
    };
  }

  // Imperative new request while working → treat as an additional assignment.
  if (asksAction) {
    return {
      kind: 'add',
      ack: 'Added to the task queue — the current assignment continues.',
      title: cleanText(text, 70, 'Additional assignment'),
      instructions: text,
      urgent: false,
    };
  }

  // Default: additional context/instruction for the current task.
  return {
    kind: 'info',
    ack: 'Instructions received — added to the current task context.',
    urgent: false,
  };
}

/* ------------------------------------------------------------------ */
/* Anti-loop detection                                                 */
/* ------------------------------------------------------------------ */

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  return `{${Object.keys(value)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
    .join(',')}}`;
}

function normalizeValueForFingerprint(key, v) {
  if (typeof v !== 'string') return v;
  let s = v.replace(/\r\n/g, '\n').trim();
  if (key === 'command' || key === 'cmd') s = s.replace(/\s+/g, ' ').toLowerCase();
  else if (key === 'path' || key === 'file' || key === 'url') s = s.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  else s = s.replace(/[ \t]+/g, ' ');
  return s;
}

function normalizeArgsForFingerprint(args) {
  let obj = args;
  if (typeof args === 'string') {
    try {
      obj = JSON.parse(args || '{}');
    } catch {
      obj = { raw: args };
    }
  }
  if (!obj || typeof obj !== 'object') return stableStringify(obj);
  const out = {};
  for (const k of Object.keys(obj).sort()) {
    const v = obj[k];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v === 'string') out[k] = normalizeValueForFingerprint(k, v);
    else if (Array.isArray(v)) out[k] = v.map((x) => (typeof x === 'string' ? x.trim() : x));
    else if (typeof v === 'object') out[k] = normalizeArgsForFingerprint(v);
    else out[k] = v;
  }
  return stableStringify(out);
}

export function toolFingerprint(name, args) {
  return `${String(name || '').toLowerCase()}|${normalizeArgsForFingerprint(args)}`;
}

function resultSignature(result) {
  const s = String(result ?? '').replace(/\r\n/g, '\n').trim();
  if (!s) return '';
  // Keep error identity but collapse volatile details (timestamps, line numbers).
  const isErr = /^error:/i.test(s);
  // Preserve changed line numbers and progress counts in successful output.
  return isErr ? 'err:' + s.replace(/\d+/g, '#').slice(0, 600) : 'ok:' + s;
}

/**
 * Detect unproductive repetition. Distinguishes identical/semantically equal
 * calls (flagged) from legitimate sequential work with different arguments.
 */
export function createLoopDetector({ retryLimit = 2 } = {}) {
  const history = [];
  let recoveries = 0;
  let lastReviewAt = 0;
  let streak = 0;
  const reviewed = new Map(); // fingerprint -> count of reviews already issued
  return {
    get recoveries() {
      return recoveries;
    },
    get maxRecoveries() {
      return Math.max(0, Number(retryLimit) || 0);
    },
    observe({ name, args, result, ok = true }) {
      const fp = toolFingerprint(name, args);
      const rsig = resultSignature(result);
      streak = history.at(-1)?.name === name ? streak + 1 : 1;
      history.push({ name, fp, rsig, ok });
      if (history.length > 24) history.shift();
      const recent = history.slice(-4);
      let pattern = null;
      let reason = '';
      // 3 consecutive identical calls (same tool + semantically equal args).
      if (history.length >= 3) {
        const last3 = history.slice(-3);
        if (last3.every((h) => h.fp === fp)) {
          pattern = 'repeat_identical';
          reason = `The same ${name} call with equivalent arguments ran 3 times in a row.`;
        } else if (last3.every((h) => !h.ok)) {
          pattern = 'repeat_errors';
          reason = `The last 3 tool calls all failed.`;
        } else if (last3.every((h) => h.rsig === rsig && h.rsig.length > 12)) {
          pattern = 'repeat_result';
          reason = `The last 3 tool calls returned the same unchanged result.`;
        }
      }
      // A → B → A → B alternation.
      if (!pattern && recent.length === 4) {
        const [a, b, c, d] = recent;
        if (a.fp === c.fp && b.fp === d.fp && a.fp !== b.fp && a.rsig === c.rsig && b.rsig === d.rsig) {
          pattern = 'alternating';
          reason = `The agent is alternating between ${a.name} and ${b.name} without making progress.`;
        }
      }
      const latest = history.slice(-3);
      const changing = latest.length === 3 && latest.every(h => h.ok && h.rsig) &&
        new Set(latest.map(h => h.rsig)).size === 3;
      // Progress audits do not consume recovery attempts. Changing output from
      // polling is allowed until the normal turn limit, never an infinite loop.
      if (pattern === 'repeat_identical' && changing) {
        return streak % 3 === 0 ? { action: 'review', pattern, reason: 'Repeated call with changing results. Verify progress before continuing.', productive: true, fp } : { action: 'continue', fp };
      }
      if (!pattern) return { action: 'continue', fp, audit: streak % 3 === 0 && changing, productive: ok };

      const seen = reviewed.get(fp) || 0;
      if (recoveries >= this.maxRecoveries || seen >= Math.max(1, this.maxRecoveries)) {
        return { action: 'block', pattern, reason, fp, recoveries, maxRecoveries: this.maxRecoveries };
      }
      reviewed.set(fp, seen + 1);
      recoveries += 1;
      lastReviewAt = Date.now();
      return {
        action: 'review',
        pattern,
        reason,
        fp,
        recovery: recoveries,
        maxRecoveries: this.maxRecoveries,
        lastReviewAt,
      };
    },
    reset() {
      history.length = 0;
      streak = 0;
    },
  };
}

export function reviewPromptForLoop(info, { originalRequest = '', plan = '' } = {}) {
  return [
    '[AUTOMATIC PROGRESS REVIEW — the system detected a possible tool loop]',
    `Detection: ${info.reason}`,
    originalRequest ? `Original request: ${originalRequest.slice(0, 1500)}` : '',
    plan ? `Current plan:\n${plan.slice(0, 1500)}` : '',
    'Pause and review:',
    '1. Re-read the original request and current checklist above.',
    '2. Look at the previous three tool calls and their results.',
    '3. Decide whether real progress was made. If the calls were legitimate and each produced new information, say so briefly and continue.',
    '4. Otherwise stop repeating the ineffective action, explain the likely cause, and try a materially different approach (or ask the user / mark the task blocked if genuinely stuck).',
    '5. Never repeat the same failing command or recreate something that already succeeded.',
    'Do not discard completed work. Keep your reply short.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function recordRecovery(state, rec = {}) {
  const w = workOf(state);
  const entry = {
    id: uid('rcv_'),
    at: nowIso(),
    taskId: rec.taskId || null,
    botId: rec.botId || null,
    tool: rec.tool || null,
    pattern: rec.pattern || 'repeat_identical',
    reason: cleanText(rec.reason, 400, ''),
    attempt: rec.attempt || 1,
    maxAttempts: rec.maxAttempts || 3,
    outcome: rec.outcome || 'reviewing',
    detail: cleanText(rec.detail, 800, ''),
  };
  w.recoveries.push(entry);
  if (w.recoveries.length > MAX_RECOVERIES) w.recoveries.splice(0, w.recoveries.length - MAX_RECOVERIES);
  const task = entry.taskId ? taskById(state, entry.taskId) : null;
  if (task) {
    task.loopRecoveries += 1;
    task.updatedAt = nowIso();
  }
  addTimeline(state, {
    type: 'recovery',
    title: `Loop recovery: ${entry.outcome}`,
    detail: entry.reason,
    taskId: entry.taskId,
    botId: entry.botId,
    meta: { pattern: entry.pattern, attempt: entry.attempt },
  });
  return entry;
}

/* ------------------------------------------------------------------ */
/* AFK mode and lock-in                                                */
/* ------------------------------------------------------------------ */

export function configureAfk(state, { scope, settings } = {}) {
  const { afk } = workOf(state);
  if (scope) afk.scope = normalizeScope(scope, afk.scope);
  Object.assign(afk.settings, settings);
  afk.settings.maxDurationMin = clampNum(afk.settings.maxDurationMin, 1, 1440, 480);
  if (afk.enabled && settings?.maxDurationMin != null) {
    afk.until = new Date(Date.parse(afk.sessionStartedAt) + afk.settings.maxDurationMin * 60000).toISOString();
  }
  return afk;
}

export function enableAfk(state, { scope, settings = {}, until = null } = {}) {
  const w = workOf(state);
  configureAfk(state, { scope, settings });
  if (w.afk.enabled) return w.afk;
  const now = nowIso();
  w.afk.enabled = true;
  w.afk.tokensUsed = 0;
  w.afk.stoppedReason = null;
  w.afk.activatedAt = now;
  w.afk.sessionStartedAt = now;
  w.afk.until = until || new Date(Date.now() + w.afk.settings.maxDurationMin * 60_000).toISOString();
  addTimeline(state, { type: 'afk_started', title: 'AFK Mode enabled', detail: `Scope: ${w.afk.scope.kind}${w.afk.until ? ` · until ${w.afk.until}` : ''}` });
  notify(state, { kind: 'afk', title: 'AFK Mode on', body: 'Agents will keep working autonomously within their permissions and limits.' });
  return w.afk;
}

export function disableAfk(state, { reason = 'Turned off by user' } = {}) {
  const w = workOf(state);
  const was = w.afk.enabled;
  w.afk.enabled = false;
  w.afk.stoppedReason = reason;
  const report = was ? buildAfkReport(state, { reason }) : null;
  if (report) {
    w.afk.sessions.push({
      id: report.id,
      startedAt: report.startedAt,
      endedAt: report.endedAt,
      reason,
      completed: report.tasksCompleted.length,
      running: report.tasksRunning.length,
      blocked: report.tasksBlocked.length,
      questions: report.questionsAwaiting.length,
    });
    if (w.afk.sessions.length > 40) w.afk.sessions.splice(0, w.afk.sessions.length - 40);
    w.reports.push(report);
    if (w.reports.length > 60) w.reports.splice(0, w.reports.length - 60);
    addTimeline(state, { type: 'afk_ended', title: 'AFK Mode ended', detail: `${reason} · ${report.tasksCompleted.length} completed, ${report.tasksBlocked.length} blocked` });
  }
  return { afk: w.afk, report };
}

export function buildAfkReport(state, { reason = '' } = {}) {
  const w = workOf(state);
  const start = w.afk.sessionStartedAt ? Date.parse(w.afk.sessionStartedAt) : 0;
  const since = (iso) => !start || (iso && Date.parse(iso) >= start);
  const tasks = w.tasks.filter(t => (t.afk || t.source === 'afk') &&
    (since(t.updatedAt) || since(t.completedAt) || since(t.createdAt) || ['running', 'queued'].includes(t.status)));
  const taskIds = new Set(tasks.map(t => t.id));
  const tasksCompleted = tasks.filter((t) => t.status === 'completed' && since(t.completedAt)).map((t) => ({ id: t.id, title: t.title, botId: t.botId, summary: t.summary }));
  const tasksRunning = tasks.filter((t) => t.status === 'running').map((t) => ({ id: t.id, title: t.title, botId: t.botId }));
  const tasksQueued = tasks.filter((t) => t.status === 'queued').map((t) => ({ id: t.id, title: t.title, botId: t.botId }));
  const tasksBlocked = tasks.filter((t) => ['blocked', 'failed', 'awaiting_approval'].includes(t.status)).map((t) => ({ id: t.id, title: t.title, botId: t.botId, error: t.error || '' }));
  const questionsAwaiting = w.questions.filter((q) => taskIds.has(q.taskId) && q.status === 'open' && since(q.createdAt)).map((q) => ({ id: q.id, title: q.title, taskId: q.taskId, important: q.important }));
  const autoDecisions = w.decisions.filter((d) => d.automatic && since(d.at));
  const recoveries = w.recoveries.filter((r) => since(r.at));
  const deliverables = w.deliverables.filter((d) => since(d.at));
  const timeline = w.timeline.filter((e) => since(e.at));
  const filesChanged = [...new Set([...deliverables.map((d) => d.path).filter(Boolean), ...tasks.flatMap((t) => t.files || [])])];
  const problemsResolved = recoveries.filter((r) => r.outcome === 'recovered');
  const problems = recoveries.filter((r) => r.outcome !== 'recovered');
  const tests = tasks.flatMap((t) => (t.tests || []).map((x) => ({ taskId: t.id, ...(typeof x === 'string' ? { name: x } : x) })));
  return {
    id: uid('rpt_'),
    kind: 'afk',
    durationMs: start ? Math.max(0, Date.now() - start) : 0,
    tokensUsed: Number(w.afk.tokensUsed) || 0,
    questionsAnswered: w.questions.filter(q => taskIds.has(q.taskId) && q.status === 'auto' && since(q.answeredAt)).map(q => ({ id: q.id, title: q.title })),
    startedAt: w.afk.sessionStartedAt || w.afk.activatedAt || nowIso(),
    endedAt: nowIso(),
    reason,
    tasksCompleted,
    tasksRunning,
    tasksQueued,
    tasksBlocked,
    questionsAwaiting,
    decisions: autoDecisions.map((d) => ({ at: d.at, text: d.text, reason: d.reason, botId: d.botId })),
    recoveries: recoveries.map((r) => ({ at: r.at, pattern: r.pattern, outcome: r.outcome, reason: r.reason })),
    problemsEncountered: problems.map((r) => ({ at: r.at, reason: r.reason, outcome: r.outcome })),
    problemsResolved: problemsResolved.map((r) => ({ at: r.at, reason: r.reason, outcome: r.outcome })),
    deliverables: deliverables.map((d) => ({ kind: d.kind, name: d.name, path: d.path, taskId: d.taskId })),
    filesChanged,
    tests,
    timeline: timeline.slice(-80).map((e) => ({ at: e.at, type: e.type, title: e.title, detail: e.detail, taskId: e.taskId })),
    usage: { ...w.usage },
    remaining: tasksQueued.map((t) => t.title),
    at: nowIso(),
  };
}

export function startLockIn(state, opts = {}) {
  const w = workOf(state);
  const scope = normalizeScope(opts.scope || { kind: 'all' }, { kind: 'all' });
  let taskIds = asArray(opts.taskIds || scope.taskIds).map(String);
  // If no explicit tasks, lock in every open task in scope.
  if (!taskIds.length) {
    taskIds = w.tasks
      .filter((t) => !TERMINAL_STATUSES.includes(t.status) && isTaskInScope(w, t, scope))
      .map((t) => t.id);
  }
  const now = nowIso();
  w.lockIn = {
    active: true,
    paused: false,
    scope,
    startedAt: now,
    until: opts.until || (opts.durationMin ? new Date(Date.now() + clampNum(opts.durationMin, 1, 24 * 60, 60) * 60_000).toISOString() : null),
    taskIds,
    completedAt: null,
    summary: null,
    celebrate: opts.celebrate !== false,
  };
  for (const t of w.tasks) {
    if (taskIds.includes(t.id) && t.status === 'queued') t.autoStart = true;
  }
  addTimeline(state, {
    type: 'lockin_started',
    title: 'Lock-In Mode activated',
    detail: `${taskIds.length} assignment(s) in scope${w.lockIn.until ? ` · until ${w.lockIn.until}` : ''}`,
  });
  notify(state, { kind: 'lockin', title: 'Lock-In Mode on', body: taskIds.length ? `Focusing on ${taskIds.length} assignment(s). Recreation is paused.` : 'Productivity mode is on. Assign work to get started.' });
  return w.lockIn;
}

export function endLockIn(state, { reason = 'Ended by user', completed = false } = {}) {
  const w = workOf(state);
  if (!w.lockIn.active && !w.lockIn.startedAt) return w.lockIn;
  const li = w.lockIn;
  const scoped = w.tasks.filter((t) => li.taskIds.includes(t.id));
  const summary = {
    at: nowIso(),
    reason,
    completed,
    total: scoped.length,
    done: scoped.filter((t) => t.status === 'completed').length,
    blocked: scoped.filter((t) => ['blocked', 'failed', 'awaiting_approval'].includes(t.status)).length,
    tasks: scoped.map((t) => ({ id: t.id, title: t.title, status: t.status, summary: t.summary || t.error || '' })),
    durationMs: li.startedAt ? Date.now() - Date.parse(li.startedAt) : 0,
  };
  w.lockIn.active = false;
  w.lockIn.paused = false;
  w.lockIn.completedAt = summary.at;
  w.lockIn.summary = summary;
  addTimeline(state, { type: 'lockin_ended', title: completed ? 'Lock-In complete' : 'Lock-In Mode ended', detail: `${summary.done}/${summary.total} tasks completed · ${reason}` });
  notify(state, {
    kind: 'lockin',
    level: completed ? 'success' : 'info',
    title: completed ? 'Lock-In session complete' : 'Lock-In Mode off',
    body: completed ? `${summary.done} of ${summary.total} assignments completed and reviewed. Agents can return to normal activities.` : reason,
  });
  return w.lockIn;
}

export function pauseLockIn(state, paused = true) {
  const w = workOf(state);
  if (!w.lockIn.active) return w.lockIn;
  w.lockIn.paused = paused === true;
  addTimeline(state, { type: 'lockin_paused', title: paused ? 'Lock-In Mode paused' : 'Lock-In Mode resumed' });
  return w.lockIn;
}

/** Check whether the lock-in session has met its completion criteria. */
export function evaluateLockIn(state) {
  const w = workOf(state);
  if (!w.lockIn.active || w.lockIn.paused) return { changed: false, complete: false };
  if (w.lockIn.until && Date.parse(w.lockIn.until) <= Date.now()) {
    endLockIn(state, { reason: 'Time limit reached' });
    return { changed: true, complete: false, ended: true };
  }
  const scoped = w.tasks.filter((t) => w.lockIn.taskIds.includes(t.id));
  if (!scoped.length) return { changed: false, complete: false };
  if (!scoped.every((t) => TERMINAL_STATUSES.includes(t.status))) return { changed: false, complete: false };
  const summary = endLockIn(state, { reason: 'All selected assignments finished', completed: true });
  return { changed: true, complete: true, summary };
}

/* ------------------------------------------------------------------ */
/* System prompt context for a task                                    */
/* ------------------------------------------------------------------ */

export function buildWorkContext(task, { work = null } = {}) {
  if (!task) return '';
  const lines = ['## Active task plan (persisted)'];
  lines.push(`Task: ${task.title} [${task.status}${task.priority !== 'normal' ? ` · ${task.priority} priority` : ''}]`);
  if (task.objective) lines.push(`Objective: ${truncate(task.objective, 1600)}`);
  if (task.requirements?.length) lines.push('Requirements:', ...task.requirements.map((r) => `- ${r}`));
  if (task.checklist?.length) {
    lines.push('Checklist:');
    for (const c of task.checklist) {
      const mark = c.status === 'completed' ? '[x]' : c.status === 'in_progress' ? '[~]' : c.status === 'blocked' ? '[!]' : c.status === 'cancelled' ? '[-]' : '[ ]';
      lines.push(`- ${mark} ${c.title} (${c.status.replace(/_/g, ' ')})${c.note ? ` — ${truncate(c.note, 160)}` : ''}`);
      for (const s of c.subtasks || []) lines.push(`  - ${s.status === 'completed' ? '[x]' : '[ ]'} ${s.title}`);
    }
  } else {
    lines.push('Checklist: (none yet — for any substantial assignment, call update_plan first with concrete steps, then keep statuses current as you actually complete work.)');
  }
  if (task.decisions?.length) {
    lines.push('Decisions already made (keep these unless the user changes them):');
    for (const d of task.decisions.slice(-8)) lines.push(`- ${d.text}${d.reason ? ` (${d.reason})` : ''}`);
  }
  if (task.files?.length) lines.push(`Files touched: ${task.files.slice(-12).join(', ')}`);
  if (task.knownProblems?.length) lines.push('Known problems:', ...task.knownProblems.map((p) => `- ${p}`));
  lines.push(
    'Workflow tools: `update_plan` (create/update the visible checklist — mark a step completed only after it is actually done and verified), `ask_user` (interactive question card for the user), `delegate_task` (queue an assignment for another agent), `record_deliverable` (register a real file/artifact you produced).',
    'When the task is genuinely finished, finish with a clear final report: what was requested, what was implemented, files changed, tests run and their results, and any remaining limitations.',
  );
  if ((task.afk || task.source === 'afk') && work?.afk?.enabled && isTaskInScope(work, task, work.afk.scope)) {
    lines.push(
      'AFK Mode is ON: continue autonomously. Make reasonable, reversible decisions for minor choices and record them with update_plan notes or ask_user (they are auto-resolved). For important, risky or irreversible decisions call ask_user with important=true so it goes to the approval inbox. Never bypass permissions or resource limits.',
    );
  }
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* Public snapshot for the UI                                          */
/* ------------------------------------------------------------------ */

/** Whether a task should be shown in the main task list / task panels. */
export function isVisibleTask(task) {
  if (!task) return false;
  if (!task.ephemeral) return true;
  if (task.checklist?.length) return true;
  if (task.loopRecoveries > 0) return true;
  if (['failed', 'blocked', 'paused', 'awaiting_approval', 'cancelled'].includes(task.status)) return true;
  return false;
}

export function publicWorkSummary(state) {
  const w = workOf(state);
  const visible = w.tasks.filter(isVisibleTask);
  const active = visible.filter((t) => ['queued', 'running', 'paused', 'blocked', 'awaiting_approval'].includes(t.status));
  const counts = {
    running: visible.filter((t) => t.status === 'running').length,
    queued: visible.filter((t) => t.status === 'queued').length,
    paused: visible.filter((t) => t.status === 'paused').length,
    blocked: visible.filter((t) => ['blocked', 'failed', 'awaiting_approval'].includes(t.status)).length,
    completed: visible.filter((t) => t.status === 'completed').length,
    cancelled: visible.filter((t) => t.status === 'cancelled').length,
    approvals: pendingApprovals(state).length,
    openQuestions: w.questions.filter((q) => q.status === 'open').length,
    unread: w.notifications.filter((n) => !n.read).length,
  };
  const byBot = {};
  for (const b of state.bots || []) {
    const tasks = w.tasks.filter(
      (t) => t.botId === b.id && ['queued', 'running', 'paused', 'blocked', 'awaiting_approval'].includes(t.status),
    );
    byBot[b.id] = {
      taskCount: tasks.length,
      running: tasks.find((t) => t.status === 'running') || null,
      queued: tasks.filter((t) => t.status === 'queued').length,
      paused: tasks.filter((t) => t.status === 'paused').length,
      blocked: tasks.filter((t) => ['blocked', 'failed', 'awaiting_approval'].includes(t.status)).length,
      activity: w.activity[b.id] || null,
      afk: w.afk.enabled && isTaskInScope(w, { botId: b.id }, w.afk.scope),
    };
  }
  return {
    counts,
    tasks: visible.slice(-80).map((t) => ({
      ...t,
      checklist: t.checklist,
      events: t.events.slice(-20),
    })),
    activeTaskIds: active.map((t) => t.id),
    byBot,
    questions: w.questions.slice(-60),
    openQuestions: w.questions.filter((q) => q.status === 'open'),
    approvals: w.approvals.slice(-80),
    pendingApprovals: pendingApprovals(state),
    notifications: w.notifications.slice(-60),
    timeline: w.timeline.slice(-120),
    deliverables: w.deliverables.slice(-80),
    checkpoints: w.checkpoints.slice(-40).map((c) => ({ id: c.id, at: c.at, taskId: c.taskId, botId: c.botId, label: c.label, undoFile: c.fileBackup?.relative, undoneAt: c.undoneAt, snapshot: { summary: c.snapshot?.summary, checklist: c.snapshot?.checklist, files: c.snapshot?.files } })),
    recoveries: w.recoveries.slice(-40),
    decisions: w.decisions.slice(-40),
    afk: { ...w.afk, activeRunning: w.afk.enabled && w.afk.sessionStartedAt ? w.tasks.filter((t) => t.status === 'running').length : 0 },
    lockIn: w.lockIn,
    settings: w.settings,
    usage: w.usage,
    reports: w.reports.slice(-8),
    family: publicFamilySummary(state),
    achievements: publicAchievements(state),
    recentEvents: w.timeline.slice(-30).map((e) => ({ id: e.id, at: e.at, type: e.type, title: e.title, detail: e.detail, taskId: e.taskId, botId: e.botId, projectId: e.projectId })),
  };
}

/** Record per-bot activity shown in the activity center / companion. */
export function setBotActivity(state, botId, patch = {}) {
  if (!botId) return null;
  const w = workOf(state);
  const prev = w.activity[botId] || {};
  const next = {
    ...prev,
    ...patch,
    at: nowIso(),
  };
  if (patch.state === 'idle') {
    next.taskId = null;
    next.tool = null;
    next.step = '';
  }
  w.activity[botId] = next;
  return next;
}

export function recordUsageForTask(state, { botId, tokens = 0, cost = 0 } = {}) {
  const w = workOf(state);
  w.usage.turns += 1;
  w.usage.tokens += Number(tokens) || 0;
  w.usage.estimatedCost += Number(cost) || 0;
  if (botId) {
    const b = w.usage.byBot[botId] || { turns: 0, tokens: 0, estimatedCost: 0 };
    b.turns += 1;
    b.tokens += Number(tokens) || 0;
    b.estimatedCost += Number(cost) || 0;
    w.usage.byBot[botId] = b;
  }
}

/** Simple budget check for AFK/background work. */
export function budgetExceeded(state) {
  const w = workOf(state);
  const limit = w.afk.enabled ? w.afk.settings.apiBudgetTokens : w.settings.apiBudgetTokens;
  if (!limit) return false;
  const used = w.afk.enabled ? Number(w.afk.tokensUsed) || 0 : w.usage.tokens;
  return used >= limit;
}

export function addAfkTokens(state, tokens = 0) {
  const w = workOf(state);
  w.afk.tokensUsed = (Number(w.afk.tokensUsed) || 0) + (Number(tokens) || 0);
  return w.afk.tokensUsed;
}

/** Extract a short plain-text summary from an assistant message. */
export function summarizeReply(text, max = 600) {
  const clean = String(text ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return `${lastStop > max * 0.5 ? cut.slice(0, lastStop + 1) : cut}…`;
}

/** Infer a sensible checklist from a substantial request when the model hasn't set one. */
export function inferPlanFromRequest(text) {
  const s = String(text ?? '').trim();
  if (s.length < 120) return [];
  const sentences = s
    .split(/\n+|(?<=[.!?])\s+/)
    .map((x) => x.replace(/^[-*\d.)\s]+/, '').trim())
    .filter((x) => x.length >= 18 && x.length <= 160);
  if (sentences.length >= 2) return sentences.slice(0, 8);
  return [
    'Review the request and gather what is needed',
    'Do the main work',
    'Verify the result and fix issues',
    'Report what was done',
  ];
}
