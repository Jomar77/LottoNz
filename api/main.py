"""FastAPI app entry point."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded

from api.__version__ import __version__
from api.config import CORS_ORIGINS
from api.deps import get_data
from api.limiter import limiter
from api.services.freshness import data_freshness
from api import warm_cache
from api.routers import ask, strategies, strategies_weighted, weighted


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_data()  # warm cache at startup
    warm_cache.start()  # refill the /ask answer cache after each data refresh
    yield


_DESCRIPTION = """
Generate NZ Lotto number sets using two distinct engines.

> **Entertainment only.** NZ Lotto draws are independent, uniform-random events.
> Nothing here carries predictive edge over a random quick-pick.

## Endpoints

| Endpoint | What it does |
|---|---|
| `GET /predict/weighted` | Frequency-weighted tickets with lean / spread / consecutive constraints |
| `GET /predict/strategies` | Five algorithm-distinct strategy sets, optionally filtered by date window (constraints advisory only) |
| `GET /predict/strategies/weighted` | Same five strategy sets, with lean / spread / consecutive constraints enforced via minimal-swap repair |
| `GET /ask` | Ask a question about past draws; answered by a local model that looks numbers up with tools (off unless `ASK_ENABLED=true`) |
| `GET /health` | Sanity check — confirms data is loaded |

## Interactive docs
Use the **Try it out** button on any endpoint below to call the live API.
"""

_TAGS: list[dict] = [
    {
        "name": "predict",
        "description": "Number generation endpoints.",
    },
    {
        "name": "ask",
        "description": "Questions about past draws, answered from the data by a local model.",
    },
    {
        "name": "system",
        "description": "Health and diagnostics.",
    },
]

app = FastAPI(
    title="LottoNZ Prediction API",
    description=_DESCRIPTION,
    version=__version__,
    lifespan=lifespan,
    openapi_tags=_TAGS,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["GET"],
    allow_headers=["*"],
    allow_credentials=False,
)

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    """Attach baseline security headers to every response, including errors."""
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"
    return response


app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.include_router(weighted.router)
app.include_router(strategies.router)
app.include_router(strategies_weighted.router)
app.include_router(ask.router)


@app.get("/health", tags=["system"], summary="Health check")
def health() -> dict:
    """Returns `ok`, the number of draws loaded, and how old the newest draw is.

    `stale` turns true once the newest draw is more than 40 days old. The status
    stays 200 so container health checks don't restart the API over old data.
    """
    df, draws = get_data()
    return {"status": "ok", "version": __version__, "draws_loaded": len(df), **data_freshness(draws)}
