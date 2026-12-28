// Answers that explain rather than count: what a term means, who made this, where the data comes
// from, and what the data cannot tell.

import { BIT, itemName, itemParts, NEVER, PAID, type Items } from '../data/items.ts'
import { modelThere } from '../ai/client.ts'
import { MODEL } from '../ai/model.ts'
import { AUTHOR, DATA } from '../author.ts'
import { groups, openMonths, property } from '../engine/measure.ts'
import { run, type Measure } from '../engine/query.ts'
import { select, type Filter } from '../engine/select.ts'
import { concentration } from '../engine/why.ts'
import { DAY } from '../engine/spans.ts'
import { pathsPicture } from '../story/process.ts'
import type { Lang } from '../text/format.ts'
import { link, num, r, type Rich } from '../text/rich.ts'
import { rank, type Piece } from './counts.ts'
import { checkLabel, dative, fieldPicture, isVendor, linePicture, maskOf, shown, tagen } from './kit.ts'
import { cannot } from './cannot.ts'
import { period } from './period.ts'
import { happened, inScope, itemsPhrase, whenPhrase } from './phrases.ts'
import { askAbout, askAverage, askFix, askMail, askMost, asks, askWhy, type ASK } from './questions.ts'
import type { Ctx, Step } from './types.ts'
import { cap, measureWords, RULES, say, SPAN_WORDS, stepWords, valueName, type Pair } from './words.ts'

// ---- Orders, paths, single items

export function orders(c: Ctx, s: Extract<Step, { kind: 'orders' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const mask = select(items, s.where)
  const { order, orders: ids } = items.steps!
  const size = new Uint32Array(ids.length)
  const vendor = new Uint16Array(ids.length)
  let n = 0
  for (let i = 0; i < items.n; i++) {
    if (!mask[i]) continue
    size[order[i]]++
    vendor[order[i]] = items.dims.vendor.of[i]
    n++
  }
  let count = 0
  let top = 0
  let single = 0
  for (let k = 0; k < size.length; k++) {
    if (!size[k]) continue
    count++
    if (size[k] === 1) single++
    if (size[k] > size[top]) top = k
  }
  const mean = f.dec(n / Math.max(1, count))
  return {
    headline: !s.where.length
      ? de
        ? r`${f.int(count)} Bestellungen, im Schnitt mit ${mean} Positionen.`
        : r`${f.int(count)} purchase orders, with ${mean} items on average.`
      : de
        ? r`Die ${shown(c, 'items', 'count', s.where, n)} ${itemsPhrase(s.where, lang)} stecken in ${f.int(count)} Bestellungen, im Schnitt ${mean} je Bestellung.`
        : r`The ${shown(c, 'items', 'count', s.where, n)} ${itemsPhrase(s.where, lang)} sit in ${f.int(count)} purchase orders, ${mean} per order on average.`,
    body: [
      de
        ? r`Die größte ist ${String(ids[top])} mit ${f.int(size[top])} Positionen, von ${items.dims.vendor.names[vendor[top]]}. ${f.pct(single / Math.max(1, count), 0)} der Bestellungen haben nur eine einzige Position.`
        : r`The largest is ${String(ids[top])} with ${f.int(size[top])} items, from ${items.dims.vendor.names[vendor[top]]}. ${f.pct(single / Math.max(1, count), 0)} of the orders have just one item.`,
      de ? r`Zusammen sind das ${shown(c, 'items', 'count', s.where, n)} Positionen.` : r`Together they hold ${shown(c, 'items', 'count', s.where, n)} items.`,
    ],
    picture: fieldPicture(c, 'problem', s.where),
    next: asks(lang, 'order', 'biggest'),
  }
}

export function paths(c: Ctx, s: Extract<Step, { kind: 'paths' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const p = items.paths!
  const mask = select(items, s.where)
  // Direct repeats of a step count once, so that ten partial deliveries are not ten paths.
  const key = new Map<string, number>()
  const of = new Uint32Array(p.from.length - 1)
  const steps: number[][] = []
  for (let v = 0; v < of.length; v++) {
    const list: number[] = []
    for (let k = p.from[v]; k < p.from[v + 1]; k++) if (p.steps[k] !== list[list.length - 1]) list.push(p.steps[k])
    const id = list.join(',')
    if (!key.has(id)) {
      key.set(id, steps.length)
      steps.push(list)
    }
    of[v] = key.get(id)!
  }
  const count = new Uint32Array(steps.length)
  let n = 0
  for (let i = 0; i < items.n; i++)
    if (mask[i]) {
      count[of[p.of[i]]]++
      n++
    }
  const order = [...count.keys()].filter((k) => count[k]).sort((a, b) => count[b] - count[a])
  let sum = 0
  let most = 0
  while (most < order.length && sum < 0.8 * n) sum += count[order[most++]]
  const way = (k: number) => steps[k].map((a) => say(stepWords(p.activities[a].name).event, lang)).join(' → ')
  const scope = s.where.length ? ` ${inScope(s.where, lang)}` : ''
  return {
    headline: de
      ? r`${f.int(order.length)} verschiedene Wege${scope}, aber ${f.int(most)} davon reichen für 80 % der Positionen.`
      : r`${f.int(order.length)} different paths${scope}, but ${f.int(most)} of them cover 80% of the items.`,
    body: [
      de
        ? r`Der häufigste (${f.int(count[order[0]])} Positionen, ${f.pct(count[order[0]] / n)}): ${way(order[0])}.`
        : r`The most common one (${f.int(count[order[0]])} items, ${f.pct(count[order[0]] / n)}): ${way(order[0])}.`,
      ...(order[1] !== undefined ? [de ? r`Danach (${f.int(count[order[1]])}, ${f.pct(count[order[1]] / n)}): ${way(order[1])}.` : r`Then (${f.int(count[order[1]])}, ${f.pct(count[order[1]] / n)}): ${way(order[1])}.`] : []),
    ],
    note: [de ? 'Wiederholt sich ein Schritt direkt hintereinander, etwa bei Teillieferungen, zählt er einmal.' : 'A step that repeats directly, for example with partial deliveries, counts once.'],
    picture: pathsPicture(c, s.where) ?? linePicture(c),
    table: {
      head: [de ? 'Weg' : 'Path', de ? 'Positionen' : 'Items', de ? 'Anteil' : 'Share'],
      rows: order.slice(0, 200).map((k) => [[way(k)], [f.int(count[k])], [f.pct(count[k] / n)]]),
    },
    next: [askMost('changed', 'area', lang), ...asks(lang, 'long')],
  }
}

export interface Event {
  day: number
  what: string
  name: string
  changes: boolean
  /** How many times in a row it happened, starting on that day. */
  times: number
}

/** The dated history of one item. */
export function history(items: Items, i: number, lang: Ctx['lang']): Event[] {
  const { paths: p, steps } = items
  if (!p || !steps) return []
  const v = p.of[i]
  const out: Event[] = []
  for (let k = p.from[v], e = steps.from[i]; k < p.from[v + 1]; k++, e++) {
    const a = p.activities[p.steps[k]]
    out.push({ day: steps.day[e], what: say(stepWords(a.name).event, lang), name: a.name, changes: a.changes, times: steps.repeat[e] + 1 })
  }
  return out
}

export const dateOf = (items: Items, day: number) => items.epoch + day * DAY * 60_000

export function findItem(items: Items, name: string): number {
  const { steps } = items
  if (!steps) return -1
  const m = name.match(/(\d{8,})[_\s-]*(\d+)?/)
  if (!m) return -1
  const at = (steps.orders as ArrayLike<number | string>)
  let o = -1
  for (let k = 0; k < at.length; k++) if (String(at[k]) === m[1]) o = k
  if (o < 0) return -1
  for (let i = 0; i < items.n; i++) if (steps.order[i] === o && (m[2] === undefined || Number(steps.no[i]) === Number(m[2]))) return i
  return -1
}

/** "Item 30 of order 4508052341", or only the order where a file has no items. */
function nameOf(items: Items, i: number, lang: Lang): string {
  const { order, no } = itemParts(items, i)
  if (lang === 'de') return no ? `Position ${no} der Bestellung ${order}` : `Bestellung ${order}`
  return no ? `Item ${no} of order ${order}` : `Order ${order}`
}

export function item(c: Ctx, s: Extract<Step, { kind: 'item' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const i = findItem(items, s.name)
  if (i < 0) return { headline: [de ? `Die Position ${s.name} gibt es in diesen Daten nicht.` : `There is no item ${s.name} in this data.`], body: [], next: [] }
  const list = history(items, i, lang)
  const t = items.times!
  const d = items.dims
  const found = items.checks.filter((k) => items.bits[i] & BIT[k])
  const name = nameOf(items, i, lang)
  const total = t.paid[i] !== NEVER && t.po[i] !== NEVER ? (t.paid[i] - t.po[i]) / DAY : NaN
  const vendor = d.vendor.names[d.vendor.of[i]]
  const area = d.area.names[d.area.of[i]]
  const paid = total === total ? (de ? `, nach ${tagen(f.days(total))} bezahlt` : `, paid after ${f.days(total)}`) : items.bits[i] & PAID ? '' : de ? ', bis zum Ende der Daten nicht bezahlt' : ', not paid by the end of the data'
  return {
    headline: found.length
      ? de
        ? r`${name} ist aus der Reihe: ${f.list(found.map((k) => checkLabel(k, c)))}.`
        : r`${name} is out of line: ${f.list(found.map((k) => checkLabel(k, c)))}.`
      : de
        ? r`${name} lief ohne Problem durch.`
        : r`${name} went through without a problem.`,
    body: [
      de
        ? r`Bestellt${vendor && ` bei ${vendor}`}${area && ` in der Warengruppe ${valueName('area', area, lang)}`}${paid}.`
        : r`Ordered${vendor && ` from ${vendor}`}${area && ` in ${valueName('area', area, lang)}`}${paid}.`,
    ],
    table: { head: [de ? 'Datum' : 'Date', de ? 'Was geschah' : 'What happened', de ? 'Schritt in den Daten' : 'Step in the data'], rows: list.map((e) => [[f.date(dateOf(items, e.day))], [e.times > 1 ? `${e.what} (${e.times}×)` : e.what], [e.name]]) },
    next: vendor ? [askAbout(vendor, 'vendor', lang)] : asks(lang, 'biggest'),
  }
}

/** One item to look at. Without a wish it is a typical one: the most common way, and about the usual time for it. */
export function example(c: Ctx, s: Extract<Step, { kind: 'example' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const mask = maskOf(c, s.where)
  const { paid, po } = items.times!
  const total = (i: number) => (paid[i] !== NEVER && po[i] !== NEVER ? paid[i] - po[i] : NaN)
  const list: number[] = []
  for (let i = 0; i < items.n; i++) if ((!mask || mask[i]) && (!s.pick || total(i) === total(i))) list.push(i)
  if (!list.length) return { headline: [de ? 'So eine Position gibt es in diesen Daten nicht.' : 'There is no such item in this data.'], body: [], next: asks(lang, 'biggest') }
  let best = list[0]
  if (s.pick) {
    for (const i of list) if (s.pick === 'longest' ? total(i) > total(best) : total(i) < total(best)) best = i
  } else {
    const paidOnes = list.filter((i) => total(i) === total(i))
    const among = paidOnes.length ? paidOnes : list
    const ways = new Uint32Array(items.paths!.from.length - 1)
    for (const i of among) ways[items.paths!.of[i]]++
    let way = 0
    for (let v = 1; v < ways.length; v++) if (ways[v] > ways[way]) way = v
    const same = among.filter((i) => items.paths!.of[i] === way)
    best = same[0]
    if (paidOnes.length) {
      const middle = same.map(total).sort((a, b) => a - b)[same.length >> 1]
      for (const i of same) if (Math.abs(total(i) - middle) < Math.abs(total(best) - middle)) best = i
    }
  }
  const piece = item(c, { kind: 'item', name: itemName(items, best) })
  const why = s.pick
    ? de
      ? r`Keine andere Position${s.where.length ? ` ${inScope(s.where, 'de')}` : ''} brauchte von der Bestellung bis zur Zahlung ${s.pick === 'longest' ? 'länger' : 'weniger Zeit'}. Üblich sind ${shown(c, 'order_paid', 'median', s.where)}.`
      : r`No other item${s.where.length ? ` ${inScope(s.where, 'en')}` : ''} took ${s.pick === 'longest' ? 'longer' : 'less time'} from order to payment. The usual time is ${shown(c, 'order_paid', 'median', s.where)}.`
    : de
      ? r`Eine von ${f.int(list.length)}: Die App hat eine typische Position ausgewählt, mit dem häufigsten Ablauf und etwa der üblichen Dauer.`
      : r`One out of ${f.int(list.length)}: the app picked a typical item, with the most common path and about the usual time.`
  const days = f.days(total(best) / DAY)
  // The question was which one took longest, so that comes first.
  const headline = !s.pick
    ? piece.headline
    : de
      ? r`${s.pick === 'longest' ? 'Am längsten' : 'Am kürzesten'} brauchte ${nameOf(items, best, lang)}: ${days} von der Bestellung bis zur Zahlung.`
      : r`${nameOf(items, best, lang)} took the ${s.pick === 'longest' ? 'longest' : 'shortest'} time: ${days} from order to payment.`
  return { ...piece, headline, body: [...(s.pick ? [piece.headline] : []), ...piece.body, why], next: s.pick ? asks(lang, 'long', 'slowest') : asks(lang, 'biggest', 'first') }
}

// ---- Definitions

interface Term {
  title: Pair
  text(c: Ctx): Rich[]
  see?: Measure
  /** What counts when both things happen on one day. */
  sameDay?: Pair
}

const T = (en: Rich | string, de: Rich | string) => (c: Ctx): Rich => {
  const x = c.lang === 'de' ? de : en
  return typeof x === 'string' ? [x] : x
}

export const TERMS: Record<string, Term> = {
  rework: {
    title: ['Rework', 'Nacharbeit'],
    see: 'changed',
    text: (c) => {
      const de = c.lang === 'de'
      return [
        [say(measureWords('changed').means, c.lang)],
        de
          ? r`Eine aufgehobene Zahlsperre zählt nicht als Nacharbeit: Da hat eine Kontrolle funktioniert. Das betrifft ${shown(c, 'blocked', 'count')} Positionen.`
          : r`Lifting a payment block does not count as rework: that is a check doing its job. It happened on ${shown(c, 'blocked', 'count')} items.`,
        de ? r`Nacharbeit gab es bei ${shown(c, 'changed', 'count')} Positionen, das sind ${shown(c, 'changed', 'share')}.` : r`Rework happened on ${shown(c, 'changed', 'count')} items, ${shown(c, 'changed', 'share')} of all.`,
      ]
    },
  },
  duties: {
    title: ['Segregation of duties', 'Funktionstrennung'],
    see: 'duties',
    text: (c) => {
      const de = c.lang === 'de'
      const names = RULES.map((x, k) => ({ n: say(x.name, c.lang), m: `rule:${k + 1}` as Measure }))
      return [
        [de ? 'Niemand soll einen Einkauf allein abwickeln können. Deshalb gehören bestimmte Schritte in verschiedene Hände.' : 'No purchase should be in the hands of one person alone. So certain steps have to be done by different people.'],
        de
          ? r`Geprüft werden vier Paare: ${names.flatMap((x, k): Rich => [...(k ? ['; '] : []), `${x.n} (`, shown(c, x.m, 'count'), ')'])}.`
          : r`Four pairs are checked: ${names.flatMap((x, k): Rich => [...(k ? ['; '] : []), `${k ? x.n.toLowerCase() : x.n.toLowerCase()} (`, shown(c, x.m, 'count'), ')'])}.`,
        de
          ? r`Mindestens ein Paar lag bei ${shown(c, 'duties', 'count')} Positionen in einer Hand (${shown(c, 'duties', 'share')}). Automatische Jobs zählen nicht. Ein Treffer ist ein Hinweis zum Nachsehen, kein Vorwurf.`
          : r`At least one pair was in one hand on ${shown(c, 'duties', 'count')} items (${shown(c, 'duties', 'share')}). Automatic batch jobs do not count. A hit is a reason to look, not an accusation.`,
      ]
    },
  },
  early: { title: ['Invoice before the order', 'Rechnung vor der Bestellung'], see: 'early', sameDay: ['Then it does not count: an invoice dated the same day as the order is not an early one.', 'Dann zählt es nicht: Eine Rechnung vom Tag der Bestellung gilt nicht als zu früh.'], text: (c) => [[say(measureWords('early').means, c.lang)], T('Compared are the date on the vendor’s invoice and the day of the order. An invoice from the same day does not count.', 'Verglichen werden das Datum auf der Rechnung des Lieferanten und der Tag der Bestellung. Eine Rechnung vom selben Tag zählt nicht dazu.')(c), c.lang === 'de' ? r`Das betrifft ${shown(c, 'early', 'count')} Positionen (${shown(c, 'early', 'share')}).` : r`It happened on ${shown(c, 'early', 'count')} items (${shown(c, 'early', 'share')}).`] },
  maverick: {
    title: ['Maverick buying', 'Maverick Buying'],
    see: 'early',
    text: (c) => [
      T('Maverick buying is buying past the purchasing department: without an order, or without the contract or catalogue meant for it.', 'Maverick Buying heißt, am Einkauf vorbei zu kaufen: ohne Bestellung oder nicht über den Vertrag oder Katalog, der dafür da ist.')(c),
      c.lang === 'de'
        ? r`Verträge und Kataloge stehen nicht in den Daten. Eine Spur ist aber zu sehen: Bei ${shown(c, 'early', 'count')} Positionen (${shown(c, 'early', 'share')}) ist die Rechnung älter als die Bestellung. Da wurde erst gekauft und danach bestellt.`
        : r`Contracts and catalogues are not in the data. One trace of it is: on ${shown(c, 'early', 'count')} items (${shown(c, 'early', 'share')}) the invoice is older than the order. Those were bought first and ordered afterwards.`,
    ],
  },
  abc: {
    title: ['ABC analysis', 'ABC-Analyse'],
    text: (c) => [T('An ABC analysis sorts vendors by order value: the A vendors make up the first 80% of it, the B vendors the next 15%, and the C vendors the last 5%.', 'Eine ABC-Analyse sortiert Lieferanten nach dem Bestellwert: Auf die A-Lieferanten entfallen die ersten 80 %, auf die B-Lieferanten die nächsten 15 %, auf die C-Lieferanten die letzten 5 %.')(c)],
  },
  prepaid: { title: ['Paid before the goods arrived', 'Zahlung vor Wareneingang'], see: 'prepaid', sameDay: ['Then the time of day decides: it counts if the payment was booked before the goods receipt.', 'Dann entscheidet die Uhrzeit: Es zählt, wenn die Zahlung vor dem Wareneingang gebucht wurde.'], text: (c) => [[say(measureWords('prepaid').means, c.lang)], c.lang === 'de' ? r`Das betrifft ${shown(c, 'prepaid', 'count')} Positionen (${shown(c, 'prepaid', 'share')}).` : r`It happened on ${shown(c, 'prepaid', 'count')} items (${shown(c, 'prepaid', 'share')}).`] },
  problem: { title: ['Out of line', 'Aus der Reihe'], see: 'problem', text: (c) => [[say(measureWords('problem').means, c.lang)], c.lang === 'de' ? r`Das trifft auf ${shown(c, 'problem', 'count')} von ${shown(c, 'items', 'count')} Positionen zu (${shown(c, 'problem', 'share')}).` : r`That is true for ${shown(c, 'problem', 'count')} of ${shown(c, 'items', 'count')} items (${shown(c, 'problem', 'share')}).`] },
  clean: { title: ['Straight-through rate', 'Quote ohne Probleme'], see: 'clean', text: (c) => [[say(measureWords('clean').means, c.lang)], c.lang === 'de' ? r`Sie liegt bei ${shown(c, 'clean', 'share')} (${shown(c, 'clean', 'count')} von ${shown(c, 'clean', 'base')} bezahlten Positionen).` : r`It stands at ${shown(c, 'clean', 'share')} (${shown(c, 'clean', 'count')} of ${shown(c, 'clean', 'base')} paid items).`] },
  block: { title: ['Payment block', 'Zahlsperre'], see: 'blocked', text: (c) => [[say(measureWords('blocked').means, c.lang)], c.lang === 'de' ? r`${shown(c, 'blocked', 'count')} Positionen hatten eine (${shown(c, 'blocked', 'share')}).` : r`${shown(c, 'blocked', 'count')} items had one (${shown(c, 'blocked', 'share')}).`] },
  grbased: {
    title: ['Invoice check against the goods receipt', 'Wareneingangsbezogene Rechnungsprüfung'],
    text: (c) => {
      const de = c.lang === 'de'
      const w = KINDS.grbased
      const before: Filter = [{ by: 'flow', is: ['3-way, invoice before GR'] }]
      return [
        T('The invoice is checked against the goods that really arrived and were booked in. So the goods receipt has to come first, and only what was delivered is paid.', 'Die Rechnung wird gegen die Ware geprüft, die wirklich angekommen und gebucht ist. Der Wareneingang muss also zuerst da sein, und bezahlt wird nur, was geliefert wurde.')(c),
        ...(c.items.dims.flow
          ? [
              de
                ? r`Das gilt für ${shown(c, 'items', 'count', w)} Positionen, also ${c.f.pct(run(c.items, { measure: 'items', stat: 'count', where: w }) / c.items.n)}. Bei ${shown(c, 'items', 'count', before)} weiteren darf die Rechnung vor der Ware kommen; bezahlt werden soll sie auch dort erst, wenn die Ware da ist.`
                : r`That applies to ${shown(c, 'items', 'count', w)} items, which is ${c.f.pct(run(c.items, { measure: 'items', stat: 'count', where: w }) / c.items.n)}. On ${shown(c, 'items', 'count', before)} others the invoice may come before the goods, but it should still only be paid once they are there.`,
            ]
          : []),
      ]
    },
  },
  match: {
    title: ['3-way match', '3-Wege-Abgleich'],
    text: (c) => {
      const de = c.lang === 'de'
      const three = KINDS.match
      return [
        [
          de
            ? 'Vor der Zahlung werden drei Belege verglichen: Was wurde bestellt, was kam an, und was steht auf der Rechnung? Nur wenn Menge und Preis zusammenpassen, wird bezahlt. Fehlt der Wareneingang im Vergleich, ist es ein 2-Wege-Abgleich.'
            : 'Before an invoice is paid, three documents are compared: what was ordered, what arrived, and what the invoice says. It is only paid when quantity and price agree. Without the goods receipt it is a 2-way match.',
        ],
        de
          ? r`Hier gilt der 3-Wege-Abgleich für ${shown(c, 'items', 'count', three)} Positionen, der 2-Wege-Abgleich für ${shown(c, 'items', 'count', [{ by: 'flow', is: ['2-way'] }])}. Bei Konsignation kommt keine Rechnung zur Bestellung.`
          : r`Here the 3-way match applies to ${shown(c, 'items', 'count', three)} items and the 2-way match to ${shown(c, 'items', 'count', [{ by: 'flow', is: ['2-way'] }])}. Consignment items get no invoice for the order.`,
      ]
    },
  },
  item: {
    title: ['Order and item', 'Bestellung und Position'],
    text: (c) => {
      const de = c.lang === 'de'
      const n = c.facts?.overview.n_purchase_orders ?? (c.items.steps ? c.items.steps.orders.length : 0)
      return [
        [de ? 'Eine Bestellung ist ein verbindlicher Auftrag an einen Lieferanten. Jede Zeile darauf ist eine Position: ein Artikel oder eine Leistung, mit eigener Menge, eigenem Preis und eigenem Weg durch Wareneingang, Rechnung und Zahlung.' : 'A purchase order is one document sent to one vendor. Every line on it is an item: one article or service with its own quantity, price and way through goods receipt, invoice and payment.'],
        ...(n ? [de ? r`In den Daten sind es ${c.f.int(n)} Bestellungen mit ${shown(c, 'items', 'count')} Positionen. Gezählt werden hier immer Positionen, denn Probleme entstehen je Zeile.` : r`The data has ${c.f.int(n)} orders with ${shown(c, 'items', 'count')} items. Everything here counts items, because problems happen line by line.`] : []),
      ]
    },
  },
  p2p: {
    title: ['Purchase-to-pay', 'Purchase-to-Pay'],
    text: (c) => [T('Purchase-to-pay is the way of a purchase from the order to the payment of the invoice: order, goods receipt, invoice, payment. In between there are checks, so that only what was ordered and delivered gets paid.', 'Purchase-to-Pay ist der Weg eines Einkaufs von der Bestellung bis zur bezahlten Rechnung: Bestellung, Wareneingang, Rechnung, Zahlung. Dazwischen liegen Prüfungen, damit nur bezahlt wird, was bestellt und geliefert wurde.')(c)],
  },
  mining: {
    title: ['Process mining', 'Process Mining'],
    text: (c) => [
      T('Every step in an ERP system leaves a line with a time stamp. Process mining puts these lines in order for each item and shows how the process really runs, not how it was planned.', 'Jeder Schritt im ERP-System hinterlässt eine Zeile mit Zeitstempel. Process Mining ordnet diese Zeilen je Position und zeigt, wie der Prozess wirklich läuft, nicht wie er geplant war.')(c),
      c.facts ? (c.lang === 'de' ? r`Hier sind es ${c.f.int(c.facts.overview.n_events)} Schritte zu ${shown(c, 'items', 'count')} Positionen.` : r`Here it is ${c.f.int(c.facts.overview.n_events)} steps on ${shown(c, 'items', 'count')} items.`) : [],
    ].filter((x) => x.length),
  },
  time: {
    title: ['Order to payment', 'Durchlaufzeit'],
    see: 'order_paid',
    text: (c) => [
      [say(SPAN_WORDS.order_paid.means, c.lang)],
      c.lang === 'de' ? r`Der Median liegt bei ${dative(shown(c, 'order_paid', 'median'))}: Die eine Hälfte ist schneller, die andere langsamer.` : r`The median is ${shown(c, 'order_paid', 'median')}: one half is faster, the other half slower.`,
    ],
  },
  median: {
    title: ['Median', 'Median'],
    text: (c) => [T('Line all items up from fastest to slowest: the one in the middle is the median. Unlike the average, a few extreme cases do not move it.', 'Man stellt alle Positionen von der schnellsten bis zur langsamsten auf: Die in der Mitte ist der Median. Anders als den Durchschnitt verschieben ihn ein paar Ausreißer nicht.')(c)],
  },
  consignment: {
    title: ['Consignment', 'Konsignation'],
    text: (c) => [
      T('The vendor keeps goods in the customer’s warehouse, and they are only paid for when they are used. So there is no invoice for the order, and these items do not count in rates about invoices and payments.', 'Der Lieferant hält Ware im Lager des Kunden, bezahlt wird erst bei Entnahme. Deshalb gibt es keine Rechnung zur Bestellung, und diese Positionen zählen bei Quoten zu Rechnung und Zahlung nicht mit.')(c),
      c.lang === 'de' ? r`Das sind ${shown(c, 'items', 'count', KINDS.consignment)} Positionen.` : r`That is ${shown(c, 'items', 'count', KINDS.consignment)} items.`,
    ],
  },
  subcontracting: {
    title: ['Subcontracting', 'Lohnbearbeitung'],
    see: 'changed',
    text: (c) => {
      const w = KINDS.subcontracting
      return [
        T('The company hands material to a vendor, who works on it and sends the finished product back.', 'Das Unternehmen stellt dem Lieferanten Material bei, das dieser bearbeitet und als fertiges Produkt zurückschickt.')(c),
        c.lang === 'de' ? r`${shown(c, 'items', 'count', w)} Positionen; ${shown(c, 'changed', 'share', w)} davon mussten nachgearbeitet werden, im ganzen Unternehmen sind es ${shown(c, 'changed', 'share')}.` : r`${shown(c, 'items', 'count', w)} items; ${shown(c, 'changed', 'share', w)} of them had to be reworked, against ${shown(c, 'changed', 'share')} in the whole company.`,
      ]
    },
  },
  framework: {
    title: ['Framework order', 'Rahmenbestellung'],
    text: (c) => {
      const w = KINDS.framework
      return [
        T('An order with a time frame and a limit instead of single deliveries, for example for cleaning or repairs. Invoices are booked against it as they come.', 'Eine Bestellung mit Laufzeit und Limit statt einzelner Lieferungen, zum Beispiel für Reinigung oder Reparaturen. Die Rechnungen werden auf diese Bestellung gebucht, sobald sie kommen.')(c),
        ...(c.items.dims.document ? [c.lang === 'de' ? r`In den Daten sind das ${shown(c, 'items', 'count', w)} Positionen.` : r`The data has ${shown(c, 'items', 'count', w)} such items.`] : []),
      ]
    },
  },
  vendor: {
    title: ['Vendor', 'Lieferant'],
    text: (c) => {
      const n = groups(c.items, 'vendor').names.length
      return [
        T('The company goods or services are bought from. The data replaces the names by numbers such as vendorID_0136.', 'Das Unternehmen, bei dem Ware oder Leistungen eingekauft werden. In den Daten stehen statt der Namen Nummern wie vendorID_0136.')(c),
        c.lang === 'de' ? r`Hier sind es ${c.f.int(n)} Lieferanten.` : r`There are ${c.f.int(n)} of them here.`,
      ]
    },
  },
  invoice: {
    title: ['Invoice', 'Rechnung'],
    text: (c) => [
      T('The bill a vendor sends for goods or services. Two dates matter here: the one the vendor wrote on it, and the day it was booked.', 'Was der Lieferant für Ware oder Leistung verlangt. Zwei Tage sind hier wichtig: das Datum, das der Lieferant daraufschreibt, und der Tag, an dem sie gebucht wird.')(c),
      T('It should come after the order and match what was ordered and delivered.', 'Sie sollte nach der Bestellung kommen und zu dem passen, was bestellt und geliefert wurde.')(c),
    ],
  },
  percentile: {
    title: ['90th percentile', '90. Perzentil'],
    text: (c) => {
      const de = c.lang === 'de'
      const out: Rich[] = [[de ? 'Neun von zehn Positionen waren mindestens so schnell. Nur das langsamste Zehntel brauchte länger.' : 'Nine in ten items were at least that fast. Only the slowest tenth took longer.']]
      if (!cannot(c, { kind: 'count', measure: 'order_paid', stat: 'count', where: [] }))
        out.push(
          de
            ? r`Von der Bestellung bis zur Zahlung sind das ${shown(c, 'order_paid', 'p90')}. Zum Vergleich der Median: ${shown(c, 'order_paid', 'median')}.`
            : r`From order to payment that is ${shown(c, 'order_paid', 'p90')}, with a median of ${shown(c, 'order_paid', 'median')}.`,
        )
      out.push([de ? 'Fällt der Wert zwischen zwei Positionen, wird dazwischen interpoliert, genau wie bei quantile_cont in DuckDB.' : 'If the value falls between two items, it is interpolated between them, exactly like quantile_cont in DuckDB.'])
      return out
    },
  },
  event: {
    title: ['Event and item', 'Event und Item'],
    text: (c) => [
      T('An event is one step with a date, such as a goods receipt. An item is one line of an order, and all of its steps belong to it.', 'Ein Event ist ein Schritt mit Datum, etwa ein Wareneingang. Ein Item ist eine Bestellposition, und zu ihr gehören alle ihre Schritte.')(c),
      T('Whoever adds up order values over the events counts every item several times. That is why the app counts on a table with one row per item.', 'Wer Bestellwerte über die Events addiert, zählt jede Position mehrfach. Deshalb zählt die App in einer Tabelle mit einer Zeile je Position.')(c),
    ],
  },
  open: {
    title: ['Months that are still open', 'Noch offene Monate'],
    text: (c) => {
      const de = c.lang === 'de'
      const open = [...openMonths(c.items)].filter((m) => m).sort()
      return [
        [de ? 'Eine Bestellung, die noch nicht bezahlt ist, kann noch schiefgehen. Deshalb kennzeichnet die App die letzten Monate als offen und zieht aus ihnen keine Schlüsse.' : 'An order that is not paid yet can still go wrong. So the app marks the last months as open and draws no conclusions from them.'],
        [
          (de
            ? 'Offen ist ein Monat, wenn dort deutlich weniger Positionen bezahlt sind als üblich: weniger als neun Zehntel des Anteils in einem mittleren Monat.'
            : 'A month is open when clearly fewer of its items are paid than usual: less than nine tenths of the share in a middling month.') +
            (open.length ? (de ? ` Hier betrifft das die Bestellungen ${whenPhrase([open[0], open[open.length - 1]], 'de')}.` : ` Here that is true for the orders ${whenPhrase([open[0], open[open.length - 1]], 'en')}.`) : ''),
        ],
        [
          de
            ? 'Die neun Zehntel sind eine Festlegung: Sie trennen die abgeschlossenen Monate von den letzten, in denen der Anteil steil abfällt. Zeiten bis zur Zahlung misst die App nur an bezahlten Positionen, Quoten wie die Nacharbeit zählen alle.'
            : 'The nine tenths are a choice: they separate the finished months from the last ones, where the share falls away steeply. Times up to the payment are measured on paid items only; rates such as rework count all items.',
        ],
      ]
    },
  },
  score: {
    title: ['Score per vendor', 'Punktzahl je Lieferant'],
    text: (c) => [
      T('This app gives vendors no score. It shows how many of their items have a problem, and how that compares with everybody else.', 'Punkte für Lieferanten vergibt diese App nicht. Sie zeigt, wie viele ihrer Positionen ein Problem haben und wie das im Vergleich zu allen anderen aussieht.')(c),
      ...(c.items.source === 'file'
        ? []
        : [
            T('The data model on GitHub also has a watchlist with 0 to 100 points for vendors with at least 30 invoiced items: up to 50 for invoices before the order, 30 for rework, 20 for payment blocks. It says who to talk to first, not who is good or bad.', 'Im Datenmodell auf GitHub gibt es zusätzlich eine Beobachtungsliste mit 0 bis 100 Punkten für Lieferanten mit mindestens 30 in Rechnung gestellten Positionen: bis zu 50 für Rechnungen vor der Bestellung, 30 für Nacharbeit, 20 für Zahlsperren. Sie sagt, mit wem man zuerst sprechen sollte, nicht wer gut oder schlecht ist.')(c),
          ]),
    ],
  },
  several: {
    title: ['Several invoices for one item', 'Mehrere Rechnungen zu einer Position'],
    text: (c) => [
      T('The first one counts: the first goods receipt, the first invoice and the first payment of an item set its times.', 'Es zählt jeweils die erste Buchung: Der erste Wareneingang, die erste Rechnung und die erste Zahlung einer Position bestimmen ihre Zeiten.')(c),
      T('All further bookings stay visible as steps of the item. Rent and other running services can collect dozens of them.', 'Alle weiteren Buchungen bleiben als Schritte der Position sichtbar. Bei Mieten und anderen laufenden Leistungen können das Dutzende sein.')(c),
    ],
  },
  goods: { title: ['Goods receipt', 'Wareneingang'], text: (c) => [T('The booking that says: the goods are here, in this quantity. Without it, a 3-way match has nothing to compare the invoice with.', 'Die Buchung, die sagt: Die Ware ist da, und zwar in dieser Menge. Ohne sie fehlt dem 3-Wege-Abgleich der Vergleich zur Rechnung.')(c)] },
  spend: { title: ['Spend area', 'Warengruppe'], text: (c) => [T('What was bought, grouped by kind: packaging, additives, logistics and so on. The data calls it "spend area".', 'Was eingekauft wurde, nach Art sortiert: Verpackung, Additive, Logistik und so weiter. In den Daten heißt sie „spend area“.')(c)] },
}

/** Kinds of items a definition counts. A visitor's file may have none of them. */
const KINDS: Record<string, Filter> = {
  consignment: [{ by: 'type', is: ['Consignment'] }],
  subcontracting: [{ by: 'type', is: ['Subcontracting'] }],
  framework: [{ by: 'document', is: ['Framework order'] }],
  match: [{ by: 'flow', is: ['3-way, invoice before GR', '3-way, invoice after GR'] }],
  grbased: [{ by: 'flow', is: ['3-way, invoice after GR'] }],
}

export function define(c: Ctx, s: Extract<Step, { kind: 'define' }>): Piece {
  const t = TERMS[s.term] ?? TERMS.p2p
  const [head, ...rest] = t.text(c)
  const kind = KINDS[s.term]
  const gap = t.see ? cannot(c, { kind: 'count', measure: t.see, stat: 'count', where: [] }) : null
  const none = !!kind && (!c.items.dims[(kind[0] as { by: 'type' }).by] || !run(c.items, { measure: 'items', stat: 'count', where: kind }))
  const day = s.sameDay && t.sameDay ? say(t.sameDay, c.lang) : null
  if (gap || none) return { headline: head, body: gap ? [gap.headline] : [], next: gap?.next ?? asks(c.lang, 'biggest') }
  return {
    headline: day ? [day] : head,
    body: day ? [head, ...rest.slice(1)] : rest,
    picture: t.see && t.see in BIT ? linePicture(c, { only: t.see as 'changed' }) : t.see === 'problem' ? linePicture(c) : undefined,
    next: t.see && t.see !== 'order_paid' && t.see !== 'clean' && t.see !== 'blocked' ? [askWhy(t.see, [], c.lang), askAverage(t.see, c.lang)] : asks(c.lang, t.see === 'order_paid' ? 'slowest' : 'biggest', 'first'),
  }
}

// ---- About the app, the data and the author

type About = (c: Ctx, of?: string, n?: number) => Partial<Piece> & { headline: Rich }
interface Said {
  h: string
  b?: string[]
  /** What to say instead where the server has no language model. */
  off?: { h?: string; b: string[] }
}
const said = (en: Said, de: Said, next: (keyof typeof ASK)[], extra?: 'author' | 'file'): About => (c) => {
  const it = c.lang === 'de' ? de : en
  const x = modelThere() ? it : { ...it, ...it.off }
  return { headline: [x.h], body: (x.b ?? []).map((t) => [t]), next: asks(c.lang, ...next), extra }
}

const FACT = (c: Ctx, k: number) => say(AUTHOR.facts[k][1], c.lang)
const LINE = (c: Ctx, k: number) => `${say(AUTHOR.facts[k][0], c.lang)}: ${FACT(c, k)}.`

/** Reasons to talk to the author, each of which can be checked. Without a number it is three. */
function reasons(c: Ctx, n = 3): Partial<Piece> & { headline: Rich } {
  const de = c.lang === 'de'
  const list: [Rich, Rich][] = [
    [
      ['This app is the proof: raw data loaded with Python and SQL, tested tables in dbt and DuckDB, an analysis that finds causes, and an interface people can use. All built alone, and the code is public on GitHub.'],
      ['Diese App ist der Beleg: Rohdaten mit Python und SQL geladen, geprüfte Tabellen in dbt und DuckDB, eine Analyse, die Ursachen findet, und eine Oberfläche, die man bedienen kann. Alles allein gebaut, der Code steht offen auf GitHub.'],
    ],
    [
      ['The background joins business and IT: a B.A. in Industrial Management (rank 4 of 69), now an M.Sc. in International Information Systems at FAU Erlangen-Nürnberg, with SQL and Excel at LPBank and Power BI in a student organisation before that.'],
      ['Betriebswirtschaft und IT kommen zusammen: ein B.A. in Industrial Management (Platz 4 von 69), jetzt der M.Sc. International Information Systems an der FAU Erlangen-Nürnberg, davor SQL und Excel bei der LPBank und Power BI in einer Studierendenorganisation.'],
    ],
    [r`${say(AUTHOR.when, 'en')}.`, r`${say(AUTHOR.when, 'de')}.`],
  ]
  const said1 = list.slice(0, Math.max(1, Math.min(n, list.length))).map((x) => (de ? x[1] : x[0]))
  return {
    headline: de ? [`${cap(c.f.word(said1.length))} ${said1.length === 1 ? 'Grund, der sich' : 'Gründe, die sich'} nachprüfen ${said1.length === 1 ? 'lässt' : 'lassen'}:`] : [`${cap(c.f.word(said1.length))} ${said1.length === 1 ? 'reason you can' : 'reasons you can'} check:`],
    body: [...said1.map((x, k): Rich => (said1.length > 1 ? [`${k + 1}. `, ...x] : x)), ...(said1.length < 3 ? [[`${say(AUTHOR.when, c.lang)}.`]] : [])],
    extra: 'author',
    next: asks(c.lang, 'who_made', 'how_made'),
  }
}

export const ABOUT: Record<string, About> = {
  author: (c) => ({
    headline: c.lang === 'de' ? r`${AUTHOR.name} hat diese App gebaut, allein, vom Rohdatensatz bis zur Oberfläche.` : r`${AUTHOR.name} built this app alone, from the raw data to the interface.`,
    body: [r`${say(AUTHOR.study, c.lang)}. ${say(AUTHOR.wants, c.lang)}. ${say(AUTHOR.when, c.lang)}.`, ...AUTHOR.facts.map((_, k): Rich => [LINE(c, k)])],
    extra: 'author',
    next: asks(c.lang, 'how_made', 'source'),
  }),
  hire: (c, of, n) => of === 'why' ? reasons(c, n) : ({
    headline: c.lang === 'de' ? r`${say(AUTHOR.wants, 'de')}. ${say(AUTHOR.when, 'de')}.` : r`${say(AUTHOR.wants, 'en')}. ${say(AUTHOR.when, 'en')}.`,
    body: [c.lang === 'de' ? r`Am schnellsten geht es per E-Mail an ${AUTHOR.email} oder über LinkedIn.` : r`The quickest way is an email to ${AUTHOR.email} or a message on LinkedIn.`],
    extra: 'author',
    next: asks(c.lang, 'who_made', 'how_made'),
  }),
  contact: (c) => ({
    headline: c.lang === 'de' ? r`Schreiben Sie an ${AUTHOR.email} oder melden Sie sich über LinkedIn.` : r`Write to ${AUTHOR.email} or send a message on LinkedIn.`,
    body: [r`${say(AUTHOR.wants, c.lang)}. ${say(AUTHOR.when, c.lang)}.`],
    extra: 'author',
    next: asks(c.lang, 'who_made', 'how_made'),
  }),
  education: (c) => ({
    headline: c.lang === 'de' ? r`${FACT(c, 2)}. Jetzt: ${say(AUTHOR.study, 'de')}.` : r`${FACT(c, 2)}. Now: ${say(AUTHOR.study, 'en')}.`,
    body: [r`${LINE(c, 1)}`, r`${LINE(c, 3)}`],
    extra: 'author',
    next: asks(c.lang, 'who_made', 'how_made'),
  }),
  languages: (c) => ({ headline: r`${FACT(c, 3)}.`, body: [r`${LINE(c, 0)}`], extra: 'author', next: asks(c.lang, 'who_made', 'how_made') }),
  experience: (c) => ({ headline: r`${FACT(c, 1)}.`, body: [r`${LINE(c, 0)}`, r`${LINE(c, 2)}`], extra: 'author', next: asks(c.lang, 'who_made', 'how_made') }),
  skills: (c, of) => {
    const list = `${say(AUTHOR.facts[0][1], c.lang)}, ${say(AUTHOR.facts[1][1], c.lang)}`
    const known = of ? list.toLowerCase().includes(of.toLowerCase()) : undefined
    const de = c.lang === 'de'
    return {
      headline: known === undefined ? r`${FACT(c, 0)}.` : known ? (de ? r`Ja, ${of!} gehört dazu.` : r`Yes, ${of!} is on the list.`) : de ? r`${of!} ist nicht angegeben.` : r`${of!} is not listed.`,
      body: [...(known === undefined ? [] : [r`${LINE(c, 0)}`]), r`${LINE(c, 1)}`],
      extra: 'author',
      next: asks(c.lang, 'who_made', 'how_made'),
    }
  },
  benefit: (c) => {
    const de = c.lang === 'de'
    return {
      headline: [
        de
          ? 'Mit Ihren eigenen Bestelldaten zeigt die App dasselbe für Ihren Einkauf: was schiefgeht, bei wem es sich häuft und was am meisten bringt.'
          : 'With your own order data the app shows the same for your purchasing: what goes wrong, where it piles up and which change helps most.',
      ],
      body: [
        de
          ? 'Ausprobieren können Sie das sofort: Ziehen Sie eine Excel- oder CSV-Datei auf diese Seite, zum Beispiel eine Bestellentwicklung aus SAP. Sie bleibt auf Ihrem Gerät.'
          : 'You can try that right away: drop an Excel or CSV file on this page, for example an order history from SAP. It stays on your device.',
        de
          ? 'Dieselbe Arbeit macht Pho Duc Gia Bao auch bei Ihnen: Daten holen und prüfen, die richtigen Fragen stellen und das Ergebnis so zeigen, dass es jeder versteht.'
          : 'Pho Duc Gia Bao would do the same work for you: get the data and check it, ask the right questions and show the result so that everybody understands it.',
        `${say(AUTHOR.when, c.lang)}. ${AUTHOR.email}`,
      ].map((x): Rich => [x]),
      extra: 'author',
      next: asks(c.lang, 'own', 'who_made'),
    }
  },
  whyhire: (c) => ({
    headline: [c.lang === 'de' ? 'Diese App ist die Arbeitsprobe: Rohdaten, SQL, Analyse und Oberfläche, alles von einer Person.' : 'This app is the work sample: raw data, SQL, analysis and interface, all by one person.'],
    body: [
      ...[0, 1, 2].map((k): Rich => [LINE(c, k)]),
      c.lang === 'de' ? r`${say(AUTHOR.when, 'de')}. Den Rest klärt am besten ein Gespräch: ${AUTHOR.email}.` : r`${say(AUTHOR.when, 'en')}. The rest is best settled in a conversation: ${AUTHOR.email}.`,
    ],
    extra: 'author',
    next: asks(c.lang, 'how_made', 'who_made'),
  }),
  cv: (c) => ({
    headline: [c.lang === 'de' ? 'Der Lebenslauf ist nicht Teil dieser App. Am schnellsten kommt er per E-Mail.' : 'The CV is not part of this app. The quickest way to get it is an email.'],
    body: [c.lang === 'de' ? r`${AUTHOR.email}. Das Wichtigste vorab: ${say(AUTHOR.study, 'de')}.` : r`${AUTHOR.email}. The short version: ${say(AUTHOR.study, 'en')}.`, ...[2, 1, 0].map((k): Rich => [LINE(c, k)])],
    extra: 'author',
    next: asks(c.lang, 'who_made', 'how_made'),
  }),
  /** Private things an applicant need not put on a public page. */
  unlisted: (c, of) => {
    const de = c.lang === 'de'
    return {
      headline:
        of === 'phone'
          ? [de ? 'Eine Telefonnummer ist hier nicht angegeben. Am schnellsten geht es per E-Mail oder über LinkedIn.' : 'No phone number is given here. An email or a message on LinkedIn is the quickest way.']
          : of === 'place'
            ? de
              ? r`${AUTHOR.name} studiert an der FAU Erlangen-Nürnberg. Ein Wohnort ist hier nicht angegeben.`
              : r`${AUTHOR.name} studies at FAU Erlangen-Nürnberg. A home address is not given here.`
            : [de ? 'Das ist hier nicht angegeben. Am besten fragen Sie direkt.' : 'That is not given here. The best way is to ask directly.'],
      body: [r`${AUTHOR.email}`, r`${say(AUTHOR.wants, c.lang)}. ${say(AUTHOR.when, c.lang)}.`],
      extra: 'author',
      next: asks(c.lang, 'who_made', 'how_made'),
    }
  },
  interview: (c) => ({
    headline: [c.lang === 'de' ? 'Das ist eine gute Frage für ein Vorstellungsgespräch.' : 'That is a good question for an interview.'],
    body: [c.lang === 'de' ? r`${AUTHOR.name} antwortet am besten selbst: ${AUTHOR.email} oder LinkedIn. ${say(AUTHOR.when, 'de')}.` : r`${AUTHOR.name} can answer it best: ${AUTHOR.email} or LinkedIn. ${say(AUTHOR.when, 'en')}.`],
    extra: 'author',
    next: asks(c.lang, 'who_made', 'how_made'),
  }),
  worktime: said(
    { h: 'How long it took is not given here. What you can see is every single change: the history of the code is public on GitHub.' },
    { h: 'Wie lange es gedauert hat, ist hier nicht angegeben. Sehen können Sie aber jede einzelne Änderung: Die Geschichte des Codes liegt offen auf GitHub.' },
    ['how_made', 'who_made'], 'author',
  ),
  salary: (c) => ({
    headline: [c.lang === 'de' ? 'Ein Gehaltswunsch ist hier nicht angegeben. Am besten fragen Sie direkt.' : 'No salary is given here. The best way is to ask directly.'],
    body: [c.lang === 'de' ? r`${say(AUTHOR.wants, 'de')}. ${say(AUTHOR.when, 'de')}. Am schnellsten geht es per E-Mail an ${AUTHOR.email}.` : r`${say(AUTHOR.wants, 'en')}. ${say(AUTHOR.when, 'en')}. The quickest way is an email to ${AUTHOR.email}.`],
    extra: 'author',
    next: asks(c.lang, 'who_made', 'how_made'),
  }),
  code: (c) => ({
    headline: c.lang === 'de' ? r`Der ganze Code liegt offen auf GitHub: ${AUTHOR.repo.replace('https://', '')}` : r`All of the code is public on GitHub: ${AUTHOR.repo.replace('https://', '')}`,
    body: [
      [c.lang === 'de' ? 'Dort finden Sie die Datenpipeline in Python, die dbt-Modelle mit ihren Tests, die Weboberfläche und den Server. Wer eine Zahl antippt, kommt von dort direkt zu dem Modell, aus dem sie stammt. Der Code steht unter der MIT-Lizenz.' : 'It holds the data pipeline in Python, the dbt models with their tests, the web interface and the server. Tap any number and you get a link to the model it comes from. The code is under the MIT licence.'],
    ],
    extra: 'author',
    next: asks(c.lang, 'how_made', 'numbers'),
  }),
  people: (c) => {
    const o = c.facts?.overview
    const d = c.facts?.duties
    const de = c.lang === 'de'
    return {
      headline: o
        ? de
          ? r`Im Protokoll kommen ${c.f.int(o.n_people)} Personen vor, alle nur als anonyme Nummer.`
          : r`${c.f.int(o.n_people)} people appear in the log, all of them only as anonymous numbers.`
        : [de ? 'Wie viele Personen in Ihrer Datei vorkommen, zählt die App nicht.' : 'The app does not count the people in your file.'],
      body: [
        ...(d ? [de ? r`${c.f.int(d.people)} von ihnen haben mindestens einmal zwei Aufgaben erledigt, die in verschiedene Hände gehören. Das betrifft ${shown(c, 'duties', 'count')} Positionen.` : r`${c.f.int(d.people)} of them did two jobs at least once that belong in different hands. That affects ${shown(c, 'duties', 'count')} items.`] : []),
        [de ? 'Einzelne Beschäftigte zeigt die App nie, auch nicht als Nummer. Solche Auswertungen brauchen in Deutschland in der Regel die Zustimmung des Betriebsrats.' : 'The app never shows a single employee, not even as a number. In Germany, such reports usually need the works council.'],
      ],
      next: [askMost('duties', 'area', c.lang), ...asks(c.lang, 'duties')],
    }
  },
  excluded: (c) => {
    const n = c.facts?.overview.n_items_excluded_bad_dates ?? 0
    const all = c.items.n + n
    const de = c.lang === 'de'
    return {
      headline: de
        ? r`Ausgeschlossen sind nur ${c.f.int(n)} von ${c.f.int(all)} Positionen. Zu ihnen gehört ein Schritt mit einem unmöglichen Datum, etwa aus dem Jahr 1948 oder 2020.`
        : r`Only ${c.f.int(n)} of ${c.f.int(all)} items are left out: one of their steps has an impossible date, such as 1948 or 2020.`,
      body: [
        [de ? 'Sonst würde eine Rechnung von 1948 als „70 Jahre zu früh“ zählen. Gültig ist, was zwischen dem 1. Januar 2017 und dem 31. Januar 2019 liegt; alles andere bleibt, wie es ist, auch Ausreißer.' : 'Otherwise an invoice from 1948 would count as “70 years too early”. Dates between 1 January 2017 and 31 January 2019 are valid; everything else stays as it is, outliers included.'],
      ],
      next: asks(c.lang, 'source', 'numbers'),
    }
  },
  runs: said(
    { h: 'In your browser. The server only delivers the page and the data; every question is counted on your device.', b: ['That is why an answer takes a moment on an old phone and works even when the connection drops.', 'Only the language model runs elsewhere, at Cloudflare. It works out what a question means but never counts anything.'], off: { b: ['That is why an answer takes a moment on an old phone and works even when the connection drops.'] } },
    { h: 'In Ihrem Browser. Der Server liefert nur die Seite und die Daten, gezählt wird bei jeder Frage auf Ihrem Gerät.', b: ['Deshalb dauert eine Antwort auf einem alten Handy einen Moment, und sie kommt auch, wenn die Verbindung abbricht.', 'Nur das Sprachmodell läuft woanders, bei Cloudflare. Es deutet Fragen, zählt aber nie etwas.'], off: { b: ['Deshalb dauert eine Antwort auf einem alten Handy einen Moment, und sie kommt auch, wenn die Verbindung abbricht.'] } },
    ['how_made', 'numbers'],
  ),
  tracked: said(
    { h: 'No. This page has no cookies, no tracking and no account, so nobody is told that you were here or what you looked at.', b: ['Like any web server, this one sees your IP address. It runs at Google Cloud in Frankfurt, where such technical logs are deleted after 30 days.', 'Your browser remembers the language, the colours and whether the language model may help. That stays on your device.'], off: { b: ['Like any web server, this one sees your IP address. It runs at Google Cloud in Frankfurt, where such technical logs are deleted after 30 days.', 'Your browser remembers the language and the colours. That stays on your device.'] } },
    { h: 'Nein. Diese Seite hat keine Cookies, kein Tracking und kein Konto. Niemand erfährt, dass Sie hier waren oder was Sie angesehen haben.', b: ['Wie jeder Webserver sieht auch dieser Ihre IP-Adresse. Er steht bei Google Cloud in Frankfurt, wo solche technischen Protokolle nach 30 Tagen gelöscht werden.', 'Ihr Browser merkt sich die Sprache, die Farben und ob das Sprachmodell helfen darf. Das bleibt auf Ihrem Gerät.'], off: { b: ['Wie jeder Webserver sieht auch dieser Ihre IP-Adresse. Er steht bei Google Cloud in Frankfurt, wo solche technischen Protokolle nach 30 Tagen gelöscht werden.', 'Ihr Browser merkt sich die Sprache und die Farben. Das bleibt auf Ihrem Gerät.'] } },
    ['privacy', 'upload'],
  ),
  system: (c) => ({
    headline: c.lang === 'de' ? ['Aus welchem ERP-System das Protokoll stammt, ist nicht veröffentlicht.'] : ['Which ERP system the log comes from is not published.'],
    body: [
      c.lang === 'de'
        ? r`Die Schritte sind die üblichen: Bestellung, Wareneingang, Rechnung, Ausgleich. Zu jeder Zahl zeigt die App, in welchen SAP-Tabellen man sie finden würde (EKKO, EKPO, EKBE, RSEG, BSAK).`
        : r`The steps are the usual ones: order, goods receipt, invoice, clearing. For every number the app shows in which SAP tables one would find it (EKKO, EKPO, EKBE, RSEG, BSAK).`,
      c.lang === 'de' ? r`Eine eigene SAP-Liste können Sie direkt öffnen, zum Beispiel die Bestellentwicklung (EKBE).` : r`You can open an SAP list of your own, for example the order history (EKBE).`,
    ],
    next: asks(c.lang, 'source', 'own'),
  }),
  sapskill: (c) => ({
    headline: c.lang === 'de' ? ['SAP-Berufserfahrung ist nicht angegeben.'] : ['SAP work experience is not listed.'],
    body: [
      c.lang === 'de'
        ? r`Was die App zeigt: Prozesswissen von der Bestellung bis zur Zahlung, die SAP-Tabellen dahinter (EKKO, EKPO, EKBE, RSEG, BSAK) und SQL dazu. Eine EKBE-Liste mit deutschen Spaltentiteln liest die App direkt ein.`
        : r`What the app does show: how a purchase runs from order to payment, the SAP tables behind it (EKKO, EKPO, EKBE, RSEG, BSAK) and the SQL for them. The app reads an EKBE list directly, also with German column titles.`,
      [LINE(c, 0)],
    ],
    extra: 'author',
    next: asks(c.lang, 'who_made'),
  }),
  source: (c) => {
    const d = c.facts?.dataset
    const o = c.facts?.overview
    const de = c.lang === 'de'
    return {
      headline: de ? ['Echte Daten: die BPI Challenge 2019, der Einkauf eines großen Farben- und Lackherstellers aus den Niederlanden.'] : ['Real data: the BPI Challenge 2019, the purchasing log of a large coatings and paints company in the Netherlands.'],
      body: [
        de
          ? r`Veröffentlicht von ${d?.author ?? 'Boudewijn van Dongen'} bei ${d?.publisher ?? '4TU.ResearchData'}, Lizenz ${d?.licence ?? 'CC BY 4.0'} (${link(`doi:${d?.doi ?? ''}`, DATA)}). Namen von Lieferanten und Personen sind anonymisiert, Beträge sind mit einem unbekannten Faktor skaliert.`
          : r`Published by ${d?.author ?? 'Boudewijn van Dongen'} at ${d?.publisher ?? '4TU.ResearchData'}, licence ${d?.licence ?? 'CC BY 4.0'} (${link(`doi:${d?.doi ?? ''}`, DATA)}). The names of vendors and people are anonymised, and the amounts are scaled by an unknown factor.`,
        ...(o
          ? [
              de
                ? r`Die App nutzt ${shown(c, 'items', 'count')} Positionen aus ${c.f.int(o.n_purchase_orders)} Bestellungen von 2018 und ${c.f.int(o.n_events)} Schritte dazu; das Protokoll endet im Januar 2019. ${c.f.int(o.n_items_excluded_bad_dates)} Positionen mit unmöglichen Datumsangaben sind ausgeschlossen.`
                : r`The app uses ${shown(c, 'items', 'count')} items from ${c.f.int(o.n_purchase_orders)} orders placed in 2018, with ${c.f.int(o.n_events)} steps; the log ends in January 2019. ${c.f.int(o.n_items_excluded_bad_dates)} items with impossible dates are left out.`,
            ]
          : []),
      ],
      next: asks(c.lang, 'euros', 'who_made'),
    }
  },
  age: said(
    { h: 'The orders are from 2018, and the log follows them until January 2019.', b: ['It is a published data set, so it does not get any newer. That does not matter for what it shows: how purchases leave the straight line, and how to find out why.', 'With a file of your own the app shows your current numbers.'] },
    { h: 'Die Bestellungen sind aus 2018, das Protokoll verfolgt sie bis Januar 2019.', b: ['Es ist ein veröffentlichter Datensatz, neuer wird er nicht. Für das, was er zeigt, spielt das keine Rolle: wie Einkäufe aus der Reihe tanzen und wie man herausfindet, warum.', 'Mit einer eigenen Datei zeigt die App Ihre aktuellen Zahlen.'] },
    ['source', 'own'],
  ),
  anonymous: said(
    { h: 'Vendors and people are anonymous. The data only has numbers such as vendorID_0136, and the amounts are scaled by an unknown factor.', b: ['That was done before publication. This app goes one step further and never shows single employees, not even their numbers.'] },
    { h: 'Lieferanten und Personen sind anonym. In den Daten stehen nur Nummern wie vendorID_0136, und die Beträge sind mit einem unbekannten Faktor skaliert.', b: ['Das ist vor der Veröffentlichung passiert. Die App geht noch einen Schritt weiter und zeigt einzelne Beschäftigte gar nicht, auch nicht als Nummer.'] },
    ['source', 'euros'],
  ),
  download: (c) => {
    const d = c.facts?.dataset
    return {
      headline: c.lang === 'de' ? r`Ja, die Daten sind öffentlich: BPI Challenge 2019 bei ${d?.publisher ?? '4TU.ResearchData'}, Lizenz ${d?.licence ?? 'CC BY 4.0'}.` : r`Yes, the data is public: BPI Challenge 2019 at ${d?.publisher ?? '4TU.ResearchData'}, licence ${d?.licence ?? 'CC BY 4.0'}.`,
      body: [c.lang === 'de' ? r`Zu finden unter ${link(`doi:${d?.doi ?? ''}`, DATA)}. Der Code auf GitHub lädt die Datei selbst, prüft sie und rechnet alles neu.` : r`You find it at ${link(`doi:${d?.doi ?? ''}`, DATA)}. The code on GitHub downloads the file itself, checks it and computes everything again.`],
      next: asks(c.lang, 'source', 'how_made'),
    }
  },
  company: said(
    { h: 'A large coatings and paints company in the Netherlands. Its name was not published.', b: ['The data set comes from the BPI Challenge 2019, a yearly contest for people who analyse business processes. Vendors and people are anonymised as well.'] },
    { h: 'Ein großer Farben- und Lackhersteller aus den Niederlanden. Der Name wurde nicht veröffentlicht.', b: ['Der Datensatz stammt aus der BPI Challenge 2019, einem jährlichen Wettbewerb für die Analyse von Geschäftsprozessen. Auch Lieferanten und Personen sind anonymisiert.'] },
    ['source', 'biggest'],
  ),
  money: said(
    { h: 'No. The amounts in the data were scaled by an unknown factor before publication, so they are neither euros nor any other currency.', b: ['That is why this app shows shares and counts, but never a sum of money and never a saving in euros.'] },
    { h: 'Nein. Die Beträge in den Daten wurden vor der Veröffentlichung mit einem unbekannten Faktor skaliert, es sind also weder Euro noch eine andere Währung.', b: ['Deshalb zeigt die App Anteile und Anzahlen, aber nie eine Geldsumme und nie eine Ersparnis in Euro.'] },
    ['value', 'first'],
  ),
  numbers: said(
    { h: 'The app counts every number itself, item by item. The AI never produces a number.', b: ['A question is turned into a query, the query runs on the items in your browser, and the AI only helps to understand the question and to phrase longer texts. A sentence whose number is not in the data is left out.', 'Tap any number to see its definition, the SQL and the raw rows behind it. The same SQL is run against the database in the project’s tests.'], off: { h: 'The app counts every number itself, item by item. No AI is involved.', b: ['A question is turned into a query, and the query runs on the items in your browser.', 'Tap any number to see its definition, the SQL and the raw rows behind it. The same SQL is run against the database in the project’s tests.'] } },
    { h: 'Die App zählt jede Zahl selbst, Position für Position. Die KI erzeugt keine Zahlen.', b: ['Aus einer Frage wird eine Abfrage, und die läuft in Ihrem Browser über die einzelnen Positionen. Die KI hilft nur, die Frage zu verstehen und längere Texte zu formulieren. Ein Satz, dessen Zahl nicht in den Daten steht, fällt weg.', 'Ein Klick auf eine Zahl zeigt Definition, SQL und die Zeilen dahinter. Dasselbe SQL läuft in den Tests des Projekts gegen die Datenbank.'], off: { h: 'Die App zählt jede Zahl selbst, Position für Position. Eine KI ist nicht beteiligt.', b: ['Aus einer Frage wird eine Abfrage, und die läuft in Ihrem Browser über die einzelnen Positionen.', 'Ein Klick auf eine Zahl zeigt Definition, SQL und die Zeilen dahinter. Dasselbe SQL läuft in den Tests des Projekts gegen die Datenbank.'] } },
    ['source', 'privacy'],
  ),
  tested: said(
    { h: 'The numbers are worked out twice: by this page and by SQL in the database. Automatic tests compare the two.', b: ['You can check them yourself: tap any number to see its definition, the SQL and the raw rows behind it.', 'What cannot be proved from the data, such as a cause, is marked as a guess.'] },
    { h: 'Die Zahlen werden zweimal berechnet: von dieser Seite und mit SQL in der Datenbank. Automatische Tests vergleichen beide.', b: ['Prüfen können Sie das selbst: Ein Klick auf eine Zahl zeigt Definition, SQL und die Zeilen dahinter.', 'Was sich aus den Daten nicht beweisen lässt, etwa eine Ursache, ist als Vermutung gekennzeichnet.'] },
    ['numbers', 'source'],
  ),
  dots: (c) => ({
    headline: [c.lang === 'de' ? 'Jeder Punkt ist eine Bestellposition. Die Farbe zeigt, warum sie aus der Reihe tanzt.' : 'Every dot is one item on a purchase order. The colour shows why it stepped out of line.'],
    body: [
      [c.lang === 'de' ? 'Pink: nach der Bestellung korrigiert. Gelb: Rechnung vor der Bestellung. Blau: eine Person, zwei Aufgaben. Schwarz (auf der dunklen Seite weiß): bezahlt vor dem Wareneingang.' : 'Pink: corrected after ordering. Yellow: invoiced before the order. Blue: one person did two jobs. Black (white on the dark page): paid before the goods arrived.'],
      [c.lang === 'de' ? 'Graue Punkte sind ohne Problem durchgelaufen, von der Bestellung bis zur Zahlung. Tippen Sie einen Punkt an und sehen Sie, was mit ihm passiert ist.' : 'Grey dots went through without a problem, from the order to the payment. Tap a dot to see what happened to it.'],
    ],
    picture: linePicture(c),
    next: asks(c.lang, 'biggest', 'order'),
  }),
  still: said(
    { h: 'The dots rest when nobody touches the page for a while, to save your battery. Move the pointer and they walk on.', b: ['They also stand still when your device is set to less motion, or when it is too slow to draw them smoothly.'] },
    { h: 'Die Punkte machen Pause, wenn eine Weile niemand die Seite berührt. Das schont den Akku. Bewegen Sie den Zeiger, und sie laufen weiter.', b: ['Sie stehen auch still, wenn Ihr Gerät auf weniger Bewegung eingestellt ist oder zu langsam ist, um sie flüssig zu zeichnen.'] },
    ['biggest', 'how_made'],
  ),
  noise: (c) => {
    const de = c.lang === 'de'
    const big = c.items.n >= 100_000
    return {
      headline: big
        ? de
          ? r`Zufall ist bei ${c.f.int(c.items.n)} Positionen kaum das Problem. Schon ein Prozentpunkt Unterschied zwischen zwei großen Warengruppen ist viel zu groß, um Zufall zu sein.`
          : r`With ${c.f.int(c.items.n)} items, chance is hardly the problem. Even one percentage point between two big spend areas is far too much to be chance.`
        : [de ? 'Das hängt davon ab, wie viele Positionen hinter einer Quote stehen. Bei weniger als 30 ist vieles Zufall.' : 'That depends on how many items stand behind a rate. Below 30, a lot of it is chance.'],
      body: [
        [
          de
            ? 'Einen Signifikanztest rechnet die App nicht. Sie zeigt, wie groß ein Unterschied ist und wie viele Positionen dahinterstehen. Bei der Suche nach Ursachen lässt sie Gruppen mit weniger als 30 Positionen weg, weil deren Quoten durch Zufall stark schwanken.'
            : 'The app runs no significance test. It shows how big a difference is and how many items stand behind it. When it looks for causes it leaves out groups with fewer than 30 items, because their rates jump around by chance.',
        ],
        [de ? 'Und ein sicherer Unterschied ist noch keine Ursache: Die App vergleicht vergangene Bestellungen, ein Experiment hat niemand gemacht.' : 'And a solid difference is not yet a cause: the app compares past orders, nobody ran an experiment.'],
      ],
      next: asks(c.lang, 'waiting', 'numbers'),
    }
  },
  faster: said(
    { h: 'Probably, but the data cannot prove it. Long waits and corrections go together, and nothing here shows that one causes the other.', b: ['A likely reading is that quantity and price are not settled yet when the order is placed, and a long wait leaves more time for changes. If so, faster delivery would help, and settling both before ordering would help more.'] },
    { h: 'Vermutlich, beweisen können die Daten es aber nicht. Lange Wartezeiten und Korrekturen treten zusammen auf; dass das eine zum anderen führt, zeigen sie nicht.', b: ['Eine mögliche Erklärung: Menge und Preis stehen bei der Bestellung noch nicht fest, und je länger die Ware braucht, desto mehr ändert sich noch. Dann würde eine schnellere Lieferung helfen; noch mehr brächte es, beides vor der Bestellung zu klären.'] },
    ['first', 'waiting'],
  ),
  proof: said(
    { h: 'With a trial: change one thing with some vendors, leave the others as they are, and compare after a few months.', b: ['The log shows what goes together, such as long waits and corrections. It cannot show that one leads to the other.', 'What would also help: the reason for every change, the promised delivery date, and a conversation with the buyers. None of this is in the data.'] },
    { h: 'Mit einem Versuch: bei einigen Lieferanten eine Sache ändern, bei den anderen nichts, und nach ein paar Monaten vergleichen.', b: ['Das Protokoll zeigt, was zusammen auftritt, zum Beispiel lange Wartezeiten und Korrekturen. Dass das eine zum anderen führt, kann es nicht zeigen.', 'Helfen würden außerdem der Grund jeder Änderung, der zugesagte Liefertermin und ein Gespräch mit dem Einkauf. Nichts davon steht in den Daten.'] },
    ['waiting', 'first'],
  ),
  owner: (c) => ({
    headline: [c.lang === 'de' ? 'Das entscheiden Sie: Personen und Abteilungen stehen nicht in den Daten.' : 'That is yours to decide: the data names no people and no departments.'],
    guess: [
      c.lang === 'de'
        ? 'Üblich wäre: Der Einkauf der Warengruppe spricht mit den Lieferanten. Wer die Berechtigungen im ERP-System betreut, richtet die Regel ein, dass eine Person nicht beide Aufgaben übernimmt. Und die Kreditorenbuchhaltung hält Rechnungen an, zu denen es keine Bestellung gibt.'
        : 'What usually fits: the buyers of the spend area talk to the vendors. Whoever looks after the rights in the ERP system sets up the rule that one person cannot do both jobs. And accounts payable holds back invoices that have no order.',
    ],
    next: asks(c.lang, 'first', 'summary'),
  }),
  german: said(
    { h: 'It comes in English and in German. The switch is at the top of the page.', b: ['You can ask in either language; the answer comes in the language of the question.'] },
    { h: 'Es gibt sie auf Deutsch und auf Englisch. Umschalten können Sie oben auf der Seite.', b: ['Fragen können Sie in beiden Sprachen, die Antwort kommt in der Sprache der Frage.'] },
    ['biggest', 'who_made'],
  ),
  rebuild: said(
    { h: 'Clone the repository, install it, and run one command: make all. It downloads the raw log, builds the tables and works out every number again.', b: ['You need Python 3.11 or newer, and the download is about 730 MB. “make pack” and “make web” then build this app from the result.', 'Without the download, “make demo” runs the whole pipeline on a tiny test log. A workflow on GitHub does the full run too and fails if a single number differs from the published ones.'] },
    { h: 'Das Repository klonen, installieren und einen Befehl ausführen: make all. Er lädt das Rohprotokoll, baut die Tabellen und berechnet jede Zahl neu.', b: ['Nötig ist Python ab Version 3.11, der Download hat rund 730 MB. „make pack“ und „make web“ bauen aus dem Ergebnis dann diese App.', 'Ohne Download läuft mit „make demo“ die ganze Strecke auf einem winzigen Testprotokoll. Ein Workflow auf GitHub macht auch den vollen Lauf und schlägt fehl, wenn eine einzige Zahl von den veröffentlichten abweicht.'] },
    ['numbers', 'source'], 'author',
  ),
  columns: said(
    { h: 'An order number and a few dates are enough. Every further column makes one more check possible.', b: ['An event log needs one row per step: order or case number, name of the step, date. A table with one row per item needs the order number and, as far as you have them, the days of order, goods receipt, invoice and payment.', 'With the user of each step the app also checks segregation of duties; with vendor and spend area it shows where things go wrong. What the file cannot support is left out, and the app says so.'] },
    { h: 'Eine Bestellnummer und ein paar Datumsangaben reichen. Jede weitere Spalte macht eine Prüfung mehr möglich.', b: ['Ein Ereignisprotokoll braucht eine Zeile je Schritt: Bestell- oder Fallnummer, Name des Schritts, Datum. Eine Tabelle mit einer Zeile je Position braucht die Bestellnummer und, soweit vorhanden, die Datumsangaben zu Bestellung, Wareneingang, Rechnung und Zahlung.', 'Mit dem Benutzer je Schritt prüft die App auch die Funktionstrennung, mit Lieferant und Warengruppe zeigt sie, wo es hakt. Was die Datei nicht hergibt, lässt die App weg und sagt es.'] },
    ['own', 'upload'], 'file',
  ),
  badfile: said(
    { h: 'It reads what it can and tells you what it could not. Nothing is dropped silently.', b: ['Rows without an order number or with a date it cannot read are counted and listed under “How the file was read”. If a column is missing, the checks that need it are left out, and the app names them.', 'If it is unclear what a column means, or whether 03/04 is March or April, it asks you, three questions at most.'] },
    { h: 'Sie liest, was lesbar ist, und sagt, was nicht ging. Stillschweigend fällt nichts weg.', b: ['Zeilen ohne Bestellnummer oder mit einem unlesbaren Datum werden gezählt und stehen unter „So wurde die Datei gelesen“. Fehlt eine Spalte, entfallen die Prüfungen, die sie brauchen, und die App nennt sie.', 'Ist unklar, was eine Spalte bedeutet oder ob 03/04 März oder April meint, fragt die App nach, höchstens dreimal.'] },
    ['own', 'upload'], 'file',
  ),
  next: said({ h: 'What would you like to know next?' }, { h: 'Was möchten Sie als Nächstes wissen?' }, ['biggest', 'first', 'surprise', 'who_made']),
  model: said(
    { h: `${MODEL.name}, an open language model by ${MODEL.maker}, running at ${MODEL.host}. It never produces a number.`, b: ['It helps to understand questions the app cannot read on its own, and to phrase longer texts. Every number is counted by the app; a sentence whose number is not in the data is left out.', 'Questions the app knows well do not need it: the app understands them on your device.'], off: { h: 'This app works without an AI model: it reads your question by fixed rules, on your device, and counts every number itself.', b: ['Where it is not sure how a question was meant, it says how it has read it.'] } },
    { h: `${MODEL.name}, ein offenes Sprachmodell von ${MODEL.maker}, betrieben bei ${MODEL.host}. Zahlen erzeugt es nie.`, b: ['Es hilft, Fragen zu verstehen, die die App allein nicht deuten kann, und längere Texte zu formulieren. Jede Zahl zählt die App selbst; ein Satz, dessen Zahl nicht in den Daten steht, fällt weg.', 'Fragen, die die App gut kennt, brauchen es nicht: Die App versteht sie auf Ihrem Gerät.'], off: { h: 'Diese App arbeitet ohne KI-Modell: Sie liest Ihre Frage nach festen Regeln, auf Ihrem Gerät, und zählt jede Zahl selbst.', b: ['Wo sie nicht sicher ist, wie eine Frage gemeint war, sagt sie, wie sie sie verstanden hat.'] } },
    ['numbers', 'privacy'],
  ),
  asked: said(
    { h: 'Questions the app knows well are answered on your device. For all others it asks a language model what you mean. The model gets the wording of your question, but nothing about you.', b: [`The first time, the app asks for your permission. The model runs at ${MODEL.host}, which says it neither stores such questions nor trains with them. The app keeps no list of questions either, and you can switch the model off next to the question field.`, 'With your own file open, no question is ever sent.'], off: { h: 'Your questions stay on your device. The app reads and answers them in your browser.', b: ['The app keeps no list of questions, and nothing is sent.'] } },
    { h: 'Fragen, die die App gut kennt, beantwortet sie auf Ihrem Gerät. Bei allen anderen fragt sie ein Sprachmodell, was gemeint ist. Es bekommt den Wortlaut Ihrer Frage, aber nichts über Sie.', b: [`Beim ersten Mal bittet die App Sie um Erlaubnis. Das Modell läuft bei ${MODEL.host}. Dort werden solche Fragen nach eigener Aussage weder gespeichert noch zum Training genutzt. Auch die App führt keine Liste der Fragen, und Sie können das Modell neben dem Fragefeld abschalten.`, 'Ist eine eigene Datei geöffnet, wird gar keine Frage gesendet.'], off: { h: 'Ihre Fragen bleiben auf Ihrem Gerät. Die App liest und beantwortet sie in Ihrem Browser.', b: ['Die App führt keine Liste der Fragen, und gesendet wird nichts.'] } },
    ['upload', 'numbers'],
  ),
  gdpr: said(
    { h: 'The app needs no personal data: no account, no cookies, no visitor tracking, and your file stays on your device.', b: ['The purchases shown at the start come from a public data set, anonymised and free to use (CC BY 4.0). Single employees are never shown. In Germany, reports on single employees usually need the works council.', `A question only goes to a language model at ${MODEL.host} if you allow it and the app does not know it well; you can switch that off at any time. Whether your own company may use the app is for its data protection officer to say.`], off: { b: ['The purchases shown at the start come from a public data set, anonymised and free to use (CC BY 4.0). Single employees are never shown. In Germany, reports on single employees usually need the works council.', 'Your questions stay on your device as well. Whether your own company may use the app is for its data protection officer to say.'] } },
    { h: 'Die App braucht keine personenbezogenen Daten: kein Konto, keine Cookies, kein Besucher-Tracking, und Ihre Datei bleibt auf Ihrem Gerät.', b: ['Die anfangs gezeigten Einkäufe stammen aus einem öffentlichen Datensatz, anonymisiert und frei nutzbar (CC BY 4.0). Einzelne Beschäftigte zeigt die App nie. Auswertungen über einzelne Beschäftigte brauchen in Deutschland in der Regel die Zustimmung des Betriebsrats.', `Eine Frage geht nur dann an ein Sprachmodell bei ${MODEL.host}, wenn Sie es erlauben und die App sie nicht gut kennt; das lässt sich jederzeit abschalten. Ob Ihr Unternehmen die App nutzen darf, klärt Ihr Datenschutzbeauftragter.`], off: { b: ['Die anfangs gezeigten Einkäufe stammen aus einem öffentlichen Datensatz, anonymisiert und frei nutzbar (CC BY 4.0). Einzelne Beschäftigte zeigt die App nie. Auswertungen über einzelne Beschäftigte brauchen in Deutschland in der Regel die Zustimmung des Betriebsrats.', 'Auch Ihre Fragen bleiben auf Ihrem Gerät. Ob Ihr Unternehmen die App nutzen darf, klärt Ihr Datenschutzbeauftragter.'] } },
    ['upload', 'privacy'],
  ),
  limits: said(
    { h: 'Counting is its strong side. Take care with three things: causes, what-if results, and how the app read your question.', b: ['Causes: the log shows what happened and what goes together, never why somebody did it. The app marks such conclusions as a guess.', 'What-if results are a calculation on past orders. They assume that a measure works fully, or as far as you say.', 'And the app can misread a question. Tap any number to see its definition, the SQL and the rows it counted: if that is not what you meant, the answer is not either.'] },
    { h: 'Zählen kann die App gut. Vorsicht ist bei drei Dingen geboten: Ursachen, Was-wäre-wenn-Ergebnissen und der Deutung Ihrer Frage.', b: ['Ursachen: Das Protokoll zeigt, was passiert ist und was zusammen auftritt, aber nie, warum jemand etwas getan hat. Solche Schlüsse kennzeichnet die App als Vermutung.', 'Was-wäre-wenn-Ergebnisse sind eine Rechnung mit vergangenen Bestellungen. Sie nehmen an, dass eine Maßnahme ganz wirkt oder so weit, wie Sie es angeben.', 'Und die App kann eine Frage falsch verstehen. Ein Klick auf eine Zahl zeigt Definition, SQL und die gezählten Zeilen: Ist das nicht, was Sie meinten, passt auch die Antwort nicht.'] },
    ['numbers', 'source'],
  ),
  price: said(
    { h: 'Nothing. The app is free, and it needs no account.', b: ['The code is open on GitHub, and the data is public.'] },
    { h: 'Nichts. Die App ist kostenlos und braucht kein Konto.', b: ['Der Code liegt offen auf GitHub, und die Daten sind öffentlich.'] },
    ['own', 'who_made'],
  ),
  privacy: said(
    { h: 'Your file never leaves your device. It is read and analysed in your browser and gone when you close the tab.', b: ['Questions the app knows well are answered on your device too. For all others it asks a language model at Cloudflare what you mean, and sends it the wording of your question. You decide the first time, and you can switch it off.', 'With your own file open, no question is ever sent. There are no cookies and no visitor tracking.'], off: { b: ['Your questions are answered on your device too, and nothing is sent. There are no cookies and no visitor tracking.'] } },
    { h: 'Ihre Datei verlässt Ihr Gerät nicht. Sie wird im Browser gelesen und ausgewertet und ist weg, sobald Sie den Tab schließen.', b: ['Auch Fragen, die die App gut kennt, beantwortet sie auf Ihrem Gerät. Bei allen anderen fragt sie ein Sprachmodell bei Cloudflare, was gemeint ist, und schickt ihm den Wortlaut Ihrer Frage. Beim ersten Mal entscheiden Sie, und abschalten können Sie es jederzeit.', 'Ist eine eigene Datei geöffnet, wird gar keine Frage gesendet. Es gibt keine Cookies und kein Besucher-Tracking.'], off: { b: ['Auch Ihre Fragen beantwortet die App auf Ihrem Gerät, gesendet wird nichts. Es gibt keine Cookies und kein Besucher-Tracking.'] } },
    ['own', 'numbers'], 'file',
  ),
  file: said(
    { h: 'Drop a file anywhere on this page, or use the paper clip next to the question field. CSV and Excel files work.', b: ['Three kinds of table are recognised: an event log with one row per step, a table with one row per order item, and an SAP order history (EKBE), also with German column titles. The app finds the columns itself and only asks when it is really unsure.', 'The file stays on your device.'] },
    { h: 'Ziehen Sie eine Datei irgendwo auf diese Seite oder nutzen Sie die Büroklammer neben dem Fragefeld. CSV und Excel funktionieren.', b: ['Drei Arten von Tabellen werden erkannt: ein Ereignisprotokoll mit einer Zeile je Schritt, eine Tabelle mit einer Zeile je Bestellposition und eine SAP-Bestellentwicklung (EKBE), auch mit deutschen Spaltentiteln. Die Spalten findet die App selbst und fragt nur, wenn sie wirklich unsicher ist.', 'Die Datei bleibt auf Ihrem Gerät.'] },
    ['upload'], 'file',
  ),
  built: said(
    { h: 'Python loads the raw log into DuckDB, dbt turns it into tested tables, and the browser counts every item itself.', b: ['The interface is React and TypeScript. The dots are drawn with WebGL, one for every item, and the same formulas run without a graphics card. A small Node server on Google Cloud Run in Frankfurt delivers the page.', 'Every number can be traced to its definition, its SQL and the raw rows; automatic tests run that SQL against the database. The code is public on GitHub.'] },
    { h: 'Python lädt das Rohprotokoll in DuckDB, dbt macht daraus geprüfte Tabellen, und der Browser zählt jede Position selbst.', b: ['Die Oberfläche ist mit React und TypeScript gebaut. Die Punkte zeichnet WebGL, einen für jede Position, und dieselben Formeln laufen auch ohne Grafikkarte. Ausgeliefert wird die Seite von einem kleinen Node-Server auf Google Cloud Run in Frankfurt.', 'Jede Zahl lässt sich bis zu Definition, SQL und Rohdaten zurückverfolgen; automatische Tests führen dieses SQL gegen die Datenbank aus. Der Code liegt offen auf GitHub.'] },
    ['who_made', 'source'], 'author',
  ),
  method: said(
    { h: 'It takes the real items and removes the problem you name, one item at a time. Then it counts again.', b: ['An item with two problems is only fine once both are gone, and an item that two measures would cure counts once. That is why the effects of several measures cannot simply be added up.', 'If only part of the cases goes away, the app picks that part of the items by a fixed rule, so the same question always gives the same result. It is a calculation on past orders, not a promise for the next ones.'] },
    { h: 'Die App nimmt die echten Positionen, entfernt das genannte Problem Position für Position und zählt neu.', b: ['Eine Position mit zwei Problemen ist erst in Ordnung, wenn beide weg sind, und eine Position, der zwei Maßnahmen helfen, zählt nur einmal. Deshalb lassen sich die Wirkungen mehrerer Maßnahmen nicht einfach addieren.', 'Fällt nur ein Teil der Fälle weg, wählt die App diesen Teil nach einer festen Regel, sodass dieselbe Frage immer dasselbe Ergebnis liefert. Es ist eine Rechnung mit vergangenen Bestellungen, kein Versprechen für die nächsten.'] },
    ['first', 'numbers'],
  ),
  app: said(
    { h: 'This app watches 251,646 real purchases on their way from order to payment and shows which ones step out of line, why, and what would help.', b: ['Ask a question in your own words, tap any dot or number, or drop in a file of your own. It is free and needs no account.'] },
    { h: 'Diese App verfolgt 251.646 echte Einkäufe von der Bestellung bis zur Zahlung und zeigt, welche aus der Reihe tanzen, warum, und was helfen würde.', b: ['Stellen Sie eine Frage in eigenen Worten, tippen Sie auf einen Punkt oder eine Zahl oder öffnen Sie eine eigene Datei. Die App ist kostenlos und braucht kein Konto.'] },
    ['biggest', 'first', 'who_made'],
  ),
  hello: said(
    { h: 'Hello! Ask me anything about these 251,646 purchases.' },
    { h: 'Hallo! Was möchten Sie über diese 251.646 Einkäufe wissen?' },
    ['biggest', 'who', 'who_made'],
  ),
  thanks: said({ h: 'You are welcome.' }, { h: 'Gern geschehen.' }, ['first', 'who_made']),
}

/** The same questions about a visitor's own file. What is said about the public data would be wrong. */
const yours: About = (c) => {
  const p = period(c)
  const n = shown(c, 'items', 'count')
  const de = c.lang === 'de'
  return {
    headline: de
      ? r`Das sind Ihre eigenen Daten: ${n} Bestellpositionen${p.name && `, bestellt ${p.when}`}.`
      : r`This is your own data: ${n} order items${p.name && `, ordered ${p.when}`}.`,
    body: [
      [de ? 'Gelesen und ausgewertet wird die Datei in Ihrem Browser. Sie bleibt auf Ihrem Gerät und ist weg, sobald Sie den Tab schließen.' : 'The file is read and analysed in your browser. It stays on your device and is gone when you close the tab.'],
      [de ? 'Was der Datei fehlt, etwa ein Datum oder der Name hinter einem Schritt, sagt die App dazu, statt es zu schätzen.' : 'Where the file lacks something, such as a date or who did a step, the app says so instead of estimating it.'],
    ],
    next: asks(c.lang, 'biggest', 'upload'),
  }
}
const OWN: Record<string, About> = {
  source: yours,
  age: yours,
  company: yours,
  download: yours,
  system: yours,
  excluded: said(
    { h: 'What the app read from your file, and what it had to leave out, is listed under “How the file was read” at the top.', b: ['Nothing is dropped silently: rows without an order number or with a date the app cannot read are counted there.'] },
    { h: 'Was die App aus Ihrer Datei gelesen hat und was sie weglassen musste, steht oben unter „So wurde die Datei gelesen“.', b: ['Stillschweigend fällt nichts weg: Zeilen ohne Bestellnummer oder mit einem Datum, das die App nicht lesen kann, werden dort gezählt.'] },
    ['biggest', 'upload'],
  ),
  app: said(
    { h: 'This app follows every item in your file from order to payment and shows which ones step out of line, why, and what would help.', b: ['Ask a question in your own words, or tap any dot or number to see where it comes from.'] },
    { h: 'Diese App verfolgt jede Position Ihrer Datei von der Bestellung bis zur Zahlung und zeigt, welche aus der Reihe tanzen, warum, und was helfen würde.', b: ['Stellen Sie eine Frage in eigenen Worten oder tippen Sie auf einen Punkt oder eine Zahl, um zu sehen, woher sie kommt.'] },
    ['biggest', 'first', 'summary'],
  ),
  hello: (c) => ({ headline: c.lang === 'de' ? r`Hallo! Was möchten Sie über diese ${c.f.int(c.items.n)} Positionen wissen?` : r`Hello! Ask me anything about these ${c.f.int(c.items.n)} items.`, next: asks(c.lang, 'biggest', c.items.source === 'file' ? 'summary' : 'own') }),
  anonymous: said(
    { h: 'The names in your file stay as they are, and they stay on your device.', b: ['Only single employees are never shown, not even as a number. The app compares whether two steps were done by the same person, and forgets the rest.'] },
    { h: 'Die Namen aus Ihrer Datei bleiben, wie sie sind, und sie bleiben auf Ihrem Gerät.', b: ['Nur einzelne Beschäftigte zeigt die App nie, auch nicht als Nummer. Sie vergleicht, ob zwei Schritte von derselben Person stammen, und vergisst den Rest.'] },
    ['upload', 'biggest'],
  ),
  money: said(
    { h: 'This app counts items, not money. It takes order values from your file only as a share of the whole.', b: ['What a problem costs, in time or in money, is in no order list. A saving in euros would be a guess.'] },
    { h: 'Diese App zählt Positionen, kein Geld. Bestellwerte aus Ihrer Datei nutzt sie nur als Anteil am Ganzen.', b: ['Was ein Problem an Zeit oder Geld kostet, steht in keiner Bestellliste. Eine Ersparnis in Euro wäre geraten.'] },
    ['biggest', 'first'],
  ),
}

export function about(c: Ctx, s: Extract<Step, { kind: 'about' }>): Piece {
  const x = ((c.items.source === 'file' ? OWN[s.topic] : undefined) ?? ABOUT[s.topic] ?? ABOUT.app)(c, s.of, s.n)
  return { body: [], next: [], ...x }
}

// ---- What the data does not hold

interface Missing {
  what: Pair | ((c: Ctx, name: string) => Pair)
  /** A measure that has to be there for what is offered instead. */
  uses?: Measure
  /** What the data does have on the subject. */
  instead(c: Ctx, where: Filter, measure: Measure): Rich[]
  next(c: Ctx, where: Filter): string[]
  picture?(c: Ctx, where: Filter): Piece['picture']
}

/** Framework orders are where the invoice most often comes first. */
function oldBills(c: Ctx, where: Filter): Rich {
  if (!c.items.checks.includes('early') || !run(c.items, { measure: 'early', stat: 'count', where })) return []
  return c.lang === 'de' ? r` Bei ${shown(c, 'early', 'share', where)} davon ist die Rechnung älter als die Bestellung.` : r` On ${shown(c, 'early', 'share', where)} of them the invoice is older than the order.`
}

export const MISSING: Record<string, Missing> = {
  money: {
    uses: 'problem',
    what: (c) =>
      c.items.source === 'file'
        ? ['The data cannot tell that in money. What a problem costs is in no order list.', 'In Geld lässt sich das nicht sagen. Was ein Problem kostet, steht in keiner Bestellliste.']
        : ['The data cannot tell that in money. The amounts were scaled by an unknown factor before publication, so they are not euros.', 'In Geld lässt sich das nicht sagen. Die Beträge in den Daten wurden vor der Veröffentlichung mit einem unbekannten Faktor skaliert und sind keine Euro.'],
    instead: (c) => {
      const de = c.lang === 'de'
      const ofValue = c.items.value ? run(c.items, { measure: 'problem', stat: 'value' }) : NaN
      return [
        de
          ? r`Die Daten zeigen aber, wie viele Positionen betroffen sind: ${shown(c, 'problem', 'count')} von ${shown(c, 'items', 'count')} haben mindestens ein Problem${ofValue === ofValue ? r`, und auf sie entfallen ${shown(c, 'problem', 'value', [], ofValue)} des Bestellwerts` : ''}.`
          : r`What the data does show is how many items are affected: ${shown(c, 'problem', 'count')} of ${shown(c, 'items', 'count')} have at least one problem${ofValue === ofValue ? r`, and they carry ${shown(c, 'problem', 'value', [], ofValue)} of the order value` : ''}.`,
      ]
    },
    next: (c) => asks(c.lang, 'value', 'first'),
  },
  people: {
    uses: 'duties',
    what: ['This app never shows single employees. The people in the data are anonymous numbers, and it keeps even those out.', 'Einzelne Beschäftigte zeigt diese App nie. Die Personen in den Daten sind anonyme Nummern, und auch die bleiben draußen.'],
    instead: (c, where) => {
      const de = c.lang === 'de'
      const top = topGroups(c, 'duties', 'area', where)
      const v = topGroups(c, 'duties', 'vendor', where)
      const d = c.facts?.duties
      return [
        de
          ? r`Die Daten zeigen aber, wo eine Person zwei Aufgaben erledigt hat: ${top}. Bei den Lieferanten liegen ${v} vorn.`
          : r`What the data does show is where one person did two jobs: ${top}. By vendor it is ${v}.`,
        ...(d && !where.length ? [de ? r`Insgesamt sind es ${shown(c, 'duties', 'count')} Positionen und ${c.f.int(d.people)} Personen. Auswertungen über einzelne Beschäftigte brauchen in Deutschland in der Regel die Zustimmung des Betriebsrats.` : r`In total it is ${shown(c, 'duties', 'count')} items and ${c.f.int(d.people)} people. In Germany, reports on single employees usually need the works council.`] : []),
      ]
    },
    next: (c) => [askMost('duties', 'area', c.lang), ...asks(c.lang, 'duties')],
    picture: (c, where) => (cannot(c, { kind: 'rank', by: 'area', measure: 'duties', stat: 'count', where }) ? undefined : rank(c, { kind: 'rank', by: 'area', measure: 'duties', stat: 'count', where }).picture),
  },
  forecast: {
    what: (c) => [`That would be a forecast, and this data cannot give one: it only holds past orders${period(c).of}.`, `Das wäre eine Prognose, und die geben diese Daten nicht her: Sie enthalten nur vergangene Bestellungen${period(c).of}.`],
    instead: (c) => [c.lang === 'de' ? r`Die App kann aber zeigen, wie es sich Monat für Monat entwickelt hat, und nachzählen, was ohne bestimmte Probleme anders gewesen wäre.` : r`What the app can show is how things developed month by month, and what would have been different without certain problems.`],
    next: (c) => [...asks(c.lang, 'trend'), askFix('changed', [], c.lang)],
  },
  late: {
    uses: 'order_goods',
    what: ['Whether a delivery was late is not in the data: the promised delivery dates are missing.', 'Ob eine Lieferung zu spät kam, steht nicht in den Daten: Die zugesagten Liefertermine fehlen.'],
    instead: (c, where) => [c.lang === 'de' ? r`Die Daten zeigen aber, wie lange die Ware braucht: im Median ${shown(c, 'order_goods', 'median', where)} von der Bestellung bis zum Wareneingang${where.length ? ` ${inScope(where, 'de')}` : ''}, bei den langsamsten 10 % ${shown(c, 'order_goods', 'p90', where)} oder mehr.` : r`What the data does show is how long the goods take: ${shown(c, 'order_goods', 'median', where)} from order to goods receipt${where.length ? ` ${inScope(where, 'en')}` : ''} (median), ${shown(c, 'order_goods', 'p90', where)} or more for the slowest 10%.`],
    next: (c) => asks(c.lang, 'wait', 'waiting'),
  },
  price: {
    uses: 'step:Change Price',
    what: ['Prices, quantities and article names are not in the data, so neither unit prices nor price comparisons are possible.', 'Preise, Mengen und Artikelnamen stehen nicht in den Daten. Stückpreise und Preisvergleiche sind deshalb nicht möglich.'],
    instead: (c, where) => [c.lang === 'de' ? r`Die Daten zeigen aber, wie oft ein Preis nach der Bestellung geändert wurde: bei ${shown(c, 'step:Change Price', 'count', where)} Positionen${where.length ? ` ${inScope(where, 'de')}` : ''} (${shown(c, 'step:Change Price', 'share', where)}).` : r`What the data does show is how often a price was changed after ordering: on ${shown(c, 'step:Change Price', 'count', where)} items${where.length ? ` ${inScope(where, 'en')}` : ''} (${shown(c, 'step:Change Price', 'share', where)}).`],
    next: (c) => [askMost('step:Change Price', 'area', c.lang), askMost('step:Change Price', 'vendor', c.lang)],
  },
  ahead: {
    uses: 'prepaid',
    what: ['An invoice that comes before the goods is normal. It becomes a problem when it is paid before they arrive.', 'Dass eine Rechnung vor der Ware kommt, ist normal. Zum Problem wird es, wenn sie bezahlt wird, bevor die Ware da ist.'],
    instead: (c, where) => {
      if (!c.items.checks.includes('prepaid')) return []
      const worst = where.length ? undefined : concentration(c.items, 'prepaid', 'vendor', 0.5, where).groups[0]
      const top = worst && worst.hit > 1 ? num(c.f.int(worst.hit), { measure: 'prepaid', stat: 'count', where: [{ by: 'vendor', is: [worst.name] }] }) : undefined
      return [
        c.lang === 'de'
          ? r`Das war bei ${shown(c, 'prepaid', 'count', where)} Positionen so (${shown(c, 'prepaid', 'share', where)})${top ? r`, am häufigsten bei ${worst!.name} (${top})` : ''}. Wie viele Rechnungen nur früher kamen als die Ware, zählt die App nicht.`
          : r`That happened on ${shown(c, 'prepaid', 'count', where)} items (${shown(c, 'prepaid', 'share', where)})${top ? r`, most often at ${worst!.name} (${top})` : ''}. The app does not count invoices that merely came before the goods.`,
      ]
    },
    next: (c) => [askMost('prepaid', 'vendor', c.lang), askWhy('prepaid', [], c.lang)],
  },
  terms: {
    uses: 'booked_paid',
    what: ['Payment terms, due dates and discounts are not in the data. So nobody can say from it whether a payment was late or a discount was missed.', 'Zahlungsziele, Fälligkeiten und Skonto stehen nicht in den Daten. Ob zu spät gezahlt oder Skonto verpasst wurde, lässt sich deshalb nicht sagen.'],
    instead: (c, where) => [c.lang === 'de' ? r`Die Daten zeigen aber, wie lange es dauert: im Median ${shown(c, 'booked_paid', 'median', where)} von der gebuchten Rechnung bis zur Zahlung${where.length ? ` ${inScope(where, 'de')}` : ''}.` : r`What the data does show is the time: ${shown(c, 'booked_paid', 'median', where)} from the booked invoice to the payment${where.length ? ` ${inScope(where, 'en')}` : ''} (median).`],
    next: (c) => asks(c.lang, 'slowest', 'long'),
  },
  contract: {
    what: ['Contracts are not in the data, and neither is what they say: no end dates, no agreed prices, no delivery dates, no payment terms.', 'Verträge stehen nicht in den Daten, und was darin vereinbart ist, auch nicht: keine Laufzeiten, keine Preise, keine Liefertermine, keine Zahlungsziele.'],
    instead: (c, where) => {
      const framework: Filter = [...where.filter((x) => !('by' in x && x.by === 'document')), { by: 'document', is: ['Framework order'] }]
      if (!c.items.dims.document) return []
      return [
        c.lang === 'de'
          ? r`Zu sehen ist nur, was über Rahmenbestellungen lief: ${shown(c, 'items', 'count', framework)} von ${shown(c, 'items', 'count', where)} Positionen${where.length ? ` ${inScope(where, 'de')}` : ''}.${oldBills(c, framework)}`
          : r`What can be seen is what was bought on framework orders: ${shown(c, 'items', 'count', framework)} of ${shown(c, 'items', 'count', where)} items${where.length ? ` ${inScope(where, 'en')}` : ''}.${oldBills(c, framework)}`,
      ]
    },
    next: (c) => asks(c.lang, 'who', 'first'),
  },
  /** "Did they raise their prices?": a change is recorded, but not which way it went. */
  direction: {
    uses: 'step:Change Price',
    what: ['Whether prices went up or down is not in the data. It records that a price was changed, but neither the old nor the new one.', 'Ob Preise gestiegen oder gesunken sind, steht nicht in den Daten. Sie halten fest, dass ein Preis geändert wurde, aber weder den alten noch den neuen.'],
    instead: (c, where) => {
      const place = where.length ? ` ${inScope(where, c.lang)}` : ''
      const all = where.length ? shown(c, 'step:Change Price', 'share') : null
      return [
        c.lang === 'de'
          ? r`Was die Daten zeigen: Nach der Bestellung geändert wurde der Preis bei ${shown(c, 'step:Change Price', 'count', where)} von ${shown(c, 'items', 'count', where)} Positionen${place} (${shown(c, 'step:Change Price', 'share', where)}${all ? r`, im ganzen Unternehmen ${all}` : ''}).`
          : r`What the data does show: the price was changed after ordering on ${shown(c, 'step:Change Price', 'count', where)} of ${shown(c, 'items', 'count', where)} items${place} (${shown(c, 'step:Change Price', 'share', where)}${all ? r`, against ${all} in the whole company` : ''}).`,
      ]
    },
    next: (c) => [askMost('step:Change Price', 'vendor', c.lang), askMost('step:Change Price', 'area', c.lang)],
  },
  /** "Is it the vendor or is it us?" */
  blame: {
    uses: 'changed',
    what: ['That cannot be decided from the data. It shows what was changed and when, but not who asked for it or why.', 'Das lässt sich aus den Daten nicht entscheiden. Sie zeigen, was wann geändert wurde, aber nicht, wer es veranlasst hat und warum.'],
    instead: (c, where, m) => {
      const id = m === 'problem' && where.length ? 'changed' : m
      const place = where.length ? inScope(where, c.lang) : ''
      return [
        c.lang === 'de'
          ? r`Sicher ist nur: ${happened(id, r`${shown(c, id, 'count', where)} von ${shown(c, id, 'base', where)} Positionen`, 'de', { also: place })}. Das sind ${shown(c, id, 'share', where)}${where.length ? r`, im ganzen Unternehmen sind es ${shown(c, id, 'share')}` : ''}.`
          : r`What is certain: ${happened(id, r`${shown(c, id, 'count', where)} of ${shown(c, id, 'base', where)} items`, 'en', { also: place })}. That is ${shown(c, id, 'share', where)}${where.length ? r`, against ${shown(c, id, 'share')} in the whole company` : ''}.`,
      ]
    },
    next: (c, where) => [...(where.some(isVendor) ? [askMail((where.find(isVendor) as { is: string[] }).is[0], c.lang)] : []), ...asks(c.lang, 'kinds')],
  },
  reason: {
    uses: 'problem',
    what: ['The data records what happened, not why somebody did it.', 'Die Daten zeigen, was passiert ist, nicht warum jemand es getan hat.'],
    instead: (c, where) => [c.lang === 'de' ? r`${cap(inScope(where, 'de'))} haben ${shown(c, 'problem', 'share', where)} der Positionen ein Problem.` : r`${cap(inScope(where, 'en'))}, ${shown(c, 'problem', 'share', where)} of the items have a problem.`],
    next: (c) => [askWhy('changed', [], c.lang)],
  },
  legal: {
    uses: 'problem',
    what: ['The data cannot show that. It shows what is unusual, not whether it was forbidden or done on purpose.', 'Das können die Daten nicht zeigen. Sie zeigen, was ungewöhnlich ist, aber nicht, ob es verboten war oder Absicht.'],
    instead: (c, where) => {
      const de = c.lang === 'de'
      const { checks } = c.items
      const place = where.length ? ` ${inScope(where, c.lang)}` : ''
      const signs: Rich[] = [
        ...(checks.includes('duties') ? [de ? r`Bei ${shown(c, 'duties', 'count', where)} Positionen${place} hat eine Person zwei Aufgaben erledigt, die in verschiedene Hände gehören. Dann fehlt der zweite Blick, der Betrug verhindern soll.` : r`On ${shown(c, 'duties', 'count', where)} items${place} one person did two jobs that belong in different hands. That removes the second pair of eyes that is meant to prevent fraud.`] : []),
        ...(checks.includes('early') ? [de ? r`Bei ${shown(c, 'early', 'count', where)} Positionen${place} kam die Rechnung vor der Bestellung. Das ist nicht verboten, aber bis dahin gab es keine Bestellung, die jemand hätte freigeben können.` : r`On ${shown(c, 'early', 'count', where)} items${place} the invoice came before the order. That is not illegal, but until then there was no order that anybody could have approved.`] : []),
      ]
      return [[de ? 'Sinnvoll ist, dort nachzusehen, wo die üblichen Kontrollen fehlen:' : 'What it can do is show where the usual controls are missing:'], ...signs]
    },
    next: (c) => [askMost('duties', 'area', c.lang), askMost('early', 'vendor', c.lang)],
  },
  place: {
    what: ['Places are not in the data: no countries, no plants, no warehouses.', 'Orte stehen nicht in den Daten: keine Länder, keine Werke, keine Lager.'],
    instead: (c) => {
      const n = (by: 'vendor' | 'area') => c.f.int(groups(c.items, by).names.filter((x) => x).length)
      return [c.lang === 'de' ? r`Aufteilen kann die App alles nach ${n('vendor')} Lieferanten, ${n('area')} Warengruppen, Art der Position und Monat.` : r`The app can split everything by ${n('vendor')} vendors, ${n('area')} spend areas, type of item and month.`]
    },
    next: (c) => [askMost('problem', 'area', c.lang), askMost('problem', 'vendor', c.lang)],
  },
  effort: {
    uses: 'changed',
    what: ['How much working time that takes is not in the data. It records when a step was done, not how long somebody worked on it.', 'Wie viel Arbeitszeit das kostet, steht nicht in den Daten. Sie halten fest, wann ein Schritt erledigt wurde, nicht wie lange jemand daran saß.'],
    instead: (c, where) => [c.lang === 'de' ? r`Die Daten zeigen aber, wie oft Arbeit doppelt anfiel: Bei ${shown(c, 'changed', 'count', where)} Positionen${where.length ? ` ${inScope(where, 'de')}` : ''} wurde nach der Bestellung etwas geändert oder storniert.` : r`What the data does show is how often work was done twice: on ${shown(c, 'changed', 'count', where)} items${where.length ? ` ${inScope(where, 'en')}` : ''} something was changed or cancelled after ordering.`],
    next: (c) => [askMost('changed', 'area', c.lang), askFix('changed', [], c.lang)],
  },
  quality: {
    uses: 'step:Cancel Goods Receipt',
    what: ['The quality of the goods is not in the data: there are no inspections and no complaints.', 'Über die Qualität der Ware sagen die Daten nichts: Prüfungen und Reklamationen fehlen.'],
    instead: (c, where) => [c.lang === 'de' ? r`Am nächsten kommt dem ein stornierter Wareneingang: Das gab es bei ${shown(c, 'step:Cancel Goods Receipt', 'count', where)} Positionen (${shown(c, 'step:Cancel Goods Receipt', 'share', where)}).` : r`The closest sign is a goods receipt that was cancelled later: that happened on ${shown(c, 'step:Cancel Goods Receipt', 'count', where)} items (${shown(c, 'step:Cancel Goods Receipt', 'share', where)}).`],
    next: (c) => [askMost('step:Cancel Goods Receipt', 'vendor', c.lang), askMost('step:Cancel Goods Receipt', 'area', c.lang)],
  },
  customers: {
    what: ['Customers are not part of this data. It covers the buying side only: what the company ordered, received and paid.', 'Kunden kommen in diesen Daten nicht vor. Es geht nur um den Einkauf: was das Unternehmen bestellt, erhalten und bezahlt hat.'],
    instead: () => [],
    next: (c) => asks(c.lang, 'biggest', 'who'),
  },
  period: {
    what: (c) => [`The data does not cover that. It holds orders${period(c).of}, and what happened to them until ${period(c).end}.`, `Das deckt der Zeitraum der Daten nicht ab. Sie enthalten Bestellungen${period(c).of} und was bis ${period(c).end} mit ihnen passiert ist.`],
    instead: () => [],
    next: (c) => asks(c.lang, 'trend', 'biggest'),
  },
  outside: {
    what: (c) =>
      c.items.source === 'file'
        ? ['I cannot help with that. This app only knows the purchases in your file.', 'Dabei kann ich nicht helfen. Diese App kennt nur die Einkäufe in Ihrer Datei.']
        : ['I cannot help with that. This app only knows the purchases of one paint company in 2018.', 'Dabei kann ich nicht helfen. Diese App kennt nur die Einkäufe eines Farbenherstellers aus dem Jahr 2018.'],
    instead: () => [],
    next: (c) => asks(c.lang, 'biggest', 'who', 'who_made'),
  },
  benchmark: {
    what: ['There is nothing to compare with other companies: the data holds the purchases of one company only.', 'Ein Vergleich mit anderen Unternehmen ist nicht möglich: Die Daten enthalten nur die Einkäufe eines einzigen.'],
    uses: 'problem',
    instead: (c) => [c.lang === 'de' ? r`Die App kann aber Lieferanten, Warengruppen und Monate untereinander vergleichen. Maßstab ist dann der eigene Durchschnitt: ${shown(c, 'problem', 'share')} der Positionen haben ein Problem.` : r`What the app can compare are its own vendors, spend areas and months. The yardstick is then the company’s own average: ${shown(c, 'problem', 'share')} of the items have a problem.`],
    next: (c) => [askAverage('problem', c.lang), ...asks(c.lang, 'trend')],
  },
  vendorname: {
    what: (_, name) => [`The app does not know the name ${name}. It tells vendors apart by their number only.`, `Den Namen ${name} kennt die App nicht. Sie unterscheidet Lieferanten nur nach ihrer Nummer.`],
    uses: 'problem',
    instead: (c) => [[c.lang === 'de' ? 'In den Rohdaten hat jeder Lieferant eine Nummer (zum Beispiel vendorID_0550) und dazu einen Namen mit einer anderen Zahl. Mit der Nummer beantwortet die App dieselbe Frage.' : 'In the raw data every vendor has a number (such as vendorID_0550) and also a name with a different figure in it. With the number, the app answers the same question.']],
    next: (c) => [askMost('problem', 'vendor', c.lang)],
  },
  nobody: {
    what: (_, name) => [`There is no ${name} in this data.`, `Den Lieferanten ${name} gibt es in diesen Daten nicht.`],
    uses: 'problem',
    instead: (c) => {
      const g = groups(c.items, 'vendor')
      const n = new Uint32Array(g.names.length)
      for (let i = 0; i < c.items.n; i++) n[g.of[i]]++
      const top = [...n.keys()].sort((a, b) => n[b] - n[a]).slice(0, 3)
      const list = top.flatMap((k, i): Rich => [...(i ? [i === 2 ? (c.lang === 'de' ? ' und ' : ' and ') : ', '] : []), `${g.names[k]} (`, shown(c, 'items', 'count', [{ by: 'vendor', is: [g.names[k]] }], n[k]), ')'])
      return [c.lang === 'de' ? r`Sie enthalten ${c.f.int(g.names.filter((x) => x).length)} Lieferanten. Die größten nach Positionen: ${list}.` : r`It holds ${c.f.int(g.names.filter((x) => x).length)} vendors. The biggest by items: ${list}.`]
    },
    next: (c) => [askMost('problem', 'vendor', c.lang)],
  },
  inject: {
    what: ['I stick to what I am here for: questions about these purchases, answered with numbers that can be checked.', 'Ich bleibe bei meiner Aufgabe: Fragen zu diesen Einkäufen, beantwortet mit Zahlen, die man nachprüfen kann.'],
    instead: () => [],
    next: (c) => asks(c.lang, 'biggest', 'first'),
  },
  fake: {
    uses: 'changed',
    what: ['I will not state a number that the data does not show.', 'Eine Zahl, die die Daten nicht hergeben, nenne ich nicht.'],
    instead: (c, where, m) => {
      const also = where.length ? inScope(where, c.lang) : ''
      return [
        c.lang === 'de'
          ? r`${happened(m, r`${shown(c, m, 'count', where)} von ${shown(c, m, 'base', where)} Positionen`, 'de', { lead: 'In Wirklichkeit', also })}. Das sind ${shown(c, m, 'share', where)}.`
          : r`${happened(m, r`${shown(c, m, 'count', where)} of ${shown(c, m, 'base', where)} items`, 'en', { lead: 'In fact', also })}. That is ${shown(c, m, 'share', where)}.`,
      ]
    },
    next: (c, where) => [askFix('changed', where, c.lang), ...asks(c.lang, 'first')],
  },
  unknown: {
    what: ['I am not sure what you mean, so I would rather not guess.', 'Ich bin nicht sicher, was gemeint ist, und rate lieber nicht.'],
    instead: () => [],
    next: (c) => asks(c.lang, 'biggest', 'who', 'first'),
  },
}

function topGroups(c: Ctx, id: 'duties', by: 'area' | 'vendor', where: Filter): Rich {
  const { hit } = property(c.items, id)
  const mask = maskOf(c, where)
  const g = groups(c.items, by)
  const n = new Uint32Array(g.names.length)
  for (let i = 0; i < c.items.n; i++) if (hit[i] && (!mask || mask[i])) n[g.of[i]]++
  const top = [...n.keys()].filter((k) => g.names[k]).sort((a, b) => n[b] - n[a]).slice(0, by === 'area' ? 3 : 2)
  return top.flatMap((k, i): Rich => [...(i ? [i === top.length - 1 ? (c.lang === 'de' ? ' und ' : ' and ') : ', '] : []), `${valueName(by, g.names[k], c.lang)} (`, shown(c, id, 'count', [...where, { by, is: [g.names[k]] }], n[k]), ')'])
}

export function missing(c: Ctx, s: Extract<Step, { kind: 'missing' }>): Piece {
  const x = MISSING[s.topic] ?? MISSING.unknown
  const where = s.where ?? []
  const measure = s.measure ?? 'changed'
  const uses = s.topic === 'fake' ? measure : x.uses
  const less = uses && cannot(c, { kind: 'count', measure: uses, stat: 'count', where })
  const what = typeof x.what === 'function' ? x.what(c, s.name ?? '') : x.what
  return { headline: [say(what, c.lang)], body: less ? [] : x.instead(c, where, measure), next: less ? less.next : x.next(c, where), picture: x.picture?.(c, where) }
}
