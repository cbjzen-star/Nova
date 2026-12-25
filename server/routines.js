import { nowIso, uid } from './util.js';
import { createSession, botWorkspace } from './store.js';
import { runRoutineTurn } from './agent.js';
import { recordActivity } from './computers.js';
import { town2AgentPackage } from './town2.js';

/** When should this routine run next? Returns a ms epoch, or null. */
export function nextRun(schedule, from = Date.now()) {
  if (!schedule || schedule.kind === 'manual') return null;
  if (schedule.kind === 'interval') {
    const minutes = Math.max(1, Number(schedule.minutes) || 60);
    return from + minutes * 60_000;
  }
  if (schedule.kind === 'daily') {
    const d = new Date(from);
    d.setHours(Number(schedule.hour) || 9, Number(schedule.minute) || 0, 0, 0);
    if (d.getTime() <= from) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  return null;
}

export function describeSchedule(schedule) {
  if (!schedule || schedule.kind === 'manual') return 'on demand';
  if (schedule.kind === 'interval') {
    const m = Number(schedule.minutes) || 60;
    if (m % 60 === 0) return `every ${m / 60}h`;
    return `every ${m}m`;
  }
  if (schedule.kind === 'daily') {
    const h = String(Number(schedule.hour) || 0).padStart(2, '0');
    const m = String(Number(schedule.minute) || 0).padStart(2, '0');
    return `daily at ${h}:${m}`;
  }
  return 'unknown';
}

/**
 * Execute one routine run: fresh session, no approvals, record the output.
 * Returns the run record.
 */
export async function executeRoutine({ cfg, state, save, town2State = null, saveTown2 = () => {}, routineId, trigger = 'schedule' }) {
  const routine = state.routines.find((r) => r.id === routineId);
  if (!routine) throw new Error('routine not found');
  const bot = state.bots.find((b) => b.id === routine.botId);
  if (!bot) throw new Error('routine has no bot');

  const session = createSession({ botId: bot.id, title: `routine: ${routine.name}` });
  session.isRoutine = true;
  state.sessions.push(session);

  const run = {
    id: uid('run_'),
    routineId,
    botId: bot.id,
    sessionId: session.id,
    trigger,
    startedAt: nowIso(),
    finishedAt: null,
    ok: null,
    output: '',
    error: null,
  };

  try {
    const { text } = await runRoutineTurn({
      cfg,
      bot,
      session,
      workspace: botWorkspace(bot.id),
      text: routine.prompt,
      sessions: state.sessions,
      groups: state.groups,
      ...(town2State ? (() => {
        const townPackage = town2AgentPackage(town2State, bot.id, routine.prompt, saveTown2);
        return { townContext: townPackage.context, townTools: townPackage.tools, townToolRunner: townPackage.run };
      })() : {}),
    });
    run.output = text;
    run.ok = true;
  } catch (err) {
    run.ok = false;
    run.error = err?.message ?? String(err);
  }

  run.finishedAt = nowIso();
  routine.lastRunAt = run.finishedAt;
  routine.nextRunAt = routine.enabled ? nextRun(routine.schedule) : null;
  state.runs.push(run);
  save();
  recordActivity(bot.id, {
    type: 'routine',
    title: `Routine: ${routine.name}`,
    detail: run.ok ? String(run.output || '').replace(/\s+/g, ' ').slice(0, 160) : `Failed: ${run.error || 'unknown error'}`,
    meta: { routineId, runId: run.id, trigger },
  });
  return run;
}

/** Tick once: run everything that is due. */
export async function tick({ cfg, state, save, town2State = null, saveTown2 = () => {}, running }) {
  const due = state.routines.filter(
    (r) => r.enabled && r.nextRunAt && r.nextRunAt <= Date.now() && !running.has(r.id),
  );
  for (const routine of due) {
    running.add(routine.id);
    try {
      await executeRoutine({ cfg, state, save, town2State, saveTown2, routineId: routine.id, trigger: 'schedule' });
    } catch {
      /* record already holds the error */
    } finally {
      running.delete(routine.id);
      routine.nextRunAt = routine.enabled ? nextRun(routine.schedule) : null;
      save();
    }
  }
}

export function startScheduler(ctx) {
  // Prime any routine that has no next-run yet.
  for (const r of ctx.state.routines) {
    if (r.enabled && !r.nextRunAt) r.nextRunAt = nextRun(r.schedule);
  }
  ctx.save();
  const timer = setInterval(() => {
    tick(ctx).catch(() => {});
  }, 30_000);
  timer.unref?.();
  return timer;
}
