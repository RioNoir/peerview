import { useState } from 'react'
import { Webcam } from 'lucide-react'
import type { Corner, OverlaySettings, OverlayShape, OverlaySize } from '../lib/overlay'
import { CollapsibleSection, Segmented, Select, Switch } from './ui'

interface Props {
  cameras: MediaDeviceInfo[]
  settings: OverlaySettings
  enabled: boolean
  error: string | null
  /** name of the remembered camera, when it is not connected */
  missing: string | null
  onEnabled: (on: boolean) => void
  onSettings: (s: OverlaySettings) => void
}

const CORNERS: { value: Corner; label: string }[] = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-right', label: 'Bottom right' }
]

const SIZES: { value: OverlaySize; label: string }[] = [
  { value: 'small', label: 'Small' },
  { value: 'medium', label: 'Medium' },
  { value: 'large', label: 'Large' }
]

const SHAPES: { value: OverlayShape; label: string }[] = [
  { value: 'rectangle', label: 'Rectangle' },
  { value: 'round', label: 'Round' }
]

/** Webcam in a corner of the stream. Always starts collapsed. */
export function OverlayPanel({ cameras, settings, enabled, error, missing, onEnabled, onSettings }: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <CollapsibleSection
      icon={Webcam}
      title="Webcam overlay"
      open={open}
      onToggle={() => setOpen(!open)}
      summary={missing ? 'Not connected' : error ? 'Error' : enabled ? 'On' : 'Off'}
      warn={Boolean(missing || error)}
    >
      <Switch label="Show webcam on the stream" checked={enabled} disabled={cameras.length === 0 && !enabled} onChange={onEnabled} />
      {cameras.length === 0 && !missing && <span className="note">No other camera found.</span>}
      {missing && <span className="note warn">{missing} is not connected. It will come back when you plug it in.</span>}
      {error && <span className="note warn">{error}</span>}
      {enabled && (
        <>
          <Select
            label="Camera"
            value={settings.deviceId}
            options={[
              ...(missing ? [{ value: settings.deviceId, label: `${missing} (not connected)` }] : []),
              ...cameras.map((c, i) => ({ value: c.deviceId, label: c.label || `Camera ${i + 1}` }))
            ]}
            onChange={(deviceId) => onSettings({ ...settings, deviceId, label: cameras.find((c) => c.deviceId === deviceId)?.label ?? settings.label })}
          />
          <div className="field">
            <span id="overlay-corner">Position</span>
            <div className={`corner-grid${settings.shape === 'round' ? ' round' : ''}`} role="radiogroup" aria-labelledby="overlay-corner">
              {CORNERS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={settings.corner === c.value}
                  aria-label={c.label}
                  title={c.label}
                  className={`${c.value}${settings.corner === c.value ? ' active' : ''}`}
                  onClick={() => onSettings({ ...settings, corner: c.value })}
                />
              ))}
            </div>
          </div>
          <Segmented label="Shape" value={settings.shape} options={SHAPES} onChange={(shape) => onSettings({ ...settings, shape })} />
          <Segmented label="Size" value={settings.size} options={SIZES} onChange={(size) => onSettings({ ...settings, size })} />
        </>
      )}
    </CollapsibleSection>
  )
}
