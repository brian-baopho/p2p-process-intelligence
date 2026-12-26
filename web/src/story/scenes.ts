// The story the app tells on its own: what happens, where, why, what to do, and who made this.
// Every scene answers the question that follows from the one before. The numbers come from the
// same functions as all other answers, so the story also works with a visitor's own file.

import { AUTHOR } from '../author.ts'
import { first, guessFor, levers, leverSummary, waiting } from '../answer/causes.ts'
import { kindsOf } from '../answer/causes.ts'
import { linePicture, shown } from '../answer/kit.ts'
import { askMost, askWhy, asks } from '../answer/questions.ts'
import type { Answer, Ctx, Label } from '../answer/types.ts'
import { valueName } from '../answer/words.ts'
import { rate, groups, share, shareBy, span } from '../engine/measure.ts'
import { select, type Filter } from '../engine/select.ts'
import { whatIf } from '../engine/whatif.ts'
import { drivers, outliers, standing } from '../engine/why.ts'
import { mapScene, wordScene, type Block } from '../stage/pictures.ts'
import { format, oneIn, type Lang } from '../text/format.ts'
import { r, type Rich } from '../text/rich.ts'

export const SCENES = ['line', 'where', 'why', 'fix', 'author'] as const
export type SceneId = (typeof SCENES)[number]

export interface Scene extends Answer {
  id: SceneId
  /** The question the app asks itself before this scene. */
  question?: string
  /** Wide pictures stand under the text, tall texts stand beside the picture. */
  layout: 'wide' | 'split'
}

export const TABS: Record<SceneId, [string, string]> = {
  line: ['What happens', 'Was passiert'],
  where: ['Where', 'Wo'],
  why: ['Why', 'Warum'],
  fix: ['What to do', 'Was tun'],
  author: ['Who made this', 'Wer das gemacht hat'],
}

/** Totals of the public data for the very first paint, before any data has arrived. */
export const FIRST = { items: 251_646, problems: 51_696 }

const TH = ['', '', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte']

/** The two sentences everything else follows from: the plan, and what became of it. */
export function opening(lang: Lang, n: number, problems: number, file?: string, checked = true): { plan: string; reality: string; key: string } {
  const f = format[lang]
  const k = oneIn(problems / n)
  if (lang === 'de')
    return {
      plan: 'Auf dem Papier läuft jeder Einkauf in gerader Linie.',
      reality: !checked
        ? 'Ob das hier stimmt, zeigt diese Datei nicht.'
        : !problems
        ? 'Und hier läuft es wirklich so.'
        : k && k <= 10
          ? `In Wirklichkeit tanzt jeder ${TH[k]} aus der Reihe.`
          : `In Wirklichkeit tanzen ${f.pct(problems / n, 0)} aus der Reihe.`,
      key: file
        ? `Jeder Punkt ist eine von ${f.int(n)} Bestellpositionen aus ${file}.${problems ? ' Die Farbe zeigt, warum sie ausschert.' : ''}`
        : `Jeder Punkt ist eine von ${f.int(n)} Bestellpositionen eines Farbenherstellers. Die Farbe zeigt, warum sie ausschert.`,
    }
  return {
    plan: 'On paper, every purchase runs in a straight line.',
    reality: !checked ? 'Whether that is true here, this file does not show.' : !problems ? 'And here it really does.' : k && k <= 12 ? `In reality, one in ${f.word(k)} steps out of line.` : `In reality, ${f.pct(problems / n, 0)} step out of line.`,
    key: file
      ? `Each dot is one of ${f.int(n)} ordered items in ${file}.${problems ? ' The colour shows why it left the line.' : ''}`
      : `Each dot is one of ${f.int(n)} items that a paint company ordered. The colour shows why it left the line.`,
  }
}

function line(c: Ctx): Scene {
  const { items, lang } = c
  const o = opening(lang, items.n, share(items, 'problem').hit, items.source === 'file' ? items.title : undefined, items.checks.length > 0)
  return { id: 'line', layout: 'wide', headline: [`${o.plan}\n${o.reality}`], body: [[o.key]], picture: linePicture(c), next: [] }
}

/** A map of the company; the block where most goes wrong stands out by its colour. */
function where(c: Ctx): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const usual = rate(share(items, 'problem'))
  const areas = groups(items, 'area')
  const by = areas.names.length > 2 ? ('area' as const) : ('vendor' as const)
  const g = by === 'area' ? areas : groups(items, 'vendor')
  if (g.names.length < 3) return null
  const worst = outliers(items, 'problem', g, undefined, usual).filter((x) => x.base >= Math.min(200, items.n / 50))[0]
  if (!worst || rate(worst) < 1.15 * usual) return null
  const name = valueName(by, worst.name, lang)
  const here: Filter = [{ by, is: [worst.name] }]
  const s = standing(items, 'problem', here)
  const rest: Filter = [{ by, is: [worst.name], not: true }]
  const sizes = shareBy(items, 'problem', g).filter((x) => x.base).sort((a, b) => b.base - a.base)
  const vendors = items.dims.vendor
  const count = new Map<number, Map<number, number>>()
  for (let i = 0; i < items.n; i++) {
    const m = count.get(g.of[i]) ?? count.set(g.of[i], new Map()).get(g.of[i])!
    m.set(vendors.of[i], (m.get(vendors.of[i]) ?? 0) + 1)
  }
  const blocks: Block[] = sizes.map((x) => ({
    id: String(x.key),
    tiles: [...count.get(x.key)!].map(([key, n]) => ({ key, n })).sort((a, b) => b.n - a.n),
  }))
  const labels: Record<string, Label> = {}
  for (const x of sizes) {
    const n = shown(c, 'problem', 'share', [{ by, is: [x.name] }], rate(x))
    labels[x.key] = {
      ...(x.key === worst.key ? { big: true, text: [n], small: [valueName(by, x.name, lang)] } : { text: [valueName(by, x.name, lang), ' ', n] }),
      ask: by === 'area' && x.name ? (de ? `Wie läuft es in ${x.name}?` : `How is ${x.name} doing?`) : undefined,
    }
  }
  const biggest = sizes[0]
  const body: Rich[] = [
    de
      ? r`Dort scheren ${shown(c, 'problem', 'share', here, rate(s.inside))} der Positionen aus, überall sonst zusammen ${shown(c, 'problem', 'share', rest, rate(s.outside))}.${biggest.key !== worst.key && biggest.hit > worst.hit ? r` ${valueName(by, biggest.name, lang)} hat zwar mehr Fälle, bestellt aber auch am meisten: Dort sind es nur ${shown(c, 'problem', 'share', [{ by, is: [biggest.name] }], rate(biggest))}.` : ''}`
      : r`There, ${shown(c, 'problem', 'share', here, rate(s.inside))} of the items step out of line, everywhere else together ${shown(c, 'problem', 'share', rest, rate(s.outside))}.${biggest.key !== worst.key && biggest.hit > worst.hit ? r` ${valueName(by, biggest.name, lang)} has more cases, but only because it orders the most: its rate is just ${shown(c, 'problem', 'share', [{ by, is: [biggest.name] }], rate(biggest))}.` : ''}`,
    by === 'area'
      ? [de ? 'Jeder Block ist eine Warengruppe, jede Kachel darin ein Lieferant.' : 'Every block is a spend area, every tile in it a vendor.']
      : [de ? 'Jeder Block ist ein Lieferant.' : 'Every block is a vendor.'],
  ]
  return {
    id: 'where',
    layout: 'wide',
    question: de ? 'Wo läuft es schief?' : 'Where does it go wrong?',
    headline: [de ? `Der Ärger hat eine Adresse: ${name}.` : `The trouble has an address: ${name}.`],
    body,
    picture: {
      build: (room) => mapScene(items, room, g.of, vendors.of, blocks, String(worst.key)),
      labels,
      alt: de
        ? `Eine Karte des ganzen Unternehmens: ${f.int(sizes.length)} Blöcke, je größer, desto mehr Positionen. In ${name} ist fast die Hälfte farbig.`
        : `A map of the whole company: ${f.int(sizes.length)} blocks, the bigger the more items. In ${name} almost half of it is coloured.`,
    },
    table: { head: [de ? 'Warengruppe' : 'Spend area', de ? 'Positionen' : 'Items', de ? 'Mit Problem' : 'With a problem'], rows: sizes.map((x) => [[valueName(by, x.name, lang)], [f.int(x.base)], [f.pct(rate(x))]]) },
    next: [askWhy('problem', here, lang), askMost('problem', 'vendor', lang)],
  }
}

function why(c: Ctx): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const w = waiting(c)
  const question = de ? 'Warum müssen so viele Bestellungen korrigiert werden?' : 'Why do so many orders have to be corrected?'
  if (!w) {
    // Without the pattern, or without goods receipts: say what is changed most often.
    if (!share(items, 'changed').hit || !items.paths) return null
    const kinds = kindsOf(c, []).slice(0, 3)
    if (!kinds.length) return null
    return {
      id: 'why',
      layout: 'split',
      question,
      headline: de ? r`${shown(c, 'changed', 'share')} der Positionen mussten nachgearbeitet werden.` : r`${shown(c, 'changed', 'share')} of the items had to be reworked.`,
      body: [de ? r`Am häufigsten: ${f.list(kinds.map((k) => `${k.name} (${f.int(k.n)})`))}.` : r`Most often: ${f.list(kinds.map((k) => `${k.name} (${f.int(k.n)})`))}.`],
      guess: guessFor('changed', c),
      picture: linePicture(c, { only: 'changed' }),
      next: [askMost('changed', 'vendor', lang)],
    }
  }
  const body = [...w.body]
  // The vendors behind the worst spend area are the same pattern in one place.
  const usual = rate(share(items, 'changed'))
  const area = outliers(items, 'changed', groups(items, 'area'), undefined, usual).filter((x) => x.base >= 200)[0]
  const at: Filter = area && area.extra > 0 ? [{ by: 'area', is: [area.name] }] : []
  const d = at.length ? drivers(items, 'changed', 'vendor', at, undefined, 8) : null
  if (d?.few.length && items.times) {
    const these: Filter = [...at, { by: 'vendor', is: d.few.map((x) => x.name) }]
    const mine = span(items, 'order_goods', select(items, these)).median
    const others = span(items, 'order_goods', select(items, [{ by: 'vendor', is: d.few.map((x) => x.name), not: true }])).median
    if (mine > 1.5 * others) {
      const n = f.word(d.few.length)
      body.push(
        de
          ? r`Genau so ist es in ${area.name}: ${n[0].toUpperCase() + n.slice(1)} Lieferanten brauchen dort ${shown(c, 'order_goods', 'median', these, mine)} statt ${shown(c, 'order_goods', 'median', [{ by: 'vendor', is: d.few.map((x) => x.name), not: true }], others)}, und ${shown(c, 'changed', 'share', these)} ihrer Positionen mussten korrigiert werden.`
          : r`That is what happens in ${area.name}: ${n} vendors there need ${shown(c, 'order_goods', 'median', these, mine)} instead of ${shown(c, 'order_goods', 'median', [{ by: 'vendor', is: d.few.map((x) => x.name), not: true }], others)}, and ${shown(c, 'changed', 'share', these)} of their items had to be corrected.`,
      )
    }
  }
  return { ...w, id: 'why', layout: 'wide', question, body, next: [...w.next, ...(at.length ? [askWhy('changed', at, lang)] : [])] }
}

function fix(c: Ctx): Scene | null {
  const fixes = levers(c.items)
  if (!fixes.length) return null
  const { lang, f, items } = c
  const de = lang === 'de'
  const o = whatIf(items, fixes)
  const a = first(c)
  const who = leverSummary(c, fixes)
  return {
    ...a,
    id: 'fix',
    layout: 'split',
    question: de ? 'Was sollten wir zuerst angehen?' : 'What should we fix first?',
    headline: de
      ? r`${who[0].toUpperCase() + who.slice(1)} bringen ${f.int(o.back)} Positionen zurück in die Reihe.`
      : r`${who[0].toUpperCase() + who.slice(1)} would bring ${f.int(o.back)} items back in line.`,
    body: [],
  }
}

/** The last scene: the crowd writes the name of the person who made this. */
function author(c: Ctx): Scene {
  const { items, sketch, lang } = c
  const de = lang === 'de'
  return {
    id: 'author',
    layout: 'wide',
    question: de ? 'Wer hat das gebaut?' : 'Who built this?',
    headline: [de ? 'Von den Rohdaten bis zur App: gebaut von einer Person.' : 'From the raw data to this app: built by one person.'],
    body: [],
    extra: 'author',
    picture: {
      build: (room) => wordScene(items, sketch, room, letters(room.phone ? ['Pho Duc', 'Gia Bao'] : [AUTHOR.name])),
      labels: {},
      alt: AUTHOR.name,
    },
    next: asks(lang, 'how_made', 'own'),
  }
}

/** Draws words once and keeps which points are inside a letter. */
function letters(lines: string[]) {
  const size = 240
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d', { willReadFrequently: true })!
  const font = `800 ${size}px ${getComputedStyle(document.body).fontFamily}`
  g.font = font
  g.letterSpacing = '-6px'
  const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)))
  const h = Math.ceil(lines.length * size * 0.98)
  canvas.width = w
  canvas.height = h
  g.font = font
  g.letterSpacing = '-6px'
  g.textBaseline = 'alphabetic'
  lines.forEach((l, k) => g.fillText(l, 0, size * (0.76 + k * 0.98)))
  const { data } = g.getImageData(0, 0, w, h)
  return { w, h, inside: (x: number, y: number) => data[4 * (Math.floor(y) * w + Math.floor(x)) + 3] > 127 }
}

const MAKE: Record<SceneId, (c: Ctx) => Scene | null> = { line, where, why, fix, author }

/** One scene, or null when the data does not support it. */
export const scene = (id: SceneId, c: Ctx): Scene | null => MAKE[id](c)
