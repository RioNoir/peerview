import { Headphones, Mic, Plus, Volume2, VolumeX, X } from 'lucide-react'
import { SectionTitle, Select, Switch } from './ui'
import { MIC_MODES, type MicMode } from '../lib/capture'

export interface ChannelView {
  id: string
  label: string
  icon: 'system' | 'mic'
  /** selectable devices; absent for the source audio */
  devices?: MediaDeviceInfo[]
  deviceId?: string
  removable?: boolean
  active: boolean
  hint?: string
  micMode?: MicMode
  /** name of the remembered device, when it is not connected */
  missing?: string
  toggle?: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }
}

interface Props {
  channels: ChannelView[]
  levels: Record<string, number>
  gains: Record<string, number>
  mutes: Record<string, boolean>
  monitors: Record<string, boolean>
  onMonitor: (id: string, on: boolean) => void
  onGain: (id: string, db: number) => void
  onMute: (id: string, muted: boolean) => void
  onDevice: (id: string, deviceId: string) => void
  onMicMode: (id: string, mode: MicMode) => void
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
      <SectionTitle icon={Volume2}>Audio</SectionTitle>
      <div className="mixer">
        {p.channels.map((ch) => {
          const level = p.levels[ch.id] ?? -60
          const gain = p.gains[ch.id] ?? 0
          const muted = p.mutes[ch.id] ?? false
          const monitoring = p.monitors[ch.id] ?? false
          return (
            <div className="channel" key={ch.id}>
              <div className="channel-head">
                <span className="channel-name">
                  {ch.icon === 'mic' ? <Mic size={15} className="accent" aria-hidden="true" /> : <Volume2 size={15} className="accent" aria-hidden="true" />}
                  {ch.label}
                </span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button
                    className={`icon-btn${monitoring ? ' listening' : ''}`}
                    aria-label={monitoring ? `Stop listening to ${ch.label}` : `Listen to ${ch.label}`}
                    title={monitoring ? 'Stop listening' : ch.icon === 'mic' ? 'Listen (use headphones to avoid feedback)' : 'Listen locally'}
                    aria-pressed={monitoring}
                    onClick={() => p.onMonitor(ch.id, !monitoring)}
                    disabled={!ch.active}
                  >
                    <Headphones size={14} aria-hidden="true" />
                  </button>
                  <button
                    className={`icon-btn${muted ? ' on' : ''}`}
                    aria-label={muted ? `Unmute ${ch.label}` : `Mute ${ch.label}`}
                    aria-pressed={muted}
                    onClick={() => p.onMute(ch.id, !muted)}
                    disabled={!ch.active}
                  >
                    {muted ? <VolumeX size={14} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                  </button>
                  {ch.removable && (
                    <button className="icon-btn" aria-label={`Remove ${ch.label}`} onClick={() => p.onRemove(ch.id)}>
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </span>
              </div>
              <div className="meter" role="meter" aria-label={`${ch.label} level`} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(level)}>
                <div className={meterClass(level)} style={{ width: `${muted || !ch.active ? 0 : ((level + 60) / 60) * 100}%` }} />
              </div>
<div className="gain-row">
              <input
                type="range"
                min={-30}
                max={12}
                step={1}
                value={gain}
                aria-label={`${ch.label} volume`}
                onChange={(e) => p.onGain(ch.id, Number(e.target.value))}
                disabled={!ch.active}
              />
                <span className="db">{gain > 0 ? `+${gain}` : gain} dB</span>
              </div>
              {ch.devices ? (
                <Select
                  ariaLabel={`Device for ${ch.label}`}
                  value={ch.deviceId ?? ''}
                  options={[{ value: '', label: 'None' }, ...(ch.missing ? [{ value: ch.deviceId ?? '', label: `${ch.missing} (not connected)` }] : []), ...ch.devices.map((d, i) => ({ value: d.deviceId, label: d.label || `Input ${i + 1}` }))]}
                  onChange={(v) => p.onDevice(ch.id, v)}
                />
              ) : null}
              {ch.micMode && ch.active && (
                <Select ariaLabel={`Sound type for ${ch.label}`} value={ch.micMode} options={MIC_MODES} onChange={(v) => p.onMicMode(ch.id, v)} />
              )}
              {ch.toggle && (
                <Switch label={ch.toggle.label} checked={ch.toggle.checked} disabled={ch.toggle.disabled} onChange={ch.toggle.onChange} />
              )}
              {ch.missing && <span className="note warn">Not connected. It will come back when you plug it in.</span>}
              {ch.hint && <span className="note">{ch.hint}</span>}
            </div>
          )
        })}
        <button className="channel add" onClick={p.onAdd}>
          <Plus size={16} aria-hidden="true" />
          Add audio input
        </button>
      </div>
    </>
  )
}
