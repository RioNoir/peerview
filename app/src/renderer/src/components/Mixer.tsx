export interface ChannelView {
  id: string
  label: string
  /** dispositivi selezionabili; assente per l'audio della sorgente */
  devices?: MediaDeviceInfo[]
  deviceId?: string
  removable?: boolean
  active: boolean
  hint?: string
  toggle?: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }
}

interface Props {
  channels: ChannelView[]
  levels: Record<string, number>
  gains: Record<string, number>
  mutes: Record<string, boolean>
  onGain: (id: string, db: number) => void
  onMute: (id: string, muted: boolean) => void
  onDevice: (id: string, deviceId: string) => void
  onRemove: (id: string) => void
  onAdd: () => void
}

function meterClass(db: number): string {
  if (db > -3) return 'clip'
  if (db > -12) return 'hot'
  return ''
}

export function Mixer(p: Props): React.JSX.Element {
  return (
    <>
      <div className="section-title">Mixer audio</div>
      <div className="mixer">
        {p.channels.map((ch) => {
          const level = p.levels[ch.id] ?? -60
          const gain = p.gains[ch.id] ?? 0
          const muted = p.mutes[ch.id] ?? false
          return (
            <div className="channel" key={ch.id}>
              <div className="channel-head">
                <span>{ch.label}</span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="db">{gain > 0 ? `+${gain}` : gain} dB</span>
                  <button
                    className={`icon-btn${muted ? ' on' : ''}`}
                    aria-label={muted ? `Riattiva ${ch.label}` : `Silenzia ${ch.label}`}
                    aria-pressed={muted}
                    onClick={() => p.onMute(ch.id, !muted)}
                    disabled={!ch.active}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                      <path d="M11 5L6 9H2v6h4l5 4z" />
                      {muted ? <path d="M22 9l-6 6M16 9l6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7" />}
                    </svg>
                  </button>
                  {ch.removable && (
                    <button className="icon-btn" aria-label={`Rimuovi ${ch.label}`} onClick={() => p.onRemove(ch.id)}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <path d="M6 6l12 12M18 6L6 18" />
                      </svg>
                    </button>
                  )}
                </span>
              </div>
              <div className="meter" role="meter" aria-label={`Livello ${ch.label}`} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(level)}>
                <div className={meterClass(level)} style={{ width: `${muted || !ch.active ? 0 : ((level + 60) / 60) * 100}%` }} />
              </div>
              <input
                type="range"
                min={-30}
                max={12}
                step={1}
                value={gain}
                aria-label={`Volume ${ch.label}`}
                onChange={(e) => p.onGain(ch.id, Number(e.target.value))}
                disabled={!ch.active}
              />
              {ch.devices ? (
                <select className="select" value={ch.deviceId ?? ''} onChange={(e) => p.onDevice(ch.id, e.target.value)} aria-label={`Dispositivo per ${ch.label}`}>
                  <option value="">Nessuno</option>
                  {ch.devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Ingresso ${i + 1}`}
                    </option>
                  ))}
                </select>
              ) : null}
              {ch.toggle && (
                <label className="field inline">
                  {ch.toggle.label}
                  <input
                    type="checkbox"
                    checked={ch.toggle.checked}
                    disabled={ch.toggle.disabled}
                    onChange={(e) => ch.toggle?.onChange(e.target.checked)}
                  />
                </label>
              )}
              {ch.hint && <span className="note">{ch.hint}</span>}
            </div>
          )
        })}
        <button className="channel add" onClick={p.onAdd}>
          + Aggiungi ingresso audio
        </button>
      </div>
    </>
  )
}
