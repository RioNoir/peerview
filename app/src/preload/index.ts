import { contextBridge, ipcRenderer } from 'electron'
import type { PeerviewApi } from '@shared/types'

const api: PeerviewApi = {
  listSources: (kind) => ipcRenderer.invoke('sources:list', kind),
  prepareCapture: (sourceId, withAudio) => ipcRenderer.invoke('capture:prepare', sourceId, withAudio),
  systemInfo: () => ipcRenderer.invoke('system:info'),
  permissions: () => ipcRenderer.invoke('system:permissions'),
  openPrivacySettings: (pane) => ipcRenderer.invoke('system:open-privacy', pane),
  setLive: (live) => ipcRenderer.send('live:set', live),
  takePendingLink: () => ipcRenderer.invoke('link:take'),
  onDeepLink: (fn) => {
    const handler = (_e: Electron.IpcRendererEvent, url: string): void => fn(url)
    ipcRenderer.on('link:open', handler)
    return () => ipcRenderer.removeListener('link:open', handler)
  }
}

contextBridge.exposeInMainWorld('peerview', api)
