// Everything about where a number comes from: what it means, what was divided by what, which
// fields it would need in SAP, and which file in the repository defines it.

import { isPercentile, isShare, isSpan, partOf, run, type Measure, type Query } from '../engine/query.ts'
import { AUTHOR } from '../author.ts'

import { inScope } from './phrases.ts'
import type { Ctx } from './types.ts'
import { cap, measureWords, say, type Pair } from './words.ts'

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

export interface Trace {
  title: string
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
  const where = q.where ?? []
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
    title: where.length ? `${cap(say(w.title, lang))} ${inScope(where, lang)}` : cap(say(w.title, lang)),
    means: say(w.means, lang),
    count,
    sap: SAP[kind].map(([table, what]) => [table, say(what, lang)]),
    source: { path, url: `${AUTHOR.repo}/blob/main/${path}` },
  }
}

/** A few of the items a number is made of, always different ones. */
export function sample(mask: Uint8Array, most: number, seed: number): number[] {
  const all: number[] = []
  for (let i = 0; i < mask.length; i++) if (mask[i]) all.push(i)
  if (all.length <= most) return all
  const step = Math.floor(all.length / most)
  return Array.from({ length: most }, (_, k) => all[k * step + ((seed * 7919 + k * 104_729) % step)])
}

