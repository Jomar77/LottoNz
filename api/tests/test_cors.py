"""TDD tests for CORS restriction — must fail before implementation."""

import pytest
from fastapi.testclient import TestClient


@pytest.fixture(scope="module")
def client():
    from api.main import app
    return TestClient(app)


def test_allowed_origin_gets_header(client):
    r = client.get("/health", headers={"Origin": "http://localhost:5173"})
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_disallowed_origin_no_header(client):
    r = client.get("/health", headers={"Origin": "https://evil.com"})
    assert "access-control-allow-origin" not in r.headers


def test_preflight_returns_200(client):
    r = client.options(
        "/predict/weighted",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert r.status_code == 200
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "GET" in r.headers.get("access-control-allow-methods", "")


def test_preflight_disallowed_method_not_permitted(client):
    r = client.options(
        "/predict/weighted",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "POST",
        },
    )
    allowed = r.headers.get("access-control-allow-methods", "")
    assert "POST" not in allowed


def test_disallowed_origin_no_header_on_rate_limited_style_error(client):
    """Even non-2xx responses that traverse the app must still carry CORS
    headers for the browser to read them — verified here via a 404."""
    r = client.get("/does-not-exist", headers={"Origin": "http://localhost:5173"})
    assert r.status_code == 404
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"
