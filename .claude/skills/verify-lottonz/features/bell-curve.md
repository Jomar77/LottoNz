# Bell Curve tickets

The default engine. The visitor picks how many tickets they want (1-20) and the browser generates them from past-draw frequencies with no API call. Preferences (Leaning, Spread, Consecutive) shape the result.

## Sub-features

- `bell-count` changes the ticket count with `Fewer tickets` / `More tickets` or by typing in `Number of tickets`.
- `bell-generate` makes that many tickets, each 6 unique numbers 1-40 plus a Powerball 1-14.
- `bell-prefs` Leaning / Spread / Consecutive buttons in the Bell Curve panel change generation (not yet driven).
- `bell-phone-picker` the `Edit number of tickets` picker on phones (not yet driven).

## How to get to it (user POV)

- Open the site; `Bell Curve` is pressed by default in the `Generation engine` group.
- Desktop: the `+` / `−` buttons or the number box in the generator card. Phone: `Edit`, then the picker.

## Driving it with drive.sh

Preconditions:

- Baseline run, doctor passes.

- **Raise the count.** Click `More tickets` twice. Run `scripts/drive.sh bell-curve`. `Number of tickets` reads `3`.
- **Generate.** Click `Generate 3 Tickets`. The label `3 Tickets` appears.
- **Check tickets.** Three desktop ticket rows, each with 6 unique numbers in 1-40 and a Powerball in 1-14.
- **Proof.** `bell-curve/result.json` lists the tickets; screenshots show them at both widths.

## Gotchas

- The desktop counter is hidden below 1024 px; at phone width only `Edit number of tickets` changes the count.
- With one ticket the label reads `Your Lucky Numbers`, not `1 Tickets`.
- No network call happens here; a broken API does not affect this feature.
