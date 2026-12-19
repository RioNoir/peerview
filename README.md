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
- `npm run dist:mac` / `dist:win` / `dist:linux`: pacchetti installabili in `app/release/`

Su macOS al primo avvio va concesso il permesso di registrazione dello schermo (Impostazioni di Sistema › Privacy e sicurezza). L'audio di sistema richiede macOS 14.2 o successivo.
