// The dates of an item and the days between them.

import { NEVER, type Items, type Milestone } from '../data/items.ts'

export const DAY = 1440

/** Three flows need a goods receipt before payment: everything but framework orders and consignment. */
export const flowNeeds = (flow: string) => ({
  goods: flow.startsWith('3-way'),
  invoice: flow !== 'Consignment',
})

export function times(items: Items) {
  if (!items.times) throw new Error('Times are not loaded')
  return items.times
}

const cache = new WeakMap<Items, Map<string, unknown>>()
/** Works something out once per data set. */
export function remember<T>(items: Items, key: string, make: () => T): T {
  let of = cache.get(items)
  if (!of) cache.set(items, (of = new Map()))
  if (!of.has(key)) of.set(key, make())
  return of.get(key) as T
}

/** Per flow: does it need goods before payment, does it expect an invoice. */
export const flows = (items: Items) => remember(items, 'flows', () => items.dims.flow.names.map(flowNeeds))

/** Parts of the way an item goes, as [from, to]. */
export const SPANS = {
  order_paid: ['po', 'paid'],
  order_goods: ['po', 'goods'],
  goods_booked: ['goods', 'booked'],
  order_booked: ['po', 'booked'],
  booked_paid: ['booked', 'paid'],
  goods_paid: ['goods', 'paid'],
  bill_paid: ['bill', 'paid'],
  bill_order: ['bill', 'po'],
} as const satisfies Record<string, readonly [Milestone, Milestone]>
export type SpanId = keyof typeof SPANS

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
