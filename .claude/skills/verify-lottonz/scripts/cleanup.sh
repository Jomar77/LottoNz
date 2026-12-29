#!/usr/bin/env bash
# Tear down one run: its API container, its vite preview, its scratch dir. Keeps the evidence.
# Usage: cleanup.sh           (VERIFY_RUN=<dir> for an older run)
set -uo pipefail
. "$(dirname "$0")/common.sh"
load_run
docker logs "$API_CT" >"$RUN/api.log" 2>&1 || true      # keep the API log with the evidence
docker rm -f "$API_CT" >/dev/null 2>&1 && echo "removed container $API_CT"
if [ -n "${WEB_PID:-}" ] && kill -0 "$WEB_PID" 2>/dev/null; then kill -- "-$WEB_PID" 2>/dev/null || kill "$WEB_PID"; echo "stopped vite preview pid $WEB_PID"; fi
case "$SCRATCH" in /tmp/verify-lottonz-scratch/*) rm -r -- "$SCRATCH" && echo "removed $SCRATCH";; esac
echo "evidence kept: $RUN"; ls "$RUN"
# Cached volumes (verify-lottonz-venv-*, verify-lottonz-pw-*) stay for faster reruns;
# remove with: docker volume ls -q --filter name=verify-lottonz- | xargs -r docker volume rm
