"""Data dependency: load results.json once, refresh on mtime change."""

import logging
import sys
from pathlib import Path

from api.config import BAKED_RESULTS_JSON, RESEARCH_DIR, RESULTS_JSON

# Add research/ to path so `from src.core.*` imports work (mirrors research/conftest.py).
_research_str = str(RESEARCH_DIR)
if _research_str not in sys.path:
    sys.path.insert(0, _research_str)

from src.core.prediction_engine import load_draws, to_dataframe  # noqa: E402

import pandas as pd

log = logging.getLogger(__name__)


class _DataCache:
    def __init__(self) -> None:
        self._df: pd.DataFrame | None = None
        self._draws: list[dict] | None = None
        self._mtime: float = 0.0

    def _needs_reload(self) -> bool:
        try:
            return RESULTS_JSON.stat().st_mtime != self._mtime
        except FileNotFoundError:
            return True

    def _load(self, path: Path) -> None:
        # Take the mtime before reading: a file replaced mid-read then still looks changed.
        mtime = path.stat().st_mtime
        draws = load_draws(path)
        self._df, self._draws, self._mtime = to_dataframe(draws), draws, mtime

    def get(self) -> tuple[pd.DataFrame, list[dict]]:
        if self._df is None or self._needs_reload():
            try:
                self._load(RESULTS_JSON)
            except (OSError, ValueError, KeyError) as exc:
                if self._df is None:
                    log.warning("Can't read %s (%s); using the copy baked into the image", RESULTS_JSON, exc)
                    self._load(BAKED_RESULTS_JSON)
                else:
                    log.warning("Can't read %s (%s); still serving the last good draws", RESULTS_JSON, exc)
                try:
                    # Don't retry a broken file on every request, only once it changes again.
                    self._mtime = RESULTS_JSON.stat().st_mtime
                except OSError:
                    pass
        return self._df, self._draws


_cache = _DataCache()


def get_data() -> tuple[pd.DataFrame, list[dict]]:
    """Return (DataFrame, raw draws list), reloading if results.json changed on disk."""
    return _cache.get()
