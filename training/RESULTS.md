# Results log

One row per scored run (`python -m api.eval_ask eval/eval.jsonl`). Bars: tool choice 95%, arguments 90%, faithful numbers 98%, refusals 100%, median latency under 20 s on the ProDesk.

| Date | Model | Settings | Tool | Args | Faithful | Refusals | p50 / p95 | Result |
|---|---|---|---|---|---|---|---|---|
| 2026-12-29 | qwen3:1.7b (stock, Ollama) | Colab T4, 100% GPU, temperature 0 | 66.0% | 45.3% | 88.0% | 100% (27) | 3.4 s / 6.4 s | FAIL: tool, args and faithful under the bar; train (#30) |

## Hand-written questions (`eval/freeform.txt`)

Note any answer that states a number no tool returned, predicts a draw, or claims something the tools can't know (jackpots, prize claims).

## Decisions

- 2026-12-29 (#28): the stock model fails tool choice, arguments and faithful numbers, so the fine-tune goes ahead (#30, #31). Latency is not a concern on a T4; the ProDesk CPU still needs its own check after training.
