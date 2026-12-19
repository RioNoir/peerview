import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DesktopSource, PermissionsStatus, SourceKind, SystemInfo } from '@shared/types'
import { SourcePanel } from './components/SourcePanel'
import { Preview } from './components/Preview'
import { Mixer, type ChannelView } from './components/Mixer'
import { RoomPanel, type RoomSettings } from './components/RoomPanel'
import { AudioMixer } from './lib/audioMixer'
import { applyVideoSettings, captureCamera, captureDesktop, captureMicrophone, listDevices, stopStream } from './lib/capture'
import { formatBitrate, loadVideoSettings, saveVideoSettings, type VideoSettings } from './lib/settings'
import { createRoomIdentity } from './lib/room'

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

export default function App(): React.JSX.Element {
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
  const [room, setRoom] = useState(createRoomIdentity)
  const [roomSettings, setRoomSettings] = useState<RoomSettings>({ maxViewers: 0, password: '', requireApproval: true })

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
  const uploadHint = `Banda per spettatore: ${formatBitrate(video.bitrate)}${
    roomSettings.maxViewers ? `\nCon ${roomSettings.maxViewers} spettatori: ${formatBitrate(video.bitrate * roomSettings.maxViewers)}` : ''
  }`

  return (
    <div className="app">
      <header className={`titlebar${sys?.platform === 'darwin' ? ' mac' : ''}`}>
        <strong>Peerview</strong>
        <span className="room-name">Nuova stanza</span>
        <span className="spacer" />
        <span className="status-pill idle">
          <span className="dot" />
          {stream ? 'PRONTO' : 'NESSUNA SORGENTE'}
        </span>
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
          room={room}
          onNewRoom={() => setRoom(createRoomIdentity())}
          settings={roomSettings}
          onSettings={setRoomSettings}
          ready={Boolean(stream)}
          uploadHint={uploadHint}
        />
      </div>
    </div>
  )
}
