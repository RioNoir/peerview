import { createUserIdentity, joinRoom, type MessageAction, type RequestAction, type Room } from 'trystero'
import {
  ACTIONS,
  cleanName,
  DEFAULT_RELAY_SLOTS,
  type ChatSendMsg,
  type DenyReason,
  type HelloMsg,
  type JoinRequest,
  type JoinResponse,
  type RelayMsg,
  type QualityMsg,
  type RouteMsg,
  type StatusMsg
} from './protocol'
import { CHAT_HISTORY, cleanChatText, type ChatMsg } from './chat'
import { StreamPeerConnection } from './peer'
import { tuneForContent } from '../lib/content'
import { applySendOptions, isQuality, type ViewerQuality } from './quality'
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
  password: 'Wrong password.',
  full: 'The room is full.',
  rejected: 'The host did not let you in.',
  kicked: 'The host removed you from the room.',
  ended: 'The stream has ended.',
  'not-found': 'Host not found: the stream is not live or the link is no longer valid.',
  'host-left': 'The host disconnected.'
}

export function describeEnd(reason: DenyReason | 'not-found' | 'host-left'): string {
  return DENY_TEXT[reason]
}

/**
 * Viewer side: joins the room, introduces itself to the host (verified through
 * its userId in the link) and receives the stream.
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
  /** peer to accept the stream from: the host or the viewer the host assigned */
  private source: string | null = null
  private streams = new Map<string, MediaStream>()
  private current: MediaStream | null = null
  /** viewers we relay the stream to */
  private children = new Set<string>()
  private quality: ViewerQuality = 'auto'
  private qualityAction: MessageAction<QualityMsg> | null = null
  /** quality each of our children asked for */
  private childQuality = new Map<string, ViewerQuality>()
  /** relayed track whose content decides how it is encoded again */
  private followed: MediaStreamTrack | null = null
  private stopFollowing: (() => void) | null = null

  private chatSend: MessageAction<ChatSendMsg> | null = null
  private messages: ChatMsg[] = []
  private selfPeerId = ''

  /** null until the host proves it supports chat */
  onChat: (messages: ChatMsg[] | null, selfId: string) => void = () => undefined
  onState: (s: ViewerState) => void = () => undefined
  onStream: (s: MediaStream | null) => void = () => undefined

  constructor(
    private invite: Invite,
    private name: string
  ) {}

  async start(): Promise<void> {
    // Fresh identity on every join: leaving and re-joining creates a clean peer
    const identity = await createUserIdentity()
    if (this.stopped) return
    const room = joinRoom(
      {
        appId: APP_ID,
        password: this.invite.k,
        identity,
        rtcConfig: { iceServers: PUBLIC_STUN },
        rtcPolyfill: StreamPeerConnection,
        relayConfig: this.invite.s ? { urls: this.invite.s } : undefined
      },
      this.invite.r
    )
    this.room = room
    const hello: MessageAction<HelloMsg> = room.makeAction<HelloMsg>(ACTIONS.hello)
    const status: MessageAction<StatusMsg> = room.makeAction<StatusMsg>(ACTIONS.status)
    this.join = room.makeAction<JoinRequest, JoinResponse>(ACTIONS.join, { kind: 'request' })

    // Only messages from the link's host count
    hello.onMessage((msg, ctx) => {
      if (ctx.userId !== this.invite.h) return
      this.hostPeerId = ctx.peerId
      this.hello = msg
      this.onChat(msg.chat === true ? this.messages : null, this.selfPeerId)
      if (this.timeout) clearTimeout(this.timeout)
      if (this.state.kind === 'connecting' || (this.state.kind === 'password' && !msg.requiresPassword)) void this.requestJoin()
    })
    status.onMessage((msg, ctx) => {
      if (ctx.userId !== this.invite.h) return
      if (msg.status === 'accepted') this.set({ kind: 'watching', roomName: this.roomName() })
      else this.end(msg.reason ?? 'ended')
    })
    const quality: MessageAction<QualityMsg> = room.makeAction<QualityMsg>(ACTIONS.quality)
    this.qualityAction = quality
    // A viewer we relay to asked for a different quality: apply it on our connection to them
    quality.onMessage((msg, ctx) => {
      if (!this.children.has(ctx.peerId) || !isQuality(msg.quality)) return
      this.childQuality.set(ctx.peerId, msg.quality)
      this.applyChildQuality(ctx.peerId)
    })
    this.chatSend = room.makeAction<ChatSendMsg>(ACTIONS.chatSend)
    const chat: MessageAction<ChatMsg> = room.makeAction<ChatMsg>(ACTIONS.chat)
    // Only the host distributes messages, so nobody can write under another name
    chat.onMessage((msg, ctx) => {
      if (ctx.userId !== this.invite.h || this.messages.some((m) => m.id === msg.id)) return
      const clean: ChatMsg = { ...msg, name: cleanName(msg.name), text: cleanChatText(msg.text), at: Number(msg.at) || Date.now(), host: msg.host === true }
      this.messages = [...this.messages, clean].sort((a, b) => a.at - b.at).slice(-CHAT_HISTORY)
      this.onChat(this.messages, this.selfPeerId)
    })
    void room.getSelf().then((self) => (this.selfPeerId = self.peerId))
    const route: MessageAction<RouteMsg> = room.makeAction<RouteMsg>(ACTIONS.route)
    const relay: MessageAction<RelayMsg> = room.makeAction<RelayMsg>(ACTIONS.relay)

    // The host decides where we receive from: itself or another viewer
    route.onMessage((msg, ctx) => {
      if (ctx.userId !== this.invite.h) return
      this.source = msg.parent ?? ctx.peerId
      const ready = this.streams.get(this.source)
      if (ready) this.setCurrent(ready)
      if (this.quality !== 'auto') this.sendQuality()
    })
    // The host asks us to relay the stream to another viewer
    relay.onMessage((msg, ctx) => {
      if (ctx.userId !== this.invite.h || typeof msg.child !== 'string') return
      if (msg.add) {
        this.children.add(msg.child)
        if (this.current) void this.room?.addStream(this.current, { target: msg.child }).then(() => this.applyChildQuality(msg.child))
      } else if (this.children.delete(msg.child) && this.current) {
        this.room?.removeStream(this.current, { target: msg.child })
      }
    })

    room.onPeerStream((stream, ctx) => {
      this.streams.set(ctx.peerId, stream)
      // before a routing message, only the host is accepted
      const expected = this.source ?? this.hostPeerId
      if (ctx.peerId === expected && (this.source !== null || ctx.userId === this.invite.h)) this.setCurrent(stream)
    })
    room.onPeerLeave(({ peerId }) => {
      this.streams.delete(peerId)
      this.children.delete(peerId)
      if (peerId === this.hostPeerId) this.end('host-left')
      // if our relaying parent drops, the host re-routes us
    })

    this.timeout = setTimeout(() => {
      if (!this.hostPeerId) this.end('not-found')
    }, 30_000)
  }

  sendChat(text: string): void {
    const clean = cleanChatText(text)
    if (!clean || !this.hostPeerId || this.state.kind !== 'watching') return
    void this.chatSend?.send({ text: clean }, { target: this.hostPeerId }).catch(() => undefined)
  }

  /** Asks our sender (host or relaying viewer) for a different quality; the host is told too. */
  setQuality(q: ViewerQuality): void {
    this.quality = q
    this.sendQuality()
  }

  private sendQuality(): void {
    if (!this.qualityAction) return
    const targets = [...new Set([this.source, this.hostPeerId].filter((x): x is string => Boolean(x)))]
    if (targets.length) void this.qualityAction.send({ quality: this.quality }, { target: targets }).catch(() => undefined)
  }

  private applyChildQuality(child: string): void {
    const track = this.current?.getVideoTracks()[0]
    if (track && track !== this.followed) {
      this.stopFollowing?.()
      this.followed = track
      this.stopFollowing = tuneForContent(track)
    }
    void applySendOptions(
      () => (this.children.has(child) ? this.room?.getPeers()[child]?.connection : null),
      () => ({ quality: this.childQuality.get(child) ?? 'auto', degradation: 'balanced' })
    )
  }

  submitPassword(pw: string): void {
    this.password = pw
    void this.requestJoin()
  }

  async leave(): Promise<void> {
    this.stopped = true
    if (this.timeout) clearTimeout(this.timeout)
    this.stopFollowing?.()
    this.onStream(null)
    await this.room?.leave()
    this.room = null
  }

  /** New incoming stream: show it and pass it on to our children. */
  private setCurrent(stream: MediaStream): void {
    if (stream === this.current) return
    const prev = this.current
    this.current = stream
    this.onStream(stream)
    if (this.state.kind !== 'watching') this.set({ kind: 'watching', roomName: this.roomName() })
    for (const child of this.children) {
      if (prev) this.room?.removeStream(prev, { target: child })
      void this.room?.addStream(stream, { target: child }).then(() => this.applyChildQuality(child))
    }
  }

  private roomName(): string {
    return this.hello?.roomName || 'Stream'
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
      const res = await this.join.request(
        { name: this.name, proof, relaySlots: DEFAULT_RELAY_SLOTS },
        { target: this.hostPeerId, timeoutMs: 15_000 }
      )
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
