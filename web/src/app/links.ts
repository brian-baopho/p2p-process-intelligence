// Addresses. Every scene and every question has a link that can be sent to somebody. Links from
// version 2 (#process, #vendors?vendor=..., filters by area, rule and month) keep working: each
// opens the answer that shows the same thing.

import { ASK, askMost } from '../answer/questions.ts'
import type { Plan, Step } from '../answer/types.ts'
import { inScope } from '../answer/phrases.ts'
import { cap, measureWords, say, type Pair } from '../answer/words.ts'
import type { Filter } from '../engine/select.ts'
import { SCENES, type SceneId } from '../story/opening.ts'
import type { Lang } from '../text/format.ts'
import { named } from '../text/names.ts'

export type Target =
  | { scene: SceneId; file?: boolean }
  | { question: string }
  /** An old link: the plan is known, so nothing has to be understood. */
  | { question: string; plan: Plan }

const ISSUES = { rework: 'changed', invoice_before_po: 'early', sod: 'duties', paid_before_gr: 'prepaid' } as const

function filterOf(q: URLSearchParams): Filter {
  const where: Filter = []
  const areas = q.getAll('area')
  const flows = q.getAll('flow')
  if (areas.length) where.push({ by: 'area', is: areas })
  if (flows.length) where.push({ by: 'flow', is: flows })
  const month = /^\d{4}-\d{2}$/
  const [from, to] = [q.get('from'), q.get('to')]
  if (from && to && month.test(from) && month.test(to)) where.push({ ordered: [from, to] })
  return where
}

export function read(hash: string, lang: Lang): Target {
  const [name, query = ''] = hash.replace(/^#/, '').split('?')
  const q = new URLSearchParams(query)
  if (name === 'ask' && q.get('q')) return { question: q.get('q')! }
  if (name === 'log' || name === 'file') return { scene: 'line', file: true }
  if (name === 'about') return { scene: 'author' }
  const where = filterOf(q)
  const vendor = q.get('vendor')
  const old = (question: string, ...steps: Step[]): Target => ({ question: named(question, lang), plan: { steps } })
  const about = (f: Filter): Target => old(say([`How are things going ${inScope(f, lang)}?`, `Wie läuft es ${inScope(f, lang)}?`], lang), { kind: 'profile', where: f })
  if (name === 'vendors' && vendor) return about([...where, { by: 'vendor', is: [vendor] }])
  if (name === 'vendors') return where.length ? old(cap(`${askMost('problem', 'vendor', lang).replace(/\?$/, '')} ${inScope(where, lang)}?`), { kind: 'rank', by: 'vendor', measure: 'problem', stat: 'count', where }) : old(say(ASK.who as Pair, lang), { kind: 'rank', by: 'vendor', measure: 'problem', stat: 'count', where: [] })
  if (name === 'process') return where.length ? old(say([`How long does it take ${inScope(where, lang)}?`, `Wie lange dauert es ${inScope(where, lang)}?`], lang), { kind: 'time', where }) : old(say(ASK.long as Pair, lang), { kind: 'time', where: [] })
  if (name === 'controls') {
    const issue = q.get('issue') ?? 'rework'
    const m = issue === 'not_clean' ? 'problem' : (ISSUES[issue as keyof typeof ISSUES] ?? 'changed')
    if (where.length) {
      const title = say(measureWords(m).title, lang)
      return old(`${title} ${inScope(where, lang)}`, { kind: 'count', measure: m, stat: 'share', where }, { kind: 'why', measure: m, where })
    }
    return old(askMost(m, 'area', lang), { kind: 'rank', by: 'area', measure: m, stat: 'count', where: [] })
  }
  if (name === 'plan') return { scene: 'fix' }
  if (where.length) return about(where)
  return { scene: (SCENES as readonly string[]).includes(name) ? (name as SceneId) : 'line' }
}

export const linkTo = (show: { kind: 'scene'; id: SceneId } | { kind: 'asked'; question: string }): string =>
  show.kind === 'asked' ? `#ask?q=${encodeURIComponent(show.question)}` : show.id === 'line' ? '#' : show.id === 'fix' ? '#plan' : `#${show.id}`
