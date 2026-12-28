// How an item walks the line: order, goods, invoice, payment. An item without a problem goes
// straight on. Every problem has a way of its own, so that no colour covers another one:
//   a change after ordering    a loop above the line, between order and goods
//   a payment before the goods a jump high above everything, from the order to the payment
//   one person for two jobs    a flat bridge below the line, past the step a second person missed
//   an invoice that came first a deep arc below the line, back from the invoice to the order
// An item that a change of rules has put right walks in the middle of the line, in a colour of its own.
//
// The same movement exists twice: as GLSL for the graphics card, and in TypeScript for finding
// the dot under a finger and for machines without a graphics card.

/** Where the line runs, from left to right. */
export interface Line {
  /** Positions of order, goods, invoice and payment along the line, in CSS pixels. */
  at: [number, number, number, number]
  /** Height of the line on the page, in CSS pixels. */
  across: number
  /** Half the thickness of the line. */
  thick: number
  /** Size of a step out of line; the largest loop is about 4.2 units high. */
  unit: number
  /** How wide a loop is compared with its height; less than 1 where the page is narrow. */
  wide: number
}

/** Time spent in each detour, compared with 1 for the whole straight line. */
const LOOP = 1.7
const ARC = 1.5
const BRIDGE = 1.0
/** Where on the line the loops start (0 = order, 1/3 = goods). */
export const LOOP_AT = 1 / 6
/** How far each way leaves the line, in units: the least, and what is added for the widest. */
export const JUMP = [3.3, 0.9] as const
export const DEEP = [1.25, 1.2] as const
export const FLAT = [0.3, 0.65] as const

export const STILL = 0
/** On a road of the process map; `place` is then phase, lane (-1..1), number of the road. */
export const ON_ROAD = 1
export const WALKS = 0x80
/** Set for items that are back in line. */
export const BACK = 0x40
export const BACK_INK = 20

/** Bits of the `kind` byte: 0-3 the checks, 4-5 the duties rule minus one, 6 back in line, 7 walks. */
export const kindOf = (bits: number, rules: number) => {
  let rule = 0
  while (rule < 3 && rules && !((rules >> rule) & 1)) rule++
  return WALKS | (bits & 15) | (rule << 4)
}

export const WALK_GLSL = /* glsl */ `
const float PI = 3.14159265;
struct Line { vec4 at; float across; float thick; float unit; float wide; };

// p = phase, lane (-1..1), size of the loop, size of the arc.
// Gives x, y, how far out of line, and the check that is the reason right now (as its bit).
vec4 walk(vec4 p, int kind, Line L, float time) {
  float changed = float(kind & 1), early = float((kind >> 1) & 1), duties = float((kind >> 2) & 1), prepaid = float((kind >> 3) & 1);
  int rule = (kind >> 4) & 3;
  float total = 1. + changed * ${LOOP.toFixed(2)} * (1. - prepaid) + early * ${ARC.toFixed(2)} + duties * ${BRIDGE.toFixed(2)} * (1. - prepaid);
  float s = fract(p.x + time) * total, len = L.at.w - L.at.x;
  float lane = p.y * L.thick, along, across = lane, off = 0., why = 0.;
  if (early > .5 && s < ${ARC.toFixed(2)}) {
    float a = s / ${ARC.toFixed(2)} * PI, r = (L.at.z - L.at.x) * .5, h = sin(a);
    off = min(1., h * 4.);
    why = 2.;
    along = L.at.x + r + cos(a) * r;
    across = lane * mix(1., .16, off) + h * L.unit * (${DEEP[0].toFixed(2)} + ${DEEP[1].toFixed(2)} * p.w);
  } else {
    s -= early * ${ARC.toFixed(2)};
    if (prepaid > .5) {
      float a = s * PI, h = sin(a);
      off = min(1., h * 4.);
      why = 8.;
      along = L.at.x + (1. - cos(a)) * .5 * len;
      across = lane * mix(1., .16, off) - h * L.unit * (${JUMP[0].toFixed(2)} + ${JUMP[1].toFixed(2)} * p.w);
    } else {
      float f0 = rule < 2 ? (changed > .5 ? ${LOOP_AT.toFixed(4)} : 0.) : ${(2 / 3).toFixed(4)};
      float f1 = rule == 0 ? ${(1 / 3).toFixed(4)} : rule == 1 ? ${(1 / 3).toFixed(4)} * .72 : 1.;
      if (changed > .5 && s >= ${LOOP_AT.toFixed(4)}) {
        if (s < ${(LOOP_AT + LOOP).toFixed(4)}) {
          float a = (s - ${LOOP_AT.toFixed(4)}) / ${LOOP.toFixed(2)} * 2. * PI, r = L.unit * (.14 + 1.95 * p.z);
          float h = (1. - cos(a)) * .5;
          off = min(1., h * 9.);
          along = L.at.x + ${LOOP_AT.toFixed(4)} * len + sin(a) * r * 1.06 * L.wide;
          across = lane * mix(1., .10, min(1., h * 3.)) - 2. * h * r;
          return vec4(along, L.across + across, off, 1.);
        }
        s -= ${LOOP.toFixed(2)};
      }
      if (duties > .5 && s >= f0) {
        float w = f1 - f0 + ${BRIDGE.toFixed(2)};
        if (s < f0 + w) {
          float a = (s - f0) / w * PI, h = sin(a);
          off = min(1., h * 4.);
          why = 4.;
          s = mix(f0, f1, (1. - cos(a)) * .5);
          across = lane * mix(1., .16, off) + h * L.unit * (${FLAT[0].toFixed(2)} + ${FLAT[1].toFixed(2)} * p.w);
        } else s -= ${BRIDGE.toFixed(2)};
      }
      along = L.at.x + s * len;
    }
  }
  if (why == 0. && (kind & ${BACK}) != 0) { off = 1.; why = ${BACK_INK}.; }
  return vec4(along, L.across + across, off, why);
}
`

/**
 * A road is a cubic curve: its four points, half its width, and how often a dot travels it while
 * the clock runs once round (a whole number, so that nobody jumps when the clock starts again).
 */
export const ROAD_SIZE = 12
/** Roads a picture can have at once. */
export const MOST_ROADS = 85
export function setRoad(into: Float32Array, k: number, points: ArrayLike<number>, width: number, rounds: number) {
  into.set(points, k * ROAD_SIZE)
  into[k * ROAD_SIZE + 8] = width
  into[k * ROAD_SIZE + 9] = Math.max(0, Math.round(rounds))
}

export const ROAD_GLSL = /* glsl */ `
vec4 onRoad(vec4 p, float inkOf, sampler2D roads, int side, float time) {
  int k = int(p.z + .5) * 3;
  vec4 a = texelFetch(roads, ivec2(k, side), 0), b = texelFetch(roads, ivec2(k + 1, side), 0), c = texelFetch(roads, ivec2(k + 2, side), 0);
  float s = fract(p.x + time * c.y), q = 1. - s;
  vec2 at = q * q * q * a.xy + 3. * q * q * s * a.zw + 3. * q * s * s * b.xy + s * s * s * b.zw;
  vec2 d = q * q * (a.zw - a.xy) + 2. * q * s * (b.xy - a.zw) + s * s * (b.zw - b.xy);
  float l = length(d);
  if (l > .0001) at += vec2(-d.y, d.x) / l * p.y * c.x;
  return vec4(at, 1., inkOf);
}
`

const out = new Float32Array(4)
/** The same as `onRoad` above; the result is overwritten by the next call. */
export function onRoad(roads: Float32Array, k: number, phase: number, lane: number, time: number): Float32Array {
  const r = k * ROAD_SIZE
  const u = phase + time * roads[r + 9]
  const s = u - Math.floor(u)
  const q = 1 - s
  const [w0, w1, w2, w3] = [q * q * q, 3 * q * q * s, 3 * q * s * s, s * s * s]
  const x = w0 * roads[r] + w1 * roads[r + 2] + w2 * roads[r + 4] + w3 * roads[r + 6]
  const y = w0 * roads[r + 1] + w1 * roads[r + 3] + w2 * roads[r + 5] + w3 * roads[r + 7]
  const dx = q * q * (roads[r + 2] - roads[r]) + 2 * q * s * (roads[r + 4] - roads[r + 2]) + s * s * (roads[r + 6] - roads[r + 4])
  const dy = q * q * (roads[r + 3] - roads[r + 1]) + 2 * q * s * (roads[r + 5] - roads[r + 3]) + s * s * (roads[r + 7] - roads[r + 5])
  const l = Math.hypot(dx, dy)
  const side = l > 0.0001 ? (lane * roads[r + 8]) / l : 0
  out[0] = x - dy * side
  out[1] = y + dx * side
  out[2] = 1
  out[3] = 0
  return out
}

/** The same as `walk` in the GLSL above; the result is overwritten by the next call. */
export function walk(phase: number, lane0: number, loop: number, arc: number, kind: number, L: Line, time: number): Float32Array {
  const prepaid = (kind >> 3) & 1
  const changed = (kind & 1) * (1 - prepaid)
  const early = (kind >> 1) & 1
  const duties = ((kind >> 2) & 1) * (1 - prepaid)
  const rule = (kind >> 4) & 3
  const total = 1 + changed * LOOP + early * ARC + duties * BRIDGE
  const [x0, , x2, x3] = L.at
  const len = x3 - x0
  const lane = lane0 * L.thick
  const u = phase + time
  let s = (u - Math.floor(u)) * total
  let along: number
  let across = lane
  let off = 0
  let why = 0
  const done = () => {
    out[0] = along
    out[1] = L.across + across
    out[2] = off
    out[3] = why
    return out
  }
  if (early && s < ARC) {
    const a = (s / ARC) * Math.PI
    const r = (x2 - x0) / 2
    const h = Math.sin(a)
    off = Math.min(1, h * 4)
    why = 2
    along = x0 + r + Math.cos(a) * r
    across = lane * (1 - 0.84 * off) + h * L.unit * (DEEP[0] + DEEP[1] * arc)
    return done()
  }
  s -= early * ARC
  if (prepaid) {
    const a = s * Math.PI
    const h = Math.sin(a)
    off = Math.min(1, h * 4)
    why = 8
    along = x0 + ((1 - Math.cos(a)) / 2) * len
    across = lane * (1 - 0.84 * off) - h * L.unit * (JUMP[0] + JUMP[1] * arc)
    return done()
  }
  if (changed && s >= LOOP_AT) {
    if (s < LOOP_AT + LOOP) {
      const a = ((s - LOOP_AT) / LOOP) * 2 * Math.PI
      const r = L.unit * (0.14 + 1.95 * loop)
      const h = (1 - Math.cos(a)) / 2
      off = Math.min(1, h * 9)
      why = 1
      along = x0 + LOOP_AT * len + Math.sin(a) * r * 1.06 * L.wide
      across = lane * (1 - 0.9 * Math.min(1, h * 3)) - 2 * h * r
      return done()
    }
    s -= LOOP
  }
  const f0 = rule < 2 ? (changed ? LOOP_AT : 0) : 2 / 3
  const f1 = rule === 0 ? 1 / 3 : rule === 1 ? 0.24 : 1
  if (duties && s >= f0) {
    const w = f1 - f0 + BRIDGE
    if (s < f0 + w) {
      const a = ((s - f0) / w) * Math.PI
      const h = Math.sin(a)
      off = Math.min(1, h * 4)
      why = 4
      s = f0 + ((f1 - f0) * (1 - Math.cos(a))) / 2
      across = lane * (1 - 0.84 * off) + h * L.unit * (FLAT[0] + FLAT[1] * arc)
    } else s -= BRIDGE
  }
  along = x0 + s * len
  if (!why && kind & BACK) {
    off = 1
    why = BACK_INK
  }
  return done()
}
