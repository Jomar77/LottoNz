"""TDD tests for GET /health — must fail before implementation."""

import re

import pytest
from fastapi.testclient import TestClient

SEMVER_RE = re.compile(r"^\d+\.\d+\.\d+$")


@pytest.fixture(scope="module")
def client():
    from api.main import app
    return TestClient(app)


def test_health_returns_ok(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


def test_health_includes_version(client):
    r = client.get("/health")
    version = r.json()["version"]
    assert SEMVER_RE.match(version), f"version {version!r} is not semver"


def test_health_version_matches_app_version(client):
    from api.__version__ import __version__
    r = client.get("/health")
    assert r.json()["version"] == __version__


def test_health_still_reports_draws_loaded(client):
    r = client.get("/health")
    assert r.json()["draws_loaded"] > 0
