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
