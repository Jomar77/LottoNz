# Sourced by the other scripts. Paths, ports and the current run's state.
SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="$(cd "$SKILL_DIR/../../.." && pwd)"
VERIFY_OUT="${VERIFY_OUT:-/tmp/verify-lottonz}"
API_PORT="${VERIFY_API_PORT:-5380}"
WEB_PORT="${VERIFY_WEB_PORT:-5301}"
LLM_PORT="${VERIFY_LLM_PORT:-5381}"                      # stub model server, see llm_stub.py
ASK="${VERIFY_ASK:-on}"                                  # on = like production; off = ask switched off everywhere
PY_IMAGE="${VERIFY_PY_IMAGE:-python:3.14-slim}"          # CI and the Dockerfile use 3.14
PW_IMAGE="${VERIFY_PW_IMAGE:-mcr.microsoft.com/playwright:v1.49.0-noble}"
PW_VERSION="${VERIFY_PW_VERSION:-1.49.0}"                # must match PW_IMAGE

# The run being driven: $VERIFY_RUN, else the newest run launched.
run_dir() {
  local d="${VERIFY_RUN:-$VERIFY_OUT/current}"
  [ -f "$d/run.env" ] || { echo "no run at $d (launch first, or set VERIFY_RUN)" >&2; return 1; }
  (cd "$d" && pwd -P)
}
load_run() { RUN="$(run_dir)" || exit 1; . "$RUN/run.env"; }
