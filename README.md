# LottoNz Smart Picker

Generates NZ Lotto Powerball tickets from past draws, at [lottonz.jncrd.dev](https://lottonz.jncrd.dev).

Lotto draws are random. Past results do not change future odds, and nothing here improves your chances. It's for fun.

## How it fits together

| Folder | What it is | Where it runs |
|---|---|---|
| `Frontend/` | React 18 + TypeScript + Vite + Tailwind app. The Bell Curve engine runs in the browser; the Strategies tab calls the API and falls back to local generation if the API is down. | Vercel, deployed on every push to `main` |
| `api/` | FastAPI service: `/health`, `/predict/weighted`, `/predict/strategies`, `/predict/strategies/weighted`, and `/ask` (off unless switched on). Rate limited per client IP. | Docker on the homelab, reached through a Cloudflare Tunnel at `lottonz-api.jncrd.dev` |
| `research/` | Python scraper, data cleaning, the strategy engine the API imports, and the data-refresh scripts. | Your machine (the scraper uses Selenium and Firefox) |
| `data/` | Raw and processed draw history used by `research/`. | |

The draw history the app and API both read is `Frontend/public/results.json`, newest draw first.

## Run it locally

You need Node 24 and Python 3.14 (CI uses these).

**Frontend**

```bash
cd Frontend
npm ci
npm run dev
```

Open http://localhost:5173. The Strategies tab looks for the API at `VITE_API_BASE_URL`, which defaults to `http://localhost:8000`.

**API** (from the repo root)

```bash
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r api/requirements.txt -r api/requirements-dev.txt
python -m uvicorn api.main:app --reload
```

Check it at http://localhost:8000/health and see every endpoint at http://localhost:8000/docs.

**Research tools** (same venv)

```bash
pip install -r research/requirements.txt -r research/requirements-dev.txt
python research/scripts/refresh_data.py                     # Excel → results.json → predictions.json
python research/scripts/refresh_data.py --predictions-only  # predictions.json only
```

`research/scripts/run_scheduler.py` sets up the monthly scrape on Windows. See `research/README.md` for the scraper.

## Tests

These are the same commands CI runs on every push and pull request.

```bash
# Python (from the repo root, venv active, both requirement sets installed)
(cd research && python -m pytest tests/ -q)
python -m pytest api/tests/ -q

# Frontend
cd Frontend
npm run test
npx tsc --noEmit
npm run build
```

## Deploying

- **Frontend:** merge to `main`. Vercel builds `Frontend/` and publishes it.
- **API:** the root `Dockerfile` builds the image (it serves on port 8080). The homelab runs it next to `cloudflared`, which forwards `lottonz-api.jncrd.dev` to it. The compose file lives in the homelab repo, not here. To load new draws without rebuilding the image, mount the data file read-only and point the API at it:

```yaml
    environment:
      RESULTS_JSON_PATH: /data/results.json
    volumes:
      - ./data:/data:ro
```

Mount the folder, not the file: a single-file mount stays on the old file once the new one is renamed over it. The API checks the file's modification time on each request and reloads it when it changes, so replacing the file (write a temp file in the same folder, then rename it over) shows up on the next request with no restart. If the file is missing or unreadable at startup, the API uses the copy baked into the image; if a later version is unreadable, it keeps serving the last good draws.

## More docs

- `PLAN.md`: the build log and what's still open.
- `deploy/api/README.md`: the box steps for the API: the image pull timer, rollback, the Uptime Kuma monitor and the draw scraper schedule.
- `docs/predictions_contract.md`: the shape of `predictions.json`.
- `docs/archive/`: old reviews and plans, kept for history.

## Need to talk to someone?

If gambling stops being fun, Gambling Helpline Aotearoa is free and open any time: call 0800 654 655 or text 8006, or visit [gamblinghelpline.co.nz](https://gamblinghelpline.co.nz/).

## License

Private project. All rights reserved.
