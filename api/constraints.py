"""Shared lean/spread/consecutive constraint checkers.

Encodes the semantics used by both /predict/weighted and
/predict/strategies/weighted to classify and validate a set of main numbers
against the caller's lean, spread, and consecutive preferences.
"""

from __future__ import annotations

from api.schemas import LeanType, SpreadType


def classify_lean(numbers: list[int]) -> str:
    left = sum(1 for n in numbers if n <= 20)
    if left >= 4:
        return "left"
    if left <= 2:
        return "right"
    return "middle"


def check_lean(numbers: list[int], lean: LeanType) -> bool:
    left = sum(1 for n in numbers if n <= 20)
    if lean == LeanType.left:
        return left >= 4
    if lean == LeanType.right:
        return left <= 2
    return True  # middle: any balance accepted


def check_spread(numbers: list[int], spread: SpreadType) -> bool:
    s = max(numbers) - min(numbers)
    if spread == SpreadType.tight:
        return s <= 20
    if spread == SpreadType.wide:
        return s >= 20
    return True


def check_consecutive(numbers: list[int], want_consecutive: bool) -> bool:
    s = sorted(numbers)
    has = any(s[i + 1] - s[i] == 1 for i in range(len(s) - 1))
    return has if want_consecutive else not has


def constraints_met(numbers: list[int], lean: LeanType, spread: SpreadType, want_consecutive: bool) -> int:
    """How many of the three rules a set meets (0-3), to keep the closest set when none meets all."""
    return check_lean(numbers, lean) + check_spread(numbers, spread) + check_consecutive(numbers, want_consecutive)
