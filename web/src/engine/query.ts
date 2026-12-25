// One number, described: what is counted, for which items, and how it is expressed. The same
// description gives the number itself, its definition in words, its SQL and the raw rows.

import type { Items } from '../data/items.ts'
import { property, rate, share, SPANS, span, valueShare, type ShareId, type SpanId } from './measure.ts'
import { needs, select, type Filter } from './select.ts'

export type Measure = 'items' | ShareId | SpanId
export type Stat = 'share' | 'count' | 'base' | 'value' | 'median' | 'mean' | 'p90'

export interface Query {
  measure: Measure
  stat: Stat
  where?: Filter
}

export const isSpan = (m: Measure): m is SpanId => m in SPANS
export const isShare = (m: Measure): m is ShareId => m !== 'items' && !isSpan(m)

export function run(items: Items, q: Query): number {
  const mask = q.where?.length ? select(items, q.where) : undefined
  if (q.measure === 'items') {
    if (!mask) return items.n
    let n = 0
    for (let i = 0; i < mask.length; i++) n += mask[i]
    return n
  }
  if (isSpan(q.measure)) {
    const s = span(items, q.measure, mask)
    return q.stat === 'p90' ? s.p90 : q.stat === 'mean' ? s.mean : q.stat === 'count' || q.stat === 'base' ? s.n : s.median
  }
  if (q.stat === 'value') return rate(valueShare(items, q.measure, mask))
  const s = share(items, q.measure, mask)
  return q.stat === 'share' ? rate(s) : q.stat === 'base' ? s.base : s.hit
}

/** The items a number counts, for the table of raw rows. */
export function rowsOf(items: Items, q: Query): Uint8Array {
  const mask = select(items, q.where ?? [])
  if (!isShare(q.measure)) return mask
  const { base, hit } = property(items, q.measure)
  const use = q.stat === 'base' ? base : hit
  for (let i = 0; i < items.n; i++) mask[i] &= use[i]
  return mask
}

export type Part = 'times' | 'paths' | 'values' | 'steps'
/** Which files must have arrived before a query can run. */
export function partsFor(q: Query): Set<Part> {
  const out = new Set<Part>(needs(q.where ?? []))
  if (isSpan(q.measure)) out.add('times')
  else if (q.measure === 'blocked' || q.measure.startsWith('step:')) out.add('paths')
  if (q.stat === 'value') out.add('values')
  return out
}
