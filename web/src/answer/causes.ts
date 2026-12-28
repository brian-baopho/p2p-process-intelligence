// Answers about reasons and remedies: why something is high, what would happen without it, and
// what to do first. A reason is only given as far as the items show it: which few vendors make
// the difference, what they change, how long they wait. Anything beyond that is marked as a guess.

import { INK } from '../crowd/formation.ts'
import { BIT, type Check, type Items } from '../data/items.ts'
import { groups, openMonths, property, rate, share, shareBy, span, spanBy, WAIT_EDGES, type ShareId, type SpanId } from '../engine/measure.ts'
import { isSpan, run, type Measure } from '../engine/query.ts'
import { firstCorrection, GOODS_IN, select, type Condition, type Filter } from '../engine/select.ts'
import { whatIf, type Fix } from '../engine/whatif.ts'
import { concentration, drivers, LEGS, legs, outliers, type Drivers } from '../engine/why.ts'
import { r, recount, type Rich } from '../text/rich.ts'
import type { Piece } from './counts.ts'
import { half, rank, volume, waitName } from './counts.ts'
import { barsPicture, dative, fieldPicture, inkOf, isCheck, isVendor, joinRich, linePicture, maskOf, paint, shareInside, shown, tagen, type Row } from './kit.ts'
import { askAbout, askAverage, askFix, askMail, askMost, asks, askSlow, askWhy } from './questions.ts'
import { period } from './period.ts'
import { happened, inScope, scopeName, start } from './phrases.ts'
import { legWhere, time } from './times.ts'
import type { Ctx, Step } from './types.ts'
import { cap, isMany, measureWords, RULES, say, stepWords, type Pair } from './words.ts'

/** Number of purchase orders behind a set of items. */
export function ordersIn(items: Items, mask: Uint8Array): number {
  if (!items.steps) return 0
  const seen = new Set<number>()
  for (let i = 0; i < items.n; i++) if (mask[i]) seen.add(items.steps.order[i])
  return seen.size
}

/** What was changed, most common first. */
export function kindsOf(c: Ctx, where: Filter): { name: string; n: number; m: Measure }[] {
  if (!c.items.paths) return []
  return c.items.paths.activities
    .filter((a) => a.changes)
    .map((a) => ({ name: a.name, m: `step:${a.name}` as Measure, n: run(c.items, { measure: `step:${a.name}`, stat: 'count', where }) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
}

export function rulesOf(c: Ctx, where: Filter): { k: number; n: number; m: Measure }[] {
  return RULES.map((_, k) => ({ k, m: `rule:${k + 1}` as Measure, n: run(c.items, { measure: `rule:${k + 1}`, stat: 'count', where }) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
}

const waitIn = (c: Ctx, where: Filter) => (c.items.times ? run(c.items, { measure: 'order_goods', stat: 'median', where }) : NaN)

/** The check that stands out most inside a filter. */
export function striking(c: Ctx, where: Filter, not?: Check): Check {
  const mask = maskOf(c, where)
  const list = c.items.checks.filter((k) => k !== not).map((k) => {
    const inside = share(c.items, k, mask)
    const all = share(c.items, k)
    const usual = rate(all)
    return { k, extra: where.length ? inside.hit - usual * inside.base : inside.hit, lift: usual ? rate(inside) / usual : 0, hit: inside.hit }
  })
  const far = list.filter((x) => x.lift > 1.5 && x.hit >= 10)
  return (where.length && far.length ? far : list).sort((a, b) => b.extra - a.extra)[0].k
}

/** One sentence about the pattern behind a check, as far as the data shows it. */
export function pattern(c: Ctx, m: Measure, where: Filter): Rich[] {
  const { items, lang, f } = c
  const de = lang === 'de'
  const out: Rich[] = []
  if (m.startsWith('step:')) {
    // One kind of change: who has most of it. The other kinds would not answer the question.
    const most = (by: 'vendor' | 'area', n: number) =>
      where.some((x) => 'by' in x && x.by === by && !x.not)
        ? []
        : concentration(items, m as ShareId, by, 0.5, where)
            .groups.filter((x) => x.name)
            .slice(0, n)
            .map((x): Rich => r`${x.name} (${shown(c, m, 'count', [...where, { by, is: [x.name] }], x.hit)})`)
    const [areas, vendors] = [most('area', 2), most('vendor', 3)]
    if (areas.length > 1) out.push(de ? r`Die meisten Fälle liegen in ${joinRich(areas, c)}.` : r`Most cases are in ${joinRich(areas, c)}.`)
    if (vendors.length > 1) out.push(de ? r`Bei den Lieferanten liegen ${joinRich(vendors, c)} vorn.` : r`The vendors with the most are ${joinRich(vendors, c)}.`)
  } else if (m === 'changed') {
    const kinds = kindsOf(c, where).slice(0, 3)
    if (kinds.length)
      out.push(
        de
          ? r`Am häufigsten: ${joinRich(kinds.map((k) => r`${say(stepWords(k.name).many, lang)} (${shown(c, k.m, 'count', where, k.n)})`), c)}.`
          : r`Most common: ${joinRich(kinds.map((k) => r`${say(stepWords(k.name).many, lang)} (${shown(c, k.m, 'count', where, k.n)})`), c)}.`,
      )
  } else if (m === 'duties') {
    const rules = rulesOf(c, where)
    if (rules.length)
      out.push(
        de
          ? r`${rules.length > 1 ? 'Am häufigsten sind diese Paare' : 'Es geht um dieses Paar'} in einer Hand: ${joinRich(rules.map((x) => r`${RULES[x.k].name[1].replace(/^./, (s) => s.toLowerCase()).replace(/^rechnung/, 'Rechnung')} (${shown(c, x.m, 'count', where, x.n)})`), c)}.`
          : r`The ${rules.length > 1 ? 'pairs' : 'pair'} in one hand: ${joinRich(rules.map((x) => r`${RULES[x.k].name[0].toLowerCase()} (${shown(c, x.m, 'count', where, x.n)})`), c)}.`,
      )
  } else if (m === 'early' && items.times) {
    const gap = run(items, { measure: 'bill_order', stat: 'median', where: [...where, { check: 'early' }] })
    const mask = select(items, [...where, { check: 'early' }])
    const orders = ordersIn(items, mask)
    const cases = mask.reduce((a, b) => a + b, 0)
    if (gap === gap)
      out.push(
        de
          ? r`Die Rechnung ist dabei im Median ${shown(c, 'bill_order', 'median', [...where, { check: 'early' }], gap)} älter als die Bestellung${orders ? `, und die ${f.int(cases)} Positionen stecken in nur ${f.int(orders)} Bestellungen` : ''}.`
          : r`The invoice is ${shown(c, 'bill_order', 'median', [...where, { check: 'early' }], gap)} older than the order (median)${orders ? `, and the ${f.int(cases)} items sit in only ${f.int(orders)} orders` : ''}.`,
      )
  }
  return out
}

const GUESS: Record<Check, [string, string]> = {
  changed: [
    'Why an order was changed is not recorded. A possible explanation: quantity and price were not settled yet when the order was placed, and the longer it stays open, the more changes.',
    'Warum eine Bestellung geändert wurde, steht nicht in den Daten. Eine mögliche Erklärung: Menge und Preis standen beim Bestellen noch nicht fest, und je länger die Bestellung offen ist, desto mehr ändert sich.',
  ],
  early: [
    'The reason is not in the data. A possible explanation: things are bought first, and the order is entered afterwards to get the invoice paid.',
    'Der Grund steht nicht in den Daten. Eine mögliche Erklärung: Es wird zuerst gekauft, und die Bestellung wird nachgereicht, damit die Rechnung bezahlt werden kann.',
  ],
  duties: [
    'Why it is like that, and whether it was allowed, is not in the data. Small teams could explain it, in which the person who orders is also the one at the door.',
    'Warum das so ist und ob es erlaubt war, steht nicht in den Daten. Denkbar sind kleine Teams, in denen dieselbe Person bestellt und die Ware entgegennimmt.',
  ],
  prepaid: [
    'The data does not say whether a prepayment was agreed. The other explanation would be a goods receipt that was booked too late.',
    'Ob eine Anzahlung vereinbart war, steht nicht in den Daten. Die andere Erklärung wäre ein zu spät gebuchter Wareneingang.',
  ],
}
/** Reasons that fit one kind of change; the general guess is about quantities. */
const STEP_GUESS: Record<string, [string, string]> = {
  'Cancel Invoice Receipt': [
    'Why an invoice was cancelled is not recorded. A possible explanation: its amount did not match the order or the goods, so it was taken back and booked again.',
    'Warum eine Rechnung storniert wurde, steht nicht in den Daten. Eine mögliche Erklärung: Der Betrag passte nicht zur Bestellung oder zur Ware, und die Rechnung wurde neu gebucht.',
  ],
  'Cancel Goods Receipt': [
    'Why a goods receipt was cancelled is not recorded. A possible explanation: a wrong quantity was booked, or the goods went back.',
    'Warum ein Wareneingang storniert wurde, steht nicht in den Daten. Eine mögliche Erklärung: Es war die falsche Menge gebucht, oder die Ware ging zurück.',
  ],
  'Change Price': [
    'Why a price was changed is not recorded. A possible explanation: it was not settled yet when the order was placed, or the price list was out of date.',
    'Warum ein Preis geändert wurde, steht nicht in den Daten. Eine mögliche Erklärung: Er stand beim Bestellen noch nicht fest, oder die Preisliste war veraltet.',
  ],
}
/** Shopping carts: whoever fills the cart usually confirms the delivery as well. */
const CART: [string, string] = [
  'Why it is like that, and whether it was allowed, is not in the data. A possible explanation: these orders come from a shopping cart, and there the person who asked for the goods often also confirms that they have arrived.',
  'Warum das so ist und ob es erlaubt war, steht nicht in den Daten. Eine mögliche Erklärung: Diese Bestellungen kommen aus einem Einkaufswagen, und dort bestätigt oft dieselbe Person den Empfang, die die Ware angefordert hat.',
]
export const guessFor = (m: Measure, c: Ctx, where: Filter = []): Rich => [
  say(
    (m === 'duties' || m.startsWith('rule:')) && where.some((x) => 'by' in x && x.by === 'document' && !x.not && x.is.join() === 'EC Purchase order')
      ? CART
      : m.startsWith('step:')
        ? (STEP_GUESS[m.slice(5)] ?? GUESS.changed)
        : GUESS[isCheck(m) ? m : m.startsWith('rule:') ? 'duties' : 'changed'],
    c.lang,
  ),
]

/** Rates by waiting time, if they really climb. */
export function waitPattern(c: Ctx, id: ShareId, where: Filter = []) {
  const { items } = c
  if (!items.times) return null
  const g = groups(items, 'wait')
  const mask = maskOf(c, where)
  const { hit, base } = property(items, id)
  const rows = g.names.map((name, key) => ({ name, key, hit: 0, base: 0 }))
  for (let i = 0; i < items.n; i++) {
    const o = rows[g.of[i]]
    if (!o || (mask && !mask[i])) continue
    o.hit += hit[i]
    o.base += base[i]
  }
  const solid = rows.filter((x) => x.base >= 100)
  if (solid.length < 4) return null
  const first = solid[0]
  const last = solid[solid.length - 1]
  return rate(first) && rate(last) / rate(first) > 1.8 ? { rows: solid, first, last } : null
}

/** "The longer the goods take, the more often an order has to be corrected." */
export function waiting(c: Ctx, id: ShareId = 'changed'): Piece | null {
  const { items, lang } = c
  const de = lang === 'de'
  const p = waitPattern(c, id)
  if (!p) return null
  const span = (k: number): Filter => [{ took: 'order_goods', days: [WAIT_EDGES[k], WAIT_EDGES[k + 1]] }]
  const val = (x: (typeof p.rows)[number]) => shown(c, id, 'share', span(x.key), rate(x))
  const g = groups(items, 'wait')
  const { hit } = property(items, id)
  const slot = new Map(p.rows.map((x, k) => [x.key, k]))
  const bars: Row[] = p.rows.map((x) => ({ id: `wait:${x.key}`, name: waitName(x.name, lang), tiny: x.name.replace('-', '–'), tinyText: c.f.pct(rate(x), 0), value: rate(x), text: [val(x)] }))
  const long = WAIT_EDGES[p.last.key]
  // Does the rate climb because the order stays open, or anyway? The order of the steps tells.
  const when = id === 'changed' && items.source === 'company' && items.paths ? firstCorrection(items) : null
  const of = items.paths?.of
  const picture = barsPicture(c, bars, (i) => (hit[i] ? (slot.get(g.of[i]) ?? -1) : -1), when ? (i) => (when[of![i]] === 2 ? INK.pale : BIT.changed) : paint(items, id), {
    upright: true,
    tint: when ? undefined : inkOf(id),
    axis: de ? 'Tage von der Bestellung bis zur Lieferung' : 'Days from the order to the delivery',
  })
  if (when)
    picture.legend = [
      { ink: BIT.changed, text: de ? 'korrigiert, während die Ware unterwegs war' : 'corrected while the goods were on their way', tiny: de ? 'korrigiert vor der Lieferung' : 'corrected before delivery' },
      { ink: INK.pale, text: de ? 'erst danach' : 'only afterwards', tiny: de ? 'danach' : 'after it' },
    ]
  return {
    headline: de ? ['Je länger die Ware auf sich warten lässt, desto öfter muss die Bestellung korrigiert werden.'] : ['The longer the goods take, the more often an order has to be corrected.'],
    body: [
      ...(when ? [whileOpen(c)] : []),
      de
        ? r`Kommt die Ware in der ersten Woche, werden ${val(p.first)} der Positionen nachgearbeitet. Nach ${long} Tagen und mehr sind es ${val(p.last)}.`
        : r`When the goods arrive within a week, ${val(p.first)} of the items are reworked. After ${long} days or more it is ${val(p.last)}.`,
    ],
    guess: [
      de
        ? 'Was zuerst kommt, zeigen die Daten nicht: Langes Warten lässt mehr Zeit für Änderungen, und eine Änderung kann die Lieferung verzögern. Wahrscheinlich standen Menge und Preis beim Bestellen oft noch nicht fest.'
        : 'The data does not show what comes first: a long wait leaves more time for changes, and a change can delay the delivery. Probably quantity and price were often not settled when the order was placed.',
    ],
    picture,
    next: asks(lang, 'wait', 'kinds'),
  }
}

/** When corrections happen: the evidence that they belong to the waiting and not to the delivery. */
export function whileOpen(c: Ctx): Rich {
  const early = shown(c, 'changed', 'count', [{ corrected: 'before' }])
  const all = shown(c, 'changed', 'count', [{ step: GOODS_IN }])
  return c.lang === 'de'
    ? r`Korrigiert wird meist, solange die Ware noch unterwegs ist: so bei ${early} von ${all} korrigierten Positionen, die geliefert wurden.`
    : r`Most corrections come while the goods are still on their way: this was so for ${early} of ${all} corrected items that were delivered.`
}

/** Bars for the few groups that make the difference, and one for everybody else around them. */
function driverPicture(c: Ctx, id: ShareId, d: Drivers, where: Filter) {
  const { items, lang, f } = c
  const de = lang === 'de'
  const few = d.few.slice(0, 8)
  const keys = few.map((x) => x.key)
  const g = groups(items, d.by)
  const mask = maskOf(c, where)
  const { hit } = property(items, id)
  const slot = new Map(keys.map((k, s) => [k, s]))
  const rows: Row[] = few.map((x) => ({
    id: `${d.by}:${x.key}`,
    name: x.name,
    value: rate(x),
    text: [shown(c, id, 'share', [...where, { by: d.by as 'vendor', is: [x.name] }], rate(x))],
    small: [`${f.int(x.hit)} ${de ? 'von' : 'of'} ${f.int(x.base)}`],
    ask: d.by === 'vendor' || d.by === 'area' ? askAbout(x.name, d.by, lang) : undefined,
  }))
  const not: Filter = [...where, { by: d.by as 'vendor', is: d.few.map((x) => x.name), not: true }]
  rows.push({ id: 'rest', name: de ? `alle anderen${where.length ? ' dort' : ''}` : `everyone else${where.length ? ' there' : ''}`, value: d.without, text: [shown(c, id, 'share', not, d.without)] })
  const all = new Set(d.few.map((x) => x.key))
  return barsPicture(c, rows, (i) => (hit[i] && (!mask || mask[i]) ? (slot.get(g.of[i]) ?? (all.has(g.of[i]) ? -1 : few.length)) : -1), paint(items, id))
}

/** "Why there?" after a ranking by number: a big area has many cases even if its rate is low. */
function merelyBig(c: Ctx, m: ShareId, where: Filter): Piece | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const inside = share(items, m, select(items, where))
  const all = share(items, m)
  const outside = { hit: all.hit - inside.hit, base: all.base - inside.base }
  if (!inside.base || !outside.base || rate(inside) > rate(outside) * 1.02) return null
  const name = scopeName(where, lang)
  const n = shown(c, 'items', 'count', where)
  const total = shown(c, 'items', 'count')
  return {
    headline: de ? r`Weil dort viel bestellt wird: Auf ${name} entfallen ${n} von ${total} Positionen.` : r`Because a lot is ordered there: ${name} has ${n} of the ${total} items.`,
    body: [
      de
        ? r`Der Anteil selbst ist nicht hoch: ${happened(m, r`${shown(c, m, 'share', where)} der Positionen`, lang)}, sonst sind es ${f.pct(rate(outside))}.`
        : r`The rate itself is not high: ${shown(c, m, 'share', where)} of the items ${say(measureWords(m).did, lang)}, against ${f.pct(rate(outside))} elsewhere.`,
      ...worstArea(c, m, where),
    ],
    picture: fieldPicture(c, m, where),
    next: [askAverage(m, lang), askWhy(m, [], lang)],
  }
}

export function why(c: Ctx, s: Extract<Step, { kind: 'why' }>): Piece {
  const a = reasons(c, s)
  const de = c.lang === 'de'
  if (s.cause)
    return {
      ...a,
      headline: s.measure === 'blocked' ? [de ? 'Das steht nicht in den Daten: Sie zeigen, dass eine Zahlung gesperrt war, aber nicht, warum.' : 'The data does not say: it shows that a payment was blocked, but not why.'] : [de ? 'Das steht nicht in den Daten: Niemand hat den Grund einer Änderung festgehalten.' : 'The data does not say: nobody recorded the reason for a change.'],
      body: [[de ? 'Man sieht nur, wo es sich häuft. ' : 'It only shows where the cases pile up. ', ...a.headline], ...a.body],
    }
  // The answer goes on about the kind of problem that stands out; the rate asked about comes first.
  if (s.measure !== 'problem' || !s.where.length || a.body.length === 0) return a
  const inside = share(c.items, 'problem', select(c.items, s.where))
  const all = share(c.items, 'problem')
  const rest = rate({ hit: all.hit - inside.hit, base: all.base - inside.base })
  if (rate(inside) <= rest * 1.02 || a.headline.concat(...a.body).some((x) => typeof x !== 'string' && x.query?.measure === 'problem' && x.query.stat === 'share')) return a
  const here = shown(c, 'problem', 'share', s.where)
  return { ...a, body: [de ? r`Insgesamt haben ${here} der Positionen ein Problem, sonst sind es ${c.f.pct(rest)}.` : r`Overall, ${here} of the items have a problem, against ${c.f.pct(rest)} elsewhere.`, ...a.body] }
}

function reasons(c: Ctx, s: Extract<Step, { kind: 'why' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  let where = s.where
  // "Why is the worst vendor so bad": find it first.
  if (s.worst && !where.length) {
    const id: ShareId = isSpan(s.measure) || s.measure === 'items' ? 'problem' : (s.measure as ShareId)
    const usual = rate(share(items, id))
    const top = outliers(items, id, groups(items, 'vendor'), undefined, usual)[0]
    if (top) where = [{ by: 'vendor', is: [top.name] }]
  }
  if (isSpan(s.measure)) return s.measure === 'order_paid' ? slow(c, { ...s, where }) : slowLeg(c, s.measure, where)
  let m = (s.measure === 'items' ? 'problem' : s.measure) as ShareId
  const big = s.byNumber && where.length ? merelyBig(c, m, where) : null
  if (big) return big
  if (m === 'problem' && where.length) m = striking(c, where)
  if (m === 'unpaid' || m === 'paid') return unpaidWhy(c, where)
  if (m === 'clean') m = 'problem'
  if (!where.length) return company(c, m)
  const w = measureWords(m)
  const topic = say(w.topic, lang)
  const mask = select(items, where)
  const inside = share(items, m, mask)
  const all = share(items, m)
  const outside = { hit: all.hit - inside.hit, base: all.base - inside.base }
  const name = scopeName(where, lang)
  const here = inScope(where, lang)
  const inRate = shown(c, m, 'share', where)
  const outRate = f.pct(rate(outside))
  const standing: Rich = de
    ? r`${shareInside(c, m, where)}, sonst sind es ${outRate}.`
    : r`${cap(here)}, ${inRate} of the items ${say(w.did, lang)}, against ${outRate} elsewhere.`
  // A wrong premise is corrected, not explained.
  if (inside.base && rate(inside) <= rate(outside) * 1.02) {
    const other = striking(c, where)
    const otherIn = share(items, other, mask)
    const odd = other !== m && rate(otherIn) > 1.3 * rate(share(items, other)) && otherIn.hit >= 20
    return {
      headline: de
        ? r`Das stimmt so nicht: ${cap(name)} steht ${rate(inside) < rate(outside) * 0.97 ? 'besser da als der Rest' : 'nicht schlechter da als der Rest'}. ${cap(measureWords(m).title[1])}: ${inRate}, sonst ${outRate}.`
        : r`That is not the case: ${name} is ${rate(inside) < rate(outside) * 0.97 ? 'better than' : 'no worse than'} the rest. ${measureWords(m).title[0]}: ${inRate}, against ${outRate} elsewhere.`,
      body: [
        ...worstArea(c, m, where),
        ...(odd
          ? [
              de
                ? r`Auffällig ist dort etwas anderes: ${say(measureWords(other).topic, lang)} bei ${shown(c, other, 'share', where)} der Positionen, im ganzen Unternehmen sind es ${shown(c, other, 'share')}.`
                : r`Something else stands out there: ${say(measureWords(other).topic, lang)} on ${shown(c, other, 'share', where)} of the items, against ${shown(c, other, 'share')} in the whole company.`,
            ]
          : []),
      ],
      picture: fieldPicture(c, m, where),
      next: [askAverage(m, lang), ...(odd ? [askWhy(other, where, lang)] : [])],
    }
  }
  const vendorScope = where.some((x) => isVendor(x) && !x.not)
  const by = vendorScope ? null : drivers(items, m, 'vendor', where)
  const body: Rich[] = [standing]
  const nextFix = askFix(m, where, lang)
  const [pair] = m === 'duties' ? rulesOf(c, where) : []
  // Nearly every case is the same pair of jobs: that says more than a list of vendors.
  if (pair && !vendorScope && pair.n >= 0.9 * inside.hit && rate(inside) > 0.5) {
    const spread = concentration(items, m, 'vendor', 0.5, where)
    return {
      headline: de
        ? r`Weil dort fast immer dieselbe Person beides macht: „${RULES[pair.k].name[1]}“, bei ${shown(c, pair.m, 'count', where, pair.n)} von ${shown(c, 'items', 'count', where)} Positionen.`
        : r`Because the same person nearly always does both: "${RULES[pair.k].name[0].toLowerCase()}", on ${shown(c, pair.m, 'count', where, pair.n)} of ${shown(c, 'items', 'count', where)} items.`,
      body: [
        standing,
        ...(spread.groups.length > 1
          ? [de ? r`An einzelnen Lieferanten liegt es nicht: Die Fälle verteilen sich auf ${f.int(spread.groups.length)}.` : r`It is not down to a few vendors: the cases are spread over ${f.int(spread.groups.length)} of them.`]
          : []),
      ],
      guess: guessFor(m, c, where),
      picture: fieldPicture(c, m, where),
      next: [nextFix, askAverage(m, lang)],
    }
  }
  if (by && by.few.length && (by.explains || by.covers > 0.5)) {
    const names: Filter = [{ by: 'vendor', is: by.few.map((x) => x.name) }]
    const not: Filter = [...where, { by: 'vendor', is: by.few.map((x) => x.name), not: true }]
    const n = by.few.length
    const without = shown(c, m, 'share', not, by.without)
    const headline = de
      ? n === 1
        ? r`Es liegt an einem einzigen Lieferanten: Ohne ${by.few[0].name} ${wouldBe(by, 'de')} ${without}, ${by.explains ? ['so niedrig wie überall sonst'] : r`statt ${inRate}`}.`
        : r`Es liegt an ${f.word(n)} Lieferanten: Ohne sie ${wouldBe(by, 'de')} ${without}, ${by.explains ? ['so niedrig wie überall sonst'] : r`statt ${inRate}`}.`
      : n === 1
        ? r`It comes down to a single vendor: without ${by.few[0].name} it would be ${without}, ${by.explains ? ['as low as everywhere else'] : r`not ${inRate}`}.`
        : r`It comes down to ${f.word(n)} vendors: without them it would be ${without}, ${by.explains ? ['as low as everywhere else'] : r`not ${inRate}`}.`
    const lead = by.few.slice(0, 3)
    if (n > 1)
      body.push(
        de
          ? r`Ganz vorn: ${joinRich(lead.map((x) => r`${x.name} (${shown(c, m, 'count', [...where, { by: 'vendor', is: [x.name] }], x.hit)} von ${f.int(x.base)})`), c)}.`
          : r`The biggest: ${joinRich(lead.map((x) => r`${x.name} (${shown(c, m, 'count', [...where, { by: 'vendor', is: [x.name] }], x.hit)} of ${f.int(x.base)})`), c)}.`,
      )
    if (m === 'changed') {
      const inWait = waitIn(c, [...where, ...names])
      const others = waitIn(c, [{ by: 'vendor', is: by.few.map((x) => x.name), not: true }])
      if (inWait > 1.5 * others)
        body.push(
          de
            ? r`${n === 1 ? 'Dort' : 'Bei ihnen'} dauert es im Median ${shown(c, 'order_goods', 'median', [...where, ...names], inWait)}, bis die Ware kommt, bei allen anderen ${f.days(others)}. Und je länger eine Bestellung offen ist, desto öfter wird sie geändert.`
            : r`Their goods take ${shown(c, 'order_goods', 'median', [...where, ...names], inWait)} to arrive, ${f.days(others)} everywhere else (median). And the longer an order is open, the more often it is changed.`,
        )
    }
    body.push(...pattern(c, m, where))
    return {
      headline,
      body,
      guess: guessFor(m, c, where),
      picture: driverPicture(c, m, by, where),
      next: [nextFix, askMail(by.few[0].name, lang)],
    }
  }
  // Inside one vendor, or no few vendors stand out: what happens there, and where inside.
  const kinds = m === 'changed' ? kindsOf(c, where) : []
  const rules = m === 'duties' ? rulesOf(c, where) : []
  let headline: Rich
  if (kinds.length) {
    const k = kinds[0]
    headline = de
      ? r`${cap(here)} geht es vor allem um ${say(stepWords(k.name).many, lang)}: bei ${shown(c, k.m, 'count', where, k.n)} von ${shown(c, m, 'count', where)} nachgearbeiteten Positionen.`
      : r`${cap(here)} it is mostly about ${say(stepWords(k.name).many, lang)}: on ${shown(c, k.m, 'count', where, k.n)} of ${shown(c, m, 'count', where)} reworked items.`
    const inWait = waitIn(c, where)
    const others = waitIn(c, [])
    if (inWait > 1.5 * others)
      body.push(
        de
          ? r`Die Ware braucht dort im Median ${shown(c, 'order_goods', 'median', where, inWait)}, im ganzen Unternehmen ${shown(c, 'order_goods', 'median')}. Je länger eine Bestellung offen ist, desto öfter wird sie geändert.`
          : r`The goods take ${shown(c, 'order_goods', 'median', where, inWait)} there, ${shown(c, 'order_goods', 'median')} in the whole company (median). The longer an order is open, the more often it is changed.`,
      )
    if (kinds.length > 1) body.push(...pattern(c, m, where))
  } else if (rules.length) {
    const x = rules[0]
    headline = de
      ? r`${cap(here)} ist es fast immer dasselbe Paar: ${RULES[x.k].name[1]}, bei ${shown(c, x.m, 'count', where, x.n)} von ${shown(c, m, 'count', where)} Fällen.`
      : r`Almost always the same pair ${here}: ${RULES[x.k].name[0].toLowerCase()}, on ${shown(c, x.m, 'count', where, x.n)} of ${shown(c, m, 'count', where)} cases.`
    if (rules.length > 1) body.push(...pattern(c, m, where))
  } else if (m === 'early') {
    const third = all.hit ? inside.hit / all.hit : 0
    headline = de
      ? r`${cap(here)} wird offenbar erst gekauft und dann bestellt. Bei ${shown(c, m, 'count', where)} von ${shown(c, m, 'base', where)} Positionen (${inRate}) ist die Rechnung älter als die Bestellung.`
      : r`It looks as if ${name} is bought from first and ordered from later. On ${shown(c, m, 'count', where)} of ${shown(c, m, 'base', where)} items (${inRate}) the invoice is older than the order.`
    body.length = 0
    body.push(
      ...pattern(c, m, where),
      de ? r`Überall sonst sind es ${outRate}. ${vendorScope ? `Allein von hier kommen ${f.pct(third, 0)} aller Fälle im Unternehmen.` : ''}` : r`Everywhere else it is ${outRate}. ${vendorScope ? `This one place accounts for ${f.pct(third, 0)} of all cases in the company.` : ''}`,
    )
  } else {
    headline = de
      ? r`${cap(here)} ${isMany(m) ? 'sind' : 'ist'} ${topic} häufiger als sonst: ${inRate} gegenüber ${outRate}.`
      : r`${cap(topic)} ${isMany(m) ? 'are' : 'is'} more common ${here} than elsewhere: ${inRate} against ${outRate}.`
    body.length = 0
    body.push(de ? r`Das sind ${shown(c, m, 'count', where)} von ${shown(c, m, 'base', where)} Positionen.` : r`That is ${shown(c, m, 'count', where)} of ${shown(c, m, 'base', where)} items.`, ...pattern(c, m, where))
  }
  if (!vendorScope && by && by.few.length) {
    const half1 = concentration(items, m, 'vendor', 0.5, where)
    body.push(
      de
        ? r`Es sind nicht nur ein paar wenige: Die Hälfte der Fälle entfällt auf ${f.int(half1.count)} von ${f.int(half1.groups.length)} betroffenen Lieferanten.`
        : r`It is not just a few: half of the cases are spread over ${f.int(half1.count)} of the ${f.int(half1.groups.length)} vendors concerned.`,
    )
  }
  return {
    headline,
    body,
    guess: guessFor(m, c, where),
    picture: fieldPicture(c, m, where),
    next: vendorScope ? [nextFix, askMail(name, lang)] : [nextFix],
  }
}

/** "... and why?" after a comparison: what makes the difference between the two sides. */
export function gap(c: Ctx, s: Extract<Step, { kind: 'gap' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { high, low } = s
  const a = scopeName(high, lang)
  const b = scopeName(low, lang)
  const body: Rich[] = []
  if (isSpan(s.measure)) {
    const at = LEGS.map((id) => ({ id, a: run(items, { measure: id, stat: 'median', where: high }), b: run(items, { measure: id, stat: 'median', where: low }) }))
    const most = at.reduce((x, y) => (y.a - y.b > x.a - x.b ? y : x))
    const pair = (x: (typeof at)[number]) => r`${shown(c, x.id, 'median', high, x.a)} ${de ? 'gegenüber' : 'instead of'} ${de ? dative(shown(c, x.id, 'median', low, x.b)) : shown(c, x.id, 'median', low, x.b)}`
    return {
      headline: de ? r`Der Unterschied entsteht vor allem ${legWhere(most.id, 'de')}: ${pair(most)}.` : r`Most of the difference arises ${legWhere(most.id, 'en')}: ${pair(most)}.`,
      body: at.filter((x) => x !== most).map((x): Rich => (de ? r`${cap(legWhere(x.id, 'de'))}: ${pair(x)}.` : r`${cap(legWhere(x.id, 'en'))}: ${pair(x)}.`)),
      guess: [de ? 'Ob die Zeit so vereinbart war, steht nicht in den Daten.' : 'Whether this time was agreed is not in the data.'],
      next: [askSlow(high, lang)],
    }
  }
  let m = (s.measure === 'items' ? 'problem' : s.measure) as ShareId
  let headline: Rich | undefined
  if (m === 'problem') {
    const at = items.checks.map((k) => ({ k, a: rate(share(items, k, select(items, high))), b: rate(share(items, k, select(items, low))) }))
    const most = at.reduce((x, y) => (y.a - y.b > x.a - x.b ? y : x))
    const other = at.filter((x) => x.b - x.a > 0.2 * (most.a - most.b)).sort((x, y) => y.b - y.a - (x.b - x.a))[0]
    m = most.k
    const both = (k: Check, x: Filter, y: Filter) => r`${shown(c, k, 'share', x)} ${de ? 'gegenüber' : 'against'} ${shown(c, k, 'share', y)}`
    const topic = say(measureWords(m).topic, lang)
    headline = de ? r`Den Unterschied macht ${topic}: ${both(most.k, high, low)}.` : r`The difference is ${topic}: ${both(most.k, high, low)}.`
    if (other) body.push(de ? r`Umgekehrt ist es bei einem anderen Problem, ${say(measureWords(other.k).topic, lang)}: ${a} ${shown(c, other.k, 'share', high)}, ${b} ${shown(c, other.k, 'share', low)}.` : r`It is the other way round for ${say(measureWords(other.k).topic, lang)}: ${a} ${shown(c, other.k, 'share', high)}, ${b} ${shown(c, other.k, 'share', low)}.`)
  }
  const goal = rate(share(items, m, select(items, low)))
  const d = drivers(items, m, 'vendor', high, goal)
  if (d && d.explains && d.few.length < 12) {
    const shownNames = d.few.slice(0, 4).map((x) => x.name)
    const names = d.few.length > 4 ? shownNames.join(', ') : f.list(shownNames)
    const rest = d.few.length > 4 ? (de ? ` und ${f.word(d.few.length - 4)} weitere` : ` and ${f.word(d.few.length - 4)} more`) : ''
    const without = shown(c, m, 'share', [...high, { by: 'vendor', is: d.few.map((x) => x.name), not: true }], d.without)
    const text = de
      ? r`Ohne ${d.few.length === 1 ? 'einen einzigen Lieferanten' : `${f.word(d.few.length)} Lieferanten`} (${names}${rest}) wäre der Unterschied weg: Dann läge ${a} bei ${without}.`
      : r`Without ${d.few.length === 1 ? 'a single vendor' : `${f.word(d.few.length)} vendors`} (${names}${rest}) the difference would be gone: ${a} would be at ${without}.`
    if (headline) body.unshift(text)
    else headline = text
  }
  if (m === 'changed' && items.times) {
    const x = waitIn(c, high)
    const y = waitIn(c, low)
    if (x > 1.25 * y)
      body.push(
        de
          ? r`Die Ware braucht dort auch länger: im Median ${shown(c, 'order_goods', 'median', high, x)} gegenüber ${dative(shown(c, 'order_goods', 'median', low, y))}. Je länger eine Bestellung offen ist, desto öfter wird sie geändert.`
          : r`The goods also take longer there: ${shown(c, 'order_goods', 'median', high, x)} instead of ${shown(c, 'order_goods', 'median', low, y)} (median). The longer an order is open, the more often it is changed.`,
      )
  }
  headline ??= de ? r`Es liegt nicht an einzelnen Lieferanten: In ${a} ist das Problem breit verteilt.` : r`It is not down to a few vendors: in ${a} the problem is spread widely.`
  return { headline, body, guess: guessFor(m, c), picture: fieldPicture(c, m, high), next: [askWhy(m, high, lang), askFix(m, high, lang)] }
}

const wouldBe = (_: Drivers, lang: 'de') => (lang === 'de' ? 'wären es nur' : '')

/** "Trading & End Products stands out most (32.7%), because of six vendors." */
function worstLine(c: Ctx, id: ShareId, name: string, d: Drivers | null): Rich {
  const de = c.lang === 'de'
  const p = shown(c, id, 'share', [{ by: 'area', is: [name] }])
  const n = d?.explains ? d.few.length : 0
  if (!n) return de ? r`Unter den Warengruppen liegt ${name} mit ${p} am weitesten über dem Durchschnitt.` : r`Of the spend areas, ${name} is furthest above average, with ${p}.`
  return de
    ? r`Unter den Warengruppen liegt ${name} mit ${p} am weitesten über dem Durchschnitt, und zwar wegen ${n === 1 ? r`eines Lieferanten: ${d!.few[0].name}` : `${c.f.word(n)} Lieferanten`}.`
    : r`Of the spend areas, ${name} is furthest above average with ${p}, because of ${n === 1 ? r`one vendor: ${d!.few[0].name}` : `${c.f.word(n)} vendors`}.`
}

/** For a wrong premise about an area: the one that really stands out. */
function worstArea(c: Ctx, m: ShareId, where: Filter): Rich[] {
  if (!where.some((x) => 'by' in x && x.by === 'area')) return []
  const usual = rate(share(c.items, m))
  const top = outliers(c.items, m, groups(c.items, 'area'), undefined, usual).filter((x) => x.base >= 100)[0]
  return top && top.extra > 0 ? [worstLine(c, m, top.name, drivers(c.items, m, 'vendor', [{ by: 'area', is: [top.name] }]))] : []
}

/** Why something happens in the company as a whole: who, and under which conditions. */
function company(c: Ctx, m: ShareId): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const id = m === 'problem' ? 'problem' : m
  const k = concentration(items, id, 'vendor', 0.5)
  const total = groups(items, 'vendor').names.length
  const usual = rate(share(items, id))
  const areas = outliers(items, id, groups(items, 'area'), undefined, usual).filter((x) => x.base >= 30)
  const worst = areas[0]
  const few = drivers(items, id, 'vendor', worst ? [{ by: 'area', is: [worst.name] }] : [])
  const size = volume(c, 'vendor', k.groups.slice(0, k.count), k.sum / Math.max(1, k.total), [])
  const spread: Rich = k.groups.length
    ? de
      ? r`Die Hälfte der ${shown(c, id, 'count')} Fälle kommt von ${f.int(k.count)} der ${f.int(total)} Lieferanten${size.usual ? r`, vor allem weil sie groß sind: Auf sie entfallen auch ${f.pct(size.share, 0)} aller Positionen` : ''}.`
      : r`Half of the ${shown(c, id, 'count')} cases come from ${f.int(k.count)} of ${f.int(total)} vendors${size.usual ? r`, mostly because they are big: they also have ${f.pct(size.share, 0)} of all items` : ''}.`
    : de
      ? r`${happened(id, r`${shown(c, id, 'count')} von ${shown(c, id, 'base')} Positionen`, lang)}. Von welchen Lieferanten sie kommen, steht nicht in den Daten.`
      : r`${happened(id, r`${shown(c, id, 'count')} of ${shown(c, id, 'base')} items`, lang)}. Which vendors they come from is not in the data.`
  const area: Rich[] = worst && worst.extra > 0 ? [worstLine(c, id, worst.name, few)] : []
  if (id === 'changed' || id === 'problem') {
    const w1 = waiting(c, 'changed')
    if (w1) {
      return {
        ...w1,
        headline:
          id === 'problem'
            ? de
              ? r`Die meisten Probleme sind Nacharbeit, und die nimmt mit der Wartezeit zu. Je länger die Ware braucht, desto öfter wird die Bestellung korrigiert.`
              : r`Most problems are rework, and rework grows with the waiting time. The longer the goods take, the more often the order is corrected.`
            : w1.headline,
        body: [...w1.body, r`${spread} ${area[0] ?? ''}`, ...pattern(c, 'changed', [])],
        next: [...(worst ? [askWhy(id, [{ by: 'area', is: [worst.name] }], lang)] : []), ...asks(lang, 'first')],
      }
    }
  }
  const lead = k.groups[0]
  const alone = lead && lead.hit > 0.25 * k.total
  if (id.startsWith('step:') && !alone)
    return {
      headline: de
        ? r`${happened(id, r`${shown(c, id, 'count')} von ${shown(c, id, 'base')} Positionen`, lang)} (${shown(c, id, 'share')}). Warum, steht nicht in den Daten, wohl aber, wo es sich häuft.`
        : r`${start(happened(id, r`${shown(c, id, 'count')} of ${shown(c, id, 'base')} items`, lang))} (${shown(c, id, 'share')}). The data does not say why, but it shows where it piles up.`,
      body: [...pattern(c, id, []), ...area, spread],
      guess: guessFor(id, c),
      picture: rank(c, { kind: 'rank', by: 'area', measure: id, stat: 'count', where: [] }).picture,
      next: [askMost(id, 'vendor', lang), askMost(id, 'area', lang)],
    }
  const headline: Rich = alone
    ? de
      ? r`Vor allem wegen eines Lieferanten: ${lead.name} steht für ${shown(c, id, 'count', [{ by: 'vendor', is: [lead.name] }], lead.hit)} von ${shown(c, id, 'count')} Fällen.`
      : r`Mainly because of one vendor: ${lead.name} accounts for ${shown(c, id, 'count', [{ by: 'vendor', is: [lead.name] }], lead.hit)} of ${shown(c, id, 'count')} cases.`
    : id === 'duties'
      ? (() => {
          const x = rulesOf(c, [])[0]
          return de
            ? r`Meist ist es dasselbe Paar: ${RULES[x.k].name[1]}. Das hatte bei ${shown(c, x.m, 'count', [], x.n)} von ${shown(c, id, 'count')} Fällen dieselbe Person in der Hand.`
            : r`Mostly the same pair: ${RULES[x.k].name[0].toLowerCase()}. The same person did both on ${shown(c, x.m, 'count', [], x.n)} of ${shown(c, id, 'count')} cases.`
        })()
      : spread
  const picture = half(c, { kind: 'half', measure: id, by: 'vendor', part: 0.5, where: [] }).picture
  return {
    headline,
    body: [...(headline === spread ? [] : [spread]), ...area, ...(alone ? pattern(c, id, [{ by: 'vendor', is: [lead.name] }]) : pattern(c, id, []))],
    guess: guessFor(id, c),
    picture,
    next: [...(alone ? [askWhy(id, [{ by: 'vendor', is: [lead.name] }], lang), askFix(id, [{ by: 'vendor', is: [lead.name] }], lang)] : [askAverage(id, lang)]), ...asks(lang, 'first')],
  }
}

/** Why it takes so long: which leg of the way is slower than elsewhere. */
/** "Why does the delivery take so long?": one leg of the way, and who it is slowest with. */
function slowLeg(c: Ctx, id: SpanId, where: Filter): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const mask = where.length ? select(items, where) : undefined
  const all = span(items, id)
  const here = where.length ? span(items, id, mask) : all
  const way = say(measureWords(id).topic, lang)
  const base = time(c, { kind: 'time', where, span: id === 'order_paid' ? undefined : id })
  const least = where.length ? 30 : 100
  const slowest = (by: 'vendor' | 'area') =>
    spanBy(items, id, groups(items, by), mask)
      .filter((x) => x.name && x.n >= least && x.median > 1.5 * here.median)
      .sort((a, b) => b.median - a.median)
  const named = where.some((x) => 'by' in x && x.by === 'vendor' && !x.not)
  if (where.length && here.median <= 1.05 * all.median) {
    // Not slow at all: say so, and say where it is.
    const far = spanBy(items, id, groups(items, 'vendor'))
      .filter((x) => x.name && x.n >= 100)
      .reduce((a, b) => (b.median > a.median ? b : a))
    return {
      headline: de
        ? r`Das stimmt so nicht: ${cap(way)} dauert es ${inScope(where, lang)} im Median ${shown(c, id, 'median', where, here.median)}, im ganzen Unternehmen ${shown(c, id, 'median')}.`
        : r`That is not the case: ${way} takes ${shown(c, id, 'median', where, here.median)} ${inScope(where, lang)}, ${shown(c, id, 'median')} in the whole company (median).`,
      body: [de ? r`Am längsten dauert es bei ${far.name}: ${shown(c, id, 'median', [{ by: 'vendor', is: [far.name] }], far.median)}.` : r`It takes longest at ${far.name}: ${shown(c, id, 'median', [{ by: 'vendor', is: [far.name] }], far.median)}.`],
      picture: base.picture,
      next: asks(lang, 'slowest', 'long'),
    }
  }
  const vendors = named ? [] : slowest('vendor')
  const area = where.some((x) => 'by' in x) ? undefined : slowest('area')[0]
  const at = (name: string, by: 'vendor' | 'area') => shown(c, id, 'median', [...where, { by, is: [name] }])
  const usual = shown(c, id, 'median')
  const guess =
    id === 'order_goods'
      ? de ? 'Warum es dort so lange dauert, steht nicht in den Daten. Denkbar sind lange Lieferzeiten; zugesagte Liefertermine fehlen, deshalb bleibt offen, ob jemand zu spät geliefert hat.' : 'Why it takes that long there is not in the data. Long delivery times could explain it; the promised dates are missing, so nobody can say whether a delivery was late.'
      : id === 'booked_paid'
        ? de ? 'Das spricht eher für lange Zahlungsziele als für langsame Bearbeitung. Beweisen lässt es sich nicht, denn vereinbarte Zahlungsziele stehen nicht in den Daten.' : 'That points to long payment terms rather than to slow work. It cannot be proven, because agreed payment terms are not in the data.'
        : de ? 'Warum es dort so lange dauert, steht nicht in den Daten.' : 'Why it takes that long there is not in the data.'
  const list = vendors.slice(1, 4).map((x): Rich => r`${x.name} (${at(x.name, 'vendor')})`)
  const more: Rich[] = [
    ...(list.length ? [de ? r`Danach folgen ${joinRich(list, c)}, unter den Lieferanten mit mindestens ${f.int(least)} solchen Positionen.` : r`Next come ${joinRich(list, c)}, of the vendors with at least ${f.int(least)} such items.`] : []),
    ...(area ? [de ? r`Unter den Warengruppen ist ${area.name} am langsamsten: ${at(area.name, 'area')}.` : r`Of the spend areas, ${area.name} is slowest: ${at(area.name, 'area')}.`] : []),
  ]
  let headline: Rich
  if (vendors.length) {
    headline = de
      ? r`Das hängt vom Lieferanten ab: ${cap(way)} dauert es bei ${vendors[0].name} im Median ${at(vendors[0].name, 'vendor')}, ${where.length ? inScope(where, lang) : 'insgesamt'} nur ${shown(c, id, 'median', where)}.`
      : r`It depends on the vendor: ${way} takes ${at(vendors[0].name, 'vendor')} at ${vendors[0].name}, but only ${shown(c, id, 'median', where)} ${where.length ? inScope(where, lang) : 'overall'} (median).`
  } else {
    headline = de ? r`${cap(way)} dauert es ${where.length ? inScope(where, lang) : 'insgesamt'} im Median ${shown(c, id, 'median', where)}${where.length ? r`, im ganzen Unternehmen ${usual}` : ''}.` : r`${cap(way)} takes ${shown(c, id, 'median', where)} ${where.length ? r`${inScope(where, lang)}, ${usual} in the whole company` : 'overall'} (median).`
  }
  return { headline, body: more, guess: [guess], picture: base.picture, next: asks(lang, 'slowest', 'long') }
}

function slow(c: Ctx, s: Extract<Step, { kind: 'why' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const base = time(c, { kind: 'time', where, span: 'order_paid' })
  const parts = legs(items, where)
  const total = parts[0]
  if (where.length && total.inside <= total.outside * 1.02) {
    return {
      ...base,
      headline: de
        ? r`Das stimmt so nicht: ${cap(inScope(where, lang))} dauert es im Median ${shown(c, 'order_paid', 'median', where)} bis zur Zahlung, sonst ${f.days(total.outside)}.`
        : r`That is not the case: order to payment takes ${shown(c, 'order_paid', 'median', where)} ${inScope(where, lang)}, ${f.days(total.outside)} elsewhere (median).`,
    }
  }
  if (!where.length) {
    const long = parts.slice(1).reduce((a, b) => (b.inside > a.inside ? b : a))
    return {
      ...base,
      headline: de
        ? r`Die meiste Zeit vergeht ${legWhere(long.id, 'de')}: ${shown(c, long.id, 'median')} von insgesamt ${dative(shown(c, 'order_paid', 'median'))} (Median).`
        : r`Most of the time passes ${legWhere(long.id, 'en')}: ${shown(c, long.id, 'median')} out of ${shown(c, 'order_paid', 'median')} in total (median).`,
    }
  }
  const gaps = parts.slice(1).sort((a, b) => b.inside - b.outside - (a.inside - a.outside))
  const top = gaps[0]
  const second = gaps[1]
  const late = top.id === 'booked_paid'
  return {
    headline: de
      ? r`Die Zeit geht ${legWhere(top.id, 'de')} verloren: ${f.days(top.inside)}, sonst ${f.days(top.outside)}.`
      : r`The time is lost ${legWhere(top.id, 'en')}: ${f.days(top.inside)}, against ${f.days(top.outside)} elsewhere.`,
    body: [
      de
        ? r`Insgesamt dauert es ${inScope(where, lang)} im Median ${shown(c, 'order_paid', 'median', where)} von der Bestellung bis zur Zahlung, sonst ${f.days(total.outside)}.`
        : r`In total it takes ${shown(c, 'order_paid', 'median', where)} from order to payment ${inScope(where, lang)}, ${f.days(total.outside)} elsewhere (median).`,
      ...(second.inside > second.outside * 1.15
        ? [de ? r`Auch ${legWhere(second.id, 'de')} dauert es länger als sonst: ${f.days(second.inside)} gegenüber ${tagen(f.days(second.outside))}.` : r`It also takes longer than elsewhere ${legWhere(second.id, 'en')}: ${f.days(second.inside)} against ${f.days(second.outside)}.`]
        : [de ? r`Die anderen Etappen sind nicht länger als sonst.` : r`The other legs are no longer than elsewhere.`]),
    ],
    guess: late
      ? [de ? 'Das spricht eher für lange Zahlungsziele als für langsame Bearbeitung. Beweisen lässt es sich nicht, denn vereinbarte Zahlungsziele stehen nicht in den Daten.' : 'That points to long payment terms rather than to slow work. It cannot be proven, because agreed payment terms are not in the data.']
      : [de ? 'Das spricht für lange Lieferzeiten. Zugesagte Liefertermine stehen nicht in den Daten, deshalb lässt sich nicht sagen, ob jemand zu spät geliefert hat.' : 'That points to long delivery times. Promised delivery dates are not in the data, so nobody can say from it whether a delivery was late.'],
    picture: base.picture,
    next: asks(lang, 'slowest'),
  }
}

function unpaidWhy(c: Ctx, where: Filter): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const g = openMonths(items)
  const mask = select(items, [...where, { paid: false }])
  const months = groups(items, 'month')
  const { base } = property(items, 'unpaid')
  let late = 0
  let all = 0
  for (let i = 0; i < items.n; i++) {
    if (!mask[i] || !base[i]) continue
    all++
    if (g.has(months.names[months.of[i]])) late++
  }
  const first = [...g].sort()[0]
  const inside = share(items, 'unpaid', maskOf(c, where))
  const total = share(items, 'unpaid')
  const mostly = first !== undefined && late > 0.5 * all
  const settled = months.names.filter((m) => first === undefined || m < first)
  const early = settled.length ? shown(c, 'unpaid', 'share', [...where, { ordered: [settled[0], settled[settled.length - 1]] }]) : null
  const { end } = period(c)
  return {
    headline: mostly
      ? de
        ? r`Vor allem, weil die Daten im ${end} enden: ${f.pct(late / Math.max(1, all), 0)} der ${shown(c, 'unpaid', 'count', where)} unbezahlten Positionen stammen aus Bestellungen ab ${f.month(first)}.`
        : r`Mainly because the data ends in ${end}: ${f.pct(late / Math.max(1, all), 0)} of the ${shown(c, 'unpaid', 'count', where)} unpaid items were ordered from ${f.month(first)} on.`
      : first === undefined || !early
        ? de
          ? r`Am Ende der Daten liegt es nicht: Offene Positionen gibt es in allen Monaten, zusammen ${shown(c, 'unpaid', 'share', where)}.`
          : r`It is not because the data ends: there are open items in every month, ${shown(c, 'unpaid', 'share', where)} in total.`
        : de
          ? r`Das liegt nicht nur am Datenende im ${end}: Auch von den Bestellungen vor ${f.month(first)} sind ${inScope(where, lang)} noch ${early} unbezahlt.`
          : r`It is not only because the data ends in ${end}: even of the orders placed before ${f.month(first)}, ${early} are still unpaid ${inScope(where, lang)}.`,
    body: [
      de
        ? r`Insgesamt sind ${inScope(where, lang)} ${shown(c, 'unpaid', 'count', where)} von ${shown(c, 'unpaid', 'base', where)} Positionen offen (${f.pct(rate(inside))})${where.length ? r`, im ganzen Unternehmen ${f.pct(rate(total))}` : ''}.`
        : r`In total ${shown(c, 'unpaid', 'count', where)} of ${shown(c, 'unpaid', 'base', where)} items are open ${inScope(where, lang)} (${f.pct(rate(inside))})${where.length ? r`, against ${f.pct(rate(total))} in the whole company` : ''}.`,
    ],
    guess: mostly
      ? [de ? 'Sie waren am Ende der Daten vermutlich einfach noch nicht an der Reihe.' : 'They were probably just not due yet when the data ends.']
      : [de ? 'Der Grund steht nicht in den Daten. Denkbar ist, dass ein Teil außerhalb dieses Prozesses abgerechnet wird und hier nie als bezahlt auftaucht.' : 'The reason is not in the data. Some of it may be settled outside this process and never show up here as paid.'],
    picture: fieldPicture(c, 'unpaid', where),
    next: asks(lang, 'long', 'slowest'),
  }
}

// ---- What if

/** Does only a part of the problem go away? */
const isPart = (x: Fix) => x.part !== undefined && x.part !== 1

/** One fix in a few words, as the label of its switch. The visitor's own ones say first where they apply. */
export function fixName(c: Ctx, x: Fix, own = false): { title: string; small: string } {
  const { lang, f } = c
  const vendors = x.where.find((w): w is Extract<Condition, { by: unknown }> => isVendor(w) && !w.not)
  const n = vendors?.is.length ?? 0
  const at = n > 8 ? say([`at ${f.word(n)} vendors`, `bei ${f.word(n)} Lieferanten`], lang) : c.lens?.length && !x.where.length ? say(['in this selection', 'in dieser Auswahl'], lang) : inScope(x.where, lang)
  const what = say(MEASURE[x.check].title, lang)
  const part = isPart(x)
  const kinds = x.steps?.length ? say([`no ${f.list(x.steps.map((s) => say(stepWords(s).many, lang)))}`, `keine ${f.list(x.steps.map((s) => say(stepWords(s).many, lang)))}`], lang) : ''
  const assumed = part ? lessPhrase(c, x) : own && !kinds ? say(['it no longer happens there', 'kommt dort nicht mehr vor'], lang) : kinds
  const assumption = assumed && `${say(['Assumption', 'Annahme'], lang)}: ${assumed}`
  if (own) return { title: `${x.where.length ? scopeName(x.where, lang) : say(['Everywhere', 'Überall'], lang)}: ${what}`, small: assumption }
  const how = say(MEASURE[x.check].how, lang)
  return { title: what, small: [`${cap(at)}${x.check === 'duties' ? ': ' : ', '}${how}`, assumption].filter(Boolean).join('. ') }
}

/** What to do about each problem, in the words a purchasing department uses for it. */
const MEASURE: Record<Check, { title: Pair; how: Pair; plan(at: string, de: boolean): string }> = {
  changed: {
    title: ['Settle quantity and price before ordering', 'Menge und Preis vor der Bestellung klären'],
    how: ['with up-to-date info records', 'mit gepflegten Infosätzen'],
    plan: (at, de) => (de ? `${at} Menge und Preis vor der Bestellung klären` : `settle quantity and price before ordering ${at}`),
  },
  early: {
    title: ['Place the order before the invoice comes', 'Bestellen, bevor die Rechnung kommt'],
    how: ['for example with a framework contract and call-off orders', 'etwa mit einem Rahmenvertrag und Abrufen'],
    plan: (at, de) => (de ? `${at} bestellen, bevor die Rechnung kommt` : `place the order before the invoice comes ${at}`),
  },
  duties: {
    title: ['Two pairs of eyes on every purchase', 'Vier-Augen-Prinzip durchsetzen'],
    how: ['whoever orders does not book the goods receipt, and whoever books the invoice does not release it', 'Wer bestellt, bucht nicht den Wareneingang, und wer die Rechnung bucht, gibt sie nicht frei'],
    plan: (at, de) => (de ? `${at} das Vier-Augen-Prinzip durchsetzen` : `make sure that two pairs of eyes see every purchase ${at}`),
  },
  prepaid: {
    title: ['Pay only once the goods are here', 'Erst zahlen, wenn die Ware da ist'],
    how: ['with payments released after the goods receipt', 'mit einer Zahlungsfreigabe nach dem Wareneingang'],
    plan: (at, de) => (de ? `${at} erst zahlen, wenn die Ware da ist` : `pay only once the goods are here ${at}`),
  },
}

/** The whole plan as one phrase: "enforce ..., settle ... at six vendors and place ...". */
export function planPhrase(c: Ctx, fixes: Fix[]): string {
  const de = c.lang === 'de'
  return c.f.list(
    fixes.map((x) => {
      const n = x.where.flatMap((w) => (isVendor(w) && !w.not ? w.is : [])).length
      return MEASURE[x.check].plan(n > 1 ? say([`at ${c.f.word(n)} vendors`, `bei ${c.f.word(n)} Lieferanten`], c.lang) : inScope(x.where, c.lang), de)
    }),
  )
}

const WITHOUT: Record<Check, [string, string]> = {
  changed: ['without rework', 'ohne Nacharbeit'],
  early: ['without invoices before the order', 'ohne Rechnungen vor der Bestellung'],
  duties: ['with duties kept apart', 'mit sauberer Funktionstrennung'],
  prepaid: ['without payments before the goods receipt', 'ohne Zahlungen vor dem Wareneingang'],
}

/** What there would be less of. */
const LESS: Record<Check, Pair> = {
  changed: ['rework', 'Nacharbeit'],
  early: ['invoices before the order', 'Rechnungen vor der Bestellung'],
  duties: ['conflicts of duties', 'Verstöße gegen die Funktionstrennung'],
  prepaid: ['payments before the goods receipt', 'Zahlungen vor dem Wareneingang'],
}
/** "half as much rework at six vendors", "rework at six vendors down to average". `mit`: it stands after a German "mit". */
function lessPhrase(c: Ctx, x: Fix, at = '', mit = false): string {
  const { lang, f } = c
  const de = lang === 'de'
  const what = mit && x.check === 'duties' && de ? 'Verstößen gegen die Funktionstrennung' : say(LESS[x.check], lang)
  const mass = x.check === 'changed'
  if (x.part === 'usual') return de ? `${what}${at} auf Durchschnittsniveau` : `${what}${at} down to average`
  if (typeof x.part === 'object') return de ? `${what}${at} auf dem Niveau von ${scopeName(x.part.like, lang)}` : `${what}${at} down to the level of ${scopeName(x.part.like, lang)}`
  if (x.part === 0.5) return (de ? `halb so ${mass ? 'viel' : mit ? 'vielen' : 'viele'} ` : `half as ${mass ? 'much' : 'many'} `) + what + at
  return (de ? `${f.pct(x.part as number, 0)} weniger ` : `${f.pct(x.part as number, 0)} ${mass ? 'less' : 'fewer'} `) + what + at
}

/** "without rework at vendorID_0197": how things would be, to put into a sentence. */
export function fixPhrase(c: Ctx, x: Fix, place = true): string {
  const { lang, f } = c
  const de = lang === 'de'
  const vendors = x.where.find((w): w is Extract<Condition, { by: unknown }> => isVendor(w) && !w.not)
  const at = !x.where.length || !place ? '' : (vendors?.is.length ?? 0) > 1 ? (de ? ` bei ${f.word(vendors!.is.length)} Lieferanten` : ` at ${f.word(vendors!.is.length)} vendors`) : ` ${inScope(x.where, lang)}`
  if (x.steps?.length) return `${de ? 'ohne' : 'without'} ${f.list(x.steps.map((s) => say(stepWords(s).many, lang)))}${at}`
  if (isPart(x)) return `${de ? 'mit' : 'with'} ${lessPhrase(c, x, at, true)}`
  return `${say(WITHOUT[x.check], lang)}${at}`
}

/** Why a change brings nothing back: no such case, no more than average, or always a second problem. */
function nothingBack(c: Ctx, fixes: Fix[], after: Items): Rich {
  const { items, lang, f } = c
  const de = lang === 'de'
  const gone = items.checks.reduce((a, k) => a + share(items, k).hit - share(after, k).hit, 0)
  if (gone)
    return de
      ? r`Ganz in Ordnung käme dadurch keine Position: ${gone === 1 ? 'Die eine betroffene hat' : `Alle ${f.int(gone)} betroffenen haben`} noch ein anderes Problem.`
      : r`No item would be completely in order after that: ${gone === 1 ? 'the one concerned has' : `all ${f.int(gone)} concerned have`} another problem as well.`
  const [x] = fixes
  const here = inScope(x.where, lang)
  const topic = say(measureWords(x.check).topic, lang)
  const come = isMany(x.check) ? 'kommen' : 'kommt'
  if (share(items, x.check, maskOf(c, x.where)).hit)
    return de
      ? r`Das würde nichts ändern: ${cap(here)} ${come} ${topic} schon heute nicht öfter vor als im Durchschnitt.`
      : r`That would change nothing: ${topic} ${isMany(x.check) ? 'are' : 'is'} no more common ${here} than on average today.`
  return de ? r`Das würde nichts ändern: ${cap(here)} ${come} ${topic} kein einziges Mal vor.` : r`That would change nothing: there is not a single case of ${topic} ${here}.`
}

/** Items that need more than one of the changes, so the parts do not add up to the whole. */
function onlyTogether(c: Ctx, n: number, sum: number): Rich {
  const { f } = c
  return c.lang === 'de'
    ? r`Das ergibt ${f.int(sum)}. Dazu ${n === 1 ? 'kommt eine Position, die' : `kommen ${f.int(n)} Positionen, die`} mehrere dieser Probleme ${n === 1 ? 'hat und erst in Ordnung ist' : 'haben und erst in Ordnung sind'}, wenn alle behoben sind.`
    : r`That adds up to ${f.int(sum)}. On top of that ${n === 1 ? 'comes one item that has' : `come ${f.int(n)} items that have`} several of these problems and ${n === 1 ? 'is' : 'are'} only in order once all of them are solved.`
}

export function fix(c: Ctx, s: Extract<Step, { kind: 'fix' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { fixes, where } = s
  const o = whatIf(items, fixes)
  const share0 = share(items, 'problem')
  const see = (isSpan(s.see) || s.see === 'items' ? 'problem' : s.see) as ShareId
  const mask = maskOf(c, where)
  const before = share(items, see, mask)
  const after = share(o.items, see, mask)
  const w = measureWords(see)
  const one = fixes.length === 1
  const body: Rich[] = []
  let headline: Rich
  const problemBefore = shown(c, 'problem', 'count')
  if (s.versus && fixes.length > 1) {
    const list = fixes.map((x, k) => ({ x, n: o.alone[k], name: fixPhrase(c, x) })).sort((a, b) => b.n - a.n)
    headline = de
      ? r`${cap(list[0].name)} wären ${f.int(list[0].n)} Positionen wieder ganz in Ordnung, ${list[1].name} nur ${f.int(list[1].n)}.`
      : r`${cap(list[0].name)}, ${f.int(list[0].n)} items would be completely in order again; ${list[1].name}, only ${f.int(list[1].n)}.`
    body.push(de ? r`Beides zusammen brächte ${recount(f.int(o.back), fixes)} Positionen zurück in die Reihe.` : r`Both together would bring ${recount(f.int(o.back), fixes)} items back in line.`)
    body.push(
      ...fixes.map((x): Rich => {
        const id = (x.steps ? `step:${x.steps.join('|')}` : x.check) as ShareId
        const b = share(items, id, maskOf(c, x.where))
        const name = `${cap(say(measureWords(id).topic, lang))}${x.where.length ? ` ${inScope(x.where, lang)}` : ''}`
        return de ? r`${name}: heute ${shown(c, id, 'count', x.where, b.hit)} Positionen (${f.pct(rate(b))}).` : r`${name}: ${shown(c, id, 'count', x.where, b.hit)} items today (${f.pct(rate(b))}).`
      }),
    )
  } else if (see !== 'problem' && one && before.hit !== after.hit) {
    const name = cap(inScope(where, lang))
    const now = shown(c, see, 'count', where, before.hit)
    if (see === 'clean') headline = de
      ? r`${name} wären ${f.int(after.hit)} statt ${now} Positionen ohne Problem durchgelaufen, also ${f.pct(rate(after))} statt ${shown(c, see, 'share', where, rate(before))} der bezahlten.`
      : r`${name}, ${f.int(after.hit)} instead of ${now} items would have gone straight through: ${f.pct(rate(after))} of the paid ones instead of ${shown(c, see, 'share', where, rate(before))}.`
    else headline = de
      ? r`${cap(say(w.topic, lang))}${where.length ? ` ${inScope(where, lang)}` : ''}: ${f.int(after.hit)} statt ${now} Positionen, also ${f.pct(rate(after))} statt ${shown(c, see, 'share', where, rate(before))}.`
      : r`${cap(say(w.topic, lang))}${where.length ? ` ${inScope(where, lang)}` : ''}: ${f.int(after.hit)} instead of ${now} items, so ${f.pct(rate(after))} instead of ${shown(c, see, 'share', where, rate(before))}.`
    body.push(
      de
        ? r`${recount(f.int(o.back), fixes)} Positionen hätten dann gar kein Problem mehr; insgesamt blieben ${recount(f.int(o.after), fixes)} von ${problemBefore} Problemfällen.`
        : r`${recount(f.int(o.back), fixes)} items would have no problem at all any more; in total ${recount(f.int(o.after), fixes)} of ${problemBefore} problem items would remain.`,
    )
    if (before.hit - after.hit > o.back)
      body.push(
        de
          ? r`Die übrigen ${f.int(before.hit - after.hit - o.back)} haben noch ein anderes Problem.`
          : r`The other ${f.int(before.hit - after.hit - o.back)} still have another problem.`,
      )
  } else {
    headline = !o.back
      ? nothingBack(c, fixes, o.items)
      : de
        ? r`${recount(f.int(o.back), fixes)} ${o.back === 1 ? 'Position käme' : 'Positionen kämen'} zurück in die Reihe: Nur noch ${recount(f.int(o.after), fixes)} statt ${problemBefore} hätten ein Problem.`
        : r`${recount(f.int(o.back), fixes)} ${o.back === 1 ? 'item' : 'items'} would be back in line: only ${recount(f.int(o.after), fixes)} instead of ${problemBefore} would still have a problem.`
    if (s.only && o.back) headline = [...(de ? r`Zuerst die Funktionstrennung: Niemand erledigt mehr zwei Aufgaben, die in verschiedene Hände gehören. ` : r`Segregation of duties first: nobody does two jobs any more that belong in different hands. `), ...headline]
    const now = f.pct(o.after / share0.base)
    if (o.back && now !== f.pct(rate(share0))) body.push(de ? r`Der Anteil der Positionen mit Problemen sänke von ${shown(c, 'problem', 'share')} auf ${now}.` : r`The share of items with a problem would fall from ${shown(c, 'problem', 'share')} to ${now}.`)
    else if (o.back) body.push(de ? r`Im ganzen Unternehmen fällt das kaum auf: Der Anteil der Positionen mit Problemen bliebe bei rund ${shown(c, 'problem', 'share')}.` : r`Across the whole company that hardly shows: the share of items with a problem would stay at about ${shown(c, 'problem', 'share')}.`)
    const a = share(items, 'clean')
    if (a.base && (see === 'clean' || fixes.length > 1)) {
      const b = share(o.items, 'clean')
      body.push(de ? r`Ganz ohne Problem durchgelaufen wären ${f.pct(rate(b))} der bezahlten Positionen statt ${shown(c, 'clean', 'share', [], rate(a))}.` : r`${f.pct(rate(b))} of the paid items would have gone straight through instead of ${shown(c, 'clean', 'share', [], rate(a))}.`)
    }
    if (fixes.length > 1 && o.back) {
      const sum = o.alone.reduce((a, b) => a + b, 0)
      // The place is said once when all changes share it, and a change that brings nothing is left out.
      const once = fixes.every((x) => JSON.stringify(x.where) === JSON.stringify(fixes[0].where))
      const parts = fixes.map((x, k) => ({ x, n: o.alone[k] })).filter((x) => x.n)
      if (parts.length > 1)
        body.push(
          de
            ? r`Einzeln gerechnet: ${joinRich(parts.map(({ x, n }, k) => r`${fixPhrase(c, x, !k || !once)} (${recount(f.int(n), [x])}${k ? '' : n === 1 ? ' Position' : ' Positionen'})`), c)}.`
            : r`Counted one by one: ${joinRich(parts.map(({ x, n }, k) => r`${fixPhrase(c, x, !k || !once)} (${recount(f.int(n), [x])}${k ? '' : n === 1 ? ' item' : ' items'})`), c)}.`,
        )
      if (o.together > 0) body.push(onlyTogether(c, o.together, sum))
    }
  }
  return {
    headline,
    body,
    note: [
      s.means === 'contract'
        ? de
          ? 'Angenommen, mit dem Rahmenvertrag steht die Bestellung immer schon, bevor die Rechnung kommt. Welche Verträge es heute gibt, steht nicht in den Daten.'
          : 'Assuming that with the agreement the order is always there before the invoice arrives. Which contracts exist today is not in the data.'
        : de ? 'Angenommen, die Änderung wirkt in jedem dieser Fälle: Das ist nachgezählt, nicht vorhergesagt.' : 'Assuming that the change works in every one of these cases: this is a recount, not a forecast.',
    ],
    fixes,
    picture: linePicture(c, { after: o }),
    next: asks(lang, 'first', 'summary'),
  }
}

/** Some files only show cancelled receipts and invoices. Then nothing is known about changed orders. */
const ordersChange = ({ paths }: Items) => !paths || paths.activities.some((a) => a.changes && a.stage === 'order' && a.items > 0)

/** The few changes that reach the most items: a rule, or a handful of vendors each. */
export function levers(items: Items): Fix[] {
  const out: Fix[] = []
  const all = share(items, 'problem').hit
  const has = (k: Check) => items.checks.includes(k)
  if (has('duties') && share(items, 'duties').hit > 0.01 * all) out.push({ check: 'duties', where: [] })
  if (has('changed') && ordersChange(items)) {
    const usual = rate(share(items, 'changed'))
    const area = outliers(items, 'changed', groups(items, 'area'), undefined, usual).filter((x) => x.base >= 30 && x.base < items.n)[0]
    const d = drivers(items, 'changed', 'vendor', area && area.extra > 0 ? [{ by: 'area', is: [area.name] }] : [], undefined, 8)
    const few = d?.few.length ? d.few : outliers(items, 'changed', groups(items, 'vendor'), undefined, usual).slice(0, 6)
    if (few.length) out.push({ check: 'changed', where: [{ by: 'vendor', is: few.map((x) => x.name) }], part: 'usual' })
  }
  for (const k of ['early', 'prepaid'] as const) {
    if (!has(k)) continue
    const usual = rate(share(items, k))
    const top = outliers(items, k, groups(items, 'vendor'), undefined, usual)[0]
    if (top && top.hit > 0.01 * all) out.push({ check: k, where: [{ by: 'vendor', is: [top.name] }] })
  }
  // Fixes with nothing to fix would only be noise.
  return out.filter((x) => whatIf(items, [x]).back > 0)
}

/** "three changes" */
export const changes = (c: Ctx, n: number): string => (c.lang === 'de' ? (n === 1 ? 'eine Änderung' : `${c.f.word(n)} Änderungen`) : `${c.f.word(n)} ${n === 1 ? 'change' : 'changes'}`)

/** What reaches most cases of one problem: a rule, or the few vendors it is most unusual at. */
function leverFor(items: Items, check: Check, where: Filter): Fix | undefined {
  if (check === 'duties') return { check, where }
  if (where.some((x) => isVendor(x) && !x.not)) return { check, where, ...(check === 'changed' ? { part: 'usual' as const } : {}) }
  if (!where.length) {
    const known = levers(items).find((x) => x.check === check)
    if (known) return known
  }
  const usual = rate(share(items, check))
  const all = outliers(items, check, groups(items, 'vendor'), where.length ? select(items, where) : undefined, usual).filter((x) => x.extra >= 1)
  const found = check === 'changed' ? (drivers(items, check, 'vendor', where, where.length ? usual : undefined, 8)?.few ?? []) : []
  const few = found.length ? found : all.slice(0, check === 'changed' ? 3 : 1)
  if (!few.length) return undefined
  const at: Condition = { by: 'vendor', is: few.map((x) => x.name) }
  return { check, where: [...where, at], ...(check === 'changed' ? { part: 'usual' as const } : {}) }
}

/** "How can we get less rework?": the one change that helps most, and what it does to the number. */
function firstAgainst(c: Ctx, x: Fix, where: Filter): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const o = whatIf(items, [x])
  const mask = maskOf(c, where)
  const before = share(items, x.check, mask)
  const after = share(o.items, x.check, mask)
  const vendors = x.where.flatMap((w) => (isVendor(w) && !w.not ? w.is : []))
  const n = vendors.length
  const who = n > 1 ? (de ? `${f.word(n)} Lieferanten` : `${f.word(n)} vendors`) : vendors[0]
  const cases = shown(c, x.check, 'count', where, before.hit)
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  // The question itself names the vendor: "start with ..." would only repeat it.
  const named = where.some((w) => isVendor(w) && !w.not)
  const how: Record<Check, Rich> = {
    changed: named
      ? [de ? 'Menge und Preis mit dem Lieferanten klären, bevor bestellt wird. Dabei helfen gepflegte Infosätze und ein Abgleich jeder Auftragsbestätigung.' : 'Settle quantity and price with the vendor before ordering. Up-to-date info records help, and so does checking every order confirmation.']
      : de
        ? r`Menge und Preis vor der Bestellung klären, mit gepflegten Infosätzen und abgeglichenen Auftragsbestätigungen, zuerst hier: ${f.list(vendors)}.`
        : r`Settle quantity and price before ordering, with up-to-date info records and checked order confirmations, first of all here: ${f.list(vendors)}.`,
    early: [de ? 'Erst bestellen, dann liefern und abrechnen lassen: Bei wiederkehrendem Bedarf hilft ein Rahmenvertrag mit Abrufen.' : 'Place the order first, then take delivery and the invoice: for recurring needs, a framework contract with call-off orders helps.'],
    prepaid: [de ? 'Die Zahlung erst freigeben, wenn der Wareneingang gebucht ist.' : 'Release the payment only once the goods receipt is booked.'],
    duties: [],
  }
  const headline: Record<Check, () => Rich> = {
    changed: () =>
      named
        ? de
          ? r`Liefe es ${inScope(where, lang)} so gut wie im Durchschnitt, sänke die Nacharbeitsquote dort von ${shown(c, 'changed', 'share', where, rate(before))} auf ${f.pct(rate(after))}.`
          : r`If things ran as well as the average ${inScope(where, lang)}, the rework rate there would fall from ${shown(c, 'changed', 'share', where, rate(before))} to ${f.pct(rate(after))}.`
        : de
        ? r`Fangen Sie mit ${who} an: ${n > 1 ? 'Liefen sie' : 'Liefe es dort'} so gut wie im Durchschnitt, sänke die Nacharbeitsquote${scope} von ${shown(c, 'changed', 'share', where, rate(before))} auf ${f.pct(rate(after))}.`
        : r`Start with ${who}: if ${n > 1 ? 'they ran' : 'it ran'} as well as the average, the rework rate${scope} would fall from ${shown(c, 'changed', 'share', where, rate(before))} to ${f.pct(rate(after))}.`,
    early: () =>
      de
        ? r`Fangen Sie mit ${who} an: Ohne die Fälle dort gäbe es${scope} noch ${f.int(after.hit)} statt ${cases} Positionen mit einer Rechnung vor der Bestellung.`
        : r`Start with ${who}: without the cases there, ${f.int(after.hit)} instead of ${cases} items${scope} would be invoiced before the order.`,
    prepaid: () =>
      de
        ? r`Fangen Sie mit ${who} an: Ohne die Fälle dort gäbe es${scope} noch ${f.int(after.hit)} statt ${cases} Positionen, die vor dem Wareneingang bezahlt wurden.`
        : r`Start with ${who}: without the cases there, ${f.int(after.hit)} instead of ${cases} items${scope} would be paid before the goods arrived.`,
    duties: () =>
      de
        ? r`Das Vier-Augen-Prinzip im ERP-System genügt: Wer bestellt, gibt nicht selbst frei und bucht nicht den Wareneingang, und wer die Rechnung bucht, gibt sie nicht zur Zahlung frei. Alle ${cases} Fälle${scope} wären weg.`
        : r`One rule in the ERP system is enough: whoever orders neither approves the order nor books the goods receipt, and whoever books the invoice does not release it for payment. All ${cases} cases${scope} would be gone.`,
  }
  const gone = before.hit - after.hit
  const rest = gone - o.back
  const back: Rich = !o.back
    ? [de ? 'Ganz in Ordnung wären diese Positionen damit noch nicht: Alle haben noch ein anderes Problem.' : 'These items would not be completely in order yet: all of them have another problem as well.']
    : rest
      ? de ? r`${recount(f.int(o.back), [x])} Positionen hätten danach gar kein Problem mehr, die übrigen ${f.int(rest)} haben noch ein anderes.` : r`${recount(f.int(o.back), [x])} items would then have no problem at all any more; the other ${f.int(rest)} have another one as well.`
      : de ? r`${recount(f.int(o.back), [x])} Positionen hätten danach gar kein Problem mehr.` : r`${recount(f.int(o.back), [x])} items would then have no problem at all any more.`
  // Nothing left at all: then what to do is the answer.
  const all = after.hit === 0 && how[x.check].length > 0
  return {
    headline: all ? how[x.check] : headline[x.check](),
    body: [all ? (de ? r`Dann bliebe von den ${cases} Fällen${scope} keiner übrig.` : r`Then none of the ${cases} cases${scope} would be left.`) : how[x.check], back].filter((b) => b.length),
    note: [de ? 'Angenommen, die Änderung wirkt in jedem dieser Fälle: Das ist nachgezählt, nicht vorhergesagt.' : 'Assuming that the change works in every one of these cases: this is a recount, not a forecast.'],
    fixes: [x],
    picture: linePicture(c, { after: o }),
    next: asks(lang, 'first', 'summary'),
  }
}

/** The sentence above the switches, before and after its number. It says what those that are on achieve. */
export function planLine(c: Ctx, fixes: Fix[], back: number): [string, string] {
  const de = c.lang === 'de'
  const n = fixes.length
  if (!n) return [de ? 'Ohne Änderung bleibt alles, wie es ist.' : 'Without a change, everything stays as it is.', '']
  const who = cap(changes(c, n))
  return de ? [`${who} ${n === 1 ? 'würde' : 'würden'} `, ` ${back === 1 ? 'Position' : 'Positionen'} zurück in die Reihe bringen.`] : [`${who} would bring `, ` ${back === 1 ? 'item' : 'items'} back in line.`]
}

export function first(c: Ctx, s: Extract<Step, { kind: 'first' }> = { kind: 'first' }): Piece {
  const { items, lang, f } = c
  if (s.check) {
    const where = s.where ?? []
    const best = leverFor(items, s.check, where)
    return best ? firstAgainst(c, best, where) : fix(c, { kind: 'fix', fixes: [{ check: s.check, where }], see: s.check, where: [] })
  }
  const de = lang === 'de'
  const fixes = levers(items)
  const o = whatIf(items, fixes)
  const list = fixes.map((x, k) => ({ x, n: o.alone[k] })).sort((a, b) => b.n - a.n)
  const lines = list.map(({ x, n }): Rich => {
    const vendors = x.where.flatMap((w) => (isVendor(w) && !w.not ? w.is : []))
    const who = vendors.length ? f.list(vendors) : ''
    if (x.check === 'duties') {
      // The chapter before speaks of all cases, so say why this number is smaller.
      const cases = share(items, 'duties').hit
      const rest: Rich = cases > n ? (de ? r`; die übrigen ${f.int(cases - n)} der ${shown(c, 'duties', 'count')} Fälle haben noch ein anderes Problem` : r`; the other ${f.int(cases - n)} of the ${shown(c, 'duties', 'count')} cases have another problem as well`) : []
      return de
        ? r`Das Vier-Augen-Prinzip im ERP-System durchsetzen: Wer bestellt, gibt nicht selbst frei und bucht nicht den Wareneingang, und wer die Rechnung bucht, gibt sie nicht zur Zahlung frei. Das allein bringt ${recount(f.int(n), [x])} Positionen in Ordnung${rest}.`
        : r`Two pairs of eyes on every purchase, as a rule in the ERP system: whoever orders neither approves the order nor books the goods receipt, and whoever books the invoice does not release it for payment. That alone puts ${recount(f.int(n), [x])} items right${rest}.`
    }
    if (x.check === 'changed')
      return de
        ? r`Mit ${vendors.length === 1 ? who : r`${f.word(vendors.length)} Lieferanten (${who})`} Menge und Preis vor der Bestellung klären, gestützt auf gepflegte Infosätze und Auftragsbestätigungen. Mit so wenig Nacharbeit wie im Durchschnitt wären das ${recount(f.int(n), [x])} Positionen.`
        : r`Settle quantity and price before ordering with ${vendors.length === 1 ? who : r`${f.word(vendors.length)} vendors (${who})`}, based on up-to-date info records and order confirmations. With no more rework than average, that would be ${recount(f.int(n), [x])} items.`
    if (x.check === 'early')
      return de
        ? r`Bei ${who} erst bestellen, dann liefern und abrechnen lassen, zum Beispiel über einen Rahmenvertrag mit Abrufen: ${recount(f.int(n), [x])} Positionen.`
        : r`At ${who}, place the order before the delivery and the invoice, for example with a framework contract and call-off orders: ${recount(f.int(n), [x])} items.`
    return de ? r`Bei ${who} erst zahlen, wenn der Wareneingang gebucht ist: ${recount(f.int(n), [x])} Positionen.` : r`Pay ${who} only once the goods receipt is booked: ${recount(f.int(n), [x])} items.`
  })
  return {
    facts: [
      ...lines.map((x, k): Rich => [de ? `Maßnahme ${k + 1} von ${lines.length}: ` : `Measure ${k + 1} of ${lines.length}: `, ...x]),
      de
        ? r`Alle ${f.word(lines.length)} Maßnahmen zusammen bringen ${recount(f.int(o.back), fixes)} Positionen in Ordnung, ${f.pct(o.back / o.before, 0)} aller Positionen mit Problemen. Nur noch ${f.int(o.after)} statt ${f.int(o.before)} Positionen hätten dann ein Problem.`
        : r`All ${f.word(lines.length)} measures together put ${recount(f.int(o.back), fixes)} items right, ${f.pct(o.back / o.before, 0)} of all items with a problem. ${f.int(o.after)} instead of ${f.int(o.before)} items would then still have a problem.`,
    ],
    headline: de
      ? r`${cap(changes(c, fixes.length))}: Damit kämen ${recount(f.int(o.back), fixes)} Positionen zurück in die Reihe, ${f.pct(o.back / o.before, 0)} aller Problemfälle.`
      : r`${cap(changes(c, fixes.length))}: that would bring ${recount(f.int(o.back), fixes)} items back in line, ${f.pct(o.back / o.before, 0)} of all problem items.`,
    body: [
      ...lines,
      ...(o.together > 0 && fixes.length > 1
        ? [onlyTogether(c, o.together, o.back - o.together)]
        : []),
    ],
    note: items.source === 'file'
      ? [de ? 'Sortiert nach Positionen, nicht nach Geld: Was die Umstellung kostet, steht nicht in der Datei.' : 'Ordered by items, not by money: what the change would cost is not in the file.']
      : [de ? 'Sortiert nach Positionen, nicht nach Geld: Die Beträge sind anonymisiert, und was die Umstellung kostet, weiß nur der Einkauf.' : 'Ordered by items, not by money: the amounts are anonymised, and only the purchasing team knows what the change would cost.'],
    fixes,
    picture: linePicture(c, { after: o }),
    next: [askFix('changed', [], lang), ...asks(lang, 'summary')],
  }
}


/** What stands out most: a single vendor behind a big part of one problem. */
export function surprise(c: Ctx): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const g = groups(items, 'vendor')
  const top = items.checks
    .flatMap((k) => {
      const all = share(items, k)
      return shareBy(items, k, g)
        .filter((x) => x.name && x.hit >= 10)
        .map((x) => ({ k, name: x.name, hit: x.hit, part: x.hit / all.hit, lift: rate(x) / rate(all) }))
    })
    .filter((x) => x.lift > 2)
    // Many cases, and many more than usual: a big vendor alone is no surprise, and neither is a tiny one.
    .sort((a, b) => b.hit * Math.log(b.lift) - a.hit * Math.log(a.lift))[0]
  if (!top) return first(c)
  const where: Filter = [{ by: 'vendor', is: [top.name] }]
  const longer = top.k === 'changed' ? null : waitPattern(c, 'changed')
  const span = (k: number): Filter => [{ took: 'order_goods', days: [WAIT_EDGES[k], WAIT_EDGES[k + 1]] }]
  return {
    headline: de
      ? r`Am meisten fällt ${top.name} auf: ${happened(top.k, r`${shown(c, top.k, 'count', where)} von ${shown(c, top.k, 'base', where)} Positionen`, lang)}. Das sind ${f.pct(top.part, 0)} aller Fälle im ganzen Unternehmen, bei einem einzigen Lieferanten.`
      : r`${top.name} stands out most: ${shown(c, top.k, 'count', where)} of its ${shown(c, top.k, 'base', where)} items ${say(measureWords(top.k).did, lang)}. That is ${f.pct(top.part, 0)} of all such cases in the whole company, from a single vendor.`,
    body: [
      ...pattern(c, top.k, where),
      ...(longer
        ? [
            de
              ? r`Ebenfalls auffällig: Je länger die Ware braucht, desto mehr Nacharbeit. In der ersten Woche sind es ${shown(c, 'changed', 'share', span(longer.first.key), rate(longer.first))}, nach ${WAIT_EDGES[longer.last.key]} Tagen und mehr ${shown(c, 'changed', 'share', span(longer.last.key), rate(longer.last))}.`
              : r`Also striking: the longer the goods take, the more rework. Within a week it is ${shown(c, 'changed', 'share', span(longer.first.key), rate(longer.first))}, after ${WAIT_EDGES[longer.last.key]} days or more ${shown(c, 'changed', 'share', span(longer.last.key), rate(longer.last))}.`,
          ]
        : []),
    ],
    guess: guessFor(top.k, c),
    picture: fieldPicture(c, top.k, where),
    next: [askWhy(top.k, where, lang), ...asks(lang, 'waiting')],
    winner: { by: 'vendor', name: top.name },
  }
}
