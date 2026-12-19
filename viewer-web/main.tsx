import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ViewerScreen } from '@renderer/components/ViewerScreen'
import { Brand } from '@renderer/components/Brand'
import { Link2Off, Play } from 'lucide-react'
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
            <p className="note">You have been invited to watch a stream. The video comes straight from the streamer's computer.</p>
            <label className="field">
              Your name
              <input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="How the host will see you" autoFocus />
            </label>
            <button className="btn go big" type="submit">
              <Play size={16} aria-hidden="true" />
              Watch the stream
            </button>
          </form>
        ) : (
          <p className="note state-line">
            <Link2Off size={16} aria-hidden="true" />
            {location.hash.length > 1
              ? 'This link is invalid or incomplete. Ask the streamer to send it again.'
              : 'Open the invite link you received to watch a stream.'}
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
