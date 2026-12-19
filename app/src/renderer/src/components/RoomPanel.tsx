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
  const link = p.invite ? (linkType === 'app' ? appLink(p.invite) : webLink(p.invite, p.webBase)) : 'Generating link…'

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
    <aside className="panel right" aria-label="Room">
      <div className="section-title">Room</div>
      <label className="field">
        Name
        <input className="input" value={p.settings.roomName} maxLength={60} onChange={(e) => set('roomName', e.target.value)} />
      </label>
      <label className="field">
        Link for
        <select className="select" value={linkType} onChange={(e) => setLinkType(e.target.value as 'app' | 'web')}>
          <option value="app">Peerview app</option>
          <option value="web">Browser</option>
        </select>
      </label>
      <div className="link-box">{link}</div>
      <div className="row">
        <button className="btn primary" onClick={() => void copy()} disabled={!p.invite}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
        <button className="btn" onClick={p.onNewRoom} disabled={p.live} title="Generate a new link: the old one stops working">
          New
        </button>
      </div>

      <label className="field inline">
        Max viewers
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
        0 = no limit
      </span>
      <label className="field">
        Password (optional)
        <input
          className="input"
          type="password"
          autoComplete="new-password"
          value={p.settings.password}
          onChange={(e) => set('password', e.target.value)}
          placeholder="None"
        />
      </label>
      <label className="field inline">
        Served by your PC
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
        Beyond this number, other viewers relay the stream. 0 = all from your PC.
      </span>
      <label className="field inline">
        Approve who joins
        <input type="checkbox" checked={p.settings.requireApproval} onChange={(e) => set('requireApproval', e.target.checked)} />
      </label>

      {pending.length > 0 && (
        <>
          <div className="section-title">Waiting · {pending.length}</div>
          <div className="viewer-list">
            {pending.map((v) => (
              <div className="viewer-row pending" key={v.peerId}>
                <span className="who">{v.name}</span>
                <button className="mini ok" onClick={() => p.onApprove(v.peerId)}>
                  Accept
                </button>
                <button className="mini no" onClick={() => p.onDeny(v.peerId)}>
                  Reject
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="section-title">
        Viewers · {watching.length}
        {p.settings.maxViewers ? ` / ${p.settings.maxViewers}` : ''}
      </div>
      {watching.length === 0 ? (
        <span className="note">{p.live ? 'No viewers connected.' : 'The room is closed.'}</span>
      ) : (
        <div className="viewer-list">
          {watching.map((v) => (
            <div className="viewer-row" key={v.peerId}>
              <span className="who" title={v.name}>
                {v.name}
              </span>
              <span className={`meta${v.parent || v.relayed ? ' relay' : ''}`}>
                {v.parent ? `via ${names.get(v.parent) ?? 'viewer'}` : v.relayed ? 'TURN' : 'direct'}
                {v.parent === null && v.rttMs !== null ? ` · ${v.rttMs} ms` : ''}
              </span>
              <button className="mini no" onClick={() => p.onDeny(v.peerId)} aria-label={`Remove ${v.name}`}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ flex: 1 }} />
      <div className="stats">{p.uploadHint}</div>
      <span className="note">Network: {p.networkLabel}</span>
      {p.live ? (
        <button className="btn danger" onClick={p.onStop}>
          End stream
        </button>
      ) : (
        <button className="btn go" disabled={!p.canStart || p.starting} onClick={p.onStart}>
          {p.starting ? 'Starting…' : 'Go live'}
        </button>
      )}
      {!p.canStart && !p.live && <span className="note">Choose a source to start.</span>}
    </aside>
  )
}
