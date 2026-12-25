// Filters. A filter is a list of conditions that must all hold; the result is one byte per item.

import { ANY_CHECK, BIT, NEVER, PAID, RULE_SHIFT, type Check, type DimensionId, type Items } from '../data/items.ts'

export type Condition =
  /** The item's vendor, spend area, item type ... is one of these names (or none of them). */
  | { by: DimensionId; is: string[]; not?: boolean }
  /** The item failed this check ('any' = at least one of the four). */
  | { check: Check | 'any'; not?: boolean }
  /** A duties rule, 1-4 (dbt/seeds/sod_rules.csv). */
  | { rule: number }
  /** Paid by the end of the log. */
  | { paid: boolean }
  /** The item's path contains this activity. */
  | { step: string; not?: boolean }
  /** Ordered from this month to that month, as 'YYYY-MM', both included. */
  | { ordered: [string, string] }
  /** Whole days from order to goods, lower bound included, upper bound not. */
  | { wait: [number, number] }

export type Filter = Condition[]

export const DAY = 1440

/** Three flows need a goods receipt before payment: everything but framework orders and consignment. */
export const flowNeeds = (flow: string) => ({
  goods: flow.startsWith('3-way'),
  invoice: flow !== 'Consignment',
})

export function monthIndex(items: Items, minutes: number): number {
  const d = new Date(items.epoch + minutes * 60_000)
  return d.getUTCFullYear() * 12 + d.getUTCMonth()
}

const parseMonth = (s: string) => +s.slice(0, 4) * 12 + +s.slice(5, 7) - 1
export const monthName = (index: number) => `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`

/** Paths that contain the activity, as one byte per path. */
export function pathsWith(items: Items, activity: string): Uint8Array {
  const p = items.paths
  if (!p) throw new Error('Paths are not loaded')
  const wanted = p.activities.findIndex((a) => a.name === activity)
  const out = new Uint8Array(p.from.length - 1)
  if (wanted < 0) return out
  for (let v = 0; v < out.length; v++) {
    for (let k = p.from[v]; k < p.from[v + 1]; k++) {
      if (p.steps[k] === wanted) {
        out[v] = 1
        break
      }
    }
  }
  return out
}

/** What must be loaded before a filter can be counted. */
export function needs(filter: Filter): Set<'times' | 'paths'> {
  const out = new Set<'times' | 'paths'>()
  for (const c of filter) {
    if ('ordered' in c || 'wait' in c) out.add('times')
    if ('step' in c || ('by' in c && (c.by === 'subarea' || c.by === 'document' || c.by === 'company'))) out.add('paths')
  }
  return out
}

export function select(items: Items, filter: Filter, from?: Uint8Array): Uint8Array {
  const n = items.n
  const out = from ? from.slice() : new Uint8Array(n).fill(1)
  const { bits } = items
  for (const c of filter) {
    if ('by' in c) {
      const dim = items.dims[c.by]
      if (!dim) throw new Error(`No column ${c.by}`)
      const yes = new Uint8Array(dim.names.length).fill(c.not ? 1 : 0)
      for (const name of c.is) {
        const k = dim.names.indexOf(name)
        if (k >= 0) yes[k] = c.not ? 0 : 1
      }
      for (let i = 0; i < n; i++) if (!yes[dim.of[i]]) out[i] = 0
    } else if ('check' in c) {
      const mask = c.check === 'any' ? ANY_CHECK : BIT[c.check]
      const want = !c.not
      for (let i = 0; i < n; i++) if ((bits[i] & mask) > 0 !== want) out[i] = 0
    } else if ('rule' in c) {
      const mask = 1 << (RULE_SHIFT + c.rule - 1)
      for (let i = 0; i < n; i++) if (!(bits[i] & mask)) out[i] = 0
    } else if ('paid' in c) {
      for (let i = 0; i < n; i++) if ((bits[i] & PAID) > 0 !== c.paid) out[i] = 0
    } else if ('step' in c) {
      const yes = pathsWith(items, c.step)
      const of = items.paths!.of
      const want = c.not ? 0 : 1
      for (let i = 0; i < n; i++) if (yes[of[i]] !== want) out[i] = 0
    } else if ('ordered' in c) {
      const po = times(items).po
      const [a, b] = c.ordered.map(parseMonth)
      for (let i = 0; i < n; i++) {
        if (!out[i]) continue
        const m = monthIndex(items, po[i])
        if (m < a || m > b) out[i] = 0
      }
    } else {
      const { po, goods } = times(items)
      const [a, b] = c.wait
      for (let i = 0; i < n; i++) {
        if (!out[i]) continue
        const d = goods[i] === NEVER ? -1 : (goods[i] - po[i]) / DAY
        if (d < a || d >= b) out[i] = 0
      }
    }
  }
  return out
}

export function times(items: Items) {
  if (!items.times) throw new Error('Times are not loaded')
  return items.times
}
