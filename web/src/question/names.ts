// Finds what a question is about: vendors, spend areas, item types, months, single items. A
// found name is replaced by one neutral word, so the sentence around it can still be read.

import type { DimensionId, Items } from '../data/items.ts'
import { groups } from '../engine/measure.ts'
import type { Condition } from '../engine/select.ts'
import { ALIASES, rx } from './lexicon.ts'
import { normal } from './normal.ts'

export interface Name {
  cond: Condition
  /** Position in the text, to know what was said first. */
  at: number
}
export interface Named {
  /** The text with every name replaced by dots of the same length. */
  text: string
  names: Name[]
  /** A purchase order or one of its items, like 4508073932_00010. */
  item?: string
  /** A vendor number that is not in the data. */
  nobody?: string
}

const dots = (s: string) => '·'.repeat(s.length)

/** The names in the loaded data, longest first, so that "Packaging - Other" wins over "Packaging". */
const index = new WeakMap<Items, { by: DimensionId; name: string; find: string }[]>()
function namesIn(items: Items) {
  let list = index.get(items)
  if (!list) {
    list = []
    for (const by of ['area', 'vendor', 'type', 'document', 'company', 'subarea'] as const) {
      const dim = items.dims[by]
      if (!dim) continue
      for (const name of dim.names) {
        const find = normal(name).trim()
        // "Others" is a word before it is a name; the aliases know "area Others".
        // A lower level often repeats the name of the level above; the upper one is meant then.
        if (find.length < 3 || find === 'others' || (by === 'subarea' && (AMBIGUOUS.has(find) || list.some((x) => x.by === 'area' && x.find === find)))) continue
        list.push({ by, name, find })
      }
    }
    list.sort((a, b) => b.find.length - a.find.length)
    index.set(items, list)
  }
  return list
}
/** Names of sub areas that are everyday words in a question. */
const AMBIGUOUS = new Set(['customers', 'design', 'equipment', 'sea', 'legal', 'media', 'express', 'communications', 'spend area unidentified', 'technical services', 'raw material', 'taxation', 'public relations'])

// ---- Months

const MONTHS: string[] = [
  'january|jan|januar|jaenner|jaenners|januars',
  'february|feb|februar|feber',
  'march|maerz|maerzes',
  'april|apr',
  'may|mai',
  'june|jun|juni',
  'july|jul|juli',
  'august|aug',
  'september|sept|sep',
  'october|oct|oktober|okt',
  'november|nov',
  'december|dec|dezember|dez',
]
const MONTH = `(?:${MONTHS.join('|')})`
const YEAR = '(?: (20\\d\\d))?'
const monthOf = (w: string) => MONTHS.findIndex((x) => x.split('|').includes(w)) + 1

function calendar(items: Items) {
  if (!items.times) return null
  const g = groups(items, 'month')
  const size = new Array<number>(g.names.length).fill(0)
  for (let i = 0; i < items.n; i++) if (size[g.of[i]] !== undefined) size[g.of[i]]++
  const all = g.names.map((name, k) => ({ name, n: size[k] })).filter((x) => x.n > 0)
  if (!all.length) return null
  return { all, first: all[0]?.name, last: all[all.length - 1]?.name }
}

const two = (n: number) => String(n).padStart(2, '0')
const step = (m: string, by: number) => {
  const k = +m.slice(0, 4) * 12 + +m.slice(5) - 1 + by
  return `${Math.floor(k / 12)}-${two((k % 12) + 1)}`
}

type Calendar = NonNullable<ReturnType<typeof calendar>>
/** "March" without a year is the March with the most orders. */
function resolve(cal: Calendar, month: number, year?: string): string {
  if (year) return `${year}-${two(month)}`
  const same = cal.all.filter((x) => x.name.endsWith(`-${two(month)}`))
  return same.length ? same.reduce((a, b) => (b.n > a.n ? b : a)).name : `${cal.first.slice(0, 4)}-${two(month)}`
}

type Range = [string, string]
const QUARTER: [RegExp, number, number][] = [
  [rx(`(?:q1|(?:the )?(?:first|1st|erste[nsr]?|1) (?:quarter|quartals?))${YEAR}`), 1, 3],
  [rx(`(?:q2|(?:the )?(?:second|2nd|zweite[nsr]?|2) (?:quarter|quartals?))${YEAR}`), 4, 6],
  [rx(`(?:q3|(?:the )?(?:third|3rd|dritte[nsr]?|3) (?:quarter|quartals?))${YEAR}`), 7, 9],
  [rx(`(?:q4|(?:the )?(?:fourth|last|4th|vierte[nsr]?|letzte[nsr]?|4) (?:quarter|quartals?))${YEAR}`), 10, 12],
  [rx(`(?:h1|(?:the )?first (?:half|six months)(?: of(?: the)?(?: year)?)?|(?:der )?(?:erste[nsr]?|1) (?:halbjahr(?:es|s)?|jahreshaelfte|haelfte(?: des jahres)?))${YEAR}`), 1, 6],
  [rx(`(?:h2|(?:the )?(?:second|last|latter) (?:half|six months)(?: of(?: the)?(?: year)?)?|(?:der )?(?:zweite[nsr]?|letzte[nsr]?|2) (?:halbjahr(?:es|s)?|jahreshaelfte|haelfte(?: des jahres)?))${YEAR}`), 7, 12],
]
const IN = '(?:(?:in|im|during|of|from|vom|aus|ordered in|bestellt im|for|fuer) )?(?:the )?(?:month of )?'

function findMonths(cal: Calendar, text: string, add: (r: Range, at: number) => void): string {
  const cut = (re: RegExp, make: (m: RegExpMatchArray) => Range | null) => {
    text = text.replace(re, (...a) => {
      const groupsAt = a.findIndex((x, k) => k > 0 && typeof x === 'number')
      const m = a.slice(0, groupsAt) as unknown as RegExpMatchArray
      const range = make(m)
      if (!range) return m[0]
      add(range, a[groupsAt] as number)
      return ` ${dots(m[0].slice(1))}`
    })
  }
  cut(rx(`(?:from |between |von |vom |zwischen )(${MONTH})${YEAR} (?:to|until|till|through|and|bis|und)(?: zum| the)? (${MONTH})${YEAR}`), (m) => {
    const b = resolve(cal, monthOf(m[3]), m[4])
    const a = resolve(cal, monthOf(m[1]), m[2] ?? m[4])
    return a <= b ? [a, b] : [a, resolve(cal, monthOf(m[3]), String(+a.slice(0, 4) + 1))]
  })
  cut(rx(`(${MONTH})${YEAR} (?:to|until|till|through|bis)(?: zum)? (${MONTH})${YEAR}`), (m) => [resolve(cal, monthOf(m[1]), m[2] ?? m[4]), resolve(cal, monthOf(m[3]), m[4])])
  for (const [re, a, b] of QUARTER) cut(re, (m) => [resolve(cal, a, m[1]), resolve(cal, b, m[1])])
  cut(rx(`(?:since|from|starting|ab|seit) (${MONTH})${YEAR}`), (m) => [resolve(cal, monthOf(m[1]), m[2]), cal.last])
  cut(rx(`(?:after|nach) (${MONTH})${YEAR}`), (m) => [step(resolve(cal, monthOf(m[1]), m[2]), 1), cal.last])
  cut(rx(`(?:until|till|up to|bis|bis zum) (${MONTH})${YEAR}`), (m) => [cal.first, resolve(cal, monthOf(m[1]), m[2])])
  cut(rx(`(?:before|vor|vor dem) (${MONTH})${YEAR}`), (m) => [cal.first, step(resolve(cal, monthOf(m[1]), m[2]), -1)])
  // "may" is a month only where a month can stand.
  cut(rx(`${IN}(${MONTH.replace('may|', '')})${YEAR}`), (m) => {
    const x = resolve(cal, monthOf(m[1]), m[2])
    return [x, x]
  })
  cut(rx(`(?:in|during|of|and|vs|versus|,) (may)${YEAR}|may (20\\d\\d)`), (m) => {
    const x = resolve(cal, 5, m[2] ?? m[3])
    return [x, x]
  })
  cut(rx(`(20\\d\\d) (0[1-9]|1[0-2])`), (m) => [`${m[1]}-${m[2]}`, `${m[1]}-${m[2]}`])
  cut(rx(`(0?[1-9]|1[0-2]) (20\\d\\d)`), (m) => [`${m[2]}-${two(+m[1])}`, `${m[2]}-${two(+m[1])}`])
  // A year that covers nearly everything is no filter; a year with few orders is.
  text = text.replace(rx('(?:in |im jahr |im jahre |during |of |for |von |fuer )?(?:the year )?(20\\d\\d)'), (whole: string, year: string, at: number) => {
    const months = cal.all.filter((x) => x.name.startsWith(year))
    if (!months.length) return whole
    const n = months.reduce((s, x) => s + x.n, 0)
    const total = cal.all.reduce((s, x) => s + x.n, 0)
    if (n < total * 0.9) add([months[0].name, months[months.length - 1].name], at)
    return ` ${dots(whole.slice(1))}`
  })
  return text
}

// ---- What did or did not happen to an item

const REQUISITION = '(?:(?:purchase )?requisitions?|banf(?:s|en)?|bestellanforderung(?:en)?|bedarfsanforderung(?:en)?)'
type Made = (m: string[]) => Condition | null
const STATES: [Condition | Made, RegExp][] = [
  [{ step: 'Create Purchase Requisition Item', not: true }, rx(`(?:without|no|ohne|keine?n?)(?: an?| any| a purchase| eine?| vorherige)? ${REQUISITION}`)],
  [{ step: 'Create Purchase Requisition Item' }, rx(`(?:with|mit|have|had|having|has|from|via|through|haben|hatten?|hat|aus|ueber)(?: an?| the| any| a purchase| einer?| der| vorheriger?| vorherige)? ${REQUISITION}(?: (?:haben|hatten?|hat|gab|vorlag|vorliegt|dahinter|behind (?:them|it)))?`)],
  [{ step: 'Record Goods Receipt', not: true }, rx('(?:never|not) (?:arrived|delivered|received|turned up|showed up|came)|(?:no|without(?: an?| any)?|missing|zero) (?:goods receipts?|gr|deliver(?:y|ies))|nothing(?: ever)? (?:arrived|came|was delivered)|(?:nie|niemals|nicht|nichts)(?: [a-z]+){0,2} (?:angekommen|geliefert|eingetroffen|angeliefert|gekommen)|(?:ohne|keine?n?) (?:wareneingang|we|lieferung)')],
]
// ---- More than once: "several goods receipts", "delivered in parts", "at least three invoices"

/** Fewer than twenty: "vendors with more than 500 invoices" is about something else. */
const OFTEN = '(?:(more than|mehr als|over|ueber) (one|a single|eine?n?m?r?|1?\\d|two|three|four|five|zwei|drei|vier|fuenf)|(at least|mindestens|min) (1?\\d|two|three|four|five|zwei|drei|vier|fuenf)|(1?\\d|two|three|zwei|drei) (?:or more|oder mehr)|several|multiple|mehrere[nr]?)'
/** "Several invoices before the order" is one of the four problems. */
const PLAIN = '(?! (?:before|vor|bevor|after|nach|without|ohne|cancel\\w*|storn\\w*|per|pro|je|a|im|in) )'
const REPEATED: [string, string][] = [
  ['Record Goods Receipt', '(?:goods receipts?|receipts?|gr|(?:partial )?deliver(?:y|ies)|shipments?|wareneing(?:ang|aenge|aengen)|(?:teil|an)?lieferung(?:en)?)'],
  ['Record Invoice Receipt', '(?:invoices?|bills?|(?:eingangs|teil)?rechnung(?:en)?)'],
  ['Clear Invoice', '(?:(?:partial )?payments?|(?:teil)?zahlung(?:en)?)'],
]
const PARTS = '(?:(?:several|multiple|two|three|many) )?(?:parts|batches|instal?ments|shipments)|(?:mehreren |zwei |drei )?(?:teilen|teillieferungen|raten|etappen)'
const TWICE = '(?:more than once|several times|multiple times|twice|mehrfach|mehrmals|zweimal|oefter als einmal)'
for (const [step, what] of REPEATED) {
  STATES.push([
    (m) => {
      const n = m[2] ? numberOf(m[2]) + 1 : m[4] ? numberOf(m[4]) : m[5] ? numberOf(m[5]) : 2
      return n > 1 ? { step, times: n } : { step }
    },
    rx(`${OFTEN} ${what}${PLAIN}`),
  ])
}
STATES.push(
  [{ step: 'Record Goods Receipt', times: 2 }, rx(`(?:in (?:${PARTS})|${TWICE}|partially|teilweise)(?: \\w+)? (?:delivered|received|geliefert|angeliefert)|(?:delivered|received|arrived|came|come|geliefert|angeliefert|gekommen|kamen|kommen)(?: \\w+)? (?:in (?:${PARTS})|${TWICE})|(?:partial|split|part) deliver(?:y|ies)|teillieferung(?:en)?|teilgeliefert\\w*`)],
  [{ step: 'Clear Invoice', times: 2 }, rx(`(?:paid|settled|bezahlt|gezahlt|beglichen)(?: \\w+)? (?:in (?:${PARTS})|${TWICE})|(?:in (?:${PARTS})|${TWICE})(?: \\w+)? (?:paid|settled|bezahlt|gezahlt|beglichen)|(?:partial|split|part) payments?|(?:teil|raten)zahlung(?:en)?`)],
  [{ step: 'Record Invoice Receipt', times: 2 }, rx(`(?:invoiced|billed|berechnet|abgerechnet|fakturiert)(?: \\w+)? (?:in (?:${PARTS})|${TWICE})|(?:in (?:${PARTS})|${TWICE})(?: \\w+)? (?:invoiced|billed|berechnet|abgerechnet|fakturiert)|(?:partial|split) invoices?|teilrechnung(?:en)?`)],
)

/** Saturday and Sunday together, as the day of the order. */
const WEEKEND = rx(`(?:(?:ordered|created|placed|bought|bestellt|angelegt|erstellt) )?(?:(?:on|at|over|during|am|an|vom|von|fuers|zum) )?(?:(?:an?|the|den|dem|einem) )?(?:weekends?|wochenende?n?|wochenend\\w*|saturdays? (?:and|or) sundays?|samstags? (?:und|oder) sonntags?)(?: (?:orders|bestellungen|bestellt))?`)
/** "Paid without a goods receipt" is one of the four problems, not a state. */
const PAID = rx('(?:paid|pays?|paying|payments?|settled|(?:un)?bezahl\\w*|zahl\\w*|gezahlt|geld|money)')

// ---- All names

/** `aliases`: the everyday words for the groups of the public data ("Verpackung" for Packaging). */
export function findNames(raw: string, items: Items, aliases: boolean): Named {
  let text = raw
  const names: Name[] = []
  let item: string | undefined
  let nobody: string | undefined
  const take = (re: RegExp, make: (m: string[]) => Condition | null) => {
    text = text.replace(re, (...a) => {
      const k = a.findIndex((x, i) => i > 0 && typeof x === 'number')
      const cond = make(a.slice(0, k) as string[])
      if (!cond) return a[0] as string
      names.push({ cond, at: a[k] as number })
      return ` ${dots((a[0] as string).slice(1))}`
    })
  }
  const vendors = new Set(items.dims.vendor?.names ?? [])
  // "4508052341_00030", "order 4508052341 item 30" or "item 30 of order 4508052341".
  const orders = rx(
    '(?:(?:item|line|position|zeile) (\\d{1,5}) (?:of |in |from |aus |in der |der |von |zu )?)?(?:(?:the |die |der )?(?:purchase order|order|po|item|position|bestellung|bestellposition) )?(\\d{10})(?:(?:_| (?:, )?(?:item |line |position |pos |zeile )| )(\\d{1,5}))?',
  )
  text = text.replace(orders, (whole: string, before: string | undefined, id: string, after: string | undefined) => {
    if (vendors.has(id)) return whole
    const no = after ?? before
    item = no ? `${id}_${no}` : id
    return ` ${dots(whole.slice(1))}`
  })
  const WORD = '(?:vendors?|suppliers?|lieferante?n?|kreditor(?:en)?|zulieferer)'
  const vendor = (digits: string): Condition | null => {
    const name = `vendorID_${digits.padStart(4, '0')}`
    if (vendors.has(name)) return { by: 'vendor', is: [name] }
    if (aliases && digits.length > 2) nobody ??= name
    return null
  }
  take(rx(`(?:${WORD} )?vendorid_(\\d{1,4})`), (m) => vendor(m[1]))
  take(rx(`${WORD} (?:id |nr |no |number |nummer |num )?(\\d{1,4})`), (m) => vendor(m[1]))
  take(rx('(0\\d{3})'), (m) => vendor(m[1]))
  const paid = PAID.test(text)
  PAID.lastIndex = 0
  for (const [state, re] of STATES) {
    const never = typeof state === 'object' && 'step' in state && state.step === 'Record Goods Receipt' && !state.times
    if (!(paid && never)) take(re, (m) => (typeof state === 'function' ? state(m) : { ...state }))
  }
  // "Do we pay on weekends?" is about the day of the payment.
  if (!paid || /(?:order|bestell|creat|angelegt)/.test(text)) take(WEEKEND, () => ({ weekday: ['sat', 'sun'] }))
  if (aliases) {
    for (const [name, re] of ALIASES.area) take(re, () => ({ by: 'area', is: [name] }))
    for (const by of ['document', 'type', 'flow', 'class'] as const) for (const [name, re] of ALIASES[by]) take(re, () => ({ by, is: [name] }))
  }
  for (const x of namesIn(items)) {
    let at = text.indexOf(` ${x.find} `)
    while (at >= 0) {
      names.push({ cond: { by: x.by, is: [x.name] }, at })
      text = `${text.slice(0, at)} ${dots(x.find)} ${text.slice(at + x.find.length + 2)}`
      at = text.indexOf(` ${x.find} `)
    }
  }
  const cal = calendar(items)
  if (cal?.first) text = findMonths(cal, text, (ordered, at) => names.push({ cond: { ordered }, at }))
  names.sort((a, b) => a.at - b.at)
  return { text, names, item, nobody }
}

// ---- Numbers

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, twenty: 20,
  ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, zwoelf: 12, zwanzig: 20,
}
const N = `(\\d{1,2}|${Object.keys(WORDS).filter((w) => w !== 'one' && !w.startsWith('ein')).join('|')})`
const numberOf = (w: string) => WORDS[w] ?? +w

export interface Amounts {
  text: string
  top?: number
  /** Only groups with at least this many items. */
  min?: number
  minutes?: number
  /** "by 20 percent" = 0.2, "to 10 percent" = target 0.1. */
  part?: number
  target?: number
  percent?: number
  /** "Above 20 percent", "below 5 percent": a limit for a rate. */
  over?: number
  below?: number
  /** More or less than so many days, as [from, to). */
  days?: [number, number]
}

const THING = '(?:vendors?|suppliers?|areas?|categories|departments?|lieferante?n?|warengruppen?|bereiche?n?|months?|monate?n?|items?|positionen|reasons?|gruende|things?|dinge|types?|companies|groups?|abteilungen|kategorien|causes|ursachen)'
const EACH = '(?:items?|positionen|orders?|bestellungen|lines?|purchases?|cases?|faellen?|zeilen|bestellpositionen)'

/** "In three sentences", "five bullet points", "in zwei Sätzen": how long a text may be. */
const LENGTH = new RegExp(` (?:${N}|(?:an?|one|eine[mnrs]?|ein)(?: (?:single|einzigen?))?)(?: (?:short|brief|simple|clear|kurzen?|einfachen?|klaren?))? (?:sentences?|satz|saetzen?|lines|zeilen|bullet ?points?|bullets|stichpunkte?n?|stichworten?)(?= )`)
export function lengthIn(text: string): number | undefined {
  const m = LENGTH.exec(text)
  return m ? (m[1] ? numberOf(m[1]) : 1) : undefined
}

export function findNumbers(raw: string): Amounts {
  let text = raw
  const out: Amounts = { text }
  const take = (re: RegExp, use: (m: string[]) => boolean | void) => {
    text = text.replace(re, (...a) => {
      const k = a.findIndex((x, i) => i > 0 && typeof x === 'number')
      return use(a.slice(0, k) as string[]) === false ? (a[0] as string) : ` ${'#'.repeat((a[0] as string).length - 1)}`
    })
  }
  take(rx(`(\\d+) (?:minuten|minutes?|mins?|minuetig\\w*)`), (m) => void (out.minutes = +m[1]))
  take(rx(`(?:an?|one|eine[rs]?|1)(?: (?:halbe|half))? (?:hour|stunde|stuendig\\w*)`), (m) => void (out.minutes = /hal/.test(m[0]) ? 30 : 60))
  take(rx(`(?:half an hour|halbstuendig\\w*)`), () => void (out.minutes = 30))
  take(rx(`(?:at least|a minimum of|minimum(?: of)?|min|more than|over|mindestens|wenigstens|mehr als|ueber|ab) (\\d{2,6}) ${EACH}`), (m) => void (out.min = +m[1]))
  const days = (n: string, unit: string) => +n.replace('·', '.') * (/w/.test(unit) ? 7 : /mon/.test(unit) ? 30 : 1)
  const UNIT = '(days?|tage?n?|weeks?|wochen?|months?|monate?n?)'
  take(rx(`(?:longer than|more than|over|above|at least|exceed\\w*|laenger als|mehr als|ueber|mindestens) (\\d+(?:·\\d+)?) ${UNIT}`), (m) => void (out.days = [days(m[1], m[2]), Infinity]))
  take(rx(`(?:less than|under|below|within|in under|faster than|shorter than|at most|weniger als|unter|innerhalb von|innerhalb|binnen|schneller als|hoechstens|maximal) (\\d+(?:·\\d+)?) ${UNIT}`), (m) => void (out.days = [0, days(m[1], m[2])]))
  take(rx(`(?:over|above|more than|higher than|greater than|exceed\\w*|at least|ueber|oberhalb von|mehr als|hoeher als|groesser als|mindestens) (\\d+(?:·\\d+)?) percent`), (m) => void (out.over = +m[1].replace('·', '.') / 100))
  take(rx(`(?:under|below|less than|lower than|fewer than|at most|unter|unterhalb von|weniger als|niedriger als|kleiner als|hoechstens) (\\d+(?:·\\d+)?) percent`), (m) => void (out.below = +m[1].replace('·', '.') / 100))
  take(rx(`(?:by|um) (\\d+(?:·\\d+)?) percent`), (m) => void (out.part = +m[1].replace('·', '.') / 100))
  take(rx(`(\\d+(?:·\\d+)?) percent (?:less|fewer|lower|weniger|niedriger)`), (m) => void (out.part = +m[1].replace('·', '.') / 100))
  take(rx(`(?:to|down to|auf|at|only|nur|nur noch|bei) (\\d+(?:·\\d+)?) percent`), (m) => void (out.target = +m[1].replace('·', '.') / 100))
  take(rx(`(?:by |um )?(?:two thirds|zwei drittel)`), () => void (out.part = 2 / 3))
  take(rx(`(?:by |um )?(?:a |one |ein )third|(?:um )?(?:ein )?drittel`), () => void (out.part = 1 / 3))
  take(rx(`(?:by |um )?(?:a |one )quarter|(?:um )?(?:ein )?viertel`), () => void (out.part = 1 / 4))
  take(rx(`(\\d+(?:·\\d+)?) percent`), (m) => void (out.percent = +m[1].replace('·', '.') / 100))
  take(rx(`top (\\d{1,2})`), (m) => void (out.top = +m[1]))
  take(rx(`top ${N}`), (m) => void (out.top = numberOf(m[1])))
  // "five vendors", "die drei schlimmsten Lieferanten": the number goes, the words stay.
  text = text.replace(new RegExp(` ${N}((?: [a-z&·]+){0,3} ${THING})(?= )`, 'g'), (whole: string, n: string, rest: string) => {
    if (/^\s(?:way|wege|fach|days|tage|weeks|jobs|aufgaben)/.test(rest)) return whole
    out.top ??= numberOf(n)
    return ` ${'#'.repeat(n.length)}${rest}`
  })
  text = text.replace(new RegExp(`( (?:the|die|our|unsere) (?:worst|best|biggest|largest|slowest|fastest|schlimmsten|schlechtesten|groessten|besten|langsamsten|schnellsten)) ${N}(?= )`, 'g'), (_w: string, a: string, n: string) => {
    out.top ??= numberOf(n)
    return `${a} ${'#'.repeat(n.length)}`
  })
  out.text = text
  return out
}
