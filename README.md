<p align="center">
  <img src="docs/images/icon.png" width="120" alt="Peerview logo">
</p>

<h1 align="center">Peerview</h1>

<p align="center">
  Peer-to-peer streaming of your screen, a window or a webcam.<br>
  No accounts, no servers to run, no ports to open.
</p>

<p align="center">
  <a href="https://github.com/RioNoir/peerview/releases"><img alt="Release" src="https://img.shields.io/github/v/release/RioNoir/peerview?include_prereleases&color=FFC53D"></a>
  <a href="https://github.com/RioNoir/peerview/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/RioNoir/peerview/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/RioNoir/peerview/actions/workflows/docker.yml"><img alt="Docker" src="https://github.com/RioNoir/peerview/actions/workflows/docker.yml/badge.svg"></a>
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-0E1013">
</p>

<p align="center">
  <img src="docs/images/studio.png" alt="Peerview studio window" width="900">
</p>

## Features

- **Share anything**: an entire screen, a single application window or a webcam / capture device.
- **Audio mixer**: system audio plus any number of microphones or audio inputs, each with volume, mute, level meter and local listening. Viewers hear 48 kHz stereo at up to 256 kbps.
- **Webcam overlay**: put your webcam in any corner of the stream, in three sizes, rectangular or round.
- **Chat**: host and viewers talk in the room, over the same encrypted peer-to-peer connections.
- **Full video control**: resolution up to 4K, 15–120 fps, bitrate per viewer, codec, smoothness vs sharpness, quality presets.
- **Encoded on the graphics card**: the dedicated one when there is one, or on the processor if you prefer. The bar at the bottom shows what is being used.
- **True source preview**: the preview is your local source, not the re-streamed feed. Pop it out in its own window or go fullscreen.
- **Viewer player**: controls over the video that hide by themselves, quality menu, picture in picture, keyboard shortcuts (K pause, M mute, F fullscreen, C chat), fullscreen in the device's own player on phones and tablets and optional image enhancement on the viewer's graphics card.
- **Remembers your setup**: source, audio inputs, quality, webcam and room settings come back at the next launch, and named templates save and reapply all of them.
- **Invite links**: viewers join from the desktop app (`peerview://`) or from any browser.
- **Private by design**: the room secret lives in the link fragment and never reaches any server; signaling is encrypted, media is encrypted by WebRTC, and viewers only accept video from the host's cryptographic identity.
- **Room control**: optional password, manual approval of who joins, viewer limit, kick.
- **No viewer limit**: the host serves the first viewers directly, then viewers with spare bandwidth relay the stream to each other.
- **Cloud or self-hosted**: use free public relays, or run the bundled Docker package (signaling relay, TURN server and viewer page) on your own server.

## Download

Get the latest build for your system from the [Releases page](https://github.com/RioNoir/peerview/releases):

| System | File |
| --- | --- |
| macOS (Apple silicon / Intel) | `Peerview-<version>-mac-arm64.dmg` / `Peerview-<version>-mac-x64.dmg` |
| Windows | `Peerview-<version>-windows-setup.exe` |
| Linux | `Peerview-<version>-linux-x86_64.AppImage` or `.deb` |

> The builds are not code-signed yet. On macOS right-click the app and choose **Open** the first time; on Windows choose **More info › Run anyway**.

### macOS permissions

Peerview needs **Screen & System Audio Recording** (System Settings › Privacy & Security). Camera and microphone are requested when you first use them. System audio capture requires macOS 14.2 or later.

## How to use

1. **Choose how to connect** on first launch: **Cloud** (public relays, nothing to install) or **Selfhosted** (your own server, see below).
2. **Pick a source** with *Change source*: a screen, a window or a webcam. Turn on *Also share system audio* if you want viewers to hear your computer.
3. **Tune quality** with a preset (Text, Balanced, Gaming, Max) or set resolution, frame rate and bitrate yourself.
4. **Add audio inputs** in the mixer and set their levels. Use the headphones button to listen to an input locally.
5. **Go live**, then **Copy link** and send it. Choose *App* for people who have Peerview, *Browser* for everyone else.
6. **Manage the room**: accept or reject join requests, remove viewers, and set a password or limit under *Room settings*.

To watch a stream, open an invite link, or click **Join** in the app and paste it.

## How it works

```
            encrypted signaling (public Nostr relays or your own relay)
   Host  ───────────────────────────────────────────────────────────  Viewers
     │                                                                   ▲
     └────────── WebRTC media, peer-to-peer (STUN / TURN) ───────────────┘
                 direct to the first viewers, then viewer → viewer relay tree
```

- WebRTC needs a short introduction between peers (signaling). Peerview uses [Trystero](https://github.com/dmotz/trystero) over public Nostr relays, or your own relay in Selfhosted mode. Messages are encrypted with the room secret, so relays see only ciphertext.
- Media flows directly between computers. Without a server in the middle the host uploads one stream per direct viewer (about 6 Mbps each at 1080p60), so beyond the *Served by your PC* limit, viewers forward the stream to other viewers.
- About 10% of networks (symmetric NAT, some mobile carriers) block direct connections. A TURN server fixes that: the self-hosted package includes one.

More details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Self-hosting

The Docker package runs everything Peerview needs on your own server: signaling relay, TURN server (coturn) and the browser viewer page with automatic HTTPS (Caddy). Images are published for `linux/amd64` and `linux/arm64`.

```bash
git clone https://github.com/RioNoir/peerview.git
cd peerview/selfhosted
./install.sh
```

The script asks for your domain, email and public IP, generates a TURN password, pulls and starts the containers and prints the values to enter in the app (*Settings › Selfhosted*). Full guide: [selfhosted/README.md](selfhosted/README.md).

| Image | Purpose |
| --- | --- |
| `ghcr.io/rionoir/peerview-relay` | Signaling relay (minimal Nostr subset, stores nothing) |
| `ghcr.io/rionoir/peerview-web` | Browser viewer page + HTTPS reverse proxy |
| `coturn/coturn` | TURN server |

## Development

Requirements: Node.js 22+ and npm.

```bash
cd app
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app with hot reload |
| `npm run build` | Type check and build into `app/out/` |
| `npm run dev:web` / `npm run build:web` | Browser viewer page (`viewer-web/`) |
| `npm run dist:mac` / `dist:win` / `dist:linux` | Installers in `app/release/` |
| `npm run icons` | Regenerate every icon from `brand/icon.svg` |

Test with two instances on one machine:

```bash
cd app && npm run build
PEERVIEW_PROFILE=host npx electron . --use-fake-device-for-media-stream
PEERVIEW_PROFILE=viewer npx electron . --use-fake-device-for-media-stream
```

### Project layout

| Folder | Contents |
| --- | --- |
| `app/` | Electron + React + TypeScript desktop app (host and viewer) |
| `viewer-web/` | Browser viewer page, reuses the app's viewer code |
| `selfhosted/` | Docker package: relay, TURN, viewer page |
| `brand/` | Logo, icon source, colors and fonts |
| `docs/` | Architecture notes and images |

### Releases and CI

| Workflow | Trigger | Output |
| --- | --- | --- |
| `ci.yml` | push / pull request | type check and builds |
| `desktop.yml` | tag `v*` or manual | macOS, Windows and Linux installers, attached to a draft GitHub release |
| `docker.yml` | push to `main`, tag `v*` | multi-arch images on GitHub Container Registry |
| `viewer-web.yml` | push to `main` | browser viewer page on GitHub Pages |

To publish a release: `git tag v0.2.0 && git push origin v0.2.0`, then review and publish the draft release.

Code signing is optional. Add these repository secrets to sign the builds: `CSC_LINK` and `CSC_KEY_PASSWORD` (certificate), plus `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` for macOS notarization.

## Roadmap

- Optional SFU in the self-hosted package (the host uploads a single stream)
- Single-application audio capture
- Signed and notarized builds

## License

[MIT](LICENSE)
