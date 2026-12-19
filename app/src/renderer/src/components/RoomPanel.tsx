import { useState } from 'react'
import { Check, Copy, Link2, Lock, Radio, RefreshCw, Square, Users, X } from 'lucide-react'
import { appLink, webLink, type Invite } from '../net/invite'
import type { HostRoomSettings, ViewerInfo } from '../net/host'
import { SectionTitle, Segmented, Switch } from './ui'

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

function NumberRow({ label, value, onChange, hint }: { label: string; value: number; onChange: (v: number) => void; hint: string }): React.JSX.Element {
  return (
    <label className="number-row" title={hint}>
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input className="input small" type="number" min={0} value={value} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} />
    </label>
  )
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
  const pending = p.viewers.filter((v) => v.state === 'pending')
  const names = new Map(p.viewers.map((v) => [v.peerId, v.name]))

  return (
    <aside className="panel right" aria-label="Room">
      <label className="field">
        Room name
        <input className="input" value={p.settings.roomName} maxLength={60} onChange={(e) => set('roomName', e.target.value)} />
      </label>

      <SectionTitle icon={Link2}>Invite</SectionTitle>
      <Segmented
        label="Link for"
        value={linkType}
        options={[
          { value: 'app', label: 'App' },
          { value: 'web', label: 'Browser' }
        ]}
        onChange={setLinkType}
      />
      <div className="link-box">{link}</div>
      <div className="row">
        <button className="btn primary" onClick={() => void copy()} disabled={!p.invite}>
          {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
        <button className="btn" onClick={p.onNewRoom} disabled={p.live} title="Generate a new link: the old one stops working">
          <RefreshCw size={15} aria-hidden="true" />
          New
        </button>
      </div>

      <SectionTitle icon={Lock}>Access</SectionTitle>
      <label className="field">
        Password
        <input
          className="input"
          type="password"
          autoComplete="new-password"
          value={p.settings.password}
          onChange={(e) => set('password', e.target.value)}
          placeholder="None"
        />
      </label>
      <Switch label="Approve who joins" checked={p.settings.requireApproval} onChange={(v) => set('requireApproval', v)} />
      <NumberRow label="Max viewers" hint="0 = no limit" value={p.settings.maxViewers} onChange={(v) => set('maxViewers', v)} />
      <NumberRow
        label="Served by your PC"
        hint="Beyond this, viewers relay the stream to each other. 0 = all from your PC"
        value={p.settings.maxDirect}
        onChange={(v) => set('maxDirect', v)}
      />

      {pending.length > 0 && (
        <>
          <SectionTitle icon={Users}>Waiting · {pending.length}</SectionTitle>
          <div className="viewer-list">
            {pending.map((v) => (
              <div className="viewer-row pending" key={v.peerId}>
                <span className="who">{v.name}</span>
                <button className="mini ok" onClick={() => p.onApprove(v.peerId)} aria-label={`Accept ${v.name}`}>
                  <Check size={14} aria-hidden="true" />
                </button>
                <button className="mini no" onClick={() => p.onDeny(v.peerId)} aria-label={`Reject ${v.name}`}>
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <SectionTitle icon={Users}>
        Viewers · {watching.length}
        {p.settings.maxViewers ? ` / ${p.settings.maxViewers}` : ''}
      </SectionTitle>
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
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ flex: 1 }} />
      <div className="stats">{p.uploadHint}</div>
      <span className="note">Network: {p.networkLabel}</span>
      {p.live ? (
        <button className="btn danger big" onClick={p.onStop}>
          <Square size={15} aria-hidden="true" />
          End stream
        </button>
      ) : (
        <button className="btn go big" disabled={!p.canStart || p.starting} onClick={p.onStart}>
          <Radio size={17} aria-hidden="true" />
          {p.starting ? 'Starting…' : 'Go live'}
        </button>
      )}
      {!p.canStart && !p.live && <span className="note">Choose a source to start.</span>}
    </aside>
  )
}
