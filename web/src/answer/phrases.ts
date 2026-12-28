// Turns filters into the words a person would use: "Packaging items ordered in March 2018",
// "Positionen in der Warengruppe Packaging aus Bestellungen vom März 2018".

import type { DimensionId } from '../data/items.ts'
import type { Measure } from '../engine/query.ts'
import { WEEKDAYS, type Condition, type Filter } from '../engine/select.ts'
import { format, type Lang } from '../text/format.ts'
import { r, type Rich } from '../text/rich.ts'
import { cap, measureWords, RULES, say, SPAN_WORDS, splitVerb, stepWords, valueName, withMany, withOne, type Pair } from './words.ts'

/** English puts the type before the items; German has one word for them, and one for "ohne …". */
const TYPE_ITEMS: Record<string, [string, string, string]> = {
  Standard: ['standard', 'Normalpositionen', 'Normalpositionen'],
  Consignment: ['consignment', 'Konsignationspositionen', 'Konsignation'],
  Service: ['service', 'Dienstleistungspositionen', 'Dienstleistungen'],
  'Third-party': ['third-party', 'Streckenpositionen', 'Streckengeschäfte'],
  Subcontracting: ['subcontracting', 'Lohnbearbeitungspositionen', 'Lohnbearbeitung'],
  Limit: ['limit', 'Limitpositionen', 'Limitpositionen'],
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

/** "vom März 2018", "von März bis Juni 2018": belongs to the word "Bestellungen". */
function ofWhen(months: [string, string]): string {
  const when = whenPhrase(months, 'de')
  return when.startsWith('im Jahr ') ? `aus dem Jahr ${when.slice(8)}` : when.replace(/^im /, 'vom ')
}

/** "that waited 60 days or more for the goods" */
function tookPhrase(c: Extract<Condition, { took: unknown }>, lang: Lang): string {
  const de = lang === 'de'
  const [a, b] = c.days
  if (de) {
    const long = !Number.isFinite(b) ? `mindestens ${a} Tagen` : a === 0 ? `weniger als ${b} Tagen` : `${a} bis ${b} Tagen`
    return c.took === 'order_goods' ? `mit ${long} Lieferzeit` : `mit ${long} ${say(SPAN_WORDS[c.took].from, lang)}`
  }
  const long = !Number.isFinite(b) ? `${a} days or more` : a === 0 ? `less than ${b} days` : `${a} to ${b} days`
  return c.took === 'order_goods' ? `that waited ${long} for the goods` : `that took ${long} ${say(SPAN_WORDS[c.took].from, lang)}`
}

/** "with more than one goods receipt", "mit mehr als einem Wareneingang" */
function timesPhrase(c: Extract<Condition, { step: string }>, lang: Lang): string {
  const de = lang === 'de'
  const n = c.times!
  const [en1, de1] = stepWords(c.step).one
  if (n === 2) return de ? `mit ${c.not ? 'höchstens' : 'mehr als'} ${withOne(de1)}` : `with ${c.not ? 'at most' : 'more than'} ${en1.replace(/^(?:an?|the) /, 'one ')}`
  const many = withMany(c.step, lang)
  return de ? `mit ${c.not ? 'weniger als' : 'mindestens'} ${format[lang].word(n)} ${many}` : `with ${c.not ? 'fewer than' : 'at least'} ${format[lang].word(n)} ${many}`
}

/** "ordered on a weekend", "aus Wochenendbestellungen" */
function dayPhrase({ weekday, not }: Extract<Condition, { weekday: unknown }>, lang: Lang): string {
  const de = lang === 'de'
  const days = WEEKDAYS.filter((d) => weekday.includes(d) !== !!not)
  if (days.join() === 'sat,sun') return de ? 'aus Wochenendbestellungen' : 'ordered on a weekend'
  if (days.join() === 'mon,tue,wed,thu,fri') return de ? 'aus Bestellungen von Montag bis Freitag' : 'ordered from Monday to Friday'
  const names = days.map((d) => valueName('weekday', d, lang))
  return de ? `aus ${format[lang].list(names.map((n) => `${n}s`))}bestellungen`.replace(/s(?=, | und )/g, 's-') : `ordered on a ${names.join(' or ')}`
}

const listOf = (by: DimensionId, names: string[], lang: Lang) => format[lang].list(names.map((n) => valueName(by, n, lang)))

interface Parts {
  before: string[]
  after: string[]
  noun?: string
}

function part(c: Condition, lang: Lang, dative: boolean, out: Parts): void {
  const de = lang === 'de'
  const one = 'is' in c && c.is.length === 1 && !c.not
  if ('by' in c) {
    const names = listOf(c.by, c.is, lang)
    if (c.by === 'vendor' || c.by === 'class') {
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
    } else if (c.by === 'type' && de && c.is.length === 1 && TYPE_ITEMS[c.is[0]]) {
      if (c.not) out.after.push(`ohne ${TYPE_ITEMS[c.is[0]][2]}`)
      else out.noun = TYPE_ITEMS[c.is[0]][1]
    } else if (c.by === 'type' || c.by === 'document') {
      const w = (c.by === 'type' ? TYPE_ITEMS : DOCUMENT_ITEMS)[c.is[0]]
      if (one && w) (de ? out.after : out.before).push(de ? w[1] : w[0])
      else out.after.push(de ? `${c.not ? 'nicht ' : ''}vom Typ ${names}` : `${c.not ? 'other than' : 'of type'} ${names}`)
    } else out.after.push(de ? `${c.not ? 'ohne' : 'mit'} ${names}` : `${c.not ? 'without' : 'with'} ${names}`)
  } else if ('check' in c) out.after.push(say((c.not ? WITHOUT : WITH)[c.check], lang))
  else if ('rule' in c) out.after.push(de ? `mit dem Konflikt „${RULES[c.rule - 1].name[1]}“` : `with the conflict "${RULES[c.rule - 1].name[0].toLowerCase()}"`)
  else if ('paid' in c) out.before.unshift(de ? `${c.paid ? '' : 'un'}bezahlte${dative ? 'n' : ''}` : c.paid ? 'paid' : 'unpaid')
  else if ('step' in c && (c.times ?? 1) > 1) out.after.push(timesPhrase(c, lang))
  else if ('step' in c) out.after.push(de ? (c.not ? `ohne ${stepWords(c.step).one[1].replace(/^eine?n? /, '')}` : `mit ${withOne(stepWords(c.step).one[1])}`) : `${c.not ? 'without' : 'with'} ${stepWords(c.step).one[0]}`)
  else if ('corrected' in c)
    out.after.push(
      c.corrected === 'before'
        ? de ? 'mit der ersten Korrektur vor dem Wareneingang' : 'with the first correction before the goods receipt'
        : de ? 'mit der ersten Korrektur nach dem Wareneingang' : 'with the first correction after the goods receipt',
    )
  else if ('path' in c) out.after.push(de ? `auf ${c.path.length === 1 ? 'Weg' : 'den Wegen'} ${format.de.list(c.path.map(String))}` : `on path${c.path.length === 1 ? '' : 's'} ${format.en.list(c.path.map(String))}`)
  else if ('ordered' in c) out.after.push(de ? `aus Bestellungen ${ofWhen(c.ordered)}` : `ordered ${whenPhrase(c.ordered, lang)}`)
  else if ('weekday' in c) out.after.push(dayPhrase(c, lang))
  else out.after.push(tookPhrase(c, lang))
}

/** The items of a filter as a noun phrase, in the plural unless there is just one. German needs to know the case. */
export function itemsPhrase(where: Filter, lang: Lang, o: { dative?: boolean; one?: boolean } = {}): string {
  const p: Parts = { before: [], after: [] }
  // Names first, then time, then what happened, whatever the order of the filter. German names the
  // vendor before the spend area: "Positionen von vendorID_0197 in der Warengruppe Packaging".
  const rank = (c: Condition) => ('by' in c ? (c.by === 'vendor' ? 1 : lang === 'de' && (c.by === 'area' || c.by === 'subarea') ? 2 : 0) : 'ordered' in c ? 3 : 4)
  for (const c of [...where].sort((a, b) => rank(a) - rank(b))) part(c, lang, !!o.dative, p)
  const noun = p.noun ?? (lang === 'de' ? 'Positionen' : 'items')
  return [...p.before, o.one ? noun.replace(/(?:en|s)$/, '') : noun, ...joined(p.after, lang)].join(' ')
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
    if ('ordered' in c) return de ? `Bestellungen ${ofWhen(c.ordered)}` : `orders placed ${whenPhrase(c.ordered, lang)}`
    if ('by' in c && !c.not && (c.by === 'vendor' || c.by === 'class' || ((c.by === 'area' || c.by === 'subarea') && !c.is.includes('')))) return listOf(c.by, c.is, lang)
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
  const when = where.find((c) => 'ordered' in c)
  if (when && 'ordered' in when) {
    if (where.length === 1) return de ? `bei Bestellungen ${ofWhen(when.ordered)}` : `among orders placed ${whenPhrase(when.ordered, lang)}`
    const rest = where.filter((c) => c !== when)
    // "in Packaging bei Bestellungen vom März 2018": two short steps instead of one long one.
    if (de && rest.length === 1 && 'by' in rest[0] && (rest[0].by === 'area' || rest[0].by === 'subarea') && !rest[0].not && !rest[0].is.includes('')) return `${inScope(rest, lang)} bei Bestellungen ${ofWhen(when.ordered)}`
  }
  if (where.length === 1) {
    const c = where[0]
    if ('by' in c && !c.not) {
      const names = listOf(c.by, c.is, lang)
      if (c.by === 'vendor' || c.by === 'class') return `${de ? 'bei' : 'at'} ${names}`
      if ((c.by === 'area' || c.by === 'subarea') && !c.is.includes('')) return `in ${names}`
      if (c.by === 'document' && c.is.length === 1 && DOCUMENT_ITEMS[c.is[0]]) return `${de ? 'bei' : 'among'} ${scopeName(where, lang)}`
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

/** "elsewhere", "on the other days", "for the others": against whom a rate is compared. */
export function elsewhere(where: Filter, lang: Lang): string {
  const de = lang === 'de'
  if (where.some((x) => 'weekday' in x)) return de ? 'an den übrigen Tagen' : 'on the other days'
  if (where.some((x) => 'ordered' in x)) return de ? 'in den übrigen Monaten' : 'in the other months'
  if (where.length && !where.some((x) => 'by' in x)) return de ? 'bei den übrigen' : 'for the others'
  return de ? 'sonst' : 'elsewhere'
}

/** A sentence starts with a capital letter, also when a number follows later. */
export const start = (text: Rich): Rich => (typeof text[0] === 'string' ? [cap(text[0]), ...text.slice(1)] : text)

const ONE: Record<string, string> = { were: 'was', are: 'is', mussten: 'musste', wurden: 'wurde', hatten: 'hatte', sind: 'ist', liefen: 'lief' }
/**
 * What happened to some items, as a sentence without its full stop: "43,185 items had to be
 * reworked". German puts the verb right after what comes first, and says some things "bei" the
 * items: "Bei 9.473 Positionen hat eine Person …". `lead` comes first: "In Packaging"; `also`
 * follows the verb: "Im Jahr 2018 mussten in Packaging 17.214 Positionen …".
 */
export function happened(m: Measure, who: Rich, lang: Lang, o: { lead?: string; also?: string; one?: boolean } = {}): Rich {
  const w = measureWords(m)
  const lead = o.lead?.trim() ?? ''
  const also = o.also?.trim() ? ` ${o.also.trim()}` : ''
  const [verb0, rest] = splitVerb(say(w.did, lang))
  const verb = o.one && !(lang === 'de' && w.at) ? (ONE[verb0] ?? verb0) : verb0
  const more = rest ? ` ${rest}` : ''
  if (lang !== 'de') return start(r`${lead ? `${lead}, ` : ''}${who}${also} ${verb}${more}`)
  const whom: Rich = w.at ? r`bei ${who}` : who
  return start(lead ? r`${lead} ${verb}${also} ${whom}${more}` : r`${whom} ${verb}${also}${more}`)
}

export const title = (m: Parameters<typeof measureWords>[0], lang: Lang) => say(measureWords(m).title, lang)
