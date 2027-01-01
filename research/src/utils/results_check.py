"""Sanity checks for results.json, run in CI so a bad scrape can't reach main."""

from datetime import date


def find_problems(draws: list[dict]) -> list[str]:
    """Return a human-readable problem for each rule a draw breaks; empty means OK.

    Draws are expected newest first, one per date, with six distinct main
    numbers in 1-40 and a powerball in 1-14 (10 before the 16 Sep 2026 draw).
    """
    if not draws:
        return ["no draws"]
    problems: list[str] = []
    seen: set[str] = set()
    previous: date | None = None
    for i, draw in enumerate(draws):
        where = f"draw {i} ({draw.get('date')})"
        raw = draw.get("date")
        try:
            when = date.fromisoformat(raw)
        except (TypeError, ValueError):
            problems.append(f"{where}: bad date")
            when = None
        if raw in seen:
            problems.append(f"{where}: duplicate date")
        seen.add(raw)
        if when and previous and when >= previous:
            problems.append(f"{where}: out of order (expected newest first)")
        previous = when or previous

        numbers = draw.get("numbers") or []
        if len(numbers) != 6:
            problems.append(f"{where}: has {len(numbers)} numbers, expected 6 main numbers")
        if len(set(numbers)) != len(numbers):
            problems.append(f"{where}: repeats a main number")
        if any(not isinstance(n, int) or not 1 <= n <= 40 for n in numbers):
            problems.append(f"{where}: main number outside 1-40")
        pb = draw.get("powerball")
        if not isinstance(pb, int) or not 1 <= pb <= 14:
            problems.append(f"{where}: powerball outside 1-14")
    return problems
