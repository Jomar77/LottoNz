"""The null experiment must never let a strategy see the draw it is scored on."""

import json
import random
from pathlib import Path

from scripts import null_experiment as ne

RESULTS = Path(__file__).resolve().parents[2] / "Frontend" / "public" / "results.json"


def _fake_draws(n=200, seed=3):
    rng = random.Random(seed)
    return [{"date": f"2000-01-{i:04d}", "numbers": rng.sample(range(1, 41), 6)} for i in range(n)]


def test_strategies_only_see_earlier_draws(monkeypatch):
    draws = _fake_draws()
    seen_lengths = []
    real = ne.strategies

    def spying(rng):
        s = real(rng)
        return {name: (lambda f: lambda hist: (seen_lengths.append(len(hist)), f(hist))[1])(f) for name, f in s.items()}

    monkeypatch.setattr(ne, "strategies", spying)
    ne.backtest(draws, test=50)
    per_strategy = seen_lengths[:50]
    assert per_strategy == list(range(150, 200))


def test_hot_and_cold_pick_six_distinct_numbers():
    hist = [set(d["numbers"]) for d in _fake_draws(40)]
    for name, f in ne.strategies(random.Random(0)).items():
        picks = f(hist)
        assert len(picks) == 6 and all(1 <= n <= 40 for n in picks), name


def test_real_data_lands_near_chance():
    draws = json.load(open(RESULTS, encoding="utf-8"))
    for name, r in ne.backtest(draws, test=500).items():
        assert abs(r["mean_matches"] - ne.CHANCE) < 0.15, (name, r)
