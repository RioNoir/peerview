import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ViewerScreen } from '@renderer/components/ViewerScreen'
import { Brand } from '@renderer/components/Brand'
import { parseInvite, type Invite } from '@renderer/net/invite'
import '@fontsource-variable/inter'
import '@fontsource/space-grotesk/700.css'
import '@renderer/styles.css'
import './web.css'

function readInvite(): Invite | null {
  return location.hash.length > 1 ? parseInvite(location.hash.slice(1)) : null
}

function WebViewer(): React.JSX.Element {
  const [invite, setInvite] = useState<Invite | null>(readInvite)
  const [name, setName] = useState(() => localStorage.getItem('peerview.name') ?? '')
  const [joined, setJoined] = useState(false)

  useEffect(() => {
    const onHash = (): void => {
      setInvite(readInvite())
      setJoined(false)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  if (invite && joined) return <ViewerScreen invite={invite} name={name.trim()} onLeave={() => setJoined(false)} />

  return (
    <main className="web-landing">
      <div className="modal">
        <Brand size={28} />
        {invite ? (
          <form
            className="web-form"
            onSubmit={(e) => {
              e.preventDefault()
              localStorage.setItem('peerview.name', name.trim())
              setJoined(true)
            }}
          >
            <p className="note">Sei stato invitato a guardare una diretta. Il video arriva direttamente dal computer di chi trasmette.</p>
            <label className="field">
              Il tuo nome
              <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Come ti vedrà l'host" autoFocus />
            </label>
            <button className="btn go" type="submit">
              Guarda la diretta
            </button>
          </form>
        ) : (
          <p className="note">
            {location.hash.length > 1
              ? 'Il link non è valido o è incompleto. Chiedi a chi trasmette di inviartelo di nuovo.'
              : 'Apri il link d\u2019invito che hai ricevuto per guardare una diretta.'}
          </p>
        )}
      </div>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WebViewer />
  </StrictMode>
)
