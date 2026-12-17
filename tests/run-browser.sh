#!/usr/bin/env bash
set -euo pipefail
export WRANGLER_SEND_METRICS=false
export NUBIA_LOCAL_STATE=$(mktemp -d)
trap 'kill "${http:-}" "${https:-}" 2>/dev/null || true' EXIT
w=node_modules/.bin/wrangler
"$w" d1 migrations apply agenda-nubia --local --persist-to "$NUBIA_LOCAL_STATE"
wait_ready(){
  for i in {1..60}; do
    if curl -kfs "$1" >/dev/null; then return; fi
    sleep 1
  done
  tail -30 "$2"
  exit 1
}
"$w" dev --local --port 8787 --inspector-port 9231 --persist-to "$NUBIA_LOCAL_STATE" >"$NUBIA_LOCAL_STATE/http.log" 2>&1 &
http=$!
wait_ready http://localhost:8787/ "$NUBIA_LOCAL_STATE/http.log"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' -keyout "$NUBIA_LOCAL_STATE/local.key" -out "$NUBIA_LOCAL_STATE/local.crt" 2>/dev/null
"$w" dev --local --port 8790 --inspector-port 9240 --persist-to "$NUBIA_LOCAL_STATE" --local-protocol https --https-key-path "$NUBIA_LOCAL_STATE/local.key" --https-cert-path "$NUBIA_LOCAL_STATE/local.crt" >"$NUBIA_LOCAL_STATE/https.log" 2>&1 &
https=$!
wait_ready https://localhost:8790/ "$NUBIA_LOCAL_STATE/https.log"
node tests/browser.mjs
