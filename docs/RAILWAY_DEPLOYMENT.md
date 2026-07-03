# Deployment Guide — Railway (API) + Vercel (frontend)

**Scope:** first production deployment of the FastAPI backend to Railway and wiring it
to the frontend already live on Vercel at **https://lottonz.jncrd.dev** (currently not
connected to any backend — the "generate your own" flow silently targets
`http://localhost:8000` because `VITE_API_BASE_URL` was never set). Executed after
`feat/strategy-checklist-live-filter` is merged to `main`. Written 2026-07-03, revised for the
Vercel-frontend split. Reviewed by a cloud-engineering pass and a devil's-advocate
pass; disagreements are resolved and noted inline.

---

## 0. Architecture (read before touching anything)

| Piece | Where | Notes |
|---|---|---|
| `lottonz-api` | Railway — one project, one service | FastAPI via `uvicorn api.main:app`, builds from **repo root** |
| Frontend | Vercel (existing project) | Static Vite/React SPA at `lottonz.jncrd.dev`; `Frontend/vercel.json` provides the SPA fallback rewrite — it is load-bearing, do not delete it |

**Why the API must build from the repo root (not `api/`):** `api/deps.py` inserts
`research/` onto `sys.path` and imports the prediction engine from it, and
`api/config.py` resolves `results.json` at `<repo root>/Frontend/public/results.json`.
Scoping Railway's root directory to `api/` removes both from the container and the app
crashes at import time, before the health check ever runs. Do not let anyone
"simplify" this later.

**No circular config anymore.** With the frontend domain already fixed
(`lottonz.jncrd.dev`), the API's `CORS_ORIGINS` can be set before the first deploy.
The only cross-wiring left: the frontend needs the API's URL **at build time**
(`VITE_API_BASE_URL` is baked into the JS bundle by Vite), so the Railway deploy must
finish — and its domain must be known — before the Vercel side is configured and
rebuilt.

**Deploy order:** Railway API first → verify healthy → set `VITE_API_BASE_URL` on
Vercel → redeploy frontend → end-to-end checks.

---

## 1. Pre-deployment checklist

- [ ] `feat/strategy-checklist-live-filter` merged to `main` and pushed to GitHub; full test suite green.
- [ ] Railway account exists; the Railway GitHub App is installed and granted access to this repo.
- [ ] Access to the Vercel project that serves `lottonz.jncrd.dev` (you'll need to add
      an environment variable and trigger a redeploy).
- [x] **Rate limit `/predict/strategies/weighted`.** It is the heaviest endpoint
      (strategy engine + minimal-swap repair) **and it is the exact endpoint the
      frontend calls** (`dataService.ts`). It now carries the same `30/minute`
      decorator as `weighted.py` and `strategies.py` — done as part of the merge to
      `main` (see `PLAN.md` §M1).
- [ ] **Decide: Railway-generated domain vs custom API subdomain.** You own
      `jncrd.dev`, so consider attaching e.g. `api.jncrd.dev` (or
      `lottonz-api.jncrd.dev`) as a Railway custom domain (simple CNAME). Strongly
      recommended: because `VITE_API_BASE_URL` is baked into the frontend bundle, a
      stable custom domain means you never rebuild the frontend just because the
      Railway-generated hostname changed. Either works; the guide notes both.
- [ ] Confirm `research/.env` is untracked (it is — only `.env.example` is committed
      and `research/.gitignore` covers `.env`). Never `git add -A` from the research dir.
- [ ] Know where the scraper runs. The 30-day data refresh only works in production if
      `refresh_data.py` runs somewhere with git push access to `main`. Confirm the
      cadence owner before relying on "auto-refresh."

---

## 2. Phase 1 — create the Railway project and API service

1. Dashboard: **New Project → Deploy from GitHub repo** → select this repo. Rename the
   service `lottonz-api`. One project, one service — the frontend lives on Vercel.
2. If the first build auto-starts before you've configured anything, cancel it — the
   auto-detected build will be wrong (there is no root-level `requirements.txt`,
   `railway.json`, or Procfile for Railpack to detect Python from).
3. Set the deploy branch to `main` (Settings → Source).

CLI alternative: `railway init --name lottonz`, then `railway add --service lottonz-api`.

---

## 3. Phase 2 — get the API's public domain

**Settings → Networking → Generate Domain** (or `railway domain`) and record the
`*.up.railway.app` hostname — or attach the custom domain decided in §1 (Railway shows
the CNAME target to add in your DNS; propagation is usually minutes).

**Confirmed for this deploy:** the generated hostname is
`https://lottonz-production.up.railway.app` — `/health` returns 200 (verified). No
custom domain was attached; the guide's "generated vs custom" decision (§1) resolved
in favor of the generated `up.railway.app` hostname.

You need this hostname in two places later: nowhere on Railway itself, but in Vercel's
`VITE_API_BASE_URL` (§5). Railway **private networking is irrelevant** in this
topology — the SPA runs in the end user's browser and can only reach the API's public
domain.

---

## 4. Phase 3 — configure `lottonz-api`

### Service settings

| Setting | Value | Why |
|---|---|---|
| Root directory | *(leave unset — repo root)* | See §0. Isolating to `api/` breaks imports and data paths |
| Builder | Railpack (default) | Do not switch to Nixpacks (legacy) |
| Build command | `pip install -r api/requirements.txt` | No root `requirements.txt` exists; auto-detection has nothing to find. This one file is sufficient — the research modules the API imports need only numpy/pandas/scipy, never the scraper deps |
| Start command | `python -m uvicorn api.main:app --host 0.0.0.0 --port $PORT --workers 1 --proxy-headers --forwarded-allow-ips="*"` | Flag-by-flag rationale below. Note the `python -m` prefix — see the PATH gotcha below the table |
| Healthcheck path | `/health` | Returns `{status, version, draws_loaded}`; Railway won't route traffic to a deploy until this passes |
| Healthcheck timeout | ~100 s | The startup lifespan hook loads `results.json` and builds the DataFrame before the app is ready |
| Restart policy | On failure | Avoids restart-looping a genuinely broken deploy |
| Watch paths | `api/**`, `research/**`, `Frontend/public/results.json`, `Frontend/public/predictions.json` | Frontend-UI-only commits must not redeploy the API; scraper data commits must (the API serves predictions computed from that data) |

**Required: root-level `railpack.json`.** Because the build root stays at the repo root
(§0) and no Python marker file (`requirements.txt`, `pyproject.toml`, `Pipfile`,
`main.py`) lives there, Railpack's provider autodetection finds nothing —
`nixpacksProviders` comes back `[]` in the deployment metadata — and the build container
never gets Python/pip installed at all. The custom build command above then fails with
`sh: 1: pip: not found` even though it's spelled correctly, because there's no `pip`
binary in the image to run it. Commit a `railpack.json` at the **repo root** (not
`api/`) forcing the provider:

```json
{
  "$schema": "https://schema.railpack.com",
  "provider": "python"
}
```

This only selects the language runtime; the Build/Start commands above still come from
the service settings and are unaffected.

**Required: `python -m uvicorn`, not a bare `uvicorn` start command.** Even with the
provider forced and `pip install` succeeding at build time, a bare `uvicorn ...` start
command fails at runtime with `uvicorn: command not found` and the healthcheck times out
(`1/1 replicas never became healthy`). mise (which Railpack uses to manage the Python
install) puts `python`/`pip` shims on `PATH` in the runtime image, but pip-installed
console scripts like the `uvicorn` binary land in a directory that isn't added to `PATH`
there. Invoking it as a module (`python -m uvicorn ...`) only needs `python` on `PATH`
plus `uvicorn` importable from site-packages — both already true — and sidesteps the gap
entirely.

**Start command, flag by flag:**

- `--host 0.0.0.0 --port $PORT` — mandatory on Railway; the container port is injected
  at runtime. Do not set a `PORT` variable manually.
- `--workers 1` — **required**, not a cost choice. The slowapi rate limiter uses
  in-process memory (`api/limiter.py`); N workers silently gives every client N× the
  limit. Same reason replicas must stay at 1 (§7).
- `--proxy-headers --forwarded-allow-ips="*"` — without these, every request appears
  to come from Railway's edge proxy IP and *all users share one rate-limit bucket*.
  With them, `get_remote_address` sees the real client IP. **Known trade-off (review
  disagreement, resolved):** trusting `*` means a client that sends its own
  `X-Forwarded-For` header can potentially spoof a fresh identity per request and
  bypass the per-IP limit, because Railway does not publish a pinnable edge IP range.
  Accepted for launch with these caveats made explicit: the limiter is an **abuse
  throttle, not a security boundary**; the container is only reachable through
  Railway's edge; and the post-launch hardening path is a custom slowapi `key_func`
  that reads Railway's own edge-set client header instead of trusting the full XFF
  chain (code change — tracked in §8, not part of this deploy).

### Environment variables

| Variable | Value | Notes |
|---|---|---|
| `RAILPACK_PYTHON_VERSION` | `3.14` | Matches local dev (CLAUDE.md). numpy/scipy/pandas current releases all declare 3.14 support, but cp314 wheel resolution on Railway's builder was not directly verifiable in review — **watch the first build live** (§6). If it falls back to compiling from source (very slow build, gcc output in logs), repin to `3.12` and note it in STATUS.md |
| `CORS_ORIGINS` | `https://lottonz.jncrd.dev` | Exact scheme + host, no trailing slash. `api/config.py` matches origins exactly — wildcards are not supported. If you want Vercel **preview deployments** to reach the API too, their `*-<hash>.vercel.app` origins won't match; either accept that previews run without a backend, or append the specific preview origin you're testing (comma-separated) temporarily |
| `RESULTS_JSON_PATH` | *(leave unset)* | The default already resolves correctly when building from repo root |

---

## 5. Phase 4 — connect the Vercel frontend

The site at `lottonz.jncrd.dev` is currently a static shell with no backend: the
bundle's API base URL defaulted to `http://localhost:8000` at build time, so every
"generate your own" request from a visitor's browser fails. Fixing it is a Vercel
environment variable plus a rebuild:

1. Vercel dashboard → the project serving `lottonz.jncrd.dev` → **Settings →
   Environment Variables** → add `VITE_API_BASE_URL` =
   `https://lottonz-production.up.railway.app` (the confirmed Railway-generated
   hostname for this deploy). No trailing slash. Scope it to **Production** (add
   Preview too only if you also added preview origins to `CORS_ORIGINS` — see §4).
2. **Redeploy the frontend.** This is mandatory, not optional: Vite env vars are
   build-time constants, so the variable does nothing until a new build bakes it in.
   Trigger via Deployments → Redeploy (with build cache off, to be safe) or push any
   commit to the production branch.
3. Sanity-check the Vercel project config while you're there (it's live, so these are
   presumably already right): root directory `Frontend`, build command
   `npm run build`, output `dist`. `Frontend/vercel.json`'s rewrite-all-to-`/` is the
   SPA fallback on Vercel — keep it.

**Ongoing:** Vercel auto-deploys on push to `main` per its own project settings, which
is what refreshes the static `results.json`/`predictions.json` copies in the bundle
when the 30-day scraper commit lands. If the Vercel project has an "Ignored Build
Step" configured, make sure it does **not** skip commits that only touch
`Frontend/public/*.json`, or the site serves stale draw data while the API serves
fresh — the same class of drift the review flagged.

---

## 6. Phase 5 — first API deploy

1. Trigger the Railway deploy (push to `main`, or "Deploy" in the dashboard).
2. **Watch the build live** (dashboard build logs, or
   `railway logs --service lottonz-api --build --lines 200`). You are watching for
   exactly one thing: pip resolving numpy/pandas/scipy as **wheels** (seconds each).
   If you see compiler output instead, stop, set `RAILPACK_PYTHON_VERSION=3.12`,
   and redeploy.
3. Wait for the `/health` healthcheck to pass, then do §5 (Vercel wiring), then §7.

---

## 7. Phase 6 — verification checklist

| # | Check | Pass criterion |
|---|---|---|
| 1 | API health | `GET https://lottonz-production.up.railway.app/health` → 200 with `"status":"ok"`, `"version":"1.0.0"`, `"draws_loaded"` ≈ 1874 |
| 2 | API docs | `/docs` loads Swagger UI; "Try it out" on `GET /predict/weighted` returns a ticket array |
| 3 | Rate limiting | 31 requests to `/predict/weighted` **or** `/predict/strategies` within a minute → 31st is `429`, responses carry `X-RateLimit-Limit` / `X-RateLimit-Remaining` headers. **Do not test against `/predict/strategies/weighted`** — it has no limiter (§1) and will falsely look broken |
| 4 | Per-client limiting | The 429 applies per client IP, not globally — a second network/device still gets 200s while the first is throttled. Proves the proxy-header flags took effect; if *everyone* gets throttled together, the limiter is keying on Railway's edge IP |
| 5 | CORS enforced | Browser devtools on `https://lottonz.jncrd.dev`: API fetches succeed with no console CORS errors. A request with a forged `Origin: https://evil.example` gets no `Access-Control-Allow-Origin` back. A `429` response still carries the CORS header (already covered by the H1/H2 test suite; spot-check live) |
| 6 | Frontend static data | `lottonz.jncrd.dev` renders; `/results.json` and `/predictions.json` load same-origin from Vercel |
| 7 | End-to-end | On `lottonz.jncrd.dev`, the "generate your own" flow calls `lottonz-production.up.railway.app/predict/strategies/weighted` (visible in the Network tab) and renders results — proves the new `VITE_API_BASE_URL` was baked into the Vercel build. If it still calls `localhost:8000`, the redeploy in §5.2 didn't happen or used a cached build |
| 8 | SPA fallback | Hard-refresh on a non-root path of `lottonz.jncrd.dev` does not 404 (`vercel.json` rewrite) |
| 9 | Watch-path isolation | Push a `Frontend/src/**`-only commit → Vercel redeploys, Railway does **not**. Push an `api/**`-only commit → Railway redeploys, Vercel's build is wasted-but-harmless (or skipped, per its ignored-build-step config) |
| 10 | Version single-sourcing | Bump `api/__version__.py`, push, confirm `/health` reports the new version |

---

## 8. Operations runbook

**Auto-deploy & data refresh.** Every push to `main` triggers: Railway, if the diff
matches the API's watch paths; Vercel, per its own project settings. The scraper's
~30-day commit touches `Frontend/public/results.json` + `predictions.json`, which
deliberately hits **both** platforms: Railway redeploys the API (fresh cache from the
lifespan hook) and Vercel rebuilds the site (fresh static copies). Docs-only commits
deploy nothing on Railway. Remember the healthcheck only proves data *loaded*, not
that the engines produce sensible output — the test suite before merge is the real gate.

**Rollback.**
- *API:* Railway dashboard → Deployments → pick the last good deployment →
  **Redeploy** (replays the prior build artifact; fast, no git revert needed).
  History: `railway deployment list --service lottonz-api --limit 20`.
- *Frontend:* Vercel dashboard → Deployments → **Promote to Production** on a prior
  deployment (instant, no rebuild).
- Source-level rollback for either: `git revert` + push.

**Logs.** `railway logs --service lottonz-api --lines 200` (add `--build` for
build-time issues). Always bound with `--lines`/`--since` — an unbounded call streams
forever. Watch for: `FileNotFoundError` mentioning `results.json` (means the root
directory rule in §0 was violated) and sustained 429 volume (abuse, or a client retry
loop). Frontend logs/analytics live on Vercel's side.

**Rate-limiter caveats to remember in production:**
- Counters are in-memory: **every redeploy/restart resets everyone to zero.** It is an
  abuse throttle, not a guarantee.
- Workers and replicas must both stay at 1 until slowapi gets a shared (Redis)
  backend — this deployment is not horizontally scalable by design, as already
  documented in `api/limiter.py` and STATUS.md.
- The XFF-spoofing exposure of `--forwarded-allow-ips="*"` (§4) is accepted for
  launch; the hardening path is a custom `key_func` using Railway's edge-set client
  header.

**Cost controls.** Enable **sleep on idle** for `lottonz-api` if traffic is sparse —
the cold start re-warms the data cache from disk (sub-second for this JSON size) and
also, note, resets rate-limit counters. Weigh the cold-start delay against the fact
that this is the only backend behind a public site: a visitor's first "generate"
click after an idle period will hang for the wake-up. The Vercel frontend costs
nothing extra here. Do not add Railway replicas as a "performance" lever (see above).

**Monitor:** Railway's built-in latency/error metrics, 429 rate, and traffic to
`/predict/strategies/weighted` specifically while it remains unlimited. `/docs` is
public by design (the API description invites "Try it out"); it rides the same
per-endpoint rate limits as everything else it calls.

---

## 9. Post-launch backlog (code changes deliberately excluded from this deploy)

1. Add the `30/minute` limiter to `/predict/strategies/weighted` (§1) — highest
   priority; it is the endpoint the live frontend actually calls.
2. Harden the rate-limit key function against XFF spoofing (§4).
3. If traffic ever justifies >1 worker/replica: Redis-backed slowapi storage first.
4. Decide where the scraper runs in production and document it (§1).
5. Optional: move the API to a custom `api.jncrd.dev` domain if you launched on the
   Railway-generated one (requires one Vercel env-var change + frontend rebuild).
