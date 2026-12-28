// What surrounds a question: which part of the company it is about, and which questions lead on.

import type { Items } from '../data/items.ts'
import type { Plan, Step } from '../answer/types.ts'
import { select, type Condition, type Filter } from '../engine/select.ts'
import type { Lang } from '../text/format.ts'
import { languageOf } from './language.ts'
import { closest } from './known.ts'
import { normal } from './normal.ts'
import { understand } from './understand.ts'

const filters = (s: Step): Filter[] => [
  ...('where' in s && s.where ? [s.where] : []),
  ...('sides' in s ? s.sides : []),
  ...('fixes' in s && s.fixes ? s.fixes.map((x) => x.where) : []),
]
const kindOf = (c: Condition): string | null => ('by' in c ? c.by : 'ordered' in c ? 'month' : 'check' in c ? 'check' : null)

/** The filter on the page gives way where the question says something else: "How is Sales doing?"
    while Packaging is on the page is about Sales, and "Which area ...?" compares all of them. */
export function lensFor(plan: Plan, lens: Filter, items: Items): Filter {
  const named = plan.steps.flatMap(filters).flat()
  const said = new Set(named.map(kindOf))
  for (const s of plan.steps) {
    if ('by' in s && s.by) said.add(s.by)
    if ('across' in s) said.add(s.across === 'quarter' ? 'month' : s.across)
    if (s.kind === 'trend' || (s.kind === 'shift' && !!s.from)) said.add('month')
  }
  const kept = lens.filter((c) => !said.has(kindOf(c)))
  // "Show me the process map for Packaging": a view of the app looks at that part of the company.
  if (plan.steps.length === 1 && plan.steps[0].kind === 'view' && plan.steps[0].where.length) return [...kept, ...plan.steps[0].where]
  if (!lens.length) return lens
  // A vendor that does not deliver to this part of the company: the question wins.
  const who = named.filter((c) => 'by' in c && !c.not)
  if (kept.length && who.length && !who.some((c) => select(items, [...kept, c]).includes(1))) return []
  return kept.length === lens.length ? lens : kept
}

const same = (a: Plan, b: Plan) => JSON.stringify(a.steps) === JSON.stringify(b.steps)

/** Leaves out what was just asked, also in other words. Without an answer the closest tested questions help more. */
export function leadOn(offered: string[], question: string, plan: Plan, items: Items, lang: Lang, company = true): string[] {
  const me = normal(question)
  const lost = plan.steps.some((s) => s.kind === 'missing' && s.topic === 'unknown')
  const all = lost ? [...closest(question, (languageOf(me) ?? lang) as Lang), ...offered] : offered
  return [...new Set(all)].filter((q) => normal(q) !== me && !same(understand(q, items, undefined, company).plan, plan))
}
