import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './store.js';
import { readJson, writeJson, uid, nowIso, truncate } from './util.js';
import { recordActivity } from './computers.js';
import { GOOGLE_CONNECTOR_IDS, googleOAuthStatus, refreshGoogleAccessToken } from './google-oauth.js';
import { listGmailMessages, getGmailMessage, sendGmailMessage } from './gmail-app-password.js';

/**
 * Connector catalog — the apps Nova bots can use once you connect them.
 * Accounts + credentials live locally in ~/.noru/connectors.json (0600).
 * Connected apps are available to every bot unless a bot turns them off or
 * sets `shareOwnConnectors: false`.
 */

export const CONNECTORS_FILE = path.join(HOME, 'connectors.json');
export const CONNECTOR_CATEGORIES = [
  'Password managers',
  'Productivity',
  'Communication',
  'Design & media',
  'Developer tools',
  'Finance',
  'Marketing & sales',
  'Customer support',
];
const MASK = '••••••••';

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const f = (key, label, placeholder = '', type = 'password', help = '') => ({ key, label, placeholder, type, help });

async function httpJson(url, { method = 'GET', headers = {}, body, timeout = 20_000 } = {}) {
  const opts = {
    method,
    headers: {
      'User-Agent': 'Nova/1.0',
      Accept: 'application/json',
      ...headers,
    },
    signal: AbortSignal.timeout(timeout),
  };
  if (body !== undefined && body !== null) {
    opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
    opts.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg =
      data?.message ||
      data?.error?.message ||
      (typeof data?.error === 'string' ? data.error : '') ||
      data?.errors?.[0]?.message ||
      text ||
      '';
    throw new Error(`HTTP ${res.status}${msg ? `: ${String(msg).slice(0, 240)}` : ''}`);
  }
  return data ?? text;
}

function fmt(data, max = 16_000) {
  if (typeof data === 'string') return truncate(data, max);
  return truncate(JSON.stringify(data, null, 2), max);
}

const bearer = (cred, key = 'token') => ({
  Authorization: `Bearer ${String(cred?.[key] ?? '').trim()}`,
});

const trimBase = (s) => String(s || '').trim().replace(/\/+$/, '');

/* ------------------------------------------------------------------ */
/* Tool factory                                                        */
/* ------------------------------------------------------------------ */

/** t(description, properties, required, risk, run) */
const t = (description, props, required, risk, run) => ({
  description,
  parameters: { type: 'object', properties: props || {}, required: required || [] },
  risk: risk || 'safe',
  run,
});

const S = (description) => ({ type: 'string', description });

function genericApiTool(c) {
  if (!c.api) return null;
  return t(
    `Call any REST endpoint on ${c.name}. "path" is relative to ${typeof c.api.baseUrl === 'string' ? c.api.baseUrl : 'the account URL'} (no scheme or host). Use for anything the named tools don't cover.`,
    {
      path: S('Relative path, e.g. "/repos/owner/name/issues" or "users/me"'),
      method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], description: 'HTTP method (default GET)' },
      query: { type: 'object', description: 'Query string parameters' },
      body: { type: 'object', description: 'JSON request body (for POST/PUT/PATCH)' },
    },
    ['path'],
    'write', // re-evaluated per call in toolRisk()
    async (ctx) => {
      const args = ctx.args || {};
      const baseRaw = typeof c.api.baseUrl === 'function' ? c.api.baseUrl(ctx.cred) : c.api.baseUrl;
      const base = trimBase(baseRaw);
      if (!base) throw new Error(`${c.name} needs its account URL first. Reconnect it in Connect apps.`);
      const needs = c.api.needs || [];
      for (const key of needs) {
        if (!String(ctx.cred?.[key] ?? '').trim()) {
          const field = (c.fields || []).find((x) => x.key === key);
          throw new Error(`${c.name} needs ${field?.label || key}. Reconnect ${c.name} in Connect apps to add it.`);
        }
      }
      const rel = String(args.path || '').replace(/^\/+/, '');
      if (/^[a-z][a-z0-9+.-]*:/i.test(rel) || rel.includes('..')) {
        throw new Error('path must be relative to the app API (no scheme, no "..")');
      }
      const url = new URL(`${base}${rel ? `/${rel}` : ''}`);
      for (const [k, v] of Object.entries(args.query || {})) {
        if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
      }
      const method = String(args.method || 'GET').toUpperCase();
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new Error('unsupported method');
      const headers = typeof c.api.headers === 'function' ? c.api.headers(ctx.cred) : { ...(c.api.headers || {}) };
      if (method !== 'GET' && c.api.rawHeaders) Object.assign(headers, c.api.rawHeaders);
      const data = await httpJson(url.toString(), {
        method,
        headers,
        body: method === 'GET' ? undefined : args.body ?? undefined,
      });
      return fmt(data);
    },
  );
}

function makeConnector(def) {
  const c = { ...def, recommended: !!def.recommended, oauth: def.oauth || null };
  c.fields = c.fields || [];
  c.tools = { ...(c.tools || {}) };
  if (c.api && !c.tools.api_request) c.tools.api_request = genericApiTool(c);
  return c;
}

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

const CONNECTORS = [
  /* ---- Password managers ---- */
  makeConnector({
    id: '1password',
    name: '1Password',
    category: 'Password managers',
    col: '#1a8cff',
    glyph: '1',
    description: 'Let Nova sign in to sites on its computer using your vault.',
    fields: [f('serviceAccountToken', 'Service account token', 'ops_eyJ…')],
    api: {
      baseUrl: 'https://api.1password.com/v1',
      headers: (cred) => bearer(cred, 'serviceAccountToken'),
      needs: ['serviceAccountToken'],
    },
  }),

  /* ---- Productivity ---- */
  makeConnector({
    id: 'atlassian',
    name: 'Atlassian',
    category: 'Productivity',
    col: '#2684ff',
    glyph: 'A',
    recommended: true,
    description: 'Atlassian plugin for Nova with Jira issues and Confluence search.',
    fields: [
      f('site', 'Site URL', 'https://your-domain.atlassian.net', 'text'),
      f('email', 'Account email', 'you@company.com', 'text'),
      f('token', 'API token', 'Paste your Atlassian API token'),
    ],
    api: {
      baseUrl: (cred) => {
        const site = trimBase(cred.site);
        if (!site) return '';
        return /^https?:\/\//i.test(site) ? site : `https://${site}`;
      },
      headers: (cred) => ({
        Authorization: `Basic ${Buffer.from(`${String(cred.email || '').trim()}:${String(cred.token || '').trim()}`).toString('base64')}`,
      }),
      needs: ['site', 'email', 'token'],
    },
    tools: {
      list_projects: t('List Jira projects you can access.', {}, [], 'safe', async (ctx) => {
        const site = trimBase(ctx.cred.site);
        if (!site) throw new Error('Atlassian needs a site URL — reconnect it in Connect apps.');
        const data = await httpJson(`${site.startsWith('http') ? site : `https://${site}`}/rest/api/3/project/search?maxResults=50`, {
          headers: { Authorization: `Basic ${Buffer.from(`${ctx.cred.email}:${ctx.cred.token}`).toString('base64')}` },
        });
        return fmt((data.values || []).map((p) => ({ key: p.key, name: p.name, type: p.projectTypeKey })));
      }),
      search_issues: t('Search Jira issues with a JQL query.', { jql: S('JQL, e.g. project = ENG AND status != Done'), limit: { type: 'integer' } }, ['jql'], 'safe', async (ctx) => {
        const site = trimBase(ctx.cred.site);
        if (!site) throw new Error('Atlassian needs a site URL — reconnect it in Connect apps.');
        const base = site.startsWith('http') ? site : `https://${site}`;
        const headers = { Authorization: `Basic ${Buffer.from(`${ctx.cred.email}:${ctx.cred.token}`).toString('base64')}` };
        const q = new URLSearchParams({ jql: ctx.args.jql, maxResults: String(Math.min(50, Number(ctx.args.limit) || 20)), fields: 'summary,status,assignee,priority' });
        const data = await httpJson(`${base}/rest/api/3/search/jql?${q}`, { headers });
        return fmt((data.issues || []).map((i) => ({ key: i.key, summary: i.fields?.summary, status: i.fields?.status?.name, assignee: i.fields?.assignee?.displayName || null })));
      }),
      create_issue: t('Create a new Jira issue.', { projectKey: S('Project key, e.g. ENG'), summary: S('Issue title'), description: S('Plain-text description') }, ['projectKey', 'summary'], 'write', async (ctx) => {
        const site = trimBase(ctx.cred.site);
        if (!site) throw new Error('Atlassian needs a site URL — reconnect it in Connect apps.');
        const base = site.startsWith('http') ? site : `https://${site}`;
        const headers = { Authorization: `Basic ${Buffer.from(`${ctx.cred.email}:${ctx.cred.token}`).toString('base64')}` };
        const body = {
          fields: {
            project: { key: ctx.args.projectKey },
            summary: ctx.args.summary,
            issuetype: { name: 'Task' },
            ...(ctx.args.description
              ? { description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: String(ctx.args.description) }] }] } }
              : {}),
          },
        };
        const data = await httpJson(`${base}/rest/api/3/issue`, { method: 'POST', headers, body });
        return `created ${data.key}: ${ctx.args.summary}`;
      }),
    },
  }),
  makeConnector({
    id: 'google_sheets',
    name: 'Google Sheets',
    category: 'Productivity',
    col: '#0f9d58',
    glyph: '▦',
    recommended: true,
    description: 'Read, write, and append spreadsheet data.',
    oauth: 'google',
    fields: [f('accessToken', 'Google OAuth access token', 'ya29.…')],
    api: {
      baseUrl: 'https://sheets.googleapis.com/v4/spreadsheets',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
    tools: {
      read_range: t('Read values from a spreadsheet range.', { spreadsheetId: S('Spreadsheet ID from the URL'), range: S('A1 range, e.g. Sheet1!A1:D20') }, ['spreadsheetId', 'range'], 'safe', async (ctx) => {
        const data = await httpJson(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(ctx.args.spreadsheetId)}/values/${encodeURIComponent(ctx.args.range)}`, { headers: bearer(ctx.cred, 'accessToken') });
        return fmt(data.values || []);
      }),
      append_row: t('Append a row of values to a sheet range.', { spreadsheetId: S('Spreadsheet ID'), range: S('Range, e.g. Sheet1!A:D'), values: { type: 'array', items: { type: 'string' }, description: 'Cell values for one row' } }, ['spreadsheetId', 'range', 'values'], 'write', async (ctx) => {
        const data = await httpJson(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(ctx.args.spreadsheetId)}/values/${encodeURIComponent(ctx.args.range)}:append?valueInputOption=USER_ENTERED`,
          { method: 'POST', headers: bearer(ctx.cred, 'accessToken'), body: { values: [Array.isArray(ctx.args.values) ? ctx.args.values : [String(ctx.args.values ?? '')]] } },
        );
        return `appended ${data.updates?.updatedRows ?? 1} row`;
      }),
    },
  }),
  makeConnector({
    id: 'google_docs',
    name: 'Google Docs',
    category: 'Productivity',
    col: '#4285f4',
    glyph: 'D',
    recommended: true,
    description: 'Read, create, and edit documents.',
    oauth: 'google',
    fields: [f('accessToken', 'Google OAuth access token', 'ya29.…')],
    api: {
      baseUrl: 'https://docs.googleapis.com/v1/documents',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
    tools: {
      get_document: t('Read a Google Doc as plain text.', { documentId: S('Document ID from the URL') }, ['documentId'], 'safe', async (ctx) => {
        const data = await httpJson(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(ctx.args.documentId)}`, { headers: bearer(ctx.cred, 'accessToken') });
        const text = (data.body?.content || [])
          .flatMap((el) => el.paragraph?.elements || [])
          .map((e) => e.textRun?.content || '')
          .join('');
        return truncate(`${data.title || 'Document'}\n\n${text || '(empty document)'}`, 12_000);
      }),
      create_document: t('Create a new blank Google Doc with an optional title.', { title: S('Document title') }, ['title'], 'write', async (ctx) => {
        const data = await httpJson('https://docs.googleapis.com/v1/documents', { method: 'POST', headers: bearer(ctx.cred, 'accessToken'), body: { title: ctx.args.title } });
        return `created document ${data.documentId}: ${data.title}`;
      }),
    },
  }),
  makeConnector({
    id: 'google_drive',
    name: 'Google Drive',
    category: 'Productivity',
    col: '#34a853',
    glyph: '△',
    description: 'Find and browse files in Google Drive.',
    oauth: 'google',
    fields: [f('accessToken', 'Google OAuth access token', 'ya29.…')],
    api: {
      baseUrl: 'https://www.googleapis.com/drive/v3',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
    tools: {
      list_files: t('List or search files in Google Drive.', { query: S('Search text (optional)'), limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const q = ctx.args.query ? `name contains '${String(ctx.args.query).replace(/'/g, "\\'")}' and trashed = false` : 'trashed = false';
        const params = new URLSearchParams({ q, pageSize: String(Math.min(50, Number(ctx.args.limit) || 20)), fields: 'files(id,name,mimeType,modifiedTime,webViewLink)' });
        const data = await httpJson(`https://www.googleapis.com/drive/v3/files?${params}`, { headers: bearer(ctx.cred, 'accessToken') });
        return fmt(data.files || []);
      }),
    },
  }),
  makeConnector({
    id: 'google_calendar',
    name: 'Google Calendar',
    category: 'Productivity',
    col: '#1a73e8',
    glyph: 'G',
    description: 'Check your schedule and create events.',
    oauth: 'google',
    fields: [f('accessToken', 'Google OAuth access token', 'ya29.…')],
    api: {
      baseUrl: 'https://www.googleapis.com/calendar/v3',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
    tools: {
      list_events: t('List upcoming events on your primary calendar.', { days: { type: 'integer', description: 'How many days ahead (default 7)' } }, [], 'safe', async (ctx) => {
        const days = Math.max(1, Math.min(60, Number(ctx.args.days) || 7));
        const timeMin = new Date().toISOString();
        const timeMax = new Date(Date.now() + days * 86400000).toISOString();
        const params = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '40' });
        const data = await httpJson(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`, { headers: bearer(ctx.cred, 'accessToken') });
        return fmt((data.items || []).map((e) => ({ summary: e.summary, start: e.start?.dateTime || e.start?.date, end: e.end?.dateTime || e.end?.date, location: e.location || null })));
      }),
      create_event: t('Create a calendar event.', { summary: S('Event title'), start: S('ISO start, e.g. 2026-05-04T10:00:00Z'), end: S('ISO end'), description: S('Optional details'), location: S('Optional location') }, ['summary', 'start', 'end'], 'write', async (ctx) => {
        const data = await httpJson('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
          method: 'POST',
          headers: bearer(ctx.cred, 'accessToken'),
          body: { summary: ctx.args.summary, description: ctx.args.description || undefined, location: ctx.args.location || undefined, start: { dateTime: ctx.args.start }, end: { dateTime: ctx.args.end } },
        });
        return `created event "${data.summary}" (${data.htmlLink || data.id})`;
      }),
    },
  }),
  makeConnector({
    id: 'notion',
    name: 'Notion',
    category: 'Productivity',
    col: '#f5f5f5',
    glyph: 'N',
    description: 'Search pages and add notes to your Notion workspace.',
    fields: [f('token', 'Internal integration token', 'ntn_… or secret_…')],
    api: {
      baseUrl: 'https://api.notion.com/v1',
      headers: (cred) => ({ ...bearer(cred, 'token'), 'Notion-Version': '2022-06-28' }),
      needs: ['token'],
    },
    tools: {
      search: t('Search pages and databases shared with your integration.', { query: S('Search text (optional)'), limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const data = await httpJson('https://api.notion.com/v1/search', {
          method: 'POST',
          headers: { ...bearer(ctx.cred, 'token'), 'Notion-Version': '2022-06-28' },
          body: { query: ctx.args.query || undefined, page_size: Math.min(50, Number(ctx.args.limit) || 15) },
        });
        return fmt(
          (data.results || []).map((r) => ({
            id: r.id,
            type: r.object,
            title: (r.title || r.properties?.title?.title || r.properties?.Name?.title || []).map((x) => x.plain_text).join('') || r.url,
            url: r.url,
          })),
        );
      }),
      create_page: t('Create a new page under a parent page or database.', { parentId: S('Parent page or database ID'), title: S('Page title'), content: S('Body paragraph text') }, ['parentId', 'title'], 'write', async (ctx) => {
        const isDb = String(ctx.args.parentType || '').toLowerCase() === 'database';
        const body = {
          parent: isDb ? { database_id: ctx.args.parentId } : { page_id: ctx.args.parentId },
          properties: isDb ? { title: { title: [{ text: { content: ctx.args.title } }] } } : { title: { title: [{ text: { content: ctx.args.title } }] } },
          ...(ctx.args.content
            ? { children: [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: String(ctx.args.content) } }] } }] }
            : {}),
        };
        const data = await httpJson('https://api.notion.com/v1/pages', {
          method: 'POST',
          headers: { ...bearer(ctx.cred, 'token'), 'Notion-Version': '2022-06-28' },
          body,
        });
        return `created page ${data.id}${data.url ? ` — ${data.url}` : ''}`;
      }),
    },
  }),
  makeConnector({
    id: 'onedrive',
    name: 'OneDrive',
    category: 'Productivity',
    col: '#0a64c2',
    glyph: '☁',
    recommended: true,
    description: 'Browse, search, and read Microsoft OneDrive files.',
    fields: [f('accessToken', 'Microsoft Graph access token', 'eyJ…')],
    api: {
      baseUrl: 'https://graph.microsoft.com/v1.0',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
    tools: {
      list_files: t('List files in a OneDrive folder (default: root).', { path: S('Folder path, e.g. Documents (optional)') }, [], 'safe', async (ctx) => {
        const rel = String(ctx.args.path || '').replace(/^\/+|\/+$/g, '');
        const url = rel ? `https://graph.microsoft.com/v1.0/me/drive/root:/${encodeURI(rel)}:/children` : 'https://graph.microsoft.com/v1.0/me/drive/root/children';
        const data = await httpJson(url, { headers: bearer(ctx.cred, 'accessToken') });
        return fmt((data.value || []).map((x) => ({ name: x.name, type: x.folder ? 'folder' : 'file', size: x.size, modified: x.lastModifiedDateTime, url: x.webUrl })));
      }),
      search_files: t('Search OneDrive files.', { query: S('Search text') }, ['query'], 'safe', async (ctx) => {
        const data = await httpJson(`https://graph.microsoft.com/v1.0/me/drive/root/search(q='${encodeURIComponent(ctx.args.query)}')`, { headers: bearer(ctx.cred, 'accessToken') });
        return fmt((data.value || []).slice(0, 25).map((x) => ({ name: x.name, type: x.folder ? 'folder' : 'file', url: x.webUrl })));
      }),
    },
  }),
  makeConnector({
    id: 'linear',
    name: 'Linear',
    category: 'Productivity',
    col: '#5e6ad2',
    glyph: 'L',
    description: 'View and create issues in Linear.',
    fields: [f('token', 'Personal API key', 'lin_api_…')],
    api: {
      baseUrl: 'https://api.linear.app/graphql',
      headers: (cred) => ({ Authorization: String(cred?.token ?? '').trim() }),
      needs: ['token'],
    },
    tools: {
      list_issues: t('List recent issues from Linear.', { limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const n = Math.min(40, Number(ctx.args.limit) || 15);
        const data = await httpJson('https://api.linear.app/graphql', {
          method: 'POST',
          headers: { Authorization: String(ctx.cred.token || '') },
          body: { query: `query { issues(first: ${n}, orderBy: updatedAt) { nodes { identifier title url state { name } assignee { name } } } }` },
        });
        if (data.errors?.length) throw new Error(data.errors[0].message);
        return fmt((data.data?.issues?.nodes || []).map((i) => ({ id: i.identifier, title: i.title, state: i.state?.name, assignee: i.assignee?.name || null, url: i.url })));
      }),
      create_issue: t('Create a Linear issue.', { teamId: S('Team ID'), title: S('Issue title'), description: S('Optional description') }, ['teamId', 'title'], 'write', async (ctx) => {
        const data = await httpJson('https://api.linear.app/graphql', {
          method: 'POST',
          headers: { Authorization: String(ctx.cred.token || '') },
          body: {
            query: 'mutation($teamId:String!,$title:String!,$description:String){ issueCreate(input:{teamId:$teamId,title:$title,description:$description}){ success issue { identifier title url } } }',
            variables: { teamId: ctx.args.teamId, title: ctx.args.title, description: ctx.args.description || null },
          },
        });
        if (data.errors?.length) throw new Error(data.errors[0].message);
        const issue = data.data?.issueCreate?.issue;
        return `created ${issue?.identifier}: ${issue?.title}${issue?.url ? ` — ${issue.url}` : ''}`;
      }),
    },
  }),
  makeConnector({
    id: 'asana',
    name: 'Asana',
    category: 'Productivity',
    col: '#f06a6a',
    glyph: '△',
    description: 'Track projects and tasks in Asana.',
    fields: [f('token', 'Personal access token', 'Paste your Asana token')],
    api: {
      baseUrl: 'https://app.asana.com/api/1.0',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
    },
  }),
  makeConnector({
    id: 'todoist',
    name: 'Todoist',
    category: 'Productivity',
    col: '#e44332',
    glyph: '✓',
    description: 'Manage tasks and projects in Todoist.',
    fields: [f('token', 'API token', 'Paste your Todoist API token')],
    api: {
      baseUrl: 'https://api.todoist.com/rest/v2',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
    },
  }),
  makeConnector({
    id: 'airtable',
    name: 'Airtable',
    category: 'Productivity',
    col: '#fcb400',
    glyph: 'A',
    description: 'Read and write records in Airtable bases.',
    fields: [f('token', 'Personal access token', 'pat…')],
    api: {
      baseUrl: 'https://api.airtable.com/v0',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
    },
  }),

  /* ---- Communication ---- */
  makeConnector({
    id: 'gmail',
    name: 'Gmail',
    category: 'Communication',
    col: '#ea4335',
    glyph: 'M',
    description: 'Search, read, and send email from Gmail.',
    oauth: 'google',
    fields: [f('accessToken', 'Google OAuth access token', 'ya29.…')],
    api: {
      baseUrl: 'https://gmail.googleapis.com/gmail/v1',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
    tools: {
      list_messages: t('Search Gmail messages and return headers + snippets.', { query: S('Gmail search, e.g. from:alex is:unread'), limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const params = new URLSearchParams({ maxResults: String(Math.min(25, Number(ctx.args.limit) || 10)) });
        if (ctx.args.query) params.set('q', ctx.args.query);
        const data = await httpJson(`https://gmail.googleapis.com/gmail/v1/users/me/messages?${params}`, { headers: bearer(ctx.cred, 'accessToken') });
        const ids = (data.messages || []).slice(0, 10);
        const out = [];
        for (const m of ids) {
          const full = await httpJson(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`, { headers: bearer(ctx.cred, 'accessToken') });
          const h = Object.fromEntries((full.payload?.headers || []).map((x) => [x.name, x.value]));
          out.push({ id: m.id, from: h.From, subject: h.Subject, date: h.Date, snippet: full.snippet });
        }
        return fmt(out);
      }),
      get_message: t('Read one Gmail message by id.', { id: S('Message id from list_messages') }, ['id'], 'safe', async (ctx) => {
        const full = await httpJson(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ctx.args.id)}?format=full`, { headers: bearer(ctx.cred, 'accessToken') });
        const h = Object.fromEntries((full.payload?.headers || []).map((x) => [x.name, x.value]));
        const parts = [];
        const walk = (p) => {
          if (!p) return;
          if (p.body?.data) parts.push(Buffer.from(p.body.data, 'base64url').toString('utf8'));
          for (const c of p.parts || []) walk(c);
        };
        walk(full.payload);
        const body = parts.join('\n').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        return truncate(`From: ${h.From || ''}\nTo: ${h.To || ''}\nSubject: ${h.Subject || ''}\nDate: ${h.Date || ''}\n\n${body || full.snippet || ''}`, 10_000);
      }),
      send_email: t('Send an email from the connected Gmail account.', { to: S('Recipient email'), subject: S('Subject'), body: S('Plain-text body') }, ['to', 'subject', 'body'], 'write', async (ctx) => {
        const raw = [`To: ${ctx.args.to}`, `Subject: ${ctx.args.subject}`, 'Content-Type: text/plain; charset="UTF-8"', '', String(ctx.args.body)].join('\r\n');
        const data = await httpJson('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: bearer(ctx.cred, 'accessToken'),
          body: { raw: Buffer.from(raw).toString('base64url') },
        });
        return `sent email to ${ctx.args.to} (id ${data.id})`;
      }),
    },
  }),
  makeConnector({
    id: 'gmail_app_password',
    name: 'Gmail (App Password)',
    category: 'Communication',
    col: '#ea4335',
    glyph: 'M',
    description: 'Read and send Gmail using a Google App Password — no Google Cloud project or OAuth needed. Requires 2-Step Verification.',
    fields: [
      f('email', 'Gmail address', 'you@gmail.com', 'text'),
      f(
        'appPassword',
        'Google App Password',
        '16-letter App Password',
        'password',
        'Turn on 2-Step Verification, then create an App Password at myaccount.google.com/apppasswords. Spaces are fine.',
      ),
    ],
    tools: {
      list_messages: t(
        'Search Gmail messages and return headers + snippets. Search uses Gmail syntax (e.g. from:alex is:unread).',
        { query: S('Gmail search, e.g. from:alex is:unread'), limit: { type: 'integer', description: 'Max messages (default 10, up to 25)' } },
        [],
        'safe',
        async (ctx) => {
          const messages = await listGmailMessages(ctx.cred, { query: ctx.args.query || '', limit: ctx.args.limit || 10 });
          return fmt(messages);
        },
      ),
      get_message: t('Read one Gmail message by id.', { id: S('Message id from list_messages') }, ['id'], 'safe', async (ctx) => {
        const msg = await getGmailMessage(ctx.cred, ctx.args.id);
        if (!msg) return `No Gmail message found with id "${ctx.args.id}".`;
        return truncate(`From: ${msg.from}\nTo: ${msg.to}\nSubject: ${msg.subject}\nDate: ${msg.date}\n\n${msg.body || ''}`, 10_000);
      }),
      send_email: t('Send an email from the connected Gmail account.', { to: S('Recipient email'), subject: S('Subject'), body: S('Plain-text body') }, ['to', 'subject', 'body'], 'write', async (ctx) => {
        const result = await sendGmailMessage(ctx.cred, { to: ctx.args.to, subject: ctx.args.subject, body: ctx.args.body });
        return `sent email to ${result.accepted.join(', ')} (id ${result.messageId})`;
      }),
    },
  }),
  makeConnector({
    id: 'outlook_calendar',
    name: 'Outlook Calendar',
    category: 'Productivity',
    col: '#0a64c2',
    glyph: 'O',
    recommended: true,
    description: 'List, create, update, and cancel Outlook events.',
    fields: [f('accessToken', 'Microsoft Graph access token', 'eyJ…')],
    api: {
      baseUrl: 'https://graph.microsoft.com/v1.0',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
    tools: {
      list_events: t('List upcoming Outlook calendar events.', { days: { type: 'integer', description: 'Days ahead (default 7)' } }, [], 'safe', async (ctx) => {
        const days = Math.max(1, Math.min(60, Number(ctx.args.days) || 7));
        const start = new Date().toISOString();
        const end = new Date(Date.now() + days * 86400000).toISOString();
        const params = new URLSearchParams({ startDateTime: start, endDateTime: end, $select: 'subject,start,end,location,organizer', $orderby: 'start/dateTime', $top: '40' });
        const data = await httpJson(`https://graph.microsoft.com/v1.0/me/calendarView?${params}`, { headers: bearer(ctx.cred, 'accessToken') });
        return fmt((data.value || []).map((e) => ({ subject: e.subject, start: e.start?.dateTime, end: e.end?.dateTime, location: e.location?.displayName || null })));
      }),
      create_event: t('Create an Outlook calendar event.', { subject: S('Event title'), start: S('ISO start, e.g. 2026-05-04T10:00:00'), end: S('ISO end'), timeZone: S('IANA time zone (default UTC)') }, ['subject', 'start', 'end'], 'write', async (ctx) => {
        const tz = ctx.args.timeZone || 'UTC';
        const data = await httpJson('https://graph.microsoft.com/v1.0/me/events', {
          method: 'POST',
          headers: bearer(ctx.cred, 'accessToken'),
          body: { subject: ctx.args.subject, start: { dateTime: ctx.args.start, timeZone: tz }, end: { dateTime: ctx.args.end, timeZone: tz } },
        });
        return `created event "${data.subject}" (${data.webLink || data.id})`;
      }),
    },
  }),
  makeConnector({
    id: 'slack',
    name: 'Slack',
    category: 'Communication',
    col: '#611f69',
    glyph: '#',
    description: 'Post updates and read channels in Slack.',
    fields: [
      f('token', 'Bot token', 'xoxb-… (needed to list channels and post)'),
      f('webhook', 'Incoming webhook URL', 'https://hooks.slack.com/services/…', 'text'),
    ],
    tools: {
      list_channels: t('List public Slack channels.', { limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        if (!ctx.cred.token) throw new Error('Slack needs a bot token (xoxb-…) — reconnect Slack in Connect apps.');
        const params = new URLSearchParams({ types: 'public_channel', limit: String(Math.min(200, Number(ctx.args.limit) || 50)) });
        const data = await httpJson(`https://slack.com/api/conversations.list?${params}`, { headers: bearer(ctx.cred, 'token') });
        if (!data.ok) throw new Error(data.error || 'Slack API error');
        return fmt((data.channels || []).map((c) => ({ id: c.id, name: c.name, topic: c.topic?.value || '' })));
      }),
      post_message: t('Post a message to a Slack channel (or the configured webhook).', { channel: S('Channel name or id (not needed for webhooks)'), text: S('Message text') }, ['text'], 'write', async (ctx) => {
        if (ctx.cred.webhook) {
          await httpJson(ctx.cred.webhook, { method: 'POST', body: { text: ctx.args.text } });
          return 'posted to Slack webhook';
        }
        if (!ctx.cred.token) throw new Error('Slack needs a bot token or webhook URL — reconnect Slack in Connect apps.');
        let channel = String(ctx.args.channel || '').trim();
        if (!channel) throw new Error('channel is required when using a bot token');
        if (!/^[CGD]/.test(channel)) {
          const list = await httpJson('https://slack.com/api/conversations.list?types=public_channel&limit=200', { headers: bearer(ctx.cred, 'token') });
          const hit = (list.channels || []).find((c) => c.name === channel.replace(/^#/, ''));
          if (!hit) throw new Error(`channel "${channel}" not found`);
          channel = hit.id;
        }
        const data = await httpJson('https://slack.com/api/chat.postMessage', { method: 'POST', headers: bearer(ctx.cred, 'token'), body: { channel, text: ctx.args.text } });
        if (!data.ok) throw new Error(data.error || 'Slack API error');
        return `posted to Slack channel ${channel}`;
      }),
    },
  }),
  makeConnector({
    id: 'discord',
    name: 'Discord',
    category: 'Communication',
    col: '#5865f2',
    glyph: 'D',
    description: 'Send messages to a Discord channel through a webhook.',
    fields: [f('webhook', 'Channel webhook URL', 'https://discord.com/api/webhooks/…', 'text')],
    tools: {
      send_message: t('Send a message to the connected Discord webhook.', { content: S('Message text') }, ['content'], 'write', async (ctx) => {
        if (!ctx.cred.webhook) throw new Error('Discord needs a webhook URL — reconnect Discord in Connect apps.');
        await httpJson(`${ctx.cred.webhook}?wait=true`, { method: 'POST', body: { content: ctx.args.content } });
        return 'sent Discord message';
      }),
    },
  }),
  makeConnector({
    id: 'telegram',
    name: 'Telegram',
    category: 'Communication',
    col: '#229ed9',
    glyph: '✈',
    description: 'Send Telegram messages through your bot.',
    fields: [f('token', 'Bot token', '123456:ABC…'), f('chatId', 'Default chat id', 'Optional — e.g. 123456789', 'text')],
    tools: {
      send_message: t('Send a Telegram message.', { chatId: S('Chat id (defaults to the saved chat id)'), text: S('Message text') }, ['text'], 'write', async (ctx) => {
        const chatId = String(ctx.args.chatId || ctx.cred.chatId || '').trim();
        if (!ctx.cred.token || !chatId) throw new Error('Telegram needs a bot token and chat id — reconnect Telegram in Connect apps.');
        const data = await httpJson(`https://api.telegram.org/bot${ctx.cred.token}/sendMessage`, { method: 'POST', body: { chat_id: chatId, text: ctx.args.text } });
        if (!data.ok) throw new Error(data.description || 'Telegram API error');
        return `sent Telegram message to ${chatId}`;
      }),
    },
  }),
  makeConnector({
    id: 'microsoft_teams',
    name: 'Microsoft Teams',
    category: 'Communication',
    col: '#6264a7',
    glyph: 'T',
    description: 'Post messages to a Microsoft Teams channel webhook.',
    fields: [f('webhook', 'Incoming webhook URL', 'https://…webhook.office.com/…', 'text')],
    tools: {
      post_message: t('Post a card message to the Teams webhook.', { text: S('Message text') }, ['text'], 'write', async (ctx) => {
        if (!ctx.cred.webhook) throw new Error('Teams needs a webhook URL — reconnect it in Connect apps.');
        await httpJson(ctx.cred.webhook, { method: 'POST', body: { text: ctx.args.text } });
        return 'posted to Microsoft Teams';
      }),
    },
  }),
  makeConnector({
    id: 'zoom',
    name: 'Zoom',
    category: 'Communication',
    col: '#2d8cff',
    glyph: 'Z',
    description: 'List and schedule Zoom meetings.',
    fields: [f('accessToken', 'OAuth access token', 'eyJ…')],
    api: {
      baseUrl: 'https://api.zoom.us/v2',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
  }),

  /* ---- Design & media ---- */
  makeConnector({
    id: 'figma',
    name: 'Figma',
    category: 'Design & media',
    col: '#f24e1e',
    glyph: 'F',
    description: 'Inspect Figma files, components and comments.',
    fields: [f('token', 'Personal access token', 'figd_…')],
    api: {
      baseUrl: 'https://api.figma.com/v1',
      headers: (cred) => ({ 'X-Figma-Token': String(cred?.token ?? '').trim() }),
      needs: ['token'],
    },
  }),
  makeConnector({
    id: 'canva',
    name: 'Canva',
    category: 'Design & media',
    col: '#00c4cc',
    glyph: 'C',
    description: 'Browse Canva designs and folders.',
    fields: [f('accessToken', 'OAuth access token', 'Paste your Canva access token')],
    api: {
      baseUrl: 'https://api.canva.com/rest/v1',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
  }),
  makeConnector({
    id: 'miro',
    name: 'Miro',
    category: 'Design & media',
    col: '#ffd02f',
    glyph: 'M',
    description: 'Read and add sticky notes on Miro boards.',
    fields: [f('accessToken', 'OAuth access token', 'Paste your Miro access token')],
    api: {
      baseUrl: 'https://api.miro.com/v2',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
  }),
  makeConnector({
    id: 'spotify',
    name: 'Spotify',
    category: 'Design & media',
    col: '#1db954',
    glyph: '♫',
    description: 'Search music and control playback with Spotify.',
    fields: [f('accessToken', 'OAuth access token', 'BQ…')],
    api: {
      baseUrl: 'https://api.spotify.com/v1',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
  }),

  /* ---- Developer tools ---- */
  makeConnector({
    id: 'github',
    name: 'GitHub',
    category: 'Developer tools',
    col: '#e6e8ee',
    glyph: 'G',
    recommended: true,
    description: 'Read and act on pull requests, issues, and repositories.',
    fields: [f('token', 'Personal access token', 'ghp_… or github_pat_…')],
    api: {
      baseUrl: 'https://api.github.com',
      headers: (cred) => ({
        Accept: 'application/vnd.github+json',
        ...bearer(cred, 'token'),
      }),
      needs: ['token'],
    },
    tools: {
      list_repos: t('List repositories for the authenticated GitHub user.', { limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const data = await httpJson(`https://api.github.com/user/repos?per_page=${Math.min(50, Number(ctx.args.limit) || 15)}&sort=updated`, {
          headers: { Accept: 'application/vnd.github+json', ...bearer(ctx.cred, 'token') },
        });
        return fmt(data.map((r) => ({ full_name: r.full_name, private: r.private, description: r.description, language: r.language, updated_at: r.updated_at, open_issues: r.open_issues_count })));
      }),
      list_issues: t('List issues (and pull requests) in a repository.', { owner: S('Repo owner'), repo: S('Repo name'), state: { type: 'string', enum: ['open', 'closed', 'all'] }, limit: { type: 'integer' } }, ['owner', 'repo'], 'safe', async (ctx) => {
        const state = ctx.args.state || 'open';
        const data = await httpJson(`https://api.github.com/repos/${encodeURIComponent(ctx.args.owner)}/${encodeURIComponent(ctx.args.repo)}/issues?state=${state}&per_page=${Math.min(50, Number(ctx.args.limit) || 20)}`, {
          headers: { Accept: 'application/vnd.github+json', ...bearer(ctx.cred, 'token') },
        });
        return fmt(data.map((i) => ({ number: i.number, title: i.title, state: i.state, user: i.user?.login, labels: (i.labels || []).map((l) => l.name), pull_request: !!i.pull_request, url: i.html_url })));
      }),
      create_issue: t('Create a GitHub issue.', { owner: S('Repo owner'), repo: S('Repo name'), title: S('Issue title'), body: S('Issue body (Markdown)') }, ['owner', 'repo', 'title'], 'write', async (ctx) => {
        const data = await httpJson(`https://api.github.com/repos/${encodeURIComponent(ctx.args.owner)}/${encodeURIComponent(ctx.args.repo)}/issues`, {
          method: 'POST',
          headers: { Accept: 'application/vnd.github+json', ...bearer(ctx.cred, 'token') },
          body: { title: ctx.args.title, body: ctx.args.body || '' },
        });
        return `created issue #${data.number}: ${data.title} — ${data.html_url}`;
      }),
      get_file: t('Read a file from a GitHub repository.', { owner: S('Repo owner'), repo: S('Repo name'), path: S('File path in the repo'), ref: S('Branch, tag or commit (optional)') }, ['owner', 'repo', 'path'], 'safe', async (ctx) => {
        const ref = ctx.args.ref ? `?ref=${encodeURIComponent(ctx.args.ref)}` : '';
        const data = await httpJson(`https://api.github.com/repos/${encodeURIComponent(ctx.args.owner)}/${encodeURIComponent(ctx.args.repo)}/contents/${String(ctx.args.path).split('/').map(encodeURIComponent).join('/')}${ref}`, {
          headers: { Accept: 'application/vnd.github+json', ...bearer(ctx.cred, 'token') },
        });
        if (Array.isArray(data)) return fmt(data.map((x) => ({ name: x.name, type: x.type, path: x.path })));
        const content = data.content ? Buffer.from(data.content, data.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8') : '';
        return truncate(`# ${data.path}\n${content}`, 14_000);
      }),
    },
  }),
  makeConnector({
    id: 'gitlab',
    name: 'GitLab',
    category: 'Developer tools',
    col: '#fc6d26',
    glyph: '◈',
    description: 'Browse GitLab projects, issues and merge requests.',
    fields: [f('token', 'Personal access token', 'glpat-…')],
    api: {
      baseUrl: 'https://gitlab.com/api/v4',
      headers: (cred) => ({ 'PRIVATE-TOKEN': String(cred?.token ?? '').trim() }),
      needs: ['token'],
    },
  }),
  makeConnector({
    id: 'vercel',
    name: 'Vercel',
    category: 'Developer tools',
    col: '#f5f5f5',
    glyph: '▲',
    description: 'Check projects and deployments on Vercel.',
    fields: [f('token', 'Access token', 'Paste your Vercel token')],
    api: {
      baseUrl: 'https://api.vercel.com',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
    },
    tools: {
      list_projects: t('List Vercel projects.', { limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const data = await httpJson(`https://api.vercel.com/v9/projects?limit=${Math.min(50, Number(ctx.args.limit) || 20)}`, { headers: bearer(ctx.cred, 'token') });
        return fmt((data.projects || []).map((p) => ({ name: p.name, framework: p.framework, updatedAt: p.updatedAt })));
      }),
      list_deployments: t('List recent Vercel deployments.', { limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const data = await httpJson(`https://api.vercel.com/v6/deployments?limit=${Math.min(50, Number(ctx.args.limit) || 10)}`, { headers: bearer(ctx.cred, 'token') });
        return fmt((data.deployments || []).map((d) => ({ name: d.name, url: d.url ? `https://${d.url}` : null, state: d.state, createdAt: d.createdAt })));
      }),
    },
  }),
  makeConnector({
    id: 'supabase',
    name: 'Supabase',
    category: 'Developer tools',
    col: '#3ecf8e',
    glyph: '⚡',
    description: 'Manage Supabase projects and run SQL.',
    fields: [f('token', 'Personal access token', 'sbp_…')],
    api: {
      baseUrl: 'https://api.supabase.com/v1',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
    },
  }),
  makeConnector({
    id: 'cloudflare',
    name: 'Cloudflare',
    category: 'Developer tools',
    col: '#f38020',
    glyph: '☁',
    description: 'Inspect Cloudflare zones, DNS and Workers.',
    fields: [f('token', 'API token', 'Paste your Cloudflare API token')],
    api: {
      baseUrl: 'https://api.cloudflare.com/client/v4',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
    },
  }),
  makeConnector({
    id: 'sentry',
    name: 'Sentry',
    category: 'Developer tools',
    col: '#8d7bd6',
    glyph: 'S',
    description: 'Review Sentry projects and issues.',
    fields: [f('token', 'Auth token', 'Paste your Sentry auth token')],
    api: {
      baseUrl: 'https://sentry.io/api/0',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
    },
  }),

  /* ---- More ---- */
  makeConnector({
    id: 'stripe',
    name: 'Stripe',
    category: 'Finance',
    col: '#635bff',
    glyph: 'S',
    description: 'Look up customers, payments, and balances in Stripe.',
    fields: [f('token', 'Secret key', 'sk_live_… or sk_test_…')],
    api: {
      baseUrl: 'https://api.stripe.com/v1',
      headers: (cred) => bearer(cred, 'token'),
      needs: ['token'],
      readOnly: true,
    },
    tools: {
      list_customers: t('List recent Stripe customers.', { limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const data = await httpJson(`https://api.stripe.com/v1/customers?limit=${Math.min(50, Number(ctx.args.limit) || 10)}`, { headers: bearer(ctx.cred, 'token') });
        return fmt((data.data || []).map((c) => ({ id: c.id, name: c.name, email: c.email, created: c.created })));
      }),
      list_charges: t('List recent Stripe payments.', { limit: { type: 'integer' } }, [], 'safe', async (ctx) => {
        const data = await httpJson(`https://api.stripe.com/v1/charges?limit=${Math.min(50, Number(ctx.args.limit) || 10)}`, { headers: bearer(ctx.cred, 'token') });
        return fmt((data.data || []).map((c) => ({ id: c.id, amount: (c.amount || 0) / 100, currency: c.currency, status: c.status, description: c.description, created: c.created })));
      }),
    },
  }),
  makeConnector({
    id: 'hubspot',
    name: 'HubSpot',
    category: 'Marketing & sales',
    col: '#ff7a59',
    glyph: 'H',
    description: 'Browse HubSpot contacts and deals.',
    fields: [f('accessToken', 'Private app access token', 'pat-na1-…')],
    api: {
      baseUrl: 'https://api.hubapi.com',
      headers: (cred) => bearer(cred, 'accessToken'),
      needs: ['accessToken'],
    },
  }),
  makeConnector({
    id: 'intercom',
    name: 'Intercom',
    category: 'Customer support',
    col: '#1f8ded',
    glyph: 'I',
    description: 'Read conversations and contacts in Intercom.',
    fields: [f('accessToken', 'Access token', 'Paste your Intercom access token')],
    api: {
      baseUrl: 'https://api.intercom.io',
      headers: (cred) => ({
        Authorization: `Bearer ${String(cred?.accessToken ?? '').trim()}`,
        Accept: 'application/json',
        'Intercom-Version': '2.11',
      }),
      needs: ['accessToken'],
    },
  }),
];

const BY_ID = new Map(CONNECTORS.map((c) => [c.id, c]));

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

function loadAccounts() {
  const data = readJson(CONNECTORS_FILE, null);
  if (!data || typeof data !== 'object' || !data.accounts || typeof data.accounts !== 'object') {
    return { accounts: {} };
  }
  return data;
}

function saveAccounts(data) {
  try {
    writeJson(CONNECTORS_FILE, data);
    try {
      fs.chmodSync(CONNECTORS_FILE, 0o600);
    } catch {
      /* windows ignores posix modes */
    }
  } catch {
    /* ignore */
  }
}

function accountsFor(id) {
  const data = loadAccounts();
  const list = data.accounts[id];
  return Array.isArray(list) ? list : [];
}

/* Extra credential fields kept for OAuth-linked accounts (never shown in UI). */
const OAUTH_CRED_KEYS = ['refreshToken', 'expiresAt', 'googleEmail', 'googleName', 'googlePicture', 'scope', 'tokenType'];

function maskCred(def, cred = {}) {
  const out = {};
  for (const [k, v] of Object.entries(cred)) {
    if (OAUTH_CRED_KEYS.includes(k)) continue;
    if (v === undefined || v === null || v === '') continue;
    const field = (def.fields || []).find((x) => x.key === k);
    out[k] = field?.type === 'text' ? String(v) : MASK;
  }
  return out;
}

function cleanCredentials(def, input = {}, prev = {}) {
  const out = {};
  let manualTokenChange = false;
  for (const field of def.fields || []) {
    if (!(field.key in input)) {
      if (prev && field.key in prev) out[field.key] = prev[field.key];
      continue;
    }
    const value = String(input[field.key] ?? '').trim();
    if (value === MASK) {
      if (prev && field.key in prev) out[field.key] = prev[field.key];
      continue;
    }
    if (value) out[field.key] = value.slice(0, 4000);
    if (field.key === 'accessToken' && prev && prev[field.key] && prev[field.key] !== value) manualTokenChange = true;
  }
  // Keep OAuth refresh metadata unless a different access token was pasted by hand.
  if (prev && !manualTokenChange) {
    for (const k of OAUTH_CRED_KEYS) {
      if (prev[k] !== undefined && out[k] === undefined) out[k] = prev[k];
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Public catalog + state                                              */
/* ------------------------------------------------------------------ */

function publicConnector(def) {
  return {
    id: def.id,
    name: def.name,
    category: def.category,
    description: def.description,
    col: def.col,
    glyph: def.glyph,
    recommended: def.recommended,
    oauth: def.oauth || null,
    fields: (def.fields || []).map((x) => ({ key: x.key, label: x.label, placeholder: x.placeholder || '', type: x.type || 'password', help: x.help || '' })),
    actions: Object.entries(def.tools).map(([name, tool]) => ({
      name,
      description: tool.description,
      risk: name === 'api_request' ? 'dynamic' : tool.risk,
    })),
  };
}

function googlePublicState(catalog) {
  const st = googleOAuthStatus();
  const accounts = [];
  let connected = 0;
  for (const c of catalog) {
    if (c.oauth !== 'google') continue;
    const linked = (c.accounts || []).filter((a) => a.oauth === 'google');
    if (linked.length) connected++;
    for (const a of linked) {
      const email = a.email || a.label || '';
      if (email && !accounts.some((x) => x.email === email)) {
        accounts.push({ email, label: a.label || email, name: a.name || '' });
      }
    }
  }
  return { ...st, connected, accounts };
}

export function connectorsPublicState({ botId = null } = {}) {
  const data = loadAccounts();
  const scopeId = botId ? String(botId) : '';
  const catalog = CONNECTORS.map((def) => {
    const all = Array.isArray(data.accounts[def.id]) ? data.accounts[def.id] : [];
    // User-level UI sees every connected account; a bot-scoped view sees only
    // the accounts that belong to that bot.
    const accts = scopeId ? all.filter((a) => a.botId === scopeId) : all;
    return {
      ...publicConnector(def),
      connected: accts.length > 0,
      accounts: accts.map((a) => ({
        id: a.id,
        label: a.label,
        botId: a.botId || null,
        connectedAt: a.connectedAt,
        credentials: maskCred(def, a.credentials || {}),
        hasCredentials: Object.keys(a.credentials || {}).length > 0,
        oauth: a.credentials?.refreshToken ? def.oauth || null : null,
        email: a.credentials?.googleEmail || null,
        name: a.credentials?.googleName || '',
      })),
    };
  });
  const connectedCount = catalog.filter((c) => c.connected).length;
  return { catalog, connectedCount, google: googlePublicState(catalog), botId: scopeId || null };
}

export function getConnector(id) {
  return BY_ID.get(String(id || '')) || null;
}

/* ------------------------------------------------------------------ */
/* Connect / disconnect                                                */
/* ------------------------------------------------------------------ */

export function connectApp(id, { label = '', credentials = {}, accountId = null, botId = null } = {}) {
  const def = BY_ID.get(String(id || ''));
  if (!def) {
    const err = new Error('unknown connector');
    err.status = 404;
    throw err;
  }
  const owner = botId ? String(botId) : '';
  const data = loadAccounts();
  const list = Array.isArray(data.accounts[def.id]) ? data.accounts[def.id] : [];
  const existingIndex = accountId ? list.findIndex((a) => a.id === accountId && (a.botId || '') === owner) : -1;
  const prev = existingIndex >= 0 ? list[existingIndex] : null;
  const creds = cleanCredentials(def, credentials || {}, prev?.credentials || {});
  const fallbackLabel = (def.id === 'gmail_app_password' && String(creds.email || '').trim().slice(0, 80)) || def.name;
  if (prev) {
    prev.label = String(label ?? prev.label ?? '').trim().slice(0, 80) || prev.label || fallbackLabel;
    prev.credentials = creds;
    prev.updatedAt = nowIso();
    data.accounts[def.id] = list.map((a, i) => (i === existingIndex ? prev : a));
    saveAccounts(data);
    return {
      connector: connectorsPublicState({ botId: owner || null }).catalog.find((c) => c.id === def.id),
      account: { id: prev.id, label: prev.label, botId: prev.botId || null },
    };
  }
  const account = {
    id: uid('acc_'),
    label: String(label ?? '').trim().slice(0, 80) || fallbackLabel,
    credentials: creds,
    connectedAt: nowIso(),
    ...(owner ? { botId: owner } : {}),
  };
  list.push(account);
  data.accounts[def.id] = list;
  saveAccounts(data);
  return {
    connector: connectorsPublicState({ botId: owner || null }).catalog.find((c) => c.id === def.id),
    account: { id: account.id, label: account.label, botId: account.botId || null },
  };
}

export function disconnectApp(id, { accountId = null, botId = null } = {}) {
  const def = BY_ID.get(String(id || ''));
  if (!def) {
    const err = new Error('unknown connector');
    err.status = 404;
    throw err;
  }
  const owner = botId ? String(botId) : '';
  const data = loadAccounts();
  const list = Array.isArray(data.accounts[def.id]) ? data.accounts[def.id] : [];
  let next;
  if (accountId) {
    next = list.filter((a) => !(a.id === accountId && (!owner || a.botId === owner)));
  } else if (owner) {
    next = list.filter((a) => a.botId !== owner);
  } else {
    // User-level disconnect removes the shared accounts and leaves every
    // bot's own accounts alone.
    next = list.filter((a) => Boolean(a.botId));
  }
  if (!next.length) delete data.accounts[def.id];
  else data.accounts[def.id] = next;
  saveAccounts(data);
  return { ok: true, connector: connectorsPublicState({ botId: owner || null }).catalog.find((c) => c.id === def.id) };
}

/* ------------------------------------------------------------------ */
/* Google sign-in (OAuth tokens shared by Gmail/Drive/Calendar/Docs/Sheets) */
/* ------------------------------------------------------------------ */

/** Store a completed Google sign-in on every Google connector. */
export function connectGoogleAccount(tokens = {}, { botId = null } = {}) {
  const accessToken = String(tokens.accessToken || '').trim();
  if (!accessToken) throw new Error('Google did not return an access token');
  const owner = botId ? String(botId) : '';
  const email = String(tokens.email || '').trim().toLowerCase();
  const label = email || 'Google account';
  const data = loadAccounts();
  const expiresAt = Number(tokens.expiresAt) || Date.now() + 3600_000;
  const touched = [];
  for (const id of GOOGLE_CONNECTOR_IDS) {
    const def = BY_ID.get(id);
    if (!def) continue;
    const list = Array.isArray(data.accounts[id]) ? [...data.accounts[id]] : [];
    const idx = list.findIndex((a) => {
      if (!email) return false;
      if ((a.botId || '') !== owner) return false;
      const prevEmail = String(a.credentials?.googleEmail || '').trim().toLowerCase();
      return prevEmail === email || String(a.label || '').trim().toLowerCase() === email;
    });
    const prev = idx >= 0 ? list[idx] : null;
    const creds = {
      ...(prev?.credentials || {}),
      accessToken,
      expiresAt,
      googleEmail: email,
      googleName: String(tokens.name || prev?.credentials?.googleName || '').slice(0, 120),
      googlePicture: String(tokens.picture || prev?.credentials?.googlePicture || '').slice(0, 500),
      scope: String(tokens.scope || prev?.credentials?.scope || '').slice(0, 1000),
    };
    const refreshToken = String(tokens.refreshToken || prev?.credentials?.refreshToken || '').trim();
    if (refreshToken) creds.refreshToken = refreshToken;
    if (prev) {
      prev.credentials = creds;
      prev.label = label;
      prev.updatedAt = nowIso();
      list[idx] = prev;
    } else {
      list.push({
        id: uid('acc_'),
        label,
        credentials: creds,
        connectedAt: nowIso(),
        ...(owner ? { botId: owner } : {}),
      });
    }
    data.accounts[id] = list;
    touched.push(id);
  }
  saveAccounts(data);
  return { email, label, apps: touched, botId: owner || null };
}

/** Disconnect Google accounts — all shared ones, one bot's, or one account. */
export function disconnectGoogle({ botId = null, accountId = null } = {}) {
  const owner = botId ? String(botId) : '';
  const data = loadAccounts();
  for (const id of GOOGLE_CONNECTOR_IDS) {
    const list = Array.isArray(data.accounts[id]) ? data.accounts[id] : [];
    if (!list.length) continue;
    let next;
    if (accountId) {
      next = list.filter((a) => !(a.id === accountId && (!owner || (a.botId || '') === owner)));
    } else if (owner) {
      next = list.filter((a) => (a.botId || '') !== owner);
    } else {
      next = list.filter((a) => Boolean(a.botId));
    }
    if (next.length) data.accounts[id] = next;
    else delete data.accounts[id];
  }
  saveAccounts(data);
  return { ok: true };
}

/** Remove every app account owned by a bot (called when the bot is deleted). */
export function removeBotConnectorAccounts(botId) {
  const owner = String(botId || '');
  if (!owner) return { removed: 0 };
  const data = loadAccounts();
  let removed = 0;
  for (const id of Object.keys(data.accounts)) {
    const list = Array.isArray(data.accounts[id]) ? data.accounts[id] : [];
    const keep = list.filter((a) => a.botId !== owner);
    removed += list.length - keep.length;
    if (keep.length) data.accounts[id] = keep;
    else delete data.accounts[id];
  }
  if (removed) saveAccounts(data);
  return { removed };
}

/** Refresh the access token of an OAuth-linked Google account when near expiry. */
async function ensureFreshCredentials(def, account) {
  const cred = account?.credentials || {};
  if (def.oauth !== 'google' || !cred.refreshToken) return cred;
  const exp = Number(cred.expiresAt || 0);
  if (exp && exp > Date.now() + 60_000) return cred;
  const fresh = await refreshGoogleAccessToken(cred.refreshToken);
  try {
    const data = loadAccounts();
    const list = data.accounts[def.id] || [];
    const target = list.find((a) => a.id === account.id);
    if (target) {
      target.credentials = {
        ...target.credentials,
        accessToken: fresh.accessToken,
        expiresAt: fresh.expiresAt,
        refreshToken: fresh.refreshToken || target.credentials.refreshToken,
      };
      saveAccounts(data);
    }
  } catch {
    /* still use the fresh token for this call */
  }
  return { ...cred, accessToken: fresh.accessToken, expiresAt: fresh.expiresAt, refreshToken: fresh.refreshToken || cred.refreshToken };
}

/* ------------------------------------------------------------------ */
/* Per-bot access                                                      */
/* ------------------------------------------------------------------ */

export function cleanBotConnectors(input) {
  if (!input || typeof input !== 'object') return {};
  const src = Array.isArray(input) ? Object.fromEntries(input.map((id) => [id, true])) : input;
  const out = {};
  for (const [id, enabled] of Object.entries(src)) {
    if (!BY_ID.has(id)) continue;
    if (enabled === false) out[id] = false;
  }
  return out;
}

/** Keep only valid app ids mapped to non-empty account ids. */
export function cleanActiveAccounts(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out = {};
  for (const [id, accountId] of Object.entries(input)) {
    if (!BY_ID.has(id)) continue;
    const value = String(accountId ?? '').trim();
    if (value) out[id] = value;
  }
  return out;
}

/** Pick the bot's selected account for an app, falling back to the first. */
export function activeAccountFor(bot, appId, accounts = []) {
  if (!Array.isArray(accounts) || !accounts.length) return null;
  const wanted = bot?.activeAccounts?.[appId];
  const found = wanted ? accounts.find((a) => a.id === wanted) : null;
  return found || accounts[0];
}

/**
 * Connected apps this bot can use: its own accounts always, plus the user's
 * shared accounts when sharing is on. Other bots' accounts are never included.
 */
export function connectedAppsForBot(bot) {
  if (!bot) return [];
  const data = loadAccounts();
  const botId = String(bot.id || '');
  const share = bot.shareOwnConnectors !== false;
  const out = [];
  for (const def of CONNECTORS) {
    const all = Array.isArray(data.accounts[def.id]) ? data.accounts[def.id] : [];
    const own = all.filter((a) => a.botId === botId);
    const shared =
      share && !(bot.connectors && bot.connectors[def.id] === false)
        ? all.filter((a) => !a.botId)
        : [];
    const accounts = [...own, ...shared];
    if (!accounts.length) continue;
    out.push({ def, accounts, ownCount: own.length, sharedCount: shared.length });
  }
  return out;
}

/** Prompt guidance lines describing connected apps + their tools. */
export function connectorGuidance(bot) {
  const apps = connectedAppsForBot(bot);
  if (!apps.length) return [];
  return apps.map(({ def }) => {
    const tools = Object.keys(def.tools).join(', ');
    return `${def.name} (app id: "${def.id}") — tools: ${tools}`;
  });
}

/* ------------------------------------------------------------------ */
/* Tool schema + risk                                                  */
/* ------------------------------------------------------------------ */

export const USE_APP_SCHEMA = {
  type: 'function',
  function: {
    name: 'use_app',
    description:
      'Use one of the user\'s connected apps (connectors) to read or act in an external service such as GitHub, Gmail, Google Calendar, Notion, Slack or Stripe. Only call this when the user\'s request is actually about a connected app. The system prompt lists which app ids and tools are available.',
    parameters: {
      type: 'object',
      properties: {
        app: { type: 'string', description: 'Connector id, e.g. "github", "gmail", "google_calendar"' },
        tool: {
          type: 'string',
          description: 'Tool name for that app, e.g. "list_issues", "list_messages", "read_range", or "api_request" for any other endpoint',
        },
        args: { type: 'object', description: 'Arguments object for the tool' },
      },
      required: ['app', 'tool'],
    },
  },
};

export function connectorSchemasForBot(bot) {
  return connectedAppsForBot(bot).length ? [USE_APP_SCHEMA] : [];
}

function resolveApp(bot, appRef) {
  const raw = String(appRef || '').trim().toLowerCase();
  const apps = connectedAppsForBot(bot);
  return (
    apps.find(({ def }) => def.id === raw) ||
    apps.find(({ def }) => def.name.toLowerCase() === raw) ||
    apps.find(({ def }) => def.name.toLowerCase().replace(/[^a-z0-9]/g, '') === raw.replace(/[^a-z0-9]/g, '')) ||
    null
  );
}

export function toolRiskFor(args = {}) {
  return connectorToolRisk(args);
}

/** Is this use_app call a write action that needs approval in ask mode? */
export function connectorToolRisk(args = {}) {
  const app = String(args.app || '').toLowerCase();
  const def = BY_ID.get(app) || CONNECTORS.find((c) => c.name.toLowerCase() === app);
  if (!def) return false;
  const toolName = String(args.tool || '');
  const tool = def.tools[toolName];
  if (!tool) return false;
  if (toolName === 'api_request') {
    const method = String(args.args?.method || 'GET').toUpperCase();
    return method !== 'GET';
  }
  return tool.risk === 'write';
}

/* ------------------------------------------------------------------ */
/* Running tools                                                       */
/* ------------------------------------------------------------------ */

export async function runConnectorTool(name, args = {}, { bot } = {}) {
  if (name !== 'use_app') return `error: unknown app tool "${name}"`;
  if (!bot) return 'error: no bot context for connected apps';
  const match = resolveApp(bot, args.app);
  if (!match) {
    const apps = connectedAppsForBot(bot);
    return `error: "${args.app ?? ''}" is not connected for ${bot.name}. Connected apps: ${apps.map((a) => a.def.id).join(', ') || 'none'}`;
  }
  const { def, accounts } = match;
  const toolName = String(args.tool || '');
  const tool = def.tools[toolName];
  if (!tool) {
    return `error: ${def.name} has no tool "${toolName}". Available: ${Object.keys(def.tools).join(', ')}`;
  }
  const callArgs = args.args && typeof args.args === 'object' ? args.args : {};
  try {
    const account = activeAccountFor(bot, def.id, accounts) || accounts[0];
    const cred = await ensureFreshCredentials(def, account);
    const result = await tool.run({ cred, args: callArgs, connector: def, account });
    const text = String(result ?? '');
    recordActivity(bot.id, {
      type: 'connector',
      title: `${def.name}: ${toolName}`,
      detail: summarizeArgs(callArgs),
      meta: { app: def.id, tool: toolName, account: account.id, accountLabel: account.label || '' },
    });
    return truncate(text, 18_000);
  } catch (err) {
    return `error: ${def.name} ${toolName} failed — ${err?.message ?? String(err)}`;
  }
}

function summarizeArgs(args) {
  try {
    const s = JSON.stringify(args);
    return s.length > 220 ? `${s.slice(0, 219)}…` : s;
  } catch {
    return '';
  }
}
