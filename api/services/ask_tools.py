"""Tools the LottoNz assistant may call. Every number comes from here, never from the model."""

import pandas as pd

from api.deps import get_data

MAX_BALL, MAX_PB = 40, 14  # 14 Powerballs since the 16 Sep 2026 draw


def _window(date_from: str | None, date_to: str | None) -> pd.DataFrame:
    df, _ = get_data()
    if date_from:
        df = df[df["date"] >= pd.Timestamp(date_from)]
    if date_to:
        df = df[df["date"] <= pd.Timestamp(date_to)]
    return df


def number_stats(number: int, date_from: str | None = None, date_to: str | None = None) -> dict:
    if not 1 <= number <= MAX_BALL:
        return {"error": f"Main numbers run 1 to {MAX_BALL}."}
    df = _window(date_from, date_to)
    hits = df[df["numbers"].apply(lambda nums: number in nums)]
    draws = len(df)
    return {
        "number": number,
        "draws_in_window": draws,
        "times_drawn": len(hits),
        "expected_if_random": round(draws * 6 / MAX_BALL, 1),
        "last_drawn": hits["date"].max().date().isoformat() if len(hits) else None,
        "draws_since_last": int((df["date"] > hits["date"].max()).sum()) if len(hits) else None,
        "window": [df["date"].min().date().isoformat(), df["date"].max().date().isoformat()],
    }


def top_numbers(n: int = 6, order: str = "most", date_from: str | None = None, date_to: str | None = None) -> dict:
    df = _window(date_from, date_to)
    counts = pd.Series([x for nums in df["numbers"] for x in nums]).value_counts()
    counts = counts.reindex(range(1, MAX_BALL + 1), fill_value=0)
    ranked = counts.sort_values(ascending=(order == "least")).head(max(1, min(n, 40)))
    return {"order": order, "draws_in_window": len(df), "numbers": [{"number": int(k), "times_drawn": int(v)} for k, v in ranked.items()]}


def combo_lookup(numbers: list[int]) -> dict:
    wanted = sorted(set(numbers))
    if len(wanted) != 6 or not all(1 <= x <= MAX_BALL for x in wanted):
        return {"error": "Give six different numbers from 1 to 40."}
    df, _ = get_data()
    match = df[df["numbers"].apply(lambda nums: sorted(nums) == wanted)]
    return {"numbers": wanted, "ever_drawn": bool(len(match)), "dates": [d.date().isoformat() for d in match["date"]]}


def latest_draws(n: int = 1) -> dict:
    df, _ = get_data()
    tail = df.tail(max(1, min(n, 10))).iloc[::-1]
    return {"draws": [{"date": r.date.date().isoformat(), "numbers": r.numbers, "powerball": int(r.powerball)} for r in tail.itertuples()]}


TOOLS = {f.__name__: f for f in (number_stats, top_numbers, combo_lookup, latest_draws)}

TOOL_SCHEMAS = [
    {"type": "function", "function": {"name": "number_stats", "description": "How often one main number (1-40) was drawn, when it was last drawn, and the count expected by chance.",
     "parameters": {"type": "object", "properties": {"number": {"type": "integer"}, "date_from": {"type": "string", "description": "YYYY-MM-DD"}, "date_to": {"type": "string", "description": "YYYY-MM-DD"}}, "required": ["number"]}}},
    {"type": "function", "function": {"name": "top_numbers", "description": "Main numbers ranked by how often they were drawn in a date window.",
     "parameters": {"type": "object", "properties": {"n": {"type": "integer"}, "order": {"type": "string", "enum": ["most", "least"]}, "date_from": {"type": "string"}, "date_to": {"type": "string"}}}}},
    {"type": "function", "function": {"name": "combo_lookup", "description": "Whether an exact set of six main numbers has ever been drawn.",
     "parameters": {"type": "object", "properties": {"numbers": {"type": "array", "items": {"type": "integer"}}}, "required": ["numbers"]}}},
    {"type": "function", "function": {"name": "latest_draws", "description": "The most recent draws in the data, newest first.",
     "parameters": {"type": "object", "properties": {"n": {"type": "integer"}}}}},
]
