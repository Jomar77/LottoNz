# Check your own numbers

Below the ticket generator, `Check Your Own Numbers` lets a visitor type six numbers and see whether that exact combination was ever drawn, with clear messages for bad input.

## Sub-features

- `check-hit` a drawn combination returns `Exact duplicate found in the dataset on <date>.`
- `check-miss` a never-drawn combination returns `No exact duplicate found in the historical dataset.`
- `check-count` anything but 6 whole numbers returns `Enter exactly 6 whole numbers separated by commas or spaces.`
- `check-dupes` a repeated number returns `Your selection has duplicate numbers. Please enter 6 unique numbers.`
- `check-range` a number outside 1-40 returns `Numbers must be between 1 and 40.`

## How to get to it (user POV)

- Scroll to `Check Your Own Numbers` (in both engines), type in the box, press `Check Against Dataset`.

## Driving it with drive.sh

Preconditions:

- Baseline run, doctor passes. The journey reads `/results.json` to pick a drawn and a never-drawn combination.

- **Hit.** Fill `Six numbers to check` with the newest draw's numbers, comma separated, and click `Check Against Dataset`. Run `scripts/drive.sh manual-check`. The hit message names the newest draw's date.
- **Miss.** Fill the first run of six consecutive numbers never drawn (e.g. `1 2 3 4 5 6`). The miss message appears.
- **Bad input.** Fill `3 7 12`, then `5 5 12 18 24 31`, then `3 7 12 18 24 41`. The count, duplicate and range messages appear in turn.
- **Proof.** `manual-check/result.json` lists each input and message; screenshots show the last message.

## Gotchas

- Order does not matter for a hit; the check compares sets.
- `0` counts as a number, so `0 1 2 3 4 5` gets the range message. Anything that isn't a whole number gets the count message.
- The button is disabled until `results.json` loads.
