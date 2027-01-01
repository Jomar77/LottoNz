"""Warm the /ask answer cache after each data refresh.

The answer cache lives in the API process, so warming runs inside it: a
daemon thread checks every few minutes whether the draw count has changed
and, during quiet hours (ASK_WARM_HOURS, default "1-6", container local
time), asks the common questions once each. It takes one generation slot at
a time and never charges a visitor's budget. Set ASK_WARM=false to turn it off.
"""

import os
import threading
import time
from collections.abc import Callable
from datetime import datetime

from api.deps import get_data
from api.routers import ask as ask_router
from api.services import ask as ask_service

CHECK_EVERY_SECONDS = 600


def common_questions() -> list[str]:
    qs = [f"How often has {n} come up?" for n in range(1, 41)]
    qs += [f"How often has {n} come up since 2024?" for n in range(1, 41)]
    qs += ["What was the latest draw?",
           "What are the 5 most drawn numbers?", "What are the 5 least drawn numbers?",
           "What are the 5 most drawn numbers since 2024?", "What are the 5 least drawn numbers since 2024?"]
    return qs


def warm_once(questions: list[str], ask_fn: Callable[[str], tuple[str, dict | None]] | None = None, slot_timeout: float = 600) -> dict:
    """Ask each uncached question once. Returns counts of what happened."""
    ask_fn = ask_fn or ask_service.ask_with_data
    done = {"answered": 0, "already_cached": 0, "failed": 0, "skipped_busy": 0}
    for q in questions:
        key = ask_router.cache_key(q)
        if key in ask_router.answers:
            done["already_cached"] += 1
            continue
        if not ask_router.slots.acquire(timeout=slot_timeout):
            done["skipped_busy"] += 1
            continue
        try:
            entry = ask_fn(q)
        finally:
            ask_router.slots.release()
        if entry[0] == ask_service.FALLBACK:
            done["failed"] += 1
        else:
            ask_router.answers[key] = entry
            done["answered"] += 1
    return done


def in_quiet_hours(now: datetime, window: str) -> bool:
    start, end = (int(x) for x in window.split("-"))
    return start <= now.hour < end


def _loop() -> None:
    warmed_for = None
    window = os.environ.get("ASK_WARM_HOURS", "1-6")
    while True:
        try:
            draws = len(get_data()[0])
            if draws != warmed_for and ask_router.enabled() and in_quiet_hours(datetime.now(), window):
                warm_once(common_questions())
                warmed_for = draws
        except Exception:   # never let warming take the API down
            pass
        time.sleep(CHECK_EVERY_SECONDS)


def start() -> threading.Thread | None:
    if os.environ.get("ASK_WARM", "true").strip().lower() != "true":
        return None
    t = threading.Thread(target=_loop, name="ask-warm", daemon=True)
    t.start()
    return t
