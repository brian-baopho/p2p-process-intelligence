// A visitor's file may lack what a question needs. Then the app says what is missing instead of
// counting nothing: "0 of 0 items" would look like good news.

import { NEVER, PAID, type Check, type Items, type Milestone } from '../data/items.ts'
import { countItems, groups, share, span, SPANS, type GroupId, type SpanId } from '../engine/measure.ts'
import { isSpan, type Measure, type Stat } from '../engine/query.ts'
import { select, type Filter } from '../engine/select.ts'
import type { Piece } from './counts.ts'
import { isCheck } from './kit.ts'
import { itemsPhrase } from './phrases.ts'
import { asks } from './questions.ts'
import type { Ctx, Step } from './types.ts'
import { GROUP, say, stepWords, type Pair } from './words.ts'

interface Gap {
  what: Pair
  /** Where the missing piece is usually found. */
  help?: Pair
}

const CHECKS: Record<Check, Gap> = {
  changed: {
    what: ['Rework cannot be seen in this file: it has no record of changes to an order.', 'Nacharbeit lässt sich in dieser Datei nicht erkennen: Änderungen an Bestellungen stehen nicht darin.'],
    help: ['SAP keeps changes in the tables CDHDR and CDPOS. An event log with steps such as "change quantity" works as well.', 'In SAP stehen Änderungen in den Tabellen CDHDR und CDPOS. Ein Ereignisprotokoll mit Schritten wie „Menge geändert“ geht auch.'],
  },
  duties: {
    what: ['Segregation of duties cannot be checked in this file: it does not say who did the steps.', 'Die Funktionstrennung lässt sich in dieser Datei nicht prüfen: Es steht nicht darin, wer die Schritte erledigt hat.'],
    help: ['In SAP that is the user name in EKKO, EKBE and RBKP. The app only compares whether two steps were done by the same person, and never shows anybody.', 'In SAP ist das der Benutzername in EKKO, EKBE und RBKP. Die App vergleicht nur, ob zwei Schritte von derselben Person stammen, und zeigt niemanden.'],
  },
  early: {
    what: ['This file cannot show whether an invoice came before the order: that takes the date of the order and the date on the invoice.', 'Ob eine Rechnung vor der Bestellung kam, zeigt diese Datei nicht: Dafür braucht es das Bestelldatum und das Datum auf der Rechnung.'],
    help: ['In SAP these are EKKO-BEDAT and RBKP-BLDAT.', 'In SAP sind das EKKO-BEDAT und RBKP-BLDAT.'],
  },
  prepaid: {
    what: ['This file cannot show whether something was paid before the goods arrived: that takes the goods receipt and the payment date.', 'Ob etwas vor dem Wareneingang bezahlt wurde, zeigt diese Datei nicht: Dafür braucht es Wareneingang und Zahlungsdatum.'],
    help: ['In SAP the goods receipt is in EKBE and the payment in BSAK.', 'In SAP steht der Wareneingang in EKBE und die Zahlung in BSAK.'],
  },
}
const NO_PAYMENT: Gap = {
  what: ['Nothing in this file is marked as paid, so it cannot tell what is paid and what is still open.', 'In dieser Datei ist nichts als bezahlt erkennbar. Was bezahlt und was noch offen ist, lässt sich deshalb nicht sagen.'],
  help: ['In SAP the payment is the clearing date in BSAK.', 'In SAP ist die Zahlung das Ausgleichsdatum in BSAK.'],
}
const NO_CHECKS: Gap = {
  what: ['This file does not hold enough to look for problems.', 'Für die Suche nach Problemen steht in dieser Datei zu wenig.'],
  help: ['The more of these it has, the more the app can check: order date, goods receipt, invoice date, payment date, changes and who did each step.', 'Je mehr davon darin steht, desto mehr kann die App prüfen: Bestelldatum, Wareneingang, Rechnungsdatum, Zahlungsdatum, Änderungen und wer die Schritte erledigt hat.'],
}
const NO_VALUE: Gap = { what: ['This file has no order values, so problems can only be counted.', 'In dieser Datei stehen keine Bestellwerte. Probleme lassen sich deshalb nur zählen.'] }

const DATES: Record<Milestone, Pair> = {
  po: ['the order date', 'das Bestelldatum'],
  goods: ['the goods receipt', 'der Wareneingang'],
  bill: ['the date on the invoice', 'das Datum auf der Rechnung'],
  booked: ['the day the invoice was booked', 'der Buchungstag der Rechnung'],
  paid: ['the payment date', 'das Zahlungsdatum'],
}

const has = (items: Items, m: Milestone) => !!items.times?.[m].some((x) => x !== NEVER)

/** Can this span be measured, at least for one item in the filter? */
export const measurable = (c: Ctx, id: SpanId, where: Filter = []) => span(c.items, id, where.length ? select(c.items, where) : undefined).n > 0

const noItems = (where: Filter): Gap => ({
  what: [`There are no ${itemsPhrase(where, 'en')} in this data.`, `In diesen Daten gibt es keine ${itemsPhrase(where, 'de', { dative: true })}.`],
})

function spanGap(c: Ctx, id: SpanId, where: Filter): Gap | null {
  if (measurable(c, id, where)) return null
  const missing = SPANS[id].filter((m) => !has(c.items, m))
  if (!missing.length) {
    if (where.length && !countItems(select(c.items, where))) return noItems(where)
    return {
      what: [
        `That time cannot be measured for ${where.length ? itemsPhrase(where, 'en') : 'these items'}: none of them has both dates.`,
        `Diese Zeit lässt sich für ${where.length ? itemsPhrase(where, 'de') : 'diese Positionen'} nicht messen: Bei keiner stehen beide Termine in den Daten.`,
      ],
    }
  }
  return {
    what: [
      `How long that takes cannot be measured in this file: ${missing.map((m) => DATES[m][0]).join(' and ')} ${missing.length > 1 ? 'are' : 'is'} missing.`,
      `Wie lange das dauert, lässt sich in dieser Datei nicht messen: Es ${missing.length > 1 ? 'fehlen' : 'fehlt'} ${missing.map((m) => DATES[m][1]).join(' und ')}.`,
    ],
  }
}

function groupGap(c: Ctx, by: string): Gap | null {
  if (by === 'check' || by === 'rule' || by === 'step' || by === 'path') return null
  const { items } = c
  const words = GROUP[by as GroupId]
  if (by === 'month' || by === 'paymonth' || by === 'weekday' || by === 'payday' || by === 'wait') {
    const need: Milestone[] = by === 'payday' || by === 'paymonth' ? ['paid'] : by === 'wait' ? ['po', 'goods'] : ['po']
    const missing = need.filter((m) => !has(items, m))
    if (!missing.length) return null
    return { what: [`The file cannot be split by ${words.one[0]}: ${missing.map((m) => DATES[m][0]).join(' and ')} ${missing.length > 1 ? 'are' : 'is'} missing.`, `Nach ${words.one[1]} lässt sich die Datei nicht aufteilen: Es ${missing.length > 1 ? 'fehlen' : 'fehlt'} ${missing.map((m) => DATES[m][1]).join(' und ')}.`] }
  }
  if (by === 'class' && !items.value) return NO_VALUE
  const dim = items.dims[by as 'subarea']
  if (dim && groups(items, by as GroupId).names.some((x) => x)) return null
  return { what: [`This file has no column for the ${words.one[0]}.`, `In dieser Datei gibt es keine Spalte für: ${words.one[1]}.`] }
}

function measureGap(c: Ctx, m: Measure, stat: Stat | undefined, where: Filter): Gap | null {
  const { items } = c
  if (isSpan(m)) return spanGap(c, m, where)
  if (where.length && !countItems(select(items, where))) return noItems(where)
  if (stat === 'value' && !items.value) return NO_VALUE
  if (isCheck(m)) return items.checks.includes(m) ? emptyBase(c, m, where) : CHECKS[m]
  if (m.startsWith('rule:')) return items.checks.includes('duties') ? null : CHECKS.duties
  if (m.startsWith('all:')) return m.slice(4).split('+').map((k) => measureGap(c, k as Check, undefined, where)).find((x) => x) ?? null
  if (m === 'problem') return items.checks.length ? null : NO_CHECKS
  if (m === 'clean' || m === 'paid' || m === 'unpaid') return (items.bits as Uint16Array).some((b) => b & PAID) ? emptyBase(c, m, where) : NO_PAYMENT
  const wanted = m === 'blocked' ? ['Remove Payment Block'] : m.startsWith('step:') ? m.slice(5).split('|') : []
  if (!wanted.length || items.paths?.activities.some((a) => wanted.includes(a.name))) return null
  // Without any record of changes the step may well have happened.
  if (!items.checks.includes('changed') && m !== 'blocked') return CHECKS.changed
  const step = stepWords(wanted[0]).event
  return { what: [`The step "${step[0]}" does not appear in this file.`, `Der Schritt „${step[1]}“ kommt in dieser Datei nicht vor.`] }
}

/** Some items cannot have the property at all: nobody sends an invoice for consignment goods. */
function emptyBase(c: Ctx, m: Check | 'clean' | 'paid' | 'unpaid', where: Filter): Gap | null {
  if (share(c.items, m, where.length ? select(c.items, where) : undefined).base || m === 'changed' || m === 'duties') return null
  const why: Pair =
    m === 'prepaid'
      ? ['none of them is paid and needs a goods receipt', 'Keine davon ist bezahlt und braucht einen Wareneingang']
      : m === 'clean'
        ? ['none of them is paid', 'Keine davon ist bezahlt']
        : ['no invoice is expected for them', 'Für sie wird keine Rechnung erwartet']
  return { what: [`That does not apply to ${itemsPhrase(where, 'en')}: ${why[0]}.`, `Für ${itemsPhrase(where, 'de')} gilt das nicht: ${why[1]}.`] }
}

function filterGap(c: Ctx, where: Filter): Gap | null {
  for (const x of where) {
    const gap =
      'by' in x ? groupGap(c, x.by)
      : 'check' in x ? measureGap(c, x.check === 'any' ? 'problem' : x.check, undefined, [])
      : 'rule' in x ? measureGap(c, `rule:${x.rule}`, undefined, [])
      : 'paid' in x ? measureGap(c, 'paid', undefined, [])
      : 'step' in x ? measureGap(c, `step:${x.step}`, undefined, [])
      : 'corrected' in x ? measureGap(c, 'changed', undefined, [])
      : 'ordered' in x || 'weekday' in x ? groupGap(c, 'month')
      : 'path' in x ? measureGap(c, 'changed', undefined, [])
      : spanGap(c, x.took, [])
    if (gap) return gap
  }
  return null
}

function gapOf(c: Ctx, s: Step): Gap | null {
  const of = (m: Measure, where: Filter, stat?: Stat) => filterGap(c, where) ?? measureGap(c, m, stat, where)
  switch (s.kind) {
    case 'count':
      return of(s.measure, s.where, s.stat)
    case 'rank':
      return groupGap(c, s.by) ?? (s.by === 'check' ? filterGap(c, s.where) ?? measureGap(c, 'problem', s.stat, s.where) : of(s.measure, s.where, s.stat))
    case 'half':
      return groupGap(c, s.by) ?? of(s.measure, s.where)
    case 'spend':
      return groupGap(c, s.by ?? 'vendor') ?? of('items', s.where, 'value')
    case 'trend':
      return groupGap(c, 'month') ?? of(s.measure, s.where)
    case 'time':
      return of(s.span ?? 'order_paid', s.where)
    case 'why':
      return of(s.measure, s.where)
    case 'gap':
      return of(s.measure, s.high) ?? of(s.measure, s.low)
    case 'compare': {
      const sides = s.sides.length ? s.sides : [s.where]
      for (const m of s.measures) for (const w of sides) {
        const gap = of(m, [...s.where, ...w], s.stat)
        if (gap) return gap
      }
      return null
    }
    case 'fix':
      for (const x of s.fixes) {
        const gap = of(x.check, x.where)
        if (gap) return gap
      }
      return s.see === 'items' ? null : of(s.see, s.where)
    case 'first':
      return of(s.check ?? 'problem', s.where ?? [])
    case 'pairs':
      return filterGap(c, s.where) ?? measureGap(c, 'problem', undefined, s.where) ?? (c.items.checks.length > 1 ? null : NO_CHECKS)
    case 'sql':
      return of(s.measure, s.where, s.stat)
    case 'surprise':
      return measureGap(c, 'problem', undefined, [])
    case 'write':
      return of(s.measure && (s.what === 'summary' || !isSpan(s.measure)) ? s.measure : 'problem', s.where)
    case 'cross':
    case 'shift':
      return groupGap(c, s.by) ?? groupGap(c, s.kind === 'shift' || s.across === 'quarter' ? 'month' : s.across) ?? of(s.measure, s.where)
    case 'size':
      return of(s.measure, s.where)
    case 'within':
      return spanGap(c, s.span, s.where)
    case 'before':
      return filterGap(c, s.where) ?? measureGap(c, `step:${s.first}`, undefined, s.where) ?? measureGap(c, `step:${s.then}`, undefined, s.where)
    case 'versus':
      return filterGap(c, s.where) ?? measureGap(c, 'changed', undefined, s.where)
    case 'worth':
      return of('items', s.where, 'value')
    case 'view':
    case 'loyal':
      return filterGap(c, s.where)
    case 'example':
      return s.pick ? of('order_paid', s.where) : filterGap(c, s.where)
    case 'profile':
    case 'orders':
    case 'events':
    case 'paths':
      return filterGap(c, s.where)
    default:
      return null
  }
}

/** What stands in for an answer the data cannot give; null when it can. */
export function cannot(c: Ctx, s: Step): Piece | null {
  if (!c.items.times || (s.kind === 'compare' && !s.measures.length)) return null
  const gap = gapOf(c, s)
  if (!gap) return null
  const { checks } = c.items
  return {
    headline: [say(gap.what, c.lang)],
    body: gap.help ? [[say(gap.help, c.lang)]] : [],
    next: asks(c.lang, ...(checks.length ? (['biggest'] as const) : []), ...(measurable(c, 'order_paid') ? (['long'] as const) : []), c.items.source === 'file' ? 'summary' : 'own'),
  }
}
