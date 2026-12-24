import { EnhancedCanvas } from './EnhancedCanvas'
import { useEffect, useRef, useState, type Ref } from 'react'

interface Props {
  stream: MediaStream | null
  muted?: boolean
  videoRef?: Ref<HTMLVideoElement>
  /** improve the picture on the graphics card */
  enhance?: boolean
  onEnhanceFail?: () => void
}

/**
 * Video as large as its container allows. The element itself takes the shape of
 * the picture, so nothing around it (window shape, fullscreen, browser zoom or
 * "fill the screen" extensions) can stretch the image.
 */
export function FittedVideo({ stream, muted, videoRef, enhance, onEnhanceFail }: Props): React.JSX.Element {
  const ref = useRef<HTMLVideoElement | null>(null)
  const [aspect, setAspect] = useState(16 / 9)

  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream
  }, [stream])

  const measure = (e: React.SyntheticEvent<HTMLVideoElement>): void => {
    const { videoWidth, videoHeight } = e.currentTarget
    if (videoWidth && videoHeight) setAspect(videoWidth / videoHeight)
  }

  return (
    <div className="fitted">
      <div className="picture" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
      <video
        ref={(el) => {
          ref.current = el
          if (typeof videoRef === 'function') videoRef(el)
          else if (videoRef) videoRef.current = el
        }}
        autoPlay
        playsInline
        muted={muted}
        onLoadedMetadata={measure}
        // the source can change size while streaming (a resized window)
        onResize={measure}
      />
      {enhance && <EnhancedCanvas video={ref} onFail={onEnhanceFail} />}
      </div>
    </div>
  )
}
