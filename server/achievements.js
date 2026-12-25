/**
 * Nova achievements.
 *
 * Pure, dependency-free definitions + evaluation over the existing state
 * (work tasks, projects, AFK/lock-in, agent families). Achievements
 * are persisted in `state.achievements` and evaluated opportunistically by
 * the work runtime / public state builder; unlocking is idempotent.
 */

const nowIso = () => new Date().toISOString();

export const ACHIEVEMENTS = [
  { id: 'first_steps', name: 'First Steps', desc: 'Complete your first assignment', icon: '👟', category: 'Work', points: 5, stat: 'tasksCompleted', target: 1 },
  { id: 'getting_things_done', name: 'Getting Things Done', desc: 'Complete 10 assignments', icon: '✅', category: 'Work', points: 10, stat: 'tasksCompleted', target: 10 },
  { id: 'workhorse', name: 'Workhorse', desc: 'Complete 50 assignments', icon: '🐴', category: 'Work', points: 25, stat: 'tasksCompleted', target: 50 },
  { id: 'unstoppable', name: 'Unstoppable', desc: 'Complete 200 assignments', icon: '🚀', category: 'Work', points: 60, stat: 'tasksCompleted', target: 200 },
  { id: 'first_question', name: 'Curious', desc: 'Answer a structured question card', icon: '❓', category: 'Inbox', points: 5, stat: 'questionsAnswered', target: 1 },
  { id: 'interviewer', name: 'Interviewer', desc: 'Answer 10 question cards', icon: '🎤', category: 'Inbox', points: 15, stat: 'questionsAnswered', target: 10 },
  { id: 'trusted', name: 'Trusted', desc: 'Resolve an approval request', icon: '🛡️', category: 'Inbox', points: 5, stat: 'approvalsResolved', target: 1 },
  { id: 'loop_breaker', name: 'Loop Breaker', desc: 'Recover from an anti-loop review', icon: '🔁', category: 'Reliability', points: 10, stat: 'recoveriesResolved', target: 1 },
  { id: 'resilient', name: 'Resilient', desc: 'Recover from 5 loops without losing work', icon: '🧱', category: 'Reliability', points: 25, stat: 'recoveriesResolved', target: 5 },
  { id: 'hands_off', name: 'Hands Off', desc: 'Finish your first AFK Mode session', icon: '🌙', category: 'Autonomy', points: 10, stat: 'afkSessions', target: 1 },
  { id: 'autopilot', name: 'Autopilot', desc: 'Finish 5 AFK Mode sessions', icon: '🛫', category: 'Autonomy', points: 30, stat: 'afkSessions', target: 5 },
  { id: 'locked_in', name: 'Locked In', desc: 'Complete a Lock-In session', icon: '🔒', category: 'Focus', points: 15, stat: 'lockInsCompleted', target: 1 },
  { id: 'deep_focus', name: 'Deep Focus', desc: 'Complete 3 Lock-In sessions', icon: '🎯', category: 'Focus', points: 35, stat: 'lockInsCompleted', target: 3 },
  { id: 'in_the_loop', name: 'In The Loop', desc: 'Steer an agent live while it works', icon: '💬', category: 'Focus', points: 5, stat: 'liveMessages', target: 1 },
  { id: 'safety_net', name: 'Safety Net', desc: 'Create a checkpoint', icon: '💾', category: 'Reliability', points: 5, stat: 'checkpoints', target: 1 },
  { id: 'proud_parent', name: 'Proud Parent', desc: 'Create your first agent child', icon: '👶', category: 'Family', points: 10, stat: 'children', target: 1 },
  { id: 'commencement', name: 'Commencement', desc: 'Graduate a child agent', icon: '🎓', category: 'Family', points: 20, stat: 'graduates', target: 1 },
  { id: 'dynasty', name: 'Dynasty', desc: 'Graduate 5 child agents', icon: '👑', category: 'Family', points: 50, stat: 'graduates', target: 5 },
  { id: 'scholar', name: 'Scholar', desc: 'Complete 3 Agent Academy courses', icon: '📚', category: 'Family', points: 15, stat: 'academyCompleted', target: 3 },
  { id: 'legacy', name: 'Legacy', desc: 'Raise a generation-2 child', icon: '🌳', category: 'Family', points: 25, stat: 'maxGeneration', target: 2 },
  { id: 'quality_control', name: 'Quality Control', desc: 'Approve a family review', icon: '🔍', category: 'Family', points: 10, stat: 'familyReviewsApproved', target: 1 },
  { id: 'team_builder', name: 'Team Builder', desc: 'Delegate 5 tasks to other agents', icon: '🤝', category: 'Work', points: 15, stat: 'delegatedTasks', target: 5 },
  { id: 'deliverables', name: 'Deliverables', desc: 'Record 5 finished deliverables', icon: '📦', category: 'Work', points: 10, stat: 'deliverables', target: 5 },
  { id: 'project_lead', name: 'Project Lead', desc: 'Complete a project', icon: '📋', category: 'Work', points: 20, stat: 'projectsCompleted', target: 1 },
];

export const ACHIEVEMENT_CATEGORIES = ['Work', 'Inbox', 'Focus', 'Autonomy', 'Reliability', 'Family'];

export function achievementById(id) {
  return ACHIEVEMENTS.find((a) => a.id === id) || null;
}

/** Derived, read-only counters used by the achievement definitions. */
export function achievementStats(state) {
  const w = state && state.work && typeof state.work === 'object' ? state.work : {};
  const tasks = Array.isArray(w.tasks) ? w.tasks : [];
  const timeline = Array.isArray(w.timeline) ? w.timeline : [];
  const fam = state && state.family && typeof state.family === 'object' ? state.family : {};
  const children = fam.children && typeof fam.children === 'object' ? Object.values(fam.children).filter((c) => c && typeof c === 'object') : [];
  const reviews = Array.isArray(fam.reviews) ? fam.reviews : [];
  const countEv = (type) => timeline.filter((e) => e && e.type === type).length;
  const completed = tasks.filter((t) => t && t.status === 'completed' && !t.ephemeral);
  const projects = Array.isArray(w.projects) ? w.projects : [];
  const questions = Array.isArray(w.questions) ? w.questions : [];
  const approvals = Array.isArray(w.approvals) ? w.approvals : [];
  const recoveries = Array.isArray(w.recoveries) ? w.recoveries : [];
  const afk = w.afk && typeof w.afk === 'object' ? w.afk : {};
  const lockInsCompleted = Math.max(
    timeline.filter((e) => e && e.type === 'lockin_ended' && /complete/i.test(String(e.title || ''))).length,
    w.lockIn && w.lockIn.summary && w.lockIn.summary.completed ? 1 : 0,
  );
  const liveMessages = countEv('live_message') + countEv('live_followup');
  return {
    tasksCompleted: completed.length,
    projectsCompleted: projects.filter((p) => p && ['completed', 'done'].includes(p.status)).length,
    questionsAnswered: questions.filter((q) => q && ['answered', 'auto'].includes(q.status)).length,
    approvalsResolved: approvals.filter((a) => a && a.status && a.status !== 'pending').length,
    recoveriesResolved: recoveries.filter((r) => r && ['recovered', 'resolved', 'completed'].includes(r.outcome)).length,
    afkSessions: Array.isArray(afk.sessions) ? afk.sessions.length : 0,
    lockInsCompleted,
    liveMessages,
    checkpoints: Array.isArray(w.checkpoints) ? w.checkpoints.length : 0,
    children: children.length,
    graduates: children.filter((c) => c.stage === 'graduate').length,
    academyCompleted: children.reduce((n, c) => {
      const acad = c && c.academy && typeof c.academy === 'object' ? Object.values(c.academy) : [];
      return n + acad.filter((a) => a && a.status === 'completed').length;
    }, 0),
    maxGeneration: children.length ? children.reduce((m, c) => Math.max(m, Number(c.generation) || 1), 1) : 0,
    familyReviewsApproved: reviews.filter((r) => r && r.status === 'approved').length,
    delegatedTasks: tasks.filter((t) => t && (t.source === 'delegated' || (Array.isArray(t.labels) && t.labels.includes('delegated')))).length,
    deliverables: Array.isArray(w.deliverables) ? w.deliverables.length : 0,
  };
}

/** Ensure the achievements shape exists and migrate older shapes safely. */
export function ensureAchievements(state) {
  if (!state || typeof state !== 'object') return { unlocked: {}, seen: {}, updatedAt: null };
  const cur = state.achievements && typeof state.achievements === 'object' ? state.achievements : {};
  const unlocked = {};
  const src = cur.unlocked && typeof cur.unlocked === 'object' ? cur.unlocked : {};
  const list = Array.isArray(src) ? src : Object.keys(src);
  for (const id of list) {
    if (!achievementById(id)) continue;
    const entry = Array.isArray(src) ? { at: nowIso(), seen: false } : src[id] && typeof src[id] === 'object' ? src[id] : { at: nowIso(), seen: false };
    unlocked[id] = { at: entry.at || nowIso(), seen: entry.seen === true };
  }
  state.achievements = { unlocked, updatedAt: cur.updatedAt || null };
  return state.achievements;
}

/**
 * Evaluate all definitions against current state. Newly unlocked achievements
 * are recorded in `state.achievements.unlocked` and returned (definition +
 * unlock time). Never throws.
 */
export function evaluateAchievements(state) {
  try {
    if (!state || typeof state !== 'object') return [];
    const a = ensureAchievements(state);
    const stats = achievementStats(state);
    const fresh = [];
    const at = nowIso();
    for (const def of ACHIEVEMENTS) {
      if (a.unlocked[def.id]) continue;
      const cur = Number(stats[def.stat]) || 0;
      if (cur >= def.target) {
        a.unlocked[def.id] = { at, seen: false };
        fresh.push({ ...def, at });
      }
    }
    if (fresh.length) a.updatedAt = at;
    return fresh;
  } catch {
    return [];
  }
}

/** Public, serialisable view for the client (work summary + /api/state). */
export function publicAchievements(state) {
  let a;
  try {
    a = ensureAchievements(state);
  } catch {
    a = { unlocked: {} };
  }
  const stats = achievementStats(state);
  const list = ACHIEVEMENTS.map((def) => {
    const u = a.unlocked[def.id] || null;
    const current = Math.min(def.target, Number(stats[def.stat]) || 0);
    return {
      id: def.id,
      name: def.name,
      desc: def.desc,
      icon: def.icon,
      category: def.category,
      points: def.points,
      unlocked: Boolean(u),
      at: u?.at || null,
      seen: u?.seen === true,
      progress: { current, target: def.target },
    };
  });
  const unlockedList = list.filter((x) => x.unlocked);
  return {
    unlocked: unlockedList.length,
    total: ACHIEVEMENTS.length,
    points: unlockedList.reduce((n, x) => n + x.points, 0),
    pointsTotal: ACHIEVEMENTS.reduce((n, x) => n + x.points, 0),
    unseen: unlockedList.filter((x) => !x.seen).length,
    categories: ACHIEVEMENT_CATEGORIES,
    list,
  };
}

/** Mark unlocked achievements as seen (clears the unseen badge). */
export function markAchievementsSeen(state) {
  try {
    const a = ensureAchievements(state);
    let n = 0;
    for (const id of Object.keys(a.unlocked)) {
      if (!a.unlocked[id].seen) {
        a.unlocked[id].seen = true;
        n += 1;
      }
    }
    return n;
  } catch {
    return 0;
  }
}
