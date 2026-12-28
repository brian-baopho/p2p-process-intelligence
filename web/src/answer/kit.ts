// Small tools shared by all answers: numbers that carry their query, comparisons in words, and
// the standard pictures.

import { ANY_CHECK, BIT, CHECKS, NEVER, type Check, type CompanyFacts, type Items, type Sketch } from '../data/items.ts'
import { INK } from '../crowd/formation.ts'
import { property, rate, share, type Groups, type ShareId } from '../engine/measure.ts'
import { isShare, run, type Measure, type Query, type Stat } from '../engine/query.ts'
import { select, type Condition, type Filter } from '../engine/select.ts'
import type { Outcome } from '../engine/whatif.ts'
import { barsScene, fieldScene, lineScene, oneInk, type Bar } from '../stage/pictures.ts'
import { format, type Lang } from '../text/format.ts'
import { num, r, type Num, type Rich } from '../text/rich.ts'
import type { Ctx, Label, PictureSpec } from './types.ts'
import { happened, inScope, itemsPhrase } from './phrases.ts'
import { cap, measureWords, say } from './words.ts'

export const context = (items: Items, sketch: Sketch, facts: CompanyFacts | undefined, lang: Lang): Ctx => ({ items, sketch, facts, lang, f: format[lang] })

/** A number together with the query behind it. */
export function shown(c: Ctx, measure: Measure, stat: Stat, where: Filter = [], value?: number): Num {
  const q: Query = { measure, stat, where: where.length ? where : undefined }
  const v = value ?? run(c.items, q)
  const text = stat === 'share' || stat === 'value' ? c.f.pct(v) : stat === 'count' || stat === 'base' ? c.f.int(v) : c.f.days(v)
  return num(text, q)
}

/** "a, b and c", for texts that carry numbers. */
export const joinRich = (parts: Rich[], c: Ctx, last = c.lang === 'de' ? ' und ' : ' and '): Rich => parts.flatMap((x, k) => [...(k ? [k === parts.length - 1 ? last : ', '] : []), ...x])

/** German says "von 79 Tagen" and "nach 51 Tagen": some words ask for the dative. */
export const tagen = (days: string) => days.replace(/Tage$/, 'Tagen')
export const dative = (x: Num): Num => ({ ...x, text: tagen(x.text) })

export const maskOf = (c: Ctx, where: Filter) => (where.length ? select(c.items, where) : undefined)

/** How a rate compares with another one, in words that fit after "that is". */
export function verdict(value: number, usual: number, lang: Ctx['lang']): string {
  const k = usual ? value / usual : 1
  const de = lang === 'de'
  if (k > 1.6) return de ? 'deutlich über' : 'far above'
  if (k > 1.04) return de ? 'über' : 'above'
  if (k >= 0.96) return de ? 'praktisch gleich' : 'about the same as'
  if (k >= 0.62) return de ? 'unter' : 'below'
  return de ? 'deutlich unter' : 'far below'
}

/** "In Packaging 15.8% of the items had to be reworked", as a sentence without its full stop. */
export function shareInside(c: Ctx, m: ShareId, where: Filter): Rich {
  const here = inScope(where, c.lang)
  const part = shown(c, m, 'share', where)
  if (c.lang !== 'de') return happened(m, r`${part} of ${itemsPhrase(where, 'en')}`, 'en')
  // "Bei Dienstleistungspositionen … der Positionen" would say the same thing twice.
  return /positionen/i.test(here) ? happened(m, r`${part} der ${itemsPhrase(where, 'de', { dative: true })}`, 'de') : happened(m, r`${part} der Positionen`, 'de', { lead: cap(here) })
}

export const isVendor = (c: Condition): c is Extract<Condition, { by: unknown }> => 'by' in c && c.by === 'vendor'

/** The ink of a measure: the colour of its check, or strong ink for everything else. */
export function inkOf(m: Measure): number {
  if (m in BIT) return BIT[m as Check]
  if (m.startsWith('rule:')) return BIT.duties
  if (m.startsWith('step:')) return BIT.changed
  if (m.startsWith('all:')) return m.slice(4).split('+').reduce((x, k) => x | BIT[k as Check], 0)
  return INK.strong
}

/** Colour per item: the reason it left the line, or the ink of the measure for the others. */
export function paint(items: Items, m: Measure): (i: number) => number {
  if (m === 'problem') return (i) => oneInk(items.bits[i], i) || INK.strong
  if (m.startsWith('all:')) return (i) => oneInk(items.bits[i] & inkOf(m), i)
  const ink = inkOf(m)
  return () => ink
}

const CHECK_LABEL: Record<Check, [string, string]> = {
  changed: ['corrected after ordering', 'nachträglich korrigiert'],
  duties: ['one person, two jobs', 'eine Person, zwei Aufgaben'],
  early: ['invoiced before the order', 'Rechnung vor der Bestellung'],
  prepaid: ['paid before delivery', 'vor der Lieferung bezahlt'],
}
export const checkLabel = (k: Check, c: Ctx) => say(CHECK_LABEL[k], c.lang)

const CHECK_SHORT: Record<Check, [string, string]> = {
  changed: ['corrected', 'korrigiert'],
  duties: ['one person, two jobs', 'eine Person, zwei Aufgaben'],
  early: ['invoiced too early', 'Rechnung zu früh'],
  prepaid: ['paid too early', 'zu früh bezahlt'],
}

/** Every item in the colour of its problem, for pictures of all kinds of items. */
export const byProblem = (items: Items) => (i: number) => oneInk(items.bits[i], i)

/** Names the colours of a picture that shows `inside`; a colour nobody would find is left out. */
export function legendOf(c: Ctx, inside: (i: number) => boolean): PictureSpec['legend'] {
  const ink = byProblem(c.items)
  const count = new Uint32Array(ANY_CHECK + 1)
  let all = 0
  for (let i = 0; i < c.items.n; i++) if (inside(i)) count[(all++, ink(i))]++
  const coloured = all - count[0]
  if (!coloured) return undefined
  // In a small field every single dot can be seen, so every colour needs its name.
  const enough = all < 5000 ? 0 : Math.min(all / 200, coloured / 40)
  return [
    ...CHECKS.filter((k) => count[BIT[k]] > enough).map((k) => ({
      ink: BIT[k],
      text: say(CHECK_SHORT[k], c.lang),
      tiny: k === 'duties' ? (c.lang === 'de' ? 'eine Person' : 'one person') : undefined,
    })),
    ...(count[0] ? [{ ink: INK.calm, text: c.lang === 'de' ? 'kein Problem' : 'no problem' }] : []),
  ].sort((a, b) => (a.ink === INK.calm ? 1 : b.ink === INK.calm ? -1 : count[b.ink] - count[a.ink]))
}

const CHECK_QUESTION: Record<Check, [string, string]> = {
  changed: ['Why do so many orders have to be corrected?', 'Warum müssen so viele Bestellungen korrigiert werden?'],
  duties: ['Where does one person do two jobs?', 'Wo erledigt eine Person zwei Aufgaben?'],
  early: ['Why do invoices arrive before the order?', 'Warum kommen Rechnungen vor der Bestellung?'],
  prepaid: ['Who gets paid before the goods arrive?', 'Wer wird vor dem Wareneingang bezahlt?'],
}
export const checkQuestion = (k: Check, c: Ctx) => say(CHECK_QUESTION[k], c.lang)

const STEP_LABEL: Record<string, [string, string]> = {
  order: ['Order', 'Bestellung'],
  goods: ['Goods', 'Ware'],
  invoice: ['Invoice', 'Rechnung'],
  payment: ['Payment', 'Zahlung'],
}

/** The whole company walking the line; `after` comes from a "what if". */
export function linePicture(c: Ctx, o: { out?: boolean; after?: Outcome; only?: Check } = {}): PictureSpec {
  const { items, sketch, f } = c
  const de = c.lang === 'de'
  const labels: Record<string, Label> = {}
  for (const [id, words] of Object.entries(STEP_LABEL)) labels[id] = { text: [say(words, c.lang)], stop: true }
  // A file may leave out a step, for example the payments; the line then says so.
  if (items.source === 'file' && items.times) {
    const { goods, bill, booked, paid } = items.times
    for (const [id, times] of [['goods', [goods]], ['invoice', [bill, booked]], ['payment', [paid]]] as const)
      if (!times.some((t) => t.some((x) => x !== NEVER))) Object.assign(labels[id], { gone: true, small: [de ? 'nicht in der Datei' : 'not in the file'] })
  }
  const count = (bits: Uint16Array, mask: number) => {
    let n = 0
    for (let i = 0; i < items.n; i++) if (bits[i] & mask) n++
    return n
  }
  const bits = o.after?.items.bits ?? items.bits
  const back = o.after?.back ?? 0
  const left = items.checks.map((k) => [k, count(bits, BIT[k])] as const)
  if (o.out !== false) {
    for (const [k, n] of left) {
      const before = o.after ? count(items.bits, BIT[k]) : n
      if (!before || (o.only && o.only !== k)) continue
      labels[k] = {
        text: [o.after ? num(f.int(n)) : shown(c, k, 'count')],
        was: n < before ? f.int(before) : undefined,
        small: [checkLabel(k, c)],
        ink: BIT[k],
        ask: o.after ? undefined : checkQuestion(k, c),
      }
    }
    // Most items have no problem at all; that is worth a number as well.
    const fine = items.n - count(items.bits, ANY_CHECK)
    if (items.checks.length && fine && !o.only) labels.fine = { text: [shown(c, 'items', 'count', [{ check: 'any', not: true }], fine)], small: [de ? 'bleiben in der Reihe' : 'stay in line'], ink: INK.calm }
    if (back) labels.back = { text: [num(f.int(back))], small: [de ? 'zurück in der Reihe' : 'back in line'], ink: INK.back }
  }
  const out = f.int(count(bits, ANY_CHECK))
  const reasons = left.filter(([, n]) => n).map(([k, n]) => `${f.int(n)} ${checkLabel(k, c)}`).join(', ')
  return {
    build: (room) => lineScene(items, sketch, room, { out: o.out, bits: o.after?.items.bits, back: o.after?.moved, dim: o.only ? BIT[o.only] : 15 }),
    labels,
    alt: de
      ? `${f.int(items.n)} Punkte laufen auf einer Linie von der Bestellung über Ware und Rechnung zur Zahlung. ${back ? `${f.int(back)} kehren in die Reihe zurück. ` : ''}${out} von ihnen scheren aus: ${reasons}.`
      : `${f.int(items.n)} dots walk along a line from order to goods, invoice and payment. ${back ? `${f.int(back)} come back in line. ` : ''}${out} of them step out: ${reasons}.`,
  }
}

/** A field of items: the ones that count in colour, the others in grey. */
export function fieldPicture(c: Ctx, m: Measure, where: Filter): PictureSpec {
  const { items, f, lang } = c
  const de = lang === 'de'
  const w = measureWords(m)
  const mask = select(items, where)
  const id: ShareId = isShare(m) ? m : 'problem'
  const { base, hit } = property(items, id)
  const inside = new Uint8Array(items.n)
  let b = 0
  let h = 0
  for (let i = 0; i < items.n; i++) {
    if (!mask[i] || !base[i]) continue
    inside[i] = hit[i] ? 2 : 1
    b++
    h += hit[i]
  }
  const ink = paint(items, m)
  const labels: Record<string, Label> = {
    hit: { text: [num(f.int(h), { measure: m, stat: 'count', where })], small: [say(w.cases, lang)], ink: inkOf(m) === INK.strong ? undefined : inkOf(m) },
    rest: { text: [f.int(b - h)], small: [de ? 'alle anderen' : 'all others'] },
  }
  return {
    build: (room) => fieldScene(items, room, inside, ink),
    labels,
    legend: m === 'problem' ? legendOf(c, (i) => inside[i] === 2) : undefined,
    alt: de ? `Ein Feld aus ${f.int(b)} Punkten, ${f.int(h)} davon farbig: ${say(w.cases, lang)}.` : `A field of ${f.int(b)} dots, ${f.int(h)} of them in colour: ${say(w.cases, lang)}.`,
  }
}

export interface Row {
  id: string
  /** What stands next to the bar. */
  name: string
  value: number
  text: Rich
  small?: Rich
  ask?: string
  /** Name and value for narrow screens. */
  tiny?: string
  tinyText?: string
}

/** Bars built from the items they count. */
export function barsPicture(c: Ctx, rows: Row[], groupOf: (i: number) => number, ink: 'problem' | ((i: number) => number), o: { upright?: boolean; alt?: string; axis?: string; over?: { from: number; to: number; text: string }; tint?: number; legend?(i: number): boolean; /** At least so many bars; the others only where there is room for them. */ least?: number } = {}): PictureSpec {
  /** Every bar needs so much height to be easy to tell apart. */
  const fit = (h: number, phone: boolean) => (!o.least || o.least >= rows.length ? rows.length : phone ? o.least : Math.max(o.least, Math.min(rows.length, Math.floor(h / 62))))
  const top = Math.max(1e-9, ...rows.map((x) => x.value))
  const bars: Bar[] = rows.map((x) => ({ id: x.id, length: x.value / top }))
  const labels: Record<string, Label> = {}
  for (const x of rows) {
    labels[x.id] = { text: [x.name], ask: x.ask, tiny: x.tiny ? [x.tiny] : undefined }
    labels[`${x.id}:value`] = { text: x.text, small: x.small, tiny: x.tinyText ? [x.tinyText] : undefined }
  }
  if (o.axis) labels.axis = { text: [], small: [o.axis] }
  if (o.over) labels.over = { text: [], small: [o.over.text] }
  // Long names take two or three lines on a phone.
  const longest = o.upright ? 0 : Math.max(0, ...rows.map((x) => x.name.length))
  const deep = longest > 42 ? 2 : longest > 25 ? 1 : 0
  return {
    build: (room) => {
      const k = fit(room.h, room.phone)
      const at = k < rows.length ? (i: number) => (groupOf(i) < k ? groupOf(i) : -1) : groupOf
      return barsScene(c.items, room, bars.slice(0, k), at, ink === 'problem' ? byProblem(c.items) : ink, { upright: o.upright, axis: !!o.axis, over: o.over && [o.over.from, o.over.to], tint: o.tint, deep })
    },
    labels,
    needs: o.upright ? undefined : (_, phone) => fit(0, phone) * (phone ? [46, 64, 84][deep] : 46),
    legend: o.legend ? legendOf(c, o.legend) : ink === 'problem' ? legendOf(c, (i) => groupOf(i) >= 0) : undefined,
    alt: o.alt ?? rows.map((x) => `${x.name}: ${x.text.map((t) => (typeof t === 'string' ? t : t.text)).join('')}`).join('; '),
  }
}

/** Number of the bar each item stands in, for bars that are some groups of a grouping. */
export function slots(g: Groups, keys: number[], keep: (i: number) => boolean): (i: number) => number {
  const slot = new Int16Array(g.names.length).fill(-1)
  keys.forEach((k, s) => (slot[k] = s))
  return (i) => (keep(i) ? (slot[g.of[i]] ?? -1) : -1)
}

/** "2,404 of 235,885 items": the count behind a share, both parts traceable. */
export function countOf(c: Ctx, m: Measure, where: Filter): Rich {
  const of = c.lang === 'de' ? 'von' : 'of'
  return r`${shown(c, m, 'count', where)} ${of} ${shown(c, m, 'base', where)}`
}

export const rateOf = (c: Ctx, m: ShareId, where: Filter = []) => rate(share(c.items, m, maskOf(c, where)))

export const isCheck = (m: Measure): m is Check => (CHECKS as readonly string[]).includes(m)
