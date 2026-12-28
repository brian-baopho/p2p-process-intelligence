import { BACK_INK, ON_ROAD, onRoad, STILL, walk, type Line } from './walk.ts'

/** Where every item stands or walks, and how it looks there. */
export interface Formation {
  n: number
  /** Four numbers per item. Standing: x, y in CSS pixels. Walking: phase, lane, loop, arc. */
  place: Float32Array
  /**
   * Four bytes per item: kind (0 = stands still), ink, size in eighths of a pixel, opacity.
   * Walking items ignore the ink: they show the reason why they are out of line right now.
   */
  look: Uint8Array
  line: Line
  /** The roads of a process map, see setRoad in walk.ts. */
  roads?: Float32Array
  /** True when some items walk, so the picture never stands completely still. */
  walks: boolean
  /** True when some items are back in line; they are drawn once more, on top of the others. */
  over?: boolean
}

export const NO_LINE: Line = { at: [0, 0, 0, 0], across: 0, thick: 0, unit: 0, wide: 1 }

/** Ink numbers: 0 calm, 1-15 the mix of the four checks, then a few more for other answers. */
export const INK = { calm: 0, strong: 16, soft: 17, faint: 18, mark: 19, back: BACK_INK, pale: 21 } as const

export const makeFormation = (n: number, line: Line = NO_LINE): Formation => ({
  n,
  place: new Float32Array(4 * n),
  look: new Uint8Array(4 * n),
  line,
  walks: false,
})

/** The same start for everybody who asks, so that dots keep their character between scenes. */
export function hash(i: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export const LAG = 0.36
/** How far an item is on its way from one formation to the next (0..1), items on the left first. */
export function progress(t: number, x: number, width: number, r: number): number {
  if (t >= 1) return 1
  const lag = LAG * (0.62 * (x / width) + 0.38 * r)
  const d = Math.min(1, Math.max(0, (t - lag) / (1 - LAG)))
  // Off at once and slow on arrival, so that a click is answered in the same moment.
  return d * d * (6 - 8 * d + 3 * d * d)
}

export interface Dot {
  x: number
  y: number
  size: number
  inkA: number
  inkB: number
  /** Share of ink B, and how far out of line each side is (its ink shows only there). */
  mix: number
  offA: number
  offB: number
  opacity: number
}

export interface Scene {
  a: Formation
  b: Formation
  /** 0 = formation a, 1 = formation b. */
  t: number
  time: number
  swirl: number
  width: number
}

const at = { x: 0, y: 0, off: 1, ink: 0 }
function locate(f: Formation, i: number, time: number) {
  const k = 4 * i
  const kind = f.look[k]
  if (kind === STILL) {
    at.x = f.place[k]
    at.y = f.place[k + 1]
    at.off = 1
    at.ink = f.look[k + 1]
  } else if (kind === ON_ROAD) {
    const r = onRoad(f.roads!, f.place[k + 2], f.place[k], f.place[k + 1], time)
    at.x = r[0]
    at.y = r[1]
    at.off = 1
    at.ink = f.look[k + 1]
  } else {
    const w = walk(f.place[k], f.place[k + 1], f.place[k + 2], f.place[k + 3], kind, f.line, time)
    at.x = w[0]
    at.y = w[1]
    at.off = w[2]
    at.ink = w[3]
  }
  return at
}

/** What the vertex shader does, for one item. */
export function dotAt(s: Scene, i: number, out: Dot): Dot {
  const { a, b, t, time } = s
  const k = 4 * i
  const to = locate(b, i, time)
  const bx = to.x
  const by = to.y
  out.offB = to.off
  out.inkB = to.ink
  if (t >= 1) {
    out.x = bx
    out.y = by
    out.mix = 1
    out.size = b.look[k + 2] / 8
    out.opacity = b.look[k + 3] / 255
    out.offA = 0
    out.inkA = 0
    return out
  }
  const r = hash(i)
  const e = progress(t, bx, s.width, r)
  const from = locate(a, i, time)
  out.offA = from.off
  out.inkA = from.ink
  let x = from.x + (bx - from.x) * e
  let y = from.y + (by - from.y) * e
  const far = Math.min(1, Math.max(0, (Math.hypot(bx - from.x, by - from.y) - 24) / 240))
  const push = Math.sin(Math.PI * e) * s.swirl * far * (0.6 + 0.8 * r)
  if (push > 0) {
    const qx = x * 0.0045
    const qy = y * 0.0045
    x += push * (Math.sin(qy * 2.1 + qx) + Math.sin(qy * 4.3 + 1.7))
    y += push * (Math.cos(qx * 1.9 - qy) + Math.cos(qx * 3.7 + 0.6))
  }
  out.x = x
  out.y = y
  out.mix = e
  out.size = (a.look[k + 2] * (1 - e) + b.look[k + 2] * e) / 8
  out.opacity = (a.look[k + 3] * (1 - e) + b.look[k + 3] * e) / 255
  return out
}
