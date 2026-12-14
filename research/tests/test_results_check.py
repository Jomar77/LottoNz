"""Checks that results.json is well formed (issue #55)."""

from pathlib import Path

import json

from src.utils.results_check import find_problems

RESULTS = Path(__file__).resolve().parents[2] / "Frontend" / "public" / "results.json"

GOOD = [
    {"date": "2026-06-27", "numbers": [2, 7, 21, 24, 29, 37], "powerball": 10},
    {"date": "2026-06-24", "numbers": [1, 5, 9, 12, 30, 40], "powerball": 1},
]


def _with(index, **changes):
    draws = [dict(d) for d in GOOD]
    draws[index].update(changes)
    return draws


def test_committed_results_json_has_no_problems():
    draws = json.loads(RESULTS.read_text(encoding="utf-8"))
    assert find_problems(draws) == []


def test_good_draws_pass():
    assert find_problems(GOOD) == []


def test_duplicate_date_is_flagged():
    assert any("duplicate date" in p for p in find_problems(_with(1, date="2026-06-27")))


def test_dates_out_of_order_are_flagged():
    assert any("out of order" in p for p in find_problems(list(reversed(GOOD))))


def test_unparseable_date_is_flagged():
    assert any("bad date" in p for p in find_problems(_with(0, date="27/06/2026")))


def test_main_number_out_of_range_is_flagged():
    assert any("main number" in p for p in find_problems(_with(0, numbers=[0, 7, 21, 24, 29, 37])))
    assert any("main number" in p for p in find_problems(_with(0, numbers=[2, 7, 21, 24, 29, 41])))


def test_powerball_out_of_range_is_flagged():
    assert any("powerball" in p for p in find_problems(_with(0, powerball=11)))
    assert any("powerball" in p for p in find_problems(_with(0, powerball=0)))


def test_wrong_count_of_main_numbers_is_flagged():
    assert any("6 main numbers" in p for p in find_problems(_with(0, numbers=[2, 7, 21, 24, 29])))


def test_repeated_main_number_is_flagged():
    assert any("repeats" in p for p in find_problems(_with(0, numbers=[2, 2, 21, 24, 29, 37])))


def test_empty_file_is_flagged():
    assert find_problems([]) == ["no draws"]
