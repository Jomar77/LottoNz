"""Warming fills the /ask cache once per question and never caches failures."""

from datetime import datetime

from api import warm_cache
from api.routers import ask as route
from api.services import ask as ask_service


def setup_function():
    route.reset()


def test_warm_once_answers_then_skips_cached():
    asked = []
    fn = lambda q: asked.append(q) or (f"a:{q}", None)
    first = warm_cache.warm_once(["latest draw?", "top 5?"], fn)
    second = warm_cache.warm_once(["latest draw?", "top 5?"], fn)
    assert first["answered"] == 2 and second["already_cached"] == 2
    assert asked == ["latest draw?", "top 5?"]
    assert route.answers[route.cache_key("Latest draw")] == ("a:latest draw?", None)


def test_failures_are_not_cached():
    out = warm_cache.warm_once(["latest draw?"], lambda q: (ask_service.FALLBACK, None))
    assert out["failed"] == 1 and not route.answers


def test_slot_is_released_even_if_the_model_raises():
    def boom(q):
        raise RuntimeError("down")
    try:
        warm_cache.warm_once(["latest draw?"], boom)
    except RuntimeError:
        pass
    assert route.slots.acquire(blocking=False) and route.slots.acquire(blocking=False)
    route.slots.release()
    route.slots.release()


def test_common_questions_cover_every_number():
    qs = warm_cache.common_questions()
    assert all(any(f" {n} " in q for q in qs) for n in range(1, 41))


def test_quiet_hours():
    assert warm_cache.in_quiet_hours(datetime(2026, 1, 1, 3), "1-6")
    assert not warm_cache.in_quiet_hours(datetime(2026, 1, 1, 20), "1-6")


def test_switched_off_by_env(monkeypatch):
    monkeypatch.setenv("ASK_WARM", "false")
    assert warm_cache.start() is None
