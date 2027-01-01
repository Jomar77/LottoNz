"""D2/D3/D4 — refresh_data orchestrator tests."""

import json
import time
from pathlib import Path
from unittest.mock import patch, MagicMock

import pytest

# ---------------------------------------------------------------------------
# Tiny results fixture (10 draws)
# ---------------------------------------------------------------------------
FIXTURE_DRAWS = [
    {"date": "2024-01-10", "numbers": [3, 7, 14, 22, 31, 38], "powerball": 4},
    {"date": "2024-01-07", "numbers": [1, 9, 16, 25, 33, 40], "powerball": 2},
    {"date": "2024-01-03", "numbers": [5, 11, 18, 27, 35, 39], "powerball": 7},
    {"date": "2023-12-30", "numbers": [2, 8, 15, 23, 32, 37], "powerball": 1},
    {"date": "2023-12-27", "numbers": [4, 10, 17, 24, 30, 36], "powerball": 9},
    {"date": "2023-12-23", "numbers": [6, 12, 19, 26, 34, 40], "powerball": 3},
    {"date": "2023-12-20", "numbers": [1, 13, 20, 28, 31, 38], "powerball": 6},
    {"date": "2023-12-16", "numbers": [7, 14, 21, 29, 33, 39], "powerball": 5},
    {"date": "2023-12-13", "numbers": [2, 10, 22, 27, 35, 40], "powerball": 8},
    {"date": "2023-12-09", "numbers": [3, 11, 18, 25, 32, 37], "powerball": 10},
]


@pytest.fixture()
def tmp_results(tmp_path: Path) -> Path:
    p = tmp_path / "results.json"
    p.write_text(json.dumps(FIXTURE_DRAWS), encoding="utf-8")
    return p


@pytest.fixture()
def tmp_predictions(tmp_path: Path) -> Path:
    return tmp_path / "predictions.json"


# ---------------------------------------------------------------------------
# D2 — refresh_data writes both files in the right order
# ---------------------------------------------------------------------------

def test_refresh_data_writes_predictions(tmp_results: Path, tmp_predictions: Path) -> None:
    """D2(b) — refresh_data writes predictions.json when given injectable paths."""
    from scripts.refresh_data import refresh_data

    refresh_data(results_path=tmp_results, predictions_path=tmp_predictions)

    assert tmp_predictions.exists(), "predictions.json was not written"


def test_refresh_data_predictions_mtime_gte_results(tmp_results: Path, tmp_predictions: Path) -> None:
    """D2(c) — predictions.json mtime >= results.json mtime."""
    from scripts.refresh_data import refresh_data

    refresh_data(results_path=tmp_results, predictions_path=tmp_predictions)

    r_mtime = tmp_results.stat().st_mtime
    p_mtime = tmp_predictions.stat().st_mtime
    assert p_mtime >= r_mtime, "predictions.json older than results.json"


def test_refresh_data_predictions_validates(tmp_results: Path, tmp_predictions: Path) -> None:
    """D2(d) — written predictions.json passes the Phase A contract validator."""
    from scripts.refresh_data import refresh_data
    from src.core.predictions_schema import validate_predictions_document

    refresh_data(results_path=tmp_results, predictions_path=tmp_predictions)

    doc = json.loads(tmp_predictions.read_text(encoding="utf-8"))
    errors = validate_predictions_document(doc)
    assert errors == [], f"Contract violations: {errors}"


def test_refresh_data_excel_path_invokes_excel_to_json(tmp_results: Path, tmp_predictions: Path) -> None:
    """D2 — when called without results_path, refresh_data calls excel_to_json."""
    from scripts import refresh_data as rd_module

    # Mock excel_to_json so it doesn't touch any real file; provide a real
    # results_path via generate_predictions_file by patching DATA_PATH too.
    with (
        patch.object(rd_module, "excel_to_json") as mock_excel,
        patch.object(rd_module, "DATA_PATH", tmp_results),
    ):
        rd_module.refresh_data(predictions_path=tmp_predictions)

    mock_excel.assert_called_once()


# ---------------------------------------------------------------------------
# D3 — move_and_convert_file calls refresh_data (not json_converter directly)
# ---------------------------------------------------------------------------

def test_scheduled_run_invokes_refresh(tmp_path: Path) -> None:
    """D3 — move_and_convert_file invokes refresh_data.py, not json_converter.py."""
    import sys
    import subprocess

    scraper_dir = str(
        Path(__file__).resolve().parents[1] / "src" / "scrapers"
    )
    if scraper_dir not in sys.path:
        sys.path.insert(0, scraper_dir)

    import mylotto_scraper

    fake_downloaded = tmp_path / "downloaded.xlsx"
    fake_downloaded.touch()

    captured_cmds: list[list[str]] = []

    def fake_run(cmd, **kwargs):
        captured_cmds.append(cmd)
        m = MagicMock()
        m.returncode = 0
        m.stdout = "ok"
        return m

    with (
        patch("shutil.move"),
        patch("subprocess.run", side_effect=fake_run),
    ):
        scraper = mylotto_scraper.MyLottoScraper.__new__(mylotto_scraper.MyLottoScraper)
        scraper.move_and_convert_file(fake_downloaded)

    assert len(captured_cmds) == 1, "Expected exactly one subprocess call"
    called_script = captured_cmds[0][-1]
    assert "refresh_data" in called_script, (
        f"Expected refresh_data.py to be called, got: {called_script}"
    )


# ---------------------------------------------------------------------------
# D4 — stale / missing / invalid predictions.json always replaced
# ---------------------------------------------------------------------------

def test_regenerates_when_missing(tmp_results: Path, tmp_predictions: Path) -> None:
    """D4 — predictions.json is created even when it doesn't exist before the run."""
    from scripts.refresh_data import refresh_data

    assert not tmp_predictions.exists()
    refresh_data(results_path=tmp_results, predictions_path=tmp_predictions)
    assert tmp_predictions.exists()


def test_regenerates_when_stale(tmp_results: Path, tmp_predictions: Path) -> None:
    """D4 — a stale predictions.json is overwritten with a newer one."""
    from scripts.refresh_data import refresh_data
    from src.core.predictions_schema import validate_predictions_document

    # Write a stale placeholder
    tmp_predictions.write_text('{"stale": true}', encoding="utf-8")
    old_mtime = tmp_predictions.stat().st_mtime

    # Ensure at least 1-ms difference
    time.sleep(0.01)

    refresh_data(results_path=tmp_results, predictions_path=tmp_predictions)

    new_mtime = tmp_predictions.stat().st_mtime
    assert new_mtime > old_mtime, "predictions.json was not overwritten"
    doc = json.loads(tmp_predictions.read_text(encoding="utf-8"))
    assert validate_predictions_document(doc) == []


def test_invalid_existing_is_replaced(tmp_results: Path, tmp_predictions: Path) -> None:
    """D4 — a contract-violating predictions.json is replaced by a valid one."""
    from scripts.refresh_data import refresh_data
    from src.core.predictions_schema import validate_predictions_document

    # Write a file that violates the contract
    bad_doc = {"draw_reference": "not-an-int"}
    tmp_predictions.write_text(json.dumps(bad_doc), encoding="utf-8")

    refresh_data(results_path=tmp_results, predictions_path=tmp_predictions)

    doc = json.loads(tmp_predictions.read_text(encoding="utf-8"))
    assert validate_predictions_document(doc) == []


# ---------------------------------------------------------------------------
# SEO — sitemap lastmod stamping on data refresh
# ---------------------------------------------------------------------------

SITEMAP_FIXTURE = (
    '<?xml version="1.0" encoding="UTF-8"?>\n'
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    "  <url>\n"
    "    <loc>https://lottonz.jncrd.dev/</loc>\n"
    "    <lastmod>2026-06-30</lastmod>\n"
    "    <changefreq>weekly</changefreq>\n"
    "    <priority>1.0</priority>\n"
    "  </url>\n"
    "</urlset>\n"
)


def test_stamp_sitemap_updates_lastmod(tmp_path: Path) -> None:
    """stamp_sitemap rewrites <lastmod> with the injected date."""
    from datetime import date
    from scripts.refresh_data import stamp_sitemap

    sitemap = tmp_path / "sitemap.xml"
    sitemap.write_text(SITEMAP_FIXTURE, encoding="utf-8")

    stamp_sitemap(sitemap, today=date(2026, 7, 4))

    text = sitemap.read_text(encoding="utf-8")
    assert "<lastmod>2026-07-04</lastmod>" in text
    assert "2026-06-30" not in text
    # Everything else is untouched
    assert "<loc>https://lottonz.jncrd.dev/</loc>" in text
    assert "<changefreq>weekly</changefreq>" in text


def test_stamp_sitemap_missing_file_is_noop(tmp_path: Path) -> None:
    """stamp_sitemap does not raise when the sitemap doesn't exist."""
    from scripts.refresh_data import stamp_sitemap

    stamp_sitemap(tmp_path / "nope.xml")  # must not raise


def test_cli_run_stamps_sitemap(tmp_results: Path, tmp_predictions: Path, tmp_path: Path) -> None:
    """main() stamps the sitemap after refreshing data."""
    from scripts import refresh_data as rd_module

    sitemap = tmp_path / "sitemap.xml"
    sitemap.write_text(SITEMAP_FIXTURE, encoding="utf-8")

    with (
        patch.object(rd_module, "DATA_PATH", tmp_results),
        patch.object(rd_module, "OUTPUT_PATH", tmp_predictions),
        patch.object(rd_module, "SITEMAP_PATH", sitemap),
        patch("sys.argv", ["refresh_data.py", "--predictions-only"]),
    ):
        rd_module.main()

    text = sitemap.read_text(encoding="utf-8")
    assert "2026-06-30" not in text, "lastmod was not restamped by main()"


def test_scraper_commits_the_results_file_that_exists_on_linux():
    """#23: on the box (case-sensitive) git must add Frontend/public/results.json,
    not frontend/..., or the new draws never get committed."""
    import sys

    scraper_dir = str(Path(__file__).resolve().parents[1] / "src" / "scrapers")
    if scraper_dir not in sys.path:
        sys.path.insert(0, scraper_dir)
    import mylotto_scraper

    added: list[str] = []

    def fake_run(cmd, **kwargs):
        m = MagicMock(returncode=0, stdout=" M Frontend/public/results.json\n", stderr="")
        if cmd[:2] == ["git", "add"]:
            added.append(cmd[2])
        return m

    with patch("subprocess.run", side_effect=fake_run), patch("time.sleep"), patch("os.chdir"):
        scraper = mylotto_scraper.MyLottoScraper.__new__(mylotto_scraper.MyLottoScraper)
        scraper.git_commit_and_push()

    assert mylotto_scraper.RESULTS_JSON.exists()
    assert "Frontend/public/results.json" in added


def test_scraper_commits_every_file_the_refresh_rewrites():
    """A daily run must leave the clone clean, or the next `git pull --rebase` fails."""
    import sys

    scraper_dir = str(Path(__file__).resolve().parents[1] / "src" / "scrapers")
    if scraper_dir not in sys.path:
        sys.path.insert(0, scraper_dir)
    import mylotto_scraper

    added: list[str] = []

    def fake_run(cmd, **kwargs):
        if cmd[:2] == ["git", "add"]:
            added.append(cmd[2])
        return MagicMock(returncode=0, stdout=" M Frontend/public/results.json\n", stderr="")

    with patch("subprocess.run", side_effect=fake_run), patch("time.sleep"), patch("os.chdir"):
        scraper = mylotto_scraper.MyLottoScraper.__new__(mylotto_scraper.MyLottoScraper)
        scraper.git_commit_and_push()

    assert {"Frontend/public/predictions.json", "Frontend/public/sitemap.xml"} <= set(added)


def test_scraper_skips_refresh_when_spreadsheet_unchanged(tmp_path, monkeypatch):
    """MyLotto's file changes monthly; identical downloads must not refresh or commit."""
    import sys

    scraper_dir = str(Path(__file__).resolve().parents[1] / "src" / "scrapers")
    if scraper_dir not in sys.path:
        sys.path.insert(0, scraper_dir)
    import mylotto_scraper

    current = tmp_path / "december.xlsx"
    current.write_bytes(b"same bytes")
    downloaded = tmp_path / "download.xlsx"
    downloaded.write_bytes(b"same bytes")
    monkeypatch.setattr(mylotto_scraper, "EXCEL_FILE", current)

    scraper = mylotto_scraper.MyLottoScraper.__new__(mylotto_scraper.MyLottoScraper)
    scraper.driver = None
    scraper.setup_driver = lambda: True
    scraper.fetch_page = lambda url: True
    scraper.find_and_click_draw_results_link = lambda: True
    scraper.wait_for_download = lambda: str(downloaded)
    scraper.add_recent_draws = lambda: True  # covered in test_recent_draws.py
    scraper.move_and_convert_file = MagicMock()
    scraper.git_commit_and_push = MagicMock()

    assert scraper.scrape() is True
    scraper.move_and_convert_file.assert_not_called()
    scraper.git_commit_and_push.assert_not_called()
    assert not downloaded.exists()


def test_scraper_waits_past_firefox_empty_placeholder(tmp_path, monkeypatch):
    """Firefox first writes an empty <name>.xlsx beside <name>.xlsx.part; that isn't the download."""
    import sys

    scraper_dir = str(Path(__file__).resolve().parents[1] / "src" / "scrapers")
    if scraper_dir not in sys.path:
        sys.path.insert(0, scraper_dir)
    import mylotto_scraper

    monkeypatch.setattr(mylotto_scraper, "DOWNLOADS_DIR", tmp_path)
    final = tmp_path / "draws.xlsx"
    part = tmp_path / "draws.xlsx.part"
    calls = {"n": 0}

    def fake_sleep(_):
        calls["n"] += 1
        if calls["n"] == 1:  # download starts: empty placeholder + .part
            final.write_bytes(b"")
            part.write_bytes(b"partial")
        elif calls["n"] == 2:  # download finishes
            part.unlink()
            final.write_bytes(b"spreadsheet bytes")

    monkeypatch.setattr(mylotto_scraper.time, "sleep", fake_sleep)
    scraper = mylotto_scraper.MyLottoScraper.__new__(mylotto_scraper.MyLottoScraper)

    assert scraper.wait_for_download() == str(final)
    assert calls["n"] == 2


def test_failed_refresh_is_undone_so_the_next_run_retries(tmp_path, monkeypatch):
    """A refresh that fails must not leave december.xlsx behind (the next run would skip it
    as unchanged) or modified outputs (the next `git pull --rebase` would refuse)."""
    import sys

    scraper_dir = str(Path(__file__).resolve().parents[1] / "src" / "scrapers")
    if scraper_dir not in sys.path:
        sys.path.insert(0, scraper_dir)
    import mylotto_scraper

    excel = tmp_path / "december.xlsx"
    monkeypatch.setattr(mylotto_scraper, "EXCEL_FILE", excel)
    downloaded = tmp_path / "download.xlsx"
    downloaded.write_bytes(b"new month")

    scraper = mylotto_scraper.MyLottoScraper.__new__(mylotto_scraper.MyLottoScraper)
    scraper.driver = None
    scraper.setup_driver = lambda: True
    scraper.fetch_page = lambda url: True
    scraper.find_and_click_draw_results_link = lambda: True
    scraper.wait_for_download = lambda: str(downloaded)
    scraper.add_recent_draws = lambda: True  # covered in test_recent_draws.py

    def failing_refresh(path):
        excel.write_bytes(Path(path).read_bytes())  # moved into place, then refresh fails
        return False

    scraper.move_and_convert_file = failing_refresh
    calls = []
    with patch("subprocess.run", side_effect=lambda cmd, **kw: calls.append(cmd) or MagicMock(returncode=0)):
        assert scraper.scrape() is False

    assert not excel.exists()
    assert calls == [["git", "checkout", "--", *mylotto_scraper.OUTPUT_FILES]]
    assert "Frontend/public/results.json" in mylotto_scraper.OUTPUT_FILES
