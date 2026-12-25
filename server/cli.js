#!/usr/bin/env node
/**
 * Nova CLI — small helpers for running the app.
 *
 *   node server/cli.js start    launch the web server (port 4747)
 *   node server/cli.js help     this text
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const command = process.argv[2] || 'help';

async function main() {
  if (command === 'start') {
    const child = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
      stdio: 'inherit',
    });
    child.on('exit', (code) => process.exit(code ?? 0));
    return;
  }

  console.log(`
  Nova CLI

  Usage: node server/cli.js <command>

  Commands:
    start     launch the Nova web server (http://localhost:4747)
    help      show this text
`);
}

main().catch((err) => {
  console.error(`error: ${err?.message ?? err}`);
  process.exit(1);
});
