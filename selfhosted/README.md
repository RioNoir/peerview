# Self-hosted Peerview

Docker package to run Peerview without depending on public services:

| Service | What it does |
| --- | --- |
| `relay` | Signaling relay: lets hosts and viewers find each other. Stores nothing and only sees encrypted messages. |
| `turn` | TURN server (coturn): relays connections when the network does not allow a direct one. |
| `web` | Automatic HTTPS (Caddy) and the browser viewer page at `https://<domain>/`. |

You need a server reachable from the Internet (e.g. a VPS) with a domain name. Streamers and viewers still don't need to open any ports on their routers: ports are only needed on the server.

## Installation

```bash
git clone https://github.com/RioNoir/peerview.git
cd peerview/selfhosted
./install.sh
```

The script asks for domain, email and public IP, generates a random TURN password, pulls the published images, starts the services and prints the values to enter in the app (Settings › Selfhosted).

Alternatively: copy `.env.example` to `.env`, fill it in and run:

```bash
docker compose pull
docker compose up -d
```

## Images

| Image | Purpose |
| --- | --- |
| `ghcr.io/rionoir/peerview-relay` | Signaling relay |
| `ghcr.io/rionoir/peerview-web` | Viewer page + HTTPS (Caddy) |
| `coturn/coturn:4.7` | TURN server |

Images are built for `linux/amd64` and `linux/arm64` by GitHub Actions. Set `PEERVIEW_VERSION` in `.env` to pin a release (default `latest`).

To build the images from source instead of pulling them:

```bash
./install.sh --build
# or
docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build
```

## Updating

```bash
docker compose pull && docker compose up -d
```

## Checking it works

- `https://<domain>/healthz` answers `ok`
- `https://<domain>/relay` answers `Peerview relay is running`
- `docker compose logs -f` shows the logs of every service

## Server ports

- 80/tcp and 443/tcp+udp: HTTPS (viewer page and relay)
- 3478/tcp+udp: TURN
- 49160-49200/udp: TURN traffic (configurable in `.env`)

## Notes

- Invite links created in Selfhosted mode include the relay address and send browser viewers to your server's page.
- TURN credentials stay in the streamer's app: they never end up in links.
- Coming next: optional SFU, so the host sends a single stream to the server and it is replicated to every viewer.
- The TURN server only relays to public addresses (private ranges are denied) so it cannot be used to reach your internal network.
