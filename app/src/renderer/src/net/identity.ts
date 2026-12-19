import { createUserIdentity, exportUserIdentity, importUserIdentity, type UserIdentity } from 'trystero'

const KEY = 'peerview.identity'
let cached: Promise<UserIdentity> | null = null

/**
 * Persistent cryptographic identity of the host. Its userId (derived from the
 * public key) goes into the invite link: viewers accept only this peer as host.
 */
export function hostIdentity(): Promise<UserIdentity> {
  cached ??= (async () => {
    const saved = localStorage.getItem(KEY)
    if (saved) {
      try {
        return await importUserIdentity(saved)
      } catch {
        // corrupted key: generate a new one
      }
    }
    const id = await createUserIdentity()
    localStorage.setItem(KEY, exportUserIdentity(id))
    return id
  })()
  return cached
}
