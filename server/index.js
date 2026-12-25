import { wardrobeOf, updateWardrobe } from './wardrobe.js';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  loadConfig,
  saveConfig,
  loadState,
  saveState,
  loadTown2State,
  saveTown2State,
  PROVIDERS,
  TEMPLATES,
  providerKey,
  createBot,
  createSession,
  createGroup,
  createRoutine,
  cleanAppearance,
  cleanSettings,
  cleanModelId,
  botWorkspace,
  VOICES,
  cleanVoice,
  cleanVoiceSpeed,
} from './store.js';
import {
  applyInput,
  browseUrl,
  clearBrowserData,
  deleteComputer,
  deleteLibraryItem,
  libraryFileFor,
  listActivity,
  listFiles,
  listLibrary,
  openApp,
  publicComputer,
  readWorkspaceFile,
  releaseControl,
  runTerminal,
  setWallpaper,
  sleepComputer,
  startComputerWatcher,
  subscribeComputer,
  takeControl,
  takeScreenshot,
  wakeComputer,
  writeWorkspaceFile,
  syncBrowserWindow,
} from './computers.js';
import { rememberFact, writeMemoryFile, memoryFacts, forgetFact, clearMemory } from './memory.js';
import { evaluateAchievements, publicAchievements, markAchievementsSeen } from './achievements.js';
import {
  cleanActiveAccounts,
  cleanBotConnectors,
  connectApp,
  connectGoogleAccount,
  connectorsPublicState,
  disconnectApp,
  disconnectGoogle,
  removeBotConnectorAccounts,
} from './connectors.js';
import {
  clearGoogleClient,
  consumeGoogleFlow,
  saveGoogleClient,
  startGoogleOAuth,
} from './google-oauth.js';
import { getMarketplaceTemplate, listMarketplace, marketplaceState } from './marketplace.js';
import {
  listModels,
  clearModelCache,
  providerStatus,
  buildPool,
  clearCooldowns,
  streamChat,
  warmLocalModel,
} from './providers.js';
import { runAgent } from './agent.js';
import { createWorkRuntime } from './work-runtime.js';
import { detectDevices, installMaestro } from './devices.js';
import {
  obsidianCreateVault,
  obsidianInstall,
  obsidianOpenVault,
  obsidianOverview,
  obsidianReadDocuments,
  obsidianSelectVault,
} from './builtins.js';
import {
  addSite,
  browserConfigFromSettings,
  clearSites,
  removeSite,
  setSiteAllowed,
  sitesState,
} from './browser-sites.js';
import { usageSummary } from './usage.js';
import { cleanEfficiency, publicEfficiencyLevels } from './efficiency.js';
import { mcpState, saveMcpServer, deleteMcpServer, testMcpServer } from './mcp.js';
import { createMobileAccess } from './mobile.js';
import { checkSmartAccess, isSmartModel } from './smart.js';
import { executeRoutine, startScheduler, nextRun, describeSchedule } from './routines.js';
import {
  getBilling,
  activateLicense,
  clearLicense,
  startDiscordLink,
  unlinkDiscord,
  adminFetch,
  getAdminKey,
  getFeatureAccess,
  clearFeatureCache,
  startPresenceHeartbeat,
} from './billing.js';
import {
  MAX_AUDIO_BYTES,
  VoiceError,
  openVoiceEvents,
  stopVoice,
  transcribeVoice,
  voiceHangup,
  voiceListen,
  voiceStatus,
} from './voice.js';
import { synthesizeSpeech, stopTts, ttsStatus, TtsError } from './tts.js';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  attachmentPublic,
  getAttachmentMeta,
  readAttachment,
  saveAttachment,
} from './images.js';
import { json, sse, uid, nowIso } from './util.js';
import { checkForUpdate } from './update.js';
import { createTownRuntime } from './town2-runtime.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 4747;

const cfg = loadConfig();
const state = loadState();
const saveStateSafe = () => saveState(state);
const town2State = loadTown2State();
const saveTown2StateSafe = () => saveTown2State(town2State);

/* ------------------------------------------------------------------ */
/* First run: seed one bot so the app is usable immediately.           */
/* ------------------------------------------------------------------ */

if (!state.bots.length) {
  const bot = createBot({ name: 'Nova', template: 'noru', model: cfg.settings.defaultModel });
  state.bots.push(bot);
  state.sessions.push(createSession({ botId: bot.id, title: 'New chat' }));
  saveState(state);
}

/** MCP server connections are an early-access release-log feature. When the
 *  gateway is unreachable the feature list is unknown; keep local MCP servers
 *  usable instead of failing closed on a network blip. */
async function mcpFeatureAllowed() {
  const access = await getFeatureAccess(cfg).catch(() => null);
  if (!access || !Array.isArray(access.features)) return true;
  return access.features.includes('mcp_servers');
}

/** Pictures in chat is early-access too. Same fail-open rule as MCP: when the
 *  gateway is offline the feature list is unknown, so local pictures still work. */
async function imagesFeatureAllowed() {
  const access = await getFeatureAccess(cfg).catch(() => null);
  if (!access || !Array.isArray(access.features)) return true;
  return access.features.includes('image_tools');
}

/* ------------------------------------------------------------------ */
/* In-flight bookkeeping                                               */
/* ------------------------------------------------------------------ */

const controllers = new Map(); // sessionId -> AbortController
const pendingApprovals = new Map(); // callId -> resolve(bool)
const runningRoutines = new Set();

function requestApproval(callId) {
  return new Promise((resolve) => {
    pendingApprovals.set(callId, resolve);
    // Do not hang forever if the user walks away.
    setTimeout(() => {
      if (pendingApprovals.delete(callId)) resolve(false);
    }, 5 * 60_000);
  });
}

/* Workforce runtime: persistent task queue, live steering, AFK and Lock-In. */
const workRuntime = createWorkRuntime({
  cfg,
  state,
  save: saveStateSafe,
  runAgent,
  botWorkspace,
  createSession,
  town2State,
  saveTown2: saveTown2StateSafe,
  controllers,
  createBot,
  cleanAppearance,
});
workRuntime.init();

/* Town 2.0 runtime: real mayor/worker coordination, construction, news and
 * family learning on top of the existing work and family systems. */
const townRuntime = createTownRuntime({
  state,
  save: saveStateSafe,
  town2State,
  saveTown2: saveTown2StateSafe,
  workRuntime,
  createBot,
  cleanAppearance,
  obsidianOverview,
  obsidianReadDocuments,
});
workRuntime.setTownRuntime(townRuntime);
townRuntime.init();

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) throw new Error('body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new Error('invalid JSON body');
  }
}

/** Read a raw request body (audio uploads) with a hard size cap. */
async function readRawBody(req, limit = MAX_AUDIO_BYTES) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new VoiceError('Audio clip is too large.', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

const MOBILE_HEAD = `
    <meta name="theme-color" content="#08090b" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Nova" />
    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <link rel="stylesheet" href="/mobile.css" />
`;

/** Serve the same Nova app with the phone/PWA shell (mobile.css + mobile.js). */
function serveMobileApp(req, res) {
  fs.readFile(path.join(PUBLIC, 'index.html'), 'utf8', (err, html) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('index.html missing');
      return;
    }
    const out = html
      .replace('<html lang="en">', '<html lang="en" data-mobile="1">')
      .replace(
        '<meta name="viewport" content="width=device-width, initial-scale=1" />',
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />',
      )
      .replace('</head>', `${MOBILE_HEAD}  </head>`)
      .replace('</body>', '    <script type="module" src="/mobile.js"></script>\n  </body>');
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(out);
  });
}

function serveStatic(req, res) {
  const url = new URL(req.url, 'http://x');
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.join(PUBLIC, path.normalize(rel).replace(/^([/\\])+/, ''));
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403).end('forbidden');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

/** Connectors tied to a release-log feature (hidden while that feature is off). */
const CONNECTOR_FEATURE_IDS = { gmail_app_password: 'gmail_connector' };

function filterConnectorsForFeatures(pub, features) {
  if (!pub || !Array.isArray(features)) return pub;
  const blocked = (id) => {
    const feat = CONNECTOR_FEATURE_IDS[id];
    return Boolean(feat && !features.includes(feat));
  };
  const catalog = (pub.catalog || []).filter((c) => !blocked(c.id));
  return { ...pub, catalog, connectedCount: catalog.filter((c) => c.connected).length };
}

async function connectorsStateFor(opts = {}) {
  const pub = connectorsPublicState(opts);
  const access = await getFeatureAccess(cfg).catch(() => null);
  return access?.features ? filterConnectorsForFeatures(pub, access.features) : pub;
}

/** A compact view of state for the UI (no secrets). */
async function publicState() {
  const access = await getFeatureAccess(cfg).catch(() => null);
  const connectors = access?.features
    ? filterConnectorsForFeatures(connectorsPublicState(), access.features)
    : connectorsPublicState();
  return {
    bots: state.bots,
    sessions: state.sessions,
    groups: state.groups,
    routines: state.routines.map((r) => ({ ...r, scheduleText: describeSchedule(r.schedule) })),
    runs: state.runs.slice(-60),
    settings: cfg.settings,
    browser: browserConfigFromSettings(cfg.settings),
    providers: providerStatus(cfg),
    templates: TEMPLATES,
    voices: VOICES,
    efficiencyLevels: publicEfficiencyLevels(),
    connectors,
    marketplace: marketplaceState(),
    owner: Boolean(access?.owner),
    unlimited: Boolean(access?.unlimited),
    features: access?.features ?? null,
    work: workRuntime.publicSummary(),
    achievements: publicAchievements(state),
    deviceName: os.hostname(),
    now: nowIso(),
  };
}

/** Reject a request trying to select Smart without an active paid plan. */
async function smartLocked(res, model) {
  if (!isSmartModel(model)) return false;
  const access = await checkSmartAccess(cfg);
  if (access.allowed) return false;
  json(res, 403, { error: access.message, code: 'plan_required', plan: access.plan });
  return true;
}

/* ------------------------------------------------------------------ */
/* Owner console access (owner's own linked account + install only)    */
/* ------------------------------------------------------------------ */

async function ownerStatus() {
  let billing = null;
  try {
    billing = await getBilling(cfg);
  } catch {
    billing = null;
  }
  const online = Boolean(billing?.online);
  const owner = Boolean(online && billing?.licenseValid !== false && billing?.owner === true);
  const adminReady = Boolean(getAdminKey());
  return {
    owner,
    unlimited: owner && billing?.unlimited === true,
    adminReady: owner ? adminReady : false,
    online,
    plan: billing?.plan || 'free',
    gateway: billing?.gateway || '',
    features: owner ? billing?.features ?? null : null,
    discord: billing?.discord
      ? {
          linked: !!billing.discord.linked,
          id: billing.discord.id || null,
          username: billing.discord.username || null,
          displayName: billing.discord.displayName || null,
        }
      : null,
  };
}

async function ownerAccess({ requireAdmin = true } = {}) {
  const st = await ownerStatus();
  if (!st.owner) {
    return {
      ok: false,
      status: 403,
      code: 'owner_only',
      error: 'Owner access only — link the owner Discord account in Nova.',
    };
  }
  if (requireAdmin && !st.adminReady) {
    return {
      ok: false,
      status: 503,
      code: 'admin_disabled',
      error:
        'Owner admin key is not configured on this app. Add NORU_ADMIN_KEY to the environment or ~/.noru/cloud-env.json.',
    };
  }
  return { ok: true, ...st };
}

async function ownerProxy(res, fn) {
  const access = await ownerAccess();
  if (!access.ok) return json(res, access.status, { error: access.error, code: access.code });
  try {
    const data = await fn(access);
    return json(res, 200, data);
  } catch (err) {
    const status = Number(err?.status);
    return json(res, status >= 400 && status < 600 ? status : 502, {
      error: err?.message || String(err),
      code: err?.code || 'owner_request_failed',
    });
  }
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

async function requestHandler(req, res) {
  const url = new URL(req.url, 'http://x');
  const route = `${req.method} ${url.pathname}`;

  try {
    /* ---------------- phone / tablet access (desktop-only admin) ---------------- */
    if (url.pathname === '/api/mobile' || url.pathname.startsWith('/api/mobile/')) {
      if (req.novaLan) {
        return json(res, 403, { error: 'This action is only available on the computer running Nova.', code: 'desktop_only' });
      }
      if (route === 'GET /api/mobile') {
        return json(res, 200, mobileAccess.status());
      }
      if (route === 'POST /api/mobile/enable') {
        try {
          return json(res, 200, await mobileAccess.enable());
        } catch (err) {
          return json(res, 500, { error: `Could not start phone access: ${err?.message || err}` });
        }
      }
      if (route === 'POST /api/mobile/disable') {
        return json(res, 200, await mobileAccess.disable());
      }
      if (route === 'POST /api/mobile/rotate') {
        return json(res, 200, mobileAccess.rotate());
      }
      const sessMatch = /^\/api\/mobile\/sessions\/([\w-]+)$/.exec(url.pathname);
      if (sessMatch && req.method === 'DELETE') {
        return json(res, 200, mobileAccess.revoke(sessMatch[1]));
      }
      return json(res, 404, { error: 'not found' });
    }

    /* ---------------- phone app shell (PWA) ---------------- */
    if (req.method === 'GET' && (url.pathname === '/m' || url.pathname === '/m/')) {
      return serveMobileApp(req, res);
    }

    /* ---------------- state ---------------- */
    if (route === 'GET /api/wardrobe') return json(res, 200, wardrobeOf(state));
    if (route === 'POST /api/wardrobe') {
      const body = await readBody(req);
      let wardrobe;
      try { wardrobe = updateWardrobe(state, body); }
      catch (err) { return json(res, 400, { error: err.message }); }
      state.wardrobe = wardrobe;
      saveStateSafe();
      return json(res, 200, wardrobe);
    }

    if (route === 'GET /api/state') {
      return json(res, 200, await publicState());
    }

    /* ---------------- workforce: tasks, live steering, AFK, Lock-In ---------------- */
    if (url.pathname === '/api/work' || url.pathname.startsWith('/api/work/') || url.pathname === '/api/family' || url.pathname.startsWith('/api/family/')) {
      let workBody = {};
      if (!['GET', 'HEAD'].includes(req.method)) {
        try {
          workBody = await readBody(req);
        } catch {
          return json(res, 400, { error: 'invalid JSON body' });
        }
      }
      const handled = await workRuntime.handleRoute(req, res, url, workBody);
      if (handled !== false) return;
      return json(res, 404, { error: 'not found' });
    }

    /* ---------------- Town 2.0: separate resident knowledge system ---------------- */
    if (url.pathname === '/api/town2' || url.pathname.startsWith('/api/town2/')) {
      if (req.novaLan) return json(res, 403, { error: 'Town 2.0 administration is available only on this computer.', code: 'desktop_only' });
      let townBody = {};
      if (!['GET', 'HEAD'].includes(req.method)) {
        try { townBody = await readBody(req); } catch { return json(res, 400, { error: 'invalid JSON body' }); }
      }
      const access = await ownerStatus();
      const handledTown = await townRuntime.handleRoute(req, res, url, townBody, { owner: access.owner === true, access });
      if (handledTown !== false) return;
    }

    /* ---------------- app updates ---------------- */
    if (route === 'GET /api/update/check') {
      return json(res, 200, await checkForUpdate(cfg));
    }

    /* ---------------- achievements ---------------- */
    if (route === 'GET /api/achievements') {
      const fresh = evaluateAchievements(state);
      if (fresh.length) saveStateSafe();
      return json(res, 200, { achievements: publicAchievements(state) });
    }
    if (route === 'POST /api/achievements/seen') {
      const changed = markAchievementsSeen(state);
      if (changed) saveStateSafe();
      return json(res, 200, { ok: true, changed, achievements: publicAchievements(state) });
    }

    /* ---------------- pictures in chat ---------------- */
    if (route === 'POST /api/attachments') {
      if (!(await imagesFeatureAllowed())) {
        return json(res, 403, {
          error: 'Pictures in chat is not enabled for this account.',
          code: 'feature_locked',
        });
      }
      let buffer;
      try {
        buffer = await readRawBody(req, MAX_ATTACHMENT_BYTES);
      } catch (err) {
        return json(res, Number(err?.status) || 413, {
          error: err?.message || 'That picture is too large.',
          code: err?.code || 'image_too_large',
        });
      }
      const declared = String(req.headers['content-type'] || '').split(';')[0].trim();
      let name = '';
      try {
        name = decodeURIComponent(String(req.headers['x-file-name'] || ''));
      } catch {
        name = String(req.headers['x-file-name'] || '');
      }
      try {
        const meta = saveAttachment({ buffer, mime: declared, name });
        return json(res, 200, { attachment: meta });
      } catch (err) {
        return json(res, Number(err?.status) || 400, {
          error: err?.message || String(err),
          code: err?.code || 'bad_image',
        });
      }
    }

    const attachmentMatch = /^\/api\/attachments\/(att_[a-f0-9]{16})$/.exec(url.pathname);
    if (attachmentMatch && req.method === 'GET') {
      const found = readAttachment(attachmentMatch[1]);
      if (!found) return json(res, 404, { error: 'picture not found' });
      res.writeHead(200, {
        'Content-Type': found.meta.mime,
        'Content-Length': found.buffer.length,
        'Cache-Control': 'private, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      });
      return res.end(found.buffer);
    }

    /* ---------------- chat (SSE) ---------------- */
    if (route === 'POST /api/chat') {
      const body = await readBody(req);
      const session = state.sessions.find((s) => s.id === body.sessionId);
      if (!session) return json(res, 404, { error: 'session not found' });
      const text = String(body.text ?? '').trim();
      const attachmentIds = Array.isArray(body.attachments)
        ? body.attachments
            .map((a) => (typeof a === 'string' ? a : a?.id))
            .filter(Boolean)
            .slice(0, MAX_ATTACHMENTS_PER_MESSAGE)
        : [];
      let attachments = [];
      if (attachmentIds.length) {
        if (!(await imagesFeatureAllowed())) {
          return json(res, 403, {
            error: 'Pictures in chat is not enabled for this account.',
            code: 'feature_locked',
          });
        }
        attachments = attachmentIds
          .map((id) => getAttachmentMeta(id))
          .filter(Boolean)
          .map(attachmentPublic);
      }
      if (!text && !attachments.length) return json(res, 400, { error: 'empty message' });
      if (!text && attachments.length && session.title === 'New chat') session.title = 'Picture';

      // Who answers: the session's bot, or every member of its group in order.
      let group = null;
      let targets = [];
      if (session.groupId) {
        group = state.groups.find((g) => g.id === session.groupId);
        if (!group) return json(res, 404, { error: 'group not found' });
        targets = group.botIds.map((id) => state.bots.find((b) => b.id === id)).filter(Boolean);
        if (!targets.length) return json(res, 404, { error: 'group has no bots' });
      } else {
        const bot = state.bots.find((b) => b.id === session.botId);
        if (!bot) return json(res, 404, { error: 'bot not found' });
        targets = [bot];
      }

      // Live steering: while this session's agent is still working, classify the
      // new message and inject it into the running turn instead of starting a
      // conflicting second run. The composer stays available during work.
      const liveRuntime = workRuntime.liveRuntimeFor(session.id);
      if (liveRuntime) {
        const out = sse(res);
        const userMsg = { role: 'user', content: text, at: nowIso(), live: true };
        if (attachments.length) userMsg.attachments = attachments;
        session.messages.push(userMsg);
        if (session.title === 'New chat' && text) session.title = text.slice(0, 60);
        out.send({ type: 'user', message: userMsg });
        const steer = workRuntime.handleLiveMessage({ session, text, attachments });
        out.send({
          type: 'live_ack',
          kind: steer?.kind || 'info',
          ack: steer?.ack || 'Received — the agent will pick this up at its next safe checkpoint.',
          taskId: steer?.taskId || null,
          targetTaskId: steer?.targetTaskId || null,
          at: nowIso(),
        });
        saveStateSafe();
        out.send({ type: 'saved' });
        out.send({ type: 'done' });
        out.close();
        return;
      }

      const out = sse(res);
      const controller = new AbortController();
      controllers.set(session.id, controller);
      res.on('close', () => controller.abort());
      const voiceCall = !!body.voice;
      let activeRuntime = null;

      try {
        if (group) {
          // Store the user turn once, then let each bot answer in order.
          const userMsg = { role: 'user', content: text, at: nowIso() };
          if (attachments.length) userMsg.attachments = attachments;
          session.messages.push(userMsg);
          if (session.title === 'New chat' && text) session.title = text.slice(0, 60);
          out.send({ type: 'user', message: userMsg });

          for (let i = 0; i < targets.length; i++) {
            const bot = targets[i];
            if (controller.signal.aborted) break;
            out.send({
              type: 'turn_start',
              botId: bot.id,
              botName: bot.name,
              index: i,
              total: targets.length,
            });
            const runtime = workRuntime.createChatRuntime({
              session,
              bot,
              text,
              attachments,
              voice: voiceCall,
              out,
              controller,
            });
            activeRuntime = runtime;
            const townPackage = townRuntime.agentPackage(bot.id, text, {});
            await runAgent({
              cfg,
              bot,
              session,
              workspace: botWorkspace(bot.id),
              text,
              emit: (ev) => {
                if (ev.type !== 'user' && ev.type !== 'done') out.send(ev);
              },
              signal: controller.signal,
              requestApproval,
              addUser: false,
              group: { name: group.name, members: targets },
              voice: voiceCall,
              sessions: state.sessions,
              groups: state.groups,
              work: workRuntime.makeWorkContext(runtime),
              townContext: townPackage.context,
              townTools: townPackage.tools,
              townToolRunner: townPackage.run,
            });
            activeRuntime = null;
            out.send({ type: 'turn_end', botId: bot.id });
          }
          out.send({ type: 'done' });
        } else {
          const bot = targets[0];
          out.send({ type: 'turn_start', botId: bot.id, botName: bot.name, index: 0, total: 1 });
          const runtime = workRuntime.createChatRuntime({
            session,
            bot,
            text,
            attachments,
            voice: voiceCall,
            out,
            controller,
          });
          activeRuntime = runtime;
          const townPackage = townRuntime.agentPackage(bot.id, text, {});
          await runAgent({
            cfg,
            bot,
            session,
            workspace: botWorkspace(bot.id),
            text,
            emit: (ev) => out.send(ev),
            signal: controller.signal,
            requestApproval,
            voice: voiceCall,
            attachments,
            sessions: state.sessions,
            groups: state.groups,
            work: workRuntime.makeWorkContext(runtime),
            townContext: townPackage.context,
            townTools: townPackage.tools,
            townToolRunner: townPackage.run,
          });
          activeRuntime = null;
        }
      } catch (err) {
        try {
          workRuntime.failRuntime(activeRuntime, err);
        } catch {
          /* ignore */
        }
        out.send({ type: 'error', message: err?.message ?? String(err) });
      } finally {
        controllers.delete(session.id);
        saveStateSafe();
        out.send({ type: 'saved' });
        out.close();
      }
      return;
    }

    if (route === 'POST /api/abort') {
      const body = await readBody(req);
      controllers.get(body.sessionId)?.abort();
      return json(res, 200, { ok: true });
    }

    if (route === 'POST /api/approve') {
      const body = await readBody(req);
      const resolve = pendingApprovals.get(body.id);
      if (resolve) {
        pendingApprovals.delete(body.id);
        resolve(Boolean(body.allow));
      }
      return json(res, 200, { ok: true });
    }

    /* ---------------- voice (live calls) ---------------- */
    if (route === 'GET /api/voice/status') {
      return json(res, 200, { ...(await voiceStatus(cfg)), tts: ttsStatus() });
    }

    if (route === 'GET /api/voice/events') {
      return openVoiceEvents(req, res, cfg);
    }

    if (route === 'POST /api/voice/listen') {
      const access = await getFeatureAccess(cfg).catch(() => null);
      if (access?.features && !access.features.includes('live_voice')) {
        return json(res, 403, {
          error: 'Live voice calls are not available yet on this account.',
          code: 'feature_disabled',
        });
      }
      try {
        const body = await readBody(req);
        return json(res, 200, await voiceListen(cfg, body));
      } catch (err) {
        if (err instanceof VoiceError) return json(res, err.status || 400, { error: err.message });
        throw err;
      }
    }

    if (route === 'POST /api/voice/hangup') {
      return json(res, 200, voiceHangup());
    }

    if (route === 'POST /api/voice/transcribe') {
      try {
        const buf = await readRawBody(req, MAX_AUDIO_BYTES);
        const u = new URL(req.url, 'http://x');
        const out = await transcribeVoice(cfg, buf, {
          contentType: req.headers['content-type'],
          language: u.searchParams.get('language') || '',
        });
        return json(res, 200, out);
      } catch (err) {
        if (err instanceof VoiceError) return json(res, err.status || 400, { error: err.message });
        throw err;
      }
    }

    if (route === 'POST /api/voice/tts') {
      try {
        const body = await readBody(req);
        const out = await synthesizeSpeech(body);
        res.writeHead(200, {
          'Content-Type': out.contentType,
          'Content-Length': out.buffer.length,
          'Cache-Control': 'no-store',
          'X-Nova-Tts': out.engine,
          'X-Nova-Voice': out.voice,
          'X-Nova-Tts-Cache': out.cached ? 'hit' : 'miss',
        });
        return res.end(out.buffer);
      } catch (err) {
        if (err instanceof TtsError) {
          const payload = { error: err.message };
          if (err.code) payload.code = err.code;
          return json(res, err.status || 400, payload);
        }
        throw err;
      }
    }

    /* ---------------- bots ---------------- */
    if (route === 'POST /api/bots') {
      const body = await readBody(req);
      // New bots inherit the model chosen in Settings unless an API caller
      // explicitly asks for a specific one.
      const wantedModel = cleanModelId(body.model || cfg.settings.defaultModel || 'auto');
      if (await smartLocked(res, wantedModel)) return;
      const bot = createBot({ ...body, model: wantedModel });
      if ('efficiency' in body) bot.efficiency = cleanEfficiency(body.efficiency);
      if ('activeAccounts' in body) bot.activeAccounts = cleanActiveAccounts(body.activeAccounts);
      if ('connectors' in body) bot.connectors = cleanBotConnectors(body.connectors);
      if ('voice' in body) bot.voice = cleanVoice(body.voice);
      if ('voiceSpeed' in body) bot.voiceSpeed = cleanVoiceSpeed(body.voiceSpeed);
      bot.shareOwnConnectors = body.shareOwnConnectors !== false;
      state.bots.push(bot);
      const session = createSession({ botId: bot.id });
      state.sessions.push(session);
      saveStateSafe();
      return json(res, 200, { bot, session });
    }

    const botMatch = /^(\/api\/bots\/)([\w-]+)$/.exec(url.pathname);
    if (botMatch) {
      const bot = state.bots.find((b) => b.id === botMatch[2]);
      if (!bot) return json(res, 404, { error: 'bot not found' });
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        if ('model' in body) {
          body.model = cleanModelId(body.model, 'auto');
          if (await smartLocked(res, body.model)) return;
        }
        for (const field of ['name', 'instructions', 'model', 'tools']) {
          if (field in body) bot[field] = body[field];
        }
        if ('tagline' in body) bot.tagline = String(body.tagline ?? '').trim().slice(0, 120);
        if ('efficiency' in body) bot.efficiency = cleanEfficiency(body.efficiency, bot.efficiency);
        if ('appearance' in body) {
          bot.appearance = cleanAppearance(body.appearance);
        }
        if ('activeAccounts' in body) bot.activeAccounts = cleanActiveAccounts(body.activeAccounts);
        if ('voice' in body) bot.voice = cleanVoice(body.voice, bot.voice);
        if ('voiceSpeed' in body) bot.voiceSpeed = cleanVoiceSpeed(body.voiceSpeed, bot.voiceSpeed ?? 1);
        if ('connectors' in body) bot.connectors = cleanBotConnectors(body.connectors);
        if ('shareOwnConnectors' in body) bot.shareOwnConnectors = body.shareOwnConnectors !== false;
        saveStateSafe();
        return json(res, 200, { bot });
      }
      if (req.method === 'DELETE') {
        state.bots = state.bots.filter((b) => b.id !== bot.id);
        state.sessions = state.sessions.filter((s) => s.botId !== bot.id);
        state.routines = state.routines.filter((r) => r.botId !== bot.id);
        for (const g of state.groups) {
          g.botIds = g.botIds.filter((id) => id !== bot.id);
        }
        deleteComputer(bot.id);
        removeBotConnectorAccounts(bot.id);
        saveStateSafe();
        return json(res, 200, { ok: true });
      }
    }

    /* ---------------- bot computer ---------------- */
    const botSubMatch = /^\/api\/bots\/([\w-]+)\/(computer|activity|library|memory)(?:\/(.+))?$/.exec(url.pathname);
    if (botSubMatch) {
      const bot = state.bots.find((b) => b.id === botSubMatch[1]);
      if (!bot) return json(res, 404, { error: 'bot not found' });
      const section = botSubMatch[2];
      const rest = botSubMatch[3] ? decodeURIComponent(botSubMatch[3]) : '';

      if (section === 'activity' && req.method === 'GET') {
        const limit = Math.max(1, Math.min(300, Number(url.searchParams.get('limit')) || 80));
        return json(res, 200, { activity: listActivity(bot.id, limit) });
      }

      if (section === 'memory') {
        if (req.method === 'PATCH') {
          const { index, original, text } = await readBody(req);
          const facts = memoryFacts(bot);
          if (!Number.isInteger(index) || !facts[index] || facts[index].raw !== original) {
            return json(res, 409, {error:'This memory changed. Reload the profile before editing.'});
          }
          const candidate = { memory: facts.filter(f => f.index !== index).map(f => f.raw).join('\n') };
          const result = rememberFact(candidate, text);
          if (!result.added) return json(res, 400, {error:result.reason === 'duplicate' ? 'This memory already exists.' : 'Enter a valid memory.'});
          facts[index].raw = result.line;
          bot.memory = facts.map(f=>f.raw).join('\n');
          writeMemoryFile(botWorkspace(bot.id), bot);
          saveStateSafe();
          return json(res, 200, {ok:true, facts:memoryFacts(bot)});
        }
        if (req.method === 'GET') return json(res, 200, { facts: memoryFacts(bot), max: 200 });
        if (req.method === 'POST') {
          const body = await readBody(req);
          const result = rememberFact(bot, body.text || '');
          if (result.added) {
            writeMemoryFile(botWorkspace(bot.id), bot);
            saveStateSafe();
          }
          return json(res, 200, {
            ok: true,
            added: result.added,
            reason: result.reason || null,
            facts: memoryFacts(bot),
          });
        }
        if (req.method === 'DELETE') {
          if (url.searchParams.get('all') === '1') {
            clearMemory(bot);
          } else {
            const idx = Number(url.searchParams.get('index'));
            if (!forgetFact(bot, idx)) return json(res, 400, { error: 'invalid memory index' });
          }
          writeMemoryFile(botWorkspace(bot.id), bot);
          saveStateSafe();
          return json(res, 200, { ok: true, facts: memoryFacts(bot) });
        }
        return json(res, 405, { error: 'method not allowed' });
      }

      if (section === 'library') {
        if (!rest && req.method === 'GET') return json(res, 200, { items: listLibrary(bot.id) });
        const itemMatch = /^(lib_[\w-]+)$/.exec(rest);
        if (itemMatch) {
          if (req.method === 'DELETE') {
            const ok = deleteLibraryItem(bot.id, rest);
            return json(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'item not found' });
          }
          if (req.method === 'GET') {
            const found = libraryFileFor(bot.id, rest);
            if (!found) return json(res, 404, { error: 'item not found' });
            let data;
            try {
              data = fs.readFileSync(found.file);
            } catch {
              return json(res, 404, { error: 'file missing' });
            }
            const ext = path.extname(found.file).toLowerCase();
            const type = ext === '.svg' ? 'image/svg+xml; charset=utf-8' : ext === '.png' ? 'image/png' : 'application/octet-stream';
            res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Content-Length': data.length });
            return res.end(data);
          }
        }
        return json(res, 404, { error: 'not found' });
      }

      // section === 'computer'
      if (!rest) {
        if (req.method === 'GET') return json(res, 200, { computer: publicComputer(bot.id) });
      } else if (rest === 'events' && req.method === 'GET') {
        const out = sse(res);
        const unsubscribe = subscribeComputer(bot.id, out);
        const ping = setInterval(() => out.send({ type: 'ping', at: nowIso() }), 25_000);
        ping.unref?.();
        const cleanup = () => {
          clearInterval(ping);
          unsubscribe();
        };
        req.on('close', cleanup);
        res.on('close', cleanup);
        return;
      } else if (rest === 'wake' && req.method === 'POST') {
        return json(res, 200, { computer: wakeComputer(bot.id, { by: 'user' }) });
      } else if (rest === 'sleep' && req.method === 'POST') {
        return json(res, 200, { computer: sleepComputer(bot.id, { by: 'user' }) });
      } else if (rest === 'control' && req.method === 'POST') {
        const body = await readBody(req);
        const action = String(body.action || '');
        if (action === 'take') return json(res, 200, { computer: takeControl(bot.id) });
        if (action === 'release') return json(res, 200, { computer: releaseControl(bot.id) });
        return json(res, 400, { error: 'action must be "take" or "release"' });
      } else if (rest === 'input' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          const computer = applyInput(bot.id, body);
          return json(res, 200, { computer });
        } catch (err) {
          const msg = err?.message ?? String(err);
          return json(res, /take control/i.test(msg) ? 409 : 400, { error: msg });
        }
      } else if (rest === 'open' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          const win = openApp(bot.id, String(body.app || ''), body, { by: 'user' });
          return json(res, 200, { window: win, computer: publicComputer(bot.id) });
        } catch (err) {
          return json(res, 400, { error: err?.message ?? String(err) });
        }
      } else if (rest === 'terminal' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          const result = await runTerminal(bot.id, body.command, { by: body.by === 'bot' ? 'bot' : 'user' });
          return json(res, 200, result);
        } catch (err) {
          return json(res, 400, { error: err?.message ?? String(err) });
        }
      } else if (rest === 'browse' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          const page = await browseUrl(bot.id, body.url, { by: 'user' });
          return json(res, 200, { page, computer: publicComputer(bot.id) });
        } catch (err) {
          return json(res, 400, { error: err?.message ?? String(err) });
        }
      } else if (rest === 'browser-state' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          return json(res, 200, syncBrowserWindow(bot.id, body));
        } catch (err) {
          return json(res, 400, { error: err?.message ?? String(err) });
        }
      } else if (rest === 'wallpaper' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          return json(res, 200, { computer: setWallpaper(bot.id, String(body.wallpaper || '')) });
        } catch (err) {
          return json(res, 400, { error: err?.message ?? String(err) });
        }
      } else if (rest === 'screenshot' && req.method === 'POST') {
        const body = await readBody(req);
        const item = takeScreenshot(bot.id, {
          title: body.title,
          by: 'user',
          getBot: (id) => state.bots.find((b) => b.id === id) || bot,
        });
        return json(res, 200, { item, items: listLibrary(bot.id) });
      } else if (rest === 'files' && req.method === 'GET') {
        try {
          return json(res, 200, listFiles(bot.id, url.searchParams.get('path') || ''));
        } catch (err) {
          return json(res, 404, { error: err?.message ?? String(err) });
        }
      } else if (rest === 'file' && req.method === 'GET') {
        try {
          return json(res, 200, readWorkspaceFile(bot.id, url.searchParams.get('path') || ''));
        } catch (err) {
          return json(res, 404, { error: err?.message ?? String(err) });
        }
      } else if (rest === 'file' && req.method === 'POST') {
        const body = await readBody(req);
        try {
          return json(res, 200, writeWorkspaceFile(bot.id, String(body.path || ''), body.content ?? '', { by: 'user' }));
        } catch (err) {
          return json(res, 400, { error: err?.message ?? String(err) });
        }
      }
      return json(res, 404, { error: 'not found' });
    }

    /* ---------------- connectors (connect apps) ---------------- */
    if (route === 'GET /api/connectors') {
      return json(res, 200, await connectorsStateFor({ botId: url.searchParams.get('botId') || null }));
    }

    const connMatch = /^\/api\/connectors\/([\w-]+)(\/connect)?$/.exec(url.pathname);
    if (connMatch) {
      const id = connMatch[1];
      const botId = url.searchParams.get('botId') || null;
      if (connMatch[2] && req.method === 'POST') {
        const body = await readBody(req);
        const scope = body.botId || botId || null;
        const feat = CONNECTOR_FEATURE_IDS[id];
        if (feat) {
          const access = await getFeatureAccess(cfg).catch(() => null);
          if (access?.features && !access.features.includes(feat)) {
            return json(res, 403, {
              error: 'This connector is not available yet on this account.',
              code: 'feature_disabled',
            });
          }
        }
        try {
          const result = connectApp(id, { ...body, botId: scope });
          return json(res, 200, { ...result, ...(await connectorsStateFor({ botId: scope })) });
        } catch (err) {
          return json(res, err?.status || 400, { error: err?.message ?? String(err) });
        }
      }
      if (!connMatch[2] && req.method === 'DELETE') {
        try {
          const result = disconnectApp(id, {
            accountId: url.searchParams.get('account') || null,
            botId,
          });
          return json(res, 200, { ...result, ...(await connectorsStateFor({ botId })) });
        } catch (err) {
          return json(res, err?.status || 400, { error: err?.message ?? String(err) });
        }
      }
    }

    /* ---------------- MCP server connections (early access) ---------------- */
    if (url.pathname === '/api/mcp') {
      if (!(await mcpFeatureAllowed())) {
        return json(res, 403, {
          error: 'MCP server connections are an early-access feature on this account.',
          code: 'feature_disabled',
        });
      }
      if (req.method === 'GET') return json(res, 200, mcpState(cfg));
      if (req.method === 'POST') {
        const body = await readBody(req);
        try {
          saveMcpServer(cfg, body);
          saveConfig(cfg);
          return json(res, 200, mcpState(cfg));
        } catch (err) {
          return json(res, err?.status || 400, { error: err?.message ?? String(err) });
        }
      }
    }

    const mcpMatch = /^\/api\/mcp\/([\w-]+)(\/test|\/refresh)?$/.exec(url.pathname);
    if (mcpMatch) {
      if (!(await mcpFeatureAllowed())) {
        return json(res, 403, {
          error: 'MCP server connections are an early-access feature on this account.',
          code: 'feature_disabled',
        });
      }
      const id = mcpMatch[1];
      if ((mcpMatch[2] === '/test' || mcpMatch[2] === '/refresh') && req.method === 'POST') {
        try {
          await testMcpServer(cfg, id);
          return json(res, 200, mcpState(cfg));
        } catch (err) {
          return json(res, err?.status || 502, { error: err?.message ?? String(err), ...mcpState(cfg) });
        }
      }
      if (!mcpMatch[2] && req.method === 'DELETE') {
        if (!deleteMcpServer(cfg, id)) return json(res, 404, { error: 'MCP server not found' });
        saveConfig(cfg);
        return json(res, 200, mcpState(cfg));
      }
    }

    /* ---------------- Google sign-in (OAuth loopback) ---------------- */
    if (route === 'GET /api/oauth/google') {
      const cs = await connectorsStateFor({ botId: url.searchParams.get('botId') || null });
      return json(res, 200, { ...cs.google });
    }
    if (route === 'POST /api/oauth/google/client') {
      const body = await readBody(req);
      try {
        saveGoogleClient(body);
        return json(res, 200, await connectorsStateFor({ botId: body.botId || null }));
      } catch (err) {
        return json(res, err?.status || 400, { error: err?.message ?? String(err) });
      }
    }
    if (route === 'DELETE /api/oauth/google/client') {
      clearGoogleClient();
      return json(res, 200, await connectorsStateFor({ botId: url.searchParams.get('botId') || null }));
    }
    if (route === 'POST /api/oauth/google/start') {
      const body = await readBody(req);
      try {
        const flow = await startGoogleOAuth({
          loginHint: body.loginHint || '',
          botId: body.botId || null,
        });
        return json(res, 200, flow);
      } catch (err) {
        return json(res, err?.status || 400, { error: err?.message ?? String(err) });
      }
    }
    if (route === 'GET /api/oauth/google/flow') {
      const found = consumeGoogleFlow(url.searchParams.get('state') || '');
      if (!found) return json(res, 404, { error: 'unknown sign-in' });
      const flowBotId = found.flow.botId || null;
      let connected = null;
      if (found.tokens) {
        try {
          connected = connectGoogleAccount(found.tokens, { botId: flowBotId });
        } catch (err) {
          return json(res, 200, {
            ...found.flow,
            status: 'error',
            error: err?.message ?? String(err),
            connected: null,
            connectors: await connectorsStateFor({ botId: flowBotId }),
          });
        }
      }
      return json(res, 200, {
        ...found.flow,
        connected,
        connectors: await connectorsStateFor({ botId: flowBotId }),
      });
    }
    if (route === 'POST /api/oauth/google/disconnect') {
      let body = {};
      try {
        body = (await readBody(req)) || {};
      } catch {
        body = {};
      }
      const scope = body.botId || url.searchParams.get('botId') || null;
      disconnectGoogle({ botId: scope, accountId: body.accountId || null });
      return json(res, 200, { ok: true, ...(await connectorsStateFor({ botId: scope })) });
    }

    /* ---------------- marketplace (bot templates) ---------------- */
    if (route === 'GET /api/marketplace') {
      return json(res, 200, {
        ...marketplaceState(),
        templates: listMarketplace({
          q: url.searchParams.get('q') || '',
          category: url.searchParams.get('category') || 'All',
        }),
      });
    }

    const marketMatch = /^\/api\/marketplace\/([\w-]+)\/install$/.exec(url.pathname);
    if (marketMatch && req.method === 'POST') {
      const tpl = getMarketplaceTemplate(marketMatch[1]);
      if (!tpl) return json(res, 404, { error: 'template not found' });
      const body = await readBody(req);
      const installModel = cleanModelId(cfg.settings.defaultModel || 'auto');
      if (await smartLocked(res, installModel)) return;
      const bot = createBot({
        name: body.name || tpl.name,
        tagline: tpl.tagline,
        instructions: tpl.instructions,
        template: 'blank',
        model: installModel,
        appearance: tpl.appearance,
        voice: tpl.voice,
      });
      bot.marketplace = tpl.id;
      bot.marketplaceMaker = tpl.maker;
      state.bots.push(bot);
      const session = createSession({ botId: bot.id });
      state.sessions.push(session);
      saveStateSafe();
      return json(res, 200, { bot, session, template: tpl.id });
    }

    /* ---------------- groups ---------------- */
    if (route === 'POST /api/groups') {
      const body = await readBody(req);
      const botIds = (Array.isArray(body.botIds) ? body.botIds : []).filter((id) =>
        state.bots.some((b) => b.id === id),
      );
      if (botIds.length < 2) return json(res, 400, { error: 'pick at least two bots for a group' });
      const group = createGroup({ name: body.name, botIds });
      state.groups.push(group);
      const session = createSession({ groupId: group.id });
      state.sessions.push(session);
      saveStateSafe();
      return json(res, 200, { group, session });
    }

    const groupMatch = /^(\/api\/groups\/)([\w-]+)$/.exec(url.pathname);
    if (groupMatch) {
      const group = state.groups.find((g) => g.id === groupMatch[2]);
      if (!group) return json(res, 404, { error: 'group not found' });
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        if ('name' in body) group.name = String(body.name ?? '').trim().slice(0, 80) || group.name;
        if ('botIds' in body) {
          const botIds = (Array.isArray(body.botIds) ? body.botIds : []).filter((id) =>
            state.bots.some((b) => b.id === id),
          );
          if (botIds.length < 2) {
            return json(res, 400, { error: 'pick at least two bots for a group' });
          }
          group.botIds = [...new Set(botIds)];
        }
        group.updatedAt = nowIso();
        saveStateSafe();
        return json(res, 200, { group });
      }
      if (req.method === 'DELETE') {
        state.groups = state.groups.filter((g) => g.id !== group.id);
        state.sessions = state.sessions.filter((s) => s.groupId !== group.id);
        saveStateSafe();
        return json(res, 200, { ok: true });
      }
    }

    /* ---------------- sessions ---------------- */
    if (route === 'POST /api/sessions') {
      const body = await readBody(req);
      if (body.groupId) {
        const group = state.groups.find((g) => g.id === body.groupId);
        if (!group) return json(res, 404, { error: 'group not found' });
        const session = createSession({ groupId: group.id });
        state.sessions.push(session);
        saveStateSafe();
        return json(res, 200, { session });
      }
      const bot = state.bots.find((b) => b.id === body.botId);
      if (!bot) return json(res, 404, { error: 'bot not found' });
      const session = createSession({ botId: bot.id });
      state.sessions.push(session);
      saveStateSafe();
      return json(res, 200, { session });
    }

    const markRoute = /^\/api\/sessions\/([\w-]+)\/marks$/.exec(url.pathname);
    if (markRoute && req.method === 'PATCH') {
      const {index,role,at,kind,on} = await readBody(req);
      const session = state.sessions.find(s => s.id===markRoute[1]);
      if (!session) return json(res,404,{error:'Chat not found.'});
      if (!Number.isSafeInteger(index) || index < 0 || !['pinned','bookmarked'].includes(kind) || typeof on !== 'boolean')
        return json(res,400,{error:'Invalid message mark.'});
      const message = session.messages[index];
      if (!message || !['user','assistant'].includes(role) || message.role!==role || message.at!==at)
        return json(res,409,{error:'Chat changed. Reopen this conversation before marking a message.'});
      if (on) message[kind]=true;
      else delete message[kind];
      saveStateSafe();
      return json(res,200,{ok:true});
    }

    const sessionMatch = /^(\/api\/sessions\/)([\w-]+)$/.exec(url.pathname);
    if (sessionMatch) {
      const session = state.sessions.find((s) => s.id === sessionMatch[2]);
      if (!session) return json(res, 404, { error: 'session not found' });
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        if ('title' in body) session.title = String(body.title).slice(0, 80);
        if ('model' in body) session.model = body.model;
        saveStateSafe();
        return json(res, 200, { session });
      }
      if (req.method === 'DELETE') {
        // Stop any reply still streaming into this chat before removing it.
        controllers.get(session.id)?.abort();
        controllers.delete(session.id);
        state.sessions = state.sessions.filter((s) => s.id !== session.id);
        saveStateSafe();
        return json(res, 200, { ok: true });
      }
    }

    /* ---------------- providers / models ---------------- */
    if (route === 'GET /api/providers') {
      return json(res, 200, { providers: providerStatus(cfg) });
    }

    const provMatch = /^\/api\/providers\/([\w-]+)$/.exec(url.pathname);
    if (provMatch && req.method === 'POST') {
      const id = provMatch[1];
      if (!PROVIDERS[id]) return json(res, 404, { error: 'unknown provider' });
      const body = await readBody(req);
      cfg.providers[id] ??= {};
      if ('apiKey' in body) cfg.providers[id].apiKey = String(body.apiKey ?? '').trim();
      if ('baseUrl' in body) cfg.providers[id].baseUrl = String(body.baseUrl ?? '').trim();
      saveConfig(cfg);
      clearModelCache(id);
      clearCooldowns();
      return json(res, 200, { provider: providerStatus(cfg).find((p) => p.id === id) });
    }

    const testMatch = /^\/api\/providers\/([\w-]+)\/test$/.exec(url.pathname);
    if (testMatch && req.method === 'POST') {
      const id = testMatch[1];
      if (!PROVIDERS[id]) return json(res, 404, { error: 'unknown provider' });
      try {
        const key = providerKey(cfg, id);
        if (!key && !PROVIDERS[id].local && !PROVIDERS[id].hosted) {
          throw new Error('no API key set');
        }
        const models = await listModels(cfg, id);
        if (id === 'noru' && !models.length) {
          throw new Error('Nova Cloud is unreachable — is the gateway running?');
        }
        return json(res, 200, {
          ok: true,
          count: models.length,
          sample: models.slice(0, 8),
        });
      } catch (err) {
        return json(res, 200, { ok: false, error: err?.message ?? String(err) });
      }
    }

    if (route === 'GET /api/models') {
      const providerId = url.searchParams.get('provider');
      if (providerId) {
        return json(res, 200, { models: await listModels(cfg, providerId) });
      }
      const pool = await buildPool(cfg);
      return json(res, 200, { pool });
    }

    /* ---------------- plans & billing ---------------- */
    if (route === 'GET /api/billing') {
      return json(res, 200, { billing: await getBilling(cfg) });
    }

    if (route === 'POST /api/billing/license') {
      const body = await readBody(req);
      try {
        const billing = await activateLicense(cfg, body.key);
        return json(res, 200, { billing });
      } catch (err) {
        return json(res, 400, { error: err?.message ?? String(err) });
      }
    }

    if (route === 'DELETE /api/billing/license') {
      return json(res, 200, { billing: await clearLicense(cfg) });
    }

    if (route === 'POST /api/billing/discord/link') {
      try {
        const link = await startDiscordLink(cfg);
        return json(res, 200, { link, billing: await getBilling(cfg) });
      } catch (err) {
        return json(res, 400, { error: err?.message ?? String(err) });
      }
    }

    if (route === 'DELETE /api/billing/discord/link') {
      try {
        return json(res, 200, { billing: await unlinkDiscord(cfg) });
      } catch (err) {
        return json(res, 400, { error: err?.message ?? String(err) });
      }
    }

    /* ---------------- owner console (owner's own install/account only) ---------------- */
    if (route === 'GET /api/owner/status') {
      return json(res, 200, await ownerStatus());
    }

    if (route === 'GET /api/owner/overview') {
      return ownerProxy(res, async (access) => {
        const [stats, features, users, licenses, owner] = await Promise.all([
          adminFetch(cfg, '/admin/stats'),
          adminFetch(cfg, '/admin/features'),
          adminFetch(cfg, '/admin/discord/users'),
          adminFetch(cfg, '/admin/licenses'),
          adminFetch(cfg, '/admin/owner'),
        ]);
        return {
          ok: true,
          owner,
          stats,
          features,
          users,
          licenses,
          status: {
            plan: access.plan,
            unlimited: access.unlimited === true,
            adminReady: access.adminReady,
            gateway: access.gateway,
            discord: access.discord,
          },
          fetchedAt: nowIso(),
        };
      });
    }

    if (route === 'GET /api/owner/features') {
      return ownerProxy(res, () => adminFetch(cfg, '/admin/features'));
    }

    if (
      route === 'POST /api/owner/features' ||
      route === 'POST /api/owner/features/add' ||
      route === 'POST /api/owner/features/delete'
    ) {
      const body = await readBody(req);
      const adminPath = route.endsWith('/add')
        ? '/admin/features/add'
        : route.endsWith('/delete')
          ? '/admin/features/delete'
          : '/admin/features';
      return ownerProxy(res, async () => {
        const data = await adminFetch(cfg, adminPath, {
          method: 'POST',
          body: { ...body, by: body.by || 'owner-panel' },
        });
        clearFeatureCache();
        return data;
      });
    }

    if (route === 'POST /api/owner/whitelist') {
      const body = await readBody(req);
      return ownerProxy(res, async () => {
        const data = await adminFetch(cfg, '/admin/discord/whitelist', {
          method: 'POST',
          body: { by: 'owner-panel', ...body },
        });
        clearFeatureCache();
        return data;
      });
    }

    if (route === 'POST /api/owner/licenses') {
      const body = await readBody(req);
      return ownerProxy(res, async () => {
        const data = await adminFetch(cfg, '/admin/licenses', {
          method: 'POST',
          body: { ...body, note: body.note || 'owner panel' },
        });
        return data;
      });
    }

    if (route === 'POST /api/owner/licenses/revoke') {
      const body = await readBody(req);
      return ownerProxy(res, async () => {
        const data = await adminFetch(cfg, '/admin/licenses/revoke', { method: 'POST', body });
        return data;
      });
    }

    if (route === 'POST /api/owner/owner') {
      const body = await readBody(req);
      return ownerProxy(res, async () => {
        const data = await adminFetch(cfg, '/admin/owner', {
          method: 'POST',
          body: { ...body, by: 'owner-panel' },
        });
        clearFeatureCache();
        return data;
      });
    }

    /* ---------------- devices (settings → Devices) ---------------- */
    if (route === 'GET /api/devices') {
      const refresh = ['1', 'true', 'yes'].includes(
        String(url.searchParams.get('refresh') || '').toLowerCase(),
      );
      const info = await detectDevices({ refresh });
      return json(res, 200, { ok: true, ...info });
    }

    if (route === 'POST /api/devices/maestro/install') {
      try {
        const result = await installMaestro();
        return json(res, 200, result);
      } catch (err) {
        const status = Number(err?.status);
        return json(res, status >= 400 && status < 600 ? status : 502, {
          error: err?.message || String(err),
          code: err?.code || 'install_failed',
        });
      }
    }

    /* ---------------- browser (settings → Browser) ---------------- */
    if (route === 'GET /api/browser/config') {
      return json(res, 200, { ok: true, ...browserConfigFromSettings(cfg.settings) });
    }

    if (route === 'GET /api/browser/sites') {
      return json(res, 200, { ok: true, ...sitesState() });
    }

    if (route === 'POST /api/browser/sites') {
      const body = await readBody(req);
      try {
        const result = addSite(body.host ?? body.url ?? '');
        return json(res, 200, { ok: true, ...result });
      } catch (err) {
        const status = Number(err?.status);
        return json(res, status >= 400 && status < 600 ? status : 400, {
          error: err?.message || String(err),
          code: err?.code || 'invalid_host',
        });
      }
    }

    const browserSiteMatch = /^\/api\/browser\/sites\/([^/]+)$/.exec(url.pathname);
    if (browserSiteMatch) {
      let host = browserSiteMatch[1];
      try {
        host = decodeURIComponent(host);
      } catch {
        /* keep raw segment */
      }
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        try {
          const result = setSiteAllowed(host, body.allowed === true);
          return json(res, 200, { ok: true, ...result });
        } catch (err) {
          const status = Number(err?.status);
          return json(res, status >= 400 && status < 600 ? status : 404, {
            error: err?.message || String(err),
            code: err?.code || 'site_not_found',
          });
        }
      }
      if (req.method === 'DELETE') {
        const result = removeSite(host);
        return json(res, 200, { ok: true, ...result });
      }
    }

    if (route === 'POST /api/browser/clear') {
      const sites = clearSites();
      const computer = clearBrowserData();
      return json(res, 200, { ok: true, ...sites, computer });
    }

    /* ---------------- obsidian (settings → Obsidian) ---------------- */
    if (route === 'GET /api/obsidian') {
      return json(res, 200, { ok: true, ...obsidianOverview() });
    }

    if (route === 'POST /api/obsidian/select') {
      const body = await readBody(req);
      try {
        const selected = obsidianSelectVault(body.vault ?? body.path ?? '');
        return json(res, 200, { ok: true, selected, ...obsidianOverview() });
      } catch (err) {
        const status = Number(err?.status);
        return json(res, status >= 400 && status < 600 ? status : 400, {
          error: err?.message || String(err),
          code: err?.code || (status === 404 ? 'vault_not_found' : 'vault_select_failed'),
        });
      }
    }

    if (route === 'POST /api/obsidian/create') {
      const body = await readBody(req);
      try {
        const created = await obsidianCreateVault({
          name: body.name,
          path: body.path,
          open: body.open === true,
        });
        return json(res, 200, { ok: true, created, ...obsidianOverview() });
      } catch (err) {
        const status = Number(err?.status);
        return json(res, status >= 400 && status < 600 ? status : 400, {
          error: err?.message || String(err),
          code: err?.code || 'vault_create_failed',
        });
      }
    }

    if (route === 'POST /api/obsidian/open') {
      const body = await readBody(req);
      try {
        const opened = await obsidianOpenVault(body.vault ?? body.path ?? '');
        return json(res, 200, { ok: true, opened, ...obsidianOverview() });
      } catch (err) {
        const status = Number(err?.status);
        return json(res, status >= 400 && status < 600 ? status : 400, {
          error: err?.message || String(err),
          code: err?.code || (status === 400 ? 'needs_install' : 'open_failed'),
        });
      }
    }

    if (route === 'POST /api/obsidian/install') {
      try {
        const install = await obsidianInstall();
        return json(res, 200, { ok: true, install, ...obsidianOverview() });
      } catch (err) {
        return json(res, 502, {
          error: err?.message || String(err),
          code: 'obsidian_install_failed',
        });
      }
    }

    /* ---------------- usage ---------------- */
    if (route === 'GET /api/usage') {
      let billing = null;
      try {
        billing = await getBilling(cfg);
      } catch {
        billing = null;
      }
      return json(res, 200, usageSummary({ billing }));
    }

    if (route === 'POST /api/usage/refresh') {
      let billing = null;
      try {
        billing = await getBilling(cfg);
      } catch {
        billing = null;
      }
      return json(res, 200, { refreshed: true, ...usageSummary({ billing }) });
    }

    /* ---------------- settings ---------------- */
    if (route === 'POST /api/settings') {
      const body = await readBody(req);
      // Selecting Smart needs an active Nova Plus Pro or Business plan. Saving
      // unrelated settings while an already-saved Smart choice lapsed stays
      // allowed so the user can fix things from the same panel.
      const picksSmart = typeof body.defaultModel === 'string' && isSmartModel(body.defaultModel);
      if (picksSmart && !isSmartModel(cfg.settings.defaultModel)) {
        const access = await checkSmartAccess(cfg);
        if (!access.allowed) {
          return json(res, 403, { error: access.message, code: 'plan_required', plan: access.plan });
        }
      }
      cfg.settings = cleanSettings(body, cfg.settings);
      // Settings is the single source of truth for the model: keep every
      // existing bot in sync so chats, groups and routines all use it.
      for (const bot of state.bots) bot.model = cfg.settings.defaultModel;
      saveStateSafe();
      saveConfig(cfg);
      if (cfg.settings.defaultModel === 'auto' || isSmartModel(cfg.settings.defaultModel)) {
        warmLocalModel(cfg).catch(() => {});
      }
      return json(res, 200, { settings: cfg.settings, syncedBots: state.bots.length });
    }

    /* ---------------- routines ---------------- */
    if (route === 'POST /api/routines') {
      const body = await readBody(req);
      const bot = state.bots.find((b) => b.id === body.botId);
      if (!bot) return json(res, 404, { error: 'bot not found' });
      const routine = createRoutine({
        botId: bot.id,
        name: body.name,
        prompt: body.prompt,
        schedule: body.schedule,
      });
      routine.nextRunAt = routine.enabled ? nextRun(routine.schedule) : null;
      state.routines.push(routine);
      saveStateSafe();
      return json(res, 200, { routine });
    }

    const routineMatch = /^(\/api\/routines\/)([\w-]+)$/.exec(url.pathname);
    if (routineMatch && !url.pathname.endsWith('/run')) {
      const routine = state.routines.find((r) => r.id === routineMatch[2]);
      if (!routine) return json(res, 404, { error: 'routine not found' });
      if (req.method === 'PATCH') {
        const body = await readBody(req);
        for (const field of ['name', 'prompt', 'schedule', 'enabled']) {
          if (field in body) routine[field] = body[field];
        }
        routine.nextRunAt = routine.enabled ? nextRun(routine.schedule) : null;
        saveStateSafe();
        return json(res, 200, { routine });
      }
      if (req.method === 'DELETE') {
        state.routines = state.routines.filter((r) => r.id !== routine.id);
        saveStateSafe();
        return json(res, 200, { ok: true });
      }
    }

    const runMatch = /^\/api\/routines\/([\w-]+)\/run$/.exec(url.pathname);
    if (runMatch && req.method === 'POST') {
      const routineId = runMatch[1];
      if (!state.routines.some((r) => r.id === routineId)) {
        return json(res, 404, { error: 'routine not found' });
      }
      if (runningRoutines.has(routineId)) {
        return json(res, 409, { error: 'already running' });
      }
      runningRoutines.add(routineId);
      try {
        const run = await executeRoutine({
          cfg,
          state,
          save: saveStateSafe,
          town2State,
          saveTown2: saveTown2StateSafe,
          routineId,
          trigger: 'manual',
        });
        return json(res, 200, { run });
      } finally {
        runningRoutines.delete(routineId);
      }
    }

    /* ---------------- misc ---------------- */
    if (route === 'GET /api/runs') {
      return json(res, 200, { runs: state.runs.slice(-60) });
    }

    if (req.method === 'GET') return serveStatic(req, res);

    return json(res, 404, { error: 'not found' });
  } catch (err) {
    if (!res.headersSent) {
      json(res, 500, { error: err?.message ?? String(err) });
    } else {
      try {
        res.end();
      } catch {
        /* noop */
      }
    }
  }
}

const mobileAccess = createMobileAccess({
  cfg,
  saveConfig,
  handler: requestHandler,
  publicDir: PUBLIC,
});
const server = http.createServer(requestHandler);

startScheduler({ cfg, state, save: saveStateSafe, town2State, saveTown2: saveTown2StateSafe, running: runningRoutines });
startComputerWatcher();

// Release the voice helper / microphone / warm TTS processes when the server goes away.
process.once('exit', () => {
  try {
    stopVoice();
  } catch {
    /* ignore */
  }
  try {
    stopTts();
  } catch {
    /* ignore */
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    try {
      stopVoice();
    } catch {
      /* ignore */
    }
    try {
      stopTts();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
}

/** Start listening. Pass 0 for an OS-assigned free port. */
export function startServer(port = PORT, host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const onError = (err) => reject(err);
    server.once('error', onError);
    server.listen(port, host, async () => {
      server.removeListener('error', onError);
      const addr = server.address();
      // Every Nova app/download heartbeats to Nova Cloud so the owner console
      // can show live CCU + who is online. Failure is silent (offline gateway).
      startPresenceHeartbeat(cfg);
      // Warm the preferred local model in the background so the first chat
      // reply is fast instead of waiting for Ollama to load weights.
      if (cfg.settings.defaultModel === 'auto' || isSmartModel(cfg.settings.defaultModel)) {
        warmLocalModel(cfg).catch(() => {});
      }
      // Phone/tablet listener is separate from the loopback desktop server and
      // only comes up when the owner enabled it in Settings.
      await mobileAccess.startIfEnabled();
      resolve({ port: addr.port, server, mobile: mobileAccess });
    });
  });
}

// Auto-start only when run directly, not when imported by Electron.
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  startServer(PORT)
    .then(({ port }) => {
      console.log(`\n  noru  →  http://localhost:${port}\n`);
      console.log(`  data: ${path.dirname(PUBLIC)}  ·  ctrl+c to stop\n`);
    })
    .catch((err) => {
      console.error(`could not start server: ${err.message}`);
      process.exit(1);
    });
}
