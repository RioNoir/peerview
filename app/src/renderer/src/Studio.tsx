import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PermissionsStatus, SystemInfo } from '@shared/types'
import { Settings, Users } from 'lucide-react'
import { SourcePicker, type SelectedSource } from './components/SourcePicker'
import { SourcePanel } from './components/SourcePanel'
import { Brand } from './components/Brand'
import { Preview } from './components/Preview'
import { Mixer, type ChannelView } from './components/Mixer'
import { RoomPanel } from './components/RoomPanel'
import { AudioMixer } from './lib/audioMixer'
import { OverlayPanel } from './components/OverlayPanel'
import { OverlayCompositor, loadOverlaySettings, saveOverlaySettings, type OverlaySettings } from './lib/overlay'
import type { ChatMsg } from './net/chat'
import { applyVideoSettings, videoCapabilities, captureCamera, captureDesktop, captureMicrophone, captureOverlayCamera, type MicMode, listDevices, stopStream } from './lib/capture'
import { formatBitrate, loadVideoSettings, saveVideoSettings, type VideoSettings } from './lib/settings'
import { loadRoomKeys, newRoomKeys } from './lib/room'
import { HostSession, type HostRoomSettings, type ViewerInfo } from './net/host'
import { hostIdentity } from './net/identity'
import { relayUrls, webBase, type NetworkConfig } from './net/config'
import { WEB_VIEWER_BASE, type Invite } from './net/invite'

interface MicInput {
  id: string
  deviceId: string
  mode: MicMode
}

function describeError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  if (name === 'NotAllowedError') return 'Permission denied: allow Peerview to record the screen or use the camera in your system settings.'
  if (name === 'NotReadableError') return 'The device is in use by another application.'
  if (name === 'OverconstrainedError') return 'The source does not support the selected settings.'
  return err instanceof Error ? err.message : 'Unknown error while capturing.'
}

interface StudioProps {
  network: NetworkConfig
  onOpenSettings: () => void
  onOpenJoin: () => void
}

const ROOM_SETTINGS_KEY = 'peerview.roomSettings'

function loadRoomSettings(): HostRoomSettings {
  const base: HostRoomSettings = { roomName: 'My stream', maxViewers: 0, password: '', requireApproval: true, maxDirect: 4 }
  try {
    const raw = localStorage.getItem(ROOM_SETTINGS_KEY)
    // the password is never written to disk
    return raw ? { ...base, ...JSON.parse(raw), password: '' } : base
  } catch {
    return base
  }
}

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

export default function Studio({ network, onOpenSettings, onOpenJoin }: StudioProps): React.JSX.Element {
  const [sys, setSys] = useState<SystemInfo | null>(null)
  const [perm, setPerm] = useState<PermissionsStatus | null>(null)
  const [source, setSource] = useState<SelectedSource | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [devices, setDevices] = useState<{ cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }>({ cameras: [], mics: [] })
  const [video, setVideo] = useState<VideoSettings>(loadVideoSettings)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sourceAudio, setSourceAudio] = useState(true)
  const [sourceHasAudio, setSourceHasAudio] = useState(false)
  const [mics, setMics] = useState<MicInput[]>([{ id: 'mic-1', deviceId: '', mode: 'voice' }])
  const [gains, setGains] = useState<Record<string, number>>({})
  const [mutes, setMutes] = useState<Record<string, boolean>>({})
  const [monitors, setMonitors] = useState<Record<string, boolean>>({})
  const [levels, setLevels] = useState<Record<string, number>>({})
  const [roomKeys, setRoomKeys] = useState(loadRoomKeys)
  const [hostUserId, setHostUserId] = useState<string | null>(null)
  const [roomSettings, setRoomSettings] = useState<HostRoomSettings>(loadRoomSettings)
  const [live, setLive] = useState(false)
  const [starting, setStarting] = useState(false)
  const [liveSince, setLiveSince] = useState(0)
  const [now, setNow] = useState(Date.now())
  const [viewers, setViewers] = useState<ViewerInfo[]>([])
  const hostRef = useRef<HostSession | null>(null)
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [selfId, setSelfId] = useState('')
  const [overlay, setOverlay] = useState<OverlaySettings>(loadOverlaySettings)
  const [overlayOn, setOverlayOn] = useState(false)
  const [overlayError, setOverlayError] = useState<string | null>(null)
  const [overlayCam, setOverlayCam] = useState<MediaStream | null>(null)
  /** what viewers see: the source, or the source with the webcam on top */
  const [program, setProgram] = useState<MediaStream | null>(null)
  const compositorRef = useRef<OverlayCompositor | null>(null)

  const mixerRef = useRef<AudioMixer | null>(null)
  const micStreams = useRef(new Map<string, MediaStream>())
  const videoRef = useRef(video)
  videoRef.current = video

  // Audio mixer: lives as long as the window
  useEffect(() => {
    const mixer = new AudioMixer()
    mixerRef.current = mixer
    const streams = micStreams.current
    return () => {
      streams.forEach((s) => stopStream(s))
      streams.clear()
      void mixer.close()
      mixerRef.current = null
    }
  }, [])

  const refreshDevices = useCallback(async () => setDevices(await listDevices()), [])

  useEffect(() => {
    void window.peerview.systemInfo().then(setSys)
    void window.peerview.permissions().then(setPerm)
    void refreshDevices()
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [refreshDevices])

  // First launch: share the main display until the user picks something else
  useEffect(() => {
    if (!sys) return
    void window.peerview
      .listSources('screen')
      .then((list) => {
        const first = list[0]
        if (first) setSource((cur) => cur ?? { kind: 'screen', id: first.id, name: first.name, thumbnail: first.thumbnail, appIcon: null })
      })
      .catch(() => setError('Cannot read sources: check the screen recording permission.'))
  }, [sys])

  // Start/restart capture when the source changes
  const kind = source?.kind ?? null
  const selectedId = source?.id ?? null
  const systemAudio = sys?.systemAudio ?? false
  useEffect(() => {
    if (!sys || !selectedId || !kind) {
      setStream(null)
      return
    }
    let cancelled = false
    let current: MediaStream | null = null
    setLoading(true)
    setError(null)
    const run =
      kind === 'camera'
        ? captureCamera(selectedId, videoRef.current, null)
        : captureDesktop(selectedId, sourceAudio && systemAudio, videoRef.current)
    run
      .then((r) => {
        if (cancelled) {
          stopStream(r.stream)
          return
        }
        current = r.stream
        setStream(r.stream)
        setSourceHasAudio(r.hasAudio)
        const track = r.stream.getVideoTracks()[0]
        if (track) track.onended = () => !cancelled && setStream(null)
        if (kind === 'camera') void refreshDevices()
      })
      .catch((e) => !cancelled && setError(describeError(e)))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
      stopStream(current)
      setStream(null)
      setSourceHasAudio(false)
    }
  }, [sys, kind, selectedId, sourceAudio, systemAudio, video.showCursor, refreshDevices])

  // Webcam overlay: any camera except the one already used as the source
  const overlayCameras = useMemo(
    () => devices.cameras.filter((c) => !(kind === 'camera' && c.deviceId === selectedId)),
    [devices.cameras, kind, selectedId]
  )
  const overlayId = (overlayCameras.find((c) => c.deviceId === overlay.deviceId) ?? overlayCameras[0])?.deviceId ?? null
  useEffect(() => {
    if (!overlayOn || overlayId === null) return
    let cancelled = false
    let current: MediaStream | null = null
    setOverlayError(null)
    captureOverlayCamera(overlayId)
      .then((s) => {
        if (cancelled) return stopStream(s)
        current = s
        setOverlayCam(s)
        s.getVideoTracks()[0].onended = () => !cancelled && setOverlayOn(false)
        void refreshDevices()
      })
      .catch((e) => {
        if (cancelled) return
        setOverlayError(describeError(e))
        setOverlayOn(false)
      })
    return () => {
      cancelled = true
      stopStream(current)
      setOverlayCam(null)
    }
  }, [overlayOn, overlayId, refreshDevices])

  const overlayRef = useRef(overlay)
  overlayRef.current = overlay
  useEffect(() => {
    const source = stream?.getVideoTracks()[0]
    const cam = overlayCam?.getVideoTracks()[0]
    if (!source || !cam) {
      setProgram(stream)
      return
    }
    const compositor = new OverlayCompositor(source, cam, { corner: overlayRef.current.corner, size: overlayRef.current.size })
    compositorRef.current = compositor
    setProgram(new MediaStream([compositor.track]))
    return () => {
      compositorRef.current = null
      compositor.close()
    }
  }, [stream, overlayCam])

  useEffect(() => {
    saveOverlaySettings(overlay)
    compositorRef.current?.setLayout({ corner: overlay.corner, size: overlay.size })
  }, [overlay])

  // The composited track is a new one: it needs the encoder hint too
  useEffect(() => {
    const track = program?.getVideoTracks()[0]
    if (track) track.contentHint = video.priority === 'motion' ? 'motion' : 'detail'
  }, [program, video.priority])

  // Source audio into the mixer
  useEffect(() => {
    const mixer = mixerRef.current
    if (!mixer) return
    const tracks = stream?.getAudioTracks() ?? []
    mixer.setInput('source', tracks.length ? new MediaStream(tracks) : null)
    mixer.setGainDb('source', gains['source'] ?? 0)
    mixer.setMuted('source', mutes['source'] ?? false)
    mixer.setMonitor('source', monitors['source'] ?? false)
    // gains/mutes are applied by their handlers; here only on stream change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream])

  // Video settings applied live
  useEffect(() => {
    saveVideoSettings(video)
    if (stream) void applyVideoSettings(stream, video, kind === 'camera' ? 'camera' : 'desktop').catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video, stream])

  // Audio level metering
  useEffect(() => {
    const t = setInterval(() => {
      const mixer = mixerRef.current
      if (!mixer) return
      const next: Record<string, number> = { source: mixer.level('source') }
      for (const m of mics) next[m.id] = mixer.level(m.id)
      setLevels(next)
    }, 66)
    return () => clearInterval(t)
  }, [mics])

  const setMicDevice = useCallback(
    async (id: string, deviceId: string, mode: MicMode) => {
      setMics((list) => list.map((m) => (m.id === id ? { ...m, deviceId, mode } : m)))
      const mixer = mixerRef.current
      stopStream(micStreams.current.get(id) ?? null)
      micStreams.current.delete(id)
      mixer?.setInput(id, null)
      if (!deviceId) return
      try {
        const s = await captureMicrophone(deviceId, mode)
        micStreams.current.set(id, s)
        mixer?.setInput(id, s)
        mixer?.setGainDb(id, gains[id] ?? 0)
        mixer?.setMuted(id, mutes[id] ?? false)
        mixer?.setMonitor(id, monitors[id] ?? false)
        void refreshDevices()
      } catch (e) {
        setError(describeError(e))
      }
    },
    [gains, mutes, monitors, refreshDevices]
  )

  const onGain = (id: string, db: number): void => {
    setGains((g) => ({ ...g, [id]: db }))
    mixerRef.current?.setGainDb(id, db)
  }
  const onMute = (id: string, muted: boolean): void => {
    setMutes((m) => ({ ...m, [id]: muted }))
    mixerRef.current?.setMuted(id, muted)
  }
  const onMonitor = (id: string, on: boolean): void => {
    setMonitors((m) => ({ ...m, [id]: on }))
    mixerRef.current?.setMonitor(id, on)
  }
  const addMic = (): void => setMics((list) => [...list, { id: `mic-${Date.now()}`, deviceId: '', mode: 'voice' }])
  const removeMic = (id: string): void => {
    stopStream(micStreams.current.get(id) ?? null)
    micStreams.current.delete(id)
    mixerRef.current?.removeInput(id)
    setMics((list) => list.filter((m) => m.id !== id))
  }

  useEffect(() => {
    void hostIdentity().then((id) => setHostUserId(id.userId))
  }, [])

  const invite: Invite | null = useMemo(
    () => (hostUserId ? { v: 1, r: roomKeys.r, k: roomKeys.k, h: hostUserId, s: relayUrls(network) } : null),
    [hostUserId, roomKeys, network]
  )

  // Outgoing stream: source video + mixer output, a single audio track
  const outgoing = useMemo(() => {
    const v = program?.getVideoTracks()[0]
    const mixer = mixerRef.current
    if (!v || !mixer) return null
    return new MediaStream([v, mixer.outputTrack])
  }, [program])

  useEffect(() => {
    if (outgoing && hostRef.current) void hostRef.current.replaceStream(outgoing)
  }, [outgoing])

  useEffect(() => {
    localStorage.setItem(ROOM_SETTINGS_KEY, JSON.stringify({ ...roomSettings, password: '' }))
    void hostRef.current?.updateSettings(roomSettings)
  }, [roomSettings])

  useEffect(() => {
    hostRef.current?.setVideoSettings(video)
  }, [video])

  useEffect(() => {
    if (!live) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [live])

  const startLive = async (): Promise<void> => {
    if (!invite || !outgoing || hostRef.current) return
    setStarting(true)
    try {
      const session = new HostSession(invite, network, roomSettings, outgoing, video)
      hostRef.current = session
      session.onChange(setViewers)
      setMessages([])
      session.onChat = setMessages
      await session.start()
      setSelfId(session.peerId)
      setLive(true)
      setLiveSince(Date.now())
      setNow(Date.now())
    } catch (e) {
      hostRef.current = null
      setError(e instanceof Error ? `Cannot start the room: ${e.message}` : 'Cannot start the room.')
    } finally {
      setStarting(false)
    }
  }

  const stopLive = async (): Promise<void> => {
    const session = hostRef.current
    hostRef.current = null
    setLive(false)
    setViewers([])
    await session?.stop()
  }

  useEffect(() => {
    window.peerview.setLive(live)
    return () => window.peerview.setLive(false)
  }, [live])

  // Window closing: notify viewers
  useEffect(() => () => void hostRef.current?.stop(), [])

  const channels: ChannelView[] = useMemo(() => {
    const list: ChannelView[] = []
    if (kind && kind !== 'camera') {
      list.push({
        id: 'source',
        label: 'System audio',
        icon: 'system',
        active: sourceHasAudio,
        hint: !systemAudio
          ? 'Requires macOS 14.2 or later.'
          : !sourceAudio
            ? 'Turned off: enable it from Change source.'
            : monitors['source']
              ? 'Listening to system audio can cause an echo: it already plays on your speakers.'
              : kind === 'window'
              ? 'Audio from the whole system is captured: single-app audio is coming later.'
              : stream && !sourceHasAudio
                ? 'System audio is not available on this device.'
                : undefined
      })
    }
    mics.forEach((m, i) => {
      list.push({
        id: m.id,
        label: i === 0 ? 'Microphone' : `Input ${i + 1}`,
        icon: 'mic',
        devices: devices.mics,
        deviceId: m.deviceId,
        micMode: m.mode,
        removable: i > 0,
        active: Boolean(m.deviceId)
      })
    })
    return list
  }, [kind, sourceHasAudio, sourceAudio, systemAudio, stream, mics, devices.mics, monitors])

  const trackSettings = stream?.getVideoTracks()[0]?.getSettings()
  const resolutionLabel = trackSettings?.width ? `${trackSettings.width}×${trackSettings.height}` : ''
  const showScreenBanner = sys?.platform === 'darwin' && kind !== 'camera' && perm && perm.screen !== 'granted'
  const watchingCount = viewers.filter((v) => v.state === 'watching').length
  const sentKbps = viewers.reduce((sum, v) => sum + (v.kbps ?? 0), 0)
  const uploadHint = live
    ? `Current upload: ${formatBitrate(sentKbps)}\nExpected max: ${formatBitrate(video.bitrate * Math.max(1, watchingCount))}`
    : `Bandwidth per viewer: ${formatBitrate(video.bitrate)}${
        roomSettings.maxViewers ? `\nWith ${roomSettings.maxViewers} viewers: ${formatBitrate(video.bitrate * roomSettings.maxViewers)}` : ''
      }`

  return (
    <div className="app">
      <header className={`titlebar${sys?.platform === 'darwin' ? ' mac' : ''}`}>
        <Brand />
        <span className="room-name">{roomSettings.roomName}</span>
        <span className="spacer" />
        {live ? (
          <span className="status-pill live">
            <span className="dot" />
            LIVE · {formatElapsed(now - liveSince)}
          </span>
        ) : (
          <span className="status-pill idle">
            <span className="dot" />
            {stream ? 'READY' : 'NO SOURCE'}
          </span>
        )}
        <button className="btn" onClick={onOpenJoin} disabled={live}>
          <Users size={15} aria-hidden="true" />
          Join
        </button>
        <button className="icon-btn" onClick={onOpenSettings} disabled={live} aria-label="Network settings" title="Network settings">
          <Settings size={16} />
        </button>
      </header>
      {showScreenBanner && (
        <div className="banner" role="alert">
          Peerview does not have screen recording permission yet.
          <span className="spacer" />
          <button className="btn" onClick={() => void window.peerview.openPrivacySettings('screen')}>
            Open settings
          </button>
        </div>
      )}
      <div className="workspace">
        <SourcePanel
          source={source}
          resolutionLabel={resolutionLabel}
          maxSize={kind === 'camera' ? videoCapabilities(stream) : null}
          onChangeSource={() => {
            void refreshDevices()
            setPickerOpen(true)
          }}
          video={video}
          onVideo={setVideo}
          overlay={
            <OverlayPanel
              cameras={overlayCameras}
              settings={{ ...overlay, deviceId: overlayId ?? '' }}
              enabled={overlayOn && overlayId !== null}
              error={overlayError}
              onEnabled={setOverlayOn}
              onSettings={setOverlay}
            />
          }
        />
        <main className="center">
          <Preview stream={program} loading={loading} error={error} />
          <Mixer
            channels={channels}
            levels={levels}
            gains={gains}
            mutes={mutes}
            monitors={monitors}
            onMonitor={onMonitor}
            onGain={onGain}
            onMute={onMute}
            onDevice={(id, d) => void setMicDevice(id, d, mics.find((m) => m.id === id)?.mode ?? 'voice')}
            onMicMode={(id, mode) => void setMicDevice(id, mics.find((m) => m.id === id)?.deviceId ?? '', mode)}
            onRemove={removeMic}
            onAdd={addMic}
          />
        </main>
        <RoomPanel
          invite={invite}
          onNewRoom={() => setRoomKeys(newRoomKeys())}
          settings={roomSettings}
          onSettings={setRoomSettings}
          canStart={Boolean(outgoing && invite)}
          live={live}
          starting={starting}
          onStart={() => void startLive()}
          onStop={() => void stopLive()}
          viewers={viewers}
          onApprove={(id) => void hostRef.current?.approve(id)}
          onDeny={(id) => void hostRef.current?.deny(id)}
          uploadHint={uploadHint}
          networkLabel={network.mode === 'cloud' ? 'Cloud (public relays)' : 'Selfhosted'}
          messages={messages}
          selfId={selfId}
          onChat={(t) => hostRef.current?.sendChat(t)}
          webBase={webBase(network, WEB_VIEWER_BASE)}
        />
      </div>
      {pickerOpen && (
        <SourcePicker
          current={source}
          cameras={devices.cameras}
          systemAudio={{ supported: systemAudio, enabled: sourceAudio }}
          onClose={() => setPickerOpen(false)}
          onConfirm={(s, withAudio) => {
            // Video devices start at their largest mode; the user can pick a smaller one afterwards
            if (s.kind === 'camera' && source?.id !== s.id) setVideo((v) => ({ ...v, resolution: 'source' }))
            setSourceAudio(withAudio)
            setSource(s)
            setPickerOpen(false)
          }}
        />
      )}
    </div>
  )
}
