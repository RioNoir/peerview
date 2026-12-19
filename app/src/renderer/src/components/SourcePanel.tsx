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
  { id: 'screen', label: 'Entire screen' },
  { id: 'window', label: 'Application window' },
  { id: 'camera', label: 'Webcam / video device' }
]

export function SourcePanel(p: Props): React.JSX.Element {
  const set = <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]): void =>
    p.onVideo({ ...p.video, [key]: value })

  return (
    <aside className="panel left" aria-label="Source and video settings">
      <div className="section-title">Video source</div>
      <div className="kind-list" role="radiogroup" aria-label="Source type">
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
          Device
          <select className="select" value={p.selectedId ?? ''} onChange={(e) => p.onSelect(e.target.value)}>
            <option value="" disabled>
              Choose a device
            </option>
            {p.cameras.map((c, i) => (
              <option key={c.deviceId} value={c.deviceId}>
                {c.label || `Camera ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <div className="section-title">
            {p.kind === 'screen' ? 'Displays' : 'Open windows'}
            <span style={{ flex: 1 }} />
            <button className="link-btn" onClick={p.onRefresh}>
              Refresh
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
                {p.sourcesError ?? 'No sources found.'}
              </span>
            )}
          </div>
        </>
      )}

      <div className="section-title">Video settings</div>
      <label className="field">
        Resolution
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
        Max bitrate per viewer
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
        Priority
        <select className="select" value={p.video.priority} onChange={(e) => set('priority', e.target.value as VideoSettings['priority'])}>
          <option value="motion">Smoothness (games, video)</option>
          <option value="detail">Sharpness (text, code)</option>
        </select>
      </label>
      {p.kind !== 'camera' && (
        <label className="field inline">
          Show cursor
          <input type="checkbox" checked={p.video.showCursor} onChange={(e) => set('showCursor', e.target.checked)} />
        </label>
      )}
    </aside>
  )
}
