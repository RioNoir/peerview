import { RESOLUTIONS, type VideoSettings } from './settings'

function sizeConstraints(settings: VideoSettings): MediaTrackConstraints {
  const res = RESOLUTIONS.find((r) => r.id === settings.resolution)
  const c: MediaTrackConstraints = { frameRate: { ideal: settings.fps, max: settings.fps } }
  if (res?.width && res.height) {
    // max mantiene le proporzioni della sorgente senza ingrandirla
    c.width = { max: res.width }
    c.height = { max: res.height }
  }
  return c
}

export interface CaptureResult {
  stream: MediaStream
  /** true se è stata ottenuta anche la traccia audio richiesta */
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
    // Se l'audio di sistema non è disponibile, ripiega sul solo video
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
    video: { deviceId: { exact: deviceId }, ...sizeConstraints(settings) },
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

/** Applica le nuove impostazioni a una cattura già attiva, quando possibile. */
export async function applyVideoSettings(stream: MediaStream, settings: VideoSettings): Promise<void> {
  const track = stream.getVideoTracks()[0]
  if (!track) return
  applyHint(stream, settings)
  await track.applyConstraints(sizeConstraints(settings))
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
