"""How old the loaded draw data is, for /health and uptime monitoring."""

from datetime import date, datetime, timezone

# MyLotto publishes the draw spreadsheet once a month, in the first week, so a
# healthy file can be about five weeks behind. 40 days still catches a missed month.
STALE_AFTER_DAYS = 40


def data_freshness(draws: list[dict], today: date | None = None) -> dict:
    """Return latest_draw (ISO date), data_age_days and stale for the given draws.

    ``today`` defaults to the UTC date. NZ runs ahead of UTC, so the age can read
    one day low for a few hours a day; the margin absorbs that.
    """
    if not draws:
        return {"latest_draw": None, "data_age_days": None, "stale": True}
    today = today or datetime.now(timezone.utc).date()
    latest = max(date.fromisoformat(d["date"]) for d in draws)
    age = (today - latest).days
    return {"latest_draw": latest.isoformat(), "data_age_days": age, "stale": age > STALE_AFTER_DAYS}
