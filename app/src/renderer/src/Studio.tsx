import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DesktopSource, PermissionsStatus, SourceKind, SystemInfo } from '@shared/types'
import { SourcePanel } from './components/SourcePanel'
import { Brand } from './components/Brand'
import { Preview } from './components/Preview'
import { Mixer, type ChannelView } from './components/Mixer'
import { RoomPanel } from './components/RoomPanel'
import { AudioMixer } from './lib/audioMixer'
import { applyVideoSettings, captureCamera, captureDesktop, captureMicrophone, listDevices, stopStream } from './lib/capture'
import { formatBitrate, loadVideoSettings, saveVideoSettings, type VideoSettings } from './lib/settings'
import { loadRoomKeys, newRoomKeys } from './lib/room'
import { HostSession, type HostRoomSettings, type ViewerInfo } from './net/host'
import { hostIdentity } from './net/identity'
import { relayUrls, webBase, type NetworkConfig } from './net/config'
import { WEB_VIEWER_BASE, type Invite } from './net/invite'

interface MicInput {
  id: string
  deviceId: string
}

function describeError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : ''
  if (name === 'NotAllowedError') return 'Permesso negato: consenti a Peerview la registrazione dello schermo o la fotocamera nelle impostazioni di sistema.'
  if (name === 'NotReadableError') return 'Il dispositivo è occupato da un\'altra applicazione.'
  if (name === 'OverconstrainedError') return 'La sorgente non supporta le impostazioni scelte.'
  return err instanceof Error ? err.message : 'Errore sconosciuto durante la cattura.'
}

interface StudioProps {
  network: NetworkConfig
  onOpenSettings: () => void
  onOpenJoin: () => void
}

const ROOM_SETTINGS_KEY = 'peerview.roomSettings'

function loadRoomSettings(): HostRoomSettings {
  const base: HostRoomSettings = { roomName: 'La mia diretta', maxViewers: 0, password: '', requireApproval: true, maxDirect: 4 }
  try {
    const raw = localStorage.getItem(ROOM_SETTINGS_KEY)
    // la password non viene mai salvata su disco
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
  const [kind, setKind] = useState<SourceKind>('screen')
  const [sources, setSources] = useState<DesktopSource[]>([])
  const [devices, setDevices] = useState<{ cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }>({ cameras: [], mics: [] })
  const [selected, setSelected] = useState<Record<SourceKind, string | null>>({ screen: null, window: null, camera: null })
  const [video, setVideo] = useState<VideoSettings>(loadVideoSettings)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sourcesError, setSourcesError] = useState<string | null>(null)
  const [sourceAudio, setSourceAudio] = useState(true)
  const [sourceHasAudio, setSourceHasAudio] = useState(false)
  const [mics, setMics] = useState<MicInput[]>([{ id: 'mic-1', deviceId: '' }])
  const [gains, setGains] = useState<Record<string, number>>({})
  const [mutes, setMutes] = useState<Record<string, boolean>>({})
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

  const mixerRef = useRef<AudioMixer | null>(null)
  const micStreams = useRef(new Map<string, MediaStream>())
  const videoRef = useRef(video)
  videoRef.current = video

  // Mixer audio: vive quanto la finestra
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

  const refreshSources = useCallback(async () => {
    if (kind === 'camera') return
    let list: DesktopSource[] = []
    try {
      list = await window.peerview.listSources(kind)
      setSourcesError(null)
    } catch {
      setSourcesError('Impossibile leggere le sorgenti: controlla il permesso di registrazione dello schermo.')
    }
    setSources(list)
    // Sullo schermo seleziona il primo display se non c'è una scelta
    setSelected((sel) => (sel[kind] || kind !== 'screen' || !list[0] ? sel : { ...sel, screen: list[0].id }))
  }, [kind])

  useEffect(() => {
    setSources([])
    void refreshSources()
  }, [refreshSources])

  // Avvio/riavvio della cattura quando cambia la sorgente
  const selectedId = selected[kind]
  const systemAudio = sys?.systemAudio ?? false
  useEffect(() => {
    if (!sys || !selectedId) {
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

  // Audio della sorgente nel mixer
  useEffect(() => {
    const mixer = mixerRef.current
    if (!mixer) return
    const tracks = stream?.getAudioTracks() ?? []
    mixer.setInput('source', tracks.length ? new MediaStream(tracks) : null)
    mixer.setGainDb('source', gains['source'] ?? 0)
    mixer.setMuted('source', mutes['source'] ?? false)
    // gains/mutes applicati dai loro handler; qui solo al cambio di stream
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream])

  // Impostazioni video applicate dal vivo
  useEffect(() => {
    saveVideoSettings(video)
    if (stream) void applyVideoSettings(stream, video).catch(() => undefined)
  }, [video, stream])

  // Misura dei livelli audio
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
    async (id: string, deviceId: string) => {
      setMics((list) => list.map((m) => (m.id === id ? { ...m, deviceId } : m)))
      const mixer = mixerRef.current
      stopStream(micStreams.current.get(id) ?? null)
      micStreams.current.delete(id)
      mixer?.setInput(id, null)
      if (!deviceId) return
      try {
        const s = await captureMicrophone(deviceId)
        micStreams.current.set(id, s)
        mixer?.setInput(id, s)
        mixer?.setGainDb(id, gains[id] ?? 0)
        mixer?.setMuted(id, mutes[id] ?? false)
        void refreshDevices()
      } catch (e) {
        setError(describeError(e))
      }
    },
    [gains, mutes, refreshDevices]
  )

  const onGain = (id: string, db: number): void => {
    setGains((g) => ({ ...g, [id]: db }))
    mixerRef.current?.setGainDb(id, db)
  }
  const onMute = (id: string, muted: boolean): void => {
    setMutes((m) => ({ ...m, [id]: muted }))
    mixerRef.current?.setMuted(id, muted)
  }
  const addMic = (): void => setMics((list) => [...list, { id: `mic-${Date.now()}`, deviceId: '' }])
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

  // Flusso in uscita: video della sorgente + uscita del mixer, una traccia audio sola
  const outgoing = useMemo(() => {
    const v = stream?.getVideoTracks()[0]
    const mixer = mixerRef.current
    if (!v || !mixer) return null
    return new MediaStream([v, mixer.outputTrack])
  }, [stream])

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
      await session.start()
      setLive(true)
      setLiveSince(Date.now())
      setNow(Date.now())
    } catch (e) {
      hostRef.current = null
      setError(e instanceof Error ? `Impossibile avviare la stanza: ${e.message}` : 'Impossibile avviare la stanza.')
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

  // Chiusura della finestra: avvisa gli spettatori
  useEffect(() => () => void hostRef.current?.stop(), [])

  const channels: ChannelView[] = useMemo(() => {
    const list: ChannelView[] = []
    if (kind !== 'camera') {
      list.push({
        id: 'source',
        label: 'Audio di sistema',
        active: sourceHasAudio,
        toggle: {
          label: 'Cattura audio',
          checked: sourceAudio && systemAudio,
          disabled: !systemAudio,
          onChange: setSourceAudio
        },
        hint: !systemAudio
          ? 'Richiede macOS 14.2 o successivo.'
          : kind === 'window'
            ? "Viene catturato l'audio dell'intero sistema: l'audio della sola app arriverà più avanti."
            : sourceAudio && stream && !sourceHasAudio
              ? 'Audio di sistema non disponibile su questo dispositivo.'
              : undefined
      })
    }
    mics.forEach((m, i) => {
      list.push({
        id: m.id,
        label: i === 0 ? 'Microfono' : `Ingresso ${i + 1}`,
        devices: devices.mics,
        deviceId: m.deviceId,
        removable: i > 0,
        active: Boolean(m.deviceId)
      })
    })
    return list
  }, [kind, sourceHasAudio, sourceAudio, systemAudio, stream, mics, devices.mics])

  const showScreenBanner = sys?.platform === 'darwin' && kind !== 'camera' && perm && perm.screen !== 'granted'
  const watchingCount = viewers.filter((v) => v.state === 'watching').length
  const sentKbps = viewers.reduce((sum, v) => sum + (v.kbps ?? 0), 0)
  const uploadHint = live
    ? `Upload attuale: ${formatBitrate(sentKbps)}\nMassimo previsto: ${formatBitrate(video.bitrate * Math.max(1, watchingCount))}`
    : `Banda per spettatore: ${formatBitrate(video.bitrate)}${
        roomSettings.maxViewers ? `\nCon ${roomSettings.maxViewers} spettatori: ${formatBitrate(video.bitrate * roomSettings.maxViewers)}` : ''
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
            IN DIRETTA · {formatElapsed(now - liveSince)}
          </span>
        ) : (
          <span className="status-pill idle">
            <span className="dot" />
            {stream ? 'PRONTO' : 'NESSUNA SORGENTE'}
          </span>
        )}
        <button className="btn" onClick={onOpenJoin} disabled={live}>
          Partecipa
        </button>
        <button className="icon-btn" onClick={onOpenSettings} disabled={live} aria-label="Impostazioni di rete">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
          </svg>
        </button>
      </header>
      {showScreenBanner && (
        <div className="banner" role="alert">
          Peerview non ha ancora il permesso di registrare lo schermo.
          <span className="spacer" />
          <button className="btn" onClick={() => void window.peerview.openPrivacySettings('screen')}>
            Apri impostazioni
          </button>
        </div>
      )}
      <div className="workspace">
        <SourcePanel
          kind={kind}
          onKind={setKind}
          sources={sources}
          cameras={devices.cameras}
          selectedId={selectedId}
          onSelect={(id) => setSelected((s) => ({ ...s, [kind]: id }))}
          onRefresh={() => void refreshSources()}
          sourcesError={sourcesError}
          video={video}
          onVideo={setVideo}
        />
        <main className="center">
          <Preview stream={stream} loading={loading} error={error} />
          <Mixer
            channels={channels}
            levels={levels}
            gains={gains}
            mutes={mutes}
            onGain={onGain}
            onMute={onMute}
            onDevice={(id, d) => void setMicDevice(id, d)}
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
          networkLabel={network.mode === 'cloud' ? 'Cloud (relay pubblici)' : 'Selfhosted'}
          webBase={webBase(network, WEB_VIEWER_BASE)}
        />
      </div>
    </div>
  )
}
