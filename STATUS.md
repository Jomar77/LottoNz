# STATUS.md

## Phase A — Shared foundations (Lead)

### [Lead] A1 — Contract locked
- Added `backend/tests/test_predictions_contract.py` (TDD, 28 cases) — written and
  confirmed red before implementation.
- Implemented `backend/src/core/predictions_schema.py` →
  `validate_predictions_document(doc) -> list[str]`.
- Wrote the human-readable authority `backend/docs/predictions_contract.md`.
- Added TS types `PredictionStrategy`, `PredictionSet`, `PredictionsMetadata`,
  `PredictionsDocument` to `frontend/src/types.ts` (snake_case, no remapping).

### [Lead] A2 — Shared fixture
- `backend/tests/fixtures/predictions.sample.json` (all 5 strategy sets, valid).
- Copied byte-identical to `frontend/public/predictions.sample.json`
  (enforced by `test_frontend_fixture_is_byte_identical`).

### Decisions / notes
- **Foundation fix (out of original plan scope, required):** `backend/src/core/__init__.py`
  did `from .lotto_generator import *`, and `lotto_generator.py` reads
  `lotto-data/december.xlsx` at **import time**. This made `import src.core.<anything>`
  crash, which would have blocked every Phase B import too. Changed `__init__.py` to not
  eagerly import side-effectful modules (`lotto_generator` is run standalone as a script).
  Verified the existing `test_lotto_generator.py` / `test_scraper.py` still pass.
- Added `backend/conftest.py` so `src.*` imports resolve from the backend root
  (no pytest config existed previously; old test used ad-hoc `sys.path` insertion).
- `generated_at` validation requires a timezone-aware UTC ISO-8601 string (accepts
  trailing `Z`).
- Responsible-play framing baked into the contract doc and the fixture rationales
  (each set explicitly states past patterns do not predict draws). Pending review of
  UX / devil's-advocate teammate findings before Phase C framing is finalized.

### Verification
- `cd backend && python -m pytest tests/ -v` → 30 passed.
- `cd frontend && npx tsc --noEmit` → exit 0.

---

## Phase B — Backend prediction engine (Lead)

All B1–B16 complete. 77 backend tests pass. Engine runs against real 1874-row
results.json and produces a valid predictions.json.

### Key decisions made
- **RNG type locked to `random.Random`** — consistent with new-algo.md API
  (`random.sample`, `random.choice`, `random.choices`). One instance seeded once
  in B13, consumed in fixed call order through hybrid set + both balanced PBs.
- **B6 top-up**: `generate_burst_set` now always returns exactly 6 sorted numbers
  (added `_pad_to_n` helper; the original "≤6" was wrong per contract).
- **B12 both branches sort**: `avoid_duplicates` passthrough and replacement both
  return `sorted(result)`. Pool-dry case handled by a fallback list.
- **B11 "hot" = recent-window** (not overall), clarifying new-algo.md ambiguity.
- **Rationale copy**: descriptive, no predictive language. "mean_reversion" avoids
  "due for regression" (UX teammate flagged this encodes the gambler's fallacy).
- **uniformity_confirmed** based on chi-square p-value of MAIN numbers.

### chi_square_p_powerball on real data
On the 1874-row real dataset the powerball chi-square p-value is `4e-05` — the
powerball distribution is NOT uniform. This is a real data finding, not a bug.
`uniformity_confirmed` covers only the main numbers (as documented). The metadata
field surfaces the raw PB p-value so the UI can decide how to present this.

---

## Phase C — Frontend display (Lead)

All C1–C6 complete. Frontend Vitest suite: 18 tests pass. `tsc --noEmit`, `npm run build` all green.

### Items completed
- C1: Vitest wired, bootstrap test green
- C2: Phase A TS types reused without redefinition
- C3: `fetchPredictions()` added to `dataService.ts`, 3 tests
- C4: `validatePredictionSet`, `formatStrategyLabel`, `formatFallacyLabel`, `formatFallacyExplanation`, `orderPredictionSets` in `utils.ts`, 15 tests
- C5: `PatternExplorer.tsx` — educational framing, 5 fallacy-labeled strategy cards (named Gambler's Fallacy, Hot-Hand Fallacy, Clustering Fallacy, Diversification Fallacy, Positional Bias Fallacy), uniformity hero stat, NZ gambling helpline footer. Wired into `App.tsx` via `useEffect` + state below the existing two-column layout.
- C6: All three gate commands pass

### Key decisions
- Component named `PatternExplorer` (not `PredictedSets`) — "Pattern Explorer" is the section title; avoids predictive language
- Educational framing: fallacy badge per card, explanation text that ends in "each draw is independent", no bounce animation
- Hero stat: chi_square_p_main + total_draws_analyzed — the science result is foregrounded
- `chi_square_p_powerball = 4e-05` (non-uniform): UniformityHero shows the conditional branch for non-uniform powerball without alarming language
- Insertion point: full-width below both sticky columns, above mobile picker modal (line 493 in App.tsx)
- No mock/stub for C5 — presentational only, verified via type-check + build

---

## Phase D — Pipeline integration (Lead)

All D1–D5 complete. 88 backend tests pass (77 original + 3 D1 pipeline + 8 D2/D3/D4).

### Items completed
- D1: `test_predictions_pipeline.py` — engine output validated against Phase A contract on a 10-row fixture
- D2: `backend/scripts/refresh_data.py` with injectable `results_path`/`predictions_path` seams; `test_refresh_data.py` (8 tests) covering write, mtime ordering, contract validation, and mock-excel path
- D3: `mylotto_scraper.py` `move_and_convert_file` now calls `REFRESH_SCRIPT` (refresh_data.py) instead of `CONVERT_SCRIPT` (json_converter.py) — both results.json and predictions.json are updated before git_commit_and_push runs
- D4: refresh_data() always regenerates unconditionally — missing, stale, and invalid predictions.json all replaced correctly
- D5: CLAUDE.md updated with Stack, Conventions, How to run, and data-flow diagram. Both results.json and predictions.json are not gitignored (confirmed with git check-ignore).

### Key decisions
- **D3 ordering fix**: scraper subprocess changed from `json_converter.py` → `refresh_data.py`; predictions.json now generated inside `move_and_convert_file()`, before `git_commit_and_push()` — both files land in the same commit
- **`src/utils/__init__.py`** had same import-time side-effect bug as `core/__init__.py` (`data_cleaner.py` calls its own function at module level). Fixed by replacing star-imports with `__all__ = []`
- **Test isolation**: `test_refresh_data_excel_path_invokes_excel_to_json` patches both `excel_to_json` AND `DATA_PATH` to avoid clobbering the real results.json

### Phase D — BLOCKED on one human decision (RESOLVED)
The exec-explorer identified an ordering bug in D3:
- Inside `mylotto_scraper.py`, `move_and_convert_file()` runs at line 408, then
  `git_commit_and_push()` at line 415-421 — both INSIDE `scrape()`.
- If D3 wires `refresh_data()` into the SCHEDULER after `scrape()` returns,
  `predictions.json` is generated AFTER the git auto-commit → never committed.
- To be in the same commit as `results.json`, the engine must run inside `scrape()`
  BEFORE the git step (inside `move_and_convert_file` or after it but before the
  commit), which contradicts D2's "dedicated orchestrator, NOT buried in the
  converter" preference.
- **Needs a human/lead decision** before D3 can be implemented.

---

## Backend Hardening (H1–H3)

### New dependency — `slowapi`
Adding `slowapi>=0.1.9` to `api/requirements.txt` for H2 (rate limiting), per
PLAN.md's implementation notes. Not previously a project dependency. Uses the
default in-memory `MemoryStorage` backend (via the `limits` package, installed
transitively) — per-process counters only. Documented limitation: this does
**not** share state across multiple uvicorn workers or horizontal replicas: a
client could get up to N× the configured limit if traffic is spread across N
processes/instances. No deploy target/proxy config exists yet in this repo, so
Redis-backed storage is deferred until a real multi-worker deployment is
decided. See `api/limiter.py` docstring.

### [Lead] H3 — /health version (done)
- Added `api/__version__.py` as the single source of truth (`__version__ = "1.0.0"`).
- `api/main.py` now imports it for both `FastAPI(version=...)` and the `/health`
  response, alongside the existing `draws_loaded` field (kept for backward
  compatibility with the diagnostic, not part of H3's literal acceptance
  criteria but a superset of it).
- `api/tests/test_health.py`: status, semver-shaped version, version matches
  `__version__`, draws_loaded still present.

### [Lead] H1 — CORS (done, test-only)
- `CORSMiddleware` was already wired up in `api/main.py` (added in an earlier,
  unrelated commit) — `allow_methods=["GET"]`, origins from `CORS_ORIGINS` env
  var (`api/config.py`), `allow_credentials=False`.
- **Deviation from PLAN.md:** kept the existing `CORS_ORIGINS` env var name
  instead of introducing the plan's suggested `ALLOWED_ORIGINS` — two names for
  the same setting would create a silent-misconfiguration trap (whichever one
  isn't set in production falls back to the localhost dev default). `CORS_ORIGINS`
  is already documented in `api/config.py` and covered by `api/tests/test_config.py`.
- Added `api/tests/test_cors.py` (allowed origin → ACAO header, disallowed →
  no header, preflight OPTIONS → 200 with GET-only allow-methods, and that CORS
  headers still appear on a non-2xx response) and `api/.env.example` documenting
  `CORS_ORIGINS`.

### [Lead] H2 — Rate limiting (done)
- Added `slowapi` (see dependency note above), `api/limiter.py`
  (`Limiter(key_func=get_remote_address, headers_enabled=True)`), and
  `@limiter.limit("30/minute")` on `/predict/weighted` and `/predict/strategies`.
  `/health` stays undecorated (exempt, per H3/H2 acceptance criteria).
  `/predict/strategies/weighted` was left undecorated — not in H2's literal
  acceptance criteria, flagged here rather than silently expanded.
- **Deviation from PLAN.md:** no `SlowAPIMiddleware`. It's only needed for
  Limiter-level `default_limits` (global limits auto-applied to every route);
  we use explicit per-route decorators instead. With `headers_enabled=True`,
  slowapi's decorator injects `Retry-After`/`X-RateLimit-*` headers via a
  `response: Response` parameter added to each decorated route (FastAPI's
  standard header-injection pattern) rather than via middleware — confirmed
  by reading slowapi's `__limit_decorator` source, not assumed. This also
  sidesteps the CORS/rate-limit middleware-ordering risk raised by the
  devil's-advocate review: there is no `SlowAPIMiddleware` in the stack, so
  there's no ordering to reason about. `RateLimitExceeded` is raised inside
  the route call and handled by Starlette's exception-handling layer (always
  innermost, always wrapped by `CORSMiddleware`), so 429 responses still carry
  CORS headers — verified explicitly by
  `test_rate_limiting.py::test_over_limit_429_still_has_cors_header`.
- Test isolation: `limiter.reset()` in an autouse fixture before/after each
  rate-limit test, to avoid cross-test contamination of the in-memory counters.
- Known limitation (documented in `api/limiter.py` and the dependency note
  above): in-memory storage is per-process — not safe under multiple uvicorn
  workers or horizontal replicas without a shared backend (e.g. Redis). No
  deploy target is defined yet, so this is deferred, not solved.

### Full suite
`python -m pytest api/tests/ -q` → 63 passed (53 pre-existing/H3 + 5 H1 CORS +
5 H2 rate-limiting, no regressions).

---

## Phase S — Strategy date-range picker (branch `feat/strategy-date-filter-ui`)

### Dependency note (per CLAUDE.md — logged before install)
Adding to `Frontend/devDependencies`: `@testing-library/react`,
`@testing-library/jest-dom`, `@testing-library/user-event`, `jsdom`. Needed for
component-level tests of the new date-picker control (render, min/max
attributes, wiring into `handleGenerate`, clear/reset). Existing `vitest.config.ts`
defaults to `environment: 'node'`; new component test file will opt into
`jsdom` per-file via a `// @vitest-environment jsdom` docblock rather than
changing the global default, so existing `dataService.test.ts`/`utils.test.ts`
are unaffected.

### Planning (Lead + fable-plan + ux-reviewer + devils-advocate teammates)
- `date_from` is already fully implemented and tested on the API
  (`/predict/strategies` and `/predict/strategies/weighted`); this phase is
  frontend-only wiring — a date control in the Strategies panel, plumbed into
  the already-present `dateFrom` param on `fetchStrategiesWeighted`.
- Placement decision (UX review): NOT grouped with the lean/spread/consecutive
  "Refine Weighting" `PrefRow` controls — those are output-shaping preferences
  over a fixed dataset, whereas a date filter changes which draws exist before
  any strategy runs. Given its own "data window" control above the strategy
  checklist, with a live "Using N of 1874 draws" line (existing UI pattern at
  `App.tsx:556`) so the min/max clamp is explained, not mysterious.
- Client-side `min`/`max` on the date input are a **best-effort hint**, not a
  guarantee — Vercel/Railway deploy independently on push to `main` with no
  atomicity, so `results.json` and the live API dataset can briefly disagree.
  The backend's 422 (fewer than 100 draws after the cutoff) remains the real
  guard. Guard the min/max computation itself against `data.length < 100`
  (loading state) to avoid an `undefined` index crash.
- **Ordering decision vs PLAN.md's still-open S6** (silent offline-mode
  fallback on any non-ok fetch): landing this feature's own 422-detail
  propagation first (so a validation 422 shows the real reason instead of a
  generic error) rather than waiting on / modifying S6. S6 must be written
  later to treat 422 as "show the message," not "go offline" — noted as a
  dependency for whoever picks up S6, not solved here, so as not to touch
  code outside this item's scope.
- Added a "silent invalidation" concern (UX review): a staleness cue on the
  displayed tickets when any input (including the date) has changed since the
  last "Generate" click.

## Reliability hardening — Workstream A (DevOps: CI, Dependabot, security headers)

Branch: `feat/reliability-hardening`. Scope was CI/CD, Dependabot, and
security headers only — `Frontend/src/**` untouched (owned by the parallel
UX workstream in the same working tree).

### A1 — `.github/workflows/ci.yml` (commit `90f1407`)
- Two parallel jobs on `push`/`pull_request` (all branches): `python-tests`
  (research + api pytest) and `frontend` (vitest, `tsc --noEmit`, Vite build).
- Pinned `python-version: "3.14"` in `actions/setup-python` to match the
  locally installed Python 3.14.5 and CLAUDE.md's stated target. GitHub's
  hosted-runner Python manifest tracks new CPython releases including patch
  versions, so 3.14 should resolve on `ubuntu-latest`; if a runner ever lacks
  it, the fix is a one-line version bump in this file — flagging here per
  CLAUDE.md's guidance on version pin decisions.
- Verified `git ls-files` before writing paths: the tracked directory is
  `Frontend/` (capital F). **Caveat for the team:** an untracked file
  `frontend/src/components/ErrorBoundary.test.tsx` (lowercase `frontend`)
  appeared mid-session from the UX workstream. On a case-insensitive
  Windows filesystem this may resolve to the same directory as `Frontend/`,
  but if it's ever committed with the lowercase path, `git ls-files` will
  carry both cases and the CI workflow's `working-directory: Frontend` /
  `cache-dependency-path: Frontend/package-lock.json` will not match it.
  Not fixed here — outside this item's file ownership — but worth the UX
  teammate double-checking `git add` picked up the capitalized path.
- YAML validated locally with `yaml.safe_load` (pyyaml already available).

### A2 — `.github/dependabot.yml` (commit `9237ae4`)
- Ecosystems: `npm` (`/Frontend`), `pip` (`/api`, `/research`),
  `github-actions` (`/`). Weekly schedule, `open-pull-requests-limit: 5` each.
- YAML validated locally the same way.

### A3 — Security headers (commit `4ca1de2`)
- **`Frontend/vercel.json`**: added a `headers` block for `/(.*)` alongside
  the existing SPA rewrite (kept intact) — `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`,
  `Permissions-Policy` disabling camera/mic/geolocation, HSTS
  (`max-age=63072000; includeSubDomains`), and a CSP:
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data:; connect-src 'self' https://lottonz-production.up.railway.app;
  frame-ancestors 'none'; object-src 'none'; base-uri 'self'`.
  - Verified `Frontend/index.html` before writing `script-src`: the only
    `<script>` tags are the Vite module entry (`type="module"`) and a
    `type="application/ld+json"` structured-data block (a data block, not
    executed) — no inline/executable JS, so `script-src 'self'` (no
    `'unsafe-inline'`) is safe and does not require a nonce/hash scheme.
  - **Not independently verified in this session:** the Google Search
    Console verification file (`Frontend/public/googledb29d7c349f90f83.html`,
    added in commit `4f8b186`) and `og-image.png` are served under the same
    catch-all rewrite that maps every path to `/` — that rewrite predates
    this change and is out of scope for Workstream A, but the human should
    confirm on the Vercel preview that the verification file still returns
    its own content (not `index.html`) with the new headers attached, since
    a broken verification file would be a silent SEO regression these
    headers wouldn't surface.
  - **Human action before promoting:** load the Vercel preview deploy with
    the CSP live and confirm the app renders, fetches from the Railway API,
    and the JSON-LD/OG tags still validate — CSP mistakes only surface at
    runtime in the browser console, not in any of the automated test suites.
- **`api/main.py`**: TDD — `api/tests/test_security_headers.py` written
  first and confirmed failing (4/4) before implementation. Added an
  `@app.middleware("http")` function (`add_security_headers`) that sets
  `X-Content-Type-Options`, `Referrer-Policy`, and `Strict-Transport-Security`
  on every response, including 404s/errors. HSTS is included at the app
  layer per the plan's note (standard practice even with Railway
  terminating TLS in front). Full api suite: `python -m pytest api/tests/ -q`
  → **90 passed**.

### Decisions log
- Python CI version: **3.14** (matches local env + CLAUDE.md; documented
  fallback above if unavailable on runners).
- CSP: shipped (not omitted) — index.html has no inline executable script,
  so risk of breaking the site is low; still needs the human preview check
  above before promoting to production.
- No new dependencies introduced by Workstream A.

## Reliability hardening — Workstream B (UX: frontend resilience)

Branch: `feat/reliability-hardening`. Scope was `Frontend/src/**` only —
`vercel.json`, `.github/`, and `api/` untouched.

**Case-sensitivity note for Workstream A:** the "lowercase `frontend`"
untracked path Workstream A flagged above was this workstream's own
in-progress files, seen via `git status` before staging. Windows/NTFS is
case-insensitive so it's one physical directory; every file was staged and
committed using the tracked `Frontend/` (capital F) path explicitly
(`git add "Frontend/src/..."`), confirmed after each commit with
`git ls-files | grep -i <name>` — no duplicate-case entries exist in the
tree. No action needed on Workstream A's side.

### B1 — React ErrorBoundary (commit `d184c45`)
- `Frontend/src/components/ErrorBoundary.tsx` (class component,
  `getDerivedStateFromError` + `componentDidCatch`), wrapping `<App />` in
  `Frontend/src/main.tsx` (inside `<React.StrictMode>`) so it catches
  render-time errors anywhere in the tree.
- Fallback: site name, "Something went wrong" message, a Reload button
  (`window.location.reload()`), styled to match the existing white-card/
  Tailwind conventions.
- TDD: `ErrorBoundary.test.tsx` written first — failed with "Failed to
  resolve import './ErrorBoundary'" (module didn't exist), confirmed red,
  then implemented. 3 tests: renders children normally, shows fallback on
  a child throw, Reload button calls `window.location.reload`.
- Known limitation (inherent to React error boundaries, not a gap in this
  work): only catches errors during render/lifecycle of class and function
  components below it — does not catch errors in event handlers, async
  code (e.g. the `fetch` calls in `App.tsx`), or the boundary's own render.
  Those paths already have their own `error`/`liveError` state handling.

### B2 — Data staleness indicator (commit `a8c58fc`)
- `getDataFreshness(latestDateIso, now = new Date())` added to
  `Frontend/src/utils.ts`. Returns `'stale'` once the latest draw date is
  more than 35 days old (scraper refreshes every ~30 days, so this gives a
  few days' grace) or if the date string doesn't parse (fails safe toward
  surfacing a problem, not hiding it). `now` is injectable, mirroring the
  `reference_date`/`generated_at` injection convention already used in
  `research/src/core/prediction_engine.py`.
- `Frontend/src/components/DataFreshnessNote.tsx` renders "Data updated:
  `<date>`" and, when stale, an amber warning icon/message — wired into
  `App.tsx` directly under the existing "Based on N historical draws" line
  in the Latest Result panel. Uses the already-loaded `results.json` latest
  draw date rather than fetching `predictions.json` separately, to avoid
  adding a new network call for this feature.
- TDD: `utils.test.ts` (7 cases covering fresh/stale/boundary-at-34-36-days/
  future-date/unparseable-date/default-now) and
  `DataFreshnessNote.test.tsx` (2 cases) both written first and confirmed
  red (`getDataFreshness is not a function` / unresolved import) before
  implementation. A light integration assertion was also added to
  `App.test.tsx` confirming the note renders with the correct date —
  deliberately does **not** assert stale/fresh styling there, since that
  would tie an App-level test to the real wall clock; the freshness logic
  itself is fully covered by the injected-`now` unit tests.
- **Caveat:** in the actual repo data right now, `results.json`'s latest
  draw (`2026-05-09`) is 56 days before today's logical date (2026-07-04),
  so this indicator will show as **stale** in the live dev/preview build —
  that's a real, correctly-surfaced signal (`research/scripts/refresh_data.py`
  hasn't been re-run recently), not a bug in this feature.

### B3 — Error-state retry (commit `d5b684b`)
- Reviewed the existing full-page data-load failure path
  (`error`/`setError` in `App.tsx`): it showed a red message box with no
  way to recover except a manual browser refresh — a dead end, as the plan
  anticipated.
- `loadData` (previously an effect-local async function, fire-and-forget on
  mount only) is now a `useCallback` so it can be re-invoked; the `useEffect`
  just calls it once on mount as before (dependency array `[loadData]`,
  `loadData` itself has an empty dependency array so identity is stable —
  no extra fetches introduced). Added a "Retry" button next to the error
  message that calls the same `loadData`.
- TDD: test asserted a `Retry` button appears on failure and that clicking
  it successfully refetches and clears the error — written first, confirmed
  red (`Unable to find role="button" name /retry/i`), then implemented.
- Did not touch `liveError` (the Strategies-tab live-API error) — that path
  already has an obvious recovery route (change settings, click Generate
  again) and was out of this item's literal scope ("full-page data-load
  failure state").

### B4 — Full suite verification
- `npm run test` → **96 passed** (7 test files; started this workstream at
  82 passed/5 files, +14 new tests across 3 new/expanded files).
- `npx tsc --noEmit` → exit 0.
- `npm run build` → succeeds (`dist/index.html` 8.22 kB, JS 181.30 kB /
  gzip 57.07 kB — no meaningful bundle-size change from these additions).
- No new dependencies added.
- Nothing for a human to approve before merge on this workstream's side;
  the CSP/preview verification called out in Workstream A's notes is the
  only pending human action for the branch as a whole.
