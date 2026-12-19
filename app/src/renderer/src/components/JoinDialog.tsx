import { useState } from 'react'
import { LogIn } from 'lucide-react'
import { parseInvite, type Invite } from '../net/invite'

interface Props {
  initialLink?: string
  onJoin: (invite: Invite, name: string) => void
  onCancel: () => void
}

export function JoinDialog({ initialLink = '', onJoin, onCancel }: Props): React.JSX.Element {
  const [link, setLink] = useState(initialLink)
  const [name, setName] = useState(() => localStorage.getItem('peerview.name') ?? '')
  const invite = parseInvite(link)

  const submit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!invite) return
    localStorage.setItem('peerview.name', name.trim())
    onJoin(invite, name.trim())
  }

  return (
    <div className="modal-backdrop">
      <form className="modal" role="dialog" aria-modal="true" aria-labelledby="join-title" onSubmit={submit}>
        <h2 id="join-title">Join a stream</h2>
        <label className="field">
          Invite link
          <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="peerview://join#… or https://…" autoFocus />
        </label>
        {link && !invite && <span className="note warn">This link is not valid.</span>}
        <label className="field">
          Your name
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="How the host will see you" />
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn go" disabled={!invite}>
            <LogIn size={15} aria-hidden="true" />
            Join
          </button>
        </div>
      </form>
    </div>
  )
}
