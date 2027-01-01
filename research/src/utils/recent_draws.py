"""Draws newer than MyLotto's spreadsheet, which is only updated once a month.

They come from the JSON API behind https://mylotto.co.nz/results, which has each
draw once its result is confirmed. The spreadsheet stays the source for history.
"""

import json
import urllib.request
from pathlib import Path

from src.utils.json_converter import write_json_atomic
from src.utils.results_check import find_problems

RESULTS_API = "https://pathway.mylotto.co.nz/api/results/v1/results/lotto"


def get_result(number: int | None = None) -> dict:
    """Return the API's reply for one draw number, or for the latest draw."""
    url = RESULTS_API if number is None else f"{RESULTS_API}/{number}"
    with urllib.request.urlopen(url, timeout=30) as reply:
        return json.load(reply)


def _to_draw(result: dict) -> dict:
    return {
        "date": result["lotto"]["drawDate"],
        "numbers": sorted(int(n) for n in result["lotto"]["lottoWinningNumbers"]["numbers"]),
        "powerball": int(result["powerBall"]["powerballWinningNumber"]),
    }


def add_recent_draws(results_path: Path, get=get_result) -> int:
    """Add every draw newer than results.json's newest, and return how many.

    All or nothing: any failed or invalid draw raises and leaves the file alone,
    because later runs only look past the newest draw and would never fill a gap.
    """
    known = json.loads(results_path.read_text(encoding="utf-8"))
    new: list[dict] = []
    result = get()
    while (draw := _to_draw(result))["date"] > known[0]["date"]:
        new.append(draw)
        result = get(result["lotto"]["drawNumber"] - 1)
    if not new:
        return 0
    draws = new + known
    if problems := find_problems(draws):
        raise ValueError("; ".join(problems))
    write_json_atomic(results_path, draws)
    return len(new)
