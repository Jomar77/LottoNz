"""Train a LoRA adapter for the "Ask the draws" assistant and export a GGUF.

Run on a GPU runtime (free Colab or Kaggle T4, or a rented GPU), from a clone
of this repo:

    pip install unsloth
    python -m api.build_dataset eval
    python training/train_lora.py --data eval                       # Qwen3-1.7B, QLoRA
    python training/train_lora.py --data eval --model unsloth/Qwen3.5-2B --no-4bit   # challenger

Outputs lottonz-lora/ (the adapter, tens of MB) and lottonz-gguf/*.gguf
(q4_k_m, for llama.cpp on CPU). Download both before the runtime ends.
Settings follow the model guide; see training/README.md for when to change them.
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # repo root, for api.*


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--data", default="eval", help="folder holding train.jsonl and eval.jsonl")
    p.add_argument("--model", default="unsloth/Qwen3-1.7B")
    p.add_argument("--no-4bit", dest="four_bit", action="store_false",
                   help="16-bit LoRA instead of QLoRA (use for Qwen3.5; Unsloth advises against QLoRA there)")
    p.add_argument("--rank", type=int, default=16)
    p.add_argument("--epochs", type=float, default=2)
    p.add_argument("--lr", type=float, default=2e-4)
    p.add_argument("--batch", type=int, default=4)
    p.add_argument("--accum", type=int, default=4)
    p.add_argument("--max-seq", type=int, default=2048)
    p.add_argument("--out", default="lottonz")
    p.add_argument("--quant", default="q4_k_m")
    return p.parse_args()


# What llama-server and the app put in front of every reply (enable_thinking=False). Only text after
# it is trained, so each turn is learned exactly as it will be served.
RESPONSE_PART = "<|im_start|>assistant\n<think>\n\n</think>\n\n"


def assistant_turns(messages: list[dict]) -> list[list[dict]]:
    """One conversation per assistant turn, ending at that turn. Qwen3's template gives the empty
    think block only to the last assistant turn, so a tool call left mid-conversation was learned
    without it and the model, served after that block, answered without calling a tool."""
    return [messages[:i + 1] for i, m in enumerate(messages) if m["role"] == "assistant"]


def precision(bf16_ok: bool) -> dict:
    """bf16 where the GPU has it (Ampere and newer), else fp16 (T4, the free Colab GPU)."""
    return {"bf16": bf16_ok, "fp16": not bf16_ok}


def main() -> None:
    args = parse_args()

    # Heavy imports after argument parsing so --help works without a GPU.
    # Unsloth first: it patches trl and transformers on import.
    from unsloth import FastLanguageModel, is_bfloat16_supported
    from unsloth.chat_templates import train_on_responses_only
    from datasets import Dataset
    from trl import SFTConfig, SFTTrainer

    from api.services.ask_tools import TOOL_SCHEMAS

    model, tokenizer = FastLanguageModel.from_pretrained(
        args.model, max_seq_length=args.max_seq, load_in_4bit=args.four_bit)
    model = FastLanguageModel.get_peft_model(
        model, r=args.rank, lora_alpha=args.rank, lora_dropout=0,
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        use_gradient_checkpointing="unsloth", random_state=42)

    def chat(messages: list[dict], **kw) -> str:
        return tokenizer.apply_chat_template(messages, tools=TOOL_SCHEMAS, tokenize=False, enable_thinking=False, **kw)

    def render(path: Path) -> Dataset:
        rows = [json.loads(line) for line in open(path, encoding="utf-8")]
        served = chat(rows[0]["messages"][:2], add_generation_prompt=True)   # system + question, as served
        assert served.endswith(RESPONSE_PART), "the template no longer prefills the empty think block: fix RESPONSE_PART"
        texts = [chat(turns) for r in rows for turns in assistant_turns(r["messages"])]
        assert all(RESPONSE_PART in t for t in texts), "a training turn lacks the empty think block"
        return Dataset.from_list([{"text": t} for t in texts])

    data = Path(args.data)
    train_ds, eval_ds = render(data / "train.jsonl"), render(data / "eval.jsonl")
    print(train_ds[0]["text"])   # read one: tools block, question, then <think></think> and the tool call

    trainer = SFTTrainer(
        model=model, processing_class=tokenizer, train_dataset=train_ds, eval_dataset=eval_ds,
        args=SFTConfig(
            dataset_text_field="text", max_length=args.max_seq,
            per_device_train_batch_size=args.batch, gradient_accumulation_steps=args.accum,
            num_train_epochs=args.epochs, learning_rate=args.lr, warmup_steps=10, lr_scheduler_type="linear",
            optim="adamw_8bit", weight_decay=0.01, logging_steps=10,
            eval_strategy="steps", eval_steps=50, seed=42, output_dir="out", report_to="none",
            **precision(is_bfloat16_supported())))

    # Learn only from the assistant's turns, not from the question or the tool output.
    # Earlier turns in the history have no think block, so they are context, not targets.
    trainer = train_on_responses_only(trainer, instruction_part="<|im_start|>user\n", response_part=RESPONSE_PART)
    row = trainer.train_dataset[0]   # should print only the trained replies, e.g. <tool_call>...</tool_call><|im_end|>
    print("trained text:", tokenizer.decode([t for t, l in zip(row["input_ids"], row["labels"]) if l != -100]))
    trainer.train()

    model.save_pretrained(f"{args.out}-lora")
    tokenizer.save_pretrained(f"{args.out}-lora")
    model.save_pretrained_gguf(f"{args.out}-gguf", tokenizer, quantization_method=args.quant)
    print(f"Saved {args.out}-lora/ and {args.out}-gguf/. Record the GGUF's SHA-256 before copying it.")


if __name__ == "__main__":
    main()
