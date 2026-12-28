// Answers that count: how many, which share, who has the most, who makes up half, A against B.

import { ANY_CHECK, BIT, CHECKS, type Check } from '../data/items.ts'
import { concentration } from '../engine/why.ts'
import { groups, property, rate, share, shareBy, spanBy, type GroupId, type ShareId } from '../engine/measure.ts'
import { isShare, isSpan, run, type Measure, type Stat } from '../engine/query.ts'
import { pathsWith, select, type Filter } from '../engine/select.ts'
import { halvesScene } from '../stage/pictures.ts'
import { num, r, type Num, type Rich } from '../text/rich.ts'
import { barsPicture, checkLabel, countOf, fieldPicture, joinRich, legendOf, linePicture, maskOf, paint, shareInside, shown, verdict, type Row } from './kit.ts'
import { elsewhere, happened, inScope, itemsPhrase, restName, scopeName, start } from './phrases.ts'
import { askAbout, askAverage, askFix, askHalf, askMost, asks, askSlow, askWhy } from './questions.ts'
import type { Answer, Ctx, HowOften, RankBy, Step } from './types.ts'
import { basis, cap, eine, GROUP, isMany, measureWords, RULES, say, stepWords, theCases, valueName, WRONG_INVOICE } from './words.ts'

/** What a maker returns: an answer, plus the group that came first for "and how often there?". */
export type Piece = Answer & { winner?: { by: GroupId; name: string } }

const FEW = 30
/** A rate from a handful of items says little; say so instead of hiding it. */
export function fewNote(c: Ctx, base: number): Rich | undefined {
  if (!base || base >= FEW) return undefined
  return c.lang === 'de'
    ? [`Das sind nur ${c.f.int(base)} Positionen: Eine einzige mehr oder weniger ändert die Quote stark.`]
    : [`These are only ${c.f.int(base)} items: one more or less changes the rate a lot.`]
}

const excluded = (where: Filter) => where.find((x): x is { by: 'vendor'; is: string[]; not: true } => 'by' in x && x.by === 'vendor' && !!x.not)

/** The items with one of the problems, as a condition; for anything else the whole measure stays unnamed. */
const casesOf = (m: ShareId): Filter => (m === 'problem' ? [{ check: 'any' }] : m in BIT ? [{ check: m as Check }] : m.startsWith('step:') && !m.includes('|') ? [{ step: m.slice(5) }] : [])

export function count(c: Ctx, s: Extract<Step, { kind: 'count' }>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const { measure: m, where, stat } = s
  if (m === 'items') {
    const n = shown(c, 'items', 'count', where)
    const value = run(items, { measure: 'items', stat: 'count', where })
    const orders = c.facts && !where.length ? c.facts.overview.n_purchase_orders : 0
    // "What share of our items has a requisition?" wants the share first.
    const part = stat === 'share' && where.length > 0
    return {
      headline: part
        ? de ? r`Das sind ${f.pct(value / items.n)} aller Positionen: ${n} ${itemsPhrase(where, lang)}.` : r`That is ${f.pct(value / items.n)} of all items: ${n} ${itemsPhrase(where, lang)}.`
        : de ? r`Es sind ${n} ${itemsPhrase(where, lang)}.` : r`There are ${n} ${itemsPhrase(where, lang)}.`,
      body: part
        ? [de ? r`Insgesamt sind es ${shown(c, 'items', 'count')} Positionen.` : r`There are ${shown(c, 'items', 'count')} items in total.`]
        : where.length
        ? [de ? r`Das sind ${f.pct(value / items.n)} aller ${shown(c, 'items', 'count')} Positionen.` : r`That is ${f.pct(value / items.n)} of all ${shown(c, 'items', 'count')} items.`]
        : orders
          ? [de ? r`Sie stecken in ${f.int(orders)} Bestellungen, im Schnitt ${f.dec(items.n / orders)} pro Bestellung.` : r`They belong to ${f.int(orders)} purchase orders, ${f.dec(items.n / orders)} per order on average.`]
          : [],
      // Two invoices can be two deliveries. The data does not say which of them were booked by mistake.
      note: where.some((x) => 'step' in x && x.step === 'Record Invoice Receipt' && (x.times ?? 1) > 1) ? [de ? 'Mehrere Rechnungen sind oft Teillieferungen. Ob eine doppelt gestellt oder doppelt bezahlt wurde, steht nicht in den Daten.' : 'Several invoices are often part deliveries. Whether one was sent or paid twice is not in the data.'] : undefined,
      picture: where.length ? fieldPicture(c, 'problem', where) : linePicture(c),
      next: [askWhy('problem', where, lang), askMost('items', 'area', lang)],
    }
  }
  if (!isShare(m)) return count(c, { ...s, measure: 'items', stat: 'count' })
  // "What share of the order value has a problem?"
  if (stat === 'value') {
    const who = itemsPhrase([...where, ...casesOf(m)], lang)
    const part = shown(c, m, 'value', where)
    const there = where.length ? ` ${inScope(where, lang)}` : ''
    return {
      headline: de ? r`Auf ${who} entfallen ${part} des Bestellwerts${there}.` : r`${part} of the order value${there} belongs to ${who}.`,
      body: [de ? r`Nach der Zahl der Positionen sind es ${shown(c, m, 'share', where)}. Der Unterschied kommt daher, dass teure Positionen ${run(items, { measure: m, stat: 'value', where }) > run(items, { measure: m, stat: 'share', where }) ? 'öfter' : 'seltener'} betroffen sind.` : r`Counted by items it is ${shown(c, m, 'share', where)}. The difference means that expensive items are affected ${run(items, { measure: m, stat: 'value', where }) > run(items, { measure: m, stat: 'share', where }) ? 'more' : 'less'} often.`],
      note: items.source === 'file' ? undefined : [de ? 'Die Beträge in den Daten sind verfremdet. Verlässlich sind nur Anteile.' : 'The amounts in the data are disguised. Only shares can be relied on.'],
      picture: fieldPicture(c, m, where),
      next: asks(lang, 'value', 'biggest'),
    }
  }
  const w = measureWords(m)
  const here = share(items, m, maskOf(c, where))
  const rest = where.filter((x) => x !== excluded(where))
  const out = excluded(where)
  const without = out ? `${de ? 'Ohne' : 'Without'} ${f.list(out.is)}` : ''
  const one = stat !== 'share' && here.hit === 1
  const phrase = itemsPhrase(out ? rest : where, lang, { dative: stat === 'share' || w.at, one })
  const amount = stat === 'share' ? shown(c, m, 'share', where) : shown(c, m, 'count', where)
  // A file of one month has nothing else to compare that month with.
  if (s.versus && where.length && share(items, m).base > here.base) return against(c, s, m)
  const every = rate(share(items, m))
  // "Is vendor 0136 a problem?" A plain yes would be unfair to somebody who does better than most.
  const less = !!s.yesNo && where.length > 0 && (isReason(m) || m === 'problem') && here.hit > 0 && here.base >= 100 && rate(here) < 0.9 * every
  const yes = less ? (de ? 'Ja, aber seltener als anderswo: ' : 'Yes, but less often than elsewhere: ') : s.often && here.hit ? oftenOr(rate(here), s.often, de) : s.yesNo ? (here.hit ? (de ? 'Ja: ' : 'Yes: ') : de ? 'Nein: ' : 'No: ') : !here.hit && here.base ? (de ? 'Keine einzige: ' : 'Not a single one: ') : ''
  const who: Rich = stat !== 'share' ? r`${amount} ${phrase}` : de ? r`${amount} der ${phrase}` : r`${amount} of ${where.length && !out ? '' : 'the '}${phrase}`
  const points = f.dec(100 * Math.abs(rate(here) - every))
  const headline: Rich = s.points && where.length
    ? de
      ? r`${cap(scopeName(where, lang))} liegt ${points} Prozentpunkte ${rate(here) < every ? 'unter' : 'über'} dem Durchschnitt: ${amount} gegenüber ${shown(c, m, 'share')} (${say(w.topic, lang)}).`
      : r`${cap(scopeName(where, lang))} is ${points} percentage points ${rate(here) < every ? 'below' : 'above'} the average: ${amount} against ${shown(c, m, 'share')} (${say(w.topic, lang)}).`
    : r`${yes}${happened(m, who, lang, { lead: without, one })}.`
  const body: Rich[] = []
  const special = here.base !== run(items, { measure: 'items', stat: 'count', where })
  if (stat === 'share') body.push(de ? r`Das sind ${countOf(c, m, where)} Positionen${special ? ` (gezählt: ${basis(m, lang)})` : ''}.` : r`That is ${countOf(c, m, where)} items${special ? ` (counted: ${basis(m, lang)})` : ''}.`)
  else body.push(de ? r`Das sind ${shown(c, m, 'share', where)} von ${shown(c, m, 'base', where)} Positionen${special ? ` (gezählt: ${basis(m, lang)})` : ''}.` : r`That is ${shown(c, m, 'share', where)} of ${shown(c, m, 'base', where)} items${special ? ` (counted: ${basis(m, lang)})` : ''}.`)
  if (m === WRONG_INVOICE) body.push([say(w.means, lang)])
  if (where.length) {
    const all = share(items, m)
    const v = verdict(rate(here), rate(all), lang)
    if (out && !rest.length) body.push(de ? r`Mit ${f.list(out.is)} sind es ${shown(c, m, 'share')}.` : r`With ${f.list(out.is)} it is ${shown(c, m, 'share')}.`)
    else body.push(de ? r`Im ganzen Unternehmen sind es ${shown(c, m, 'share')}, die Quote liegt hier also ${v === 'praktisch gleich' ? 'praktisch gleichauf' : `${v} dem Durchschnitt${gapOf(rate(here), rate(all), f, true)}`}.` : r`The whole company is at ${shown(c, m, 'share')}, so this is ${v} average${v === 'about the same as' ? '' : gapOf(rate(here), rate(all), f, false)}.`.map((x) => (typeof x === 'string' ? x.replace('about the same as average', 'about average') : x)))
  } else if (m === 'clean') {
    const free = items.n - share(items, 'problem').hit
    body.push(
      de
        ? r`Über alle Positionen gerechnet, auch die noch unbezahlten, hatten ${f.pct(free / items.n)} kein Problem (${num(f.int(free), { measure: 'items', stat: 'count', where: [{ check: 'any', not: true }] })} von ${shown(c, 'items', 'count')}).`
        : r`Counting every item, also the ones not paid yet, ${f.pct(free / items.n)} had no problem (${num(f.int(free), { measure: 'items', stat: 'count', where: [{ check: 'any', not: true }] })} of ${shown(c, 'items', 'count')}).`,
    )
  }
  if (m === 'step:Release Purchase Order') body.push([de ? 'Im Protokoll steht eine Freigabe nur, wenn sie als eigener Schritt gebucht wurde. Die übrigen Bestellungen können trotzdem freigegeben worden sein.' : 'The log only has approvals that were booked as a step of their own. The other orders may still have been approved.'])
  if (m.startsWith('rule:') && !where.length) body.push(de ? r`Das ist eine von vier Regeln der Funktionstrennung. Gegen mindestens eine davon verstoßen ${shown(c, 'duties', 'count')} Positionen (${shown(c, 'duties', 'share')}).` : r`That is one of four segregation of duties rules. ${shown(c, 'duties', 'count')} items (${shown(c, 'duties', 'share')}) break at least one of them.`)
  if (m === 'unpaid') {
    // Consignment goods never get an invoice. They are named, so that nobody misses them in the count.
    const open: Filter = [...where, { paid: false }]
    const never = run(items, { measure: 'items', stat: 'count', where: open }) - here.hit
    const whole = run(items, { measure: 'items', stat: 'count', where })
    if (never > 0)
      body.push(
        de
          ? r`Nicht mitgezählt sind ${f.int(never)} Positionen, zu denen gar keine Rechnung kommt, etwa Konsignationsware. Mit ihnen sind ${shown(c, 'items', 'count', open)} von ${shown(c, 'items', 'count', where)} Positionen ohne Zahlung (${f.pct((here.hit + never) / whole)}).`
          : r`Not counted are ${f.int(never)} items that never get an invoice, such as consignment goods. With them, ${shown(c, 'items', 'count', open)} of ${shown(c, 'items', 'count', where)} items have no payment (${f.pct((here.hit + never) / whole)}).`,
      )
    else body.push([say(w.means, lang).split('. ').slice(1).join('. ')])
  }
  return {
    headline,
    body,
    // What was counted, for whoever does not tap the number.
    note: fewNote(c, here.base) ?? ((isReason(m) || m === 'problem') ? [say(w.means, lang)] : undefined),
    picture: fieldPicture(c, m, where),
    next: isReason(m) ? followUp(c, m, where) : m === 'clean' ? asks(lang, 'biggest', 'first') : [askSlow(where, lang), ...asks(lang, 'first')],
  }
}

/** " (4.2 percentage points apart)", after the sentence that says above or below. */
const gapOf = (a: number, b: number, f: Ctx['f'], de: boolean) => (Math.abs(a - b) < 0.0005 ? '' : ` (${f.dec(100 * Math.abs(a - b))} ${de ? 'Prozentpunkte Unterschied' : 'percentage points apart'})`)

/** "Is it constant?, "is it rare?": the answer to that word, before the number. */
function oftenOr(x: number, asked: HowOften, de: boolean): string {
  if (asked === 'always') return x >= 0.9 ? (de ? 'Ja, fast immer: ' : 'Yes, almost every time: ') : x >= 0.5 ? (de ? 'Oft, aber nicht immer: ' : 'Often, but not every time: ') : x >= 0.2 ? (de ? 'Häufig, aber nicht ständig: ' : 'Often enough, but not constantly: ') : de ? 'Nicht ständig: ' : 'Not constantly: '
  return x < 0.02 ? (de ? 'Ja, das ist selten: ' : 'Yes, that is rare: ') : x < 0.1 ? (de ? 'Eher selten: ' : 'Fairly rarely: ') : de ? 'So selten ist das nicht: ' : 'Not that rarely: '
}

/** "Do services break the rule more often than others?": yes or no, then both rates. */
function against(c: Ctx, s: Extract<Step, { kind: 'count' }>, m: ShareId): Piece {
  const { lang, items, f } = c
  const de = lang === 'de'
  const { where } = s
  const inside = share(items, m, maskOf(c, where))
  const all = share(items, m)
  const outside = { hit: all.hit - inside.hit, base: all.base - inside.base }
  const k = rate(outside) ? rate(inside) / rate(outside) : inside.hit ? 9 : 1
  const good = m === 'clean' || m === 'paid'
  const more = good ? k < 1 : k > 1
  const same = Math.abs(k - 1) < 0.04
  const yes = same ? (de ? 'Praktisch gleich' : 'About the same') : more === (s.versus === 'more') ? (de ? 'Ja' : 'Yes') : de ? 'Nein' : 'No'
  const others = elsewhere(where, lang)
  return {
    headline: de
      ? r`${yes}: ${shareInside(c, m, where)}, ${others} sind es ${f.pct(rate(outside))}.`
      : r`${yes}: ${shareInside(c, m, where)}, against ${f.pct(rate(outside))} ${others}.`,
    body: [
      de ? r`Das sind ${countOf(c, m, where)} Positionen, ${others} ${f.int(outside.hit)} von ${f.int(outside.base)}.` : r`That is ${countOf(c, m, where)} items, against ${f.int(outside.hit)} of ${f.int(outside.base)} ${others}.`,
      de ? r`Im ganzen Unternehmen sind es ${shown(c, m, 'share')}.` : r`The whole company is at ${shown(c, m, 'share')}.`,
    ],
    note: fewNote(c, inside.base),
    picture: fieldPicture(c, m, where),
    next: isReason(m) ? followUp(c, m, where) : asks(lang, 'biggest', 'first'),
  }
}

/** What to ask after a rate. "Why so many?" only makes sense where there are more than usual. */
function followUp(c: Ctx, m: ShareId, where: Filter): string[] {
  const { items, lang } = c
  if (!where.length) return [askWhy(m, where, lang), askMost(m, 'vendor', lang)]
  const here = share(items, m, maskOf(c, where))
  if (here.hit && rate(here) > 1.04 * rate(share(items, m))) return [askWhy(m, where, lang), askFix(m, where, lang)]
  return [askMost(m, 'area', lang), ...asks(lang, 'first')]
}

/** Measures a "why" and a "what if" make sense for. */
const isReason = (m: Measure) => m === 'problem' || m in BIT || m.startsWith('step:') || m.startsWith('rule:')

// ---- Rankings

interface Ranked {
  id: string
  name: string
  value: number
  text: Rich
  small: Rich
  size: number
  key: number
  /** How the name reads inside a sentence, if it is not simply the name. */
  phrase?: string
}
const inText = (x: Ranked) => x.phrase ?? x.name

const itemsOf = (c: Ctx, n: number) => (c.lang === 'de' ? `${c.f.int(n)} Positionen` : `${c.f.int(n)} items`)

function ranked(c: Ctx, s: Extract<Step, { kind: 'rank' }>): { rows: Ranked[]; of: (i: number) => number; keep: (i: number) => boolean; usual?: number } {
  const { items, lang } = c
  const { by, measure: m, stat, where } = s
  const mask = maskOf(c, where)
  if (by === 'check' || by === 'rule' || by === 'step') return special(c, s, mask)
  const g = groups(items, by)
  const label = (name: string) => (by === 'month' || by === 'paymonth' ? c.f.month(name) : by === 'wait' ? waitName(name, lang) : by === 'path' ? `${lang === 'de' ? 'Variante' : 'Path'} ${name}` : valueName(by === 'weekday' || by === 'payday' ? 'weekday' : by, name, lang))
  const phrase = (name: string) => (name === '' && (by === 'area' || by === 'subarea') ? itemsPhrase([{ by, is: [''] }], lang) : undefined)
  const filterFor = (name: string): Filter => [...where, by === 'month' ? { ordered: [name, name] } : { by: by as 'vendor', is: [name] }]
  const traceable = !['wait', 'weekday', 'payday', 'paymonth', 'path'].includes(by)
  if (isSpan(m)) {
    const rows = spanBy(items, m, g, mask)
      .filter((x) => x.n > 0)
      .map((x): Ranked => {
        const v = stat === 'mean' ? x.mean : stat === 'p90' ? x.p90 : x.median
        const how = stat === 'mean' || stat === 'p90' ? stat : 'median'
        return { id: `${by}:${x.key}`, name: label(x.name), phrase: phrase(x.name), key: x.key, value: v, size: x.n, text: traceable ? [shown(c, m, how, filterFor(x.name), v)] : [c.f.days(v)], small: [itemsOf(c, x.n)] }
      })
    return { rows, of: (i) => g.of[i], keep: (i) => !mask || mask[i] > 0, usual: run(items, { measure: m, stat: stat === 'mean' || stat === 'p90' ? stat : 'median', where }) }
  }
  const id: ShareId = m === 'items' ? 'problem' : (m as ShareId)
  const { base, hit } = property(items, id)
  const total = share(items, id, mask)
  const all = shareBy(items, id, g, mask)
  const rows = all
    .filter((x) => (m === 'items' ? x.items > 0 : x.base > 0))
    .map((x): Ranked => {
      const where1 = filterFor(x.name)
      const q = (st: Stat, v: number) => (traceable ? shown(c, m, st, where1, v) : num(st === 'share' ? c.f.pct(v) : c.f.int(v)))
      if (m === 'items') return { id: `${by}:${x.key}`, name: label(x.name), phrase: phrase(x.name), key: x.key, value: x.items, size: x.items, text: [q('count', x.items)], small: [c.f.pct(x.items / items.n)] }
      const asShare = stat === 'share'
      return {
        id: `${by}:${x.key}`,
        name: label(x.name),
        phrase: phrase(x.name),
        key: x.key,
        value: asShare ? rate(x) : x.hit,
        size: x.base,
        text: [asShare ? q('share', rate(x)) : q('count', x.hit)],
        small: asShare ? (lang === 'de' ? r`${q('count', x.hit)} von ${c.f.int(x.base)}` : r`${q('count', x.hit)} of ${c.f.int(x.base)}`) : [q('share', rate(x))],
      }
    })
  const keep = m === 'items' ? (i: number) => !mask || mask[i] > 0 : (i: number) => (!mask || mask[i] > 0) && base[i] > 0 && hit[i] > 0
  return { rows, of: (i) => g.of[i], keep, usual: m === 'items' ? undefined : rate(total) }
}

export const waitName = (name: string, lang: Ctx['lang']) => {
  const d = lang === 'de' ? 'Tage' : 'days'
  return name.endsWith('+') ? `${name.slice(0, -1)}+ ${d}` : `${name.replace('-', '–')} ${d}`
}

/** Rankings of the problems, the duties rules and the kinds of change. */
function special(c: Ctx, s: Extract<Step, { kind: 'rank' }>, mask?: Uint8Array) {
  const { items, lang, f } = c
  const { where } = s
  if (s.by === 'step') {
    const list = items.paths!.activities.filter((a) => a.changes)
    const yes = list.map((a) => pathsWith(items, a.name))
    const rows = list
      .map((a, key): Ranked => {
        const m: Measure = `step:${a.name}`
        const n = run(items, { measure: m, stat: 'count', where })
        return { id: `step:${key}`, name: say(stepWords(a.name).event, lang), key, value: n, size: n, text: [shown(c, m, 'count', where, n)], small: [f.pct(n / Math.max(1, share(items, 'changed', mask).hit))] }
      })
      .filter((x) => x.value > 0)
    // An item can have several kinds of change; it stands with its most common one.
    const order = rows.slice().sort((a, b) => b.value - a.value)
    const first = new Int16Array(items.paths!.from.length - 1).fill(-1)
    for (const x of order) for (let v = 0; v < first.length; v++) if (first[v] < 0 && yes[x.key][v]) first[v] = x.key
    return { rows, of: (i: number) => first[items.paths!.of[i]], keep: (i: number) => !mask || mask[i] > 0 }
  }
  if (s.by === 'rule') {
    const rows = RULES.map((x, key): Ranked => {
      const m: Measure = `rule:${key + 1}`
      const n = run(items, { measure: m, stat: 'count', where })
      return { id: `rule:${key}`, name: say(x.name, lang), key, value: n, size: n, text: [shown(c, m, 'count', where, n)], small: [f.pct(n / Math.max(1, mask ? mask.reduce((a, b) => a + b, 0) : items.n))] }
    })
    const lowest = (i: number) => {
      const b = items.bits[i] >> 8
      return b ? 31 - Math.clz32(b & -b) : -1
    }
    return { rows, of: lowest, keep: (i: number) => !mask || mask[i] > 0 }
  }
  const rows = items.checks.map((k): Ranked => {
    const x = share(items, k, mask)
    return { id: `check:${k}`, name: cap(checkLabel(k, c)), key: CHECKS.indexOf(k), value: x.hit, size: x.base, text: [shown(c, k, 'count', where, x.hit)], small: [shown(c, k, 'share', where, rate(x))] }
  })
  const most = (i: number) => {
    const b = items.bits[i] & ANY_CHECK
    return b & BIT.changed ? 0 : b & BIT.duties ? 2 : b & BIT.early ? 1 : b ? 3 : -1
  }
  return { rows, of: most, keep: (i: number) => !mask || mask[i] > 0 }
}

/** Groups too small to compare rates; the limit is always said. */
function floorFor(c: Ctx, by: RankBy, stat: Stat, m: Measure, min?: number): number {
  if (min !== undefined) return min
  if (stat === 'count' || stat === 'base' || m === 'items') return 0
  // The log ends in the middle of a month, and that month says little.
  if (by === 'month' || by === 'paymonth') return Math.max(30, Math.round((0.05 * c.items.n) / groups(c.items, by).names.length))
  // Hardly anybody orders on a Sunday.
  if (by === 'weekday' || by === 'payday') return Math.round(0.01 * c.items.n)
  return by === 'vendor' || by === 'area' || by === 'subarea' ? 100 : 30
}

export function rank(c: Ctx, s: Extract<Step, { kind: 'rank' }>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const { by, measure: m, stat, where } = s
  if (by === 'check') return problems(c, s)
  if (s.mean && by !== 'step' && by !== 'rule' && !isSpan(m)) return perGroup(c, s)
  if (s.many && by !== 'step' && by !== 'rule' && !isSpan(m)) return howMany(c, s)
  const { rows: all, of, keep, usual } = ranked(c, s)
  const named = by === 'step' || by === 'rule' ? all : all.filter((x) => x.name && x.key >= 0)
  const min = floorFor(c, by, stat, m, s.min)
  const small = named.filter((x) => x.size < min)
  let rows = named.filter((x) => x.size >= min)
  if (s.than === 'average' && usual !== undefined) rows = rows.filter((x) => (s.least ? x.value < usual : x.value > usual))
  const limit = s.over ?? s.under
  // "100%" means all of them; nothing can be above that.
  const past = (x: Ranked) => (s.over !== undefined ? x.value > s.over || (s.over === 1 && stat === 'share' && x.value === 1) : x.value < s.under!)
  if (limit !== undefined) {
    if (!rows.some(past)) return nonePast(c, s, limit, rows, small.filter(past))
    rows = rows.filter(past)
  }
  const cut = s.than || limit !== undefined
  rows.sort((a, b) => (s.least || s.under !== undefined ? a.value - b.value : b.value - a.value))
  // Groups without a single case do not belong into "who has the most".
  if (!s.least && rows[0]?.value > 0) rows = rows.filter((x) => x.value > 0)
  const found = rows.length
  const day = by === 'weekday' || by === 'payday'
  /** Groups that are a time and not somebody. */
  const month = by === 'month' || by === 'paymonth'
  const timed = day || month || by === 'wait'
  const most = cut ? 12 : (s.top ?? (day ? 7 : 5))
  const list = rows.slice(0, most)
  const group = GROUP[by]
  const w = measureWords(m)
  if (!list.length) {
    return {
      headline: de ? [`Dazu gibt es keine Fälle ${where.length ? `bei ${itemsPhrase(where, lang, { dative: true })}` : ''}.`.replace(' .', '.')] : [`There are no such cases${where.length ? ` among ${itemsPhrase(where, lang)}` : ''}.`],
      body: [],
      next: [],
    }
  }
  const first = list[0]
  const title = isSpan(m) ? say(w.topic, lang) : m === 'items' ? (de ? 'Positionen' : 'items') : say(w.cases, lang)
  const here = where.length ? ` ${inScope(where, lang)}` : ''
  const one = say(group.one, lang)
  const many = say(group.many, lang)
  let headline: Rich
  const quoted = by === 'step' || by === 'rule'
  const inline = (x: Ranked): Rich => r`${quoted ? (de ? `„${x.name}“` : `"${x.name}"`) : inText(x)} (${x.text})`
  const lead = inText(first)
  const place = quoted ? '' : placeOf(c, by as GroupId, first)
  const fewest = de ? (s.least ? 'wenigsten' : 'meisten') : s.least ? 'fewest' : 'most'
  const second = s.after && list.length > 1 && !cut
  if (second) {
    const third: Rich = list[2] ? (de ? r` Danach kommt ${inline(list[2])}.` : r` Third is ${inline(list[2])}.`) : []
    headline = de ? r`Auf Platz zwei steht${here} ${inline(list[1])}, hinter ${inline(first)}.${third}` : r`Second${here} is ${inline(list[1])}, behind ${inline(first)}.${third}`
  } else if (s.than) {
    headline = de
      ? r`${found === 1 ? `Ein${eine(by)} ${one} liegt` : `${cap(f.word(found))} ${many} liegen`} ${s.least ? 'unter' : 'über'} dem Durchschnitt von ${shown(c, m, isSpan(m) ? 'median' : 'share', where)}, allen voran ${inline(first)}.`
      : r`${cap(f.word(found))} ${found === 1 ? `${one} is` : `${many} are`} ${s.least ? 'below' : 'above'} the average of ${shown(c, m, isSpan(m) ? 'median' : 'share', where)}, led by ${inline(first)}.`
  } else if (limit !== undefined) {
    const past1 = pastWords(c, s, limit, found === 1)
    headline = de
      ? found === 1
        ? r`Ein${eine(by)} ${one} ${past1}: ${inline(first)}.`
        : r`${cap(f.word(found))} ${many} ${past1}, allen voran ${inline(first)}.`
      : found === 1
        ? r`One ${one} ${past1}: ${inline(first)}.`
        : r`${cap(f.word(found))} ${many} ${past1}, led by ${inline(first)}.`
  } else if (isSpan(m)) {
    headline = de
      ? r`Am ${s.least ? 'schnellsten geht' : 'längsten dauert'} es${here} ${place}: ${first.text} ${say(w.topic, lang)}.`
      : r`${lead} takes the ${s.least ? 'shortest' : 'longest'} time ${say(w.topic, lang)}${here}: ${first.text}.`
  } else if (m === 'items') {
    const how = by === 'payday' || by === 'paymonth' ? (de ? 'bezahlt' : 'paid') : de ? 'bestellt' : 'ordered'
    headline =
      day || month
        ? de ? r`${cap(place)} wurden${here} die ${fewest} Positionen ${how}: ${first.text}.` : r`${s.least ? 'The fewest' : 'Most'} items${here} were ${how} ${place}: ${first.text}.`
        : by === 'wait'
          ? de ? r`Die ${fewest} Positionen${here} warten ${first.name} auf die Ware: ${first.text}.` : r`${s.least ? 'The fewest' : 'Most'} items${here} wait ${first.name} for the goods: ${first.text}.`
          : de ? r`${lead} hat${here} die ${fewest} Positionen: ${first.text}.` : r`${lead} has the ${fewest} items${here}: ${first.text}.`
  } else if (by === 'step') {
    headline = de ? r`Am häufigsten${here}: „${first.name}“ bei ${first.text} Positionen.` : r`Most common${here}: "${first.name}", on ${first.text} items.`
  } else if (by === 'rule') {
    headline = de ? r`Am häufigsten verletzt wird${here} die Regel „${first.name}“: bei ${first.text} Positionen.` : r`The rule broken most often${here} is "${first.name}": ${first.text} items.`
  } else if (stat === 'share') {
    const level = de ? (s.least ? 'niedrigsten' : 'höchsten') : s.least ? 'lowest' : 'highest'
    headline = timed
      ? de
        ? r`${cap(place)} ist die Quote${here} am ${level}: ${happened(m, r`${first.text} der Positionen`, lang)}.`
        : r`The rate${here} is ${level} ${place}: ${first.text} of the items ${say(w.did, lang)}.`
      : de
        ? r`${lead} hat${here} die ${s.least ? 'niedrigste' : 'höchste'} Quote: ${happened(m, r`${first.text} der Positionen`, lang)}.`
        : r`${lead} has the ${level} rate${here}: ${first.text} of its items ${say(w.did, lang)}.`
  } else {
    headline = timed
      ? de
        ? r`${cap(place)} gab es${here} die ${fewest} Fälle: ${first.text} ${title}.`
        : r`The ${fewest} cases${here} were ${place}: ${first.text} ${title}.`
      : de
        ? r`${lead} hat${here} die ${fewest} ${theCases(m, lang)}: ${first.text}.`
        : r`${lead} has the ${fewest} ${title}${here}: ${first.text}.`
  }
  const body: Rich[] = []
  // "How many orders on a Monday?", "Is Monday worse than Friday?": the day asked about is the answer.
  const asked = (s.days ?? []).flatMap((d) => rows.find((x) => groups(items, by as GroupId).names[x.key] === d) ?? [])
  if (asked.length) {
    const right = s.claim && asked.length === 2 ? (asked[0].value > asked[1].value) === (s.claim === 'more') : undefined
    const yes = right === undefined ? '' : de ? (right ? 'Ja. ' : 'Nein. ') : right ? 'Yes. ' : 'No. '
    const unit = isSpan(m) || stat === 'share' ? '' : ` ${title}`
    headline = [yes, ...(stat === 'share' && !isSpan(m) ? [`${cap(say(w.title, lang))}: `] : []), ...asked.flatMap((x, k): Rich => [...(k ? [', '] : []), `${x.name} `, ...x.text, k ? '' : unit]), '.']
    const [top, low] = [rows[0], rows[rows.length - 1]]
    if (rows.length > 2) body.push(s.least ? (de ? r`Am niedrigsten ist der Wert am ${inline(top)}, am höchsten am ${inline(low)}.` : r`Lowest is ${inline(top)}, highest ${inline(low)}.`) : de ? r`Am höchsten ist der Wert am ${inline(top)}, am niedrigsten am ${inline(low)}.` : r`Highest is ${inline(top)}, lowest ${inline(low)}.`)
  } else if (second) {
    const gap = Math.abs(first.value - list[1].value)
    const by = isSpan(m) ? f.days(gap) : stat === 'share' ? `${f.dec(100 * gap)} ${de ? 'Prozentpunkte' : 'percentage points'}` : `${f.int(gap)} ${m === 'items' ? title : de ? 'Fälle' : 'cases'}`
    body.push(de ? r`Der Abstand zu Platz eins: ${by}.` : r`The gap to number one: ${by}.`)
  } else if (list.length > 1) {
    const rest = list.slice(1).flatMap((x, k): Rich => [...(k ? [k === list.length - 2 ? (de ? ' und ' : ' and ') : ', '] : []), ...inline(x)])
    body.push(de ? r`Danach ${list.length === 2 ? 'kommt' : 'kommen'} ${rest}.` : r`Next ${list.length === 2 ? 'comes' : 'come'} ${rest}.`)
  } else if (rows.length === 1 && stat === 'count' && !s.least && !cut && !where.length) {
    body.push([de ? 'Das sind alle Fälle, sonst gibt es nirgends einen.' : 'Those are all the cases, there are none anywhere else.'])
  } else if (rows[1] && by !== 'step') {
    body.push(de ? r`Auf Platz zwei: ${inline(rows[1])}.` : r`Second: ${inline(rows[1])}.`)
  }
  if (usual !== undefined && !cut && isSpan(m)) {
    const all = shown(c, m, stat === 'mean' ? 'mean' : 'median', where)
    body.push(de ? r`Über alle gerechnet sind es ${all}${stat === 'mean' ? ' im Durchschnitt' : ' (Median)'}.` : r`Over all of them it is ${all}${stat === 'mean' ? ' on average' : ' (median)'}.`)
  } else if (usual !== undefined && !s.than && stat === 'share') {
    body.push(de ? r`Der Durchschnitt liegt${where.length ? ' dort' : ''} bei ${shown(c, m, 'share', where)}.` : r`The average${where.length ? ' there' : ''} is ${shown(c, m, 'share', where)}.`)
  }
  if (by === 'vendor' && m === 'items' && !s.least && !cut && rows.length > 1) body.push(de ? r`Auf ${f.int(rows.length)} Lieferanten verteilt sind das im Schnitt ${f.int(rows.reduce((a, x) => a + x.value, 0) / rows.length)} Positionen je Lieferant.` : r`Spread over ${f.int(rows.length)} vendors, that is ${f.int(rows.reduce((a, x) => a + x.value, 0) / rows.length)} items each on average.`)
  body.push(...otherView(c, s, first, usual))
  if (month && (stat === 'count' || stat === 'share')) body.push([by === 'paymonth' ? (de ? 'Gezählt wird jede Position im Monat ihrer ersten Zahlung.' : 'Every item is counted in the month of its first payment.') : de ? 'Gezählt nach dem Monat der Bestellung.' : 'Counted by the month of the order.'])
  if (day) body.push([by === 'payday' ? (de ? 'Gezählt nach dem Tag der Zahlung.' : 'Counted by the day of the payment.') : de ? 'Gezählt nach dem Tag der Bestellung.' : 'Counted by the day of the order.'])
  const tiny = limit === undefined ? 0 : small.filter(past).length
  const side = s.over === undefined ? (de ? 'darunter' : 'below') : de ? 'darüber' : 'above'
  const note = tiny ? [de ? `Verglichen werden nur ${many} mit mindestens ${f.int(min)} Positionen. ${tiny === 1 ? `Ein${eine(by)} kleiner${eine(by) || 'er'} liegt` : `${f.int(tiny)} kleinere liegen`} ebenfalls ${side}.` : `Only ${many} with at least ${f.int(min)} items are compared; ${tiny === 1 ? 'one smaller one is' : `${f.int(tiny)} smaller ones are`} ${side} it as well.`] : min && small.length ? [de ? `Verglichen werden nur ${many} mit mindestens ${f.int(min)} Positionen; ${small.length === 1 ? `ein${eine(by)} ${one} mit weniger bleibt` : `${f.int(small.length)} kleinere bleiben`} außen vor.` : `Only ${many} with at least ${f.int(min)} items are compared; ${small.length === 1 ? 'one smaller one is' : `${f.int(small.length)} smaller ones are`} left out.`] : by === 'step' && list.length > 1 ? [de ? 'Eine Position kann mehrere Änderungen haben, deshalb sind die Zahlen nicht addierbar.' : 'One item can have several kinds of change, so the numbers do not add up.'] : undefined
  const ask = (x: Ranked) => (by === 'vendor' || by === 'area' ? askAbout(x.name, by, lang) : undefined)
  // The text names the first few. The picture shows as many as there is room for, the table has them all.
  const long = !cut && !s.top && !timed && by !== 'step' && by !== 'rule'
  const drawn = month || day ? [...list].sort((a, b) => a.key - b.key) : long ? rows.slice(0, MORE) : list
  const bars: Row[] = drawn.map((x) => ({ id: x.id, name: month ? f.monthShort(groups(items, by).names[x.key]) : x.name, tiny: day ? x.name.slice(0, de ? 2 : 3) : undefined, tinyText: (day || month) && stat === 'share' && !isSpan(m) ? f.pct(x.value, 0) : undefined, value: x.value, text: x.text, small: x.small, ask: ask(x) }))
  const slot = new Map(drawn.map((x, k) => [x.key, k]))
  const groupOf = (i: number) => (keep(i) ? (slot.get(of(i)) ?? -1) : -1)
  const winner = by === 'step' || by === 'rule' || by === 'wait' || by === 'weekday' || by === 'payday' || by === 'paymonth' || by === 'path' ? undefined : { by, name: groups(items, by).names[first.key] }
  return {
    headline: start(headline),
    body,
    note,
    picture: barsPicture(c, bars, groupOf, isSpan(m) || m === 'items' || m === 'problem' ? 'problem' : paint(items, m), { upright: month || by === 'wait' || day, least: long ? most : undefined }),
    table: { file: `${m.replace(/[^a-z]+/gi, '-')}-by-${by}`.toLowerCase(), head: [cap(one), cap(isSpan(m) ? (de ? 'Tage' : 'Days') : stat === 'share' ? (de ? 'Quote' : 'Rate') : title), stat === 'share' || isSpan(m) ? (de ? 'Positionen' : 'Items') : de ? 'Anteil' : 'Share'], rows: rows.slice(0, 2000).map((x) => [[x.name], x.text, x.small]) },
    winner,
    next: nextAfterRank(c, s, winner?.name),
  }
}

/** So many bars at most, however large the screen is. */
const MORE = 12

/** Where or when a group is: "bei Dienstleistungspositionen", "montags", "after a wait of 70–91 days". */
function placeOf(c: Ctx, by: GroupId, x: Ranked): string {
  const { lang } = c
  const de = lang === 'de'
  const name = groups(c.items, by).names[x.key]
  if (by === 'weekday' || by === 'payday') return de ? `${x.name.toLowerCase()}s` : `on a ${x.name}`
  if (by === 'wait') return de ? `bei ${x.name.replace(/Tage$/, 'Tagen')} Wartezeit` : `after a wait of ${x.name}`
  if (by === 'path') return de ? `bei ${x.name}` : `on ${x.name.toLowerCase()}`
  if (by === 'month' || by === 'paymonth') return de ? `im ${x.name}` : `in ${x.name}`
  return inScope([{ by, is: [name] }], lang)
}

/** "are above 20%", "take more than 60 days", "have more than 1,000 items". */
function pastWords(c: Ctx, s: Extract<Step, { kind: 'rank' }>, limit: number, one: boolean): string {
  const { lang, f } = c
  const de = lang === 'de'
  const over = s.over !== undefined
  const w = measureWords(s.measure)
  if (isSpan(s.measure)) return de ? `${one ? 'braucht' : 'brauchen'} ${say(w.topic, lang)} ${over ? 'mehr' : 'weniger'} als ${f.days(limit)}` : `${one ? 'takes' : 'take'} ${over ? 'more' : 'less'} than ${f.days(limit)} ${say(w.topic, lang)}`
  if (s.stat === 'share') {
    const at = f.pct(limit, Math.abs(limit * 100 - Math.round(limit * 100)) < 1e-9 ? 0 : 1)
    const all = over && limit === 1
    return de ? `${one ? 'liegt' : 'liegen'} ${all ? 'bei' : over ? 'über' : 'unter'} ${at}` : `${one ? 'is' : 'are'} ${all ? 'at' : over ? 'above' : 'below'} ${at}`
  }
  const cases = s.measure === 'items' ? (de ? 'Positionen' : 'items') : say(w.cases, lang)
  return de ? `${one ? 'hat' : 'haben'} ${over ? 'mehr' : 'weniger'} als ${f.int(limit)} ${cases}` : `${one ? 'has' : 'have'} ${over ? 'more' : 'fewer'} than ${f.int(limit)} ${cases}`
}

/** Nobody is past the limit, or only groups too small to compare. */
function nonePast(c: Ctx, s: Extract<Step, { kind: 'rank' }>, limit: number, rows: Ranked[], small: Ranked[]): Piece {
  const { lang, f } = c
  const de = lang === 'de'
  const { by } = s
  const over = s.over !== undefined
  const min = floorFor(c, by, s.stat, s.measure, s.min)
  const [one, many] = [say(GROUP[by].one, lang), say(GROUP[by].many, lang)]
  const next = rows.sort((a, b) => (over ? b.value - a.value : a.value - b.value))[0]
  const same = rank(c, { ...s, over: undefined, under: undefined, least: !over })
  return {
    ...same,
    headline: small.length
      ? de
        ? r`Nur kleine ${many} ${pastWords(c, s, limit, false)}: ${f.int(small.length)}, alle mit weniger als ${f.int(min)} Positionen.`
        : r`Only small ${many} ${pastWords(c, s, limit, false)}: ${f.int(small.length)} of them, all with fewer than ${f.int(min)} items.`
      : de
        ? r`Kein${eine(by)} ${one} ${pastWords(c, s, limit, true)}.`
        : r`No ${one} ${pastWords(c, s, limit, true)}.`,
    body: [
      ...(small.length && s.stat === 'share' ? [de ? r`Zusammen haben sie nur ${f.int(small.reduce((a, x) => a + x.size, 0))} Positionen. Bei so kleinen ${many} sagt der Anteil wenig aus.` : r`Together they have only ${f.int(small.reduce((a, x) => a + x.size, 0))} items, so their rates say little.`] : []),
      ...(next ? [de ? r`Am ${over ? 'höchsten' : 'niedrigsten'} liegt${small.length ? ' unter den größeren' : ''} ${inText(next)} mit ${next.text}.` : r`${small.length ? 'Among the bigger ones, the' : 'The'} ${over ? 'highest' : 'lowest'} is ${inText(next)} at ${next.text}.`] : []),
    ],
    winner: undefined,
  }
}

/** "How many items does a vendor have on average?" Groups are rarely alike, so the middle one stands beside the average. */
function perGroup(c: Ctx, s: Extract<Step, { kind: 'rank' }>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const m = s.measure
  const by = s.by as GroupId
  const names = groups(items, by).names
  const base = ranked(c, { ...s, measure: 'items', stat: 'count' }).rows.filter((x) => names[x.key])
  const hits = new Map((m === 'items' ? base : ranked(c, { ...s, stat: 'count' }).rows).map((x) => [x.key, x.value]))
  const values = base.map((x) => hits.get(x.key) ?? 0).sort((a, b) => a - b)
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length)
  const middle = values[values.length >> 1] ?? 0
  const uneven = middle < 0.6 * mean
  const cases = m === 'items' ? (de ? 'Positionen' : 'items') : say(measureWords(m).cases, lang)
  const [one, many] = [say(GROUP[by].one, lang), say(GROUP[by].many, lang)]
  const digits = (n: number) => (n < 10 ? f.dec(n) : f.int(n))
  const list = rank(c, { ...s, mean: undefined, stat: 'count' })
  return {
    ...list,
    headline: de
      ? r`Im Schnitt hat ein${eine(by)} ${one} ${digits(mean)} ${cases}${uneven ? r`, aber das täuscht: Die Hälfte der ${f.int(values.length)} ${many} hat höchstens ${f.int(middle)}` : ''}.`
      : r`On average ${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one} has ${digits(mean)} ${cases}${uneven ? r`, but that is misleading: half of the ${f.int(values.length)} ${many} have ${f.int(middle)} or fewer` : ''}.`,
    body: [list.headline],
    note: undefined,
  }
}

/** A ranking by number shows who is big, one by rate shows who is different. Each names the other. */
function otherView(c: Ctx, s: Extract<Step, { kind: 'rank' }>, first: Ranked, usual?: number): Rich[] {
  if (!isReason(s.measure) || s.least || s.than || s.over !== undefined || s.under !== undefined || s.top === 1 || !['vendor', 'area', 'type', 'flow', 'document', 'month'].includes(s.by)) return []
  const de = c.lang === 'de'
  const by = s.stat === 'share' ? 'count' : 'share'
  const min = floorFor(c, s.by, 'share', s.measure, s.min)
  const all = ranked(c, { ...s, stat: by }).rows.filter((x) => x.name && x.key >= 0)
  const rows = all.filter((x) => x.size >= min).sort((a, b) => b.value - a.value)
  const top = rows[0]
  if (!top?.value) return []
  if (by === 'count') return top.key === first.key ? [] : [de ? r`Nach Anzahl liegt ${inText(top)} vorn: ${top.text} Positionen.` : r`By number it is ${inText(top)}: ${top.text} items.`]
  if (top.key === first.key) return [de ? r`Auch bei der Quote liegt ${inText(first)} vorn: ${top.text} der Positionen.` : r`${inText(first)} also has the highest rate: ${top.text} of the items.`]
  const own = all.find((x) => x.key === first.key)
  const among = all.some((x) => x.size < min && x.value > top.value) ? (de ? ` unter ${say(GROUP[s.by].many, 'de')} mit mindestens ${c.f.int(min)} Positionen` : `, among ${say(GROUP[s.by].many, 'en')} with at least ${c.f.int(min)} items,`) : ''
  const best = de ? r`Gemessen an der Quote liegt${among} ${inText(top)} vorn: ${top.text} (${top.small}).` : r`By rate${among} it is ${inText(top)}: ${top.text} (${top.small}).`
  if (!own || usual === undefined) return [best]
  const mean = shown(c, s.measure, 'share', s.where)
  const size = own.value < usual * 0.98
  return [
    size
      ? de
        ? r`Das liegt vor allem an der Größe: Mit ${own.text} steht ${inText(first)} besser da als der Durchschnitt (${mean}). ${best}`
        : r`That is mostly size: at ${own.text}, ${inText(first)} is below the average of ${mean}. ${best}`
      : de
        ? r`Das sind ${own.text} der Positionen dort, der Durchschnitt liegt bei ${mean}. ${best}`
        : r`That is ${own.text} of its items; the average is ${mean}. ${best}`,
  ]
}

/** "How many vendors have ...?": the number of groups, and how much the biggest few hold. */
function howMany(c: Ctx, s: Extract<Step, { kind: 'rank' }>): Piece {
  const { lang, f, items } = c
  const de = lang === 'de'
  const { measure: m, where } = s
  const by = s.by as GroupId
  const names = groups(items, by).names
  const base = ranked(c, { ...s, measure: 'items', stat: 'count' }).rows.filter((x) => names[x.key])
  const rows = (m === 'items' ? base : ranked(c, { ...s, stat: 'count' }).rows.filter((x) => names[x.key] && x.value > 0)).sort((a, b) => b.value - a.value)
  const many = say(GROUP[by].many, lang)
  const scope = where.length ? ` ${inScope(where, lang)}` : ''
  const k = by === 'vendor' || by === 'area' ? concentration(items, isShare(m) ? m : 'problem', by, 0.5, where) : null
  const top = rows.slice(0, 3).flatMap((x, i): Rich => [...(i ? [i === Math.min(3, rows.length) - 1 ? (de ? ' und ' : ' and ') : ', '] : []), `${inText(x)} (`, ...x.text, ')'])
  const picture = rank(c, { ...s, many: undefined, exactly: undefined })
  if (m === 'items' && s.exactly) {
    const n = s.exactly
    const those = base.filter((x) => x.value === n)
    const all = base.reduce((a, x) => a + x.value, 0)
    return {
      ...picture,
      headline: de
        ? r`${f.int(those.length)} von ${f.int(base.length)} ${many}${scope} haben ${n === 1 ? 'nur eine einzige Position' : `genau ${f.word(n)} Positionen`}.`
        : r`${f.int(those.length)} of ${f.int(base.length)} ${many}${scope} have ${n === 1 ? 'only one item' : `exactly ${f.word(n)} items`}.`,
      body: [
        de
          ? r`Das sind ${f.pct(those.length / Math.max(1, base.length))} der ${many}, aber nur ${f.pct((those.length * n) / Math.max(1, all))} der Positionen.`
          : r`That is ${f.pct(those.length / Math.max(1, base.length))} of the ${many}, but only ${f.pct((those.length * n) / Math.max(1, all))} of the items.`,
      ],
      note: undefined,
    }
  }
  if (m === 'items')
    return {
      ...picture,
      headline: de ? r`Es sind ${f.int(rows.length)} ${many}${scope}.` : r`There are ${f.int(rows.length)} ${many}${scope}.`,
      body: rows.length ? [de ? r`Die meisten Positionen haben ${top}.` : r`The most items are with ${top}.`] : [],
      note: undefined,
    }
  const cases = say(measureWords(m).cases, lang)
  if (s.exactly === 0) {
    const hit = new Set(rows.map((x) => x.key))
    const none = base.filter((x) => !hit.has(x.key))
    const theirs = none.reduce((a, x) => a + x.value, 0)
    const tiny = none.filter((x) => x.value < 10).length
    return {
      ...picture,
      headline:
        m === 'problem'
          ? de ? r`${f.int(none.length)} von ${f.int(base.length)} ${say(GROUP[by].many, 'de')}${scope} hatten nie ein Problem.` : r`${f.int(none.length)} of ${f.int(base.length)} ${many}${scope} never had a problem.`
          : de ? r`Bei ${f.int(none.length)} von ${f.int(base.length)} ${say(GROUP[by].many, 'de')}${scope} gibt es keine ${cases}.` : r`${f.int(none.length)} of ${f.int(base.length)} ${many}${scope} have no ${cases}.`,
      body: none.length
        ? [
            de
              ? r`Zusammen kommen sie auf ${f.int(theirs)} Positionen (${f.pct(theirs / Math.max(1, base.reduce((a, x) => a + x.value, 0)))})${tiny > none.length / 2 ? `; ${f.int(tiny)} von ihnen haben weniger als zehn` : ''}.`
              : r`Together they have ${f.int(theirs)} items (${f.pct(theirs / Math.max(1, base.reduce((a, x) => a + x.value, 0)))})${tiny > none.length / 2 ? `; ${f.int(tiny)} of them have fewer than ten` : ''}.`,
          ]
        : [],
      note: undefined,
    }
  }
  return {
    ...picture,
    headline: de ? r`Bei ${f.int(rows.length)} von ${f.int(base.length)} ${say(GROUP[by].many, 'de')}${scope} gibt es ${cases}.` : r`${f.int(rows.length)} of ${f.int(base.length)} ${many}${scope} have ${cases}.`,
    body: [
      ...(k && rows.length > 3 ? [de ? r`Die Hälfte der ${shown(c, m, 'count', where)} Fälle kommt aber von nur ${f.int(k.count)}.` : r`But half of the ${shown(c, m, 'count', where)} cases come from only ${f.int(k.count)} of them.`] : []),
      ...(rows.length ? [de ? r`Ganz vorn: ${top}.` : r`The biggest: ${top}.`] : []),
    ],
    note: undefined,
  }
}


function nextAfterRank(c: Ctx, s: Extract<Step, { kind: 'rank' }>, name?: string): string[] {
  const { lang } = c
  if (name && (s.by === 'vendor' || s.by === 'area')) {
    const where: Filter = [{ by: s.by, is: [name] }]
    if (isSpan(s.measure)) return [askSlow(where, lang), ...asks(lang, 'waiting')]
    if (s.measure === 'items') return [askAbout(name, s.by, lang), ...asks(lang, 'first')]
    if (isReason(s.measure)) return [...followUp(c, s.measure, where).slice(0, 2), askHalf(s.measure, 'vendor', lang)]
  }
  return asks(lang, 'first', 'who')
}

/** The four problems side by side, by items and by order value. */
function problems(c: Ctx, s: Extract<Step, { kind: 'rank' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const { where } = s
  const mask = maskOf(c, where)
  const { rows, of, keep } = special(c, s, mask)
  rows.sort((a, b) => b.value - a.value)
  const byValue = items.value ? items.checks.map((k) => ({ k, v: run(items, { measure: k, stat: 'value', where }) })).sort((a, b) => b.v - a.v) : []
  const order = rows.map((x) => x.id.slice(6) as Check)
  const same = byValue.every((x, i) => x.k === order[i])
  const name = (x: Ranked) => say(measureWords(x.id.slice(6) as Check).topic, lang)
  const line = (x: Ranked, k: number): Rich => r`${name(x)} (${x.text}${k ? '' : de ? ' Positionen' : ' items'}, ${x.small})`
  const [top, ...others] = rows
  const many = isMany(order[0])
  const headline = de
    ? order[0] === 'changed'
      ? r`Am häufigsten ist Nacharbeit: ${top.text} Positionen (${top.small}) wurden nachträglich korrigiert.`
      : r`Am häufigsten ${many ? 'sind' : 'ist'} ${name(top)}: ${top.text} Positionen (${top.small}).`
    : order[0] === 'changed'
      ? r`Rework is the most common problem: ${top.text} items (${top.small}) were corrected after ordering.`
      : r`The most common problem ${many ? 'are' : 'is'} ${name(top)}: ${top.text} items (${top.small}).`
  const body: Rich[] = others.length ? [r`${de ? 'Dann folgen' : 'Then come'} ${joinRich(others.map(line), c)}.`] : []
  if (byValue.length) {
    const shares = byValue.flatMap((x, k): Rich => [...(k ? [', '] : []), `${say(measureWords(x.k).topic, lang)} `, shown(c, x.k, 'value', where, x.v)])
    body.push(
      de
        ? r`Gemessen am Bestellwert ${same ? 'bleibt die Reihenfolge gleich' : 'ändert sich die Reihenfolge'}: ${shares} des Gesamtwerts.`
        : r`By order value the order ${same ? 'stays the same' : 'changes'}: ${shares} of the total value.`,
    )
  }
  const slot = new Map(rows.map((x, k) => [x.key, k]))
  return {
    headline,
    body,
    note: items.source === 'file'
      ? [de ? 'Eine Position kann mehrere Probleme haben.' : 'One item can have several problems.']
      : [de ? 'Eine Position kann mehrere Probleme haben. Die Beträge in den Daten sind anonymisiert und keine Euro, deshalb stehen hier nur Anteile.' : 'One item can have several problems. The amounts in the data are anonymised and not euros, so only shares are shown.'],
    picture: barsPicture(c, rows.map((x) => ({ id: x.id, name: x.name, value: x.value, text: x.text, small: x.small })), (i) => (keep(i) ? (slot.get(of(i)) ?? -1) : -1), 'problem'),
    table: { head: [de ? 'Problem' : 'Problem', de ? 'Positionen' : 'Items', de ? 'Quote' : 'Rate', de ? 'Anteil am Bestellwert' : 'Share of order value'], rows: rows.map((x) => [[x.name], x.text, x.small, [f.pct(byValue.find((v) => `check:${v.k}` === x.id)?.v ?? 0)]]) },
    next: [askWhy(order[0], where, lang), ...asks(lang, 'first')],
  }
}

// ---- Who makes up half

export function half(c: Ctx, s: Extract<Step, { kind: 'half' }>): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const id: ShareId = isShare(s.measure) ? s.measure : 'problem'
  const k = concentration(items, id, s.by, s.part, s.where)
  const many = say(GROUP[s.by].many, lang)
  const cases = say(measureWords(id).cases, lang)
  if (s.top) return biggest(c, s, id, s.top)
  const total = groups(items, s.by).names.length
  const part = s.part === 0.5 ? (de ? 'die Hälfte' : 'half') : f.pct(s.part, 0)
  const scope = s.where.length ? ` ${inScope(s.where, lang)}` : ''
  const few = k.groups.slice(0, k.count)
  const { hit } = property(items, id)
  const mask = select(items, s.where)
  for (let i = 0; i < items.n; i++) mask[i] &= hit[i]
  const g = groups(items, s.by)
  const n = shown(c, id, 'count', s.where)
  const top = few.slice(0, 3)
  return {
    headline: de ? r`${cap(f.int(k.count))} von ${f.int(total)} ${s.by === 'vendor' ? 'Lieferanten' : many} machen ${part} aller Fälle aus.` : r`${f.int(k.count)} of ${f.int(total)} ${many} make up ${part} of all cases.`,
    body: [
      de
        ? r`Auf sie entfallen ${f.int(k.sum)} der ${n} ${theCases(id, lang)}${scope}. Ganz vorn: ${top.flatMap((x, i): Rich => [...(i ? [', '] : []), x.name, ' (', shown(c, id, 'count', [...s.where, { by: s.by as 'vendor', is: [x.name] }], x.hit), ')'])}.`
        : r`They hold ${f.int(k.sum)} of the ${n} ${cases}${scope}. The biggest: ${top.flatMap((x, i): Rich => [...(i ? [', '] : []), x.name, ' (', shown(c, id, 'count', [...s.where, { by: s.by as 'vendor', is: [x.name] }], x.hit), ')'])}.`,
      ...volumeText(c, s.by, few, k.sum / Math.max(1, k.total), s.where),
    ],
    picture: {
      build: (room) => halvesScene(items, room, mask, g.of, [
        { id: 'few', groups: few.map((x) => x.key) },
        { id: 'many', groups: k.groups.slice(k.count).map((x) => x.key) },
      ]),
      legend: legendOf(c, (i) => mask[i] > 0),
      labels: {
        few: { text: [`${f.int(k.count)} ${many}`], small: [`${f.int(k.sum)} ${de ? 'Fälle' : 'cases'}`] },
        many: { text: [`${f.int(k.groups.length - k.count)} ${many}`], small: [`${f.int(k.total - k.sum)} ${de ? 'Fälle' : 'cases'}`] },
      },
      alt: de
        ? `Zwei gleich große Felder: links ${f.int(k.count)} große Blöcke, rechts ${f.int(k.groups.length - k.count)} kleine. Jeder Block ist ein Lieferant, jeder Punkt ein Fall.`
        : `Two fields of the same size: ${f.int(k.count)} big blocks on the left, ${f.int(k.groups.length - k.count)} small ones on the right. Every block is one vendor, every dot one case.`,
    },
    next: [...(s.by === 'vendor' || s.by === 'area' ? [askMost(id, s.by, lang)] : []), askWhy(id, s.where, lang)],
  }
}

/** "What share comes from the five vendors with the most?" */
function biggest(c: Ctx, s: Extract<Step, { kind: 'half' }>, id: ShareId, top: number): Piece {
  const { items, lang, f } = c
  const de = lang === 'de'
  const k = concentration(items, id, s.by, 0.5, s.where)
  const few = k.groups.slice(0, top)
  const sum = few.reduce((a, x) => a + x.hit, 0)
  const many = say(GROUP[s.by].many, lang)
  const scope = s.where.length ? ` ${inScope(s.where, lang)}` : ''
  const cases = shown(c, id, 'count', s.where)
  const names = joinRich(few.map((x): Rich => [`${valueName(s.by as 'vendor', x.name, lang)} (`, shown(c, id, 'count', [...s.where, { by: s.by as 'vendor', is: [x.name] }], x.hit), ')']), c)
  const n = few.length
  return {
    headline: de
      ? r`${f.pct(sum / Math.max(1, k.total))} entfallen auf ${n === 1 ? 'den Spitzenreiter' : `die ${f.word(n)} ${many} mit den meisten Fällen`}: ${f.int(sum)} von ${cases} ${theCases(id, lang)}${scope}.`
      : r`${f.pct(sum / Math.max(1, k.total))} come from the ${n === 1 ? say(GROUP[s.by].one, lang) : `${f.word(n)} ${many}`} with the most: ${f.int(sum)} of ${cases} ${say(measureWords(id).cases, lang)}${scope}.`,
    body: [de ? r`Das sind ${names}.` : r`They are ${names}.`, ...volumeText(c, s.by, few, sum / Math.max(1, k.total), s.where)],
    picture: rank(c, { kind: 'rank', by: s.by, measure: id, stat: 'count', where: s.where, top: Math.max(n, 5) }).picture,
    next: [...(s.by === 'vendor' || s.by === 'area' ? [askMost(id, s.by, lang)] : []), askHalf(id, 'vendor', lang)],
  }
}

/** Big vendors have many cases because they have many items: their share of all items. */
export function volume(c: Ctx, by: GroupId, few: { key: number }[], cases: number, where: Filter): { share: number; usual: boolean } {
  const { of } = groups(c.items, by)
  const mask = select(c.items, where)
  const set = new Set(few.map((x) => x.key))
  let all = 0
  let own = 0
  for (let i = 0; i < c.items.n; i++) if (mask[i]) (all++, set.has(of[i]) && own++)
  const share = own / Math.max(1, all)
  return { share, usual: share >= 0.05 && cases / share < 1.25 }
}
function volumeText(c: Ctx, by: GroupId, few: { key: number }[], cases: number, where: Filter): Rich[] {
  const { share, usual } = volume(c, by, few, cases, where)
  if (share < 0.05) return []
  const p = c.f.pct(share, 0)
  return [
    c.lang === 'de'
      ? r`Auf dieselben entfallen aber auch ${p} aller Positionen. ${usual ? 'Es liegt also vor allem an ihrer Größe, nicht daran, dass sie schlechter arbeiten.' : 'Ihre Größe allein erklärt es also nicht.'}`
      : r`But the same ones also have ${p} of all items. ${usual ? 'So it is mostly their size, not that they work worse.' : 'So their size alone does not explain it.'}`,
  ]
}

// ---- A against B

/** "Packaging takes", but "items with rework take". */
const isOne = (where: Filter) => where.length === 1 && 'by' in where[0] && ['vendor', 'area', 'subarea'].includes(where[0].by) && where[0].is.length === 1 && !where[0].not

export function compare(c: Ctx, s: Extract<Step, { kind: 'compare' }>): Piece {
  const { lang, items, f } = c
  const de = lang === 'de'
  const m = s.measures[0]
  const stat: Stat = isSpan(m) ? (s.stat === 'mean' ? 'mean' : 'median') : 'share'
  const sides = s.sides.map((x) => {
    const where = [...s.where, ...x]
    return { where, own: x, name: scopeName(x, lang), one: isOne(x), value: run(items, { measure: m, stat, where }) }
  })
  const w = measureWords(m)
  const both = (values: Num[]): Rich => joinRich(sides.map((x, k): Rich => [values[k], ` ${inScope(x.own, lang)}`]), c)
  const all = both(sides.map((x) => shown(c, m, stat, x.where, x.value)))
  const high = sides.reduce((x, y) => (y.value > x.value ? y : x))
  const low = sides.reduce((x, y) => (y.value < x.value ? y : x))
  let headline: Rich
  // "Is A worse than B?" gets its yes or no first.
  const close = Math.abs(high.value - low.value) < 0.02 * high.value
  const good = m === 'clean' || m === 'paid'
  const truth = (sides[0].value > sides[1]?.value) !== good
  const yes = !s.claim || sides.length !== 2 || close ? '' : (s.claim === 'more') === truth ? (de ? 'Ja. ' : 'Yes. ') : de ? 'Nein. ' : 'No. '
  if (isSpan(m)) {
    const gap = Math.round(high.value - low.value)
    headline = de
      ? r`${yes}${cap(high.name)} ${high.one ? 'braucht' : 'brauchen'} länger: ${shown(c, m, stat, high.where, high.value)}, bei ${low.name} sind es ${shown(c, m, stat, low.where, low.value)}.`
      : r`${yes}${cap(high.name)} ${high.one ? 'takes' : 'take'} longer: ${shown(c, m, stat, high.where, high.value)} against ${shown(c, m, stat, low.where, low.value)} for ${low.name}.`
    if (gap < 1) headline = de ? r`Beide brauchen praktisch gleich lang: ${all}.` : r`Both take about the same time: ${all}.`
  } else
    headline = de
      ? r`${yes}${cap(say(w.title, lang))}: ${all}.`
      : r`${yes}${cap(say(w.title, lang))}: ${all}.`
  const body: Rich[] = []
  if (isSpan(m)) body.push([de ? `Verglichen wird der ${stat === 'mean' ? 'Durchschnitt' : 'Median'} ${say(w.topic, lang)}; der Unterschied beträgt ${f.dec(high.value - low.value)} Tage.` : `Measured as the ${stat === 'mean' ? 'average' : 'median'} ${say(w.topic, lang)}; the difference is ${f.dec(high.value - low.value)} days.`])
  else
    body.push(
      ...sides.map((x): Rich => (de ? r`${cap(x.name)}: ${happened(m, r`${countOf(c, m, x.where)} Positionen`, lang)}.` : r`${cap(x.name)}: ${countOf(c, m, x.where)} items ${say(w.did, lang)}.`)),
    )
  // "By how much?", "what factor?": the difference and how many times as much.
  if (sides.length === 2 && !close && low.value > 0) {
    const times = high.value / low.value
    const factor = times >= 1.5 ? (de ? `${f.dec(times)}-mal so ${isSpan(m) ? 'lange' : 'viel'}` : `${f.dec(times)} times as ${isSpan(m) ? 'long' : 'high'}`) : ''
    if (isSpan(m)) factor && body.push([de ? `Das ist ${factor}.` : `That is ${factor}.`])
    else body.push([de ? `Der Unterschied beträgt ${f.dec(100 * (high.value - low.value))} Prozentpunkte${factor ? `, also ${factor.replace('viel', 'hoch')}` : ''}.` : `The difference is ${f.dec(100 * (high.value - low.value))} percentage points${factor ? `, or ${factor}` : ''}.`])
  }
  for (const other of s.measures.slice(1)) {
    const values = both(sides.map((x) => shown(c, other, isSpan(other) ? 'median' : 'share', x.where)))
    body.push(r`${cap(say(measureWords(other).title, lang))}: ${values}.`)
  }
  const masks = sides.map((x) => select(items, x.where))
  const prop = isShare(m) ? property(items, m) : null
  const groupOf = (i: number) => (prop && !prop.hit[i] ? -1 : masks.findIndex((k) => k[i]))
  return {
    headline,
    body,
    picture: barsPicture(c, sides.map((x, k) => ({ id: `side:${k}`, name: cap(x.name), value: x.value, text: [shown(c, m, stat, x.where, x.value)] })), groupOf, isSpan(m) || m === 'problem' ? 'problem' : paint(items, m)),
    next: [isSpan(m) ? askSlow(high.where, lang) : askWhy(m, high.where, lang), ...asks(lang, 'first')],
  }
}

// ---- One vendor or area at a glance, against the rest

const STANDS_OUT: Record<Check, [string, string]> = {
  changed: ['rework', 'ist aber die Nacharbeit'],
  early: ['invoices before the order', 'sind aber Rechnungen vor der Bestellung'],
  duties: ['segregation of duties', 'ist aber die fehlende Funktionstrennung'],
  prepaid: ['payments before the goods receipt', 'sind aber Zahlungen vor dem Wareneingang'],
}

export function profile(c: Ctx, s: Extract<Step, { kind: 'profile' }>): Piece {
  const { lang, items, f } = c
  const de = lang === 'de'
  const { where } = s
  const mask = select(items, where)
  const n = mask.reduce((a, b) => a + b, 0)
  const name = scopeName(where, lang)
  const list = (['problem', ...items.checks] as ShareId[]).map((m) => {
    const inside = share(items, m, mask)
    const all = share(items, m)
    const outside = { hit: all.hit - inside.hit, base: all.base - inside.base }
    const k = rate(outside) ? rate(inside) / rate(outside) : 1
    return { m, inside, outside, k }
  })
  const worse = list.filter((x) => x.m !== 'problem' && x.k > 1.25 && x.inside.hit >= 5).sort((a, b) => b.k - a.k)
  const better = list.filter((x) => x.m !== 'problem' && x.k < 0.85 && x.inside.base >= 5).sort((a, b) => a.k - b.k)
  const problem = list[0]
  const about = (x: (typeof list)[number]): Rich => {
    const w = measureWords(x.m)
    return de
      ? r`${say(w.topic, lang)} ${shown(c, x.m, 'share', where)} (${shown(c, x.m, 'count', where)} ${x.inside.hit === 1 ? 'Position' : 'Positionen'}, sonst ${f.pct(rate(x.outside))})`
      : r`${say(w.topic, lang)} ${shown(c, x.m, 'share', where)} (${shown(c, x.m, 'count', where)} ${x.inside.hit === 1 ? 'item' : 'items'}, elsewhere ${f.pct(rate(x.outside))})`
  }
  const join = (xs: typeof list): Rich => xs.flatMap((x, k) => [...(k ? ['; '] : []), ...about(x)])
  const side = problem.k > 1.05 ? (de ? 'schlechter da als' : 'worse than') : problem.k < 0.95 ? (de ? 'besser da als' : 'better than') : de ? 'ungefähr so da wie' : 'about as well as'
  // Fine as a whole, but far off on one point: that point belongs into the first sentence.
  const mixed = worse.length > 0 && problem.k <= 1.05
  const rest = restName(where, lang)
  // "Packaging does", but "items ordered in March do".
  const one = isOne(where)
  const but = mixed ? (de ? ` Auffällig ${STANDS_OUT[worse[0].m as Check][1]}.` : ` But ${one ? 'it stands' : 'they stand'} out on ${STANDS_OUT[worse[0].m as Check][0]}.`) : ''
  const headline = de
    ? r`Insgesamt ${one ? 'steht' : 'stehen'} ${name} ${side} der Rest: ${shown(c, 'problem', 'share', where)} der ${shown(c, 'items', 'count', where)} Positionen haben ein Problem, sonst sind es ${f.pct(rate(problem.outside))}.${but}`
    : r`Overall, ${name} ${one ? 'does' : 'do'} ${side} the rest: ${shown(c, 'problem', 'share', where)} of the ${shown(c, 'items', 'count', where)} items have a problem, against ${f.pct(rate(problem.outside))} elsewhere.${but}`
  const body: Rich[] = []
  if (worse.length) body.push(de ? r`Deutlich häufiger als sonst: ${join(worse)}.` : r`Clearly more often than elsewhere: ${join(worse)}.`)
  if (better.length) body.push(de ? r`Seltener als sonst: ${join(better)}.` : r`Less often than elsewhere: ${join(better)}.`)
  const same = list.filter((x) => x.m !== 'problem' && !worse.includes(x) && !better.includes(x) && x.inside.base > 0)
  if (same.length && !mixed) body.push(de ? r`Im üblichen Rahmen: ${join(same)}.` : r`Within the usual range: ${join(same)}.`)
  if (items.times) {
    const inside = run(items, { measure: 'order_paid', stat: 'median', where })
    if (inside === inside) body.push(de ? r`Von der Bestellung bis zur Zahlung dauert es dort ${shown(c, 'order_paid', 'median', where, inside)}, im ganzen Unternehmen ${shown(c, 'order_paid', 'median')} (Median).` : r`Order to payment takes ${shown(c, 'order_paid', 'median', where, inside)} there, ${shown(c, 'order_paid', 'median')} in the whole company (median).`)
  }
  return {
    headline,
    body,
    note: fewNote(c, n),
    picture: fieldPicture(c, 'problem', where),
    table: {
      head: [de ? 'Kennzahl' : 'Measure', cap(name), cap(rest)],
      rows: list.map((x) => [[say(measureWords(x.m).title, lang)], [shown(c, x.m, 'share', where)], [f.pct(rate(x.outside))]]),
    },
    next: worse.length ? [askWhy(worse[0].m, where, lang), askFix(worse[0].m, where, lang)] : [askAverage('problem', lang), ...asks(lang, 'who')],
  }
}

