/* Nova Work Center — tasks, live checklists, question cards, approvals,
 * notifications, AFK Mode, Lock-In Mode, activity, timeline and reports.
 * All data comes from the server's /api/work* routes and the /api/work/events
 * SSE stream; this module only renders and forwards user actions. */

let env = null;
let work = null;
let es = null;
let activeTab = 'tasks';
let taskFilter = 'active';
let expandedTasks = new Set();
let refreshTimer = 0;
let refreshBusy = false;
let lastWorkPanelRefresh = 0;
let planHost = null;
let retryTimer = 0;
let achievementCategory = 'All';
let achievementsSeenPinged = false;

const TABS = [
  ['tasks', 'Tasks'],
  ['inbox', 'Inbox'],
  ['notifications', 'Notifications'],
  ['family', 'Family'],
  ['achievements', 'Achievements'],
  ['activity', 'Activity'],
  ['timeline', 'Timeline'],
  ['deliverables', 'Deliverables'],
  ['reports', 'Reports'],
  ['afk', 'AFK Mode'],
  ['lockin', 'Lock-In'],
  ['settings', 'Settings'],
];

const ACTIVE_STATUSES = ['running', 'queued', 'paused', 'blocked', 'awaiting_approval'];
const TERMINAL_STATUSES = ['completed', 'cancelled', 'failed'];

function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function $(sel, root = document) {
  return root.querySelector(sel);
}
function $$(sel, root = document) {
  return Array.from(root.querySelectorAll(sel));
}

function fmtTime(iso) {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  if (diff < 45_000) return 'just now';
  if (diff < 3_600_000) return `${Math.round(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.round(diff / 3_600_000)}h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fmtNum(n) {
  return Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-US');
}

function fmtDuration(ms) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

function botName(botId) {
  if (!botId) return 'Agent';
  const bots = [...(env?.getState?.()?.bots || []), ...(work?.family?.children || [])];
  return bots.find((b) => b.id === botId)?.name || 'Agent';
}

function botOptions(selected = '') {
  const bots = env?.getState?.()?.bots || [];
  return bots
    .map((b) => `<option value="${esc(b.id)}" ${b.id === selected ? 'selected' : ''}>${esc(b.name)}</option>`)
    .join('');
}

function statusPill(status) {
  const label = String(status || '').replace(/_/g, ' ');
  return `<span class="wp-pill wp-${esc(status)}">${esc(label)}</span>`;
}

/* ------------------------------------------------------------------ */
/* Agent Families tab                                                  */
/* ------------------------------------------------------------------ */

let familyCreateOpen = false;

function fmtTokens(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1000) return `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k`;
  return String(v);
}

function familyStagePct(c) {
  const stages = c.stages || [];
  const idx = stages.findIndex((s) => s.id === c.stage);
  if (c.stage === 'graduate') return 100;
  const cur = stages[idx] || { minXp: 0 };
  const next = stages[idx + 1];
  if (!next) return 100;
  const span = Math.max(1, next.minXp - cur.minXp);
  return Math.max(4, Math.min(100, Math.round(((c.xp - cur.minXp) / span) * 100)));
}

function familyReviewStatusLabel(status) {
  return (
    {
      pending: 'Needs review',
      reviewing: 'Parent reviewing?',
      changes_requested: 'Changes requested',
      approved: 'Approved',
    }[status] || status
  );
}

function familyReviewHtml(r, childName) {
  const open = ['pending', 'reviewing', 'changes_requested'].includes(r.status);
  return `<div class="fam-review ${esc(r.status)}" data-review-id="${esc(r.id)}">
    <div class="fr-main">
      <div class="fr-title"><b>${esc(r.title)}</b> <span class="fr-status ${esc(r.status)}">${esc(familyReviewStatusLabel(r.status))}</span></div>
      <div class="fr-meta">${esc(childName || 'Child')} · ${esc(r.parentName || 'Parent')}${r.attempts ? ` · revision round ${r.attempts + 1}` : ''}${r.resolvedBy ? ` · by ${esc(r.resolvedBy)}` : ''}</div>
      ${r.summary ? `<div class="fr-summary">${esc(r.summary)}</div>` : ''}
      ${r.feedback ? `<div class="fr-feedback">“${esc(r.feedback)}”</div>` : ''}
      ${r.note ? `<div class="fr-note">${esc(r.note)}</div>` : ''}
    </div>
    ${
      open
        ? `<div class="fr-actions">
            <input type="text" class="fr-note-input" data-review-note="${esc(r.id)}" placeholder="Optional feedback for the child?" autocomplete="off" aria-label="Review feedback">
            <button type="button" class="btn primary sm" data-family-action="review-approve" data-review-id="${esc(r.id)}">Approve</button>
            <button type="button" class="btn sm" data-family-action="review-changes" data-review-id="${esc(r.id)}">Request changes</button>
          </div>`
        : ''
    }
  </div>`;
}

function familyChildCardHtml(c, byParent) {
  const pct = familyStagePct(c);
  const enrolledIds = new Set(c.academy.enrollments.filter((e) => e.status === 'enrolled').map((e) => e.courseId));
  const completedIds = new Set(c.academy.enrollments.filter((e) => e.status === 'completed').map((e) => e.courseId));
  const courses = work?.family?.courses || [];
  const available = courses.filter((x) => !enrolledIds.has(x.id) && !completedIds.has(x.id));
  const kids = byParent.get(c.id) || [];
  const grad = c.graduation || null;
  return `<article class="fam-card status-${esc(c.status)}${c.stage === 'graduate' ? ' graduated' : ''}" data-child-id="${esc(c.id)}">
    <div class="fam-card-top">
      <div class="fam-avatar" aria-hidden="true">${env.avatarHtml?.(c.botId, 48) || ''}</div>
      <div class="fam-main">
        <div class="fam-name-row">
          <b class="fam-name">${esc(c.name)}</b>
          <span class="fam-stage stage-${esc(c.stage)}">${esc(c.stageIcon)} ${esc(c.stageName)}</span>
          <span class="fam-spec" style="--spec:${esc(c.specColor || '#7c8cf8')}">${esc(c.specIcon)} ${esc(c.specLabel)}</span>
          ${c.generation > 1 ? `<span class="fam-gen">gen ${c.generation}</span>` : ''}
          ${c.archived ? '<span class="fam-flag archived">archived</span>' : c.paused ? '<span class="fam-flag paused">paused</span>' : ''}
        </div>
        <div class="fam-meta">Child of <b>${esc(c.parentName)}</b> · born ${esc(fmtTime(c.bornAt))}${c.tagline ? ` · ${esc(c.tagline)}` : ''}</div>
        <div class="fam-xp">
          <div class="fam-xp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(c.name)} growth progress"><i style="width:${pct}%"></i></div>
          <span class="fam-xp-text">${c.xp} XP${c.nextStage ? ` · ${c.nextStage.xpNeeded} to ${esc(c.nextStage.name)}` : c.stage === 'graduate' ? ' · Graduate 🎓' : ` · ${Math.max(0, c.graduationXp - c.xp)} XP to graduation`}</span>
        </div>
        <div class="fam-tags">
          <span class="fam-tag">🎓 Academy ${c.academy.completed}/${c.academy.total}${c.academy.requiredComplete ? ' ✓' : ''}</span>
          <span class="fam-tag">Today ${c.today.tasks}/${c.limits.dailyTasks} tasks</span>
          <span class="fam-tag">${fmtTokens(c.today.tokens)}/${fmtTokens(c.limits.dailyTokens)} tokens</span>
          ${grad?.status === 'pending' ? '<span class="fam-tag warn">Graduation pending approval</span>' : ''}
          ${grad?.status === 'denied' ? '<span class="fam-tag">Graduation not approved yet</span>' : ''}
        </div>
      </div>
      <div class="fam-actions">
        ${c.canGraduate ? '<button type="button" class="btn sm primary" data-family-action="graduate-request" data-child-id="' + esc(c.id) + '">Request graduation</button>' : ''}
        ${grad?.status === 'pending' ? '<button type="button" class="btn sm primary" data-family-action="graduate-approve" data-child-id="' + esc(c.id) + '">Approve graduation</button><button type="button" class="btn sm" data-family-action="graduate-deny" data-child-id="' + esc(c.id) + '">Not yet</button>' : ''}
        <button type="button" class="btn sm" data-family-action="customize" data-child-id="${esc(c.id)}" title="Change name, look and appearance in the bot editor">Customize</button>
        ${c.status === 'active'
          ? `<button type="button" class="btn sm" data-family-action="pause" data-child-id="${esc(c.id)}">Pause</button><button type="button" class="btn sm" data-family-action="archive" data-child-id="${esc(c.id)}">Archive</button>`
          : c.status === 'paused'
            ? `<button type="button" class="btn sm primary" data-family-action="resume" data-child-id="${esc(c.id)}">Resume</button><button type="button" class="btn sm" data-family-action="archive" data-child-id="${esc(c.id)}">Archive</button>`
            : `<button type="button" class="btn sm primary" data-family-action="resume" data-child-id="${esc(c.id)}">Unarchive</button>`}
      </div>
    </div>
    <details class="fam-more">
      <summary>Academy, rename, limits &amp; reviews${c.recentReviews?.length ? ` · ${c.recentReviews.length} review${c.recentReviews.length === 1 ? '' : 's'}` : ''}</summary>
      <div class="fam-more-grid">
        <div class="fam-block">
          <div class="fam-block-title">Rename &amp; identity</div>
          <div class="fam-inline">
            <input type="text" data-fam-name="${esc(c.id)}" value="${esc(c.name)}" maxlength="60" aria-label="Child name">
            <button type="button" class="btn sm" data-family-action="rename" data-child-id="${esc(c.id)}">Rename</button>
          </div>
          <div class="fam-hint">Rename updates the agent's identity and instructions. Use Customize to change its look, character and appearance.</div>
        </div>
        <div class="fam-block">
          <div class="fam-block-title">Academy</div>
          ${
            c.archived
              ? '<div class="fam-hint">Unarchive this child to enroll in Academy courses.</div>'
              : available.length
                ? `<div class="fam-inline"><select data-fam-course="${esc(c.id)}" aria-label="Academy course">${available.map((x) => `<option value="${esc(x.id)}">${esc(x.icon)} ${esc(x.title)} (+${x.xp} XP${x.requiredForGraduation ? ' · required' : ''})</option>`).join('')}</select><button type="button" class="btn sm primary" data-family-action="enroll" data-child-id="${esc(c.id)}">Enroll</button></div>`
                : '<div class="fam-hint">All Academy courses are completed or in progress. 🎓</div>'
          }
          ${
            c.academy.enrollments.length
              ? `<ul class="fam-enrolls">${c.academy.enrollments.map((e) => `<li class="${esc(e.status)}">${esc(e.icon || '📘')} ${esc(e.title)} <span class="fe-status">${e.status === 'completed' ? `completed${e.completedAt ? ` · ${esc(fmtTime(e.completedAt))}` : ''}` : e.taskId ? 'in progress · task queued/running' : 'enrolled'}</span></li>`).join('')}</ul>`
              : ''
          }
        </div>
        <div class="fam-block">
          <div class="fam-block-title">Daily resource limits</div>
          <div class="fam-inline">
            <label>Tasks <input type="number" min="1" max="200" data-fam-limit-tasks="${esc(c.id)}" value="${c.limits.dailyTasks}"></label>
            <label>Tokens <input type="number" min="1000" step="1000" data-fam-limit-tokens="${esc(c.id)}" value="${c.limits.dailyTokens}"></label>
            <button type="button" class="btn sm" data-family-action="save-limits" data-child-id="${esc(c.id)}">Save limits</button>
          </div>
          <div class="fam-hint">Tasks pause automatically once a daily limit is reached and resume the next day.</div>
        </div>
        <div class="fam-block fam-block-wide">
          <div class="fam-block-title">Reviews of this child's work</div>
          ${
            c.recentReviews?.length
              ? c.recentReviews.slice().reverse().map((r) => familyReviewHtml(r, c.name)).join('')
              : '<div class="fam-hint">No reviews yet. Work delegated by a parent agent is reviewed before it is accepted.</div>'
          }
        </div>
      </div>
    </details>
    ${kids.length ? `<div class="fam-kids">${kids.map((k) => familyChildCardHtml(k, byParent)).join('')}</div>` : ''}
  </article>`;
}

function renderFamilyTab() {
  const fam = work?.family;
  if (!fam) {
    return `<div class="work-empty"><div class="work-empty-ic" aria-hidden="true">🎓</div><b>Agent Families</b><p>Family data is not available yet — reload the Work Center.</p></div>`;
  }
  const children = fam.children || [];
  const byParent = new Map();
  const childIds = new Set(children.map((c) => c.id));
  for (const c of children) {
    if (!c.parentId || !childIds.has(c.parentId)) continue;
    if (!byParent.has(c.parentId)) byParent.set(c.parentId, []);
    byParent.get(c.parentId).push(c);
  }
  const roots = children.filter((c) => !c.parentId || !childIds.has(c.parentId));
  const c = fam.counts || {};
  const parents = fam.parents || [];
  const specs = fam.specializations || [];
  const reviews = fam.reviews || [];
  const pendingReviews = fam.pendingReviews || [];
  const childName = (id) => children.find((x) => x.id === id)?.name || 'Child';
  const botName = (id) => env.getState?.()?.bots?.find?.((b) => b.id === id)?.name || id;
  return `
    <div class="work-toolbar fam-toolbar">
      <div class="work-filters fam-stats" aria-label="Family overview">
        <span class="fam-stat">👥 ${Number(c.children) || 0} children</span>
        <span class="fam-stat">🎓 ${Number(c.graduates) || 0} graduates</span>
        <span class="fam-stat">📚 ${Number(c.inAcademy) || 0} in Academy</span>
        <span class="fam-stat${pendingReviews.length ? ' attn' : ''}">📝 ${pendingReviews.length} awaiting review</span>
      </div>
      <div class="work-toolbar-right">
        <button type="button" class="btn sm primary" data-family-action="toggle-create">${familyCreateOpen ? 'Close form' : '+ New child agent'}</button>
      </div>
    </div>
    ${
      familyCreateOpen
        ? `<form class="fam-create" id="famCreateForm" onsubmit="return false">
            <div class="fam-create-grid">
              <label>Parent agent
                <select id="famParent">${parents.length ? parents.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.isChild ? ' (child agent)' : ''}</option>`).join('') : '<option value="">No eligible parent yet</option>'}</select>
              </label>
              <label>Name
                <input id="famName" type="text" maxlength="60" placeholder="e.g. Pip" autocomplete="off">
              </label>
              <label>Specialization
                <select id="famSpec">${specs.map((x) => `<option value="${esc(x.id)}">${esc(x.icon)} ${esc(x.label)}</option>`).join('')}</select>
              </label>
            </div>
            <label class="fam-create-extra">Extra instructions (optional)
              <textarea id="famExtra" rows="2" placeholder="Anything this child should focus on?"></textarea>
            </label>
            <div class="fam-create-actions">
              <button type="button" class="btn primary sm" data-family-action="create-child" ${parents.length ? '' : 'disabled'}>Create child agent</button>
              <button type="button" class="btn sm" data-family-action="toggle-create">Cancel</button>
              <span class="hint">Creates a child agent with its own workspace and tools. Manage it here in Work. It inherits its parent's look until you customize it.</span>
            </div>
          </form>`
        : ''
    }
    <div class="work-section">
      <div class="work-sec-head"><h3>Family tree</h3><span class="work-sec-count">${children.length}</span></div>
      ${
        roots.length
          ? `<div class="fam-tree">${roots.map((r) => familyChildCardHtml(r, byParent)).join('')}</div>`
          : `<div class="work-empty small"><b>No child agents yet</b><p>Create a child agent to give one of your agents a team: child agents can take delegated work, study at the Academy, grow through stages (Newborn → Junior → Apprentice → Specialist → Graduate), and raise their own child agents once they reach Apprentice.</p><button type="button" class="btn sm primary" data-family-action="toggle-create">+ New child agent</button></div>`
      }
    </div>
    <div class="work-section">
      <div class="work-sec-head"><h3>Parent reviews</h3><span class="work-sec-count">${pendingReviews.length}</span></div>
      ${
        reviews.length
          ? `<div class="fam-reviews">${reviews
              .slice()
              .reverse()
              .slice(0, 16)
              .map((r) => familyReviewHtml({ ...r, parentName: botName(r.parentBotId) }, childName(r.childId)))
              .join('')}</div>`
          : `<div class="work-empty small"><b>No reviews yet</b><p>When a parent agent delegates a task to its child, the parent reviews the result. You can approve or request changes yourself here.</p></div>`
      }
    </div>
    <div class="work-section">
      <div class="work-sec-head"><h3>Agent Academy</h3><span class="work-sec-count">${(fam.courses || []).length} courses</span></div>
      <div class="fam-courses">${(fam.courses || [])
        .map(
          (x) => `<div class="fam-course">
            <div class="fc-title">${esc(x.icon)} <b>${esc(x.title)}</b> <span class="fc-xp">+${x.xp} XP</span>${x.requiredForGraduation ? '<span class="fc-req">Required to graduate</span>' : ''}</div>
            <div class="fc-desc">${esc(x.description)}</div>
          </div>`,
        )
        .join('')}</div>
    </div>
    <div class="work-section">
      <div class="work-sec-head"><h3>Family rules</h3></div>
      <div class="fam-settings">
        <label>Max children per parent <input type="number" id="famSetMaxChildren" min="1" max="12" value="${fam.settings.maxChildrenPerParent}"></label>
        <label>Max generations <input type="number" id="famSetMaxGen" min="1" max="4" value="${fam.settings.maxGeneration}"></label>
        <label>Default daily tasks <input type="number" id="famSetDailyTasks" min="1" max="200" value="${fam.settings.dailyTaskLimit}"></label>
        <label>Default daily tokens <input type="number" id="famSetDailyTokens" min="1000" step="1000" value="${fam.settings.dailyTokenLimit}"></label>
        <button type="button" class="btn sm" data-family-action="save-settings">Save rules</button>
      </div>
      <div class="fam-hint">Rules apply to new children and parent eligibility. Existing children keep their own daily limits (editable on each card).</div>
    </div>
  `;
}

async function familyPost(path, body) {
  const r = await env.api(path, { method: 'POST', body: body || {} });
  if (r?.work) applyWork(r.work);
  else await refreshWork();
  return r;
}

async function handleFamilyAction(action, btn) {
  try {
    if (action === 'toggle-create') {
      familyCreateOpen = !familyCreateOpen;
      renderWorkBody();
      return;
    }
    if (action === 'create-child') {
      const parentId = $('#famParent')?.value || '';
      const name = $('#famName')?.value.trim() || '';
      const specialization = $('#famSpec')?.value || 'general';
      const instructions = $('#famExtra')?.value.trim() || '';
      if (!parentId) {
        env.toast?.('Pick a parent agent first.', true);
        return;
      }
      btn.disabled = true;
      const r = await familyPost('/api/family/children', { parentId, name, specialization, instructions });
      familyCreateOpen = false;
      env.toast?.(`${r.child?.name || 'Child agent'} joined the family as a ${r.child?.specLabel || 'Generalist'}!`);
      env.playSound?.('family.new', { category: 'character' });
      env.onFamilyChanged?.(r.child || null);
      renderWorkBody();
      return;
    }
    if (action === 'customize') {
      env.openBotEditor?.(btn.dataset.childId);
      return;
    }
    const card = btn.closest('.fam-card');
    const childId = btn.dataset.childId || card?.dataset.childId || '';
    if (action === 'rename') {
      const name = card?.querySelector('[data-fam-name]')?.value.trim() || '';
      if (!name) {
        env.toast?.('Enter a name first.', true);
        return;
      }
      const r = await familyPost(`/api/family/children/${childId}/update`, { name });
      env.toast?.(`Renamed to ${r.child?.name || name}.`);
      env.onFamilyChanged?.(r.child || null);
      return;
    }
    if (action === 'pause' || action === 'archive' || action === 'resume') {
      const status = action === 'resume' ? 'active' : action === 'pause' ? 'paused' : 'archived';
      const r = await familyPost(`/api/family/children/${childId}/update`, { status });
      env.toast?.(
        action === 'resume'
          ? `${r.child?.name || 'Child'} is active again.`
          : action === 'pause'
            ? `${r.child?.name || 'Child'} paused at the next safe checkpoint.`
            : `${r.child?.name || 'Child'} was archived.`,
      );
      env.onFamilyChanged?.(r.child || null);
      return;
    }
    if (action === 'save-limits') {
      const dailyTasks = Number(card?.querySelector('[data-fam-limit-tasks]')?.value);
      const dailyTokens = Number(card?.querySelector('[data-fam-limit-tokens]')?.value);
      const r = await familyPost(`/api/family/children/${childId}/update`, { limits: { dailyTasks, dailyTokens } });
      env.toast?.(`Limits saved for ${r.child?.name || 'child'}.`);
      return;
    }
    if (action === 'enroll') {
      const courseId = card?.querySelector('[data-fam-course]')?.value || '';
      if (!courseId) return;
      btn.disabled = true;
      const r = await familyPost(`/api/family/children/${childId}/enroll`, { courseId });
      env.toast?.(`Academy task started${r.task ? `: ${r.task.title}` : ''}.`);
      env.playSound?.('ui.confirm', { category: 'interface' });
      return;
    }
    if (action === 'graduate-request' || action === 'graduate-approve' || action === 'graduate-deny') {
      const decision = action === 'graduate-approve' ? 'approve' : action === 'graduate-deny' ? 'deny' : 'request';
      btn.disabled = true;
      const r = await familyPost(`/api/family/children/${childId}/graduate`, { decision });
      if (decision === 'request') env.toast?.(`Graduation requested for ${r.child?.name || 'child'} — approve it in the Inbox or here.`);
      else if (decision === 'approve') {
        env.toast?.(`🎓 ${r.child?.name || 'Child'} graduated!`);
        env.playSound?.('lockin.complete', { category: 'notification' });
        env.onFamilyChanged?.(r.child || null);
      } else env.toast?.(`Graduation for ${r.child?.name || 'child'} is on hold.`);
      return;
    }
    if (action === 'review-approve' || action === 'review-changes') {
      const reviewId = btn.dataset.reviewId;
      const wrap = btn.closest('.fam-review');
      const note = wrap?.querySelector('[data-review-note]')?.value.trim() || '';
      btn.disabled = true;
      const r = await familyPost(`/api/family/reviews/${reviewId}`, { decision: action === 'review-approve' ? 'approved' : 'changes', note });
      env.toast?.(
        action === 'review-approve'
          ? 'Approved — the child earned bonus XP.'
          : r.review?.status === 'changes_requested' && !r.review?.note
            ? 'Changes requested — the child will revise.'
            : 'Changes requested.',
      );
      return;
    }
    if (action === 'save-settings') {
      const body = {
        maxChildrenPerParent: Number($('#famSetMaxChildren')?.value),
        maxGeneration: Number($('#famSetMaxGen')?.value),
        dailyTaskLimit: Number($('#famSetDailyTasks')?.value),
        dailyTokenLimit: Number($('#famSetDailyTokens')?.value),
      };
      await familyPost('/api/family/settings', body);
      env.toast?.('Family rules saved.');
      return;
    }
  } catch (err) {
    btn.disabled = false;
    env.toast?.(err.message || 'Family action failed', true);
  }
}

/* ------------------------------------------------------------------ */
/* init + work stream                                                  */
/* ------------------------------------------------------------------ */

export function initWorkUI(opts) {
  env = opts;
  work = env.getState?.()?.work || null;
  connectStream();
  window.addEventListener('beforeunload', () => {
    try {
      es?.close();
    } catch {
      /* ignore */
    }
  });
  // One delegated handler for every question card and inline checklist in the
  // document (chat transcript, work center, notifications).
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (!t) return;
    if (t.closest('.qcard')) {
      if (handleQuestionClick(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
      return;
    }
    const planToggle = t.closest('[data-plan-toggle]');
    if (planToggle) {
      if (planHost) {
        planHost.dataset.collapsed = planHost.dataset.collapsed === '1' ? '0' : '1';
        renderPlanHost();
      }
      return;
    }
    const check = t.closest('.chat-plan-host [data-check-toggle]');
    if (check) {
      const task = (work?.tasks || []).find((x) => x.id === check.dataset.taskId);
      const item = task?.checklist?.find((x) => x.id === check.dataset.itemId);
      if (task && item) setChecklistStatus(task.id, item.id, item.status === 'completed' ? 'pending' : 'completed');
    }
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const r = t.closest('[data-qrange]');
    if (r) {
      const out = r.closest('.qrange-row')?.querySelector('.qrange-out');
      if (out) out.textContent = r.value;
    }
    const custom = t.closest('[data-qcustom]');
    if (custom) {
      const item = custom.closest('.qitem');
      if (item) {
        item.querySelectorAll('[data-qopt].sel').forEach((b) => {
          b.classList.remove('sel');
          b.setAttribute('aria-pressed', 'false');
        });
        const sel = item.querySelector('select[data-qselect]');
        if (sel && custom.value.trim()) sel.value = '';
      }
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const sel = t.closest('select[data-qselect]');
    if (sel) {
      const item = sel.closest('.qitem');
      const custom = item?.querySelector('[data-qcustom]');
      if (custom) custom.hidden = sel.value !== '__custom';
    }
  });
  updateBadges();
  return {
    getWork: () => work,
    setWork: (next) => applyWork(next),
    refreshWork,
    updateBadges,
    openWork,
    openNewTask,
    questionCardHtml,
    attachQuestionArea,
    renderChatPlan,
    setPlanHost,
    refreshInlineQuestions,
    notifyLocal,
  };
}

function connectStream() {
  if (typeof EventSource === 'undefined') return;
  try {
    es = new EventSource('/api/work/events');
  } catch {
    es = null;
    return;
  }
  es.onmessage = (e) => {
    let ev;
    try {
      ev = JSON.parse(e.data);
    } catch {
      return;
    }
    onWorkEvent(ev);
  };
  es.onerror = () => {
    // EventSource reconnects on its own; also refresh once when it comes back.
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => refreshWork(), 2500);
  };
}

function onWorkEvent(ev) {
  if (!ev || ev.type === 'ping') return;
  if (ev.type === 'work' && ev.work) {
    applyWork(ev.work);
    return;
  }
  if (ev.type === 'activity' && ev.botId) {
    if (work) {
      work.byBot = work.byBot || {};
      work.byBot[ev.botId] = { ...(work.byBot[ev.botId] || {}), activity: ev.activity || null };
    }
    env.onActivity?.(ev.botId, ev.activity || null);
  }
  if (ev.type === 'question' && ev.auto === false && ev.question?.status === 'open') {
    env.playSound?.('question.ask', { category: 'notification' });
  }
  if (ev.type === 'approval' && ev.approval?.status === 'pending') {
    env.playSound?.('approval.request', { category: 'notification' });
  }
  if (ev.type === 'task' && ev.task?.status === 'completed') {
    env.playSound?.('task.done', { category: 'notification' });
  }
  if (ev.type === 'task' && ['blocked', 'failed'].includes(ev.task?.status)) {
    env.playSound?.('notify.warn', { category: 'notification' });
  }
  if (ev.type === 'live_message' && ev.kind) {
    env.onLiveMessage?.(ev);
  }
  if (ev.type === 'loop_review' && ev.status !== 'recovered') {
    env.toast?.(`Loop check: reviewing repeated ${ev.tool || 'action'} before continuing.`);
  }
  if (ev.type === 'afk' && ev.emergencyStop) {
    env.playSound?.('notify.error', { category: 'notification' });
  }
  if (ev.type === 'lockin' && ev.lockIn) {
    env.onLockIn?.(ev.lockIn, ev.summary || null);
  }
  if (ev.type === 'family') {
    env.onFamilyEvent?.(ev);
  }
  scheduleRefresh();
}

function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(() => {
    refreshTimer = 0;
    refreshWork();
  }, 120);
}

async function refreshWork() {
  if (refreshBusy) return;
  refreshBusy = true;
  try {
    const r = await env.api('/api/work');
    if (r?.work) applyWork(r.work);
  } catch {
    /* ignore transient errors */
  } finally {
    refreshBusy = false;
  }
}

function applyWork(next) {
  if (!next) return;
  work = next;
  env.onWork?.(work);
  updateBadges();
  refreshInlineQuestions();
  renderPlanHost();
  if (env.getOverlay?.() === 'work') {
    // Avoid clobbering text inputs the user is typing in.
    const ae = document.activeElement;
    if (ae && ae.closest?.('#workBody') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
    const now = Date.now();
    if (now - lastWorkPanelRefresh > 90) {
      lastWorkPanelRefresh = now;
      renderWorkBody();
    } else {
      setTimeout(() => {
        if (env.getOverlay?.() === 'work') renderWorkBody();
      }, 120);
    }
  }
}

function updateBadges() {
  const c = work?.counts || {};
  const unread = Number(c.unread) || 0;
  const attention = unread + (Number(c.approvals) || 0) + (Number(c.openQuestions) || 0);
  const busy = (Number(c.running) || 0) + (Number(c.queued) || 0);
  const rail = $('#railWorkBadge');
  if (rail) {
    rail.textContent = String(attention + busy);
    rail.hidden = attention + busy === 0;
    rail.classList.toggle('show', attention + busy > 0);
    rail.classList.toggle('attn', attention > 0);
  }
}

/* ------------------------------------------------------------------ */
/* question cards                                                      */
/* ------------------------------------------------------------------ */

function questionItemHtml(item, q) {
  const disabled = q.status !== 'open';
  const id = esc(item.id);

  const opts = Array.isArray(item.options) ? item.options : [];
  const optHtml = (o) => {
    // Recommended options are flagged with a badge, never silently pre-picked:
    // a required choice should be a deliberate answer.
    const on = false;
    return `<button type="button" class="qopt${on ? ' sel' : ''}${o.recommended ? ' rec' : ''}" data-qopt data-value="${esc(o.value)}" ${disabled ? 'disabled' : ''} aria-pressed="${on}">
      <span class="qopt-radio" aria-hidden="true"></span>
      ${/^data:image\/(png|jpeg|webp);base64,/.test(o.image || '') ? '<img width="52" height="52" style="object-fit:contain;border-radius:8px" alt="" src="' + esc(o.image) + '">' : ''}
      <span class="qopt-body"><b>${esc(o.label)}${o.recommended ? ' <em class="qrec">Recommended</em>' : ''}</b>${o.description ? `<small>${esc(o.description)}</small>` : ''}</span>
    </button>`;
  };
  let control = '';
  if (item.type === 'single') {
    control = `<div class="qopts" role="group" aria-label="${esc(item.prompt)}">${opts.map(optHtml).join('')}</div>`;
    if (item.allowCustom && !disabled) control += `<input type="text" class="qcustom" data-qcustom placeholder="Or type your own answer…" autocomplete="off">`;
  } else if (item.type === 'dropdown') {
    control = `<select class="qselect" data-qselect ${disabled ? 'disabled' : ''} aria-label="${esc(item.prompt)}">
      <option value="">Choose…</option>
      ${opts.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}${o.recommended ? ' ★' : ''}</option>`).join('')}
      ${item.allowCustom && !disabled ? '<option value="__custom">Other…</option>' : ''}
    </select>`;
    if (item.allowCustom && !disabled) control += `<input type="text" class="qcustom" data-qcustom placeholder="Other answer…" autocomplete="off">`;
  } else if (item.type === 'multi') {
    control = `<div class="qopts multi" role="group" aria-label="${esc(item.prompt)}">${opts.map(optHtml).join('')}</div>`;
    if (item.allowCustom && !disabled) control += `<input type="text" class="qcustom" data-qcustom placeholder="Add another answer…" autocomplete="off">`;
  } else if (item.type === 'confirm') {
    const ys = opts.length ? opts : [{ label: 'Yes', value: 'yes' }, { label: 'No', value: 'no' }];
    control = `<div class="qopts confirm" role="group" aria-label="${esc(item.prompt)}">${ys.map(optHtml).join('')}</div>`;
  } else if (item.type === 'slider') {
    const val = item.default != null ? item.default : Math.round((Number(item.min) + Number(item.max)) / 2);
    control = `<div class="qrange-row"><input type="range" data-qrange min="${esc(item.min)}" max="${esc(item.max)}" step="${esc(item.step)}" value="${esc(val)}" ${disabled ? 'disabled' : ''} aria-label="${esc(item.prompt)}"><output class="qrange-out">${esc(val)}</output></div>`;
  } else if (item.type === 'number') {
    control = `<input type="number" class="qnum" data-qnumber min="${esc(item.min)}" max="${esc(item.max)}" step="${esc(item.step)}" value="${esc(item.default ?? '')}" ${disabled ? 'disabled' : ''} aria-label="${esc(item.prompt)}">`;
  } else if (item.type === 'color') {
    control = `<input type="color" class="qcolor" data-qcolor value="${esc(item.default || '#6c5ce7')}" ${disabled ? 'disabled' : ''} aria-label="${esc(item.prompt)}">`;
  } else if (item.type === 'date') {
    control = `<input type="date" class="qdate" data-qdate value="${esc(item.default || '')}" ${disabled ? 'disabled' : ''} aria-label="${esc(item.prompt)}">`;
  } else {
    control = `<input type="text" class="qtext" data-qtext placeholder="${esc(item.placeholder || 'Type your answer…')}" value="${esc(item.default ?? '')}" ${disabled ? 'disabled' : ''} autocomplete="off" aria-label="${esc(item.prompt)}">`;
  }
  return `<div class="qitem" data-qitem="${id}" data-qtype="${esc(item.type)}">
    <div class="qprompt">${esc(item.prompt)}${item.required ? ' <span class="qreq" aria-hidden="true">*</span>' : ''}${item.important ? ' <span class="qimp">Important</span>' : ''}</div>
    ${control}
    <div class="qerr" hidden>Please answer this question.</div>
  </div>`;
}

export function questionCardHtml(q, opts = {}) {
  if (!q) return '';
  const open = q.status === 'open';
  const answered = q.status === 'answered' || q.status === 'auto';
  const statusTag =
    q.status === 'auto'
      ? '<span class="qtag auto">Auto-answered in AFK Mode</span>'
      : q.status === 'answered'
        ? '<span class="qtag ok">Answered</span>'
        : q.status === 'dismissed'
          ? '<span class="qtag dim">Dismissed</span>'
          : q.important
            ? '<span class="qtag imp">Needs approval</span>'
            : '<span class="qtag">Question</span>';
  const items = (q.questions || []).map((item) => {
    let html = questionItemHtml(item, q);
    if (!open && answered) {
      const val = q.answers ? q.answers[item.id] : null;
      const shown = Array.isArray(val) ? val.join(', ') : val == null || val === '' ? '—' : String(val);
      const label = (item.options || []).find((o) => String(o.value) === String(val))?.label;
      html = html.replace(
        '</div>',
        `<div class="qanswered">Answer: <b>${esc(label || shown)}</b></div></div>`,
      );
    }
    return html;
  }).join('');
  const summary = !open && answered && q.answerSummary ? `<div class="qsummary">${esc(q.answerSummary)}</div>` : '';
  const footer = open
    ? `<div class="qfoot">
        <input type="text" class="qnote" data-qnote placeholder="Optional note for the agent…" autocomplete="off" aria-label="Optional note">
        <button type="button" class="btn primary sm" data-qsubmit>${opts.submitLabel || 'Send answer'}</button>
        <button type="button" class="btn sm" data-qdismiss>Dismiss</button>
      </div>`
    : '';
  const who = q.botId ? `<span class="qwho">${esc(botName(q.botId))}</span>` : '';
  return `<div class="qcard${q.important ? ' important' : ''}${open ? ' open' : ' closed'}" data-qcard="${esc(q.id)}" data-qstatus="${esc(q.status)}">
    <div class="qhead">
      <div class="qtitle">${esc(q.title || 'A quick question')}</div>
      <div class="qmeta">${statusTag}${who}<span class="qtime">${esc(fmtTime(q.createdAt))}</span></div>
    </div>
    ${q.message ? `<div class="qmsg">${esc(q.message)}</div>` : ''}
    <div class="qitems">${items}</div>
    ${summary}
    ${footer}
  </div>`;
}

/** Kept for callers that want to opt a container in explicitly; the document
 *  level delegates installed in initWorkUI already handle every card. */
export function attachQuestionArea(area) {
  if (!area) return;
  area.dataset.qbound = '1';
}

function handleQuestionClick(e) {
  const card = e.target.closest?.('.qcard');
  if (!card) return false;
  if (card.dataset.qstatus !== 'open') return false;
  const optBtn = e.target.closest('[data-qopt]');
  if (optBtn) {
    const item = optBtn.closest('.qitem');
    const type = item.dataset.qtype;
    if (type === 'multi') {
      optBtn.classList.toggle('sel');
      optBtn.setAttribute('aria-pressed', optBtn.classList.contains('sel') ? 'true' : 'false');
    } else {
      item.querySelectorAll('[data-qopt]').forEach((b) => {
        b.classList.toggle('sel', b === optBtn);
        b.setAttribute('aria-pressed', b === optBtn ? 'true' : 'false');
      });
      const custom = item.querySelector('[data-qcustom]');
      if (custom) custom.value = '';
    }
    item.classList.remove('missing');
    return true;
  }
  if (e.target.closest('[data-qsubmit]')) {
    submitQuestion(card);
    return true;
  }
  if (e.target.closest('[data-qdismiss]')) {
    dismissQuestion(card);
    return true;
  }
  return false;
}

function collectAnswers(card) {
  const answers = {};
  let missing = 0;
  for (const item of card.querySelectorAll('.qitem')) {
    const id = item.dataset.qitem;
    const type = item.dataset.qtype;
    let val = null;
    if (type === 'single' || type === 'confirm') {
      val = item.querySelector('[data-qopt].sel')?.dataset.value ?? '';
      const custom = item.querySelector('[data-qcustom]');
      if (custom && custom.value.trim()) val = custom.value.trim();
    } else if (type === 'dropdown') {
      const sel = item.querySelector('select[data-qselect]');
      val = sel?.value || '';
      const custom = item.querySelector('[data-qcustom]');
      if (val === '__custom' || (!val && custom?.value.trim())) val = custom?.value.trim() || '';
    } else if (type === 'multi') {
      val = $$('[data-qopt].sel', item).map((b) => b.dataset.value);
      const custom = item.querySelector('[data-qcustom]');
      if (custom && custom.value.trim()) val.push(custom.value.trim());
    } else if (type === 'slider' || type === 'number') {
      const inp = item.querySelector('[data-qrange], [data-qnumber]');
      val = inp && inp.value !== '' ? Number(inp.value) : null;
    } else if (type === 'color') {
      val = item.querySelector('[data-qcolor]')?.value || '';
    } else if (type === 'date') {
      val = item.querySelector('[data-qdate]')?.value || '';
    } else {
      val = item.querySelector('[data-qtext]')?.value.trim() || '';
    }
    const empty = val == null || val === '' || (Array.isArray(val) && !val.length);
    const invalid = item.querySelector('input:invalid');
    if (invalid || (empty && item.querySelector('.qreq'))) {
      item.classList.add('missing');
      const err = item.querySelector('.qerr');
      if (err) { err.textContent = invalid?.validationMessage || 'Please answer this question.'; err.hidden = false; }
      missing += 1;
    } else {
      item.classList.remove('missing');
      const err = item.querySelector('.qerr');
      if (err) err.hidden = true;
    }
    answers[id] = val;
  }
  return { answers, missing };
}

async function submitQuestion(card) {
  const qid = card.dataset.qcard;
  const { answers, missing } = collectAnswers(card);
  if (missing > 0) {
    env.toast?.(`Please answer ${missing} required question${missing === 1 ? '' : 's'} first.`, true);
    card.querySelector('.qitem.missing')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  const note = card.querySelector('[data-qnote]')?.value.trim() || '';
  const btns = $$('button', card);
  btns.forEach((b) => (b.disabled = true));
  try {
    const r = await env.api(`/api/work/questions/${qid}/answer`, { method: 'POST', body: { answers, note } });
    if (r.work) applyWork(r.work);
    env.playSound?.('notify.success', { category: 'notification' });
    env.toast?.('Answer sent — the agent will continue.');
    env.onQuestionAnswered?.(r.question || null);
  } catch (err) {
    btns.forEach((b) => (b.disabled = false));
    env.toast?.(err.message || 'Could not send the answer', true);
  }
}

async function dismissQuestion(card) {
  const qid = card.dataset.qcard;
  const note = card.querySelector('[data-qnote]')?.value.trim() || '';
  $$('button', card).forEach((b) => (b.disabled = true));
  try {
    const r = await env.api(`/api/work/questions/${qid}/dismiss`, { method: 'POST', body: { note } });
    if (r.work) applyWork(r.work);
    env.toast?.('Question dismissed.');
  } catch (err) {
    $$('button', card).forEach((b) => (b.disabled = false));
    env.toast?.(err.message || 'Could not dismiss', true);
  }
}

function refreshInlineQuestions() {
  // Replace cards rendered in the chat transcript with their latest state.
  $$('.qcard[data-qcard]').forEach((el) => {
    if (el.closest('#panel')) return;
    const q = (work?.questions || []).find((x) => x.id === el.dataset.qcard);
    if (!q) return;
    if (el.dataset.qstatus === q.status && q.status !== 'open') return;
    if (el.dataset.qstatus === q.status && q.status === 'open') return;
    const host = document.createElement('div');
    host.innerHTML = questionCardHtml(q);
    const next = host.firstElementChild;
    if (next) {
      el.replaceWith(next);
      attachQuestionArea(next.parentElement || document);
    }
  });
}

/* ------------------------------------------------------------------ */
/* inline chat plan (live checklist)                                   */
/* ------------------------------------------------------------------ */

export function setPlanHost(host) {
  planHost = host;
  attachQuestionArea(host);
  renderPlanHost();
}

export function renderChatPlan() {
  renderPlanHost();
}

function checklistItemHtml(task, item, depth = 0) {
  const done = item.status === 'completed';
  const status = item.status || 'pending';
  const subs = (item.subtasks || []).map((s) => checklistItemHtml(task, s, depth + 1)).join('');
  return `<li class="cp-item ${esc(status)}" data-depth="${depth}">
    <button type="button" class="cp-check ${esc(status)}" data-check-toggle data-task-id="${esc(task.id)}" data-item-id="${esc(item.id)}" aria-label="Toggle ${esc(item.title)}" title="Toggle complete">${done ? '✓' : ''}</button>
    <div class="cp-main">
      <div class="cp-title">${esc(item.title)}</div>
      ${item.detail ? `<div class="cp-detail">${esc(item.detail)}</div>` : ''}
      ${item.note ? `<div class="cp-note">${esc(item.note)}</div>` : ''}
      ${item.assignedBotName ? `<div class="cp-assign">Assigned to ${esc(item.assignedBotName)}</div>` : ''}
    </div>
    <span class="cp-status">${esc(status.replace(/_/g, ' '))}</span>
  </li>${subs ? `<ul class="cp-subs">${subs}</ul>` : ''}`;
}

function planTasksForChat() {
  const sessionId = env.getSessionId?.();
  if (!sessionId) return [];
  return (work?.tasks || [])
    .filter((t) => t.sessionId === sessionId && ACTIVE_STATUSES.includes(t.status) && (t.checklist || []).length)
    .slice(-2);
}

function renderPlanHost() {
  if (!planHost || !planHost.isConnected) return;
  const tasks = planTasksForChat();
  if (!tasks.length) {
    planHost.innerHTML = '';
    planHost.hidden = true;
    return;
  }
  planHost.hidden = false;
  const open = planHost.dataset.collapsed !== '1';
  planHost.innerHTML = tasks
    .map((t) => {
      const total = t.progress?.total ?? (t.checklist || []).length;
      const done = t.progress?.done ?? (t.checklist || []).filter((c) => c.status === 'completed').length;
      const pct = total ? Math.round((done / total) * 100) : 0;
      const current = (t.checklist || []).find((c) => c.status === 'in_progress') || (t.checklist || []).find((c) => c.status === 'pending');
      return `<section class="chat-plan ${esc(t.status)}" data-plan-task="${esc(t.id)}">
        <button type="button" class="chat-plan-head" data-plan-toggle aria-expanded="${open}">
          <span class="cp-caret" aria-hidden="true">${open ? '▾' : '▸'}</span>
          <span class="cp-head-title">${esc(t.title)}</span>
          ${statusPill(t.status)}
          <span class="cp-progress-text">${done}/${total}</span>
        </button>
        <div class="chat-plan-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
        ${open ? `<ul class="cp-list">${(t.checklist || []).map((c) => checklistItemHtml(t, c)).join('')}</ul>` : ''}
        ${t.status === 'running' && (t.currentStep || current) ? `<div class="chat-plan-now"><span class="spinner"></span> ${esc(t.currentStep ? `Working: ${t.currentStep}` : current.title)}</div>` : ''}
        ${t.status === 'awaiting_approval' ? `<div class="chat-plan-now waiting">Waiting for you — open the Inbox in Work Center.</div>` : ''}
      </section>`;
    })
    .join('');
}

/* ------------------------------------------------------------------ */
/* Work Center panel                                                   */
/* ------------------------------------------------------------------ */

export async function openWork(tab = 'tasks') {
  activeTab = TABS.some(([id]) => id === tab) ? tab : 'tasks';
  try {
    const r = await env.api('/api/work');
    if (r?.work) applyWork(r.work);
  } catch {
    /* use cached snapshot */
  }
  renderWorkPanel();
}

function renderWorkPanel() {
  env.openPanel?.(
    `
    <div class="panel-head work-head">
      <div class="work-heading">
        <h2>Work Center</h2>
        <span class="hint">Task queues, checklists, approvals &amp; autonomous work</span>
      </div>
      <div class="work-head-actions">
        <button type="button" class="btn primary sm" data-work-newtask>+ New task</button>
        <button type="button" class="close" title="Close">esc</button>
      </div>
    </div>
    <div class="work-shell">
      <nav class="work-tabs" aria-label="Work Center sections">
        ${TABS.map(
          ([id, label]) => `<button type="button" class="work-tab${id === activeTab ? ' active' : ''}" data-work-tab="${id}">${esc(label)}<span class="work-tab-badge" data-tab-badge="${id}" hidden></span></button>`,
        ).join('')}
      </nav>
      <div class="work-body" id="workBody"></div>
    </div>
    `,
    'work-panel',
    'work',
  );
  const panel = $('#panel');
  const newBtn = $('[data-work-newtask]', panel);
  if (newBtn && !newBtn.dataset.bound) {
    newBtn.dataset.bound = '1';
    newBtn.addEventListener('click', () => openNewTask());
  }
  $$('[data-work-tab]', panel).forEach((btn) => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.workTab;
      renderWorkPanel();
    });
  });
  const body = $('#workBody');
  if (body) {
    body.addEventListener('click', onWorkBodyClick);
    body.addEventListener('click', onNotifClick);
    body.addEventListener('change', onWorkBodyChange);
    body.addEventListener('change', onNotificationPreferenceChange);
    attachQuestionArea(body);
  }
  renderWorkBody();
}

function renderWorkBody() {
  const body = $('#workBody');
  if (!body) return;
  const scrollTop = body.scrollTop;
  const c = work?.counts || {};
  const badges = {
    tasks: (Number(c.running) || 0) + (Number(c.queued) || 0),
    inbox: (Number(c.approvals) || 0) + (Number(c.openQuestions) || 0),
    notifications: Number(c.unread) || 0,
    activity: Number(c.running) || 0,
    achievements: Number(work?.achievements?.unseen) || 0,
  };
  $$('#panel [data-tab-badge]').forEach((el) => {
    const n = badges[el.dataset.tabBadge] || 0;
    el.hidden = n === 0;
    el.textContent = String(n);
    el.classList.toggle('attn', el.dataset.tabBadge === 'inbox' && n > 0);
  });
  $$('#panel [data-work-tab]').forEach((b) => b.classList.toggle('active', b.dataset.workTab === activeTab));
  const fn = {
    tasks: renderTasksTab,
    inbox: renderInboxTab,
    notifications: renderNotificationsTab,
    family: renderFamilyTab,
    achievements: renderAchievementsTab,
    activity: renderActivityTab,
    timeline: renderTimelineTab,
    deliverables: renderDeliverablesTab,
    reports: renderReportsTab,
    afk: renderAfkTab,
    lockin: renderLockinTab,
    settings: renderWorkSettingsTab,
  }[activeTab] || renderTasksTab;
  // Keep whatever the user has typed/selected in open question cards across
  // live re-renders (work events arrive constantly while agents run).
  const qState = captureQuestionState(body);
  body.innerHTML = fn();
  restoreQuestionState(body, qState);
  body.scrollTop = scrollTop;
}

function captureQuestionState(body) {
  const state = {};
  for (const card of $$('.qcard[data-qstatus="open"]', body)) {
    const items = {};
    for (const item of $$('.qitem', card)) {
      items[item.dataset.qitem] = {
        sel: $$('[data-qopt].sel', item).map((b) => b.dataset.value),
        custom: item.querySelector('[data-qcustom]')?.value ?? null,
        value:
          item.querySelector('[data-qrange], [data-qnumber], [data-qcolor], [data-qdate], [data-qtext], [data-qselect]')?.value ?? null,
        missing: item.classList.contains('missing'),
      };
    }
    state[card.dataset.qcard] = { items, note: card.querySelector('[data-qnote]')?.value ?? null };
  }
  return state;
}

function restoreQuestionState(body, state) {
  if (!state) return;
  for (const card of $$('.qcard[data-qstatus="open"]', body)) {
    const saved = state[card.dataset.qcard];
    if (!saved) continue;
    for (const item of $$('.qitem', card)) {
      const sv = saved.items[item.dataset.qitem];
      if (!sv) continue;
      for (const b of $$('[data-qopt]', item)) {
        const on = sv.sel.includes(b.dataset.value);
        b.classList.toggle('sel', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      const custom = item.querySelector('[data-qcustom]');
      if (custom && sv.custom != null) custom.value = sv.custom;
      const inp = item.querySelector('[data-qrange], [data-qnumber], [data-qcolor], [data-qdate], [data-qtext], [data-qselect]');
      if (inp && sv.value != null) {
        inp.value = sv.value;
        const out = item.querySelector('.qrange-out');
        if (out && inp.matches('[data-qrange]')) out.textContent = inp.value;
      }
      item.classList.toggle('missing', !!sv.missing);
      const err = item.querySelector('.qerr');
      if (err) err.hidden = !sv.missing;
    }
    const note = card.querySelector('[data-qnote]');
    if (note && saved.note != null) note.value = saved.note;
  }
}

function onWorkBodyClick(e) {
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;
  if (t.closest('.qcard')) return; // handled by the document-level question handler
  const tabBtn = t.closest('[data-work-tab]');
  if (tabBtn) {
    activeTab = tabBtn.dataset.workTab;
    renderWorkPanel();
    return;
  }
  const filterBtn = t.closest('[data-task-filter]');
  if (filterBtn) {
    taskFilter = filterBtn.dataset.taskFilter;
    renderWorkBody();
    return;
  }
  const achCat = t.closest('[data-ach-cat]');
  if (achCat) {
    achievementCategory = achCat.dataset.achCat || 'All';
    renderWorkBody();
    return;
  }
  if (t.closest('[data-open-newtask]')) {
    openNewTask();
    return;
  }
  if (t.closest('[data-clear-terminal]')) {
    clearTerminal();
    return;
  }
  const toggle = t.closest('[data-task-toggle]');
  if (toggle) {
    const id = toggle.dataset.taskToggle;
    if (expandedTasks.has(id)) expandedTasks.delete(id);
    else expandedTasks.add(id);
    renderWorkBody();
    return;
  }
  const check = t.closest('[data-check-toggle]');
  if (check) {
    const task = (work?.tasks || []).find((x) => x.id === check.dataset.taskId);
    const item = task?.checklist?.find((x) => x.id === check.dataset.itemId);
    if (task && item) {
      setChecklistStatus(task.id, item.id, item.status === 'completed' ? 'pending' : 'completed');
    }
    return;
  }
  const act = t.closest('[data-task-action]');
  if (act) {
    if (act.dataset.taskAction === 'undo-file') {
      const file = act.dataset.undoFile;
      if (!window.confirm('Restore the previous version of ' + file + '? This changes only that file and does not restart the task.')) return;
      act.disabled = true;
      env.api('/api/work/checkpoints/' + act.dataset.checkpointId + '/restore', {
        method: 'POST', body: { fileOnly: true, confirmPath: file },
      }).then(r => {
        if (r?.work) applyWork(r.work);
        env.toast?.('File restored.');
      }).catch(err => { act.disabled = false; env.toast?.(err.message || 'Could not restore the file', true); });
      return;
    }
    if (act.dataset.taskAction === 'restore-checkpoint') {
      if (!window.confirm('Restore this checklist and resume the task? Files and conversation history will stay unchanged.')) return;
      const cpId = act.dataset.checkpointId;
      env
        .api(`/api/work/checkpoints/${cpId}/restore`, { method: 'POST', body: {} })
        .then((r) => {
          if (r?.work) applyWork(r.work);
          env.toast?.('Checkpoint restored — the task will resume from there.');
        })
        .catch((err) => env.toast?.(err.message || 'Could not restore the checkpoint', true));
      return;
    }
    taskAction(act.dataset.taskId, act.dataset.taskAction);
    return;
  }
  const appr = t.closest('[data-approval-decision]');
  if (appr) {
    resolveApprovalAction(appr.dataset.approvalId, appr.dataset.approvalDecision);
    return;
  }
  const afkBtn = t.closest('[data-afk-action]');
  if (afkBtn) {
    afkAction(afkBtn.dataset.afkAction);
    return;
  }
  const liBtn = t.closest('[data-lockin-action]');
  if (liBtn) {
    lockinAction(liBtn.dataset.lockinAction);
    return;
  }
  if (t.closest('[data-save-work-settings]')) {
    saveWorkSettings();
    return;
  }
  const famBtn = t.closest('[data-family-action]');
  if (famBtn) {
    handleFamilyAction(famBtn.dataset.familyAction, famBtn);
    return;
  }
}

function onWorkBodyChange(e) {
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (t.id === 'afkScopeKind') {
    const wrap = $('#afkBots');
    if (wrap) wrap.hidden = t.value !== 'agents';
    return;
  }
  if (t.id === 'lockinScopeKind') {
    const wrap = $('#lockinBots');
    if (wrap) wrap.hidden = t.value !== 'agents';
    return;
  }
}

async function onNotificationPreferenceChange(e) {
  const key = e.target?.dataset?.notifPreference;
  if (!key) return;
  const value = e.target.value;
  try {
    const result = await env.api('/api/work/settings', { method: 'POST', body: { settings: { [key]: value } } });
    if (result?.work) applyWork(result.work);
  } catch (error) {
    env.toast?.(error.message || 'Could not update notification settings', true);
  }
}

function taskStatusCounts() {
  const tasks = work?.tasks || [];
  return {
    active: tasks.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
    all: tasks.length,
    done: tasks.filter((t) => t.status === 'completed').length,
    failed: tasks.filter((t) => ['blocked', 'failed'].includes(t.status)).length,
  };
}

function taskSort(a, b) {
  const rank = { running: 0, awaiting_approval: 1, blocked: 2, queued: 3, paused: 4, failed: 5, completed: 6, cancelled: 7 };
  const ra = rank[a.status] ?? 9;
  const rb = rank[b.status] ?? 9;
  if (ra !== rb) return ra - rb;
  if (ra === 3) return (Number(a.order) || 0) - (Number(b.order) || 0);
  return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
}

function renderTasksTab() {
  const all = (work?.tasks || []).slice().sort(taskSort);
  const counts = taskStatusCounts();
  const filtered = all.filter((t) => {
    if (taskFilter === 'active') return ACTIVE_STATUSES.includes(t.status);
    if (taskFilter === 'done') return t.status === 'completed';
    if (taskFilter === 'failed') return ['blocked', 'failed'].includes(t.status);
    return true;
  });
  const filters = [
    ['active', `Active (${counts.active})`],
    ['all', `All (${counts.all})`],
    ['done', `Completed (${counts.done})`],
    ['failed', `Blocked & failed (${counts.failed})`],
  ];
  const terminal = all.filter((t) => TERMINAL_STATUSES.includes(t.status)).length;
  return `
    <div class="work-toolbar">
      <div class="work-filters" role="tablist" aria-label="Filter tasks">
        ${filters.map(([id, label]) => `<button type="button" class="work-filter${taskFilter === id ? ' active' : ''}" data-task-filter="${id}" role="tab" aria-selected="${taskFilter === id}">${esc(label)}</button>`).join('')}
      </div>
      <div class="work-toolbar-right">
        ${terminal ? `<button type="button" class="btn sm" data-clear-terminal title="Remove completed, cancelled and failed tasks">Clear finished (${terminal})</button>` : ''}
        <button type="button" class="btn sm primary" data-open-newtask>+ New task</button>
      </div>
    </div>
    ${
      filtered.length
        ? `<div class="work-task-list">${filtered.map(taskCardHtml).join('')}</div>`
        : `<div class="work-empty"><div class="work-empty-ic" aria-hidden="true">✦</div><b>${taskFilter === 'active' ? 'No active work right now' : 'Nothing here yet'}</b><p>${taskFilter === 'active' ? 'Start a substantial chat, delegate work, or add a task to the queue. You can also turn on AFK Mode and let agents keep working while you are away.' : 'Tasks you create or that agents delegate will appear here.'}</p><button type="button" class="btn sm primary" data-open-newtask>+ New task</button></div>`
    }
  `;
}

function taskCardHtml(t) {
  const expanded = expandedTasks.has(t.id);
  const items = t.checklist || [];
  const total = t.progress?.total ?? items.length;
  const done = t.progress?.done ?? items.filter((c) => c.status === 'completed').length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const active = ACTIVE_STATUSES.includes(t.status);
  const actions = [];
  if (t.status === 'running') actions.push(['pause', 'Pause']);
  if (t.status === 'queued') {
    actions.push(['move-up', '↑'], ['move-down', '↓'], ['pause', 'Pause']);
  }
  if (['paused', 'awaiting_approval'].includes(t.status)) {
    if (t.status === 'paused') actions.push(['resume', 'Resume']);
  }
  if (['failed', 'blocked', 'cancelled', 'paused'].includes(t.status)) actions.push(['retry', 'Retry']);
  if (active) actions.push(['cancel', 'Cancel']);
  const canDelete = !['running'].includes(t.status);
  const deliverableIds = new Set((work?.deliverables || []).filter((d) => d.taskId === t.id).map((d) => d.id));
  const decisions = (work?.decisions || []).filter((d) => d.taskId === t.id).slice(-6);
  const recoveries = (work?.recoveries || []).filter((r) => r.taskId === t.id).slice(-4);
  const checkpoints = (work?.checkpoints || []).filter((c) => c.taskId === t.id).reverse();
  const children = (work?.tasks || []).filter((c) => c.parentTaskId === t.id);
  const files = [...new Set([...(t.files || []), ...(work?.deliverables || []).filter((d) => d.taskId === t.id && d.path).map((d) => d.path)])];

  return `<article class="work-task status-${esc(t.status)}${expanded ? ' expanded' : ''}" data-task-id="${esc(t.id)}">
    <div class="wt-top">
      <div class="wt-main">
        <div class="wt-title-row">
          <span class="wt-dot ${esc(t.status)}" aria-hidden="true"></span>
          <h4 class="wt-title">${esc(t.title)}</h4>
          ${statusPill(t.status)}
          ${t.priority && t.priority !== 'normal' ? `<span class="wp-pill prio-${esc(t.priority)}">${esc(t.priority)}</span>` : ''}
          ${t.afk ? '<span class="wp-pill wp-afk">AFK</span>' : ''}
          ${t.ephemeral ? '<span class="wp-pill wp-dim">quick chat</span>' : ''}
        </div>
        <div class="wt-meta">
          <span>${esc(t.botName || botName(t.botId))}</span>
          ${t.source ? `<span>· ${esc(t.source)}</span>` : ''}
          ${t.parentTaskId ? '<span>· delegated</span>' : ''}
          <span>· updated ${esc(fmtTime(t.updatedAt))}</span>
          ${total ? `<span>· ${done}/${total} steps</span>` : ''}
          ${t.toolCount ? `<span>· ${t.toolCount} tool call${t.toolCount === 1 ? '' : 's'}</span>` : ''}
        </div>
        ${t.status === 'running' && (t.currentStep || t.note) ? `<div class="wt-now"><span class="spinner"></span>${esc(t.currentStep ? `Working: ${t.currentStep}` : t.note)}</div>` : ''}
        ${t.status === 'awaiting_approval' ? `<div class="wt-now waiting">Waiting for you: ${esc(t.note || 'open the Inbox')}</div>` : ''}
        ${t.error ? `<div class="wt-error">${esc(t.error)}</div>` : ''}
        ${t.note && t.status !== 'running' && t.status !== 'awaiting_approval' ? `<div class="wt-note">${esc(t.note)}</div>` : ''}
      </div>
      <div class="wt-actions">
        ${actions.map(([a, label]) => `<button type="button" class="wt-btn" data-task-action="${a}" data-task-id="${esc(t.id)}" title="${label}">${label}</button>`).join('')}
        ${canDelete ? `<button type="button" class="wt-btn danger" data-task-action="delete" data-task-id="${esc(t.id)}" title="Delete task">Delete</button>` : ''}
        <button type="button" class="wt-btn ghost" data-task-toggle="${esc(t.id)}" aria-expanded="${expanded}">${expanded ? 'Hide details' : 'Details'}</button>
      </div>
    </div>
    ${total ? `<div class="wt-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="Task progress"><i style="width:${pct}%"></i></div>` : ''}
    ${items.length ? `<ul class="cp-list wt-checklist">${items.map((c) => checklistItemHtml(t, c)).join('')}</ul>` : ''}
    ${expanded ? `<div class="wt-details">
      ${t.objective || t.instructions ? `<div class="wt-detail-block"><div class="wt-detail-label">Instructions</div><div class="wt-detail-text">${esc(t.objective || t.instructions)}</div></div>` : ''}
      ${(t.requirements || []).length ? `<div class="wt-detail-block"><div class="wt-detail-label">Requirements</div><ul class="wt-req">${t.requirements.map((r) => `<li>${esc(typeof r === 'string' ? r : r?.text || '')}</li>`).join('')}</ul></div>` : ''}
      ${(t.summary || t.result) ? `<div class="wt-detail-block"><div class="wt-detail-label">Result</div><div class="wt-detail-text">${esc(t.summary || '')}</div>${t.result && t.result !== t.summary ? `<details class="wt-more"><summary>Full reply</summary><div class="wt-detail-text">${esc(t.result)}</div></details>` : ''}</div>` : ''}
      ${decisions.length ? `<div class="wt-detail-block"><div class="wt-detail-label">Decisions</div><ul class="wt-req">${decisions.map((d) => `<li>${esc(d.text)}${d.reason ? ` <em>— ${esc(d.reason)}</em>` : ''}</li>`).join('')}</ul></div>` : ''}
      ${files.length ? `<div class="wt-detail-block"><div class="wt-detail-label">Files</div><div class="wt-files">${files.map((f) => `<code>${esc(f)}</code>`).join('')}</div></div>` : ''}
      ${children.length ? `<div class="wt-detail-block"><div class="wt-detail-label">Delegated work</div><ul class="wt-req">${children.map((c) => `<li>${esc(c.title)} — ${esc(String(c.status).replace(/_/g, ' '))}${c.summary ? ` · ${esc(String(c.summary).slice(0, 120))}` : ''}</li>`).join('')}</ul></div>` : ''}
      ${recoveries.length ? `<div class="wt-detail-block"><div class="wt-detail-label">Loop checks</div><ul class="wt-req">${recoveries.map((r) => `<li>${esc(String(r.pattern || '').replace(/_/g, ' '))} → ${esc(r.outcome || 'reviewing')}${r.reason ? ` · ${esc(r.reason)}` : ''}</li>`).join('')}</ul></div>` : ''}
      ${checkpoints.length ? `<details class="wt-detail-block"><summary class="wt-detail-label">Checkpoints (${checkpoints.length})</summary><ul class="wt-req">${checkpoints.map(c => {
        const locked = ['running', 'awaiting_approval'].includes(t.status);
        const plan = !locked && !['completed', 'cancelled'].includes(t.status);
        return `<li>${esc(c.label || 'Checkpoint')} · ${esc(fmtTime(c.at))}
          ${c.undoneAt ? ' · file restored' : ''}
          ${c.undoFile && !locked ? `<button type="button" class="wt-link" data-task-action="undo-file" data-undo-file="${esc(c.undoFile)}" data-checkpoint-id="${esc(c.id)}">Undo file edit</button>` : ''}
          ${plan ? `<button type="button" class="wt-link" data-task-action="restore-checkpoint" data-task-id="${esc(t.id)}" data-checkpoint-id="${esc(c.id)}">Restore plan &amp; resume</button>` : ''}
        </li>`;
      }).join('')}</ul></details>` : ''}
      ${(t.knownProblems || []).length ? `<div class="wt-detail-block"><div class="wt-detail-label">Known problems</div><ul class="wt-req">${t.knownProblems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
      ${(t.nextSteps || []).length ? `<div class="wt-detail-block"><div class="wt-detail-label">Next steps</div><ul class="wt-req">${t.nextSteps.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
    </div>` : ''}
  </article>`;
}

async function taskAction(taskId, action) {
  if (!taskId || !action) return;
  try {
    let r;
    if (action === 'delete') {
      r = await env.api(`/api/work/tasks/${taskId}`, { method: 'DELETE' });
    } else if (action === 'restore-checkpoint') {
      return;
    } else {
      r = await env.api(`/api/work/tasks/${taskId}/${action}`, { method: 'POST', body: {} });
    }
    if (r?.work) applyWork(r.work);
    else await refreshWork();
    env.playSound?.('ui.tap', { category: 'interface' });
    if (action === 'delete') env.toast?.('Task removed.');
  } catch (err) {
    env.toast?.(err.message || `Could not ${action} the task`, true);
  }
}

async function clearTerminal() {
  try {
    const r = await env.api('/api/work/tasks/clear', { method: 'POST', body: { statuses: ['completed', 'cancelled', 'failed'] } });
    if (r?.work) applyWork(r.work);
    env.toast?.(`Cleared ${r.removed ?? 0} finished task${r.removed === 1 ? '' : 's'}.`);
  } catch (err) {
    env.toast?.(err.message || 'Could not clear tasks', true);
  }
}

async function setChecklistStatus(taskId, itemId, status) {
  try {
    const r = await env.api(`/api/work/tasks/${taskId}/checklist/${itemId}`, { method: 'POST', body: { status } });
    if (r?.work) applyWork(r.work);
    env.playSound?.('ui.toggle', { category: 'interface' });
  } catch (err) {
    env.toast?.(err.message || 'Could not update the checklist', true);
  }
}

function renderInboxTab() {
  const pending = work?.pendingApprovals || [];
  const open = work?.openQuestions || [];
  const history = (work?.questions || [])
    .filter((q) => q.status !== 'open')
    .slice()
    .reverse()
    .slice(0, 30);
  return `
    <div class="work-section">
      <div class="work-sec-head"><h3>Waiting on you</h3><span class="work-sec-count">${pending.length + open.length}</span></div>
      ${
        pending.length
          ? `<div class="work-approvals">${pending
              .map((a) => {
                const q = a.questionId ? (work?.questions || []).find((x) => x.id === a.questionId) : null;
                return `<article class="work-approval" data-approval-card="${esc(a.id)}">
                  <div class="wa-main">
                    <div class="wa-title">${esc(a.title || 'Approval needed')}</div>
                    <div class="wa-detail">${esc(a.detail || '')}</div>
                    <div class="wa-meta">${a.botId ? esc(botName(a.botId)) : 'Agent'}${a.taskId ? ` · task ${esc(a.taskId.slice(-6))}` : ''} · ${esc(fmtTime(a.createdAt))}</div>
                  </div>
                  <div class="wa-actions">
                    ${
                      a.questionId && q && q.status === 'open'
                        ? '<span class="wa-hint">Answer the question below</span>'
                        : `<button type="button" class="btn primary sm" data-approval-decision="approved" data-approval-id="${esc(a.id)}">Approve</button>
                           <button type="button" class="btn sm" data-approval-decision="denied" data-approval-id="${esc(a.id)}">Deny</button>`
                    }
                  </div>
                </article>`;
              })
              .join('')}</div>`
          : ''
      }
      ${
        open.length
          ? `<div class="work-questions">${open.map((q) => questionCardHtml(q)).join('')}</div>`
          : pending.length
            ? ''
            : `<div class="work-empty small"><b>You're all caught up</b><p>Questions and approval requests from your agents show up here — and pause the task safely until you respond.</p></div>`
      }
    </div>
    ${
      history.length
        ? `<div class="work-section">
            <div class="work-sec-head"><h3>Question history</h3><span class="work-sec-count">${history.length}</span></div>
            <div class="work-history-list">${history.map((q) => questionCardHtml(q)).join('')}</div>
          </div>`
        : ''
    }
  `;
}

async function resolveApprovalAction(approvalId, decision) {
  try {
    const r = await env.api(`/api/work/approvals/${approvalId}`, { method: 'POST', body: { decision } });
    if (r?.work) applyWork(r.work);
    env.playSound?.(decision === 'approved' ? 'notify.success' : 'ui.tap', { category: 'notification' });
    env.toast?.(decision === 'approved' ? 'Approved — the task will continue.' : 'Denied.');
  } catch (err) {
    env.toast?.(err.message || 'Could not resolve the approval', true);
  }
}

function renderAchievementsTab() {
  const a = work?.achievements;
  if (!a || !Array.isArray(a.list)) {
    return `<div class="work-empty"><div class="work-empty-ic" aria-hidden="true">🏆</div><b>Achievements</b><p>Achievements are not available yet \u2014 reload the Work Center.</p></div>`;
  }
  if (Number(a.unseen) > 0 && !achievementsSeenPinged) {
    achievementsSeenPinged = true;
    env
      .api('/api/achievements/seen', { method: 'POST', body: {} })
      .then((r) => {
        if (r?.achievements && work) {
          work.achievements = r.achievements;
          renderWorkBody();
        }
      })
      .catch(() => {});
  }
  const cats = ['All', ...(Array.isArray(a.categories) ? a.categories : [])];
  const cat = cats.includes(achievementCategory) ? achievementCategory : 'All';
  const list = a.list.filter((x) => cat === 'All' || x.category === cat);
  const pct = a.total ? Math.round((a.unlocked / a.total) * 100) : 0;
  const ptsPct = a.pointsTotal ? Math.round((a.points / a.pointsTotal) * 100) : 0;
  const cards = list
    .map((x) => {
      const prog = x.progress || { current: 0, target: 1 };
      const p = prog.target ? Math.min(100, Math.round((prog.current / prog.target) * 100)) : 0;
      return `<div class="ach-card ${x.unlocked ? 'unlocked' : 'locked'}${x.unseen ? ' unseen' : ''}" data-ach-id="${esc(x.id)}">
        <div class="ach-card-top">
          <span class="ach-card-ic" aria-hidden="true">${esc(x.icon || '\u2b50')}</span>
          <span class="ach-card-pts">+${Number(x.points) || 0}</span>
        </div>
        <div class="ach-card-name">${esc(x.name)}</div>
        <div class="ach-card-desc">${esc(x.desc)}</div>
        <div class="ach-card-meta"><span class="ach-card-cat">${esc(x.category)}</span><span class="ach-card-state">${x.unlocked ? (x.at ? `Unlocked ${esc(fmtTime(x.at))}` : 'Unlocked') : `${prog.current}/${prog.target}`}</span></div>
        <div class="ach-bar" aria-hidden="true"><span style="width:${x.unlocked ? 100 : p}%"></span></div>
      </div>`;
    })
    .join('');
  return `<div class="ach-wrap">
    <div class="ach-hero">
      <div class="ach-hero-main">
        <div class="ach-hero-title"><b>${Number(a.unlocked) || 0}<span>/${Number(a.total) || 0}</span></b><em>achievements unlocked</em></div>
        <div class="ach-hero-title"><b>${Number(a.points) || 0}<span>/${Number(a.pointsTotal) || 0}</span></b><em>points</em></div>
      </div>
      <div class="ach-hero-bars">
        <div class="ach-bar big"><span style="width:${pct}%"></span></div>
        <div class="ach-bar big pts"><span style="width:${ptsPct}%"></span></div>
      </div>
    </div>
    <div class="ach-cats" role="tablist" aria-label="Achievement categories">
      ${cats.map((c) => `<button type="button" class="ach-cat${c === cat ? ' active' : ''}" data-ach-cat="${esc(c)}" role="tab" aria-selected="${c === cat}">${esc(c)}</button>`).join('')}
    </div>
    <div class="ach-grid">${cards}</div>
  </div>`;
}

function renderActivityTab() {
  const children = (work?.family?.children || []).filter(c => !c.archived);
  const bots = [...(env.getState?.()?.bots || []), ...children];
  const usage = work?.usage || {};
  const recoveries = (work?.recoveries || []).slice().reverse().slice(0, 20);
  const byBot = work?.byBot || {};
  return `
    <div class="work-section">
      <div class="work-sec-head"><h3>Agents right now</h3><span class="work-sec-count">${bots.length}</span></div>
      <div class="activity-grid">
        ${bots
          .map((b) => {
            const info = byBot[b.id] || {};
            const act = info.activity || {};
            const state = act.state || 'idle';
            const runningTask = info.running;
            return `<article class="activity-card state-${esc(state)}">
              <div class="ac-head">
                <span class="ac-ava">${env.avatarHtml ? env.avatarHtml(b.id, 38) : ''}</span>
                <div class="ac-who"><b>${esc(b.name)}</b><span>${esc(info.afk ? 'AFK Mode' : '')}${info.afk && info.taskCount ? ' · ' : ''}${info.taskCount ? `${info.taskCount} task${info.taskCount === 1 ? '' : 's'}` : 'idle'}</span></div>
                <span class="ac-state ${esc(state)}">${esc(state)}</span>
              </div>
              <div class="ac-note">${esc(act.step || act.note || (runningTask ? runningTask.title : state === 'idle' ? 'Ready for work' : ''))}</div>
              ${act.tool ? `<div class="ac-tool">Tool: <code>${esc(act.tool)}</code></div>` : ''}
              ${runningTask ? `<div class="ac-task">${esc(runningTask.title)}${runningTask.currentStep ? ` — ${esc(runningTask.currentStep)}` : ''}</div>` : ''}
              <div class="ac-foot">${info.queued ? `${info.queued} queued · ` : ''}${info.paused ? `${info.paused} paused · ` : ''}${info.blocked ? `${info.blocked} blocked · ` : ''}updated ${esc(fmtTime(act.at)) || '—'}</div>
            </article>`;
          })
          .join('')}
      </div>
    </div>
    <div class="work-section">
      <div class="work-sec-head"><h3>Resource usage</h3></div>
      <div class="usage-grid">
        <div class="usage-stat"><b>${fmtNum(usage.turns)}</b><span>turns</span></div>
        <div class="usage-stat"><b>${fmtNum(usage.tokens)}</b><span>tokens</span></div>
        <div class="usage-stat"><b>${usage.estimatedCost ? "$"+Number(usage.estimatedCost).toFixed(2) : "—"}</b><span>estimated cost</span></div>
        <div class="usage-stat"><b>${fmtNum(work?.counts?.running)} / ${fmtNum(work?.counts?.queued)}</b><span>running / queued</span></div>
        <div class="usage-stat"><b>${children.filter(c=>byBot[c.id]?.running).length} / ${children.length}</b><span>working / total children</span></div>
        <div class="usage-stat"><b>${fmtNum(usage.tools)} / ${fmtNum(usage.toolErrors)}</b><span>tool calls / failures</span></div>
        <div class="usage-stat"><b>${usage.lastPrompt ? fmtNum(usage.lastPrompt) : '—'}</b><span>last prompt tokens</span></div>
        <div class="usage-stat"><b>${fmtNum(work?.afk?.tokensUsed)}</b><span>AFK tokens</span></div>
      </div>
      ${
        usage.models?.length ? '<h4>Reported model usage</h4>' + usage.models.map(m => '<div class="usage-row"><span>' + esc(m.name) + '</span><span>' + fmtNum(m.tokens) + ' tokens</span></div>').join('') : ''
      }
      ${
        Object.keys(usage.byBot || {}).length
          ? `<div class="usage-table">${Object.entries(usage.byBot)
              .sort((a, b) => (Number(b[1].tokens) || 0) - (Number(a[1].tokens) || 0))
              .map(([bid, u]) => `<div class="usage-row"><span>${esc(botName(bid))}</span><span>${fmtNum(u.turns)} turns</span><span>${fmtNum(u.tokens)} tokens</span></div>`)
              .join('')}</div>`
          : ''
      }
    </div>
    <div class="work-section">
      <div class="work-sec-head"><h3>Loop checks &amp; recoveries</h3><span class="work-sec-count">${recoveries.length}</span></div>
      ${
        recoveries.length
          ? `<div class="work-history-list">${recoveries
              .map(
                (r) => `<div class="work-history-item">
                  <span class="whi-tag ${esc(r.outcome === 'recovered' ? 'answered' : 'auto')}">${esc(r.outcome || 'reviewing')}</span>
                  <div class="whi-main"><b>${esc(r.tool || 'Tool')} · ${esc(String(r.pattern || 'repeat').replace(/_/g, ' '))}</b><span>${esc(r.reason || '')}</span></div>
                  <span class="whi-time">${esc(fmtTime(r.at))}</span>
                </div>`,
              )
              .join('')}</div>`
          : `<div class="work-empty small"><b>No loops detected</b><p>When an agent repeats the same call or error, Nova pauses it for a review, records it here, and resumes only with a different approach.</p></div>`
      }
    </div>
  `;
}

function renderTimelineTab() {
  const items = (work?.timeline || []).slice().reverse();
  if (!items.length) {
    return `<div class="work-empty"><b>No activity yet</b><p>Task, question, AFK and Lock-In events appear here in order.</p></div>`;
  }
  return `<div class="work-section"><div class="work-sec-head"><h3>Project timeline</h3><span class="work-sec-count">${items.length}</span></div>
    <div class="timeline-list">${items
      .map((e) => {
        const who = e.botId ? botName(e.botId) : '';
        return `<div class="timeline-item type-${esc(String(e.type || '').split('_')[0])}">
          <span class="tl-dot" aria-hidden="true"></span>
          <div class="tl-main">
            <div class="tl-title">${esc(e.title)}${who ? ` <span class="tl-who">· ${esc(who)}</span>` : ''}</div>
            ${e.detail ? `<div class="tl-detail">${esc(e.detail)}</div>` : ''}
          </div>
          <span class="tl-time">${esc(fmtTime(e.at))}</span>
        </div>`;
      })
      .join('')}</div></div>`;
}

function renderDeliverablesTab() {
  const list = (work?.deliverables || []).slice().reverse();
  if (!list.length) {
    return `<div class="work-empty"><b>No deliverables yet</b><p>When an agent finishes a file, report or asset it can record it here with a path and status.</p></div>`;
  }
  return `<div class="work-section"><div class="work-sec-head"><h3>Deliverables</h3><span class="work-sec-count">${list.length}</span></div>
    <div class="deliverable-list">${list
      .map(
        (d) => `<article class="deliverable-card ${esc(d.status || 'completed')}">
          <div class="dc-kind">${esc(d.kind || 'file')}</div>
          <div class="dc-main"><b>${esc(d.name)}</b>${d.path ? `<code>${esc(d.path)}</code>` : ''}<span>${esc(botName(d.botId))} · ${esc(fmtTime(d.at || d.createdAt))}</span></div>
          <span class="wp-pill ${d.status === 'unfinished' ? 'wp-blocked' : 'wp-completed'}">${esc(d.status || 'completed')}</span>
        </article>`,
      )
      .join('')}</div></div>`;
}

function renderReportsTab() {
  const list = (work?.reports || []).slice().reverse();
  if (!list.length) {
    return `<div class="work-empty"><b>No reports yet</b><p>Task completion reports and AFK session reports are saved here: what was requested, what was done, files, checks and limitations.</p></div>`;
  }
  return `<div class="work-section"><div class="work-sec-head"><h3>Reports</h3><span class="work-sec-count">${list.length}</span></div>
    <div class="report-list">${list
      .map((r) => {
        if (r.kind === 'afk') {
          return `<article class="report-card afk">
            <div class="rc-head"><b>${esc(r.title || 'AFK session report')}</b><span class="wp-pill">${esc(fmtDuration(r.durationMs))}</span></div>
            <div class="rc-meta">${esc(r.startedAt ? new Date(r.startedAt).toLocaleString() : '')}${r.reason ? ` · ${esc(r.reason)}` : ''}</div>
            <div class="rc-grid">
              <span><b>${(r.tasksCompleted || []).length}</b> completed</span>
              <span><b>${(r.tasksRunning || []).length}</b> still running</span>
              <span><b>${(r.tasksBlocked || []).length}</b> blocked</span>
              <span><b>${(r.questionsAnswered || []).length}</b> auto-answered</span>
              <span><b>${fmtNum(r.tokensUsed)}</b> tokens</span>
            </div>
            ${(r.tasksCompleted || []).length ? `<ul class="wt-req">${r.tasksCompleted.map((t) => `<li>${esc(t.title)}${t.summary ? ` — ${esc(String(t.summary).slice(0, 160))}` : ''}</li>`).join('')}</ul>` : ''}
            ${(r.tasksBlocked || []).length ? `<div class="rc-sub">Needs attention</div><ul class="wt-req">${r.tasksBlocked.map((t) => `<li>${esc(t.title)} — ${esc(t.reason || t.error || t.status || '')}</li>`).join('')}</ul>` : ''}
          </article>`;
        }
        return `<article class="report-card">
          <div class="rc-head"><b>${esc(r.title || 'Task report')}</b>${statusPill(r.status || 'completed')}</div>
          <div class="rc-meta">${esc(r.botName || botName(r.botId))} · ${esc(fmtTime(r.at || r.completedAt))}</div>
          ${r.summary ? `<div class="rc-summary">${esc(r.summary)}</div>` : ''}
          ${(r.implemented || []).length ? `<div class="rc-sub">Checklist</div><ul class="wt-req">${r.implemented.map((c) => `<li>${esc(c.title)} — ${esc(String(c.status || '').replace(/_/g, ' '))}${c.note ? ` · ${esc(c.note)}` : ''}</li>`).join('')}</ul>` : ''}
          ${(r.files || []).length ? `<div class="rc-sub">Files</div><div class="wt-files">${r.files.map((f) => `<code>${esc(f)}</code>`).join('')}</div>` : ''}
          ${(r.limitations || []).length ? `<div class="rc-sub">Limitations</div><ul class="wt-req">${r.limitations.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
          ${(r.nextSteps || []).length ? `<div class="rc-sub">Next steps</div><ul class="wt-req">${r.nextSteps.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
        </article>`;
      })
      .join('')}</div></div>`;
}

function renderAfkTab() {
  const afk = work?.afk || {};
  const settings = work?.settings || {};
  const afkS = afk.settings || {};
  const bots = env.getState?.()?.bots || [];
  const activeScope = afk.scope || { kind: 'all' };
  const sessions = (afk.sessions || []).slice().reverse().slice(0, 8);
  return `
    ${settings.emergencyStop ? `<div class="work-emergency"><b>Emergency stop is active.</b> Nothing will run until you resume work.<button type="button" class="btn sm primary" data-afk-action="resume">Resume work</button></div>` : ''}
    <div class="work-section">
      <div class="afk-status ${afk.enabled ? 'on' : 'off'}">
        <div class="afk-status-main">
          <div class="afk-status-title"><span class="afk-dot"></span>${afk.enabled ? 'AFK Mode is ON' : 'AFK Mode is off'}</div>
          <div class="afk-status-sub">${
            afk.enabled
              ? `Autonomous work since ${esc(fmtTime(afk.sessionStartedAt || afk.activatedAt))}${afk.until ? ` · until ${esc(new Date(afk.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}` : ''}${afk.activeRunning ? ` · ${afk.activeRunning} running` : ''}`
              : afk.stoppedReason
                ? `Last session ended: ${esc(afk.stoppedReason)}`
                : 'Agents work normally while you are at the keyboard. Turn on AFK Mode to let queued work run in the background.'
          }</div>
          <div class="afk-meter"><span>Tokens used this session: <b>${fmtNum(afk.tokensUsed)}</b> / ${afkS.apiBudgetTokens ? fmtNum(afkS.apiBudgetTokens) : 'Unlimited'}</span><div class="afk-bar"><i style="width:${!afkS.apiBudgetTokens ? 0 : Math.min(100, Math.round(((Number(afk.tokensUsed) || 0) / Math.max(1, Number(afkS.apiBudgetTokens) || 1)) * 100))}%"></i></div></div>
        </div>
        <div class="afk-status-actions">
          ${afk.enabled ? `<button type="button" class="btn sm" data-afk-action="disable">Turn off</button>` : `<button type="button" class="btn primary sm" data-afk-action="enable">Enable AFK Mode</button>`}
          <button type="button" class="btn sm danger" data-afk-action="emergency" ${afk.enabled || settings.emergencyStop ? '' : 'disabled'}>Emergency stop</button>
        </div>
      </div>
      <div class="work-callout"><b>Honest status:</b> AFK work runs inside Nova on this computer. If Nova is closed or offline, tasks stay queued — nothing is pretended to have run. Risky tools still need your approval unless allowed in full-access mode.</div>
    </div>
    <div class="work-section">
      <div class="work-sec-head"><h3>Limits &amp; scope</h3></div>
      <div class="work-form-grid">
        <label class="work-field"><span>Who can work</span>
          <select id="afkScopeKind">
            <option value="all" ${activeScope.kind === 'all' ? 'selected' : ''}>All agents</option>
            <option value="agents" ${activeScope.kind === 'agents' ? 'selected' : ''}>Only selected agents</option>
          </select>
        </label>
        <label class="work-field"><span>Max duration (minutes)</span>
          <input type="number" id="afkMaxDuration" min="1" max="1440" value="${esc(afkS.maxDurationMin ?? 480)}">
        </label>
        <label class="work-field"><span>Token budget (0 = unlimited)</span>
          <input type="number" id="afkBudget" min="0" step="1" value="${esc(afkS.apiBudgetTokens ?? 2000000)}">
        </label>
        <label class="work-field"><span>Concurrent agents</span>
          <input type="number" id="afkMaxAgents" min="1" max="8" value="${esc(afkS.maxConcurrentAgents ?? 2)}">
        </label>
        <label class="work-field"><span>Checkpoint every N steps</span>
          <input type="number" id="afkCheckpointEvery" min="1" max="100" value="${esc(afkS.checkpointEverySteps ?? 8)}">
        </label>
      </div>
      <div class="afk-bots" id="afkBots" ${activeScope.kind === 'agents' ? '' : 'hidden'}>
        <div class="work-field-label">Selected agents</div>
        <div class="afk-bot-grid">${bots
          .map(
            (b) => `<label class="afk-bot"><input type="checkbox" data-afk-bot value="${esc(b.id)}" ${(activeScope.botIds || []).includes(b.id) ? 'checked' : ''}> ${esc(b.name)}</label>`,
          )
          .join('')}</div>
      </div>
      <div class="work-form-actions">
        <button type="button" class="btn sm" data-afk-action="save">Save limits</button>
        <button type="button" class="btn sm" data-afk-action="report">Session report</button>
      </div>
    </div>
    ${
      sessions.length
        ? `<div class="work-section"><div class="work-sec-head"><h3>Past AFK sessions</h3><span class="work-sec-count">${sessions.length}</span></div>
            <div class="work-history-list">${sessions
              .map(
                (s) => `<div class="work-history-item"><span class="whi-tag answered">${s.completed || 0} done</span><div class="whi-main"><b>${esc(s.reason || 'Session')}</b><span>${s.running || 0} running · ${s.blocked || 0} blocked · ${s.questions || 0} questions</span></div><span class="whi-time">${esc(fmtTime(s.endedAt || s.startedAt))}</span></div>`,
              )
              .join('')}</div></div>`
        : ''
    }
  `;
}

function readAfkForm() {
  const scopeKind = $('#afkScopeKind')?.value === 'agents' ? 'agents' : 'all';
  const botIds = $$('[data-afk-bot]:checked').map((c) => c.value);
  if (scopeKind === 'agents' && !botIds.length) throw new Error('Select at least one agent.');
  for (const field of $$('#workBody input[type="number"]')) {
    if (!field.value || !field.checkValidity()) throw new Error('Enter a valid value for ' + field.closest('label').querySelector('span').textContent);
  }
  return {
    scope: { kind: scopeKind, botIds },
    settings: {
      maxDurationMin: Number($('#afkMaxDuration')?.value) || 480,
      apiBudgetTokens: Number($('#afkBudget')?.value) || 0,
      maxConcurrentAgents: Number($('#afkMaxAgents')?.value) || 2,
      checkpointEverySteps: Number($('#afkCheckpointEvery')?.value) || 8,
    },
  };
}

async function afkAction(action) {
  try {
    let body = { action };
    if (action === 'enable' || action === 'save') {
      body = { action, ...readAfkForm() };
    } else if (action === 'emergency') {
      if (!window.confirm('Emergency stop? Every running and queued task will stop until you resume.')) return;
    }
    const r = await env.api('/api/work/afk', { method: 'POST', body });
    if (r?.work) applyWork(r.work);
    if (action === 'save') {
      env.toast?.('AFK limits saved.');
    } else if (action === 'enable') {
      env.playSound?.('afk.on', { category: 'notification' });
      env.toast?.('AFK Mode is on — agents will work within your limits.');
    } else if (action === 'disable' || action === 'stop') {
      env.playSound?.('afk.off', { category: 'notification' });
      env.toast?.('AFK Mode turned off. A session report was saved.');
      if (r?.report) env.onReport?.(r.report);
    } else if (action === 'emergency') {
      env.toast?.('Emergency stop activated.');
    } else if (action === 'resume' || action === 'clear-emergency') {
      env.toast?.('Work resumed.');
    } else if (action === 'report') {
      if (r?.report) {
        env.onReport?.(r.report);
        activeTab = 'reports';
        renderWorkPanel();
      }
    }
  } catch (err) {
    env.toast?.(err.message || 'AFK action failed', true);
  }
}

function renderLockinTab() {
  const li = work?.lockIn || {};
  const tasks = work?.tasks || [];
  const scoped = tasks.filter((t) => (li.taskIds || []).includes(t.id));
  const bots = env.getState?.()?.bots || [];
  const scope = li.scope || { kind: 'all' };
  const summary = li.summary;
  return `
    ${
      li.active
        ? `<div class="work-section">
            <div class="lockin-status ${li.paused ? 'paused' : 'on'}">
              <div class="lockin-status-main">
                <div class="lockin-status-title"><span class="lockin-dot"></span>${li.paused ? 'Lock-In Mode is paused' : 'Lock-In Mode is active'}</div>
                <div class="lockin-status-sub">Scope: ${esc(scope.kind === 'agents' ? (scope.botIds || []).map(botName).join(', ') || 'selected agents' : scope.kind)} · started ${esc(fmtTime(li.startedAt))}${li.until ? ` · until ${esc(new Date(li.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}` : ' · no end time'} · ${scoped.length} assignment${scoped.length === 1 ? '' : 's'} in scope</div>
              </div>
              <div class="lockin-status-actions">
                ${li.paused ? '<button type="button" class="btn sm primary" data-lockin-action="resume">Resume</button>' : '<button type="button" class="btn sm" data-lockin-action="pause">Pause</button>'}
                <button type="button" class="btn sm" data-lockin-action="end">End</button>
                <button type="button" class="btn sm primary" data-lockin-action="complete">Complete</button>
              </div>
            </div>
            <div class="work-callout"><b>Lock-In Mode</b> focuses selected agents on their assignments and pauses unrelated recreation. Completion produces a clear task summary.</div>
            <div class="lockin-tasks">${scoped.length ? scoped.map((t) => `<div class="lockin-task"><span class="wt-dot ${esc(t.status)}"></span><b>${esc(t.title)}</b>${statusPill(t.status)}<span class="lt-bot">${esc(t.botName || botName(t.botId))}</span></div>`).join('') : '<div class="work-empty small"><b>No tasks in scope</b><p>Create tasks for the agents or pick a different scope when starting Lock-In.</p></div>'}</div>
          </div>`
        : `<div class="work-section">
            <div class="lockin-status off"><div class="lockin-status-main"><div class="lockin-status-title"><span class="lockin-dot"></span>Start a Lock-In session</div><div class="lockin-status-sub">Focus selected agents on a defined set of assignments.</div></div></div>
            <div class="work-form-grid">
              <label class="work-field"><span>Scope</span>
                <select id="lockinScopeKind">
                  <option value="all" ${scope.kind === 'all' ? 'selected' : ''}>All agents</option>
                  <option value="agents" ${scope.kind === 'agents' ? 'selected' : ''}>Selected agents</option>
                </select>
              </label>
              <label class="work-field"><span>Duration (minutes, optional)</span>
                <input type="number" id="lockinDuration" min="1" max="1440" placeholder="60">
              </label>
            </div>
            <div class="afk-bots" id="lockinBots" ${scope.kind === 'agents' ? '' : 'hidden'}>
              <div class="work-field-label">Agents</div>
              <div class="afk-bot-grid">${bots.map((b) => `<label class="afk-bot"><input type="checkbox" data-lockin-bot value="${esc(b.id)}" ${(scope.botIds || []).includes(b.id) ? 'checked' : ''}> ${esc(b.name)}</label>`).join('')}</div>
            </div>
            <label class="work-check"><input type="checkbox" id="lockinCelebrate" checked> Show a completion summary</label>
            <div class="work-form-actions"><button type="button" class="btn primary sm" data-lockin-action="start">Start Lock-In</button></div>
          </div>`
    }
    ${
      summary
        ? `<div class="work-section">
            <div class="work-sec-head"><h3>Last completion summary</h3><span class="work-sec-count">${esc(fmtTime(summary.at))}</span></div>
            <div class="report-card lockin-summary ${summary.completed ? 'complete' : ''}">
              <div class="rc-head"><b>${summary.completed ? '🎉 Project complete!' : 'Lock-In session ended'}</b><span class="wp-pill">${esc(fmtDuration(summary.durationMs))}</span></div>
              <div class="rc-grid"><span><b>${summary.done}/${summary.total}</b> done</span><span><b>${summary.blocked || 0}</b> blocked</span><span>${esc(summary.reason || '')}</span></div>
              ${(summary.tasks || []).length ? `<ul class="wt-req">${summary.tasks.map((t) => `<li>${esc(t.title)} — ${esc(String(t.status).replace(/_/g, ' '))}${t.summary ? ` · ${esc(String(t.summary).slice(0, 140))}` : ''}</li>`).join('')}</ul>` : ''}
            </div>
          </div>`
        : ''
    }
  `;
}

function renderWorkSettingsTab() {
  const s = work?.settings || {};
  return `
    <div class="work-section">
      <div class="work-sec-head"><h3>Work &amp; reliability</h3></div>
      <div class="work-form-grid">
        <label class="work-field"><span>Max concurrent tasks</span><input type="number" id="wsMaxConcurrent" min="1" max="8" value="${esc(s.maxConcurrent ?? 2)}"></label>
        <label class="work-field"><span>Max queued per agent</span><input type="number" id="wsMaxQueued" min="1" max="50" value="${esc(s.maxQueuedPerBot ?? 12)}"></label>
        <label class="work-field"><span>Anti-loop retries before stop</span><input type="number" id="wsRetryLimit" min="0" max="6" value="${esc(s.retryLimit ?? 2)}"></label>
        <label class="work-field"><span>Self-review cycles</span><input type="number" id="wsReviewLimit" min="0" max="5" value="${esc(s.reviewLimit ?? 2)}"></label>
        <label class="work-field"><span>Token budget</span><input type="number" id="wsBudget" min="0" step="10000" value="${esc(s.apiBudgetTokens ?? 2000000)}"></label>
        <label class="work-field"><span>Max active subagents</span><input type="number" id="wsMaxSubagents" min="0" max="12" value="${esc(s.maxActiveSubagents ?? 4)}"></label>
      </div>
      <label class="work-check"><input type="checkbox" id="wsAutoCheckpoint" ${s.autoCheckpoint !== false ? 'checked' : ''}> Save automatic checkpoints while tasks run</label>
      <div class="work-callout"><b>Anti-loop:</b> three consecutive equivalent or unsuccessful tool calls trigger a review checkpoint. Productive sequential calls are left alone; repeated loops are recorded and bounded recovery keeps your progress.</div>
      <div class="work-form-actions"><button type="button" class="btn primary sm" data-save-work-settings>Save work settings</button></div>
    </div>
  `;
}

async function saveWorkSettings() {
  const settings = {
    maxConcurrent: Number($('#wsMaxConcurrent')?.value) || 2,
    maxQueuedPerBot: Number($('#wsMaxQueued')?.value) || 12,
    retryLimit: Number($('#wsRetryLimit')?.value ?? 2),
    reviewLimit: Number($('#wsReviewLimit')?.value ?? 2),
    apiBudgetTokens: Number($('#wsBudget')?.value) || 0,
    maxActiveSubagents: Number($('#wsMaxSubagents')?.value ?? 4),
    autoCheckpoint: !!$('#wsAutoCheckpoint')?.checked,
  };
  try {
    const r = await env.api('/api/work/settings', { method: 'POST', body: { settings } });
    if (r?.work) applyWork(r.work);
    env.toast?.('Work settings saved.');
  } catch (err) {
    env.toast?.(err.message || 'Could not save work settings', true);
  }
}

async function lockinAction(action) {
  try {
    let body = { action };
    if (action === 'start') {
      const kind = $('#lockinScopeKind')?.value || 'all';
      const botIds = $$('[data-lockin-bot]:checked').map((c) => c.value);
      const durationMin = Number($('#lockinDuration')?.value) || 0;
      body = {
        action: 'start',
        scope: { kind, botIds },
        durationMin: durationMin || undefined,
        celebrate: !!$('#lockinCelebrate')?.checked,
      };
    } else if (action === 'end') {
      body = { action: 'end', completed: false, reason: 'Ended by user' };
    } else if (action === 'complete') {
      body = { action: 'end', completed: true, reason: 'Completed by user' };
    }
    const r = await env.api('/api/work/lockin', { method: 'POST', body });
    if (r?.work) applyWork(r.work);
    if (action === 'start') {
      env.playSound?.('lockin.start', { category: 'notification' });
      env.toast?.('Lock-In Mode started.');
    } else if (action === 'complete') {
      env.playSound?.('lockin.complete', { category: 'notification' });
      env.toast?.('Lock-In complete — great work!');
    } else if (action === 'end') {
      env.toast?.('Lock-In Mode ended.');
    }
    if (env.getOverlay?.() === 'work') renderWorkBody();
  } catch (err) {
    env.toast?.(err.message || 'Lock-In action failed', true);
  }
}

/* ------------------------------------------------------------------ */
/* New task panel                                                      */
/* ------------------------------------------------------------------ */

export async function openNewTask(prefill = {}) {
  try {
    const r = await env.api('/api/work');
    if (r?.work) applyWork(r.work);
  } catch {
    /* ignore */
  }
  const bots = env.getState?.()?.bots || [];
  const deps = (work?.tasks || []).filter((t) => ACTIVE_STATUSES.includes(t.status));
  env.openPanel?.(
    `
    <div class="panel-head">
      <h2>New task</h2>
      <span class="hint">Queue work for an agent — it runs in the background with a live checklist</span>
      <button type="button" class="close" title="Close">esc</button>
    </div>
    <div class="panel-body work-newtask-body">
      <form id="newTaskForm" class="work-form" autocomplete="off">
        <div class="work-form-grid">
          <label class="work-field"><span>Agent</span>
            <select id="ntBot" required>${botOptions(prefill.botId || env.getBotId?.() || '')}</select>
          </label>
          <label class="work-field"><span>Priority</span>
            <select id="ntPriority">
              <option value="low">Low</option>
              <option value="normal" selected>Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </label>
        </div>
        <label class="work-field"><span>Title</span>
          <input type="text" id="ntTitle" maxlength="120" placeholder="Short name shown in the task queue" value="${esc(prefill.title || '')}">
        </label>
        <label class="work-field"><span>Instructions</span>
          <textarea id="ntInstructions" rows="6" placeholder="Describe the outcome, details and any constraints…" required>${esc(prefill.instructions || '')}</textarea>
        </label>
        <label class="work-field"><span>Requirements (one per line, optional)</span>
          <textarea id="ntRequirements" rows="3" placeholder="Must work on mobile&#10;Include tests"></textarea>
        </label>
        ${
          deps.length
            ? `<label class="work-field"><span>Wait for tasks (optional)</span>
                <select id="ntDepends" multiple size="${Math.min(4, deps.length)}">${deps.map((t) => `<option value="${esc(t.id)}">${esc(t.title)} · ${esc(botName(t.botId))}</option>`).join('')}</select>
              </label>`
            : ''
        }
        <label class="work-check"><input type="checkbox" id="ntAfk" ${work?.afk?.enabled ? '' : 'disabled'}> Run in AFK Mode <em>${work?.afk?.enabled ? '— counts toward AFK limits and budget' : '— turn on AFK Mode first'}</em></label>
        <label class="work-check"><input type="checkbox" id="ntBackground" checked> Run in the background without opening a chat</label>
        <div class="work-form-actions">
          <button type="button" class="btn" data-nt-cancel>Cancel</button>
          <button type="submit" class="btn primary" id="ntSubmit">Add task to queue</button>
        </div>
      </form>
    </div>
    `,
    'work-newtask-panel',
    'work-newtask',
  );
  const panel = $('#panel');
  const form = $('#newTaskForm', panel);
  $('[data-nt-cancel]', panel)?.addEventListener('click', () => env.closePanel?.());
  const titleEl = $('#ntTitle', panel);
  const instrEl = $('#ntInstructions', panel);
  instrEl?.addEventListener('input', () => {
    if (titleEl && !titleEl.dataset.touched && !titleEl.value.trim()) {
      const first = instrEl.value.trim().split('\n')[0].slice(0, 64);
      titleEl.placeholder = first || 'Short name shown in the task queue';
    }
  });
  titleEl?.addEventListener('input', () => {
    titleEl.dataset.touched = '1';
  });
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const instructions = instrEl?.value.trim() || '';
    if (!instructions) {
      env.toast?.('Write instructions for the task first.', true);
      instrEl?.focus();
      return;
    }
    const btn = $('#ntSubmit', panel);
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Adding…';
    }
    const dependsOn = $('#ntDepends', panel)
      ? Array.from($('#ntDepends', panel).selectedOptions).map((o) => o.value)
      : [];
    const chosenBot = $('#ntBot', panel)?.value;
    const body = {
      botId: chosenBot,
      sessionId: chosenBot && chosenBot === env.getBotId?.() ? env.getSessionId?.() || undefined : undefined,
      title: titleEl?.value.trim() || instructions.split('\n')[0].slice(0, 64),
      instructions,
      objective: instructions,
      requirements: ($('#ntRequirements', panel)?.value || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      priority: $('#ntPriority', panel)?.value || 'normal',
      dependsOn,
      afk: !!$('#ntAfk', panel)?.checked,
      background: !!$('#ntBackground', panel)?.checked,
    };
    try {
      const r = await env.api('/api/work/tasks', { method: 'POST', body });
      if (r?.work) applyWork(r.work);
      env.playSound?.('notify.info', { category: 'notification' });
      env.toast?.(body.background ? 'Task queued — it will run in the background.' : 'Task queued.');
      await openWork('tasks');
    } catch (err) {
      env.toast?.(err.message || 'Could not create the task', true);
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Add task to queue';
      }
    }
  });
  setTimeout(() => instrEl?.focus(), 30);
}

/* ------------------------------------------------------------------ */
/* Notification history                                                */
/* ------------------------------------------------------------------ */

function renderNotificationsTab() {
  const list = (work?.notifications || []).slice().reverse();
  const group = work?.settings?.notificationGroup || 'recent';
  const key = n => group === 'agent' ? n.botId : n.projectId;
  const label = n => group === 'agent' ? (n.botId ? botName(n.botId) : 'General') : (n.projectId ? 'Project ' + n.projectId : 'General');
  if (group !== 'recent') {
    const order = [...new Set(list.map(key))];
    list.sort((a,b)=>order.indexOf(key(a))-order.indexOf(key(b)));
  }
  const unread = list.filter((n) => !n.read).length;
  return `
    <div class="notif-toolbar">
      <label>Group by <select data-notif-preference="notificationGroup">
      ${[['recent','Most recent'],['agent','Agent'],['project','Project']].map(([id,text])=>'<option value="'+id+'" '+(group===id?'selected':'')+'>'+text+'</option>').join('')}
      </select></label>
    </div>
    <div class="notif-toolbar">
      <span>${unread ? `${unread} unread` : 'All caught up'}</span>
      <div>
        <button type="button" class="btn sm" data-notif-read-all ${unread ? '' : 'disabled'}>Mark all read</button>
      </div>
    </div>
    ${
      list.length
        ? `<div class="notif-list">${list
            .map((n,i) => {
              const soundIcon = n.level === 'error' ? '!' : n.level === 'warn' ? '!' : n.level === 'success' ? '✓' : '•';
              return `${group!=='recent' && (!i || key(list[i-1])!==key(n)) ? '<h3 class="notif-group">'+esc(label(n))+'</h3>' : ''}<article class="notif-item ${n.read ? 'read' : 'unread'} level-${esc(n.level || 'info')}" data-notif-id="${esc(n.id)}">
                <span class="notif-ic" aria-hidden="true">${soundIcon}</span>
                <div class="notif-main">
                  <div class="notif-title">${esc(n.title)}</div>
                  ${n.body ? `<div class="notif-text">${esc(n.body)}</div>` : ''}
                  <div class="notif-meta">${n.botId ? `${esc(botName(n.botId))} · ` : ''}${esc(fmtTime(n.at))}${n.read ? '' : ' · unread'}</div>
                </div>
                <div class="notif-actions">
                  ${n.taskId ? `<button type="button" class="btn sm" data-notif-task="${esc(n.taskId)}">View task</button>` : ''}
                  ${n.questionId ? `<button type="button" class="btn sm primary" data-notif-question="${esc(n.questionId)}">Answer</button>` : ''}
                  ${n.approvalId ? `<button type="button" class="btn sm primary" data-notif-approval="${esc(n.approvalId)}">Review</button>` : ''}
                </div>
              </article>`;
            })
            .join('')}</div>`
        : `<div class="work-empty"><b>No notifications yet</b><p>Completed tasks, questions and approvals will show up here.</p></div>`
    }
  `;
}

async function markNotificationsRead(payload = {}) {
  try {
    const r = await env.api('/api/work/notifications/read', { method: 'POST', body: payload });
    if (r?.work) applyWork(r.work);
  } catch {
    /* ignore */
  }
}

function onNotifClick(e) {
  const t = e.target instanceof Element ? e.target : null;
  if (!t) return;
  if (t.closest('[data-notif-read-all]')) {
    markNotificationsRead({ all: true });
    return;
  }
  const item = t.closest('[data-notif-id]');
  if (item) {
    const id = item.dataset.notifId;
    const n = (work?.notifications || []).find((x) => x.id === id);
    if (n && !n.read) markNotificationsRead({ ids: [id] });
    if (n?.questionId) {
      openWork('inbox');
      return;
    }
    if (n?.approvalId) {
      openWork('inbox');
      return;
    }
    const taskBtn = t.closest('[data-notif-task]');
    if (taskBtn || n?.taskId) {
      const tid = taskBtn?.dataset.notifTask || n?.taskId;
      openWork('tasks').then(() => {
        expandedTasks.add(tid);
        renderWorkBody();
      });
    }
    return;
  }
}

/* ------------------------------------------------------------------ */
/* Local helper used by app.js                                         */
/* ------------------------------------------------------------------ */

function notifyLocal(text) {
  env.toast?.(text);
}

export default {
  initWorkUI,
  questionCardHtml,
  attachQuestionArea,
};
