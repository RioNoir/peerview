/**
 * Room invite. Everything lives in the link fragment (#), which is never sent
 * to relays or web servers.
 *
 * - r: room ID (128 random bits), used to meet on the relays
 * - k: secret (256 bits), encrypts signaling: without the link nobody can even see the room
 * - h: host userId (derived from its public key): viewers accept video and
 *      commands only from this peer, even if the link is forwarded
 * - s: self-hosted signaling relay (absent = public relays)
 */
export interface Invite {
  v: 1
  r: string
  k: string
  h: string
  s?: string[]
}

export const WEB_VIEWER_BASE = 'https://rionoir.github.io/peerview'

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function b64urlDecode(text: string): string {
  const pad = text.length % 4 ? '='.repeat(4 - (text.length % 4)) : ''
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad)
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

export function randomToken(bytes: number): string {
  const arr = crypto.getRandomValues(new Uint8Array(bytes))
  let s = ''
  for (const b of arr) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function encodeInvite(inv: Invite): string {
  return b64urlEncode(JSON.stringify(inv))
}

export function appLink(inv: Invite): string {
  return `peerview://join#${encodeInvite(inv)}`
}

export function webLink(inv: Invite, base = WEB_VIEWER_BASE): string {
  return `${base.replace(/\/$/, '')}/#${encodeInvite(inv)}`
}

/** Accepts a peerview:// link, a web link or the bare token. */
export function parseInvite(input: string): Invite | null {
  const raw = input.trim()
  const token = raw.includes('#') ? raw.slice(raw.indexOf('#') + 1) : raw
  try {
    const inv = JSON.parse(b64urlDecode(token)) as Partial<Invite>
    if (inv.v !== 1 || typeof inv.r !== 'string' || typeof inv.k !== 'string' || typeof inv.h !== 'string') return null
    if (inv.r.length < 16 || inv.k.length < 32) return null
    if (inv.s && (!Array.isArray(inv.s) || !inv.s.every((u) => typeof u === 'string' && /^wss?:\/\//.test(u)))) return null
    return { v: 1, r: inv.r, k: inv.k, h: inv.h, s: inv.s }
  } catch {
    return null
  }
}
