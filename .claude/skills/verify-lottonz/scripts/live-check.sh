#!/usr/bin/env bash
# Read-only checks of production. GET only: no sign-in, no forms, no /ask (it spends the box's model budget).
# Usage: live-check.sh        (LIVE_WEB / LIVE_API to override; evidence -> $VERIFY_OUT/live-<ts>/)
set -uo pipefail
. "$(dirname "$0")/common.sh"
WEB="${LIVE_WEB:-https://lottonz.jncrd.dev}"; API="${LIVE_API:-https://lottonz-api.jncrd.dev}"
D="$VERIFY_OUT/live-$(date -u +%Y%m%dT%H%M%SZ)"; mkdir -p "$D"; fail=0
get() { curl -s --max-time 20 -D "$D/$1.headers" -o "$D/$1.body" -w '%{http_code}' "$2"; }
s=$(get web "$WEB/");          [ "$s" = 200 ] && grep -q 'LottoNz' "$D/web.body" && echo "ok    $WEB/ 200 LottoNz" || { echo "FAIL  $WEB/ status $s"; fail=1; }
grep -qi '^content-security-policy:.*lottonz-api.jncrd.dev' "$D/web.headers" && echo "ok    CSP allows the API" || { echo "FAIL  CSP header missing the API"; fail=1; }
s=$(get results "$WEB/results.json")
n=$(python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));print(len(d), d[0]["date"])' "$D/results.body" 2>/dev/null)
[ "$s" = 200 ] && [ -n "$n" ] && echo "ok    results.json $n (draws, newest)" || { echo "FAIL  results.json status $s"; fail=1; }
s=$(get health "$API/health")
python3 - "$D/health.body" 2>/dev/null <<'PY' && [ "$s" = 200 ] || { echo "FAIL  $API/health status $s $(head -c 200 "$D/health.body" 2>/dev/null)"; fail=1; }
import json, sys
j = json.load(open(sys.argv[1]))
print(f"ok    API health {j['status']} v{j.get('version')} draws={j['draws_loaded']} latest={j['latest_draw']} stale={j['stale']}")
sys.exit(0 if j["status"] == "ok" else 1)
PY
echo "evidence: $D"; exit $fail
