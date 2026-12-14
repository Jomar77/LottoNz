# PLAN.md — New 5-Strategy Prediction Algorithm

Implement the prediction framework specified in `new-algo.md` as a feature of the web app.

## Architecture (decided)

- **Backend Python engine** (`backend/src/core/prediction_engine.py`) computes the 5 strategy
  sets and writes a **static** `frontend/public/predictions.json`.
- **Frontend** (`frontend/src/`) fetches `predictions.json` and **displays** labeled strategy
  cards. It does not compute predictions.
- **Mode:** static — predictions regenerate at data-refresh time (whenever `results.json` updates),
  producing a fixed set of predictions for the next draw.
- **Data:** input is `frontend/public/results.json` (1874 draws, 2001-02-17 → 2026-05-09, stored
  most-recent-first, schema `{date, numbers:[6×1–40], powerball:1–10}`). `new-algo.md` shows a CSV
  flow — the real input is this JSON; the loader sorts **ascending** so `.tail(window)` logic works.

## Cross-cutting decisions (apply to every phase)

- **5 strategies, all used:** `burst_volatility`, `mean_reversion`, `momentum_carry`,
  `balanced_hybrid`, `lean_bias`. The default pipeline emits **5** sets (one per strategy).
- **Seeding (required for TDD):** every randomized function takes an injected RNG (`random.Random`
  or `np.random.Generator`); tests assert same-seed reproducibility. `new-algo.md` uses bare
  `random.*` — replace with injected RNG throughout.
- **Injectable time:** never call `datetime.now()` / `pd.Timestamp.today()` in tested paths — inject
  `reference_date` / `generated_at` (default to max draw date / now) so tests are stable.
- **`draw_reference`:** results.json has no official draw number; it is an injectable param
  defaulting to `len(draws)+1` (a sequence index), flagged as such in metadata.
- **No new backend dependencies:** scipy/numpy/pandas are already installed. Frontend adds **Vitest**
  (dev-only) — log it in STATUS.md per CLAUDE.md.
- **TDD is non-negotiable** (CLAUDE.md): failing test first → confirm it fails → minimal implement →
  full suite green → refactor. Commit + check off + update STATUS.md after each item.

---

## Phase A — Shared foundations (do first)

> These tasks gate all parallel work. A single lead agent completes them and commits before Team
> Backend-Engine (Phase B) or Team Frontend (Phase C) start. The frozen contract + fixture are what
> keep the two parallel teams from drifting.

- [x] **A1 — Lock the `predictions.json` schema/contract (single source of truth)**
  - Tests first: Add `backend/tests/test_predictions_contract.py` asserting a canonical example validates against a documented schema — top-level keys (`draw_reference: int`, `generated_at: ISO-8601 UTC string`, `sets: array`, `metadata: object`); each set has `id: int`, `strategy: str` (one of `burst_volatility`, `mean_reversion`, `momentum_carry`, `balanced_hybrid`, `lean_bias`), `main_numbers: 6 ints sorted ascending, each 1–40, unique`, `powerball: int 1–10`, `rationale: non-empty str`; `metadata` has `total_draws_analyzed: int`, `date_range: str`, `uniformity_confirmed: bool`, `chi_square_p_main: float`, `chi_square_p_powerball: float`. Test that an out-of-range powerball, a 5-number main set, and an unsorted main set each fail.
  - Implement: Write the human-readable contract in `backend/docs/predictions_contract.md` (mirroring new-algo.md "Output Format", promoting `main_numbers`/`powerball` as the final key names and enumerating the 5 allowed `strategy` values). Encode it as `validate_predictions_document(doc) -> list[str]` in `backend/src/core/predictions_schema.py`. Add canonical TypeScript types `PredictionsDocument`, `PredictionSet`, `PredictionsMetadata` to `frontend/src/types.ts` (snake_case keys matching the JSON exactly — no remapping). The doc file is the authority; the Python validator and TS types must not diverge from it.
  - Acceptance: `backend/docs/predictions_contract.md` exists; `validate_predictions_document` passes the canonical example and rejects each malformed case; `frontend/src/types.ts` exports the three types; `cd backend && python -m pytest tests/test_predictions_contract.py -v` green; `cd frontend && npx tsc --noEmit` passes.

- [x] **A2 — Commit a shared fixture both teams test against**
  - Tests first: Extend `test_predictions_contract.py` to load `backend/tests/fixtures/predictions.sample.json` from disk and assert `validate_predictions_document` returns no errors (the fixture is the live contract reference, not just an inline literal).
  - Implement: Create `backend/tests/fixtures/predictions.sample.json` — a realistic hand-authored document with all 5 strategy sets, valid sorted main numbers, valid powerballs, plausible metadata. Copy the identical file to `frontend/public/predictions.sample.json` so the frontend slice can render against it before the real engine exists. Note in the contract doc that the two copies must stay byte-identical.
  - Acceptance: Both fixture copies exist and are identical; backend fixture-loading test green; frontend team can fetch/import it to build UI without the engine. Commit before any Phase B/C work begins.

---

## Phase B — Backend prediction engine

> Team Backend-Engine. Touches `backend/` only. Validates its output with the Phase A
> `validate_predictions_document`.

- [x] **B1. Data loader + ascending DataFrame normalization**
  - Tests first: in `backend/tests/test_prediction_engine.py`, `test_load_draws_returns_sorted_ascending` and `test_to_dataframe_schema`. Feed a tiny fixture (results.json shape, most-recent-first); assert `load_draws()`/`to_dataframe()` returns rows sorted **oldest→newest**, a `date` column parsed to `pd.Timestamp`, a list-valued `numbers` column, an int `powerball` column. Assert it reads `frontend/public/results.json` when no path given.
  - Implement: new module `backend/src/core/prediction_engine.py` with `DATA_PATH`/`OUTPUT_PATH` constants (mirroring `decay_generator.py`'s `REPO_ROOT/"frontend"/"public"/...`), `load_draws(path=DATA_PATH) -> list[dict]`, `to_dataframe(draws) -> pd.DataFrame` sorting ascending by date.
  - Acceptance: both tests pass; loader works against the real 1874-row `results.json`.

- [x] **B2. Frequency distributions (overall, quarterly, yearly)**
  - Tests first: `test_calculate_frequencies_overall` (hand-counted fixture → `{1..40: count}`, zero-filled), `test_quarterly_frequencies_shape` (one entry per `(year, quarter)` bucket), `test_yearly_frequencies_shape` (one per year). Fixture spans ≥2 quarters/years.
  - Implement: `calculate_frequencies(draws_or_df) -> dict[int,int]`; `calculate_quarterly_frequencies(df) -> dict[int, list[int]]` via `df.date.dt.to_period("Q")`; `calculate_yearly_frequencies(df) -> dict[int, list[int]]`. All 40 numbers always present (zero-filled) so CV vectors are equal length.
  - Acceptance: counts match hand-computed fixture; all 40 numbers keyed; equal-length vectors per number.

- [x] **B3. Scalar stats — CV and z-score**
  - Tests first: `test_calculate_cv` (known list → std/mean; zero-mean → 0.0), `test_calculate_z_score` (known input → expected; std==0 → 0.0).
  - Implement: `calculate_cv(values) -> float` and `calculate_z_score(current_freq, mean_freq, std_freq) -> float`, both with zero-denominator guards (new-algo.md omits these — we add them).
  - Acceptance: both pass including the guards.

- [x] **B4. Chi-square uniformity test**
  - Tests first: `test_uniformity_true_for_flat` (40 equal freqs → truthy / `p>0.05`), `test_uniformity_false_for_skewed` (one number over-represented → falsy). Assert the p-value helper returns a float in [0,1].
  - Implement: `test_uniformity(frequencies, expected) -> bool` and `uniformity_pvalue(frequencies, expected) -> float` via `scipy.stats.chisquare`.
  - Acceptance: flat passes, skewed fails; p-value helper returns a [0,1] float.

- [x] **B5. Left/right lean classification**
  - Tests first: `test_classify_lean_left` (`[1,2,3,4,30,40]` → "left"), `test_classify_lean_right` (`[1,25,30,33,38,40]` → "right"), tie-rule test (3/3 → "right", per new-algo.md `left if left_count > right_count`).
  - Implement: `LEFT_RANGE=(1,20)`, `RIGHT_RANGE=(21,40)`, `classify_lean(numbers) -> str`.
  - Acceptance: all three pass; tie behavior documented and asserted.

- [x] **B6. Strategy 1 — Burst Volatility set**
  - Tests first: `test_burst_set_size_and_range` (≤6 unique ints in 1–40), `test_burst_prefers_high_cv_recent` (high-CV number present in last 30 draws is selected; high-CV but not recent is excluded).
  - Implement: `generate_burst_set(df, top_n=6) -> list[int]` using quarterly freqs + CV, then `get_recent_numbers(df, last_n_draws=30)` filter. Add helper `get_recent_numbers(df, last_n_draws) -> set[int]`.
  - Acceptance: valid candidate list; recency+CV preference verified.

- [x] **B7. Strategy 2 — Regression (Sleeping Giants) set**
  - Tests first: `test_regression_returns_coldest` (under-represented numbers appear, coldest-first), `test_regression_threshold_relaxes_when_empty` (if no z < −2.0, return the 6 lowest-z numbers rather than <6).
  - Implement: `generate_regression_set(df, z_threshold=-2.0) -> list[int]` with the documented fallback so it always yields up to 6.
  - Acceptance: coldest-first ordering verified; never returns a short list without the fallback.

- [x] **B8. Strategy 3 — Momentum Carry-Over set**
  - Tests first: `test_momentum_returns_hot_in_window` (numbers recurring ≥`min_freq` in last `window` draws → selected, freq-desc), `test_momentum_window_only` (numbers hot only outside the window excluded).
  - Implement: `generate_momentum_set(df, window=30, min_freq=8) -> list[int]` using `df.tail(window)`, with a documented top-up fallback when fewer than 6 clear `min_freq`.
  - Acceptance: window-scoped hot selection verified; freq-descending order.

- [x] **B9. Strategy 4 — Balanced Hybrid set (seeded)**
  - Tests first: `test_hybrid_is_seeded_reproducible` (same seed → identical output), `test_hybrid_composition` (exactly 6 sorted unique ints in 1–40 from hot/cold/neutral buckets).
  - Implement: `generate_hybrid_set(df, rng) -> list[int]` — inject `rng` instead of bare `random.*`; 2 hot + 2 cold + 2 neutral, fill remainder, return `sorted`.
  - Acceptance: deterministic under a fixed seed; always 6 sorted unique valid numbers.

- [x] **B10. Strategy 5 — Left/Right Leaning set**
  - Tests first: `test_lean_set_left_side` (6 numbers all in 1–20 for "left", highest recent freq first), `test_lean_set_right_side` (all in 21–40 for "right"), `test_lean_window_filter` (draws older than `window_years` excluded).
  - Implement: `generate_lean_set(df, lean_direction="left", window_years=1, reference_date=None) -> list[int]`; inject `reference_date` (default = max draw date).
  - Acceptance: correct side + recency ordering; window filter respected; reference date injectable.

- [x] **B11. Powerball selection (hot/cold/cluster/balanced, seeded)**
  - Tests first: `test_pb_hot` (most frequent in recent window), `test_pb_cold` (least frequent overall), `test_pb_cluster` (PB co-occurring most with high-CV mains), `test_pb_balanced_seeded` (weighted-random reproducible under fixed rng). Each result in 1–10.
  - Implement: `select_powerball(df, strategy="balanced", rng=None, window=30) -> int`, plus `get_high_cv_numbers(df)` and `calculate_pb_cooccurrence(df, nums)`. Define "hot" = recent-window most frequent (document this; new-algo.md's `.head(1)` is ambiguous).
  - Acceptance: all four strategies return valid PB; balanced is seed-reproducible.

- [x] **B12. Duplicate avoidance (`avoid_duplicates`)**
  - Tests first: `test_avoid_duplicates_passthrough` (overlap ≤ max_overlap → unchanged), `test_avoid_duplicates_replaces` (overlap > max_overlap → overlapping numbers swapped for non-recent alternatives), `test_avoid_duplicates_preserves_count` (always 6 distinct numbers).
  - Implement: `avoid_duplicates(candidate_nums, recent_numbers, max_overlap=2) -> list[int]`, hardened so it never returns <6 or duplicates.
  - Acceptance: all three pass; output always 6 unique sorted in 1–40.

- [x] **B13. Full pipeline `generate_prediction_sets` (5 sets, seeded, deterministic)**
  - Tests first: `test_generate_sets_count_and_strategies` (default `num_sets=5` → 5 sets tagged `burst_volatility`, `mean_reversion`, `momentum_carry`, `balanced_hybrid`, `lean_bias`, each `{main, pb, strategy}`), `test_pipeline_deterministic` (same seed → identical sets), `test_pipeline_applies_avoid_duplicates` (no set overlaps the last `exclude_recent_draws` draws beyond `max_overlap`).
  - Implement: `generate_prediction_sets(df, num_sets=5, exclude_recent_draws=5, seed=None) -> list[dict]` wiring B6–B12, threading one seeded rng to all randomized steps, using `get_recent_numbers(df, exclude_recent_draws)` for avoidance. Powerball strategy per set: burst→cluster, mean_reversion→cold, momentum→hot, balanced_hybrid→balanced, lean_bias→balanced.
  - Acceptance: returns the 5 strategy-tagged sets; fully reproducible under a seed.

- [x] **B14. Output formatter `format_output` (JSON matching the contract)**
  - Tests first: `test_format_output_schema` (validates against Phase A `validate_predictions_document`), `test_format_output_metadata` (`total_draws_analyzed`, `date_range` = "first to last", `uniformity_confirmed`, `chi_square_p_main`, `chi_square_p_powerball` from B4), `test_generated_at_injectable` (fixed timestamp → verbatim).
  - Implement: `format_output(sets, df, draw_reference=None, generated_at=None) -> dict`; `generated_at` defaults to `datetime.now(UTC)` ISO-Z but injectable; per-strategy `rationale` strings; map internal `main/pb` → output `main_numbers/powerball`; `id` 1-based.
  - Acceptance: emitted dict passes the Phase A validator; deterministic when `generated_at`/`draw_reference` injected.

- [x] **B15. Output validation `validate_output`**
  - Tests first: `test_validate_output_clean` (well-formed → `[]`), `test_validate_output_catches_errors` (wrong main count, out-of-range main, duplicate mains, out-of-range PB, unsorted mains → one error string each).
  - Implement: `validate_output(sets) -> list[str]` per new-algo.md §Testing. Reuse / delegate to Phase A `validate_predictions_document` for the formatted-document check; keep a thin set-level adapter if validating internal `{main, pb}`.
  - Acceptance: empty list for valid input, one descriptive error per violation otherwise.

- [x] **B16. Engine entry point — write `predictions.json`**
  - Tests first: `test_run_writes_predictions_json` (run against a fixture file into a tmp path → file exists, parses, passes `validate_predictions_document`), `test_run_is_deterministic_with_seed` (same seed + injected timestamp → byte-identical file).
  - Implement: public entry `generate_predictions_file(input_path=DATA_PATH, output_path=OUTPUT_PATH, seed=None, generated_at=None, draw_reference=None)` orchestrating load → `to_dataframe` → `generate_prediction_sets` → `format_output` → validate (raise/log if non-empty) → write JSON (`indent=2, ensure_ascii=False`). Add a `__main__`/CLI guard mirroring `decay_generator.py` arg style (`--seed`, `--num-sets`).
  - Acceptance: running the module produces a valid `frontend/public/predictions.json`; full `cd backend && python -m pytest tests/ -v` green.

---

## Phase C — Frontend display

> Team Frontend. Touches `frontend/` only. Builds against `frontend/public/predictions.sample.json`
> from Phase A — does not need the real engine to exist. Additive: must not break the existing
> generator/results UI.

- [x] **C1 — Wire Vitest as the frontend test runner**
  - Tests first: Add `frontend/src/utils.test.ts` with a trivial passing assertion to prove the runner executes. Run `npx vitest run` and confirm discovery.
  - Implement: Add `vitest` to `frontend/package.json` devDependencies; add a `"test": "vitest run"` script; add a minimal `test` block to `frontend/vite.config.ts` (`environment: 'node'`). No production code changes; Vitest must not enter the build.
  - Acceptance: `npx vitest run` exits 0; `npm run build` and `npx tsc --noEmit` still pass. New dep logged in STATUS.md.

- [x] **C2 — Confirm prediction types resolve (reuse Phase A types)**
  - Tests first: No unit test (type-only). The C3/C4 tests import the types; a compile failure is the signal.
  - Implement: Use the `PredictionsDocument` / `PredictionSet` / `PredictionsMetadata` types created in Phase A (A1) in `frontend/src/types.ts`. Do NOT redefine them. Add only any small frontend-only view-model helpers if needed.
  - Acceptance: `npx tsc --noEmit` passes; C3/C4 import the Phase A types without error.

- [x] **C3 — Add `fetchPredictions()` to `frontend/src/dataService.ts` (graceful on missing/old file)**
  - Tests first: Add `frontend/src/dataService.test.ts` stubbing global `fetch`: (a) valid body resolves to the parsed `PredictionsDocument`; (b) 404 / `!response.ok` resolves to `null` (no throw); (c) invalid JSON resolves to `null`. Confirm failure first.
  - Implement: `export async function fetchPredictions(): Promise<PredictionsDocument | null>` fetching `/predictions.json`, mirroring `fetchLotteryData` style but returning `null` on non-ok/parse error (`console.error`, no throw). `fetchLotteryData` untouched.
  - Acceptance: all three cases pass under `npx vitest run`; `npx tsc --noEmit` passes.

- [x] **C4 — Pure display helpers in `frontend/src/utils.ts` (TDD core)**
  - Tests first: Extend `utils.test.ts`: (a) `validatePredictionSet(set)` true only for 6 unique sorted mains in 1–40 and powerball in 1–10 (table-driven failure cases); (b) `formatStrategyLabel('burst_volatility')` → `"Burst Volatility"` with a fallback for unknown strategies; (c) `orderPredictionSets(sets)` orders by `id` ascending and drops malformed sets. Confirm failures first.
  - Implement: add `validatePredictionSet`, `formatStrategyLabel`, `orderPredictionSets` (pure, no DOM) to `frontend/src/utils.ts`.
  - Acceptance: all cases pass under `npx vitest run`; full suite green; `npx tsc --noEmit` passes.

- [x] **C5 — Render the strategy-cards section**
  - Verify (no unit test — purely presentational JSX; display logic is already unit-tested in C4): manual check in `npm run dev` + `npx tsc --noEmit` + `npm run build`.
  - Implement: Add single-file PascalCase component `frontend/src/PredictedSets.tsx` (Tailwind, lucide-react) taking `PredictionsDocument | null` and rendering one labeled card per set: strategy name via `formatStrategyLabel`, the `rationale`, the 6 `main_numbers` as circular badges, `powerball` as an accent badge — reusing existing badge styling from `App.tsx`. Include a responsible-play disclaimer once at the section footer and optionally surface `metadata` (e.g. `total_draws_analyzed`, `date_range`) as small print. Render nothing (or a subtle "predictions unavailable" note) when the prop is `null`; skip any set failing `validatePredictionSet`. Wire into `App.tsx`: `fetchPredictions()` in a `useEffect` into new state, place `<PredictedSets />` as an additive section without altering the existing layout.
  - Acceptance: cards appear for a sample `predictions.json` in `frontend/public/`; with no file present the existing app still loads/functions; `npx tsc --noEmit` and `npm run build` pass.

- [x] **C6 — Final gate: type-check, build, full test suite**
  - Verify: run `npx tsc --noEmit`, `npm run build`, `npx vitest run` together; confirm existing results/generator features are visually unaffected in `npm run dev`.
  - Implement: fix any integration issues (imports, config) without touching unrelated files.
  - Acceptance: all three commands exit 0; no regression in existing functionality.

---

## Phase D — Pipeline integration & data contract

> Runs LAST, after Phase B (engine) and Phase C (frontend) are merged. Wires the engine into the
> data-refresh so `frontend/public/predictions.json` regenerates whenever `results.json` does.
> Reuses the contract/validator from Phase A. The only phase that edits files spanning both trees.

- [x] **D1 — Re-affirm the data contract at the integration boundary**
  - Tests first: `backend/tests/test_predictions_pipeline.py::test_engine_output_matches_contract` — run the real engine on a small fixed results dataset and assert the produced document passes `validate_predictions_document`.
  - Implement: no new logic if B and A agreed; otherwise reconcile the engine writer to the contract (the contract wins). Confirm `generated_at` is UTC ISO-8601 and `draw_reference` derives from the latest draw.
  - Acceptance: engine output validates against the same schema used by the frontend types; test green.

- [x] **D2 — Single data-refresh orchestrator (converter → engine)**
  - Tests first: `backend/tests/test_refresh_data.py` calls the orchestrator with a temp output dir and asserts: (a) `results.json` written, then (b) `predictions.json` written, (c) `predictions.json` mtime ≥ `results.json` mtime, (d) `predictions.json` validates against the contract. Stub the Excel source via the existing `_find_excel_file` seam / a small fixture workbook so the test is hermetic.
  - Implement: `backend/scripts/refresh_data.py` exposing `refresh_data()` that calls `excel_to_json()` (from `json_converter.py`) then `prediction_engine.generate_predictions_file()`, writing `frontend/public/predictions.json` next to `results.json`. **Use this dedicated orchestrator — NOT a call buried in `json_converter.py`** (keeps the converter single-responsibility and avoids importing scipy/numpy into the lightweight converter; gives one obvious command for humans and the scheduler).
  - Acceptance: `python backend/scripts/refresh_data.py` regenerates both files; engine always runs after the converter; test green.

- [x] **D3 — Wire the orchestrator into the scheduler/scraper path**
  - Tests first: `test_refresh_data.py::test_scheduled_run_invokes_refresh` — patch `refresh_data` and assert it is called once after a simulated successful scrape.
  - Implement: update the scraper/scheduler completion path (`backend/src/scrapers/scheduler.py`, scheduled by `backend/scripts/run_scheduler.py`) so a successful scrape+download invokes `refresh_data()` instead of calling `excel_to_json()` directly, so predictions regenerate on every 30-day refresh and the startup catch-up run.
  - Acceptance: a successful scheduled/scraper run produces a fresh `predictions.json`; no code path updates `results.json` without also updating `predictions.json`; test green.

- [x] **D4 — Stale/missing `predictions.json` guard (regenerate on run)**
  - Tests first: `test_refresh_data.py::test_regenerates_when_missing` (delete → run → reappears and validates), `test_regenerates_when_stale` (older than results.json → overwritten and newer), `test_invalid_existing_is_replaced` (contract-violating → replaced by a valid one).
  - Implement: `refresh_data()` unconditionally regenerates predictions.json on each run (no partial/append logic). Frontend absence-handling is owned by Phase C.
  - Acceptance: missing, stale, or invalid predictions.json is always replaced by a valid, contract-conforming file after a refresh; tests green.

- [x] **D5 — Docs, run instructions, committed-artifact treatment**
  - Tests first: N/A (docs/config). Manual check: `git check-ignore -v frontend/public/predictions.json` returns no match (committable), mirroring `results.json`.
  - Implement: In `CLAUDE.md`, update the **data-flow** line (scraper → `json_converter.py` writes `results.json` → `prediction_engine.py` writes `predictions.json` → React fetches both) and add a **How to run** entry: `cd backend && python scripts/refresh_data.py`. Ensure `.gitignore` treats `predictions.json` identically to `results.json`. **Commit `predictions.json` like `results.json`** — it is a static artifact the Vercel frontend fetches at runtime; committing keeps deploys reproducible without running the backend in CI.
  - Acceptance: `CLAUDE.md` reflects the engine step and `refresh_data.py`; `.gitignore` treats predictions.json like results.json; `predictions.json` is tracked by git after a refresh.

---

## Execution plan — agent teams

> Guidance for orchestrating subagent teams during execution. Not a checklist — it describes how to
> parallelize the phases above.

### Phases and ownership
- **Phase A — Shared foundations** → one **Lead** agent. Locks the contract
  (`backend/docs/predictions_contract.md`, `backend/src/core/predictions_schema.py`,
  `frontend/src/types.ts`) and the shared fixture (`backend/tests/fixtures/predictions.sample.json`
  + frontend copy). Must finish and commit before anything else starts.
- **Phase B — Prediction engine** → **Team Backend-Engine**. Owns `backend/` only. Implements the 5
  strategies + JSON writer; validates output with the Phase A validator.
- **Phase C — Frontend display** → **Team Frontend**. Owns `frontend/src/` only. Builds against the
  Phase A sample fixture; does not need the real engine.
- **Phase D — Pipeline integration** → **Lead / dedicated Integration agent**, LAST. Wires engine
  into the data-refresh; updates docs/gitignore. Touches seams across both trees.

### Dependency graph
```
        A  (lead, sequential, must commit first)
       / \
      B   C        ← Team Backend-Engine and Team Frontend run CONCURRENTLY
       \ /
        D  (lead, sequential, after B and C merged)
```
- Sequential: A → {B, C} → D.
- Concurrent: B and C run fully in parallel. They share no source files — only the immutable Phase A
  contract + fixture. Neither blocks the other.

### Shared contract = coordination point
`backend/docs/predictions_contract.md` is the single coordination artifact. Both teams code to it;
neither may change it unilaterally. If a team discovers the contract is wrong, that is a
**circuit-breaker** (needs lead/human decision) — stop, document in STATUS.md, do not silently
diverge. The Phase A schema validator (Python) and TS types are the enforcement that catches drift at
test/compile time on both sides.

### Disjoint directories → true parallelism, no merge conflicts
Team Backend-Engine touches only `backend/`; Team Frontend touches only `frontend/src/`. These sets
are disjoint → simultaneous work with zero merge conflicts. The only files both depend on (the
contract doc, the two fixture copies, `frontend/src/types.ts`) are written once in Phase A and treated
as read-only thereafter. Phase D is the only phase editing files spanning both trees, which is why it
runs alone, last.

### TDD + circuit breakers + bookkeeping under parallel agents
- **TDD per item (non-negotiable):** each team writes the failing test first, confirms it fails for
  the right reason, implements minimally, runs its **own full suite**
  (`cd backend && python -m pytest tests/ -v` for B/D; `npx vitest run` + `npx tsc --noEmit` +
  `npm run build` for C), then refactors green — before checking the item off.
- **Commit granularity:** every agent commits after each completed item (conventional commits), never
  batching. Disjoint directories mean parallel B/C commits don't collide.
- **PLAN.md / STATUS.md bookkeeping:** each team checks off only its own `[ ]` items and appends a
  clearly namespaced section to `STATUS.md` (e.g. `### [Team Backend-Engine]`, `### [Team Frontend]`)
  rather than editing shared lines; the lead reconciles before Phase D.
- **Circuit breakers (CLAUDE.md):** apply per-agent — a test failing >3× on the same fix, a command
  erroring >2× consecutively, a needed human decision, or a new dependency → stop that item, document
  in STATUS.md, commit partial progress, move on. A contract ambiguity is the most likely breaker;
  route it to the lead, never fork the contract.
- **Session handoff:** each agent updates `SESSION_NOTES.md` before stopping (completed work,
  decisions, remaining unchecked items, anything needing human review) so the lead integrates in
  Phase D with full context.

---

## Backend Hardening

> Future work. Implement after the prediction engine and frontend are stable. These items harden the
> FastAPI backend against cross-origin abuse and runaway traffic before any public deployment.

- [x] **H1 — CORS: restrict allowed origins via `CORSMiddleware`**
  - Acceptance criteria:
    - Requests from `http://localhost:5173` (dev) and the configured production domain receive correct
      `Access-Control-Allow-Origin` headers.
    - Requests from any other origin do NOT receive `Access-Control-Allow-Origin` (browser blocks them).
    - Preflight `OPTIONS` requests return `200` with correct `Access-Control-Allow-Methods`,
      `Access-Control-Allow-Headers`, and `Access-Control-Allow-Origin` for allowed origins.
    - All methods other than `GET` (e.g. `POST`, `PUT`, `DELETE`) are excluded from allowed methods.
  - Implementation notes:
    - In `api/main.py`: `from fastapi.middleware.cors import CORSMiddleware`
    - Read allowed origins from env var `ALLOWED_ORIGINS` (comma-separated string); fall back to
      `["http://localhost:5173"]` when the env var is absent (dev default).
    - Register middleware:
      ```python
      app.add_middleware(
          CORSMiddleware,
          allow_origins=os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(","),
          allow_methods=["GET"],
          allow_headers=["*"],
      )
      ```
    - Add `.env.example` entry: `ALLOWED_ORIGINS=https://yourproductiondomain.com`
    - Write `api/tests/test_cors.py`:
      - `test_allowed_origin_gets_header`: GET `/health` with `Origin: http://localhost:5173` →
        response contains `Access-Control-Allow-Origin: http://localhost:5173`.
      - `test_disallowed_origin_no_header`: same request with `Origin: https://evil.com` → response
        does NOT contain `Access-Control-Allow-Origin`.
      - `test_preflight_returns_200`: OPTIONS `/predict/weighted` with correct origin and
        `Access-Control-Request-Method: GET` → 200 with CORS headers.
    - Use `httpx.AsyncClient(app=app, base_url="http://test")` (already used in existing API tests).

- [x] **H2 — Rate limiting: 30 req/min per IP on prediction endpoints**
  - Acceptance criteria:
    - `GET /predict/weighted` and `GET /predict/strategies` return `HTTP 429` with a `Retry-After`
      header when a single IP exceeds 30 requests within 60 seconds.
    - Requests 1–30 succeed normally (`HTTP 200`).
    - The `/health` endpoint is NOT rate-limited — it must always return `200` regardless of how many
      prediction requests were made.
  - Implementation notes:
    - Add `slowapi` to `requirements.txt` (or `pyproject.toml` if used):
      ```
      slowapi>=0.1.9
      ```
    - Create `api/limiter.py`:
      ```python
      from slowapi import Limiter
      from slowapi.util import get_remote_address
      limiter = Limiter(key_func=get_remote_address)
      ```
    - In `api/main.py`:
      ```python
      from slowapi import _rate_limit_exceeded_handler
      from slowapi.errors import RateLimitExceeded
      from slowapi.middleware import SlowAPIMiddleware
      from api.limiter import limiter

      app.state.limiter = limiter
      app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
      app.add_middleware(SlowAPIMiddleware)
      ```
    - Decorate each prediction route (do NOT decorate `/health`):
      ```python
      @app.get("/predict/weighted")
      @limiter.limit("30/minute")
      async def predict_weighted(request: Request, ...):
          ...
      ```
    - Write `api/tests/test_rate_limiting.py`:
      - `test_under_limit_succeeds`: send 30 requests → all `200`.
      - `test_over_limit_returns_429`: send 31st request → `429` with `Retry-After` header present.
      - `test_health_not_rate_limited`: send 35 requests to `/health` → all `200` (no 429).
    - Note: in tests, reset the limiter between test functions using `limiter.reset()` or a fresh app
      instance to avoid cross-test contamination.

- [x] **H3 — Health endpoint: structured response, exempt from rate limiting**
  - Acceptance criteria:
    - `GET /health` always returns `HTTP 200` with body `{"status": "ok", "version": "<semver>"}`.
    - The version string is read from a single source of truth (e.g. `api/__version__.py` or
      `pyproject.toml`) — not hard-coded in the route.
    - The endpoint is NOT decorated with `@limiter.limit(...)` (confirmed by H2 test above).
  - Implementation notes:
    - Add `api/__version__.py`:
      ```python
      __version__ = "1.0.0"
      ```
    - In the health route:
      ```python
      from api.__version__ import __version__
      @app.get("/health")
      async def health():
          return {"status": "ok", "version": __version__}
      ```
    - Write `api/tests/test_health.py` (or extend existing):
      - `test_health_returns_ok`: GET `/health` → 200, body has `status == "ok"`.
      - `test_health_includes_version`: body has `version` matching a semver pattern `\d+\.\d+\.\d+`.

---

## Live Strategy Filtering & Tab Consolidation

> Decided (2026-07-03, revised after 3-way review — UX / system architecture / devil's advocate — on
> 2026-07-03): collapse the 3-engine UI (Bell Curve / Strategy Blend / Live) down to 2 real tabs, both
> backend-driven — "Bell Curve" and "Strategies". The Strategy Blend checklist (currently
> client-side-only: `hot`/`recent`/`overdue`/`decay`/`random`, zero connection to the backend) adopts
> the backend's 5 strategy ids (`burst_volatility`, `mean_reversion`, `momentum_carry`,
> `balanced_hybrid`, `lean_bias`) as its underlying model and now filters which strategies
> `/predict/strategies` and `/predict/strategies/weighted` return — but keeps **friendly display
> copy**, not raw backend names (reviewers: jargon like "Balanced Hybrid" means nothing to a lottery
> player; since the checklist now *is* the 5 backend ids, there's no lossy-mapping problem left, just a
> naming choice). If the live API is unreachable, the app **silently falls back to the existing local
> generator** (`generateNumbers`/`generateWithStrategies`, kept rather than deleted — reviewers flagged
> removing tested, zero-dependency, always-works code as a net resilience downgrade with no clear
> beneficiary) with a small "offline mode" indicator, rather than showing a dead-end error.

Decisions locked in:
- `strategies` + `count` both passed in the same request → `422` (reviewed and kept as-is).
- Filtered results always returned in canonical engine order (`burst_volatility, mean_reversion,
  momentum_carry, balanced_hybrid, lean_bias`), regardless of the order given in the query.
- Duplicate names in `strategies` → `422`.
- **Checklist labels:** friendly display copy (final wording TBD at implementation time, e.g.
  "Hot Streak" for `momentum_carry`, "Sleeping Giants" for `mean_reversion`, etc.), mapped 1:1 to the
  5 backend ids — not raw snake_case-derived names.
- **API-down handling:** silent automatic fallback to the local generator + an "offline mode" UI
  indicator — not a hard failure message. The local engine is kept, not deleted.

### Backend

- [x] **S1 — `strategies` query param + validation on `/predict/strategies`**
  - Tests first (`api/tests/test_strategies.py`): valid subset (`strategies=momentum_carry,mean_reversion`)
    → exactly those 2 sets, canonical order, ids renumbered 1-2; unknown name → 422 listing valid names;
    duplicate name → 422; `strategies` + `count` together → 422; single strategy → 1 set; omitted
    `strategies` → existing all-5-default behavior unchanged (keep existing test green); `strategies`
    combined with `date_from` and with `seed` (filtered `seed=42` subset byte-identical to the
    corresponding sets of an unfiltered `seed=42` call).
  - Implement (amended per architecture review):
    - Change `count` from `Query(5, ge=1, le=5)` to `Query(None, ge=1, le=5)` (a real default masks
      "user passed nothing" vs "user passed 5" — required for the 422-on-both rule to be implementable
      at all). Apply the `5` default only when neither `count` nor `strategies` is present.
    - Add optional `strategies: str | None` comma-separated query param; validate against the 5
      canonical names in `api/schemas.py`; reject unknown names and duplicates with 422.
    - **Two call branches** in `api/services/strategies_service.py` — do not blanket-change the
      no-filter path: when `strategies` is absent, keep today's `num_sets=count` call unchanged; only
      when `strategies` is present, call with `num_sets=5` (all 5 must always be computed — the RNG is
      threaded through a fixed call order per `research/src/core/prediction_engine.py:455-473`, skipping
      desyncs seeded determinism) and filter the returned list afterward.
    - Extract the filter-by-name + canonical-reorder + id-renumber logic into a shared
      `filter_strategies(sets, requested) -> list[dict]` in `api/services/common.py` (both services need
      identical logic — avoid duplicating it).
    - Bump `api/__version__.py` (minor, semver — additive/backward-compatible change) and add the new
      param to the docstring tables in `api/routers/strategies.py`.
  - Acceptance: all new + existing tests green; filtered `seed=42` output matches the corresponding
    subset of an unfiltered `seed=42` call (byte-identical determinism preserved); no-filter code path
    provably unchanged (existing tests pass without modification).

- [x] **S2 — Same `strategies` param on `/predict/strategies/weighted`**
  - Tests first (`api/tests/test_strategies_weighted.py`): identical test matrix to S1, run against the
    weighted endpoint (constraint enforcement / `constraint_satisfied` fields unaffected by filtering).
  - Implement: mirror S1's router/service/schema changes in `api/routers/strategies_weighted.py` and
    `api/services/strategies_weighted_service.py`, reusing the shared `filter_strategies()` helper from
    S1. **Insertion point matters**: filter immediately after `generate_prediction_sets` returns, before
    `apply_lean_bias_override` and before the constraint-repair loop (`strategies_weighted_service.py`
    ~lines 243-252) — otherwise the repair budget is wasted computing constraints for strategies about
    to be discarded. Confirm via test that repair logic doesn't assume all 5 sibling sets exist (it
    shouldn't — `_apply_constraints` appears per-set only — but verify with a filtered+constrained test
    case rather than assuming).
  - Acceptance: full API suite green (`cd <repo-root> && python -m pytest api/tests/ -q`).

### Frontend

- [x] **S3 — Give the checklist friendly display copy over the 5 backend ids**
  - Tests first: none required (label/type-only change); rely on `npx tsc --noEmit` to catch drift.
  - Implement: replace `StrategyId` (`Frontend/src/types.ts`) with the existing `PredictionStrategy`
    union (`burst_volatility`, `mean_reversion`, `momentum_carry`, `balanced_hybrid`, `lean_bias`) as the
    underlying value; keep a separate friendly-label map (display name + description per id) rather than
    showing the raw union values in the UI — reuse/evolve the existing checklist copy style (short name +
    one-line description) rather than the engine's own docstring language. Keep the existing
    per-item description panel pattern (App.tsx ~594-596) so users still see an explanation under each
    checkbox.
  - Acceptance: `npx tsc --noEmit` passes; checklist renders 5 friendly-named items backed by the 5
    backend ids.

- [x] **S4 — Wire checklist selection into the live fetch, drop `count` when filtering, keep the UI honest about it**
  - Tests first (`Frontend/src/dataService.test.ts`): the live-fetch function serializes
    `selectedStrategies` as `strategies=a,b,c` in the query string; when `strategies` is present, `count`
    is omitted from the request.
  - Implement: extend `dataService.ts`'s live-fetch function to accept `strategies: PredictionStrategy[]`
    and build the query accordingly; update `App.tsx`'s `handleGenerate` to pass `selectedStrategies`
    instead of a `count` derived from `bulkCount` when filtering is active. UX fix: hide/disable the
    bulk-count selector on the Strategies tab (it no longer applies) and show live-updating copy near the
    checklist, e.g. "3 strategies selected → 3 tickets", so the ticket count isn't a silent surprise.
  - Acceptance: Vitest green; manual check in `npm run dev` that selecting a subset of the checklist
    returns only those strategies from the live API and the count copy updates live.

- [x] **S5 — Collapse to 2 tabs; retire the Live tab UI, keep the local engines as fallback (not deleted)**
  - Tests first: confirm via `npx tsc --noEmit` that `EngineType` now has exactly 2 members and no dead
    imports remain; existing Vitest coverage of `generateNumbers`/`generateWithStrategies` stays green
    since these functions are kept, just repurposed.
  - Implement: drop `'live'` from `EngineType`; remove the separate Live-tab UI section and the
    `'strategy'` vs `'live'` branch distinction in `handleGenerate` (`App.tsx:138-174`) — both remaining
    tabs ("Bell Curve", "Strategies") now call the backend by default. Do **not** delete `generateNumbers`
    /`generateWithStrategies` — repurpose them as the fallback path used by S6.
  - Acceptance: `npm run test && npx tsc --noEmit && npm run build` all green; no dead imports/unused
    exports; local-generation functions still present and covered by tests.

- [ ] **S6 — Silent fallback to local generation on API failure, with an "offline mode" indicator** — tracked in #62
  - Tests first (`Frontend/src/dataService.test.ts` or a component test): a failed/non-ok live fetch on
    either tab results in `generateNumbers`/`generateWithStrategies` being called instead, producing a
    valid ticket, with an "offline mode" flag set (surfaced in the UI as a small indicator, not a
    blocking error).
  - Implement: in `handleGenerate`, wrap the live fetch in a try path that falls back to the local
    engine on failure/non-ok response; replace the current `liveError` hard-stop behavior with a
    non-blocking "offline mode — showing locally generated numbers" indicator; keep a way to see the
    underlying error in the console for debugging, but never dead-end the user.
  - Acceptance: manually verified by stopping the API server and confirming both tabs still return
    numbers, with the offline indicator visible; `npm run test` green.

- [ ] **S7 — End-to-end verification** — tracked in #63 (Playwright smoke test)
  - Verify (no new unit test — integration/manual per CLAUDE.md UI-change rule): run API + frontend dev
    servers; exercise both tabs including a 2-of-5 strategy subset selection with live-updating count
    copy; stop the API and confirm both tabs silently fall back to local generation with the offline
    indicator, rather than failing.
  - Acceptance: no regressions in existing results/history features; findings noted in STATUS.md.

### Follow-up (out of scope for S1-S7, found during architecture review)

- [x] **H4 — Rate limiting is missing entirely on `/predict/strategies/weighted`** — done via M1 (`@limiter.limit("30/minute")` in `api/routers/strategies_weighted.py`)
  - Found while reviewing S1/S2: `api/routers/strategies.py` has a `@limiter.limit(...)` decorator (per
    H2); `api/routers/strategies_weighted.py` does not. H2 was checked off as covering "prediction
    endpoints" but this endpoint is currently unprotected.
  - Acceptance: `@limiter.limit("30/minute")` added to `/predict/strategies/weighted`; a
    `test_rate_limiting.py` case covering it, mirroring the existing `/predict/weighted` /
    `/predict/strategies` coverage.
  - **Escalated to blocking** by the merge plan below (§M — pre-merge fixes): this is the exact
    endpoint `Frontend/src/dataService.ts:63` calls live, and it is about to go public.

---

## Merge `feat/strategy-checklist-live-filter` → `main` + connect production (lottonz.jncrd.dev ↔ Railway)

> Decided 2026-07-03, drafted then reviewed by 3 parallel passes (docs / devops / devil's-advocate).
> Two linked goals: (1) merge 24 commits of S1-S5 work into `main` **with rollback traces**, (2) wire
> the live Vercel frontend to the live Railway backend so "generate your own" stops silently targeting
> `localhost:8000`.

**Verified facts (not assumptions):**
- `main`'s 2 commits ahead of feat (`eae80f2`, `82befea`) are **byte-identical patches** (matching
  `git patch-id`) to feat's top 2 (`e1f011f`, `88fcb40`). `git merge-tree main feat/strategy-checklist-live-filter`
  exits `0` with **zero conflicts**; the resulting tree is identical to feat's tip. The merge is
  mechanically safe — no double-application, no silent revert risk.
- Railway backend is **already deployed and healthy**: `GET https://lottonz-production.up.railway.app/health`
  → `200 {"status":"ok","version":"1.0.0","draws_loaded":1874}`. This is not a first deploy.
- `https://lottonz-production.up.railway.app/predict/strategies/weighted?...` (no `/docs`, no trailing
  slash) returns 200 with real data — confirmed as the correct `VITE_API_BASE_URL` value. The `/docs`
  URL the user referenced is Swagger UI, not the base — do not bake `/docs` into the env var.
- CORS is exact-origin-match, no wildcards (`api/config.py:16-20`, `api/main.py:63-69`); the frontend's
  only cross-origin call is a plain `GET` with no custom headers/credentials, so no preflight is
  needed — `allow_methods=["GET"]` is sufficient.
- **Both** Railway and Vercel auto-deploy on push to `main`. `VITE_API_BASE_URL` is a Vite **build-time**
  constant (`Frontend/src/dataService.ts:5`) — if it isn't set *before* the merge is pushed, the
  auto-triggered Vercel rebuild bakes in `localhost:8000` again, breaking the live site until a second
  redeploy. This is why env vars are set **before** the push below, not after.
- No CI exists (no `.github/workflows/`) — the three-suite gate is manual and must actually be run, not
  assumed green from a prior session.

### Part M — Pre-merge fixes (on `feat/strategy-checklist-live-filter`, TDD, before merging)

- [x] **M1 — Ship H4 (rate-limit `/predict/strategies/weighted`)** — see H4 above; do this first, it's
  already fully specified.
  - Done: TDD (failing test added to `api/tests/test_rate_limiting.py`, confirmed red, then
    `@limiter.limit("30/minute")` + `request`/`response` params added to
    `api/routers/strategies_weighted.py`, mirroring `strategies.py`). Also had to add an autouse
    limiter-reset fixture to `api/tests/test_strategies_weighted.py` — that module makes 60+ calls to
    the now-rate-limited endpoint across its test functions and started tripping spurious 429s without
    a per-test reset (same pattern already used in `test_rate_limiting.py`).
- [x] **M2 — Fix stale SEO tags before they go live on the production-wired build**
  - `Frontend/index.html:15` canonical `https://www.jncrd.dev` → `https://lottonz.jncrd.dev` (currently
    points at the portfolio site, telling crawlers to deindex this one in its favor).
  - `Frontend/public/sitemap.xml:4` `https://jncrd.dev/` → `https://lottonz.jncrd.dev/`.
  - `Frontend/public/robots.txt:4` `Sitemap: https://jncrd.dev/sitemap.xml` → `.../lottonz.jncrd.dev/sitemap.xml`.
  - Acceptance: all three point at `lottonz.jncrd.dev`; no unit test needed (static content), spot-check by reading the files back.
- [x] **M3 — Fix stale docs that will actively mislead the next person who reads them**
  - `docs/RAILWAY_DEPLOYMENT.md:6-7,41` — branch reference `restore/prediction-api` → `feat/strategy-checklist-live-filter`; record the real hostname `lottonz-production.up.railway.app` in §3/§5/§7 in place of the `<api-domain>` placeholder.
  - `api/.env.example:3` — `CORS_ORIGINS=https://yourproductiondomain.com` → `https://lottonz.jncrd.dev`.
  - `Frontend/.env.example` — add a comment showing the production value: `VITE_API_BASE_URL=https://lottonz-production.up.railway.app`.
  - Also updated the §1 checklist item that warned the weighted endpoint was unlimited — now `[x]`,
    since M1 shipped it.
  - Acceptance: reads consistent with the merge target and real domains; no code behavior change.
- [x] **M4 — Full three-suite gate on feat's tip (not assumed from memory)**
  ```bash
  cd research && python -m pytest tests/ -q
  cd .. && python -m pytest api/tests/ -q
  cd Frontend && npm run test && npx tsc --noEmit && npm run build
  cd ..
  ```
  - Done: research 87 passed; api 86 passed; Frontend vitest 23 passed, tsc clean, build succeeded.
  - Acceptance: all green. Commit M1-M3 as separate conventional commits on the feat branch; push feat to `origin/feat/strategy-checklist-live-filter` (9 commits currently unpushed).

### Part R — Rollback traces (on `main`, before merging)

- [x] **R1 — Tag + backup branch on main's current HEAD**
  ```bash
  git checkout main && git pull --ff-only origin main
  git tag -a pre-merge-strategy-checklist -m "main HEAD before merging feat/strategy-checklist-live-filter"
  git branch backup/main-pre-strategy-checklist
  ```
  - Why both: a tag is the durable, nameable restore point; the branch is a movable secondary reference.
    Neither requires force-push (banned by CLAUDE.md) to use for rollback.
  - Done: tag and branch created on pre-merge main (`eae80f2`); tag pushed to origin.

### Part X — Merge (local, do not push yet)

- [x] **X1 — `--no-ff` merge locally**
  ```bash
  git merge --no-ff feat/strategy-checklist-live-filter -m "Merge feat/strategy-checklist-live-filter into main"
  ```
  - `--no-ff` (not rebase, not reset) is deliberate: it creates exactly **one** merge commit as the
    single revert point for the entire 24-commit feature (`git revert -m 1 <sha>` later undoes all of
    it in one step), while preserving granular history for bisecting. Expect zero conflicts per the
    verified facts above; if Git does flag anything, it will be on the two cherry-picked files
    (`api/config.py`, `railpack.json`) — resolve by confirming the content is identical, not by picking
    a side blindly.
  - Done: merge commit `13db419`, zero conflicts as predicted.
- [x] **X2 — Re-run the full three-suite gate on the merged tree** (same commands as M4). Do not push
  until this is green.
  - Done: research 87 passed; api 86 passed; Frontend vitest 23 passed, tsc clean, build succeeded — on
    the merged tree, not just feat's tip.

### Part W — Production wiring (set env vars BEFORE pushing the merge)

- [x] **W1 — Railway: set `CORS_ORIGINS`**
  - Service `lottonz-production` → Variables → `CORS_ORIGINS=https://lottonz.jncrd.dev` (exact scheme + host, no trailing slash — matching is exact-string, not regex). Safe to set now; only widens what the currently-deployed API accepts.
  - Done: set via `railway variable set` before the push (verified indirectly — the live CORS check in V2 passed with no console error).
- [x] **W2 — Vercel: set `VITE_API_BASE_URL`**
  - Project serving `lottonz.jncrd.dev` → Settings → Environment Variables (Production scope) →
    `VITE_API_BASE_URL=https://lottonz-production.up.railway.app` (no `/docs`, no trailing slash).
  - Do this **before** the push in W3 — Vercel doesn't rebuild on an env var save alone, but the next
    push does, and it must pick up the new value on that same build, not a subsequent one.
  - Done: user set this manually (no Vercel CLI/credentials available to the agent); confirmed by V2's
    Network tab showing requests to the Railway domain, not `localhost:8000`.
- [x] **W3 — Push the merge**
  ```bash
  git push origin main
  git push origin pre-merge-strategy-checklist
  ```
  - This single push triggers both platforms' auto-deploy: Railway rebuilds the API (with CORS already
    correct from W1), Vercel rebuilds the frontend (with the API base URL already correct from W2). No
    broken intermediate window on either side.
  - Done: pushed `eae80f2..13db419` to `main`, tag pushed. Railway auto-redeployed (new deployment
    `22a5e04e`, SUCCESS).

### Part V — Verification

- [x] **V1 — Railway health**: `GET https://lottonz-production.up.railway.app/health` → 200,
  `draws_loaded` ≈ 1874, `version` bumped if `api/__version__.py` changed.
  - Done: `200 {"status":"ok","version":"1.1.0","draws_loaded":1874}`.
- [x] **V2 — Browser end-to-end (not curl — CORS failures are invisible to curl)**: open
  `https://lottonz.jncrd.dev` in a real browser, DevTools → Network. Run "generate your own" with a
  2-of-5 strategy subset. Confirm: request goes to `lottonz-production.up.railway.app/predict/strategies/weighted`
  (not `localhost:8000`), returns 200, no CORS error in console, results render.
  - Done (via Playwright, a real browser engine): request to
    `lottonz-production.up.railway.app/predict/strategies/weighted?...` → 200, zero console
    errors/warnings, a real ticket rendered (burst_volatility: 5,6,11,20,22,28 / PB 2).
- [x] **V3 — Static data + SPA fallback unaffected**: `results.json`/`predictions.json` load same-origin;
  hard-refresh on a non-root route doesn't 404 (`Frontend/vercel.json` rewrite).
  - Done: "Latest Result" section renders real static data (2026-05-09 draw); a deep-linked nonexistent
    route still served the SPA shell (page title intact, no 404).
- [x] **V4 — Rate limit spot-check**: confirm the new `/predict/strategies/weighted` limiter (M1) returns
  429 on the 31st request within a minute, and that `/health` is unaffected.
  - Done (partially, by design): response headers confirm the limiter is live in production
    (`x-ratelimit-limit: 30`, `x-ratelimit-remaining` decrementing per request). Did not reproduce the
    429 trip itself live — sequential curl round-trips to the Railway region are too slow to land 30
    requests inside one 60s fixed window, so the window kept resetting mid-test. The exact trip-at-31
    behavior is already deterministically covered and green in
    `test_rate_limiting.py::test_strategies_weighted_endpoint_is_also_rate_limited` (M1/M4), which isn't
    subject to network timing.

### Rollback playbook (runbook, not a checklist — read before you need it)

- **Fastest, no git needed:** Railway dashboard → Deployments → redeploy the prior artifact. Vercel
  dashboard → Deployments → Promote the prior deployment to Production. Neither requires touching git.
- **Source-level:** `git revert -m 1 <merge-sha> && git push origin main`. **Trap:** this marks the
  feature as "already merged" to Git — re-landing it later requires reverting the revert, not a plain
  re-merge. Prefer the dashboard rollback above for a quick production fix; use `git revert` only if the
  bug is in the source itself and needs to stay reverted.
- **Do not** `git reset --hard` + force-push `main` — forbidden by CLAUDE.md and by the fact that main
  is shared/deployed. The pushed tag `pre-merge-strategy-checklist` and branch
  `backup/main-pre-strategy-checklist` exist so a hard reset is never the only option, but use revert or
  the platform dashboards instead.
- **Watch for drift:** a partial rollback (source reverted but one platform not yet redeployed, or vice
  versa) can leave the API and the static site disagreeing on data — roll back both sides together.

### Explicitly deferred (tracked, not blocking this merge)

- S6 (#62) and S7 (#63) — offline-mode fallback and end-to-end verification (above) remained
  unchecked on the feat branch. Decision: merge without them — they're a resilience/UX enhancement for
  API downtime, not a correctness blocker for the wiring itself. Do them as follow-up commits directly
  on `main` once merged.

---

## Strategy date-range picker (branch `feat/strategy-date-filter-ui`)

The API's `date_from` filter (`/predict/strategies`, `/predict/strategies/weighted`) was already
implemented and tested; this scope is the frontend wiring to expose it.

- [x] **T1 — Propagate 422 detail from the strategies/weighted client**
  - `dataService.ts`'s `fetchStrategiesWeighted` previously collapsed every non-ok response
    (validation error or real outage) into the same generic `liveError` message. Now reads the
    response body's `detail` field on non-2xx and surfaces the real reason.
  - **Why this landed ahead of S6, not after:** S6 (above) will wrap the live fetch in a silent
    "offline mode" fallback on *any* non-ok response. Without this fix first, a legitimate 422 (bad
    `date_from` format, or fewer than 100 draws left after the cutoff) would be indistinguishable
    from a real API outage and get mislabeled "offline mode — showing local numbers," silently
    substituting the user's date-filtered request with an unrelated unfiltered result. **Whoever
    picks up S6 must make its fallback status-code-aware: treat 4xx (validation) as "show the
    message," and only true network failures / 5xx / 429 as "go offline."** Not solved by this
    item — flagged here as a hard dependency for S6, deliberately not touched here to keep this
    item scoped to the date picker.
  - Commit: `feat(frontend): propagate 422 detail from strategies/weighted client` (99d6c69).

- [x] **T2 — Data-window date picker with live draw counter**
  - Added as its own "Data window" control above the strategy checklist in the Strategies panel —
    deliberately not grouped with the lean/spread/consecutive "Refine Weighting" `PrefRow` controls,
    since a date filter changes which draws are analyzed rather than shaping the output of a fixed
    dataset (UX review finding). Not shown on the Bell Curve tab (client-side only, no `date_from`).
  - Native `<input type="date">`, proper `<label htmlFor>`, `aria-describedby` pointing at a live
    "Using N of {total} draws" counter (matches the existing counter pattern elsewhere in the panel)
    so the min/max clamp is explained rather than a silently-disabled date.
  - `min`/`max` derived client-side from the in-memory draws array (`max` = date of the 100th most
    recent draw, `min` = earliest draw) as a **best-effort hint only** — Vercel and Railway deploy
    independently on push to `main` with no atomicity, so the frontend's `results.json` snapshot and
    the live API's dataset can briefly disagree after a deploy. The backend's own 422
    (`MIN_DRAWS_FOR_DATE_FILTER = 100`, `api/config.py:22`) remains the real guard. Min/max
    computation is guarded against `data.length < 100` (loading state) to avoid an out-of-bounds
    index.
  - Commit: `feat(frontend): add data-window date picker with live draw counter` (3f79334).

- [x] **T3 — Stale-results indicator and all-history reset**
  - Snapshots every input that shapes generated tickets (`engine`, `dateFrom`, `preferences`,
    `selectedStrategies`) at generation time; shows a "Settings changed — regenerate" cue when the
    live inputs drift from that snapshot, so previously-generated tickets are never mistaken for
    reflecting the current filter.
  - Explicit "All history" button clears `dateFrom` back to `''` (unfiltered, byte-identical request
    to the pre-date-picker default).
  - Commit: `feat(frontend): add stale-results indicator and all-history reset` (fb885fd).

- [x] **T4 — Record this item in PLAN.md** (this entry).

### Notes
- Dependency added: `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`,
  `jsdom` (dev only), logged in STATUS.md before install per CLAUDE.md convention. New component test
  file (`App.test.tsx`) opts into `jsdom` per-file via `// @vitest-environment jsdom`; the global
  `vitest.config.ts` environment stays `node` for existing tests.
- Full suite green: `npm run test` (35 passed) and `npx tsc --noEmit` (clean) on all 4 commits.
- See STATUS.md "Phase S" for the fuller planning writeup (UX + devil's-advocate review findings).
