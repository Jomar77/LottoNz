# Latest result

The top-right card shows the newest draw's date, six main numbers and Powerball, how many past draws the app loaded, and a warning when the data is more than a few days old.

## Sub-features

- `latest-card` shows the newest draw from `results.json` (date, 6 numbers, Powerball).
- `latest-count` reads `Based on <N> historical draws` with N equal to the file's length.
- `latest-stale` shows `Data updated: <date> — this may be out of date` when the newest draw is old.

## How to get to it (user POV)

- Open the site. The card is visible without any click (above the generator on phones).

## Driving it with drive.sh

Preconditions:

- Baseline run, doctor passes.

- **Read the data.** The journey fetches `/results.json` from the page's own origin, as the page does. Result: draw count and newest draw logged in `result.json`.
- **Open the page.** Run `scripts/drive.sh latest-result`. The `Latest Result` heading appears.
- **Check the card.** The card's text holds the newest date, all six numbers and the Powerball, and `Based on <N> historical draws`.
- **Proof.** `latest-result/after-1280.png` and `after-390.png` show the card; `after.aria.txt` holds its text.

## Gotchas

- The committed `results.json` lags the live box (the box mounts its own file). A stale warning in a local run is expected.
- The card renders nothing until `results.json` loads; wait for the heading, not a fixed sleep.
