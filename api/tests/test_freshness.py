"""Data age on /health (issue #56)."""

from datetime import date

from fastapi.testclient import TestClient

from api.services.freshness import STALE_AFTER_DAYS, data_freshness

DRAWS = [{"date": "2026-06-27"}, {"date": "2026-06-24"}]


def test_fresh_on_draw_day():
    f = data_freshness(DRAWS, today=date(2026, 6, 27))
    assert f == {"latest_draw": "2026-06-27", "data_age_days": 0, "stale": False}


def test_not_stale_at_exactly_the_limit():
    f = data_freshness(DRAWS, today=date(2026, 8, 6))
    assert f["data_age_days"] == STALE_AFTER_DAYS == 40
    assert f["stale"] is False


def test_stale_one_day_past_the_limit():
    f = data_freshness(DRAWS, today=date(2026, 8, 7))
    assert f["data_age_days"] == 41
    assert f["stale"] is True


def test_uses_newest_draw_whatever_the_order():
    f = data_freshness(list(reversed(DRAWS)), today=date(2026, 6, 28))
    assert f["latest_draw"] == "2026-06-27"


def test_no_draws_is_stale():
    assert data_freshness([], today=date(2026, 6, 27)) == {
        "latest_draw": None, "data_age_days": None, "stale": True}


def test_health_reports_freshness_and_stays_200():
    from api.main import app
    r = TestClient(app).get("/health")
    assert r.status_code == 200
    body = r.json()
    assert set(body) >= {"latest_draw", "data_age_days", "stale"}
    assert isinstance(body["stale"], bool)
