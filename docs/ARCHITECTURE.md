# Peerview architecture

Peerview is a desktop app (macOS, Windows, Linux) that streams a screen, a single window or a webcam peer-to-peer over WebRTC, with system audio and microphone, without any server of your own and without opening ports on your router.

## Components

| Folder | Contents | Status |
| --- | --- | --- |
| `app/` | Electron + TypeScript + React desktop app (host and viewer). Networking lives in `app/src/renderer/src/net/` | working |
| `viewer-web/` | Static page to watch from a browser (GitHub Pages or self-hosted), reuses the app's viewer code | working |
| `selfhosted/` | Docker package: signaling relay, TURN server (coturn), viewer page with HTTPS (Caddy) | working; SFU to do |
| `brand/` | Logo, app icon source, colors and fonts | done |

## Network modes (chosen on first launch)

- **Cloud**: no Peerview server. Signaling goes through public relays (Nostr, via Trystero) with encrypted messages; NAT traversal uses public STUN servers. Roughly 10% of connections (symmetric NATs, some mobile networks) may fail without TURN.
- **Selfhosted**: the user points the app to their own Docker package, which provides a signaling relay (a minimal, memoryless subset of the Nostr protocol), a TURN server and the viewer web page. Connections always go through, even behind difficult NATs.

## Delivering the stream to viewers

WebRTC is point-to-point: without a server every viewer has its own connection, and the browser encodes and sends the video once per connection. The host's upload bandwidth and CPU grow with the number of viewers (about 6 Mbps per viewer at 1080p60).

To avoid a fixed limit:

1. **Direct**: the host serves the first viewers directly (configurable, default 4).
2. **Relay tree (Cloud mode)**: beyond that, viewers with free slots forward the stream to other viewers. Each hop adds a little latency and a re-encode. When a node leaves, its children are re-attached.
3. **SFU (Selfhosted mode, to do)**: the host sends a single stream (with simulcast) to the server, which replicates it to everyone. The most stable option for large rooms.

## Room and security

- The invite link carries everything in the `#` fragment (never sent to relays or web servers): room ID (128 bits), secret key (256 bits) that encrypts signaling (AES-GCM, key derived with PBKDF2), the host userId derived from its public key and, in Selfhosted mode, the relay address.
- Viewers accept video and commands only from the peer that proves it owns the host key (identity verified against the DTLS certificate by Trystero), so a forwarded link cannot be used to impersonate the host.
- Optional password: the viewer sends an HMAC bound to both peer IDs, never the password itself; the host never writes it to disk.
- Optional manual approval: the host sees who asks to join and accepts or rejects them.
- Configurable viewer limit (0 = no limit).
- WebRTC media is always encrypted (DTLS-SRTP); end-to-end encryption with Insertable Streams will be evaluated for SFU mode.

## Capture

- Screens and windows: `desktopCapturer` + `setDisplayMediaRequestHandler` in the main process, with the source picked in Peerview's own UI.
- System audio: `audio: 'loopback'`. macOS requires 14.2+ (CoreAudio Tap) and the `NSAudioCaptureUsageDescription` key. Single-app audio is not natively available in Electron and will need a native module per OS.
- Webcam and microphone: `getUserMedia`.
- Mixer: Web Audio API (gain and level meter per input), a single outgoing audio track.
- The preview shows the local source stream, not the stream viewers receive.

## Viewers

- Desktop app: `peerview://join#<invite>` link.
- Browser: `https://<viewer-page>/#<invite>`, a static page with no backend.

## Local testing with two instances

```bash
cd app && npm run build
PEERVIEW_PROFILE=host npx electron . --use-fake-device-for-media-stream
PEERVIEW_PROFILE=viewer npx electron . --use-fake-device-for-media-stream
```
