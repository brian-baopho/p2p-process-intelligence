// What kind of table is this, what does each column mean, and how do several files fit together?
// Names give a hint, the content decides (look.ts); what stays open is asked (ask.ts).

import { questionOfOrder, questionsAbout } from './ask.ts'
import { postingOf } from './codes.ts'
import { FIELDS, FileError, type Field, type FileKind, type Inspection } from './contract.ts'
import { DATES, fits, isDay, looksOf, overlap, samplesOf, share, steady, type Look } from './look.ts'
import { hint, MEANINGS, type Hint, type Meaning } from './names.ts'
import { isLocal, severalCurrencies } from './rows.ts'
import { understand } from './steps.ts'
import type { Column, Table } from './table.ts'

/** Each meaning has a column number. */
export type Where = Partial<Record<Meaning, number>>

/** A part is one table of the dropped files, with the meaning of its own columns. */
export interface Part {
  table: Table
  /** The kind 'changes' is for SAP change documents, which only ever add to another table. */
  kind: FileKind | 'changes'
  map: Where
  /** Its first column has this number in the list the visitor sees. */
  first: number
  /** The table holds further rows of the same kind, e.g. the next year, and not more about the same items. */
  more?: boolean
  /** Payments can name the invoice, not the order. These are the columns with its number in both tables, and its day. */
  link?: { main: number; own: number; day?: number }
}

interface Candidate extends Hint {
  m: Meaning
  l: Look
}

export interface Found {
  kind: FileKind
  map: Where
  list: Candidate[]
  /** These meanings were found with little or no help from the names; the visitor has to confirm them. */
  guessed: Meaning[]
  /** The number says how sure it is that the table is of this kind; 0 means it is not. */
  sure: number
}

function candidates(looks: Look[], meanings: Meaning[]): Candidate[] {
  return meanings.flatMap((m) => looks.map((l): Candidate => ({ m, l, ...hint(l.name, m) }))).filter((x) => x.strength && fits(x.m, x.l))
}

const better = (a: Hint, b: Hint) => b.strength - a.strength || a.rank - b.rank

/** Gives each meaning its best column; no column gets two. */
function assign(list: Candidate[]): Where {
  const map: Where = {}
  const used = new Set<number>()
  for (const { m, l } of [...list].sort((a, b) => better(a, b) || a.l.c - b.l.c)) {
    if (map[m] !== undefined || used.has(l.c)) continue
    map[m] = l.c
    used.add(l.c)
  }
  return map
}

/** Finds columns that look like order numbers: short texts with a long number that are not the same all the time. */
function idsAmong(table: Table, looks: Look[], map: Where, repeated: number): Look[] {
  const used = Object.values(map)
  const number = (s: string) => /\d{3}/.test(s) && /^\S+( \S+)?$/.test(s)
  const ids = looks.filter((l) => !used.includes(l.c) && fits('order', l) && !isDay(l) && l.filled > table.rows * 0.9 && share(l.texts, number) > 0.8)
  const often = (l: Look) => table.rows / l.column.used().length
  return ids.filter((l) => often(l) >= repeated && often(l) < Math.max(20, table.rows * 0.2))
}

function takeId(found: Found, ids: Look[]): void {
  if (found.map.order !== undefined || !ids.length) return
  found.map.order = ids[0].c
  found.guessed.push('order')
  found.list.push(...ids.map((l): Candidate => ({ m: 'order', l, strength: 0, rank: l.c })))
}

/** These fields belong to the order, so they are the same on every row of it. */
const OF_ORDER: Meaning[] = ['ordered', 'orderedBy', 'approvedBy']
const OF_POSTING: Meaning[] = ['document', 'posted', 'entered', 'user']

function asHistory(table: Table, looks: Look[]): Found {
  let list = candidates(looks, MEANINGS.history)
  let map = assign(list)
  if (map.order !== undefined) {
    // SAP calls the day of the order and the day on the invoice "Belegdatum", and both the buyer
    // and the clerk "Angelegt von". The order's own values never change within an order.
    const key = table.columns[map.order]
    list = list.flatMap((x) => {
      const order = OF_ORDER.includes(x.m)
      if (!order && !OF_POSTING.includes(x.m)) return [x]
      const same = steady(table, key, x.l.column)
      if (order) return same < 0.9 ? [] : [x]
      return [same > 0.98 ? { ...x, strength: x.strength - 1.5 } : x]
    })
    map = assign(list)
  }
  if (map.category === undefined) {
    // Codes such as 1 and 2 or E and Q say it without a name.
    const coded = (l: Look) => l.texts.every((s) => /^\w$/.test(s)) && ['goods', 'invoice'].every((p) => l.texts.some((s) => postingOf(s, l.texts) === p))
    const l = looks.find((x) => x.texts.length && !Object.values(map).includes(x.c) && coded(x))
    if (l) map.category = l.c
  }
  const found: Found = { kind: 'history', map, list, guessed: [], sure: 0 }
  if (map.category === undefined && map.movement === undefined) return found
  takeId(found, idsAmong(table, looks, map, 1.2))
  const day = map.posted ?? map.document ?? map.entered
  if (map.order !== undefined) found.sure = found.guessed.length || day === undefined ? 1 : 3
  return found
}

const rolesIn = (l: Look) => new Set(l.texts.map((s) => understand(s).role).filter(Boolean)).size

function asLog(table: Table, looks: Look[]): Found {
  const list = candidates(looks, MEANINGS.log)
  const map = assign(list)
  const found: Found = { kind: 'log', map, list, guessed: [], sure: 0 }
  const free = () => looks.filter((l) => !Object.values(map).includes(l.c))
  let strong = map.activity === undefined ? 0 : hint(table.columns[map.activity].name, 'activity').strength
  // "Status" or "Vorgang" may be the step of a log, but only if it names the steps of a purchase.
  if (map.activity !== undefined && strong < 3 && rolesIn(looks[map.activity]) < 2) delete map.activity
  if (map.activity === undefined) {
    const l = free().filter((x) => fits('activity', x)).sort((a, b) => rolesIn(b) - rolesIn(a))[0]
    if (!l || rolesIn(l) < 3) return found
    map.activity = l.c
    strong = 1
  }
  if (map.time === undefined) {
    const days = free().filter(isDay).sort((a, b) => b.column.size - a.column.size)
    if (!days.length) return found
    map.time = days[0].c
    if (days.length > 1) {
      found.guessed.push('time')
      list.push(...days.map((l): Candidate => ({ m: 'time', l, strength: 0, rank: l.c })))
    }
  }
  if (map.case === undefined) takeId(found, idsAmong(table, looks, map, 1.2))
  chooseId(table, map)
  if (map.order === undefined) return found
  const each = table.rows / pairsOf(table, map).size
  found.sure = each > 1.2 ? (strong > 2 ? 2.5 : 1.5) : strong > 2 ? 0.5 : 0
  return found
}

/** Numbers the different pairs of order and item number from 1. */
function pairsOf(table: Table, map: Where): Map<number, number> {
  const order = table.columns[map.order!]
  const item = map.item === undefined ? null : table.columns[map.item]
  const pairs = new Map<number, number>()
  for (let row = 0; row < table.rows; row++) {
    const pair = order.codes[row] * (item?.size ?? 1) + (item?.codes[row] ?? 0)
    if (!pairs.has(pair)) pairs.set(pair, pairs.size + 1)
  }
  return pairs
}

/** Order and item number name an item better than a case id, if both split the rows the same way. */
function chooseId(table: Table, map: Where): void {
  if (map.case === undefined) return
  if (map.order !== undefined) {
    const id = table.columns[map.case]
    const order = table.columns[map.order]
    const item = map.item === undefined ? null : table.columns[map.item]
    const pairs = pairsOf(table, map)
    const pairOf = new Uint32Array(id.size)
    let same = true
    for (let row = 0; row < table.rows && same; row++) {
      const p = pairs.get(order.codes[row] * (item?.size ?? 1) + (item?.codes[row] ?? 0))!
      if (!pairOf[id.codes[row]]) pairOf[id.codes[row]] = p
      else if (pairOf[id.codes[row]] !== p) same = false
    }
    if (same && pairs.size === pairOf.reduce((n, p) => n + (p ? 1 : 0), 0)) return
  }
  map.order = map.case
  delete map.item
}

function asList(table: Table, looks: Look[]): Found {
  let list = candidates(looks, MEANINGS.items)
  let map = assign(list)
  const vague = list.find((x) => x.m === 'ordered' && x.l.c === map.ordered && x.strength > 1 && x.strength < 2)
  if (vague && map.bill === undefined) {
    // "Belegdatum" is the order's day in a list of orders and the invoice's in a list of invoices.
    // If it differs within an order it is not the order's; if it does not, invoices leave it open.
    if (map.order !== undefined && steady(table, table.columns[map.order], vague.l.column) < 0.9) list = list.filter((x) => x !== vague)
    else if (map.booked !== undefined || map.paid !== undefined) list = list.map((x) => (x.l === vague.l ? { ...x, strength: x.strength / 2 } : x))
    map = assign(list)
  }
  if (map.order === undefined && map.case !== undefined) map.order = map.case
  delete map.case

  const found: Found = { kind: 'items', map, list, guessed: [], sure: 0 }
  takeId(found, idsAmong(table, looks, map, 0))
  if (map.order === undefined) return found
  const dates = DATES.filter((d) => map[d] !== undefined).length
  found.sure = found.guessed.length ? 0.1 : dates > 1 ? 2 : 0.1 + dates * 0.2 + (map.item === undefined ? 0 : 0.3)
  return found
}

const KINDS: Record<FileKind, (table: Table, looks: Look[]) => Found> = { history: asHistory, log: asLog, items: asList }

/** A further table can add these to the main one, which already has its own steps. */
const ABOUT: Meaning[] = ['vendor', 'area', 'type', 'flow', 'byInvoice', 'value', 'currency']
const ADDED: Record<FileKind, Meaning[]> = {
  log: ABOUT,
  history: ['ordered', 'paid', ...ABOUT, 'changes', 'orderedBy', 'approvedBy', 'paidBy'],
  items: [...DATES, ...ABOUT, 'changes', 'orderedBy', 'approvedBy', 'receivedBy', 'bookedBy', 'paidBy'],
}

interface Seen {
  table: Table
  looks: Look[]
  found: Found[]
}

const as = (x: Seen, kind: FileKind) => x.found.find((f) => f.kind === kind)!

/** Returns what a further table can add to the main one, or null when nothing connects them. */
function joinable(x: Seen, main: Part, mainLooks: Look[]): Omit<Part, 'table' | 'first'> | null {
  const { table, looks } = x
  const orders = main.table.columns[main.map.order!]
  const common = (c: number | undefined) => (c === undefined ? 0 : overlap(table.columns[c], orders))

  // In SAP change documents the key of the changed row holds client, order and item number.
  const change = assign(candidates(looks, ['key', 'object', 'changed', 'user', 'time', 'clock', 'activity']))
  if (change.changed !== undefined && (change.key !== undefined || common(change.object) > 0.05)) return { kind: 'changes', map: change }

  const kind = main.kind as FileKind
  const same = as(x, kind)
  if (same.sure > 1 && (kind !== 'items' || common(same.map.order) < 0.5)) return { kind, map: same.map, more: true }

  const { list, map } = as(x, 'items')
  const has = (m: Meaning) => (main.map[m] === undefined ? undefined : hint(mainLooks[main.map[m]].name, m))
  const added = assign(
    list.filter((c) => {
      const own = has(c.m)
      return ADDED[kind].includes(c.m) && c.strength > 1 && (!own || (ABOUT.includes(c.m) && better(c, own) < 0))
    }),
  )
  if (!Object.keys(added).length) return null
  if (common(map.order) > 0.05 && looks[map.order!].filled > table.rows / 2) {
    const item = map.item === undefined || main.map.item === undefined ? {} : { item: map.item }
    return { kind: 'items', map: { ...added, order: map.order, ...item } }
  }

  // A list of payments often has no order number, but it names the invoice.
  if (added.paid === undefined) return null
  const link = assign(candidates(looks, ['reference', 'voucher', 'document']))
  const own = assign(candidates(mainLooks, ['reference', 'voucher']))
  const match = (m: 'reference' | 'voucher') =>
    own[m] === undefined || link[m] === undefined ? 0 : overlap(table.columns[link[m]], main.table.columns[own[m]])
  const by = match('reference') >= match('voucher') ? 'reference' : 'voucher'
  if (match(by) < 0.1) return null
  return { kind: 'items', map: { paid: added.paid, paidBy: added.paidBy }, link: { main: own[by]!, own: link[by]!, day: link.document } }
}

export interface Detected {
  parts: Part[]
  inspection: Inspection
}

/** Finds the main table and what the others add to it. `kind` is the visitor's own choice. */
export function detect(tables: Table[], name: string, kind?: FileKind): Detected {
  const all = tables.map((table): Seen => {
    const looks = looksOf(table)
    const found = Object.values(KINDS).map((read) => read(table, looks))
    return { table, looks, found: found.sort((a, b) => b.sure - a.sure) }
  })
  const best = (x: Seen) => (kind ? as(x, kind) : x.found[0])
  const [main, ...others] = all.sort((a, b) => best(b).sure - best(a).sure || b.table.rows - a.table.rows)
  if (!main) throw new FileError('noTable', name)
  if (!all.some((x) => x.looks.some((l) => isDay(l)))) throw new FileError('noDates', main.table.name)
  const own = best(main)
  if (own.map.order === undefined) throw new FileError('noItems', main.table.name)
  const questions = questionsAbout(main.table, main.looks, own)

  const parts: Part[] = [{ table: main.table, kind: own.kind, map: own.map, first: 0 }]
  const columns = main.table.columns.map((c) => ({ name: c.name, samples: samplesOf(c) }))
  for (const x of others) {
    const part = joinable(x, parts[0], main.looks)
    if (!part) continue
    parts.push({ table: x.table, ...part, first: columns.length })
    columns.push(...x.table.columns.map((c: Column) => ({ name: `${c.name} (${x.table.name})`, samples: samplesOf(c) })))
  }

  // Two tables may know the same thing, e.g. a purchasing group and a material group: the better name
  // wins. Only amounts in the company's own currency can be added up when the orders have several.
  const mixed = severalCurrencies(parts)
  const map: Inspection['map'] = {}
  for (const f of FIELDS) {
    const strength = (p: Part) => hint(p.table.columns[p.map[f]!].name, f)
    const having = parts.filter((p) => p.map[f] !== undefined && !p.more && (p === parts[0] || p.kind === 'items'))
    if (f !== 'order' && f !== 'item') {
      const local = (p: Part) => +(f === 'value' && mixed && isLocal(p.table.columns[p.map[f]!].name))
      having.sort((a, b) => local(b) - local(a) || better(strength(a), strength(b)))
      for (const p of having.slice(1)) delete p.map[f]
    }
    if (having[0]) map[f] = having[0].first + having[0].map[f]!
  }
  if (!parts.some((p) => hasDay(p))) throw new FileError('noDates', main.table.name)

  // A question about a column that another file has replaced is not needed any more. What there is
  // no room to ask about is left out if it is only a guess.
  const asking = [...questionOfOrder(parts), ...questions.filter((q) => q.about === 'order' || parts[0].map[q.about as Field] !== undefined)]
  for (const { about } of asking.slice(3)) {
    if (!own.guessed.includes(about as Meaning)) continue
    delete map[about as Field]
    delete parts[0].map[about as Field]
  }
  return {
    parts,
    inspection: {
      name,
      kind: own.kind,
      rows: parts.reduce((n, p) => n + (p === parts[0] || p.more ? p.table.rows : 0), 0),
      columns,
      map,
      questions: asking.slice(0, 3),
    },
  }
}

const hasDay = ({ map }: Part) => [...DATES, 'time', 'posted', 'document', 'entered'].some((m) => map[m as Meaning] !== undefined)
