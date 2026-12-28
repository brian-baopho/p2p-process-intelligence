// Everything about where a number comes from: what it means, what was divided by what, which
// fields it would need in SAP, and which file in the repository defines it.

import { conditions, isPercentile, isShare, isSpan, partOf, run, type Measure, type Query } from '../engine/query.ts'
import { SPANS } from '../engine/measure.ts'
import { AUTHOR } from '../author.ts'
import { BIT, NEVER, PAID, RULE_SHIFT, type Check, type Milestone } from '../data/items.ts'
import { plain } from '../text/rich.ts'
import { count as counted } from './counts.ts'
import { dateOf, history } from './facts.ts'
import { tagen } from './kit.ts'
import { itemsPhrase } from './phrases.ts'
import type { Ctx } from './types.ts'
import { cap, measureWords, RULES, say, SPAN_WORDS, type Pair } from './words.ts'

type Kind = 'items' | 'changed' | 'early' | 'duties' | 'prepaid' | 'clean' | 'paid' | 'blocked' | 'problem' | 'order_goods' | 'booking' | 'payment'

const kindOf = (m: Measure): Kind => {
  if (m.startsWith('rule:')) return 'duties'
  if (m.startsWith('step:')) return 'changed'
  if (m.startsWith('all:')) return 'problem'
  if (m === 'unpaid') return 'paid'
  if (m === 'order_goods') return m
  if (m === 'goods_booked' || m === 'order_booked') return 'booking'
  if (isSpan(m)) return m === 'bill_order' ? 'early' : 'payment'
  return m as Kind
}

/** The public data does not say which system it came from; this is where SAP keeps the same facts. */
const SAP: Record<Kind, [string, Pair][]> = {
  items: [['EKPO', ['one row per order item (EBELN, EBELP)', 'eine Zeile je Bestellposition (EBELN, EBELP)']]],
  changed: [
    ['CDHDR, CDPOS', ['changes to the order: price NETPR, quantity MENGE, deletion LOEKZ', 'Änderungen an der Bestellung: Preis NETPR, Menge MENGE, Löschung LOEKZ']],
    ['EKBE', ['cancelled goods receipts and invoices (BWART 102, SHKZG)', 'stornierte Wareneingänge und Rechnungen (BWART 102, SHKZG)']],
  ],
  early: [
    ['EKKO', ['order date BEDAT, created on AEDAT', 'Bestelldatum BEDAT, angelegt am AEDAT']],
    ['RBKP', ['date on the invoice BLDAT', 'Belegdatum der Rechnung BLDAT']],
  ],
  duties: [
    ['EKKO', ['ordered by ERNAM', 'bestellt von ERNAM']],
    ['EKBE', ['goods receipt booked by ERNAM (VGABE 1)', 'Wareneingang gebucht von ERNAM (VGABE 1)']],
    ['RBKP, BKPF', ['invoice and clearing booked by USNAM', 'Rechnung und Ausgleich gebucht von USNAM']],
    ['CDHDR', ['approval and payment block changed by USERNAME', 'Freigabe und Zahlsperre geändert von USERNAME']],
  ],
  prepaid: [
    ['EKBE', ['posting date of the goods receipt BUDAT (VGABE 1)', 'Buchungsdatum des Wareneingangs BUDAT (VGABE 1)']],
    ['BSAK', ['clearing date AUGDT', 'Ausgleichsdatum AUGDT']],
  ],
  clean: [['EKPO, EKBE, CDPOS, BSAK', ['all of the above together', 'alles zusammen']]],
  problem: [['EKPO, EKBE, CDPOS, BSAK', ['order, receipts, changes and payment together', 'Bestellung, Eingänge, Änderungen und Zahlung zusammen']]],
  paid: [['BSIK, BSAK', ['open and cleared vendor items', 'offene und ausgeglichene Kreditorenposten']]],
  blocked: [['RBKP, BSEG', ['payment block ZLSPR', 'Zahlsperre ZLSPR']]],
  order_goods: [
    ['EKPO', ['item created on AEDAT', 'Position angelegt am AEDAT']],
    ['EKBE', ['posting date of the goods receipt BUDAT (VGABE 1)', 'Buchungsdatum des Wareneingangs BUDAT (VGABE 1)']],
  ],
  booking: [['EKBE', ['goods receipt BUDAT (VGABE 1), invoice entered CPUDT (VGABE 2)', 'Wareneingang BUDAT (VGABE 1), Rechnung erfasst CPUDT (VGABE 2)']]],
  payment: [
    ['RBKP', ['invoice entered CPUDT, date on it BLDAT', 'Rechnung erfasst CPUDT, Belegdatum BLDAT']],
    ['BSAK', ['clearing date AUGDT', 'Ausgleichsdatum AUGDT']],
  ],
}

const FILE: Partial<Record<Kind, string>> = { duties: 'dbt/models/intermediate/int_sod_conflicts.sql', changed: 'dbt/seeds/activity_catalog.csv' }

/** What a number says, as a full sentence with the number in it. */
function sentence(c: Ctx, q: Query): string {
  const { lang, f } = c
  const de = lang === 'de'
  const { measure: m, stat } = q
  const where = conditions(q)
  if (isSpan(m)) {
    const items = itemsPhrase(where, lang, { dative: true })
    const days = f.days(run(c.items, q))
    const from = say(SPAN_WORDS[m].from, lang)
    if (stat === 'median') return de ? `Die Hälfte der ${items} brauchte ${from} länger als ${days}, die andere Hälfte nicht.` : `Half of the ${items} took longer than ${days} ${from}, the other half did not.`
    if (stat === 'sd') return de ? `Die Zeiten ${from} streuen mit einer Standardabweichung von ${tagen(days)} um den Durchschnitt.` : `The times ${from} spread around the average with a standard deviation of ${days}.`
    if (isPercentile(stat)) return de ? `${f.pct(partOf(stat), 0)} der ${items} brauchten ${from} höchstens ${days}.` : `${f.pct(partOf(stat), 0)} of the ${items} took ${days} or less ${from}.`
    return de ? `Im Durchschnitt brauchten die ${items} ${days} ${from}.` : `On average, the ${items} took ${days} ${from}.`
  }
  if (stat === 'value') {
    const part = f.pct(run(c.items, q))
    if (m === 'items' && q.within?.length)
      return de ? `Auf ${itemsPhrase(where, lang)} entfallen ${part} des Bestellwerts der ${itemsPhrase(q.within, lang)}.` : `${part} of the order value of ${itemsPhrase(q.within, lang)} belongs to ${itemsPhrase(where, lang)}.`
    if (m === 'items') return de ? `Auf ${itemsPhrase(where, lang)} entfallen ${part} des gesamten Bestellwerts.` : `${part} of the whole order value belongs to ${itemsPhrase(where, lang)}.`
    const cases = say(measureWords(m).cases, lang)
    return de ? `${part} des Bestellwerts entfallen auf ${cases}.` : `${part} of the order value belongs to ${cases}.`
  }
  return plain(counted(c, { kind: 'count', measure: m, stat, where }).headline)
}

export interface Trace {
  says: string
  means: string
  /** "43,185 of 251,646 items" */
  count?: string
  sap: [string, string][]
  source: { path: string; url: string }
}

export function trace(c: Ctx, q: Query): Trace {
  const { lang, f, items } = c
  const de = lang === 'de'
  const w = measureWords(q.measure)
  const kind = kindOf(q.measure)
  const n = (stat: 'count' | 'base') => f.int(run(items, { ...q, stat }))
  let count: string | undefined
  if (isShare(q.measure) && q.stat !== 'value') count = de ? `${n('count')} von ${n('base')} Positionen` : `${n('count')} of ${n('base')} items`
  else if (isSpan(q.measure)) {
    const how =
      q.stat === 'median' ? (de ? 'Mittlerer Wert' : 'Middle value')
      : q.stat === 'p90' ? (de ? 'Neun von zehn Positionen sind schneller' : 'Nine in ten items are faster')
      : isPercentile(q.stat) ? (de ? `${f.pct(partOf(q.stat), 0)} der Positionen sind schneller` : `${f.pct(partOf(q.stat), 0)} of the items are faster`)
      : q.stat === 'sd' ? (de ? 'Standardabweichung' : 'Standard deviation')
      : de ? 'Durchschnitt' : 'Average'
    count = de ? `${how} aus ${n('count')} Positionen` : `${how} of ${n('count')} items`
  }
  const path = FILE[kind] ?? 'dbt/models/marts/fct_items.sql'
  return {
    says: sentence(c, q),
    means: say(w.means, lang),
    count,
    sap: SAP[kind].map(([table, what]) => [table, say(what, lang)]),
    source: { path, url: `${AUTHOR.repo}/blob/main/${path}` },
  }
}

/** What shows it, for one item: which change came when, or by how many days the invoice was early. */
export function evidence(c: Ctx, m: Measure, i: number): string[] {
  const { items, lang, f } = c
  const de = lang === 'de'
  const DAY = 1440
  const day = (k: Milestone) => {
    const v = items.times?.[k][i] ?? NEVER
    return v === NEVER ? NEVER : Math.floor(v / DAY)
  }
  const on = (d: number) => f.dateShort(dateOf(items, d))
  const po = day('po')
  /** "4 days after the order" */
  const since = (d: number) => {
    if (po === NEVER || d < po) return on(d)
    return d === po ? (de ? 'am Tag der Bestellung' : 'on the day of the order') : de ? `${f.days(d - po)} nach der Bestellung` : `${f.days(d - po)} after the order`
  }
  const changed = (names?: string[]) => {
    const all = history(items, i, lang).filter((e) => (names ? names.includes(e.name) : e.changes))
    if (!all.length) return []
    const more = all.length - 1
    return [`${all[0].what}, ${since(all[0].day)}`, ...(more ? [de ? `Danach noch ${more === 1 ? 'eine Korrektur' : `${f.word(more)} Korrekturen`}` : `Then ${f.word(more)} more ${more === 1 ? 'correction' : 'corrections'}`] : [])]
  }
  const of: Record<Check, () => string[]> = {
    changed: () => changed(),
    early: () => {
      const bill = day('bill')
      return bill === NEVER || po === NEVER ? [] : [de ? `Rechnung vom ${on(bill)}, ${f.days(po - bill)} vor der Bestellung` : `Invoice dated ${on(bill)}, ${f.days(po - bill)} before the order`]
    },
    duties: () => RULES.filter((_, k) => items.bits[i] & (1 << (RULE_SHIFT + k))).map((x) => (de ? x.did[1].replace(/^hat dieselbe Person /, 'Dieselbe Person hat ') : cap(x.did[0].replace(/^(?:were|had their) /, '')))),
    prepaid: () => {
      const [paid, goods] = [day('paid'), day('goods')]
      if (paid === NEVER) return []
      if (goods === NEVER) return [de ? `Bezahlt am ${on(paid)}, ein Wareneingang fehlt` : `Paid on ${on(paid)}, no goods receipt at all`]
      return [de ? `Bezahlt am ${on(paid)}, Ware erst am ${on(goods)}` : `Paid on ${on(paid)}, goods only on ${on(goods)}`]
    },
  }
  const failed = items.checks.filter((k) => items.bits[i] & BIT[k])
  if (isSpan(m)) {
    const [a, b] = SPANS[m].map(day)
    return a === NEVER || b === NEVER ? [] : [de ? `${f.days(b - a)}: vom ${on(a)} bis ${on(b)}` : `${f.days(b - a)}: from ${on(a)} to ${on(b)}`]
  }
  if (m in of) return of[m as Check]()
  if (m.startsWith('rule:')) return of.duties()
  if (m.startsWith('step:')) return changed(m.slice(5).split('|'))
  if (m === 'blocked') return changed(['Remove Payment Block'])
  if (m.startsWith('all:')) return (m.slice(4).split('+') as Check[]).flatMap((k) => of[k]())
  if (m === 'unpaid') return [de ? 'Bis zum Ende der Daten nicht bezahlt' : 'Not paid by the end of the data']
  const end = day('paid')
  const paid = items.bits[i] & PAID && end !== NEVER ? (de ? `Bezahlt ${since(end)}` : `Paid ${since(end)}`) : ''
  if (m === 'paid') return paid ? [paid] : []
  // All items, or those without a problem: whatever went wrong, and otherwise how it ended.
  const wrong = failed.flatMap((k) => of[k]())
  return wrong.length ? wrong : [de ? 'Kein Problem' : 'No problem', ...(paid ? [paid] : items.times ? [de ? 'Noch nicht bezahlt' : 'Not paid yet'] : [])]
}

/** A few of the items a number is made of, always different ones. */
export function sample(mask: Uint8Array, most: number, seed: number): number[] {
  const all: number[] = []
  for (let i = 0; i < mask.length; i++) if (mask[i]) all.push(i)
  if (all.length <= most) return all
  const step = Math.floor(all.length / most)
  return Array.from({ length: most }, (_, k) => all[k * step + ((seed * 7919 + k * 104_729) % step)])
}

