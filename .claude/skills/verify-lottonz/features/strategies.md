# Strategy tickets

On the `Strategies` engine the visitor ticks one or more of five strategies (Hot Bursts, Sleeping Giants, Recent Momentum, Balanced Mix, Side Lean), optionally sets a history window and Leaning / Spread / Consecutive, and gets one ticket per strategy from `GET /predict/strategies/weighted`. If the API is unreachable, the page generates tickets locally and says so.

## Sub-features

- `strat-select` ticking strategies updates `<n> strategies selected → <n> tickets` and the Generate label.
- `strat-api` Generate sends the selected strategies to the API and shows its sets, each labelled with its strategy.
- `strat-offline` with the API down, shows `Offline mode: showing locally generated numbers.` and local tickets.
- `strat-window` `History from` date and `All history` limit the draws used (not yet driven).
- `strat-stale-note` changing settings after generating shows `Settings changed — regenerate to refresh these tickets.` (not yet driven).

## How to get to it (user POV)

- Press `Strategies` in the `Generation engine` group, then tick strategy cards and press `Generate`.

## Driving it with drive.sh

Preconditions:

- Baseline run, doctor passes (it confirms CORS and that the bundle calls this run's API).

- **Switch engine.** Click `Strategies`. Run `scripts/drive.sh strategies`. `Hot Bursts` is ticked by default.
- **Add a strategy.** Click the `Sleeping Giants` card. `2 strategies selected` appears.
- **Generate.** Click `Generate 2 Tickets`. The page calls `/predict/strategies/weighted?...&strategies=burst_volatility,mean_reversion` and gets 200.
- **Compare.** The label `2 Tickets` appears; ticket rows 1 and 2 equal the API's `sets[0]` and `sets[1]` numbers and Powerball; labels `burst volatility` and `mean reversion` show; no offline notice.
- **API down.** Run `scripts/drive.sh strategies-offline`. The journey refuses the page's requests to the API, clicks `Strategies` then `Generate`. The offline notice and one valid ticket appear.
- **Proof.** `strategies/result.json` holds the request URL, the API body and the tickets read off the page; screenshots at 1280 and 390.

## Gotchas

- The API URL is baked in at build time (`VITE_API_BASE_URL`). A preview built for another port calls the wrong API: doctor catches this.
- CORS: the API only allows origins in `CORS_ORIGINS`. Open the page at `127.0.0.1`, not `localhost`, unless launch set both (it does).
- The Generate button reads `Generate` for one strategy and `Generate <n> Tickets` for more.
- Without a seed the numbers differ each time; compare page to API response, never to fixed numbers.
