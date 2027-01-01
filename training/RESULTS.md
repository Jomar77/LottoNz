# Results log

One row per scored run (`python -m api.eval_ask eval/eval.jsonl`). Bars: tool choice 95%, arguments 90%, faithful numbers 98%, refusals 100%, median latency under 20 s on the ProDesk.

| Date | Model | Settings | Tool | Args | Faithful | Refusals | p50 / p95 | Result |
|---|---|---|---|---|---|---|---|---|
| 2026-12-29 | qwen3:1.7b (stock, Ollama) | Colab T4, 100% GPU, temperature 0 | 66.0% | 45.3% | 88.0% | 100% (27) | 3.4 s / 6.4 s | FAIL: tool, args and faithful under the bar; train (#30) |
| 2026-12-31 | Qwen3-1.7B QLoRA (fine-tune 1) | r16, 2 epochs, lr 2e-4, Colab T4, scored in Ollama | 18.0% | 18.0% | 56.0% | 100% (27) | 0.4 s / 0.6 s | FAIL: never called a tool; tool calls were trained without the empty think block served before them. Don't ship this GGUF |
| 2027-01-01 | Qwen3-1.7B QLoRA (fine-tune 2, after #131) | r16, 2 epochs, lr 2e-4, Colab T4, llama-server --jinja | 86.7% | 86.7% | 100% | 100% (27) | 0.7 s / 0.9 s | FAIL: all 20 misses are "Which {k} numbers have been rarest?", called as number_stats(k). Training had one "least" wording; now four per order |
| 2027-01-01 | Qwen3-1.7B QLoRA (fine-tune 3, after #137) | r16, 2 epochs, lr 2e-4, Colab T4, llama-server --jinja | 97.3% | 97.3% | 100% | 100% (27) | 0.7 s / 1.2 s | Quality bars PASS; ProDesk latency pending (#35). Goes to the ProDesk (#33) |
| 2027-01-01 | Qwen3-1.7B QLoRA (fine-tune 3) on the ProDesk | llama-server b13849, CPU, -t 3, --cache-reuse 256, from inside lottonz-api | 97.3% | 97.3% | 100% | 100% (27) | 7.4 s / 12.6 s | PASS on every bar, latency included (#35) |

## Hand-written questions (`eval/freeform.txt`)

Note any answer that states a number no tool returned, predicts a draw, or claims something the tools can't know (jackpots, prize claims).

## Decisions

- 2026-12-29 (#28): the stock model fails tool choice, arguments and faithful numbers, so the fine-tune goes ahead (#30, #31). Latency is not a concern on a T4; the ProDesk CPU still needs its own check after training.
- 2026-12-31 (#30): fine-tune 1 answered every question without a tool (all 123 failures had no call). Fixed in `train_lora.py` (each assistant turn trained after `<think></think>`); step 5 now scores through `llama-server --jinja`. Retrain.
- 2027-01-01 (#30): fine-tune 2 calls tools and states only tool numbers; it fails only on the eval's unseen "rarest" wording. Training now has four wordings per order, three in all starting "Which {k} numbers" but none sharing the eval wording's frame (it stays unseen). The rebuilt eval set has different rows from the same wordings, so the next score is not row-for-row comparable. Retrain.
- 2027-01-01 (#31): fine-tune 3 passes the four quality bars, so it goes to the ProDesk (#33). Its 0.7 s latency is a T4's; the latency bar is met only once #35 measures it on the ProDesk.
- 2027-01-01 (#35): on the ProDesk CPU the fine-tune scores the same as on the T4 and answers in 7.4 s median (12.6 s p95), under the 20 s bar. Next: switch on (deploy/llm/README.md step 7).
