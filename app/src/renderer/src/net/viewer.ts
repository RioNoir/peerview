import { createUserIdentity, joinRoom, type MessageAction, type RequestAction, type Room } from 'trystero'
import { ACTIONS, type DenyReason, type HelloMsg, type JoinRequest, type JoinResponse, type StatusMsg } from './protocol'
import { derivePasswordKey, makeProof } from './proof'
import { APP_ID, PUBLIC_STUN } from './config'
import type { Invite } from './invite'

export type ViewerState =
  | { kind: 'connecting' }
  | { kind: 'password'; roomName: string; wrong: boolean }
  | { kind: 'waiting'; roomName: string }
  | { kind: 'watching'; roomName: string }
  | { kind: 'ended'; reason: DenyReason | 'not-found' | 'host-left' }

const DENY_TEXT: Record<DenyReason | 'not-found' | 'host-left', string> = {
  password: 'Password errata.',
  full: 'La stanza è piena.',
  rejected: "L'host non ti ha fatto entrare.",
  kicked: "L'host ti ha rimosso dalla stanza.",
  ended: 'La diretta è terminata.',
  'not-found': 'Host non trovato: la diretta non è attiva o il link non è più valido.',
  'host-left': "L'host si è disconnesso."
}

export function describeEnd(reason: DenyReason | 'not-found' | 'host-left'): string {
  return DENY_TEXT[reason]
}

/**
 * Lato spettatore: entra nella stanza, si presenta all'host (verificato tramite
 * il suo userId nel link) e riceve il flusso.
 */
export class ViewerSession {
  private room: Room | null = null
  private join!: RequestAction<JoinRequest, JoinResponse>
  private hostPeerId: string | null = null
  private hello: HelloMsg | null = null
  private state: ViewerState = { kind: 'connecting' }
  private timeout: ReturnType<typeof setTimeout> | null = null
  private password: string | null = null
  private joining = false
  private stopped = false

  onState: (s: ViewerState) => void = () => undefined
  onStream: (s: MediaStream | null) => void = () => undefined

  constructor(
    private invite: Invite,
    private name: string
  ) {}

  async start(): Promise<void> {
    // Identità nuova a ogni ingresso: uscire e rientrare crea un peer pulito
    const identity = await createUserIdentity()
    if (this.stopped) return
    const room = joinRoom(
      {
        appId: APP_ID,
        password: this.invite.k,
        identity,
        rtcConfig: { iceServers: PUBLIC_STUN },
        relayConfig: this.invite.s ? { urls: this.invite.s } : undefined
      },
      this.invite.r
    )
    this.room = room
    const hello: MessageAction<HelloMsg> = room.makeAction<HelloMsg>(ACTIONS.hello)
    const status: MessageAction<StatusMsg> = room.makeAction<StatusMsg>(ACTIONS.status)
    this.join = room.makeAction<JoinRequest, JoinResponse>(ACTIONS.join, { kind: 'request' })

    // Solo i messaggi firmati dall'host del link contano
    hello.onMessage((msg, ctx) => {
      if (ctx.userId !== this.invite.h) return
      this.hostPeerId = ctx.peerId
      this.hello = msg
      if (this.timeout) clearTimeout(this.timeout)
      if (this.state.kind === 'connecting' || (this.state.kind === 'password' && !msg.requiresPassword)) void this.requestJoin()
    })
    status.onMessage((msg, ctx) => {
      if (ctx.userId !== this.invite.h) return
      if (msg.status === 'accepted') this.set({ kind: 'watching', roomName: this.roomName() })
      else this.end(msg.reason ?? 'ended')
    })
    room.onPeerStream((stream, ctx) => {
      if (ctx.userId !== this.invite.h) return
      this.onStream(stream)
      if (this.state.kind !== 'watching') this.set({ kind: 'watching', roomName: this.roomName() })
    })
    room.onPeerLeave(({ peerId }) => {
      if (peerId === this.hostPeerId) this.end('host-left')
    })

    this.timeout = setTimeout(() => {
      if (!this.hostPeerId) this.end('not-found')
    }, 30_000)
  }

  submitPassword(pw: string): void {
    this.password = pw
    void this.requestJoin()
  }

  async leave(): Promise<void> {
    this.stopped = true
    if (this.timeout) clearTimeout(this.timeout)
    this.onStream(null)
    await this.room?.leave()
    this.room = null
  }

  private roomName(): string {
    return this.hello?.roomName || 'Diretta'
  }

  private async requestJoin(): Promise<void> {
    if (!this.hello || !this.hostPeerId || !this.room || this.joining) return
    if (this.hello.requiresPassword && this.password === null) {
      this.set({ kind: 'password', roomName: this.roomName(), wrong: false })
      return
    }
    this.joining = true
    try {
      let proof: string | null = null
      if (this.hello.requiresPassword && this.password !== null) {
        const key = await derivePasswordKey(this.password, `${this.invite.r}|${this.hello.salt}`)
        const self = await this.room.getSelf()
        proof = await makeProof(key, this.hostPeerId, self.peerId)
      }
      const res = await this.join.request({ name: this.name, proof }, { target: this.hostPeerId, timeoutMs: 15_000 })
      if (res.status === 'accepted') this.set({ kind: 'watching', roomName: this.roomName() })
      else if (res.status === 'pending') this.set({ kind: 'waiting', roomName: this.roomName() })
      else if (res.reason === 'password') {
        this.password = null
        this.set({ kind: 'password', roomName: this.roomName(), wrong: true })
      } else this.end(res.reason ?? 'rejected')
    } catch {
      this.end('not-found')
    } finally {
      this.joining = false
    }
  }

  private end(reason: DenyReason | 'not-found' | 'host-left'): void {
    if (this.state.kind === 'ended') return
    this.set({ kind: 'ended', reason })
    void this.leave()
  }

  private set(s: ViewerState): void {
    this.state = s
    this.onState(s)
  }
}
