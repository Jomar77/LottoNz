"""How old the loaded draw data is, for /health and uptime monitoring."""

from datetime import date, datetime, timezone

# Draws are on Wednesdays and Saturdays, and the daily refresh loads each one
# within a day (#171). The longest healthy age is 5 days: a Saturday draw, until
# Thursday's refresh loads Wednesday's. Same limit as Frontend/src/utils.ts.
STALE_AFTER_DAYS = 5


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
