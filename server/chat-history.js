/**
 * Chat history recall.
 *
 * Lets a bot look back through earlier messages — both messages that scrolled
 * out of the visible history window and earlier chats with the user — via the
 * `search_chat` / `read_chat` tools, and auto-retrieves older matching
 * messages for the current request so the model has relevant context even
 * when it does not call a tool.
 *
 * Visibility is deliberately limited to chats this bot is part of: its own
 * solo chats with the user and group chats it is a member of. Routine and
 * routine sessions are not chat history and are skipped.
 */

export const CHAT_RECALL_INTENT =
  /\b(?:earlier|before|previously|prior|last\s+time|the\s+other\s+(?:day|night|week)|last\s+(?:week|month|night|year)|a\s+while\s+ago|back\s+then|remember\s+when|(?:we|i|you)\s+(?:talked|spoke|discussed|mentioned|agreed|decided)|what\s+did\s+(?:i|we|you)\s+(?:say|tell|ask|mention|mean|decide)|what\s+was\s+(?:that|the)\s+\w+|find\s+(?:the\s+)?(?:message|part|chat)|search\s+(?:the\s+|my\s+|our\s+)?(?:chat|messages?|history|conversation)|remind\s+me\s+(?:what|when|where|who|how)|recap|catch\s+me\s+up)\b/i;

const STOPWORDS = new Set(
  (
    'a an the and or but if then than so because of to in on at for with about from by as is are was were be been being am ' +
    'do does did doing done have has had having i you he she it we they me him her us them my your his its our their ' +
    'this that these those what which who whom whose when where why how can could would should will shall may might must ' +
    'not no yes just very really please tell show find know say said ask asked thing things something anything someone anyone ' +
    'message messages chat chats earlier before previously remember recall mentioned mention talked talk discuss discussed ' +
    'conversation conversations again more most some any all each every other another such own same too also still even well ' +
    'back way lot lots bit kind sort part stuff get got give gave want wanted need needed likely'
  ).split(/\s+/),
);

// Extra conversational words ignored when auto-retrieving context, so a
// generic overlap like "write" + "note" never pulls in unrelated old chats.
const RECALL_NOISE = new Set(
  (
    'write wrote writing make made making create created creating open opened run running check checked look looking search ' +
    'searched help need needed want wanted know think thought feel felt going go goes went use used using try tried call called ' +
    'thanks thank hello hey today tomorrow yesterday now later soon good great nice okay sure maybe also back file files work ' +
    'works worked working done doing come came let put take took see saw tell told talk talked earlier before previously ' +
    'again decide decided message messages chat chats remember recall mentioned mention said say ask asked thing things ' +
    'something anything time times day days week weeks month months year years way lot lots bit kind sort part stuff ' +
    'please could would should about from with that this these those have has had'
  ).split(/\s+/),
);

function tokenizeLower(text) {
  return String(text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

function queryTerms(query) {
  const out = [];
  const seen = new Set();
  for (const t of tokenizeLower(query)) {
    if (t.length < 2 || STOPWORDS.has(t) || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

function phraseOf(query) {
  return tokenizeLower(query)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t))
    .join(' ');
}

function chatTitle(session) {
  const title = String(session?.title || '')
    .replace(/\s+/g, ' ')
    .trim();
  return title ? title.slice(0, 70) : 'Untitled chat';
}

function formatWhen(at) {
  const d = new Date(at);
  if (!Number.isFinite(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function messageText(m) {
  const c = m?.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) {
    return c
      .map((p) => (typeof p === 'string' ? p : p?.type === 'text' ? p.text || '' : ''))
      .join(' ')
      .trim();
  }
  return '';
}

/** Displayable user/assistant messages with their raw index in session.messages. */
function chatMessages(session) {
  const out = [];
  const messages = Array.isArray(session?.messages) ? session.messages : [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    let text = messageText(m);
    if (!text.trim()) {
      if (Array.isArray(m.attachments) && m.attachments.length) text = '[attached picture]';
      else continue; // tool-only step or empty message
    }
    const speaker =
      m.role === 'user' ? 'User' : String(m.botName || '').trim() || 'Assistant';
    out.push({
      index: i,
      role: m.role,
      speaker,
      text: text.replace(/\r\n/g, '\n').trim(),
      at: m.at || session.updatedAt || session.createdAt || '',
    });
  }
  return out;
}

function makeSnippet(text, max = 420, focus = -1) {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  const start =
    focus > 0 ? Math.max(0, Math.min(clean.length - max, focus - Math.floor(max * 0.35))) : 0;
  const end = Math.min(clean.length, start + max);
  return `${start > 0 ? '…' : ''}${clean.slice(start, end).trim()}${end < clean.length ? '…' : ''}`;
}

function truncateOutput(text, max) {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 24).trimEnd()}\n… [results truncated]`;
}

function matchMessage(text, terms, phrase) {
  const lowered = String(text ?? '').toLowerCase();
  const tokens = tokenizeLower(lowered);
  const tokenSet = new Set(tokens);
  let distinct = 0;
  let focus = -1;
  const matched = [];
  for (const term of terms) {
    let hit = tokenSet.has(term);
    if (!hit && term.length >= 3) hit = tokens.some((t) => t.startsWith(term));
    if (!hit && term.length >= 4) {
      hit = tokens.some((t) => t.length >= 4 && term.startsWith(t) && term.length - t.length <= 2);
    }
    if (!hit && /[^\x00-\x7f]/.test(term)) hit = lowered.includes(term);
    if (hit) {
      distinct++;
      matched.push(term);
      if (focus < 0) {
        const pos = lowered.indexOf(term);
        if (pos >= 0) focus = pos;
      }
    }
  }
  let phraseHit = false;
  if (phrase && phrase.includes(' ') && distinct >= 2) {
    phraseHit = tokens.join(' ').includes(phrase);
  }
  return { distinct, matched, score: distinct * 10 + (phraseHit ? 6 : 0), focus };
}

/**
 * Sessions this bot may read: the current conversation, the bot's own solo
 * chats, and group chats the bot is a member of. Current chat first, then
 * most recently updated.
 */
export function accessibleChats({ bot, currentSession, sessions = [], groups = [] } = {}) {
  const memberGroups = new Set(
    (Array.isArray(groups) ? groups : [])
      .filter((g) => g && Array.isArray(g.botIds) && bot?.id && g.botIds.includes(bot.id))
      .map((g) => g.id),
  );
  const out = [];
  const seen = new Set();
  const add = (session, current = false) => {
    if (!session || !session.id || seen.has(session.id)) return;
    seen.add(session.id);
    out.push({ session, current, title: chatTitle(session) });
  };
  const isChat = (s) => s && !s.isRoutine;
  for (const s of Array.isArray(sessions) ? sessions : []) {
    if (!isChat(s)) continue;
    if (s.id === currentSession?.id) {
      add(s, true);
      continue;
    }
    if (bot?.id && s.botId === bot.id) {
      add(s);
      continue;
    }
    if (s.groupId && memberGroups.has(s.groupId)) add(s);
  }
  if (isChat(currentSession) && !seen.has(currentSession.id)) add(currentSession, true);
  out.sort((a, b) => {
    if (a.current !== b.current) return a.current ? -1 : 1;
    return String(b.session.updatedAt || '').localeCompare(String(a.session.updatedAt || ''));
  });
  return out;
}

/**
 * `search_chat` tool: search earlier messages in this conversation and the
 * bot's other chats. Empty query lists the most recent messages.
 */
export function searchChatHistory({
  bot,
  currentSession = null,
  sessions = [],
  groups = [],
  query = '',
  scope = 'all',
  sessionId = null,
  limit = 8,
  excludeFromIndex = null,
} = {}) {
  const q = String(query ?? '').trim();
  const max = Math.max(1, Math.min(20, Number(limit) || 8));
  let chats = accessibleChats({ bot, currentSession, sessions, groups });
  if (sessionId) {
    const wanted = String(sessionId).trim();
    chats = chats.filter((c) => c.session.id === wanted);
    if (!chats.length) {
      return `error: chat not found (session_id "${wanted.slice(0, 80)}"). Omit session_id to search all of your chats.`;
    }
  } else if (String(scope || 'all').toLowerCase() === 'current') {
    chats = chats.filter((c) => c.session.id === currentSession?.id);
  }
  const terms = queryTerms(q);
  const phraseCandidate = terms.length >= 2 ? phraseOf(q) : '';
  const phrase = phraseCandidate.includes(' ') ? phraseCandidate : '';
  const exclude =
    excludeFromIndex !== null &&
    excludeFromIndex !== undefined &&
    Number.isFinite(Number(excludeFromIndex))
      ? Number(excludeFromIndex)
      : null;
  const hits = [];
  let searchedChats = 0;
  let searchedMessages = 0;
  for (const chat of chats) {
    const msgs = chatMessages(chat.session).filter((m) => {
      if (chat.session.id === currentSession?.id && exclude !== null && m.index >= exclude) return false;
      return true;
    });
    if (!msgs.length) continue;
    searchedChats++;
    searchedMessages += msgs.length;
    for (const msg of msgs) {
      if (!q || !terms.length) {
        hits.push({ chat, msg, score: 0, focus: 0 });
        continue;
      }
      const mt = matchMessage(msg.text, terms, phrase);
      if (mt.distinct > 0) hits.push({ chat, msg, score: mt.score, focus: mt.focus });
    }
  }
  if (!searchedMessages) {
    return q
      ? `No earlier chat messages found to search for "${makeSnippet(q, 80)}".`
      : 'No earlier chat messages found yet.';
  }
  hits.sort((a, b) => {
    if (q && terms.length && b.score !== a.score) return b.score - a.score;
    const ta = Date.parse(a.msg.at) || 0;
    const tb = Date.parse(b.msg.at) || 0;
    if (tb !== ta) return tb - ta;
    return b.msg.index - a.msg.index;
  });
  const top = hits.slice(0, max);
  const chatCount = `searched ${searchedChats} chat${searchedChats === 1 ? '' : 's'}, ${searchedMessages} message${searchedMessages === 1 ? '' : 's'}`;
  if (!top.length) {
    return `No earlier messages match "${makeSnippet(q, 100)}" (${chatCount}). Try fewer or different words, or leave query empty to list the most recent messages.`;
  }
  const header =
    q && terms.length
      ? `Found ${top.length} matching message${top.length === 1 ? '' : 's'} for "${makeSnippet(q, 100)}" (${chatCount}). Use read_chat with the session_id and message index for more context.`
      : `Showing the ${top.length} most recent message${top.length === 1 ? '' : 's'} (${chatCount}). Use read_chat with the session_id and message index for more context.`;
  const lines = [header, ''];
  top.forEach((h, i) => {
    const when = formatWhen(h.msg.at);
    lines.push(
      `${i + 1}. chat "${h.chat.title}" · session_id ${h.chat.session.id} · message #${h.msg.index}${when ? ` · ${when}` : ''} · ${h.msg.speaker}:`,
    );
    lines.push(`   ${makeSnippet(h.msg.text, q && terms.length ? 420 : 300, q && terms.length ? h.focus : -1)}`);
  });
  return truncateOutput(lines.join('\n'), 14000);
}

/**
 * `read_chat` tool: read the messages around a searched message index, page
 * backwards before an index, or show the latest messages of a chat.
 */
export function readChatHistory({
  bot,
  currentSession = null,
  sessions = [],
  groups = [],
  sessionId = null,
  index = null,
  before = null,
  limit = 20,
} = {}) {
  const chats = accessibleChats({ bot, currentSession, sessions, groups });
  const wanted = sessionId ? String(sessionId).trim() : currentSession?.id || '';
  const chat = chats.find((c) => c.session.id === wanted);
  if (!chat) {
    return wanted
      ? `error: chat not found (session_id "${wanted.slice(0, 80)}").`
      : 'error: no chat conversation available to read.';
  }
  const all = chatMessages(chat.session);
  const total = all.length;
  const max = Math.max(1, Math.min(50, Number(limit) || 20));
  if (!total) return `Chat "${chat.title}" (session_id ${chat.session.id}) has no messages yet.`;
  const idx = index !== null && index !== undefined && String(index).trim() !== '' ? Number(index) : NaN;
  const bef = before !== null && before !== undefined && String(before).trim() !== '' ? Number(before) : NaN;
  let slice;
  if (Number.isFinite(idx)) {
    let pos = all.findIndex((m) => m.index >= idx);
    if (pos < 0) pos = total - 1;
    const start = Math.max(0, pos - Math.floor(max / 2));
    slice = all.slice(start, start + max);
  } else if (Number.isFinite(bef)) {
    slice = all.filter((m) => m.index < bef).slice(-max);
    if (!slice.length) {
      return `No messages before #${bef} in chat "${chat.title}" (session_id ${chat.session.id}); that is the start of the chat.`;
    }
  } else {
    slice = all.slice(-max);
  }
  const first = slice[0].index;
  const last = slice[slice.length - 1].index;
  const hasOlder = all.some((m) => m.index < first);
  const hasNewer = all.some((m) => m.index > last);
  const lines = [
    `Chat "${chat.title}" · session_id ${chat.session.id} · ${total} message${total === 1 ? '' : 's'} total. Showing message #${first} to #${last} (${slice.length} message${slice.length === 1 ? '' : 's'}):`,
    '',
  ];
  for (const m of slice) {
    const when = formatWhen(m.at);
    lines.push(`#${m.index}${when ? ` · ${when}` : ''} · ${m.speaker}:`);
    lines.push(makeSnippet(m.text, 1200));
    lines.push('');
  }
  const notes = [];
  if (hasOlder) {
    notes.push(
      `Older messages exist: call read_chat with session_id ${chat.session.id} and before=${first} for the previous page.`,
    );
  }
  if (hasNewer) notes.push(`Newer messages exist after #${last}.`);
  if (notes.length) lines.push(notes.join(' '));
  return truncateOutput(lines.join('\n').trimEnd(), 14000);
}

/**
 * Automatically retrieve older messages that match the current request.
 * Returns a short bullet list (or '') for the system prompt. Only messages
 * outside the visible window are used for normal requests; a message that
 * clearly refers back ("earlier", "last time", "we talked about…") may also
 * pull matching earlier messages from this chat, and other chats are always
 * searched.
 */
export function autoRecallHistory({
  bot,
  currentSession = null,
  sessions = [],
  groups = [],
  text = '',
  firstVisibleIndex = 0,
  excludeFromIndex = null,
  maxHits = 4,
} = {}) {
  const source = String(text ?? '');
  const recallIntent = CHAT_RECALL_INTENT.test(source);
  const terms = queryTerms(source).filter((t) => !RECALL_NOISE.has(t) && t.length >= 3);
  if (!terms.length) return '';
  const phraseCandidate = terms.length >= 2 ? phraseOf(source) : '';
  const phrase = phraseCandidate.includes(' ') ? phraseCandidate : '';
  const list =
    Array.isArray(sessions) && sessions.length ? sessions : currentSession ? [currentSession] : [];
  const chats = accessibleChats({ bot, currentSession, sessions: list, groups });
  if (!chats.length) return '';
  const exclude =
    excludeFromIndex !== null &&
    excludeFromIndex !== undefined &&
    Number.isFinite(Number(excludeFromIndex))
      ? Number(excludeFromIndex)
      : null;
  const hits = [];
  for (const chat of chats) {
    const isCurrent = chat.session.id === currentSession?.id;
    const cutoff =
      isCurrent ? (recallIntent && exclude !== null ? exclude : firstVisibleIndex) : null;
    for (const msg of chatMessages(chat.session)) {
      if (isCurrent && cutoff !== null && msg.index >= cutoff) continue;
      const mt = matchMessage(msg.text, terms, phrase);
      if (!mt.distinct) continue;
      // A passing mention ("write a poem about the sea") should not pull in
      // old chats unless the message clearly refers back to earlier talk.
      if (!recallIntent && !(mt.distinct >= 2 && mt.matched.some((t) => t.length >= 5))) continue;
      hits.push({ chat, msg, score: mt.score, focus: mt.focus });
    }
  }
  if (!hits.length) return '';
  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ta = Date.parse(a.msg.at) || 0;
    const tb = Date.parse(b.msg.at) || 0;
    if (tb !== ta) return tb - ta;
    return b.msg.index - a.msg.index;
  });
  return hits
    .slice(0, maxHits)
    .map((h) => {
      const when = formatWhen(h.msg.at);
      return `- ${when ? `${when} · ` : ''}${h.msg.speaker} in chat "${h.chat.title}" (session_id ${h.chat.session.id}, message #${h.msg.index}): ${makeSnippet(h.msg.text, 380, h.focus)}`;
    })
    .join('\n');
}
