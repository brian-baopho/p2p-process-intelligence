// Turns filters into the words a person would use: "Packaging items ordered in March 2018",
// "im März 2018 bestellte Positionen in der Warengruppe Packaging".

import type { DimensionId } from '../data/items.ts'
import type { Condition, Filter } from '../engine/select.ts'
import { format, type Lang } from '../text/format.ts'
import { measureWords, RULES, say, SPAN_WORDS, stepWords, valueName, type Pair } from './words.ts'

const TYPE_ITEMS: Record<string, Pair> = {
  Standard: ['standard', 'vom Typ Normal'],
  Consignment: ['consignment', 'vom Typ Konsignation'],
  Service: ['service', 'vom Typ Dienstleistung'],
  'Third-party': ['third-party', 'vom Typ Strecke'],
  Subcontracting: ['subcontracting', 'vom Typ Lohnbearbeitung'],
  Limit: ['limit', 'vom Typ Limit'],
}
const DOCUMENT_ITEMS: Record<string, Pair> = {
  'Standard PO': ['standard order', 'aus Normalbestellungen'],
  'Framework order': ['framework order', 'aus Rahmenbestellungen'],
  'EC Purchase order': ['shopping cart', 'aus dem Einkaufswagen'],
}
const WITH: Record<string, Pair> = {
  any: ['with at least one problem', 'mit mindestens einem Problem'],
  changed: ['with rework', 'mit Nacharbeit'],
  early: ['invoiced before the order', 'mit Rechnung vor der Bestellung'],
  duties: ['with a segregation of duties conflict', 'mit fehlender Funktionstrennung'],
  prepaid: ['paid before the goods arrived', 'mit Zahlung vor Wareneingang'],
}
const WITHOUT: Record<string, Pair> = {
  any: ['without any problem', 'ohne Problem'],
  changed: ['without rework', 'ohne Nacharbeit'],
  early: ['not invoiced before the order', 'ohne Rechnung vor der Bestellung'],
  duties: ['without a segregation of duties conflict', 'ohne Verstoß gegen die Funktionstrennung'],
  prepaid: ['not paid before the goods arrived', 'ohne Zahlung vor Wareneingang'],
}

/** "in March 2018", "from March to June 2018" */
export function whenPhrase([a, b]: [string, string], lang: Lang): string {
  const f = format[lang]
  const de = lang === 'de'
  if (a === b) return `${de ? 'im' : 'in'} ${f.month(a)}`
  if (a.slice(0, 4) === b.slice(0, 4)) {
    if (a.endsWith('-01') && b.endsWith('-12')) return `${de ? 'im Jahr' : 'in'} ${a.slice(0, 4)}`
    const from = f.month(a).replace(` ${a.slice(0, 4)}`, '')
    return de ? `von ${from} bis ${f.month(b)}` : `from ${from} to ${f.month(b)}`
  }
  return de ? `von ${f.month(a)} bis ${f.month(b)}` : `from ${f.month(a)} to ${f.month(b)}`
}

/** "that waited 60 days or more for the goods" */
function tookPhrase(c: Extract<Condition, { took: unknown }>, lang: Lang): string {
  const de = lang === 'de'
  const [a, b] = c.days
  const long = !Number.isFinite(b) ? (de ? `${a} Tage oder länger` : `${a} days or more`) : a === 0 ? (de ? `weniger als ${b} Tage` : `less than ${b} days`) : de ? `${a} bis ${b} Tage` : `${a} to ${b} days`
  if (c.took === 'order_goods') return de ? `mit Lieferzeit: ${long}` : `that waited ${long} for the goods`
  return de ? `mit Dauer ${say(SPAN_WORDS[c.took].from, lang)}: ${long}` : `that took ${long} ${say(SPAN_WORDS[c.took].from, lang)}`
}

const listOf = (by: DimensionId, names: string[], lang: Lang) => format[lang].list(names.map((n) => valueName(by, n, lang)))

interface Parts {
  before: string[]
  after: string[]
}

function part(c: Condition, lang: Lang, dative: boolean, out: Parts): void {
  const de = lang === 'de'
  const one = 'is' in c && c.is.length === 1 && !c.not
  if ('by' in c) {
    const names = listOf(c.by, c.is, lang)
    if (c.by === 'vendor') {
      if (c.not) out.after.push(de ? `ohne ${names}` : `not from ${names}`)
      else out.after.push(de ? `von ${names}` : `from ${names}`)
    } else if (c.by === 'area' || c.by === 'subarea') {
      const blank = c.is.length === 1 && c.is[0] === ''
      if (blank) out.after.push(de ? (c.not ? 'mit Warengruppe' : 'ohne Warengruppe') : c.not ? 'with a spend area' : 'without a spend area')
      else if (!de && one) out.before.push(names)
      else if (!de) out.after.push(c.not ? `outside ${names}` : `in ${names}`)
      else {
        const group = c.by === 'area' ? 'Warengruppe' : 'Untergruppe'
        const the = c.is.length === 1 ? `der ${group}` : `den ${group}n`
        out.after.push(c.not ? `außerhalb ${c.is.length === 1 ? `der ${group}` : `der ${group}n`} ${names}` : `in ${the} ${names}`)
      }
    } else if (c.by === 'type' || c.by === 'document') {
      const words = c.by === 'type' ? TYPE_ITEMS : DOCUMENT_ITEMS
      const w = words[c.is[0]]
      if (one && w) (de ? out.after : out.before).push(say(w, lang))
      else out.after.push(de ? `${c.not ? 'nicht ' : ''}vom Typ ${names}` : `${c.not ? 'other than' : 'of type'} ${names}`)
    } else out.after.push(de ? `${c.not ? 'ohne' : 'mit'} ${names}` : `${c.not ? 'without' : 'with'} ${names}`)
  } else if ('check' in c) out.after.push(say((c.not ? WITHOUT : WITH)[c.check], lang))
  else if ('rule' in c) out.after.push(de ? `mit dem Konflikt „${RULES[c.rule - 1].name[1]}“` : `with the conflict "${RULES[c.rule - 1].name[0].toLowerCase()}"`)
  else if ('paid' in c) out.before.unshift(de ? `${c.paid ? '' : 'un'}bezahlte${dative ? 'n' : ''}` : c.paid ? 'paid' : 'unpaid')
  else if ('step' in c) out.after.push(de ? `${c.not ? 'ohne' : 'mit'} ${stepWords(c.step).many[1]}` : `${c.not ? 'without' : 'with'} ${stepWords(c.step).one[0]}`)
  else if ('ordered' in c) {
    if (de) out.before.push(`${whenPhrase(c.ordered, lang)} bestellte${dative ? 'n' : ''}`)
    else out.after.push(`ordered ${whenPhrase(c.ordered, lang)}`)
  } else out.after.push(tookPhrase(c, lang))
}

/** The items of a filter as a noun phrase in the plural. German needs to know the case. */
export function itemsPhrase(where: Filter, lang: Lang, o: { dative?: boolean; noun?: string } = {}): string {
  const p: Parts = { before: [], after: [] }
  // Names first, then time, then what happened, whatever the order of the filter.
  const rank = (c: Condition) => ('by' in c ? (c.by === 'vendor' ? 1 : 0) : 'ordered' in c ? 2 : 3)
  for (const c of [...where].sort((a, b) => rank(a) - rank(b))) part(c, lang, !!o.dative, p)
  return [...p.before, o.noun ?? (lang === 'de' ? 'Positionen' : 'items'), ...joined(p.after, lang)].join(' ')
}
/** "with a price change", "with a quantity change" become "with a price change and a quantity change". */
function joined(after: string[], lang: Lang): string[] {
  const out: string[] = []
  for (const x of after) {
    const last = out[out.length - 1]
    const word = /^(?:with|without|mit|ohne) /.exec(x)?.[0]
    if (word && last?.startsWith(word)) out[out.length - 1] = `${last} ${lang === 'de' ? 'und' : 'and'} ${x.slice(word.length)}`
    else out.push(x)
  }
  return out
}

/** What the filter is about, as a name: "Packaging", "vendorID_0550", or the whole company. */
export function scopeName(where: Filter, lang: Lang): string {
  const de = lang === 'de'
  if (!where.length) return de ? 'das ganze Unternehmen' : 'the whole company'
  if (where.length === 1) {
    const c = where[0]
    if ('by' in c && !c.not && (c.by === 'vendor' || ((c.by === 'area' || c.by === 'subarea') && !c.is.includes('')))) return listOf(c.by, c.is, lang)
    if ('by' in c && !c.not && c.is.length === 1 && c.by === 'document' && DOCUMENT_ITEMS[c.is[0]]) {
      return { 'Standard PO': ['standard orders', 'Normalbestellungen'], 'Framework order': ['framework orders', 'Rahmenbestellungen'], 'EC Purchase order': ['shopping cart orders', 'Bestellungen aus dem Einkaufswagen'] }[c.is[0]]![de ? 1 : 0]
    }
  }
  return itemsPhrase(where, lang)
}

/** "in Packaging", "at vendorID_0550", "in the whole company": where something happens. */
export function inScope(where: Filter, lang: Lang): string {
  const de = lang === 'de'
  if (!where.length) return de ? 'im ganzen Unternehmen' : 'in the whole company'
  if (where.length === 1) {
    const c = where[0]
    if ('by' in c && !c.not) {
      const names = listOf(c.by, c.is, lang)
      if (c.by === 'vendor') return `${de ? 'bei' : 'at'} ${names}`
      if ((c.by === 'area' || c.by === 'subarea') && !c.is.includes('')) return `in ${names}`
    }
  }
  return de ? `bei ${itemsPhrase(where, lang, { dative: true })}` : `among ${itemsPhrase(where, lang)}`
}

/** Everything outside the filter, as the other side of a comparison. */
export function restName(where: Filter, lang: Lang): string {
  const de = lang === 'de'
  const c = where.length === 1 ? where[0] : null
  if (c && 'by' in c && !c.not) {
    if (c.by === 'vendor') return de ? 'alle anderen Lieferanten' : 'all other vendors'
    if (c.by === 'area') return de ? 'alle anderen Warengruppen' : 'all other spend areas'
  }
  return de ? 'alle übrigen Positionen' : 'all other items'
}

export const title = (m: Parameters<typeof measureWords>[0], lang: Lang) => say(measureWords(m).title, lang)
