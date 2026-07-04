"""TDD tests for baseline security response headers — must fail before implementation."""

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    from api.main import app
    return TestClient(app)


def test_health_response_has_nosniff_header(client):
    r = client.get("/health")
    assert r.headers.get("x-content-type-options") == "nosniff"


def test_health_response_has_referrer_policy_header(client):
    r = client.get("/health")
    assert r.headers.get("referrer-policy") == "strict-origin-when-cross-origin"


def test_health_response_has_hsts_header(client):
    r = client.get("/health")
    assert "max-age=" in r.headers.get("strict-transport-security", "")


def test_404_response_still_has_security_headers(client):
    """Security headers must apply to every response, not just 2xx routes."""
    r = client.get("/does-not-exist")
    assert r.status_code == 404
    assert r.headers.get("x-content-type-options") == "nosniff"


def test_422_response_still_has_security_headers(client):
    """A validation error (count=0 is out of range) must still carry the
    baseline security headers, not just successful/404 responses."""
    r = client.get("/predict/weighted?count=0")
    assert r.status_code == 422
    assert r.headers.get("x-content-type-options") == "nosniff"
    assert r.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "max-age=" in r.headers.get("strict-transport-security", "")


def test_429_response_still_has_security_headers(client):
    """A rate-limited response must still carry the baseline security
    headers — mirrors the pattern in test_rate_limiting.py, which resets
    slowapi's process-global MemoryStorage before/after to avoid leaking
    counters into other test functions."""
    from api.limiter import limiter

    limiter.reset()
    try:
        for _ in range(30):
            r = client.get("/predict/weighted")
            assert r.status_code == 200
        r = client.get("/predict/weighted")
        assert r.status_code == 429
        assert r.headers.get("x-content-type-options") == "nosniff"
        assert r.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
        assert "max-age=" in r.headers.get("strict-transport-security", "")
    finally:
        limiter.reset()
