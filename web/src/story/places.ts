// The views behind "Where does it go wrong": the heatmap, the months and the vendors.

import { half } from '../answer/counts.ts'
import { inkOf, legendOf, paint, shown } from '../answer/kit.ts'
import { flowName } from '../answer/lens.ts'
import { happened } from '../answer/phrases.ts'
import { trend } from '../answer/times.ts'
import type { Ctx, Label, Tap, Tool } from '../answer/types.ts'
import { cap, say, valueName } from '../answer/words.ts'
import { BIT, CHECKS, type Check } from '../data/items.ts'
import { concentration, outliers } from '../engine/why.ts'
import { groups, property, rate, share, shareBy } from '../engine/measure.ts'
import { INK } from '../crowd/formation.ts'
import { cloudsScene, gridScene, type Cloud } from '../stage/views.ts'
import { r, type Rich } from '../text/rich.ts'
import type { Scene } from './opening.ts'
import type { ViewState } from './pages.ts'

const SEE: Record<ViewState['see'], [string, string]> = {
  problem: ['Any problem', 'Alle Probleme'],
  changed: ['Corrected', 'Korrigiert'],
  early: ['Invoiced too early', 'Rechnung zu früh'],
  duties: ['One person, two jobs', 'Eine Person, zwei Aufgaben'],
  prepaid: ['Paid too early', 'Zu früh bezahlt'],
}

/** Which problem a view is about; only what the data can tell. */
export function seeTool(c: Ctx, view: ViewState): Tool | null {
  if (c.items.checks.length < 2) return null
  return {
    kind: 'choice',
    id: 'see',
    name: c.lang === 'de' ? 'Worum es geht' : 'What it is about',
    now: seen(c, view),
    options: (['problem', ...CHECKS.filter((k) => c.items.checks.includes(k))] as const).map((k) => ({ value: k, text: say(SEE[k], c.lang), ink: k === 'problem' ? undefined : BIT[k] })),
  }
}
export const seen = (c: Ctx, view: ViewState): ViewState['see'] => (view.see === 'problem' || c.items.checks.includes(view.see as Check) ? view.see : 'problem')

/** Areas against the four ways an invoice is checked. */
export function matrix(c: Ctx, view: ViewState, most = 8): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const see = seen(c, view)
  const { base, hit } = property(items, see)
  const [area, flow] = [groups(items, 'area'), groups(items, 'flow')]
  const rowsAll = shareBy(items, see, area).filter((x) => x.base).sort((a, b) => b.base - a.base)
  const cols = shareBy(items, see, flow).filter((x) => x.base).sort((a, b) => b.base - a.base)
  if (!rowsAll.length || !cols.length || (rowsAll.length < 2 && cols.length < 2)) return null
  const all = share(items, see)
  const usual = rate(all)
  const cells = new Map<string, { hit: number; base: number }>()
  for (let i = 0; i < items.n; i++) {
    if (!base[i]) continue
    const key = `${area.of[i]} ${flow.of[i]}`
    let x = cells.get(key)
    if (!x) cells.set(key, (x = { hit: 0, base: 0 }))
    x.base++
    x.hit += hit[i]
  }
  // Small groups win every ranking by chance, so a cell needs some weight to be a finding.
  const least = Math.max(30, items.n / 2000)
  const list = [...cells].map(([key, x]) => {
    const [a, b] = key.split(' ').map(Number)
    return { a, b, ...x, extra: x.hit - usual * x.base }
  })
  const ranked = list.filter((x) => x.base >= least).sort((x, y) => y.extra - x.extra)
  const best = ranked.find((x) => x.extra > 0)
  const rows = rowsAll.slice(0, most)
  if (best && !rows.some((x) => x.key === best.a)) rows[rows.length - 1] = rowsAll.find((x) => x.key === best.a)!
  // The rows with the most trouble come first.
  rows.sort((x, y) => rate(y) - rate(x))
  const rowAt = new Map(rows.map((x, k) => [x.key, k]))
  const colAt = new Map(cols.map((x, k) => [x.key, k]))
  const name = (a: number) => valueName('area', area.names[a], lang)
  const way = (b: number) => flowName(flow.names[b], lang)
  const where = (x: { a: number; b: number }) => [{ by: 'area' as const, is: [area.names[x.a]] }, { by: 'flow' as const, is: [flow.names[x.b]] }]
  const tap = (x: { a: number; b: number }): Tap => ({ look: where(x) })
  const labels: Record<string, Label> = {}
  cols.forEach((x, k) => (labels[`col:${k}`] = { text: [], small: [way(x.key)], tap: { look: [{ by: 'flow', is: [flow.names[x.key]] }] } }))
  rows.forEach((x, k) => (labels[`row:${k}`] = { text: [cap(name(x.key))], tap: { look: [{ by: 'area', is: [area.names[x.key]] }] } }))
  for (const x of list) {
    const [a, b] = [rowAt.get(x.a), colAt.get(x.b)]
    if (a === undefined || b === undefined) continue
    const text = shown(c, see, 'share', where(x), rate(x))
    labels[`cell:${a}:${b}:value`] = x === best ? { text: [text], small: [de ? ` ${f.int(x.extra)} mehr als üblich` : ` ${f.int(x.extra)} more than usual`] } : { text: [], small: [text] }
    labels[`cell:${a}:${b}`] = { text: [], tap: tap(x) }
  }
  const more = ranked.filter((x) => x !== best && x.extra > Math.max(20, 0.08 * (best?.extra ?? 0))).slice(0, 2)
  const place = (x: { a: number; b: number }) => `${name(x.a)} (${way(x.b)})`
  const headline: Rich = best
    ? de ? r`Eine Ecke fällt auf: ${cap(name(best.a))}, ${way(best.b)}.` : r`One corner stands out: ${name(best.a)}, ${way(best.b).toLowerCase()}.`
    : de ? ['Keine Ecke fällt auf: Es läuft überall ungefähr gleich.'] : ['No corner stands out: it is about the same everywhere.']
  const body: Rich[] = best
    ? [
        [
          ...happened(see, r`${shown(c, see, 'share', where(best), rate(best))} ${de ? 'der' : 'of the'} ${f.int(best.base)} ${de ? 'Positionen' : 'items'}`, lang, { lead: de ? 'Dort' : '' }),
          ...(de ? r`, im ganzen Bild ${shown(c, see, 'share', [], usual)}. Das sind ${f.int(best.extra)} Fälle mehr als üblich, und nirgends sind es so viele.` : r` there, against ${shown(c, see, 'share', [], usual)} overall. That is ${f.int(best.extra)} cases more than usual, and no other cell has as many.`),
          ...(more.length ? (de ? r` Danach ${more.length === 1 ? 'kommt' : 'kommen'} ${more.flatMap((x, k): Rich => [k ? ' und ' : '', `${place(x)} mit ${f.int(x.extra)}`])}.` : r` Next ${more.length === 1 ? 'comes' : 'come'} ${more.flatMap((x, k): Rich => [k ? ' and ' : '', `${place(x)} with ${f.int(x.extra)}`])}.`) : []),
        ],
      ]
    : []
  const tool = seeTool(c, view)
  return {
    id: 'matrix',
    layout: 'wide',
    reads: { steps: [{ kind: 'rank', by: 'area', measure: see, stat: 'share', where: [] }] },
    question: de ? 'Welche Regel wird wo gebrochen?' : 'Which rule breaks where?',
    headline,
    body,
    note: [
      de
        ? 'Jeder Kasten füllt sich so weit mit Farbe, wie es dort Fälle gibt. Je dichter die Punkte, desto mehr Positionen. Ein Klick auf einen Kasten zeigt alles nur für diesen Teil.'
        : 'Every box fills with colour as far as there are cases. The closer the dots, the more items. Click a box to look at that part alone.',
      ...(rowsAll.length > rows.length ? [de ? ` ${f.int(rowsAll.length - rows.length)} kleinere Warengruppen stehen nur in der Tabelle.` : ` ${f.int(rowsAll.length - rows.length)} smaller spend areas are only in the table.`] : []),
    ],
    tools: tool ? [tool] : undefined,
    picture: {
      build: (room) =>
        gridScene(items, room, {
          rows: rows.length,
          cols: cols.length,
          rowOf: (i) => rowAt.get(area.of[i]) ?? -1,
          colOf: (i) => colAt.get(flow.of[i]) ?? -1,
          is: (i) => (base[i] ? 1 + hit[i] : 0),
          best: best && rowAt.get(best.a)! * cols.length + colAt.get(best.b)!,
        }, paint(items, see)),
      labels,
      legend: see === 'problem' ? legendOf(c, (i) => rowAt.has(area.of[i])) : undefined,
      needs: (_, phone) => (phone ? 122 + 72 * rows.length : 80 + 58 * rows.length),
      alt: list.filter((x) => rowAt.has(x.a)).map((x) => `${place(x)}: ${f.pct(rate(x))}`).join('; '),
    },
    table: {
      file: 'heatmap',
      head: [de ? 'Warengruppe' : 'Spend area', de ? 'Rechnungsprüfung' : 'Invoice check', de ? 'Positionen' : 'Items', de ? 'Fälle' : 'Cases', de ? 'Anteil' : 'Share', de ? 'Mehr als üblich' : 'More than usual'],
      rows: [...list].sort((x, y) => y.extra - x.extra).map((x) => [[cap(name(x.a))], [way(x.b)], [f.int(x.base)], [f.int(x.hit)], [f.pct(rate(x))], [`${x.extra > 0 ? '+' : ''}${f.int(x.extra)}`]]),
      taps: [...list].sort((x, y) => y.extra - x.extra).map(tap),
    },
    next: [],
  }
}

export function months(c: Ctx, view: ViewState): Scene | null {
  const { items, lang } = c
  if (!items.times) return null
  const de = lang === 'de'
  const see = seen(c, view)
  const g = groups(items, 'month')
  if (g.names.length < 2) return null
  const a = trend(c, { kind: 'trend', measure: see, where: [] })
  const labels = { ...a.picture!.labels }
  g.names.forEach((name, k) => {
    const old = labels[`month:${k}`]
    if (old) labels[`month:${k}`] = { ...old, tap: { look: [{ ordered: [name, name] }] } }
  })
  const tool = seeTool(c, view)
  return {
    ...a,
    id: 'months',
    layout: 'wide',
    reads: { steps: [{ kind: 'trend', measure: see, where: [] }] },
    question: de ? 'Wird es besser oder schlechter?' : 'Is it getting better or worse?',
    tools: tool ? [tool] : undefined,
    picture: { ...a.picture!, labels },
    table: a.table && { ...a.table, file: 'months' },
    next: [],
  }
}

/** Vendors with fewer items than this have rates that are mostly chance. */
export const ENOUGH = 30

export function vendors(c: Ctx, view: ViewState): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const see = seen(c, view)
  const g = groups(items, 'vendor')
  const usual = rate(share(items, see))
  const every = outliers(items, see, g, undefined, usual)
  if (every.length < 3) return null
  const least = every.filter((x) => x.base >= ENOUGH).length >= 8 ? ENOUGH : 5
  const big = every.filter((x) => x.base >= least)
  if (big.length < 3) return null
  const tool = seeTool(c, view)
  const how: Tool = { kind: 'choice', id: 'how', name: de ? 'Darstellung' : 'Show', now: view.how, options: [{ value: 'each', text: de ? 'Jeder einzeln' : 'One by one' }, { value: 'few', text: de ? 'Wie viele genügen' : 'How few it takes' }] }
  const k = concentration(items, see, 'vendor', 0.5)
  // Order value: how few vendors hold most of it.
  let rich: Rich = []
  if (items.value) {
    const worth = new Float64Array(g.names.length)
    let sum = 0
    for (let i = 0; i < items.n; i++) (worth[g.of[i]] += items.value[i]), (sum += items.value[i])
    if (sum) {
      const sorted = [...worth].sort((a, b) => b - a)
      let n = 0
      for (let s = 0; n < sorted.length && s < 0.8 * sum; n++) s += sorted[n]
      const many = sorted.filter((x) => x > 0).length
      if (many > 5) rich = de ? [`Beim Bestellwert ist es ähnlich: ${f.int(n)} von ${f.int(every.length)} Lieferanten stehen für 80 %.`] : [`Order value is just as uneven: ${f.int(n)} of ${f.int(every.length)} vendors stand for 80% of it.`]
    }
  }
  const table = {
    file: 'vendors',
    head: [de ? 'Lieferant' : 'Vendor', de ? 'Positionen' : 'Items', de ? 'Fälle' : 'Cases', de ? 'Anteil' : 'Share', de ? 'Mehr als üblich' : 'More than usual'],
    rows: every.map((x): Rich[] => [[x.name], [f.int(x.base)], [f.int(x.hit)], [f.pct(rate(x))], [`${x.extra > 0 ? '+' : ''}${f.int(x.extra)}`]]),
    taps: every.map((x): Tap => ({ page: 'calls', view: { vendor: x.name } })),
  }
  const shared = { id: 'vendors' as const, layout: 'wide' as const, reads: { steps: [{ kind: 'rank' as const, by: 'vendor' as const, measure: see, stat: 'count' as const, where: [] }], winner: { by: 'vendor' as const, name: big[0].name } }, question: de ? 'Liegt es an wenigen Lieferanten?' : 'Is it down to a few vendors?', tools: tool ? [tool, how] : [how], table, next: [] }
  if (view.how === 'few' && k.total) {
    const a = half(c, { kind: 'half', measure: see, by: 'vendor', part: 0.5, where: [] })
    return { ...shared, headline: a.headline, body: [...a.body, ...(rich.length ? [rich] : [])], picture: a.picture }
  }
  const [top] = big
  const stands = top.extra > Math.max(10, 0.02 * k.total)
  const at = new Map(big.map((x, j) => [x.key, j]))
  const { base, hit } = property(items, see)
  const ink = paint(items, see)
  const named = big.slice(0, 5).filter((x) => x.extra > 0).map((x) => String(x.key))
  const clouds: Cloud[] = big.map((x) => ({ id: String(x.key), n: x.base, value: rate(x) }))
  const labels: Record<string, Label> = {
    usual: { text: [], small: [de ? `Durchschnitt ${f.pct(usual)}` : `average ${f.pct(usual)}`] },
    axis: { text: [], small: [de ? 'Weiter rechts: mehr Positionen. Weiter oben: größerer Anteil mit Problem.' : 'Further right: more items. Higher up: a larger share with a problem.'] },
  }
  for (let p = 0; p <= 105; p += 5) labels[`share:${p}`] = { text: [], small: [f.pct(p / 100, 0)] }
  for (const x of big) labels[x.key] = { text: [x.name], small: named.includes(String(x.key)) ? [f.pct(rate(x))] : undefined, tap: { page: 'calls', view: { vendor: x.name } } }
  const rest = every.length - big.length
  const next = big.slice(1, 3).filter((x) => x.extra > 0)
  return {
    ...shared,
    headline: stands
      ? de
        ? r`Ein Lieferant ragt heraus: ${top.name}. Dort sind es ${shown(c, see, 'share', [{ by: 'vendor', is: [top.name] }], rate(top))} statt ${f.pct(usual)}.`
        : r`One vendor stands out: ${top.name}, with ${shown(c, see, 'share', [{ by: 'vendor', is: [top.name] }], rate(top))} instead of ${f.pct(usual)}.`
      : top.extra > 0 && rate(top) > 1.15 * usual
        ? de
          ? r`Kein Lieferant ist allein der Grund. Am meisten fällt ${top.name} auf: ${shown(c, see, 'share', [{ by: 'vendor', is: [top.name] }], rate(top))} statt ${f.pct(usual)}.`
          : r`No vendor is the reason alone. ${top.name} stands out most, with ${shown(c, see, 'share', [{ by: 'vendor', is: [top.name] }], rate(top))} instead of ${f.pct(usual)}.`
        : de ? ['Kein einzelner Lieferant ragt heraus.'] : ['No single vendor stands out.'],
    body: [
      [
        ...(stands
          ? de
            ? r`Bei ${f.int(top.base)} Positionen sind das ${f.int(top.extra)} Fälle mehr als üblich.${next.length ? r` Danach ${next.length === 1 ? 'kommt' : 'kommen'} ${next.flatMap((x, j): Rich => [j ? ' und ' : '', x.name, ` (${f.int(x.extra)})`])}.` : ''} `
            : r`With ${f.int(top.base)} items, that makes ${f.int(top.extra)} cases more than usual.${next.length ? r` Next ${next.length === 1 ? 'comes' : 'come'} ${next.flatMap((x, j): Rich => [j ? ' and ' : '', x.name, ` (${f.int(x.extra)})`])}.` : ''} `
          : []),
        ...(k.total ? (de ? r`Die Hälfte aller Fälle kommt von ${f.int(k.count)} der ${f.int(every.length)} Lieferanten.` : r`Half of all cases come from ${f.int(k.count)} of the ${f.int(every.length)} vendors.`) : []),
      ],
    ],
    note: [
      de ? `Jede Wolke ist ein Lieferant, gebaut aus seinen Positionen. Ein Klick öffnet sein Profil.${rest ? ` ${f.int(rest)} Lieferanten mit weniger als ${least} Positionen fehlen im Bild, denn ihre Anteile sind meist Zufall; in der Tabelle stehen sie alle.` : ''}` : `Every cloud is a vendor, made of its items. Click one to open its profile.${rest ? ` ${f.int(rest)} vendors with fewer than ${least} items are left out of the picture, because their shares are mostly chance; the table has them all.` : ''}`,
    ],
    picture: {
      build: (room) => cloudsScene(items, room, clouds, (i) => (base[i] ? (at.get(g.of[i]) ?? -1) : -1), (i) => (hit[i] ? ink(i) : INK.calm), { usual, named }),
      labels,
      needs: (_, phone) => (phone ? 380 : 330),
      legend: see === 'problem' ? legendOf(c, (i) => at.has(g.of[i])) : [{ ink: inkOf(see), text: say(SEE[see], lang) }, { ink: INK.calm, text: de ? 'alle anderen' : 'all others' }],
      alt: big.slice(0, 12).map((x) => `${x.name}: ${f.int(x.base)}, ${f.pct(rate(x))}`).join('; '),
    },
  }
}
