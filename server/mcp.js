/**
 * MCP (Model Context Protocol) server connections — early access.
 *
 * Nova can connect to MCP servers and offer their tools to bots. Two
 * transports are supported:
 *   - stdio: a local command (for example `npx -y @modelcontextprotocol/server-*`)
 *   - http:  a Streamable HTTP endpoint (JSON or SSE responses)
 *
 * Connections are lazy: a server is started the first time a chat needs its
 * tools, then kept warm for later turns. Tools are exposed to the model as
 * `mcp__<server>__<tool>` so they never collide with built-in tools.
 *
 * Nothing here talks to the model directly; agent.js asks for schemas and
 * dispatches tool calls back through runMcpTool().
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';

const PROTOCOL_VERSION = '2025-06-18';
const CONNECT_TIMEOUT = 15_000;
const LIST_TIMEOUT = 20_000;
const CALL_TIMEOUT = 120_000;
const MAX_TOOLS = 64;
const MAX_RESULT = 30_000;
const RETRY_AFTER_MS = 30_000;

const clients = new Map(); // server id -> McpClient
const toolIndex = new Map(); // exposed tool name -> { serverId, toolName }

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const bool = (v, fallback = true) => (typeof v === 'boolean' ? v : fallback);

function plainObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function cleanPairs(input, maxEntries = 40) {
  const out = {};
  for (const [k, v] of Object.entries(plainObject(input)).slice(0, maxEntries)) {
    const key = str(k, 120);
    if (!key) continue;
    out[key] = str(v, 4000);
  }
  return out;
}

function cleanArgs(input) {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, 40)
    .map((v) => str(v, 1000))
    .filter(Boolean);
}

function slug(v, fallback = 'server') {
  const s = String(v || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || fallback;
}

function uniqueId(cfg, base) {
  const used = new Set((cfg.mcpServers || []).map((s) => s.id));
  let id = base;
  let n = 2;
  while (used.has(id)) id = `${base}-${n++}`;
  return id;
}

/** Normalize one server record from the UI or config.json. */
export function cleanMcpServer(input, existing = null) {
  const raw = plainObject(input);
  const transport = raw.transport === 'http' ? 'http' : 'stdio';
  const command = str(raw.command, 400);
  const url = str(raw.url, 2048);
  const name = str(raw.name, 80) || (transport === 'http' ? hostOf(url) : command.split(/\s+/)[0]) || 'MCP server';
  const server = {
    id: str(raw.id, 80) || str(existing?.id, 80) || '',
    name,
    transport,
    command,
    args: cleanArgs(raw.args),
    cwd: str(raw.cwd, 1000),
    env: raw.env === undefined && existing ? { ...(existing.env || {}) } : cleanPairs(raw.env),
    url,
    headers: raw.headers === undefined && existing ? { ...(existing.headers || {}) } : cleanPairs(raw.headers),
    enabled: bool(raw.enabled, existing?.enabled !== false),
  };
  if (transport === 'stdio' && !command) {
    throw Object.assign(new Error('A local MCP server needs a command to run.'), { status: 400 });
  }
  if (transport === 'http') {
    if (!/^https?:\/\//i.test(url)) {
      throw Object.assign(new Error('A remote MCP server needs an http(s) URL.'), { status: 400 });
    }
  }
  return server;
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

function signature(server) {
  return JSON.stringify([
    server.transport,
    server.command,
    server.args,
    server.cwd,
    server.env,
    server.url,
    server.headers,
  ]);
}

function nowIso() {
  return new Date().toISOString();
}

function quoteWinArg(value) {
  const s = String(value ?? '');
  if (!s) return '""';
  if (!/[\s"&|<>^()]/.test(s)) return s;
  return `"${s.replace(/"/g, '\\"')}"`;
}

function truncate(v, max = MAX_RESULT) {
  const s = String(v ?? '');
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/* ------------------------------------------------------------------ */
/* Transports                                                          */
/* ------------------------------------------------------------------ */

class StdioTransport {
  constructor(server) {
    this.server = server;
    this.proc = null;
    this.buffer = '';
    this.stderr = '';
    this.onMessage = () => {};
    this.onClose = () => {};
  }

  start() {
    const { command, args, cwd, env } = this.server;
    let file = command;
    let spawnArgs = args;
    let verbatim = false;
    // On Windows, npm/npx/uvx and other package shims are .cmd scripts that
    // only run through cmd.exe. Direct executables (node, python, an absolute
    // .exe path) are spawned without a shell so spaces in paths work.
    const isWin = process.platform === 'win32';
    const shim = isWin && (/\.(cmd|bat)$/i.test(command) || /^(npx|npm|pnpm|yarn|bunx|uvx|uv|pipx|docker|cmd)$/i.test(command));
    if (shim) {
      const line = [command, ...args].map(quoteWinArg).join(' ');
      file = process.env.ComSpec || 'cmd.exe';
      spawnArgs = ['/d', '/s', '/c', `"${line}"`];
      verbatim = true;
    }
    this.proc = spawn(file, spawnArgs, {
      cwd: cwd || undefined,
      env: { ...process.env, ...env },
      windowsHide: true,
      windowsVerbatimArguments: verbatim,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => this.receive(chunk));
    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', (chunk) => {
      this.stderr = truncate(`${this.stderr}${chunk}`, 4000);
    });
    this.proc.on('error', (err) => this.onClose(err));
    this.proc.on('exit', (code, signal) => {
      this.onClose(new Error(`MCP process exited (${signal || code || 'unknown'})`));
    });
  }

  receive(chunk) {
    this.buffer += chunk;
    let nl;
    while ((nl = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, nl).replace(/\r$/, '');
      this.buffer = this.buffer.slice(nl + 1);
      if (!line.trim()) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        // Some servers print startup logs to stdout before the protocol starts.
        this.stderr = truncate(`${this.stderr}${line}\n`, 4000);
        continue;
      }
      this.onMessage(msg);
    }
  }

  send(message) {
    if (!this.proc?.stdin?.writable) throw new Error('MCP process is not running.');
    this.proc.stdin.write(`${JSON.stringify(message)}\n`);
  }

  close() {
    try {
      this.proc?.kill();
    } catch {
      /* already gone */
    }
    this.proc = null;
  }
}

class HttpTransport {
  constructor(server) {
    this.server = server;
    this.sessionId = '';
  }

  start() {
    /* HTTP is stateless between requests; nothing to start. */
  }

  async send(message, timeout) {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...this.server.headers,
    };
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    if (message.method && message.method !== 'initialize') {
      headers['MCP-Protocol-Version'] = PROTOCOL_VERSION;
    }
    const res = await fetch(this.server.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(timeout),
    });
    const session = res.headers.get('mcp-session-id');
    if (session) this.sessionId = session;
    if (res.status === 202 || res.status === 204) return null;
    const text = await res.text();
    if (!res.ok && !text) throw new Error(`MCP server returned HTTP ${res.status}`);
    const type = res.headers.get('content-type') || '';
    if (type.includes('text/event-stream')) {
      const events = parseSse(text);
      return events.find((m) => m && m.id === message.id) || events.at(-1) || null;
    }
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`MCP server returned a non-JSON response (HTTP ${res.status})`);
    }
  }

  close() {
    this.sessionId = '';
  }
}

function parseSse(text) {
  const out = [];
  for (const block of String(text).split(/\r?\n\r?\n/)) {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n');
    if (!data) continue;
    try {
      out.push(JSON.parse(data));
    } catch {
      /* ignore keep-alive / malformed events */
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Client                                                              */
/* ------------------------------------------------------------------ */

class McpClient {
  constructor(server) {
    this.server = server;
    this.signature = signature(server);
    this.transport = server.transport === 'http' ? new HttpTransport(server) : new StdioTransport(server);
    this.pending = new Map();
    this.nextId = 1;
    this.status = 'idle';
    this.error = '';
    this.tools = [];
    this.serverInfo = null;
    this.lastAttempt = 0;
    this.ready = false;
  }

  async connect() {
    if (this.ready) return this;
    if (this.status === 'connecting') return this;
    this.status = 'connecting';
    this.error = '';
    this.lastAttempt = Date.now();
    try {
      this.transport.onMessage = (msg) => this.handleMessage(msg);
      this.transport.onClose = (err) => this.handleClose(err);
      this.transport.start();
      const init = await this.request(
        'initialize',
        {
          protocolVersion: PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: 'nova', version: '0.2.0' },
        },
        CONNECT_TIMEOUT,
      );
      this.serverInfo = init?.serverInfo || null;
      await this.notify('notifications/initialized');
      await this.listTools();
      this.ready = true;
      this.status = 'ready';
      this.error = '';
      return this;
    } catch (err) {
      this.status = 'error';
      this.error = err?.message || String(err);
      this.close();
      throw err;
    }
  }

  async listTools() {
    const tools = [];
    let cursor = '';
    for (let page = 0; page < 20; page++) {
      const res = await this.request('tools/list', cursor ? { cursor } : {}, LIST_TIMEOUT);
      if (Array.isArray(res?.tools)) tools.push(...res.tools);
      cursor = res?.nextCursor || '';
      if (!cursor) break;
    }
    this.tools = tools
      .filter((t) => t && typeof t.name === 'string')
      .slice(0, MAX_TOOLS)
      .map((t) => ({
        name: t.name,
        description: t.description || '',
        inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} },
        annotations: t.annotations && typeof t.annotations === 'object' ? t.annotations : {},
      }));
    return this.tools;
  }

  async callTool(name, args) {
    await this.connect();
    const res = await this.request(
      'tools/call',
      { name, arguments: args && typeof args === 'object' ? args : {} },
      CALL_TIMEOUT,
    );
    return formatToolResult(res);
  }

  request(method, params, timeout) {
    const id = this.nextId++;
    const message = { jsonrpc: '2.0', id, method, params };
    if (this.transport instanceof HttpTransport) {
      return this.transport.send(message, timeout).then((res) => {
        if (res?.error) throw new Error(res.error.message || `${method} failed`);
        return res?.result ?? null;
      });
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.transport.send(message);
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(err);
      }
    });
  }

  notify(method, params) {
    const message = { jsonrpc: '2.0', method, ...(params ? { params } : {}) };
    if (this.transport instanceof HttpTransport) {
      return this.transport.send(message, CONNECT_TIMEOUT).catch(() => {});
    }
    try {
      this.transport.send(message);
    } catch {
      /* notifications are best-effort */
    }
    return Promise.resolve();
  }

  handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const pending = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      clearTimeout(pending.timer);
      if (msg.error) pending.reject(new Error(msg.error.message || 'MCP request failed'));
      else pending.resolve(msg.result ?? null);
      return;
    }
    if (msg.method === 'notifications/tools/list_changed') {
      this.listTools().catch(() => {});
    }
  }

  handleClose(err) {
    this.ready = false;
    if (this.status !== 'error') {
      this.status = err ? 'error' : 'idle';
      this.error = err?.message || '';
    }
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(err || new Error('MCP connection closed'));
    }
    this.pending.clear();
  }

  close() {
    this.ready = false;
    this.transport.close();
    this.handleClose(null);
  }
}

function formatToolResult(res) {
  const parts = [];
  for (const item of Array.isArray(res?.content) ? res.content : []) {
    if (!item || typeof item !== 'object') continue;
    if (item.type === 'text') parts.push(String(item.text ?? ''));
    else if (item.type === 'resource') {
      const r = item.resource || {};
      parts.push(r.text || `[resource ${r.uri || ''}]`);
    } else if (item.type === 'image') parts.push(`[image ${item.mimeType || ''}]`);
    else if (item.type === 'audio') parts.push(`[audio ${item.mimeType || ''}]`);
    else parts.push(JSON.stringify(item));
  }
  if (res?.structuredContent !== undefined) parts.push(JSON.stringify(res.structuredContent));
  const text = truncate(parts.filter(Boolean).join('\n').trim() || '(no content)');
  return res?.isError ? `error: ${text}` : text;
}

/* ------------------------------------------------------------------ */
/* Manager                                                             */
/* ------------------------------------------------------------------ */

function serverList(cfg) {
  return (Array.isArray(cfg?.mcpServers) ? cfg.mcpServers : [])
    .map((s) => {
      try {
        return cleanMcpServer(s, s);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function clientFor(server) {
  let client = clients.get(server.id);
  if (client && client.signature !== signature(server)) {
    client.close();
    clients.delete(server.id);
    client = null;
  }
  if (!client) {
    client = new McpClient(server);
    clients.set(server.id, client);
  }
  return client;
}

function shouldRetry(client) {
  return client.status !== 'error' || Date.now() - client.lastAttempt > RETRY_AFTER_MS;
}

/** Public state for the connection manager UI (secrets stay on disk). */
export function mcpState(cfg) {
  const servers = serverList(cfg).map((server) => {
    const client = clients.get(server.id);
    const { env, headers, ...rest } = server;
    return {
      ...rest,
      envKeys: Object.keys(env),
      headerKeys: Object.keys(headers),
      status: client?.status || 'idle',
      error: client?.error || '',
      connected: Boolean(client?.ready),
      serverInfo: client?.serverInfo || null,
      tools: client?.tools || [],
    };
  });
  return {
    servers,
    connected: servers.filter((s) => s.connected).length,
    totalTools: servers.reduce((n, s) => n + s.tools.length, 0),
    earlyAccess: true,
  };
}

/** Save (create or update) one server in the config object. Caller saves cfg. */
export function saveMcpServer(cfg, input) {
  if (!Array.isArray(cfg.mcpServers)) cfg.mcpServers = [];
  const existing = input?.id ? cfg.mcpServers.find((s) => s.id === input.id) : null;
  const clean = cleanMcpServer(input, existing);
  if (!clean.id) clean.id = uniqueId(cfg, slug(clean.name));
  if (existing) {
    const idx = cfg.mcpServers.findIndex((s) => s.id === existing.id);
    cfg.mcpServers[idx] = clean;
    // Reconnect on the next use with the new settings.
    clients.get(clean.id)?.close();
    clients.delete(clean.id);
  } else {
    cfg.mcpServers.push(clean);
  }
  return clean;
}

/** Remove one server and stop its process. Caller saves cfg. */
export function deleteMcpServer(cfg, id) {
  const idx = (cfg.mcpServers || []).findIndex((s) => s.id === id);
  if (idx === -1) return false;
  clients.get(id)?.close();
  clients.delete(id);
  cfg.mcpServers.splice(idx, 1);
  return true;
}

/** Connect now and return the tools, for the "Test" button. */
export async function testMcpServer(cfg, id) {
  const server = serverList(cfg).find((s) => s.id === id);
  if (!server) throw Object.assign(new Error('MCP server not found.'), { status: 404 });
  const client = clientFor(server);
  client.close();
  client.ready = false;
  client.status = 'idle';
  await client.connect();
  return mcpState(cfg).servers.find((s) => s.id === id);
}

function exposedName(serverId, toolName) {
  let name = `mcp__${slug(serverId)}__${String(toolName).replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  if (name.length > 64) {
    const hash = crypto.createHash('sha1').update(name).digest('hex').slice(0, 6);
    name = `${name.slice(0, 57)}_${hash}`;
  }
  return name;
}

/** Connect enabled servers and return OpenAI-style tool schemas. */
export async function mcpSchemas(cfg) {
  const servers = serverList(cfg).filter((s) => s.enabled !== false);
  if (!servers.length) return [];
  toolIndex.clear();
  const connected = await Promise.all(
    servers.map(async (server) => {
      const client = clients.get(server.id);
      if (client?.ready) return client;
      if (client && !shouldRetry(client)) return null;
      try {
        return await clientFor(server).connect();
      } catch {
        return null;
      }
    }),
  );
  const schemas = [];
  for (const client of connected) {
    if (!client?.ready) continue;
    for (const tool of client.tools) {
      if (schemas.length >= MAX_TOOLS) break;
      const name = exposedName(client.server.id, tool.name);
      toolIndex.set(name, { serverId: client.server.id, toolName: tool.name });
      schemas.push({
        type: 'function',
        function: {
          name,
          description: truncate(
            `${tool.description || `MCP tool ${tool.name}`} (from ${client.server.name} via MCP)`,
            900,
          ),
          parameters: tool.inputSchema,
        },
      });
    }
    if (schemas.length >= MAX_TOOLS) break;
  }
  return schemas;
}

/** Guidance lines for the system prompt (one per connected server). */
export async function mcpGuidance(cfg) {
  const lines = [];
  for (const server of serverList(cfg).filter((s) => s.enabled !== false)) {
    const client = clients.get(server.id);
    if (!client?.ready || !client.tools.length) continue;
    const names = client.tools.slice(0, 8).map((t) => t.name).join(', ');
    lines.push(`${server.name} (MCP): ${names}${client.tools.length > 8 ? ', …' : ''}`);
  }
  return lines;
}

/** Run one MCP tool call. */
export async function runMcpTool(cfg, name, args) {
  const entry = toolIndex.get(name);
  if (!entry) return `error: unknown MCP tool "${name}"`;
  const server = serverList(cfg).find((s) => s.id === entry.serverId);
  if (!server) return `error: MCP server "${entry.serverId}" is no longer configured`;
  try {
    const client = clientFor(server);
    return await client.callTool(entry.toolName, args);
  } catch (err) {
    return `error: ${err?.message || String(err)}`;
  }
}

/** Stop every MCP process (called when the app exits). */
export function closeMcp() {
  for (const client of clients.values()) client.close();
  clients.clear();
  toolIndex.clear();
}

process.once('exit', closeMcp);
process.once('SIGINT', () => {
  closeMcp();
  process.exit(0);
});
