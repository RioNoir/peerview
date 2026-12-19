import { RESOLUTIONS, type VideoSettings } from './settings'

export type CaptureKind = 'desktop' | 'camera'

function sizeConstraints(settings: VideoSettings, kind: CaptureKind = 'desktop'): MediaTrackConstraints {
  const res = RESOLUTIONS.find((r) => r.id === settings.resolution)
  if (kind === 'camera') {
    // Cameras pick a small default mode (often 640×480) unless asked for more:
    // "ideal" selects the closest mode the device supports; native = the largest one.
    return {
      width: { ideal: res?.width ?? 7680 },
      height: { ideal: res?.height ?? 4320 },
      frameRate: { ideal: settings.fps }
    }
  }
  const c: MediaTrackConstraints = { frameRate: { ideal: settings.fps, max: settings.fps } }
  if (res?.width && res.height) {
    // max keeps the source aspect ratio without upscaling
    c.width = { max: res.width }
    c.height = { max: res.height }
  }
  return c
}

/** Largest size and frame rate the current video device can deliver, if it reports them. */
export function videoCapabilities(stream: MediaStream | null): { width: number; height: number; fps: number } | null {
  const track = stream?.getVideoTracks()[0]
  const caps = track && typeof track.getCapabilities === 'function' ? track.getCapabilities() : null
  if (!caps?.width?.max || !caps.height?.max) return null
  return { width: caps.width.max, height: caps.height.max, fps: Math.round(caps.frameRate?.max ?? 0) }
}

export interface CaptureResult {
  stream: MediaStream
  /** true if the requested audio track was obtained too */
  hasAudio: boolean
}

export async function captureDesktop(
  sourceId: string,
  withAudio: boolean,
  settings: VideoSettings
): Promise<CaptureResult> {
  const video = {
    ...sizeConstraints(settings),
    cursor: settings.showCursor ? 'always' : 'never'
  } as MediaTrackConstraints

  const attempt = async (audio: boolean): Promise<MediaStream> => {
    await window.peerview.prepareCapture(sourceId, audio)
    return navigator.mediaDevices.getDisplayMedia({ video, audio })
  }

  let stream: MediaStream
  try {
    stream = await attempt(withAudio)
  } catch (err) {
    // If system audio is unavailable, fall back to video only
    if (!withAudio) throw err
    stream = await attempt(false)
  }
  applyHint(stream, settings)
  return { stream, hasAudio: stream.getAudioTracks().length > 0 }
}

export async function captureCamera(
  deviceId: string,
  settings: VideoSettings,
  audioDeviceId: string | null
): Promise<CaptureResult> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { deviceId: { exact: deviceId }, ...sizeConstraints(settings, 'camera') },
    audio: audioDeviceId ? { deviceId: { exact: audioDeviceId } } : false
  })
  applyHint(stream, settings)
  return { stream, hasAudio: stream.getAudioTracks().length > 0 }
}

export async function captureMicrophone(deviceId: string): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId === 'default' ? undefined : { exact: deviceId },
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false
    },
    video: false
  })
}

/** Applies new settings to an active capture, when possible. */
export async function applyVideoSettings(stream: MediaStream, settings: VideoSettings, kind: CaptureKind = 'desktop'): Promise<void> {
  const track = stream.getVideoTracks()[0]
  if (!track) return
  applyHint(stream, settings)
  await track.applyConstraints(sizeConstraints(settings, kind))
}

function applyHint(stream: MediaStream, settings: VideoSettings): void {
  const track = stream.getVideoTracks()[0]
  if (track) track.contentHint = settings.priority === 'motion' ? 'motion' : 'detail'
}

export async function listDevices(): Promise<{ cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return {
    cameras: devices.filter((d) => d.kind === 'videoinput'),
    mics: devices.filter((d) => d.kind === 'audioinput')
  }
}

export function stopStream(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop())
}
