import { defaultRelayUrls } from 'trystero'

export const APP_ID = 'io.github.rionoir.peerview/v1'

export type NetworkMode = 'cloud' | 'selfhosted'

export interface NetworkConfig {
  mode: NetworkMode
  /** relay di signaling del pacchetto self-hosted, es. wss://peerview.miodominio.it/relay */
  relayUrl: string
  turnUrl: string
  turnUsername: string
  turnCredential: string
}

const KEY = 'peerview.network'

export const PUBLIC_STUN: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
]

export function loadNetworkConfig(): NetworkConfig | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as NetworkConfig) : null
  } catch {
    return null
  }
}

export function saveNetworkConfig(c: NetworkConfig): void {
  localStorage.setItem(KEY, JSON.stringify(c))
}

export function relayUrls(c: NetworkConfig): string[] | undefined {
  return c.mode === 'selfhosted' && c.relayUrl ? [c.relayUrl] : undefined
}

/** Pagina web per gli spettatori: quella del pacchetto self-hosted (stesso dominio del relay) o GitHub Pages. */
export function webBase(c: NetworkConfig, fallback: string): string {
  if (c.mode !== 'selfhosted' || !c.relayUrl) return fallback
  try {
    const u = new URL(c.relayUrl)
    return `${u.protocol === 'ws:' ? 'http:' : 'https:'}//${u.host}`
  } catch {
    return fallback
  }
}

export function iceServers(c: NetworkConfig): RTCIceServer[] {
  const servers = [...PUBLIC_STUN]
  if (c.mode === 'selfhosted' && c.turnUrl) {
    servers.push({ urls: c.turnUrl.split(',').map((u) => u.trim()), username: c.turnUsername, credential: c.turnCredential })
  }
  return servers
}

export { defaultRelayUrls }
