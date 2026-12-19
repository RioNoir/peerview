/** Identità della stanza: ID pubblico (128 bit) e chiave segreta (256 bit) nel frammento del link. */
export interface RoomIdentity {
  roomId: string
  secret: string
}

function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function createRoomIdentity(): RoomIdentity {
  return {
    roomId: b64url(crypto.getRandomValues(new Uint8Array(16))),
    secret: b64url(crypto.getRandomValues(new Uint8Array(32)))
  }
}

/** Il segreto sta dopo il #: non viene mai inviato ai relay né al server della pagina web. */
export function appLink(r: RoomIdentity): string {
  return `peerview://join/${r.roomId}#${r.secret}`
}

export function webLink(r: RoomIdentity, base: string): string {
  return `${base.replace(/\/$/, '')}/#${r.roomId}.${r.secret}`
}
