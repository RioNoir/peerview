import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Maximize, Radio } from 'lucide-react'
import { SectionTitle } from './ui'
import { FittedVideo } from './FittedVideo'

interface Props {
  stream: MediaStream | null
  loading: boolean
  error: string | null
  /** remembered source that is not available right now */
  waitingFor?: string | null
}

export function Preview({ stream, loading, error, waitingFor }: Props): React.JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<Window | null>(null)
  const [info, setInfo] = useState('')

  useEffect(() => {
    if (!stream) {
      setInfo('')
      return
    }
    const track = stream.getVideoTracks()[0]
    const update = (): void => {
      const s = track?.getSettings()
      const v = ref.current
      if (v?.videoWidth) setInfo(`${v.videoWidth}×${v.videoHeight}${s?.frameRate ? ` · ${Math.round(s.frameRate)} fps` : ''}`)
    }
    update()
    const t = setInterval(update, 1000)
    return () => clearInterval(t)
  }, [stream])

  // Keep the pop-out window on the current source, and close it with the studio
  useEffect(() => {
    const w = popRef.current
    const v = w && !w.closed ? w.document.querySelector('video') : null
    if (v) v.srcObject = stream
  }, [stream])
  useEffect(() => () => popRef.current?.close(), [])

  const popOut = (): void => {
    let w = popRef.current
    if (!w || w.closed) {
      w = window.open('about:blank', 'peerview-preview')
      if (!w) return
      const doc = w.document
      doc.title = 'Peerview preview'
      doc.body.style.cssText = 'margin:0;height:100vh;background:#000;overflow:hidden'
      const v = doc.createElement('video')
      v.autoplay = true
      v.muted = true
      v.playsInline = true
      v.style.cssText = 'width:100%;height:100%;object-fit:contain;display:block;cursor:zoom-in'
      v.title = 'Double-click for fullscreen'
      v.ondblclick = () => (doc.fullscreenElement ? void doc.exitFullscreen() : void v.requestFullscreen())
      doc.body.appendChild(v)
      popRef.current = w
    }
    const v = w.document.querySelector('video')
    if (v) v.srcObject = stream
    w.focus()
  }

  const fullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void wrapRef.current?.requestFullscreen()
  }

  return (
    <>
      <SectionTitle
        icon={Radio}
        extra={
          <>
            {info && <span className="tag">{info}</span>}
            <span style={{ flex: 1 }} />
            <button className="icon-btn" onClick={popOut} disabled={!stream} aria-label="Open preview in a new window" title="Open in a new window">
              <ExternalLink size={14} />
            </button>
            <button className="icon-btn" onClick={fullscreen} disabled={!stream} aria-label="Fullscreen preview" title="Fullscreen (double-click the preview)">
              <Maximize size={14} />
            </button>
          </>
        }
      >
        Preview
      </SectionTitle>
      <div className="preview-wrap" ref={wrapRef} onDoubleClick={() => stream && fullscreen()}>
        {/* muted: the preview never plays audio, to avoid feedback */}
        <FittedVideo stream={stream} videoRef={ref} muted />
        {!stream && (
          <div className="preview-empty">
            {error ? (
              <span className="error">{error}</span>
            ) : waitingFor ? (
              <span>
                Waiting for “{waitingFor}”.
                <br />
                Open it, or choose another source.
              </span>
            ) : loading ? (
              <span>Starting capture…</span>
            ) : (
              <span>Choose a source to see the preview.</span>
            )}
          </div>
        )}
      </div>
    </>
  )
}
