import { useState } from 'react'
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
        <h2 id="join-title">Partecipa a una diretta</h2>
        <label className="field">
          Link d'invito
          <input className="input" value={link} onChange={(e) => setLink(e.target.value)} placeholder="peerview://join#… oppure https://…" autoFocus />
        </label>
        {link && !invite && <span className="note warn">Il link non è valido.</span>}
        <label className="field">
          Il tuo nome
          <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Come ti vedrà l'host" />
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onCancel}>
            Annulla
          </button>
          <button type="submit" className="btn go" disabled={!invite}>
            Entra
          </button>
        </div>
      </form>
    </div>
  )
}
