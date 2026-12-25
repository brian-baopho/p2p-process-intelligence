// How an item walks the line: order, goods, invoice, payment. An item without a problem goes
// straight on. A change after ordering is a loop, an invoice that came first is an arc back from
// the invoice to the order, two duties in one hand is a bridge over the step that should have
// been a second person, and a payment before the goods is a jump over everything in between.
//
// The same movement exists twice: as GLSL for the graphics card, and in TypeScript for finding
// the dot under a finger and for machines without a graphics card.

/** Where the line runs. "Along" is left to right, or top to bottom when `vertical`. */
export interface Line {
  /** Positions of order, goods, invoice and payment along the line, in CSS pixels. */
  at: [number, number, number, number]
  /** Position of the line across, in CSS pixels. */
  across: number
  /** Half the thickness of the line. */
  thick: number
  /** Size of a step out of line; the largest loop is about 4.2 units high. */
  unit: number
  vertical: boolean
}

/** Time spent in each detour, compared with 1 for the whole straight line. */
const LOOP = 1.7
const ARC = 1.5
const BRIDGE = 1.0
/** Where on the line the loops start (0 = order, 1/3 = goods). */
export const LOOP_AT = 0.2

export const STILL = 0
export const WALKS = 0x80

/** Bits of the `kind` byte: 0-3 the checks, 4-5 the duties rule minus one, 7 walks. */
export const kindOf = (bits: number, rules: number) => {
  let rule = 0
  while (rule < 3 && rules && !((rules >> rule) & 1)) rule++
  return WALKS | (bits & 15) | (rule << 4)
}

export const WALK_GLSL = /* glsl */ `
const float PI = 3.14159265;
struct Line { vec4 at; float across; float thick; float unit; float vertical; };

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
    across = lane * mix(1., .16, off) + h * L.unit * (.45 + 1.75 * p.w);
  } else {
    s -= early * ${ARC.toFixed(2)};
    if (prepaid > .5) {
      float a = s * PI, h = sin(a);
      off = min(1., h * 4.);
      why = 8.;
      along = L.at.x + (1. - cos(a)) * .5 * len;
      across = lane * mix(1., .16, off) - h * L.unit * (3.3 + .9 * p.w);
    } else {
      float f0 = rule < 2 ? (changed > .5 ? ${LOOP_AT.toFixed(2)} : 0.) : ${(2 / 3).toFixed(4)};
      float f1 = rule == 0 ? ${(1 / 3).toFixed(4)} : rule == 1 ? ${(1 / 3).toFixed(4)} * .72 : 1.;
      if (changed > .5 && s >= ${LOOP_AT.toFixed(2)}) {
        if (s < ${(LOOP_AT + LOOP).toFixed(2)}) {
          float a = (s - ${LOOP_AT.toFixed(2)}) / ${LOOP.toFixed(2)} * 2. * PI, r = L.unit * (.14 + 1.95 * p.z);
          float h = (1. - cos(a)) * .5;
          off = min(1., h * 9.);
          along = L.at.x + ${LOOP_AT.toFixed(2)} * len + sin(a) * r * 1.06;
          across = lane * mix(1., .10, min(1., h * 3.)) - 2. * h * r;
          if (L.vertical > .5) return vec4(L.across - across, along, off, 1.);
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
          across = lane * mix(1., .16, off) - h * L.unit * (.55 + 1.25 * p.w);
        } else s -= ${BRIDGE.toFixed(2)};
      }
      along = L.at.x + s * len;
    }
  }
  if (L.vertical > .5) return vec4(L.across - across, along, off, why);
  return vec4(along, L.across + across, off, why);
}
`

const out = new Float32Array(4)
/** The same as the GLSL above; the result is overwritten by the next call. */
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
    out[0] = L.vertical ? L.across - across : along
    out[1] = L.vertical ? along : L.across + across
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
    across = lane * (1 - 0.84 * off) + h * L.unit * (0.45 + 1.75 * arc)
    return done()
  }
  s -= early * ARC
  if (prepaid) {
    const a = s * Math.PI
    const h = Math.sin(a)
    off = Math.min(1, h * 4)
    why = 8
    along = x0 + ((1 - Math.cos(a)) / 2) * len
    across = lane * (1 - 0.84 * off) - h * L.unit * (3.3 + 0.9 * arc)
    return done()
  }
  if (changed && s >= LOOP_AT) {
    if (s < LOOP_AT + LOOP) {
      const a = ((s - LOOP_AT) / LOOP) * 2 * Math.PI
      const r = L.unit * (0.14 + 1.95 * loop)
      const h = (1 - Math.cos(a)) / 2
      off = Math.min(1, h * 9)
      why = 1
      along = x0 + LOOP_AT * len + Math.sin(a) * r * 1.06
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
      across = lane * (1 - 0.84 * off) - h * L.unit * (0.55 + 1.25 * arc)
    } else s -= BRIDGE
  }
  along = x0 + s * len
  return done()
}
