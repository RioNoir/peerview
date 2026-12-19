/**
 * Signaling relay for self-hosted Peerview.
 *
 * Implements only the part of the Nostr protocol (NIP-01) used by Trystero:
 * REQ / EVENT / CLOSE with `kinds` and `#x` tag filters, ephemeral events only
 * (kinds 20000-29999). Stores nothing: forwards to subscribers in real time.
 * Message contents are encrypted by the clients with the invite link key.
 */
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

const PORT = Number(process.env.PORT ?? 8080)
const MAX_MESSAGE = Number(process.env.MAX_MESSAGE_BYTES ?? 128 * 1024)
const MAX_SUBS = Number(process.env.MAX_SUBS_PER_CONNECTION ?? 32)
const MAX_TOPICS = 64
const RATE_PER_SEC = Number(process.env.MAX_MESSAGES_PER_SEC ?? 50)

/** @type {Map<import('ws').WebSocket, Map<string, {kinds: Set<number>, topics: Set<string>}>>} */
const clients = new Map()

const send = (ws, msg) => {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
}

const isEphemeral = (k) => Number.isInteger(k) && k >= 20000 && k < 30000

function handleReq(ws, subs, subId, filter) {
  if (typeof subId !== 'string' || subId.length > 128) return
  if (!subs.has(subId) && subs.size >= MAX_SUBS) {
    send(ws, ['CLOSED', subId, 'rate-limited: too many subscriptions'])
    return
  }
  const kinds = new Set((Array.isArray(filter?.kinds) ? filter.kinds : []).filter(isEphemeral))
  const topics = new Set((Array.isArray(filter?.['#x']) ? filter['#x'] : []).filter((t) => typeof t === 'string').slice(0, MAX_TOPICS))
  if (kinds.size === 0 || topics.size === 0) {
    send(ws, ['CLOSED', subId, 'restricted: only ephemeral events with an x tag are accepted'])
    return
  }
  subs.set(subId, { kinds, topics })
  // no history: end of stored events right away
  send(ws, ['EOSE', subId])
}

function handleEvent(ws, event) {
  const id = typeof event?.id === 'string' ? event.id : ''
  if (!isEphemeral(event?.kind) || !Array.isArray(event?.tags) || typeof event?.content !== 'string') {
    send(ws, ['OK', id, false, 'restricted: unsupported event'])
    return
  }
  const topic = event.tags.find((t) => Array.isArray(t) && t[0] === 'x')?.[1]
  if (typeof topic !== 'string') {
    send(ws, ['OK', id, false, 'restricted: missing x tag'])
    return
  }
  send(ws, ['OK', id, true, ''])
  for (const [other, subs] of clients) {
    for (const [subId, f] of subs) {
      if (f.kinds.has(event.kind) && f.topics.has(topic)) send(other, ['EVENT', subId, event])
    }
  }
}

const http = createServer((req, res) => {
  // plain response for health checks and for anyone opening the address in a browser
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
  res.end('Peerview relay is running\n')
})

const wss = new WebSocketServer({ server: http, maxPayload: MAX_MESSAGE })

wss.on('connection', (ws) => {
  const subs = new Map()
  clients.set(ws, subs)
  let windowStart = Date.now()
  let count = 0
  let alive = true
  ws.on('pong', () => (alive = true))
  const ping = setInterval(() => {
    if (!alive) return ws.terminate()
    alive = false
    ws.ping()
  }, 30_000)

  ws.on('message', (data) => {
    const now = Date.now()
    if (now - windowStart > 1000) {
      windowStart = now
      count = 0
    }
    if (++count > RATE_PER_SEC) {
      send(ws, ['NOTICE', 'rate-limited: too many messages'])
      return
    }
    let msg
    try {
      msg = JSON.parse(data.toString())
    } catch {
      return
    }
    if (!Array.isArray(msg)) return
    const [type, a, b] = msg
    if (type === 'REQ') handleReq(ws, subs, a, b)
    else if (type === 'EVENT') handleEvent(ws, a)
    else if (type === 'CLOSE' && typeof a === 'string') subs.delete(a)
  })

  ws.on('close', () => {
    clearInterval(ping)
    clients.delete(ws)
  })
})

http.listen(PORT, () => console.log(`Peerview relay listening on port ${PORT}`))
