// Every number in the app comes from here. The rules match dbt/macros/kpi_columns.sql, and
// tests/engine.test.ts checks them against reports/metrics.json and the dbt results.

import { ANY_CHECK, BIT, NEVER, PAID, RULE_SHIFT, type Check, type DimensionId, type Items, type Milestone } from '../data/items.ts'
import { DAY, flowNeeds, monthIndex, monthName, pathsWith, times } from './select.ts'

/**
 * Shares: how many of the items that could have the property do have it.
 * `all:changed+duties` = both at once, `rule:1` = one duties rule, `step:A|B` = one of these steps.
 */
export type ShareId = 'problem' | Check | 'clean' | 'paid' | 'unpaid' | 'blocked' | `rule:${number}` | `all:${string}` | `step:${string}`

/** Whole-process times, as [from, to]. */
export const SPANS = {
  order_paid: ['po', 'paid'],
  order_goods: ['po', 'goods'],
  goods_booked: ['goods', 'booked'],
  order_booked: ['po', 'booked'],
  booked_paid: ['booked', 'paid'],
  bill_paid: ['bill', 'paid'],
  bill_order: ['bill', 'po'],
} as const satisfies Record<string, readonly [Milestone, Milestone]>
export type SpanId = keyof typeof SPANS

export interface Share {
  hit: number
  base: number
}
export const rate = (s: Share) => (s.base ? s.hit / s.base : 0)

const cache = new WeakMap<Items, Map<string, unknown>>()
function remember<T>(items: Items, key: string, make: () => T): T {
  let of = cache.get(items)
  if (!of) cache.set(items, (of = new Map()))
  if (!of.has(key)) of.set(key, make())
  return of.get(key) as T
}

/** Per flow: does it need goods before payment, does it expect an invoice. */
const flows = (items: Items) => remember(items, 'flows', () => items.dims.flow.names.map(flowNeeds))

export interface Property {
  /** 1 where the item could have the property. */
  base: Uint8Array
  /** 1 where it has it; always inside `base`. */
  hit: Uint8Array
}

const BLOCK_LIFTED = 'Remove Payment Block'

export function property(items: Items, id: ShareId): Property {
  return remember(items, `property ${id}`, () => {
    const { n, bits } = items
    const flow = items.dims.flow.of
    const need = flows(items)
    const base = new Uint8Array(n).fill(1)
    const hit = new Uint8Array(n)
    if (id.startsWith('step:') || id === 'blocked') {
      const lists = (id === 'blocked' ? BLOCK_LIFTED : id.slice(5)).split('|').map((a) => pathsWith(items, a))
      const of = items.paths!.of
      for (let i = 0; i < n; i++) {
        if (id === 'blocked' && !need[flow[i]].invoice) base[i] = 0
        else hit[i] = lists.some((yes) => yes[of[i]]) ? 1 : 0
      }
      return { base, hit }
    }
    if (id.startsWith('all:') || id.startsWith('rule:')) {
      const mask = id.startsWith('all:')
        ? id.slice(4).split('+').reduce((m, c) => m | BIT[c as Check], 0)
        : 1 << (RULE_SHIFT + Number(id.slice(5)) - 1)
      for (let i = 0; i < n; i++) hit[i] = (bits[i] & mask) === mask ? 1 : 0
      return { base, hit }
    }
    for (let i = 0; i < n; i++) {
      const b = bits[i]
      const { goods, invoice } = need[flow[i]]
      if (id === 'problem') hit[i] = b & ANY_CHECK ? 1 : 0
      else if (id === 'clean') {
        base[i] = invoice && b & PAID ? 1 : 0
        hit[i] = base[i] && !(b & ANY_CHECK) ? 1 : 0
      } else if (id === 'paid' || id === 'unpaid') {
        base[i] = invoice ? 1 : 0
        hit[i] = invoice && b & PAID ? Number(id === 'paid') : Number(invoice && id === 'unpaid')
      } else {
        const check = id as Check
        if (check === 'early') base[i] = invoice ? 1 : 0
        else if (check === 'prepaid') base[i] = goods && b & PAID ? 1 : 0
        hit[i] = b & BIT[check] ? 1 : 0
      }
    }
    return { base, hit }
  })
}

export function share(items: Items, id: ShareId, mask?: Uint8Array): Share {
  const { base, hit } = property(items, id)
  let h = 0
  let b = 0
  for (let i = 0; i < items.n; i++) {
    if (mask && !mask[i]) continue
    b += base[i]
    h += hit[i]
  }
  return { hit: h, base: b }
}

/** The same share, weighted by order value (units are anonymised, so only shares are shown). */
export function valueShare(items: Items, id: ShareId, mask?: Uint8Array): Share {
  const { hit } = property(items, id)
  const value = items.value
  if (!value) throw new Error('Values are not loaded')
  let h = 0
  let b = 0
  for (let i = 0; i < items.n; i++) {
    if (mask && !mask[i]) continue
    b += value[i]
    if (hit[i]) h += value[i]
  }
  return { hit: h, base: b }
}

export interface Groups {
  names: string[]
  /** Group number per item; numbers outside `names` mean "in no group". */
  of: ArrayLike<number>
}

export type GroupId = DimensionId | 'month' | 'wait' | 'weekday' | 'path'

/** Waiting time from order to goods, in days: where one bar ends and the next begins. */
export const WAIT_EDGES = [0, 7, 14, 21, 28, 42, 56, 70, 91, Infinity]

export function groups(items: Items, by: GroupId): Groups {
  if (by === 'path') {
    const p = items.paths
    if (!p) throw new Error('Paths are not loaded')
    return { names: Array.from({ length: p.from.length - 1 }, (_, k) => String(k + 1)), of: p.of }
  }
  if (by === 'month') {
    return remember(items, 'months', () => {
      const po = times(items).po
      const raw = new Int32Array(items.n)
      let low = Infinity
      let high = -Infinity
      // Neighbouring items often share the day, so remember the last answer.
      let day = -1
      let m = 0
      for (let i = 0; i < items.n; i++) {
        const d = Math.floor(po[i] / DAY)
        if (d !== day) m = monthIndex(items, d * DAY)
        day = d
        raw[i] = m
        if (m < low) low = m
        if (m > high) high = m
      }
      for (let i = 0; i < items.n; i++) raw[i] -= low
      return { names: Array.from({ length: high - low + 1 }, (_, k) => monthName(low + k)), of: raw }
    })
  }
  if (by === 'weekday') {
    return remember(items, 'weekdays', () => {
      const paid = times(items).paid
      const start = new Date(items.epoch).getUTCDay()
      const of = new Int8Array(items.n)
      for (let i = 0; i < items.n; i++) of[i] = paid[i] === NEVER ? -1 : (Math.floor(paid[i] / DAY) + start + 6) % 7
      return { names: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], of }
    })
  }
  if (by === 'wait') {
    return remember(items, 'waits', () => {
      const { po, goods } = times(items)
      const of = new Int8Array(items.n).fill(-1)
      for (let i = 0; i < items.n; i++) {
        if (goods[i] === NEVER || goods[i] < po[i]) continue
        const d = (goods[i] - po[i]) / DAY
        let k = 0
        while (d >= WAIT_EDGES[k + 1]) k++
        of[i] = k
      }
      return { names: WAIT_EDGES.slice(0, -1).map((a, k) => (k === WAIT_EDGES.length - 2 ? `${a}+` : `${a}-${WAIT_EDGES[k + 1]}`)), of }
    })
  }
  const dim = items.dims[by]
  if (!dim) throw new Error(`No column ${by}`)
  return dim
}

export interface GroupShare extends Share {
  name: string
  /** Position in the grouping, for lookups. */
  key: number
  /** All items of the group, also those outside the base. */
  items: number
}

export function shareBy(items: Items, id: ShareId, g: Groups, mask?: Uint8Array): GroupShare[] {
  const { base, hit } = property(items, id)
  const out: GroupShare[] = g.names.map((name, key) => ({ name, key, items: 0, hit: 0, base: 0 }))
  for (let i = 0; i < items.n; i++) {
    if (mask && !mask[i]) continue
    const o = out[g.of[i]]
    if (!o) continue
    o.items++
    o.base += base[i]
    o.hit += hit[i]
  }
  return out
}

// ---- Times

/** Days between two milestones; NaN when one is missing or they are the wrong way round. */
export function days(items: Items, id: SpanId): Float64Array {
  return remember(items, `days ${id}`, () => {
    const t = times(items)
    const [a, b] = SPANS[id].map((m) => t[m])
    const out = new Float64Array(items.n)
    const need = flows(items)
    const flow = items.dims.flow.of
    // Order to payment counts every paid item that expects an invoice; the others need the
    // steps in the usual order. An early invoice counts from the invoice to the order.
    const anyOrder = id === 'order_paid'
    for (let i = 0; i < items.n; i++) {
      const ok = a[i] !== NEVER && b[i] !== NEVER && (anyOrder ? need[flow[i]].invoice : b[i] >= a[i])
      out[i] = ok ? (b[i] - a[i]) / DAY : NaN
    }
    return out
  })
}

/** Linear interpolation between neighbours, like quantile_cont in DuckDB. */
export function quantile(sorted: ArrayLike<number>, q: number): number {
  if (!sorted.length) return NaN
  const at = (sorted.length - 1) * q
  const k = Math.floor(at)
  const next = Math.min(k + 1, sorted.length - 1)
  return sorted[k] + (sorted[next] - sorted[k]) * (at - k)
}

export interface Spread {
  n: number
  median: number
  p10: number
  p90: number
  mean: number
}

function spreadOf(values: Float64Array): Spread {
  values.sort()
  let sum = 0
  for (const v of values) sum += v
  return { n: values.length, median: quantile(values, 0.5), p10: quantile(values, 0.1), p90: quantile(values, 0.9), mean: values.length ? sum / values.length : NaN }
}

export function span(items: Items, id: SpanId, mask?: Uint8Array): Spread {
  const d = days(items, id)
  let k = 0
  const buffer = new Float64Array(items.n)
  for (let i = 0; i < items.n; i++) if ((!mask || mask[i]) && d[i] === d[i]) buffer[k++] = d[i]
  return spreadOf(buffer.slice(0, k))
}

export interface GroupSpread extends Spread {
  name: string
  key: number
}

export function spanBy(items: Items, id: SpanId, g: Groups, mask?: Uint8Array): GroupSpread[] {
  const d = days(items, id)
  const count = new Uint32Array(g.names.length + 1)
  const inGroup = (i: number) => (!mask || mask[i]) && d[i] === d[i] && g.of[i] >= 0 && g.of[i] < g.names.length
  for (let i = 0; i < items.n; i++) if (inGroup(i)) count[g.of[i] + 1]++
  for (let k = 1; k < count.length; k++) count[k] += count[k - 1]
  const at = count.slice()
  const values = new Float64Array(count[count.length - 1])
  for (let i = 0; i < items.n; i++) if (inGroup(i)) values[at[g.of[i]]++] = d[i]
  return g.names.map((name, key) => ({ name, key, ...spreadOf(values.slice(count[key], count[key + 1])) }))
}

export function countItems(mask: Uint8Array): number {
  let n = 0
  for (let i = 0; i < mask.length; i++) n += mask[i]
  return n
}

/** Months in which so few orders are paid yet that their times and rates look too good (ADR 0007). */
export function openMonths(items: Items, mask?: Uint8Array): Set<string> {
  const paid = shareBy(items, 'paid', groups(items, 'month'), mask).filter((m) => m.base)
  if (!paid.length) return new Set()
  const usual = quantile(Float64Array.from(paid, rate).sort(), 0.5)
  return new Set(paid.filter((m) => rate(m) < 0.9 * usual).map((m) => m.name))
}
