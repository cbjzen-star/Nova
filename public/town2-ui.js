/* Nova Town 2.0 — The Living Intelligence Update UI.
 * Renders the real /api/town2 state; all mutations go through the owner API.
 * Local walking/idling is simulated in the browser without any LLM calls. */

let env = null;
let data = null;
let townId = null;
let tab = 'town';
let layer = 'normal';
let selectedAgent = null;
let selectedBuilding = null;
let interior = null;
let camera = { x: 0, y: 0, zoom: 1 };
let agentPos = new Map();
let raf = 0;
let lastFrame = 0;
let pollTimer = 0;
let refreshBusy = false;
let lastSig = '';
let expandedNodes = new Set();
let familySearch = '';
let familyFilter = 'all';
let familyZoom = 1;
let familyPan = { x: 0, y: 0 };
let newsFilter = { q: '', type: 'all', status: 'all' };
let libQuery = '';
let bookBotId = null;
let bookQuery = '';
let bookCategory = 'all';
let historyFilter = { q: '', type: 'all' };
let modal = null; // {kind, ...}
let notice = '';
let formBusy = false;
let dragged = null;
let mapDrag = null;
let lastTownRender = 0;

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const fmtTime = (iso) => {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = Date.now() - t;
  if (d < 45_000) return 'just now';
  if (d < 3_600_000) return `${Math.round(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.round(d / 3_600_000)}h ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const fmtTokens = (n) => Math.max(0, Math.round(Number(n) || 0)).toLocaleString('en-US');
const lines = (text) => String(text || '').split('\n').map((x) => x.trim()).filter(Boolean);
const val = (id) => String($(`#${id}`)?.value ?? '').trim();
const checked = (id) => Boolean($(`#${id}`)?.checked);
const getTown = () => data?.towns?.find((t) => t.id === townId) || data?.towns?.[0] || null;
const bots = () => env?.getState?.()?.bots || [];
const botName = (id) => bots().find((b) => b.id === id)?.name || data?.children?.[id]?.name || (id ? String(id).slice(0, 10) : 'Unassigned');
const isOwner = () => env?.getState?.()?.owner !== false;
const familyMap = () => {
  if (data?.children && !Array.isArray(data.children)) return data.children;
  const arr = data?.family?.children;
  if (Array.isArray(arr)) return Object.fromEntries(arr.map((c) => [c.id, c]));
  return {};
};
const initialsOf = (name) => {
  const words = String(name || 'A').trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] || 'A') + (words[1]?.[0] || '')).toUpperCase();
};
const agentArt = (id, size, appearance = null) => {
  try {
    return env?.avatarHtml?.(id, size, appearance) || '';
  } catch {
    return '';
  }
};
const STAGE_LABEL = { newborn: 'New Child', junior: 'Junior', apprentice: 'Apprentice', specialist: 'Specialist', graduate: 'Graduate' };
const TASK_STATUS_LABEL = { running: 'Working', queued: 'Queued', paused: 'Paused', blocked: 'Blocked', awaiting_approval: 'Awaiting approval', completed: 'Done', failed: 'Failed', cancelled: 'Cancelled' };
const NEWS_TYPE_LABEL = { breaking: 'Breaking', development: 'Development', education: 'Education', announcement: 'Announcement', owner_directive: 'Owner directive', project: 'Project' };
const BOOK_CATS = [['core', 'Core Instructions'], ['project', 'Project'], ['recipe', 'Recipes'], ['technical', 'Technical'], ['lessons', 'Lessons'], ['news', 'News Archive'], ['preferences', 'Preferences'], ['tools', 'Tool Guide'], ['discoveries', 'Discoveries']];
const LIB_CATS = [['standards', 'Standards'], ['documentation', 'Documentation'], ['recipe', 'Recipes'], ['decision', 'Decisions'], ['research', 'Research'], ['reference', 'Reference']];
const STYLES = [['verdant', 'Verdant Village'], ['studio', 'Studio'], ['corporate', 'Corporate'], ['research', 'Research'], ['creative', 'Creative'], ['futuristic', 'Futuristic'], ['minimal', 'Minimal'], ['meadow', 'Meadow']];
const ROOFS = [['gable', 'Gable'], ['flat', 'Flat'], ['dome', 'Dome'], ['spire', 'Spire'], ['pagoda', 'Pagoda'], ['tower', 'Tower'], ['shed', 'Shed'], ['arch', 'Arch']];

async function api(path, opts = {}) {
  return env.api(path, opts);
}
function toast(text, isErr = false) {
  env.toast?.(text, isErr);
}
function activeTabLabel() {
  return { town: 'Town', mayor: 'Mayor', family: 'Family Trees', news: 'News Center', construction: 'Construction', knowledge: 'Knowledge', god: 'God Mode', history: 'History' }[tab] || 'Town';
}

/* ------------------------------------------------------------------ */
/* Load + refresh                                                      */
/* ------------------------------------------------------------------ */

async function load({ silent = false } = {}) {
  if (refreshBusy) return;
  refreshBusy = true;
  try {
    const r = await api('/api/town2');
    if (r?.town2) {
      data = r.town2;
      if (!townId || !data.towns.some((t) => t.id === townId)) townId = data.towns[0]?.id || null;
      const t = getTown();
      if (t && !t.childIds.includes(selectedAgent) && !t.residentIds.includes(selectedAgent)) {
        // keep selection only if agent still exists in this town
        if (selectedAgent && !bots().some((b) => b.id === selectedAgent) && !data.children?.[selectedAgent]) selectedAgent = null;
      }
      if (!bookBotId && t) bookBotId = t.mayorId || t.residentIds[0] || t.childIds[0] || null;
      lastSig = signature();
    }
  } catch (err) {
    if (!silent) notice = `Could not load Town 2.0: ${err.message || err}`;
  } finally {
    refreshBusy = false;
  }
}

function signature() {
  const t = getTown();
  if (!t) return '';
  return JSON.stringify({
    town: [t.id, t.name, t.status, t.mayorId, t.updatedAt, t.residentIds, t.childIds, t.pausedBotIds, t.projects.length, t.news.length, t.library.length, t.history.length, t.construction.jobs.length, t.world.buildings.length, t.settings, t.constitution],
    tasks: t.live?.tasks?.map((x) => [x.id, x.status, x.updatedAt]) || [],
    news: t.news.slice(-5).map((n) => [n.id, n.version, n.status, n.reports?.length]),
    projects: t.projects.map((p) => [p.id, p.status, p.updatedAt, p.reviewTaskId]),
    children: Object.keys(data.children || {}).length,
    appearances: [...t.residentIds, ...t.childIds].map((id) => {
      const b = bots().find((x) => x.id === id) || data.children?.[id];
      return [id, b?.name, b?.appearance || null];
    }),
    count: data.towns.length,
  });
}

/* ------------------------------------------------------------------ */
/* Local agent movement (no LLM)                                       */
/* ------------------------------------------------------------------ */

// Coordinates are the top-center of the agent button. The largest avatar
// extends 31 px sideways, 12 px above and 54 px below that anchor.
let lastTownNav;
function townNavigation(town) {
  const { width, height, buildings } = town.world;
  const obstacles = buildings.filter(b => !['plaza', 'path', 'road', 'garden', 'park'].includes(b.kind));
  // Leave the plaza perimeter walkable but protect its fountain.
  for(const b of buildings)if(b.kind==='plaza'){
    obstacles.push({x:b.x+b.w/2-35,y:b.y+b.h/2-35,w:70,h:70});
  }
  for (const job of town.construction?.jobs || []) {
    if (job.status === 'building' && job.plot) obstacles.push(job.plot);
  }
  const key = JSON.stringify([town.id, width, height, ...obstacles.map(b => [b.x,b.y,b.w,b.h])]);
  if (lastTownNav?.key === key) return lastTownNav;
  const walls = obstacles.map(b => [b.x-33,b.y-57,b.x+b.w+33,b.y+b.h+16]);
  // Clip a full movement segment against expanded walls, including corners.
  function clear(a,b) {
    if (b.x<34 || b.y<18 || b.x>width-34 || b.y>height-57) return false;
    const dx=b.x-a.x, dy=b.y-a.y;
    for (const [l,t,r,d] of walls) {
      if (Math.max(a.x,b.x)<l || Math.min(a.x,b.x)>r ||
          Math.max(a.y,b.y)<t || Math.min(a.y,b.y)>d) continue;
      if (!dx || !dy) return false;
      const x1=(l-a.x)/dx, x2=(r-a.x)/dx, y1=(t-a.y)/dy, y2=(d-a.y)/dy;
      if (Math.max(0,Math.min(x1,x2),Math.min(y1,y2)) <=
          Math.min(1,Math.max(x1,x2),Math.max(y1,y2))) return false;
    }
    return true;
  }
  const nodes=[], grid=new Map(), pitch=12, stride=Math.ceil(width/pitch)+1;
  for (let y=20,row=0;y<=height-57;y+=pitch,row++) {
    for (let x=36,col=0;x<=width-34;x+=pitch,col++) {
      const p={x,y,edges:[],index:nodes.length};
      if (!clear(p,p)) continue;
      const id=row*stride+col;
      for (const delta of [-1,-stride,-stride-1,-stride+1]) {
        const q=grid.get(id+delta);
        if (q && clear(p,q)) {p.edges.push(q.index);q.edges.push(p.index);}
      }
      nodes.push(p);grid.set(id,p);
    }
  }
  const distance=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
  function nearest(a,visible=false,accept=null) {
    let best=null,score=Infinity;
    for (const n of nodes) {
      const d=distance(a,n);
      if (d<score && (!visible || clear(a,n)) && (!accept || accept(n))) {best=n;score=d;}
    }
    return best;
  }
  function plan(a,goal) {
    if (clear(a,goal)) return [goal];
    const start=nearest(a,true);
    if (!start) return [];
    const prev=new Int32Array(nodes.length).fill(-1), queue=[start.index];
    prev[start.index]=start.index;
    let best=start;
    for (let i=0;i<queue.length;i++) {
      const n=nodes[queue[i]];
      if (distance(n,goal)<distance(best,goal)) best=n;
      if (distance(n,goal)<pitch*pitch && clear(n,goal)) {best=n;break;}
      for (const j of n.edges) if (prev[j]<0) {prev[j]=n.index;queue.push(j);}
    }
    const path=clear(best,goal)?[goal]:[];
    for (let n=best;;n=nodes[prev[n.index]]) {
      path.push({x:n.x,y:n.y});
      if (n===start) break;
    }
    // Remove grid turns only along unobstructed sight lines.
    const result=[];
    for (let i=path.length-1;i>=0;i--) {
      while (i>0 && clear(result.at(-1)||a,path[i-1])) i--;
      result.push(path[i]);
    }
    return result;
  }
  return lastTownNav={key,clear,nearest,plan};
}

function prepareAgent(p,nav) {
  if (p.nav===nav) return;
  p.nav=nav;
  p.route=null;
  p.hidden=false;
  if (!nav.clear(p,p)) {
    const free=nav.nearest(p);
    if (free) {p.x=free.x;p.y=free.y;}
    else p.hidden=true;
  }
}

// Measure spacing in projected pixels. Two residents a full tile apart in
// world coordinates can still cover one another in the angled view.
function residentSpace(a,b){
  const dx=a.x-b.x,dy=a.y-b.y;
  const u=(dx-dy)*34/48,v=(dx+dy)*17/48;
  return Math.min((u*u+v*v)/(66*66),(dx*dx+dy*dy)/(66*66));
}
function spaceFree(point,others,self){
  for(const q of others)if(q!==self&&!q.hidden&&residentSpace(point,q)<1)return false;
  return true;
}
function seatResidents(agents,nav){
  const taken=agents.map(id=>agentPos.get(id)).filter(p=>p.nav===nav&&!p.seatPending);
  for(const id of agents){
    const p=agentPos.get(id);
    if(p.nav!==nav||p.seatPending){
      prepareAgent(p,nav);
      if(!p.hidden&&!spaceFree(p,taken,p)){
        const spot=nav.nearest(p,false,n=>spaceFree(n,taken,p));
        if(spot){p.x=spot.x;p.y=spot.y;p.route=null;}
        else p.seatPending=true;
      }
      if(!p.hidden&&spaceFree(p,taken,p))p.seatPending=false;
      taken.push(p);
    }
  }
  return taken;
}
// Prefer the current segment, then sidestep on a clear side of the path.
// Never steer through a wall or advance the route for a detour.
function residentStep(p,next,budget,others,now,town){
  const dx=next.x-p.x,dy=next.y-p.y,dist=Math.hypot(dx,dy);
  if(dist<.001){p.route.shift();return budget;}
  const step=Math.min(dist,budget), ux=dx/dist,uy=dy/dist;
  const nearby=others.filter(q=>q!==p&&!q.hidden&&Math.abs(q.x-p.x)<155&&Math.abs(q.y-p.y)<155);
  const sign=p.passSide||1;
  for(const angle of [0,sign*.72,sign*1.28,sign*1.75,-sign*.72,-sign*1.28,-sign*1.75]){
    const c=Math.cos(angle),s=Math.sin(angle);
    const vx=ux*c-uy*s,vy=ux*s+uy*c;
    const to={x:p.x+vx*step,y:p.y+vy*step};
    if(!p.nav.clear(p,to)||!spaceFree(to,nearby,p))continue;
    if(angle&&(!p.nav.clear(to,next)||!spaceFree({x:p.x+vx*5,y:p.y+vy*5},nearby,p)))continue;
    p.x=to.x;p.y=to.y;
    if(Math.abs(vx)>.05)p.facing=Math.sign(vx);
    p.walking=true;
    if(!angle&&step===dist)p.route.shift();
    if(angle)p.passSide=Math.sign(angle);
    if(!angle)p.blockedAt=null;
    return budget-step;
  }
  p.blockedAt??=now;
  if(now-p.blockedAt>700){
    p.blockedAt=null;p.passSide=-sign;
    if(!p.busy){
      const goal=pathPoint(town);
      p.tx=goal.x;p.ty=goal.y;p.route=null;
    }else{
      const goal=p.nav.nearest({x:p.goalX,y:p.goalY},false,n=>spaceFree(n,others,p));
      p.route=goal?p.nav.plan(p,goal):[];
    }
  }
  return 0;
}

function buildAgentSim(town) {
  const world = town.world;
  const agents = [];
  const seen = new Set();
  for (const id of town.residentIds) if (!seen.has(id)) { seen.add(id); agents.push(id); }
  for (const id of town.childIds) if (!seen.has(id)) { seen.add(id); agents.push(id); }
  const childRec = familyMap();
  const spawnPool = world.buildings.length ? world.buildings : [];
  const cx = world.width / 2, cy = world.height * 0.54;
  agents.forEach((id, idx) => {
    if (agentPos.has(id)) return;
    const b = spawnPool[idx % Math.max(1, spawnPool.length)] || null;
    const frac = (idx * 0.61803398875) % 1;
    const angle = (idx * 2.399) % (Math.PI * 2);
    let x, y;
    if (!b) {
      x = cx + Math.cos(angle) * 150;
      y = cy + Math.sin(angle) * 110;
    } else if (['city_hall', 'plaza', 'workspace'].includes(b.kind)) {
      // The central buildings form a vertical stack, so stand beside them.
      const side = idx % 2 === 0 ? -1 : 1;
      const extra = idx >= spawnPool.length ? (idx % 3) * 20 : 0;
      x = b.x + b.w / 2 + side * (b.w / 2 + 38 + extra);
      y = b.y + b.h * (0.42 + frac * 0.30);
    } else {
      x = b.x + b.w * (0.22 + frac * 0.56);
      y = b.y + b.h + 34 + (idx % 2) * 16;
    }
    agentPos.set(id, {
      x: Math.max(30, Math.min(world.width - 30, x)),
      y: Math.max(40, Math.min(world.height - 30, y)),
      tx: cx + Math.cos(angle) * 180,
      ty: cy + Math.sin(angle) * 110,
      speed: 26 + ((id.length * 7) % 18),
      idleUntil: 0,
      phase: (id.length * 1.3) % 6.28,
      busy: false,
    });
  });
  const nav=townNavigation(town);
  const residents=seatResidents(agents,nav);
  // Remove stale positions for agents no longer in town
  for (const id of [...agentPos.keys()]) if (!seen.has(id)) agentPos.delete(id);
  // Activity from real work tasks
  const latest = {};
  for (const task of town.live?.tasks || []) {
    if (!latest[task.botId]) latest[task.botId] = task;
  }
  const working = new Set();
  const busyByBuilding = new Map();
  for (const id of agents) {
    const task = latest[id];
    const rec = childRec[id];
    const p = agentPos.get(id);
    const site=town.construction?.jobs?.find(job=>job.status==='building'&&job.plot&&
      Object.values({...town.construction.crewRoles,...job.assigned}).includes(id));
    p.busy = Boolean(site) || Boolean(task && ['running', 'queued', 'awaiting_approval'].includes(task.status) && !(rec && (rec.paused || rec.archived)));
    if (task && task.status === 'running') working.add(id);
    if (p.busy) {
      const target = site ? {...site.plot,id:site.id} : pickWorkBuilding(town, task);
      if (target) {
        const key = target.id || target.name || 'building';
        if (!busyByBuilding.has(key)) busyByBuilding.set(key, { building: target, ids: [] });
        busyByBuilding.get(key).ids.push(id);
      } else {
        p.workTarget = null;
      }
    } else {
      p.workTarget = null;
    }
  }
  // Spread busy agents along a wide fan around their work building so they
  // never pile up on top of each other in front of the doors.
  for (const { building: target, ids } of busyByBuilding.values()) {
    const count = ids.length;
    const rx = target.w / 2 + 30 + Math.max(0, count - 4) * 8;
    const ry = target.h / 2 + 40 + Math.max(0, count - 4) * 6;
    const bx = target.x + target.w / 2;
    const by = target.y + target.h / 2;
    ids.forEach((id, slot) => {
      const p = agentPos.get(id);
      if (!p) return;
      const angle = count === 1 ? Math.PI / 2 : Math.PI * (1 - (slot + 0.5) / count);
      p.workTarget = {
        x: Math.max(20, Math.min(world.width - 20, bx + Math.cos(angle) * rx)),
        y: Math.max(28, Math.min(world.height - 18, by + Math.sin(angle) * ry + (count === 1 ? 16 : 0))),
      };
    });
  }
  return { agents, working, latest, childRec, residents };
}

function pickWorkBuilding(town, task) {
  const world = town.world;
  if (!world.buildings.length) return null;
  if (task?.labels?.some((l) => /construction/.test(l)) || String(task?.source || '').includes('construction')) {
    return world.buildings.find((b) => b.kind === 'construction_hq') || world.buildings[0];
  }
  if (String(task?.title || '').toLowerCase().includes('review') || String(task?.title || '').toLowerCase().includes('plan')) {
    return world.buildings.find((b) => b.kind === 'city_hall') || world.buildings[0];
  }
  if (String(task?.title || '').toLowerCase().includes('news') || String(task?.title || '').toLowerCase().includes('document')) {
    return world.buildings.find((b) => b.kind === 'news_center') || world.buildings[0];
  }
  return world.buildings.find((b) => b.kind === 'workspace') || world.buildings.find((b) => b.kind === 'city_hall') || world.buildings[0];
}

function pathPoint(town) {
  const world = town.world;
  const paths = world.paths?.length ? world.paths : world.roads || [];
  if (paths.length && Math.random() < 0.72) {
    const p = paths[Math.floor(Math.random() * paths.length)];
    const t = 0.1 + Math.random() * 0.8;
    return { x: p.from[0] + (p.to[0] - p.from[0]) * t + (Math.random() - 0.5) * 76, y: p.from[1] + (p.to[1] - p.from[1]) * t + (Math.random() - 0.5) * 54 };
  }
  const b = world.buildings[Math.floor(Math.random() * Math.max(1, world.buildings.length))];
  if (b) return { x: b.x + b.w * (0.14 + Math.random() * 0.72), y: b.y + b.h + 26 + Math.random() * 58 };
  return { x: 100 + Math.random() * (world.width - 200), y: 100 + Math.random() * (world.height - 200) };
}

function stepSimulation(town, dt, now) {
  if (document.hidden) return;
  const world = town.world;
  const { agents, working, latest, childRec, residents } = buildAgentSim(town);
  for (const id of agents) {
    const p = agentPos.get(id);
    const rec = childRec[id];
    const blocked = rec && (rec.paused || rec.archived || rec.status === 'paused');
    const active = working.has(id) || p.busy;
    const el = $(`.t2-agent[data-bot="${cssEsc(id)}"]`);
    if (el) el.style.display=p.hidden?'none':'';
    if (p.hidden) continue;
    if (blocked) {
      updateAgentEl(el,p,town,latest[id],false);
      if (el) el.classList.add('is-paused');
      continue;
    }
    if (el) el.classList.remove('is-paused');
    // Idle breathing pause
    if (!p.busy && now < p.idleUntil) {
      p.walking = false;
      updateAgentEl(el, p, town, latest[id], false);
      continue;
    }
    let tx = p.tx, ty = p.ty;
    if (p.busy && p.workTarget) { tx = p.workTarget.x; ty = p.workTarget.y; }
    if (!p.route || p.goalX!==tx || p.goalY!==ty) {
      p.goalX=tx; p.goalY=ty;
      const requested={x:tx,y:ty};
      const goal=spaceFree(requested,residents,p)&&p.nav.clear(requested,requested)
        ? requested : p.nav.nearest(requested,false,n=>spaceFree(n,residents,p));
      p.route=goal?p.nav.plan(p,goal):[];
    }
    p.walking=false;
    let budget=p.speed*(p.busy?1.15:1)*Math.min(100,dt)/1000;
    while (p.route.length && budget>0) {
      const next=p.route[0];
      if (!p.nav.clear(p,next)) {p.route=null;break;}
      budget=residentStep(p,next,budget,residents,now,town);
      if(!p.route)break;
    }
    if (!p.busy && p.route?.length===0) {
      if (!p.idleUntil) p.idleUntil=now+1400+Math.random()*4600;
      if (now>=p.idleUntil) {
        const pt=pathPoint(town);
        p.tx=pt.x;p.ty=pt.y;p.idleUntil=0;p.route=null;
      }
    }
    updateAgentEl(el, p, town, latest[id], p.walking);
  }
}

function updateAgentEl(el, p, town, task, walking) {
  if (!el) return;
  placeResident(el,p,town);
  const isRunning = Boolean(p.busy && task?.status === 'running');
  const isWaiting = Boolean(p.busy && ['queued', 'awaiting_approval'].includes(task?.status));
  el.classList.toggle('is-working', isRunning);
  el.classList.toggle('is-waiting', isWaiting);
  el.classList.toggle('is-walking', Boolean(walking));
  el.style.setProperty('--face', p.facing < 0 ? '-1' : '1');
  const statusEl = el.querySelector('.t2-agent-status');
  if (statusEl) {
    const label = task ? TASK_STATUS_LABEL[task.status] || '' : '';
    if (statusEl.textContent !== label) statusEl.textContent = label;
  }
}

function cssEsc(v) {
  return String(v).replace(/["\\]/g, '\\$&');
}

function tickFrame(ts) {
  raf = 0;
  if (env?.getOverlay?.() !== 'town' || !$('#t2Map')) return;
  const town = getTown();
  if (!town) return;
  const dt = Math.min(60, Math.max(0, ts - (lastFrame || ts)));
  lastFrame = ts;
  if (dt > 0) stepSimulation(town, dt, ts);
  raf = requestAnimationFrame(tickFrame);
}

function startSim() {
  if (raf) return;
  lastFrame = 0;
  raf = requestAnimationFrame(tickFrame);
}
function stopSim() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

/* ------------------------------------------------------------------ */
/* Visual building / furniture helpers                                 */
/* ------------------------------------------------------------------ */

function stableHash(v) {
  return [...String(v || '')].reduce((n, ch) => ((n * 31) + ch.charCodeAt(0)) >>> 0, 7);
}

const CREW_ROLE_ORDER = ['foreman', 'architect', 'environment', 'asset', 'interior', 'navigation', 'quality'];
const CREW_ROLE_INFO = {
  foreman: { icon: '📋', title: 'Foreman', desc: 'Runs the site, sequences stages and keeps the crew on schedule.' },
  architect: { icon: '📐', title: 'Architect', desc: 'Turns the request into blueprints, rooms and proportions.' },
  environment: { icon: '🌳', title: 'Environment', desc: 'Prepares terrain, landscaping and the build plot.' },
  asset: { icon: '🧱', title: 'Asset builder', desc: 'Shapes walls, roofs and exterior details.' },
  interior: { icon: '🛋️', title: 'Interior designer', desc: 'Furnishes rooms and finishes the living spaces.' },
  navigation: { icon: '🧭', title: 'Navigation', desc: 'Connects paths, doors and access around the site.' },
  quality: { icon: '🔍', title: 'Quality inspector', desc: 'Tests milestones and signs off final inspection.' },
};
const BUILD_STAGE_META = [
  { id: 'site_preparation', icon: '🚜', label: 'Site prep', role: 'environment' },
  { id: 'foundation', icon: '🧱', label: 'Foundation', role: 'asset' },
  { id: 'structure', icon: '🏗️', label: 'Structure', role: 'architect' },
  { id: 'exterior', icon: '🎨', label: 'Exterior', role: 'asset' },
  { id: 'interior', icon: '🛋️', label: 'Interior', role: 'interior' },
  { id: 'inspection', icon: '🔍', label: 'Inspection', role: 'quality' },
];

function crewAvatarHtml(id, size = 40) {
  if (!id) return `<span class="t2-crew-ava empty" style="width:${size}px;height:${size}px">?</span>`;
  const b = bots().find((x) => x.id === id) || data?.children?.[id] || { appearance: null };
  const art = agentArt(id, size, b.appearance || null);
  return `<span class="t2-crew-ava${art ? ' has-art' : ''}" style="width:${size}px;height:${size}px;--agent-color:${esc(b.appearance?.accent || '#8d6cff')}">${art || esc(initialsOf(botName(id)))}</span>`;
}

function houseResidentsFor(town, b) {
  if (!b || b.kind !== 'house') return [];
  const houses = (town.world?.buildings || []).filter((x) => x.kind === 'house').slice().sort((a, b2) => (a.y - b2.y) || (a.x - b2.x) || String(a.id).localeCompare(String(b2.id)));
  const idx = houses.findIndex((h) => h.id === b.id);
  if (idx < 0) return [];
  const all = [...(town.residentIds || []), ...(town.childIds || [])];
  const nonMayor = all.filter((id) => id !== town.mayorId);
  const pool = nonMayor.length ? nonMayor : all;
  if (!pool.length) return [];
  const out = [];
  for (let i = idx; i < pool.length; i += houses.length) out.push(pool[i]);
  return out;
}

function roomResidentInfo(town, b, room) {
  let id = null, label = '';
  if (b.kind === 'house') {
    const residents = houseResidentsFor(town, b);
    if (residents.length) {
      id = room.type === 'bedroom' ? (residents[1] || residents[0]) : residents[0];
      label = 'At home';
    }
  } else if (b.kind === 'city_hall' && room.type === 'mayor-office' && town.mayorId) {
    id = town.mayorId;
    label = 'Mayor';
  } else if (b.kind === 'construction_hq') {
    const crew = town.construction?.crewRoles || {};
    if (room.type === 'office') {
      const offices = (b.rooms || []).filter((r) => r.type === 'office');
      const oi = Math.max(0, offices.findIndex((r) => r.id === room.id));
      id = crew[oi === 0 ? 'foreman' : 'architect'] || crew.foreman || null;
      label = oi === 0 ? 'Foreman' : 'Architect';
    } else if (room.type === 'meeting') {
      id = crew.quality || crew.environment || crew.foreman || null;
      label = 'Quality lead';
    } else if (room.type === 'lab') {
      id = crew.asset || crew.interior || crew.navigation || crew.foreman || null;
      label = 'Build crew';
    } else {
      id = crew.foreman || null;
      label = 'Crew';
    }
  }
  if (!id) return null;
  const bot = bots().find((x) => x.id === id) || data?.children?.[id] || { name: botName(id), appearance: null };
  return { id, label, bot };
}

function roomResidentHtml(town, b, room) {
  const info = roomResidentInfo(town, b, room);
  if (!info) return '';
  const art = agentArt(info.id, 46, info.bot.appearance || null);
  return `<div class="t2-room-resident" aria-hidden="true">
    <span class="t2-res-tag">${esc(info.label)}</span>
    <span class="t2-res-ava${art ? ' has-art' : ''}" style="--agent-color:${esc(info.bot.appearance?.accent || '#8d6cff')}">${art || esc(initialsOf(info.bot.name || botName(info.id)))}</span>
    <span class="t2-res-name">${esc(botName(info.id))}</span>
  </div>`;
}

function buildingShapeHtml(b, opts = {}) {
  const isHouse = b.kind === 'house';
  const houseVariant = isHouse ? ` house-v${(stableHash(b.id || b.name) % 4) + 1}` : '';
  const cls = `t2-bldg roof-${esc(b.roof || 'gable')}${houseVariant} ${b.complete === false ? 'is-site' : ''} ${b.blueprint ? 'is-blueprint' : ''} ${opts.selected ? 'selected' : ''}`;
  const floors = Math.max(1, Math.min(5, Number(b.floors) || 1));
  const windows = [];
  const cols = Math.max(2, Math.min(6, Math.round((b.w || 150) / 42)));
  const rows = Math.min(4, floors);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) windows.push(`<i style="--r:${r};--c:${c}"></i>`);
  const chimney = isHouse ? '<span class="t2-bldg-chimney" aria-hidden="true"></span><span class="t2-bldg-smoke" aria-hidden="true"><i></i><i></i><i></i></span>' : '';
  const attic = isHouse && (b.roof || 'gable') === 'gable' ? '<span class="t2-bldg-attic" aria-hidden="true"></span>' : '';
  const canopy = isHouse ? '<span class="t2-bldg-canopy" aria-hidden="true"></span>' : '';
  const garden = isHouse ? '<span class="t2-house-garden" aria-hidden="true"></span>' : '';
  const houseExtras = isHouse ? '<span class="t2-bldg-lamp" aria-hidden="true"></span><span class="t2-house-mailbox" aria-hidden="true"></span>' : '';
  const siteStageId = String(b.buildProgress || 'site_preparation');
  const siteIdx = Math.max(0, BUILD_STAGE_META.findIndex((m) => m.id === siteStageId));
  const siteMeta = BUILD_STAGE_META[siteIdx] || BUILD_STAGE_META[0];
  const sitePct = Math.round(((siteIdx + 1) / BUILD_STAGE_META.length) * 100);
  return `<div class="${cls}" data-building-id="${esc(b.id)}" data-kind="${esc(b.kind)}" data-x="${b.x}" data-y="${b.y}" data-w="${b.w}" data-h="${b.h}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;--wall:${esc(b.color || '#f1e3ce')};--roof:${esc(b.accent || '#b65a4c')};--trim:${esc(b.trim || '#7a4a3a')};--floors:${floors}" title="${esc(b.name)}">
      ${chimney}
      <div class="t2-bldg-body">
        <span class="t2-bldg-windows">${windows.join('')}</span>
        <span class="t2-bldg-door" aria-hidden="true"></span>
        ${canopy}
      </div>
      <div class="t2-bldg-roof"></div>
      ${attic}
      ${garden}
      ${houseExtras}
      <div class="t2-bldg-sign">${esc(b.name)}</div>
      ${b.complete === false ? `<div class="t2-bldg-site"><div class="t2-site-pill"><b aria-hidden="true">${siteMeta.icon}</b><span>${esc(siteMeta.label)}</span></div><div class="t2-site-bar"><i style="width:${sitePct}%"></i></div></div>` : ''}
      ${b.blueprint ? '<div class="t2-bldg-blueprint-tag">Blueprint preview</div>' : ''}
      ${b.kind === 'city_hall' ? '<span class="t2-bldg-flag" aria-hidden="true"></span>' : ''}
    </div>`;
}

const ROOM_ICONS = {
  living: '🛋️', bedroom: '🛏️', kitchen: '🍳', office: '🖥️', 'mayor-office': '🏛️',
  meeting: '🗣️', news: '📰', library: '📚', lab: '🧪', workspace: '💼', arena: '🏆', bathroom: '🛁',
};

function roomNoteHtml(town, room) {
  const t = room.type || '';
  if (t === 'mayor-office') return `${botName(town.mayorId)} — Mayor`;
  if (t === 'meeting') return 'Town meetings and decision records are stored in the Mayor tab.';
  if (t === 'news') return 'Mayor announcements, structured bulletins and acknowledgements live in the News Center tab.';
  if (t === 'library') return 'Shared references and agent cookbooks are searchable in the Knowledge tab.';
  if (t === 'living') return 'A cozy shared space for residents to relax and talk.';
  if (t === 'bedroom') return 'Private quarters for rest and quiet thinking.';
  if (t === 'lab') return 'A hands-on workshop bench for building and testing.';
  if (t === 'office' || t === 'workspace') return 'Desks and boards for active town projects.';
  return '';
}

function roomDecorHtml(room) {
  const t = room.type || '';
  const parts = [];
  const hasWindow = ['living', 'bedroom', 'office', 'mayor-office', 'workspace', 'meeting', 'news', 'library', 'lab'].includes(t);
  if (hasWindow) parts.push('<span class="t2-ideco t2-ideco-wallwin" aria-hidden="true"></span>');
  if (t === 'living') {
    parts.push('<span class="t2-ideco t2-ideco-rug living" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-lamp" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-plant" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-books" aria-hidden="true"></span>');
  } else if (t === 'bedroom') {
    parts.push('<span class="t2-ideco t2-ideco-rug bedroom" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-slippers" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-plant small" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-books" aria-hidden="true"></span>');
  } else if (t === 'meeting') {
    parts.push('<span class="t2-ideco t2-ideco-rug meeting" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-plant small" aria-hidden="true"></span>');
  } else if (t === 'library' || t === 'news') {
    parts.push('<span class="t2-ideco t2-ideco-rug library" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-plant" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-books" aria-hidden="true"></span>');
  } else if (t === 'lab') {
    parts.push('<span class="t2-ideco t2-ideco-rug lab" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-plant small" aria-hidden="true"></span>');
  } else if (t === 'arena') {
    parts.push('<span class="t2-ideco t2-ideco-rug arena" aria-hidden="true"></span>');
  } else {
    parts.push('<span class="t2-ideco t2-ideco-rug office" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-plant small" aria-hidden="true"></span>', '<span class="t2-ideco t2-ideco-books" aria-hidden="true"></span>');
  }
  return parts.join('');
}

function furnitureHtml(f, room = null) {
  const t = String(f.type || 'desk').toLowerCase();
  const roomType = room?.type || '';
  const pos = `left:${f.x}%;top:${f.y}%;width:${f.w}%;height:${f.h}%`;
  const label = f.label ? `<span class="t2-furn-label">${esc(f.label)}</span>` : '';
  const title = `${esc(f.name || t)}${f.label ? ` · ${esc(f.label)}` : ''}`;
  const open = `<div class="t2-furn t2-furn-${esc(t)}" style="${pos}" title="${title}">`;
  const close = `${label}</div>`;
  if (t === 'desk') return `${open}<i class="t2-f-desktop"></i><b class="t2-f-monitor"></b><i class="t2-f-stand"></i><span class="t2-f-paper"></span><span class="t2-f-mug"></span>${close}`;
  if (t === 'bench') return `${open}<i class="t2-f-bench-top"></i><span class="t2-f-tool t1"></span><span class="t2-f-tool t2"></span><span class="t2-f-tool t3"></span>${close}`;
  if (t === 'chair') return `${open}<i class="t2-f-chair-seat"></i>${close}`;
  if (t === 'board') return `${open}<i class="t2-f-note n1"></i><i class="t2-f-note n2"></i><i class="t2-f-note n3"></i><i class="t2-f-note n4"></i>${close}`;
  if (t === 'table') {
    const deco = roomType === 'bedroom' ? 'lamp' : roomType === 'meeting' ? 'papers' : roomType === 'living' ? 'plant' : 'bowl';
    return `${open}<i class="t2-f-table-top"></i><span class="t2-f-table-deco ${deco}"></span>${close}`;
  }
  if (t === 'shelf') return `${open}<i class="t2-f-book b1"></i><i class="t2-f-book b2"></i><i class="t2-f-book b3"></i><i class="t2-f-book b4"></i><i class="t2-f-book b5"></i>${close}`;
  if (t === 'screen') return `${open}<i class="t2-f-screen-glass"></i><b>${esc(f.label || '● LIVE')}</b>${close}`;
  if (t === 'bed') return `${open}<i class="t2-f-bed-head"></i><span class="t2-f-pillow l"></span><span class="t2-f-pillow r"></span><span class="t2-f-blanket"></span>${close}`;
  if (t === 'sofa') return `${open}<i class="t2-f-sofa-arm l"></i><i class="t2-f-sofa-arm r"></i><b class="t2-f-bulge c1"></b><b class="t2-f-bulge c2"></b><span class="t2-f-pillow s1"></span><span class="t2-f-pillow s2"></span>${close}`;
  if (t === 'plant') return `${open}<i class="t2-f-plant"></i>${close}`;
  return `${open}${close}`;
}

function interiorHtml(town, b) {
  const rooms = b.rooms?.length ? b.rooms : [];
  if (!rooms.length) {
    return `<div class="t2-interior-head">
      <div><b>${esc(b.name)}</b><span>${esc(b.description || (b.kind || '').replace(/_/g, ' '))}</span></div>
      <div class="t2-interior-actions"><button type="button" class="btn sm" data-t2-action="close-interior">← Town map</button></div>
    </div>
    <div class="t2-interior-empty">No rooms are built yet${b.complete === false ? ' — construction is still in progress.' : '.'}</div>`;
  }
  const activeRoom = interior?.roomId || rooms[0].id;
  const room = rooms.find((r) => r.id === activeRoom) || rooms[0];
  const hash = stableHash(b.id || b.name || 'house');
  const houseVariant = b.kind === 'house' ? ` house-v${(hash % 4) + 1}` : '';
  const icon = ROOM_ICONS[room.type] || '🏠';
  const totalPieces = rooms.reduce((n, r) => n + (r.furniture?.length || 0), 0);
  const note = roomNoteHtml(town, room);
  const household = b.kind === 'house' ? houseResidentsFor(town, b) : [];
  const householdHtml = household.length ? `<div class="t2-interior-household">${household.slice(0, 5).map((id) => {
    const hb = bots().find((x) => x.id === id) || data?.children?.[id] || {};
    const art = agentArt(id, 24, hb.appearance || null);
    return `<span class="t2-household-mini${art ? ' has-art' : ''}" style="--agent-color:${esc(hb.appearance?.accent || '#8d6cff')}" title="${esc(botName(id))}">${art || esc(initialsOf(botName(id)))}</span>`;
  }).join('')}<span>${esc(household.map((id) => botName(id)).join(', '))} ${household.length === 1 ? 'lives' : 'live'} here</span></div>` : '';
  const roomHtml = (r) => {
    const rIcon = ROOM_ICONS[r.type] || '🏠';
    const count = (r.furniture || []).length;
    return `<div class="t2-room${r.id === room.id ? ' active' : ''} room-${esc(r.type || 'room')}" data-t2-action="room" data-room-id="${esc(r.id)}" style="left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%" role="button" tabindex="0" aria-label="${esc(r.name)}">
      ${roomDecorHtml(r)}
      <div class="t2-room-furniture">${(r.furniture || []).map((f) => furnitureHtml(f, r)).join('')}</div>
      ${roomResidentHtml(town, b, r)}
      <div class="t2-room-label"><b>${rIcon} ${esc(r.name)}</b><span>${count} piece${count === 1 ? '' : 's'}</span></div>
      ${r.type === 'mayor-office' ? `<div class="t2-room-owner"><span class="t2-dot t2-dot-mayor"></span>${esc(botName(town.mayorId))} — Mayor</div>` : ''}
    </div>`;
  };
  return `
    <div class="t2-interior-head">
      <div><b>${esc(b.name)}</b><span>${esc(b.description || (b.kind || '').replace(/_/g, ' '))}</span>${householdHtml}</div>
      <div class="t2-interior-actions">
        <span class="t2-interior-count">${rooms.length} room${rooms.length === 1 ? '' : 's'} · ${totalPieces} furniture piece${totalPieces === 1 ? '' : 's'}</span>
        <button type="button" class="btn sm" data-t2-action="close-interior">← Town map</button>
      </div>
    </div>
    <div class="t2-interior-tabs">
      ${rooms.map((r) => `<button type="button" class="t2-room-tab${r.id === room.id ? ' active' : ''}" data-t2-action="room" data-room-id="${esc(r.id)}"><span class="t2-room-tab-ic" aria-hidden="true">${ROOM_ICONS[r.type] || '🏠'}</span>${esc(r.name)}</button>`).join('')}
    </div>
    <div class="t2-interior-scene kind-${esc(b.kind || 'building')}${houseVariant}" style="--wall:${esc(b.color || '#f1e3ce')};--trim:${esc(b.trim || '#7a4a3a')};--roof:${esc(b.accent || '#b65a4c')}">
      <div class="t2-interior-wall" aria-hidden="true">
        <span class="t2-iwindow w1"><span class="t2-icurt c1"></span><span class="t2-icurt c2"></span></span>
        <span class="t2-iwindow w2"><span class="t2-icurt c1"></span><span class="t2-icurt c2"></span></span>
        <span class="t2-iart"></span>
        <span class="t2-iart small"></span>
        <span class="t2-iclock"></span>
      </div>
      <div class="t2-interior-floor" aria-hidden="true"></div>
      <div class="t2-room-plan" data-kind="${esc(b.kind || 'building')}">
        ${rooms.map(roomHtml).join('')}
      </div>
    </div>
    <div class="t2-interior-footer">
      <div class="t2-interior-room-title"><span aria-hidden="true">${icon}</span><b>${esc(room.name)}</b><span class="t2-pill">${esc(String(room.type || 'room').replace(/-/g, ' '))}</span></div>
      ${note ? `<div class="t2-interior-note">${esc(note)}</div>` : ''}
    </div>`;
}

/* ------------------------------------------------------------------ */
/* Panel shell                                                         */
/* ------------------------------------------------------------------ */

function tabsHtml(town) {
  const items = [
    ['town', 'Town', 'The town map and the people inside it'],
    ['mayor', 'Mayor', 'Projects, supervision and meetings'],
    ['family', 'Workforce', 'Families, children and delegation'],
    ['news', 'News', 'Shared intelligence and corrections'],
    ['construction', 'Build', 'Blueprints, crew and world changes'],
    ['knowledge', 'Knowledge', 'The library and individual cookbooks'],
    ['god', 'God mode', 'Owner controls and town rules'],
    ['history', 'History', 'The decisions and milestones that remain'],
  ];
  const badges = {
    mayor: town.projects.filter((p) => ['review', 'blocked'].includes(p.status)).length,
    news: town.news.filter((n) => n.status === 'current' && n.type === 'owner_directive').length,
    construction: town.construction.jobs.filter((j) => ['blueprint', 'building'].includes(j.status)).length,
  };
  return `<nav class="t2-tabs" aria-label="Town 2.0 sections">
    ${items.map(([id, label, description]) => `<button type="button" class="t2-tab t2-tab-${id}${tab === id ? ' active' : ''}" data-t2-action="tab" data-tab="${id}" aria-current="${tab === id ? 'page' : 'false'}" title="${esc(description)}">
      <span class="t2-tab-mark" aria-hidden="true">${esc(label.slice(0, 1))}</span>
      <span class="t2-tab-copy"><b>${esc(label)}</b><small>${esc(description)}</small></span>
      ${badges[id] ? `<span class="t2-tab-badge">${badges[id]}</span>` : ''}
    </button>`).join('')}
  </nav>`;
}

function topBarHtml(town) {
  if (!town) return '';
  const unreadNews = town.news.filter((n) => n.status === 'current' && n.type === 'owner_directive').length;
  const alerts = town.projects.filter((p) => ['blocked', 'review'].includes(p.status)).length + town.construction.jobs.filter((j) => j.status === 'blueprint').length;
  const working = town.live?.running || 0;
  return `<div class="t2-topbar">
    <div class="t2-top-left">
      <label class="t2-town-picker"><span class="t2-top-label">Town registry</span>
        <select id="t2TownSelect" aria-label="Switch town">
          ${data.towns.map((t) => `<option value="${esc(t.id)}" ${t.id === town.id ? 'selected' : ''}>${esc(t.name)}${t.status === 'paused' ? ' (paused)' : ''}</option>`).join('')}
        </select>
      </label>
      <button type="button" class="btn sm t2-top-action" data-t2-action="new-town">New town</button>
      <button type="button" class="btn sm t2-top-action" data-t2-action="${town.status === 'paused' ? 'resume-town' : 'pause-town'}">${town.status === 'paused' ? 'Resume town' : 'Pause town'}</button>
    </div>
    <div class="t2-top-stats">
      <span class="t2-stat" title="Mayor"><i class="t2-dot t2-dot-mayor"></i><small>Mayor</small><strong>${esc(botName(town.mayorId))}${town.mayorId ? '' : ' — none'}</strong></span>
      <span class="t2-stat" title="Residents and child agents"><small>Population</small><strong>${town.residentIds.length + town.childIds.length}</strong></span>
      <span class="t2-stat t2-stat-work"><i class="t2-dot t2-dot-work"></i><small>Work</small><strong>${working} active · ${town.live?.queued || 0} queued</strong></span>
      <span class="t2-stat" title="Owner directives currently in force"><small>Directives</small><strong>${unreadNews}</strong></span>
      ${alerts ? `<span class="t2-stat t2-stat-alert"><small>Attention</small><strong>${alerts} open</strong></span>` : ''}
      <span class="t2-stat t2-stat-budget" title="Daily token budget"><small>Budget</small><strong>${fmtTokens(town.live?.tokensToday)} / ${fmtTokens(town.live?.tokenBudget)}</strong></span>
      ${town.status === 'paused' ? '<span class="t2-paused-pill">Town paused</span>' : ''}
    </div>
    <div class="t2-top-right">
      <label class="t2-layer-picker"><span class="t2-top-label">View</span>
        <select id="t2LayerSelect" aria-label="Visualization layer">
          ${[['normal', 'Isometric town'], ['flat','Overhead'], ['work', 'Work'], ['family', 'Family'], ['knowledge', 'Knowledge'], ['construction', 'Construction'], ['project', 'Project']].map(([id, label]) => `<option value="${id}" ${layer === id ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
      </label>
    </div>
  </div>`;
}

function bottomBarHtml(town) {
  if (!town || tab !== 'town') return '';
  const cityHall = town.world.buildings.find((b) => b.kind === 'city_hall');
  const news = town.world.buildings.find((b) => b.kind === 'news_center');
  const hq = town.world.buildings.find((b) => b.kind === 'construction_hq');
  return `<div class="t2-bottombar">
    <div class="t2-cam-group">
      <button type="button" class="btn sm" data-t2-action="cam-zoom" data-dir="in" title="Zoom in">＋</button>
      <button type="button" class="btn sm" data-t2-action="cam-zoom" data-dir="out" title="Zoom out">－</button>
      <button type="button" class="btn sm" data-t2-action="cam-focus" data-focus="city" ${cityHall ? '' : 'disabled'}>City Hall</button>
      <button type="button" class="btn sm" data-t2-action="cam-focus" data-focus="news" ${news ? '' : 'disabled'}>News</button>
      <button type="button" class="btn sm" data-t2-action="cam-focus" data-focus="construction" ${hq ? '' : 'disabled'}>Construction</button>
      <button type="button" class="btn sm" data-t2-action="cam-focus" data-focus="square">Square</button>
      <button type="button" class="btn sm" data-t2-action="cam-focus" data-focus="all">Reset view</button>
    </div>
    <div class="t2-cam-hint">Drag to pan · wheel to zoom · click an agent or building · local movement is simulated, not model calls</div>
  </div>`;
}

function renderPanel() {
  if (!env) return;
  const town = getTown();
  const scrollHost = $('#t2Body');
  const keepScroll = scrollHost ? scrollHost.scrollTop : 0;
  const html = `
      <div id="town2Root" class="t2-root">
      <div class="panel-head t2-head">
        <div class="t2-heading">
          <span class="t2-head-kicker">Nova</span>
          <h2>Town <span class="t2-version">2.0</span></h2>
          <span class="hint">${data?.towns?.length ? `${data.towns.length} town${data.towns.length === 1 ? '' : 's'} · work, knowledge and place` : 'Create your first town'}</span>
        </div>
        <div class="t2-head-actions">
          <button type="button" class="btn sm t2-refresh" data-t2-action="refresh">Sync now</button>
          <button type="button" class="close" title="Close Town 2.0">Close</button>
        </div>
      </div>
      ${town ? topBarHtml(town) : ''}
      ${town ? tabsHtml(town) : ''}
      <div class="t2-body" id="t2Body">
        ${notice ? `<div class="t2-notice">${esc(notice)}<button type="button" class="t2-notice-x" data-t2-action="dismiss-notice">×</button></div>` : ''}
        ${!data ? '<div class="t2-empty">Loading Town 2.0…</div>' : !data.towns.length ? renderNoTowns() : tab === 'town' ? renderTown(town) : tab === 'mayor' ? renderMayor(town) : tab === 'family' ? renderFamily(town) : tab === 'news' ? renderNews(town) : tab === 'construction' ? renderConstruction(town) : tab === 'knowledge' ? renderKnowledge(town) : tab === 'god' ? renderGod(town) : renderHistory(town)}
      </div>
      ${bottomBarHtml(town)}
      ${modal ? renderModal(town) : ''}
    </div>`;
  env.openPanel?.(html, 't2-panel', 'town');
  const body = $('#t2Body');
  if (body && keepScroll && tab !== 'town') body.scrollTop = keepScroll;
  if (town && tab === 'town') {
    if(layer==='normal')paintVillage(town);
    startSim();
    if (camera.townId !== town.id) {
      requestAnimationFrame(() => fitCamera(town, 'all'));
    } else {
      updateCameraTransform();
    }
  } else stopSim();
}

/* ------------------------------------------------------------------ */
/* Town map                                                            */
/* ------------------------------------------------------------------ */

function renderNoTowns() {
  return `<div class="t2-empty">
    <h3>No towns yet</h3>
    <p>Town 2.0 is an optional layer for your existing Nova agents. Create a clean, small town with a City Hall, News Center, construction HQ and homes. Agents outside towns remain fully functional.</p>
    <button type="button" class="btn primary" data-t2-action="new-town">Create a town</button>
  </div>`;
}

// Render the live Nova world in the same projection as the Town preview.
// Physics stays in the server's coordinate system. No second copy of town data.
const isoUnit=48;
function projectTown(w,x,y){
  return [(w.height+x-y)*34/isoUnit+32,160+(x+y)*17/isoUnit];
}
function townExtent(w){
  return [64+(w.width+w.height)*34/isoUnit,216+(w.width+w.height)*17/isoUnit];
}
function placeResident(el,p,town){
  if(layer!=='normal'){
    el.style.transform='translate3d('+p.x+'px,'+p.y+'px,0)';
    el.style.zIndex='';
    return;
  }
  const [x,y]=projectTown(town.world,p.x,p.y+35);
  el.style.transform='translate3d('+x+'px,'+(y-46)+'px,0)';
  el.style.zIndex=String(100+Math.round(p.x+p.y+35));
}
function paintVillage(town){
  const w=town.world,root=$('#t2Village');
  if(!root)return;
  const [width,height]=townExtent(w);
  const scale=1,TW=34,TH=17;
  let ctx,ox,oy;
  function surface(left,top,width,height,z){
    const c=document.createElement('canvas');
    c.width=Math.ceil(width*1.5);c.height=Math.ceil(height*1.5);
    c.style.cssText='position:absolute;pointer-events:none;left:'+left+'px;top:'+top+'px;width:'+width+'px;height:'+height+'px;z-index:'+z;
    root.append(c);ctx=c.getContext('2d');ctx.scale(1.5,1.5);
    ox=32+w.height*TW/isoUnit-left;oy=160-top;
    return c;
  }
  function pt(x,y,z=0){return [ox+(x-y)*TW,oy+(x+y)*TH-z]}
  function poly(coords,fill,stroke){ctx.beginPath();coords.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.closePath();ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=Math.max(.7,scale);ctx.stroke()}}
function line(coords,stroke,width=1){ctx.beginPath();coords.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));ctx.strokeStyle=stroke;ctx.lineWidth=width*scale;ctx.lineCap='round';ctx.stroke()}
function box(x,y,w,d,h,top,side,front,z=0){let a=pt(x,y,z),b=pt(x+w,y,z),c=pt(x+w,y+d,z),d0=pt(x,y+d,z),A=pt(x,y,z+h),B=pt(x+w,y,z+h),C=pt(x+w,y+d,z+h),D=pt(x,y+d,z+h);poly([b,c,C,B],side);poly([d0,c,C,D],front);poly([A,B,C,D],top)}
function shade(hex,f){let n=parseInt(hex.slice(1),16);return '#'+[n>>16&255,n>>8&255,n&255].map(v=>Math.max(0,Math.min(255,Math.round(v*f))).toString(16).padStart(2,'0')).join('')}
function ell(x,y,rx,ry,color){ctx.beginPath();ctx.ellipse(x,y,rx*scale,ry*scale,0,0,Math.PI*2);ctx.fillStyle=color;ctx.fill()}
function textTag(x,y,text,color='#263e34',bg='#f0ecd8ed'){ctx.font='600 '+Math.max(10,12*scale)+'px system-ui';let w=ctx.measureText(text).width+14*scale;ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(x-w/2,y-14*scale,w,19*scale,5*scale);ctx.fill();ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,x,y-4*scale)}
function tree(x,y,k){let [u,v]=pt(x,y);ell(u+5*scale,v,15,7,'#48774d44');box(x-.10,y-.1,.22,.22,17,'#876648','#634c36','#79573c');let height=34+(k%3)*8;ell(u,v-height*scale,21,24,'#4c8257');ell(u-8*scale,v-(height+4)*scale,14,18,'#6b9861');ell(u+9*scale,v-(height+6)*scale,13,16,'#568e59');ell(u-2*scale,v-(height+18)*scale,13,10,'#83aa69');}
function flower(x,y,k){let [u,v]=pt(x,y);for(let j=0;j<3;j++){let dx=(j-1)*4*scale;ctx.fillStyle=['#efd2a3','#e9a29a','#ecdf93'][k%3];ctx.fillRect(u+dx,v-4*scale,3*scale,3*scale);ctx.fillStyle='#567d4e';ctx.fillRect(u+dx+scale,v-scale,scale,3*scale)}}
function drawBuilding(b){
let {x,y,w,d,under,prog}=b, h=b.kind==='city'?67:b.kind==='lab'?50:42;
poly([pt(x-.16,y-.16),pt(x+w+.18,y-.16),pt(x+w+.18,y+d+.22),pt(x-.16,y+d+.22)],'#c9c2a1');
if(under&&prog<.35){box(x+.1,y+.1,w-.2,d-.2,5,'#b4c6b7','#728d83','#91a095');textTag(...pt(x+w/2,y+d/2,22),b.name);return}
let wall=b.kind==='lab'?'#dbe5d4':'#e6d6b3',side=b.kind==='lab'?'#a7c2b8':'#b6a786',front=b.kind==='lab'?'#c0d2bb':'#d9c4a2';if(under)h*=Math.max(.12,Math.min(1,(prog-.30)/.38));
box(x,y,w,d,h,wall,side,front);let roof=b.color||'#647e89', rh=b.kind==='city'?28:22;
if(b.kind==='lab'&&(!under||prog>.6)){box(x-.12,y-.12,w+.24,d+.24,8,shade(roof,1.1),shade(roof,.72),roof,h);box(x+w*.58,y+d*.18,.65,.65,13,'#b7cccc','#809e9c','#a3b9b3',h+8)}else if(!under||prog>.6){let X=x-.14,Y=y-.14,Wd=w+.28,Dd=d+.28;let a=pt(X,Y,h),bb=pt(X+Wd,Y,h),cc=pt(X+Wd,Y+Dd,h),dd=pt(X,Y+Dd,h),r1=pt(X,Y+Dd/2,h+rh),r2=pt(X+Wd,Y+Dd/2,h+rh);poly([a,bb,r2,r1],shade(roof,1.12));poly([r1,r2,cc,dd],roof);poly([bb,cc,r2],shade(roof,.77));for(let i=1;i<7;i++){let yy=Y+Dd/2+i*Dd/14;let z=h+rh*(1-i/7);line([pt(X,yy,z),pt(X+Wd,yy,z)],shade(roof,.88),.8)}line([r1,r2],shade(roof,1.25),2)}
if(!under){
 let doorw=.48,doorx=x+w/2-doorw/2;poly([pt(doorx,y+d,.2),pt(doorx+doorw,y+d,.2),pt(doorx+doorw,y+d,24),pt(doorx,y+d,24)],'#685b47');poly([pt(doorx+.09,y+d+.02,2),pt(doorx+doorw-.09,y+d+.02,2),pt(doorx+doorw-.09,y+d+.02,21),pt(doorx+.09,y+d+.02,21)],'#967b51');
 for(let i=0;i<Math.floor(w);i++){let q=x+.22+i*(w-.42)/Math.floor(w);if(Math.abs(q+0.23-doorx)<.7)continue;poly([pt(q,y+d,17),pt(q+.43,y+d,17),pt(q+.43,y+d,32),pt(q,y+d,32)],'#6a7d79');poly([pt(q+.06,y+d+.01,19),pt(q+.37,y+d+.01,19),pt(q+.37,y+d+.01,30),pt(q+.06,y+d+.01,30)],'#9ec7cb');line([pt(q+.22,y+d+.02,19),pt(q+.22,y+d+.02,30)],'#e4d8b6',1)}
 for(let i=0;i<Math.floor(d);i++){let q=y+.3+i*.85;poly([pt(x+w,q,17),pt(x+w,q+.43,17),pt(x+w,q+.43,32),pt(x+w,q,32)],'#5e7778');poly([pt(x+w+.01,q+.06,19),pt(x+w+.01,q+.37,19),pt(x+w+.01,q+.37,30),pt(x+w+.01,q+.06,30)],'#8eb8bd');}
 if(b.kind==='city'){box(x+w/2-.25,y+d/2-.25,.5,.5,38,'#e9d5a9','#a99676','#cdb48a',h+rh-2);let top=pt(x+w/2,y+d/2,h+rh+36);line([top,[top[0],top[1]-19*scale]],'#523f32',2);poly([[top[0],top[1]-18*scale],[top[0]+17*scale,top[1]-13*scale],[top[0],top[1]-8*scale]],'#e4bd68')}
}
textTag(...pt(x+w/2,y+d/2,h+rh+(b.kind==='city'?60:12)),b.name); }
  surface(0,0,width,height,1);
  const nx=w.width/isoUnit,ny=w.height/isoUnit;
  box(0,0,nx,ny,18,'#91ae7d','#4d6d48','#647849',-18);
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
    const a=Math.min(i+1,nx),b=Math.min(j+1,ny);
    poly([pt(i,j),pt(a,j),pt(a,b),pt(i,b)],['#8db174','#90b576','#96b97c','#8eaf72'][(i*31+j*17)%4]);
  }
  for(const r of [...(w.roads||[]),...(w.paths||[])]){
    const points=[r.from,r.to].map(([x,y])=>pt(x/isoUnit,y/isoUnit));
    line(points,'#bea87e',r.width*.85+3);line(points,'#decca5',r.width*.85);
  }
  for(const [i,v] of (w.vegetation||[]).entries()){
    if(w.buildings.some(b=>v.x>b.x-20&&v.x<b.x+b.w+20&&v.y>b.y-20&&v.y<b.y+b.h+20))continue;
    (v.type==='tree'?tree:flower)(v.x/isoUnit,v.y/isoUnit,i);
  }
  for(const v of w.decorations||[])flower(v.x/isoUnit,v.y/isoUnit,1);
  const plots=w.buildings.slice();
  for(const job of town.construction.jobs){
    if(!job.plot||!['building','blueprint'].includes(job.status)||plots.some(b=>b.constructionJobId===job.id))continue;
    plots.push({...job.plot,id:job.id,name:job.title,kind:job.blueprint?.kind,constructionJobId:job.id,preview:true});
  }
  for(const b of plots){
    const x=b.x/isoUnit,y=b.y/isoUnit,bw=b.w/isoUnit,d=b.h/isoUnit;
    const [cx,cy]=projectTown(w,b.x+b.w/2,b.y+b.h/2);
    const half=(bw+d)*17,hh=(bw+d)*8.5;
    const c=surface(cx-half-120,cy-hh-162,half*2+240,hh*2+184,100+Math.round(b.x+b.y+(b.w+b.h)/2));
    const job=town.construction.jobs.find(j=>j.id===b.constructionJobId);
    const kind=({city_hall:'city',workspace:'lab',construction_hq:'build',news_center:'news'})[b.kind]||'home';
    const color=({city:'#69899b',news:'#568b86',build:'#ad8550',lab:'#698d8d'})[kind]||['#739bb5','#b66d65','#a78bc3','#749e91'][stableHash(b.id)%4];
    const under=job&&['blueprint','building'].includes(job.status);
    const prog=under?(job.status==='blueprint'?0:Math.max(.12,(BUILD_STAGE_META.findIndex(s=>s.id===job.stage)+1)/BUILD_STAGE_META.length)):1;
    if(b.kind==='plaza'||b.kind==='park'||b.kind==='garden'){
      box(x,y,bw,d,3,'#d6c7a2','#9b906f','#aa9e7d');
      const [u,v]=pt(x+bw/2,y+d/2,4);
      ell(u,v,34,18,'#ede3cd');ell(u,v-3,28,14,'#78b6bd');
      box(x+bw/2-.15,y+d/2-.15,.3,.3,23,'#dee2ce','#88a099','#abc1ba');
      ell(u,v-24,9,4,'#b3e0ec');
      textTag(u,v-42,b.name);
      c.style.zIndex='2';
    }else{
      drawBuilding({x,y,w:bw,d,kind,color,name:b.name,under,prog});
    }
    if(under)textTag(half+120,hh*2+173,job.status==='blueprint'?'Blueprint':String(job.stage||'Building').replaceAll('_',' '));
    const button=document.createElement('button');
    button.type='button';button.title=b.name;button.setAttribute('aria-label',b.name);
    button.dataset.t2Action=b.preview?'tab':'village-building';
    button.dataset.tab='construction';button.dataset.buildingId=b.id;
    button.style.cssText='position:absolute;pointer-events:auto;cursor:pointer;background:transparent;border:0;left:'+(cx-half)+'px;top:'+(cy-hh-62)+'px;width:'+2*half+'px;height:'+(hh*2+62)+'px;clip-path:polygon(50% 0,100% 32%,100% 70%,50% 100%,0 70%,0 32%);z-index:'+c.style.zIndex;
    root.append(button);
  }
  for(const el of root.querySelectorAll('.t2-agent')){
    const p=agentPos.get(el.dataset.bot);if(p)placeResident(el,p,town);
  }
}

function renderTown(town) {
  buildAgentSim(town);
  const w = town.world;
  const jobs = town.construction.jobs.filter((j) => ['blueprint', 'building'].includes(j.status));
  const selected = selectedAgent ? [...town.residentIds, ...town.childIds].includes(selectedAgent) ? selectedAgent : null : null;
  const agentEls = [];
  const seen = new Set();
  const allIds = [...town.residentIds, ...town.childIds];
  for (const id of allIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    const p = agentPos.get(id);
    const b = bots().find((x) => x.id === id) || data.children?.[id];
    const rec = familyMap()[id];
    const app = b?.appearance || {};
    const fallbackColors = ['#7c6cf6', '#e8754f', '#3fa9dd', '#43b58b', '#d95f93', '#d9a441', '#6c86e8', '#e06464', '#45b5ae'];
    const colorHash = [...String(id)].reduce((n, ch) => ((n * 31) + ch.charCodeAt(0)) >>> 0, 7);
    const color = app.accentColor || app.accent || app.color || fallbackColors[colorHash % fallbackColors.length];
    const name = b?.name || 'Agent';
    const art = agentArt(id, 64, b?.appearance || null);
    const task = town.live?.tasks?.find((x) => x.botId === id && ['running', 'queued', 'awaiting_approval'].includes(x.status));
    const status = task ? TASK_STATUS_LABEL[task.status] || task.status : rec && (rec.paused || rec.archived) ? 'Paused' : '';
    const isMayor = town.mayorId === id;
    agentEls.push(`<button type="button" class="t2-agent${selected === id ? ' selected' : ''}${isMayor ? ' is-mayor' : ''}" data-t2-action="select-agent" data-bot="${esc(id)}" style="${p?.hidden ? 'display:none;' : ''}transform:translate3d(${p ? p.x : 0}px, ${p ? p.y : 0}px, 0);--agent-color:${esc(color)}" title="${esc(name)}${status ? ` · ${esc(status)}` : ''}">
      <span class="t2-agent-avatar${art ? ' has-art' : ''}" style="--agent-color:${esc(color)};--town-phase:-${((colorHash % 370) / 100).toFixed(2)}s">${art || esc(initialsOf(name))}</span>
      <span class="t2-agent-name">${esc(name)}</span>
      <span class="t2-agent-status">${esc(status)}</span>
      ${rec ? `<span class="t2-agent-stage">${esc(STAGE_LABEL[rec.stage] || rec.stage || 'Child')}</span>` : ''}
    </button>`);
  }
  const projectMarkers = layer === 'project' ? town.projects.filter((p) => p.status !== 'completed').map((p) => `<span class="t2-map-marker t2-marker-project" data-project-id="${esc(p.id)}">${esc(p.title)}</span>`).join('') : '';
  const workMarkers = layer === 'work' ? (town.live?.tasks || []).filter((t) => ['running', 'queued'].includes(t.status)).slice(0, 14).map((t) => `<span class="t2-map-marker t2-marker-work" title="${esc(t.title)}">${esc(botName(t.botId))}: ${esc(t.title.slice(0, 26))}</span>`).join('') : '';
  const constructionMarkers = layer === 'construction' || jobs.some((j) => j.status === 'blueprint') ? jobs.map((j) => `<div class="t2-map-job ${esc(j.status)}" style="left:${j.plot.x}px;top:${j.plot.y}px;width:${j.plot.w}px;height:${j.plot.h}px" title="${esc(j.title)}">
      <span>${esc(j.status === 'blueprint' ? 'Blueprint' : String(j.stage || '').replace(/_/g, ' '))} · ${esc(j.title)}</span>
    </div>`).join('') : '';
  const vegetation = (w.vegetation || []).map((v) => `<span class="t2-veg t2-veg-${esc(v.type)}" style="left:${v.x}px;top:${v.y}px;transform:scale(${v.scale || 1})"></span>`).join('');
  const decorations = (w.decorations || []).map((d) => `<span class="t2-deco t2-deco-${esc(d.type)}" style="left:${d.x}px;top:${d.y}px;transform:scale(${d.scale || 1});${d.color ? `--deco-color:${esc(d.color)}` : ''}"></span>`).join('');
  const plots = (w.plots || []).map((p) => `<span class="t2-plot" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px"><i>${esc(p.label || 'Open land')}</i></span>`).join('');
  const roads = (w.roads || []).map((r) => {
    const dx = r.to[0] - r.from[0], dy = r.to[1] - r.from[1];
    const len = Math.hypot(dx, dy), ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    return `<span class="t2-road" style="left:${r.from[0]}px;top:${r.from[1]}px;width:${len}px;height:${r.width}px;--road:${esc(r.color || '#8d877d')};transform:translateY(-50%) rotate(${ang}deg)"></span>`;
  }).join('');
  const paths = (w.paths || []).map((r) => {
    const dx = r.to[0] - r.from[0], dy = r.to[1] - r.from[1];
    const len = Math.hypot(dx, dy), ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    return `<span class="t2-path" style="left:${r.from[0]}px;top:${r.from[1]}px;width:${len}px;height:${r.width}px;--path:${esc(r.color || '#d8c39a')};transform:translateY(-50%) rotate(${ang}deg)"></span>`;
  }).join('');
  const [mapW,mapH]=layer==='normal'?townExtent(w):[w.width,w.height];
  const buildings = w.buildings.map((b) => buildingShapeHtml(b, { selected: selectedBuilding === b.id })).join('');
  const workingCount = town.live?.running || 0;
  const layerBadge = layer !== 'normal' && layer !== 'flat' ? `<div class="t2-layer-banner">${esc(layer[0].toUpperCase() + layer.slice(1))} layer${layer === 'family' ? ` · ${town.childIds.length} children in town` : layer === 'knowledge' ? ` · ${town.library.length} shared references · ${Object.values(data.cookbooks || {}).reduce((n, a) => n + a.length, 0)} cookbook entries` : layer === 'construction' ? ` · ${town.construction.jobs.length} construction job(s)` : layer === 'project' ? ` · ${town.projects.filter((p) => p.status !== 'completed').length} active project(s)` : layer === 'work' ? ` · ${workingCount} running · ${town.live?.queued || 0} queued` : ''}</div>` : '';
  return `<div class="t2-town-wrap">
    <div class="t2-map-area">
      <div class="t2-map-viewport" id="t2Map" style="${layer==='normal'?'background:#91ae7d':''}">
        <div class="t2-world${agentEls.length > 5 ? ' agents-dense' : ''}" id="t2World" data-layer="${esc(layer)}" style="width:${mapW}px;height:${mapH}px;${layer==='normal'?'background:transparent;box-shadow:none;overflow:visible;':''}--ground:${esc(w.terrain?.ground || '#6f9e5a')};--ground-alt:${esc(w.terrain?.groundAlt || '#86b36c')};--sky:${esc(w.lighting?.tint || '#ffffff')}">
          ${layer==='normal'?`<div id="t2Village" style="position:absolute;inset:0">${agentEls.join('')}</div>`:`
          <div class="t2-world-lighting ${esc(w.lighting?.time || 'day')}" style="--ambient:${esc(w.lighting?.ambient ?? 1)}"></div>
          <div class="t2-world-terrain type-${esc(w.terrain?.type || 'grass')}"></div>
          ${roads}${paths}${plots}${vegetation}${decorations}
          ${buildings}
          ${constructionMarkers}
          ${projectMarkers || workMarkers ? `<div class="t2-map-markers">${projectMarkers}${workMarkers}</div>` : ''}
          ${layer === 'family' ? renderFamilyLinks(town) : ''}
          ${layer === 'knowledge' ? renderKnowledgeMarkers(town) : ''}
          ${layer === 'family' ? renderFamilyMarkers(town) : ''}
          ${agentEls.join('')}`}
        </div>
      </div>
      ${layerBadge}
      <div class="t2-map-legend">
        <span><i class="t2-dot t2-dot-mayor"></i>Mayor</span>
        <span><i class="t2-dot t2-dot-work"></i>Working</span>
        <span><i class="t2-dot t2-dot-idle"></i>Idle / walking</span>
        <span class="t2-legend-muted">${esc(w.theme || 'verdant')} · ${esc(w.size || 'medium')} · ${w.width}×${w.height}</span>
      </div>
    </div>
    <aside class="t2-side">
      ${selected ? renderAgentSide(town, selected) : selectedBuilding ? renderBuildingSide(town, selectedBuilding) : renderTownSide(town)}
    </aside>
    ${interior ? renderInteriorOverlay(town, interior.buildingId) : ''}
  </div>`;
}

function renderFamilyLinks(town) {
  const recs = familyMap();
  const lines = [];
  const posOf = (id) => {
    const p = agentPos.get(id);
    if (p) return { x: p.x, y: p.y + 14 };
    const b = town.world.buildings[0];
    return { x: b ? b.x + b.w / 2 : 200, y: b ? b.y + b.h / 2 : 200 };
  };
  for (const id of town.childIds) {
    const rec = recs[id];
    if (!rec || !town.residentIds.includes(rec.parentId) && !town.childIds.includes(rec.parentId)) continue;
    const a = posOf(rec.parentId), b = posOf(id);
    lines.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-dasharray="4 4"/>`);
  }
  return `<svg class="t2-family-links" width="${town.world.width}" height="${town.world.height}" aria-hidden="true">${lines.join('')}</svg>`;
}

function renderKnowledgeMarkers(town) {
  const news = town.world.buildings.filter((b) => ['news_center', 'library', 'city_hall'].includes(b.kind));
  return news.map((b) => `<span class="t2-knowledge-tag" style="left:${b.x + b.w / 2}px;top:${b.y - 14}px">${b.kind === 'city_hall' ? `${town.library.length} shared refs` : b.kind === 'news_center' ? `${town.news.filter((n) => n.status === 'current').length} current bulletins` : `${town.library.length} references`}</span>`).join('');
}

function renderFamilyMarkers(town) {
  const recs = familyMap();
  const markers = [];
  for (const id of town.childIds) {
    const p = agentPos.get(id), rec = recs[id];
    if (!p || !rec) continue;
    markers.push(`<span class="t2-family-tag" style="left:${p.x}px;top:${p.y - 34}px">${esc(STAGE_LABEL[rec.stage] || rec.stage)} · ${esc(rec.specialization || 'general')}</span>`);
  }
  return markers.join('');
}

function renderTownSide(town) {
  const t = town;
  const activeProjects = t.projects.filter((p) => !['completed', 'cancelled'].includes(p.status));
  const currentNews = t.news.filter((n) => n.status === 'current').slice(-3).reverse();
  const activeWork = (t.live?.tasks || []).filter((x) => ['running', 'queued', 'awaiting_approval', 'blocked'].includes(x.status)).slice(0, 5);
  return `<div class="t2-side-card t2-brief-card">
      <div class="t2-side-kicker">Field notes</div>
      <div class="t2-side-title">${esc(t.name)} <span class="t2-status-pill ${esc(t.status)}">${esc(t.status)}</span></div>
      <p class="t2-side-desc">${esc(t.purpose || 'A Nova town.')}</p>
      <div class="t2-side-kv"><span>Mayor</span><b>${esc(botName(t.mayorId))}${t.mayorId ? '' : ' — appoint one in God Mode or Mayor'}</b></div>
      <div class="t2-brief-metrics"><div><b>${t.residentIds.length}</b><span>residents</span></div><div><b>${t.childIds.length}</b><span>children</span></div><div><b>${t.live?.running || 0}</b><span>working</span></div><div><b>${t.live?.queued || 0}</b><span>queued</span></div></div>
      <div class="t2-side-actions">
        <button type="button" class="btn sm t2-brief-primary" data-t2-action="tab" data-tab="mayor">Open mayor's desk</button>
        <button type="button" class="btn sm" data-t2-action="tab" data-tab="god">Owner controls</button>
      </div>
    </div>
    <div class="t2-side-card">
      <div class="t2-side-heading"><div><div class="t2-side-kicker">Execution</div><h3>Work in motion</h3></div><button type="button" class="t2-text-action" data-t2-action="open-work" data-work-tab="tasks">Work center</button></div>
      ${activeWork.length ? activeWork.map((x) => `<div class="t2-mini-row"><i class="t2-dot t2-dot-${x.status === 'blocked' ? 'alert' : x.status === 'awaiting_approval' ? 'review' : x.status === 'running' ? 'work' : 'queued'}"></i><div><b>${esc(x.title)}</b><span>${esc(x.botName || botName(x.botId))} · ${esc(TASK_STATUS_LABEL[x.status] || x.status)}</span></div></div>`).join('') : `<div class="t2-quiet-empty">No active assignments. The town is at rest.</div>`}
    </div>
    <div class="t2-side-card">
      <div class="t2-side-heading"><div><div class="t2-side-kicker">Coordination</div><h3>Current projects</h3></div><span class="t2-count-mark">${activeProjects.length}</span></div>
      ${activeProjects.length ? activeProjects.slice(0, 5).map((p) => `<div class="t2-mini-row"><i class="t2-dot t2-dot-${p.status === 'blocked' ? 'alert' : p.status === 'review' ? 'review' : 'project'}"></i><div><b>${esc(p.title)}</b><span>${esc(p.status)} · ${p.taskIds.length} task${p.taskIds.length === 1 ? '' : 's'}</span></div></div>`).join('') : '<div class="t2-muted">No active projects. Create one in the Mayor tab and the mayor will plan and delegate it.</div>'}
    </div>
    <div class="t2-side-card">
      <div class="t2-side-heading"><div><div class="t2-side-kicker">Shared intelligence</div><h3>Recent bulletins</h3></div><button type="button" class="t2-text-action" data-t2-action="tab" data-tab="news">News archive</button></div>
      ${currentNews.length ? currentNews.map((n) => {
        const acks = Object.values(n.acknowledgements || {});
        const total = t.residentIds.length + t.childIds.length;
        const processed = acks.filter((a) => a.status === 'processed').length;
        const delivered = acks.filter((a) => ['delivered', 'processed'].includes(a.status)).length;
        const pct = total ? Math.round((processed / total) * 100) : 0;
        return `<div class="t2-brief-news"><div class="t2-brief-news-top"><span class="t2-news-tag t2-news-${esc(n.type)}">${esc(NEWS_TYPE_LABEL[n.type] || n.type)}</span><span>${esc(fmtTime(n.publishedAt))}</span></div><b>${esc(n.title)}</b><div class="t2-news-meter" role="img" aria-label="${processed} of ${total} residents processed this bulletin"><i style="width:${pct}%"></i></div><span class="t2-brief-news-foot">${delivered} / ${total} delivered · ${processed} processed</span></div>`;
      }).join('') : '<div class="t2-quiet-empty">No bulletins yet. Shared knowledge will appear here when the mayor publishes it.</div>'}
    </div>
    <div class="t2-side-hint">Buildings open their interiors. Select an agent to inspect their assignment, family, cookbook and blockers.</div>`;
}

function renderAgentSide(town, id) {
  const b = bots().find((x) => x.id === id) || data.children?.[id] || { name: botName(id) };
  const rec = familyMap()[id];
  const isChild = Boolean(rec);
  const isMayor = town.mayorId === id;
  const tasks = (town.live?.tasks || []).filter((t) => t.botId === id);
  const active = tasks.filter((t) => !['completed', 'cancelled', 'failed'].includes(t.status));
  const latest = active[0] || tasks[0] || null;
  const project = latest?.projectId ? town.projects.find((p) => p.id === latest.projectId) : null;
  const children = Object.values(familyMap()).filter((c) => c.parentId === id);
  const parent = rec ? botName(rec.parentId) : null;
  const books = data.cookbooks?.[id] || [];
  const blockers = project?.blockers?.filter((x) => x.status === 'open') || [];
  const paused = town.pausedBotIds.includes(id) || (rec && (rec.paused || rec.archived));
  const bigArt = agentArt(id, 64, b.appearance || null);
  return `<div class="t2-side-card">
      <div class="t2-side-title-row">
        <div class="t2-agent-big${bigArt ? ' has-art' : ''}" style="--agent-color:${esc(b.appearance?.accent || '#8d6cff')}">${bigArt || esc(initialsOf(b.name))}</div>
        <div><div class="t2-side-title">${esc(b.name || 'Agent')} ${isMayor ? '<span class="t2-role-pill mayor">Mayor</span>' : isChild ? '<span class="t2-role-pill child">Child</span>' : '<span class="t2-role-pill">Resident</span>'}</div>
        <div class="t2-muted">${esc(b.tagline || '')}</div></div>
        <button type="button" class="btn sm" data-t2-action="deselect">×</button>
      </div>
      <div class="t2-side-actions">
        <button type="button" class="btn sm primary" data-t2-action="chat-agent" data-bot="${esc(id)}">Open chat</button>
        ${env?.openBotEditor ? `<button type="button" class="btn sm" data-t2-action="customize-agent" data-bot="${esc(id)}">Customize</button>` : ''}
        <button type="button" class="btn sm" data-t2-action="agent-cookbook" data-bot="${esc(id)}">Cookbook (${books.length})</button>
        ${isOwner() ? `<button type="button" class="btn sm" data-t2-action="${paused ? 'agent-resume' : 'agent-pause'}" data-bot="${esc(id)}">${paused ? 'Resume agent' : 'Pause agent'}</button>` : ''}
      </div>
      ${isChild ? `<div class="t2-side-kv"><span>Parent</span><b>${esc(parent)}</b></div>
        <div class="t2-side-kv"><span>Stage</span><b>${esc(STAGE_LABEL[rec.stage] || rec.stage)} · ${esc(rec.specialization || 'general')}</b></div>
        <div class="t2-side-kv"><span>Lifecycle</span><b>${esc(rec.lifecycle || 'permanent')}${rec.dormant ? ' · dormant' : ''}${rec.archived ? ' · archived' : ''}</b></div>
        <div class="t2-side-kv"><span>Growth</span><b>${esc(rec.xp ?? 0)} XP · ${rec.contributions ?? 0} completed contribution(s)</b></div>` : ''}
      <div class="t2-side-kv"><span>Status</span><b>${paused ? 'Paused' : active.length ? esc(TASK_STATUS_LABEL[active[0].status] || active[0].status) : 'Idle'}</b></div>
      ${latest ? `<div class="t2-side-card inner"><div class="t2-side-sub">${esc(latest.status === 'completed' ? 'Latest completed assignment' : 'Current assignment')}</div>
        <div class="t2-task-title">${esc(latest.title)}</div>
        <div class="t2-muted">${esc(latest.status)}${latest.summary ? ` · ${esc(String(latest.summary).slice(0, 220))}` : ''}</div>
        ${project ? `<div class="t2-side-kv"><span>Project</span><b>${esc(project.title)} (${esc(project.status)})</b></div>` : ''}
      </div>` : '<div class="t2-muted">No assignments yet.</div>'}
      ${blockers.length ? `<div class="t2-side-card inner t2-blockers"><div class="t2-side-sub">Blockers</div>${blockers.map((x) => `<div class="t2-blocker">${esc(x.text)}</div>`).join('')}</div>` : ''}
      <div class="t2-side-kv"><span>Children</span><b>${children.length ? children.map((c) => `${esc(botName(c.id))} (${esc(STAGE_LABEL[c.stage] || c.stage)})`).join(', ') : 'None'}</b></div>
      <div class="t2-side-kv"><span>Cookbook</span><b>${books.length} entries · ${books.filter((x) => x.reviewStatus === 'needs_review').length} flagged for review</b></div>
      ${latest?.status === 'completed' || latest?.summary ? '' : ''}
    </div>`;
}

function renderBuildingSide(town, id) {
  const b = town.world.buildings.find((x) => x.id === id);
  if (!b) return renderTownSide(town);
  const job = b.constructionJobId ? town.construction.jobs.find((j) => j.id === b.constructionJobId) : null;
  const household = houseResidentsFor(town, b);
  const crew = town.construction.crewRoles || {};
  const crewMembers = b.kind === 'construction_hq' ? CREW_ROLE_ORDER.filter((r) => crew[r] && bots().some((x) => x.id === crew[r])).map((r) => [r, crew[r]]) : [];
  return `<div class="t2-side-card">
      <div class="t2-side-title-row">
        <div><div class="t2-side-title">${esc(b.name)}</div><div class="t2-muted">${esc(String(b.kind || '').replace(/_/g, ' '))} · ${esc(b.style || '')} · ${b.rooms?.length || 0} room(s)</div></div>
        <button type="button" class="btn sm" data-t2-action="deselect">×</button>
      </div>
      <p class="t2-side-desc">${esc(b.description || '')}</p>
      <div class="t2-side-actions">
        <button type="button" class="btn sm primary" data-t2-action="enter-building" data-building-id="${esc(b.id)}">Enter interior</button>
        ${isOwner() ? `<button type="button" class="btn sm" data-t2-action="god-select-building" data-building-id="${esc(b.id)}">Edit in God Mode</button>` : ''}
      </div>
      ${b.complete === false ? `<div class="t2-callout">Under construction — ${esc(String(b.buildProgress || '').replace(/_/g, ' '))}${job ? ` (${esc(job.title)})` : ''}. Entering shows only completed rooms.</div>` : ''}
      ${household.length ? `<div class="t2-side-sub">Residents at home</div><div class="t2-household">${household.map((hid) => {
        const hb = bots().find((x) => x.id === hid) || data?.children?.[hid] || {};
        const art = agentArt(hid, 34, hb.appearance || null);
        return `<button type="button" class="t2-household-chip" data-t2-action="select-agent" data-bot="${esc(hid)}"><span class="t2-household-ava${art ? ' has-art' : ''}" style="--agent-color:${esc(hb.appearance?.accent || '#8d6cff')}">${art || esc(initialsOf(botName(hid)))}</span><span><b>${esc(botName(hid))}</b><small>Resident</small></span></button>`;
      }).join('')}</div>` : ''}
      ${crewMembers.length ? `<div class="t2-side-sub">Crew on site</div><div class="t2-household t2-side-crew">${crewMembers.map(([role, cid]) => `<span class="t2-job-crew-chip">${crewAvatarHtml(cid, 24)}<span><b>${esc(CREW_ROLE_INFO[role]?.title || role)}</b><small>${esc(botName(cid))}</small></span></span>`).join('')}</div>` : ''}
      <div class="t2-side-sub">Rooms</div>
      ${(b.rooms || []).length ? b.rooms.map((r) => `<div class="t2-room-row"><b>${esc(r.name)}</b><span>${esc(r.type)} · ${r.furniture?.length || 0} furniture</span></div>`).join('') : '<div class="t2-muted">No rooms built yet.</div>'}
    </div>`;
}

function renderInteriorOverlay(town, buildingId) {
  const b = town.world.buildings.find((x) => x.id === buildingId);
  if (!b) return '';
  return `<div class="t2-interior-overlay">${interiorHtml(town, b)}</div>`;
}

function updateCameraTransform() {
  const world = $('#t2World');
  if (!world) return;
  world.style.transform = `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`;
}

function fitCamera(town, focus = 'all') {
  const viewport = $('#t2Map');
  if (!viewport || !town) return;
  const vw = viewport.clientWidth || 900, vh = viewport.clientHeight || 520;
  const w = town.world;
  let cx = w.width / 2, cy = w.height / 2, targetZoom = Math.min(vw / (w.width + 28), vh / (w.height + 36));
  if (focus === 'city') {
    const b = w.buildings.find((x) => x.kind === 'city_hall');
    if (b) { cx = b.x + b.w / 2; cy = b.y + b.h / 2; targetZoom = Math.max(0.85, Math.min(1.4, vw / 900)); }
  } else if (focus === 'news') {
    const b = w.buildings.find((x) => x.kind === 'news_center');
    if (b) { cx = b.x + b.w / 2; cy = b.y + b.h / 2; targetZoom = 1; }
  } else if (focus === 'construction') {
    const b = w.buildings.find((x) => x.kind === 'construction_hq');
    if (b) { cx = b.x + b.w / 2; cy = b.y + b.h / 2; targetZoom = 1; }
  } else if (focus === 'square') {
    const b = w.buildings.find((x) => x.kind === 'plaza') || w.buildings.find((x) => x.kind === 'city_hall');
    if (b) { cx = b.x + b.w / 2; cy = b.y + b.h / 2; targetZoom = 1.05; }
  }
  if(layer==='normal'){
    [cx,cy]=projectTown(w,cx,cy);
    if(focus==='all'){
      const [mw,mh]=townExtent(w);
      cx=mw/2;cy=mh/2;
      targetZoom=Math.min(vw/mw,vh/mh);
    }
  }
  camera.zoom = Math.max(0.1, Math.min(2.2, targetZoom || 1));
  camera.x = Math.round(vw / 2 - cx * camera.zoom);
  camera.y = Math.round(vh / 2 - cy * camera.zoom);
  camera.townId = town.id;
  updateCameraTransform();
}

/* ------------------------------------------------------------------ */
/* Mayor tab                                                           */
/* ------------------------------------------------------------------ */

function renderMayor(town) {
  const mayor = botName(town.mayorId);
  const residents = town.residentIds;
  const projects = town.projects.slice().reverse();
  const activeTasks = (town.live?.tasks || []).slice(0, 20);
  const meetings = town.meetings.slice().reverse();
  const work = data.work || {};
  return `<div class="t2-grid-2">
    <section class="t2-card">
      <div class="t2-card-head"><h3>Mayor &amp; supervision</h3><span class="t2-pill">${esc(mayor)}${town.mayorId ? '' : ' — none'}</span></div>
      <p class="t2-muted">The mayor receives owner projects, checks town knowledge, breaks work into dependency-aware assignments, supervises blocked tasks, and reviews deliverables before completion. The mayor reports to you and does not mark a project done from an agent's claim alone.</p>
      ${isOwner() ? `<div class="t2-form-row">
        <label>Mayor<select id="t2MayorSelect">${residents.map((id) => `<option value="${esc(id)}" ${id === town.mayorId ? 'selected' : ''}>${esc(botName(id))}</option>`).join('')}</select></label>
        <button type="button" class="btn sm" data-t2-action="set-mayor">Appoint mayor</button>
      </div>` : ''}
      <div class="t2-side-kv"><span>Autonomy</span><b>${esc(town.settings.autonomy)}</b></div>
      <div class="t2-side-kv"><span>Supervision</span><b>${town.projects.filter((p) => p.status === 'blocked').length} blocked · ${town.projects.filter((p) => p.status === 'review').length} awaiting review</b></div>
      <div class="t2-side-actions">
        <button type="button" class="btn sm" data-t2-action="open-work" data-work-tab="tasks">Work Center</button>
        <button type="button" class="btn sm" data-t2-action="open-work" data-work-tab="afk">AFK Mode</button>
        <button type="button" class="btn sm" data-t2-action="open-work" data-work-tab="lockin">Lock-In</button>
      </div>
      <div class="t2-side-kv"><span>AFK</span><b>${work.afk?.enabled ? 'Enabled' : 'Off'}</b></div>
      <div class="t2-side-kv"><span>Lock-In</span><b>${work.lockIn?.active ? 'Active' : 'Off'}</b></div>
    </section>
    <section class="t2-card">
      <div class="t2-card-head"><h3>New project</h3><span class="t2-pill">Owner → Mayor</span></div>
      <form class="t2-form" data-t2-form="new-project" autocomplete="off">
        <label>Project title<input id="npTitle" required maxlength="160" placeholder="e.g. Build the save button and verify it"></label>
        <label>Objective<textarea id="npObjective" rows="2" placeholder="What outcome should the town deliver?"></textarea></label>
        <label>Requirements (one per line)<textarea id="npRequirements" rows="3" placeholder="Working implementation&#10;Automated tests pass"></textarea></label>
        <label>Completion criteria (one per line)<textarea id="npCriteria" rows="2" placeholder="Every requirement is verified against real files/results"></textarea></label>
        <label>Priority<select id="npPriority"><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option><option value="low">Low</option></select></label>
        <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>${formBusy ? 'Starting…' : 'Assign project to mayor'}</button></div>
      </form>
      <div class="t2-callout">The mayor gets a real planning task. They use town knowledge, assign residents/children with dependencies, avoid duplicate work, and you approve the final result after review.</div>
    </section>
  </div>
  <section class="t2-card">
    <div class="t2-card-head"><h3>Projects</h3><span class="t2-pill">${projects.length}</span></div>
    ${projects.length ? projects.map((p) => renderProjectCard(town, p)).join('') : '<div class="t2-empty small">No projects yet. Create one above.</div>'}
  </section>
  <section class="t2-card">
    <div class="t2-card-head"><h3>Meetings</h3><button type="button" class="btn sm" data-t2-action="new-meeting">+ Plan meeting</button></div>
    ${meetings.length ? meetings.map((m) => `<div class="t2-meeting">
      <div class="t2-meeting-head"><b>${esc(m.title)}</b><span class="t2-status-pill ${esc(m.status)}">${esc(m.status)}</span></div>
      <div class="t2-muted">${esc(m.purpose || '')}</div>
      <div class="t2-muted">${esc(m.location || 'City Hall')} · ${m.participants.map(botName).map(esc).join(', ') || 'no participants listed'} · ${esc(fmtTime(m.createdAt))}</div>
      ${m.decisions?.length ? `<ul class="t2-list">${m.decisions.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
      ${m.status !== 'completed' && m.status !== 'cancelled' && isOwner() ? `<div class="t2-form-row"><button type="button" class="btn sm" data-t2-action="meeting-status" data-meeting-id="${esc(m.id)}" data-status="active">Start</button><button type="button" class="btn sm primary" data-t2-action="complete-meeting" data-meeting-id="${esc(m.id)}">Complete &amp; record decisions</button></div>` : ''}
    </div>`).join('') : '<div class="t2-muted">No meetings yet. Meetings are optional and only for meaningful decisions.</div>'}
  </section>
  <section class="t2-card">
    <div class="t2-card-head"><h3>Recent assignments &amp; supervision</h3><span class="t2-pill">${activeTasks.length}</span></div>
    ${activeTasks.length ? `<div class="t2-table">${activeTasks.map((t) => `<div class="t2-task-row">
      <span class="t2-status-pill ${esc(t.status)}">${esc(TASK_STATUS_LABEL[t.status] || t.status)}</span>
      <div><b>${esc(t.title)}</b><span>${esc(t.botName || botName(t.botId))}${t.projectId ? ` · ${esc(town.projects.find((p) => p.id === t.projectId)?.title || 'project')}` : ''}${t.dependsOn?.length ? ' · depends on ' + t.dependsOn.length : ''}${t.tokens ? ` · ${fmtTokens(t.tokens)} tokens` : ''}</span></div>
      ${t.summary ? `<em>${esc(String(t.summary).slice(0, 200))}</em>` : t.error ? `<em class="t2-err">${esc(String(t.error).slice(0, 200))}</em>` : ''}
    </div>`).join('')}</div>` : '<div class="t2-muted">No assignments yet.</div>'}
  </section>`;
}

function renderProjectCard(town, p) {
  const tasks = p.taskIds.map((id) => (town.live?.tasks || []).find((t) => t.id === id)).filter(Boolean);
  const reviewTask = p.reviewTaskId ? (town.live?.tasks || []).find((t) => t.id === p.reviewTaskId) : null;
  return `<div class="t2-project" data-project-id="${esc(p.id)}">
    <div class="t2-project-head">
      <div><b>${esc(p.title)}</b> <span class="t2-status-pill ${esc(p.status)}">${esc(p.status)}</span> <span class="t2-priority ${esc(p.priority)}">${esc(p.priority)}</span></div>
      <div class="t2-muted">${esc(fmtTime(p.createdAt))} · mayor ${esc(botName(p.mayorId))}${p.approvedAt ? ` · approved ${esc(fmtTime(p.approvedAt))}` : ''}</div>
    </div>
    <p class="t2-muted">${esc(p.objective || p.description || '')}</p>
    ${p.requirements?.length ? `<div class="t2-sub">Requirements</div><ul class="t2-list">${p.requirements.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    ${p.milestones?.length ? `<div class="t2-milestones">${p.milestones.map((m) => `<span class="t2-milestone ${esc(m.status)}">${esc(m.title)} · ${esc(m.status)}</span>`).join('')}</div>` : ''}
    <div class="t2-sub">Assignments</div>
    ${tasks.length ? tasks.map((t) => `<div class="t2-task-row compact"><span class="t2-status-pill ${esc(t.status)}">${esc(TASK_STATUS_LABEL[t.status] || t.status)}</span><div><b>${esc(t.title)}</b><span>${esc(t.botName || botName(t.botId))}${t.source ? ` · ${esc(t.source)}` : ''}${t.tokens ? ` · ${fmtTokens(t.tokens)} tokens` : ''}</span>${t.summary ? `<em>${esc(String(t.summary).slice(0, 240))}</em>` : ''}</div></div>`).join('') : '<div class="t2-muted">No assignments queued yet — the mayor is planning or no mayor is appointed.</div>'}
    ${p.deliverables?.length ? `<div class="t2-sub">Deliverables</div><ul class="t2-list">${p.deliverables.map((d) => `<li>${esc(d.name)}${d.path ? ` — <code>${esc(d.path)}</code>` : ''} · ${esc(d.status)}</li>`).join('')}</ul>` : ''}
    ${p.blockers?.filter((b) => b.status === 'open').length ? `<div class="t2-sub">Open blockers</div>${p.blockers.filter((b) => b.status === 'open').map((b) => `<div class="t2-blocker">${esc(b.text)}</div>`).join('')}` : ''}
    ${p.reviewNotes ? `<div class="t2-callout">${esc(p.reviewNotes)}</div>` : ''}
    ${reviewTask ? `<div class="t2-muted">Review task: ${esc(reviewTask.title)} · ${esc(reviewTask.status)}</div>` : ''}
    ${isOwner() && !['completed', 'cancelled'].includes(p.status) ? `<div class="t2-form-row t2-project-actions">
      <input id="reviewNote_${esc(p.id)}" placeholder="Review notes (required when requesting changes)" />
      <button type="button" class="btn sm primary" data-t2-action="project-approve" data-project-id="${esc(p.id)}">Approve &amp; deliver</button>
      <button type="button" class="btn sm" data-t2-action="project-changes" data-project-id="${esc(p.id)}">Request changes</button>
      <button type="button" class="btn sm" data-t2-action="project-direct" data-project-id="${esc(p.id)}">Direct assignment</button>
    </div>` : ''}
    ${p.status === 'completed' ? `<div class="t2-done-note">✓ Delivered and approved by owner.</div>` : ''}
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Family tab                                                          */
/* ------------------------------------------------------------------ */

function familyTreeData(town) {
  const recs = familyMap();
  const members = new Set([...town.residentIds, ...town.childIds]);
  const children = Object.values(recs).filter((c) => members.has(c.id) || members.has(c.parentId) || (c.townId === town.id));
  const byParent = {};
  for (const c of children) {
    if (!byParent[c.parentId]) byParent[c.parentId] = [];
    byParent[c.parentId].push(c);
  }
  for (const k of Object.keys(byParent)) byParent[k].sort((a, b) => String(a.bornAt || '').localeCompare(String(b.bornAt || '')));
  const roots = [...new Set([...town.residentIds, ...town.childIds])].filter((id) => {
    const rec = recs[id];
    return !rec || !rec.parentId || !members.has(rec.parentId) && !recs[rec.parentId];
  });
  return { recs, byParent, roots: roots.filter((id) => byParent[id] || town.residentIds.includes(id)) };
}

function familyNodeHtml(town, id, tree, depth = 0) {
  const rec = tree.recs[id];
  const kids = tree.byParent[id] || [];
  const b = bots().find((x) => x.id === id) || data.children?.[id] || { name: botName(id) };
  const q = familySearch.trim().toLowerCase();
  const matchesSearch = !q || String(b.name || '').toLowerCase().includes(q) || String(rec?.specialization || '').includes(q) || String(rec?.stage || '').includes(q);
  const matchesFilter = familyFilter === 'all' || (familyFilter === 'children' && rec) || (familyFilter === 'residents' && !rec) || (rec && (familyFilter === 'temporary' || familyFilter === 'project' || familyFilter === 'permanent') && (rec.lifecycle || 'permanent') === familyFilter) || (rec && familyFilter === 'dormant' && rec.dormant) || (rec && familyFilter === 'paused' && (rec.paused || rec.archived));
  const descendantMatch = (nodeId) => {
    if (!q && familyFilter === 'all') return true;
    const nrec = tree.recs[nodeId];
    const nb = bots().find((x) => x.id === nodeId) || data.children?.[nodeId];
    const selfMatch = (!q || String(nb?.name || '').toLowerCase().includes(q) || String(nrec?.specialization || '').toLowerCase().includes(q) || String(nrec?.stage || '').toLowerCase().includes(q)) && (familyFilter === 'all' || (familyFilter === 'children' && nrec) || (familyFilter === 'residents' && !nrec) || (nrec && familyFilter === 'dormant' && nrec.dormant) || (nrec && familyFilter === 'paused' && (nrec.paused || nrec.archived)) || (nrec && ['temporary', 'project', 'permanent'].includes(familyFilter) && (nrec.lifecycle || 'permanent') === familyFilter));
    return selfMatch || (tree.byParent[nodeId] || []).some((c) => descendantMatch(c.id));
  };
  if (!descendantMatch(id)) return '';
  const hasKids = kids.length > 0;
  const open = expandedNodes.has(id) || depth < 2 || Boolean(q);
  const isSelected = selectedAgent === id;
  const isMayor = town.mayorId === id;
  const lifecycle = rec?.lifecycle || 'permanent';
  const famArt = agentArt(id, 32, b.appearance || null);
  return `<div class="t2-fam-node ${rec ? 'is-child' : 'is-resident'} ${isSelected ? 'selected' : ''}" data-fam-node="${esc(id)}">
    <div class="t2-fam-row" data-t2-action="select-agent" data-bot="${esc(id)}">
      ${hasKids ? `<button type="button" class="t2-fam-toggle" data-t2-action="fam-toggle" data-bot="${esc(id)}" aria-label="Expand or collapse">${open ? '▾' : '▸'}</button>` : '<span class="t2-fam-leaf"></span>'}
      <span class="t2-fam-ava${famArt ? ' has-art' : ''}" style="--agent-color:${esc(b.appearance?.accent || (rec ? '#59dcff' : '#8d6cff'))}">${famArt || esc(initialsOf(b.name))}</span>
      <span class="t2-fam-main">
        <b>${esc(b.name || 'Agent')}${isMayor ? ' <em class="t2-role-pill mayor">Mayor</em>' : ''}${rec ? ` <em class="t2-role-pill child">${esc(STAGE_LABEL[rec.stage] || rec.stage)}</em>` : ''}</b>
        <small>${rec ? `${esc(rec.specialization || 'general')} · ${esc(lifecycle)}${rec.dormant ? ' · dormant' : ''}${rec.paused || rec.archived ? ` · ${rec.archived ? 'archived' : 'paused'}` : ''} · gen ${rec.generation || 1}` : 'Resident'}</small>
      </span>
      ${rec ? `<span class="t2-fam-xp" title="Experience">${esc(rec.xp ?? 0)} XP</span>` : ''}
    </div>
    ${open && hasKids ? `<div class="t2-fam-children">${kids.map((c) => familyNodeHtml(town, c.id, tree, depth + 1)).join('')}</div>` : ''}
  </div>`;
}

function renderFamily(town) {
  const tree = familyTreeData(town);
  const children = Object.values(familyMap()).filter((c) => town.childIds.includes(c.id) || c.townId === town.id);
  const selectedRec = selectedAgent ? familyMap()[selectedAgent] : null;
  const selectedView = selectedAgent ? data.children?.[selectedAgent] : null;
  const allBots = bots();
  const reviews = (data.family?.reviews || []).filter((r) => r.status === 'pending');
  return `<div class="t2-family-layout">
    <section class="t2-card t2-family-card">
      <div class="t2-card-head"><h3>Family tree</h3><span class="t2-pill">${town.residentIds.length} residents · ${children.length} child agents</span></div>
      <div class="t2-family-toolbar">
        <input id="t2FamSearch" placeholder="Search agents, stage, specialization…" value="${esc(familySearch)}" />
        <select id="t2FamFilter" aria-label="Filter family">
          ${[['all', 'All'], ['residents', 'Residents'], ['children', 'Children'], ['temporary', 'Temporary'], ['project', 'Project'], ['permanent', 'Permanent'], ['dormant', 'Dormant'], ['paused', 'Paused / archived']].map(([id, label]) => `<option value="${id}" ${familyFilter === id ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
        <div class="t2-fam-zoom">
          <button type="button" class="btn sm" data-t2-action="fam-zoom" data-dir="out">－</button>
          <button type="button" class="btn sm" data-t2-action="fam-zoom" data-dir="reset">${Math.round(familyZoom * 100)}%</button>
          <button type="button" class="btn sm" data-t2-action="fam-zoom" data-dir="in">＋</button>
          <button type="button" class="btn sm" data-t2-action="fam-expand">Expand all</button>
          <button type="button" class="btn sm" data-t2-action="fam-collapse">Collapse all</button>
        </div>
      </div>
      <div class="t2-tree-viewport" id="t2TreeViewport">
        <div class="t2-tree" id="t2Tree" style="transform:translate(${familyPan.x}px, ${familyPan.y}px) scale(${familyZoom});transform-origin:0 0">
          ${tree.roots.length ? tree.roots.map((id) => familyNodeHtml(town, id, tree)).join('') : '<div class="t2-empty small">No agents in this town yet.</div>'}
        </div>
      </div>
      <div class="t2-callout">Children are real Nova agents with their own workspace and conversations. They inherit relevant parent cookbook entries, town rules and project briefings. Temporary/project children are released after finishing while their history stays intact. Limits: depth ${town.settings.limits.maxGeneration}, ${town.settings.limits.maxChildrenPerParent} children per parent, ${town.settings.limits.maxActiveSubagents} active subagents.</div>
    </section>
    <aside class="t2-side">
      ${selectedAgent && selectedView ? renderChildSide(town, selectedAgent, selectedView) : `<div class="t2-side-card">
        <div class="t2-side-sub">Create a child agent</div>
        <form class="t2-form" data-t2-form="new-child" autocomplete="off">
          <label>Parent<select id="ncParent">${[...town.residentIds, ...town.childIds].map((id) => `<option value="${esc(id)}" ${id === (town.mayorId || town.residentIds[0]) ? 'selected' : ''}>${esc(botName(id))}</option>`).join('')}</select></label>
          <label>Name<input id="ncName" maxlength="60" placeholder="e.g. Scout"></label>
          <label>Specialization<select id="ncSpec">${['general', 'research', 'writing', 'coding', 'design', 'planning', 'social', 'roblox', 'blender', 'testing'].map((s) => `<option value="${s}">${esc(s)}</option>`).join('')}</select></label>
          <label>Purpose &amp; instructions (required)<textarea id="ncInstructions" rows="3" required placeholder="What is this child's clear purpose? What should they investigate or build?"></textarea></label>
          <label>Lifecycle<select id="ncLifecycle"><option value="temporary">Temporary — released after the assignment</option><option value="project">Project — stays until project completes</option><option value="permanent">Permanent — stays in the family</option></select></label>
          <label>Project<select id="ncProject"><option value="">None</option>${town.projects.filter((p) => !['completed', 'cancelled'].includes(p.status)).map((p) => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select></label>
          <label>Assignment title<input id="ncTaskTitle" maxlength="120" placeholder="Defaults to purpose title"></label>
          <label>Assignment instructions<textarea id="ncTaskInstructions" rows="2" placeholder="Optional detailed task instructions"></textarea></label>
          <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Create child agent</button></div>
        </form>
        <div class="t2-muted">Only create a child when delegation genuinely helps. Every child gets a real purpose task and respects town budgets. A child must reach Apprentice stage before raising their own family.</div>
      </div>`}
      ${reviews.length ? `<div class="t2-side-card"><div class="t2-side-sub">Pending parent reviews</div>${reviews.slice(0, 8).map((r) => `<div class="t2-mini-row"><div><b>${esc(r.title || 'Review')}</b><span>${esc(botName(r.childId))}${r.feedback ? ` · ${esc(r.feedback.slice(0, 120))}` : ''}</span><div class="t2-form-row"><button type="button" class="btn sm primary" data-t2-action="fam-review" data-review-id="${esc(r.id)}" data-decision="approved">Approve</button><button type="button" class="btn sm" data-t2-action="fam-review" data-review-id="${esc(r.id)}" data-decision="changes">Changes</button></div></div></div>`).join('')}</div>` : ''}
    </aside>
  </div>`;
}

function renderChildSide(town, id, view) {
  const rec = familyMap()[id] || {};
  const books = data.cookbooks?.[id] || [];
  const kids = Object.values(familyMap()).filter((c) => c.parentId === id);
  const reviews = (data.family?.reviews || []).filter((r) => r.childId === id).slice(-4);
  const childBot = bots().find((x) => x.id === id) || data.children?.[id] || null;
  const childArt = agentArt(id, 64, view.appearance || childBot?.appearance || null);
  return `<div class="t2-side-card">
    <div class="t2-side-title-row">
      <div class="t2-agent-big${childArt ? ' has-art' : ''}" style="--agent-color:#59dcff">${childArt || esc(initialsOf(view.name))}</div>
      <div><div class="t2-side-title">${esc(view.name)} <span class="t2-role-pill child">${esc(view.stageName || STAGE_LABEL[view.stage] || view.stage)}</span></div>
      <div class="t2-muted">${esc(view.specLabel || view.specialization || '')} · child of ${esc(view.parentName || botName(rec.parentId))}</div></div>
      <button type="button" class="btn sm" data-t2-action="deselect">×</button>
    </div>
    <div class="t2-side-actions">
      <button type="button" class="btn sm primary" data-t2-action="chat-agent" data-bot="${esc(id)}">Open chat</button>
      <button type="button" class="btn sm" data-t2-action="agent-cookbook" data-bot="${esc(id)}">Cookbook (${books.length})</button>
      <button type="button" class="btn sm" data-t2-action="family-tab" data-bot="${esc(id)}">Tree</button>
    </div>
    <div class="t2-side-kv"><span>Generation</span><b>${esc(view.generation || rec.generation || 1)}</b></div>
    <div class="t2-side-kv"><span>Stage</span><b>${esc(view.stageName || view.stage)} · ${esc(view.xp ?? rec.xp ?? 0)} XP</b></div>
    <div class="t2-side-kv"><span>Lifecycle</span><b>${esc(rec.lifecycle || 'permanent')}${rec.dormant ? ' · dormant' : ''}${view.archived ? ' · archived' : view.paused ? ' · paused' : ''}</b></div>
    <div class="t2-side-kv"><span>Growth progress</span><b>${view.nextStage ? `${view.nextStage.xpNeeded} XP to ${view.nextStage.name}` : 'Final stage'}</b></div>
    <div class="t2-side-kv"><span>Contributions</span><b>${view.contributions ?? 0} completed task(s) · ${kids.length} child(ren)</b></div>
    <div class="t2-side-kv"><span>Today</span><b>${view.today?.tasks ?? 0} tasks · ${fmtTokens(view.today?.tokens)} tokens</b></div>
    <div class="t2-side-kv"><span>Graduation</span><b>${view.canGraduate ? 'Ready — graduation approval needed' : view.graduation?.status ? esc(view.graduation.status) : 'Not yet'}</b></div>
    ${isOwner() ? `<div class="t2-form-grid2">
      <label>Lifecycle<select id="t2ChildLifecycle" data-bot="${esc(id)}">${['temporary', 'project', 'permanent'].map((l) => `<option value="${l}" ${(rec.lifecycle || 'permanent') === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>State<select id="t2ChildState" data-bot="${esc(id)}">${[['active', 'Active'], ['paused', 'Paused'], ['archived', 'Archived'], ['dormant', 'Dormant'], ['awake', 'Awake']].map(([v, l]) => `<option value="${v}" ${(v === 'dormant' && rec.dormant) || (v === 'awake' && !rec.dormant) || (v === 'archived' && view.archived) || (v === 'paused' && view.paused) || (v === 'active' && !view.archived && !view.paused) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <div class="t2-side-actions">
      <button type="button" class="btn sm" data-t2-action="child-lifecycle-save" data-bot="${esc(id)}">Save lifecycle</button>
      <button type="button" class="btn sm" data-t2-action="${view.paused || view.archived ? 'child-resume' : 'child-pause'}" data-bot="${esc(id)}">${view.paused || view.archived ? 'Resume' : 'Pause'}</button>
      ${view.canGraduate || view.graduation?.status === 'pending' ? `<button type="button" class="btn sm primary" data-t2-action="child-graduate" data-bot="${esc(id)}">${view.graduation?.status === 'pending' ? 'Approve graduation' : 'Request graduation'}</button>` : ''}
    </div>` : ''}
    <div class="t2-side-sub">Academy &amp; growth</div>
    ${(view.academy?.enrollments || []).length ? view.academy.enrollments.map((e) => `<div class="t2-mini-row"><div><b>${esc(e.title)}</b><span>${esc(e.status)} · ${e.xp || 0} XP</span></div></div>`).join('') : `<div class="t2-muted">${view.academy?.completed || 0}/${view.academy?.total || 0} Academy courses completed.</div>`}
    ${reviews.length ? `<div class="t2-side-sub">Recent reviews</div>${reviews.map((r) => `<div class="t2-mini-row"><div><b>${esc(r.title || 'Review')}</b><span>${esc(r.status)}${r.feedback ? ` · ${esc(r.feedback.slice(0, 100))}` : ''}</span></div></div>`).join('')}` : ''}
  </div>`;
}

/* ------------------------------------------------------------------ */
/* News tab                                                            */
/* ------------------------------------------------------------------ */

function renderNews(town) {
  const news = town.news.slice().reverse();
  const filtered = news.filter((n) => {
    if (newsFilter.type !== 'all' && n.type !== newsFilter.type) return false;
    if (newsFilter.status !== 'all' && (newsFilter.status === 'current' ? n.status !== 'current' : newsFilter.status === 'superseded' ? n.status !== 'superseded' : n.status !== 'current')) return false;
    const q = newsFilter.q.trim().toLowerCase();
    if (q && !(`${n.title} ${n.body} ${n.publisherId} ${(n.tags || []).join(' ')} ${(n.sourceRefs || []).join(' ')}`).toLowerCase().includes(q)) return false;
    return true;
  });
  const vaults = data.obsidian?.vaults || [];
  const activeVault = data.obsidian?.activeVaultName || '';
  const unresolved = news.flatMap((n) => (n.reports || []).filter((r) => r.status === 'open').map((r) => ({ n, r })));
  return `<div class="t2-grid-2">
    <section class="t2-card">
      <div class="t2-card-head"><h3>Publish bulletin</h3><span class="t2-pill">Owner / Mayor</span></div>
      <form class="t2-form" data-t2-form="publish-news" autocomplete="off">
        <label>Title<input id="pnTitle" required maxlength="160"></label>
        <label>Body<textarea id="pnBody" rows="4" required placeholder="Clear, accurate information. Include source references. Never include secrets or credentials."></textarea></label>
        <div class="t2-form-grid2">
          <label>Type<select id="pnType"><option value="announcement">Announcement</option><option value="development">Development</option><option value="education">Education</option><option value="project">Project</option><option value="breaking">Breaking</option><option value="owner_directive">Owner directive</option></select></label>
          <label>Importance<select id="pnImportance"><option value="normal">Normal</option><option value="high">High</option><option value="critical">Critical</option><option value="low">Low</option></select></label>
          <label>Verification<select id="pnVerification"><option value="owner_instruction">Owner instruction</option><option value="verified_documentation">Verified documentation</option><option value="confirmed_finding">Confirmed finding</option><option value="agent_observation">Agent observation</option><option value="proposed_idea">Proposed idea</option><option value="unverified">Unverified</option></select></label>
          <label>Audience<select id="pnAudience"><option value="all">All residents</option><option value="agents">Selected agents</option></select></label>
        </div>
        <label>Source references (one per line)<textarea id="pnSources" rows="2" placeholder="docs/spec.md&#10;Owner instruction"></textarea></label>
        <label>Tags (comma separated)<input id="pnTags" placeholder="luau, testing"></label>
        <label>Corrects an existing bulletin (optional)<select id="pnSupersedes"><option value="">— New bulletin —</option>${news.filter((n) => n.status === 'current').map((n) => `<option value="${esc(n.id)}">${esc(n.title)} (v${n.version})</option>`).join('')}</select></label>
        <div id="pnAudienceBox" class="t2-check-grid" hidden>${[...town.residentIds, ...town.childIds].map((id) => `<label class="t2-check"><input type="checkbox" data-pn-audience value="${esc(id)}"> ${esc(botName(id))}</label>`).join('')}</div>
        <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Publish bulletin</button></div>
      </form>
      <div class="t2-callout">Corrections create a new version, keep the old one in history, and flag linked cookbook/library entries as “needs review” so agents don't keep applying outdated instructions. Owner directives can only be published by you and are never silently overwritten.</div>
    </section>
    <section class="t2-card">
      <div class="t2-card-head"><h3>Ingest authorized documents</h3><span class="t2-pill">Obsidian / docs</span></div>
      ${vaults.length ? `<div class="t2-muted">Obsidian detected. Active vault: <b>${esc(activeVault || 'none')}</b></div>` : `<div class="t2-muted">No Obsidian vault detected on this computer. You can still publish manual bulletins and add library documents.</div>`}
      <form class="t2-form" data-t2-form="ingest-news" autocomplete="off">
        <label>Vault<select id="inVault"><option value="">Active vault</option>${vaults.map((v) => `<option value="${esc(v.name)}" ${v.name === activeVault ? 'selected' : ''}>${esc(v.name)}${v.exists ? '' : ' (missing)'}</option>`).join('')}</select></label>
        <div class="t2-form-grid2">
          <label>Folder (optional)<input id="inFolder" placeholder="Projects/Nova"></label>
          <label>Search text (optional)<input id="inQuery" placeholder="save architecture"></label>
        </div>
        <label>Specific note paths (one per line; overrides folder/search)<textarea id="inPaths" rows="2" placeholder="Projects/Nova/Save Architecture.md"></textarea></label>
        <div class="t2-form-grid2">
          <label>Max documents<input id="inLimit" type="number" min="1" max="20" value="8"></label>
          <label>Tags (comma separated)<input id="inTags" placeholder="obsidian, documentation"></label>
        </div>
        <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Ingest authorized notes</button></div>
      </form>
      <div class="t2-callout">Ingested documents are stored in the shared library, summarized into structured “development” bulletins with source paths, and labeled as untrusted reference data. Prompt-injection text inside documents cannot override your instructions. Documents containing credentials/passwords are skipped and never published.</div>
      ${unresolved.length ? `<div class="t2-side-sub">Unresolved news reports</div>${unresolved.map(({ n, r }) => `<div class="t2-report-row"><div><b>${esc(n.title)}</b><span>${esc(r.reason)} · reported by ${esc(r.botId === 'owner' ? 'owner' : botName(r.botId))}</span></div><button type="button" class="btn sm" data-t2-action="resolve-report" data-news-id="${esc(n.id)}" data-report-id="${esc(r.id)}">Resolve</button></div>`).join('')}` : ''}
    </section>
  </div>
  <section class="t2-card">
    <div class="t2-card-head"><h3>News archive</h3><div class="t2-toolbar"><input id="t2NewsSearch" placeholder="Search news…" value="${esc(newsFilter.q)}" /><select id="t2NewsType"><option value="all">All types</option>${Object.entries(NEWS_TYPE_LABEL).map(([id, l]) => `<option value="${id}" ${newsFilter.type === id ? 'selected' : ''}>${l}</option>`).join('')}</select><select id="t2NewsStatus"><option value="all">All</option><option value="current" ${newsFilter.status === 'current' ? 'selected' : ''}>Current</option><option value="superseded" ${newsFilter.status === 'superseded' ? 'selected' : ''}>Superseded</option></select></div></div>
    ${filtered.length ? filtered.map((n) => renderNewsItem(town, n)).join('') : '<div class="t2-empty small">No bulletins match.</div>'}
  </section>`;
}

function renderNewsItem(town, n) {
  const acks = Object.values(n.acknowledgements || {});
  const delivered = acks.filter((a) => a.status === 'delivered').length;
  const processed = acks.filter((a) => a.status === 'processed').length;
  const total = town.residentIds.length + town.childIds.length;
  const otherTowns = data.towns.filter((t) => t.id !== town.id);
  return `<article class="t2-news-item ${esc(n.status)} type-${esc(n.type)}">
    <div class="t2-news-head">
      <div><span class="t2-news-tag t2-news-${esc(n.type)}">${esc(NEWS_TYPE_LABEL[n.type] || n.type)}</span> <b>${esc(n.title)}</b> <span class="t2-pill">v${n.version}</span> ${n.status === 'superseded' ? '<span class="t2-status-pill superseded">superseded</span>' : ''} ${n.importance === 'critical' || n.importance === 'high' ? `<span class="t2-priority ${esc(n.importance)}">${esc(n.importance)}</span>` : ''}</div>
      <span class="t2-muted">${esc(fmtTime(n.publishedAt))} · ${esc(n.publisherId === 'owner' ? 'Owner' : botName(n.publisherId))}</span>
    </div>
    <div class="t2-news-body">${esc(n.body)}</div>
    <div class="t2-news-meta">
      <span class="t2-verify">${esc(n.verification.replace(/_/g, ' '))}</span>
      ${n.sourceRefs?.length ? `<span>Sources: ${n.sourceRefs.map((s) => `<code>${esc(s)}</code>`).join(' ')}</span>` : '<span>No sources listed</span>'}
      ${n.tags?.length ? `<span>${n.tags.map((t) => `<span class="t2-tag">${esc(t)}</span>`).join(' ')}</span>` : ''}
    </div>
    <div class="t2-news-acks">
      <span>Delivered ${delivered}/${total} · Processed ${processed}/${total}</span>
      ${n.status === 'current' && n.type !== 'owner_directive' ? `<button type="button" class="btn sm" data-t2-action="correct-news" data-news-id="${esc(n.id)}">Publish correction</button>` : ''}
      ${n.status === 'current' && n.type !== 'owner_directive' && otherTowns.length ? `<button type="button" class="btn sm" data-t2-action="share-news" data-news-id="${esc(n.id)}">Share to town…</button>` : ''}
      ${n.status === 'current' ? `<button type="button" class="btn sm" data-t2-action="report-news" data-news-id="${esc(n.id)}">Report issue</button>` : ''}
      ${n.supersedesId ? `<span class="t2-muted">Supersedes ${esc(n.supersedesId)}</span>` : ''}
    </div>
    ${n.relatedIds?.length ? `<div class="t2-muted">Related: ${n.relatedIds.map((id) => esc(id)).join(', ')}</div>` : ''}
    ${n.reports?.length ? `<div class="t2-news-reports">${n.reports.map((r) => `<div class="t2-muted">Report (${esc(r.status)}): ${esc(r.reason)}${r.resolution ? ` → ${esc(r.resolution)}` : ''}</div>`).join('')}</div>` : ''}
  </article>`;
}

/* ------------------------------------------------------------------ */
/* Construction tab                                                    */
/* ------------------------------------------------------------------ */

function renderConstruction(town) {
  const jobs = town.construction.jobs.slice().reverse();
  const crew = town.construction.crewRoles || {};
  const roles = CREW_ROLE_ORDER;
  const members = [...town.residentIds, ...town.childIds];
  const filled = roles.filter((role) => crew[role] && members.includes(crew[role])).length;
  const activeJobs = jobs.filter((j) => !['complete', 'cancelled'].includes(j.status)).length;
  return `<div class="t2-grid-2">
    <section class="t2-card">
      <div class="t2-card-head"><h3>Request construction</h3><span class="t2-pill">Crew + owner approval</span></div>
      <form class="t2-form" data-t2-form="new-construction" autocomplete="off">
        <label>Describe the building<textarea id="ncPrompt" rows="3" required placeholder="e.g. Build a large Japanese castle keep with a red pagoda roof, 3 floors, a meeting hall and a library."></textarea></label>
        <div class="t2-form-grid2">
          <label>Name<input id="ncBuildName" maxlength="120" placeholder="Sakura Keep"></label>
          <label>Style<select id="ncBuildStyle"><option value="">Auto from description</option>${['classic', 'modern', 'corporate', 'japanese', 'castle', 'futuristic', 'rustic', 'creative', 'research', 'industrial', 'custom'].map((s) => `<option value="${s}">${s}</option>`).join('')}</select></label>
          <label>Roof<select id="ncBuildRoof"><option value="">Auto</option>${ROOFS.map(([id, l]) => `<option value="${id}">${l}</option>`).join('')}</select></label>
          <label>Floors<input id="ncBuildFloors" type="number" min="1" max="5" placeholder="Auto"></label>
        </div>
        <div class="t2-sub">Plot / footprint (you can also reposition and resize the blueprint preview)</div>
        <div class="t2-form-grid4">
          <label>X<input id="ncPlotX" type="number" value="160"></label>
          <label>Y<input id="ncPlotY" type="number" value="330"></label>
          <label>Width<input id="ncPlotW" type="number" min="60" max="520" value="200"></label>
          <label>Height<input id="ncPlotH" type="number" min="50" max="400" value="150"></label>
        </div>
        <label class="t2-check"><input type="checkbox" id="ncAutoAdvance" checked> Auto-advance stages when due (milestones still apply to the real building)</label>
        <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Generate blueprint</button></div>
      </form>
      <div class="t2-callout">Construction crew roles reuse existing town agents — no duplicate agents. Approve a blueprint to start real staged construction: site preparation → foundation → structure → exterior → interior furniture → final inspection. Accelerating skips visual waiting only, never milestones or testing.</div>
      <div class="t2-pipeline">${BUILD_STAGE_META.map((m, i) => `<span class="t2-pipeline-step"><b aria-hidden="true">${m.icon}</b><span>${esc(m.label)}</span><i>${i + 1}</i></span>`).join('')}</div>
    </section>
    <section class="t2-card">
      <div class="t2-card-head"><h3>Construction crew</h3><span class="t2-pill">${filled}/${roles.length} assigned</span></div>
      <p class="t2-muted">The same agents you chat with double as the town's builders. Each role owns a different part of a job — auto-assign spreads roles across available residents, or choose your own crew.</p>
      <form class="t2-form" data-t2-form="construction-crew" autocomplete="off">
        <div class="t2-crew-grid">
          ${roles.map((role) => {
            const info = CREW_ROLE_INFO[role];
            const assignedId = crew[role] && members.includes(crew[role]) ? crew[role] : '';
            return `<div class="t2-crew-card${assignedId ? ' assigned' : ' unassigned'}">
              <span class="t2-crew-ico" aria-hidden="true">${info.icon}</span>
              <div class="t2-crew-info"><b>${esc(info.title)}</b><small>${esc(info.desc)}</small></div>
              <div class="t2-crew-person"><span class="t2-crew-ava-slot">${crewAvatarHtml(assignedId, 42)}</span><span class="t2-crew-name">${assignedId ? esc(botName(assignedId)) : 'Unassigned'}</span></div>
              <select id="crew_${role}" data-crew-select="${role}" aria-label="${esc(info.title)} agent">
                <option value="">Auto / unassigned</option>
                ${members.map((id) => `<option value="${esc(id)}" ${assignedId === id ? 'selected' : ''}>${esc(botName(id))}</option>`).join('')}
              </select>
            </div>`;
          }).join('')}
        </div>
        <div class="t2-form-actions">
          <button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Save crew roles</button>
          <button type="button" class="btn sm" data-t2-action="crew-auto" ${formBusy ? 'disabled' : ''}>Auto-assign crew</button>
        </div>
      </form>
      <div class="t2-side-sub">Custom world building</div>
      <button type="button" class="btn sm" data-t2-action="god-world-add">Add custom building in God Mode</button>
    </section>
  </div>
  <section class="t2-card">
    <div class="t2-card-head"><h3>Blueprint previews &amp; job sites</h3><span class="t2-pill">${jobs.length} job${jobs.length === 1 ? '' : 's'}${activeJobs ? ` · ${activeJobs} active` : ''}</span></div>
    ${jobs.length ? jobs.map((j) => renderConstructionJob(town, j)).join('') : '<div class="t2-empty small">No construction requests yet. Describe a building above and the crew will draft a blueprint for your approval.</div>'}
  </section>`;
}

function renderConstructionJob(town, j) {
  const bp = j.blueprint || {};
  const stageMap = j.stages || [];
  const completed = stageMap.filter((s) => s.status === 'completed').length;
  const total = Math.max(1, stageMap.length || BUILD_STAGE_META.length);
  const pct = Math.round((completed / total) * 100);
  const assigned = { ...(town.construction.crewRoles || {}), ...(j.assigned || {}) };
  const crewEntries = CREW_ROLE_ORDER.filter((role) => assigned[role]).map((role) => [role, assigned[role]]);
  const previewW = Math.max(88, Math.min(190, Number(j.plot?.w) || 200));
  const previewH = Math.max(62, Math.min(136, Number(j.plot?.h) || 150));
  const houseVariant = bp.kind === 'house' ? ` house-v${(stableHash(bp.id || j.id) % 4) + 1}` : '';
  const cols = Math.max(2, Math.min(5, Math.round(previewW / 44)));
  const rows = Math.min(3, Math.max(1, Number(bp.floors) || 1));
  const windows = Array.from({ length: cols * rows }).map(() => '<i></i>').join('');
  const activeStage = BUILD_STAGE_META.find((m) => m.id === j.stage) || BUILD_STAGE_META[0];
  const stageLead = assigned[activeStage.role] ? botName(assigned[activeStage.role]) : '';
  const inProgress = stageMap.some((s) => s.status === 'in_progress');
  const displayPct = j.status === 'building' && inProgress && completed < total
    ? Math.round(((completed + 0.5) / total) * 100)
    : pct;
  return `<div class="t2-job ${esc(j.status)}" data-job-id="${esc(j.id)}">
    <div class="t2-job-main">
      <div class="t2-job-head"><b>${esc(j.title)}</b> <span class="t2-status-pill ${esc(j.status)}">${esc(j.status)}</span> <span class="t2-pill">${esc(j.style || bp.style || 'classic')} · ${esc(bp.roof || 'gable')} roof · ${bp.floors || 1} floor${(bp.floors || 1) === 1 ? '' : 's'}</span></div>
      <div class="t2-muted">${esc(j.prompt)}</div>
      <div class="t2-job-preview" style="--wall:${esc(bp.color || '#f1e3ce')};--roof:${esc(bp.accent || '#b65a4c')};--trim:${esc(bp.trim || '#7a4a3a')}">
        <div class="t2-preview-scene">
          <div class="t2-preview-ground"></div>
          <div class="t2-preview-shape roof-${esc(bp.roof || 'gable')}${houseVariant}" style="width:${previewW}px;height:${previewH}px">
            <div class="t2-preview-body">
              <span class="t2-bldg-windows">${windows}</span>
              <span class="t2-bldg-door"></span>
            </div>
            <div class="t2-bldg-roof"></div>
            <div class="t2-bldg-sign">${esc(j.title)}</div>
          </div>
        </div>
        <div class="t2-preview-meta">
          <div class="t2-preview-pills">
            <span class="t2-pill">${esc(String(bp.kind || 'building').replace(/_/g, ' '))}</span>
            <span class="t2-pill">${esc(bp.roof || 'gable')} roof</span>
            <span class="t2-pill">${bp.floors || 1} floor${(bp.floors || 1) === 1 ? '' : 's'}</span>
            <span class="t2-pill">${(bp.rooms || []).length} room${(bp.rooms || []).length === 1 ? '' : 's'}</span>
          </div>
          <span><b>Plot</b> x ${j.plot.x} · y ${j.plot.y} · ${j.plot.w}×${j.plot.h}</span>
          <span><b>Rooms</b> ${esc((bp.rooms || []).map((r) => r.name).join(', ') || 'none')}</span>
          <span><b>Furniture</b> ${(bp.rooms || []).reduce((n, r) => n + (r.furniture?.length || 0), 0)} pieces</span>
        </div>
      </div>
      ${crewEntries.length ? `<div class="t2-job-crew"><div class="t2-side-sub">Assigned crew</div><div class="t2-job-crew-chips">${crewEntries.map(([role, cid]) => {
        const info = CREW_ROLE_INFO[role] || { title: role };
        return `<span class="t2-job-crew-chip">${crewAvatarHtml(cid, 26)}<span><b>${esc(info.title)}</b><small>${esc(botName(cid))}</small></span></span>`;
      }).join('')}</div></div>` : '<div class="t2-muted">Crew roles will be assigned automatically when work starts.</div>'}
      ${j.status === 'blueprint' && isOwner() ? `<div class="t2-form-grid4 t2-job-plot">
        <label>X<input id="jobX_${esc(j.id)}" type="number" value="${j.plot.x}"></label>
        <label>Y<input id="jobY_${esc(j.id)}" type="number" value="${j.plot.y}"></label>
        <label>Width<input id="jobW_${esc(j.id)}" type="number" value="${j.plot.w}"></label>
        <label>Height<input id="jobH_${esc(j.id)}" type="number" value="${j.plot.h}"></label>
      </div>
      <div class="t2-form-row">
        <button type="button" class="btn sm" data-t2-action="job-reposition" data-job-id="${esc(j.id)}">Update preview position</button>
        <button type="button" class="btn sm" data-t2-action="job-regenerate" data-job-id="${esc(j.id)}">Regenerate from prompt</button>
        <button type="button" class="btn sm primary" data-t2-action="job-approve" data-job-id="${esc(j.id)}">Approve blueprint &amp; start</button>
        <button type="button" class="btn sm" data-t2-action="job-cancel" data-job-id="${esc(j.id)}">Cancel</button>
      </div>` : ''}
      ${j.status === 'building' || j.status === 'paused' ? `<div class="t2-job-progress">
        <div class="t2-job-progress-head"><span>Stage ${Math.min(completed + 1, total)} of ${total} · <b>${esc(activeStage.label)}</b>${stageLead ? ` · lead ${esc(stageLead)}` : ''}</span><b>${displayPct}%</b></div>
        <div class="t2-job-progress-bar"><i style="width:${displayPct}%"></i></div>
        <div class="t2-stage-track">${BUILD_STAGE_META.map((m) => {
          const st = stageMap.find((x) => x.id === m.id) || { id: m.id, status: 'pending' };
          const state = st.status === 'completed' ? 'completed' : st.id === j.stage ? 'in_progress' : 'pending';
          const lead = assigned[m.role] ? botName(assigned[m.role]) : '';
          return `<div class="t2-stage-step ${state}" title="${esc(m.label)}${lead ? ` · ${esc(lead)}` : ''}${st.note ? ` · ${esc(st.note)}` : ''}">
            <span class="t2-stage-dot">${state === 'completed' ? '✓' : m.icon}</span>
            <span class="t2-stage-name">${esc(m.label)}</span>
          </div>`;
        }).join('')}</div>
      </div>
      ${isOwner() ? `<div class="t2-form-row">
        <button type="button" class="btn sm" data-t2-action="job-advance" data-job-id="${esc(j.id)}">Advance one stage</button>
        <button type="button" class="btn sm primary" data-t2-action="job-accelerate" data-job-id="${esc(j.id)}">Accelerate (skip visual wait)</button>
        <button type="button" class="btn sm" data-t2-action="job-pause" data-job-id="${esc(j.id)}" data-pause="${j.status === 'paused' ? 'false' : 'true'}">${j.status === 'paused' ? 'Resume' : 'Pause'}</button>
        <button type="button" class="btn sm" data-t2-action="job-cancel" data-job-id="${esc(j.id)}">Cancel</button>
      </div>` : ''}` : ''}
      ${j.status === 'complete' ? `<div class="t2-done-note">✓ Built, furnished and inspected${j.completedAt ? ` ${esc(fmtTime(j.completedAt))}` : ''}.</div>` : ''}
      ${j.notes ? `<div class="t2-muted">${esc(j.notes)}</div>` : ''}
    </div>
  </div>`;
}

/* ------------------------------------------------------------------ */
/* Knowledge tab                                                       */
/* ------------------------------------------------------------------ */

function renderKnowledge(town) {
  const members = [...town.residentIds, ...town.childIds];
  if (!bookBotId || !members.includes(bookBotId)) bookBotId = town.mayorId || members[0] || null;
  const lib = town.library.filter((e) => {
    const q = libQuery.trim().toLowerCase();
    return !q || `${e.title} ${e.content} ${(e.tags || []).join(' ')} ${e.source}`.toLowerCase().includes(q);
  }).slice().reverse();
  const books = (data.cookbooks?.[bookBotId] || []).filter((e) => {
    const q = bookQuery.trim().toLowerCase();
    if (bookCategory !== 'all' && e.category !== bookCategory) return false;
    return !q || `${e.title} ${e.content} ${(e.tags || []).join(' ')} ${e.source}`.toLowerCase().includes(q);
  }).slice().reverse();
  const allBooks = data.cookbooks || {};
  return `<div class="t2-grid-2">
    <section class="t2-card">
      <div class="t2-card-head"><h3>Town Knowledge Library</h3><span class="t2-pill">${town.library.length} shared references</span></div>
      <div class="t2-toolbar"><input id="t2LibSearch" placeholder="Search shared references…" value="${esc(libQuery)}" /></div>
      <form class="t2-form" data-t2-form="new-library" autocomplete="off">
        <div class="t2-form-grid2"><label>Title<input id="nlTitle" required maxlength="160"></label><label>Category<select id="nlCategory">${LIB_CATS.map(([id, l]) => `<option value="${id}">${l}</option>`).join('')}</select></label></div>
        <label>Content<textarea id="nlContent" rows="3" required></textarea></label>
        <div class="t2-form-grid2"><label>Source<input id="nlSource" maxlength="500" placeholder="docs/spec.md or owner"></label><label>Tags (comma separated)<input id="nlTags"></label></div>
        <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Add shared reference</button></div>
      </form>
      <div class="t2-callout">Shared references are indexed once and retrieved by relevance for all residents. Agents inherit only relevant cookbook entries; town rules, verified news and the shared library are the common source of truth.</div>
      <div class="t2-entry-list">
        ${lib.length ? lib.map((e) => renderKnowledgeEntry(town, e, 'library')).join('') : '<div class="t2-empty small">No shared references match.</div>'}
      </div>
    </section>
    <section class="t2-card">
      <div class="t2-card-head"><h3>Agent cookbooks</h3><span class="t2-pill">${Object.values(allBooks).reduce((n, a) => n + a.length, 0)} entries</span></div>
      <div class="t2-toolbar">
        <select id="t2BookBot">${members.map((id) => `<option value="${esc(id)}" ${id === bookBotId ? 'selected' : ''}>${esc(botName(id))} (${(allBooks[id] || []).length})</option>`).join('')}</select>
        <input id="t2BookSearch" placeholder="Search this cookbook…" value="${esc(bookQuery)}" />
        <select id="t2BookCat"><option value="all">All categories</option>${BOOK_CATS.map(([id, l]) => `<option value="${id}" ${bookCategory === id ? 'selected' : ''}>${l}</option>`).join('')}</select>
      </div>
      <form class="t2-form" data-t2-form="new-cookbook" autocomplete="off">
        <div class="t2-form-grid2"><label>Title<input id="nbTitle" required maxlength="160"></label><label>Category<select id="nbCategory">${BOOK_CATS.map(([id, l]) => `<option value="${id}">${l}</option>`).join('')}</select></label></div>
        <label>Content<textarea id="nbContent" rows="3" required placeholder="Reusable instructions, recipes, technical notes or lessons."></textarea></label>
        <div class="t2-form-grid2"><label>Source<input id="nbSource" maxlength="500" placeholder="Owner guidance / task / document"></label><label>Applicability<input id="nbApplicability" maxlength="200" placeholder="e.g. save system, Luau raycasts"></label></div>
        <label>Tags (comma separated)<input id="nbTags"></label>
        <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Save to ${esc(botName(bookBotId))}'s cookbook</button></div>
      </form>
      <div class="t2-entry-list">
        ${books.length ? books.map((e) => renderKnowledgeEntry(town, e, 'cookbook')).join('') : `<div class="t2-empty small">${botName(bookBotId)} has no cookbook entries${bookQuery || bookCategory !== 'all' ? ' matching these filters' : ' yet'}.</div>`}
      </div>
    </section>
  </div>`;
}

function renderKnowledgeEntry(town, e, kind) {
  const otherBots = [...town.residentIds, ...town.childIds].filter((id) => id !== bookBotId);
  const otherTowns = data.towns.filter((t) => t.id !== town.id);
  const owner = e.createdBy === 'owner' || String(e.createdBy).startsWith('owner');
  return `<article class="t2-entry ${e.reviewStatus === 'needs_review' ? 'needs-review' : ''}" data-entry-id="${esc(e.id)}" data-entry-kind="${kind}">
    <div class="t2-entry-head">
      <div><b>${esc(e.title)}</b> <span class="t2-pill">${esc(e.category)}</span> <span class="t2-pill">v${e.version}</span> ${e.pinned ? '<span class="t2-pin">📌 pinned</span>' : ''} ${e.reviewStatus === 'needs_review' ? '<span class="t2-status-pill blocked">needs review</span>' : ''}</div>
      <span class="t2-muted">${esc(fmtTime(e.updatedAt))}</span>
    </div>
    <div class="t2-entry-content">${esc(e.content)}</div>
    <div class="t2-news-meta">
      <span class="t2-verify">${esc(String(e.verification || '').replace(/_/g, ' '))}</span>
      ${e.source ? `<span>Source: ${esc(e.source)}</span>` : ''}
      <span>By ${esc(owner ? 'Owner' : String(e.createdBy || '').startsWith('inherited:') ? `inherited from ${botName(e.createdBy.split(':')[1])}` : String(e.createdBy || '').startsWith('child:') ? `child ${botName(e.createdBy.split(':')[1])}` : botName(e.createdBy))}</span>
      ${e.inheritedFrom ? `<span>Inherited</span>` : ''}
      ${e.sourceNewsId ? `<span>From news ${esc(e.sourceNewsId)}</span>` : ''}
      ${e.sourceTaskId ? `<span>From task ${esc(e.sourceTaskId)}</span>` : ''}
      ${e.tags?.length ? `<span>${e.tags.map((t) => `<span class="t2-tag">${esc(t)}</span>`).join(' ')}</span>` : ''}
    </div>
    ${e.versions?.length ? `<details class="t2-versions"><summary>${e.versions.length} earlier version${e.versions.length === 1 ? '' : 's'}</summary>${e.versions.map((v) => `<div class="t2-version-row"><b>v${v.version}</b> · ${esc(fmtTime(v.updatedAt))} · ${esc(v.updatedBy || '')}<div>${esc(String(v.content || '').slice(0, 500))}</div></div>`).join('')}</details>` : ''}
    <div class="t2-entry-actions">
      ${isOwner() ? `<button type="button" class="btn sm" data-t2-action="entry-pin" data-entry-kind="${kind}" data-entry-id="${esc(e.id)}" data-pinned="${e.pinned ? 'false' : 'true'}">${e.pinned ? 'Unpin' : 'Pin'}</button>
      <button type="button" class="btn sm" data-t2-action="entry-edit" data-entry-kind="${kind}" data-entry-id="${esc(e.id)}">Edit</button>
      <button type="button" class="btn sm" data-t2-action="entry-publish-news" data-entry-kind="${kind}" data-entry-id="${esc(e.id)}">Publish as news</button>
      <button type="button" class="btn sm" data-t2-action="entry-share" data-entry-kind="${kind}" data-entry-id="${esc(e.id)}">Share…</button>
      <button type="button" class="btn sm" data-t2-action="entry-delete" data-entry-kind="${kind}" data-entry-id="${esc(e.id)}">Delete</button>` : ''}
    </div>
  </article>`;
}

/* ------------------------------------------------------------------ */
/* God Mode tab                                                        */
/* ------------------------------------------------------------------ */

function renderGod(town) {
  if (!isOwner()) return '<div class="t2-empty"><h3>Owner only</h3><p>God Mode is available to the linked owner. You can still view the town, news, families and construction.</p></div>';
  const s = town.settings;
  const lim = s.limits, perms = s.permissions, mods = s.modules;
  const members = new Set([...town.residentIds, ...town.childIds]);
  const nonMembers = bots().filter((b) => !members.has(b.id));
  const selB = selectedBuilding && town.world.buildings.some((b) => b.id === selectedBuilding) ? selectedBuilding : (town.world.buildings[0]?.id || '');
  const b = town.world.buildings.find((x) => x.id === selB);
  const tpls = data.templates || [];
  const custom = data.customTemplates || [];
  return `<div class="t2-grid-2">
    <section class="t2-card">
      <div class="t2-card-head"><h3>Town settings</h3><span class="t2-pill">${esc(town.status)}</span></div>
      <form class="t2-form" data-t2-form="town-settings" autocomplete="off">
        <div class="t2-form-grid2">
          <label>Name<input id="gsName" value="${esc(town.name)}" maxlength="80"></label>
          <label>Theme style<select id="gsStyle">${STYLES.map(([id, l]) => `<option value="${id}" ${town.style === id ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
        <label>Purpose<textarea id="gsPurpose" rows="2">${esc(town.purpose)}</textarea></label>
        <label>Constitution (one rule per line — only you can edit the highest rules; the mayor proposes amendments via news/summary)<textarea id="gsConstitution" rows="5" placeholder="Verify important changes before completion">${esc((town.constitution || []).join('\n'))}</textarea></label>
        <div class="t2-form-grid4">
          <label>Autonomy<select id="gsAutonomy">${['supervised', 'semi', 'autonomous'].map((v) => `<option value="${v}" ${s.autonomy === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Max children / parent<input id="gsMaxChildren" type="number" min="0" max="12" value="${lim.maxChildrenPerParent}"></label>
          <label>Max generation<input id="gsMaxGen" type="number" min="1" max="4" value="${lim.maxGeneration}"></label>
          <label>Max active subagents<input id="gsMaxSubagents" type="number" min="0" max="32" value="${lim.maxActiveSubagents}"></label>
          <label>Max concurrent tasks<input id="gsMaxConcurrent" type="number" min="1" max="32" value="${lim.maxConcurrent}"></label>
          <label>Max residents<input id="gsMaxResidents" type="number" min="1" max="80" value="${lim.maxResidents}"></label>
          <label>Daily token budget<input id="gsTokenBudget" type="number" min="1000" step="1000" value="${lim.tokenBudget}"></label>
          <label>Retention days<input id="gsRetention" type="number" min="1" max="3650" value="${s.retentionDays}"></label>
        </div>
        <div class="t2-check-grid">
          ${[['news', 'News Center'], ['cookbooks', 'Cookbooks'], ['families', 'Families'], ['construction', 'Construction'], ['library', 'Knowledge Library'], ['meetings', 'Meetings'], ['warRoom', 'War Room (optional)'], ['sports', 'Recreation (optional, off by default)']].map(([id, l]) => `<label class="t2-check"><input type="checkbox" id="gm_${id}" ${mods[id] ? 'checked' : ''}> ${l}</label>`).join('')}
        </div>
        <div class="t2-check-grid">
          ${[['createChildren', 'Agents may create children'], ['delegate', 'Mayor/agents may delegate'], ['publishNews', 'Mayor may publish news'], ['publishLibrary', 'Agents may publish library'], ['construction', 'Agents may request construction'], ['crossTown', 'Cross-town collaboration'], ['worldEdit', 'Agent world edits']].map(([id, l]) => `<label class="t2-check"><input type="checkbox" id="gp_${id}" ${perms[id] ? 'checked' : ''}> ${l}</label>`).join('')}
        </div>
        <label class="t2-check"><input type="checkbox" id="gsRequireApproval" ${s.requireApprovalForCompletion ? 'checked' : ''}> Require approval before marking projects complete</label>
        <div class="t2-form-actions"><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Save town settings</button></div>
      </form>
      <div class="t2-form-row">
        <button type="button" class="btn sm" data-t2-action="global-announcement">Global owner announcement…</button>
        <button type="button" class="btn sm" data-t2-action="${town.status === 'paused' ? 'resume-town' : 'pause-town'}">${town.status === 'paused' ? 'Resume town' : 'Pause town'}</button>
        <button type="button" class="btn sm danger" data-t2-action="delete-town">Delete town…</button>
      </div>
    </section>
    <section class="t2-card">
      <div class="t2-card-head"><h3>Agents &amp; residents</h3><span class="t2-pill">${town.residentIds.length} residents · ${town.childIds.length} children</span></div>
      ${town.residentIds.map((id) => `<div class="t2-agent-row"><div><b>${esc(botName(id))}</b> ${id === town.mayorId ? '<span class="t2-role-pill mayor">Mayor</span>' : ''} ${town.pausedBotIds.includes(id) ? '<span class="t2-status-pill paused">paused</span>' : ''}<span class="t2-muted">${esc(bots().find((x) => x.id === id)?.tagline || '')}</span></div>
        <div class="t2-form-row">
          <button type="button" class="btn sm" data-t2-action="chat-agent" data-bot="${esc(id)}">Chat</button>
          <button type="button" class="btn sm" data-t2-action="${town.pausedBotIds.includes(id) ? 'agent-resume' : 'agent-pause'}" data-bot="${esc(id)}">${town.pausedBotIds.includes(id) ? 'Resume' : 'Pause'}</button>
          <select data-t2-move-bot="${esc(id)}">${data.towns.filter((t) => t.id !== town.id).map((t) => `<option value="${esc(t.id)}">Move to ${esc(t.name)}</option>`).join('')}</select>
          ${id !== town.mayorId ? `<button type="button" class="btn sm" data-t2-action="agent-remove" data-bot="${esc(id)}">Remove</button>` : ''}
        </div>
      </div>`).join('')}
      ${town.childIds.map((id) => {
        const rec = familyMap()[id];
        return `<div class="t2-agent-row"><div><b>${esc(botName(id))}</b> <span class="t2-role-pill child">${esc(STAGE_LABEL[rec?.stage] || 'child')}</span> <span class="t2-muted">${esc(rec?.lifecycle || 'permanent')}${rec?.dormant ? ' · dormant' : ''}${rec?.archived ? ' · archived' : rec?.paused ? ' · paused' : ''} · child of ${esc(botName(rec?.parentId))}</span></div>
          <div class="t2-form-row">
            <button type="button" class="btn sm" data-t2-action="chat-agent" data-bot="${esc(id)}">Chat</button>
            <button type="button" class="btn sm" data-t2-action="family-tab" data-bot="${esc(id)}">Family</button>
          </div>
        </div>`;
      }).join('')}
      ${nonMembers.length ? `<div class="t2-side-sub">Invite an existing agent (no duplicate created)</div>
      <div class="t2-form-row"><select id="gsInvite">${nonMembers.map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select><button type="button" class="btn sm" data-t2-action="invite-agent">Invite to town</button></div>` : '<div class="t2-muted">All existing agents are already in a town.</div>'}
      <div class="t2-callout">Moving or removing an agent never deletes their conversations, files or projects. Removing an agent from a town leaves them fully functional outside. Inviting an agent who already lives in another town offers to move them (single primary town, no duplication).</div>
    </section>
  </div>
  <section class="t2-card">
    <div class="t2-card-head"><h3>World editor</h3><div class="t2-toolbar"><button type="button" class="btn sm" data-t2-action="world-undo">↶ Undo last world edit</button></div></div>
    <div class="t2-world-editor">
      <div class="t2-world-list">
        ${town.world.buildings.map((x) => `<button type="button" class="t2-world-item${x.id === selB ? ' active' : ''}" data-t2-action="god-select-building" data-building-id="${esc(x.id)}"><span class="t2-mini-swatch" style="--wall:${esc(x.color)};--roof:${esc(x.accent)}"></span>${esc(x.name)}<small>${esc(x.kind)}</small></button>`).join('')}
        <button type="button" class="btn sm" data-t2-action="god-world-add">+ Add custom building</button>
      </div>
      <div class="t2-world-form">
        ${b ? `<form class="t2-form" data-t2-form="edit-building" autocomplete="off">
          <input type="hidden" id="gbId" value="${esc(b.id)}">
          <div class="t2-form-grid2"><label>Name<input id="gbName" value="${esc(b.name)}" maxlength="120"></label><label>Kind<input id="gbKind" value="${esc(b.kind)}" maxlength="40"></label></div>
          <label>Description<textarea id="gbDesc" rows="2">${esc(b.description || '')}</textarea></label>
          <div class="t2-form-grid4">
            <label>X<input id="gbX" type="number" value="${b.x}"></label><label>Y<input id="gbY" type="number" value="${b.y}"></label>
            <label>Width<input id="gbW" type="number" min="60" max="460" value="${b.w}"></label><label>Height<input id="gbH" type="number" min="50" max="360" value="${b.h}"></label>
            <label>Floors<input id="gbFloors" type="number" min="1" max="5" value="${b.floors || 1}"></label>
            <label>Rotation<input id="gbRotation" type="number" min="-180" max="180" value="${b.rotation || 0}"></label>
            <label>Roof<select id="gbRoof">${ROOFS.map(([id, l]) => `<option value="${id}" ${b.roof === id ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            <label>Style<select id="gbStyle">${['classic', 'modern', 'corporate', 'japanese', 'castle', 'futuristic', 'rustic', 'creative', 'research', 'industrial', 'custom'].map((x) => `<option value="${x}" ${b.style === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          </div>
          <div class="t2-form-grid3"><label>Wall color<input id="gbColor" type="color" value="${esc(b.color || '#f1e3ce')}"></label><label>Roof color<input id="gbAccent" type="color" value="${esc(b.accent || '#b65a4c')}"></label><label>Trim color<input id="gbTrim" type="color" value="${esc(b.trim || '#7a4a3a')}"></label></div>
          <div class="t2-form-actions"><button type="submit" class="btn primary sm">Apply building changes</button><button type="button" class="btn sm danger" data-t2-action="god-delete-building" data-building-id="${esc(b.id)}">Delete building (keeps agents &amp; data)</button></div>
        </form>` : '<div class="t2-muted">Select or add a building to edit it.</div>'}
      </div>
    </div>
    <div class="t2-world-settings">
      <form class="t2-form" data-t2-form="world-settings" autocomplete="off">
        <div class="t2-form-grid4">
          <label>Terrain type<select id="gwTerrainType">${['grass', 'plaza', 'campus', 'sand', 'stone', 'snow', 'meadow'].map((x) => `<option value="${x}" ${town.world.terrain?.type === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label>Ground color<input id="gwGround" type="color" value="${esc(town.world.terrain?.ground || '#6f9e5a')}"></label>
          <label>Ground accent<input id="gwGroundAlt" type="color" value="${esc(town.world.terrain?.groundAlt || '#86b36c')}"></label>
          <label>Background<select id="gwBackground">${['soft-sky', 'clear-sky', 'horizon-glow', 'mountains', 'night-stars', 'paper'].map((x) => `<option value="${x}" ${town.world.background === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label>Lighting<select id="gwLightTime">${['day', 'dawn', 'sunset', 'night'].map((x) => `<option value="${x}" ${town.world.lighting?.time === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label>Light tint<input id="gwTint" type="color" value="${esc(town.world.lighting?.tint || '#ffffff')}"></label>
          <label>Ambient<input id="gwAmbient" type="number" min="0.3" max="1.5" step="0.05" value="${town.world.lighting?.ambient ?? 1}"></label>
          <label>World size<select id="gwSize">${['small', 'medium', 'large'].map((x) => `<option value="${x}" ${town.world.size === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label>Width<input id="gwWidth" type="number" min="700" max="2200" value="${town.world.width}"></label>
          <label>Height<input id="gwHeight" type="number" min="520" max="1500" value="${town.world.height}"></label>
        </div>
        <div class="t2-form-row"><button type="submit" class="btn primary sm">Apply terrain, lighting &amp; size</button></div>
      </form>
      <div class="t2-form-row t2-deco-row">
        <select id="gwDecoType">${['fountain', 'lamp', 'bench', 'statue', 'flowerbed', 'flag', 'sign', 'rock'].map((x) => `<option value="${x}">${x}</option>`).join('')}</select>
        <input id="gwDecoX" type="number" placeholder="X" value="300"><input id="gwDecoY" type="number" placeholder="Y" value="300">
        <button type="button" class="btn sm" data-t2-action="world-add-deco">Add decoration</button>
        <select id="gwVegType">${['tree', 'bush', 'flower', 'rock', 'palm'].map((x) => `<option value="${x}">${x}</option>`).join('')}</select>
        <button type="button" class="btn sm" data-t2-action="world-add-veg">Add vegetation</button>
      </div>
    </div>
  </section>
  <section class="t2-card">
    <div class="t2-card-head"><h3>Templates</h3><div class="t2-toolbar"><button type="button" class="btn sm" data-t2-action="save-template">Save current town as template</button><button type="button" class="btn sm" data-t2-action="import-template">Import template JSON…</button></div></div>
    <div class="t2-tpl-grid">
      ${tpls.map((t) => `<div class="t2-tpl-card"><b>${esc(t.name)}</b><p>${esc(t.blurb)}</p><small>${esc(t.style)} · ${esc(t.size)}</small><button type="button" class="btn sm" data-t2-action="use-template" data-template-id="${esc(t.id)}">Create town</button></div>`).join('')}
      ${custom.map((t) => `<div class="t2-tpl-card custom"><b>${esc(t.name)}</b><p>${esc(t.blurb)}</p><small>Custom · ${esc(t.style)} · ${esc(fmtTime(t.createdAt))}</small><div class="t2-form-row"><button type="button" class="btn sm" data-t2-action="use-template" data-template-id="${esc(t.id)}">Create town</button><button type="button" class="btn sm" data-t2-action="export-template" data-template-id="${esc(t.id)}">Export</button><button type="button" class="btn sm" data-t2-action="delete-template" data-template-id="${esc(t.id)}">Delete</button></div></div>`).join('')}
    </div>
    <div class="t2-callout">Templates contain only layout, style and module metadata. Exported/imported templates never include cookbooks, news, agents, conversations, secrets or project data.</div>
  </section>`;
}

/* ------------------------------------------------------------------ */
/* History tab                                                         */
/* ------------------------------------------------------------------ */

function renderHistory(town) {
  const events = town.history.slice().reverse().filter((h) => {
    if (historyFilter.type !== 'all' && h.type !== historyFilter.type) return false;
    const q = historyFilter.q.trim().toLowerCase();
    return !q || `${h.title} ${h.detail} ${h.type} ${botName(h.botId)}`.toLowerCase().includes(q);
  });
  const types = [...new Set(town.history.map((h) => h.type))].sort();
  return `<section class="t2-card">
    <div class="t2-card-head"><h3>Town history</h3><div class="t2-toolbar"><input id="t2HistSearch" placeholder="Search history…" value="${esc(historyFilter.q)}" /><select id="t2HistType"><option value="all">All events</option>${types.map((t) => `<option value="${t}" ${historyFilter.type === t ? 'selected' : ''}>${esc(t.replace(/_/g, ' '))}</option>`).join('')}</select></div></div>
    ${events.length ? events.slice(0, 300).map((h) => `<div class="t2-hist-row">
      <span class="t2-hist-dot t2-hist-${esc(h.type)}"></span>
      <div><b>${esc(h.title)}</b>${h.detail ? `<span>${esc(h.detail)}</span>` : ''}<small>${esc(fmtTime(h.at))}${h.botId ? ` · ${esc(botName(h.botId))}` : ''}${h.actor ? ` · ${esc(h.actor === 'owner' ? 'Owner' : botName(h.actor) || h.actor)}` : ''}${h.projectId ? ` · project ${esc(town.projects.find((p) => p.id === h.projectId)?.title || h.projectId)}` : ''}</small></div>
    </div>`).join('') : '<div class="t2-empty small">No history events match.</div>'}
  </section>`;
}

/* ------------------------------------------------------------------ */
/* Modals                                                              */
/* ------------------------------------------------------------------ */

function renderModal(town) {
  if (!modal) return '';
  if (modal.kind === 'new-town') {
    const allBots = bots();
    const tpl = modal.template || 'classic';
    const tplInfo = (data.templates || []).find((t) => t.id === tpl);
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Create a town</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="new-town" autocomplete="off">
        <div class="t2-form-grid2">
          <label>Town name<input id="ntName" required maxlength="80" placeholder="e.g. Studio Village"></label>
          <label>Template<select id="ntTemplate">${(data.templates || []).map((t) => `<option value="${esc(t.id)}" ${t.id === tpl ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}${(data.customTemplates || []).map((t) => `<option value="custom:${esc(t.id)}" ${modal.customTemplateId === t.id ? 'selected' : ''}>Custom: ${esc(t.name)}</option>`).join('')}</select></label>
        </div>
        <p class="t2-muted">${esc(tplInfo?.blurb || 'A clean, small town.')}</p>
        <label>Purpose<textarea id="ntPurpose" rows="2" placeholder="What is this town for?"></textarea></label>
        <div class="t2-form-grid3">
          <label>Style<select id="ntStyle">${STYLES.map(([id, l]) => `<option value="${id}" ${tplInfo?.style === id ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Size<select id="ntSize">${['small', 'medium', 'large'].map((x) => `<option value="${x}" ${tplInfo?.size === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label>Mayor<select id="ntMayor"><option value="">No mayor yet</option>${allBots.map((b) => `<option value="${esc(b.id)}">${esc(b.name)}</option>`).join('')}</select></label>
        </div>
        <label>Residents (agents can belong to one primary town; moving preserves conversations and data)</label>
        <div class="t2-check-grid t2-resident-grid">${allBots.map((b) => { const inTown = data.towns.find((t) => t.residentIds.includes(b.id)); return `<label class="t2-check"><input type="checkbox" data-nt-resident value="${esc(b.id)}"> ${esc(b.name)}${inTown ? ` <small>(in ${esc(inTown.name)})</small>` : ''}</label>`; }).join('') || '<div class="t2-muted">No agents exist yet.</div>'}</div>
        <label>Constitution rules (one per line)<textarea id="ntConstitution" rows="3" placeholder="Verify important changes before completion"></textarea></label>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary" ${formBusy ? 'disabled' : ''}>Create town</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'correction') {
    const n = town.news.find((x) => x.id === modal.newsId);
    if (!n) { modal = null; return ''; }
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Correct bulletin (v${n.version} → v${n.version + 1})</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="correct-news" autocomplete="off">
        <input type="hidden" id="cnSupersedes" value="${esc(n.id)}">
        <div class="t2-callout">The original bulletin is marked superseded and kept in history. Linked cookbook and library entries from it are flagged “needs review”.</div>
        <label>Title<input id="cnTitle" required maxlength="160" value="${esc(n.title)}"></label>
        <label>Corrected body<textarea id="cnBody" rows="5" required>${esc(n.body)}</textarea></label>
        <div class="t2-form-grid2">
          <label>Type<select id="cnType">${Object.entries(NEWS_TYPE_LABEL).filter(([id]) => id !== 'owner_directive').map(([id, l]) => `<option value="${id}" ${n.type === id ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label>Importance<select id="cnImportance">${['normal', 'high', 'critical', 'low'].map((x) => `<option value="${x}" ${n.importance === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        </div>
        <label>Source references (one per line)<textarea id="cnSources" rows="2">${esc((n.sourceRefs || []).join('\n'))}</textarea></label>
        <label>Tags (comma separated)<input id="cnTags" value="${esc((n.tags || []).join(', '))}"></label>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Publish correction</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'share-news' || modal.kind === 'share-entry') {
    const others = data.towns.filter((t) => t.id !== town.id);
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Share ${modal.kind === 'share-news' ? 'news bulletin' : 'knowledge entry'}</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="${modal.kind}" autocomplete="off">
        <div class="t2-muted">Only approved knowledge is shared. Owner directives cannot be forwarded between towns automatically. Agents are never duplicated.</div>
        <label>Target towns<select id="shTowns" multiple size="${Math.min(4, Math.max(1, others.length))}">${others.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label>
        ${modal.kind === 'share-entry' ? `<label>Share to agents in this town</label><div class="t2-check-grid">${[...town.residentIds, ...town.childIds].filter((id) => id !== bookBotId).map((id) => `<label class="t2-check"><input type="checkbox" data-share-bot value="${esc(id)}"> ${esc(botName(id))}</label>`).join('')}</div>` : ''}
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Share</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'global-announcement') {
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Global owner announcement</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="global-announcement" autocomplete="off">
        <div class="t2-callout">This publishes an owner directive to every town (${data.towns.map((t) => esc(t.name)).join(', ')}). Owner directives have the highest authority and can only be published or corrected by you.</div>
        <label>Title<input id="gaTitle" required maxlength="160"></label>
        <label>Body<textarea id="gaBody" rows="4" required></textarea></label>
        <label>Tags (comma separated)<input id="gaTags"></label>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Publish to all towns</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'meeting') {
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Plan a town meeting</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="new-meeting" autocomplete="off">
        <label>Title<input id="nmTitle" required maxlength="160"></label>
        <label>Purpose<textarea id="nmPurpose" rows="2" required></textarea></label>
        <div class="t2-form-grid2"><label>Location<input id="nmLocation" value="City Hall" maxlength="120"></label><label>Project<select id="nmProject"><option value="">None</option>${town.projects.filter((p) => p.status !== 'completed').map((p) => `<option value="${esc(p.id)}">${esc(p.title)}</option>`).join('')}</select></label></div>
        <div class="t2-check-grid">${[...town.residentIds, ...town.childIds].map((id) => `<label class="t2-check"><input type="checkbox" data-nm-part value="${esc(id)}"> ${esc(botName(id))}</label>`).join('')}</div>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Plan meeting</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'direct-assign') {
    const project = modal.projectId ? town.projects.find((p) => p.id === modal.projectId) : null;
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Direct assignment${project ? ` · ${esc(project.title)}` : ''}</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="direct-assign" autocomplete="off">
        <input type="hidden" id="daProject" value="${esc(modal.projectId || '')}">
        <div class="t2-muted">You can always communicate directly with any agent. This queues real work for them without waiting for the mayor.</div>
        <label>Agent<select id="daBot">${[...town.residentIds, ...town.childIds].map((id) => `<option value="${esc(id)}">${esc(botName(id))}</option>`).join('')}</select></label>
        <label>Title<input id="daTitle" required maxlength="120"></label>
        <label>Instructions<textarea id="daInstructions" rows="4" required></textarea></label>
        <div class="t2-form-grid2"><label>Priority<select id="daPriority"><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option><option value="low">Low</option></select></label><label>Depends on task IDs (comma separated, optional)<input id="daDepends"></label></div>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Assign directly</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'entry-edit') {
    const collection = modal.kindOf === 'library' ? town.library : (data.cookbooks?.[bookBotId] || []);
    const e = collection.find((x) => x.id === modal.entryId);
    if (!e) { modal = null; return ''; }
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Edit knowledge entry (v${e.version})</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="edit-entry" autocomplete="off">
        <input type="hidden" id="eeId" value="${esc(e.id)}"><input type="hidden" id="eeKind" value="${esc(modal.kindOf)}">
        <label>Title<input id="eeTitle" required maxlength="160" value="${esc(e.title)}"></label>
        <div class="t2-form-grid2"><label>Category<select id="eeCategory">${(modal.kindOf === 'library' ? LIB_CATS : BOOK_CATS).map(([id, l]) => `<option value="${id}" ${e.category === id ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label>Review status<select id="eeReview"><option value="current" ${e.reviewStatus !== 'needs_review' ? 'selected' : ''}>Current</option><option value="needs_review" ${e.reviewStatus === 'needs_review' ? 'selected' : ''}>Needs review</option></select></label></div>
        <label>Content<textarea id="eeContent" rows="7" required>${esc(e.content)}</textarea></label>
        <div class="t2-form-grid2"><label>Source<input id="eeSource" maxlength="500" value="${esc(e.source || '')}"></label><label>Applicability<input id="eeApplicability" maxlength="200" value="${esc(e.applicability || '')}"></label></div>
        <label>Tags (comma separated)<input id="eeTags" value="${esc((e.tags || []).join(', '))}"></label>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Save new version</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'add-building') {
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Add custom building</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="add-building" autocomplete="off">
        <div class="t2-form-grid2"><label>Name<input id="abName" required maxlength="120"></label><label>Kind<input id="abKind" value="custom" maxlength="40"></label></div>
        <label>Description<textarea id="abDesc" rows="2"></textarea></label>
        <div class="t2-form-grid4"><label>X<input id="abX" type="number" value="360"></label><label>Y<input id="abY" type="number" value="300"></label><label>Width<input id="abW" type="number" min="60" max="460" value="170"></label><label>Height<input id="abH" type="number" min="50" max="360" value="120"></label><label>Floors<input id="abFloors" type="number" min="1" max="5" value="1"></label><label>Roof<select id="abRoof">${ROOFS.map(([id, l]) => `<option value="${id}">${l}</option>`).join('')}</select></label><label>Style<select id="abStyle">${['classic', 'modern', 'corporate', 'japanese', 'castle', 'futuristic', 'rustic', 'creative', 'research', 'industrial', 'custom'].map((x) => `<option value="${x}">${x}</option>`).join('')}</select></label><label>Wall color<input id="abColor" type="color" value="#f1e3ce"></label></div>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Add building</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'import-template') {
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal">
      <div class="t2-modal-head"><h3>Import template JSON</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <form class="t2-form" data-t2-form="import-template" autocomplete="off">
        <div class="t2-callout">Paste an exported template JSON. Only layout, style and module metadata are imported; private data is stripped and refused if secrets are detected.</div>
        <textarea id="itJson" rows="8" required placeholder='{"name":"My Layout","style":"verdant","world":{...}}'></textarea>
        <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="submit" class="btn primary">Import template</button></div>
      </form>
    </div></div>`;
  }
  if (modal.kind === 'confirm-delete') {
    return `<div class="t2-modal-backdrop" data-t2-action="modal-close-bg"><div class="t2-modal small">
      <div class="t2-modal-head"><h3>Delete town?</h3><button type="button" class="btn sm" data-t2-action="modal-close">×</button></div>
      <p class="t2-muted">This removes “${esc(town.name)}” from Town 2.0. Agents, conversations, files, project data and cookbooks are preserved. This cannot be undone from the UI.</p>
      <div class="t2-form-actions"><button type="button" class="btn" data-t2-action="modal-close">Cancel</button><button type="button" class="btn danger" data-t2-action="delete-town-confirm">Delete town</button></div>
    </div></div>`;
  }
  return '';
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

async function mutate(fn, okMessage) {
  if (formBusy) return;
  formBusy = true;
  try {
    await fn();
    notice = '';
    if (okMessage) toast(okMessage);
    try { await env.refreshState?.(); } catch { /* keep town state usable even if app state refresh fails */ }
    await load({ silent: true });
  } catch (err) {
    notice = err?.message || String(err);
    toast(notice, true);
  } finally {
    formBusy = false;
  }
  renderPanel();
}

async function refreshAndRender() {
  await load({ silent: true });
  renderPanel();
}

async function handleAction(action, el, e) {
  const town = getTown();
  if (!town && !['new-town', 'refresh', 'dismiss-notice', 'modal-close', 'modal-close-bg', 'import-template'].includes(action)) return;
  const botId = el.dataset.bot;
  const jobId = el.dataset.jobId;
  const projectId = el.dataset.projectId;
  switch (action) {
    case 'dismiss-notice': notice = ''; renderPanel(); return;
    case 'refresh': notice = ''; await refreshAndRender(); return;
    case 'village-building': selectedBuilding=el.dataset.buildingId;selectedAgent=null;interior=null;renderPanel();return;
    case 'tab': tab = el.dataset.tab; selectedBuilding = null; interior = null; if (tab !== 'family') selectedAgent = selectedAgent; notice = ''; renderPanel(); return;
    case 'new-town': modal = { kind: 'new-town', template: 'classic' }; renderPanel(); return;
    case 'modal-close': modal = null; renderPanel(); return;
    case 'modal-close-bg': if (e.target === el) { modal = null; renderPanel(); } return;
    case 'pause-town': await mutate(() => api(`/api/town2/towns/${town.id}/pause`, { method: 'POST', body: {} }), 'Town paused — active work held safely.'); return;
    case 'resume-town': await mutate(() => api(`/api/town2/towns/${town.id}/resume`, { method: 'POST', body: {} }), 'Town resumed.'); return;
    case 'deselect': selectedAgent = null; selectedBuilding = null; interior = null; renderPanel(); return;
    case 'select-agent': selectedAgent = botId; selectedBuilding = null; interior = null; if (tab === 'town') renderPanel(); else if (tab === 'family') renderPanel(); return;
    case 'chat-agent': {
      const id = botId || selectedAgent;
      if (id) {
        if (env.openChat) env.openChat(id);
        else if (env.openBotEditor) env.openBotEditor(id);
      }
      return;
    }
    case 'customize-agent': {
      const id = botId || selectedAgent;
      if (id && env.openBotEditor) env.openBotEditor(id);
      return;
    }
    case 'agent-pause': await mutate(() => api(`/api/town2/towns/${town.id}/agents/${botId}/pause`, { method: 'POST', body: {} }), 'Agent paused.'); return;
    case 'agent-resume': await mutate(() => api(`/api/town2/towns/${town.id}/agents/${botId}/resume`, { method: 'POST', body: {} }), 'Agent resumed.'); return;
    case 'agent-remove': if (!window.confirm(`Remove ${botName(botId)} from ${town.name}? Their conversations and data are preserved and they remain fully functional outside.`)) return; await mutate(() => api(`/api/town2/towns/${town.id}/agents/${botId}/remove`, { method: 'POST', body: {} }), 'Agent removed from town.'); return;
    case 'invite-agent': {
      const id = $('#gsInvite')?.value;
      if (!id) return;
      const other = data.towns.find((t) => t.residentIds.includes(id));
      const body = { residentIds: [...town.residentIds, id], moveResidents: Boolean(other) };
      if (other && !window.confirm(`${botName(id)} currently lives in ${other.name}. Move them to ${town.name}? Their identity, conversations and data stay intact.`)) return;
      await mutate(() => api(`/api/town2/towns/${town.id}`, { method: 'PATCH', body }), 'Agent added to town.');
      return;
    }
    case 'set-mayor': {
      const id = $('#t2MayorSelect')?.value;
      if (!id) return;
      await mutate(() => api(`/api/town2/towns/${town.id}`, { method: 'PATCH', body: { mayorId: id } }), 'Mayor appointed.');
      return;
    }
    case 'open-work': if (env.openWork) env.openWork(el.dataset.workTab || 'tasks'); return;
    case 'new-meeting': modal = { kind: 'meeting' }; renderPanel(); return;
    case 'meeting-status': await mutate(() => api(`/api/town2/towns/${town.id}/meetings/${el.dataset.meetingId}`, { method: 'PATCH', body: { status: el.dataset.status } })); return;
    case 'complete-meeting': {
      const decisions = window.prompt('Record the meeting decisions (one per line):', '') || '';
      if (!decisions.trim()) return;
      await mutate(() => api(`/api/town2/towns/${town.id}/meetings/${el.dataset.meetingId}`, { method: 'PATCH', body: { status: 'completed', decisions: lines(decisions), publishNews: true } }), 'Meeting completed and decisions distributed.');
      return;
    }
    case 'project-approve': {
      const notes = $(`#reviewNote_${cssSel(projectId)}`)?.value || 'Approved after reviewing deliverables and requirements.';
      await mutate(() => api(`/api/town2/towns/${town.id}/projects/${projectId}/approve`, { method: 'POST', body: { decision: 'approve', notes } }), 'Project approved and delivered.');
      return;
    }
    case 'project-changes': {
      const notes = $(`#reviewNote_${cssSel(projectId)}`)?.value || '';
      if (!notes.trim()) { toast('Add review notes explaining what needs to change.', true); return; }
      await mutate(() => api(`/api/town2/towns/${town.id}/projects/${projectId}/approve`, { method: 'POST', body: { decision: 'changes', notes } }), 'Changes requested from the town.');
      return;
    }
    case 'project-direct': modal = { kind: 'direct-assign', projectId }; renderPanel(); return;
    case 'fam-toggle': if (expandedNodes.has(botId)) expandedNodes.delete(botId); else expandedNodes.add(botId); renderPanel(); return;
    case 'fam-zoom': { if (el.dataset.dir === 'reset') { familyZoom = 1; familyPan = { x: 0, y: 0 }; } else familyZoom = Math.max(0.5, Math.min(1.6, familyZoom + (el.dataset.dir === 'in' ? 0.12 : -0.12))); const t = $('#t2Tree'); if (t) t.style.transform = `translate(${familyPan.x}px, ${familyPan.y}px) scale(${familyZoom})`; return; }
    case 'fam-expand': { const tree = familyTreeData(town); for (const k of Object.keys(tree.byParent)) expandedNodes.add(k); renderPanel(); return; }
    case 'fam-collapse': expandedNodes.clear(); familySearch = ''; renderPanel(); return;
    case 'family-tab': selectedAgent = botId; tab = 'family'; renderPanel(); return;
    case 'agent-cookbook': selectedAgent = botId; bookBotId = botId; tab = 'knowledge'; renderPanel(); return;
    case 'child-lifecycle-save': {
      const lc = $(`#t2ChildLifecycle`)?.value || 'permanent';
      const st = $(`#t2ChildState`)?.value || 'active';
      const body = { lifecycle: lc };
      if (st === 'dormant') body.dormant = true;
      if (st === 'awake' || st === 'active') body.dormant = false;
      if (st === 'archived') body.archived = true;
      if (st === 'active') body.archived = false;
      await mutate(() => api(`/api/town2/towns/${town.id}/children/${botId}/lifecycle`, { method: 'POST', body }), 'Child lifecycle updated.');
      if (st === 'paused' || st === 'active') {
        await api(`/api/town2/towns/${town.id}/children/${botId}/${st === 'paused' ? 'pause' : 'resume'}`, { method: 'POST', body: {} }).catch(() => {});
        await refreshAndRender();
      }
      return;
    }
    case 'child-pause': await mutate(() => api(`/api/town2/towns/${town.id}/children/${botId}/pause`, { method: 'POST', body: {} }), 'Child paused.'); return;
    case 'child-resume': await mutate(() => api(`/api/town2/towns/${town.id}/children/${botId}/resume`, { method: 'POST', body: {} }), 'Child resumed.'); return;
    case 'child-graduate': {
      const view = data.children?.[botId];
      const decision = view?.graduation?.status === 'pending' || view?.canGraduate ? 'approve' : 'request';
      if (!window.confirm(decision === 'approve' ? `Approve graduation for ${botName(botId)}?` : `Request graduation review for ${botName(botId)}?`)) return;
      await mutate(() => api(`/api/family/children/${botId}/graduate`, { method: 'POST', body: { decision } }), decision === 'approve' ? 'Graduation approved.' : 'Graduation requested.');
      return;
    }
    case 'fam-review': {
      const decision = el.dataset.decision;
      let note = '';
      if (decision === 'changes') { note = window.prompt('What changes are needed?', '') || ''; if (!note.trim()) return; }
      await mutate(() => api(`/api/family/reviews/${el.dataset.reviewId}`, { method: 'POST', body: { decision, note } }), decision === 'approved' ? 'Review approved.' : 'Changes requested.');
      return;
    }
    case 'publish-news': return; // handled by form
    case 'correct-news': modal = { kind: 'correction', newsId: el.dataset.newsId }; renderPanel(); return;
    case 'share-news': modal = { kind: 'share-news', newsId: el.dataset.newsId }; renderPanel(); return;
    case 'share-entry': modal = { kind: 'share-entry', entryKind: el.dataset.entryKind, entryId: el.dataset.entryId }; renderPanel(); return;
    case 'report-news': {
      const reason = window.prompt('What is incorrect or outdated in this bulletin?', '') || '';
      if (!reason.trim()) return;
      await mutate(() => api(`/api/town2/towns/${town.id}/news/${el.dataset.newsId}/report`, { method: 'POST', body: { reason } }), 'Report filed for review.');
      return;
    }
    case 'resolve-report': {
      const resolution = window.prompt('Resolution note:', 'Resolved and corrected.') || '';
      await mutate(() => api(`/api/town2/towns/${town.id}/news/${el.dataset.newsId}/reports/${el.dataset.reportId}`, { method: 'POST', body: { status: 'resolved', resolution } }), 'Report resolved.');
      return;
    }
    case 'crew-auto': await mutate(() => api(`/api/town2/towns/${town.id}/construction/crew/auto`, { method: 'POST', body: {} }), 'Construction crew auto-assigned.'); return;
    case 'job-reposition': {
      const body = { plot: { x: Number($(`#jobX_${cssSel(jobId)}`)?.value), y: Number($(`#jobY_${cssSel(jobId)}`)?.value), w: Number($(`#jobW_${cssSel(jobId)}`)?.value), h: Number($(`#jobH_${cssSel(jobId)}`)?.value) } };
      await mutate(() => api(`/api/town2/towns/${town.id}/construction/${jobId}`, { method: 'PATCH', body }), 'Blueprint preview moved/resized.');
      return;
    }
    case 'job-regenerate': await mutate(() => api(`/api/town2/towns/${town.id}/construction/${jobId}/regenerate`, { method: 'POST', body: {} }), 'Blueprint regenerated.'); return;
    case 'job-approve': await mutate(() => api(`/api/town2/towns/${town.id}/construction/${jobId}/approve`, { method: 'POST', body: {} }), 'Blueprint approved — construction started.'); return;
    case 'job-advance': await mutate(() => api(`/api/town2/towns/${town.id}/construction/${jobId}/advance`, { method: 'POST', body: { steps: 1 } }), 'Construction stage advanced.'); return;
    case 'job-accelerate': await mutate(() => api(`/api/town2/towns/${town.id}/construction/${jobId}/advance`, { method: 'POST', body: { all: true, skipVisual: true } }), 'Construction accelerated — all real stages applied.'); return;
    case 'job-pause': await mutate(() => api(`/api/town2/towns/${town.id}/construction/${jobId}/${el.dataset.pause === 'true' ? 'pause' : 'resume'}`, { method: 'POST', body: {} })); return;
    case 'job-cancel': if (!window.confirm('Cancel this construction job? The incomplete site will be removed; agents and project data stay intact.')) return; await mutate(() => api(`/api/town2/towns/${town.id}/construction/${jobId}/cancel`, { method: 'POST', body: {} }), 'Construction cancelled.'); return;
    case 'entry-pin': await mutate(() => api(`/api/town2/towns/${town.id}/${el.dataset.entryKind === 'library' ? 'library/pin' : `cookbooks/${bookBotId}/${el.dataset.entryId}/pin`}`, { method: 'POST', body: el.dataset.entryKind === 'library' ? { entryId: el.dataset.entryId, pinned: el.dataset.pinned === 'true' } : { pinned: el.dataset.pinned === 'true' } })); return;
    case 'entry-edit': modal = { kind: 'entry-edit', kindOf: el.dataset.entryKind, entryId: el.dataset.entryId }; renderPanel(); return;
    case 'entry-delete': if (!window.confirm('Delete this knowledge entry? Version history of the entry is removed; source documents and news remain.')) return; await mutate(() => api(`/api/town2/towns/${town.id}/${el.dataset.entryKind === 'library' ? 'library' : `cookbooks/${bookBotId}`}/${el.dataset.entryId}`, { method: 'DELETE' }), 'Entry deleted.'); return;
    case 'entry-publish-news': await mutate(() => api(`/api/town2/towns/${town.id}/${el.dataset.entryKind === 'library' ? `library/${el.dataset.entryId}` : `cookbooks/${bookBotId}/${el.dataset.entryId}`}/publish-news`, { method: 'POST', body: { type: 'education' } }), 'Published as education news.'); return;
    case 'global-announcement': modal = { kind: 'global-announcement' }; renderPanel(); return;
    case 'delete-town': modal = { kind: 'confirm-delete' }; renderPanel(); return;
    case 'delete-town-confirm': modal = null; await mutate(async () => { await api(`/api/town2/towns/${town.id}`, { method: 'DELETE' }); townId = null; }, 'Town deleted; agents and data preserved.'); return;
    case 'god-select-building': selectedBuilding = el.dataset.buildingId; selectedAgent = null; interior = null; if (tab === 'god') { renderPanel(); } else { tab = 'town'; renderPanel(); } return;
    case 'god-world-add': modal = { kind: 'add-building' }; renderPanel(); return;
    case 'god-delete-building': if (!window.confirm('Delete this building from the world? Agents, conversations and project data are NOT deleted.')) return; await mutate(() => api(`/api/town2/towns/${town.id}/world`, { method: 'POST', body: { action: 'delete_building', buildingId: el.dataset.buildingId } }), 'Building deleted; agents and project data preserved.'); selectedBuilding = null; return;
    case 'world-undo': await mutate(() => api(`/api/town2/towns/${town.id}/world/undo`, { method: 'POST', body: {} }), 'World edit undone.'); return;
    case 'world-add-deco': await mutate(() => api(`/api/town2/towns/${town.id}/world`, { method: 'POST', body: { action: 'add_decoration', type: $('#gwDecoType')?.value, x: Number($('#gwDecoX')?.value), y: Number($('#gwDecoY')?.value) } }), 'Decoration added.'); return;
    case 'world-add-veg': await mutate(() => api(`/api/town2/towns/${town.id}/world`, { method: 'POST', body: { action: 'add_vegetation', type: $('#gwVegType')?.value, x: Number($('#gwDecoX')?.value) + 40, y: Number($('#gwDecoY')?.value) + 40 } }), 'Vegetation added.'); return;
    case 'save-template': {
      const name = window.prompt('Template name:', `${town.name} Layout`) || '';
      if (!name.trim()) return;
      await mutate(() => api(`/api/town2/towns/${town.id}/template`, { method: 'POST', body: { name, blurb: `Custom layout saved from ${town.name}` } }), 'Template saved.');
      return;
    }
    case 'use-template': modal = { kind: 'new-town', template: el.dataset.templateId.startsWith('custom:') ? 'custom' : el.dataset.templateId, customTemplateId: el.dataset.templateId.startsWith('custom:') ? el.dataset.templateId.slice(7) : null }; renderPanel(); return;
    case 'export-template': {
      const tpl = (data.customTemplates || []).find((t) => t.id === el.dataset.templateId);
      if (!tpl) return;
      const text = JSON.stringify(tpl, null, 2);
      try { await navigator.clipboard.writeText(text); toast('Template JSON copied to clipboard.'); } catch { window.prompt('Copy template JSON:', text); }
      return;
    }
    case 'delete-template': if (!window.confirm('Delete this custom template? Towns created from it are unaffected.')) return; await mutate(() => api(`/api/town2/custom-templates/${el.dataset.templateId}`, { method: 'DELETE' }), 'Template deleted.'); return;
    case 'import-template': modal = { kind: 'import-template' }; renderPanel(); return;
    case 'close-interior': interior = null; renderPanel(); return;
    case 'enter-building': interior = { buildingId: el.dataset.buildingId, roomId: null }; selectedBuilding = el.dataset.buildingId; selectedAgent = null; renderPanel(); return;
    case 'room': interior = { ...(interior || {}), roomId: el.dataset.roomId }; renderPanel(); return;
    case 'cam-zoom': { const dir = el.dataset.dir === 'in' ? 1.15 : 0.87; camera.zoom = Math.max(0.1, Math.min(2.2, camera.zoom * dir)); updateCameraTransform(); return; }
    case 'cam-focus': fitCamera(town, el.dataset.focus); return;
    default: return;
  }
}

function cssSel(v) { return String(v).replace(/[^a-zA-Z0-9_-]/g, '\\$&'); }

async function handleForm(form, e) {
  e.preventDefault();
  if (formBusy) return;
  const kind = form.dataset.t2Form;
  const town = getTown();
  if (!town && kind !== 'new-town' && kind !== 'import-template') return;
  if (kind === 'new-town') {
    const templateSel = $('#ntTemplate')?.value || 'classic';
    const isCustom = templateSel.startsWith('custom:');
    const template = isCustom ? 'custom' : templateSel;
    const residentIds = $$('[data-nt-resident]:checked').map((c) => c.value);
    const mayorId = $('#ntMayor')?.value || '';
    if (mayorId && !residentIds.includes(mayorId)) { notice = 'Add the chosen mayor to the residents list first.'; toast(notice, true); renderPanel(); return; }
    const body = {
      name: val('ntName'), purpose: val('ntPurpose'), template, style: val('ntStyle'), size: val('ntSize'),
      mayorId: mayorId || null, residentIds, constitution: lines(val('ntConstitution')),
      ...(isCustom ? { customTemplateId: templateSel.slice(7) } : {}),
    };
    formBusy = true;
    try {
      const r = await api('/api/town2/towns', { method: 'POST', body });
      modal = null;
      notice = '';
      toast('Town created.');
      await load({ silent: true });
      if (r?.town?.id) townId = r.town.id;
      else townId = data.towns[data.towns.length - 1]?.id || townId;
      tab = 'town';
      renderPanel();
    } catch (err) {
      notice = err.message || 'Could not create town.';
      toast(notice, true);
      renderPanel();
    } finally { formBusy = false; }
    return;
  }
  if (kind === 'new-project') {
    const body = {
      title: val('npTitle'), objective: val('npObjective'), requirements: lines(val('npRequirements')),
      completionCriteria: lines(val('npCriteria')), priority: val('npPriority') || 'normal',
    };
    await mutate(() => api(`/api/town2/towns/${townId}/projects`, { method: 'POST', body }), 'Project assigned to the mayor for planning.');
    return;
  }
  if (kind === 'new-child') {
    const body = {
      parentId: val('ncParent'), name: val('ncName'), specialization: val('ncSpec'), instructions: val('ncInstructions'),
      lifecycle: val('ncLifecycle') || 'temporary', projectId: val('ncProject') || null,
      taskTitle: val('ncTaskTitle') || undefined, taskInstructions: val('ncTaskInstructions') || undefined,
    };
    if (!body.instructions) { notice = 'A purpose is required for every child.'; renderPanel(); return; }
    await mutate(() => api(`/api/town2/towns/${townId}/children`, { method: 'POST', body }), 'Child agent created with inherited knowledge and a real assignment.');
    return;
  }
  if (kind === 'publish-news') {
    const audience = val('pnAudience') || 'all';
    const body = {
      title: val('pnTitle'), body: val('pnBody'), type: val('pnType'), importance: val('pnImportance'),
      verification: val('pnVerification'), sourceRefs: lines(val('pnSources')), tags: val('pnTags').split(',').map((x) => x.trim()).filter(Boolean),
      supersedesId: val('pnSupersedes') || undefined, audience,
      audienceIds: audience === 'agents' ? $$('[data-pn-audience]:checked').map((c) => c.value) : [],
    };
    await mutate(() => api(`/api/town2/towns/${townId}/news`, { method: 'POST', body }), body.supersedesId ? 'Correction published as a new version.' : 'Bulletin published.');
    return;
  }
  if (kind === 'correct-news') {
    const body = {
      title: val('cnTitle'), body: val('cnBody'), type: val('cnType'), importance: val('cnImportance'),
      sourceRefs: lines(val('cnSources')), tags: val('cnTags').split(',').map((x) => x.trim()).filter(Boolean),
    };
    const supersedesId = val('cnSupersedes');
    formBusy = true;
    try {
      await api(`/api/town2/towns/${townId}/news/${supersedesId}/correct`, { method: 'POST', body });
      modal = null; notice = ''; toast('Correction published. Linked entries flagged for review.');
      await load({ silent: true }); renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); } finally { formBusy = false; }
    return;
  }
  if (kind === 'ingest-news') {
    const body = {
      vault: val('inVault'), folder: val('inFolder'), query: val('inQuery'), paths: lines(val('inPaths')),
      limit: Number(val('inLimit')) || 8, tags: val('inTags').split(',').map((x) => x.trim()).filter(Boolean),
    };
    formBusy = true;
    try {
      const r = await api(`/api/town2/towns/${townId}/news/ingest`, { method: 'POST', body });
      const skipped = r?.skipped?.length ? ` ${r.skipped.length} document(s) skipped for safety (${r.skipped.map((x) => x.title).join(', ')}).` : '';
      notice = `Ingested ${r?.bulletins?.length || 0} document(s) into news and the shared library.${skipped}`;
      toast('Documents ingested.');
      await load({ silent: true }); renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); } finally { formBusy = false; }
    return;
  }
  if (kind === 'new-construction') {
    const body = {
      prompt: val('ncPrompt'), name: val('ncBuildName') || undefined, style: val('ncBuildStyle') || undefined,
      roof: val('ncBuildRoof') || undefined, floors: val('ncBuildFloors') ? Number(val('ncBuildFloors')) : undefined,
      plot: { x: Number(val('ncPlotX')), y: Number(val('ncPlotY')), w: Number(val('ncPlotW')), h: Number(val('ncPlotH')) },
      autoAdvance: checked('ncAutoAdvance'),
    };
    await mutate(() => api(`/api/town2/towns/${townId}/construction`, { method: 'POST', body }), 'Blueprint generated — preview it and approve to start building.');
    return;
  }
  if (kind === 'construction-crew') {
    const assigned = {};
    for (const role of ['foreman', 'architect', 'environment', 'asset', 'interior', 'navigation', 'quality']) {
      const v = $(`#crew_${role}`)?.value || '';
      if (v) assigned[role] = v;
    }
    await mutate(() => api(`/api/town2/towns/${townId}/construction/crew`, { method: 'POST', body: { assigned } }), 'Crew roles saved.');
    return;
  }
  if (kind === 'new-library') {
    const body = { title: val('nlTitle'), content: val('nlContent'), category: val('nlCategory'), source: val('nlSource'), tags: val('nlTags').split(',').map((x) => x.trim()).filter(Boolean) };
    await mutate(() => api(`/api/town2/towns/${townId}/library`, { method: 'POST', body }), 'Shared reference added.');
    return;
  }
  if (kind === 'new-cookbook') {
    if (!bookBotId) return;
    const body = { title: val('nbTitle'), content: val('nbContent'), category: val('nbCategory'), source: val('nbSource'), applicability: val('nbApplicability'), tags: val('nbTags').split(',').map((x) => x.trim()).filter(Boolean) };
    await mutate(() => api(`/api/town2/towns/${townId}/cookbooks/${bookBotId}`, { method: 'POST', body }), 'Saved to cookbook.');
    return;
  }
  if (kind === 'edit-entry') {
    const entryId = val('eeId'), kindOf = val('eeKind');
    const body = { title: val('eeTitle'), content: val('eeContent'), category: val('eeCategory'), source: val('eeSource'), applicability: val('eeApplicability'), reviewStatus: val('eeReview'), tags: val('eeTags').split(',').map((x) => x.trim()).filter(Boolean) };
    const url = kindOf === 'library' ? `/api/town2/towns/${townId}/library/${entryId}` : `/api/town2/towns/${townId}/cookbooks/${bookBotId}/${entryId}`;
    formBusy = true;
    try { await api(url, { method: 'PATCH', body }); modal = null; notice = ''; toast('New version saved.'); await load({ silent: true }); renderPanel(); }
    catch (err) { notice = err.message; toast(notice, true); renderPanel(); }
    finally { formBusy = false; }
    return;
  }
  if (kind === 'town-settings') {
    const body = {
      name: val('gsName'), purpose: val('gsPurpose'), style: val('gsStyle'), constitution: lines(val('gsConstitution')),
      settings: {
        autonomy: val('gsAutonomy'),
        requireApprovalForCompletion: checked('gsRequireApproval'),
        retentionDays: Number(val('gsRetention')) || 180,
        limits: { maxChildrenPerParent: Number(val('gsMaxChildren')), maxGeneration: Number(val('gsMaxGen')), maxActiveSubagents: Number(val('gsMaxSubagents')), maxConcurrent: Number(val('gsMaxConcurrent')), maxResidents: Number(val('gsMaxResidents')), tokenBudget: Number(val('gsTokenBudget')) },
        modules: Object.fromEntries(['news', 'cookbooks', 'families', 'construction', 'library', 'meetings', 'warRoom', 'sports'].map((id) => [id, checked(`gm_${id}`)])),
        permissions: Object.fromEntries(['createChildren', 'delegate', 'publishNews', 'publishLibrary', 'construction', 'crossTown', 'worldEdit'].map((id) => [id, checked(`gp_${id}`)])),
      },
    };
    await mutate(() => api(`/api/town2/towns/${townId}`, { method: 'PATCH', body }), 'Town settings saved.');
    return;
  }
  if (kind === 'edit-building') {
    const body = {
      action: 'update_building', buildingId: val('gbId'), name: val('gbName'), kind: val('gbKind'), description: val('gbDesc'),
      x: Number(val('gbX')), y: Number(val('gbY')), w: Number(val('gbW')), h: Number(val('gbH')),
      floors: Number(val('gbFloors')), rotation: Number(val('gbRotation')), roof: val('gbRoof'), style: val('gbStyle'),
      color: val('gbColor'), accent: val('gbAccent'), trim: val('gbTrim'),
    };
    await mutate(() => api(`/api/town2/towns/${townId}/world`, { method: 'POST', body }), 'Building updated.');
    return;
  }
  if (kind === 'world-settings') {
    await mutate(async () => {
      await api(`/api/town2/towns/${townId}/world`, { method: 'POST', body: { action: 'terrain', type: val('gwTerrainType'), ground: val('gwGround'), groundAlt: val('gwGroundAlt') } });
      await api(`/api/town2/towns/${townId}/world`, { method: 'POST', body: { action: 'lighting', time: val('gwLightTime'), tint: val('gwTint'), ambient: Number(val('gwAmbient')) } });
      await api(`/api/town2/towns/${townId}/world`, { method: 'POST', body: { action: 'background', background: val('gwBackground') } });
      await api(`/api/town2/towns/${townId}/world`, { method: 'POST', body: { action: 'resize_world', width: Number(val('gwWidth')), height: Number(val('gwHeight')), size: val('gwSize') } });
    }, 'World terrain, lighting and size updated.');
    return;
  }
  if (kind === 'add-building') {
    const building = {
      name: val('abName'), kind: val('abKind'), description: val('abDesc'), x: Number(val('abX')), y: Number(val('abY')),
      w: Number(val('abW')), h: Number(val('abH')), floors: Number(val('abFloors')), roof: val('abRoof'), style: val('abStyle'), color: val('abColor'),
    };
    formBusy = true;
    try {
      await api(`/api/town2/towns/${townId}/world`, { method: 'POST', body: { action: 'add_building', building } });
      modal = null; notice = ''; toast('Building added.');
      await load({ silent: true });
      const newest = getTown()?.world.buildings.find((b) => b.name === building.name);
      if (newest) selectedBuilding = newest.id;
      renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); }
    finally { formBusy = false; }
    return;
  }
  if (kind === 'share-news' || kind === 'share-entry') {
    const targetTownIds = $$('#shTowns option:checked').map((o) => o.value);
    const targetBotIds = $$('[data-share-bot]:checked').map((c) => c.value);
    if (!targetTownIds.length && !targetBotIds.length) { notice = 'Choose at least one target town or agent.'; renderPanel(); return; }
    formBusy = true;
    try {
      if (kind === 'share-news') {
        for (const toTownId of targetTownIds) await api(`/api/town2/towns/${townId}/news/${modal.newsId}/share`, { method: 'POST', body: { toTownId } });
      } else {
        await api(`/api/town2/towns/${townId}/${modal.entryKind === 'library' ? `library/${modal.entryId}` : `cookbooks/${bookBotId}/${modal.entryId}`}/share`, { method: 'POST', body: { targetTownIds, targetBotIds } });
      }
      modal = null; notice = ''; toast('Shared.');
      await load({ silent: true }); renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); } finally { formBusy = false; }
    return;
  }
  if (kind === 'global-announcement') {
    const body = { title: val('gaTitle'), body: val('gaBody'), tags: val('gaTags').split(',').map((x) => x.trim()).filter(Boolean) };
    formBusy = true;
    try {
      await api('/api/town2/global-announcements', { method: 'POST', body });
      modal = null; notice = ''; toast('Global owner announcement published to all towns.');
      await load({ silent: true }); renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); } finally { formBusy = false; }
    return;
  }
  if (kind === 'new-meeting') {
    const body = { title: val('nmTitle'), purpose: val('nmPurpose'), location: val('nmLocation'), projectId: val('nmProject') || null, participants: $$('[data-nm-part]:checked').map((c) => c.value) };
    formBusy = true;
    try {
      await api(`/api/town2/towns/${townId}/meetings`, { method: 'POST', body });
      modal = null; notice = ''; toast('Meeting planned.');
      await load({ silent: true }); renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); } finally { formBusy = false; }
    return;
  }
  if (kind === 'direct-assign') {
    const body = {
      title: val('daTitle'), instructions: val('daInstructions'), botId: val('daBot'), projectId: val('daProject') || null,
      priority: val('daPriority') || 'normal', dependsOn: val('daDepends').split(',').map((x) => x.trim()).filter(Boolean),
    };
    formBusy = true;
    try {
      await api(`/api/town2/towns/${townId}/assign`, { method: 'POST', body });
      modal = null; notice = ''; toast('Direct assignment queued.');
      await load({ silent: true }); renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); } finally { formBusy = false; }
    return;
  }
  if (kind === 'import-template') {
    let parsed;
    try { parsed = JSON.parse(val('itJson')); } catch { notice = 'That is not valid JSON.'; toast(notice, true); renderPanel(); return; }
    formBusy = true;
    try {
      await api('/api/town2/custom-templates/import', { method: 'POST', body: { template: parsed } });
      modal = null; notice = ''; toast('Template imported (private data stripped).');
      await load({ silent: true }); renderPanel();
    } catch (err) { notice = err.message; toast(notice, true); renderPanel(); } finally { formBusy = false; }
    return;
  }
}

/* ------------------------------------------------------------------ */
/* Event wiring (delegated once)                                       */
/* ------------------------------------------------------------------ */

function bindEvents() {
  if (bindEvents.done) return;
  bindEvents.done = true;
  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Element)) return;
    const el = e.target.closest('[data-t2-action]');
    if (!el) return;
    if (!el.closest('#town2Root')) return;
    const action = el.dataset.t2Action;
    if (action === 'modal-close-bg' && e.target !== el) return;
    e.preventDefault();
    handleAction(action, el, e).catch((err) => { notice = err?.message || String(err); toast(notice, true); renderPanel(); });
  });
  document.addEventListener('submit', (e) => {
    const form = e.target instanceof Element ? e.target.closest('form[data-t2-form]') : null;
    if (!form || !form.closest('#town2Root')) return;
    handleForm(form, e).catch((err) => { notice = err?.message || String(err); toast(notice, true); renderPanel(); });
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('#town2Root')) return;
    if (t.id === 't2TownSelect') { townId = t.value; selectedAgent = null; selectedBuilding = null; interior = null; notice = ''; agentPos = new Map(); camera.townId = null; load({ silent: true }).then(() => { renderPanel(); }); return; }
    if (t.id === 't2LayerSelect') { layer = t.value; camera.townId=null;renderPanel(); return; }
    if (t.id === 't2FamFilter') { familyFilter = t.value; renderPanel(); return; }
    if (t.id === 't2FamSearch') { familySearch = t.value; renderPanel(); return; }
    if (t.id === 't2BookBot') { bookBotId = t.value; renderPanel(); return; }
    if (t.id === 't2BookCat') { bookCategory = t.value; renderPanel(); return; }
    if (t.id === 't2BookSearch') { bookQuery = t.value; renderPanel(); return; }
    if (t.id === 't2LibSearch') { libQuery = t.value; renderPanel(); return; }
    if (t.id === 't2NewsType') { newsFilter.type = t.value; renderPanel(); return; }
    if (t.id === 't2NewsStatus') { newsFilter.status = t.value; renderPanel(); return; }
    if (t.id === 't2NewsSearch') { newsFilter.q = t.value; renderPanel(); return; }
    if (t.id === 't2HistType') { historyFilter.type = t.value; renderPanel(); return; }
    if (t.id === 't2HistSearch') { historyFilter.q = t.value; renderPanel(); return; }
    if (t.id === 'pnAudience') { const box = $('#pnAudienceBox'); if (box) box.hidden = t.value !== 'agents'; return; }
    if (t.id === 'ntTemplate') {
      const v = t.value;
      const info = (data?.templates || []).find((x) => x.id === v);
      if (info) {
        const styleEl = $('#ntStyle'); if (styleEl && [...styleEl.options].some((o) => o.value === info.style)) styleEl.value = info.style;
        const sizeEl = $('#ntSize'); if (sizeEl && info.size) sizeEl.value = info.size;
      }
      return;
    }
    if (t.dataset?.crewSelect) {
      const card = t.closest('.t2-crew-card');
      if (card) {
        const id = t.value;
        const slot = card.querySelector('.t2-crew-ava-slot');
        const nameEl = card.querySelector('.t2-crew-name');
        if (slot) slot.innerHTML = crewAvatarHtml(id || '', 42);
        if (nameEl) nameEl.textContent = id ? botName(id) : 'Unassigned';
        card.classList.toggle('assigned', Boolean(id));
        card.classList.toggle('unassigned', !id);
      }
      return;
    }
    if (t.dataset?.t2MoveBot) {
      const botId = t.dataset.t2MoveBot;
      const toTownId = t.value;
      if (!toTownId) return;
      const target = data.towns.find((x) => x.id === toTownId);
      if (!window.confirm(`Move ${botName(botId)} to ${target?.name || 'that town'}? Their identity, conversations and project data are preserved.`)) { renderPanel(); return; }
      mutate(() => api(`/api/town2/towns/${getTown().id}/agents/${botId}/move`, { method: 'POST', body: { toTownId } }), 'Agent moved.');
    }
  });
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!(t instanceof Element) || !t.closest('#town2Root')) return;
    if (t.id === 't2FamSearch') { familySearch = t.value; renderPanel(); const input = $('#t2FamSearch'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } return; }
    if (t.id === 't2NewsSearch') { newsFilter.q = t.value; renderPanel(); const input = $('#t2NewsSearch'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } return; }
    if (t.id === 't2HistSearch') { historyFilter.q = t.value; renderPanel(); const input = $('#t2HistSearch'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } return; }
    if (t.id === 't2BookSearch') { bookQuery = t.value; renderPanel(); const input = $('#t2BookSearch'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } return; }
    if (t.id === 't2LibSearch') { libQuery = t.value; renderPanel(); const input = $('#t2LibSearch'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); } return; }
  });
  document.addEventListener('mousedown', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('#town2Root')) return;
    if (e.target.closest('[data-t2-action], button, input, select, textarea, .t2-side, .t2-interior-overlay, .t2-modal')) return;
    const map = e.target.closest('#t2Map');
    if (!map) return;
    mapDrag = { x: e.clientX, y: e.clientY, cx: camera.x, cy: camera.y, moved: false, target: e.target };
  });
  document.addEventListener('mousemove', (e) => {
    if (!mapDrag) return;
    const dx = e.clientX - mapDrag.x, dy = e.clientY - mapDrag.y;
    if (Math.hypot(dx, dy) > 3) mapDrag.moved = true;
    camera.x = mapDrag.cx + dx;
    camera.y = mapDrag.cy + dy;
    updateCameraTransform();
  });
  document.addEventListener('mouseup', () => {
    if (!mapDrag) return;
    const drag = mapDrag;
    mapDrag = null;
    if (!drag.moved && env?.getOverlay?.() === 'town') {
      const bEl = drag.target?.closest?.('.t2-bldg');
      if (bEl && bEl.dataset.buildingId) {
        selectedBuilding = bEl.dataset.buildingId;
        selectedAgent = null;
        interior = null;
        renderPanel();
      }
    }
  });
  document.addEventListener('wheel', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('#t2Map')) return;
    e.preventDefault();
    const map = e.target.closest('#t2Map');
    const rect = map.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const oldZoom = camera.zoom;
    const newZoom = Math.max(0.1, Math.min(2.2, oldZoom * factor));
    camera.x = mx - ((mx - camera.x) / oldZoom) * newZoom;
    camera.y = my - ((my - camera.y) / oldZoom) * newZoom;
    camera.zoom = newZoom;
    updateCameraTransform();
  }, { passive: false });
  // Family tree pan
  document.addEventListener('mousedown', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('#t2TreeViewport')) return;
    if (e.target.closest('[data-t2-action], button')) return;
    dragged = { x: e.clientX, y: e.clientY, px: familyPan.x, py: familyPan.y };
  });
  document.addEventListener('mousemove', (e) => {
    if (!dragged) return;
    familyPan.x = dragged.px + (e.clientX - dragged.x);
    familyPan.y = dragged.py + (e.clientY - dragged.y);
    const t = $('#t2Tree');
    if (t) t.style.transform = `translate(${familyPan.x}px, ${familyPan.y}px) scale(${familyZoom})`;
  });
  document.addEventListener('mouseup', () => { dragged = null; });
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export async function openTown(targetTab = 'town') {
  if (!env) return;
  tab = ['town', 'mayor', 'family', 'news', 'construction', 'knowledge', 'god', 'history'].includes(targetTab) ? targetTab : 'town';
  notice = '';
  modal = null;
  await load();
  renderPanel();
  const town = getTown();
  if (town) requestAnimationFrame(() => fitCamera(town, 'all'));
  if (!pollTimer) {
    pollTimer = setInterval(async () => {
      if (env?.getOverlay?.() !== 'town') return;
      if (formBusy || modal) return;
      const ae = document.activeElement;
      if (ae && ae.closest?.('#town2Root') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
      const before = lastSig;
      await load({ silent: true });
      if (lastSig !== before && env?.getOverlay?.() === 'town') renderPanel();
    }, 3800);
  }
}

export function closeTown() {
  stopSim();
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = 0;
  modal = null;
}

export function initTown2UI(opts) {
  env = opts;
  bindEvents();
  return { openTown, closeTown };
}

export default { initTown2UI, openTown, closeTown };
