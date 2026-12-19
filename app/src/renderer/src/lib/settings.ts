export type ResolutionId = 'source' | '2160' | '1440' | '1080' | '720' | '480'
export type Priority = 'motion' | 'detail'
export type Codec = 'VP9' | 'H264' | 'AV1' | 'VP8'

export interface VideoSettings {
  resolution: ResolutionId
  fps: number
  /** kbps per viewer */
  bitrate: number
  codec: Codec
  priority: Priority
  showCursor: boolean
}

export const RESOLUTIONS: { id: ResolutionId; label: string; width?: number; height?: number }[] = [
  { id: 'source', label: 'Maximum (native)' },
  { id: '2160', label: '3840 × 2160 (4K)', width: 3840, height: 2160 },
  { id: '1440', label: '2560 × 1440', width: 2560, height: 1440 },
  { id: '1080', label: '1920 × 1080', width: 1920, height: 1080 },
  { id: '720', label: '1280 × 720', width: 1280, height: 720 },
  { id: '480', label: '854 × 480', width: 854, height: 480 }
]

export const FPS_OPTIONS = [15, 24, 30, 60, 120]
export const BITRATE_OPTIONS = [1000, 2500, 4000, 6000, 8000, 12000, 20000]
export const CODECS: { id: Codec; label: string }[] = [
  { id: 'VP9', label: 'VP9 (recommended)' },
  { id: 'H264', label: 'H.264 (hardware)' },
  { id: 'AV1', label: 'AV1 (more efficient, more CPU)' },
  { id: 'VP8', label: 'VP8 (best compatibility)' }
]

export const DEFAULT_VIDEO: VideoSettings = {
  resolution: '1080',
  fps: 60,
  bitrate: 6000,
  codec: 'VP9',
  priority: 'motion',
  showCursor: true
}

export type PresetId = 'text' | 'balanced' | 'gaming'

export const PRESETS: { id: PresetId; label: string; settings: Pick<VideoSettings, 'resolution' | 'fps' | 'bitrate' | 'priority'> }[] = [
  { id: 'text', label: 'Text', settings: { resolution: '1080', fps: 15, bitrate: 2500, priority: 'detail' } },
  { id: 'balanced', label: 'Balanced', settings: { resolution: '1080', fps: 30, bitrate: 4000, priority: 'motion' } },
  { id: 'gaming', label: 'Gaming', settings: { resolution: '1080', fps: 60, bitrate: 8000, priority: 'motion' } }
]

/** The preset that matches the current settings, if any. */
export function matchPreset(v: VideoSettings): PresetId | null {
  const p = PRESETS.find((x) => Object.entries(x.settings).every(([k, val]) => v[k as keyof VideoSettings] === val))
  return p?.id ?? null
}

export function formatBitrate(kbps: number): string {
  return kbps >= 1000 ? `${(kbps / 1000).toLocaleString('en-US')} Mbps` : `${kbps} kbps`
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
