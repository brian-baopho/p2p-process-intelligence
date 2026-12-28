// Filters. A filter is a list of conditions that must all hold; the result is one byte per item.

import { ANY_CHECK, BIT, NEVER, PAID, RULE_SHIFT, type Check, type DimensionId, type Items } from '../data/items.ts'
import { DAY, days, times, type SpanId } from './spans.ts'

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export const WEEKDAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

export type Condition =
  /** The item's vendor, spend area, item type ... is one of these names (or none of them). */
  | { by: DimensionId; is: string[]; not?: boolean }
  /** The item failed this check ('any' = at least one of the four). */
  | { check: Check | 'any'; not?: boolean }
  /** A duties rule, 1-4 (dbt/seeds/sod_rules.csv). */
  | { rule: number }
  /** Paid by the end of the log. */
  | { paid: boolean }
  /** The item's path contains this activity, once or at least so many `times`. */
  | { step: string; not?: boolean; times?: number }
  /** Ordered from this month to that month, as 'YYYY-MM', both included. */
  | { ordered: [string, string] }
  /** Ordered on one of these days of the week (or on none of them). */
  | { weekday: Weekday[]; not?: boolean }
  /** So many days between two dates, lower bound included, upper bound not. */
  | { took: SpanId; days: [number, number] }
  /** First corrected while the goods were still on their way, or only after they had come. */
  | { corrected: 'before' | 'after' }
  /** Took one of these paths; 1 is the most common one. */
  | { path: number[] }

export type Filter = Condition[]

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

/**
 * How often each item went through the activity. A path names a step that follows itself only
 * once, so twelve goods receipts in a row are counted from the item's own list of steps.
 */
export function timesDone(items: Items, activity: string): Uint32Array {
  const { paths: p, steps } = items
  if (!p || !steps) throw new Error('Steps are not loaded')
  const wanted = p.activities.findIndex((a) => a.name === activity)
  const out = new Uint32Array(items.n)
  for (let i = 0; i < items.n; i++) {
    const first = p.from[p.of[i]] - steps.from[i]
    for (let k = steps.from[i]; k < steps.from[i + 1]; k++) if (p.steps[first + k] === wanted) out[i] += steps.repeat[k] + 1
  }
  return out
}

/** The day of the week per item, 0 = Monday; -1 without a date. */
export function weekdays(items: Items, at: ArrayLike<number>): Int8Array {
  const start = new Date(items.epoch).getUTCDay()
  const of = new Int8Array(items.n)
  for (let i = 0; i < items.n; i++) of[i] = at[i] === NEVER ? -1 : (Math.floor(at[i] / DAY) + start + 6) % 7
  return of
}

export const GOODS_IN = 'Record Goods Receipt'

/** Per path: 1 = the first correction came before the goods, 2 = after them, 0 = one of the two is missing. */
export function firstCorrection(items: Items): Uint8Array {
  const p = items.paths
  if (!p) throw new Error('Paths are not loaded')
  const goods = p.activities.findIndex((a) => a.name === GOODS_IN)
  const out = new Uint8Array(p.from.length - 1)
  for (let v = 0; v < out.length; v++) {
    let fixed = -1
    let came = -1
    for (let k = p.from[v]; k < p.from[v + 1]; k++) {
      if (came < 0 && p.steps[k] === goods) came = k
      if (fixed < 0 && p.activities[p.steps[k]].changes) fixed = k
    }
    if (fixed >= 0 && came >= 0) out[v] = fixed < came ? 1 : 2
  }
  return out
}

/** What must be loaded before a filter can be counted. */
export function needs(filter: Filter): Set<'times' | 'paths' | 'values' | 'steps'> {
  const out = new Set<'times' | 'paths' | 'values' | 'steps'>()
  for (const c of filter) {
    if ('ordered' in c || 'took' in c || 'weekday' in c) out.add('times')
    if ('step' in c || 'corrected' in c || 'path' in c || ('by' in c && (c.by === 'subarea' || c.by === 'document' || c.by === 'company'))) out.add('paths')
    if ('step' in c && c.times) out.add('steps')
    if ('by' in c && c.by === 'class') out.add('values')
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
      if (c.times) {
        const done = timesDone(items, c.step)
        for (let i = 0; i < n; i++) if (done[i] >= c.times === !!c.not) out[i] = 0
        continue
      }
      const yes = pathsWith(items, c.step)
      const of = items.paths!.of
      const want = c.not ? 0 : 1
      for (let i = 0; i < n; i++) if (yes[of[i]] !== want) out[i] = 0
    } else if ('corrected' in c) {
      const when = firstCorrection(items)
      const of = items.paths!.of
      const want = c.corrected === 'before' ? 1 : 2
      for (let i = 0; i < n; i++) if (when[of[i]] !== want) out[i] = 0
    } else if ('path' in c) {
      const of = items.paths!.of
      const yes = new Uint8Array(items.paths!.from.length)
      for (const k of c.path) yes[k - 1] = 1
      for (let i = 0; i < n; i++) if (!yes[of[i]]) out[i] = 0
    } else if ('ordered' in c) {
      const po = times(items).po
      const [a, b] = c.ordered.map(parseMonth)
      for (let i = 0; i < n; i++) {
        if (!out[i]) continue
        const m = po[i] === NEVER ? -1 : monthIndex(items, po[i])
        if (m < a || m > b) out[i] = 0
      }
    } else if ('weekday' in c) {
      const of = weekdays(items, times(items).po)
      const yes = WEEKDAYS.map((d) => c.weekday.includes(d) !== !!c.not)
      for (let i = 0; i < n; i++) if (!yes[of[i]]) out[i] = 0
    } else {
      const d = days(items, c.took)
      const [a, b] = c.days
      for (let i = 0; i < n; i++) if (!(d[i] >= a && d[i] < b)) out[i] = 0
    }
  }
  return out
}
