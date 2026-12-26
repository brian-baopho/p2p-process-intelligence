// Answers about the log itself: how many steps an item takes, which of them no person booked,
// and the query behind a number.

import { ANY_CHECK } from '../data/items.ts'
import { groups, quantile } from '../engine/measure.ts'
import { isShare, isSpan, type Query } from '../engine/query.ts'
import { remember } from '../engine/spans.ts'
import { toSql } from '../engine/sql.ts'
import { r, type Rich } from '../text/rich.ts'
import type { Piece } from './counts.ts'
import { barsPicture, maskOf, shown, type Row } from './kit.ts'
import { inScope, itemsPhrase } from './phrases.ts'
import { asks } from './questions.ts'
import type { Ctx, Step } from './types.ts'
import { cap, measureWords, say, SPAN_WORDS, stepWords, type Pair } from './words.ts'

/** Steps per item. The same step several times in a row is stored once, with its repeats. */
const lengths = (c: Ctx): Uint32Array =>
  remember(c.items, 'lengths', () => {
    const { from, repeat } = c.items.steps!
    const out = new Uint32Array(c.items.n)
    for (let i = 0; i < out.length; i++) {
      out[i] = from[i + 1] - from[i]
      for (let k = from[i]; k < from[i + 1]; k++) out[i] += repeat[k]
    }
    return out
  })

const MOST = 9

/** How many steps an item takes. */
export function events(c: Ctx, s: Extract<Step, { kind: 'events' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const mask = maskOf(c, s.where)
  const all = lengths(c)
  const mine = mask ? all.filter((_, i) => mask[i] > 0) : all
  const sorted = Float64Array.from(mine).sort()
  const total = sorted.reduce((a, b) => a + b, 0)
  const middle = Math.round(quantile(sorted, 0.5))
  const slot = (n: number) => Math.min(n, MOST) - 1
  const count = new Uint32Array(MOST)
  for (const n of mine) if (n) count[slot(n)]++
  const rows: Row[] = [...count].map((n, k) => ({ id: `steps:${k}`, name: k + 1 === MOST ? `${MOST}+` : f.int(k + 1), value: n, text: [f.int(n)], tinyText: f.pct(n / sorted.length, 0) }))
  const longest = sorted[sorted.length - 1]
  const who = s.where.length ? cap(itemsPhrase(s.where, lang)) : ''
  const mean = f.dec(total / sorted.length)
  return {
    headline: s.total
      ? de
        ? r`Genau ${f.int(total)} Schritte, und sie gehören zu ${shown(c, 'items', 'count', s.where)} Positionen.`
        : r`Exactly ${f.int(total)} steps, and they belong to ${shown(c, 'items', 'count', s.where)} items.`
      : de
      ? r`${who ? `${who} brauchen` : 'Eine Position braucht'} im Schnitt ${mean} Schritte, die Hälfte kommt mit ${f.int(middle)} oder weniger aus.`
      : r`${who ? `${who} take` : 'An item takes'} ${mean} steps on average, and half of them need ${f.int(middle)} or fewer.`,
    body: [
      s.total
        ? de
          ? r`Das sind im Schnitt ${mean} Schritte je Position. Neun von zehn brauchen höchstens ${f.int(quantile(sorted, 0.9))}, die längste ${f.int(longest)}.`
          : r`That is ${mean} steps per item on average. Nine in ten need at most ${f.int(quantile(sorted, 0.9))}, the longest one ${f.int(longest)}.`
        : de
        ? r`Zusammen sind das ${f.int(total)} Schritte für ${shown(c, 'items', 'count', s.where)} Positionen. Neun von zehn brauchen höchstens ${f.int(quantile(sorted, 0.9))}, die längste ${f.int(longest)}.`
        : r`Together that is ${f.int(total)} steps for ${shown(c, 'items', 'count', s.where)} items. Nine in ten need at most ${f.int(quantile(sorted, 0.9))}, the longest one ${f.int(longest)}.`,
      ...longOnes(c, all, mask),
    ],
    picture: barsPicture(c, rows, (i) => ((!mask || mask[i]) && all[i] ? slot(all[i]) : -1), (i) => items.bits[i] & ANY_CHECK, { upright: true, axis: de ? 'Schritte je Position' : 'Steps per item' }),
    next: asks(lang, 'path', 'long'),
  }
}

const LONG = 50
/** What the very long cases are, if they are mostly one type of item. */
function longOnes(c: Ctx, all: Uint32Array, mask?: Uint8Array): Rich[] {
  const g = groups(c.items, 'type')
  const n = new Uint32Array(g.names.length)
  let sum = 0
  for (let i = 0; i < all.length; i++) {
    if (all[i] <= LONG || (mask && !mask[i])) continue
    n[g.of[i]]++
    sum++
  }
  const top = n.indexOf(Math.max(...n))
  if (sum < 10 || !g.names[top] || n[top] < 0.8 * sum) return []
  const type = itemsPhrase([{ by: 'type', is: [g.names[top]] }], c.lang)
  if (n[top] === sum) return [c.lang === 'de' ? r`Alle ${c.f.int(sum)} Positionen mit mehr als ${LONG} Schritten sind ${type}.` : r`All ${c.f.int(sum)} items with more than ${LONG} steps are ${type}.`]
  return [c.lang === 'de' ? r`Von den ${c.f.int(sum)} Positionen mit mehr als ${LONG} Schritten sind ${c.f.int(n[top])} ${type}.` : r`Of the ${c.f.int(sum)} items with more than ${LONG} steps, ${c.f.int(n[top])} are ${type}.`]
}

const LIFTED: Pair = ['lifted payment blocks', 'aufgehobene Zahlsperren']

/** Which steps are booked by batch jobs, and which by people. */
export function automatic(c: Ctx): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const list = items.paths!.activities
  const sum = (of: 'events' | 'batch' | 'person') => list.reduce((a, x) => a + x[of], 0)
  const [all, batch, person] = [sum('events'), sum('batch'), sum('person')]
  if (!batch && !person)
    return {
      headline: [de ? 'Das lässt sich in dieser Datei nicht erkennen: Es steht nicht darin, wer die Schritte gebucht hat.' : 'This file cannot show that: it does not say who booked the steps.'],
      body: [],
      next: asks(lang, 'biggest', 'long'),
    }
  // Only steps that somebody books; the ones without a user happen outside, such as at the vendor.
  const booked = list.filter((x) => x.batch + x.person >= 0.01 * all).sort((a, b) => b.batch / b.events - a.batch / a.events || b.events - a.events)
  const jobs = booked.filter((x) => x.batch).slice(0, 2)
  const hand = [...booked].sort((a, b) => b.person - a.person).filter((x) => x.batch / x.events < 0.1).slice(0, 2)
  const name = (x: (typeof list)[number]) => say(x.name === 'Remove Payment Block' ? LIFTED : stepWords(x.name).many, lang)
  const join = (parts: string[]) => f.list(parts)
  const invoice = hand.find((x) => x.name === 'Record Invoice Receipt')
  return {
    headline: de
      ? r`${f.pct(batch / all, 0)} der Schritte hat ein automatischer Job gebucht, ${f.pct(person / all, 0)} ein Mensch.`
      : r`${f.pct(batch / all, 0)} of the steps were booked by an automatic job, ${f.pct(person / all, 0)} by people.`,
    body: [
      ...(jobs.length
        ? [
            de
              ? r`Am häufigsten automatisch: ${join(jobs.map((x) => `${name(x)} (${f.int(x.batch)} von ${f.int(x.events)})`))}.`
              : r`Automatic most often: ${join(jobs.map((x) => `${name(x)} (${f.int(x.batch)} of ${f.int(x.events)})`))}.`,
          ]
        : []),
      ...(hand.length
        ? [
            de
              ? r`Fast immer von Hand: ${join(hand.map((x) => `${name(x)} (${f.int(x.person)} von ${f.int(x.events)})`))}.`
              : r`Almost always by hand: ${join(hand.map((x) => `${name(x)} (${f.int(x.person)} of ${f.int(x.events)})`))}.`,
          ]
        : []),
      ...(all - batch - person > 0.05 * all ? [[de ? 'Der Rest trägt keinen Benutzernamen, zum Beispiel das Rechnungsdatum des Lieferanten.' : 'The rest carries no user, such as the date on the vendor’s invoice.']] : []),
    ],
    guess: [
      de
        ? `Was sich noch automatisieren lässt, steht nicht in den Daten. ${invoice ? `Naheliegend sind die Rechnungen: ${f.int(invoice.person)} davon wurden von Hand gebucht.` : 'Naheliegend ist, was oft vorkommt und fast immer von Hand gebucht wird.'}`
        : `What else could be automated is not in the data. ${invoice ? `Invoices are the obvious place to look: people booked ${f.int(invoice.person)} of them by hand.` : 'The obvious place to look is what happens often and is almost always booked by hand.'}`,
    ],
    table: {
      head: de ? ['Schritt', 'Automatisch', 'Von Hand', 'Insgesamt'] : ['Step', 'Automatic', 'By hand', 'In total'],
      rows: booked.map((x) => [[cap(name(x))], [`${f.int(x.batch)} (${f.pct(x.batch / x.events, 0)})`], [f.int(x.person)], [f.int(x.events)]]),
    },
    next: asks(lang, 'path', 'biggest'),
  }
}

/** The SQL behind a number, for people who ask for it. */
export function sql(c: Ctx, s: Extract<Step, { kind: 'sql' }>): Piece {
  const { lang } = c
  const de = lang === 'de'
  const query: Query = { measure: s.measure, stat: s.stat, where: s.where.length ? s.where : undefined }
  const n = shown(c, s.measure, s.stat, s.where)
  const w = measureWords(s.measure)
  const scope = s.where.length ? ` ${inScope(s.where, lang)}` : ''
  const what: Rich = isSpan(s.measure)
    ? de
      ? r`Diese Abfrage misst, wie lange es ${say(SPAN_WORDS[s.measure].from, 'de')} dauert${scope}: ${n}.`
      : r`This query measures the time ${say(SPAN_WORDS[s.measure].from, 'en')}${scope}: ${n}.`
    : s.stat === 'share' && isShare(s.measure)
      ? de
        ? r`Diese Abfrage berechnet die Quote${scope}: ${n} der Positionen ${say(w.did, 'de')}.`
        : r`This query works out the rate${scope}: ${n} of the items ${say(w.did, 'en')}.`
      : de
        ? r`Diese Abfrage zählt ${say(w.cases, 'de')}${scope}: ${n}.`
        : r`This query counts ${say(w.cases, 'en')}${scope}: ${n}.`
  return {
    headline: what,
    body: [
      c.items.source === 'file'
        ? [de ? 'Mit Ihrer Datei zählt die App im Browser. So sähe dieselbe Zählung in SQL aus, auf einer Tabelle mit einer Zeile je Position.' : 'With your file, the app counts in the browser. This is the same count in SQL, on a table with one row per item.']
        : [de ? 'Die Tabelle fct_items baut dbt aus dem Rohprotokoll. In den automatischen Tests läuft dasselbe SQL gegen die Datenbank und muss dieselbe Zahl liefern wie die App.' : 'dbt builds the table fct_items from the raw log. The automatic tests run the same SQL against the database, and it has to return the same number as the app.'],
      [de ? 'Hinter jeder Zahl in dieser App steckt so eine Abfrage. Ein Tipp auf die Zahl zeigt sie, dazu die Definition und die gezählten Zeilen.' : 'Every number in this app has such a query. Tap the number to see it, together with the definition and the rows it counted.'],
    ],
    code: toSql(query),
    next: asks(lang, 'numbers', 'how_made'),
  }
}
