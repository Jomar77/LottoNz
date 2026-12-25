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
    """Draws from RESULTS_JSON, reloaded when its mtime changes.

    The file is mounted from the host, so it may be missing, half written or the
    wrong shape. At startup that falls back to the copy baked into the image;
    after that the last good draws keep serving until a readable file lands.
    """

    def __init__(self) -> None:
        self._data: tuple[pd.DataFrame, list[dict]] | None = None
        # (mtime_ns, inode, size) of the file last tried; None while it is missing.
        # The inode catches a rename-over that keeps the mtime (cp -p, rsync -t).
        self._mtime: tuple[int, int, int] | None = None

    @staticmethod
    def _stat() -> tuple[int, int, int] | None:
        try:
            st = RESULTS_JSON.stat()
        except OSError:
            return None
        return st.st_mtime_ns, st.st_ino, st.st_size

    @staticmethod
    def _read(path: Path) -> tuple[pd.DataFrame, list[dict]]:
        draws = load_draws(path)
        return to_dataframe(draws), draws

    def get(self) -> tuple[pd.DataFrame, list[dict]]:
        # Take the mtime before reading, on every path: a file replaced mid-read then still looks changed.
        mtime = self._stat()
        if self._data is not None and mtime == self._mtime:
            return self._data
        try:
            self._data = self._read(RESULTS_JSON)
        except Exception as exc:  # a mounted file is outside our control
            if self._data is None:
                log.warning("Can't read %s (%s); using the copy baked into the image", RESULTS_JSON, exc)
                self._data = self._read(BAKED_RESULTS_JSON)
            else:
                log.warning("Can't read %s (%s); still serving the last good draws", RESULTS_JSON, exc)
        self._mtime = mtime
        return self._data


_cache = _DataCache()


def get_data() -> tuple[pd.DataFrame, list[dict]]:
    """Return (DataFrame, raw draws list), reloading if results.json changed on disk."""
    return _cache.get()
