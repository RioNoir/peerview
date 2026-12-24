/** Room chat. Messages travel on the encrypted data channels; the host checks and distributes them. */
export interface ChatMsg {
  [key: string]: string | number | boolean
  id: string
  /** peer ID of the author, set by the host */
  from: string
  name: string
  text: string
  /** host clock, ms */
  at: number
  host: boolean
}

export const MAX_CHAT_TEXT = 500
export const CHAT_HISTORY = 100

/** Text safe to show and forward: no control characters except new lines, limited length. */
export function cleanChatText(text: unknown): string {
  if (typeof text !== 'string') return ''
  return text
    .slice(0, MAX_CHAT_TEXT * 2)
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_CHAT_TEXT)
}

/** Allows short bursts, then slows a sender down. */
export class RateLimiter {
  private sent = new Map<string, number[]>()

  constructor(
    private max = 5,
    private windowMs = 5000
  ) {}

  allow(peerId: string): boolean {
    const now = Date.now()
    const recent = (this.sent.get(peerId) ?? []).filter((t) => now - t < this.windowMs)
    if (recent.length >= this.max) return false
    this.sent.set(peerId, [...recent, now])
    return true
  }

  forget(peerId: string): void {
    this.sent.delete(peerId)
  }
}
