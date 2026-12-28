// The views behind "What happens": the real process as a map, the paths the items take through it,
// and where they wait.

import { legendOf, linePicture, shown } from '../answer/kit.ts'
import { itemsPhrase, scopeName } from '../answer/phrases.ts'
import type { Ctx, Label, PictureSpec } from '../answer/types.ts'
import { cap, say, stepWords } from '../answer/words.ts'
import { HIDDEN, handOvers, isCart, mainSteps, standIns, visits } from '../engine/flow.ts'
import { run } from '../engine/query.ts'
import { mapNeeds, mapScene, nodesOf, roadsOf, shownSteps, stepOrder } from '../stage/map.ts'
import { num, r, type Rich } from '../text/rich.ts'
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
    labels[a] = { text: [stepName(c, a)], small: [shown(c, `step:${all.join('|')}`, 'count', [], seen[a])], sign: true, look: all.length > 1 ? undefined : { step: names[a] } }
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
  let ways = 0
  const taken = new Uint8Array(items.paths.from.length)
  for (let i = 0; i < items.n; i++) if (!taken[items.paths.of[i]]) taken[items.paths.of[i]] = ways++ ? 1 : 1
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
void [linePicture, itemsPhrase, scopeName, cap, num]
