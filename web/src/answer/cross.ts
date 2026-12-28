// Answers in two directions ("rework by spend area and month"), about change ("which vendors got
// better?"), about order ("does the invoice come before the goods?"), and the views of the app as
// answers.

import { INK } from '../crowd/formation.ts'
import { halves, acrossOf, cross as count2, earlier, ordersOf, quarterMonths, type Cell } from '../engine/cross.ts'
import { groups, property, quantile, rate, share, span, type ShareId } from '../engine/measure.ts'
import { lateSteps } from '../engine/flow.ts'
import { isShare, isSpan, run } from '../engine/query.ts'
import { type Condition, type Filter } from '../engine/select.ts'
import { days } from '../engine/spans.ts'
import { gridScene } from '../stage/views.ts'
import { isPage, PAGE_NAME, VIEW } from '../story/pages.ts'
import { scene } from '../story/scenes.ts'
import { r, type Rich } from '../text/rich.ts'
import type { Piece } from './counts.ts'
import { barsPicture, countOf, fieldPicture, inkOf, joinRich, legendOf, maskOf, paint, shown, type Row } from './kit.ts'
import { flowName } from './lens.ts'
import { inScope, itemsPhrase, whenPhrase } from './phrases.ts'
import { asks, askWhy } from './questions.ts'
import type { Across, Ctx, Label, Step } from './types.ts'
import { cap, GROUP, measureWords, say, SPAN_WORDS, stepWords, valueName, type Pair } from './words.ts'

type Of<K extends Step['kind']> = Extract<Step, { kind: K }>

const QUARTER: { one: Pair; many: Pair } = { one: ['quarter', 'Quartal'], many: ['quarters', 'Quartale'] }
const ACROSS = (by: Across) => (by === 'quarter' ? QUARTER : GROUP[by])

/** The name of one group, as it stands in a sentence. */
function nameOf(c: Ctx, by: Across, name: string): string {
  if (by === 'quarter') return `${name.slice(5)} ${name.slice(0, 4)}`
  if (by === 'month' || by === 'paymonth') return c.f.month(name)
  if (by === 'flow') return flowName(name, c.lang)
  if (by === 'weekday' || by === 'payday') return valueName('weekday', name, c.lang)
  return by === 'wait' || by === 'path' ? name : valueName(by, name, c.lang)
}
/** The items of one group, as a condition; nothing for groups that cannot be filtered by. */
function only(by: Across, name: string): Condition | null {
  if (by === 'quarter') return { ordered: quarterMonths(name) }
  if (by === 'month') return { ordered: [name, name] }
  if (by === 'weekday') return { weekday: [name as 'mon'] }
  return by === 'wait' || by === 'path' || by === 'payday' || by === 'paymonth' ? null : { by, is: [name] }
}
const overTime = (by: Across) => by === 'month' || by === 'quarter' || by === 'paymonth'

// ---- Two directions at once

export function cross(c: Ctx, s: Of<'cross'>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { measure: m, where } = s
  const mask = maskOf(c, where)
  const [g, h] = [groups(items, s.by), acrossOf(items, s.across)]
  const all = count2(items, m, g, h, mask).map((x) => (s.byNumber ? { ...x, value: x.hit } : x))
  const took = isSpan(m)
  const counts = m === 'items' || !!s.byNumber
  const total = all.reduce((a, x) => a + x.base, 0)
  // Small groups win every ranking by chance.
  const least = Math.max(30, Math.min(100, Math.round(total / 500)))
  const sumBy = (key: 'a' | 'b') => {
    const out = new Map<number, number>()
    for (const x of all) out.set(x[key], (out.get(x[key]) ?? 0) + x.base)
    return out
  }
  const [rowSize, colSize] = [sumBy('a'), sumBy('b')]
  // The stray orders of the last weeks make no column of their own.
  const cols = h.names.map((_, k) => k).filter((k) => (colSize.get(k) ?? 0) >= (overTime(s.across) ? Math.max(5, total / 1000) : 1))
  if (!overTime(s.across)) cols.sort((a, b) => colSize.get(b)! - colSize.get(a)!)
  const shownCols = cols.slice(0, overTime(s.across) ? 14 : 6)
  const order = [...rowSize].sort((a, b) => b[1] - a[1]).map(([k]) => k).filter((k) => g.names[k] !== undefined)
  // Items without a name in the file form no group that anybody could talk to.
  const named = (x: Cell) => g.names[x.a] !== '' && h.names[x.b] !== ''
  const enough = all.filter((x) => x.base >= least && cols.includes(x.b))
  const big = (enough.some(named) ? enough.filter(named) : enough).sort((x, y) => (s.least ? x.value - y.value : y.value - x.value))
  const place = (x: Cell): Rich => {
    const [a, b] = [nameOf(c, s.by, g.names[x.a]), nameOf(c, s.across, h.names[x.b])]
    return overTime(s.across) ? [`${a} ${de ? 'im' : 'in'} ${b}`] : [`${a} (${b})`]
  }
  const of = (x: Cell): Filter | null => {
    const [p, q] = [only(s.by, g.names[x.a]), only(s.across, h.names[x.b])]
    return p && q ? [...where, p, q] : null
  }
  const stat = took ? 'median' : counts ? 'count' : 'share'
  const val = (x: Cell): Rich => {
    const w = of(x)
    return [w ? shown(c, m, stat, w, x.value) : took ? f.days(x.value) : counts ? f.int(x.value) : f.pct(x.value)]
  }
  const best = big[0]
  const w = measureWords(m)
  const both = `${say(GROUP[s.by].one, lang)} ${de ? 'und' : 'and'} ${say(ACROSS(s.across).one, lang)}`
  if (!best) return { headline: [de ? 'Dafür gibt es zu wenige Positionen.' : 'There are too few items for that.'], body: [], next: asks(lang, 'biggest') }
  const rows = order.slice(0, 8)
  if (!rows.includes(best.a)) rows[rows.length - 1] = best.a
  const usual = counts ? 0 : took ? span(items, m, mask).median : rate(share(items, m as ShareId, mask))
  const title = took ? say(w.title, lang) : cap(say(w.topic, lang))
  const headline: Rich = took
    ? de ? r`Am ${s.least ? 'kürzesten' : 'längsten'} dauert es bei ${place(best)}: ${val(best)}.` : r`It takes ${s.least ? 'shortest' : 'longest'} for ${place(best)}: ${val(best)}.`
    : de ? r`${s.least ? 'Am niedrigsten' : 'Am höchsten'}: ${place(best)} mit ${val(best)}.` : r`${s.least ? 'Lowest' : 'Highest'}: ${place(best)}, ${val(best)}.`
  const more = big.slice(1, 4)
  const body: Rich[] = []
  if (!took && !counts) body.push(de ? r`Das sind ${countOf(c, m, of(best) ?? where)} Positionen. Im Durchschnitt sind es ${shown(c, m, 'share', where, usual)}.` : r`That is ${countOf(c, m, of(best) ?? where)} items. The average is ${shown(c, m, 'share', where, usual)}.`)
  if (more.length) body.push(de ? r`Danach kommen ${joinRich(more.map((x): Rich => [...place(x), ' (', ...val(x), ')']), c)}.` : r`Next come ${joinRich(more.map((x): Rich => [...place(x), ' (', ...val(x), ')']), c)}.`)
  // Two or three rows are few enough to read them out.
  if (order.length <= 3 && cols.length <= 6 && !took)
    for (const a of order) {
      const line = cols.flatMap((b) => all.filter((x) => x.a === a && x.b === b))
      body.push(r`${nameOf(c, s.by, g.names[a])}: ${line.flatMap((x, k): Rich => [k ? ', ' : '', `${nameOf(c, s.across, h.names[x.b]).replace(/ (?=20\d\d$).*/, '')} `, of(x) ? shown(c, m, 'count', of(x)!) : f.int(x.hit), ...(counts ? [] : [' (', ...val(x), ')'])])}.`)
    }
  const note: Rich = [
    ...(enough.length < all.length ? [de ? `Kombinationen mit weniger als ${f.int(least)} Positionen zählen nicht mit, denn ihre Werte sind meist Zufall. ` : `Combinations with fewer than ${f.int(least)} items do not count here, because their values are mostly chance. `] : []),
    ...(overTime(s.across) && !counts ? [de ? 'Bestellungen ab September 2018 sind zum Teil noch nicht abgeschlossen; ihre Werte können noch steigen.' : 'Orders from September 2018 on are partly unfinished, so their values may still rise.'].filter(() => items.source !== 'file') : []),
  ]
  const [rowAt, colAt] = [new Map(rows.map((x, k) => [x, k])), new Map(shownCols.map((x, k) => [x, k]))]
  const labels: Record<string, Label> = {}
  const narrowCols = shownCols.length > 5
  shownCols.forEach((k, j) => {
    const long = overTime(s.across) && s.across !== 'quarter' ? f.monthShort(h.names[k]) : cap(nameOf(c, s.across, h.names[k]))
    const cond = only(s.across, h.names[k])
    labels[`col:${j}`] = { text: [], small: [long], tiny: narrowCols ? [long.slice(0, 1)] : undefined, tap: cond ? { look: [cond] } : undefined }
  })
  rows.forEach((k, j) => {
    const cond = only(s.by, g.names[k])
    labels[`row:${j}`] = { text: [cap(nameOf(c, s.by, g.names[k]))], tap: cond ? { look: [cond] } : undefined }
  })
  for (const x of all) {
    const [a, b] = [rowAt.get(x.a), colAt.get(x.b)]
    if (a === undefined || b === undefined) continue
    const top = x === best
    const cond = of(x)
    const text = took ? f.int(x.value) : counts ? f.int(x.value) : f.pct(x.value, narrowCols ? 0 : 1)
    labels[`cell:${a}:${b}:value`] = { text: top ? [text] : [], small: top ? undefined : [text], tiny: narrowCols && !top ? [''] : undefined }
    labels[`cell:${a}:${b}`] = { text: [], tap: cond ? { look: cond } : undefined }
  }
  // A duration has no yes or no: what took longer than usual is in colour.
  const d = took ? days(items, m) : null
  const p = isShare(m) ? property(items, m) : m === 'items' ? property(items, 'problem') : null
  const is = (i: number) => (mask && !mask[i] ? 0 : d ? (d[i] === d[i] ? (d[i] > usual ? 2 : 1) : 0) : p!.base[i] ? 1 + p!.hit[i] : 0)
  const seen = took ? INK.strong : inkOf(m)
  return {
    headline: headline.map((x, k) => (k ? x : typeof x === 'string' ? cap(x) : x)),
    body,
    note: note.length ? note : undefined,
    picture: {
      build: (room) => gridScene(items, room, { rows: rows.length, cols: shownCols.length, rowOf: (i) => rowAt.get(g.of[i]) ?? -1, colOf: (i) => colAt.get(h.of[i]) ?? -1, is, best: colAt.has(best.b) ? rowAt.get(best.a)! * shownCols.length + colAt.get(best.b)! : undefined }, took ? () => INK.strong : paint(items, m === 'items' ? 'problem' : m)),
      labels,
      legend: took ? [{ ink: seen, text: de ? `länger als ${f.days(usual)}` : `longer than ${f.days(usual)}` }] : m === 'problem' || m === 'items' ? legendOf(c, (i) => is(i) > 0 && rowAt.has(g.of[i])) : [{ ink: seen === INK.strong ? INK.strong : seen, text: say(w.cases, lang) }, { ink: INK.calm, text: de ? 'alle anderen' : 'all others' }],
      needs: (_, phone) => (phone ? 90 + 72 * rows.length : 80 + 58 * rows.length),
      alt: `${title}, ${both}: ${big.slice(0, 12).map((x) => [...place(x), ' ', ...val(x)].map((y) => (typeof y === 'string' ? y : y.text)).join('')).join('; ')}`,
    },
    table: {
      file: 'cross',
      head: [say(GROUP[s.by].one, lang), say(ACROSS(s.across).one, lang), title, de ? 'Fälle' : 'Cases', de ? 'Positionen' : 'Items'].filter((_, k) => k !== 3 || (!took && !counts)),
      rows: [...all].filter((x) => cols.includes(x.b)).sort((x, y) => +(y.base >= least) - +(x.base >= least) || y.value - x.value).map((x) => [[cap(nameOf(c, s.by, g.names[x.a]))], [nameOf(c, s.across, h.names[x.b])], val(x), ...(took || counts ? [] : [[f.int(x.hit)]]), [f.int(x.base)]]),
    },
    winner: { by: s.by, name: g.names[best.a] },
    next: [askWhy(m, [only(s.by, g.names[best.a])].filter((x) => x !== null), lang), ...asks(lang, 'first')],
  }
}

// ---- Better or worse

export function shift(c: Ctx, s: Of<'shift'>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { measure: m, where } = s
  const g = groups(items, s.by)
  const [from, to] = s.from && s.to ? [s.from, s.to] : halves(items)
  if (!from || !to) return { headline: [de ? 'Dafür reichen die Monate nicht: Es gibt nur einen.' : 'There are not enough months for that: there is only one.'], body: [], next: asks(lang, 'first', 'biggest') }
  const both = [from, to].map((x) => {
    const cells = count2(items, m, g, { names: [''], of: new Int8Array(items.n) }, maskOf(c, [...where, { ordered: x }]))
    return new Map(cells.map((y) => [y.a, y]))
  })
  const good = m === 'clean' || m === 'paid'
  const all = [...both[0].keys()].flatMap((k) => (both[1].has(k) && g.names[k] !== undefined ? [{ key: k, name: g.names[k], a: both[0].get(k)!, b: both[1].get(k)! }] : []))
  // The rate of a handful of items jumps by chance.
  const least = Math.max(20, Math.min(s.by === 'vendor' ? 100 : 200, Math.round(items.n / (s.by === 'vendor' ? 2500 : 1250))))
  const enough = all.filter((x) => Math.min(x.a.base, x.b.base) >= least)
  const big = enough.some((x) => x.name) ? enough.filter((x) => x.name) : enough
  const change = (x: (typeof all)[number]) => (x.b.value - x.a.value) * (good ? -1 : 1)
  const sorted = [...big].sort((x, y) => (s.worse ? change(y) - change(x) : change(x) - change(y)))
  const hits = sorted.filter((x) => (s.worse ? change(x) > 0 : change(x) < 0))
  const [w1, w2] = [from, to].map((x) => whenPhrase(x, lang))
  const many = say(GROUP[s.by].many, lang)
  const took = isSpan(m)
  const name = (x: (typeof all)[number]) => nameOf(c, s.by, x.name)
  const cond = (x: (typeof all)[number], t: [string, string]): Filter => [...where, ...[only(s.by, x.name)].filter((y) => y !== null), { ordered: t }]
  const val = (x: (typeof all)[number], k: 0 | 1) => shown(c, m, took ? 'median' : 'share', cond(x, k ? to : from), (k ? x.b : x.a).value)
  const points = (x: (typeof all)[number]) => {
    const d = Math.abs(x.b.value - x.a.value)
    return took ? f.days(d) : de ? `${f.dec(100 * d)} Prozentpunkte` : `${f.dec(100 * d)} percentage points`
  }
  const title = say(took ? SPAN_WORDS[m].title : measureWords(m).topic, lang)
  const note: Rich = [de ? `Verglichen werden Bestellungen ${w1} und ${w2}. Gezählt sind ${many} mit mindestens ${f.int(least)} Positionen in beiden Zeiträumen, denn kleine Quoten springen zufällig.` : `This compares orders placed ${w1} and ${w2}. Only ${many} with at least ${f.int(least)} items in both periods count, because small rates jump by chance.`]
  if (!hits.length) return { headline: [de ? `Keine: ${s.worse ? 'Schlechter' : 'Besser'} geworden ist hier niemand mit genug Positionen.` : `None: nobody with enough items got ${s.worse ? 'worse' : 'better'} here.`], body: [], note, next: asks(lang, 'trend', 'biggest') }
  const [top, ...others] = hits
  const next = others.slice(0, 3)
  const headline: Rich = de
    ? r`Am stärksten ${s.worse ? 'verschlechtert' : 'verbessert'}: ${name(top)}, von ${val(top, 0)} auf ${val(top, 1)}.`
    : r`${cap(name(top))} got ${s.worse ? 'worse' : 'better'} the most: from ${val(top, 0)} to ${val(top, 1)}.`
  const drawn = hits.slice(0, 4)
  const short = (t: [string, string]) => (t[0] === t[1] ? f.monthShort(t[0]) : `${f.monthShort(t[0])}–${f.monthShort(t[1])}`)
  const bars: Row[] = drawn.flatMap((x, k): Row[] => [
    { id: `was:${k}`, name: `${name(x)}, ${short(from)}`, value: x.a.value, text: [val(x, 0)] },
    { id: `is:${k}`, name: short(to), value: x.b.value, text: [val(x, 1)] },
  ])
  const month = groups(items, 'month')
  const inside = (i: number, t: [string, string]) => {
    const x = month.names[month.of[i]]
    return x !== undefined && x >= t[0] && x <= t[1]
  }
  const p = took || m === 'items' ? null : property(items, m as ShareId)
  const mask = maskOf(c, where)
  const at = new Map(drawn.map((x, k) => [x.key, k]))
  const slot = (i: number) => {
    const k = at.get(g.of[i])
    if (k === undefined || (mask && !mask[i]) || (p && !p.hit[i])) return -1
    return inside(i, from) ? 2 * k : inside(i, to) ? 2 * k + 1 : -1
  }
  const grew = big.filter((x) => change(x) > 0).length
  return {
    headline,
    body: [
      [`${cap(title)}: ${points(top)} ${took ? (de ? (s.worse ? 'mehr' : 'weniger') : s.worse ? 'more' : 'less') : de ? 'Unterschied' : 'difference'}${took ? '' : de ? `, bei ${f.int(top.a.base)} und ${f.int(top.b.base)} Positionen` : `, on ${f.int(top.a.base)} and ${f.int(top.b.base)} items`}.`],
      ...(next.length ? [de ? r`Danach kommen ${joinRich(next.map((x): Rich => [`${name(x)} (`, val(x, 0), ' auf ', val(x, 1), ')']), c)}.` : r`Next come ${joinRich(next.map((x): Rich => [`${name(x)} (`, val(x, 0), ' to ', val(x, 1), ')']), c)}.`] : []),
      [de ? `Insgesamt wurden ${f.int(big.length - grew)} von ${f.int(big.length)} ${many} besser und ${f.int(grew)} schlechter.` : `Overall, ${f.int(big.length - grew)} of ${f.int(big.length)} ${many} got better and ${f.int(grew)} got worse.`],
    ],
    note,
    picture: barsPicture(c, bars, slot, took || m === 'problem' ? 'problem' : paint(items, m)),
    table: {
      file: 'change',
      head: [say(GROUP[s.by].one, lang), cap(w1), cap(w2), de ? 'Unterschied' : 'Difference', de ? 'Positionen vorher' : 'Items before', de ? 'Positionen nachher' : 'Items after'],
      rows: sorted.map((x) => [[cap(name(x))], [val(x, 0)], [val(x, 1)], [`${x.b.value > x.a.value ? '+' : '−'}${points(x)}`], [f.int(x.a.base)], [f.int(x.b.base)]]),
    },
    winner: { by: s.by, name: top.name },
    next: [askWhy(m, [only(s.by, top.name)].filter((x) => x !== null), lang), ...asks(lang, 'trend')],
  }
}

// ---- What comes first

const NOUN: Record<string, Pair> = {
  'Record Invoice Receipt': ['the invoice was booked', 'war die Rechnung gebucht'],
  'Vendor creates invoice': ['the vendor dated the invoice', 'war die Rechnung datiert'],
  'Record Goods Receipt': ['the goods arrived', 'war die Ware da'],
  'Create Purchase Order Item': ['the order was placed', 'war bestellt'],
  'Clear Invoice': ['the invoice was paid', 'war die Rechnung bezahlt'],
}
const did = (step: string, de: boolean) => NOUN[step]?.[de ? 1 : 0] ?? (de ? `kam „${stepWords(step).event[1]}“` : `"${stepWords(step).event[0]}" came`)

export function before(c: Ctx, s: Of<'before'>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const { where } = s
  const mask = maskOf(c, where)
  const x = earlier(items, s.first, s.then, mask)
  if (!x.n) return { headline: [de ? 'Beide Schritte zusammen kommen hier nicht vor.' : 'The two steps do not occur together here.'], body: [], next: asks(lang, 'long') }
  const [a, b] = [did(s.first, de), did(s.then, de)]
  const later = de ? b.replace(/^(war|kam) (.+)$/, '$2 $1') : b
  const often = s.yesNo ? (x.ahead >= 0.5 * x.n ? (de ? 'Ja, meistens: ' : 'Yes, mostly: ') : x.ahead >= 0.2 * x.n ? (de ? 'Ja, manchmal: ' : 'Yes, sometimes: ') : x.ahead ? (de ? 'Selten: ' : 'Rarely: ') : de ? 'Nein: ' : 'No: ') : ''
  const body: Rich[] = [[de ? `Das sind ${f.int(x.ahead)} von ${f.int(x.n)} Positionen, bei denen es beides gibt.` : `That is ${f.int(x.ahead)} of the ${f.int(x.n)} items that have both.`]]
  if (s.by) {
    const g = groups(items, s.by)
    const own = g.names.map((name) => ({ name, base: 0, hit: 0 }))
    for (let i = 0; i < items.n; i++) if (x.both[i] && own[g.of[i]]) (own[g.of[i]].base++, (own[g.of[i]].hit += x.hit[i]))
    const top = own.filter((y) => y.name && y.hit).sort((y, z) => z.hit - y.hit).slice(0, 3)
    const list = joinRich(top.map((y): Rich => [`${nameOf(c, s.by!, y.name)} (${de ? `${f.int(y.hit)} von ${f.int(y.base)}` : `${f.int(y.hit)} of ${f.int(y.base)}`})`]), c)
    if (top.length) body.push(de ? r`Am häufigsten kommt das vor bei ${list}.` : r`It happens most often at ${list}.`)
  }
  // An invoice has two dates, and they tell two stories.
  const twin = ({ 'Record Invoice Receipt': 'Vendor creates invoice', 'Vendor creates invoice': 'Record Invoice Receipt' } as Record<string, string>)[s.first]
  if (twin && items.paths?.activities.some((y) => y.name === twin)) {
    const y = earlier(items, twin, s.then, mask)
    const dated = twin === 'Vendor creates invoice'
    if (y.n)
      body.push(
        de
          ? [dated ? `Geht man nach dem Datum, das der Lieferant auf die Rechnung schreibt, sind es ${f.int(y.ahead)} (${f.pct(y.ahead / y.n)}): Viele Rechnungen sind schon unterwegs, während die Ware noch geliefert wird.` : `Gebucht war die Rechnung nur bei ${f.int(y.ahead)} (${f.pct(y.ahead / y.n)}) schon vorher.`]
          : [dated ? `By the date the vendor writes on the invoice it is ${f.int(y.ahead)} (${f.pct(y.ahead / y.n)}): many invoices are on their way while the goods are still being delivered.` : `Only ${f.int(y.ahead)} (${f.pct(y.ahead / y.n)}) had the invoice booked before that.`],
      )
  }
  return {
    headline: de ? [`${often}Bei ${f.pct(x.ahead / x.n)} der Positionen${where.length ? ` ${inScope(where, lang)}` : ''} ${a}, bevor ${later}.`] : [`${often}${often ? 'for' : 'For'} ${f.pct(x.ahead / x.n)} of the items${where.length ? ` ${inScope(where, lang)}` : ''}, ${a} before ${later}.`],
    body,
    picture: barsPicture(
      c,
      [
        { id: 'first', name: `${de ? 'Zuerst' : 'First'}: ${say(stepWords(s.first).event, lang)}`, value: x.ahead, text: [f.int(x.ahead)] },
        { id: 'then', name: `${de ? 'Zuerst' : 'First'}: ${say(stepWords(s.then).event, lang)}`, value: x.n - x.ahead, text: [f.int(x.n - x.ahead)] },
      ],
      (i) => (x.both[i] ? 1 - x.hit[i] : -1),
      'problem',
    ),
    next: asks(lang, 'long', 'biggest'),
  }
}

// ---- Two kinds of change

export function versus(c: Ctx, s: Of<'versus'>): Piece {
  const { lang, items, f } = c
  const de = lang === 'de'
  const { where } = s
  const sides = s.steps.map((step) => {
    const m = `step:${step}` as ShareId
    const own: Filter = [...where, { step }]
    return { step, m, own, n: run(items, { measure: m, stat: 'count', where }), took: run(items, { measure: 'order_paid', stat: 'median', where: own }) }
  })
  const [more, less] = sides[0].n >= sides[1].n ? sides : [sides[1], sides[0]]
  const [slow, fast] = sides[0].took >= sides[1].took ? sides : [sides[1], sides[0]]
  const many = (x: (typeof sides)[number]) => say(stepWords(x.step).many, lang)
  const at = where.length ? ` ${inScope(where, lang)}` : ''
  if (!more.n) return { headline: [de ? `Weder ${many(more)} noch ${many(less)} kommen hier vor.` : `There are neither ${many(more)} nor ${many(less)} here.`], body: [], next: asks(lang, 'biggest', 'first') }
  const out = maskOf(c, where)
  const props = sides.map((x) => property(items, x.m))
  // An item with both stands in one of the bars only, but it is counted in both numbers.
  const slot = (i: number) => (out && !out[i] ? -1 : props[0].hit[i] && (!props[1].hit[i] || i % 2) ? 0 : props[1].hit[i] ? 1 : -1)
  return {
    headline: de
      ? r`Häufiger sind ${many(more)}: ${shown(c, more.m, 'count', where)} Positionen${at}, gegenüber ${shown(c, less.m, 'count', where)} mit ${many(less)}.`
      : r`${cap(many(more))} are more common: ${shown(c, more.m, 'count', where)} items${at}, against ${shown(c, less.m, 'count', where)} with ${many(less)}.`,
    body: [
      ...(slow.took === slow.took && fast.took === fast.took
        ? [
            de
              ? r`Mit ${many(slow)} geht auch die längere Zeit einher: ${shown(c, 'order_paid', 'median', slow.own)} von der Bestellung bis zur Zahlung, bei ${many(fast)} ${shown(c, 'order_paid', 'median', fast.own)}, im ganzen Unternehmen ${shown(c, 'order_paid', 'median', where)} (Median).`
              : r`${cap(many(slow))} also go with the longer time: ${shown(c, 'order_paid', 'median', slow.own)} from order to payment, ${shown(c, 'order_paid', 'median', fast.own)} for ${many(fast)}, and ${shown(c, 'order_paid', 'median', where)} in the whole company (median).`,
            [de ? 'Das heißt nicht, dass die Änderung aufhält: Bestellungen, die länger offen sind, werden auch öfter geändert.' : 'That does not mean the change causes the delay: orders that stay open longer also get changed more often.'],
          ]
        : []),
    ],
    picture: barsPicture(c, sides.map((x, k): Row => ({ id: `side:${k}`, name: cap(many(x)), value: x.n, text: [shown(c, x.m, 'count', where)], small: x.took === x.took ? [f.days(x.took)] : undefined })), slot, paint(items, 'changed')),
    next: asks(lang, 'waiting', 'first'),
  }
}

// ---- The usual size of an item

export function worth(c: Ctx, s: Of<'worth'>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const mask = maskOf(c, s.where)
  const list: number[] = []
  let sum = 0
  let all = 0
  const every: number[] = []
  for (let i = 0; i < items.n; i++) {
    const v = items.value![i]
    if (s.where.length) (all += v), every.push(v)
    if (mask && !mask[i]) continue
    list.push(v)
    sum += v
  }
  const middle = (x: number[]) => quantile(Float64Array.from(x).sort(), 0.5)
  const mean = sum / Math.max(1, list.length)
  const median = middle(list)
  const units = items.source === 'file' ? '' : de ? ' Werteinheiten' : ' value units'
  const scope = s.where.length ? itemsPhrase(s.where, lang, { one: true }) : de ? 'Position' : 'item'
  return {
    headline: de ? [`Im Durchschnitt ist eine ${scope} ${f.int(Math.round(mean))}${units} wert, typisch sind aber nur ${f.int(Math.round(median))} (Median).`] : [`The average ${scope} is worth ${f.int(Math.round(mean))}${units}, but the typical one only ${f.int(Math.round(median))} (median).`],
    body: [
      [de ? `Wenige sehr große Bestellungen ziehen den Durchschnitt nach oben; die Hälfte der ${f.int(list.length)} Positionen liegt darunter.` : `A few very large orders pull the average up; half of the ${f.int(list.length)} items are at or below the median.`],
      ...(s.where.length ? [[de ? `Im ganzen Unternehmen sind es im Durchschnitt ${f.int(Math.round(all / items.n))} und im Median ${f.int(Math.round(middle(every)))}.` : `In the whole company the average is ${f.int(Math.round(all / items.n))} and the median ${f.int(Math.round(middle(every)))}.`]] : []),
    ],
    note: items.source === 'file' ? undefined : [de ? 'Das sind keine Euro: Die Beträge wurden vor der Veröffentlichung mit einem unbekannten Faktor verändert. Vergleichen kann man sie nur untereinander.' : 'These are not euros: the amounts were changed by an unknown factor before the data was published. They can only be compared with each other.'],
    picture: s.where.length ? fieldPicture(c, 'problem', s.where) : undefined,
    next: asks(lang, 'value'),
  }
}

export function loyal(c: Ctx, s: Of<'loyal'>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  if (s.free) return spotless(c, s.free, s.where)
  const own = ordersOf(items, maskOf(c, s.where))
  const { orders } = s
  if (orders === undefined) return busiest(c, own, s.where)
  const all = own.reduce((a, x) => a + (x ? 1 : 0), 0)
  const n = own.reduce((a, x) => a + (x === orders ? 1 : 0), 0)
  const few = own.reduce((a, x) => a + (x > orders ? x : 0), 0)
  const at = s.where.length ? ` ${inScope(s.where, lang)}` : ''
  const times = de ? (orders === 1 ? 'nur ein einziges Mal' : `genau ${f.word(orders)}mal`) : orders === 1 ? 'only once' : `exactly ${f.word(orders)} times`
  const { of } = items.dims.vendor
  const bars: Row[] = [
    { id: 'few', name: de ? `${orders === 1 ? 'Eine Bestellung' : `${cap(f.word(orders))} Bestellungen`}` : `${cap(f.word(orders))} order${orders === 1 ? '' : 's'}`, value: n, text: [de ? `${f.int(n)} Lieferanten` : `${f.int(n)} vendors`] },
    { id: 'more', name: de ? 'Alle anderen' : 'All others', value: all - n, text: [de ? `${f.int(all - n)} Lieferanten` : `${f.int(all - n)} vendors`] },
  ]
  return {
    headline: de ? [`Bei ${f.int(n)} Lieferanten wurde${at} ${times} bestellt.`] : [`${f.int(n)} vendors got an order${at} ${times}.`],
    body: [
      [de ? `Das sind ${f.pct(n / all)} der ${f.int(all)} Lieferanten. Gezählt werden Bestellungen, nicht ihre einzelnen Positionen.` : `That is ${f.pct(n / all)} of the ${f.int(all)} vendors. Purchase orders are counted, not their single items.`],
      ...(few ? [[de ? `Die übrigen bekamen zusammen ${f.int(few)} Bestellungen.` : `The others got ${f.int(few)} orders between them.`]] : []),
    ],
    picture: barsPicture(c, bars, (i) => (own[of[i]] === orders ? 0 : own[of[i]] ? 1 : -1), 'problem'),
    next: asks(lang, 'biggest'),
  }
}

/** "Which vendor got the most purchase orders?" */
function busiest(c: Ctx, own: Uint32Array, where: Filter): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const { of, names } = items.dims.vendor
  const all = own.reduce((a, x) => a + x, 0)
  const top = names.map((name, key) => ({ name, key, n: own[key] })).filter((x) => x.n).sort((a, b) => b.n - a.n)
  const at = where.length ? ` ${inScope(where, lang)}` : ''
  const [first, ...rest] = top
  const slot = new Map(top.slice(0, 10).map((x, k) => [x.key, k]))
  return {
    headline: de ? [`Die meisten Bestellungen gingen${at} an ${first.name}: ${f.int(first.n)}.`] : [`${first.name} got the most purchase orders${at}: ${f.int(first.n)}.`],
    body: [
      [de ? `Danach kommen ${f.list(rest.slice(0, 4).map((x) => `${x.name} (${f.int(x.n)})`))}.` : `Next come ${f.list(rest.slice(0, 4).map((x) => `${x.name} (${f.int(x.n)})`))}.`],
      [de ? `Insgesamt sind es ${f.int(all)} Bestellungen. Eine Bestellung kann viele Positionen haben.` : `There are ${f.int(all)} purchase orders in total. One order can hold many items.`],
    ],
    picture: barsPicture(c, top.slice(0, 10).map((x): Row => ({ id: `vendor:${x.key}`, name: x.name, value: x.n, text: [f.int(x.n)] })), (i) => slot.get(of[i]) ?? -1, 'problem'),
    table: { file: 'orders-by-vendor', head: [say(GROUP.vendor.one, lang), de ? 'Bestellungen' : 'Purchase orders', de ? 'Anteil' : 'Share'], rows: top.map((x) => [[x.name], [f.int(x.n)], [f.pct(x.n / all)]]) },
    winner: { by: 'vendor', name: first.name },
    next: asks(lang, 'first', 'value'),
  }
}

/** "How many vendors have no problems at all?" */
function spotless(c: Ctx, m: ShareId, where: Filter): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const g = groups(items, 'vendor')
  const rows = count2(items, m, g, { names: [''], of: new Int8Array(items.n) }, maskOf(c, where))
  const clean = rows.filter((x) => !x.hit)
  const size = clean.reduce((a, x) => a + x.base, 0)
  const total = rows.reduce((a, x) => a + x.base, 0)
  const free = new Set(clean.map((x) => x.a))
  const large = [...clean].sort((x, y) => y.base - x.base)
  const topic = say(measureWords(m).topic, lang)
  const what = m === 'problem' ? (de ? 'kein einziges Problem' : 'not a single problem') : de ? `keinen Fall (${topic})` : `no case (${topic})`
  const at = where.length ? ` ${inScope(where, lang)}` : ''
  return {
    headline: de ? [`${f.int(clean.length)} von ${f.int(rows.length)} Lieferanten hatten${at} ${what}.`] : [`${f.int(clean.length)} of ${f.int(rows.length)} vendors had ${what}${at}.`],
    body: [
      [de ? `Das sind ${f.pct(clean.length / rows.length)} der Lieferanten, aber nur ${f.pct(size / total)} der Positionen: Es sind vor allem kleine, im Schnitt mit ${f.int(size / Math.max(1, clean.length))} Positionen.` : `That is ${f.pct(clean.length / rows.length)} of the vendors but only ${f.pct(size / total)} of the items: they are mostly small, with ${f.int(size / Math.max(1, clean.length))} items on average.`],
      ...(large.length ? [[de ? `Die größten davon: ${f.list(large.slice(0, 3).map((x) => `${g.names[x.a]} (${f.int(x.base)} Positionen)`))}.` : `The largest of them: ${f.list(large.slice(0, 3).map((x) => `${g.names[x.a]} (${f.int(x.base)} items)`))}.`]] : []),
    ],
    picture: barsPicture(c, [
      { id: 'free', name: de ? 'Ohne Fall' : 'Without a case', value: size, text: [de ? `${f.int(clean.length)} Lieferanten` : `${f.int(clean.length)} vendors`] },
      { id: 'other', name: de ? 'Alle anderen' : 'All others', value: total - size, text: [de ? `${f.int(rows.length - clean.length)} Lieferanten` : `${f.int(rows.length - clean.length)} vendors`] },
    ], (i) => (free.has(g.of[i]) ? 0 : 1), 'problem'),
    table: { file: 'vendors-without', head: [say(GROUP.vendor.one, lang), de ? 'Positionen' : 'Items'], rows: large.map((x) => [[g.names[x.a]], [f.int(x.base)]]) },
    next: asks(lang, 'first', 'biggest'),
  }
}

/** The number of items in an order, in a few steps. */
const SIZES: [number, number][] = [[1, 1], [2, 5], [6, 20], [21, Infinity]]

/** "Do larger orders have more problems?" */
export function size(c: Ctx, s: Of<'size'>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const { order } = items.steps!
  const many = new Uint32Array(items.n)
  for (let i = 0; i < items.n; i++) many[order[i]]++
  const at = (i: number) => SIZES.findIndex(([a, b]) => many[order[i]] >= a && many[order[i]] <= b)
  const p = property(items, s.measure)
  const mask = maskOf(c, s.where)
  const rows = SIZES.map(() => ({ base: 0, hit: 0 }))
  for (let i = 0; i < items.n; i++) if ((!mask || mask[i]) && p.base[i]) (rows[at(i)].base++, (rows[at(i)].hit += p.hit[i]))
  const name = ([a, b]: [number, number]) => (a === b ? (de ? 'eine Position' : 'one item') : b === Infinity ? (de ? `mehr als ${a - 1} Positionen` : `more than ${a - 1} items`) : de ? `${a} bis ${b} Positionen` : `${a} to ${b} items`)
  const used = SIZES.map((x, k) => ({ x, k, ...rows[k] })).filter((x) => x.base >= 20)
  const [low, high] = [used[0], used[used.length - 1]]
  const w = measureWords(s.measure)
  const up = rate(high) - rate(low)
  const good = s.measure === 'clean' || s.measure === 'paid'
  const yes = !s.claim ? '' : Math.abs(up) < 0.01 ? (de ? 'Kaum ein Unterschied. ' : 'Hardly any difference. ') : (up > 0) !== good === (s.claim === 'more') ? (de ? 'Ja. ' : 'Yes. ') : de ? 'Nein. ' : 'No. '
  const slot = new Map(used.map((x, k) => [x.k, k]))
  return {
    headline: de ? [`${yes}Bei Bestellungen mit ${name(high.x).replace('eine Position', 'einer Position')} sind es ${f.pct(rate(high))}, bei einer einzigen Position ${f.pct(rate(low))}.`] : [`${yes}Orders with ${name(high.x)} are at ${f.pct(rate(high))}, orders with a single item at ${f.pct(rate(low))}.`],
    body: [[`${cap(say(w.topic, lang))}: ${f.list(used.map((x) => `${name(x.x)} ${f.pct(rate(x))} (${f.int(x.hit)} ${de ? 'von' : 'of'} ${f.int(x.base)})`))}.`]],
    picture: barsPicture(c, used.map((x): Row => ({ id: `size:${x.k}`, name: cap(name(x.x)), value: rate(x), text: [f.pct(rate(x))], small: [de ? `${f.int(x.base)} Positionen` : `${f.int(x.base)} items`] })), (i) => ((mask && !mask[i]) || !p.hit[i] ? -1 : (slot.get(at(i)) ?? -1)), s.measure === 'problem' ? 'problem' : paint(items, s.measure)),
    next: asks(lang, 'biggest', 'first'),
  }
}

/** "What share is paid within 30 days?" Only items that got that far can be counted. */
export function within(c: Ctx, s: Of<'within'>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const mask = maskOf(c, s.where)
  const took = days(items, s.span)
  let n = 0
  let hit = 0
  for (let i = 0; i < items.n; i++) if ((!mask || mask[i]) && took[i] === took[i]) (n++, (hit += +(took[i] <= s.days)))
  const w = SPAN_WORDS[s.span]
  const from = say(w.from, lang)
  const median = shown(c, s.span, 'median', s.where)
  const at = s.where.length ? ` ${inScope(s.where, lang)}` : ''
  if (!n) return { headline: [de ? 'Dafür gibt es keine Positionen.' : 'There are no items for that.'], body: [], next: asks(lang, 'long') }
  return {
    headline: de ? [`${s.yesNo ? (2 * hit > n ? 'Ja: ' : 'Nein: ') : ''}${f.pct(hit / n)} schaffen es${at} ${from} in höchstens ${f.int(s.days)} Tagen.`] : [`${s.yesNo ? (2 * hit > n ? 'Yes: ' : 'No: ') : ''}${f.pct(hit / n)} make it ${from} within ${f.int(s.days)} days${at}.`],
    body: [
      [de ? `Das sind ${f.int(hit)} von ${f.int(n)} Positionen, bei denen beides vorkommt.` : `That is ${f.int(hit)} of the ${f.int(n)} items that have both dates.`],
      de ? r`Die Hälfte braucht höchstens ${median} (Median).` : r`Half of them need ${median} or less (median).`,
    ],
    picture: barsPicture(c, [
      { id: 'in', name: de ? `höchstens ${f.int(s.days)} Tage` : `${f.int(s.days)} days or less`, value: hit, text: [f.int(hit)] },
      { id: 'out', name: de ? 'länger' : 'longer', value: n - hit, text: [f.int(n - hit)] },
    ], (i) => (took[i] !== took[i] ? -1 : took[i] <= s.days ? 0 : 1), 'problem'),
    next: asks(lang, 'long', 'slowest'),
  }
}

// ---- The views of the app as answers

export function view(c: Ctx, s: Of<'view'>): Piece {
  const de = c.lang === 'de'
  const name = say(PAGE_NAME[s.page], c.lang)
  const a = isPage(s.page) ? scene(s.page, c, { ...VIEW, ...s.view }) : null
  if (!a) return { headline: [de ? `Dafür reichen diese Daten nicht: „${name}“ braucht mehr davon.` : `This data is not enough for that: "${name}" needs more of it.`], body: [], next: asks(c.lang, 'biggest') }
  const { body, guess, note, letter, picture, table, code, kpis, extra } = a
  let { headline } = a
  // "Is the price changed after the goods arrived?" The share is the answer, the picture gives the rest.
  if (s.step && s.page === 'changes') {
    const { n, late } = lateSteps(c.items, s.step, 'Record Goods Receipt')
    const many = say(stepWords(s.step).many, c.lang)
    if (n) return {
      headline: de ? [`${c.f.pct(late / n, 0)} der ${many} kamen erst, als die Ware schon da war.`] : [`${c.f.pct(late / n, 0)} of the ${many} came only after the goods had arrived.`],
      body: [[de ? `Das sind ${c.f.int(late)} von ${c.f.int(n)} Positionen.` : `That is ${c.f.int(late)} of ${c.f.int(n)} items.`], headline],
      picture, table, door: { text: de ? `„${name}“ öffnen` : `Open "${name}"`, tap: { page: s.page, look: s.where.length ? s.where : undefined } },
      next: asks(c.lang, 'waiting', 'first'),
    }
  }
  if (s.claim && s.page === 'blocks') {
    const at = (step: Condition): number => run(c.items, { measure: 'booked_paid', stat: 'median', where: [step] })
    const lifted = 'Remove Payment Block'
    headline = [at({ step: lifted }) > at({ step: lifted, not: true }) ? (de ? 'Ja. ' : 'Yes. ') : de ? 'Nein. ' : 'No. ', ...headline]
  }
  return {
    headline,
    body,
    guess,
    note,
    letter,
    picture,
    table,
    code,
    kpis,
    extra: extra === 'powerbi' || extra === 'author' ? extra : undefined,
    door: { text: de ? `„${name}“ öffnen` : `Open "${name}"`, tap: { page: s.page, view: s.view, look: s.where.length ? s.where : undefined } },
    winner: a.reads?.winner as Piece['winner'],
    next: asks(c.lang, 'waiting', 'first').filter(() => s.page !== 'waiting').concat(s.page === 'waiting' ? asks(c.lang, 'biggest', 'first') : []),
  }
}

