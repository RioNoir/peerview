import { useCallback, useEffect, useMemo, useState } from 'react'
import { AppWindow, Camera, Monitor, RefreshCw, Search, X } from 'lucide-react'
import type { DesktopSource, SourceKind } from '@shared/types'
import { Switch } from './ui'

export interface SelectedSource {
  kind: SourceKind
  id: string
  name: string
  thumbnail: string
  appIcon: string | null
}

interface Props {
  current: SelectedSource | null
  cameras: MediaDeviceInfo[]
  systemAudio: { supported: boolean; enabled: boolean }
  onConfirm: (source: SelectedSource, withAudio: boolean) => void
  onClose: () => void
}

const TABS: { kind: SourceKind; label: string; icon: typeof Monitor }[] = [
  { kind: 'screen', label: 'Screens', icon: Monitor },
  { kind: 'window', label: 'Windows', icon: AppWindow },
  { kind: 'camera', label: 'Webcams & devices', icon: Camera }
]

const CONFIRM: Record<SourceKind, string> = {
  screen: 'Use this screen',
  window: 'Use this window',
  camera: 'Use this device'
}

/** Window name as "App — title" when the OS gives both. */
function splitWindowName(name: string): { app: string; title: string } {
  const parts = name.split(/ [—–-] /)
  if (parts.length > 1) return { app: parts[parts.length - 1], title: parts.slice(0, -1).join(' — ') }
  return { app: name, title: '' }
}

export function SourcePicker({ current, cameras, systemAudio, onConfirm, onClose }: Props): React.JSX.Element {
  const [tab, setTab] = useState<SourceKind>(current?.kind ?? 'screen')
  const [sources, setSources] = useState<DesktopSource[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<SelectedSource | null>(current)
  const [withAudio, setWithAudio] = useState(systemAudio.enabled)

  const load = useCallback(async (kind: SourceKind) => {
    if (kind === 'camera') return
    setLoading(true)
    try {
      setSources(await window.peerview.listSources(kind))
      setError(null)
    } catch {
      setSources([])
      setError('Cannot read sources: check the screen recording permission in your system settings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    setSources([])
    void load(tab)
  }, [tab, load])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const items: SelectedSource[] = useMemo(() => {
    if (tab === 'camera') {
      return cameras.map((c, i) => ({ kind: 'camera', id: c.deviceId, name: c.label || `Camera ${i + 1}`, thumbnail: '', appIcon: null }))
    }
    const q = query.trim().toLowerCase()
    return sources
      .filter((s) => !q || s.name.toLowerCase().includes(q))
      .map((s) => ({ kind: tab, id: s.id, name: s.name, thumbnail: s.thumbnail, appIcon: s.appIcon }))
  }, [tab, sources, cameras, query])

  const pickedHere = picked && picked.kind === tab ? picked : null

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal picker" role="dialog" aria-modal="true" aria-labelledby="picker-title">
        <div className="picker-head">
          <h2 id="picker-title">What do you want to share?</h2>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="picker-tabs">
          <div className="tabs" role="tablist" aria-label="Source type">
            {TABS.map(({ kind, label, icon: Icon }) => (
              <button key={kind} role="tab" aria-selected={tab === kind} className={tab === kind ? 'active' : ''} onClick={() => setTab(kind)}>
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
          <span className="spacer" />
          {tab === 'window' && (
            <label className="search">
              <Search size={15} aria-hidden="true" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search windows" aria-label="Search windows" autoFocus />
            </label>
          )}
          {tab !== 'camera' && (
            <button className="icon-btn" onClick={() => void load(tab)} aria-label="Refresh" title="Refresh">
              <RefreshCw size={15} />
            </button>
          )}
        </div>

        <div className="picker-grid" role="listbox" aria-label="Sources">
          {items.map((s) => {
            const { app, title } = s.kind === 'window' ? splitWindowName(s.name) : { app: s.name, title: '' }
            const selected = pickedHere?.id === s.id
            return (
              <button
                key={s.id}
                role="option"
                aria-selected={selected}
                className={`picker-item${selected ? ' active' : ''}`}
                onClick={() => setPicked(s)}
                onDoubleClick={() => onConfirm(s, withAudio)}
                title={s.name}
              >
                <span className="thumb">
                  {s.thumbnail ? <img src={s.thumbnail} alt="" /> : <Camera size={36} aria-hidden="true" />}
                </span>
                <span className="label">
                  {s.appIcon ? <img src={s.appIcon} alt="" /> : s.kind === 'screen' ? <Monitor size={14} aria-hidden="true" /> : null}
                  <span>{app}</span>
                </span>
                {title && <span className="sub">{title}</span>}
              </button>
            )
          })}
          {items.length === 0 && (
            <p className={`note${error ? ' warn' : ''}`} style={{ gridColumn: '1 / -1' }}>
              {error ?? (loading ? 'Loading…' : tab === 'camera' ? 'No cameras found.' : query ? 'No windows match your search.' : 'No sources found.')}
            </p>
          )}
        </div>

        <div className="picker-foot">
          {tab !== 'camera' ? (
            <Switch
              label={systemAudio.supported ? 'Also share system audio' : 'System audio requires macOS 14.2 or later'}
              checked={withAudio && systemAudio.supported}
              disabled={!systemAudio.supported}
              onChange={setWithAudio}
            />
          ) : (
            <span className="note">Add the camera microphone from the audio mixer.</span>
          )}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn go" disabled={!pickedHere} onClick={() => pickedHere && onConfirm(pickedHere, withAudio)}>
            {CONFIRM[tab]}
          </button>
        </div>
      </div>
    </div>
  )
}
