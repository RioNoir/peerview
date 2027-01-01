type DeviceVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

/** Phones and tablets on the web page: fullscreen belongs to the player of the device. */
export function usesDevicePlayer(): boolean {
  const inApp = 'peerview' in window
  return !inApp && matchMedia('(pointer: coarse)').matches
}

/**
 * Opens the video fullscreen with the controls of the device. iPhones can only
 * do this on the video itself: there the rest of the page never goes fullscreen.
 */
export function openDevicePlayer(v: DeviceVideo): void {
  // Only Safari's engine, the one of every iPhone and iPad browser, has presentation modes
  if ('webkitSetPresentationMode' in v || !document.fullscreenEnabled) {
    try {
      v.webkitEnterFullscreen?.()
    } catch {
      // No picture yet: nothing to show fullscreen
    }
    return
  }
  // Elsewhere the browser draws its controls only when the video asks for them
  v.controls = true
  v.requestFullscreen().catch(() => (v.controls = false))
}

/** Puts the page's own controls back when the player of the device closes. */
export function watchDevicePlayer(v: HTMLVideoElement): () => void {
  const onChange = (): void => {
    if (document.fullscreenElement !== v) v.controls = false
  }
  // iOS pauses the video on the way out, before and after telling the page, but a live stream has to go on
  const resume = (): void => void v.play().catch(() => undefined)
  let timer: ReturnType<typeof setTimeout> | undefined
  const onEnd = (): void => {
    resume()
    v.addEventListener('pause', resume)
    clearTimeout(timer)
    timer = setTimeout(() => v.removeEventListener('pause', resume), 1000)
  }
  document.addEventListener('fullscreenchange', onChange)
  v.addEventListener('webkitendfullscreen', onEnd)
  return () => {
    clearTimeout(timer)
    v.removeEventListener('pause', resume)
    document.removeEventListener('fullscreenchange', onChange)
    v.removeEventListener('webkitendfullscreen', onEnd)
  }
}
