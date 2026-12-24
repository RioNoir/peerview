/**
 * RTCPeerConnection tuned for one-way, high-quality streaming.
 *
 * Browsers treat WebRTC audio as a phone call: unless both sides advertise
 * otherwise in the SDP, Opus is sent in mono at about 32 kbps, which makes music
 * and game audio sound metallic. Video starts at 300 kbps and takes many seconds
 * to climb, probing the line only up to the default limit for the picture size
 * (2.5 Mbps at 1080p). Neither has a JavaScript API, so the descriptions are adjusted here.
 */

/** Opus target for the mixed program audio (stereo, transparent for music). */
export const AUDIO_KBPS = 256
const VIDEO_START_KBPS = 2500
/**
 * Highest bitrate the app offers, with some room. Announced from the start so that the first probes
 * measure the real line: otherwise it takes 10 to 30 seconds to reach the chosen bitrate, full of blocks.
 */
const VIDEO_MAX_KBPS = 60000
/** Extra buffering on the receiving side: hides network jitter, which would otherwise be heard as time-stretching. */
const JITTER_BUFFER_MS = 150

function setFmtp(sdp: string, pt: string, params: Record<string, string | number>): string {
  const line = new RegExp(`^a=fmtp:${pt} ([^\\r\\n]*)`, 'm')
  const current = line.exec(sdp)?.[1] ?? ''
  const kept = current
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p && !(p.split('=')[0] in params))
  const next = `a=fmtp:${pt} ${[...kept, ...Object.entries(params).map(([k, v]) => `${k}=${v}`)].join(';')}`
  if (line.test(sdp)) return sdp.replace(line, next)
  return sdp.replace(new RegExp(`^(a=rtpmap:${pt} [^\\r\\n]*)`, 'm'), `$1\r\n${next}`)
}

function payloadTypes(sdp: string, codec: string): string[] {
  return [...sdp.matchAll(new RegExp(`^a=rtpmap:(\\d+) (?:${codec})/`, 'gim'))].map((m) => m[1])
}

/** Asks for (and announces) stereo Opus at a music bitrate, without silence suppression. */
export function tuneAudio(sdp: string): string {
  return payloadTypes(sdp, 'opus').reduce(
    (s, pt) => setFmtp(s, pt, { stereo: 1, 'sprop-stereo': 1, maxaveragebitrate: AUDIO_KBPS * 1000, usedtx: 0, useinbandfec: 1 }),
    sdp
  )
}

/** Only meaningful on the remote description: tells our own encoder where to start and how far it may go. */
function tuneVideo(sdp: string): string {
  return payloadTypes(sdp, 'VP8|VP9|H264|H265|AV1').reduce((s, pt) => setFmtp(s, pt, { 'x-google-start-bitrate': VIDEO_START_KBPS, 'x-google-max-bitrate': VIDEO_MAX_KBPS }), sdp)
}

export class StreamPeerConnection extends RTCPeerConnection {
  constructor(config?: RTCConfiguration) {
    super(config)
    this.addEventListener('track', ({ receiver }) => {
      if ('jitterBufferTarget' in receiver) (receiver as RTCRtpReceiver & { jitterBufferTarget: number | null }).jitterBufferTarget = JITTER_BUFFER_MS
    })
  }

  override async setLocalDescription(description?: RTCLocalSessionDescriptionInit): Promise<void> {
    if (description?.type === 'rollback') return super.setLocalDescription(description)
    let desc = description
    if (!desc?.sdp) {
      const answering = this.signalingState === 'have-remote-offer' || this.signalingState === 'have-local-pranswer'
      desc = answering ? await this.createAnswer() : await this.createOffer()
    }
    const tuned = tuneAudio(desc.sdp ?? '')
    // Nothing to tune (data channel only): keep the browser's own path
    if (tuned === desc.sdp) return super.setLocalDescription(description)
    try {
      await super.setLocalDescription({ type: desc.type, sdp: tuned })
    } catch {
      // A browser that refuses edited descriptions still connects, with its default audio
      await super.setLocalDescription(description)
    }
  }

  override setRemoteDescription(description: RTCSessionDescriptionInit): Promise<void> {
    if (!description.sdp) return super.setRemoteDescription(description)
    return super.setRemoteDescription({ type: description.type, sdp: tuneVideo(tuneAudio(description.sdp)) })
  }
}
