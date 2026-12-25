import crypto from 'node:crypto';

/**
 * Discord access for Nova Cloud.
 *
 * Linking flow:
 *   1. The desktop app asks the gateway for a one-time code
 *      (POST /v1/discord/link with its X-Noru-Device header).
 *   2. The user opens Discord and runs `/connect code:XXXX-XXXX` so the Nova
 *      bot can tie their Discord account to the app/device.
 *   3. The Discord server owner runs `/whitelist @user` in the server. The bot
 *      verifies the caller is the guild owner before calling the gateway.
 *   4. Once the linked Discord account is whitelisted, the gateway treats that
 *      device as a paid plan: Nova Plus Pro by default, or Nova Business when the
 *      owner passes `plan:business` (or the admin API assigns it).
 *
 * This file has two parts:
 *   - createDiscordLinker(): pure data helpers + bot handlers (easy to test)
 *   - startDiscordBot(): zero-dependency Discord Gateway/WebSocket client using
 *     Node's built-in WebSocket (Node 22+) and fetch.
 */

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function normalizeLinkCode(raw) {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatLinkCode(normalized) {
  const s = normalizeLinkCode(normalized);
  return s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
}

function genCode() {
  const bytes = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return formatLinkCode(s);
}

export function ensureDiscordShape(data) {
  data.discord ??= {};
  data.discord.users ??= {};
  data.discord.devices ??= {};
  data.discord.codes ??= {};
  return data.discord;
}

/* ------------------------------------------------------------------ */
/* Levels + welcome                                                    */
/* ------------------------------------------------------------------ */

export const XP_MIN = 15;
export const XP_MAX = 25;
export const XP_COOLDOWN_MS = 60_000;
export const MAX_LEVEL = 100;

/** Fun role ladder. Roles are created lazily in each guild as members level up. */
export const LEVEL_ROLES = Object.freeze([
  { level: 1, name: 'Fresh Sprout', emoji: '🌱', color: 0x7bd88f },
  { level: 3, name: 'Curious Cub', emoji: '🐾', color: 0xf5b971 },
  { level: 5, name: 'Token Goblin', emoji: '👺', color: 0xb48ef7 },
  { level: 8, name: 'Context Cowboy', emoji: '🤠', color: 0xf2c14e },
  { level: 12, name: 'Latency Ninja', emoji: '🥷', color: 0x5ad1e6 },
  { level: 16, name: 'GPU Gremlin', emoji: '👾', color: 0xff7ac8 },
  { level: 20, name: 'Nova Knight', emoji: '⚔️', color: 0x8b5cf6 },
  { level: 25, name: 'Cosmic Brain', emoji: '🧠', color: 0x7c5cff },
  { level: 30, name: 'Galaxy Overlord', emoji: '🌌', color: 0x4f46e5 },
  { level: 40, name: 'Singularity', emoji: '🕳️', color: 0x334155 },
  { level: 50, name: 'Mythic', emoji: '🔥', color: 0xf43f5e },
  { level: 75, name: 'Ascended', emoji: '✨', color: 0xfacc15 },
  { level: 100, name: 'Nova Legend', emoji: '🏆', color: 0xffffff },
]);

/** Total XP required to reach a level. Level 1 = 100 XP, 2 = 300, 3 = 600 … */
export function xpForLevel(level) {
  const l = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(level) || 0)));
  return 50 * l * (l + 1);
}

export function levelForXp(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 0;
  while (level < MAX_LEVEL && total >= xpForLevel(level + 1)) level += 1;
  return level;
}

export function roleForLevel(level) {
  const l = Math.max(0, Math.floor(Number(level) || 0));
  let found = null;
  for (const role of LEVEL_ROLES) {
    if (role.level <= l) found = role;
    else break;
  }
  return found;
}

export function nextRoleForLevel(level) {
  const l = Math.max(0, Math.floor(Number(level) || 0));
  return LEVEL_ROLES.find((role) => role.level > l) || null;
}

export function levelTitle(level) {
  const l = Math.max(0, Math.floor(Number(level) || 0));
  const role = roleForLevel(l);
  return role ? `Level ${l} · ${role.emoji} ${role.name}` : `Level ${l}`;
}

export function levelProgress(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0));
  const level = levelForXp(total);
  const base = xpForLevel(level);
  const maxed = level >= MAX_LEVEL;
  const nextXp = maxed ? base : xpForLevel(level + 1);
  const span = maxed ? 1 : Math.max(1, nextXp - base);
  const into = maxed ? 0 : Math.max(0, total - base);
  return {
    xp: total,
    level,
    into,
    needed: span,
    nextXp,
    percent: maxed ? 100 : Math.min(100, Math.round((into / span) * 100)),
    maxed,
  };
}

export function ensureLevelsShape(data) {
  data.levels ??= {};
  data.levels.guilds ??= {};
  for (const [key, raw] of Object.entries(data.levels.guilds)) {
    if (!raw || typeof raw !== 'object') {
      delete data.levels.guilds[key];
      continue;
    }
    raw.id = String(raw.id || key);
    raw.name = raw.name ? String(raw.name).slice(0, 100) : null;
    raw.users ??= {};
    raw.roles ??= {};
    raw.welcomeChannelId = raw.welcomeChannelId ? String(raw.welcomeChannelId) : null;
    raw.memberCount = Math.max(0, Math.floor(Number(raw.memberCount) || 0));
    raw.welcomeCount = Math.max(0, Math.floor(Number(raw.welcomeCount) || 0));
    for (const [uid, user] of Object.entries(raw.users)) {
      if (!user || typeof user !== 'object' || !/^\d{5,25}$/.test(String(user.id || uid))) {
        delete raw.users[uid];
        continue;
      }
      user.id = String(user.id || uid);
      user.username = user.username ? String(user.username).slice(0, 100) : null;
      user.globalName = user.globalName ? String(user.globalName).slice(0, 100) : null;
      user.xp = Math.max(0, Math.floor(Number(user.xp) || 0));
      user.level = levelForXp(user.xp);
      user.messages = Math.max(0, Math.floor(Number(user.messages) || 0));
      user.lastXpAt = Math.max(0, Number(user.lastXpAt) || 0);
      user.lastLevelUpAt = Math.max(0, Number(user.lastLevelUpAt) || 0);
      user.roles = Array.isArray(user.roles) ? user.roles.map(String).filter(Boolean).slice(0, 50) : [];
    }
    for (const [level, roleId] of Object.entries(raw.roles)) {
      const n = Number(level);
      if (!Number.isFinite(n) || n < 1 || n > MAX_LEVEL || !roleId) delete raw.roles[level];
      else raw.roles[n] = String(roleId);
    }
  }
  return data.levels;
}

function publicUser(user) {
  if (!user) {
    return {
      linked: false,
      id: null,
      username: null,
      globalName: null,
      displayName: null,
      whitelisted: false,
      whitelistedAt: null,
      whitelistedBy: null,
      linkedAt: null,
      plan: null,
    };
  }
  return {
    linked: true,
    id: user.id,
    username: user.username || null,
    globalName: user.globalName || null,
    displayName: user.globalName || user.username || user.id,
    whitelisted: !!user.whitelisted,
    whitelistedAt: user.whitelistedAt || null,
    whitelistedBy: user.whitelistedBy || null,
    linkedAt: user.linkedAt || null,
    plan: user.plan === 'business' ? 'business' : 'plus',
  };
}

function normalizePlan(plan) {
  return plan === 'business' ? 'business' : 'plus';
}

/**
 * Create the Discord linking/whitelisting service over a plain data object.
 * Callers pass the gateway's `data` object, `save()` and `getBotInfo()`.
 */
export function createDiscordLinker({
  data,
  save = () => {},
  getBotInfo = () => ({}),
  isOwner = () => false,
  now = () => Date.now(),
  random = Math.random,
  linkTtlMs = 10 * 60_000,
} = {}) {
  const store = () => {
    const d = ensureDiscordShape(data);
    ensureLevelsShape(data);
    return d;
  };

  /* ---- levels + welcome ------------------------------------------- */

  function levelGuild(guildId = null) {
    const levels = ensureLevelsShape(data);
    const id = String(guildId || 'global');
    const guild = levels.guilds[id] ?? (levels.guilds[id] = {
      id,
      name: null,
      users: {},
      roles: {},
      welcomeChannelId: null,
      memberCount: 0,
      welcomeCount: 0,
    });
    guild.users ??= {};
    guild.roles ??= {};
    return guild;
  }

  function levelUser(guild, discordId, info = {}) {
    const id = String(discordId ?? '').trim();
    if (!/^\d{5,25}$/.test(id)) return null;
    const user = guild.users[id] ?? (guild.users[id] = {
      id,
      username: null,
      globalName: null,
      xp: 0,
      level: 0,
      messages: 0,
      lastXpAt: 0,
      lastLevelUpAt: 0,
      roles: [],
    });
    if (info.username) user.username = String(info.username).slice(0, 100);
    if (info.globalName) user.globalName = String(info.globalName).slice(0, 100);
    return user;
  }

  function sortedLevelUsers(guild) {
    return Object.values(guild.users)
      .filter((u) => u.xp > 0 || u.messages > 0)
      .sort((a, b) => b.xp - a.xp || b.messages - a.messages || String(a.id).localeCompare(String(b.id)));
  }

  function rankFor({ discordId, guildId = null } = {}) {
    const guild = levelGuild(guildId);
    const id = String(discordId ?? '').trim();
    const user = guild.users[id] || null;
    const progress = levelProgress(user?.xp || 0);
    const sorted = sortedLevelUsers(guild);
    const position = user ? sorted.findIndex((u) => u.id === id) + 1 : 0;
    return {
      ok: true,
      id,
      guildId: guild.id,
      name: user ? user.globalName || user.username || id : null,
      username: user?.username || null,
      xp: progress.xp,
      level: progress.level,
      messages: user?.messages || 0,
      into: progress.into,
      needed: progress.needed,
      percent: progress.percent,
      maxed: progress.maxed,
      role: roleForLevel(progress.level),
      nextRole: nextRoleForLevel(progress.level),
      rank: position || null,
      totalUsers: sorted.length,
    };
  }

  function leaderboardFor({ guildId = null, limit = 10 } = {}) {
    const guild = levelGuild(guildId);
    const count = Math.max(1, Math.min(25, Math.floor(Number(limit) || 10)));
    const all = sortedLevelUsers(guild);
    return {
      ok: true,
      guildId: guild.id,
      total: all.length,
      users: all.slice(0, count).map((u, index) => {
        const level = levelForXp(u.xp);
        return {
          rank: index + 1,
          id: u.id,
          name: u.globalName || u.username || u.id,
          username: u.username || null,
          xp: u.xp,
          level,
          messages: u.messages || 0,
          role: roleForLevel(level),
        };
      }),
    };
  }

  function recordMessage({
    discordId,
    username = null,
    globalName = null,
    guildId = null,
    channelId = null,
    at = now(),
    random: roll = random,
  } = {}) {
    const guild = levelGuild(guildId);
    const user = levelUser(guild, discordId, { username, globalName });
    if (!user) return { ok: false, error: 'A valid Discord user id is required.' };
    const previousLevel = levelForXp(user.xp);
    const stamp = Number(at) || now();
    const elapsed = stamp - (Number(user.lastXpAt) || 0);
    user.messages = (Number(user.messages) || 0) + 1;
    let gained = 0;
    let cooldown = false;
    let cooldownRemainingMs = 0;
    if (elapsed >= XP_COOLDOWN_MS) {
      const value = typeof roll === 'function' ? roll() : Math.random();
      const clamped = Math.max(0, Math.min(0.999999, Number(value) || 0));
      gained = XP_MIN + Math.floor(clamped * (XP_MAX - XP_MIN + 1));
      user.xp = Math.max(0, Number(user.xp) || 0) + gained;
      user.lastXpAt = stamp;
    } else {
      cooldown = true;
      cooldownRemainingMs = Math.max(0, XP_COOLDOWN_MS - elapsed);
    }
    user.level = levelForXp(user.xp);
    const leveledUp = user.level > previousLevel;
    if (leveledUp) user.lastLevelUpAt = stamp;
    save();
    const progress = levelProgress(user.xp);
    return {
      ok: true,
      id: user.id,
      guildId: guild.id,
      channelId: channelId ? String(channelId) : null,
      xp: user.xp,
      gained,
      level: user.level,
      previousLevel,
      leveledUp,
      messages: user.messages,
      cooldown,
      cooldownRemainingMs,
      into: progress.into,
      needed: progress.needed,
      percent: progress.percent,
      role: roleForLevel(user.level),
      nextRole: nextRoleForLevel(user.level),
    };
  }

  function rememberGuild({ guildId = null, name = null, memberCount = null } = {}) {
    const guild = levelGuild(guildId);
    let changed = false;
    if (name && guild.name !== String(name).slice(0, 100)) {
      guild.name = String(name).slice(0, 100);
      changed = true;
    }
    const count = Math.max(0, Math.floor(Number(memberCount) || 0));
    if (count && guild.memberCount !== count) {
      guild.memberCount = count;
      changed = true;
    }
    if (changed) save();
    return { ok: true, guildId: guild.id, name: guild.name, memberCount: guild.memberCount };
  }

  function setWelcomeChannel({ guildId = null, channelId = null, byId = null } = {}) {
    const guild = levelGuild(guildId);
    if (channelId === null || channelId === undefined || channelId === '' || channelId === false) {
      guild.welcomeChannelId = null;
      guild.welcomeChannelSetAt = new Date(now()).toISOString();
      guild.welcomeChannelSetBy = byId ? String(byId).slice(0, 100) : null;
      save();
      return { ok: true, disabled: true, channelId: null };
    }
    const id = String(channelId).trim();
    if (!/^\d{5,25}$/.test(id)) return { ok: false, error: 'A valid Discord channel is required.' };
    guild.welcomeChannelId = id;
    guild.welcomeChannelSetAt = new Date(now()).toISOString();
    guild.welcomeChannelSetBy = byId ? String(byId).slice(0, 100) : null;
    save();
    return { ok: true, disabled: false, channelId: id };
  }

  function welcomeChannelFor({ guildId = null } = {}) {
    return levelGuild(guildId).welcomeChannelId || null;
  }

  function roleIdFor({ guildId = null, level = 0 } = {}) {
    const guild = levelGuild(guildId);
    const n = Math.floor(Number(level) || 0);
    return guild.roles[n] || null;
  }

  function setRoleId({ guildId = null, level = 0, roleId = null } = {}) {
    const guild = levelGuild(guildId);
    const n = Math.floor(Number(level) || 0);
    if (n < 1 || n > MAX_LEVEL) return { ok: false, error: 'A valid level is required.' };
    const id = String(roleId ?? '').trim();
    if (!id) {
      delete guild.roles[n];
    } else {
      guild.roles[n] = id;
    }
    save();
    return { ok: true, level: n, roleId: id || null };
  }

  function welcomeForMember({
    guildId = null,
    guildName = null,
    member = null,
    memberCount = null,
    channelId = null,
  } = {}) {
    const guild = levelGuild(guildId);
    const user = member?.user || member || {};
    const id = String(user.id ?? '').trim();
    if (!/^\d{5,25}$/.test(id)) return { ok: false, error: 'A valid Discord member is required.' };
    if (guildName) guild.name = String(guildName).slice(0, 100);
    const count = Math.max(0, Math.floor(Number(memberCount) || guild.memberCount || 0));
    if (count) guild.memberCount = count;
    guild.welcomeCount = (Number(guild.welcomeCount) || 0) + 1;
    const mention = `<@${id}>`;
    const name = user.global_name || user.username || 'friend';
    const avatar = user.avatar
      ? `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.${String(user.avatar).startsWith('a_') ? 'gif' : 'png'}?size=128`
      : null;
    const serverName = guild.name || guildName || 'the server';
    const payload = {
      content: `Welcome to **${serverName}**, ${mention}! 👋`,
      allowed_mentions: { parse: ['users'] },
      embeds: [
        {
          title: `Welcome to ${serverName}!`,
          description: `Hey ${name}, we're glad you're here. You're member **#${count || '—'}**.\n\nTake a look around, introduce yourself, and make yourself at home.`,
          color: 0x8b5cf6,
          fields: [
            {
              name: '👋 Say hi',
              value: 'Drop a message in chat — every message earns XP toward fun level roles.',
              inline: true,
            },
            {
              name: '🎭 Level up',
              value: 'Use `/rank` to see your level and `/levels` to preview the ladder.',
              inline: true,
            },
            {
              name: '🤖 Meet Nova',
              value: 'Run `/connect` to link Discord to your Nova app and unlock paid plans.',
              inline: true,
            },
          ],
          ...(avatar ? { thumbnail: { url: avatar } } : {}),
          footer: { text: `${serverName} • Nova` },
          timestamp: new Date(now()).toISOString(),
        },
      ],
    };
    save();
    return {
      ok: true,
      guildId: guild.id,
      channelId: channelId ? String(channelId) : guild.welcomeChannelId || null,
      payload,
    };
  }

  function levelOverview({ guildId = null } = {}) {
    const guild = levelGuild(guildId);
    const users = Object.values(guild.users);
    return {
      guildId: guild.id,
      name: guild.name,
      memberCount: guild.memberCount,
      welcomeChannelId: guild.welcomeChannelId,
      welcomeCount: guild.welcomeCount,
      users: users.length,
      active: users.filter((u) => u.xp > 0 || u.messages > 0).length,
      top: leaderboardFor({ guildId, limit: 10 }).users,
      roles: LEVEL_ROLES,
    };
  }

  function levelStats() {
    const levels = ensureLevelsShape(data);
    const guilds = Object.values(levels.guilds);
    let users = 0;
    let xp = 0;
    for (const guild of guilds) {
      const list = Object.values(guild.users);
      users += list.length;
      xp += list.reduce((sum, u) => sum + (Number(u.xp) || 0), 0);
    }
    return { guilds: guilds.length, users, xp };
  }

  /**
   * Persist the Discord server owner as the gateway owner when they use an
   * owner-only slash command. `NORU_OWNER_DISCORD_ID` on the gateway always
   * wins over this stored value.
   */
  function setOwner({ discordId, username = null, by = 'discord', source = 'discord-owner' } = {}) {
    const id = String(discordId ?? '').trim();
    if (!/^\d{5,25}$/.test(id)) return { ok: false, error: 'A valid Discord user id is required.' };
    data.owner ??= {};
    const user = data?.discord?.users?.[id];
    data.owner.discordId = id;
    data.owner.username = username
      ? String(username).slice(0, 100)
      : user?.globalName || user?.username || data.owner.username || null;
    data.owner.setAt = new Date(now()).toISOString();
    data.owner.setBy = String(by ?? 'discord').slice(0, 100);
    data.owner.source = String(source ?? 'discord-owner').slice(0, 40);
    save();
    return { ok: true, owner: { ...data.owner } };
  }

  function pruneCodes() {
    const d = store();
    const t = now();
    for (const [key, rec] of Object.entries(d.codes)) {
      const expires = Date.parse(rec.expiresAt || '') || 0;
      const used = rec.usedAt ? Date.parse(rec.usedAt) || t : 0;
      if ((!rec.usedAt && expires + 86_400_000 < t) || (rec.usedAt && used + 86_400_000 < t)) {
        delete d.codes[key];
      }
    }
  }

  function userForDevice(deviceId) {
    const device = String(deviceId ?? '').trim();
    if (!device) return null;
    const d = store();
    const id = d.devices[device];
    return id ? d.users[id] || null : null;
  }

  function publicStateForDevice(deviceId) {
    return { ...publicUser(userForDevice(deviceId)), bot: getBotInfo() };
  }

  function startLink(deviceId) {
    const device = String(deviceId ?? '').trim();
    if (!device) {
      throw Object.assign(new Error('Missing device id.'), { status: 400, code: 'no_device' });
    }
    const d = store();
    pruneCodes();
    // One active code per device: drop earlier unused codes for it.
    for (const [key, rec] of Object.entries(d.codes)) {
      if (!rec.usedAt && rec.deviceId === device) delete d.codes[key];
    }
    let code;
    do {
      code = genCode();
    } while (d.codes[normalizeLinkCode(code)]);
    const createdAt = new Date(now()).toISOString();
    const expiresAt = new Date(now() + linkTtlMs).toISOString();
    const rec = {
      code,
      deviceId: device,
      createdAt,
      expiresAt,
      usedAt: null,
      usedBy: null,
      guildId: null,
    };
    d.codes[normalizeLinkCode(code)] = rec;
    save();
    return {
      code,
      expiresAt,
      expiresInSeconds: Math.round(linkTtlMs / 1000),
      bot: getBotInfo(),
      discord: publicStateForDevice(device),
    };
  }

  function connect({ code, discordUser, guildId = null } = {}) {
    const d = store();
    pruneCodes();
    const norm = normalizeLinkCode(code);
    const rec = d.codes[norm];
    if (!rec) {
      return { ok: false, error: 'That code is not valid. Open Nova → Plan & access and generate a fresh code.' };
    }
    if (rec.usedAt) {
      return { ok: false, error: 'That code has already been used. Generate a new code in Nova → Plan & access.' };
    }
    if ((Date.parse(rec.expiresAt || '') || 0) <= now()) {
      return { ok: false, error: 'That code has expired. Generate a new code in Nova → Plan & access.' };
    }
    const id = String(discordUser?.id ?? '').trim();
    if (!/^\d{5,25}$/.test(id)) {
      return { ok: false, error: 'Discord did not provide a valid user id.' };
    }
    const previousId = d.devices[rec.deviceId];
    if (previousId && previousId !== id) {
      const prev = d.users[previousId];
      if (prev?.devices) prev.devices = prev.devices.filter((v) => v !== rec.deviceId);
    }
    const at = new Date(now()).toISOString();
    const user =
      d.users[id] ??
      (d.users[id] = {
        id,
        username: null,
        globalName: null,
        createdAt: at,
        linkedAt: at,
        whitelisted: false,
        whitelistedAt: null,
        whitelistedBy: null,
        whitelistedById: null,
        devices: [],
      });
    const username = String(discordUser?.username ?? '').trim().slice(0, 100);
    const globalName = String(discordUser?.globalName ?? '').trim().slice(0, 100);
    if (username) user.username = username;
    if (globalName) user.globalName = globalName;
    user.linkedAt = at;
    if (!Array.isArray(user.devices)) user.devices = [];
    if (!user.devices.includes(rec.deviceId)) user.devices.push(rec.deviceId);
    d.devices[rec.deviceId] = id;
    rec.usedAt = at;
    rec.usedBy = id;
    rec.guildId = guildId || null;
    save();
    return {
      ok: true,
      alreadyLinked: previousId === id,
      whitelisted: !!user.whitelisted,
      discord: publicUser(user),
    };
  }

  function unlinkDevice(deviceId) {
    const device = String(deviceId ?? '').trim();
    const d = store();
    const id = d.devices[device];
    if (id) {
      delete d.devices[device];
      const user = d.users[id];
      if (user?.devices) user.devices = user.devices.filter((v) => v !== device);
      save();
    }
    return { ok: true, discord: publicStateForDevice(device) };
  }

  function setWhitelisted({
    targetId,
    targetName = null,
    whitelist = true,
    plan = undefined,
    byId = '',
    byName = '',
    guildId = null,
  } = {}) {
    const d = store();
    const id = String(targetId ?? '').trim();
    if (!/^\d{5,25}$/.test(id)) {
      return { ok: false, error: 'A valid Discord user is required.' };
    }
    const at = new Date(now()).toISOString();
    const user =
      d.users[id] ??
      (d.users[id] = {
        id,
        username: null,
        globalName: null,
        createdAt: at,
        linkedAt: null,
        whitelisted: false,
        whitelistedAt: null,
        whitelistedBy: null,
        whitelistedById: null,
        devices: [],
      });
    if (targetName && !user.username) user.username = String(targetName).slice(0, 100);
    if (!Array.isArray(user.devices)) user.devices = [];
    if (whitelist) {
      const nextPlan = normalizePlan(plan ?? user.plan ?? 'plus');
      const already = !!user.whitelisted && normalizePlan(user.plan) === nextPlan;
      user.whitelisted = true;
      user.plan = nextPlan;
      if (!user.whitelistedAt) {
        user.whitelistedAt = at;
        user.whitelistedBy = byName || byId || 'owner';
        user.whitelistedById = byId || null;
        user.whitelistedGuildId = guildId || null;
      }
      save();
      return {
        ok: true,
        already,
        whitelisted: true,
        plan: nextPlan,
        discord: publicUser(user),
        linkedDevices: user.devices.length,
      };
    }
    const wasWhitelisted = !!user.whitelisted;
    user.whitelisted = false;
    user.whitelistedAt = null;
    user.whitelistedBy = null;
    user.whitelistedById = null;
    user.unwhitelistedAt = at;
    user.unwhitelistedBy = byName || byId || 'owner';
    save();
    return {
      ok: true,
      already: !wasWhitelisted,
      whitelisted: false,
      discord: publicUser(user),
      linkedDevices: user.devices.length,
    };
  }

  function statusForDiscordUser(discordId, { guildId = null } = {}) {
    const d = store();
    const id = String(discordId ?? '').trim();
    const user = d.users[id] || null;
    const owner = Boolean(isOwner(id));
    return {
      ...publicUser(user),
      linkedDevices: Array.isArray(user?.devices) ? user.devices.length : 0,
      isOwner: owner,
      unlimited: owner,
      level: guildId ? rankFor({ discordId: id, guildId }) : null,
    };
  }

  function listUsers() {
    const d = store();
    return Object.values(d.users).map((u) => ({
      ...publicUser(u),
      linkedDevices: Array.isArray(u.devices) ? u.devices.length : 0,
      isOwner: Boolean(isOwner(u.id)),
      unlimited: Boolean(isOwner(u.id)),
    }));
  }

  const botHandlers = {
    connect: async (payload) => connect(payload),
    whitelist: async (payload) =>
      setWhitelisted({
        targetId: payload?.targetId,
        targetName: payload?.targetName ?? null,
        whitelist: payload?.whitelist !== false,
        plan: payload?.plan,
        byId: payload?.byId,
        byName: payload?.byName,
        guildId: payload?.guildId ?? null,
      }),
    setOwner: async (payload) => setOwner(payload),
    status: async ({ discordId, guildId = null } = {}) => statusForDiscordUser(discordId, { guildId }),
    messageXp: async (payload) => recordMessage(payload),
    rank: async (payload) => rankFor(payload),
    leaderboard: async (payload) => leaderboardFor(payload),
    levels: async () => ({
      ok: true,
      roles: LEVEL_ROLES,
      xpMin: XP_MIN,
      xpMax: XP_MAX,
      cooldownMs: XP_COOLDOWN_MS,
    }),
    welcomeChannel: async (payload) => {
      if (payload?.channelId === undefined && payload?.disable !== true) {
        return { ok: true, channelId: welcomeChannelFor(payload) };
      }
      return setWelcomeChannel({
        guildId: payload?.guildId,
        channelId: payload?.disable === true ? null : payload?.channelId,
        byId: payload?.byId,
      });
    },
    welcomeMessage: async (payload) => welcomeForMember(payload),
    rememberGuild: async (payload) => rememberGuild(payload),
    roleId: async (payload) => ({ ok: true, roleId: roleIdFor(payload) }),
    setRoleId: async (payload) => setRoleId(payload),
    levelOverview: async (payload) => levelOverview(payload),
  };

  return {
    startLink,
    connect,
    unlinkDevice,
    setWhitelisted,
    setOwner,
    userForDevice,
    publicStateForDevice,
    statusForDiscordUser,
    listUsers,
    rankFor,
    leaderboardFor,
    recordMessage,
    welcomeForMember,
    setWelcomeChannel,
    welcomeChannelFor,
    levelOverview,
    levelStats,
    botHandlers,
  };
}

/* ------------------------------------------------------------------ */
/* Discord slash commands                                              */
/* ------------------------------------------------------------------ */

export const DISCORD_COMMANDS = [
  {
    name: 'connect',
    description: 'Link Discord to unlock Nova Plus Pro ($5/month) on your Nova app',
    options: [
      {
        type: 3,
        name: 'code',
        description: 'One-time code from Nova → Plan & access (e.g. ABCD-EFGH)',
        required: true,
      },
    ],
  },
  {
    name: 'status',
    description: 'See your Nova plan and level',
  },
  {
    name: 'rank',
    description: 'Show your Nova level, XP, and server rank',
    options: [
      {
        type: 6,
        name: 'user',
        description: 'Check another member (default: you)',
        required: false,
      },
    ],
  },
  {
    name: 'leaderboard',
    description: 'See the top Nova members in this server',
  },
  {
    name: 'levels',
    description: 'Preview the fun level roles you can earn',
  },
  {
    name: 'whitelist',
    description: 'Give a member Nova Plus Pro ($5/month) or Nova Business ($10/month) (server owner only)',
    options: [
      {
        type: 6,
        name: 'user',
        description: 'The Discord user to approve',
        required: true,
      },
      {
        type: 3,
        name: 'plan',
        description: 'Which paid plan to activate (default: Nova Plus Pro)',
        required: false,
        choices: [
          { name: 'Nova Plus Pro — $5/month (500K hosted tokens/day)', value: 'plus' },
          { name: 'Nova Business — $10/month (1M hosted tokens/day)', value: 'business' },
        ],
      },
    ],
  },
  {
    name: 'unwhitelist',
    description: 'Return a member to the free plan (server owner only)',
    options: [
      {
        type: 6,
        name: 'user',
        description: 'The Discord user to return to the free plan',
        required: true,
      },
    ],
  },
  {
    name: 'welcome',
    description: 'Choose where new-member welcome messages post (server owner only)',
    options: [
      {
        type: 7,
        name: 'channel',
        description: 'Channel for welcome messages (default: this channel)',
        required: false,
        channel_types: [0, 5],
      },
      {
        type: 5,
        name: 'disable',
        description: 'Turn welcome messages off',
        required: false,
      },
    ],
  },
  {
    name: 'help',
    description: 'How Nova plans, linking, levels, and commands work',
  },
];

function getOption(interaction, name) {
  const options = interaction?.data?.options;
  if (!Array.isArray(options)) return undefined;
  return options.find((o) => o.name === name)?.value;
}

function ephemeral(content) {
  return { content, flags: 64, allowed_mentions: { parse: [] } };
}

function publicMessage(content) {
  return { content, allowed_mentions: { parse: [] } };
}

function mentionOf(userId) {
  return `<@${userId}>`;
}

function progressBar(percent) {
  const filled = Math.max(0, Math.min(10, Math.round((Number(percent) || 0) / 10)));
  return `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}`;
}

/**
 * Turn a Discord INTERACTION_CREATE payload into a response object
 * ({ content, flags }) without making any network calls. The caller posts it
 * back to Discord's interaction callback endpoint.
 */
export async function processInteraction(interaction, { handlers, guildOwnerOf } = {}) {
  if (!interaction || interaction.type !== 2 || !interaction.data) return null;
  const command = interaction.data.name;
  const actor = interaction.member?.user || interaction.user || null;
  if (!actor) return ephemeral('Could not read your Discord account.');

  if (command === 'connect') {
    const code = getOption(interaction, 'code');
    if (!code) {
      return ephemeral(
        'Usage: `/connect code:ABCD-EFGH` — open Nova → Plan & access to get a one-time code. Linking unlocks **Nova Plus Pro** ($5/month) or **Nova Business** ($10/month).',
      );
    }
    const r = await handlers.connect({
      code: String(code),
      discordUser: {
        id: actor.id,
        username: actor.username || null,
        globalName: actor.global_name || null,
      },
      guildId: interaction.guild_id || null,
    });
    if (!r?.ok) return ephemeral(`❌ ${r?.error || 'Could not connect that code.'}`);
    const who = r.discord?.username ? `@${r.discord.username}` : mentionOf(actor.id);
    if (r.whitelisted) {
      const planName =
        r.discord?.plan === 'business' ? '**Nova Business** ($10/month, 1M hosted tokens/day)' : '**Nova Plus Pro** ($5/month, 500K hosted tokens/day)';
      return ephemeral(`✅ **Connected!** ${who} is linked to Nova. Your ${planName} plan is active on linked devices.`);
    }
    return ephemeral(
      `✅ **Connected!** ${who} is now linked to Nova.\n\nNext step: ask the Discord server owner to run \`/whitelist @${actor.username || 'you'}\` to activate **Nova Plus Pro** ($5/month) or **Nova Business** ($10/month) on your device. The free plan (50,000 hosted tokens/day) works without Discord — linking is only for paid plans.`,
    );
  }

  if (command === 'status') {
    const r = await handlers.status({ discordId: String(actor.id), guildId: interaction.guild_id || null });
    const unlimited = r?.unlimited === true;
    const lines = [`**Discord account:** ${mentionOf(actor.id)}`];
    if (unlimited) {
      lines.push('**Hosted tokens:** ∞ unlimited (Nova owner account — no daily cap, never expires)');
    } else {
      const planName = r?.plan === 'business' ? 'Nova Business ($10/month)' : 'Nova Plus Pro ($5/month)';
      lines.push(
        r?.whitelisted ? `**${planName}:** whitelisted ✅` : '**Nova Plus Pro ($5/month) / Nova Business ($10/month):** not whitelisted yet',
      );
    }
    if (r?.linkedDevices > 0) {
      lines.push(`**Nova app:** linked (${r.linkedDevices} device${r.linkedDevices === 1 ? '' : 's'})`);
    } else {
      lines.push(
        '**Nova app:** not linked — the free plan works without Discord. To activate a paid plan, open Nova → Plan & access → Connect Discord, then run `/connect code:…`',
      );
    }
    const lv = r?.level;
    if (lv?.xp > 0) {
      const role = lv.role ? ` · ${lv.role.emoji} ${lv.role.name}` : '';
      const next = lv.maxed
        ? 'MAX level'
        : `${Number(lv.into).toLocaleString('en-US')} / ${Number(lv.needed).toLocaleString('en-US')} XP to Level ${lv.level + 1}`;
      lines.push(
        `**Level:** ${lv.level}${role} — ${next}${lv.rank ? ` · server rank #${lv.rank} of ${lv.totalUsers}` : ''}`,
      );
    }
    if (!unlimited && !r?.whitelisted) {
      lines.push(
        r?.linkedDevices > 0
          ? 'Ask the Discord server owner to run `/whitelist @you` (add `plan:business` for Business) to activate a paid plan. Your free plan keeps working in the meantime.'
          : 'After connecting, ask the Discord server owner to whitelist you.',
      );
    }
    return ephemeral(lines.join('\n'));
  }

  if (command === 'rank') {
    if (typeof handlers.rank !== 'function') {
      return ephemeral('⚠️ Levels are not available on this gateway yet.');
    }
    const targetId = String(getOption(interaction, 'user') || actor.id);
    const target = interaction.data?.resolved?.users?.[targetId];
    const r = await handlers.rank({
      discordId: targetId,
      guildId: interaction.guild_id || null,
      username: target?.username || null,
      globalName: target?.global_name || null,
    });
    const name = r?.name || target?.global_name || target?.username || (targetId === String(actor.id) ? actor.global_name || actor.username : null) || 'This member';
    if (!r?.xp && !r?.messages) {
      return ephemeral(
        `**${name}** hasn't earned any XP yet. Chat in the server to start leveling — every message earns **15–25 XP** (1-minute cooldown).`,
      );
    }
    const roleLine = r.role ? ` · ${r.role.emoji} ${r.role.name}` : '';
    const lines = [
      `**${name} — Level ${r.level}${roleLine}**`,
      r.maxed
        ? `\`${progressBar(100)}\` **MAX LEVEL** · ${Number(r.xp).toLocaleString('en-US')} XP`
        : `\`${progressBar(r.percent)}\` **${Number(r.into).toLocaleString('en-US')} / ${Number(r.needed).toLocaleString('en-US')} XP** to Level ${r.level + 1}`,
      `**Messages:** ${Number(r.messages || 0).toLocaleString('en-US')}${r.rank ? ` · **Server rank:** #${r.rank} of ${r.totalUsers}` : ''}`,
    ];
    if (r.nextRole) {
      const toGo = Math.max(0, xpForLevel(r.nextRole.level) - (Number(r.xp) || 0));
      lines.push(
        `Next role: **Level ${r.nextRole.level} — ${r.nextRole.emoji} ${r.nextRole.name}** (${toGo.toLocaleString('en-US')} XP to go)`,
      );
    } else {
      lines.push('🏆 You have unlocked every level role. Legend status.');
    }
    return ephemeral(lines.join('\n'));
  }

  if (command === 'leaderboard') {
    if (typeof handlers.leaderboard !== 'function') {
      return ephemeral('⚠️ Levels are not available on this gateway yet.');
    }
    const r = await handlers.leaderboard({ guildId: interaction.guild_id || null, limit: 10 });
    if (!r?.users?.length) {
      return publicMessage('🏁 **Nova leaderboard**\n\nNo XP yet — say something in chat to start the board.');
    }
    const medals = ['🥇', '🥈', '🥉'];
    const lines = ['🏆 **Nova leaderboard — top members**', ''];
    for (const u of r.users) {
      const medal = medals[u.rank - 1] || `**#${u.rank}**`;
      const role = u.role ? ` · ${u.role.emoji} ${u.role.name}` : '';
      lines.push(
        `${medal} ${mentionOf(u.id)} — Level ${u.level}${role} · ${Number(u.xp).toLocaleString('en-US')} XP`,
      );
    }
    lines.push('', 'Earn **15–25 XP** per message (1-minute cooldown). Use `/rank` for your own card.');
    return publicMessage(lines.join('\n'));
  }

  if (command === 'levels') {
    const r =
      typeof handlers.levels === 'function'
        ? await handlers.levels()
        : { roles: LEVEL_ROLES, xpMin: XP_MIN, xpMax: XP_MAX };
    const lines = ['**Nova level roles**', ''];
    for (const role of r?.roles || LEVEL_ROLES) {
      lines.push(
        `${role.emoji} **Level ${role.level} — ${role.name}** · ${xpForLevel(role.level).toLocaleString('en-US')} XP`,
      );
    }
    lines.push(
      '',
      `Earn **${r?.xpMin ?? XP_MIN}–${r?.xpMax ?? XP_MAX} XP** per message (1-minute cooldown). Use \`/rank\` to see your progress.`,
    );
    return ephemeral(lines.join('\n'));
  }

  if (command === 'help') {
    return ephemeral(
      [
        '**Nova — quick guide**',
        '**Plans:** Free — 50,000 hosted tokens/day · **Nova Plus Pro** — $5/month, 500,000/day · **Nova Business** — $10/month, 1,000,000/day. Resets midnight UTC.',
        '**Link your app:** Nova → Plan & access → Connect Discord, then `/connect code:ABCD-EFGH`.',
        '**Everyone:** `/status`, `/rank`, `/leaderboard`, `/levels`.',
        '**Server owner:** `/whitelist`, `/unwhitelist`, `/welcome`.',
        '**Levels:** chat to earn 15–25 XP per message (1-minute cooldown) and unlock fun roles. Level-ups are announced in the bot-commands channel.',
      ].join('\n'),
    );
  }

  if (command === 'whitelist' || command === 'unwhitelist' || command === 'welcome') {
    if (!interaction.guild_id) {
      return ephemeral(`\`/${command}\` can only be used inside a Discord server.`);
    }
    let ownerId = null;
    try {
      ownerId = await guildOwnerOf(interaction.guild_id);
    } catch {
      ownerId = null;
    }
    if (!ownerId) {
      return ephemeral('Could not verify the Discord server owner. Try again in a moment.');
    }
    if (String(actor.id) !== String(ownerId)) {
      return ephemeral(`⛔ Only the Discord server owner can run \`/${command}\`.`);
    }
    // Remember the Discord server owner so their linked Nova app unlocks the
    // owner panel automatically (env NORU_OWNER_DISCORD_ID still wins).
    try {
      await handlers.setOwner?.({
        discordId: String(actor.id),
        username: actor.global_name || actor.username || null,
        by: `discord-owner:${command}`,
        source: 'discord-owner',
      });
    } catch {
      /* best-effort */
    }

    if (command === 'welcome') {
      if (typeof handlers.welcomeChannel !== 'function') {
        return ephemeral('⚠️ Welcome settings are not available on this gateway yet.');
      }
      const disable = getOption(interaction, 'disable') === true;
      const channelId = disable ? null : String(getOption(interaction, 'channel') || interaction.channel_id || '');
      if (!disable && !channelId) {
        return ephemeral('Usage: `/welcome channel:#welcome` — or run `/welcome` inside the channel you want to use.');
      }
      const r = await handlers.welcomeChannel({
        guildId: interaction.guild_id,
        channelId,
        disable,
        byId: String(actor.id),
      });
      if (!r?.ok) return ephemeral(`❌ ${r?.error || 'Could not update the welcome channel.'}`);
      if (r.disabled) {
        return ephemeral('✅ Welcome messages are off. Run `/welcome` in a channel to turn them back on.');
      }
      return ephemeral(
        `✅ Welcome messages will post in <#${r.channelId}>. New members get a friendly hello with their member number and a quick start guide.`,
      );
    }

    const isWhitelist = command === 'whitelist';
    const targetId = getOption(interaction, 'user');
    if (!targetId) return ephemeral(`Usage: \`/${command} user:@someone\``);
    const planOpt = getOption(interaction, 'plan');
    const plan = planOpt === 'business' ? 'business' : planOpt === 'plus' ? 'plus' : undefined;
    const target = interaction.data?.resolved?.users?.[targetId];
    const targetName = target?.global_name || target?.username || null;
    const r = await handlers.whitelist({
      targetId: String(targetId),
      targetName,
      whitelist: isWhitelist,
      ...(plan ? { plan } : {}),
      byId: String(actor.id),
      byName: actor.global_name || actor.username || String(actor.id),
      guildId: interaction.guild_id,
    });
    if (!r?.ok) return ephemeral(`❌ ${r?.error || 'Could not update the whitelist.'}`);
    const mention = mentionOf(targetId);
    if (isWhitelist) {
      const effectivePlan = r.plan === 'business' || plan === 'business' ? 'business' : 'plus';
      const label = effectivePlan === 'business' ? '**Nova Business** ($10/month)' : '**Nova Plus Pro** ($5/month)';
      if (r.already) return ephemeral(`✅ ${mention} is already whitelisted for ${label}.`);
      return ephemeral(
        `✅ ${mention} is now whitelisted for ${label}.${
          r.linkedDevices > 0
            ? ' Their linked Nova app will unlock automatically.'
            : ' They can link Nova with `/connect code:…` and will unlock automatically.'
        }`,
      );
    }
    if (r.already) return ephemeral(`${mention} was not whitelisted.`);
    return ephemeral(
      `✅ ${mention} is back on the **Free** plan (50,000 hosted tokens/day). Their linked Nova app updated automatically.`,
    );
  }

  return null;
}

/* ------------------------------------------------------------------ */
/* Zero-dependency Discord bot runtime                                  */
/* ------------------------------------------------------------------ */

function discordDisplayName(user) {
  if (!user) return 'unknown';
  return user.global_name || user.username || user.id || 'unknown';
}

/** Normalize a Discord channel name ("👋︱welcome" → "welcome"). */
export function channelKey(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Pick the best existing welcome channel, ignoring emoji/separator styling. */
export function findNamedWelcomeChannel(channels) {
  const text = (Array.isArray(channels) ? channels : []).filter(
    (ch) => ch && (ch.type === 0 || ch.type === 5 || ch.type === undefined),
  );
  const keyed = text.map((ch) => ({ ch, key: channelKey(ch.name) }));
  return (
    keyed.find((x) => x.key === 'welcome')?.ch ||
    keyed.find((x) => /^(say-hi|hello|hi|greetings|introductions?)$/.test(x.key))?.ch ||
    keyed.find((x) => /^welcome-(chat|messages?|room|center|area)$/.test(x.key))?.ch ||
    keyed.find((x) => /^(welcome-and-rules|welcome-rules)$/.test(x.key))?.ch ||
    null
  );
}

/** Pick the bot-commands channel where level-up announcements belong. */
export function findNamedLevelChannel(channels) {
  const text = (Array.isArray(channels) ? channels : []).filter(
    (ch) => ch && (ch.type === 0 || ch.type === 5 || ch.type === undefined),
  );
  const keyed = text.map((ch) => ({ ch, key: channelKey(ch.name) }));
  return (
    keyed.find((x) => /^(bot-commands?|botcommands?|commands?)$/.test(x.key))?.ch ||
    keyed.find((x) => /^(bot-spam|bots?|bot-testing)$/.test(x.key))?.ch ||
    null
  );
}

/** Intents: GUILDS + GUILD_MEMBERS + GUILD_MESSAGES + MESSAGE_CONTENT. */
export const DEFAULT_INTENTS = (1 << 0) | (1 << 1) | (1 << 9) | (1 << 15);
export const SAFE_INTENTS = (1 << 0) | (1 << 9);
const NO_CONTENT_INTENTS = (1 << 0) | (1 << 1) | (1 << 9);

/**
 * Connect to Discord's gateway as a bot, answer slash commands, award XP for
 * messages, announce level-ups, and welcome new members.
 * Uses Node's built-in WebSocket + fetch (Node 22+), so there are no deps.
 */
export function startDiscordBot({
  token,
  clientId,
  guildId = '',
  apiBase = 'https://discord.com/api/v10',
  gatewayUrl = '',
  handlers,
  WebSocketImpl = globalThis.WebSocket,
  logger = console,
  intents = DEFAULT_INTENTS,
  welcomeChannelId = '',
  levelChannelId = '',
  autoCreateWelcome = true,
  memberPollMs = 20_000,
} = {}) {
  const base = String(apiBase).replace(/\/+$/, '');
  const log = {
    info: (...args) => logger?.info?.(...args),
    warn: (...args) => logger?.warn?.(...args),
    error: (...args) => logger?.error?.(...args),
  };

  let stopped = false;
  let ws = null;
  let seq = null;
  let sessionId = null;
  let resumeUrl = '';
  let botUser = null;
  let ready = false;
  let heartbeatTimer = null;
  let awaitingAck = false;
  let reconnectTimer = null;
  let backoff = 1000;
  const requestedIntents = Number.isFinite(Number(intents)) ? Number(intents) : DEFAULT_INTENTS;
  const intentCandidates = [...new Set([requestedIntents, (1 << 0) | (1 << 1) | (1 << 9), SAFE_INTENTS, 1 << 0])];
  let intentIndex = 0;
  let activeIntents = intentCandidates[0];
  let intentFailureNotice = false;
  let memberPollTimer = null;
  let memberPollBusy = false;
  let memberPollNotice = false;
  let memberPollWarned = false;
  const knownMembers = new Map();
  const guilds = new Map();
  const roleCache = new Map();
  const roleCreateFailures = new Set();
  const roleAssignFailures = new Set();
  // Without an explicit DISCORD_GUILD_ID, register commands per guild as the
  // bot joins them — guild commands appear instantly (global ones can lag).
  const autoGuildCommands = !guildId;
  const registeredGuilds = new Set();

  async function api(method, path, body) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json',
        'User-Agent': 'DiscordBot (https://nova.app, 0.1)',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let detail = text.slice(0, 300);
      try {
        const j = JSON.parse(text);
        detail = j?.message || detail;
      } catch {
        /* keep raw */
      }
      throw new Error(`Discord API ${method} ${path} → ${res.status} ${detail}`);
    }
    if (res.status === 204) return null;
    return res.json().catch(() => null);
  }

  async function registerCommands(targetGuildId = guildId) {
    if (!clientId) {
      log.warn('discord bot: DISCORD_CLIENT_ID is missing — slash commands were not registered.');
      return;
    }
    if (!targetGuildId) {
      log.warn('discord bot: no guild id to register slash commands in.');
      return;
    }
    if (registeredGuilds.has(targetGuildId)) return;
    registeredGuilds.add(targetGuildId);
    try {
      await api('PUT', `/applications/${clientId}/guilds/${targetGuildId}/commands`, DISCORD_COMMANDS);
      log.info(`discord bot: slash commands registered in guild ${targetGuildId}`);
    } catch (err) {
      registeredGuilds.delete(targetGuildId);
      log.warn(`discord bot: could not register slash commands: ${err.message}`);
    }
  }

  async function fetchGatewayUrl() {
    if (gatewayUrl) return gatewayUrl;
    try {
      const info = await api('GET', '/gateway/bot');
      if (info?.url) return `${info.url}/?v=10&encoding=json`;
    } catch (err) {
      log.warn(`discord bot: could not fetch gateway url: ${err.message}`);
    }
    return 'wss://gateway.discord.gg/?v=10&encoding=json';
  }

  function clearHeartbeat() {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    awaitingAck = false;
  }

  function send(payload) {
    if (!ws || ws.readyState !== 1) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer) return;
    const delay = Math.min(backoff, 30_000);
    backoff = Math.min(backoff * 2, 30_000);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
    reconnectTimer.unref?.();
  }

  function cacheGuild(d, extra = {}) {
    if (!d?.id) return null;
    const prev = guilds.get(d.id) || {};
    const channels = Array.isArray(d.channels)
      ? d.channels.map((ch) => ({ id: ch.id, name: ch.name || '', type: ch.type, position: ch.position }))
      : Array.isArray(extra.channels)
        ? extra.channels.map((ch) => ({ id: ch.id, name: ch.name || '', type: ch.type, position: ch.position }))
        : prev.channels || [];
    const next = {
      ...prev,
      ...extra,
      id: d.id,
      owner_id: d.owner_id || extra.owner_id || prev.owner_id || null,
      name: d.name || extra.name || prev.name || '',
      member_count: Math.max(0, Math.floor(Number(d.member_count ?? extra.member_count ?? prev.member_count) || 0)),
      system_channel_id: d.system_channel_id || extra.system_channel_id || prev.system_channel_id || null,
      channels,
    };
    guilds.set(d.id, next);
    try {
      Promise.resolve(
        handlers?.rememberGuild?.({ guildId: d.id, name: next.name, memberCount: next.member_count }),
      ).catch(() => {});
    } catch {
      /* best-effort persistence */
    }
    return next;
  }

  async function ensureGuild(gid) {
    const cached = guilds.get(gid);
    if (cached?.name && Array.isArray(cached.channels) && cached.channels.length) return cached;
    try {
      const fetched = await api('GET', `/guilds/${gid}?with_counts=true`);
      let channels = cached?.channels || [];
      if (!channels.length) {
        try {
          channels = (await api('GET', `/guilds/${gid}/channels`)) || [];
        } catch {
          channels = [];
        }
      }
      return cacheGuild({ ...(cached || {}), ...(fetched || {}), id: gid, channels }, { channels }) || cached;
    } catch (err) {
      log.warn(`discord bot: could not read guild ${gid}: ${err.message}`);
      return cached || { id: gid, name: '', channels: [] };
    }
  }

  async function guildOwnerOf(gid) {
    const cached = guilds.get(gid);
    if (cached?.owner_id) return cached.owner_id;
    try {
      const fetched = await api('GET', `/guilds/${gid}`);
      if (fetched?.owner_id) {
        cacheGuild({ ...fetched, id: gid });
        return fetched.owner_id;
      }
    } catch (err) {
      log.warn(`discord bot: could not read guild ${gid}: ${err.message}`);
    }
    return null;
  }

  async function resolveWelcomeChannel(guild) {
    let configured = '';
    try {
      const stored = await handlers?.welcomeChannel?.({ guildId: guild.id });
      configured = stored?.channelId || '';
    } catch {
      configured = '';
    }
    if (!configured && welcomeChannelId) configured = String(welcomeChannelId);
    const channels = Array.isArray(guild.channels) ? guild.channels : [];
    const text = channels.filter((ch) => ch.type === 0 || ch.type === 5 || ch.type === undefined);
    if (configured) return configured;
    const named = findNamedWelcomeChannel(channels);
    if (named) return named.id;
    if (autoCreateWelcome) {
      try {
        const created = await api('POST', `/guilds/${guild.id}/channels`, {
          name: 'welcome',
          type: 0,
          topic: 'Say hi 👋 New members land here.',
        });
        if (created?.id) {
          guild.channels = [...channels, { id: created.id, name: created.name || 'welcome', type: created.type ?? 0 }];
          try {
            await handlers?.welcomeChannel?.({ guildId: guild.id, channelId: created.id, byId: 'nova-bot' });
          } catch {
            /* best-effort persistence */
          }
          log.info(`discord bot: created #welcome in guild ${guild.id}`);
          return created.id;
        }
      } catch (err) {
        log.warn(
          `discord bot: could not create #welcome in guild ${guild.id}: ${err.message} — run /welcome in a channel to choose one.`,
        );
      }
    }
    const general = text.find((ch) => /^(general|general-chat|general-discussion|chat|lounge)$/.test(channelKey(ch.name)));
    if (general) return general.id;
    if (guild.system_channel_id && text.some((ch) => ch.id === guild.system_channel_id)) return guild.system_channel_id;
    return text[0]?.id || '';
  }

  async function handleMemberAdd(d) {
    const gid = d?.guild_id;
    const user = d?.user;
    if (!gid || !user || user.bot) return;
    if (typeof handlers?.welcomeMessage !== 'function') return;
    const guild = await ensureGuild(gid);
    const channelId = await resolveWelcomeChannel(guild);
    if (!channelId) {
      log.warn(`discord bot: no welcome channel for guild ${gid}; run /welcome in a channel.`);
      return;
    }
    let built;
    try {
      built = await handlers.welcomeMessage({
        guildId: gid,
        guildName: guild.name || '',
        member: { user },
        memberCount: Number(guild.member_count) || 0,
        channelId,
      });
    } catch (err) {
      log.warn(`discord bot: could not build welcome message: ${err.message}`);
      return;
    }
    if (!built?.ok || !built?.payload) return;
    try {
      await api('POST', `/channels/${channelId}/messages`, built.payload);
      log.info(`discord bot: welcomed ${user.username || user.id} in guild ${gid}`);
    } catch (err) {
      log.warn(`discord bot: could not send welcome message in guild ${gid}: ${err.message}`);
    }
  }

  // When the Server Members privileged intent is not enabled in the Developer
  // Portal, Discord falls back to the safe intents and never sends
  // GUILD_MEMBER_ADD. Poll the member list over REST so welcomes still work;
  // the first pass only seeds known ids so existing members aren't greeted.
  function clearMemberPoll() {
    if (memberPollTimer) {
      clearInterval(memberPollTimer);
      memberPollTimer = null;
    }
  }

  async function pollMembersOnce() {
    if (stopped || memberPollBusy) return;
    const targets = guildId ? [guildId] : [...guilds.keys()];
    if (!targets.length) return;
    memberPollBusy = true;
    try {
      for (const gid of targets) {
        if (stopped) return;
        let members;
        try {
          members = await api('GET', `/guilds/${gid}/members?limit=1000`);
        } catch (err) {
          if (!memberPollWarned) {
            memberPollWarned = true;
            log.warn(`discord bot: could not poll members of guild ${gid} for welcomes: ${err.message}`);
          }
          continue;
        }
        if (!Array.isArray(members)) continue;
        let seen = knownMembers.get(gid);
        const seedOnly = !seen;
        if (!seen) {
          seen = new Set();
          knownMembers.set(gid, seen);
        }
        const fresh = [];
        for (const m of members) {
          const uid = m?.user?.id ? String(m.user.id) : '';
          if (!uid || seen.has(uid)) continue;
          seen.add(uid);
          if (!seedOnly && !m.user.bot && uid !== botUser?.id) fresh.push(m);
        }
        if (members.length < 1000) {
          const cached = guilds.get(gid);
          if (cached && cached.member_count !== members.length) {
            cached.member_count = members.length;
            if (!seedOnly) {
              try {
                Promise.resolve(
                  handlers?.rememberGuild?.({ guildId: gid, name: cached.name || '', memberCount: members.length }),
                ).catch(() => {});
              } catch {
                /* best-effort persistence */
              }
            }
          }
        }
        for (const m of fresh) {
          handleMemberAdd({
            guild_id: gid,
            user: m.user,
            nick: m.nick || null,
            joined_at: m.joined_at || null,
          }).catch((err) => log.warn(`discord bot: welcome failed: ${err.message}`));
        }
      }
    } finally {
      memberPollBusy = false;
    }
  }

  function ensureMemberPoll() {
    if ((activeIntents & (1 << 1)) !== 0) {
      clearMemberPoll();
      return;
    }
    if (stopped || memberPollTimer) return;
    if (!memberPollNotice) {
      memberPollNotice = true;
      log.info(
        'discord bot: Server Members intent unavailable — polling members for welcomes (enable it in the Developer Portal for instant welcomes).',
      );
    }
    const interval = Math.max(50, Number(memberPollMs) || 20_000);
    const tick = () => {
      pollMembersOnce().catch(() => {});
    };
    tick();
    memberPollTimer = setInterval(tick, interval);
    memberPollTimer.unref?.();
  }

  async function ensureLevelRole(gid, spec) {
    const key = `${gid}:${spec.level}`;
    if (roleCache.has(key)) return roleCache.get(key);
    if (roleCreateFailures.has(gid)) return null;
    let stored = null;
    try {
      stored = (await handlers?.roleId?.({ guildId: gid, level: spec.level }))?.roleId || null;
    } catch {
      stored = null;
    }
    if (stored) {
      roleCache.set(key, stored);
      return stored;
    }
    try {
      const role = await api('POST', `/guilds/${gid}/roles`, {
        name: `Lv ${spec.level} · ${spec.name} ${spec.emoji}`.trim(),
        color: spec.color,
        hoist: false,
        mentionable: false,
        permissions: '0',
      });
      if (!role?.id) return null;
      roleCache.set(key, role.id);
      try {
        await handlers?.setRoleId?.({ guildId: gid, level: spec.level, roleId: role.id });
      } catch {
        /* best-effort persistence */
      }
      log.info(`discord bot: created level role ${role.name || spec.name} in guild ${gid}`);
      return role.id;
    } catch (err) {
      roleCreateFailures.add(gid);
      log.warn(
        `discord bot: could not create level roles in guild ${gid}: ${err.message} — give the bot Manage Roles and move its role higher.`,
      );
      return null;
    }
  }

  async function handleMessageCreate(d) {
    if (!d?.guild_id || !d.author || d.author.bot || d.webhook_id) return;
    if (typeof handlers?.messageXp !== 'function') return;
    const gid = d.guild_id;
    let result;
    try {
      result = await handlers.messageXp({
        discordId: d.author.id,
        username: d.author.username || null,
        globalName: d.author.global_name ?? null,
        guildId: gid,
        channelId: d.channel_id || null,
        at: Date.now(),
      });
    } catch (err) {
      log.warn(`discord bot: could not record message XP: ${err.message}`);
      return;
    }
    if (!result?.ok || !result.leveledUp) return;
    const spec = LEVEL_ROLES.find((r) => r.level === result.level) || null;
    if (spec) {
      try {
        const roleId = await ensureLevelRole(gid, spec);
        if (roleId) {
          await api('PUT', `/guilds/${gid}/members/${d.author.id}/roles/${roleId}`);
        }
      } catch (err) {
        if (!roleAssignFailures.has(gid)) {
          roleAssignFailures.add(gid);
          log.warn(
            `discord bot: could not assign level roles in guild ${gid}: ${err.message} — move the Nova role above the level roles.`,
          );
        }
      }
    }
    // Level-up announcements go to DISCORD_LEVEL_CHANNEL_ID when configured,
    // otherwise to a #bot-commands style channel, falling back to the channel
    // where the member chatted.
    let channel = levelChannelId || '';
    if (!channel) {
      try {
        const guild = await ensureGuild(gid);
        channel = findNamedLevelChannel(guild?.channels || [])?.id || '';
      } catch {
        channel = '';
      }
    }
    if (!channel) channel = d.channel_id;
    if (!channel) return;
    const mention = mentionOf(d.author.id);
    const content = spec
      ? `🎉 ${mention} just reached **Level ${result.level} — ${spec.name}** ${spec.emoji}`
      : `🎉 ${mention} just reached **Level ${result.level}**!`;
    try {
      await api('POST', `/channels/${channel}/messages`, {
        content,
        allowed_mentions: { parse: ['users'] },
      });
    } catch (err) {
      log.warn(`discord bot: could not announce level-up in guild ${gid}: ${err.message}`);
    }
  }

  async function respondInteraction(interaction, response) {
    await api('POST', `/interactions/${interaction.id}/${interaction.token}/callback`, {
      type: 4,
      data: response,
    });
  }

  async function handleInteraction(interaction) {
    if (!interaction?.id || !interaction?.token) return;
    try {
      const response = await processInteraction(interaction, { handlers, guildOwnerOf });
      if (response) await respondInteraction(interaction, response);
    } catch (err) {
      log.warn(`discord bot: interaction failed: ${err.message}`);
      try {
        await respondInteraction(interaction, ephemeral('⚠️ Something went wrong. Try again in a moment.'));
      } catch {
        /* interaction token may have expired */
      }
    }
  }

  function startHeartbeat(interval) {
    clearHeartbeat();
    const beat = () => {
      if (!ws || ws.readyState !== 1) return;
      if (awaitingAck) {
        try {
          ws.close(4000, 'heartbeat timeout');
        } catch {
          /* noop */
        }
        return;
      }
      awaitingAck = true;
      send({ op: 1, d: seq });
    };
    heartbeatTimer = setInterval(beat, Math.max(1000, Number(interval) || 30_000));
    heartbeatTimer.unref?.();
  }

  function onMessage(socket, ev) {
    let raw = ev?.data;
    if (typeof raw !== 'string') {
      try {
        raw = Buffer.from(raw).toString('utf8');
      } catch {
        raw = String(raw);
      }
    }
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return;
    }
    const { op, d, s, t } = payload;
    if (typeof s === 'number') seq = s;

    if (op === 10) {
      startHeartbeat(d?.heartbeat_interval);
      if (sessionId && seq != null && resumeUrl) {
        send({ op: 6, d: { token, session_id: sessionId, seq } });
      } else {
        send({
          op: 2,
          d: {
            token,
            intents: activeIntents,
            properties: { os: 'windows', browser: 'nova', device: 'nova' },
          },
        });
      }
      return;
    }
    if (op === 11) {
      awaitingAck = false;
      return;
    }
    if (op === 1) {
      send({ op: 1, d: seq });
      return;
    }
    if (op === 7) {
      try {
        socket.close(4000, 'reconnect requested');
      } catch {
        /* noop */
      }
      return;
    }
    if (op === 9) {
      if (!d) {
        sessionId = null;
        resumeUrl = '';
        seq = null;
      }
      try {
        socket.close(4000, 'invalid session');
      } catch {
        /* noop */
      }
      return;
    }
    if (op !== 0) return;

    if (t === 'READY') {
      sessionId = d?.session_id || null;
      resumeUrl = d?.resume_gateway_url || '';
      botUser = d?.user || null;
      ready = true;
      backoff = 1000;
      log.info(`discord bot: connected as ${botUser?.username || 'bot'}`);
      // Guild-scoped commands only — registering global commands as well makes
      // Discord list every command twice in servers.
      if (guildId) registerCommands(guildId);
      else for (const g of Array.isArray(d?.guilds) ? d.guilds : []) registerCommands(g.id);
      ensureMemberPoll();
    } else if (t === 'RESUMED') {
      ready = true;
    } else if (t === 'GUILD_CREATE') {
      if (d?.id) {
        cacheGuild(d);
        if (autoGuildCommands) registerCommands(d.id);
      }
    } else if (t === 'GUILD_DELETE') {
      if (d?.id && !d.unavailable) guilds.delete(d.id);
    } else if (t === 'INTERACTION_CREATE') {
      handleInteraction(d);
    } else if (t === 'MESSAGE_CREATE') {
      handleMessageCreate(d).catch((err) => log.warn(`discord bot: message XP failed: ${err.message}`));
    } else if (t === 'GUILD_MEMBER_ADD') {
      handleMemberAdd(d).catch((err) => log.warn(`discord bot: welcome failed: ${err.message}`));
    }
  }

  async function connect() {
    if (stopped) return;
    if (typeof WebSocketImpl !== 'function') {
      log.error('discord bot: WebSocket is unavailable in this Node.js version — use Node 22+ for the Discord bot.');
      return;
    }
    let url;
    try {
      url = sessionId && resumeUrl ? resumeUrl : await fetchGatewayUrl();
    } catch (err) {
      log.warn(`discord bot: gateway lookup failed: ${err.message}`);
      scheduleReconnect();
      return;
    }
    if (stopped) return;
    let socket;
    try {
      socket = new WebSocketImpl(url);
    } catch (err) {
      log.warn(`discord bot: could not open gateway socket: ${err.message}`);
      scheduleReconnect();
      return;
    }
    ws = socket;
    socket.addEventListener('message', (ev) => {
      if (ws !== socket) return;
      onMessage(socket, ev);
    });
    socket.addEventListener('close', (ev) => {
      if (ws !== socket) return;
      ws = null;
      ready = false;
      clearHeartbeat();
      clearMemberPoll();
      if (stopped) return;
      if (ev?.code === 4004) {
        log.error('discord bot: invalid DISCORD_BOT_TOKEN — gateway closed the connection.');
        stopped = true;
        return;
      }
      if (ev?.code === 4014) {
        if (intentIndex < intentCandidates.length - 1) {
          intentIndex += 1;
          activeIntents = intentCandidates[intentIndex];
          sessionId = null;
          seq = null;
          resumeUrl = '';
          log.warn(
            `discord bot: Discord rejected intents (4014). Retrying with intents ${activeIntents}. Enable Server Members + Message Content in the Developer Portal for welcomes and message XP.`,
          );
          scheduleReconnect();
          return;
        }
        if (!intentFailureNotice) {
          intentFailureNotice = true;
          log.error('discord bot: Discord rejected every intent set (4014). Enable the bot intents in the Developer Portal.');
        }
        scheduleReconnect();
        return;
      }
      log.warn(`discord bot: gateway closed (${ev?.code ?? 'unknown'}) — reconnecting`);
      scheduleReconnect();
    });
    socket.addEventListener('error', () => {
      /* the close handler schedules the reconnect */
    });
  }

  return {
    start() {
      if (stopped) return;
      connect();
    },
    stop() {
      stopped = true;
      ready = false;
      clearHeartbeat();
      clearMemberPoll();
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      try {
        ws?.close(1000, 'shutdown');
      } catch {
        /* noop */
      }
      ws = null;
    },
    get ready() {
      return ready;
    },
    get user() {
      return botUser;
    },
    get name() {
      return discordDisplayName(botUser);
    },
    guilds,
    handleInteraction,
    handleMessageCreate,
    handleMemberAdd,
    // Exposed for tests/diagnostics.
    registerCommands,
    pollMembers: pollMembersOnce,
    get intents() {
      return activeIntents;
    },
  };
}
