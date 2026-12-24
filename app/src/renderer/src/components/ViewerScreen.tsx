import { useEffect, useRef, useState } from 'react'
import { ViewerSession, describeEnd, type ViewerState } from '../net/viewer'
import type { Invite } from '../net/invite'
import { ArrowLeft, Clock, Loader2, Lock, LogIn } from 'lucide-react'
import { Chat, useUnread } from './Chat'
import { Player } from './Player'
import type { ChatMsg } from '../net/chat'
import type { ViewerQuality } from '../net/quality'

interface Props {
  invite: Invite
  name: string
  onLeave: () => void
}

export function ViewerScreen({ invite, name, onLeave }: Props): React.JSX.Element {
  const [state, setState] = useState<ViewerState>({ kind: 'connecting' })
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [quality, setQuality] = useState<ViewerQuality>(() => (localStorage.getItem('peerview.quality') as ViewerQuality) || 'auto')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [password, setPassword] = useState('')
  /** null = the host's version has no chat */
  const [messages, setMessages] = useState<ChatMsg[] | null>(null)
  const [selfId, setSelfId] = useState('')
  const [chatOpen, setChatOpen] = useState(() => (localStorage.getItem('peerview.chat') ?? (window.innerWidth >= 900 ? 'open' : 'closed')) === 'open')
  const sessionRef = useRef<ViewerSession | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const s = new ViewerSession(invite, name)
    s.onState = setState
    s.onStream = setStream
    s.onChat = (list, id) => {
      setMessages(list)
      setSelfId(id)
    }
    sessionRef.current = s
    void s.start()
    const saved = localStorage.getItem('peerview.quality') as ViewerQuality | null
    if (saved && saved !== 'auto') s.setQuality(saved)
    return () => void s.leave()
  }, [invite, name])

  useEffect(() => {
    const onChange = (): void => setIsFullscreen(document.fullscreenElement === rootRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen()
  }

  const watching = state.kind === 'watching'
  const showChat = watching && messages !== null && chatOpen
  const unread = useUnread(messages ?? [], selfId, showChat)
  const toggleChat = (): void => {
    setChatOpen(!chatOpen)
    localStorage.setItem('peerview.chat', chatOpen ? 'closed' : 'open')
  }

  const title = 'roomName' in state ? state.roomName : 'Stream'

  return (
    // Fullscreen covers the chat too, so it stays available there
    <div className="viewer" ref={rootRef}>
      <Player
        stream={stream}
        title={title}
        live={watching}
        quality={quality}
        onQuality={(q) => {
          setQuality(q)
          localStorage.setItem('peerview.quality', q)
          sessionRef.current?.setQuality(q)
        }}
        chat={messages !== null ? { open: chatOpen, unread, onToggle: toggleChat } : null}
        fullscreen={isFullscreen}
        onFullscreen={toggleFullscreen}
        onLeave={onLeave}
      >
        {state.kind !== 'watching' || !stream ? (
          <div className="preview-empty">
            {state.kind === 'connecting' && (
              <span className="state-line">
                <Loader2 size={18} className="spin" aria-hidden="true" />
                Looking for the host…
              </span>
            )}
            {state.kind === 'waiting' && (
              <span className="state-line">
                <Clock size={18} aria-hidden="true" />
                Waiting for the host to let you in.
              </span>
            )}
            {state.kind === 'watching' && (
              <span className="state-line">
                <Loader2 size={18} className="spin" aria-hidden="true" />
                Connected, waiting for video…
              </span>
            )}
            {state.kind === 'ended' && (
              <>
                <span>{describeEnd(state.reason)}</span>
                <button className="btn" onClick={onLeave}>
                  <ArrowLeft size={15} aria-hidden="true" />
                  Go back
                </button>
              </>
            )}
            {state.kind === 'password' && (
              <form
                className="password-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  sessionRef.current?.submitPassword(password)
                  setPassword('')
                }}
              >
                <label className="field">
                  <span className="state-line">
                    <Lock size={15} aria-hidden="true" />
                    This room is password protected
                  </span>
                  <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
                </label>
                {state.wrong && <span className="note warn">Wrong password, try again.</span>}
                <button className="btn go" type="submit" disabled={!password}>
                  <LogIn size={15} aria-hidden="true" />
                  Join
                </button>
              </form>
            )}
          </div>
        ) : null}
      </Player>
      {showChat && (
        <aside className="viewer-chat" aria-label="Chat">
          <Chat messages={messages} selfId={selfId} empty="No messages yet. Say hi!" onSend={(t) => sessionRef.current?.sendChat(t)} />
        </aside>
      )}
    </div>
  )
}
