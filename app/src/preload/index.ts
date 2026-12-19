import { contextBridge, ipcRenderer } from 'electron'
import type { PeerviewApi } from '@shared/types'

const api: PeerviewApi = {
  listSources: (kind) => ipcRenderer.invoke('sources:list', kind),
  prepareCapture: (sourceId, withAudio) => ipcRenderer.invoke('capture:prepare', sourceId, withAudio),
  systemInfo: () => ipcRenderer.invoke('system:info'),
  permissions: () => ipcRenderer.invoke('system:permissions'),
  openPrivacySettings: (pane) => ipcRenderer.invoke('system:open-privacy', pane)
}

contextBridge.exposeInMainWorld('peerview', api)
