import { Webcam } from 'lucide-react'
import type { Corner, OverlaySettings, OverlaySize } from '../lib/overlay'
import { SectionTitle, Segmented, Select, Switch } from './ui'

interface Props {
  cameras: MediaDeviceInfo[]
  settings: OverlaySettings
  enabled: boolean
  error: string | null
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

/** Webcam in a corner of the stream. */
export function OverlayPanel({ cameras, settings, enabled, error, onEnabled, onSettings }: Props): React.JSX.Element {
  return (
    <>
      <SectionTitle icon={Webcam}>Webcam overlay</SectionTitle>
      <Switch label="Show webcam on the stream" checked={enabled} disabled={cameras.length === 0} onChange={onEnabled} />
      {cameras.length === 0 && <span className="note">No other camera found.</span>}
      {error && <span className="note warn">{error}</span>}
      {enabled && (
        <>
          <Select
            label="Camera"
            value={settings.deviceId}
            options={cameras.map((c, i) => ({ value: c.deviceId, label: c.label || `Camera ${i + 1}` }))}
            onChange={(deviceId) => onSettings({ ...settings, deviceId })}
          />
          <div className="field">
            <span id="overlay-corner">Position</span>
            <div className="corner-grid" role="radiogroup" aria-labelledby="overlay-corner">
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
          <Segmented label="Size" value={settings.size} options={SIZES} onChange={(size) => onSettings({ ...settings, size })} />
        </>
      )}
    </>
  )
}
