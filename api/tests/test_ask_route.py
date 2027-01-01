"""GET /ask: cache, switch, slots, budgets and failure handling, with a stand-in model."""

import threading
import time

import pytest
from fastapi.testclient import TestClient

from api.routers import ask as route
from api.services import ask as ask_service


@pytest.fixture(scope="module")
def client():
    from api.main import app
    return TestClient(app)


@pytest.fixture(autouse=True)
def _fresh(monkeypatch):
    from api.limiter import limiter
    limiter.reset()
    route.reset()
    monkeypatch.setenv("ASK_ENABLED", "true")
    calls = []

    def fake_ask(q):
        calls.append(q)
        if "boom" in q:
            return ask_service.FALLBACK, None
        time.sleep(0.2)
        return f"answer to {q}", {"tool": "latest_draws", "result": {"draws": []}}

    monkeypatch.setattr(ask_service, "ask_with_data", fake_ask)
    yield calls
    route.reset()
    limiter.reset()


def test_repeat_question_is_a_cache_hit_without_a_model_call(client, _fresh):
    r1 = client.get("/ask", params={"q": "How often has 7 come up?"})
    r2 = client.get("/ask", params={"q": "  how OFTEN has 7 come up  "})
    assert (r1.status_code, r2.status_code) == (200, 200)
    assert r1.headers["X-Cache"] == "MISS" and r2.headers["X-Cache"] == "HIT"
    assert r2.json() == {**r1.json(), "cached": True}
    assert r1.json()["data"] == {"tool": "latest_draws", "result": {"draws": []}}
    assert len(_fresh) == 1
    assert "s-maxage=3600" in r2.headers["Cache-Control"]


def test_switched_off_by_default(client, monkeypatch):
    monkeypatch.delenv("ASK_ENABLED")
    r = client.get("/ask", params={"q": "latest draw?"})
    assert r.status_code == 503


def test_cached_answers_still_served_when_switched_off(client, monkeypatch):
    client.get("/ask", params={"q": "latest draw?"})
    monkeypatch.setenv("ASK_ENABLED", "false")
    assert client.get("/ask", params={"q": "latest draw?"}).json()["cached"] is True


def test_only_two_requests_reach_the_model_at_once(client):
    codes = []

    def hit(i):
        codes.append(client.get("/ask", params={"q": f"question number {i}"},
                                headers={"CF-Connecting-IP": f"203.0.113.{i}"}).status_code)

    threads = [threading.Thread(target=hit, args=(i,)) for i in range(5)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(codes) == [200, 200, 503, 503, 503]


def test_daily_budget_per_visitor(client, monkeypatch):
    monkeypatch.setattr(route, "PER_IP_MODEL_CALLS", 3)
    codes = [client.get("/ask", params={"q": f"q{i} about draws"}, headers={"CF-Connecting-IP": "203.0.113.9"}).status_code
             for i in range(5)]
    assert codes == [200, 200, 200, 429, 429]
    other = client.get("/ask", params={"q": "q9 about draws"}, headers={"CF-Connecting-IP": "203.0.113.10"})
    assert other.status_code == 200


def test_model_failure_gives_503_and_caches_nothing(client, _fresh):
    r = client.get("/ask", params={"q": "boom question"})
    assert r.status_code == 503 and r.headers["Retry-After"] == "60"
    client.get("/ask", params={"q": "boom question"})
    assert len(_fresh) == 2


@pytest.mark.parametrize("q", ["hi", "x" * 201])
def test_question_length_is_bounded(client, q):
    assert client.get("/ask", params={"q": q}).status_code == 422


def test_cache_key_changes_with_the_data_version(monkeypatch):
    import pandas as pd
    k1 = route.cache_key("latest draw")
    monkeypatch.setattr(route, "get_data", lambda: (pd.DataFrame({"x": range(5)}), []))
    assert route.cache_key("latest draw") != k1
