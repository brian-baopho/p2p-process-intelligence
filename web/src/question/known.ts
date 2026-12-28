// Does the app know this kind of question? Reading words with rules works well for questions like
// the ones it was tested with and fails, sometimes with full confidence, on new ones. So the app
// answers a typed question alone only if it is close to a tested one and is read the same way.
// Everything else goes to the language model, or, without one, the answer says how it was read.

import type { Items } from '../data/items.ts'
import { ASK } from '../answer/questions.ts'
import type { Plan, Step } from '../answer/types.ts'
import { everyday } from './everyday.ts'
import { MEASURES } from './lexicon.ts'
import type { Lang } from '../text/format.ts'
import { languageOf } from './language.ts'
import { findNames } from './names.ts'
import { normal } from './normal.ts'
import { TESTED } from './tested.ts'
import { understand } from './understand.ts'

/** Words that say little about what is asked. */
const SMALL = new Set(
  'a an the of in on at to for from with by as is are was were be been i we you it me us my our your please der die das den dem des ein eine einen einem einer und oder and or im ins am an auf aus bei beim fuer mit nach um von vom zu zum zur ich wir sie uns unser unsere unseren unserem mir mal bitte denn do does did have has had haben hat ist sind war waren wird werden there es'.split(' '),
)
const stem = (w: string) => (/^\d+$/.test(w) ? '#' : w.length > 4 ? w.replace(/(?:ungen|ung|ing|ies|es|en|er|ed|e|s|n)$/, '') : w)
const words = (text: string) => text.split(' ').filter((w) => /[a-z0-9]/.test(w) && !w.includes('·') && !SMALL.has(w)).map(stem)

/** The words of a question, with "a vendor" or "a month" in place of the name, and "rework" for all its other names. */
function gist(question: string, items: Items, aliases: boolean): Set<string> {
  const found = findNames(normal(question), items, aliases)
  let { text } = found
  const out: string[] = []
  for (const [m, re] of MEASURES)
    text = text.replace(re, () => {
      out.push(`<${m}>`)
      return ' '
    })
  out.push(...words(text))
  for (const { cond } of found.names) out.push(`<${'by' in cond ? cond.by : 'ordered' in cond ? 'month' : 'other'}>`)
  if (found.item) out.push('<item>')
  return new Set(out)
}
function alike(a: Set<string>, b: Set<string>): number {
  let both = 0
  for (const x of a) if (b.has(x)) both++
  return both / (a.size + b.size - both || 1)
}

const part = (s: Step): string => {
  if (s.kind === 'about' || s.kind === 'missing') return `${s.kind}:${s.topic}`
  if (s.kind === 'define') return `define:${s.term}`
  if (s.kind === 'write') return `write:${s.what}`
  // Another set of changes, or half of them instead of all, is another question.
  if (s.kind === 'fix') return `fix:${s.fixes.map((x) => x.check + (x.part === undefined ? '' : typeof x.part === 'object' ? ':like' : ':part')).sort().join()}${s.versus ? ':versus' : ''}`
  if (s.kind === 'rank') return `rank:${s.by}:${s.measure}`
  if (s.kind === 'view') return `view:${s.page}`
  if (s.kind === 'cross') return `cross:${s.measure}:${[s.by, s.across].sort().join()}`
  if (s.kind === 'time' || s.kind === 'within') return `${s.kind}:${s.span ?? 'order_paid'}`
  if (s.kind === 'compare') return `compare:${s.measures.join()}`
  return 'measure' in s ? `${s.kind}:${s.measure}` : s.kind
}
/** What a plan does, whatever names it does it for. */
export const shapeOf = (plan: Plan) => [...new Set(plan.steps.map(part))].join('+')
/** A follow-up takes its measure from the answer before, so only the kind of answer counts. */
const kinds = (plan: Plan) => [...new Set(plan.steps.map((s) => s.kind))].join('+')

interface Tested {
  text: string
  follows: boolean
  words: Set<string>
}
let list: Tested[] | undefined
/** The app's own suggestions are tested too. */
const tested = () =>
  (list ??= [...TESTED.trim().split('\n'), ...Object.values(ASK).flat()]
    .map((line) => {
      const follows = line.startsWith('>')
      const text = follows ? line.slice(1).trim() : line
      return { text, follows, words: new Set(words(normal(text))) }
    }))

/** The tested questions that share the most words with this one, for somebody the app did not understand. */
export function closest(question: string, lang: Lang, n = 3): string[] {
  const mine = new Set(words(normal(question)))
  return tested()
    .filter((t) => !t.follows && t.text.length > 14 && t.words.size > 1 && /^[A-ZÄÖÜ]/.test(t.text) && /[?.]$/.test(t.text) && (languageOf(normal(t.text)) ?? lang) === lang)
    .map((t) => ({ text: t.text, s: alike(mine, t.words) }))
    .filter((x) => x.s > 0.12)
    .sort((a, b) => b.s - a.s)
    .slice(0, n)
    .map((x) => x.text)
}

interface Read {
  plan: Plan
  gist: Set<string>
}
let known: { items: Items; read: Map<number, Read> } | undefined
/** How the app reads a tested question; worked out when it is needed. */
function readTested(k: number, items: Items, aliases: boolean): Read {
  if (known?.items !== items) known = { items, read: new Map() }
  let r = known.read.get(k)
  if (!r) {
    const { text, follows } = tested()[k]
    r = { plan: understand(text, items, follows && k ? { plan: readTested(k - 1, items, aliases).plan } : undefined, aliases).plan, gist: gist(text, items, aliases) }
    known.read.set(k, r)
  }
  return r
}

/** Told apart by a number in the question, not by its words: one item, a vendor that does not exist, a wrong rate. */
const EXACT = ['nobody', 'inject', 'fake']

/** `follows`: there is an answer on the page that the question may refer to. */
export function isKnown(question: string, plan: Plan, items: Items, follows = false, aliases = true): boolean {
  if (plan.steps.some((s) => s.kind === 'item' || (s.kind === 'missing' && EXACT.includes(s.topic)))) return true
  const text = normal(question)
  if (everyday(text, follows)) return true
  const raw = new Set(words(text))
  const near = tested()
    .map((t, k) => ({ k, follows: t.follows, s: !follows && t.follows ? 0 : alike(raw, t.words) }))
    .filter((x) => x.s >= 0.2)
    .sort((a, b) => b.s - a.s)
    .slice(0, 8)
  if (!near.length) return false
  if (near[0].s === 1 && normal(tested()[near[0].k].text) === text) return true
  const mine = gist(question, items, aliases)
  const rated = near.map((x) => ({ ...x, s: alike(mine, readTested(x.k, items, aliases).gist) }))
  const best = Math.max(...rated.map((x) => x.s))
  // The closest one decides. Another meaning just as close makes the question unclear.
  return best >= 0.4 && rated.filter((x) => x.s === best).some((x) => (x.follows ? kinds : shapeOf)(readTested(x.k, items, aliases).plan) === (x.follows ? kinds : shapeOf)(plan))
}
