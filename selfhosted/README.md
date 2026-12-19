# Peerview self-hosted

Pacchetto Docker per usare Peerview senza dipendere da servizi pubblici:

| Servizio | Cosa fa |
| --- | --- |
| `relay` | Relay di signaling: fa incontrare host e spettatori. Non salva nulla e vede solo messaggi cifrati. |
| `turn` | Server TURN (coturn): fa passare le connessioni quando la rete non permette quella diretta. |
| `web` | HTTPS automatico (Caddy) e pagina per guardare dal browser su `https://<dominio>/`. |

Serve un server raggiungibile da Internet (es. una VPS) con un dominio. Chi trasmette e chi guarda non devono aprire porte sul router: le porte servono solo sul server.

## Installazione

```bash
git clone https://github.com/RioNoir/peerview.git
cd peerview/selfhosted
./install.sh
```

Lo script chiede dominio, email e IP pubblico, genera una password TURN casuale, avvia i servizi e stampa i valori da inserire nell'app (Impostazioni › Selfhosted).

In alternativa: copia `.env.example` in `.env`, compilalo e lancia `docker compose up -d --build`.

## Porte sul server

- 80/tcp e 443/tcp+udp: HTTPS (pagina web e relay)
- 3478/tcp+udp: TURN
- 49160-49200/udp: traffico TURN (modificabile in `.env`)

## Note

- Il link d'invito creato in modalità Selfhosted contiene l'indirizzo del relay e porta gli spettatori da browser alla pagina del tuo server.
- Le credenziali TURN restano nell'app di chi trasmette: non finiscono nei link.
- In arrivo: SFU facoltativo, per inviare un solo flusso al server e farlo replicare a tutti gli spettatori.
