"""ask_tools must return counts that match the draw data exactly."""

import pandas as pd
import pytest

from api.deps import get_data
from api.services import ask_tools as t


@pytest.fixture(scope="module")
def df():
    frame, _ = get_data()
    return frame


def _count(df, n):
    return sum(n in nums for nums in df["numbers"])


def test_number_stats_matches_a_direct_count(df):
    r = t.number_stats(7)
    assert r["times_drawn"] == _count(df, 7)
    assert r["draws_in_window"] == len(df)
    assert r["expected_if_random"] == round(len(df) * 6 / 40, 1)


def test_number_stats_date_window(df):
    since = df[df["date"] >= pd.Timestamp("2020-01-01")]
    r = t.number_stats(7, date_from="2020-01-01")
    assert r["draws_in_window"] == len(since)
    assert r["times_drawn"] == _count(since, 7)
    assert r["window"][0] >= "2020-01-01"


@pytest.mark.parametrize("n", [0, 41, -3])
def test_number_stats_rejects_out_of_range(n):
    assert "error" in t.number_stats(n)


def test_top_numbers_most_and_least(df):
    counts = {n: _count(df, n) for n in range(1, 41)}
    most = t.top_numbers(5, "most")["numbers"]
    least = t.top_numbers(5, "least")["numbers"]
    assert [x["times_drawn"] for x in most] == sorted(counts.values(), reverse=True)[:5]
    assert [x["times_drawn"] for x in least] == sorted(counts.values())[:5]


def test_top_numbers_clamps_n():
    assert len(t.top_numbers(500)["numbers"]) == 40
    assert len(t.top_numbers(0)["numbers"]) == 1


def test_combo_lookup_finds_a_real_draw(df):
    last = df.iloc[-1]
    r = t.combo_lookup(list(reversed(last["numbers"])))
    assert r["ever_drawn"] is True
    assert last["date"].date().isoformat() in r["dates"]


def test_combo_lookup_validates_input():
    assert "error" in t.combo_lookup([1, 2, 3])
    assert "error" in t.combo_lookup([1, 2, 3, 4, 5, 41])
    assert "error" in t.combo_lookup([1, 1, 2, 3, 4, 5])


def test_latest_draws_newest_first(df):
    r = t.latest_draws(3)["draws"]
    assert len(r) == 3
    assert r[0]["date"] == df["date"].max().date().isoformat()
    assert r[0]["date"] > r[1]["date"] > r[2]["date"]


def test_every_tool_has_a_schema():
    names = {s["function"]["name"] for s in t.TOOL_SCHEMAS}
    assert names == set(t.TOOLS)
