"""#58: replacing the mounted results.json changes /health's latest_draw with no restart."""
import json
import os
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import api.deps as deps
from api.config import BAKED_RESULTS_JSON as BAKED


@pytest.fixture
def mounted(tmp_path, monkeypatch):
    path = tmp_path / "results.json"
    shutil.copy(BAKED, path)
    monkeypatch.setattr(deps, "RESULTS_JSON", path)
    monkeypatch.setattr(deps, "_cache", deps._DataCache())
    return path


def _bump(path: Path, seconds: int) -> None:
    st = path.stat()
    os.utime(path, ns=(st.st_atime_ns, st.st_mtime_ns + seconds * 1_000_000_000))


def _add_draw(path: Path, date: str) -> None:
    draws = json.loads(path.read_text(encoding="utf-8"))
    draws.insert(0, {**draws[0], "date": date})
    tmp = path.with_name(".results.json.tmp")
    tmp.write_text(json.dumps(draws), encoding="utf-8")
    os.replace(tmp, path)
    _bump(path, 2)


def test_health_picks_up_a_replaced_file(mounted):
    from api.main import app

    client = TestClient(app)
    before = client.get("/health").json()["latest_draw"]
    _add_draw(mounted, "2099-01-03")
    assert before != "2099-01-03"
    assert client.get("/health").json()["latest_draw"] == "2099-01-03"


def test_a_file_replaced_while_loading_is_read_again(mounted, monkeypatch):
    # The mtime must be taken before the read, or a write during the read is missed for good.
    real_load = deps.load_draws
    replaced = []

    def load_then_replace(path):
        draws = real_load(path)
        if not replaced:
            replaced.append(True)
            _add_draw(mounted, "2099-02-07")
        return draws

    monkeypatch.setattr(deps, "load_draws", load_then_replace)
    _, first = deps.get_data()
    assert first[0]["date"] != "2099-02-07"
    _, second = deps.get_data()
    assert second[0]["date"] == "2099-02-07"


def test_a_corrupt_file_keeps_serving_the_last_good_draws(mounted):
    _, good = deps.get_data()
    mounted.write_text("[{ half written", encoding="utf-8")
    _bump(mounted, 4)
    _, after = deps.get_data()
    assert after == good


def test_a_missing_mounted_file_falls_back_to_the_baked_in_copy(tmp_path, monkeypatch):
    monkeypatch.setattr(deps, "RESULTS_JSON", tmp_path / "not-mounted.json")
    monkeypatch.setattr(deps, "_cache", deps._DataCache())
    _, draws = deps.get_data()
    assert draws == json.loads(BAKED.read_text(encoding="utf-8"))


def test_a_good_file_after_a_bad_one_is_picked_up(mounted, monkeypatch):
    # A writer that finishes between the failed read and the bookkeeping must not be missed.
    deps.get_data()
    good = mounted.read_text(encoding="utf-8")
    mounted.write_text("[{ half written", encoding="utf-8")
    _bump(mounted, 4)
    real_load = deps.load_draws

    def fail_then_finish(path):
        try:
            return real_load(path)
        finally:
            draws = json.loads(good)
            draws.insert(0, {**draws[0], "date": "2099-03-07"})
            mounted.write_text(json.dumps(draws), encoding="utf-8")
            _bump(mounted, 8)

    monkeypatch.setattr(deps, "load_draws", fail_then_finish)
    deps.get_data()
    monkeypatch.setattr(deps, "load_draws", real_load)
    _, draws = deps.get_data()
    assert draws[0]["date"] == "2099-03-07"


def test_valid_json_of_the_wrong_shape_falls_back_at_startup(mounted):
    mounted.write_text(json.dumps([{"date": "2099-01-01", "numbers": None, "powerball": 1}]), encoding="utf-8")
    _, draws = deps.get_data()
    assert draws == json.loads(BAKED.read_text(encoding="utf-8"))


def test_a_file_that_stays_missing_is_not_reread_every_request(tmp_path, monkeypatch):
    monkeypatch.setattr(deps, "RESULTS_JSON", tmp_path / "not-mounted.json")
    monkeypatch.setattr(deps, "_cache", deps._DataCache())
    calls = []
    real_load = deps.load_draws
    monkeypatch.setattr(deps, "load_draws", lambda p: calls.append(p) or real_load(p))
    for _ in range(3):
        deps.get_data()
    assert len(calls) == 2  # the missing file once, then the baked-in copy once


def test_a_rename_over_with_the_same_mtime_is_still_picked_up(mounted):
    deps.get_data()
    draws = json.loads(mounted.read_text(encoding="utf-8"))
    draws.insert(0, {**draws[0], "date": "2099-04-04"})
    st = mounted.stat()
    tmp = mounted.with_name(".results.json.tmp")
    tmp.write_text(json.dumps(draws), encoding="utf-8")
    os.utime(tmp, ns=(st.st_atime_ns, st.st_mtime_ns))  # as cp -p or rsync -t would
    os.replace(tmp, mounted)
    assert deps.get_data()[1][0]["date"] == "2099-04-04"
