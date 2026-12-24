export type SourceKind = 'screen' | 'window' | 'camera'

export interface DesktopSource {
  id: string
  name: string
  kind: 'screen' | 'window'
  thumbnail: string
  appIcon: string | null
}

export interface SystemInfo {
  platform: NodeJS.Platform | string
  osVersion: string
  /** true if system audio (loopback) is available on this OS */
  systemAudio: boolean
}

export type PermissionState = 'granted' | 'denied' | 'not-determined' | 'restricted' | 'unknown'

export interface PermissionsStatus {
  screen: PermissionState
  camera: PermissionState
  microphone: PermissionState
}

export interface PeerviewApi {
  listSources(kind: 'screen' | 'window'): Promise<DesktopSource[]>
  prepareCapture(sourceId: string, withAudio: boolean): Promise<void>
  systemInfo(): Promise<SystemInfo>
  permissions(): Promise<PermissionsStatus>
  openPrivacySettings(pane: 'screen' | 'camera' | 'microphone'): Promise<void>
  /** Tells the main process a stream is live, so the OS does not suspend the app. */
  setLive(live: boolean): void
  /** peerview:// link the app was opened with, if any (consumed on read). */
  takePendingLink(): Promise<string | null>
  onDeepLink(fn: (url: string) => void): () => void
}
