/** Messaggi applicativi scambiati sul canale dati cifrato di WebRTC. */

export interface HelloMsg {
  [key: string]: string | boolean | number
  v: 1
  roomName: string
  requiresPassword: boolean
  requireApproval: boolean
  salt: string
}

export interface JoinRequest {
  [key: string]: string | null
  name: string
  proof: string | null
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
  status: 'pv-status'
} as const

export const MAX_NAME = 40

export function cleanName(name: unknown): string {
  const s = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''
  return s.slice(0, MAX_NAME) || 'Ospite'
}
