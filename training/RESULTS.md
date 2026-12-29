# Results log

One row per scored run (`python -m api.eval_ask eval/eval.jsonl`). Bars: tool choice 95%, arguments 90%, faithful numbers 98%, refusals 100%, median latency under 20 s on the ProDesk.

| Date | Model | Settings | Tool | Args | Faithful | Refusals | p50 / p95 | Result |
|---|---|---|---|---|---|---|---|---|

## Hand-written questions (`eval/freeform.txt`)

Note any answer that states a number no tool returned, predicts a draw, or claims something the tools can't know (jackpots, prize claims).
