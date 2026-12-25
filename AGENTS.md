# Agent notes - Nova (`abacus-lite`)

## Standing instruction: automatically update the owner's Nova

After any change to the app source (`public/`, `server/`, `electron/`, `cloud/`,
or `package.json`), update the owner's installed Nova **automatically, without
asking first**:

1. Run `node scripts/owner-update.mjs` from this folder (`abacus-lite/`).
   It builds `dist/Nova Setup <version>.exe` with electron-builder, backs up
   `~/.noru/state.json` + `config.json` as `before-owner-update-<ts>-*.json`,
   closes the running installed Nova, installs silently (`/S`), relaunches the
   installed app, and verifies its `/api/state` + `/api/update/check`.
   (`node scripts/owner-update.mjs --no-build` reinstalls the existing dist
   installer; `dist-build-owner-auto.log` holds the build log.)
2. If `cloud/*.js` changed, restart the gateway too (old PID is in
   `~/.noru/cloud.pid`, started as `node cloud\start.js` in this folder on
   `127.0.0.1:8787`): back up `~/.noru/cloud-data.json` first, stop the old
   PID, start detached with stdout/stderr redirected to `~/.noru/cloud.log` and
   `~/.noru/cloud.err`, update `cloud.pid`, then check `/v1/me` with a fresh
   `x-noru-device` header. The gateway scans `dist/` for the newest
   `Nova Setup X.Y.Z.exe` on every `/v1/update/latest` request, so a fresh
   build is offered to the app as soon as it exists (no restart needed).
3. Never edit `~/.noru/state.json` by hand, never leave Nova closed, and never
   install a stale `dist/Nova Setup *.exe` - always rebuild from current source.
   Installing over the app keeps all data in `~/.noru/` (state, config) and
   Electron's data in `%APPDATA%\Nova`.
4. Report the new version, installed path, running PID/API port, and the
   verification results.

## App facts

- Project: `C:\Users\caleb\OneDrive\Documents\Default Project\abacus-lite`
- Installed app: `%LOCALAPPDATA%\Programs\Nova\Nova.exe` (NSIS per-user install;
  version in `package.json` / exe FileVersion)
- Live data: `%USERPROFILE%\.noru\state.json`, `config.json`,
  `cloud-data.json`, `cloud-env.json`
- Gateway: `node cloud\start.js` in this folder, `http://127.0.0.1:8787`
- Local app API: OS-assigned `127.0.0.1:<port>` owned by the installed
  `Nova.exe` main process (find it via `Get-NetTCPConnection`)
- Tests live in `%TEMP%\opencode\village-test\` (not in the repo).
