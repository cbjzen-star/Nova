/**
 * Gmail over IMAP + SMTP with a Google App Password.
 *
 * This is the no-Google-Cloud fallback for the Gmail connector: the user turns
 * on 2-Step Verification on their Google account, creates a 16-letter App
 * Password at https://myaccount.google.com/apppasswords, and pastes their
 * Gmail address + App Password into Connect apps → Gmail (App Password).
 * No OAuth client, billing account or Cloud project is involved.
 *
 * Zero dependencies: a small IMAP client (TLS, LOGIN, EXAMINE, UID SEARCH with
 * Gmail's X-GM-RAW extension, UID FETCH) and a small SMTP client (TLS, AUTH
 * PLAIN, DATA) built on node:net / node:tls. Credentials are only sent to
 * Gmail's servers (or the test-only overrides below) and are never returned.
 *
 * Test-only overrides: NOVA_GMAIL_IMAP_HOST/PORT, NOVA_GMAIL_SMTP_HOST/PORT,
 * and NOVA_GMAIL_IMAP_SECURE=0 / NOVA_GMAIL_SMTP_SECURE=0 for local mock
 * servers. TLS is always on by default.
 */
import crypto from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import tls from 'node:tls';

export const APP_PASSWORD_URL = 'https://myaccount.google.com/apppasswords';

const IMAP_TIMEOUT_MS = 30_000;
const SMTP_TIMEOUT_MS = 30_000;
const CONNECT_TIMEOUT_MS = 15_000;
const LIST_FETCH_BYTES = 16_384;

function envPort(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 && n < 65536 ? n : fallback;
}

function imapServer() {
  return {
    host: String(process.env.NOVA_GMAIL_IMAP_HOST || 'imap.gmail.com').trim() || 'imap.gmail.com',
    port: envPort('NOVA_GMAIL_IMAP_PORT', 993),
    secure: process.env.NOVA_GMAIL_IMAP_SECURE !== '0',
    timeout: IMAP_TIMEOUT_MS,
  };
}

function smtpServer() {
  return {
    host: String(process.env.NOVA_GMAIL_SMTP_HOST || 'smtp.gmail.com').trim() || 'smtp.gmail.com',
    port: envPort('NOVA_GMAIL_SMTP_PORT', 465),
    secure: process.env.NOVA_GMAIL_SMTP_SECURE !== '0',
    timeout: SMTP_TIMEOUT_MS,
  };
}

/* ------------------------------------------------------------------ */
/* Friendly errors + sockets                                           */
/* ------------------------------------------------------------------ */

function authError() {
  return new Error(
    `Gmail rejected that address or App Password. Check that 2-Step Verification is on for the Google account and create a 16-letter App Password at ${APP_PASSWORD_URL} (not your normal Google password), then update Gmail (App Password) in Connect apps. If IMAP is turned off in Gmail, enable it in Gmail settings first.`,
  );
}

function friendlySocketError(err) {
  if (!err) return new Error('Gmail connection failed.');
  if (!(err instanceof Error)) return new Error(String(err));
  const code = String(err.code || '');
  const message = String(err.message || '');
  if (['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code)) {
    return new Error('Could not reach Gmail. Check your internet connection and try again.');
  }
  if (code === 'ETIMEDOUT' || /timed? ?out|took too long/i.test(message)) {
    return new Error('Gmail took too long to answer. Check your internet connection and try again.');
  }
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/i.test(code) || /certificate|self[- ]signed/i.test(message)) {
    return new Error("Could not verify Gmail's secure connection. Check your computer's clock and network, then try again.");
  }
  if (code === 'ECONNRESET' || code === 'EPIPE') {
    return new Error('Gmail closed the connection unexpectedly. Try again.');
  }
  return err;
}

function connectSocket({ host, port, secure, timeout }) {
  return new Promise((resolve, reject) => {
    let socket;
    try {
      if (secure) {
        const opts = { host, port };
        if (!net.isIP(host)) opts.servername = host;
        socket = tls.connect(opts);
      } else {
        socket = net.connect({ host, port });
      }
    } catch (err) {
      reject(friendlySocketError(err));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        socket.destroy();
      } catch {
        /* ignore */
      }
      reject(new Error('Gmail took too long to connect. Check your internet connection and try again.'));
    }, CONNECT_TIMEOUT_MS);
    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(friendlySocketError(err));
    };
    socket.once('error', fail);
    socket.once(secure ? 'secureConnect' : 'connect', () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.removeListener('error', fail);
      socket.setTimeout(timeout, () => {
        try {
          socket.destroy(Object.assign(new Error('Gmail took too long to answer. Check your internet connection and try again.'), { code: 'ETIMEDOUT' }));
        } catch {
          /* ignore */
        }
      });
      resolve(socket);
    });
  });
}

/** Close a socket without waiting on a possibly-dead peer. */
function endSocket(socket) {
  if (!socket) return;
  try {
    if (!socket.destroyed) socket.end();
  } catch {
    /* ignore */
  }
  const timer = setTimeout(() => {
    try {
      socket.destroy();
    } catch {
      /* ignore */
    }
  }, 600);
  if (timer.unref) timer.unref();
}

/** Buffered socket reader: lines, exact byte reads, and IMAP line+literal items. */
function makeReader(socket) {
  let buf = Buffer.alloc(0);
  let closed = false;
  let failure = null;
  let wake = null;
  const ping = () => {
    const w = wake;
    wake = null;
    if (w) w();
  };
  socket.on('data', (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    ping();
  });
  socket.on('error', (err) => {
    failure = failure || err;
    closed = true;
    ping();
  });
  socket.on('close', () => {
    closed = true;
    ping();
  });
  const wait = () => new Promise((resolve) => { wake = resolve; });

  async function line() {
    for (;;) {
      let idx = buf.indexOf('\r\n');
      let skip = 2;
      if (idx < 0) {
        idx = buf.indexOf('\n');
        skip = 1;
      }
      if (idx >= 0) {
        const out = buf.subarray(0, idx).toString('utf8');
        buf = buf.subarray(idx + skip);
        return out;
      }
      if (closed) throw friendlySocketError(failure || new Error('Gmail closed the connection unexpectedly.'));
      await wait();
    }
  }

  async function bytes(n) {
    while (buf.length < n) {
      if (closed) throw friendlySocketError(failure || new Error('Gmail closed the connection unexpectedly.'));
      await wait();
    }
    const out = buf.subarray(0, n);
    buf = buf.subarray(n);
    return out;
  }

  async function item() {
    const text = await line();
    const m = /\{(\d+)\+?\}$/.exec(text);
    if (!m) return { text, literal: null };
    return { text, literal: await bytes(Number(m[1])) };
  }

  return { line, item };
}

/* ------------------------------------------------------------------ */
/* RFC 5322 / MIME parsing                                             */
/* ------------------------------------------------------------------ */

function stripHeaderBreaks(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

function isEmailAddress(value) {
  const s = String(value || '');
  return s.length <= 254 && !/[\r\n]/.test(s) && EMAIL_RE.test(s);
}

function decodeCharset(buf, charset) {
  const raw = String(charset || '').trim().toLowerCase().replace(/^["']|["']$/g, '');
  const cs = !raw || raw === 'us-ascii' || raw === 'ascii' || raw === 'ansi_x3.4-1968' ? 'utf-8' : raw;
  try {
    return new TextDecoder(cs, { fatal: false }).decode(buf);
  } catch {
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(buf);
    } catch {
      return buf.toString('utf8');
    }
  }
}

/** Decode RFC 2047 encoded-words (=?charset?B?...?= / =?charset?Q?...?=). */
export function decodeEncodedWords(value) {
  const s = String(value ?? '');
  if (!s.includes('=?')) return s;
  return s
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?([^?\s]+)\?([bBqQ])\?([^?]*)\?=/g, (whole, charset, enc, data) => {
      try {
        let bytes;
        if (enc.toLowerCase() === 'b') {
          bytes = Buffer.from(data, 'base64');
        } else {
          const raw = data.replace(/_/g, ' ');
          const arr = [];
          for (let i = 0; i < raw.length; i++) {
            if (raw[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(raw.slice(i + 1, i + 3))) {
              arr.push(parseInt(raw.slice(i + 1, i + 3), 16));
              i += 2;
            } else {
              arr.push(raw.charCodeAt(i) & 0xff);
            }
          }
          bytes = Buffer.from(arr);
        }
        return decodeCharset(bytes, String(charset).replace(/\*.*$/, ''));
      } catch {
        return whole;
      }
    });
}

function splitHeaderBody(raw) {
  const patterns = [
    Buffer.from('\r\n\r\n'),
    Buffer.from('\n\n'),
    Buffer.from('\r\n\n'),
    Buffer.from('\n\r\n'),
  ];
  let best = null;
  for (const needle of patterns) {
    const idx = raw.indexOf(needle);
    if (idx >= 0 && (!best || idx < best.idx)) best = { idx, len: needle.length };
  }
  if (!best) return { headBuf: raw, bodyBuf: Buffer.alloc(0) };
  return { headBuf: raw.subarray(0, best.idx), bodyBuf: raw.subarray(best.idx + best.len) };
}

/** Parse a header block into lowercase-key -> unfolded raw value. */
function parseHeaders(headBuf) {
  let text = new TextDecoder('utf-8', { fatal: false }).decode(headBuf);
  if (text.includes('\uFFFD')) {
    try {
      text = new TextDecoder('windows-1252').decode(headBuf);
    } catch {
      /* keep utf-8 fallback */
    }
  }
  const unfolded = text.replace(/\r\n|\r|\n/g, '\n').replace(/\n[ \t]+/g, ' ');
  const out = {};
  for (const line of unfolded.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = line.slice(idx + 1).trim();
    if (!/^[a-z0-9-]+$/.test(key)) continue;
    if (!(key in out)) out[key] = val;
  }
  return out;
}

function splitHeaderParams(text) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted && ch === '\\' && i + 1 < text.length) {
      cur += ch + text[++i];
      continue;
    }
    if (ch === '"') {
      quoted = !quoted;
      cur += ch;
      continue;
    }
    if (ch === ';' && !quoted) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function parseContentType(value) {
  const pieces = splitHeaderParams(String(value || ''));
  const type = (pieces.shift() || 'text/plain').trim().toLowerCase() || 'text/plain';
  const params = {};
  for (const piece of pieces) {
    const eq = piece.indexOf('=');
    if (eq < 0) continue;
    const key = piece.slice(0, eq).trim().toLowerCase();
    let val = piece.slice(eq + 1).trim();
    if (val.length >= 2 && val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1).replace(/\\(.)/g, '$1');
    }
    if (key) params[key] = val;
  }
  return { type, params };
}

function splitMultipart(bodyBuf, boundary) {
  const dashes = `--${boundary}`;
  const close = `${dashes}--`;
  const lines = bodyBuf.toString('latin1').split(/\r?\n/);
  const parts = [];
  let cur = null;
  for (const line of lines) {
    const trimmed = line.replace(/[ \t]+$/, '');
    if (trimmed === dashes || trimmed === close) {
      if (cur !== null) parts.push(Buffer.from(cur.join('\r\n'), 'latin1'));
      if (trimmed === close) {
        cur = null;
        break;
      }
      cur = [];
    } else if (cur !== null) {
      cur.push(line);
    }
  }
  if (cur !== null) parts.push(Buffer.from(cur.join('\r\n'), 'latin1'));
  return parts;
}

function decodeQuotedPrintable(buf) {
  const out = [];
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0x3d) {
      if (buf[i + 1] === 0x0d && buf[i + 2] === 0x0a) {
        i += 2;
        continue;
      }
      if (buf[i + 1] === 0x0a) {
        i += 1;
        continue;
      }
      const hex = buf.subarray(i + 1, i + 3).toString('latin1');
      if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
        out.push(parseInt(hex, 16));
        i += 2;
        continue;
      }
    }
    out.push(b);
  }
  return Buffer.from(out);
}

function decodeTransfer(buf, encoding) {
  const enc = String(encoding || '').trim().toLowerCase();
  if (enc === 'base64') {
    let s = buf.toString('latin1').replace(/[^A-Za-z0-9+/=]/g, '');
    const rem = s.length % 4;
    if (rem) s += '='.repeat(4 - rem);
    try {
      return Buffer.from(s, 'base64');
    } catch {
      return Buffer.alloc(0);
    }
  }
  if (enc === 'quoted-printable') return decodeQuotedPrintable(buf);
  return buf;
}

function collectTextParts(headers, bodyBuf, out, depth) {
  if (depth > 10) return;
  const ct = parseContentType(headers['content-type'] || 'text/plain; charset=utf-8');
  const slash = ct.type.indexOf('/');
  const type = slash >= 0 ? ct.type.slice(0, slash) : ct.type;
  const subtype = slash >= 0 ? ct.type.slice(slash + 1) : '';
  if (type === 'multipart') {
    const boundary = ct.params.boundary;
    if (!boundary) return;
    for (const part of splitMultipart(bodyBuf, boundary)) {
      const { headBuf, bodyBuf: partBody } = splitHeaderBody(part);
      collectTextParts(parseHeaders(headBuf), partBody, out, depth + 1);
    }
    return;
  }
  if (type !== 'text') return;
  const disposition = String(headers['content-disposition'] || '').trim().toLowerCase();
  if (disposition.startsWith('attachment')) return;
  const decoded = decodeTransfer(bodyBuf, headers['content-transfer-encoding']);
  const text = decodeCharset(decoded, ct.params.charset || 'utf-8');
  if (subtype === 'html') out.html.push(text);
  else if (subtype === 'plain' || subtype === '') out.text.push(text);
}

/** Parse a raw RFC 5322 message into decoded headers + plain/html text. */
export function parseMessage(input) {
  const raw = Buffer.isBuffer(input) ? input : Buffer.from(String(input ?? ''), 'utf8');
  const { headBuf, bodyBuf } = splitHeaderBody(raw);
  const top = parseHeaders(headBuf);
  const parts = { text: [], html: [] };
  collectTextParts(top, bodyBuf, parts, 0);
  const headers = {};
  for (const key of ['from', 'to', 'cc', 'subject', 'date', 'message-id', 'reply-to']) {
    if (top[key] !== undefined) headers[key] = decodeEncodedWords(top[key]);
  }
  return { headers, text: parts.text.join('\n\n').trim(), html: parts.html.join('\n\n').trim() };
}

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  hellip: '...',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
  copy: '(c)',
  reg: '(R)',
  trade: '(TM)',
};

function decodeEntities(text) {
  return String(text || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (whole, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      if (Number.isFinite(n) && n > 0 && n <= 0x10ffff) {
        try {
          return String.fromCodePoint(n);
        } catch {
          return whole;
        }
      }
      return whole;
    }
    const named = NAMED_ENTITIES[code.toLowerCase()];
    return named !== undefined ? named : whole;
  });
}

function htmlToText(html) {
  const stripped = String(html || '')
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(stripped)
    .replace(/\r/g, '')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function messageBody(parsed) {
  const plain = String(parsed?.text || '').trim();
  if (plain) return plain;
  return htmlToText(parsed?.html || '');
}

/** One-line preview (up to `max` characters) for message lists. */
export function makeSnippet(text, max = 200) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/* ------------------------------------------------------------------ */
/* Credentials + recipients                                            */
/* ------------------------------------------------------------------ */

export function normalizeAppPassword(value) {
  return String(value ?? '').replace(/\s+/g, '');
}

/** Validate stored credentials and return normalized { email, appPassword }. */
export function requireCredential(credential) {
  const email = String(credential?.email ?? '').trim();
  const appPassword = normalizeAppPassword(credential?.appPassword);
  if (!email) {
    throw new Error('Gmail address is missing. Reconnect Gmail (App Password) in Connect apps.');
  }
  if (!isEmailAddress(email)) {
    throw new Error('That Gmail address does not look right. Reconnect Gmail (App Password) in Connect apps with your full Gmail address.');
  }
  if (!appPassword) {
    throw new Error(`Google App Password is missing. Reconnect Gmail (App Password) in Connect apps with a 16-letter App Password from ${APP_PASSWORD_URL}.`);
  }
  if (appPassword.length !== 16 || !/^[\x21-\x7e]{16}$/.test(appPassword)) {
    throw new Error(`Google App Passwords are 16 letters (spaces are fine). Check that you copied the App Password from ${APP_PASSWORD_URL} — not your normal Google password — and update the account in Connect apps.`);
  }
  return { email, appPassword };
}

function splitAddressList(raw) {
  const out = [];
  let cur = '';
  let quoted = false;
  let angled = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"' && raw[i - 1] !== '\\') quoted = !quoted;
    if (ch === '<' && !quoted) angled = true;
    if (ch === '>' && !quoted) angled = false;
    if ((ch === ',' || ch === ';') && !quoted && !angled) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Parse a To field ("a@x.com, Name <b@y.com>") into validated addresses. */
export function parseRecipients(input) {
  const raw = stripHeaderBreaks(input);
  if (!raw) throw new Error('Tell me who to send the email to (the "to" address).');
  const seen = new Map();
  for (const token of splitAddressList(raw)) {
    let addr = token;
    const angle = /<([^<>]+)>\s*$/.exec(token);
    if (angle) addr = angle[1].trim();
    if (!isEmailAddress(addr)) {
      throw new Error(`"${token.slice(0, 80)}" does not look like a valid email address.`);
    }
    if (!seen.has(addr.toLowerCase())) seen.set(addr.toLowerCase(), addr);
  }
  if (!seen.size) throw new Error('Tell me who to send the email to (the "to" address).');
  return [...seen.values()];
}

/* ------------------------------------------------------------------ */
/* Sending (SMTP)                                                      */
/* ------------------------------------------------------------------ */

function encodeHeaderText(value) {
  const text = stripHeaderBreaks(value);
  if (!/[^\x20-\x7e]/.test(text)) return text;
  return `=?UTF-8?B?${Buffer.from(text, 'utf8').toString('base64')}?=`;
}

function wrapBase64(text) {
  const clean = String(text || '').replace(/\s+/g, '');
  const lines = [];
  for (let i = 0; i < clean.length; i += 76) lines.push(clean.slice(i, i + 76));
  return lines.join('\r\n');
}

/** Build a UTF-8 plain-text MIME message (base64 body, CRLF line endings). */
export function buildMimeMessage({ from, to, subject = '', body = '' }) {
  const sender = stripHeaderBreaks(from);
  const recipient = stripHeaderBreaks(to);
  const domain = (sender.split('@')[1] || 'gmail.com').replace(/[^A-Za-z0-9.-]/g, '') || 'gmail.com';
  const messageId = `<${Date.now().toString(36)}.${crypto.randomBytes(8).toString('hex')}@${domain}>`;
  const date = new Date().toUTCString().replace(/\bGMT\b/, '+0000');
  const payload = wrapBase64(Buffer.from(String(body ?? ''), 'utf8').toString('base64'));
  return [
    `From: ${sender}`,
    `To: ${recipient}`,
    `Subject: ${encodeHeaderText(subject)}`,
    `Date: ${date}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    payload,
    '',
  ].join('\r\n');
}

function dotStuff(message) {
  const normalized = String(message || '').replace(/\r?\n/g, '\r\n');
  const trimmed = normalized.endsWith('\r\n') ? normalized.slice(0, -2) : normalized;
  return trimmed
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
}

async function readSmtpReply(reader) {
  const lines = [];
  for (let i = 0; i < 100; i++) {
    const line = await reader.line();
    lines.push(line);
    const m = /^(\d{3})([ -])(.*)$/.exec(line);
    if (!m) throw new Error(`Gmail's mail server sent an unexpected reply: ${line.slice(0, 120)}`);
    if (m[2] === ' ') {
      return { code: Number(m[1]), text: lines.map((l) => l.slice(4)).join(' ').trim() };
    }
  }
  throw new Error("Gmail's mail server sent too many reply lines.");
}

async function smtpCommand(socket, reader, text) {
  socket.write(`${text}\r\n`);
  return readSmtpReply(reader);
}

/**
 * Send a plain-text email through Gmail SMTP using an App Password.
 * Returns { accepted: [...addresses], messageId }.
 */
export async function sendGmailMessage(credential, { to, subject = '', body = '' } = {}) {
  const { email, appPassword } = requireCredential(credential);
  const recipients = parseRecipients(to);
  const message = buildMimeMessage({
    from: email,
    to: recipients.join(', '),
    subject: String(subject ?? ''),
    body: String(body ?? ''),
  });
  const idMatch = /^Message-ID:\s*(.+)$/im.exec(message);
  const messageId = idMatch ? idMatch[1].trim() : '';
  const server = smtpServer();
  const socket = await connectSocket(server);
  const reader = makeReader(socket);
  let healthy = false;
  try {
    let r = await readSmtpReply(reader);
    if (r.code !== 220) {
      throw new Error(`Gmail's mail server refused the connection (${r.code}: ${r.text.slice(0, 140)}).`);
    }
    const hostname = (os.hostname() || 'nova.local').replace(/[^A-Za-z0-9.-]/g, '-').slice(0, 60) || 'nova.local';
    r = await smtpCommand(socket, reader, `EHLO ${hostname}`);
    if (r.code !== 250) {
      throw new Error(`Gmail's mail server did not answer EHLO (${r.code}: ${r.text.slice(0, 140)}).`);
    }
    const token = Buffer.from(`\0${email}\0${appPassword}`, 'utf8').toString('base64');
    r = await smtpCommand(socket, reader, `AUTH PLAIN ${token}`);
    if (r.code === 334) r = await smtpCommand(socket, reader, token);
    if (r.code !== 235) {
      if (r.code === 535 || /auth|credential|username|password/i.test(r.text)) throw authError();
      throw new Error(`Gmail's mail server rejected the sign-in (${r.code}: ${r.text.slice(0, 140)}).`);
    }
    r = await smtpCommand(socket, reader, `MAIL FROM:<${email}>`);
    if (r.code !== 250) {
      throw new Error(`Gmail's mail server rejected the sender address (${r.code}: ${r.text.slice(0, 140)}).`);
    }
    for (const rcpt of recipients) {
      r = await smtpCommand(socket, reader, `RCPT TO:<${rcpt}>`);
      if (r.code !== 250 && r.code !== 251 && r.code !== 252) {
        throw new Error(`Gmail's mail server rejected recipient ${rcpt} (${r.code}: ${r.text.slice(0, 140)}).`);
      }
    }
    r = await smtpCommand(socket, reader, 'DATA');
    if (r.code !== 354) {
      throw new Error(`Gmail's mail server would not accept the message (${r.code}: ${r.text.slice(0, 140)}).`);
    }
    socket.write(`${dotStuff(message)}\r\n.\r\n`);
    r = await readSmtpReply(reader);
    if (r.code !== 250) {
      throw new Error(`Gmail did not accept the email (${r.code}: ${r.text.slice(0, 160)}).`);
    }
    healthy = true;
    return { accepted: recipients, messageId };
  } catch (err) {
    throw friendlySocketError(err);
  } finally {
    if (healthy) {
      try {
        if (!socket.destroyed && socket.writable) socket.write('QUIT\r\n');
      } catch {
        /* ignore */
      }
      endSocket(socket);
    } else {
      endSocket(socket);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Reading (IMAP)                                                      */
/* ------------------------------------------------------------------ */

const imapQuote = (value) =>
  `"${String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ')}"`;

async function openImap(server) {
  const socket = await connectSocket(server);
  const reader = makeReader(socket);
  let greeting;
  try {
    greeting = await reader.item();
  } catch (err) {
    try {
      socket.destroy();
    } catch {
      /* ignore */
    }
    throw friendlySocketError(err);
  }
  if (!/^\*\s+(OK|PREAUTH)\b/i.test(greeting.text)) {
    try {
      socket.destroy();
    } catch {
      /* ignore */
    }
    throw new Error(`Gmail refused the connection (${String(greeting.text || '').slice(0, 140)}).`);
  }
  let seq = 0;
  async function command(text) {
    const tag = `N${++seq}`;
    socket.write(`${tag} ${text}\r\n`);
    const items = [];
    for (;;) {
      const it = await reader.item();
      if (it.text.startsWith(`${tag} `)) {
        const rest = it.text.slice(tag.length + 1);
        const status = (rest.split(/\s+/)[0] || '').toUpperCase();
        if (status !== 'OK') {
          const err = new Error(rest || `IMAP ${status}`);
          err.imapStatus = status;
          err.imapDetail = rest;
          throw err;
        }
        return items;
      }
      items.push(it);
    }
  }
  return {
    socket,
    command,
    goodbye() {
      try {
        if (!socket.destroyed && socket.writable) socket.write(`N${++seq} LOGOUT\r\n`);
      } catch {
        /* ignore */
      }
      endSocket(socket);
    },
  };
}

async function imapLogin(conn, email, appPassword) {
  try {
    await conn.command(`LOGIN ${imapQuote(email)} ${imapQuote(appPassword)}`);
  } catch (err) {
    if (err?.imapStatus === 'NO' || /AUTHENTICATIONFAILED|LOGIN failed|invalid credentials/i.test(String(err?.imapDetail || ''))) {
      throw authError();
    }
    throw err;
  }
}

function unquoteImapString(value) {
  const s = String(value || '').trim();
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/\\(.)/g, '$1');
  return s;
}

/** Find the \All mailbox from LIST (Gmail localizes its name, e.g. "[Gmail]/Tous les messages"). */
async function imapFindAllMailbox(conn) {
  try {
    const items = await conn.command('LIST "" "*"');
    for (const it of items) {
      if (!/^\*\s+LIST\b/i.test(it.text)) continue;
      const m = /^\*\s+LIST\s+\(([^)]*)\)\s+(?:"(?:[^"\\]|\\.)*"|NIL)\s+(.+)$/i.exec(it.text);
      if (!m) continue;
      if (/\\all\b/i.test(m[1])) {
        const name = unquoteImapString(m[2]);
        if (name) return name;
      }
    }
  } catch (err) {
    if (err?.imapStatus !== 'NO' && err?.imapStatus !== 'BAD') throw err;
  }
  return null;
}

async function imapOpenMailbox(conn) {
  const flagged = await imapFindAllMailbox(conn);
  const candidates = [...new Set([...(flagged ? [flagged] : []), '[Gmail]/All Mail', 'INBOX'])];
  for (const box of candidates) {
    try {
      await conn.command(`EXAMINE ${imapQuote(box)}`);
      return box;
    } catch (err) {
      if (err?.imapStatus === 'NO' || err?.imapStatus === 'BAD') continue;
      throw err;
    }
  }
  throw new Error('Could not open a Gmail mailbox. Check that IMAP is enabled in Gmail (Settings → Forwarding and POP/IMAP) and try again.');
}

async function imapSearch(conn, query) {
  const q = String(query ?? '').trim();
  let items;
  if (!q) {
    items = await conn.command('UID SEARCH ALL');
  } else {
    const nonAscii = /[^\x00-\x7f]/.test(q);
    const prefix = nonAscii ? 'CHARSET UTF-8 ' : '';
    try {
      items = await conn.command(`UID SEARCH ${prefix}X-GM-RAW ${imapQuote(q)}`);
    } catch (err) {
      if (err?.imapStatus !== 'BAD') throw err;
      // Server without Gmail's X-GM-RAW extension: fall back to a plain text search.
      items = await conn.command(`UID SEARCH ${prefix}TEXT ${imapQuote(q)}`);
    }
  }
  const line = items.map((it) => it.text).find((text) => /^\*\s+SEARCH\b/i.test(text));
  if (!line) return [];
  const rest = line.replace(/^\*\s+SEARCH\b/i, '').trim();
  return rest ? rest.split(/\s+/).filter((x) => /^\d+$/.test(x)) : [];
}

function parseFetchItems(items) {
  const groups = [];
  let cur = null;
  const flush = () => {
    if (cur) {
      groups.push(cur);
      cur = null;
    }
  };
  for (const it of items) {
    if (/^\*\s+\d+\s+FETCH\b/i.test(it.text)) {
      flush();
      cur = { text: it.text, literals: it.literal ? [it.literal] : [] };
    } else if (/^\*/.test(it.text)) {
      flush();
    } else if (cur) {
      cur.text += `\n${it.text}`;
      if (it.literal) cur.literals.push(it.literal);
    }
  }
  flush();
  return groups.map((g) => {
    const m = /\bUID\s+(\d+)/i.exec(g.text);
    return { uid: m ? m[1] : '', literal: g.literals[0] || null };
  });
}

async function imapFetchRaw(conn, uids, partial = 0) {
  const out = new Map();
  const spec = partial > 0 ? `BODY.PEEK[]<0.${partial}>` : 'BODY.PEEK[]';
  for (let i = 0; i < uids.length; i += 8) {
    const chunk = uids.slice(i, i + 8);
    const items = await conn.command(`UID FETCH ${chunk.join(',')} (UID ${spec})`);
    for (const fetch of parseFetchItems(items)) {
      if (fetch.uid && fetch.literal) out.set(fetch.uid, fetch.literal);
    }
  }
  return out;
}

/**
 * Search Gmail (via IMAP in "[Gmail]/All Mail") and return the newest messages:
 * [{ id, from, subject, date, snippet }].
 */
export async function listGmailMessages(credential, { query = '', limit = 10 } = {}) {
  const { email, appPassword } = requireCredential(credential);
  const count = Math.max(1, Math.min(25, Number(limit) || 10));
  const conn = await openImap(imapServer());
  try {
    await imapLogin(conn, email, appPassword);
    await imapOpenMailbox(conn);
    const uids = await imapSearch(conn, query);
    if (!uids.length) return [];
    const wanted = uids.slice(-count).reverse();
    const raws = await imapFetchRaw(conn, wanted, LIST_FETCH_BYTES);
    const out = [];
    for (const uid of wanted) {
      const raw = raws.get(uid);
      if (!raw) continue;
      const parsed = parseMessage(raw);
      out.push({
        id: uid,
        from: parsed.headers.from || '',
        subject: parsed.headers.subject || '',
        date: parsed.headers.date || '',
        snippet: makeSnippet(messageBody(parsed)),
      });
    }
    return out;
  } catch (err) {
    throw friendlySocketError(err);
  } finally {
    conn.goodbye();
  }
}

/** Read one Gmail message by IMAP UID: { id, from, to, subject, date, body } or null. */
export async function getGmailMessage(credential, id) {
  const { email, appPassword } = requireCredential(credential);
  const uid = String(id ?? '').trim();
  if (!/^\d+$/.test(uid)) throw new Error('Gmail message id must be the number shown by list_messages.');
  const conn = await openImap(imapServer());
  try {
    await imapLogin(conn, email, appPassword);
    await imapOpenMailbox(conn);
    const raws = await imapFetchRaw(conn, [uid], 0);
    const raw = raws.get(uid);
    if (!raw) return null;
    const parsed = parseMessage(raw);
    return {
      id: uid,
      from: parsed.headers.from || '',
      to: parsed.headers.to || '',
      subject: parsed.headers.subject || '',
      date: parsed.headers.date || '',
      body: messageBody(parsed),
    };
  } catch (err) {
    throw friendlySocketError(err);
  } finally {
    conn.goodbye();
  }
}
