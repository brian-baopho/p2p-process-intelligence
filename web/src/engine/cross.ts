// Counting in two directions at once, and from one period to another.

import { NEVER, type Items } from '../data/items.ts'
import { groups, openMonths, property, quantile, type GroupId, type Groups, type ShareId } from './measure.ts'
import { isSpan, type Measure } from './query.ts'
import { days, remember, times } from './spans.ts'

/** A month belongs to a quarter: "2018-05" is in "2018-Q2". */
export const quarterOf = (month: string) => `${month.slice(0, 4)}-Q${Math.ceil(+month.slice(5) / 3)}`
/** The months of a quarter as a range, for a filter. */
export const quarterMonths = (q: string): [string, string] => {
  const last = 3 * +q.slice(6)
  return [`${q.slice(0, 4)}-${String(last - 2).padStart(2, '0')}`, `${q.slice(0, 4)}-${String(last).padStart(2, '0')}`]
}

export function acrossOf(items: Items, by: GroupId | 'quarter'): Groups {
  if (by !== 'quarter') return groups(items, by)
  return remember(items, 'quarter', () => {
    const month = groups(items, 'month')
    const names = [...new Set(month.names.map(quarterOf))]
    const at = month.names.map((x) => names.indexOf(quarterOf(x)))
    return { names, of: Int32Array.from({ length: items.n }, (_, i) => at[month.of[i]] ?? -1) }
  })
}

export interface Cell {
  a: number
  b: number
  /** Items that could have the property, or that have the duration. */
  base: number
  hit: number
  /** The share, or the median number of days. */
  value: number
}

/** Every combination of two groupings that has items. */
export function cross(items: Items, m: Measure, rows: Groups, cols: Groups, mask?: Uint8Array): Cell[] {
  const wide = cols.names.length
  const base = new Uint32Array(rows.names.length * wide)
  const hit = new Uint32Array(base.length)
  const at = (i: number) => {
    if (mask && !mask[i]) return -1
    const [a, b] = [rows.of[i], cols.of[i]]
    return a >= 0 && b >= 0 && a < rows.names.length && b < wide ? a * wide + b : -1
  }
  const cells = (value: (k: number) => number): Cell[] => Array.from(base, (n, k) => ({ a: Math.floor(k / wide), b: k % wide, base: n, hit: hit[k], value: n ? value(k) : NaN })).filter((x) => x.base)
  if (isSpan(m)) {
    const took = days(items, m)
    const lists = new Map<number, number[]>()
    for (let i = 0; i < items.n; i++) {
      const k = took[i] === took[i] ? at(i) : -1
      if (k < 0) continue
      base[k]++
      const list = lists.get(k)
      if (list) list.push(took[i])
      else lists.set(k, [took[i]])
    }
    return cells((k) => quantile(Float64Array.from(lists.get(k)!).sort(), 0.5))
  }
  const p = m === 'items' ? null : property(items, m as ShareId)
  for (let i = 0; i < items.n; i++) {
    const k = !p || p.base[i] ? at(i) : -1
    if (k < 0) continue
    base[k]++
    hit[k] += p ? p.hit[i] : 1
  }
  return cells((k) => (p ? hit[k] / base[k] : base[k]))
}

/** The steps that have a date of their own. */
const CLOCK = { 'Create Purchase Order Item': 'po', 'Record Goods Receipt': 'goods', 'Vendor creates invoice': 'bill', 'Record Invoice Receipt': 'booked', 'Clear Invoice': 'paid' } as const

/**
 * Of the items that have both steps: how many had the first one earlier. It looks at the first
 * time of each step. Two steps at the same minute have no order.
 */
export function earlier(items: Items, first: string, then: string, mask?: Uint8Array): { n: number; ahead: number; hit: Uint8Array; both: Uint8Array } {
  const [hit, both] = [new Uint8Array(items.n), new Uint8Array(items.n)]
  let [n, ahead] = [0, 0]
  const clock = [first, then].map((x) => (x in CLOCK ? times(items)[CLOCK[x as keyof typeof CLOCK]] : undefined))
  if (clock[0] && clock[1]) {
    const [x, y] = clock
    for (let i = 0; i < items.n; i++) {
      if ((mask && !mask[i]) || x[i] === NEVER || y[i] === NEVER) continue
      both[i] = 1
      n++
      if (x[i] < y[i]) ahead += hit[i] = 1
    }
    return { n, ahead, hit, both }
  }
  // Every other step has no date of its own, but the path keeps the order of the steps.
  const p = items.paths!
  const [a, b] = [first, then].map((x) => p.activities.findIndex((y) => y.name === x))
  const kind = new Uint8Array(p.from.length - 1)
  for (let v = 0; v < kind.length; v++) {
    let [ka, kb] = [-1, -1]
    for (let k = p.from[v]; k < p.from[v + 1]; k++) {
      if (ka < 0 && p.steps[k] === a) ka = k
      if (kb < 0 && p.steps[k] === b) kb = k
    }
    kind[v] = ka < 0 || kb < 0 ? 0 : ka < kb ? 2 : 1
  }
  for (let i = 0; i < items.n; i++) {
    const x = !mask || mask[i] ? kind[p.of[i]] : 0
    if (!x) continue
    both[i] = 1
    n++
    if (x === 2) ahead += hit[i] = 1
  }
  return { n, ahead, hit, both }
}

/** The number of different purchase orders of each vendor. */
export function ordersOf(items: Items, mask?: Uint8Array): Uint32Array {
  const { order } = items.steps!
  const { of, names } = items.dims.vendor
  const out = new Uint32Array(names.length)
  // Orders of one vendor stand together in no particular way, so every pair is remembered.
  const seen = new Set<number>()
  for (let i = 0; i < items.n; i++) {
    if (mask && !mask[i]) continue
    const key = order[i] * names.length + of[i]
    if (seen.has(key)) continue
    seen.add(key)
    out[of[i]]++
  }
  return out
}

/** The first and the second half of the time in which nearly everything is finished. */
export function halves(items: Items): [string, string][] {
  if (!items.times) return []
  const g = groups(items, 'month')
  const open = openMonths(items)
  const size = new Uint32Array(g.names.length)
  for (let i = 0; i < items.n; i++) if (g.of[i] >= 0) size[g.of[i]]++
  const most = Math.max(...size)
  const done = g.names.filter((x, k) => !open.has(x) && size[k] > most * 0.1)
  const months = done.length > 1 ? done : g.names.filter((_, k) => size[k] > most * 0.1)
  if (months.length < 2) return []
  const cut = Math.ceil(months.length / 2)
  return [[months[0], months[cut - 1]], [months[cut], months[months.length - 1]]]
}
