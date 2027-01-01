#!/usr/bin/env bash
# Drive the API over HTTP the way the frontend and uptime monitor call it. Evidence -> $RUN/api/.
# Usage: api.sh
set -uo pipefail
. "$(dirname "$0")/common.sh"
load_run
D="$RUN/api"; mkdir -p "$D"; fail=0
# call <name> <path> -> saves body + status, echoes status
call() { curl -s -o "$D/$1.json" -w '%{http_code}' -H "Origin: $WEB_URL" "$API_URL$2" > "$D/$1.status"; cat "$D/$1.status"; }
# expect <name> <python expr over j (json body) and s (status)> <description>
expect() {
  if python3 - "$D/$1.json" "$(cat "$D/$1.status")" "$2" <<'PY'
import json, sys
body, s, expr = sys.argv[1], int(sys.argv[2]), sys.argv[3]
j = json.load(open(body))
sys.exit(0 if eval(expr) else 1)
PY
  then echo "ok    $1: $3"; else echo "FAIL  $1: $3 (status $(cat "$D/$1.status"), body $(head -c 300 "$D/$1.json"))"; fail=1; fi
}

call health /health >/dev/null
expect health 's == 200 and j["status"] == "ok" and j["draws_loaded"] > 0 and j["latest_draw"]' "health ok with draws and latest_draw"

call weighted-a '/predict/weighted?count=3&lean=left&spread=tight&seed=7' >/dev/null
call weighted-b '/predict/weighted?count=3&lean=left&spread=tight&seed=7' >/dev/null
# A ticket meets lean=left (>=4 numbers <=20), spread=tight (max-min <=20), no consecutive pair, or says it doesn't.
expect weighted-a 's == 200 and len(j["tickets"]) == 3 and all(len(set(t["main_numbers"])) == 6 and t["constraint_satisfied"] == (sum(n <= 20 for n in t["main_numbers"]) >= 4 and t["spread"] <= 20 and not t["has_consecutive"]) for t in j["tickets"])' "3 tickets, constraint_satisfied honest for lean=left spread=tight"
expect weighted-b "j['tickets'] == json.load(open('$D/weighted-a.json'))['tickets']" "same seed, same tickets"

call strategies '/predict/strategies?count=5&seed=1' >/dev/null
expect strategies 's == 200 and sorted(x["strategy"] for x in j["sets"]) == sorted(["burst_volatility","mean_reversion","momentum_carry","balanced_hybrid","lean_bias"])' "all 5 strategies"

call sw '/predict/strategies/weighted?strategies=burst_volatility,mean_reversion&lean=middle&spread=wide&consecutive=true&seed=1' >/dev/null
expect sw 's == 200 and [x["strategy"] for x in j["sets"]] == ["burst_volatility","mean_reversion"] and j["metadata"]["applied_filters"]["spread"] == "wide"' "weighted subset in order, filters echoed"

call both '/predict/strategies/weighted?count=2&strategies=lean_bias' >/dev/null
expect both 's == 422' "count + strategies together is 422"

if [ "$ASK" = on ]; then
  Q="how%20often%20has%207%20come%20up%20since%202024%20run%20$(date +%s)"   # new words each time, so the first call is never cached
  call ask-miss "/ask?q=$Q" >/dev/null
  expect ask-miss "s == 200 and j['cached'] is False and j['answer'] and j['data']['tool'] == 'number_stats' and j['data']['result']['times_drawn'] == sum(7 in d['numbers'] for d in json.load(open('$SCRATCH/data/results.json')) if d['date'] >= '2024')" "answer carries the real count behind it"
  call ask-hit "/ask?q=${Q^^}%3F" >/dev/null
  expect ask-hit "s == 200 and j['cached'] is True and j['data'] == json.load(open('$D/ask-miss.json'))['data']" "same question in capitals with a ? comes from the cache"
  call ask-down '/ask?q=model%20down%20please' >/dev/null
  expect ask-down 's == 503 and "unavailable" in j["detail"]' "failing model is a 503, not an answer"
  call ask-short '/ask?q=hi' >/dev/null
  expect ask-short 's == 422' "question under 3 characters is 422"
else
  call ask '/ask?q=which%20number%20is%20most%20common' >/dev/null
  expect ask 's == 503 and "switched off" in j["detail"]' "/ask is off without ASK_ENABLED=true"
fi

# Data reload: drop the newest draw via temp file + rename (how the box updates it), expect /health to follow, then restore.
F="$SCRATCH/data/results.json"; before="$(python3 -c 'import json,sys;print(len(json.load(open(sys.argv[1]))))' "$F")"
cp "$F" "$D/results.original.json"
python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));json.dump(d[1:],open(sys.argv[2],"w"))' "$F" "$F.tmp" && mv "$F.tmp" "$F"
call reload-after-drop /health >/dev/null
expect reload-after-drop "j['draws_loaded'] == $before - 1" "API reloaded the replaced file ($before -> $((before-1)) draws) with no restart"
cp "$D/results.original.json" "$F.tmp" && mv "$F.tmp" "$F"
call reload-restored /health >/dev/null
expect reload-restored "j['draws_loaded'] == $before" "restored file reloaded ($before draws)"
exit $fail
