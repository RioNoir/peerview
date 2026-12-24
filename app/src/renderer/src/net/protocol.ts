/** Application messages exchanged over the encrypted WebRTC data channel. */

export interface HelloMsg {
  [key: string]: string | boolean | number
  v: 1
  roomName: string
  requiresPassword: boolean
  requireApproval: boolean
  salt: string
  /** the host supports chat (absent in older versions) */
  chat: boolean
}

export interface JoinRequest {
  [key: string]: string | number | null
  name: string
  proof: string | null
  /** how many other viewers this viewer can relay to (0 = none) */
  relaySlots: number
}

/** host → viewer: where to receive the stream from (null = directly from the host) */
export interface RouteMsg {
  [key: string]: string | null
  parent: string | null
}

/** host → viewer: start or stop relaying the stream to another viewer */
export interface RelayMsg {
  [key: string]: string | boolean
  child: string
  add: boolean
}

export type JoinStatus = 'accepted' | 'pending' | 'denied'

export type DenyReason = 'password' | 'full' | 'rejected' | 'kicked' | 'ended'

export interface JoinResponse {
  [key: string]: string | null
  status: JoinStatus
  reason: DenyReason | null
}

export interface StatusMsg {
  [key: string]: string | null
  status: 'accepted' | 'denied' | 'ended'
  reason: DenyReason | null
}

export const ACTIONS = {
  hello: 'pv-hello',
  join: 'pv-join',
  status: 'pv-status',
  route: 'pv-route',
  relay: 'pv-relay',
  quality: 'pv-quality',
  chatSend: 'pv-chat-send',
  chat: 'pv-chat'
}

/** viewer → its sender (host or relaying viewer) and host: preferred quality */
export interface QualityMsg {
  [key: string]: string
  quality: string
}

/** viewer → host: a chat message to distribute */
export interface ChatSendMsg {
  [key: string]: string
  text: string
}

export const DEFAULT_RELAY_SLOTS = 2 as const

export const MAX_NAME = 40

export function cleanName(name: unknown): string {
  const s = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''
  return s.slice(0, MAX_NAME) || 'Guest'
}
