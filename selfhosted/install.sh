#!/usr/bin/env sh
# Guided installation of self-hosted Peerview
set -eu
cd "$(dirname "$0")"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed: https://docs.docker.com/engine/install/" >&2
  exit 1
fi
if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose v2 is required: https://docs.docker.com/compose/install/" >&2
  exit 1
fi

if [ ! -f .env ]; then
  printf "Server domain (e.g. peerview.example.com): "; read -r DOMAIN
  printf "Email for the HTTPS certificate: "; read -r EMAIL
  IP=$(curl -fsS https://api.ipify.org 2>/dev/null || true)
  printf "Public IP of the server [%s]: " "$IP"; read -r IN_IP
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
PEERVIEW_VERSION=latest
ENV
  echo "Created .env"
fi

if [ "${1:-}" = "--build" ]; then
  # build the images from this repository
  docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
else
  docker compose pull
  docker compose up -d
fi
. ./.env
echo
echo "Self-hosted Peerview is running. In the app choose Selfhosted and enter:"
echo "  Relay address : wss://$DOMAIN/relay"
echo "  TURN server   : turn:$DOMAIN:3478"
echo "  TURN user     : $TURN_USER"
echo "  TURN password : $TURN_PASSWORD"
echo
echo "Ports to open on the server firewall: 80/tcp, 443/tcp+udp, 3478/tcp+udp, $TURN_MIN_PORT-$TURN_MAX_PORT/udp"
