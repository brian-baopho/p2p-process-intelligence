// The views behind "Why": what exactly people change, what a blocked payment costs in time, and
// which two jobs end up in one hand.

import { kindsOf, rulesOf } from '../answer/causes.ts'
import { barsPicture, legendOf, shown } from '../answer/kit.ts'
import { flowName } from '../answer/lens.ts'
import type { Ctx, Label, Tap } from '../answer/types.ts'
import { RULES, say, stepWords } from '../answer/words.ts'
import { BIT, RULE_SHIFT } from '../data/items.ts'
import { hash, INK } from '../crowd/formation.ts'
import { lateSteps } from '../engine/flow.ts'
import { days, groups, property, quantile, sameVendor, span } from '../engine/measure.ts'
import type { Filter } from '../engine/select.ts'
import { mirrorScene } from '../stage/views.ts'
import { r, type Rich } from '../text/rich.ts'
import type { Scene } from './opening.ts'
import type { ViewState } from './pages.ts'

const GOODS = 'Record Goods Receipt'
/** The log hardly ever says when a payment was blocked, but always when the block was lifted. */
const LIFTED = 'Remove Payment Block'
/** What a buyer agrees with the vendor before the order goes out; the rest is housekeeping. */
const AGREED = ['Change Price', 'Change Quantity']

export function changes(c: Ctx, _: ViewState): Scene | null {
  const { items, lang, f } = c
  if (!items.paths) return null
  const de = lang === 'de'
  const kinds = kindsOf(c, [])
  if (!kinds.length) return null
  const top = kinds.slice(0, 8)
  const has = top.map((x) => property(items, x.m as `step:${string}`).hit)
  // An item with several changes stands at one of them, always the same one.
  const slot = new Int8Array(items.n).fill(-1)
  for (let i = 0; i < items.n; i++) {
    let n = 0
    for (let k = 0; k < top.length; k++) n += has[k][i]
    if (!n) continue
    let turn = Math.floor(hash(i + 401) * n)
    for (let k = 0; k < top.length; k++) if (has[k][i] && turn-- === 0) slot[i] = k
  }
  const late = new Map(kinds.map((x) => [x.name, lateSteps(items, x.name, GOODS)]))
  const share = (name: string) => late.get(name)!.late / Math.max(1, late.get(name)!.n)
  const event = (name: string) => say(stepWords(name).event, lang)
  const many = (name: string) => say(stepWords(name).many, lang)
  const [first, second] = kinds
  // The surprise: agreed things that change only when the goods are already there.
  const odd = kinds.filter((x) => AGREED.includes(x.name) && x.n >= 50 && share(x.name) >= 0.1).sort((a, b) => share(b.name) - share(a.name))[0]
  const tap = (name: string): Tap => ({ look: [{ step: name }], page: 'map' })
  const quantity = first.name === 'Change Quantity'
  return {
    id: 'changes',
    layout: 'wide',
    reads: { steps: [{ kind: 'rank', by: 'step', measure: 'changed', stat: 'count', where: [] }] },
    question: de ? 'Was wird geändert?' : 'What gets changed?',
    headline: quantity
      ? de ? ['Am häufigsten ändert sich die Menge', ...(second?.name === 'Change Price' ? [', danach der Preis.'] : ['.'])] : ['It is mostly the quantity', ...(second?.name === 'Change Price' ? [', then the price.'] : ['.'])]
      : de ? r`Am häufigsten: ${event(first.name)}.` : r`Most often: ${event(first.name).toLowerCase()}.`,
    body: [
      de
        ? r`Bei ${shown(c, first.m, 'count', [], first.n)} Positionen gab es ${many(first.name)}${second ? r`, bei ${shown(c, second.m, 'count', [], second.n)} ${many(second.name)}` : ''}. Zusammen sind ${shown(c, 'changed', 'count')} Positionen betroffen; weil manche mehrere Änderungen haben, ergeben die Balken mehr.`
        : r`${shown(c, first.m, 'count', [], first.n)} items had ${many(first.name)}${second ? r`, ${shown(c, second.m, 'count', [], second.n)} had ${many(second.name)}` : ''}. Altogether ${shown(c, 'changed', 'count')} items are affected; some have several changes, so the bars add up to more.`,
      ...(odd
        ? [
            odd.name === 'Change Price'
              ? de
                ? r`${f.pct(share(odd.name), 0)} der Preisänderungen kamen erst, als die Ware schon da war. Dann ist der Preis kein Angebot mehr, sondern eine Korrektur.`
                : r`${f.pct(share(odd.name), 0)} of the price changes came only when the goods had already arrived. By then a price is no longer negotiated, only corrected.`
              : de
                ? r`${f.pct(share(odd.name), 0)} der ${many(odd.name)} kamen erst, als die Ware schon da war.`
                : r`${f.pct(share(odd.name), 0)} of the ${many(odd.name)} came only when the goods had already arrived.`,
          ]
        : []),
    ],
    guess: odd?.name === 'Change Price' ? [de ? 'Eine Erklärung wären veraltete Preise in den Infosätzen: Erst die Rechnung bringt den richtigen Preis ans Licht.' : 'One explanation would be outdated prices in the info records: only the invoice brings the right price to light.'] : undefined,
    picture: barsPicture(
      c,
      top.map((x) => ({ id: `step:${x.name}`, name: event(x.name), value: x.n, text: [shown(c, x.m, 'count', [], x.n)] })),
      (i) => slot[i],
      () => BIT.changed,
    ),
    table: {
      file: 'changes',
      head: [de ? 'Änderung' : 'Change', de ? 'Positionen' : 'Items', de ? 'Anteil an allen' : 'Share of all', de ? 'Erst nach dem Wareneingang' : 'Only after the goods arrived'],
      rows: kinds.map((x) => [[event(x.name)], [f.int(x.n)], [f.pct(x.n / items.n)], [f.pct(share(x.name), 0)]]),
      taps: kinds.map((x) => tap(x.name)),
    },
    next: [],
  }
}

/** Blocked against never blocked, for the kind of invoice check with the most blocks: another kind would be another process. */
export function blocks(c: Ctx, _: ViewState): Scene | null {
  const { items, lang, f } = c
  if (!items.paths || !items.times) return null
  const de = lang === 'de'
  const flow = groups(items, 'flow')
  const { base, hit } = property(items, 'blocked')
  const spanOf = days(items, 'booked_paid')
  const sides = flow.names.map((name, key) => {
    const [a, b] = [new Uint8Array(items.n), new Uint8Array(items.n)]
    let n = 0
    let all = 0
    for (let i = 0; i < items.n; i++) {
      if (flow.of[i] !== key || !base[i]) continue
      all++
      n += hit[i]
      if (hit[i]) a[i] = 1
      else b[i] = 1
    }
    return { name, key, n, all, a, b, blocked: span(items, 'booked_paid', a), free: span(items, 'booked_paid', b) }
  })
  const usable = sides.filter((x) => x.blocked.n >= 20 && x.free.n >= 20).sort((x, y) => y.blocked.n - x.blocked.n)
  const [x] = usable
  if (!x) return null
  const more = x.blocked.median - x.free.median
  const way = flowName(x.name, lang)
  const by = [{ by: 'flow' as const, is: [x.name] }]
  const last = Math.max(20, Math.ceil(quantile(x.blocked.sorted, 0.97) / 10) * 10)
  const longer = more >= 1
  // Vendors that get blocked more often may also be paid later anyway.
  const same = sameVendor(items, 'booked_paid', x.a, x.b)
  const mixed = longer && same.vendors >= 5 && same.n >= x.blocked.n / 2 && same.gap < more - 2
  const at = (yes: boolean, name = x.name): Filter => [{ by: 'flow', is: [name] }, yes ? { step: LIFTED } : { step: LIFTED, not: true }]
  const labels: Record<string, Label> = {
    blocked: { text: [shown(c, 'booked_paid', 'median', at(true), x.blocked.median)], small: [de ? `mit Zahlsperre, ${f.int(x.blocked.n)} Positionen` : `with a payment block, ${f.int(x.blocked.n)} items`] },
    free: { text: [shown(c, 'booked_paid', 'median', at(false), x.free.median)], small: [de ? `ohne Zahlsperre, ${f.int(x.free.n)} Positionen` : `without one, ${f.int(x.free.n)} items`] },
  }
  for (let d = 0; d <= last; d += 5) labels[`day:${d}`] = { text: [], small: [String(d)] }
  labels.axis = { text: [], small: [de ? 'Tage von der gebuchten Rechnung bis zur Zahlung' : 'Days from the booked invoice to the payment'] }
  return {
    id: 'blocks',
    layout: 'wide',
    reads: { steps: [{ kind: 'compare', measures: ['booked_paid'], sides: [[{ step: LIFTED }], [{ step: LIFTED, not: true }]], where: by }] },
    question: de ? 'Dauern gesperrte Zahlungen länger?' : 'Do blocked payments take longer?',
    headline: mixed
      ? de ? r`Zahlungen mit Sperre dauern ${f.days(more)} länger. Beim selben Lieferanten sind es nur rund ${f.days(Math.max(0, same.gap))}.` : r`Payments with a block take ${f.days(more)} longer. At one and the same vendor it is only about ${f.days(Math.max(0, same.gap))}.`
      : longer
      ? de ? r`Mit einer Zahlsperre dauert es bis zur Zahlung ${f.days(more)} länger.` : r`With a payment block, the payment takes ${f.days(more)} longer.`
      : de ? ['Eine Zahlsperre macht die Zahlung hier nicht langsamer.'] : ['A payment block does not make payments slower here.'],
    body: [
      de
        ? r`Bei gleicher Rechnungsprüfung („${way}“) dauert es von der gebuchten Rechnung bis zur Zahlung mit Sperre ${labels.blocked.text}, ohne ${labels.free.text}. Gesperrt waren ${shown(c, 'blocked', 'share', by, x.n / x.all)} aller Positionen dieser Art, bezahlt oder nicht.`
        : r`For items with the same invoice check (“${way}”): from the booked invoice to the payment it takes ${labels.blocked.text} with a block and ${labels.free.text} without. ${shown(c, 'blocked', 'share', by, x.n / x.all)} of all items of this kind had one, paid or not.`,
      ...(mixed
        ? [
            de
              ? r`Der größere Teil des Unterschieds liegt an den Lieferanten: Gesperrt wird öfter bei denen, die ohnehin später bezahlt werden. Verglichen sind ${f.int(same.vendors)} Lieferanten mit je mindestens 20 Zahlungen mit und ohne Sperre.`
              : r`Most of the difference lies with the vendors: blocks are more common at those who are paid later anyway. That compares ${f.int(same.vendors)} vendors with at least 20 payments of each kind.`,
          ]
        : []),
      ...usable.slice(1, 2).map((y): Rich =>
        de
          ? r`Bei „${flowName(y.name, lang)}“ ist der Unterschied ${Math.abs(y.blocked.median - y.free.median - more) < 3 ? 'ähnlich' : y.blocked.median - y.free.median < more ? 'kleiner' : 'größer'}: ${shown(c, 'booked_paid', 'median', at(true, y.name), y.blocked.median)} gegen ${shown(c, 'booked_paid', 'median', at(false, y.name), y.free.median)}.`
          : r`With “${flowName(y.name, lang).toLowerCase()}” the gap is ${Math.abs(y.blocked.median - y.free.median - more) < 3 ? 'similar' : y.blocked.median - y.free.median < more ? 'smaller' : 'larger'}: ${shown(c, 'booked_paid', 'median', at(true, y.name), y.blocked.median)} against ${shown(c, 'booked_paid', 'median', at(false, y.name), y.free.median)}.`),
    ],
    note: [de ? 'Eine Sperre ist kein Fehler, sondern eine Kontrolle: Jemand muss die Rechnung prüfen und freigeben. Warum gesperrt wurde, steht nicht in den Daten. Gleiche Höhe heißt im Bild gleicher Anteil der Gruppe.' : 'A block is not a mistake but a check at work: somebody has to look at the invoice and release it. Why it was blocked is not in the data. In the picture, the same height is the same share of the group.'],
    picture: {
      build: (room) =>
        mirrorScene(items, room, spanOf, (i) => (x.a[i] ? 0 : x.b[i] ? 1 : -1), last, (i) => (items.bits[i] & 15 ? 1 << [0, 1, 2, 3].find((b) => (items.bits[i] >> b) & 1)! : INK.calm), [
          { id: 'blocked', median: x.blocked.median },
          { id: 'free', median: x.free.median },
        ]),
      labels,
      needs: (_, phone) => (phone ? 340 : 380),
      legend: legendOf(c, (i) => !!(x.a[i] || x.b[i]) && spanOf[i] === spanOf[i]),
      alt: de ? `Oben Positionen mit Zahlsperre, Median ${f.days(x.blocked.median)}; unten ohne, Median ${f.days(x.free.median)}.` : `Above, items with a payment block, median ${f.days(x.blocked.median)}; below, without one, median ${f.days(x.free.median)}.`,
    },
    table: {
      file: 'payment-blocks',
      head: [de ? 'Rechnungsprüfung' : 'Invoice check', de ? 'Gesperrt' : 'Blocked', de ? 'Mit Sperre' : 'With a block', de ? 'Ohne Sperre' : 'Without'],
      rows: usable.map((y) => [[flowName(y.name, lang)], [f.pct(y.n / y.all)], [f.days(y.blocked.median)], [f.days(y.free.median)]]),
      taps: usable.map((y) => ({ look: [{ by: 'flow' as const, is: [y.name] }] })),
    },
    next: [],
  }
}

export function duties(c: Ctx, _: ViewState): Scene | null {
  const { items, lang, f } = c
  if (!items.checks.includes('duties')) return null
  const de = lang === 'de'
  const rules = rulesOf(c, [])
  if (!rules.length) return null
  const all = shown(c, 'duties', 'count')
  const cases = property(items, 'duties').hit.reduce((a, b) => a + b, 0)
  const [first] = rules
  const slot = (i: number) => rules.findIndex((x) => (items.bits[i] >> (RULE_SHIFT + x.k)) & 1)
  const name = (k: number) => say(RULES[k].name, lang)
  return {
    id: 'duties',
    layout: 'wide',
    reads: { steps: [{ kind: 'rank', by: 'rule', measure: 'duties', stat: 'count', where: [] }] },
    question: de ? 'Welche zwei Aufgaben liegen in einer Hand?' : 'Which two jobs end up in one hand?',
    headline: de
      ? r`Meist bei „${name(first.k)}“: ${f.pct(first.n / cases, 0)} der Fälle.`
      : r`Mostly “${name(first.k).toLowerCase()}”: ${f.pct(first.n / cases, 0)} of the cases.`,
    body: [
      de
        ? r`Bei ${all} Positionen hat eine Person zwei Aufgaben erledigt, die in verschiedene Hände gehören. ${say(RULES[first.k].risk, lang)}${rules.reduce((s, x) => s + x.n, 0) > cases ? ' Manche Positionen verletzen zwei Regeln.' : ''}`
        : r`On ${all} items one person did two jobs that belong in different hands. ${say(RULES[first.k].risk, lang)}${rules.reduce((s, x) => s + x.n, 0) > cases ? ' Some items break two rules.' : ''}`,
      [de ? 'Das ist eine Lücke in der Kontrolle, kein Beweis für Missbrauch. Automatische Jobs zählen nicht mit, und einzelne Personen nennt die App nicht.' : 'That is a gap in the controls, not proof of misuse. Batch jobs do not count, and the app does not name individuals.'],
    ],
    picture: barsPicture(
      c,
      rules.map((x) => ({ id: `rule:${x.k}`, name: name(x.k), value: x.n, text: [shown(c, x.m, 'count', [], x.n)], small: [de ? ` ${f.pct(x.n / cases, 0)} der Fälle` : ` ${f.pct(x.n / cases, 0)} of the cases`] })),
      slot,
      () => BIT.duties,
    ),
    table: {
      file: 'duties',
      head: [de ? 'Aufgaben' : 'Jobs', de ? 'Positionen' : 'Items', de ? 'Risiko' : 'Risk'],
      rows: rules.map((x) => [[name(x.k)], [f.int(x.n)], [say(RULES[x.k].risk, lang)]]),
    },
    next: [],
  }
}
