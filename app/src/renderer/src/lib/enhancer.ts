/**
 * Improves the received picture on the viewer's graphics card (WebGL 2).
 *
 * Browsers enlarge video with a soft bilinear filter. Here the frame is enlarged
 * with a sharper bicubic one, then an adaptive sharpening pass (after AMD's
 * RCAS) brings out edges and text, holding back where it would only amplify
 * compression noise. It cannot restore detail the stream does not carry.
 */

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/** Catmull-Rom in 9 bilinear reads, clamped to the nearest texels to avoid halos. */
const UPSCALE = `#version 300 es
precision highp float;
uniform sampler2D image;
in vec2 uv;
out vec4 color;
void main() {
  vec2 size = vec2(textureSize(image, 0));
  vec2 pos = uv * size;
  vec2 center = floor(pos - 0.5) + 0.5;
  vec2 f = pos - center;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 p0 = (center - 1.0) / size;
  vec2 p12 = (center + w2 / w12) / size;
  vec2 p3 = (center + 2.0) / size;
  vec3 c =
    texture(image, vec2(p0.x, p0.y)).rgb * w0.x * w0.y + texture(image, vec2(p12.x, p0.y)).rgb * w12.x * w0.y + texture(image, vec2(p3.x, p0.y)).rgb * w3.x * w0.y +
    texture(image, vec2(p0.x, p12.y)).rgb * w0.x * w12.y + texture(image, vec2(p12.x, p12.y)).rgb * w12.x * w12.y + texture(image, vec2(p3.x, p12.y)).rgb * w3.x * w12.y +
    texture(image, vec2(p0.x, p3.y)).rgb * w0.x * w3.y + texture(image, vec2(p12.x, p3.y)).rgb * w12.x * w3.y + texture(image, vec2(p3.x, p3.y)).rgb * w3.x * w3.y;
  vec3 a = texture(image, center / size).rgb;
  vec3 b = texture(image, (center + vec2(1.0, 0.0)) / size).rgb;
  vec3 d = texture(image, (center + vec2(0.0, 1.0)) / size).rgb;
  vec3 e = texture(image, (center + vec2(1.0, 1.0)) / size).rgb;
  color = vec4(clamp(c, min(min(a, b), min(d, e)), max(max(a, b), max(d, e))), 1.0);
}`

const SHARPEN = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform vec2 offset;
uniform float amount;
in vec2 uv;
out vec4 color;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 e = texture(image, uv).rgb;
  vec3 b = texture(image, uv - vec2(0.0, offset.y)).rgb;
  vec3 d = texture(image, uv - vec2(offset.x, 0.0)).rgb;
  vec3 f = texture(image, uv + vec2(offset.x, 0.0)).rgb;
  vec3 h = texture(image, uv + vec2(0.0, offset.y)).rgb;
  vec3 low = min(min(b, d), min(f, h));
  vec3 high = max(max(b, d), max(f, h));
  // Strongest sharpening that keeps every channel in range
  vec3 hitLow = low / max(4.0 * high, 1e-4);
  vec3 hitHigh = (1.0 - high) / min(4.0 * low - 4.0, -1e-4);
  vec3 lobes = max(-hitLow, hitHigh);
  float lobe = clamp(max(lobes.r, max(lobes.g, lobes.b)), -0.1875, 0.0) * amount;
  // A pixel unlike all its neighbors is likely noise
  float bl = luma(b), dl = luma(d), el = luma(e), fl = luma(f), hl = luma(h);
  float range = max(max(max(bl, dl), max(fl, hl)), el) - min(min(min(bl, dl), min(fl, hl)), el);
  float noise = clamp(abs(0.25 * (bl + dl + fl + hl) - el) / max(range, 1e-4), 0.0, 1.0);
  // Leave nearly flat areas alone: only blocks and banding live there
  lobe *= (1.0 - 0.5 * noise) * smoothstep(0.01, 0.05, range);
  color = vec4((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 1.0);
}`

/** Above this the gain is invisible and the cost is not. */
const MAX_SIDE = 3840

const CONTEXT: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  // Without a real graphics card this would load the CPU instead
  failIfMajorPerformanceCaveat: true,
  powerPreference: 'high-performance'
}

let supported: boolean | null = null

/** Whether this browser has hardware-accelerated graphics. */
export function canEnhance(): boolean {
  if (supported === null) {
    const gl = document.createElement('canvas').getContext('webgl2', CONTEXT)
    supported = gl !== null
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  }
  return supported
}

type Source = HTMLVideoElement | HTMLCanvasElement

export class Enhancer {
  private gl: WebGL2RenderingContext
  private upscale: WebGLProgram
  private sharpen: WebGLProgram
  private offset: WebGLUniformLocation | null
  private amount: WebGLUniformLocation | null
  private frame: WebGLTexture
  private scaled: WebGLTexture
  private target: WebGLFramebuffer
  private scaledSize = ''

  /** Throws if the graphics card cannot be used. */
  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', CONTEXT)
    if (!gl) throw new Error('WebGL 2 is not available')
    this.gl = gl
    this.upscale = this.program(UPSCALE)
    this.sharpen = this.program(SHARPEN)
    this.offset = gl.getUniformLocation(this.sharpen, 'offset')
    this.amount = gl.getUniformLocation(this.sharpen, 'amount')
    this.frame = this.texture()
    this.scaled = this.texture()
    this.target = gl.createFramebuffer()!
  }

  /** Draws one frame at the given size in device pixels. */
  draw(source: Source, sourceWidth: number, sourceHeight: number, width: number, height: number): void {
    const gl = this.gl
    if (!sourceWidth || !sourceHeight || !width || !height || gl.isContextLost()) return
    const fit = Math.min(1, MAX_SIDE / Math.max(width, height))
    const w = Math.max(1, Math.round(width * fit))
    const h = Math.max(1, Math.round(height * fit))
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    gl.viewport(0, 0, w, h)

    gl.bindTexture(gl.TEXTURE_2D, this.frame)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)

    // Bicubic filtering is only right when enlarging; otherwise sharpen the browser-filtered frame
    const scale = h / sourceHeight
    if (scale > 1) {
      if (this.scaledSize !== `${w}x${h}`) {
        this.scaledSize = `${w}x${h}`
        gl.bindTexture(gl.TEXTURE_2D, this.scaled)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.target)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.scaled, 0)
        gl.bindTexture(gl.TEXTURE_2D, this.frame)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.target)
      gl.useProgram(this.upscale)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindTexture(gl.TEXTURE_2D, this.scaled)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.useProgram(this.sharpen)
    // The edges of an enlarged picture are wider: sharpen at the same scale
    const step = Math.max(1, scale * 0.75)
    gl.uniform2f(this.offset, step / w, step / h)
    gl.uniform1f(this.amount, scale > 1 ? 0.8 : 0.45)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  private texture(): WebGLTexture {
    const gl = this.gl
    const t = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v)
    return t
  }

  private program(fragment: string): WebGLProgram {
    const gl = this.gl
    const p = gl.createProgram()!
    for (const [type, code] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, fragment]
    ] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, code)
      gl.compileShader(s)
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'Shader error')
    return p
  }
}
