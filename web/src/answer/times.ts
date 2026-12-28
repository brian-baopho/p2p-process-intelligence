// Answers about time: how long, where the days go, how something developed over the months.

import { acrossOf, quarterMonths, quarterOf } from '../engine/cross.ts'
import { days, openMonths, property, rate, share, shareBy, spanBy, type ShareId, type SpanId } from '../engine/measure.ts'
import { isSpan, partOf, run, type Percentile } from '../engine/query.ts'
import { legs } from '../engine/why.ts'
import type { Filter } from '../engine/select.ts'
import { daysScene } from '../stage/pictures.ts'
import { INK } from '../crowd/formation.ts'
import { r, type Rich } from '../text/rich.ts'
import type { Piece } from './counts.ts'
import { barsPicture, byProblem, dative, fieldPicture, legendOf, maskOf, paint, shown, tagen, type Row } from './kit.ts'
import { period } from './period.ts'
import { inScope } from './phrases.ts'
import type { Ctx, PictureSpec, Step } from './types.ts'
import { asks, askSlow } from './questions.ts'
import { cap, measureWords, say, SPAN_WORDS, type Pair } from './words.ts'

export function daysPicture(c: Ctx, id: SpanId, where: Filter, marks: { id: string; day: number; text: Rich; small?: Rich }[], last: number): PictureSpec {
  const { items, f, lang } = c
  const de = lang === 'de'
  const labels: PictureSpec['labels'] = {}
  for (const m of marks) labels[m.id] = { text: m.text, small: m.small }
  for (let d = 0; d <= last; d += 5) labels[`day:${d}`] = { text: [d === 0 ? (de ? 'Tag 0' : 'Day 0') : f.int(d)] }
  const d = days(items, id)
  const mask = maskOf(c, where)
  return {
    build: (room) => daysScene(items, room, d, mask, last, byProblem(items), marks),
    labels,
    legend: legendOf(c, (i) => (!mask || mask[i] > 0) && d[i] >= 0 && d[i] < last),
    alt: de
      ? `Jeder Punkt steht bei dem Tag, an dem die Position fertig war. ${marks.map((m) => `${m.text.map((t) => (typeof t === 'string' ? t : t.text)).join('')}`).join('; ')}.`
      : `Every dot stands at the day the item was done. ${marks.map((m) => `${m.text.map((t) => (typeof t === 'string' ? t : t.text)).join('')}`).join('; ')}.`,
  }
}

/** What is true of an item at the end of a span, and since when the days are counted. */
const DONE: Record<SpanId, { is: Pair; since: Pair }> = {
  order_paid: { is: ['paid', 'bezahlt'], since: ['the order', 'nach der Bestellung'] },
  order_goods: { is: ['delivered', 'geliefert'], since: ['the order', 'nach der Bestellung'] },
  goods_booked: { is: ['invoiced', 'abgerechnet'], since: ['the goods receipt', 'nach dem Wareneingang'] },
  order_booked: { is: ['invoiced', 'abgerechnet'], since: ['the order', 'nach der Bestellung'] },
  booked_paid: { is: ['paid', 'bezahlt'], since: ['booking the invoice', 'nach der Buchung der Rechnung'] },
  goods_paid: { is: ['paid', 'bezahlt'], since: ['the goods receipt', 'nach dem Wareneingang'] },
  bill_paid: { is: ['paid', 'bezahlt'], since: ['the invoice date', 'nach dem Rechnungsdatum'] },
  bill_order: { is: ['ordered', 'bestellt'], since: ['the invoice', 'nach der Rechnung'] },
}

/** How long it takes, the slowest tenth, and which part of the way takes the time. */
export function time(c: Ctx, s: Extract<Step, { kind: 'time' }>): Piece {
  const { lang, items, f } = c
  const de = lang === 'de'
  const { where } = s
  const id = s.span ?? 'order_paid'
  const w = SPAN_WORDS[id]
  const median = shown(c, id, 'median', where)
  const p90 = shown(c, id, 'p90', where)
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const mean = shown(c, id, 'mean', where)
  const asked = s.stat && s.stat !== 'p90' ? shown(c, id, s.stat, where) : null
  const from = say(w.from, lang)
  const [done, since] = [say(DONE[id].is, lang), say(DONE[id].since, lang)]
  const body: Rich[] = []
  let headline = de
    ? r`${cap(from)} dauert es${scope} im Median ${median}. Die langsamsten 10 % brauchen ${p90} oder mehr.`
    : r`${cap(from)} takes ${median}${scope}; the slowest 10% need ${p90} or more.`
  if (asked && s.stat === 'mean')
    headline = de
      ? r`Im Durchschnitt dauert es${scope} ${from} ${asked}. Die Hälfte der Positionen ist nach ${dative(median)} ${done}.`
      : r`On average it takes ${asked}${scope} ${from}. Half of the items are ${done} within ${median}.`
  else if (asked && s.stat === 'sd') {
    headline = de
      ? r`Die Standardabweichung beträgt${scope} ${asked}, bei einem Durchschnitt von ${dative(mean)} ${from}.`
      : r`The standard deviation is ${asked}${scope}, around an average of ${mean} ${from}.`
    const [low, high] = [shown(c, id, 'p25', where), shown(c, id, 'p75', where)]
    body.push(de ? r`Anschaulicher: Die mittlere Hälfte der Positionen braucht zwischen ${low.text.replace(/ .*/, '')} und ${dative(high)}.` : r`Easier to picture: the middle half of the items takes between ${low.text.replace(/ .*/, '')} and ${high}.`)
  } else if (asked) {
    const part = f.pct(partOf(s.stat as Percentile), 0)
    headline = de
      ? r`${part} der Positionen sind${scope} spätestens ${asked} ${since} ${done}.`
      : r`${part} of the items${scope} are ${done} within ${asked} of ${since}.`
    body.push(de ? r`Der Median liegt bei ${dative(median)}, bei den langsamsten 10 % sind es ${p90} oder mehr.` : r`The median is ${median}; the slowest 10% need ${p90} or more.`)
  }
  let guess: Rich | undefined
  if (id === 'order_paid') {
    const parts = legs(items, where)
    const value = (k: number) => parts[k].inside
    const slow = where.length ? parts.slice(1).reduce((a, b) => (b.inside - b.outside > a.inside - a.outside ? b : a)) : parts.slice(1).reduce((a, b) => (b.inside > a.inside ? b : a))
    body.push(
      de
        ? r`Die Etappen, jeweils im Median: ${f.days(value(1))} bis zur Ware, danach ${f.days(value(2))} bis zur gebuchten Rechnung und ${f.days(value(3))} bis zur Zahlung.`
        : r`The legs, as medians: ${f.days(value(1))} until the goods arrive, then ${f.days(value(2))} until the invoice is booked and ${f.days(value(3))} until it is paid.`,
    )
    if (where.length)
      body.push(
        de
          ? r`Überall sonst dauert der ganze Weg ${f.days(parts[0].outside)}. Der größte Unterschied liegt ${legWhere(slow.id, 'de')}: ${f.days(slow.inside)} gegenüber ${tagen(f.days(slow.outside))}.`
          : r`Everywhere else the whole way takes ${f.days(parts[0].outside)}. The biggest difference is ${legWhere(slow.id, 'en')}: ${f.days(slow.inside)} instead of ${f.days(slow.outside)}.`,
      )
    guess = [de ? 'Vereinbarte Zahlungsziele stehen nicht in den Daten. Eine lange Zeit nach der Rechnung kann also so gewollt sein.' : 'Agreed payment terms are not in the data, so a long time after the invoice may be exactly as intended.']
  } else body.push([say(w.means, lang)])
  // "p90 of Logistics compared with the rest": the same number for everybody else.
  const [only1] = where
  if (s.stat && s.stat !== 'sd' && where.length === 1 && only1 && 'by' in only1 && !only1.not) {
    const others = shown(c, id, s.stat, [{ ...only1, not: true }])
    if (s.stat === 'p90') body.unshift(de ? r`Bei allen anderen brauchen die langsamsten 10 % ${others} oder mehr.` : r`Everywhere else the slowest 10% need ${others} or more.`)
    else body.unshift(de ? r`Bei allen anderen sind es ${others}.` : r`Everywhere else it is ${others}.`)
  }
  const only = id === 'order_paid' ? (de ? 'Gezählt werden nur bezahlte Positionen.' : 'Only paid items are counted.') : ''
  if (s.stat !== 'mean' && s.stat !== 'sd') body.push(de ? r`Der Durchschnitt liegt bei ${dative(mean)}.${only && ` ${only}`}` : r`The average is ${mean}.${only && ` ${only}`}`)
  else if (only) body.push([only])
  const mid = run(items, { measure: id, stat: 'median', where })
  const slowest = run(items, { measure: id, stat: 'p90', where })
  const last = Math.max(10, Math.ceil((slowest * 1.35) / 10) * 10)
  return {
    headline,
    body,
    guess,
    picture: daysPicture(
      c,
      id,
      where,
      [
        { id: 'median', day: mid, text: r`${median}`, small: [de ? `die Hälfte ist ${done}` : `half are ${done}`] },
        { id: 'p90', day: slowest, text: r`${p90}`, small: [de ? `9 von 10 sind ${done}` : `9 in 10 are ${done}`] },
      ],
      last,
    ),
    next: [askSlow(where, lang), ...asks(lang, 'slowest')],
  }
}

export const legWhere = (id: SpanId, lang: Ctx['lang']): string =>
  ({
    order_goods: ['before the goods arrive', 'vor dem Wareneingang'],
    goods_booked: ['between the goods and the booked invoice', 'zwischen Wareneingang und gebuchter Rechnung'],
    booked_paid: ['after the invoice is booked', 'nach der Buchung der Rechnung'],
  })[id as 'order_goods']?.[lang === 'de' ? 1 : 0] ?? say(SPAN_WORDS[id].from, lang)

const SUMMER = ['07', '08']

export function trend(c: Ctx, s: Extract<Step, { kind: 'trend' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { measure: m, where } = s
  const mask = maskOf(c, where)
  const g = acrossOf(items, s.quarters ? 'quarter' : 'month')
  const late = openMonths(items, mask)
  // A quarter counts as finished when all of its months are.
  const open = s.quarters ? new Set([...late].map(quarterOf)) : late
  const long = (name: string) => (s.quarters ? `${name.slice(5)} ${name.slice(0, 4)}` : f.month(name))
  const months = isSpan(m)
    ? spanBy(items, m, g, mask).map((x) => ({ name: x.name, key: x.key, value: x.median, size: x.n, hit: x.n }))
    : shareBy(items, m === 'items' ? 'problem' : (m as ShareId), g, mask).map((x) => ({ name: x.name, key: x.key, value: m === 'items' ? x.items : rate(x), size: x.items, hit: m === 'items' ? x.items : x.hit }))
  const usual = months.reduce((a, x) => a + x.size, 0) / Math.max(1, months.length)
  // A month with a handful of orders (the log ends in mid-January) says nothing.
  const rows = months.filter((x) => x.size >= Math.max(20, usual * 0.05) && x.value === x.value)
  const dropped = months.filter((x) => x.size > 0 && !rows.includes(x))
  const atEnd = dropped.every((x) => rows.every((y) => y.key < x.key))
  const where1 = (name: string): Filter => [...where, { ordered: s.quarters ? quarterMonths(name) : [name, name] }]
  if (rows.length < 2) {
    const only = long((rows[0] ?? months[0]).name)
    return {
      headline: [de ? `Dafür reicht die Zeit nicht: Genug Positionen gibt es nur im ${only}.` : `There is not enough time in the data for that: only ${only} has enough items.`],
      body: [],
      picture: fieldPicture(c, m, where),
      next: asks(lang, 'biggest'),
    }
  }
  const val = (x: (typeof rows)[number]) => shown(c, m, isSpan(m) ? 'median' : m === 'items' ? 'count' : 'share', where1(x.name), x.value)
  const settled = rows.filter((x) => !open.has(x.name))
  const first = settled[0] ?? rows[0]
  const last = settled[settled.length - 1] ?? rows[rows.length - 1]
  const high = rows.reduce((a, b) => (b.value > a.value ? b : a))
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const w = measureWords(m)
  const topic = say(isSpan(m) ? w.title : w.topic, lang)
  // Within one year its number is said once, at the end.
  const years = [...new Set(rows.map((x) => x.name.slice(0, 4)))]
  const month = (x: { name: string }) => (years.length > 1 ? long(x.name) : long(x.name).replace(/ \d{4}$/, ''))
  const year = years.length > 1 ? '' : ` ${years[0]}`
  const paid = shareBy(items, 'paid', g, mask)
  const paidShare = (name: string) => f.pct(rate(paid.find((x) => x.name === name)!), 0)
  const lateOnes = rows.filter((x) => open.has(x.name))
  let headline: Rich
  const body: Rich[] = []
  let guess: Rich | undefined
  if (m === 'items') {
    const full = rows.filter((x) => x.size > usual * 0.2)
    const mean = full.reduce((a, x) => a + x.value, 0) / full.length
    const low = full.reduce((a, b) => (b.value < a.value ? b : a))
    const second = full.filter((x) => x !== low).reduce((a, b) => (b.value < a.value ? b : a))
    const summer = full.filter((x) => SUMMER.includes(x.name.slice(5)))
    const spring = full.filter((x) => Number(x.name.slice(5)) <= 6)
    const before = spring.reduce((a, x) => a + x.value, 0) / Math.max(1, spring.length)
    if (s.focus === 'summer' && summer.length && spring.length > 2) {
      const dip = summer.reduce((a, x) => a + x.value, 0) / summer.length / before - 1
      const real = dip < -0.2
      headline = de
        ? r`${real ? 'Im Sommer wird deutlich weniger bestellt' : 'Im Sommer gibt es höchstens eine kleine Delle'}. ${summer.flatMap((x, k): Rich => [k ? ' und ' : '', `${k ? 'im' : 'Im'} ${month(x)} ${k ? '' : 'waren es '}`, val(x)])} Positionen, von Januar bis Juni im Schnitt rund ${f.int(Math.round(before / 100) * 100)} pro Monat.`
        : r`${real ? 'Yes' : 'No, a small dip at most'}. ${summer.flatMap((x, k): Rich => [k ? ' and ' : '', `${month(x)} ${k ? '' : 'had '}`, val(x), k ? '' : ' items'])}, against about ${f.int(Math.round(before / 100) * 100)} a month from January to June.`
      body.push(
        de
          ? r`Am schwächsten waren ${month(low)} (${val(low)}) und ${month(second)} (${val(second)}), nicht der Sommer.`
          : r`The weakest months were ${month(low)} (${val(low)}) and ${month(second)} (${val(second)}), not the summer.`,
      )
    } else if (s.focus === 'end' && !where.length && dropped.length && atEnd) {
      const n = dropped.reduce((a, x) => a + x.size, 0)
      headline = de
        ? r`Hier enden die Daten: Sie enthalten die Bestellungen aus ${years[0]}, und aus dem ${f.list(dropped.map((x) => long(x.name)))} sind nur noch ${f.int(n)} Positionen dabei.`
        : r`The data ends there: it holds the orders placed in ${years[0]}, and only ${f.int(n)} items from ${f.list(dropped.map((x) => long(x.name)))} are in it.`
      body.push(de ? r`Vorher waren es im Schnitt ${f.int(mean)} Positionen pro Monat, am wenigsten im ${month(low)} (${val(low)}).` : r`Before that it was ${f.int(mean)} items a month on average, fewest in ${month(low)} (${val(low)}).`)
    } else {
      headline = de
        ? r`Im Schnitt ${f.int(mean)} Positionen pro ${s.quarters ? 'Quartal' : 'Monat'}${scope}, am meisten im ${month(high)} (${val(high)}), am wenigsten im ${month(low)} (${val(low)}).`
        : r`On average ${f.int(mean)} items a ${s.quarters ? 'quarter' : 'month'}${scope}, most in ${month(high)} (${val(high)}), fewest in ${month(low)} (${val(low)}).`
    }
  } else if (s.focus === 'end' && !isSpan(m) && lateOnes.length) {
    const e = lateOnes.slice(-2)
    const asked = s.claim && s.month ? rows.find((x) => x.name === s.month) : undefined
    const usualRate = share(items, m as ShareId, mask)
    const up = asked && asked.value > rate(usualRate)
    // "It went up in December, right?": first the number, then why it is not to be trusted.
    const answer: Rich = asked
      ? de
        ? r`${(s.claim === 'more') === up ? 'Ja' : 'Nein'}, im ${month(asked)} waren es ${val(asked)}, im ganzen Zeitraum ${shown(c, m, 'share', where)}. `
        : r`${(s.claim === 'more') === up ? 'Yes' : 'No'}, it was ${val(asked)} in ${month(asked)}, against ${shown(c, m, 'share', where)} over the whole period. `
      : []
    headline = [
      ...answer,
      de
        ? 'Das sieht nur besser aus. Viele Bestellungen vom Jahresende sind noch nicht abgeschlossen, und was noch schiefgeht, steht nicht mehr in den Daten.'
        : 'It only looks better. Many orders from the end of the year are not finished yet, and what still goes wrong is no longer in the data.',
    ]
    body.push(
      de
        ? r`${e.flatMap((x, k): Rich => [k ? '; ' : '', `Bestellungen aus dem ${month(x)}: ${val(x).text}, aber erst ${paidShare(x.name)} sind bezahlt`])}. Fair vergleichen lassen sich die Monate bis ${month(last)}: von ${dative(val(first))} im ${month(first)} auf ${val(last)} im ${month(last)}.`
        : r`${e.flatMap((x, k): Rich => [k ? '; orders' : 'Orders', ` from ${month(x)}: ${val(x).text}, but only ${paidShare(x.name)} are paid`])}. The months up to ${month(last)} can be compared fairly: from ${val(first)} in ${month(first)} to ${val(last)} in ${month(last)}.`,
    )
  } else if (isSpan(m) && s.focus === 'end') {
    const e = lateOnes.slice(-2)
    headline = de
      ? [`${s.claim ? 'Nein, das' : 'Das'} ist keine echte Verbesserung, sondern ein Effekt der Daten. Von den Bestellungen vom Jahresende sind erst die schnellen bezahlt, und nur bezahlte haben eine Durchlaufzeit.`]
      : [`${s.claim ? 'No, that' : 'That'} is not a real improvement but an effect of the data. At the end of the year only the fast orders are paid, and only paid ones have a duration.`]
    if (e.length)
      body.push(
        de
          ? r`${e.flatMap((x, k): Rich => [...(k ? ['; '] : []), `Bestellungen aus dem ${month(x)}: ${val(x).text}, aber erst ${paidShare(x.name)} sind bezahlt`])}. Im ${month(first)} waren es ${val(first)}.`
          : r`${e.flatMap((x, k): Rich => [k ? '; orders' : 'Orders', ` from ${month(x)}: ${val(x).text}, but only ${paidShare(x.name)} are paid`])}. In ${month(first)} it was ${val(first)}.`,
      )
    body.push([de ? `Die Daten enden im ${period(c).end}. Fair vergleichen lassen sich nur Monate, in denen fast alles bezahlt ist.` : `The data ends in ${period(c).end}. Only months in which nearly everything is paid can be compared fairly.`])
  } else {
    const change = first.value ? last.value / first.value - 1 : last.value ? Infinity : 0
    const better = m === 'clean' || m === 'paid' ? change > 0 : change < 0
    // Months go up and down anyway. A change within that range is not a trend.
    const values = settled.map((x) => x.value)
    const wobble = !isSpan(m) && settled.length > 3 && Math.abs(last.value - first.value) < 0.6 * (Math.max(...values) - Math.min(...values)) && Math.abs(last.value - first.value) < 0.01
    const flat = Math.abs(change) < 0.05 || wobble
    // Two cases in one month and none in another are chance, whatever their rate does.
    const cases = isSpan(m) ? Infinity : settled.reduce((a, x) => a + x.value * x.size, 0)
    const few = cases < 12 * settled.length && Math.max(first.size, last.size) < 1000
    const word = few ? (de ? 'Zu wenige Fälle für einen Trend' : 'Too few cases for a trend') : flat ? (s.claim ? (de ? 'Weder besser noch schlechter' : 'Neither better nor worse') : de ? 'Kaum verändert' : 'Hardly any change') : isSpan(m) ? (better ? (de ? 'Kürzer geworden' : 'It got shorter') : de ? 'Länger geworden' : 'It got longer') : better ? (de ? 'Besser geworden' : 'It got better') : de ? 'Schlechter geworden' : 'It got worse'
    headline = de
      ? r`${word}: von ${dative(val(first))} im ${month(first)} auf ${val(last)} im ${month(last)}${year} (${topic}${scope}).`
      : r`${word}: ${topic}${scope} went from ${val(first)} in ${month(first)} to ${val(last)} in ${month(last)}${year}.`
    if (high !== first && !open.has(high.name)) body.push(de ? r`Am höchsten war der Wert im ${month(high)} mit ${dative(val(high))}.` : r`It was highest in ${month(high)}, at ${val(high)}.`)
    if (lateOnes.length)
      body.push(
        de
          ? r`${s.quarters ? 'Die Quartale' : 'Die Monate'} danach (${lateOnes.flatMap((x, k): Rich => [...(k ? [', '] : []), `${month(x)} `, val(x)])}) lassen sich noch nicht vergleichen: Viele dieser Bestellungen sind noch nicht abgeschlossen, aus dem ${month(lateOnes[lateOnes.length - 1])} sind erst ${paidShare(lateOnes[lateOnes.length - 1].name)} bezahlt.`
          : r`The ${s.quarters ? 'quarters' : 'months'} after that (${lateOnes.flatMap((x, k): Rich => [...(k ? [', '] : []), `${month(x)} `, val(x)])}) cannot be compared yet: many of these orders are not finished, only ${paidShare(lateOnes[lateOnes.length - 1].name)} of ${month(lateOnes[lateOnes.length - 1])} is paid.`,
      )
    body.push([de ? 'Warum sich die Werte ändern, steht nicht in den Daten.' : 'Why the values change is not in the data.'])
  }
  const prop = !isSpan(m) && m !== 'items' ? property(items, m as ShareId) : null
  const slot = new Map(rows.map((x, k) => [x.key, k]))
  const bars: Row[] = rows.map((x) => ({ id: `month:${x.key}`, name: s.quarters ? x.name.slice(5) : f.monthShort(x.name), value: x.value, text: [val(x)], tinyText: prop ? f.pct(x.value, 0).replace(/\s%/, '\u200a%') : undefined }))
  const unripe = m === 'items' ? [] : rows.flatMap((x, k) => (open.has(x.name) ? [k] : []))
  const mixed = isSpan(m) || m === 'items' || m === 'problem'
  const ink = mixed ? byProblem(items) : paint(items, m)
  const faint = new Set(rows.filter((x) => open.has(x.name) && m !== 'items').map((x) => x.key))
  const groupOf = (i: number) => ((!mask || mask[i]) && (!prop || prop.hit[i]) ? (slot.get(g.of[i]) ?? -1) : -1)
  return {
    headline,
    body,
    guess,
    note: dropped.length ? [de ? `${f.list(dropped.map((x) => long(x.name)))}: nur ${f.int(dropped.reduce((a, x) => a + x.size, 0))} Positionen${atEnd ? ', weil die Daten dort enden' : ''}. ${dropped.length > 1 ? 'Diese Monate sind' : 'Dieser Monat ist'} nicht dargestellt.` : `${f.list(dropped.map((x) => long(x.name)))}: only ${f.int(dropped.reduce((a, x) => a + x.size, 0))} items${atEnd ? ' because the data ends there' : ''}. ${dropped.length > 1 ? 'These months are' : 'That month is'} not shown.`] : undefined,
    picture: barsPicture(c, bars, groupOf, (i) => (faint.has(g.of[i]) ? INK.soft : ink(i)), {
      upright: true,
      legend: mixed ? (i) => groupOf(i) >= 0 && !faint.has(g.of[i]) : undefined,
      over: unripe.length ? { from: unripe[0], to: unripe[unripe.length - 1], text: de ? 'noch offen' : 'still open' } : undefined,
    }),
    table: { head: [s.quarters ? (de ? 'Quartal der Bestellung' : 'Quarter of the order') : de ? 'Monat der Bestellung' : 'Month of the order', cap(topic), de ? 'Positionen' : 'Items', de ? 'Davon bezahlt' : 'Paid so far'], rows: rows.map((x) => [[long(x.name)], [val(x)], [f.int(x.size)], [paidShare(x.name)]]) },
    next: asks(lang, 'waiting', 'first'),
  }
}
