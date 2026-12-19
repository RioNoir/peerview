import { useState } from 'react'
import { appLink, webLink, type Invite } from '../net/invite'
import type { HostRoomSettings, ViewerInfo } from '../net/host'

interface Props {
  invite: Invite | null
  onNewRoom: () => void
  settings: HostRoomSettings
  onSettings: (s: HostRoomSettings) => void
  canStart: boolean
  live: boolean
  starting: boolean
  onStart: () => void
  onStop: () => void
  viewers: ViewerInfo[]
  onApprove: (peerId: string) => void
  onDeny: (peerId: string) => void
  uploadHint: string
  networkLabel: string
  webBase: string
}

export function RoomPanel(p: Props): React.JSX.Element {
  const [linkType, setLinkType] = useState<'app' | 'web'>('app')
  const [copied, setCopied] = useState(false)
  const link = p.invite ? (linkType === 'app' ? appLink(p.invite) : webLink(p.invite, p.webBase)) : 'Generazione del link…'

  const copy = async (): Promise<void> => {
    if (!p.invite) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const set = <K extends keyof HostRoomSettings>(k: K, v: HostRoomSettings[K]): void => p.onSettings({ ...p.settings, [k]: v })

  const watching = p.viewers.filter((v) => v.state === 'watching')
  const names = new Map(p.viewers.map((v) => [v.peerId, v.name]))
  const pending = p.viewers.filter((v) => v.state === 'pending')

  return (
    <aside className="panel right" aria-label="Stanza">
      <div className="section-title">Stanza</div>
      <label className="field">
        Nome
        <input className="input" value={p.settings.roomName} maxLength={60} onChange={(e) => set('roomName', e.target.value)} />
      </label>
      <label className="field">
        Link per
        <select className="select" value={linkType} onChange={(e) => setLinkType(e.target.value as 'app' | 'web')}>
          <option value="app">App Peerview</option>
          <option value="web">Browser</option>
        </select>
      </label>
      <div className="link-box">{link}</div>
      <div className="row">
        <button className="btn primary" onClick={() => void copy()} disabled={!p.invite}>
          {copied ? 'Copiato' : 'Copia link'}
        </button>
        <button className="btn" onClick={p.onNewRoom} disabled={p.live} title="Genera un nuovo link: quello vecchio smette di funzionare">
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
        Serviti dal tuo PC
        <input
          className="input small"
          type="number"
          min={0}
          value={p.settings.maxDirect}
          onChange={(e) => set('maxDirect', Math.max(0, Number(e.target.value) || 0))}
          aria-describedby="direct-hint"
        />
      </label>
      <span className="note" id="direct-hint">
        Oltre questo numero il flusso viene rilanciato da altri spettatori. 0 = tutti dal tuo PC.
      </span>
      <label className="field inline">
        Approva chi entra
        <input type="checkbox" checked={p.settings.requireApproval} onChange={(e) => set('requireApproval', e.target.checked)} />
      </label>

      {pending.length > 0 && (
        <>
          <div className="section-title">In attesa · {pending.length}</div>
          <div className="viewer-list">
            {pending.map((v) => (
              <div className="viewer-row pending" key={v.peerId}>
                <span className="who">{v.name}</span>
                <button className="mini ok" onClick={() => p.onApprove(v.peerId)}>
                  Accetta
                </button>
                <button className="mini no" onClick={() => p.onDeny(v.peerId)}>
                  Rifiuta
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-title">
        Spettatori · {watching.length}
        {p.settings.maxViewers ? ` / ${p.settings.maxViewers}` : ''}
      </div>
      {watching.length === 0 ? (
        <span className="note">{p.live ? 'Nessuno spettatore collegato.' : 'La stanza è chiusa.'}</span>
      ) : (
        <div className="viewer-list">
          {watching.map((v) => (
            <div className="viewer-row" key={v.peerId}>
              <span className="who" title={v.name}>
                {v.name}
              </span>
              <span className={`meta${v.parent || v.relayed ? ' relay' : ''}`}>
                {v.parent ? `via ${names.get(v.parent) ?? 'spettatore'}` : v.relayed ? 'TURN' : 'diretta'}
                {v.parent === null && v.rttMs !== null ? ` · ${v.rttMs} ms` : ''}
              </span>
              <button className="mini no" onClick={() => p.onDeny(v.peerId)} aria-label={`Rimuovi ${v.name}`}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ flex: 1 }} />
      <div className="stats">{p.uploadHint}</div>
      <span className="note">Rete: {p.networkLabel}</span>
      {p.live ? (
        <button className="btn danger" onClick={p.onStop}>
          Termina diretta
        </button>
      ) : (
        <button className="btn go" disabled={!p.canStart || p.starting} onClick={p.onStart}>
          {p.starting ? 'Avvio…' : 'Avvia diretta'}
        </button>
      )}
      {!p.canStart && !p.live && <span className="note">Scegli una sorgente per iniziare.</span>}
    </aside>
  )
}
