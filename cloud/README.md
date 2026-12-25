# Nova Cloud gateway

A tiny, zero-dependency Node server that powers the **hosted** Nova Cloud
models inside the desktop app. It is an OpenAI-compatible endpoint in front of
upstream models that you (the app maker) pay for — or, when no upstream is
configured, **local Ollama models** already installed in disguise — and it
enforces the freemium split with a daily **token** budget (not a message
count). Every hosted request costs its prompt tokens + reply tokens, so bigger
tasks, longer chats and longer answers consume the budget faster. Budgets reset
every UTC day.

| Public model | Label | Speed tier | Local Ollama backend | Upstream override |
| --- | --- | --- | --- | --- |
| `noru-1-lite` | Nova 1 Lite — lightest and fastest | Fastest | `llama3.2:3b` | `NORU_UPSTREAM_MODEL_LITE` (falls back to `NORU_UPSTREAM_MODEL`) |
| `noru-1` | Nova 1 — balanced everyday model | Balanced | `qwen3.5:4b` | `NORU_UPSTREAM_MODEL` |
| `noru-1-pro` | Nova 1 Pro — deeper reasoning for bigger tasks | Deeper · slower | `qwen3.8:27b` (fallbacks: `gemma4:12b`, `deepseek-r1:latest`) | `NORU_UPSTREAM_MODEL_PRO` (falls back to `NORU_UPSTREAM_MODEL`) |
| `noru-1-max` | Nova 1 Max — smartest and slowest, biggest token budget | Smartest · slowest | `qwen4:latest` (fallbacks: `gemma4:12b`, `deepseek-r1:latest`) | `NORU_UPSTREAM_MODEL_MAX` (falls back to `NORU_UPSTREAM_MODEL`) |

If a tier's preferred Ollama model isn't installed, that Nova model falls back
to the best fast installed model, so every model id keeps working. Ollama
model names never leak into responses; the app only sees `noru-*`.

### Bot efficiency levels (token scaling)

Bots send an optional `efficiency` field on `/v1/chat/completions`:
`low`, `medium` (default), `high` or `max`. Higher efficiency spends more
tokens for smarter, deeper work:

| Efficiency | Hosted token multiplier | Reply cap (`max_tokens`) | App-side behavior |
| --- | --- | --- | --- |
| `low` | 0.5× | 512 | shortest answers, fewer tool steps, smallest history |
| `medium` | 1× | 1,536 | balanced answers, full tool steps, standard history |
| `high` | 1.5× | 4,096 | deeper reasoning guidance, 1.5× steps/history, native thinking on supported local models |
| `max` | 2× | 8,192 | maximum rigor, 2.5× steps, 2× history, native thinking on supported local models |

The gateway validates unknown values back to `medium`, strips `efficiency`
before forwarding upstream, clamps the reply cap to the daily remaining budget
(after applying the multiplier), and records `tokens × multiplier` against the
daily quota. Unknown values fall back to `medium`; requests that omit
`efficiency` keep the legacy 1× metering and output budget so old clients are
unaffected. `GET /health` publishes the levels and model tiers.

| Caller | Identified by | Default daily budget |
| --- | --- | --- |
| Free plan (no Discord needed) | `X-Noru-Device: <deviceId>` (auto-generated per app install) | 50,000 tokens / day |
| Nova Plus Pro ($5/month) | Discord account linked through the Nova bot **and** whitelisted by the Discord server owner | 500,000 tokens / day |
| Nova Business ($10/month) | Same Discord flow, whitelisted with `plan:business` (or admin API `"plan":"business"`) | 1,000,000 tokens / day |
| Legacy Plus | `Authorization: Bearer NOVA-XXXX-…` (older keys issued by `/admin/licenses`) | 500,000 tokens / day |
| Legacy Business | Same, issued with `"plan":"business"` | 1,000,000 tokens / day |
| Gateway owner account | Linked Discord account id matches the resolved owner id (`NORU_OWNER_DISCORD_ID` or stored `data.owner`) | **∞ unlimited** (no daily cap; usage still counted for stats) |

People who connect **their own API key** (Claude, OpenAI, Gemini, OpenRouter,
Ollama, …) never hit this server at all — their requests go straight from
their machine to that provider, free and unmetered. The gateway and the
desktop app only talk to each other for the hosted models.

## Run locally

```bash
# PowerShell
$env:NORU_UPSTREAM_BASE_URL="https://openrouter.ai/api/v1"
$env:NORU_UPSTREAM_API_KEY="sk-or-..."
$env:NORU_UPSTREAM_MODEL="anthropic/claude-sonnet-4.5"
$env:NORU_ADMIN_KEY="pick-a-long-secret"
$env:DISCORD_BOT_TOKEN="your-bot-token"
$env:DISCORD_CLIENT_ID="your-application-id"
npm run cloud
```

```bash
# bash
NORU_UPSTREAM_BASE_URL=https://openrouter.ai/api/v1 \
NORU_UPSTREAM_API_KEY=sk-or-... \
NORU_UPSTREAM_MODEL=anthropic/claude-sonnet-4.5 \
NORU_ADMIN_KEY=pick-a-long-secret \
DISCORD_BOT_TOKEN=... \
DISCORD_CLIENT_ID=... \
npm run cloud
```

### Local Ollama mode (no upstream needed)

Leave `NORU_UPSTREAM_*` unset and the gateway serves `/v1/chat/completions`
from local Ollama instead. Each public Nova model maps to its own installed
Ollama model (`noru-1-lite` → `llama3.2:3b`, `noru-1` → `qwen3.5:4b`,
`noru-1-pro` → `qwen3.8:27b`, `noru-1-max` → `qwen4:latest`, with installed
fallbacks) and falls back to the best fast installed model when its preferred
one is missing. Low/Medium efficiency forces `reasoning_effort: "none"` so
thinking models answer immediately; High/Max turn on `high`/`max` reasoning
only for models whose `/api/show` advertises `thinking` (Ollama returns 400 for
non-thinking models otherwise). The gateway keeps the model warm for 30 minutes.
Clients still ask for `noru-*`; Ollama model names never leak into responses.
Set `NORU_LOCAL_MODEL` (or `OLLAMA_MODEL`) to pin a single local model for every
Nova model, or use `NORU_LOCAL_MODEL_LITE` / `NORU_LOCAL_MODEL_PRO` /
`NORU_LOCAL_MODEL_MAX` to override just the heavier tiers (for example map
Pro/Max to `qwen3.5:4b` on an 8 GB GPU so they stay fast instead of spilling
to CPU), or `NORU_OLLAMA_BASE_URL` if Ollama isn't at
`http://127.0.0.1:11434`. Token budgets, Discord linking, whitelisting and
licensing work exactly the same in both modes.

The gateway listens on `http://localhost:8787` and the desktop app expects the
API under `/v1` — i.e. `http://localhost:8787/v1` (the default). To point the
desktop app elsewhere, either set `NORU_CLOUD_URL` before starting it, or edit
the base URL of **Nova Cloud** in **Models** → save url.

Requires Node 22+ (the built-in Discord bot uses Node's built-in `WebSocket`).

## Discord setup (Nova Plus Pro & Nova Business activation)

Nova starts with a genuinely great free plan — no Discord needed. **Nova Plus
Pro** is **$5/month** (500K hosted tokens/day) and **Nova Business** is
**$10/month** (1M hosted tokens/day); there is no in-app checkout, so
activation is controlled by your Discord server and the Nova bot:

1. Create an application in the [Discord Developer Portal](https://discord.com/developers/applications).
2. **Bot** → Reset Token → set `DISCORD_BOT_TOKEN`. Enable both privileged
   intents: **Server Members Intent** and **Message Content Intent**. The bot
   requests `GUILDS | GUILD_MEMBERS | GUILD_MESSAGES | MESSAGE_CONTENT`
   (33283) so it can welcome new members and award message XP. If Discord
   rejects the intents (gateway close code 4014), it automatically retries
   with safer intent sets down to `GUILDS | GUILD_MESSAGES`, so slash commands
   keep working. Message XP still works without Message Content (message events
   include the author), and when Server Members is unavailable the bot polls the
   guild member list over REST so welcomes keep working (slower than
   `GUILD_MEMBER_ADD`, enable Server Members for instant welcomes).
3. **General Information** → copy the Application ID → set `DISCORD_CLIENT_ID`.
4. Invite the bot to your server with scopes `bot` and `applications.commands`.
   The invite link built by the desktop app / gateway from `DISCORD_CLIENT_ID`
   requests View Channels, Send Messages, Manage Channels, Embed Links, Read
   Message History and Manage Roles — needed to auto-create `#welcome` and
   hand out fun level roles (or set `DISCORD_BOT_INVITE_URL`). Give the bot's
   role a position above the level roles it should assign.
5. Optionally set `DISCORD_GUILD_ID` to register the slash commands instantly
   in that server; otherwise they are registered per guild as the bot joins
   (via `GUILD_CREATE`), which also appears right away. Optionally set
   `DISCORD_INVITE_URL` to show a "join my server" button in the app.
6. Start the gateway. If `DISCORD_BOT_AUTOSTART=0` is *not* set, the bot
   connects to Discord's gateway and registers:
   - `/connect code:ABCD-EFGH` — links the caller's Discord account to the
     Nova app instance that generated the one-time code (10 minute TTL).
   - `/status` — shows your link, level and Nova Plus Pro / Business activation
     status.
   - `/rank [user]` — ephemeral level card: level, fun level role, XP progress
     bar, message count, server rank and the next role milestone.
   - `/leaderboard` — public top 10 members by XP, with level and fun role.
   - `/levels` — ephemeral list of the 13 fun level roles and how XP works.
   - `/whitelist user:@someone [plan:plus|business]` — **server owner only**;
     activates Nova Plus Pro ($5/month) by default, or Nova Business ($10/month)
     when `plan:business` is passed, for that Discord user (and every Nova
     device linked to it).
   - `/unwhitelist user:@someone` — **server owner only**; removes paid access.
   - `/give user:@winner tokens:10000 [reason:giveaway prize]` —
     **server owner only**; gives that Discord user bonus hosted tokens for
     giveaways. Grants never expire by days — the recipient keeps them until
     they run out (or the owner revokes them) — and work even if the winner
     isn't whitelisted or linked yet.
   - `/welcome [channel] [disable]` — **server owner only**; chooses the
     welcome channel or turns welcomes off (`disable:true`). With no options
     it shows the current welcome channel.
   - `/help` — ephemeral summary of the Free / Nova Plus Pro / Nova Business
     plans, every command and the XP rules.
   - `/status` also shows the caller's bonus token balance, noting that the
     tokens never expire and stay until used up (legacy expiring grants still
     show their expiry). For the owner's own Discord account it shows
     `Hosted tokens: ∞ unlimited` instead of a whitelist prompt.

The owner check is done against Discord's `guild.owner_id` (verified through
the Discord API), not a role, so only the actual server owner can whitelist,
give tokens or configure welcomes. The first owner-only command also remembers
the server owner as the gateway owner (see below).

Flow in the desktop app: **Plan & access → Connect Discord** → a one-time code
appears → run `/connect code:XXXX-XXXX` in Discord → ask the server owner to
run `/whitelist @you` (or `/whitelist @you plan:business`) → the app polls
Nova Cloud and activates Nova Plus Pro ($5/month) or Nova Business ($10/month)
on that device as soon as both steps are done. The free plan keeps working
without Discord the whole time.

### Levels & welcome messages

- **XP**: every non-bot message earns **15–25 XP** with a 60-second per-user
  cooldown (messages during the cooldown still count in `messages`). Levels use
  the cumulative curve `xpForLevel(L) = 50 × L × (L + 1)` — Level 1 = 100 XP,
  Level 2 = 300, Level 3 = 600, …, Level 100 = 505,000 — and are stored per
  Discord guild in `data.levels.guilds[gid]` (`users`, `roles`,
  `welcomeChannelId`, `memberCount`, `welcomeCount`) so members who never link
  Nova still appear on the leaderboard without showing up as linked users.
- **Fun level roles** (13 milestones, created lazily as `Lv N · Name emoji` with
  no permissions and assigned when the bot can Manage Roles): Level 1 Fresh Sprout
  🌱, 3 Curious Cub 🐾, 5 Token Goblin 👺, 8 Context Cowboy 🤠, 12 Latency Ninja
  🥷, 16 GPU Gremlin 👾, 20 Nova Knight ⚔️, 25 Cosmic Brain 🧠, 30 Galaxy Overlord
  🌌, 40 Singularity 🕳️, 50 Mythic 🔥, 75 Ascended ✨, 100 Nova Legend 🏆.
  Reaching a milestone announces `🎉 @member just reached Level N — Name emoji`
  in `DISCORD_LEVEL_CHANNEL_ID` (default: a `bot-commands` / `commands` style
  channel, else the channel where they chatted). If
  role creation or assignment fails (missing permission/hierarchy) the bot
  logs one warning per guild and still records XP and announces level-ups.
- **Welcome**: on `GUILD_MEMBER_ADD` the bot posts an Arcane-style greeting in
  the welcome channel: stored `/welcome` channel first, then
  `DISCORD_WELCOME_CHANNEL_ID`, then an existing `welcome` / `introductions` /
  `say-hi` style channel (channel names are normalized, so decorated names
  like `👋︱welcome` match), then it auto-creates `#welcome` (needs Manage
  Channels; disable with `DISCORD_WELCOME_AUTOCREATE=0`), then a
  `general`-style channel, the system channel or the first text channel. The message mentions the member and embeds
  a welcome card with their avatar, member number (`#N`), quick-start tips for
  levels, saying hi and meeting Nova, and a server footer. `GUILD_CREATE`
  channels and `member_count` are cached per guild so the welcome works even
  without `DISCORD_GUILD_ID`. If the bot connects without the Server Members
  intent (Discord rejected it with 4014), it polls `GET /guilds/{id}/members`
  over REST (every 20 seconds) instead: the first poll only records existing
  members, later polls greet anyone new, and polling stops when the gateway
  shuts down. Enable **Server Members Intent** in the Developer Portal for
  instant `GUILD_MEMBER_ADD` welcomes.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Listen port |
| `HOST` | `127.0.0.1` | Bind address (`0.0.0.0` on a server/VPS) |
| `NORU_DATA_FILE` | `cloud/data.json` | Licenses, Discord links/whitelist, usage counters (JSON) |
| `NORU_UPDATE_DIR` | `dist/` (repo) | Folder scanned for `Nova Setup X.Y.Z.exe` installers to publish as app updates |
| `NORU_UPDATE_NOTES` | — | Release notes returned by `/v1/update/latest` (newlines normalised, 1200 chars max) |
| `NORU_UPSTREAM_BASE_URL` | — | Upstream OpenAI-compatible base URL |
| `NORU_UPSTREAM_API_KEY` | — | Your key for the upstream provider |
| `NORU_UPSTREAM_MODEL` | — | The upstream model `noru-1` maps to |
| `NORU_UPSTREAM_MODEL_LITE` | `NORU_UPSTREAM_MODEL` | Optional upstream model for `noru-1-lite` |
| `NORU_UPSTREAM_MODEL_PRO` | `NORU_UPSTREAM_MODEL` | Optional upstream model for `noru-1-pro` |
| `NORU_UPSTREAM_MODEL_MAX` | `NORU_UPSTREAM_MODEL` | Optional upstream model for `noru-1-max` |
| `NORU_LOCAL_MODEL` | per-model mapping | Pin one Ollama model for all `noru-*` models in local mode (`OLLAMA_MODEL` also works) |
| `NORU_LOCAL_MODEL_LITE` | tier `localPrefs` | Optional Ollama model for `noru-1-lite` in local mode (overrides the pin) |
| `NORU_LOCAL_MODEL_PRO` | tier `localPrefs` | Optional Ollama model for `noru-1-pro` in local mode (e.g. `qwen3.5:4b` on 8 GB GPUs) |
| `NORU_LOCAL_MODEL_MAX` | tier `localPrefs` | Optional Ollama model for `noru-1-max` in local mode (e.g. `qwen3.5:4b` on 8 GB GPUs) |
| `NORU_OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | Ollama base URL for local mode (`OLLAMA_BASE_URL` also works) |
| `NORU_ADMIN_KEY` | — | Secret for `/admin/*` (disabled if unset); the desktop app also reads it from `~/.noru/cloud-env.json` for the Owner console |
| `NORU_OWNER_DISCORD_ID` | learned owner | Optional override for the gateway owner's Discord user id (otherwise remembered from the server owner's `/give`, `/whitelist`, `/unwhitelist` or `/welcome`, or set via `POST /admin/owner`) |
| `NORU_FREE_TOKENS` | `50000` | Free hosted tokens per device per day (UTC) |
| `NORU_PLUS_TOKENS` | `500000` | Plus hosted tokens per whitelisted Discord user / license per day (UTC) |
| `NORU_BUSINESS_TOKENS` | `1000000` | Business hosted tokens per whitelisted Discord user / license per day (UTC) |
| `DISCORD_BOT_TOKEN` | — | Discord bot token (Developer Portal → Bot) |
| `DISCORD_CLIENT_ID` | — | Discord application id (Developer Portal → General Information) |
| `DISCORD_GUILD_ID` | — | Optional: register slash commands in this server instantly (otherwise per guild as the bot joins) |
| `DISCORD_INVITE_URL` | — | Optional: server invite link shown in the app |
| `DISCORD_BOT_INVITE_URL` | auto | Optional: override the bot install link |
| `DISCORD_BOT_NAME` | `Nova` | Bot display name used in app instructions |
| `DISCORD_LINK_TTL_MINUTES` | `10` | Lifetime of a one-time link code |
| `DISCORD_BOT_AUTOSTART` | on | Set to `0` to run the HTTP API without connecting the bot |
| `DISCORD_WELCOME_CHANNEL_ID` | — | Default welcome channel id (the `/welcome` command overrides it) |
| `DISCORD_LEVEL_CHANNEL_ID` | bot-commands | Optional channel for level-up announcements (default: a `bot-commands` / `commands` style channel, else where the member chatted) |
| `DISCORD_WELCOME_AUTOCREATE` | on | Set to `0` to disable auto-creating `#welcome` when none exists |
| `DISCORD_INTENTS` | `33283` | Override the gateway intents bitmask (default `GUILDS \| GUILD_MEMBERS \| GUILD_MESSAGES \| MESSAGE_CONTENT`; the bot steps down to safer sets on close 4014) |
| `DISCORD_API_BASE` | `https://discord.com/api/v10` | Override Discord REST base (testing only) |
| `DISCORD_GATEWAY_URL` | auto | Override Discord gateway URL (testing only) |

Check it is alive: `GET /health` →
`{ ok: true, service: "nova-cloud", configured, local: { available, model, models }, models: [{ id, label, description, speed, tier, local, upstream }], efficiency: [{ id, tokenScale, maxOutputTokens }], plans: { free, plus, business, unit: "tokens" }, discord: { configured, online, bot } }`.
When `configured` is `false`, `models[].local` shows which Ollama model is
secretly backing each `noru-*` id.

## API

Public (used by the desktop app):

- `GET /v1/models` → `{ data: [{ id: "noru-1" }, { id: "noru-1-lite" }, { id: "noru-1-pro" }, { id: "noru-1-max" }] }`
- `GET /v1/me` → `{ plan, limit, used, remaining, planRemaining, bonusRemaining, resetsAt, usage: "tokens", requestsToday, license, discord, owner, unlimited, bonus, features, featureLog, plans: { free, plus, business, unit: "tokens" } }`
  - `plan` is `free`, `plus` or `business`; `limit`, `used` and `remaining` are **tokens** for today (UTC); `remaining` is `planRemaining + bonusRemaining`; `plans.free`, `plans.plus` and `plans.business` are the daily token budgets
  - `owner` is `true` only when this caller's linked Discord account id matches the gateway owner id (and the license, if any, is valid); `unlimited` is `true` for that same owner account, in which case `limit`, `remaining`, `planRemaining` and `resetsAt` are `null` (no daily cap; `used` and `bonusRemaining` are still reported)
  - `bonus` is `{ remaining, totalGranted, activeGrants, nextExpiresAt, grants: [...] }` for the linked Discord account (zeroed when not linked); new grants never expire so `nextExpiresAt` is `null` unless a legacy grant has an explicit expiry
  - `features` is the list of feature ids enabled for this caller (`owner_console` and owner-only release-log entries only appear for the owner); `featureLog` is the release log filtered to what this caller can see (`{ id, title, description, area, version, releasedAt, visibility, locked, builtin, ... }`)
  - `discord` includes `{ linked, id, username, globalName, displayName, whitelisted, whitelistedAt, whitelistedBy, linkedAt, plan, bot }`
  - with no/invalid legacy license: free plan unless the device's linked Discord account is whitelisted
- `POST /v1/presence` (with `X-Noru-Device` or a legacy license) → `{ ok, ccu, peakToday, plan, owner, ttlSeconds, heartbeatSeconds, serverTime }`
  - every Nova app/download posts a heartbeat on startup and every 30 seconds (body `{ appVersion, deviceName, platform }` — display metadata only) so the gateway can track concurrent users (CCU) and who is online; sessions count as online for 90 seconds after their last heartbeat and drop off automatically; missing device/license → `401 no_device`
- `GET /v1/features` (optional `X-Noru-Device`) → `{ owner, features: [...], enabled: [...] }`
  - non-owners only see entries with visibility `everyone`; owners see the full log including owner-only entries, and `enabled` lists the feature ids active for that caller
- `GET /v1/update/latest` → `{ ok, version, fileName, size, sha256, downloadUrl: "/v1/update/download", publishedAt, notes }`
  - publishes the newest `Nova Setup X.Y.Z.exe` in `NORU_UPDATE_DIR` ordered by semantic version (`0.10.0` beats `0.2.0`); digests are cached by path, size and mtime
  - `404 { error: { code: "no_update", message: "No update package has been published yet." } }` until an installer exists
- `GET` / `HEAD /v1/update/download` → streams the published installer (`application/octet-stream`, `Content-Disposition: attachment`, `Accept-Ranges: bytes`); `Range` requests return `206`, bad ranges `416`, and `404 no_update` when nothing is published
- `POST /v1/discord/link` (with `X-Noru-Device`) → `{ code, expiresAt, expiresInSeconds, bot, discord }`
  - creates/replaces a one-time link code for this device; `503 discord_not_configured` when the bot env is missing
- `DELETE /v1/discord/link` (with `X-Noru-Device`) → unlinks this device from its Discord account
- `POST /v1/chat/completions` — OpenAI-shaped body; `model` must be one of the
  public `noru-*` ids (defaults to `noru-1`) and is mapped to that tier's
  upstream model (or local Ollama model when no upstream is configured); streams
  SSE or JSON depending on `stream`. Token usage is read from the upstream
  `usage` (including the final streaming chunk) and falls back to a `chars / 4`
  estimate when absent, then added to the caller's daily token total.
  Responses carry `X-Noru-Usage: tokens`, `X-Noru-Model`, `X-Noru-Limit`,
  `X-Noru-Used`, `X-Noru-Remaining` and `X-Noru-Unlimited` (`1` for the owner,
  whose headers report `X-Noru-Limit: unlimited` and `X-Noru-Remaining:
  unlimited`).
  - optional `efficiency` (`low` | `medium` | `high` | `max`) applies the
    reply cap and token multiplier from the table above; unknown values are
    treated as `medium`; omitted `efficiency` keeps legacy 1× metering
  - before starting, the gateway estimates the prompt tokens (× the efficiency
    multiplier) and returns `402 quota_exceeded` if the caller is out of tokens
    or the task can't fit in the remaining daily budget; the reply's
    `max_tokens` is also clamped to the remaining budget and the level's cap
  - the gateway owner's linked account is **unlimited**: quota pre-checks,
    reply clamping and bonus-grant overflow are skipped, so owner requests
    always run; usage is still recorded for stats and never touches bonus
    grants
  - unknown model → `404 model_not_found` with the list of available ids
  - quota exhausted → `402 { error: { code: "quota_exceeded", message } }`
  - bad/revoked/expired legacy license → `401`/`403` with `code`
    `invalid_license` / `license_revoked` / `license_expired`
  - missing device id → `401 no_device`
  - upstream failure → `502` (`upstream_error` / `upstream_unreachable`)
  - local mode with no Ollama models → `503 local_model_unavailable`
  - those codes are what the app turns into the friendly upgrade card.

Admin (`x-admin-key: <NORU_ADMIN_KEY>` or `Authorization: Bearer <key>`):

```bash
# list Discord users (linked devices, whitelist state, usage today)
curl http://localhost:8787/admin/discord/users -H "x-admin-key: $NORU_ADMIN_KEY"

# whitelist / unwhitelist a Discord user from the admin API (fallback for /whitelist)
# omit "plan" (or use "plus") for Nova Plus Pro; use "business" for Nova Business
curl -X POST http://localhost:8787/admin/discord/whitelist \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"userId":"123456789012345678","whitelist":true,"plan":"business","by":"owner"}'

# levels + welcome config and top members (optional ?guildId=...)
curl "http://localhost:8787/admin/discord/levels?guildId=999999999999999999" -H "x-admin-key: $NORU_ADMIN_KEY"

# legacy: issue a license key (days: null = never expires; plan: "plus" | "business")
curl -X POST http://localhost:8787/admin/licenses \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"days":30,"plan":"business","note":"legacy"}'

# legacy: list / revoke licenses
curl http://localhost:8787/admin/licenses -H "x-admin-key: $NORU_ADMIN_KEY"
curl -X POST http://localhost:8787/admin/licenses/revoke \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"key":"NOVA-XXXX-XXXX-XXXX-XXXX"}'

# stats (usage, plans, models, owner, feature + grant summaries, presence/CCU)
curl http://localhost:8787/admin/stats -H "x-admin-key: $NORU_ADMIN_KEY"

# live presence: CCU, peak today, split by plan and who's online (no device ids/keys)
curl http://localhost:8787/admin/presence -H "x-admin-key: $NORU_ADMIN_KEY"

# owner identity (env NORU_OWNER_DISCORD_ID wins over the stored owner; omit discordId or send clear:true to clear)
curl http://localhost:8787/admin/owner -H "x-admin-key: $NORU_ADMIN_KEY"
curl -X POST http://localhost:8787/admin/owner \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"discordId":"1553784494178308126","username":"owner","by":"admin"}'

# release log / feature flags (owner-only by default; built-ins cannot be deleted; owner_console is locked)
curl http://localhost:8787/admin/features -H "x-admin-key: $NORU_ADMIN_KEY"
curl -X POST http://localhost:8787/admin/features/add \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"title":"Turbo Tester","area":"Labs","version":"1.2","description":"...","visibility":"owner"}'
curl -X POST http://localhost:8787/admin/features \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"id":"turbo_tester","visibility":"everyone"}'
curl -X POST http://localhost:8787/admin/features/delete \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"id":"turbo_tester"}'

# bonus token grants for giveaways (never expire by days; tokens are validated/clamped)
curl http://localhost:8787/admin/grants -H "x-admin-key: $NORU_ADMIN_KEY"
curl -X POST http://localhost:8787/admin/grants \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"discordId":"123456789012345678","tokens":10000,"reason":"giveaway","by":"owner"}'
curl -X POST http://localhost:8787/admin/grants/revoke \
  -H "x-admin-key: $NORU_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"id":"gr_..."}'
```

`/admin/discord/users` also reports each user's `isOwner`, `unlimited`,
`bonusRemaining` and `bonus` summary. `owner` and `unlimited` are both `true`
for the owner's Discord account.

## App updates

Drop each new `Nova Setup X.Y.Z.exe` into the gateway's update folder
(`NORU_UPDATE_DIR`, default `dist/` in the repo). `GET /v1/update/latest`
picks the highest semantic version, computes its SHA-256 and advertises it
with `NORU_UPDATE_NOTES` as the release notes; `GET /v1/update/download`
serves that same file. The scan runs per request, so a newly dropped
installer is picked up without restarting the gateway.

The desktop app checks through its local server (`GET /api/update/check`,
which calls `GET /v1/update/latest`), downloads the installer into a temp
folder, verifies its size and SHA-256, then installs silently (`/S`) and
reopens. A plain browser gets a direct download link instead. Until no
installer is published the panel simply says the current version is up to
date.

## Owner console, release log & bonus grants

- **Owner identity** — `NORU_OWNER_DISCORD_ID` (env) wins over the stored owner
  in `data.owner` (`{ discordId, username, setAt, setBy, source }`). The stored
  owner is learned automatically when the Discord server owner runs an
  owner-only slash command (`/give`, `/whitelist`, `/unwhitelist`, `/welcome`)
  and can be changed or cleared via `/admin/owner`. A caller is the owner only when its
  linked Discord account id equals the resolved owner id.
- **Owner unlimited tokens** — the owner's linked account bypasses the hosted
  token quota entirely: `/v1/me` returns `unlimited: true` with `limit`,
  `remaining`, `planRemaining` and `resetsAt` as `null`; `POST
  /v1/chat/completions` skips the quota pre-checks and reply clamping and
  never charges bonus grants. Usage and request counts are still recorded for
  `/admin/stats`. Moving the owner id moves unlimited access with it.
- **Release log** — `data.features` (see `cloud/features.js`). Built-ins are
  seeded automatically (`smart_routing`, `gmail_connector`, `live_voice`,
  `final_replies_only`, `background_chat`, `ollama_native_context`,
  `bonus_tokens` and `live_presence_ccu` live for everyone; `owner_console`
  locked owner-only). Custom entries default to `visibility: "owner"`; flip
  any non-locked entry between `owner` and `everyone` at any time. Built-ins
  cannot be deleted and `owner_console` can never be opened to everyone.
- **Bonus grants** — `data.grants` (see `cloud/grants.js`): `{ id, discordId,
  username, tokens, remaining, reason, expiresAt, grantedAt, grantedBy,
  grantedById, source, revokedAt }`. New grants always have `expiresAt: null`
  and never expire by days — recipients keep them until they run out or the
  grant is revoked. Legacy grants with an explicit `expiresAt` still expire
  and are spent before never-expiring grants. Active = not revoked,
  `remaining > 0` and not expired. Grants are keyed by Discord user id, so
  they work before the person links or is whitelisted.
- **Presence / CCU** — `data.presence` (see `cloud/presence.js`):
  `{ devices: { [key]: { deviceId, subject, discordId, username, displayName,
  plan, isOwner, appVersion, deviceName, platform, connectedAt, lastSeen,
  firstSeen } }, daily: { "YYYY-MM-DD": { peak } } }`. A device is online while
  its last heartbeat is within 90 seconds (`PRESENCE_TTL_MS`); the desktop app
  heartbeats every 30 seconds. `GET /admin/presence` and `/admin/stats`
  return `{ ccu, uniquePeople, peakToday, ttlSeconds, heartbeatSeconds,
  updatedAt, byPlan, online }` without device ids or license keys; offline
  device rows are pruned after 7 days and daily peaks after 14 days.
- **The desktop app's Owner console** calls these admin routes through its
  local server (`/api/owner/*`), which reads `NORU_ADMIN_KEY` from its
  environment or `~/.noru/cloud-env.json`, verifies the caller is the owner via
  `/v1/me`, and never sends the key to the window. Non-owners receive
  `403 owner_only`; if the key is missing the console explains
  `admin_disabled`.

## How access is counted

- Free usage is counted in hosted **tokens** per device per UTC day (default
  50,000). A request with a long prompt, long chat history or long answer costs
  more tokens than a quick question, so heavier tasks use the budget faster.
- Bot efficiency scales hosted usage: `low` counts 0.5× tokens, `medium` 1×,
  `high` 1.5× and `max` 2× (with reply caps 512 / 1,536 / 4,096 / 8,192).
- Whitelisted Discord users get the paid-plan token budget: Plus is 500,000
  tokens per UTC day by default and Business is 1,000,000 tokens per UTC day.
  Usage is counted per Discord account, so it is shared across every Nova
  device linked to that account.
- All budgets reset at midnight UTC (`resetsAt` in `/v1/me`).
- Bonus grants are charged only after the daily plan allowance is exhausted
  for that day: metering spends the plan remainder first, then overflows into
  bonus tokens — legacy expiring grants first (soonest expiry first), then
  never-expiring grants oldest-first. Bonus tokens do not reset daily; they
  last until spent or revoked (legacy grants with an explicit expiry also
  expire on that date). When a request arrives that fits within
  `planRemaining + bonusRemaining` it is allowed, even if the overflow dips
  into bonus tokens.
- A whitelisted Discord account acts as a paid plan even if an old license key
  is still saved in the app. Removing the whitelist (`/unwhitelist`) returns
  linked devices to the Free plan on the next request.
- Legacy license keys still work exactly as before (Plus token budget, or
  Business when issued with `"plan":"business"`); the desktop app hides them
  under **Plan & access → Have a legacy license key?**.

## Deploying

The gateway is five files (`cloud/server.js`, `cloud/discord.js`,
`cloud/features.js`, `cloud/grants.js`, `cloud/presence.js`) using Node's built-ins only — copy the
`cloud/` folder to any Node 22+ host (Render,
Railway, Fly.io, a VPS, …), set the env vars above (`HOST=0.0.0.0`), put it
behind HTTPS, then set `NORU_CLOUD_URL` to `https://your-gateway.example/v1`
(or change the base URL in the app). Keep exactly one gateway/bot process
connected to Discord at a time, or the bot will reconnect-loop. Data is
persisted to `NORU_DATA_FILE`; mount a disk/volume there so Discord links,
whitelists, licenses and usage survive restarts.

## Notes & limits

- Token counters (and request counters for stats) are per UTC day and stored in
  `NORU_DATA_FILE` (`usage` = tokens, `requests` = hosted requests).
- The free tier keys off a per-install `deviceId`. It is stored in the app's
  `config.json`, generated on first run; it deters casual abuse, not a
  determined user.
- Link codes are single-use, expire after `DISCORD_LINK_TTL_MINUTES`, and
  generating a new code replaces any unused one for that device.
- Streaming responses are relayed chunk-for-chunk while the gateway inspects a
  copy of the SSE stream for token usage (and relays JSON untouched when the
  upstream ignores `stream: true`). The client sees the same content either way.
- In local Ollama mode, tool calls and streaming pass through; `reasoning_effort`
  stays `"none"` at Low/Medium and only becomes `high`/`max` at High/Max on
  models advertising the `thinking` capability. The model is kept warm for 30
  minutes between messages.
- Never expose `NORU_UPSTREAM_API_KEY` or `DISCORD_BOT_TOKEN` to the desktop
  app — only the gateway holds them.
