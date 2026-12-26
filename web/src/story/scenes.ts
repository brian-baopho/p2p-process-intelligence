// The story the app tells on its own: what happens, where, why, what to do, and who made this.
// Every scene answers the question that follows from the one before. The numbers come from the
// same functions as all other answers, so the story also works with a visitor's own file.

import { AUTHOR } from '../author.ts'
import { first, guessFor, kindsOf, levers, planLine, waiting, whileOpen } from '../answer/causes.ts'
import { legendOf, linePicture, shown } from '../answer/kit.ts'
import { askAverage, askMost, askWhy, asks } from '../answer/questions.ts'
import type { Ctx, Label } from '../answer/types.ts'
import { ANY_CHECK } from '../data/items.ts'
import { valueName } from '../answer/words.ts'
import { rate, groups, share, shareBy, span } from '../engine/measure.ts'
import { select, type Filter } from '../engine/select.ts'
import { whatIf } from '../engine/whatif.ts'
import { drivers, outliers, standing } from '../engine/why.ts'
import { towersScene, wordScene, type Tower } from '../stage/pictures.ts'
import { r, type Rich } from '../text/rich.ts'
import { line, type Scene, type SceneId } from './opening.ts'

/** The spend areas as a skyline; the one where most goes wrong stands above the others. */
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
  // The big ones have a tower each, the worst first; the small ones share the last one, or nobody
  // could read their names.
  const big = sizes.filter((x, k) => x.key === worst.key || (k < 7 && x.base > items.n / 25))
  const own = [...(sizes.length - big.length > 1 ? big : sizes)].sort((a, b) => rate(b) - rate(a))
  const small = sizes.filter((x) => !own.includes(x))
  const towers: Tower[] = own.map((x) => ({ id: String(x.key), keys: [x.key], long: valueName(by, x.name, lang).length }))
  const labels: Record<string, Label> = {}
  for (const x of own) {
    const n = shown(c, 'problem', 'share', [{ by, is: [x.name] }], rate(x))
    const title = valueName(by, x.name, lang)
    const ask = by === 'area' && x.name ? (de ? `Wie läuft es in ${x.name}?` : `How is ${x.name} doing?`) : undefined
    if (x.key === worst.key) labels[x.key] = { big: true, text: [n], small: [title], ask }
    else {
      labels[x.key] = { text: [title], ask }
      labels[`${x.key}:value`] = { text: [n] }
    }
  }
  if (small.length) {
    const names = small.map((x) => x.name)
    const title = de ? `${f.int(small.length)} weitere` : `${f.int(small.length)} others`
    towers.push({ id: 'small', keys: small.map((x) => x.key), long: title.length })
    labels.small = { text: [title], ask: by === 'area' ? askAverage('problem', lang) : undefined }
    labels['small:value'] = { text: [shown(c, 'problem', 'share', [{ by, is: names }])] }
  }
  const biggest = sizes[0]
  const more = biggest.key !== worst.key && biggest.hit > worst.hit
  const most = valueName(by, biggest.name, lang)
  const body: Rich[] = [
    de
      ? r`Dort geht bei ${shown(c, 'problem', 'share', here, rate(s.inside))} der Positionen etwas schief, überall sonst zusammen bei ${shown(c, 'problem', 'share', rest, rate(s.outside))}.${more ? ` ${most} hat zwar mehr Fälle, bestellt aber auch am meisten.` : ''}`
      : r`Something goes wrong with ${shown(c, 'problem', 'share', here, rate(s.inside))} of the items there, and with ${shown(c, 'problem', 'share', rest, rate(s.outside))} everywhere else.${more ? ` ${most} has more cases, but only because it orders the most.` : ''}`,
  ]
  return {
    id: 'where',
    layout: 'wide',
    reads: { steps: [{ kind: 'rank', by, measure: 'problem', stat: 'share', where: [] }], winner: { by, name: worst.name } },
    question: de ? 'Wo läuft es schief?' : 'Where does it go wrong?',
    headline: [de ? `Der Ärger hat eine Adresse: ${name}.` : `The trouble has an address: ${name}.`],
    body,
    note: de
      ? [`Jeder Turm ist ${by === 'area' ? 'eine Warengruppe' : 'ein Lieferant'}: je breiter, desto mehr wurde dort bestellt, je höher, desto öfter ging etwas schief.`]
      : [`Every tower is ${by === 'area' ? 'a spend area' : 'a vendor'}: the wider, the more was ordered there; the higher, the more often something went wrong.`],
    picture: {
      build: (room) => towersScene(items, room, g.of, towers, String(worst.key)),
      labels,
      legend: legendOf(c, (i) => (items.bits[i] & ANY_CHECK) > 0),
      alt: de
        ? `${f.int(towers.length)} Türme aus Punkten, so hoch wie der Anteil der Positionen mit Problemen. ${name} überragt alle anderen.`
        : `${f.int(towers.length)} towers made of dots, as high as the share of items with a problem. ${name} stands above all others.`,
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
  const reads: Scene['reads'] = { steps: [{ kind: 'why', measure: 'changed', where: [] }] }
  if (!w) {
    // Without the pattern, or without goods receipts: say what is changed most often.
    if (!share(items, 'changed').hit || !items.paths) return null
    const kinds = kindsOf(c, []).slice(0, 3)
    if (!kinds.length) return null
    return {
      id: 'why',
      layout: 'split',
      reads,
      question,
      headline: de ? r`${shown(c, 'changed', 'share')} der Positionen mussten nachgearbeitet werden.` : r`${shown(c, 'changed', 'share')} of the items had to be reworked.`,
      body: [de ? r`Am häufigsten: ${f.list(kinds.map((k) => `${k.name} (${f.int(k.n)})`))}.` : r`Most often: ${f.list(kinds.map((k) => `${k.name} (${f.int(k.n)})`))}.`],
      guess: guessFor('changed', c),
      picture: linePicture(c, { only: 'changed' }),
      next: [askMost('changed', 'vendor', lang)],
    }
  }
  // The bars already say how much it is in the first week and in the end. Below them stands where
  // it shows: the vendors behind the worst spend area.
  let body = w.body
  const usual = rate(share(items, 'changed'))
  const area = outliers(items, 'changed', groups(items, 'area'), undefined, usual).filter((x) => x.base >= 200)[0]
  const at: Filter = area && area.extra > 0 ? [{ by: 'area', is: [area.name] }] : []
  const d = at.length ? drivers(items, 'changed', 'vendor', at, undefined, 8) : null
  if (d?.few.length && items.times) {
    const these: Filter = [...at, { by: 'vendor', is: d.few.map((x) => x.name) }]
    const rest: Filter = [{ by: 'vendor', is: d.few.map((x) => x.name), not: true }]
    const mine = span(items, 'order_goods', select(items, these)).median
    const others = span(items, 'order_goods', select(items, rest)).median
    if (mine > 1.5 * others) {
      const n = f.word(d.few.length)
      const [days, usually, high] = [shown(c, 'order_goods', 'median', these, mine), shown(c, 'order_goods', 'median', rest, others), shown(c, 'changed', 'share', these)]
      body = [
        ...(items.source === 'company' && items.paths ? [whileOpen(c)] : []),
        de
          ? r`Am deutlichsten zeigt es sich bei ${n} Lieferanten in ${area.name}: Ihre Ware braucht ${days} statt ${usually}, und ${high} der Positionen mussten korrigiert werden.`
          : r`It shows most clearly at ${n} vendors in ${area.name}: their goods take ${days} instead of ${usually}, and ${high} of the items had to be corrected.`,
      ]
    }
  }
  return { ...w, id: 'why', layout: 'wide', reads, question, body, next: [...(at.length ? [askWhy('changed', at, lang)] : []), ...w.next] }
}

function fix(c: Ctx): Scene | null {
  const fixes = levers(c.items)
  if (!fixes.length) return null
  const { lang, f, items } = c
  const de = lang === 'de'
  const a = first(c)
  const [before, after] = planLine(c, fixes, whatIf(items, fixes).back)
  return {
    ...a,
    id: 'fix',
    layout: 'split',
    reads: { steps: [{ kind: 'first' }] },
    question: de ? 'Was sollten wir zuerst angehen?' : 'What should we fix first?',
    headline: [before, f.int(whatIf(items, fixes).back), after],
    live: true,
    body: [],
    note: [
      de
        ? 'Das ist nachgezählt, nicht vorhergesagt. Gezählt werden Positionen, kein Geld: Die Beträge in den Daten sind anonymisiert.'
        : 'This is a recount, not a forecast. It counts items, not money: the amounts in the data are anonymised.',
    ],
    next: asks(lang, 'summary', 'biggest'),
  }
}

/** The last scene: the crowd writes the name of the person who made this. */
function author(c: Ctx): Scene {
  const { items, lang } = c
  const de = lang === 'de'
  return {
    id: 'author',
    layout: 'wide',
    question: de ? 'Wer hat das gebaut?' : 'Who built this?',
    headline: [de ? 'Von den Rohdaten bis zur App: gebaut von einer Person.' : 'From the raw data to this app: built by one person.'],
    body: [],
    extra: 'author',
    picture: {
      build: (room) => wordScene(items, room, letters(room.phone ? ['Pho Duc', 'Gia Bao'] : [AUTHOR.name])),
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
