# LottoNz Smart Picker: frontend

React 19 + TypeScript + Vite + Tailwind app, deployed on Vercel from `main`. See the [root README](../README.md) for how it fits with the API and the research scripts.

```bash
npm ci
npm run dev        # http://localhost:5173
npm run test       # vitest
npm run test:e2e   # Playwright, with axe accessibility checks
npm run build      # tsc, then vite build into dist/
```

## Data

- `public/results.json`: every draw, newest first. The app and the API both read it.
- `public/predictions.json`: precomputed output from `research/scripts/refresh_data.py`.
- `plugins/latestDraw.ts` writes the latest draw into `index.html` at build time, so the page shows it without JavaScript.

## How the Bell Curve picker works (`src/utils.ts`)

Runs in the browser, no API needed.

- Each number from 1 to 40 is weighted by how often it has been drawn, then boosted by how close it is to a random target on a bell curve.
- **Leaning** sets the curve's centre: left 10, middle 20, right 30. Mixed uses a wider curve centred on 20.
- **Spread** (highest minus lowest number): tight is 18 or less, wide is 22 or more, mixed is anything.
- **Consecutive**: yes needs at least one pair like 12, 13; no allows none.
- A ticket that matches a past draw exactly is thrown away and picked again.
- Powerball is 1 to 10 from a bell curve centred on 5.5, with no history weighting.

None of this changes the odds. Every draw is random.

## Environment variables

| Variable | What it does |
|---|---|
| `VITE_API_BASE_URL` | Where the Strategies tab calls the API. Defaults to `http://localhost:8000`. |
| `VITE_ASK_ENABLED` | Set to `true` to show the ask box once the API's `/ask` is switched on. |
