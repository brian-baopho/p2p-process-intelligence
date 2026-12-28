// From a plan to an answer. A question can have several parts; each part becomes its own piece
// with its own picture, told one after the other.

import { isSpan, partsFor, type Part } from '../engine/query.ts'
import type { Condition, Filter } from '../engine/select.ts'
import { cannot } from './cannot.ts'
import { first, fix, gap, surprise, why } from './causes.ts'
import { compare, count, half, profile, rank, type Piece } from './counts.ts'
import { about, define, example, item, missing, orders, paths } from './facts.ts'
import { write } from './letters.ts'
import { automatic, events, sql } from './log.ts'
import { before, cross, loyal, shift, size, versus, view, within, worth } from './cross.ts'
import { pairs } from './pairs.ts'
import { spend } from './spend.ts'
import { time, trend } from './times.ts'
import { NEEDS } from '../story/pages.ts'
import { halve, ofPart, plain } from '../text/rich.ts'
import type { Answer, Ctx, Plan, Step } from './types.ts'

export interface Told {
  question: string
  /** Said when the question could be read in more than one way. */
  reading?: string
  parts: Answer[]
  /** What came out on top in the last ranking, for questions like "and why there?". */
  winner?: Piece['winner']
}

export { context } from './kit.ts'

/** Counting or ranking "items by order value" is a question about the value. */
const byValue = (s: Step): Step =>
  (s.kind === 'rank' || s.kind === 'count') && s.measure === 'items' && s.stat === 'value'
    ? { kind: 'spend', where: s.where, ...(s.kind === 'rank' && s.by !== 'check' && s.by !== 'rule' && s.by !== 'step' ? { by: s.by, ...(s.top ? { top: s.top } : {}), ...(s.least ? { least: true } : {}) } : {}) }
    : s

/** Vendors compared inside a single vendor would be a list of one. What is left is how that one is doing. */
function insideOne(s: Step): Step {
  if (s.kind !== 'rank' && s.kind !== 'spend') return s
  const { by, where } = s
  if (!where.some((x) => ('by' in x && x.by === by && !x.not && x.is.length === 1) || ('ordered' in x && by === 'month' && x.ordered[0] === x.ordered[1]))) return s
  if (s.kind === 'spend') return { kind: 'spend', where }
  const m = s.measure
  if (isSpan(m)) return { kind: 'time', where, ...(m === 'order_paid' ? {} : { span: m }) }
  const inside = ({ problem: 'check', duties: 'rule', changed: 'step' } as const)[m as 'problem']
  return inside ? { kind: 'rank', by: inside, measure: m, stat: 'count', where } : { kind: 'count', measure: m, stat: m === 'items' ? 'count' : 'share', where }
}

export function make(c: Ctx, step: Step): Piece {
  const s = insideOne(byValue(step))
  const gap1 = cannot(c, s)
  if (gap1) return gap1
  switch (s.kind) {
    case 'count':
      return count(c, s)
    case 'rank':
      return rank(c, s)
    case 'compare':
      return compare(c, s)
    case 'gap':
      return gap(c, s)
    case 'half':
      return half(c, s)
    case 'spend':
      return spend(c, s)
    case 'trend':
      return trend(c, s)
    case 'time':
      return time(c, s)
    case 'why':
      return why(c, s)
    case 'fix':
      return fix(c, s)
    case 'first':
      return first(c, s)
    case 'profile':
      return profile(c, s)
    case 'orders':
      return orders(c, s)
    case 'paths':
      return paths(c, s)
    case 'pairs':
      return pairs(c, s)
    case 'sql':
      return sql(c, s)
    case 'events':
      return events(c, s)
    case 'automatic':
      return automatic(c)
    case 'surprise':
      return surprise(c)
    case 'item':
      return item(c, s)
    case 'example':
      return example(c, s)
    case 'define':
      return define(c, s)
    case 'about':
      return about(c, s)
    case 'missing':
      return missing(c, s)
    case 'write':
      return write(c, s)
    case 'view':
      return view(c, s)
    case 'cross':
      return cross(c, s)
    case 'shift':
      return shift(c, s)
    case 'before':
      return before(c, s)
    case 'versus':
      return versus(c, s)
    case 'size':
      return size(c, s)
    case 'within':
      return within(c, s)
    case 'worth':
      return worth(c, s)
    case 'loyal':
      return loyal(c, s)
  }
}

/** Stands for "the one that came out on top of the step before". */
export const WINNER = '*'
const fill = (where: Filter, w: Piece['winner']): Filter =>
  where.flatMap((x): Condition[] => ('by' in x && x.is.includes(WINNER) ? (w ? [{ by: w.by as 'vendor', is: [w.name] }] : []) : [x]))

/** A headline says one thing. What a long one adds becomes the first paragraph below it. */
function brief<T extends Answer>(a: T): T {
  if (plain(a.headline).length <= 110) return a
  const [first, rest] = halve(a.headline)
  return rest.length ? { ...a, headline: first, body: [rest, ...a.body] } : a
}

export function tell(c: Ctx, question: string, plan: Plan): Told {
  let winner: Piece['winner']
  const parts: Answer[] = []
  for (const s of plan.steps) {
    const step = structuredClone(s)
    if ('where' in step && step.where) step.where = fill(step.where, winner)
    if (step.kind === 'fix') step.fixes = step.fixes.map((x) => ({ ...x, where: fill(x.where, winner) }))
    if (step.kind === 'compare') step.sides = step.sides.map((x) => fill(x, winner))
    const piece = make(c, step)
    if (piece.winner) winner = piece.winner
    // Two halves of a question can lead to the same answer; it is told once.
    if (!parts.some((x) => plain(x.headline) === plain(piece.headline))) parts.push(brief(piece))
  }
  if (plan.euros && parts[0]) {
    const { headline, body } = parts[0]
    parts[0] = { ...parts[0], headline: [c.lang === 'de' ? 'In Euro lässt sich das nicht sagen: Die Beträge wurden vor der Veröffentlichung verändert.' : 'Euros cannot be given: the amounts were changed before the data was published.'], body: [headline, ...body] }
  }
  return { question, reading: plan.reading, parts: c.lens?.length ? parts.map(ofPart) : parts, winner }
}

/** Which data files must have arrived before a plan can be answered. */
export function needsOf(plan: Plan): Set<Part> {
  const out = new Set<Part>()
  const all = (...p: Part[]) => p.forEach((x) => out.add(x))
  for (const s of plan.steps) {
    if (s.kind === 'about' || s.kind === 'define') all('paths', 'times')
    else if (s.kind === 'missing') all('paths', 'times', ...(s.topic === 'money' ? (['values'] as const) : []))
    else all('paths', 'times')
    if (s.kind === 'orders' || s.kind === 'item' || s.kind === 'example' || s.kind === 'events' || s.kind === 'surprise' || (s.kind === 'define' && s.term === 'item')) all('steps')
    if (s.kind === 'size' || (s.kind === 'loyal' && !s.free)) all('steps')
    if (s.kind === 'worth') all('values')
    if (s.kind === 'view') all(...NEEDS[s.page])
    if (s.kind === 'write' && s.what === 'mail') all('steps')
    // "More than one goods receipt": how often a step was repeated comes with the steps.
    if (JSON.stringify(s).includes('"times":')) all('steps')
    if (s.kind === 'why' && !isSpan(s.measure)) all('steps')
    if ((s.kind === 'rank' && s.by === 'check') || s.kind === 'spend' || JSON.stringify(s).includes('"by":"class"')) all('values')
    if ((s.kind === 'rank' || s.kind === 'count' || s.kind === 'sql') && s.stat === 'value') for (const p of partsFor({ measure: s.measure, stat: s.stat, where: s.where })) out.add(p)
  }
  return out
}
