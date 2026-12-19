# Peerview, architettura

Peerview è un'app desktop (macOS, Windows, Linux) per trasmettere in peer-to-peer via WebRTC lo schermo, una finestra o una webcam, con audio di sistema e microfono, senza server propri e senza aprire porte sul router.

## Componenti

| Cartella | Cosa contiene | Stato |
| --- | --- | --- |
| `app/` | App desktop Electron + TypeScript + React (host e spettatore). La logica di rete è in `app/src/renderer/src/net/` | funzionante |
| `viewer-web/` | Pagina statica per guardare dal browser (GitHub Pages o self-hosted), riusa il codice dello spettatore dell'app | funzionante |
| `selfhosted/` | Pacchetto Docker: relay di signaling, TURN (coturn), pagina viewer con HTTPS (Caddy) | funzionante; SFU da fare |

## Modalità di rete (scelta al primo avvio)

- **Cloud**: nessun server di Peerview. Il signaling passa da relay pubblici (Nostr / tracker BitTorrent, via Trystero) con messaggi cifrati; NAT traversal con STUN pubblici. Circa il 10% delle connessioni (NAT simmetrici, alcune reti mobili) può fallire senza TURN.
- **Selfhosted**: l'utente indica l'indirizzo del proprio pacchetto Docker, che fornisce un relay di signaling (sottoinsieme minimale del protocollo Nostr, senza memoria), un server TURN e la pagina web. Le connessioni passano sempre, anche dietro NAT difficili.

## Distribuzione del flusso agli spettatori

WebRTC è punto-punto: senza server ogni spettatore ha una connessione propria e il browser codifica e invia il video una volta per connessione. Banda in upload e CPU dell'host crescono con il numero di spettatori (circa 6 Mbps a persona a 1080p60).

Per non mettere limiti fissi:

1. **Diretto**: l'host serve direttamente i primi spettatori finché la banda misurata lo permette.
2. **Albero di relay (modalità Cloud)**: oltre quella soglia, gli spettatori con upload sufficiente inoltrano il flusso ad altri spettatori. Ogni salto aggiunge un po' di latenza e un passaggio di ricodifica. Se un nodo esce, i suoi figli vengono ricollegati.
3. **SFU (modalità Selfhosted)**: l'host invia un solo flusso (con simulcast) al server, che lo replica a tutti. È la soluzione più stabile per stanze grandi.

## Stanza e sicurezza

- Il link d'invito porta tutto nel frammento `#` (mai inviato a relay o server web): ID stanza (128 bit), chiave segreta (256 bit) che cifra il signaling (AES-GCM, chiave derivata con PBKDF2), userId dell'host derivato dalla sua chiave pubblica e, in modalità Selfhosted, l'indirizzo del relay.
- Gli spettatori accettano video e comandi solo dal peer che dimostra di possedere la chiave dell'host (identità verificata contro il certificato DTLS da Trystero), quindi un link inoltrato non permette di impersonare l'host.
- Password facoltativa: lo spettatore invia un HMAC legato agli ID dei due peer, mai la password; l'host non la salva su disco.
- Approvazione manuale facoltativa: l'host vede chi chiede di entrare e accetta o rifiuta.
- Limite spettatori impostabile (0 = nessun limite).
- I media WebRTC sono sempre cifrati (DTLS-SRTP); in modalità SFU si valuterà la cifratura end-to-end con Insertable Streams.

## Cattura

- Schermo e finestre: `desktopCapturer` + `setDisplayMediaRequestHandler` nel processo main, scelta della sorgente nell'interfaccia di Peerview.
- Audio di sistema: `audio: 'loopback'`. Su macOS serve la 14.2+ (CoreAudio Tap) e la chiave `NSAudioCaptureUsageDescription`. L'audio di una singola app non è disponibile nativamente in Electron: richiederà un modulo nativo per sistema operativo (fase successiva).
- Webcam e microfono: `getUserMedia`.
- Mixer: Web Audio API (guadagno e vu-meter per ingresso), un'unica traccia audio in uscita.
- L'anteprima mostra lo stream locale della sorgente, non quello ricevuto dagli spettatori.

## Spettatori

- App desktop: link `peerview://join#<invito>`.
- Browser: `https://<pagina-viewer>/#<invito>`, pagina statica senza backend.

## Test locale con due istanze

```bash
cd app && npm run build
PEERVIEW_PROFILE=host npx electron . --use-fake-device-for-media-stream
PEERVIEW_PROFILE=viewer npx electron . --use-fake-device-for-media-stream
```
