/**
 * Mixer Web Audio: più ingressi, ognuno con guadagno e misura del livello,
 * miscelati in un'unica traccia audio da inviare agli spettatori.
 */
interface Channel {
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  gain: GainNode
  analyser: AnalyserNode
  buffer: Float32Array<ArrayBuffer>
  muted: boolean
  gainDb: number
}

export class AudioMixer {
  private ctx = new AudioContext({ latencyHint: 'interactive' })
  private out = this.ctx.createMediaStreamDestination()
  private channels = new Map<string, Channel>()

  get outputTrack(): MediaStreamTrack {
    return this.out.stream.getAudioTracks()[0]
  }

  setInput(id: string, stream: MediaStream | null): void {
    this.removeInput(id)
    if (!stream || stream.getAudioTracks().length === 0) return
    void this.ctx.resume()
    const source = this.ctx.createMediaStreamSource(stream)
    const gain = this.ctx.createGain()
    const analyser = this.ctx.createAnalyser()
    analyser.fftSize = 1024
    source.connect(gain)
    gain.connect(analyser)
    gain.connect(this.out)
    this.channels.set(id, {
      stream,
      source,
      gain,
      analyser,
      buffer: new Float32Array(analyser.fftSize),
      muted: false,
      gainDb: 0
    })
  }

  removeInput(id: string): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.source.disconnect()
    ch.gain.disconnect()
    this.channels.delete(id)
  }

  has(id: string): boolean {
    return this.channels.has(id)
  }

  setGainDb(id: string, db: number): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.gainDb = db
    this.applyGain(ch)
  }

  setMuted(id: string, muted: boolean): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.muted = muted
    this.applyGain(ch)
  }

  /** Livello di picco in dBFS (da -60 a 0). */
  level(id: string): number {
    const ch = this.channels.get(id)
    if (!ch) return -60
    ch.analyser.getFloatTimeDomainData(ch.buffer)
    let peak = 0
    for (const v of ch.buffer) peak = Math.max(peak, Math.abs(v))
    const db = peak > 0 ? 20 * Math.log10(peak) : -60
    return Math.max(-60, Math.min(0, db))
  }

  async close(): Promise<void> {
    for (const id of [...this.channels.keys()]) this.removeInput(id)
    await this.ctx.close()
  }

  private applyGain(ch: Channel): void {
    const linear = ch.muted ? 0 : Math.pow(10, ch.gainDb / 20)
    ch.gain.gain.setTargetAtTime(linear, this.ctx.currentTime, 0.02)
  }
}
