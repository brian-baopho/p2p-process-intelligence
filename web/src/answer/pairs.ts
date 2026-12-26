// Which problems come together. For every pair this counts the items that have both, and how many
// items would be in order again if the two were solved. The first shows what probably has the same
// origin, the second where two measures help more than one.

import { ANY_CHECK, BIT, type Check } from '../data/items.ts'
import { share } from '../engine/measure.ts'
import { itemsPhrase, scopeName } from './phrases.ts'
import { barsPicture, maskOf, shown } from './kit.ts'
import { asks, askWhy } from './questions.ts'
import { kindsOf } from './causes.ts'
import { splitVerb, type Piece } from './counts.ts'
import type { Ctx, Step } from './types.ts'
import { cap, measureWords, say } from './words.ts'
import { r, type Rich } from '../text/rich.ts'

/** Short names that also read well inside a sentence. */
const SHORT: Record<Check, [string, string]> = {
  changed: ['rework', 'Nacharbeit'],
  early: ['invoices before the order', 'Rechnungen vor der Bestellung'],
  duties: ['two jobs in one hand', 'zwei Aufgaben in einer Hand'],
  prepaid: ['payments before the goods', 'Zahlungen vor der Ware'],
}

interface Pair {
  /** The rarer problem of the two. */
  a: Check
  b: Check
  both: number
  /** Share of the rarer problem that comes with the other one. */
  tied: number
  /** Items that have these problems and no other. */
  freed: number
}

export function pairs(c: Ctx, s: Extract<Step, { kind: 'pairs' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const mask = maskOf(c, where)
  // Sixteen combinations of four problems, counted once.
  const by = new Uint32Array(ANY_CHECK + 1)
  for (let i = 0; i < items.n; i++) if (!mask || mask[i]) by[items.bits[i] & ANY_CHECK]++
  const count = (test: (bits: number) => boolean) => by.reduce((n, x, bits) => (test(bits) ? n + x : n), 0)
  const list: Pair[] = []
  items.checks.forEach((x, k) =>
    items.checks.slice(k + 1).forEach((y) => {
      const nx = count((v) => (v & BIT[x]) > 0)
      const ny = count((v) => (v & BIT[y]) > 0)
      const two = BIT[x] | BIT[y]
      const both = count((v) => (v & two) === two)
      const [a, b] = nx <= ny ? [x, y] : [y, x]
      list.push({ a, b, both, tied: both / Math.max(1, Math.min(nx, ny)), freed: count((v) => v > 0 && (v & ~two) === 0) })
    }),
  )
  if (s.goal === 'sum' || s.goal === 'several') return several(c, s, by, mask)
  const name = (p: Pair) => `${say(SHORT[p.b], lang)} ${de ? 'und' : 'and'} ${say(SHORT[p.a], lang)}`
  const all = (p: Pair) => shown(c, `all:${p.b}+${p.a}`, 'count', where, p.both)
  const sentence = (p: Pair): Rich => {
    const did = splitVerb(say(measureWords(p.b).did, 'de'))
    return de
      ? r`${all(p)} von ${shown(c, p.a, 'count', where)} ${itemsPhrase([{ check: p.a }], lang, { dative: true })} ${did[0]} auch ${did[1]}`
      : r`${all(p)} of ${shown(c, p.a, 'count', where)} ${itemsPhrase([{ check: p.a }], lang)} also ${say(measureWords(p.b).did, 'en')}`
  }
  const tied = [...list].sort((x, y) => y.tied - x.tied)
  const freed = [...list].sort((x, y) => y.freed - x.freed)
  const top = tied[0]
  const best = freed[0]
  if (!top || !top.both) {
    return { headline: [de ? 'Hier kommt jedes Problem für sich allein: Keine Position hat zwei zugleich.' : 'Every problem comes alone here: no item has two at once.'], body: [], next: asks(lang, 'biggest', 'first') }
  }
  const problem = share(items, 'problem', mask)
  const solving: Rich = de
    ? r`Wer nur zwei Probleme lösen kann, erreicht am meisten mit ${name(best)}: ${f.int(best.freed)} von ${shown(c, 'problem', 'count', where, problem.hit)} Problemfällen wären dann ganz in Ordnung.`
    : r`Whoever can solve only two problems gets furthest with ${name(best)}: ${f.int(best.freed)} of ${shown(c, 'problem', 'count', where, problem.hit)} problem items would then be fully in order.`
  const together: Rich = r`${sentence(top)}.`
  const next1 = tied[1]
  // Paid too early and reworked: the log shows that these invoices were cancelled later.
  const paid = top.a === 'prepaid' && top.b === 'changed' ? kindsOf(c, [...where, { check: 'prepaid' }, { check: 'changed' }])[0] : undefined
  const story = paid?.name === 'Cancel Invoice Receipt'
  const slot = new Map(tied.map((p, k) => [BIT[p.a] | BIT[p.b], k]))
  const bars = [...tied].sort((x, y) => y.both - x.both)
  const order = new Map(bars.map((p, k) => [BIT[p.a] | BIT[p.b], k]))
  return {
    headline: s.goal === 'solve' ? solving : together,
    body: [
      ...(s.goal === 'solve' ? [together] : []),
      ...(next1?.both ? [de ? r`Kein anderes Paar hängt so eng zusammen. Danach kommt: ${sentence(next1)}.` : r`No other pair is tied so closely. Next: ${sentence(next1)}.`] : []),
      ...(s.goal === 'solve' ? [] : [solving]),
    ],
    guess: story
      ? de
        ? r`Vermutlich ist es ein und dieselbe Geschichte: Die Rechnung wurde zu früh gebucht und bezahlt, dann storniert und neu gebucht. Bei ${f.int(paid.n)} der ${f.int(top.both)} Positionen steht eine stornierte Rechnung im Protokoll.`
        : r`Probably it is one and the same story: the invoice was booked and paid too early, then cancelled and booked again. ${f.int(paid.n)} of the ${f.int(top.both)} items have a cancelled invoice in the log.`
      : undefined,
    note: where.length ? [de ? `Gezählt für: ${scopeName(where, lang)}.` : `Counted for: ${scopeName(where, lang)}.`] : undefined,
    picture: barsPicture(
      c,
      bars.map((p) => ({ id: `pair:${slot.get(BIT[p.a] | BIT[p.b])}`, name: cap(name(p)), value: p.both, text: [all(p)], small: [f.pct(p.tied, 0)] })),
      (i) => {
        if (mask && !mask[i]) return -1
        const v = items.bits[i] & ANY_CHECK
        for (const [two, k] of order) if ((v & two) === two) return k
        return -1
      },
      (i) => items.bits[i] & ANY_CHECK,
    ),
    table: {
      head: de ? ['Zwei Probleme', 'Positionen mit beiden', 'Anteil am selteneren', 'In Ordnung, wenn beide weg sind'] : ['Two problems', 'Items with both', 'Share of the rarer one', 'In order if both are gone'],
      rows: tied.map((p) => [[cap(name(p))], [all(p)], [f.pct(p.tied)], [f.int(p.freed)]]),
    },
    next: [askWhy(top.a, where, lang), ...asks(lang, 'first')],
  }
}

const HOW_MANY: [string, string][] = [
  ['one problem', 'ein Problem'],
  ['two problems', 'zwei Probleme'],
  ['three problems', 'drei Probleme'],
  ['all four', 'alle vier'],
]
const bitsIn = (v: number) => (v & 1) + ((v >> 1) & 1) + ((v >> 2) & 1) + ((v >> 3) & 1)

/** Items with more than one problem. They are the reason why the four rates cannot be added up. */
function several(c: Ctx, s: Extract<Step, { kind: 'pairs' }>, by: Uint32Array, mask?: Uint8Array): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const count = [0, 0, 0, 0, 0]
  by.forEach((n, bits) => (count[bitsIn(bits)] += n))
  const [clear, ...with1] = count
  const problem = with1.reduce((a, b) => a + b, 0)
  const cases = with1.reduce((a, n, k) => a + n * (k + 1), 0)
  const more = problem - with1[0]
  const all = clear + problem
  const n = shown(c, 'problem', 'count', where, problem)
  const [early, prepaid] = [items.checks.includes('early'), items.checks.includes('prepaid')]
  const rows = with1.flatMap((x, k) => (x ? [{ id: `several:${k}`, name: say(HOW_MANY[k], lang), value: x, text: [f.int(x)], small: [f.pct(x / all)] }] : []))
  return {
    headline:
      s.goal === 'sum'
        ? de
          ? r`Weil eine Position mehr als ein Problem haben kann: Zusammen sind es ${f.int(cases)} Fälle, aber nur ${n} Positionen.`
          : r`Because one item can have more than one problem: together it is ${f.int(cases)} cases, but only ${n} items.`
        : de
          ? r`${f.int(more)} Positionen haben mehr als ein Problem, das sind ${f.pct(more / all)} aller Positionen.`
          : r`${f.int(more)} items have more than one problem, which is ${f.pct(more / all)} of all items.`,
    body: [
      s.goal === 'sum'
        ? de
          ? r`${f.int(more)} Positionen haben mehr als eines. In der Gesamtquote von ${shown(c, 'problem', 'share', where)} zählen sie einmal, in den Quoten der einzelnen Probleme jedes Mal.`
          : r`${f.int(more)} items have more than one. They count once in the overall rate of ${shown(c, 'problem', 'share', where)}, but every time in the rates of the single problems.`
        : de
          ? r`Von den ${n} Positionen mit Problem haben ${f.int(with1[0])} genau eines, ${f.int(with1[1])} zwei und ${f.int(with1[2] + with1[3])} drei oder vier.`
          : r`Of the ${n} items with a problem, ${f.int(with1[0])} have exactly one, ${f.int(with1[1])} have two and ${f.int(with1[2] + with1[3])} have three or four.`,
      ...(s.goal === 'sum' && early && prepaid
        ? [
            [
              de
                ? 'Außerdem haben die Quoten verschiedene Grundmengen: Eine Rechnung vor der Bestellung wird an allen Positionen gemessen, zu denen eine Rechnung erwartet wird, eine Zahlung vor der Ware nur an den bezahlten.'
                : 'The rates also have different bases: an invoice before the order is measured against all items that expect an invoice, a payment before the goods only against paid ones.',
            ],
          ]
        : []),
    ],
    picture: barsPicture(c, rows, (i) => ((!mask || mask[i]) && items.bits[i] & ANY_CHECK ? rows.findIndex((x) => x.id === `several:${bitsIn(items.bits[i] & ANY_CHECK) - 1}`) : -1), (i) => items.bits[i] & ANY_CHECK),
    next: asks(lang, 'together', 'first'),
  }
}
