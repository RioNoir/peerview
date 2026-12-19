import { randomToken } from '../net/invite'

/** Persistent room: the same link stays valid across restarts until a new one is generated. */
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
    // ignore and regenerate
  }
  return newRoomKeys()
}

export function newRoomKeys(): RoomKeys {
  const keys = { r: randomToken(16), k: randomToken(32) }
  localStorage.setItem(KEY, JSON.stringify(keys))
  return keys
}
