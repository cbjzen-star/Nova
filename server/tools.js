import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { confine, truncate } from './util.js';
import { runBuiltinTool, isBuiltinTool } from './builtins.js';
import { runComputerTool } from './computers.js';
import { runConnectorTool } from './connectors.js';
import { runDeviceTool } from './devices.js';
import { IMAGE_TOOL_SCHEMA, runGenerateImageTool } from './images.js';
import { searchChatHistory, readChatHistory } from './chat-history.js';
import { rememberFact, writeMemoryFile } from './memory.js';

const MAX_OUT = 30_000;

/* ------------------------------------------------------------------ */
/* Schemas — what the model sees                                       */
/* ------------------------------------------------------------------ */

export const TOOL_SCHEMAS = [
  {
    type: 'function',
    function: {
      name: 'read_file',
      description:
        'Read a UTF-8 text file from the workspace. Returns numbered lines. Use offset/limit for large files.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path relative to the workspace root' },
          offset: { type: 'integer', description: '1-based first line to return' },
          limit: { type: 'integer', description: 'How many lines to return (default 400)' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description:
        'Create or overwrite a file in the workspace (parent folders are created automatically). Only call this when the user explicitly asks you to create, save or edit a file, or a multi-step task needs a file saved to disk — never for ordinary chat replies like poems, notes, emails or stories.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path relative to the workspace root' },
          content: { type: 'string' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description:
        'Replace exactly one occurrence of `old` with `new` in a file. Fails if `old` is missing or appears more than once — include surrounding context to disambiguate.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          old: { type: 'string' },
          new: { type: 'string' },
        },
        required: ['path', 'old', 'new'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_dir',
      description: 'List entries in a workspace directory. Directories end with a slash.',
      parameters: {
        type: 'object',
        properties: { path: { type: 'string', description: 'Default: workspace root' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shell',
      description:
        process.platform === 'win32'
          ? 'Run a shell command in the workspace root with Windows cmd.exe (use dir, type, findstr, copy - not ls, pwd, cat or head). Returns combined stdout/stderr and the exit code. Use this for tests, git, and anything the file tools cannot do.'
          : 'Run a shell command in the workspace root with /bin/sh. Returns combined stdout/stderr and the exit code. Use this for tests, git, and anything the file tools cannot do.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string' },
          timeout_ms: { type: 'integer', description: 'Default 60000, max 300000' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remember',
      description:
        'Append a durable fact to your long-term memory (shown to you in every future chat). Save lasting facts the user shares about themselves — name, people, pets, birthdays, where they live or work, allergies or diet, strong likes and dislikes, how they want you to reply, ongoing projects and decisions — as they come up, not only when they say "remember". Always save it when the user explicitly says "remember…", "don\'t forget…" or "keep in mind…". Keep each fact short and self-contained. Skip small talk, one-off requests, and anything already in your memory.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string', description: 'The fact to remember, written as a short standalone sentence.' } },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_chat',
      description:
        'Search earlier chat messages — this conversation and every earlier chat you have with the user, including messages that scrolled out of the visible history. Use it whenever the user refers to something said earlier ("earlier", "last time", "we talked about…", "what did I say…", "remember when…") or you need a detail that is not in the visible conversation. Returns matching messages with their chat title, session_id, message index, date, speaker and text.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Words or a phrase to look for. Leave empty to list the most recent messages.',
          },
          scope: {
            type: 'string',
            enum: ['all', 'current'],
            description: '"all" (default) searches this conversation and your other chats with the user; "current" searches only this conversation.',
          },
          session_id: {
            type: 'string',
            description: 'Optional: search only one chat, using a session_id from an earlier result.',
          },
          limit: { type: 'integer', description: 'Maximum matches to return (default 8, max 20).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_chat',
      description:
        'Read messages from a chat, including earlier pages that scrolled out of view. Use it after search_chat when a match needs more context (pass its session_id and message index), or with before to page backwards through an earlier conversation.',
      parameters: {
        type: 'object',
        properties: {
          session_id: {
            type: 'string',
            description: 'Chat id from a search_chat result. Defaults to this conversation.',
          },
          index: {
            type: 'integer',
            description: 'Message index from a search_chat result; returns the messages around it.',
          },
          before: {
            type: 'integer',
            description: 'Return the messages just before this message index (page backwards through older messages).',
          },
          limit: { type: 'integer', description: 'How many messages to return (default 20, max 50).' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description: 'Fetch an http(s) URL and return it as plain text (HTML tags stripped).',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'computer',
      description:
        "Use this bot's own personal computer — a live desktop the user can watch — to do hands-on work instead of only describing it. Actions: open_app (app: files, terminal, browser, notes, settings), terminal (run a shell command in the bot's workspace), browse (open a URL in the computer's browser and read the page), type (write text into the Notes app), screenshot (save a picture of the screen to the Library), sleep. Use it for desktop requests and for everyday hands-on tasks the user could watch: writing or organizing files, creating documents, running commands or projects, checking something online, visiting a site, or showing the result with a screenshot.",
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['open_app', 'terminal', 'browse', 'type', 'screenshot', 'sleep'],
            description: 'What to do on the computer',
          },
          app: { type: 'string', description: 'App id for open_app: files, terminal, browser, notes, settings' },
          command: { type: 'string', description: 'Shell command for terminal' },
          url: { type: 'string', description: 'http(s) URL for browse or open_app browser' },
          text: { type: 'string', description: 'Text for type' },
          title: { type: 'string', description: 'Optional title for screenshot' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'device',
      description:
        "Use the user's connected mobile devices and emulators when a device integration is detected (iOS simulator via xcrun simctl, Android via adb, Maestro). Actions: status (which integrations are detected), list (connected devices/simulators), run_flow (run a Maestro YAML flow from the workspace on a device; requires Maestro and a connected device). Only offered when Settings → Devices → Enable device tools is on.",
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['status', 'list', 'run_flow'],
            description: 'What to do with the devices',
          },
          flow: {
            type: 'string',
            description: 'Workspace-relative path to a .yaml/.yml Maestro flow for run_flow',
          },
          timeout_ms: {
            type: 'integer',
            description: 'Timeout for run_flow in milliseconds (default 120000, max 300000)',
          },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_plan',
      description:
        'Create or update the visible task checklist for the current assignment. Call this at the start of any substantial multi-step task, then whenever a step starts, finishes, is blocked or is delegated. Mark a step completed only when it is actually done and verified.',
      parameters: {
        type: 'object',
        properties: {
          steps: {
            type: 'array',
            description: 'The full ordered checklist. Include id/title/status/note for each step.',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string', description: 'Existing step id (optional when adding)' },
                title: { type: 'string' },
                status: {
                  type: 'string',
                  enum: ['pending', 'in_progress', 'completed', 'blocked', 'delegated', 'under_review', 'cancelled'],
                },
                detail: { type: 'string' },
                note: { type: 'string', description: 'Short result/blocker note' },
                subtasks: { type: 'array', items: { type: 'object' } },
              },
              required: ['title'],
            },
          },
          note: { type: 'string', description: 'Optional short note about what changed' },
          decision: { type: 'string', description: 'Optional decision made while working (recorded in project memory)' },
          decision_reason: { type: 'string' },
        },
        required: ['steps'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ask_user',
      description:
        'Ask the user one or more structured questions using an interactive card (single choice, multiple choice, dropdown, slider, number, text, confirm, color, date). Use this instead of asking the user to type numbered options in plain text. During AFK Mode routine questions are auto-resolved from the recommended option; set important=true for decisions that need explicit approval.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short card title' },
          message: { type: 'string', description: 'Why you are asking' },
          important: { type: 'boolean', description: 'Requires explicit approval (not auto-resolved in AFK Mode)' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                prompt: { type: 'string' },
                type: {
                  type: 'string',
                  enum: ['single', 'multi', 'dropdown', 'text', 'confirm', 'slider', 'number', 'color', 'date'],
                },
                options: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      value: { type: 'string' },
                      description: { type: 'string' },
                      image: { type: 'string', description: 'Optional inline PNG, JPEG or WebP data URL, up to 48000 characters' },
                      recommended: { type: 'boolean' },
                    },
                  },
                },
                recommended: { description: 'Recommended option value (and brief reason in message)' },
                required: { type: 'boolean' },
                allowCustom: { type: 'boolean' },
                min: { type: 'number' },
                max: { type: 'number' },
                step: { type: 'number' },
                placeholder: { type: 'string' },
              },
              required: ['prompt', 'type'],
            },
          },
        },
        required: ['questions'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delegate_task',
      description:
        'Queue a separate assignment for another existing agent (or for yourself later) without stopping the current work. Respects permissions and queue limits. Returns the created task id.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short task title' },
          instructions: { type: 'string', description: 'Complete, self-contained instructions for the assignee' },
          bot_id: { type: 'string', description: 'Target agent id (optional; defaults to yourself)' },
          priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
          depends_on: { type: 'array', items: { type: 'string' }, description: 'Task ids that must complete first' },
        },
        required: ['title', 'instructions'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'record_deliverable',
      description: 'Register a real file, model, script, image, report or other artifact you produced so it appears in the project deliverables panel.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          path: { type: 'string', description: 'Workspace-relative path or external location' },
          kind: { type: 'string', enum: ['file', 'image', 'model', 'script', 'document', 'report', 'preview', 'test', 'other'] },
          status: { type: 'string', enum: ['completed', 'unfinished'] },
        },
        required: ['name'],
      },
    },
  },
];

/* ------------------------------------------------------------------ */
/* Execution                                                           */
/* ------------------------------------------------------------------ */

function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function runShell(command, cwd, timeoutMs) {
  return new Promise((resolve) => {
    const isWin = process.platform === 'win32';
    const child = isWin
      ? spawn('cmd.exe', ['/d', '/s', '/c', command], { cwd, windowsHide: true })
      : spawn('/bin/sh', ['-c', command], { cwd });

    let out = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (out += d.toString()));
    child.on('error', (err) => finish({ code: -1, out: `spawn failed: ${err.message}` }));
    child.on('close', (code) => finish({ code: code ?? -1, out }));

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already dead */
      }
      finish({ code: -1, out: `${out}\n[timed out after ${timeoutMs}ms]` });
    }, timeoutMs);
  });
}

/**
 * Run a tool call. Always resolves — failures come back as text the model
 * can read and react to, never as a thrown exception.
 */
export async function runTool(name, args, ctx) {
  const { workspace, bot } = ctx;
  try {
    switch (name) {
      case 'read_file': {
        const file = confine(workspace, args.path);
        const raw = fs.readFileSync(file, 'utf8');
        const lines = raw.split(/\r?\n/);
        const offset = Math.max(1, Number(args.offset) || 1);
        const limit = Math.min(2000, Number(args.limit) || 400);
        const slice = lines.slice(offset - 1, offset - 1 + limit);
        const numbered = slice
          .map((l, i) => `${String(offset + i).padStart(5)}| ${l}`)
          .join('\n');
        const more =
          offset - 1 + limit < lines.length
            ? `\n… ${lines.length - (offset - 1 + limit)} more lines`
            : '';
        return truncate(numbered + more, MAX_OUT);
      }

      case 'write_file': {
        const file = confine(workspace, args.path);
        const committed = ctx.work?.beforeWrite?.(workspace, file, args.content ?? '');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, args.content ?? '', 'utf8');
        committed?.();
        const bytes = Buffer.byteLength(args.content ?? '');
        return `wrote ${bytes} bytes to ${args.path}`;
      }

      case 'edit_file': {
        const file = confine(workspace, args.path);
        const raw = fs.readFileSync(file, 'utf8');
        const oldStr = args.old ?? '';
        if (!oldStr) return 'error: `old` was empty';
        const first = raw.indexOf(oldStr);
        if (first === -1) return `error: could not find that text in ${args.path}`;
        if (raw.indexOf(oldStr, first + 1) !== -1) {
          return `error: that text appears more than once in ${args.path}; include more context`;
        }
        const next = raw.slice(0, first) + (args.new ?? '') + raw.slice(first + oldStr.length);
        const committed = ctx.work?.beforeWrite?.(workspace, file, next);
        fs.writeFileSync(file, next, 'utf8');
        committed?.();
        return `edited ${args.path}`;
      }

      case 'list_dir': {
        const dir = confine(workspace, args.path ?? '.');
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        if (!entries.length) return '(empty directory)';
        return entries
          .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
          .sort()
          .join('\n');
      }

      case 'shell': {
        const timeout = Math.min(300_000, Number(args.timeout_ms) || 60_000);
        const { code, out } = await runShell(String(args.command ?? ''), workspace, timeout);
        return truncate(`exit ${code}\n${out || '(no output)'}`, MAX_OUT);
      }

      case 'remember': {
        const res = rememberFact(bot, args.text);
        if (!res.text) return 'error: nothing to remember';
        if (!res.added) return `already in memory: ${res.text}`;
        writeMemoryFile(workspace, bot);
        return `remembered: ${res.text}`;
      }

      case 'search_chat': {
        return searchChatHistory({
          bot,
          currentSession: ctx.session || null,
          sessions: ctx.sessions || [],
          groups: ctx.groups || [],
          query: args.query,
          scope: args.scope,
          sessionId: args.session_id || null,
          limit: args.limit,
          excludeFromIndex:
            ctx.turnStartIndex === null || ctx.turnStartIndex === undefined
              ? null
              : ctx.turnStartIndex,
        });
      }

      case 'read_chat': {
        return readChatHistory({
          bot,
          currentSession: ctx.session || null,
          sessions: ctx.sessions || [],
          groups: ctx.groups || [],
          sessionId: args.session_id || null,
          index: args.index,
          before: args.before,
          limit: args.limit,
        });
      }

      case 'fetch_url': {
        const url = String(args.url ?? '');
        if (!/^https?:\/\//i.test(url)) return 'error: only http(s) URLs are allowed';
        const res = await fetch(url, {
          signal: AbortSignal.timeout(20_000),
          headers: { 'User-Agent': 'noru/0.1' },
        });
        const body = await res.text();
        const text = /html/i.test(res.headers.get('content-type') ?? '')
          ? stripHtml(body)
          : body;
        return truncate(`HTTP ${res.status}\n\n${text}`, MAX_OUT);
      }

      case 'generate_image': {
        return await runGenerateImageTool(ctx.cfg, args);
      }

      case 'update_plan': {
        if (!ctx.work?.updatePlan) return 'error: task plans are not available in this context';
        return await ctx.work.updatePlan(args);
      }

      case 'ask_user': {
        if (!ctx.work?.askUser) return 'error: question cards are not available in this context';
        return await ctx.work.askUser(args);
      }

      case 'delegate_task': {
        if (!ctx.work?.delegateTask) return 'error: delegation is not available in this context';
        return await ctx.work.delegateTask(args);
      }

      case 'record_deliverable': {
        if (!ctx.work?.recordDeliverable) return 'error: deliverables are not available in this context';
        return await ctx.work.recordDeliverable(args);
      }

      default:
        if (name === 'computer') {
          return await runComputerTool(args, { bot, workspace: ctx.workspace, settings: ctx.settings, cfg: ctx.cfg });
        }
        if (name === 'device') {
          return await runDeviceTool(args, { bot, workspace, settings: ctx.settings, cfg: ctx.cfg });
        }
        if (name === 'use_app') {
          return await runConnectorTool(name, args, { bot });
        }
        if (isBuiltinTool(name)) {
          return await runBuiltinTool(name, args, { workspace, bot });
        }
        return `error: unknown tool "${name}"`;
    }
  } catch (err) {
    return `error: ${err?.message ?? String(err)}`;
  }
}

/** Tools that mutate the world need approval when mode is 'ask'. */
export const RISKY_TOOLS = new Set(['write_file', 'edit_file', 'shell']);
