import { eggStyle, idleStyle, liftCompanion, motionProfile, petStyle } from './companion-motion.js';
/* Nova companion — the interactive character perched above the composer.
 * Pick up / drag / drop, pet, character-specific animation profiles, real AI
 * status reactions, and easter eggs. Purely cosmetic: it never blocks the
 * composer and can be disabled or reduced in Settings. */

const PROFILES = [
  {
    id: 'spider',
    match: /spider|spidey|peter parker|miles morales/i,
    egg: 'Thwip! Just hanging around… wait, did someone say multiverse?',
    drop: 'superhero-landing',
    pet: 'thwip',
    hover: 'web-swing',
  },
  {
    id: 'naruto',
    match: /naruto|uzumaki|hokage|ninja/i,
    egg: 'Shadow Clone Jutsu — believe it!',
    drop: 'clone-pop',
    pet: 'rasengan',
    hover: 'ninja-hop',
  },
  {
    id: 'ironman',
    match: /iron ?man|tony stark|stark|jarvis/i,
    egg: 'J.A.R.V.I.S., remind me to upgrade the repulsors.',
    drop: 'suit-landing',
    pet: 'repulsor',
    hover: 'thruster-hover',
  },
  {
    id: 'batman',
    match: /batman|bruce wayne|dark knight|gotham/i,
    egg: "I'm vengeance. Also, I'm adorable.",
    drop: 'cape-swoop',
    pet: 'batarang',
    hover: 'cape-glide',
  },
  {
    id: 'sonic',
    match: /sonic|hedgehog|tails|knuckles/i,
    egg: 'Gotta go fast! *spin dash*',
    drop: 'spin-dash',
    pet: 'ring-chime',
    hover: 'speed-vibe',
  },
  {
    id: 'wizard',
    match: /wizard|mage|sorcer|witch|harry potter|gandalf|merlin|magic/i,
    egg: 'Lumos! Expecto… productivity!',
    drop: 'magic-float',
    pet: 'sparkle-cast',
    hover: 'levitate',
  },
  {
    id: 'robot',
    match: /robot|android|bot|cyborg|mech|ai core/i,
    egg: 'BEEP BOOP. HUMOUR SUBROUTINE LOADED.',
    drop: 'mech-thud',
    pet: 'beep',
    hover: 'servo-hum',
  },
  {
    id: 'anime',
    match: /gojo|goku|luffy|zoro|tanjiro|nezuko|zenitsu|levi|eren|ichigo|saitama|anya|frieren|sailor/i,
    egg: 'Special move unlocked: dramatic landing pose!',
    drop: 'anime-landing',
    pet: 'sparkle',
    hover: 'aura-float',
  },
];

const DEFAULT_PROFILE = {
  id: 'nova',
  match: null,
  egg: 'You found me! ✦ Keep being awesome.',
  drop: 'soft-bounce',
  pet: 'happy',
  hover: 'float',
};

/* Per-profile status lines and particle glyphs. `status` keys mirror
 * setStatus(): thinking, working, waiting, error, celebrate. */
const STATUS_CAST = {
  spider:    { glyph: '✧', color: '#eefbff', status: { thinking: ['Spider-sense tingling…', 'Reading the room…'], working: ['Thwip! On it.', 'Slinging the checklist…'], waiting: ['Web held — check the approval inbox.', 'Your call, hero.'], error: ['Aww, web snapped.', 'That one didn’t stick.'], celebrate: ['Thwip-tastic! ✦', 'Mission accomplished!'] } },
  naruto:    { glyph: '✧', color: '#58cfff', status: { thinking: ['Shadow-thinking…', 'Believe it — almost there!'], working: ['Clone jutsu: deploy!', 'Working on it, dattebayo!'], waiting: ['Need your input — check the inbox.', 'Shadow clone is waiting on you!'], error: ['Whoa, that jutsu fizzled.', 'Believe it… next try.'], celebrate: ['Believe it! ✦', 'Victory dance!'] } },
  ironman:   { glyph: '✦', color: '#86eaff', status: { thinking: ['Running diagnostics…', 'J.A.R.V.I.S., analyse.'], working: ['Repulsors online — executing.', 'Fabricating the checklist.'], waiting: ['Approval required — check the inbox.', 'Awaiting your authorisation.'], error: ['Systems tripped a breaker.', 'Diagnostics flagged a snag.'], celebrate: ['Mission complete. ✦', 'Shall I frame that?'] } },
  batman:    { glyph: '◆', color: '#adb8d8', status: { thinking: ['Gathering intel…', 'Analysing the shadows…'], working: ['On patrol in the task queue.', 'Working quietly.'], waiting: ['The Bat-Signal is yours — check the inbox.', 'I need your decision.'], error: ['A setback. Recalibrating.', 'Even I miss sometimes.'], celebrate: ['Gotham is safe. ✦', 'Justice served.'] } },
  sonic:     { glyph: '✦', color: '#6dcdff', status: { thinking: ['Warming up…', 'Calculating the fastest route…'], working: ['Gotta go fast!', 'Speed-running the checklist!'], waiting: ['Need a ring of approval — check the inbox.', 'Waiting on you!'], error: ['Bonked a wall.', 'Too fast — recalibrating.'], celebrate: ['Way past cool! ✦', 'New record!'] } },
  wizard:    { glyph: '✦', color: '#e6a1ff', status: { thinking: ['Consulting the spellbook…', 'Scrying the answer…'], working: ['Casting the checklist spell.', 'Enchanting progress…'], waiting: ['A decision is needed — check the inbox.', 'Awaiting your incantation.'], error: ['The spell fizzled.', 'Miscast — one moment.'], celebrate: ['✨ Magnificent!', 'Accio victory!'] } },
  robot:     { glyph: '▣', color: '#69ecff', status: { thinking: ['PROCESSING.QUERY…', 'ANALYSING.INPUT…'], working: ['EXECUTING.TASK…', 'CHECKLIST.RUNNING…'], waiting: ['INPUT.REQUIRED — check the inbox.', 'AWAITING.APPROVAL…'], error: ['ERROR.ENCOUNTERED.', 'RETRY.PROTOCOL.READY.'], celebrate: ['SUCCESS.EXE ✦', 'TASK.COMPLETE.'] } },
  anime:     { glyph: '✦', color: '#f591fb', status: { thinking: ['Charging aura…', 'Reading the next panel…'], working: ['Training arc in progress…', 'Special move: checklist!'], waiting: ['Need your line — check the inbox.', 'Waiting for your cue!'], error: ['Nani?! That hit a snag.', 'Dramatic pause required.'], celebrate: ['Sugoi! ✦', 'Final form unlocked!'] } },
  nova:      { glyph: '✦', color: '#aa9aff', status: { thinking: ['Thinking…', 'Twinkling a thought…'], working: ['Working on it…', 'Checking things off…'], waiting: ['I need your input — check the approval inbox.', 'Waiting on your call ✦'], error: ['Hmm, that hit a snag.', 'A little hiccup — retrying.'], celebrate: ['Woohoo! ✦', 'We did it!'] } },
};
function castFor(profile) {
  return STATUS_CAST[profile?.id] || STATUS_CAST.nova;
}

export function companionProfile(bot) {
  // Only identity-ish fields: generic instructions often mention words like
  // "robot" or "wizard" without the character being one.
  const equipped = motionProfile(bot);
  const identities = { web:'spider', symbiote:'anime', ninja:'naruto', flight:'ironman', grapple:'batman', roll:'sonic', portal:'wizard', float:'wizard', jet:'robot', stretch:'anime', blade:'anime', thunder:'anime', smash:'anime', shield:'anime', shadow:'anime', arrow:'anime', chaos:'wizard', ice:'wizard' };
  if (equipped.key !== 'nova') return PROFILES.find(p => p.id === (identities[equipped.rig] || 'anime'));
  const hay = `${bot?.appearance?.character || ''} ${bot?.appearance?.top || ''} ${bot?.appearance?.outfit || ''} ${bot?.name || ''} ${bot?.tagline || ''}`;
  return PROFILES.find((p) => p.match && p.match.test(hay)) || DEFAULT_PROFILE;
}

const EGG_LINES = {
  nova: [
    '✦ Twinkle twinkle — I am the star of this chat.',
    'Psst… try assigning me a big task and watch the checklist work.',
    'You found the secret: I love being petted. 💜',
  ],
  spider: ['With great power comes great productivity.', 'My spider-sense is tingling… someone needs a checklist!'],
  naruto: ['Believe it!', 'One thousand years of… clicking!'],
  ironman: ['I am Iron Bot.', 'Powered by 100% recycled arc reactors.'],
  batman: ['I work in the shadows. And in the task queue.', 'Alfred, prepare the Bat-Checklist.'],
  sonic: ['Way past cool!', 'Speed run: inbox zero.'],
  wizard: ['Accio deliverables!', 'My beard is 40% CSS.'],
  robot: ['01001000 01001001 — that means hi!', 'Error 404: bad mood not found.'],
  anime: ['Nani?!', 'This is my final form — until the next animation.'],
};

function pickLine(profile) {
  const pool = EGG_LINES[profile.id] || EGG_LINES.nova;
  return pool[Math.floor(Math.random() * pool.length)];
}

function heartBurst(host, count = 5) {
  for (let i = 0; i < count; i++) {
    const h = document.createElement('span');
    h.className = 'companion-heart';
    h.textContent = i % 2 ? '✦' : '♥';
    h.style.setProperty('--hx', `${(Math.random() - 0.5) * 70}px`);
    h.style.setProperty('--hy', `${-30 - Math.random() * 50}px`);
    h.style.setProperty('--hd', `${0.7 + Math.random() * 0.5}s`);
    h.style.animationDelay = `${i * 45}ms`;
    host.appendChild(h);
    setTimeout(() => h.remove(), 1500);
  }
}

export function createCompanion({ host, getBot, getActivity, getSettings, playSound, getStreaming }) {
  if (!host) return null;
  let profile = DEFAULT_PROFILE;
  let status = 'idle';
  let bubbleTimer = 0;
  let petCount = 0;
  let petResetTimer = 0;
  let dragging = null;
  let eggRunning = false;
  let currentMotion = motionProfile({}, 'nova');

  const bubble = document.createElement('div');
  bubble.className = 'companion-bubble';
  bubble.setAttribute('role', 'status');
  bubble.setAttribute('aria-live', 'polite');
  host.appendChild(bubble);

  const stage = document.createElement('div');
  stage.className = 'companion-stage';
  stage.innerHTML = '<div class="companion-art"></div><div class="companion-fx" aria-hidden="true"></div>';
  host.appendChild(stage);
  const art = stage.querySelector('.companion-art');
  const fx = stage.querySelector('.companion-fx');
  host.tabIndex = 0;
  host.setAttribute('role', 'button');

  function say(text, ms = 2600) {
    clearTimeout(bubbleTimer);
    bubble.textContent = text;
    bubble.classList.add('show');
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), ms);
  }

  let flight;
  function resetDrag() {
    flight?.dispose();
    flight = null;
    const id = dragging?.id;
    dragging = null;
    if (id != null && host.hasPointerCapture(id)) host.releasePointerCapture(id);
    host.classList.remove('picked', 'dropping');
    delete host.dataset.dropAnim;
    host.style.removeProperty('--drag-x');
    host.style.removeProperty('--drag-y');
  }

  function applySettings() {
    const s = getSettings() || {};
    const on = s.companionEnabled !== false;
    host.classList.toggle('companion-off', !on);
    host.setAttribute('aria-hidden', on ? 'false' : 'true');
    const calm = s.reducedMotion === true || s.companionAnimations === false;
    host.classList.toggle('companion-calm', calm);
    host.tabIndex = on ? 0 : -1;
    if (!on || (calm && host.classList.contains('dropping'))) resetDrag();
    if (calm) fx.replaceChildren?.();
  }

  function setBot(bot) {
    profile = companionProfile(bot);
    currentMotion = motionProfile(bot, profile.id);
    const cast = castFor(profile);
    const idle = idleStyle(currentMotion.key);
    host.dataset.profile = profile.id;
    host.dataset.motion = currentMotion.key;
    host.dataset.glyph = currentMotion.glyph || cast.glyph;
    host.style.setProperty('--comp-accent', currentMotion.color || cast.color);
    host.style.setProperty('--comp-accent2', currentMotion.color2 || cast.color);
    host.style.setProperty('--idle-tilt', `${idle.tilt}deg`);
    host.style.setProperty('--idle-lift', `${idle.lift}px`);
    host.style.setProperty('--idle-sway', `${idle.sway}px`);
    host.style.setProperty('--idle-dur', `${idle.dur}s`);
    host.dataset.idleAnim = idle.anim || 'comp-idle';
    const sig = `${bot?.id || 'noru'}:${JSON.stringify(bot?.appearance || null)}`;
    if (art.dataset.sig !== sig) {
      if (flight) resetDrag();
      art.dataset.sig = sig;
      art.innerHTML = host.dataset.avatar || '';
    }
    host.setAttribute('aria-label', `${bot?.name || 'Nova'} companion — drag to pick up, click to pet`);
    host.title = `${bot?.name || 'Nova'} · click to pet, drag to pick up, double-click for a surprise`;
  }

  function setStatus(next) {
    status = next || 'idle';
    host.dataset.state = status;
    host.classList.toggle('is-thinking', status === 'thinking');
    host.classList.toggle('is-working', status === 'working');
    host.classList.toggle('is-waiting', status === 'waiting');
    host.classList.toggle('is-error', status === 'error');
    host.classList.toggle('is-celebrating', status === 'celebrate');
  }

  function react(kind) {
    const cls = `fx-${kind}`;
    host.classList.remove(cls);
    void host.offsetWidth;
    host.classList.add(cls);
    setTimeout(() => host.classList.remove(cls), 1400);
  }

  function glyphBurst(count = 6, glyph = '', color = '') {
    if (host.classList.contains('companion-calm')) return;
    const cast = castFor(profile);
    const g = glyph || currentMotion.glyph || cast.glyph;
    const c = color || currentMotion.color2 || cast.color;
    for (let i = 0; i < count; i++) {
      const s = document.createElement('span');
      s.className = 'companion-spark companion-glyph';
      s.textContent = g;
      s.style.setProperty('--sx', `${(Math.random() - 0.5) * 110}px`);
      s.style.setProperty('--sy', `${-34 - Math.random() * 70}px`);
      s.style.setProperty('--gcolor', c);
      s.style.animationDelay = `${i * 38}ms`;
      fx.appendChild(s);
      setTimeout(() => s.remove(), 1700);
    }
  }

  function statusFx(next) {
    if (host.classList.contains('companion-calm')) return;
    if (next === 'waiting') glyphBurst(4, '!', '#ffd75e');
    else if (next === 'error') glyphBurst(5, '×', '#ff8a8a');
    else if (next === 'celebrate') glyphBurst(8);
  }

  function pet() {
    if (eggRunning) return;
    react('pet');
    const petAnim = petStyle(currentMotion.key).anim;
    host.dataset.petAnim = petAnim;
    host.dataset.petChar = currentMotion.key;
    setTimeout(() => {
      if (host.dataset.petAnim === petAnim) delete host.dataset.petAnim;
      if (host.dataset.petChar === currentMotion.key) delete host.dataset.petChar;
    }, 900);
    heartBurst(fx, 4 + Math.floor(Math.random() * 3));
    if (!playSound?.(`pet.${profile.id}`, { category: 'character' })) {
      playSound?.('pet.happy', { category: 'character' });
    }
    petCount += 1;
    clearTimeout(petResetTimer);
    petResetTimer = setTimeout(() => (petCount = 0), 1800);
    if (petCount >= 4) {
      petCount = 0;
      egg();
      return;
    }
    const lines = {
      spider: ['Thwip!', 'Hehe, that tickles.', 'Your friendly neighbourhood companion!'],
      naruto: ['Believe it!', 'Hehe!', 'Dattebayo!'],
      ironman: ['Careful with the armour.', 'Repulsors at 3%.', 'J.A.R.V.I.S., log that.'],
      batman: ['…', 'Hmph. Acceptable.', 'I am the night.'],
      sonic: ['Ring get!', 'Gotta go fast!', 'Way past cool!'],
      wizard: ['✨ Sparkles!', 'A little charm goes a long way.', 'Lumos!'],
      robot: ['BEEP.', 'BOOP.', 'JOY.EXE RUNNING'],
      anime: ['Hehe!', 'Senpai noticed me!', '✨'],
      nova: ['Hehe ♥', 'That tickles!', '✦'],
    };
    const pool = lines[profile.id] || lines.nova;
    say(pool[Math.floor(Math.random() * pool.length)], 1700);
  }

  function egg() {
    if (eggRunning) return;
    eggRunning = true;
    host.classList.add('companion-egg');
    host.dataset.eggAnim = currentMotion.key;
    host.dataset.eggAnimName = eggStyle(currentMotion.key).anim;
    say(pickLine(profile), 3400);
    if (!playSound?.(`egg.${profile.id}`, { category: 'character' })) {
      playSound?.('egg.sparkle', { category: 'character' });
    }
    const eggGlyphs = [currentMotion.glyph || '✦', '★', '✧', '♥'];
    for (let i = 0; i < 10; i++) {
      if (host.classList.contains('companion-calm')) break;
      const s = document.createElement('span');
      s.className = `companion-spark companion-glyph${i % 3 === 1 ? ' companion-spark-alt' : ''}`;
      s.textContent = eggGlyphs[i % eggGlyphs.length];
      s.style.setProperty('--sx', `${(Math.random() - 0.5) * 130}px`);
      s.style.setProperty('--sy', `${-40 - Math.random() * 80}px`);
      s.style.setProperty('--gcolor', i % 2 ? (currentMotion.color2 || '#ffe27a') : (currentMotion.color || '#ffe27a'));
      s.style.animationDelay = `${i * 35}ms`;
      fx.appendChild(s);
      setTimeout(() => s.remove(), 1800);
    }
    setTimeout(() => {
      eggRunning = false;
      host.classList.remove('companion-egg');
      delete host.dataset.eggAnim;
      delete host.dataset.eggAnimName;
    }, 1800);
  }

  /* ---- pointer: pick up / drag / drop / pet ---- */
  host.addEventListener('pointerdown', (e) => {
    if (getSettings()?.companionEnabled === false) return;
    if (dragging || (e.button !== undefined && e.button !== 0)) return;
    resetDrag();
    const rect = host.getBoundingClientRect();
    dragging = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      vx: 0, vy: 0, lastX:e.clientX, lastY:e.clientY, lastTime:e.timeStamp,
      moved: false,
      downAt: Date.now(),
      originX: rect.left + rect.width / 2,
      originY: rect.top + rect.height / 2,
      w: rect.width,
      h: rect.height,
    };
    try {
      host.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    e.preventDefault();
  });

  host.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== dragging.id) return;
    const dx = e.clientX - dragging.startX;
    const dy = e.clientY - dragging.startY;
    if (!dragging.moved && Math.hypot(dx, dy) > 6) {
      dragging.moved = true;
      host.classList.add('picked');
      host.dataset.dropAnim = profile.drop;
      bubble.classList.remove('show');
      currentMotion = motionProfile(getBot?.(), profile.id);
      flight=liftCompanion(host,stage,currentMotion,host.classList.contains('companion-calm'));
      playSound?.('pick.up', { category: 'character' });
      playSound?.(`move.${currentMotion.rig}`, { category: 'character', gain: 0.75 });
    }
    if (!dragging.moved) return;
    const d = dragging;
    const dt = Math.max(10,e.timeStamp-d.lastTime);
    const speed = distance => Math.max(-1250,Math.min(1250,distance*1000/dt));
    d.vx = 0.35*d.vx+0.65*speed(e.clientX-d.lastX);
    d.vy = 0.35*d.vy+0.65*speed(e.clientY-d.lastY);
    d.lastX=e.clientX; d.lastY=e.clientY; d.lastTime=e.timeStamp;
    host.style.setProperty('--drag-x', `${dx}px`);
    host.style.setProperty('--drag-y', `${dy}px`);
    flight.hold(d.originX+dx,d.originY+dy,d.vx);
  });

  function endDrag(e) {
    if (!dragging || (e && e.pointerId !== dragging.id)) return;
    const d = dragging;
    dragging = null;
    try {
      host.releasePointerCapture(d.id);
    } catch {
      /* ignore */
    }
    if (!d.moved) {
      if (Date.now() - d.downAt < 600) pet();
      return;
    }
    host.classList.add('dropping');
    // Dock the anchor while the stage itself is flying back in its viewport layer.
    host.style.setProperty('--drag-x', '0px');
    host.style.setProperty('--drag-y', '0px');
    const momentum = Math.max(0,1-(e.timeStamp-d.lastTime)/100);
    flight.release(d.vx*momentum,d.vy*momentum,() => {
      playSound?.('drop.thud',{ category:'character', gain:0.8 });
      playSound?.(`land.${currentMotion.rig}`, { category:'character', gain:0.85 });
    },resetDrag);
  }
  host.addEventListener('pointerup', endDrag);
  for (const event of ['pointercancel', 'lostpointercapture']) {
    host.addEventListener(event, e => { if (dragging?.id === e.pointerId) resetDrag(); });
  }
  host.addEventListener('dblclick', (e) => {
    e.preventDefault();
    if (getSettings()?.companionEnabled === false) return;
    egg();
  });
  host.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (getSettings()?.companionEnabled === false) return;
    if (e.shiftKey) egg();
    else pet();
  });

  /* ---- status polling (drives real AI status reactions) ---- */
  let lastStatus = 'idle';
  function refreshStatus() {
    applySettings();
    const bot = getBot?.();
    if (bot) setBot(bot);
    let next = 'idle';
    const act = getActivity?.(bot?.id);
    const streaming = !!getStreaming?.();
    if (act?.state === 'thinking') next = 'thinking';
    else if (act?.state === 'working' || act?.state === 'tool') next = 'working';
    else if (act?.state === 'waiting') next = 'waiting';
    else if (act?.state === 'error') next = 'error';
    else if (streaming) next = 'thinking';
    if (next !== lastStatus || status !== next) {
      const lines = castFor(profile).status?.[next];
      const pickStatus = () => (lines?.length ? lines[Math.floor(Math.random() * lines.length)] : '');
      if (next === 'waiting' && lastStatus !== 'waiting') say(pickStatus() || 'I need your input — check the approval inbox.', 2600);
      if (next === 'thinking' && lastStatus === 'idle') say(pickStatus() || 'Thinking…', 1500);
      if (next === 'working' && lastStatus === 'idle') {
        const line = pickStatus();
        if (line) say(line, 1500);
      }
      if (next === 'error' && lastStatus !== 'error') say(pickStatus() || 'Hmm, that hit a snag.', 2200);
      if (next !== lastStatus) statusFx(next);
      lastStatus = next;
      setStatus(next);
    }
  }
  setInterval(refreshStatus, 700);
  refreshStatus();

  return {
    refresh: refreshStatus,
    setBot,
    setStatus,
    say,
    egg,
    pet,
    celebrate() {
      setStatus('celebrate');
      const lines = castFor(profile).status?.celebrate;
      say(lines?.length ? lines[Math.floor(Math.random() * lines.length)] : 'Woohoo! ✦', 2000);
      react('celebrate');
      heartBurst(fx, 8);
      glyphBurst(8);
      playSound?.('status.celebrate', { category: 'character' });
      setTimeout(() => refreshStatus(), 2200);
    },
    getProfile: () => profile,
  };
}
