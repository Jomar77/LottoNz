"""train_lora picks fp16 on GPUs without bfloat16 (the free Colab/Kaggle T4)."""

import importlib.util
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "train_lora", Path(__file__).resolve().parents[2] / "training" / "train_lora.py")
train_lora = importlib.util.module_from_spec(spec)
spec.loader.exec_module(train_lora)


def test_t4_trains_in_fp16():
    assert train_lora.precision(bf16_ok=False) == {"bf16": False, "fp16": True}


def test_ampere_and_newer_train_in_bf16():
    assert train_lora.precision(bf16_ok=True) == {"bf16": True, "fp16": False}


def test_every_assistant_turn_becomes_its_own_training_conversation():
    """Serving with enable_thinking=False puts an empty <think></think> before every reply, but the
    Qwen3 template gives it only to the last assistant turn. So each turn has to be the last one
    in a conversation of its own, or the tool call is learned without the block it is served after."""
    system, user = {"role": "system", "content": "s"}, {"role": "user", "content": "How often has 7 come up?"}
    call = {"role": "assistant", "content": "", "tool_calls": [{"type": "function", "function": {"name": "number_stats", "arguments": "{\"number\": 7}"}}]}
    tool = {"role": "tool", "content": "{}"}
    answer = {"role": "assistant", "content": "7 was drawn ..."}

    assert train_lora.assistant_turns([system, user, call, tool, answer]) == [
        [system, user, call], [system, user, call, tool, answer]]


def test_only_the_turn_after_the_empty_think_block_is_trained():
    assert train_lora.RESPONSE_PART == "<|im_start|>assistant\n<think>\n\n</think>\n\n"
