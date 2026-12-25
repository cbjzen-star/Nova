import { CHARACTER_PRESETS } from './look.js';

// Rig, accent, travel time (ms), lift (px). Equipment takes precedence over a nickname.
const moves = {
  spiderman: ['web','#eefbff',800,122], venom: ['symbiote','#af91ff',680,85],
  naruto: ['ninja','#58cfff',560,20], gojo: ['portal','#a786ff',800,75],
  goku: ['flight','#ffcb5e',630,118], luffy: ['stretch','#ff846f',800,140],
  zoro: ['blade','#7ef0a8',450,28], tanjiro: ['wave','#53d6ff',730,54],
  nezuko: ['leap','#ff99bb',780,96], zenitsu: ['thunder','#ffe059',330,16],
  levi: ['grapple','#cce8e0',570,90], eren: ['grapple','#8ad2ae',700,130],
  ichigo: ['blade','#f66d65',520,42], sailormoon: ['float','#ffe298',1040,72],
  saitama: ['smash','#ffce4b',490,134], anya: ['skip','#ffabc9',1020,48],
  frieren: ['ice','#bffbef',1200,86], light: ['stride','#eee1c2',990,15],
  ironman: ['flight','#86eaff',820,90], captain: ['shield','#84aeff',740,76],
  thor: ['thunder','#9abfff',720,180], hulk: ['smash','#85f76b',920,195],
  panther: ['shadow','#b47bff',530,84], strange: ['portal','#ffa646',740,52],
  wolverine: ['blade','#ffe691',570,60], deadpool: ['roll','#ff637c',930,112],
  thanos: ['portal','#ab89ff',930,81], loki: ['portal','#87fa9f',680,42],
  blackwidow: ['roll','#ef6e66',650,90], hawkeye: ['arrow','#d5b0ff',760,88],
  scarlet: ['chaos','#ff526b',940,105], starlord: ['flight','#ff9652',640,58],
  batman: ['grapple','#adb8d8',950,140], sonic: ['roll','#6dcdff',470,30],
  wizard: ['portal','#e6a1ff',870,64], robot: ['jet','#69ecff',1050,70],
  anime: ['wave','#f591fb',790,54], nova: ['skip','#aa9aff',870,32],
};

/* Per-character choreography.
 * path   — return-to-composer movement (web-swing, symbiote tendrils, portals, clones...)
 * tether — attachment visual during cast/return (web, tendril, stretch, cable, grapple, arrow)
 * fx     — signature cast / impact effect class
 * trail  — particle style emitted during flight
 * wall   — how the character reacts when thrown into a wall/ceiling
 * land   — landing animation style before the return cast
 * phase  — bespoke mid-return phase label ('' keeps standard phases)
 */
const FLAIR = {
  gojo:      { glyph: '✦', color2: '#e6dcff', path: 'portal', fx: 'infinity', trail: 'glyph', wall: 'phase', land: 'float', arc: 1.08, spin: 0.35, echo: 1, phase: 'warp', idle: { tilt: 2, lift: 5, sway: 2, dur: 4.4 } },
  naruto:    { glyph: '✧', color2: '#ffb15e', path: 'blink', fx: 'smoke', trail: 'leaf', wall: 'kick', land: 'crouch', zig: 12, echo: 1, echoes: 2, phase: 'blink', idle: { tilt: 4, lift: 6, sway: 3, dur: 1.5 } },
  goku:      { glyph: '☀', color2: '#ff7a3c', path: 'nimbus', fx: 'cloud', trail: 'spark', wall: 'kick', land: 'crouch', arc: 1.12, spin: 0.5, zig: 8, phase: 'nimbus', idle: { tilt: 3, lift: 7, sway: 2, dur: 1.9 } },
  luffy:     { glyph: '♥', color2: '#ffd75e', path: 'rubber', tether: 'stretch', fx: 'rubber', trail: 'glyph', wall: 'bounce', land: 'bounce', arc: 1.05, stretch: 1.35, phase: 'stretch', idle: { tilt: 5, lift: 6, sway: 4, dur: 2.1 } },
  zoro:      { glyph: '⚔', color2: '#e8f0ea', path: 'slash', fx: 'slash', trail: 'slash', wall: 'kick', land: 'slide', spin: 0.8, echo: 1, phase: 'slash', idle: { tilt: 1.5, lift: 3, sway: 1, dur: 2.8 } },
  tanjiro:   { glyph: '❀', color2: '#9be8ff', path: 'slash', fx: 'flame', trail: 'petal', wall: 'slide', land: 'crouch', arc: 1.1, spin: 0.6, phase: 'slash', idle: { tilt: 3, lift: 4, sway: 2, dur: 2.6 } },
  nezuko:    { glyph: '❀', color2: '#ffe0ee', path: 'leap', fx: 'blossom', trail: 'petal', wall: 'kick', land: 'crouch', arc: 1.18, echo: 1, phase: 'hop', idle: { tilt: 4, lift: 5, sway: 5, dur: 2.2 } },
  zenitsu:   { glyph: 'ϟ', color2: '#fff3b0', path: 'flash', fx: 'bolt', trail: 'bolt', wall: 'kick', land: 'skid', zig: 20, echo: 2, phase: 'flash', idle: { tilt: 2, lift: 4, sway: 1, dur: 1.1 } },
  levi:      { glyph: '⚔', color2: '#9fd6c4', path: 'grapple', tether: 'cable', fx: 'slash', trail: 'dust', wall: 'cling', land: 'crouch', spin: 1.3, phase: 'slash', idle: { tilt: 1, lift: 2, sway: 0.5, dur: 3.2 } },
  eren:      { glyph: 'ϟ', color2: '#5fa87e', path: 'titan', tether: 'cable', fx: 'steam', trail: 'ember', wall: 'cling', land: 'heavy', spin: 1.6, phase: 'slash', idle: { tilt: 2, lift: 4, sway: 1, dur: 2.4 } },
  ichigo:    { glyph: '☾', color2: '#201f2b', path: 'slash', fx: 'getsuga', trail: 'slash', wall: 'slide', land: 'crouch', zig: 10, spin: 0.8, echo: 1, phase: 'flash', idle: { tilt: 2, lift: 3, sway: 1.5, dur: 1.8 } },
  sailormoon:{ glyph: '☾', color2: '#ff8fb8', path: 'ribbon', fx: 'moon', trail: 'moon', wall: 'phase', land: 'float', arc: 1.2, spin: 0.4, phase: 'twirl', idle: { tilt: 2, lift: 6, sway: 3, dur: 3.6 } },
  saitama:   { glyph: '✊', color2: '#fff4e6', path: 'smash', fx: 'impact', trail: 'dust', wall: 'bounce', land: 'crater', arc: 0.6, stretch: 1.2, echo: 1, phase: 'punch', idle: { tilt: 0.5, lift: 1, sway: 0, dur: 5.2 } },
  anya:      { glyph: '★', color2: '#ffd75e', path: 'skip', fx: 'star', trail: 'star', wall: 'kick', land: 'hop', zig: 8, spin: 0.25, phase: 'hop', idle: { tilt: 6, lift: 7, sway: 5, dur: 1.3 } },
  frieren:   { glyph: '❄', color2: '#e9dcff', path: 'ice', fx: 'ice', trail: 'shard', wall: 'phase', land: 'float', arc: 1.22, spin: 0.3, phase: 'glide', idle: { tilt: 1.5, lift: 6, sway: 2, dur: 4.8 } },
  light:     { glyph: '◆', color2: '#9a6b3f', path: 'stride', fx: 'page', trail: 'paper', wall: 'slide', land: 'step', zig: 3, phase: 'step', idle: { tilt: 0.8, lift: 2, sway: 0.5, dur: 4.2 } },
  ironman:   { glyph: '✦', color2: '#ffcb5e', path: 'rocket', fx: 'thruster', trail: 'spark', wall: 'slide', land: 'hover', arc: 0.8, spin: 0.45, phase: 'boost', idle: { tilt: 1.5, lift: 5, sway: 1, dur: 2.0 } },
  spiderman: { glyph: '✧', color2: '#7fa8ff', path: 'web', tether: 'web', fx: 'web', trail: 'glyph', wall: 'cling', land: 'superhero', arc: 1.16, spin: 0.9, phase: '', idle: { tilt: 5, lift: 4, sway: 3, dur: 2.6 } },
  captain:   { glyph: '★', color2: '#e8eef5', path: 'shield', fx: 'shield', trail: 'star', wall: 'bounce', land: 'crouch', spin: 1.0, phase: 'ricochet', idle: { tilt: 1.5, lift: 3, sway: 1, dur: 2.8 } },
  thor:      { glyph: 'ϟ', color2: '#fff3b0', path: 'hammer', fx: 'bolt', trail: 'bolt', wall: 'kick', land: 'crater', arc: 1.15, spin: 0.7, zig: 16, echo: 1, phase: 'storm', idle: { tilt: 2.5, lift: 5, sway: 1.5, dur: 2.2 } },
  hulk:      { glyph: '✊', color2: '#3f7a32', path: 'smash', fx: 'rubble', trail: 'dust', wall: 'bounce', land: 'crater', arc: 0.75, spin: 0.2, phase: 'smash', idle: { tilt: 3, lift: 3, sway: 2, dur: 1.6 } },
  panther:   { glyph: '✧', color2: '#8f6bff', path: 'shadow', fx: 'claw', trail: 'shadow', wall: 'cling', land: 'crouch', spin: 1.2, phase: 'prowl', idle: { tilt: 3, lift: 4, sway: 4, dur: 2.0 } },
  strange:   { glyph: '✺', color2: '#ffd75e', path: 'portal', fx: 'mystic', trail: 'glyph', wall: 'phase', land: 'float', arc: 1.0, spin: 1.4, echo: 2, phase: 'warp', idle: { tilt: 2, lift: 5, sway: 2, dur: 3.8 } },
  wolverine: { glyph: '⚔', color2: '#fff6d6', path: 'slash', fx: 'claw', trail: 'slash', wall: 'kick', land: 'crouch', spin: 1.8, echo: 2, phase: 'slash', idle: { tilt: 2, lift: 3, sway: 1, dur: 1.7 } },
  deadpool:  { glyph: '♦', color2: '#26262e', path: 'roll', fx: 'smoke', trail: 'glyph', wall: 'bounce', land: 'roll', arc: 1.1, spin: 2.0, echo: 1, phase: 'flip', idle: { tilt: 5, lift: 5, sway: 4, dur: 1.6 } },
  thanos:    { glyph: '✦', color2: '#ffd75e', path: 'portal', fx: 'infinity', trail: 'dust', wall: 'phase', land: 'heavy', arc: 1.0, spin: 0.6, echo: 2, phase: 'warp', idle: { tilt: 1.5, lift: 3, sway: 1, dur: 4.6 } },
  loki:      { glyph: '⌘', color2: '#e8c34a', path: 'portal', fx: 'illusion', trail: 'glyph', wall: 'phase', land: 'twirl', spin: 0.9, echo: 2, phase: 'warp', idle: { tilt: 2.5, lift: 4, sway: 2.5, dur: 2.9 } },
  blackwidow:{ glyph: '✧', color2: '#e0435a', path: 'roll', fx: 'bite', trail: 'spark', wall: 'kick', land: 'roll', arc: 1.0, spin: 1.5, phase: 'flip', idle: { tilt: 2, lift: 3, sway: 2, dur: 2.3 } },
  hawkeye:   { glyph: '➶', color2: '#c9a23a', path: 'grapple', tether: 'arrow', fx: 'arrow', trail: 'arrow', wall: 'kick', land: 'crouch', zig: 5, spin: 0.8, phase: 'volley', idle: { tilt: 1.5, lift: 3, sway: 1, dur: 3.0 } },
  scarlet:   { glyph: '✦', color2: '#ffc0c8', path: 'chaos', fx: 'hex', trail: 'ember', wall: 'phase', land: 'float', arc: 1.15, spin: 0.7, echo: 1, phase: 'hex', idle: { tilt: 2, lift: 7, sway: 3, dur: 3.4 } },
  venom:     { glyph: '◆', color2: '#d7d0ff', path: 'tendril', tether: 'tendril', fx: 'symbiote', trail: 'slime', wall: 'cling', land: 'crouch', zig: 15, spin: 0.6, phase: 'lash', idle: { tilt: 4, lift: 4, sway: 4, dur: 1.9 } },
  starlord:  { glyph: '✧', color2: '#ffd75e', path: 'rocket', fx: 'blaster', trail: 'star', wall: 'slide', land: 'hover', arc: 0.9, spin: 0.3, phase: 'boost', idle: { tilt: 3, lift: 4, sway: 4, dur: 1.4 } },
  batman:    { glyph: '◆', color2: '#6f7ea8', path: 'glide', tether: 'grapple', fx: 'cape', trail: 'glyph', wall: 'cling', land: 'crouch', arc: 0.85, spin: 0.5, phase: 'glide', idle: { tilt: 1.5, lift: 3, sway: 1, dur: 3.4 } },
  sonic:     { glyph: '✦', color2: '#ffe27a', path: 'speed', fx: 'ring', trail: 'ring', wall: 'kick', land: 'skid', spin: 1.2, echo: 2, phase: 'loop', idle: { tilt: 4, lift: 4, sway: 2, dur: 1.2 } },
  wizard:    { glyph: '✦', color2: '#ffd75e', path: 'portal', fx: 'magic', trail: 'star', wall: 'phase', land: 'float', arc: 1.15, spin: 0.5, phase: 'warp', idle: { tilt: 2, lift: 6, sway: 2, dur: 3.8 } },
  robot:     { glyph: '▣', color2: '#d7e8ec', path: 'jet', fx: 'scan', trail: 'spark', wall: 'slide', land: 'servo', phase: 'boost', idle: { tilt: 1, lift: 3, sway: 0.5, dur: 1.4 } },
  anime:     { glyph: '✦', color2: '#ffd75e', path: 'ribbon', fx: 'sparkle', trail: 'star', wall: 'kick', land: 'hop', arc: 1.1, spin: 0.7, phase: 'twirl', idle: { tilt: 3, lift: 6, sway: 2, dur: 1.7 } },
  nova:      { glyph: '✦', color2: '#e6dcff', path: 'skip', fx: 'star', trail: 'star', wall: 'phase', land: 'hop', arc: 1.1, spin: 0.4, phase: 'hop', idle: { tilt: 3, lift: 5, sway: 2, dur: 2.6 } },
};
const DEFAULT_FLAIR = { glyph: '✦', color2: '#e6dcff', path: 'arc', fx: 'spark', trail: 'glyph', wall: 'kick', land: 'crouch', arc: 1, spin: 0.5, idle: { tilt: 2, lift: 4, sway: 2, dur: 2.8 } };
export function idleStyle(key) {
  const k = FLAIR[key] ? key : 'nova';
  const f = FLAIR[k] || FLAIR.nova || DEFAULT_FLAIR;
  return { ...f.idle, anim: `comp-idle-${k}` };
}
export function petStyle(key) {
  const k = FLAIR[key] ? key : 'nova';
  return { anim: `comp-pet-${k}`, key: k };
}
export function eggStyle(key) {
  const k = FLAIR[key] ? key : 'nova';
  return { anim: `comp-egg-${k}`, key: k };
}

const pieces = Object.entries(CHARACTER_PRESETS);
export function motionProfile(bot, fallback = 'nova') {
  const a = bot?.appearance || {};
  const gear = pieces.find(([,p]) => a.top && a.top !== 'none' && p.apply.top === a.top)
    || pieces.find(([,p]) => a.outfit && a.outfit !== 'none' && p.apply.outfit === a.outfit);
  const key = Object.hasOwn(moves, a.character) ? a.character :
    gear?.[0] || (fallback === 'spider' ? 'spiderman' : fallback);
  const [rig, color, duration, lift] = moves[key] || moves.nova;
  const f = FLAIR[key] || FLAIR.nova || DEFAULT_FLAIR;
  return {
    key, rig, color, duration, lift,
    glyph: f.glyph, color2: f.color2,
    path: f.path || 'arc', tether: f.tether || 'none',
    fx: f.fx || 'spark', trail: f.trail || 'glyph',
    wall: f.wall || 'kick', land: f.land || 'crouch',
    arc: f.arc ?? 1, spin: f.spin ?? 0, zig: f.zig || 0,
    echo: f.echo || 0, echoes: f.echoes || 0, stretch: f.stretch || 0, phase: f.phase || '',
  };
}

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = t => t*t*(3-2*t);

const LAND_DUR = {
  superhero: 200, crouch: 210, heavy: 260, crater: 260, bounce: 280, roll: 260,
  hover: 260, float: 280, skid: 240, slide: 240, step: 200, servo: 200, twirl: 260, hop: 240,
};

// Move the actual SVG to a noninteractive viewport layer. The original
// button maintains pointer capture and remains the live layout anchor.
export function liftCompanion(host, stage, motion, calm) {
  const {rig,color,lift,duration} = motion;
  const glyph = motion.glyph || '';
  const color2 = motion.color2 || color;
  const path = motion.path || 'arc';
  const tetherKind = motion.tether || 'none';
  const fxKind = motion.fx || 'spark';
  const trailKind = motion.trail || 'glyph';
  const wallMode = motion.wall || 'kick';
  const landStyle = motion.land || 'crouch';
  const layer = document.createElement('div');
  layer.className = 'companion-flight';
  layer.dataset.rig = rig;
  layer.dataset.char = motion.key || rig;
  layer.dataset.path = path;
  layer.dataset.fx = fxKind;
  layer.dataset.trail = trailKind;
  layer.dataset.land = landStyle;
  layer.setAttribute('aria-hidden','true');
  layer.style.setProperty('--trail',color);
  layer.style.setProperty('--trail2',color2);
  const line = document.createElement('div');
  line.className = 'return-line';
  if (tetherKind !== 'web') line.style.display = 'none';
  layer.append(line,stage);
  document.body.append(layer);
  const art = stage.querySelector('.companion-art');
  let raf, x, y, dir = 1, wispAt = 0, echoStep = 0, wisps = 0, echoes = 0, trailAt = 0, slashAt = 0;
  let tetherSvg = null, tetherPaths = [], portalSrc = null, portalDst = null, shieldEl = null, smashFx = false;
  const fxEls = [];

  function phase(name) {
    if (layer.dataset.phase === name) return;
    host.dataset.phase = layer.dataset.phase = name;
  }
  function pose(px,py,angle=0,sx=1,sy=1,arms=[0,0],legs=[0,0]) {
    x = clamp(px,39,innerWidth-39);
    y = clamp(py,34,innerHeight-32);
    stage.style.transform = 'translate3d('+(x-39)+'px,'+(y-31)+'px,0)';
    if(calm) return;
    art.style.transform = 'rotate('+angle+'deg) scale('+sx+','+sy+')';
    for (const [i,v] of [...arms,...legs].entries()) stage.style.setProperty('--joint'+i,v+'deg');
  }
  function spawn(cls, { text = '', html = '', vars = {} } = {}) {
    if (calm) return null;
    const el = document.createElement('div');
    el.className = cls;
    if (text) el.textContent = text;
    if (html) el.innerHTML = html;
    for (const k in vars) if (vars[k] !== undefined) el.style.setProperty(k, String(vars[k]));
    layer.append(el);
    fxEls.push(el);
    if (fxEls.length > 120) { const old = fxEls.shift(); try { old?.remove?.(); } catch { /* ignore */ } }
    return el;
  }
  function makeSvg(tag, cls) {
    const el = typeof document.createElementNS === 'function'
      ? document.createElementNS('http://www.w3.org/2000/svg', tag)
      : document.createElement(tag);
    if (cls) el.setAttribute('class', cls);
    return el;
  }
  function wisp(px,py) {
    if (calm || !glyph || wisps >= 42) return;
    wisps++;
    const w = document.createElement('span');
    w.className = 'companion-wisp';
    w.textContent = glyph;
    w.style.left = px+'px';
    w.style.top = py+'px';
    w.style.setProperty('--wx', (Math.random()*28-14)+'px');
    w.style.setProperty('--wy', (8+Math.random()*22)+'px');
    w.style.setProperty('--wd', (0.42+Math.random()*0.36)+'s');
    w.style.setProperty('--wc', Math.random() < 0.45 ? color2 : color);
    layer.append(w);
  }
  function echoAt(px,py,angle) {
    if (calm || echoes >= 4 || typeof art.innerHTML !== 'string' || !art.innerHTML) return;
    echoes++;
    const e = document.createElement('div');
    e.className = 'companion-echo';
    e.style.left = px+'px';
    e.style.top = py+'px';
    e.style.setProperty('--ec', color2);
    e.dataset.char = motion.key || rig;
    e.innerHTML = '<div class="companion-art" style="transform:rotate('+angle+'deg)">' + art.innerHTML + '</div>';
    layer.append(e);
  }
  function trailText(kind) {
    if (kind === 'glyph') return glyph;
    if (kind === 'slime') return Math.random() < 0.45 ? '●' : '◆';
    if (kind === 'petal') return Math.random() < 0.5 ? '❀' : '✿';
    if (kind === 'bolt' || kind === 'ember') return 'ϟ';
    if (kind === 'star' || kind === 'moon') return glyph;
    if (kind === 'ring') return '◎';
    if (kind === 'shard') return '❄';
    if (kind === 'paper') return '▤';
    if (kind === 'leaf') return '❧';
    if (kind === 'arrow') return '➶';
    if (kind === 'shadow') return '◆';
    if (kind === 'slash') return '／';
    if (kind === 'dust') return '•';
    return glyph || '✦';
  }
  function emitTrail(px,py,angle=0) {
    if (calm) return;
    spawn('companion-trailpart kind-'+trailKind, {
      text: trailText(trailKind),
      vars: {
        left: px+'px', top: py+'px',
        '--tx': (Math.random()*38-19)+'px',
        '--ty': (8+Math.random()*26)+'px',
        '--rot': (angle + Math.random()*140-70)+'deg',
        '--tc': Math.random() < 0.45 ? color2 : color,
        '--td': (0.46+Math.random()*0.35)+'s',
      },
    });
  }
  function wallFx(px,py,side) {
    spawn('companion-wallhit wall-'+wallMode, {
      vars: { left: px+'px', top: py+'px', '--side': side, '--wc': color, '--wc2': color2 },
    });
  }
  function landFx(px,py) {
    spawn('companion-landfx land-'+landStyle, {
      vars: { left: px+'px', top: py+'px', '--lc': color, '--lc2': color2 },
    });
  }
  function emitSlash(px,py,angle) {
    if (calm || timeGap(slashAt) < 90) return;
    slashAt = nowMs();
    spawn('companion-slash fx-'+fxKind, {
      vars: { left: px+'px', top: py+'px', '--sc': color, '--sc2': color2, '--sa': (angle + (dir > 0 ? -55 : 55))+'deg' },
    });
  }
  function nowMs() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }
  function timeGap(last) { return nowMs() - last; }
  function anchorFor(hx,hy,anchorY) {
    if (tetherKind === 'tendril' || tetherKind === 'stretch') return [hx, hy + 4];
    return [hx, anchorY];
  }
  function ensureTether() {
    if (tetherSvg || calm || tetherKind === 'none' || tetherKind === 'web') return;
    tetherSvg = makeSvg('svg', 'companion-tethers');
    tetherSvg.setAttribute('width', innerWidth);
    tetherSvg.setAttribute('height', innerHeight);
    tetherSvg.setAttribute('viewBox', '0 0 '+innerWidth+' '+innerHeight);
    layer.append(tetherSvg);
    const count = tetherKind === 'tendril' ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const p = makeSvg('path', 'tether-path t'+i+' kind-'+tetherKind);
      p.setAttribute('fill','none');
      p.setAttribute('stroke', i === 1 ? color2 : color);
      p.setAttribute('stroke-width', String(tetherKind === 'tendril' ? (i === 0 ? 6 : i === 1 ? 4 : 2.5) : tetherKind === 'stretch' ? 7 : tetherKind === 'chain' || tetherKind === 'cable' ? 3 : 2));
      p.setAttribute('stroke-linecap','round');
      tetherSvg.append(p);
      tetherPaths.push(p);
    }
  }
  // Draw an elastic/prehensile tether from the character (cx,cy) toward its
  // anchor (ax,ay). `reach` is how far the attachment point should extend
  // (0..1), and q (0..1) grows the drawn strand from the character outward.
  function drawTether(cx,cy,ax,ay,q,time,u,reach=1) {
    if (calm || tetherKind === 'none' || tetherKind === 'web') return;
    ensureTether();
    if (!tetherSvg || !tetherPaths.length) return;
    const grow = clamp(q, 0, 1);
    const fx2 = mix(cx, ax, clamp(reach, 0, 1));
    const fy2 = mix(cy, ay, clamp(reach, 0, 1));
    const ex = mix(cx, fx2, grow), ey = mix(cy, fy2, grow);
    const dx = ex - cx, dy = ey - cy;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    if (tetherKind === 'tendril') {
      for (let i = 0; i < tetherPaths.length; i++) {
        const side = (i - 1) * 10;
        const amp = (18 + 10 * Math.sin(u * Math.PI) + reach * 4) * (i === 0 ? 1 : i === 1 ? 0.72 : 0.48);
        const w1 = Math.sin(time * 0.011 + i * 2.2 + u * 8) * amp;
        const w2 = Math.cos(time * 0.009 + i * 1.7 + u * 7) * amp * 0.8;
        const c1x = cx + dx * 0.30 + nx * w1, c1y = cy + dy * 0.30 + ny * w1;
        const c2x = cx + dx * 0.68 - nx * w2, c2y = cy + dy * 0.68 - ny * w2;
        tetherPaths[i].setAttribute('d', 'M '+cx+' '+cy+' C '+c1x+' '+c1y+' '+c2x+' '+c2y+' '+(ex + nx * side)+' '+(ey + ny * side));
      }
      return;
    }
    if (tetherKind === 'stretch') {
      const wob = Math.sin(time * 0.014 + u * 16) * 14;
      const mx = (cx + ex) / 2 + nx * wob, my = (cy + ey) / 2 + ny * wob;
      tetherPaths[0].setAttribute('d', 'M '+cx+' '+cy+' Q '+mx+' '+my+' '+ex+' '+ey);
      return;
    }
    if (tetherKind === 'arrow') {
      tetherPaths[0].setAttribute('d', 'M '+cx+' '+cy+' L '+ex+' '+ey);
      return;
    }
    const slack = Math.sin(Math.PI * grow) * (tetherKind === 'grapple' ? 5 : 7);
    const mx = (cx + ex) / 2 + nx * slack, my = (cy + ey) / 2 + ny * slack;
    tetherPaths[0].setAttribute('d', 'M '+cx+' '+cy+' Q '+mx+' '+my+' '+ex+' '+ey);
  }
  function openPortals(hx,hy,fx,fy) {
    if (calm || portalSrc) return;
    portalSrc = spawn('companion-portal src', {
      vars: { left: fx+'px', top: (fy - 6)+'px', '--pc': color, '--pc2': color2, '--pr': '42px' },
    });
    portalDst = spawn('companion-portal dst', {
      vars: { left: hx+'px', top: (hy - 6)+'px', '--pc': color, '--pc2': color2, '--pr': '48px' },
    });
  }
  function beginCast(hx,hy,fx,fy) {
    if (calm) return;
    if (path === 'portal') openPortals(hx,hy,fx,fy);
    if (path === 'shield' && !shieldEl) {
      shieldEl = spawn('companion-shield-disc', {
        vars: { left: hx+'px', top: hy+'px', '--sc': color, '--sc2': color2 },
      });
    }
    if (path === 'shadow') {
      spawn('companion-shadowpool', { vars: { left: fx+'px', top: fy+'px', '--sc': color, '--sc2': color2 } });
    }
    if (path === 'smash') {
      spawn('companion-charge', { vars: { left: fx+'px', top: fy+'px', '--sc': color } });
    }
    spawn('companion-castfx kind-'+path, {
      text: glyph,
      vars: { left: fx+'px', top: fy+'px', '--cc': color, '--cc2': color2 },
    });
    if (tetherKind !== 'none' && tetherKind !== 'web') ensureTether();
  }
  function hold(px,py,vx) {
    phase('held');
    pose(px,py,clamp(-vx/55,-22,22),0.98,1.04,[79,-79],[-19,19]);
  }
  function fire(tx,ty,p) {
    const ax = x + dir*24, ay = y - 8;
    line.style.cssText = 'left:'+ax+'px;top:'+ay+'px;width:'+Math.hypot(tx-ax,ty-ay)*p+'px;transform:rotate('+Math.atan2(ty-ay,tx-ax)+'rad)';
  }
  function release(vx,vy,onImpact,done) {
    if(calm) return done();
    let last = performance.now(), fallStart = last, start = last, fx = x, fy = y;
    let castBegun = false, impacted = false, clingUntil = 0, lastWallTick = -1000, lastWallSide = 0;
    let lastSlashTick = last, lastEchoSeg = -1;
    const tetherOn = tetherKind !== 'none';
    const baseWind = tetherOn ? 640 : (rig === 'ninja' || rig === 'portal' ? 510 : 320);
    const windup = motion.phase === 'flash' || motion.key === 'zenitsu' ? Math.max(360, baseWind - 60) : baseWind;
    const arcMul = motion.arc || 1;
    const spin = motion.spin || 0;
    const zigX = motion.zig || 0;
    const midPhase = motion.phase || '';
    const floor = innerHeight - 36;
    const grav = (path === 'float' || path === 'ice' || path === 'ribbon')
      ? 1900
      : (path === 'flight' || path === 'rocket' || path === 'jet' || path === 'nimbus' || path === 'glide')
        ? 1720
        : (path === 'smash' || path === 'titan' || path === 'hammer') ? 2550 : 2350;
    const landDur = LAND_DUR[landStyle] || 210;
    const lookDur = tetherOn || rig === 'portal' || rig === 'ninja' ? 140 : 110;
    const aimAt = Math.max(landDur, landDur + lookDur);
    const windAt = Math.max(windup, aimAt + (tetherOn ? 180 : 120));
    phase('fall');
    function tick(time) {
      const dt = clamp((time - last) / 1000, 0, 0.05);
      last = time;
      const rect = host.getBoundingClientRect();
      if (!rect.width || document.hidden) return done();
      const hx = rect.left + rect.width / 2, hy = rect.top + rect.height / 2;
      const anchorY = Math.max(32, hy - Math.max(110, lift));
      const anchor = anchorFor(hx, hy, anchorY);
      if (layer.dataset.phase === 'fall') {
        vy += grav * dt;
        let nx = x + vx * dt, ny = y + vy * dt;
        const wallL = 39, wallR = innerWidth - 39, ceil = 34;
        if (nx < wallL || nx > wallR) {
          const side = nx < wallL ? -1 : 1;
          const bx = side < 0 ? wallL : wallR;
          if (time - lastWallTick > 120 || lastWallSide !== side) {
            wallFx(bx, clamp(y, ceil, floor), side);
            lastWallTick = time; lastWallSide = side;
          }
          if (wallMode === 'phase') {
            nx = side < 0 ? wallR - 10 : wallL + 10;
            vx = side < 0 ? -Math.abs(vx) * 0.8 : Math.abs(vx) * 0.8;
            wallFx(side < 0 ? wallR : wallL, y, -side);
          } else if (wallMode === 'cling') {
            if (clingUntil < time) { clingUntil = time + 240; vx = 0; }
            nx = side < 0 ? wallL + 2 : wallR - 2;
            if (time < clingUntil) { vx = 0; vy = clamp(vy * 0.7 + 250 * dt, -80, 170); }
            else { vx = -side * Math.max(330, Math.abs(vx) * 0.6 + 170); vy = Math.min(vy, -220); nx = side < 0 ? wallL + 8 : wallR - 8; }
          } else if (wallMode === 'slide') {
            vx = -side * 16;
            vy = clamp(vy, 80, 420) + 240 * dt;
            nx = side < 0 ? wallL + 2 : wallR - 2;
          } else if (wallMode === 'bounce') {
            vx = -vx * 0.78;
            if (Math.abs(vx) < 80) vx = -side * 190;
            vy = Math.min(vy, -90);
            nx = side < 0 ? wallL + 2 : wallR - 2;
          } else {
            vx = -side * Math.max(290, Math.abs(vx) * 0.7 + 120);
            vy = Math.min(vy, -190) - 40;
            nx = side < 0 ? wallL + 4 : wallR - 4;
          }
        }
        if (ny < ceil) {
          if (time - lastWallTick > 120) {
            wallFx(clamp(nx, wallL, wallR), ceil, 'ceil');
            lastWallTick = time; lastWallSide = 0;
          }
          ny = ceil;
          if (wallMode === 'phase') vy = Math.abs(vy) * 0.65;
          else if (wallMode === 'cling') { vy = 60; vx *= 0.92; }
          else if (wallMode === 'slide') { vy = 40; vx *= 0.8; }
          else if (wallMode === 'bounce') vy = Math.max(Math.abs(vy) * 0.55, 160);
          else { vy = Math.max(Math.abs(vy) * 0.35, 120); vx += dir * 30; }
        }
        const onWall = wallMode === 'cling' && time < clingUntil;
        const flying = path === 'flight' || path === 'rocket' || path === 'jet' || path === 'glide';
        const rolling = path === 'roll' || path === 'speed';
        const graceful = path === 'float' || path === 'ice' || path === 'ribbon' || path === 'chaos';
        const slasher = path === 'slash' || path === 'flash' || path === 'hammer' || path === 'grapple';
        const isStretch = path === 'rubber' || tetherKind === 'stretch';
        const falling = clamp(vy / 1100, 0, 1);
        const facing = vx < 0 ? -1 : 1;
        let fAngle = clamp(vx / 75, -14, 14), fSx = 1, fSy = 1, fArms = [28, -28], fLegs = [18, -18];
        if (onWall) {
          fAngle = lastWallSide < 0 ? -12 : 12; fSx = 0.92; fSy = 1.06;
          fArms = lastWallSide < 0 ? [-130, -56] : [56, 130]; fLegs = [42, -38];
        } else if (rolling) {
          fAngle = clamp(vx / 24, -32, 32); fArms = [68, -68]; fLegs = [38, -38];
          fSx = 1 + 0.08 * falling; fSy = 1 - 0.08 * falling;
        } else if (path === 'nimbus') {
          fAngle = clamp(vx / 110, -8, 8) + (vy > 0 ? 5 : -4);
          fArms = [-42, 42]; fLegs = [24, -28]; fSy = 0.98;
        } else if (flying) {
          fAngle = clamp(vx / 90, -18, 18) + (vy > 0 ? 7 : -5);
          fArms = facing > 0 ? [18, -78] : [-78, 18]; fLegs = [-8, 14];
          fSy = 0.96;
        } else if (path === 'smash') {
          fAngle = facing * 8; fArms = facing > 0 ? [-86, -48] : [48, 86];
          fLegs = [30, -30]; fSx = 1.04; fSy = 0.96;
        } else if (isStretch) {
          fAngle = clamp(vx / 95, -10, 10);
          fSx = 1 + clamp(vy / 3000, -0.08, 0.12); fSy = 1 - clamp(vy / 2600, -0.1, 0.08);
          fArms = [38, -42]; fLegs = [18, -18];
        } else if (path === 'web' || path === 'grapple' || tetherKind === 'cable' || tetherKind === 'web') {
          fAngle = clamp(vx / 90, -14, 14);
          fArms = facing > 0 ? [34, -108] : [108, -34]; fLegs = [24, -22];
        } else if (slasher) {
          fAngle = clamp(vx / 85, -16, 16);
          fArms = facing > 0 ? [-86, 22] : [-22, 86]; fLegs = [22, -18];
        } else if (path === 'portal' || path === 'shadow') {
          fAngle = clamp(vx / 100, -8, 8); fArms = [-48, 48]; fLegs = [-8, 10];
          fSy = 1 + 0.025 * Math.sin(time * 0.012);
        } else if (graceful) {
          fAngle = clamp(vx / 105, -7, 7); fArms = [42, -42]; fLegs = [-10, 12];
          fSy = 1 + 0.025 * Math.sin(time * 0.01);
        } else if (path === 'blink' || path === 'stride') {
          fAngle = facing * (path === 'blink' ? 10 : 4);
          fArms = path === 'blink' ? [-58, 58] : [-34, 34]; fLegs = [20, -20];
        } else if (path === 'leap' || path === 'skip') {
          fAngle = facing * 4; fArms = [-46, 46]; fLegs = [30, -30];
        } else if (path === 'titan' || path === 'hammer') {
          fAngle = facing * 10; fArms = facing > 0 ? [-92, -40] : [40, 92]; fLegs = [28, -24];
          fSx = 1.06; fSy = 0.94;
        }
        if (time - lastWallTick < 110) { fSx *= 1.08; fSy *= 0.92; }
        if (time - trailAt > 70) { trailAt = time; emitTrail(nx, Math.min(ny, floor) - 8, fAngle); }
        pose(nx, Math.min(ny, floor), fAngle, fSx, fSy, fArms, fLegs);
        if (ny >= floor || time - fallStart > 1800) {
          fx = clamp(x, 39, innerWidth - 39); fy = floor;
          dir = hx >= x ? 1 : -1;
          start = time; castBegun = false;
          layer.style.setProperty('--back', -dir);
          phase('land');
          landFx(fx, fy);
          if (!impacted) { impacted = true; onImpact(); }
          lastSlashTick = time; trailAt = time; wispAt = 0; echoStep = 0; lastEchoSeg = -1;
        }
      } else {
        const t = time - start;
        if (t < landDur) {
          phase('land');
          const q = clamp(t / landDur, 0, 1);
          let angle = 0, sx2 = 1, sy2 = 1, arms = [0, 0], legs = [0, 0], px2 = fx, py2 = fy;
          if (landStyle === 'superhero') {
            const dip = q < 0.42 ? q / 0.42 : 1 - smooth((q - 0.42) / 0.58);
            angle = dir * 18 * dip; sx2 = 1 + 0.24 * dip; sy2 = 1 - 0.32 * dip;
            arms = dir > 0 ? [62, -18] : [18, -62]; legs = [46, -42];
          } else if (landStyle === 'heavy' || landStyle === 'crater') {
            const dip = Math.sin(Math.PI * Math.min(1, q * 1.1));
            sx2 = 1 + 0.3 * dip; sy2 = 1 - 0.34 * dip; arms = [-68, -68]; legs = [52, -52];
            angle = dir * 5 * Math.sin(q * Math.PI * 6) * (1 - q);
          } else if (landStyle === 'bounce') {
            const b = Math.sin(Math.PI * q * 2) * (1 - q);
            py2 = fy - Math.abs(b) * 26; sy2 = 1 - 0.22 * Math.cos(Math.PI * q * 2) * (1 - q);
            sx2 = 1 + 0.18 * Math.cos(Math.PI * q * 2) * (1 - q); arms = [40, -40]; legs = [28, -28];
          } else if (landStyle === 'roll' || landStyle === 'twirl') {
            const r = landStyle === 'twirl' ? 180 : 360;
            angle = dir * r * smooth(q); sy2 = 1 - 0.22 * Math.sin(Math.PI * q);
            sx2 = 1 + 0.12 * Math.sin(Math.PI * q); arms = [66, -66]; legs = [42, -42];
          } else if (landStyle === 'float' || landStyle === 'hover') {
            const hover = Math.sin(Math.PI * q);
            py2 = fy - hover * (landStyle === 'float' ? 14 : 8); sy2 = 1 + 0.06 * hover;
            arms = [52, -52]; legs = [-12, 16]; angle = dir * 8 * hover;
          } else if (landStyle === 'slide' || landStyle === 'skid') {
            px2 = fx + dir * (landStyle === 'skid' ? 34 : 20) * (1 - smooth(q));
            sy2 = 1 - 0.24 * Math.sin(Math.PI * q); sx2 = 1 + 0.18 * Math.sin(Math.PI * q);
            angle = -dir * 16 * Math.sin(Math.PI * q);
            arms = dir > 0 ? [48, -70] : [70, -48]; legs = [34, -26];
          } else if (landStyle === 'servo') {
            const j = q < 0.3 ? Math.sin(q * 38) * (1 - q / 0.3) : 0;
            sy2 = 1 - 0.14 * Math.sin(Math.PI * q) + j * 0.06; sx2 = 1 + 0.1 * Math.sin(Math.PI * q);
            angle = j * 7; arms = [-52, 52]; legs = [22, -22];
          } else if (landStyle === 'step') {
            const s = Math.sin(Math.PI * q);
            sy2 = 1 - 0.08 * s; angle = dir * 4 * s; arms = [-14, 14]; legs = [-s * 20, s * 20];
          } else if (landStyle === 'hop') {
            const h = Math.sin(Math.PI * q);
            py2 = fy - h * 20; sx2 = 1 + 0.08 * h; sy2 = 1 - 0.08 * h;
            arms = [-56, 56]; legs = [26, -26]; angle = dir * 8 * h;
          } else {
            const dip = Math.sin(Math.PI * q);
            sx2 = 1 + 0.16 * dip; sy2 = 1 - 0.2 * dip;
            arms = dir > 0 ? [56, 20] : [-20, -56]; legs = [36, -34];
          }
          pose(px2, py2, angle, sx2, sy2, arms, legs);
        } else if (t < aimAt) {
          phase('look');
          if (!castBegun) { castBegun = true; beginCast(hx, hy, fx, fy); }
          let arms = [-20, 20], angle = -dir * 8, sy2 = 1;
          if (tetherOn) { arms = dir > 0 ? [18, -104] : [104, -18]; angle = -dir * 10; }
          else if (path === 'portal' || path === 'shadow') arms = [-42, 42];
          else if (path === 'smash') { arms = [-70, -70]; sy2 = 0.9; }
          else if (path === 'blink' || path === 'flash') arms = [-72, 72];
          else if (path === 'slash' || path === 'hammer' || path === 'glide') arms = dir > 0 ? [-70, 30] : [-30, 70];
          else if (path === 'rocket' || path === 'jet' || path === 'nimbus' || path === 'flight') arms = [-30, 30];
          else if (path === 'shield') arms = [dir * 60, -dir * 60];
          else if (path === 'roll' || path === 'speed') { arms = [70, -70]; sy2 = 0.92; }
          pose(fx, fy, angle, 1, sy2, arms, [-10, 12]);
        } else if (t < windAt) {
          phase(tetherOn ? 'cast' : 'charge');
          const cp = clamp((t - aimAt) / Math.max(1, windAt - aimAt), 0, 1);
          if (!castBegun) { castBegun = true; beginCast(hx, hy, fx, fy); }
          let arms = [-62, 62], angle = 0, sy2 = 1 - 0.18 * Math.sin(Math.PI * cp), px2 = fx, py2 = fy;
          if (tetherOn) {
            arms = dir > 0 ? [14, -102] : [102, -14]; angle = -dir * 9; sy2 = 0.78 + 0.22 * cp;
            if (tetherKind === 'web') fire(hx, anchorY, cp);
            else drawTether(fx, fy, anchor[0], anchor[1], cp, time, 0.2, 1);
          } else if (path === 'portal') { arms = [-50, 50]; sy2 = 1 - 0.12 * Math.sin(Math.PI * cp); }
          else if (path === 'smash') { arms = [-80, -80]; sy2 = 1 - 0.26 * Math.sin(Math.PI * cp); angle = dir * 10 * Math.sin(Math.PI * cp); }
          else if (path === 'shield') { arms = [dir * 72, -dir * 72]; angle = dir * 40 * cp; }
          else if (path === 'hammer') { arms = [-86, 86]; angle = dir * 360 * cp * 0.8; }
          else if (path === 'blink') { arms = [-72, 72]; sy2 = 1 - 0.15 * Math.sin(Math.PI * cp); }
          else if (path === 'rocket' || path === 'jet' || path === 'nimbus') { arms = [-28, 28]; sy2 = 0.9 + 0.1 * cp; }
          else if (path === 'ice' || path === 'ribbon' || path === 'chaos') { arms = [-46, 46]; angle = dir * 18 * Math.sin(Math.PI * cp); }
          else if (path === 'shadow') { arms = [55, -55]; sy2 = 1 - 0.35 * cp; }
          else if (path === 'roll' || path === 'speed') { arms = [76, -76]; angle = dir * 120 * cp; sy2 = 0.9; }
          pose(px2, py2, angle, 1, sy2, arms, [-14, 16]);
        } else {
          const u = clamp((t - windAt) / duration, 0, 1);
          if (u < 1) {
            phase(midPhase && u > 0.32 && u < 0.78 ? midPhase : 'return');
            const p2 = smooth(u), arc = Math.sin(Math.PI * u) * arcMul;
            let px = mix(fx, hx, p2), py = mix(fy, hy, p2), angle = 0, sx2 = 1, sy2 = 1;
            let arms = [28, -28], legs = [16, -18];
            const stride = Math.sin(u * Math.PI * 12);
            const arcLift = arc * lift;
            const active = tetherKind !== 'none';
            if (path === 'web') {
              const theta = Math.atan2(fx - hx, fy - anchorY) * (1 - p2);
              const radius = Math.max(8, mix(Math.hypot(fx - hx, fy - anchorY), Math.max(40, hy - anchorY), p2) - arcLift * 0.55);
              px = hx + Math.sin(theta) * radius; py = anchorY + Math.cos(theta) * radius;
              angle = dir * arc * 23 + dir * 360 * spin * Math.sin(Math.PI * u);
              arms = dir > 0 ? [28, -122] : [122, -28]; legs = [32, -28];
            } else if (path === 'tendril') {
              const ax = anchor[0], ay = anchor[1];
              const theta = Math.atan2(fx - ax, fy - ay) * (1 - p2) + dir * Math.sin(u * Math.PI * 3) * 0.22;
              const radius = Math.max(0, mix(Math.max(70, Math.hypot(fx - ax, fy - ay)), 0, p2) + Math.sin(Math.PI * u) * lift * 0.55);
              px = ax + Math.sin(theta) * radius + Math.sin(u * Math.PI * 5) * zigX * 0.45;
              py = ay + Math.cos(theta) * radius - arcLift * 0.55;
              angle = dir * Math.sin(u * Math.PI * 2) * 32 + dir * arc * 20 + dir * 360 * spin * Math.sin(Math.PI * u) * 0.55;
              sx2 = 1 + 0.12 * Math.sin(u * Math.PI * 4); sy2 = 1 - 0.08 * Math.sin(u * Math.PI * 4);
              arms = dir > 0 ? [46, -128] : [128, -46]; legs = [36, -28];
            } else if (path === 'rubber') {
              const ax = hx, ay = anchor[1];
              const theta = Math.atan2(fx - ax, fy - ay) * (1 - p2) + Math.sin(u * Math.PI * 4) * 0.12;
              const radius = Math.max(0, mix(Math.max(60, Math.hypot(fx - ax, fy - ay)), 0, p2) + Math.sin(Math.PI * u) * lift * 0.35);
              px = ax + Math.sin(theta) * radius + Math.sin(u * Math.PI * 6) * zigX * 0.3;
              py = ay + Math.cos(theta) * radius - arcLift * 0.35;
              const elastic = Math.sin(u * Math.PI * 8);
              sy2 = 1 + (motion.stretch || 0.35) * elastic; sx2 = 1 + 0.18 * Math.abs(elastic);
              angle = dir * Math.sin(u * Math.PI * 4) * 18 + dir * arc * 14 * spin;
              arms = dir > 0 ? [40, -120] : [120, -40]; legs = [24, -24];
            } else if (path === 'grapple' || path === 'glide') {
              const theta = Math.atan2(fx - hx, fy - anchorY) * (1 - p2);
              const glide = path === 'glide';
              const radius = Math.max(24, mix(Math.hypot(fx - hx, fy - anchorY), Math.max(50, hy - anchorY), p2) - arcLift * (glide ? 0.85 : 0.5));
              px = hx + Math.sin(theta) * radius; py = anchorY + Math.cos(theta) * radius;
              angle = dir * arc * (glide ? 14 : 20) + dir * 360 * spin * Math.sin(Math.PI * u) * (glide ? 0.25 : 0.5);
              arms = glide ? (dir > 0 ? [-20, -100] : [100, 20]) : (dir > 0 ? [30, -122] : [122, -30]);
              legs = glide ? [-12, 16] : [32, -28];
              if (glide) { sy2 = 0.94; sx2 = 1.04; }
            } else if (path === 'titan') {
              const theta = Math.atan2(fx - hx, fy - anchorY) * (1 - p2) + dir * Math.sin(u * Math.PI * 2) * 0.1;
              const radius = Math.max(20, mix(Math.hypot(fx - hx, fy - anchorY), Math.max(50, hy - anchorY), p2) - arcLift * 0.6);
              px = hx + Math.sin(theta) * radius; py = anchorY + Math.cos(theta) * radius;
              angle = dir * arc * 24 + dir * 360 * spin * Math.sin(Math.PI * u) * 0.7;
              sx2 = 1.08; sy2 = 1.04;
              arms = dir > 0 ? [42, -110] : [110, -42]; legs = [40, -34];
            } else if (path === 'portal') {
              if (u < 0.5) {
                const k = smooth(u * 2);
                px = fx; py = fy - lift * arc * 0.2;
                sx2 = Math.max(0.08, 1 - k); sy2 = 1 + 0.25 * k;
                angle = dir * 180 * k * spin;
              } else {
                const k = smooth((u - 0.5) * 2);
                px = hx + Math.sin((1 - k) * Math.PI) * zigX * 0.25;
                py = hy - Math.sin(k * Math.PI) * lift * 0.35;
                sx2 = Math.max(0.08, k); sy2 = 1 + 0.25 * (1 - k);
                angle = dir * 180 * (1 - k) * spin;
              }
              const swirl = Math.sin(u * Math.PI);
              px += Math.sin(u * Math.PI * 4) * zigX * 0.35 * swirl;
              py -= arcLift * 0.25 * swirl;
              arms = [-38, 38]; legs = [-14, 14];
            } else if (path === 'blink') {
              const seg = Math.min(2, Math.floor(u * 3));
              const local = u * 3 - seg;
              const e = smooth(local);
              const pts = [
                [fx, fy],
                [mix(fx, hx, 0.45) + dir * Math.sin(seg * 2) * zigX * 1.8, mix(fy, hy, 0.25) - lift * 0.7],
                [mix(fx, hx, 0.75) - dir * zigX * 1.2, mix(fy, hy, 0.75) - lift * 0.85],
                [hx, hy],
              ];
              const a = pts[seg], b = pts[seg + 1];
              px = mix(a[0], b[0], e); py = mix(a[1], b[1], e) - Math.sin(Math.PI * local) * lift * 0.4;
              sx2 = 1 + 0.18 * Math.sin(Math.PI * local); sy2 = 1 - 0.12 * Math.sin(Math.PI * local);
              angle = dir * (seg % 2 ? -16 : 16) * (1 - e * 0.4);
              arms = [-72, 72]; legs = [30, -34];
              if (seg !== lastEchoSeg) {
                lastEchoSeg = seg;
                if (seg > 0) spawn('companion-castfx kind-smoke', { text: glyph, vars: { left: a[0] + 'px', top: a[1] + 'px', '--cc': color, '--cc2': color2 } });
              }
            } else if (path === 'nimbus') {
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 3) * zigX * 1.2 * (1 - u * 0.3);
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * 0.9 * arcMul - Math.abs(Math.sin(u * Math.PI * 2)) * lift * 0.25;
              angle = dir * (arc * 24 + 10 * Math.sin(u * Math.PI * 4));
              arms = dir > 0 ? [-26, -108] : [108, 26]; legs = [-20, 26];
            } else if (path === 'slash') {
              const sw = Math.sin(u * Math.PI);
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 4) * zigX * 1.1;
              py = mix(fy, hy, p2) - Math.sin(u * Math.PI * 2) * lift * 0.35 - sw * lift * 0.15;
              angle = dir * (u < 0.5 ? -28 : 28) * (1 - u) + dir * 360 * spin * Math.sin(Math.PI * u) * 0.35;
              arms = [u < 0.5 ? -84 : 84, u < 0.5 ? 30 : -30]; legs = [26, -22];
              if (time - lastSlashTick > 90) { lastSlashTick = time; emitSlash(px, py, angle); }
            } else if (path === 'flash') {
              const z = Math.sin(u * Math.PI * 16);
              px = mix(fx, hx, p2) + z * zigX * 0.9;
              py = mix(fy, hy, p2) - Math.abs(Math.sin(u * Math.PI * 8)) * lift * 0.35 - Math.sin(Math.PI * u) * lift * 0.1;
              angle = dir * 14 + z * 18;
              arms = [-70, 70]; legs = [stride * 20, -stride * 20];
              if (time - lastSlashTick > 80) { lastSlashTick = time; emitSlash(px, py, angle); }
            } else if (path === 'ribbon') {
              const spiral = Math.sin(u * Math.PI * 3);
              px = mix(fx, hx, p2) + spiral * zigX * 1.5 + arcLift * 0.12;
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * 0.8 - Math.sin(u * Math.PI * 2) * lift * 0.18;
              angle = dir * 360 * spin * 2 * u + dir * 10 * Math.sin(u * Math.PI * 4);
              arms = [-58, 58]; legs = [-16, 20];
              sx2 = 1 + 0.08 * Math.cos(u * Math.PI * 6); sy2 = 1 - 0.08 * Math.cos(u * Math.PI * 6);
            } else if (path === 'leap') {
              const hops = 2, hu = u * hops, hi = Math.min(hops - 1, Math.floor(hu)), hl = hu - hi;
              const friction = smooth(hl);
              px = mix(fx, hx, clamp((hi + hl) / hops, 0, 1));
              py = mix(fy, hy, clamp((hi + hl) / hops, 0, 1)) - Math.sin(Math.PI * hl) * lift * (0.68 + 0.12 * hi);
              angle = dir * 360 * spin * (hi + friction) / hops * 1.3;
              sx2 = 1 + 0.1 * Math.sin(Math.PI * hl); sy2 = 1 - 0.08 * Math.sin(Math.PI * hl);
              arms = [-46, 46]; legs = [34 * Math.sin(Math.PI * hl), -34 * Math.sin(Math.PI * hl)];
            } else if (path === 'smash') {
              if (motion.key === 'saitama') {
                px = mix(fx, hx, p2) + Math.sin(Math.PI * u) * dir * 30 * (1 - u * 0.4);
                py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul * 0.95;
                angle = dir * (u < 0.25 ? -25 * (1 - u * 4) : 16 * Math.sin(Math.PI * (u - 0.25) / 0.75));
                arms = dir > 0 ? [20, -110] : [110, -20]; legs = [-20, 26];
                sx2 = 1 + 0.16 * Math.sin(Math.PI * u); sy2 = 1 - 0.12 * Math.sin(Math.PI * u);
              } else {
                px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 2) * zigX * 0.5;
                py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul * 0.85;
                angle = dir * arc * 34 * Math.sin(Math.PI * u) + dir * 360 * spin * Math.sin(Math.PI * u) * 0.25;
                arms = [-68, 68]; legs = [46, -46];
                sx2 = 1 + 0.1 * Math.sin(Math.PI * u); sy2 = 1 + 0.06 * Math.sin(Math.PI * u);
              }
            } else if (path === 'ice') {
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 3) * zigX * 0.8;
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul * 0.95 - Math.sin(u * Math.PI * 2) * lift * 0.12;
              angle = dir * 10 * Math.sin(u * Math.PI * 4); sy2 = 1 + 0.05 * Math.sin(u * Math.PI * 5);
              arms = [42, -42]; legs = [-8, 12];
            } else if (path === 'stride') {
              const st = Math.sin(u * Math.PI * 8);
              px = mix(fx, hx, p2); py = mix(fy, hy, p2) - Math.abs(st) * lift * 0.35 - Math.sin(Math.PI * u) * lift * 0.12;
              angle = dir * 4 + dir * 4 * st; arms = [-st * 28, st * 28]; legs = [st * 32, -st * 32];
            } else if (path === 'rocket') {
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 2) * zigX * 0.8;
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul * 0.85 - (1 - u) * lift * 0.1;
              angle = dir * (arc * 28 + 8 * Math.sin(u * Math.PI * 4) * spin);
              arms = dir > 0 ? [-24, -105] : [105, 24]; legs = [-26, 22];
              sx2 = 1 + 0.06 * Math.sin(u * Math.PI * 3);
            } else if (path === 'shield') {
              const pts = [
                [fx, fy],
                [clamp(fx + dir * Math.max(140, Math.abs(hx - fx) * 0.6), 60, innerWidth - 60), Math.max(80, Math.min(fy, hy) - lift * 0.8)],
                [clamp(hx - dir * 100, 60, innerWidth - 60), hy - lift * 0.35],
                [hx, hy],
              ];
              const seg = Math.min(2, Math.floor(u * 3)), local = u * 3 - seg, e = smooth(local);
              px = mix(pts[seg][0], pts[seg + 1][0], e); py = mix(pts[seg][1], pts[seg + 1][1], e) - Math.sin(Math.PI * local) * lift * 0.18;
              angle = dir * (u * 1080 * spin + 90); arms = [-36, 36]; legs = [-12, 16];
            } else if (path === 'hammer') {
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 6) * zigX * 0.7;
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul * 0.9;
              angle = dir * 360 * spin * 2.2 * u; arms = [-86, 86]; legs = [-22, 24];
              if (time - lastSlashTick > 75) { lastSlashTick = time; emitSlash(px, py, angle); }
            } else if (path === 'shadow') {
              const half = 0.45;
              if (u < half) {
                const k = smooth(u / half);
                px = fx + Math.sin(k * Math.PI) * dir * zigX * 0.6; py = fy - Math.sin(k * Math.PI) * lift * 0.15;
                sy2 = Math.max(0.1, 1 - k); sx2 = 1 + 0.25 * k; angle = dir * 20 * k;
              } else {
                const k = smooth((u - half) / (1 - half));
                px = hx + Math.sin(k * Math.PI) * zigX * 0.4; py = hy - Math.sin(k * Math.PI) * lift * 0.45;
                sy2 = Math.max(0.1, k); sx2 = 1 + 0.2 * (1 - k); angle = dir * 360 * spin * (1 - k) * k;
              }
              arms = [60, -60]; legs = [34, -34];
              if (u > 0.45 && time - lastSlashTick > 100) { lastSlashTick = time; emitSlash(px, py, angle); }
            } else if (path === 'roll') {
              const rb = Math.abs(Math.sin(Math.PI * u * 2));
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 4) * zigX * 0.35;
              py = mix(fy, hy, p2) - rb * lift * 0.35 - Math.sin(Math.PI * u) * lift * 0.45;
              angle = dir * 720 * p2 * (0.7 + spin * 0.3); sy2 = 1 - 0.15 * rb;
              arms = [70, -70]; legs = [42, -42];
            } else if (path === 'chaos') {
              const sp = Math.sin(u * Math.PI * 4);
              px = mix(fx, hx, p2) + sp * zigX * 1.3;
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul - Math.sin(u * Math.PI * 3) * lift * 0.18;
              angle = dir * sp * 22 + dir * 10 * Math.sin(Math.PI * u);
              sx2 = 1 + 0.1 * sp; sy2 = 1 - 0.06 * sp; arms = [-52, 52]; legs = [-18, 22];
            } else if (path === 'speed') {
              const loop = Math.sin(Math.PI * clamp((u - 0.25) / 0.5, 0, 1)) * Math.PI * 2;
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 6) * zigX * 0.5;
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul * 0.6 - Math.abs(Math.sin(loop)) * lift * 0.5;
              angle = dir * 1080 * p2; sx2 = 0.94 + 0.1 * Math.cos(loop); sy2 = 0.94 - 0.1 * Math.cos(loop);
              arms = [80, -80]; legs = [50, -50];
            } else if (path === 'jet') {
              px = mix(fx, hx, p2) + Math.sin(u * Math.PI * 2) * zigX * 0.5;
              py = mix(fy, hy, p2) - Math.sin(Math.PI * u) * lift * arcMul * 0.55;
              angle = dir * 6 * Math.sin(u * Math.PI * 4); arms = [-25, 25]; legs = [-10, 10];
            } else {
              py -= lift * arc; angle = dir * arc * 15 * spin; arms = [66, -66];
            }
            pose(px, py, angle, sx2, sy2, arms, legs);
            if (tetherKind === 'web') fire(hx, anchorY, clamp((1 - u) * 5, 0, 1));
            else if (active) drawTether(x, y, anchor[0], anchor[1], 1, time, u, 1);
            if (time - trailAt > 58) { trailAt = time; emitTrail(x, y - 10, angle); }
            if (time - wispAt > 48) { wispAt = time; wisp(x, y); }
            if (path === 'tendril' || path === 'titan' || path === 'chaos' || path === 'hammer' || path === 'nimbus') {
              if (time - lastSlashTick > 120) {
                lastSlashTick = time;
                spawn('companion-castfx kind-' + path + '-pulse', {
                  text: trailText(trailKind),
                  vars: { left: x + 'px', top: y + 'px', '--cc': color, '--cc2': color2 },
                });
              }
            }
            const step = Math.floor(u * 4);
            if (step > echoStep && u > 0.08 && u < 0.92 && (motion.echo || motion.echoes)) {
              echoStep = step;
              echoAt(x, y, angle);
            }
          } else {
            phase('settle');
            const settle = (t - windAt - duration) / 200;
            if (settle >= 1) return done();
            pose(hx, hy, 0, 1 + 0.08 * (1 - settle), 0.78 + 0.22 * smooth(settle), [0, 0], [0, 0]);
            if (tetherKind === 'web') fire(hx, anchorY, 0);
            else if (tetherOn) drawTether(hx, hy, anchor[0], anchor[1], 0, time, 1, 1);
          }
        }
      }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  }
  function dispose() {
    cancelAnimationFrame(raf);
    host.append(stage);
    stage.style.removeProperty('transform');
    art.style.removeProperty('transform');
    layer.remove();
    delete host.dataset.phase;
  }
  return {hold, release, dispose};
}
