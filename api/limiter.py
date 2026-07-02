"""Per-IP rate limiter for prediction endpoints.

Uses slowapi's default in-memory `MemoryStorage` — per-process counters
only. Not shared across multiple uvicorn workers or horizontal replicas:
under N processes a client could get up to N x the configured limit. No
deploy target/reverse-proxy config exists yet for this API, so a shared
(e.g. Redis-backed) store is deferred until a real multi-worker deployment
is decided. See STATUS.md "Backend Hardening" for the full note.
"""

from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address, headers_enabled=True)
