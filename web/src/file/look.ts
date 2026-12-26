// Judges by its content what a column holds: days, amounts, codes, ids, names. Names of columns
// only give a hint (names.ts); a "Wareneingang" column with days is a day, one with X and blanks
// says that goods are expected.

import { flowName, postingOf, signOf } from './codes.ts'
import type { Field } from './contract.ts'
import { bare } from './draft.ts'
import type { Meaning } from './names.ts'
import { textsOf } from './rows.ts'
import { understand } from './steps.ts'
import type { Column, Table } from './table.ts'
import { DAY_MS, datesOf, dayOrder, isTick, parseDate, parseSerial, type DateOrder } from './values.ts'

export interface Look {
  c: number
  column: Column
  /** The column's name helps to find out what it means. */
  name: string
  /** These are up to 400 of its different values. */
  texts: string[]
  /** So many rows have a value. */
  filled: number
  /** These are the shares of the values that are days, and that are numbers. */
  days: number
  numbers: number
  /** All values are numbers, but such that they can be days as Excel or Unix counts them. */
  serial: boolean
  order: DateOrder | 'either' | null
}

export const share = (texts: string[], test: (s: string) => boolean) => (texts.length ? texts.filter(test).length / texts.length : 0)

const CLOCK = /^([01]?\d|2[0-3]):?[0-5]\d(:?[0-5]\d)?([.,]\d+)?( ?[ap]m)?$/i

export function look(table: Table, c: number): Look {
  const column = table.columns[c]
  const used = column.used()
  const step = Math.max(1, used.length / 400)
  const texts: string[] = []
  for (let k = 0; k < used.length; k += step) texts.push(column.text(used[Math.floor(k)]))
  let filled = 0
  for (const code of column.codes) if (code) filled++
  const days = share(texts, (s) => parseDate(s) === parseDate(s) || parseDate(s, 'mdy') === parseDate(s, 'mdy'))
  const order = days > 0.5 ? dayOrder(textsOf(column)) : null
  const numbers = share(texts, (s) => /^[-+]?[\d.,]+-?( ?([€$£]|EUR|USD|CHF|GBP))?$/.test(s) && /\d/.test(s))
  // Document numbers can look like seconds since 1970, but then all of them fall on the same few days.
  const times = numbers === 1 ? texts.map(parseSerial) : []
  const serial = times.length > 0 && times.every((t) => t === t) && (texts[0].length < 9 || Math.max(...times) - Math.min(...times) > 20 * DAY_MS)
  return { c, column, name: column.name, texts, filled, days, numbers, serial, order }
}

export function looksOf(table: Table): Look[] {
  const looks = table.columns.map((_, c) => look(table, c))
  const has = (name: RegExp) => looks.some((l) => name.test(l.name))
  // SAP has a field AEDAT in both tables: when an order was created (EKKO), when an item was last changed (EKPO).
  if (has(/^ebelp$/i) && !has(/^(bedat|bsart|lifnr|ekgrp|ekorg|ernam)$/i)) {
    for (const l of looks) if (/^aedat$/i.test(l.name)) l.name = 'EKPO-AEDAT'
  }
  return looks
}

export const isDay = (l: Look) => l.days >= 0.5 || l.serial

/** Tells whether the content can have this meaning. */
export function fits(m: Meaning, l: Look): boolean {
  const { texts } = l
  if (!texts.length) return false
  switch (m) {
    case 'time':
    case 'ordered':
    case 'goods':
    case 'bill':
    case 'booked':
    case 'paid':
    case 'posted':
    case 'document':
    case 'entered':
      return isDay(l)
    case 'clock':
      return share(texts, (s) => CLOCK.test(s)) > 0.9
    case 'category':
      // A log also has goods receipts and invoices, but it tells when the order was created too.
      return share(texts, (s) => postingOf(s, texts) !== undefined) > 0.7 && !texts.some((s) => understand(s).role === 'order')
    case 'movement':
      return share(texts, (s) => /^[\dA-Z]\d\d$/.test(s)) > 0.8
    case 'sign':
      return texts.every((s) => signOf(s) !== 0)
    case 'flow':
      return share(texts, (s) => flowName(s) !== '') > 0.4 || texts.every(isTick)
    case 'byInvoice':
      return texts.every(isTick)
    case 'value':
      return l.numbers > 0.9
    case 'currency':
      return share(texts, (s) => /^[A-Z]{3}$/.test(s)) > 0.8
    case 'activity':
      return l.days < 0.2 && l.numbers < 0.5 && l.column.size <= 3000 && share(texts, (s) => /\p{L}{2}/u.test(s)) > 0.7
    case 'order':
    case 'case':
    case 'object':
      return l.days < 0.5 && share(texts, (s) => /\d/.test(s) && !/\d[.,]\d\d$/.test(s)) > 0.8
    case 'item':
      return share(texts, (s) => /^\w{1,6}$/.test(s)) > 0.95 && l.days < 0.5
    case 'changes':
      return isDay(l) || l.numbers > 0.9 || l.column.size < 12
    case 'key':
      return share(texts, (s) => /\d{10}/.test(s)) > 0.5
    default:
      // These are names and numbers. Vendor 1200 is not noon, so only a colon makes it a time.
      return l.days < 0.5 && share(texts, (s) => /^\d{1,2}:\d\d/.test(s)) < 0.5
  }
}

/** Returns the share of the orders with several rows on which a column always says the same, or NaN without such orders. */
export function steady(table: Table, key: Column, column: Column): number {
  const seen = new Uint32Array(key.size)
  const state = new Uint8Array(key.size) // 1 means one row, 2 several equal rows, and 3 that they differ.
  for (let row = 0; row < table.rows; row++) {
    const k = key.codes[row]
    const v = column.codes[row]
    if (!k || !v) continue
    if (!state[k]) [state[k], seen[k]] = [1, v]
    else if (state[k] < 3) state[k] = seen[k] === v ? 2 : 3
  }
  let equal = 0
  let differ = 0
  for (const s of state) {
    if (s === 2) equal++
    else if (s === 3) differ++
  }
  return equal / (equal + differ)
}

/**
 * Returns the share of the rows on which two columns say something different. Days have to be the same; anything
 * else may have other words for the same thing, like a step in two languages or a name and a number.
 */
export function difference(table: Table, a: Column, b: Column, asDays: boolean): number {
  const read = (c: Column) => datesOf(c, 'dmy').map((t) => Math.floor(t / DAY_MS))
  const days = asDays ? [read(a), read(b)] : null
  const [there, back] = [new Uint32Array(a.size), new Uint32Array(b.size)]
  let both = 0
  let differ = 0
  for (let row = 0; row < table.rows; row++) {
    const [x, y] = [a.codes[row], b.codes[row]]
    if (!x || !y) continue
    both++
    if (!there[x]) there[x] = y
    if (!back[y]) back[y] = x
    if (days ? days[0][x] !== days[1][y] : there[x] !== y || back[y] !== x) differ++
  }
  return both ? differ / both : 1
}

/** Returns the share of the smaller column's values that occur in the other one. */
export function overlap(a: Column, b: Column): number {
  const [few, many] = a.size < b.size ? [a, b] : [b, a]
  const have = new Set<string>()
  for (let k = 1; k < many.size; k++) have.add(bare(many.text(k)))
  let hits = 0
  for (let k = 1; k < few.size; k++) if (have.has(bare(few.text(k)))) hits++
  return few.size > 1 ? hits / (few.size - 1) : 0
}

export function samplesOf(column: Column): string[] {
  const out: string[] = []
  for (let row = 0; row < column.codes.length && out.length < 3; row++) {
    const text = column.codes[row] ? column.text(column.codes[row]) : ''
    if (text && !out.includes(text)) out.push(text)
    if (row > 5000 && out.length) break
  }
  return out
}

/** These are the days of the process, in the order they usually happen. */
export const DATES: Field[] = ['ordered', 'goods', 'bill', 'booked', 'paid']
