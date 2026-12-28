// Two readings of one question: the app's own, word by word, and the language model's.
//
// Tests with several hundred questions showed who is right when: the app where it can explain
// every word, the model where words are left over. So the one with the better grounds leads, and
// the other may add what was missed. The model also makes slips that are easy to see: it mixes up
// "most" and "fewest", ranks areas instead of vendors, or drops a name. They are put right here,
// and where they show that it has misread the question, the app's own reading is used after all.

import type { Plan, RankBy, Step } from '../answer/types.ts'
import { isSpan } from '../engine/query.ts'
import type { Condition, Filter } from '../engine/select.ts'
import { normal } from '../question/normal.ts'
import type { Asks } from '../question/understand.ts'

/** What the app made of the question by itself. */
export interface Own {
  plan: Plan
  /** Nothing had to be guessed. */
  sure: boolean
  /** Words it could not explain. */
  lost: string[]
  asks?: Asks
  /** Its answer went along, for the model to check. */
  shown?: boolean
}

export interface Settled {
  steps: Step[]
  /** Names out of the question that the plan leaves out. */
  open: string[]
}
/** What had to be put right in the model's plan. */
interface Repaired extends Settled {
  slips: number
}

/** Steps that count something. The others explain, show or decline. */
const COUNTS = new Set<Step['kind']>(['count', 'rank', 'compare', 'gap', 'half', 'spend', 'trend', 'time', 'why', 'fix', 'first', 'profile', 'orders', 'paths', 'pairs', 'events', 'automatic', 'item', 'example'])
const counts = (s: Step) => COUNTS.has(s.kind)
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Which items a step is about, wherever it says so. */
export const conditionsOf = (s: Step): Condition[] => [
  ...('where' in s ? (s.where ?? []) : []),
  ...(s.kind === 'compare' ? s.sides.flat() : s.kind === 'gap' ? [...s.high, ...s.low] : s.kind === 'fix' ? s.fixes.flatMap((x) => x.where) : []),
]
const measuresOf = (s: Step): string[] => (s.kind === 'compare' ? s.measures : 'measure' in s && s.measure ? [s.measure] : [])

/** The same dimension: two areas, two stretches of time, the same step of the process. */
const alike = (a: Condition, b: Condition) => ('by' in a && 'by' in b && a.by === b.by) || ('ordered' in a && 'ordered' in b) || ('step' in a && 'step' in b && a.step === b.step)
const has = (list: Condition[], x: Condition) =>
  list.some((y) => same(x, y) || ('by' in x && 'by' in y && x.by === y.by && !!x.not === !!y.not && x.is.every((n) => y.is.includes(n))) || ('step' in x && 'step' in y && x.step === y.step && !!x.not === !!y.not))

/** Does `t` say everything `s` says, and perhaps more? */
function covers(t: Step, s: Step): boolean {
  if (t.kind !== s.kind) return false
  if (same(t, s)) return true
  if (s.kind === 'compare' || s.kind === 'fix' || s.kind === 'gap') return false
  const [a, b] = [s, t] as unknown as Record<string, unknown>[]
  for (const key of ['by', 'measure', 'stat', 'span', 'least', 'top', 'over', 'under', 'min', 'than', 'many', 'pick', 'goal', 'part', 'days', 'versus', 'after', 'claim', 'check', 'name', 'often', 'exactly', 'of', 'n', 'what', 'to']) if (a[key] !== undefined && !same(a[key], b[key])) return false
  // Another direction or another measure is another question, not the same one with more detail.
  if (b.least && !a.least) return false
  return conditionsOf(s).every((x) => has(conditionsOf(t), x))
}

/** The app leads: its own steps, with what the model adds to each of them, but no name that nobody has said. */
function refine(own: Step[], theirs: Step[], names: Condition[]): Step[] {
  const known = [...names, ...own.flatMap(conditionsOf)]
  const left = theirs.filter((t) => conditionsOf(t).every((x) => !('by' in x) || has(known, x)))
  return own.map((s) => {
    const k = left.findIndex((t) => covers(t, s))
    return k < 0 ? s : ({ ...s, ...left.splice(k, 1)[0] } as Step)
  })
}

/** Every name in the question belongs somewhere in the plan. */
function placeNames(steps: Step[], names: Condition[]): { steps: Step[]; open: Condition[]; slips: number } {
  const open: Condition[] = []
  let slips = 0
  let now = steps
  // "Without Packaging" names Packaging too: the model has understood which way it was meant.
  const found = (s: Step, x: Condition) => has(conditionsOf(s), x) || ('by' in x && !x.not && has(conditionsOf(s), { ...x, not: true })) || ('step' in x && (measuresOf(s).some((m) => m === `step:${x.step}` || (m === 'blocked' && x.step === 'Remove Payment Block')) || (s.kind === 'fix' && s.fixes.some((f) => f.steps?.includes(x.step)))))
  // "EC purchase orders" taken for the area "Enterprise Services": a name of the model that is not in the question.
  const guessed = (y: Condition) => 'by' in y && y.by !== 'class' && !has(names, y) && !names.some((x) => 'by' in x && x.by === y.by && x.is.some((n) => y.is.includes(n)))
  for (const x of names) {
    if (now.some((s) => found(s, x)) || !now.some(counts)) continue
    slips++
    const swap = 'by' in x && now.flatMap(conditionsOf).find((y) => guessed(y) && 'by' in y && (y.by !== 'vendor' || x.by === 'vendor'))
    let placed = false
    const put = (where: Filter): Filter => {
      if (swap && where.some((y) => same(y, swap))) {
        placed = true
        return where.map((y) => (same(y, swap) ? x : y))
      }
      if (swap || where.some((y) => alike(x, y))) return where
      placed = true
      return [...where, x]
    }
    const next = now.map((s): Step => {
      if (!counts(s)) return s
      if (s.kind === 'fix') return { ...s, fixes: s.fixes.map((f) => ({ ...f, where: put(f.where) })) }
      if (s.kind === 'compare') return swap && s.sides.flat().some((y) => same(y, swap)) ? { ...s, sides: s.sides.map(put) } : s.sides.flat().some((y) => alike(x, y)) ? s : { ...s, where: put(s.where) }
      // A ranking of vendors inside one vendor says nothing.
      if (s.kind === 'rank' && 'by' in x && x.by === s.by) return s
      return 'where' in s ? ({ ...s, where: put(s.where ?? []) } as Step) : s
    })
    if (placed) now = next
    else open.push(x)
  }
  return { steps: now, open, slips }
}

/** "More than 500 items" is no vendorID_0500: the app has read this number as something else. */
function invented(x: Condition, asks: Asks): boolean {
  if (!('by' in x) || x.by !== 'vendor' || x.is.length !== 1 || has(asks.names, x)) return false
  const number = String(+x.is[0].replace(/^\D*/, ''))
  return new RegExp(`(?:^|\\D)0*${number}(?:\\D|$)`).test(asks.text)
}

/** The model leads, but what the question says in so many words counts. */
function repair(said: Step[], asks: Asks | undefined): Repaired {
  if (!asks) return { steps: said, open: [], slips: 0 }
  let slips = 0
  const steps = said.map((s): Step => ('where' in s && s.where?.some((x) => invented(x, asks)) ? ({ ...s, where: s.where.filter((x) => !invented(x, asks)) } as Step) : s))
  const ranks = steps.filter((s) => s.kind === 'rank')
  const now = steps.map((s): Step => {
    if (s.kind !== 'rank') return s
    const out = { ...s }
    // "The fewest" and "the most" are easy to read, and still the model mixes them up at times.
    if (asks.least !== undefined && out.measure !== 'clean' && out.measure !== 'paid' && out.over === undefined && out.under === undefined) {
      if (!!out.least !== asks.least) slips++
      if (asks.least) out.least = true
      else delete out.least
    }
    if (ranks.length > 1) return out
    if (asks.top) out.top = asks.top
    const [by, ...others] = asks.groups
    if (by && !others.length && by !== out.by && !(['check', 'step', 'rule'] as RankBy[]).includes(by)) {
      out.by = by
      slips++
    }
    // "Vendors with more than 5,000 items": a limit for their size.
    if (asks.min && !out.min && out.over === undefined && out.under === undefined && !asks.over && !asks.below) {
      if (out.measure === 'items') Object.assign(out, { over: asks.min, stat: 'count' })
      else out.min = asks.min
    }
    if (out.stat === 'share' && !isSpan(out.measure) && out.over === undefined && out.under === undefined) {
      if (asks.over) out.over = asks.over
      else if (asks.below) out.under = asks.below
    }
    return out
  })
  const placed = placeNames(now, asks.names)
  return { steps: placed.steps, open: placed.open.flatMap(saidOf), slips: slips + placed.slips }
}
/** A name as it stands in the question, so that the page can say what it left out. */
const saidOf = (x: Condition): string[] => ('by' in x ? x.is.map((n) => normal(n).trim()) : [])

const about = (steps: Step[]) => steps.flatMap((s) => (s.kind === 'about' ? [s.topic] : []))
const nobodyNamed = (s: Step) => s.kind === 'missing' && s.topic === 'people'

export function settle(own: Own, theirs: Step[]): Settled {
  const mine = own.plan.steps
  // "Can one hire this person?" is not about the staff in the data, and "how good is their
  // German?" is a better reading than "about the author".
  const [a, b] = [about(mine), about(theirs)]
  if (own.sure && a.length && theirs.every((s) => nobodyNamed(s) || (s.kind === 'about' && (s.topic === 'author' || s.topic === 'app'))) && !a.some((t) => b.includes(t))) return { steps: mine, open: [] }
  const able = mine.some(counts)
  if (own.sure && (able || mine.some((s) => s.kind === 'define' || s.kind === 'sql'))) {
    const steps = refine(mine, theirs, own.asks?.names ?? [])
    // Whoever asks for a person has to hear first that nobody is named here.
    const who = theirs.find(nobodyNamed)
    return { steps: who && !steps.some(nobodyNamed) ? [who, ...steps].slice(0, 4) : steps, open: [] }
  }
  const { slips, ...mended } = repair(theirs, own.asks)
  return able && own.lost.length === 1 && slips ? { steps: mine, open: own.lost } : mended
}
