// Reads SAP's purchase order history (EKBE, also ME80FN and goods movement lists): one row per posting,
// told apart by VGABE or BEWTP and, for the direction, by movement type and debit/credit sign.

import { postingOf, RECEIVED, signOf, TAKEN_BACK } from './codes.ts'
import { FileError } from './contract.ts'
import type { Part } from './detect.ts'
import { UNDATED, type Draft } from './draft.ts'
import { amountOf, columnOf, describe, itemOf, itemsByOrder, readChanges, textsOf, timeOf, whoOf } from './rows.ts'
import { CATALOG, CHANGED, CREDITED, DOWN, NAMES } from './steps.ts'
import type { DateOrder } from './values.ts'

/** Returns how many rows were left out because they name no order or no day. */
export function readHistory(d: Draft, part: Part, order: DateOrder): number {
  const category = columnOf(part, 'category')
  const movement = columnOf(part, 'movement')
  const sign = columnOf(part, 'sign')
  const texts = category ? textsOf(category, 400) : []
  const postings = category && Array.from({ length: category.size }, (_, k) => postingOf(category.text(k), texts) ?? 'other')
  const moves = movement?.numbers((s) => (TAKEN_BACK.has(s) ? -1 : RECEIVED.has(s) ? 1 : 0))
  const signs = sign?.numbers(signOf)
  if (moves || signs) d.showsChanges = true

  const id = (name: string) => d.stepId(CATALOG.get(name)!)
  const [ordered, approved, goods, back, service] = [NAMES.order, NAMES.approve, NAMES.goods, 'Cancel Goods Receipt', NAMES.service].map(id)
  const [bill, booked, more, less, paid] = [NAMES.bill, NAMES.booked, 'Record Subsequent Invoice', 'Cancel Subsequent Invoice', NAMES.paid].map(id)
  const [credited, down] = [CREDITED, DOWN].map((s) => d.stepId(s))

  const paper = timeOf(part, 'document', order)
  const days = [timeOf(part, 'posted', order), timeOf(part, 'entered', order), paper].filter((t) => t !== undefined)
  if (!days.length) throw new FileError('noDates', part.table.name)
  const posted = (row: number) => days.reduce((t, day) => (t === t ? t : day(row)), NaN)
  const orderDay = timeOf(part, 'ordered', order)
  const payDay = timeOf(part, 'paid', order)
  const [who, orderedBy, approvedBy, paidBy] = (['user', 'orderedBy', 'approvedBy', 'paidBy'] as const).map((m) => whoOf(d, part, m))
  const item = itemOf(d, part)
  const changed = readChanges(d, part, order, d.stepId(CHANGED))
  const note = describe(d, part)
  const amount = amountOf(d, part)

  const invoiced: number[] = []
  const first: number[] = []
  const varies: boolean[] = []
  /** Order and payment stand on every row of an item but happened once. */
  const seen: boolean[] = []
  const lastPaid: number[] = []
  let bad = 0
  for (let row = 0; row < part.table.rows; row++) {
    const t = posted(row)
    const i = t === t ? item(row) : -1
    if (i < 0) {
      bad++
      continue
    }
    const move = moves ? moves[movement!.codes[row]] || 0 : 0
    const what = postings ? postings[category!.codes[row]] : move ? 'goods' : 'other'
    const v = amount ? amount(row) : NaN
    const credit = signs ? signs[sign!.codes[row]] === -1 : v < 0
    const by = who(row)
    if (what === 'goods' || what === 'service' || what === 'return') {
      d.add(i, what === 'return' || move < 0 || (credit && !move) ? back : what === 'goods' ? goods : service, t, by)
    } else if (what === 'invoice') {
      if (credit) d.add(i, credited, t, by)
      else {
        const day = paper ? paper(row) : NaN
        if (day === day) d.add(i, bill, day, 0)
        d.add(i, booked, t, by)
      }
      if (v === v) invoiced[i] = (invoiced[i] ?? 0) + (credit ? -Math.abs(v) : v)
    } else if (what === 'subsequent') d.add(i, credit ? less : more, t, by)
    else if ((what === 'down' || what === 'payment') && !credit) d.add(i, what === 'down' ? down : paid, t, by)

    const start = orderDay ? orderDay(row) : NaN
    if (start === start && d.ordered[i] === undefined) d.add(i, ordered, (d.ordered[i] = start), orderedBy(row))
    if (!seen[i]) {
      seen[i] = true
      if (!orderDay && orderedBy(row)) d.add(i, ordered, UNDATED, orderedBy(row))
      if (approvedBy(row)) d.add(i, approved, UNDATED, approvedBy(row))
    }
    const end = payDay ? payDay(row) : NaN
    if (end === end && lastPaid[i] !== end) d.add(i, paid, (lastPaid[i] = end), paidBy(row))
    changed?.(row, i)
    note(row, i)
    if (v !== v) continue
    if (first[i] === undefined) first[i] = v
    else if (first[i] !== v) varies[i] = true
  }
  // The same amount on all rows of an item is the order's value, otherwise each posting's own.
  const own = varies.reduce((n, x) => n + +x, 0) < first.length * 0.02
  ;(own ? first : invoiced).forEach((v, i) => (d.value[i] ??= v))
  return bad
}

/** The public log has a name for these fields of EKKO and EKPO; the others are just "changed". */
const FIELD_STEPS: Record<string, string> = {
  NETPR: 'Change Price',
  PEINH: 'Change Price',
  MENGE: 'Change Quantity',
  KTMNG: 'Change Quantity',
  LOEKZ: 'Delete Purchase Order Item',
  ELIKZ: 'Change Delivery Indicator',
  LGORT: 'Change Storage Location',
  WAERS: 'Change Currency',
  LIFNR: 'Change Vendor',
  ZTERM: 'Change payment term',
  EREKZ: 'Change Final Invoice Indicator',
  ABSKZ: 'Change Rejection Indicator',
}
/** A new release status means that somebody approved the order. */
const RELEASE = /^(FRG\w+|PROCSTAT|STATU)$/

/** Reads SAP change documents (CDHDR, CDPOS): which field of which item was changed, when and by whom. */
export function readChangeLog(d: Draft, part: Part, order: DateOrder): void {
  const key = columnOf(part, 'key')
  const split = (key ?? columnOf(part, 'object'))!
  const field = columnOf(part, 'changed')!
  const code = columnOf(part, 'activity')
  const time = timeOf(part, 'time', order, true)
  const who = whoOf(d, part, 'user')
  d.showsChanges = true
  const steps = Array.from({ length: field.size }, (_, k) => {
    const name = field.text(k).toUpperCase()
    // KEY means that the whole row is new, so nothing was changed.
    if (!name || name === 'KEY') return -1
    return RELEASE.test(name) ? d.stepId(CATALOG.get(NAMES.approve)!) : d.stepId(CATALOG.get(FIELD_STEPS[name]) ?? CHANGED)
  })
  const approve = d.stepId(CATALOG.get(NAMES.approve)!)
  const releases = code?.numbers((s) => +/^ME(28|29N?|35|45|55)$/i.test(s))

  // The key holds client (3), order (10) and item (5) without a gap; an order head has no item.
  const all = itemsByOrder(d)
  const items = Array.from({ length: split.size }, (_, k): number[] => {
    const text = split.text(k).replace(/\s/g, '')
    const m = key ? /^\d{3}(\d{10})(\d{5})?/.exec(text) : [text, text]
    const o = m ? d.orders.find(m[1]) : 0
    if (!m || !m[2]) return all[o]
    const i = d.itemOf(o, d.numbers.find(m[2]), false)
    return i < 0 ? [] : [i]
  })
  for (let row = 0; row < part.table.rows; row++) {
    const step = steps[field.codes[row]]
    if (step < 0 || (step === approve && releases && !releases[code!.codes[row]])) continue
    const t = time ? time(row) : NaN
    for (const i of items[split.codes[row]]) d.add(i, step, t === t ? t : UNDATED, who(row))
  }
}
