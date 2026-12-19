/** Viewer-chosen quality: applied by whoever sends that viewer the stream, only downwards. */
export type ViewerQuality = 'auto' | 'source' | '1080' | '720' | '480'

export const QUALITY_OPTIONS: { value: ViewerQuality; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'source', label: 'Source' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' }
]

const TARGET: Record<ViewerQuality, { height: number; kbps: number } | null> = {
  auto: null,
  source: null,
  '1080': { height: 1080, kbps: 6000 },
  '720': { height: 720, kbps: 2500 },
  '480': { height: 480, kbps: 1000 }
}

export function isQuality(v: unknown): v is ViewerQuality {
  return typeof v === 'string' && v in TARGET
}

export function qualityLabel(q: ViewerQuality): string {
  return QUALITY_OPTIONS.find((o) => o.value === q)?.label ?? q
}

/**
 * Applies a viewer's quality to one encoding: scales the resolution down from
 * the source height and caps the bitrate. Never goes above what the sender
 * already sends (sourceHeight, maxKbps).
 */
export function applyQuality(enc: RTCRtpEncodingParameters, quality: ViewerQuality, sourceHeight: number, maxKbps: number | null): void {
  const target = TARGET[quality]
  if (!target) {
    enc.scaleResolutionDownBy = 1
    if (maxKbps) enc.maxBitrate = maxKbps * 1000
    else delete enc.maxBitrate
    return
  }
  enc.scaleResolutionDownBy = sourceHeight > target.height ? sourceHeight / target.height : 1
  const kbps = maxKbps ? Math.min(maxKbps, target.kbps) : target.kbps
  enc.maxBitrate = kbps * 1000
}

/** Video sender of a connection, applying quality once negotiation has produced encodings. */
export async function applySenderQuality(
  pc: RTCPeerConnection | null | undefined,
  quality: ViewerQuality,
  sourceHeight: number,
  attempt = 0
): Promise<void> {
  const sender = pc?.getSenders().find((s) => s.track?.kind === 'video')
  const params = sender?.getParameters()
  if (!sender || !params || params.encodings.length === 0) {
    if (attempt < 20) setTimeout(() => void applySenderQuality(pc, quality, sourceHeight, attempt + 1), 500)
    return
  }
  applyQuality(params.encodings[0], quality, sourceHeight, null)
  await sender.setParameters(params).catch(() => undefined)
}
