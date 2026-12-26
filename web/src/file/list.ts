// Reads lists with one row per order item and a day in each column, and further lists that add days,
// names or people to the items of another file.

import { postingOf } from './codes.ts'
import type { Part } from './detect.ts'
import { bare, Names, UNDATED, type Draft, type Who } from './draft.ts'
import { amountOf, columnOf, days, describe, itemOf, itemsOf, readChanges, textsOf, timeOf, whoOf } from './rows.ts'
import { CATALOG, CHANGED, NAMES } from './steps.ts'
import type { Column } from './table.ts'
import { DAY_MS, type DateOrder } from './values.ts'

/** Each milestone has a day and a person. */
const MILESTONES = [
  ['ordered', 'orderedBy', NAMES.order],
  ['', 'approvedBy', NAMES.approve],
  ['goods', 'receivedBy', NAMES.goods],
  ['bill', '', NAMES.bill],
  ['booked', 'bookedBy', NAMES.booked],
  ['paid', 'paidBy', NAMES.paid],
] as const

/** A list of all order items also has those that nothing has happened to yet; a list of payments adds none. */
export const addsItems = ({ map, more }: Part) =>
  more || (map.item !== undefined && (['goods', 'bill', 'booked', 'paid'] as const).every((m) => map[m] === undefined))

/** Returns how many rows were left out because they name no order or no day. */
export function readList(d: Draft, part: Part, order: DateOrder, main: boolean): number {
  const { map } = part
  const steps = MILESTONES.flatMap(([day, by, name]) => {
    const time = day ? timeOf(part, day, order) : undefined
    const who = by && map[by] !== undefined ? whoOf(d, part, by) : undefined
    return time || who ? [{ id: d.stepId(CATALOG.get(name)!), time, who, first: day === 'ordered' }] : []
  })
  const changed = readChanges(d, part, order, d.stepId(CHANGED))
  const note = describe(d, part)
  const amount = amountOf(d, part)
  const own = main || addsItems(part) ? itemOf(d, part) : null
  const others = own ? null : itemsOf(d, part)
  let bad = 0
  for (let row = 0; row < part.table.rows; row++) {
    const i = own ? own(row) : -1
    let dates = 0
    for (const item of others ? others(row) : i < 0 ? [] : [i]) {
      for (const { id, time, who, first } of steps) {
        const by = who ? who(row) : 0
        const t = time ? time(row) : UNDATED
        if (t === t && (time || by)) d.add(item, id, t, by)
        if (!time || t !== t) continue
        dates++
        if (first && !(d.ordered[item] <= t)) d.ordered[item] = t
      }
      changed?.(row, item)
      note(row, item)
      const v = amount ? amount(row) : NaN
      if (v === v) d.value[item] ??= v
    }
    if (!dates) bad++
  }
  return main || part.more ? bad : 0
}

/**
 * Reads payments that name the invoice, not the order, by its document number or the vendor's own one.
 * Two vendors may use the same number, so the day on the invoice has to be the same too.
 */
export function readPayments(d: Draft, part: Part, main: Part, order: DateOrder): void {
  const paid = timeOf(part, 'paid', order)
  if (!part.link || !paid) return
  const [mine, theirs] = [main.table.columns[part.link.main], part.table.columns[part.link.own]]
  const names = new Names(bare)
  const [own, other] = [names.all(mine), names.known(theirs)]
  const dayIn = (column: Column | undefined) => {
    const t = column && days(column, order)
    return (row: number) => (t ? Math.floor(t[column.codes[row]] / DAY_MS) || 0 : 0)
  }
  const ownDay = dayIn(columnOf(main, 'document') ?? columnOf(main, 'bill'))
  const otherDay = dayIn(part.link.day === undefined ? undefined : part.table.columns[part.link.day])

  /** Finds the first payment of each invoice number, on this day and (as day 0) on any. */
  const first = new Map<number, [number, Who]>()
  const key = (number: number, day: number) => number * 1e6 + day
  const who = whoOf(d, part, 'paidBy')
  for (let row = 0; row < part.table.rows; row++) {
    const [k, t] = [other[theirs.codes[row]], paid(row)]
    if (!k || t !== t) continue
    for (const at of [key(k, 0), key(k, otherDay(row))]) {
      const known = first.get(at)
      if (!known || t < known[0]) first.set(at, [t, who(row)])
    }
  }

  const category = columnOf(main, 'category')
  const texts = category ? textsOf(category, 400) : []
  const invoice = category?.numbers((s) => +(postingOf(s, texts) === 'invoice'))
  const rows: number[] = []
  let sameDay = 0
  for (let row = 0; row < main.table.rows; row++) {
    const k = own[mine.codes[row]]
    if (!k || (invoice && !invoice[category!.codes[row]]) || !first.has(key(k, 0))) continue
    rows.push(row)
    if (first.has(key(k, ownDay(row)))) sameDay++
  }
  // If the days hardly ever agree, the two files mean different days by it.
  const strict = sameDay * 2 > rows.length
  const item = itemOf(d, main)
  const id = d.stepId(CATALOG.get(NAMES.paid)!)
  const last: number[] = []
  for (const row of rows) {
    const payment = first.get(key(own[mine.codes[row]], strict ? ownDay(row) : 0))
    const i = payment ? item(row) : -1
    if (i < 0 || last[i] === payment![0]) continue
    d.add(i, id, (last[i] = payment![0]), payment![1])
  }
}
