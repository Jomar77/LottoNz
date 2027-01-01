# Ask the draws

The box at the top of the page. The visitor types a question about past draws, or taps one of four examples, and gets a sentence plus a card with the real numbers behind it: balls, counts against chance, and dates. Answers stack like a chat, but each question is answered on its own.

## Sub-features

- `ask-example` tapping an example asks it straight away.
- `ask-type` typing a question and pressing Enter or `Ask` asks it; the box clears after an answer.
- `ask-cards` each kind of lookup has its own card: latest draw, one number's count, a top or bottom list, a full six-number combination.
- `ask-no-card` a question with no lookup behind it (a prediction) shows a sentence and no card.
- `ask-repeat` the same question again is answered from the cache.
- `ask-down` a failing model shows `The assistant is unavailable right now.` and keeps the question; after three in a row the box hides and the rest of the page stays.
- `ask-off` with Ask switched off there is no box and the old tagline shows.
- `ask-busy` a third question at once gets `Busy right now. Try again in a minute.` (not yet driven).
- `ask-limit` question 21 in a day gets `You've reached today's question limit. Cached questions still work.` (not yet driven).

## How to get to it (user POV)

- Open the site. `Ask the draws` is the first thing under the title, at every width.
- Tap one of the four example questions under the box.
- Type in `Your question about past draws` and press Enter, or press `Ask`.

## Driving it with drive.sh

Preconditions:

- Baseline run, doctor passes and says `Ask box is on`. Nothing else is asking questions of this run.

- **Tap the examples.** Run `scripts/drive.sh ask`. Each example in turn shows `Looking it up…`, then its answer and card.
- **Check the cards.** The journey works out the expected values from `/results.json`. The cards show the newest date, six numbers and Powerball; `<n> times in <m> draws` and the last drawn date for 7 since 2024; the 5 lowest counts; the count expected by chance on both of those; and whether `3 11 19 25 33 40` was ever drawn.
- **Repeat by keyboard.** It types `how often has 7 come up since 2024` and presses Enter. The API replies `cached: true` and a fifth answer appears.
- **Ask for a prediction.** It types `Which numbers will win on Saturday?` and presses `Ask`. A sentence appears with no card, and the box is empty.
- **Model down.** Run `scripts/drive.sh ask-down`. Two failures show the message and keep the question; the third hides the box while `Latest Result` stays.
- **Switched off.** Launch with `VERIFY_ASK=off`, then run `scripts/drive.sh ask-off`. No Ask box, and the tagline reads `Weighted number generation based on historical data`.
- **Proof.** `ask/result.json` holds each question, the API's reply and the card's text; `after-1280.png` and `after-390.png` show the stacked answers.

## Gotchas

- The sentence comes from the stub model and starts with `[stub model]`. It proves nothing about the real model's wording or choice of tool. The card does come from the real lookup.
- The stub knows the four example wordings and close variants. Any other question gets the no-lookup sentence; teach `pick_tool` in `llm_stub.py` before driving a new kind.
- A question containing `model down` always fails. That is the stub's switch.
- A fresh run has 20 model questions. `ask` uses 5 the first time and none after that (all cached); `ask-down` uses 3. Past 20 the page shows the daily limit: relaunch.
- If the page counts one more draw than the card, the API and the page have different draw files. In production these are two separate files.
- Never drive this on the live site: each new question spends the box's daily model budget.
