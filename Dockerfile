# syntax=docker/dockerfile:1
#
# LottoNz backend (api/), run on the homelab behind a Cloudflare Tunnel.

# ---- Stage 1: install Python dependencies --------------------------------
FROM python:3.14-slim AS deps

WORKDIR /build
COPY api/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --user -r requirements.txt

# ---- Stage 2: runtime image ------------------------------------------------
FROM python:3.14-slim

RUN useradd -u 10001 -m app

WORKDIR /app

# Installed packages from the deps stage.
COPY --from=deps /root/.local /home/app/.local

# Only what api.main needs at runtime:
#  - api/                           FastAPI app, routers, services
#  - research/src/                  api/deps.py adds research/ to sys.path and
#                                    imports src.core.prediction_engine for
#                                    load_draws()/to_dataframe()
#  - Frontend/public/results.json   default data path read by api/config.py;
#                                    override with RESULTS_JSON_PATH in prod
#                                    (see api/.env.example)
COPY api ./api
COPY research/src ./research/src
# Case-insensitive glob: this repo's tracked path is "Frontend/..." but some
# local checkouts (esp. Windows) have it on disk as "frontend/..." — see
# commit 1085163 "fix(research): use correct case for Frontend/". Matches
# either casing so the build works regardless of checkout.
COPY [Ff]rontend/public/results.json ./Frontend/public/results.json

RUN chown -R app:app /app /home/app/.local

ENV PATH="/home/app/.local/bin:${PATH}" \
    PYTHONPATH=/app \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

USER 10001

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["python", "-c", "import os,sys,urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.environ.get('PORT','8080') + '/health', timeout=2).read(); sys.exit(0)"]

# Defaults to port 8080, which cloudflared's ingress points at
# (http://lottonz-api:8080); set PORT to override.
CMD ["sh", "-c", "python -m uvicorn api.main:app --host 0.0.0.0 --port ${PORT:-8080} --workers 1 --proxy-headers --forwarded-allow-ips=*"]
