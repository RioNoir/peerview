import { app, BrowserWindow, dialog, nativeImage, powerSaveBlocker, desktopCapturer, ipcMain, session, shell, systemPreferences } from 'electron'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { release } from 'node:os'
import type { DesktopSource, PermissionsStatus, PermissionState, SystemInfo } from '@shared/types'

/** Source picked in the UI, consumed by the next getDisplayMedia call. */
let pendingCapture: { sourceId: string; withAudio: boolean } | null = null
/** peerview:// link received before the window was ready. */
let pendingLink: string | null = null
/** keeps the OS from suspending the app while it is live */
let awakeId: number | null = null

// Without these, Chromium lowers the priority of a covered or minimized window (EcoQoS on Windows)
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')

function setAwake(on: boolean): void {
  if (on && awakeId === null) awakeId = powerSaveBlocker.start('prevent-app-suspension')
  else if (!on && awakeId !== null) {
    powerSaveBlocker.stop(awakeId)
    awakeId = null
  }
}

/** Closing the window ends the stream for everyone: while live, ask first. */
function confirmClose(win: BrowserWindow): void {
  let asking = false
  let confirmed = false
  let quitting = false
  const onQuit = (): void => {
    quitting = true
  }
  app.on('before-quit', onQuit)
  win.on('close', (event) => {
    const quit = quitting
    quitting = false
    if (awakeId === null || confirmed) return
    event.preventDefault()
    if (asking) return
    asking = true
    if (win.isMinimized()) win.restore()
    win.show()
    // Not the sync version, which would freeze the stream while the question is open
    void dialog
      .showMessageBox(win, {
        type: 'warning',
        message: 'You are live. Close Peerview?',
        detail: 'The stream will end and everyone watching will be disconnected.',
        buttons: ['Keep streaming', 'End stream and close'],
        defaultId: 0,
        cancelId: 0,
        noLink: true
      })
      .then(({ response }) => {
        asking = false
        if (response !== 1 || win.isDestroyed()) return
        confirmed = true
        if (quit) app.quit()
        else win.close()
      })
  })
  // The page is gone, and the stream with it
  win.webContents.on('render-process-gone', () => setAwake(false))
  win.on('closed', () => {
    app.off('before-quit', onQuit)
    setAwake(false)
  })
}

/**
 * Laptops with two graphics cards run apps on the integrated one unless told otherwise, video encoding included.
 * This is the same per-app choice as Windows Settings > Display > Graphics, where it can be changed: one already made is kept.
 */
function preferDedicatedGpu(): void {
  if (process.platform !== 'win32' || !app.isPackaged) return
  const key = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences'
  const run = (...args: string[]): boolean => {
    try {
      execFileSync('reg.exe', args, { stdio: 'ignore', windowsHide: true, timeout: 2000 })
      return true
    } catch {
      return false
    }
  }
  if (run('query', key, '/v', process.execPath)) return
  run('add', key, '/v', process.execPath, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f')
}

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
      nodeIntegration: false,
      // The host is usually behind the game or app being streamed: audio and encoding must keep full speed
      backgroundThrottling: false
    }
  })

  win.once('ready-to-show', () => win.show())
  confirmClose(win)

  // External links open in the system browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // The only in-app window: the pop-out source preview, filled by the renderer
    if (url === 'about:blank' && frameName === 'peerview-preview') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 960,
          height: 540,
          minWidth: 320,
          minHeight: 180,
          title: 'Peerview preview',
          backgroundColor: '#000000',
          autoHideMenuBar: true,
          icon: join(__dirname, '../../resources/icon.png'),
          webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false }
        }
      }
    }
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

  // Allow only the permissions that are actually needed
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['media', 'display-capture', 'clipboard-sanitized-write', 'fullscreen'].includes(permission))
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

  ipcMain.on('live:set', (_e, live: boolean) => setAwake(Boolean(live)))

  ipcMain.handle('link:take', () => {
    const l = pendingLink
    pendingLink = null
    return l
  })

  ipcMain.handle('capture:prepare', (_e, sourceId: string, withAudio: boolean) => {
    if (typeof sourceId !== 'string') throw new Error('invalid sourceId')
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

// Before the graphics process starts, which reads it only once
preferDedicatedGpu()

// Separate profile (development/testing only): allows two instances on the same machine
const profile = process.env['PEERVIEW_PROFILE']
if (profile && /^[a-z0-9-]{1,32}$/i.test(profile)) {
  app.setPath('userData', `${app.getPath('userData')}-${profile}`)
}

// Single instance: peerview:// links opened later go to the existing window
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  // In development the script path must be passed to register the protocol
  if (process.defaultApp && process.argv[1]) {
    app.setAsDefaultProtocolClient('peerview', process.execPath, [process.argv[1]])
  } else {
    app.setAsDefaultProtocolClient('peerview')
  }
  pendingLink = findLink(process.argv)

  // macOS: links opened by the system
  app.on('open-url', (event, url) => {
    event.preventDefault()
    deliverLink(url)
  })

  app.whenReady().then(() => {
    // In development the Dock would show the Electron icon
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

  // Windows and Linux: the link arrives as an argument of the second instance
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
