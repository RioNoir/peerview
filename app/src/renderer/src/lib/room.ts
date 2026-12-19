import { randomToken } from '../net/invite'

/** Stanza persistente: lo stesso link resta valido tra un avvio e l'altro finché non se ne genera uno nuovo. */
export interface RoomKeys {
  r: string
  k: string
}

const KEY = 'peerview.room'

export function loadRoomKeys(): RoomKeys {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const v = JSON.parse(raw) as RoomKeys
      if (typeof v.r === 'string' && typeof v.k === 'string') return v
    }
  } catch {
    // ignora e rigenera
  }
  return newRoomKeys()
}

export function newRoomKeys(): RoomKeys {
  const keys = { r: randomToken(16), k: randomToken(32) }
  localStorage.setItem(KEY, JSON.stringify(keys))
  return keys
}
