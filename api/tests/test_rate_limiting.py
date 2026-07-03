"""TDD tests for per-IP rate limiting on prediction endpoints — must fail
before implementation."""

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    from api.main import app
    return TestClient(app)


@pytest.fixture(autouse=True)
def _reset_limiter():
    """slowapi's default MemoryStorage is process-global; without a reset
    between tests, counters leak across test functions and produce flaky
    429s in whichever test happens to run after the limit is already hit."""
    from api.limiter import limiter
    limiter.reset()
    yield
    limiter.reset()


def test_under_limit_succeeds(client):
    for _ in range(30):
        r = client.get("/predict/weighted")
        assert r.status_code == 200


def test_over_limit_returns_429(client):
    for _ in range(30):
        r = client.get("/predict/weighted")
        assert r.status_code == 200
    r = client.get("/predict/weighted")
    assert r.status_code == 429
    assert "Retry-After" in r.headers


def test_over_limit_429_still_has_cors_header(client):
    for _ in range(30):
        client.get("/predict/weighted", headers={"Origin": "http://localhost:5173"})
    r = client.get("/predict/weighted", headers={"Origin": "http://localhost:5173"})
    assert r.status_code == 429
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_strategies_endpoint_is_also_rate_limited(client):
    for _ in range(30):
        r = client.get("/predict/strategies")
        assert r.status_code == 200
    r = client.get("/predict/strategies")
    assert r.status_code == 429


def test_strategies_weighted_endpoint_is_also_rate_limited(client):
    for _ in range(30):
        r = client.get("/predict/strategies/weighted")
        assert r.status_code == 200
    r = client.get("/predict/strategies/weighted")
    assert r.status_code == 429
    assert "Retry-After" in r.headers


def test_health_not_rate_limited(client):
    for _ in range(35):
        r = client.get("/health")
        assert r.status_code == 200
