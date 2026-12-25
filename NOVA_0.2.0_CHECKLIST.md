# Nova 0.2.0 — Development Checklist (persistent)

This checklist tracks the Update 0.2.0 work honestly. `[x]` means implemented and
verified by a test in this repo; `[~]` means partially implemented; `[ ]` means not
started. Nothing is marked complete without code + verification.

## Phase 1 — Foundation and audit
- [x] Inspect architecture (agent loop, tools, store, SSE chat, town sim/projects,
      chests, look/accessories, customization UI, settings).
- [x] Persistent checklist file (this file).
- [x] State migration scaffolding (`state.work`, `ensureWorkState`) preserving old data.

## Phase 2 — AI intelligence and reliability
- [x] Anti-loop detection (3x identical/semantic repeat, A-B-A-B alternation, repeated
      errors/unchanged results), review checkpoint, bounded recovery, preserve progress.
- [x] Persistent task plans/checklists (`update_plan` tool + auto plan + task state).
- [x] Persistent task queue with priorities, dependencies, pause/resume/cancel/reorder.
- [x] Live interruption while an agent is working (classification: modify / add /
      question / info / correction / cancel, safe checkpoints, acknowledgments).
- [x] Context management for long tasks (plan + requirements + decisions injected into
      the system prompt; checkpoints persisted; restart recovery).
- [x] Background execution runner (AFK Mode) with resource limits, budget, emergency stop.
- [x] Self-review pass before completing substantial tasks (bounded review cycles).
- [x] Final task reports (requested / implemented / files / tests / limitations).

## Phase 3 — Agent Families
- [x] Parent-child agents, delegation, reviews, growth, Academy, family tree and graduation.
      Verified with families-test, families-runtime-test and the Electron creation flow.

## Phase 4 — Character research and accessories
- [x] Full character pack accuracy audit/redesign across all 32 character presets (palettes, limbs, eyes, mouths, special outfits, props and signature details), verified by the regenerated 32-character visual contact sheet and wardrobe preview checks.
- [x] Character-specific companion animation profiles for existing packs (companion layer).

## Phase 5 — Interactive companions
- [x] Drag / pick up / release, landing, character-specific return to composer center,
      hover/click/pet, status reactions (thinking/working/waiting/complete/error),
      Easter eggs, reduced-motion + disable setting.

## Phase 6 — Customization and chests
- [x] Chest opening cinematic stages (entrance, shake, real-rarity preview, reveal,
      equip/view/continue, skip, reduced shake/particles, mute), reward saved before
      animation and duplicate-claim protection (existing server-side + UI).
- [x] Customization Studio: category tabs, search, sort, pack/ownership filters, item detail, equip, favorites, lock previews/try-on, mirror/zoom and saved outfits tested in Electron; 137-item collection book with search and kind filters verified by the Chests UI suite.

## Phase 7 — Lock-In Mode and town integration
- [x] Lock-In Mode state + API + town behavior (no new sports, agents routed to work,
      mayor coordination via real tasks, dashboard, scopes, pause/end, completion report).
- [x] Agent Academy, town membership and graduation events (families-runtime-test).

## Phase 8 — Application polish
- [x] Application-wide synthesized sound effects + volume settings + mute all (95 sounds, 9 profile sound packs, 23 rig move/land cues).
- [x] Full animation and sound polish: bespoke idle/status choreography for all 9 companion profiles across 32 character sets, per-profile trails, wisps and afterimage echoes, fixed drag/dock transitions and reduced-motion calm state.
- [x] Companion animation rework: every character has a bespoke normal/special return path, tether/cast FX, trail, landing style and wall reaction (cling, kick, slide, bounce, phase) with wall-hit FX; Venom uses symbiote tendrils and hides the web line while Spider-Man keeps the exact web phases; all 32 character sets have unique base and full choreography signatures plus bespoke `comp-idle-*`, `comp-pet-*` and `comp-egg-*` CSS animations wired to DOM hooks.
- [x] Command palette extended (work center, AFK, lock-in, approvals, new task).
- [x] Notification center + approval inbox + activity center + work control center.
- [x] Project timeline + deliverables panel + checkpoints.
- [x] Live priorities / checklist panel in chat, interactive question cards.
- [x] Clean response rendering (buffer unfinished replies by default, optional clean
      streaming setting, no raw technical text flashing, grouped tool summaries).
- [x] Chat: conversation search/pin/bookmark basics, stop/resume controls (existing +
      new live send).
- [x] Accessibility: reduced motion, sound levels, keyboard-accessible cards/panels.

## Phase 9 — Testing and final review
- [x] Unit/integration test script for workforce (tasks, queue, classification, loops,
      questions, AFK, lock-in, reports, migration).
- [x] Agent-level tests (mock model) for anti-loop, live interruption, plan/question tools.
- [x] Full Electron E2E of every UI panel: Studio, Work Center (tasks, inbox, activity, timeline, deliverables, reports, AFK, Lock-In, settings, Family, Achievements), Chests collection book, Agent Profile/memory manager, Village Lock-In banner and companion interactions (tests/work-ui-test.mjs).
- [x] Legacy work state migration and interrupted-task recovery (workforce-test and work-runtime-test).
- [x] Searchable settings navigation, grouped preferences and owner-only visibility.
- [x] AFK limits can be saved without enabling AFK. Active edits preserve usage and start time.
- [x] Combined single, multiple, dropdown and slider answers persist and resume the agent.
- [x] Companion regression coverage checks 32 unique full choreography signatures, bespoke wall/land/cast FX with no NaN geometry, Venom's 3 animated symbiote tendrils and hidden web return line, Spider-Man's exact web phases and visible return line, and every character's idle/pet/egg selectors and keyframes.
- [x] Model failover regression (`tests/model-failover-test.mjs`): gateway tags upstream credit exhaustion as `upstream_quota` and fails fast with `cached: true` until expiry/success; Auto, Smart and pinned Nova Cloud models make at most one hosted attempt per turn (including multi-step tool loops), persist one actionable card instead of generic pool-failed errors, and finish on a local Ollama fallback without bogus cards. Pinned `noru:*` models transparently use local Ollama during an active quota block without touching the gateway; `clearCooldowns()` also refreshes model catalogs after provider/model changes. UI card titles and actions are checked too.

Run the tests in tests/ individually with Node 22 or newer (workforce, work-runtime,
families, families-runtime, work-ui, settings-move, reward-ui, companion-motion,
companion-polish, model-failover, wardrobe, palette). The runtime and Electron tests
use isolated homes and mock providers. They do not establish live provider
availability or Discord connectivity.


# Nova 0.2.0 · Owner progress report

This release is local to the owner's Windows installation. It keeps the current version number. No installer was published to the public update feed.

## Where to find the changes

- **Village → Work → Family** manages child agents, Academy courses, delegation, parent review, growth and graduation. Children have smaller town avatars while growing. Regular bot lists, chat sessions, group selection and routine creation exclude children. Their work records remain on disk. Closing Work returns to the town.
- **Composer** supports grabbing, throwing, landing and returning. The avatar follows the release velocity, then performs its equipped movement sequence. Each of the 32 character sets now has its own choreography signature (return path, tether, cast/land FX, trail, wall reaction and landing pose), plus bespoke idle, pet and egg animations. Venom uses three animated symbiote tendrils and no web return line; Spider-Man keeps the classic web tether and exact phase sequence. All wall reactions were tested with wall-hit FX and NaN checks; re-centering after resizing and reduced motion are covered too.
- **Chests** displays the actual awarded cosmetic rising through the lid. The old narrow banner is gone. The scene stays open for Equip, View in customization or Continue. The visual test used a fixed Lava Style reward and checked natural playback and Skip. It did not spend the owner's coins or test a live reward claim.
- **Look** supports filtering, previewing, favorites, recent items, removable slots and saved outfits. The wardrobe persists independently of the app's local port. The editor checks ownership before equipping locked items.
- **Chat** adds Ctrl+F, previous and next matches, pins and bookmarks. Ctrl+K searches conversations and Village projects and opens task controls. A pause applies to current visible tasks.
- **Profiles and memory** show recent assignments, tools and equipped items. Individual facts can be corrected and exported. The server rejects stale edits. Automatic sharing between unrelated agents was not added.
- **Work** includes live steering, grouped question cards, AFK limits, Lock-In controls, usage by model, tool failures, recovery history, grouped notifications and a quiet option for notification pop-ups. Missing cost estimates are shown as unavailable.
- **Reliability** includes bounded anti-loop recovery, final review, resumable step-limit pauses, and separate plan restoration and file undo. File undo checks for conflicting changes and covers existing regular workspace files up to 256 KiB changed through Nova's write or edit tools. It excludes shell commands, new files and external changes. The model pool now fails fast when Nova Cloud's upstream account is out of credits: the gateway returns `upstream_quota` (HTTP 502) with a short cached block, the desktop app skips the remaining hosted tiers and later steps, shows one actionable card instead of the repeating `Every model in the pool failed` error, and can still answer through a local Ollama fallback. Bots pinned to a `noru:*` model also fall back transparently to an installed local Ollama model during the quota block without calling the gateway.

## Verification

| Suite | Passing checks |
| --- | ---: |
| Family rules | 114 |
| Family runtime and memory | 90 |
| Workforce rules | 113 |
| Work runtime | 143 |
| Electron desktop workflows (all UI panels) | 138 |
| Settings | 38 |
| Cosmetic reveal | 8 |
| Chests & collection book UI | 192 |
| Achievements & memory | 69 |
| Migration | 47 |
| Town simulation | 125 |
| Village access & API | 250 |
| **Total** | **1327** |

Additional checks covered 32 companion motion presets with unique full choreography and bespoke wall/land/cast FX, Venom's symbiote tendrils and hidden web line, 95 sounds, 9 sound packs, 23 rig cues, 32 idle/pet/egg animation sets, 192 character and body combinations, wardrobe persistence and palette commands. `tests/model-failover-test.mjs` also passed against an isolated gateway, mock upstream, mock gateway and mock Ollama server (gateway `upstream_quota` fail-fast, single hosted attempt per turn, persisted card, Auto/Smart/pinned local fallback). Runtime tests used isolated accounts and mock model responses. They verify orchestration, not real model quality. Restart tests covered family history, tasks, reports, notifications, checkpoints and boot recovery. The character contact sheet was regenerated and visually reviewed for all 32 character presets; it is a static visual check rather than a frame-by-frame animation review.

## Still open

- Frame-by-frame human visual review at every window size and animation phase; the static contact sheet and automated clipping checks do not replace that.
- Complete collaboration history, deeper project-level and cross-session family memory sharing, and exhaustive coverage of every notification source/preference.
- Additional sound packs beyond the shipped 9 profile packs and 23 rig cues, and full live-provider quality review.
- Live hosted model answers remain blocked until the configured upstream account is topped up, and no personal provider keys are configured. The failover fix stops the retry loop and surfaces an actionable card, but it cannot restore upstream credits. Local Ollama (0.40.25) has `qwen3.5:4b` and `deepseek-r1:latest` installed. All four `noru-*` tiers, Auto, Smart and pinned Ollama bots now prefer the fast non-reasoning `qwen3.5:4b` locally first and fall back to `deepseek-r1:latest` (plain JSON tool protocol, no extra hidden thinking on non-DeepSeek models, early abort for runaway reasoning, 2048-token output cap) only if the fast model fails or returns empty; a fix for the slow bots after the previous DeepSeek-R1-first preference. The upstream remains `deepseek-ai/DeepSeek-V4.1-Flash-1214`. A direct provider check against the live gateway returned `upstream_quota` (HTTP 502) and transparently finished `LOCAL_OK` through local Ollama (`providerId` reported as `noru`, `model` `noru-1-pro`). While upstream remains out of credits, desktop bots answer through the fast local model.
- Exhaustive review of Village interiors, independent child pathfinding, every panel size, live provider quality, and long-run resource use. No performance benchmark was performed.
- Discord and live cloud distribution were outside this owner-only installation. The full 28-section specification remains in progress.

## Installation verification

Owner update rebuilt `dist/Nova Setup 0.2.0.exe` (sha256 `a0ceed77b229e2798b7d4d3a4526846ab9bde1781f35bdf61b9b06ec36b1a0e4`, 303,818,824 bytes, built 2026-12-24 01:08 local) and installed Nova 0.2.0 at `%LOCALAPPDATA%\Programs\Nova\Nova.exe`. The installed app is running as PID 25400 with API `http://127.0.0.1:61474` (and Electron's internal port 60023). Pre-update backups were written as `before-owner-update-20261224070851-state.json` and `before-owner-update-20261224070851-config.json`. The installed `app.asar` (sha256 `91f0d1ac86ef3e13c6062497df4173544cb2699fc6488f36d7e01a9d6ba36b78`, 4,935,622 bytes) is byte-identical to `dist/win-unpacked/resources/app.asar`; all 104 `public/`, `server/` and `electron/` files inside it match the project source byte-for-byte, with 0 extra files. Packed marker checks passed for the 2048 output ceiling/clamp, low plain-protocol temperature, local model fallback chain, recall gating, 20s/4000-char reasoning guard, 45s first-response timeout, 2500-token schema limit and `shouldUsePlainToolProtocol`. Live state loaded with 9 bots, 9 sessions, chests enabled and work present; `/api/owner/status` confirmed owner=true, unlimited=true, plan business, online=true and all owner features; `/api/state` reported owner=true, chests=true and work present; `/api/models` listed all `noru:*` tiers plus `ollama:qwen3.5:4b` and `ollama:deepseek-r1:latest`; `/api/update/check` returned `ok: true`, current and latest version 0.2.0 with the same sha256.

The local gateway had stopped again (old `cloud.pid` 28596 was not running), which caused Nova's owner check to fail and surfaced a `plan_required` card on Smart. It was restored on `127.0.0.1:8787` after backing up `cloud-data.json` to `before-gateway-restart-20261224-011210-cloud-data.json`; the gateway now runs as PID 38456 launched through the existing Windows scheduled task `Nova Cloud Gateway`, and that task was given a 5-minute repetition trigger as a self-healing watchdog (the launcher exits immediately if the gateway is already healthy). `/health` is ok with local Ollama available and Discord online; `/v1/me` with a fresh `x-noru-device` header returned 200; `/v1/update/latest` returned the same installer sha256; the cloud log shows Discord connected as Nova and slash commands registered. Owner status recovered to business/unlimited/online.

Fresh live chat checks on the installed app at `127.0.0.1:61474`: simple `Reply with exactly: OK` finished in 13.34s with clean final text `OK`; `List the files in the workspace.` called the workspace tool once and answered in 4.71s; a second fresh run of the same prompt answered in 3.37s; a multi-step prompt listing the workspace and Desktop called two tools and answered in 21.00s (Desktop/Documents/Downloads/lihvault-skills, Desktop contains welcome.txt). All runs used `noru-1-max` presented as `noru` with clean streamed prose, no raw protocol JSON, no 400 context error, no plan/upgrade card and no loop; temporary sessions were deleted afterward. Ollama `/api/ps` showed `qwen3.5:4b` at context 12288 fully in VRAM (100% GPU). The user's existing session also recovered: an attempt at 07:10Z hit the offline-gateway plan card, and the retry after the gateway restart answered via `obsidian_status` with the vault details.

## Post-rework regression results

Re-ran after the companion animation rework and model failover fix: families 114/114, families-runtime 90/90, workforce 113/113, work-runtime 143/143, Electron Work/Companion UI 138/138, Settings 38/38, reward UI 8/8, companion-motion and companion-polish passed (32 unique full choreography signatures, bespoke wall/land/cast FX, Venom symbiote tendrils and hidden web line, all 32 idle/pet/egg selectors and keyframes), model-failover passed (gateway `upstream_quota` fail-fast, one hosted attempt per turn for Auto/Smart/pinned models, persisted card and local Ollama fallback), wardrobe 192/192, palette passed, migration 47/47, towns 125/125, achievements 69/69, chests 479/479, images 90/90, mobile 141/141, obsidian 102/102, chat-memory 172/172, agent-files 53/53, mcp-chat 8/8, update-test 197/197 and village API 250/250. One first run of `test-village.mjs` flaked on its restart-recovery wait and passed 250/250 on rerun; one `work-ui-test.mjs` run flaked on its collection-search focus and lock-in banner waits and passed 138/138 on rerun; the temporary `synthetic-test.mjs` script depends on a live server on a hard-coded port and was not part of the checklist suite. After installing `qwen3.5:4b` and `deepseek-r1:latest`, live provider checks through the running gateway confirmed pinned Nova Cloud fallback answers locally on GPU without surfacing a card; `model-failover-test` now verifies that all four `noru-*` tiers and Auto/Smart local fallback prefer fast `qwen3.5:4b`, walk to `deepseek-r1:latest` when it returns empty, abort runaway reasoning early, never stream invented tool JSON, and emit cleaned plain prose just once; `tests/local-fast-fallback-test.mjs` additionally confirms the in-process fast-first ordering, empty-model fallback, instant reasoning abort and no duplicate streaming. Both `tests/model-failover-test.mjs` and `tests/local-fast-fallback-test.mjs` were re-run and passed after the final rebuild; the rebuilt installer was installed and the installed payload was byte-verified against source in this run (see Installation verification). The gateway's OpenAI-compatible local mode still returns plain-protocol JSON as normal content rather than converting it to native `tool_calls` for generic third-party OpenAI clients; the Nova desktop app parses that protocol itself.
