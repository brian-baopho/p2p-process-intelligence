// Decides what the visitor is asked: only what neither names nor content can tell and what would change
// the result. There are three questions at most, each with the best guess first.

import type { ColumnMap, Field, FileKind, Question } from './contract.ts'
import type { Found, Part } from './detect.ts'
import { DATES, difference, look, samplesOf, type Look } from './look.ts'
import { hint, MEANINGS, plain, type Meaning } from './names.ts'
import type { Column, Table } from './table.ts'
import { parseDate, type DateOrder } from './values.ts'

const IMPORTANT: Record<FileKind, Meaning[]> = {
  log: ['case', 'order', 'activity', 'time', 'user'],
  history: ['order', 'category', 'document', 'posted', 'ordered', 'user'],
  items: ['order', 'ordered', 'bill', 'goods', 'paid', 'booked'],
}

/** These days are agreed or planned, or belong to something else. */
const OTHER_DAY = /plan|soll|due|faellig|termin|ziel|basis|baseline|frist|gueltig|valid|laufzeit|birth|geburt|stat|wunsch|request|bestaetigt|confirm|aender|chang|modif|druck|print|export|stand/

const middle = (l: Look) => {
  const days = l.texts.map((s) => parseDate(s)).filter((t) => t === t)
  return days.reduce((sum, t) => sum + t, 0) / days.length
}

/** These numbers say when something usually happens between order (0) and payment (1). */
const USUAL: ColumnMap = { ordered: 0, goods: 0.4, bill: 0.5, booked: 0.6, paid: 1, document: 0, posted: 1 }

/**
 * Guesses which of the wanted days (the most important first) the unknown columns are. They are given in
 * the order of time: the earliest is the order's, the last one the payment's, unless a day that is
 * known says otherwise. Goods and invoice may come in any order.
 */
function guessDays(wanted: Field[], map: ColumnMap, looks: Look[], open: Look[]): ColumnMap {
  const known = (Object.keys(USUAL) as Field[]).filter((m) => map[m] !== undefined).map((m) => [USUAL[m]!, middle(looks[map[m]!])])
  const missing = wanted.filter((m) => map[m] === undefined).sort((a, b) => USUAL[a]! - USUAL[b]!)
  const when = open.map(middle)
  const doubt = (m: Field, c: number) => {
    const wrong = known.filter(([u, t]) => (u < USUAL[m]! - 0.3 && t > when[c]) || (u > USUAL[m]! + 0.3 && t < when[c]))
    return wrong.length * 10 + Math.abs(USUAL[m]! - (open.length > 1 ? c / (open.length - 1) : 0.5))
  }
  const loss = (m: Field) => wanted.length - wanted.indexOf(m)
  // Walks through both lists and leaves out whatever costs least.
  const best = (m: number, c: number): { cost: number; map: ColumnMap } => {
    if (m === missing.length || c === open.length) return { cost: missing.slice(m).reduce((sum, x) => sum + loss(x), 0), map: {} }
    const [take, drop, pass] = [best(m + 1, c + 1), best(m + 1, c), best(m, c + 1)]
    take.cost += doubt(missing[m], c)
    drop.cost += loss(missing[m])
    if (take.cost <= drop.cost && take.cost <= pass.cost) return { cost: take.cost, map: { ...take.map, [missing[m]]: open[c].c } }
    return drop.cost < pass.cost ? drop : pass
  }
  return best(0, 0).map
}

/**
 * Asks about one table. The best guess of each question is also put into its map, and `guessed`
 * then lists the ones that rest on little: without an answer they are not to be used.
 */
export function questionsAbout(table: Table, looks: Look[], { kind, map, list, guessed }: Found): Question[] {
  const used = new Set(Object.values(map))
  const option = (c: number) => ({ value: String(c), label: table.columns[c].name, samples: samplesOf(table.columns[c]) })
  const none = { value: '', label: '', samples: [] }
  const explained = (l: Look) => (Object.keys(MEANINGS) as FileKind[]).some((k) => MEANINGS[k].some((m) => hint(l.name, m).strength > 1))
  /** No name explains these columns with days; the earliest comes first. */
  const open = looks
    .filter((l) => !used.has(l.c) && l.days >= 0.5 && l.filled > table.rows * 0.02 && !OTHER_DAY.test(plain(l.name)) && !explained(l))
    .sort((a, b) => middle(a) - middle(b))

  // Unknown days only matter while the known ones do not allow a single comparison.
  const has = (...fields: Field[]) => fields.some((m) => map[m] !== undefined)
  const enough = kind === 'log' || (kind === 'history' ? has('posted', 'document', 'entered') : (has('ordered') && has('bill', 'booked')) || (has('goods') && has('paid')))
  const guess = enough ? {} : guessDays(kind === 'items' ? ['ordered', 'bill', 'goods', 'paid'] : ['posted', 'document'], map, looks, open.slice(0, 20))

  const out: Question[] = []
  for (const m of IMPORTANT[kind]) {
    const c = map[m]
    const about = (m === 'case' ? 'order' : m) as Field
    const first = guess[about]
    if (first !== undefined) {
      out.push({ about, options: [option(first), ...open.filter((l) => l.c !== first).map((l) => option(l.c)), none] })
      map[m] = first
      guessed.push(m)
      continue
    }
    if (c === undefined || (m === 'case' && map.order !== c)) continue
    const mine = list.filter((x) => x.m === m).sort((a, b) => b.strength - a.strength || a.rank - b.rank)
    if (guessed.includes(m)) {
      out.push({ about, options: [c, ...mine.map((x) => x.l.c).filter((o) => o !== c && !used.has(o))].map(option).concat(none) })
      continue
    }
    const best = mine.find((x) => x.l.c === c)
    if (!best) continue // Its content alone tells it, e.g. VGABE by its codes.
    const day = ['time', 'posted', 'document', ...DATES].includes(m)
    const real = mine.filter((x) => !used.has(x.l.c) && x.strength === best.strength && x.rank === best.rank && difference(table, best.l.column, x.l.column, day) > 0.02)
    if (real.length) out.push({ about, options: [c, ...real.map((x) => x.l.c)].map(option).concat(best.strength < 2 ? none : []) })
    else if (best.strength <= 1) {
      out.push({ about, options: [option(c), ...open.map((l) => option(l.c)), none] })
      guessed.push(m)
    }
  }
  return out
}

const DAY_FIELDS: Meaning[] = [...DATES, 'time', 'posted', 'document', 'entered']

/** Returns the order of day and month that the file's own dates prove, otherwise null. */
export function orderOf(parts: Part[]): { proven: DateOrder | null; unsure: Column[] } {
  const unsure: Column[] = []
  let proven: DateOrder | null = null
  for (const { table, map } of parts) {
    for (const m of DAY_FIELDS) {
      if (map[m] === undefined) continue
      const { order, column } = look(table, map[m])
      if (order === 'either') unsure.push(column)
      else if (order) proven ??= order
    }
  }
  return { proven, unsure }
}

/** Is 03/04 March or April? This is asked when no date in the files tells. */
export function questionOfOrder(parts: Part[]): Question[] {
  const { proven, unsure } = orderOf(parts)
  if (proven || !unsure.length) return []
  // The part that takes more different values is more likely the day.
  const [a, b] = [new Set<string>(), new Set<string>()]
  const samples: string[] = []
  for (const column of unsure) {
    for (const k of column.used().slice(0, 2000)) {
      const text = column.text(k)
      const m = /^(\d{1,2})[/-](\d{1,2})[/-]/.exec(text)
      if (!m) continue
      a.add(m[1])
      b.add(m[2])
      if (+m[1] !== +m[2] && samples.length < 3 && !samples.includes(text)) samples.push(text)
    }
  }
  const orders: DateOrder[] = a.size >= b.size ? ['dmy', 'mdy'] : ['mdy', 'dmy']
  const iso = (o: DateOrder) => new Date(parseDate(samples[0], o)).toISOString().slice(0, 10)
  return [{ about: 'dateOrder', options: orders.map((o) => ({ value: o, label: iso(o), samples })) }]
}
