// What the app makes of the language model's reply: a plan, in a small vocabulary. The model
// never answers and never counts. Every word of the plan is checked here, and then the app counts
// for itself, so the worst a wrong plan can do is to answer another question, and the page shows
// how the question was read.

import { ABOUT, MISSING, TERMS } from '../answer/facts.ts'
import type { Plan, RankBy, Step } from '../answer/types.ts'
import { CHECKS, type Check, type Items } from '../data/items.ts'
import { isPercentile, isShare, isSpan, type Measure, type Stat } from '../engine/query.ts'
import type { Condition, Filter } from '../engine/select.ts'
import type { Fix } from '../engine/whatif.ts'
import { normal } from '../question/normal.ts'
import { shapeOf } from '../question/known.ts'
import { worst } from '../question/understand.ts'
import { REPLY, type By, type Reply, type What, type WireFilter, type WirePlan, type WireStep } from './prompt.ts'

const WHAT: Record<What, Measure> = {
  items: 'items',
  order_value: 'items',
  any_problem: 'problem',
  rework: 'changed',
  invoice_before_order: 'early',
  one_person_two_jobs: 'duties',
  paid_before_goods: 'prepaid',
  went_through_without_problem: 'clean',
  paid: 'paid',
  unpaid: 'unpaid',
  payment_blocked: 'blocked',
  price_changed: 'step:Change Price',
  quantity_changed: 'step:Change Quantity',
  goods_receipt_cancelled: 'step:Cancel Goods Receipt',
  invoice_cancelled: 'step:Cancel Invoice Receipt',
  item_deleted: 'step:Delete Purchase Order Item',
  same_person_orders_and_receives: 'rule:1',
  same_person_orders_and_approves: 'rule:2',
  same_person_books_and_pays_invoice: 'rule:4',
  days_order_to_payment: 'order_paid',
  days_order_to_goods: 'order_goods',
  days_goods_to_invoice: 'goods_booked',
  days_invoice_to_payment: 'booked_paid',
}
const PROBLEMS: Partial<Record<string, Check | 'any'>> = { rework: 'changed', invoice_before_order: 'early', one_person_two_jobs: 'duties', paid_before_goods: 'prepaid', any_problem: 'any' }
/** What happened to an item, or did not. */
const STATES: Record<string, Extract<Condition, { step: string }>> = {
  price_changed: { step: 'Change Price' },
  quantity_changed: { step: 'Change Quantity' },
  goods_receipt_cancelled: { step: 'Cancel Goods Receipt' },
  invoice_cancelled: { step: 'Cancel Invoice Receipt' },
  payment_blocked: { step: 'Remove Payment Block' },
  item_deleted: { step: 'Delete Purchase Order Item' },
  goods_receipt: { step: 'Record Goods Receipt' },
  no_goods_receipt: { step: 'Record Goods Receipt', not: true },
  with_requisition: { step: 'Create Purchase Requisition Item' },
  without_requisition: { step: 'Create Purchase Requisition Item', not: true },
}

const BY: Record<By, RankBy> = {
  spend_area: 'area',
  vendor: 'vendor',
  sub_area: 'subarea',
  item_type: 'type',
  invoice_check: 'flow',
  month: 'month',
  weekday: 'weekday',
  waiting_time: 'wait',
  kind_of_problem: 'check',
  kind_of_change: 'step',
  duties_rule: 'rule',
}

/** "explain_term" with the name of a measure instead of a term. */
const TERM: Partial<Record<What, string>> = { any_problem: 'problem', rework: 'rework', invoice_before_order: 'early', one_person_two_jobs: 'duties', paid_before_goods: 'prepaid', went_through_without_problem: 'clean', payment_blocked: 'block' }

/** The name as the data writes it, or undefined if there is no such name. */
function nameIn(all: string[], said: string): string | undefined {
  const key = (s: string) => normal(s).replace(/[^a-z0-9]/g, '')
  const want = key(said)
  if (!want) return undefined
  const exact = all.find((n) => key(n) === want)
  if (exact) return exact
  // "550" for vendorID_0550.
  const digits = said.match(/\d+/)?.[0]
  if (digits && (digits.length > 2 || /vendor|supplier|lieferant/i.test(said))) {
    const same = all.filter((n) => n.match(/\d+$/) && +n.match(/\d+$/)![0] === +digits)
    if (same.length === 1) return same[0]
  }
  const close = all.filter((n) => n && (key(n).startsWith(want) || want.startsWith(key(n))))
  return close.length === 1 ? close[0] : undefined
}

class Unknown extends Error {}

const MONTHS = /^(20\d\d)-(0[1-9]|1[0-2])(?: *(?:\.\.|to|bis|-|–) *(?:(20\d\d)-)?(?:20)?(0[1-9]|1[0-2]))?$/
/** "2018-11" and later: these orders are not finished when the log ends. */
const UNRIPE = '2018-09'
const WAITED = /^waited (over|under|more than|less than) (\d+)/
/** "biggest 5 vendors", "top_3_vendors", "worst spend area" */
const TOP = /^(top|worst|biggest|largest|best)?[ _]*(\d+)?[ _]*(?:(worst|biggest|largest)[ _]+)?(vendors?|suppliers?|spend[ _]areas?|areas?)$/i

/** One entry of `where`: a month, a problem, a waiting time, or a name out of the data. */
function conditionOf(said: string, items: Items, m: Measure): Condition | null {
  const except = /^(?:not|without|except|no) /i.test(said)
  const text = said.replace(/^(?:not|without|except|no) /i, '').trim()
  const not = except ? { not: true } : {}
  const month = text.match(MONTHS)
  // The rest of the year cannot be written as one stretch of time; the comparison knows what is meant.
  if (month && except) return null
  if (month) return { ordered: [`${month[1]}-${month[2]}`, `${month[3] ?? month[1]}-${month[4] ?? month[2]}`] }
  const waited = text.toLowerCase().match(WAITED)
  if (waited) return { took: 'order_goods', days: /over|more/.test(waited[1]) ? [+waited[2], Infinity] : [0, +waited[2]] }
  const word = text.toLowerCase().replace(/[ -]+/g, '_')
  const size = word.match(/^(?:class_)?([abc])(?:_(?:vendors?|suppliers?|lieferante?n?|class))?$/)
  if (size) return { by: 'class', is: [size[1].toUpperCase()], ...not }
  if (/^(?:un)?paid$/.test(word)) return { paid: (word === 'paid') !== except }
  const request = word.match(/^(with_|without_)?(?:purchase_)?(?:requisitions?|banf)$/)
  if (request) return { step: 'Create Purchase Requisition Item', ...((request[1] === 'without_') !== except ? { not: true } : {}) }
  if (Object.hasOwn(PROBLEMS, word)) return { check: PROBLEMS[word]!, ...not }
  if (/^(?:no_problem|went_through_without_problem)$/.test(word)) return { check: 'any', not: true }
  if (Object.hasOwn(STATES, word)) return except ? { step: STATES[word].step, ...(STATES[word].not ? {} : { not: true }) } : { ...STATES[word] }
  const top = text.match(TOP)
  if (top && (top[1] || top[3])) {
    const by = /^(?:v|s[u])/i.test(top[4]) ? 'vendor' : 'area'
    const how = (top[3] ?? top[1]).toLowerCase()
    const count = Math.min(20, Math.max(1, +(top[2] ?? 1)))
    const is = worst(items, how === 'biggest' || how === 'largest' ? 'items' : m === 'items' || isSpan(m) ? 'problem' : m, by, count, [])
    return { by, is, ...not }
  }
  // A word of the plan itself in the wrong place narrows nothing down.
  if (/^(?:all|everything|share|count|median|as|by|and|average|at_least|\d{1,2}|company|whole company|vendors?|vendorid|spend areas?|item types?|months?)$/i.test(text) || /^[a-z]+(?:_[a-z0-9]+)+$/.test(text)) return null
  for (const by of ['area', 'vendor', 'type', 'subarea'] as const) {
    const name = nameIn(items.dims[by]?.names ?? [], text)
    if (name !== undefined) return { by, is: [name], ...not }
  }
  throw new Unknown(text)
}

function filterOf(w: WireFilter | undefined, items: Items, m: Measure = 'problem'): Filter {
  const out: Condition[] = []
  const list = Array.isArray(w) ? w.slice(0, 6).map(String) : []
  for (const [k, word] of list.entries()) {
    if (/^(?:not|without)$/i.test(word.trim())) continue
    // ["not", "Packaging"] instead of ["not Packaging"].
    const said = /^(?:not|without)$/i.test(list[k - 1]?.trim() ?? '') ? `not ${word}` : word
    const x = conditionOf(said, items, m)
    if (!x || out.some((o) => JSON.stringify(o) === JSON.stringify(x))) continue
    // Two areas side by side mean either of them.
    const same = 'by' in x && out.find((o): o is Extract<Condition, { by: unknown }> => 'by' in o && o.by === x.by && !!o.not === !!x.not)
    // "January and February, April to December": no order lies in both, so it means all of it.
    const time = 'ordered' in x && out.find((o): o is Extract<Condition, { ordered: unknown }> => 'ordered' in o)
    if (time) time.ordered = [[time.ordered[0], x.ordered[0]].sort()[0], [time.ordered[1], x.ordered[1]].sort()[1]]
    else if (same) same.is = [...new Set([...same.is, ...(x as typeof same).is])]
    else out.push(x)
  }
  // "All spend areas" is no filter.
  return out.filter((x) => !('by' in x) || x.by === 'class' || x.is.length < items.dims[x.by]!.names.filter(Boolean).length - 1)
}

const whatOf = (check: Check) => (Object.keys(PROBLEMS) as What[]).find((k) => PROBLEMS[k] === check)!

const leadOf = (m: Measure): Measure => (m === 'items' || isSpan(m) || m === 'clean' || m === 'unpaid' ? 'problem' : m)

const SOLVE = / (?:solv\w*|fix\w*|stop\w*|remov\w*|loes\w*|geloest|abstell\w*|beheb\w*|beseitig\w*|angeh\w*|clean\w*|sauber) /
const MONEY = / (?:money|euros?|eur|dollars?|cash|cost\w*|kost\w*|spend\w*|spent|ausgaben|ausgegeben|savings?|save\w*|spar\w*|ersparnis|geld|budget|umsatz|worth|wert|teuer|expensive|profit|gewinn|roi|value|loss|verlust|betrag|betraege|amounts?|skonto|discounts?) /

/** "Why do the rates add up to more than 20%?" */
const SUM = / (?:add\w*|sum\w*|total\w*|summ\w*|ergeb\w*|ergib\w*|addier\w*|zusammen|insgesamt) /
/** Questions about somebody, not about a place in the data. */
const SOMEBODY = / (?:which|what|who|whose|name|names|best|worst|welche[rsnm]?|wer|wessen|namen?|beste[rsn]?|schlechteste[rsn]?) (?:[a-z']+ ){0,3}(?:buyers?|purchasers?|employees?|colleagues?|clerks?|staff|coworkers?|einkaeufer(?:in|innen|s|n)?|mitarbeiter(?:in|innen|s|n)?|kolleg(?:e|en|in|innen)|sachbearbeiter(?:in|innen|s|n)?|beschaeftigten?) /

/** "at_least 80%" among the conditions is a limit for the groups, not a condition for the items. */
const LIMIT = /^(at[_ ]least|over|above|more than|min(?:imum)?|under|below|less than|at[_ ]most|max(?:imum)?)[_ ]*(\d+(?:\.\d+)?) *(%|percent|items)?$/i
function limits(w: WireStep): WireStep {
  if (!Array.isArray(w.where)) return w
  const out = { ...w, where: [...w.where] }
  for (const word of w.where) {
    const m = LIMIT.exec(String(word).trim())
    if (!m || !m[3]) continue
    out.where.splice(out.where.indexOf(word), 1)
    const low = /^(?:under|below|less|at[_ ]most|max)/i.test(m[1])
    if (/items/i.test(m[3]) && w.what !== 'items') low || (out.at_least ??= +m[2])
    else if (low) out.under ??= +m[2]
    else out.over ??= +m[2]
  }
  return out
}
/** "Who has the most ...?" counts cases, "who is worst?" compares rates. */
const MOST = / (?:most|biggest number|meisten?|am (?:haeufigsten|oeftesten)|how many|wie viele) /
const RATE = / (?:rates?|shares?|percent\w*|quoten?|anteile?|prozent\w*|highest|hoechsten?|likely|prone) /
/** The claim of "more mistakes than usual?" */
const MORE = / (?:more|higher|worse|mehr|hoeher|oefter|haeufiger|schlechter|schlimmer) /
const LESS = / (?:less|fewer|lower|better|weniger|niedriger|seltener|besser) /

type Checked = Extract<Condition, { check: unknown }>
const isCheck = (x: Condition): x is Checked => 'check' in x

/** Steps about the order value. It is only ever a share: who holds how much of it. */
function valueOf(w: WireStep, where: Filter): Step[] {
  if (w.do === 'concentration') return [{ kind: 'spend', part: 0.8, where }]
  if (w.do === 'sql') return [{ kind: 'sql', measure: 'items', stat: 'value', where }]
  if (w.do === 'trend') return [{ kind: 'spend', by: 'month', where }]
  const by = w.by && BY[w.by]
  if (by === 'check' || by === 'step' || by === 'rule') return [{ kind: 'rank', by: 'check', measure: 'problem', stat: 'value', where }]
  if (w.do === 'count' && !by) return [{ kind: 'spend', where }]
  return [{ kind: 'spend', by: by ?? 'vendor', where, ...(w.top && w.top > 1 ? { top: Math.min(20, w.top) } : {}), ...(w.least ? { least: true } : {}) }]
}

function stepOf(said: WireStep, items: Items, asked: string): Step[] {
  const w = limits(said)
  if (w.what && !Object.hasOwn(WHAT, w.what)) throw new Unknown(w.what)
  let m: Measure = WHAT[w.what ?? 'any_problem']
  let where = filterOf(w.where, items, m)
  // "Any problem among the reworked items" means the reworked items.
  const named = where.filter((x): x is Checked => isCheck(x) && !x.not && x.check !== 'any')
  // Two problems at once: one answer for each.
  if (m === 'problem' && named.length === 2 && (w.do === 'why' || w.do === 'count')) return named.flatMap((x) => stepOf({ ...w, what: whatOf(x.check as Check), where: w.where!.filter((y) => !Object.hasOwn(PROBLEMS, y)) }, items, asked))
  if (m === 'problem' && named.length === 1 && !['compare', 'profile', 'usual_paths', 'example', 'steps_per_item'].includes(w.do)) m = named[0].check as Check
  // "Share of reworked items among the reworked items" is always 100%.
  where = where.filter((x) => !(isCheck(x) && (x.check === m || (x.check === 'any' && m === 'problem'))) && !('step' in x && m === `step:${x.step}`))
  // A changed price is rework by definition: what is asked for is the number of these items.
  if (m === 'changed' && where.some((x) => 'step' in x && !x.not && x.step.startsWith('Change'))) m = 'items'
  if (w.what === 'order_value') return valueOf(w, where)
  const spread = w.as && isSpan(m) && w.as !== 'share' && w.as !== 'count' ? w.as : undefined
  const stat = (as = w.as): Stat => (isSpan(m) ? (spread ?? 'median') : m === 'items' ? (as === 'share' && where.length ? 'share' : 'count') : as === 'count' ? 'count' : 'share')
  switch (w.by && w.do === 'count' ? 'rank' : w.do) {
    case 'count':
      return [{ kind: 'count', measure: m, stat: stat(), where }]
    case 'rank': {
      const by = BY[w.by as By] ?? (/vendor|supplier|lieferant|kreditor/i.test(asked) ? 'vendor' : /month|monat/i.test(asked) ? 'month' : 'area')
      const top = w.top && w.top > 1 ? { top: Math.min(20, w.top) } : {}
      // "Above 20 percent" is a limit for the rate, not for the number of items.
      if (w.at_least && w.over === undefined && new RegExp(` ${w.at_least} (?:percent|prozent|%) `).test(asked)) [w.over, w.at_least] = [w.at_least, undefined]
      const min = w.at_least && w.at_least > 1 ? { min: w.at_least } : {}
      const how = m === 'items' ? 'count' : stat(w.as ?? (MOST.test(asked) && !RATE.test(asked) && w.over === undefined && w.under === undefined ? 'count' : 'share'))
      // A limit is said in percent, in days or in items.
      const limit = (x?: number) => (typeof x === 'number' && x > 0 ? (how === 'share' ? Math.min(1, x > 1 || Number.isInteger(x) ? x / 100 : x) : x) : undefined)
      const [over, under] = [limit(w.over), limit(w.under)]
      return [
        {
          kind: 'rank',
          by,
          measure: ['check', 'step', 'rule'].includes(by) && !isShare(m) ? 'problem' : m,
          stat: how,
          where,
          ...top,
          ...min,
          ...(w.least ? { least: true } : {}),
          ...(over !== undefined ? { over } : under !== undefined ? { under } : {}),
          ...(w.as === 'mean' && !isSpan(m) ? { mean: true } : {}),
        },
      ]
    }
    case 'compare': {
      const other = filterOf(w.against, items, m)
      // An item with a changed price always counts as a problem, so that says nothing. How long it took does.
      if (m === 'problem' && [...where, ...other].some((x) => 'step' in x && /^(?:Change|Cancel|Delete)/.test(x.step))) m = 'order_paid'
      // Two problems next to each other are a ranking of problems, not two groups of items.
      const kinds = [...where, ...other].filter(isCheck)
      if (m === 'problem' && kinds.length > 1 && where.some(isCheck) && other.some(isCheck)) return [{ kind: 'rank', by: 'check', measure: 'problem', stat: 'count', where: where.filter((x) => !isCheck(x)) }]
      // "Not Packaging" on one side only was meant for both.
      for (const [a, b] of [[where, other], [other, where]]) for (const x of a) if ('not' in x && x.not && 'by' in x && b.length && !b.some((y) => 'by' in y && y.by === x.by)) b.push(x)
      // Both groups in one list: "area": ["Packaging", "Sales"].
      const pair = where.find((x): x is Extract<Condition, { by: unknown }> => 'by' in x && !x.not && x.is.length > 1)
      if (!other.length && pair) return [{ kind: 'compare', measures: [m], sides: pair.is.slice(0, 4).map((name): Filter => [{ by: pair.by, is: [name] }]), where: where.filter((x) => x !== pair) }]
      // "The busiest month against the others" names no group, but it is about months.
      if (!where.length && !other.length) return /month/i.test(JSON.stringify([w.where, w.against])) ? [{ kind: 'rank', by: 'month', measure: m, stat: stat(), where }] : [{ kind: 'count', measure: m, stat: stat(), where }]
      // "More mistakes in March than usual?"
      const [month] = where.length ? where : other
      if ((!other.length || !where.length) && month && 'ordered' in month && isShare(m)) return MORE.test(asked) || LESS.test(asked) ? [{ kind: 'count', measure: m, stat: 'share', where: [month], yesNo: true, versus: LESS.test(asked) ? 'less' : 'more' }] : [{ kind: 'profile', where: [month] }]
      if (!other.length || !where.length) {
        // "Rework among the items paid too early, against all others"
        const [only, more] = where.length ? where : other
        const rest = !more && only && ('check' in only || 'by' in only || 'step' in only) ? ({ ...only, not: !only.not } as Condition) : null
        return m !== 'problem' && rest ? [{ kind: 'compare', measures: [m], sides: [[only], [rest]], where: [] }] : [{ kind: 'profile', where: where.length ? where : other }]
      }
      return [{ kind: 'compare', measures: [m], sides: [where, other], where: [] }]
    }
    case 'trend': {
      const months = where.find((x): x is Extract<Condition, { ordered: unknown }> => 'ordered' in x)?.ordered
      return [{ kind: 'trend', measure: m, where: where.filter((x) => !('ordered' in x)), ...(months && months[0] >= UNRIPE ? { focus: 'end' as const } : {}) }]
    }
    case 'time':
      return [{ kind: 'time', where, ...(isSpan(m) ? { span: m } : {}), ...(w.as === 'mean' || w.as === 'sd' || (w.as && isPercentile(w.as)) ? { stat: w.as } : {}) }]
    case 'sql':
      return [{ kind: 'sql', measure: m, stat: stat(), where }]
    case 'example':
      return [{ kind: 'example', where }]
    case 'surprise':
      return [{ kind: 'surprise' }]
    case 'steps_per_item':
      return [{ kind: 'events', where }]
    case 'automation':
      return [{ kind: 'automatic' }]
    case 'why':
      // "Price, quantity or a missing receipt?" are possible answers, not conditions.
      if (where.filter((x) => 'step' in x).length > 1) where = where.filter((x) => !('step' in x))
      return [{ kind: 'why', measure: isSpan(m) || m === 'unpaid' ? m : leadOf(m), where }]
    case 'concentration':
      return [{ kind: 'half', measure: leadOf(m), by: 'vendor', part: 0.5, where }]
    case 'overlap':
      return [{ kind: 'pairs', where: where.filter((x) => !isCheck(x)), ...(w.several ? { goal: SUM.test(asked) ? ('sum' as const) : ('several' as const) } : w.solve && SOLVE.test(asked) ? { goal: 'solve' as const } : {}) }]
    case 'what_if': {
      // "Everybody but the ten biggest": the vendors are gone, not only their problems.
      const [only] = w.measures ?? []
      const gone = w.measures?.length === 1 && only.stop === 'any_problem' && only.cut === undefined ? filterOf(only.where, items) : []
      if (gone.length && gone.every((x) => 'by' in x && x.not)) return [{ kind: 'count', measure: 'problem', stat: 'share', where: gone }]
      const fixes = (w.measures ?? []).flatMap((x): Fix[] => {
        const at = filterOf(x.where, items)
        const part = x.cut === 'average' ? { part: 'usual' as const } : typeof x.cut === 'number' && x.cut > 0 && x.cut < 100 ? { part: x.cut < 1 ? x.cut : x.cut / 100 } : {}
        if (x.stop === 'price_changed' || x.stop === 'quantity_changed') return [{ check: 'changed', where: at, steps: [STATES[x.stop].step], ...part }]
        if (x.stop === 'same_person_orders_and_receives') return [{ check: 'duties', where: [...at, { rule: 1 }], ...part }]
        const p = PROBLEMS[x.stop]
        return p === 'any' ? CHECKS.filter((check) => items.checks.includes(check)).map((check) => ({ check, where: at, ...part })) : p ? [{ check: p, where: at, ...part }] : []
      })
      return fixes.length ? [{ kind: 'fix', fixes, see: m === 'clean' ? 'clean' : 'problem', where: [] }] : [{ kind: 'first' }]
    }
    case 'best_measures':
      return [{ kind: 'first' }]
    case 'profile':
      return [where.some((x) => !('check' in x)) ? { kind: 'profile', where } : { kind: 'rank', by: 'check', measure: 'problem', stat: 'count', where: [] }]
    case 'usual_paths':
      return [{ kind: 'paths', where }]
    case 'explain_term': {
      const term = w.term && w.term in TERMS ? w.term : w.what && TERM[w.what]
      return term ? [{ kind: 'define', term }] : []
    }
    case 'about':
      return w.topic && w.topic in ABOUT ? [{ kind: 'about', topic: w.topic }] : w.topic && w.topic in MISSING ? [{ kind: 'missing', topic: w.topic }] : []
    case 'cannot':
      if (w.topic && !(w.topic in MISSING) && w.topic in ABOUT) return [{ kind: 'about', topic: w.topic }]
      return [{ kind: 'missing', topic: w.topic && w.topic in MISSING ? w.topic : 'outside', where }]
    default:
      return []
  }
}

/** The measures the app recognised in a question by itself, in the words of the plan. */
export function heardAs(measures: Measure[] = []): What[] {
  const words = Object.entries(WHAT) as [What, Measure][]
  return measures.flatMap((m) => words.filter(([, x]) => x === m || (m.startsWith('step:') && m.slice(5).split('|').some((s) => x === `step:${s}`))).map(([w]) => w)).filter((w) => w !== 'any_problem' && w !== 'items' && w !== 'order_value').slice(0, 5)
}

export interface Planned {
  plan: Plan
  reply: Reply
}

/** Which items a plan is about: "vendorID_0197", "in March", "with a changed price". */
const conditionsOf = (steps: Step[]): Condition[] =>
  steps.flatMap((s) => [
    ...('where' in s ? (s.where ?? []) : []),
    ...(s.kind === 'compare' ? s.sides.flat() : s.kind === 'gap' ? [...s.high, ...s.low] : s.kind === 'fix' ? s.fixes.flatMap((x) => x.where) : []),
  ])
const measuresOf = (steps: Step[]): string[] => steps.flatMap((s): (string | undefined)[] => (s.kind === 'compare' ? s.measures : 'measure' in s ? [s.measure] : [])).map((m) => (m === 'blocked' ? 'step:Remove Payment Block' : `${m}`))
const nameOf = (x: Condition) => ('step' in x ? `step:${x.step}` : JSON.stringify(x))
const about = (steps: Step[]) => steps.flatMap((s) => (s.kind === 'about' ? [s.topic] : []))

/**
 * Two readings of one question. The model knows better what is meant, the app knows its names:
 * a vendor, a month or a change that it found in the question may not get lost.
 */
function settle(own: Step[], theirs: Step[]): Step[] {
  if (theirs.every((s) => s.kind === 'compare' || s.kind === 'fix' || ('where' in s && s.kind !== 'missing'))) {
    const there = new Set([...conditionsOf(theirs).map(nameOf), ...measuresOf(theirs)])
    if (conditionsOf(own).some((x) => ('step' in x || 'ordered' in x || ('by' in x && x.by === 'vendor')) && !there.has(nameOf(x)))) return own
  }
  // The same kind of answer: the model may add a limit or a condition the app has missed.
  if (shapeOf({ steps: own }) === shapeOf({ steps: theirs })) return theirs.map((s, k) => ({ ...own[k], ...s }) as Step)
  // "Can one hire this person?" is not about the staff in the data, and "how good is their
  // German?" is a better reading than "about the author".
  const [mine, other] = [about(own), about(theirs)]
  if (mine.length && theirs.every((s) => (s.kind === 'missing' && s.topic === 'people') || (s.kind === 'about' && (s.topic === 'author' || s.topic === 'app'))) && !mine.some((t) => other.includes(t))) return own
  return theirs
}

/** Answers that need no explaining. */
const PLAIN = ['about', 'missing', 'sql', 'item', 'example']

/**
 * Checks the model's reply word by word. Null when it is not a plan this data can follow.
 * `own`: the plan of the app itself, if its answer went along to be checked.
 */
export function readPlan(raw: unknown, items: Items, question = '', own?: Plan): Planned | null {
  const w = raw as Partial<WirePlan> | null
  const reading = typeof w?.reading === 'string' ? w.reading.trim().slice(0, 160) : ''
  const said = reading ? { reading } : {}
  if (own && w?.fits === true) return { plan: { steps: own.steps, ...said }, reply: 'numbers' }
  if (!w || !Array.isArray(w.steps)) return null
  const asked = normal(question)
  const steps = w.steps.slice(0, 4).flatMap((s) => {
    if (!s || typeof s !== 'object') return []
    try {
      return stepOf(s, items, asked)
    } catch (e) {
      if (!(e instanceof Unknown)) throw e
      // A vendor that does not exist is worth an answer. Any other unknown name only makes
      // this step useless, not the others.
      return /^vendorID_\d+$/i.test(e.message) ? [{ kind: 'missing' as const, topic: 'nobody', name: e.message }] : []
    }
  })
  const seen = new Set<string>()
  let once = steps.filter((s) => !seen.has(JSON.stringify(s)) && seen.add(JSON.stringify(s)))
  // "Prices are not in the data" would be wrong next to an answer about changed prices.
  if (once.length > 1 && /"(?:price_changed)"/.test(JSON.stringify(w.steps))) once = once.filter((s) => !(s.kind === 'missing' && s.topic === 'price'))
  // "Paid" is no question about money.
  if (once.length > 1 && !MONEY.test(asked)) once = once.filter((s) => !(s.kind === 'missing' && s.topic === 'money'))
  // Two single measures side by side ask which one brings more.
  const fixes = once.filter((s) => s.kind === 'fix')
  if (fixes.length === 2 && fixes.every((s) => s.fixes.length === 1)) once = [{ kind: 'fix', fixes: fixes.flatMap((s) => s.fixes), see: 'problem', where: [], versus: true }, ...once.filter((s) => s.kind !== 'fix')]
  if (!once.length) return null
  // "Which of my buyers is slowest?" gets a ranking of areas, but first the reason why nobody is named.
  if (SOMEBODY.test(asked) && !once.some((s) => s.kind === 'missing' && s.topic === 'people')) once = [{ kind: 'missing', topic: 'people' }, ...once.filter((s) => s.kind !== 'about')].slice(0, 4) as Step[]
  if (own) once = settle(own.steps, once)
  const reply = REPLY.includes(w.reply as Reply) ? (w.reply as Reply) : 'numbers'
  return { plan: { steps: once, ...said }, reply: reply === 'explain' && once.every((s) => PLAIN.includes(s.kind)) ? 'numbers' : reply }
}
