import type { DesktopSource, SourceKind } from '@shared/types'
import {
  BITRATE_OPTIONS,
  CODECS,
  FPS_OPTIONS,
  RESOLUTIONS,
  formatBitrate,
  type VideoSettings
} from '../lib/settings'

interface Props {
  kind: SourceKind
  onKind: (k: SourceKind) => void
  sources: DesktopSource[]
  cameras: MediaDeviceInfo[]
  selectedId: string | null
  onSelect: (id: string) => void
  onRefresh: () => void
  sourcesError: string | null
  video: VideoSettings
  onVideo: (v: VideoSettings) => void
}

const KINDS: { id: SourceKind; label: string }[] = [
  { id: 'screen', label: 'Schermo intero' },
  { id: 'window', label: 'Finestra applicazione' },
  { id: 'camera', label: 'Webcam / dispositivo video' }
]

export function SourcePanel(p: Props): React.JSX.Element {
  const set = <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]): void =>
    p.onVideo({ ...p.video, [key]: value })

  return (
    <aside className="panel left" aria-label="Sorgente e impostazioni video">
      <div className="section-title">Sorgente video</div>
      <div className="kind-list" role="radiogroup" aria-label="Tipo di sorgente">
        {KINDS.map((k) => (
          <button
            key={k.id}
            role="radio"
            aria-checked={p.kind === k.id}
            className={`kind-btn${p.kind === k.id ? ' active' : ''}`}
            onClick={() => p.onKind(k.id)}
          >
            {k.label}
          </button>
        ))}
      </div>

      {p.kind === 'camera' ? (
        <label className="field">
          Dispositivo
          <select className="select" value={p.selectedId ?? ''} onChange={(e) => p.onSelect(e.target.value)}>
            <option value="" disabled>
              Scegli un dispositivo
            </option>
            {p.cameras.map((c, i) => (
              <option key={c.deviceId} value={c.deviceId}>
                {c.label || `Videocamera ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <div className="section-title">
            {p.kind === 'screen' ? 'Display' : 'Finestre aperte'}
            <span style={{ flex: 1 }} />
            <button className="link-btn" onClick={p.onRefresh}>
              Aggiorna
            </button>
          </div>
          <div className="source-grid">
            {p.sources.map((s) => (
              <button
                key={s.id}
                className={`source-card${p.selectedId === s.id ? ' active' : ''}`}
                onClick={() => p.onSelect(s.id)}
                title={s.name}
              >
                {s.thumbnail ? <img className="thumb" src={s.thumbnail} alt="" /> : <div className="thumb" />}
                <span className="name">
                  {s.appIcon && <img src={s.appIcon} alt="" />}
                  {s.name}
                </span>
              </button>
            ))}
            {p.sources.length === 0 && (
              <span className={`note${p.sourcesError ? ' warn' : ''}`} style={{ gridColumn: '1 / -1' }}>
                {p.sourcesError ?? 'Nessuna sorgente trovata.'}
              </span>
            )}
          </div>
        </>
      )}

      <div className="section-title">Impostazioni video</div>
      <label className="field">
        Risoluzione
        <select className="select" value={p.video.resolution} onChange={(e) => set('resolution', e.target.value as VideoSettings['resolution'])}>
          {RESOLUTIONS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Frame rate
        <select className="select" value={p.video.fps} onChange={(e) => set('fps', Number(e.target.value))}>
          {FPS_OPTIONS.map((f) => (
            <option key={f} value={f}>
              {f} fps
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Bitrate massimo per spettatore
        <select className="select" value={p.video.bitrate} onChange={(e) => set('bitrate', Number(e.target.value))}>
          {BITRATE_OPTIONS.map((b) => (
            <option key={b} value={b}>
              {formatBitrate(b)}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Codec
        <select className="select" value={p.video.codec} onChange={(e) => set('codec', e.target.value as VideoSettings['codec'])}>
          {CODECS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Priorità
        <select className="select" value={p.video.priority} onChange={(e) => set('priority', e.target.value as VideoSettings['priority'])}>
          <option value="motion">Fluidità (giochi, video)</option>
          <option value="detail">Nitidezza (testo, codice)</option>
        </select>
      </label>
      {p.kind !== 'camera' && (
        <label className="field inline">
          Mostra il cursore
          <input type="checkbox" checked={p.video.showCursor} onChange={(e) => set('showCursor', e.target.checked)} />
        </label>
      )}
    </aside>
  )
}
