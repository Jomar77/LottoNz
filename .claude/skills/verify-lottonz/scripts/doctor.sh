#!/usr/bin/env bash
# Read-only: is the current run's stack ours, up, on this checkout, and usable?
# Usage: doctor.sh            (VERIFY_RUN=<dir> to check a specific run)
set -uo pipefail
. "$(dirname "$0")/common.sh"
load_run
fail=0
ok()  { echo "ok    $*"; }
bad() { echo "FAIL  $*"; fail=1; }

echo "run $RUN (launched from $GIT_SHA, checkout now $(git -C "$REPO" rev-parse --short HEAD))"

[ "$(docker inspect -f '{{.State.Running}}' "$API_CT" 2>/dev/null)" = true ] \
  && ok "API container $API_CT running" || bad "API container $API_CT not running"

h="$(curl -sf "$API_URL/health")" || h=""
want="$(python3 -c 'import json,sys;print(len(json.load(open(sys.argv[1]))))' "$SCRATCH/data/results.json")"
got="$(echo "$h" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("draws_loaded"))' 2>/dev/null)"
[ "$got" = "$want" ] && ok "API /health draws_loaded=$got matches this run's results.json ($h)" \
  || bad "API /health draws_loaded=$got, run's results.json has $want ($h)"

acao="$(curl -s -o /dev/null -D - -H "Origin: $WEB_URL" "$API_URL/health" | tr -d '\r' | grep -i '^access-control-allow-origin:' | cut -d' ' -f2)"
[ "$acao" = "$WEB_URL" ] && ok "API allows CORS from $WEB_URL" || bad "API CORS allow-origin is '$acao', want $WEB_URL"

[ -n "${WEB_PID:-}" ] && kill -0 "$WEB_PID" 2>/dev/null && ok "vite preview pid ${WEB_PID:-} alive" || bad "vite preview pid ${WEB_PID:-none} gone"
curl -sf "$WEB_URL/" | grep -q '<title>[^<]*LottoNz' && ok "$WEB_URL serves the LottoNz page" || bad "$WEB_URL does not serve LottoNz"
grep -rqF "$API_URL" "$SCRATCH/dist/assets" && ok "built bundle calls $API_URL" || bad "built bundle does not reference $API_URL"
curl -sf "$LLM_URL/" | grep -q verify-lottonz && ok "stub model answers at $LLM_URL" || bad "no stub model at $LLM_URL"
shown=off; grep -rqF 'Ask the draws' "$SCRATCH/dist/assets" && shown=on
[ "$shown" = "$ASK" ] && ok "Ask box is $shown in the bundle, as launched" || bad "Ask box is $shown in the bundle, launched with ask $ASK"
exit $fail
