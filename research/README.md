# research

The draw scraper, the data pipeline, and the strategy engine that the API imports. See the [root README](../README.md) for how it fits with the frontend and API.

## Setup

Run from the repo root, in the same venv the API uses (Python 3.14 in CI):

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r research/requirements.txt -r research/requirements-dev.txt
cp research/.env.example research/.env   # optional: scraper settings
```

The scraper needs Firefox. geckodriver is downloaded on the first run.

## What's here

| Path | What it does |
|---|---|
| `src/scrapers/mylotto_scraper.py` | Downloads the results spreadsheet from MyLotto with headless Firefox, saves it as `src/lotto-data/december.xlsx`, runs `scripts/refresh_data.py`, adds newer draws from MyLotto's results API (`refresh_data.py --recent`), then commits and pushes the new data. |
| `src/scrapers/scheduler.py` | Wraps the scraper: records the last run in `last_run.json`, skips if a run isn't due, logs to `scraper.log`. |
| `scripts/refresh_data.py` | Excel to `Frontend/public/results.json`, then `predictions.json`. `--predictions-only` skips the Excel step. `--recent` skips it too, and adds the draws since the newest one in `results.json`. |
| `src/utils/recent_draws.py` | Gets those draws from the API behind mylotto.co.nz/results. The spreadsheet is only updated monthly. |
| `src/core/prediction_engine.py` | The strategy engine behind the API's `/predict/strategies` endpoints and `predictions.json`. |
| `src/core/decay_generator.py` | An experimental generator modelled on radioactive decay. `--help` lists its options. |
| `scripts/null_experiment.py` | Checks whether hot, cold or frequency picks beat a random quick pick on past draws. They don't. |
| `scripts/run_scheduler.py` | Sets up the scraper as Windows scheduled tasks (see below). |
| `notebooks/` | Exploration only. |

## Running the scraper

```bash
cd research
python scripts/run_scheduler.py --now      # run once now
python scripts/run_scheduler.py            # Windows: create the scheduled tasks
```

On Windows, `run_scheduler.py` creates two tasks: `LottoNZ_Monthly_Scraper` (15th of each month, 5 PM) and `LottoNZ_Startup_Check` (2 minutes after boot, to catch a missed run). On macOS and Linux it only prints a hint; for the homelab cron line, see `deploy/api/README.md`.

Remove the Windows tasks with `schtasks /delete /tn LottoNZ_Monthly_Scraper /f` and `schtasks /delete /tn LottoNZ_Startup_Check /f`.

## Settings (`.env`)

| Variable | Default |
|---|---|
| `FIREFOX_PATH` | Auto-detected. Set it only if Firefox is somewhere unusual. |
| `MYLOTTO_URL` | `https://mylotto.co.nz/game-information` |
| `MAX_RETRIES` | `3` |
| `RETRY_DELAY` | `60` seconds |
| `ENABLE_AUTO_COMMIT` | `true`: commit and push the new data after a scrape |
| `GIT_COMMIT_DELAY` | `60` seconds before the commit |

## Tests

```bash
cd research && python -m pytest tests/ -q
```
