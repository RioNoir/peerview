#!/usr/bin/env sh
# Installazione guidata di Peerview self-hosted
set -eu
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker non è installato: https://docs.docker.com/engine/install/" >&2
  exit 1
fi

if [ ! -f .env ]; then
  printf "Dominio del server (es. peerview.esempio.it): "; read -r DOMAIN
  printf "Email per il certificato HTTPS: "; read -r EMAIL
  IP=$(curl -fsS https://api.ipify.org 2>/dev/null || true)
  printf "IP pubblico del server [%s]: " "$IP"; read -r IN_IP
  [ -n "$IN_IP" ] && IP=$IN_IP
  PASS=$(LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom | head -c 24)
  cat > .env <<ENV
DOMAIN=$DOMAIN
ACME_EMAIL=$EMAIL
PUBLIC_IP=$IP
TURN_USER=peerview
TURN_PASSWORD=$PASS
TURN_MIN_PORT=49160
TURN_MAX_PORT=49200
ENV
  echo "Creato .env"
fi

docker compose up -d --build
. ./.env
echo
echo "Peerview self-hosted è attivo. Nell'app scegli Selfhosted e inserisci:"
echo "  Indirizzo relay : wss://$DOMAIN/relay"
echo "  Server TURN     : turn:$DOMAIN:3478"
echo "  Utente TURN     : $TURN_USER"
echo "  Password TURN   : $TURN_PASSWORD"
echo
echo "Porte da aprire sul firewall del server: 80/tcp, 443/tcp+udp, 3478/tcp+udp, $TURN_MIN_PORT-$TURN_MAX_PORT/udp"
