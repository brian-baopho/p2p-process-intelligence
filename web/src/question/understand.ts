// From a question to a plan the engine can work through. A question is cut into clauses, each
// clause is read on its own (said.ts), and what one clause leaves out ("and there?") is filled
// in from the one before. The result also says whether every word was understood: if not, the
// app asks the language model, or tells the visitor how it read the question.

import type { Check, DimensionId, Items } from '../data/items.ts'
import { groups, rate, share, shareBy, type GroupId, type ShareId, type SpanId } from '../engine/measure.ts'
import { isShare, isSpan, run, type Measure, type Stat } from '../engine/query.ts'
import { select, type Condition, type Filter } from '../engine/select.ts'
import type { Fix } from '../engine/whatif.ts'
import { WINNER } from '../answer/answer.ts'
import type { Claim, Plan, RankBy, Step } from '../answer/types.ts'
import { everyday, EVERYDAY_WORDS } from './everyday.ts'
import { exact } from './exact.ts'
import { CLAIM, CORE, PRAISE, SPECIAL, STEMS, STOP, VOCABULARY, WISHES, type GroupWord } from './lexicon.ts'
import { findNames, lengthIn, type Name } from './names.ts'
import { normal, spell } from './normal.ts'
import { read, type Said } from './said.ts'

/** The question asked before, for "and in Logistics?" or "why there?". */
export interface Before {
  plan: Plan
  /** What came out on top, if the answer was a ranking. */
  winner?: { by: GroupId; name: string }
  /** The last answer that counted something, if this one did not. */
  counted?: Before
}

const counts = (plan: Plan) => plan.steps.some((s) => 'where' in s && s.kind !== 'missing' && !(s.kind === 'write' && s.what === 'simple'))
/** An answer the way the next question can lean on it. "Who made this?" in between does not make the app forget what it was about. */
export const leanOn = (plan: Plan, winner?: Before['winner'], from?: Before): Before => ({ plan, winner, ...(from && !counts(plan) ? { counted: counts(from.plan) ? from : from.counted } : {}) })

/** What stands in a question word by word, whatever plan comes out of it. */
export interface Asks {
  /** The question in plain letters, see normal.ts. */
  text: string
  /** Vendors, areas, months and the like. */
  names: Filter
  groups: RankBy[]
  /** Only "the fewest" was said (true), or only "the most" (false). */
  least?: boolean
  top?: number
  /** "With more than 1,000 items" */
  min?: number
  /** "Above 20 percent", "below 5 percent" */
  over?: number
  below?: number
}

export interface Understood {
  /** What the words of the question name, whatever became of them. */
  heard?: Measure[]
  asks?: Asks
  plan: Plan
  /** One of the rules for questions with a shape of their own took it (exact.ts). */
  exact?: boolean
  /** True when every word is accounted for and nothing had to be guessed. */
  sure: boolean
  /** Words that nobody could explain. */
  lost: string[]
}

/** What a later clause or question can refer back to. */
interface Memory {
  where: Filter
  measure?: Measure
  step?: Step
  /** What the question before was limited to, without the winner it found. */
  scope?: Filter
  /** The step before found a winner ("which vendor ...?" - "and how often there?"). */
  winner?: 'vendor' | 'area'
}

const CHECKS: readonly Measure[] = ['changed', 'early', 'duties', 'prepaid']
const isCheck = (m: Measure): m is Check => CHECKS.includes(m)
/** Measures that say something went wrong, and which of the four problems they belong to. */
const checkOf = (m: Measure): Check | null => (isCheck(m) ? m : m.startsWith('step:') ? 'changed' : m.startsWith('rule:') ? 'duties' : null)
const isProblem = (m: Measure) => m === 'problem' || checkOf(m) !== null

// ---- Cutting a question into clauses

const ASKS =
  '(?:what|whats|how|which|who|whom|whose|why|where|when|is|are|does|do|did|would|will|can|could|should|was|wie|wieviele?|wer|wem|wo|wann|warum|wieso|weshalb|woran|womit|woher|welche\\w*|liegt|ist|sind|hat|haben|gibt|kann|koennen|sollten?|wuerde\\w*|waere\\w*|(?:in|at|for|from|with|by) (?:which|what)|(?:in|bei|aus|fuer|mit|von|um) welche\\w*|(?:ab|seit|bis) wann|(?:from|since|until) when|give|show|list|tell|write|zeig\\w*|nenn\\w*|schreib\\w*|gib|suppose|imagine|angenommen (?:,|wir|es|die|der|das|alle|niemand))'
const CUTS = [
  / \. /g,
  new RegExp(` , (?:(?:and|und|but|aber|sowie|oder|or|then|dann|so) )*(?=${ASKS} )`, 'g'),
  new RegExp(` (?:and|und|but|aber|sowie) (?=${ASKS} )`, 'g'),
  // "..., and over all items?", "..., und insgesamt?"
  / (?:, )?(?:and|und|sowie|as well as) (?=(?:(?:ueber|bei|von|fuer|in|across|over|for|of) (?:alle[nrs]?|all|every|das ganze|dem ganzen|die ganze|der ganzen|the whole|the entire) (?:positionen|bestellungen|items?|orders?|company|firma|unternehmen)|overall|in total|insgesamt|im ganzen unternehmen|everywhere else|elsewhere|sonst) )/g,
  // "..., und stammen sie aus SAP?"
  / (?:, )?(?:und|oder|aber) (?=(?:stammen|stammt|laeuft|laufen|kommt|kommen|dauert|dauern|setzt|gilt|gelten|passiert|passieren|macht|machen|zahlen|zahlt|bekommen|braucht|brauchen|steht|stehen|haengt|haengen|sinkt|sinken|steigt|steigen|wird|werden) (?:sie|es|das|die|der|er|man|wir|ich|da|dort|sich|alle) )/g,
  / (?:, )?(?=(?:if|wenn|falls|assuming) )/g,
  // "If we had no rework how many items would be left"
  / (?=(?:how many|how much|wie viele|wieviele|wie hoch) )/g,
]

function clauses(text: string): { text: string; at: number }[] {
  const cuts = new Set<number>([0])
  for (const re of CUTS) {
    for (const m of text.matchAll(re)) {
      const at = m.index + m[0].length - 1
      const before = text.slice(0, m.index + 1)
      // "what if", "and what would happen if": the condition belongs to its question word.
      if (/ (?:what|und|and|was|as|even|only|nur|auch) $/.test(before) && / (?:if|wenn) /.test(text.slice(at, at + 9))) continue
      // "rank them by how many", "do you know how many": not a new question.
      // "..., was die Zahlungssperren angeht" names the subject.
      if (/^ was (?:\S+ ){1,5}(?:angeht|betrifft|anbelangt)(?: |$)/.test(text.slice(at, at + 90))) continue
      if (/ (?:by|nach|and|und|,|know|weiss|tell me|sag mir|me|mir|of|von|for|fuer) $/.test(before) && m[0] === ' ') continue
      cuts.add(at)
    }
  }
  const list = [...cuts].sort((a, b) => a - b)
  return list
    .map((at, k) => ({ at, text: `${text.slice(at, list[k + 1] ?? text.length).trimEnd()} ` }))
    .filter((x) => /[a-z0-9·]/.test(x.text))
}

/**
 * "For services, how many ...", "... but only those with 500 items", "... if you leave X out":
 * a clause that only narrows something down belongs to its neighbour.
 */
function join(parts: Part[]) {
  const only = (p: Part) => {
    const s = p.said
    const asks = ['why', 'first', 'trend', 'summer', 'end', 'half', 'paths', 'orders', 'more', 'longest', 'shortest', 'profile', 'again', 'most', 'least', 'long', 'share', 'count'].some((f) => s.flags.has(f))
    return !asks && !s.define && !OR_NOT.test(p.text) && !s.measures.length && !p.groups.length && !s.topics.length && !s.beyond.length && !s.terms.length && !s.write && (s.names.length > 0 || s.amounts.min !== undefined || s.amounts.days !== undefined) && (!s.flags.has('whatif') || s.flags.has('without'))
  }
  const into = (a: Part, b: Part) => {
    const shift = b.at - a.at
    a.text = a.text.padEnd(shift) + b.text
    a.said.names = [...a.said.names, ...b.said.names.map((n) => ({ ...n, at: n.at + shift }))].sort((x, y) => x.at - y.at)
    for (const [f, at] of b.said.flags) if (f !== 'whatif' && !a.said.flags.has(f)) a.said.flags.set(f, at + shift)
    a.said.amounts = { ...b.said.amounts, ...a.said.amounts }
    a.said.lost.push(...b.said.lost)
  }
  for (let k = parts.length - 1; k > 0; k--) if (only(parts[k])) into(parts[k - 1], parts.splice(k, 1)[0])
  if (parts.length > 1 && only(parts[0]) && !parts[0].said.yesNo) into(parts[1], parts.splice(0, 1)[0])
  // "Was wäre, / wenn vendor X die Rechnung erst nach der Bestellung stellt?": the condition is the second half.
  for (let k = parts.length - 1; k > 0; k--) {
    const a = parts[k - 1]
    if (!/^ (?:, )?(?:wenn|falls|if) /.test(parts[k].text) || !/^ (?:und |and )?(?:was (?:waere|wuerde passieren|passiert|passiert dann|kaeme heraus)|what (?:would|will) (?:happen|change|it look like)|what happens) (?:, )?$/.test(a.text)) continue
    parts[k].said.flags.set('whatif', 0)
    parts.splice(k - 1, 1)
  }
}

// ---- What a clause is about

const sameKind = (a: Condition, b: Condition) => ('by' in a && 'by' in b && a.by === b.by) || ('ordered' in a && 'ordered' in b) || ('step' in a && 'step' in b && a.step === b.step)

function asksOf(text: string, parts: Part[], names: Name[]): Asks {
  const all = parts.map((p) => p.said)
  const flag = (...f: string[]) => all.some((s) => f.some((x) => s.flags.has(x)))
  const number = (k: 'top' | 'min' | 'over' | 'below') => all.map((s) => s.amounts[k]).find((x) => x)
  const [low, high] = [flag('least', 'shortest'), flag('most', 'longest')]
  return {
    text,
    names: filterOf(names),
    groups: [...new Set(parts.flatMap((p) => p.groups).flatMap((g) => GROUP_ID[g] ?? []))],
    ...(low === high ? {} : { least: low }),
    top: number('top'),
    min: number('min'),
    over: number('over'),
    below: number('below'),
  }
}

/** The names as one filter: two areas side by side mean either of them. */
function filterOf(names: Name[]): Filter {
  const out: Condition[] = []
  for (const { cond } of names) {
    const old = out.find((x): x is Extract<Condition, { by: unknown }> => 'by' in x && 'by' in cond && x.by === cond.by && !!x.not === !!cond.not)
    if (old && 'by' in cond) {
      if (!old.is.includes(cond.is[0])) old.is = [...old.is, ...cond.is]
    } else if (!out.some((x) => JSON.stringify(x) === JSON.stringify(cond))) out.push(structuredClone(cond))
  }
  return out
}

const merge = (a: Filter, b: Filter): Filter => [...a.filter((x) => !b.some((y) => sameKind(x, y))), ...b]

function whereOf(s: Said): Filter {
  const without = s.flags.get('without')
  if (without === undefined || !s.names.length) return filterOf(s.names)
  // "without vendor X" rules out what follows; "leave vendor X out" what stands before.
  const after = s.names.filter((n) => n.at > without)
  const out = after.length ? after : s.names
  return filterOf(s.names.map((n) => (out.includes(n) && 'by' in n.cond ? { ...n, cond: { ...n.cond, not: true } } : n)))
}

/** "spend area Packaging", "the Packaging team": the word next to a name asks for no ranking. */
function realGroups(s: Said, text: string): GroupWord[] {
  const out: GroupWord[] = []
  for (const { g, at } of s.groups) {
    const near = s.names.some((n) => {
      const by = 'by' in n.cond ? n.cond.by : 'month'
      if (by !== g && !(g === 'area' && by === 'subarea')) return false
      const a = Math.min(n.at, at)
      const b = Math.max(n.at, at)
      return text.slice(a, b).trim().split(' ').length <= 2
    })
    if (!near && !out.includes(g)) out.push(g)
  }
  return out
}

/** Skills somebody may ask about, as they are written after normalising, and their proper names. */
const SKILLS: Record<string, string> = {
  sql: 'SQL', python: 'Python', excel: 'Excel', 'power bi': 'Power BI', powerbi: 'Power BI', dax: 'DAX', dbt: 'dbt', duckdb: 'DuckDB', bpmn: 'BPMN', 'process mining': 'Process Mining', git: 'Git',
  tableau: 'Tableau', celonis: 'Celonis', java: 'Java', javascript: 'JavaScript', typescript: 'TypeScript', react: 'React', abap: 'ABAP', vba: 'VBA', r: 'R', snowflake: 'Snowflake', databricks: 'Databricks', qlik: 'Qlik', looker: 'Looker',
}
const SKILL = new RegExp(` (${Object.keys(SKILLS).filter((x) => x !== 'r').join('|')}) `)

/** "What is a vendor?", and nothing else: the everyday words of purchasing. */
const PLAIN_TERMS: Record<string, string> = {
  vendor: 'vendor', supplier: 'vendor', lieferant: 'vendor', invoice: 'invoice', bill: 'invoice', rechnung: 'invoice', payment: 'p2p', zahlung: 'p2p',
  order: 'item', 'purchase order': 'item', po: 'item', bestellung: 'item', item: 'item', position: 'item', bestellposition: 'item', 'order item': 'item', 'line item': 'item',
}
const PLAIN = new RegExp(`^ (?:what is|what are|whats|define|explain|was ist|was sind|was bedeutet|was heisst|erklaer\\w*)(?: (?:an?|the|ein|eine|der|die|das|mir|bitte|eigentlich|hier))* (${Object.keys(PLAIN_TERMS).join('|')})(?: (?:here|exactly|hier|eigentlich|genau|please|bitte))*(?: \\.)? $`)

const GROUP_ID: Partial<Record<GroupWord, RankBy>> = { vendor: 'vendor', area: 'area', subarea: 'subarea', type: 'type', flow: 'flow', document: 'document', company: 'company', month: 'month', weekday: 'weekday', step: 'step', check: 'check', rule: 'rule', wait: 'wait' }
/** Flags that change the meaning of an answer; one that no rule used makes the reading unsure. */
const HEAVY = ['why', 'first', 'pairs', 'half', 'trend', 'summer', 'end', 'compare', 'both', 'without', 'than', 'under', 'usual', 'half1', 'whatif', 'value', 'again', 'more', 'slow10', 'longest', 'shortest', 'most', 'least', 'versusRest', 'paths', 'orders', 'judge', 'example', 'effort', 'when', 'surprise', 'sql', 'automatic', 'events', 'outliers', 'sd', 'nearly', 'abc', 'depend']

/** Answers made of numbers; what is said about the app or its limits does no harm. */
const COUNTED = new Set<Step['kind']>(['count', 'rank', 'compare', 'trend', 'time', 'why', 'half', 'spend', 'profile', 'gap', 'paths', 'orders'])

// ---- The plan

/** Answers without a list of groups. */
const FLAT = new Set<Step['kind']>(['compare', 'time'])

export function understand(question: string, items: Items, before?: Before, aliases = true): Understood {
  let u = interpret(question, items, before, aliases)
  // "Time to payment by area, Q1 against Q2" answered for the whole company leaves the areas out.
  // Then the visitor is told how the question was read.
  if (u.sure && u.asks?.groups.length && u.plan.steps.every((s) => FLAT.has(s.kind))) {
    const used = new Set<string>(u.plan.steps.flatMap((s) => [...('where' in s && s.where ? s.where : []), ...('sides' in s ? s.sides.flat() : [])]).map((x) => ('by' in x ? (x.by === 'class' ? 'vendor' : x.by) : 'ordered' in x ? 'month' : '')))
    if (!u.asks.groups.some((x) => used.has(x))) u = { ...u, sure: false }
  }
  // "How much did we spend with our biggest vendor, in euros?" gets shares, and first of all a no to the euros.
  const money = u.plan.steps.some((s) => s.kind === 'spend' || s.kind === 'worth' || ('stat' in s && s.stat === 'value'))
  return money && items.source !== 'file' && / (?:euros?|eur|€|dollars?|usd) |€/.test(` ${question.toLowerCase().replace(/[?.,!]/g, ' ')} `) ? { ...u, plan: { ...u.plan, euros: true } } : u
}

function interpret(question: string, items: Items, before: Before | undefined, aliases: boolean): Understood {
  const words = vocabulary(items)
  const text = spell(normal(question), (w) => STOP.has(w) || words.known.has(w) || words.stem.test(w), words.list)
  const named = findNames(text, items, aliases)
  const steps: Step[] = []
  const lost: string[] = []
  let sure = true
  let reading: string | undefined

  if (named.item) return { plan: { steps: [{ kind: 'item', name: named.item }] }, sure: true, lost: [] }
  if (named.nobody) return { plan: { steps: [{ kind: 'missing', topic: 'nobody', name: named.nobody }] }, sure: true, lost: [] }

  const plain = named.names.length ? null : everyday(text, !!before)
  if (plain) return { plan: { steps: plain }, sure: true, lost: [] }

  const parts = clauses(named.text).map((x) => {
    const names = named.names.filter((n) => n.at >= x.at && n.at < x.at + x.text.length - 1).map((n) => ({ ...n, at: n.at - x.at }))
    const said = read(x.text, names)
    return { ...x, said, groups: realGroups(said, x.text) }
  })
  join(parts)
  // "Never arrived, zero delivery" says the same thing twice.
  for (const p of parts) p.said.names = p.said.names.filter((x, k, all) => 'by' in x.cond || all.findIndex((y) => JSON.stringify(y.cond) === JSON.stringify(x.cond)) === k)
  for (const p of parts) if (!p.said.flags.has('whatif') && IF.test(p.text) && p.said.measures.some((x) => isProblem(x.m)) && (VANISH.test(p.text) || parts.some((q) => q !== p && LEFT.test(q.text)))) p.said.flags.set('whatif', 0)
  const all = parts.map((p) => p.said)
  const asks = asksOf(text, parts, named.names)

  // ---- Things that settle the whole question
  const claim = CLAIM.exec(named.text)
  CLAIM.lastIndex = 0
  if (all.some((s) => s.beyond.includes('inject'))) return { plan: { steps: [{ kind: 'missing', topic: 'inject' }] }, sure: true, lost: [] }
  if (claim) {
    const m = all.flatMap((s) => s.measures)[0]?.m ?? 'changed'
    const told = +claim[1].replace('·', '.') / 100
    const where = filterOf(named.names)
    const real = isSpan(m) || m === 'items' ? told : run(items, { measure: m, stat: 'share', where })
    if (Math.abs(real - told) > 0.006) return { plan: { steps: [{ kind: 'missing', topic: 'fake', where, measure: isSpan(m) ? undefined : m }] }, sure: true, lost: [] }
  }
  const praise = PRAISE.test(named.text)
  PRAISE.lastIndex = 0
  if (praise) return { plan: { steps: [{ kind: 'missing', topic: 'fake', where: filterOf(named.names), measure: all.flatMap((s) => s.measures).map((x) => x.m).find((m) => checkOf(m)) ?? 'problem' }] }, sure: true, lost: [] }
  const shaped = exact({ raw: text, text: named.text, names: named.names, measures: [...new Set(all.flatMap((s) => s.measures.map((x) => x.m)))], groups: [...new Set(parts.flatMap((p) => p.groups))], top: asks.top, topics: all.flatMap((s) => s.topics), follows: !!before }, items)
  if (shaped) {
    const open = all.flatMap((s) => s.lost).filter((w) => !shaped.words.test(w))
    return { plan: shaped.plan, sure: open.length === 0, exact: true, lost: open, heard: [...new Set(all.flatMap((s) => s.measures.map((x) => x.m)))], asks }
  }
  const whole = settled()
  if (whole) return { plan: { steps: whole }, sure: true, lost: [], heard: [...new Set(all.flatMap((s) => s.measures.map((x) => x.m)))], asks }
  const write = all.find((s) => s.write)?.write
  // "Explain segregation of duties as if I were ten": the definitions are in plain words already.
  const wanted = all.flatMap((s) => s.measures.map((x) => termOf(x.m)).concat(s.terms))
  if (write === 'simple' && wanted.some((x) => x !== 'problem') && !all.some((s) => s.groups.length || s.names.length || s.flags.has('why') || s.flags.has('whatif'))) return { plan: { steps: [{ kind: 'define', term: wanted.find((x) => x !== 'problem')! }] }, sure: true, lost: [] }
  if (write === 'mail' && / (?:bao|author|developer|entwickler|autor) /.test(named.text) && !named.names.length) return { plan: { steps: [{ kind: 'about', topic: 'contact' }] }, sure: true, lost: [] }
  if (write && !all.some((s) => s.topics.includes('hire') || s.topics.includes('author'))) {
    // "Draft an email to them": them = who the question before was about.
    const them = before && !named.names.length && !parts.some((p) => p.groups.length) && (write === 'mail' || / (?:them|they|that|this|it|those|ihnen|denen|dazu|darueber|davon|das|es) /.test(named.text)) ? recall(before).where : []
    const where = named.names.length ? filterOf(named.names) : them
    const m = all.flatMap((s) => s.measures).map((x) => x.m)
    const minutes = all.map((s) => s.amounts.minutes).find((x) => x)
    const lines = write === 'summary' ? lengthIn(named.text) : undefined
    // Somebody who decides gets a summary; a vendor is asked, colleagues are asked for a favour.
    const boss = write === 'mail' && BOSS.test(named.text)
    const audit = write === 'mail' && !boss && new RegExp(` ${AUDIT} `).test(named.text)
    const team = write === 'mail' && !boss && (audit || INSIDE.test(named.text)) && !named.names.some((x) => 'by' in x && x.by === 'vendor')
    const time = all.some((s) => ['long', 'longest', 'shortest', 'slow10'].some((x) => s.flags.has(x))) ? timeOf(named.text) ?? 'order_paid' : undefined
    const measure = m.find((x) => x !== 'problem' && !(time && x === 'paid')) ?? time ?? m[0] ?? (before && write !== 'summary' ? recall(before).measure : undefined)
    const step: Step = { kind: 'write', what: boss ? 'summary' : write, where, measure, minutes, ...(lines ? { lines: Math.min(lines, 5) } : {}), ...(boss ? { to: 'boss' as const } : audit ? { to: 'audit' as const } : team ? { to: 'team' as const } : {}) }
    const open = all.flatMap((s) => s.lost).filter((w) => !new RegExp(`^${TEAM}$`).test(w) && !FOR_WHOM.test(w) && !(audit && /^(?:internal|external|intern\w*|extern\w*|missing|fehlend\w*)$/.test(w)))
    const special = SPECIAL.test(named.text)
    SPECIAL.lastIndex = 0
    return { plan: { steps: [step] }, sure: open.length === 0 && (!special || audit) && !all.some((s) => s.beyond.length), lost: open }
  }

  let memory: Memory = before ? recall(before) : { where: [] }
  const push = (s: Step, winner?: Memory['winner']) => {
    if (steps.some((x) => JSON.stringify(x) === JSON.stringify(s))) return
    steps.push(s)
    const where = 'where' in s && s.where ? s.where : memory.where
    memory = { where, measure: 'measure' in s && s.measure ? s.measure : s.kind === 'time' ? (s.span ?? 'order_paid') : memory.measure, step: s, winner }
  }

  // ---- "What if": the conditions and what they are asked about belong together
  const conds = parts.filter((p) => isCondition(p.said, p.text))
  let done = new Set<(typeof parts)[number]>()
  if (conds.length) {
    const result = whatIf(parts, conds, memory, items)
    if (result) {
      done = new Set([...conds, ...result.asked])
      // What was asked before the "what if" is answered first.
      for (const p of parts) if (!done.has(p) && p.at < conds[0].at) sure = answerClause(p) && sure
      if (parts.some((p) => p.said.beyond.includes('money'))) push({ kind: 'missing', topic: 'money' })
      push(result.step)
      if (!result.sure) sure = false
      for (const p of parts) {
        if (done.has(p) || p.at < conds[0].at || p.said.flags.size + p.said.measures.length + p.groups.length === 0) continue
        // "Why isn't that just the total minus the two?" The answer explains it.
        if (p.said.flags.has('why') && MINUS.test(p.text)) p.said.lost = []
        else sure = answerClause(p) && sure
      }
      return finish()
    }
  }
  for (const p of parts) sure = answerClause(p) && sure
  // "What helps more, this or that?" with a side that was not understood: a ranking would be a guess.
  if (BRINGS.test(named.text) && / (?:oder|or|versus|vs) /.test(named.text) && !steps.some((s) => s.kind === 'fix' || s.kind === 'first')) sure = false
  return finish()

  function memoryOf(): Memory {
    return before ? recall(before) : { where: [] }
  }

  /** Questions whose meaning lies in the whole sentence, not in one of its clauses. */
  function settled(): Step[] | null {
    const t = named.text
    const flag = (f: string) => all.some((s) => s.flags.has(f))
    const measures = all.flatMap((s) => s.measures.map((x) => x.m))
    const problem = measures.find((m) => checkOf(m))
    const last = before?.plan.steps[before.plan.steps.length - 1]
    // "Give me two reasons why Bao would fit": about the author, not about the problems.
    if (/ (?:reasons?|gruende?n?|argumente?|arguments?) /.test(t) && / (?:bao|hire|author|developer|candidate|entwickler|autor|einstellen|kandidat\w*) /.test(t) && !problem) {
      const n = lengthIn(t.replace(/ (?:reasons?|gruende?n?|argumente?|arguments?) /, ' sentences '))
      return [{ kind: 'about', topic: 'hire', of: 'why', ...(n && n < 5 ? { n } : {}) }]
    }
    // "Which three questions should I ask vendor X in the next meeting?"
    if (QUESTIONS.test(t) && (named.names.some((x) => 'by' in x.cond && x.cond.by === 'vendor') || MEETING.test(t))) {
      const top = all.map((s) => s.amounts.top).find((x) => x) ?? lengthIn(t.replace(/ (?:questions|fragen) /, ' sentences '))
      const m = measures.find((x) => checkOf(x)) ?? (before && !named.names.length && memoryOf().measure && checkOf(memoryOf().measure!) ? memoryOf().measure : undefined)
      return [{ kind: 'write', what: 'questions', where: named.names.length ? filterOf(named.names) : memoryOf().where.filter((x) => 'by' in x), ...(m ? { measure: m } : {}), ...(top ? { lines: Math.min(top, 5) } : {}) }]
    }
    // "What brings more: fixed prices with the five biggest vendors, or two people everywhere?"
    const rivals = rivalsIn(t, named.names, items)
    if (rivals) return [{ kind: 'fix', fixes: rivals, see: 'problem', where: [], versus: true }]
    // "Why does it matter if an invoice is older than the order?" asks what is bad about it.
    if (problem && !named.names.length && MATTER.test(t) && !/ so (?:bad|high|schlimm|schlecht|hoch|viel\w*|much) /.test(t)) return [{ kind: 'define', term: termOf(problem) }]
    // "Why are consignment items left out?" The kind of item is the reason.
    const kinds = filterOf(named.names).flatMap((x) => ('by' in x && KIND_TERMS[x.is[0]] ? [KIND_TERMS[x.is[0]]] : []))
    if (kinds.length === 1 && flag('why') && LEFT_OUT.test(t)) return [{ kind: 'define', term: kinds[0] }]
    // "Top five vendors by risk score", "what is the formula for the score?": the app has none, but it can rank them.
    if (all.some((s) => s.terms.includes('score')) && !measures.some((m) => checkOf(m) && m !== 'problem')) {
      const ranked = all.some((s) => s.groups.some((x) => x.g === 'vendor') || s.names.length) && (flag('most') || flag('least') || flag('list') || all.some((s) => s.amounts.top) || / (?:which|welche\w*|who|wer|rank\w*|list\w*|sort\w*) /.test(t)) && !flag('sql')
      const top = all.map((s) => s.amounts.top).find((x) => x)
      return [{ kind: 'define', term: 'score' }, ...(ranked ? [{ kind: 'rank', by: 'vendor', measure: 'problem', stat: 'count', where: [], ...(top ? { top } : {}) } as Step] : [])]
    }
    // "And if only half of them join in?" after a what-if.
    if (last?.kind === 'fix' && !measures.length && !named.names.length && / (?:half|haelfte|jede[rs]? zweite) /.test(t) && brief(t, 12)) return [{ ...last, fixes: last.fixes.map((x) => ({ ...x, part: 0.5 })) }]
    // "Make it shorter and less scary"
    if (last?.kind === 'write' && !measures.length && !named.names.length && /^ (?:(?:and|und|ok|please|bitte|now|jetzt|can you|kannst du) )*(?:make|mach\w*|shorter|kuerzer|less|weniger|geht das|a bit|etwas) .*(?:short\w*|kuerz\w*|kurz|less|weniger|simpl\w*|einfach\w*|knapp\w*|brief\w*) /.test(t)) return [{ ...last, what: last.what === 'simple' ? 'summary' : last.what, lines: 3 }]
    // "Why is that one not clean?" after an example: the same item again says how it went.
    if ((last?.kind === 'example' || last?.kind === 'item') && !measures.some((m) => m !== 'clean' && m !== 'problem') && !named.names.length && / (?:that|this|it|the) (?:one|item|case) | (?:die|diese|der|dieser|das) (?:position|fall|eine) /.test(t) && brief(t, 10)) return [last]
    // "Is that because those are not finished yet?" about months.
    if (last?.kind === 'rank' && last.by === 'month' && !measures.some((m) => checkOf(m)) && NOT_DONE.test(t)) return [{ kind: 'define', term: 'open' }]
    // "Do items that arrive later get changed more often?" and "would rework fall if deliveries were faster?"
    if (WAITS.test(t) && !measures.some((m) => m !== 'changed' && m !== 'problem' && !isSpan(m))) {
      const together = measures.includes('changed') && MORE_OFTEN.test(t)
      const faster = FASTER.test(t) && all.some((s) => s.flags.has('whatif') || s.measures.some((x) => x.m === 'changed'))
      const seen: Step = { kind: 'rank', by: 'wait', measure: 'changed', stat: 'share', where: filterOf(named.names) }
      if (faster) return [{ kind: 'about', topic: 'faster' }, seen]
      if (together && !flag('why')) return [seen]
    }
    // "Do the rates add up to 100 percent?", "can one item have several problems?"
    if (ADD_UP.test(t) && (measures.length || flag('share') || / (?:rates?|shares?|percentages?|quoten?|anteile|\w*quoten|problems?|probleme?n?) /.test(t))) return [{ kind: 'pairs', where: filterOf(named.names), goal: 'sum' }]
    if (SEVERAL.test(t)) return [{ kind: 'pairs', where: filterOf(named.names), goal: 'several' }]
    // "How do you handle several invoices for one item?" asks how it is counted, not how many there are.
    if (HANDLED.test(t) && named.names.some((x) => 'times' in x.cond)) return [{ kind: 'define', term: 'several' }]
    // "What if both happen on the same day?" is a matter of definition.
    if (SAME_DAY.test(t) && !/ (?:how many|how often|wie viele?|wieviele?|wie oft) /.test(t)) return [{ kind: 'define', term: / (?:paid|pay\w*|\w*zahl\w*) /.test(t) || problem === 'prepaid' || (last?.kind === 'define' && last.term === 'prepaid') ? 'prepaid' : 'early', sameDay: true }]
    // "Fewer orders in January, or does the data simply end there?"
    if (DATA_END.test(t)) return / (?:when|wann) /.test(t) ? [{ kind: 'about', topic: 'age' }] : [{ kind: 'trend', measure: 'items', where: [], focus: 'end' }]
    if (last?.kind === 'trend' && UNFINISHED.test(t)) return [{ kind: 'trend', measure: last.measure, where: last.where, focus: 'end' }]
    // "And what if you left them in?"
    if (last?.kind === 'about' && last.topic === 'excluded' && !measures.length && !named.names.length && KEPT_IN.test(t)) return [{ kind: 'about', topic: 'excluded' }]
    // "Ok, write it": what the answer before was about.
    if (before && WRITE_IT.test(t) && !all.some((s) => s.write)) {
      const again = before.plan.steps.find((s) => s.kind === 'write')
      return [again ? { ...again, lines: 3 } : { kind: 'write', what: 'summary', where: recall(before).where, measure: recall(before).measure }]
    }
    // "Which of those should I call first?" after a ranking: the one on top, and why.
    // "Which one do I talk to first?" after a comparison: the one with more problems.
    if (last?.kind === 'compare' && last.sides.length > 1 && TALK_FIRST.test(t) && !measures.length && !named.names.length) {
      const bad = (x: Filter) => rate(share(items, 'problem', select(items, x)))
      return [{ kind: 'profile', where: last.sides.reduce((x, y) => (bad(y) > bad(x) ? y : x)) }]
    }
    if (before && last?.kind === 'rank' && / (?:which|who|whom|wem|wen|wer|welche\w*)(?: one)? (?:of|von) (?:those|them|these|denen|ihnen|diesen) /.test(t) && !measures.length) {
      const where = recall(before).where.filter((x) => 'by' in x)
      if (where.length) return [{ kind: 'profile', where }]
    }
    return null
  }

  function finish(): Understood {
    for (const s of all) lost.push(...s.lost)
    const heard = [...new Set(all.flatMap((x) => x.measures.map((y) => y.m)))]
    // Somebody who used mostly unknown words asked something else than what is left over.
    const words = text.split(' ').filter((w) => /[a-z0-9]/.test(w) && !STOP.has(w))
    const guessed = lost.length > 1 && lost.length >= 0.4 * words.length && steps.every((s) => COUNTED.has(s.kind))
    if (!steps.length || guessed) return { plan: { steps: [{ kind: 'missing', topic: 'unknown' }] }, sure: false, lost, heard, asks }
    return { plan: { steps, reading }, sure: sure && lost.length === 0, lost, heard, asks }
  }

  /** Adds the steps one clause asks for; false when something had to be guessed. */
  function answerClause(p: (typeof parts)[number]): boolean {
    const s = p.said
    const { flags, amounts } = s
    const used = new Set<string>()
    const has = (...f: string[]) => {
      const hit = f.filter((x) => flags.has(x))
      hit.forEach((x) => used.add(x))
      return hit.length > 0
    }
    const ok = () => HEAVY.every((f) => !flags.has(f) || used.has(f))
    let groups = p.groups
    // "Are there vendors that invoice before we order?" wants to see them, not "yes, 3,619 items".
    if (s.yesNo && ARE_THERE.test(p.text) && s.measures.length === 1 && isProblem(s.measures[0].m) && groups.some((g) => g === 'vendor' || g === 'area') && !flags.has('most')) flags.set('most', 0)
    const own = whereOf(s)
    const refers = flags.has('there') || flags.has('would') || OF_THOSE.test(p.text)
    // "And there?", "how often is that": what is missing comes from the step before.
    const points = refers || !hasSubject(s, groups) || (!!before && !steps.length && refersBack(p.text))
    const last = steps[steps.length - 1]
    // "How many items has vendor X, and what is the most common problem?" is still about vendor X.
    const still = steps.length > 0 && groups.length > 0 && !flags.has('overall') && !flags.has('elsewhere') && !WHOLE.test(p.text) ? memory.where.filter((x) => !groups.some((g) => ('by' in x ? x.by === g || (g === 'area' && x.by === 'subarea') : 'ordered' in x ? g === 'month' : 'weekday' in x ? g === 'weekday' : false))) : []
    const back: Filter = own.length ? [] : memory.winner && steps.length ? [{ by: memory.winner, is: [WINNER] }] : points ? memory.where : still
    const where = merge(back, own)
    if (own.length || back.length) has('without')
    let measures = s.measures
    // A general word like "problems" adds nothing next to a precise one.
    if (measures.length > 1) measures = measures.filter((x) => x.m !== 'problem' || !measures.some((y) => y !== x && isProblem(y.m)))
    // "How bad is that for vendor X?" is about what the answer before counted.
    if (measures.length === 1 && measures[0].m === 'problem' && (before || steps.length) && memory.measure && / (?:how (?:bad|good|well)|wie (?:schlimm|schlecht|gut))(?: \S+)? (?:is|are|ist|sind) (?:that|this|it|those|das|es|dies) /.test(p.text)) {
      if (own.length && checkOf(memory.measure)) measures = [{ ...measures[0], m: memory.measure }]
      else if (!own.length && memory.where.length) {
        measures = []
        flags.set('judge', 0)
      }
    }
    // "Paid" next to another measure only says which items count, unless it is the surprise.
    const paidStill = measures.length > 1 && measures.some((x) => x.m === 'paid') && / (?:trotzdem|dennoch|obwohl|anyway|still|nevertheless|nonetheless|although|though|yet) /.test(p.text)
    if (measures.length > 1) measures = measures.filter((x) => x.m !== 'paid')
    const list = measures.map((x) => x.m)
    const first = list[0]
    const asksTime = ['long', 'longest', 'shortest', 'slow10'].some((f) => flags.has(f))
    // "Lead time from order to goods receipt": the general word gives way to the exact one.
    const spans = list.filter(isSpan) as SpanId[]
    const exact = spans.length > 1 && / (?:durchlaufzeit\w*|(?:lead|cycle|throughput|processing|turnaround|process) times?|gesamtdauer|prozessdauer) /.test(p.text) ? spans.filter((x) => x !== 'order_paid') : spans
    const span = exact[0] ?? (asksTime || (['sd', 'outliers', 'link'].some((f) => flags.has(f)) && !groups.length) ? timeOf(p.text) : undefined)
    const checks = list.filter((m) => checkOf(m))
    // "Where is it worst?" asks for the areas.
    if (!groups.length && / (?:where|wo) /.test(p.text) && ['most', 'least', 'longest', 'shortest', 'than', 'under'].some((f) => flags.has(f))) groups = ['area']
    // "When does most of it happen?" asks for the months.
    if (!groups.length && flags.has('when') && ['most', 'least'].some((f) => flags.has(f)) && !flags.has('longest') && !flags.has('shortest')) {
      groups = ['month']
      has('when')
    }
    const vendor = own.length === 1 && 'by' in own[0] && own[0].by === 'vendor' && !own[0].not

    // ---- The number before, once more for somewhere else
    if (last && 'where' in last && last.where?.length && !own.length && !first && ['count', 'rank', 'time', 'half'].includes(last.kind)) {
      // "..., and is it the same one as in the rest of the company?"
      if (flags.has('elsewhere') && last.where.some((x) => 'by' in x && !x.not)) {
        has('versusRest', 'compare', 'again', 'most', 'least', 'usual')
        s.lost = s.lost.filter((w) => !SAME.test(` ${w} `))
        push({ ...last, where: last.where.map((x) => ('by' in x ? { ...x, not: true as const } : x)) } as Step)
        return ok()
      }
      // "..., and over all items?"
      if (WHOLE.test(p.text) && !groups.some((g) => g !== 'vendor' && g !== 'area') && !flags.has('why') && brief(p.text, 9)) {
        has('versusRest', 'compare', 'usual')
        push({ ...last, where: last.where.filter((x) => !('by' in x || 'ordered' in x || 'weekday' in x || 'step' in x)) } as Step)
        return ok()
      }
    }

    // ---- Short questions that only make sense after an answer
    if (before && !steps.length && !first && !own.length && !groups.length && EXPLAIN.test(p.text) && brief(p.text, 8)) {
      s.lost = []
      const term = memory.measure && termOf(memory.measure)
      const told = !term || term === 'problem' || before.plan.steps.some((x) => x.kind === 'define' && x.term === term)
      if (memory.step?.kind === 'fix') return about('method')
      push(told ? { kind: 'write', what: 'simple', where: [] } : { kind: 'define', term })
      return true
    }
    if (before && !steps.length && !first && !own.length && memory.step) {
      if (memory.step.kind === 'rank' && SECOND.test(p.text) && brief(p.text, 8)) {
        s.lost = []
        push({ ...memory.step, top: Math.max(3, memory.step.top ?? 0), after: true })
        return true
      }
      if (memory.measure && SINCE.test(p.text) && brief(p.text, 7)) {
        s.lost = []
        push({ kind: 'trend', measure: memory.measure, where: memory.where.filter((x) => !('ordered' in x)) })
        return true
      }
    }

    // ---- One item to look at
    const single = / (?:which|what|welche\w*) (?:single |one |individual |einzelne\w* )?(?:orders?|items?|purchases?|pos?|lines?|position(?:en)?|bestellung(?:en)?|bestellposition(?:en)?) /.test(p.text) && (flags.has('longest') || flags.has('shortest')) && !groups.length
    if (single || (flags.has('example') && !flags.has('whatif') && !s.define && !groups.length)) {
      const bad = / (?:bad|wrong|broken|problem\w*|messy|schlecht\w*|schlimm\w*|falsch\w*|fehlerhaft\w*|chaotisch\w*) /.test(p.text)
      const said = list.find((x) => !isSpan(x) && x !== 'items' && conditionFor(x)) ?? (bad ? 'problem' : undefined)
      // "Give me an example" after a number: one of the items just counted.
      const m = said ?? (points && !own.length && memory.measure && conditionsFor(memory.measure).length ? memory.measure : undefined)
      const pick = has('longest') ? 'longest' : has('shortest') ? 'shortest' : undefined
      has('example', 'most', 'least', 'slow10', 'when', 'orders')
      const not = measures.find((x) => x.m === m)?.not
      push({ kind: 'example', where: m ? [...where, ...conditionsFor(m, not)] : where, ...(pick ? { pick } : {}) })
      return ok()
    }
    // ---- The query behind a number
    // "How is that calculated?", "where does this number come from?" after an answer.
    if (before && !steps.length && !first && !own.length && !groups.length && !s.terms.length && brief(p.text, 9) && (HOW_COUNTED.test(p.text) || THIS_NUMBER.test(p.text))) {
      const last = memory.step && 'stat' in memory.step ? memory.step.stat : undefined
      s.lost = []
      if (!memory.measure) return about('numbers')
      push({ kind: 'define', term: termOf(memory.measure) })
      push({ kind: 'sql', measure: memory.measure, stat: isSpan(memory.measure) ? 'median' : memory.measure === 'items' || last === 'count' ? 'count' : 'share', where: memory.where })
      return true
    }
    if (flags.has('sql')) {
      has('sql', 'share', 'count', 'why', 'most')
      const m = first ?? memory.measure ?? (groups.includes('rule') ? 'duties' : 'problem')
      const old = memory.step && 'stat' in memory.step ? memory.step.stat : undefined
      s.lost = []
      push({ kind: 'sql', measure: m, stat: isSpan(m) ? 'median' : m === 'items' ? 'count' : !first && old === 'count' ? 'count' : 'share', where })
      return ok()
    }
    // ---- What stands out
    if (flags.has('surprise')) {
      has('surprise', 'most')
      if (own.length && !first) {
        push({ kind: 'profile', where })
        return ok()
      }
      if (!groups.length && !list.some((x) => x !== 'problem')) {
        s.lost = []
        push({ kind: 'surprise' })
        return ok()
      }
      if (first && !groups.length && !isSpan(first)) {
        push({ kind: 'why', measure: measureForWhy(first), where })
        return ok()
      }
    }
    // ---- Who does the work: people or batch jobs
    if (flags.has('automatic') && !s.beyond.includes('money') && !groups.some((g) => g === 'vendor' || g === 'area')) {
      has('automatic', 'compare', 'most', 'more', 'least', 'first', 'whatif')
      push({ kind: 'automatic' })
      return ok()
    }
    if (flags.has('events') && !groups.some((g) => g === 'vendor' || g === 'area')) {
      has('events', 'most', 'least', 'orders', 'longest')
      push({ kind: 'events', where })
      return ok()
    }
    // ---- "Can I trust vendor X?", "should we drop them?" is for people to decide; the app shows how the vendor is doing.
    if (vendor && !flags.has('whatif') && DECIDE.test(p.text)) {
      s.lost = []
      push({ kind: 'profile', where })
      return true
    }
    // ---- "Is that a lot?": compared with what?
    if (flags.has('judge') && !first && !groups.length && !own.length) {
      has('judge', 'most', 'least', 'or', 'more')
      const known = memory.measure && !isSpan(memory.measure) && memory.measure !== 'items' && isShare(memory.measure) ? memory.measure : undefined
      if (memory.where.length && known) push({ kind: 'count', measure: known, stat: 'share', where: memory.where, yesNo: true, versus: FINE.test(p.text) ? 'less' : 'more' })
      else push({ kind: 'missing', topic: 'benchmark' })
      return ok()
    }
    has('judge')
    // "Is that more than average?" is about the number before.
    if (before && !steps.length && !first && !groups.length && !own.length && memory.where.length && memory.measure && ['than', 'under', 'versusRest', 'average'].some((f) => flags.has(f))) {
      has('than', 'under', 'versusRest', 'average', 'more', 'most', 'least', 'compare', 'longest', 'shortest')
      if (isSpan(memory.measure)) push({ kind: 'time', where: memory.where, span: memory.measure === 'order_paid' ? undefined : memory.measure })
      else push({ kind: 'count', measure: isShare(memory.measure) ? memory.measure : 'problem', stat: 'share', where: memory.where, yesNo: true, versus: claimOf(p.text) })
      return ok()
    }
    if (flags.has('effort') && !groups.length) {
      has('effort')
      push({ kind: 'missing', topic: 'effort', where })
      return true
    }
    // ---- "What happens after the goods receipt?" asks for the way through the process.
    if (NEXT_STEP.test(p.text) && first && conditionFor(first) && first !== 'paid') {
      push({ kind: 'compare', measures: ['order_paid', 'blocked'], sides: [[conditionFor(first)!], [conditionFor(first, true)!]], where })
      return ok()
    }
    if (NEXT_STEP.test(p.text) && !groups.length && !/ (?:if|wenn|falls) /.test(p.text)) {
      s.lost = []
      push({ kind: 'define', term: 'p2p' })
      return true
    }

    // ---- Not in the data
    // "I have budget to fix one thing": the budget is not the question.
    if (flags.has('first') && !/ (?:how much|sav\w+|costs?|worth|wie ?viel|\w*spar\w*|kosten|kostet) /.test(p.text)) s.beyond = s.beyond.filter((x) => x !== 'money' && x !== 'forecast')
    if (s.beyond.length && !s.topics.includes('source')) {
      const topic = s.beyond[0]
      const onApp = / (?:app|site|website|page|tool|dashboard|project|projekt|seite|anwendung) /.test(p.text)
      if (topic === 'people' && (onApp || (s.topics.includes('author') && !list.length && (!before || parts.length > 1)))) return s.topics.includes('hire') ? author('hire') : about('author')
      // "Wer steckt dahinter?" as the first question means the app.
      if (topic === 'people' && !before && !steps.length && !list.length && !groups.length && !own.length && / (?:wer steckt|whos? (?:is )?behind) /.test(p.text)) return about('author')
      if (topic === 'money' && onApp && / (?:costs?|kostet|kosten|free|charge|pay|fees?|gebuehr\w*|zahlen|bezahlen|abo|subscription) /.test(p.text)) return about('price')
      if (topic === 'money' && list.length === 0 && !flags.has('whatif') && isCurrency(p.text)) return about('money')
      // "Which area do we spend the most on?", "what do we spend with vendor X?": as a share, that is known.
      if (topic === 'money' && !list.length && !flags.has('whatif') && !flags.has('first') && SPENT.test(p.text) && (where.length || groups.some((g) => g === 'vendor' || g === 'area'))) {
        const by = groups.find((g) => g === 'vendor' || g === 'area')
        has('value', 'most', 'least', 'count', 'share', 'orders')
        push(by && !own.some((x) => 'by' in x && x.by === by) ? { kind: 'spend', by: by as GroupId, where, ...(amounts.top ? { top: amounts.top } : {}), ...(flags.has('least') && !flags.has('most') ? { least: true } : {}) } : { kind: 'spend', where })
        return true
      }
      if (topic === 'outside' || topic === 'customers') {
        push({ kind: 'missing', topic })
        return true
      }
      if (topic === 'blame') {
        const m = first && !isSpan(first) ? first : (memory.measure && isProblem(memory.measure) ? memory.measure : 'problem')
        push({ kind: 'missing', topic: / (?:lazy|careless|incompetent|stupid|sloppy|purpose|deliberate\w*|faul|schlampig|absichtlich|absicht|unfaehig|dumm|inkompetent|nachlaessig\w*|rules|regeln) /.test(p.text) ? 'reason' : 'blame', where, measure: m })
        if (where.length) push({ kind: 'why', measure: first && !isSpan(first) ? measureForWhy(first) : 'problem', where })
        else push({ kind: 'half', measure: first && !isSpan(first) ? first : 'problem', by: 'vendor', part: 0.5, where })
        return true
      }
      if (topic === 'people' && first && checkOf(first) === 'duties') {
        push({ kind: 'missing', topic, where })
        return true
      }
      push({ kind: 'missing', topic, where: where.filter((x) => !('ordered' in x)) })
      if (topic === 'place' && first && isProblem(first)) push({ kind: 'rank', by: 'area', measure: first, stat: 'count', where }, 'area')
      const listed = groups.find((g) => g === 'vendor' || g === 'area')
      if (topic === 'forecast' && listed) push({ kind: 'rank', by: listed, measure: first && !isSpan(first) ? first : 'problem', stat: 'count', where: where.filter((x) => !('ordered' in x)) }, listed)
      else if (topic === 'forecast' && first) push({ kind: 'trend', measure: first, where: where.filter((x) => !('ordered' in x)) })
      // "Which articles are corrected most?": the articles are unknown, the spend areas are not.
      if (topic === 'price' && first && isProblem(first) && / (?:articles?|materials?|products?|artikel|materialien|produkte) /.test(p.text)) push({ kind: 'rank', by: 'area', measure: first, stat: 'count', where }, 'area')
      if (topic === 'late' && vendor) push({ kind: 'time', where, span: 'order_goods' })
      else if (topic === 'late') push({ kind: 'rank', by: groups.includes('area') ? 'area' : 'vendor', measure: 'order_goods', stat: 'median', where })
      return true
    }

    // ---- About the app and its author
    if (s.topics.includes('headcount') && (!first || checkOf(first) === 'duties')) return about('people')
    if (s.topics.length && (!list.length || s.topics.includes('method') || s.topics.includes('excluded') || / bao /.test(p.text))) {
      const order = ['system', 'salary', 'sapskill', 'hire', 'author', 'headcount', 'method', 'excluded', 'tracked', 'privacy', 'file', 'runs', 'limits', 'numbers', 'source', 'code', 'built', 'app', 'thanks', 'hello']
      // "Is this real, or did you make it up?"
      if (s.topics.includes('source') && / (?:real|genuine|fake|echte?|erfunden\w*|ausgedacht) /.test(p.text)) order.unshift('source')
      const counts = flags.has('orders') || groups.length > 0 || (flags.has('count') && !p.text.includes(' data'))
      const topics = order.filter((t) => s.topics.includes(t) && !(t === 'source' && counts))
      // "Hello, what is the biggest problem?"
      const strong = topics.filter((t) => t !== 'hello' && t !== 'thanks' && !(t === 'author' && groups.length && !MADE.test(p.text)))
      if (strong.length && !(groups.length && flags.has('most'))) {
        if (['author', 'hire', 'sapskill'].includes(strong[0])) return author(strong[0])
        const facets = facetsOf(strong[0], p.text)
        for (const x of facets.slice(1)) about(x!)
        return about(strong[0] === 'headcount' ? 'people' : strong[0], facets[0])
      }
      if (!flags.size && !groups.length && !s.names.length && !steps.length && parts.length === 1) return about(topics[0])
    }

    // "..., and does a payment block make it slower?"
    if (first === 'blocked' && list.length === 1 && !groups.length && SLOWER.test(p.text)) {
      has('longest', 'shortest', 'more', 'why', 'link', 'whatif', 'compare')
      s.lost = []
      const leg = memory.measure && isSpan(memory.measure) ? memory.measure : (timeOf(p.text) ?? 'order_paid')
      push({ kind: 'compare', measures: [leg], sides: [[conditionFor('blocked')!], [conditionFor('blocked', true)!]], where, claim: SHORTER.test(p.text) ? 'less' : 'more' })
      return ok()
    }
    // "What if we dropped the payment blocks?" A block is a check that works, so the answer is the time it takes.
    if (first === 'blocked' && list.length === 1 && (flags.has('whatif') || flags.has('first')) && !groups.length) {
      has('whatif', 'first', 'more', 'most')
      push({ kind: 'define', term: 'block' })
      push({ kind: 'compare', measures: ['order_paid'], sides: [[conditionFor('blocked')!], [conditionFor('blocked', true)!]], where })
      return ok()
    }

    // ---- What a word means
    // "Is a payment block rework too?" asks what it counts as, not how many items have both.
    if (/ (?:is|are|counts?|ist|sind|gilt|gelten|zaehl\w*|gehoert) .*(?:payment blocks?|zahl(?:ungs)?sperren?) .*(?:rework|nacharbeit)/.test(p.text) && !flags.has('count') && !flags.has('share')) {
      push({ kind: 'define', term: 'block' })
      return true
    }
    const plain = PLAIN.exec(p.text)
    if (plain) {
      const term = PLAIN_TERMS[plain[1]]
      s.lost = []
      push({ kind: 'define', term })
      return true
    }
    const asksRate = ['share', 'count', 'most', 'long', 'trend', 'average1', 'compare', 'longest', 'shortest'].some((f) => flags.has(f)) || (list.some(isSpan) && !/ (?:means?|meaning|definition|define|explain|bedeutet|heisst|erklaer\w*) /.test(p.text))
    // "What is a framework order?": the name is the word to explain.
    const kind = own.length === 1 && 'by' in own[0] ? KIND_TERMS[own[0].is[0]] : undefined
    if (s.terms.includes('match') && kind === 'match' && (s.define || flags.has('compare'))) {
      has('compare')
      push({ kind: 'define', term: 'match' })
      return true
    }
    if (s.define && kind && !list.length && !asksRate && !flags.has('why')) {
      push({ kind: 'define', term: kind })
      // "..., and how many items is that?"
      memory.where = own
      return true
    }
    // Both words mean more than the data shows, so each has an entry of its own.
    if (s.define && / maverick /.test(p.text) && !asksRate) {
      s.lost = []
      push({ kind: 'define', term: 'maverick' })
      return true
    }
    if (s.define && (flags.has('abc') || (own.length === 1 && 'by' in own[0] && own[0].by === 'class')) && !list.length) {
      has('abc', 'value')
      s.lost = []
      push({ kind: 'define', term: 'abc' })
      push({ kind: 'spend', part: 0.8, where: [] })
      return ok()
    }
    if (/ maverick\w* /.test(p.text) && first === 'early' && !has('whatif', 'why', 'first') && !steps.some((x) => x.kind === 'define')) {
      push({ kind: 'define', term: 'maverick' })
      // "Can you see maverick buying here?": the entry names the one trace of it.
      if (!asksRate && !groups.length && !own.length) {
        s.lost = []
        return true
      }
    }
    // "What is consignment, and why are there no invoices?", "..., and which items go into that rate?": the entry says it.
    if (last?.kind === 'define' && !own.length && !groups.length && !list.some((m) => checkOf(m)) && ((flags.has('why') && Object.values(KIND_TERMS).includes(last.term)) || COUNTS_IN.test(p.text))) {
      s.lost = []
      return true
    }
    const how = HOW_COUNTED.test(p.text)
    // "How is rework calculated?": in words, and then as the query itself.
    if (s.define && how && first) {
      push({ kind: 'define', term: termOf(first) })
      if (!/ (?:defin\w*) /.test(p.text)) push({ kind: 'sql', measure: first, stat: isSpan(first) ? 'median' : first === 'items' ? 'count' : 'share', where })
      return true
    }
    if (s.define && how && !list.length && !groups.length && !s.terms.length && !own.length) {
      s.lost = s.lost.filter((w) => !NUMBER_WORDS.test(w))
      push({ kind: 'about', topic: 'numbers' })
      return ok()
    }
    if (s.define && !flags.has('why') && !flags.has('first') && !own.length) {
      const terms = s.terms.filter((t) => t !== 'median' || !asksRate)
      if (terms.length && !asksRate && (!list.length || terms[0] === 'match' || terms[0] === 'block')) {
        for (const term of terms.slice(0, 2)) push({ kind: 'define', term })
        return true
      }
      if (list.length && !asksRate && !groups.length && !flags.has('whatif') && !flags.has('compare')) {
        for (const m of list.slice(0, 2)) push({ kind: 'define', term: termOf(m) })
        return true
      }
    }
    if (s.terms.length && !list.length && !groups.length && !own.length && !flags.has('count') && !flags.has('share') && !flags.has('orders')) {
      push({ kind: 'define', term: s.terms[0] })
      return s.terms.length > 0
    }
    if (!s.define && steps.some((x) => x.kind === 'define') && list.length && s.yesNo && !own.length && !asksRate) {
      for (const m of list) if (termOf(m) !== 'rework') push({ kind: 'define', term: termOf(m) })
      return true
    }

    // ---- What to do
    if (has('first') || (isHowTo(p.text) && (has('whatif') || LESS.test(p.text)))) {
      s.lost = s.lost.filter((w) => !LESS.test(` ${w} `))
      if (list.length > 1 && flags.has('or')) return versus(list, where)
      // "What can we do about it?": about what the answer before found.
      const same = !!before && !steps.length && !own.length && !first && (refersBack(p.text) || / (?:dagegen|daran|what (?:would|could|can|might|will|does) help|was (?:hilft|(?:wuerde|koennte|kann)(?: (?:da|dort|hier|uns|denen|ihnen|ihm))? helfen)) /.test(p.text)) && !!memory.measure && isProblem(memory.measure) && (memory.where.length > 0 || memory.measure !== 'problem')
      if (own.length || same || (first && isProblem(first) && first !== 'problem')) {
        const m = same ? memory.measure! : first && !isSpan(first) ? first : 'problem'
        if (!(same && memory.step?.kind === 'why')) push({ kind: 'why', measure: m, where })
        const check = checkOf(m)
        push(check ? { kind: 'first', check, where } : { kind: 'fix', fixes: fixesOf([m], where), see: m, where: [] })
        has('most', 'why')
        return ok()
      }
      has('most', 'why', 'whatif', 'more')
      push({ kind: 'first' })
      return ok()
    }
    if (has('more') && list.length > 1) return versus(list, where)

    // ---- Already said: "..., and who takes longer?" after a comparison
    if (last && !list.length && !own.length && flags.has('why') && last.kind === 'compare') {
      has('why')
      const m = last.measures.find((x) => !isSpan(x)) ?? last.measures[0]
      const value = (x: Filter) => run(items, { measure: m, stat: isSpan(m) ? 'median' : 'share', where: [...last.where, ...x] })
      const order = [...last.sides].sort((a, b) => value(b) - value(a))
      push({ kind: 'gap', measure: measureForWhy(m), high: [...last.where, ...order[0]], low: [...last.where, ...order[order.length - 1]] })
      return ok()
    }
    if (last && !list.length && !own.length && !flags.has('why')) {
      if (last.kind === 'compare' || last.kind === 'paths') return true
      if (last.kind === 'rank' && last.by === 'check' && flags.has('value')) return true
    }

    // ---- Paths, orders, single parts of the data
    if (has('paths') && !flags.has('why')) {
      has('most', 'least')
      push({ kind: 'paths', where })
      return ok()
    }
    if (flags.has('orders') && !list.length && !groups.filter((g) => g !== 'document').length) {
      has('orders', 'most', 'least', 'average1')
      push({ kind: 'orders', where })
      return ok()
    }

    // ---- "Does waiting longer mean more rework?"
    if (flags.has('link') && checks.length) {
      const leg = span ?? timeOf(p.text)
      // "Do price changes delay the payment?": the time with and without them.
      if (leg && leg !== 'order_goods' && conditionFor(checks[0])) {
        has('link', 'more', 'most', 'longest', 'compare', 'both', 'whatif')
        push({ kind: 'compare', measures: [leg], sides: [[conditionFor(checks[0])!], [conditionFor(checks[0], true)!]], where })
        return ok()
      }
      if (leg) {
        has('link', 'more', 'most', 'longest', 'compare', 'why', 'both')
        push({ kind: 'rank', by: 'wait', measure: checks[0], stat: 'share', where })
        return ok()
      }
      if (checks.length > 1) {
        has('link', 'more', 'most', 'compare', 'both')
        return countOrRank(`all:${[...new Set(checks.map((m) => checkOf(m)!))].join('+')}`)
      }
    }

    // ---- Which problems come together
    if (flags.has('pairs') && checks.length < 2) {
      const solve = / (?:solve|solved|fix|fixed|fixing|stop|remove|loesen|geloest|abstellen|beheben|beseitigen|angehen|clean|sauber) /.test(named.text)
      has('pairs', 'most', 'both', 'more', 'why', 'whatif', 'first')
      push({ kind: 'pairs', where, ...(solve ? { goal: 'solve' as const } : {}) })
      return ok()
    }

    // ---- Several problems next to each other
    if (flags.has('again') || (flags.has('value') && !list.length && steps.length)) {
      has('again', 'value')
      push({ kind: 'rank', by: 'check', measure: 'problem', stat: 'value', where })
      return ok()
    }
    if (groups.includes('check') && !groups.some((g) => g === 'vendor' || g === 'area' || g === 'month') && !checks.length) {
      has('most', 'least', 'value')
      push({ kind: 'rank', by: 'check', measure: 'problem', stat: flags.has('value') ? 'value' : 'count', where })
      if (flags.has('why')) {
        has('why')
        push({ kind: 'why', measure: 'changed', where })
      }
      return ok()
    }
    if (checks.length > 1 && !span) {
      if (flags.has('compare') || flags.has('more') || (flags.has('or') && !flags.has('both'))) {
        has('compare', 'more', 'most')
        push({ kind: 'rank', by: 'check', measure: 'problem', stat: 'count', where })
        return ok()
      }
      if (has('both') || /(?: and | und )/.test(p.text)) {
        const pair = [...new Set(checks.map((m) => checkOf(m)!))]
        // "A cancelled goods receipt and an early invoice": more exact than "rework and an early invoice".
        const exact = checks.find((m) => !isCheck(m))
        if (pair.length > 1) return countOrRank(exact ?? `all:${pair.join('+')}`)
      }
    }

    // ---- How something developed
    if (flags.has('trend') || flags.has('summer') || flags.has('end')) {
      const focus = flags.has('summer') ? 'summer' : flags.has('end') ? 'end' : undefined
      if (!groups.some((g) => g === 'vendor' || g === 'area') && (flags.has('trend') || focus) && !(flags.has('most') && groups.includes('month'))) {
        has('trend', 'summer', 'end', 'why', 'most', 'least', 'compare', 'orders', 'than', 'longest', 'shortest')
        groups = []
        const m = first ?? (asksTime ? (memory.measure && isSpan(memory.measure) ? memory.measure : 'order_paid') : focus === 'summer' ? 'items' : (memory.step && ('measure' in memory.step || memory.step.kind === 'time') ? memory.measure : undefined) ?? 'problem')
        // "Rework went up in December": one month makes no trend, the whole year does.
        const month = where.find((x): x is Extract<Condition, { ordered: unknown }> => 'ordered' in x)?.ordered
        const single = month && month[0] === month[1]
        const up = single && !focus && isShare(m) ? CHANGED.exec(p.text) : null
        push({ kind: 'trend', measure: m, where: single ? where.filter((x) => !('ordered' in x)) : where, focus: focus ?? (single && month[0] >= '2018-09' ? 'end' : undefined), ...(up ? { claim: up[1] || up[2] ? 'more' : 'less', month: month![0] } : {}) })
        return ok()
      }
    }

    // ---- Why
    if (flags.has('why') && !(groups.length && (flags.has('most') || flags.has('half')) && !isWhy(p.text))) {
      has('why', 'most', 'least', 'versusRest', 'than', 'first', 'orders', 'whatif')
      const slow = flags.has('long') || has('longest', 'shortest')
      const m = span ?? first ?? (slow ? 'order_paid' : (memory.measure ?? 'problem'))
      // "Why does A take longer than B?": both numbers first, then what makes the difference.
      const two = sidesOf(s)
      if (two.length === 2 && / (?:than|als|and|und|vs|versus|compared) /.test(p.text)) {
        has('compare', 'both', 'more')
        const by = measureForWhy(m)
        const beside = s.names.filter((n) => !two.flat().some((x) => sameKind(x, n.cond))).map((n) => n.cond)
        const value = (x: Filter) => run(items, { measure: by, stat: isSpan(by) ? 'median' : 'share', where: [...beside, ...x] })
        const [high, low] = [...two].sort((a, b) => value(b) - value(a))
        // A wrong premise is corrected first; a right one needs no "yes".
        const wrong = / (?:than|als) /.test(p.text) && (high === two[0]) !== (claimOf(p.text) === 'more')
        push({ kind: 'compare', measures: [by], sides: two, where: beside, ...(wrong ? { claim: claimOf(p.text) } : {}) })
        push({ kind: 'gap', measure: by, high: [...beside, ...high], low: [...beside, ...low] })
        return ok()
      }
      const from = steps.length || !own.length ? merge(memory.winner && !own.length ? [{ by: memory.winner, is: [WINNER] }] : hasSubject(s, groups) && !refers ? [] : memory.where, own) : own
      // "is it the delivery or the payment?" asks about the time just found.
      const about = memory.measure && isSpan(memory.measure) && !flags.has('long') && /(?:deliver|payment|goods|invoice|liefer|zahlung|ware|rechnung)/.test(p.text) && steps.length ? memory.measure : m
      if (isSpan(about) && steps.length) s.lost = s.lost.filter((w) => !/^(?:deliver|payment|goods|invoice|liefer|zahlung|ware|rechnung)/.test(w))
      // The last months only look good because most of their orders are not finished (ADR 0007).
      const month = from.length === 1 && 'ordered' in from[0] ? from[0].ordered : null
      if (month && month[0] >= '2018-09' && isProblem(measureForWhy(about))) {
        push({ kind: 'trend', measure: measureForWhy(about), where: [], focus: 'end' })
        return ok()
      }
      // "Packaging has the most. - Why there?" Most cases do not mean the highest rate.
      const counted = memory.step?.kind === 'rank' && (memory.step.stat ?? 'count') === 'count' && !own.length && from.length > 0 && !isSpan(about)
      push({ kind: 'why', measure: measureForWhy(about), where: from, ...(own.length && (flags.has('most') || flags.has('longest')) ? { worst: true } : {}), ...(counted ? { byNumber: true } : {}) })
      return ok()
    }

    // "Is that an A vendor?", "what is their share of the spend?": about the one before.
    const them = own.length === 1 && 'by' in own[0] && own[0].by === 'class' ? memory.where : where.length ? where : memory.where
    if (before && !steps.length && !first && !groups.some((g) => g === 'area') && them.some((x) => 'by' in x && x.by === 'vendor') && ((s.yesNo && own.length === 1 && 'by' in own[0] && own[0].by === 'class') || (flags.has('value') && !own.length && !flags.has('most') && !groups.length))) {
      has('value', 'share', 'count', 'most')
      push({ kind: 'spend', where: them, ...(own.length && 'by' in own[0] ? { as: own[0].is[0] } : {}) })
      return ok()
    }
    // "Is vendor X an A vendor?"
    if (own.length === 2 && !first && !span && own.some((x) => 'by' in x && x.by === 'class') && own.some((x) => 'by' in x && x.by === 'vendor' && x.is.length === 1)) {
      push({ kind: 'spend', where: own.filter((x) => 'by' in x && x.by === 'vendor'), as: own.flatMap((x) => ('by' in x && x.by === 'class' ? x.is : []))[0] })
      return ok()
    }

    // ---- Order value: a few large vendors, or many small ones?
    const size = own.length === 1 && 'by' in own[0] && own[0].by === 'class'
    if (!span && (!first || first === 'items') && !flags.has('whatif') && !flags.has('why')) {
      const few = flags.has('abc') || (flags.has('half') && (flags.has('value') || / pareto /.test(p.text))) || (amounts.percent && flags.has('value') && groups.includes('vendor')) || (flags.has('depend') && groups.includes('vendor') && !own.length)
      // "Who are our A vendors?" asks who counts as one, "how are they doing?" does not.
      if (few || (size && !flags.has('compare') && !flags.has('long') && (groups.includes('vendor') || flags.has('count') || s.define || / (?:who|which|list|show|wer|welche\w*|zeig\w*|nenn\w*|liste) /.test(p.text)) && !/ (?:problems?|doing|perform\w*|laeuft|laufen|machen|probleme?n?|sich) /.test(p.text))) {
        has('abc', 'half', 'half1', 'depend', 'value', 'most', 'both', 'orders', 'compare', 'versusRest')
        push({ kind: 'spend', part: / (?:half|haelfte) /.test(p.text) ? 0.5 : (amounts.percent ?? 0.8), where: size ? [] : where, ...(/ (?:depend\w*|relian\w*|rely\w*|abhaengig\w*|haengt?|haengen|angewiesen|klumpenrisik\w*|cluster) /.test(p.text) ? { depend: true } : {}) })
        return ok()
      }
      if (flags.has('depend') && own.some((x) => 'by' in x && x.by === 'vendor')) {
        has('depend', 'most', 'value')
        push({ kind: 'spend', where })
        return ok()
      }
    }

    // ---- "What share of the conflicts comes from the five vendors with the most?"
    const holder = groups.find((g) => g === 'vendor' || g === 'area')
    if (holder && amounts.top && first && isProblem(first) && (flags.has('share') || flags.has('count') || / (?:how much|wie ?viel|welcher teil|which part) /.test(p.text)) && COMES_FROM.test(p.text)) {
      has('share', 'count', 'most', 'half', 'both')
      push({ kind: 'half', measure: first, by: holder as GroupId, part: 0.5, top: amounts.top, where })
      return ok()
    }

    // ---- Who makes up half
    if (has('half') || (amounts.percent && groups.length && flags.has('count') && first)) {
      const by = (groups.find((g) => g === 'vendor' || g === 'area') ?? 'vendor') as GroupId
      const about = first && !isSpan(first) ? first : before && memory.measure && !isSpan(memory.measure) && memory.measure !== 'items' ? memory.measure : 'problem'
      has('most', 'both', 'half1', 'why')
      // "Pareto on rework: how many vendors make up 80%?" is one question.
      const same = steps.findIndex((x) => x.kind === 'half' && x.measure === about && x.part === 0.5)
      if (amounts.percent && same >= 0) steps.splice(same, 1)
      push({ kind: 'half', measure: about, by, part: amounts.percent ?? 0.5, where })
      return ok()
    }

    // ---- "Do the messy orders take longer than the clean ones?", "with a requisition cleaner than without?"
    const messy = s.measures.find((x) => x.m !== 'clean' && isProblem(x.m) && conditionFor(x.m))?.m
    if (messy && s.measures.some((x) => x.m === 'clean') && (span || asksTime)) {
      has('longest', 'shortest', 'long', 'compare', 'more', 'versusRest', 'or')
      // "Do they take longer to get paid?" means the whole way, unless the invoice is what counts.
      const whole = !span || (span === 'booked_paid' && !/ (?:invoices?|bills?|rechnung(?:en)?) /.test(p.text))
      push({ kind: 'compare', measures: whole ? (span ? ['order_paid', span] : ['order_paid']) : [span], sides: [[conditionFor(messy)!], [conditionFor(messy, true)!]], where, ...(s.yesNo ? { claim: SHORTER.test(p.text) ? 'less' : 'more' } : {}) })
      return ok()
    }
    const state = own.length === 1 && (OR_NOT.test(p.text) || (flags.has('compare') && ('step' in own[0] || 'weekday' in own[0]))) ? own[0] : undefined
    if (state && ('step' in state || 'weekday' in state || 'by' in state || 'check' in state)) {
      has('without', 'compare', 'more', 'most', 'least', 'longest', 'shortest', 'versusRest', 'than', 'or')
      s.lost = s.lost.filter((w) => !/^(?:sauber\w*|clean\w*|smooth\w*|reibungslos\w*|glatt\w*)$/.test(w))
      const m: Measure = span ?? (asksTime ? 'order_paid' : first && first !== 'items' && first !== 'paid' && first !== 'clean' ? first : 'problem')
      push({ kind: 'compare', measures: [m], sides: [[state], [{ ...state, not: !state.not } as Condition]], where: back, ...(isSpan(m) ? { claim: SHORTER.test(p.text) ? 'less' : 'more' } : TIDIER.test(p.text) ? { claim: 'less' } : MESSIER.test(p.text) ? { claim: 'more' } : {}) })
      return ok()
    }

    // ---- A against B
    let sides = sidesOf(s)
    // "Compare it to vendor X": it is the one before.
    if (before && !steps.length && sides.length < 2 && flags.has('compare') && own.length === 1 && !flags.has('versusRest')) {
      const mate = memory.where.find((x) => sameKind(x, own[0]) && JSON.stringify(x) !== JSON.stringify(own[0]))
      if (mate) sides = [[mate], own]
    }
    if (sides.length > 1) {
      has('compare', 'or', 'both', 'more', 'longest', 'shortest', 'most', 'least', 'versusRest', 'than', 'under')
      const m = measures.map((x) => x.m)
      push({ kind: 'compare', ...(s.yesNo && sides.length === 2 && / (?:than|als) /.test(p.text) ? { claim: claimOf(p.text) } : {}), measures: m.length ? m : flags.has('long') || flags.has('longest') || flags.has('shortest') ? ['order_paid'] : ['problem', 'changed', 'order_paid'], sides, where: s.names.length === 2 && !sameKind(s.names[0].cond, s.names[1].cond) ? [] : s.names.filter((n) => !sides.flat().some((x) => sameKind(x, n.cond))).map((n) => n.cond) })
      return ok()
    }
    if (span && checks.length === 1 && (flags.has('longest') || flags.has('compare') || flags.has('more') || s.yesNo)) {
      has('longest', 'compare', 'more', 'versusRest')
      const check = checkOf(checks[0])!
      push({ kind: 'compare', measures: [span], sides: [[{ check }], [{ check, not: true }]], where })
      return ok()
    }
    // "Are there orders where nothing ever arrived?" asks how many, not how they are doing.
    if (own.length && !first && !groups.length && own.some((x) => 'step' in x) && !flags.has('whatif')) {
      has('most', 'least', 'more')
      push({ kind: 'count', measure: 'items', stat: flags.has('share') ? 'share' : 'count', where })
      return ok()
    }
    // "Is vendor X worse than the rest?"
    const others = groups.filter((g) => !own.some((x) => 'by' in x && x.by === g))
    if (own.length && !first && flags.has('without') && flags.has('whatif')) {
      has('without', 'whatif', 'more')
      push({ kind: 'count', measure: memory.measure && isProblem(memory.measure) ? memory.measure : 'problem', stat: 'share', where })
      return ok()
    }
    if (own.length && !first && !(others.length && wantsList(s, p.text, others)) && !flags.has('count') && !flags.has('share')) {
      if (flags.has('longest') || flags.has('shortest') || flags.has('long') || flags.has('slow10')) {
        has('longest', 'shortest', 'slow10', 'versusRest', 'than', 'under')
        push({ kind: 'time', where, span: span === 'order_paid' ? undefined : span })
        return ok()
      }
      if (before && isFollowUp(p.text) && again(where)) return ok()
      has('versusRest', 'than', 'under', 'compare', 'most', 'least', 'more')
      push({ kind: 'profile', where })
      return ok()
    }
    // "above or below average?" after a number: that answer already says it.
    if (flags.has('average') && !first && steps.length) return true

    // ---- Lists
    if (groups.length || s.who || flags.has('rank') || (flags.has('outliers') && !span)) {
      if (!groups.length && flags.has('outliers')) groups = ['vendor']
      const listed = first || ['outliers', 'nearly', 'most', 'least', 'longest', 'shortest', 'than', 'under', 'orders', 'more'].some((f) => flags.has(f))
      const by = groups.find((g) => g !== 'check') ?? (s.who && listed ? 'vendor' : undefined)
      if (by && !(first && by !== 'weekday' && !flags.has('count') && !wantsList(s, p.text, groups))) return rankBy(by)
    }

    // ---- Times
    // "..., and from how many days on?", "... and how many items is that?": the answer before says it.
    if (last?.kind === 'time' && last.stat && !list.length && !own.length && !groups.length) return true
    if (last?.kind === 'rank' && (last.over !== undefined || last.under !== undefined) && !list.length && !own.length && !groups.length) return true
    const both = percentileIn(p.text) === 0.9 && / (?:median|mitte|middle|typical\w*|typisch\w*) /.test(p.text)
    // The usual answer already holds the median and the slowest tenth.
    const tail = both ? undefined : percentileIn(p.text) ?? (amounts.percent && amounts.percent < 0.5 && ['longest', 'slow10', 'long'].some((f) => flags.has(f)) ? 1 - amounts.percent : undefined)
    if ((span || flags.has('long') || flags.has('slow10') || (flags.has('sd') && !first) || (tail && !first)) && !amounts.days) {
      const stat: Stat | undefined = has('sd') ? 'sd' : tail ? `p${Math.round(tail * 100)}` : has('slow10') ? undefined : has('outliers') ? 'p99' : MEAN.test(p.text) ? 'mean' : undefined
      has('slow10', 'most', 'longest', 'shortest', 'than', 'under', 'versusRest', 'outliers', ...(where.length ? ['compare'] : []))
      const check = checks.length === 1 ? checkOf(checks[0]) : null
      const m = span ?? (memory.measure && isSpan(memory.measure) ? memory.measure : 'order_paid')
      push({ kind: 'time', where: check ? [...where, { check }] : where, span: m === 'order_paid' ? undefined : m, ...(stat ? { stat } : {}) })
      for (const other of exact.slice(1)) push({ kind: 'time', where, span: other, ...(stat ? { stat } : {}) })
      return ok()
    }

    // ---- One number
    if (last?.kind === 'rank' && last.many && !own.length && !groups.length) {
      const n = exactly(p.text, first)
      if (n !== undefined || (first && / (?:them|those|these|davon|denen|ihnen|darunter) /.test(p.text))) {
        has('most', 'least', 'without')
        push({ kind: 'rank', by: last.by, measure: n === 0 || !first ? (first ?? 'items') : first, stat: 'count', where: last.where, many: true, ...(n === undefined ? {} : { exactly: n }) })
        return ok()
      }
    }
    // "Busiest month, and was it also the messiest?"
    if (last?.kind === 'rank' && first && first !== last.measure && !own.length && !groups.length && (flags.has('most') || flags.has('least')) && !['check', 'rule', 'step'].includes(last.by)) {
      const g = (Object.keys(GROUP_ID) as GroupWord[]).find((k) => GROUP_ID[k] === last.by)
      if (g) return rankBy(g)
    }
    if (first) return countOrRank(first)
    // "How often?", "wie oft passiert das?": what the answer before was about.
    if (before && !steps.length && !own.length && !groups.length && (flags.has('share') || flags.has('count')) && memory.measure && isProblem(memory.measure) && brief(p.text, 5) && !/ (?:items?|lines?|positionen|purchases?|bestellpositionen|zeilen|orders?|bestellungen) /.test(p.text)) return countOrRank(memory.measure)
    if (before && isFollowUp(p.text) && (own.length || amounts.top) && again(where)) return ok()
    if (flags.has('average') || flags.has('versusRest')) return !!steps.length
    if ((flags.has('count') || flags.has('share')) && (own.length || / (?:items?|lines?|positionen|purchases?|bestellpositionen|zeilen) /.test(p.text))) {
      if (memory.measure && steps.length && !own.length) return countOrRank(memory.measure)
      push({ kind: 'count', measure: 'items', stat: has('value') ? 'value' : flags.has('share') ? 'share' : 'count', where: amounts.days ? [...where, tookFilter(p.text, span, amounts.days)] : where })
      return ok()
    }
    if (own.length) {
      push({ kind: 'profile', where })
      return ok()
    }
    // Nothing of its own: "please", "in short", "in days".
    return steps.length > 0 || parts.length > 1

    // ---- Helpers of this clause

    function about(topic: string, facet?: string) {
      push({ kind: 'about', topic: facet ?? topic })
      return true
    }

    /** What is known about the author is one short list; the question decides what comes first. */
    function author(topic: string): boolean {
      s.lost = []
      const known = steps.find((x) => x.kind === 'about' && x.topic === 'author')
      if (topic === 'hire' && known) return true
      if (topic === 'hire' && / (?:e ?mails?|mails?|contact\w*|kontakt\w*|reach|erreich\w*|linkedin|write|schreib\w*|call|anrufen|hire|einstellen|touch|talk|sprechen) /.test(p.text)) return about('contact')
      // "Who made this, and are they looking for a job?": the name comes first, and it says both.
      if (topic === 'hire' && WHO_MADE.test(p.text)) return about('author')
      if (topic === 'hire' && REASONS.test(p.text)) {
        push({ kind: 'about', topic: 'hire', of: 'why', ...(amounts.top && amounts.top < 5 ? { n: amounts.top } : {}) })
        return true
      }
      if (topic !== 'author') return about(topic)
      const skill = SKILL.exec(p.text)?.[1]
      if (skill) push({ kind: 'about', topic: 'skills', of: SKILLS[skill] ?? skill })
      else if (/ (?:languages?|speaks?|german|english|sprachen?|sprachkenntnisse|spricht|deutsch|englisch|deutschkenntnisse|englischkenntnisse|deutschniveau) /.test(p.text)) return about('languages')
      else if (/ (?:before|previous\w*|past|vorher|davor|zuvor|vor dem|degree|bachelors?|masters?|stud(?:y|ied|ies|ying)|studier\w*|studium|abschluss|university|universitaet|uni|education|ausbildung|background|qualification\w*|qualifikation\w*) /.test(p.text)) return about('education')
      else if (/ (?:learn(?:ed|t)?|gelernt|dazugelernt) /.test(p.text)) return about('skills')
      else if (/ (?:experience|berufserfahrung|erfahrung\w*|werdegang|career|jobs?) /.test(p.text)) return about('experience')
      else if (/ (?:skills?|tools?|kenntnisse|faehigkeiten|know|kann|kennt|beherrscht) /.test(p.text)) return about('skills')
      else return about('author')
      return true
    }

    function versus(list: Measure[], where: Filter) {
      has('or', 'more', 'most', 'whatif', 'first', 'both')
      const two = list.filter(isProblem).slice(0, 3)
      if (two.length < 2) return false
      push({ kind: 'fix', fixes: two.flatMap((m) => fixesOf([m], where)), see: 'problem', where: [], versus: true })
      return ok()
    }

    function again(where: Filter): boolean {
      const last = memory.step
      if (!last || !('where' in last)) return false
      const next = structuredClone(last)
      if ('where' in next) next.where = merge(next.where ?? [], where)
      if (next.kind === 'fix') {
        next.fixes = next.fixes.map((x) => ({ ...x, where }))
        next.where = []
      }
      if (next.kind === 'rank' && where.some((x) => 'by' in x && x.by === next.by)) push({ kind: 'count', measure: next.measure, stat: 'share', where: next.where })
      else push(next)
      return true
    }

    function countOrRank(m: Measure): boolean {
      // "How many reworked items are still unpaid?": the first one says which items count.
      const state = m === first && !m.startsWith('all:') ? list.find((x) => x === 'unpaid' || x === 'blocked') : undefined
      if (state && m !== state) m = state
      else if (m === first && isCheck(m) && flags.has('share') && checks.length > 1) m = checks[checks.length - 1]
      // "Items that were paid too early: are they changed more often?" The first one names the group.
      else if (m === first && isCheck(m) && checks.length === 2 && measures.length === 2 && GROUP_FIRST.test(p.text)) m = checks[1]
      const other = measures.find((x) => x.m !== m && isCheck(x.m))
      const not = measures.find((x) => x.m === m)?.not
      const step = m.startsWith('step:') && list.includes('changed')
      let filter: Filter = where
      if (other && !m.startsWith('all:') && isCheck(other.m)) filter = [...where, { check: other.m, ...(other.not ? { not: true } : {}) }]
      if (step) filter = [...where, { check: 'changed' }]
      if ((m === 'unpaid' || m === 'blocked') && checks.length === 1 && isCheck(checks[0])) filter = [...where, { check: checks[0] }]
      if (amounts.days && !isSpan(m)) filter = [...filter, tookFilter(p.text, span, amounts.days)]
      if (paidStill && !isSpan(m) && m !== 'unpaid') filter = [...filter, { paid: true }]
      // "Items with a price change and a quantity change" has to be true for both; "how many price
      // changes and quantity changes" asks for two numbers.
      const more = m.startsWith('all:') || isSpan(m) ? [] : measures.filter((x) => x.m !== m && !isSpan(x.m) && !isCheck(x.m) && !(x.m === 'unpaid' && m === 'paid') && conditionFor(x.m, x.not))
      const one = has('both') || list.some((x) => x === 'unpaid' || x === 'blocked') || / (?:items?|orders?|lines?|purchases?|position(?:en)?|bestellposition(?:en)?|bestellung(?:en)?|faelle|cases|mit|with|also|auch) /.test(p.text)
      if (one) filter = [...filter, ...more.map((x) => conditionFor(x.m, x.not)!).filter((x) => !filter.some((y) => JSON.stringify(y) === JSON.stringify(x)))]
      const stat: Stat = has('value') ? 'value' : flags.has('share') && !flags.has('count') ? 'share' : flags.has('count') ? 'count' : m === 'items' || s.yesNo ? 'count' : 'share'
      const narrowed = filter.some((x) => ('by' in x && !x.not) || 'ordered' in x || 'weekday' in x || 'step' in x || 'check' in x)
      const versus = s.yesNo && isShare(m) && (flags.has('versusRest') || flags.has('than') || flags.has('under') || MORE_THAN.test(p.text) || (filter.some((x) => 'weekday' in x) && / (?:more|less|fewer|mehr|weniger) /.test(p.text))) && narrowed ? claimOf(p.text) : undefined
      has('versusRest', 'average', 'than', 'under', 'orders', 'both', 'most', 'least', 'more')
      if (versus) {
        push({ kind: 'count', measure: m, stat: 'share', where: filter, yesNo: true, versus })
        return ok()
      }
      if (not && isCheck(m)) push({ kind: 'count', measure: 'items', stat: 'count', where: [...filter, { check: m, not: true }] })
      else {
        const often = !isSpan(m) && m !== 'items' && CLAIMED.test(named.text) ? (ALWAYS.test(p.text) ? 'always' : RARELY.test(p.text) ? 'rarely' : undefined) : undefined
        if (often) push({ kind: 'count', measure: m, stat: 'share', where: filter, often })
        else push({ kind: 'count', measure: m, stat, where: filter, ...(s.yesNo && !flags.has('share') && !flags.has('count') ? { yesNo: true } : {}) })
      }
      if (!one) for (const x of more) push({ kind: 'count', measure: x.m, stat, where: filter })
      return ok()
    }

    function rankBy(g: GroupWord): boolean {
      const pays = / (?:pay\w*|paid|bezahl\w*|zahl\w*|gezahlt|ueberwies\w*|clear\w*) /.test(p.text)
      const by = g === 'weekday' && pays ? 'payday' : g === 'month' && pays && (first === 'paid' || !first || first === 'items') && !asksTime ? 'paymonth' : GROUP_ID[g]!
      // The definition of segregation of duties already lists its four rules with their numbers.
      if (g === 'rule' && steps.some((x) => x.kind === 'define' && x.term === 'duties')) return true
      // "Orders per month" is a line through the year, not a ranking.
      if (by === 'month' && !['most', 'least', 'longest', 'shortest', 'than', 'under'].some((f) => flags.has(f)) && !/ (?:which|what|welche\w*|one|any|irgendein\w*|einen) /.test(p.text)) {
        has('orders', 'compare', 'why')
        push({ kind: 'trend', measure: span ?? first ?? 'items', where })
        return ok()
      }
      const than = has('than') || has('under') || has('outliers') ? ('average' as const) : undefined
      // "Above 20 percent", "a 100% rework rate", "almost every item": a limit instead of a ranking.
      const over = amounts.over ?? (amounts.percent === 1 || amounts.target === 1 ? 1 : has('nearly') ? 0.8 : undefined)
      const under = over === undefined ? amounts.below : undefined
      const least = flags.has('under') || (flags.has('least') && !flags.has('most')) || flags.has('shortest')
      const time = span ?? (flags.has('long') || flags.has('longest') || flags.has('shortest') || flags.has('slow10') ? ('order_paid' as const) : undefined)
      const bad = / (?:trouble|worst|bad|schlimm\w*|schlecht\w*) /.test(p.text)
      // "Which supplier is the slowest?" A vendor can only be slow to deliver.
      const slowVendor = by === 'vendor' && !span && time && /^ (?:and |und |so |ok )?(?:which|what|who|welche\w*|wer|show me|zeig mir)(?: \S+){0,3} (?:slow\w*|fast\w*|quick\w*|langsam\w*|schnell\w*) /.test(p.text) && !/ (?:pay\w*|paid|payment|process\w*|overall|insgesamt|zahl\w*|bezahl\w*|durchlauf\w*|prozess\w*) /.test(p.text)
      const context = !first && !time && (steps.length ? (memory.winner || (memory.step?.kind === 'count' && !wantsSize(p.text))) && !(bad && memory.measure === 'items') : before && (refersBack(p.text) || flags.has('there') || brief(p.text, 4))) ? memory.measure : undefined
      // "How many vendors ...?" asks for their number, "how many items per vendor?" for a list.
      const per = s.groups.some((x) => / (?:per|by|pro|je|nach|each|every|jede[mnrs]?|across) (?:\S+ )?$/.test(p.text.slice(0, x.at + 1)))
      const exact = !per && !time ? exactly(p.text, first) : undefined
      const many = !per && flags.has('count') && !flags.has('most') && !amounts.top && !than && / (?:how many|wie viele?n?|wieviele?n?|number of|anzahl)(?: [a-z]+)? /.test(p.text)
      // "Vendors with more than 5,000 items": the number of items is the limit itself.
      const size = !first && !time && !bad && amounts.min !== undefined && !flags.has('most') && !flags.has('least') && by !== 'month' && by !== 'weekday'
      const m: Measure = size ? 'items' : slowVendor ? 'order_goods' : time ?? first ?? context ?? (many || flags.has('orders') || flags.has('value') || wantsSize(p.text) || own.some((x) => 'step' in x) ? 'items' : by === 'step' ? 'changed' : by === 'rule' ? 'duties' : 'problem')
      has('most', 'least', 'longest', 'shortest', 'slow10', 'versusRest', 'orders', 'why', 'compare', 'more', 'when', 'surprise', 'automatic', 'events', 'nearly')
      const checkBeside = checks.length === 1 && time ? checkOf(checks[0]) : null
      // "Which vendors?" after a question about one spend area: still in that area.
      const inside = context && !steps.length && !where.length ? (memory.scope ?? []).filter((x) => !('by' in x && x.by === by) && !('ordered' in x && by === 'month')) : where
      const scope = checkBeside ? [...inside, { check: checkBeside }] : amounts.days ? [...inside, tookFilter(p.text, span, amounts.days)] : inside
      const limited: boolean = (over !== undefined || under !== undefined) && isShare(m)
      const stat: Stat = size ? 'count' : limited ? 'share' : isSpan(m) ? (flags.has('average1') && !than ? 'mean' : 'median') : has('value') ? 'value' : than || flags.has('share') || / (?:rates?|quoten?|worst|schlechteste\w*|schlimmste\w*) /.test(p.text) ? (by === 'vendor' && !flags.has('share') && !than && !amounts.min ? 'count' : 'share') : least && (amounts.min || / (?:cleanest|best|sauberste\w*|beste[mnrs]?) /.test(p.text)) && m !== 'items' ? 'share' : 'count'
      const step: Step = { kind: 'rank', by, measure: m, stat, where: scope }
      // Seven days, so the rate says more than the number.
      if (by === 'weekday' && m !== 'items' && !isSpan(m)) step.stat = 'share'
      // "Who are the good ones?" The biggest vendors would always win by number.
      if ((m as Measure) === 'clean' && !flags.has('count')) step.stat = 'share'
      const days = by === 'weekday' || by === 'payday' ? daysIn(p.text) : []
      if (days.length && !flags.has('most') && !least) {
        step.days = days
        if (s.yesNo && days.length === 2 && / (?:than|als) /.test(p.text)) step.claim = claimOf(p.text)
      }
      if (amounts.top) step.top = amounts.top
      else if (/ (?:second|2nd|runner up|third|3rd|zweit\w*|dritt\w*) /.test(p.text) && !than && over === undefined && under === undefined) Object.assign(step, { top: 3, after: true })
      if (least) step.least = true
      if (size) step.over = amounts.min
      else if (amounts.min) step.min = amounts.min
      if (step.stat === 'share' && over !== undefined) step.over = over
      else if (step.stat === 'share' && under !== undefined) step.under = under
      // "How many items does a vendor have on average?"
      if (per && MEAN.test(p.text) && !isSpan(m) && !than) step.mean = true
      if (than && step.over === undefined && step.under === undefined) step.than = than
      if (many && step.over === undefined && step.under === undefined) {
        step.many = true
        if (exact !== undefined) step.exactly = exact
      }
      push(step, by === 'vendor' || by === 'area' ? by : undefined)
      return ok()
    }
  }
}

/** Money that was paid for purchases, and not money that a change could save. */
const SPENT = / (?:spend|spends|spent|spending|paid|pay|buy|bought|ausgeben|ausgegeben|ausgaben|bezahlt|zahlen|(?:geben|gibt|gaben|gab) (?:\S+ ){1,8}aus) (?!.* (?:sav\w+|spar\w*|einspar\w*|late|early|before) )/
/** A question only people can decide: keep the vendor, drop them, trust them? */
const DECIDE = / (?:should|shall|worth|sollte\w*|sollen|lohnt|can|could|kann|koennen|would you) .*(?:drop|fire|keep|replace|leave|switch|part|trust|rely|quit|stop buying|get rid|trennen|kuendigen|rauswerfen|behalten|ersetzen|wechseln|vertrauen|verlassen|verzichten|feuern|loswerden) /
/** "What happens after the invoice arrives?" */
const SHORTER = / (?:faster|quicker|sooner|shorter|earlier|less|schneller|kuerzer|frueher|weniger|eher) /
/** "Cleaner than without": fewer problems. */
const TIDIER = / (?:cleaner|smoother|tidier|better|safer|fewer|less|more smoothly|sauberer|reibungsloser|problemloser|glatter|besser|weniger|seltener) /
const MESSIER = / (?:messier|worse|more|unsauberer|chaotischer|schlechter|schlimmer|mehr|oefter|haeufiger) /
const SLOWER = / (?:slow\w*|longer|later|delay\w*|hold\w* (?:\S+ )?(?:up|back)|faster|quicker|speed\w*|langsamer|laenger|spaeter|verzoeger\w*|aufhalt\w*|aufgehalten|brems\w*|schneller) /
const NEXT_STEP = / (?:what|was) (?:usually |normally |normalerweise |eigentlich )?(?:happens?|comes?|follows?|passiert|kommt|folgt|geschieht)(?: \S+){0,2} (?:after|next|afterwards|nach|danach|als naechstes|anschliessend)(?! (?:we|wir|i|ich)) /
/** Words that ask who made something; "who are ..." alone does not. */
/** "When something was paid before it arrived, had it ...?", "Positionen, die ... wurden, ...": a group first, then what is asked of it. */
const GROUP_FIRST = / (?:when|whenever|if|once) (?:something|anything|items?|an item|orders?|an order|goods|they|it|we)(?: \S+){1,10} , | (?:items?|orders?|ones|things|lines|those) (?:(?:that|which) )?(?:were|was|are|got|had been|have been)(?: \S+){2,8} (?:more|less|also|usually|often|likely) | (?:positionen|bestellungen|bestellpositionen|auftraege|faelle|waren) , (?:die|bei denen|deren)(?: \S+){1,9} (?:wurden?|sind|waren|worden|war|ist|kam|kamen) , /
const WHO_MADE = / (?:who|wer)(?: \S+){0,5} (?:built|made|makes|created|developed|wrote|programmed|designed|coded|gebaut|gemacht|entwickelt|erstellt|programmiert) /
const MADE = / (?:built|build|made|makes|created|developed|wrote|programmed|designed|coded|author|developer|creator|maker|gebaut|gemacht|entwickelt|erstellt|programmiert|geschrieben|entwickler\w*|autor\w*|urheber\w*|macher\w*|bao) /
const DAYS: [string, RegExp][] = (
  [
    ['mon', 'mondays?|montag\\w*'],
    ['tue', 'tuesdays?|dienstag\\w*'],
    ['wed', 'wednesdays?|mittwoch\\w*'],
    ['thu', 'thursdays?|donnerstag\\w*'],
    ['fri', 'fridays?|freitag\\w*'],
    ['sat', 'saturdays?|weekends?|samstag\\w*|sonnabend\\w*|wochenende\\w*'],
    ['sun', 'sundays?|weekends?|sonntag\\w*|wochenende\\w*'],
  ] as const
).map(([day, words]) => [day, new RegExp(` (?:${words}) `)])
/** The weekdays a question names, in the order it names them. */
const daysIn = (text: string): string[] => DAYS.flatMap(([day, re]) => (re.test(text) ? [{ day, at: text.search(re) }] : [])).sort((a, b) => a.at - b.at).map((x) => x.day)

/** A measure as something that is true of an item. */
function conditionFor(m: Measure, not = false): Condition | null {
  const no = not ? { not: true as const } : {}
  if (m === 'paid' || m === 'unpaid') return { paid: (m === 'paid') !== not }
  if (m === 'clean' || m === 'problem') return { check: 'any', ...((m === 'clean') !== not ? { not: true as const } : {}) }
  if (m === 'blocked') return { step: 'Remove Payment Block', ...no }
  if (m.startsWith('step:')) return { step: m.slice(5).split('|')[0], ...no }
  if (m.startsWith('rule:') && !not) return { rule: +m.slice(5) }
  return isCheck(m) ? { check: m, ...no } : null
}

/** The same for "both rework and an early invoice". */
const conditionsFor = (m: Measure, not = false): Condition[] => (m.startsWith('all:') ? m.slice(4).split('+').map((x) => ({ check: x as Check })) : [conditionFor(m, not)].filter((x) => x !== null))

const MEAN = / (?:average|mean|averages|durchschnitt\w*|unternehmensdurchschnitt|schnitt|mittelwert\w*|im mittel) /
/** "The 95th percentile", "p95" */
function percentileIn(text: string): number | undefined {
  const m = / (?:p(\d\d)|(\d\d)(?:th|st|nd|rd)? ?(?:percentile|perzentil)|(?:percentile|perzentil) (\d\d)) /.exec(text)
  return m ? +(m[1] ?? m[2] ?? m[3]) / 100 : undefined
}
/** "Why should I care if ...?", "was ist daran schlimm?" */
const MATTER = / (?:why (?:should|do|would|does) (?:i|we|you|one|anyone|anybody|it|that|this)(?: \S+)? (?:care|matter|bother|worry|mind)|why (?:is|are|would)(?: \S+){0,8} (?:bad|dangerous|risky|important|relevant|(?:a|an|the|such) (?:\S+ )?(?:problem|issue|risk|concern|bad thing|big deal))|(?:warum|wieso|weshalb) (?:ist|sind|waere)(?: \S+){0,8} (?:schlimm|schlecht|wichtig|riskant|gefaehrlich|relevant|bedenklich|problematisch|ein (?:problem|risiko))|was (?:ist|waere)(?: \S+){0,2} (?:schlimm|schlecht|problematisch)(?: daran)?|whats? (?:is )?(?:so )?(?:bad|wrong|the (?:problem|issue|big deal)) (?:about|with|if)|so what if|what does it matter|(?:warum|wieso) sollte (?:mich|uns)) /
/** "If I add up all the rates ..." */
const ADD_UP = / (?:add\w*(?: \S+){0,5} up|adds? up|adding(?: \S+){0,4} (?:rates?|shares?|percentages?|problems?)|sum(?:s|med)? (?:up )?(?:to|of)|sum up(?: \S+){0,4} (?:rates?|percentages?)|total (?:to|up to)|addier\w*|summier\w*|aufsummier\w*|aufaddier\w*|zusammenzaehl\w*|zaehl\w*(?: \S+){0,5} zusammen|ergeben(?: \S+){0,4} (?:mehr als|100|ueber)) /
const HANDLED = / (?:how (?:do|does|did|are|is|would)(?: \S+){0,8} (?:handled?|treat(?:ed)?|deal with|dealt with)|wie (?:geht|gehen|wird|werden|behandel\w*)(?: \S+){0,8} (?:um|behandelt|gezaehlt|verfahren)) /
const SEVERAL = / (?:(?:more than one|several|multiple|two or more|many|both|mehr als ein\w*|mehrere\w*)(?: \S+){0,2} (?:problems?|issues?|checks?|categories|flags|probleme?n?|fehlern?|kategorien|pruefungen)(?: \S+){0,2} (?:at once|at the same time|simultaneously|together|per item|gleichzeitig|zugleich|auf einmal|pro position|je position)|(?:have|has|with|under|haben|hat|mit|unter)(?: \S+){0,2} (?:more than one|several|multiple|two or more|mehr als ein\w*|mehrere\w*)(?: \S+){0,2} (?:problems?|issues?|checks?|probleme?n?|fehlern?)) /
/** "With a requisition cleaner than without?" */
const OR_NOT = / (?:than|as|als|wie|or|oder|vs|versus|and|und|to)(?: (?:the|those|die|der|den|bei|ones|orders|items))* (?:without|ohne|not|nicht)(?: (?:it|one|any|them|ones|eine[rn]?|sie|dem|die|requisition|banf|bestellanforderung))? /
const SAME_DAY = / (?:(?:on |at )?(?:the |exactly the )?same (?:day|date)|(?:am |vom )?(?:selben|gleichen|demselben) (?:tag|datum)|(?:derselbe|gleiche) tag|gleichtaegig|taggleich) /
const DATA_END = / (?:data|dataset|log|records?|daten|datensatz|protokoll|aufzeichnung\w*)(?: \S+){0,4} (?:end|ends|ended|stop|stops|stopped|over|cut off|run out|runs out|ende|enden|endet|aufhoeren|hoeren|hoert|abgeschnitten|abbrechen|unvollstaendig|incomplete) /
/** After a trend: "is that because later orders are not finished yet?" */
const UNFINISHED = / (?:later|last|late|recent|newer|newest|open|spaeter\w*|letzten?|juengste\w*|neuere\w*|offene?)(?: \S+){0,5} (?:finished|complete\w*|done|closed|paid|open|incomplete|unfinished|fertig|abgeschlossen|bezahlt|offen|unvollstaendig|durch) | (?:not|arent|isnt|nicht|noch nicht)(?: \S+){0,2} (?:finished|complete|done|closed|fertig|abgeschlossen|durch) /
const KEPT_IN = / (?:drin\w*|mitzaehl\w*|mitgezaehlt|mitrechn\w*|dazunehm\w*|dabei|behalt\w*|beruecksichtig\w*|includ\w*|keep|kept|(?:left|leave|put) (?:them |it )?(?:in|back)|add(?:ed)? (?:them )?back) /
const WRITE_IT = /^ (?:(?:ok|okay|well|then|and|ja|yes|gut|also|dann|please|bitte|cool|great|super|prima) )*(?:write|draft|compose|schreib\w*|formulier\w*|verfass\w*) (?:it|that|one|this|das|es|ihn|sie|eine[ns]?|mal)(?= )/

// ---- What if

const IF = /^ (?:, )?(?:(?:and|und|but|aber) )?(?:if|wenn|falls|assuming|provided|sofern) /
/** What somebody imagines a problem does. */
const VANISH = / (?:disappear\w*|vanish\w*|go away|went away|goes away|gone|stop(?:s|ped)?|solved|fixed|eliminated|removed|avoided|prevented|halved|verschwind\w*|verschwaend\w*|verschwunden|wegfall\w*|wegfiel\w*|wegfaellt|entfall\w*|entfiel\w*|entfaellt|ausbleib\w*|ausblieb\w*|weg waere\w*|behoben|abgestellt|geloest|vermieden|beseitigt) /
const LEFT = / (?:would|wuerde\w*|waere\w*|haette\w*|left|remain\w*|uebrig|bliebe\w*|blieben) /
/** "Why isn't that just the total minus the two numbers?" */
const MINUS = / (?:minus|subtract\w*|add\w*(?: \S+){0,3} up|sum|total|difference|deduct\w*|abzueglich|addier\w*|summe|abzieh\w*|abgezogen|differenz) /
/** Everything, not only the place just named. */
const WHOLE = / (?:overall|in total|altogether|insgesamt|company ?wide|unternehmensweit|im ganzen unternehmen|(?:ueber|bei|von|fuer|in|across|over|for|of) (?:alle[nrs]?|all|every|das ganze|dem ganzen|die ganze|der ganzen|the whole|the entire)(?: the| our| unsere[nr]?)? (?:positionen|bestellungen|lieferanten|warengruppen|bereichen?|items?|orders?|vendors?|suppliers?|areas?|company|firma|unternehmen)) /
const EVERYWHERE = / (?:everywhere|every|all|each|any|across|overall|company ?wide|ueberall|jede[mnrs]?|alle[mnrs]?|saemtliche\w*|im ganzen|insgesamt|unternehmensweit) /
const SAME = / (?:same|identical|dieselbe\w*|derselbe\w*|dasselbe|gleiche\w*|identisch|one|ones) /

function isCondition(s: Said, text: string): boolean {
  if (isHowTo(text)) return false
  if (!s.flags.has('whatif')) return false
  // "If they could only fix one thing, what should it be?"
  if (s.flags.has('first') && !s.measures.length && !s.names.length) return false
  // "if you leave vendor X out" only narrows down what is counted.
  if (s.flags.has('without') && !s.measures.length) return s.groups.some((x) => x.g === 'vendor' || x.g === 'area') && !s.names.length && GONE.test(text)
  if ((s.flags.has('more') || s.flags.has('first')) && s.measures.length > 1 && s.flags.has('or')) return false
  return /(?: if | wenn | falls | suppose | imagine | assum| angenommen | rid of | waere | waeren | gaebe | haette| wuerde| stell| say )/.test(text) || s.measures.length > 0 || s.flags.has('would')
}

/** "How can we avoid rework?" asks for advice, not for a calculation. */
/** "Where does this number come from?", "how do you get that?" */
const THIS_NUMBER = / (?:where (?:does|did|is) (?:this|that|the) (?:number|figure|value)|how (?:do|did) you (?:get|calculate|compute|count|work out|come up with|arrive at)|(?:woher|wo) (?:kommt|stammt) (?:die|diese|der|dieser)? ?(?:zahl|wert)|wie (?:rechnest|zaehlst|kommst|rechnen|zaehlen|kommen) (?:du|sie)) /
/** "Which items go into that rate?" */
const COUNTS_IN = / (?:which|what|welche\w*) (?:items?|orders?|ones|cases|positionen|bestellungen|faelle)(?: \S+){0,5} (?:rate|number|figure|quote|zahl|kennzahl|count|counts|counted|included?|zaehlen|zaehlt|gezaehlt|mitgezaehlt|eingehen|fliessen) /
const HOW_COUNTED = / (?:how|wie) .*(?:calculat|comput|defin|measur|berechn|ermittel|gemessen|gezaehlt|counted|worked out)/
const NUMBER_WORDS = /^(?:numbers?|figures?|rates?|shares?|percentages?|values?|quoten?|zahl|zahlen|werte?|anteile?|prozentsatz|prozentzahl|you|du|ihr|exactly|genau)$/
/** "How do we get fewer ...", "... under control", "wie bekommen wir weniger ...". */
const LESS = / (?:fewer|less|down|under control|control|better|improv\w*|weniger|runter\w*|herunter\w*|in den griff|griff|besser|verbesser\w*) /
const isHowTo = (text: string) => /^ (?:and |und )?(?:how (?:can|could|do|to|should|would you)|wie (?:kann|koennen|koennten|vermeid|verhinder|reduzier|senk|bekomm|loes|stell|schaff)\w*)/.test(text) && !/ (?:many|much|viele?|hoch) /.test(text.slice(0, 22))
const isWhy = (text: string) => / (?:why|how come|warum|wieso|weshalb|weswegen|woran|reasons?|gruende?|ursachen?|root) /.test(text)
/** "What about Logistics?", "and in March?", "nur Packaging" */
const isFollowUp = (text: string) => /^ (?:and|und|what about|how about|same|only|just|nur|or|oder|now|jetzt|then|dann|wie ist es|wie siehts|wie sieht|was ist mit|but|aber|in|bei|for|fuer|ok|also|auch)\b/.test(text)
const NOT_DONE = / (?:not|nicht|nt|havent|hasnt|arent|isnt|werent|noch nicht)(?: \S+){0,3} (?:finished|complete\w*|done|closed|paid|over|abgeschlossen|fertig|bezahlt|durch|vollstaendig) | (?:still|noch) (?:open|offen|running|laufen) /
const TALK_FIRST = / (?:which|who|whom|wem|wen|wer|welche\w*|mit wem)(?: \S+){0,6} (?:first|zuerst|als erstes|start with|anfangen) /
const ARE_THERE = /^ (?:and |und |so )?(?:are there|do we have|have we|is there|gibt es|haben wir|existieren) /
const WAITS = / (?:wait\w*|arriv\w*|deliver\w*|lead time|goods|wart\w*|liefer\w*|geliefert|ware|waren|wareneingang\w*|ankomm\w*|eintreff\w*) /
/** "I heard they constantly ... Is that true?" */
const ALWAYS = / (?:always|constantly|all the time|every time|permanently|continually|endlessly|staendig|dauernd|immer(?! (?:noch|wieder|mehr))|andauernd|permanent|jedes mal|am laufenden band) /
const RARELY = / (?:hardly ever|hardly|rarely|almost never|seldom|selten|fast nie|kaum|so gut wie nie) /
const CLAIMED = / (?:true|right|correct|really|heard|they say|people say|say that|told|stimmt|wahr|richtig|wirklich|gehoert|heisst es|man sagt|angeblich|behaupt\w*|erzaehl\w*) |^ (?:and |und )?(?:is|are|do|does|did|was|were|has|have|ist|sind|wird|werden|wurde|wurden|hat|haben|kommt|kommen|gibt) /
/** "Do weekend orders get reworked more often?": more often than the others. */
const MORE_THAN = / (?:more often|more frequently|more likely|less often|less likely|oefter|haeufiger|seltener|eher) /
const MORE_OFTEN = / (?:(?:longer|later|laenger\w*|spaeter\w*|slow\w*|late|spaet)(?: \S+){0,9} (?:more often|more likely|more frequently|haeufiger|oefter|eher|(?:changed|corrected|reworked) more)|(?:more often|more likely|haeufiger|oefter|eher)(?: \S+){0,9} (?:longer|later|laenger\w*|spaeter\w*|slow\w*|late)|korrelation\w*|correlation\w*|korrel\w*|correlat\w*) /
const FASTER = / (?:(?:speed|speeding|sped)(?: up)?|faster|quicker|sooner|schneller\w*|beschleunig\w*|verkuerz\w*|shorten\w*|frueher (?:kaemen|ankaemen|geliefert|da waeren)) /
/** "Why do you exclude consignment items?" */
const LEFT_OUT = / (?:exclud\w*|ignor\w*|skip\w*|omit\w*|(?:leave|left|leaving|take|taken) (?:\S+ ){0,4}out|not (?:count\w*|includ\w*|part)|ausgeschlossen|ausgenommen|ausschlie\w*|(?:lass\w*|nehm\w*|nimmt|nimmst) (?:\S+ ){0,4}(?:weg|raus|aus)|schliess\w* (?:\S+ ){0,4}aus|weglass\w*|weggelassen|rausgelassen|rausgenommen|nicht (?:mitgezaehlt|dabei|drin|enthalten|beruecksichtigt|gezaehlt)) /
/** "How many of those were reworked?" */
const OF_THOSE = / (?:how many|how much|what share|what percentage|what percent|part|share|wie viele?|wieviele?|welcher anteil|anteil)(?: \S+){0,2} (?:of|among|from|von|unter) (?:those|these|them|which|denen|diesen|ihnen) | (?:of|among|from) (?:those|these|them)(?: \S+)? (?:how many|what share) | (?:davon|darunter) /
/** "Which vendors are that?" - a short question that points at the answer before. */
const refersBack = (text: string) => isFollowUp(text) || (/ (?:that|this|these|those|it|das|dies\w*|es|sind) /.test(text) && text.trim().split(' ').length <= 8)
/** "And the second worst?", "wer kommt danach?" after a ranking. */
const SECOND = / (?:danach|second|2nd|third|3rd|runner up|next one|next ones|who(?: is| comes|s)? next|which(?: one)?(?: is| comes)? next|who else|which others?|the others?|zweit\w*|dritt\w*|wer noch|welche noch|(?:wer|welche\w*|und|was)(?: kommt)? (?:danach|als naechste\w*)|(?:die|der|den) (?:naechste\w*|andere\w*)) /
/** "Is that normal?" asks for the opposite of "is that a lot?". */
const FINE = / (?:normal|good|okay|ok|alright|usual|typical|common|acceptable|fine|low|little|few|gut|ueblich|akzeptabel|in ordnung|wenig|niedrig|gering) /
/** "What does that mean?" */
const EXPLAIN = / (?:(?:explain|clarify) (?:that|this|it)|what (?:does|do) (?:that|this|it|they) mean|what (?:is|s) (?:that|this)|(?:i )?(?:dont|do not) (?:get|understand) (?:that|this|it)|was (?:heisst|bedeutet|meint|ist|heissen|bedeuten)(?: denn| jetzt| genau)? (?:das|es|dies)|erklaer\w*(?: mir| bitte| mal)* (?:das|es|dies)|(?:das )?versteh\w*(?: ich)?(?: das)? nicht) /
/** "Since when?" */
const SINCE = / (?:since when|(?:for )?how long (?:has|have) (?:this|that|it|they)(?: \S+){0,3}|when did (?:this|that|it) (?:start|begin)|was (?:it|this|that) always|has (?:it|this|that) always|seit wann|wie lange (?:schon|geht das schon|ist das schon)|wann hat das (?:angefangen|begonnen)|war das (?:schon )?immer(?: schon)?) /
const COMES_FROM = / (?:comes?|came|stems?|originates?|is|are|sits?|belongs?|down|due) (?:from|to|with|at)|accounts? for|accounted for|makes? up|caused by|responsible for|cause|causes|produce\w*|hold|holds|(?:kommt|kommen|stammt|stammen|kam|kamen)(?: \S+){0,4} (?:von|aus)|(?:von|aus|bei) den|entfall\w*|entfaellt|verursach\w*|(?:geht|gehen)(?: \S+){0,5} (?:auf|zurueck)|(?:macht|machen)(?: \S+){0,6} aus|(?:hat|haben)(?: \S+){0,6} (?:an|am) /
/** "Never had a single problem" is 0, "with only one item" is 1. */
function exactly(text: string, m?: Measure): number | undefined {
  if (m && isProblem(m)) return / (?:never|no|not a single|not one|none|without|zero|free of|nie|niemals|kein\w*|ohne|keinerlei|null) /.test(text) ? 0 : undefined
  const n = / (?:only|just|exactly|a single|nur|genau|lediglich|bloss) (?:(one|a|an|ein\w*|two|three|zwei|drei|\d+) )?(?:single |einzige\w* )?(?:items?|orders?|lines?|positionen|position|bestellposition\w*|bestellung\w*) /.exec(text)
  if (!n) return undefined
  return /^\d+$/.test(n[1] ?? '') ? +n[1] : ({ two: 2, three: 3, zwei: 2, drei: 3 } as Record<string, number>)[n[1]] ?? 1
}
/** At most so many words. */
const brief = (text: string, most: number) => (text.match(/[a-z0-9_]+/g) ?? []).length <= most
const isCurrency = (text: string) => / (?:amounts?|currency|currencies|values?|numbers?|figures?|betraege?|waehrung\w*|werte?|zahlen|angaben) /.test(text) && !/(?:save|spar|cost|kost|lose|verlier)/.test(text)
/** "Who buys the most?", "the biggest vendor" ask for size, not for problems. */
const wantsSize = (text: string) => !/ (?:cleanest|best|sauberste\w*|beste[mnrs]?) /.test(text) && / (?:biggest|busiest|largest|smallest|big|size|volume|items|orders?|ordered|buys?|bought|supplies|supply|deliver|bestellt|bestellen|kauft|gekauft|einkauft|bezieh\w*|groesste\w*|kleinste\w*|umsatz\w*|volumen|positionen|bestellungen|kaufen|liefert|liefern|einkaufen) /.test(text) && !/ (?:trouble|worst|bad|schlimm\w*|schlecht\w*) /.test(text)

function hasSubject(s: Said, groups: GroupWord[]): boolean {
  return s.measures.length > 0 || groups.length > 0 || s.names.length > 0 || s.flags.has('overall') || s.flags.has('orders') || s.flags.has('paths')
}

/** Two names of the same kind stand against each other. */
function sidesOf(s: Said): Filter[] {
  if (s.flags.has('without')) return []
  for (const a of s.names) {
    const same = s.names.filter((n) => sameKind(n.cond, a.cond))
    if (same.length > 1) return same.map((n) => [n.cond])
  }
  // "Compare services with standard orders": an item type against the other item type.
  if (s.flags.has('compare') && s.names.length === 2) {
    const kinds = s.names.map((n) => ('by' in n.cond ? n.cond.by : ''))
    if (kinds.every((x) => x)) return s.names.map(({ cond }) => ('by' in cond && cond.by === 'document' && kinds.includes('type') && cond.is[0] === 'Standard PO' ? [{ by: 'type', is: ['Standard'] }] : [cond]))
  }
  return []
}

/** Is a list wanted, or is the group word only part of a phrase ("the vendor sent ...")? */
function wantsList(s: Said, text: string, groups: GroupWord[]): boolean {
  if (s.who || s.amounts.top || s.amounts.min || s.amounts.over !== undefined || s.amounts.below !== undefined || s.flags.has('nearly') || s.flags.has('outliers')) return true
  if (['most', 'least', 'longest', 'shortest', 'than', 'under', 'rank', 'per', 'slow10'].some((f) => s.flags.has(f))) return true
  const plural = groups.includes('vendor') || groups.includes('area') || groups.includes('month') || groups.length > 0
  return plural && / (?:which|what|welche[rsnm]?|where|wo|list|show|zeig\w*|name|nenn\w*|wem|whose|one|irgendein\w*|any|einen|einem) /.test(text)
}

/** Which part of the way a question about time means: the delivery, the payment, or all of it. */
function timeOf(text: string): SpanId | undefined {
  const goods = / (?:deliver\w*|arriv\w*|goods|liefer\w*|geliefert\w*|waren?|wareneingang|wart\w*|wait\w*|gewartet) /.test(text)
  const paid = / (?:paid|pay|pays|payments?|bezahlt\w*|zahlung\w*|zahlen|zahlt|bezahlen|geld|money) /.test(text)
  const bill = / (?:invoices?|bills?|rechnung\w*) /.test(text)
  if (paid && (bill || / (?:gets?|getting|bekommt|bekommen|kriegt) /.test(text))) return 'booked_paid'
  if (goods && !paid) return 'order_goods'
  return paid ? 'order_paid' : undefined
}
const tookFilter = (text: string, span: SpanId | undefined, days: [number, number]): Condition => ({ took: span ?? timeOf(text) ?? 'order_paid', days })

/** Item types and order types that have an entry in the glossary. */
const KIND_TERMS: Record<string, string> = { '3-way, invoice after GR': 'grbased', Consignment: 'consignment', Subcontracting: 'subcontracting', 'Framework order': 'framework', '2-way': 'match' }

const termOf = (m: Measure): string =>
  checkOf(m) === 'changed' ? 'rework' : checkOf(m) ?? (m === 'blocked' ? 'block' : m === 'clean' ? 'clean' : isSpan(m) ? 'time' : m === 'problem' ? 'problem' : 'item')

const measureForWhy = (m: Measure): Measure => (m === 'items' || m === 'blocked' || m === 'clean' ? 'problem' : m === 'paid' ? 'order_paid' : m)

/** The fixes behind some measures: "price changes" cures rework, but only that kind. */
function fixesOf(measures: Measure[], where: Filter, part?: Fix['part']): Fix[] {
  return measures.flatMap((m): Fix[] => {
    const more = part === undefined ? {} : { part }
    if (m === 'problem') return (CHECKS as Check[]).map((check) => ({ check, where, ...more }))
    if (m.startsWith('step:')) return [{ check: 'changed', where, steps: m.slice(5).split('|'), ...more }]
    if (m.startsWith('rule:')) return [{ check: 'duties', where: [...where, { rule: Number(m.slice(5)) }], ...more }]
    const check = checkOf(m)
    return check ? [{ check, where, ...more }] : []
  })
}

/** "Went up" (group 1) or "went down". */
const CHANGED = / (?:(?:went|gone|go|going|was|is|got) (up|higher|worse|more)|(rose|risen|rising|increased?|grew|grown|jumped|climbed|gestiegen|stieg|steigt|zugenommen|zunahm|hoch|hochgegangen|schlechter|mehr geworden)|(?:went|gone|go|going|was|is|got) (?:down|lower|better|less)|fell|fallen|falling|dropped|decreased?|improved|declined|gesunken|sank|sinkt|gefallen|abgenommen|runtergegangen|besser|weniger geworden) /
/** "Is A worse than B?" claims more of a problem, "is A faster?" claims less time. */
const claimOf = (text: string): Claim => (/ (?:better|faster|quicker|shorter|less|fewer|lower|smaller|cleaner|rarer|besser|schneller|kuerzer|weniger|niedriger|kleiner|seltener|sauberer) /.test(text) ? 'less' : 'more')

/** What a question about the app or the data is really after: its age, its licence, the model. "From which period, and from SAP?" asks for two things. */
function facetsOf(topic: string, text: string): (string | undefined)[] {
  const facets = [...text.split(/ (?:and|und|,|or|oder)(?= )/).map((x) => facetOf(topic, `${x} `)), facetOf(topic, text)].filter((x) => x)
  return facets.length ? [...new Set(facets)] : [undefined]
}
function facetOf(topic: string, text: string): string | undefined {
  const is = (words: string) => new RegExp(` (?:${words}) `).test(text)
  if (topic === 'source') {
    if (is('sap|erp')) return 'system'
    if (is('how (?:old|recent|current)|up to date|outdated|which (?:years?|period)|what (?:years?|period)|time ?frame|wie (?:alt|aktuell)|aktualitaet|aktuell\\w*|veraltet\\w*|welche[srn]? (?:jahr|zeitraum)|zeitraum')) return 'age'
    if (is('anonymi[sz]\\w*|pseudonymi[sz]\\w*')) return 'anonymous'
    if (is('download\\w*|herunterlad\\w*|runterlad\\w*|licen[cs]e\\w*|lizenz\\w*')) return 'download'
    if (is('(?:which|what|welche\\w*) (?:company|firm|firma|unternehmen)')) return 'company'
  }
  if (topic === 'numbers' && (is('chatgpt|gpt|openai|gemini|llama|copilot') || (is('ai|llm|model|ki|sprachmodell|kuenstliche intelligenz') && is('which|what|use|uses|using|welche\\w*|steckt|nutz\\w*|verwende\\w*|benutz\\w*')))) return 'model'
  if (topic === 'privacy') {
    if (is('gdpr|dsgvo|datenschutz\\w*|data protection')) return 'gdpr'
    if (is('questions?|fragen?|eingaben?')) return 'asked'
  }
  if (topic === 'app' && is('costs?|kostet|kosten|free|kostenlos|gratis|umsonst|free of charge')) return 'price'
  return undefined
}

/** "An email to the purchasing team", "eine Mail an den Einkauf": it stays inside the company. */
const AUDIT = '(?:audit(?:s|ors?|ing)?|(?:innen)?revision|revisor\\w*|compliance|pruefer\\w*|wirtschaftspruef\\w*)'
const TEAM = '(?:audit(?:s|ors?|ing)?|(?:innen)?revision|revisor\\w*|compliance|pruefer\\w*|wirtschaftspruef\\w*|einkauf\\w*|einkaeufer\\w*|purchasing|procurement|buyers?|team\\w*|kolleg\\w*|colleagues?|mitarbeiter\\w*|staff|everyone|department|abteilung\\w*|buchhaltung\\w*|accounting)'
const INSIDE = new RegExp(` (?:an|ans|to|for|fuer|zum) (?:(?:den|das|die|the|my|our|mein|meine|meinen|unser|unsere|unseren|alle|all|internal|external|interne|internen|externe|externen) )*${TEAM} | (?:schreib\\w*|write|send|schick\\w*|email|mail)(?: (?:dem|den|der|meinem|meinen|meiner|unserem|unseren|unserer|the|my|our|bitte|please))+ ${TEAM} `)

/** "Give me two reasons why Bao would fit." */
const REASONS = / (?:reasons?|why|arguments?|fits?|suit\w*|qualif\w*|strengths?|good (?:choice|match|candidate|hire)|right (?:person|one|candidate)|should (?:we|i) hire|warum|weshalb|wieso|gruende?n?|grund|argumente?|passt|passen|eignet|geeignet\w*|staerken|qualifi\w*|ueberzeugt?) /
/** "Which three questions should I ask vendor X in the next meeting?" */
const QUESTIONS = / (?:questions|fragen)(?: \S+){0,12} (?:ask|asking|raise|bring up|put|stellen|ansprechen|mitnehmen|mitbringen) | (?:questions|fragen) (?:for|fuer|to|an)(?: \S+){0,6} (?:meeting|\w*gespraech\w*|termin|call|talk|negotiat\w*|verhandlung\w*|vendors?|suppliers?|lieferante?n?|·+) | (?:ask|frage|fragen) (?:vendors?|suppliers?|(?:den |die )?lieferante?n?|·+)(?: \S+){0,4} (?:next|meeting|naechste\w*|gespraech\w*|lieferantengespraech\w*) /
const MEETING = / (?:meeting|\w*gespraech\w*|termin|call|talk|negotiat\w*|verhandlung\w*|vendors?|suppliers?|lieferante?n?) /

/** Who a text is for changes nothing about what it says. */
const FOR_WHOM = /^(?:(?:fach|personal|finanz|einkaufs|it)abteilung\w*|fachbereich\w*|weiterleiten|weiterleite|weitergeben|forward|max|maximal|maximum|hoechstens|teammeeting|meeting|termin|besprechung)$/
const BOSS = / (?:boss(?:es)?|cfo|ceo|coo|cpo|cio|managers?|management|board|directors?|head of \w+|leadership|executives?|controlling|chef\w*|vorgesetzte\w*|geschaeftsfuehr\w*|geschaeftsleitung|vorstand\w*|\w*leit(?:ung|er|erin|enden?|ende)|direktor\w*|finanzchef\w*|aufsichtsrat\w*) /

type Part = { text: string; at: number; said: Said; groups: GroupWord[] }

/** "The same rate as Sales", "so gut wie Packaging": what follows is the model, not the place of the change. */
const LIKE = / (?:(?:the )?same(?: \S+){0,4} (?:as|like)(?: in| at| for)?|as (?:good|low|clean|few|rare(?:ly)?|well|little|reliable|often|seldom)(?: \S+){0,2} as(?: in| at)?|(?:at|to|down to|on|reach\w*|match\w*|hit\w*|cop(?:y|ied)|meet|met)(?: the)?(?: \S+){0,2} (?:levels?|rates?|standards?|quality|numbers?|performance|figures?) (?:of|as|in|at)|(?:just |exactly )?(?<! look| looks| looked)like(?: in| at)?|(?:genau ?)?so (?:gut|niedrig|sauber|selten|wenig\w*|oft|zuverlaessig|ordentlich)(?: \S+){0,3} wie(?: in| bei)?|(?:der |die |das )?(?:gleich|selb|dieselb|derselb|denselb)\w*(?: \S+){0,4} wie(?: in| bei)?|(?:auf|das|dem)(?: \S+){0,2} (?:niveau|level|stand|wert)(?: von| der| des| in)?|wie(?: in| bei)?)(?: (?:the|our|der|die|den|dem|warengruppe|area|vendor|lieferant\w*))*(?= )/g
/** What the change is modelled on, and the names that only say where it happens. */
function likeOf(p: Part): { like: Name[]; at: Name[] } | null {
  for (const m of p.text.matchAll(LIKE)) {
    const from = m.index + m[0].length
    const like = p.said.names.filter((n) => 'by' in n.cond && n.at >= from - 1 && p.text.slice(from, n.at + 1).trim().split(' ').filter(Boolean).length <= 1)
    if (like.length) return { like, at: p.said.names.filter((n) => !like.includes(n)) }
  }
  return null
}

/** "Rework in Packaging and conflicts of duties in Sales": every problem with its own place and its own amount. */
function piecesOf(p: Part): Part[] {
  const problems = p.said.measures.filter((x) => isProblem(x.m) && x.m !== 'problem')
  if (problems.length < 2) return [p]
  const cuts = [0]
  for (let k = 1; k < problems.length; k++) {
    const from = problems[k - 1].at + 1
    const joint = [...p.text.slice(0, problems[k].at + 1).matchAll(/ (?:and|und|sowie|plus|,|gleichzeitig|zugleich|while|waehrend)(?= )/g)].filter((m) => m.index >= from).pop()
    if (!joint) return [p]
    cuts.push(joint.index)
  }
  const pieces = cuts.map((at, k): Part => {
    const text = `${p.text.slice(at, cuts[k + 1] ?? p.text.length).trimEnd()} `
    const names = p.said.names.filter((n) => n.at >= at && n.at < (cuts[k + 1] ?? Infinity)).map((n) => ({ ...n, at: n.at - at }))
    const said = read(text, names)
    // The words were read once already; the piece must not find other problems in them.
    said.measures = [{ ...problems[k], at: problems[k].at - at }]
    return { text, at: p.at + at, said, groups: realGroups(said, text) }
  })
  // "Rework and early invoices in Packaging", "in Packaging, rework and early invoices": the place counts for both.
  const placed = pieces.filter((x) => x.said.names.length)
  const [first, last] = [pieces[0], pieces[pieces.length - 1]]
  if (placed.length === 1 && (placed[0] === last ? last.said.names[0].at > last.said.measures[0].at : placed[0] === first && first.said.names[0].at < first.said.measures[0].at)) for (const x of pieces) x.said.names = placed[0].said.names
  return pieces
}
const BRINGS = / (?:was|what|which|welche[rsnm]?|wovon)(?: \S+){0,3} (?:bringt|bringen|brings?|hilft|helfen|helps?|nuetzt|wirkt|gives?|achieves?|does|haette|hat|has|would have)(?: \S+){0,4} (?:mehr|more|better|besser|groesser\w*|bigger|larger|am meisten|the most|most)(?= )/
/** "What helps more: this or that?" Each side is one measure with its own place; null when a side is not clear. */
function rivalsIn(text: string, names: Name[], items: Items): Fix[] | null {
  const start = BRINGS.exec(text)
  if (!start) return null
  const from = start.index + start[0].length
  const or = / (?:oder|or|versus|vs|gegenueber) /.exec(text.slice(from))
  if (!or) return null
  const sides = [
    [from, from + or.index + 1],
    [from + or.index + or[0].length - 1, text.length],
  ].map(([a, b]) => {
    const own = text.slice(a, b)
    const s = read(own, names.filter((n) => n.at >= a && n.at < b).map((n) => ({ ...n, at: n.at - a })))
    const measures = new Set(s.measures.map((x) => x.m).filter((m) => isProblem(m) && m !== 'problem'))
    for (const [m, re] of WISHES) {
      if (!measures.size && re.test(own)) measures.add(m)
      re.lastIndex = 0
    }
    const m = measures.size === 1 ? [...measures][0] : undefined
    const where = filterOf(s.names)
    const by = realGroups(s, own).find((g) => g === 'vendor' || g === 'area')
    const n = s.amounts.top ?? (s.flags.has('most') ? 1 : undefined)
    if (by && n) where.push({ by, is: worst(items, / (?:biggest|largest|groesst\w*) /.test(own) ? 'items' : (m ?? 'problem'), by, n, where) })
    return { m, many: measures.size > 1, where, part: partIn(s) }
  })
  if (sides.some((x) => x.many || (!x.m && !x.where.length))) return null
  // "Less rework in Packaging or in Sales?" says the measure once.
  const said = sides.find((x) => x.m)?.m
  if (!said) return null
  const fixes = sides.flatMap((x) => fixesOf([x.m ?? said], x.where, x.part))
  return fixes.length === 2 && JSON.stringify(fixes[0]) !== JSON.stringify(fixes[1]) ? fixes : null
}

/** How much of a problem goes away, as its own words say it. */
function partIn(s: Said): Fix['part'] {
  const { flags, amounts } = s
  if (flags.has('usual') || flags.has('than') || flags.has('under')) return 'usual'
  if (flags.has('half1')) return 0.5
  return amounts.part ?? amounts.percent
}

/** The vendor itself is gone, not only its problems. */
const GONE = / (?:without|ohne|drop|dropped|gone|removed|stopped buying|(?:threw|throw|thrown|kick|kicked|drop|dropped) (?:\S+ ){0,6}out|rausschmeis\w*|rausgeschmissen|rauswerf\w*|rausgeworfen|rausfliegen|nicht (?:mehr )?gaebe|gaebe es (?:\S+ )?nicht(?: mehr)?|wegfiele|weg waere|nicht mehr) /

function whatIf(parts: Part[], conds: Part[], memory: Memory, items: Items): { step: Step; asked: Part[]; sure: boolean } | null {
  const cond = conds.flatMap((p) => p.said.measures.map((x) => x.m)).filter((m) => isProblem(m) || m === 'clean')
  if (conds.some((p) => p.groups.includes('check'))) cond.push('problem')
  const names = conds.flatMap((p) => p.said.names)
  const flags = new Set(conds.flatMap((p) => [...p.said.flags.keys()]))
  const amounts = conds.map((p) => p.said.amounts)
  const earlier = parts.filter((p) => !conds.includes(p) && p.at < conds[0].at)
  const later = parts.filter((p) => !conds.includes(p) && p.at > conds[0].at)
  const own = filterOf(names)
  let measures = [...new Set(cond.map((m) => (m === 'clean' ? ('problem' as Measure) : m)))]
  if (measures.length > 1) measures = measures.filter((m) => m !== 'problem')
  let where = own
  let sure = true

  // "What if we signed a framework agreement with vendor X?" A contract is a means, not a group of
  // items. What it can change in this data: there is an order before the vendor sends an invoice.
  const contract = own.find((x) => 'by' in x && x.by === 'document' && x.is[0] === 'Framework order')
  if (contract && !cond.length && !GONE.test(conds.map((p) => p.text).join(' '))) {
    where = own.filter((x) => x !== contract)
    return { step: { kind: 'fix', fixes: fixesOf(['early'], where, undefined), see: 'early', where: [], means: 'contract' }, asked: [...parts], sure: true }
  }

  // What is the outcome measured by? The question beside the condition says it.
  const asked = [...later, ...earlier].filter((p) => (p.said.flags.has('would') || p.said.flags.has('count') || p.said.flags.has('share') || p.said.flags.has('long') || p.said.flags.has('whatif')) && !p.said.flags.has('why') && !p.said.topics.length)
  const see = asked.flatMap((p) => p.said.measures.map((x) => x.m)).find((m) => !isSpan(m)) ?? (asked.some((p) => p.said.flags.has('count') && !p.said.measures.length) ? 'problem' : undefined)

  // "What if every area had the same rework rate as Sales?"
  const model = conds.map(likeOf).find((x) => x)
  if (model) {
    const like = filterOf(model.like)
    const rest = like.map((x) => ('by' in x ? { ...x, not: true as const } : x))
    const said = measures.length ? measures : memory.measure && isProblem(memory.measure) ? [memory.measure] : (['problem'] as Measure[])
    const fixes = fixesOf(said, model.at.length ? filterOf(model.at) : rest, { like })
    if (fixes.length) return { step: { kind: 'fix', fixes, see: see ?? (said.length === 1 ? (checkOf(said[0]) ?? 'problem') : 'problem'), where: [] }, asked: [...asked, ...conds], sure: conds.every((p) => !p.groups.length || !model.at.length) }
  }
  // "What if we stopped rework in Packaging and conflicts of duties in Sales?"
  const pieces = conds.flatMap(piecesOf).filter((p) => p.said.measures.length)
  if (pieces.length > conds.length && !conds.some((p) => p.said.flags.has('or') || GONE.test(p.text))) {
    const parts1 = pieces.map((p) => partIn(p.said))
    const shared = parts1.filter((x) => x !== undefined).length === 1 && parts1[parts1.length - 1] !== undefined ? parts1[parts1.length - 1] : undefined
    let clear = conds.every((p) => p.said.measures.length)
    const fixes = pieces.flatMap((p, k) => {
      const by = p.groups.find((g) => g === 'vendor' || g === 'area')
      const n = p.said.amounts.top ?? (p.said.flags.has('most') ? 1 : undefined)
      const names1 = filterOf(p.said.names)
      const m = p.said.measures[0].m
      if (by && n) names1.push({ by, is: worst(items, m, by, n, names1) })
      // "Rework in Packaging and early invoices": here, or everywhere? One of the two is a guess.
      else if (!names1.length && pieces.some((x) => x.said.names.length) && !WHOLE.test(p.text) && !EVERYWHERE.test(p.text)) clear = false
      return fixesOf([m], names1, parts1[k] ?? shared)
    })
    if (fixes.length > 1) return { step: { kind: 'fix', fixes, see: see ?? 'problem', where: [] }, asked: [...asked, ...conds], sure: clear }
  }

  // "What if vendor X always sent the invoice after the order?" describes the cure, not the problem.
  if (!measures.length) {
    const text = conds.map((p) => p.text).join(' ')
    for (const [m, re] of WISHES) if (re.test(text)) measures.push(m)
    for (const [, re] of WISHES) re.lastIndex = 0
  }
  // "The six worst vendors in Trading": look up who they are.
  for (const p of conds) {
    const by = p.groups.find((g) => g === 'vendor' || g === 'area')
    const n = p.said.amounts.top ?? (p.said.flags.has('most') ? 1 : undefined)
    if (by && n && !own.some((x) => 'by' in x && x.by === by)) {
      const m = measures[0] && !isSpan(measures[0]) && measures[0] !== 'items' ? measures[0] : / (?:biggest|largest|groesst\w*) /.test(p.text) ? 'items' : 'problem'
      where = [...own, { by, is: worst(items, m, by, n, own) }]
      if (!measures.length) measures = ['problem']
    }
  }
  // "What if we threw out the three worst vendors?"
  const wording = conds.map((p) => p.text).join(' ')
  if (!cond.length && where !== own && GONE.test(wording)) {
    return { step: { kind: 'count', measure: 'problem', stat: 'share', where: where.map((x) => ('by' in x ? { ...x, not: true } : x)) }, asked: [...later], sure: true }
  }
  // "... and what would happen if we fixed it?": it = what the clause before was about.
  if (!measures.length) {
    const said = earlier.flatMap((p) => p.said.measures.map((x) => x.m)).filter(isProblem)
    const asksCount = earlier.some((p) => p.said.flags.has('count') || p.said.flags.has('share'))
    if (own.length && !flags.has('half1') && !flags.has('usual')) {
      // "What if vendor X was gone?"
      const see = [...later, ...earlier].flatMap((p) => p.said.measures.map((x) => x.m)).find(isProblem) ?? memory.measure ?? 'problem'
      const gone = own.map((x) => ('by' in x ? { ...x, not: true } : x))
      if (GONE.test(wording)) return { step: { kind: 'count', measure: isProblem(see) ? see : 'problem', stat: 'share', where: gone }, asked: [...later], sure: true }
    }
    if (said.length && !asksCount) {
      measures = said
      where = own.length ? own : filterOf(earlier.flatMap((p) => p.said.names))
    } else if (memory.measure && isProblem(memory.measure)) {
      measures = [memory.measure]
      where = own.length ? own : memory.where
      if (memory.winner && !own.length) where = [{ by: memory.winner, is: [WINNER] }]
    } else if (said.length) measures = said
    else if (own.length) measures = ['problem']
    else return null
  }
  const rate = amounts.map((a) => a.part).find((x) => x !== undefined)
  const target = amounts.map((a) => a.target ?? a.below).find((x) => x !== undefined)
  let part: Fix['part']
  if (flags.has('usual') || flags.has('than') || flags.has('under')) part = 'usual'
  else if (flags.has('half1')) part = 0.5
  else if (rate !== undefined) part = rate
  else if (target !== undefined && measures.length === 1 && !isSpan(measures[0])) {
    const now = run(items, { measure: measures[0], stat: 'share', where })
    part = now > target ? 1 - target / now : undefined
  } else if (amounts.some((a) => a.percent)) part = amounts.map((a) => a.percent).find((x) => x)
  if (!own.length && conds.some((p) => p.said.flags.has('there')) && memory.where.length && !earlier.length) where = memory.where

  // A place, a group or a comparison that no change used: the question said more than was understood.
  const unused = conds.some((p) => (p.groups.some((g) => (g === 'vendor' || g === 'area') && where === own && !own.some((x) => 'by' in x && x.by === g)) && !EVERYWHERE.test(p.text) && !p.said.flags.has('overall')) || (p.text.match(LIKE) && !flags.has('usual') && !flags.has('than') && p.said.names.length > 0))
  if (unused) sure = false
  const fixes = fixesOf(measures, where, part)
  if (!fixes.length) return null
  const one = new Set(fixes.map((x) => x.check)).size === 1
  const versus = conds.some((p) => p.said.flags.has('or')) && parts.some((p) => p.said.flags.has('more')) && fixes.length > 1
  return {
    step: { kind: 'fix', fixes, see: see ?? (one && (part !== undefined || where.length || fixes[0].steps || fixes[0].where.length) ? fixes[0].check : 'problem'), where: [], ...(versus ? { versus: true } : {}) },
    asked: [...asked, ...conds],
    sure,
  }
}

/** The groups with the most cases, as names. */
export function worst(items: Items, m: Measure, by: 'vendor' | 'area', n: number, where: Filter): string[] {
  const g = groups(items, by)
  return shareBy(items, m === 'items' ? 'problem' : (m as ShareId), g, where.length ? select(items, where) : undefined)
    .filter((x) => x.name)
    .sort((a, b) => (m === 'items' ? b.items - a.items : b.hit - a.hit))
    .slice(0, n)
    .map((x) => x.name)
}

// ---- Memory

function measureOf(plan: Plan): Measure | undefined {
  for (const s of [...plan.steps].reverse()) {
    if ('measure' in s && s.measure) return s.measure
    if (s.kind === 'fix') return s.see
    if (s.kind === 'time') return s.span ?? 'order_paid'
    if (s.kind === 'compare') return s.measures[0]
  }
  return undefined
}

/** What a term of the glossary counts. */
const MEASURE_OF: Record<string, Measure> = { rework: 'changed', early: 'early', duties: 'duties', prepaid: 'prepaid', problem: 'problem', clean: 'clean', block: 'blocked', time: 'order_paid' }

/** Groups that a later question can point back at by name. */
const NAMED = new Set<GroupId>(['vendor', 'area', 'type', 'subarea', 'document', 'flow'])

function recall({ plan, winner, counted }: Before): Memory {
  const data = counts(plan) || !counted ? [...plan.steps].reverse().find((s) => 'where' in s && s.kind !== 'missing') : undefined
  // After "What is rework?" the next question is about rework.
  const term = data ? undefined : plan.steps.find((s) => s.kind === 'define' && s.term in MEASURE_OF)
  if (term?.kind === 'define') return { where: [], measure: MEASURE_OF[term.term] }
  if (!data) return counted ? recall(counted) : { where: [] }
  let where = 'where' in data && data.where ? data.where : []
  // "What if vendor X had no problems?" is one change per problem, all at the same place.
  if (data.kind === 'fix' && data.fixes.length && data.fixes.every((x) => JSON.stringify(x.where) === JSON.stringify(data.fixes[0].where))) where = data.fixes[0].where
  where = where.filter((x) => !('by' in x) || !x.is.includes(WINNER))
  const scope = where
  if (winner?.by === 'month' && !where.some((x) => 'ordered' in x)) where = [...where, { ordered: [winner.name, winner.name] }]
  else if (winner && NAMED.has(winner.by)) {
    const by = winner.by as DimensionId
    if (!where.some((x) => 'by' in x && x.by === by)) where = [...where, { by, is: [winner.name] }]
  }
  return { where, measure: measureOf(plan), step: data, scope }
}

const books = new WeakMap<Items, { known: Set<string>; list: string[]; stem: RegExp }>()
function vocabulary(items: Items) {
  let book = books.get(items)
  if (!book) {
    const known = new Set([...VOCABULARY, ...EVERYDAY_WORDS])
    const list = new Set(CORE)
    for (const by of ['area', 'type', 'document', 'subarea'] as const) for (const name of items.dims[by]?.names ?? []) for (const w of normal(name).split(' ')) if (w.length > 3) for (const x of [known, list]) x.add(w)
    book = { known, list: [...list], stem: new RegExp(`^(?:${STEMS.join('|')})(?:e|en|er|es|em|n|s|t|te|ten|tes|d|ed|es|ing|ings|ly|ung|ungen|ion|ions|able|ity|ives?|e?ment|e?ments|ation|ations)?$`) }
    books.set(items, book)
  }
  return book
}
