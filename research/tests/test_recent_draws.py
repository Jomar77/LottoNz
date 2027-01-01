"""Draws newer than MyLotto's monthly spreadsheet come from its results API (#154)."""
import json
import sys
from pathlib import Path
from unittest.mock import MagicMock, patch

import pandas as pd
import pytest

OLD = [
    {"date": "2026-12-02", "numbers": [2, 5, 29, 30, 38, 40], "powerball": 2},
    {"date": "2026-11-28", "numbers": [1, 3, 6, 7, 27, 40], "powerball": 4},
]
# The fields we read, as the API returned them on 1 January 2027.
API = {
    2645: ("2026-12-09", ["07", "08", "10", "28", "29", "32"], "10"),
    2644: ("2026-12-05", ["09", "29", "30", "32", "34", "40"], "08"),
    2643: ("2026-12-02", ["02", "05", "29", "30", "38", "40"], "02"),
}
NEW = [
    {"date": "2026-12-09", "numbers": [7, 8, 10, 28, 29, 32], "powerball": 10},
    {"date": "2026-12-05", "numbers": [9, 29, 30, 32, 34, 40], "powerball": 8},
]


def fake_get(number=None):
    number = number or max(API)
    day, numbers, powerball = API[number]
    return {
        "lotto": {"drawNumber": number, "drawDate": day, "lottoWinningNumbers": {"numbers": numbers, "bonusBalls": "07"}},
        "powerBall": {"powerballWinningNumber": powerball},
    }


@pytest.fixture()
def results(tmp_path: Path) -> Path:
    path = tmp_path / "results.json"
    path.write_text(json.dumps(OLD), encoding="utf-8")
    return path


def test_adds_every_missing_draw_newest_first(results):
    from src.utils.recent_draws import add_recent_draws

    assert add_recent_draws(results, get=fake_get) == 2
    assert json.loads(results.read_text()) == NEW + OLD


def test_no_new_draws_leaves_the_file_alone(results):
    from src.utils.recent_draws import add_recent_draws

    results.write_text(json.dumps(NEW + OLD), encoding="utf-8")
    before = results.read_bytes()
    assert add_recent_draws(results, get=fake_get) == 0
    assert results.read_bytes() == before


def test_one_failed_draw_adds_nothing(results):
    """Keeping only the newer draws would leave a gap that later runs never look back for."""
    from src.utils.recent_draws import add_recent_draws

    def flaky(number=None):
        if number == 2644:
            raise OSError("timed out")
        return fake_get(number)

    before = results.read_bytes()
    with pytest.raises(OSError):
        add_recent_draws(results, get=flaky)
    assert results.read_bytes() == before


def test_bad_numbers_add_nothing(results):
    from src.utils.recent_draws import add_recent_draws

    def bad(number=None):
        draw = fake_get(number)
        draw["lotto"]["lottoWinningNumbers"]["numbers"] = ["09", "09", "30", "32", "34", "41"]
        return draw

    before = results.read_bytes()
    with pytest.raises(ValueError, match="outside 1-40"):
        add_recent_draws(results, get=bad)
    assert results.read_bytes() == before


def test_spreadsheet_refresh_keeps_draws_newer_than_the_spreadsheet(tmp_path, monkeypatch):
    from src.utils import json_converter

    excel, out = tmp_path / "december.xlsx", tmp_path / "results.json"
    out.write_text(json.dumps(NEW + OLD), encoding="utf-8")
    rows = [{"Date": d["date"], **{str(i): n for i, n in enumerate(d["numbers"], 1)}, "Powerball Number": d["powerball"]}
            for d in OLD]
    pd.DataFrame(rows).to_excel(excel, sheet_name="Lotto Powerball", index=False)
    monkeypatch.setattr(json_converter, "_find_excel_file", lambda: excel)
    monkeypatch.setattr(json_converter, "_resolve_results_output", lambda: out)

    json_converter.excel_to_json()

    assert json.loads(out.read_text()) == NEW + OLD


@pytest.fixture()
def scraper(tmp_path, monkeypatch):
    scraper_dir = str(Path(__file__).resolve().parents[1] / "src" / "scrapers")
    if scraper_dir not in sys.path:
        sys.path.insert(0, scraper_dir)
    import mylotto_scraper

    monkeypatch.setattr(mylotto_scraper, "REPO_DIR", tmp_path)
    monkeypatch.setattr(mylotto_scraper, "OUTPUT_FILES", ["results.json"])
    monkeypatch.setattr(mylotto_scraper, "GIT_COMMIT_DELAY", 0)
    (tmp_path / "results.json").write_text("old")
    s = mylotto_scraper.MyLottoScraper.__new__(mylotto_scraper.MyLottoScraper)
    s.driver = None
    s.git_commit_and_push = MagicMock(return_value=True)
    s.undo_failed_refresh = MagicMock()
    return s


@pytest.mark.parametrize("spreadsheet_ok", [True, False])
def test_daily_run_commits_recent_draws_without_a_new_spreadsheet(scraper, tmp_path, spreadsheet_ok):
    """An unchanged, or unreachable, spreadsheet must not hold back last night's draw."""
    scraper.refresh_from_spreadsheet = lambda: spreadsheet_ok

    def refresh(cmd, **kwargs):
        assert cmd[-1] == "--recent"
        (tmp_path / "results.json").write_text("new")
        return MagicMock(returncode=0, stdout="", stderr="")

    with patch("subprocess.run", side_effect=refresh):
        assert scraper.scrape() is spreadsheet_ok
    scraper.git_commit_and_push.assert_called_once()
    scraper.undo_failed_refresh.assert_not_called()


def test_half_finished_recent_refresh_is_undone(scraper, tmp_path):
    scraper.refresh_from_spreadsheet = lambda: True
    scraper.undo_failed_refresh.side_effect = lambda: (tmp_path / "results.json").write_text("old")

    def refresh(cmd, **kwargs):
        (tmp_path / "results.json").write_text("new, but predictions failed")
        return MagicMock(returncode=1, stdout="", stderr="boom")

    with patch("subprocess.run", side_effect=refresh):
        assert scraper.scrape() is False
    scraper.undo_failed_refresh.assert_called_once()
    scraper.git_commit_and_push.assert_not_called()


def test_api_failure_keeps_a_good_spreadsheet_refresh(scraper, tmp_path):
    def spreadsheet():
        (tmp_path / "results.json").write_text("new month")
        return True

    scraper.refresh_from_spreadsheet = spreadsheet
    with patch("subprocess.run", return_value=MagicMock(returncode=1, stdout="", stderr="timed out")):
        assert scraper.scrape() is False
    scraper.undo_failed_refresh.assert_not_called()
    scraper.git_commit_and_push.assert_called_once()
