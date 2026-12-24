import { useEffect, useRef, useState } from 'react'
import { ViewerSession, describeEnd, type ViewerState } from '../net/viewer'
import type { Invite } from '../net/invite'
import { ArrowLeft, Clock, Loader2, Lock, LogIn, LogOut, Maximize, MessageSquare, Minimize, Volume1, Volume2, VolumeX } from 'lucide-react'
import { BrandMark } from './Brand'
import { Select } from './ui'
import { Chat, useUnread } from './Chat'
import { FittedVideo } from './FittedVideo'
import type { ChatMsg } from '../net/chat'
import { QUALITY_OPTIONS, type ViewerQuality } from '../net/quality'

interface Props {
  invite: Invite
  name: string
  onLeave: () => void
}

export function ViewerScreen({ invite, name, onLeave }: Props): React.JSX.Element {
  const [state, setState] = useState<ViewerState>({ kind: 'connecting' })
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [volume, setVolume] = useState(1)
  const [muted, setMuted] = useState(false)
  const [quality, setQuality] = useState<ViewerQuality>(() => (localStorage.getItem('peerview.quality') as ViewerQuality) || 'auto')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [password, setPassword] = useState('')
  const [info, setInfo] = useState('')
  /** null = the host's version has no chat */
  const [messages, setMessages] = useState<ChatMsg[] | null>(null)
  const [selfId, setSelfId] = useState('')
  const [chatOpen, setChatOpen] = useState(() => (localStorage.getItem('peerview.chat') ?? (window.innerWidth >= 900 ? 'open' : 'closed')) === 'open')
  const sessionRef = useRef<ViewerSession | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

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
    if (!stream) return
    const t = setInterval(() => {
      const s = stream.getVideoTracks()[0]?.getSettings()
      const v = videoRef.current
      if (v?.videoWidth) setInfo(`${v.videoWidth}×${v.videoHeight}${s?.frameRate ? ` · ${Math.round(s.frameRate)} fps` : ''}`)
    }, 1000)
    return () => clearInterval(t)
  }, [stream])

  useEffect(() => {
    if (!videoRef.current) return
    videoRef.current.volume = volume
    videoRef.current.muted = muted
  }, [volume, muted])

  useEffect(() => {
    const onChange = (): void => setIsFullscreen(document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void stageRef.current?.requestFullscreen()
  }
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  const watching = state.kind === 'watching'
  const showChat = watching && messages !== null && chatOpen
  const unread = useUnread(messages ?? [], selfId, showChat && !isFullscreen)
  const toggleChat = (): void => {
    setChatOpen(!chatOpen)
    localStorage.setItem('peerview.chat', chatOpen ? 'closed' : 'open')
  }

  const title = 'roomName' in state ? state.roomName : 'Stream'

  return (
    <div className="viewer">
      <div className={`viewer-bar${'peerview' in window && navigator.userAgent.includes('Mac OS') ? ' mac' : ''}`}>
        <BrandMark size={20} />
        <strong>{title}</strong>
        {state.kind === 'watching' && (
          <span className="status-pill live">
            <span className="dot" />
            LIVE
          </span>
        )}
        {info && <span className="tag">{info}</span>}
        <span className="spacer" />
        <div className="quality" title="Lower the quality to save bandwidth. You can't go above what the host sends.">
          <Select
            ariaLabel="Quality"
            value={quality}
            options={QUALITY_OPTIONS}
            onChange={(q) => {
              setQuality(q)
              localStorage.setItem('peerview.quality', q)
              sessionRef.current?.setQuality(q)
            }}
          />
        </div>
        <div className="volume">
          <button className="icon-btn" onClick={() => setMuted(!muted)} aria-label={muted ? 'Unmute' : 'Mute'} title={muted ? 'Unmute' : 'Mute'}>
            <VolumeIcon size={16} />
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="Volume"
            onChange={(e) => {
              setVolume(Number(e.target.value))
              setMuted(false)
            }}
          />
        </div>
        {watching && messages !== null && (
          <button className={`btn chat-toggle${chatOpen ? ' active' : ''}`} onClick={toggleChat} aria-pressed={chatOpen}>
            <MessageSquare size={15} aria-hidden="true" />
            Chat
            {unread > 0 && <span className="badge">{unread}</span>}
          </button>
        )}
        <button className="btn" onClick={toggleFullscreen} disabled={!stream}>
          {isFullscreen ? <Minimize size={15} aria-hidden="true" /> : <Maximize size={15} aria-hidden="true" />}
          {isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
        <button className="btn danger" onClick={onLeave}>
          <LogOut size={15} aria-hidden="true" />
          Leave
        </button>
      </div>
      <div className="viewer-body">
      <div className="viewer-stage" ref={stageRef} onDoubleClick={toggleFullscreen}>
        <FittedVideo stream={stream} videoRef={videoRef} />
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
      </div>
      {showChat && (
        <aside className="viewer-chat" aria-label="Chat">
          <Chat messages={messages} selfId={selfId} empty="No messages yet. Say hi!" onSend={(t) => sessionRef.current?.sendChat(t)} />
        </aside>
      )}
      </div>
    </div>
  )
}
