import { useEffect, useRef, useState } from 'react'

interface Props {
  stream: MediaStream | null
  loading: boolean
  error: string | null
}

export function Preview({ stream, loading, error }: Props): React.JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  const [info, setInfo] = useState('')

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = stream
    if (!stream) {
      setInfo('')
      return
    }
    const track = stream.getVideoTracks()[0]
    const update = (): void => {
      const s = track?.getSettings()
      if (s?.width && s.height) setInfo(`${s.width}×${s.height} · ${Math.round(s.frameRate ?? 0)} fps`)
    }
    update()
    const t = setInterval(update, 1000)
    return () => clearInterval(t)
  }, [stream])

  return (
    <>
      <div className="section-title">
        Source preview {info && <span className="tag">{info}</span>}
      </div>
      <div className="preview-wrap">
        {/* muted: the preview never plays audio, to avoid feedback */}
        <video ref={ref} autoPlay muted playsInline />
        {!stream && (
          <div className="preview-empty">
            {error ? (
              <span className="error">{error}</span>
            ) : loading ? (
              <span>Starting capture…</span>
            ) : (
              <span>Choose a source on the left to see the preview.</span>
            )}
          </div>
        )}
        {stream && <div className="preview-badge">Local source, not the re-streamed feed</div>}
      </div>
    </>
  )
}
