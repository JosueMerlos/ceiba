#!/usr/bin/env bash
# Smoke check of the running environment, always through the proxy (same origin).
# Usage: ./infra/scripts/smoke.sh   (PROXY_PORT and MAILPIT_PORT for different ports)
set -euo pipefail

proxy="http://localhost:${PROXY_PORT:-8080}"
mailpit="http://localhost:${MAILPIT_PORT:-8025}"
failures=0

check() { # description, command...
  local description="$1"; shift
  if "$@" >/dev/null 2>&1; then echo "ok    $description"; else echo "FALLA $description"; failures=$((failures + 1)); fi
}
status_is() { [ "$(curl -s -o /dev/null -w '%{http_code}' "$2")" = "$1" ]; }
body_has() { curl -fsS "$2" | grep -q "$1"; }

check "GET /api/health -> 200"                    status_is 200 "$proxy/api/health"
check "GET /api/health -> {\"status\":\"ok\"}"    body_has '"status":"ok"' "$proxy/api/health"
check "GET /api/ready -> 200"                     status_is 200 "$proxy/api/ready"
# The key lookup runs against the database: a made-up key is refused, never an error.
bearer_is_refused() { [ "$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer cb_live_$(printf 'x%.0s' {1..32})" "$proxy/api/v1/auth/session")" = "401" ]; }
check "una clave de API inventada -> 401"          bearer_is_refused
check "GET / sirve el panel"                      body_has "Ceiba · Panel" "$proxy/"
check "GET /c/demo sirve booking"                 body_has "Ceiba · Reserva pública" "$proxy/c/demo"
header_has() { curl -fsSI "$2" | grep -qi "^$1"; }
check "GET / lleva la CSP bloqueante (panel)"       header_has "content-security-policy:" "$proxy/"
check "GET /api/health lleva nosniff y frame-ancestors"  bash -c "curl -fsSI '$proxy/api/health' | grep -qi '^x-content-type-options: nosniff' && curl -fsSI '$proxy/api/health' | grep -qi \"^content-security-policy: frame-ancestors 'none'\""
check "Mailpit UI accesible"                      status_is 200 "$mailpit/"

# The HMR websocket upgrade must pass through the proxy (101 Switching Protocols).
ws_status() { # url [host header]
  curl -s -o /dev/null -w '%{http_code}' --max-time 3 ${2:+-H "Host: $2"} \
    -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
    -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Sec-WebSocket-Protocol: vite-hmr' "$1" || true
}
check "HMR websocket del panel (101)"   [ "$(ws_status "$proxy/?token=smoke")" = "101" ]
check "HMR websocket de booking (101)"  [ "$(ws_status "$proxy/c/?token=smoke")" = "101" ]

# Back-office host. --resolve: the host's curl may not resolve *.localhost.
admin="http://admin.localhost:${PROXY_PORT:-8080}"
acurl() { curl --resolve "admin.localhost:${PROXY_PORT:-8080}:127.0.0.1" "$@"; }
admin_status_is() { [ "$(acurl -s -o /dev/null -w '%{http_code}' "$2")" = "$1" ]; }
admin_serves() { acurl -fsS "$admin$1" | grep -q "$2"; }
# The request must succeed: a failed one would not prove that the page is not there.
admin_does_not_serve() { local body; body=$(acurl -sS "$admin$1") && ! grep -q "$2" <<<"$body"; }
check "GET admin / sirve el back-office"           admin_serves / "Ceiba · Plataforma"
check "admin / lleva la CSP en modo reporte"       bash -c "curl -fsSI --resolve 'admin.localhost:${PROXY_PORT:-8080}:127.0.0.1' '$admin/' | grep -qi '^content-security-policy-report-only:'"
check "/sidekiq -> 404 en el panel"                status_is 404 "$proxy/sidekiq"
check "/flipper -> 404 en el panel"                status_is 404 "$proxy/flipper"
check "/sidekiq -> 404 en el back-office sin sesión" admin_status_is 404 "$admin/sidekiq"
check "/flipper -> 404 en el back-office sin sesión" admin_status_is 404 "$admin/flipper"
check "el host admin no sirve la reserva pública"  admin_does_not_serve /c/demo "Ceiba · Reserva pública"
check "HMR websocket del back-office (101)"        [ "$(ws_status "http://127.0.0.1:${PROXY_PORT:-8080}/?token=smoke" "admin.localhost:${PROXY_PORT:-8080}")" = "101" ]

[ "$failures" -eq 0 ] && echo "Todo en orden." || { echo "$failures verificación(es) fallaron."; exit 1; }
