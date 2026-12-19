/**
 * Invito alla stanza. Tutto sta nel frammento (#) del link, che non viene mai
 * inviato a relay o server web.
 *
 * - r: ID stanza (128 bit casuali), usato per trovarsi sui relay
 * - k: segreto (256 bit), cifra il signaling: senza link nessuno può nemmeno vedere la stanza
 * - h: userId dell'host (derivato dalla sua chiave pubblica): gli spettatori accettano
 *      video e comandi solo da lui, anche se il link venisse inoltrato
 * - s: relay di signaling self-hosted (assente = relay pubblici)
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

/** Accetta un link peerview://, un link web o il solo token. */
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
