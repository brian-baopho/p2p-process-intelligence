// A part of the company as a small company of its own. Whoever looks at Sales in March gets the
// same story, pictures and recounts as for everybody, because all of them only see these items.

import type { Dimension, DimensionId, Items, Sketch, Times } from '../data/items.ts'
import { select, type Filter } from './select.ts'

export interface Narrowed {
  items: Items
  sketch: Sketch
  /** Number of each item in the whole data. */
  index: Uint32Array
}

const pick = <T extends Uint8Array | Uint16Array | Uint32Array | Int32Array | Float64Array>(from: T, index: Uint32Array): T => {
  const out = new (from.constructor as new (n: number) => T)(index.length)
  for (let k = 0; k < index.length; k++) out[k] = from[index[k]]
  return out
}

/** Only the names that still occur, in the same order, so that "three spend areas" is counted right. */
function dimension(d: Dimension, index: Uint32Array): { dim: Dimension; kept: number[] } {
  const seen = new Uint8Array(d.names.length)
  for (let k = 0; k < index.length; k++) seen[d.of[index[k]]] = 1
  const now = new Int32Array(d.names.length).fill(-1)
  const kept: number[] = []
  for (let v = 0; v < seen.length; v++) if (seen[v]) now[v] = kept.push(v) - 1
  const of = pick(d.of, index)
  for (let k = 0; k < of.length; k++) of[k] = now[of[k]]
  return { dim: { names: kept.map((v) => d.names[v]), of }, kept }
}

export function narrow(items: Items, sketch: Sketch, where: Filter): Narrowed {
  const mask = select(items, where)
  let n = 0
  for (let i = 0; i < items.n; i++) n += mask[i]
  const index = new Uint32Array(n)
  for (let i = 0, k = 0; i < items.n; i++) if (mask[i]) index[k++] = i

  const dims = {} as Items['dims']
  let vendors: number[] = []
  for (const [id, d] of Object.entries(items.dims) as [DimensionId, Dimension | undefined][]) {
    if (!d) continue
    const { dim, kept } = dimension(d, index)
    dims[id] = dim
    if (id === 'vendor') vendors = kept
  }
  const out: Items = { ...items, n, dims, bits: pick(items.bits, index) }
  if (items.value) out.value = pick(items.value, index)
  if (items.times) out.times = Object.fromEntries(Object.entries(items.times).map(([k, t]) => [k, pick(t, index)])) as unknown as Times
  if (items.paths) out.paths = { ...items.paths, of: pick(items.paths.of, index) }
  if (items.steps) {
    const s = items.steps
    const from = new Uint32Array(n + 1)
    for (let k = 0; k < n; k++) from[k + 1] = from[k] + s.from[index[k] + 1] - s.from[index[k]]
    const day = new Uint16Array(from[n])
    const repeat = new (s.repeat.constructor as new (n: number) => typeof s.repeat)(from[n])
    for (let k = 0; k < n; k++) {
      const a = s.from[index[k]]
      const b = s.from[index[k] + 1]
      day.set(s.day.subarray(a, b), from[k])
      repeat.set(s.repeat.subarray(a, b), from[k])
    }
    out.steps = { ...s, from, day, repeat, order: pick(s.order, index), no: Array.isArray(s.no) ? Array.from(index, (i) => (s.no as string[])[i]) : pick(s.no, index) }
  }
  return {
    items: out,
    sketch: { ...sketch, wait: Int32Array.from(vendors, (v) => sketch.wait[v]), early: Int32Array.from(vendors, (v) => sketch.early[v]) },
    index,
  }
}
