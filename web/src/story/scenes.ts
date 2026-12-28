// The story the app tells on its own: what happens, where, why, what to do, and who made this.
// Every scene answers the question that follows from the one before. The numbers come from the
// same functions as all other answers, so the story also works with a visitor's own file.

import { AUTHOR } from '../author.ts'
import { first, guessFor, levers, pattern, planLine, waiting, whileOpen } from '../answer/causes.ts'
import { count } from '../answer/counts.ts'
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
import { ofPart, r, type Rich } from '../text/rich.ts'
import { powerbi } from './model.ts'
import { board } from './board.ts'
import { actions, calls } from './doing.ts'
import { line, type Scene } from './opening.ts'
import type { PageId, ViewState } from './pages.ts'
import { matrix, months, vendors } from './places.ts'
import { map, paths, waiting as waits } from './process.ts'
import { blocks, changes, duties } from './reasons.ts'

/** The spend areas as a skyline; the one where most goes wrong stands above the others. */
function where(c: Ctx): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const usual = rate(share(items, 'problem'))
  const areas = groups(items, 'area')
  const by = areas.names.length > 2 ? ('area' as const) : ('vendor' as const)
  const g = by === 'area' ? areas : groups(items, 'vendor')
  if (g.names.length < 3) return null
  if (!usual) return null
  // Clearly above the average, and by more than chance explains.
  const worst = outliers(items, 'problem', g, undefined, usual).find(
    (x) => x.base >= Math.min(200, items.n / 50) && rate(x) >= 1.15 * usual && x.extra > 2 * Math.sqrt(usual * (1 - usual) * x.base),
  )
  const sizes = shareBy(items, 'problem', g).filter((x) => x.base).sort((a, b) => b.base - a.base)
  // The big ones have a tower each, the worst first; the small ones share the last one, or nobody
  // could read their names.
  const big = sizes.filter((x, k) => x.key === worst?.key || (k < 7 && x.base > items.n / 25))
  if (!big.length) return null
  const own = [...(sizes.length - big.length > 1 ? big : sizes)].sort((a, b) => rate(b) - rate(a))
  const small = sizes.filter((x) => !own.includes(x))
  // "vendor 0197" stands below a wide tower, "0197" below a narrow one.
  const code = (name: string) => /^vendorID_(\d+)$/.exec(name)?.[1]
  const towers: Tower[] = own.map((x) => ({ id: String(x.key), keys: [x.key], long: valueName(by, x.name, lang).length, short: code(x.name)?.length }))
  const labels: Record<string, Label> = {}
  for (const x of own) {
    const n = shown(c, 'problem', 'share', [{ by, is: [x.name] }], rate(x))
    const title = valueName(by, x.name, lang)
    const ask = by === 'area' && x.name ? (de ? `Wie läuft es in ${x.name}?` : `How is ${x.name} doing?`) : undefined
    if (x.key === worst?.key) labels[x.key] = { big: true, text: [n], small: [title], ask }
    else {
      const short = code(x.name)
      labels[x.key] = { text: [title], tiny: short ? [short] : undefined, ask }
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
  const low = { hit: small.reduce((a, x) => a + x.hit, 0), base: small.reduce((a, x) => a + x.base, 0) }
  let headline: string
  let text: Rich
  if (worst) {
    const name = valueName(by, worst.name, lang)
    const here: Filter = [{ by, is: [worst.name] }]
    const rest: Filter = [{ by, is: [worst.name], not: true }]
    const s = standing(items, 'problem', here)
    const biggest = sizes[0]
    const more = biggest.key !== worst.key && biggest.hit > worst.hit
    const most = valueName(by, biggest.name, lang)
    // One vendor among many rarely is the whole story; the page of the vendors draws the same line.
    const alone = by === 'area' || worst.extra > Math.max(10, 0.02 * items.n * usual)
    headline = alone ? (de ? `Der Ärger hat eine Adresse: ${name}.` : `The trouble has an address: ${name}.`) : de ? `Am meisten fällt ${name} auf.` : `${name} stands out most.`
    text = de
      ? r`Dort geht bei ${shown(c, 'problem', 'share', here, rate(s.inside))} der Positionen etwas schief, überall sonst zusammen bei ${shown(c, 'problem', 'share', rest, rate(s.outside))}.${more ? ` ${most} hat zwar mehr Fälle, bestellt aber auch am meisten.` : ''}`
      : r`Something goes wrong with ${shown(c, 'problem', 'share', here, rate(s.inside))} of the items there, and with ${shown(c, 'problem', 'share', rest, rate(s.outside))} everywhere else.${more ? ` ${most} has more cases, but only because it orders the most.` : ''}`
  } else if (small.length > 1 && rate(low) >= 1.15 * usual) {
    const many = by === 'area' ? 'Warengruppen' : 'Lieferanten'
    headline = de ? `Der Ärger steckt in den vielen kleinen ${many}.` : `The trouble sits with the many small ${by === 'area' ? 'spend areas' : 'vendors'}.`
    text = de
      ? r`Bei den ${f.int(small.length)} kleineren ${many} zusammen geht bei ${shown(c, 'problem', 'share', [{ by, is: small.map((x) => x.name) }])} der Positionen etwas schief, im ganzen Unternehmen bei ${shown(c, 'problem', 'share')}. ${by === 'area' ? 'Keine einzelne' : 'Kein einzelner'} sticht deutlich heraus.`
      : r`At the ${f.int(small.length)} smaller ${by === 'area' ? 'spend areas' : 'vendors'} together, something goes wrong with ${shown(c, 'problem', 'share', [{ by, is: small.map((x) => x.name) }])} of the items, in the whole company with ${shown(c, 'problem', 'share')}. No single one clearly stands out.`
  } else {
    // Nobody stands out. That is a finding too: the problem is everywhere.
    headline = de ? 'Der Ärger hat hier keine einzelne Adresse.' : 'The trouble has no single address here.'
    text = de
      ? r`${by === 'area' ? 'Keine der größeren Warengruppen' : 'Keiner der größeren Lieferanten'} liegt deutlich über dem Durchschnitt: Bei ${shown(c, 'problem', 'share')} aller Positionen geht etwas schief.`
      : r`None of the larger ${by === 'area' ? 'spend areas' : 'vendors'} is clearly above the average: something goes wrong with ${shown(c, 'problem', 'share')} of all items.`
  }
  return {
    id: 'where',
    layout: 'wide',
    reads: { steps: [{ kind: 'rank', by, measure: 'problem', stat: 'share', where: [] }], winner: worst && { by, name: worst.name } },
    question: de ? 'Wo läuft es schief?' : 'Where does it go wrong?',
    headline: [headline],
    body: [text],
    note: de
      ? [`Jeder Turm ist ${by === 'area' ? 'eine Warengruppe' : 'ein Lieferant'}: je breiter, desto mehr wurde dort bestellt, je höher, desto öfter ging etwas schief.`]
      : [`Every tower is ${by === 'area' ? 'a spend area' : 'a vendor'}: the wider, the more was ordered there; the higher, the more often something went wrong.`],
    picture: {
      build: (room) => towersScene(items, room, g.of, towers, String(worst?.key)),
      labels,
      legend: legendOf(c, (i) => (items.bits[i] & ANY_CHECK) > 0),
      alt: de
        ? `${f.int(towers.length)} Türme aus Punkten, so hoch wie der Anteil der Positionen mit Problemen. ${headline}`
        : `${f.int(towers.length)} towers made of dots, as high as the share of items with a problem. ${headline}`,
    },
    table: { head: [by === 'area' ? (de ? 'Warengruppe' : 'Spend area') : de ? 'Lieferant' : 'Vendor', de ? 'Positionen' : 'Items', de ? 'Mit Problem' : 'With a problem'], rows: sizes.map((x) => [[valueName(by, x.name, lang)], [f.int(x.base)], [f.pct(rate(x))]]) },
    next: [...(worst ? [askWhy('problem', [{ by, is: [worst.name] }], lang)] : []), askMost('problem', 'vendor', lang)],
  }
}

function why(c: Ctx): Scene | null {
  const { items, lang, f } = c
  const de = lang === 'de'
  const w = waiting(c)
  const question = de ? 'Warum müssen so viele Bestellungen korrigiert werden?' : 'Why do so many orders have to be corrected?'
  const reads: Scene['reads'] = { steps: [{ kind: 'why', measure: 'changed', where: [] }] }
  if (!w) {
    // Without the pattern, or without goods receipts: say what happens most often, and that the
    // reason is not in the file. What could be behind it is marked as a guess.
    const [top] = items.checks.map((k) => ({ k, n: share(items, k).hit })).sort((a, b) => b.n - a.n)
    if (!top?.n) return null
    const all = count(c, { kind: 'count', measure: top.k, stat: 'count', where: [] }).headline
    const more = pattern(c, top.k, [])
    return {
      id: 'why',
      layout: 'split',
      reads: { steps: [{ kind: 'why', measure: top.k, where: [] }] },
      question: askWhy(top.k, [], lang),
      headline: [...all, de ? ' Den Grund nennt die Datei nicht.' : ' The file does not say why.'],
      body: more.length || top.k !== 'changed' ? more : [[de ? 'Was genau geändert wurde, zeigt erst ein Ereignisprotokoll mit einer Zeile je Schritt.' : 'What exactly was changed takes an event log with one row per step.']],
      guess: guessFor(top.k, c),
      picture: linePicture(c, { only: top.k }),
      next: [askMost(top.k, 'vendor', lang)],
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
      items.source === 'file'
        ? de
          ? 'Das ist nachgezählt, nicht vorhergesagt. Gezählt werden Positionen, kein Geld: Was eine Änderung kostet, steht nicht in der Datei.'
          : 'This is a recount, not a forecast. It counts items, not money: what a change costs is not in the file.'
        : de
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

const MAKE: Record<PageId, (c: Ctx, view: ViewState) => Scene | null> = {
  line, where, why, fix, author,
  map, paths, waiting: waits, matrix, months, vendors, changes, blocks, duties, calls, actions, board, powerbi,
}

/** One page, or null when the data does not support it. */
export function scene(id: PageId, c: Ctx, view: ViewState): Scene | null {
  const s = MAKE[id](c, view)
  return s && c.lens?.length ? ofPart(s) : s
}
