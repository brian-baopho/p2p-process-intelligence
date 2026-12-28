// The views behind "What happens": the real process as a map, the paths the items take through it,
// and where they wait.

import { barsPicture, legendOf, maskOf, shown } from '../answer/kit.ts'
import { problemName } from '../answer/lens.ts'
import type { Ctx, Label, PictureSpec } from '../answer/types.ts'
import { cap, say, stepWords } from '../answer/words.ts'
import { ANY_CHECK } from '../data/items.ts'
import { HIDDEN, handOvers, isCart, mainSteps, placeOnHandOvers, standIns, visits, waysOf } from '../engine/flow.ts'
import { run } from '../engine/query.ts'
import type { Filter } from '../engine/select.ts'
import { mapNeeds, mapScene, nodesOf, roadsOf, shownSteps, stepOrder } from '../stage/map.ts'
import { railsScene, type Rail } from '../stage/views.ts'
import { r, type Rich } from '../text/rich.ts'
import type { Scene } from './opening.ts'
import type { ViewState } from './pages.ts'

/** "Goods received": what a step is called on the map and in tables. */
export const stepName = (c: Ctx, a: number) => {
  const { name } = c.items.paths!.activities[a]
  return isCart(name) ? (c.lang === 'de' ? 'Einkaufswagen' : 'Shopping cart') : say(stepWords(name).event, c.lang)
}

export function mapPicture(c: Ctx, view: Pick<ViewState, 'by' | 'steps'>): PictureSpec {
  const { items, f, lang } = c
  const de = lang === 'de'
  const steps = shownSteps(items, view.steps)
  const roads = roadsOf(items, steps, view.by)
  const seen = visits(items, steps)
  const labels: Record<string, Label> = {}
  const names = items.paths!.activities.map((a) => a.name)
  for (const a of nodesOf(steps)) {
    const all = isCart(names[a]) ? names.filter(isCart) : [names[a]]
    labels[a] = { text: [stepName(c, a)], small: [f.int(seen[a])], sign: true, tap: all.length > 1 ? undefined : { look: [{ step: names[a] }] } }
  }
  for (const h of roads) labels[`${h.from}>${h.to}:value`] = { text: [], small: [view.by === 'long' ? f.days(h.days) : f.int(h.n)] }
  return {
    build: (room) => mapScene(items, room, view),
    labels,
    legend: legendOf(c, () => true),
    needs: (w, phone) => mapNeeds(items, view, { w, phone }),
    alt: (de ? 'Eine Karte des Prozesses. ' : 'A map of the process. ') + roads.slice(0, 8).map((h) => `${stepName(c, h.from)} → ${stepName(c, h.to)}: ${view.by === 'long' ? f.days(h.days) : f.int(h.n)}`).join('; '),
  }
}

export function map(c: Ctx, view: ViewState): Scene | null {
  const { items, lang, f } = c
  if (!items.paths || !items.steps) return null
  const de = lang === 'de'
  const all = handOvers(items, standIns(items))
  if (!all.length) return null
  const seen = visits(items)
  const steps = seen.reduce((n, x) => n + (x ? 1 : 0), 0)
  const most = stepOrder(items).length
  const now = shownSteps(items, view.steps).reduce((n, a, k) => n + (a !== HIDDEN && seen[k] ? 1 : 0), 0)
  const main = mainSteps(items).filter((a) => a >= 0 && seen[a]).length
  const ways = waysOf(items).ways.length
  const days = all.reduce((s, h) => s + h.total, 0)
  const slow = [...all].sort((a, b) => b.total - a.total)[0]
  const at = (a: number) => stepName(c, a)
  const whole = shown(c, 'order_paid', 'median')
  const usual: Rich = Number.isNaN(run(items, { measure: 'order_paid', stat: 'median' })) ? [] : de ? r`, vom Auftrag bis zur Zahlung meist ${whole} lang` : r`, usually ${whole} long from order to payment`
  const headline: Rich = view.by === 'often'
    ? de
      ? r`Der Plan hat ${f.word(main)} Schritte. Die Wirklichkeit hat ${f.int(steps)}.`
      : r`The plan has ${f.word(main)} steps. Reality has ${f.int(steps)}.`
    : de
      ? r`${f.pct(slow.total / days, 0)} der Zeit vergehen zwischen „${at(slow.from)}“ und „${at(slow.to)}“.`
      : r`${f.pct(slow.total / days, 0)} of the time goes by between “${at(slow.from)}” and “${at(slow.to)}”.`
  const body: Rich[] = view.by === 'often'
    ? [de
        ? r`${shown(c, 'items', 'count')} Positionen nehmen ${f.int(ways)} verschiedene Wege${usual}. Je mehr Punkte auf einer Straße, desto mehr Positionen gehen dort entlang. Rosa Schritte ändern oder widerrufen etwas.`
        : r`${shown(c, 'items', 'count')} items take ${f.int(ways)} different ways${usual}. The more dots on a road, the more items go along it. Pink steps change or undo something.`]
    : [de
        ? r`Jeder Punkt steht dort, wo die Position an einem beliebigen Tag ihres Lebens gerade ist. So stauen sie sich, wo die Tage hingehen.`
        : r`Every dot stands where its item is on a random day of its life, so they queue where the days go.`]
  return {
    id: 'map',
    layout: 'wide',
    question: de ? 'Wie läuft der Prozess wirklich?' : 'What does the process really look like?',
    headline,
    body,
    tools: [
      { kind: 'choice', id: 'by', name: de ? 'Die Karte zeigt' : 'The map shows', now: view.by, options: [{ value: 'often', text: de ? 'Wie viele' : 'How many' }, { value: 'long', text: de ? 'Wie lange' : 'How long' }] },
      { kind: 'range', id: 'steps', name: de ? 'Schritte' : 'Steps', now: Math.min(view.steps, most), min: main, max: most, says: de ? `${f.int(now)} von ${f.int(steps)} Schritten` : `${f.int(now)} of ${f.int(steps)} steps` },
    ],
    picture: mapPicture(c, view),
    table: {
      head: [de ? 'Von' : 'From', de ? 'Nach' : 'To', de ? 'Wie oft' : 'How often', de ? 'Übliche Dauer' : 'Usual time'],
      rows: all.slice(0, 30).map((h) => [[at(h.from)], [at(h.to)], [f.int(h.n)], [f.days(h.days)]]),
    },
    next: [],
  }
}

/** How many rails fit on the stage. */
const RAILS = 6

/** The most common paths of the items a filter names, drawn one below the other. */
export function pathsPicture(c: Ctx, where: Filter = []): PictureSpec | undefined {
  const { items, lang, f } = c
  if (!items.paths) return undefined
  const de = lang === 'de'
  const mask = maskOf(c, where)
  const { ways, n } = waysOf(items, mask)
  const { activities } = items.paths
  const top = ways.slice(0, RAILS)
  const railOf = new Int8Array(items.paths.from.length).fill(-1)
  top.forEach((w, k) => w.ids.forEach((id) => (railOf[id - 1] = k)))
  const on = (i: number) => (!mask || mask[i] ? railOf[items.paths!.of[i]] : -1)
  const rails: Rail[] = top.map((w, k) => ({ id: `way:${k}`, n: w.n, steps: w.steps.map((a) => activities[a].changes) }))
  const names = (k: number) => ways[k].steps.map((a) => stepName(c, a))
  const labels: Record<string, Label> = {}
  top.forEach((w, k) => {
    const look: Filter = [...where, { path: w.ids }]
    labels[`way:${k}`] = { text: [f.pct(w.n / n)], small: [shown(c, 'items', 'count', look, w.n), de ? ' Positionen' : ' items'], tap: { look, page: 'map' } }
    labels[`way:${k}:way`] = { text: [], small: [names(k).join(' → ')] }
    names(k).forEach((name, s) => (labels[`way:${k}:${s}`] = { text: [], small: [name] }))
  })
  return {
    build: (room) => railsScene(items, room, rails, on),
    labels,
    legend: legendOf(c, (i) => on(i) >= 0),
    needs: (_, phone) => (phone ? 40 + 112 * rails.length : 30 + 92 * rails.length),
    alt: top.map((w, k) => `${f.pct(w.n / n)}: ${names(k).join(' → ')}`).join('; '),
  }
}

export function paths(c: Ctx, _: ViewState): Scene | null {
  const { items, lang, f } = c
  if (!items.paths) return null
  const de = lang === 'de'
  const { ways, n, most } = waysOf(items)
  if (!ways.length) return null
  const wrong = new Uint32Array(ways.length)
  const at = new Map(ways.flatMap((w, k) => w.ids.map((id) => [id - 1, k] as const)))
  for (let i = 0; i < items.n; i++) if (items.bits[i] & ANY_CHECK) wrong[at.get(items.paths.of[i])!]++
  const count = (k: number) => shown(c, 'items', 'count', [{ path: ways[k].ids }], ways[k].n)
  const names = (k: number) => ways[k].steps.map((a) => stepName(c, a))
  const first = ways[0].n / n
  const one = ways.length === 1
  return {
    id: 'paths',
    layout: 'wide',
    question: de ? 'Welche Wege nehmen die Positionen?' : 'Which paths do the items take?',
    headline: one
      ? de ? r`Alle ${count(0)} Positionen nehmen denselben Weg.` : r`All ${count(0)} items take the same path.`
      : de
        ? r`Vom Auftrag bis zum Ende gibt es ${f.int(ways.length)} verschiedene Wege. ${cap(f.word(most))} davon ${most === 1 ? 'reicht' : 'reichen'} für 80 % der Positionen.`
        : r`There are ${f.int(ways.length)} different paths from start to end. ${cap(f.word(most))} of them ${most === 1 ? 'is' : 'are'} enough for 80% of the items.`,
    body: one
      ? []
      : [
          de
            ? r`Den häufigsten Weg nehmen ${f.pct(first)} der Positionen. Je länger die Linie, desto mehr Schritte; je dichter die Punkte, desto mehr Positionen gehen dort entlang. Ein Klick auf einen Weg zeigt ihn auf der Karte.`
            : r`${f.pct(first)} of the items take the most common one. The longer a line, the more steps; the more dots, the more items take it. Click a path to see it on the map.`,
        ],
    note: items.source === 'file' ? undefined : [de ? 'Wiederholt sich ein Schritt direkt hintereinander, etwa bei Teillieferungen, zählt er einmal.' : 'A step that repeats directly, for example with partial deliveries, counts once.'],
    picture: pathsPicture(c)!,
    table: {
      file: 'paths',
      head: [de ? 'Weg' : 'Path', de ? 'Positionen' : 'Items', de ? 'Anteil' : 'Share', cap(problemName('any', lang))],
      rows: ways.slice(0, 200).map((w, k) => [[names(k).join(' → ')], [f.int(w.n)], [f.pct(w.n / n)], [f.pct(wrong[k] / w.n, 0)]]),
      taps: ways.slice(0, 200).map((w) => ({ look: [{ path: w.ids }], page: 'map' as const })),
    },
    next: [],
  }
}

/** Where the days go: every item stands at the hand-over it is in on a random day of its life. */
export function waiting(c: Ctx, _: ViewState): Scene | null {
  const { items, lang, f } = c
  if (!items.paths || !items.steps) return null
  const de = lang === 'de'
  const all = handOvers(items, standIns(items))
  const days = all.reduce((s, h) => s + h.total, 0)
  if (!days) return null
  const slow = [...all].sort((a, b) => b.total - a.total)
  const top = slow.slice(0, 8).filter((h) => h.total > days / 200)
  const on = placeOnHandOvers(items, top, standIns(items), 'long')
  const at = (a: number) => stepName(c, a)
  const [h] = top
  const { activities } = items.paths
  const paying = activities[h.to].name === 'Clear Invoice' && activities[h.from].name === 'Record Invoice Receipt'
  const booked = paying ? run(items, { measure: 'booked_paid', stat: 'median' }) : NaN
  const goods = run(items, { measure: 'order_goods', stat: 'median' })
  return {
    id: 'waiting',
    layout: 'wide',
    question: de ? 'Wo geht die Zeit verloren?' : 'Where is the time lost?',
    headline: paying
      ? de ? ['Am längsten warten die Positionen auf die Zahlung, nicht auf die Ware.'] : ['The items wait longest for the payment, not for the goods.']
      : de ? r`Am meisten Zeit vergeht zwischen „${at(h.from)}“ und „${at(h.to)}“.` : r`Most of the time goes by between “${at(h.from)}” and “${at(h.to)}”.`,
    body: [
      de
        ? r`Zwischen „${at(h.from)}“ und „${at(h.to)}“ vergehen meist ${f.days(h.days)}. Dort verbringen die Positionen ${f.pct(h.total / days, 0)} aller Tage.${paying && Number.isFinite(goods) ? r` Auf die Ware warten sie nach der Bestellung meist ${shown(c, 'order_goods', 'median', [], goods)}.` : ''} Jeder Punkt steht dort, wo die Position an einem beliebigen Tag ihres Lebens ist.`
        : r`It usually takes ${f.days(h.days)} from “${at(h.from)}” to “${at(h.to)}”. The items spend ${f.pct(h.total / days, 0)} of all their days there.${paying && Number.isFinite(goods) ? r` The goods usually arrive ${shown(c, 'order_goods', 'median', [], goods)} after the order.` : ''} Every dot stands where its item is on a random day of its life.`,
    ],
    note: paying
      ? de
        ? r`Vereinbarte Zahlungsziele stehen nicht in den Daten, also ist langes Warten hier nicht automatisch ein Verzug.${Number.isFinite(booked) && Math.round(booked) !== h.days ? r` Zählt man die Schritte dazwischen mit, etwa eine Zahlsperre, dauert es von der Buchung bis zur Zahlung im Median ${shown(c, 'booked_paid', 'median', [], booked)}.` : ''}`
        : r`Agreed payment terms are not in the data, so a long wait here is not automatically a delay.${Number.isFinite(booked) && Math.round(booked) !== h.days ? r` With everything that can happen in between, such as a payment block, the median from booking to payment is ${shown(c, 'booked_paid', 'median', [], booked)}.` : ''}`
      : undefined,
    picture: barsPicture(
      c,
      top.map((x, k) => ({ id: `wait:${k}`, name: `${at(x.from)} → ${at(x.to)}`, value: x.total, text: [f.pct(x.total / days, 0)], small: [de ? `meist ${f.days(x.days)}` : `usually ${f.days(x.days)}`] })),
      (i) => on[i],
      'problem',
    ),
    table: {
      file: 'waiting',
      head: [de ? 'Von' : 'From', de ? 'Nach' : 'To', de ? 'Anteil aller Tage' : 'Share of all days', de ? 'Übliche Dauer' : 'Usual time', de ? 'Wie oft' : 'How often'],
      rows: slow.slice(0, 60).map((x) => [[at(x.from)], [at(x.to)], [f.pct(x.total / days)], [f.days(x.days)], [f.int(x.n)]]),
    },
    next: [],
  }
}
