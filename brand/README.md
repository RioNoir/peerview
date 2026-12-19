# Brand Peerview

| File | Uso |
| --- | --- |
| `mark.svg` | Simbolo (play di nodi) su fondo scuro |
| `icon.svg` | Icona dell'app, sorgente per tutte le icone degli eseguibili |
| `wordmark.svg` | Simbolo + nome |

## Colori

| Nome | Valore | Uso |
| --- | --- | --- |
| Giallo Peer | `#FFC53D` | Accento, pulsanti, logo su fondo scuro |
| Ambra | `#B7791F` | Logo e accenti su fondo chiaro |
| Notte | `#0E1013` | Sfondo dell'app |
| Nebbia | `#E6E8EB` | Testo |
| Segnale | `#3FB37F` | Connessione ok, livelli audio |
| Diretta | `#FF5A5F` | Stato in diretta |

## Caratteri

Space Grotesk per il nome e i titoli, Inter per l'interfaccia, JetBrains Mono per numeri e link.

## Rigenerare le icone

```bash
node brand/build-icons.mjs
```
Crea `app/build/icon.png`, `icon.icns`, `icon.ico` e la favicon della pagina web.
