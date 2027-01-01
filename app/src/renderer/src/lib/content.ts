/**
 * Tells screen content (windows, text, flat colors) from natural pictures
 * (games, films). Video encoders have a mode for each: the wrong one leaves
 * trails and blocks behind moving windows, or a blurry game.
 *
 * Only what moves counts, because a still picture is sharp in both modes.
 */

import { encodesOnGpu } from '../net/quality'

const TILE = 32
const COLS = 8
const ROWS = 6
/** Time between two samples, then between two comparisons. */
const GAP_MS = 120
const EVERY_MS = 1000
/** Moving tiles needed to have an opinion. */
const MIN_MOVING = 3
/** Equal opinions in a row needed for the first change of mode, then for the others: each one restarts the encoder, with a moment of blur. */
const FIRST_VOTES = 3
const VOTES = 12

type Content = 'detail' | 'motion'

/** What the moving tiles look like, or null when too little is moving. */
export function classify(before: Uint8ClampedArray, after: Uint8ClampedArray): Content | null {
  const stride = COLS * TILE
  let moving = 0
  let pairs = 0
  let equal = 0
  let edges = 0
  for (let t = 0; t < COLS * ROWS; t++) {
    const x0 = (t % COLS) * TILE
    const y0 = Math.floor(t / COLS) * TILE
    let changed = 0
    let tileEqual = 0
    let tileEdges = 0
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE - 1; x++) {
        const i = ((y0 + y) * stride + x0 + x) * 4 + 1 // green, close to brightness
        if (Math.abs(after[i] - before[i]) > 3) changed++
        const step = Math.abs(after[i + 4] - after[i])
        if (step === 0) tileEqual++
        else if (step > 24) tileEdges++
      }
    }
    const size = TILE * (TILE - 1)
    if (changed < size * 0.03) continue
    moving++
    pairs += size
    equal += tileEqual
    edges += tileEdges
  }
  if (moving < MIN_MOVING) return null
  // Interfaces are made of perfectly flat areas with sharp edges. Dark films are flat too, but soft.
  return equal / pairs > 0.45 && edges / pairs > 0.005 ? 'detail' : 'motion'
}

/**
 * Sets the content hint by itself, before or while the track is sent. Returns how to stop.
 * The mode matters to encoders that run on the processor. The ones on the graphics card gave the
 * same picture either way (measured on a Mac only), so they are left alone instead of being restarted at every change.
 */
export function tuneForContent(track: MediaStreamTrack, encoder?: 'gpu' | 'cpu', codec?: string): () => void {
  let stopped = false
  let stop = (): void => undefined
  void encodesOnGpu(track, encoder, codec).then((gpu) => {
    if (stopped) return
    if (gpu) track.contentHint = 'motion'
    else stop = followContent(track)
  })
  return () => {
    stopped = true
    stop()
  }
}

/** Keeps the track's content hint matched to what it shows. */
function followContent(track: MediaStreamTrack): () => void {
  track.contentHint = 'detail'
  const video = document.createElement('video')
  video.muted = true
  video.srcObject = new MediaStream([track])
  void video.play().catch(() => undefined)
  const canvas = document.createElement('canvas')
  canvas.width = COLS * TILE
  canvas.height = ROWS * TILE
  // On the graphics card: a canvas in memory would copy the whole frame for every tile
  const ctx = canvas.getContext('2d', { willReadFrequently: false })

  const sample = (shiftX: number, shiftY: number): Uint8ClampedArray | null => {
    const { videoWidth: w, videoHeight: h } = video
    if (!ctx || w < COLS * TILE || h < ROWS * TILE) return null
    // Tiles are read at full size: scaling would blur the edges being looked for
    for (let t = 0; t < COLS * ROWS; t++) {
      const c = t % COLS
      const r = Math.floor(t / COLS)
      const x = Math.floor(((c + shiftX) / COLS) * (w - TILE))
      const y = Math.floor(((r + shiftY) / ROWS) * (h - TILE))
      ctx.drawImage(video, x, y, TILE, TILE, c * TILE, r * TILE, TILE, TILE)
    }
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data
  }

  let votes = 0
  let needed = FIRST_VOTES
  let second: ReturnType<typeof setTimeout> | undefined
  const timer = setInterval(() => {
    const sx = Math.random()
    const sy = Math.random()
    const before = sample(sx, sy)
    if (!before) return
    second = setTimeout(() => {
      const after = sample(sx, sy)
      const content = after && classify(before, after)
      if (!content) return
      votes = content === track.contentHint ? 0 : votes + 1
      if (votes < needed) return
      votes = 0
      needed = VOTES
      track.contentHint = content
    }, GAP_MS)
  }, EVERY_MS)

  return () => {
    clearInterval(timer)
    clearTimeout(second)
    video.srcObject = null
  }
}
