import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PermissionsStatus, SystemInfo } from '@shared/types'
import { Settings, Users } from 'lucide-react'
import { SourcePicker, type SelectedSource } from './components/SourcePicker'
import { ConfirmDialog } from './components/ConfirmDialog'
import { SourcePanel } from './components/SourcePanel'
import { Brand } from './components/Brand'
import { Preview } from './components/Preview'
import { Mixer, type ChannelView } from './components/Mixer'
import { RoomPanel } from './components/RoomPanel'
import { AudioMixer } from './lib/audioMixer'
import { OverlayPanel } from './components/OverlayPanel'
import { OverlayCompositor, overlayLayout, type OverlaySettings } from './lib/overlay'
import { StatsBar } from './components/StatsBar'
import { TemplateBar } from './components/TemplateBar'
import {
  SETUP_REV,
  findDevice,
  findSource,
  loadSetup,
  loadTemplates,
  sameSetup,
  saveSetup,
  saveTemplates,
  type MicInput,
  type SavedSource,
  type StreamSetup,
  type Template
} from './lib/setup'
import type { ChatMsg } from './net/chat'
import { applyVideoSettings, videoCapabilities, captureCamera, captureDesktop, captureMicrophone, captureOverlayCamera, listDevices, stopStream } from './lib/capture'
import { tuneForContent } from './lib/content'
import { formatBitrate, type VideoSettings } from './lib/settings'
import { loadRoomKeys, newRoomKeys } from './lib/room'
import { CODEC_MIME, HostSession, type HostRoomSettings, type ViewerInfo } from './net/host'
import { hostIdentity } from './net/identity'
import { relayUrls, webBase, type NetworkConfig } from './net/config'
import { WEB_VIEWER_BASE, type Invite } from './net/invite'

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

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000)
  const pad = (n: number): string => String(n).padStart(2, '0')
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

export default function Studio({ network, onOpenSettings, onOpenJoin }: StudioProps): React.JSX.Element {
  const [sys, setSys] = useState<SystemInfo | null>(null)
  const [perm, setPerm] = useState<PermissionsStatus | null>(null)
  // What was chosen last time, restored piece by piece
  const [initial] = useState(loadSetup)
  const [source, setSource] = useState<SelectedSource | null>(null)
  /** remembered source not found yet, e.g. a window that is not open */
  const [wanted, setWanted] = useState<SavedSource | null>(initial.source)
  /** looked for and not there */
  const [sourceMissing, setSourceMissing] = useState(false)
  const [templates, setTemplates] = useState<Template[]>(loadTemplates)
  const [templateId, setTemplateId] = useState(() => localStorage.getItem('peerview.template') ?? '')
  /** a remembered setup had a password, which is never saved: ask for it again */
  const [passwordReminder, setPasswordReminder] = useState(initial.hasPassword)
  const [devicesReady, setDevicesReady] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [devices, setDevices] = useState<{ cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }>({ cameras: [], mics: [] })
  const [video, setVideo] = useState<VideoSettings>(initial.video)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sourceAudio, setSourceAudio] = useState(initial.sourceAudio)
  const [sourceHasAudio, setSourceHasAudio] = useState(false)
  const [mics, setMics] = useState<MicInput[]>(initial.mics)
  const [gains, setGains] = useState<Record<string, number>>(initial.gains)
  const [mutes, setMutes] = useState<Record<string, boolean>>(initial.mutes)
  const [monitors, setMonitors] = useState<Record<string, boolean>>({})
  const [levels, setLevels] = useState<Record<string, number>>({})
  const [roomKeys, setRoomKeys] = useState(loadRoomKeys)
  const [hostUserId, setHostUserId] = useState<string | null>(null)
  const [roomSettings, setRoomSettings] = useState<HostRoomSettings>({ ...initial.room, password: '' })
  const [live, setLive] = useState(false)
  const [confirmingEnd, setConfirmingEnd] = useState(false)
  const [starting, setStarting] = useState(false)
  const [liveSince, setLiveSince] = useState(0)
  const [now, setNow] = useState(Date.now())
  const [viewers, setViewers] = useState<ViewerInfo[]>([])
  const hostRef = useRef<HostSession | null>(null)
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [selfId, setSelfId] = useState('')
  const [overlay, setOverlay] = useState<OverlaySettings>(initial.overlay)
  const [overlayOn, setOverlayOn] = useState(initial.overlayOn)
  const [overlayError, setOverlayError] = useState<string | null>(null)
  const [overlayCam, setOverlayCam] = useState<MediaStream | null>(null)
  /** what viewers see: the source, or the source with the webcam on top */
  const [program, setProgram] = useState<MediaStream | null>(null)
  const compositorRef = useRef<OverlayCompositor | null>(null)

  const mixerRef = useRef<AudioMixer | null>(null)
  /** running (or starting) capture of each input */
  const micStreams = useRef(new Map<string, { key: string; stream: MediaStream | null }>())
  const videoRef = useRef(video)
  videoRef.current = video

  // Audio mixer: lives as long as the window
  useEffect(() => {
    const mixer = new AudioMixer()
    mixerRef.current = mixer
    const streams = micStreams.current
    return () => {
      streams.forEach((s) => stopStream(s.stream))
      streams.clear()
      void mixer.close()
      mixerRef.current = null
    }
  }, [])

  const refreshDevices = useCallback(async () => {
    setDevices(await listDevices())
    setDevicesReady(true)
  }, [])

  useEffect(() => {
    void window.peerview.systemInfo().then(setSys)
    void window.peerview.permissions().then(setPerm)
    void refreshDevices()
    navigator.mediaDevices.addEventListener('devicechange', refreshDevices)
    return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices)
  }, [refreshDevices])

  // First launch: share the main display until the user picks something else
  useEffect(() => {
    if (!sys || initial.source) return
    void window.peerview
      .listSources('screen')
      .then((list) => {
        const first = list[0]
        if (first) setSource((cur) => cur ?? { kind: 'screen', id: first.id, name: first.name, thumbnail: first.thumbnail, appIcon: null })
      })
      .catch(() => setError('Cannot read sources: check the screen recording permission.'))
  }, [sys, initial])

  // Look for the remembered source, and keep looking while it is not there
  useEffect(() => {
    setSourceMissing(false)
    if (!sys || !wanted) return
    if (wanted.kind === 'camera') {
      const cam = findDevice(devices.cameras, { deviceId: wanted.id, label: wanted.name })
      if (cam) {
        setSource({ kind: 'camera', id: cam.deviceId, name: cam.label || wanted.name, thumbnail: '', appIcon: null })
        setWanted(null)
      } else setSourceMissing(devicesReady)
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const look = async (): Promise<void> => {
      const list = await window.peerview.listSources(wanted.kind as 'screen' | 'window').catch(() => [])
      if (cancelled) return
      const found = findSource(list, wanted)
      if (found) {
        setSource({ kind: found.kind, id: found.id, name: found.name, thumbnail: found.thumbnail, appIcon: found.appIcon })
        setWanted(null)
      } else {
        setSourceMissing(true)
        timer = setTimeout(() => void look(), 4000)
      }
    }
    void look()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [sys, wanted, devices.cameras, devicesReady])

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
  // A remembered camera is never replaced by another one without asking
  const overlayId = (overlay.deviceId ? findDevice(overlayCameras, overlay) : overlayCameras[0])?.deviceId ?? null
  const overlayMissing = overlayOn && devicesReady && overlayId === null && Boolean(overlay.deviceId)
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
        s.getVideoTracks()[0].onended = () => !cancelled && setOverlayCam(null)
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
    const compositor = new OverlayCompositor(source, cam, overlayLayout(overlayRef.current))
    compositorRef.current = compositor
    setProgram(new MediaStream([compositor.track]))
    return () => {
      compositorRef.current = null
      compositor.close()
    }
  }, [stream, overlayCam])

  useEffect(() => {
    compositorRef.current?.setLayout(overlayLayout(overlay))
  }, [overlay])

  // Tell the encoder what kind of picture it gets, on the track that is actually sent
  useEffect(() => {
    const track = program?.getVideoTracks()[0]
    if (!track) return
    if (video.priority === 'auto' && kind !== 'camera') return tuneForContent(track, video.encoder, CODEC_MIME[video.codec])
    track.contentHint = video.priority === 'detail' ? 'detail' : 'motion'
  }, [program, video.priority, video.encoder, video.codec, kind])

  // Volume, mute and local listening of every input
  const levelsRef = useRef({ gains, mutes, monitors })
  levelsRef.current = { gains, mutes, monitors }
  const applyLevels = useCallback(() => {
    const mixer = mixerRef.current
    if (!mixer) return
    for (const id of ['source', ...micStreams.current.keys()]) {
      mixer.setGainDb(id, levelsRef.current.gains[id] ?? 0)
      mixer.setMuted(id, levelsRef.current.mutes[id] ?? false)
      mixer.setMonitor(id, levelsRef.current.monitors[id] ?? false)
    }
  }, [])
  useEffect(applyLevels, [applyLevels, gains, mutes, monitors])

  // Source audio into the mixer
  useEffect(() => {
    const mixer = mixerRef.current
    if (!mixer) return
    const tracks = stream?.getAudioTracks() ?? []
    mixer.setInput('source', tracks.length ? new MediaStream(tracks) : null)
    applyLevels()
  }, [stream, applyLevels])

  // Video settings applied live
  useEffect(() => {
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

  // Audio inputs: open what is chosen and connected, close the rest. Also reopens a device plugged back in.
  useEffect(() => {
    if (!devicesReady) return
    const running = micStreams.current
    const stop = (id: string): void => {
      stopStream(running.get(id)?.stream ?? null)
      running.delete(id)
      mixerRef.current?.removeInput(id)
    }
    for (const id of [...running.keys()]) if (!mics.some((m) => m.id === id)) stop(id)
    for (const m of mics) {
      const device = findDevice(devices.mics, m)
      const key = device ? `${device.deviceId}|${m.mode}` : ''
      if ((running.get(m.id)?.key ?? '') === key) continue
      stop(m.id)
      if (!device) continue
      const entry: { key: string; stream: MediaStream | null } = { key, stream: null }
      running.set(m.id, entry)
      captureMicrophone(device.deviceId, m.mode)
        .then((s) => {
          // Changed or removed while it was opening
          if (running.get(m.id) !== entry) return stopStream(s)
          entry.stream = s
          mixerRef.current?.setInput(m.id, s)
          applyLevels()
          s.getAudioTracks()[0].onended = () => {
            if (running.get(m.id) === entry) stop(m.id)
            void refreshDevices()
          }
        })
        .catch((e) => running.get(m.id) === entry && setError(describeError(e)))
    }
  }, [mics, devices.mics, devicesReady, applyLevels, refreshDevices])

  const updateMic = (id: string, change: Partial<MicInput>): void => setMics((list) => list.map((m) => (m.id === id ? { ...m, ...change } : m)))
  const onGain = (id: string, db: number): void => setGains((g) => ({ ...g, [id]: db }))
  const onMute = (id: string, muted: boolean): void => setMutes((m) => ({ ...m, [id]: muted }))
  const onMonitor = (id: string, on: boolean): void => setMonitors((m) => ({ ...m, [id]: on }))
  const addMic = (): void => setMics((list) => [...list, { id: `mic-${Date.now()}`, deviceId: '', label: '', mode: 'voice' }])
  const removeMic = (id: string): void => setMics((list) => list.filter((m) => m.id !== id))

  // Everything chosen, as remembered for the next launch and saved in templates
  const setup: StreamSetup = useMemo(() => {
    const { password, ...room } = roomSettings
    const inputs = ['source', ...mics.map((m) => m.id)]
    const only = <T,>(values: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(values).filter(([id]) => inputs.includes(id)))
    return {
      rev: SETUP_REV,
      source: wanted ?? (source && { kind: source.kind, id: source.id, name: source.name }),
      sourceAudio,
      video,
      mics,
      gains: only(gains),
      mutes: only(mutes),
      overlay,
      overlayOn,
      room,
      hasPassword: Boolean(password) || passwordReminder
    }
  }, [wanted, source, sourceAudio, video, mics, gains, mutes, overlay, overlayOn, roomSettings, passwordReminder])
  useEffect(() => saveSetup(setup), [setup])
  useEffect(() => localStorage.setItem('peerview.template', templateId), [templateId])

  const activeTemplate = templates.find((t) => t.id === templateId)
  const changeTemplates = (list: Template[]): void => {
    setTemplates(list)
    saveTemplates(list)
  }
  const applyTemplate = (id: string): void => {
    const t = templates.find((x) => x.id === id)
    if (!t) return
    const s = t.setup
    setTemplateId(id)
    setError(null)
    if (s.source && !(source && source.kind === s.source.kind && source.name === s.source.name)) {
      // Stop showing the old source right away: the new one may take a moment, or not be open
      setSource(null)
      setWanted(s.source)
    } else setWanted(null)
    setSourceAudio(s.sourceAudio)
    setVideo(s.video)
    setMics(s.mics)
    setGains(s.gains)
    setMutes(s.mutes)
    setMonitors({})
    setOverlay(s.overlay)
    setOverlayOn(s.overlayOn)
    // A password already typed stays: a template can never open a protected room
    setRoomSettings({ ...s.room, password: roomSettings.password })
    setPasswordReminder(s.hasPassword && !roomSettings.password)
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
    setConfirmingEnd(false)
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
        deviceId: findDevice(devices.mics, m)?.deviceId ?? m.deviceId,
        micMode: m.mode,
        removable: i > 0,
        active: Boolean(findDevice(devices.mics, m)),
        missing: devicesReady && m.deviceId && !findDevice(devices.mics, m) ? m.label || 'Saved device' : undefined
      })
    })
    return list
  }, [kind, sourceHasAudio, sourceAudio, systemAudio, stream, mics, devices.mics, devicesReady, monitors])

  const trackSettings = stream?.getVideoTracks()[0]?.getSettings()
  const resolutionLabel = trackSettings?.width ? `${trackSettings.width}×${trackSettings.height}` : ''
  const showScreenBanner = sys?.platform === 'darwin' && kind !== 'camera' && perm && perm.screen !== 'granted'
  const watchingCount = viewers.filter((v) => v.state === 'watching').length
  const sentKbps = viewers.reduce((sum, v) => sum + (v.kbps ?? 0), 0)
  const encoders = [...new Set(viewers.flatMap((v) => v.encoder ?? []))].join(', ')
  const stats = [
    ...(live
      ? [
          { label: 'Upload', value: formatBitrate(sentKbps < 1000 ? sentKbps : Math.round(sentKbps / 100) * 100) },
          ...(encoders ? [{ label: 'Encoder', value: encoders }] : []),
          { label: 'Expected max', value: formatBitrate(video.bitrate * Math.max(1, watchingCount)) }
        ]
      : [
          { label: 'Per viewer', value: formatBitrate(video.bitrate) },
          ...(roomSettings.maxViewers
            ? [{ label: `With ${roomSettings.maxViewers} viewers`, value: formatBitrate(video.bitrate * roomSettings.maxViewers) }]
            : [])
        ]),
    { label: 'Network', value: network.mode === 'cloud' ? 'Cloud (public relays)' : 'Selfhosted' }
  ]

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
          templates={
            <TemplateBar
              templates={templates}
              activeId={templateId}
              modified={Boolean(activeTemplate) && !sameSetup(activeTemplate!.setup, setup)}
              onApply={applyTemplate}
              onCreate={(name) => {
                const id = crypto.randomUUID()
                changeTemplates([...templates, { id, name, setup }])
                setTemplateId(id)
              }}
              onUpdate={() => changeTemplates(templates.map((t) => (t.id === templateId ? { ...t, setup } : t)))}
              onDelete={() => {
                changeTemplates(templates.filter((t) => t.id !== templateId))
                setTemplateId('')
              }}
            />
          }
          source={source}
          waitingFor={sourceMissing ? wanted : null}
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
              settings={{ ...overlay, deviceId: overlayId ?? overlay.deviceId }}
              enabled={overlayOn}
              missing={overlayMissing ? overlay.label || 'Saved camera' : null}
              error={overlayError}
              onEnabled={(on) => {
                setOverlayOn(on)
                // Remember which camera it is, even when the first one was picked automatically
                const cam = overlayCameras.find((c) => c.deviceId === overlayId)
                if (on && cam) setOverlay({ ...overlay, deviceId: cam.deviceId, label: cam.label })
              }}
              onSettings={setOverlay}
            />
          }
        />
        <main className="center">
          <div className="center-scroll">
            <Preview
              stream={program}
              loading={loading}
              error={error}
              waitingFor={wanted && sourceMissing ? wanted.name : null}
            />
            <Mixer
              channels={channels}
              levels={levels}
              gains={gains}
              mutes={mutes}
              monitors={monitors}
              onMonitor={onMonitor}
              onGain={onGain}
              onMute={onMute}
              onDevice={(id, deviceId) => updateMic(id, { deviceId, label: devices.mics.find((d) => d.deviceId === deviceId)?.label ?? '' })}
              onMicMode={(id, mode) => updateMic(id, { mode })}
              onRemove={removeMic}
              onAdd={addMic}
            />
          </div>
          <StatsBar live={live} stats={stats} />
        </main>
        <RoomPanel
          invite={invite}
          onNewRoom={() => setRoomKeys(newRoomKeys())}
          settings={roomSettings}
          onSettings={(s) => {
            setRoomSettings(s)
            if (s.password) setPasswordReminder(false)
          }}
          passwordReminder={passwordReminder}
          onDismissReminder={() => setPasswordReminder(false)}
          canStart={Boolean(outgoing && invite)}
          live={live}
          starting={starting}
          onStart={() => void startLive()}
          onStop={() => setConfirmingEnd(true)}
          viewers={viewers}
          onApprove={(id) => void hostRef.current?.approve(id)}
          onDeny={(id) => void hostRef.current?.deny(id)}
          messages={messages}
          selfId={selfId}
          onChat={(t) => hostRef.current?.sendChat(t)}
          webBase={webBase(network, WEB_VIEWER_BASE)}
        />
      </div>
      {confirmingEnd && (
        <ConfirmDialog
          title="End the stream?"
          message={
            watchingCount === 0
              ? 'Nobody is watching right now.'
              : `${watchingCount === 1 ? '1 viewer' : `${watchingCount} viewers`} will be disconnected.`
          }
          confirmLabel="End stream"
          cancelLabel="Keep streaming"
          onConfirm={() => void stopLive()}
          onCancel={() => setConfirmingEnd(false)}
        />
      )}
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
            setWanted(null)
            setSource(s)
            setPickerOpen(false)
          }}
        />
      )}
    </div>
  )
}
