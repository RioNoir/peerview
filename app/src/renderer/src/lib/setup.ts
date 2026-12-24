import type { DesktopSource, SourceKind } from '@shared/types'
import type { HostRoomSettings } from '../net/host'
import type { MicMode } from './capture'
import type { OverlaySettings } from './overlay'
import { DEFAULT_VIDEO, loadOldVideoSettings, type VideoSettings } from './settings'

/** A source to find again: IDs of windows change at every restart, names help. */
export interface SavedSource {
  kind: SourceKind
  id: string
  name: string
}

export interface MicInput {
  id: string
  deviceId: string
  /** device name, to recognize it if its ID changes and to say what is missing */
  label: string
  mode: MicMode
}

/**
 * Everything the host chose: restored at launch and saved in templates.
 * The room password is never part of it, only the fact that there was one.
 */
export interface StreamSetup {
  /** which defaults it was made with */
  rev: number
  source: SavedSource | null
  sourceAudio: boolean
  video: VideoSettings
  mics: MicInput[]
  gains: Record<string, number>
  mutes: Record<string, boolean>
  overlay: OverlaySettings
  overlayOn: boolean
  room: Omit<HostRoomSettings, 'password'>
  hasPassword: boolean
}

export interface Template {
  id: string
  name: string
  setup: StreamSetup
}

const SETUP_KEY = 'peerview.setup'
const TEMPLATES_KEY = 'peerview.templates'
const OLD_ROOM_KEY = 'peerview.roomSettings'

/** 2: codec and priority became automatic. */
export const SETUP_REV = 2

const DEFAULT_SETUP: StreamSetup = {
  rev: SETUP_REV,
  source: null,
  sourceAudio: true,
  video: DEFAULT_VIDEO,
  mics: [{ id: 'mic-1', deviceId: '', label: '', mode: 'voice' }],
  gains: {},
  mutes: {},
  overlay: { deviceId: '', label: '', corner: 'bottom-right', size: 'medium', shape: 'rectangle' },
  overlayOn: false,
  room: { roomName: 'My stream', maxViewers: 0, requireApproval: true, maxDirect: 4 },
  hasPassword: false
}

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

/** Up to 0.2.0 everyone had VP9 and smoothness, which leave trails behind moving windows. */
function withoutOldDefaults(v?: Partial<VideoSettings>): Partial<VideoSettings> | undefined {
  if (!v) return v
  return { ...v, ...(v.codec === 'VP9' && { codec: 'auto' }), ...(v.priority === 'motion' && { priority: 'auto' }) }
}

/** Fills in what is missing, so setups saved by other versions keep working. */
function complete(raw: unknown): StreamSetup {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<StreamSetup>
  return {
    ...DEFAULT_SETUP,
    ...s,
    rev: SETUP_REV,
    video: { ...DEFAULT_VIDEO, ...(s.rev ? s.video : withoutOldDefaults(s.video)) },
    overlay: { ...DEFAULT_SETUP.overlay, ...s.overlay },
    room: { ...DEFAULT_SETUP.room, ...s.room },
    mics: s.mics?.length ? s.mics : DEFAULT_SETUP.mics
  }
}

export function loadSetup(): StreamSetup {
  const saved = read(SETUP_KEY)
  if (saved) return complete(saved)
  // Up to 0.1.1 only video and room settings were remembered
  const { password: _never, ...room } = (read(OLD_ROOM_KEY) ?? {}) as Partial<HostRoomSettings>
  return complete({ video: loadOldVideoSettings(), room })
}

export function saveSetup(s: StreamSetup): void {
  localStorage.setItem(SETUP_KEY, JSON.stringify(s))
}

export function loadTemplates(): Template[] {
  const list = read(TEMPLATES_KEY)
  return Array.isArray(list) ? list.filter((t) => t?.id && t.name).map((t) => ({ id: t.id, name: t.name, setup: complete(t.setup) })) : []
}

export function saveTemplates(list: Template[]): void {
  localStorage.setItem(TEMPLATES_KEY, JSON.stringify(list))
}

/** Same choices, ignoring what changes by itself (IDs of windows, order of keys). */
export function sameSetup(a: StreamSetup, b: StreamSetup): boolean {
  const essence = (s: StreamSetup): string =>
    JSON.stringify([
      s.source && [s.source.kind, s.source.name],
      s.sourceAudio,
      Object.keys(DEFAULT_VIDEO).map((k) => s.video[k as keyof VideoSettings]),
      s.mics.map((m) => [m.deviceId, m.mode, s.gains[m.id] ?? 0, s.mutes[m.id] ?? false]),
      [s.gains['source'] ?? 0, s.mutes['source'] ?? false],
      s.overlayOn && [s.overlay.deviceId, s.overlay.corner, s.overlay.size, s.overlay.shape],
      [s.room.roomName, s.room.maxViewers, s.room.requireApproval, s.room.maxDirect],
      s.hasPassword
    ])
  return essence(a) === essence(b)
}

/** The saved device, by ID or by name. Never a different one. */
export function findDevice(list: MediaDeviceInfo[], saved: { deviceId: string; label: string }): MediaDeviceInfo | null {
  if (!saved.deviceId) return null
  return list.find((d) => d.deviceId === saved.deviceId) ?? (saved.label ? list.find((d) => d.label === saved.label) : null) ?? null
}

function appName(windowName: string): string {
  const parts = windowName.split(/ [—–-] /)
  return parts.length > 1 ? parts[parts.length - 1] : ''
}

/**
 * The saved screen or window among those open now. When in doubt returns null:
 * better to ask again than to share the wrong thing.
 */
export function findSource(list: DesktopSource[], saved: SavedSource): DesktopSource | null {
  const sameName = list.filter((s) => s.name === saved.name)
  const exact = sameName.find((s) => s.id === saved.id)
  if (exact) return exact
  if (sameName.length === 1) return sameName[0]
  if (saved.kind === 'screen') return list.find((s) => s.id === saved.id) ?? (list.length === 1 ? list[0] : null)
  if (sameName.length > 1) return null
  // Same app with another title (a different document or web page), if it has a single window
  const app = appName(saved.name)
  const sameApp = app ? list.filter((s) => appName(s.name) === app) : []
  return sameApp.length === 1 ? sameApp[0] : null
}
