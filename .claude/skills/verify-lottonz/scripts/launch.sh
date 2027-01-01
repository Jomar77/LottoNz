#!/usr/bin/env bash
# Start a fresh LottoNz stack: API in a python:3.14 container, built Frontend on vite preview.
# Usage: launch.sh            -> prints RUN=<evidence dir> when both halves are usable
#        VERIFY_ASK=off launch.sh   -> /ask and the Ask box switched off
set -euo pipefail
. "$(dirname "$0")/common.sh"

[ "$ASK" = on ] || [ "$ASK" = off ] || { echo "VERIFY_ASK must be on or off, got '$ASK'" >&2; exit 2; }
# A port someone else holds would answer the ready check below in our place.
for p in "$API_PORT" "$WEB_PORT" "$LLM_PORT"; do
  if (: <"/dev/tcp/127.0.0.1/$p") 2>/dev/null; then
    echo "port $p is already in use: run cleanup.sh for your last run, or set VERIFY_API_PORT / VERIFY_WEB_PORT / VERIFY_LLM_PORT" >&2; exit 1
  fi
done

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
LLM_URL=http://127.0.0.1:$LLM_PORT
ASK=$ASK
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
ASK_BOOL=false; [ "$ASK" = on ] && ASK_BOOL=true
docker run -d --name "$API_CT" --network host \
  -v "$REPO:/app:ro" -v "$SCRATCH/data:/data:ro" -v "$VENV_VOL:/venv" \
  -e RESULTS_JSON_PATH=/data/results.json \
  -e "CORS_ORIGINS=http://127.0.0.1:$WEB_PORT,http://localhost:$WEB_PORT" \
  -e "ASK_ENABLED=$ASK_BOOL" -e "LLM_URL=http://127.0.0.1:$LLM_PORT/v1" \
  -e PYTHONDONTWRITEBYTECODE=1 -e PYTHONUNBUFFERED=1 \
  "${proxy_args[@]}" "$PY_IMAGE" sh -c "
    test -x /venv/bin/uvicorn || { python -m venv /venv && /venv/bin/pip install -q -r /app/api/requirements.txt; } &&
    { /venv/bin/python /app/.claude/skills/verify-lottonz/scripts/llm_stub.py $LLM_PORT & } &&
    cd /app && exec /venv/bin/python -m uvicorn api.main:app --host 127.0.0.1 --port $API_PORT" >/dev/null
echo "API container $API_CT starting (first run installs deps, up to ~3 min)"

# --- Frontend --------------------------------------------------------------
cd "$REPO/Frontend"
[ -d node_modules ] || npm ci --no-audit --no-fund >"$RUN/npm-ci.log" 2>&1
# Same build CI runs (tsc && vite build), pointed at this run's API, written outside the repo.
VITE_ASK_ENABLED="$ASK_BOOL" VITE_API_BASE_URL="http://127.0.0.1:$API_PORT" npm run build -- --outDir "$SCRATCH/dist" --emptyOutDir >"$RUN/build.log" 2>&1 \
  || { echo "frontend build failed, see $RUN/build.log" >&2; exit 1; }
# --bypass-lock: Vite allows one preview per project; each run has its own port and outDir, so two are safe.
setsid npx vite preview --bypass-lock --outDir "$SCRATCH/dist" --host 127.0.0.1 --port "$WEB_PORT" --strictPort >"$RUN/web.log" 2>&1 &
WEB_PID=$!; echo "WEB_PID=$WEB_PID" >> "$RUN/run.env"

# --- Ready = usable, not just listening ---------------------------------------
for i in $(seq 1 180); do
  h="$(curl -sf "http://127.0.0.1:$API_PORT/health" || true)"
  w="$(curl -sf "http://127.0.0.1:$WEB_PORT/" || true)"
  l="$(curl -sf "http://127.0.0.1:$LLM_PORT/" || true)"
  if echo "$l" | grep -q verify-lottonz && echo "$h" | grep -q '"draws_loaded":[1-9]' && echo "$w" | grep -q 'LottoNz'; then
    echo "ready: API $h, ask $ASK"
    echo "RUN=$RUN"; exit 0
  fi
  if ! docker inspect -f '{{.State.Running}}' "$API_CT" 2>/dev/null | grep -q true; then
    docker logs "$API_CT" >"$RUN/api.log" 2>&1 || true
    echo "API container exited, see $RUN/api.log; then run cleanup.sh" >&2; exit 1
  fi
  kill -0 "$WEB_PID" 2>/dev/null || { echo "vite preview exited, see $RUN/web.log; then run cleanup.sh" >&2; exit 1; }
  sleep 1
done
echo "not ready after 180s; run doctor.sh" >&2; exit 1
