#!/bin/sh
# Mac / Linux: zistí IP počítača, zapíše ju do .env a spustí hru.
# Iná adresa:  ./start-docker.sh 192.168.1.50      Iný port:  HTTP_PORT=8080 ./start-docker.sh
set -eu
cd "$(dirname "$0")"
docker info >/dev/null 2>&1 || { echo "Docker nebeží. Zapni Docker Desktop a skús znova."; exit 1; }

IP="${1:-}"
if [ -z "$IP" ]; then
  if [ "$(uname)" = Darwin ]; then
    IF="$(route -n get default 2>/dev/null | awk '/interface:/{print $2}')"
    IP="$(ipconfig getifaddr "${IF:-en0}" 2>/dev/null || ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
  else
    IP="$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -1)"
    [ -n "$IP" ] || IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
  fi
fi
[ -n "$IP" ] || { echo "IP adresu som nezistil. Zadaj ju: ./start-docker.sh 192.168.1.50"; exit 1; }

touch .env
PORT="${HTTP_PORT:-$(sed -n 's/^HTTP_PORT=//p' .env | tail -1)}"; PORT="${PORT:-80}"
URL="http://$IP"; [ "$PORT" = 80 ] || URL="$URL:$PORT"
{ grep -vE '^(PUBLIC_URL|HTTP_PORT)=' .env || true; echo "PUBLIC_URL=$URL"; echo "HTTP_PORT=$PORT"; } > .env.tmp && mv .env.tmp .env
unset PUBLIC_URL; export HTTP_PORT="$PORT"

docker compose up -d --build --wait || { echo; echo "Posledné správy hry:"; docker compose logs --tail 15 hra; echo; echo "Nepodarilo sa spustiť. Ak je obsadený port $PORT: HTTP_PORT=8080 ./start-docker.sh"; exit 1; }
LOCAL="http://localhost"; [ "$PORT" = 80 ] || LOCAL="$LOCAL:$PORT"
echo; echo "  Telefóny:        $URL"; echo "  Veľká obrazovka: $LOCAL/tv"; echo "  Vypnutie:        docker compose down"; echo
if [ "$(uname)" = Darwin ]; then open "$LOCAL/tv" || true; elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$LOCAL/tv" >/dev/null 2>&1 || true; fi
grep -qE "^ACCESS_CODE=.{6,}" .env || echo "  Bez vstupného kódu. Na domácej Wi-Fi v poriadku, pred spustením tunela pridaj do .env riadok ACCESS_CODE=..."
