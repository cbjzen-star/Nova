/**
 * Workforce orchestration: turns, persistent task queue runner, live steering,
 * question/approval handling, AFK Mode, Lock-In Mode and the /api/work routes.
 *
 * Chat turns and queued background tasks share the same task model, so plans,
 * anti-loop recovery, questions, checkpoints and reports work everywhere.
 */
import { beforeWorkspaceWrite, undoWorkspaceWrite } from './file-checkpoint.js';
import { uid, nowIso, json, sse } from './util.js';
import { town2AgentPackage } from './town2.js';
import {
  ensureFamily, createChild, childRecord, childView, childWithinLimits, isChildBlocked, isChildBot,
  updateChild, enrollCourse, completeAcademyCourse, awardChildXp, recordChildTokens, graduateChild,
  denyGraduation, requestGraduation, createReview, reviewById, parseReviewVerdict,
  familyContextFor, publicFamilySummary, updateFamilySettings, courseById, stageById, specializationById,
  syncChildStage, syncChildTools, childInstructions,
} from './families.js';
import { evaluateAchievements } from './achievements.js';
import {
  workOf, ensureWorkState, taskById, createTask, updateTask, cancelTask, setPlan,
  updateChecklistItem, markTaskRunning, finishTask, buildTaskReport, saveCheckpoint,
  restoreCheckpoint, createQuestion, normalizeQuestionSpec, defaultAnswerForQuestion,
  answerQuestion, dismissQuestion, addApproval, resolveApproval, classifyLiveMessage,
  recordRecovery, addTimeline, notify, addDecision, addDeliverable, configureAfk, enableAfk,
  disableAfk, buildAfkReport, startLockIn, endLockIn, pauseLockIn, evaluateLockIn,
  buildWorkContext, publicWorkSummary, setBotActivity, recordUsageForTask,
  addAfkTokens, budgetExceeded, summarizeReply, inferPlanFromRequest,
  dependenciesMet, isTaskInScope, TERMINAL_STATUSES, WORK_PRIORITIES, CHECK_STATES,
  pendingApprovals,
} from './workforce.js';

const PRIORITY_WEIGHT = { urgent: 0, high: 1, normal: 2, low: 3 };
const ACTION_RE =
  /\b(build|create|make|write|implement|fix|debug|refactor|research|analy[sz]e|design|plan|draft|generate|update|change|edit|add|remove|delete|install|set up|setup|configure|compare|summari[sz]e|translate|review|audit|test|investigate|explain|find|search|organi[sz]e|prepare|convert|migrate|improve|optimi[sz]e|develop|code|script|automate|calculate|solve|outline|brainstorm)\b/i;

export function isSubstantial(text, attachments = []) {
  const s = String(text || '').trim();
  if (Array.isArray(attachments) && attachments.length) return true;
  if (s.length >= 180) return true;
  if (/```/.test(s)) return true;
  if (s.split(/\n/).length >= 4) return true;
  if (s.length >= 70 && ACTION_RE.test(s)) return true;
  return false;
}

function chatTitle(text, botName) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return `Chat with ${botName}`;
  return s.length > 64 ? `${s.slice(0, 63)}…` : s;
}

function publicTask(task) {
  if (!task) return null;
  return { ...task, events: (task.events || []).slice(-20) };
}

export function createWorkRuntime(deps) {
  const { cfg, state, save, runAgent, botWorkspace, createSession } = deps;
  const town2State = deps.town2State || null;
  const saveTown2 = typeof deps.saveTown2 === 'function' ? deps.saveTown2 : () => {};
  let townRuntime = deps.townRuntime || null;
  const createBotFactory = deps.createBot || null;
  const cleanAppearanceFn = deps.cleanAppearance || null;

  const liveTurns = new Map(); // sessionId -> active chat runtime
  const running = new Map(); // taskId -> runtime (chat turns + background runner)
  const workClients = new Set(); // SSE subscribers for /api/work/events
  let publishTimer = null;
  let pendingReason = null;
  let pumping = false;
  let pumpTimer = null;

  /* ---------------------------------------------------------------- */
  /* Broadcasting                                                     */
  /* ---------------------------------------------------------------- */

  function broadcast(payload) {
    if (!workClients.size) return;
    for (const client of [...workClients]) {
      try {
        client.send(payload);
      } catch {
        workClients.delete(client);
      }
    }
  }

  function snapshot() {
    try {
      const fresh = evaluateAchievements(state);
      if (fresh.length) {
        for (const a of fresh) {
          notify(state, { kind: 'achievement', level: 'success', title: `Achievement unlocked: ${a.name}`, body: `${a.desc} (+${a.points} pts)` });
          addTimeline(state, { type: 'achievement', title: `Achievement unlocked: ${a.name}`, detail: a.desc, meta: { achievementId: a.id } });
        }
        try {
          save();
        } catch {
          /* ignore */
        }
      }
      return publicWorkSummary(state);
    } catch {
      return null;
    }
  }

  function publishWork(reason = 'update', event = null, { immediate = false } = {}) {
    if (event) broadcast({ type: 'work_event', reason, event });
    if (immediate) {
      broadcast({ type: 'work', reason, work: snapshot() });
      return;
    }
    pendingReason = reason;
    if (publishTimer) return;
    publishTimer = setTimeout(() => {
      publishTimer = null;
      try {
        broadcast({ type: 'work', reason: pendingReason || 'update', work: snapshot() });
      } catch {
        /* ignore */
      }
    }, 180);
    publishTimer.unref?.();
  }

  /* ---------------------------------------------------------------- */
  /* Scheduling                                                       */
  /* ---------------------------------------------------------------- */

  function checkTimeLimits() {
    const w = workOf(state);
    let changed = false;
    if (w.afk.enabled && w.afk.until && Date.parse(w.afk.until) <= Date.now()) {
      const { report } = disableAfk(state, { reason: 'Time limit reached' });
      for (const rt of running.values()) {
        if (rt.afk) {
          rt.stopReason = 'pause';
          rt.inbox.push({ kind: 'pause', text: 'AFK time limit reached.' });
        }
      }
      notify(state, {
        kind: 'afk',
        level: 'info',
        title: 'AFK Mode ended',
        body: 'The AFK time limit was reached. Running tasks pause at safe checkpoints.',
      });
      publishWork('afk', { type: 'afk', afk: w.afk, report }, { immediate: true });
      changed = true;
    }
    if (w.afk.enabled && budgetExceeded(state)) {
      const { report } = disableAfk(state, { reason: 'Token budget reached' });
      for (const rt of running.values()) {
        if (rt.afk) {
          rt.stopReason = 'pause';
          rt.inbox.push({ kind: 'pause', text: 'AFK budget reached.' });
        }
      }
      notify(state, {
        kind: 'afk',
        level: 'warn',
        title: 'AFK Mode stopped — budget reached',
        body: 'The AFK token budget was reached. Running tasks paused; raise the budget to continue.',
      });
      publishWork('afk', { type: 'afk', afk: w.afk, report }, { immediate: true });
      changed = true;
    }
    try {
      const li = evaluateLockIn(state);
      if (li.changed) {
        publishWork('lockin', { type: 'lockin', lockIn: w.lockIn, summary: li.summary || null }, { immediate: true });
        changed = true;
      }
    } catch {
      /* ignore */
    }
    if (changed) {
      try {
        save();
      } catch {
        /* ignore */
      }
    }
  }

  function handleStageResult(bot, res, task) {
    if (!bot || !res) return;
    if (res.changed) {
      const to = stageById(res.to);
      addTimeline(state, {
        type: 'family_stage',
        title: `${bot.name} reached ${to.name}!`,
        detail: `${to.icon} ${to.blurb}`,
        taskId: task?.id || null,
        botId: bot.id,
      });
      notify(state, {
        kind: 'family',
        level: 'success',
        title: `${bot.name} grew to ${to.name}`,
        body: `${to.icon} ${to.blurb}`,
        taskId: task?.id || null,
        botId: bot.id,
      });
      publishWork('family', { type: 'family', reason: 'stage_up', childId: bot.id, stage: res.to }, { immediate: true });
    }
    if (res.graduationRequested) {
      const view = childView(state, bot.id);
      const a = addApproval(state, {
        kind: 'graduation',
        title: `Graduation approval: ${bot.name}`,
        detail: `${bot.name} is a Specialist with ${view?.xp ?? 0} XP and finished the required Academy courses. Approve to graduate them.`,
        botId: bot.id,
        payload: { childId: bot.id },
      });
      notify(state, {
        kind: 'approval',
        level: 'info',
        title: `Graduation approval needed: ${bot.name}`,
        body: 'They are ready to graduate ? approve or deny in the Inbox or Family tab.',
        approvalId: a?.id || null,
        botId: bot.id,
      });
      addTimeline(state, {
        type: 'family_graduation_requested',
        title: `Graduation requested: ${bot.name}`,
        detail: 'Waiting for your approval.',
        botId: bot.id,
      });
      publishWork('approval', { type: 'approval', approval: a }, { immediate: true });
    }
  }

  function requeueChildTaskForReview(review, feedback, byLabel) {
    const childBot = state.bots.find((b) => b.id === review.childId);
    const childTask = taskById(state, review.taskId);
    if (!childBot || !childTask || childTask.status === 'cancelled') return false;
    const maxRounds = 2;
    if ((review.attempts || 0) >= maxRounds) return false;
    review.attempts = (review.attempts || 0) + 1;
    review.status = 'changes_requested';
    review.feedback = String(feedback || 'Please revise the work.').slice(0, 1200);
    review.resolvedAt = null;
    review.reviewTaskId = null;
    review.note = '';
    review.updatedAt = nowIso();
    childTask.status = 'queued';
    childTask.completedAt = null;
    childTask.error = '';
    childTask.autoStart = true;
    childTask.note = `Revising after ${byLabel}'s review (round ${review.attempts}).`;
    childTask.resumePrompt = [
      `[Parent review] ${byLabel} reviewed your work on "${childTask.title}" and requested changes:`,
      review.feedback,
      'Revise the work to address this feedback, then report what you changed.',
    ].join('\n');
    childTask.updatedAt = nowIso();
    addTimeline(state, {
      type: 'family_review_changes',
      title: `${byLabel} requested changes to ${childBot.name}'s work`,
      detail: review.feedback.slice(0, 300),
      taskId: childTask.id,
      botId: childBot.id,
    });
    notify(state, {
      kind: 'family',
      level: 'warn',
      title: `Changes requested: ${review.title}`,
      body: `${byLabel} · ${childBot.name}: ${review.feedback.slice(0, 200)}`,
      taskId: childTask.id,
      botId: childBot.id,
    });
    publishWork('task', { type: 'task', task: publicTask(childTask) }, { immediate: true });
    publishWork('family', { type: 'family', reason: 'review_changes', reviewId: review.id, childId: childBot.id }, { immediate: true });
    return true;
  }

  function approveFamilyReview(review, { by = 'parent', feedback = '' } = {}) {
    const childBot = state.bots.find((b) => b.id === review.childId);
    const childTask = taskById(state, review.taskId);
    review.status = 'approved';
    review.feedback = String(feedback || review.feedback || '').slice(0, 1200);
    review.resolvedAt = nowIso();
    review.resolvedBy = by;
    review.updatedAt = nowIso();
    if (childTask) {
      for (const it of childTask.checklist || []) {
        if (it.status === 'under_review') {
          it.status = 'completed';
          it.note = `Approved by ${by}.`;
          it.updatedAt = nowIso();
        }
      }
    }
    if (childBot) {
      const res = awardChildXp(state, childBot.id, 8, `Approved by ${by}: ${review.title}`);
      handleStageResult(childBot, res, childTask);
      addTimeline(state, {
        type: 'family_review_approved',
        title: `Approved: ${review.title}`,
        detail: `${by} approved ${childBot.name}'s work.`,
        taskId: childTask?.id || null,
        botId: childBot.id,
      });
      notify(state, {
        kind: 'family',
        level: 'success',
        title: `Approved: ${review.title}`,
        body: `${by} approved ${childBot.name}'s work.${review.feedback ? ` ?${review.feedback.slice(0, 160)}?` : ''}`,
        taskId: childTask?.id || null,
        botId: childBot.id,
      });
    }
    publishWork('family', { type: 'family', reason: 'review_approved', reviewId: review.id, childId: review.childId }, { immediate: true });
  }

  function queueParentReview(childBot, rec, childTask, parentTask) {
    const parentBot = state.bots.find((b) => b.id === parentTask.botId);
    if (!parentBot) return;
    const review = createReview(state, {
      childId: childBot.id,
      taskId: childTask.id,
      parentTaskId: parentTask.id,
      parentBotId: parentBot.id,
      title: childTask.title,
      summary: childTask.summary || '',
    });
    if (!review || review.status === 'approved' || review.reviewTaskId) return;
    const instructions = [
      `[Family review] Your child agent ${childBot.name} (${specializationById(rec.specialization).label}, ${stageById(rec.stage).name}) just finished a delegated task.`,
      `Task: ${childTask.title}`,
      `Requested work: ${String(childTask.instructions || '').slice(0, 1200)}`,
      `Child's report: ${String(childTask.summary || childTask.result || 'No report provided.').slice(0, 1800)}`,
      '',
      `Review it as ${parentBot.name}. Check whether it actually satisfies the request and is honest about limitations.`,
      'Reply with APPROVE and one sentence of feedback if it is good enough, or REQUEST_CHANGES: <specific, actionable feedback> if it must be revised.',
    ].join('\n');
    let reviewTask = null;
    try {
      reviewTask = createTask(state, {
        title: `Review ${childBot.name}'s work: ${childTask.title}`.slice(0, 160),
        instructions,
        objective: instructions,
        botId: parentBot.id,
        projectId: parentTask.projectId || childTask.projectId || null,
        parentTaskId: childTask.id,
        source: 'family-review',
        priority: 'high',
        autoStart: true,
        labels: ['family-review', review.id],
      });
    } catch (err) {
      review.status = 'pending';
      review.note = `Could not queue ${parentBot.name}'s review: ${err?.message || 'task limit reached'}. You can approve or request changes yourself.`;
      review.updatedAt = nowIso();
      notify(state, {
        kind: 'family',
        level: 'info',
        title: `Review needed: ${childBot.name}'s work`,
        body: `${childTask.title} · ${review.note}`,
        taskId: childTask.id,
        botId: childBot.id,
      });
      publishWork('family', { type: 'family', reason: 'review_pending', reviewId: review.id, childId: childBot.id }, { immediate: true });
      return;
    }
    review.status = 'reviewing';
    review.reviewTaskId = reviewTask.id;
    review.note = '';
    review.updatedAt = nowIso();
    addTimeline(state, {
      type: 'family_review_queued',
      title: `Reviewing ${childBot.name}'s work: ${childTask.title}`,
      detail: `${parentBot.name} will review the result.`,
      taskId: reviewTask.id,
      botId: parentBot.id,
    });
    notify(state, {
      kind: 'family',
      title: `${parentBot.name} is reviewing ${childBot.name}'s work`,
      body: childTask.title,
      taskId: reviewTask.id,
      botId: parentBot.id,
    });
    publishWork('task', { type: 'task', task: publicTask(reviewTask) }, { immediate: true });
    setTimeout(() => pump(), 80);
  }

  function finishReviewFromParent(review, reviewTask, text, parentBot) {
    const verdict = parseReviewVerdict(text);
    const label = parentBot?.name || 'Parent';
    review.updatedAt = nowIso();
    if (verdict.verdict === 'changes') {
      if (requeueChildTaskForReview(review, verdict.feedback, label)) return;
      review.status = 'changes_requested';
      review.feedback = verdict.feedback;
      review.note = 'Revision limit reached ? waiting for your decision.';
      notify(state, {
        kind: 'family',
        level: 'warn',
        title: `Review needs your call: ${review.title}`,
        body: `${label} still wants changes: ${verdict.feedback.slice(0, 200)}`,
        taskId: review.taskId,
        botId: review.childId,
      });
      publishWork('family', { type: 'family', reason: 'review_changes', reviewId: review.id, childId: review.childId }, { immediate: true });
      return;
    }
    approveFamilyReview(review, { by: label, feedback: verdict.feedback });
  }

  function handleFamilyTaskFinished(bot, task, text) {
    if (!bot || !task) return;
    try {
      const f = ensureFamily(state);
      // Parent review task outcome.
      if (task.source === 'family-review') {
        const reviewId = (task.labels || []).find((l) => String(l).startsWith('rev_'));
        let review = reviewId ? reviewById(state, reviewId) : null;
        if (!review) review = f.reviews.find((r) => r.reviewTaskId === task.id) || null;
        if (!review) return;
        if (task.status === 'completed') {
          finishReviewFromParent(review, task, text || task.result || task.summary || '', bot);
        } else if (task.status !== 'cancelled') {
          review.status = 'pending';
          review.reviewTaskId = null;
          review.note = `${bot.name}'s review did not finish (${task.status}). You can approve or request changes yourself.`;
          review.updatedAt = nowIso();
          publishWork('family', { type: 'family', reason: 'review_pending', reviewId: review.id, childId: review.childId }, { immediate: true });
        }
        return;
      }
      const rec = f.children[bot.id];
      if (!rec) return;
      if (task.status !== 'completed') return;
      // Academy course completion.
      let academy = null;
      if (Array.isArray(task.labels) && task.labels[0] === 'academy' && task.labels[1]) {
        academy = completeAcademyCourse(state, bot.id, task.labels[1], { taskId: task.id, summary: task.summary || '' });
        if (academy && !academy.already) {
          if (academy.xp) handleStageResult(bot, academy.xp, task);
          notify(state, {
            kind: 'family',
            level: 'success',
            title: `${bot.name} completed ${academy.course.title}`,
            body: `+${academy.course.xp} XP ? ${academy.course.description}`,
            taskId: task.id,
            botId: bot.id,
          });
          addTimeline(state, {
            type: 'family_academy',
            title: `${bot.name} completed ${academy.course.title}`,
            detail: `+${academy.course.xp} XP`,
            taskId: task.id,
            botId: bot.id,
          });
        }
      }
      // XP for real delegated / queued work (not trivial chat turns).
      if (!task.ephemeral && !academy) {
        const deliverables = (workOf(state).deliverables || []).filter((d) => d.taskId === task.id).length;
        const steps = Math.max(0, Number(task.toolCount) || 0);
        const xp = 10 + Math.min(12, steps * 2) + Math.min(6, deliverables * 3) + (task.checklist?.length ? 4 : 0);
        const res = awardChildXp(state, bot.id, xp, `Completed: ${task.title}`);
        if (res) {
          addTimeline(state, {
            type: 'family_xp',
            title: `${bot.name} earned ${res.xp} XP`,
            detail: `${task.title} · ${res.total} XP total`,
            taskId: task.id,
            botId: bot.id,
          });
          handleStageResult(bot, res, task);
        }
      }
      // Delegated work from another agent (usually the parent) goes to parent review.
      if (task.parentTaskId) {
        const parentTask = taskById(state, task.parentTaskId);
        if (parentTask && parentTask.botId && parentTask.botId !== bot.id) {
          queueParentReview(bot, rec, task, parentTask);
        }
      }
    } catch (err) {
      console.error('[family] task hook failed:', err?.message || err);
    }
  }

  function handleGraduationApproval(approval, decision, note = '') {
    const childId = approval?.payload?.childId;
    if (!childId) return;
    const bot = state.bots.find((b) => b.id === childId);
    if (!bot) return;
    if (decision === 'approved') {
      const res = graduateChild(state, childId, { by: 'user', note });
      if (!res.ok) return;
      const view = res.child;
      addTimeline(state, {
        type: 'family_graduated',
        title: `🎓 ${bot.name} graduated!`,
        detail: `${view.specLabel} · ${view.xp} XP`,
        botId: bot.id,
      });
      notify(state, {
        kind: 'family',
        level: 'success',
        title: `🎓 ${bot.name} graduated!`,
        body: `${bot.name} is now a Graduate ${view.specLabel}.`,
        botId: bot.id,
      });
      publishWork('family', { type: 'family', reason: 'graduated', childId: bot.id, child: view }, { immediate: true });
    } else {
      const res = denyGraduation(state, childId, { by: 'user', note });
      if (!res.ok) return;
      notify(state, {
        kind: 'family',
        level: 'info',
        title: `Graduation not approved: ${bot.name}`,
        body: note ? `Note: ${note}` : 'They remain a Specialist and can be approved later.',
        botId: bot.id,
      });
      publishWork('family', { type: 'family', reason: 'graduation_denied', childId: bot.id }, { immediate: true });
    }
  }

  function nextRunnableTask() {
    const w = workOf(state);
    if (w.settings.emergencyStop) return null;
    if (w.afk.enabled && budgetExceeded(state)) return null;
    const busyBots = new Set();
    const busySessions = new Set();
    for (const r of running.values()) {
      busyBots.add(r.botId);
      if (r.sessionId) busySessions.add(r.sessionId);
    }
    for (const r of liveTurns.values()) {
      busyBots.add(r.botId);
      if (r.sessionId) busySessions.add(r.sessionId);
    }
    for (const sid of deps.controllers?.keys?.() || []) busySessions.add(sid);
    const afkMax = Math.max(1, Number(w.afk.settings.maxConcurrentAgents) || 2);
    const candidates = w.tasks.filter((t) => {
      if (t.status !== 'queued' || !t.autoStart) return false;
      if (!t.botId) return false;
      // Paused/archived child agents do not pick up work until resumed.
      if (isChildBlocked(state, t.botId)) return false;
      // Town 2.0 resource controls: paused towns/agents and exhausted budgets
      // hold their tasks without running a model call.
      if (townRuntime && !townRuntime.taskAllowed(t)) return false;
      if (isChildBot(state, t.botId) && !childWithinLimits(state, t.botId).ok) return false;
      if (busyBots.has(t.botId)) return false;
      if (t.sessionId && busySessions.has(t.sessionId)) return false;
      if (!dependenciesMet(state, t)) return false;
      if (w.lockIn.active && w.lockIn.paused && w.lockIn.taskIds.includes(t.id)) return false;
      // Only AFK tasks are gated by AFK Mode; a normal "run in background"
      // task runs whenever the bot is free.
      const isAfk = t.afk === true || t.source === 'afk';
      if (isAfk) {
        if (!w.afk.enabled || w.afk.stoppedReason) return false;
        if (w.afk.until && Date.parse(w.afk.until) <= Date.now()) return false;
        if (!isTaskInScope(w, t, w.afk.scope)) return false;
        const afkRunning = [...running.values()].filter((r) => r.afk).length;
        if (afkRunning >= afkMax) return false;
      }
      return true;
    });
    candidates.sort(
      (a, b) =>
        PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority] ||
        (Number(a.order) || 0) - (Number(b.order) || 0) ||
        String(a.createdAt).localeCompare(String(b.createdAt)),
    );
    return candidates[0] || null;
  }

  function pump() {
    if (pumping) return;
    pumping = true;
    try {
      const w = workOf(state);
      checkTimeLimits();
      if (w.settings.emergencyStop) return;
      const max = Math.max(1, Number(w.settings.maxConcurrent) || 2);
      let guard = 0;
      while (running.size < max && guard < 8) {
        guard += 1;
        const task = nextRunnableTask();
        if (!task) break;
        startTask(task);
      }
    } catch (err) {
      console.error('[work] pump failed:', err?.message || err);
    } finally {
      pumping = false;
    }
  }

  function startTask(task) {
    const bot = state.bots.find((b) => b.id === task.botId);
    if (!bot) {
      finishTask(state, task.id, { ok: false, error: 'The assigned agent no longer exists.' });
      notify(state, { kind: 'task', level: 'error', title: `Task failed: ${task.title}`, body: 'The assigned agent no longer exists.', taskId: task.id });
      save();
      publishWork('task', { type: 'task', task: publicTask(task) }, { immediate: true });
      return;
    }
    let session = task.sessionId ? state.sessions.find((s) => s.id === task.sessionId) : null;
    if (!session) {
      session = createSession({ botId: bot.id, title: `Task: ${task.title}`.slice(0, 60) });
      state.sessions.push(session);
      task.sessionId = session.id;
    }
    const resumeText = task.resumePrompt ? String(task.resumePrompt) : '';
    task.resumePrompt = '';
    const attemptsBefore = Number(task.attempts) || 0;
    let prompt;
    if (resumeText) prompt = resumeText;
    else if (attemptsBefore > 0) {
      prompt = `[Resume] Continue the task "${task.title}" from where it was paused or stopped. Review the checklist and completed work first; do not repeat completed steps.\n\nOriginal request:\n${task.instructions || task.title}`;
    } else prompt = task.instructions || task.title;
    const afkTask = task.afk === true || task.source === 'afk';
    const storedUser = task.userMessageAlreadyStored === true && !resumeText && attemptsBefore === 0;
    if (!resumeText) task.userMessageAlreadyStored = false;
    const grantedTools = Array.isArray(task.grantedTools) ? task.grantedTools.slice() : [];
    if (grantedTools.length) {
      task.grantedTools = [];
      task.grantedToolsUsed = true;
    }
    markTaskRunning(state, task.id);
    const runtime = {
      taskId: task.id,
      botId: bot.id,
      sessionId: session.id,
      source: 'runner',
      afk: afkTask,
      inbox: [],
      awaitingQuestionId: null,
      pauseDelivered: false,
      pendingToolApprovalId: null,
      streamOut: null,
      controller: new AbortController(),
      stopReason: null,
      steps: 0,
      lastRecoveryId: null,
      pendingApproval: null,
    };
    running.set(task.id, runtime);
    setBotActivity(state, bot.id, {
      state: 'thinking',
      taskId: task.id,
      sessionId: session.id,
      step: 'Starting task',
      tool: null,
    });
    save();
    publishWork('task', { type: 'task', task: publicTask(task) }, { immediate: true });
    broadcast({ type: 'session_update', sessionId: session.id, botId: bot.id, taskId: task.id, status: 'running' });

    (async () => {
      try {
        const townPackage = townRuntime
          ? townRuntime.agentPackage(bot.id, prompt, { taskId: task.id, projectId: task.projectId || null })
          : town2State
            ? town2AgentPackage(town2State, bot.id, prompt, saveTown2)
            : { context: '', tools: [], run: async () => 'error: Town 2.0 is not configured.' };
        await runAgent({
          cfg,
          bot,
          session,
          workspace: botWorkspace(bot.id),
          text: prompt,
          emit: (ev) => {
            if (ev.type === 'approval_request') {
              runtime.pendingApproval = { name: ev.name, args: ev.args };
            } else if (ev.type === 'assistant_end' || ev.type === 'tool_end') {
              broadcast({
                type: 'session_update',
                sessionId: session.id,
                botId: bot.id,
                taskId: task.id,
                status: 'running',
              });
            }
          },
          signal: runtime.controller.signal,
          requestApproval: async () => {
            // Background tasks never auto-approve risky actions. The first
            // request pauses the task and goes to the approval inbox; once the
            // user approves that tool it is granted for the resumed run.
            const pending = runtime.pendingApproval || {};
            runtime.pendingApproval = null;
            const approved = grantedTools.findIndex(g => g.tool === pending.name && g.args === pending.args);
            if (pending.name && approved !== -1) {
              grantedTools.splice(approved, 1);
              return true;
            }
            const approval = addApproval(state, {
              kind: 'tool',
              title: `Approval needed: ${pending.name || 'tool'} (${task.title})`,
              detail: `The task "${task.title}" wants to use ${pending.name || 'a restricted tool'}${
                pending.args ? ` with ${String(pending.args).slice(0, 300)}` : ''
              }. It was paused for your approval.`,
              taskId: task.id,
              projectId: task.projectId || null,
              botId: bot.id,
              payload: { tool: pending.name || null, args: pending.args || null },
            });
            runtime.pendingToolApprovalId = approval.id;
            save();
            publishWork('approval', { type: 'approval', approval }, { immediate: true });
            return false;
          },
          addUser: !storedUser,
          sessions: state.sessions,
          groups: state.groups,
          work: makeWorkContext(runtime),
          townContext: townPackage.context,
          townTools: townPackage.tools,
          townToolRunner: townPackage.run,
        });
        // Safety net: if the turn returned without firing onEnd (unexpected
        // early exit), finalize so the runtime is never left dangling.
        if (running.get(task.id) === runtime) finalizeRuntime(runtime, {});
      } catch (err) {
        const t = taskById(state, task.id);
        if (t && t.status === 'running') {
          finishTask(state, task.id, { ok: false, error: err?.message || String(err) });
          notify(state, {
            kind: 'task',
            level: 'error',
            title: `Task failed: ${t.title}`,
            body: err?.message || String(err),
            taskId: t.id,
            botId: t.botId,
          });
          setBotActivity(state, t.botId, { state: 'error', note: err?.message || 'failed' });
        }
        running.delete(task.id);
        save();
        publishWork('task', { type: 'task', task: publicTask(taskById(state, task.id)) }, { immediate: true });
      }
      pump();
    })();
  }

  /* ---------------------------------------------------------------- */
  /* Work context (tools + lifecycle hooks passed to runAgent)        */
  /* ---------------------------------------------------------------- */

  function makeWorkContext(runtime) {
    const currentTask = () => taskById(state, runtime.taskId);
    const w = workOf(state);

    const ctx = {
      taskId: runtime.taskId,
      retryLimit: w.settings.retryLimit,
      reviewLimit: w.settings.reviewLimit,
      onQualityReview() {
        const t = currentTask();
        if (!t) return;
        addTimeline(state, { type: 'quality_review', title: 'Checking work against original requirements', taskId: t.id, botId: t.botId });
        if (workOf(state).settings.autoCheckpoint) saveCheckpoint(state, t.id, 'Before final verification');
        save();
      },
      get originalRequest() {
        return currentTask()?.instructions || '';
      },
      context: '',
      planText() {
        const t = currentTask();
        if (!t?.checklist?.length) return '';
        return t.checklist
          .map((c) => {
            const mark = c.status === 'completed' ? 'x' : c.status === 'in_progress' ? '~' : c.status === 'blocked' ? '!' : ' ';
            return `- [${mark}] ${c.title} (${c.status.replace(/_/g, ' ')})`;
          })
          .join('\n');
      },
      tools: {
        beforeWrite: (root, file, next) => beforeWorkspaceWrite(state, runtime.taskId, root, file, next, save),
        updatePlan: async (args = {}) => {
          const t = currentTask();
          if (!t) return 'error: no active task plan to update';
          const steps = Array.isArray(args.steps) ? args.steps : [];
          if (!steps.length) return 'error: steps must be a non-empty array';
          setPlan(state, t.id, steps, { source: 'agent', note: String(args.note || '') });
          if (args.decision) {
            addDecision(state, {
              taskId: t.id,
              projectId: t.projectId || null,
              botId: runtime.botId,
              text: String(args.decision),
              reason: String(args.decision_reason || ''),
              automatic: false,
            });
          }
          const updated = currentTask();
          save();
          publishWork('plan', { type: 'plan', task: publicTask(updated) }, { immediate: true });
          const done = updated.progress?.done ?? 0;
          const total = updated.progress?.total ?? 0;
          return `Plan saved (${done}/${total} complete). This checklist is visible to the user live:\n${ctx.planText()}`;
        },

        askUser: async (args = {}) => {
          const t = currentTask();
          const spec = normalizeQuestionSpec(args, { title: 'A quick question', message: '' });
          if (!spec.questions.length) return 'error: ask_user needs at least one question';
          const w2 = workOf(state);
          const afkOn = runtime.afk && w2.afk.enabled && !w2.settings.emergencyStop &&
            !runtime.stopReason && isTaskInScope(w2, t, w2.afk.scope) &&
            (!w2.afk.until || Date.parse(w2.afk.until) > Date.now()) && !budgetExceeded(state);
          const important = spec.important === true || spec.questions.some((q) => q.important || q.type === 'confirm' || (q.required && q.type === 'text' && !q.default));
          const q = createQuestion(state, {
            taskId: t?.id || null,
            projectId: t?.projectId || null,
            botId: runtime.botId,
            sessionId: runtime.sessionId,
            title: spec.title,
            message: spec.message,
            important,
            questions: spec.questions,
          });
          if (afkOn && !important && q.status === 'open') {
            const def = defaultAnswerForQuestion(q);
            answerQuestion(state, q.id, def.answers, { by: 'afk', automatic: true, summary: def.summary });
            save();
            publishWork('question', { type: 'question', question: q, auto: true }, { immediate: true });
            runtime.streamOut?.send?.({ type: 'question', question: q, auto: true });
            return `AFK Mode auto-resolved this question using the recommended/default option (recorded in the session report): ${
              def.summary || 'default option'
            }. Continue the task; do not ask it again.`;
          }
          if (q.status === 'open') {
            runtime.awaitingQuestionId = q.id;
            runtime.pauseDelivered = false;
            if (t) {
              t.awaitingQuestionId = q.id;
              t.updatedAt = nowIso();
            }
          }
          save();
          publishWork('question', { type: 'question', question: q, auto: false }, { immediate: true });
          runtime.streamOut?.send?.({ type: 'question', question: q, auto: false });
          return `Question card "${q.title}" was shown to the user. The task pauses at this safe checkpoint until they answer — never invent their answer. Stop calling tools and give a one-line note that you are waiting for their answer.`;
        },

        delegateTask: async (args = {}) => {
          const t = currentTask();
          const title = String(args.title || '').trim().slice(0, 120) || 'Delegated task';
          const instructions = String(args.instructions || '').trim();
          if (!instructions) return 'error: delegate_task needs instructions';
          let target = null;
          if (args.bot_id) {
            const key = String(args.bot_id).toLowerCase();
            target = state.bots.find((b) => b.id === args.bot_id || b.name.toLowerCase() === key) || null;
          }
          if (!target) target = state.bots.find((b) => b.id === runtime.botId) || null;
          if (!target) return 'error: no target agent found';
          try {
            const child = createTask(state, {
              title,
              instructions,
              objective: instructions,
              botId: target.id,
              projectId: t?.projectId || null,
              parentTaskId: t?.id || null,
              priority: WORK_PRIORITIES.includes(args.priority) ? args.priority : 'normal',
              dependsOn: Array.isArray(args.depends_on) ? args.depends_on.map(String) : [],
              source: 'delegated',
              autoStart: true,
              labels: ['delegated'],
            });
            addTimeline(state, {
              type: 'task_delegated',
              title: `Delegated to ${target.name}: ${child.title}`,
              detail: instructions.slice(0, 300),
              taskId: child.id,
              botId: target.id,
              meta: { parentTaskId: t?.id || null },
            });
            notify(state, {
              kind: 'task',
              title: `${target.name} was assigned: ${child.title}`,
              body: instructions.slice(0, 200),
              taskId: child.id,
              botId: target.id,
            });
            save();
            publishWork('task', { type: 'task', task: publicTask(child) }, { immediate: true });
            setTimeout(() => pump(), 60);
            const isChild = isChildBot(state, target.id);
            const familyNote = isChild
              ? ` ${target.name} is your child agent ? when they finish, you will be asked to review their work (reply APPROVE or REQUEST_CHANGES: feedback).`
              : '';
            return `Delegated "${child.title}" to ${target.name} (task ${child.id}). It runs in ${target.name}'s own workspace and transcript, and its result is reported back to you.${familyNote} Do not do that work yourself now.`;
          } catch (err) {
            return `error: could not delegate — ${err?.message || err}`;
          }
        },

        recordDeliverable: async (args = {}) => {
          const t = currentTask();
          const name = String(args.name || '').trim().slice(0, 160) || 'Deliverable';
          const d = addDeliverable(state, {
            taskId: t?.id || null,
            projectId: t?.projectId || null,
            botId: runtime.botId,
            kind: args.kind || 'file',
            name,
            path: String(args.path || ''),
            status: args.status === 'unfinished' ? 'unfinished' : 'completed',
          });
          if (t && d.path && !t.files.includes(d.path)) t.files.push(d.path);
          save();
          publishWork('deliverable', { type: 'deliverable', deliverable: d }, { immediate: true });
          return `Recorded deliverable "${d.name}"${d.path ? ` at ${d.path}` : ''}.`;
        },
      },
      drainInbox() {
        if ((runtime.awaitingQuestionId || runtime.pendingToolApprovalId) && !runtime.pauseDelivered) {
          runtime.pauseDelivered = true;
          return [{ kind: 'pause', text: 'Waiting for the user.' }];
        }
        return runtime.inbox.splice(0);
      },
      onLoopReview(info = {}) {
        const rec = recordRecovery(state, {
          taskId: runtime.taskId,
          botId: runtime.botId,
          tool: info.tool || null,
          pattern: info.pattern || 'repeat_identical',
          reason: info.reason || '',
          attempt: info.attempt || 1,
          maxAttempts: info.maxAttempts || 3,
          outcome: info.outcome || 'reviewing',
        });
        runtime.lastRecoveryId = rec.id;
        save();
        publishWork('loop_review', { type: 'loop_review', ...info, recoveryId: rec.id, taskId: runtime.taskId }, { immediate: true });
      },
      onLoopRecovered(info = {}) {
        const w2 = workOf(state);
        let rec = runtime.lastRecoveryId ? w2.recoveries.find((r) => r.id === runtime.lastRecoveryId) : null;
        if (!rec) {
          rec = [...w2.recoveries].reverse().find((r) => r.taskId === runtime.taskId && r.outcome === 'reviewing');
        }
        if (rec) {
          rec.outcome = 'recovered';
          rec.resolvedAt = nowIso();
          rec.detail = `Resumed productive work with ${info.tool || 'a different action'} after review.`;
        }
        addTimeline(state, {
          type: 'recovery_resolved',
          title: 'Loop review resolved — progress resumed',
          detail: rec?.reason || '',
          taskId: runtime.taskId,
          botId: runtime.botId,
        });
        save();
        publishWork('loop_review', { type: 'loop_review', status: 'recovered', tool: info.tool || null, taskId: runtime.taskId }, { immediate: true });
      },
      onActivity(patch = {}) {
        const act = setBotActivity(state, runtime.botId, { ...patch, sessionId: runtime.sessionId, taskId: runtime.taskId });
        publishWork('activity', { type: 'activity', botId: runtime.botId, activity: act });
      },
      onToolStep(info = {}) {
        runtime.steps = (runtime.steps || 0) + 1;
        const usage = workOf(state).usage;
        usage.tools = (usage.tools || 0) + 1;
        if (info.ok === false) usage.toolErrors = (usage.toolErrors || 0) + 1;
        const t = currentTask();
        if (t) {
          t.currentStep = `${info.tool}${info.ok === false ? ' (failed)' : ''}`;
          t.toolCount = (Number(t.toolCount) || 0) + 1;
          t.updatedAt = nowIso();
          const w2 = workOf(state);
          const every = Math.max(1, Number(w2.afk.settings.checkpointEverySteps) || 8);
          if (w2.settings.autoCheckpoint && !t.ephemeral && runtime.steps % every === 0) {
            saveCheckpoint(state, t.id, `Auto checkpoint after ${runtime.steps} steps`);
            save();
          }
        }
        publishWork('activity', {
          type: 'activity',
          botId: runtime.botId,
          activity: workOf(state).activity[runtime.botId] || null,
        });
      },
      onEnd(result = {}) {
        finalizeRuntime(runtime, result);
      },
    };
    const t = currentTask();
    if (t) ctx.context = buildWorkContext(t, { work: w });
    try {
      const agent = state.bots.find((b) => b.id === runtime.botId);
      const fam = familyContextFor(state, agent);
      if (fam) ctx.context = [ctx.context, fam].filter(Boolean).join('\n\n');
    } catch {
      /* family context is optional */
    }
    return ctx;
  }

  function finalizeRuntime(runtime, result = {}) {
    const w = workOf(state);
    const task = taskById(state, runtime.taskId);
    running.delete(runtime.taskId);
    if (liveTurns.get(runtime.sessionId) === runtime) liveTurns.delete(runtime.sessionId);
    if (!task) {
      setTimeout(() => pump(), 0);
      return;
    }
    const text = String(result.text || '').trim();
    const tokens = (Number(result.usage?.prompt_tokens) || 0) + (Number(result.usage?.completion_tokens) || 0);
    if (tokens > 0) {
      task.tokens = (Number(task.tokens) || 0) + tokens;
      recordUsageForTask(state, { botId: task.botId, tokens });
      w.usage.lastPrompt = Number(result.lastPrompt) || 0;
      w.usage.models ||= [];
      for (const model of result.models || []) {
        const name = [model.providerId,model.model].filter(Boolean).join('/');
        if (!name) continue;
        let row = w.usage.models.find(m => m.name === name);
        if (!row) w.usage.models.unshift(row = { name, tokens:0 });
        row.tokens += Number(model.tokens) || 0;
      }
      w.usage.models = w.usage.models.sort((a,b)=>b.tokens-a.tokens).slice(0,50);
      if (w.afk.enabled && runtime.afk) addAfkTokens(state, tokens);
      recordChildTokens(state, task.botId, tokens);
    }
    task._bootChecked = true;
    const openQ = w.questions.find((q) => q.taskId === task.id && q.status === 'open');
    const openApproval = runtime.pendingToolApprovalId
      ? w.approvals.find((a) => a.id === runtime.pendingToolApprovalId && a.status === 'pending')
      : null;
    const cancelledByUser = task.status === 'cancelled' || runtime.stopReason === 'cancel';
    // A live steering message that arrived during the final model call was not
    // seen by the agent loop yet. Re-queue the task with a follow-up prompt so
    // the user's latest message is handled instead of being dropped. Plain
    // info notes are already saved as task context and were acknowledged, so
    // they never trigger a redundant re-run of the whole assignment.
    const leftover = (runtime.inbox || []).filter(
      (i) => i && ['modify', 'correction', 'question'].includes(i.kind),
    );
    runtime.inbox = [];
    const hasLeftover =
      leftover.length > 0 &&
      task.status === 'running' &&
      !cancelledByUser &&
      !openQ &&
      !openApproval &&
      !result.paused &&
      !result.aborted &&
      !result.cancelled &&
      !result.error &&
      !result.loopBlocked;

    if (hasLeftover) {
      task.status = 'queued';
      task.autoStart = true;
      task.completedAt = null;
      task.note = 'Continuing with your latest message…';
      task.resumePrompt = [
        '[Live follow-up] The user sent a message while you were finishing your last reply:',
        ...leftover.map((i) => `- (${i.kind}) ${String(i.text || '').slice(0, 1500)}`),
        'Apply their latest message now, keep completed work, and continue.',
      ].join('\n');
      task.updatedAt = nowIso();
      if (text) task.summary = summarizeReply(text, 1200);
      addTimeline(state, {
        type: 'live_followup',
        title: `Continuing with your latest message: ${task.title}`,
        detail: leftover.map((i) => i.text || '').join(' | ').slice(0, 400),
        taskId: task.id,
        botId: task.botId,
      });
    } else if (cancelledByUser) {
      if (task.status !== 'cancelled') cancelTask(state, task.id, { reason: 'Cancelled by you', by: 'user' });
      if (text) task.summary = summarizeReply(text, 1200);
    } else if (openQ) {
      task.status = 'awaiting_approval';
      task.awaitingQuestionId = openQ.id;
      task.note = `Waiting for your answer: ${openQ.title}`;
      if (text) task.summary = summarizeReply(text, 1200);
      task.updatedAt = nowIso();
      addTimeline(state, {
        type: 'task_awaiting_answer',
        title: `Waiting for you: ${task.title}`,
        detail: openQ.title,
        taskId: task.id,
        botId: task.botId,
      });
    } else if (openApproval) {
      task.status = 'awaiting_approval';
      task.awaitingApprovalId = openApproval.id;
      task.note = `Waiting for approval: ${openApproval.title}`;
      if (text) task.summary = summarizeReply(text, 1200);
      task.updatedAt = nowIso();
      addTimeline(state, {
        type: 'task_awaiting_approval',
        title: `Waiting for approval: ${task.title}`,
        detail: openApproval.title,
        taskId: task.id,
        botId: task.botId,
      });
    } else if (result.exhausted && !result.error && !result.loopBlocked && !result.paused && !result.aborted && !result.cancelled && !runtime.stopReason) {
      task.status = 'paused';
      task.pausedReason = 'step_limit';
      task.note = 'Step limit reached. Review progress and resume to continue.';
      task.updatedAt = nowIso();
      if (w.settings.autoCheckpoint) saveCheckpoint(state, task.id, 'Step limit reached');
      notify(state, { kind: 'task', title: 'Task paused at step limit', body: task.title, taskId: task.id, botId: task.botId });
    } else if (result.paused || runtime.stopReason === 'pause' || result.aborted || result.cancelled) {
      if (task.status !== 'paused' && task.status !== 'completed' && task.status !== 'cancelled') {
        task.status = 'paused';
        task.pausedReason = result.paused || runtime.stopReason === 'pause' ? 'user' : 'stopped';
        task.note = 'Paused at a safe checkpoint. Completed work is preserved — resume any time.';
        task.updatedAt = nowIso();
        addTimeline(state, { type: 'task_paused', title: `Paused: ${task.title}`, detail: task.note, taskId: task.id, botId: task.botId });
      }
    } else if (result.error && !text) {
      finishTask(state, task.id, { ok: false, error: result.error });
      notify(state, {
        kind: 'task',
        level: 'error',
        title: `Task failed: ${task.title}`,
        body: result.error,
        taskId: task.id,
        botId: task.botId,
      });
    } else if (result.loopBlocked) {
      const info = result.loopBlockInfo || {};
      task.status = 'blocked';
      task.error = `Stopped a repeated ${info.tool || 'tool'} loop: ${info.reason || 'no progress detected'}`;
      task.summary = summarizeReply(text, 1500);
      task.result = text.slice(0, 8000);
      task.completedAt = null;
      task.knownProblems = [...new Set([...task.knownProblems, task.error])].slice(-8);
      task.updatedAt = nowIso();
      addTimeline(state, { type: 'task_blocked', title: `Stopped a loop: ${task.title}`, detail: task.error, taskId: task.id, botId: task.botId });
      notify(state, {
        kind: 'loop',
        level: 'warn',
        title: `Stopped a repeated loop in "${task.title}"`,
        body: `${task.error}. Completed work is preserved — resume when ready.`,
        taskId: task.id,
        botId: task.botId,
      });
    } else {
      finishTask(state, task.id, {
        ok: true,
        summary: summarizeReply(text, 1500) || task.summary || 'Completed.',
        result: text.slice(0, 8000),
      });
      if (!task.ephemeral || task.loopRecoveries || task.checklist.length) {
        notify(state, {
          kind: 'task',
          level: 'success',
          title: `Completed: ${task.title}`,
          body: summarizeReply(text, 200),
          taskId: task.id,
          botId: task.botId,
          group: task.afk ? 'afk' : undefined,
        });
      }
    }

    const pendingSteps = task.checklist
      .filter((c) => ['pending', 'in_progress', 'blocked'].includes(c.status))
      .map((c) => c.title);
    if (pendingSteps.length && (task.status === 'completed' || task.status === 'blocked')) {
      task.nextSteps = pendingSteps.slice(0, 10);
    }

    // Delegated children report back to their parent task for review.
    if (task.parentTaskId) {
      const parent = taskById(state, task.parentTaskId);
      if (parent) {
        parent.childResults = [
          ...(Array.isArray(parent.childResults) ? parent.childResults : []),
          {
            taskId: task.id,
            title: task.title,
            botId: task.botId,
            botName: task.botName,
            status: task.status,
            summary: task.summary || task.error || '',
            at: nowIso(),
          },
        ].slice(-20);
        parent.updatedAt = nowIso();
        addTimeline(state, {
          type: 'child_finished',
          title: `Delegated task ${task.status}: ${task.title}`,
          detail: task.summary || task.error || '',
          taskId: parent.id,
          projectId: parent.projectId || null,
          botId: parent.botId,
        });
        if (Array.isArray(parent.checklist) && task.status === 'completed') {
          const item = parent.checklist.find(
            (c) =>
              c.status === 'delegated' &&
              (c.assignedBotId === task.botId ||
                c.title.toLowerCase().includes(task.title.toLowerCase().slice(0, 12))),
          );
          if (item) {
            item.status = 'under_review';
            item.note = `Delegated work by ${task.botName || 'agent'} finished — review needed.`;
            item.updatedAt = nowIso();
          }
        }
      }
    }

    // Agent Families: XP, Academy courses, parent review and graduation.
    handleFamilyTaskFinished(
      state.bots.find((b) => b.id === task.botId) || null,
      task,
      text,
    );

    // Town 2.0: project progress, supervision, cookbook learning, news and
    // construction history are driven from real task outcomes.
    if (townRuntime) {
      try {
        townRuntime.onTaskFinished(task);
      } catch (err) {
        console.error('[town2] task hook failed:', err?.message || err);
      }
    }

    const visible =
      !task.ephemeral ||
      task.checklist.length > 0 ||
      task.loopRecoveries > 0 ||
      ['failed', 'blocked', 'paused', 'awaiting_approval', 'cancelled'].includes(task.status);
    let report = null;
    if (visible) {
      try {
        report = buildTaskReport(state, task.id);
      } catch {
        report = null;
      }
    }
    setBotActivity(state, task.botId, {
      state: task.status === 'failed' || task.status === 'blocked' ? 'error' : task.status === 'awaiting_approval' ? 'waiting' : 'idle',
      note: task.status,
    });
    const pub = publicTask(task);
    runtime.streamOut?.send?.({ type: 'task', task: pub });
    if (report) runtime.streamOut?.send?.({ type: 'report', report });
    publishWork('task_finished', { type: 'task', task: pub }, { immediate: true });
    broadcast({
      type: 'session_update',
      sessionId: runtime.sessionId,
      botId: task.botId,
      taskId: task.id,
      status: task.status,
    });
    try {
      const li = evaluateLockIn(state);
      if (li.changed) publishWork('lockin', { type: 'lockin', lockIn: w.lockIn, summary: li.summary || null }, { immediate: true });
    } catch {
      /* ignore */
    }
    // Trivial completed chat turns do not linger in the task list.
    if (task.ephemeral && task.status === 'completed' && !task.checklist.length && !task.loopRecoveries) {
      const idx = w.tasks.findIndex((t) => t.id === task.id);
      if (idx >= 0) w.tasks.splice(idx, 1);
    }
    save();
    setTimeout(() => pump(), 0);
  }

  /* ---------------------------------------------------------------- */
  /* Chat turns and live steering                                     */
  /* ---------------------------------------------------------------- */

  function createChatRuntime({ session, bot, text, attachments = [], voice = false, out = null, controller = null }) {
    const substantial = !voice && isSubstantial(text, attachments);
    const title = chatTitle(text, bot.name);
    const task = createTask(state, {
      title,
      instructions: text || (attachments.length ? 'Review the attached picture(s).' : title),
      objective: text || title,
      botId: bot.id,
      sessionId: session.id,
      source: voice ? 'voice' : 'chat',
      status: 'running',
      priority: 'normal',
      ephemeral: !substantial,
    });
    if (substantial) {
      const inferred = inferPlanFromRequest(text);
      if (inferred.length) {
        setPlan(state, task.id, inferred, {
          source: 'auto',
          note: 'Initial plan inferred from the request. The agent refines it as it works.',
        });
      }
    }
    markTaskRunning(state, task.id);
    const runtime = {
      taskId: task.id,
      botId: bot.id,
      sessionId: session.id,
      source: 'chat',
      afk: false,
      inbox: [],
      awaitingQuestionId: null,
      pauseDelivered: false,
      pendingToolApprovalId: null,
      streamOut: out,
      controller,
      stopReason: null,
      steps: 0,
      lastRecoveryId: null,
    };
    liveTurns.set(session.id, runtime);
    running.set(task.id, runtime);
    setBotActivity(state, bot.id, {
      state: 'thinking',
      taskId: task.id,
      sessionId: session.id,
      step: 'Reading your message',
      tool: null,
    });
    publishWork('task', { type: 'task', task: publicTask(task) }, { immediate: true });
    save();
    return runtime;
  }

  /** Classify a message sent while the session's agent is still working and
   *  steer the active turn instead of starting a conflicting second run. */
  /** The agent runtime currently working in a session: a live chat turn or a
   *  background/queued task running in that same chat. */
  function activeRuntimeForSession(sessionId) {
    const live = liveTurns.get(sessionId);
    if (live) return live;
    for (const r of running.values()) {
      if (r.sessionId === sessionId && r.source === 'runner') return r;
    }
    return null;
  }

  function handleLiveMessage({ session, text, attachments = [] }) {
    const runtime = activeRuntimeForSession(session.id);
    if (!runtime) return null;
    const bot = state.bots.find((b) => b.id === runtime.botId) || { id: runtime.botId, name: 'Agent' };
    const task = taskById(state, runtime.taskId);
    const w = workOf(state);
    const otherTasks = w.tasks.filter(
      (t) => t.botId === bot.id && t.id !== task?.id && !TERMINAL_STATUSES.includes(t.status),
    );
    const cls = classifyLiveMessage(text, { activeTask: task, tasks: otherTasks });
    let ack = cls.ack;
    let createdTaskId = null;
    const pushTaskNote = (label) => {
      if (!task) return;
      task.requirements = [...new Set([...task.requirements, `${label}: ${text}`])].slice(-14);
    };
    if (cls.kind === 'cancel_task' || cls.kind === 'pause_task') {
      const target = otherTasks.find((t) => t.id === cls.targetTaskId);
      if (target) {
        if (cls.kind === 'cancel_task') cancelTask(state, target.id, { reason: 'Cancelled by live message', by: 'user' });
        else updateTask(state, target.id, { status: 'paused', note: 'Paused by live message.' });
      }
    } else if (cls.kind === 'cancel') {
      runtime.stopReason = 'cancel';
      runtime.inbox.push({ kind: 'cancel', text });
      if (cls.scope === 'all') {
        for (const t of w.tasks) {
          if (
            t.botId === bot.id &&
            t.id !== task?.id &&
            ['queued', 'paused', 'awaiting_approval', 'blocked'].includes(t.status)
          ) {
            cancelTask(state, t.id, { reason: 'Cancelled by user', by: 'user' });
          }
        }
      }
      if (task) cancelTask(state, task.id, { reason: 'Cancelled by user while working', by: 'user' });
      const rt = runtime;
      const timer = setTimeout(() => {
        if (running.get(rt.taskId) === rt) {
          try {
            rt.controller?.abort();
          } catch {
            /* ignore */
          }
        }
      }, 4000);
      timer.unref?.();
    } else if (cls.kind === 'pause') {
      runtime.stopReason = 'pause';
      runtime.inbox.push({ kind: 'pause', text });
      if (task && task.status === 'running') task.note = 'Pausing at the next safe checkpoint…';
    } else if (cls.kind === 'add') {
      try {
        const newTask = createTask(state, {
          title: cls.title || 'Additional assignment',
          instructions: cls.instructions || text,
          objective: cls.instructions || text,
          botId: bot.id,
          sessionId: session.id,
          source: 'chat',
          priority: cls.urgent ? 'urgent' : 'normal',
          userMessageAlreadyStored: true,
        });
        createdTaskId = newTask.id;
        runtime.inbox.push({ kind: 'add', text, taskId: newTask.id });
        ack = `${cls.ack} Queued as “${newTask.title}”.`;
        publishWork('task', { type: 'task', task: publicTask(newTask) }, { immediate: true });
      } catch (err) {
        ack = `Couldn't queue that: ${err?.message || err}`;
      }
    } else if (cls.kind === 'correction') {
      runtime.inbox.push({ kind: 'correction', text });
      pushTaskNote('Urgent correction');
      if (task) {
        task.priority = 'urgent';
        addDecision(state, {
          taskId: task.id,
          botId: bot.id,
          text: `Urgent correction received: ${text}`,
          reason: 'Live message from user',
          automatic: false,
        });
      }
    } else if (cls.kind === 'modify') {
      runtime.inbox.push({ kind: 'modify', text });
      pushTaskNote('Modification');
      if (task) {
        if (cls.priority) task.priority = cls.priority;
        addDecision(state, {
          taskId: task.id,
          botId: bot.id,
          text: `Modification requested: ${text}`,
          reason: 'Live message from user',
          automatic: false,
        });
      }
    } else if (cls.kind === 'info') {
      runtime.inbox.push({ kind: 'info', text });
      pushTaskNote('Context');
      if (task) {
        addDecision(state, {
          taskId: task.id,
          botId: bot.id,
          text: `Context from user: ${text}`,
          reason: 'Live message from user',
          automatic: false,
        });
      }
    } else if (cls.kind === 'question') {
      runtime.inbox.push({ kind: 'question', text });
    }
    if (task) {
      task.updatedAt = nowIso();
      addTimeline(state, {
        type: 'live_message',
        title: `Live ${cls.kind.replace(/_/g, ' ')}: ${String(text).slice(0, 80)}`,
        detail: String(text).slice(0, 400),
        taskId: task.id,
        botId: bot.id,
        meta: { kind: cls.kind },
      });
    }
    save();
    publishWork(
      'live_message',
      {
        type: 'live_message',
        kind: cls.kind,
        ack,
        text: String(text).slice(0, 300),
        taskId: createdTaskId || task?.id || null,
        sessionId: session.id,
        botId: bot.id,
      },
      { immediate: true },
    );
    return {
      kind: cls.kind,
      ack,
      taskId: createdTaskId || task?.id || null,
      queuedTaskId: createdTaskId,
      targetTaskId: cls.targetTaskId || null,
    };
  }

  /* ---------------------------------------------------------------- */
  /* HTTP routes: /api/work*                                          */
  /* ---------------------------------------------------------------- */

  async function handleRoute(req, res, url, body = {}) {
    const p = url.pathname;
    const method = req.method;
    const w = workOf(state);

    if (p === '/api/work' && method === 'GET') {
      return json(res, 200, { ok: true, work: snapshot() });
    }

    if (p === '/api/work/events' && method === 'GET') {
      const out = sse(res);
      const client = { send: (payload) => out.send(payload), close: () => out.close() };
      workClients.add(client);
      out.send({ type: 'work', reason: 'init', work: snapshot() });
      const ping = setInterval(() => out.send({ type: 'ping', at: nowIso() }), 20_000);
      ping.unref?.();
      const cleanup = () => {
        clearInterval(ping);
        workClients.delete(client);
      };
      res.on('close', cleanup);
      req.on('close', cleanup);
      return true;
    }

    if (p === '/api/work/reports' && method === 'GET') {
      return json(res, 200, { ok: true, reports: w.reports.slice(-30) });
    }

    if (p === '/api/work/tasks/clear' && method === 'POST') {
      const statuses = Array.isArray(body.statuses) && body.statuses.length
        ? body.statuses.filter((s) => TERMINAL_STATUSES.includes(s))
        : ['completed', 'cancelled', 'failed'];
      const before = w.tasks.length;
      w.tasks = w.tasks.filter((t) => !statuses.includes(t.status) || running.has(t.id));
      save();
      publishWork('tasks_cleared', { type: 'tasks_cleared', removed: before - w.tasks.length }, { immediate: true });
      return json(res, 200, { ok: true, removed: before - w.tasks.length, work: snapshot() });
    }

    if (p === '/api/work/tasks' && method === 'POST') {
      let botId = body.botId || null;
      if (!botId) botId = state.bots[0]?.id || null;
      const bot = state.bots.find((b) => b.id === botId);
      if (!bot) return json(res, 400, { error: 'Choose an agent for this task.' });
      const instructions = String(body.instructions || body.text || '').trim();
      if (!instructions) return json(res, 400, { error: 'Task instructions are required.' });
      if (w.settings.emergencyStop) return json(res, 409, { error: 'Emergency stop is active. Resume work first.' });
      const afk = body.afk === true;
      if (afk && !w.afk.enabled) return json(res, 400, { error: 'Turn on AFK Mode before queueing AFK tasks.' });
      try {
        const task = createTask(state, {
          title: String(body.title || '').trim().slice(0, 120) || instructions.split('\n')[0].slice(0, 64),
          instructions,
          objective: String(body.objective || instructions).slice(0, 4000),
          requirements: Array.isArray(body.requirements) ? body.requirements : [],
          botId: bot.id,
          sessionId: body.sessionId || null,
          projectId: body.projectId || null,
          priority: WORK_PRIORITIES.includes(body.priority) ? body.priority : 'normal',
          dependsOn: Array.isArray(body.dependsOn) ? body.dependsOn.map(String) : [],
          source: afk ? 'afk' : 'manual',
          afk,
          background: afk || body.background === true,
          autoStart: body.autoStart !== false,
        });
        save();
        publishWork('task', { type: 'task', task: publicTask(task) }, { immediate: true });
        pump();
        return json(res, 200, { ok: true, task: publicTask(taskById(state, task.id)), work: snapshot() });
      } catch (err) {
        return json(res, 409, { error: err?.message || 'Could not create task.' });
      }
    }

    const ckMatch = /^\/api\/work\/tasks\/([\w-]+)\/checklist\/([\w-]+)$/.exec(p);
    if (ckMatch && (method === 'POST' || method === 'PATCH')) {
      const task = taskById(state, ckMatch[1]);
      if (!task) return json(res, 404, { error: 'task not found' });
      const item = updateChecklistItem(state, task.id, ckMatch[2], {
        status: CHECK_STATES.includes(body.status) ? body.status : undefined,
        note: body.note !== undefined ? String(body.note) : undefined,
      });
      if (!item) return json(res, 404, { error: 'checklist item not found' });
      save();
      publishWork('plan', { type: 'plan', task: publicTask(taskById(state, task.id)) }, { immediate: true });
      return json(res, 200, { ok: true, item, task: publicTask(taskById(state, task.id)), work: snapshot() });
    }

    const actionMatch = /^\/api\/work\/tasks\/([\w-]+)\/(pause|resume|cancel|retry|start|move-up|move-down)$/.exec(p);
    if (actionMatch && method === 'POST') {
      const task = taskById(state, actionMatch[1]);
      if (!task) return json(res, 404, { error: 'task not found' });
      const action = actionMatch[2];
      const rt = running.get(task.id);
      let error = null;
      const prevStatus = task.status;

      if (action === 'pause') {
        if (rt) {
          rt.stopReason = 'pause';
          rt.inbox.push({ kind: 'pause', text: 'Paused by user.' });
          task.note = 'Pausing at the next safe checkpoint…';
          task.updatedAt = nowIso();
        } else if (!TERMINAL_STATUSES.includes(task.status) && task.status !== 'paused') {
          updateTask(state, task.id, { status: 'paused', note: 'Paused by user.' });
        }
      } else if (action === 'resume' || action === 'start') {
        if (rt) {
          // already running
        } else if (task.status === 'awaiting_approval') {
          const q = task.awaitingQuestionId ? w.questions.find((x) => x.id === task.awaitingQuestionId) : null;
          error = q && q.status === 'open'
            ? 'Answer or dismiss the question first.'
            : 'Resolve the pending approval first.';
        } else if (task.status === 'running') {
          // nothing to do
        } else {
          task.status = 'queued';
          task.autoStart = true;
          task.completedAt = null;
          task.error = prevStatus === 'failed' ? '' : task.error;
          task.note = action === 'start' && prevStatus === 'paused' ? 'Resuming…' : task.note || '';
          task._bootChecked = true;
          task.updatedAt = nowIso();
          addTimeline(state, { type: 'task_resumed', title: `Queued to resume: ${task.title}`, taskId: task.id, botId: task.botId });
        }
      } else if (action === 'cancel') {
        if (rt) {
          rt.stopReason = 'cancel';
          rt.inbox.push({ kind: 'cancel', text: 'Cancelled by user.' });
          const timer = setTimeout(() => {
            if (running.get(task.id) === rt) {
              try {
                rt.controller?.abort();
              } catch {
                /* ignore */
              }
            }
          }, 4000);
          timer.unref?.();
        }
        cancelTask(state, task.id, { reason: 'Cancelled by user', by: 'user' });
        for (const a of w.approvals) {
          if (a.taskId === task.id && a.status === 'pending') {
            a.status = 'cancelled';
            a.resolvedAt = nowIso();
            a.resolvedBy = 'user';
            a.decision = 'cancelled';
          }
        }
      } else if (action === 'retry') {
        if (rt) {
          error = 'The task is still running.';
        } else if (['failed', 'blocked', 'cancelled', 'paused'].includes(task.status)) {
          task.status = 'queued';
          task.autoStart = true;
          task.error = '';
          task.note = 'Retrying…';
          task.completedAt = null;
          task._bootChecked = true;
          task.updatedAt = nowIso();
          addTimeline(state, { type: 'task_retry', title: `Retrying: ${task.title}`, taskId: task.id, botId: task.botId });
        } else if (task.status !== 'queued') {
          error = `A ${task.status} task cannot be retried.`;
        }
      } else if (action === 'move-up' || action === 'move-down') {
        const queued = w.tasks
          .filter((t) => t.status === 'queued' && t.botId === task.botId)
          .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.createdAt).localeCompare(String(b.createdAt)));
        const idx = queued.findIndex((t) => t.id === task.id);
        const swapIdx = action === 'move-up' ? idx - 1 : idx + 1;
        if (idx >= 0 && swapIdx >= 0 && swapIdx < queued.length) {
          const tmp = queued[idx];
          queued[idx] = queued[swapIdx];
          queued[swapIdx] = tmp;
          queued.forEach((t, i) => {
            t.order = i + 1;
            t.updatedAt = nowIso();
          });
        } else {
          error = 'Already at the edge of the queue.';
        }
      }

      if (error) return json(res, 409, { error });
      save();
      publishWork('task', { type: 'task', task: publicTask(taskById(state, task.id)) }, { immediate: true });
      pump();
      return json(res, 200, { ok: true, task: publicTask(taskById(state, task.id)), work: snapshot() });
    }

    const taskMatch = /^\/api\/work\/tasks\/([\w-]+)$/.exec(p);
    if (taskMatch) {
      const task = taskById(state, taskMatch[1]);
      if (!task) return json(res, 404, { error: 'task not found' });
      if (method === 'PATCH') {
        const patch = {};
        for (const k of ['title', 'instructions', 'objective', 'priority', 'dependsOn', 'order', 'autoStart']) {
          if (k in body) patch[k] = body[k];
        }
        if ('botId' in body) {
          const bot = state.bots.find((b) => b.id === body.botId);
          if (!bot) return json(res, 400, { error: 'agent not found' });
          patch.botId = bot.id;
        }
        updateTask(state, task.id, patch);
        save();
        publishWork('task', { type: 'task', task: publicTask(taskById(state, task.id)) }, { immediate: true });
        return json(res, 200, { ok: true, task: publicTask(taskById(state, task.id)), work: snapshot() });
      }
      if (method === 'DELETE') {
        if (running.has(task.id)) return json(res, 409, { error: 'Cancel the running task first.' });
        w.tasks = w.tasks.filter((t) => t.id !== task.id);
        save();
        publishWork('task_removed', { type: 'task_removed', taskId: task.id }, { immediate: true });
        return json(res, 200, { ok: true, work: snapshot() });
      }
    }

    const qMatch = /^\/api\/work\/questions\/([\w-]+)\/(answer|dismiss)$/.exec(p);
    if (qMatch && method === 'POST') {
      const q = w.questions.find((x) => x.id === qMatch[1]);
      if (!q) return json(res, 404, { error: 'question not found' });
      if (q.status !== 'open') return json(res, 409, { error: 'This question was already answered.', question: q });
      if (qMatch[2] === 'answer') {
        const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
        for (const item of q.questions) {
          const value = answers[item.id];
          const empty = value == null || (Array.isArray(value) ? !value.length : !String(value).trim());
          if (empty && !item.required) continue;
          const numeric = ['slider', 'number'].includes(item.type);
          const invalidChoice = !item.allowCustom && item.options.length &&
            [value].flat().some(v => !item.options.some(o => o.value === v || o.label === v || (item.type === 'confirm' && typeof v === 'boolean' && o.value === (v ? 'yes' : 'no'))));
          if (empty || invalidChoice || (numeric && (!Number.isFinite(value) || value < item.min || value > item.max))) {
            return json(res, 400, { error: 'Check your answer for ' + item.prompt });
          }
        }
        answerQuestion(state, q.id, answers, { by: 'user', summary: String(body.note || '') });
      } else {
        dismissQuestion(state, q.id, { by: 'user', note: String(body.note || '') });
      }
      save();
      publishWork('question', { type: 'question', question: q }, { immediate: true });
      pump();
      return json(res, 200, { ok: true, question: q, work: snapshot() });
    }

    const aMatch = /^\/api\/work\/approvals\/([\w-]+)$/.exec(p);
    if (aMatch && method === 'POST') {
      const a = w.approvals.find((x) => x.id === aMatch[1]);
      if (!a) return json(res, 404, { error: 'approval not found' });
      if (a.status !== 'pending') return json(res, 409, { error: `Already ${a.status}.`, approval: a });
      const decision = body.decision === 'approved' || body.approve === true ? 'approved' : 'denied';
      resolveApproval(state, a.id, { decision, by: 'user', note: String(body.note || '') });
      if (a.kind === 'graduation') {
        try {
          handleGraduationApproval(a, decision, String(body.note || ''));
        } catch (err) {
          console.error('[family] graduation approval failed:', err?.message || err);
        }
      }
      save();
      publishWork('approval', { type: 'approval', approval: a }, { immediate: true });
      pump();
      return json(res, 200, { ok: true, approval: a, work: snapshot() });
    }

    if (p === '/api/work/notifications/read' && method === 'POST') {
      const ids = Array.isArray(body.ids) ? new Set(body.ids.map(String)) : null;
      for (const n of w.notifications) {
        if (body.all === true || (ids && ids.has(n.id)) || (body.id && n.id === body.id) || (!ids && !body.id && !body.all)) {
          n.read = true;
        }
      }
      save();
      publishWork('notifications', { type: 'notifications_read' }, { immediate: true });
      return json(res, 200, { ok: true, work: snapshot() });
    }

    if (p === '/api/work/settings' && method === 'POST') {
      if (body.settings && typeof body.settings === 'object') w.settings = { ...w.settings, ...body.settings };
      if (body.afkSettings && typeof body.afkSettings === 'object') {
        w.afk.settings = { ...w.afk.settings, ...body.afkSettings };
      }
      // Forced normalization only sanitizes settings; live running tasks stay
      // running (boot recovery is skipped when force is used without boot).
      ensureWorkState(state, true);
      save();
      publishWork('settings', { type: 'settings', settings: workOf(state).settings }, { immediate: true });
      pump();
      return json(res, 200, {
        ok: true,
        settings: workOf(state).settings,
        afkSettings: workOf(state).afk.settings,
        work: snapshot(),
      });
    }

    if (p === '/api/work/afk' && method === 'POST') {
      const action = String(body.action || '').toLowerCase();
      if (action === 'enable' || action === 'save') {
        if (action === 'enable' && w.settings.emergencyStop) {
          return json(res, 409, { error: 'Emergency stop is active. Resume work before enabling AFK Mode.' });
        }
        const settings = body.settings && typeof body.settings === 'object' ? { ...body.settings } : {};
        if (Array.isArray(settings.approvedWorkspaces)) settings.approvedWorkspaces = settings.approvedWorkspaces.map(String).slice(0, 20);
        if (action === 'save') configureAfk(state, { scope: body.scope, settings });
        else enableAfk(state, { scope: body.scope, settings, until: body.until || null });
        const updated = ensureWorkState(state, true);
        for (const rt of running.values()) {
          if (rt.afk && !isTaskInScope(updated, taskById(state, rt.taskId), updated.afk.scope)) {
            rt.stopReason = 'pause';
            rt.inbox.push({ kind: 'pause', text: 'Outside the updated AFK scope.' });
          }
        }
        save();
        publishWork('afk', { type: 'afk', afk: updated.afk }, { immediate: true });
        if (updated.afk.enabled) pump();
        return json(res, 200, { ok: true, afk: updated.afk, work: snapshot() });
      }
      if (action === 'disable' || action === 'stop') {
        const reason = String(body.reason || 'Turned off by user').slice(0, 200);
        const { report } = disableAfk(state, { reason });
        for (const rt of running.values()) {
          if (rt.afk) {
            rt.stopReason = 'pause';
            rt.inbox.push({ kind: 'pause', text: 'AFK Mode was turned off.' });
          }
        }
        save();
        publishWork('afk', { type: 'afk', afk: w.afk, report }, { immediate: true });
        return json(res, 200, { ok: true, afk: w.afk, report, work: snapshot() });
      }
      if (action === 'emergency') {
        w.settings.emergencyStop = true;
        let report = null;
        if (w.afk.enabled) {
          const out = disableAfk(state, { reason: 'Emergency stop' });
          report = out.report;
        }
        w.afk.stoppedReason = 'Emergency stop';
        for (const rt of running.values()) {
          rt.stopReason = 'pause';
          rt.inbox.push({ kind: 'pause', text: 'Emergency stop.' });
          const timer = setTimeout(() => {
            if (running.get(rt.taskId) === rt) {
              try {
                rt.controller?.abort();
              } catch {
                /* ignore */
              }
            }
          }, 3000);
          timer.unref?.();
        }
        for (const t of w.tasks) {
          if (t.status === 'queued') {
            t.status = 'paused';
            t.pausedReason = 'emergency';
            t.note = 'Paused by emergency stop.';
            t.updatedAt = nowIso();
          }
        }
        addTimeline(state, {
          type: 'emergency_stop',
          title: 'Emergency stop activated',
          detail: 'All running and queued work was stopped. Nothing will run until you resume work.',
        });
        notify(state, {
          kind: 'afk',
          level: 'error',
          title: 'Emergency stop',
          body: 'All autonomous and queued work was stopped. Nothing will run until you resume work.',
        });
        save();
        publishWork('afk', { type: 'afk', afk: w.afk, report, emergencyStop: true }, { immediate: true });
        return json(res, 200, { ok: true, afk: w.afk, report, work: snapshot() });
      }
      if (action === 'resume' || action === 'clear-emergency') {
        w.settings.emergencyStop = false;
        if (w.afk.stoppedReason === 'Emergency stop') w.afk.stoppedReason = null;
        addTimeline(state, { type: 'emergency_cleared', title: 'Emergency stop cleared', detail: 'Work can run again.' });
        save();
        publishWork('afk', { type: 'afk', afk: w.afk }, { immediate: true });
        pump();
        return json(res, 200, { ok: true, afk: w.afk, work: snapshot() });
      }
      if (action === 'report') {
        let report = w.reports.slice().reverse().find(r => r.kind === 'afk');
        if (w.afk.enabled) {
          report = buildAfkReport(state, { reason: 'Session report requested' });
          w.reports.push(report);
          if (w.reports.length > 60) w.reports.shift();
          save();
        }
        if (!report) return json(res, 404, { error: 'No AFK session yet.' });
        return json(res, 200, { ok: true, report, work: snapshot() });
      }
      return json(res, 400, { error: 'unknown AFK action' });
    }

    if (p === '/api/work/lockin' && method === 'POST') {
      const action = String(body.action || '').toLowerCase();
      if (action === 'start') {
        if (w.settings.emergencyStop) return json(res, 409, { error: 'Emergency stop is active.' });
        const li = startLockIn(state, {
          scope: body.scope,
          taskIds: body.taskIds,
          durationMin: body.durationMin,
          until: body.until,
          celebrate: body.celebrate,
        });
        save();
        publishWork('lockin', { type: 'lockin', lockIn: li }, { immediate: true });
        pump();
        return json(res, 200, { ok: true, lockIn: li, work: snapshot() });
      }
      if (action === 'pause') {
        pauseLockIn(state, true);
        save();
        publishWork('lockin', { type: 'lockin', lockIn: w.lockIn }, { immediate: true });
        return json(res, 200, { ok: true, lockIn: w.lockIn, work: snapshot() });
      }
      if (action === 'resume') {
        pauseLockIn(state, false);
        save();
        publishWork('lockin', { type: 'lockin', lockIn: w.lockIn }, { immediate: true });
        pump();
        return json(res, 200, { ok: true, lockIn: w.lockIn, work: snapshot() });
      }
      if (action === 'end') {
        const li = endLockIn(state, {
          reason: String(body.reason || 'Ended by user').slice(0, 200),
          completed: body.completed === true,
        });
        save();
        publishWork('lockin', { type: 'lockin', lockIn: li }, { immediate: true });
        return json(res, 200, { ok: true, lockIn: li, work: snapshot() });
      }
      return json(res, 400, { error: 'unknown Lock-In action' });
    }

    const cpMatch = /^\/api\/work\/checkpoints\/([\w-]+)\/restore$/.exec(p);
    if (cpMatch && method === 'POST') {
      const cp = w.checkpoints.find(c => c.id === cpMatch[1]);
      const target = cp && taskById(state, cp.taskId);
      if (!target) return json(res, 404, { error: 'Checkpoint or task no longer available.' });
      if (running.has(target.id) || ['running', 'awaiting_approval'].includes(target.status)) {
        return json(res, 409, { error: 'Pause the task and resolve any pending approvals first.' });
      }
      if (body.fileOnly === true) {
        if (!cp.fileBackup || cp.botId !== target.botId || body.confirmPath !== cp.fileBackup.relative ||
            [...running.values()].some(rt => rt.botId === target.botId)) {
          return json(res, 409, { error: 'Check the file and wait for this agent to finish before undoing.' });
        }
        try {
          undoWorkspaceWrite(state, cp, botWorkspace(cp.botId));
        } catch (e) {
          return json(res, 409, { error: e.message });
        }
        save();
        publishWork('checkpoint', { type: 'task', task: publicTask(target) }, { immediate: true });
        return json(res, 200, { ok: true, work: snapshot() });
      }
      if (['completed','cancelled'].includes(target.status)) return json(res, 409, { error: 'Closed tasks cannot resume.' });
      const task = restoreCheckpoint(state, cpMatch[1], { resume: true });
      if (!task) return json(res, 404, { error: 'checkpoint not found' });
      save();
      publishWork('checkpoint', { type: 'task', task: publicTask(task) }, { immediate: true });
      pump();
      return json(res, 200, { ok: true, task: publicTask(task), work: snapshot() });
    }

    /* ---------------- Agent Families ---------------- */

    if (p === '/api/family' && method === 'GET') {
      return json(res, 200, { ok: true, family: publicFamilySummary(state) });
    }

    if (p === '/api/family/settings' && method === 'POST') {
      updateFamilySettings(state, body);
      save();
      publishWork('family', { type: 'family', reason: 'settings' }, { immediate: true });
      return json(res, 200, { ok: true, family: publicFamilySummary(state), work: snapshot() });
    }

    if (p === '/api/family/children' && method === 'POST') {
      if (!createBotFactory) return json(res, 500, { error: 'Bot factory unavailable.' });
      const out = createChild(state, body, { createBot: createBotFactory });
      if (!out.ok) return json(res, 400, { error: out.error });
      addTimeline(state, {
        type: 'family_child_created',
        title: `New child agent: ${out.bot.name}`,
        detail: `${out.child.specLabel} · child of ${out.child.parentName}`,
        botId: out.bot.id,
      });
      notify(state, {
        kind: 'family',
        level: 'success',
        title: `Welcome ${out.bot.name}!`,
        body: `${out.bot.name} joined ${out.child.parentName}'s family as a ${out.child.specLabel} (Newborn).`,
        botId: out.bot.id,
      });
      save();
      publishWork('family', { type: 'family', reason: 'child_created', childId: out.bot.id, child: out.child }, { immediate: true });
      return json(res, 200, { ok: true, child: out.child, family: publicFamilySummary(state), work: snapshot() });
    }

    const famChildMatch = /^\/api\/family\/children\/([\w-]+)\/(update|enroll|graduate)$/.exec(p);
    if (famChildMatch && method === 'POST') {
      const childId = famChildMatch[1];
      const action = famChildMatch[2];
      const rec = childRecord(state, childId);
      const bot = state.bots.find((b) => b.id === childId);
      if (!rec || !bot) return json(res, 404, { error: 'Child agent not found.' });

      if (action === 'update') {
        const out = updateChild(state, childId, body, { cleanAppearance: cleanAppearanceFn });
        if (!out.ok) return json(res, 400, { error: out.error });
        if (out.statusChanged) {
          if (out.statusChanged.to !== 'active') {
            for (const rt of running.values()) {
              if (rt.botId === childId) {
                rt.stopReason = 'pause';
                rt.inbox.push({ kind: 'pause', text: 'Paused by family controls.' });
              }
            }
            if (out.statusChanged.to === 'archived') {
            }
            notify(state, {
              kind: 'family',
              title: `${bot.name} ${out.statusChanged.to === 'archived' ? 'archived' : 'paused'}`,
              body: 'Queued work stays queued and will resume when reactivated.',
              botId: childId,
            });
          } else {
            notify(state, {
              kind: 'family',
              level: 'success',
              title: `${bot.name} is active again`,
              body: 'Queued work can run again.',
              botId: childId,
            });
            setTimeout(() => pump(), 40);
          }
        }
        save();
        publishWork('family', { type: 'family', reason: 'child_updated', childId }, { immediate: true });
        return json(res, 200, { ok: true, child: out.child, family: publicFamilySummary(state), work: snapshot() });
      }

      if (action === 'enroll') {
        const course = courseById(body.courseId);
        if (!course) return json(res, 404, { error: 'Academy course not found.' });
        if (rec.status === 'archived') return json(res, 400, { error: 'Unarchive the child before enrolling in Academy courses.' });
        const existing = rec.academy[course.id];
        if (existing?.status === 'completed') return json(res, 400, { error: 'That course is already completed.' });
        const liveTask = existing?.taskId ? taskById(state, existing.taskId) : null;
        if (existing?.status === 'enrolled' && liveTask && !TERMINAL_STATUSES.includes(liveTask.status)) {
          return json(res, 409, { error: 'Already enrolled ? the course task is in progress.', taskId: existing.taskId });
        }
        let task;
        try {
          task = createTask(state, {
            title: `Academy: ${course.title}`,
            instructions: [
              `[Agent Academy] Course: ${course.title}`,
              course.description,
              '',
              'Practice work:',
              course.practice,
              '',
              'Do the practice work above in your own words (use files or a short deliverable when useful), then give a concise summary of what you learned and produced.',
            ].join('\n'),
            objective: `Complete the Academy course ${course.title}`,
            botId: childId,
            source: 'academy',
            priority: 'normal',
            autoStart: true,
            labels: ['academy', course.id],
          });
        } catch (err) {
          return json(res, 409, { error: err?.message || 'Could not create the Academy task.' });
        }
        enrollCourse(state, childId, course.id, { taskId: task.id });
        addTimeline(state, {
          type: 'family_academy_enrolled',
          title: `${bot.name} enrolled in ${course.title}`,
          detail: course.description,
          taskId: task.id,
          botId: childId,
        });
        notify(state, {
          kind: 'family',
          title: `Academy: ${bot.name} started ${course.title}`,
          body: course.description,
          taskId: task.id,
          botId: childId,
        });
        save();
        publishWork('task', { type: 'task', task: publicTask(task) }, { immediate: true });
        publishWork('family', { type: 'family', reason: 'academy_enrolled', childId, courseId: course.id }, { immediate: true });
        setTimeout(() => pump(), 50);
        return json(res, 200, { ok: true, task: publicTask(task), family: publicFamilySummary(state), work: snapshot() });
      }

      if (action === 'graduate') {
        const decision = body.decision === 'approve' || body.decision === 'approved' ? 'approve' : body.decision === 'deny' || body.decision === 'denied' ? 'deny' : 'request';
        if (decision === 'request') {
          const out = requestGraduation(state, childId);
          if (!out.ok) return json(res, 400, { error: out.error });
          if (out.requested) {
            const a = addApproval(state, {
              kind: 'graduation',
              title: `Graduation approval: ${bot.name}`,
              detail: `${bot.name} is ready to graduate. Approve to promote them to Graduate.`,
              botId: childId,
              payload: { childId },
            });
            notify(state, {
              kind: 'approval',
              level: 'info',
              title: `Graduation approval needed: ${bot.name}`,
              body: 'Approve or deny in the Inbox or Family tab.',
              approvalId: a?.id || null,
              botId: childId,
            });
            publishWork('approval', { type: 'approval', approval: a }, { immediate: true });
          }
          save();
          publishWork('family', { type: 'family', reason: 'graduation_requested', childId }, { immediate: true });
          return json(res, 200, { ok: true, child: out.child, family: publicFamilySummary(state), work: snapshot() });
        }
        for (const a of w.approvals) {
          if (a.kind === 'graduation' && a.status === 'pending' && a.payload?.childId === childId) {
            resolveApproval(state, a.id, { decision: decision === 'approve' ? 'approved' : 'denied', by: 'user', note: String(body.note || '') });
            publishWork('approval', { type: 'approval', approval: a }, { immediate: true });
          }
        }
        handleGraduationApproval({ payload: { childId } }, decision === 'approve' ? 'approved' : 'denied', String(body.note || ''));
        save();
        return json(res, 200, { ok: true, child: childView(state, childId), family: publicFamilySummary(state), work: snapshot() });
      }
    }

    const famReviewMatch = /^\/api\/family\/reviews\/([\w-]+)$/.exec(p);
    if (famReviewMatch && method === 'POST') {
      const review = reviewById(state, famReviewMatch[1]);
      if (!review) return json(res, 404, { error: 'Review not found.' });
      const decision = body.decision === 'approved' || body.decision === 'approve' ? 'approved' : 'changes';
      if (decision === 'approved') {
        if (review.status !== 'approved') approveFamilyReview(review, { by: 'user', feedback: String(body.note || '') });
      } else {
        const ok = requeueChildTaskForReview(review, String(body.note || 'Please revise the work.'), 'You');
        if (!ok) {
          review.status = 'changes_requested';
          review.feedback = String(body.note || '').slice(0, 1200);
          review.note = 'Could not re-queue the task (missing task, cancelled, or revision limit reached).';
          review.updatedAt = nowIso();
          notify(state, {
            kind: 'family',
            level: 'warn',
            title: `Changes requested: ${review.title}`,
            body: review.feedback.slice(0, 200),
            taskId: review.taskId,
            botId: review.childId,
          });
          publishWork('family', { type: 'family', reason: 'review_changes', reviewId: review.id, childId: review.childId }, { immediate: true });
        }
      }
      save();
      setTimeout(() => pump(), 50);
      return json(res, 200, { ok: true, review, family: publicFamilySummary(state), work: snapshot() });
    }

    return false;
  }

  function failRuntime(runtime, err) {
    if (!runtime) return;
    if (running.get(runtime.taskId) !== runtime) return;
    try {
      finalizeRuntime(runtime, { error: err?.message || String(err) || 'The turn failed.' });
    } catch {
      running.delete(runtime.taskId);
      if (liveTurns.get(runtime.sessionId) === runtime) liveTurns.delete(runtime.sessionId);
    }
  }

  function setTownRuntime(rt) {
    townRuntime = rt || null;
  }

  /**
   * Pause or resume every queued/running task belonging to a town or agent.
   * Running tasks stop at their next safe checkpoint; queued tasks are held
   * without consuming tokens or model calls.
   */
  function pauseTownTasks(townId, paused, botIds = []) {
    const bots = new Set(botIds || []);
    const affected = workOf(state).tasks.filter((t) => t.townId === townId || (t.botId && bots.has(t.botId)));
    let changed = 0;
    for (const t of affected) {
      if (paused) {
        if (t.status === 'queued') {
          updateTask(state, t.id, { status: 'paused' });
          t.pausedReason = 'town_paused';
          t.note = 'Town paused by owner. Resume the town to continue.';
          t.updatedAt = nowIso();
          changed++;
        } else if (t.status === 'running') {
          for (const rt of running.values()) {
            if (rt.taskId === t.id) {
              rt.stopReason = 'pause';
              rt.inbox.push({ kind: 'pause', text: 'Paused because the town or agent was paused by the owner.' });
              changed++;
            }
          }
        } else if (t.status === 'paused' && t.pausedReason !== 'town_paused') {
          t.pausedReason = 'town_paused';
          t.updatedAt = nowIso();
          changed++;
        }
      } else if (t.status === 'paused' && t.pausedReason === 'town_paused') {
        for (const rt of running.values()) if (rt.taskId === t.id) rt.stopReason = 'pause';
        updateTask(state, t.id, { status: 'queued' });
        t.pausedReason = '';
        t.note = 'Town resumed; task re-queued.';
        t.updatedAt = nowIso();
        changed++;
      }
    }
    if (changed) {
      save();
      publishWork(paused ? 'town_paused' : 'town_resumed', { type: 'town', townId, paused }, { immediate: true });
      setTimeout(() => pump(), 60);
    }
    return changed;
  }

  function pauseAgentTasks(botId, paused, reason = 'Agent paused by owner.') {
    let changed = 0;
    for (const t of workOf(state).tasks) {
      if (t.botId !== botId) continue;
      if (paused) {
        if (t.status === 'queued') {
          updateTask(state, t.id, { status: 'paused' });
          t.pausedReason = 'town_agent_paused';
          t.note = reason;
          changed++;
        } else if (t.status === 'running') {
          for (const rt of running.values()) if (rt.taskId === t.id) {
            rt.stopReason = 'pause';
            rt.inbox.push({ kind: 'pause', text: reason });
            changed++;
          }
        }
      } else if (t.status === 'paused' && ['town_agent_paused', 'town_paused'].includes(t.pausedReason)) {
        updateTask(state, t.id, { status: 'queued' });
        t.pausedReason = '';
        t.note = 'Agent resumed; task re-queued.';
        changed++;
      }
    }
    if (changed) {
      save();
      publishWork(paused ? 'agent_paused' : 'agent_resumed', { type: 'town', botId, paused }, { immediate: true });
      setTimeout(() => pump(), 60);
    }
    return changed;
  }

  function init() {
    try {
      ensureWorkState(state);
      ensureFamily(state);
      snapshot();
    } catch {
      /* ignore */
    }
    if (pumpTimer) clearInterval(pumpTimer);
    pumpTimer = setInterval(() => {
      try {
        pump();
      } catch {
        /* ignore */
      }
    }, 1500);
    pumpTimer.unref?.();
    const first = setTimeout(() => {
      try {
        pump();
      } catch {
        /* ignore */
      }
    }, 800);
    first.unref?.();
  }

  return {
    init,
    publicSummary: snapshot,
    handleRoute,
    createChatRuntime,
    handleLiveMessage,
    makeWorkContext,
    failRuntime,
    liveRuntimeFor: (sessionId) => activeRuntimeForSession(sessionId),
    pump,
    runningCount: () => running.size,
    setTownRuntime,
    pauseTownTasks,
    pauseAgentTasks,
  };
}
