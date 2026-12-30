#!/usr/bin/env bash
# Start a fresh LottoNz stack: API in a python:3.14 container, built Frontend on vite preview.
# Usage: launch.sh            -> prints RUN=<evidence dir> when both halves are usable
set -euo pipefail
. "$(dirname "$0")/common.sh"

TS="$(date -u +%Y%m%dT%H%M%SZ)"
RUN="$VERIFY_OUT/$TS"; SCRATCH="/tmp/verify-lottonz-scratch/$TS"
API_CT="verify-lottonz-api-$TS"
mkdir -p "$RUN" "$SCRATCH/data"
ln -sfn "$RUN" "$VERIFY_OUT/current"

# Empty data dir, seeded with the committed draw history (the only data the app has).
cp "$REPO/Frontend/public/results.json" "$SCRATCH/data/results.json.tmp"
mv "$SCRATCH/data/results.json.tmp" "$SCRATCH/data/results.json"

cat > "$RUN/run.env" <<ENV
TS=$TS
SCRATCH=$SCRATCH
API_CT=$API_CT
API_PORT=$API_PORT
WEB_PORT=$WEB_PORT
API_URL=http://127.0.0.1:$API_PORT
WEB_URL=http://127.0.0.1:$WEB_PORT
GIT_SHA=$(git -C "$REPO" rev-parse --short HEAD)
ENV

# --- API -------------------------------------------------------------------
# Deps go in a venv volume keyed by the requirements hash, so reruns skip pip.
REQ_HASH="$(sha256sum "$REPO/api/requirements.txt" | cut -c1-12)"
VENV_VOL="verify-lottonz-venv-$REQ_HASH"
proxy_args=()
if [ -n "${HTTPS_PROXY:-}" ]; then   # proxied box: pip inside the container needs the proxy and its CA
  proxy_args+=(-e "HTTPS_PROXY=$HTTPS_PROXY" -e "https_proxy=$HTTPS_PROXY" -e "NO_PROXY=127.0.0.1,localhost")
  ca="${PIP_CERT:-${SSL_CERT_FILE:-}}"
  [ -n "$ca" ] && [ -f "$ca" ] && proxy_args+=(-v "$ca:/ca.crt:ro" -e PIP_CERT=/ca.crt)
fi
docker run -d --name "$API_CT" --network host \
  -v "$REPO:/app:ro" -v "$SCRATCH/data:/data:ro" -v "$VENV_VOL:/venv" \
  -e RESULTS_JSON_PATH=/data/results.json \
  -e "CORS_ORIGINS=http://127.0.0.1:$WEB_PORT,http://localhost:$WEB_PORT" \
  -e PYTHONDONTWRITEBYTECODE=1 -e PYTHONUNBUFFERED=1 \
  "${proxy_args[@]}" "$PY_IMAGE" sh -c "
    test -x /venv/bin/uvicorn || { python -m venv /venv && /venv/bin/pip install -q -r /app/api/requirements.txt; } &&
    cd /app && exec /venv/bin/python -m uvicorn api.main:app --host 127.0.0.1 --port $API_PORT" >/dev/null
echo "API container $API_CT starting (first run installs deps, up to ~3 min)"

# --- Frontend --------------------------------------------------------------
cd "$REPO/Frontend"
[ -d node_modules ] || npm ci --no-audit --no-fund >"$RUN/npm-ci.log" 2>&1
# Same build CI runs (tsc && vite build), pointed at this run's API, written outside the repo.
VITE_API_BASE_URL="http://127.0.0.1:$API_PORT" npm run build -- --outDir "$SCRATCH/dist" --emptyOutDir >"$RUN/build.log" 2>&1 \
  || { echo "frontend build failed, see $RUN/build.log" >&2; exit 1; }
setsid npx vite preview --outDir "$SCRATCH/dist" --host 127.0.0.1 --port "$WEB_PORT" --strictPort >"$RUN/web.log" 2>&1 &
echo "WEB_PID=$!" >> "$RUN/run.env"

# --- Ready = usable, not just listening ---------------------------------------
for i in $(seq 1 180); do
  h="$(curl -sf "http://127.0.0.1:$API_PORT/health" || true)"
  w="$(curl -sf "http://127.0.0.1:$WEB_PORT/" || true)"
  if echo "$h" | grep -q '"draws_loaded":[1-9]' && echo "$w" | grep -q 'LottoNz'; then
    echo "ready: API $h"
    echo "RUN=$RUN"; exit 0
  fi
  if ! docker inspect -f '{{.State.Running}}' "$API_CT" 2>/dev/null | grep -q true; then
    docker logs "$API_CT" >"$RUN/api.log" 2>&1 || true
    echo "API container exited, see $RUN/api.log" >&2; exit 1
  fi
  sleep 1
done
echo "not ready after 180s; run doctor.sh" >&2; exit 1
