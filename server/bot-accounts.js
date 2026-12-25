/**
 * Per-bot accounts.
 *
 * Every bot can own app accounts (connector accounts with `botId` set) and
 * choose which accessible account is active for each app via
 * `bot.activeAccounts`. This module exposes the `my_accounts` built-in tool
 * for listing/selecting those accounts; the real enforcement lives in
 * connectors.js (`connectedAppsForBot`, `runConnectorTool`).
 */
import { connectedAppsForBot, activeAccountFor } from './connectors.js';

export const ACCOUNTS_PROMPT = [
  'You can have your own accounts for apps like Gmail, Google Drive, GitHub, Slack and the rest of the connector catalog.',
  'Your own accounts are private to you; shared user accounts are only available when the user has shared them with you.',
  'Use my_accounts with action=list to see every account you can use and which one is active, and action=select (app + account) to switch which account you use for an app.',
  'You cannot sign up for or create real Google, email or other service accounts by yourself — those services need the user\'s own sign-in and consent. If the user asks for your own account and none is connected, explain kindly that they can connect one for you in Bot Settings → Apps & accounts → Connect apps (while editing you), then offer to use it as soon as it is connected.',
  'If the user cannot set up a Google Cloud project (for example because their Google account is too new or under 18), they can still connect Gmail with the "Gmail (App Password)" app instead — it only needs 2-Step Verification and a Google App Password from myaccount.google.com/apppasswords. They enter the App Password in Connect apps, never in chat.',
  'Never ask the user to paste passwords or recovery codes into chat, and never pretend an account exists or that you signed in.',
].join(' ');

function accountLabel(account, def) {
  const cred = account?.credentials || {};
  const email = cred.googleEmail || cred.email || '';
  const label = String(account?.label || '').trim();
  if (email && label && label.toLowerCase() !== email.toLowerCase()) return `${label} <${email}>`;
  return email || label || def?.name || 'Account';
}

function describeAccount(account, def, bot, activeId) {
  const own = account.botId && account.botId === bot?.id;
  const parts = [
    account.id === activeId ? '[active]' : '[available]',
    accountLabel(account, def),
    own ? '(your own account)' : '(shared by the user)',
    `id: ${account.id}`,
  ];
  return parts.join(' ');
}

function resolveAccount(app, ref, bot) {
  const raw = String(ref ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const list = app.accounts;
  return (
    list.find((a) => a.id === raw) ||
    list.find((a) => String(a.label || '').trim().toLowerCase() === lower) ||
    list.find((a) => String(a.credentials?.googleEmail || '').trim().toLowerCase() === lower) ||
    list.find((a) => String(a.credentials?.email || '').trim().toLowerCase() === lower) ||
    (/^\d+$/.test(raw) ? list[Number(raw) - 1] : null) ||
    null
  );
}

export const ACCOUNTS_TOOL = {
  name: 'my_accounts',
  title: 'My accounts',
  description:
    'List the app accounts you can use (your own accounts plus accounts shared with you) and choose which account is active for an app. Actions: list (default), select (app + account), clear (optional app). Never returns passwords or tokens.',
  risk: 'safe',
  parameters: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['list', 'select', 'clear'],
        description: 'list (default), select an account for an app, or clear the selection',
      },
      app: { type: 'string', description: 'App id or name, e.g. "gmail", "github" or "GitHub"' },
      account: {
        type: 'string',
        description: 'Account id, label, email or number shown by list (for select)',
      },
    },
  },
  async run(args = {}, { bot } = {}) {
    if (!bot) return 'error: no bot context for accounts';
    const action = String(args.action || 'list').toLowerCase();
    const apps = connectedAppsForBot(bot);
    const activeFor = (app) => activeAccountFor(bot, app.def.id, app.accounts);

    if (action === 'list') {
      if (!apps.length) {
        return 'No app accounts are available to you yet. The user can connect one for you in Bot Settings → Apps & accounts → Connect apps (while editing you).';
      }
      const lines = [];
      for (const app of apps) {
        const active = activeFor(app);
        lines.push(`${app.def.name} (app id: "${app.def.id}") — active: ${active ? accountLabel(active, app.def) : 'none'}`);
        for (const acct of app.accounts) {
          lines.push(`- ${describeAccount(acct, app.def, bot, active?.id)}`);
        }
      }
      return lines.join('\n');
    }

    const appRef = String(args.app || '').trim().toLowerCase();
    if (!appRef) return `error: tell me which app (for example gmail or github). Available apps: ${apps.map((a) => a.def.id).join(', ') || 'none'}`;
    const app =
      apps.find(({ def }) => def.id === appRef) ||
      apps.find(({ def }) => def.name.toLowerCase() === appRef) ||
      apps.find(({ def }) => def.name.toLowerCase().replace(/[^a-z0-9]/g, '') === appRef.replace(/[^a-z0-9]/g, '')) ||
      null;
    if (!app) {
      return `error: no connected account for "${args.app}". Apps available to you: ${apps.map((a) => a.def.id).join(', ') || 'none'}`;
    }

    if (action === 'clear') {
      const next = { ...(bot.activeAccounts || {}) };
      delete next[app.def.id];
      bot.activeAccounts = next;
      return `Cleared your selected account for ${app.def.name}. I will use ${accountLabel(app.accounts[0], app.def)} by default.`;
    }

    if (action !== 'select') return `error: unknown action "${args.action}" (use list, select or clear)`;
    const acct = resolveAccount(app, args.account, bot);
    if (!acct) {
      const choices = app.accounts.map((a, i) => `${i + 1}. ${accountLabel(a, app.def)} (id: ${a.id})`).join('; ');
      return `error: account "${args.account ?? ''}" not found for ${app.def.name}. Available: ${choices}`;
    }
    bot.activeAccounts = { ...(bot.activeAccounts || {}), [app.def.id]: acct.id };
    return `Now using ${app.def.name} account "${accountLabel(acct, app.def)}" (${acct.botId === bot.id ? 'your own account' : 'shared by the user'}).`;
  },
};
