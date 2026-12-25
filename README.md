# Nova

**Personal agents that live on your machine.**

Nova is a desktop personal-agent app: persistent bots with their own instructions,
workspace, memory and chat history; a streaming tool-calling agent loop; a free
model pool with automatic fallback; scheduled routines; and an approval mode for
risky tools. It runs as its own window on Windows (Electron) and starts its
embedded server in-process — no terminal, no browser tab, no cloud account.

It began as a working distillation of
[abacusai/abacusai-bot](https://github.com/abacusai/abacusai-bot); the UI,
name and packaging are original.

## Run the app

```bash
npm install      # once
npm start        # opens the desktop window
```

or double-click `start.bat`.

### Build a Windows installer

```bash
npm run dist
```

Produces `dist/Nova Setup 0.2.0.exe` (NSIS installer with desktop and
start-menu shortcuts). `npm run pack` produces an unpacked `dist/win-unpacked/`
folder you can run directly.

The dev-only `npm run web` starts the plain Node server on
`http://localhost:4747` if you want it in a browser.

## What it does

- **Unified Chats workspace** — the first rail tab, **Chats**, brings bots and
  conversations together in one spacious view: a **Your bots** card grid with
  **+ New bot**, followed by **Recent chats** with every solo and group
  conversation (bot name, preview, time). Pick a bot or chat to open it; there
  is no separate Bots tab.
- **Update Nova** — the **Update Nova** tab in **Settings** (available to
  every account) checks Nova Cloud for a newer release. In the desktop app it downloads the installer in the
  background with progress and **Cancel**, verifies its size and SHA-256
  checksum, then **Install & restart** closes Nova, installs silently and
  reopens the new version — chats, bots, keys and settings are kept. In a
  plain browser it offers a **Download update** link instead.
- **Chests & coins (owner-only early access)** - the **Chests** rail button is
  shown only to the owner account. Every message you send earns **10 coins**.
  The owner can also gift **bonus coins** to any Discord user id through the
  Owner console → Grants → Give bonus coins, or with `/givecoins` in Discord;
  the recipient's Nova app adds each active grant to its Chests wallet once on
  the next sync.
  Spend them on **13 themed chests** in four groups: Starter (Wooden 50,
  Silver 120, Golden 300, Diamond 800), Style & Gear (Style 180, Hat Box 150,
  Wardrobe 200, Trinket Box 140), Anime (Anime Starter 160, Sorcerer's Chest
  420, Anime Legends 900) and Marvel (Marvel Gear 180, Marvel Legends 900).
  Every chest has its own item pool - no chest contains the whole catalog.
  Open **Drop chances** on any chest to see the exact per-item drop chance
  for that chest. Chests award **137 collectibles** across five rarities
  (common, rare, epic, legendary, mythic): 24 colour styles, 37 headwear
  pieces, 36 outfits, 8 extras (monocle, aura, eyepatch, moustache, beard,
  visor, blindfold, jetpack) and 32 full-character sets (Gojo, Naruto, Goku,
  Luffy, Sailor Moon, Iron Man, Spider-Man, Thor, Thanos, Venom and more).
  There are no earnable animations. Duplicate pulls refund coins. Opening a
  chest plays a cinematic reveal (skip with the button or Esc/Space/Enter), and
  the in-panel reveal card shows the saved reward after Continue or Skip. The
  collection book supports search and kind filters (Colour style,
  Full-character set, Headwear, Outfit, Extra). Unlocked styles, gear and
  full-character sets are equipped per bot in the bot editor's **Look** tab,
  which includes the **Customization Studio**: category tabs, search,
  rarity/name/owned sorting, pack and ownership filters, item details,
  favorites, locked-item try-on, mirror/zoom preview and saved outfits. Every
  new bot starts as the plain pink mascot. The Chests release is in **What's
  new** for the owner on the Plan page.
- **Work Center** — available from the main navigation. It includes tasks, plan
  checklists, live steering, question cards and approvals, timeline,
  deliverables, reports, AFK, Lock-In Mode, notification history, activity,
  **Agent Families** (children, Academy courses, delegation, parent review,
  growth and graduation) and **Achievements**. Child agents are available in
  normal Chats; notification history remains in Work Center without chat toasts
  or sounds.
- **Companion & sound polish** — every one of the 32 character sets has its own
  idle, pet and Easter-egg animation, bespoke normal/special return
  choreography, landing style and wall reaction (cling, kick, slide, bounce or
  phase, with wall-hit FX). Venom swings on symbiote tendrils instead of a web
  line; Spider-Man keeps the classic web tether. Trails, cast FX, portals,
  slashes, charge rings and afterimage echoes are included, along with
  drag/dock transitions and a calm/reduced-motion state. Nova ships 95
  synthesized sounds, 9 profile sound packs and 23 rig move/land cues, with
  volume and mute controls in Settings.
- **Agent Profile 2.0** ? the bot drawer has a Profile tab with stats,
  achievements, equipped items, recent activity and a memory manager to add,
  edit, delete, clear or export remembered facts.
- **Bots** - each has a name, tagline, instructions, model, private workspace
  folder, chat history and long-term memory. Five templates (Nova, Blank,
  Chief of Staff, Research Scout, Coder) plus 13 ready-made bots in the
  Templates marketplace. Colourful animated mascot avatars are generated from
  the bot id, and each bot can be customized with its own colour, shape, face,
  tagline, voice and connector access in the bot settings modal.
- **Bot drawer (Activity & Library)** — the bot profile opens as a floating
  slide-over drawer on the right (closed by default; open it from the header
  button, close with X, the backdrop, or Esc; your choice is remembered):
  avatar and name, **Activity** (Suggested actions, the Bot's computer card,
  Voice chat, recent activity) and **Library** (screenshots taken of the bot's
  computer, with search and preview).
- **Bot's computer** — every bot gets its own isolated virtual computer: its
  own desktop, wallpaper, files (`Desktop/Documents/Downloads`), terminal,
  browser, notes and settings apps, plus its own workspace. Watch the live
  screen from the panel card, open it full-screen, and **Take control** to use
  the keyboard and mouse yourself (Stop or double-tap Alt hands control back;
  Esc leaves the viewer). The browser is a real Chromium browser window: type
  a URL or search Google, open live websites, go back/forward/reload — right
  inside the bot's desktop. The bot can also use its computer through the
  `computer` and `use_app` tools. Bots treat their PC as the main place for
  hands-on work and use it regularly: besides explicit desktop, terminal,
  browser and screenshot asks, everyday "do it" requests — writing or editing
  a document, spreadsheet, presentation or PDF, organising files and folders,
  running tests/builds, researching something online, visiting a site — put
  the bot on its computer so you can watch. Casual conversation, jokes,
  advice, emails, plans, lists and pure explanations stay in chat.
- **Connect apps & per-bot accounts** — a catalog of 33 apps (1Password,
  Atlassian, Google Sheets/Docs/Drive/Calendar, Notion, OneDrive, Linear, Asana,
  Todoist, Airtable, Outlook Calendar, Gmail, Gmail (App Password), Slack,
  Discord, Telegram, Teams, Zoom, Figma, Canva, Miro, Spotify, GitHub, GitLab,
  Vercel, Supabase, Cloudflare, Sentry, Stripe, HubSpot, Intercom) across eight
  categories. Credentials are stored locally in `~/.noru/connectors.json`,
  multiple accounts per app are supported, and every bot can have its own
  private accounts plus choose which shared apps it may use. **Sign in with
  Google** once (OAuth in your own browser) to connect Gmail, Google Calendar,
  Google Drive, Google Docs and Google Sheets together, with automatic token
  refresh — or connect **Gmail (App Password)** with a Google App Password when
  you cannot create a Google Cloud project.
- **Bot templates** — the **Templates** tab (or "Bot templates ↗" inside
  Connect apps) opens a marketplace of ready-made bots with categories, search
  and one-click **Add**.
- **Voice chat & live calls** — pick one of eight voice presets (Rigel, Sal,
  Sirius, Ursa, Zagan, Zenith, Clavdia, Liora; **Liora** is the default warm,
  upbeat voice), preview each with on-device neural speech, and adjust speed
  (0.5×–2×) and language. Press **Call** on any solo bot (in the bot drawer's
  Voice chat section or next to its name in the chat header) for a full-screen
  live call: speak naturally, Nova transcribes you on-device with Whisper,
  answers with tools and speaks back in a neural voice, then listens again
  automatically. See [Live voice calls](#live-voice-calls).
- **Friendly personalities** — every bot is warm, encouraging and a little
  funny by default, with editable instructions, tagline and mascot.
- **Groups** — put two or more bots in a group chat. Every bot answers each
  message in turn with its own instructions, model, workspace and memory, and
  sees what teammates already said (replies are shown with sender avatars).
  Create and edit groups from the Groups tab in the sidebar.
- **Model** — one model powers every bot, group and routine. Click the model
  chip above the chat (or "Change in Settings" in a bot's editor) to open
  **Settings → Model** and choose `auto` (recommended), `smart` (Nova Plus Pro
  & Nova Business), a model from a connected provider, or a custom
  `provider:model` id.
- **Agent loop** - streaming tool calling: reads/writes/edits files, lists
  directories, runs shell commands, fetches URLs, searches earlier chats
  (`search_chat` / `read_chat`) and saves durable facts (`remember`). File
  tools (`read_file`, `write_file`, `edit_file`, `list_dir`, `shell`) are
  always offered in normal chats so bots can read and save skills, notes,
  scripts or data in their workspace whenever you ask - including follow-ups
  like "save that" - instead of reporting they have no file-write tool.
- **Chat history & long-term memory** — bots can read back through earlier
  messages, including parts of a long chat that scrolled out of the visible
  history window and earlier chats with the same bot. Before replying, bots
  auto-retrieve older messages that match the request, and they can call
  `search_chat` and `read_chat` to find and read around anything from
  "earlier", "last time", "we talked about…", "what did I say…" or "remember
  when…". Durable facts are remembered reliably: `remember` is always offered
  in normal chats, the prompt tells bots to save lasting facts as they come up,
  and clear self-disclosures ("my name is…", "I prefer…", "my birthday is…",
  explicit "remember…" / "don't forget…" notes) are captured automatically,
  deduplicated, stored in each bot's memory and mirrored to `MEMORY.md` in its
  workspace. Bots only see their own solo chats and group chats they belong to.
- **Only the real reply in chat** — hidden reasoning fields and inline think
  blocks are filtered out, failed provider attempts and pre-tool narration are
  cleared from the live view, and tool-call steps never render as answer
  bubbles. The chat shows only the final text the bot is sending.
- **Nova Cloud — the built-in bot with a great free plan, Nova Plus Pro & Nova
  Business** — four hosted, OpenAI-compatible models (`noru-1-lite`, `noru-1`,
  `noru-1-pro`, `noru-1-max`) served by the small gateway in `cloud/server.js`,
  plus per-bot **efficiency levels** (`low`, `medium`, `high`, `max`). Every install
  gets a genuinely good free plan (50K hosted tokens a day, unlimited BYOK,
  local models, bots, groups and tools — no Discord needed). **Nova Plus Pro**
  ($5/month) adds 500K hosted tokens a day, and **Nova Business** ($10/month)
  adds 1M hosted tokens a day; activation runs through the Nova Discord bot and
  owner whitelist, with legacy license keys as a fallback. See
  [Hosted model, plans & your own keys](#hosted-model-plans--your-own-keys).
- **Bring your own key — free & unlimited** — connect **Claude (Anthropic)**,
  OpenAI, Google Gemini, OpenRouter, Mistral, NVIDIA NIM, Cerebras, Groq,
  DeepSeek, Abacus.AI, local Ollama (no key) or any OpenAI-compatible endpoint
  (vLLM, LM Studio, llama.cpp). Keys talk straight to the provider; Nova never
  meters them. Anthropic uses the native Messages API (streaming + tool use).
- **Model pool** — `auto` tries your own keys first, then hosted Nova Cloud,
  then local Ollama, falling back automatically when a model is rate-limited
  or fails. Keys, base URLs and the auto pool live in **Settings → API keys**.
  If Nova Cloud's upstream account runs out of credits, Nova makes one hosted
  attempt, remembers a short provider-wide quota block instead of retrying
  every hosted tier (including on later steps and tool loops), and surfaces a
  single actionable card while still letting a local Ollama fallback answer.
  Free OpenRouter models can also hit the shared free-model rate/daily cap or
  have a transient upstream failure: those errors quietly fall back to the
  fast local model for that turn instead of showing an error card. This works
  for Auto, Smart and bots pinned directly to a `noru:*` model: once a local
  Ollama model is installed, pinned Nova Cloud choices answer through it
  during the quota block without calling the gateway or showing a card.
  Every `noru-*` tier and Auto/Smart local fallback prefers the fastest
  installed non-reasoning local model first (`qwen3.5:4b`) so bots reply in
  seconds; an always-thinking `deepseek-r1:latest` stays next in line as the
  stronger fallback if the fast model fails or returns an empty/truncated
  reply. A bot pinned directly to one Ollama model also tries the other
  installed local models when its first choice fails. Local models are ordered
  smallest 4–9B first, and thinking-capable non-DeepSeek models stay on the
  direct-answer path so a fallback turn cannot stall on hidden reasoning. Local
  fallbacks use a compact system prompt and an adaptive GPU-friendly context
  planner (8K first, stepping up to 12K/16K only when a prompt truly needs it;
  default ceiling 16K, override with `NORU_LOCAL_NUM_CTX`) instead of the old
  32K setting that spilled 8B weights out of an 8 GB GPU into CPU. Local tool
  turns use a plain JSON tool protocol so native tool schemas are not sent or
  counted in the local context budget; output is capped at 2048 tokens
  (including hidden reasoning) and plain-protocol sampling stays at 0.3 or
  lower so one slow generation cannot stall a chat for minutes. On ordinary
  turns the compact local prompt omits auto-recalled older chat snippets (they
  are still injected when the user explicitly refers back to an earlier chat);
  those snippets made small local models repeat tool calls or overthink.
  JSON-looking local output is held until the stream ends and validated, so
  tool calls never flash raw protocol JSON in chat (and streamed prose is not
  re-emitted when its cleaned final text has no trailing whitespace); an
  invented tool name (for example `reply`) gets one plain-text correction pass
  instead of being shown, a wrapper such as
  `{"tool":"none","args":{"response":"OK"}}` is unwrapped to its answer, and an
  echoed `[Tool result for ...]` marker is stripped from the final reply. If
  hidden reasoning runs past 20 seconds or 4000 characters without a visible
  reply, that attempt is aborted and the next installed local model answers; a
  local call that produces no streamed chunk at all is stopped after 45
  seconds. Local models other than DeepSeek-R1 also switch to the plain
  protocol (without optional thinking) when native tool schemas are too large
  for a GPU-friendly context.
- **Smart routing (Nova Plus Pro & Nova Business)** — the **Smart** choice in
  **Settings → Model** (pseudo-model id `smart`) inspects each task and each
  step, scores every connected model by strengths and speed, and switches
  models mid-task — for example planning and calling tools with a fast model,
  then synthesizing with a stronger one. It falls back to the next-best model
  if one fails. See
  [Smart routing](#smart-routing-task-aware-model-switching).
- **Plan & usage** — the **Plan & usage** tab in **Settings** shows today's
  hosted token usage, the Free plan, Nova Plus Pro ($5/month), Nova Business
  ($10/month) and how to activate them through the Nova Discord bot. Legacy
  license keys still work as a fallback. When a hosted limit is hit, the chat
  shows an upgrade card with one-click buttons to compare plans or connect a
  key. If the gateway's upstream account is out of credits, the card says this
  is not a limit on the user's Nova plan and offers **Switch model in
  Settings** and **Use your own key — free** (no misleading **Compare plans**
  button). If a bot is saved on **Smart** after the plan lapses, the card is
  `Smart needs Nova Plus Pro or Business` with **Compare plans** and
  **Switch model in Settings** buttons (no model call is made).

- **Settings: Devices, Browser, Obsidian & Usage** — four more screens in
  **Settings**: **Devices** (enable device tools, live detection of iOS
  simulator, Android `adb` and Maestro, one-click Maestro install, tool
  approval Ask/Always), **Browser** (built-in browser or system Chrome, custom
  home page, approval Ask/Always, clear all browsing data, and a Connected
  sites sign-in manager where sensitive sites start blocked), **Obsidian**
  (install the app, see every vault on this computer, switch the active vault
  with Use, open vaults in Obsidian, and create a new vault in one click) and
  **Usage** (hosted credits with reset, 30-day request/token activity chart
  and a per-model breakdown from a local usage ledger merged with cloud usage).
  See [Settings: Devices, Browser, Obsidian & Usage](#settings-devices-browser-obsidian--usage).
- **Routines** — run a prompt on demand, every N minutes, or daily. Every run
  gets its own session and record. Routines fire while the app is open.
- **Built-in abilities** — no plugin system needed: Obsidian vaults (install
  Obsidian, open a vault and edit notes), Nova Notes, Text Toolkit, Unit Converter,
  Weather, Web Reader, Wikipedia, Date & Time, Color, Roblox Studio and per-bot
  accounts are built straight into the bot and offered only when your message is
  about that kind of task. See [Built-in abilities](#built-in-abilities).
- **Permissions** — `full access` (tools run immediately) or `ask first`
  (writes, edits and shell need approval in the chat). Routines always run
  unattended.
- **Command palette** — `ctrl+k` to switch bots or groups, customize them,
  change the chat's model, open panels, or type `provider:model` to pin the
  current bot (or whole group).

- **Quick start** — run `node cli.js start` for a web server (`http://localhost:4747`), or `node cli.js agent` for an isolated agent.

## Layout

```
electron/
  main.js       desktop shell: window, embedded server, external links, Chrome/clear-data IPC
  preload.cjs   contextBridge window.NovaDesktop (isDesktop, clearBrowserData, openChrome, update)
  updater.js    app updates: verified downloads (temp nova-update), SHA-256, silent install + relaunch helper
server/
  index.js      HTTP API + SSE chat stream (started in-process by Electron)
  version.js    semver parse/compare helpers used to order app updates
  update.js     app update check: reads the gateway manifest and compares versions
  agent.js      the loop: model -> tool calls -> results -> repeat
  smart.js      Smart routing: plan gate, model profiles, task inspection, per-step scoring, fallback
  providers.js  OpenAI-compatible client, catalogs, auto pool, cooldowns
  tools.js      file / shell / fetch / memory / chat-history tools (confined to workspace)
  chat-history.js  search_chat + read_chat + auto-recall for older/other-chat messages
  memory.js     long-term memory: rememberFact dedupe, auto-extracted durable facts, MEMORY.md
  builtins.js   built-in abilities: Obsidian, notes, text, units, weather, web, wiki, time, color, Roblox
  bot-accounts.js  my_accounts tool + prompt guidance for per-bot app accounts
  roblox-bridge.js    loopback bridge for the Roblox Studio companion Studio plugin
  computers.js  per-bot virtual computer: desktop state, apps, files, library, tools, browse policy
  devices.js    iOS simulator / Android adb / Maestro detection, Java 17+ check, Maestro installer, device tools
  browser-sites.js  connected-site registry, sensitive-site heuristic, browse allow/block policy
  usage.js      local 90-day per-model usage ledger + cloud usage merge for the Usage screen
  connectors.js 33-app connector catalog, per-bot accounts, connector tools
  gmail-app-password.js  Gmail over IMAP/SMTP with a Google App Password (zero-dependency client)
  google-oauth.js  Google OAuth 2.0 (loopback + PKCE), local client store, token refresh
  voice.js      live-call speech-to-text: custom/Groq/OpenAI, local Whisper, Windows helper
  tts.js        live-call neural text-to-speech: warm local Piper workers + cache
  marketplace.js  bot templates for the Templates marketplace
  prompt.js     system prompt assembly
  routines.js   scheduler + run records
  store.js      config, state, templates, voices, provider registry
  billing.js    plan info, hosted usage, license activation (talks to cloud)
  util.js       atomic writes, path confinement, SSE helper
cloud/
  server.js     Nova Cloud gateway: hosted model + free/Plus/Business quotas + licenses + owner/feature/grant admin API + app update manifest/download
  features.js   release log & feature visibility registry (owner-only → everyone), source of truth for feature gating
  presence.js   live app presence heartbeats → CCU, peak-today and "who's online" summaries
  grants.js     bonus hosted-token and Chests-coin grants (never expire by days, stay until used up / synced once; FIFO spend, revoke)
  discord.js    Discord bot: linking, whitelist store, message XP + fun level roles, welcome messages, /connect /status /rank /leaderboard /levels /whitelist /unwhitelist /give /givecoins /welcome /help
public/
  index.html    shell: icon rail, unified Chats pane, chat, bot drawer, overlays
  style.css     roomy workspace skin, bot drawer/modal and call overlay styles
  app.js        UI (vanilla JS, no framework)
  look.js       mascot look system: palettes, cosmetics, rare gear rendering, greeting acts
  chests.js     chest catalog, tiers, odds, coin wallet + loot helpers and ownership guard
  computer.html live desktop for a bot's computer (embed + full-screen)
  computer.js   desktop renderer: windows, taskbar, files, terminal, browser, notes
  browser-start.html  new-tab page inside the bot's real browser
  webhost.js    hosts live browser <webview>s above the full-screen viewer
vendor/
  whisper/      local whisper.cpp CLI + ggml-base.en-q5_1 model (bundled)
  tts/piper/    local Piper engine + espeak-ng data (bundled)
  tts/voices/   compact ONNX neural voices (kristin, norman; bundled)
build/          app icon (png + ico)
scripts/        icon generator
```

**Nova** lives in `~/.noru/`:

- `config.json` — provider keys, settings, billing (`deviceId` for the free
  hosted allowance, `licenseKey` for Plus)
- `state.json` - bots, groups, chats, routines, run records and the chests
  wallet (`chests.coins`, `opened`, `owned`, `history`) plus `claimedCoinGrants`
  (cloud coin-grant ids already credited locally)
- `workspace/<bot-id>/` — each bot's files (`MEMORY.md` mirrors its long-term memory)
- `notes.json` — quick local notes from Nova Notes (separate from Obsidian)
- `obsidian.json` — chosen Obsidian vault and preferences
- `computers/<bot-id>/` — each bot's computer: `desktop.json` (power,
  wallpaper, windows, controller), `activity.json`, `library.json`, screenshot
  snapshots and the `Desktop/`, `Documents/`, `Downloads/` folders
- `connectors.json` — connected app accounts (shared and per-bot `botId` accounts)
  and their credentials (0600, local only)
- `oauth.json` — your Google OAuth desktop client (client ID + secret) used by
  the one-click Google sign-in (0600, local only)
- `voice/tts-cache/` — cached neural speech clips (WAV, capped at 240 files)
- `voice/sapi-listen.ps1` — generated on demand when the fallback Windows
  speech engine is used for a live call
- `browser-sites.json` — connected sites registry for the bots' browser
  (`host`, `allowed`, `sensitive`, source and timestamps)
- `usage.json` — local usage ledger: per-UTC-day requests, tokens and per-model
  counts (90 days kept; the Usage screen shows the last 30)
- `tools/maestro/` — Maestro installed from **Settings → Devices** (`current/`
  holds the extracted CLI, `install.json` records version and install time)

## Built-in abilities

Nova has no plugin system. The abilities bots need are built in, grouped by
task, and offered to the model only when your message is about that kind of
work — casual chat stays tool-free and there is nothing to install or manage.

- **Obsidian vaults** — connect once and every bot can use your real vault
  with no setup talk in chat. **Settings → Obsidian** shows whether Obsidian
  is installed, lists every vault it can find (registered vaults plus common
  `Documents/Obsidian` folders), marks the active vault, and has **Use**,
  **Open in Obsidian**, **Create vault** and **Install Obsidian** actions.
  A bot can do the same on its own: `obsidian_status` first, then
  `obsidian_install` if the app is missing, `obsidian_use_vault` /
  `obsidian_create_vault` / `obsidian_open_vault`, then
  `obsidian_list_notes`, `obsidian_read_note`, `obsidian_search_notes`,
  `obsidian_write_note` and `obsidian_daily_note` to list, read, search,
  create or append Markdown notes and the daily note. Note paths stay inside
  the selected vault and the bot reads a note before overwriting it.
  Asking about Obsidian, a vault, a daily note or a "second brain" always
  offers these tools; everyday note requests ("write a note about the trip",
  "search my notes for…", "add this to my journal") go straight to Obsidian
  when Obsidian or a vault exists on this computer. Quick notes ("save a
  quick note", "Nova Notes") still go to Nova Notes, and so does ordinary
  note talk on a computer with no Obsidian set up. Vault preferences live in
  `~/.noru/obsidian.json`.
- **Nova Notes** — quick local notes (add, list, search, delete) kept in
  `~/.noru/notes.json`, separate from Obsidian.
- **Text Toolkit** — word/character counts, case transforms and URL slugs.
- **Unit Converter** — length, mass, temperature, volume, data, speed and time.
- **Weather** — current conditions and forecasts from Open-Meteo (no key).
- **Web Reader** — fetch a URL and return its readable text.
- **Wikipedia** — article summaries and search results.
- **Date & Time** — current time in any IANA zone and exact day counts.
- **Color** — convert between hex, rgb() and hsl() and build palettes.
- **Roblox Studio** — status, install the companion Studio plugin, list
  plugins and places, save Luau scripts into a project folder, and send commands
  (ping, tree, get/set objects, create parts/scripts, delete, select) to a
  running Studio session over a loopback bridge.
- **My accounts** — list the app accounts a bot may use (its own plus
  accounts you share with it) and select the active account for each app.

Built-in tools that write files, install software or change external state
follow the chat permission mode: in **ask first** mode they wait for approval
just like other tools. Older `~/.noru/plugins/` folders from previous versions
are ignored and left untouched.

## Bots, computers & apps

The **Chats** workspace on the left brings bots and conversations together: a
**Your bots** card grid (with **+ New bot**) and **Recent chats**. Selecting a
bot opens its chat and its profile is available in a floating slide-over
**drawer** on the right (closed by default; toggle it from the header button
next to the pencil, close it with X, the backdrop, or Esc; the choice is
remembered):

- **Activity** — Suggested actions (Create a routine, Add to meeting — Hide
  hides the card), the **Computer** card with a live thumbnail of the bot's
  screen and its Asleep/Awake state, **Voice chat**, and **Recent activity**
  (chats, routines, computer sessions, connector use, files, screenshots).
- **Library** — every screenshot taken of the bot's computer, with search,
  preview and delete. Press the camera button to capture the current screen.

Clicking the computer card opens the full-screen **Bot's computer** viewer:
a short "Connecting" moment, then the live desktop. **Take control** hands you
the keyboard and mouse (open apps from the taskbar/start menu, drag windows,
run terminal commands, browse, edit notes, change wallpaper); **Stop** or
double-tap **Alt** gives control back to the bot, and **Esc** (or the red end
button) leaves the viewer. While someone controls the computer, the bot's own
computer/input tools are locked out.

Each bot's computer is isolated in `~/.noru/computers/<bot-id>/`:

- `desktop.json` — power (`awake` / `asleep`), wallpaper (`flow`, `dusk`,
  `aurora`, `ocean`, `ember`, `forest`), open windows, who controls it
- `activity.json` — recent activity (capped at 200 entries)
- `library.json` + SVG snapshots — the screenshot library
- `Desktop/`, `Documents/`, `Downloads/` — the computer's file system
  (seeded with `Desktop/welcome.txt`)

Computers fall asleep automatically after idling. Deleting a bot removes its
computer.

**Regular computer use** — the bot's prompt treats its computer as the main
place for hands-on work, not just an explicit "on your computer" request. The
`computer` tool stays out of casual chat (greetings, jokes, poems, stories,
advice, explanations, "write an email", "make a plan", "write a report",
"make a list"), but hands-on asks use it: writing/creating/saving/editing/
renaming/organising documents, spreadsheets, presentations, PDFs, scripts,
code, projects, files and folders, running tests/builds/servers, researching
or checking something online, "google …" (Google Docs/Sheets/Slides/Drive/
Calendar/Gmail stay app connectors), visiting a domain, or playing music.
When the computer is offered, the bot is told to use it regularly — open the
right app, run watchable Terminal commands, use the Browser, type notes or
checklists into Notes, and end visible work with a screenshot to the Library —
and to prefer showing the work on its computer when unsure whether the user
wants to watch. Browser-control, approval and sandbox rules are unchanged.

**Connectors & per-bot accounts** — `Connect apps` (in the bot settings
modal, or from the command palette) opens the catalog of 33 apps. Credentials
are stored locally in `~/.noru/connectors.json`, multiple accounts per app are
supported, and secrets stay masked in the UI.

Every bot can have its own accounts. When you open **Connect apps** from a bot's
**Apps & accounts** section, accounts connected there are owned by that bot
(`botId`) and stay private to it; other bots never see them. In the bot editor
you can switch each connected app on or off for that bot, choose the default
account when an app has several, and toggle **Your own connectors are also used
by this Bot** to share your own accounts with it. The bot can inspect its
available accounts and switch the active one itself with the built-in
`my_accounts` tool; connector tools always use the active account.
Disconnecting a bot-owned account removes it only for that bot.

Bots cannot sign up for real Google, email or other service accounts by
themselves — those services require your own sign-in and consent. If a bot has
no account for an app, it explains kindly and points you to **Bot Settings →
Apps & accounts → Connect apps**; it never asks for passwords in chat or
pretends an account exists.
**Real browser** — the Browser app on a bot's computer is a real Chromium
browser, not a text mock. The new-tab page (`/browser-start.html`) has a Google
search box and shortcuts (Gmail, Drive, Calendar, Docs, Sheets, YouTube,
GitHub, Wikipedia, Reddit, Hacker News, Maps, …); typing a URL or bare domain
in the address bar opens the live site, anything else searches Google, and
back / forward / reload work as usual. The live page runs in a hardened
`<webview>` (sandboxed, no Node access, own persistent session
`persist:nova-web` with a clean desktop Chrome user agent) that the app window
hosts above the full-screen viewer (`public/webhost.js`). It exists only in
the full viewer: the small panel thumbnail and plain web clients fall back to
the server-fetched readable text. Pages the bot opens (`computer` tools or
`POST …/computer/browse`) load in the same browser window, and in watch mode
clicks pass through to the desktop until you **Take control**. URL, title and
loading state sync back into `desktop.json` (with a `Visited <host>` activity
entry when the host changes); when the computer is asleep or another window
covers the browser, the live page hides and the text view shows through.
Live pages share the regular web session, so sites you sign in to (inside the
bot's browser) stay signed in there.

**Google sign-in** — the Google band at the top of **Connect apps** connects
all five Google apps (Gmail, Google Calendar, Google Drive, Google Docs,
Google Sheets) with one sign-in. Nova runs the standard OAuth 2.0 loopback
flow with PKCE: consent happens in your system browser, the callback lands on
an ephemeral `127.0.0.1` port, and tokens are stored locally per app in
`~/.noru/connectors.json`. Access tokens refresh automatically shortly before
they expire, so the Google tools keep working. The first time, add your own
free Google OAuth client (Desktop app type) from the Google Cloud Console —
it is saved locally in `~/.noru/oauth.json` (0600) and never leaves your
machine. Pasting a manual access token per app is still available as a
fallback, and **Manage → Disconnect Google** unlinks the five apps (keeping
the client for next time).

**Gmail with an App Password (no Google Cloud project)** — if you can't create
a Google Cloud OAuth client (for example, the Google account is too new or
managed by a parent), connect **Gmail (App Password)** instead. It needs no
client ID, no billing and no Cloud project: turn on 2-Step Verification for the
Google account, create a 16-letter App Password at
[myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords),
then open **Connect apps → Gmail (App Password)** (also offered from the Google
band) and paste the Gmail address plus the App Password; spaces in the App
Password are fine. Nova talks to `imap.gmail.com` and `smtp.gmail.com` directly
with a small built-in client and offers the same `list_messages`,
`get_message` and `send_email` tools as the OAuth Gmail app. If your account
has IMAP turned off, enable it in Gmail → Settings → Forwarding and POP/IMAP.
The App Password is stored only in `~/.noru/connectors.json` like other app
credentials; revoke it any time from the same Google page. Per-bot accounts
work the same way — connect it from a bot's **Apps & accounts** section to give
that bot its own mailbox, and add another account if several bots each need
their own Gmail.

**Bot templates** — the **Templates** rail tab (or "Bot templates ↗" in
Connect apps) lists ready-made bots with categories, search and one-click
**Add**, which installs a new bot with its instructions, appearance, voice and
suggested apps.

**Voices** — eight neural voice presets (Rigel, Sal, Sirius, Ursa, Zagan,
Zenith, Clavdia, Liora) rendered on-device by bundled Piper models, with speed
0.5×–2×. Think of them as eight characters over two compact neural voices
(Kristin and Norman) with different pace and warmth; **Liora** is the default
bright, friendly voice. The picker previews each voice with real neural speech
and remembers your language choice. Press **Call** (in the Voice chat card or
the chat header) to start a live call — see [Live voice calls](#live-voice-calls).

### Chat history & memory

Every normal chat turn offers three always-on tools in addition to the task
tools for the message:

- `search_chat` (`query`, optional `scope: "all" | "current"`, `session_id`,
  `limit`) — searches earlier messages in the current conversation and every
  earlier chat with that bot, including messages that scrolled out of the
  visible history window. Empty query lists recent messages. Results include
  the chat title, `session_id`, message index, date, speaker and a snippet.
- `read_chat` (`session_id?`, `index?`, `before?`, `limit?`) — reads messages
  around a search match, pages backwards (`before`), or shows the latest
  messages of a chat (defaults to the current one).
- `remember` (`text`) — appends a durable fact unless an equivalent memory
  already exists (`already in memory: …`); saves are mirrored to
  `~/.noru/workspace/<bot-id>/MEMORY.md`.

The model never needs to ask the user to repeat something. The `## Chat history`
prompt section tells it to use `search_chat`/`read_chat` for references such as
"earlier", "last time", "we talked about…", "what did I say…" and "remember
when…". In addition, `server/chat-history.js` auto-retrieves a short
`## Earlier chat history (auto-retrieved)` section before the model runs:
messages trimmed out of the visible window (or matching older messages in the
current chat when the request clearly refers back) and matching messages from
the bot's other chats. The turn currently being sent is always excluded.

**What a bot can read.** Only chats it is part of: its own solo chats
(`session.botId === bot.id`), the current conversation, and group chats whose
group includes the bot (`group.botIds`). Other bots' private chats and groups
the bot is not in are never searched or returned. Routine sessions
(`isRoutine`) sessions are not chat history; they are skipped everywhere.
Closed tool surfaces (`onlyExtraTools`) never get chat-history or memory tools,
prompt guidance or auto-recall.

**Memory.** A bot's memory is the plain newline list shown under `## Memory`
in its prompt. Besides the `remember` tool, clear durable self-disclosures in
user messages are extracted automatically before the model is called (so they
are already in that turn's prompt and no tool round-trip is needed): name,
people and pets, birthdays, location, work, allergies/diet, strong
preferences, ongoing projects and "from now on…" instructions, plus explicit
"remember…" / "don't forget…" / "note that…" notes. Small talk, questions,
passing reactions ("I like it"), recall questions ("remember when…") and
one-off requests are ignored by automatic extraction. Facts are deduplicated,
capped at 200 (newest kept), and stored in `bot.memory` / `MEMORY.md`.
Automatic extraction is skipped for routines (`autoRemember: false`). The bot
drawer's **Profile** tab includes a memory manager
(`GET/POST/PATCH/DELETE /api/bots/:id/memory`) to add, edit, delete, clear or
export facts; the bot can also always be asked to remember or recall something
in chat.

### Live voice calls

Any solo bot can be called live. Press **Call Nova** in the bot drawer's Voice
chat section or the phone button beside the bot's name in the chat header to
open the full-screen call screen (Esc or End hangs up). It is a continuous
conversation loop:

1. **Listen** — Nova listens to your microphone while the call is open and
   shows what it hears as live captions.
2. **Think** — when you pause, your words go to the bot as a normal chat turn
   (`voice: true`), so it keeps its instructions, memory, tools, built-in abilities and
   connected apps. Its reply streams into the bot caption.
3. **Speak** — the reply is spoken in the bot's chosen neural voice (speed and
   language come from the voice picker), then the mic resumes listening
   automatically. Your words and the bot's reply are saved in the bot's solo
   chat, so you can read — or continue — the call transcript in chat
   afterwards.

The call screen has live captions for both sides, a call timer, a mic meter,
**Mute** (holds the mic and ignores new speech until you unmute), **Speaker**
(silences speech output and skips ahead to listening), **Interrupt** (stops a
reply in progress and listens again) and **End**. Listening pauses while the
bot is thinking or speaking, so the bot never hears itself.

Speech-to-text is picked automatically, best first:

| Engine | When it is used | Audio path |
| --- | --- | --- |
| Custom | `NORU_STT_URL` is set — any OpenAI-compatible `POST …/audio/transcriptions` (optional `NORU_STT_API_KEY`, model in `NORU_STT_MODEL`, default `whisper-1`) | The renderer records each utterance with AudioWorklet voice-activity detection and posts 16 kHz WAV to `POST /api/voice/transcribe`, which forwards it upstream |
| Groq | a Groq API key is saved in **Models** (default model `whisper-large-v3-turbo`) | Same pull path via Groq's Whisper endpoint |
| OpenAI | an OpenAI API key is saved in **Models** (default model `gpt-4o-mini-transcribe`) | Same pull path via OpenAI's transcription endpoint |
| Local | nothing configured, on Windows with the bundled engine present — **on-device whisper.cpp** (`ggml-base.en-q5_1`, no key, no network) | Renderer captures PCM through an AudioWorklet tap, trims by voice activity and sends WAV to `POST /api/voice/transcribe` |
| Windows | bundled engine missing — fallback built-in Windows speech recognition (System.Speech / SAPI) on Windows | A long-lived PowerShell helper (`~/.noru/voice/sapi-listen.ps1`) streams partial and final phrases over SSE |

The local Whisper engine works out of the box and is the default on Windows;
saving a Groq (free tier) or OpenAI key in **Models** upgrades to their hosted
Whisper models, and `NORU_STT_URL` lets you point at any compatible endpoint.
The Windows SAPI fallback needs no key or network, but its accuracy is lower
and it is best for clear English speech in a quiet room. It uses the classic
desktop recognizer (`System.Speech`), so it does not depend on Windows'
online-speech privacy toggle. The Windows helper starts on the first call,
pauses when muted or while the bot speaks, and exits shortly after the call
ends (or 90 seconds after being paused), so no microphone helper is left
running.

**Text-to-speech** is local neural speech too: the bundled Piper engine keeps a
warm worker per voice preset, applies each preset's pace/warmth, and caches
clips in `~/.noru/voice/tts-cache/` so repeated phrases play instantly. The
renderer prefetches the next sentence while the current one plays, strips
markdown/URLs/emoji, applies the picker's speed in real time without changing
pitch, and falls back to the browser's speech voices only if the neural engine
is unavailable. `npm run dist` bundles both engines and models under
`resources/whisper` and `resources/tts`.

REST API:

- `GET /api/voice/status` — `{ available, engine, mode, label, detail,
  listening, active, helper, lastError, tts: { available, engine, label,
  detail, voices } }`
- `GET /api/voice/events` — SSE stream of `{ type: "voice", event: "state" |
  "listening" | "paused" | "partial" | "final" | "error", … }`
- `POST /api/voice/listen` — `{ on: true | false, stop? }` starts or pauses
  listening (push helper or pull recording); `POST /api/voice/hangup` ends the
  call and releases the mic helper
- `POST /api/voice/transcribe` — raw audio body (e.g. `audio/webm` or
  `audio/wav`) and optional `?language=en`, returns `{ text, engine, model }`
  (pull engines only)
- `POST /api/voice/tts` — `{ text, voice?, lang? }` returns `audio/wav` from
  the local neural voice engine (`400`/`422` errors for empty text, unknown
  voice, or unsupported language)
- `POST /api/chat` accepts `{ sessionId, text, voice: true }` to add the
  live-call guidance to the system prompt (short spoken sentences, plain text)
- Every accepted `POST /api/chat` message earns **10 coins** before the reply
  starts (only when the chests feature is enabled for the caller) and streams
  a `{ "type": "coins", "earned": 10, "coins": <total> }` SSE event alongside
  the usual reply events. Invalid/empty messages earn nothing.
- `GET /api/chests` (owner-only) returns the chest wallet and catalog:
  `{ chests: { coins, opened, owned, history, tiers, catalog, rarities,
  rarityOrder, groups, coinsPerMessage, baseActs } }`. `POST /api/chests/open`
  with `{ chestId }` spends the chest's coins and returns
  `{ ok, chest, item, duplicate, refund, spent, chests }`; opening without
  enough coins is `400 not_enough_coins` and an unknown chest is
  `404 unknown_chest`. Each chest drops only from its own pool; duplicate
  drops are refunded rather than added twice. Colour styles (`style`),
  full-character sets (`character`), collectible headwear, outfits and extras
  are enforced server-side against `chests.owned` on bot create,
  `PATCH /api/bots/:id` and marketplace installs. An owned full-character set
  may use its own preset pieces while equipped; a stale or unearned `act` is
  reset to `auto`. For non-owners `/api/chests` and `/api/chests/open` return
  `403` (`owner_only` / `feature_locked`) and `/api/state` sends
  `chests: null`. The gate fails closed when the gateway is unreachable. While
  chests are enabled, `GET /api/state` and `GET /api/chests` sync active cloud
  coin grants from `/v1/me` into the local Chests wallet once per grant id.

REST API (bots, computers, apps):

- `GET /api/bots/:id/computer`, `POST …/wake`, `…/sleep`, `…/control`
  (`{ "action": "take" | "release" }`), `…/input`, `…/open`, `…/terminal`,
  `…/browse`, `…/browser-state` (live browser sync: `{ "url", "title",
  "loading", "text" }`), `…/wallpaper`, `…/screenshot`, `…/files`, `…/file`
  (GET/POST), `GET …/events` (SSE: `computer`, `activity`, `library`)
- `GET /api/bots/:id/activity?limit=`, `GET /api/bots/:id/library`,
  `DELETE /api/bots/:id/library/:itemId`
- `GET /api/connectors[?botId=]` — catalog with connected accounts; pass a bot id
  to see only that bot's own accounts (no id shows the shared/global view)
- `POST /api/connectors/:id/connect` — `{ credentials, label?, accountId?, botId? }`;
  with `botId` the account is owned by that bot, otherwise it is shared
- `DELETE /api/connectors/:id(?account=&botId=)` — removes one account or all
  accounts for the app; a `botId` scope only touches that bot's accounts
- `GET /api/oauth/google[?botId=]`, `POST /api/oauth/google/client`,
  `DELETE /api/oauth/google/client`, `POST /api/oauth/google/start` (`{ botId? }`),
  `GET /api/oauth/google/flow?state=`, `POST /api/oauth/google/disconnect`
  (`{ botId?, accountId? }`) — Google sign-in can connect accounts for a
  specific bot as well as your shared accounts
- `GET /api/marketplace?q=&category=`, `POST /api/marketplace/:id/install`
- `GET /api/state` includes `voices`, `connectors`, `marketplace`,
  `chests` and `deviceName`; bots gain `voice`, `voiceSpeed`, `connectors`,
  `activeAccounts`, `shareOwnConnectors`
- `POST /api/bots` and `PATCH /api/bots/:id` accept `activeAccounts`
  (`{ "<app-id>": "<account-id>" }`) to pick the default account per app

## Hosted model, plans & your own keys

Nova starts with a genuinely great free plan, and Pro is there when you want more:

1. **Free plan ($0 forever, no Discord needed).** In **Models**, paste a key
   for Claude (Anthropic), OpenAI, Gemini, OpenRouter, Groq, etc. — or run
   local Ollama with no key. The key goes straight from your machine to that
   provider and is never metered. The free plan also includes bots, groups,
   routines, memory, workspace tools and a daily hosted token budget.
2. **Nova Cloud — daily token budget, more with Nova Plus Pro.** The built-in
   hosted models include the **Nova 1** line (**Nova 1 Lite**, **Nova 1**,
   **Nova 1 Pro**, **Nova 1 Max** — from fastest/lightest to deepest/smartest)
   and the newer **Nova 2** line: **Nova 2 Swift** (`noru-2-swift`, instant
   lightweight answers and tool calls), **Nova 2 Prism** (`noru-2-prism`,
   balanced multimodal model with vision and tools) and **Nova 2 Sage**
   (`noru-2-sage`, long-context deep reasoning). They are served by the
   gateway's upstream models when configured, or quietly backed by local
   Ollama models otherwise. On an OpenRouter upstream (the recommended free
   setup), each tier maps by default to a different best free/fast model —
   **Lite → NVIDIA Nemotron 3.5 Lightning**, **Nova 1 → Particle-1**, **Pro →
   Prime Intellect INTELLECT-4**, **Max → NVIDIA Nemotron 3.5 Super VL**,
   **Swift → Liquid LFM-3 1.7B**, **Prism → Google Gemma-4 26B A4B**, **Sage →
   Z.AI GLM-5.3** (`:free` variants, all with tool calling and no per-token
   cost; override per tier with `NORU_UPSTREAM_MODEL_LITE`, `NORU_UPSTREAM_MODEL`,
   `NORU_UPSTREAM_MODEL_PRO`, `NORU_UPSTREAM_MODEL_MAX`,
   `NORU_UPSTREAM_MODEL_SWIFT`, `NORU_UPSTREAM_MODEL_PRISM`,
   `NORU_UPSTREAM_MODEL_SAGE`). The app's local Ollama fallback prefers the fast
   non-reasoning `qwen3.5:4b` first and `deepseek-r1:latest` second; older local
   preferences remain as fallbacks (`llama3.2:3b`, `qwen3.8:27b`,
   `qwen4:latest`, `gemma4:12b`).
   Hosted usage is metered in **tokens**, not messages: each request costs its
   prompt + reply tokens, so bigger tasks, longer chats and longer answers use
   more of the daily budget. Budgets reset daily at midnight UTC. Each install
   (`deviceId`) gets `NORU_FREE_TOKENS` hosted tokens a day (default **50,000**)
   on the free plan. **Nova Plus Pro** is **$5/month** and adds a lot more:
   `NORU_PLUS_TOKENS` hosted tokens a day (default **500,000**, 10× Free), the
   hosted models across every chat, group and routine, and priority access to
   new Pro features. **Nova Business** is **$10/month** for power users, teams
   and heavy daily workloads: `NORU_BUSINESS_TOKENS` hosted tokens a day
   (default **1,000,000**, 20× Free / 2× Plus) with the same models and
   everything in Plus. Activation is handled through Discord (link in Plan &
   access, then `/connect` and owner `/whitelist`, adding `plan:business` for
   Business); legacy license keys still work as a fallback. When the budget runs
   out the chat shows an upgrade card with options to compare plans or connect
   your own key. The server owner can also gift **bonus hosted tokens** (via
   `/give` in Discord or the Owner console → Grants) and **bonus coins** (via
   `/givecoins` or Owner console → Grants → Give bonus coins) for giveaways
   and support credits; bonus tokens stack on top of the daily allowance, are
   only spent after it runs out, and **never expire by days** — recipients keep
   them until they run out (or the owner revokes what's left). Bonus coins sit
   on the gateway until the recipient's app claims them into its Chests wallet.
   The **owner
   account** (the linked Discord id that matches the gateway owner) is
   **unlimited**: hosted requests never hit a daily cap, quota error or output
   clamp, no matter which plan is active or how many tokens were used. Usage is
   still counted for the Owner console stats, bonus grants are never drained
   for the owner, and **Plan & access** shows **∞ Unlimited — Owner account**.
3. **Bot efficiency levels — more tokens, smarter answers.** Every bot has an
   **Efficiency** setting in its editor: **Low**, **Medium** (default),
   **High** and **Max**. Higher levels deliberately use more tokens and effort:
   reply budget grows from 512 → 1,536 → 4,096 → 8,192 tokens, the history
   window and tool-step limit scale up, the system prompt asks for deeper
   checking and rigor, and thinking-capable local Ollama models get native
   reasoning at High/Max. Hosted usage is scaled per efficiency level by the
   gateway (0.5× / 1× / 1.5× / 2×), so Low stretches a daily budget while Max
   spends it faster. Requests that omit efficiency keep the legacy 1× meter.
   In `auto` mode efficiency also picks the starting hosted tier: Low starts at
   Nova 1 Lite, High at Nova 1 Pro, Max at Nova 1 Max, and Medium keeps the
   standard pool order. In `smart` mode efficiency tilts the routing weights:
   Low favours speed and cheap quick turns, High and Max favour the strongest
   reasoning model at every step.
4. **Smart routing (Nova Plus Pro & Nova Business).** Choose **Smart** right
   after **Auto** in **Settings → Model** (or enter `smart` as a custom model
   id) and Nova inspects each task, scores every connected model by strengths
   and speed, and switches models mid-task. See
   [Smart routing](#smart-routing-task-aware-model-switching).

### Smart routing (task-aware model switching)

**Smart** is a routing pseudo-model (id `smart`), not a single LLM. It is
available only on **Nova Plus Pro** and **Nova Business**. In **Settings →
Model** it sits directly after **Auto** in the Recommended section with a
**Plus & Business** pill. On Free (or when the gateway is offline / the license
is invalid) the card is shown locked with a padlock; clicking it shows a toast
and opens the plan comparison instead of selecting it.

Every turn Smart inspects the message and the tools offered for it (quick
chat, coding, research, writing, reasoning, app/connector or general tasks,
plus complexity and workspace / web / app flags), gives each connected model a
profile (smarts, speed, coding, reasoning, writing, tools, long-context
handling, context window, strengths and weaknesses) and ranks the pool for the
current step:

- **Step 0 (planning / tool use)** weights tool reliability and fast
  iteration, so a quick strong model (for example Claude Sonnet or Nova 1)
  usually plans and calls tools.
- **Later steps (synthesis / review)** shift weight toward reasoning and long
  context, so Smart can switch mid-task to the strongest fit (for example
  Nova 1 Max or Claude Opus); tool errors push it toward more careful models.
- **Task tweaks**: quick chats pick speed, coding picks coding + tools,
  writing picks writing, research picks web/context breadth, reasoning picks
  deep thinking. Per-bot **efficiency** tilts the weights too — Low favours
  speed, High and Max favour stronger reasoning models.
- **Pool preferences**: your own API keys, then hosted Nova Cloud, then local
  Ollama; raw local Ollama gets a small penalty when a hosted model is
  available, and only models whose context window fits the conversation are
  considered.

Each step streams a `model` SSE event with `smart: true`, `reason`, `switched`
and `from`, and the chat status line shows `smart → provider/model` (hover for
the reason). The transcript records the model that produced each step. If a
chosen model fails, Smart notes the failure, emits a friendly notice and
continues with the next-best model for the rest of the turn (the failed model
is not retried in that turn).

The plan gate is enforced on the server: on Free, `POST /api/settings`
(explicitly selecting `smart` from another model), `POST /api/bots`,
`PATCH /api/bots/:id` and marketplace install return
`403 { "error": "…", "code": "plan_required", "plan": "free" }`. A bot left
on `smart` after a plan lapses does not call a model: the turn emits and
persists a `plan_required` upgrade card (`Smart needs Nova Plus Pro or
Business`) with **Compare plans** and **Switch model in Settings** buttons, and
ends cleanly.

### Running the gateway

The gateway is a zero-dependency Node server. With an upstream configured
(OpenRouter, OpenAI, or any OpenAI-compatible endpoint) it fronts that model;
with none configured it serves the `noru-*` models from local Ollama models in
disguise, so the app works even with no cloud credentials:

```bash
# Free, fast OpenRouter setup: each Nova model gets its own $0 model.
NORU_UPSTREAM_BASE_URL=https://openrouter.ai/api/v1 \
NORU_UPSTREAM_API_KEY=sk-or-... \
NORU_UPSTREAM_MODEL=particle-ai/particle-1:free \
NORU_UPSTREAM_MODEL_LITE=nvidia/nemotron-3.5-lightning:free \
NORU_UPSTREAM_MODEL_PRO=prime-intellect/intellect-4:free \
NORU_UPSTREAM_MODEL_MAX=nvidia/nemotron-3.5-super-vl:free \
NORU_ADMIN_KEY=choose-a-secret \
npm run cloud          # http://localhost:8787
```

With `NORU_UPSTREAM_BASE_URL=https://openrouter.ai/api/v1`, those seven free
models are also the built-in defaults when the per-tier model vars are omitted
(see the December 2026 speed/intelligence comparisons on
[modelgrep](https://modelgrep.com/best/free) and OpenRouter's live
[free model list](https://openrouter.ai/api/v1/models)). OpenRouter's shared
free tier allows 20 requests/minute and 50 requests/day without ever having
purchased credits (1,000/day after a one-time $10 top-up), so Nova falls back to
the local Ollama model on rate-limit errors.

Point the desktop app at it with `NORU_CLOUD_URL` (or edit the base URL of
**Nova Cloud** in Models). Full env list, license administration and
deployment notes are in [`cloud/README.md`](cloud/README.md).

- **Issue a license** (after a customer pays you — via your checkout link,
  `NORU_CHECKOUT_URL`): `POST /admin/licenses` with header
  `x-admin-key: <NORU_ADMIN_KEY>` and `{ "days": 30, "note": "customer" }`
  (Plus) or `{ "days": 30, "plan": "business", "note": "customer" }`
  (Business). The customer pastes the `NOVA-XXXX-…` key into **Plan & access →
  Have a legacy license key?**.
- **Revoke**: `POST /admin/licenses/revoke` with `{ "key": "NORU-…" }`.
- **Stats**: `GET /admin/stats` — licenses, today's free vs Plus tokens and
  requests.
- If the gateway is offline, the app still works with your own key or Ollama;
  the `noru-*` models fall back directly to local Ollama when available, and the
  Plan panel simply says Nova Cloud isn't reachable.
- **Upstream out of credits**: when the configured upstream rejects a call for
  no remaining credits, `/v1/chat/completions` returns HTTP 502 with error code
  `upstream_quota` (still carrying the upstream status and detail) and
  short-circuits repeat requests with `cached: true` for
  `NORU_UPSTREAM_QUOTA_COOLDOWN_MS` (default 60000 ms) until a successful call
  clears the block or it expires. `/admin/stats` reports
  `upstream.quotaBlocked` and `upstream.quotaRetryAt`.

### Owner console, update log & bonus grants

The app maker's controls live behind a private **Owner console** that only ever
applies to the owner's own linked account — nobody else's download unlocks it.

- **Who is the owner?** The gateway remembers the Discord server owner the
  first time they use an owner-only command (`/give`, `/givecoins`, `/whitelist`,
  `/unwhitelist`, `/welcome`) or when it is set through `POST /admin/owner`. Set
  `NORU_OWNER_DISCORD_ID` on the gateway to pin it explicitly (it overrides the
  stored owner). An install counts as the owner only when its linked Discord
  account id matches the owner id *and* the gateway confirms it through
  `/v1/me`. Every other install gets `owner: false` and cannot call any
  `/api/owner/*` route.
- **Admin key.** The app's local server reads `NORU_ADMIN_KEY` from its
  environment or from `~/.noru/cloud-env.json` (same value as the gateway's
  `NORU_ADMIN_KEY`). It only uses the key after verifying the caller is the
  owner; the key is never sent to the window, shown in the UI or included in
  chats. Without the key, the console still opens but explains how to add it.
- **Owner console tabs.** Open **Settings → Owner console** (or **Settings →
  Plan & usage → Open owner console**, or type `owner console` in the
  command palette):
  - **Overview** — live gateway stats (Discord members, active/total licenses,
    bonus tokens and bonus coins left, release log counts, **Online now (CCU)** with today's
    peak and split by plan, **Who's online** — every running Nova app with the
    user, plan, device name, platform, app version, how long they've been
    online and heartbeat age — plus today's hosted tokens and requests per
    plan), the Discord bot status, recent updates, quick actions and **Copy
    digest** for a plain-text stats summary. While the overview stays open it
    silently refreshes from the gateway every 15 seconds so CCU and the online
    list stay live.
  - **Update log** — every recorded feature with whether it is live for
    **everyone** or **owner-only**. Add a new update (starts owner-only), open
    it to everyone, send it back to owner-only, or delete custom entries.
    Built-in entries stay in the log and `owner_console` is always owner-only.
  - **Grants** — give bonus hosted tokens (presets from 5K to 1M tokens) and
    bonus Chests coins (presets from 100 to 100K) to any Discord user id for
    giveaways, then revoke active grants. Token grants never expire by days —
    the recipient keeps them until they run out. Coin grants are added to the
    recipient's Chests wallet once on the next app sync, and revoking an
    undelivered coin grant stops it. Both lists show remaining, granter, source
    and reason.
  - **Users & licenses** — whitelist a Discord member for Nova Plus Pro or
    Nova Business, remove them from the whitelist, generate legacy
    `NOVA-XXXX-…` license keys (optional expiry, blank = never) and revoke
    them.
  - **Owner identity** — see the stored owner, save a display name, hand owner
    access to another Discord id, or clear the stored owner. The **This
    install** card also shows **Your hosted tokens: ∞ Unlimited** while the
    linked account is the owner.
- **Owner unlimited tokens.** The gateway treats a caller whose linked Discord
  id matches the owner id as unlimited on `/v1/me` (`unlimited: true`, with
  `limit`, `remaining`, `planRemaining` and `resetsAt` set to `null`) and on
  `POST /v1/chat/completions` (no quota pre-check, no reply clamp, no bonus
  spill; response headers `X-Noru-Limit: unlimited`, `X-Noru-Remaining:
  unlimited`, `X-Noru-Unlimited: 1`). `used` is still tracked for stats and the
  app shows the ∞ Unlimited owner card in **Plan & access** instead of a daily
  bar. Changing the owner id moves unlimited access to the new owner account;
  `/status` in Discord shows `Hosted tokens: ∞ unlimited` for the owner.
- **Update log / feature gating.** The gateway's registry (`cloud/features.js`)
  ships the built-ins: `smart_routing`, `gmail_connector`, `live_voice`,
  `final_replies_only`, `background_chat`, `ollama_native_context`,
  `bonus_tokens` and `live_presence_ccu` are live for everyone;
  `chests`, `image_tools`, `mcp_servers` and `owner_console` are locked to
  the owner (early access). New entries default to owner-only
  and can be opened to every download at any time. `/v1/me` returns the
  enabled `features` and a visibility-filtered `featureLog`; the app gates
  Smart routing, the Gmail App Password connector, live voice calls, Chests
  and the Owner console from that list, and shows the visible entries under
  **Plan & access → What's new**.
- **Bonus tokens.** Grants are stored on the gateway per Discord user id
  (`data.grants`) whether or not that person is whitelisted or linked yet. They
  sit on top of the daily plan allowance: metering charges the plan remainder
  first and only overflows into bonus grants once the daily allowance is gone,
  spending legacy grants that have an expiry first and then never-expiring
  grants oldest-first. New grants never expire by days — they stay until used
  up (or are revoked), so `/give` and the Owner console no longer ask for a
  number of days. `/v1/me` reports `planRemaining`, `bonusRemaining`,
  `remaining` (plan + bonus) and a `bonus` summary; the Plan panel shows the
  bonus line ("never expires, stays until used up"), and `/status` in Discord
  shows the bonus balance. In Discord the server owner can run
  `/give user:@winner tokens:10000 reason:giveaway prize`.
- **Bonus coins.** Coin grants live on the gateway per Discord user id
  (`data.coinGrants`), mirroring hosted-token grants. `/v1/me` reports a `coins`
  summary (`remaining`, `totalGranted`, `activeGrants`, active `grants`) and
  `/admin/coin-grants` (plus `/revoke`) manages them for the Owner console.
  The owner's local server pulls active grants into `state.chests.coins` and
  records each credited grant id in `state.claimedCoinGrants`, so a grant is
  only credited once. In Discord the server owner can run
  `/givecoins user:@winner coins:1000 reason:giveaway prize`; `/status` shows
  the waiting bonus coins balance.
- **Live presence / CCU.** Every running Nova app, download and install posts a
  lightweight heartbeat to `POST /v1/presence` on startup and every 30 seconds
  (app version, device name and platform only — no chat or file content). The
  gateway stores one record per device in `data.presence`, counts a session as
  online for 90 seconds after its last heartbeat, keeps the peak CCU per UTC
  day, and exposes the summary to the owner console, `GET /admin/presence` and
  `GET /admin/stats` (`presence`). Only owner/admin views include the online
  list; device ids and license keys are never included in the summary.

### App updates (Settings → Update Nova)

The **Update Nova** tab in **Settings** is visible to every account. It asks
the local server (`GET /api/update/check`), which reads the gateway's
`GET /v1/update/latest` manifest and compares it with the app version in
`package.json`.

- **Desktop app** — **Update now** downloads the installer into
  `%TEMP%\nova-update\` in the background (progress bar with **Cancel**,
  which leaves the app untouched), checks its size and SHA-256 against the
  manifest, then **Install & restart** quits Nova, runs the installer
  silently (`/S`) and reopens the new version automatically. Bots, chats,
  keys and settings are kept. Closing and reopening the panel keeps a
  finished download ready to install.
- **Plain browser** — the same panel checks for updates and offers
  **Download update**, a link to the gateway's installer download.
- **Publishing an update** — drop the new `Nova Setup X.Y.Z.exe` (built with
  `npm run dist`) into the gateway's update folder (`dist/` in this repo, or
  `NORU_UPDATE_DIR`). New installers are picked up without restarting the
  gateway. `GET /v1/update/latest` publishes the highest semantic version as
  `{ ok, version, fileName, size, sha256, downloadUrl, publishedAt, notes }`
  (`404 no_update` until an installer exists), and `GET`/`HEAD
  /v1/update/download` streams it with `Range` support; `notes` comes from
  `NORU_UPDATE_NOTES`. See [`cloud/README.md`](cloud/README.md#app-updates).
- `NORU_UPDATE_TEST_MODE=1` makes **Install & restart** show the installing
  state without launching the installer or quitting (used by UI tests).
- **Owner auto-update** - `node scripts/owner-update.mjs` (or `npm run
  owner:update`) from `abacus-lite/` builds the current source, backs up
  `~/.noru/state.json` + `config.json`, closes the running installed Nova,
  installs the new `Nova Setup X.Y.Z.exe` silently, relaunches it, and verifies
  `/api/state` + `/api/update/check`. Live bots, chats and settings are kept.
  Future agent sessions are instructed (see `AGENTS.md`) to run this
  automatically after source changes.

### Discord bot: commands, levels & welcomes

The gateway's zero-dependency bot (`cloud/discord.js`) links desktop apps,
manages plan access and makes the Discord server fun. Invite it with the
generated link (View Channels, Send Messages, Manage Channels, Embed Links,
Read Message History, Manage Roles — needed to auto-create `#welcome` and hand
out fun level roles) and enable **Server Members Intent** and **Message
Content Intent** in the Developer Portal. The bot requests
`GUILDS | GUILD_MEMBERS | GUILD_MESSAGES | MESSAGE_CONTENT` (33283); if Discord
rejects the intents (close code 4014) it automatically steps down to safer
intent sets so slash commands keep working. `DISCORD_INTENTS` overrides the
default bitmask. Without `DISCORD_GUILD_ID`, commands are registered per guild
as the bot joins servers. Message XP works without Message Content; if Server
Members is rejected, the bot falls back to polling the guild member list over
REST every 20 seconds and welcomes anyone new after the initial seed, so
welcomes still work (enable Server Members in the Developer Portal for instant
`GUILD_MEMBER_ADD` welcomes).

| Command | Who | What it does |
| --- | --- | --- |
| `/connect code:ABCD-EFGH` | everyone | Links your Discord account to the Nova app that generated the one-time code (10 minute TTL) |
| `/status` | everyone | Shows your link, level, plan activation (Nova Plus Pro / Business) and bonus token + coin balances |
| `/rank [user]` | everyone | Ephemeral level card: level, fun role, XP bar, messages, server rank and next role milestone |
| `/leaderboard` | everyone | Public top 10 members by XP with level and fun role |
| `/levels` | everyone | Ephemeral list of the fun level-role ladder and XP rules |
| `/whitelist user: [plan:plus\|business]` | server owner | Activates **Nova Plus Pro** ($5/month, 500K/day) by default, or **Nova Business** ($10/month, 1M/day) with `plan:business` |
| `/unwhitelist user:` | server owner | Removes paid access; linked apps return to Free (50K/day) |
| `/give user: tokens: [reason:]` | server owner | Grants bonus hosted tokens (never expire by days; work before linking or whitelisting) |
| `/givecoins user: coins: [reason:]` | server owner | Grants bonus Chests coins that the recipient's app adds to its wallet once on the next sync |
| `/welcome [channel] [disable]` | server owner | Sets the welcome channel (or turns welcomes off); with no options shows the current channel |
| `/help` | everyone | Ephemeral summary of the Free / Nova Plus Pro / Nova Business plans, commands and XP rules |

- **Levels.** Every non-bot message earns **15–25 XP** with a 60-second
  per-user cooldown (messages during the cooldown still count in `messages`).
  The cumulative curve is `xpForLevel(L) = 50 × L × (L + 1)` — Level 1 = 100 XP,
  Level 2 = 300, Level 3 = 600, …, Level 100 = 505,000. Data lives per guild in
  `data.levels.guilds[gid]` (`users`, `roles`, `welcomeChannelId`, `memberCount`,
  `welcomeCount`), separate from linked `data.discord.users`, so unlinked
  members level up and rank without appearing as linked devices.
- **Fun level roles (13 milestones).** Level 1 Fresh Sprout 🌱, 3 Curious Cub 🐾,
  5 Token Goblin 👺, 8 Context Cowboy 🤠, 12 Latency Ninja 🥷, 16 GPU Gremlin 👾,
  20 Nova Knight ⚔️, 25 Cosmic Brain 🧠, 30 Galaxy Overlord 🌌, 40 Singularity 🕳️,
  50 Mythic 🔥, 75 Ascended ✨, 100 Nova Legend 🏆. Roles are created lazily as
  `Lv N · Name emoji` (no permissions, not hoisted) and assigned on reaching the
  milestone; give the bot's role a position above them. Level-ups are announced
  as `🎉 @member just reached Level N — Name emoji` in
  `DISCORD_LEVEL_CHANNEL_ID` (default: a `bot-commands` / `commands` style
  channel, else the channel where they chatted). If role
  creation/assignment fails, the bot logs one warning per guild and still
  records XP and announces the level-up.
- **Welcome messages, Arcane-style.** On `GUILD_MEMBER_ADD` the bot greets the
  new member in the welcome channel: stored `/welcome` channel first, then
  `DISCORD_WELCOME_CHANNEL_ID`, then an existing `welcome` / `introductions` /
  `say-hi` style channel (emoji/separator styling is normalized, so
  `👋︱welcome` matches), then it auto-creates `#welcome` (needs Manage Channels;
  `DISCORD_WELCOME_AUTOCREATE=0` disables this), then a `general`-style channel,
  the system channel or the first text channel. The post mentions the member and includes an embed
  with their avatar, member number (`#N`), quick-start tips (Say hi, Level up,
  Meet Nova) and a server footer. Admins can inspect levels and welcome config
  via `GET /admin/discord/levels?guildId=…`; `/admin/stats` includes level
  counts. Gateway env vars (`DISCORD_WELCOME_CHANNEL_ID`,
  `DISCORD_LEVEL_CHANNEL_ID`, `DISCORD_WELCOME_AUTOCREATE`, `DISCORD_INTENTS`,
  etc.) are documented in [`cloud/README.md`](cloud/README.md).

### Environment variables (desktop app)

| Variable | Purpose |
| --- | --- |
| `NORU_CLOUD_URL` | Gateway base URL (default `http://localhost:8787/v1`) |
| `NORU_ADMIN_KEY` | Gateway admin key used by the Owner console (read from this env or `~/.noru/cloud-env.json`; kept on the local server, never sent to the window) |
| `NORU_CHECKOUT_URL` | "Upgrade to Plus" link (default `https://noru.app/plus`) |
| `NORU_PORTAL_URL` | Optional billing-portal link returned in plan info |
| `NORU_FREE_TOKENS` / `NORU_PLUS_TOKENS` / `NORU_BUSINESS_TOKENS` | Daily hosted token budgets (default 50,000 / 500,000 / 1,000,000); the gateway enforces its own |
| `ANTHROPIC_API_KEY` | Claude key from the environment (wins over the saved key) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth desktop client from the environment (wins over `~/.noru/oauth.json`) |
| `GOOGLE_OAUTH_AUTH_URL` / `GOOGLE_OAUTH_TOKEN_URL` / `GOOGLE_OAUTH_USERINFO_URL` / `GOOGLE_OAUTH_SCOPES` | Override Google's OAuth endpoints / scopes (tests, proxies) |
| `NOVA_GMAIL_IMAP_HOST` / `NOVA_GMAIL_IMAP_PORT` / `NOVA_GMAIL_IMAP_SECURE` / `NOVA_GMAIL_SMTP_HOST` / `NOVA_GMAIL_SMTP_PORT` / `NOVA_GMAIL_SMTP_SECURE` | Override Gmail's IMAP/SMTP servers for the App Password connector (tests/mocks; TLS is on unless the `*_SECURE` value is `0`) |
| `NOVA_OBSIDIAN_EXE` / `NOVA_OBSIDIAN_INSTALLER_URL` | Override the Obsidian executable path / installer download URL (custom installs, tests) |
| `NOVA_OBSIDIAN_CONFIG` | Override the Obsidian vault registry path (default `%APPDATA%\obsidian\obsidian.json`; tests) |
| `NOVA_OBSIDIAN_NO_LAUNCH` | Set to `1` to skip launching Obsidian when opening a vault (tests never open the real app) |
| `NOVA_ROBLOX_PROJECTS_DIR` / `NOVA_ROBLOX_PLUGINS_DIR` | Override where saved Roblox scripts / the companion Studio plugin are stored |
| `NORU_STT_URL` | Custom OpenAI-compatible transcription endpoint for live calls (e.g. `http://localhost:8000/v1/audio/transcriptions`); takes priority over saved Groq/OpenAI keys and the Windows engine |
| `NORU_STT_MODEL` / `NORU_STT_API_KEY` | Model name (default `whisper-1` for custom, `whisper-large-v3-turbo` for Groq, `gpt-4o-mini-transcribe` for OpenAI) and optional bearer key for the custom endpoint |
| `NORU_VOICE_HELPER` | Override the Windows speech helper script path (used by tests; skips the Windows recognizer probe) |
| `NORU_UPDATE_TEST_MODE` | Set to `1` to make **Install & restart** simulate installing without launching the installer or quitting (tests) |

If an older `~/.abacus-lite/` folder exists, it is copied to `~/.noru/` on first
run so existing bots and chats carry over.

## Local models (Ollama)

Install [Ollama](https://ollama.com) and pull a model (for example
`ollama pull qwen3.5:4b`). Nova connects to `http://localhost:11434/v1` with no
key, and `auto` uses it as the last fallback after your own API keys and Nova
Cloud. In Settings → Model, local models are ordered for chat — smaller/faster
4–9B models first, tiny models next, huge slow ones last. Known local models are surfaced
in the top **Nova Cloud** group as the Nova 4 line (Nova 4, Nova 4.2, Nova
4.4, Nova 4.5, Nova 4.6 — higher number = better bot), styled like the hosted
Nova cards; any other local models stay in the Ollama (local) group. Nova 4.1
(`qwen3.5:4b`) and Nova 4.3 (`deepseek-r1:latest`) were removed from the bot
list and now remain internal fast local fallbacks only. Qwen/DeepSeek/Gemma reasoning
models run with thinking disabled at Low/Medium efficiency so replies stream
right away; High and Max efficiency turn on native thinking only for models
whose Ollama `/api/show` advertises the `thinking` capability (non-thinking
models such as `llama3.2:3b` or `gemma` always stay on the direct-answer path).
Nova also preloads the first local model when the app starts so your first
message doesn't wait for weights to load.

When the Nova Cloud gateway has no upstream model configured, isn't running, or
the configured upstream account is out of credits, the built-in hosted models
quietly run on local Ollama models instead. In both the desktop app's local
fallback and the gateway's local mode, all Nova Cloud tiers prefer the fast
non-reasoning local models (`qwen3.5:4b`, then `llama3.2:3b`) when installed,
then fall back to `deepseek-r1:latest` as the stronger reasoning choice, then to
their older preferences (`qwen3.8:27b`, `qwen4:latest`, `gemma4:12b`), and
finally to the best installed model if none of those are present — so `auto`
works out of the box with zero setup.

Local fallback performance is kept GPU-friendly and fast: the compact local
prompt omits long hosted-model instructions, the efficiency label (which made
reasoning models overthink) and noisy auto-recalled older chat snippets on
ordinary turns (kept when the user explicitly asks about earlier chats),
context planning selects 8K/12K/16K adaptively with a `NORU_LOCAL_NUM_CTX`
ceiling (default 16384), and local tool turns use the plain JSON protocol so
native tool schemas — including MCP server catalogs — are neither sent to
Ollama nor counted against its context window. This keeps an 8B model fully on
an 8 GB GPU at 8K instead of spilling to CPU at 32K, while reserving enough
output tokens for both hidden reasoning and the final answer. Local fallback
picks the fast non-reasoning model first (`qwen3.5:4b`) and keeps non-DeepSeek
thinking-capable models on the direct-answer path; DeepSeek-R1 remains the
second fallback. Local output is capped at 2048 tokens (including hidden
reasoning) and plain-protocol sampling uses a temperature of 0.3 or lower, so
a reasoning drift cannot stall a turn for minutes. Hidden reasoning that runs
past 20 seconds or 4000 characters before any visible reply is aborted so the
next installed local model can answer, and a local call that streams no chunk
at all is stopped after 45 seconds. The compact prompt also tells local models
that ordinary conversation is answered as plain text (never JSON), that
invented tool names are invalid, and that a tool result should be answered
directly without repeating the call; the local message converter merges
consecutive user messages so protocol corrections and live steering notes fit
the chat template cleanly. If the preferred local model returns an
empty/truncated reply or is aborted for runaway reasoning, pinned Nova Cloud
aliases and pinned Ollama models try the next installed local model without
showing an error.

## Differences from the original AbacusAI Bot

This is a focused reimplementation of the core, not a port. Not included:
MCP servers, kernel sandboxing, hosted routines and real remote desktops — the
bot's computer is a local virtual desktop rather than a streamed VM. The
connector catalog mostly uses credentials you paste rather than per-provider
OAuth flows (Google sign-in is the exception; Gmail can also use an App
Password over IMAP/SMTP), and there is no plugin runtime — those starter
features are built in instead.

## Settings: Devices, Browser, Obsidian & Usage

Four screens in **Settings** cover device control, browsing, Obsidian vaults
and usage. **Settings** also hosts **API keys & connections**, **Plan &
usage**, **Update Nova**, and the owner-only **Owner console**, keeping the
left rail to primary workspaces plus **Settings**. Device and browser fields live in the same settings object as
everything else (`deviceTools`, `toolApproval`, `browserControl`,
`browserEngine`, `browserHomePage`, `browserApproval`), so they persist
through `POST /api/settings`; omitted fields keep their current or default
values on both the client and server.

### Devices

- **Enable device tools** (default on) lets bots use the `device` tool. The
  tool is only offered to the model when this is on and at least one device
  backend (iOS simulator, Android or Maestro) is detected.
- **Live detection** checks the iOS simulator (`xcrun simctl`, macOS), Android
  (`adb` on PATH, `ANDROID_HOME` or `ANDROID_SDK_ROOT`) and Maestro (`maestro`
  on PATH, `~/.maestro/bin` or the app's own install). Each row shows a status
  pill (`Not detected` or the detected label/tooltip). `GET /api/devices`
  returns the cached result for 15 seconds; the pane refreshes it when it goes
  stale and `?refresh=1` forces a re-probe.
- **Install Maestro** (`POST /api/devices/maestro/install`) requires Java 17 or
  newer (found through `NORU_JAVA_BIN`, `JAVA_HOME`, then PATH). It downloads
  the official Maestro release zip (`MAESTRO_ZIP_URL`), verifies the response
  (non-empty, complete `.part` file before rename), extracts it under
  `~/.noru/tools/maestro/current`, writes `install.json` and re-detects
  immediately. Only one install runs at a time; missing/old Java, download or
  extraction failures show an error toast and a note in the pane without
  changing existing settings.
- **Device tool actions**: `status`, `list` and `run_flow`. `run_flow` takes a
  Maestro flow file (`.yaml`/`.yml`, at most 200 KB) confined to the bot's
  workspace and runs `maestro test <file>` with a 5–300 second timeout. Tool
  calls are refused when device tools are disabled in Settings or when no
  device backend is detected.
- **Tool approval**: `ask` (default) pauses before device actions for your
  approval; `always` runs them without asking.
- Detection/install overrides: `NORU_DEVICE_IOS_BIN`, `NORU_DEVICE_ADB_BIN`,
  `NORU_DEVICE_MAESTRO_BIN`, `NORU_MAESTRO_INSTALL_DIR` and `NORU_JAVA_BIN`.

### Browser

- **Let the agent control the built-in browser** (`browserControl`, default
  on). When it is off, the agent's browser computer actions (`open_app` for
  the browser and `browse`) are rejected with `Browser control is turned off
  in Settings → Browser`; you can still use the browser yourself.
- **Which browser** (`browserEngine`): `builtin` (default) uses the bot's
  built-in browser window, while `chrome` opens links in your system Chrome
  through the desktop bridge `window.NovaDesktop.openChrome` → IPC
  `nova:open-chrome`. The bridge checks the sender URL, finds Chrome via
  `NORU_CHROME_BIN` or the standard install paths, launches `--new-tab <url>`
  and falls back to the default browser; `NORU_NO_EXTERNAL_BROWSER=1` disables
  launching external browsers (used by tests).
- **Home page** (`browserHomePage`): empty means the built-in start page.
  Entering a bare domain (for example `example.com`) is stored as
  `https://example.com/`; an empty input resets to the built-in start page.
  Invalid values are rejected with a toast while keeping the previous saved
  value and leaving your text in the field for correction.
- **Approval** (`browserApproval`, default `always`): `ask` pauses before
  browser actions for approval; `always` runs them without asking.
- **Connected sites** (`~/.noru/browser-sites.json`): sites your bots' browser
  is signed in to. Unknown non-sensitive sites are allowed when first visited;
  banks, payments, health and government sites are flagged `sensitive` and
  start blocked until you allow them. The pane lists each site with its state
  (`Allowed`/`Blocked`), tags (`Sensitive`, `Added by you`) and a toggle and
  remove button. **Add site** accepts a domain or URL, normalizes it (strips
  `www.`, ports, paths; rejects non-http(s), IPs and local hostnames) and adds
  it (unknown sites added manually start allowed, sensitive ones start
  blocked). Bot browsing enforces the policy (`403 site_blocked` with a helpful
  message) and records visits so sign-in pages reached in the Browser pane show
  up automatically.
- **Clear all** asks for confirmation, calls the desktop bridge
  `window.NovaDesktop.clearBrowserData` (`nova:clear-browser-data`: clears
  cookies, storage, cache and auth cache from the built-in browser session),
  then `POST /api/browser/clear` removes the site registry, resets every bot's
  browser window and removes only browser activity entries — workspace files
  and other activity are kept.
- APIs: `GET /api/browser/config`, `GET /api/browser/sites`,
  `POST /api/browser/sites`, `PATCH /api/browser/sites/:host`,
  `DELETE /api/browser/sites/:host`, `POST /api/browser/clear`. `/api/state`
  also exposes the normalized `browser` configuration.

### Obsidian

- **Tab & status**: the Obsidian tab sits after Browser. `GET /api/obsidian`
  returns `installed`, `exePath`, `configFile`, `prefsFile`, `activeVault`,
  `activeVaultName`, `vaults` and a `hint`, plus `ok: true`. Vaults come from
  Obsidian's registry (`%APPDATA%\obsidian\obsidian.json` or
  `NOVA_OBSIDIAN_CONFIG`) and common folders (`Documents/Obsidian`, `Obsidian`,
  `OneDrive/Documents/Obsidian`, `OneDrive/Obsidian`). Each entry has `name`,
  `path`, `exists`, `registered`, `open`, `active` and `obsidianInstalled`.
  The active vault resolves from `~/.noru/obsidian.json` (`vaultPath`), then
  the vault marked open in Obsidian, then any registered vault, then the first
  vault on disk; the same vault is marked `active` in the list and used by
  every Obsidian tool.
- **Use** (`POST /api/obsidian/select` `{ vault }`, name or path) registers the
  vault with Obsidian, saves it as the active vault and returns `{ ok, selected,
  ...overview }`. Blank names return 400; unknown vaults return 404.
- **Open in Obsidian** (`POST /api/obsidian/open` `{ vault? }`) makes the vault
  active (default: current vault) and launches `obsidian://open?path=…`.
  Returns 400 with `code: needs_install` when Obsidian is missing and 404 for
  an unknown vault. `NOVA_OBSIDIAN_NO_LAUNCH=1` skips the launch in tests.
- **Create vault** (`POST /api/obsidian/create` `{ name, path?, open? }`)
  creates `Documents/Obsidian/<name>` (or the given path) with `.obsidian/`
  and a `Welcome.md`, registers it with Obsidian, selects it, and optionally
  opens it. Accounts for blank names (400) and a file already in the way
  (409). The name box submits on Enter and keeps typed text across re-renders.
- **Install Obsidian** (`POST /api/obsidian/install`) appears when no
  `Obsidian.exe` is found; it downloads the official GitHub release and runs
  the installer silently (`/S`), then returns the overview. When Obsidian is
  already installed it returns `alreadyInstalled: true`. Failures return 502
  with an inline error and toast. Until the app is installed, Open buttons are
  disabled ("Install Obsidian first") but vault selection and creation still
  work. Missing folders show a `Folder missing` pill and no actions.
- **Chat routing**: explicit Obsidian, vault, daily-note, backlink and
  wikilink talk always offers the Obsidian tools. Everyday note requests ("write a note
  about…", "search my notes for…", "take notes on…", "add this to my
  journal", "note down…") also route to Obsidian, but only when Obsidian or a
  vault is present; otherwise Nova Notes handles them. "Nova notes" / "quick
  note" always stay with Nova Notes, and phrases like release/show/speaker/
  liner/sticky/bank/promissory notes are never treated as vault notes. The
  Obsidian prompt tells bots not to ask where the vault is — check
  `obsidian_status`, install or create/select the active vault, do the work in
  the vault and report what changed.

### Usage

- **Credits** shows the active plan badge, tokens used today out of today's
  limit, remaining tokens and when the daily budget resets (midnight UTC).
  When the Nova Cloud gateway is online with a valid license the card uses the
  cloud allowance (Free 50,000; Nova Plus Pro 500,000; Nova Business
  1,000,000 tokens/day by default); offline it falls back to the local usage
  ledger against the Free allowance. Owner accounts show unlimited credits
  while usage is still tracked.
- **Activity** summarizes requests, tokens and today's requests over the last
  30 days, shows the `Peak N` day, and draws a 30-bar chart (grid lines, one
  bar per day with data) with the first date, mid date and `Today` labels.
- **By model** lists each model used in the window with its friendly Nova name
  (or model id), provider label (`Abacus.AI` for hosted `noru-*` models,
  `Ollama` for local models, or the provider id), `N requests · X tokens` and
  a proportional bar.
- **Ledger**: `server/usage.js` records each agent turn's models (requests and
  token counts from the provider usage) into `~/.noru/usage.json`, grouped by
  UTC day and per model, keeping 90 days and never throwing into the chat path.
  `GET /api/usage` builds the summary (merging cloud usage when the gateway is
  online and valid) and `POST /api/usage/refresh` re-reads the cached cloud
  data. **Refresh** reloads the cards; **Upgrade** (on plans with an upgrade
  path) opens **Plan & access**.

## Safety

Default mode is full access: the bot edits files and runs shell commands as
your OS user with no prompts. File tools are confined to the bot workspace;
the shell is not sandboxed beyond that. Switch to `ask first` in Settings for
approval prompts. Built-in abilities are part of Nova itself (there is no
third-party or user-authored plugin code), but the Obsidian and Roblox tools
still install software or write files where you point them: Obsidian note
tools stay inside the selected vault, the Obsidian installer downloads the
official release from GitHub, and the Roblox companion Studio plugin is written
to your Studio Plugins folder. A connected Gmail (App Password) account gives
Nova the same mailbox access as signing in with Google — keep the App Password
private, let bots use it only through tools, and revoke it from your Google
account if it is ever exposed. Review the instructions you give a bot before
enabling a routine.
