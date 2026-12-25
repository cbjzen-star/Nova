/**
 * Town 2.0 runtime bridge.
 *
 * Drives the living town from REAL Nova work: mayor planning tasks, dependency-
 * aware assignments, supervision, project review, child subagents with inherited
 * cookbooks, construction milestones backed by world edits, news distribution
 * and persistent Town 2.0 storage. Agents outside towns are untouched.
 */
import { json, nowIso, uid } from './util.js';
import * as T2 from './town2.js';
import {
  workOf, taskById, createTask, updateTask, addTimeline, notify, TERMINAL_STATUSES,
} from './workforce.js';
import {
  childRecord, childView, publicFamilySummary, createChild, updateChild,
} from './families.js';

const I2 = T2.__town2Internal;
const todayKey = () => new Date().toISOString().slice(0, 10);
const townLabel = (town) => `town:${town.id}`;

function pubTask(task) {
  if (!task) return null;
  return {
    id: task.id, title: task.title, status: task.status, botId: task.botId, botName: task.botName || null,
    projectId: task.projectId || null, parentTaskId: task.parentTaskId || null,
    priority: task.priority, source: task.source || 'town', summary: task.summary || '', error: task.error || '',
    tokens: Number(task.tokens) || 0, createdAt: task.createdAt, updatedAt: task.updatedAt,
    completedAt: task.completedAt || null, progress: task.progress || null,
    labels: Array.isArray(task.labels) ? task.labels.slice(0, 12) : [],
  };
}

export function createTownRuntime(deps = {}) {
  const { state, save, town2State, saveTown2, workRuntime, createBot, cleanAppearance } = deps;
  const data = T2.ensureTown2State(town2State);
  let timer = null;
  let ticking = false;

  function saveTown() {
    try { saveTown2?.(); } catch (err) { console.error('[town2] save failed:', err?.message || err); }
  }
  function saveWork() {
    try { save?.(); } catch (err) { console.error('[town2] state save failed:', err?.message || err); }
  }
  function workTasks() {
    return workOf(state).tasks || [];
  }
  function townById(townId) {
    return data.towns.find((t) => t.id === townId) || null;
  }
  function townForBot(botId) {
    return T2.town2ForBot(data, botId);
  }
  function botById(id) {
    return (state.bots || []).find((b) => b.id === id) || null;
  }
  function townMembers(town) {
    return [...new Set([...(town.residentIds || []), ...(town.childIds || [])])];
  }
  function townBots(town) {
    return townMembers(town).map(botById).filter(Boolean);
  }
  function townTaskList(town) {
    const members = new Set(townMembers(town));
    return workTasks().filter((task) => task.townId === town.id || (task.botId && members.has(task.botId)));
  }
  function tokensToday(town) {
    const day = todayKey();
    const members = new Set(townMembers(town));
    let total = 0;
    for (const task of workTasks()) {
      if (String(task.createdAt || '').slice(0, 10) !== day) continue;
      if (task.townId !== town.id && !members.has(task.botId)) continue;
      total += Number(task.tokens) || 0;
    }
    return total;
  }
  function budgetExhausted(town) {
    const limit = Number(town.settings?.limits?.tokenBudget) || 0;
    return limit > 0 && tokensToday(town) >= limit;
  }
  function findProjectTask(town, project, task) {
    if (!project || !task) return false;
    return project.taskIds.includes(task.id) || task.projectId === project.id;
  }

  /* ---------------------------------------------------------------- */
  /* Default clean town                                               */
  /* ---------------------------------------------------------------- */

  function ensureDefaultTown() {
    if (data.towns.length || data.defaultTownInitialized) return null;
    const regularBots = (state.bots || []).filter((b) => !state.family?.children?.[b.id]);
    if (!regularBots.length) return null;
    const residents = regularBots.slice(0, 40).map((b) => b.id);
    const town = T2.town2Create(data, {
      name: 'Nova Town',
      purpose: 'A small living town where Nova agents coordinate real work, share knowledge and build together.',
      template: 'classic',
      style: 'verdant',
      mayorId: residents[0],
      residentIds: residents,
      constitution: [
        'Preserve all existing project files unless a change is necessary for the task.',
        'Test substantial changes against the original requirements before declaring work complete.',
        'Do not claim unfinished or unverified work is complete.',
        'Ask the owner before destructive or irreversible changes.',
        'Respect the town resource limits and pause controls.',
      ],
    }, state.bots, { ownerId: 'owner' });
    data.defaultTownInitialized = true;
    saveTown();
    return town;
  }

  /* ---------------------------------------------------------------- */
  /* Child / family lifecycle and town attachment                     */
  /* ---------------------------------------------------------------- */

  function syncChildren() {
    let changed = false;
    const family = state.family?.children || {};
    for (const town of data.towns) {
      const memberSet = new Set(townMembers(town));
      for (const [childId, rec] of Object.entries(family)) {
        if (!rec || !botById(childId)) continue;
        const parentInTown = memberSet.has(rec.parentId) || rec.townId === town.id;
        if (!parentInTown) continue;
        if (rec.townId && rec.townId !== town.id) continue;
        if (!town.childIds.includes(childId)) {
          town.childIds.push(childId);
          rec.townId = town.id;
          memberSet.add(childId);
          changed = true;
          try {
            T2.town2InheritKnowledge(data, town.id, childId, rec.parentId, { specialization: rec.specialization || 'general', projectId: rec.projectId || null });
            T2.town2AddHistory(town, { type: 'child_joined', title: `Child agent joined town: ${botById(childId)?.name || childId}`, detail: `Child of ${botById(rec.parentId)?.name || rec.parentId} · ${rec.lifecycle || 'permanent'}`, botId: childId, actor: 'family' });
          } catch { /* ignore individual inheritance errors */ }
        }
        if (!rec.lifecycle) { rec.lifecycle = 'permanent'; changed = true; }
      }
    }
    return changed;
  }

  function wakeChild(childId) {
    const rec = state.family?.children?.[childId];
    if (rec && rec.dormant) { rec.dormant = false; saveWork(); }
  }

  function checkChildLifecycle(town) {
    let changed = false;
    for (const childId of [...town.childIds]) {
      const rec = state.family?.children?.[childId];
      const bot = botById(childId);
      if (!rec || !bot) continue;
      const activeTasks = workTasks().filter((t) => t.botId === childId && !TERMINAL_STATUSES.includes(t.status));
      const pendingReview = (state.family?.reviews || []).some((r) => r.childId === childId && r.status === 'pending');
      if (rec.lifecycle === 'temporary' && rec.status === 'active' && !activeTasks.length && !pendingReview) {
        rec.status = 'archived';
        rec.dormant = false;
        rec.archivedAt = nowIso();
        rec.archiveReason = 'Temporary assignment completed';
        T2.town2AddHistory(town, { type: 'temporary_child_released', title: `Temporary child released: ${bot.name}`, detail: 'Their work, cookbook and history are preserved; they no longer appear in active town work.', botId: childId, actor: 'mayor' });
        changed = true;
      } else if (rec.lifecycle === 'project' && rec.projectId && rec.status === 'active' && !activeTasks.length && !pendingReview) {
        const project = town.projects.find((p) => p.id === rec.projectId);
        if (project && ['completed', 'cancelled'].includes(project.status)) {
          rec.status = 'archived';
          rec.archivedAt = nowIso();
          rec.archiveReason = 'Project completed';
          T2.town2AddHistory(town, { type: 'project_child_released', title: `Project child completed: ${bot.name}`, detail: `Project: ${project.title}`, botId: childId, projectId: project.id, actor: 'mayor' });
          changed = true;
        }
      }
      if (rec.status === 'active' && rec.lifecycle === 'permanent') {
        const lastActivity = Math.max(Date.parse(rec.bornAt || 0) || 0, ...activeTasks.map((t) => Date.parse(t.updatedAt || 0) || 0));
        if (!rec.dormant && !activeTasks.length && !pendingReview && lastActivity && Date.now() - lastActivity > 30 * 60 * 1000) {
          rec.dormant = true;
          T2.town2AddHistory(town, { type: 'child_dormant', title: `${bot.name} entered dormant rest`, detail: 'Their knowledge and family links are preserved. New assignments wake them.', botId: childId, actor: 'town' });
          changed = true;
        }
      }
      if (rec.dormant && activeTasks.length) {
        rec.dormant = false;
        T2.town2AddHistory(town, { type: 'child_awake', title: `${bot.name} woke up for a new assignment`, botId: childId, actor: 'town' });
        changed = true;
      }
    }
    return changed;
  }

  function createChildAgent(input, { parentId, taskId = null, projectId = null, townId = null, asOwner = false } = {}) {
    if (!createBot) return { ok: false, error: 'Bot factory unavailable.' };
    const town = townId ? townById(townId) : townForBot(parentId);
    if (!town) return { ok: false, error: 'Your parent agent is not a member of a Town 2.0 town.' };
    if (!town.residentIds.includes(parentId) && !town.childIds.includes(parentId)) return { ok: false, error: 'Parent is not a resident of this town.' };
    if (town.status === 'paused' && !asOwner) return { ok: false, error: 'Town is paused.' };
    if (town.settings.modules.families === false) return { ok: false, error: 'Agent Families are disabled in this town.' };
    if (!asOwner && town.settings.permissions.createChildren === false) return { ok: false, error: 'Child creation is disabled for agents in this town.' };
    if (town.pausedBotIds.includes(parentId) || town.pausedBotIds.includes('__children__')) return { ok: false, error: 'Agent is paused.' };
    const parent = botById(parentId);
    if (!parent) return { ok: false, error: 'Parent agent not found.' };
    const instructions = String(input.instructions || '').trim();
    if (!instructions) return { ok: false, error: 'A purpose/instructions are required for every child.' };
    const recParent = state.family?.children?.[parentId];
    const generation = recParent ? (Number(recParent.generation) || 1) + 1 : 1;
    if (generation > town.settings.limits.maxGeneration) return { ok: false, error: `Maximum family depth (${town.settings.limits.maxGeneration}) reached. Enforce depth limits instead of nesting further.` };
    const siblings = Object.values(state.family?.children || {}).filter((c) => c.parentId === parentId && c.status !== 'archived');
    if (siblings.length >= town.settings.limits.maxChildrenPerParent) return { ok: false, error: `${parent.name} already has ${siblings.length} active children (limit ${town.settings.limits.maxChildrenPerParent}).` };
    const activeSubagents = town.childIds.filter((id) => { const r = state.family?.children?.[id]; return r && r.status === 'active'; }).length;
    if (activeSubagents >= town.settings.limits.maxActiveSubagents) return { ok: false, error: `Town active subagent limit reached (${town.settings.limits.maxActiveSubagents}). Reuse existing children or wait for one to finish.` };
    const allTownChildren = data.towns.reduce((n, t) => n + (t.childIds || []).length, 0);
    if (allTownChildren >= T2.TOWN2_LIMITS.residents) return { ok: false, error: 'Town agent limit reached.' };
    const specialization = input.specialization || 'general';
    const activeDuplicate = siblings.find((c) => c.specialization === specialization && String(c.extraInstructions || '').trim() === instructions);
    if (activeDuplicate) return { ok: false, error: `An active child with the same specialization and instructions already exists: ${botById(activeDuplicate.id)?.name || activeDuplicate.id}. Reuse it instead of creating duplicate agents.` };
    const out = createChild(state, {
      parentId, name: input.name, specialization, instructions,
      lifecycle: input.lifecycle || 'temporary', townId: town.id, projectId: projectId || input.projectId || null,
    }, { createBot });
    if (!out.ok) return { ok: false, error: out.error || out.reason || 'Could not create child.' };
    const rec = state.family.children[out.bot.id];
    if (rec) {
      rec.lifecycle = ['temporary', 'project', 'permanent'].includes(input.lifecycle) ? input.lifecycle : 'temporary';
      rec.townId = town.id;
      rec.projectId = projectId || input.projectId || null;
      rec.dormant = false;
    }
    if (!town.childIds.includes(out.bot.id)) town.childIds.push(out.bot.id);
    let inherited = { entries: [], newsIds: [] };
    try {
      inherited = T2.town2InheritKnowledge(data, town.id, out.bot.id, parentId, {
        specialization,
        projectId: projectId || input.projectId || null,
        tags: [specialization, rec?.lifecycle || 'temporary'],
      });
    } catch (err) {
      console.error('[town2] inheritance warning:', err?.message || err);
    }
    T2.town2AddHistory(town, { type: 'child_created', title: `Child agent created: ${out.bot.name}`, detail: `${specialization} · ${rec?.lifecycle || 'temporary'} · parent ${parent.name} · inherited ${inherited.entries.length} cookbook entries and ${inherited.newsIds.length} bulletins`, botId: out.bot.id, projectId: projectId || input.projectId || null, actor: parentId });
    let task = null;
    if (input.taskInstructions || input.taskTitle || !asOwner) {
      const created = createTownTask(town, {
        title: input.taskTitle || `${input.name || 'Child'}: ${specialization} assignment`,
        instructions: input.taskInstructions || instructions,
        objective: input.taskTitle || instructions.slice(0, 200),
        botId: out.bot.id,
        projectId: projectId || input.projectId || null,
        parentTaskId: taskId,
        priority: input.priority || 'normal',
        source: 'town-child',
        actor: parentId,
        labels: ['town-child', specialization],
      }, { actor: parentId, ownerForced: true, skipMayorCheck: true, skipDuplicateCheck: true });
      task = created.task || null;
      if (created.error && !created.duplicate) {
        // A child must have a purpose; archive if its assignment could not be queued.
        rec.status = 'archived';
        rec.archiveReason = created.error;
        return { ok: false, error: `Child was created but its purpose task could not be queued: ${created.error}`, child: childView(state, out.bot.id), bot: out.bot };
      }
    }
    addTimeline(state, { type: 'town_child_created', title: `New child agent in ${town.name}: ${out.bot.name}`, detail: `${specialization} · inherits parent cookbook and town news`, botId: out.bot.id, projectId: projectId || null });
    saveWork();
    saveTown();
    setTimeout(() => workRuntime?.pump?.(), 80);
    return { ok: true, child: childView(state, out.bot.id), bot: { id: out.bot.id, name: out.bot.name }, task: task ? pubTask(task) : null, inherited: inherited.entries.length, newsIds: inherited.newsIds.length };
  }

  /* ---------------------------------------------------------------- */
  /* Tasks, assignment, duplicate prevention                          */
  /* ---------------------------------------------------------------- */

  function createTownTask(town, input = {}, opts = {}) {
    const actor = opts.actor || input.actor || 'owner';
    const ownerForced = opts.ownerForced === true;
    if (!town) return { error: 'Town not found.' };
    if (town.status === 'paused' && !ownerForced) return { error: 'Town is paused. Resume it before assigning new autonomous work.' };
    if (!ownerForced && town.settings.permissions.delegate === false) return { error: 'Delegation is disabled for agents in this town.' };
    if (!ownerForced && !opts.skipMayorCheck && town.mayorId !== actor) return { error: 'Only the current mayor or owner can assign town tasks.' };
    const bot = input.botId
      ? botById(input.botId)
      : (state.bots || []).find((b) => b.name.toLowerCase() === String(input.botName || '').toLowerCase()) || null;
    if (!bot) return { error: 'Choose an existing agent for this task.' };
    if (!town.residentIds.includes(bot.id) && !town.childIds.includes(bot.id)) return { error: `${bot.name} is not a resident of ${town.name}. Invite them first.` };
    if (town.pausedBotIds.includes(bot.id)) return { error: `${bot.name} is paused.` };
    if (state.family?.children?.[bot.id]) {
      const rec = state.family.children[bot.id];
      if (rec.status !== 'active') return { error: `${bot.name} is ${rec.status}; resume them before assigning work.` };
      if (rec.dormant) {
        rec.dormant = false;
        T2.town2AddHistory(town, { type: 'child_awake', title: `${bot.name} woke up for a new assignment`, botId: bot.id, actor });
      }
    }
    if (budgetExhausted(town)) return { error: 'The town daily token budget is exhausted. Raise the budget or wait until tomorrow.' };
    const title = String(input.title || '').trim().slice(0, 120);
    const instructions = String(input.instructions || '').trim().slice(0, 8000);
    if (!title || !instructions) return { error: 'Task title and instructions are required.' };
    const projectId = input.projectId || null;
    const project = projectId ? town.projects.find((p) => p.id === projectId) : null;
    if (projectId && !project) return { error: 'Project not found in this town.' };
    if (project && project.status === 'completed') return { error: 'This project is already complete. Create a follow-up project for new work.' };
    const projectTasks = workTasks().filter((t) => projectId && t.projectId === projectId);
    if (projectTasks.length >= 30) return { error: 'Project task limit reached. Consolidate remaining work into fewer tasks.' };
    const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const nTitle = norm(title), nInst = norm(instructions).slice(0, 140);
    if (!opts.skipDuplicateCheck) {
      const duplicate = workTasks().find((t) => {
        if (!t || !['queued', 'running', 'paused', 'blocked', 'awaiting_approval', 'completed'].includes(t.status)) return false;
        if (t.botId !== bot.id) return false;
        const sameTown = t.townId === town.id || townMembers(town).includes(t.botId);
        if (!sameTown) return false;
        const tTitle = norm(t.title), tInst = norm(t.instructions).slice(0, 140);
        return (tTitle === nTitle || (tInst && tInst === nInst)) && (!projectId || !t.projectId || t.projectId === projectId);
      });
      if (duplicate) return { duplicate: pubTask(duplicate), botName: duplicate.botName || bot.name };
    }
    const activeCount = townTaskList(town).filter((t) => !TERMINAL_STATUSES.includes(t.status)).length;
    const queueCap = Math.max(4, Number(town.settings.limits.maxConcurrent || 4) * 4);
    if (!ownerForced && activeCount >= queueCap) return { error: `Town work queue limit reached (${queueCap} active/queued assignments). Wait for work to finish before assigning more.` };
    // Dependencies must point to real known tasks.
    const dependsOn = Array.isArray(input.dependsOn) ? input.dependsOn.map(String).filter(Boolean).slice(0, 20) : [];
    for (const depId of dependsOn) if (!taskById(state, depId)) return { error: `Dependency task ${depId} was not found.` };
    let task;
    try {
      task = createTask(state, {
        title, instructions,
        objective: String(input.objective || instructions).slice(0, 4000),
        requirements: Array.isArray(input.requirements) ? input.requirements : [],
        botId: bot.id,
        projectId,
        parentTaskId: input.parentTaskId || null,
        priority: ['low', 'normal', 'high', 'urgent'].includes(input.priority) ? input.priority : 'normal',
        dependsOn,
        source: input.source || 'town-mayor',
        autoStart: true,
        labels: [...new Set(['town', townLabel(town), ...(input.labels || [])])],
      });
    } catch (err) {
      return { error: err?.message || 'Could not create task.' };
    }
    task.townId = town.id;
    task.projectId = projectId;
    if (project) {
      if (!project.taskIds.includes(task.id)) project.taskIds.push(task.id);
      if (project.status === 'planning' || project.status === 'blocked') project.status = 'active';
      if (project.milestones[0] && project.milestones[0].status === 'pending') { project.milestones[0].status = 'completed'; project.milestones[0].at = nowIso(); }
      if (project.milestones[1]) { project.milestones[1].status = 'completed'; project.milestones[1].at = nowIso(); }
      if (project.milestones[2] && project.milestones[2].status === 'pending') project.milestones[2].status = 'in_progress';
      project.updatedAt = nowIso();
    }
    T2.town2AddHistory(town, {
      type: 'task_assigned',
      title: `Assignment: ${task.title}`,
      detail: `${bot.name}${project ? ` · ${project.title}` : ''}${dependsOn.length ? ` · depends on ${dependsOn.length} task(s)` : ''}`,
      botId: bot.id, projectId, actor,
    });
    addTimeline(state, {
      type: 'town_task_assigned', title: `Town assignment: ${task.title}`,
      detail: `Assigned to ${bot.name} in ${town.name}${project ? ` for ${project.title}` : ''}.`,
      taskId: task.id, projectId: projectId || null, botId: bot.id,
    });
    saveWork();
    saveTown();
    setTimeout(() => workRuntime?.pump?.(), 80);
    return { task, botName: bot.name };
  }

  function createReviewTask(town, project) {
    const mayor = botById(town.mayorId);
    if (!mayor || town.status === 'paused' || town.pausedBotIds.includes(mayor.id)) return null;
    const tasks = project.taskIds.map(taskById).filter(Boolean).filter((t) => t.id !== project.reviewTaskId);
    const deliverableLines = project.deliverables.slice(-20).map((d) => `- ${d.name}${d.path ? ` (${d.path})` : ''} — ${d.status}`).join('\n') || '- (see completed task summaries)';
    const taskLines = tasks.map((t) => `- [${t.status}] ${t.title} — ${t.botName || t.botId}: ${(t.summary || t.error || '').slice(0, 400)}`).join('\n');
    const instructions = [
      `Review the completed project "${project.title}" against its real requirements and deliverables before marking it complete.`,
      '',
      `Objective: ${project.objective || project.description || '(see requirements)'}`,
      '',
      'Requirements:',
      ...(project.requirements.length ? project.requirements.map((r) => `- ${r}`) : ['- Satisfy the owner assignment and verify actual results.']),
      '',
      'Completion criteria:',
      ...(project.completionCriteria.length ? project.completionCriteria.map((r) => `- ${r}`) : ['- Every required deliverable is implemented and tested.']),
      '',
      'Recorded deliverables:',
      deliverableLines,
      '',
      'Task outcomes:',
      taskLines || '- No assignable tasks were recorded — verify whether the work actually exists before approving.',
      '',
      'You must inspect the actual project files/results where applicable. Do NOT approve based only on an agent saying it is finished. Use the town_review_project tool with decision "approve" and evidence-based notes, or decision "changes" describing exactly what is missing. Never approve unfinished work.',
    ].join('\n');
    const task = createTask(state, {
      title: `Review project: ${project.title}`,
      instructions,
      objective: `Verify completion of ${project.title} against requirements and deliverables`,
      requirements: project.requirements,
      botId: mayor.id,
      projectId: project.id,
      priority: 'high',
      source: 'town-review',
      autoStart: true,
      labels: ['town', townLabel(town), 'town-project-review', project.id],
    });
    task.townId = town.id;
    task.projectId = project.id;
    project.reviewTaskId = task.id;
    if (!project.taskIds.includes(task.id)) project.taskIds.push(task.id);
    project.status = 'review';
    project.updatedAt = nowIso();
    if (project.milestones[3] && project.milestones[3].status !== 'completed') project.milestones[3].status = 'in_progress';
    T2.town2AddHistory(town, { type: 'review_requested', title: `Quality review requested: ${project.title}`, detail: `Mayor ${mayor.name} must compare deliverables against requirements.`, projectId: project.id, botId: mayor.id, actor: 'town' });
    addTimeline(state, { type: 'town_review_requested', title: `Mayor review: ${project.title}`, detail: 'Deliverables and requirements routed to the mayor for approval.', taskId: task.id, projectId: project.id, botId: mayor.id });
    return task;
  }

  function superviseTown(town) {
    if (town.status === 'paused') return { changed: false, workChanged: false };
    let changed = false, workChanged = false;
    const allTasks = workTasks();
    for (const project of town.projects) {
      if (['completed', 'cancelled'].includes(project.status)) continue;
      // Link any task referencing this project (e.g. created from the Work Center).
      for (const t of allTasks) {
        if (t.projectId === project.id && townMembers(town).includes(t.botId) && !project.taskIds.includes(t.id)) {
          project.taskIds.push(t.id);
          changed = true;
        }
      }
      const projTasks = project.taskIds.map((id) => taskById(state, id)).filter(Boolean);
      const childTasks = projTasks.filter((t) => t.id !== project.mayorTaskId && t.id !== project.reviewTaskId && !['town-review', 'town-supervision'].includes(String(t.source || '')) && !String(t.source || '').startsWith('town-supervision'));
      const mayorTask = project.mayorTaskId ? taskById(state, project.mayorTaskId) : null;
      if (project.status === 'planning' && mayorTask) {
        project.status = 'active';
        project.updatedAt = nowIso();
        changed = true;
      }
      if (mayorTask && !TERMINAL_STATUSES.includes(mayorTask.status) && project.milestones[0]) {
        if (project.milestones[0].status === 'pending') { project.milestones[0].status = 'in_progress'; changed = true; }
      }
      if (mayorTask && mayorTask.status === 'completed') {
        if (project.milestones[0] && project.milestones[0].status !== 'completed') { project.milestones[0].status = 'completed'; project.milestones[0].at = nowIso(); changed = true; }
        if (project.milestones[1] && childTasks.length && project.milestones[1].status !== 'completed') { project.milestones[1].status = 'completed'; project.milestones[1].at = nowIso(); changed = true; }
      }
      if (mayorTask && ['failed', 'blocked'].includes(mayorTask.status)) {
        const already = project.blockers.some((b) => b.taskId === mayorTask.id && b.status === 'open');
        if (!already) {
          project.blockers.push({ id: uid('block_'), text: `Mayor planning failed: ${mayorTask.error || mayorTask.summary || 'unknown error'}`, taskId: mayorTask.id, at: nowIso(), status: 'open' });
          project.status = 'blocked';
          project.updatedAt = nowIso();
          T2.town2AddHistory(town, { type: 'project_blocked', title: `Mayor planning blocked: ${project.title}`, detail: mayorTask.error || 'Mayor planning task failed.', projectId: project.id, botId: town.mayorId, actor: 'town' });
          notify(state, { kind: 'town', level: 'warn', title: `Project blocked: ${project.title}`, body: 'The mayor planning task failed or was blocked. Inspect the project or reassign it.', taskId: mayorTask.id, projectId: project.id });
          changed = true;
        }
      }
      // Supervise blocked/failed assignees instead of forgetting them.
      const failedTasks = childTasks.filter((t) => ['failed', 'blocked'].includes(t.status));
      for (const ft of failedTasks) {
        const key = `town-supervision:${project.id}:${ft.id}`;
        if (allTasks.some((t) => (t.labels || []).includes(key))) continue;
        const supervisionCount = allTasks.filter((t) => t.projectId === project.id && String(t.source || '') === 'town-supervision').length;
        const alreadyBlocked = project.blockers.some((b) => b.taskId === ft.id && b.status === 'open');
        if (!alreadyBlocked) {
          project.blockers.push({ id: uid('block_'), text: `${ft.title}: ${ft.error || ft.summary || 'blocked'}`, taskId: ft.id, at: nowIso(), status: 'open' });
          changed = true;
        }
        if (project.status !== 'blocked') { project.status = 'blocked'; changed = true; }
        if (supervisionCount < 6 && town.mayorId) {
          const mayor = botById(town.mayorId);
          if (mayor) {
            const sup = createTask(state, {
              title: `Supervise blocked task: ${ft.title}`.slice(0, 120),
              instructions: [
                `A task in project "${project.title}" did not complete: ${ft.title}`,
                `Assigned agent: ${ft.botName || ft.botId}`,
                `Status: ${ft.status}`,
                `Details: ${ft.error || ft.summary || 'No details recorded.'}`,
                '',
                'Act as mayor: inspect the actual task/project state, unblock or revise the plan, and either assign a corrected task (use town_assign_task with clear instructions/dependencies, avoiding duplicate work) or record the blocker and decide whether the project needs changes.',
              ].join('\n'),
              objective: `Unblock "${ft.title}" in ${project.title}`,
              botId: mayor.id,
              projectId: project.id,
              parentTaskId: null,
              priority: 'urgent',
              source: 'town-supervision',
              autoStart: true,
              labels: ['town', townLabel(town), 'town-supervision', key],
            });
            sup.townId = town.id;
            sup.projectId = project.id;
            workChanged = true;
            T2.town2AddHistory(town, { type: 'supervision_assigned', title: `Mayor supervising blocked task: ${ft.title}`, detail: `Project: ${project.title}`, projectId: project.id, botId: mayor.id, actor: 'town' });
            addTimeline(state, { type: 'town_supervision', title: `Mayor supervising: ${ft.title}`, detail: `Blocked project ${project.title} escalated for active supervision.`, taskId: sup.id, projectId: project.id, botId: mayor.id });
            notify(state, { kind: 'town', level: 'warn', title: `Mayor supervising a blocked task`, body: `"${ft.title}" in ${project.title} needs attention.`, taskId: sup.id, projectId: project.id, botId: mayor.id });
          }
        }
      }
      // If the mayor finished planning but assigned no work, nudge once.
      if (mayorTask && mayorTask.status === 'completed' && !childTasks.length && !project.reviewTaskId) {
        const nudgeKey = `town-nudge:${project.id}`;
        const alreadyNudged = workTasks().some((t) => (t.labels || []).includes(nudgeKey));
        if (!alreadyNudged && town.mayorId) {
          const mayor = botById(town.mayorId);
          if (mayor) {
            const nudge = createTask(state, {
              title: `Project needs assignments: ${project.title}`.slice(0, 120),
              instructions: [
                `Your planning task for "${project.title}" ended, but no real work assignments have been queued yet.`,
                `Planning summary: ${(mayorTask.summary || mayorTask.result || '(none)').slice(0, 800)}`,
                '',
                'Continue supervising: either assign concrete tasks with town_assign_task (appropriate residents/children, dependencies where needed, avoid duplicates) or explain the blocker and update the project with town_update_project. Do not mark the project complete without real completed deliverables and review.',
              ].join('\n'),
              botId: mayor.id,
              projectId: project.id,
              priority: 'high',
              source: 'town-supervision',
              autoStart: true,
              labels: ['town', townLabel(town), 'town-supervision', nudgeKey],
            });
            nudge.townId = town.id;
            nudge.projectId = project.id;
            workChanged = true;
            project.blockers.push({ id: uid('block_'), text: 'Mayor ended planning without assigning work; follow-up requested.', taskId: nudge.id, at: nowIso(), status: 'open' });
            project.status = 'active';
            T2.town2AddHistory(town, { type: 'mayor_followup', title: `Follow-up requested from mayor: ${project.title}`, detail: 'No assignments were queued after planning.', projectId: project.id, botId: mayor.id, actor: 'town' });
            changed = true;
          }
        }
      }
      // Request quality review once all assignable tasks are terminal and successful.
      if (childTasks.length && childTasks.every((t) => t.status === 'completed') && !project.reviewTaskId) {
        // Ignore supervision tasks when deciding completion.
        if (project.status !== 'review') {
          project.status = 'review';
          project.blockers = project.blockers.map((b) => ({ ...b, status: 'resolved' }));
          project.updatedAt = nowIso();
          changed = true;
          const reviewTask = createReviewTask(town, project);
          if (reviewTask) workChanged = true;
          else {
            T2.town2AddHistory(town, { type: 'review_needed', title: `Project awaiting owner review: ${project.title}`, detail: 'No active mayor available to review deliverables.', projectId: project.id, actor: 'town' });
            notify(state, { kind: 'town', level: 'info', title: `Project ready for review: ${project.title}`, body: 'All assigned tasks completed. Review deliverables and approve in Town → Mayor.', projectId: project.id });
          }
        }
      } else if (project.reviewTaskId) {
        const reviewTask = taskById(state, project.reviewTaskId);
        if (reviewTask && !TERMINAL_STATUSES.includes(reviewTask.status)) {
          if (project.status !== 'review') { project.status = 'review'; changed = true; }
        } else if (reviewTask && reviewTask.status === 'completed' && project.status !== 'completed') {
          const note = `Mayor review completed; awaiting explicit approval: ${(reviewTask.summary || reviewTask.result || '').slice(0, 600)}`;
          if (project.reviewNotes !== note) {
            project.reviewNotes = note;
            project.updatedAt = nowIso();
            T2.town2AddHistory(town, { type: 'review_received', title: `Mayor review recorded: ${project.title}`, detail: (reviewTask.summary || '').slice(0, 300) || 'Review notes captured.', projectId: project.id, botId: town.mayorId, actor: 'town' });
            notify(state, { kind: 'town', level: 'info', title: `Project review ready: ${project.title}`, body: 'The mayor reviewed the deliverables. Approve or request changes to finish the project.', projectId: project.id });
            changed = true;
          }
        } else if (reviewTask && ['failed', 'blocked'].includes(reviewTask.status) && project.status !== 'blocked') {
          project.blockers.push({ id: uid('block_'), text: `Review task ${reviewTask.status}: ${reviewTask.error || reviewTask.summary || ''}`, taskId: reviewTask.id, at: nowIso(), status: 'open' });
          project.status = 'blocked';
          T2.town2AddHistory(town, { type: 'review_failed', title: `Review failed: ${project.title}`, detail: reviewTask.error || reviewTask.summary || '', projectId: project.id, actor: 'town' });
          changed = true;
        }
      }
      // Milestone progress reflects real task states.
      if (childTasks.length) {
        const done = childTasks.filter((t) => t.status === 'completed').length;
        const running = childTasks.some((t) => t.status === 'running');
        if (project.milestones[2]) {
          const status = done === childTasks.length ? 'completed' : (running || done ? 'in_progress' : 'pending');
          if (project.milestones[2].status !== status) { project.milestones[2].status = status; if (status === 'completed') project.milestones[2].at = nowIso(); changed = true; }
        }
      }
    }
    return { changed, workChanged };
  }

  /* ---------------------------------------------------------------- */
  /* Continuous learning from real task outcomes                      */
  /* ---------------------------------------------------------------- */

  function recordLearning(town, task, bot) {
    if (!bot || task.status !== 'completed' || task.ephemeral) return;
    if (!town.residentIds.includes(bot.id) && !town.childIds.includes(bot.id)) return;
    const summary = String(task.summary || '').trim();
    const detail = String(task.result || task.summary || '').trim();
    if (detail.length < 25) return;
    const books = data.cookbooks[bot.id] || [];
    if (books.some((b) => b.sourceTaskId === task.id)) return;
    const content = [
      `Outcome: ${summary || detail.slice(0, 300)}`,
      '',
      'Details:',
      detail.slice(0, 6000),
      '',
      `Source task: ${task.id} (${task.title})${task.projectId ? ` · project ${task.projectId}` : ''}`,
      'Verify this against the current project before relying on it; task summaries can contain mistakes.',
    ].join('\n');
    try {
      T2.town2PutEntry(data, town.id, 'cookbook', {
        title: `Lesson: ${task.title}`.slice(0, 160),
        content,
        category: 'lessons',
        source: `Task ${task.id}`,
        sourceTaskId: task.id,
        verification: 'agent_reported',
        tags: ['task-outcome', task.botId === town.mayorId ? 'mayor' : 'resident'],
        projects: task.projectId ? [task.projectId] : [],
      }, { botId: bot.id, createdBy: bot.id, owner: false });
    } catch (err) {
      if (err?.code !== 'secret_rejected') console.error('[town2] learning save warning:', err?.message || err);
    }
    // A child's discovery also flows to its parent when the parent is an agent.
    const rec = state.family?.children?.[bot.id];
    const parentTask = task.parentTaskId ? taskById(state, task.parentTaskId) : null;
    const parentId = parentTask?.botId || rec?.parentId;
    if (parentId && parentId !== bot.id) {
      const parent = botById(parentId);
      if (parent && (town.residentIds.includes(parentId) || town.childIds.includes(parentId))) {
        const pBooks = data.cookbooks[parentId] || [];
        const key = `parent:${task.id}`;
        if (!pBooks.some((b) => b.sourceTaskId === key)) {
          try {
            const entry = T2.town2PutEntry(data, town.id, 'cookbook', {
              title: `Child discovery: ${task.title}`.slice(0, 160),
              content,
              category: 'lessons',
              source: `Child task ${task.id}`,
              sourceTaskId: key,
              verification: 'agent_reported',
              tags: ['child-discovery', bot.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)],
              projects: task.projectId ? [task.projectId] : [],
            }, { botId: parentId, createdBy: `child:${bot.id}`, owner: false });
            T2.town2AddHistory(town, { type: 'discovery_returned', title: `Discovery returned to ${parent.name}: ${entry.title}`, detail: `From child ${bot.name}`, botId: parentId, projectId: task.projectId || null, actor: bot.id });
          } catch { /* skip secret or invalid */ }
        }
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Construction crew + staged jobs                                  */
  /* ---------------------------------------------------------------- */

  function autoAssignCrew(town, job) {
    const target = job && typeof job === 'object' ? job : { assigned: {} };
    let changed = false;
    if (!town.construction.crewRoles || typeof town.construction.crewRoles !== 'object') town.construction.crewRoles = {};
    const roles = ['foreman', 'architect', 'environment', 'asset', 'interior', 'navigation', 'quality'];
    const candidates = townBots(town).filter((b) => !state.family?.children?.[b.id] || state.family.children[b.id].status === 'active');
    if (!candidates.length) return false;
    const byId = new Map(candidates.map((b) => [b.id, b]));
    const roleHints = {
      foreman: /foreman|manager|mayor|lead|planning|coordination/i,
      architect: /architect|design|planner|builder|roblox|3d/i,
      environment: /environment|terrain|world|artist|creative/i,
      asset: /asset|model|blender|artist|design|3d/i,
      interior: /interior|writer|design|creative|home|decor/i,
      navigation: /navigation|path|engineer|coding|developer|roblox|lua/i,
      quality: /qa|test|quality|review|audit|check/i,
    };
    // Carry saved crew-roster roles onto the job, dropping agents that no longer exist.
    target.assigned ||= {};
    for (const role of roles) {
      const saved = target.assigned[role] || town.construction.crewRoles[role];
      if (saved && byId.has(saved)) {
        if (target.assigned[role] !== saved) {
          target.assigned[role] = saved;
          if (job) changed = true;
        }
      } else if (target.assigned[role]) {
        delete target.assigned[role];
      }
    }
    // Spread roles across distinct crew members; matching skills get priority among the least-used agents.
    const used = new Map();
    for (const role of roles) {
      const id = target.assigned[role];
      if (id) used.set(id, (used.get(id) || 0) + 1);
    }
    for (const role of roles) {
      if (target.assigned[role] && byId.has(target.assigned[role])) continue;
      const hint = roleHints[role];
      const matches = (b) => hint.test(`${b.tagline || ''} ${b.name || ''} ${b.instructions || ''}`) || (role === 'foreman' && b.id === town.mayorId);
      const minUse = Math.min(...candidates.map((b) => used.get(b.id) || 0));
      const least = candidates.filter((b) => (used.get(b.id) || 0) === minUse);
      const picked = least.find(matches)
        || (role === 'foreman' ? least.find((b) => b.id === town.mayorId) : null)
        || least[0]
        || candidates.find(matches)
        || candidates[0];
      if (picked) {
        target.assigned[role] = picked.id;
        town.construction.crewRoles[role] = picked.id;
        used.set(picked.id, (used.get(picked.id) || 0) + 1);
        changed = true;
      }
    }
    if (changed) {
      if (job) {
        job.updatedAt = nowIso();
        T2.town2AddHistory(town, { type: 'construction_crew', title: `Construction crew assigned: ${job.title}`, detail: roles.map((r) => `${r}: ${botById(target.assigned?.[r])?.name || 'unassigned'}`).join(' · '), actor: 'construction' });
      } else {
        T2.town2AddHistory(town, { type: 'construction_crew', title: 'Construction crew auto-assigned', detail: roles.map((r) => `${r}: ${botById(town.construction.crewRoles?.[r])?.name || 'unassigned'}`).join(' · '), actor: 'construction' });
      }
    }
    return changed;
  }

  function processConstruction(town) {
    let changed = false, workChanged = false;
    for (const job of town.construction.jobs) {
      if (autoAssignCrew(town, job)) changed = true;
      if (job.status !== 'building' || !job.autoAdvance) continue;
      const due = job.nextStageAt ? Date.parse(job.nextStageAt) <= Date.now() : true;
      if (!due) continue;
      const beforeStage = job.stage;
      try {
        T2.town2AdvanceConstruction(data, town.id, job.id, { steps: 1, actor: 'construction-crew' });
      } catch (err) {
        console.error('[town2] construction advance failed:', err?.message || err);
        continue;
      }
      changed = true;
      if (job.status !== 'complete' && job.stage !== beforeStage) {
        T2.town2AddHistory(town, { type: 'construction_stage', title: `Construction stage: ${job.title}`, detail: `Completed ${beforeStage.replace(/_/g, ' ')} → ${job.stage.replace(/_/g, ' ')}`, actor: 'construction-crew' });
      }
      if (job.status === 'complete') {
        notify(state, { kind: 'town', level: 'success', title: `Construction complete: ${job.title}`, body: 'All construction stages passed inspection and the building is now part of the town.' });
      }
    }
    return { changed, workChanged };
  }

  function regenerateBlueprint(town, job, patch = {}) {
    const merged = {
      prompt: patch.prompt || job.prompt,
      name: patch.name || job.title,
      kind: patch.kind,
      style: patch.style || job.style,
      roof: patch.roof,
      floors: patch.floors,
      color: patch.color,
      accent: patch.accent,
      x: patch.plot?.x ?? job.plot.x,
      y: patch.plot?.y ?? job.plot.y,
      w: patch.plot?.w ?? job.plot.w,
      h: patch.plot?.h ?? job.plot.h,
      blueprint: true,
      complete: false,
    };
    const blueprint = T2.town2GenerateBuilding(merged);
    blueprint.id = job.blueprint.id;
    blueprint.x = patch.plot?.x ?? job.plot.x;
    blueprint.y = patch.plot?.y ?? job.plot.y;
    blueprint.w = patch.plot?.w ?? job.plot.w;
    blueprint.h = patch.plot?.h ?? job.plot.h;
    blueprint.buildProgress = 'blueprint';
    return T2.town2UpdateConstruction(data, town.id, job.id, { blueprint, plot: { x: blueprint.x, y: blueprint.y, w: blueprint.w, h: blueprint.h }, title: blueprint.name }, { actor: 'owner' });
  }

  /* ---------------------------------------------------------------- */
  /* Task hooks                                                       */
  /* ---------------------------------------------------------------- */

  function taskAllowed(task) {
    if (!task) return true;
    const town = (task.townId && townById(task.townId)) || townForBot(task.botId);
    if (!town) return true;
    if (town.status === 'paused') return false;
    if (town.pausedBotIds.includes(task.botId)) return false;
    if (budgetExhausted(town)) return false;
    return true;
  }

  function onTaskFinished(task) {
    if (!task || !TERMINAL_STATUSES.includes(task.status)) return;
    const town = (task.townId && townById(task.townId)) || townForBot(task.botId) || data.towns.find((t) => t.projects.some((p) => p.taskIds.includes(task.id)));
    if (!town) return;
    if (town.processedTaskIds.includes(task.id)) return;
    town.processedTaskIds.push(task.id);
    if (town.processedTaskIds.length > 1200) town.processedTaskIds = town.processedTaskIds.slice(-1200);
    const bot = botById(task.botId);
    const project = task.projectId ? town.projects.find((p) => p.id === task.projectId) : null;
    const activeSupervision = String(task.source || '').startsWith('town-supervision');
    let changed = false;
    T2.town2AddHistory(town, {
      type: task.status === 'completed' ? 'task_completed' : task.status === 'failed' ? 'task_failed' : 'task_closed',
      title: `${task.status === 'completed' ? 'Completed' : task.status === 'failed' ? 'Failed' : 'Closed'}: ${task.title}`,
      detail: (task.summary || task.error || '').slice(0, 400),
      botId: task.botId, projectId: project?.id || null, actor: task.botId,
    });
    changed = true;
    if (project) {
      if (task.status === 'completed' && task.id !== project.mayorTaskId && task.id !== project.reviewTaskId && !['town-review', 'town-supervision'].includes(String(task.source || ''))) {
        const name = task.title;
        if (!project.deliverables.some((d) => d.taskId === task.id)) {
          const path = Array.isArray(task.files) && task.files[0] ? (task.files[0].path || task.files[0].name || '') : '';
          project.deliverables.push({ id: uid('deliv_'), name, path: String(path).slice(0, 500), status: 'completed', botId: task.botId, taskId: task.id, at: nowIso() });
          project.updatedAt = nowIso();
        }
      } else if (['failed', 'blocked'].includes(task.status) && !activeSupervision) {
        if (!project.blockers.some((b) => b.taskId === task.id && b.status === 'open')) {
          project.blockers.push({ id: uid('block_'), text: `${task.title}: ${task.error || task.summary || 'failed'}`, taskId: task.id, at: nowIso(), status: 'open' });
          project.updatedAt = nowIso();
        }
      }
      if (project.reviewTaskId === task.id) {
        project.reviewNotes = `Mayor review outcome (${task.status}): ${(task.summary || task.result || '').slice(0, 1200)}`;
        project.updatedAt = nowIso();
      }
    }
    // Continuous learning: real completed work becomes a cookbook lesson used
    // by future town context, and flows back to the parent for child work.
    try { recordLearning(town, task, bot); } catch (err) { console.error('[town2] learning warning:', err?.message || err); }
    if (activeSupervision) {
      T2.town2AddHistory(town, { type: 'supervision_finished', title: `Supervision update: ${task.title}`, detail: (task.summary || task.error || '').slice(0, 300), projectId: project?.id || null, botId: task.botId, actor: task.botId });
    }
    // Re-evaluate project supervision right away.
    const sup = superviseTown(town);
    if (sup.changed) changed = true;
    saveTown();
    if (sup.workChanged) saveWork();
    setTimeout(() => workRuntime?.pump?.(), 100);
  }

  /* ---------------------------------------------------------------- */
  /* Budget / tick / persistence reconciliation                       */
  /* ---------------------------------------------------------------- */

  function checkBudget(town) {
    if (!budgetExhausted(town)) return false;
    const day = todayKey();
    const already = town.history.some((h) => h.type === 'budget_reached' && String(h.at || '').slice(0, 10) === day);
    if (already) return false;
    const paused = workRuntime?.pauseTownTasks?.(town.id, true, townMembers(town)) || 0;
    T2.town2AddHistory(town, { type: 'budget_reached', title: 'Daily token budget reached', detail: `Limit ${town.settings.limits.tokenBudget} tokens/day. Held ${paused} task(s) gracefully; work resumes when the budget resets or is raised.`, actor: 'town' });
    notify(state, { kind: 'town', level: 'warn', title: `Town budget reached: ${town.name}`, body: 'Autonomous work was paused at a safe checkpoint. Raise the town token budget or wait until tomorrow.' });
    return true;
  }

  function tick(write = true) {
    if (ticking) return;
    ticking = true;
    let townChanged = false, workChanged = false;
    try {
      if (syncChildren()) townChanged = true;
      for (const town of data.towns) {
        const con = processConstruction(town);
        if (con.changed) townChanged = true;
        if (con.workChanged) workChanged = true;
        const sup = superviseTown(town);
        if (sup.changed) townChanged = true;
        if (sup.workChanged) workChanged = true;
        if (checkChildLifecycle(town)) townChanged = true;
        if (checkBudget(town)) townChanged = true;
      }
      if (write) {
        if (townChanged) saveTown();
        if (workChanged) { saveWork(); setTimeout(() => workRuntime?.pump?.(), 100); }
      }
    } catch (err) {
      console.error('[town2] tick failed:', err?.message || err);
    } finally {
      ticking = false;
    }
  }

  function publicState() {
    const pub = T2.town2PublicState(data, state.bots);
    const tasks = workTasks();
    const towns = pub.towns.map((t) => {
      const members = new Set([...t.residentIds, ...t.childIds]);
      const tt = tasks.filter((task) => task.townId === t.id || members.has(task.botId));
      const active = tt.filter((task) => !TERMINAL_STATUSES.includes(task.status));
      return {
        ...t,
        live: {
          tokensToday: tokensToday(t),
          tokenBudget: t.settings.limits.tokenBudget,
          running: active.filter((x) => x.status === 'running').length,
          queued: active.filter((x) => x.status === 'queued').length,
          waiting: active.filter((x) => ['paused', 'blocked', 'awaiting_approval'].includes(x.status)).length,
          activeAgents: new Set(active.map((x) => x.botId)).size,
          pausedAgents: t.pausedBotIds.length,
          tasks: tt.slice().sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).slice(0, 120).map(pubTask),
        },
      };
    });
    const children = {};
    for (const town of data.towns) for (const childId of town.childIds) {
      try {
        const view = childView(state, childId);
        if (view) {
          const rec = state.family?.children?.[childId];
          children[childId] = {
            ...view,
            lifecycle: rec?.lifecycle || view.lifecycle || 'permanent',
            townId: rec?.townId || town.id,
            projectId: rec?.projectId || null,
            dormant: rec?.dormant === true || view.dormant === true,
            cookbookCount: (data.cookbooks[childId] || []).length,
          };
        }
      } catch { /* skip missing child */ }
    }
    let family = null;
    try { family = publicFamilySummary(state); } catch { family = null; }
    return {
      ...pub,
      towns,
      children,
      family,
      obsidian: deps.obsidianOverview ? (() => { try { return deps.obsidianOverview(); } catch { return null; } })() : null,
      work: {
        settings: workOf(state).settings,
        afk: { enabled: workOf(state).afk.enabled, until: workOf(state).afk.until || null },
        lockIn: { active: workOf(state).lockIn.active },
      },
    };
  }

  function agentPackage(botId, query = '', ctx = {}) {
    const town = townForBot(botId);
    const task = ctx.taskId ? taskById(state, ctx.taskId) : null;
    const projectId = ctx.projectId || task?.projectId || null;
    if (town) wakeChild(botId);
    const bridge = {
      context: { botId, townId: town?.id || null, taskId: ctx.taskId || null, projectId },
      createTask: (input = {}) => createTownTask(town, { ...input, botId: input.botId }, { actor: botId, ownerForced: false }),
      createChild: (input = {}) => createChildAgent(input, { parentId: botId, taskId: ctx.taskId || null, projectId: input.projectId || projectId, townId: town?.id || null, asOwner: false }),
      parentOf: (id) => state.family?.children?.[id]?.parentId || null,
      botName: (id) => botById(id)?.name || 'agent',
      markIncorporated: () => {},
    };
    const pkg = town
      ? T2.town2AgentPackage(data, botId, query, saveTown, bridge)
      : { context: '', tools: [], run: async () => 'error: this agent is not a Town 2.0 resident' };
    return pkg;
  }

  function obsidianIngest(town, body = {}) {
    if (!deps.obsidianReadDocuments) throw Object.assign(new Error('Obsidian vault reader is unavailable.'), { status: 500 });
    const read = deps.obsidianReadDocuments({
      vault: body.vault || '', paths: Array.isArray(body.paths) ? body.paths : [],
      query: body.query || '', folder: body.folder || '', limit: Math.min(20, Number(body.limit) || 10),
    });
    const docs = [];
    const skipped = [];
    for (const doc of read.documents || []) {
      if (!doc.content || !doc.title) continue;
      if (I2.hasSecret(doc.content) || I2.hasSecret(doc.title)) {
        skipped.push({ title: doc.title, path: doc.path, reason: 'Possible credential/secret detected — document was not published. Remove secrets and ingest authorized content only.' });
        continue;
      }
      docs.push(doc);
    }
    if (!docs.length) {
      const reason = skipped.length ? 'All matching documents were skipped because they appear to contain secrets.' : 'No readable Markdown documents matched in the authorized vault.';
      throw Object.assign(new Error(reason), { status: 400 });
    }
    const out = T2.town2IngestDocuments(data, town.id, {
      documents: docs,
      sourceName: read.vault?.name || 'Obsidian vault',
      tags: [...(Array.isArray(body.tags) ? body.tags : []), ...(body.folder ? [`folder:${body.folder}`] : [])],
      projectIds: Array.isArray(body.projectIds) ? body.projectIds : [],
    }, { owner: true, actor: 'owner' });
    out.skipped = skipped;
    out.vault = read.vault;
    saveTown();
    return out;
  }

  /* ---------------------------------------------------------------- */
  /* HTTP routes (index has already read the JSON body and gated owner) */
  /* ---------------------------------------------------------------- */

  async function handleRoute(req, res, url, body = {}, { owner = false, access = null } = {}) {
    const p = url.pathname, method = req.method;
    if (p !== '/api/town2' && !p.startsWith('/api/town2/')) return false;
    if (method === 'GET' && p === '/api/town2') return json(res, 200, { ok: true, town2: publicState() });
    if (method === 'GET' && p === '/api/town2/towns') return json(res, 200, { ok: true, towns: publicState().towns });
    if (method !== 'GET' && !owner) return json(res, 403, { error: 'Only the linked owner can administer Town 2.0.', code: 'owner_only' });
    try {
      if (method === 'POST' && p === '/api/town2/towns') {
        const town = T2.town2Create(data, { ...body, residentIds: body.residentIds || [] }, state.bots, { ownerId: 'owner' });
        saveTown();
        return json(res, 201, { town: publicState().towns.find((t) => t.id === town.id) });
      }
      if (method === 'POST' && p === '/api/town2/global-announcements') {
        const ann = T2.town2PublishGlobalAnnouncement(data, body, { owner: true });
        saveTown();
        return json(res, 201, { announcement: ann });
      }
      const customTplDelete = /^\/api\/town2\/custom-templates\/([\w-]+)$/.exec(p);
      if (customTplDelete && method === 'DELETE') {
        data.customTemplates = (data.customTemplates || []).filter((t) => t.id !== customTplDelete[1]);
        saveTown();
        return json(res, 200, { ok: true });
      }
      if (method === 'POST' && p === '/api/town2/custom-templates/import') {
        const raw = body?.template && typeof body.template === 'object' ? body.template : body;
        const name = I2.clean(raw?.name, 80);
        if (!name) return json(res, 400, { error: 'Template name is required.' });
        // Only layout/style/module metadata is imported — no cookbooks, news,
        // agents, conversations, secrets or project data.
        const template = {
          id: uid('tpl_'), name,
          blurb: I2.clean(raw.blurb, 300, 'Imported custom template'),
          style: I2.clean(raw.style, 40, 'verdant'),
          template: 'custom',
          suggestedRoles: I2.values(raw.suggestedRoles, 20),
          modules: T2.__town2Internal.normalizeSettings({ modules: raw.modules }).modules,
          world: I2.normalizeWorld(raw.world || {}, raw.template || 'custom', raw.style),
          createdAt: nowIso(),
        };
        const serialized = JSON.stringify(template);
        if (I2.hasSecret(serialized)) return json(res, 400, { error: 'Template appears to contain a secret; import refused.' });
        template.world.buildings = template.world.buildings.map((b) => {
          const cleanB = { ...b, id: uid('bld_') };
          delete cleanB.createdByAgent;
          delete cleanB.constructionJobId;
          return cleanB;
        });
        data.customTemplates ||= [];
        data.customTemplates.push(template);
        if (data.customTemplates.length > 40) data.customTemplates = data.customTemplates.slice(-40);
        saveTown();
        return json(res, 201, { template });
      }

      const townMatch = /^\/api\/town2\/towns\/([\w-]+)$/.exec(p);
      if (townMatch && method === 'PATCH') {
        const townId = townMatch[1];
        const before = townById(townId);
        const oldMayor = before?.mayorId || null;
        const town = T2.town2Update(data, townId, { ...body, moveResidents: body.moveResidents === true }, state.bots);
        if (town.status === 'paused' && before?.status !== 'paused') workRuntime?.pauseTownTasks?.(town.id, true, townMembers(town));
        if (town.status === 'active' && before?.status === 'paused') workRuntime?.pauseTownTasks?.(town.id, false, townMembers(town));
        if (oldMayor !== town.mayorId && body.mayorId !== undefined) {
          let workChanged = false;
          for (const project of town.projects) {
            if (!['completed', 'cancelled'].includes(project.status) && project.mayorId !== town.mayorId) {
              project.mayorId = town.mayorId;
              project.updatedAt = nowIso();
              workChanged = true;
            }
          }
          if (workChanged) saveWork();
          setTimeout(() => workRuntime?.pump?.(), 80);
        }
        saveTown();
        return json(res, 200, { town: publicState().towns.find((t) => t.id === town.id) });
      }
      if (townMatch && method === 'DELETE') {
        T2.town2Delete(data, townMatch[1]);
        saveTown();
        return json(res, 200, { ok: true, note: 'Town deleted. Agents, conversations and project data were preserved.' });
      }

      const townScoped = /^\/api\/town2\/towns\/([\w-]+)(?:\/(.*))?$/.exec(p);
      if (!townScoped) return false;
      const townId = townScoped[1];
      const sub = townScoped[2] || '';
      const town = townById(townId);
      if (!town) return json(res, 404, { error: 'Town not found.' });

      // ----- agent membership / pause / moves -----
      if (method === 'POST' && sub === 'pause') {
        town.status = 'paused';
        T2.town2AddHistory(town, { type: 'town_paused', title: 'Town paused by owner', actor: 'owner' });
        const held = workRuntime?.pauseTownTasks?.(town.id, true, townMembers(town)) || 0;
        saveTown();
        return json(res, 200, { ok: true, town: publicState().towns.find((t) => t.id === town.id), held });
      }
      if (method === 'POST' && sub === 'resume') {
        town.status = 'active';
        T2.town2AddHistory(town, { type: 'town_resumed', title: 'Town resumed by owner', actor: 'owner' });
        const resumed = workRuntime?.pauseTownTasks?.(town.id, false, townMembers(town)) || 0;
        saveTown();
        return json(res, 200, { ok: true, town: publicState().towns.find((t) => t.id === town.id), resumed });
      }
      const agentPause = /^agents\/([\w-]+)\/(pause|resume)$/.exec(sub);
      if (agentPause && method === 'POST') {
        const [, botId, action] = agentPause;
        const paused = action === 'pause';
        T2.town2PauseAgent(data, townId, botId, paused);
        const held = workRuntime?.pauseAgentTasks?.(botId, paused, paused ? 'Agent paused by owner in Town 2.0.' : '') || 0;
        saveTown();
        return json(res, 200, { ok: true, town: publicState().towns.find((t) => t.id === town.id), held });
      }
      const agentMove = /^agents\/([\w-]+)\/move$/.exec(sub);
      if (agentMove && method === 'POST') {
        const botId = agentMove[1], toTownId = I2.clean(body.toTownId, 100);
        if (!botId || !botById(botId)) return json(res, 404, { error: 'Agent not found.' });
        if (!town.residentIds.includes(botId) && !town.childIds.includes(botId)) return json(res, 404, { error: 'Agent is not in this town.' });
        if (!toTownId || toTownId === townId) return json(res, 400, { error: 'Choose another town.' });
        const target = townById(toTownId);
        if (!target) return json(res, 404, { error: 'Target town not found.' });
        if (target.residentIds.includes(botId) || target.childIds.includes(botId)) return json(res, 409, { error: 'Agent already belongs to the target town.' });
        if (state.family?.children?.[botId]) {
          state.family.children[botId].townId = target.id;
          town.childIds = town.childIds.filter((id) => id !== botId);
          if (!target.childIds.includes(botId)) target.childIds.push(botId);
        } else {
          town.residentIds = town.residentIds.filter((id) => id !== botId);
          if (town.mayorId === botId) town.mayorId = null;
          if (!target.residentIds.includes(botId)) target.residentIds.push(botId);
          if (!target.mayorId && !body.leaveMayorEmpty) target.mayorId = botId;
        }
        T2.town2AddHistory(town, { type: 'agent_moved', title: `Agent moved out: ${botById(botId).name}`, detail: `Moved to ${target.name}; same agent identity, conversations and projects preserved.`, botId, actor: 'owner' });
        T2.town2AddHistory(target, { type: 'agent_moved_in', title: `Agent moved in: ${botById(botId).name}`, detail: `Moved from ${town.name}.`, botId, actor: 'owner' });
        saveWork();
        saveTown();
        return json(res, 200, { ok: true });
      }
      const agentRemove = /^agents\/([\w-]+)\/remove$/.exec(sub);
      if (agentRemove && method === 'POST') {
        const botId = agentRemove[1];
        if (!town.residentIds.includes(botId) && !town.childIds.includes(botId)) return json(res, 404, { error: 'Agent is not in this town.' });
        if (town.mayorId === botId) return json(res, 409, { error: 'Appoint a new mayor before removing the current mayor.' });
        town.residentIds = town.residentIds.filter((id) => id !== botId);
        town.childIds = town.childIds.filter((id) => id !== botId);
        if (state.family?.children?.[botId]) state.family.children[botId].townId = null;
        T2.town2AddHistory(town, { type: 'resident_removed', title: `Resident removed: ${botById(botId)?.name || botId}`, detail: 'The agent remains fully functional outside the town with all conversations and projects preserved.', botId, actor: 'owner' });
        saveWork();
        saveTown();
        return json(res, 200, { ok: true });
      }

      // ----- constitution / world / template -----
      if (method === 'POST' && sub === 'world') {
        const updated = T2.town2EditWorld(data, townId, body, { actor: 'owner' });
        saveTown();
        return json(res, 200, { ok: true, world: updated.world, town: publicState().towns.find((t) => t.id === town.id) });
      }
      if (method === 'POST' && sub === 'world/undo') {
        const updated = T2.town2UndoWorld(data, townId, { actor: 'owner' });
        saveTown();
        return json(res, 200, { ok: true, world: updated.world, town: publicState().towns.find((t) => t.id === town.id) });
      }
      if (method === 'POST' && sub === 'template') {
        const tpl = T2.town2SaveCustomTemplate(data, townId, body, { actor: 'owner' });
        saveTown();
        return json(res, 201, { template: tpl });
      }

      // ----- news -----
      if (method === 'POST' && sub === 'news') {
        const news = T2.town2PublishNews(data, townId, body, { publisherId: I2.clean(body.publisherId, 100, 'owner'), owner: true });
        saveTown();
        return json(res, 201, { news });
      }
      if (method === 'POST' && sub === 'news/ingest') {
        const out = obsidianIngest(town, body);
        return json(res, 201, out);
      }
      const newsSub = /^news\/([\w-]+)(?:\/(ack|report|correct|share))?$/.exec(sub);
      if (newsSub) {
        const [, newsId, action] = newsSub;
        if (method === 'POST' && action === 'ack') {
          const news = T2.town2AcknowledgeNews(data, townId, newsId, body.botId, { status: body.status, summary: body.summary });
          saveTown();
          return json(res, 200, { news });
        }
        if (method === 'POST' && action === 'report') {
          const report = T2.town2ReportNews(data, townId, newsId, { botId: I2.clean(body.botId, 100, 'owner'), reason: body.reason });
          saveTown();
          return json(res, 201, { report });
        }
        if (method === 'POST' && action === 'share') {
          const news = T2.town2ShareNewsToTown(data, townId, I2.clean(body.toTownId, 100), newsId, { actor: 'owner' });
          saveTown();
          return json(res, 201, { news });
        }
        if (method === 'POST' && action === 'correct') {
          const news = T2.town2PublishNews(data, townId, { ...body, supersedesId: newsId }, { publisherId: 'owner', owner: true });
          saveTown();
          return json(res, 201, { news });
        }
        if (method === 'POST' && action) return json(res, 405, { error: 'Method not allowed.' });
      }
      const reportResolve = /^news\/([\w-]+)\/reports\/([\w-]+)$/.exec(sub);
      if (reportResolve && method === 'POST') {
        const report = T2.town2ResolveNewsReport(data, townId, reportResolve[1], reportResolve[2], { status: body.status, resolution: body.resolution });
        saveTown();
        return json(res, 200, { report });
      }

      // ----- library / cookbooks -----
      if (method === 'POST' && sub === 'library') {
        const entry = T2.town2PutEntry(data, townId, 'library', body, { owner: true, createdBy: 'owner' });
        saveTown();
        return json(res, 201, { entry });
      }
      const libMatch = /^library\/([\w-]+)(?:\/(share|publish-news))?$/.exec(sub);
      if (libMatch) {
        const [, entryId, action] = libMatch;
        if (method === 'PATCH') {
          const entry = T2.town2UpdateEntry(data, townId, 'library', entryId, body, { actor: 'owner', owner: true });
          saveTown();
          return json(res, 200, { entry });
        }
        if (method === 'DELETE') {
          T2.town2DeleteEntry(data, townId, 'library', entryId, { actor: 'owner', owner: true });
          saveTown();
          return json(res, 200, { ok: true });
        }
        if (method === 'POST' && action === 'share') {
          const shared = T2.town2ShareEntry(data, townId, 'library', entryId, { targetBotIds: body.targetBotIds || [], targetTownIds: body.targetTownIds || [], actor: 'owner' });
          saveTown();
          return json(res, 200, { ok: true, shared });
        }
        if (method === 'POST' && action === 'publish-news') {
          const news = T2.town2PublishEntryAsNews(data, townId, 'library', entryId, { owner: true, actor: 'owner', type: body.type });
          saveTown();
          return json(res, 201, { news });
        }
      }
      if (method === 'POST' && sub === 'library/pin') {
        const entry = T2.town2PinEntry(data, townId, 'library', I2.clean(body.entryId, 100), body.pinned !== false, { actor: 'owner' });
        saveTown();
        return json(res, 200, { entry });
      }
      const bookBase = /^cookbooks\/([\w-]+)(?:\/([\w-]+))?(?:\/(pin|share|publish-news))?$/.exec(sub);
      if (bookBase) {
        const [, botId, entryId, action] = bookBase;
        if (!botById(botId)) return json(res, 404, { error: 'Agent not found.' });
        if (method === 'POST' && !entryId) {
          const entry = T2.town2PutEntry(data, townId, 'cookbook', body, { owner: true, botId, createdBy: 'owner' });
          saveTown();
          return json(res, 201, { entry });
        }
        if (method === 'PATCH' && entryId) {
          const entry = T2.town2UpdateEntry(data, townId, 'cookbook', entryId, body, { botId, actor: 'owner', owner: true });
          saveTown();
          return json(res, 200, { entry });
        }
        if (method === 'DELETE' && entryId) {
          T2.town2DeleteEntry(data, townId, 'cookbook', entryId, { botId, actor: 'owner', owner: true });
          saveTown();
          return json(res, 200, { ok: true });
        }
        if (method === 'POST' && action === 'pin') {
          const entry = T2.town2PinEntry(data, townId, 'cookbook', entryId, body.pinned !== false, { botId, actor: 'owner' });
          saveTown();
          return json(res, 200, { entry });
        }
        if (method === 'POST' && action === 'share') {
          const shared = T2.town2ShareEntry(data, townId, 'cookbook', entryId, { botId, targetBotIds: body.targetBotIds || [], targetTownIds: body.targetTownIds || [], actor: 'owner' });
          saveTown();
          return json(res, 200, { ok: true, shared });
        }
        if (method === 'POST' && action === 'publish-news') {
          const news = T2.town2PublishEntryAsNews(data, townId, 'cookbook', entryId, { botId, owner: true, actor: 'owner', type: body.type });
          saveTown();
          return json(res, 201, { news });
        }
      }

      // ----- projects -----
      if (method === 'POST' && sub === 'projects') {
        const project = T2.town2CreateProject(data, townId, body, { actor: 'owner', owner: true });
        let task = null;
        if (town.mayorId) {
          const mayor = botById(town.mayorId);
          if (mayor) {
            const created = createTownTask(town, {
              title: `Plan project: ${project.title}`.slice(0, 120),
              instructions: [
                `You are the mayor of ${town.name}. Take ownership of the project "${project.title}".`,
                '',
                `Objective: ${project.objective || project.description || project.title}`,
                ...(project.requirements.length ? ['', 'Requirements:', ...project.requirements.map((r) => `- ${r}`)] : []),
                ...(project.completionCriteria.length ? ['', 'Completion criteria:', ...project.completionCriteria.map((r) => `- ${r}`)] : []),
                '',
                'Do this now:',
                '1. Search Town 2.0 knowledge (town_search_knowledge) for relevant news, standards and cookbook lessons; review the shared library before deciding.',
                '2. Inspect the relevant project files/context if available.',
                '3. Break the project into concrete assignments for appropriate residents/children. Use the existing agents — do not create unnecessary children. Every child must have a clear purpose.',
                '4. Use town_assign_task for each assignment with clear instructions, completion criteria, and depends_on task IDs where order matters. Assign independent tasks in parallel when safe. Avoid duplicating existing active work.',
                '5. Add a brief supervision plan in your final summary and keep the project status/milestones updated with town_update_project.',
                'Do not do everything yourself when another resident is better suited, and do not mark the project complete yourself. After the work is done, a separate review task will ask you to verify deliverables before completion.',
              ].join('\n'),
              objective: `Plan and delegate project ${project.title}`,
              botId: mayor.id,
              projectId: project.id,
              priority: project.priority === 'urgent' ? 'urgent' : 'high',
              source: 'town-project',
              actor: 'owner',
              labels: ['town-project', 'town-mayor-plan'],
            }, { actor: 'owner', ownerForced: true, skipMayorCheck: true, skipDuplicateCheck: true });
            task = created.task || null;
          }
        }
        project.mayorId = town.mayorId;
        if (task) {
          project.mayorTaskId = task.id;
          project.taskIds.push(task.id);
          project.status = 'active';
          project.milestones[0].status = 'in_progress';
          project.updatedAt = nowIso();
          T2.town2AddHistory(town, { type: 'mayor_planning', title: `Mayor planning started: ${project.title}`, detail: `Assigned to ${botById(town.mayorId)?.name || 'mayor'}`, projectId: project.id, botId: town.mayorId, actor: 'owner' });
        } else {
          notify(state, { kind: 'town', level: 'info', title: `Project created: ${project.title}`, body: `${town.name} has no active mayor; the project is waiting for a mayor appointment or direct assignments.`, projectId: project.id });
        }
        saveWork();
        saveTown();
        return json(res, 201, { project, mayorTask: task ? pubTask(task) : null, work: workRuntime?.publicSummary?.() || null });
      }
      const projectSub = /^projects\/([\w-]+)(?:\/(approve|review))?$/.exec(sub);
      if (projectSub) {
        const [, projectId, action] = projectSub;
        const project = town.projects.find((x) => x.id === projectId);
        if (!project) return json(res, 404, { error: 'Project not found.' });
        if (method === 'PATCH' && !action) {
          const updated = T2.town2UpdateProject(data, townId, projectId, body, { actor: 'owner', owner: true });
          saveTown();
          return json(res, 200, { project: updated });
        }
        if (method === 'POST' && (action === 'approve' || action === 'review')) {
          const status = body.decision === 'changes' || body.status === 'blocked' ? 'blocked' : 'completed';
          const updated = T2.town2ApproveProject(data, townId, projectId, { actor: 'owner', owner: true, notes: body.notes || body.reviewNotes || '', status });
          if (status === 'completed') {
            // Close any leftover review task for the completed project.
            for (const t of workTasks()) {
              if (t.projectId === projectId && String(t.source || '') === 'town-review' && !TERMINAL_STATUSES.includes(t.status)) {
                try { updateTask(state, t.id, { status: 'cancelled' }); t.note = 'Project approved by owner.'; } catch { /* ignore */ }
              }
            }
            project.deliverables = project.deliverables.map((d) => ({ ...d }));
            notify(state, { kind: 'town', level: 'success', title: `Project approved: ${project.title}`, body: `${town.name} · reviewed and accepted by owner.`, projectId: project.id });
            saveWork();
            setTimeout(() => workRuntime?.pump?.(), 80);
          } else {
            notify(state, { kind: 'town', level: 'warn', title: `Changes requested: ${project.title}`, body: body.notes || 'Owner returned the project for more work.', projectId: project.id });
          }
          saveTown();
          return json(res, 200, { project: updated });
        }
      }
      if (method === 'POST' && sub === 'assign') {
        const created = createTownTask(town, {
          title: body.title, instructions: body.instructions, botId: body.botId,
          projectId: body.projectId || null, priority: body.priority || 'normal',
          dependsOn: body.dependsOn || body.depends_on || [], source: 'town-owner-direct', labels: ['owner-direct'],
        }, { actor: 'owner', ownerForced: true, skipMayorCheck: true });
        if (created.error) return json(res, 400, { error: created.error });
        if (created.duplicate) return json(res, 409, { error: `Equivalent task already exists: ${created.duplicate.title} (${created.duplicate.status}).`, duplicate: created.duplicate });
        return json(res, 201, { ok: true, task: pubTask(created.task), botName: created.botName });
      }

      // ----- construction -----
      if (method === 'POST' && sub === 'construction') {
        const job = T2.town2CreateConstruction(data, townId, body, { actor: 'owner', owner: true });
        autoAssignCrew(town, job);
        T2.town2AddHistory(town, { type: 'blueprint_ready', title: `Blueprint ready for preview: ${job.title}`, detail: job.prompt.slice(0, 240), actor: 'construction' });
        saveTown();
        return json(res, 201, { job, town: publicState().towns.find((t) => t.id === town.id) });
      }
      if (method === 'POST' && sub === 'construction/crew') {
        const assigned = T2.town2AssignConstructionCrew(data, townId, body, { actor: 'owner' });
        saveTown();
        return json(res, 200, { ok: true, crewRoles: assigned });
      }
      if (method === 'POST' && sub === 'construction/crew/auto') {
        const activeJobs = town.construction.jobs.filter((j) => !['complete', 'cancelled'].includes(j.status));
        if (activeJobs.length) for (const j of activeJobs) autoAssignCrew(town, j);
        else autoAssignCrew(town, null);
        saveTown();
        return json(res, 200, { ok: true, crewRoles: town.construction.crewRoles });
      }
      const consSub = /^construction\/([\w-]+)(?:\/(approve|advance|regenerate|pause|resume|cancel))?$/.exec(sub);
      if (consSub) {
        const [, jobId, action] = consSub;
        const job = town.construction.jobs.find((j) => j.id === jobId);
        if (!job) return json(res, 404, { error: 'Construction job not found.' });
        if (method === 'PATCH' && !action) {
          const updated = T2.town2UpdateConstruction(data, townId, jobId, body, { actor: 'owner' });
          autoAssignCrew(town, updated);
          saveTown();
          return json(res, 200, { job: updated });
        }
        if (method === 'POST' && action === 'regenerate') {
          const updated = regenerateBlueprint(town, job, body);
          autoAssignCrew(town, updated);
          saveTown();
          return json(res, 200, { job: updated });
        }
        if (method === 'POST' && action === 'approve') {
          const approved = T2.town2ApproveConstruction(data, townId, jobId, body, { actor: 'owner' });
          autoAssignCrew(town, approved);
          saveTown();
          return json(res, 200, { job: approved });
        }
        if (method === 'POST' && action === 'advance') {
          const advanced = T2.town2AdvanceConstruction(data, townId, jobId, { steps: body.steps, all: body.all === true, actor: 'owner' });
          if (body.all === true || body.skipVisual === true) {
            T2.town2AddHistory(town, { type: 'construction_accelerated', title: `Construction accelerated (visuals skipped, milestones applied): ${advanced.title}`, detail: advanced.status === 'complete' ? 'Inspection completed.' : `Now at ${advanced.stage.replace(/_/g, ' ')}`, actor: 'owner' });
          }
          saveTown();
          return json(res, 200, { job: advanced, town: publicState().towns.find((t) => t.id === town.id) });
        }
        if (method === 'POST' && (action === 'pause' || action === 'resume')) {
          const updated = T2.town2UpdateConstruction(data, townId, jobId, { status: action === 'pause' ? 'paused' : 'building' }, { actor: 'owner' });
          saveTown();
          return json(res, 200, { job: updated });
        }
        if (method === 'POST' && action === 'cancel') {
          const updated = T2.town2UpdateConstruction(data, townId, jobId, { status: 'cancelled' }, { actor: 'owner' });
          saveTown();
          return json(res, 200, { job: updated });
        }
      }

      // ----- meetings -----
      if (method === 'POST' && sub === 'meetings') {
        const meeting = T2.town2CreateMeeting(data, townId, body, { actor: 'owner' });
        saveTown();
        return json(res, 201, { meeting });
      }
      const meetSub = /^meetings\/([\w-]+)$/.exec(sub);
      if (meetSub && method === 'PATCH') {
        const meeting = T2.town2UpdateMeeting(data, townId, meetSub[1], body, { actor: 'owner' });
        saveTown();
        return json(res, 200, { meeting });
      }

      // ----- cross-town collaboration -----
      if (method === 'POST' && sub === 'cross-town') {
        const out = T2.town2CreateCrossTownRequest(data, townId, body, { actor: 'owner' });
        saveTown();
        return json(res, 201, out);
      }
      const crossSub = /^cross-town\/([\w-]+)\/(respond|complete)$/.exec(sub);
      if (crossSub && method === 'POST') {
        const [, reqId, action] = crossSub;
        if (action === 'respond') {
          const response = T2.town2RespondCrossTownRequest(data, townId, reqId, { accept: body.accept === true, response: body.response || '', actor: 'owner' });
          let task = null;
          if (body.accept === true && body.assignBotId) {
            const assignee = botById(body.assignBotId);
            const target = town.residentIds.includes(body.assignBotId) || town.childIds.includes(body.assignBotId)
              ? town
              : assignee ? data.towns.find((t) => t.residentIds.includes(assignee.id) || t.childIds.includes(assignee.id)) || town : town;
            const created = createTownTask(target, {
              title: `Cross-town collaboration: ${response.title}`.slice(0, 120),
              instructions: [
                `Collaborate with ${target.id === townId ? (response.otherTownName || 'the other town') : town.name} on this accepted request:`,
                response.title, '', response.description || '',
                '',
                'Shared news and recipes were copied into the permitted town knowledge where included. Do the work in your own workspace and report concrete outcomes; do not create duplicate agents.',
              ].join('\n'),
              botId: body.assignBotId,
              source: 'town-cross',
              priority: 'normal',
              labels: ['cross-town'],
            }, { actor: 'owner', ownerForced: true, skipMayorCheck: true });
            if (created.task) { response.taskId = created.task.id; task = created.task; }
          }
          saveTown();
          return json(res, 200, { request: response, task: task ? pubTask(task) : null });
        }
        const completed = T2.town2CompleteCrossTownRequest(data, townId, reqId, { summary: body.summary || '', actor: 'owner' });
        saveTown();
        return json(res, 200, { request: completed });
      }

      // ----- family / children -----
      if (method === 'POST' && sub === 'children') {
        const parentId = I2.clean(body.parentId, 100, town.mayorId || town.residentIds[0] || '');
        const out = createChildAgent({
          name: body.name, specialization: body.specialization, instructions: body.instructions,
          lifecycle: body.lifecycle || 'permanent', projectId: body.projectId || null,
          taskTitle: body.taskTitle, taskInstructions: body.taskInstructions,
        }, { parentId, projectId: body.projectId || null, townId: town.id, asOwner: true });
        if (!out.ok) return json(res, 400, { error: out.error, child: out.child || null });
        saveTown();
        return json(res, 201, out);
      }
      const childSub = /^children\/([\w-]+)(?:\/(lifecycle|pause|resume))?$/.exec(sub);
      if (childSub && method === 'POST') {
        const [, childId, action] = childSub;
        const rec = state.family?.children?.[childId];
        const bot = botById(childId);
        if (!rec || !bot || !town.childIds.includes(childId)) return json(res, 404, { error: 'Child not found in this town.' });
        if (!action) {
          const patch = { ...body };
          delete patch.lifecycle;
          const out = updateChild(state, childId, patch, { cleanAppearance });
          if (!out.ok) return json(res, 400, { error: out.error });
          if (body.lifecycle && T2.TOWN_LIFECYCLES.includes(body.lifecycle)) rec.lifecycle = body.lifecycle;
          if (body.dormant !== undefined) rec.dormant = body.dormant === true;
          if (body.archived === true) rec.status = 'archived';
          T2.town2AddHistory(town, { type: 'child_updated', title: `Child updated: ${bot.name}`, detail: `Lifecycle: ${rec.lifecycle}`, botId: childId, actor: 'owner' });
          saveWork(); saveTown();
          return json(res, 200, { ok: true, child: childView(state, childId) });
        }
        if (action === 'lifecycle') {
          if (body.lifecycle && T2.TOWN_LIFECYCLES.includes(body.lifecycle)) rec.lifecycle = body.lifecycle;
          if (body.dormant !== undefined) rec.dormant = body.dormant === true;
          if (body.archived === true) rec.status = 'archived';
          if (body.archived === false && rec.status === 'archived') rec.status = 'active';
          T2.town2AddHistory(town, { type: 'child_lifecycle', title: `Child lifecycle updated: ${bot.name}`, detail: `${rec.lifecycle}${rec.dormant ? ' · dormant' : ''}${rec.status === 'archived' ? ' · archived' : ''}`, botId: childId, actor: 'owner' });
          saveWork(); saveTown();
          return json(res, 200, { ok: true, child: childView(state, childId) });
        }
        if (action === 'pause' || action === 'resume') {
          const out = updateChild(state, childId, { status: action === 'pause' ? 'paused' : 'active' }, { cleanAppearance });
          if (!out.ok) return json(res, 400, { error: out.error });
          const held = workRuntime?.pauseAgentTasks?.(childId, action === 'pause', 'Child paused by owner.') || 0;
          saveWork(); saveTown();
          return json(res, 200, { ok: true, child: childView(state, childId), held });
        }
      }

      return json(res, 404, { error: 'Town 2.0 endpoint not found.' });
    } catch (error) {
      return json(res, Number(error?.status) || 400, { error: error?.message || 'Town 2.0 request failed.', code: error?.code || undefined });
    }
  }

  function init() {
    ensureDefaultTown();
    if (syncChildren()) saveTown();
    tick(true);
    if (timer) clearInterval(timer);
    timer = setInterval(() => {
      try { tick(true); } catch { /* ignore */ }
    }, 2500);
    timer.unref?.();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return {
    init,
    stop,
    tick,
    publicState,
    handleRoute,
    agentPackage,
    taskAllowed,
    onTaskFinished,
    createTownTask,
    createChildAgent,
    saveTown,
  };
}
