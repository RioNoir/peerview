import type { OverlayInit, OverlayLayout } from './overlay.worker'
import OverlayWorker from './overlay.worker?worker'

export type { Corner, OverlayLayout, OverlayShape, OverlaySize } from './overlay.worker'

export interface OverlaySettings extends OverlayLayout {
  /** empty = the first camera available */
  deviceId: string
  label: string
}

export const overlayLayout = ({ corner, size, shape }: OverlaySettings): OverlayLayout => ({ corner, size, shape })

// Insertable streams for tracks: Chromium only, which is what the host always runs on
declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack; maxBufferSize?: number })
  readonly readable: ReadableStream<VideoFrame>
}
declare class MediaStreamTrackGenerator extends MediaStreamTrack {
  constructor(init: { kind: 'video' })
  readonly writable: WritableStream<VideoFrame>
}

/**
 * Draws the webcam over the source video and exposes the result as a normal
 * track, so every viewer (old versions, browsers, relays) sees it without
 * receiving a second stream. Works in a worker, away from the interface.
 */
export class OverlayCompositor {
  readonly track: MediaStreamTrack
  private worker = new OverlayWorker()

  constructor(source: MediaStreamTrack, camera: MediaStreamTrack, layout: OverlayLayout) {
    const generator = new MediaStreamTrackGenerator({ kind: 'video' })
    this.track = generator
    const init: OverlayInit = {
      source: new MediaStreamTrackProcessor({ track: source, maxBufferSize: 1 }).readable,
      camera: new MediaStreamTrackProcessor({ track: camera, maxBufferSize: 1 }).readable,
      output: generator.writable,
      layout
    }
    this.worker.postMessage(init, [init.source, init.camera, init.output] as unknown as Transferable[])
  }

  setLayout(layout: OverlayLayout): void {
    this.worker.postMessage({ layout })
  }

  close(): void {
    this.track.stop()
    this.worker.terminate()
  }
}
