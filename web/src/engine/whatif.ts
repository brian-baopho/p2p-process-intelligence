// "What if": switch a problem off for a group of items and count again, item by item. An item
// with two problems is only back in line when both are gone, so several fixes together can
// reach more items than the same fixes added up.

import { ANY_CHECK, BIT, CHECKS, type Check, type Items } from '../data/items.ts'
import { property, share } from './measure.ts'
import { select, type Filter } from './select.ts'

export interface Fix {
  check: Check
  /** Which items no longer have the problem; [] = all of them. */
  where: Filter
  /**
   * How much of the problem goes away there: a share (0.5 = every second case), 'usual' = down
   * to the average rate, or `like` = down to the rate of these items. Missing = all of it.
   */
  part?: number | 'usual' | { like: Filter }
  /** Only these kinds of change go away; an item keeps the problem if it has another kind too. */
  steps?: string[]
}

export interface Outcome {
  /** Items with a problem before and after. */
  before: number
  after: number
  /** Items that end up with no problem at all. */
  back: number
  /** The same for each fix on its own. */
  alone: number[]
  /** Items the fixes only reach together. */
  together: number
  /** The changed data: use it like the original to get any other number after the fixes. */
  items: Items
  /** 1 where the item is back in line. */
  moved: Uint8Array
}

/** Paths whose only corrections are the given steps: without them the item needs no rework. */
function pathsWithOnly(items: Items, steps: string[]): Uint8Array {
  const p = items.paths
  if (!p) throw new Error('Paths are not loaded')
  const other = p.activities.map((a) => a.changes && !steps.includes(a.name))
  const mine = p.activities.map((a) => steps.includes(a.name))
  const out = new Uint8Array(p.from.length - 1)
  for (let v = 0; v < out.length; v++) {
    let has = 0
    for (let k = p.from[v]; k < p.from[v + 1]; k++) {
      if (other[p.steps[k]]) {
        has = 0
        break
      }
      if (mine[p.steps[k]]) has = 1
    }
    out[v] = has
  }
  return out
}

/** The items a fix cures, one byte each. */
export function cured(items: Items, fix: Fix): Uint8Array {
  const mask = select(items, fix.where)
  const bit = BIT[fix.check]
  const inside = mask.slice()
  for (let i = 0; i < items.n; i++) if (!(items.bits[i] & bit)) mask[i] = 0
  if (fix.steps?.length) {
    const only = pathsWithOnly(items, fix.steps)
    const of = items.paths!.of
    for (let i = 0; i < items.n; i++) if (!only[of[i]]) mask[i] = 0
  }
  if (fix.part === undefined || fix.part === 1) return mask
  let cases = 0
  for (let i = 0; i < items.n; i++) cases += mask[i]
  let go: number
  if (typeof fix.part !== 'number') {
    const { base } = property(items, fix.check)
    const goal = share(items, fix.check, fix.part === 'usual' ? undefined : select(items, fix.part.like))
    let b = 0
    for (let i = 0; i < items.n; i++) if (inside[i]) b += base[i]
    // Down to the other rate, never up to it.
    go = Math.max(0, Math.round(cases - (goal.base ? goal.hit / goal.base : 0) * b))
  } else go = Math.round(cases * fix.part)
  // Which ones? Nobody knows. They are spread evenly over the cases with and without a second
  // problem, so the result does not hang on luck, and the SQL in sql.ts comes to the same one.
  const list: number[] = []
  for (let i = 0; i < items.n; i++) if (mask[i]) list.push(i)
  const others = CHECKS.filter((k) => k !== fix.check).map((k) => BIT[k])
  const second = (i: number) => others.reduce((rank, b) => 2 * rank + (items.bits[i] & b ? 1 : 0), 0)
  list.sort((a, b) => second(a) - second(b) || a - b)
  const turn = (k: number) => Math.floor((k * go) / list.length)
  for (let k = 1; k <= list.length; k++) if (turn(k) === turn(k - 1)) mask[list[k - 1]] = 0
  return mask
}

/** The same change, but it only works in a part of the cases it would reach: 0.8 = in four of five. */
export function partly(items: Items, fix: Fix, reach: number): Fix {
  if (reach >= 1) return fix
  const all = cured(items, { ...fix, part: undefined }).reduce((a, b) => a + b, 0)
  const now = fix.part === undefined ? all : cured(items, fix).reduce((a, b) => a + b, 0)
  return { ...fix, part: all ? Number(((now / all) * reach).toFixed(4)) : 0 }
}

export function whatIf(items: Items, fixes: Fix[]): Outcome {
  const n = items.n
  const bits = items.bits.slice()
  const alone = fixes.map((f) => {
    const mask = cured(items, f)
    const bit = BIT[f.check]
    let count = 0
    for (let i = 0; i < n; i++) {
      if (!mask[i]) continue
      if ((items.bits[i] & ANY_CHECK) === bit) count++
      bits[i] &= ~bit
    }
    return count
  })
  const moved = new Uint8Array(n)
  let before = 0
  let after = 0
  for (let i = 0; i < n; i++) {
    const was = items.bits[i] & ANY_CHECK
    if (!was) continue
    before++
    if (bits[i] & ANY_CHECK) after++
    else moved[i] = 1
  }
  const back = before - after
  return { before, after, back, alone, together: back - alone.reduce((a, b) => a + b, 0), items: { ...items, bits }, moved }
}
