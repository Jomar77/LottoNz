# Ask the draws

The box at the top of the page. The visitor types a question about past draws, or taps one of four examples, and gets one card: the real numbers first (balls, counts against chance), then a sentence, then dates and other small print. The newest answer comes first. Each question is answered on its own.

## Sub-features

- `ask-example` tapping an example asks it straight away.
- `ask-type` typing a question and pressing Enter or `Ask` asks it; the box clears after an answer.
- `ask-cards` each kind of lookup has its own numbers: latest draw, one number's count, a top or bottom list, a full six-number combination.
- `ask-luck` a count says whether it is within the normal range for luck; a ranking says some numbers always come out lowest or highest.
- `ask-no-card` a question with no lookup behind it (a prediction) shows the sentence alone.
- `ask-repeat` the same question again is answered from the cache.
- `ask-down` a failing model shows `The assistant is unavailable right now.` and keeps the question and earlier answers, however often it fails. The next good answer clears the message.
- `ask-off` with Ask switched off there is no box and the old tagline shows.
- `ask-busy` a third question at once gets `Busy right now. Try again in a minute.` (not yet driven).
- `ask-limit` question 21 in a day gets `You've reached today's question limit. Cached questions still work.` (not yet driven).

## How to get to it (user POV)

- Open the site. `Ask the draws` is the first thing under the title, at every width.
- Tap one of the four example questions above the input.
- Type in `Your question about past draws` and press Enter, or press `Ask`.

## Driving it with drive.sh

Preconditions:

- Baseline run, doctor passes and says `Ask box is on`. Nothing else is asking questions of this run.

- **Tap the examples.** Run `scripts/drive.sh ask`. Each example in turn shows `Looking it up…`, then its answer and card.
- **Check the cards.** The journey works out the expected values from `/results.json`. The cards show the newest date, six numbers and Powerball; `<n> times in <m> draws` and the last drawn date for 7 since 2024, with a luck range that fits the count; the 5 lowest counts; the count expected by chance on both of those; and whether `3 11 19 25 33 40` was ever drawn.
- **Repeat by keyboard.** It types `how often has 7 come up since 2024` and presses Enter. The API replies `cached: true` and a fifth answer appears at the top.
- **Ask for a prediction.** It types `Which numbers will win on Saturday?` and presses `Ask`. The sentence appears alone, and the input is empty.
- **Model down.** Run `scripts/drive.sh ask-down`. It gets one answer, then three failures: each shows the message and keeps the question and the earlier answer. Then an example works again and the message goes.
- **Switched off.** Launch with `VERIFY_ASK=off`, then run `scripts/drive.sh ask-off`. No Ask box, and the tagline reads `Weighted number generation based on historical data`.
- **Proof.** `ask/result.json` holds each question, the API's reply and the card's text; `after-1280.png` and `after-390.png` show the stacked answers.

## Gotchas

- The sentence comes from the stub model and starts with `[stub model]`. It proves nothing about the real model's wording or choice of tool. The numbers around it do come from the real lookup.
- The stub knows the four example wordings and close variants. Any other question gets the no-lookup sentence; teach `pick_tool` in `llm_stub.py` before driving a new kind.
- A question containing `model down` always fails. That is the stub's switch.
- A fresh run has 20 model questions. `ask` uses 5 the first time and none after that (all cached); `ask-down` uses up to 5. Past 20 the page shows the daily limit: relaunch. `/ask` also takes only 20 questions a minute, cached or not: on a 429 wait a minute.
- If the page counts one more draw than the card, the API and the page have different draw files. In production these are two separate files.
- Never drive this on the live site: each new question spends the box's daily model budget.
