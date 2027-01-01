"""GET /ask: cached, rate-limited front door to the local model.

On a CPU-only box the model manages a few answers a minute, so almost every
request must be answered or turned away before it reaches the model:

1. answer cache (model version + draw count + normalised question, 7 days)
2. ASK_ENABLED switch (off by default)
3. two generation slots (1 generating, 1 waiting); the rest get 503 at once
4. per-visitor and global daily budgets of model calls; over budget gets 429

Cloudflare can cache the response at the edge for an hour (s-maxage).
"""

import hashlib
import os
import re
import threading
import unicodedata
from datetime import date

from cachetools import TTLCache
from fastapi import APIRouter, HTTPException, Query, Request, Response

from api.deps import get_data
from api.limiter import client_ip, limiter
from api.services import ask as ask_service

router = APIRouter(tags=["ask"])

MODEL_VERSION = os.environ.get("LLM_MODEL_VERSION", "qwen3-1.7b-v1")
PER_IP_MODEL_CALLS = int(os.environ.get("ASK_PER_IP_DAILY", "20"))
GLOBAL_MODEL_CALLS = int(os.environ.get("ASK_GLOBAL_DAILY", "1500"))

answers: TTLCache = TTLCache(maxsize=20_000, ttl=7 * 24 * 3600)   # answer + one small tool result each
_budget: TTLCache = TTLCache(maxsize=50_000, ttl=26 * 3600)
_lock = threading.Lock()
slots = threading.BoundedSemaphore(2)   # 1 generating + 1 waiting


def enabled() -> bool:
    return os.environ.get("ASK_ENABLED", "false").strip().lower() == "true"


def normalise(question: str) -> str:
    q = unicodedata.normalize("NFKC", question).lower()
    q = re.sub(r"[^\w\s-]", " ", q)
    return re.sub(r"\s+", " ", q).strip()


def cache_key(question: str) -> str:
    df, _ = get_data()   # draw count changes on every data refresh, retiring old answers
    digest = hashlib.sha256(normalise(question).encode()).hexdigest()[:32]
    return f"{MODEL_VERSION}:{len(df)}:{digest}"


def spend(ip: str) -> bool:
    """Charge one model call to this visitor and to the day's total, if both have room."""
    today = date.today().isoformat()
    with _lock:
        mine, everyone = _budget.get((ip, today), 0), _budget.get(("*", today), 0)
        if mine >= PER_IP_MODEL_CALLS or everyone >= GLOBAL_MODEL_CALLS:
            return False
        _budget[(ip, today)], _budget[("*", today)] = mine + 1, everyone + 1
        return True


def reset() -> None:
    """Empty the caches and budgets (tests and manual recovery)."""
    with _lock:
        answers.clear()
        _budget.clear()


def _reply(response: Response, entry: tuple[str, dict | None], hit: bool) -> dict:
    response.headers["X-Cache"] = "HIT" if hit else "MISS"
    response.headers["Cache-Control"] = "public, max-age=300, s-maxage=3600"
    answer, data = entry
    return {"answer": answer, "cached": hit, "data": data}


@router.get("/ask", summary="Ask a question about past draws")
@limiter.limit("20/minute")
def ask_route(request: Request, response: Response, q: str = Query(..., min_length=3, max_length=200)) -> dict:
    key = cache_key(q)
    if (hit := answers.get(key)) is not None:
        return _reply(response, hit, True)
    if not enabled():
        raise HTTPException(503, "The assistant is switched off for now. The stats pages still work.")
    if not slots.acquire(blocking=False):
        raise HTTPException(503, "Busy right now. Try again in a minute.", headers={"Retry-After": "30"})
    try:
        if (hit := answers.get(key)) is not None:   # answered while this request waited
            return _reply(response, hit, True)
        if not spend(client_ip(request)):   # only charge the budget for a real model call
            raise HTTPException(429, "You've reached today's question limit. Cached questions still work.")
        entry = ask_service.ask_with_data(q)
    finally:
        slots.release()
    if entry[0] == ask_service.FALLBACK:   # model down, timed out or empty: fail soft, never cache
        raise HTTPException(503, "The assistant is unavailable right now.", headers={"Retry-After": "60"})
    answers[key] = entry
    return _reply(response, entry, False)
