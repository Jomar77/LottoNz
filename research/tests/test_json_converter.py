"""results.json must be replaced atomically, never left half-written."""

import json
from unittest.mock import patch

import pytest

from src.utils.json_converter import write_json_atomic


def test_writes_and_replaces(tmp_path):
    target = tmp_path / "results.json"
    target.write_text("[]", encoding="utf-8")
    write_json_atomic(target, [{"date": "2026-06-27", "numbers": [1, 2, 3, 4, 5, 6], "powerball": 1}])
    assert json.loads(target.read_text(encoding="utf-8"))[0]["powerball"] == 1
    assert [p.name for p in tmp_path.iterdir()] == ["results.json"]


def test_failed_write_leaves_the_old_file(tmp_path):
    target = tmp_path / "results.json"
    target.write_text('[{"old": true}]', encoding="utf-8")
    with patch("src.utils.json_converter.json.dump", side_effect=RuntimeError("disk full")):
        with pytest.raises(RuntimeError):
            write_json_atomic(target, [{"new": True}])
    assert json.loads(target.read_text(encoding="utf-8")) == [{"old": True}]
    assert [p.name for p in tmp_path.iterdir()] == ["results.json"]
