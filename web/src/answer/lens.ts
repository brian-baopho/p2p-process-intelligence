// The part of the company a visitor looks at: what it is called, and how it changes when they tap
// something in a picture.

import { CHECKS, type Check, type DimensionId, type Items } from '../data/items.ts'
import { groups } from '../engine/measure.ts'
import { select, type Condition, type Filter } from '../engine/select.ts'
import { format, type Lang } from '../text/format.ts'
import { named } from '../text/names.ts'
import { say, stepWords, valueName, type Pair } from './words.ts'

/** Two conditions of the same kind replace each other: another area, another span of months. */
export const kindOfCondition = (c: Condition): string => ('by' in c ? c.by : 'step' in c ? `step ${c.step}` : Object.keys(c)[0])

const PROBLEM: Record<Check | 'any' | 'none', Pair> = {
  any: ['with a problem', 'mit Problem'],
  none: ['without a problem', 'ohne Problem'],
  changed: ['corrected', 'korrigiert'],
  duties: ['one person, two jobs', 'eine Person, zwei Aufgaben'],
  early: ['invoiced too early', 'Rechnung zu früh'],
  prepaid: ['paid too early', 'zu früh bezahlt'],
}
export const problemName = (id: Check | 'any' | 'none', lang: Lang) => say(PROBLEM[id], lang)

/** The four ways an invoice is checked, as short as a chip needs them. */
const FLOW: Record<string, Pair> = {
  '3-way, invoice before GR': ['Invoice may come first', 'Rechnung darf zuerst kommen'],
  '3-way, invoice after GR': ['Goods must come first', 'Ware muss zuerst kommen'],
  '2-way': ['No goods receipt', 'Ohne Wareneingang'],
  Consignment: ['Consignment', 'Konsignation'],
  // What a visitor's own file may say, or not say.
  '3-way': ['Three-way match', 'Drei-Wege-Abgleich'],
  '': ['Check not given', 'Prüfung ohne Angabe'],
}
export const flowName = (name: string, lang: Lang) => (Object.hasOwn(FLOW, name) ? say(FLOW[name], lang) : valueName('flow', name, lang))

/** "Mar to Apr 2018" */
export function monthsName([a, b]: [string, string], lang: Lang): string {
  const f = format[lang]
  const de = lang === 'de'
  if (a === b) return f.month(a)
  const same = a.slice(0, 4) === b.slice(0, 4)
  return `${f.monthShort(a)}${same ? '' : ` ${a.slice(0, 4)}`} ${de ? 'bis' : 'to'} ${f.monthShort(b)} ${b.slice(0, 4)}`
}

/** One condition as a chip: "Sales", "Mar to Apr 2018", "Price changed". */
export function chip(c: Condition, lang: Lang): string {
  const f = format[lang]
  const de = lang === 'de'
  if ('by' in c) {
    const names = c.is.map((x) => (c.by === 'flow' ? flowName(x, lang) : named(valueName(c.by, x, lang), lang)))
    const all = names.length > 2 ? `${names[0]} ${de ? `und ${names.length - 1} weitere` : `and ${names.length - 1} more`}` : f.list(names)
    return c.not ? `${de ? 'ohne' : 'not'} ${all}` : all
  }
  if ('ordered' in c) return monthsName(c.ordered, lang)
  if ('check' in c) return problemName(c.not ? 'none' : c.check, lang)
  if ('step' in c) return say(stepWords(c.step).event, lang)
  if ('path' in c) return c.path.length === 1 ? `${de ? 'Weg' : 'Path'} ${c.path[0]}` : `${f.int(c.path.length)} ${de ? 'Wege' : 'paths'}`
  return de ? 'Auswahl' : 'Selection'
}

/** Adds a condition, or takes it away when it is there already. */
export function toggled(lens: Filter, c: Condition): Filter {
  const same = JSON.stringify(c)
  if (lens.some((x) => JSON.stringify(x) === same)) return lens.filter((x) => JSON.stringify(x) !== same)
  return [...lens.filter((x) => kindOfCondition(x) !== kindOfCondition(c)), c]
}

/** Several conditions at once, such as a cell of the heatmap: all of them, or none when they are there already. */
export function lookedAt(lens: Filter, now: Filter): Filter {
  const has = (c: Condition) => lens.some((x) => JSON.stringify(x) === JSON.stringify(c))
  if (now.every(has)) return lens.filter((x) => !now.some((c) => JSON.stringify(x) === JSON.stringify(c)))
  return now.reduce((out, c) => (out.some((x) => JSON.stringify(x) === JSON.stringify(c)) ? out : toggled(out, c)), lens)
}

/** One more name of a list, or one less. */
export function toggledName(lens: Filter, by: DimensionId, name: string): Filter {
  const old = lens.find((c) => 'by' in c && c.by === by) as { by: DimensionId; is: string[] } | undefined
  const is = old ? (old.is.includes(name) ? old.is.filter((x) => x !== name) : [...old.is, name]) : [name]
  const rest = lens.filter((c) => c !== old)
  return is.length ? [...rest, { by, is }] : rest
}

export interface Facet {
  name: string
  n: number
}
/** How many items each group would leave, given everything else that is set. */
export function facet(items: Items, by: DimensionId | 'month', lens: Filter): Facet[] {
  const rest = lens.filter((c) => ('by' in c ? c.by !== by : !(by === 'month' && 'ordered' in c)))
  const mask = rest.length ? select(items, rest) : null
  const g = groups(items, by)
  const n = new Uint32Array(g.names.length)
  for (let i = 0; i < items.n; i++) if ((!mask || mask[i]) && g.of[i] >= 0) n[g.of[i]]++
  return g.names.map((name, k) => ({ name, n: n[k] }))
}
export function facetChecks(items: Items, lens: Filter): Record<Check | 'none', number> {
  const rest = lens.filter((c) => !('check' in c))
  const mask = rest.length ? select(items, rest) : null
  const out = { changed: 0, early: 0, duties: 0, prepaid: 0, none: 0 }
  for (let i = 0; i < items.n; i++) {
    if (mask && !mask[i]) continue
    const b = items.bits[i] & 15
    if (!b) out.none++
    else CHECKS.forEach((k, j) => (out[k] += (b >> j) & 1))
  }
  return out
}
