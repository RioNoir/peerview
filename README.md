# Peerview

Streaming peer-to-peer di schermo, finestre e webcam via WebRTC, senza server propri e senza aprire porte sul router. App desktop per macOS, Windows e Linux.

Architettura e scelte: [docs/ARCHITETTURA.md](docs/ARCHITETTURA.md).

## Sviluppo

```bash
cd app
npm install
npm run dev
```

- `npm run build`: controllo dei tipi e build in `app/out/`
- `npm run dev:web` / `npm run build:web`: pagina per gli spettatori da browser (`viewer-web/dist`)
- `npm run dist:mac` / `dist:win` / `dist:linux`: pacchetti installabili in `app/release/`

Su macOS al primo avvio va concesso il permesso di registrazione dello schermo (Impostazioni di Sistema › Privacy e sicurezza). L'audio di sistema richiede macOS 14.2 o successivo.

## Pagina per il browser

La pagina in `viewer-web/` viene pubblicata su GitHub Pages dal workflow `.github/workflows/viewer-web.yml` a ogni push su `main`. Va attivato una volta: Settings › Pages › Source: GitHub Actions.
