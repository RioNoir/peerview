import { useEffect, useRef, useState } from 'react'
import { ViewerSession, describeEnd, type ViewerState } from '../net/viewer'
import type { Invite } from '../net/invite'
import { BrandMark } from './Brand'

interface Props {
  invite: Invite
  name: string
  onLeave: () => void
}

export function ViewerScreen({ invite, name, onLeave }: Props): React.JSX.Element {
  const [state, setState] = useState<ViewerState>({ kind: 'connecting' })
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [volume, setVolume] = useState(1)
  const [password, setPassword] = useState('')
  const [info, setInfo] = useState('')
  const sessionRef = useRef<ViewerSession | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const s = new ViewerSession(invite, name)
    s.onState = setState
    s.onStream = setStream
    sessionRef.current = s
    void s.start()
    return () => void s.leave()
  }, [invite, name])

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream
    if (!stream) return
    const t = setInterval(() => {
      const s = stream.getVideoTracks()[0]?.getSettings()
      const v = videoRef.current
      if (v?.videoWidth) setInfo(`${v.videoWidth}×${v.videoHeight}${s?.frameRate ? ` · ${Math.round(s.frameRate)} fps` : ''}`)
    }, 1000)
    return () => clearInterval(t)
  }, [stream])

  useEffect(() => {
    if (videoRef.current) videoRef.current.volume = volume
  }, [volume])

  const title = 'roomName' in state ? state.roomName : 'Diretta'

  return (
    <div className="viewer">
      <div className={`viewer-bar${'peerview' in window && navigator.userAgent.includes('Mac OS') ? ' mac' : ''}`}>
        <BrandMark size={20} />
        <strong>{title}</strong>
        {state.kind === 'watching' && (
          <span className="status-pill live">
            <span className="dot" />
            IN DIRETTA
          </span>
        )}
        {info && <span className="tag">{info}</span>}
        <span className="spacer" />
        <label className="field inline" style={{ gap: 8 }}>
          Volume
          <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
        </label>
        <button className="btn" onClick={() => void stageRef.current?.requestFullscreen()} disabled={!stream}>
          Schermo intero
        </button>
        <button className="btn danger" onClick={onLeave}>
          Esci
        </button>
      </div>
      <div className="viewer-stage" ref={stageRef} onDoubleClick={() => void stageRef.current?.requestFullscreen()}>
        <video ref={videoRef} autoPlay playsInline />
        {state.kind !== 'watching' || !stream ? (
          <div className="preview-empty">
            {state.kind === 'connecting' && <span>Ricerca dell'host…</span>}
            {state.kind === 'waiting' && <span>Sei in attesa: l'host deve accettarti.</span>}
            {state.kind === 'watching' && <span>Connesso, in attesa del video…</span>}
            {state.kind === 'ended' && (
              <>
                <span>{describeEnd(state.reason)}</span>
                <button className="btn" onClick={onLeave}>
                  Torna indietro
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
                  Questa stanza è protetta da password
                  <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
                </label>
                {state.wrong && <span className="note warn">Password errata, riprova.</span>}
                <button className="btn go" type="submit" disabled={!password}>
                  Entra
                </button>
              </form>
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
