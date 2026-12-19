import { createUserIdentity, exportUserIdentity, importUserIdentity, type UserIdentity } from 'trystero'

const KEY = 'peerview.identity'
let cached: Promise<UserIdentity> | null = null

/**
 * Identità crittografica persistente dell'host. Il suo userId (derivato dalla
 * chiave pubblica) finisce nel link: gli spettatori accettano solo lui come host.
 */
export function hostIdentity(): Promise<UserIdentity> {
  cached ??= (async () => {
    const saved = localStorage.getItem(KEY)
    if (saved) {
      try {
        return await importUserIdentity(saved)
      } catch {
        // chiave corrotta: se ne genera una nuova
      }
    }
    const id = await createUserIdentity()
    localStorage.setItem(KEY, exportUserIdentity(id))
    return id
  })()
  return cached
}
