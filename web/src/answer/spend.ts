// Order value: who holds how much of it, and an ABC analysis of the vendors. The amounts in the data
// are changed by an unknown factor, so the app only ever says shares.

import { groups, rate, share, type GroupId } from '../engine/measure.ts'
import { select, type Filter } from '../engine/select.ts'
import { num, r, type Rich } from '../text/rich.ts'
import { count, type Piece } from './counts.ts'
import { barsPicture, maskOf, shown, type Row } from './kit.ts'
import { inScope, itemsPhrase } from './phrases.ts'
import { ASK, askAbout, asks } from './questions.ts'
import type { Ctx, Step } from './types.ts'
import { cap, GROUP, say, valueName } from './words.ts'

type Spend = Extract<Step, { kind: 'spend' }>

export function spend(c: Ctx, s: Spend): Piece {
  if (s.part !== undefined) return analysis(c, s.part, s)
  return s.by ? ranking(c, s.by, s) : one(c, s)
}

interface Holder {
  key: number
  name: string
  value: number
}
/** The groups by order value, largest first, and the value of all of them together. */
function holders(c: Ctx, by: GroupId, where: Filter): { list: Holder[]; all: number } {
  const { items } = c
  const g = groups(items, by)
  const mask = maskOf(c, where)
  const sum = new Float64Array(g.names.length)
  let all = 0
  for (let i = 0; i < items.n; i++) {
    if (mask && !mask[i]) continue
    all += items.value![i]
    if (g.names[g.of[i]] !== undefined) sum[g.of[i]] += items.value![i]
  }
  const list = g.names.map((name, key) => ({ key, name, value: sum[key] })).filter((x) => x.name && x.value > 0)
  return { list: list.sort((a, b) => b.value - a.value || (a.name < b.name ? -1 : 1)), all }
}

const shares = (c: Ctx): Rich | undefined =>
  c.items.source === 'file' ? undefined : [c.lang === 'de' ? 'Die Beträge in den Daten sind verfremdet. Verlässlich sind nur Anteile.' : 'The amounts in the data are disguised. Only shares can be relied on.']
const filterFor = (by: GroupId, names: string[]): Filter => [by === 'month' ? { ordered: [names[0], names[0]] } : { by: by as 'vendor', is: names }]

/** "Which vendors are the largest by order value?" */
function ranking(c: Ctx, by: GroupId, { top = 1, least, where }: Spend): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const g = groups(items, by)
  const { list, all } = holders(c, by, where)
  if (!list.length) return { headline: [de ? 'Dazu gibt es keine Bestellwerte.' : 'There are no order values for that.'], body: [], next: asks(lang, 'biggest') }
  if (least) list.reverse()
  const label = (x: Holder) => (by === 'month' || by === 'paymonth' ? f.month(x.name) : valueName(by === 'weekday' || by === 'payday' ? 'weekday' : (by as 'vendor'), x.name, lang))
  const named = !['weekday', 'payday', 'paymonth', 'wait', 'path'].includes(by)
  // Inside one area, "the three largest" are measured against that area.
  const within = where.length ? { within: where } : {}
  const share = (names: string[], value: number) => (where.length ? num(f.pct(value / all), { measure: 'items', stat: 'value', where: filterFor(by, names), ...within }) : shown(c, 'items', 'value', filterFor(by, names)))
  const part = (x: Holder): Rich => [named ? share([x.name], x.value) : f.pct(x.value / all)]
  const sum = (xs: Holder[]) => share(xs.map((x) => x.name), xs.reduce((a, x) => a + x.value, 0))
  const few = list.slice(0, top)
  const many = say(GROUP[by].many, lang)
  const here = where.length ? ` ${inScope(where, lang)}` : ''
  const first = list[0]
  const more = list.slice(1, Math.max(5, top))
  const group = top > 1 && by !== 'month' && named && few.length === top
  const rest = more.flatMap((x, k): Rich => [...(k ? [k === more.length - 1 ? (de ? ' und ' : ' and ') : ', '] : []), `${label(x)} (`, ...part(x), ')'])
  const total = where.length ? (de ? 'des Bestellwerts dort' : 'of the order value there') : de ? 'des gesamten Bestellwerts' : 'of the whole order value'
  const headline: Rich = group
    ? de
      ? r`Auf die ${f.word(top)} ${least ? 'kleinsten' : 'größten'} ${many}${here} entfallen ${sum(few)} ${total}.`
      : r`The ${f.word(top)} ${least ? 'smallest' : 'largest'} ${many}${here} hold ${sum(few)} ${total}.`
    : where.some((x) => 'check' in x && !x.not) && !least
      ? de
        ? r`Am meisten Bestellwert steckt in ${label(first)}: ${part(first)} des Werts der ${itemsPhrase(where, lang)}.`
        : r`Most of that order value sits in ${label(first)}: ${part(first)} of the value of ${itemsPhrase(where, lang)}.`
    : de
      ? r`${label(first)} hat${here} den ${least ? 'niedrigsten' : 'höchsten'} Bestellwert: ${part(first)} ${total}.`
      : r`${label(first)} has the ${least ? 'lowest' : 'highest'} order value${here}: ${part(first)} ${total}.`
  const body: Rich[] = group
    ? [de ? r`Vorn liegt ${label(first)} (${part(first)}), dann kommen ${rest}.` : r`${label(first)} comes first (${part(first)}), then ${rest}.`]
    : more.length ? [de ? r`Danach ${more.length === 1 ? 'kommt' : 'kommen'} ${rest}.` : r`Next ${more.length === 1 ? 'comes' : 'come'} ${rest}.`] : []
  // Many small orders and a high value are two different things.
  if (by === 'vendor' && !where.length && !least) {
    const n = new Uint32Array(g.names.length)
    for (let i = 0; i < items.n; i++) n[g.of[i]]++
    const busiest = g.names[n.indexOf(Math.max(...n))]
    if (busiest !== first.name) body.push(de ? r`Die meisten Positionen hat dagegen ${busiest}: ${shown(c, 'items', 'count', [{ by: 'vendor', is: [busiest] }])}.` : r`The most items, however, are from ${busiest}: ${shown(c, 'items', 'count', [{ by: 'vendor', is: [busiest] }])}.`)
  }
  const drawn = list.slice(0, Math.max(5, Math.min(12, top)))
  if (by === 'month') drawn.sort((a, b) => a.key - b.key)
  const slot = new Map(drawn.map((x, k) => [x.key, k]))
  const mask = maskOf(c, where)
  const bars: Row[] = drawn.map((x) => ({ id: `${by}:${x.key}`, name: by === 'month' ? f.monthShort(x.name) : label(x), value: x.value / all, text: part(x), small: [], ask: by === 'vendor' || by === 'area' ? askAbout(x.name, by, lang) : undefined }))
  return {
    headline: headline.map((x, k) => (k === 0 && typeof x === 'string' ? cap(x) : x)),
    body,
    note: shares(c),
    picture: barsPicture(c, bars, (i) => (mask && !mask[i] ? -1 : (slot.get(g.of[i]) ?? -1)), 'problem', { upright: by === 'month' }),
    winner: named ? { by, name: first.name } : undefined,
    next: [say(by === 'vendor' ? ABC : LARGEST, lang), ...asks(lang, 'value')],
  }
}

const LARGEST: [string, string] = ['Which vendors have the highest order value?', 'Welche Lieferanten haben den höchsten Bestellwert?']
const ABC: [string, string] = ['Do an ABC analysis of the vendors', 'Mach eine ABC-Analyse der Lieferanten']
const BETTER: [string, string] = ['Do A vendors cause fewer problems than C vendors?', 'Machen A-Lieferanten weniger Probleme als C-Lieferanten?']

/** How few vendors make up most of the order value, and whether they work better than the small ones. */
function analysis(c: Ctx, part: number, { where, depend }: Spend): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { list, all } = holders(c, 'vendor', where)
  let k = 0
  for (let sum = 0; k < list.length && sum < part * all; k++) sum += list[k].value
  const kinds = items.dims.class!
  const own = maskOf(c, where)
  const size = [0, 0, 0]
  const seen = new Set<number>()
  const { of } = items.dims.vendor
  for (let i = 0; i < items.n; i++) {
    if ((own && !own[i]) || seen.has(of[i])) continue
    seen.add(of[i])
    size[kinds.of[i]]++
  }
  const at = (x: string): Filter => [...where, { by: 'class', is: [x] }]
  const [a, b, d] = kinds.names.map((x) => shown(c, 'problem', 'share', at(x)))
  const here = where.length ? ` ${inScope(where, lang)}` : ''
  const often = kinds.names.map((x) => rate(share(items, 'problem', select(items, at(x)))))
  const better = often[0] < often[2] * 0.97 ? 'less' : often[0] > often[2] * 1.03 ? 'more' : 'same'
  const usual = part === 0.8 && !where.length
  const largest = list[0] && shown(c, 'items', 'value', [...where, { by: 'vendor', is: [list[0].name] }])
  const few = de
    ? r`${f.int(k)} von ${f.int(seen.size)} Lieferanten${here} stehen für ${f.pct(part, 0)} des Bestellwerts.`
    : r`${f.int(k)} of ${f.int(seen.size)} vendors${here} make up ${f.pct(part, 0)} of the order value.`
  // Nobody can replace a vendor that brings a third of everything from one day to the next.
  const top = list[0] ? list[0].value / all : 0
  const headline: Rich = !depend || !largest
    ? few
    : top > 0.3
      ? de ? r`Ja: ${list[0].name} allein steht für ${largest} des Bestellwerts.` : r`Yes: ${list[0].name} alone makes up ${largest} of the order value.`
      : top > 0.1
        ? de ? r`Ein Stück weit: Der größte Lieferant, ${list[0].name}, steht für ${largest} des Bestellwerts.` : r`To some degree: the largest vendor, ${list[0].name}, makes up ${largest} of the order value.`
        : de ? r`Nicht von einzelnen: Selbst der größte Lieferant steht nur für ${largest} des Bestellwerts.` : r`Not on single ones: even the largest vendor makes up only ${largest} of the order value.`
  const classes = de
    ? usual
      ? r`Das sind die A-Lieferanten. ${f.int(size[1])} B-Lieferanten bringen die nächsten 15 %, ${f.int(size[2])} C-Lieferanten die letzten 5 %.`
      : r`Eine ABC-Analyse${where.length ? ' über das ganze Unternehmen' : ''} teilt sie in ${f.int(size[0])} A-, ${f.int(size[1])} B- und ${f.int(size[2])} C-Lieferanten: Auf A entfallen 80 % des Bestellwerts, auf B die nächsten 15 %.`
    : usual
      ? r`These are the A vendors. ${f.int(size[1])} B vendors bring the next 15%, ${f.int(size[2])} C vendors the last 5%.`
      : r`An ABC analysis${where.length ? ' of the whole company' : ''} sorts all vendors into ${f.int(size[0])} A, ${f.int(size[1])} B and ${f.int(size[2])} C vendors: A holds 80% of the order value, B the next 15%.`
  const quality = de
    ? r`${better === 'same' ? 'Mit der Größe hat die Fehlerquote wenig zu tun' : better === 'more' ? 'Bei den großen geht öfter etwas schief' : 'Bei den großen geht seltener etwas schief'}: ${a} der Positionen von A-Lieferanten haben ein Problem, ${b} bei B und ${d} bei C.`
    : r`${better === 'same' ? 'Size has little to do with the rate of problems' : better === 'more' ? 'Problems are more common with the large ones' : 'Problems are rarer with the large ones'}: ${a} of the items from A vendors have one, ${b} from B and ${d} from C.`
  const ten = list.slice(0, 10).map((x) => x.name)
  return {
    headline,
    body: [
      ...(depend && largest ? [few] : []),
      classes,
      quality,
      ...(list.length > 10 ? [de ? r`Der größte ist ${list[0].name} mit ${largest}, die zehn größten kommen zusammen auf ${shown(c, 'items', 'value', [...where, { by: 'vendor', is: ten }])}.` : r`The largest is ${list[0].name} with ${largest}; the ten largest hold ${shown(c, 'items', 'value', [...where, { by: 'vendor', is: ten }])} together.`] : []),
    ],
    note: shares(c),
    picture: barsPicture(
      c,
      kinds.names.map((x, j): Row => ({ id: `class:${x}`, name: valueName('class', x, lang), value: often[j], text: [[a, b, d][j]], small: [de ? `${f.int(size[j])} Lieferanten` : `${f.int(size[j])} vendors`] })),
      (i) => (own && !own[i] ? -1 : kinds.of[i]),
      'problem',
    ),
    winner: list[0] && { by: 'vendor', name: list[0].name },
    next: [say(LARGEST, lang), say(BETTER, lang), say(ASK.who, lang)],
  }
}

const SIZE: Record<string, [string, string]> = {
  A: ['one of the large ones that bring the first 80% of the order value together', 'einer der großen, auf die zusammen die ersten 80 % des Bestellwerts entfallen'],
  B: ['one of the medium ones, between 80% and 95% of the order value', 'einer der mittleren, zwischen 80 % und 95 % des Bestellwerts'],
  C: ['one of the many small ones that bring the last 5% of the order value together', 'einer der vielen kleinen, auf die zusammen die letzten 5 % des Bestellwerts entfallen'],
}

/** "What share of the spend is packaging?" */
function one(c: Ctx, { where, as }: Spend): Piece {
  const { lang } = c
  const de = lang === 'de'
  if (!where.length) return ranking(c, 'area', { kind: 'spend', by: 'area', where })
  const part = shown(c, 'items', 'value', where)
  // One vendor: large or small for this company?
  const [only] = where
  const vendor = where.length === 1 && 'by' in only && only.by === 'vendor' && !only.not && only.is.length === 1 ? c.items.dims.vendor.names.indexOf(only.is[0]) : -1
  const kind = vendor < 0 || !c.items.dims.class ? undefined : c.items.dims.class.names[c.items.dims.class.of[c.items.dims.vendor.of.indexOf(vendor)]]
  const n = count(c, { kind: 'count', measure: 'items', stat: 'count', where })
  const holds = de ? r`Auf ${itemsPhrase(where, lang)} entfallen ${part} des Bestellwerts.` : r`${part} of the order value belongs to ${itemsPhrase(where, lang)}.`
  const yes = kind && as ? [de ? `${as === kind ? 'Ja' : 'Nein'}: ${c.items.dims.vendor.names[vendor]} ist ein ${kind}-Lieferant.` : `${as === kind ? 'Yes' : 'No'}: ${c.items.dims.vendor.names[vendor]} is ${kind === 'A' ? 'an' : 'a'} ${kind} vendor.`] : undefined
  return {
    ...n,
    headline: yes ?? holds,
    body: [
      ...(yes ? [holds] : []),
      de ? r`Das sind ${shown(c, 'items', 'count', where)} von ${shown(c, 'items', 'count')} Positionen.` : r`That is ${shown(c, 'items', 'count', where)} of ${shown(c, 'items', 'count')} items.`,
      ...(kind ? [[de ? `In der ABC-Analyse ist das ein ${kind}-Lieferant: ${SIZE[kind][1]}.` : `In an ABC analysis this is ${kind === 'A' ? 'an' : 'a'} ${kind} vendor: ${SIZE[kind][0]}.`]] : []),
    ],
    note: shares(c),
  }
}
