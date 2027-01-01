import { AUDIO_KBPS } from './peer'

/** Viewer-chosen quality: applied by whoever sends that viewer the stream, only downwards. */
export type ViewerQuality = 'auto' | 'source' | '1080' | '720' | '480'

export const QUALITY_OPTIONS: { value: ViewerQuality; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'source', label: 'Source' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' }
]

const TARGET: Record<ViewerQuality, { height: number; kbps: number; audioKbps: number } | null> = {
  auto: null,
  source: null,
  '1080': { height: 1080, kbps: 10000, audioKbps: AUDIO_KBPS },
  '720': { height: 720, kbps: 5000, audioKbps: 160 },
  '480': { height: 480, kbps: 2000, audioKbps: 96 }
}

/** Cap for a viewer relaying the stream: browsers would otherwise stop at about 2.5 Mbps. */
const RELAY_MAX_KBPS = 10000

/** Best first. A codec is only negotiated when the other side can decode it, and all of them can decode H.264. */
const BEST_ON_GPU = ['video/AV1', 'video/H265', 'video/H264']
const BEST_ON_CPU = ['video/AV1', 'video/VP9', 'video/H264']

/** Widest aspect ratio a height limit should leave untouched (32:9 super ultrawide). */
export const MAX_ASPECT = 32 / 9

type Encoding = RTCRtpEncodingParameters & {
  codec?: RTCRtpCodec
  scaleResolutionDownTo?: { maxWidth: number; maxHeight: number }
}
type SendParameters = RTCRtpSendParameters & { degradationPreference?: string }

export function isQuality(v: unknown): v is ViewerQuality {
  return typeof v === 'string' && Object.hasOwn(TARGET, v)
}

export function qualityLabel(q: ViewerQuality): string {
  return QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? q
}

export interface SendOptions {
  quality: ViewerQuality
  /** ceiling set by the sender */
  maxKbps?: number
  fps?: number
  /** MIME type to prefer, if negotiated: otherwise the best one both sides support */
  codec?: string
  /** where to encode, when there is a choice: on the graphics card unless told otherwise */
  encoder?: 'gpu' | 'cpu'
  degradation?: 'balanced' | 'maintain-framerate' | 'maintain-resolution'
}

const sameType = (a: string, b?: string): boolean => a.toLowerCase() === b?.toLowerCase()

/** Whether the graphics card encodes this codec. It depends on the profile too: H.264 High often is, Baseline is not. */
async function onGpu(codec: RTCRtpCodec, track: MediaStreamTrack): Promise<boolean> {
  const { width = 1920, height = 1080, frameRate = 60 } = track.getSettings()
  const format = codec.sdpFmtpLine?.split(';').filter((p) => !p.startsWith('x-google-')) ?? []
  try {
    const info = await navigator.mediaCapabilities.encodingInfo({
      type: 'webrtc',
      video: { contentType: [codec.mimeType, ...format].join(';'), width, height, framerate: frameRate, bitrate: 10_000_000 }
    })
    return info.supported && info.powerEfficient
  } catch {
    return false // not every browser can tell
  }
}

/** Whether the track will be encoded on the graphics card. */
export async function encodesOnGpu(track: MediaStreamTrack, encoder?: 'gpu' | 'cpu', codec?: string): Promise<boolean> {
  if (encoder === 'cpu') return false
  const codecs = RTCRtpSender.getCapabilities('video')?.codecs ?? []
  for (const c of codecs) if ((codec ? [codec] : BEST_ON_GPU).some((type) => sameType(c.mimeType, type)) && (await onGpu(c, track))) return true
  return false
}

async function chooseCodec(codecs: RTCRtpCodec[], track: MediaStreamTrack, o: SendOptions): Promise<RTCRtpCodec | undefined> {
  const ranked = (order: string[]): RTCRtpCodec[] =>
    [...(o.codec ? [o.codec] : []), ...order].flatMap((type) => codecs.filter((c) => sameType(c.mimeType, type)))
  const wantGpu = o.encoder !== 'cpu'
  // A codec picked by hand wins over where it runs
  const first = ranked(wantGpu ? BEST_ON_GPU : BEST_ON_CPU).filter((c) => !o.codec || sameType(c.mimeType, o.codec))
  for (const c of first) if ((await onGpu(c, track)) === wantGpu) return c
  return ranked(BEST_ON_CPU)[0]
}

/** Bitrate each sender is meant to reach. */
const wantedBps = new WeakMap<RTCRtpSender, number>()
const climbing = new WeakSet<RTCRtpSender>()

/** Share of the wanted bitrate that counts as full quality. */
const REACHED = 0.9
const MIN_WAIT_MS = 500
const MAX_WAIT_MS = 10_000

async function targetBps(sender: RTCRtpSender): Promise<number | null> {
  let target: number | null = null
  const stats = await sender.getStats()
  stats.forEach((s) => {
    if (s.type === 'outbound-rtp' && typeof s.targetBitrate === 'number') target = s.targetBitrate
  })
  return target
}

/** Whether the line is keeping the video well below the bitrate it is meant to reach. */
export function isHeldBack(pc: RTCPeerConnection, target?: number): boolean {
  const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
  const wanted = sender && wantedBps.get(sender)
  return Boolean(wanted && target && target < wanted * 0.7)
}

async function setMaxBitrate(sender: RTCRtpSender, bps: number): Promise<void> {
  const params = sender.getParameters()
  if (!params.encodings?.length) return
  params.encodings[0].maxBitrate = bps
  await sender.setParameters(params)
}

/**
 * Brings the quality back after a drop. When the line gets worse even for a moment the browser cuts the
 * bitrate at once, then raises it by a few percent at a time: minutes of poor picture on a good line.
 * It only measures the line again when the ceiling goes up, so here it is lowered a little and restored.
 * A measurement is a burst of a few milliseconds; they get rarer while the line really is slow.
 */
async function keepClimbing(pc: RTCPeerConnection, sender: RTCRtpSender): Promise<void> {
  if (climbing.has(sender)) return
  climbing.add(sender)
  let wait = MIN_WAIT_MS
  let before = 0
  while (pc.connectionState !== 'closed' && pc.connectionState !== 'failed' && sender.track) {
    await new Promise((done) => setTimeout(done, wait))
    try {
      const wanted = wantedBps.get(sender)
      const target = await targetBps(sender)
      if (!wanted || target === null || target >= wanted * REACHED) {
        wait = MIN_WAIT_MS
        before = 0
        continue
      }
      // No better than last time: this is what the line can do for now. Any change is worth a new look.
      const stuck = before > 0 && Math.abs(target - before) < before * 0.15
      wait = stuck ? Math.min(MAX_WAIT_MS, wait * 1.5) : MIN_WAIT_MS
      before = target
      await setMaxBitrate(sender, Math.round(wanted * 0.98))
      await setMaxBitrate(sender, wantedBps.get(sender) ?? wanted)
    } catch {
      wait = MIN_WAIT_MS // parameters changed meanwhile, or the connection is closing
    }
  }
  climbing.delete(sender)
}

async function applyVideo(sender: RTCRtpSender, o: SendOptions): Promise<void> {
  // First, because parameters must be set right after being read
  const codec = sender.track && (await chooseCodec(sender.getParameters().codecs, sender.track, o))
  const params = sender.getParameters() as SendParameters
  const enc = params.encodings[0] as Encoding | undefined
  if (!enc) return
  const target = TARGET[o.quality]
  const maxKbps = o.maxKbps ?? RELAY_MAX_KBPS
  enc.maxBitrate = (target ? Math.min(maxKbps, target.kbps) : maxKbps) * 1000
  wantedBps.set(sender, enc.maxBitrate)
  if (o.fps) enc.maxFramerate = o.fps
  if (o.degradation) params.degradationPreference = o.degradation
  if (codec) enc.codec = codec

  // The encoder follows the source when its size changes (a resized window), keeping its proportions
  delete enc.scaleResolutionDownTo
  if (target) enc.scaleResolutionDownTo = { maxWidth: Math.round(target.height * MAX_ASPECT), maxHeight: target.height }
  try {
    await sender.setParameters(params)
    return
  } catch {
    // Older browser or codec not negotiated: use the basic parameters only
  }
  const basic = sender.getParameters()
  const b = basic.encodings[0]
  const height = sender.track?.getSettings().height ?? 1080
  b.maxBitrate = enc.maxBitrate
  if (o.fps) b.maxFramerate = o.fps
  b.scaleResolutionDownBy = target && height > target.height ? height / target.height : 1
  await sender.setParameters(basic).catch(() => undefined)
}

async function applyAudio(sender: RTCRtpSender, quality: ViewerQuality): Promise<void> {
  const params = sender.getParameters()
  const enc = params.encodings[0]
  if (!enc) return
  enc.maxBitrate = (TARGET[quality]?.audioKbps ?? AUDIO_KBPS) * 1000
  // When bandwidth is short, video gives way before audio
  enc.priority = 'high'
  await sender.setParameters(params).catch(() => undefined)
}

const RETRY_MS = 100
const MAX_ATTEMPTS = 100

/**
 * Applies the sending parameters of a connection. A track that was just added has no codecs until the
 * other side answers, and a codec chosen before that is lost: the browser would silently use its first
 * one, VP8. So the parameters are applied again as soon as the codecs are known.
 */
export async function applySendOptions(
  getPc: () => RTCPeerConnection | null | undefined,
  getOptions: () => SendOptions,
  attempt = 0
): Promise<void> {
  const pc = getPc()
  const senders = pc?.getSenders() ?? []
  const video = senders.find((s) => s.track?.kind === 'video')
  const { encodings, codecs } = video?.getParameters() ?? {}
  if (!encodings?.length || !codecs?.length) {
    if (attempt < MAX_ATTEMPTS) setTimeout(() => void applySendOptions(getPc, getOptions, attempt + 1), RETRY_MS)
  }
  if (!video || !encodings?.length) return
  const options = getOptions()
  await applyVideo(video, options)
  if (pc) void keepClimbing(pc, video)
  const audio = senders.find((s) => s.track?.kind === 'audio')
  if (audio) await applyAudio(audio, options.quality)
}
