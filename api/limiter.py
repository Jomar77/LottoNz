"""Per-IP rate limiter for prediction endpoints.

Uses slowapi's default in-memory `MemoryStorage` — per-process counters
only. Not shared across multiple uvicorn workers or horizontal replicas:
under N processes a client could get up to N x the configured limit. A
shared (e.g. Redis-backed) store is deferred until a real multi-worker
deployment is decided. See STATUS.md "Backend Hardening" for the full note.

Client key: the API is reached only through a Cloudflare Tunnel, and
Cloudflare sets `CF-Connecting-IP` itself, overwriting any value the caller
sends. uvicorn runs with `--forwarded-allow-ips=*`, so the address slowapi's
`get_remote_address` sees comes from `X-Forwarded-For`, which the caller
controls. Keying on `CF-Connecting-IP` keeps the limit per real visitor.
This is safe only while the API has no published host port.
"""

from slowapi import Limiter
from slowapi.util import get_remote_address
from starlette.requests import Request


def client_ip(request: Request) -> str:
    """The visitor's address as Cloudflare saw it, else the socket peer."""
    return request.headers.get("cf-connecting-ip") or get_remote_address(request)


limiter = Limiter(key_func=client_ip, headers_enabled=True)
