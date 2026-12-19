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
        Anteprima sorgente {info && <span className="tag">{info}</span>}
      </div>
      <div className="preview-wrap">
        {/* muted: l'anteprima non riproduce l'audio, evita il ritorno */}
        <video ref={ref} autoPlay muted playsInline />
        {!stream && (
          <div className="preview-empty">
            {error ? (
              <span className="error">{error}</span>
            ) : loading ? (
              <span>Avvio della cattura…</span>
            ) : (
              <span>Scegli una sorgente a sinistra per vedere l'anteprima.</span>
            )}
          </div>
        )}
        {stream && <div className="preview-badge">Sorgente locale, non ritrasmessa</div>}
      </div>
    </>
  )
}
