import { useState } from 'react'
import { Check, Copy, Lock, MessageSquare, Radio, RefreshCw, Settings2, Square, Users, X } from 'lucide-react'
import { appLink, webLink, type Invite } from '../net/invite'
import type { HostRoomSettings, ViewerInfo } from '../net/host'
import { CollapsibleSection, Switch } from './ui'
import { Chat, useUnread } from './Chat'
import type { ChatMsg } from '../net/chat'
import { qualityLabel } from '../net/quality'
import { formatBitrate } from '../lib/settings'

interface Props {
  invite: Invite | null
  onNewRoom: () => void
  settings: HostRoomSettings
  onSettings: (s: HostRoomSettings) => void
  /** the remembered room had a password, which must be typed again */
  passwordReminder: boolean
  onDismissReminder: () => void
  canStart: boolean
  live: boolean
  starting: boolean
  onStart: () => void
  onStop: () => void
  viewers: ViewerInfo[]
  onApprove: (peerId: string) => void
  onDeny: (peerId: string) => void
  webBase: string
  messages: ChatMsg[]
  selfId: string
  onChat: (text: string) => void
}

function NumberRow({ label, value, onChange, hint }: { label: string; value: number; onChange: (v: number) => void; hint: string }): React.JSX.Element {
  return (
    <label className="number-row">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <input className="input small" type="number" min={0} value={value} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} />
    </label>
  )
}

export function RoomPanel(p: Props): React.JSX.Element {
  const [tab, setTab] = useState<'room' | 'chat'>('room')
  const unread = useUnread(p.messages, p.selfId, tab === 'chat')
  const [linkType, setLinkType] = useState<'app' | 'web'>('web')
  const [copied, setCopied] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showViewers, setShowViewers] = useState(true)
  const link = p.invite ? (linkType === 'app' ? appLink(p.invite) : webLink(p.invite, p.webBase)) : ''

  const copy = async (): Promise<void> => {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  const set = <K extends keyof HostRoomSettings>(k: K, v: HostRoomSettings[K]): void => p.onSettings({ ...p.settings, [k]: v })

  const watching = p.viewers.filter((v) => v.state === 'watching')
  const pending = p.viewers.filter((v) => v.state === 'pending')
  const names = new Map(p.viewers.map((v) => [v.peerId, v.name]))
  const s = p.settings
  const access = [s.password && 'Password', s.requireApproval && 'Approval'].filter(Boolean).join(' + ') || 'Open'

  // Someone waiting must never be hidden: shown below the section when it is closed
  const requests = pending.length > 0 && (
    <div className="viewer-list">
      {pending.map((v) => (
        <div className="viewer-row pending" key={v.peerId}>
          <span className="who">
            {v.name}
            <small>wants to join</small>
          </span>
          <button className="mini ok" onClick={() => p.onApprove(v.peerId)} aria-label={`Accept ${v.name}`} title="Accept">
            <Check size={14} aria-hidden="true" />
          </button>
          <button className="mini no" onClick={() => p.onDeny(v.peerId)} aria-label={`Reject ${v.name}`} title="Reject">
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )

  return (
    <aside className="panel right" aria-label="Room">
      {/* Main action first */}
      {p.live ? (
        <button className="btn danger big" onClick={p.onStop}>
          <Square size={15} aria-hidden="true" />
          End stream
        </button>
      ) : (
        <button className="btn go live big" disabled={!p.canStart || p.starting} onClick={p.onStart}>
          <Radio size={17} aria-hidden="true" />
          {p.starting ? 'Starting…' : 'Go live'}
        </button>
      )}
      {!p.canStart && !p.live && <span className="note">Choose a source to start.</span>}

      <div className="panel-tabs" role="tablist" aria-label="Room and chat">
        <button role="tab" aria-selected={tab === 'room'} className={tab === 'room' ? 'active' : ''} onClick={() => setTab('room')}>
          <Users size={14} aria-hidden="true" />
          Room
          {pending.length > 0 && <span className="badge">{pending.length}</span>}
        </button>
        <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'active' : ''} onClick={() => setTab('chat')}>
          <MessageSquare size={14} aria-hidden="true" />
          Chat
          {unread > 0 && <span className="badge">{unread}</span>}
        </button>
      </div>

      {tab === 'chat' ? (
        <Chat
          messages={p.messages}
          selfId={p.selfId}
          disabled={!p.live}
          empty={p.live ? 'No messages yet.' : 'The chat opens when you go live.'}
          onSend={p.onChat}
        />
      ) : (
        <>

      {/* Invite: one line with copy */}
      <div className="invite">
        <div className="invite-head">
          <span>Invite link</span>
          <div className="mini-tabs" role="radiogroup" aria-label="Link for">
            {(['web', 'app'] as const).map((t) => (
              <button key={t} role="radio" aria-checked={linkType === t} className={linkType === t ? 'active' : ''} onClick={() => setLinkType(t)}>
                {t === 'app' ? 'App' : 'Browser'}
              </button>
            ))}
          </div>
        </div>
        <div className="invite-row">
          <input className="input invite-link" readOnly value={link || 'Generating…'} aria-label="Invite link" onFocus={(e) => e.target.select()} />
          <button className="btn primary invite-copy" onClick={() => void copy()} disabled={!link} aria-label="Copy link">
            {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
        <button className="text-btn" onClick={p.onNewRoom} disabled={p.live}>
          <RefreshCw size={12} aria-hidden="true" />
          New link (the old one stops working)
        </button>
      </div>

      {p.passwordReminder && (
        <div className="reminder" role="status">
          <Lock size={15} aria-hidden="true" />
          <span>
            This room had a password. Passwords are not saved: set it again, or stay without one.
            <span className="reminder-actions">
              <button className="mini" onClick={() => setShowSettings(true)}>
                Set password
              </button>
              <button className="mini" onClick={p.onDismissReminder}>
                No password
              </button>
            </span>
          </span>
        </div>
      )}

      <hr className="divider" />
      <CollapsibleSection icon={Settings2} title="Room settings" open={showSettings} onToggle={() => setShowSettings(!showSettings)} summary={access}>
        <label className="field">
          Room name
          <input className="input" value={s.roomName} maxLength={60} onChange={(e) => set('roomName', e.target.value)} />
        </label>
        <label className="field">
          Password
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={s.password}
            onChange={(e) => set('password', e.target.value)}
            placeholder="None"
          />
        </label>
        <Switch label="Approve who joins" checked={s.requireApproval} onChange={(v) => set('requireApproval', v)} />
        <NumberRow label="Max viewers" hint="0 = no limit" value={s.maxViewers} onChange={(v) => set('maxViewers', v)} />
        <NumberRow label="Served by your PC" hint="Beyond this, viewers relay to each other" value={s.maxDirect} onChange={(v) => set('maxDirect', v)} />
      </CollapsibleSection>

      <hr className="divider" />
      <CollapsibleSection
        icon={Users}
        title={`Viewers · ${watching.length}${s.maxViewers ? ` / ${s.maxViewers}` : ''}`}
        open={showViewers}
        onToggle={() => setShowViewers(!showViewers)}
      >
        {showViewers && requests}
        {watching.length === 0 ? (
          <div className="empty-viewers">{p.live ? 'Waiting for viewers. Share the invite link.' : 'Viewers appear here once you go live.'}</div>
        ) : (
          <div className="viewer-list">
            {watching.map((v) => (
              <div className="viewer-row" key={v.peerId}>
                <span className="who" title={v.name}>
                  {v.name}
                  <small className={v.parent || v.relayed ? 'relay' : 'ok'}>
                    {v.parent ? `via ${names.get(v.parent) ?? 'viewer'}` : v.relayed ? 'through TURN' : 'direct'}
                    {v.parent === null && v.rttMs !== null ? ` · ${v.rttMs} ms` : ''}
                    {v.parent === null && v.kbps ? ` · ${formatBitrate(Math.round(v.kbps / 100) * 100)}` : ''}
                    {v.quality !== 'auto' ? ` · ${qualityLabel(v.quality)}` : ''}
                  </small>
                  {v.limit && (
                    <small className="relay">{v.limit === 'computer' ? 'Lower quality: this computer is busy' : 'Lower quality: slow connection'}</small>
                  )}
                </span>
                <button className="mini no" onClick={() => p.onDeny(v.peerId)} aria-label={`Remove ${v.name}`} title="Remove">
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>
      {!showViewers && requests}

        </>
      )}
    </aside>
  )
}
