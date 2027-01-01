"""The generated dataset must be correct by construction and keep eval wording out of training."""

import json
from collections import Counter

import pytest

from api import build_dataset as bd
from api.services.ask_tools import TOOLS


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    out = tmp_path_factory.mktemp("ds")
    bd.build(out, {"train": 600, "eval": 100})
    read = lambda s: [json.loads(l) for l in open(out / f"{s}.jsonl", encoding="utf-8")]
    return read("train"), read("eval")


def _question(row):
    return next(m["content"] for m in row["messages"] if m["role"] == "user")


def test_row_counts_and_system_prompt(built):
    train, ev = built
    assert (len(train), len(ev)) == (600, 100)
    assert all(r["messages"][0]["role"] == "system" for r in train + ev)


def test_every_row_says_what_the_scorer_should_expect(built):
    for r in built[0] + built[1]:
        assert "tool" in r["expect"]
        if r["expect"]["tool"] is not None:
            assert r["expect"]["tool"] in TOOLS and "args" in r["expect"]


def test_tool_results_match_the_tools(built):
    for r in built[0][:200]:
        if r["expect"]["tool"] is None:
            continue
        tool_msg = next(m for m in r["messages"] if m["role"] == "tool")
        assert json.loads(tool_msg["content"]) == TOOLS[r["expect"]["tool"]](**r["expect"]["args"])


def test_refusals_call_no_tool(built):
    for r in built[0] + built[1]:
        if r["expect"]["tool"] is None:
            assert not any(m.get("tool_calls") for m in r["messages"])


def test_eval_wording_never_appears_in_training(built):
    train, ev = built
    assert not {_question(r) for r in ev} & {_question(r) for r in train}


def test_mix_roughly_matches_the_plan(built):
    kinds = Counter(r["kind"] for r in built[0])
    assert 0.30 < kinds["number"] / 600 < 0.50
    assert 0.08 < kinds["refuse"] / 600 < 0.22


def test_window_only_expected_when_the_question_says_so():
    import random
    rng = random.Random(1)
    for _ in range(300):
        r = bd.example("train", rng)
        if r["expect"]["tool"] == "number_stats" and "last come up" in _question(r):
            assert "date_from" not in r["expect"]["args"]


def test_answers_never_print_none():
    assert "None" not in bd.answer_for("number_stats", {
        "number": 5, "times_drawn": 0, "draws_in_window": 3, "expected_if_random": 0.4, "last_drawn": None})


def test_both_orders_have_several_training_wordings():
    """Fine-tune 2 read "Which 10 numbers have been rarest?" as number_stats(10): one "least" wording
    in training wasn't enough to learn that a count plus a superlative means top_numbers."""
    for order in ("most", "least"):
        assert len(bd.ASK_TOP["train"][order]) >= 4
        assert any(t.startswith("Which {k} numbers") for t in bd.ASK_TOP["train"][order])


def test_top_rows_expect_the_order_their_wording_asks_for(built):
    import re
    pattern = lambda t: re.escape(t).replace(r"\{k\}", r"\d+").replace(r"\{w\}", ".*")
    for split, rows in zip(("train", "eval"), built):
        for r in rows:
            if r["kind"] == "top":
                templates = bd.ASK_TOP[split][r["expect"]["args"]["order"]]
                assert any(re.fullmatch(pattern(t), _question(r)) for t in templates), _question(r)


def test_training_wordings_share_no_frame_with_eval_wordings():
    """Beyond exact questions: a shared opening like "Which {k} numbers have been" lets the model pass
    by template matching, not by reading the superlative."""
    first4 = lambda t: tuple(t.split()[:4])
    train = {first4(t) for ts in bd.ASK_TOP["train"].values() for t in ts}
    assert not train & {first4(t) for ts in bd.ASK_TOP["eval"].values() for t in ts}


def test_each_wording_is_filed_under_the_order_it_asks_for():
    least_words = ("least", "coldest", "fewest", "rarest")
    for split in bd.ASK_TOP:
        assert all(any(w in t for w in least_words) for t in bd.ASK_TOP[split]["least"])
        assert not any(any(w in t for w in least_words) for t in bd.ASK_TOP[split]["most"])
