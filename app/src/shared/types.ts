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
  /** true se l'audio di sistema (loopback) è disponibile su questo OS */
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
  /** Link peerview:// con cui è stata aperta l'app, se presente (consumato alla lettura). */
  takePendingLink(): Promise<string | null>
  onDeepLink(fn: (url: string) => void): () => void
}
