// "Why" from counts alone: where a problem concentrates, and how few groups have to be taken out
// until the rest looks like everybody else. That is as far as the data goes. The reason behind it
// (old prices, estimated quantities ...) is not recorded, and the texts say so.

import type { Items } from '../data/items.ts'
import { groups, property, quantile, days, rate, share, type GroupId, type Groups, type Share, type ShareId, type SpanId } from './measure.ts'
import { select, type Filter } from './select.ts'

export interface Outlier extends Share {
  name: string
  key: number
  /** Cases beyond what the usual rate would give. */
  extra: number
}

export interface Drivers {
  by: GroupId
  /** The few groups that make the difference, biggest effect first. */
  few: Outlier[]
  /** The rate without them. */
  without: number
  /** True when the rate without them is as low as everywhere else. */
  explains: boolean
  /** Share of the extra cases that the few account for. */
  covers: number
}

export interface Standing {
  inside: Share
  /** Everything outside the filter; for the whole company the same as `inside`. */
  outside: Share
}

export function standing(items: Items, id: ShareId, where: Filter): Standing {
  const inside = share(items, id, where.length ? select(items, where) : undefined)
  if (!where.length) return { inside, outside: inside }
  const all = share(items, id)
  return { inside, outside: { hit: all.hit - inside.hit, base: all.base - inside.base } }
}

/** Groups below this size are left alone: their rates are chance. */
const SMALL = 30

export function outliers(items: Items, id: ShareId, g: Groups, mask: Uint8Array | undefined, usual: number): Outlier[] {
  const { base, hit } = property(items, id)
  const out: Outlier[] = g.names.map((name, key) => ({ name, key, hit: 0, base: 0, extra: 0 }))
  for (let i = 0; i < items.n; i++) {
    if (mask && !mask[i]) continue
    const o = out[g.of[i]]
    if (!o) continue
    o.base += base[i]
    o.hit += hit[i]
  }
  for (const o of out) o.extra = o.hit - usual * o.base
  return out.filter((o) => o.base > 0 && o.name !== '').sort((a, b) => b.extra - a.extra)
}

/**
 * Takes the groups with the most extra cases out, one after the other, until the rest is as low
 * as `usual`. Few groups that are enough are a strong hint; many mean the problem is everywhere.
 */
export function drivers(items: Items, id: ShareId, by: GroupId, where: Filter, usual?: number, most = 12): Drivers | null {
  const mask = where.length ? select(items, where) : undefined
  const { inside, outside } = standing(items, id, where)
  const goal = usual ?? rate(outside)
  const all = outliers(items, id, groups(items, by), mask, goal).filter((o) => o.extra > 0 && o.base >= Math.min(SMALL, inside.base / 20))
  if (!all.length) return null
  let { hit, base } = inside
  const extra = hit - goal * base
  const few: Outlier[] = []
  let covered = 0
  for (const o of all) {
    if (few.length >= most || hit / base <= goal + 0.0025) break
    few.push(o)
    covered += o.extra
    hit -= o.hit
    base -= o.base
    if (base <= 0) break
  }
  const without = base > 0 ? hit / base : 0
  return { by, few, without, explains: base > 0 && without <= goal + 0.0025, covers: extra > 0 ? covered / extra : 0 }
}

/** How many of the biggest groups hold this share of all cases. */
export function concentration(items: Items, id: ShareId, by: GroupId, part = 0.5, where: Filter = []) {
  const mask = where.length ? select(items, where) : undefined
  const all = outliers(items, id, groups(items, by), mask, 0).filter((o) => o.hit > 0)
  const total = all.reduce((s, o) => s + o.hit, 0)
  let sum = 0
  let count = 0
  while (count < all.length && sum < part * total) sum += all[count++].hit
  return { count, sum, total, groups: all, of: groups(items, by).names.length }
}

export const LEGS = ['order_goods', 'goods_booked', 'booked_paid'] as const satisfies readonly SpanId[]

/** Where the time goes: the legs of the process inside a filter against everybody else. */
export function legs(items: Items, where: Filter) {
  const mask = where.length ? select(items, where) : new Uint8Array(items.n).fill(1)
  const middle = (id: SpanId, want: 0 | 1) => {
    const d = days(items, id)
    const paid = days(items, 'order_paid')
    const buffer = new Float64Array(items.n)
    let k = 0
    for (let i = 0; i < items.n; i++) if (mask[i] === want && d[i] === d[i] && paid[i] === paid[i]) buffer[k++] = d[i]
    return quantile(buffer.slice(0, k).sort(), 0.5)
  }
  return (['order_paid', ...LEGS] as const).map((id) => ({ id, inside: middle(id, 1), outside: where.length ? middle(id, 0) : NaN }))
}
