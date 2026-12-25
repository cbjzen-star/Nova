// Loads local secrets from %USERPROFILE%\.noru\cloud-env.json (never committed)
// then starts the Nova Cloud gateway + Discord bot.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const envFile = process.env.NORU_CLOUD_ENV || path.join(os.homedir(), '.noru', 'cloud-env.json');
try {
  const raw = fs.readFileSync(envFile, 'utf8').replace(/^\uFEFF/, '');
  const data = JSON.parse(raw);
  let loaded = 0;
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined || value === '') continue;
    process.env[key] = String(value);
    loaded++;
  }
  console.log(`nova-cloud: loaded ${loaded} settings from ${envFile}`);
} catch (err) {
  console.warn(`nova-cloud: could not read ${envFile} (${err.message}) — using process env only.`);
}

const { main } = await import('./server.js');
await main();
