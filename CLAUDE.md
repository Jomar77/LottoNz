# CLAUDE.md

LottoNz: NZ Lotto results explorer with frequency stats and a "generate your own" ticket API.

## Stack
- **Research** (`research/`): Python 3.14, pandas, scipy, numpy: engines, scrapers, notebooks.
- **API** (`api/`): FastAPI + uvicorn, wraps the research engines.
- **Frontend** (`Frontend/`, capital F): React, TypeScript (strict), Vite, Tailwind. Components PascalCase.
- **Data:** `Frontend/public/results.json` and `predictions.json` are committed artifacts, regenerated together by `research/scripts/refresh_data.py` (scraper downloads the mylotto.co.nz Excel file first).
- Python: snake_case, type hints, injectable time/RNG for testability.

## Commands
- Research tests: `cd research && python -m pytest tests/ -q`
- API tests (repo root): `python -m pytest api/tests/ -q`
- API dev: `uvicorn api.main:app --reload`
- Frontend: `cd Frontend && npm run test && npx tsc --noEmit && npm run build`
- Refresh data: `cd research && python scripts/refresh_data.py` (`--predictions-only` skips Excel)

## Things Claude gets wrong here
- The frontend folder is `Frontend/`, not `frontend/`.
- `results.json` and `predictions.json` change only through `refresh_data.py`, never by hand.

## Working rules
- **TDD:** write the failing test first, see it fail for the right reason, then implement. Run the full suite before every commit. Never commit with failing tests.
- **Bug fixes:** commit the failing test on its own first, then `touch .claude/test-lock` (blocks test edits, see `.claude/hooks/lock_tests.py`) while you fix the code. Remove the lock after.
- **/yolo:** work PLAN.md's unchecked items in order, one commit per item (conventional commits), tick the item, append to STATUS.md. Before stopping, update SESSION_NOTES.md: done, decisions, what's left, what needs a human.
- **Circuit breakers:** stop the item, note it in STATUS.md and move on if a test fails 3 times on the same fix, a command errors twice in a row, it needs a human decision, or it needs a new dependency.

## Security
- Never read, print or log `.env` files or secret values; reference env vars by name, put new ones in `.env.example`.
- Never force-push, never `rm -rf`, never work outside this repo (`.claude/safety_check.py` blocks the worst).
- Don't edit `.env` files or `.claudeignore`. Don't add dependencies without saying so in the PR.

## Merge policy
- One issue per PR, small diffs, branch from `main`. Use the PR template: Before/After, Proof (test output, screenshots at 390px and 1280px for UI).
- Before merge: CI green (GitHub Actions; a Vercel preview is not a gate) **and** a `reviewer` agent verdict of PASS (`.claude/agents/reviewer.md` with `REVIEW.md`, fresh context, never the session that wrote the code).
- Routine PRs: squash-merge once both hold.
- One-way doors (migrations, auth, secrets/env handling, CORS/CSP/headers, rate limits, deploy/infra config, major dependency upgrades): label `one-way-door`, leave open for Jom.
- A review finding that comes up twice becomes a lint rule or test; if it can't, add one line under "Things Claude gets wrong".
- Keep this file to about one page. Put only what Claude can't see from the code.
