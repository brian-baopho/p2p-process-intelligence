// One number, described: what is counted, for which items, and how it is expressed. The same
// description gives the number itself, its definition in words, its SQL and the raw rows.

import type { Items } from '../data/items.ts'
import { property, quantile, rate, share, SPANS, span, valueShare, type ShareId, type SpanId } from './measure.ts'
import { needs, select, type Filter } from './select.ts'

export type Measure = 'items' | ShareId | SpanId
/** "p90": nine in ten items are faster. */
export type Percentile = `p${number}`
export type Stat = 'share' | 'count' | 'base' | 'value' | 'median' | 'mean' | 'sd' | Percentile

export interface Query {
  measure: Measure
  stat: Stat
  where?: Filter
  /** The part of the company the page was about when this number stood on it. */
  within?: Filter
}
/** Every condition an item has to meet. */
export const conditions = (q: Query): Filter => [...(q.where ?? []), ...(q.within ?? [])]

export const isSpan = (m: Measure): m is SpanId => m in SPANS
export const isPercentile = (s: Stat): s is Percentile => /^p\d+$/.test(s)
/** p90 -> 0.9 */
export const partOf = (s: Percentile) => Number(s.slice(1)) / 100
export const isShare = (m: Measure): m is ShareId => m !== 'items' && !isSpan(m)

export function run(items: Items, q: Query): number {
  const all = conditions(q)
  const mask = all.length ? select(items, all) : undefined
  if (q.measure === 'items') {
    if (q.stat === 'value') return worth(items, mask, q.within?.length ? select(items, q.within) : undefined)
    if (!mask) return items.n
    let n = 0
    for (let i = 0; i < mask.length; i++) n += mask[i]
    return n
  }
  if (isSpan(q.measure)) {
    const s = span(items, q.measure, mask)
    if (isPercentile(q.stat)) return quantile(s.sorted, partOf(q.stat))
    return q.stat === 'mean' || q.stat === 'sd' ? s[q.stat] : q.stat === 'count' || q.stat === 'base' ? s.n : s.median
  }
  if (q.stat === 'value') return rate(valueShare(items, q.measure, mask))
  const s = share(items, q.measure, mask)
  return q.stat === 'share' ? rate(s) : q.stat === 'base' ? s.base : s.hit
}

/** How much of the whole order value, or of the one within a part of the company, these items make up. */
function worth(items: Items, mask?: Uint8Array, within?: Uint8Array): number {
  const { value } = items
  if (!value) throw new Error('Values are not loaded')
  let all = 0
  let own = 0
  for (let i = 0; i < items.n; i++) {
    if (!within || within[i]) all += value[i]
    if (!mask || mask[i]) own += value[i]
  }
  return all ? own / all : 0
}

/** The items a number counts, for the table of raw rows. */
export function rowsOf(items: Items, q: Query): Uint8Array {
  const mask = select(items, conditions(q))
  if (!isShare(q.measure)) return mask
  const { base, hit } = property(items, q.measure)
  const use = q.stat === 'base' ? base : hit
  for (let i = 0; i < items.n; i++) mask[i] &= use[i]
  return mask
}

export type Part = 'times' | 'paths' | 'values' | 'steps'
/** Which files must have arrived before a query can run. */
export function partsFor(q: Query): Set<Part> {
  const out = new Set<Part>(needs(conditions(q)))
  if (isSpan(q.measure)) out.add('times')
  else if (q.measure === 'blocked' || q.measure.startsWith('step:')) out.add('paths')
  if (q.stat === 'value') out.add('values')
  return out
}
