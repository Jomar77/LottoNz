# LottoNz verification map

This directory is the maintained source for verifying what a LottoNz visitor can do. Read this index before driving, then use the matching feature file as the recipe.

## Baseline preconditions

- A run started by `scripts/launch.sh`: web at `http://127.0.0.1:5301`, API at `http://127.0.0.1:5380`, stub model at `http://127.0.0.1:5381`. Ask is on unless launched with `VERIFY_ASK=off`.
- The run's data file is a fresh copy of `Frontend/public/results.json` (1,915 draws on 1 Jan 2027, newest 2026-12-02).
- `scripts/doctor.sh` exits 0.
- Never drive a run that this verification did not launch, and never drive production except through `scripts/live-check.sh`.

## Driving conventions

- Browser journeys run through `scripts/drive.sh <feature>`; API journeys through `scripts/api.sh`.
- Every browser journey opens the page fresh, waits for the `Latest Result` heading, and presses `Accept & Close` on the cookie notice.
- Use roles and accessible names. The one CSS hook is the desktop ticket rows (`div.hidden.lg:block > div.rounded-xl`), which have no name.
- Desktop journeys run at 1280x900 (the `lg` layout). The 390 px screenshot is taken after the journey, from the same state.
- Generated numbers are random unless a `seed` is sent. Assert shape and agreement with the API, never exact numbers.
- `api.sh` replaces the run's data file and puts it back. Do not run it while a browser journey needs a fixed draw count.

## Proof and skip reporting

- Each feature writes `before-1280.png`, `after-1280.png`, `after-390.png`, `after.aria.txt` and `result.json` under `$RUN/<feature>/`.
- `result.json` holds each action with what was observed, the API responses the page used, and console errors.
- Report a feature as verified only through the entry point that was driven. Name skipped entry points (the phone ticket picker, the real model) as skipped.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behaviour, then exactly four H2 sections: `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, `Gotchas`.

## Features

- [Ask the draws](./ask.md): ask in plain words, see the real numbers behind each answer.
- [Latest result](./latest-result.md): the newest draw card, draw count and freshness warning.
- [Bell Curve tickets](./bell-curve.md): pick a ticket count and generate tickets in the browser, no API.
- [Strategy tickets](./strategies.md): pick strategies, generate through the API, offline fallback.
- [Check your own numbers](./manual-check.md): check a 6-number combination against every past draw.
- [API](./api.md): the public HTTP endpoints, `/ask`, and hot reload of the draw file.
