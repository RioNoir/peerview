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
  [key: string]: string | number | null
  name: string
  proof: string | null
  /** quanti altri spettatori può rilanciare questo spettatore (0 = nessuno) */
  relaySlots: number
}

/** host → spettatore: da chi ricevere il flusso (null = direttamente dall'host) */
export interface RouteMsg {
  [key: string]: string | null
  parent: string | null
}

/** host → spettatore: inizia o smetti di rilanciare il flusso a un altro spettatore */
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
  relay: 'pv-relay'
}

export const DEFAULT_RELAY_SLOTS = 2 as const

export const MAX_NAME = 40

export function cleanName(name: unknown): string {
  const s = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''
  return s.slice(0, MAX_NAME) || 'Ospite'
}
