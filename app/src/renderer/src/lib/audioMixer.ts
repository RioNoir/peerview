/**
 * Web Audio mixer: several inputs, each with gain and level metering,
 * mixed into a single audio track sent to viewers.
 */
interface Channel {
  stream: MediaStream
  source: MediaStreamAudioSourceNode
  gain: GainNode
  analyser: AnalyserNode
  /** local listening: feeds this input to the speakers/headphones, never to viewers */
  monitor: GainNode
  buffer: Float32Array<ArrayBuffer>
  muted: boolean
  gainDb: number
  monitoring: boolean
}

export class AudioMixer {
  /**
   * 48 kHz matches Opus, so nothing is resampled on the way out. The 40 ms buffer
   * replaces the 5 ms default, which crackles as soon as a game or the video
   * encoder keeps the CPU busy.
   */
  private ctx = new AudioContext({ latencyHint: 0.04, sampleRate: 48000 })
  private out = this.ctx.createMediaStreamDestination()
  /** catches peaks when the sum of the inputs would clip */
  private limiter = this.ctx.createDynamicsCompressor()
  private channels = new Map<string, Channel>()

  constructor() {
    this.limiter.threshold.value = -2
    this.limiter.knee.value = 0
    this.limiter.ratio.value = 20
    this.limiter.attack.value = 0.002
    this.limiter.release.value = 0.1
    this.limiter.connect(this.out)
    // Full-band program audio, not speech
    this.outputTrack.contentHint = 'music'
  }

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
    const monitor = this.ctx.createGain()
    monitor.gain.value = 0
    gain.connect(analyser)
    gain.connect(this.limiter)
    gain.connect(monitor)
    monitor.connect(this.ctx.destination)
    this.channels.set(id, {
      stream,
      source,
      gain,
      analyser,
      monitor,
      buffer: new Float32Array(analyser.fftSize),
      muted: false,
      gainDb: 0,
      monitoring: false
    })
  }

  removeInput(id: string): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.source.disconnect()
    ch.gain.disconnect()
    ch.monitor.disconnect()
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

  /** Plays an input locally so the streamer can hear it. */
  setMonitor(id: string, on: boolean): void {
    const ch = this.channels.get(id)
    if (!ch) return
    ch.monitoring = on
    void this.ctx.resume()
    ch.monitor.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.02)
  }

  /** Peak level in dBFS (-60 to 0). */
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
