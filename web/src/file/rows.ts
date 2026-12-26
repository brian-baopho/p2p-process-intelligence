// Reads one row of a table: which item it is about, when, who, how much. Everything that
// can be worked out per different text is worked out once, before the rows are walked through.

import { flowName } from './codes.ts'
import { FileError } from './contract.ts'
import type { Part } from './detect.ts'
import { UNDATED, type Draft, type Who } from './draft.ts'
import { hint, plain, type Meaning } from './names.ts'
import type { Column } from './table.ts'
import { amountsOf, DAY_MS, datesOf, dayOrder, isTick, saysYes, userKind, type DateOrder } from './values.ts'

type PerRow = (row: number) => number

export const columnOf = (part: Part, m: Meaning): Column | undefined =>
  part.map[m] === undefined ? undefined : part.table.columns[part.map[m]]

/** Returns the different texts of a column, or the first of them. */
export function textsOf(column: Column, most = 20_000): string[] {
  return column.used().slice(0, most).map((k) => column.text(k))
}

const CLOCK = /^(\d{1,2}):?(\d\d)(?::?(\d\d)(?:[.,]\d+)?)?\s*([ap]m)?$/i

/** Returns the time of day in milliseconds, or 0 when it cannot be read. */
function clock(text: string): number {
  const c = CLOCK.exec(/^\d{5}$/.test(text) ? `0${text}` : text)
  if (!c) return 0
  const h = c[4] ? (+c[1] % 12) + (/p/i.test(c[4]) ? 12 : 0) : +c[1]
  return ((h * 60 + +c[2]) * 60 + +(c[3] ?? 0)) * 1000
}

/** Reads one date per different text. A column's own dates decide how 03/04 is read, else `order` does. */
export function days(column: Column, order: DateOrder): Float64Array {
  const own = dayOrder(textsOf(column))
  return datesOf(column, own === 'dmy' || own === 'mdy' ? own : order)
}

/** Returns the time a row gives for this meaning, or NaN. The time of day may be in the clock column. */
export function timeOf(part: Part, m: Meaning, order: DateOrder, withClock = false): PerRow | undefined {
  const column = columnOf(part, m)
  if (!column) return undefined
  const t = days(column, order)
  const { codes } = column
  const own = withClock ? columnOf(part, 'clock') : undefined
  if (!own || t.some((x) => x % DAY_MS)) return (row) => t[codes[row]]
  const ms = own.numbers(clock)
  return (row) => t[codes[row]] + (ms[own.codes[row]] || 0)
}

export function whoOf(d: Draft, part: Part, m: Meaning): (row: number) => Who {
  const column = columnOf(part, m)
  if (!column) return () => 0
  const who = d.people.all(column).map((id) => {
    const kind = userKind(d.people.texts[id])
    return kind === 'person' ? id + 1 : kind === 'batch' ? 1 : 0
  })
  return (row) => who[column.codes[row]]
}

/** Returns the item of a row and creates it when it is new, or -1 when the row does not name its order. */
export function itemOf(d: Draft, part: Part): PerRow {
  const order = columnOf(part, 'order')
  if (!order) throw new FileError('noItems', part.table.name)
  const no = columnOf(part, 'item')
  const [orders, numbers] = [d.orders.all(order), no ? d.numbers.all(no) : null]
  let last = -1
  let item = -1
  return (row) => {
    // Rows of one item mostly follow each other.
    const key = order.codes[row] * (no?.size ?? 1) + (no?.codes[row] ?? 0)
    if (key !== last) [last, item] = [key, d.itemOf(orders[order.codes[row]], numbers ? numbers[no!.codes[row]] : 0)]
    return item
  }
}

/** Returns the known items of a row in a further table: one, or all of the order when it has no item number. */
export function itemsOf(d: Draft, part: Part): (row: number) => number[] {
  const order = columnOf(part, 'order')!
  const orders = d.orders.known(order)
  const no = columnOf(part, 'item')
  if (no) {
    const numbers = d.numbers.known(no)
    return (row) => {
      const i = d.itemOf(orders[order.codes[row]], numbers[no.codes[row]], false)
      return i < 0 ? [] : [i]
    }
  }
  const all = itemsByOrder(d)
  return (row) => all[orders[order.codes[row]]]
}

export function itemsByOrder(d: Draft): number[][] {
  const out: number[][] = d.orders.texts.map(() => [])
  for (let i = 0; i < d.n; i++) out[d.order[i]].push(i)
  return out
}

/** Notes vendor, area, type and matching rule of an item. */
export function describe(d: Draft, part: Part): (row: number, item: number) => void {
  const set: ((row: number, item: number) => void)[] = []
  for (const m of ['vendor', 'area', 'type'] as const) {
    const column = columnOf(part, m)
    if (!column) continue
    const fact = d.facts[m]
    const ids = fact.names.all(column)
    set.push((row, item) => fact.set(item, ids[column.codes[row]]))
  }
  const { flow } = d.facts
  const type = columnOf(part, 'type')
  if (type) {
    // Consigned goods are paid when they are used, whatever else is ticked. SAP's item category for them is 2 or K.
    const code = hint(type.name, 'type').rank === 0
    const consigned = type.numbers((s) => +(flowName(s) === 'Consignment' || (code && /^[2k]$/i.test(s))))
    const id = flow.names.id('Consignment')
    set.push((row, item) => {
      if (consigned[type.codes[row]] === 1) flow.set(item, id)
    })
  }
  const rule = columnOf(part, 'flow')
  if (rule) {
    d.showsRule = true
    const byInvoice = columnOf(part, 'byInvoice')
    if (textsOf(rule, 400).every(isTick)) {
      // SAP has its own ticks: goods are expected (WEPOS), the invoice is checked against them (WEBRE).
      const needed = rule.numbers((s) => +saysYes(s))
      const after = byInvoice?.numbers((s) => +saysYes(s))
      const [two, three, before, behind] = ['2-way', '3-way', '3-way, invoice before GR', '3-way, invoice after GR'].map((s) => flow.names.id(s))
      set.push((row, item) => flow.set(item, needed[rule.codes[row]] !== 1 ? two : !after ? three : after[byInvoice!.codes[row]] === 1 ? behind : before))
    } else {
      const ids = Uint32Array.from({ length: rule.size }, (_, k) => flow.names.id(flowName(rule.text(k)) || rule.text(k)))
      set.push((row, item) => flow.set(item, ids[rule.codes[row]]))
    }
  }
  return (row, item) => {
    for (const f of set) f(row, item)
  }
}

/** Tells whether some column of the files lists more than one currency. */
export const severalCurrencies = (parts: Part[]) => parts.some((p) => (columnOf(p, 'currency')?.used().length ?? 0) > 1)
/** These names stand for amounts in the company's own currency, whatever the order was in. */
export const isLocal = (name: string) => /dmbtr|hausw|\bhw\b|local|\blc\b/.test(plain(name))

export function amountOf(d: Draft, part: Part): PerRow | undefined {
  const column = columnOf(part, 'value')
  if (!column || (d.mixed && !isLocal(column.name))) return undefined
  const v = amountsOf(column)
  return (row) => v[column.codes[row]]
}

/**
 * "Changed" can be a number, yes or no, or the day of the last change. SAP also fills that day when
 * an item is created, so only a later day than the order's counts.
 */
export function readChanges(d: Draft, part: Part, order: DateOrder, step: number): ((row: number, item: number) => void) | undefined {
  const column = columnOf(part, 'changes')
  if (!column) return undefined
  d.showsChanges = true
  const t = days(column, order)
  const isDay = t.filter((x) => x === x).length * 2 > column.used().length
  if (!isDay) {
    const yes = column.numbers((s) => +saysYes(s))
    return (row, item) => {
      if (yes[column.codes[row]] === 1) d.add(item, step, UNDATED, 0)
    }
  }
  // The order's day may come from another file, so this waits until all are read.
  const last: number[] = []
  const always = column.codes.every((code) => code > 0)
  d.later.push(() =>
    last.forEach((day, item) => {
      const ordered = d.ordered[item]
      if (ordered === undefined ? !always : Math.floor(day / DAY_MS) > Math.floor(ordered / DAY_MS)) d.add(item, step, day, 0)
    }),
  )
  return (row, item) => {
    const day = t[column.codes[row]]
    if (day === day && !(last[item] >= day)) last[item] = day
  }
}
