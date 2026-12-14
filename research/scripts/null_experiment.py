"""Walk-forward null experiment: can 'hot', 'cold' or 'overall-frequency'
picks beat a random quick pick over the most recent draws?

Usage: python scripts/null_experiment.py ../Frontend/public/results.json [TEST_DRAWS]

Each strategy sees only draws before the one it is scored on. With 6 picks
from 40 numbers and 6 drawn, chance gives 6 * 6 / 40 = 0.90 matching numbers
per ticket. If every strategy lands near 0.90, past frequency carries no
signal for the next draw.
"""

import json
import random
import sys
from collections.abc import Callable, Sequence

MAX_BALL, PICKS = 40, 6
CHANCE = PICKS * PICKS / MAX_BALL


def counts(history: Sequence[set[int]]) -> dict[int, int]:
    c = {n: 0 for n in range(1, MAX_BALL + 1)}
    for s in history:
        for n in s:
            c[n] += 1
    return c


def _ranked(history, coldest: bool) -> set[int]:
    order = sorted(counts(history).items(), key=lambda kv: ((kv[1] if coldest else -kv[1]), kv[0]))
    return {n for n, _ in order[:PICKS]}


def strategies(rng: random.Random) -> dict[str, Callable[[Sequence[set[int]]], set[int]]]:
    return {
        "random": lambda hist: set(rng.sample(range(1, MAX_BALL + 1), PICKS)),
        "hot_last_30": lambda hist: _ranked(hist[-30:], coldest=False),
        "cold_last_30": lambda hist: _ranked(hist[-30:], coldest=True),
        "most_frequent_ever": lambda hist: _ranked(hist, coldest=False),
    }


def backtest(draws: list[dict], test: int = 500, seed: int = 0) -> dict[str, dict]:
    """Score each strategy on the last `test` draws, seeing only earlier ones."""
    ordered = sorted(draws, key=lambda d: d["date"])
    nums = [set(d["numbers"]) for d in ordered]
    test = min(test, len(nums) - 1)
    out = {}
    for name, pick in strategies(random.Random(seed)).items():
        hits = [len(pick(nums[:i]) & nums[i]) for i in range(len(nums) - test, len(nums))]
        out[name] = {"mean_matches": sum(hits) / test, "three_plus": sum(h >= 3 for h in hits), "tickets": test}
    return out


def main(argv: list[str]) -> None:
    draws = json.load(open(argv[1], encoding="utf-8"))
    test = int(argv[2]) if len(argv) > 2 else 500
    print(f"expected matches by pure chance: {CHANCE:.2f} per ticket")
    for name, r in backtest(draws, test).items():
        print(f"{name:20s} mean matches {r['mean_matches']:.2f}   tickets with 3+ matches {r['three_plus']}/{r['tickets']}")


if __name__ == "__main__":
    main(sys.argv)
