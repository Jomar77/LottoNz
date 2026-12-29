# API

`api/` is the public HTTP service the Strategies tab, the uptime monitor and anyone with the docs use: `/health`, three ticket generators, `/ask` (off unless switched on), and it reloads the draw file in place when the box replaces it.

## Sub-features

- `api-health` `/health` returns `status: ok`, version, `draws_loaded`, `latest_draw`, `stale`.
- `api-weighted` `/predict/weighted` honours `count`, `lean`, `spread`, `consecutive`, `seed`; each ticket's `constraint_satisfied` tells the truth; same seed gives same tickets.
- `api-strategies` `/predict/strategies` returns the five strategy sets.
- `api-strategies-weighted` `/predict/strategies/weighted` returns the requested subset in order with filters echoed; `count` with `strategies` is 422.
- `api-ask-off` `/ask` answers 503 "switched off" without `ASK_ENABLED=true`.
- `api-reload` replacing the `RESULTS_JSON_PATH` file (temp file + rename) changes `/health.draws_loaded` on the next request with no restart.

## How to get to it (user POV)

- `https://lottonz-api.jncrd.dev/<path>` in production, `http://127.0.0.1:5380/<path>` in a run; interactive docs at `/docs`.

## Driving it with api.sh

Preconditions:

- Baseline run, doctor passes. No browser journey running (the reload step changes the draw count for a moment).

- **Run.** `scripts/api.sh`. Each line prints `ok` or `FAIL` with the check; exit 0 when all pass.
- **Reload.** The script drops the newest draw from the run's data file by rename, expects `draws_loaded` one lower, then restores the file and expects the original count.
- **Proof.** `$RUN/api/<name>.json` and `.status` for every call, plus `results.original.json`.

## Gotchas

- `/predict/weighted` with `lean=left&spread=tight` cannot always meet every constraint in 200 tries; such tickets come back with `constraint_satisfied: false` and are the first random draw, not the closest one. Assert the flag is honest, not that all tickets pass.
- Rate limits are per client IP; repeated runs from one box can hit 429. Wait a minute.
- Never call `/ask` on production: each uncached question spends the box's daily model budget.
