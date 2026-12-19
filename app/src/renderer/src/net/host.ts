import { joinRoom, type MessageAction, type RequestAction, type Room } from 'trystero'
import {
  ACTIONS,
  cleanName,
  type HelloMsg,
  type JoinRequest,
  type JoinResponse,
  type RelayMsg,
  type QualityMsg,
  type RouteMsg,
  type StatusMsg
} from './protocol'
import { applyQuality, isQuality, type ViewerQuality } from './quality'
import { checkProof, derivePasswordKey } from './proof'
import { APP_ID, iceServers, relayUrls, type NetworkConfig } from './config'
import { randomToken, type Invite } from './invite'
import { hostIdentity } from './identity'
import type { VideoSettings } from '../lib/settings'

export interface HostRoomSettings {
  roomName: string
  maxViewers: number
  password: string
  requireApproval: boolean
  /** viewers served directly by the host; beyond this, other viewers relay the stream (0 = all direct) */
  maxDirect: number
}

export interface ViewerInfo {
  peerId: string
  userId: string
  name: string
  state: 'pending' | 'watching'
  rttMs: number | null
  /** direct connection or through TURN */
  relayed: boolean | null
  /** kbps sent to this viewer */
  kbps: number | null
  /** who this viewer receives the stream from: null = the host */
  parent: string | null
  relaySlots: number
  /** quality the viewer asked for */
  quality: ViewerQuality
}

type Listener = (viewers: ViewerInfo[]) => void

const CODEC_MIME: Record<VideoSettings['codec'], string> = {
  VP9: 'video/VP9',
  H264: 'video/H264',
  AV1: 'video/AV1',
  VP8: 'video/VP8'
}

/**
 * Host side: opens the room, checks who joins and sends the stream only to
 * accepted viewers, directly or through the relay tree.
 */
export class HostSession {
  private room: Room | null = null
  private hello!: MessageAction<HelloMsg>
  private status!: MessageAction<StatusMsg>
  private route!: MessageAction<RouteMsg>
  private relay!: MessageAction<RelayMsg>
  private quality!: MessageAction<QualityMsg>
  private join!: RequestAction<JoinRequest, JoinResponse>
  private viewers = new Map<string, ViewerInfo>()
  private listeners = new Set<Listener>()
  private passwordKey: CryptoKey | null = null
  private salt = randomToken(16)
  private statsTimer: ReturnType<typeof setInterval> | null = null
  private lastBytes = new Map<string, { bytes: number; at: number }>()
  private selfPeerId = ''

  constructor(
    private invite: Invite,
    private network: NetworkConfig,
    private settings: HostRoomSettings,
    private stream: MediaStream,
    private video: VideoSettings
  ) {}

  async start(): Promise<void> {
    await this.updateSettings(this.settings)
    const room = joinRoom(
      {
        appId: APP_ID,
        password: this.invite.k,
        identity: await hostIdentity(),
        rtcConfig: { iceServers: iceServers(this.network) },
        relayConfig: relayUrls(this.network) ? { urls: relayUrls(this.network) } : undefined
      },
      this.invite.r
    )
    this.room = room
    this.hello = room.makeAction<HelloMsg>(ACTIONS.hello)
    this.status = room.makeAction<StatusMsg>(ACTIONS.status)
    this.join = room.makeAction<JoinRequest, JoinResponse>(ACTIONS.join, { kind: 'request' })
    this.route = room.makeAction<RouteMsg>(ACTIONS.route)
    this.relay = room.makeAction<RelayMsg>(ACTIONS.relay)
    this.quality = room.makeAction<QualityMsg>(ACTIONS.quality)
    this.quality.onMessage((msg, ctx) => {
      const v = this.viewers.get(ctx.peerId)
      if (!v || !isQuality(msg.quality)) return
      v.quality = msg.quality
      this.emit()
      if (v.state === 'watching' && v.parent === null) void this.applyEncoding(v.peerId)
    })

    this.selfPeerId = (await room.getSelf()).peerId

    room.onPeerJoin(({ peerId }) => {
      void this.hello.send(this.helloMsg(), { target: peerId })
    })
    room.onPeerLeave(({ peerId }) => {
      this.detach(peerId)
      this.viewers.delete(peerId)
      this.lastBytes.delete(peerId)
      this.emit()
    })
    this.join.onRequest((req, ctx) => this.handleJoin(req, ctx.peerId, ctx.userId))

    this.statsTimer = setInterval(() => void this.collectStats(), 2000)
  }

  onChange(fn: Listener): () => void {
    this.listeners.add(fn)
    fn(this.list())
    return () => this.listeners.delete(fn)
  }

  list(): ViewerInfo[] {
    return [...this.viewers.values()]
  }

  async updateSettings(s: HostRoomSettings): Promise<void> {
    const passwordChanged = s.password !== this.settings.password || (s.password && !this.passwordKey)
    this.settings = s
    if (passwordChanged) {
      this.passwordKey = s.password ? await derivePasswordKey(s.password, `${this.invite.r}|${this.salt}`) : null
    }
    if (this.room) void this.hello.send(this.helloMsg())
  }

  async approve(peerId: string): Promise<void> {
    const v = this.viewers.get(peerId)
    if (!v || v.state !== 'pending') return
    if (this.isFull()) {
      await this.deny(peerId, 'full')
      return
    }
    v.state = 'watching'
    this.emit()
    await this.status.send({ status: 'accepted', reason: null }, { target: peerId })
    await this.place(peerId)
  }

  async deny(peerId: string, reason: StatusMsg['reason'] = 'rejected'): Promise<void> {
    this.detach(peerId)
    this.viewers.delete(peerId)
    this.emit()
    await this.status.send({ status: 'denied', reason }, { target: peerId }).catch(() => undefined)
  }

  kick(peerId: string): Promise<void> {
    return this.deny(peerId, 'kicked')
  }

  /** New source: replaces tracks without renegotiating with every viewer. */
  async replaceStream(next: MediaStream): Promise<void> {
    const prev = this.stream
    this.stream = next
    if (!this.room) return
    // only direct viewers: the others get the new tracks down the relay tree
    const watching = this.list()
      .filter((v) => v.state === 'watching' && v.parent === null)
      .map((v) => v.peerId)
    if (watching.length === 0) return
    for (const kind of ['video', 'audio'] as const) {
      const oldT = kind === 'video' ? prev.getVideoTracks()[0] : prev.getAudioTracks()[0]
      const newT = kind === 'video' ? next.getVideoTracks()[0] : next.getAudioTracks()[0]
      if (oldT && newT && oldT !== newT) await this.room.replaceTrack(oldT, newT, { target: watching })
    }
    for (const id of watching) void this.applyEncoding(id)
  }

  setVideoSettings(v: VideoSettings): void {
    this.video = v
    for (const viewer of this.viewers.values()) if (viewer.state === 'watching' && viewer.parent === null) void this.applyEncoding(viewer.peerId)
  }

  async stop(): Promise<void> {
    if (this.statsTimer) clearInterval(this.statsTimer)
    if (!this.room) return
    await this.status.send({ status: 'ended', reason: 'ended' }).catch(() => undefined)
    await this.room.leave()
    this.room = null
    this.viewers.clear()
    this.emit()
  }

  private helloMsg(): HelloMsg {
    return {
      v: 1,
      roomName: this.settings.roomName,
      requiresPassword: Boolean(this.settings.password),
      requireApproval: this.settings.requireApproval,
      salt: this.salt
    }
  }

  private isFull(): boolean {
    if (!this.settings.maxViewers) return false
    return this.list().filter((v) => v.state === 'watching').length >= this.settings.maxViewers
  }

  private async handleJoin(req: JoinRequest, peerId: string, userId: string): Promise<JoinResponse> {
    if (this.passwordKey && !(await checkProof(this.passwordKey, this.selfPeerId, peerId, req.proof))) {
      return { status: 'denied', reason: 'password' }
    }
    if (this.isFull()) return { status: 'denied', reason: 'full' }

    const existing = this.viewers.get(peerId)
    if (existing?.state === 'watching') return { status: 'accepted', reason: null }

    const viewer: ViewerInfo = {
      peerId,
      userId,
      name: cleanName(req.name),
      state: this.settings.requireApproval ? 'pending' : 'watching',
      rttMs: null,
      relayed: null,
      kbps: null,
      parent: null,
      quality: 'auto',
      relaySlots: Math.max(0, Math.min(4, Math.floor(Number(req.relaySlots) || 0)))
    }
    this.viewers.set(peerId, viewer)
    this.emit()
    if (viewer.state === 'pending') return { status: 'pending', reason: null }
    // the stream starts right after the response
    setTimeout(() => void this.place(peerId), 0)
    return { status: 'accepted', reason: null }
  }

  /**
   * Decides where a new viewer gets the stream from: the host while direct slots
   * are available, otherwise the shallowest viewer in the tree with a free slot.
   */
  private async place(peerId: string): Promise<void> {
    const v = this.viewers.get(peerId)
    if (!v || v.state !== 'watching' || !this.room) return
    const watching = this.list().filter((x) => x.state === 'watching' && x.peerId !== peerId)
    const direct = watching.filter((x) => x.parent === null).length
    const parent = this.settings.maxDirect > 0 && direct >= this.settings.maxDirect ? this.findParent(peerId) : null

    v.parent = parent
    this.emit()
    await this.route.send({ parent }, { target: peerId })
    if (parent) {
      await this.relay.send({ child: peerId, add: true }, { target: parent })
    } else {
      await this.room.addStream(this.stream, { target: peerId })
      await this.applyEncoding(peerId)
    }
  }

  private childrenOf(peerId: string): ViewerInfo[] {
    return this.list().filter((x) => x.parent === peerId)
  }

  private depth(peerId: string): number {
    let d = 0
    let cur = this.viewers.get(peerId)
    while (cur?.parent && d < 50) {
      cur = this.viewers.get(cur.parent)
      d++
    }
    return d
  }

  private isDescendant(peerId: string, ancestor: string): boolean {
    let cur = this.viewers.get(peerId)
    for (let i = 0; cur?.parent && i < 50; i++) {
      if (cur.parent === ancestor) return true
      cur = this.viewers.get(cur.parent)
    }
    return false
  }

  private findParent(forPeer: string): string | null {
    const candidates = this.list()
      .filter(
        (x) =>
          x.state === 'watching' &&
          x.peerId !== forPeer &&
          x.relaySlots > this.childrenOf(x.peerId).length &&
          !this.isDescendant(x.peerId, forPeer)
      )
      .sort((a, b) => this.depth(a.peerId) - this.depth(b.peerId))
    // no free slot among viewers: the host serves it
    return candidates[0]?.peerId ?? null
  }

  /** Removes a viewer from the tree and re-places its children. */
  private detach(peerId: string): void {
    const v = this.viewers.get(peerId)
    if (!v || v.state !== 'watching') return
    if (v.parent === null) this.room?.removeStream(this.stream, { target: peerId })
    else void this.relay.send({ child: peerId, add: false }, { target: v.parent }).catch(() => undefined)
    v.state = 'pending'
    for (const child of this.childrenOf(peerId)) {
      child.parent = null
      void this.place(child.peerId)
    }
  }

  private videoSender(peerId: string): RTCRtpSender | null {
    const pc = this.room?.getPeers()[peerId]?.connection
    return pc?.getSenders().find((s) => s.track?.kind === 'video') ?? null
  }

  /** Applies bitrate, fps, codec and priority to a viewer's connection. */
  private async applyEncoding(peerId: string, attempt = 0): Promise<void> {
    const sender = this.videoSender(peerId)
    const params = sender?.getParameters()
    if (!sender || !params || params.encodings.length === 0) {
      // negotiation not finished yet: retry shortly
      if (attempt < 20) setTimeout(() => void this.applyEncoding(peerId, attempt + 1), 500)
      return
    }
    const enc = params.encodings[0]
    enc.maxFramerate = this.video.fps
    const sourceHeight = this.stream.getVideoTracks()[0]?.getSettings().height ?? 1080
    applyQuality(enc, this.viewers.get(peerId)?.quality ?? 'auto', sourceHeight, this.video.bitrate)
    const wanted = params.codecs?.find((c) => c.mimeType.toLowerCase() === CODEC_MIME[this.video.codec].toLowerCase())
    if (wanted) (enc as RTCRtpEncodingParameters & { codec?: RTCRtpCodec }).codec = wanted
    ;(params as RTCRtpSendParameters & { degradationPreference?: string }).degradationPreference =
      this.video.priority === 'motion' ? 'maintain-framerate' : 'maintain-resolution'
    try {
      await sender.setParameters(params)
    } catch {
      // codec not negotiated with this viewer: retry without changing it
      delete (enc as { codec?: unknown }).codec
      await sender.setParameters(params).catch(() => undefined)
    }
  }

  private async collectStats(): Promise<void> {
    if (!this.room) return
    const peers = this.room.getPeers()
    let changed = false
    for (const v of this.viewers.values()) {
      const pc = peers[v.peerId]?.connection
      if (!pc) continue
      const stats = await pc.getStats()
      let bytes = 0
      let rtt: number | null = null
      let relayed: boolean | null = null
      const candidates = new Map<string, string>()
      stats.forEach((s) => {
        if (s.type === 'outbound-rtp' && s.kind === 'video') bytes += s.bytesSent ?? 0
        if (s.type === 'local-candidate') candidates.set(s.id, s.candidateType)
      })
      stats.forEach((s) => {
        if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') {
          rtt = typeof s.currentRoundTripTime === 'number' ? Math.round(s.currentRoundTripTime * 1000) : rtt
          relayed = candidates.get(s.localCandidateId) === 'relay'
        }
      })
      const now = performance.now()
      const last = this.lastBytes.get(v.peerId)
      this.lastBytes.set(v.peerId, { bytes, at: now })
      const kbps = last && bytes >= last.bytes ? Math.round(((bytes - last.bytes) * 8) / (now - last.at)) : null
      if (v.rttMs !== rtt || v.kbps !== kbps || v.relayed !== relayed) {
        Object.assign(v, { rttMs: rtt, kbps, relayed })
        changed = true
      }
    }
    if (changed) this.emit()
  }

  private emit(): void {
    const list = this.list()
    this.listeners.forEach((fn) => fn(list))
  }
}
