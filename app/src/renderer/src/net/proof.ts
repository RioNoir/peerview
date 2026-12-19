/**
 * Password della stanza senza mai inviarla: lo spettatore dimostra di conoscerla
 * con un HMAC legato agli ID dei due peer (inutile se intercettato o riusato).
 */
const enc = new TextEncoder()

function b64url(buf: ArrayBuffer): string {
  let s = ''
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function derivePasswordKey(password: string, salt: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(`peerview|${salt}`), iterations: 300_000 },
    base,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  )
}

export async function makeProof(key: CryptoKey, hostPeerId: string, viewerPeerId: string): Promise<string> {
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(`${hostPeerId}|${viewerPeerId}`)))
}

export async function checkProof(key: CryptoKey, hostPeerId: string, viewerPeerId: string, proof: unknown): Promise<boolean> {
  if (typeof proof !== 'string') return false
  const expected = await makeProof(key, hostPeerId, viewerPeerId)
  if (expected.length !== proof.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ proof.charCodeAt(i)
  return diff === 0
}
