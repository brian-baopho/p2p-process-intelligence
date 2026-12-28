// Draws the crowd: every item is one dot, a quarter of a million at a time. The graphics card
// moves them (WebGL 2, no library). Machines without one get `PaperCrowd`, which draws the same
// picture with the processor and moves only part of the crowd.

import { dotAt, hash, INK, LAG, NO_LINE, type Dot, type Formation, type Scene } from './formation.ts'
import { palette, type Palette, type Theme } from './palette.ts'
import { BACK, MOST_ROADS, ON_ROAD, ROAD_GLSL, ROAD_SIZE, WALK_GLSL, type Line } from './walk.ts'

export interface ShowOptions {
  /** Duration in milliseconds; 0 = at once. */
  ms?: number
  /** How far the crowd swirls on the way, in pixels. */
  swirl?: number
}

export interface Lens {
  x: number
  y: number
  radius: number
}

export interface CrowdView {
  readonly renderer: 'gpu' | 'cpu'
  resize(width: number, height: number, dpr: number): void
  theme(t: Theme): void
  show(f: Formation, o?: ShowOptions): void
  /** The same picture for another room: whoever is on the way flies on, to the new place. */
  aim(f: Formation): void
  /** Magnifies the dots around a point; null removes the glass. */
  lens(l: Lens | null): void
  /** Keeps one item bright and big and fades all others; -1 ends it. */
  mark(i: number): void
  /** The item under a point, or -1. */
  pick(x: number, y: number, within?: number): number
  /** Where an item is now. */
  locate(i: number): { x: number; y: number }
  /** Walking speed; 0 stands still. */
  pace(speed: number): void
  /** Draws one frame at a fixed moment: tests and films. */
  still(t: number, time: number): void
  destroy(): void
}

const VERTEX = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec4 pa;
layout(location = 1) in vec4 pb;
layout(location = 2) in uvec4 la;
layout(location = 3) in uvec4 lb;
uniform vec2 size;
uniform vec4 lens;
uniform float dpr, t, time, swirl, grow;
uniform int marked;
uniform bool over;
uniform sampler2D ink;
uniform highp sampler2D roads;
flat out vec4 color;
flat out float px;
${WALK_GLSL}
${ROAD_GLSL}
uniform Line A, B;
float hash(uint i) {
  uint h = (i ^ 0x9e3779b9u) * 0x85ebca6bu;
  h = (h ^ (h >> 13)) * 0xc2b2ae35u;
  return float(h ^ (h >> 16)) / 4294967296.;
}
vec4 locate(vec4 p, uvec4 look, Line L, int side) {
  if (look.x == 0u) return vec4(p.xy, 1., float(look.y));
  return look.x == ${ON_ROAD}u ? onRoad(p, float(look.y), roads, side, time) : walk(p, int(look.x), L, time);
}
vec3 paint(vec4 at) { return mix(texelFetch(ink, ivec2(0), 0).rgb, texelFetch(ink, ivec2(int(at.w + .5), 0), 0).rgb, at.z); }
void main() {
  // The second round is only for items that are back in line.
  if (over && ((la.x | lb.x) & ${BACK}u) == 0u) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; return; }
  float r = hash(uint(gl_VertexID));
  vec4 b = locate(pb, lb, B, 1);
  vec2 p = b.xy;
  float e = 1.;
  vec3 c = paint(b);
  if (t < 1.) {
    vec4 a = locate(pa, la, A, 0);
    float lag = ${LAG} * (.62 * (b.x / size.x) + .38 * r);
    float d = clamp((t - lag) / (1. - ${LAG}), 0., 1.);
    e = d * d * (6. - 8. * d + 3. * d * d);
    p = mix(a.xy, b.xy, e);
    float far = clamp((distance(a.xy, b.xy) - 24.) / 240., 0., 1.);
    float push = sin(PI * e) * swirl * far * (.6 + .8 * r);
    vec2 q = p * .0045;
    p += push * vec2(sin(q.y * 2.1 + q.x) + sin(q.y * 4.3 + 1.7), cos(q.x * 1.9 - q.y) + cos(q.x * 3.7 + .6));
    c = mix(paint(a), c, e);
  }
  px = mix(float(la.z), float(lb.z), e) / 8. * dpr * grow;
  float seen = mix(float(la.w), float(lb.w), e) / 255.;
  if (lens.z > 0.) {
    vec2 v = p - lens.xy;
    float l = length(v) / lens.z;
    if (l < 1.) {
      float k = lens.w;
      p = lens.xy + v * (k + 1.) / (k * l + 1.);
      px *= 1. + .8 * k * (1. - l) * (1. - l);
    }
  }
  c *= 1. + (r - .5) * .14;
  if (marked >= 0) {
    if (gl_VertexID == marked) {
      px = max(px, 13. * dpr);
      seen = 1.;
      if (b.w * b.z < .5) c = texelFetch(ink, ivec2(${INK.strong}, 0), 0).rgb;
    }
    else seen *= .16;
  }
  // Dots under one device pixel cannot shrink further, so they fade instead.
  if (px < 1.) { seen *= px * px; px = 1.; }
  color = vec4(min(c, 1.), seen);
  gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.);
  gl_PointSize = px + 1.;
}`

const FRAGMENT = /* glsl */ `#version 300 es
precision mediump float;
flat in vec4 color;
flat in float px;
out vec4 o;
void main() {
  // A disc with a soft edge of one device pixel, so that slow dots glide instead of jumping.
  float d = length(gl_PointCoord - .5) * (px + 1.);
  o = vec4(color.rgb, color.a * clamp(px * .5 + .5 - d, 0., 1.));
}`

const WALK_SECONDS = 60
/** Without a visitor the walk slows down and stops, to spare the battery. */
const TIRED_AFTER = 45_000

const empty = (n: number): Formation => ({
  n,
  place: new Float32Array(4 * n),
  look: new Uint8Array(4 * n),
  line: NO_LINE,
  walks: false,
})

const newDot = (): Dot => ({ x: 0, y: 0, size: 0, inkA: 0, inkB: 0, mix: 1, offA: 1, offB: 1, opacity: 1 })

/** The clock, the transition and everything else both renderers share. */
abstract class Base implements CrowdView {
  abstract readonly renderer: 'gpu' | 'cpu'
  protected scene: Scene
  protected width = 1
  protected height = 1
  protected dpr = 1
  protected glass: Lens | null = null
  protected marked = -1
  protected colours: Palette = palette('light')
  /** Random order, so that any first part of it is a fair sample. */
  protected order: Uint32Array
  protected speed = 1
  private ms = 0
  private began = 0
  private last = 0
  private raf = 0
  private touched = performance.now()
  private dirty = true
  private frozen = false
  private listener = () => {
    if (document.hidden) this.stop()
    else this.wake()
  }

  constructor(
    protected canvas: HTMLCanvasElement,
    protected n: number,
  ) {
    const none = empty(n)
    this.scene = { a: none, b: none, t: 1, time: 0, swirl: 0, width: 1 }
    this.order = new Uint32Array(n)
    for (let i = 0; i < n; i++) this.order[i] = i
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(hash(i) * (i + 1))
      const x = this.order[i]
      this.order[i] = this.order[j]
      this.order[j] = x
    }
    document.addEventListener('visibilitychange', this.listener)
  }

  protected abstract load(side: 'a' | 'b', f: Formation): void
  protected abstract swap(): void
  protected abstract draw(moving: boolean): void

  resize(width: number, height: number, dpr: number) {
    if (width === this.width && height === this.height && dpr === this.dpr) return
    this.width = width
    this.height = height
    this.dpr = dpr
    this.scene.width = width
    this.canvas.width = Math.round(width * dpr)
    this.canvas.height = Math.round(height * dpr)
    this.redraw()
  }

  theme(t: Theme) {
    this.colours = palette(t)
    this.redraw()
  }

  show(f: Formation, { ms = 1900, swirl = 46 }: ShowOptions = {}) {
    const s = this.scene
    if (ms > 0) {
      if (s.t < 1) {
        // Interrupted on the way: everybody starts from where they are now.
        const now = empty(this.n)
        const d = newDot()
        for (let i = 0; i < this.n; i++) {
          dotAt(s, i, d)
          now.place[4 * i] = d.x
          now.place[4 * i + 1] = d.y
          now.look[4 * i + 1] = d.mix > 0.5 ? d.inkB : d.inkA
          now.look[4 * i + 2] = d.size * 8
          now.look[4 * i + 3] = d.opacity * 255
        }
        this.load('a', now)
        s.a = now
      } else {
        this.swap()
        s.a = s.b
      }
    }
    this.load('b', f)
    s.b = f
    s.t = ms > 0 ? 0 : 1
    s.swirl = swirl
    this.ms = ms
    this.began = 0
    this.frozen = false
    this.wake()
  }

  aim(f: Formation) {
    this.load('b', f)
    this.scene.b = f
    this.wake()
  }

  lens(l: Lens | null) {
    if (!l && !this.glass) return
    this.glass = l
    this.wake()
  }

  mark(i: number) {
    if (i === this.marked) return
    this.marked = i
    this.wake()
  }

  pace(speed: number) {
    this.speed = speed
    this.wake()
  }

  pick(x: number, y: number, within = 14): number {
    const d = newDot()
    let best = -1
    let near = within * within
    for (let i = 0; i < this.n; i++) {
      dotAt(this.scene, i, d)
      if (d.opacity < 0.3 || d.size < 0.1) continue
      const q = (d.x - x) ** 2 + (d.y - y) ** 2
      if (q < near) {
        near = q
        best = i
      }
    }
    return best
  }

  locate(i: number) {
    const d = dotAt(this.scene, i, newDot())
    return { x: d.x, y: d.y }
  }

  still(t: number, time: number) {
    this.stop()
    this.frozen = true
    this.scene.t = t
    this.scene.time = time
    this.draw(t < 1)
  }

  protected redraw() {
    this.dirty = true
    if (this.frozen) this.draw(this.scene.t < 1)
    else this.wake()
  }

  private wake() {
    this.touched = performance.now()
    this.dirty = true
    if (!this.raf && !this.frozen && !document.hidden) {
      this.last = 0
      this.raf = requestAnimationFrame(this.frame)
    }
  }

  private stop() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  /** Called with the time each frame took, so that a slow machine can draw fewer dots. */
  protected measure(_ms: number, _moving: boolean) {}
  /** May the crowd walk while nothing else happens? */
  protected canStroll() {
    return true
  }

  private frame = (now: number) => {
    const s = this.scene
    const dt = this.last ? Math.min(100, now - this.last) : 16
    const moving = s.t < 1
    if (this.last) this.measure(now - this.last, moving)
    const tired = now - this.touched - TIRED_AFTER
    const pace = this.speed * (tired > 0 ? Math.max(0, 1 - tired / 4000) : 1)
    const strolls = s.b.walks && pace > 0 && (moving || this.canStroll())
    // A gentle walk looks the same at half the frames and costs half the battery.
    if (!moving && !this.dirty && !this.glass && strolls && this.last && now - this.last < 30) {
      this.raf = requestAnimationFrame(this.frame)
      return
    }
    this.last = now
    if (moving) {
      if (!this.began) this.began = now
      s.t = Math.min(1, (now - this.began) / this.ms)
    }
    if (strolls || (moving && s.a.walks)) s.time += (dt / 1000 / WALK_SECONDS) * pace
    if (moving || strolls || this.dirty) this.draw(moving)
    // On a slow machine only part of the crowd moves. As soon as it stands, everybody is drawn.
    this.dirty = moving && s.t === 1
    if (s.t < 1 || strolls || this.dirty) this.raf = requestAnimationFrame(this.frame)
    else this.raf = 0
  }

  destroy() {
    this.stop()
    document.removeEventListener('visibilitychange', this.listener)
  }
}

export class GpuCrowd extends Base {
  readonly renderer = 'gpu'
  private gl: WebGL2RenderingContext
  private uniforms = new Map<string, WebGLUniformLocation | null>()
  private program: WebGLProgram
  private buffers: Record<'a' | 'b', { place: WebGLBuffer; look: WebGLBuffer }>
  private vaos: WebGLVertexArrayObject[]
  /** Which of the two buffer pairs holds side b at the moment. */
  private flip = 0
  private slow = 0
  private part = 1
  private roads: (Float32Array | undefined | null)[] = [null, null]

  constructor(canvas: HTMLCanvasElement, n: number, gl: WebGL2RenderingContext) {
    super(canvas, n)
    this.gl = gl
    this.program = this.build()
    const pair = () => ({ place: gl.createBuffer()!, look: gl.createBuffer()! })
    this.buffers = { a: pair(), b: pair() }
    const index = gl.createBuffer()
    this.vaos = [0, 1].map((flip) => {
      const vao = gl.createVertexArray()!
      gl.bindVertexArray(vao)
      const sides = flip ? [this.buffers.b, this.buffers.a] : [this.buffers.a, this.buffers.b]
      sides.forEach(({ place, look }, k) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, place)
        if (!flip) gl.bufferData(gl.ARRAY_BUFFER, 16 * n, gl.DYNAMIC_DRAW)
        gl.enableVertexAttribArray(k)
        gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 0, 0)
        gl.bindBuffer(gl.ARRAY_BUFFER, look)
        if (!flip) gl.bufferData(gl.ARRAY_BUFFER, 4 * n, gl.DYNAMIC_DRAW)
        gl.enableVertexAttribArray(k + 2)
        gl.vertexAttribIPointer(k + 2, 4, gl.UNSIGNED_BYTE, 0, 0)
      })
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index)
      if (!flip) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this.order, gl.STATIC_DRAW)
      return vao
    })
    gl.bindVertexArray(null)
    // Unit 0 holds the colours, unit 1 the roads of both formations, one row each.
    for (const unit of [gl.TEXTURE1, gl.TEXTURE0]) {
      gl.activeTexture(unit)
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    this.theme('light')
  }

  private build(): WebGLProgram {
    const { gl } = this
    const program = gl.createProgram()!
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = (gl.getAttachedShaders(program) ?? []).map((s) => gl.getShaderInfoLog(s)).join('\n')
      throw new Error(`Shader: ${gl.getProgramInfoLog(program)} ${log}`)
    }
    return program
  }

  private at(name: string) {
    if (!this.uniforms.has(name)) this.uniforms.set(name, this.gl.getUniformLocation(this.program, name))
    return this.uniforms.get(name)!
  }

  protected load(side: 'a' | 'b', f: Formation) {
    const { gl } = this
    const pair = this.buffers[(side === 'a') === !this.flip ? 'a' : 'b']
    gl.bindBuffer(gl.ARRAY_BUFFER, pair.place)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.place)
    gl.bindBuffer(gl.ARRAY_BUFFER, pair.look)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, f.look)
  }

  protected swap() {
    this.flip = 1 - this.flip
  }

  override theme(t: Theme) {
    const { gl } = this
    super.theme(t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 32, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.colours.rgba)
  }

  protected override measure(ms: number, moving: boolean) {
    // Two frames in a row over 40 ms while moving: halve the crowd that moves, down to a tenth.
    if (!moving) return
    this.slow = ms > 40 ? this.slow + 1 : 0
    if (this.slow > 2 && this.part > 0.1) {
      this.part = Math.max(0.1, this.part / 2)
      this.slow = 0
    }
  }

  protected override canStroll() {
    return this.part > 0.4
  }

  private setRoads(a: Formation, b: Formation) {
    if (a.roads === this.roads[0] && b.roads === this.roads[1]) return
    this.roads = [a.roads, b.roads]
    const { gl } = this
    const wide = MOST_ROADS * (ROAD_SIZE / 4)
    const both = new Float32Array(2 * 4 * wide)
    if (a.roads) both.set(a.roads)
    if (b.roads) both.set(b.roads, 4 * wide)
    gl.activeTexture(gl.TEXTURE1)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, 2, 0, gl.RGBA, gl.FLOAT, both)
    gl.activeTexture(gl.TEXTURE0)
  }

  private setLine(name: 'A' | 'B', l: Line) {
    const { gl } = this
    gl.uniform4f(this.at(`${name}.at`), ...l.at)
    gl.uniform1f(this.at(`${name}.across`), l.across)
    gl.uniform1f(this.at(`${name}.thick`), l.thick)
    gl.uniform1f(this.at(`${name}.unit`), l.unit)
    gl.uniform1f(this.at(`${name}.wide`), l.wide)
  }

  protected draw(moving: boolean) {
    const { gl, scene: s, canvas } = this
    const part = moving ? this.part : 1
    gl.viewport(0, 0, canvas.width, canvas.height)
    const [r, g, b] = this.colours.paper
    gl.clearColor(r / 255, g / 255, b / 255, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(this.program)
    gl.bindVertexArray(this.vaos[this.flip])
    gl.uniform2f(this.at('size'), this.width, this.height)
    gl.uniform1f(this.at('dpr'), this.dpr)
    gl.uniform1f(this.at('t'), s.t)
    gl.uniform1f(this.at('time'), s.time % 1)
    gl.uniform1f(this.at('swirl'), s.swirl)
    gl.uniform1f(this.at('grow'), Math.min(2.2, Math.sqrt(1 / part)))
    gl.uniform4f(this.at('lens'), this.glass?.x ?? 0, this.glass?.y ?? 0, this.glass?.radius ?? 0, 5)
    this.setLine('A', s.a.line)
    this.setLine('B', s.b.line)
    this.setRoads(s.a, s.b)
    gl.uniform1i(this.at('ink'), 0)
    gl.uniform1i(this.at('roads'), 1)
    gl.uniform1i(this.at('marked'), this.marked)
    const count = Math.round(this.n * part)
    for (const over of s.b.over || (moving && s.a.over) ? [0, 1] : [0]) {
      gl.uniform1i(this.at('over'), over)
      gl.drawElements(gl.POINTS, count, gl.UNSIGNED_INT, 0)
    }
    gl.uniform1i(this.at('over'), 0)
    // Once more on top, so that nobody walks over the one being followed.
    if (this.marked >= 0) gl.drawArrays(gl.POINTS, this.marked, 1)
  }

  override destroy() {
    super.destroy()
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

/** The light version: one image, filled dot by dot. */
export class PaperCrowd extends Base {
  readonly renderer = 'cpu'
  private g: CanvasRenderingContext2D
  private image: ImageData | null = null
  private pixels = new Uint32Array(0)
  private inks = new Uint32Array(32)
  private part = 0.25
  private dot = newDot()

  constructor(canvas: HTMLCanvasElement, n: number) {
    super(canvas, n)
    this.g = canvas.getContext('2d', { alpha: false })!
    // About 60,000 moving dots is what an office processor draws smoothly.
    this.part = Math.min(1, 60_000 / Math.max(1, n))
    this.theme('light')
  }

  protected load() {}
  protected swap() {}
  protected override canStroll() {
    return false
  }
  protected override measure(ms: number, moving: boolean) {
    if (moving && ms > 45 && this.part * this.n > 12_000) this.part *= 0.8
  }

  override resize(width: number, height: number, dpr: number) {
    super.resize(width, height, Math.min(dpr, 2))
  }

  override theme(t: Theme) {
    super.theme(t)
    const { rgba } = this.colours
    for (let i = 0; i < 32; i++) this.inks[i] = 0xff000000 | (rgba[4 * i + 2] << 16) | (rgba[4 * i + 1] << 8) | rgba[4 * i]
  }

  private blend(a: number, b: number, k: number): number {
    if (k >= 1) return b
    if (k <= 0) return a
    const m = (shift: number) => {
      const x = (a >> shift) & 255
      return (x + (((b >> shift) & 255) - x) * k) << shift
    }
    return 0xff000000 | m(16) | m(8) | m(0)
  }

  protected draw(moving: boolean) {
    const { canvas, scene, dpr, dot: d, inks } = this
    const w = canvas.width
    const h = canvas.height
    if (!w || !h) return
    if (!this.image || this.image.width !== w || this.image.height !== h) {
      this.image = this.g.createImageData(w, h)
      this.pixels = new Uint32Array(this.image.data.buffer)
    }
    const px = this.pixels
    const [r, g, b] = this.colours.paper
    const paper = 0xff000000 | (b << 16) | (g << 8) | r
    px.fill(paper)
    const part = moving ? this.part : 1
    const grow = Math.min(2.2, Math.sqrt(1 / part))
    const count = Math.round(this.n * part)
    const glass = this.glass
    const { marked } = this
    // Items that are back in line come once more, and the marked one last, on top of the others.
    const more = scene.b.over || (moving && scene.a.over) ? count : 0
    for (let k = 0; k <= count + more; k++) {
      const i = k < count + more ? this.order[k % count] : marked
      if (i < 0) break
      if (k >= count && i !== marked && !((scene.a.look[4 * i] | scene.b.look[4 * i]) & BACK)) continue
      dotAt(scene, i, d)
      if (marked >= 0) d.opacity = i === marked ? 1 : d.opacity * 0.16
      if (d.opacity < 0.02 || d.size <= 0) continue
      let size = (i === marked ? Math.max(d.size, 13) : d.size) * dpr * grow
      let { x, y } = d
      if (glass) {
        const vx = x - glass.x
        const vy = y - glass.y
        const l = Math.hypot(vx, vy) / glass.radius
        if (l < 1) {
          const z = 6 / (5 * l + 1)
          x = glass.x + vx * z
          y = glass.y + vy * z
          size *= 1 + 4 * (1 - l) * (1 - l)
        }
      }
      let c = this.blend(inks[0], inks[i === marked && d.inkB * d.offB < 0.5 ? INK.strong : d.inkB], i === marked ? 1 : d.offB)
      if (d.mix < 1) c = this.blend(this.blend(inks[0], inks[d.inkA], d.offA), c, d.mix)
      if (d.opacity < 0.98) c = this.blend(paper, c, d.opacity)
      const s = Math.max(1, Math.round(size))
      const left = Math.round(x * dpr - s / 2)
      const top = Math.round(y * dpr - s / 2)
      if (left < 0 || top < 0 || left + s > w || top + s > h) continue
      if (s < 4) {
        for (let j = 0, q = top * w + left; j < s; j++, q += w) for (let i = 0; i < s; i++) px[q + i] = c
      } else {
        const R = s / 2
        for (let j = 0, q = top * w + left; j < s; j++, q += w) {
          const half = Math.sqrt(Math.max(0, R * R - (j + 0.5 - R) ** 2))
          for (let i = Math.ceil(R - half - 0.5); i < R + half - 0.5; i++) px[q + i] = c
        }
      }
    }
    this.g.putImageData(this.image, 0, 0)
  }
}

/**
 * `force` is for tests and films: ?render=gpu or ?render=cpu. Throws when the graphics card refuses.
 * The light version works everywhere, but it needs a canvas that no card has touched.
 */
export function createCrowd(canvas: HTMLCanvasElement, n: number, force?: string | null): CrowdView {
  if (force !== 'cpu') {
    const options: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: force !== 'gpu',
    }
    const gl = canvas.getContext('webgl2', options)
    if (gl) return new GpuCrowd(canvas, n, gl)
  }
  return new PaperCrowd(canvas, n)
}
