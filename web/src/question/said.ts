// One clause of a question, sorted into what it says: the measure, the groups, the names, and
// words that steer the answer such as "why", "most" or "what if".

import type { Measure } from '../engine/query.ts'
import type { Name } from './names.ts'
import { findNumbers, type Amounts } from './names.ts'
import { AHEAD, ALSO_CHANGED, DEFINE, FLAGS, GROUPS, MEASURES, OPEN_SOURCE, PHRASES, RULE_WORDS, rx, SELF, STOP, TERM_WORDS, TOPICS, WHO, WRITE, WRITE_VERB, type GroupWord } from './lexicon.ts'

export interface Said {
  measures: { m: Measure; at: number; /** "not reworked" */ not?: boolean }[]
  groups: { g: GroupWord; at: number }[]
  flags: Map<string, number>
  names: Name[]
  amounts: Amounts
  /** Things the data does not contain (money, next year ...). */
  beyond: string[]
  /** The app, its author, the data. */
  topics: string[]
  terms: string[]
  write?: 'mail' | 'agenda' | 'summary' | 'simple'
  define: boolean
  who: boolean
  yesNo: boolean
  /** Words nobody could explain. */
  lost: string[]
}

/** Topics that ask for something outside the data; everything else is about the app. */
const BEYOND = new Set(['inject', 'legal', 'benchmark', 'money', 'late', 'terms', 'contract', 'direction', 'price', 'people', 'forecast', 'period', 'outside', 'place', 'quality', 'customers', 'blame'])
/** Only looked at when nothing else explains the clause. */
const WEAK = new Set(['app', 'hello', 'thanks', 'built', 'code', 'tracked'])
/** Words that point at an answer before any measure is looked for: "the most unusual vendor" is no "problem". */
const FIRST = new Set(['surprise', 'sql', 'automatic', 'events', 'sd', 'outliers', 'nearly'])
const YESNO = /^ (?:and |und |but |aber |oder |or )?(?:can|could|does|do|did|is|are|was|were|has|have|kann|koennen|koennte|gibt es|gibts|gab es|ist|sind|hat|haben|liegt|liegen|dauert|fuehrt|mach(?:en|t)|verursach(?:en|t)|stimmt|zahlen|kommt|kommen) /
/** Words of the trade that only repeat what a measure already says. */
const NOUNS = /^(?:goods|waren?|invoices?|bills?|rechnung(?:en)?|payments?|zahlung(?:en)?|deliver(?:y|ies|s|ed|ing)?|lieferung(?:en)?|lieferzeit|liefern?|liefert|geliefert|receipts?|wareneingang|arriv(?:e|es|ed|al|ing)|wait(?:s|ed|ing)?|warten|wartet|gewartet|pay|pays|paid|bezahlt|zahlen|until|bis)$/
/** "Does the author know SQL?", "kann Bao DAX?" */
const ABOUT_SKILL = / (?:he|she|they|you|bao|er|sie|du|author|autor|entwickler|person)(?: \S+){0,4} (?:sql|dax)| (?:sql|dax)(?: \S+){0,2} (?:skills?|experience|kenntnisse|erfahrung) | (?:skills?|experience|kenntnisse|erfahrung)(?: \S+){0,3} (?:sql|dax) | (?:wrote|written|built|gebaut|geschrieben|uses?|using|nutzt|tool|tools|technolog\w*)(?: \S+){0,4} (?:sql|dax) /
/** "Can you show me the SQL?" is about the query, not about what someone can do. */
const SHOW = / (?:show|see|give|get|print|display|look at|zeig\w*|sehen|anzeigen|geben|gib|gibts|anschauen|ansehen)(?: (?:me|us|mir|uns|bitte|please|mal))*(?: \S+){0,2} (?:sql|quer(?:y|ies)|dax|abfragen?)(?! (?:skills?|kenntnisse)) | (?:sql|abfragen?|dax)(?: \S+){0,4} (?:zeigen|sehen|anzeigen|geben|anschauen|ansehen) /
const EACH = / (?:per|by|each|every|pro|je|jede[mnrs]?) (?:\w+ )?(?:month|monat|vendor|supplier|lieferant|area|warengruppe|weekday|wochentag) /
const NOT = rx('(?:not|never|no|nicht|nie|kein|keine|keinen|keiner|keinerlei|without|ohne)')

const THAN = '(?:more|less|fewer|better|worse|higher|lower|faster|slower|longer|shorter|mehr|weniger|besser|schlechter|hoeher|niedriger|schneller|langsamer|laenger|kuerzer)'
/** "Is it higher or lower than elsewhere?" cannot be answered with yes or no. */
const EITHER = new RegExp(` ${THAN} (?:or|oder) ${THAN} `)

export function read(clause: string, names: Name[]): Said {
  let text = clause
  const out: Said = { measures: [], groups: [], flags: new Map(), names, amounts: { text: '' }, beyond: [], topics: [], terms: [], define: false, who: false, yesNo: YESNO.test(clause) && !EITHER.test(clause), lost: [] }
  const hide = (s: string) => ` ${'#'.repeat(s.length - 1)}`
  /** Runs a rule; every hit is reported and its words are used up. */
  const take = (re: RegExp, hit: (at: number, words: string) => void, keep = false) => {
    let any = false
    text = text.replace(re, (...a) => {
      const k = a.findIndex((x, i) => i > 0 && typeof x === 'number')
      any = true
      hit(a[k] as number, a[0] as string)
      return keep ? (a[0] as string) : hide(a[0] as string)
    })
    return any
  }
  const topic = (list: typeof TOPICS) => {
    for (const [name, re] of list) take(re, () => void (BEYOND.has(name) ? out.beyond : out.topics).push(name))
  }
  topic(TOPICS.filter(([t]) => t === 'inject'))
  for (const [m, re] of PHRASES) take(re, (at) => void out.measures.push({ m, at }))
  // How many people there are is known; who they are is not.
  topic(TOPICS.filter(([t]) => t === 'headcount' || t === 'excluded'))
  // "The same person ordered and received" is one of the four duties rules.
  if (SELF.test(text)) {
    for (const [m, re] of RULE_WORDS) {
      if (take(re, (at) => void out.measures.push({ m, at }))) {
        take(SELF, () => {})
        break
      }
    }
  }
  SELF.lastIndex = 0
  for (const [what, re] of WRITE) if (take(re, () => void (out.write ??= what))) take(WRITE_VERB, () => {})
  // What lies beyond the data is noted, but the words stay: "the rework rate next year".
  for (const [name, re] of TOPICS) if (BEYOND.has(name) && name !== 'inject') take(re, () => void out.beyond.push(name), true)
  // "A message to my colleagues" asks for a text, not for single people.
  if (out.write || out.topics.includes('headcount')) out.beyond = out.beyond.filter((x) => x !== 'people')
  // "Does the author know SQL?" is no question about a query.
  const early = FLAGS.filter(([name]) => FIRST.has(name) && !(name === 'sql' && ABOUT_SKILL.test(clause) && !SHOW.test(clause)))
  for (const [name, re] of early) take(re, (at) => void (out.flags.has(name) || out.flags.set(name, at)))
  const group = ([g, re]: (typeof GROUPS)[number]) => void take(re, (at) => void out.groups.push({ g, at }))
  // "Which pair of problems" is neither a pair of duties nor a list of the four problems.
  const [together] = FLAGS.filter(([name]) => name === 'pairs')
  if (!/ (?:sod|dut(?:y|ies)|segregation|separation|funktionstrennung|vier augen|four eyes|rules?|regeln?) /.test(clause)) take(together[1], (at) => void out.flags.set('pairs', at))
  // "The four problems" is a group; the word "problems" alone is a measure.
  GROUPS.filter(([g]) => g === 'check' || g === 'rule').forEach(group)
  for (const [m, re] of MEASURES) {
    take(re, (at, words) => {
      if (/(?:rate|quote|quota)/.test(words)) out.flags.set('share', at)
      // "Who is doing the best job?" is a ranking.
      const job = m === 'problem' ? / (best|better|beste|besten|saubersten|bessere|worst|worse|schlechteste|schlechtesten) /.exec(` ${words} `) : null
      if (job) out.flags.set(/^(?:be|sa)/.test(job[1]) ? 'least' : 'most', at)
      // "Where do invoices come before the order least often?": the ranking stands inside the phrase.
      const rare = / (?:am seltensten|am wenigsten|least often|least frequently|the least) /.test(` ${words} `)
      if (rare || / (?:am haeufigsten|am oeftesten|am meisten|most often|most frequently|the most) /.test(` ${words} `)) out.flags.set(rare ? 'least' : 'most', at)
      // "Are they doing a good job?" wants a number, not "yes, 51,696 items".
      if (m === 'problem' && / (?:good|bad|well|great|decent|poor|terrible|gut|gute|schlecht|schlechte|schlimm|ordentliche) /.test(` ${words} `)) out.yesNo = false
      const before = text.slice(Math.max(0, at - 24), at + 1)
      const not = m !== 'clean' && m !== 'unpaid' && [...before.matchAll(NOT)].length > 0 && !/ (?:not|no|nicht|kein\w*) (?:only|just|nur) /.test(before)
      // "How many invoices came per month before the order?": the group stands inside the phrase.
      if (EACH.test(` ${words} `)) for (const x of GROUPS) if (new RegExp(x[1].source).test(` ${words} `)) out.groups.push({ g: x[0], at })
      if (!out.measures.some((x) => x.m === m)) out.measures.push({ m, at, not: not || / (?:not|nicht|never|nie) /.test(` ${words} `) })
    })
  }
  if (!out.measures.some((x) => x.m === 'early' || x.m === 'prepaid')) take(AHEAD, () => void out.beyond.push('ahead'))
  // "Should we fix rework or early invoices first?" has the measures in the middle.
  if (/ (?:should|shall) (?:we|i|you|they) .* first /.test(clause)) out.flags.set('first', 0)
  // "If you could only fix one thing"
  if (/ (?:only|just|exactly) (?:\S+ )?(?:fix|change|do|solve|pick|choose|tackle|have) (?:only |just |exactly )?one | (?:fix|change|do|solve|pick|choose|tackle|improve) (?:exactly |only |just )?one (?:single )?thing | (?:nur|genau) (?:eine|ein|eins|einen) (?:einzige\w* )?(?:sache|ding|problem|massnahme|punkt|baustelle|hebel) /.test(clause) && !out.names.length) out.flags.set('first', 0)
  // "How many vendors make up 80 percent" needs its vendors and its number to be read as well.
  const [half] = FLAGS.filter(([name]) => name === 'half')
  take(half[1], (at) => void out.flags.set('half', at), true)
  // "Is 20 percent a lot?" needs its number too.
  const [judge] = FLAGS.filter(([name]) => name === 'judge')
  take(judge[1], (at) => void out.flags.set('judge', at))
  out.amounts = findNumbers(text)
  text = out.amounts.text
  take(OPEN_SOURCE, () => void out.topics.push('code'))
  topic(TOPICS.filter(([t]) => !BEYOND.has(t) && !WEAK.has(t) && t !== 'headcount' && t !== 'excluded'))
  const flag = ([name, re]: [string, RegExp]) =>
    void take(re, (at, words) => {
      if (!out.flags.has(name)) out.flags.set(name, at)
      if (name === 'orders' && / (?:how many|number|count|wie ?viele|anzahl|zahl) /.test(words)) out.flags.set('count', at)
    })
  GROUPS.filter(([g]) => g !== 'check' && g !== 'rule').forEach(group)
  if (!out.measures.some((x) => x.m === 'changed' || x.m.startsWith('step:'))) take(ALSO_CHANGED, (at) => void out.measures.push({ m: 'changed', at }))
  FLAGS.filter(([name]) => !FIRST.has(name)).forEach(flag)
  take(WHO, () => void (out.who = true))
  topic(TOPICS.filter(([t]) => WEAK.has(t)))
  for (const [t, re] of TERM_WORDS) if (re.test(clause)) out.terms.push(t)
  for (const [, re] of TERM_WORDS) re.lastIndex = 0
  out.define = DEFINE.test(clause)
  DEFINE.lastIndex = 0
  for (const [, re] of TERM_WORDS) take(re, () => {})
  take(DEFINE, () => {})
  take(WRITE_VERB, () => {})
  out.measures.sort((a, b) => a.at - b.at)
  out.groups.sort((a, b) => a.at - b.at)
  const subject = out.measures.length > 0 || out.groups.length > 0 || out.topics.length > 0 || out.flags.size > 0
  // When the answer is "not in the data", the other words do not matter.
  out.lost = out.beyond.length ? [] : text.split(' ').filter((w) => /[a-z0-9]/.test(w) && !w.includes('·') && !STOP.has(w) && !(subject && NOUNS.test(w)))
  return out
}
