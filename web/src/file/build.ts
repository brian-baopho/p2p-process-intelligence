// Turns the dropped tables into `Items`: reads each one the way its kind needs, puts everything
// in order, and says which checks the files can support and what is missing for the others.

import { addClasses, type Check, type Items } from '../data/items.ts'
import { assemble, dimension, type Assembled } from './assemble.ts'
import { postingOf } from './codes.ts'
import { FileError, type Built, type Note } from './contract.ts'
import type { Part } from './detect.ts'
import { Draft, UNDATED } from './draft.ts'
import { readChangeLog, readHistory } from './history.ts'
import { addsItems, readList, readPayments } from './list.ts'
import { readLog } from './log.ts'
import { hint } from './names.ts'
import { columnOf, severalCurrencies, textsOf } from './rows.ts'
import type { Role } from './steps.ts'
import type { DateOrder } from './values.ts'

/** `order` says how to read 03/04 in columns whose own dates do not tell. */
export function build(parts: Part[], order: DateOrder, files: number): Built {
  const [main, ...others] = parts
  if (main.map.order === undefined) throw new FileError('noItems', main.table.name)
  const d = new Draft(parts.reduce((n, { table, map }) => n + (map.item === undefined ? 1 : table.columns[map.item].size), 1))
  d.mixed = severalCurrencies(parts)
  let bad = 0
  // Tables that can add items come first, so that the others find them.
  for (const part of [main, ...others.sort((a, b) => +addsItems(b) - +addsItems(a))]) {
    if (part.kind === 'log') bad += readLog(d, part, order)
    else if (part.kind === 'history') bad += readHistory(d, part, order)
    else if (part.kind === 'changes') readChangeLog(d, part, order)
    else if (part.link) readPayments(d, part, main, order)
    else bad += readList(d, part, order, part === main)
  }
  for (const finish of d.later) finish()
  if (!d.events) throw new FileError(d.n ? 'noDates' : 'noItems', main.table.name)

  // Without an invoice date the day it was entered stands in: it can only be later.
  const dated = new Set<number>()
  for (let e = 0; e < d.events; e++) if (d.time[e] !== UNDATED) dated.add(d.step[e])
  const hasBill = d.steps.some((s, k) => (s.role === 'bill' || s.role === 'created') && dated.has(k))
  const out = assemble(d, flowReader(d), !hasBill)
  const { items, kept } = out
  if (!items.n) throw new FileError('noItems', main.table.name)

  items.title = main.table.name
  for (const m of ['vendor', 'area', 'type'] as const) {
    const fact = d.facts[m]
    items.dims[m] = dimension(Uint32Array.from(kept, (i) => fact.of[i] ?? 0), fact.names.texts)
  }
  if (d.value.length) items.value = Float64Array.from(kept, (i) => d.value[i] ?? 0)
  addClasses(items)
  nameItems(items, d, kept)

  const own = parts.filter((p) => p === main || p.more)
  const rows = own.reduce((n, p) => n + p.table.rows, 0)
  items.checks = checksOf(out, d)
  const notes = missing(out, d, parts, hasBill)
  if (bad) notes.push({ code: 'badRows', n: bad, total: rows })
  if (out.odd) notes.push({ code: 'oddDates', n: out.odd, total: out.odd + items.n })
  if (own.some((p) => p.table.cut)) notes.push({ code: 'sampled', n: rows })
  if (files > 1) notes.push({ code: 'joined', n: parts.length, total: files })
  return { items, notes, rows, understood: understood(parts, out) }
}

/** Finds the matching rule of an item. Without one, only an item that got goods can have been paid before them. */
function flowReader({ facts: { flow }, showsRule }: Draft): (item: number, received: boolean) => string {
  return (i, received) => flow.names.texts[flow.of[i] ?? 0] || (received && !showsRule ? '3-way' : '')
}

/** Keeps order and item number as in the source; numbers stay numbers, which takes less room. */
function nameItems(items: Items, d: Draft, kept: Uint32Array): void {
  const steps = items.steps!
  const place = new Uint32Array(d.orders.texts.length)
  const orders: string[] = []
  kept.forEach((i, k) => {
    const o = d.order[i]
    if (!place[o]) place[o] = orders.push(d.orders.texts[o])
    steps.order[k] = place[o] - 1
  })
  steps.orders = orders.every((t) => /^[1-9]\d{0,14}$/.test(t)) ? Float64Array.from(orders, Number) : orders
  const numbers = d.numbers.texts
  const small = numbers.slice(1).every((t) => /^\d{1,5}$/.test(t) && +t < 65_536) && !kept.some((i) => !d.no[i])
  steps.no = small ? Uint16Array.from(kept, (i) => +numbers[d.no[i]]) : Array.from(kept, (i) => numbers[d.no[i]])
}

function checksOf({ known, sides }: Assembled, d: Draft): Check[] {
  const can: Record<Check, boolean> = {
    changed: d.showsChanges,
    early: known.order > 0 && known.bill > 0,
    duties: sides.some(([a, b]) => a && b),
    prepaid: known.goods > 0 && known.paid > 0,
  }
  return (Object.keys(can) as Check[]).filter((c) => can[c])
}

/** Notes what the files do not say, which checks that costs, and which SAP table would have it. */
function missing(out: Assembled, d: Draft, parts: Part[], hasBill: boolean): Note[] {
  const { known, items } = out
  const [main] = parts
  const history = main.kind === 'history'
  const sap = history || main.table.columns.some((c) => /^(ebeln|einkaufsbeleg|einkbeleg|purchasing document)$/i.test(c.name))
  const notes: Note[] = []
  const add = (missing: boolean, note: Note, table: string) => {
    if (missing) notes.push(sap ? { ...note, table } : note)
  }
  const late = items.n - known.order
  add(!known.order, { code: 'noOrderDate', checks: ['early'] }, 'EKKO')
  add(known.order > 0 && late > 0, { code: 'noOrderDate', n: late, total: items.n, checks: ['early'] }, 'EKKO')
  add(!known.goods, { code: 'noGoods', checks: ['prepaid'] }, 'EKBE')
  add(!hasBill, { code: 'noInvoiceDate', checks: ['early'], ...(known.booked ? { detail: 'booked' } : {}) }, 'EKBE')
  // A down payment is only a part of the payments.
  const cleared = d.steps.some((s, k) => s.role === 'paid' && s.name !== 'Down Payment' && usedStep(d, k))
  add(!known.paid || !cleared, { code: 'noPayment', checks: ['prepaid'] }, 'BSAK')
  add(!out.sides.some(([a, b]) => a && b), { code: 'noUsers', checks: ['duties'] }, 'EKKO')
  // Returns and cancellations in the history, or a deletion flag, do not show a new price or quantity.
  const all = parts.some((p) => p.kind === 'log' || p.kind === 'changes' || (p.map.changes !== undefined && hint(columnOf(p, 'changes')!.name, 'changes').strength !== 2))
  add(!d.showsChanges || !all, { code: 'noChanges', checks: ['changed'] }, 'CDPOS')
  add(items.dims.vendor.names.join() === '', { code: 'noVendor' }, 'EKKO')
  add(items.dims.area.names.join() === '', { code: 'noArea' }, 'EKPO')
  return notes
}

const usedStep = (d: Draft, step: number) => d.step.subarray(0, d.events).includes(step)

/** Lists the columns, and in a log the steps, behind each milestone, for "this is how your file was read". */
function understood(parts: Part[], out: Assembled): Built['understood'] {
  const list: Built['understood'] = []
  const add = (field: string, from: string | undefined) => {
    if (from && !list.some((x) => x.field === field)) list.push({ field, from })
  }
  for (const part of parts) {
    const name = (m: Parameters<typeof columnOf>[1]) => columnOf(part, m)?.name
    for (const m of ['order', 'item', 'vendor', 'area', 'flow', 'type', 'value'] as const) add(m, name(m))
    if (part.kind === 'log') {
      const used = new Set(out.items.paths!.activities.map((a) => a.name))
      const steps = (test: (s: Assembled['steps'][number]) => boolean) =>
        out.steps.filter((s) => used.has(s.name) && test(s)).map((s) => s.name).join(', ')
      const roles: [string, Role][] = [['ordered', 'order'], ['goods', 'goods'], ['bill', 'bill'], ['booked', 'booked'], ['paid', 'paid']]
      for (const [field, role] of roles) add(field, steps((s) => s.role === role))
      add('changes', steps((s) => s.changes))
      add('user', name('user'))
      continue
    }
    if (part.kind === 'changes') {
      add('changes', name('changed'))
      continue
    }
    if (part.kind === 'history') {
      const category = columnOf(part, 'category')
      const texts = category ? textsOf(category, 400) : []
      const rows = (what: string) => (category ? `${category.name} ${texts.filter((t) => postingOf(t, texts) === what).join(', ')}` : name('movement'))
      if (out.known.goods) add('goods', rows('goods'))
      if (out.known.bill) add('bill', name('document'))
      if (out.known.booked) add('booked', name('posted') ?? name('entered'))
      add('changes', name('movement') ?? name('sign'))
    }
    for (const m of ['ordered', 'goods', 'bill', 'booked', 'paid', 'changes', 'orderedBy', 'approvedBy', 'receivedBy', 'bookedBy', 'paidBy', 'user'] as const) add(m, name(m))
  }
  return list
}
