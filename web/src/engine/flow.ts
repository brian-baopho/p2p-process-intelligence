// The real process: which step follows which, how often, and how long the items wait in between.
// Steps that are not shown are skipped, so an item always gets from its first step to its last.

import { NEVER, type Items } from '../data/items.ts'
import { hash } from '../crowd/formation.ts'
import { remember } from './spans.ts'

export interface HandOver {
  /** Activity numbers. */
  from: number
  to: number
  /** How often it happened. */
  n: number
  /** Half of the times it took at most so many days. */
  days: number
  /** All days spent here, over all items. */
  total: number
}

/** Longer waits all count as this many days when the median is taken; the log covers a year. */
const LONGEST = 1024

/**
 * Which activities a map shows, and as what: `as[a]` is the activity that stands for `a`, or HIDDEN.
 * The dozen steps of a shopping cart always come together, so one of them stands for all.
 */
export type Shown = Uint8Array
export const HIDDEN = 255
const CART = /^SRM: /

/** The activity that stands for each one when all are shown. */
export function standIns(items: Items): Shown {
  const names = items.paths!.activities.map((a) => a.name)
  const cart = names.findIndex((x) => CART.test(x))
  return Uint8Array.from(names, (x, a) => (CART.test(x) ? cart : a))
}
export const isCart = (name: string) => CART.test(name)

/** Items per activity; with `as`, the items of an activity that stands for others count once. */
export function visits(items: Items, as?: Shown): Uint32Array {
  return remember(items, `visits ${as?.join() ?? ''}`, () => {
    const p = items.paths!
    const size = p.activities.length
    const perPath = new Uint32Array(p.from.length - 1)
    for (let i = 0; i < items.n; i++) perPath[p.of[i]]++
    const out = new Uint32Array(size)
    const seen = new Int32Array(size).fill(-1)
    for (let v = 0; v < perPath.length; v++) {
      if (!perPath[v]) continue
      for (let k = p.from[v]; k < p.from[v + 1]; k++) {
        const a = as ? as[p.steps[k]] : p.steps[k]
        if (a === HIDDEN || seen[a] === v) continue
        seen[a] = v
        out[a] += perPath[v]
      }
    }
    return out
  })
}

/** All hand-overs between the shown steps, most frequent first. A step that repeats itself is none. */
export function handOvers(items: Items, as?: Shown): HandOver[] {
  const key = `hands ${as?.join() ?? ''}`
  return remember(items, key, () => {
    const p = items.paths!
    const s = items.steps
    const size = p.activities.length
    const n = new Uint32Array(size * size)
    const total = new Float64Array(size * size)
    const slot = new Int32Array(size * size).fill(-1)
    const counts: Uint32Array[] = []
    for (let i = 0; i < items.n; i++) {
      const start = p.from[p.of[i]]
      const length = p.from[p.of[i] + 1] - start
      const at = s ? s.from[i] : 0
      let last = -1
      let day = 0
      for (let k = 0; k < length; k++) {
        const a = as ? as[p.steps[start + k]] : p.steps[start + k]
        if (a === HIDDEN) continue
        const d = s ? s.day[at + k] : 0
        if (last >= 0 && last !== a) {
          const e = last * size + a
          const wait = Math.max(0, d - day)
          n[e]++
          total[e] += wait
          if (slot[e] < 0) slot[e] = counts.push(new Uint32Array(LONGEST)) - 1
          counts[slot[e]][Math.min(LONGEST - 1, wait)]++
        }
        last = a
        day = d
      }
    }
    const out: HandOver[] = []
    for (let e = 0; e < n.length; e++) {
      if (!n[e]) continue
      const c = counts[slot[e]]
      let sum = 0
      let days = 0
      while (days < LONGEST - 1 && (sum += c[days]) < n[e] / 2) days++
      out.push({ from: Math.floor(e / size), to: e % size, n: n[e], days, total: total[e] })
    }
    return out.sort((a, b) => b.n - a.n)
  })
}

/**
 * One hand-over for every item, as a position in `list`; -1 if it has none of them.
 * `often`: any of its hand-overs, each as likely as the next. `long`: the one it is in at a random
 * moment of its life, so the crowd gathers where the days go.
 */
export function placeOnHandOvers(items: Items, list: HandOver[], as: Shown | undefined, by: 'often' | 'long'): Int16Array {
  const p = items.paths!
  const s = items.steps
  const size = p.activities.length
  const which = new Int16Array(size * size).fill(-1)
  list.forEach((h, k) => (which[h.from * size + h.to] = k))
  const out = new Int16Array(items.n).fill(-1)
  const mine: number[] = []
  const weight: number[] = []
  for (let i = 0; i < items.n; i++) {
    const start = p.from[p.of[i]]
    const length = p.from[p.of[i] + 1] - start
    const at = s ? s.from[i] : 0
    let last = -1
    let day = 0
    let sum = 0
    mine.length = weight.length = 0
    for (let k = 0; k < length; k++) {
      const a = as ? as[p.steps[start + k]] : p.steps[start + k]
      if (a === HIDDEN) continue
      const d = s ? s.day[at + k] : 0
      if (last >= 0 && last !== a) {
        const e = which[last * size + a]
        if (e >= 0) {
          const w = by === 'often' || !s ? 1 : Math.max(0, d - day) + 0.02
          mine.push(e)
          weight.push((sum += w))
        }
      }
      last = a
      day = d
    }
    if (!mine.length) continue
    const point = hash(i + 557) * sum
    let k = 0
    while (k < mine.length - 1 && weight[k] < point) k++
    out[i] = mine[k]
  }
  return out
}

/** The four steps everything else is arranged around, as activity numbers; -1 where a file has none. */
export const MAIN = ['Create Purchase Order Item', 'Record Goods Receipt', 'Record Invoice Receipt', 'Clear Invoice'] as const
export const mainSteps = (items: Items): number[] => MAIN.map((name) => items.paths!.activities.findIndex((a) => a.name === name))

/**
 * Between which two of the main steps an activity mostly happens: 0 = before the order, 1 = before
 * the goods, 2 = before the invoice is booked, 3 = before the payment, 4 = after it. `at` is the main
 * step around which it happens, sometimes before and sometimes after, or -1; `along` is how far the
 * items have come when it happens (0..1).
 */
export function whereabouts(items: Items): { gap: Uint8Array; at: Int8Array; along: Float32Array } {
  return remember(items, 'whereabouts', () => {
    const p = items.paths!
    const size = p.activities.length
    const main = mainSteps(items)
    const per = new Uint32Array(p.from.length - 1)
    for (let i = 0; i < items.n; i++) per[p.of[i]]++
    const votes = new Float64Array(size * 5)
    const sum = new Float64Array(size)
    const all = new Float64Array(size)
    const first = new Int32Array(4)
    for (let v = 0; v < per.length; v++) {
      if (!per[v]) continue
      const [a, b] = [p.from[v], p.from[v + 1]]
      first.fill(NEVER)
      for (let k = a; k < b; k++) {
        const m = main.indexOf(p.steps[k])
        if (m >= 0 && first[m] < 0) first[m] = k
      }
      for (let k = a; k < b; k++) {
        const x = p.steps[k]
        let gap = 0
        for (let m = 0; m < 4; m++) if (first[m] >= 0 && k > first[m]) gap = m + 1
        votes[x * 5 + gap] += per[v]
        sum[x] += per[v] * ((k - a) / Math.max(1, b - a - 1))
        all[x] += per[v]
      }
    }
    const gap = new Uint8Array(size)
    const at = new Int8Array(size).fill(-1)
    const along = new Float32Array(size)
    for (let x = 0; x < size; x++) {
      for (let g = 1; g < 5; g++) if (votes[x * 5 + g] > votes[x * 5 + gap[x]]) gap[x] = g
      const most = votes[x * 5 + gap[x]]
      if (gap[x] > 0 && votes[x * 5 + gap[x] - 1] > most / 2) at[x] = gap[x] - 1
      if (gap[x] < 4 && votes[x * 5 + gap[x] + 1] > most / 2) at[x] = gap[x]
      along[x] = all[x] ? sum[x] / all[x] : 0
    }
    return { gap, at, along }
  })
}

export interface Way {
  /** Activity numbers in their order; a step that repeats itself counts once. */
  steps: number[]
  /** The numbers of the paths this stands for: 1 is the most common one of the whole data. */
  ids: number[]
  n: number
}

/** The different ways items take, most common first, and how many of them it takes for 80% of the items. */
export function waysOf(items: Items, mask?: Uint8Array): { ways: Way[]; n: number; most: number } {
  const p = items.paths!
  const per = new Uint32Array(p.from.length - 1)
  let n = 0
  for (let i = 0; i < items.n; i++) if (!mask || mask[i]) (per[p.of[i]]++, n++)
  const by = new Map<string, Way>()
  for (let v = 0; v < per.length; v++) {
    if (!per[v]) continue
    const steps: number[] = []
    for (let k = p.from[v]; k < p.from[v + 1]; k++) if (p.steps[k] !== steps[steps.length - 1]) steps.push(p.steps[k])
    const key = steps.join()
    const old = by.get(key)
    if (old) {
      old.ids.push(v + 1)
      old.n += per[v]
    } else by.set(key, { steps, ids: [v + 1], n: per[v] })
  }
  const ways = [...by.values()].sort((a, b) => b.n - a.n || a.ids[0] - b.ids[0])
  let sum = 0
  let most = 0
  while (most < ways.length && sum < 0.8 * n) sum += ways[most++].n
  return { ways, n, most }
}

/** How many of the items with a step had it only after another step had happened: a price that changed when the goods were already there. */
export function lateSteps(items: Items, step: string, after: string): { n: number; late: number } {
  const p = items.paths!
  const [a, b] = [step, after].map((name) => p.activities.findIndex((x) => x.name === name))
  const kind = new Uint8Array(p.from.length - 1)
  if (a >= 0)
    for (let v = 0; v < kind.length; v++) {
      let first = -1
      let mark = -1
      for (let k = p.from[v]; k < p.from[v + 1]; k++) {
        if (p.steps[k] === a && first < 0) first = k
        if (p.steps[k] === b && mark < 0) mark = k
      }
      if (first >= 0) kind[v] = mark >= 0 && first > mark ? 2 : 1
    }
  const out = { n: 0, late: 0 }
  for (let i = 0; i < items.n; i++) {
    const k = kind[p.of[i]]
    if (k) out.n++
    if (k === 2) out.late++
  }
  return out
}
