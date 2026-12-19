export type ResolutionId = 'source' | '2160' | '1440' | '1080' | '720' | '480'
export type Priority = 'motion' | 'detail'
export type Codec = 'VP9' | 'H264' | 'AV1' | 'VP8'

export interface VideoSettings {
  resolution: ResolutionId
  fps: number
  /** kbps per spettatore */
  bitrate: number
  codec: Codec
  priority: Priority
  showCursor: boolean
}

export const RESOLUTIONS: { id: ResolutionId; label: string; width?: number; height?: number }[] = [
  { id: 'source', label: 'Nativa della sorgente' },
  { id: '2160', label: '3840 × 2160 (4K)', width: 3840, height: 2160 },
  { id: '1440', label: '2560 × 1440', width: 2560, height: 1440 },
  { id: '1080', label: '1920 × 1080', width: 1920, height: 1080 },
  { id: '720', label: '1280 × 720', width: 1280, height: 720 },
  { id: '480', label: '854 × 480', width: 854, height: 480 }
]

export const FPS_OPTIONS = [15, 24, 30, 60, 120]
export const BITRATE_OPTIONS = [1000, 2500, 4000, 6000, 8000, 12000, 20000]
export const CODECS: { id: Codec; label: string }[] = [
  { id: 'VP9', label: 'VP9 (consigliato)' },
  { id: 'H264', label: 'H.264 (hardware)' },
  { id: 'AV1', label: 'AV1 (più efficiente, più CPU)' },
  { id: 'VP8', label: 'VP8 (massima compatibilità)' }
]

export const DEFAULT_VIDEO: VideoSettings = {
  resolution: '1080',
  fps: 60,
  bitrate: 6000,
  codec: 'VP9',
  priority: 'motion',
  showCursor: true
}

export function formatBitrate(kbps: number): string {
  return kbps >= 1000 ? `${(kbps / 1000).toLocaleString('it-IT')} Mbps` : `${kbps} kbps`
}

const KEY = 'peerview.video'

export function loadVideoSettings(): VideoSettings {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? { ...DEFAULT_VIDEO, ...JSON.parse(raw) } : DEFAULT_VIDEO
  } catch {
    return DEFAULT_VIDEO
  }
}

export function saveVideoSettings(v: VideoSettings): void {
  localStorage.setItem(KEY, JSON.stringify(v))
}
