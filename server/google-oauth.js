import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { HOME } from './store.js';
import { readJson, writeJson, nowIso } from './util.js';

/**
 * Google sign-in for connectors (OAuth 2.0 loopback flow, RFC 8252).
 *
 * The user creates a free "Desktop app" OAuth client in Google Cloud Console
 * (or sets GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) and saves it once. Clicking
 * "Connect Google" then opens Google's consent screen in the system browser;
 * Google redirects back to a short-lived loopback listener on 127.0.0.1, which
 * exchanges the code (with PKCE) for access + refresh tokens. Refresh tokens
 * let the Gmail / Drive / Calendar / Docs / Sheets connectors keep working
 * without pasting hourly tokens by hand.
 *
 * Tokens are stored locally in ~/.noru/connectors.json (0600) by connectors.js;
 * only the OAuth client config lives in ~/.noru/oauth.json here.
 */

export const OAUTH_FILE = path.join(HOME, 'oauth.json');
export const GOOGLE_CONNECTOR_IDS = ['gmail', 'google_calendar', 'google_drive', 'google_docs', 'google_sheets'];

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
];

const FLOW_TTL_MS = 5 * 60_000;
const FLOW_KEEP_MS = 15 * 60_000;

const authEndpoint = () => process.env.GOOGLE_OAUTH_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint = () => process.env.GOOGLE_OAUTH_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const userinfoEndpoint = () => process.env.GOOGLE_OAUTH_USERINFO_URL || 'https://openidconnect.googleapis.com/v1/userinfo';

const scopes = () => {
  const custom = String(process.env.GOOGLE_OAUTH_SCOPES || '').trim();
  return custom ? custom.split(/\s+/).filter(Boolean) : GOOGLE_SCOPES.slice();
};

function readStore() {
  const data = readJson(OAUTH_FILE, null);
  return data && typeof data === 'object' ? data : {};
}

function writeStore(data) {
  try {
    writeJson(OAUTH_FILE, data);
    try {
      fs.chmodSync(OAUTH_FILE, 0o600);
    } catch {
      /* windows ignores posix modes */
    }
  } catch (err) {
    const e = new Error(`Could not save Google sign-in settings: ${err?.message || err}`);
    e.status = 500;
    throw e;
  }
}

/** The saved (or env-provided) Google OAuth client. */
export function googleClient() {
  const g = readStore().google || {};
  const savedId = String(g.clientId || '').trim();
  const savedSecret = String(g.clientSecret || '').trim();
  const envId = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  const envSecret = String(process.env.GOOGLE_CLIENT_SECRET || '').trim();
  const clientId = savedId || envId;
  const clientSecret = savedId ? savedSecret || envSecret : envSecret;
  return { clientId, clientSecret, source: savedId ? 'saved' : envId ? 'env' : null };
}

function maskClientId(id) {
  const s = String(id || '');
  if (!s) return '';
  if (s.length <= 20) return `${s.slice(0, 4)}…${s.slice(-4)}`;
  return `${s.slice(0, 14)}…${s.slice(-22)}`;
}

export function googleOAuthStatus() {
  const { clientId, clientSecret, source } = googleClient();
  return {
    configured: !!clientId,
    source,
    clientId: maskClientId(clientId),
    hasSecret: !!clientSecret,
    scopes: scopes(),
    apps: GOOGLE_CONNECTOR_IDS.slice(),
    consoleUrl: 'https://console.cloud.google.com/apis/credentials',
  };
}

/** Save the user's own Google OAuth client (Desktop app type). */
export function saveGoogleClient({ clientId, clientSecret } = {}) {
  const store = readStore();
  const prev = store.google || {};
  const idIn = String(clientId ?? '').trim();
  const secretIn = String(clientSecret ?? '').trim();
  const keepMasked = (v) => !v || v.includes('•') || v.includes('…');
  let clientIdOut = idIn;
  if (keepMasked(idIn)) clientIdOut = String(prev.clientId || '').trim();
  if (!clientIdOut) {
    const err = new Error('Google Client ID is required');
    err.status = 400;
    throw err;
  }
  if (!/^[A-Za-z0-9._-]{8,300}$/.test(clientIdOut)) {
    const err = new Error('That does not look like a Google Client ID (it usually ends with .apps.googleusercontent.com)');
    err.status = 400;
    throw err;
  }
  let secretOut = secretIn;
  if (keepMasked(secretIn)) secretOut = String(prev.clientSecret || '').trim();
  if (secretOut && !/^[A-Za-z0-9._-]{4,300}$/.test(secretOut)) {
    const err = new Error('That does not look like a Google Client secret');
    err.status = 400;
    throw err;
  }
  store.google = { clientId: clientIdOut, clientSecret: secretOut, updatedAt: nowIso() };
  writeStore(store);
  return googleOAuthStatus();
}

export function clearGoogleClient() {
  const store = readStore();
  delete store.google;
  writeStore(store);
  return googleOAuthStatus();
}

/* ------------------------------------------------------------------ */
/* In-flight sign-in flows                                             */
/* ------------------------------------------------------------------ */

const flows = new Map();

function pruneFlows() {
  const now = Date.now();
  for (const [state, f] of flows) {
    if (now - (f.finishedAt || f.createdAt) > FLOW_KEEP_MS) {
      closeFlowServer(f);
      flows.delete(state);
    }
  }
}

function closeFlowServer(flow) {
  if (flow.timer) {
    clearTimeout(flow.timer);
    flow.timer = null;
  }
  if (flow.server) {
    const s = flow.server;
    flow.server = null;
    try {
      s.close();
    } catch {
      /* ignore */
    }
    // let the in-flight callback response flush before dropping idle sockets
    const drop = setTimeout(() => {
      try {
        s.closeAllConnections?.();
      } catch {
        /* ignore */
      }
    }, 1500);
    drop.unref?.();
  }
}

function respondHtml(res, status, title, message) {
  const body = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f0f10;color:#eef0f4;font-family:"Segoe UI",system-ui,-apple-system,sans-serif}
.card{max-width:440px;margin:24px;padding:34px 32px;border-radius:20px;background:#17181c;border:1px solid rgba(255,255,255,.09);box-shadow:0 30px 80px -30px rgba(0,0,0,.8);text-align:center}
.ic{width:52px;height:52px;margin:0 auto 16px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700;background:#1a73e8;color:#fff}
h1{margin:0 0 8px;font-size:20px;font-weight:650}p{margin:0;color:#a3a8b3;font-size:14px;line-height:1.55}</style></head>
<body><div class="card"><div class="ic">G</div><h1>${title}</h1><p>${message}</p></div></body></html>`;
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function decodeJwtPayload(jwt) {
  try {
    const part = String(jwt || '').split('.')[1];
    if (!part) return null;
    return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  } catch {
    return null;
  }
}

async function exchangeCode(code, redirectUri, verifier) {
  const { clientId, clientSecret } = googleClient();
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: clientId,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
  if (clientSecret) form.set('client_secret', clientSecret);
  const res = await fetch(tokenEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok || !data?.access_token) {
    const msg = data?.error_description || data?.error || `HTTP ${res.status}`;
    throw new Error(`Google rejected the sign-in (${String(msg).slice(0, 200)})`);
  }
  return data;
}

async function fetchUserInfo(tokens) {
  const fallback = decodeJwtPayload(tokens.id_token) || {};
  try {
    const res = await fetch(userinfoEndpoint(), {
      headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (res.ok) {
      const data = await res.json();
      if (data && (data.email || data.sub)) {
        return { email: data.email || fallback.email || '', name: data.name || fallback.name || '', picture: data.picture || fallback.picture || '' };
      }
    }
  } catch {
    /* fall back to the id_token claims */
  }
  return { email: fallback.email || '', name: fallback.name || '', picture: fallback.picture || '' };
}

/**
 * Start a Google sign-in. Resolves with the consent URL to open in the
 * browser; the loopback listener finishes the flow in the background.
 */
export async function startGoogleOAuth({ loginHint = '', botId = null } = {}) {
  pruneFlows();
  const { clientId, clientSecret } = googleClient();
  if (!clientId) {
    const err = new Error('Google sign-in is not set up yet. Add your Google OAuth client first.');
    err.status = 400;
    throw err;
  }
  const state = crypto.randomBytes(24).toString('hex');
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const flow = {
    state,
    verifier,
    status: 'pending',
    botId: botId ? String(botId) : '',
    email: '',
    name: '',
    picture: '',
    error: null,
    tokens: null,
    applied: false,
    createdAt: Date.now(),
    finishedAt: 0,
    expiresAt: Date.now() + FLOW_TTL_MS,
    redirectUri: '',
    server: null,
    timer: null,
  };

  const server = http.createServer(async (req, res) => {
    let u;
    try {
      u = new URL(req.url, 'http://127.0.0.1');
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    if (u.pathname !== '/oauth/callback') {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const st = u.searchParams.get('state') || '';
    const target = flows.get(st);
    if (!target || target !== flow) {
      respondHtml(res, 400, 'This sign-in link has expired', 'Return to Nova and click Connect Google again.');
      return;
    }
    if (flow.status !== 'pending') {
      respondHtml(res, 200, 'Already handled', 'You can close this tab and return to Nova.');
      return;
    }
    const error = u.searchParams.get('error') || '';
    const code = u.searchParams.get('code') || '';
    if (error) {
      flow.status = 'error';
      flow.error = error === 'access_denied' ? 'Google sign-in was cancelled' : `Google returned: ${String(error).slice(0, 120)}`;
      flow.finishedAt = Date.now();
      closeFlowServer(flow);
      respondHtml(res, 200, 'Sign-in cancelled', 'You can close this tab and return to Nova.');
      return;
    }
    if (!code) {
      flow.status = 'error';
      flow.error = 'Google did not return an authorization code';
      flow.finishedAt = Date.now();
      closeFlowServer(flow);
      respondHtml(res, 400, 'Could not connect Google', flow.error);
      return;
    }
    try {
      const tok = await exchangeCode(code, flow.redirectUri, flow.verifier);
      const info = await fetchUserInfo(tok);
      flow.status = 'connected';
      flow.email = String(info.email || '').trim();
      flow.name = String(info.name || '').trim();
      flow.picture = String(info.picture || '').trim();
      flow.tokens = {
        accessToken: tok.access_token,
        refreshToken: tok.refresh_token || '',
        expiresAt: Date.now() + (Number(tok.expires_in) || 3600) * 1000,
        scope: tok.scope || scopes().join(' '),
        email: flow.email,
        name: flow.name,
        picture: flow.picture,
      };
      flow.finishedAt = Date.now();
      closeFlowServer(flow);
      respondHtml(res, 200, 'Google connected', flow.email ? `${flow.email} is connected. You can close this tab and return to Nova.` : 'You can close this tab and return to Nova.');
    } catch (err) {
      flow.status = 'error';
      flow.error = err?.message || String(err);
      flow.finishedAt = Date.now();
      closeFlowServer(flow);
      respondHtml(res, 200, 'Could not connect Google', String(flow.error).slice(0, 240));
    }
  });
  flow.server = server;

  await new Promise((resolve, reject) => {
    server.once('error', (err) => reject(new Error(`Could not start the Google sign-in listener: ${err?.message || err}`)));
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  flow.redirectUri = `http://127.0.0.1:${port}/oauth/callback`;
  flows.set(state, flow);

  flow.timer = setTimeout(() => {
    if (flow.status === 'pending') {
      flow.status = 'error';
      flow.error = 'Timed out waiting for Google sign-in. Try again.';
      flow.finishedAt = Date.now();
      closeFlowServer(flow);
    }
  }, FLOW_TTL_MS);
  flow.timer.unref?.();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: flow.redirectUri,
    response_type: 'code',
    scope: scopes().join(' '),
    access_type: 'offline',
    prompt: 'select_account consent',
    include_granted_scopes: 'true',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  if (loginHint) params.set('login_hint', String(loginHint).slice(0, 200));
  return {
    state,
    url: `${authEndpoint()}?${params.toString()}`,
    redirectUri: flow.redirectUri,
    expiresAt: flow.expiresAt,
  };
}

/**
 * Poll an in-flight sign-in. Returns the public flow state and, exactly once
 * when connected, the token bundle for connectors.js to store.
 */
export function consumeGoogleFlow(state) {
  pruneFlows();
  const flow = flows.get(String(state || ''));
  if (!flow) return null;
  let tokens = null;
  if (flow.status === 'connected' && !flow.applied) {
    flow.applied = true;
    tokens = flow.tokens;
  }
  return {
    flow: {
      state: flow.state,
      status: flow.status,
      email: flow.email || '',
      name: flow.name || '',
      botId: flow.botId || null,
      error: flow.error || null,
    },
    tokens,
  };
}

/** Exchange a stored refresh token for a fresh access token. */
export async function refreshGoogleAccessToken(refreshToken) {
  const rt = String(refreshToken || '').trim();
  if (!rt) throw new Error('No refresh token — reconnect Google in Connect apps.');
  const { clientId, clientSecret } = googleClient();
  if (!clientId) throw new Error('Google sign-in is not configured — reconnect Google in Connect apps.');
  const form = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: rt, client_id: clientId });
  if (clientSecret) form.set('client_secret', clientSecret);
  const res = await fetch(tokenEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: form,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok || !data?.access_token) {
    const msg = data?.error_description || data?.error || `HTTP ${res.status}`;
    throw new Error(`Google token refresh failed (${String(msg).slice(0, 200)})`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || rt,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
    scope: data.scope || '',
  };
}
