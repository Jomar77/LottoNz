#!/usr/bin/env bash
# Drive browser features against the current run. Evidence -> $RUN/<feature>/.
# Usage: drive.sh <feature> [<feature> ...]
#   features: ask ask-down ask-off latest-result bell-curve strategies strategies-offline manual-check
# VERIFY_BROWSER=local uses Frontend/node_modules playwright + an installed Chromium
# (npx playwright install chromium, or VERIFY_CHROMIUM=<path to any Chrome/Chromium>); default runs Chromium in the Playwright Docker image.
set -euo pipefail
. "$(dirname "$0")/common.sh"
load_run
if [ "${VERIFY_BROWSER:-docker}" = local ]; then
  WEB_URL="$WEB_URL" API_URL="$API_URL" OUT="$RUN" PW_FROM="$REPO/Frontend/package.json" \
    node "$SKILL_DIR/scripts/drive.mjs" "$@"
  exit
fi
proxy_args=()
if [ -n "${HTTPS_PROXY:-}" ]; then   # proxied box: npm inside the container needs the proxy and its CA
  proxy_args+=(-e "HTTPS_PROXY=$HTTPS_PROXY" -e "NO_PROXY=127.0.0.1,localhost")
  ca="${NODE_EXTRA_CA_CERTS:-${SSL_CERT_FILE:-}}"
  [ -n "$ca" ] && [ -f "$ca" ] && proxy_args+=(-v "$ca:/ca.crt:ro" -e npm_config_cafile=/ca.crt)
fi
docker run --rm --name "verify-lottonz-pw-$TS-$$" --network host \
  -v "$SKILL_DIR/scripts:/s:ro" -v "verify-lottonz-pw-$PW_VERSION:/w" -v "$RUN:/out" \
  -e "WEB_URL=$WEB_URL" -e "API_URL=$API_URL" -e OUT=/out -e "OUT_HOST=$RUN" -e PW_FROM=/w/package.json \
  "${proxy_args[@]}" "$PW_IMAGE" bash -c "
    cd /w && { test -d node_modules/playwright || { npm init -y >/dev/null && npm i -s playwright@$PW_VERSION >/dev/null; }; } &&
    node /s/drive.mjs $*"
