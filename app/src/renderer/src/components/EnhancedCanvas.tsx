import { useEffect, useRef, type RefObject } from 'react'
import { Enhancer } from '../lib/enhancer'

/** Draws the enhanced picture exactly over the video, which keeps playing underneath. */
export function EnhancedCanvas({ video, onFail }: { video: RefObject<HTMLVideoElement | null>; onFail?: () => void }): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const failRef = useRef(onFail)
  failRef.current = onFail

  useEffect(() => {
    const el = video.current
    const host = hostRef.current
    if (!el || !host) return
    // A canvas of its own for each run: a lost graphics context cannot be used again
    const canvas = document.createElement('canvas')
    let enhancer: Enhancer
    try {
      enhancer = new Enhancer(canvas)
    } catch {
      failRef.current?.()
      return
    }
    canvas.hidden = true
    host.appendChild(canvas)

    const draw = (): void => {
      if (el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return
      const dpr = window.devicePixelRatio || 1
      enhancer.draw(el, el.videoWidth, el.videoHeight, host.clientWidth * dpr, host.clientHeight * dpr)
      canvas.hidden = false
    }
    // Once per video frame, or per screen refresh in older browsers
    const byFrame = 'requestVideoFrameCallback' in el
    let handle = 0
    const loop = (): void => {
      draw()
      handle = byFrame ? el.requestVideoFrameCallback(loop) : requestAnimationFrame(loop)
    }
    loop()
    const observer = new ResizeObserver(draw)
    observer.observe(host)
    // Show the plain video if the graphics card goes away
    const lost = (): void => failRef.current?.()
    canvas.addEventListener('webglcontextlost', lost)

    return () => {
      if (byFrame) el.cancelVideoFrameCallback(handle)
      else cancelAnimationFrame(handle)
      observer.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    }
  }, [video])

  return <div className="enhanced" ref={hostRef} aria-hidden="true" />
}
