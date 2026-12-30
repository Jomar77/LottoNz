---
name: verify-lottonz
description: Launch, drive and prove the LottoNz Smart Picker for real - the React page (Latest Result, Bell Curve and Strategies ticket generators, Check Your Own Numbers) against a live FastAPI api/ - and capture screenshots, ARIA snapshots and API responses as evidence. Use to confirm a change works in the running app (not just tests), to reproduce a UI or API bug, or to read-only check production at lottonz.jncrd.dev.
---

# verify-lottonz

Drives the app the way a visitor does: a production build of `Frontend/` on `vite preview`, talking to `api/` running under Python 3.14 (the CI and Dockerfile version), reading a disposable copy of the draw history. Everything lives in `scripts/`; run them from anywhere.

Out of scope: `training/`, `eval/` and the `/ask` model (Colab / the ProDesk box only). `/ask` is only checked to be switched off. The Ask box is hidden unless the build sets `VITE_ASK_ENABLED=true`.

Read `features/README.md` before driving; each feature file is a recipe.

## Launch

```bash
.claude/skills/verify-lottonz/scripts/launch.sh
```

- Needs Docker, Node 22.12+ (CI uses 24) and `curl`. No local Python needed.
- Seeds an empty data dir at `/tmp/verify-lottonz-scratch/<ts>/data/` with a copy of `Frontend/public/results.json` (the app has no database; this file is all its data) and points the API at it with `RESULTS_JSON_PATH`, like the box.
- API: container `verify-lottonz-api-<ts>` from `python:3.14-slim`, checkout mounted read-only, deps from `api/requirements.txt` in a cached volume `verify-lottonz-venv-<req hash>`. Listens on `127.0.0.1:5380`, CORS set to the web origin. On a box behind an HTTPS proxy it passes `HTTPS_PROXY` and the CA (`PIP_CERT` / `SSL_CERT_FILE`) into the container.
- Frontend: `npm ci` if `Frontend/node_modules` is missing, then the CI build (`tsc && vite build`) with `VITE_API_BASE_URL=http://127.0.0.1:5380`, written to the scratch dir, served by `vite preview` on `127.0.0.1:5301`.
- Ready = `/health` reports `draws_loaded > 0` and the page serves the LottoNz title. Prints `RUN=<evidence dir>`. First run takes 1-3 min (pip); later runs ~20 s.
- Ports: `VERIFY_API_PORT` (default 5380), `VERIFY_WEB_PORT` (default 5301). Two runs side by side need different ports; each run has its own container, data dir and preview. Never drive a run you did not launch.
- The `results.json` in the repo can be months old, so `/health` may say `"stale": true` and the page shows "this may be out of date". That is the data, not a launch fault.

Teardown is `cleanup.sh` (below).

## Doctor

```bash
.claude/skills/verify-lottonz/scripts/doctor.sh      # exit 0 = worth driving
```

Read-only. Checks the run's container is running, `/health.draws_loaded` equals the run's `results.json` length, the API sends `Access-Control-Allow-Origin` for the web origin, the preview PID is alive and serves LottoNz, and the built bundle points at this run's API. It prints the commit the run was launched from next to the checkout's current commit: if they differ, relaunch. Run it first whenever anything looks off.

## Drive

Browser features (Playwright, Chromium):

```bash
.claude/skills/verify-lottonz/scripts/drive.sh strategies            # one feature
.claude/skills/verify-lottonz/scripts/drive.sh latest-result bell-curve strategies strategies-offline manual-check
```

- Default: Chromium runs in `mcr.microsoft.com/playwright:v1.49.0-noble` with `--network host` (for boxes with no browser). `playwright@1.49.0` is installed once into the volume `verify-lottonz-pw-1.49.0`. Override the image with `VERIFY_PW_IMAGE` and `VERIFY_PW_VERSION` together.
- Where a browser exists: `cd Frontend && npx playwright install chromium`, then `VERIFY_BROWSER=local .claude/skills/verify-lottonz/scripts/drive.sh <feature>` (uses `Frontend/node_modules`).
- Every journey opens the page, waits for the `Latest Result` heading, presses `Accept & Close` on the cookie notice, then acts through roles and accessible names (`Strategies`, `More tickets`, `Generate 2 Tickets`, `Six numbers to check`, `Check Against Dataset`). Exit code 0 only if every named feature passed.

API features (curl):

```bash
.claude/skills/verify-lottonz/scripts/api.sh
```

`/health`, `/predict/weighted` (constraints + seed determinism), `/predict/strategies`, `/predict/strategies/weighted` (subset + 422), `/ask` off, and the hot reload of `RESULTS_JSON_PATH` (replaces the run's file, watches `/health`, restores it).

`VERIFY_RUN=<evidence dir>` targets an older run instead of the newest (`$VERIFY_OUT/current`).

## Evidence

Everything goes to `${VERIFY_OUT:-/tmp/verify-lottonz}/<UTC timestamp>/`, outside the repo:

| Path | What |
|---|---|
| `run.env` | ports, container, PID, commit launched from |
| `build.log`, `web.log`, `api.log` | frontend build, preview log, API container log (saved by cleanup) |
| `<feature>/before-1280.png`, `after-1280.png`, `after-390.png` | page before and after the journey, desktop and phone widths |
| `<feature>/after.aria.txt` | ARIA snapshot of the end state |
| `<feature>/result.json` | pass/fail, each action with what was observed, API responses the page received, console errors |
| `api/*.json`, `api/*.status` | every API body and status code from `api.sh` |

Proof standards:
- Use the real user path: clicks and typing on the built page, real HTTP to the real API. No test-only endpoints or state setters.
- Record the action and the resulting state (`result.json` steps), not only the last screen.
- Check side effects: the strategies journey compares the tickets on the page with the API's JSON for the same request; the reload journey reads `/health` after replacing the data file.
- The only fault injection is `strategies-offline`, which refuses the page's requests to the API (a separate service in production) to show the fallback a visitor gets when `lottonz-api` is down.
- UI proof for a PR needs the 390 px and 1280 px screenshots (CLAUDE.md merge policy).

## Cleanup

```bash
.claude/skills/verify-lottonz/scripts/cleanup.sh     # VERIFY_RUN=<dir> for an older run
```

Saves the API log into the evidence dir, removes this run's container by name, kills this run's preview by its recorded PID (process group), deletes the run's scratch dir. Evidence stays. The cached volumes `verify-lottonz-venv-*` and `verify-lottonz-pw-*` stay for speed; the script prints the command to remove them. Run cleanup after every failed attempt too.

## Live check

```bash
.claude/skills/verify-lottonz/scripts/live-check.sh   # LIVE_WEB / LIVE_API override the URLs
```

GET only, never sign-in, forms or `/ask` (it spends the box's model budget). Checks `https://lottonz.jncrd.dev/` (200, LottoNz, CSP allows the API), `/results.json` (draw count and newest date) and `https://lottonz-api.jncrd.dev/health` (status, version, draws, `stale`). Writes headers and bodies to `$VERIFY_OUT/live-<ts>/`. Exit 1 on any failure. A sandbox whose proxy blocks `*.jncrd.dev` gets status `000`: that is the sandbox, not the site.

## Helpers

All in `.claude/skills/verify-lottonz/scripts/`, executable:

| Script | Invocation | Does |
|---|---|---|
| `launch.sh` | `launch.sh` | fresh API + built frontend, prints `RUN=` |
| `doctor.sh` | `doctor.sh` | read-only health of the current run |
| `drive.sh` | `drive.sh <feature>...` | browser journeys via `drive.mjs` |
| `drive.mjs` | (called by `drive.sh`) | the journeys; add a feature as a new key in `features` |
| `api.sh` | `api.sh` | API journeys with curl |
| `cleanup.sh` | `cleanup.sh` | teardown, keeps evidence |
| `live-check.sh` | `live-check.sh` | read-only production check |
| `common.sh` | sourced | paths, ports, `load_run` |
