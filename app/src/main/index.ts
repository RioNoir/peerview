import { app, BrowserWindow, nativeImage, desktopCapturer, ipcMain, session, shell, systemPreferences } from 'electron'
import { join } from 'node:path'
import { release } from 'node:os'
import type { DesktopSource, PermissionsStatus, PermissionState, SystemInfo } from '@shared/types'

/** Sorgente scelta nell'interfaccia, consumata dalla prossima getDisplayMedia. */
let pendingCapture: { sourceId: string; withAudio: boolean } | null = null
/** Link peerview:// ricevuto prima che la finestra fosse pronta. */
let pendingLink: string | null = null

function findLink(argv: string[]): string | null {
  return argv.find((a) => a.startsWith('peerview://')) ?? null
}

function deliverLink(url: string): void {
  if (!url.startsWith('peerview://') || url.length > 4096) return
  const [win] = BrowserWindow.getAllWindows()
  if (win && !win.webContents.isLoading()) {
    win.webContents.send('link:open', url)
    if (win.isMinimized()) win.restore()
    win.focus()
  } else {
    pendingLink = url
  }
}

function macosVersion(): number[] {
  // Darwin 23.2 = macOS 14.2; la versione di sistema reale arriva da process.getSystemVersion()
  return process.getSystemVersion().split('.').map((n) => Number(n) || 0)
}

function systemAudioSupported(): boolean {
  if (process.platform === 'win32' || process.platform === 'linux') return true
  if (process.platform === 'darwin') {
    const [major, minor] = macosVersion()
    return major > 14 || (major === 14 && minor >= 2)
  }
  return false
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#0E1013',
    title: 'Peerview',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    icon: join(__dirname, '../../resources/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  win.once('ready-to-show', () => win.show())

  // I link esterni si aprono nel browser di sistema, mai dentro l'app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

function registerCaptureHandler(): void {
  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      const pending = pendingCapture
      pendingCapture = null
      if (!pending) {
        callback({})
        return
      }
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] })
      const source = sources.find((s) => s.id === pending.sourceId)
      if (!source) {
        callback({})
        return
      }
      if (pending.withAudio && systemAudioSupported()) {
        callback({ video: source, audio: 'loopback' })
      } else {
        callback({ video: source })
      }
    },
    { useSystemPicker: false }
  )

  // Consenti solo i permessi che servono davvero
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['media', 'display-capture', 'clipboard-sanitized-write'].includes(permission))
  })
}

function mapStatus(s: string): PermissionState {
  return (['granted', 'denied', 'not-determined', 'restricted'] as const).includes(s as never)
    ? (s as PermissionState)
    : 'unknown'
}

function registerIpc(): void {
  ipcMain.handle('sources:list', async (_e, kind: 'screen' | 'window'): Promise<DesktopSource[]> => {
    const sources = await desktopCapturer.getSources({
      types: [kind],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: kind === 'window'
    })
    return sources
      .filter((s) => kind === 'screen' || s.name.trim() !== '')
      .map((s) => ({
        id: s.id,
        name: s.name,
        kind,
        thumbnail: s.thumbnail.isEmpty() ? '' : s.thumbnail.toDataURL(),
        appIcon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.toDataURL() : null
      }))
  })

  ipcMain.handle('link:take', () => {
    const l = pendingLink
    pendingLink = null
    return l
  })

  ipcMain.handle('capture:prepare', (_e, sourceId: string, withAudio: boolean) => {
    if (typeof sourceId !== 'string') throw new Error('sourceId non valido')
    pendingCapture = { sourceId, withAudio: Boolean(withAudio) }
  })

  ipcMain.handle(
    'system:info',
    (): SystemInfo => ({
      platform: process.platform,
      osVersion: process.platform === 'darwin' ? process.getSystemVersion() : release(),
      systemAudio: systemAudioSupported()
    })
  )

  ipcMain.handle('system:permissions', (): PermissionsStatus => {
    if (process.platform !== 'darwin' && process.platform !== 'win32') {
      return { screen: 'granted', camera: 'granted', microphone: 'granted' }
    }
    return {
      screen: process.platform === 'darwin' ? mapStatus(systemPreferences.getMediaAccessStatus('screen')) : 'granted',
      camera: mapStatus(systemPreferences.getMediaAccessStatus('camera')),
      microphone: mapStatus(systemPreferences.getMediaAccessStatus('microphone'))
    }
  })

  ipcMain.handle('system:open-privacy', async (_e, pane: 'screen' | 'camera' | 'microphone') => {
    if (process.platform !== 'darwin') return
    const anchors = { screen: 'Privacy_ScreenCapture', camera: 'Privacy_Camera', microphone: 'Privacy_Microphone' }
    const anchor = anchors[pane]
    if (!anchor) return
    await shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${anchor}`)
  })
}

// Profilo separato (solo per sviluppo/test): permette due istanze sulla stessa macchina
const profile = process.env['PEERVIEW_PROFILE']
if (profile && /^[a-z0-9-]{1,32}$/i.test(profile)) {
  app.setPath('userData', `${app.getPath('userData')}-${profile}`)
}

// Un'unica istanza: i link peerview:// aperti dopo vanno alla finestra esistente
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // In sviluppo serve passare il percorso dello script per registrare il protocollo
  if (process.defaultApp && process.argv[1]) {
    app.setAsDefaultProtocolClient('peerview', process.execPath, [process.argv[1]])
  } else {
    app.setAsDefaultProtocolClient('peerview')
  }
  pendingLink = findLink(process.argv)

  // macOS: link aperti dal sistema
  app.on('open-url', (event, url) => {
    event.preventDefault()
    deliverLink(url)
  })

  app.whenReady().then(() => {
    // In sviluppo il Dock mostrerebbe l'icona di Electron
    if (process.platform === 'darwin' && !app.isPackaged) {
      app.dock?.setIcon(nativeImage.createFromPath(join(__dirname, '../../resources/icon.png')))
    }
    registerCaptureHandler()
    registerIpc()
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  // Windows e Linux: il link arriva come argomento della seconda istanza
  app.on('second-instance', (_e, argv) => {
    const link = findLink(argv)
    if (link) deliverLink(link)
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
