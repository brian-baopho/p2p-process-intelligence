// The dashboard: the key figures with their course over the year, and four charts that belong
// together. A tap on any of them narrows all of them down.

import { shown } from '../answer/kit.ts'
import type { Ctx, Kpi, Label, Tap } from '../answer/types.ts'
import { CHECKS } from '../data/items.ts'
import { hash } from '../crowd/formation.ts'
import { groups, openMonths, rate, share, shareBy, spanBy, type ShareId } from '../engine/measure.ts'
import { run } from '../engine/query.ts'
import type { Rect } from '../stage/pictures.ts'
import { boardScene, type Piece } from '../stage/views.ts'
import type { Scene } from './opening.ts'
import type { PageId, ViewState } from './pages.ts'
import { matrix, months, seen, seeTool, vendors } from './places.ts'
import { changes, duties } from './reasons.ts'

/** The key figures, each with its value for every month in which most orders are finished. */
export function kpis(c: Ctx): Kpi[] {
  const { items, lang } = c
  const de = lang === 'de'
  const month = groups(items, 'month')
  const open = items.times ? openMonths(items) : new Set<string>()
  const closed = month.names.map((name, k) => ({ name, k })).filter((x) => !open.has(x.name))
  const course = (by: { key: number; value: number }[]) => {
    const at = new Map(by.map((x) => [x.key, x.value]))
    const line = closed.map((x) => at.get(x.k) ?? NaN).filter((x) => x === x)
    return line.length > 2 ? line : []
  }
  const part = (m: ShareId) => course(shareBy(items, m, month).filter((x) => x.base >= 5).map((x) => ({ key: x.key, value: rate(x) })))
  const out: Kpi[] = [
    { id: 'items', name: de ? 'Positionen' : 'Items', value: [shown(c, 'items', 'count')], line: course(shareBy(items, 'problem', month).map((x) => ({ key: x.key, value: x.base }))), tap: { page: 'map' } },
  ]
  const add = (m: ShareId, name: [string, string], tap: Tap) => {
    const s = share(items, m)
    if (s.base) out.push({ id: m, name: name[de ? 1 : 0], value: [shown(c, m, 'share', [], rate(s))], line: part(m), tap })
  }
  if (items.checks.length > 1) add('problem', ['With a problem', 'Mit Problem'], { page: 'matrix', view: { see: 'problem' } })
  const has = (k: (typeof CHECKS)[number]) => items.checks.includes(k)
  if (has('changed')) add('changed', ['Corrected', 'Korrigiert'], { page: items.paths ? 'changes' : 'matrix', view: { see: 'changed' } })
  if (has('early')) add('early', ['Invoiced too early', 'Rechnung zu früh'], { page: 'vendors', view: { see: 'early' } })
  if (has('duties')) add('duties', ['One person, two jobs', 'Eine Person, zwei Aufgaben'], { page: 'duties' })
  const days = items.times ? run(items, { measure: 'order_paid', stat: 'median' }) : NaN
  if (Number.isFinite(days))
    out.push({
      id: 'days',
      name: de ? 'Bestellung bis Zahlung' : 'Order to payment',
      value: [shown(c, 'order_paid', 'median', [], days)],
      line: course(spanBy(items, 'order_paid', month).filter((x) => x.n >= 5).map((x) => ({ key: x.key, value: x.median }))),
      tap: { page: 'waiting' },
    })
  return out
}

const NTH: Record<number, string> = { 2: 'zweite', 3: 'dritte', 4: 'vierte', 5: 'fünfte', 6: 'sechste', 7: 'siebte', 8: 'achte', 9: 'neunte', 10: 'zehnte' }
const GAP = 56
const TITLE = 40

export function board(c: Ctx, view: ViewState): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const see = seen(c, view)
  const third = see === 'duties' ? duties(c, view) : changes(c, view)
  const found: { id: PageId; title: string; s: Scene; h: number; phone: number }[] = []
  const add = (id: PageId, title: string, s: Scene | null, h: number, phone = h) => s?.picture && found.push({ id, title, s, h, phone: Math.max(phone, s.picture.needs?.(354, true) ?? 0) })
  add('months', de ? 'Monat für Monat' : 'Month by month', months(c, view), 260)
  add('vendors', de ? 'Lieferanten' : 'Vendors', vendors(c, { ...view, how: 'each' }), 290)
  add('matrix', de ? 'Warengruppe und Rechnungsprüfung' : 'Spend area and invoice check', matrix(c, view, 6), 420)
  add(see === 'duties' ? 'duties' : 'changes', see === 'duties' ? (de ? 'Welche Aufgaben' : 'Which jobs') : de ? 'Was geändert wird' : 'What gets changed', third, 400)
  if (found.length < 2) return null
  // Every item stands in one chart only, so each of them shows its share of the dots.
  const owner = new Uint8Array(items.n)
  for (let i = 0; i < items.n; i++) owner[i] = Math.floor(hash(i + 977) * found.length)
  const labels: Record<string, Label> = {}
  for (const x of found) {
    for (const [id, l] of Object.entries(x.s.picture!.labels)) labels[`${x.id}/${id}`] = l
    labels[`${x.id}/title`] = { text: [x.title], tap: { page: x.id } }
  }
  // Two columns, each filled from the top; on a phone everything stands below each other.
  const gapOf = (phone: boolean) => (phone ? 34 : 12)
  const places = (w: number, x0: number, y0: number, phone: boolean, stretch: number): { at: Rect[]; h: number } => {
    const cols = phone ? 1 : 2
    const wide = (w - GAP * (cols - 1)) / cols
    const y = new Array<number>(cols).fill(y0)
    const at = found.map((x, k) => {
      const col = k % cols
      const h = (phone ? x.phone : x.h) * stretch
      const r = { x: x0 + col * (wide + GAP), y: y[col] + TITLE, w: wide, h }
      // The columns of the heatmap have names of their own below the title.
      if (x.id === 'matrix') (r.y += gapOf(phone)), (y[col] += gapOf(phone))
      y[col] += TITLE + h + 26
      return r
    })
    return { at, h: Math.max(...y) - y0 - 26 }
  }
  const usual = rate(share(items, see))
  const all = items.n
  const tool = seeTool(c, view)
  const fifth = Math.round(1 / usual)
  return {
    id: 'board',
    layout: 'wide',
    question: de ? 'Wie steht der Einkauf insgesamt da?' : 'How is purchasing doing overall?',
    headline:
      see === 'problem' && usual > 0.04 && fifth >= 2
        ? [de ? `Etwa jede ${NTH[fifth] ?? `${f.int(fifth)}.`} Position hat ein Problem.` : `About one in ${f.word(fifth)} items has a problem.`]
        : [de ? 'Der Prozess auf einen Blick.' : 'The process at a glance.'],
    body: [],
    kpis: kpis(c),
    tools: tool ? [tool] : undefined,
    note: [
      de
        ? `Ein Klick auf einen Monat, einen Kasten oder eine Warengruppe filtert alles zugleich. Jede der ${f.int(all)} Positionen steht in einem der ${f.word(found.length)} Bilder; die Zahlen zählen immer alle.`
        : `Click a month, a box or a spend area to filter everything at once. Each of the ${f.int(all)} items stands in one of the ${f.word(found.length)} charts; the numbers always count all of them.`,
    ],
    picture: {
      build: (room) => {
        const need = places(room.w, room.x, room.y, room.phone, 1)
        const stretch = room.phone ? 1 : Math.min(1.5, Math.max(1, (room.h - 2 * (TITLE + 26)) / Math.max(1, need.h - 2 * (TITLE + 26))))
        const { at } = places(room.w, room.x, room.y, room.phone, stretch)
        const pieces: Piece[] = found.map((x, k) => ({ id: x.id, at: at[k], gap: x.id === 'matrix' ? gapOf(room.phone) - 8 : 0, build: x.s.picture!.build }))
        return boardScene(items.n, room, pieces, owner)
      },
      labels,
      legend: found[0].s.picture!.legend,
      needs: (w, phone) => places(w, 0, 0, phone, 1).h + 40,
      alt: found.map((x) => `${x.title}: ${x.s.picture!.alt}`).join('. '),
    },
    next: [],
  }
}
