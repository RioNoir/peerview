# Peerview

Peer-to-peer streaming of your screen, a single window or a webcam over WebRTC, with no server of your own and no ports to open on your router. Desktop app for macOS, Windows and Linux; viewers can watch from the app or from a browser.

Architecture and design decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Development

```bash
cd app
npm install
npm run dev
```

- `npm run build`: type check and build into `app/out/`
- `npm run dev:web` / `npm run build:web`: browser viewer page (`viewer-web/dist`)
- `npm run icons`: regenerate every icon from `brand/icon.svg`
- `npm run dist:mac` / `dist:win` / `dist:linux`: installable packages in `app/release/`

On macOS, screen recording permission must be granted on first launch (System Settings › Privacy & Security). In development the app shows up as "Electron" (or as the terminal it was launched from). System audio requires macOS 14.2 or later.

## Browser viewer page

The page in `viewer-web/` is deployed to GitHub Pages by `.github/workflows/viewer-web.yml` on every push to `main`. Enable it once under Settings › Pages › Source: GitHub Actions.

## Self-hosting

See [selfhosted/README.md](selfhosted/README.md) for the Docker package (signaling relay, TURN server and viewer page).
