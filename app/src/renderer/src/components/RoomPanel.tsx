import { useState } from 'react'
import { appLink, webLink, type RoomIdentity } from '../lib/room'

export interface RoomSettings {
  maxViewers: number
  password: string
  requireApproval: boolean
}

interface Props {
  room: RoomIdentity
  onNewRoom: () => void
  settings: RoomSettings
  onSettings: (s: RoomSettings) => void
  ready: boolean
  uploadHint: string
}

const WEB_VIEWER_BASE = 'https://rionoir.github.io/peerview'

export function RoomPanel(p: Props): React.JSX.Element {
  const [linkType, setLinkType] = useState<'app' | 'web'>('app')
  const [copied, setCopied] = useState(false)
  const link = linkType === 'app' ? appLink(p.room) : webLink(p.room, WEB_VIEWER_BASE)

  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const set = <K extends keyof RoomSettings>(k: K, v: RoomSettings[K]): void => p.onSettings({ ...p.settings, [k]: v })

  return (
    <aside className="panel right" aria-label="Stanza">
      <div className="section-title">Stanza</div>
      <label className="field">
        Link per
        <select className="select" value={linkType} onChange={(e) => setLinkType(e.target.value as 'app' | 'web')}>
          <option value="app">App Peerview</option>
          <option value="web">Browser</option>
        </select>
      </label>
      <div className="link-box">{link}</div>
      <div className="row">
        <button className="btn primary" onClick={() => void copy()}>
          {copied ? 'Copiato' : 'Copia link'}
        </button>
        <button className="btn" onClick={p.onNewRoom} title="Genera un nuovo link: quello vecchio smette di funzionare">
          Nuovo
        </button>
      </div>

      <label className="field inline">
        Spettatori massimi
        <input
          className="input small"
          type="number"
          min={0}
          value={p.settings.maxViewers}
          onChange={(e) => set('maxViewers', Math.max(0, Number(e.target.value) || 0))}
          aria-describedby="max-hint"
        />
      </label>
      <span className="note" id="max-hint">
        0 = nessun limite
      </span>
      <label className="field">
        Password (facoltativa)
        <input
          className="input"
          type="password"
          autoComplete="new-password"
          value={p.settings.password}
          onChange={(e) => set('password', e.target.value)}
          placeholder="Nessuna"
        />
      </label>
      <label className="field inline">
        Approva chi entra
        <input type="checkbox" checked={p.settings.requireApproval} onChange={(e) => set('requireApproval', e.target.checked)} />
      </label>

      <div className="section-title">Spettatori · 0{p.settings.maxViewers ? ` / ${p.settings.maxViewers}` : ''}</div>
      <span className="note">Nessuno spettatore collegato.</span>

      <div style={{ flex: 1 }} />
      <div className="stats">{p.uploadHint}</div>
      <button className="btn go" disabled title="Il collegamento con gli spettatori arriva nel prossimo passo">
        Avvia diretta
      </button>
      <span className="note">{p.ready ? 'La trasmissione agli spettatori arriva nel prossimo passo.' : 'Scegli una sorgente per iniziare.'}</span>
    </aside>
  )
}
