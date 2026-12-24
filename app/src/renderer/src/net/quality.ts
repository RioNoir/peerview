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
  /** MIME type to prefer, if negotiated */
  codec?: string
  degradation?: 'balanced' | 'maintain-framerate' | 'maintain-resolution'
}

async function applyVideo(sender: RTCRtpSender, o: SendOptions): Promise<void> {
  const params = sender.getParameters() as SendParameters
  const enc = params.encodings[0] as Encoding
  const target = TARGET[o.quality]
  const maxKbps = o.maxKbps ?? RELAY_MAX_KBPS
  enc.maxBitrate = (target ? Math.min(maxKbps, target.kbps) : maxKbps) * 1000
  if (o.fps) enc.maxFramerate = o.fps
  if (o.degradation) params.degradationPreference = o.degradation
  const wanted = o.codec && params.codecs?.find((c) => c.mimeType.toLowerCase() === o.codec!.toLowerCase())
  if (wanted) enc.codec = wanted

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

/** Applies the sending parameters of a connection, once negotiation has produced encodings. */
export async function applySendOptions(
  getPc: () => RTCPeerConnection | null | undefined,
  getOptions: () => SendOptions,
  attempt = 0
): Promise<void> {
  const senders = getPc()?.getSenders() ?? []
  const video = senders.find((s) => s.track?.kind === 'video')
  if (!video || video.getParameters().encodings.length === 0) {
    if (attempt < 20) setTimeout(() => void applySendOptions(getPc, getOptions, attempt + 1), 500)
    return
  }
  const options = getOptions()
  await applyVideo(video, options)
  const audio = senders.find((s) => s.track?.kind === 'audio')
  if (audio) await applyAudio(audio, options.quality)
}
