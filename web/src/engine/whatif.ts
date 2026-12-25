// "What if": switch a problem off for a group of items and count again, item by item. An item
// with two problems is only back in line when both are gone, so several fixes together can
// reach more items than the same fixes added up.

import { ANY_CHECK, BIT, type Check, type Items } from '../data/items.ts'
import { select, type Filter } from './select.ts'

export interface Fix {
  check: Check
  /** Which items no longer have the problem; [] = all of them. */
  where: Filter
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

export function whatIf(items: Items, fixes: Fix[]): Outcome {
  const n = items.n
  const bits = items.bits.slice()
  const alone = fixes.map((f) => {
    const mask = select(items, f.where)
    const bit = BIT[f.check]
    let count = 0
    for (let i = 0; i < n; i++) {
      if (!mask[i] || !(items.bits[i] & bit)) continue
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
