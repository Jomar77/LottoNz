# Training the "Ask the draws" model

The model only learns to pick the right tool, pass the right arguments, refuse
predictions and keep the house tone. Every number comes from `api/services/ask_tools.py`
at answer time, so nothing goes stale when new draws land.

## Order of work

**One click:** [Open training/train_colab.ipynb in Colab](https://colab.research.google.com/github/Jomar77/LottoNz/blob/main/training/train_colab.ipynb), pick a T4 GPU and press Run all. It runs steps 1 to 5 below and downloads the GGUF with its SHA-256.

| Step | Where | Command | Issue |
|---|---|---|---|
| 1. Build data | any machine | `python -m api.build_dataset eval` | #26 |
| 2. Score the stock model | laptop with Ollama | `ollama pull qwen3:1.7b`, then `LLM_URL=http://localhost:11434/v1 LLM_MODEL=qwen3:1.7b python -m api.eval_ask eval/eval.jsonl` | #28 |
| 2b. Read 20 hand-written questions | same | `LLM_URL=... LLM_MODEL=... python -m api.eval_ask eval/freeform.txt`, then read each answer: numbers only from tools, no predictions | #28 |
| 3. Decide | | Stock model prints PASS: skip training and serve the stock GGUF | #28 |
| 4. Train | Colab or Kaggle T4 | `pip install unsloth` then `python training/train_lora.py --data eval` | #30 |
| 5. Score the fine-tune | Colab or laptop | `llama-server -m <gguf> --jinja --port 8081`, then step 2 with `LLM_URL=http://localhost:8081/v1` (not Ollama: it uses its own template and ignores `enable_thinking`) | #31 |
| 6. Optional challenger | GPU | `python training/train_lora.py --data eval --model unsloth/Qwen3.5-2B --no-4bit` | #32 |

Keep the results log in `training/RESULTS.md`, one line per run: model, settings, and the five scorer numbers.
After every run, read `eval_failures.jsonl`; each failure becomes a new training row or a
sharper tool description.

## Starting settings and when to change them

| Flag | Start | Change it when |
|---|---|---|
| `--rank` | 16 | Tool choice is still wrong after training: try 32 |
| `--epochs` | 2 | Eval loss rises while train loss falls: drop to 1 |
| `--lr` | 2e-4 | Loss jumps around: 1e-4 |
| `--batch` / `--accum` | 4 / 4 | Out of GPU memory: 2 / 8 |
| `--max-seq` | 2048 | Your longest rendered example is far shorter: lower it to train faster |

## Known traps

- **Fine-tune never calls a tool:** serving with `enable_thinking=False` puts an empty `<think></think>` before
  every reply, but Qwen3's template gives it only to the last assistant turn. `train_lora.py` trains each
  assistant turn as the last one of its own conversation (`assistant_turns`) so tool calls are learned after it.

- **Answers worse in llama.cpp than in the notebook:** the chat template or end token differs.
  Run `llama-server --jinja` so it uses the template stored in the GGUF, and compare one eval question in both.
- **TRL version differences:** older TRL wants `tokenizer=` and `max_seq_length=` instead of
  `processing_class=` and `max_length=`.
- **Qwen3.5 needs transformers v5** and a slow first step while kernels compile on a T4.
