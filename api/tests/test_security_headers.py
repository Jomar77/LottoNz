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
