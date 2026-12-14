"""The limiter must key on Cloudflare's CF-Connecting-IP, which Cloudflare
sets itself, and never on a header the caller controls."""

import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request


@pytest.fixture(scope="module")
def client():
    from api.main import app
    return TestClient(app)


@pytest.fixture(autouse=True)
def _reset_limiter():
    from api.limiter import limiter
    limiter.reset()
    yield
    limiter.reset()


def _request(headers: dict[str, str], host: str = "10.0.0.9") -> Request:
    scope = {
        "type": "http",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": (host, 1234),
    }
    return Request(scope)


def test_client_ip_prefers_cf_connecting_ip():
    from api.limiter import client_ip
    req = _request({"CF-Connecting-IP": "203.0.113.7", "X-Forwarded-For": "1.2.3.4"})
    assert client_ip(req) == "203.0.113.7"


def test_client_ip_falls_back_to_socket_address():
    from api.limiter import client_ip
    assert client_ip(_request({})) == "10.0.0.9"


def test_new_forwarded_for_each_request_does_not_reset_the_limit(client):
    headers = {"CF-Connecting-IP": "203.0.113.7"}
    for i in range(30):
        r = client.get("/predict/weighted", headers={**headers, "X-Forwarded-For": f"198.51.100.{i}"})
        assert r.status_code == 200
    r = client.get("/predict/weighted", headers={**headers, "X-Forwarded-For": "198.51.100.250"})
    assert r.status_code == 429


def test_each_visitor_gets_its_own_limit(client):
    for _ in range(30):
        assert client.get("/predict/weighted", headers={"CF-Connecting-IP": "203.0.113.7"}).status_code == 200
    assert client.get("/predict/weighted", headers={"CF-Connecting-IP": "203.0.113.7"}).status_code == 429
    assert client.get("/predict/weighted", headers={"CF-Connecting-IP": "203.0.113.8"}).status_code == 200
