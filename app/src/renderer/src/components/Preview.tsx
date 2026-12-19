import { useEffect, useRef, useState } from 'react'
import { Radio } from 'lucide-react'
import { SectionTitle } from './ui'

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
      <SectionTitle icon={Radio} extra={info && <span className="tag">{info}</span>}>
        Preview
      </SectionTitle>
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
              <span>Choose a source to see the preview.</span>
            )}
          </div>
        )}
        {stream && <div className="preview-badge">Local source, not the re-streamed feed</div>}
      </div>
    </>
  )
}
