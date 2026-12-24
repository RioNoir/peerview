/** Composites the webcam in a corner of the source video. */
export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export type OverlaySize = 'small' | 'medium' | 'large'

export type OverlayShape = 'rectangle' | 'round'

export interface OverlayLayout {
  corner: Corner
  size: OverlaySize
  shape: OverlayShape
}

export interface OverlayInit {
  source: ReadableStream<VideoFrame>
  camera: ReadableStream<VideoFrame>
  output: WritableStream<VideoFrame>
  layout: OverlayLayout
}

/** Webcam height as a fraction of the picture height: independent of how wide the source is. */
const HEIGHT: Record<OverlaySize, number> = { small: 0.18, medium: 0.26, large: 0.36 }

let layout: OverlayLayout = { corner: 'bottom-right', size: 'medium', shape: 'rectangle' }
let writer: WritableStreamDefaultWriter<VideoFrame> | null = null
let sourceFrame: VideoFrame | null = null
let cameraFrame: VideoFrame | null = null
let lastSourceAt = 0
let lastTimestamp = 0

const canvas = new OffscreenCanvas(2, 2)
const ctx = canvas.getContext('2d', { alpha: false })!
ctx.imageSmoothingQuality = 'high'

function render(): void {
  if (!sourceFrame || !writer) return
  // The encoder is behind: skip this frame rather than queue it
  if ((writer.desiredSize ?? 0) <= 0) return
  // Even sizes: hardware H.264 encoders reject odd ones
  const w = Math.max(2, sourceFrame.displayWidth & ~1)
  const h = Math.max(2, sourceFrame.displayHeight & ~1)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
    ctx.imageSmoothingQuality = 'high'
  }
  ctx.drawImage(sourceFrame, 0, 0, w, h)

  if (cameraFrame) {
    const { displayWidth: fw, displayHeight: fh } = cameraFrame
    const round = layout.shape === 'round'
    // Round: the largest centered square of the webcam picture, never squeezed
    const sw = round ? Math.min(fw, fh) : fw
    const sh = round ? sw : fh
    const aspect = sw / sh
    let ch = h * HEIGHT[layout.size]
    let cw = ch * aspect
    // Narrow sources (a phone-shaped window): never cover more than half the width
    if (cw > w / 2) {
      cw = w / 2
      ch = cw / aspect
    }
    const margin = Math.round(Math.min(w, h) * 0.025)
    const x = layout.corner.endsWith('left') ? margin : w - cw - margin
    const y = layout.corner.startsWith('top') ? margin : h - ch - margin
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x, y, cw, ch, round ? ch / 2 : ch * 0.06)
    ctx.clip()
    ctx.drawImage(cameraFrame, (fw - sw) / 2, (fh - sh) / 2, sw, sh, x, y, cw, ch)
    ctx.restore()
  }

  // Source and webcam have unrelated clocks: use our own, always increasing
  const timestamp = Math.max(lastTimestamp + 1, Math.round(performance.now() * 1000))
  lastTimestamp = timestamp
  const frame = new VideoFrame(canvas, { timestamp, alpha: 'discard' })
  writer.write(frame).catch(() => frame.close())
}

async function read(stream: ReadableStream<VideoFrame>, onFrame: (f: VideoFrame | null) => void): Promise<void> {
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    onFrame(value)
  }
  onFrame(null)
}

self.onmessage = (e: MessageEvent<OverlayInit | { layout: OverlayLayout }>) => {
  layout = e.data.layout
  if (!('output' in e.data)) {
    render()
    return
  }
  writer = e.data.output.getWriter()
  void read(e.data.source, (f) => {
    // Keep the last picture when the source ends: the app replaces the track right after
    if (!f) return
    sourceFrame?.close()
    sourceFrame = f
    lastSourceAt = performance.now()
    render()
  })
  void read(e.data.camera, (f) => {
    cameraFrame?.close()
    cameraFrame = f
    // A still screen produces no frames: the webcam then sets the pace
    if (performance.now() - lastSourceAt > 40) render()
  })
}
